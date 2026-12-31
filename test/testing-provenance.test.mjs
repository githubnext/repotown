import assert from "node:assert/strict";
import test from "node:test";
import { metricDefinition, qualityMetricDefinitions } from "../public/study-metrics.js";
import {
  computeAssumptionCorrelation, computeQualityMeasurements, createAgentTestingBom, createLatentDefect, evaluateCheckExecution,
  observableDefects, recordTestingEvidence, runAgenticTestPipeline,
} from "../src/engine/testing-model.js";
import { archiveConfirmations, detectorAssessments } from "../src/engine/testing-provenance.js";

function sources(id) {
  return {
    organizationId: `org:${id}`, oracleId: `oracle:${id}`, sharedContextGroupId: `context:${id}`,
    interpretationId: `meaning:${id}`, specificationId: `spec:${id}`, examplesId: `examples:${id}`,
    toolchainId: `toolchain:${id}`, sessionId: `session:${id}`,
  };
}

function confirm(defect, actor, provenance, channel = "review") {
  const tick = defect.evidence.length + 1;
  return recordTestingEvidence(defect, {
    strategy: channel, actor, channel, checkId: `check:${tick}`, observedAt: tick, confirmedAt: tick, provenance,
  });
}

test("distinct detectors can corroborate without independent sources; repeated checks earn no new credit", () => {
  const defect = createLatentDefect({ id: "d", implementationProvenance: sources("a") });
  assert.equal(confirm(defect, "alice", sources("a")), true);
  assert.equal(confirm(defect, "alice", sources("b")), false);
  confirm(defect, "alice", sources("c"), "exploratory");
  confirm(defect, "bob", sources("d"));
  confirm(defect, "carol", { ...sources("e"), oracleId: "oracle:d" });
  confirm(defect, "dan", { ...sources("f"), sharedContextGroupId: "context:d" });
  confirm(defect, "eve", { ...sources("g"), interpretationId: "meaning:d" });
  confirm(defect, "frank", undefined);
  const assessments = detectorAssessments(defect);
  assert.deepEqual(assessments.map(a => a.classification),
    ["correlated", "correlated", "independent", "correlated", "correlated", "correlated", "unknown"]);
  assert.ok(assessments[0].implementationComparison.sharedDimensions.includes("sessionId"));
  assert.equal(assessments[0].detectorComparison, null);
  assert.deepEqual(assessments.slice(1).filter(a => a.classification === "correlated").map(a => a.sharedDimensions),
    [["actorId"], ["oracleId"], ["sharedContextGroupId"], ["interpretationId"]]);
  const defects = observableDefects([defect]);
  const current = computeQualityMeasurements({ defects });
  assert.equal(current.firstDiscoveries, 1);
  assert.equal(current.totalConfirmations, 8);
  assert.equal(current.distinctConfirmations, 7);
  assert.equal(current.independentConfirmations, 1);
  assert.equal(current.correlatedConfirmations, 5);
  assert.equal(current.unknownIndependence, 1);
  assert.equal(computeQualityMeasurements({ defects, measurementVersion: 1 }).independentConfirmations, 6);
});

test("structural comparison identifies each implementation dependency even when policy requests separate verification", () => {
  const implementation = {
    ...sources("dev"), actorId: "author", modelFamily: "family-a", modelVersion: "a-v1",
  };
  const verifier = {
    ...sources("review"), actorId: "reviewer", modelFamily: "family-b", modelVersion: "b-v1",
  };
  for (const [key, value] of Object.entries(implementation)) {
    const defect = createLatentDefect({ id: "d", implementationProvenance: implementation });
    confirm(defect, "reviewer", { ...verifier, [key]: value });
    const [assessment] = detectorAssessments(defect);
    assert.equal(assessment.classification, "correlated", key);
    assert.deepEqual(assessment.implementationComparison.sharedDimensions, [key]);
  }
  const separate = createLatentDefect({ id: "d", implementationProvenance: implementation });
  confirm(separate, "reviewer", verifier);
  assert.equal(detectorAssessments(separate)[0].classification, "independent");

  const bom = createAgentTestingBom("alpha");
  const sameSources = createLatentDefect({ id: "d", authorBom: bom });
  const controls = { separateAgents: true, differentModelFamilies: true };
  assert.ok(computeAssumptionCorrelation(bom, bom, controls) < computeAssumptionCorrelation(bom, bom));
  recordTestingEvidence(sameSources, {
    strategy: "ai-generated", actor: "CI", assetId: "suite", checkId: "check", agentBom: bom,
    independence: controls, observedAt: 1, confirmedAt: 1,
  });
  assert.equal(detectorAssessments(sameSources)[0].classification, "correlated");
});

