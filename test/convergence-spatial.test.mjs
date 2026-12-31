import assert from "node:assert/strict";
import test from "node:test";
import { fixedReviewTrial, spatialTrial } from "../src/engine/convergence-review.js";
import { spatialReport } from "../src/studies/spatial.mjs";

const trial = spatialTrial(7, "D");

test("remote board replay is invariant to roads, lot order and briefing room; physical movement is not", () => {
  const { layouts: l, physical, remote } = trial;
  assert.ok(l.dispersed.roadLength > l.compact.roadLength);
  assert.deepEqual(l.reordered.pulls, l.compact.pulls.toReversed());
  assert.notDeepEqual(l.meeting.compact.room, l.meeting.alternate.room);
  assert.deepEqual(l.meeting.compact.pulls, l.meeting.alternate.pulls);
  assert.ok(l.meeting.attendeeSeconds > 0);
  for (const control of [l.dispersed, l.reordered, l.meeting.alternate]) assert.ok(control.exact);
  assert.ok(remote.presentationHours > 0 && !remote.physicalHours);
  assert.ok(physical.compact.physicalHours > 0);
  assert.ok(physical.dispersed.physicalHours > physical.compact.physicalHours);
  assert.ok(physical.dispersed.deliveredHours < physical.compact.deliveredHours);
});

test("shared repositories and fragmented reviews preserve the staffing and work budgets", () => {
  const { factors, multi, remote, coordination } = trial;
  assert.equal(multi.repositoriesServed, 2);
  assert.ok(multi.crossRepository > 0);
  assert.equal(multi.eligibleHours, remote.eligibleHours);
  assert.equal(coordination[0].completed, remote.completed);
  for (const sweep of [coordination, ...Object.values(factors)]) {
    for (const n of [0, 5, 15, 30, 60]) {
      const cell = sweep[n];
      assert.equal(cell.eligibleHours, remote.eligibleHours);
      assert.equal(cell.requestedHours, remote.requestedHours);
      assert.equal(cell.physicalHours, 0);
      assert.ok(cell.coordinationHours <= n * cell.transitions / 60);
      assert.ok(!n || cell.coordinationHours > 0);
    }
  }
  assert.equal(factors.fragmented[0].requested, remote.requestedHours);
  assert.equal(factors.dedicated[0].crossRepository, 0);
});

test("report pairs shift service with audited historical D and rejects invented remote completions", () => {
  const rows = [..."ABCD"].map(arm => ({ seed: 7, arm, fixed: fixedReviewTrial(7, arm),
    spatial: arm === "D" ? trial : spatialTrial(7, arm) }));
  const result = spatialReport(JSON.parse(JSON.stringify(rows)));
  const d = result.arms.D;
  assert.equal(d.historical.completed, rows[3].fixed.models.native.values.completed);
  assert.equal(d.spreadChange.delta, d.diagnostics.remote.spread - d.diagnostics.historical.spread);
  assert.equal(d.spreadChange.decision, "inconclusive");
  assert.equal(result.remote.metrics.completed.comparisons.length, 3);
  const response = s => s.coordination[30].completed - s.coordination[0].completed;
  assert.equal(d.coordination[30].minusZero.completed.delta, response(trial));
  assert.equal(result.coordination.interactions[30].highIntakeStaffing.completed.delta,
    response(trial) - response(rows[1].spatial));
  assert.equal(result.geography.exact, true);
  assert.equal(spatialReport([{ fixed: rows[0].fixed }]).status, "unsupported");
  const mismatch = structuredClone(rows);
  mismatch[3].spatial.layouts.meeting.alternate.exact = false;
  assert.deepEqual(spatialReport(mismatch).geography.failures, [{ seed: 7, layout: "meeting" }]);
  rows[0].spatial.work[0][3] += 1;
  assert.throws(() => spatialReport(rows), /review service|spatial receipts/);
});
