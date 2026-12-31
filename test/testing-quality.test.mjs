import assert from "node:assert/strict";
import test from "node:test";

import { findDefects, revise } from "../src/engine/playbooks/quality.js";
import { indexNativeDefects, projectDefectLifecycle, resolveNativeDefect } from "../src/engine/defect-identity.js";
import { sanitizeTestingState } from "../src/engine/clover.js";
import {
  DEVELOPER_ROLES,
  createDeveloperProfile,
  developerLayers,
  recordCompletedDeveloperTask,
  recordDeveloperBeliefEvidence,
  validateDeveloperProfile,
} from "../src/engine/developer-model.js";
import { knowledge, practice } from "../src/engine/playbooks/knowledge.js";
import { accepted, initializeOrganization, organizationSnapshot, trackPaths } from "../src/engine/playbooks/organization.js";
import { settings } from "../src/engine/playbooks/settings.js";
import {
  applyMergeToTesting,
  evaluateExploratoryReviewTesting,
  evaluateTestingOnPRCheck,
  initializeTesting,
  interveneTesting,
  notifyTestingIncident,
  produceTestingDefects,
  recordTestingInvestigation,
  recordTestingTriageAndRepair,
  saveTesting,
  testingSettings,
  testingSnapshot,
} from "../src/engine/playbooks/testing.js";

function pull() {
  return {
    kind: "pull", id: "p", key: "p", regions: ["core"], revision: 0,
    bugs: [{ id: "b", type: "correctness", severity: 2, category: "functional",
      blocking: true, found: null, detectedBy: null, origin: 0 }],
    resolved: [], repair: { initialQuality: 80, observedQuality: 100 },
  };
}

function context() {
  return {
    seed: 3, now: 10, items: new Map(), roster: () => [],
    config: { testing: testingSettings({ initialAssets: [
      { id: "suite", componentIds: ["core"], flakiness: 0, oracleQuality: 1 },
    ] }), repair: {} },
    suites: { correctness: { reach: 100, assertion: 100 } },
    ledger: { correctness: { test: 0, review: 0, knownPending: 0 } },
  };
}

test("quality check reports a finding once and updates observed quality", () => {
  const ctx = context(), p = pull();
  assert.equal(findDefects(ctx, p), true);
  assert.deepEqual(ctx.ledger.correctness, { test: 1, review: 0, knownPending: 1 });
  assert.equal(p.bugs[0].found, "test");
  assert.equal(p.bugs[0].detectedBy, "CI");
  assert.equal(p.repair.observedQuality, 84);
  assert.equal(findDefects(ctx, p), false);
  assert.deepEqual(ctx.ledger.correctness, { test: 1, review: 0, knownPending: 1 });
  assert.equal(p.repair.observedQuality, 84);
});

test("testing check retains separate evidence without duplicating finding or resolved benefit after restore", () => {
  const ctx = context(), p = pull();
  p.architecture = { detections: [] };
  p.bugs[0].architectureComponent = "module";
  initializeTesting(ctx);
  produceTestingDefects(ctx, p);
  assert.equal(testingSnapshot(ctx).confirmedDefects.length, 0);
  assert.equal(testingSnapshot(ctx).groundTruth, undefined);
  assert.equal(ctx.testing.defects.get(p.key)[0].id, "p:bug:b");
  evaluateTestingOnPRCheck(ctx, p, { serial: 1 });
  assert.deepEqual(ctx.ledger.correctness, { test: 1, review: 0, knownPending: 1 });
  assert.equal(p.bugs[0].found, "test");
  assert.equal(p.bugs[0].detectedBy, "CI");
  assert.equal(p.repair.observedQuality, 84);
  assert.equal(ctx.testing.avoidedIncidentCost, 0);
  initializeTesting(ctx, JSON.parse(JSON.stringify(saveTesting(ctx.testing))));
  evaluateTestingOnPRCheck(ctx, p, { serial: 1 });
  evaluateTestingOnPRCheck(ctx, p, { serial: 2 });
  assert.equal(ctx.testing.defects.get(p.key)[0].evidence.length, 2);
  assert.deepEqual(ctx.ledger.correctness, { test: 1, review: 0, knownPending: 1 });
  assert.deepEqual(p.architecture.detections, [{ component: "module", source: "test", by: "CI", at: 10 }]);
  assert.equal(p.repair.observedQuality, 84);
  p.resolved.push({ ...p.bugs.pop(), resolvingRevision: 1 });
  p.revision = 1;
  produceTestingDefects(ctx, p);
  const benefit = ctx.testing.avoidedIncidentCost;
  assert.ok(benefit > 0);
  assert.equal(benefit, ctx.testing.ledger.pricing.incidentBaseCost +
    ctx.testing.resolvedDefects[0].severity * ctx.testing.ledger.pricing.incidentSeverityCost);
  produceTestingDefects(ctx, p);
  assert.equal(ctx.testing.avoidedIncidentCost, benefit);
  assert.equal(ctx.testing.resolvedDefects.length, 1);
  initializeTesting(ctx, JSON.parse(JSON.stringify(saveTesting(ctx.testing))));
  produceTestingDefects(ctx, p);
  assert.equal(ctx.testing.avoidedIncidentCost, benefit);
  assert.equal(ctx.testing.resolvedDefects.length, 1);
});

