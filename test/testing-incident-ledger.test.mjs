import assert from "node:assert/strict";
import test from "node:test";
import { createTestingLedger } from "../src/engine/testing-model.js";
import { reconcileEconomics } from "../src/engine/economic-accounting.js";

const rates = { incidentBaseCost: 100, incidentSeverityCost: 20 };
const restore = ledger => createTestingLedger(rates, JSON.parse(JSON.stringify(ledger.snapshot())));

test("testing estimates survive restore without billing physical work or cash again", () => {
  const prices = { engineerHourlyCost: 50, opportunityMultiplier: .5 };
  const ledger = createTestingLedger(prices);
  ledger.chargeEngineeringHours("design", "design", 2, 1, true, { actorId: "dev" });
  const restored = createTestingLedger(prices, JSON.parse(JSON.stringify(ledger.snapshot())));
  const { quantities, currencies: { USD } } = reconcileEconomics([...ledger.transactions("app"), ...restored.transactions("app")]);
  assert.deepEqual(quantities, { estimatedHumanHours: 2 });
  assert.equal(USD.expenditure, 0);
  assert.equal(USD.laborValue, 100);
  assert.equal(USD.opportunityCost, 50);
});

test("incident base and marginal costs post once, whether the cause or incident is known first", () => {
  const ledger = createTestingLedger(rates);
  const defect = { incidentId: "first", defectId: "d", severity: 0.75 };
  const initial = ledger.chargeIncident(defect);
  assert.equal(initial.amount, 115);
  const replay = ledger.chargeIncident({ incidentId: "first" });
  assert.equal(replay.alreadyCharged, true);
  assert.equal(replay.entryId, initial.entryId);
  assert.equal(ledger.entriesFor({ incidentId: "first" }).length, 1);
  assert.equal(ledger.chargeIncident({ incidentId: "second" }).amount, 100);

  const resumed = restore(ledger);
  assert.equal(resumed.chargeIncident({ incidentId: "second" }).amount, 0);
  assert.equal(resumed.chargeIncident({ ...defect, incidentId: "second" }).amount, 15);
  assert.equal(resumed.chargeIncident({ ...defect, defectId: "other" }).amount, 15);
  assert.equal(resumed.chargeIncident(defect).amount, 0);
  assert.equal(resumed.entriesFor({ defectId: "d" }).length, 2);
  assert.equal(resumed.reconcile().deduplicatedIncidentEntries, 2);
  assert.equal(resumed.summary().incidentCost, 245);
  assert.deepEqual(restore(resumed).snapshot(), resumed.snapshot());
});

test("tuple identities isolate modeled liabilities, separator-bearing incident IDs and qualified defects", () => {
  const ledger = createTestingLedger(rates);
  const events = [
    { incidentId: "a:defect:b", defectId: "c" },
    { incidentId: "a", defectId: "b:defect:c" },
    { defectId: "a:defect:b:defect:c" },
    { defectId: "c" },
    { incidentId: "group", defectId: "repo-a/pr1", attribution: { valuation: "modeled-expected" } },
    { incidentId: "group", defectId: "repo-b/pr1", attribution: { valuation: "modeled-expected" } },
  ];
  for (const event of events) assert.equal(ledger.chargeIncident(event).alreadyCharged, false);
  const resumed = restore(ledger);
  for (const event of events) assert.equal(resumed.chargeIncident(event).alreadyCharged, true);
  assert.equal(resumed.entriesFor({ valuation: "realized-incident" }).length, 2);
  assert.deepEqual(resumed.incidentValuations(), { "modeled-expected": 340, "realized-incident": 220, unknown: 0 });
  assert.equal(resumed.reconcile({ avoidedIncidentCost: 50 }).totalExpenditureUsd, 560);
  assert.equal(resumed.summary({ avoidedIncidentCost: 50 }).incidentCost, 560);
});

