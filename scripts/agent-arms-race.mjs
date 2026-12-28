import { writeFile } from "node:fs/promises";
import recipe from "../public/cracktro/studies/agent-arms-race.json" with { type: "json" };
import { uniforms } from "../public/forecast/sampling.js";
import { inference, sensitivity } from "../public/forecast/statistics.js";
import { pareto, searchCandidates, searchSpace } from "../public/optimization-search.js";
import { agentArmsRace } from "../src/engine/ecosystem/agent-arms-race.js";
import { mean } from "../src/engine/experiment-statistics.js";

const { arms, seeds, steps } = recipe;
const metrics = ["delivered", "value", "stock", "exposure", "verified", "queue", "human", "spent",
  "securitySpend", "inference", "inferenceUnits", "repairWait", "saturation", "first", "last", "lateDebt", "lateQueue",
  "introduced", "eliminated", "conditionDays", "unseen", "shared", "sharedPool", "checks", "correlated",
  "interventions", "unnecessary", "repairs", "repairCompute"];
const project = fn => Object.fromEntries(metrics.map(key => [key, fn(key)]));
const average = rows => project(key => mean(rows.map(row => row[key])));
function run(seed, config) {
  const model = agentArmsRace(seed, config);
  const path = Array.from({ length: steps }, () => model.advance());
  const final = path.at(-1);
  return { ...final, first: path[13].delivered, last: final.delivered - path[69].delivered,
    before: path[20].queue, endBurst: Math.min(...path.slice(49, 56).map(row => row.queue)),
    lastWeek: Math.max(...path.slice(-7).map(row => row.queue)),
    lateDebt: final.stock - path[55].stock, lateQueue: final.queue - path[55].queue };
}
const panel = Object.fromEntries(Object.entries(arms).map(([name, policy]) => {
  const rows = seeds.map(seed => run(seed, policy));
  return [name, { means: average(rows), rows: rows.map(row => project(k => row[k])) }];
}));
function paired(rows, reference) {
  return project(key => inference(rows.map((r, i) => r[key] - reference[i][key])));
}
const contrasts = [["Development", "Human"], ["Symmetric", "Development"], ["Independent", "Shared"],
  ["Reserved", "Independent"], ["Adaptive", "Independent"]].map(([a, b]) =>
  ({ a, b, effects: paired(panel[a].rows, panel[b].rows) }));

const pressures = ["continuous", "increasing", "bursty", "correlated"];
function enterprises(seed, n, adverse = false) {
  const sample = uniforms("monteCarlo", n, 0, seed);
  return sample.map((u, i) => {
    const reliability = adverse ? 65 : i & 16 ? 95 : 80;
    return { seed: Math.floor(u * 2 ** 32), size: adverse || i & 4 ? 2 : 1,
      topology: i & 8 ? "distributed" : "hub", devReliability: reliability, defReliability: reliability,
      pressure: adverse ? pressures[2 + i % 2] : pressures[i % 4] };
  });
}
const training = enterprises(821, 32);
const simulate = (policy, cohort) => cohort.map(({ seed, ...environment }) => run(seed, { ...environment, ...policy }));
const center = { development: 50, defense: 50, autonomy: 4, diverse: 0, reviewers: 3, reserve: 0, price: 2 };
const changes = { development: { development: 100 }, defense: { defense: 100 },
  reliability: { devReliability: 99, defReliability: 99 }, diversification: { diverse: 1 },
  reviewers: { reviewers: 4 }, reservation: { reserve: 1 }, autonomy: { autonomy: 5, diverse: 1 },
  cheaper: { price: 1 } };
const base = simulate(center, training);
const results = Object.values(changes).map(change => simulate({ ...center, ...change }, training));
const blocks = training.map((_, i) => ({ rows: [{ arms: [base, ...results].map(rows =>
  ({ path: project(key => [rows[i][key]]) })) }] }));
const stencils = Object.keys(changes).flatMap((x, i) => metrics.map(outcome => ({
  x, outcome, functional: "mean", kind: "contrast", horizon: 1, index: `${x}:${outcome}`, flags: [],
  terms: [{ id: i + 1, at: 1, weight: 1 }, ...x === "autonomy" ?
    [{ id: Object.keys(changes).indexOf("diversification") + 1, at: 1, weight: -1 }] : []],
})));
const controls = Object.fromEntries(Object.entries(changes).map(([x, change]) =>
  [x, { values: [x === "autonomy" ? { ...center, diverse: 1 } : center, { ...center, ...change }] }]));
const effects = sensitivity({ stencils, spec: { outcomes: project(() => ({ op: "terminal" })), controls } }, blocks)
  .map(({ x, outcome, estimate, ci95, flags }) => ({ x, outcome, estimate, ci95, flags }));
const levels = { development: [50, 100], defense: [50, 100], diverse: [0, 1], reserve: [0, 1] };
const spec = { parameters: Object.fromEntries(Object.entries(levels).map(([key, values]) =>
  [key, { distribution: "choice", initial: values[0], values }])),
  constraints: [], seeds: { search: 50 }, search: { algorithm: "grid", evaluations: 16, restarts: 1 } };
const space = searchSpace(spec);
function evaluate(parameters, { id }) {
  const means = average(simulate({ ...parameters, autonomy: 5 }, training));
  const score = means.value - means.exposure / 20 - means.spent / 20 - means.human / 5 - 3 * means.stock;
  return { parameters, id, means, score };
}
const { history } = await searchCandidates(spec, space, evaluate(space.baseline, { id: 0 }), evaluate);
const frontier = pareto(history, ["value", "exposure", "spent", "human", "stock"].map(metric =>
  ({ metric, direction: metric === "value" ? "max" : "min" }))).map(c => c.id);
const winner = history.reduce((a, b) => b.score > a.score ? b : a);
const holdout = [enterprises(931, 32), enterprises(932, 16, true)].map(cohort => {
  const rows = simulate({ ...winner.parameters, autonomy: 5 }, cohort);
  const reference = simulate(arms.Independent, cohort);
  return { cohort, selected: average(rows), independent: average(reference), effects: paired(rows, reference) };
});
const sweep = [0, 25, 50, 75, 100].map(defense => {
  const rows = simulate({ ...arms.Independent, defense, pressure: "bursty" }, training);
  const overloaded = rows.filter(r => r.endBurst > r.before);
  return { defense, means: average(rows), debtGrowing: rows.filter(r => r.lateDebt > 0).length,
    overloaded: overloaded.length, recovered: overloaded.filter(r => r.lastWeek <= r.before).length,
    queueGrowing: rows.filter(r => r.lateQueue > 0).length };
});
const report = { seeds, panel, contrasts, training, center, changes, forecast: average(base), effects,
  sweep, history, frontier, selected: winner.id, holdout };
const json = JSON.stringify(report, (_, v) => typeof v === "number" ? Number(v.toFixed(5)) : v, 2);
await writeFile(new URL("../spec/empirical/agent-arms-race-results.json", import.meta.url), json + "\n");
console.table(Object.fromEntries(Object.entries(panel).map(([id, row]) => [id, row.means])));
