import { createHash, randomUUID } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { engineFiles } from "../../src/engine-files.mjs";
import recipe from "../../public/cracktro/studies/calibrated-enterprise.json" with { type: "json" };
import { seedFor } from "../../public/forecast/sampling.js";
import { freeze } from "../../src/engine/playbooks/manifest.js";
import { bootstrap, counts, mean, quantile, sum } from "../policy/statistics.mjs";
import { partition } from "./benchmark.mjs";
import { temporal } from "./discrepancies.mjs";
import { alphabet, DAY, simulate, simulator, validateControls, WEEK } from "./enterprise-model.mjs";
import { recoveryPanel } from "./enterprise-recovery.mjs";
import { digest, draws, equivalence, forecasts, holdoutsForPlan, partitions, policySearch, predictionPanel,
  predictIntervention, uncertainty, usedPartitionIds, usedProvenanceFingerprints,
  usedWholePartitionFingerprints } from "./enterprise-validation.mjs";
import { abc, globalSensitivity, historyMatch, objectives, posterior, screen, validateDesign } from "./inference.mjs";
import { conformance, demand, fingerprint, mine, observe, patterns, responses } from "./telemetry.mjs";
import { wasserstein } from "./validation.mjs";

const read = path => JSON.parse(readFileSync(path, "utf8"));
const record = (keys, f) => Object.fromEntries(keys.map(k => [k, f(k)]));
const truth = { base: 2, borrowed: 1, service: 2, upkeep: true };
const team = "team-mobile";
const defaultSpec = recipe.calibration;

export function revision() {
  const hash = createHash("sha256");
  const files = [...engineFiles.map(f => `public/engine/modules/${f}`),
    "public/cracktro/studies/coordination-tax-model.js", "public/cracktro/studies/calibrated-enterprise-model.js",
    "public/forecast/sampling.js", "public/forecast/statistics.js", "public/optimization-search.js", "scripts/policy/statistics.mjs",
    "scripts/empirical/forecast.mjs", "scripts/empirical/validation.mjs", "public/forecast/correlation.js",
    "public/cracktro/studies/calibrated-enterprise.json",
    ...["enterprise", "enterprise-model", "enterprise-validation", "enterprise-recovery", "telemetry", "inference", "interventions",
      "discrepancies", "weekly-rollout"].map(name => `scripts/empirical/${name}.mjs`)];
  for (const file of files) hash.update(file).update(readFileSync(new URL(`../../${file}`, import.meta.url)));
  return hash.digest("hex");
}

function window(log, start, end, select = _event => true) {
  return { ...log, start, end, events: log.events.filter(e => e.at >= start && e.at < end && select(e)),
    availability: log.availability?.filter(r => r.from < end && r.to > start) };
}

export function reference() {
  const calibration = [], holdouts = [];
  for (let i = 0; i < 4; i++) {
    const id = seedFor(defaultSpec.seed, "week", i);
    const log = simulate(truth, id, WEEK + DAY);
    const training = window(log, 0, WEEK, e => e.team !== team);
    training.availability = training.availability.filter(r => !r.resource.startsWith("mobile-"));
    calibration.push(training);
    holdouts.push({ role: "team", groupId: id, population: team, log: window(log, 0, WEEK, e => e.team === team) },
      { role: "future", groupId: id, log: window(log, WEEK, WEEK + DAY) });
  }
  const units = [];
  for (let block = 1; block <= 8; block++) {
    const seed = seedFor(defaultSpec.seed, "week-rollout", block);
    for (const adoption of [0, 1]) {
      const raw = simulate(adoption ? { ...truth, increaseTo: 5 } : truth, seed, WEEK + DAY);
      const log = observe(raw, defaultSpec.lens, seed);
      if (!("events" in log)) throw new Error("Synthetic rollout requires event telemetry");
      units.push({ id: `${block}:${adoption}`, block, exposure: adoption ? WEEK / DAY : null, adoption,
        values: fingerprint(log, ["dailyThroughput"]).dailyThroughput });
    }
  }
  const intervention = { version: 1, kind: "runners", design: "randomized", origin: 0, period: DAY,
    increaseTo: 5, outcome: "deliveries", units,
    risks: { sharedInfrastructure: [], spillovers: [], anticipation: [], concurrentChanges: [], confounders: [] } };
  return { version: 1, design: { ...defaultSpec, excludeTeam: team }, calibration, holdouts, intervention };
}

