import assert from "node:assert/strict";
import test from "node:test";
import { forecastFriday } from "../scripts/friday-release-forecast.mjs";
import { run } from "../scripts/study.mjs";
import spec from "../public/cracktro/studies/friday-release-forecast.json" with { type: "json" };

test("Friday forecasts pair policy contrasts on the same worker seed and trajectory", async () => {
  const design = { ...spec, horizons: [24], sampling: { ...spec.sampling, blocks: 2, maxTrials: 12 } };
  const report = await forecastFriday(design, { source: "test", jobs: 2 });
  assert.ok("greeks" in report);
  assert.equal(report.blocks.length, 2);
  assert.equal(report.trials, 12);
  assert.equal(report.greeks.length, design.sensitivities.length);
  const row = report.blocks[0].rows[0];
  assert.deepEqual(row.arms.map(arm => arm.config.policy),
    ["continuous", "oncall", "overlap", "monitoring", "autonomous", "protected"]);
  const model = new URL("../public/cracktro/studies/friday-release.js", import.meta.url).href;
  for (const arm of [row.arms[0], row.arms[1]]) {
    const trial = await run({ model, arm: arm.config.policy, seed: row.seeds.exogenous, config: arm.config,
      steps: 24, trajectory: true });
    assert.deepEqual(arm.path.exposure, trial.states.map(state => state.customerMinutes));
    assert.deepEqual(arm.path.labor, trial.states.map(state => state.humanHours));
  }
  await assert.rejects(forecastFriday({ ...design, controls: { policy: { value: "invalid", values: ["invalid"] } },
    sensitivities: [] }, { source: "test" }), /Invalid Friday forecast policy/);
});
