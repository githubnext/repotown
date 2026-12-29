import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import protocol from "../../spec/empirical/predictive-protocol.json" with { type: "json" };
import { continuation } from "../../public/cracktro/studies/continuation-model.js";
import { seedFor } from "../../public/forecast/sampling.js";
import { group, mean, sum, variance } from "../policy/statistics.mjs";
import { writePrivate } from "./enterprise.mjs";
import { digest, draws } from "./enterprise-validation.mjs";
import { asOf, classes, ingest } from "./receipts.mjs";
import { boundary, ensemble, partitions, reconstruct } from "./reconstruction.mjs";
import { generated, implementation, local, supports } from "./continuation.mjs";
import { evolvingSchedule, portfolioDraw } from "./adequacy-panel.mjs";
import { referenceCohort } from "./predictive-reference.mjs";
import { baselineRegistry, competitors } from "./predictive-baselines.mjs";
import { condition, exposures, fitPredictive } from "./predictive-fit.mjs";
import { maintenance, projection, record } from "./predictive-metrics.mjs";
import { learn, report } from "./predictive-report.mjs";

const week = 168;
const { horizons, modes, seed, draws: budget } = protocol;
const read = file => JSON.parse(readFileSync(file, "utf8"));
const code = () => digest([implementation(), protocol, ...["predictive", "predictive-fit", "predictive-reference",
  "predictive-baselines", "predictive-metrics", "predictive-report", "adequacy-panel"].map(name =>
  readFileSync(new URL(`./${name}.mjs`, import.meta.url), "utf8"))]);
const options = { installation: true, feedback: true, maintenance: true };
const families = {
  combined: {}, renewal: { renewal: 6 }, hazard: { hazard: true }, shock: { hazard: true, correlated: true },
  aging: { hazard: true, lifecycle: true }, reliable: { hazard: true, reliability: true },
  agingReliable: { hazard: true, lifecycle: true, reliability: true },
  lifecycle: { hazard: true, correlated: true, lifecycle: true, reliability: true },
  fixed: { hazard: true, correlated: true, lifecycle: true, reliability: true, fixed: true },
};

function synthetic(split, reveal) {
  return referenceCohort(protocol, split, reveal).map(row => {
    const coverage = row.repositories.map(repo => ({ repo, start: 0, end: row.end, status: "complete",
      types: Object.values(classes).flat() }));
    const store = ingest([{ source: "enterprise", observedAt: 0, coverage, events: row.events }],
      `synthetic-predictive-${row.seed}`);
    return { store, plan: boundary(), start: 0, end: row.end, origins: [row.origin], enterprise: row.seed,
      archetype: "multi-repository", scope: "enterprise", source: "synthetic", scenario: row.scenario, truth: row.truth };
  });
}

// Each manifest row is an independently authorized enterprise or a repository
// holdout. Repeated enterprise IDs remain one sampling unit.
export function empirical(data) {
  const seen = new Set();
  return data.cohorts.map(c => {
    if (c.authorized !== true || typeof c.enterprise !== "string" || !c.enterprise || !c.archetype ||
        !["enterprise", "repository"].includes(c.scope) ||
        c.boundary || c.question && c.question !== "enterprise" || c.intervention || !c.origins?.length)
      throw Error("Expected an authorized predictive cohort");
    const panel = local(c, false);
    const repos = new Set(panel.store.events.map(e => e.repo));
    if (c.scope === "repository" && repos.size !== 1 || [...repos].some(r => seen.has(r)))
      throw Error("Overlapping or invalid repository holdout");
    for (const repo of repos) seen.add(repo);
    return { ...panel, enterprise: c.enterprise, archetype: c.archetype, scope: c.scope,
      classified: c.classified === true, measured: c.measured === true };
  });
}

export function coverage(prefix, start, panel, repos) {
  const supported = supports(prefix, start);
  const needed = ["arrive", "complete", "abandon", "reopen", "install", "remove", "maintain", "automate"];
  if (panel.source === "synthetic" || panel.measured) needed.push("work");
  const missing = needed.filter(t => !supported.includes(t) || [...repos].some(repo => {
    const spans = prefix.coverage.filter(c => c.repo === repo && c.types.includes(t) && c.end > start);
    return !spans.length || spans.some(c => c.status !== "complete");
  }));
  if (prefix.conflicts.length) missing.push("conflicting receipts");
  if (panel.source !== "synthetic" && !panel.classified) missing.push("unclassified work");
  return missing;
}

