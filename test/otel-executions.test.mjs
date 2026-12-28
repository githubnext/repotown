import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorld } from "../src/engine/world.js";
import { emptyCity } from "../src/engine/picker.js";
import { STARTERS } from "../src/engine/playbooks/manifest.js";
import { executionObserver } from "../src/engine/otel-executions.js";

test("installing the Center does not backfill completed runs from the town journal", () => {
  const world = createWorld({ ...emptyCity("sample/workflows"), deployments: [{ id: "site" }],
    runs: [{ id: "ci", status: "success", workflow: { on: ["workflow_dispatch"], jobs: ["build"] } }] },
  { production: { baseline: 0 }, seed: 10 });
  world.dispatchRun("ci");
  for (let i = 0; i < 180; i++) world.step();
  assert.equal(world.workflowRuns.length, 1);
  assert.ok(world.observe({ action: "install" }));
  world.dispatchRun("ci");
  for (let i = 0; i < 180; i++) world.step();
  assert.equal(world.workflowRuns.length, 2);
  const observed = world.production.otel.metrics.filter(row => row.cohort === "workflow");
  assert.equal(observed.reduce((sum, row) => sum + row.requests, 0), 1);
});

test("dispatched jobs fan out, skip failed dependencies and link the downstream agent", () => {
  const world = createWorld({
    runs: [{ id: "ci", status: "success", workflow: { jobs: ["build", { id: "test", needs: ["build"] }, "lint"] } }],
    agents: [{ id: "agent", name: "Private content", engine: "copilot",
      workflow: { on: "workflow_run", outputs: ["create-issue", "add-labels"] } }],
  }, { seed: 13 });
  const observe = executionObserver(13);
  assert.ok(world.dispatchRun("ci"));
  assert.deepEqual(observe(world.workflowRuns, 0), []);
  while (world.time < 10) world.step();
  const [ci, agent] = observe(world.workflowRuns, 12);
  assert.deepEqual(observe(world.workflowRuns, 13), []);
  const [root, queue, build, lint] = ci.spans;
  assert.equal(ci.spans.length, 4);
  assert.equal(build.startMs, lint.startMs);
  assert.equal(build.startMs, queue.durationMs);
  assert.ok(build.error && !lint.error);
  assert.equal(ci.logs[0].spanId, build.spanId);
  assert.deepEqual(agent.spans[0].links, [{ traceId: root.traceId, spanId: root.spanId, reason: "workflow_run" }]);
  assert.deepEqual(agent.spans.filter(s => s.kind === "PRODUCER").map(s => s.attributes["repotown.output"]), ["create-issue"]);
  assert.ok(!JSON.stringify(agent).includes("Private content"));
});

test("only a real investigator-authorized retry links the failed PR suite", () => {
  const world = createWorld({ ...emptyCity("sample/playbooks"), runs: [{ id: "ci", status: "success" }],
    pulls: [{ id: "p", author: "copilot", health: 100, work: { regions: ["x"] } }] },
  { seed: 1, step: 1 / 72, simulation: { meetings: [], setupMinutes: 0, manualMinutes: 0, focusMinutes: 1, flakePercent: 50 } });
  const [triage, review] = structuredClone(STARTERS);
  triage.contributes.at(-1).rule.model = { version: 1, preferenceOffset: [[-1, 50], [1, 50]],
    startDelayMinutes: [[0, 50], [1, 50]], workMinutes: [[1, 50], [2, 50]], outcome: [["rerun", 99], ["blocked", 1]] };
  world.playbooks.enable(review, ["mona"]);
  const observe = executionObserver(1);
  for (let i = 0; i < 30; i++) world.step();
  const [first] = observe(world.workflowRuns, .5);
  assert.equal(first.spans[0].error, true);
  world.playbooks.enable(triage, ["ducky"]);
  for (let i = 0; i < 240; i++) world.step();
  const [retry] = observe(world.workflowRuns, 4.5);
  assert.equal(retry.spans[0].pull, "p");
  assert.equal(retry.spans[0].error, false);
  assert.deepEqual(retry.spans[0].links, [{ traceId: first.spans[0].traceId, spanId: first.spans[0].spanId, reason: "retry" }]);
});
