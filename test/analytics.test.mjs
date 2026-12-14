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
  send({ op: "state", simulation: "town", revision: 1, time: 10, tables: {
    pulls: [{ id: "p", state: "open" }, { id: "q", state: "closed" }], people: [],
  } });
  const first = snapshot(runtime, ["first", "second"]);
  assert.equal(first.revision, 1);
  assert.deepEqual(first.results.map(result => result.rows), [[{ count: 1 }], [{ count: 1 }]]);
  assert.partialDeepStrictEqual(send({ op: "diagnostics" }), { simulation: "town", generation: 0, revision: 1, time: 10, subscriptions: 2, queries: 1, metrics: 0, dashboards: 0, hits: 1, misses: 1, invalidations: 0 });
  first.results[0].rows[0].count = 99;
  send({ op: "state", simulation: "town", revision: 2, time: 11, tables: {
    pulls: [{ id: "p", state: "open" }, { id: "q", state: "closed" }], people: [{ id: "person" }],
  } });
  const cached = snapshot(runtime, ["first"]).results[0];
  assert.deepEqual(cached.rows, [{ count: 1 }]);
  assert.equal(diagnostics(runtime).misses, 1);
  assert.equal(diagnostics(runtime).invalidations, 0);
  send({ op: "state", simulation: "town", revision: 3, time: 12, tables: { pulls: [{ id: "q", state: "closed" }] } });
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
  send({ op: "state", simulation: "town", revision: 1, time: 1, tables: { pulls } });
  pulls.push({ id: "two" });
  assert.throws(() => send({ op: "subscribe", subscription: "panel", sql: "DELETE FROM pulls" }), /syntax/);
  assert.throws(() => send({ op: "state", simulation: "town", revision: 2, time: 2, tables: { pulls: [], unknown: [] } }), /unknown table/);
  assert.throws(() => send({ op: "state", simulation: "town", revision: 1, time: 2, tables: {} }), /revision must increase/);
  assert.throws(() => send({ op: "state", simulation: "other", revision: 2, time: 2, tables: {} }), /cannot change without reset/);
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
  assert.throws(() => runtime.dispatch({ op: "state", simulation: "town", revision: 1, time: 1, tables: { pulls: Array(10001).fill({ id: "x" }) } }), /at most 10000/);
  assert.throws(() => runtime.dispatch({ op: "state", simulation: "town", revision: 1, time: 1, tables: { pulls: [{ id: "x", title: "x".repeat(65537) }] } }), /text limit/);
  const cycle = { id: "x" };
  cycle["self"] = cycle;
  assert.throws(() => runtime.dispatch({ op: "state", simulation: "town", revision: 1, time: 1, tables: { pulls: [cycle] } }), /must not contain cycles/);
  assert.throws(() => runtime.dispatch({ op: "snapshot", subscriptions: [] }), /no simulation state/);
});