test("adapter no-ID defect identity survives restore and follows a resolved bug", () => {
  const ctx = context(), p = pull();
  ctx.seed = 0;
  p.bugs[0].id = undefined;
  initializeTesting(ctx);
  produceTestingDefects(ctx, p);
  const [record] = ctx.testing.defects.get(p.key);
  assert.equal(record.id, "p:bug:0");
  evaluateTestingOnPRCheck(ctx, p, { serial: 1 });
  assert.equal(p.bugs[0].found, "test");
  assert.equal(record.testingDiscovery, true);
  assert.deepEqual(ctx.ledger.correctness, { test: 1, review: 0, knownPending: 1 });

  initializeTesting(ctx, JSON.parse(JSON.stringify(saveTesting(ctx.testing))));
  evaluateTestingOnPRCheck(ctx, p, { serial: 1 });
  evaluateTestingOnPRCheck(ctx, p, { serial: 2 });
  assert.equal(ctx.testing.defects.get(p.key).length, 1);
  assert.equal(ctx.testing.defects.get(p.key)[0].id, "p:bug:0");
  assert.equal(ctx.testing.defects.get(p.key)[0].evidence.length, 2);
  assert.equal(ctx.testing.defects.get(p.key)[0].testingDiscovery, true);
  assert.deepEqual(ctx.ledger.correctness, { test: 1, review: 0, knownPending: 1 });

  const [bug] = p.bugs.splice(0, 1);
  p.revision = 1;
  p.resolved = [{ ...bug, resolved: true, resolvingRevision: 1 }];
  initializeTesting(ctx, JSON.parse(JSON.stringify(saveTesting(ctx.testing))));
  const resolved = JSON.parse(JSON.stringify(p));
  produceTestingDefects(ctx, resolved);
  produceTestingDefects(ctx, resolved);
  assert.equal(ctx.testing.resolvedDefects.length, 1);
  assert.equal(ctx.testing.resolvedDefects[0].identity.defectId, record.id);
  const benefit = ctx.testing.avoidedIncidentCost;
  assert.ok(benefit > 0);
  assert.equal(ctx.testing.defects.get(resolved.key).length, 0);
  assert.deepEqual(ctx.ledger.correctness, { test: 1, review: 0, knownPending: 1 });

  initializeTesting(ctx, JSON.parse(JSON.stringify(saveTesting(ctx.testing))));
  produceTestingDefects(ctx, resolved);
  produceTestingDefects(ctx, resolved);
  assert.equal(ctx.testing.resolvedDefects.length, 1);
  assert.equal(ctx.testing.avoidedIncidentCost, benefit);
  assert.equal(ctx.testing.defects.get(resolved.key).length, 0);
  assert.deepEqual(ctx.ledger.correctness, { test: 1, review: 0, knownPending: 1 });
});

test("testing defect identity stays attached across reordering, partial repair, revisions, review, exploration, and merge", () => {
  const ctx = context(), p = pull();
  ctx.config.developers = { alice: { id: "alice", competency: 75 } };
  p.bugs[0].blocking = false;
  p.bugs.push({
    ...p.bugs[0], id: "other", blocking: true, found: null, detectedBy: null,
  });
  ctx.items.set(p.key, p);
  initializeTesting(ctx);
  produceTestingDefects(ctx, p);
  const original = new Map(ctx.testing.defects.get(p.key).map(defect => [defect.id, defect.identity]));

  p.bugs.reverse();
  p.revision = 1;
  produceTestingDefects(ctx, p);
  const current = ctx.testing.defects.get(p.key);
  const byId = indexNativeDefects(p, p.bugs);
  assert.deepEqual(current.map(defect => defect.id).sort(), [...original.keys()].sort());
  for (const defect of current) {
    assert.deepEqual(defect.identity, original.get(defect.id));
    assert.equal(defect.codeRevision, "1");
    assert.equal(defect.identity.originatingRevision, "0");
    assert.equal(resolveNativeDefect(defect, byId).id, defect.id.slice(`${p.id}:bug:`.length));
  }

  // Reorder p.bugs AFTER produceTestingDefects and verify review/exploratory/merge resolve by identity, not index.
  p.bugs.reverse();
  evaluateExploratoryReviewTesting(ctx, p, "alice", 7200, 7200);
  interveneTesting(ctx, "run-exploratory-session", { component: "core", hours: 4 });
  for (const d of ctx.testing.defects.get(p.key)) {
    const nativeBug = p.bugs.find(b => b.id === d.id.slice(`${p.id}:bug:`.length));
    if (d.testingDiscovery) assert.equal(nativeBug.found, "review");
  }

  const fixedIdx = p.bugs.findIndex(b => b.id === "other");
  const [fixedBug] = p.bugs.splice(fixedIdx, 1);
  p.resolved.push({ ...fixedBug, resolved: true, resolvingRevision: 2 });
  p.revision = 2;
  produceTestingDefects(ctx, p);
  assert.deepEqual(ctx.testing.defects.get(p.key).map(defect => defect.identity.defectId),
    [p.bugs[0].identity.defectId]);

  applyMergeToTesting(ctx, p, true);
  assert.ok(ctx.testing.resolvedDefects.some(d => d.id === "p:bug:b" && d.status === "escaped"));
});

test("defect identity rejects ambiguous, duplicate, and mismatched native associations", () => {
  const p = pull();
  assert.throws(() => indexNativeDefects(p, [{}, {}]), /without stable IDs/);
  assert.throws(() => indexNativeDefects(p, [{ id: "same" }, { id: "same" }]), /Duplicate native defect identity/);
  assert.throws(() => resolveNativeDefect({ id: "missing" }, new Map()), /no matching native defect/);

  const anonymous = {};
  indexNativeDefects({ id: "change", regions: ["core"] }, [{ id: "named" }, anonymous]);
  assert.equal(anonymous.identity.defectId, "change:bug:1");
  const resolvedIndex = indexNativeDefects({ id: "change", regions: ["core"], revision: 1 }, [anonymous]);
  assert.equal(anonymous.identity.defectId, "change:bug:1");
  assert.equal(resolveNativeDefect({ id: "change:bug:1", identity: anonymous.identity }, resolvedIndex), anonymous);

  const ctx = context();
  initializeTesting(ctx);
  ctx.testing.defects.set(p.key, [{ id: "duplicate" }, { id: "duplicate" }]);
  assert.throws(() => produceTestingDefects(ctx, p), /Duplicate testing defect identity/);
});

