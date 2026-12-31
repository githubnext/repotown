import assert from "node:assert/strict";
import test from "node:test";
import { verificationTrial } from "../public/cracktro/studies/convergence-verification.js";
import studyH from "../spec/empirical/verification-paradox-study-h.json" with { type: "json" };
import equalEffort from "../spec/empirical/verification-paradox-equal-effort.json" with { type: "json" };

function compareArchive({ values }, archive, arm) {
  const { metrics } = archive.trials.find(row => row.seed === 223 && row.arm === arm);
  for (const [key, expected] of Object.entries(metrics)) assert.equal(values[key], expected, `${arm}: ${key}`);
}

test("native factorial matches Study H intake, not realized submissions, and balances both ledgers", () => {
  const rows = [..."ABCD"].map(arm => verificationTrial(223, arm));
  const [manual, access, staffed, both] = rows;
  compareArchive(manual, studyH, "manual");
  compareArchive(access, studyH, "delegated");
  assert.notEqual(manual.values.submissions, access.values.submissions);
  assert.equal(manual.values.agentSubmissions, 0);
  assert.ok(access.values.agentSubmissions > 0 && access.values.agentSubmissions < access.values.submissions);
  assert.ok(access.values.authorIdleHours > 0 && access.values.competingAssignmentHours > 0);
  assert.ok(access.values.reviewRequests > access.values.reviewEvents);
  assert.ok(access.values.reviewEvents > access.values.obligationCompleted);
  assert.ok(access.values.reviewServiceOccupationHours > access.values.reviewInspectionHours);
  assert.ok(access.values.reviewDiscoveries > 0 && access.values.independentConfirmations === 0);
  for (const { matchedInputs, effective, values: v } of rows) {
    assert.deepEqual(matchedInputs, manual.matchedInputs);
    assert.deepEqual(effective.authors, manual.effective.authors);
    assert.deepEqual(effective.repairerIds, manual.effective.repairerIds);
    assert.ok(effective.reviewerIds.every(id => !effective.authors.includes(id)));
    assert.equal(v.authorReviewEvents, 0);
    assert.equal(v.arrivals, v.unfinishedDemand + v.merges);
    assert.equal(v.scheduledAuthorHours, manual.values.scheduledAuthorHours);
    assert.ok(Math.abs(v.scheduledHours - v.occupiedHours - v.blockedHours - v.idleHours) < 1e-9);
    assert.equal(v.accountingResidualHours, 0);
    assert.equal(v.obligationEnd, v.obligationStart + v.obligationArrived -
      v.obligationCompleted - v.obligationWithdrawn - v.obligationSuperseded);
    assert.equal(v.obligationResidual, 0);
    assert.equal(v.cleanMerges + v.defectiveMerges, v.merges);
    assert.equal(v.expenditurePerCleanMergeUsd, v.totalExpenditureUsd / v.cleanMerges);
    assert.ok(Object.values(v).every(x => x === null || Number.isFinite(x)));
  }
  for (const [baseline, extra] of [[manual, staffed], [access, both]]) {
    assert.deepEqual(extra.effective.delegateIds, baseline.effective.delegateIds);
    assert.ok(extra.values.scheduledReviewerHours > baseline.values.scheduledReviewerHours);
  }
  const { authorReview, reviewEffort, runnerSlots } = access.probes;
  compareArchive(reviewEffort, equalEffort, "delegated");
  assert.ok(authorReview.values.authorReviewEvents > 0);
  assert.equal(authorReview.values.scheduledHours, access.values.scheduledHours);
  assert.ok(runnerSlots.values.ciWaitHours > access.values.ciWaitHours);
  for (const [key, probe] of Object.entries(access.probes)) {
    const reference = key === "independentSpecifications" ? access.probes.strategy : access;
    assert.deepEqual(Object.keys(probe.requested).filter(k => probe.requested[k] !== reference.requested[k]), [key]);
  }
  assert.deepEqual(access.probes.specialist.effective.reviewerDomains.eli, ["api"]);
  assert.equal(access.probes.strategy.effective.strategy, "ai-generated");
  assert.equal(access.probes.independentSpecifications.effective.independentSpecifications, true);
});

test("a native probe with no clean delivery has no cost per clean merge", () => {
  const { values } = verificationTrial(9, "B").probes.reviewEffort;
  assert.equal(values.cleanMerges, 0);
  assert.ok(values.totalExpenditureUsd > 0);
  assert.equal(values.expenditurePerCleanMergeUsd, null);
});

test("extra Study H residents can invest in testing as well as reviewing", () => {
  const { values } = verificationTrial(73, "D");
  assert.equal(values.extraPeerAutomationDecisions, 3);
  assert.equal(values.automationHours, 7);
});
