import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { findDefects, revise, validateDefects, verifyNativeRepairs } from "../src/engine/playbooks/quality.js";
import { isContributor } from "../src/engine/playbooks/review-requirements.js";
import { defectIdentityId, defectKey, defectReference, indexNativeDefects, projectDefectLifecycle, resolveNativeDefect } from "../src/engine/defect-identity.js";
import { sanitizeTestingState, testingCommandReply } from "../src/engine/clover.js";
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
  FAMILY_COMPARABLE_METRICS,
  UNSUPPORTED_CROSS_MODEL_COMPARISONS,
  explainTownQualityState,
} from "../src/engine/playbooks/study-observations.js";
import {
  applyMergeToTesting,
  evaluateExploratoryReviewTesting,
  evaluateTestingOnPRCheck,
  initializeTesting,
  inspectActorQualityBeliefs,
  inspectTestingCheck,
  inspectTestingDefect,
  inspectTestingEvidence,
  inspectTestingIncident,
  interveneTesting,
  notifyTestingIncident,
  produceTestingDefects,
  qualitySummary,
  recordTestingInvestigation,
  recordTestingTriageAndRepair,
  saveTesting,
  testingSettings,
  testingSnapshot,
  verifyTestingRepairs,
} from "../src/engine/playbooks/testing.js";
import { computeTestingMetrics, createTestingLedger, recordTestingEvidence } from "../src/engine/testing-model.js";
import {
  TESTING_VALIDATION_DISCREPANCIES,
  VALIDATION_DISCREPANCY_CAUSES,
  reassessValidationDiscrepancies,
  verifyEvidenceCatalog,
} from "../src/engine/testing-validation.js";
import { QUALITY_METRIC_DEFINITIONS, metricDefinition } from "../public/study-metrics.js";
import { buildMetricsMetadata } from "../src/studies/semantics.mjs";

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

test("symptoms and guessed defect IDs cannot distinguish clean and silently escaped worlds", () => {
  const clean = context(), hidden = context();
  for (const ctx of [clean, hidden]) {
    ctx.roster = () => ["alice"];
    initializeTesting(ctx);
    const p = pull();
    if (ctx === clean) p.bugs = [];
    applyMergeToTesting(ctx, p, true);
  }
  assert.equal(testingSnapshot(hidden, true).groundTruth.escapedDefects.length, 1);
  const before = structuredClone(hidden.testing.beliefs);
  for (const report of [
    { incidentId: "outage" },
    { incidentId: "symptom", componentIds: ["core"] },
    { incidentId: "guess", defectIds: ["p:bug:b"] },
  ]) {
    for (const ctx of [clean, hidden]) {
      const input = { ...report, participants: ["alice"] };
      interveneTesting(ctx, "report-incident", input);
      const once = saveTesting(ctx.testing);
      interveneTesting(ctx, "report-incident", input);
      assert.deepEqual(saveTesting(ctx.testing), once);
      assert.equal(testingSnapshot(ctx).incidents.at(-1).incidentId, report.incidentId);
      assert.deepEqual(ctx.testing.beliefs, before);
    }
    assert.deepEqual(testingSnapshot(hidden), testingSnapshot(clean));
  }
});

test("restored evidence rejects replay after detail and short identity windows expire", () => {
  const ctx = context(), p = pull();
  initializeTesting(ctx);
  produceTestingDefects(ctx, p);
  const observe = i => recordTestingEvidence(ctx.testing.defects.get(p.key)[0], {
    strategy: "exploratory", channel: "exploratory", actor: "alice", checkId: `run:${i}`,
    observedAt: i, confirmedAt: i,
  });
  for (let i = 0; i < 1001; i++) observe(i);
  initializeTesting(ctx, JSON.parse(JSON.stringify(saveTesting(ctx.testing))));
  const before = saveTesting(ctx.testing);
  for (const i of [1, 701, 900, 1000]) assert.equal(observe(i), false);
  assert.deepEqual(saveTesting(ctx.testing), before);
});

test("a shared commit, change number and local bug ID do not join repositories or independent campaign branches", () => {
  assert.notEqual(defectIdentityId("a", "bug:b"), defectIdentityId("a:bug", "b"));
  const ctx = context();
  initializeTesting(ctx);
  const changes = ["org/main", "fork/main"].map((repo, i) => ({
    ...pull(), repo, repositoryId: `R_${i}`, key: `${repo}/p`, head: "same-commit",
  }));
  for (const p of changes) produceTestingDefects(ctx, p);
  const [a, b] = changes.map(p => p.bugs[0].identity);
  assert.equal(a.defectId, b.defectId);
  assert.notEqual(defectKey(a), defectKey(b));
  assert.notEqual(defectKey(a, "campaign:one"), defectKey(a, "campaign:two"));
  assert.throws(() => resolveNativeDefect(ctx.testing.defects.get(changes[0].key)[0],
    indexNativeDefects(changes[1], changes[1].bugs)), /mismatch/);
  initializeTesting(ctx, JSON.parse(JSON.stringify(saveTesting(ctx.testing))));
  changes[0].repo = "org/renamed";
  for (const p of changes) applyMergeToTesting(ctx, p, true);
  notifyTestingIncident(ctx, { incidentId: "main-only", defectRefs: [defectReference(a)] });
  initializeTesting(ctx, JSON.parse(JSON.stringify(saveTesting(ctx.testing))));
  assert.equal(inspectTestingDefect(ctx, defectReference(b)), null);
  assert.equal(inspectTestingDefect(ctx, defectReference(a)).incidents.length, 1);
  assert.deepEqual(inspectTestingDefect(ctx, a.defectId), inspectTestingDefect(ctx, defectReference(a)));
  assert.equal(testingSnapshot(ctx, true).groundTruth.population.repository.introduced, 2);
  assert.equal(testingSnapshot(ctx).confirmedDefects.length, 1);
});

test("an imported unqualified check receipt prevents replay in its historical town", () => {
  const ctx = context(), p = pull();
  initializeTesting(ctx);
  evaluateTestingOnPRCheck(ctx, p, { serial: 1 }, false, "flake");
  const saved = saveTesting(ctx.testing);
  delete saved.qualityStateVersion;
  initializeTesting(ctx, saved);
  p.repo = "sample/historical";
  const before = saveTesting(ctx.testing);
  assert.equal(evaluateTestingOnPRCheck(ctx, p, { serial: 1 }), "flake");
  assert.deepEqual(saveTesting(ctx.testing), before);
});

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
  recordTestingEvidence(ctx.testing.defects.get(pr1.key)[1], {
    channel: "review", actor: "alice", strategy: "code-review", checkId: "retirement-review",
    observedAt: ctx.now, confirmedAt: ctx.now,
  });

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

  // PR 4: 1 unobserved defect on an abandoned PR closed unmerged without checks/review.
  const pr4 = {
    kind: "pull", id: "pr-4", key: "pull:pr-4:0", regions: ["core"], revision: 0,
    bugs: [
      { id: "retire-hidden", type: "correctness", severity: 1, category: "maintainability", blocking: false, found: null, detectedBy: null, origin: 0 },
    ],
    resolved: [], repair: { initialQuality: 80, observedQuality: 100 },
  };
  produceTestingDefects(ctx, pr4);
  applyMergeToTesting(ctx, pr4, false);

  // Confirmed retired defects stay visible with retired status; unobserved retired defects never leak.
  const pub = testingSnapshot(ctx, false);
  assert.equal(pub.confirmedDefects.find(d => d.id === "pr-1:bug:retire-me")?.status, "retired");
  assert.equal(pub.confirmedDefects.some(d => d.id === "pr-4:bug:retire-hidden"), false);

  const truth = testingSnapshot(ctx, true).groundTruth;
  assert.equal(truth.population.repository.introduced, 5);
  assert.equal(truth.population.repository.resolved, 1);
  assert.equal(truth.population.repository.retired, 2);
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

  for (const attempt of [3, 4]) recordTestingTriageAndRepair(ctx, p, "alice", attempt * 60, run.testingCheckId, true, { attempt });
  initializeTesting(ctx, JSON.parse(JSON.stringify(saveTesting(ctx.testing))));
  for (const attempt of [4, 3]) {
    assert.equal(recordTestingInvestigation(ctx, "alice", run, "inconclusive", 0.2, { attempt }), true);
    assert.equal(ctx.testing.investigations.at(-1).effortHours, attempt / 60);
    const before = saveTesting(ctx.testing);
    assert.equal(recordTestingInvestigation(ctx, "alice", run, "inconclusive", 0.2, { attempt }), false);
    assert.deepEqual(saveTesting(ctx.testing), before);
  }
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

  for (const report of [
    { incidentId: "outage" },
    { incidentId: "inc-1", componentIds: ["hidden-subsystem"] },
    { incidentId: "inc-1", status: "rejected", investigationId: "wrong", evidenceIds: ["logs"] },
    { incidentId: "inc-1", status: "superseded", investigationId: "revised", evidenceIds: ["trace"] },
  ]) {
    for (const { ctx } of [worldLatent, worldClean]) {
      notifyTestingIncident(ctx, { ...report, participants: ["alice"] });
    }
    assert.deepEqual(organizationSnapshot(worldLatent.ctx), organizationSnapshot(worldClean.ctx));
    assert.deepEqual(testingSnapshot(worldLatent.ctx), testingSnapshot(worldClean.ctx));
    assert.deepEqual(inspectActorQualityBeliefs(worldLatent.ctx, "alice"), inspectActorQualityBeliefs(worldClean.ctx, "alice"));
    const replies = ({ ctx }) => {
      const world = { playbooks: {
        inspectTestingIncident: id => inspectTestingIncident(ctx, id),
        qualitySummary: () => qualitySummary(ctx),
      } };
      const query = `incident ${report.incidentId}`;
      return [testingCommandReply({ world }, query), testingCommandReply({ world }, "quality"),
        explainTownQualityState(world).incident(report.incidentId)];
    };
    assert.deepEqual(replies(worldLatent), replies(worldClean));
  }

  // Only a supported diagnosis changes trust and reveals the linked escape.
  const aliceProtBefore = worldLatent.ctx.testing.beliefs.get("alice").protectionConfidence;
  const carolEscapesBefore = worldLatent.ctx.testing.beliefs.get("carol")?.escapedDefectsObserved ?? 0;
  const incidentRes = notifyTestingIncident(worldLatent.ctx, {
    incidentId: "inc-1",
    componentIds: ["hidden-subsystem"],
    defectIds: ["pr-stealth:bug:stealth-1"],
    status: "confirmed", investigationId: "root-cause", evidenceIds: ["reproduction"],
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

  // An ID supplied by a player is not evidence, even when guessed correctly.
  assert.equal(interveneTesting(worldLatent.ctx, "report-incident", {
    incidentId: "inc-2",
    defectIds: ["pr-stealth:bug:stealth-2"],
    participants: ["bob"],
  }), true);
  assert.deepEqual(testingSnapshot(worldLatent.ctx).confirmedDefects, pubAfterIncident.confirmedDefects);
  notifyTestingIncident(worldLatent.ctx, {
    incidentId: "inc-2", defectIds: ["pr-stealth:bug:stealth-2"], participants: ["bob"],
  });
  assert.equal(testingSnapshot(worldLatent.ctx, false).economics.incidentCost, truthLatent.economics.incidentCost);
});

