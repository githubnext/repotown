import { createInvestigation } from "../investigation.js";
import { freeze, whole } from "../playbooks/manifest.js";
import { normalizeCalendar, onDuty, utcToSeconds } from "../playbooks/calendar.js";
import { fail, oneOf, random } from "../util.js";
import { silentDependency } from "./silent-dependency.js";
import { maintainerPair } from "./trusted-maintainer.js";
import { epidemicPair } from "./phishing-epidemic.js";
import { FRIDAY_START } from "./response.js";

const sources = ["audit", "application", "infrastructure"];
const profiles = {
  complete: {}, partial: { coverage: .65, sampling: .9, correlation: .8, uncertainty: .2, duplicate: .1,
    rules: [{ match: { org: "delta" }, instrumented: false }, { match: { source: "application" }, skew: -15 }] },
  short: { retention: 180 }, delayed: { ingestion: 480, jitter: 720 },
  outage: { outage: .45, group: "regional", window: 720 },
  restricted: { access: "approval", rules: [{ match: { org: "port" }, access: "open" },
    { match: { sensitivity: "public" }, access: "open" }, { match: { org: "delta" }, access: "denied" }] },
  adaptive: { sampling: .35, rules: [{ match: { tier: "alert" }, sampling: 1 }] },
};

function observation({ policy, coverage, days, delay, services = 3 }) {
  oneOf(policy, [...Object.keys(profiles), ...sources], "instrumentation");
  whole(services, 0, sources.length, "services");
  const base = profiles[policy] ?? {};
  const excluded = sources.filter((s, i) => sources.includes(policy) ? policy !== s : i >= services);
  return { ingestCost: .02, storageCost: .003, queryCost: .01, ...base,
    ...(coverage != null && { coverage: coverage / 100 }), ...(days != null && { retention: days * 1440 }),
    ...(delay != null && { ingestion: delay }), rules: [...base.rules ?? [],
      ...excluded.map(source => ({ match: { source }, instrumented: false }))] };
}

// An explicit sensor vocabulary. Neither private fields nor new event types
// become visible merely because an upstream scenario starts emitting them.
const sensors = {
  identity: [0, "identity"], granted: [0, "identity"], delegated: [0, "identity"], repository: [0, "repository"],
  message: [1, "communication"], interaction: [1, "communication"], encounter: [1, "communication"],
  accepted: [0, "identity"], report: [0, "communication"], inspected: [0, "inspection"], inspection: [2, "inspection"],
  source: [0, "change"], build: [2, "workflow"], artifact: [2, "artifact"], published: [0, "release"],
  available: [1, "dependency"], installed: [0, "repository"], "service-build": [2, "workflow"],
  image: [2, "artifact"], deployed: [2, "deployment"], consumed: [1, "service"], disclosed: [0, "advisory"],
};
const previous = { build: "source", artifact: "build", published: "artifact", available: "published",
  image: "service-build", deployed: "image", consumed: "deployed" };
const version = input => typeof input === "string" ? input : `${input.name}@${input.version}`;

// Derive correlation keys from observed package manifests, build stamps and
// message envelopes, not the grader's materials/parents. Collisions stay disputed.
function receipt(row) {
  const { type, repo, actor, at, channel } = row;
  const subject = type === "disclosed" ? `${row.subject}@${row.range}` : row.subject;
  const service = ["service-build", "image", "deployed", "consumed"].includes(type);
  const stamp = service ? `${repo}:${at}` : subject;
  const inputs = [], outputs = [`${type}:${stamp}`];
  if (previous[type]) inputs.push(`${previous[type]}:${stamp}`);
  if (["installed", "service-build"].includes(type)) for (const item of row.inputs) inputs.push(`available:${version(item)}`);
  if (type === "granted") inputs.push(`identity:${subject}`);
  if (type === "source") inputs.push(`message:${subject}`, `delegated:${actor}`);
  if (type === "message") inputs.push(`repository:${repo}`);
  if (type === "interaction") outputs.push(`channel:${subject}:${channel}`);
  if (type === "encounter") {
    inputs.push(`channel:${subject}:${channel}`);
    outputs.push(`seen:${subject}:${actor}`);
  }
  if (type === "accepted") inputs.push(`seen:${subject}:${actor}`);
  const signal = type === "disclosed" ? "alert" : row.mismatch || row.anomaly || row.cue ||
    type === "report" || row.finding === "concern" ? "concern" : row.finding === "clear" ? "clear" : null;
  const origin = type === "report" || type === "encounter" ? `witness:${subject}:${row.independent ? actor : "shared"}` : row.id;
  return { type, actor, subject, inputs, outputs, signal, origin,
    candidate: ["source", "interaction", "message"].includes(type) };
}

