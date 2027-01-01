import assert from "node:assert/strict";
import test from "node:test";
import { adoptionObservation } from "../public/cracktro/studies/adoption-trial.js";
import { queueMetrics } from "../src/studies/adoption-queues.mjs";

const trial = (mask, horizon = "four-day", options = {}) => adoptionObservation(223, {
  mask, horizon, testingMode: "natural", verificationDemand: true, laborAccounting: true, defectLineage: true, ...options,
});

test("offered approval seats include unassigned work without imputing its duration", () => {
  const row = trial(1);
  const q = queueMetrics(row);
  assert.ok(Object.values(q).every(v => v === null || Number.isFinite(v)));
  assert.ok(q.unassignedSeats > 0 && q.partialAttempts > 0);
  assert.ok(q.eligibleRevisions >= q.offeredRevisions && q.offeredRevisions >= q.assignedRevisions);
  assert.equal(q.assignedSeats, row.attempts.filter(a => a.status === "right_censored").length);
  assert.equal(q.offeredSeats, q.assignedSeats + q.unassignedSeats + q.completedSeats +
    q.supersededSeats + q.withdrawnSeats);
  assert.equal(q.assignedQuoteHours, row.attempts.reduce((n, a) => n + a.demandSeconds, 0) / 3600);
  assert.equal(q.unassignedEffortHours, null);
  assert.ok(q.reviewerSaturation > q.reviewSaturation && q.reviewPreparationHours > 0);
  assert.ok(q.fragmentation > 1 && q.readyBurstiness > -1 && q.readyBurstiness < 1);
  assert.ok(q.reviewWaitingHours > q.onShiftWaitHours && q.unstartedReadyAgeHours > 0);
  assert.equal(q.netSeatsCleared, null);
  const noSetup = trial(1, "four-day", { noPreparation: true });
  assert.deepEqual(noSetup.demand, row.demand);
  assert.ok(noSetup.reviewBypasses.noPreparation > 0);
  assert.equal(row.reviewBypasses, undefined);
  const probe = queueMetrics(noSetup);
  assert.ok(probe.reviewPreparationHours < q.reviewPreparationHours && probe.reviewPreparationHours > 0);
  assert.throws(() => queueMetrics({ ...row, verificationDemand: null }), /Missing native/);
  row.verificationDemand.totals.unassignedSeats--;
  assert.throws(() => queueMetrics(row), /Unreconciled/);
});

test("drain holds four days of intake fixed and follows the original open seats separately from new reviews", () => {
  const start = trial(3), drain = trial(3, "seven-day-drain"), sustained = trial(3, "seven-day-exploratory");
  assert.deepEqual(drain.demand, [...start.demand, [], [], []]);
  assert.deepEqual(drain.inputs.demand, drain.demand);
  assert.deepEqual(sustained.demand.slice(0, 4), start.demand);
  assert.deepEqual(sustained.demand.slice(4).map(day => day.length), [4, 0, 0]);
  assert.equal(drain.values.qualifiedReviewerHours, sustained.values.qualifiedReviewerHours);
  for (const row of [drain, sustained]) {
    const q = queueMetrics(row);
    assert.equal(q.dayFourSeats, start.values.obligationEnd);
    assert.equal(q.dayFourSeats, q.dayFourSeatsCompleted + q.dayFourSeatsRemoved + q.dayFourSeatsRemaining);
    assert.equal(q.additionalSeats, q.offeredSeats - start.values.obligationArrived);
    assert.equal(q.netSeatsCleared, start.values.obligationEnd - q.cutoffCensoredSeats);
    assert.equal(q.additionalWaitHours, q.reviewWaitingHours - start.values.reviewWaitingHours);
  }
  const q = queueMetrics(drain);
  assert.ok(q.dayFourSeatsCompleted && q.dayFourSeatsRemoved && q.dayFourSeatsRemaining && q.additionalSeats);
  drain.verificationDemand.dayFour.carryOutcomes.pop();
  assert.throws(() => queueMetrics(drain), /day-four review carry/);
});
