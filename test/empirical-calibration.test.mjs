import assert from "node:assert/strict";
import test from "node:test";
import { calibrate } from "../scripts/empirical/calibration.mjs";

test("seeded bounded refinement improves on random exploration across competing objectives", () => {
  function run(seed) {
    const points = [];
    const result = calibrate({
      bounds: { x: [-100, 100] }, trials: 30, seed,
      evaluate({ x }) {
        points.push(x);
        return { left: x ** 2, right: (x - 10) ** 2 };
      },
    });
    return { result, points };
  }
  const { result, points } = run("fit");
  assert.deepEqual(run("fit"), { result, points });
  assert.notDeepEqual(run("different").points, points);
  assert.equal(points.length, 30);
  assert.equal(new Set(points).size, 30);
  assert(points.every(x => Number.isInteger(x) && x >= -100 && x <= 100));
  assert(!points.slice(0, 15).includes(5));
  assert.deepEqual(result.parameters, { x: 5 });
  assert.deepEqual(result.objectives, { left: 25, right: 25 });
  assert.equal(result.loss, 25);
});

test("exhausting a small grid distinguishes a sensitive parameter from a free and a fixed one", () => {
  const result = calibrate({
    bounds: { x: [0, 2], free: [-1, 1], fixed: [7, 7] }, seed: "grid", trials: 100,
    evaluate: ({ x }) => ({ distance: 2 * Math.abs(x - 1), constant: 4 }),
  });
  assert.equal(result.evaluations, 9);
  assert.equal(result.loss, 2);
  assert.deepEqual(result.sensitivity.x, { pairs: 6, meanAbsoluteSlope: 1 });
  assert.equal(result.sensitivity.free.meanAbsoluteSlope, 0);
  assert.equal(result.sensitivity.fixed.meanAbsoluteSlope, null);
  assert.deepEqual(result.identifiability, { x: 1, free: 0, fixed: null });
  assert.deepEqual(result.uncertainty, { cutoff: 2.05, count: 3, ranges: { x: [1, 1], free: [-1, 1], fixed: [7, 7] } });
});

test("rejects invalid bounds, budgets and incomparable losses", () => {
  const options = { bounds: { x: [0, 1] }, seed: "check", trials: 2, evaluate: () => ({ a: 0 }) };
  for (const x of [[1, 0], [0, 0.5], [0], [0, Infinity]]) {
    assert.throws(() => calibrate({ ...options, bounds: { x } }), /bounds/);
  }
  assert.throws(() => calibrate({ ...options, trials: 0 }), /trials/);
  for (const value of [-1, NaN, Infinity, "1"]) {
    assert.throws(() => calibrate({ ...options, evaluate: () => ({ a: value }) }), /loss/);
  }
  assert.throws(() => calibrate({ ...options, evaluate: () => ({}) }), /objectives/);
  assert.throws(() => calibrate({ ...options, evaluate: ({ x }) => x ? { a: 0 } : { b: 0 } }), /Inconsistent/);
  assert.equal(calibrate({ ...options, trials: 1 }).identifiability.x, null);
});
