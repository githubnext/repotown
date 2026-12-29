import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { runTrials } from "./study.mjs";
import { bootstrap, describe, variance } from "./policy/statistics.mjs";
import design from "../public/cracktro/studies/ai-trust-design.json" with { type: "json" };

const recipe = new URL("../public/cracktro/studies/ai-trust.json", import.meta.url);
const policies = Object.keys(design.arms);
const bootSeed = "ai-trust-pairs-v1", draws = 2000;
const series = (n, start) => Array.from({ length: n }, (_, i) => start + i);
const map = (keys, fn) => Object.fromEntries(keys.map(k => [k, fn(k)]));

export function matched(rows, seeds, arms) {
  const byKey = new Map();
  for (const { arm, seed, position, state, config } of rows) {
    const key = `${arm}:${seed}`;
    assert.equal(position.step, design.steps);
    assert.deepEqual(config, { policy: arm });
    assert(!byKey.has(key), `Duplicate trial ${key}`);
    byKey.set(key, JSON.parse(state.metrics));
  }
  const result = map(arms, arm => seeds.map(seed => {
    const key = `${arm}:${seed}`, metrics = byKey.get(key);
    assert(byKey.delete(key), `Missing trial ${key}`);
    return { seed: String(seed), metrics };
  }));
  assert.equal(byKey.size, 0, "Unexpected AI observations");
  return result;
}

async function panel(seeds, arms, jobs) {
  const rows = await runTrials({ model: "./ai-trust.js", steps: design.steps,
    seeds, arms: map(arms, policy => ({ policy })) }, recipe, jobs);
  return matched(rows, seeds, arms);
}

function differences(runs, base, arm, key) {
  return runs[arm].flatMap(({ seed, metrics }, i) => {
    const control = runs[base][i];
    assert.equal(seed, control.seed);
    assert(key in metrics && key in control.metrics, `Unknown endpoint ${key}`);
    return metrics[key] == null || control.metrics[key] == null ? [] : [metrics[key] - control.metrics[key]];
  });
}

export function estimate(runs) {
  return design.experiments.flatMap(({ id, arms: [base, ...others], metrics }) => others.map(arm => ({
    id, arm, base, endpoints: map(metrics, key => {
      const delta = differences(runs, base, arm, key);
      const { mean, sd, q1, median, q3, count } = describe(delta);
      return { count, missing: runs[arm].length - count, mean, sd, q1, median, q3,
        ci95: bootstrap(delta, bootSeed, draws) };
    }),
  })));
}

export async function replayAI(record, expected, jobs = 2) {
  const runs = await panel(record.seeds.map(Number), Object.keys(record.policies), jobs);
  assert.deepEqual(runs, expected);
}

if (import.meta.main) {
  const { pack, saveExperiment, unpack } = await import("../src/studies/legacy-archive.mjs");
  const { values } = parseArgs({ options: { jobs: { type: "string", default: "2" }, pilot: { type: "boolean" },
    record: { type: "string" }, read: { type: "string" } } });
  const jobs = Number(values.jobs);
  if (values.read) {
    const record = JSON.parse(readFileSync(values.read, "utf8"));
    console.log(JSON.stringify({ pilot: record.pilot, estimates: estimate(unpack(record)) }));
  } else {
    const pilotRuns = await panel(series(4, 701), ["low", "both"], jobs);
    const deltas = differences(pilotRuns, "low", "both", "delegationRate");
    assert.equal(deltas.length, 4);
    const n = Math.min(32, Math.max(12, Math.ceil(1.96 ** 2 * variance(deltas) / .1 ** 2)));
    const pilot = { deltas, n };
    if (values.pilot) console.log(JSON.stringify(pilot));
    else {
      const seeds = series(n, 1101);
      const git = (...args) => execFileSync("git", args, { cwd: import.meta.dirname, encoding: "utf8" }).trim();
      const revision = () => {
        assert(!git("status", "--porcelain", "--", ".", "../src/engine", "../public/cracktro/studies"), "Commit study code first");
        return git("rev-parse", "HEAD");
      };
      const commit = values.record && revision();
      const runs = await panel(seeds, policies, jobs);
      if (values.record) {
        assert.equal(revision(), commit);
        const metadata = { id: values.record, commit, node: process.version, pilot, bootSeed, draws,
          question: "How do control, evidence and verification costs affect voluntary AI use and delivery?",
          finding: "Exploratory matched towns; see spec/empirical/ai-trust-results.md for contrasts and limitations.",
          policies: map(policies, policy => ({ experiment: "aiTrust", policy })), reference: "guarded", seeds: seeds.map(String) };
        saveExperiment(pack(metadata, runs));
      }
      console.log(JSON.stringify({ pilot, estimates: estimate(runs) }));
    }
  }
}