function sharedRelease(prefix, draw, start) {
  const weeks = new Map();
  for (const e of prefix.events) if (e.category === "dependency" && e.type === "arrive") {
    const w = Math.floor((e.at - start) / week);
    if (!weeks.has(w)) weeks.set(w, new Set());
    weeks.get(w).add(e.repo);
  }
  const hits = [...weeks.values()].filter(s => s.size > 1).length;
  if (hits < 2) return null;
  const pins = draw.assets.flatMap(a => Object.keys(a.dependencies));
  const pin = pins.find(k => new Set(draw.assets.filter(a => a.dependencies[k]).map(a => a.repo)).size > 1);
  if (!pin) return null;
  return { pin, major: Math.max(...draw.assets.map(a => Number(a.dependencies[pin]?.split(".")[0] ?? 0))),
    probability: Math.min(1, hits * week / (prefix.until - start)) };
}

function scenario(draw, family, config, shared) {
  const model = families[family];
  const { hazard = false, lifecycle = false, reliability = false, renewal = 0, correlated } = model;
  return { ...draw, predictive: { hazard, lifecycle, reliability, renewal, ...(hazard && config),
    shared: correlated ? shared : null } };
}

function run(draw, demand, schedule, stream, hours) {
  if (demand.some(maintenance)) throw Error("Protected maintenance intake");
  const simulation = continuation(draw, demand, { ...options, schedule }, stream);
  for (let i = 0; i < hours; i++) simulation.step();
  return simulation.evidence();
}

function initialize(prefix, key, enterprise, start, peers) {
  const state = reconstruct(prefix, [], Number.MAX_SAFE_INTEGER);
  const local = exposures(prefix, enterprise, start);
  const initial = ensemble(state, budget.initial, key).draws.map(d =>
    condition(portfolioDraw(state, d), [...peers, ...local], enterprise, prefix));
  return { initial, local, shared: sharedRelease(prefix, initial[0], start) };
}

function training(panel, prefix, key, peers, sbc) {
  const split = prefix.until - 2 * week;
  const { incoming, schedule, prefix: earlier } = partitions(panel.store, split, prefix.until, panel.plan);
  const { initial, local, shared } = initialize(earlier, key, panel.enterprise, panel.start, peers);
  const observed = prefix.events.filter(e => e.at >= split);
  const measure = (draw, events) => {
    const { daily, path } = projection(draw, events, 2 * week);
    const faults = Array(14).fill(0);
    for (const e of events) if (e.type === "automate" && e.result === "failure")
      faults[Math.floor((e.at - split) / 24)]++;
    return { upkeepArrivals: daily.map(r => r.arrivals), upkeepStock: path.map(r => r.maintenanceStock),
      dailyThroughput: daily.map(r => r.product), upkeepEffort: daily.map(r => r.effort), workflowFaults: faults };
  };
  const evaluate = (point, stream) => {
    const draw = scenario(initial[stream % initial.length], protocol.primary, { intensity: 1, ...point }, shared);
    const changes = evolvingSchedule(earlier, draw, schedule, 2 * week, stream);
    return measure(draw, run(draw, incoming, changes, stream, 2 * week));
  };
  const serviced = new Set(prefix.events.filter(e => maintenance(e.objects[0]) && e.type === "work" &&
    e.actorType === "person").map(e => e.objects[0].id));
  const support = { linked: sum(local.map(r => sum(Object.values(r.counts)))), weeks: sum(local.map(r => r.weeks)),
    serviced: panel.measured || panel.source === "synthetic" ? serviced.size : 0, runs: sum(local.map(r => r.runs)) };
  const actual = measure(initial[0], observed);
  const fit = fitPredictive(actual, evaluate, key, support, sbc);
  const pilot = Array.from({ length: budget.streams }, (_, i) => {
    const stream = seedFor(key, "pilot", i), draw = initial[0];
    const calendar = evolvingSchedule(earlier, draw, schedule, 2 * week, stream);
    const counts = family => sum(measure(draw, run(scenario(draw, family, { intensity: 1 }, shared),
      incoming, calendar, stream, 2 * week)).upkeepArrivals);
    return counts(protocol.primary) - counts(protocol.reference);
  });
  const streams = Math.abs(mean(pilot)) <= 2 * Math.sqrt(variance(pilot) / pilot.length) ? budget.maxStreams : budget.streams;
  return { fit, streams, pilot, support };
}

function history(panel, prefix) {
  return projection({ origin: panel.start, items: [], assets: [] },
    prefix.events.filter(e => e.at >= panel.start), prefix.until - panel.start).daily;
}