test("declared metrics collect bounded simulation-time samples while unsubscribed", () => {
  const runtime = createAnalytics();
  runtime.dispatch({ op: "registerMetric", metric: "open", sql: "SELECT COUNT(*) AS n FROM pulls WHERE state = 'open'", interval: 5, capacity: 2 });
  const state = (revision, time, pulls) => runtime.dispatch({ op: "state", simulation: "town", revision, time, tables: { pulls } });
  state(1, 0, [{ id: "p", state: "open" }]);
  state(2, 0, []);
  state(3, 5, []);
  state(4, 10, [{ id: "q", state: "open" }]);
  const history = runtime.dispatch({ op: "history", metric: "open", limit: 10 });
  assert.ok("samples" in history);
  assert.deepEqual(history.samples, [
    { time: 5, revision: 2, value: 0, error: null },
    { time: 10, revision: 3, value: 1, error: null },
  ]);
  const metrics = runtime.dispatch({ op: "listMetrics" });
  assert.ok("metrics" in metrics && Array.isArray(metrics.metrics));
  assert.equal(metrics.metrics[0].retained, 2);
  assert.equal(metrics.metrics[0].type, "number");
  assert.equal(metrics.metrics[0].column, "n");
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

test("inspection state transfers do not collect historical samples", () => {
  const runtime = createAnalytics();
  runtime.dispatch({ op: "registerMetric", metric: "open", sql: "SELECT COUNT(*) AS n FROM pulls", interval: 5, capacity: 4 });
  const state = (revision, time, sample) => runtime.dispatch({ op: "worldState", simulation: "town", revision, time,
    entities: [{ id: "p", kind: "pull", label: "Pull" }], people: [], npcs: [], sample });
  state(1, 0, true);
  state(2, 5, false);
  state(3, 5, false);
  const before = runtime.dispatch({ op: "history", metric: "open", limit: 4 });
  assert.ok("samples" in before);
  assert.deepEqual(before.samples.map(item => item.time), [0]);
  state(4, 5, true);
  const after = runtime.dispatch({ op: "history", metric: "open", limit: 4 });
  assert.ok("samples" in after);
  assert.deepEqual(after.samples.map(item => item.time), [0, 5]);
  runtime.dispatch({ op: "subscribe", subscription: "ids", sql: "SELECT id, revision FROM observations ORDER BY time" });
  const observed = snapshot(runtime, ["ids"]).results[0].rows;
  runtime.dispatch({ op: "reset" });
  state(1, 0, true);
  state(2, 5, true);
  assert.deepEqual(snapshot(runtime, ["ids"]).results[0].rows, observed);
  assert.deepEqual(runtime.dispatch({ op: "history", metric: "open", limit: 4 })["samples"], after.samples);
});

test("missed sampling intervals produce bounded missing observations", () => {
  const runtime = createAnalytics();
  runtime.dispatch({ op: "registerMetric", metric: "open", sql: "SELECT COUNT(*) AS n FROM pulls", interval: 5, capacity: 3 });
  runtime.dispatch({ op: "subscribe", subscription: "series", sql: "SELECT time, value FROM observations WHERE metric = 'open' ORDER BY time" });
  const state = (revision, time) => runtime.dispatch({ op: "state", simulation: "town", revision, time, tables: { pulls: [] } });
  state(1, 0);
  state(2, 20);
  const history = runtime.dispatch({ op: "history", metric: "open", limit: 3 });
  assert.ok("samples" in history);
  assert.deepEqual(history.samples.map(({ time, value }) => ({ time, value })), [
    { time: 0, value: 0 }, { time: 5, value: null }, { time: 20, value: 0 },
  ]);
  assert.match(history.samples[1].error, /missed sampling interval/);
  assert.deepEqual(snapshot(runtime, ["series"]).results[0].rows.map(({ time, value }) => ({ time, value })), [
    { time: 0, value: 0 }, { time: 5, value: null }, { time: 20, value: 0 },
  ]);
  state(3, 40);
  const retained = runtime.dispatch({ op: "history", metric: "open", limit: 3 });
  assert.ok("samples" in retained);
  assert.deepEqual(retained.samples.map(sample => sample.time), [20, 25, 40]);
});

test("metric sampling exposes missing tables and rejects non-scalar definitions", () => {
  const runtime = createAnalytics();
  assert.throws(() => runtime.dispatch({ op: "registerMetric", metric: "invalid", sql: "SELECT id FROM pulls", interval: 1, capacity: 2 }), /one aggregate column/);
  assert.equal(diagnostics(runtime).queries, 0);
  runtime.dispatch({ op: "registerMetric", metric: "health", sql: "SELECT AVG(health) AS value FROM pulls", interval: 1, capacity: 2 });
  const update = runtime.dispatch({ op: "state", simulation: "town", revision: 1, time: 0, tables: {} });
  assert.ok("errors" in update);
  assert.match(update.errors[0].error, /table pulls is unavailable/);
  const history = runtime.dispatch({ op: "history", metric: "health", limit: 2 });
  assert.ok("samples" in history);
  assert.equal(history.samples[0].value, null);
  assert.match(history.samples[0].error, /unavailable/);
});

test("metric sampling reports queries that exceed the LIKE work budget", () => {
  const runtime = createAnalytics(), pattern = `%${"a".repeat(120)}b`;
  runtime.dispatch({ op: "registerMetric", metric: "costly", sql: `SELECT COUNT(*) AS n FROM pulls WHERE title LIKE '${pattern}'`,
    interval: 1, capacity: 2 });
  const update = runtime.dispatch({ op: "state", simulation: "town", revision: 1, time: 0,
    tables: { pulls: [{ id: "p", title: "a".repeat(10000) }] } });
  assert.ok("errors" in update);
  assert.match(update.errors[0].error, /LIKE evaluation exceeds/);
  const history = runtime.dispatch({ op: "history", metric: "costly", limit: 2 });
  assert.ok("samples" in history);
  assert.equal(history.samples[0].value, null);
});

test("historical observations use SQL and invalidate on sampling or removal", () => {
  const runtime = createAnalytics();
  runtime.dispatch({ op: "registerMetric", metric: "open", sql: "SELECT COUNT(*) AS n FROM pulls WHERE state = 'open'", interval: 5, capacity: 2 });
  runtime.dispatch({ op: "subscribe", subscription: "series", sql: "SELECT time, value FROM observations WHERE metric = 'open' AND time >= 5 ORDER BY time" });
  runtime.dispatch({ op: "state", simulation: "town", revision: 1, time: 0, tables: { pulls: [{ id: "p", state: "open" }] } });
  assert.deepEqual(snapshot(runtime, ["series"]).results[0].rows, []);
  runtime.dispatch({ op: "state", simulation: "town", revision: 2, time: 5, tables: {} });
  assert.deepEqual(snapshot(runtime, ["series"]).results[0].rows, [{ time: 5, value: 1, id: "open:2" }]);
  runtime.dispatch({ op: "state", simulation: "town", revision: 3, time: 10, tables: { pulls: [] } });
  assert.deepEqual(snapshot(runtime, ["series"]).results[0].rows.map(row => row.value), [1, 0]);
  assert.throws(() => runtime.dispatch({ op: "registerMetric", metric: "recursive", sql: "SELECT COUNT(*) AS n FROM observations", interval: 1, capacity: 2 }), /cannot read observations/);
  runtime.dispatch({ op: "removeMetric", metric: "open" });
  assert.deepEqual(snapshot(runtime, ["series"]).results[0].rows, []);
});

test("parameterized subscribers share only identical compiled queries", () => {
  const runtime = createAnalytics(), sql = "SELECT COUNT(*) AS n FROM pulls WHERE state = :state";
  runtime.dispatch({ op: "subscribe", subscription: "one", sql, parameters: { state: "open" } });
  runtime.dispatch({ op: "subscribe", subscription: "two", sql, parameters: { state: "open" } });
  runtime.dispatch({ op: "subscribe", subscription: "three", sql, parameters: { state: "closed" } });
  runtime.dispatch({ op: "state", simulation: "town", revision: 1, time: 0, tables: { pulls: [
    { id: "a", state: "open" }, { id: "b", state: "closed" }, { id: "c", state: "closed" },
  ] } });
  assert.deepEqual(snapshot(runtime, ["one", "two", "three"]).results.map(result => result.rows), [[{ n: 1 }], [{ n: 1 }], [{ n: 2 }]]);
  assert.equal(diagnostics(runtime).queries, 2);
  assert.equal(diagnostics(runtime).hits, 1);
});

test("computed projection parameters are part of the shared-query cache key", () => {
  const runtime = createAnalytics(), sql = "SELECT TIME_BUCKET(:width, number) AS bucket, COUNT(*) AS n FROM pulls GROUP BY bucket";
  runtime.dispatch({ op: "subscribe", subscription: "ten", sql, parameters: { width: 10 } });
  runtime.dispatch({ op: "subscribe", subscription: "five", sql, parameters: { width: 5 } });
  runtime.dispatch({ op: "state", simulation: "town", revision: 1, time: 0, tables: { pulls: [{ id: "p", number: 7 }] } });
  assert.deepEqual(snapshot(runtime, ["ten", "five"]).results.map(result => result.rows), [[{ bucket: 0, n: 1 }], [{ bucket: 5, n: 1 }]]);
  assert.equal(diagnostics(runtime).queries, 2);
});

test("worker evaluates arithmetic and conditional projections with bound parameters", () => {
  const runtime = createAnalytics();
  const sql = "SELECT health * :factor AS value, CASE WHEN state = :state THEN 'yes' ELSE 'no' END AS selected FROM pulls";
  runtime.dispatch({ op: "subscribe", subscription: "first", sql, parameters: { factor: 2, state: "open" } });
  runtime.dispatch({ op: "subscribe", subscription: "second", sql, parameters: { factor: 3, state: "open" } });
  runtime.dispatch({ op: "state", simulation: "town", revision: 1, time: 0,
    tables: { pulls: [{ id: "p", health: 4, state: "open" }] } });
  assert.deepEqual(snapshot(runtime, ["first", "second"]).results.map(result => result.rows),
    [[{ value: 8, selected: "yes", id: "p" }], [{ value: 12, selected: "yes", id: "p" }]]);
});

test("worker shares aggregate expressions only for matching parameters", () => {
  const runtime = createAnalytics();
  const sql = "SELECT SUM(CASE WHEN state = :state THEN health * :factor ELSE 0 END) AS value FROM pulls";
  runtime.dispatch({ op: "subscribe", subscription: "first", sql, parameters: { factor: 2, state: "open" } });
  runtime.dispatch({ op: "subscribe", subscription: "same", sql, parameters: { factor: 2, state: "open" } });
  runtime.dispatch({ op: "subscribe", subscription: "different", sql, parameters: { factor: 3, state: "open" } });
  runtime.dispatch({ op: "state", simulation: "town", revision: 1, time: 0,
    tables: { pulls: [{ id: "p", health: 4, state: "open" }, { id: "q", health: 5, state: "closed" }] } });
  assert.deepEqual(snapshot(runtime, ["first", "same", "different"]).results.map(result => result.rows),
    [[{ value: 8 }], [{ value: 8 }], [{ value: 12 }]]);
  assert.equal(diagnostics(runtime).queries, 2);
  assert.equal(diagnostics(runtime).hits, 1);
});

test("world state is projected and grouped into query tables inside the worker", () => {
  const runtime = createAnalytics();
  runtime.dispatch({ op: "subscribe", subscription: "count", sql: "SELECT COUNT(*) AS n FROM pulls WHERE state = 'open'" });
  runtime.dispatch({ op: "subscribe", subscription: "people", sql: "SELECT label, busy FROM people" });
  runtime.dispatch({ op: "worldState", simulation: "town", revision: 1, time: 4, entities: [
    { id: "p", kind: "pull", state: "open", label: "Review", files: [{ content: "private" }] },
    { id: "i", kind: "issue", state: "open", label: "Issue" },
  ], people: [{ id: "mona", label: "Mona", optional: undefined }], npcs: [{ id: "mona", seated: "p" }] });
  const result = snapshot(runtime, ["count", "people"]);
  assert.deepEqual(result.results[0].rows, [{ n: 1 }]);
  assert.deepEqual(result.results[1].rows, [{ id: "mona", label: "Mona", busy: true }]);
  assert.equal(result.time, 4);
});

test("dashboard city rows include minimap status, feature health and attention rules", () => {
  const runtime = createAnalytics();
  runtime.dispatch({ op: "subscribe", subscription: "busy", sql: "SELECT COUNT(*) AS n FROM pulls WHERE busy" });
  runtime.dispatch({ op: "subscribe", subscription: "rows",
    sql: "SELECT tone, health, attention, debtLevel, interestLevel FROM entities ORDER BY id" });
  runtime.dispatch({ op: "worldState", simulation: "town", revision: 1, time: 4, people: [], npcs: [],
    attentionRules: [{ kind: "feature", when: "poorHealth", tone: "warn" }],
    entities: [
      { id: "p", kind: "pull", state: "open", checks: "running", health: 87, stack: { feature: "f" } },
      { id: "f", kind: "feature", state: "planned", stack: { health: 42 }, debt: 31, interest: 5 },
    ] });
  const { results } = snapshot(runtime, ["busy", "rows"]);
  assert.deepEqual(results[0].rows, [{ n: 1 }]);
  assert.deepEqual(results[1].rows, [
    { id: "f", tone: "idle", health: 42, attention: "warn", debtLevel: "High", interestLevel: "Low" },
    { id: "p", tone: "run", health: null, attention: null, debtLevel: null, interestLevel: null },
  ]);
});

test("extension metrics are shared, retained on compatible reload and atomically validated", () => {
  const runtime = createAnalytics();
  const metric = { id: "open", sql: "SELECT COUNT(*) AS n FROM pulls WHERE state = 'open'", interval: 2, capacity: 4 };
  const replace = metrics => runtime.dispatch({ op: "replaceExtension", extension: "collector", dashboards: [], metrics });
  replace([metric]);
  runtime.dispatch({ op: "subscribe", subscription: "other-extension", sql: "SELECT time, value FROM observations WHERE metric = 'collector:open' ORDER BY time" });
  runtime.dispatch({ op: "state", simulation: "town", revision: 1, time: 0, tables: { pulls: [{ id: "p", state: "open" }] } });
  replace([metric]);
  runtime.dispatch({ op: "state", simulation: "town", revision: 2, time: 2, tables: { pulls: [] } });
  assert.deepEqual(snapshot(runtime, ["other-extension"]).results[0].rows.map(row => row.value), [1, 0]);
  assert.throws(() => replace([{ ...metric, sql: "DELETE FROM pulls" }]), /metric collector:open:.*syntax/);
  const history = runtime.dispatch({ op: "history", metric: "collector:open", limit: 10 });
  assert.ok("samples" in history);
  assert.deepEqual(history.samples.map(sample => sample.value), [1, 0]);
  replace([]);
  assert.deepEqual(snapshot(runtime, ["other-extension"]).results[0].rows, []);
});

test("worldState row reuse isolates kind-table invalidations across no-ops, edits and index shifts", () => {
  const runtime = createAnalytics();
  runtime.dispatch({ op: "subscribe", subscription: "pulls", sql: "SELECT COUNT(*) AS n FROM pulls" });
  runtime.dispatch({ op: "subscribe", subscription: "issues", sql: "SELECT COUNT(*) AS n FROM issues" });
  runtime.dispatch({ op: "subscribe", subscription: "people", sql: "SELECT COUNT(*) AS n FROM people" });
  const baseEntities = () => [
    { id: "i1", kind: "issue", label: "Issue 1", state: "open" },
    { id: "p1", kind: "pull", label: "PR 1", state: "open", stack: { health: 80 } },
    { id: "i2", kind: "issue", label: "Issue 2", state: "closed" },
  ];
  const basePeople = () => [{ id: "dev1", label: "Dev 1", avatar: "mona" }];
  const baseNpcs = () => [{ id: "dev1", carrying: null, seated: null, error: null }];
  /** @param {number} revision @param {number} time @param {any[]} [entities] @param {any[]} [people] */
  const send = (revision, time, entities = baseEntities(), people = basePeople()) =>
    runtime.dispatch({ op: "worldState", simulation: "town", revision, time, entities, people, npcs: baseNpcs() });

  send(1, 0);
  snapshot(runtime, ["pulls", "issues", "people"]);
  const after1 = runtime.dispatch({ op: "diagnostics" });
  assert.ok("invalidations" in after1);

  // Identical worldState must not invalidate any subscription.
  send(2, 1);
  snapshot(runtime, ["pulls", "issues", "people"]);
  const after2 = runtime.dispatch({ op: "diagnostics" });
  assert.ok("invalidations" in after2);
  assert.equal(after2.invalidations, after1.invalidations);
  assert.equal(after2.misses, after1.misses);

  // Editing only a pull's stack invalidates pulls, not issues or people.
  const edited = baseEntities();
  edited[1].stack = { health: 65 };
  send(3, 2, edited);
  snapshot(runtime, ["pulls", "issues", "people"]);
  const after3 = runtime.dispatch({ op: "diagnostics" });
  assert.ok("invalidations" in after3);
  assert.equal(after3.invalidations - after2.invalidations, 1);
  assert.equal(after3.misses - after2.misses, 1);

  // Inserting a pull at index 0 shifts issue indices without invalidating issues or people.
  const shifted = [{ id: "p0", kind: "pull", label: "PR 0", state: "open" }, ...edited];
  send(4, 3, shifted);
  const snap4 = snapshot(runtime, ["pulls", "issues", "people"]);
  assert.deepEqual(snap4.results.map(r => r.rows[0].n), [2, 2, 1]);
  const after4 = runtime.dispatch({ op: "diagnostics" });
  assert.ok("invalidations" in after4);
  assert.equal(after4.invalidations - after3.invalidations, 1);
  assert.equal(after4.misses - after3.misses, 1);

  // Non-finite numbers are rejected atomically without disturbing prior state.
  assert.throws(() => send(5, 4, [{ id: "bad", kind: "pull", label: "Bad", state: "open", health: NaN }]), /JSON data/);
  assert.deepEqual(snapshot(runtime, ["pulls", "issues"]).results.map(r => r.rows[0].n), [2, 2]);
});

