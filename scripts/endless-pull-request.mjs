import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { availableParallelism } from "node:os";
import { parseArgs } from "node:util";
import recipe from "../public/cracktro/studies/endless-pull-request.json" with { type: "json" };
import { catalog } from "../public/studies.js";
import { bootstrap, describe, permutation } from "./policy/statistics.mjs";
import { endlessReport, pack, saveExperiment } from "../src/studies/legacy-archive.mjs";

export { endlessReport };
export const endless = "endless-pull-request";
const url = new URL("../public/cracktro/studies/endless-pull-request.json", import.meta.url);
const { metrics } = catalog.get(endless);
const map = (keys, fn) => Object.fromEntries(keys.map(key => [key, fn(key)]));
const losses = ["totalCost", "effort", "maintenance", "escaped", "failed", "decisionMinutes", "leadMinutes", "beliefError"];

/** @param {{steps:number, seeds:number[], arms:Record<string, object>}} [design] */
export function endlessRuns(rows, design = recipe) {
  const samples = new Map(), tapes = new Map(), histories = new Map();
  for (const { arm, seed, config, position, state } of rows) {
    const key = `${arm}:${seed}`;
    assert(Object.hasOwn(design.arms, arm) && design.seeds.includes(seed), `Unexpected trial ${key}`);
    assert(!samples.has(key), `Duplicate trial ${key}`);
    assert.deepEqual(config, design.arms[arm], `Wrong policy ${key}`);
    assert(position.step === design.steps && position.time === design.steps && state.months === design.steps,
      `Wrong cutoff ${key}`);
    assert(metrics.every(k => Number.isFinite(state[k])) && state.demand === 2 * design.steps - 1 &&
      state.demand === state.open + state.delivered && JSON.parse(state.tape).length === state.demand,
    `Invalid observation ${key}`);
    if (tapes.has(seed)) assert.equal(state.tape, tapes.get(seed), `Unmatched demand ${key}`);
    tapes.set(seed, state.tape);
    const history = JSON.parse(state.history);
    assert(history.length === design.steps && history.every((r, i) => r.month === i + 1 &&
      [r.cost, r.delivered, r.maintenance, r.failed].every(Number.isFinite)), `Missing monthly observation ${key}`);
    histories.set(key, history);
    samples.set(key, { seed: String(seed), metrics: map(metrics, k => state[k]) });
  }
  const runs = map(Object.keys(design.arms), arm => design.seeds.map(seed => {
    const sample = samples.get(`${arm}:${seed}`);
    assert(sample, `Missing trial ${arm}:${seed}`);
    return sample;
  }));
  const history = map(Object.keys(design.arms), arm => design.seeds.map(seed => histories.get(`${arm}:${seed}`)));
  return { runs, workloads: design.seeds.map(seed => tapes.get(seed)), history };
}

function estimate(values, { seed, draws }) {
  const { count, mean, median, q1, q3, p95 } = describe(values);
  return { n: count, delta: mean, median, q1, q3, p95, ci95: bootstrap(values, seed, draws), p: permutation(values, seed) };
}

async function collect(design, jobs) {
  const { runTrials } = await import("./study.mjs");
  return endlessRuns(await runTrials(design, url, jobs), design);
}

export async function replayEndless(record, expected) {
  const arms = map(Object.keys(record.policies), arm => {
    const { experiment, ...config } = record.policies[arm];
    assert.equal(experiment, endless);
    return config;
  });
  const design = { ...recipe, arms, steps: record.steps, seeds: record.seeds.map(Number) };
  const { runs, workloads } = await collect(design, 2);
  assert.deepEqual(workloads, record.workloads, `${record.id}: demand changed`);
  assert.deepEqual(runs, expected, `${record.id}: outcomes changed`);
}

export async function runEndlessStudy({ quick = false, factors = false, factor = "", seeds = recipe.seeds.length,
  jobs = Math.min(2, availableParallelism()), record = "" } = {}) {
  for (const [key, n] of Object.entries({ seeds, jobs }))
    assert(Number.isSafeInteger(n) && n > 0 && n <= 64, `${key} must be between 1 and 64`);
  assert(!factor || !factors && Object.hasOwn(recipe.factors, factor), "Choose --factors or one named --factor");
  const pair = ["Maintainer", "Experiment"];
  const design = { ...recipe, seeds: Array.from({ length: seeds }, (_, i) => recipe.seeds[0] + i),
    arms: quick ? map(pair, arm => recipe.arms[arm]) : recipe.arms };
  const { runs, workloads, history } = await collect(design, jobs);
  const report = endlessReport(runs);
  const horizons = map([1, 6, 12, 24], month => map(Object.keys(report.comparisons), arm =>
    map(["cost", "delivered", "maintenance", "failed"], k =>
      estimate(history[arm].map((months, i) => months[month - 1][k] - history[recipe.reference][i][month - 1][k]),
        recipe.analysis))));
  const independence = quick ? null : endlessReport({
    shared: runs["AI review"], independent: runs["Independent AI review"],
  }, { ...recipe, reference: "shared" }).comparisons.independent;
  if (record) {
    const git = (...args) => execFileSync("git", args, { cwd: import.meta.dirname, encoding: "utf8" }).trim();
    const dirty = git("status", "--porcelain", "--", ".", "../src/engine", "../public/cracktro/studies");
    saveExperiment(pack({
      id: record, commit: git("rev-parse", "HEAD"), node: process.version, workingTree: Boolean(dirty),
      question: recipe.question, reference: recipe.reference, steps: recipe.steps, analysis: recipe.analysis,
      seeds: design.seeds.map(String), workloads,
      policies: map(Object.keys(design.arms), arm => ({ experiment: endless, ...design.arms[arm] })),
    }, runs));
  }
  const sensitivity = {};
  for (const [name, settings] of Object.entries(recipe.factors)) {
    if (!factors && factor !== name) continue;
    const arms = map(pair, arm => ({ ...recipe.arms[arm], ...settings }));
    const block = await collect({ ...design, arms }, jobs);
    if (!("regime" in settings)) assert.deepEqual(block.workloads, workloads, `Demand drift under ${name}`);
    // Preserve within-seed covariance for the difference of policy contrasts.
    const interaction = map(losses, k => {
      const effect = (panel, i) => panel.Experiment[i].metrics[k] - panel.Maintainer[i].metrics[k];
      return estimate(design.seeds.map((_, i) => effect(block.runs, i) - effect(runs, i)), recipe.analysis);
    });
    sensitivity[name] = { settings, interaction, ...endlessReport(block.runs) };
  }
  return { seeds: design.seeds, steps: design.steps, ...report, independence, horizons, sensitivity };
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { quick: { type: "boolean" }, factors: { type: "boolean" },
    factor: { type: "string" }, jobs: { type: "string" }, seeds: { type: "string" }, record: { type: "string" } } });
  const { jobs, seeds } = values;
  console.log(JSON.stringify(await runEndlessStudy({ ...values,
    jobs: jobs == null ? undefined : Number(jobs), seeds: seeds == null ? undefined : Number(seeds) }), null, 2));
}