export function historicalBenchmark() {
  const file = name => read(new URL(`../../spec/empirical/${name}.json`, import.meta.url));
  const cohort = file("cohort"), results = file("results");
  const { training, validation } = partition(cohort);
  const series = log => log.daily.map(day => day.merges);
  return { version: 1, dataset: digest(cohort), fixture: digest(results),
    interpretation: "Historical public regression only. All paired intervals include zero. No enterprise or causal evidence.",
    trainingNoise: wasserstein(series(training[0]), series(training[1])),
    validation: validation.map(log => {
      const archived = results.validation.find(row => row.repo === log.repo && row.start === log.start);
      const weekday = log.daily.map((_, i) => mean(training.map(w => w.daily[i].merges)));
      return { weekdayMerges: temporal(series(log), weekday, 5), meanLoss: archived.meanLoss, pairedChange95: archived.pairedChange95 };
    }) };
}

function inventory(logs, simulations, history) {
  // Only this predeclared development projection can be passed to Feature Grower.
  const development = log => mine({ ...log, events: log.events.filter(e =>
    ["arrive", "work", "maintain", "start", "finish", "complete"].includes(e.type)) });
  const samples = logs.filter(l => l.events).map(development);
  const models = simulations.map(development);
  const edges = xs => xs.flatMap(x => x.edges);
  const actual = counts(edges(samples));
  const produced = counts(edges(models));
  const absent = Object.keys(actual).filter(k => !produced[k]);
  const excluded = history.waves.flatMap(w => w.results.filter(r => !r.retained));
  const mechanisms = absent.map(key => {
    const upkeep = JSON.parse(key).includes("maintain");
    const observed = samples.map(s => s.edges.filter(e => e === key).length);
    const simulated = models.map(s => s.edges.filter(e => e === key).length);
    return { observed: mean(observed), simulated: mean(simulated), transition: key, status: upkeep ? "impossible" : "missing",
      interval: bootstrap(observed, key), noiseFloor: mean(observed.flatMap((v, i) => observed.slice(i + 1).map(x => Math.abs(x - v)))),
      candidate: upkeep ? "Explicit workflow upkeep work" : "Different task sequencing or omitted routing rule",
      competing: ["Observation coding differences", "Missing workflow coverage", "Finite sample or configuration uncertainty"],
      prediction: "On fresh demand, the candidate reduces missing transitions without increasing delivery error.",
      change: upkeep ? "Enable charged upkeep tasks behind an opt-in policy." :
        "First increase independent simulation support; test one optional routing rule only if the gap persists.",
      confirmation: "New independent enterprise blocks, paired disabled / enabled / ablated; report complexity and extra work." };
  });
  const keys = Object.keys(patterns).filter(k => patterns[k].role === "calibration");
  return { mechanisms, rejected: counts(excluded.flatMap(r => r.reasons)), calibration: comparePatterns(logs, simulations, keys),
    explored: history.waves.map(w => w.results.map(r => r.point)),
    uncertainty: "Transition counts are descriptive, not independent trials. A missing edge alone does not imply impossibility." };
}

function comparePatterns(logs, simulations, keys) {
  const real = logs.map(l => fingerprint(l, keys)), predicted = simulations.map(l => fingerprint(l, keys));
  return record(keys, k => {
    const samples = real.map(r => r[k]), xs = samples.flat(), ys = predicted.flatMap(p => p[k]);
    const pairs = samples.flatMap((a, i) => samples.slice(i + 1).map(b => wasserstein(a, b))).filter(Number.isFinite);
    return { role: patterns[k].role, observed: mean(xs), simulated: mean(ys), n: xs.length, m: ys.length,
      noiseFloor: mean(pairs), independentWindows: samples.filter(a => a.length).length, w1: wasserstein(xs, ys) };
  });
}

