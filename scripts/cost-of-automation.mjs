import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolveStudy } from "../public/studies.js";
import { createAutomation } from "../src/engine/automation-study.js";
import { pairedTeams, automationReport } from "../src/engine/automation-analysis.js";
import { mean, bootstrap } from "../src/engine/experiment-statistics.js";
import { digest } from "./policy/data.mjs";
import { runTrials } from "./study.mjs";

const experiment = "cost-of-automation";
const entries = (arms, fn) => Object.fromEntries(Object.entries(arms).map(([name, config]) => [name, fn(config)]));
const policies = arms => entries(arms, config => ({ experiment, ...config }));

function observations(rows, reference, includeTeams = true) {
  const runs = {}, bases = new Map(rows.filter(r => r.arm === reference).map(r => [r.seed, r.state]));
  for (const { arm, seed, state } of rows) {
    const { teamValues, trajectory, ...metrics } = state;
    assert.equal(metrics.merges + metrics.unfinished, metrics.demand);
    assert.equal(metrics.accepted + metrics.openPRs + metrics.rejectedPRs, metrics.proposals);
    assert.equal(metrics.executed + metrics.pending, metrics.admitted);
    assert(metrics.credits + metrics.reserved <= metrics.budget);
    assert.equal(JSON.parse(trajectory).at(-1).merges, metrics.merges);
    if (metrics.completionHours === -1) metrics.completionHours = null;
    const base = bases.get(seed);
    assert(base, `Missing ${reference} run for seed ${seed}`);
    assert.equal(metrics.demand - metrics.incidents, base.demand - base.incidents, "Unmatched exogenous demand");
    Object.assign(metrics, pairedTeams(state, base));
    if (includeTeams) for (const [index, value] of teamValues.entries()) metrics[`team${index + 1}`] = value;
    (runs[arm] ??= []).push({ seed: String(seed), metrics });
  }
  return runs;
}

export async function automationRuns(record, jobs = 2) {
  const { design, url } = await resolveStudy(experiment);
  assert.deepEqual(record.policies, policies(design.arms));
  assert.equal(record.steps, design.steps);
  const rows = await runTrials({ ...design, seeds: record.seeds.map(Number) }, url, jobs);
  return observations(rows, record.reference);
}

async function screen() {
  const { design, url } = await resolveStudy(experiment);
  async function measure(budget, seeds) {
    const { Local, Evidence } = design.arms;
    const arms = entries({ Local, Evidence }, config => ({ ...config, budget }));
    const rows = await runTrials({ ...design, arms, seeds }, url, 2);
    const runs = observations(rows, "Local");
    const gap = runs.Evidence.map(({ metrics }, i) => metrics.value - runs.Local[i].metrics.value);
    return { budget, seeds, gap, mean: mean(gap), ci95: bootstrap(gap, "cao/screen"),
      spend: entries(runs, rows => mean(rows.map(r => r.metrics.credits))) };
  }
  const coarse = [];
  for (const budget of [0, 60, 120, 180, 240]) coarse.push(await measure(budget, [401, 402, 403]));
  const intervals = coarse.slice(1).map((b, i) => ({ from: coarse[i].budget, to: b.budget,
    marginal: (b.mean - coarse[i].mean) / 60, reversal: Math.sign(b.mean) * Math.sign(coarse[i].mean) < 0 }));
  const { from, to } = intervals.reduce((a, b) => Math.abs(a.marginal) >= Math.abs(b.marginal) ? a : b);
  const refinement = [];
  for (const budget of [from, (from + to) / 2, to]) refinement.push(await measure(budget, [411, 412, 413, 414]));
  return { coarse, intervals, refinement };
}

function fullOptions(config) {
  const options = { ...config, teams: 1000, start: 24, stop: 240 };
  if (config.pauseAt) {
    options.pauseAt *= 250;
    options.resumeAt *= 250;
  }
  return options;
}

// Large boards run directly, one enterprise at a time, outside browser RPC deadlines.
function full(seed, arms, selected) {
  assert(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff);
  assert(!selected || Object.hasOwn(arms, selected), "Unknown arm");
  for (const [arm, config] of Object.entries(arms)) {
    if (selected && selected !== arm) continue;
    const options = fullOptions(config);
    const sim = createAutomation(seed, options);
    assert.equal(sim.inventory.length, 50000);
    for (let i = 0; i < 48; i++) sim.step();
    console.log(JSON.stringify({ arm, seed, config: options, state: sim.read() }));
  }
}

function compare(files, arms) {
  const seen = new Set();
  const rows = files.flatMap(file => readFileSync(file, "utf8").trim().split("\n").map(line => JSON.parse(line)));
  for (const { seed, state, arm, config } of rows) {
    assert(Object.hasOwn(arms, arm) && Number.isInteger(seed) && state.teams === 1000 &&
      state.teamValues.length === state.teams && state.hour === 288, "Expected full enterprise runs");
    assert.deepEqual(config, fullOptions(arms[arm]), `Unexpected configuration for ${arm}`);
    const key = `${seed}/${arm}`;
    assert(!seen.has(key), `Duplicate run: ${key}`);
    seen.add(key);
  }
  assert(rows.some(r => r.arm === "Local") && new Set(rows.map(r => r.arm)).size >= 2, "Include Local and a challenger");
  rows.sort((a, b) => a.seed - b.seed);
  return automationReport(observations(rows, "Local", false), "Local");
}

if (import.meta.main) {
  const [command, arg, selected] = process.argv.slice(2);
  const { design, entry } = await resolveStudy(experiment);
  if (command === "full") full(Number(arg), design.arms, selected);
  else if (command === "compare") console.log(JSON.stringify(compare(process.argv.slice(3), design.arms), null, 2));
  else if (command === "screen") console.log(JSON.stringify(await screen(), null, 2));
  else if (command === "record") {
    const { pack, saveExperiment } = await import("../src/studies/legacy-archive.mjs");
    const sources = ["automation-study.js", "repo-assist.js", "cao.js", "enterprise-workload.js", "world.js",
      "playbooks/simulation.js", "playbooks/quality.js", "automation-analysis.js", "experiment-statistics.js"];
    const model = digest(sources.map(file => readFileSync(new URL(`../src/engine/${file}`, import.meta.url), "utf8")));
    const record = { id: arg, question: entry.question, node: process.version, steps: design.steps,
      commit: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
      provenance: "Base commit plus CAO model digest; synthetic four-team pilot, not the full-scale population.",
      model, seeds: Array.from({ length: 8 }, (_, i) => String(501 + i)), reference: "Local", policies: policies(design.arms) };
    const runs = await automationRuns(record);
    const { results } = automationReport(runs, record.reference);
    const { delta, ci95 } = results.Evidence.paired.value;
    record.finding = `Evidence minus Local: ${delta} net clean deliveries per enterprise (paired 95% interval ${ci95.join(" to ")}).`;
    saveExperiment(pack(record, runs));
    console.log(record.finding);
  } else assert.fail("Expected screen | full SEED [ARM] | compare FILE... | record YYYY-MM-DD-slug");
}
