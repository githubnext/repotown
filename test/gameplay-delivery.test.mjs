import assert from "node:assert/strict";
import test from "node:test";
import { defectReference } from "../src/engine/defect-identity.js";
import { delivery, deliveryQualityProfiles, productChecks } from "../src/engine/gameplay-delivery.js";
import { replayWorkshop } from "../src/engine/gameplay.js";
import { evidenceForCheck } from "../src/engine/testing-evidence.js";
import { computeQualityMeasurements, isPlayerObservableDefect } from "../src/engine/testing-model.js";

test("the same gameplay revision retains native identity across manual and PR test detections", () => {
  function trace(decisions) {
    const { report } = replayWorkshop({ seed: 23, week: 6, decisions });
    return report.deliveries.filter(d => d.id === "fix-2" && d.result !== "repair" && d.result !== "green");
  }
  const manual = trace([]);
  const automated = trace([{ week: 2, task: "tests", action: "prTests" }]);
  assert.deepEqual(manual.map(d => d.result), ["manual", "main", "main", "clean"]);
  assert.deepEqual(automated.map(d => d.result), ["manual", "test", "test", "clean"]);
  assert.deepEqual(defectReference(manual[1].defect.identity), defectReference(automated[1].defect.identity));
  assert.notEqual(manual[1].work, automated[1].work);
  assert.equal(manual[1].defect.lifecycle.exposure, "merged");
  assert.equal(automated[1].defect.lifecycle.exposure, "pre-merge");
  assert.equal(automated[1].defect.evidence[0].assetId, automated[1].testing);
  for (const rows of [manual, automated]) {
    const [initial, regression, retry, clean] = rows;
    assert.equal(initial.qualityProfile, deliveryQualityProfiles.gameplay.id);
    const { repair, defect } = regression;
    assert.deepEqual(repair.targetDefectIds, [initial.defect.id]);
    assert.deepEqual(repair.introducedDefectIds, [defect.id]);
    assert.equal(defect.identity.parentDefectId, initial.defect.id);
    assert.equal(defect.identity.originatingRepairId, repair.repairId);
    assert.equal(repair.verificationStatus, "failed");
    assert.deepEqual(evidenceForCheck(defect, repair.verificationCheckId), defect.evidence);
    assert.deepEqual(clean.repair.resolvedDefectIds, [retry.defect.id]);
    assert.equal(clean.repair.verificationStatus, "passed");
    assert.ok(clean.repair.verifiedAt < clean.at);
    assert.ok(!clean.defect);
    const metrics = computeQualityMeasurements({ defects: [initial.defect, defect, retry.defect],
      repairs: [repair, retry.repair, clean.repair], secondsPerHour: 1 });
    assert.equal(metrics.totalConfirmations, 3);
    assert.equal(metrics.correlatedConfirmations, 1);
    assert.equal(metrics.unknownIndependence, 2);
    assert.equal(metrics.regressions, 2);
  }
});

test("a green repair does not disclose a regression before deployment or double-count its incident", () => {
  const jobs = [], charges = [];
  const suite = { id: "suite", actions: productChecks };
  const q = { defectPercent: 100, outagePercent: 100, testDetection: 0, reviewDetection: 0,
    mainDetection: 100, repairPolicy: "author", repairHours: 1, responseHours: 1 };
  const ledger = delivery(7, q, (_, __, _patch, _asset, job) => {
    jobs.push(job);
    return `work-${jobs.length}`;
  }, () => suite, (...args) => charges.push(args));
  ledger.offer({ id: "feature", author: "mona", effort: 1, feature: true });
  const emit = (time, type, detail) => {
    const event = { work: `work-${jobs.length}`, time, type, ...detail };
    ledger.event(event, jobs.at(-1));
    return event;
  };
  emit(0, "work");
  const pr = emit(1, "ci", { kind: "pr", step: "test", run: "pr:1" });
  emit(2, "ci", { kind: "push", step: "test", run: "main:1" });
  assert.deepEqual(charges, [[suite, pr]]);
  assert.deepEqual(ledger.history, []);
  emit(2, "main-checks", { conclusion: "failure", run: "main:1" });
  ledger.measures(1, 40);
  q.mainDetection = 0;
  ledger.respond();
  emit(3, "work");
  emit(4, "main-checks", { conclusion: "success", run: "main:2" });
  const visible = ledger.history;
  assert.equal(visible[1].at, 3);
  assert.equal(visible[2].result, "green");
  assert.ok(visible.slice(1).every(row => !row.defect && !row.repair));
  assert.throws(() => { visible[0].defect.evidence[0].actorId = "someone"; }, TypeError);
  visible.length = 0;
  const complete = emit(5, "complete");
  ledger.event(complete, jobs.at(-1));
  const { defect, repair } = ledger.history.at(-1);
  assert.equal(ledger.history.length, 4);
  assert.ok(isPlayerObservableDefect(defect));
  assert.equal(defect.lifecycle.operationalImpact, "incident");
  assert.equal(defect.evidence[0].channel, "incident");
  assert.equal(repair.verificationStatus, "passed");
  assert.equal(repair.verificationCheckId, "main:2");
  assert.equal(repair.effortSeconds, 3600);
  assert.deepEqual(repair.introducedDefectIds, [defect.id]);
  assert.equal(ledger.measures(1, 40).escapes, 1);
});