export function freezeWindow(panel, origin, lock, sbc = false) {
  const { start, enterprise, archetype, scope, source } = panel;
  const supported = horizons.filter(h => origin + h <= panel.end);
  const hours = supported.at(-1);
  const base = { origin, enterprise, archetype, scope, source, supported };
  if (!hours || origin - start < 4 * week || (origin - start) % 24) return { ...base, reason: "insufficient history or follow-up" };
  const { prefix, incoming, schedule, fingerprints } = partitions(panel.store, origin, origin + hours, panel.plan);
  const repos = [...new Set(prefix.events.map(e => e.repo))];
  const missing = coverage(prefix, start, panel, repos);
  if (missing.length) return { ...base, reason: missing.join(", ") };
  if (incoming.some(i => !["issue", "external", "incident"].includes(i.kind)))
    throw Error("Expected classified external intake");
  const key = seedFor(seed, enterprise, scope, origin);
  const { initial, shared } = initialize(prefix, key, enterprise, start, lock.peers);
  const { fit, streams, pilot, support } = training(panel, prefix, key, lock.peers, sbc);
  const daily = history(panel, prefix);
  const maxIntake = Math.max(...daily.map(d => d.intake));
  const regime = maxIntake > 50 ? "outside" : maxIntake > 10 ? "batched" : "steady";
  const params = "mixture" in fit ? draws(fit.mixture, budget.parameters, key).map(p => p.config) : [{}];
  const first = initial[0];
  const baseline = baselineRegistry(daily, { origin, productStock: first.items.filter(i => ["issue", "external"].includes(i.kind)).length,
    maintenanceStock: first.items.filter(maintenance).length }, lock.means);
  const forecasts = [], baselines = [], cache = new Map();
  const thresholds = record(supported, h => record(protocol.targets, k => {
    const series = daily.map(d => d[k]);
    if (!series.every(Number.isFinite)) return 1 + (k === "productStock" ? first.items.length : first.items.filter(maintenance).length);
    return Math.max(1, Math.ceil(mean(series) * h / 24 + 2 * Math.sqrt(variance(series) * h / 24)));
  }));
  for (const mode of modes) {
    const demands = Array.from({ length: mode === "conditional" ? 1 : budget.demand }, (_, j) =>
      mode === "conditional" ? incoming : generated(prefix.events, panel.plan, start, origin, hours, seedFor(key, "demand", j)));
    for (let j = 0; j < budget.baseline; j++) for (const h of supported)
      baselines.push({ mode, h, ...baseline(demands[j % demands.length], h, seedFor(key, "baseline", j)) });
    for (const [demand, intake] of demands.entries()) for (let stream = 0; stream < streams; stream++) {
      const random = seedFor(key, "path", stream);
      for (const [index, draw] of initial.entries()) {
        const evolving = evolvingSchedule(prefix, draw, schedule, hours, random);
        for (const [parameter, point] of params.entries()) for (const family of Object.keys(families)) {
          const state = scenario(draw, family, { intensity: 1, ...point }, shared);
          const changes = families[family].fixed ? schedule : evolving;
          const id = digest([mode, demand, stream, { ...state, seed: 0 }, changes]);
          if (!cache.has(id)) {
            const { path } = projection(state, run(state, intake, changes, random, hours), hours);
            cache.set(id, supported.map(h => path[h / 24 - 1]));
          }
          forecasts.push({ family, stream, initial: index, parameter, demand, mode, paths: cache.get(id) });
        }
      }
    }
  }
  return { ...base, fit, streams, pilot, support, regime, forecasts, baselines, thresholds, fingerprints, repos, initial,
    shared, incoming, schedule: initial.map(d => evolvingSchedule(prefix, d, schedule, hours, key)) };
}

function reveal(w, panel) {
  if (w.reason) return [];
  const { origin, supported } = w;
  const inputs = partitions(panel.store, origin, origin + supported.at(-1), panel.plan);
  if (digest(inputs.fingerprints) !== digest(w.fingerprints)) throw Error("Changed predictive partition");
  return supported.flatMap((h, i) => {
    const view = asOf(panel.store, origin + h, panel.end);
    const events = view.events.filter(e => e.at >= origin);
    if (coverage(view, origin, panel, w.repos).length || events.some(e => !w.repos.includes(e.repo))) return [];
    const actual = projection(w.initial[0], events, h).path.at(-1);
    return modes.map(mode => {
      const samples = w.forecasts.filter(f => f.mode === mode).map(f => ({ ...f.paths[i], family: f.family,
        initial: f.initial, parameter: f.parameter, demand: f.demand, stream: f.stream }));
      const models = group(samples, s => s.family, xs => xs);
      for (const name of competitors) models[name] = w.baselines.filter(b => b.h === h && b.mode === mode).map(b => b[name]);
      return { h, mode, origin, enterprise: w.enterprise, samples, models, actual, thresholds: w.thresholds[h],
        scope: w.scope, archetype: w.archetype, regime: w.regime, scenario: panel.scenario,
        measured: panel.source === "synthetic" || panel.measured, fit: w.fit.status };
    });
  });
}