function inspection(logs, simulations, history) {
  const evidence = comparePatterns(logs, simulations, Object.keys(patterns));
  const observed = logs.filter(l => l.events);
  // Mine before pooling: object IDs and clocks can restart in each block.
  const pool = samples => {
    const runs = samples.map(mine);
    return record(["edges", "paths", "motifs", "waits", "service"], k => runs.flatMap(run => run[k]));
  };
  const process = observed.length && simulations.length ? conformance(pool(observed), pool(simulations), alphabet) : null;
  return { evidence, process, conditional: process ?
    { observed: observed.map(responses), simulated: simulations.map(responses) } : null,
    inventory: inventory(logs, simulations, history) };
}

function ablation(mixture, spec) {
  const panel = draws(mixture, 12, seedFor(spec.seed, "fresh-ablation"));
  const pairs = panel.map(({ seed, config }) => {
    const measure = point => {
      const log = observe(simulate(point, seed, WEEK), spec.lens, seed);
      const fp = fingerprint(log, ["throughput", "maintenance"]);
      return { throughput: fp.throughput[0], upkeep: sum(fp.maintenance) };
    };
    const observed = measure(truth);
    const loss = point => {
      const { throughput, upkeep } = measure(point);
      return { deliveryError: Math.abs(throughput - observed.throughput), upkeepError: Math.abs(upkeep - observed.upkeep) };
    };
    return { seed, ablated: loss(config), enabled: loss({ ...config, upkeep: true }) };
  });
  const effect = key => pairs.map(row => row.enabled[key] - row.ablated[key]);
  const penalty = .5;
  return { pairs, penalty, units: "penalty in absolute upkeep hours for one added mechanism",
    netUpkeepError: mean(effect("upkeepError")) + penalty,
    deliveryError95: bootstrap(effect("deliveryError"), spec.seed), scope: "Fresh synthetic data only; not independent empirical confirmation" };
}

function summarize(history, simulations, keys) {
  const predictive = rows => record(keys, k => {
    const xs = rows.flatMap(r => r[k]).filter(Number.isFinite);
    return { n: xs.length, interval: [.05, .5, .95].map(q => quantile(xs, q)) };
  });
  const prior = history.waves[0].results.filter(r => r.evidence).map(r => record(keys, k => r.evidence[k].replicates));
  const predictions = simulations.map(log => {
    const fp = fingerprint(log, keys);
    return record(keys, k => mean(fp[k]));
  });
  return { prior: predictive(prior), posterior: predictions.length ? predictive(predictions) : null };
}

