import assert from "node:assert/strict";
import { test } from "node:test";
import { createCityDatabase, pipelineRows } from "../src/engine/minimap.js";
import { compile, rows } from "../src/engine/query.js";
import { createAnalytics } from "../src/engine/ui/analytics.js";
import { DELIVERY, deliveryManifest, observeDelivery } from "../src/engine/ui/delivery.js";
import { messages } from "../src/engine/ui/locales.js";
import { validate } from "../src/engine/ui/manifest.js";

const sample = {
  serial: 1, at: 10, stock: { open: 5, ciRunning: 1, ciQueued: 2, humanSeats: 4 }, limits: { slots: 2 },
  items: [{ id: "p", opened: 1, stage: "review", waits: ["review", "ci"], humanGoal: 3, votes: 1, private: "hidden" }],
  rows: [{ seq: 1, at: 9, target: "p", actor: "mona", rule: "town.review", gate: { reason: "busy" }, outcome: "blocked",
    before: { ciQueued: 3, ciRunning: 0, open: 5 }, delta: { ciQueued: -1, ciRunning: 1 }, private: "hidden" }],
  runs: [{ target: "p", queuedAt: 1, start: 5 }], groups: [], limited: true, omitted: { items: 4 },
};
const model = { entities: [{ id: "crates", kind: "queue", count: 7 }], people: [] };

test("Delivery SQL matches the worker at equal world revisions; null clears just the public tables", () => {
  const sql = [
    "SELECT open, ciRunning, runnerPressure, limited, omittedItems FROM pipeline",
    "SELECT age, humanSeats, blocked, waits FROM pipelineItems",
    "SELECT seq, target, reason, deltaCiQueued, deltaCiRunning, deltaOpen, deltaAvailable FROM decisions",
    "SELECT count FROM queues",
  ];
  const runtime = createAnalytics(), subscriptions = sql.map((query, i) => {
    const subscription = `query${i}`;
    runtime.dispatch({ op: "subscribe", subscription, sql: query });
    return subscription;
  });
  function compare(revision, sample) {
    const local = createCityDatabase({ model: () => model, people: () => [], pipeline: () => sample })([]);
    const pipeline = pipelineRows(sample);
    assert.doesNotMatch(JSON.stringify(pipeline), /hidden/);
    runtime.dispatch({ op: "worldState", simulation: "demo", frame: 4, worldVersion: 2, revision, time: 2,
      entities: model.entities, people: [], npcs: [], pipeline });
    const snapshot = runtime.dispatch({ op: "snapshot", subscriptions });
    assert.ok("results" in snapshot);
    const result = snapshot.results.map(item => item.rows);
    assert.deepEqual(result, sql.map(query => rows(compile(query), local)));
    return result;
  }
  assert.deepEqual(compare(1, sample), [
    [{ id: "branch", open: 5, ciRunning: 1, runnerPressure: 50, limited: true, omittedItems: 4 }],
    [{ id: "p", age: 9, humanSeats: 2, blocked: true, waits: "review, ci" }],
    [{ id: "p", seq: 1, target: "p", reason: "busy", deltaCiQueued: -1, deltaCiRunning: 1, deltaOpen: 0, deltaAvailable: null }],
    [{ id: "crates", count: 7 }],
  ]);
  const reset = { ...sample, serial: 2, stock: { ...sample.stock, open: 6 }, rows: [{ ...sample.rows[0], reset: { open: 6 }, delta: {} }] };
  assert.equal(compare(2, reset)[2][0].deltaOpen, null);
  assert.deepEqual(compare(3, null), [[], [], [], [{ id: "crates", count: 7 }]]);
});

test("Delivery manifest queries exact gauges and records null rather than zero on loss of observation", () => {
  const manifest = deliveryManifest(key => messages[key]);
  const { dashboards, metrics, bars, layers } = validate(manifest, []);
  const runtime = createAnalytics();
  runtime.dispatch({ op: "replaceExtension", extension: manifest.id, dashboards, metrics });
  runtime.dispatch({ op: "worldState", simulation: "demo", revision: 1, time: 0,
    entities: [], people: [], npcs: [], pipeline: pipelineRows(sample) });
  const snapshot = runtime.dispatch({ op: "dashboardSnapshot", dashboard: DELIVERY });
  assert.ok("panels" in snapshot);
  assert.equal(snapshot.panels[0].tables[0].rows[0][0], "5");
  assert.deepEqual(Object.fromEntries(snapshot.panels[1].series.map(series => [series.label, series.points[0].value])),
    { runs: 2, reviews: 4 });
  const local = createCityDatabase({ model: () => model, people: () => [], pipeline: () => sample })([]);
  assert.deepEqual(bars.map(bar => rows(bar.compiled, local)[0].id), ["branch", "p"]);
  assert.equal(rows(layers.get("delivery-blocked").compiled, local)[0].id, "p");
  runtime.dispatch({ op: "worldState", simulation: "demo", revision: 2, time: 2, entities: [], people: [], npcs: [], pipeline: null });
  const result = runtime.dispatch({ op: "history", metric: "repotown.delivery:waiting", limit: 2 });
  assert.ok("samples" in result);
  assert.deepEqual(result.samples.map(s => s.value), [2, null]);
});

test("episode summary retains observed maxima after work disappears but not after a backward seek", () => {
  const start = observeDelivery(null, sample);
  const end = observeDelivery(start, { ...sample, at: 25, serial: 3, items: [], rows: [], runs: [] });
  assert.equal(end.items.value, 9);
  assert.equal(end.runs.value, 4);
  assert.equal(end.opening.ciQueued, 3);
  const seek = observeDelivery(end, { ...sample, at: 3, items: [], rows: [], runs: [] });
  assert.equal(seek.items, null);
  assert.equal(seek.runs, null);
  assert.equal(seek.opening.ciQueued, 2);
});
