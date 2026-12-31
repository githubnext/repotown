import assert from "node:assert/strict";
import test from "node:test";
import {
  assertEvidenceCapacity, evidenceForCheck, evidenceReceiptStatus, linkEvidenceInvestigation, restoreEvidenceReceipts,
} from "../src/engine/testing-evidence.js";
import { computeQualityMeasurements, createLatentDefect, recordTestingEvidence } from "../src/engine/testing-model.js";

const observation = i => ({
  strategy: "traditional-ci", actor: "CI", channel: "automated", checkId: `run:${(i * 13) % 4099}`, observedAt: i,
});
const restore = defect => createLatentDefect(JSON.parse(JSON.stringify(defect)));

test("out-of-order replay is exact across detail compaction, restore and late confirmations", () => {
  let d = createLatentDefect({ id: "d" });
  const original = { ...observation(1), evidenceId: "__proto__", provenance: { oracleId: "original" } };
  for (let i = 0; i < 1000; i++) {
    recordTestingEvidence(d, i === 1 ? original : observation(i));
    if ([63, 64, 255, 257, 999].includes(i)) {
      d = restore(d);
      const before = structuredClone(d);
      for (const j of [i, 2, 0, 1]) recordTestingEvidence(d, j === 1 ? original : observation(j));
      assert.deepEqual(d, before);
    }
  }
  const late = { ...original, observedAt: 1000, confirmedAt: 1001, provenance: { oracleId: "changed" } };
  assert.equal(evidenceReceiptStatus(d, original.evidenceId).retained, false);
  const archived = structuredClone(d);
  recordTestingEvidence(d, observation(1));
  recordTestingEvidence(d, { ...original, evidenceId: "alias" });
  assert.deepEqual(d, archived);
  assert.equal(recordTestingEvidence(d, late), true);
  assert.equal(d.confirmedDetectors[0].provenance.oracleId, "original");
  assert.equal(evidenceReceiptStatus(d, original.evidenceId).observedAt, 1);
  assert.equal(evidenceReceiptStatus(d, original.evidenceId).retained, true);
  assert.equal(recordTestingEvidence(d, { ...observation(0), confirmedAt: 1002 }), false);
  const other = { ...observation(2), confirmedAt: 1003, investigationId: "diagnosis" };
  assert.equal(recordTestingEvidence(d, other), false);
  d = restore(d);
  const before = structuredClone(d);
  for (const event of [other, late, original]) assert.equal(recordTestingEvidence(d, event), false);
  assert.deepEqual(d, before);
  assert.equal(d.firstConfirmationEvidenceId, original.evidenceId);
  assert.equal(d.confirmedAt, 1001);
  assert.equal(evidenceForCheck(d, other.checkId)[0].investigationId, "diagnosis");
  assert.equal(computeQualityMeasurements({ defects: [d], truth: true }).observations, 1000);
  assert.equal(computeQualityMeasurements({ defects: [d] }).observations, 3);
  for (let i = 1000; i < 1100; i++) recordTestingEvidence(d, observation(i));
  assert.equal(d.evidence.length, 64);
  assert.ok(d.evidence.some(row => row.evidenceId === original.evidenceId));
});

test("unconfirmed signals cannot evict a confirmed observation from the operator window", () => {
  const defect = createLatentDefect({ id: "d" });
  for (let i = 0; i < 2; i++) recordTestingEvidence(defect, { ...observation(i), confirmedAt: i });
  const visible = structuredClone(defect.evidence);
  for (let i = 2; i < 130; i++) recordTestingEvidence(defect, observation(i));
  assert.deepEqual(defect.evidence.filter(row => row.confirmedAt != null), visible);
});

test("tuple boundaries, explicit identities and investigation links survive archived lookup", () => {
  let d = createLatentDefect({ id: "d" });
  const events = [
    { ...observation(1), actor: "a:b", checkId: "c" },
    { ...observation(2), actor: "a", checkId: "b:c" },
    { ...observation(2), actor: "a", checkId: "b:c", assetId: "none" },
    { ...observation(3), evidenceId: "manual:3" },
  ];
  for (const event of events) recordTestingEvidence(d, event);
  const id = d.evidence[1].evidenceId;
  for (let i = 4; i < 150; i++) recordTestingEvidence(d, observation(i));
  assert.equal(evidenceForCheck(d, "b:c").length, 2);
  linkEvidenceInvestigation(d, id, "prior");
  assert.throws(() => recordTestingEvidence(d, { ...events[3], actor: "changed" }), /Conflicting/);
  assert.equal(recordTestingEvidence(d, { ...events[1], confirmedAt: 160 }), true);
  assert.equal(evidenceForCheck(d, "b:c").length, 2);
  d = restore(d);
  assert.equal(evidenceForCheck(d, "b:c").find(row => row.evidenceId === id).investigationId, "prior");
  const before = structuredClone(d);
  for (const event of events.reverse()) recordTestingEvidence(d, event);
  assert.deepEqual(d, before);
  d.codeRevision = "next";
  assert.equal(recordTestingEvidence(d, { evidenceId: "manual:3", confirmedAt: 200 }), false);
  assert.equal(evidenceReceiptStatus(d, "manual:3").confirmedAt, 200);
  assert.equal(evidenceReceiptStatus(d, "manual:3").retained, true);
  assert.equal(evidenceForCheck(d, observation(3).checkId)[0].revision, "rev:1");
});

test("the exact evidence budget rejects new work atomically but permits replay and promotion", () => {
  const d = createLatentDefect({ id: "d" });
  for (let i = 0; i < 4095; i++) recordTestingEvidence(d, observation(i));
  const last = { ...observation(4095), evidenceId: "last" };
  assert.throws(() => assertEvidenceCapacity(d, [last, observation(4096)]), /limit/);
  assertEvidenceCapacity(d, [last, last, observation(2)]);
  recordTestingEvidence(d, last);
  const before = structuredClone(d);
  assert.throws(() => recordTestingEvidence(d, observation(4096)), /limit/);
  assert.throws(() => recordTestingEvidence(d, { ...observation(1), actor: "" }), /identity/);
  assert.throws(() => recordTestingEvidence(d, { ...last, evidenceId: "" }), /identity/);
  assert.equal(recordTestingEvidence(d, last), false);
  assert.deepEqual(d, before);
  assert.equal(recordTestingEvidence(d, { ...observation(2), confirmedAt: 5000 }), true);
});

test("legacy row identities remain replayable but incomplete or inconsistent archives are rejected", () => {
  const d = createLatentDefect({ id: "d", codeRevision: "7" });
  recordTestingEvidence(d, observation(1));
  const legacyId = "d@7:automated:traditional-ci:none:CI:run:13:0";
  d.evidence[0].evidenceId = legacyId;
  restoreEvidenceReceipts(d);
  recordTestingEvidence(d, observation(1));
  assert.equal(d.evidence.length, 1);
  assert.equal(d.evidence[0].evidenceId, legacyId);
  assert.throws(() => restoreEvidenceReceipts({ ...d, archivedEvidenceCount: 4 }), /Unsupported historical/);
  assert.throws(() => restoreEvidenceReceipts({ ...d, seenEvidenceKeys: [legacyId, "lost"] }), /Unsupported historical/);
  assert.throws(() => restoreEvidenceReceipts({ ...d, evidence: [...d.evidence, ...d.evidence] }), /receipt/);
  assert.throws(() => restoreEvidenceReceipts({ ...d, archivedConfirmedEvidenceCount: 1 }), /confirmation count/);
});