export async function calibrateEnterprise(data, options = {}) {
  const spec = freeze(structuredClone(data.design));
  if (spec?.version !== 1 || !spec.boundary) throw new Error("Expected versioned design with a demand boundary");
  const plan = partitions(data, options.used, options.usedProvenance);
  const { seed, lens } = spec;
  const training = data.calibration.map((log, i) => observe(log, lens, seedFor(seed, "data", i)));
  const artifact = { version: 1, study: "The Calibrated Enterprise", design: spec, partitions: plan, node: process.version,
    observations: training.map(log => ({ source: log.source, coverage: log.coverage, start: log.start, end: log.end,
      version: log.version, incomplete: "incomplete" in log ? log.incomplete : null, aggregate: "fingerprint" in log })),
    dataset: digest(data), revision: options.revision, source: options.synthetic ? "synthetic" : "local",
    limitations: ["No empirical causal claim", "Finite screening cannot prove absence of plausible parameters",
      "Shared runners couple teams; validation is not a new enterprise", "Observed events only; missing support is not zero"] };
  if (spec.boundary.mode === "historical") {
    const states = training.map(log => counts(demand(log, spec.boundary, null).map(o => o.state)));
    return { ...artifact, status: "historical", states };
  }
  validateDesign(spec);
  for (const k of Object.keys(spec.observables))
    if (patterns[k]?.role !== "calibration") throw new Error(`Protected or unknown pattern: ${k}`);
  validateControls(spec);
  if (spec.boundary.mode === "conditional" && training.length !== 1)
    throw new Error("Portfolio fitting requires a single conditional intake");
  const keys = Object.keys(spec.observables);
  const model = simulator(spec, training[0]);
  const fitLogs = spec.boundary.mode === "conditional" ?
    training.map(l => window(l, spec.boundary.origin, l.end)) : training;
  const real = fitLogs.map(log => fingerprint(log, keys));
  const target = record(keys, k => real.flatMap(r => r[k]));
  const missing = keys.filter(k => !target[k].length || !lens.sample);
  if (missing.length) return { ...artifact, status: "unsupported", missing };
  objectives(spec, target);
  const evaluate = (point, s) => fingerprint(model(point, s), keys);
  const sensitivity = screen(spec, evaluate);
  const history = historyMatch(spec, target, evaluate, options.signal);
  const fit = abc(spec, target, history, evaluate, { ...options, revision: [options.revision ?? null, plan.training] });
  if (fit.status === "shard") return fit;
  const posteriorReady = fit.status === "complete";
  const summary = posteriorReady ? posterior(fit.particles, spec.parameters) : null;
  if (summary) {
    // Worker arms have explicit example values. Bind even non-inferred
    // defaults so they cannot override the model that was actually fitted.
    for (const entry of summary.mixture) entry.config = { base: 2, borrowed: 0, service: 1, ...entry.config };
    freeze(summary);
  }
  const simulations = summary ? draws(summary.mixture, 12, seedFor(seed, "inspection")).map(p => model(p.config, p.seed)) :
    history.waves[0].results.filter(r => r.valid).slice(0, 12).map((r, i) => model(r.point, seedFor(seed, "inspection", i)));
  if (options.grower) return { ...artifact, status: fit.status, inventory: inventory(fitLogs, simulations, history) };
  const diagnostics = inspection(fitLogs, simulations, history);
  const predictive = summarize(history, summary ? simulations : [], keys);
  const result = { ...artifact, status: fit.status, sensitivity, globalSensitivity: globalSensitivity(spec, history),
    ...(fit.status === "empty" && { failure: { wave: history.waves.length,
      exclusions: counts(history.reasons.flat()), explanation: "No supported match in the sampled design. No thresholds were relaxed." } }),
    history, fit, posterior: summary, predictive, ...diagnostics };
  if (!summary) return { ...result, validation: { status: "unsupported" } };
  const { mixture } = summary;
  const generative = spec.boundary.mode === "generative";
  const holdouts = holdoutsForPlan(data, plan).map(({ role, population, log, groupId }, i) =>
    ({ role, population, groupId, log: observe(log, lens, seedFor(seed, "test", i)) }));
  const horizon = Math.max(plan.end, ...holdouts.map(h => h.log.end).filter(t => t <= plan.end + 4 * DAY));
  const panel = generative && holdouts.length ? predictionPanel(mixture, spec, horizon) : [];
  const validation = panel.length ? forecasts(training, holdouts, panel, spec) : { status: "unsupported" };
  const intervention = generative && data.intervention && plan.intervention ?
    predictIntervention(mixture, spec, data.intervention, plan.end) : null;
  const recovery = options.synthetic ? record(Object.keys(spec.parameters), k => ({
    truth: truth[k], posteriorMass: Math.min(1, sum(mixture.filter(p => p.config[k] === truth[k]).map(p => p.weight))),
  })) : null;
  return { ...result, validation, intervention, recovery, ablation: options.synthetic ? ablation(mixture, spec) : null,
    uncertainty: options.synthetic ? uncertainty(mixture, spec) : null,
    equivalence: options.synthetic ? equivalence(mixture, seed) : [],
    policy: options.synthetic ? await policySearch(mixture, spec) : null };
}

