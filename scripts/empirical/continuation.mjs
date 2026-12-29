import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { freeze } from "../../src/engine/playbooks/manifest.js";
import { eventUniform, seedFor } from "../../public/forecast/sampling.js";
import recipe from "../../public/cracktro/studies/reconstructed-enterprise.json" with { type: "json" };
import { continuation } from "../../public/cracktro/studies/continuation-model.js";
import { counts, group, mean, quantile, sum } from "../policy/statistics.mjs";
import { digest, draws } from "./enterprise-validation.mjs";
import { abc, historyMatch, posterior } from "./inference.mjs";
import { asOf, classes, hour, ingest } from "./receipts.mjs";
import { boundary, ensemble, partitions, reconstruct } from "./reconstruction.mjs";
import { baselines, components, discrepancies, measure, paired, prediction } from "./continuation-metrics.mjs";
import { publicPanel, referencePanel } from "./reconstruction-study.mjs";
import { revision, writePrivate } from "./enterprise.mjs";

const record = (keys, f) => Object.fromEntries(keys.map(k => [k, f(k)]));
const read = path => JSON.parse(readFileSync(path, "utf8"));
const seed = recipe.calibration.seed;
const complete = (question) => question === "actions" ? "finish" : "complete";
export function supports(prefix, start) {
  const windows = prefix.coverage.filter(c => c.end > start);
  // Partial observation is evidence about the measured cohort only. Never
  // fill a collection gap with zero events.
  return Object.values(classes).flat().filter(type => {
    const rows = windows.filter(c => c.types.includes(type)).sort((a, b) => a.start - b.start);
    const repositories = new Set(rows.map(c => c.repo));
    return repositories.size && [...repositories].every(repo => {
      let cursor = start;
      for (const c of rows) {
        if (c.repo !== repo) continue;
        if (c.start > cursor || c.status === "unavailable") return false;
        cursor = Math.max(cursor, c.end);
      }
      return cursor >= prefix.until;
    });
  }).sort();
}
export const implementation = () => digest([revision(), ...["continuation", "continuation-metrics", "receipts", "reconstruction",
  "reconstruction-study", "recovery"].map(k => readFileSync(new URL(`./${k}.mjs`, import.meta.url), "utf8")),
  readFileSync(new URL("../../public/cracktro/studies/continuation-model.js", import.meta.url), "utf8"), recipe]);
const intervals = xs => [quantile(xs, .05), quantile(xs, .95)];
const total = m => m.observations.throughput;
const label = { A: "Cold · generated", B: "Cold · observed", C: "Reconstructed · observed",
  D: "Calibrated · observed", E: "Calibrated · generated", simplified: "Simplified · observed",
  population: "Default roster · restored work", coldFit: "Calibrated · cold", mechanism: "Without automation",
  sparse: "Reduced observation", policy: "Proposed intervention", persistence: "Persistence",
  seasonal: "Seasonal bootstrap", queueing: "Empirical queue" };

function simulate(initial, demand, options, random, horizon) {
  const run = continuation(initial, demand, options, random);
  for (let i = 0; i < horizon; i++) run.step();
  return run.evidence();
}

function fitted(panel, origin, design) {
  const { store, plan, start } = panel;
  const width = Math.min(168, 24 * Math.floor((origin - start) / 24));
  if (width < 24) return { status: "no complete training day" };
  const split = origin - width;
  const { prefix, incoming, schedule } = partitions(store, split, origin, plan);
  const training = asOf(store, origin), coverage = supports(training, split);
  const observed = training.events.filter(e => e.at >= split && plan.initialization.includes(e.type));
  if (![complete(plan.question), ...plan.injected].every(t => coverage.includes(t)))
    return { status: "incomplete training coverage" };
  const initial = ensemble(reconstruct(prefix), 2, seedFor(design.seed, "training", split)).draws;
  const measureFit = (state, events) => measure(state, events, width, plan.question, coverage, schedule).calibration;
  const target = measureFit(initial[0], observed);
  if (!target.dailyThroughput.length) return { status: "unobserved throughput" };
  const observables = { ...design.observables };
  if (!target.execution.length) delete observables.execution;
  const parameters = { ...design.parameters };
  if (plan.question === "review") { delete parameters.service; delete parameters.effort; }
  if (plan.question === "actions") { delete parameters.attention; delete parameters.effort; }
  const spec = { ...design, parameters, observables, seed: seedFor(design.seed, "fit", origin) };
  const evaluate = (point, random) => {
    const state = initial[random % initial.length];
    return measureFit(state, simulate(state, incoming, { ...point, schedule }, random, width));
  };
  const history = historyMatch(spec, target, evaluate);
  const result = abc(spec, target, history, evaluate);
  if (!("particles" in result) || result.status !== "complete")
    return { status: result.status, spec, history, target };
  return { status: result.status, spec, history, target, populations: result.populations,
    posterior: posterior(result.particles, spec.parameters) };
}