function worker(w, fingerprint) {
  if (!w?.fit?.mixture) throw Error("Worker needs a complete predictive posterior");
  return { version: 1, kind: "calibrated", study: protocol.study, arm: "Reconstructed", calibration: fingerprint,
    origin: `hour ${w.origin}`, horizons: w.supported, fixed: { ...options, demand: JSON.stringify(w.incoming) },
    controls: {}, factors: {}, mixture: w.fit.mixture.flatMap(p => w.initial.map((draw, i) => ({
      id: `${p.id}-${i}`, weight: p.weight / w.initial.length,
      config: { initialState: JSON.stringify(scenario(draw, protocol.primary, { intensity: 1, ...p.config }, w.shared)),
        environment: JSON.stringify(w.schedule[i]) } }))),
    outcomes: { product: { op: "terminal", metric: "product", direction: "max" } },
    sampling: { seed, blocks: 2, points: 4, method: "stratified", maxTrials: 8 },
    risk: { level: .9, quantiles: [.05, .5, .95] } };
}

export function predictiveCLI(args) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    lock: { type: "string" }, score: { type: "string" }, forecast: { type: "string" }, out: { type: "string" },
  } });
  const [source] = positionals;
  const development = source === "development", syntheticInput = development || source === "confirmation";
  if (positionals.length !== 1 || !values.out || [source, values.lock, values.score, values.forecast].some(x =>
    x && resolve(x) === resolve(values.out)) || [values.lock, values.score, values.forecast].filter(Boolean).length !== Number(!development))
    throw Error("Expected predictive development|confirmation|cohort.json [--lock FILE | --score FILE | --forecast FILE] --out FILE");
  const send = data => writePrivate(values.out, JSON.stringify(data) + "\n");
  const revision = code();
  const load = file => {
    const { fingerprint, ...body } = read(file);
    if (digest(body) !== fingerprint || body.revision !== revision) throw Error("Changed predictive freeze");
    return { fingerprint, ...body };
  };
  if (values.forecast) {
    const archive = load(values.forecast);
    return send(worker(archive.windows[0], archive.fingerprint));
  }
  const panels = reveal => syntheticInput ? synthetic(source, reveal) : empirical(read(source));
  const archive = values.score ? load(values.score) : null;
  const inputs = panels(false);
  const origins = inputs.flatMap(p => p.origins.map((origin, i) => {
    if (i && origin - p.origins[i - 1] < horizons.at(-1)) throw Error("Overlapping predictive origins");
    return { panel: p, origin };
  }));
  const design = digest(origins.map(({ panel: p, origin }) => [p.source, p.enterprise, p.archetype, p.scope,
    p.start, p.end, origin, p.classified ?? false, p.measured ?? false]));
  if (archive) {
    if (archive.design !== design || !archive.windows) throw Error("Changed predictive cohort");
    const truth = syntheticInput ? panels(true) : origins.map(x => x.panel);
    const rows = archive.windows.flatMap((w, i) => reveal(w, truth[i]));
    return send(report(rows, archive, truth, syntheticInput));
  }
  const lock = development ? { peers: [], means: {} } : load(values.lock);
  if (development) {
    const days = origins.flatMap(({ panel, origin }) => {
      const prefix = asOf(panel.store, origin);
      lock.peers.push(...exposures(prefix, panel.enterprise, panel.start));
      return history(panel, prefix);
    });
    lock.means = record(["product", "arrivals", "resolved", "effort"], k => mean(days.map(d => d[k])));
  } else if (!lock.selection || lock.windows) throw Error("Expected development lock");
  const windows = origins.map(({ panel, origin }, i) => {
    const peers = lock.peers.filter(r => r.enterprise !== panel.enterprise);
    return freezeWindow(panel, origin, { ...lock, peers }, development && !i);
  });
  if (development) {
    const truth = panels(true);
    const rows = windows.flatMap((w, i) => reveal(w, truth[i]));
    const body = { revision, ...lock, selection: learn(rows), checks: windows.map(w => w.fit) };
    return send({ ...body, fingerprint: digest(body) });
  }
  const body = { revision, design, lock, windows };
  send({ ...body, fingerprint: digest(body) });
}