test("quality findings require ledger counts and fail before updating observed quality", () => {
  for (const ledger of [undefined, {}]) {
    const ctx = { ...context(), ledger }, p = pull();
    assert.throws(() => findDefects(ctx, p), TypeError);
    assert.equal(p.bugs[0].found, "test");
    assert.equal(p.bugs[0].detectedBy, "CI");
    assert.equal(p.repair.observedQuality, 100);
  }
});

test("quality publishes architecture attribution before charging discovery counts", () => {
  const ctx = context(), p = pull(), bug = p.bugs[0];
  // Expose the architecture tag only after detection, isolating publication order.
  Object.defineProperty(bug, "architectureComponent", { get: () => bug.found ? "module" : undefined });
  let published = false;
  p.architecture = { detections: { push(row) {
    assert.equal(bug.detectedBy, "CI");
    assert.equal(ctx.ledger.correctness.test, 0);
    assert.equal(ctx.ledger.correctness.knownPending, 0);
    assert.equal(p.repair.observedQuality, 100);
    assert.deepEqual(row, { component: "module", source: "test", by: "CI", at: 10 });
    published = true;
  } } };
  assert.equal(findDefects(ctx, p), true);
  assert.equal(published, true);
  assert.equal(ctx.ledger.correctness.test, 1);
  assert.equal(p.repair.observedQuality, 84);
});

test("testing findings tolerate absent ledger counts and retain their side-effect order", () => {
  for (const ledger of [undefined, {}]) {
    const ctx = { ...context(), ledger }, p = pull();
    initializeTesting(ctx);
    p.bugs[0].architectureComponent = "module";
    p.architecture = { detections: { push(row) {
      assert.equal(testingSnapshot(ctx, true).groundTruth.defects[0].testingDiscovery, true);
      assert.equal(p.bugs[0].found, "test");
      assert.equal(p.bugs[0].detectedBy, "CI");
      assert.equal(p.repair.observedQuality, 84);
      assert.deepEqual(row, { component: "module", source: "test", by: "CI", at: 10 });
    } } };
    evaluateTestingOnPRCheck(ctx, p, { serial: 1 });
    assert.equal(p.repair.observedQuality, 84);
  }
});

test("testing evidence for an already-known quality finding does not credit a second discovery", () => {
  const ctx = context(), p = pull();
  initializeTesting(ctx);
  produceTestingDefects(ctx, p);
  assert.equal(findDefects(ctx, p), true);
  initializeTesting(ctx, JSON.parse(JSON.stringify(saveTesting(ctx.testing))));
  evaluateTestingOnPRCheck(ctx, p, { serial: 1 });
  const defect = ctx.testing.defects.get(p.key)[0];
  assert.equal(defect.evidence.length, 1);
  assert.equal(defect.status, "confirmed");
  assert.equal(defect.testingDiscovery, undefined);
  assert.deepEqual(ctx.ledger.correctness, { test: 1, review: 0, knownPending: 1 });
  p.resolved.push({ ...p.bugs.pop(), resolvingRevision: 1 });
  p.revision = 1;
  produceTestingDefects(ctx, p);
  assert.equal(ctx.testing.avoidedIncidentCost, 0);
});

test("defect population conservation, orthogonal lifecycle projections, and unmerged retirement hold without leaks", () => {
  const ctx = context();
  ctx.config.developers = { alice: { id: "alice", competency: 85 } };
  initializeTesting(ctx);

  // PR 1: 2 defects; one fixed pre-merge, one retired when PR closes unmerged.
  const pr1 = {
    kind: "pull", id: "pr-1", key: "pull:pr-1:0", regions: ["core"], revision: 0,
    bugs: [
      { id: "fix-me", type: "correctness", severity: 2, category: "functional", blocking: true, found: null, detectedBy: null, origin: 0 },
      { id: "retire-me", type: "correctness", severity: 1, category: "maintainability", blocking: false, found: null, detectedBy: null, origin: 0 },
    ],
    resolved: [], repair: { initialQuality: 80, observedQuality: 100 },
  };
  produceTestingDefects(ctx, pr1);
  evaluateTestingOnPRCheck(ctx, pr1, { serial: 1 });
  evaluateExploratoryReviewTesting(ctx, pr1, "alice", 1800, 1800);

  const [fixedBug] = pr1.bugs.splice(0, 1);
  pr1.resolved.push({ ...fixedBug, resolved: true, resolvingRevision: 1 });
  pr1.revision = 1;
  applyMergeToTesting(ctx, pr1, false);

  // PR 2: 1 defect escaping at merge.
  const pr2 = {
    kind: "pull", id: "pr-2", key: "pull:pr-2:0", regions: ["core"], revision: 0,
    bugs: [
      { id: "escape-me", type: "correctness", severity: 3, category: "functional", blocking: true, found: null, detectedBy: null, origin: 0 },
    ],
    resolved: [], repair: { initialQuality: 80, observedQuality: 100 },
  };
  produceTestingDefects(ctx, pr2);
  applyMergeToTesting(ctx, pr2, true);

  // PR 3: 1 active open defect.
  const pr3 = {
    kind: "pull", id: "pr-3", key: "pull:pr-3:0", regions: ["core"], revision: 0,
    bugs: [
      { id: "open-me", type: "correctness", severity: 1, category: "functional", blocking: false, found: null, detectedBy: null, origin: 0 },
    ],
    resolved: [], repair: { initialQuality: 80, observedQuality: 100 },
  };
  produceTestingDefects(ctx, pr3);

  // Unobserved retired defects must never appear in public observable defects.
  const pub = testingSnapshot(ctx, false);
  assert.equal(pub.confirmedDefects.some(d => d.id === "pr-1:bug:retire-me"), false);

  const truth = testingSnapshot(ctx, true).groundTruth;
  assert.equal(truth.population.repository.introduced, 4);
  assert.equal(truth.population.repository.resolved, 1);
  assert.equal(truth.population.repository.retired, 1);
  assert.equal(truth.population.repository.activeEnd, 2); // 1 open + 1 escaped
  assert.equal(truth.population.repository.conserved, true);
  assert.equal(truth.population.openChanges.conserved, true);

  assert.deepEqual(truth.lifecycleByDefect["pr-1:bug:fix-me"].existence, "resolved");
  assert.deepEqual(truth.lifecycleByDefect["pr-1:bug:fix-me"].repair, "fixed");
  assert.deepEqual(truth.lifecycleByDefect["pr-1:bug:retire-me"].existence, "retired");
  assert.deepEqual(truth.lifecycleByDefect["pr-1:bug:retire-me"].exposure, "pre-merge");
  assert.deepEqual(truth.lifecycleByDefect["pr-2:bug:escape-me"].exposure, "merged");
  assert.deepEqual(truth.lifecycleByDefect["pr-2:bug:escape-me"].operationalImpact, "escaped-latent");
  assert.deepEqual(projectDefectLifecycle({ justIntroduced: true }).existence, "introduced");
});

