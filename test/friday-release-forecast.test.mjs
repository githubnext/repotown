import assert from "node:assert/strict";
import test from "node:test";
import { forecast } from "../public/forecast/engine.js";
import { studyEvaluator } from "../public/forecast/study.js";
import { run } from "../scripts/study.mjs";
import examples from "../public/forecast/examples.json" with { type: "json" };

const spec = examples.friday;

test("Friday forecasts pair policy contrasts on the same worker seed and trajectory", async () => {
  const design = { ...spec, horizons: [24], sampling: { ...spec.sampling, blocks: 2, maxTrials: 12 } };
  const report = await forecast(design, await studyEvaluator(design, run), { source: "test", jobs: 2 });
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
});

test("Friday forecast contrasts use paired measured outcomes", async () => {
  const design = { ...spec, horizons: [672], sampling: { ...spec.sampling, blocks: 2, maxTrials: 4 },
    controls: { policy: { value: "continuous", values: ["continuous", "oncall"] } },
    sensitivities: [{ kind: "contrast", x: "policy", to: "oncall", outcome: "exposure" }] };
  const report = await forecast(design, await studyEvaluator(design, run), { source: "test", jobs: 2 });
  assert.ok("greeks" in report);
  const differences = report.blocks.map(block => {
    const [base, intervention] = block.rows[0].arms;
    return intervention.path.exposure.at(-1) - base.path.exposure.at(-1);
  });
  assert.ok(report.blocks.some(block => block.rows[0].arms[0].path.exposure.at(-1) > 0));
  assert.equal(report.greeks[0].estimate, differences.reduce((sum, value) => sum + value, 0) / differences.length);
});
