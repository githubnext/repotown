import assert from "node:assert/strict";
import test from "node:test";
import { createDeveloperProfile } from "../src/engine/developer-model.js";
import { defectKey } from "../src/engine/defect-identity.js";
import {
  applyMergeToTesting,
  initializeTesting,
  inspectTestingDefect,
  inspectTestingIncident,
  notifyTestingIncident,
  produceTestingDefects,
  saveTesting,
  stepTestingOrganization,
  testingSettings,
  testingSnapshot,
} from "../src/engine/playbooks/testing.js";
import { recordTestingEvidence } from "../src/engine/testing-model.js";

function town(escapeValuationPolicy = undefined) {
  const roster = () => ["alice", "bob"];
  const ctx = {
    seed: 3, now: 10, items: new Map(), roster,
    org: { actors: new Map(roster().map(id => [id, { developerProfile: createDeveloperProfile(3, id) }])) },
    config: { developerModel: true, testing: testingSettings({
      escapeValuationPolicy, initialAssets: [{ id: "suite", componentIds: ["billing"] }],
    }) },
  };
  initializeTesting(ctx);
  return ctx;
}

function escape(ctx, id, repo = "default") {
  applyMergeToTesting(ctx, {
    kind: "pull", key: `${repo}/${id}`, repo, id, revision: 0, regions: ["billing"],
    identity: { engine: "copilot" }, resolved: [],
    bugs: [{ id: "b", type: "correctness", category: "functional", severity: 2, blocking: true, origin: 0 }],
  }, true);
  return { repositoryId: repo, changeId: id, defectId: `${id}:bug:b` };
}

function restore(ctx) {
  initializeTesting(ctx, JSON.parse(JSON.stringify(saveTesting(ctx.testing))));
}

test("hidden postings cannot reassign a visible shared base, evict known work or move its payback date", () => {
  function build(hidden) {
    const ctx = town();
    const p = {
      kind: "pull", key: "fix", id: "fix", revision: 0, regions: ["billing"], resolved: [],
      bugs: [{ id: "fixed", type: "correctness", origin: 0 }],
    };
    produceTestingDefects(ctx, p);
    const fixed = ctx.testing.defects.get(p.key)[0];
    recordTestingEvidence(fixed, { actor: "CI", strategy: "traditional-ci", checkId: "run", observedAt: 10, confirmedAt: 10 });
    fixed.testingDiscovery = true;
    ctx.testing.ledger.charge("compute", "compute", .04, 10, { checkId: "run", defectId: fixed.id });
    p.resolved.push({ ...p.bugs.pop(), verificationStatus: "passed" });
    applyMergeToTesting(ctx, p, true);
    ctx.now = 500;
    const shared = { ...p, id: "shared", key: "shared", resolved: [], testingSettled: false,
      bugs: (hidden ? ["hidden", "known"] : ["known"]).map(id => ({ id, type: "correctness", origin: 0 })) };
    produceTestingDefects(ctx, shared);
    const known = ctx.testing.defects.get(shared.key).at(-1);
    recordTestingEvidence(known, { actor: "CI", strategy: "traditional-ci", checkId: "confirm", observedAt: 500, confirmedAt: 500 });
    applyMergeToTesting(ctx, shared, true, { incidentId: "shared-model" });
    for (let i = 0; i < 513; i++) {
      ctx.now++;
      applyMergeToTesting(ctx, {
        ...shared, id: `p${i}`, key: `p${i}`, testingSettled: false,
        bugs: hidden ? [{ id: "b", type: "correctness", origin: 0 }] : [],
      }, true);
    }
    restore(ctx);
    ctx.now = 86400;
    stepTestingOrganization(ctx);
    return {
      public: testingSnapshot(ctx), known: inspectTestingDefect(ctx, known.id),
      fixed: inspectTestingDefect(ctx, fixed.id), decisions: ctx.testing.decisionsLog,
    };
  }
  const clean = build(false);
  assert.ok(clean.fixed && clean.known && clean.decisions.length);
  assert.deepEqual(build(true), clean);
});

