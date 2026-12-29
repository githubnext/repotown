import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mean, bootstrap } from "../src/engine/experiment-statistics.js";
import { runTrials } from "./study.mjs";

// Change only the specified resources of a registered arm, on its original seeds.
const designs = {
  "security-governor": {
    base: "Hybrid", metrics: ["violations", "debt", "delivered", "spent"],
    variants: { Fast: { provision: 1 }, Slow: { provision: 14 } },
  },
  "agent-arms-race": {
    base: "Independent", metrics: ["stock", "verified", "delivered", "spent"],
    variants: { Analyst: { investigators: 2 }, Reviewer: { reviewers: 4 } },
  },
  "security-marketplace": {
    base: "Shared", metrics: ["customerDays", "verified", "backlog", "cost"],
    variants: { Desk: { engineers: 1 }, Local: { agents: 1 }, Upstream: { maintainers: 1 } },
  },
  "shared-build": {
    base: "Witness", metrics: ["customerMinutes", "unresolved", "queueMinutes", "infrastructureDollars"],
    variants: { Two: { capacity: 4, verifiers: 2 }, Three: { capacity: 3, verifiers: 3 } },
  },
  "phishing-epidemic": {
    base: "More responders", metrics: ["customerMinutes", "contained", "pending", "falseHolds"],
    variants: {
      Local: { schedule: "workweek", handoffMinutes: 30 },
      Staggered: { schedule: "follow-the-sun", handoffMinutes: 30 },
      Pinned: { schedule: "follow-the-sun" },
    },
  },
  "trusted-maintainer": {
    base: "Evidence gate", metrics: ["customerMinutes", "cleanMerged", "cleanRetained", "cleanBacklog"],
    variants: { Split: { staff: 2, capacity: 90 }, Added: { staff: 2 } },
  },
};

const id = process.argv[2];
assert(Object.hasOwn(designs, id), "Expected a defensive study name");
const { base, metrics, variants } = designs[id];
const url = new URL(`../public/cracktro/studies/${id}.json`, import.meta.url);
const recipe = JSON.parse(readFileSync(url, "utf8"));
const rows = readFileSync(0, "utf8").trim().split("\n").map(line => JSON.parse(line));
const arms = Object.fromEntries(Object.entries(variants).map(([name, patch]) =>
  [name, { ...recipe.arms[base], ...patch }]));

function panel(configs, observations) {
  const keyed = new Map(observations.map(row => [`${row.arm}:${row.seed}`, row]));
  assert.equal(keyed.size, observations.length);
  assert.equal(keyed.size, Object.keys(configs).length * recipe.seeds.length);
  return Object.fromEntries(Object.entries(configs).map(([arm, config]) => {
    const states = recipe.seeds.map(seed => {
      const row = keyed.get(`${arm}:${seed}`);
      assert(row && row.position.step === recipe.steps, `Missing or incomplete ${arm}:${seed}`);
      assert.deepEqual(row.config, config);
      assert(metrics.every(key => Number.isFinite(row.state[key])));
      return row.state;
    });
    return [arm, Object.fromEntries(metrics.map(key => [key, states.map(state => state[key])]))];
  }));
}

const original = panel(recipe.arms, rows);
const extension = panel(arms, await runTrials({ ...recipe, arms }, url, 1));
const means = group => Object.fromEntries(Object.entries(group).map(([name, series]) =>
  [name, metrics.map(key => mean(series[key]))]));
const primary = metrics[0];
const effects = Object.fromEntries(Object.entries(extension).map(([name, series]) => {
  const differences = series[primary].map((value, i) => value - original[base][primary][i]);
  return [name, { differences, delta: mean(differences), ci95: bootstrap(differences, 7129, 2000) }];
}));
console.log(JSON.stringify({ id, seeds: recipe.seeds, metrics, original: means(original),
  base, extension: means(extension), primary, effects }, null, 2).replace(/\[\n(?: +[-\d.e]+,?\n)+ +\]/g,
  series => series.replace(/\s/g, "")));
