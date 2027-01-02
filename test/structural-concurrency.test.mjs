import assert from "node:assert/strict";
import test, { before } from "node:test";
import { adoptionObservation } from "../public/cracktro/studies/adoption-trial.js";
import { calibrationPanels } from "../src/studies/adoption-calibration.mjs";
import { concurrency, controls } from "../src/studies/structural-concurrency.mjs";

const { seeds, arms } = calibrationPanels().specs.native;
let panels;
before(() => {
  panels = Object.fromEntries(Object.entries(controls).map(([name, config]) =>
    [name, seeds.map(seed => adoptionObservation(seed, { ...arms.B, ...config }))]));
});

test("native session tracing preserves choices and separates slot assignment from parallel execution", () => {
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
});

test("opportunity rates distinguish no task, no offer, and observed zero overload", () => {
  const { spare, constrained, parallel, supervised } = concurrency(panels).opportunity;
  assert.equal(spare.taskPerDispatch, 0);
  assert.equal(spare.offerPerTaskDispatch, null);
  assert.equal(spare.overloadedWhileOverlapping, null);
  assert.equal(constrained.offerPerTaskDispatch, 0);
  assert.equal(constrained.startPerOfferDispatch, null);
  assert.ok(constrained.candidateChecks > constrained.distinctSlotBlocked);
  assert.equal(constrained.distinctSlotBlocked, 15);
  assert.equal(parallel.offerPerTaskDispatch, 15 / 47);
  assert.equal(parallel.startPerOfferDispatch, 1);
  assert.ok(parallel.fullWhileHeld > 0 && parallel.fullWhileHeld < 1);
  assert.ok(parallel.executingTogetherWhileOverlapping < parallel.overloadedWhileOverlapping);
  assert.equal(supervised.overloadedWhileOverlapping, 0);
});

test("marginal throughput and costs use all paired changes, not a mean over adopters", () => {
  const { ordinary, pressure, supervision } = concurrency(panels);
  assert.equal(ordinary.marginal.perAdditionalStart, null);
  assert.equal(supervision.marginal.perAdditionalStart, null);
  assert.deepEqual(pressure.marginal.cleanMergeDeltas, [5, 1, -3, -4]);
  const rates = pressure.marginal.perAdditionalStart;
  assert.equal(rates.cleanMerges, -1 / 15);
  assert.equal(rates.merges, 1 / 15);
  assert.equal(rates.submissions, 0);
  assert.equal(rates.delegationHours, 0.1);
  assert.equal(rates.coordinationHours, 0);
  assert.ok(rates.supervisionHours > 0 && rates.contextReconstructionHours > 0);
});

test("session reconciliation rejects impossible owner occupancy even with a matching town total", () => {
  const row = structuredClone(panels.parallel[0]);
  const altered = { ...panels, parallel: [row, ...panels.parallel.slice(1)] };
  row.population.ada.sessionLimit = 1;
  assert.throws(() => concurrency(altered), /session treatment/);
  row.population.ada.sessionLimit = 2;
  const { ada } = row.tasks.sessions.byOwner;
  ada.occupiedSeconds[2]++;
  assert.throws(() => concurrency(altered), /session occupancy/);
  ada.occupiedSeconds[2]--;
  row.values.overloadHours -= ada.overloadSeconds / 3600;
  ada.overloadSeconds = 0;
  assert.throws(() => concurrency(altered), /session occupancy/);
});
