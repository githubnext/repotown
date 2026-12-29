import { eventUniform } from "../../public/forecast/sampling.js";
import { counts, distance, group, mean, sum } from "../policy/statistics.mjs";
import { wasserstein } from "./validation.mjs";
import { canonical } from "../../src/engine/util.js";

const kinds = new Set(["issue", "pull", "review", "commit", "workflow", "job", "deployment", "incident", "actor"]);
const labels = ["enterprise", "organization", "team", "repo", "regime", "actorType"];
const measures = ["workload", "latency", "backlog", "staff", "onShift", "inventory", "age", "cost",
  "queue", "duration", "congestion", "accepted", "crossTeam", "owned", "priority"];
const named = s => typeof s === "string" && s.length > 0;
const ref = o => JSON.stringify([o.kind, o.id]);
const terminal = new Set(["complete", "abandon", "cancel", "recover"]);

// A positive list, not a copy of a simulator snapshot. IDs stay local to the analysis.
export function observe(log, lens, seed) {
  const { start, end, source, version, coverage } = log;
  const { resolution, sample, identity, omit = [] } = lens;
  if (version !== 1 || !named(source) || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
      end <= start || !Array.isArray(coverage) || !coverage.every(named) ||
      !Array.isArray(omit) || !omit.every(named) || !Number.isSafeInteger(resolution) || resolution < 1 ||
      ![sample, identity].every(x => x >= 0 && x <= 1 && Number.isFinite(x)))
    throw new Error("Invalid observation window, coverage or lens");
  const base = { version, source, start, end, lens, coverage: coverage.filter(k => !omit.includes(k)) };
  if (log.fingerprint) {
    if (log.events || !log.lens || canonical(log.lens) !== canonical(lens)) throw new Error("Unmatched aggregate lens");
    for (const [key, xs] of Object.entries(log.fingerprint))
      if (!Object.hasOwn(patterns, key) || !Array.isArray(xs) || !xs.every(Number.isFinite) ||
          key === "dailyThroughput" && xs.length && (24 % resolution || xs.length !== Math.floor((end - start) / 24) ||
            xs.some(x => !Number.isSafeInteger(x) || x < 0)) ||
          xs.length && !patterns[key].requires.every(t => base.coverage.includes(t)))
        throw new Error("Invalid aggregate pattern");
    return { ...base, fingerprint: structuredClone(log.fingerprint) };
  }
  if (!Array.isArray(log.events) || log.lens) throw new Error("Expected raw events, not previously sampled telemetry");
  const ids = new Set(), events = [];
  for (const e of log.events) {
    if (!named(e.id) || ids.has(e.id) || !coverage.includes(e.type) || !Number.isFinite(e.at) ||
        !e.objects?.length || e.objects.some(o => !kinds.has(o.kind) || !named(o.id)) ||
        new Set(e.objects.map(ref)).size !== e.objects.length) throw new Error("Invalid or duplicate event or object");
    ids.add(e.id);
    if (e.at < start || e.at >= end || omit.includes(e.type) || eventUniform(seed, "sampling", e.id) >= sample) continue;
    const known = named(e.actor) && eventUniform(seed, "identity", e.id) < identity;
    const objects = e.objects.filter(o => o.kind !== "actor" || identity === 1 || known && o.id === e.actor)
      .map(({ kind, id }) => ({ kind, id }));
    if (!objects.length) continue;
    const row = { id: e.id, at: start + Math.floor((e.at - start) / resolution) * resolution,
      type: e.type, objects, actor: known ? e.actor : null };
    for (const k of labels) if (named(e[k])) row[k] = e[k];
    for (const k of measures) if (e[k] != null) {
      if (!Number.isFinite(e[k])) throw new Error(`Invalid observation: ${k}`);
      row[k] = e[k];
    }
    events.push({ row, time: e.at });
  }
  const availability = (log.availability ?? []).map(({ resource, from, to, capacity }) => {
    if (!named(resource) || ![from, to, capacity].every(Number.isFinite) || from >= to || capacity < 0)
      throw new Error("Invalid resource calendar");
    return { resource: identity === 1 ? resource : null, from: Math.max(start, from), to: Math.min(end, to), capacity };
  }).filter(r => r.from < r.to);
  return { ...base, availability, events: events.sort((a, b) => a.time - b.time).map(e => e.row),
    incomplete: Boolean(log.incomplete || sample < 1 || omit.length), censoredAt: end };
}

