import assert from "node:assert/strict";
import test from "node:test";
import { observableDefects, recordTestingEvidence } from "../src/engine/testing-model.js";
import {
  applyMergeToTesting, evaluateExploratoryReviewTesting, initializeTesting, inspectTestingDefect, produceTestingDefects, qualitySummary,
  saveTesting, testingSettings, testingSnapshot, verifyTestingRepairs,
} from "../src/engine/playbooks/testing.js";

function fixture() {
  const ctx = { seed: 2, now: 10, config: { testing: testingSettings() }, items: new Map(), roster: () => [] };
  initializeTesting(ctx);
  const p = {
    kind: "pull", key: "p", id: "p", regions: ["core"], revision: 0,
    bugs: [{ id: "b", type: "correctness", components: ["core"] }],
    resolved: [], repair: { attempts: [] },
  };
  produceTestingDefects(ctx, p);
  return { ctx, p, defect: ctx.testing.defects.get(p.key)[0] };
}

test("a review-only actor preserves native discoveries without creating test sessions or verification", () => {
  const { ctx, p, defect } = fixture();
  ctx.config.developers = { bob: { testingParticipation: false } };
  Object.assign(p.bugs[0], { found: "review", detectedBy: "bob" });
  p.repair.attempts.push({ repairId: "r", actorId: "alice", resultingRevision: 0,
    verificationStatus: "pending", resolvedDefectIds: [defect.id] });
  assert.equal(evaluateExploratoryReviewTesting(ctx, p, "bob", 1800), false);
  assert.equal(defect.confirmedAt, ctx.now);
  assert.equal(defect.evidence[0].channel, "review");
  assert.equal(ctx.testing.evaluatedReviewSessions.length, 0);
  assert.equal(ctx.testing.stats.engineeringHours, 0);
  assert.equal(p.repair.attempts[0].verificationStatus, "pending");
});

test("an ineligible or inconclusive verification cannot bypass the attempt and settle the defect", () => {
  const { ctx, p, defect } = fixture();
  const attempt = {
    actorId: "alice", repairId: "r", resultingRevision: 1, verificationStatus: "pending",
    sharedContextGroupId: "pair", resolvedDefectIds: [defect.id],
  };
  p.revision++;
  p.repair.attempts.push(attempt);
  p.resolved.push({ ...p.bugs.pop(), resolvedByRepairId: "r", resolvingRevision: 1, verificationStatus: "pending" });
  produceTestingDefects(ctx, p);
  const status = () => [attempt, p.resolved[0], ctx.testing.repairs[0], defect].map(d => d.verificationStatus);
  const review = { componentIds: ["core"], detectedDefectIds: [] };
  const suiteAssets = ctx.testing.assets;
  for (const [actor, options] of [
    ["alice", review],
    ["bob", { ...review, sharedContextGroupId: "pair" }],
    ["bob", { ...review, componentIds: ["ui"] }],
    ["bob", { componentIds: ["core"] }],
    ["CI", { conclusion: "success", suiteAssets: [] }],
    ["CI", { conclusion: "neutral", suiteAssets }],
    ["CI", { conclusion: "failure", suiteAssets, detectedDefectIds: ["unrelated"] }],
  ]) {
    verifyTestingRepairs(ctx, p, actor, "blocked", options);
    assert.deepEqual(status(), Array(4).fill("pending"));
  }
  verifyTestingRepairs(ctx, p, "bob", "independent", review);
  assert.deepEqual(status(), Array(4).fill("passed"));
  assert.equal(defect.verifiedByCheckId, "independent");
  verifyTestingRepairs(ctx, p, "carol", "later", { ...review, detectedDefectIds: [defect.id] });
  assert.equal(attempt.verificationCheckId, "independent");
});

test("resynchronizing an append-only repair history does not replay compacted latency samples after restore", () => {
  const { ctx, p } = fixture();
  p.repair.attempts = Array.from({ length: 513 }, (_, i) => ({
    repairId: `r:${i}`, actorId: "alice", at: i + 10, effortSeconds: i + 1, outcome: "resolved",
    verifiedAt: i + 20, verificationStatus: "passed",
  }));
  produceTestingDefects(ctx, p);
  const saved = JSON.parse(JSON.stringify(saveTesting(ctx.testing)));
  const restoredPull = JSON.parse(JSON.stringify(p));
  initializeTesting(ctx, saved);
  const before = saveTesting(ctx.testing);
  produceTestingDefects(ctx, restoredPull);
  assert.deepEqual(saveTesting(ctx.testing), before);
  assert.equal(ctx.testing.archivedTotals.verificationLatencyCount + ctx.testing.repairs.length, 513);
  assert.equal(ctx.testing.archivedTotals.repairLatencyCount + ctx.testing.repairs.length, 513);
});

