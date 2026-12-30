import assert from "node:assert/strict";
import test from "node:test";
import { run } from "../scripts/study.mjs";
import { actionsWorkload } from "../public/cracktro/studies/actions-workload.js";

// Both paths execute the Actions Capacity workload, not an approximation of it.
// The direct host advances its clock in seconds; the study uses 1800-second steps.
// Scope: the complete public workload state at each half-hour and the final
// study position. This does not compare private scheduler events or a browser.
test("direct Actions workload and Node Studies worker agree at matched cutoffs", async () => {
  const model = new URL("../public/cracktro/studies/actions-capacity.js", import.meta.url).href;
  const steps = 4;
  const dt = 1800;
  const outcomes = [];
  for (const capacity of [2, 4]) {
    const config = { capacity, repos: 4, demand: 16, amplification: 2, fidelity: "job", policy: "fifo" };
    for (const seed of [41, 42]) {
      const trial = { model, arm: `${capacity} runners`, seed, config, steps, batchSteps: 3 };
      const direct = actionsWorkload(config, seed);
      const states = [];
      for (let step = 1; step <= steps; step++) {
        direct.advance(step * dt);
        states.push(direct.observe());
      }

      const trajectory = await run({ ...trial, trajectory: true });
      const batched = await run(trial);
      const label = `${trial.arm}, seed ${seed}`;
      assert.equal(trajectory.arm, trial.arm, label);
      assert.equal(trajectory.seed, seed, label);
      assert.deepEqual(trajectory.config, config, label);
      assert.deepEqual(trajectory.position, { step: steps, time: steps * dt }, label);
      assert.deepEqual(trajectory.states, states, label);
      assert.deepEqual(trajectory.state, states.at(-1), label);
      assert.deepEqual(batched, {
        arm: trial.arm, seed, config, position: { step: steps, time: steps * dt }, state: states.at(-1),
      }, label);
      assert.ok(states.at(-1).success > 0, label);
      assert.ok(states.at(-1).cost > 0, label);
      outcomes.push(states.at(-1));
    }
  }
  assert.notDeepEqual(outcomes[0], outcomes[1], "seed changes the workload");
  assert.notDeepEqual(outcomes[0], outcomes[2], "capacity changes the outcome");
});