function traces(events) {
  const paths = new Map();
  for (const e of events) for (const o of e.objects) {
    const key = ref(o);
    if (!paths.has(key)) paths.set(key, { kind: o.kind, id: o.id, events: [] });
    paths.get(key).events.push(e);
  }
  return [...paths.values()];
}

export function replay(log, until = log.end) {
  if (!log.events || until < log.start || until > log.end) throw new Error("Replay requires an observed prefix");
  return traces(log.events.filter(e => e.at < until)).map(({ kind, id, events }) => ({
    kind, id, state: events.at(-1).type, first: events[0].at, last: events.at(-1).at,
    leftCensored: !events.some(e => e.type === "arrive"), rightCensored: !events.some(e => terminal.has(e.type)),
  }));
}

export function demand(log, boundary, generated) {
  const { mode, exogenous, endogenous, origin } = boundary;
  if (!["historical", "conditional", "generative"].includes(mode) || !exogenous.length || !endogenous.length ||
      new Set([...exogenous, ...endogenous]).size !== exogenous.length + endogenous.length ||
      mode !== "generative" && generated || mode === "generative" && (!generated || log))
    throw new Error("Ambiguous demand boundary");
  if (mode === "historical") return replay(log);
  if (mode === "generative") return generated();
  // Only the prefix and observed exogenous events can cross the boundary.
  const initial = replay(log, origin).filter(o => o.kind === "issue" && o.rightCensored);
  const incoming = log.events.filter(e => e.at >= origin && exogenous.includes(e.type));
  const ids = [...initial.map(o => o.id), ...incoming.map(e => e.objects.find(o => o.kind === "issue")?.id)];
  if (!ids.every(named) || new Set(ids).size !== ids.length) throw new Error("Ambiguous or repeated demand");
  return { initial, incoming };
}

const byActor = events => Object.values(group(events.filter(e => e.actor), e => e.actor, xs => xs));
const values = (xs, key) => xs.map(e => e[key]).filter(Number.isFinite);
const concentration = xs => sum(Object.values(counts(xs)).map(n => (n / xs.length) ** 2));
const gaps = es => es.slice(1).map((e, i) => e.at - es[i].at);
const bucket = (xs, key, value) => group(xs.filter(e => Number.isFinite(e[value]) && key(e) != null),
  key, es => ({ n: es.length, mean: mean(values(es, value)) }));

// The registry is also the allow-list for fit objectives and aggregate imports.
function pattern(level, interpretation, requires, estimator, read, role = "validation") {
  return Object.freeze({ level, interpretation, population: `observed ${level}`, requires, estimator,
    aggregation: "within window", distance: "wasserstein", uncertainty: "replicate / contiguous block",
    role, read });
}
const field = (level, type, label, key, role = "validation") =>
  pattern(level, label, [type], key, es => values(es, key), role);
const count = (level, type, label, role = "validation") =>
  pattern(level, label, [type], "count", es => [es.length], role);