test("multi-channel corroboration preserves single discovery credit and population conservation survives >512 compaction + restore", () => {
  const ctx = context();
  ctx.config.testing = testingSettings({
    initialAssets: [
      { id: "suite-a", strategy: "traditional-ci", componentIds: ["core"], behavioralCoverage: 1, assertionStrength: 1, scenarioBreadth: 1, flakiness: 0, oracleQuality: 1 },
      { id: "suite-b", strategy: "property-based", componentIds: ["core"], behavioralCoverage: 1, assertionStrength: 1, scenarioBreadth: 1, flakiness: 0, oracleQuality: 1 },
    ],
  });
  ctx.config.developers = { alice: { id: "alice", competency: 90 } };
  initializeTesting(ctx);

  // Corroboration across native CI, multiple testing checks, and exploratory session:
  const p = pull();
  ctx.items.set(p.id, p);
  produceTestingDefects(ctx, p);
  assert.equal(findDefects(ctx, p), true);
  evaluateTestingOnPRCheck(ctx, p, { serial: 1 });
  evaluateTestingOnPRCheck(ctx, p, { serial: 2 });
  interveneTesting(ctx, "run-exploratory-session", { component: "core", hours: 20 });

  const defect = ctx.testing.defects.get(p.key)[0];
  assert.equal(defect.firstDiscoverySource, "automated");
  assert.ok(defect.evidence.length >= 2);
  assert.ok(p.bugs[0].evidence.length >= 2);
  assert.equal(ctx.ledger.correctness.test + ctx.ledger.correctness.review, 1);

  // External head replacement retires p's unmerged defects cleanly:
  ctx.items.delete(p.id);
  applyMergeToTesting(ctx, p, false);
  assert.equal(ctx.testing.defects.has(p.key), false);

  // Settle 1600 PRs across fixed, escaped, and retired paths to force compaction of all 3 archive buckets:
  for (let i = 0; i < 1600; i++) {
    const item = {
      kind: "pull", id: `bulk-${i}`, key: `pull:bulk-${i}:0`, regions: ["core"], revision: 0,
      bugs: [{ id: "b", type: "correctness", severity: 1, category: "functional", blocking: false, found: null, detectedBy: null, origin: 0 }],
      resolved: [],
      repair: { initialQuality: 80, observedQuality: 100 },
    };
    produceTestingDefects(ctx, item);
    if (i % 3 === 0) {
      const [bug] = item.bugs.splice(0, 1);
      item.resolved.push({ ...bug, found: "test", detectedBy: "CI", resolved: true, resolvingRevision: 1 });
      item.revision = 1;
    }
    applyMergeToTesting(ctx, item, i % 3 !== 2);
  }

  const saved = JSON.parse(JSON.stringify(saveTesting(ctx.testing)));
  initializeTesting(ctx, saved);
  const truth = testingSnapshot(ctx, true).groundTruth;
  assert.ok(truth.population.archived.resolved > 0);
  assert.ok(truth.population.archived.escaped > 0);
  assert.ok(truth.population.archived.retired > 0);
  assert.equal(truth.population.repository.conserved, true);
  assert.equal(truth.population.repository.residual, 0);
  assert.equal(truth.population.openChanges.conserved, true);
});

test("investigation attribution tracks inconclusive attempts, revised diagnoses, concurrent actors, and observable evidence linkage", () => {
  const ctx = context();
  ctx.config.testing = testingSettings({
    initialAssets: [
      { id: "suite", strategy: "traditional-ci", componentIds: ["core"], behavioralCoverage: 1, assertionStrength: 1, scenarioBreadth: 1, flakiness: 0, oracleQuality: 1 },
    ],
  });
  ctx.roster = () => ["alice", "bob"];
  initializeTesting(ctx);

  const p = pull();
  const run = { serial: 1, seconds: 30 };
  evaluateTestingOnPRCheck(ctx, p, run);
  assert.ok(run.testingCheckId);

  // Attempt 0: inconclusive triage by alice does not shift signalTrust.
  const trustBefore = ctx.testing.beliefs.get("alice").signalTrust;
  recordTestingTriageAndRepair(ctx, p, "alice", 600, run.testingCheckId, true);
  assert.equal(recordTestingInvestigation(ctx, "alice", run, "inconclusive", 0.2), true);
  assert.equal(ctx.testing.beliefs.get("alice").signalTrust, trustBefore);

  // Attempt 1: initial flake misdiagnosis by alice, then superseded by revised code diagnosis.
  recordTestingTriageAndRepair(ctx, p, "alice", 600, run.testingCheckId, true, { attempt: 1 });
  assert.equal(recordTestingInvestigation(ctx, "alice", run, "flake", 0.6, { attempt: 1 }), true);
  const flakeInvId = ctx.testing.investigations.at(-1).investigationId;

  recordTestingTriageAndRepair(ctx, p, "alice", 600, run.testingCheckId, true, { attempt: 2 });
  assert.equal(recordTestingInvestigation(ctx, "alice", run, "code", 0.9, { attempt: 2, supersede: true }), true);
  const revisedInv = ctx.testing.investigations.at(-1);
  assert.equal(revisedInv.supersedesInvestigationId, flakeInvId);
  assert.equal(revisedInv.confirmedDefectIds.includes("p:bug:b"), true);
  assert.ok(revisedInv.confirmedEvidenceIds.length >= 1);

  // Concurrent investigator bob on the same check run:
  recordTestingTriageAndRepair(ctx, p, "bob", 600, run.testingCheckId, true, { concurrent: true });
  assert.equal(recordTestingInvestigation(ctx, "bob", run, "code", 0.85, { concurrent: true }), true);
  assert.equal(ctx.testing.investigations.length, 4);

  const pub = testingSnapshot(ctx, false);
  assert.equal(pub.investigations.length, 4);
  assert.equal(pub.investigations.at(-1).actorId, "bob");
});