test("economic attribution, shared-incident base-cost deduplication, valuation policies, and reconciliation (Phase 2C.6)", () => {
  // 1. Direct ledger shared-incident base-cost deduplication & reconciliation:
  const ledger = createTestingLedger({
    incidentBaseCost: 2400,
    incidentSeverityCost: 4800,
  });
  const d1 = { id: "pr-1:bug:b1", severity: 0.5 };
  const d2 = { id: "pr-1:bug:b2", severity: 1.0 };
  const c1 = ledger.chargeIncident({
    incidentId: "inc-shared-1",
    defectId: d1.id,
    severity: d1.severity,
    tick: 500,
    attribution: { prId: "pr-1" },
  });
  const c2 = ledger.chargeIncident({
    incidentId: "inc-shared-1",
    defectId: d2.id,
    severity: d2.severity,
    tick: 500,
    attribution: { prId: "pr-1" },
  });
  assert.equal(c1.alreadyCharged, false);
  assert.equal(c2.alreadyCharged, false);
  // Repeat call for same incident + defect is idempotent:
  assert.equal(ledger.chargeIncident({ incidentId: "inc-shared-1", defectId: d1.id, severity: d1.severity, tick: 600 }).alreadyCharged, true);

  // Sum of individual chargeEscapedDefect calls would charge incidentBaseCost ($2400) TWICE:
  // d1 alone = 2400 + 4800*0.5 = 4800; d2 alone = 2400 + 4800*1.0 = 7200 => naive sum = 12000.
  // Shared-incident deduplication charges incidentBaseCost ($2400) ONCE + marginal severity (2400 + 4800 = 7200) => $9600!
  assert.equal(c1.amount + c2.amount, 9600);
  const d1Entries = ledger.entriesFor({ defectId: d1.id });
  const d2Entries = ledger.entriesFor({ defectId: d2.id });
  assert.equal(d1Entries.length, 1);
  assert.equal(d2Entries.length, 1);
  assert.equal(d1Entries[0].incidentId, "inc-shared-1");
  assert.equal(d2Entries[0].sharedBaseDeduplicated, true);

  const rec = ledger.reconcile({ repairHoursFromScheduler: 14.5 });
  assert.equal(rec.conserved, true);
  assert.equal(rec.residualUsd, 0);
  assert.equal(rec.totalExpenditureUsd, 9600);
  assert.equal(rec.physicalQuantities.repairLaborHours, 14.5);
  assert.equal(rec.humanLaborOverlapPolicy, "separate-domain-valuation-do-not-sum");

  // 2. Realized-incident valuation policy defers remediation cost until incident realization:
  const baseCfg = settings();
  const ctx = {
    seed: 21,
    now: 100,
    model: { name: "repo" },
    items: new Map(),
    roster: () => ["alice", "bob"],
    config: {
      ...baseCfg,
      testing: testingSettings({
        escapeValuationPolicy: "realized-incident",
        initialAssets: [
          {
            id: "unit-1",
            strategy: "traditional-ci",
            componentIds: ["other-module"],
            codeCoverage: 0.2,
            behavioralCoverage: 0.2,
            assertionStrength: 0.5,
            scenarioBreadth: 0.4,
            flakiness: 0,
            oracleQuality: 0.5,
          },
        ],
      }),
    },
    suites: { correctness: { reach: 100, assertion: 100 } },
    ledger: { correctness: { test: 0, review: 0, pending: 0, knownPending: 0 } },
  };
  initializeOrganization(ctx, undefined, []);
  initializeTesting(ctx);

  const p = {
    kind: "pull",
    id: "pr-realized",
    repo: "repo",
    key: "pr-realized",
    domain: "billing",
    regions: ["billing"],
    revision: 0,
    author: "alice",
    reviewers: ["bob"],
    bugs: [
      { id: "esc-a", type: "correctness", category: "functional", components: ["billing"], severity: 2, blocking: false, found: null, detectedBy: null, origin: 0 },
      { id: "esc-b", type: "correctness", category: "integration", components: ["billing"], severity: 3, blocking: false, found: null, detectedBy: null, origin: 0 },
    ],
    resolved: [],
    repair: { initialQuality: 80, observedQuality: 100 },
  };
  ctx.items.set(p.id, p);
  produceTestingDefects(ctx, p);
  applyMergeToTesting(ctx, p, true);
  // Repeated merge call does not double-charge or mutate escaped status:
  applyMergeToTesting(ctx, p, true);

  // Under realized-incident policy, merge alone charges $0 incident remediation!
  assert.equal(testingSnapshot(ctx, true).economics.incidentCost, 0);
  assert.equal(testingSnapshot(ctx, true).economicReconciliation.conserved, true);

  // Once a single production incident surfaces BOTH escaped billing defects together,
  // shared incidentBaseCost is charged once across the two defects:
  const inc = notifyTestingIncident(ctx, {
    incidentId: "inc-billing-outage",
    componentIds: ["billing"],
    defectIds: ["pr-realized:bug:esc-a", "pr-realized:bug:esc-b"],
    participants: ["alice", "bob"],
  });
  assert.equal(inc.matchedDefectIds.length, 2);
  const snapAfter = testingSnapshot(ctx, true);
  const pubAfter = testingSnapshot(ctx, false);
  assert.equal(snapAfter.economics.incidentCost > 0, true);
  assert.equal(pubAfter.economics.incidentCost, snapAfter.economics.incidentCost);
  assert.equal(snapAfter.economicReconciliation.conserved, true);
  assert.equal(pubAfter.economicReconciliation.conserved, true);
  const incEntries = ctx.testing.ledger.entriesFor({ incidentId: "inc-billing-outage" });
  assert.equal(incEntries.length, 2);
  assert.equal(incEntries.filter(e => e.sharedBaseDeduplicated).length, 1);
});

