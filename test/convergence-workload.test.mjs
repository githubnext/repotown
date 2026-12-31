import assert from "node:assert/strict";
import test from "node:test";
import { reviewCohort, reviewPanel, verifyReviewInputs, workingHours } from "../src/engine/convergence-workload.js";
import { fixedReviewTrial } from "../src/engine/convergence-review.js";
import { twinReviewService } from "../src/engine/enterprise-twin.js";

test("fixed factorial shares causal draws; exact bounded receipts distinguish repositories and demand", () => {
  const a = reviewPanel(7, "A"), d = reviewPanel(7, "D");
  assert.deepEqual(a.rows, d.rows.slice(0, a.rows.length));
  assert.equal(a.digest, d.digest);
  assert.notEqual(a.workloadDigest, d.workloadDigest);
  assert.throws(() => a.rows[0].sharedCauses.push("x"), TypeError);
  const row = a.rows[0], pair = [row, { ...row, repository: "enterprise/r2" }];
  verifyReviewInputs(pair, structuredClone(pair));
  assert.throws(() => verifyReviewInputs(pair, [row, row]), /Duplicate/);
  assert.throws(() => verifyReviewInputs([row], [{ ...row, verificationHours: 3 }]), /Unmatched/);
  assert.throws(() => verifyReviewInputs([], Array(65).fill(row)), /overflow/);
  assert.deepEqual(reviewCohort(7, 64).slice(0, 8), d.rows);
  assert.throws(() => reviewPanel(7, "endogenous"), /arm/);
});

test("working hours clip half-open shifts and do not convert a weekend into reviewer effort", () => {
  const { calendar } = reviewPanel(7, "A");
  assert.equal(workingHours(calendar, 9, 9.25), .25);
  assert.equal(workingHours(calendar, 15, 177), 0);
  assert.equal(workingHours(undefined, 4 * 24 + 16, 7 * 24 + 10), 2);
  assert.equal(workingHours(calendar, 0, 168), 6);
});

test("matched review service conserves qualified capacity and unfinished demand in each resolution", () => {
  for (const arm of "ABCD") {
    const { models, workloadDigest, requested, cutoff, partitioned } = fixedReviewTrial(7, arm);
    for (const { digest, values: v, receipts } of Object.values(models)) {
      assert.equal(digest, workloadDigest);
      assert.equal(v.eligibleHours, 6 * requested.reviewers);
      assert.equal(v.completed + v.outstanding, requested.admissions);
      assert.equal(v.requestedHours, v.unfinishedHours + v.deliveredHours);
      assert.ok(v.deliveredHours <= v.occupiedHours && v.occupiedHours <= v.eligibleHours);
      assert.equal(Object.values(receipts).filter(r => !r.complete).length, v.outstanding);
    }
    assert.equal(models.twin.values.completed, models.portfolio.values.completed);
    assert.equal(models.portfolio.values.waitingHours, null);
    if (partitioned) assert.equal(partitioned.reduce((n, p) => n + p.twin.eligibleHours, 0), 12);
    if (arm === "B") {
      const { values, receipts } = models.native;
      const wait = Object.values(receipts).reduce((n, r) => n + (r.start ?? cutoff) - 9, 0);
      assert.ok(Math.abs(values.waitingHours - wait) < 1e-8);
      assert.ok(values.waitingHours > values.occupiedHours);
      assert.ok(values.started > values.completed && values.outstanding > 0);
      assert.ok(models.native.authorBlockedHours > 0);
    }
  }
});

test("the twin carries partial effort across shifts, not weekend residence", () => {
  const job = { ready: 9, hours: 2 };
  const [first] = twinReviewService([job], 9, 10.5, 1);
  assert.equal(first.used, 1.5);
  assert.equal(job.hours, .5);
  const [last] = twinReviewService([job], 177, 183, 1);
  assert.equal(last.wallEnd, 177.5);
  assert.equal(job.hours, 0);
});
