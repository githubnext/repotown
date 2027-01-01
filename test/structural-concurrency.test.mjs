import assert from "node:assert/strict";
import test from "node:test";
import { adoptionObservation } from "../public/cracktro/studies/adoption-trial.js";
import { calibrationPanels } from "../src/studies/adoption-calibration.mjs";
import { concurrency, controls } from "../src/studies/structural-concurrency.mjs";

test("native session tracing preserves choices and separates slot assignment from parallel execution", () => {
  const { seeds, arms } = calibrationPanels().specs.native;
  const panels = Object.fromEntries(Object.entries(controls).map(([name, config]) =>
    [name, seeds.map(seed => adoptionObservation(seed, { ...arms.B, ...config }))]));
  const ordinary = adoptionObservation(seeds[0], arms.B);
  assert.equal(ordinary.tasks.sessions, undefined);
  assert.deepEqual(panels.single[0].values, ordinary.values);
  assert.deepEqual(panels.single[0].tasks.claims, ordinary.tasks.claims);
  const { cells, ordinary: spare, pressure, supervision, strategy } = concurrency(panels);
  assert.equal(spare.exercisedTowns, 0);
  assert.ok(cells.spare.every(c => c.dispatchesWithOne > 0 && c.withTask === 0));
  assert.ok(cells.constrained.every(c => c.blockers["Session limit reached"] > 0 && c.secondStarts === 0));
  assert.ok(pressure.exercisedTowns > 0 && pressure.means.secondStarts > 0);
  assert.ok(cells.parallel.every(c => c.executionOverlapHours > 0 && c.executionOverlapHours < c.overlapHours));
  assert.ok(supervision.means.overloadHours < 0 && cells.supervised.every(c => c.overloadHours === 0));
  assert.equal(strategy.means.secondStarts, 0);

  const row = panels.parallel[0];
  row.population.ada.sessionLimit = 1;
  assert.throws(() => concurrency(panels), /session treatment/);
  row.population.ada.sessionLimit = 2;
  row.tasks.sessions.byOwner.ada.occupiedSeconds[2]++;
  assert.throws(() => concurrency(panels), /session occupancy/);
});
