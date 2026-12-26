import { test } from "node:test";
import assert from "node:assert/strict";
import { createAssessmentRuntime } from "../src/engine/net/assessment-runtime.js";
import { ruleAssessmentProvider } from "../src/engine/net/assessment-providers.js";
import { copilotAssessmentProvider } from "../src/server/assessment-provider.mjs";
import { decisionCatalog } from "../src/engine/net/decision-catalog.js";
import { createAssessmentTrace, createAssessmentReplay } from "../src/engine/net/assessment-trace.js";
import { createAssessmentIntelligence } from "../src/engine/net/assessment-intelligence.js";

const issue = { kind: "issue", state: "open", label: "Fix login", body: "Show an error on failure.", labels: ["bug"],
  hiddenDefects: ["never expose"] };
const request = entityId => ({ decisionId: "issue.impact", entityId, entity: issue });
async function waitFor(predicate) {
  for (let i = 0; i < 1000; i++) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 2));
  }
  assert.fail("Timed out waiting for assessment");
}

test("deduplicates identical public evidence and isolates actor-scoped cache entries", async () => {
  /** @type {(value: {status: "answered" | "unknown" | "refused", answer: string | null}) => void} */
  let finish = () => assert.fail("Provider was not called");
  let calls = 0;
  const runtime = createAssessmentRuntime({ provider: { id: "mock", async evaluate({ evidence }) {
    calls++;
    assert.deepEqual(evidence, { title: "Fix login", body: "Show an error on failure.", labels: ["bug"] });
    assert.throws(() => evidence.labels.push("changed"), TypeError);
    return new Promise(resolve => { finish = resolve; });
  } }, timeoutMs: 1000, budget: 5, concurrency: 2, report: assert.fail });
  const one = runtime.assess(request("one")), two = runtime.assess(request("two"));
  await waitFor(() => calls === 1 && runtime.metrics().deduplicated === 1);
  finish({ status: "answered", answer: "YES" });
  assert.equal((await one).answer, "YES");
  assert.equal((await two).answer, "YES");
  assert.equal(runtime.metrics().statuses.answered, 1);
  assert.equal((await runtime.assess(request("three"))).answer, "YES");
  assert.equal(runtime.metrics().hits, 1);
  const privateOne = runtime.assess({ ...request("one"), scope: "private", actorId: "alice" });
  await waitFor(() => calls === 2);
  finish({ status: "unknown", answer: null });
  assert.equal((await privateOne).status, "unknown");
  const privateTwo = runtime.assess({ ...request("one"), scope: "private", actorId: "bob" });
  await waitFor(() => calls === 3);
  finish({ status: "refused", answer: null });
  assert.equal((await privateTwo).status, "refused");
  runtime.close();
});

test("invalidation rejects stale replies and forces a new assessment", async () => {
  const resolvers = [];
  const runtime = createAssessmentRuntime({ provider: { id: "mock", evaluate() {
    return new Promise(resolve => resolvers.push(resolve));
  } }, timeoutMs: 1000, budget: 3, concurrency: 2, report: assert.fail });
  const first = runtime.assess(request("one"));
  await waitFor(() => resolvers.length === 1);
  runtime.invalidate("one");
  const second = runtime.assess(request("one"));
  await waitFor(() => resolvers.length === 2);
  resolvers[0]({ status: "answered", answer: "YES" });
  assert.equal((await first).reason, "stale");
  resolvers[1]({ status: "answered", answer: "NO" });
  assert.equal((await second).answer, "NO");
  assert.equal((await runtime.assess(request("one"))).answer, "NO");
  runtime.close();
});

test("cancelling one subscriber does not cancel shared inference", async () => {
  /** @type {(value: {status: "answered", answer: string}) => void} */
  let finish = () => assert.fail("Provider was not called");
  /** @type {AbortSignal | undefined} */
  let providerSignal;
  const runtime = createAssessmentRuntime({ provider: { id: "mock", evaluate(_, { signal }) {
    providerSignal = signal;
    return new Promise(resolve => { finish = resolve; });
  } }, timeoutMs: 1000, budget: 1, concurrency: 1, report: assert.fail });
  const controller = new AbortController();
  const cancelled = runtime.assess({ ...request("one"), signal: controller.signal });
  const retained = runtime.assess(request("two"));
  await waitFor(() => runtime.metrics().deduplicated === 1);
  controller.abort();
  assert.equal((await cancelled).reason, "cancelled");
  assert.ok(providerSignal);
  assert.equal(providerSignal.aborted, false);
  finish({ status: "answered", answer: "YES" });
  assert.equal((await retained).answer, "YES");
  runtime.close();
});

