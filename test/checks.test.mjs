import assert from "node:assert/strict";
import { test } from "node:test";
import { createCheckStore, evaluateChecks, groupTarget } from "../src/engine/checks.js";
import { azurePipelines } from "../src/engine/check-providers.js";
import { createWorld } from "../src/engine/world.js";
import { emptyCity, saveOf } from "../src/engine/picker.js";
import { STARTERS } from "../src/engine/playbooks/manifest.js";
import { toState } from "../src/engine/workflow.js";
import { traceProvenance } from "../src/engine/provenance.js";
import { run } from "../scripts/study.mjs";

const target = { repository: "studio/app", subject: "pull_request", target: "p", head: "first" };
const build = { context: "build", provider: "github-actions" };
const gate = { context: "integration-tests", provider: "azure-pipelines" };
const receipt = { ...target, ...gate, execution: "a", requestedAt: 1, startedAt: 2,
  status: "completed", conclusion: "success", completedAt: 4 };
const game = { seed: 2, step: 1 / 72, simulation: { actions: { stepSeconds: 5 }, flakePercent: 0 } };
const copy = x => JSON.parse(JSON.stringify(x));
const advance = (world, n) => { for (let i = 0; i < n; i++) world.step(); assert.deepEqual(world.errors, []); };
function push(w, head, extra = {}) {
  const data = toState(w.model);
  data.pulls = [{ id: "p", review: "approved", author: "mona", work: { head, regions: ["a"] }, ...extra }];
  w.update(data);
}

test("attempt ordering is independent of delivery, scoped to a publisher and matrix leg", () => {
  const policy = { requiredChecks: [{ ...gate, app: "trusted" }, { context: "absent" }] };
  const rows = [
    { ...receipt, app: "trusted", matrix: "linux", conclusion: "failure" },
    { ...receipt, app: "trusted", matrix: "linux", attempt: 2, requestedAt: 3, startedAt: 4 },
    { ...receipt, app: "trusted", matrix: "windows", conclusion: "skipped" },
    { ...receipt, app: "trusted", matrix: "mac", conclusion: "neutral" },
    { ...receipt, app: "untrusted", conclusion: "failure" },
    { ...receipt, provider: "external", conclusion: "failure" },
    { ...receipt, app: "trusted", trigger: "workflow_dispatch", conclusion: "failure" },
  ];
  const a = createCheckStore(), b = createCheckStore();
  for (const r of rows) a.publish(r);
  for (const r of rows.toReversed()) b.publish(r);
  assert.equal(a.publish(rows[0]), null);
  assert.equal(a.publish({ ...rows[0], status: "queued", startedAt: null, completedAt: null, conclusion: null }), null);
  assert.deepEqual(a.snapshot(), b.snapshot());
  const d = evaluateChecks(target, a.rows(target), policy);
  assert.equal(d.satisfied[0].observations.length, 3);
  assert.equal(d.missing[0].context, "absent");
  assert.equal(d.optionalFailures.length, 2);
  assert.equal(d.superseded.length, 2);
  assert.equal(d.eligible, false);
  assert.equal(evaluateChecks(target, a.rows(target), policy, { strict: true }).failed.length, 1);
  for (const change of [{ mergeSha: "merge" }, { repository: "another/app" }, { subject: "merge_group" }, { head: "next" }])
    assert.equal(evaluateChecks({ ...target, ...change }, a.snapshot(), policy).missing.length, 2);
});

test("a filtered job is missing, loss stays pending, and external work uses no runner", () => {
  const w = createWorld({ ...emptyCity(target.repository), requiredChecks: [gate] }, game, { playbooks: false });
  w.checks.register({ ...azurePipelines, paths: ["ui:*"], loss: 1 });
  push(w, "first", { checks: "success" });
  assert.equal(w.checks.decision("p").missing.length, 1);
  assert.equal(w.merge("p"), false);
  push(w, "next", { work: { head: "next", regions: ["a"], files: [{ path: "ui:a", use: true, build: true, test: true }] } });
  advance(w, 6);
  assert.equal(w.checks.decision("p").pending.length, 1);
  assert.equal(w.checks.observations("p")[0].status, "in_progress");
  assert.equal(w.actions.service, 0);
  assert.equal(w.merge("p"), false);
});

