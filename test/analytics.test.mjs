import assert from "node:assert/strict";
import { test } from "node:test";
import { createAnalytics } from "../src/engine/ui/analytics.js";

function snapshot(runtime, subscriptions) {
  const result = runtime.dispatch({ op: "snapshot", subscriptions });
  assert.ok("results" in result);
  return result;
}

function diagnostics(runtime) {
  const result = runtime.dispatch({ op: "diagnostics" });
  assert.ok("queries" in result);
  return result;
}

test("analytics shares queries and invalidates only changed dependencies", () => {
  const runtime = createAnalytics();
  const send = message => runtime.dispatch(message);
  const sql = "SELECT COUNT(*) AS count FROM pulls WHERE state = 'open'";
  const registered = send({ op: "subscribe", subscription: "first", sql });
  assert.ok("dependencies" in registered);
  assert.deepEqual(registered.dependencies, ["pulls"]);
  send({ op: "subscribe", subscription: "second", sql });
  send({ op: "state", revision: 1, time: 10, tables: {
    pulls: [{ id: "p", state: "open" }, { id: "q", state: "closed" }], people: [],
  } });
  const first = snapshot(runtime, ["first", "second"]);
  assert.equal(first.revision, 1);
  assert.deepEqual(first.results.map(result => result.rows), [[{ count: 1 }], [{ count: 1 }]]);
  assert.deepEqual(send({ op: "diagnostics" }), { generation: 0, revision: 1, time: 10, subscriptions: 2, queries: 1, metrics: 0, dashboards: 0, hits: 1, misses: 1, invalidations: 0 });
  first.results[0].rows[0].count = 99;
  send({ op: "state", revision: 2, time: 11, tables: { people: [{ id: "person" }] } });
  assert.deepEqual(snapshot(runtime, ["first"]).results[0].rows, [{ count: 1 }]);
  send({ op: "state", revision: 3, time: 12, tables: { pulls: [{ id: "q", state: "closed" }] } });
  assert.deepEqual(snapshot(runtime, ["second"]).results[0].rows, [{ count: 0 }]);
  assert.equal(diagnostics(runtime).invalidations, 1);
  send({ op: "unsubscribe", subscription: "first" });
  assert.equal(diagnostics(runtime).queries, 1);
  send({ op: "unsubscribe", subscription: "second" });
  assert.equal(diagnostics(runtime).queries, 0);
});

test("analytics rejects invalid updates atomically and preserves subscriptions on failed reload", () => {
  const runtime = createAnalytics();
  const send = message => runtime.dispatch(message);
  send({ op: "subscribe", subscription: "panel", sql: "SELECT COUNT(*) AS n FROM pulls" });
  const pulls = [{ id: "one" }];
  send({ op: "state", revision: 1, time: 1, tables: { pulls } });
  pulls.push({ id: "two" });
  assert.throws(() => send({ op: "subscribe", subscription: "panel", sql: "DELETE FROM pulls" }), /syntax/);
  assert.throws(() => send({ op: "state", revision: 2, time: 2, tables: { pulls: [], unknown: [] } }), /unknown table/);
  assert.throws(() => send({ op: "state", revision: 1, time: 2, tables: {} }), /revision must increase/);
  assert.deepEqual(snapshot(runtime, ["panel"]).results[0].rows, [{ n: 1 }]);
  assert.equal(diagnostics(runtime).revision, 1);
  assert.throws(() => send({ op: "snapshot", subscriptions: ["missing"] }), /unknown subscription/);
  send({ op: "subscribe", subscription: "people", sql: "SELECT id FROM people" });
  assert.throws(() => send({ op: "snapshot", subscriptions: ["people"] }), /table people is unavailable/);
});

test("analytics bounds subscriptions and input tables", () => {
  const runtime = createAnalytics();
  for (let i = 0; i < 32; i++) runtime.dispatch({ op: "subscribe", subscription: `panel${i}`, sql: "SELECT id FROM pulls" });
  assert.throws(() => runtime.dispatch({ op: "subscribe", subscription: "extra", sql: "SELECT id FROM pulls" }), /at most 32/);
  assert.throws(() => runtime.dispatch({ op: "state", revision: 1, time: 1, tables: { pulls: Array(10001).fill({ id: "x" }) } }), /at most 10000/);
  assert.throws(() => runtime.dispatch({ op: "snapshot", subscriptions: [] }), /no simulation state/);
});

test("declared metrics collect bounded simulation-time samples while unsubscribed", () => {
  const runtime = createAnalytics();
  runtime.dispatch({ op: "registerMetric", metric: "open", sql: "SELECT COUNT(*) AS n FROM pulls WHERE state = 'open'", interval: 5, capacity: 2 });
  const state = (revision, time, pulls) => runtime.dispatch({ op: "state", revision, time, tables: { pulls } });
  state(1, 0, [{ id: "p", state: "open" }]);
  state(2, 0, []);
  state(3, 5, []);
  state(4, 10, [{ id: "q", state: "open" }]);
  const history = runtime.dispatch({ op: "history", metric: "open", limit: 10 });
  assert.ok("samples" in history);
  assert.deepEqual(history.samples, [
    { time: 5, revision: 3, value: 0, error: null },
    { time: 10, revision: 4, value: 1, error: null },
  ]);
  const same = runtime.dispatch({ op: "registerMetric", metric: "open", sql: "SELECT COUNT(*) AS n FROM pulls WHERE state = 'open'", interval: 5, capacity: 2 });
  assert.ok("retained" in same);
  assert.equal(same.retained, true);
  assert.throws(() => state(5, 9, []), /cannot go backwards/);
  runtime.dispatch({ op: "reset" });
  state(1, 0, []);
  const reset = runtime.dispatch({ op: "history", metric: "open", limit: 10 });
  assert.ok("samples" in reset);
  assert.equal(reset.generation, 1);
  assert.deepEqual(reset.samples, [{ time: 0, revision: 1, value: 0, error: null }]);
  runtime.dispatch({ op: "removeMetric", metric: "open" });
  assert.equal(diagnostics(runtime).queries, 0);
});

test("metric sampling exposes missing tables and rejects non-scalar definitions", () => {
  const runtime = createAnalytics();
  assert.throws(() => runtime.dispatch({ op: "registerMetric", metric: "invalid", sql: "SELECT id FROM pulls", interval: 1, capacity: 2 }), /one aggregate column/);
  assert.equal(diagnostics(runtime).queries, 0);
  runtime.dispatch({ op: "registerMetric", metric: "health", sql: "SELECT AVG(health) AS value FROM pulls", interval: 1, capacity: 2 });
  const update = runtime.dispatch({ op: "state", revision: 1, time: 0, tables: {} });
  assert.ok("errors" in update);
  assert.match(update.errors[0].error, /table pulls is unavailable/);
  const history = runtime.dispatch({ op: "history", metric: "health", limit: 2 });
  assert.ok("samples" in history);
  assert.equal(history.samples[0].value, null);
  assert.match(history.samples[0].error, /unavailable/);
});