test("agentic pipeline candidates retain structural BOM overlap without revealing sampled faults", () => {
  const testBom = createAgentTestingBom("agent-A", { sharedContextGroupId: "ctx-a", interpretationId: "interp-a" });
  const assets = ["c1", "c3"].map(candidateId => {
    const result = runAgenticTestPipeline({
      seed: 24, candidateId, authorAssumptionFault: false, existingCoverage: 0, testBom,
    });
    assert.ok(result.accepted);
    return result.asset;
  });
  const defect = createLatentDefect({
    id: "d", authorBom: createAgentTestingBom("agent-A"),
    discoverability: {
      reproducibility: 1, observability: 1, triggerComplexity: 0,
      domainKnowledgeRequired: 0, specificationAmbiguity: 0, affectedComponents: ["core"],
    },
  });
  const check = evaluateCheckExecution({
    seed: 34, assets, defects: [defect], environmentFidelity: 1, requirementsQuality: 1, infrastructureFailureRate: 0,
  });
  const events = check.latent.evidence.filter(e => e.detected);
  assert.equal(events.length, 2);
  for (const event of events) {
    recordTestingEvidence(defect, { ...event, checkId: "ci-1", observedAt: 1, confirmedAt: 1 });
  }
  const [visible] = observableDefects([defect]);
  const [, second] = detectorAssessments(visible);
  assert.equal(second.classification, "correlated");
  assert.ok(second.sharedDimensions.includes("modelFamily"));
  assert.ok(second.sharedDimensions.includes("oracleId"));
  assert.ok(second.sharedDimensions.includes("sharedContextGroupId"));
  assert.ok(second.implementationComparison.sharedDimensions.includes("modelVersion"));
  assert.ok(second.detectorComparison.sharedDimensions.includes("examplesId"));
  assert.doesNotMatch(JSON.stringify(visible), /authorBom|assumptionCorrelation|correlatedBlindSpot|authorAssumptionFault/);
  assert.equal(computeQualityMeasurements({ defects: [visible] }).independentConfirmations, 0);
});

test("archive and restore preserve classification counts and leave historical unclassified sources unknown", () => {
  const defect = createLatentDefect({ id: "d", authorBom: sources("a") });
  confirm(defect, "alice", sources("a"));
  confirm(defect, "bob", sources("b"));
  confirm(defect, "carol", sources("a"));
  for (let i = 0; i < 80; i++) {
    recordTestingEvidence(defect, {
      actor: "alice", channel: "review", strategy: "review", checkId: `retry:${i}`, observedAt: i + 10, confirmedAt: i + 10,
    });
  }
  const archivedTotals = { independentConfirmations: 3 };
  const before = computeQualityMeasurements({ defects: [defect], archivedTotals });
  archiveConfirmations(archivedTotals, JSON.parse(JSON.stringify(defect)));
  const after = computeQualityMeasurements({ archivedTotals });
  for (const key of ["totalConfirmations", "distinctConfirmations", "independentConfirmations", "correlatedConfirmations", "unknownIndependence"]) {
    assert.equal(after[key], before[key]);
  }
  assert.equal(after.independentConfirmations, 1);
  assert.equal(after.unknownIndependence, 3);
  const legacy = computeQualityMeasurements({ archivedTotals, measurementVersion: 1 });
  assert.equal(legacy.independentConfirmations, 5);
  assert.equal(Object.hasOwn(legacy, "distinctConfirmations"), false);
  assert.equal(metricDefinition(legacy, "independentConfirmations").version, 1);
  assert.equal(metricDefinition(after, "independentConfirmations").version, 2);
  assert.notEqual(qualityMetricDefinitions(1).independentConfirmations.population,
    qualityMetricDefinitions(2).independentConfirmations.population);
  assert.throws(() => computeQualityMeasurements({ measurementVersion: 3 }), /measurement version/);
});

test("detector identities survive late confirmation and an unversioned evidence-only restore", () => {
  const defect = createLatentDefect({ id: "d", implementationProvenance: sources("impl") });
  confirm(defect, "alice", sources("first"));
  const pending = {
    checkId: "late", actor: "bob", channel: "review", strategy: "review", observedAt: 2,
    provenance: sources("first"),
  };
  recordTestingEvidence(defect, pending);
  for (let i = 0; i < 70; i++) {
    recordTestingEvidence(defect, { ...pending, checkId: `other:${i}`, observedAt: 3 + i });
  }
  const restored = createLatentDefect(JSON.parse(JSON.stringify(defect)));
  recordTestingEvidence(restored, { ...pending, confirmedAt: 74, provenance: sources("replacement") });
  assert.equal(detectorAssessments(restored)[1].classification, "correlated");
  const historical = createLatentDefect({
    id: "old", status: "confirmed", confirmedAt: 1,
    evidence: [{ ...defect.evidence[0], defectId: "old", provenance: undefined }],
  });
  confirm(historical, "bob", sources("b"));
  const current = computeQualityMeasurements({ defects: [historical] });
  assert.equal(current.distinctConfirmations, 2);
  assert.equal(current.unknownIndependence, 2);
});