test("quality measurements, metric semantics, right-censoring, and Section 14 / Clover epistemic queries (Phase 2C.6)", () => {
  // Verify all 17 declarative quality metric definitions are registered with valid censoring/epistemic metadata:
  const expectedMetrics = [
    "introducedDefects",
    "observations",
    "confirmedDefects",
    "firstDiscoveries",
    "independentConfirmations",
    "duplicateDiscoveryEffortHours",
    "falsePositives",
    "confirmedFalseAlarms",
    "detectionLatencyHours",
    "diagnosisLatencyHours",
    "repairLatencyHours",
    "verificationLatencyHours",
    "escapedDefects",
    "incidents",
    "regressions",
    "residualDefects",
    "discoveryEfficiency",
  ];
  const metaRows = buildMetricsMetadata({ id: "quality-study", metrics: expectedMetrics });
  assert.equal(metaRows.length, expectedMetrics.length);
  for (const name of expectedMetrics) {
    assert.equal(Boolean(QUALITY_METRIC_DEFINITIONS[name]), true, `missing QUALITY_METRIC_DEFINITIONS.${name}`);
    const sem = metricDefinition({ id: "quality-study" }, name);
    assert.equal(typeof sem.unit, "string", `missing unit for ${name}`);
    assert.equal(["lower", "higher", "neutral"].includes(sem.direction), true, `invalid direction for ${name}`);
  }
  assert.equal(UNSUPPORTED_CROSS_MODEL_COMPARISONS.length >= 2, true);
  assert.equal(FAMILY_COMPARABLE_METRICS["testing-effectiveness"].includes("firstDiscoveries"), true);
  assert.equal(FAMILY_COMPARABLE_METRICS["native-town"].includes("confirmedDefects"), true);

  const baseCfg = settings({ developerModel: true });
  const ctx = {
    seed: 3,
    now: 1000,
    model: { name: "repo" },
    items: new Map(),
    roster: () => ["alice", "bob", "carol"],
    config: {
      ...baseCfg,
      testing: testingSettings({
        defaultStrategy: "traditional-ci",
        exploratoryAllocation: 0.4,
        initialAssets: [
          {
            id: "suite-core",
            strategy: "traditional-ci",
            componentIds: ["core"],
            codeCoverage: 1,
            behavioralCoverage: 1,
            assertionStrength: 1,
            scenarioBreadth: 1,
            flakiness: 0,
            oracleQuality: 1,
          },
        ],
      }),
    },
    suites: { correctness: { reach: 100, assertion: 100 } },
    ledger: { correctness: { test: 0, review: 0, pending: 0, knownPending: 0 } },
  };
  initializeOrganization(ctx, undefined, []);
  initializeTesting(ctx);

  const p = {
    kind: "pull",
    id: "pr-q",
    repo: "repo",
    key: "pr-q",
    domain: "core",
    regions: ["core"],
    revision: 0,
    author: "alice",
    reviewers: ["bob", "carol"],
    bugs: [
      // Bug 1: caught by CI + corroborated by exploratory review, investigated, repaired, and independently verified
      { id: "caught-1", type: "correctness", category: "functional", components: ["core"], severity: 3, blocking: true, found: null, detectedBy: null, origin: 0, resolved: false },
      // Bug 2: hidden latent defect on unexercised component that stays undetected (right-censored!)
      { id: "hidden-2", type: "correctness", category: "contract", components: ["shadow"], severity: 2, blocking: false, found: null, detectedBy: null, origin: 0, resolved: false },
    ],
    resolved: [],
    repair: { initialQuality: 75, observedQuality: 100 },
  };
  ctx.items.set(p.id, p);
  produceTestingDefects(ctx, p);

  const defects = ctx.testing.defects.get(p.key);
  const dCaught = defects.find(d => d.id === "pr-q:bug:caught-1");
  const dHidden = defects.find(d => d.id === "pr-q:bug:hidden-2");
  Object.assign(dCaught.discoverability, {
    reproducibility: 1,
    observability: 1,
    triggerComplexity: 0,
    domainKnowledgeRequired: 0,
    specificationAmbiguity: 0,
    environmentalSensitivity: 0,
  });
  Object.assign(dHidden.discoverability, {
    reproducibility: 0,
    observability: 0,
    triggerComplexity: 1,
    domainKnowledgeRequired: 1,
    specificationAmbiguity: 1,
  });

  // Step 1: CI check catches caught-1 at t=2800 (0.5h after introduction at t=1000)
  ctx.now = 2800;
  const run1 = { serial: 1, seconds: 30 };
  const checkRes = evaluateTestingOnPRCheck(ctx, p, run1);
  assert.equal(checkRes, "test");
  const checkId = run1.testingCheckId;

  // Step 2: Exploratory review by bob corroborates caught-1 (duplicate/independent confirmation effort!)
  ctx.now = 3600;
  evaluateExploratoryReviewTesting(ctx, p, "bob", 1800, 1800);

  // Step 3: Investigation by carol confirms caught-1 at t=4600
  ctx.now = 4600;
  recordTestingTriageAndRepair(ctx, p, "carol", 1200, checkId, true);
  assert.equal(recordTestingInvestigation(ctx, "carol", run1, "code", 0.9), true);
  const inv = ctx.testing.investigations.at(-1);
  assert.equal(inv.confirmedDefectIds.includes(dCaught.id), true);

  // Right-censoring BEFORE repair: caught-1 is confirmed & investigated, but unrepaired (1 censored repair)
  // and hidden-2 is undetected in truth (1 censored detection)!
  const truthMid = testingSnapshot(ctx, true);
  assert.equal(truthMid.qualityMeasurements.introducedDefects, 2);
  assert.equal(truthMid.qualityMeasurements.confirmedDefects, 1);
  assert.equal(truthMid.qualityMeasurements.firstDiscoveries, 1);
  assert.equal(truthMid.qualityMeasurements.censoring.undiscoveredDefects, 1);
  assert.equal(truthMid.qualityMeasurements.censoring.pendingRepairs, 1);
  assert.equal(truthMid.qualityMeasurements.detectionLatencyHours, 0.5);

  const pubMid = testingSnapshot(ctx, false);
  // Public view NEVER leaks introducedDefects or hidden-2 censoring count!
  assert.equal(pubMid.qualityMeasurements.introducedDefects, null);
  assert.equal(pubMid.qualityMeasurements.censoring.undiscoveredDefects, null);
  assert.equal(pubMid.qualityMeasurements.confirmedDefects, 1);

  // Step 4: Repair by alice at t=6400 + independent verification rerun at t=7300
  ctx.now = 6400;
  const caughtBug = p.bugs.find(b => b.id === "caught-1");
  caughtBug.resolved = true;
  caughtBug.resolvingRevision = 1;
  caughtBug.verificationStatus = "pending";
  p.resolved.push(caughtBug);
  p.bugs = p.bugs.filter(b => b.id !== "caught-1");
  p.revision = 1;
  p.repair.attempts = [{
    repairId: "rep-pr-q-1",
    revision: 1,
    actorId: "alice",
    at: ctx.now,
    effortSeconds: 1800,
    targetDefectIds: [dCaught.id],
    resolvedDefectIds: [dCaught.id],
    introducedDefectIds: [],
    verificationStatus: "pending",
  }];
  recordTestingTriageAndRepair(ctx, p, "alice", 1800, checkId, false);
  ctx.now = 7300;
  const verifyCheck = evaluateTestingOnPRCheck(ctx, p, { serial: 2, seconds: 30 });
  assert.equal(verifyCheck, null);

  // Multi-detector corroboration still credits avoided incident value AT MOST ONCE for dCaught:
  assert.equal(ctx.testing.creditedAvoidedDefectIds.has(defectKey(dCaught.identity)), true);
  assert.equal(ctx.testing.creditedAvoidedDefectIds.size, 1);

  const truthDone = testingSnapshot(ctx, true);
  assert.equal(truthDone.qualityMeasurements.censoring.pendingRepairs, 0);
  assert.equal(truthDone.qualityMeasurements.censoring.pendingVerifications, 0);
  assert.equal(truthDone.qualityMeasurements.repairLatencyHours > 0, true);
  assert.equal(truthDone.qualityMeasurements.verificationLatencyHours > 0, true);
  assert.equal(truthDone.economicReconciliation.conserved, true);

  // Section 14 inspection helpers & epistemic isolation:
  // Querying hidden latent defect with truth=false returns null — identical to unknown ID!
  assert.equal(inspectTestingDefect(ctx, dHidden.id, false), null);
  assert.equal(inspectTestingDefect(ctx, "non-existent-defect-id", false), null);
  // With truth=true, study harness can inspect latent defect:
  assert.equal(inspectTestingDefect(ctx, dHidden.id, true)?.id, dHidden.id);

  // Querying confirmed & verified defect returns full causal chain, attribution, and 0 duplicate ledger entries:
  const inspectedCaught = inspectTestingDefect(ctx, dCaught.id, false);
  assert.equal(inspectedCaught.id, dCaught.id);
  assert.equal(inspectedCaught.originChangeId, p.id);
  assert.equal(inspectedCaught.repairedBy.includes("alice"), true);
  assert.equal(inspectedCaught.independentlyVerified, true);
  assert.equal(inspectedCaught.exercisingAssets.some(a => a.id === "suite-core"), true);
  assert.equal(inspectedCaught.duplicateAttributionAudit.hasDuplicateEntryIds, false);
  assert.equal(inspectedCaught.duplicateAttributionAudit.avoidedCreditClaimedOnce, true);

  // Inspecting check run strips underlyingCause when truth=false and includes it when truth=true:
  const pubCheck = inspectTestingCheck(ctx, checkId, false);
  const truthCheck = inspectTestingCheck(ctx, checkId, true);
  assert.equal("underlyingCause" in pubCheck, false);
  assert.equal(truthCheck.underlyingCause, "genuine-defect");
  assert.equal(pubCheck.exercisingAssetIds.includes("suite-core"), true);

  // Inspecting actor quality beliefs returns observable trust rationale & role-attributed evidence:
  const carolBeliefs = inspectActorQualityBeliefs(ctx, "carol");
  assert.equal(carolBeliefs.actorId, "carol");
  assert.equal(carolBeliefs.testingBeliefs.truePositivesObserved >= 1, true);
  assert.equal(carolBeliefs.trustRationale.length >= 1, true);

  // Mock viewer with world.playbooks to test Clover /testing commands & explainTownQualityState:
  const mockWorld = {
    playbooks: {
      testingSnapshot: (truth = false) => testingSnapshot(ctx, truth),
      inspectDefect: (id, truth = false) => inspectTestingDefect(ctx, id, truth),
      inspectTestingEvidence: (id, receipt) => inspectTestingEvidence(ctx, id, receipt),
      inspectTestingCheck: (id, truth = false) => inspectTestingCheck(ctx, id, truth),
      inspectQualityBeliefs: actorId => inspectActorQualityBeliefs(ctx, actorId),
      qualitySummary: (truth = false) => qualitySummary(ctx, truth),
    },
  };
  const mockViewer = { world: mockWorld };

  // Clover /testing inspect on hidden defect vs unknown defect produces identical non-leaking message:
  const replyHidden = testingCommandReply(mockViewer, `inspect ${dHidden.id}`);
  const replyUnknown = testingCommandReply(mockViewer, `inspect ${dHidden.id}-does-not-exist`);
  assert.equal(replyHidden.includes("No confirmed defect found"), true);
  assert.equal(
    replyHidden.replaceAll(dHidden.id, "X"),
    replyUnknown.replaceAll(`${dHidden.id}-does-not-exist`, "X"),
  );

  // Clover /testing inspect on confirmed defect, /testing check, /testing trust, and /testing quality:
  const replyCaught = testingCommandReply(mockViewer, `inspect ${dCaught.id}`);
  assert.equal(replyCaught.includes(`**Defect ${dCaught.id}**`), true);
  assert.equal(replyCaught.includes("independentlyVerified: yes"), true);
  assert.match(replyCaught, /not statistical independence/);
  const receiptId = inspectTestingDefect(ctx, dCaught.id).firstDiscovery.evidenceId;
  assert.match(testingCommandReply(mockViewer, `evidence ${dCaught.id} ${receiptId}`), /Confirmed evidence processed/);
  assert.match(testingCommandReply(mockViewer, `evidence ${dHidden.id} ${receiptId}`), /No confirmed receipt/);

  const replyCheck = testingCommandReply(mockViewer, `check ${checkId}`);
  assert.equal(replyCheck.includes(`**Check ${checkId}**`), true);
  assert.equal(replyCheck.includes("genuine-defect"), false);

  const replyTrust = testingCommandReply(mockViewer, "trust carol");
  assert.equal(replyTrust.includes("**Quality beliefs for carol**"), true);

  const replyQuality = testingCommandReply(mockViewer, "quality");
  assert.equal(replyQuality.includes("**Observable quality summary** (mode: observable)"), true);
  assert.equal(replyQuality.includes("conserved: yes"), true);

  const townExplained = explainTownQualityState(mockWorld, { truth: false });
  assert.equal(townExplained.summary().epistemicMode, "observable");
  assert.equal(townExplained.defect(dCaught.id).id, dCaught.id);
  assert.equal("underlyingCause" in townExplained.check(checkId), false);
  assert.equal(townExplained.conservesQualityEconomics().conserved, true);
  assert.equal(townExplained.conservesDefectPopulation().epistemicRestricted, true);
});

