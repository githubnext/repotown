import { writeFile } from "node:fs/promises";
import "../public/cracktro/sim.js";
import recipe from "../public/cracktro/studies/security-governor.json" with { type: "json" };
import examples from "../public/forecast/examples.json" with { type: "json" };
import { forecast } from "../public/forecast/engine.js";
import { inference } from "../public/forecast/statistics.js";
import { uniforms } from "../public/forecast/sampling.js";
import { pareto, searchCandidates, searchSpace } from "../public/optimization-search.js";
import { governorConfig, operatingRegion, oracleBenchmark, scenarios, securityGovernor } from "../src/engine/ecosystem/security-governor.js";
import { mean } from "../src/engine/experiment-statistics.js";

const { arms, seeds } = recipe;
const metrics = ["delivered", "value", "debt", "estimate", "exposure", "violations", "excess", "overshoot",
  "longest", "stock", "latent", "older", "verified", "queue", "automated", "offered", "deferred", "rejected",
  "displaced", "switches", "reversals", "fairness", "priorityInversions", "starvation", "reclaimed", "saturation",
  "human", "interruptions", "fatigue", "spent", "overhead", "inference", "leased", "transientRate", "lateRate",
  "lateAuto", "lateGrowth", "settling", "returned", "productive", "within", "growing", "saturated", "oscillating",
  "quietGrowth", "earlyRisk", "earlyQueue", "breach", "bounded", "utility"];
const project = fn => Object.fromEntries(metrics.map(k => [k, fn(k)]));
const average = rows => project(key => mean(rows.map(r => r[key])));
const paired = (rows, ref) => {
  if (!rows.length || rows.length !== ref.length || new Set(rows.map(r => r.seed)).size !== rows.length ||
      rows.some((r, i) => r.seed !== ref[i].seed || r.offered !== ref[i].offered)) throw new Error("Unmatched panel");
  return project(k => inference(rows.map((r, i) => r[k] - ref[i][k])));
};
const cache = new Map();
function play(seed, input, oracle = false) {
  const p = governorConfig(input);
  const id = JSON.stringify([seed, p, oracle]);
  if (cache.has(id)) return cache.get(id);
  const model = (oracle ? oracleBenchmark : securityGovernor)(seed, p);
  const path = Array.from({ length: model.horizon }, () => model.advance());
  const m = path.at(-1), end = p.warmup + p.intervention;
  const late = path.at(-29), tail = path.slice(-28);
  const transientRate = (path[end - 1].delivered - path[p.warmup - 1].delivered) / p.intervention;
  const region = operatingRegion(m, late);
  const { productive, growing } = region;
  const lastBad = path.slice(end).findLastIndex(r => r.debt > p.limit);
  const returned = Number(lastBad < p.recovery - 14 && productive);
  const settling = returned ? lastBad + 1 : p.recovery + 1;
  const breach = path.findIndex(r => r.debt > p.limit);
  const warning = path.slice(Math.max(0, breach - 21), Math.max(0, breach - 7));
  const summary = { ...m, ...region, transientRate, settling, returned,
    within: Number(!m.violations), saturated: Number(m.saturation >= .8),
    oscillating: Number(m.reversals >= 4), breach: Number(breach >= 0),
    quietGrowth: Number(growing && mean(tail.map(r => r.queue)) <= 10),
    earlyRisk: Number(warning.some(r => r.exhaustion >= 0 && r.exhaustion <= 28)),
    earlyQueue: Number(warning.some(r => r.queue > 12)),
    utility: m.value - m.spent / 20 - m.excess / 5 - m.switches - m.deferred / 3 - m.rejected - 250 * (1 - productive) };
  const row = { seed, ...project(k => summary[k]) };
  if (!Object.values(row).every(Number.isFinite)) throw new Error(`Non-finite observation: ${id}`);
  cache.set(id, row);
  return row;
}
const objective = ["value", "fairness", "excess", "spent", "overhead"].map(metric =>
  ({ metric, direction: ["value", "fairness"].includes(metric) ? "max" : "min" }));
function compare(panel, policies) {
  const entries = Object.entries(policies).map(([id, policy]) => {
    const rows = panel.map(({ seed, ...env }) => play(seed, { ...env, ...policy }));
    return { id, rows, means: average(rows) };
  });
  const frontier = pareto(entries, objective).map(r => r.id);
  const effects = Object.fromEntries(entries.slice(1).map(r => [r.id, paired(r.rows, entries[0].rows)]));
  return { panel, entries, frontier, effects };
}
const matched = seeds.map(seed => ({ seed }));
const panel = compare(matched, arms);
const benign = compare(matched.map(r => ({ ...r, benign: 1 })), arms);
const oracle = matched.map(({ seed }) => play(seed, arms.Hybrid, true));
const rows = id => panel.entries.find(r => r.id === id).rows;
const information = paired(oracle, rows("Hybrid"));
const delegation = paired(rows("Delegated"), rows("Hybrid"));
console.log("Matched and benign panels complete");