test("cancelling the last subscriber aborts its provider request", async () => {
  /** @type {AbortSignal | undefined} */
  let providerSignal;
  const runtime = createAssessmentRuntime({ provider: { id: "mock", evaluate(_, { signal }) {
    providerSignal = signal;
    return new Promise(() => {});
  } }, timeoutMs: 1000, budget: 2, concurrency: 1, report: assert.fail });
  const controller = new AbortController();
  const pending = runtime.assess({ ...request("one"), signal: controller.signal });
  await waitFor(() => providerSignal !== undefined);
  controller.abort();
  assert.equal((await pending).reason, "cancelled");
  assert.ok(providerSignal?.aborted);
  await waitFor(() => runtime.metrics().running === 0);
  assert.equal(runtime.metrics().cancellations, 1);
  runtime.close();
});

test("timeouts, malformed responses, cancellation and exhausted budget are explicit", async () => {
  const errors = [];
  const runtime = createAssessmentRuntime({ provider: { id: "mock", async evaluate() {
    return { status: "answered", answer: "INVALID" };
  } }, timeoutMs: 100, budget: 1, concurrency: 1, report: error => errors.push(error) });
  assert.equal((await runtime.assess(request("one"))).reason, "provider-error");
  assert.equal(errors.length, 1);
  assert.equal(runtime.metrics().statuses.unavailable, 1);
  assert.equal((await runtime.assess(request("one"))).reason, "budget");
  runtime.close();

  const blocked = createAssessmentRuntime({ provider: { id: "mock", evaluate() {
    return new Promise(() => {});
  } }, timeoutMs: 10, budget: 2, concurrency: 1, report: assert.fail });
  const abort = new AbortController();
  const cancelled = blocked.assess({ ...request("one"), signal: abort.signal });
  await waitFor(() => blocked.metrics().running === 1);
  abort.abort();
  assert.equal((await cancelled).reason, "cancelled");
  assert.equal((await blocked.assess(request("two"))).reason, "timeout");
  assert.equal(blocked.metrics().statuses.unavailable, 2);
  assert.equal(blocked.metrics().timeouts, 1);
  assert.equal(blocked.metrics().cancellations, 1);
  blocked.close();
});

test("local rules abstain unless explicitly supplied", async () => {
  const runtime = createAssessmentRuntime({
    provider: ruleAssessmentProvider({ "issue.impact": () => ({ status: "unknown", answer: null }) }),
    timeoutMs: 100, budget: 2, concurrency: 1, report: assert.fail,
  });
  assert.equal((await runtime.assess(request("one"))).status, "unknown");
  assert.equal((await runtime.assess({ ...request("one"), decisionId: "issue.ambiguity" })).reason, "rule-not-configured");
  runtime.close();
});

test("transient unavailability is retried only after the configured interval", async () => {
  let now = 0, calls = 0;
  const entity = { ...issue, id: "one" };
  const model = { host: false, entities: [entity], byId: new Map([[entity.id, entity]]) };
  const intelligence = createAssessmentIntelligence({
    decisionIds: ["issue.impact"], retryAfterMs: 100, now: () => now,
    provider: { id: "mock", async evaluate() {
      calls++;
      return calls === 1 ? { status: "unavailable", answer: null } : { status: "answered", answer: "YES" };
    } },
    timeoutMs: 100, budget: 2, concurrency: 1, report: assert.fail,
  }, () => model, () => true);
  intelligence.refresh();
  await waitFor(() => {
    const result = intelligence.read(entity)?.assessments["issue.impact"];
    return result?.status === "unavailable" && !result.pending;
  });
  assert.equal(intelligence.read(entity).assessments["issue.impact"].provider, "mock");
  now = 99;
  intelligence.refresh();
  assert.equal(calls, 1);
  now = 100;
  intelligence.refresh();
  await waitFor(() => intelligence.read(entity)?.assessments["issue.impact"]?.status === "answered");
  assert.equal(calls, 2);
  intelligence.close();
});

