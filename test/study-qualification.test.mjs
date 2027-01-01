import assert from "node:assert/strict";
import test from "node:test";
import { METRIC_DEPENDENCY_GRAPH_VERSION } from "../public/study-metrics.js";
import { studyQualification } from "../src/engine/study-semantics.js";
import { buildMetricsMetadata, reduceStudyResults } from "../src/studies/semantics.mjs";

test("qualification keeps shortest scoped paths without suppressing unrelated measurements", () => {
  const declaration = { id: "missing-reference", measurements: ["base"], classification: "assumed",
    applicability: { scenario: "peak", intervention: "review", measurementVersion: 2 } };
  const entry = {
    metrics: ["base", "middle", "rate", "cost", "unrelated"],
    metricDefinitions: { base: { dependsOn: [] }, middle: { dependsOn: ["base"] },
      rate: { dependsOn: ["middle", "base"] }, cost: { dependsOn: ["rate"] }, unrelated: { dependsOn: [] } },
    limitations: [declaration],
  };
  const context = { scenario: "peak", intervention: "review", measurementVersion: 2 };
  const result = studyQualification(entry, { context, metrics: ["base", "cost", "unrelated", "cost"] });
  assert.deepEqual(result.dependencyTraces, [
    { id: declaration.id, kind: "direct", metric: "base", path: ["base"] },
    { id: declaration.id, kind: "transitive", metric: "cost", path: ["cost", "rate", "base"] },
  ]);
  assert.deepEqual(result.limitationIds, [declaration.id]);
  for (const other of [{ scenario: "normal" }, { intervention: "delegate" }, { measurementVersion: 1 }])
    assert.deepEqual(studyQualification(entry, { context: { ...context, ...other } }).dependencyTraces, []);
  assert.ok(studyQualification(entry).reasonCodes.includes("LIMITATION_SCOPE_MISSING"));
  const conflict = studyQualification({ ...entry, limitations: [declaration, { ...declaration, classification: "measured" }] },
    { context, metrics: ["cost"] });
  assert.deepEqual(conflict.limitationIds, [declaration.id]);
  assert.ok(conflict.reasonCodes.includes("LIMITATION_EVIDENCE_CONFLICT"));
  const dropped = studyQualification(entry, { metrics: ["cost"], context, aggregatedMetrics: [{ name: "cost" }] });
  assert.deepEqual(dropped.lostLimitations, [{ id: declaration.id, metric: "cost" }]);
  assert.equal(dropped.dimensions.dependencyCompleteness.status, "contradicted");
});

test("v3 separates synthetic statistics, execution and audits; older summaries remain unmarked", () => {
  const entry = { id: "scope", metrics: ["value"], metricDefinitions: { value: { direction: "higher", dependsOn: [] } },
    limitations: [{ id: "scope-gap", measurements: ["value"] }] };
  const seeds = [1, 2, 3, 4];
  const input = {
    studyId: entry.id, templateId: entry.id, title: "Scope", question: "Does value increase?",
    executionStatus: "completed", armNames: ["A", "B"], referenceArm: "A",
    metricsMeta: buildMetricsMetadata(entry), limitations: entry.limitations, seeds,
    trials: seeds.flatMap(seed => ["A", "B"].map(arm => ({ seed, arm, state: { value: Number(arm === "B") } }))),
    evidence: { reproducibility: true, accounting: false, treatmentExposure: [true, false], internalValidity: true },
  };
  for (const metricDependencyGraphVersion of [undefined, 1, 2])
    assert.equal("qualification" in reduceStudyResults({ ...input, metricDependencyGraphVersion }), false);
  const result = reduceStudyResults({ ...input, metricDependencyGraphVersion: METRIC_DEPENDENCY_GRAPH_VERSION });
  const { dimensions } = result.qualification;
  assert.equal(result.scientificOutcome.decision, "abstain");
  assert.equal(dimensions.execution.status, "supported");
  assert.equal(dimensions.statisticalSupport.status, "supported");
  assert.equal(dimensions.reproducibility.status, "supported");
  assert.equal(dimensions.accounting.status, "contradicted");
  assert.equal(dimensions.treatmentExposure.status, "inconclusive");
  assert.equal(dimensions.internalValidity.status, "conditionally-supported");
  assert.equal(dimensions.empiricalValidity.status, "unqualified");
  assert.equal(dimensions.interventionValidity.status, "unqualified");
});