test("a delayed obsolete success cannot substitute for a missing merge SHA, including across a save", () => {
  const w = createWorld({ ...emptyCity(target.repository), requiredChecks: [build], branch: { requiredChecks: [gate] },
    runs: [{ id: "ci", workflow: { on: ["pull_request", "workflow_dispatch"], jobs: ["build"] } }] }, game);
  w.checks.register({ ...azurePipelines, delay: 60, cost: 3 });
  push(w, "first", { mergeSha: "m1" });
  advance(w, 3);
  push(w, "first", { mergeSha: "m2" });
  const saved = copy(saveOf(w)), restored = createWorld(saved.data, game, { actionState: saved.actions });
  for (const town of [w, restored]) {
    advance(town, 2);
    const d = town.checks.decision("p");
    assert.ok(d.superseded.some(r => r.provider === gate.provider && r.conclusion === "success"));
    assert.equal(d.pending.length, 1);
    assert.equal(town.merge("p"), false);
    advance(town, 2);
    assert.equal(town.checks.metrics("p").costPerValidatedRevision, 3);
    assert.equal(town.checks.metrics("p").criticalProvider, gate.provider);
    assert.equal(town.checks.metrics("p").blockedSeconds, 240);
    assert.ok(town.merge("p"));
    const events = town.checks.provenance("p");
    assert.deepEqual([...new Set(traceProvenance(events, events.at(-1).id).map(e => e.type))],
      ["commit", "execution", "check", "check:decision", "merge"]);
    const investigation = town.checks.investigate("p");
    investigation.desk.act({ action: "query" });
    assert.equal(investigation.telemetry().logs.length, events.length);
  }
  assert.deepEqual(restored.checks.decision("p"), w.checks.decision("p"));
  assert.deepEqual(restored.checks.observations("p"), w.checks.observations("p"));
});

test("manual dispatch cannot authorize an automatic check; an Actions rerun replaces only its own job", () => {
  const w = createWorld({ ...emptyCity(target.repository), requiredChecks: [build, gate],
    runs: [{ id: "ci", status: "success", workflow: { on: ["workflow_dispatch"], jobs: ["build"] } }] }, game);
  push(w, "first");
  assert.ok(w.dispatchRun("ci"));
  advance(w, 3);
  assert.equal(w.checks.decision("p").missing.length, 2);
  w.setActions("ci", { on: ["pull_request"], jobs: ["build"] });
  push(w, "next");
  w.checks.publish({ ...receipt, head: "next" });
  advance(w, 3);
  assert.ok(w.resolve("p").stack.ready);
  w.actions.rerun("run:2");
  assert.equal(w.merge("p"), false);
  assert.equal(w.checks.decision("p").satisfied[0].provider, gate.provider);
  advance(w, 3);
  assert.equal(w.checks.decision("p").superseded.length, 1);
  assert.ok(w.merge("p"));
});

test("merge queue waits for independent group observations and discards invalidated evidence", () => {
  const options = { ...game, simulation: { ...game.simulation, mergeQueue: {} } };
  const w = createWorld({ ...emptyCity(target.repository), requiredChecks: [build, gate],
    runs: [{ id: "ci", workflow: { on: ["pull_request", "merge_group"], jobs: ["build"] } }] }, options);
  w.playbooks.enable(STARTERS.find(b => b.id === "town.code"), ["ducky"]);
  w.checks.register({ ...azurePipelines, triggers: ["pull_request", "merge_group"] });
  push(w, "first");
  advance(w, 4);
  const pin = w.queueStatus("p").H;
  assert.ok(w.addToMergeQueue("p", pin));
  advance(w, 1);
  const group = groupTarget(w.playbooks.snapshot().integration.groups[0].id);
  assert.equal(w.checks.observations(group).length, 2);
  assert.ok(w.removeFromMergeQueue("p", pin));
  assert.ok(w.addToMergeQueue("p", pin));
  advance(w, 2);
  const saved = copy(saveOf(w));
  const restored = createWorld(saved.data, options, { playbookState: saved.playbooks });
  for (const town of [w, restored]) {
    advance(town, 1);
    assert.equal(town.resolve("p").state, "open");
    assert.ok(town.checks.observations(group).every(r => r.conclusion === "success"));
    advance(town, 2);
    assert.equal(town.resolve("p").state, "merged");
    assert.equal(town.checks.observations("p").length, 2);
    const evidence = town.checks.provenance("p").filter(e => e.type === "check" && e.entityType === "merge_group");
    assert.equal(evidence.length, 2);
    assert.ok(evidence.every(e => e.subject !== group.target));
  }
});