test("scientific validation discrepancy reassessment classifies all 4 post-#597 discrepancies and resolves weak-oracle-coverage-gap without tuning (Phase 2C.7)", () => {
  assert.deepEqual(VALIDATION_DISCREPANCY_CAUSES, [
    "identity-error",
    "duplicate-detection",
    "missing-exposure",
    "incorrect-attribution",
    "measurement-limitation",
    "parameter-uncertainty",
    "structural-model-inadequacy",
  ]);
  assert.equal(TESTING_VALIDATION_DISCREPANCIES.length, 4);

  const catalog = JSON.parse(
    readFileSync(new URL("../spec/empirical/testing-evidence.json", import.meta.url), "utf8"),
  );
  const catalogCheck = verifyEvidenceCatalog(catalog);
  assert.equal(catalogCheck.valid, true);
  assert.equal(catalogCheck.discrepancyCount, 4);

  const reassessment = reassessValidationDiscrepancies();
  assert.equal(reassessment.beforeSummary.patternsPassedCount, 4);
  assert.equal(reassessment.afterSummary.patternsPassedCount, 5);
  assert.deepEqual(reassessment.resolvedIds, ["weak-oracle-coverage-gap"]);
  assert.deepEqual(reassessment.unresolvedIds, [
    "interface-volatility-maintenance",
    "maintenance-starvation-decay",
    "independent-review-plus-exploration-for-agents",
  ]);

  const byId = new Map(reassessment.discrepancies.map(d => [d.id, d]));
  const weakOracle = byId.get("weak-oracle-coverage-gap");
  assert.equal(weakOracle.diagnostics.passedAfterConsolidation, true);
  assert.equal(
    weakOracle.diagnostics.after.generativeActualDetection <
      weakOracle.diagnostics.after.exploratoryActualDetection,
    true,
  );

  const volatility = byId.get("interface-volatility-maintenance");
  assert.equal(volatility.diagnostics.passedAfterConsolidation, false);
  assert.equal(volatility.diagnostics.exogenousIntroducedDefectDelta > 0, true);
  assert.equal(volatility.diagnostics.unpaidBacklogDeltaUsd > 0, true);

  const starvation = byId.get("maintenance-starvation-decay");
  assert.equal(starvation.diagnostics.passedAfterConsolidation, false);
  assert.equal(
    starvation.diagnostics.historicalApproximationEscapedDefects >
      starvation.diagnostics.rawStarvedEscapedDefects,
    true,
  );

  const agentIndep = byId.get("independent-review-plus-exploration-for-agents");
  assert.equal(agentIndep.diagnostics.passedAfterConsolidation, false);
  assert.equal(agentIndep.diagnostics.historicalBundle.confounded, true);
  assert.equal(agentIndep.diagnostics.historicalBundle.heldOutDelta, -14.333);
  const { paired } = agentIndep.diagnostics;
  assert.equal(paired.effects.length, 7);
  for (const effect of paired.effects) {
    assert.deepEqual(effect.factors, [effect.arm]);
    assert.equal(effect.decision, "insufficient-evidence");
    assert.equal(effect.ci95.length, 2);
  }
  for (const { factors: [a, b], interaction } of paired.factorial) {
    const outcome = id => paired.exposure[id].escapedDefects;
    assert.ok(Math.abs(interaction.delta - (outcome(`${a}+${b}`) - outcome(a) - outcome(b) + outcome("control"))) < .0003);
  }
  const fixed = starvation.diagnostics.fixedCreation.exposure;
  assert.equal(fixed.control.plannedCreationHours, fixed.starved.plannedCreationHours);
  assert.notEqual(fixed.starved.plannedMaintenanceHours, fixed.control.plannedMaintenanceHours);
  assert.throws(() => reassessValidationDiscrepancies({ heldOutSeeds: [11] }), /disjoint/);
  assert.throws(() => reassessValidationDiscrepancies({ heldOutSeeds: [1, 1] }), /distinct/);
});