const lag = Object.fromEntries(Object.entries(arms).filter(([id]) => !["Shadow", "Delegated"].includes(id)).map(([id, p]) =>
  [id, [0, 2, 7, 14].map(latency => ({ latency, means: average(seeds.slice(0, 4).map(seed => play(seed, { ...p, latency }))) }))]));
const sweep = [];
function probe(quota) {
  const means = average(seeds.map(seed => play(seed, { controller: "fixed", quota })));
  sweep.push({ quota, means });
  return means.within >= .5;
}
let left = probe(0);
for (const quota of [2, 4, 6]) {
  const right = probe(quota);
  if (left !== right) probe(quota - 1);
  left = right;
}
sweep.sort((a, b) => a.quota - b.quota);
const disturbances = scenarios.map(scenario => ({ scenario, ...Object.fromEntries(["Open", "Hybrid"].map(id =>
  [id, average(seeds.slice(0, 4).map(seed => play(seed, { ...arms[id], scenario })))])) }));
console.log("Boundaries and shocks complete");

function population(seed, adverse = false) {
  return uniforms("monteCarlo", 8, 0, seed).map((u, i) => ({ seed: Math.floor(u * 2 ** 32),
    scenario: adverse ? "compound" : ["repeated", "surge", "ramp", "cheap"][i % 4],
    topology: adverse ? "distributed" : "hub", pressure: adverse ? "correlated" : "continuous",
    reliability: adverse ? 68 : 80 + 10 * (i % 2), size: adverse ? 2 : 1, provision: adverse ? 21 : 7,
    coverage: adverse ? 65 : 95, bias: adverse ? 60 : 100 }));
}
const training = population(941);
const parameters = Object.fromEntries(Object.entries({ quota: [1, 3, 5], target: [55, 75, 95],
  allocation: [25, 45, 75], cooldown: [2, 4, 7] }).map(([key, values]) =>
  [key, { distribution: "choice", initial: values[1], values }]));
const spec = { parameters, constraints: [], seeds: { search: 946 }, search: { algorithm: "hill", evaluations: 9, restarts: 1 } };
const space = searchSpace(spec);
function evaluate(parameters, { id }) {
  const means = average(training.map(({ seed, ...env }) => play(seed, { ...env, ...arms.Hybrid, ...parameters })));
  return { parameters, id, means, score: means.utility };
}
const search = await searchCandidates(spec, space, evaluate(space.baseline, { id: 0 }), evaluate);
const selected = search.history.reduce((a, b) => b.score > a.score ? b : a);
const low = { controller: "fixed", quota: 1 };
const frozen = { Fixed: arms.Fixed, Low: low, Threshold: arms.Threshold, Hybrid: arms.Hybrid,
  Selected: { ...arms.Hybrid, ...selected.parameters } };
const validation = compare(population(942), frozen);
const adverse = compare(population(943, true), frozen);
// Follow-up after seeing suppressed automation in the original panel. Do not re-select.
const year = compare(matched.map(r => ({ ...r, recovery: 239 })), { Low: low, Hybrid: arms.Hybrid });
const response = compare(matched, { Two: { controller: "fixed", quota: 2 }, Throttle: low,
  Defense: { controller: "fixed", quota: 2, fixed: { reservation: 6, priority: 5, extra: 1 } } });
console.log("Frozen validation complete");
const stress = await forecast(examples.governor, ({ config, seeds, steps }) => {
  const model = securityGovernor(seeds.exogenous, { ...arms.Hybrid, ...config });
  return Array.from({ length: steps }, () => model.advance());
}, { source: recipe.id });
if (!("forecasts" in stress)) throw new Error("Incomplete forecast");
const report = { panel, benign, information, delegation, lag, sweep, disturbances, training, year, response,
  search, selected: selected.id, validation, adverse,
  stress: { spec: stress.identity.spec, forecasts: stress.forecasts, effects: stress.greeks, trials: stress.trials,
    seeds: stress.blocks.map(b => b.rows[0].seeds.exogenous) } };
const json = JSON.stringify(report, (_, v) => typeof v === "number" ? Number(v.toFixed(5)) : v, 2);
await writeFile(new URL("../spec/empirical/security-governor-results.json", import.meta.url), json + "\n");
console.table(panel.entries.map(({ id, means }) => ({ id, delivered: means.delivered, debt: means.debt,
  violations: means.violations, returned: means.returned, utility: means.utility })));