export function aggregate(result) {
  const { version, study, status, source, dataset, revision, limitations, sensitivity, predictive, evidence, recovery } = result;
  const diagnostics = result.fit?.populations.map(({ tolerance, ess, acceptance, distinct, lowEffectiveSize, shifts }) =>
    ({ tolerance, ess, acceptance, distinct, lowEffectiveSize, shifts }));
  // Do not export arbitrary user labels, paths, cluster IDs, resource calendars or event logs.
  const known = new Set(alphabet.concat("maintain"));
  const transitions = result.process?.transitions.evidence.filter(e => JSON.parse(e.key).slice(1).every(t => known.has(t)));
  const effect = result.intervention;
  return { version, study, status, source, dataset, revision, limitations, sensitivity, predictive, evidence, recovery,
    ...(result.partitions.contamination?.length && { contamination: result.partitions.contamination }),
    trainingHours: result.partitions.end - (result.design.boundary.mode === "conditional" ?
      result.design.boundary.origin : result.partitions.start), windows: result.partitions.training.length,
    globalSensitivity: result.globalSensitivity,
    equivalent: result.equivalence?.map(w => ({ availableHourDifference: w.availableHourDifference,
      minDeliveries: Math.min(...w.deliveryDifferences), maxDeliveries: Math.max(...w.deliveryDifferences) })),
    ablation: result.ablation && { netUpkeepError: result.ablation.netUpkeepError, deliveryError95: result.ablation.deliveryError95 },
    inventory: result.inventory?.mechanisms,
    waves: result.history?.waves.map(w => ({ wave: w.wave, retained: w.retained, priorVolume: w.priorVolume,
      reasons: counts(w.results.flatMap(r => r.reasons)) })),
    process: result.process && { js: result.process.transitions.js, variants: result.process.variants.js, transitions },
    posterior: result.posterior && { marginals: result.posterior.marginals, correlations: result.posterior.correlations },
    diagnostics, validation: result.validation && { status: result.validation.status, summary: result.validation.summary,
      byRole: result.validation.byRole, unsupported: result.validation.unsupported?.length },
    intervention: effect && { kind: effect.observed.kind, observed: effect.observed.effect, interval: effect.observed.interval, status: effect.observed.status,
      predicted: effect.predicted, predictiveInterval: effect.predictiveInterval, extraRunnerHours: effect.extraRunnerHours },
    missing: result.missing, states: result.states?.map(states => Object.fromEntries(Object.entries(states).filter(([k]) => known.has(k)))) };
}

export function forecastInput(result) {
  if (result.status !== "complete" || !result.posterior || result.design.boundary.mode !== "generative")
    throw new Error("Forecast export requires a complete generative fit");
  return { version: 1, study: "calibrated-enterprise", arm: "Unchanged", origin: "empty portfolio, hour 0",
    calibration: digest([result.revision, result.design, result.partitions.training]), kind: "calibrated",
    horizons: [WEEK, WEEK + DAY], controls: {}, factors: {}, mixture: result.posterior.mixture,
    sampling: { blocks: 4, points: 6, seed: seedFor(result.design.seed, "export"), method: "stratified", maxTrials: 24 },
    outcomes: { completed: { op: "terminal", metric: "completed", direction: "max" } },
    risk: { level: .9, quantiles: [.05, .5, .95] } };
}

export function writePrivate(file, value) {
  const temp = `${file}.${randomUUID()}.tmp`;
  writeFileSync(temp, value, { flag: "wx", mode: 0o600 });
  renameSync(temp, file);
}