test("compaction preserves distinct incident marginals, replay keys and valuation totals", () => {
  const ledger = createTestingLedger(rates);
  ledger.chargeIncident({ defectId: "d0" });
  for (let i = 0; i < 514; i++) ledger.chargeIncident({ incidentId: "shared", defectId: `d${i}` });
  const resumed = restore(ledger);
  assert.equal(resumed.entriesFor().length, 512);
  assert.equal(resumed.chargeIncident({ defectId: "d0" }).amount, 0);
  assert.equal(resumed.chargeIncident({ incidentId: "shared", defectId: "d1" }).amount, 0);
  assert.equal(resumed.chargeIncident({ incidentId: "shared", defectId: "new" }).amount, 10);
  const again = restore(resumed);
  assert.equal(again.reconcile().deduplicatedIncidentEntries, 514);
  assert.deepEqual(again.incidentValuations(), { "modeled-expected": 110, "realized-incident": 5250, unknown: 0 });
  const damaged = again.snapshot();
  delete damaged.archivedByValuation;
  assert.throws(() => createTestingLedger(rates, damaged), /incident archive/);
  const missingReceipt = again.snapshot();
  missingReceipt.chargedEntryIds.shift();
  assert.throws(() => createTestingLedger(rates, missingReceipt), /Invalid saved testing/);
});

test("invalid charges cannot reserve a base or bypass receipt checks; corrupt restores fail", () => {
  const ledger = createTestingLedger(rates);
  const event = { incidentId: "outage", defectId: "d" };
  const before = ledger.snapshot();
  assert.throws(() => ledger.chargeIncident({ ...event, attribution: { valuation: "other" } }), /valuation/);
  assert.throws(() => ledger.chargeIncident({ ...event, severity: NaN }), /incident cost/);
  assert.throws(() => ledger.charge("alternate", "incidentRemediation", 110, 0, event), /chargeIncident/);
  assert.deepEqual(ledger.snapshot(), before);
  assert.equal(ledger.chargeIncident(event).baseCharged, 100);
  const misclassified = ledger.snapshot();
  misclassified.timeline[0].manualCost = misclassified.timeline[0].incidentCost;
  misclassified.timeline[0].incidentCost = 0;
  assert.throws(() => createTestingLedger(rates, misclassified), /conservation/);
  for (const tamper of [
    saved => saved.chargedIncidentIds.push("outage"),
    saved => delete saved.chargedRemediationDefectIds,
    saved => saved.attributions[0].defectId = "other",
    saved => saved.attributions[0].baseCharged = 0,
    saved => saved.attributions[0].sharedBaseDeduplicated = true,
    saved => saved.attributions[0].valuation = "other",
    saved => saved.attributions = [],
  ]) {
    const saved = ledger.snapshot();
    tamper(saved);
    assert.throws(() => createTestingLedger(rates, saved), /Invalid saved testing/);
  }
});

test("historical incident receipts keep their replay scope without inventing a valuation or unknown IDs", () => {
  const ledger = createTestingLedger(rates);
  ledger.charge("legacy", "incidentRemediation", 110);
  const saved = ledger.snapshot();
  saved.chargedEntryIds = ["incident:outage:defect:d"];
  saved.chargedIncidentIds = ["outage"];
  saved.chargedRemediationDefectIds = ["d"];
  const resumed = restore(createTestingLedger(rates, saved));
  assert.equal(resumed.chargeIncident({ incidentId: "outage", defectId: "d" }).amount, 0);
  assert.equal(resumed.chargeIncident({ incidentId: "outage", defectId: "other" }).amount, 10);
  assert.deepEqual(resumed.incidentValuations(), { "modeled-expected": 0, "realized-incident": 10, unknown: 110 });

  const unknown = ledger.snapshot();
  unknown.chargedEntryIds = ["incident:p:bug:d:42"];
  const historical = restore(createTestingLedger(rates, unknown));
  assert.equal(historical.hasCharged("incident:p:bug:d:42"), true);
  assert.equal(historical.incidentValuations().unknown, 110);
  delete unknown.chargedEntryIds;
  const audit = restore(createTestingLedger(rates, unknown)).reconcile();
  assert.equal(audit.duplicateCharges, null);
  assert.equal(audit.entriesCharged, 1);
  assert.equal(audit.singleChargeConserved, false);
});