test("Section 13 invariant matrix: deterministic non-redrawing, failed repair, reviewer-to-fixer eligibility, false-positive/flaky checks, mid-repair restore, and observational purity (Phase 2C.7)", () => {
  const baseCfg = settings({ developerModel: true });
  const ctx = {
    seed: 17,
    now: 500,
    model: { name: "repo", byId: new Map([["pr-s13", { id: "pr-s13", size: 100, work: { coupling: 0 } }]]), debt: null },
    items: new Map(),
    roster: () => ["author", "bob", "carol"],
    config: {
      ...baseCfg,
      testing: testingSettings({
        defaultStrategy: "traditional-ci",
        initialAssets: [
          // Deterministic suite covering "ui" only; misses "backend" defect on unchanged revision across reruns:
          {
            id: "det-ui",
            strategy: "traditional-ci",
            componentIds: ["ui"],
            codeCoverage: 1,
            behavioralCoverage: 1,
            assertionStrength: 1,
            scenarioBreadth: 1,
            flakiness: 0,
            oracleQuality: 1,
          },
        ],
      }),
      repair: {
        ...baseCfg.repair,
        repairQuality: 0, // force incomplete/failed repair on first attempt
        dispersion: 0,
        sigma: 0.1,
        componentFactor: 0,
        couplingFactor: 0,
        debtFactor: 0,
        scopeFactor: 0,
        blockingPercent: 100,
        categories: [{ kind: "logic", category: "functional", weight: 100, meanMinutes: 20 }],
      },
      defects: { ...baseCfg.defects, densityPerKloc: 0, experienceFactor: 0, historyFactor: 0 },
    },
    suites: { correctness: { reach: 100, assertion: 100, notice: 100, repair: 0 } },
    ledger: { correctness: { initial: 1, regressions: 0, removed: 0, escaped: 0, pending: 1, test: 0, review: 0, knownPending: 0, failed: 0 } },
  };
  initializeOrganization(ctx, undefined, []);
  initializeTesting(ctx);

  // 1. Repeated unchanged deterministic test -> No artificial detection opportunity:
  const p = {
    kind: "pull",
    id: "pr-s13",
    repo: "repo",
    episode: 1,
    key: "pr-s13",
    domain: "backend",
    regions: ["backend"],
    revision: 0,
    history: [],
    author: "author",
    contributors: ["author"],
    reviewers: [],
    votes: [],
    bugs: [{
      id: "b-main",
      pr: "pr-s13",
      type: "correctness",
      kind: "logic",
      category: "functional",
      components: ["backend"],
      severity: 2,
      blocking: true,
      initialMinutes: 20,
      remainingMinutes: 20,
      units: 120000,
      attempts: 0,
      found: null,
      detectedBy: null,
      origin: 0,
      assigned: false,
      resolved: false,
      resolvingRevision: null,
    }],
    resolved: [],
    quality: 80,
    repair: {
      initialSize: 100, initialQuality: 80, initialObservedQuality: 100, observedQuality: 100,
      attempts: [], requestedAt: null, firstRequest: null, lastSubmission: null,
      repairWaitSeconds: 0, reviewWaitSeconds: 0, ciSeconds: 0, flowSeconds: 0, reviewSeconds: 0,
      humanSeconds: 0, agentSeconds: 0, preparationSeconds: 0, verificationSeconds: 0,
      activeMinutes: 0, completedUnits: 0, reviews: 0, escalations: 0, implementationSeconds: 0,
    },
  };
  ctx.items.set(p.id, p);
  produceTestingDefects(ctx, p);
  for (let s = 1; s <= 3; s++) {
    assert.equal(evaluateTestingOnPRCheck(ctx, p, { serial: s, seconds: 20 }), null);
  }
  assert.equal(ctx.testing.defects.get(p.key)[0].status, "latent");

  // 2. False-positive check & flaky failure followed by success -> No fabricated defect, preserved evidence & uncertainty:
  const cleanPr = {
    kind: "pull", id: "pr-clean", repo: "repo", key: "pr-clean", domain: "ui", regions: ["ui"],
    revision: 0, author: "author", contributors: ["author"], reviewers: [], votes: [],
    bugs: [], resolved: [], repair: { initialQuality: 100, observedQuality: 100 },
  };
  ctx.items.set(cleanPr.id, cleanPr);
  ctx.testing.assets.push({
    ...ctx.testing.assets[0],
    id: "flaky-ui",
    flakiness: 1,
  });
  const flakyRun = { serial: 1, seconds: 15 };
  assert.equal(evaluateTestingOnPRCheck(ctx, cleanPr, flakyRun), "flake");
  // Zero fabricated software defects:
  assert.equal(cleanPr.bugs.length, 0);
  assert.equal(ctx.testing.defects.get(cleanPr.key).length, 0);
  assert.equal(ctx.ledger.correctness.test, 0);

  // Flaky asset stabilizes on retry -> passing check, while earlier flaky failure remains preserved in history:
  ctx.testing.assets.at(-1).flakiness = 0;
  const passRun = { serial: 2, seconds: 15 };
  assert.equal(evaluateTestingOnPRCheck(ctx, cleanPr, passRun), null);
  const recentPubChecks = testingSnapshot(ctx, false).recentChecks;
  assert.equal(recentPubChecks.some(c => c.checkId === flakyRun.testingCheckId && c.conclusion === "failure"), true);
  assert.equal(recentPubChecks.some(c => c.checkId === passRun.testingCheckId && c.conclusion === "success"), true);
  assert.equal(testingSnapshot(ctx, true).qualityMeasurements.censoring.pendingDiagnoses >= 1, true);

  // 3. Restore during mid-repair -> Stable identities and remaining work:
  p.bugs[0].found = "review";
  p.bugs[0].detectedBy = "bob";
  p.bugs[0].assigned = true;
  p.bugs[0].units = 60000;
  p.bugs[0].remainingMinutes = 10;
  p.repair.humanSeconds = 600;
  p.repair.activeMinutes = 10;
  p.repair.completedUnits = 60000;
  ctx.ledger.correctness.review = 1;
  ctx.ledger.correctness.knownPending = 1;
  validateDefects(p);
  const midSavedTesting = JSON.parse(JSON.stringify(saveTesting(ctx.testing)));
  const midSavedPull = JSON.parse(JSON.stringify(p));
  initializeTesting(ctx, midSavedTesting);
  validateDefects(midSavedPull);
  assert.equal(midSavedPull.bugs[0].identity.defectId, "pr-s13:bug:b-main");
  assert.equal(midSavedPull.bugs[0].remainingMinutes, 10);
  assert.equal(ctx.testing.defects.get(p.key)[0].id, "pr-s13:bug:b-main");

  // 4. Failed repair + Reviewer becomes fixer -> Original defect remains outstanding, bob becomes ineligible on rev 1:
  assert.equal(isContributor(p, "bob"), false);
  p.bugs[0].units = 0;
  p.bugs[0].remainingMinutes = 0;
  revise(ctx, p, { id: "bob" }, { findings: ["b-main"], changedLines: 0, productiveSeconds: 600, assisted: false });
  produceTestingDefects(ctx, p);
  assert.equal(p.bugs.length, 1);
  assert.equal(p.bugs[0].identity.defectId, "pr-s13:bug:b-main");
  assert.equal(p.bugs[0].resolved, false);
  assert.equal(p.repair.attempts[0].incompleteDefectIds.includes("pr-s13:bug:b-main"), true);
  assert.equal(ctx.ledger.correctness.failed, 1);
  // Reviewer bob pushed rev 1 -> bob is now a contributor on rev 1 and ineligible to self-approve:
  assert.equal(isContributor(p, "bob"), true);
  // Unexercised suite ("ui" only) cannot verify a "backend" repair:
  evaluateTestingOnPRCheck(ctx, p, { serial: 4, seconds: 20 });
  assert.equal(p.repair.attempts[0].verificationStatus, "pending");
  // Exercised backend check verifies the incomplete repair -> "failed":
  findDefects(ctx, p);
  assert.equal(p.repair.attempts[0].verificationStatus, "pending");
  verifyTestingRepairs(ctx, p, "CI", "backend-check", {
    suiteAssets: [{ status: "active", componentIds: ["backend"] }], conclusion: "failure",
    detectedDefectIds: ["pr-s13:bug:b-main"],
  });
  assert.equal(p.repair.attempts[0].verificationStatus, "failed");

  // Carol pushes successful fix on rev 2 -> carol is contributor on rev 2, bob becomes eligible again (most-recent-push rule):
  ctx.config.repair.repairQuality = 100;
  ctx.suites.correctness.repair = 100;
  p.bugs[0].assigned = true;
  p.bugs[0].units = 0;
  p.bugs[0].remainingMinutes = 0;
  revise(ctx, p, { id: "carol" }, { findings: ["b-main"], changedLines: 0, productiveSeconds: 600, assisted: false });
  produceTestingDefects(ctx, p);
  assert.equal(p.bugs.length, 0);
  assert.equal(p.resolved.length, 1);
  assert.equal(isContributor(p, "carol"), true);
  assert.equal(isContributor(p, "bob"), false);
  // Self-verification by fixer carol and unexercised "ui"-only suite (serial 5) must keep repair pending:
  verifyNativeRepairs(p, "carol", { at: ctx.now });
  assert.equal(p.repair.attempts.at(-1).verificationStatus, "pending");
  evaluateTestingOnPRCheck(ctx, p, { serial: 5, seconds: 20 });
  assert.equal(p.repair.attempts.at(-1).verificationStatus, "pending");
  verifyNativeRepairs(p, "bob", { at: ctx.now });
  assert.equal(p.repair.attempts.at(-1).verificationStatus, "passed");
  assert.equal(p.repair.attempts.at(-1).independentlyVerified, true);

  // 5. Repeated observation -> Zero mutation across testing/org/pull state:
  const stateBeforeObs = JSON.stringify({
    testing: saveTesting(ctx.testing),
    pull: p,
    org: organizationSnapshot(ctx),
  });
  for (let i = 0; i < 4; i++) {
    testingSnapshot(ctx, false);
    testingSnapshot(ctx, true);
    qualitySummary(ctx, false);
    qualitySummary(ctx, true);
    inspectTestingDefect(ctx, "pr-s13:bug:b-main", false);
    inspectTestingDefect(ctx, "pr-s13:bug:b-main", true);
    inspectTestingCheck(ctx, flakyRun.testingCheckId, false);
    inspectTestingCheck(ctx, flakyRun.testingCheckId, true);
    inspectActorQualityBeliefs(ctx, "bob");
    organizationSnapshot(ctx);
  }
  const stateAfterObs = JSON.stringify({
    testing: saveTesting(ctx.testing),
    pull: p,
    org: organizationSnapshot(ctx),
  });
  assert.equal(stateAfterObs, stateBeforeObs);
});