test("repair push records causal regression lineage and requires independent check/review verification", () => {
  const ctx = context();
  ctx.config.testing = testingSettings({
    initialAssets: [
      { id: "suite", strategy: "traditional-ci", componentIds: ["core"], behavioralCoverage: 1, assertionStrength: 1, scenarioBreadth: 1, flakiness: 0, oracleQuality: 1 },
    ],
  });
  ctx.config.repair = {
    repairQuality: 95,
    dispersion: 0,
    sigma: 0.2,
    componentFactor: 0,
    couplingFactor: 0,
    debtFactor: 0,
    scopeFactor: 0,
    blockingPercent: 100,
    categories: [{ kind: "logic", category: "functional", weight: 100, meanMinutes: 15 }],
  };
  ctx.config.defects = { densityPerKloc: 40, experienceFactor: 0, historyFactor: 0 };
  ctx.suites = { correctness: { reach: 100, assertion: 100, repair: 100 } };
  ctx.ledger = { correctness: { initial: 1, regressions: 0, removed: 0, escaped: 0, pending: 1, test: 0, review: 0, knownPending: 0, failed: 0 } };
  ctx.model = { byId: new Map([["p", { id: "p", size: 200, work: { coupling: 0 } }]]), debt: null };
  initializeTesting(ctx);

  const p = {
    kind: "pull", id: "p", repo: "default", episode: 1, key: JSON.stringify(["default", "p", 1, "h0"]),
    domain: "core", regions: ["core"], revision: 0, history: [], contributors: ["author"], reviewers: [], votes: [],
    bugs: [{
      id: "b0", pr: "p", type: "correctness", kind: "logic", category: "functional", components: ["core"],
      severity: 2, blocking: true, initialMinutes: 15, remainingMinutes: 0, units: 0, attempts: 0,
      found: "test", detectedBy: "CI", origin: 0, assigned: true, resolved: false, resolvingRevision: null,
    }],
    resolved: [],
    quality: 80,
    repair: {
      initialSize: 200, initialQuality: 80, initialObservedQuality: 100, observedQuality: 84,
      attempts: [], requestedAt: 5, firstRequest: 5, lastSubmission: null,
    },
  };
  produceTestingDefects(ctx, p);
  evaluateTestingOnPRCheck(ctx, p, { serial: 1 });

  // Repair push resolves b0, sets verificationStatus = "pending", and introduces regression(s) with causal lineage!
  revise(ctx, p, { id: "fixer" }, { findings: ["b0"], changedLines: 800, productiveSeconds: 900, assisted: false });
  produceTestingDefects(ctx, p);

  assert.equal(p.repair.attempts.length, 1);
  const attempt = p.repair.attempts[0];
  assert.equal(attempt.verificationStatus, "pending");
  assert.deepEqual(attempt.resolvedDefectIds, ["p:bug:b0"]);
  assert.equal(p.resolved[0].verificationStatus, "pending");

  // Public view must NOT leak hidden unconfirmed regression defect IDs before check runs!
  const pubBeforeVerify = testingSnapshot(ctx, false);
  assert.equal(pubBeforeVerify.repairs[0].verificationStatus, "pending");
  assert.equal("introducedDefectIds" in pubBeforeVerify.repairs[0], false);

  const truthBeforeVerify = testingSnapshot(ctx, true).groundTruth;
  assert.equal(truthBeforeVerify.lifecycleByDefect["p:bug:b0"].verification, "pending");

  if (p.bugs.length > 0) {
    // Regression was introduced: verify causal lineage -> check confirms regression -> verificationStatus = "failed"!
    for (const reg of p.bugs) {
      assert.equal(reg.identity.parentDefectId, "p:bug:b0");
      assert.equal(reg.identity.originatingRepairId, attempt.repairId);
    }
    for (const td of ctx.testing.defects.get(p.key)) {
      assert.equal(td.originDefectId, "p:bug:b0");
      assert.equal(td.originatingRepairId, attempt.repairId);
      assert.equal(td.discoverability.regression, true);
    }
    evaluateTestingOnPRCheck(ctx, p, { serial: 2 });
    assert.equal(p.repair.attempts[0].verificationStatus, "failed");
    assert.equal(p.resolved[0].verificationStatus, "failed");
    assert.equal(testingSnapshot(ctx, true).groundTruth.lifecycleByDefect["p:bug:b0"].verification, "failed");
  } else {
    evaluateTestingOnPRCheck(ctx, p, { serial: 2 });
    assert.equal(p.repair.attempts[0].verificationStatus, "passed");
    assert.equal(p.resolved[0].verificationStatus, "passed");
  }

  // Clean repair with zero changed lines (no regressions) transitions pending -> passed on subsequent check!
  if (p.bugs.length > 0) {
    const reg = p.bugs[0];
    reg.assigned = true;
    reg.units = 0;
    reg.remainingMinutes = 0;
    p.bugs = [reg];
    revise(ctx, p, { id: "fixer" }, { findings: [reg.id], changedLines: 0, productiveSeconds: 300, assisted: false });
    produceTestingDefects(ctx, p);
    assert.equal(p.repair.attempts.at(-1).verificationStatus, "pending");
    evaluateTestingOnPRCheck(ctx, p, { serial: 3 });
    assert.equal(p.repair.attempts.at(-1).verificationStatus, "passed");
    assert.equal(p.resolved.at(-1).verificationStatus, "passed");
    assert.equal(testingSnapshot(ctx, true).groundTruth.lifecycleByDefect[reg.identity.defectId].verification, "passed");
  }
});

