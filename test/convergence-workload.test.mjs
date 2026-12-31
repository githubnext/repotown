import assert from "node:assert/strict";
import test from "node:test";
import { reviewCohort, reviewPanel, verifyReviewInputs, workingHours } from "../src/engine/convergence-workload.js";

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
