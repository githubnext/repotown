import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorld } from "../src/engine/world.js";
import { STARTERS } from "../src/engine/playbooks/manifest.js";
import { createTrace, createTraceReplay } from "../src/engine/trace.js";
import { pipelineSample } from "./fixtures/pipeline.mjs";

const fixture = () => createWorld({
  name: "octo/trace", host: false,
  issues: [{ id: "seed", title: "Seed" }, { id: "other", title: "Unrelated" }],
  people: [{ id: "dev", avatar: "mona", script: "idle" }],
}, { seed: 1, economy: false }, { playbooks: false });
const query = "SELECT id FROM issues WHERE id = 'seed'";

test("recording and scrubbing a bounded explanation does not change authoritative choices", () => {
  const play = () => {
    const world = createWorld({
      host: false, name: "octo/trace", pulls: [{ id: "p", checks: "success", author: "copilot" }],
      people: [{ id: "dev", script: "idle", avatar: "mona" }],
    }, { seed: 1, economy: false, simulation: { explain: true } });
    world.playbooks.enable(STARTERS[1], ["dev"]);
    return world;
  };
  const control = play(), watched = play(), recorder = createTrace(watched, { maxFrames: 8, interval: 0.01 });
  for (let i = 0; i < 90; i++) { control.step(); watched.step(); }
  const replay = createTraceReplay(recorder.snapshot());
  assert.equal(replay.length, 8);
  replay.seek(7);
  assert.ok(replay.pipeline.rows.some(row => row.outcome === "claimed"));
  replay.seek(0);
  assert.equal(replay.pipeline.rows.length, 0);
  assert.deepEqual(watched.playbooks.save(), control.playbooks.save());
  assert.deepEqual(watched.pipeline, control.pipeline);
});

test("pipeline replay uses recorded cuts for SQL, gaps and reverse seeks, never the current town", () => {
  const world = fixture(), id = world.code("seed");
  let sample = pipelineSample(1, 1, id);
  Object.defineProperty(world, "pipeline", { get: () => sample });
  const recorder = createTrace(world, { query: "SELECT id FROM pipelineItems WHERE stage = 'review'", interval: 0.01 });
  sample = pipelineSample(5, 300, id);
  sample.items[0].stage = "ready";
  sample.stock.humanSeats = 0;
  world.step();
  sample = null;
  recorder.stop();
  const snapshot = recorder.snapshot(), replay = createTraceReplay(snapshot);
  assert.deepEqual(replay.matches, [id]);
  assert.equal(replay.pipeline.stock.humanSeats, 1);
  const gaps = [];
  replay.on("pipeline:changed", e => gaps.push(e.gap));
  replay.seek(1);
  assert.deepEqual(replay.matches, []);
  assert.equal(replay.pipelineGap, 267);
  assert.equal(replay.pipeline.stock.humanSeats, 0);
  assert.equal(replay.pipeline.rows[0].seq, 269);
  assert.throws(() => { replay.pipeline.stock.humanSeats = 99; }, TypeError);
  replay.configure({ query: "SELECT id FROM decisions WHERE seq = 300" });
  assert.deepEqual(replay.matches, [id]);
  replay.seek(2);
  assert.equal(replay.pipeline, null);
  assert.deepEqual(replay.matches, []);
  replay.seek(0);
  assert.equal(replay.pipelineGap, 0);
  assert.deepEqual(gaps, [267, 0, 0]);
  snapshot.frames[0].pipeline.stock.humanSeats = 100;
  assert.equal(replay.pipeline.stock.humanSeats, 1);
  assert.equal(world.pipeline, null);
});

