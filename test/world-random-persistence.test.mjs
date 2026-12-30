import assert from "node:assert/strict";
import test from "node:test";
import { createWorld } from "../src/engine/world.js";
import { emptyCity, saveOf } from "../src/engine/picker.js";
import { STARTERS } from "../src/engine/playbooks/manifest.js";

const game = { seed: 42, defaultScript: "wander" };
const copy = value => JSON.parse(JSON.stringify(value));
const draws = world => Array.from({ length: 5 }, () => world.random());

for (const activeBoard of [false, true]) {
  test(`NPC script stream restarts after ${activeBoard ? "playbook" : "Actions"} save`, () => {
    const world = createWorld(emptyCity("example/random"), game);
    if (activeBoard) world.playbooks.enable(STARTERS[0], ["mona"]);
    world.random();
    world.random();
    const saved = copy(saveOf(world));
    const work = activeBoard ? saved.playbooks.work : saved.actions;
    assert.ok(work);
    assert.equal(Object.hasOwn(work.streams, "npc"), false);
    const continuation = draws(world);
    const restored = createWorld(saved.data, game, {
      lots: saved.lots, playbookState: saved.playbooks, actionState: saved.actions,
    });
    const fresh = createWorld(saved.data, game, { lots: saved.lots });
    const restarted = draws(restored);
    assert.deepEqual(restarted, draws(fresh));
    assert.notDeepEqual(restarted, continuation);
  });
}
