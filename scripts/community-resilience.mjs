import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import recipe from "../public/cracktro/studies/community-resilience.json" with { type: "json" };
import { searchCandidates, searchSpace } from "../public/optimization-search.js";
import { catalog } from "../public/studies.js";
import { bootstrap, mean } from "../src/engine/experiment-statistics.js";
import { isMain } from "../src/is-main.mjs";
import { runTrials } from "./study.mjs";

const url = new URL("../public/cracktro/studies/community-resilience.json", import.meta.url);
const pairs = [
  ["Mentoring", "Delivery"], ["Distribute", "Expert"], ["Document", "Delivery"],
  ["Departure", "Expert"], ["Fast response", "Delivery"], ["Reputation", "Lottery"],
  ["Succession", "Departure"], ["AI guide", "Human guide"], ["Growth", "Delivery"], ["Remediation", "Incident"],
];
const metrics = [...catalog.get("community-resilience").metrics, "mentored"];
const measures = ["density", "concentration", "fragmentation", "centralization", "mentoring", "reputationConcentration",
  "trustCalibrationError", "uncertainty", "reactivationRate", "churn", "newcomerIntegration", "newcomerDisadvantage",
  "evidenceCoverage", "persistence", "reciprocity", "activation", "independentDays", "freshness", "maintainers", "returning"];

export function gradeResilience(rows, design) {
  const sample = new Map();
  for (const { seed, arm, config, state, position } of rows) {
    const key = `${arm}:${seed}`;
    assert(!sample.has(key), `Duplicate trial ${key}`);
    assert(design.seeds.includes(seed) && Object.hasOwn(design.arms, arm), `Unexpected trial ${key}`);
    assert.deepEqual(config, design.arms[arm], `Wrong config ${key}`);
    const history = JSON.parse(state.history), workload = JSON.parse(state.workload);
    assert(position.step === design.steps && history.length === design.steps && workload.length === design.steps &&
      history.at(-1).merges === state.merges && state.early === history[Math.min(6, design.steps - 1)].merges,
      `Wrong cutoff ${key}`);
    assert(metrics.every(m => Number.isFinite(state[m])) && state.defective <= state.merges &&
      state.unanswered <= state.abandoned && state.outsideMerges <= state.merges, `Invalid outcome ${key}`);
    const observed = JSON.parse(state.measures);
    assert(measures.every(m => observed[m] === null || Number.isFinite(observed[m])), `Missing measure ${key}`);
    sample.set(key, { ...state, ...Object.fromEntries(measures.map(m => [m, observed[m] ?? -1])),
      peakBurnout: Math.max(...history.map(d => d.burnout)),
      loss: observed.expertiseRecovery.loss ?? -1, recoveryDays: observed.expertiseRecovery.recoveryDays ?? -1 });
  }
  const observations = {};
  for (const arm of Object.keys(design.arms)) {
    observations[arm] = design.seeds.map(seed => {
      const row = sample.get(`${arm}:${seed}`);
      assert(row, `Missing trial ${arm}:${seed}`);
      const base = sample.get(`${Object.keys(design.arms)[0]}:${seed}`);
      assert(row.workload === base.workload, `Unmatched demand ${arm}:${seed}`);
      return row;
    });
  }
  const keys = [...metrics, ...measures, "peakBurnout", "loss", "recoveryDays"];
  const means = Object.fromEntries(Object.entries(observations).map(([arm, group]) =>
    [arm, Object.fromEntries(keys.map(k => [k, mean(group.map(r => r[k]).filter(v => v !== -1))]))]));
  const contrasts = {};
  for (const [arm, control] of pairs) {
    const group = observations[arm], base = observations[control];
    if (!group || !base) continue;
    if (arm !== "Growth") assert(group.every((r, i) => r.demand === base[i].demand), `Unmatched arrivals ${arm}`);
    contrasts[arm] = { control, differences: Object.fromEntries(keys.map(k => {
      const delta = group.flatMap((r, i) => r[k] === -1 || base[i][k] === -1 ? [] : [r[k] - base[i][k]]);
      return [k, { n: delta.length, mean: mean(delta), ci95: bootstrap(delta, 731, 2000) }];
    })) };
  }
  return { seeds: design.seeds, means, contrasts };
}

async function experiment(jobs) {
  const panel = async (seeds, options, arms = Object.entries(recipe.arms), steps = recipe.steps) => {
    const design = { ...recipe, seeds, steps, arms: Object.fromEntries(arms
      .map(([name, arm]) => [name, { ...arm, ...options }])) };
    return gradeResilience(await runTrials(design, url, jobs), design);
  };
  const primary = await panel(recipe.seeds, {});
  const spec = { seeds: { search: 731 }, constraints: [], search: { algorithm: "sensitivity", evaluations: 2, restarts: 1 },
    parameters: { halfLifeDays: { distribution: "choice", values: [30, 90, 180], initial: 90 } } };
  const space = searchSpace(spec);
  const sensitivity = { 90: primary.contrasts.Succession };
  const run = (parameters, contrast) => {
    sensitivity[parameters.halfLifeDays] = contrast;
    return { parameters, score: contrast.differences.redundancy.mean };
  };
  const { Departure, Succession } = recipe.arms;
  await searchCandidates(spec, space, run(space.baseline, primary.contrasts.Succession), async parameters =>
    run(parameters, (await panel(recipe.seeds, parameters, Object.entries({ Departure, Succession }))).contrasts.Succession));
  const heldOut = await panel([901, 902, 903, 904], { load: 3 });
  const { Delivery, Mentoring } = recipe.arms;
  const longitudinal = await panel(recipe.seeds, { exitPerTenThousand: 3 }, Object.entries({ Delivery, Mentoring }), 91);
  const succession = await panel(recipe.seeds, { departure: true }, Object.entries({ Delivery, Mentoring }));
  return { primary, sensitivity, heldOut, longitudinal, succession };
}

if (isMain(import.meta.url)) {
  const { values } = parseArgs({ options: { jobs: { type: "string", default: "2" } } });
  console.log(JSON.stringify(await experiment(Number(values.jobs)), null, 2));
}