test("persistence migration, reference validation, bounded compaction, and frozen observational purity (Phase 2C.8)", () => {
  const baseCfg = settings({ developerModel: true });
  const makeCtx = () => ({
    seed: 808,
    now: 500,
    model: { name: "repo", byId: new Map(), debt: null },
    roster: () => ["alice", "bob"],
    items: new Map(),
    jobs: new Map(),
    org: null,
    config: {
      ...baseCfg,
      testing: testingSettings({
        defaultStrategy: "traditional-ci",
        secondaryStrategies: ["exploratory"],
        initialAssets: [
          {
            id: "ci-core",
            strategy: "traditional-ci",
            componentIds: ["core"],
            codeCoverage: 0.95,
            behavioralCoverage: 0.9,
            assertionStrength: 0.9,
            scenarioBreadth: 0.85,
            flakiness: 0,
            oracleQuality: 0.9,
          },
        ],
      }),
    },
  });

  // 1. Historical pre-2C snapshot migration without fabricating unknown attribution:
  const ctxHist = makeCtx();
  initializeOrganization(ctxHist, undefined, []);
  initializeTesting(ctxHist);
  const baseSaved = JSON.parse(JSON.stringify(saveTesting(ctxHist.testing)));
  const legacySaved = {
    ...baseSaved,
    defects: [
      ["legacy-pr-1", [{
        id: "legacy-def-1",
        repository: "org/app",
        ownerTeam: "core",
        severity: 0.6,
        introducedAt: 100,
        codeRevision: "0",
        propagationRisk: 0.3,
        status: "confirmed",
        discoverability: {
          category: "functional-logic",
          reproducibility: 0.9,
          observability: 0.8,
          triggerComplexity: 0.3,
          domainKnowledgeRequired: 0.3,
          specificationAmbiguity: 0.2,
          regression: false,
          affectedComponents: ["core"],
        },
        discoveredBy: ["legacy-ci"],
        evidence: [],
        firstObservedAt: 120,
        confirmedAt: 120,
        firstDiscoverySource: "automated",
      }]],
    ],
    resolvedDefects: [{
      id: "legacy-def-2",
      repository: "org/app",
      ownerTeam: "core",
      severity: 0.5,
      introducedAt: 50,
      codeRevision: "0",
      propagationRisk: 0.3,
      status: "fixed",
      discoverability: {
        category: "boundary-conditions",
        reproducibility: 0.9,
        observability: 0.8,
        triggerComplexity: 0.3,
        domainKnowledgeRequired: 0.3,
        specificationAmbiguity: 0.2,
        regression: false,
        affectedComponents: ["core"],
      },
      discoveredBy: ["legacy-review"],
      evidence: [{
        strategy: "manual",
        channel: "review",
        observedAt: 80,
        confirmedAt: 80,
      }],
      firstObservedAt: 80,
      confirmedAt: 80,
      fixedAt: 95,
      firstDiscoverySource: "review",
    }],
  };
  delete legacySaved.population;
  delete legacySaved.archivedTotals;
  delete legacySaved.retiredDefects;
  delete legacySaved.investigations;
  delete legacySaved.repairs;
  delete legacySaved.introducedDefectIds;
  delete legacySaved.settledDefectIds;

  initializeTesting(ctxHist, legacySaved);
  const migratedOpen = inspectTestingDefect(ctxHist, "legacy-def-1", false);
  assert.equal(migratedOpen.originChangeId, "legacy-pr-1");
  assert.equal(migratedOpen.firstDiscovery.actorId, null);
  assert.equal(migratedOpen.firstDiscovery.historicalAttributionUnknown, true);
  const migratedFixed = inspectTestingDefect(ctxHist, "legacy-def-2", false);
  assert.equal(migratedFixed.firstDiscovery.actorId, null);
  assert.equal(typeof migratedFixed.supportingEvidence[0].evidenceId, "string");
  assert.equal(qualitySummary(ctxHist, true).population.repository.conserved, true);

  // Historical pre-2C native PR defects remain valid, while corrupted identity/attempt references fail:
  const legacyNativePull = {
    id: "pr-hist",
    regions: ["core"],
    revision: 1,
    quality: 80,
    bugs: [{
      id: "b1", pr: "pr-hist", type: "correctness", kind: "logic", category: "functional",
      components: ["core"], severity: 2, blocking: true, initialMinutes: 10, remainingMinutes: 10,
      units: 60000, attempts: 0, found: null, detectedBy: null, origin: 0, assigned: false,
      resolved: false, resolvingRevision: null,
    }],
    resolved: [{
      id: "b0", pr: "pr-hist", type: "correctness", kind: "logic", category: "functional",
      components: ["core"], severity: 2, blocking: true, initialMinutes: 10, remainingMinutes: 0,
      units: 0, attempts: 0, found: "test", detectedBy: "test", origin: 0, assigned: true,
      resolved: true, resolvingRevision: 1,
    }],
    repair: {
      initialSize: 100, initialQuality: 70, initialObservedQuality: 85, observedQuality: 100,
      requestedAt: null, firstRequest: null, lastSubmission: null,
      repairWaitSeconds: 0, reviewWaitSeconds: 0, ciSeconds: 0, flowSeconds: 0, reviewSeconds: 0,
      humanSeconds: 600, agentSeconds: 0, preparationSeconds: 0, verificationSeconds: 0,
      activeMinutes: 10, completedUnits: 60000, reviews: 0, escalations: 0, implementationSeconds: 0,
    },
  };
  validateDefects(legacyNativePull);
  assert.throws(() => validateDefects({
    ...legacyNativePull,
    bugs: [{
      ...legacyNativePull.bugs[0],
      identity: {
        defectId: "pr-hist:bug:b1",
        repositoryId: "default",
        originatingChangeId: "pr-hist",
        originatingRevision: "0",
        introducedAt: 0,
        affectedComponents: ["core"],
        parentDefectId: "pr-hist:bug:b1",
        originatingRepairId: null,
      },
    }],
  }), /Invalid defect identity|Invalid saved repair finding/);
  assert.throws(() => validateDefects({
    ...legacyNativePull,
    repair: {
      ...legacyNativePull.repair,
      attempts: [{
        repairId: "rep-bad",
        verificationStatus: "pending",
        resolvedDefectIds: ["d1"],
        incompleteDefectIds: ["d1"],
      }],
    },
  }), /Invalid saved repair model/);

  // 2. Corrupted reference validation on restore:
  const validSaved = JSON.parse(JSON.stringify(saveTesting(ctxHist.testing)));
  assert.throws(() => initializeTesting(makeCtx(), {
    ...validSaved,
    resolvedDefects: [...validSaved.resolvedDefects, { ...validSaved.defects[0][1][0] }],
  }), /duplicate or conflicting defect ID/);
  assert.throws(() => initializeTesting(makeCtx(), {
    ...validSaved,
    checkLog: [
      { checkId: "dup-check", conclusion: "failure" },
      { checkId: "dup-check", conclusion: "success" },
    ],
  }), /Invalid saved testing checkLog references/);
  assert.throws(() => initializeTesting(makeCtx(), {
    ...validSaved,
    investigations: [{
      investigationId: "inv-bad",
      checkId: "c1",
      defectIds: ["legacy-def-1"],
      confirmedDefectIds: ["not-in-defect-ids"],
    }],
  }), /Invalid saved testing investigation defect references/);
  assert.throws(() => initializeTesting(makeCtx(), {
    ...validSaved,
    investigations: [{
      investigationId: "inv-self",
      checkId: "c1",
      supersedesInvestigationId: "inv-self",
      defectIds: [],
      confirmedDefectIds: [],
    }],
  }), /Invalid saved testing investigation references/);
  assert.throws(() => initializeTesting(makeCtx(), {
    ...validSaved,
    repairs: [{
      repairId: "rep-overlap",
      resolvedDefectIds: ["legacy-def-1"],
      incompleteDefectIds: ["legacy-def-1"],
    }],
  }), /Invalid saved testing repair defect overlap/);
  assert.throws(() => initializeTesting(makeCtx(), {
    ...validSaved,
    population: { ...validSaved.population, introduced: 999 },
  }), /Invalid saved testing population conservation/);

  // 3. Bounded compaction preserves unresolved records & conserves cumulative quality measurements:
  const ctxCompact = makeCtx();
  initializeOrganization(ctxCompact, undefined, []);
  initializeTesting(ctxCompact);

  // Create an open PR with an uninvestigated failed check that must survive >96 checkLog compaction:
  const pinnedOpenPr = {
    kind: "pull", id: "pr-pinned", repo: "repo", key: "pr-pinned", domain: "core", regions: ["core"],
    revision: 0, author: "alice", contributors: ["alice"], reviewers: [], votes: [],
    bugs: [], resolved: [], repair: { initialQuality: 100, observedQuality: 100 },
  };
  ctxCompact.items.set(pinnedOpenPr.id, pinnedOpenPr);
  ctxCompact.testing.assets[0].flakiness = 1;
  const pinnedFlakeRun = { serial: 1, seconds: 15 };
  assert.equal(evaluateTestingOnPRCheck(ctxCompact, pinnedOpenPr, pinnedFlakeRun), "flake");
  const pinnedCheckId = pinnedFlakeRun.testingCheckId;

  // Flood >110 false-positive checks on a closed/non-open PR and verify pinned open check + cumulative counts survive:
  const closedPr = {
    kind: "pull", id: "pr-closed-flood", repo: "repo", key: "pr-closed-flood", domain: "core", regions: ["core"],
    revision: 0, author: "alice", contributors: ["alice"], reviewers: [], votes: [],
    bugs: [], resolved: [], repair: { initialQuality: 100, observedQuality: 100 },
  };
  for (let s = 1; s <= 110; s++) {
    evaluateTestingOnPRCheck(ctxCompact, closedPr, { serial: s, seconds: 15 });
  }
  assert.equal(ctxCompact.testing.checkLog.length <= 96, true);
  assert.equal(ctxCompact.testing.checkById.has(pinnedCheckId), true);
  assert.equal(inspectTestingCheck(ctxCompact, pinnedCheckId, false)?.checkId, pinnedCheckId);
  const compactTruthMeas = qualitySummary(ctxCompact, true).qualityMeasurements;
  assert.equal(compactTruthMeas.falsePositives, 111);
  assert.equal(compactTruthMeas.observations, 111);

  // Verify >64 per-defect evidence compaction preserves first observation, first confirmation, and cumulative observations:
  ctxCompact.testing.assets[0].flakiness = 0;
  const multiEvPr = {
    kind: "pull", id: "pr-multiev", repo: "repo", key: "pr-multiev", domain: "core", regions: ["core"],
    revision: 0, author: "alice", contributors: ["alice"], reviewers: [], votes: [],
    bugs: [{
      id: "b-ev", pr: "pr-multiev", type: "correctness", kind: "logic", category: "functional",
      components: ["core"], severity: 2, blocking: true, initialMinutes: 10, remainingMinutes: 10,
      units: 60000, attempts: 0, found: "review", detectedBy: "bob", origin: 0, assigned: false,
      resolved: false, resolvingRevision: null,
    }],
    resolved: [], repair: { initialQuality: 80, observedQuality: 80 },
  };
  ctxCompact.items.set(multiEvPr.id, multiEvPr);
  produceTestingDefects(ctxCompact, multiEvPr);
  const evDefect = ctxCompact.testing.defects.get(multiEvPr.key)[0];
  evaluateExploratoryReviewTesting(ctxCompact, multiEvPr, "bob", 3600, 3600);
  recordTestingEvidence(evDefect, {
    strategy: "traditional-ci",
    actor: "ci",
    channel: "automated",
    checkId: "inv-linked-check",
    observedAt: 1005,
    confirmedAt: 1005,
  });
  evDefect.evidence.at(-1).investigationId = "inv-keep";
  for (let i = 0; i < 85; i++) {
    recordTestingEvidence(evDefect, {
      strategy: "exploratory",
      actor: i % 2 === 0 ? "bob" : "alice",
      channel: "exploratory",
      checkId: `exp-session-${i}`,
      observedAt: 1100 + i,
      confirmedAt: 1100 + i,
    });
  }
  assert.equal(evDefect.evidence.length, 64);
  assert.equal((evDefect.archivedEvidenceCount ?? 0) > 0, true);
  assert.equal(evDefect.evidence.some(e => e.investigationId === "inv-keep"), true);
  const inspectedEvDefect = inspectTestingDefect(ctxCompact, evDefect.id, false);
  assert.equal(inspectedEvDefect.firstDiscovery.actorId, "bob");
  assert.equal(inspectedEvDefect.confirmations.some(c => c.actorId === "bob"), true);
  assert.equal(inspectedEvDefect.independentConfirmers.includes("bob"), false);
  assert.equal(
    qualitySummary(ctxCompact, false).qualityMeasurements.observations,
    111 + evDefect.evidence.length + (evDefect.archivedEvidenceCount ?? 0),
  );

  // Verify incident linkage in inspectTestingDefect uses canonical defectIds:
  applyMergeToTesting(ctxCompact, multiEvPr, true);
  notifyTestingIncident(ctxCompact, {
    incidentId: "inc-2c8",
    defectIds: [evDefect.id],
    participants: ["alice"],
  });
  const postIncidentDefect = inspectTestingDefect(ctxCompact, evDefect.id, false);
  assert.equal(postIncidentDefect.incidents.some(inc => inc.incidentId === "inc-2c8"), true);

  // 4. Strict Object.freeze non-mutation observational purity:
  const deepFreeze = value => {
    if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
    if (value instanceof Map || value instanceof Set) return value;
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    return value;
  };
  const frozenCtx = makeCtx();
  initializeOrganization(frozenCtx, undefined, []);
  initializeTesting(frozenCtx, JSON.parse(JSON.stringify(saveTesting(ctxCompact.testing))));
  deepFreeze(frozenCtx.testing.population);
  deepFreeze(frozenCtx.testing.archivedTotals);
  deepFreeze(frozenCtx.testing.stats);
  deepFreeze(frozenCtx.testing.resolvedDefects);
  deepFreeze(frozenCtx.testing.retiredDefects);
  deepFreeze(frozenCtx.testing.checkLog);
  deepFreeze(frozenCtx.testing.investigations);
  deepFreeze(frozenCtx.testing.repairs);
  deepFreeze(frozenCtx.testing.incidents);
  Object.freeze(frozenCtx.testing);

  assert.ok(testingSnapshot(frozenCtx, false));
  assert.ok(testingSnapshot(frozenCtx, true));
  assert.ok(qualitySummary(frozenCtx, false));
  assert.ok(qualitySummary(frozenCtx, true));
  assert.ok(inspectTestingDefect(frozenCtx, evDefect.id, false));
  assert.ok(inspectTestingDefect(frozenCtx, evDefect.id, true));
  assert.ok(inspectTestingCheck(frozenCtx, pinnedCheckId, false));
  assert.ok(inspectTestingCheck(frozenCtx, pinnedCheckId, true));
});

