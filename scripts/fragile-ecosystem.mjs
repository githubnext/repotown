import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import recipe from "../public/cracktro/studies/fragile-ecosystem.json" with { type: "json" };
import { catalog } from "../public/studies.js";
import { bootstrap, describe, mean, permutation } from "./policy/statistics.mjs";
import { pack, saveExperiment } from "./experiments.mjs";

export const ecosystem = "fragile-ecosystem";

async function search() {
  // Archive validation also loads this module, but only the search needs built browser modules.
  const { optimize } = await import("../public/optimization.js");
  const { advanceDay, createTrial } = await import("../public/cracktro/studies/fragile-town.js");
  function gradeEcosystem({ policy }, { population, scenario, populationSeed, environmentSeed }) {
    const trial = createTrial(populationSeed, { policy, topology: population, shock: scenario, seed: environmentSeed });
    for (let i = 1; i <= recipe.steps; i++) advanceDay(trial, i);
    return trial.metrics();
  }
  return optimize({
    version: 1, grader: ecosystem, parameters: {
      policy: { distribution: "choice", values: ["automated", "grouped", "cooldown", "contribute"], initial: "automated" },
    }, constraints: [], search: { algorithm: "grid", evaluations: 3, restarts: 1, patience: 3 },
    objectives: [
      { metric: "exposureMinutes", direction: "min", weight: 1 / 1440 },
      { metric: "incidents", direction: "min", weight: 1 },
      { metric: "developerMinutes", direction: "min", weight: 1 / 480 },
    ],
    panels: {
      development: { populations: ["preferential"], scenarios: ["breaking"], replications: 4 },
      validation: { populations: ["tree"], scenarios: ["none"], replications: 4 },
      heldOut: { populations: ["layered"], scenarios: ["behavioral"], replications: 8 },
    },
    seeds: { search: 117, population: 118, environment: 119, analysis: 120 }, draws: 2000, maxTrials: 40,
  }, gradeEcosystem, { source: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim() });
}
const url = new URL("../public/cracktro/studies/fragile-ecosystem.json", import.meta.url);
const { metrics } = catalog.get(ecosystem);
const map = (keys, fn) => Object.fromEntries(keys.map(key => [key, fn(key)]));
const design = { ...recipe, arms: { ...recipe.arms, ...recipe.sensitivityArms } };
const policies = map(Object.keys(design.arms), arm => ({ experiment: ecosystem, ...design.arms[arm] }));

/** @param {{steps:number, seeds:number[], arms:Record<string, object>}} [design] */
export function ecosystemRuns(rows, design = recipe) {
  const samples = new Map(), workloads = new Map();
  for (const { arm, seed, config, position, state } of rows) {
    const key = `${arm}:${seed}`;
    assert(Object.hasOwn(design.arms, arm) && design.seeds.includes(seed), `Unexpected trial ${key}`);
    assert(!samples.has(key), `Duplicate trial ${key}`);
    assert.deepEqual(config, design.arms[arm], `Wrong policy ${key}`);
    assert(position.step === design.steps && position.time === design.steps && state.day === design.steps, `Wrong cutoff ${key}`);
    assert(Number.isInteger(state.workload) && metrics.every(k => Number.isFinite(state[k])), `Invalid observation ${key}`);
    if (workloads.has(seed)) assert.equal(state.workload, workloads.get(seed), `Unmatched workload ${key}`);
    workloads.set(seed, state.workload);
    samples.set(key, { seed: String(seed), metrics: map(metrics, k => state[k]) });
  }
  const runs = map(Object.keys(design.arms), arm => design.seeds.map(seed => {
    const sample = samples.get(`${arm}:${seed}`);
    assert(sample, `Missing trial ${arm}:${seed}`);
    return sample;
  }));
  return { runs, workloads: design.seeds.map(seed => workloads.get(seed)) };
}

export function ecosystemReport(runs) {
  const { seed, draws } = recipe.analysis;
  const arms = Object.keys(runs);
  const means = map(arms, arm => map(metrics, k => mean(runs[arm].map(r => r.metrics[k]))));
  const comparisons = map(arms.filter(arm => arm !== "Manual"), arm => {
    const control = arm === recipe.reference ? "Manual" :
      arm === "Compatible declarations" ? "Exact declarations" : recipe.reference;
    const differences = map(metrics, k => {
      const values = runs[arm].map((row, i) => row.metrics[k] - runs[control][i].metrics[k]);
      const { count, mean, median, q1, q3, p95 } = describe(values);
      return { n: count, delta: mean, median, q1, q3, p95, ci95: bootstrap(values, seed, draws), p: permutation(values, seed) };
    });
    return { control, differences };
  });
  return { means, comparisons };
}

async function panel(design, jobs) {
  const { runTrials } = await import("./study.mjs");
  return ecosystemRuns(await runTrials(design, url, jobs), design);
}

export function ecosystemMetadata(id, commit, workloads) {
  return {
    id, commit, node: process.version, question: recipe.question, seeds: recipe.seeds.map(String),
    policies, reference: recipe.reference, steps: recipe.steps, analysis: recipe.analysis, workloads,
  };
}

export function checkEcosystem(record) {
  const { id, commit, workloads } = record;
  const { node: _node, ...expected } = ecosystemMetadata(id, commit, workloads);
  for (const [key, value] of Object.entries(expected)) assert.deepEqual(record[key], value, `Wrong ecosystem ${key}`);
  assert(Array.isArray(workloads) && workloads.length === recipe.seeds.length && workloads.every(Number.isInteger),
    "Invalid workload fingerprints");
  for (const columns of Object.values(record.measurements)) {
    assert.deepEqual(Object.keys(columns).sort(), [...metrics].sort(), "Wrong ecosystem endpoints");
    assert(metrics.every(k => Array.isArray(columns[k]) && columns[k].every(Number.isFinite)), "Invalid ecosystem observation");
  }
}

export async function replayEcosystem(record, expected) {
  const { runs, workloads } = await panel(design, 2);
  assert.deepEqual(workloads, record.workloads, "Ecosystem inputs changed");
  assert.deepEqual(runs, expected, "Ecosystem outcomes changed");
}

async function analyze(values) {
  const jobs = Number(values.jobs);
  const revision = () => {
    const git = (...args) => execFileSync("git", args, { cwd: import.meta.dirname, encoding: "utf8" }).trim();
    assert(!git("status", "--porcelain", "--", ".", "../src/engine", "../public/cracktro/studies", "../public/studies.json"),
      "Commit study and engine before recording");
    return git("rev-parse", "HEAD");
  };
  const commit = values.record && revision();
  const { runs, workloads } = await panel(design, jobs);
  if (values.record) {
    assert.equal(revision(), commit);
    saveExperiment(pack(ecosystemMetadata(values.record, commit, workloads), runs));
  }
  const sensitivity = {};
  if (values.sensitivity) {
    for (const topology of ["random", "modular", "star"]) {
      const arms = map(["Manual", "Automated", "Grouped"], arm => ({ ...recipe.arms[arm], topology }));
      const sample = await panel({ ...recipe, arms }, jobs);
      sensitivity[topology] = { ...sample, ...ecosystemReport(sample.runs) };
    }
  }
  return { ...recipe, workloads, ...ecosystemReport(runs), sensitivity };
}

if (import.meta.main) {
  const { values } = parseArgs({ options: {
    jobs: { type: "string", default: "2" }, record: { type: "string" }, sensitivity: { type: "boolean" }, optimize: { type: "boolean" },
  } });
  console.log(JSON.stringify(values.optimize ? await search() : await analyze(values)));
}
