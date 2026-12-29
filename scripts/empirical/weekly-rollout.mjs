import recipe from "../../public/cracktro/studies/calibrated-enterprise.json" with { type: "json" };
import { seedFor } from "../../public/forecast/sampling.js";
import { freeze } from "../../src/engine/playbooks/manifest.js";
import { bootstrap, mean, quantile, sum } from "../policy/statistics.mjs";
import { calibrateEnterprise } from "./enterprise.mjs";
import { DAY, simulate, WEEK } from "./enterprise-model.mjs";
import { digest, draws } from "./enterprise-validation.mjs";
import { scores } from "./forecast.mjs";
import { estimate } from "./interventions.mjs";
import { fingerprint, observe } from "./telemetry.mjs";

const protocol = "week-three-v1";
const cutoff = 2 * WEEK, end = cutoff + WEEK, blocks = 64, increaseTo = 5;
const design = recipe.calibration;
const cases = ["slow-manual", "slow-auto", "mixed-manual", "mixed-auto"];
const address = (id, stream, index = 0) => seedFor(design.seed, protocol, id, stream, index);
const automation = id => id.endsWith("-auto");
const truth = id => ({ automate: automation(id), upkeep: true, ...(id.startsWith("slow-") ?
  { base: 1, borrowed: 0, service: 4 } : { base: 2, borrowed: 1, service: 2 }) });
const trainingSeeds = id => Array.from({ length: 4 }, (_, i) => address(id, "training", i));
const panel = (id, mixture) => draws(mixture, blocks, address(id, "prediction"));
const baseline = id => panel(id, [{ id: "default", config: { automate: automation(id) }, weight: 1 }]);

// Independently restart each arm, not each week. Only post-treatment deliveries
// are scored. Paired weeks must agree on the full observed pre-treatment trace.
export function rolloutPair(config, seed) {
  function arm(point) {
    const log = observe(simulate(point, seed, end), design.lens, seed);
    if (!("events" in log)) throw new Error("Expected rollout events");
    const days = fingerprint(log, ["dailyThroughput"]).dailyThroughput;
    if (days.length !== end / DAY) throw new Error("Missing weekly delivery support");
    const week = WEEK / DAY;
    return { prefix: digest(log.events.filter(e => e.at < cutoff)),
      totals: [0, 1, 2].map(i => sum(days.slice(i * week, (i + 1) * week))) };
  }
  const control = arm(config), treated = arm({ ...config, increaseTo, changeAt: cutoff });
  if (control.prefix !== treated.prefix) throw new Error("Runner policy changed pre-treatment observations");
  return { seed, before: control.totals.slice(0, 2), without: control.totals[2], with: treated.totals[2] };
}

async function forecastCase(id, revision) {
  const fixed = { automate: automation(id) };
  const spec = { ...design, fixed, excludeTeam: "team-mobile", seed: address(id, "fit") };
  const seeds = trainingSeeds(id);
  const workloads = seeds.map(seed => simulate(truth(id), seed, cutoff));
  const fits = {}, predictions = {};
  predictions.default = baseline(id).map(({ config, seed }) => rolloutPair(config, seed));
  for (const [key, hours] of [["one", WEEK], ["two", cutoff]]) {
    const calibration = workloads.map(log => ({ ...log, end: hours,
      events: log.events.filter(e => e.at < hours && e.team !== spec.excludeTeam),
      availability: log.availability.filter(r => r.to <= hours && !r.resource.startsWith("mobile-")) }));
    const fit = await calibrateEnterprise({ version: 1, design: spec, calibration }, { revision });
    if (!("dataset" in fit)) throw new Error("Expected a complete calibration artifact, not a proposal shard");
    const input = { hours, dataset: fit.dataset, partitions: fit.partitions, status: fit.status };
    if ("missing" in fit) {
      fits[key] = { ...input, missing: fit.missing };
      continue;
    }
    if (!("posterior" in fit)) throw new Error("Weekly fit returned no inference diagnostics");
    fits[key] = { ...input, attempts: fit.fit.attempts, waves: fit.history.waves.map(w => w.retained),
      exclusions: fit.inventory.rejected, posterior: fit.posterior };
    if (!fit.posterior) continue;
    const scenarios = panel(id, fit.posterior.mixture);
    predictions[key] = scenarios.map(({ config, seed }) => rolloutPair(config, seed));
    predictions[`${key}Upkeep`] = scenarios.map(({ config, seed }) => rolloutPair({ ...config, upkeep: true }, seed));
  }
  return { id, spec, seeds, fits, predictions };
}

export async function freezeForecasts(revision) {
  const forecasts = [];
  for (const id of cases) forecasts.push(await forecastCase(id, revision));
  const plan = { version: 1, protocol, revision, node: process.version, cutoff, end, blocks, increaseTo, forecasts };
  return freeze({ fingerprint: digest(plan), plan });
}

