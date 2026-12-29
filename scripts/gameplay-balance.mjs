import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { isMain } from "../src/is-main.mjs";
import { runTrials } from "./study.mjs";
import { assertMeasurement } from "./measurement.mjs";
import { bootstrap, describe, ratio } from "./policy/statistics.mjs";
import recipe from "../public/cracktro/studies/gameplay-balance.json" with { type: "json" };
import catalog from "../src/engine/levels.contributes.json" with { type: "json" };

const { metric, challenge } = catalog.contributes.find(entry => entry.id === "orchestrator").level;
const target = name => challenge.constraints.find(goal => goal.name === name).target;
const manual = target("manualHandoff"), verified = target("verifiedTeam");

export function grade(state) {
  const { arrived, completed, interventions, runs, runFailures, failures, recovered, responsibilities } = state;
  return {
    delivery: ratio(completed, arrived),
    mergedWithoutIntake: state.merged - completed,
    operationsPerDelivery: ratio(interventions, completed),
    progression: responsibilities / challenge.config.responsibilities.length,
    automationReliability: runs ? 1 - runFailures / runs : null,
    recoverability: ratio(recovered, failures),
    technicalRecovery: ratio(state.verifiedRepairs, failures),
  };
}

// A fast policy which does nothing must not win the attention comparison.
export function balanceWarnings(baseline, candidate) {
  const warnings = [];
  if (!candidate.completed && baseline.completed) warnings.push("no delivery");
  if (candidate.runs && !candidate.spent) warnings.push("unpriced automation");
  if (candidate.completed && baseline.completed && candidate.interventions * baseline.completed >=
      baseline.interventions * candidate.completed) warnings.push("no player leverage");
  if (candidate.completed < baseline.completed) warnings.push("delivery regression");
  if (candidate.failures && !candidate.recovered) warnings.push("no observed recovery");
  return warnings;
}

const counts = ["merged", "manual", "responsibilities", "verified", "autonomous", "handsOff", "runs", "runFailures", "triaged", "reviewSeconds"];
const endpoints = [...counts, "completed", "mergedWithoutIntake", "remaining", "interventions", "qualified", "recovered", "failures", "arrived",
  "unresolved", "verifiedRepairs", "incompleteIntake", "spent", "operationsPerDelivery", "delivery", "progression",
  "automationReliability", "recoverability", "technicalRecovery"];

export function analyze(rows, design = recipe) {
  const seen = new Map();
  for (const { arm, seed, config, position, state } of rows) {
    const key = `${arm}:${seed}`;
    assert(!seen.has(key), `Duplicate trial ${key}`);
    assert.equal(position.step, design.steps, `Wrong cutoff ${key}`);
    assert.deepEqual(config, design.arms[arm], `Wrong configuration ${key}`);
    assertMeasurement(state, key);
    for (const k of counts) assert(Number.isSafeInteger(state[k]) && state[k] >= 0, `Invalid ${k} at ${key}`);
    assert(Number.isFinite(state.spent) && state.spent >= 0, `Invalid spending at ${key}`);
    assert(state.runFailures <= state.runs && state.recovered <= state.failures && state.verified <= state.merged &&
      state.handsOff <= state.autonomous && state.autonomous <= Math.min(state.verified, state.qualified, state.triaged),
    `Inconsistent outcomes ${key}`);
    assert.equal(state.arrived, state.completed + state.remaining, `Unaccounted work ${key}`);
    assert(state.workload && state.completed <= state.merged && state.merged <= state.arrived, `Invalid delivery ${key}`);
    seen.set(key, { ...state, ...grade(state) });
  }
  const panel = Object.fromEntries(Object.keys(design.arms).map(arm => [arm, design.seeds.map(seed => {
    const key = `${arm}:${seed}`, row = seen.get(key);
    assert(seen.delete(key), `Missing trial ${key}`);
    return row;
  })]));
  assert.equal(seen.size, 0, "Unexpected trials");
  return Object.fromEntries(Object.entries(panel).map(([arm, runs]) => {
    const warnings = {};
    let wins = 0;
    runs.forEach((r, i) => {
      const base = panel.Manual[i];
      assert.equal(r.workload, base.workload, `Unmatched demand at seed ${design.seeds[i]}`);
      assert.equal(r.arrived, base.arrived);
      if (r.manual >= manual && r.handsOff >= metric.target && r.verified >= verified) wins++;
      if (arm !== "Manual") for (const warning of balanceWarnings(base, r))
        (warnings[warning] ??= []).push(design.seeds[i]);
    });
    const metrics = Object.fromEntries(endpoints.map(metric => {
      const values = runs.map(r => r[metric]);
      const paired = values.flatMap((v, i) => {
        const ref = panel.Manual[i][metric];
        return v == null || ref == null ? [] : [v - ref];
      });
      return [metric, { distribution: describe(values), difference: describe(paired),
        ci95: bootstrap(paired, "gameplay-pairs-v1", 2000) }];
    }));
    return [arm, { wins, trials: runs.length, noDelivery: runs.filter(r => !r.completed).length, warnings, metrics }];
  }));
}

if (isMain(import.meta.url)) {
  const { positionals, values } = parseArgs({ allowPositionals: true, options: {
    delay: { type: "string" }, run: { type: "boolean" }, jobs: { type: "string" },
  } });
  if (positionals.length !== (values.run ? 0 : 1) || (!values.run && values.jobs !== undefined))
    throw new Error("Usage: node scripts/gameplay-balance.mjs [--delay ticks] (--run [--jobs N] | balance.jsonl)");
  const design = structuredClone(recipe);
  if (values.delay !== undefined) {
    const delay = Number(values.delay);
    if (!Number.isInteger(delay) || delay < 1 || delay > 600) throw new Error("Expected a delay of 1–600 ticks");
    for (const arm of Object.values(design.arms)) arm.delay = delay;
  }
  if (values.run) {
    const url = new URL("../public/cracktro/studies/gameplay-balance.json", import.meta.url);
    for (const row of await runTrials(design, url, Number(values.jobs ?? 4))) console.log(JSON.stringify(row));
  } else {
    const lines = (await readFile(positionals[0], "utf8")).trim().split("\n");
    console.log(JSON.stringify(analyze(lines.map(line => JSON.parse(line)), design), null, 2));
  }
}