test("role-attributed learning, 5-layer separation, and single-path review/practice deduplication", () => {
  const profile = createDeveloperProfile(7, "ada", 0);
  const roleTaskPairs = [
    ["author", "specification"],
    ["sponsor", "implementation"],
    ["implementer", "test-design"],
    ["reviewer", "review"],
    ["investigator", "incident-recovery"],
    ["fixer", "correction"],
    ["verifier", "recognition"],
  ];
  for (const [index, [role, task]] of roleTaskPairs.entries()) {
    assert.equal(DEVELOPER_ROLES.includes(role), true);
    const updated = recordCompletedDeveloperTask(profile, {
      task,
      strategy: role === "sponsor" ? "delegator" : "manual",
      effortSeconds: 1800,
      feedback: 0.75,
      challenge: 0.65,
      at: (index + 1) * 3600,
      role,
      workKey: `work:${role}:${task}`,
    });
    assert.ok(updated);
    assert.equal(profile.roleActivityHours[role] > 0, true);
    // Duplicate workKey for the same completed work event must be a no-op!
    const historyLenBefore = profile.history.length;
    const roleHoursBefore = profile.roleActivityHours[role];
    assert.equal(recordCompletedDeveloperTask(profile, {
      task,
      strategy: "manual",
      effortSeconds: 1800,
      feedback: 0.75,
      challenge: 0.65,
      at: (index + 1) * 3600,
      role,
      workKey: `work:${role}:${task}`,
    }), null);
    assert.equal(profile.history.length, historyLenBefore);
    assert.equal(profile.roleActivityHours[role], roleHoursBefore);
  }
  recordCompletedDeveloperTask(profile, {
    task: "explanation",
    strategy: "manual",
    effortSeconds: 1800,
    feedback: 0.7,
    challenge: 0.5,
    at: 36000,
    role: "author",
    workKey: "work:author:explanation",
  });
  validateDeveloperProfile(profile, 36000);

  // Verify explicit 5-layer separation: belief updates cannot mutate latent capabilities!
  const layersBefore = developerLayers(profile, {
    componentFamiliarity: [{ path: '["repo","core","auth"]', level: 0.6 }],
    institutionalMemory: [{ kind: "fix", path: '["repo","core","auth"]', value: 0.8 }],
    operationalTelemetry: { reviewHours: 2.5 },
  });
  assert.deepEqual(Object.keys(layersBefore), [
    "latentCapabilities",
    "componentFamiliarity",
    "beliefs",
    "institutionalMemory",
    "operationalTelemetry",
  ]);
  recordDeveloperBeliefEvidence(profile, {
    id: "belief:1",
    at: 36000,
    evidenceType: "confirmed-agent-defect",
    strength: 0.8,
  });
  const layersAfter = developerLayers(profile);
  assert.deepEqual(layersAfter.latentCapabilities, layersBefore.latentCapabilities);
  assert.equal(layersAfter.beliefs.agentReliability < layersBefore.beliefs.agentReliability, true);

  // Verify practiceKey deduplication and single-path componentFamiliarity derivation during review!
  const baseCfg = settings({ developerModel: true, organization: { knowledge: true, memory: true } });
  const ctx = {
    seed: 11,
    now: 100,
    model: { name: "repo" },
    items: new Map(),
    roster: () => ["ada", "bob"],
    config: {
      ...baseCfg,
      testing: testingSettings({ defaultStrategy: "exploratory", exploratoryAllocation: 1 }),
    },
    suites: { correctness: { reach: 100, assertion: 100 } },
    ledger: { correctness: { test: 0, review: 0, pending: 0, knownPending: 0 } },
  };
  initializeOrganization(ctx, undefined, []);
  initializeTesting(ctx);
  const p = {
    kind: "pull", id: "pr-1", repo: "repo", key: "pr-1", domain: "ui", regions: ["auth"],
    revision: 0, author: "bob", reviewers: ["ada"], bugs: [], resolved: [],
    repair: { initialQuality: 90, observedQuality: 100 },
  };
  ctx.items.set(p.id, p);
  trackPaths(ctx, p);

  assert.equal(practice(ctx, "ada", p, 1, "resident", "job:review:pr-1:ada"), true);
  const kAfterFirst = knowledge(ctx, "ada", p);
  assert.equal(kAfterFirst > 0, true);
  assert.equal(practice(ctx, "ada", p, 1, "resident", "job:review:pr-1:ada"), false);
  assert.equal(knowledge(ctx, "ada", p), kAfterFirst);

  evaluateExploratoryReviewTesting(ctx, p, "ada", 1800, 1800);
  const expectedFamiliarity = Math.min(1, Math.max(0, 0.55 + 0.39 * kAfterFirst));
  assert.equal(Math.abs(ctx.testing.beliefs.get("ada").componentFamiliarity.auth - expectedFamiliarity) < 1e-9, true);
  const hoursAfterOnce = ctx.testing.stats.exploratoryHours;
  // Duplicate call on identical review session is deduplicated:
  assert.equal(evaluateExploratoryReviewTesting(ctx, p, "ada", 1800, 1800), false);
  assert.equal(ctx.testing.stats.exploratoryHours, hoursAfterOnce);
});