export function generated(history, plan, start, origin, horizon, random) {
  const days = Math.floor((origin - start) / 24);
  if (!days) return null;
  const events = history.filter(e => plan.injected.includes(e.type) &&
    !["maintenance", "remediation"].includes(e.objects[0].kind) && (e.type !== "submit" || e.objects[0].kind === "workflow"));
  const rows = [];
  for (let day = 0; day * 24 < horizon; day++) {
    const offset = Math.floor(eventUniform(random, "exogenous", day) * days);
    const from = origin - 24 * (1 + offset);
    for (const e of events) {
      if (e.at < from || e.at >= from + 24) continue;
      const at = origin + day * 24 + (e.at - from);
      if (at < origin + horizon) rows.push({ at, id: `sample-${day}-${e.id}`, repo: e.repo,
        kind: e.objects[0].kind, type: e.type, ...(e.type === "submit" && e.labels && { labels: e.labels }) });
    }
  }
  return rows;
}

function scenario(initial, options, demand, schedule) {
  return { initial, demand, options: { ...options, schedule } };
}

export function freezeOrigin(panel, origin, design = recipe.calibration, bank = []) {
  const { plan, store, start, end, horizons, intervention = [] } = panel;
  if (!Number.isFinite(origin) || origin <= start || origin >= end || !horizons.length ||
      !horizons.every((h, i) => Number.isSafeInteger(h) && h > (horizons[i - 1] ?? 0) && h <= 10000))
    throw Error("Expected an in-window origin and increasing hourly horizons");
  const supported = horizons.filter(h => origin + h <= end);
  const horizon = supported.at(-1);
  if (!horizon) return freeze({ origin, horizons, supported, status: "insufficient follow-up" });
  const changes = intervention.filter(c => c.at >= origin && c.at < origin + horizon);
  const inputs = partitions(store, origin, origin + horizon, plan, changes.flatMap(c => [c.type, ...c.affects ?? []]));
  const { prefix, incoming, schedule, feedback, fingerprints } = inputs;
  const coverage = supports(prefix, start);
  const state = reconstruct(prefix, bank);
  if (digest(state) !== digest(reconstruct(prefix, [], Number.MAX_SAFE_INTEGER))) throw Error("Checkpoint reduction mismatch");
  const initSeed = seedFor(design.seed, origin, "states");
  const initial = ensemble(state, 4, initSeed, panel.population === "synthetic");
  const sparse = ensemble(reconstruct({ ...prefix, events: prefix.events.filter(e =>
    classes.environment.includes(e.type) || eventUniform(initSeed, "missing", e.id) >= .25) }), initial.draws.length, initSeed,
  panel.population === "synthetic");
  const fit = fitted(panel, origin, design);
  const mixture = fit.posterior?.mixture;
  const parameters = mixture ? draws(mixture, 3, seedFor(design.seed, origin, "posterior")) : [];
  const days = 24 * Math.floor((origin - start) / 24);
  const empty = { ...initial.draws[0], items: [], actors: [], automation: [], policies: {}, capacity: null, resources: [] };
  const history = days && measure({ ...empty, origin: origin - days }, prefix.events.filter(e => e.at >= origin - days),
    days, plan.question, coverage);
  const forecasts = [];
  const permitted = coverage.includes(complete(plan.question)) && plan.injected.every(t => coverage.includes(t));
  const randoms = [0, 1].map(i => seedFor(design.seed, "simulation", origin, i));
  for (const [random, stream] of randoms.entries()) {
    const synthetic = generated(prefix.events, plan, start, origin, horizon, stream);
    const run = (arm, trial, index = 0, parameter = 0) => {
      const { initial: draw, demand, options } = trial;
      const events = simulate(draw, demand, options, stream, horizon);
      const outcomes = supported.map(h => {
        const m = measure(draw, events, h, plan.question, coverage, options.schedule);
        // Process paths are needed for the calibrated prediction only.
        if (arm !== "D") return { observations: m.observations, path: m.path };
        return m;
      });
      forecasts.push({ arm, initial: index, parameter, random, outcomes });
    };
    if (!permitted) continue;
    if (synthetic) run("A", scenario(empty, {}, synthetic, schedule));
    run("B", scenario(empty, {}, incoming, schedule));
    run("simplified", scenario({ ...empty, items: state.open }, { simplified: true }, incoming, schedule));
    for (const [i, draw] of initial.draws.entries()) {
      run("C", scenario(draw, {}, incoming, schedule), i);
      run("population", scenario({ ...draw, actors: [] }, {}, incoming, schedule), i);
      run("sparse", scenario(sparse.draws[i], {}, incoming, schedule), i);
      run("mechanism", scenario(draw, { automate: false }, incoming, schedule), i);
      for (const [j, p] of parameters.entries()) {
        run("D", scenario(draw, p.config, incoming, schedule), i, j);
        if (!i) run("coldFit", scenario(empty, p.config, incoming, schedule), i, j);
        if (synthetic) run("E", scenario(draw, p.config, synthetic, schedule), i, j);
        if (changes.length) run("policy", scenario(draw, p.config, incoming, [...schedule, ...changes]), i, j);
      }
    }
  }
  const baseline = supported.map(h => history && h % 24 === 0 ? Array.from({ length: 32 }, (_, i) =>
    baselines(history, initial.draws[0], incoming, h, seedFor(design.seed, origin, "baseline", i), plan.question)) : []);
  return freeze({ version: 1, origin, horizons, supported, status: permitted ? fit.status : "missing collection coverage",
    fingerprints: { ...fingerprints, training: digest([start, prefix.events, coverage, design]), intervention: digest(changes),
      initialization: digest(initial), parameters: digest(fit), forecast: digest([forecasts, baseline]) },
    start, plan, feedback, initial, fit, state, incoming, schedule, coverage, forecasts, baseline });
}

