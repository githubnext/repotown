import assert from "node:assert/strict";
import test from "node:test";
import { createWorld } from "../src/engine/world.js";
import { autosave, checkpointOf, emptyCity, saveOf } from "../src/engine/picker.js";
import { createServer } from "../src/engine/net/server.js";
import { createMachine } from "../src/engine/townbyte/runtime.js";
import { STARTERS } from "../src/engine/playbooks/manifest.js";

const game = { seed: 42, defaultScript: "wander" };
const copy = value => JSON.parse(JSON.stringify(value));
const draws = world => Array.from({ length: 5 }, () => world.random());

for (const activeBoard of [false, true]) {
  test(`NPC decisions and in-flight walks survive ${activeBoard ? "playbook" : "Actions"} saves`, () => {
    const world = createWorld(emptyCity("example/random"), game);
    if (activeBoard) world.playbooks.enable(STARTERS[0], ["mona"]);
    world.random();
    world.random();
    world.advance(.117);
    const checkpoint = checkpointOf(copy(saveOf(world)));
    let restored = createWorld(null, game, { checkpoint });
    assert.deepEqual(draws(restored), draws(world));
    for (let i = 0; i < 320; i++) {
      if (i % 37 === 0) restored = createWorld(null, game, { checkpoint: copy(restored.checkpoint()) });
      restored.snapshot();
      restored.advance(.047);
      world.advance(.047);
    }
    assert.deepEqual(restored.checkpoint(), world.checkpoint());
    assert.throws(() => createWorld(null, { ...game, seed: 4 }, { checkpoint }), /Incompatible/);
    checkpoint.domains.execution.residents.pop();
    assert.throws(() => createWorld(null, game, { checkpoint }), /corrupt/);
  });
}

test("autosave captures partial advances, queued commands and a stop within one frame", async t => {
  const world = createWorld(emptyCity(), game);
  const saves = [];
  const saver = autosave(world, { put: (_, save) => saves.push(checkpointOf(save)) });
  t.after(() => saver.stop());
  world.advance(.01);
  await saver.flush();
  assert.deepEqual(saves.at(-1), world.checkpoint());
  world.emit("wave");
  await saver.flush();
  assert.deepEqual(saves.at(-1), world.checkpoint());
  world.stopClock();
  await saver.flush();
  await saver.flush();
  assert.equal(saves.length, 3);
  assert.deepEqual(saves.at(-1), world.checkpoint());
});

test("autosave follows the production journal even when the weather stays the same", async t => {
  const world = createWorld({ ...emptyCity(), deployments: [{ id: "site" }] },
    { ...game, production: { baseline: 0, order: ["mona"] } });
  let saved;
  const saver = autosave(world, { put: (_, value) => { saved = checkpointOf(value); } });
  t.after(() => saver.stop());
  for (let i = 0; i < 2; i++) {
    world.setWeather("rain");
    await saver.flush();
    assert.deepEqual(saved, world.checkpoint());
  }
});

test("a greeting can pause a walker across a save without losing the route", () => {
  const options = {};
  const world = createWorld({ ...emptyCity(), issues: [{ id: "i", title: "Visit me" }] }, game, options);
  for (let i = 0; i < 200 && !world.npcs.some(n => n.walking); i++) world.step();
  options.heldWalker = world.npcs.find(n => n.walking);
  world.step();
  assert.equal(options.heldWalker.walking, false);
  const resumed = createWorld(null, game, { checkpoint: copy(world.checkpoint()) });
  assert.deepEqual(resumed.checkpoint(), world.checkpoint());
  options.heldWalker = null;
  for (let i = 0; i < 120; i++) { world.step(); resumed.step(); }
  assert.deepEqual(resumed.checkpoint(), world.checkpoint());
});