export const patterns = Object.freeze({
  rhythm: pattern("individual", "Activity hour", ["work"], "hour", es => es.map(e => e.at % 24)),
  selection: field("individual", "work", "Selected priority", "priority"),
  responsiveness: field("individual", "approve", "Time to review", "latency"),
  interruptions: count("individual", "switch", "Context changes"),
  inactivity: pattern("individual", "Idle gaps", ["work"], "elapsed", es => byActor(es).flatMap(gaps)),
  workload: pattern("individual", "Work slots per actor", ["work"], "slots", es => byActor(es).map(a => a.length)),
  specialization: pattern("team", "Actor repository concentration", ["work"], "HHI",
    es => byActor(es.filter(e => e.repo)).map(a => concentration(a.map(e => e.repo)))),
  ownership: field("team", "approve", "Owner review", "owned"),
  collaboration: pattern("team", "Distinct reviewers by team", ["approve"], "distinct",
    es => Object.values(group(es.filter(e => e.actor && e.team), e => e.team, a => new Set(a.map(e => e.actor)).size))),
  concentration: pattern("team", "Review concentration", ["approve"], "HHI",
    es => Object.values(group(es.filter(e => e.actor && e.team), e => e.team, a => concentration(a.map(e => e.actor))))),
  arrivals: count("repository", "arrive", "Demand", "calibration"),
  throughput: count("repository", "complete", "Deliveries", "calibration"),
  dailyThroughput: pattern("repository", "Deliveries per complete day", ["complete"], "daily counts",
    (es, { start, end, lens }) => {
      if (24 % (lens?.resolution ?? 1)) return [];
      const days = Array(Math.floor((end - start) / 24)).fill(0);
      for (const e of es) {
        const day = Math.floor((e.at - start) / 24);
        if (day >= 0 && day < days.length) days[day]++;
      }
      return days;
    }, "calibration"),
  backlogAge: pattern("repository", "Open age at cutoff", ["arrive", "complete"], "right-censored age",
    (_es, log) => replay({ ...log, events: log.events.filter(e => e.type === "arrive" || terminal.has(e.type)) })
      .filter(o => o.kind === "issue" && !o.leftCensored && o.rightCensored)
      .map(o => log.end - o.first)),
  rework: count("repository", "invalidate", "Invalidations"),
  abandonment: count("repository", "abandon", "Explicit abandonment"),
  contention: field("infrastructure", "start", "Queue time", "queue", "calibration"),
  execution: field("infrastructure", "finish", "Completed service time", "duration", "calibration"),
  retries: count("infrastructure", "retry", "Repeat attempts"),
  cancellations: count("infrastructure", "cancel", "Cancelled jobs"),
  dependencies: field("enterprise", "notify", "Cross-team edges", "crossTeam"),
  adoption: count("enterprise", "automate", "Automated tasks"),
  maintenance: field("enterprise", "maintain", "Upkeep hours", "cost", "development"),
  failures: pattern("enterprise", "Repositories failing together", ["failed"], "simultaneous failures",
    es => Object.values(group(es.filter(e => e.repo), e => e.at, a => new Set(a.map(e => e.repo)).size))),
  recovery: field("enterprise", "recover", "Incident duration", "duration"),
  repeatReports: count("repository", "repeat-report", "Reports with a previous similar indication", "calibration"),
  postmortemUse: count("team", "lesson-adoption", "Postmortem adoptions", "calibration"),
  closureTime: field("repository", "case-closure", "Days from alert to closure", "duration", "calibration"),
  lessonTransit: field("team", "lesson-receipt", "Days from report to receipt", "latency", "calibration"),
  departures: count("enterprise", "departure", "Employee departures", "calibration"),
  controlUpkeep: count("infrastructure", "control-upkeep", "Control maintenance tasks", "calibration"),
  stackMiss: field("enterprise", "stack-audit", "Joint misses on same-stack challenges", "accepted", "calibration"),
  sourceMiss: field("enterprise", "source-audit", "Joint misses with only evidence shared", "accepted", "calibration"),
});

export function fingerprint(log, keys = Object.keys(patterns)) {
  return Object.fromEntries(keys.map(k => {
    const p = patterns[k];
    if (!Object.hasOwn(patterns, k)) throw new Error(`Unknown pattern ${k}`);
    if (log.fingerprint) return [k, log.fingerprint[k] ?? []];
    const supported = p.requires.every(t => log.coverage.includes(t));
    return [k, supported ? p.read(log.events.filter(e => p.requires.includes(e.type)), log) : []];
  }));
}