export function forecastSpec(frozen) {
  if (frozen.status !== "complete" || frozen.supported.at(-1) > recipe.steps)
    throw Error("Forecast export needs a completed fit within the worker horizon");
  const { initial, fit, origin, supported, incoming, schedule } = frozen;
  return { version: 1, study: "reconstructed-enterprise", arm: "Reconstructed", origin: `hour ${origin}`,
    kind: "calibrated", calibration: digest(frozen.fingerprints), horizons: supported,
    fixed: { demand: JSON.stringify(incoming), environment: JSON.stringify(schedule), question: frozen.plan.question }, controls: {}, factors: {},
    mixture: fit.posterior.mixture.flatMap(p => initial.draws.map((draw, i) => ({
      id: `${p.id}-${i}`, weight: p.weight / initial.draws.length,
      config: { ...p.config, initialState: JSON.stringify(draw) } }))),
    sampling: { blocks: 2, points: 4, method: "stratified", seed, maxTrials: 8 },
    outcomes: { completed: { op: "terminal", metric: { actions: "workflows", review: "merges" }[frozen.plan.question] ?? "completed", direction: "max" } },
    risk: { level: .9, quantiles: [.05, .5, .95] } };
}

function reconstruction(frozen, truth) {
  const { state, initial, coverage } = frozen, { open } = state;
  const work = open.filter(i => !["check", "job", "workflow"].includes(i.kind));
  const running = open.filter(i => i.phase === "running");
  const remaining = initial.draws.map(d => sum(d.items.filter(i => i.phase === "running").map(i => i.remaining)));
  const unfinished = initial.draws.map(d => sum(d.items.filter(i =>
    ["running", "queued", "ready", "changes"].includes(i.phase)).map(i => i.remaining)));
  const actual = truth?.running.every(i => i.remaining != null) ? sum(truth.running.map(i => i.remaining)) : null;
  const [lo, hi] = intervals(remaining);
  return { classes: coverage.length, coverage: counts(state.coverage.map(c => c.status)),
    conflicts: state.conflicts.length, anomalies: state.anomalies.length, repositories: state.repositories.length,
    people: initial.profiles.contributors.length, shared: initial.profiles.shared, roles: initial.profiles.roles,
    phases: counts(open.map(i => i.phase)), backlog: work.length, reviews: work.filter(i => i.phase === "review").length,
    approvals: sum(work.map(i => i.approvals.length)), running: running.length, remaining: [lo, hi],
    serviceSlots: intervals(unfinished), resources: Object.keys(state.resources).length,
    dependencies: sum(work.map(i => i.outstanding.length)), collaboration: state.collaboration.length,
    composition: { observed: open.length, inferred: initial.draws[0].items.filter(i => i.remainingSource === "inferred").length,
      assumed: initial.draws[0].items.filter(i => i.remainingSource === "assumed").length,
      unavailable: open.filter(i => i.age == null).length },
    truth: truth ? { backlog: truth.backlog, reviews: truth.reviews, approvals: truth.approvals, running: truth.running.length,
      remaining: actual, residualScore: truth.running.length ? prediction(remaining, actual) : null } : null };
}

