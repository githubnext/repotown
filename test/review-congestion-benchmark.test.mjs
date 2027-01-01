import assert from "node:assert/strict";
import test from "node:test";
import { fixedReviewQueueBenchmark, reviewBenchmarkSeeds, stationaryReviewQueueBenchmark }
  from "../src/engine/review-congestion-benchmark.js";

const near = (actual, expected, tolerance = 1e-8) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);

test("finite review batches reconcile the exact reference with measured service and censoring", () => {
  for (const seed of reviewBenchmarkSeeds) for (const regime of ["under-capacity", "saturated"]) {
    const row = fixedReviewQueueBenchmark(seed, regime);
    const expected = regime === "under-capacity" ?
      { completed: 4, unstarted: 0, inspectionHours: 4, waitingHours: 6, unfinishedHours: 0 } :
      { completed: 6, unstarted: 2, inspectionHours: 6, waitingHours: 333, unfinishedHours: 2 };
    for (const [field, value] of Object.entries(expected)) assert.equal(row.reference[field], value);
    assert.equal(row.twin.completed, expected.completed);
    assert.equal(row.twin.unstarted, expected.unstarted);
    assert.equal(row.twin.deliveredHours, expected.inspectionHours);
    assert.equal(row.twin.waitingHours, expected.waitingHours);
    assert.equal(row.twin.unfinishedHours, expected.unfinishedHours);
    near(row.twin.queueMean, expected.waitingHours / 168);
    assert.equal(row.portfolio.completed, expected.completed);
    assert.equal(row.portfolio.chargedHours, expected.inspectionHours);
    assert.equal(row.portfolio.uncharged, expected.unstarted);
    assert.equal(row.portfolio.unfinishedHours, expected.unfinishedHours);
    assert.equal(row.portfolio.inspectionHours, null);
    assert.equal(row.portfolio.waitingHours, null);
    assert.equal(row.portfolio.queueMean, null);
    assert.equal(row.native.requestedHours, row.requests);
    assert.equal(row.native.eligibleHours, 6);
    assert.equal(row.native.outstanding, row.requests - row.native.completed);
    assert.equal(row.native.outstanding, row.native.unstarted + row.native.assignedAtCutoff);
    near(row.native.unfinishedHours, row.requests - row.native.inspectionHours);
    assert.ok(row.native.reviewOccupationHours >= row.native.inspectionHours);
    assert.equal(row.native.residualHours, 0);
    assert.equal(row.native.clockDisagreementHours, 0);
    near(row.native.queueMean, row.native.waitingHours / 168);
  }
});

test("stationary aggregate control and overloaded queue conserve finite-window residence", () => {
  const stable = reviewBenchmarkSeeds.map(seed => stationaryReviewQueueBenchmark(seed, "stable"));
  const overloaded = reviewBenchmarkSeeds.map(seed => stationaryReviewQueueBenchmark(seed, "overloaded"));
  for (const row of [...stable, ...overloaded]) {
    near(row.queueArea, row.clippedResidence, 1e-7 * Math.max(1, row.queueArea));
    assert.equal(row.completed + row.censored, row.count - row.warmup);
    assert.ok(row.unstarted <= row.censored);
  }
  const mean = field => stable.reduce((sum, row) => sum + row[field], 0) / stable.length;
  assert.ok(Math.abs(mean("meanWait") - 1) <= .2);
  assert.ok(Math.abs(mean("meanSystem") - 2) <= .4);
  for (const row of overloaded) {
    assert.ok(row.terminalStock > row.midpointStock);
    assert.ok(row.terminalStock > row.count * .1);
  }
});