test("a production symptom pays only the realized base; diagnosis, not suspicion, can teach an escape", () => {
  const ctx = town("realized-incident");
  const target = escape(ctx, "p");
  escape(ctx, "unrelated");
  const incidentId = "outage";
  const before = structuredClone(ctx.org.actors);
  const { incidentBaseCost, incidentSeverityCost } = ctx.testing.ledger.pricing;
  const input = { incidentId, severity: 0.1, participants: ["alice", "alice"] };
  notifyTestingIncident(ctx, input);
  const diagnosis = { ...input, defectRefs: [target], investigationId: "triage", evidenceIds: ["trace"] };
  notifyTestingIncident(ctx, { ...diagnosis, attributionStatus: "suspected", componentIds: ["billing"] });
  notifyTestingIncident(ctx, { ...diagnosis, attributionStatus: "rejected", investigationId: "retry" });
  assert.equal(JSON.stringify(inspectTestingIncident(ctx, incidentId)).includes(target.defectId), false);
  assert.equal(testingSnapshot(ctx).economics.incidentCost, incidentBaseCost);
  assert.equal(ctx.testing.beliefs.get("alice").escapedDefectsObserved, 0);
  assert.deepEqual(ctx.org.actors, before);
  const saved = saveTesting(ctx.testing);
  assert.throws(() => notifyTestingIncident(ctx, {
    ...diagnosis, attributionStatus: "confirmed", evidenceIds: [],
  }), /requires an investigation and evidence/);
  assert.deepEqual(saveTesting(ctx.testing), saved);
  restore(ctx);
  ctx.now += 60;
  const confirmed = { ...diagnosis, attributionStatus: "confirmed", investigationId: "root-cause" };
  assert.deepEqual(notifyTestingIncident(ctx, confirmed), {
    matchedDefectIds: [target.defectId], notifiedActors: ["alice"],
  });
  const incident = inspectTestingIncident(ctx, incidentId);
  assert.deepEqual(incident.attributionHistory.map(row => row.status), ["unknown", "suspected", "rejected", "confirmed"]);
  assert.equal(incident.attributionHistory.at(-1).supersedesInvestigationId, "retry");
  assert.equal(incident.severity, input.severity);
  const snapshot = testingSnapshot(ctx);
  assert.deepEqual(snapshot.confirmedDefects.map(d => d.id), [target.defectId]);
  const defect = snapshot.confirmedDefects[0];
  assert.equal(defect.evidence.at(-1).investigationId, "root-cause");
  assert.equal(incident.deduplicatedIncidentCost, incidentBaseCost + defect.severity * incidentSeverityCost);
  assert.equal(snapshot.economics.incidentCost, incident.deduplicatedIncidentCost);
  assert.equal(snapshot.economicReconciliation.physicalQuantities.investigationLaborHours, 0);
  assert.deepEqual(ctx.org.actors.get("bob"), before.get("bob"));
  const beliefs = ctx.org.actors.get("alice").developerProfile.beliefs;
  assert.ok(beliefs.agentReliability < before.get("alice").developerProfile.beliefs.agentReliability);

  incident.attributionHistory.at(-1).evidenceIds.push("mutated");
  assert.deepEqual(inspectTestingIncident(ctx, incidentId).evidenceIds, ["trace"]);
  notifyTestingIncident(ctx, { ...diagnosis, attributionStatus: "superseded", investigationId: "reopen" });
  assert.deepEqual(inspectTestingIncident(ctx, incidentId).defectIds, []);
  notifyTestingIncident(ctx, { ...confirmed, investigationId: "verified" });
  assert.equal(ctx.testing.beliefs.get("alice").escapedDefectsObserved, 1);
  assert.equal(beliefs.beliefEvidence.length, 1);
  assert.equal(testingSnapshot(ctx).economics.incidentCost, incident.deduplicatedIncidentCost);
  restore(ctx);
  const once = saveTesting(ctx.testing);
  notifyTestingIncident(ctx, confirmed);
  notifyTestingIncident(ctx, input);
  assert.deepEqual(saveTesting(ctx.testing), once);
});

