import assert from "node:assert/strict";
import { test } from "node:test";
import { createActionRuntime } from "../src/engine/action-runtime.js";
import { actionConfig, stepDemand } from "../src/engine/action-resources.js";
import { demandModel, provisionConfig } from "../src/engine/action-provisioning.js";

const event = { type: "push", repository: "org/a", organization: "org" };

test("execution and provisioning use the same service-model precedence", () => {
  const config = actionConfig({ stepSeconds: 11, provisioning: { policy: "static" }, service: {
    workflows: { ci: { build: 2 } }, jobs: { build: 3 }, steps: { test: 5 },
  } });
  provisionConfig(config);
  const pool = config.pools[0];
  const estimate = demandModel(config, () => ["ubuntu-latest"]);
  const cases = [
    { workflow: "ci", id: "build", seconds: 1, expected: 1 },
    { workflow: "ci", id: "build", expected: 2 },
    { workflow: "other", id: "build", expected: 3 },
    { workflow: "other", id: "other", expected: 5 },
    { workflow: "other", id: "other", step: "other", expected: 11 },
  ];
  for (const { workflow, id, step = "test", seconds, expected } of cases) {
    const options = seconds == null ? {} : { seconds };
    const run = { workflow, event };
    const job = { id, labels: ["ubuntu-latest"], steps: [step], stepOptions: [options], cursor: 0 };
    assert.equal(stepDemand(config, run, job, pool, step, options, "ticket"), expected);
    assert.equal(estimate(run, job).seconds, expected);
  }
});

test("provisioning forecasts the mean without consuming the execution sample", () => {
  const config = actionConfig({ setupSeconds: 2, stepSeconds: { samples: [2, 8] },
    provisioning: { policy: "static" }, pools: [{ id: "runner", capacity: 1, speed: 2, health: .5 }] });
  provisionConfig(config);
  const run = { workflow: "ci", event };
  const job = { id: "build", labels: ["ubuntu-latest"], steps: ["test"], cursor: 0 };
  assert.equal(demandModel(config, () => job.labels)(run, job).seconds, 7);
  assert.equal(stepDemand(config, run, job, config.pools[0], "test", {}, "ticket"), 2);
});

test("null service retains the distinct execution and forecast behavior", () => {
  const config = actionConfig({ service: null, provisioning: { policy: "static" } });
  provisionConfig(config);
  const run = { workflow: "ci", event };
  const job = { id: "build", labels: ["ubuntu-latest"], steps: ["test"], cursor: 0 };
  assert.equal(demandModel(config, () => job.labels)(run, job).seconds, 1);
  assert.throws(() => stepDemand(config, run, job, config.pools[0], "test", {}, "ticket"),
    { name: "TypeError", message: /workflows/ });
  assert.throws(() => stepDemand(config, run, job, config.pools[0], "test", { seconds: 2 }, "ticket"),
    { name: "TypeError", message: /changedFile/ });
  const runtime = createActionRuntime({ service: null });
  runtime.submit(event, "ci", { jobs: [{ id: "build", steps: ["test"] }] });
  assert.throws(() => runtime.advance(0), { name: "TypeError", message: /workflows/ });
  const fixed = createActionRuntime({ service: null });
  const attempt = fixed.submit(event, "ci", { jobs: [{ id: "build", steps: ["test"] }] }, { durations: { build: 2 } });
  fixed.advance(2);
  assert.equal(attempt.jobs[0].usage, 2);
});

test("fixed durations and sampled execution remain distinct through checkpoint restore", () => {
  const config = { seed: 2, setupSeconds: 2, stepSeconds: { samples: [2, 8] },
    pools: [{ id: "runner", capacity: 1, speed: 2, health: .5 }] };
  const spec = { jobs: [{ id: "build", steps: ["test"] }] };
  const r = createActionRuntime(config);
  const fixed = r.submit(event, "ci", spec, { durations: { build: 8 }, sampleKey: "fixed" });
  const sampled = r.submit(event, "ci", spec, { sampleKey: "sampled" });
  r.advance(2);
  const saved = JSON.parse(JSON.stringify(r.snapshot()));
  const restored = createActionRuntime({}, saved);
  for (const runtime of [r, restored]) {
    runtime.advance(20);
    runtime.check();
    assert.equal(runtime.get(fixed.id).jobs[0].usage, 4);
    assert.equal(runtime.get(sampled.id).jobs[0].usage, 10);
  }
  assert.deepEqual(JSON.parse(JSON.stringify(restored.snapshot())), JSON.parse(JSON.stringify(r.snapshot())));
});
