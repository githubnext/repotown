import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorld } from "../src/engine/world.js";
import { emptyCity } from "../src/engine/picker.js";
import { STARTERS } from "../src/engine/playbooks/manifest.js";
import { executionObserver } from "../src/engine/otel-executions.js";
import { otlp } from "../src/engine/otel.js";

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
  assert.doesNotMatch(JSON.stringify(ci), /gen_ai\./);
  assert.deepEqual(agent.spans[0].links, [{ traceId: root.traceId, spanId: root.spanId, reason: "workflow_run" }]);
  const [invocation, output] = agent.spans.slice(2);
  assert.equal(invocation.attributes["gen_ai.provider.name"], "github");
  assert.equal(invocation.attributes["gen_ai.request.model"], undefined);
  assert.equal(output.parentSpanId, invocation.spanId);
  assert.deepEqual(agent.spans.filter(s => s.kind === "PRODUCER").map(s => s.attributes["gen_ai.tool.name"]), ["create-issue"]);
  assert.ok(!JSON.stringify(agent).includes("Private content"));
});

test("agent OTLP spans and logs describe the dispatched configuration, not a later edit or an invented response", () => {
  const world = createWorld({ ...emptyCity("sample/workflows"), deployments: [{ id: "site" }], agents: [
    { id: "writer", engine: "copilot", name: "Private label",
      workflow: { engine: "claude", model: "router/robust", prompt: "Private prompt", outputs: ["create-issue"] } },
    { id: "limited", engine: "codex", workflow: { model: "gpt-5", maxAic: .01, outputs: ["create-issue"] } },
  ] }, { seed: 13, production: { baseline: 0, delay: 0, observability: { head: 1, errorsOnly: false, capacity: 10000, queue: 20000 } } });
  world.dispatch("writer");
  world.dispatch("limited");
  world.setWorkflow("writer", { engine: "pi", model: "later" });
  for (let i = 0; i < 100; i++) world.step();
  const o = world.production.otel;
  const spans = otlp(o, "traces").resourceSpans.flatMap(r => r.scopeSpans[0].spans);
  const logs = otlp(o, "logs").resourceLogs.flatMap(r => r.scopeLogs[0].logRecords);
  const attrs = row => Object.fromEntries(row.attributes.map(a => [a.key, a.value]));
  for (const [id, model, provider, failed] of [["writer", "router/robust", "anthropic", false], ["limited", "gpt-5", "openai", true]]) {
    const span = spans.find(s => s.name === `invoke_agent ${id}`);
    const log = logs.find(l => l.spanId === span.spanId && l.traceId === span.traceId);
    assert.equal(span.status.code, failed ? 2 : 0);
    assert.equal(log.severityText, failed ? "ERROR" : "INFO");
    for (const row of [span, log]) {
      const a = attrs(row);
      assert.deepEqual(a["gen_ai.operation.name"], { stringValue: "invoke_agent" });
      assert.deepEqual(a["gen_ai.agent.invocation.root"], { boolValue: true });
      assert.equal(a["gen_ai.agent.id"].stringValue, id);
      assert.equal(a["gen_ai.agent.name"].stringValue, id);
      assert.equal(a["gen_ai.provider.name"].stringValue, provider);
      assert.equal(a["gen_ai.request.model"].stringValue, model);
      assert.equal(a["error.type"]?.stringValue, failed ? "max_ai_credits" : undefined);
    }
    assert.equal(spans.filter(s => s.parentSpanId === span.spanId).length, failed ? 0 : 1);
  }
  assert.doesNotMatch(JSON.stringify([spans, logs]), /Private|later|gen_ai\.(usage|response|input|output|tool\.call)\./);
});

test("agent logs are independent of trace sampling and respect service switches", () => {
  const world = createWorld({ ...emptyCity("sample/workflows"), deployments: [{ id: "site" }],
    agents: ["visible", "hidden"].map(id => ({ id, engine: "pi", workflow: { model: "router", outputs: [] } })) },
  { seed: 13, production: { delay: 0, observability: { head: 0, tail: 0, errorsOnly: false,
    capacity: 10000, queue: 20000, services: { hidden: { logs: false } } } } });
  world.dispatch("visible");
  world.dispatch("hidden");
  for (let i = 0; i < 100; i++) world.step();
  const { spans, logs } = world.production.otel;
  assert.equal(spans.length, 0);
  const agents = logs.filter(l => l.scope === "repotown.agents");
  assert.deepEqual(agents.map(l => l.service), ["visible"]);
  assert.equal(agents[0].attributes["gen_ai.request.model"], "router");
  assert.equal(agents[0].attributes["gh-aw.engine"], "pi");
  assert.equal(agents[0].attributes["gen_ai.provider.name"], undefined);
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
