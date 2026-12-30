import assert from "node:assert/strict";
import test from "node:test";

import {
  computeTestingMetrics,
  createLatentDefect,
  createTestingLedger,
  recordTestingEvidence,
} from "../src/engine/testing-model.js";
import { initializeTesting, saveTesting, testingSettings } from "../src/engine/playbooks/testing.js";

test("testing economics separate engineering effort, incident costs and avoided benefits", () => {
  const ledger = createTestingLedger({ engineerHourlyCost: 100, opportunityMultiplier: 0.5 });
  ledger.chargeEngineeringHours("design", "design", 2, 0);
  ledger.chargeEngineeringHours("triage", "triage", 1, 1, false);
  ledger.charge("compute", "compute", 50, 1);
  ledger.charge("incident", "incidentRemediation", 200, 1);

  const summary = ledger.summary({
    avoidedIncidentCost: 900,
    automatedAvoidedIncidentCost: 600,
    uniqueConfirmedDefects: 1,
  });
  assert.equal(ledger.checkConservation(), true);
  assert.equal(summary.manualTotal, 300);
  assert.equal(summary.automatedTotal, 150);
  assert.equal(summary.testingCost, 450);
  assert.equal(summary.incidentCost, 200);
  assert.equal(summary.lifetimeOwnershipCost, 650);
  assert.equal(summary.netBenefit, 450);
  assert.equal(summary.roi, 1);
  assert.equal(summary.automationRoi, 3);

  const defect = createLatentDefect({ id: "d", status: "confirmed" });
  const metrics = computeTestingMetrics({
    defects: [defect],
    ledgerSummary: summary,
    allocationHours: { design: 2, triage: 1 },
  });
  assert.equal(metrics.efficiency.defectsPerEngineeringHour, 1 / 3);
  assert.equal(metrics.efficiency.costPerDiscovery, 450);

  const proportional = ledger.summary({ avoidedIncidentCost: 900 });
  assert.equal(proportional.automatedAvoidedIncidentCost, 300);
  assert.equal(proportional.automationRoi, 1);
});

test("ledger restore preserves charged IDs and rejects duplicate charges across round trips", () => {
  const ledger = createTestingLedger();
  ledger.charge("run-1", "compute", 10, 0);
  const restored = createTestingLedger({}, JSON.parse(JSON.stringify(ledger.snapshot())));
  assert.equal(restored.checkConservation(), true);
  assert.equal(restored.hasCharged("run-1"), true);
  assert.throws(() => restored.charge("run-1", "compute", 10, 1), /Duplicate testing cost charge/);
  restored.charge("run-2", "compute", 5, 1);
  const again = createTestingLedger({}, restored.snapshot());
  assert.throws(() => again.charge("run-1", "compute", 10), /Duplicate testing cost charge/);
  assert.throws(() => again.charge("run-2", "compute", 5), /Duplicate testing cost charge/);
  assert.equal(again.summary().testingCost, 15);
  assert.equal(again.summary().entriesCharged, 2);
  assert.equal(again.checkConservation(), true);
});

test("legacy ledgers retain totals and count while recording subsequently charged IDs", () => {
  const ledger = createTestingLedger();
  ledger.charge("unknown-old-id", "compute", 10, 0);
  const legacy = ledger.snapshot();
  delete legacy.chargedEntryIds;
  const restored = createTestingLedger({}, legacy);
  assert.equal(restored.summary().testingCost, 10);
  assert.equal(restored.summary().entriesCharged, 1);
  restored.charge("new-id", "compute", 5, 1);
  const again = createTestingLedger({}, restored.snapshot());
  assert.equal(again.hasCharged("unknown-old-id"), false);
  assert.equal(again.hasCharged("new-id"), true);
  assert.throws(() => again.charge("new-id", "compute", 5), /Duplicate testing cost charge/);
  assert.equal(again.summary().testingCost, 15);
  assert.equal(again.summary().entriesCharged, 2);
  assert.equal(again.checkConservation(), true);
});

