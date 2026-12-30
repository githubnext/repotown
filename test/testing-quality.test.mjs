import assert from "node:assert/strict";
import test from "node:test";

import { findDefects } from "../src/engine/playbooks/quality.js";
import { indexNativeDefects, resolveNativeDefect } from "../src/engine/defect-identity.js";
import {
  applyMergeToTesting,
  evaluateExploratoryReviewTesting,
  evaluateTestingOnPRCheck,
  initializeTesting,
  interveneTesting,
  produceTestingDefects,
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