test("observable belief attribution across discovery, investigation, repair verification, policy, and incidents", () => {
  const baseCfg = settings({ developerModel: true, organization: { knowledge: true, memory: true } });
  const ctx = {
    seed: 3,
    now: 200,
    model: { name: "repo", byId: new Map([["p", { id: "p", size: 120, work: { coupling: 0 } }]]), debt: null },
    items: new Map(),
    roster: () => ["sponsor", "reviewer", "fixer", "bystander"],
    config: {
      ...baseCfg,
      testing: testingSettings({
        defaultStrategy: "traditional-ci",
        initialAssets: [
          { id: "suite", strategy: "traditional-ci", componentIds: ["core"], behavioralCoverage: 1, assertionStrength: 1, scenarioBreadth: 1, flakiness: 0, oracleQuality: 1 },
        ],
      }),
      repair: {
        ...baseCfg.repair,
        repairQuality: 99, dispersion: 0, sigma: 0.1, componentFactor: 0, couplingFactor: 0,
        debtFactor: 0, scopeFactor: 0, blockingPercent: 100,
        categories: [{ kind: "logic", category: "functional", weight: 100, meanMinutes: 10 }],
      },
      defects: { ...baseCfg.defects, densityPerKloc: 0, experienceFactor: 0, historyFactor: 0 },
    },
    suites: { correctness: { reach: 100, assertion: 100, repair: 100 } },
    ledger: { correctness: { initial: 1, regressions: 0, removed: 0, escaped: 0, pending: 1, test: 0, review: 0, knownPending: 0, failed: 0 } },
  };
  initializeOrganization(ctx, undefined, []);
  initializeTesting(ctx);

  const bystanderBefore = structuredClone(ctx.org.actors.get("bystander").developerProfile.beliefs);
  const sponsorRelBefore = ctx.org.actors.get("sponsor").developerProfile.beliefs.agentReliability;
  const reviewerUncBefore = ctx.org.actors.get("reviewer").developerProfile.beliefs.unresolvedUncertainty;

  const p = {
    kind: "pull", id: "p", repo: "repo", episode: 1, key: "p",
    domain: "ui", regions: ["core"], revision: 0, history: [],
    sponsor: "sponsor", identity: { engine: "copilot" }, contributors: ["sponsor"], reviewers: ["reviewer"], votes: [],
    bugs: [{
      id: "b", pr: "p", type: "correctness", kind: "logic", category: "functional", components: ["core"],
      severity: 2, blocking: true, initialMinutes: 10, remainingMinutes: 0, units: 0, attempts: 0,
      found: null, detectedBy: null, origin: 0, assigned: false, resolved: false, resolvingRevision: null,
    }],
    resolved: [], quality: 80,
    repair: { initialSize: 120, initialQuality: 80, initialObservedQuality: 100, observedQuality: 100, attempts: [] },
  };
  ctx.items.set(p.id, p);

  const run = { serial: 1, seconds: 20 };
  evaluateTestingOnPRCheck(ctx, p, run);

  // Inconclusive investigation increases reviewer unresolvedUncertainty:
  recordTestingTriageAndRepair(ctx, p, "reviewer", 300, run.testingCheckId, true);
  recordTestingInvestigation(ctx, "reviewer", run, "inconclusive", 0.2);
  const reviewerUncMid = ctx.org.actors.get("reviewer").developerProfile.beliefs.unresolvedUncertainty;
  assert.equal(reviewerUncMid > reviewerUncBefore, true);

  // Misdiagnosis by reviewer ("flake"), then superseded by fixer ("code"):
  recordTestingTriageAndRepair(ctx, p, "reviewer", 300, run.testingCheckId, true, { attempt: 1 });
  recordTestingInvestigation(ctx, "reviewer", run, "flake", 0.7, { attempt: 1 });
  const reviewerConfBeforeSupersede = ctx.org.actors.get("reviewer").developerProfile.beliefs.personalConfidence;

  recordTestingTriageAndRepair(ctx, p, "fixer", 300, run.testingCheckId, true, { attempt: 2, supersede: true });
  recordTestingInvestigation(ctx, "fixer", run, "code", 0.9, { attempt: 2, supersede: true });
  assert.equal(ctx.org.actors.get("reviewer").developerProfile.beliefs.personalConfidence < reviewerConfBeforeSupersede, true);
  assert.equal(ctx.org.actors.get("sponsor").developerProfile.beliefs.agentReliability < sponsorRelBefore, true);

  // Fixer repairs b and independent check verifies -> fixer debuggingConfidence increases!
  const fixerDebugBeforeRepair = ctx.org.actors.get("fixer").developerProfile.beliefs.debuggingConfidence;
  p.bugs[0].found = "test";
  p.bugs[0].assigned = true;
  revise(ctx, p, { id: "fixer" }, { findings: ["b"], changedLines: 0, productiveSeconds: 600, assisted: false });
  produceTestingDefects(ctx, p);
  evaluateTestingOnPRCheck(ctx, p, { serial: 2 });
  assert.equal(ctx.org.actors.get("fixer").developerProfile.beliefs.debuggingConfidence > fixerDebugBeforeRepair, true);

  // Policy acceptance updates sponsor workflowExpectations, while bystander remains completely untouched!
  const sponsorWorkflowBefore = ctx.org.actors.get("sponsor").developerProfile.beliefs.workflowExpectations;
  accepted(ctx, p);
  assert.equal(ctx.org.actors.get("sponsor").developerProfile.beliefs.workflowExpectations > sponsorWorkflowBefore, true);
  assert.deepEqual(ctx.org.actors.get("bystander").developerProfile.beliefs, bystanderBefore);

  // Organization snapshot exposes the full structured developerBeliefs:
  const orgSnap = organizationSnapshot(ctx);
  const sponsorSnap = orgSnap.actors.find(a => a.id === "sponsor");
  assert.equal(typeof sponsorSnap.developerBeliefs.agentReliability, "number");
  assert.equal(typeof sponsorSnap.developerBeliefs.workflowExpectations, "number");
});