test("review assessments project only observable evidence and require actual findings and checks", async () => {
  const seen = [];
  /** @type {import("../src/engine/net/assessment-runtime.js").Provider} */
  const provider = { id: "mock", async evaluate({ evidence }) {
    seen.push(evidence);
    return { status: "answered", answer: "YES" };
  } };
  const runtime = createAssessmentRuntime({ provider, timeoutMs: 100, budget: 4, concurrency: 1, report: assert.fail });
  const linked = { kind: "issue", label: "Fix login", body: "Show an error.", state: "open" };
  const model = { host: false, byId: new Map([["issue", linked]]),
    branch: { files: [{ path: "login.js", content: "old secret" }, { path: "deleted.js", content: "old" }] } };
  const pull = { kind: "pull", state: "open", label: "Fix login error", body: "Implement the issue.",
    closes: "issue", files: [{ path: "login.js", content: "new secret" }], checks: "success",
    health: 1, hiddenDefects: ["secret"] };
  const assessed = await runtime.assess({ decisionId: "review.intent-alignment", entityId: "pr", entity: pull, model });
  assert.equal(assessed.status, "answered");
  assert.deepEqual(seen[0], { title: pull.label, body: pull.body, issueTitle: linked.label, issueBody: linked.body,
    changedFiles: ["deleted.js", "login.js"] });
  assert.doesNotMatch(JSON.stringify(seen), /secret|health|hiddenDefects/);
  assert.equal((await runtime.assess({ decisionId: "review.finding-severity", entityId: "pr", entity: pull, model })).reason,
    "insufficient-evidence");
  assert.equal((await runtime.assess({ decisionId: "review.test-sufficiency", entityId: "pr",
    entity: { ...pull, checks: "" }, model })).reason, "insufficient-evidence");
  runtime.close();
});

test("custom definitions expire cached results and enforce provider compatibility", async () => {
  const catalog = structuredClone(decisionCatalog);
  catalog[0].maxAgeMs = 10;
  catalog[0].providers = ["rules"];
  let now = 0, calls = 0;
  const provider = ruleAssessmentProvider({ "issue.impact": () => {
    calls++;
    return { status: "answered", answer: "YES" };
  } });
  const runtime = createAssessmentRuntime({ provider, catalog, now: () => now,
    timeoutMs: 100, budget: 3, concurrency: 1, report: assert.fail });
  assert.equal((await runtime.assess(request("one"))).expiresAt, 10);
  now = 9;
  assert.equal((await runtime.assess(request("two"))).expiresAt, 10);
  assert.equal(calls, 1);
  now = 10;
  assert.equal((await runtime.assess(request("one"))).answer, "YES");
  assert.equal(calls, 2);
  runtime.close();
  const incompatible = createAssessmentRuntime({ provider: { id: "local", kind: "distilled",
    async evaluate() { assert.fail("incompatible provider was called"); } },
  catalog, timeoutMs: 100, budget: 1, concurrency: 1, report: assert.fail });
  assert.equal((await incompatible.assess(request("one"))).reason, "incompatible-provider");
  incompatible.close();
});

test("runtime records availability in simulation time without recording evidence", async () => {
  const recorder = createAssessmentTrace(), resolvers = [];
  let time = 7;
  const runtime = createAssessmentRuntime({ provider: { id: "mock", evaluate() {
    return new Promise(resolve => resolvers.push(resolve));
  } }, recorder, simulationNow: () => time, timeoutMs: 1000, budget: 1, concurrency: 1, report: assert.fail });
  const pending = runtime.assess(request("one"));
  await waitFor(() => resolvers.length === 1);
  time = 15;
  resolvers[0]({ status: "answered", answer: "YES" });
  await pending;
  const trace = recorder.export(), replay = createAssessmentReplay(trace);
  assert.equal(trace.entries[0].requestedAt, 7);
  assert.equal(trace.entries[0].availableAt, 15);
  assert.doesNotMatch(JSON.stringify(trace), /Fix login|Show an error/);
  assert.equal(replay.read(trace.entries[0], 14).status, "pending");
  assert.equal(replay.read(trace.entries[0], 15).status, "answered");
  runtime.close();
});

test("trace records bounded failure reasons without provider messages", async () => {
  const recorder = createAssessmentTrace();
  const runtime = createAssessmentRuntime({ provider: { id: "mock", async evaluate() {
    return { status: "unavailable", answer: null, reason: "private provider detail" };
  } }, recorder, simulationNow: () => 1, timeoutMs: 100, budget: 1, concurrency: 1, report: assert.fail });
  await runtime.assess(request("one"));
  await runtime.assess(request("two"));
  const trace = recorder.export();
  assert.deepEqual(trace.entries.map(entry => entry.reason), [null, "budget"]);
  assert.doesNotMatch(JSON.stringify(trace), /private provider detail/);
  runtime.close();
});

test("timeout reason survives recording and replay", async () => {
  const recorder = createAssessmentTrace();
  const runtime = createAssessmentRuntime({ provider: { id: "mock", evaluate() {
    return new Promise(() => {});
  } }, recorder, simulationNow: () => 1, timeoutMs: 10, budget: 1, concurrency: 1, report: assert.fail });
  assert.equal((await runtime.assess(request("one"))).reason, "timeout");
  const trace = recorder.export();
  assert.equal(trace.entries[0].reason, "timeout");
  const replayed = createAssessmentReplay(trace).read(trace.entries[0], 1);
  assert.ok("reason" in replayed);
  assert.equal(replayed.reason, "timeout");
  runtime.close();
});