test("Wave 3 consolidation invariants: green-check epistemic purity, public attribution filtering, >64 investigated evidence cap, >512 hidden-escape/retired compaction, and incident/ledger atomicity", () => {
  // 1. chargeIncident validation atomicity (no poisoned deduplication sets on invalid inputs):
  const ledger = createTestingLedger({}, null, 2);
  assert.throws(() => ledger.chargeIncident({
    incidentId: "inc-atomic",
    defectId: "def-atomic",
    severity: 0.5,
    tick: -10,
  }), /tick/i);
  assert.equal(ledger.reconcile().sharedIncidentsCount, 0);
  const validCharge = ledger.chargeIncident({
    incidentId: "inc-atomic",
    defectId: "def-atomic",
    severity: 0.5,
    tick: 10,
  });
  assert.equal(validCharge.alreadyCharged, false);
  assert.equal(validCharge.sharedBaseDeduplicated, false);

  // 2. Green-check epistemic purity on unobserved incomplete repair:
  const ctx = context();
  ctx.config.developers = { alice: { id: "alice", competency: 85 }, bob: { id: "bob", competency: 85 } };
  initializeOrganization(ctx, undefined, []);
  initializeTesting(ctx);
  const prEpistemic = {
    kind: "pull", id: "pr-epistemic", key: "pr-epistemic", regions: ["core"], revision: 1,
    bugs: [{
      id: "latent-still-broken", type: "correctness", severity: 2, category: "functional",
      blocking: true, found: null, detectedBy: null, origin: 0,
    }],
    resolved: [],
    repair: {
      initialQuality: 80,
      observedQuality: 100,
      attempts: [{
        repairId: "rep-green-1",
        actorId: "alice",
        revision: 1,
        resultingRevision: 1,
        outcome: "incomplete",
        verificationStatus: "pending",
        targetDefectIds: ["pr-epistemic:bug:latent-still-broken"],
        resolvedDefectIds: [],
        incompleteDefectIds: ["pr-epistemic:bug:latent-still-broken"],
        introducedDefectIds: [],
      }],
    },
  };
  produceTestingDefects(ctx, prEpistemic);
  verifyTestingRepairs(ctx, prEpistemic, "CI", "check:green", {
    suiteAssets: ctx.testing.assets,
    conclusion: "success",
  });
  // CI passed and the remaining defect is unobserved -> repair passes epistemically without reading ground-truth incompleteDefectIds.
  assert.equal(prEpistemic.repair.attempts[0].verificationStatus, "passed");

  // 3. Public attribution filtering in inspectTestingCheck + observable regression escape metrics:
  const prReg = {
    kind: "pull", id: "pr-reg", key: "pr-reg", regions: ["core"], revision: 1,
    bugs: [
      { id: "confirmed-bug", type: "correctness", severity: 2, category: "functional", blocking: true, found: "test", detectedBy: "test", origin: 0 },
      { id: "hidden-bug", type: "correctness", severity: 2, category: "security", blocking: true, found: null, detectedBy: null, origin: 1,
        identity: {
          defectId: "pr-reg:bug:hidden-bug",
          repositoryId: "default",
          originatingChangeId: "pr-reg",
          originatingRevision: "1",
          introducedAt: 50,
          affectedComponents: ["core"],
          parentDefectId: "pr-reg:bug:confirmed-bug",
          originatingRepairId: "rep-reg-origin",
        },
      },
    ],
    resolved: [], repair: { initialQuality: 70, observedQuality: 85 },
  };
  ctx.items.set(prReg.id, prReg);
  produceTestingDefects(ctx, prReg);
  const regDefects = ctx.testing.defects.get(prReg.key);
  const confirmedDef = regDefects.find(d => d.id === "pr-reg:bug:confirmed-bug");
  const hiddenRegDef = regDefects.find(d => d.id === "pr-reg:bug:hidden-bug");
  confirmedDef.status = "confirmed";
  confirmedDef.confirmedAt = 60;
  confirmedDef.firstObservedAt = 60;
  recordTestingEvidence(confirmedDef, {
    strategy: "traditional-ci",
    actor: "ci",
    channel: "automated",
    checkId: "chk-mixed",
    observedAt: 60,
    confirmedAt: 60,
  });
  recordTestingEvidence(hiddenRegDef, {
    strategy: "ai-generated",
    actor: "ci",
    channel: "automated",
    checkId: "chk-mixed",
    observedAt: 60,
    confirmedAt: null,
  });
  ctx.testing.checkLog.push({
    checkId: "chk-mixed",
    target: prReg.id,
    revision: 1,
    at: 60,
    conclusion: "failure",
    underlyingCause: "defect",
    symptom: "deterministic-assertion",
    failingAssetIds: [],
    confirmedDefectIds: [confirmedDef.id],
    evidenceDefectIds: [confirmedDef.id, hiddenRegDef.id],
    defectEvidenceRecorded: 2,
    confirmedDefectEvidenceRecorded: 1,
  });
  ctx.testing.checkById.set("chk-mixed", ctx.testing.checkLog.at(-1));
  ctx.testing.ledger.chargeEngineeringHours("triage-mixed", "triage", 0.5, 65, true, {
    prId: prReg.id,
    checkId: "chk-mixed",
    actorId: "bob",
    defectId: hiddenRegDef.id,
    defectIds: [confirmedDef.id, hiddenRegDef.id],
    costKind: "investigation-labor",
  });
  const pubCheck = inspectTestingCheck(ctx, "chk-mixed", false);
  const truthCheck = inspectTestingCheck(ctx, "chk-mixed", true);
  assert.equal(pubCheck.economicAttribution.entries[0].defectId, undefined);
  assert.deepEqual(pubCheck.economicAttribution.entries[0].defectIds, [confirmedDef.id]);
  assert.equal(truthCheck.economicAttribution.entries[0].defectId, hiddenRegDef.id);
  assert.deepEqual(truthCheck.economicAttribution.entries[0].defectIds, [confirmedDef.id, hiddenRegDef.id]);

  // 4. >64 investigated evidence hard cap + replay idempotence:
  for (let i = 0; i < 80; i++) {
    recordTestingEvidence(confirmedDef, {
      strategy: "exploratory",
      actor: `actor-${i % 4}`,
      channel: "exploratory",
      checkId: `inv-cap-${i}`,
      observedAt: 200 + i,
      confirmedAt: 200 + i,
    });
    confirmedDef.evidence.at(-1).investigationId = `inv-${i}`;
  }
  assert.equal(confirmedDef.evidence.length <= 64, true);
  const archivedBeforeReplay = confirmedDef.archivedEvidenceCount;
  recordTestingEvidence(confirmedDef, {
    strategy: "exploratory",
    actor: "actor-2",
    channel: "exploratory",
    checkId: "inv-cap-2",
    observedAt: 999,
    confirmedAt: 999,
  });
  assert.equal(confirmedDef.evidence.length <= 64, true);
  assert.equal(confirmedDef.archivedEvidenceCount, archivedBeforeReplay);

  // Merge prReg (confirmed-bug fixed first, hidden-bug escapes unobserved as regression) -> incident reveals it:
  prReg.bugs = [prReg.bugs[1]];
  prReg.resolved = [{ id: "confirmed-bug", resolved: true, resolvingRevision: 2 }];
  prReg.revision = 2;
  applyMergeToTesting(ctx, prReg, true);
  const incRes1 = notifyTestingIncident(ctx, {
    incidentId: "inc-reg-escape",
    defectIds: [hiddenRegDef.id],
    participants: ["alice"],
  });
  const incRes2 = notifyTestingIncident(ctx, {
    incidentId: "inc-reg-escape",
    defectIds: [hiddenRegDef.id],
    participants: ["alice"],
  });
  assert.deepEqual(incRes1.matchedDefectIds, [hiddenRegDef.id]);
  assert.deepEqual(incRes2, { matchedDefectIds: [hiddenRegDef.id], notifiedActors: [] });
  assert.equal(ctx.testing.incidents.filter(i => i.incidentId === "inc-reg-escape").length, 1);
  const pubAfterRegInc = testingSnapshot(ctx, false);
  const pubEscaped = pubAfterRegInc.confirmedDefects.find(d => d.id === hiddenRegDef.id);
  assert.equal(pubEscaped.category, hiddenRegDef.discoverability.category);
  assert.notEqual(pubEscaped.category, "unknown");
  assert.equal(pubEscaped.regression, true);
  assert.equal(projectDefectLifecycle({ defect: pubEscaped, merged: true }).operationalImpact, "incident");
  assert.equal(pubAfterRegInc.qualityMeasurements.escapedDefects >= 1, true);
  assert.equal(pubAfterRegInc.qualityMeasurements.regressions >= 1, true);
  assert.equal(
    computeTestingMetrics({
      defects: pubAfterRegInc.confirmedDefects,
      ledgerSummary: pubAfterRegInc.economics,
    }).prevention.regressionRecurrenceRate > 0,
    true,
  );

  // 5. >512 retired & hidden-escape compaction conservation + operational incident surfacing:
  let firstEvictedEscapeId = null;
  for (let i = 0; i < 530; i++) {
    const pEsc = {
      kind: "pull", id: `pr-esc-${i}`, key: `pr-esc-${i}`, regions: ["core"], revision: 0,
      bugs: [{ id: "b", type: "correctness", severity: 2, category: "functional", blocking: true, found: null, detectedBy: null, origin: 0 }],
      resolved: [], repair: { initialQuality: 80, observedQuality: 100 },
    };
    produceTestingDefects(ctx, pEsc);
    if (i === 0) firstEvictedEscapeId = `pr-esc-${i}:bug:b`;
    applyMergeToTesting(ctx, pEsc, true);

    const pRet = {
      kind: "pull", id: `pr-ret-${i}`, key: `pr-ret-${i}`, regions: ["core"], revision: 0,
      bugs: [{ id: "b", type: "correctness", severity: 1, category: "functional", blocking: false, found: null, detectedBy: null, origin: 0 }],
      resolved: [], repair: { initialQuality: 80, observedQuality: 100 },
    };
    produceTestingDefects(ctx, pRet);
    applyMergeToTesting(ctx, pRet, false);
  }
  assert.equal(ctx.testing.resolvedDefects.length <= 512, true);
  assert.equal(ctx.testing.retiredDefects.length <= 512, true);
  assert.equal(ctx.testing.operationalEscapes.has(firstEvictedEscapeId), true);
  const pubCompacted = testingSnapshot(ctx, false);
  const truthCompacted = testingSnapshot(ctx, true);
  assert.equal(pubCompacted.economicReconciliation.conserved, true);
  assert.equal(truthCompacted.economicReconciliation.conserved, true);
  assert.equal(truthCompacted.groundTruth.population.repository.conserved, true);
  assert.equal(truthCompacted.groundTruth.population.repository.retired >= 530, true);

  // Surfacing an incident on an evicted operational escape reveals its hidden remediation cost cleanly:
  const publicIncidentCostBefore = pubCompacted.economics.incidentCost;
  const evictedInc = notifyTestingIncident(ctx, {
    incidentId: "inc-evicted-escape",
    defectIds: [firstEvictedEscapeId],
    participants: ["bob"],
  });
  assert.deepEqual(evictedInc.matchedDefectIds, [firstEvictedEscapeId]);
  const pubAfterEvictedInc = testingSnapshot(ctx, false);
  assert.equal(pubAfterEvictedInc.economics.incidentCost > publicIncidentCostBefore, true);
  assert.equal(pubAfterEvictedInc.economicReconciliation.conserved, true);
});