test("paired-world epistemic purity: unobserved latent defects cannot affect beliefs, public snapshots, or Clover", () => {
  function buildWorld(withHiddenLatentDefects) {
    const baseCfg = settings({ developerModel: true, organization: { knowledge: true, memory: true } });
    const ctx = {
      seed: 42,
      now: 500,
      model: { name: "repo" },
      items: new Map(),
      roster: () => ["alice", "bob", "carol"],
      config: {
        ...baseCfg,
        testing: testingSettings({
          defaultStrategy: "exploratory",
          exploratoryAllocation: 1,
          initialAssets: [
            {
              id: "unit-core",
              strategy: "traditional-ci",
              componentIds: ["core"],
              behavioralCoverage: 0.8,
              assertionStrength: 0.8,
              scenarioBreadth: 0.5,
              flakiness: 0,
              oracleQuality: 0.9,
            },
          ],
        }),
      },
      suites: { correctness: { reach: 100, assertion: 100 } },
      ledger: { correctness: { test: 0, review: 0, pending: 0, knownPending: 0 } },
    };
    initializeOrganization(ctx, undefined, []);
    initializeTesting(ctx);

    const hiddenBugs = withHiddenLatentDefects
      ? [
          {
            id: "stealth-1",
            type: "correctness",
            kind: "concurrency",
            category: "race",
            components: ["hidden-subsystem"],
            severity: 3,
            blocking: false,
            found: null,
            detectedBy: null,
            origin: 0,
            resolved: false,
          },
          {
            id: "stealth-2",
            type: "correctness",
            kind: "integration",
            category: "contract",
            components: ["hidden-subsystem-2"],
            severity: 2,
            blocking: false,
            found: null,
            detectedBy: null,
            origin: 0,
            resolved: false,
          },
        ]
      : [];

    const p = {
      kind: "pull",
      id: "pr-stealth",
      repo: "repo",
      key: "pr-stealth",
      domain: "core",
      regions: ["core"],
      revision: 0,
      author: "alice",
      reviewers: ["bob"],
      bugs: hiddenBugs,
      resolved: [],
      repair: { initialQuality: 85, observedQuality: 100 },
    };
    ctx.items.set(p.id, p);
    produceTestingDefects(ctx, p);

    if (withHiddenLatentDefects) {
      // Force the latent defects to remain strictly unobserved during automated checks and exploratory review:
      for (const d of ctx.testing.defects.get(p.key)) {
        d.discoverability.activationThreshold = 1;
        d.discoverability.observability = 0;
        d.discoverability.diagnosability = 0;
      }
    }

    // Run automated CI check, exploratory human review, and merge!
    evaluateTestingOnPRCheck(ctx, p, { serial: 1, seconds: 25 });
    evaluateExploratoryReviewTesting(ctx, p, "bob", 1800, 1800);
    applyMergeToTesting(ctx, p, true);
    return { ctx, p };
  }

  const worldClean = buildWorld(false);
  const worldLatent = buildWorld(true);

  // Ground truth genuinely differs: worldLatent has 2 introduced and 2 silently escaped defects!
  const truthClean = testingSnapshot(worldClean.ctx, true);
  const truthLatent = testingSnapshot(worldLatent.ctx, true);
  assert.equal(truthClean.groundTruth.escapedDefects.length, 0);
  assert.equal(truthLatent.groundTruth.escapedDefects.length, 2);
  assert.equal(truthLatent.economics.incidentCost > truthClean.economics.incidentCost, true);

  // Epistemic purity: BEFORE any incident is observed, actor beliefs, org snapshots, public testing snapshots,
  // and Clover's sanitizeTestingState MUST be 100% identical across both worlds!
  assert.deepEqual(
    Object.fromEntries(worldLatent.ctx.testing.beliefs),
    Object.fromEntries(worldClean.ctx.testing.beliefs),
  );
  assert.deepEqual(
    organizationSnapshot(worldLatent.ctx),
    organizationSnapshot(worldClean.ctx),
  );
  assert.deepEqual(
    testingSnapshot(worldLatent.ctx, false),
    testingSnapshot(worldClean.ctx, false),
  );
  assert.deepEqual(
    sanitizeTestingState(testingSnapshot(worldLatent.ctx, false)),
    sanitizeTestingState(testingSnapshot(worldClean.ctx, false)),
  );

  // Once an observed production incident surfaces in worldLatent, ONLY notified participants update beliefs
  // and the escaped defect + its remediation cost become observable!
  const aliceProtBefore = worldLatent.ctx.testing.beliefs.get("alice").protectionConfidence;
  const carolEscapesBefore = worldLatent.ctx.testing.beliefs.get("carol")?.escapedDefectsObserved ?? 0;
  const incidentRes = notifyTestingIncident(worldLatent.ctx, {
    incidentId: "inc-1",
    componentIds: ["hidden-subsystem"],
    participants: ["alice"],
    broadcast: false,
  });
  assert.deepEqual(incidentRes.matchedDefectIds, ["pr-stealth:bug:stealth-1"]);
  assert.equal(worldLatent.ctx.testing.beliefs.get("alice").protectionConfidence < aliceProtBefore, true);
  assert.equal(worldLatent.ctx.testing.beliefs.get("alice").escapedDefectsObserved, 1);
  assert.equal(worldLatent.ctx.testing.beliefs.get("carol")?.escapedDefectsObserved ?? 0, carolEscapesBefore);

  const pubAfterIncident = testingSnapshot(worldLatent.ctx, false);
  assert.equal(pubAfterIncident.confirmedDefects.some(d => d.id === "pr-stealth:bug:stealth-1"), true);
  assert.equal(pubAfterIncident.confirmedDefects.some(d => d.id === "pr-stealth:bug:stealth-2"), false);
  assert.equal(pubAfterIncident.economics.incidentCost > 0, true);
  assert.equal(pubAfterIncident.economics.incidentCost < truthLatent.economics.incidentCost, true);

  // Player intervention report-incident also surfaces remaining unobserved escapes when targeted:
  assert.equal(interveneTesting(worldLatent.ctx, "report-incident", {
    incidentId: "inc-2",
    defectIds: ["pr-stealth:bug:stealth-2"],
    participants: ["bob"],
  }), true);
  assert.equal(testingSnapshot(worldLatent.ctx, false).economics.incidentCost, truthLatent.economics.incidentCost);
});