test("testing state save and restore retains ledger charge identities", () => {
  const ctx = { config: { testing: testingSettings({ defaultStrategy: "exploratory" }) },
    now: 0, items: new Map(), roster: () => [] };
  initializeTesting(ctx);
  ctx.testing.ledger.charge("check-1", "compute", 10, 0);
  const saved = JSON.parse(JSON.stringify(saveTesting(ctx.testing)));
  initializeTesting(ctx, saved);
  assert.equal(ctx.testing.ledger.hasCharged("check-1"), true);
  assert.throws(() => ctx.testing.ledger.charge("check-1", "compute", 10), /Duplicate testing cost charge/);
  ctx.testing.ledger.charge("check-2", "compute", 5);
  assert.equal(ctx.testing.ledger.summary().testingCost, 15);
  assert.equal(ctx.testing.ledger.summary().entriesCharged, 2);
  assert.equal(ctx.testing.ledger.checkConservation(), true);

  delete saved.ledger.chargedEntryIds;
  initializeTesting(ctx, saved);
  assert.equal(ctx.testing.ledger.summary().testingCost, 10);
  assert.equal(ctx.testing.ledger.summary().entriesCharged, 1);
});

test("ledger rejects malformed persisted charge identities", () => {
  const saved = createTestingLedger().snapshot();
  for (const chargedEntryIds of [null, ["", "valid"], ["duplicate", "duplicate"], ["unaccounted"]]) {
    assert.throws(() => createTestingLedger({}, { ...saved, chargedEntryIds }), /Invalid saved testing charge IDs/);
  }
});

test("repeated observations preserve detector identity and confirm a defect only once", () => {
  const defect = createLatentDefect({ id: "d", codeRevision: "7" });
  const event = {
    strategy: "traditional-ci", actor: "CI", channel: "automated",
    checkId: "check-1", assetId: "asset-1", observedAt: 2,
  };
  assert.equal(recordTestingEvidence(defect, event), false);
  assert.equal(defect.status, "suspected");
  assert.equal(recordTestingEvidence(defect, { ...event, observedAt: 3, confirmedAt: 3 }), true);
  assert.equal(recordTestingEvidence(defect, { ...event, observedAt: 4, confirmedAt: 4 }), false);
  assert.equal(defect.evidence.length, 1);
  assert.equal(defect.evidence[0].revision, 7);
  assert.equal(defect.evidence[0].observedAt, 2);
  assert.equal(defect.evidence[0].confirmedAt, 3);
  assert.equal(defect.firstObservedAt, 2);
  assert.equal(defect.confirmedAt, 3);
  assert.equal(defect.status, "confirmed");

  assert.equal(recordTestingEvidence(defect, {
    ...event, strategy: "exploratory", actor: "tester", checkId: "session-1",
    assetId: null, observedAt: 5, confirmedAt: 5,
  }), false);
  assert.deepEqual(defect.discoveredBy, ["traditional-ci", "exploratory"]);
  assert.equal(defect.evidence.length, 2);
  defect.codeRevision = "8";
  assert.equal(recordTestingEvidence(defect, { ...event, observedAt: 6, confirmedAt: 6 }), false);
  assert.equal(defect.evidence.length, 3);
  assert.equal(defect.evidence[2].revision, 8);
  assert.equal(defect.confirmedAt, 3);
});

test("evidence identity includes check, strategy, asset and actor, but not channel", () => {
  const defect = createLatentDefect({ id: "d", codeRevision: "rev:1" });
  const event = {
    strategy: "traditional-ci", actor: "CI", channel: "automated",
    checkId: "check-1", assetId: "asset-1", observedAt: 1,
  };
  recordTestingEvidence(defect, event);
  recordTestingEvidence(defect, { ...event, channel: "manual" });
  assert.equal(defect.evidence.length, 1);
  assert.equal(defect.evidence[0].channel, "automated");
  for (const change of [
    { checkId: "check-2" },
    { strategy: "property-based" },
    { assetId: "asset-2" },
    { actor: "tester" },
  ]) recordTestingEvidence(defect, { ...event, ...change });
  assert.equal(defect.evidence.length, 5);
  assert.ok(defect.evidence.every(row => row.revision === "rev:1"));
});
