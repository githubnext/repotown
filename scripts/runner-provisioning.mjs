import recipe from "../public/cracktro/studies/runner-provisioning.json" with { type: "json" };
import { searchCandidates, searchSpace } from "../public/optimization-search.js";
import { provisioningWorkload } from "../public/cracktro/studies/provisioning-workload.js";
import { frontier, group, mean } from "../src/engine/experiment-statistics.js";
import { inference } from "../public/forecast/statistics.js";
import { runTrials } from "./study.mjs";

const url = new URL("../public/cracktro/studies/runner-provisioning.json", import.meta.url);
const train = ["monday", "burst"], test = ["scarce", "shift", "expensive"];
const choice = (initial, values) => ({ initial, values, distribution: "choice" });
const spec = { parameters: { warm: choice(0, [0, 1, 2]), up: choice(1, [1, 2, 3]),
  down: choice(2, [1, 2, 3]), spread: choice(1, [.5, 1, 1.5]) }, constraints: [], seeds: { search: 71 },
  search: { algorithm: "hill", restarts: 1, evaluations: 14, probes: 6 } };
const space = searchSpace(spec);
function evaluate(parameters, { id, move }) {
  const scores = train.flatMap(scenario => recipe.seeds.map(seed => {
    const w = provisioningWorkload({ scenario, scaling: "hybrid", ...parameters }, seed);
    w.advance(3600);
    const r = w.observe();
    return r.value - r.cost - r.eligibleWait / 300 - r.violations;
  }));
  return { id, move, parameters, score: mean(scores) };
}
const search = await searchCandidates(spec, space, evaluate(space.baseline, { id: 0, move: "reference" }), evaluate);
const selected = search.history.reduce((a, b) => b.score > a.score ? b : a);
const seeds = [151, 152, 153, 154, 155, 156];
const panels = {};
for (const scenario of [...train, ...test]) {
  const policies = { ...recipe.arms, warm: { scaling: "reactive", warm: 1 },
    tuned: { scaling: "hybrid", ...selected.parameters } };
  const arms = Object.fromEntries(Object.entries(policies).map(([name, config]) => [name, { ...config, scenario }]));
  const rows = await runTrials({ ...recipe, seeds, arms }, url, 4);
  const paired = group(rows, row => row.arm, trials => trials.sort((a, b) => a.seed - b.seed).map(r => r.state));
  const metrics = Object.keys(rows[0].state);
  const means = group(rows, row => row.arm, trials => Object.fromEntries(metrics.map(key =>
    [key, mean(trials.map(r => r.state[key]))])));
  const differences = {};
  for (const [a, b] of [["predictive", "reactive"], ["hybrid", "predictive"], ["predictive", "static"],
    ["warm", "reactive"], ["hybrid", "static"], ["budget-constrained", "hybrid"], ["tuned", "hybrid"]]) {
    differences[`${a}-${b}`] = Object.fromEntries(metrics.map(k =>
      [k, inference(paired[a].map((r, i) => r[k] - paired[b][i][k]))]));
  }
  const pareto = frontier(Object.keys(arms), arm => {
    const r = means[arm];
    return [r.cost, r.eligibleWait, -r.value, -r.jain];
  });
  panels[scenario] = { heldOut: test.includes(scenario), means, pareto, differences, paired };
}
console.log(JSON.stringify({ train, trainingSeeds: recipe.seeds, search, selected, seeds, panels }));