export function scoreOrigin(frozen, panel) {
  const { origin, supported, horizons, plan, forecasts, baseline } = frozen;
  const rows = [];
  if (!supported.length) return { origin, status: frozen.status, unsupported: horizons, rows };
  const binding = partitions(panel.store, origin, origin + supported.at(-1), plan);
  const changes = (panel.intervention ?? []).filter(c => c.at >= origin && c.at < origin + supported.at(-1));
  if (panel.start !== frozen.start || digest(panel.plan) !== frozen.fingerprints.boundary ||
      digest(changes) !== frozen.fingerprints.intervention || digest([forecasts, baseline]) !== frozen.fingerprints.forecast)
    throw Error("Changed frozen design or forecast");
  for (const [k, v] of Object.entries(binding.fingerprints))
    if (v !== frozen.fingerprints[k]) throw Error(`Changed frozen partition: ${k}`);
  const state = reconstruction(frozen, panel.truth?.[origin]);
  const unsupported = horizons.filter(h => !supported.includes(h));
  for (const [index, horizon] of supported.entries()) {
    const revealed = asOf(panel.store, origin + horizon, panel.end);
    const events = revealed.events.filter(e => e.at >= origin);
    const coverage = supports(revealed, origin).filter(t => frozen.coverage.includes(t));
    if (![complete(plan.question), ...plan.injected].every(t => coverage.includes(t)) || !forecasts.length) {
      unsupported.push(horizon); continue;
    }
    const actual = measure({ ...frozen.initial.draws[0], actorMap: null, items: frozen.state.open,
      actors: frozen.initial.profiles.contributors, resources: Object.values(frozen.state.resources) },
    events, horizon, plan.question, coverage, events);
    const models = group(forecasts.filter(f => f.arm !== "policy" || changes.some(c => c.at < origin + horizon)),
      r => r.arm, xs => xs.map(x => x.outcomes[index]));
    const predicted = record(Object.keys(models), k => prediction(models[k].map(total), total(actual)));
    for (const k of ["persistence", "seasonal", "queueing"])
      predicted[k] = prediction(baseline[index].map(b => b[k]), total(actual));
    const details = record(Object.keys(actual.observations), k => ({ actual: actual.observations[k],
      conditional: prediction((models.D ?? []).map(m => m.observations[k]), actual.observations[k]),
      generative: prediction((models.E ?? []).map(m => m.observations[k]), actual.observations[k]) }));
    const trajectory = actual.path.map((p, day) => {
      const sample = (arm, k) => (models[arm] ?? []).map(m => m.path[day][k]).filter(Number.isFinite);
      const point = (arm, k) => mean(sample(arm, k));
      return { hour: p.hour, actual: p.delivered, backlog: p.backlog, conditional: point("D", "delivered"),
        conditionalRange: models.D ? intervals(sample("D", "delivered")) : null,
        generatedRange: models.E ? intervals(sample("E", "delivered")) : null,
        generated: point("E", "delivered"), stock: point("D", "backlog"), generatedStock: point("E", "backlog") };
    });
    const diagnostics = coverage.length === frozen.coverage.length ? (models.D ?? []).map(m => discrepancies(actual, m)) : [];
    const differences = record(Object.keys(diagnostics[0] ?? {}), k => mean(diagnostics.map(d => d[k]).filter(Number.isFinite)));
    const crossed = forecasts.filter(r => r.arm === "D").map(r => ({ ...r, throughput: total(r.outcomes[index]) }));
    rows.push({ horizon, actual: total(actual), predicted, details, trajectory, differences,
      missing: frozen.coverage.filter(t => !coverage.includes(t)), conflicts: revealed.conflicts.length,
      variance: crossed.length ? components(crossed) : null, protectedDigest: digest([events, coverage]) });
  }
  return { origin, status: frozen.status, state, unsupported, rows, feedback: frozen.feedback.length > 0 };
}