export async function calibrateCLI(args) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    out: { type: "string" }, checkpoint: { type: "string" }, resume: { type: "boolean" }, aggregate: { type: "boolean" },
    used: { type: "string" }, forecast: { type: "boolean" }, score: { type: "string" },
    shard: { type: "string" }, reuse: { type: "string", multiple: true },
    sbc: { type: "string" }, jobs: { type: "string" }, grower: { type: "boolean" }, misspecified: { type: "boolean" },
  } });
  const [name] = positionals;
  const synthetic = name === "calibrated-enterprise";
  const emit = output => {
    const json = JSON.stringify(output, null, 2);
    if (values.out) writePrivate(values.out, json + "\n");
    else console.log(json);
  };
  if (name === "weekly-rollout") {
    if (positionals.length !== 1 || Object.keys(values).some(k => !["out", "score", "aggregate"].includes(k)) ||
        !values.score && values.aggregate || values.score && values.out && resolve(values.score) === resolve(values.out))
      throw new Error("Use weekly-rollout --out forecasts.json, then weekly-rollout --score forecasts.json [--aggregate] [--out results.json]");
    const { freezeForecasts, scoreForecasts } = await import("./weekly-rollout.mjs");
    const code = revision();
    return emit(values.score ? scoreForecasts(read(values.score), code, values.aggregate) : await freezeForecasts(code));
  }
  if (values.score != null) throw new Error("--score requires weekly-rollout");
  // An inference audit must not construct or score the reference holdouts.
  if (values.sbc != null) {
    if (!synthetic || positionals.length !== 1 || !/^\d+$/.test(values.sbc) ||
        Object.keys(values).some(k => !["sbc", "out", "aggregate", "jobs", "misspecified"].includes(k)))
      throw new Error("SBC requires calibrated-enterprise --sbc N [--misspecified] [--jobs N] [--aggregate] [--out FILE]");
    const code = revision();
    const panel = await recoveryPanel({ ...defaultSpec, excludeTeam: team }, Number(values.sbc),
      values.aggregate, Number(values.jobs ?? 1), { misspecified: values.misspecified });
    return emit({ ...panel, node: process.version, revision: code });
  }
  if (values.misspecified) throw new Error("--misspecified requires --sbc");
  if (positionals.length !== 1 || values.jobs != null || values.resume && !values.checkpoint ||
      values.shard != null && (!/^\d+\/\d+$/.test(values.shard) || values.reuse) ||
      [values.aggregate, values.grower, values.forecast, values.shard].filter(Boolean).length > 1 ||
      name === "benchmark" && Object.keys(values).some(k => k !== "out"))
    throw new Error("study calibrate calibrated-enterprise|benchmark|weekly-rollout|input.json [--out FILE] [--checkpoint FILE --resume] [--aggregate|--forecast|--grower|--sbc N [--misspecified] [--jobs N]|--shard I/N] [--reuse shard.json] [--used artifact.json]");
  const paths = [values.out, values.checkpoint, values.used, ...(values.reuse ?? []), ...(synthetic || name === "benchmark" ? [] : [name])]
    .filter(Boolean).map(file => resolve(file));
  if (paths.length !== new Set(paths).size) throw new Error("Input, confirmation, output and checkpoint paths must differ");
  const previous = values.used && read(values.used).partitions;
  if (values.used && !previous) throw new Error("Expected full calibration artifact for --used");
  const input = synthetic ? reference() : name === "benchmark" ? null : read(name);
  const identity = input?.design?.eventIdentity ?? null;
  const used = previous ? usedPartitionIds(previous, identity) : [];
  const usedProvenance = previous && identity ? {
    identity,
    fingerprints: usedProvenanceFingerprints(previous, identity),
    partitionFingerprints: usedWholePartitionFingerprints(previous),
    integrity: previous.lineageIntegrity,
  } : null;
  const checkpoint = values.checkpoint;
  const saved = values.resume ? read(checkpoint) : null;
  if (values.resume && (!saved?.state || saved.fingerprint !== digest(saved.state))) throw new Error("Damaged checkpoint");
  const [index, count] = values.shard?.split("/").map(Number) ?? [];
  const result = name === "benchmark" ? historicalBenchmark() : await calibrateEnterprise(input, {
    synthetic, revision: revision(), used, usedProvenance, resume: saved?.state, grower: values.grower,
    shard: values.shard ? { index, count } : null, reuse: values.reuse?.map(read),
    checkpoint: checkpoint && (state => writePrivate(checkpoint, JSON.stringify({ fingerprint: digest(state), state }))),
  });
  if (values.grower && !("inventory" in result)) throw new Error("No development inventory for this study");
  const output = values.forecast ? forecastInput(result) : values.grower && "inventory" in result ? result.inventory :
    values.aggregate && name !== "benchmark" ? aggregate(result) : result;
  emit(output);
}
