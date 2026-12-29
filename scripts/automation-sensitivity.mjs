import assert from "node:assert/strict";
import { resolveStudy } from "../public/studies.js";
import { mean } from "../src/engine/experiment-statistics.js";
import { runTrials } from "./study.mjs";

// Change one setting within each recipe arm; never pool units across studies.
const panels = {
  "actions-capacity": {
    change: { burst: 2 }, metrics: ["success", "backlog", "p95", "violations", "cost"],
  },
  "runner-provisioning": {
    baseline: { scenario: "shift" }, seeds: [151, 152, 153, 154, 155, 156],
    change: { warm: 1 }, arms: ["reactive", "predictive", "hybrid"],
    metrics: ["eligibleWait", "violations", "backlog", "value", "cost"],
  },
  "green-storm": {
    change: { runnerSlots: 1 }, metrics: ["first", "green", "attempts", "runnerWait", "investigation", "reviews"],
  },
  "cost-of-automation": {
    seeds: [501, 502, 503, 504, 505, 506, 507, 508], arms: ["Local", "Evidence"],
    change: { runners: 1 }, metrics: ["value", "credits", "ciWait", "reviewHours", "escaped"],
  },
  "automation-economics": {
    change: { capacity: 1 }, metrics: ["product", "maintenance", "debt", "savings", "net"],
  },
};

const id = process.argv[2];
assert(Object.hasOwn(panels, id), `Expected one of ${Object.keys(panels).join(", ")}`);
const { design, url } = await resolveStudy(id);
const { baseline, change, seeds = design.seeds, arms = Object.keys(design.arms), metrics } = panels[id];
for (const arm of arms) {
  assert(Object.hasOwn(design.arms, arm));
  const reference = { ...design.arms[arm], ...baseline };
  const configs = { reference, changed: { ...reference, ...change } };
  const rows = await runTrials({ ...design, seeds, arms: configs }, url, 1);
  const pairs = seeds.map((seed, i) => {
    const a = rows[i], b = rows[i + seeds.length];
    for (const row of [a, b]) {
      assert.equal(row.seed, seed);
      assert.equal(row.position.step, design.steps);
      for (const key of metrics) assert(Number.isFinite(row.state[key]), key);
    }
    if (id === "cost-of-automation")
      assert.equal(a.state.demand - a.state.incidents, b.state.demand - b.state.incidents);
    return Object.fromEntries(metrics.map(key => [key, [a.state[key], b.state[key]]]));
  });
  const means = Object.fromEntries(metrics.map(key => [key,
    [0, 1].map(i => mean(pairs.map(pair => pair[key][i])))]));
  console.log(JSON.stringify({ id, arm, configs, seeds, means, pairs }));
}