export function blindHistory(seed) {
  whole(seed, 0, 0xffffffff, "seed");
  const scenario = seed % 3;
  let rows, roots;
  if (scenario === 2) {
    const pair = epidemicPair(seed);
    pair.advance();
    const { events, cases } = pair.investigation();
    rows = events;
    roots = cases.filter(c => c.incident).map(c => c.subject);
  } else {
    let save;
    if (scenario === 1) {
      const pair = maintainerPair(seed);
      for (let i = 0; i < 14; i++) pair.advance();
      save = pair.incident.graph.save();
    } else save = silentDependency(seed).save();
    rows = save.audit.events;
    roots = save.audit.faults.map(version);
  }
  const events = rows.filter(e => Object.hasOwn(sensors, e.type)).map(e => {
    const [index, entityType] = sensors[e.type];
    return { ...e, org: e.org ?? e.repo?.split("/")[0] ?? "desk", entityType, source: sources[index],
      tier: ["disclosed", "report", "inspection", "inspected"].includes(e.type) ? "alert" : "detail",
      sensitivity: e.public ? "public" : "internal" };
  });
  return freeze({ seed, events, roots, horizon: [2880, 20160, 1440][scenario] });
}

function truth(history, at) {
  const affected = new Set(), edges = [], events = [];
  for (const e of history.events) {
    if (e.at > at) break;
    const start = history.roots.includes(e.subject) && ["source", "interaction", "message"].includes(e.type);
    const causes = (["accepted", "encounter"].includes(e.type) ? e.parents : e.materials)
      .filter(id => affected.has(id));
    if (!start && !causes.length) continue;
    affected.add(e.id);
    events.push(e);
    for (const from of causes) edges.push(`${from}:${e.id}`);
  }
  return { events, affected, edges };
}

function grade(history, state, book) {
  const { events, affected, edges } = truth(history, state.at);
  const subject = id => book.get(id)?.subject;
  const right = id => history.roots.includes(subject(id));
  const ids = new Set(state.nodes);
  const selected = state.edges.filter(e => ids.has(e.from) && ids.has(e.to) && ["observed", "inferred"].includes(e.status));
  const matches = selected.filter(e => edges.includes(`${book.get(e.from).row.id}:${book.get(e.to).row.id}`));
  const hits = state.nodes.filter(id => affected.has(book.get(id).row.id));
  const root = state.evidence.find(e => e.subject === state.root);
  const holds = state.actions.filter(a => a.action === "contain");
  const first = state.timeline.find(a => a.action === "hypothesis" && a.confidence >= .5 && right(a.support[0]) ||
    a.action === "attribute" && right(a.id));
  const hold = holds.find(a => right(a.id));
  const errors = state.hypotheses.map(h => (h.confidence - Number(right(h.support[0]))) ** 2);
  const start = events[0]?.at ?? 0;
  const label = e => `${e.type} · ${e.subject} +${e.at}m`;
  const labels = new Map(events.map(e => [e.id, label(e)]));
  const recovered = new Set(matches.map(e => `${book.get(e.from).row.id}:${book.get(e.to).row.id}`));
  const missing = edges.filter(k => !recovered.has(k)).map(k => k.split(":").map(id => labels.get(Number(id))).join(" → "));
  return { roots: [...new Set(events.filter(e => history.roots.includes(e.subject)).map(e => e.subject))],
    missing, correct: hits, correctEdges: matches, truth: events.map(label),
    metrics: { entityPrecision: hits.length / (ids.size || 1), entityRecall: hits.length / (events.length || 1),
      edgePrecision: matches.length / (selected.length || 1), edgeRecall: matches.length / (edges.length || 1),
      attribution: Number(!!root && right(root.id)), falseAttribution: Number(!!root && !right(root.id)),
      blastError: Math.abs(ids.size - events.length), brier: errors.length ? errors.reduce((a, b) => a + b) / errors.length : -1,
      firstHypothesis: first ? first.at - start : -1, containmentMinutes: hold ? hold.at - start : -1,
      unnecessary: holds.filter(a => !right(a.id)).length, uncertainty: state.uncertainty, receipts: state.evidence.length,
      unresolved: Number(!hold) } };
}

export function blindDesk(history, config, active = true) {
  const { hours = 6, queries = 16, policy } = config;
  const adaptive = policy === "adaptive";
  const service = subscriber(history);
  return createInvestigation({ events: history.events, seed: history.seed, policy: observation(config),
    end: history.horizon, onAdvance: service.advance,
    minutes: 60 * hours, queries, budget: adaptive ? 24 : 48, attention: hours * 80, calls: 56,
    receipt, respond: active ? service.respond : null,
    grade: (state, book) => ({ ...grade(history, state, book), downstream: service.read() }),
    inspect(subject) {
      const draw = random(JSON.stringify(["lab", history.seed, subject]))();
      return draw < .1 ? null : draw < (history.roots.includes(subject) ? .9 : .15) ? "concern" : "clear";
    } });
}