test("trace preserves pre-action state and derived work when seeking backwards", () => {
  const world = fixture(), recorder = createTrace(world, { query, derived: true });
  world.emit("npc:action", { from: "dev", target: "seed" });
  world.step();
  const pull = world.code("seed");
  world.step();
  world.step();
  recorder.stop();
  const snapshot = recorder.snapshot(), replay = createTraceReplay(snapshot);
  assert.equal(replay.model.byId.has(pull), false);
  assert.equal(replay.model.byId.has("other"), false);
  replay.seek(replay.length - 1);
  assert.equal(replay.model.byId.has(pull), true);
  assert.deepEqual(replay.matches, ["seed"]);
  assert.ok(replay.tracked.includes(pull));
  assert.equal(replay.model.byId.has("other"), false);
  assert.equal(replay.model.byId.get(pull).closes, "seed");
  const changedAt = snapshot.frames.findIndex(frame => frame.events.some(e => e.id === pull || e.target === pull));
  assert.ok(changedAt > 0);
  replay.seek(changedAt);
  assert.ok(replay.events.some(e => e.id === pull || e.target === pull));
  replay.seek(0);
  assert.equal(replay.model.byId.has(pull), false);
  assert.equal(world.model.byId.has(pull), true);
  assert.equal(replay.advance(100), 0);
  assert.equal(replay.position, 0);
  snapshot.frames[0].model.byId.get("seed").label = "Changed outside replay";
  assert.equal(replay.model.byId.get("seed").label, "Seed");
});

test("derived traversal is directional; connected traversal includes upstream work and cycles", () => {
  const world = fixture(), pull = world.code("seed");
  world.step();
  const recorder = createTrace(world, { query: `SELECT id FROM pulls WHERE id = '${pull}'` });
  recorder.stop();
  const replay = createTraceReplay(recorder.snapshot());
  assert.equal(replay.model.byId.has("seed"), false);
  replay.configure({ derived: true });
  assert.equal(replay.model.byId.has("seed"), false);
  replay.configure({ connected: true });
  assert.equal(replay.model.byId.has("seed"), true);
  assert.equal(replay.model.byId.has("other"), false);
  replay.configure({ connected: false, derived: false, query: "SELECT id FROM people WHERE id = 'dev'" });
  assert.deepEqual(replay.npcs.map(n => n.id), ["dev"]);
});

test("trigger isolates the first matching NPC action and records its baseline", () => {
  const world = fixture(), recorder = createTrace(world, {
    query: "SELECT id FROM issues WHERE id = 'missing'", derived: true,
    trigger: { type: "npc:action", from: "dev", action: "code" },
  });
  world.emit("npc:action", { from: "someone-else", action: "code" });
  world.step();
  assert.equal(recorder.length, 0);
  world.emit("npc:action", { from: "dev", target: "seed", action: "code" });
  world.step();
  assert.equal(recorder.started, true);
  const pull = world.code("seed");
  world.step();
  recorder.stop();
  const replay = createTraceReplay(recorder.snapshot());
  assert.equal(replay.model.byId.has("seed"), true);
  assert.equal(replay.model.byId.has(pull), false);
  replay.seek(replay.length - 1);
  assert.equal(replay.model.byId.has(pull), true);
  assert.equal(replay.model.byId.has("other"), false);
  assert.deepEqual(replay.npcs.map(n => n.id), ["dev"]);
});

test("trace is bounded and unsubscribes; invalid configuration reports errors", () => {
  const world = fixture(), recorder = createTrace(world, { maxFrames: 2, interval: 0.01 });
  world.step();
  assert.equal(recorder.recording, false);
  assert.equal(recorder.snapshot().reason, "limit");
  world.step();
  recorder.stop();
  assert.equal(recorder.length, 2);
  const replay = createTraceReplay(recorder.snapshot());
  assert.throws(() => replay.seek(2), /outside/);
  assert.throws(() => replay.configure({ query: "DELETE FROM issues" }), /syntax/);
  assert.equal(replay.model.byId.has("seed"), true);
  assert.throws(() => createTrace(world, { maxFrames: 1 }), /maxFrames/);
  assert.throws(() => createTrace(world, { trigger: {} }), /trigger/);
  assert.throws(() => createTrace(world, { connected: "yes" }), /boolean/);
});