const effect = row => row.with - row.without;
const levels = rows => ({ without: mean(rows.map(r => r.without)), with: mean(rows.map(r => r.with)),
  bothZero: rows.filter(r => !r.without && !r.with).length });

export function compareWeeklyEffects(predictions, observed, seed) {
  const actual = observed.map(effect);
  const methods = {}, losses = {};
  const samples = { zero: [0], ...Object.fromEntries(Object.entries(predictions).map(([key, rows]) =>
    [key, rows.map(effect)])) };
  for (const [key, xs] of Object.entries(samples)) {
    const checks = actual.map(x => scores(xs, x, 1));
    losses[key] = checks.map(row => row.crps);
    const interval = [.05, .95].map(p => quantile(xs, p));
    methods[key] = { ...(key !== "zero" && levels(predictions[key])), predicted: mean(xs), interval,
      width: interval[1] - interval[0], crps: mean(losses[key]),
      coverage: mean(checks.map(row => row.coverage)), brier: mean(checks.map(row => row.brier)) };
  }
  const comparisons = {};
  for (const [a, b] of [["one", "two"], ["zero", "one"], ["zero", "two"], ["default", "one"],
    ["default", "two"], ["one", "oneUpkeep"], ["two", "twoUpkeep"]]) {
    const name = `${a}-${b}`;
    if (!losses[a] || !losses[b]) {
      comparisons[name] = { status: "unsupported" };
      continue;
    }
    const paired = losses[a].map((loss, i) => loss - losses[b][i]);
    comparisons[name] = { reduction: mean(paired), interval95: bootstrap(paired, seed) };
  }
  return { methods, comparisons };
}

function confirm({ id, fits, predictions }, aggregate) {
  const observed = Array.from({ length: blocks }, (_, i) => rolloutPair(truth(id), address(id, "rollout", i)));
  const study = { version: 1, kind: "runners", design: "randomized", origin: 0, period: WEEK, increaseTo,
    outcome: "deliveries", risks: { sharedInfrastructure: [], spillovers: [], anticipation: [], concurrentChanges: [], confounders: [] },
    units: observed.flatMap((row, i) => [0, 1].map(adoption => ({ id: `${i}:${adoption}`, block: i + 1,
      exposure: adoption ? 2 : null, adoption, values: [...row.before, adoption ? row.with : row.without] }))) };
  const seed = address(id, "bootstrap");
  const { status, interval, effect: estimateMean, diagnostics } = estimate(study, seed);
  return { id, fits: Object.fromEntries(Object.entries(fits).map(([k, f]) =>
    [k, { status: f.status, hours: f.hours, dataset: f.dataset, attempts: f.attempts, waves: f.waves,
      missing: f.missing, exclusions: f.exclusions }])),
    observed: { ...levels(observed), status, effect: estimateMean, interval, blocks,
      maxPreRms: Math.max(...diagnostics.map(d => d.preRms)) },
    ...compareWeeklyEffects(predictions, observed, seed), ...(!aggregate && { study }) };
}

export function scoreForecasts({ plan, fingerprint }, revision, aggregate = false) {
  if (!plan || plan.version !== 1 || plan.protocol !== protocol || plan.revision !== revision ||
      plan.node !== process.version || plan.cutoff !== cutoff || plan.end !== end || plan.blocks !== blocks ||
      plan.increaseTo !== increaseTo || digest(plan) !== fingerprint || plan.forecasts?.length !== cases.length)
    throw new Error("Damaged or incompatible frozen weekly forecasts");
  freeze(plan);
  const reserved = new Set(cases.flatMap(id => Array.from({ length: blocks }, (_, i) => address(id, "rollout", i))));
  if (reserved.size !== cases.length * blocks) throw new Error("Repeated weekly rollout block");
  for (const [i, { id, seeds, predictions, fits }] of plan.forecasts.entries()) {
    const expected = baseline(id);
    if (id !== cases[i] || digest(seeds) !== digest(trainingSeeds(id)) || !predictions.default ||
        ["one", "two"].some(k => (fits[k].status === "complete") !== Boolean(predictions[k]) ||
          Boolean(predictions[k]) !== Boolean(predictions[`${k}Upkeep`])) ||
        Object.values(predictions).some(rows => rows.length !== blocks || rows.some((r, j) =>
          r.seed !== expected[j].seed || ![r.without, r.with].every(n => Number.isSafeInteger(n) && n >= 0))))
      throw new Error("Unmatched or overlapping weekly forecast panel");
    for (const seed of [...seeds, ...expected.map(r => r.seed)]) {
      if (reserved.has(seed)) throw new Error("Repeated weekly workload");
      reserved.add(seed);
    }
  }
  return { version: 1, protocol, source: "synthetic", revision, fingerprint, cutoff, end, blocks, increaseTo,
    results: plan.forecasts.map(row => confirm(row, aggregate)),
    limitations: ["Conditional on frozen fits and predictions; intervals resample independent rollout pairs only",
      "Synthetic matched potential outcomes, not empirical evidence of causality"] };
}
