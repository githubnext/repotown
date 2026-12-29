import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isMain } from "../src/is-main.mjs";
import { measurementVersion } from "../public/organization.js";
import { catalog } from "../public/studies.js";
import recipe from "../public/cracktro/studies/player-mastery.json" with { type: "json" };
import { describe } from "./policy/statistics.mjs";

const scores = ["earlyEstimate", "estimate"];
const metrics = [...scores, ...catalog.get("player-mastery").metrics, "qualified", "incompleteIntake"];

export function analyzeMastery(rows, design = recipe) {
  const panel = new Map(), tapes = new Map();
  for (const { arm, seed, config, position, state } of rows) {
    const key = `${arm}:${seed}`;
    assert(design.seeds.includes(seed) && Object.hasOwn(design.arms, arm), `Unexpected trial ${key}`);
    assert(!panel.has(key), `Duplicate trial ${key}`);
    assert.deepEqual(config, design.arms[arm], `Wrong treatment ${key}`);
    assert.equal(position.step, design.steps, `Wrong cutoff ${key}`);
    assert.equal(state.measurementVersion, measurementVersion, `Wrong measurement version ${key}`);
    assert(state.workload && (!tapes.has(seed) || tapes.get(seed) === state.workload), `Unmatched demand ${key}`);
    tapes.set(seed, state.workload);
    assert(state.completed + state.remaining === JSON.parse(state.workload).length &&
      state.qualified <= state.completed && state.incompleteIntake <= state.remaining, `Invalid delivery ${key}`);
    for (const metric of metrics) {
      const value = state[metric];
      assert(Number.isFinite(value) && (scores.includes(metric) ? Number.isInteger(value) && value >= -1 && value <= 100 :
        metric === "difficultyDelta" || value >= 0), `Invalid ${metric} ${key}`);
    }
    panel.set(key, state);
  }
  function summarize(arm, reference) {
    return Object.fromEntries(metrics.map(metric => {
      const values = design.seeds.map(seed => {
        const sample = name => {
          const state = panel.get(`${name}:${seed}`);
          assert(state, `Missing trial ${name}:${seed}`);
          return state[metric];
        };
        const a = sample(arm), b = reference ? sample(reference) : 0;
        return scores.includes(metric) && (a === -1 || b === -1) ? null : a - b;
      });
      const { count, missing, mean, min, max } = describe(values);
      return [metric, { count, missing, mean, min, max }];
    }));
  }
  const arms = Object.fromEntries(Object.keys(design.arms).map(arm => [arm, summarize(arm)]));
  const contrasts = [
    ["Experienced player", "Improving learner"],
    ["Experienced player", "Hint-dependent player"],
    ["Expert orchestrator", "Automation-dependent player"],
  ].filter(([a, b]) => arms[a] && arms[b]);
  return { arms, contrasts: Object.fromEntries(contrasts.map(([a, b]) => [`${a} - ${b}`, summarize(a, b)])) };
}

if (isMain(import.meta.url)) {
  if (process.argv.length !== 3) throw new Error("Usage: node scripts/player-mastery.mjs mastery.jsonl");
  const lines = (await readFile(process.argv[2], "utf8")).trim().split("\n");
  console.log(JSON.stringify(analyzeMastery(lines.map(line => JSON.parse(line))), null, 2));
}
