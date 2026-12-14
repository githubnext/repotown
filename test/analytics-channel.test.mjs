import assert from "node:assert/strict";
import { test } from "node:test";
import { connect } from "../src/engine/ui/registry.js";
import { ANALYTICS_PROTOCOL } from "../src/engine/ui/analytics-protocol.js";

test("analytics transport multiplexes replies, cancellation and viewer cleanup", async () => {
  const original = globalThis.Worker;
  const workers = [];
  class FakeWorker {
    messages = [];
    terminated = false;
    onmessage;
    onerror;
    constructor() { workers.push(this); }
    postMessage(message) { this.messages.push(message); }
    terminate() { this.terminated = true; }
    receive(data) { this.onmessage({ data }); }
  }
  globalThis.Worker = /** @type {typeof Worker} */ (/** @type {unknown} */ (FakeWorker));
  const hud = [], failures = [];
  const first = connect(message => hud.push(message), message => failures.push(message));
  const second = connect(() => {}, message => failures.push(message));
  try {
    const worker = workers[0], controller = new AbortController();
    const a = first.request({ op: "listDashboards" });
    const b = second.request({ op: "diagnostics" });
    const cancelled = first.request({ op: "diagnostics" }, controller.signal);
    const [requestA, requestB] = worker.messages;
    assert.equal(worker.messages.length, 2);
    controller.abort();
    await assert.rejects(cancelled, /cancelled/);
    worker.receive({ protocol: ANALYTICS_PROTOCOL, id: requestB.id, request: requestB.request, result: { from: "second" } });
    worker.receive({ id: requestA.id, changes: [[0, 1]] });
    worker.receive({ protocol: ANALYTICS_PROTOCOL, id: requestA.id, request: requestA.request, result: { from: "first" } });
    assert.deepEqual(await a, { from: "first" });
    assert.deepEqual(await b, { from: "second" });
    assert.equal(worker.messages.length, 2);
    assert.deepEqual(hud, [{ id: requestA.id, changes: [[0, 1]] }]);
    const outstanding = first.request({ op: "diagnostics" });
    first.close();
    await assert.rejects(outstanding, /closed/);
    assert.equal(worker.terminated, false);
    assert.deepEqual(worker.messages.at(-1), { id: requestA.id });
    second.close();
    assert.equal(worker.terminated, true);
    assert.deepEqual(failures, []);
  } finally {
    first.close();
    second.close();
    globalThis.Worker = original;
  }
});

test("analytics transport bounds queued work and captures state before waiting", async () => {
  const original = globalThis.Worker;
  const workers = [];
  class FakeWorker {
    messages = [];
    onmessage;
    onerror;
    constructor() { workers.push(this); }
    postMessage(message) { this.messages.push(message); }
    terminate() {}
    receive(data) { this.onmessage({ data }); }
  }
  globalThis.Worker = /** @type {typeof Worker} */ (/** @type {unknown} */ (FakeWorker));
  const channel = connect(() => {}, () => {});
  try {
    const worker = workers[0], controller = new AbortController();
    const first = channel.request({ op: "diagnostics" }, controller.signal);
    const state = { op: "state", tables: { pulls: [{ id: "before" }] } };
    const queued = channel.request(state);
    state.tables.pulls[0].id = "after";
    const active = worker.messages[0];
    controller.abort();
    await assert.rejects(first, /cancelled/);
    assert.equal(worker.messages.length, 1);
    worker.receive({ protocol: ANALYTICS_PROTOCOL, id: active.id, request: active.request, result: {} });
    const sent = worker.messages[1];
    assert.equal(sent.tables.pulls[0].id, "before");
    worker.receive({ protocol: ANALYTICS_PROTOCOL, id: sent.id, request: sent.request, result: { ok: true } });
    assert.deepEqual(await queued, { ok: true });
  } finally {
    channel.close();
    globalThis.Worker = original;
  }
});

test("analytics transport rejects pending work on worker failure", async () => {
  const original = globalThis.Worker;
  const workers = [];
  class FakeWorker {
    onmessage;
    onerror;
    constructor() { workers.push(this); }
    postMessage() {}
    terminate() {}
  }
  globalThis.Worker = /** @type {typeof Worker} */ (/** @type {unknown} */ (FakeWorker));
  const failures = [];
  const channel = connect(() => {}, message => failures.push(message));
  try {
    const pending = Array.from({ length: 64 }, () => channel.request({ op: "diagnostics" }));
    await assert.rejects(channel.request({ op: "diagnostics" }), /too many pending/);
    workers[0].onerror({ message: "worker failed" });
    const results = await Promise.allSettled(pending);
    assert.ok(results.every(result => result.status === "rejected" && /worker failed/.test(result.reason.message)));
    assert.deepEqual(failures, ["worker failed"]);
  } finally {
    channel.close();
    globalThis.Worker = original;
  }
});