test("a direct merge-group notification wakes an idle queue without an Actions suite", () => {
  const options = { ...game, simulation: { ...game.simulation, mergeQueue: {} } };
  const w = createWorld({ ...emptyCity(target.repository), requiredChecks: [gate] }, options);
  w.playbooks.enable(STARTERS.find(b => b.id === "town.code"), ["ducky"]);
  push(w, "first");
  w.checks.publish(receipt);
  assert.ok(w.addToMergeQueue("p", w.queueStatus("p").H));
  advance(w, 3);
  assert.equal(w.resolve("p").state, "open");
  const group = groupTarget(w.playbooks.snapshot().integration.groups[0].id);
  const now = w.actions.now;
  w.checks.publish({ ...receipt, ...group, execution: "group", requestedAt: now - 60, startedAt: now - 30, completedAt: now });
  advance(w, 1);
  assert.equal(w.resolve("p").state, "merged");
  assert.equal(w.actions.service, 0);
});

test("bounded history retains the live results even under late delivery", () => {
  const store = createCheckStore([], 4);
  store.publish(receipt);
  for (let i = 0; i < 100; i++) {
    store.publish({ ...receipt, head: `old-${i}`, execution: `late-${i}` });
    store.retain(target);
  }
  assert.equal(store.snapshot().length, 5);
  assert.equal(evaluateChecks(target, store.snapshot(), { requiredChecks: [gate] }).eligible, true);
});

test("ready-for-review validation distinguishes skipped reusable jobs from executed successes", () => {
  const w = createWorld({ ...emptyCity(target.repository), requiredChecks: [build, { context: "call" }],
    runs: [{ id: "shared", workflow: { on: ["workflow_call"], jobs: [{ id: "build", if: false, steps: ["build"] }] } },
      { id: "parent", workflow: { on: ["ready_for_review"], jobs: [{ id: "call", uses: "shared" }] } }] }, game);
  push(w, "first", { state: "draft" });
  advance(w, 2);
  assert.equal(w.checks.decision("p").missing.length, 2);
  push(w, "first");
  advance(w, 2);
  assert.equal(w.checks.decision("p").satisfied.length, 2);
  assert.equal(w.checks.decision("p", { strict: true }).failed.length, 2);
});

test("supersession cancels only the old execution and lost checks keep accruing wait without Actions", () => {
  const w = createWorld({ ...emptyCity(target.repository), requiredChecks: [gate] }, game, { playbooks: false });
  w.checks.register({ ...azurePipelines, cancelSuperseded: true, loss: 1 });
  push(w, "first");
  advance(w, 2);
  push(w, "next");
  advance(w, 10);
  const d = w.checks.decision("p");
  assert.equal(d.superseded[0].conclusion, "cancelled");
  assert.equal(d.pending.length, 1);
  assert.equal(w.checks.metrics("p").waitingSeconds, 600);
  assert.equal(w.actions.service, 0);
});

test("heterogeneous CI study blocks on Azure, never on the optional quality gate", async () => {
  const { states } = await run({ model: new URL("../spec/empirical/heterogeneous-ci.js", import.meta.url).href,
    seed: 2, arm: "Mixed CI", config: { reliability: .5 }, steps: 8, trajectory: true });
  assert.partialDeepStrictEqual(states[1], { build: "success", unit: "success", integration: "queued" });
  assert.equal(states[2].quality, "failure");
  assert.match(states[3].blockedBy, /integration-tests: failed/);
  assert.equal(states[4].head, "next");
  assert.equal(states[5].stale, states[4].stale + 1);
  assert.ok(states.slice(0, 7).every(s => !s.mergeable));
  assert.partialDeepStrictEqual(states[7], { integration: "success", quality: "failure", health: "failure", mergeable: true });
});