export function responses({ events, coverage, start, end, lens }) {
  const pair = (a, b) => e => e[a] == null || e[b] == null ? null : `${e[a]}:${e[b]}`;
  const rows = type => events.filter(e => e.type === type);
  const periods = rows("period");
  if (!coverage.includes("period") && coverage.includes("ci") && coverage.includes("complete")) {
    const width = lens?.resolution ?? 1;
    const activity = counts(rows("ci").map(e => e.at)), completions = counts(rows("complete").map(e => e.at));
    for (let t = start; t + width <= end; t += width)
      periods.push({ congestion: activity[t] ?? 0, accepted: completions[t] ?? 0 });
  }
  return {
    reviewByWorkload: bucket(rows("approve"), e => e.workload, "latency"),
    throughputByCongestion: bucket(periods, e => e.congestion, "accepted"),
    acceptanceByBacklogAndActor: bucket(rows("decision"), pair("backlog", "actorType"), "accepted"),
    recoveryByStaffAndShift: bucket(rows("recover"), pair("staff", "onShift"), "duration"),
    effortByInventoryAndAge: bucket(rows("maintain"), pair("inventory", "age"), "cost"),
  };
}

export function mine({ events, availability }) {
  const edges = [], paths = [], motifs = [], waits = [], links = [];
  let handoffs = 0, loops = 0;
  for (const { kind, events: es } of traces(events)) {
    const types = es.map(e => e.type);
    paths.push(JSON.stringify([kind, ...types]));
    const seen = new Set();
    for (let i = 1; i < es.length; i++) {
      const a = es[i - 1], b = es[i], gap = b.at - a.at;
      edges.push(JSON.stringify([kind, a.type, b.type]));
      if (i >= 2) motifs.push(JSON.stringify([kind, types[i - 2], a.type, b.type, gap]));
      waits.push(gap);
      if (a.actor && b.actor && a.actor !== b.actor) handoffs++;
      if (a.type !== b.type && seen.has(b.type)) loops++;
      seen.add(a.type);
    }
  }
  for (const e of events) links.push(e.objects.map(o => o.kind).sort().join("+"));
  const totals = counts(edges.map(k => JSON.stringify(JSON.parse(k).slice(0, 2))));
  const probabilities = Object.fromEntries(Object.entries(counts(edges)).map(([k, n]) =>
    [k, n / totals[JSON.stringify(JSON.parse(k).slice(0, 2))]]));
  return { edges, paths, motifs, probabilities, waits, handoffs, loops, links: counts(links),
    calendars: availability, service: values(events.filter(e => e.type === "finish"), "duration"),
    abandonment: events.filter(e => e.type === "abandon").length,
    concurrency: Object.values(group(events.filter(e => e.type === "ci"), e => e.at, es => es.length)) };
}

export function conformance(observed, simulated, alphabet) {
  const compare = (a, b) => {
    const x = counts(a), y = counts(b);
    const evidence = [...new Set([...Object.keys(x), ...Object.keys(y)])].flatMap(key => {
      const actual = x[key] ?? 0, predicted = y[key] ?? 0;
      const impossible = JSON.parse(key).slice(1).some(type => !alphabet.includes(type));
      if (actual && predicted && actual * b.length === predicted * a.length) return [];
      return [{ key, actual, predicted, status: impossible ? "impossible" : !predicted ? "missing" :
        !actual || predicted * a.length > actual * b.length ? "excessive" : "deficient",
      explanation: impossible ? "structural" : "parameter or finite support" }];
    });
    return { observed: a.length, simulated: b.length, evidence,
      js: a.length && b.length ? distance(a, b, true).js : null };
  };
  return { transitions: compare(observed.edges, simulated.edges), variants: compare(observed.paths, simulated.paths),
    motifs: observed.motifs.length && simulated.motifs.length ? distance(observed.motifs, simulated.motifs, true).js : null,
    waiting: wasserstein(observed.waits, simulated.waits),
    service: wasserstein(observed.service, simulated.service) };
}