test("a repository refresh keeps local work and lets a resumed coding agent leave exactly once", () => {
  const data = { ...emptyCity(), agents: [{ id: "a", engine: "copilot" }] };
  const config = { ...game, step: .25 };
  const world = createWorld(data, config);
  world.setPlanetarium({ id: "dashboard", name: "Local", contributes: [{ point: "city.dashboard" }] });
  world.setWorkflow("a", { on: "issues", outputs: ["add-comment"] });
  const issue = world.fileIssue({ title: "Add dark mode", assignee: "copilot" }, "Mona");
  for (let i = 0; i < 12; i++) world.step();
  const agent = world.model.people.find(p => p.script === "coder");
  assert.ok(agent);
  const restored = createWorld(null, config, { checkpoint: copy(world.checkpoint()) });
  assert.deepEqual(restored.episodes(), world.episodes());
  for (const town of [world, restored]) {
    town.update(data);
    assert.ok(town.model.byId.has(issue));
    assert.equal(town.model.byId.get("dashboard").label, "Local");
    assert.ok(town.npc(agent.id));
    assert.equal(town.model.byId.get("a").workflow.on, "issues");
    const departures = [];
    town.on("agent:left", e => departures.push(e.id));
    for (let i = 0; i < 200; i++) town.step();
    assert.deepEqual(departures, [agent.id]);
    assert.equal(town.npc(agent.id), null);
  }
  assert.deepEqual(restored.checkpoint(), world.checkpoint());
});

test("paid safe outputs resume delivery to reserved lots without another run or charge", () => {
  const world = createWorld({ ...emptyCity(), issues: [{ id: "i", title: "First" }],
    agents: [{ id: "a", engine: "copilot", workflow: { on: "workflow_dispatch",
      tools: ["comment-memory", "repo-memory"], outputs: ["create-issue", "create-pull-request", "add-comment"] } }] }, game);
  assert.ok(world.dispatch("a", "i"));
  for (let i = 0; i < 600 && !world.npcs.some(n => n.carrying); i++) world.step();
  assert.equal(world.npcs.filter(n => n.carrying).length, 5);
  let resumed = createWorld(null, game, { checkpoint: copy(world.checkpoint()) });
  for (let i = 0; i < 420; i++) {
    world.step(); resumed.step();
    if (i % 29 === 0) resumed = createWorld(null, game, { checkpoint: copy(resumed.checkpoint()) });
  }
  assert.ok(!resumed.npcs.some(n => n.carrying));
  assert.equal(resumed.model.entities.filter(e => e.kind === "pull").length, 1);
  assert.deepEqual(resumed.checkpoint(), world.checkpoint());
});

test("queued guide signals are consumed once and a finished attempt stays stopped", () => {
  const config = { ...game, cast: { mona: "guide" } };
  const world = createWorld(emptyCity(), config);
  world.step();
  world.emit("level:start");
  const restored = createWorld(null, config, { checkpoint: copy(world.checkpoint()) });
  let briefings = 0;
  restored.on("level:briefed", () => briefings++);
  for (let i = 0; i < 90; i++) { world.step(); restored.step(); }
  assert.equal(briefings, 1);
  assert.deepEqual(restored.checkpoint(), world.checkpoint());
  world.stopClock();
  const stopped = createWorld(null, config, { checkpoint: copy(world.checkpoint()) });
  stopped.advance(.15);
  assert.deepEqual(stopped.step().checkpoint(), world.checkpoint());
});

test("reconnecting to a recovered authority cannot retry a committed command or drop an undelivered event", () => {
  const server = createServer(emptyCity(), game);
  const request = { clientId: "one", seq: 1, ops: [{ op: "emit", type: "wave" }] };
  server.watch(request, () => {}).close();
  server.transact(request);
  server.pause();
  const restored = createServer(null, game, { checkpoint: copy(server.checkpoint()) });
  const frames = [];
  restored.watch(request, frame => frames.push(frame));
  assert.equal(frames[0].ack, 1);
  assert.equal(restored.transact(request).duplicate, true);
  const seen = [];
  restored.world.on("wave", e => seen.push(e.client));
  restored.step();
  assert.deepEqual(seen, []);
  restored.pause(false).step().step();
  assert.deepEqual(seen, ["one"]);
  restored.close(); server.close();
});

test("TownByte resumes a partially drawn frame with the original input edges", () => {
  const source = "clear(2)\nx = pressed(1)\nrect(x, 2, 4, 5, 1)\nflip()";
  const a = createMachine(source);
  a.input(2); a.step(); a.release();
  const b = createMachine(source, null, copy(a.checkpoint()));
  a.tick(); b.tick();
  assert.equal(b.frame, 1);
  assert.deepEqual(b.inspect(), a.inspect());
  assert.deepEqual(b.pixels, a.pixels);
});