test("free postings remain hidden and a diagnosis cannot cross the stated component scope", () => {
  const ctx = town();
  ctx.config.testing = testingSettings({ incidentRemediationCost: 0 });
  initializeTesting(ctx);
  const clean = testingSnapshot(ctx);
  const target = escape(ctx, "p");
  restore(ctx);
  assert.deepEqual(testingSnapshot(ctx).economics, clean.economics);
  assert.deepEqual(testingSnapshot(ctx).economicReconciliation, clean.economicReconciliation);
  const diagnosis = { incidentId: "incident", defectRefs: [target], status: "confirmed",
    investigationId: "audit", evidenceIds: ["trace"] };
  const before = saveTesting(ctx.testing);
  assert.throws(() => notifyTestingIncident(ctx, { ...diagnosis, componentIds: ["ui"] }), /scope/);
  assert.deepEqual(saveTesting(ctx.testing), before);
  notifyTestingIncident(ctx, { ...diagnosis, componentIds: ["billing"] });
  assert.equal(testingSnapshot(ctx).economics.entriesCharged, clean.economics.entriesCharged + 1);
  assert.equal(ctx.testing.hiddenEscapeStats.entries, 0);
});

test("historical compacted escapes support new evidence without fabricating a revision or cause", () => {
  const ctx = town();
  const { defectId } = escape(ctx, "p");
  const saved = structuredClone(saveTesting(ctx.testing));
  const d = saved.resolvedDefects.pop();
  delete saved.qualityStateVersion;
  saved.operationalEscapes = [[defectId, {
    id: defectId, severity: d.severity, affectedComponents: ["billing"], authorBom: false,
    remediationCostCharged: d.remediationCostCharged, introducedAt: d.introducedAt, confirmedAt: null,
  }]];
  saved.population.archivedEscaped++;
  saved.archivedTotals.undiscoveredEscapedDefects = 1;
  initializeTesting(ctx, saved);
  notifyTestingIncident(ctx, { incidentId: "symptom" });
  assert.equal(inspectTestingDefect(ctx, defectId), null);
  notifyTestingIncident(ctx, { incidentId: "diagnosed", defectIds: [defectId] });
  restore(ctx);
  const detail = inspectTestingDefect(ctx, defectId);
  assert.equal(detail.firstDiscovery.historicalAttributionUnknown, true);
  assert.equal(detail.originRevision, "historical-unknown");
  assert.deepEqual(detail.affectedComponents, ["billing"]);
});

test("repository-qualified diagnosis refuses ambiguous and partial matches before charging", () => {
  const ctx = town("realized-incident");
  const a = escape(ctx, "p", "a");
  const b = escape(ctx, "p", "b");
  restore(ctx);
  const before = saveTesting(ctx.testing);
  const incidentId = "shared";
  assert.throws(() => notifyTestingIncident(ctx, { incidentId, defectIds: [a.defectId] }), /unambiguous/);
  assert.throws(() => notifyTestingIncident(ctx, {
    incidentId, defectRefs: [a, { ...b, repositoryId: "missing" }],
  }), /unambiguous/);
  assert.deepEqual(saveTesting(ctx.testing), before);
  notifyTestingIncident(ctx, { incidentId, defectRefs: [a, a, b], broadcast: true });
  const incident = inspectTestingIncident(ctx, incidentId);
  assert.deepEqual(incident.defectRefs, [a, b]);
  assert.deepEqual(incident.notifiedActors, ctx.roster());
  const rows = ctx.testing.ledger.entriesFor({ incidentId });
  assert.deepEqual(rows.map(r => r.defectId), [defectKey(a), defectKey(b)]);
  assert.equal(rows.filter(r => r.baseCharged > 0).length, 1);
  assert.equal(rows.every(r => r.valuation === "realized-incident"), true);
  assert.equal(rows.reduce((total, r) => total + r.amount, 0), incident.deduplicatedIncidentCost);
  const evidence = testingSnapshot(ctx).confirmedDefects.map(d => d.evidence[0]);
  assert.equal(new Set(evidence.map(row => row.evidenceId)).size, 2);
  assert.ok(evidence.every(row => row.actorId === "production"));
});

