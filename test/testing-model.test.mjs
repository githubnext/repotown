import assert from "node:assert/strict";
import test from "node:test";

import {
  computeTestingMetrics,
  createLatentDefect,
  createTestingLedger,
  evaluateConditionalDetection,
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

test("counterfactual avoided value does not change conserved ledger expenditure", () => {
  const ledger = createTestingLedger({ engineerHourlyCost: 80, opportunityMultiplier: 0.25 });
  ledger.chargeEngineeringHours("design-1", "design", 2, 3);
  ledger.charge("incident-1", "incidentRemediation", 30, 3);
  const before = ledger.snapshot();

  const withAvoidedValue = ledger.summary({ avoidedIncidentCost: 300 });
  assert.equal(withAvoidedValue.manualTotal, 200);
  assert.equal(withAvoidedValue.testingCost, 200);
  assert.equal(withAvoidedValue.incidentCost, 30);
  assert.equal(withAvoidedValue.lifetimeOwnershipCost, 230);
  assert.equal(withAvoidedValue.netBenefit, 100);
  assert.equal(withAvoidedValue.entriesCharged, 2);

  const withoutAvoidedValue = ledger.summary();
  assert.equal(withoutAvoidedValue.netBenefit, -200);
  assert.equal(withoutAvoidedValue.testingCost, withAvoidedValue.testingCost);
  assert.equal(withoutAvoidedValue.lifetimeOwnershipCost, withAvoidedValue.lifetimeOwnershipCost);
  assert.equal(withoutAvoidedValue.entriesCharged, withAvoidedValue.entriesCharged);
  assert.deepEqual(ledger.snapshot(), before);
  assert.equal(ledger.checkConservation(), true);
});

test("sparse testing timelines measure break-even on uncharged ticks by measurement version", () => {
  const v1 = createTestingLedger({}, null, 1);
  v1.charge("implementation", "implementation", 100, 0);
  v1.charge("late-compute", "compute", 50, 4);

  const v2 = createTestingLedger({}, null, 2);
  v2.charge("implementation", "implementation", 100, 0);
  v2.charge("late-compute", "compute", 50, 4);

  const summaryV1 = v1.summary({ avoidedIncidentCost: 400, automatedAvoidedIncidentCost: 400 });
  const summaryV2 = v2.summary({ avoidedIncidentCost: 400, automatedAvoidedIncidentCost: 400 });
  assert.equal(Object.hasOwn(summaryV1, "measurementVersion"), false);
  assert.equal(Object.hasOwn(v1.snapshot(), "measurementVersion"), false);
  assert.equal(summaryV2.measurementVersion, 2);
  assert.equal(summaryV1.realizedBreakEvenTick, 4);
  assert.equal(summaryV2.realizedBreakEvenTick, 1);

  const restoredV2 = createTestingLedger({}, JSON.parse(JSON.stringify(v2.snapshot())));
  assert.equal(restoredV2.summary({ automatedAvoidedIncidentCost: 400 }).measurementVersion, 2);
  assert.equal(restoredV2.summary({ automatedAvoidedIncidentCost: 400 }).realizedBreakEvenTick, 1);
});

test("v2 break-even solves sparse intervals without horizon-sized work", () => {
  const ledger = createTestingLedger({}, null, 2);
  ledger.charge("implementation", "implementation", 100, 0);
  ledger.charge("late-charge", "compute", 1000, 1_000_000_000_000);
  assert.equal(ledger.summary({ automatedAvoidedIncidentCost: 200 }).realizedBreakEvenTick, 500_000_000_000);
  assert.equal(ledger.summary({ automatedAvoidedIncidentCost: 0 }).realizedBreakEvenTick, -1);
  assert.equal(ledger.summary({ automatedAvoidedIncidentCost: Number.MIN_VALUE }).realizedBreakEvenTick, -1);

  const restored = createTestingLedger({}, JSON.parse(JSON.stringify(ledger.snapshot())));
  assert.equal(restored.summary({ automatedAvoidedIncidentCost: 200 }).realizedBreakEvenTick, 500_000_000_000);
  assert.throws(() => createTestingLedger({}, ledger.snapshot(), 1), /Conflicting.*version/);
  const legacy = createTestingLedger().snapshot();
  assert.throws(() => createTestingLedger({}, legacy, 2), /Conflicting.*version/);
});

test("v2 break-even keeps exact crossings before a later charge despite floating-point quotient rounding", () => {
  for (const scale of [1, 2 ** 1018, Number.MIN_VALUE]) {
    const ledger = createTestingLedger({}, null, 2);
    ledger.charge("implementation", "implementation", 7 * scale, 0);
    ledger.charge("next-charge", "compute", 30 * scale, 7);
    ledger.charge("last-tick", "compute", 0, 24);
    const summary = ledger.summary({ automatedAvoidedIncidentCost: 25 * scale });
    assert.equal(summary.realizedBreakEvenTick, 6);
    assert.equal(summary.projectedBreakEvenTick, 6);
    const restored = createTestingLedger({}, JSON.parse(JSON.stringify(ledger.snapshot())));
    assert.equal(restored.summary({ automatedAvoidedIncidentCost: 25 * scale }).realizedBreakEvenTick, 6);
  }
  for (const [cost, expected] of [[7 - Number.EPSILON * 4, 6], [7 + Number.EPSILON * 4, -1]]) {
    const ledger = createTestingLedger({}, null, 2);
    ledger.charge("implementation", "implementation", cost, 0);
    ledger.charge("next-charge", "compute", 30, 7);
    ledger.charge("last-tick", "compute", 0, 24);
    assert.equal(ledger.summary({ automatedAvoidedIncidentCost: 25 }).realizedBreakEvenTick, expected);
  }
});

test("v2 rejects invalid numeric inputs and unsupported measurement versions", () => {
  for (const version of [0, 3, NaN, Infinity, null]) {
    assert.throws(() => createTestingLedger({}, null, version), /measurement version/);
    assert.throws(() => createTestingLedger({}, { ...createTestingLedger().snapshot(), measurementVersion: version }), /measurement version/);
  }
  const ledger = createTestingLedger({}, null, 2);
  for (const tick of [-1, 0.5, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => ledger.charge("invalid", "implementation", 10, tick), /ledger tick/);
    const saved = createTestingLedger({}, null, 2).snapshot();
    saved.timeline.push({ tick, manualCost: 0, automatedCost: 0, incidentCost: 0, uniqueDefects: 0 });
    assert.throws(() => createTestingLedger({}, saved), /ledger tick/);
  }
  for (const amount of [-1, NaN, Infinity, -Infinity, null]) {
    assert.throws(() => ledger.summary({ automatedAvoidedIncidentCost: amount }), /avoided incident cost/);
    assert.throws(() => ledger.summary({ avoidedIncidentCost: amount }), /avoided incident cost/);
  }
  assert.equal(ledger.summary().realizedBreakEvenTick, -1);
  ledger.charge("implementation", "implementation", 1, 0);
  ledger.charge("later", "compute", 1, 1);
  assert.equal(ledger.summary({ automatedAvoidedIncidentCost: 2 }).realizedBreakEvenTick, 0);
  assert.equal(ledger.summary({ automatedAvoidedIncidentCost: 1 }).realizedBreakEvenTick, -1);

  const tiny = createTestingLedger({}, null, 2);
  tiny.charge("tiny-implementation", "implementation", Number.MIN_VALUE, 0);
  tiny.charge("last-tick", "compute", 0, 1);
  assert.equal(tiny.summary({ automatedAvoidedIncidentCost: Number.MIN_VALUE }).realizedBreakEvenTick, 1);

  const huge = createTestingLedger({}, null, 2);
  huge.charge("huge-implementation", "implementation", Number.MAX_VALUE, 0);
  assert.throws(() => huge.charge("overflow", "compute", Number.MAX_VALUE, 1), /cost overflow/);
  const corrupt = huge.snapshot();
  corrupt.categories.compute = Number.MAX_VALUE;
  corrupt.timeline[0].automatedCost = Infinity;
  assert.throws(() => createTestingLedger({}, corrupt), /Invalid saved testing timeline/);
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

test("evidence identity includes check, channel, attempt, strategy, asset and actor while deduplicating repeats", () => {
  const defect = createLatentDefect({ id: "d", codeRevision: "rev:1" });
  const event = {
    strategy: "traditional-ci", actor: "CI", channel: "automated",
    checkId: "check-1", assetId: "asset-1", attempt: 0, observedAt: 1,
  };
  recordTestingEvidence(defect, event);
  recordTestingEvidence(defect, { ...event });
  assert.equal(defect.evidence.length, 1);
  assert.equal(defect.evidence[0].channel, "automated");
  assert.equal(defect.evidence[0].outcome, "observed");
  assert.equal(typeof defect.evidence[0].evidenceId, "string");

  // Upgrading the same observation from observed to confirmed updates in place.
  assert.equal(recordTestingEvidence(defect, { ...event, confirmedAt: 2 }), true);
  assert.equal(defect.evidence.length, 1);
  assert.equal(defect.evidence[0].confirmedAt, 2);
  assert.equal(defect.evidence[0].outcome, "confirmed");

  for (const change of [
    { channel: "manual" },
    { attempt: 1 },
    { checkId: "check-2" },
    { strategy: "property-based" },
    { assetId: "asset-2" },
    { actor: "tester" },
  ]) recordTestingEvidence(defect, { ...event, ...change });
  assert.equal(defect.evidence.length, 7);
  assert.ok(defect.evidence.every(row => row.revision === "rev:1"));
});

test("conditional detection enforces stage ordering and exact zero-reachability / zero-oracle boundaries", () => {
  const defect = createLatentDefect({
    id: "d-cond",
    discoverability: {
      category: "functional-logic",
      affectedComponents: ["auth"],
      reproducibility: 0.9,
      observability: 0.8,
      triggerComplexity: 0.4,
      domainKnowledgeRequired: 0.5,
      specificationAmbiguity: 0.4,
      regression: false,
    },
  });
  for (const strategy of ["traditional-ci", "property-based", "exploratory", "ai-generated", "agentic-exploratory"]) {
    const res = evaluateConditionalDetection(defect, { seed: 42, strategy, componentIds: ["auth"] });
    assert.ok(res.pTrigger >= res.pObserved && res.pObserved >= res.pDetect);
    assert.ok(!res.detected || res.observed);
    assert.ok(!res.observed || res.triggered);

    const zeroReach = evaluateConditionalDetection(defect, { seed: 42, strategy, componentIds: ["billing"] });
    assert.equal(zeroReach.pTrigger, 0);
    assert.equal(zeroReach.triggered, false);

    const zeroOracle = evaluateConditionalDetection(defect, { seed: 42, strategy, componentIds: ["auth"], oracleQuality: 0 });
    assert.equal(zeroOracle.pRecognizeGivenObserve, 0);
    assert.equal(zeroOracle.pDetect, 0);
    assert.equal(zeroOracle.detected, false);
  }
});
