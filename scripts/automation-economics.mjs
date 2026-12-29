import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import recipe from "../public/cracktro/studies/automation-economics.json" with { type: "json" };
import { automationEconomics } from "../src/engine/automation-economics.js";
import { bootstrap, frontier, mean } from "../src/engine/experiment-statistics.js";

const { seeds, steps } = recipe;
const arms = { ...recipe.arms, HumanRepairs: { policy: "managed", delegation: 0 },
  Keep: { policy: "hybrid", retirement: 0 } };
const blocks = {
  baseline: {}, rare: { frequency: 10 },
  turbulent: { evolution: 32, churn: 48, complexity: 4, capacity: 1 },
  expensive: { supervision: 5, capability: 60, price: 18 },
};
const metrics = ["cost", "gross", "net", "savings", "maintenance", "value", "product", "debt",
  "implementation", "supervision", "concentration", "sustainability", "retired", "exposure", "displaced"];
const results = {};
for (const [name, environment] of Object.entries(blocks)) {
  const rows = [], calendars = new Map();
  for (const [arm, config] of Object.entries(arms)) for (const seed of seeds) {
    const model = automationEconomics(seed, { ...config, ...environment });
    const path = Array.from({ length: steps }, () => model.advance());
    const { calendar } = model.snapshot();
    if (calendars.has(seed)) assert.deepEqual(calendar, calendars.get(seed));
    else calendars.set(seed, calendar);
    rows.push({ seed, arm, path, ...path.at(-1) });
  }
  function sample(arm) {
    return seeds.map(seed => {
      const matches = rows.filter(r => r.seed === seed && r.arm === arm && r.week === steps);
      assert.equal(matches.length, 1);
      return matches[0];
    });
  }
  function effect(arm, reference, key) {
    const base = sample(reference);
    const differences = sample(arm).map((r, i) => r[key] - base[i][key]);
    return { arm, reference, key, mean: mean(differences), interval: bootstrap(differences, 921) };
  }
  const summaries = Object.keys(recipe.arms).map(arm => {
    const trials = sample(arm);
    return { arm, ...Object.fromEntries(metrics.map(key => [key, mean(trials.map(r => r[key]))])),
      recovered: trials.filter(r => r.breakEven > 0).length,
      curves: ["cost", "savings", "value"].map(key => trials[0].path.map((_, i) => mean(trials.map(r => r.path[i][key])))) };
  });
  results[name] = { environment, summaries, frontier: frontier(summaries, r => [r.cost, -r.value, r.debt]).map(r => r.arm),
    contrasts: [effect("Local", "Manual", "savings"), effect("Local", "Manual", "product"),
      effect("Agentic", "Local", "implementation"), effect("Agentic", "Local", "maintenance"),
      effect("Shared", "Local", "maintenance"), effect("Shared", "Local", "concentration"),
      effect("Managed", "HumanRepairs", "sustainability"), effect("Managed", "HumanRepairs", "supervision"),
      effect("Hybrid", "Keep", "savings"), effect("Hybrid", "Keep", "value")] };
  console.log(name, results[name].frontier, results[name].contrasts.map(r => r.mean.toFixed(2)));
}
await writeFile(new URL("../spec/empirical/automation-economics-results.json", import.meta.url),
  JSON.stringify({ seeds, steps, curves: ["cost", "savings", "value"], results },
    (_, v) => typeof v === "number" ? Math.round(v * 10000) / 10000 : v) + "\n");
