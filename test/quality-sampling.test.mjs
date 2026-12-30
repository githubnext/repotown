import assert from "node:assert/strict";
import test from "node:test";
import { defineQuality, sampleHealth } from "../src/engine/quality.js";
import { random } from "../src/engine/util.js";

test("seeded random draws are normalized, reproducible and cover the unit interval", () => {
  const draw = random("quality-sampling"), replay = random("quality-sampling"), other = random("other-seed");
  const bins = Array(10).fill(0), values = [], repeated = [], different = [];
  for (let i = 0; i < 10_000; i++) {
    const value = draw();
    assert(value >= 0 && value < 1);
    bins[Math.floor(value * bins.length)]++;
    values.push(value);
    repeated.push(replay());
    different.push(other());
  }
  assert.deepEqual(values, repeated);
  assert.notDeepEqual(values, different);
  assert(bins.every(count => count > 850 && count < 1150), `bins: ${bins}`);
});

test("observing random state does not consume draws", () => {
  const observed = random(42), control = random(42);
  assert.equal(observed.state(), observed.state());
  assert.equal(observed.state(), control.state());
  assert.equal(observed(), control());
  const state = observed.state();
  assert.equal(observed.state(), state);
  assert.equal(observed(), control());
  assert.equal(observed.state(), control.state());
});

test("quality samples cover both sides of their configured mean and replay by seed", () => {
  const table = defineQuality({ mona: { mean: 60, spread: 10 } });
  const samples = seed => {
    const draw = random(seed);
    return Array.from({ length: 10_000 }, () => sampleHealth(table, "mona", draw));
  };
  const values = samples("health"), replay = samples("health");
  assert.deepEqual(values, replay);
  assert.notDeepEqual(values, samples("other-health"));
  assert(values.every(value => Number.isInteger(value) && value >= 5 && value <= 100));
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const within = values.filter(value => value >= 50 && value <= 70).length / values.length;
  assert(mean > 59 && mean < 61, `mean: ${mean}`);
  assert(within > 0.64 && within < 0.75, `within one spread: ${within}`);
  assert(values.some(value => value < 40) && values.some(value => value > 80));
});

test("quality sampling handles deterministic and zero random inputs", () => {
  const fixed = defineQuality({ mona: { mean: 63, spread: 0 } });
  assert.equal(sampleHealth(fixed, "mona", () => 0), 63);
  assert.equal(sampleHealth(fixed, "mona", () => 0.999999), 63);

  const wide = defineQuality({ mona: { mean: 50, spread: 50 } });
  const draws = (...values) => () => values.shift();
  assert.equal(sampleHealth(wide, "mona", draws(0, 0)), 100);
  assert.equal(sampleHealth(wide, "mona", draws(0, 0.5)), 5);
  assert.equal(sampleHealth(wide, "mona", draws(0.5, 0.25)), 50);
});