test("retained and compacted escapes support distinct incidents without duplicating modeled exposure", () => {
  for (const policy of [undefined, "realized-incident"]) {
    const ctx = town(policy);
    const first = escape(ctx, "first");
    for (let i = 0; i < 512; i++) escape(ctx, `change-${i}`);
    const last = escape(ctx, "last");
    restore(ctx);
    assert.ok(ctx.testing.operationalEscapes.has(defectKey(first)));
    const original = testingSnapshot(ctx, true).economics.incidentCost;
    const defectIds = [first.defectId, last.defectId];
    const { incidentBaseCost, incidentSeverityCost } = ctx.testing.ledger.pricing;
    for (const incidentId of ["one", "two"]) {
      const report = { incidentId, defectIds, participants: ["bob"] };
      assert.deepEqual(notifyTestingIncident(ctx, report).matchedDefectIds, defectIds);
      assert.deepEqual(notifyTestingIncident(ctx, report), { matchedDefectIds: defectIds, notifiedActors: [] });
      restore(ctx);
      const snapshot = testingSnapshot(ctx);
      const count = incidentId === "one" ? 1 : 2;
      assert.equal(snapshot.confirmedDefects.length, 2);
      assert.ok(snapshot.confirmedDefects.every(d => d.evidence.length === count));
      assert.equal(ctx.testing.beliefs.get("bob").escapedDefectsObserved, count);
      const marginal = snapshot.confirmedDefects.reduce((sum, d) => sum + d.severity * incidentSeverityCost, 0);
      assert.equal(snapshot.economics.incidentCost, policy === "realized-incident"
        ? count * (incidentBaseCost + marginal) : 2 * incidentBaseCost + marginal);
      if (!policy) assert.equal(testingSnapshot(ctx, true).economics.incidentCost, original);
      assert.equal(snapshot.economicReconciliation.conserved, true);
    }
  }
});

test("archived incident receipts outlive detail and reject late diagnosis without another charge", () => {
  const ctx = town("realized-incident");
  const target = escape(ctx, "p");
  const first = { incidentId: "incident:0" };
  for (let i = 0; i < 2050; i++) notifyTestingIncident(ctx, { incidentId: `incident:${i}` });
  restore(ctx);
  assert.equal(inspectTestingIncident(ctx, first.incidentId), null);
  const before = saveTesting(ctx.testing);
  notifyTestingIncident(ctx, first);
  assert.throws(() => notifyTestingIncident(ctx, {
    ...first, defectRefs: [target], investigationId: "late", evidenceIds: ["trace"],
  }), /unsupported.*archived/);
  assert.deepEqual(saveTesting(ctx.testing), before);
  const truncated = structuredClone(before);
  delete truncated.qualityStateVersion;
  truncated.notifiedIncidentIds = truncated.notifiedIncidentIds.slice(-2048);
  assert.throws(() => initializeTesting(ctx, truncated), /incomplete incident receipts/);
  assert.deepEqual(saveTesting(ctx.testing), before);
});

test("late-created defects and attribution overflow are rejected before any partial disclosure", () => {
  const ctx = town("realized-incident");
  const old = escape(ctx, "old");
  const incidentId = "outage";
  notifyTestingIncident(ctx, { incidentId });
  ctx.now++;
  const later = escape(ctx, "later");
  const before = saveTesting(ctx.testing);
  assert.throws(() => notifyTestingIncident(ctx, { incidentId, defectRefs: [old, later] }), /predates/);
  assert.deepEqual(saveTesting(ctx.testing), before);
  const investigate = i => notifyTestingIncident(ctx, {
    incidentId, status: "suspected", investigationId: `inv:${i}`, evidenceIds: [`trace:${i}`],
  });
  for (let i = 1; i < 64; i++) investigate(i);
  restore(ctx);
  const full = saveTesting(ctx.testing);
  investigate(1);
  assert.throws(() => investigate(64), /attribution history limit/);
  assert.deepEqual(saveTesting(ctx.testing), full);
});