const contrasts = {
  "Observed demand (cold)": ["B", "A"], "Initial state and roster": ["C", "B"],
  "Restored work": ["population", "B"], "Population": ["C", "population"],
  "Calibration": ["D", "C"], "Generated demand (calibrated)": ["E", "D"],
  "Missing observations": ["sparse", "C"], "Remove automation": ["mechanism", "C"],
  "Versus simplified": ["C", "simplified"], "Policy scenario": ["policy", "D"],
  "Initialization × calibration": ["D", "C", "coldFit", "B"],
  "Demand × reconstruction and fit": ["D", "E", "B", "A"],
};

export function report(scored, source) {
  const rows = scored.flatMap(r => r.rows.map(m => ({ ...m, origin: r.origin })));
  const summaries = group(rows, r => r.horizon, xs => {
    const summarize = f => paired(xs.map(x => ({ origin: x.origin, value: f(x) })), xs[0].horizon, seed);
    const arms = record(Object.keys(label), arm => {
      const supported = xs.map(x => x.predicted[arm]).filter(Boolean);
      return { name: label[arm], n: supported.length, crps: mean(supported.map(x => x.crps)),
        brier: mean(supported.map(x => x.brier)), coverage: mean(supported.map(x => x.coverage)) };
    });
    const effects = record(Object.keys(contrasts), k => summarize(x => {
      const arms = contrasts[k];
      if (!arms.every(a => x.predicted[a])) return null;
      return sum(arms.map((a, i) => [1, -1, -1, 1][i] * x.predicted[a].crps));
    }));
    const compensation = xs.filter(({ predicted: p }) => p.D && p.coldFit && p.coldFit.crps < p.B.crps && p.D.crps >= p.C.crps).length;
    return { arms, effects, compensation };
  });
  return { version: 1, kind: "reconstruction-aggregate", source, summaries, origins: scored.map(r => ({
    ...r, rows: r.rows.map(({ protectedDigest, ...m }) => m) })) };
}

export function local(data, ingestOnly) {
  const key = process.env.REPOTOWN_STUDY_KEY;
  const store = ingest(data.batches, key, data.previous);
  if (ingestOnly) return { store };
  const intervention = (data.intervention ?? []).map(c => {
    const at = hour(c.at);
    if (c.type === "capacity" && Number.isSafeInteger(c.capacity) && c.capacity >= 0)
      return { type: c.type, at, capacity: c.capacity, affects: c.affects ?? [] };
    if (!["policy", "calendar"].includes(c.type)) throw Error("Expected a capacity, policy or calendar intervention");
    const [change] = ingest([{ source: "enterprise", namespace: c.namespace, observedAt: at,
      events: [{ ...c, at, kind: c.type, object: "intervention" }] }], key).events;
    return { ...change, affects: c.affects ?? [] };
  });
  return { store, source: "local", plan: data.boundary ?? boundary(data.question), start: hour(data.start), end: hour(data.end),
    origins: data.origins.map(hour), horizons: data.horizons, population: data.population, intervention };
}