test("pending attempts stay censored through compaction and a review of a different region", () => {
  const { ctx, p, defect } = fixture();
  ctx.config.developers = {};
  p.regions = ["ui", "core"];
  p.repair.attempts = Array.from({ length: 513 }, (_, i) => ({
    repairId: `r:${i}`, actorId: "alice", at: i ? 1 : null, outcome: "resolved", resultingRevision: 0,
    verificationStatus: "pending", resolvedDefectIds: [defect.id],
  }));
  produceTestingDefects(ctx, p);
  initializeTesting(ctx, saveTesting(ctx.testing));
  evaluateExploratoryReviewTesting(ctx, p, "bob", 120);
  assert.equal(qualitySummary(ctx).qualityMeasurements.censoring.pendingVerifications, 513);
  verifyTestingRepairs(ctx, p, "bob", "review", { componentIds: ["core"], detectedDefectIds: [] });
  assert.equal(qualitySummary(ctx).qualityMeasurements.censoring.pendingVerifications, 0);
  assert.equal(ctx.testing.archivedTotals.pendingVerifications, 0);
});

test("a known defect in another repository cannot reveal a hidden regression or its lineage", () => {
  const { ctx, p, defect } = fixture();
  const evidence = { strategy: "manual", actor: "alice", checkId: "run", confirmedAt: 10, observedAt: 10 };
  recordTestingEvidence(defect, evidence);
  const other = { ...p, repo: "fork", key: "fork/p", repair: { attempts: [] },
    bugs: [{ id: "b" }, { id: "known", parentDefectId: defect.id }] };
  produceTestingDefects(ctx, other);
  const [regression, known] = ctx.testing.defects.get(other.key);
  recordTestingEvidence(known, evidence);
  other.repair.attempts.push({
    repairId: "r", actorId: "alice", repositoryId: "fork", targetDefectIds: [known.id],
    introducedDefectIds: [regression.id], verificationStatus: "pending",
  });
  produceTestingDefects(ctx, other);
  const view = inspectTestingDefect(ctx, known.id);
  assert.equal(view.originDefectId, null);
  assert.deepEqual(view.introducedRegressions, []);
  assert.deepEqual(inspectTestingDefect(ctx, known.id, true).introducedRegressions, [defect.id]);
  assert.equal(testingSnapshot(ctx).confirmedDefects.find(d => d.id === known.id).originDefectId, null);
});

test("closing a suspected defect cannot disclose it through snapshots, linked repairs, or inspection", () => {
  const { ctx, p, defect } = fixture();
  recordTestingEvidence(defect, {
    strategy: "manual", channel: "manual", actor: "bob", checkId: "unconfirmed", observedAt: 10, confirmedAt: null,
  });
  assert.deepEqual(observableDefects([defect, { ...defect, status: "escaped" }]), []);
  p.bugs.push({ id: "known", type: "correctness", components: ["core"] });
  produceTestingDefects(ctx, p);
  const known = ctx.testing.defects.get(p.key)[1];
  recordTestingEvidence(known, {
    strategy: "manual", channel: "manual", actor: "bob", checkId: "confirmed", observedAt: 10, confirmedAt: 10,
  });
  p.repair.attempts.push({
    repairId: "r", actorId: "alice", verificationStatus: "pending",
    targetDefectIds: [known.id, defect.id], incompleteDefectIds: [defect.id], introducedDefectIds: [defect.id],
  });
  applyMergeToTesting(ctx, p, false);
  assert.deepEqual(observableDefects([defect]), []);
  assert.equal(inspectTestingDefect(ctx, defect.id), null);
  assert.equal(inspectTestingDefect(ctx, defect.id, true).status, "retired");
  const snap = testingSnapshot(ctx);
  const inspection = inspectTestingDefect(ctx, known.id);
  assert.deepEqual(snap.confirmedDefects.map(d => d.id), [known.id]);
  for (const view of [snap, inspection]) {
    assert.deepEqual(view.repairs[0].targetDefectIds, [known.id]);
    assert.equal(JSON.stringify(view).includes(defect.id), false);
  }
  assert.deepEqual(testingSnapshot(ctx, true).groundTruth.repairs[0].incompleteDefectIds, [defect.id]);
  assert.deepEqual(qualitySummary(ctx).qualityMeasurements, snap.qualityMeasurements);
});