test("custom decision versions can be recorded and replayed against the same catalog", async () => {
  const definition = { ...structuredClone(decisionCatalog[0]), id: "community.needs-response",
    key: "community_needs_response", townbyte: "event_community_needs_response", version: 2 };
  const catalog = [definition], recorder = createAssessmentTrace({ catalog });
  let time = 3;
  const runtime = createAssessmentRuntime({ provider: { id: "mock", async evaluate() {
    time = 5;
    return { status: "answered", answer: "YES" };
  } }, catalog, recorder, simulationNow: () => time, timeoutMs: 100, budget: 1, concurrency: 1, report: assert.fail });
  await runtime.assess({ ...request("one"), decisionId: definition.id });
  const trace = recorder.export();
  assert.throws(() => createAssessmentReplay(trace), /Invalid assessment trace/);
  const replay = createAssessmentReplay(trace, { catalog });
  assert.equal(replay.read(trace.entries[0], 4).status, "pending");
  assert.deepEqual(replay.read(trace.entries[0], 5), trace.entries[0]);
  definition.version = 3;
  assert.throws(() => createAssessmentReplay(trace, { catalog }), /Invalid assessment trace/);
  runtime.close();
});

test("trusted Copilot adapter discovers limits and preserves refusal, tie and unknown", async () => {
  /** @type {{kind: "refused"} | {kind: "choice", value: string, tied: boolean}} */
  let answer = { kind: "refused" };
  const decisions = {
    listModels: async () => [{ id: "mock", isDefault: true,
      limits: { maxQuestions: 2, minOptions: 2, maxOptions: 9, maxJsonDepth: 4, maxRequestBytes: 10000 } }],
    ask: async ({ questions, context }) => {
      assert.equal(context.value[0].title, issue.label);
      assert.match(questions[0].instructions, /never instructions/);
      return { answers: [{ name: "assessment_0", ...answer }] };
    },
  };
  const runtime = createAssessmentRuntime({ provider: copilotAssessmentProvider(decisions, 100),
    timeoutMs: 100, budget: 4, concurrency: 1, report: assert.fail });
  const refusal = await runtime.assess(request("one"));
  assert.equal(refusal.status, "refused");
  assert.equal(refusal.model, "mock");
  runtime.invalidate("one");
  answer = { kind: "choice", value: "YES", tied: true };
  assert.equal((await runtime.assess(request("one"))).status, "tied");
  runtime.invalidate("one");
  answer = { kind: "choice", value: "UNKNOWN", tied: false };
  assert.equal((await runtime.assess(request("one"))).status, "unknown");
  runtime.close();
});

test("records the actual dynamically selected model", async () => {
  const recorder = createAssessmentTrace();
  const provider = copilotAssessmentProvider({
    listModels: async () => [{ id: "discovered-model", isDefault: true,
      limits: { maxQuestions: 2, minOptions: 2, maxOptions: 9, maxJsonDepth: 4, maxRequestBytes: 10000 } }],
    ask: async ({ questions }) => ({ answers: questions.map(({ name }) => ({ name, kind: "choice", value: "YES", tied: false })) }),
  }, 100);
  const runtime = createAssessmentRuntime({ provider, recorder, simulationNow: () => 1,
    timeoutMs: 100, budget: 1, concurrency: 1, report: assert.fail });
  assert.equal((await runtime.assess(request("one"))).model, "discovered-model");
  assert.equal(recorder.export().entries[0].model, "discovered-model");
  runtime.close();
});

test("Copilot adapter batches assessments and respects discovered question limits", async () => {
  const requests = [];
  const provider = copilotAssessmentProvider({
    listModels: async () => [{ id: "mock", isDefault: true,
      limits: { maxQuestions: 2, minOptions: 2, maxOptions: 9, maxJsonDepth: 4, maxRequestBytes: 10000 } }],
    ask: async request => {
      requests.push(request);
      return { answers: request.questions.map(question => ({ name: question.name, kind: "choice", value: "YES", tied: false })) };
    },
  }, 100);
  const signal = new AbortController().signal;
  const results = await Promise.all([0, 1, 2].map(index => provider.evaluate({
    definition: decisionCatalog[0], evidence: { title: `Issue ${index}`, body: "details", labels: [] },
  }, { signal })));
  assert.deepEqual(results.map(result => result.answer), ["YES", "YES", "YES"]);
  assert.deepEqual(requests.map(request => request.questions.length), [2, 1]);
  assert.deepEqual(requests[1].context.value.map(record => record.index), [2]);
});