// Discovery stops at the first origin. No scored trajectory, contributor,
// repository, protected pattern or truth checkpoint may enter this projection.
export function development(panel) {
  const until = panel.origins[0], start = until - 168;
  if (panel.source !== "synthetic" || start < panel.start) throw Error("Expected a synthetic development week");
  const { prefix, incoming, schedule } = partitions(panel.store, start, until, panel.plan);
  const history = asOf(panel.store, until);
  const initial = ensemble(reconstruct(prefix), 4, seed);
  const observed = history.events.filter(e => e.at >= start && e.type === "maintain").length;
  const simulated = initial.draws.map(draw => simulate(draw, incoming, { schedule }, draw.seed, 168)
    .filter(e => e.type === "maintain").length);
  return { version: 1, kind: "reconstruction-development", source: "synthetic", start, until,
    pattern: "maintain", observed, simulated, range: intervals(simulated), coverage: counts(history.coverage.map(c => c.status)),
    limitation: "Maintenance events are outside the current output vocabulary. Check the observation mapping before adding behavior.",
    falsification: "Compare scheduled maintenance with no upkeep on a fresh panel; reject if delivery or cost deteriorates." };
}

export function continuationCLI(args) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    out: { type: "string" }, score: { type: "string" }, aggregate: { type: "boolean" }, forecast: { type: "boolean" },
    origin: { type: "string" }, horizons: { type: "string" }, historical: { type: "boolean" }, ingest: { type: "boolean" },
    grower: { type: "boolean" },
  } });
  const [name] = positionals;
  if (positionals.length !== 1 || !values.out || [values.score, values.historical, values.ingest, values.forecast, values.grower].filter(Boolean).length > 1 ||
      values.aggregate && !values.score || values.grower && (name !== "synthetic" || values.origin || values.horizons) ||
      [name, values.score].some(p => p && resolve(p) === resolve(values.out)))
    throw Error("Expected reconstruct synthetic|public|study.json --out FILE [--score FROZEN [--aggregate] | --forecast | --historical | --ingest | --grower]");
  const panel = name === "synthetic" ? referencePanel() : name === "public" ? publicPanel() : local(read(name), values.ingest);
  const send = result => writePrivate(values.out, JSON.stringify(result) + "\n");
  if (values.ingest) return send(panel.store);
  if (values.origin) panel.origins = [hour(Number.isFinite(Number(values.origin)) ? Number(values.origin) : values.origin)];
  if (values.horizons) panel.horizons = values.horizons.split(",").map(Number);
  const { origins, source, store } = panel;
  if (!origins.length || !origins.every((t, i) => !i || t > origins[i - 1])) throw Error("Expected ordered historical origins");
  if (values.grower) return send(development(panel));
  const bank = [];
  if (values.historical) return send(origins.map(t => reconstruct(asOf(store, t), bank)));
  const code = implementation();
  if (values.score) {
    const { fingerprint, ...archive } = read(values.score);
    if (archive.version !== 1 || archive.code !== code || archive.source !== source || digest(archive) !== fingerprint ||
        digest(archive.plan) !== digest(panel.plan) || digest(archive.origins.map(o => o.origin)) !== digest(origins) ||
        digest(archive.horizons) !== digest(panel.horizons)) throw Error("Frozen study mismatch");
    const results = archive.origins.map(frozen => scoreOrigin(frozen, panel));
    return send(values.aggregate ? report(results, source) : { version: 1, fingerprint, results });
  }
  if (values.forecast && origins.length !== 1) throw Error("Choose one --origin for worker export");
  const frozen = origins.map(t => freezeOrigin(panel, t, recipe.calibration, bank));
  if (values.forecast) return send(forecastSpec(frozen[0]));
  const archive = { version: 1, code, source, origins: frozen, plan: panel.plan, horizons: panel.horizons };
  send({ ...archive, fingerprint: digest(archive) });
}
