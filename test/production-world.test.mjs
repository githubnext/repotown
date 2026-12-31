import { test } from "node:test";
import assert from "node:assert/strict";
import { createWorld } from "../src/engine/world.js";
import { checkpointOf, emptyCity, saveOf } from "../src/engine/picker.js";

const game = { seed: 42, step: .25, defaultScript: "wander",
  production: { baseline: 0, order: ["mona"], monitoring: .5 } };
const town = () => createWorld({ ...emptyCity("sample/production"), deployments: [{ id: "site" }] }, game);

test("production initially publishes full efficiency until the first quarter-hour sample", () => {
  const world = createWorld({ ...emptyCity("sample/production"), deployments: [{ id: "site" }] },
    { ...game, step: 1 / 72 });
  const engineer = () => world.production.engineers.find(e => e.id === "mona");
  for (let i = 0; i < 14; i++) world.step();
  assert.equal(world.production.at, 0);
  assert.equal(engineer().efficiency, 1);
  assert.equal(engineer().operationalHours, 0);
  world.step();
  assert.equal(world.production.at, .25);
  assert.equal(engineer().efficiency, .5);
  assert.equal(engineer().operationalHours, .125);
});

test("travel observations do not change fractional-capacity script scheduling", () => {
  const quiet = town(), observed = town();
  quiet.step(); observed.step();
  assert.equal(quiet.production.engineers.find(e => e.id === "mona").efficiency, .5);
  for (let i = 0; i < 120; i++) {
    observed.travelers();
    quiet.step(); observed.step();
    assert.deepEqual(observed.snapshot(), quiet.snapshot());
  }
  assert.equal(observed.random(), quiet.random());
});

test("portal choices are stable and exclude partially occupied residents", () => {
  const home = town(), destination = createWorld({ name: "sample/other", people: [] });
  home.enablePortal(true);
  destination.enablePortal(false);
  home.step();
  for (let i = 0; i < 4; i++) {
    assert.deepEqual(home.travelers(), ["ducky"]);
    assert.match(home.teleport("mona", destination), /unavailable/);
  }
  assert.equal(home.teleport("ducky", destination), null);
});

test("teleport rechecks availability after the portal list was opened", () => {
  const home = town(), destination = createWorld({ name: "sample/other", people: [] });
  home.enablePortal(true);
  destination.enablePortal(false);
  home.step();
  assert.ok(home.travelers().includes("ducky"));
  home.setOnCall("ducky");
  home.step();
  assert.equal(home.production.engineers.find(e => e.id === "ducky").efficiency, .5);
  assert.match(home.teleport("ducky", destination), /unavailable/);
});

test("portal eligibility handles zero and full production capacity", () => {
  for (const { monitoring, eligible } of [{ monitoring: 1, eligible: false }, { monitoring: 0, eligible: true }]) {
    const world = createWorld({ ...emptyCity("sample/production"), deployments: [{ id: "site" }] },
      { ...game, production: { ...game.production, monitoring } });
    world.step();
    assert.equal(world.production.engineers.find(e => e.id === "mona").efficiency, 1 - monitoring);
    assert.equal(world.travelers().includes("mona"), eligible);
  }
});

test("observations do not affect city saves or paired restored scheduling", () => {
  const quiet = town(), observed = town();
  for (let i = 0; i < 7; i++) { quiet.step(); observed.step(); }
  for (let i = 0; i < 5; i++) observed.travelers();
  const save = world => {
    const { saved, ...data } = JSON.parse(JSON.stringify(saveOf(world)));
    return data;
  };
  const a = save(quiet), b = save(observed);
  assert.deepEqual(b, a);
  const restore = s => createWorld(null, game, { checkpoint: checkpointOf(s) });
  const restored = [restore(a), restore(b)];
  assert.ok(quiet.production.at > 0);
  assert.equal(restored[0].production.at, quiet.production.at);
  for (let i = 0; i < 30; i++) {
    quiet.step(); observed.step();
    restored[0].step(); restored[1].step();
    assert.deepEqual(observed.snapshot(), quiet.snapshot());
    assert.deepEqual(restored[0].snapshot(), quiet.snapshot());
    assert.deepEqual(restored[0].production, quiet.production);
    assert.deepEqual(restored[0].snapshot(), restored[1].snapshot());
  }
});