export function investigatorRule(state, active, adaptive) {
  const { remaining, hypotheses, evidence, actions, timeline, at } = state;
  const canQuery = remaining.queries && remaining.attention && remaining.minutes >= 10 && remaining.budget >= 1;
  if (canQuery && !timeline.some(a => a.at === at && a.action === "query")) return { action: "query" };
  const best = hypotheses[0];
  if (!best) return null;
  const id = best.support[0];
  const has = action => actions.some(a => a.action === action && a.subject === best.subject);
  if (adaptive && remaining.minutes >= 15 && remaining.budget >= 3 && !timeline.some(a => a.action === "instrument"))
    return { action: "instrument", id };
  if (adaptive && canQuery && remaining.minutes >= 30 && remaining.budget >= 5 &&
      !evidence.some(e => e.type === "inspection" && e.subject === best.subject)) return { action: "inspect", id };
  if (best.confidence >= .5 && state.root !== best.subject && remaining.minutes >= 5)
    return { action: "attribute", id, confidence: best.confidence };
  if (active && best.confidence >= .8) {
    if (!has("escalate") && remaining.minutes >= 5) return { action: "escalate", id };
    if (!has("contain") && remaining.minutes >= 10) return { action: "contain", id };
    if (has("contain") && !has("remediate") && remaining.minutes >= 15) return { action: "remediate", id };
  }
  return null;
}

// The Friday Release's UTC start and workweek. The subscriber can quarantine
// immediately, but only a staffed shift can finish a requested replacement.
const start = utcToSeconds(FRIDAY_START);
const calendar = normalizeCalendar({}, "subscriber");
function subscriber(history) {
  const lookup = new Map(history.events.map(e => [e.id, e]));
  const deployments = history.events.filter(e => e.type === "deployed" || e.type === "accepted" && history.seed % 3 === 2);
  const running = new Map(), holds = new Set(), repairs = new Set();
  const matches = (items, set) => items.some(item => set.has(item));
  const affected = new Set(history.roots);
  let now = 0, customerMinutes = 0, blocked = 0, repaired = 0;
  function advance(until) {
    for (const e of deployments) {
      const due = e.at + 60;
      if (due <= now || due > until) continue;
      const build = e.type === "deployed" && lookup.get(lookup.get(e.materials[0]).materials[0]);
      const items = build ? build.inputs.map(version) : [e.subject];
      if (matches(items, holds)) blocked++;
      else running.set(e.id, { since: due, users: e.users ?? 100, items });
    }
    const completed = [];
    for (const [id, service] of running) {
      let end = until;
      if (matches(service.items, repairs)) {
        for (let t = Math.max(now, service.since); t < until; t += 15) {
          if (!onDuty(start + t * 60, calendar)) continue;
          end = t;
          completed.push(id);
          break;
        }
      }
      if (!matches(service.items, holds) && matches(service.items, affected))
        customerMinutes += service.users * (end - Math.max(now, service.since));
    }
    for (const id of completed) running.delete(id);
    repaired += completed.length;
    now = until;
  }
  function respond(action, subject) {
    if (action === "contain") holds.add(subject);
    if (action === "remediate") repairs.add(subject);
  }
  return { advance, respond, read: () => ({ customerMinutes, blocked, repaired, contained: Number(matches(history.roots, holds)) }) };
}

export function blindPair(seed, config) {
  const history = blindHistory(seed);
  const twins = [false, true].map(active => ({ active, host: blindDesk(history, config, active) }));
  let round = 0;
  function advance() {
    if (round >= 14) fail("Investigation ends at round 14");
    const at = Math.floor(++round * history.horizon / 14);
    for (const { active, host } of twins) {
      host.desk.advance(at);
      for (let i = 0; i < 4; i++) {
        let next;
        host.desk.decide(state => (next = investigatorRule(state, active, config.policy === "adaptive")));
        if (!next) break;
      }
    }
  }
  function measures() {
    const [passive, active] = twins;
    const replay = passive.host.evaluate(), { metrics: closed, downstream } = active.host.evaluate();
    const { ingestion, storage, queries, hours } = active.host.billing();
    return { round, ...replay.metrics, closedRecall: closed.edgeRecall,
      passiveMinutes: replay.downstream.customerMinutes, ...downstream,
      unnecessary: closed.unnecessary, containmentMinutes: closed.containmentMinutes, unresolved: closed.unresolved,
      telemetryDollars: ingestion + storage, queryDollars: queries, hours, totalCost: ingestion + storage + queries + 60 * hours };
  }
  return { advance, measures };
}
