import assert from "node:assert/strict";
import test from "node:test";
import {
  buildMetricsMetadata,
  compareMetricSeries,
  evaluateScientificOutcome,
  metricSemanticMismatches,
  summarizeArmMetric,
} from "../src/studies/semantics.mjs";
import { metricDefinition } from "../public/study-metrics.js";
import { studyMeasurementMetadataSnapshot } from "../public/studies.js";

test("measurement caveats apply only to explicitly named Study metrics", () => {
  const scoped = {
    id: "one-output",
    classification: "limited",
    measurements: ["dependentOutput"],
  };
  const unscoped = {
    id: "study-context",
    classification: "unknown",
  };
  const metrics = buildMetricsMetadata({
    id: "scope-contract",
    metrics: ["dependentOutput", "otherOutput"],
    limitations: [scoped, unscoped],
  });

  assert.deepEqual(metrics[0].limitations, [scoped]);
  assert.equal(Object.hasOwn(metrics[1], "limitations"), false);
  assert.ok(metrics.every(metric => metric.dependencyGraphStatus === "unknown"));
  for (const m of metrics) {
    assert.equal(m.id, m.name);
    assert.equal(typeof m.unit, "string");
    assert.equal(typeof m.population, "string");
    assert.equal(typeof m.observationInterval, "string");
    assert.equal(typeof m.aggregation, "string");
    assert.equal(typeof m.missingData, "string");
    assert.equal(typeof m.version, "number");
    assert.equal(typeof m.sourceMechanism, "string");
  }
});

test("comparison semantics distinguish effort, waiting, verdicts and clean delivery", () => {
  const waiting = { id: "waiting", name: "waiting", unit: "request-hours", population: "review requests",
    denominator: "completed and censored requests", aggregation: "sum", version: 1,
    direction: /** @type {const} */ ("neutral"), observationInterval: "study-horizon",
    epistemicStatus: /** @type {const} */ ("observed"),
    sentinel: null, censoredWhenSentinel: false, missingData: "complete-finite-required",
    sourceMechanism: "review-ledger", dependencyGraphStatus: /** @type {const} */ ("complete"), dependsOn: [] };
  assert.deepEqual(metricSemanticMismatches(waiting, { ...waiting }), []);
  assert.match(metricSemanticMismatches(waiting, { ...waiting, unit: "person-hours" }).join(), /unit/);
  assert.match(metricSemanticMismatches(waiting, { ...waiting, denominator: "completed requests" }).join(), /denominator/);
  assert.match(metricSemanticMismatches({ id: "verdicts" }, { id: "cleanMerges" }).join(), /id/);
  assert.match(metricSemanticMismatches(waiting, { ...waiting, version: 2 }).join(), /version/);
  assert.deepEqual(metricSemanticMismatches({ ...waiting, dependsOn: ["a", "b"] },
    { ...waiting, dependsOn: ["b", "a"] }), []);
  assert.match(metricSemanticMismatches({ ...waiting, dependsOn: ["a"] },
    { ...waiting, dependsOn: ["b"] }).join(), /dependency graph edges differ/);
  assert.match(metricSemanticMismatches({ ...waiting, dependencyGraphStatus: "incomplete" },
    { ...waiting, dependencyGraphStatus: "incomplete" }).join(), /not known complete/);
  assert.match(metricSemanticMismatches({ ...waiting, dependencyGraphStatus: "complete" },
    { ...waiting, dependencyGraphStatus: "unknown" }).join(), /not known complete/);
  const { unit, ...missingUnit } = waiting;
  assert.match(metricSemanticMismatches(waiting, missingUnit).join(), /unit is not declared/);
  assert.match(metricSemanticMismatches(missingUnit, missingUnit).join(), /unit is not declared/);
  assert.match(metricSemanticMismatches(waiting, { ...waiting, unit: "" }).join(), /unit is not declared/);
});

test("declared measurement descriptions survive metadata projection", () => {
  const [metric] = buildMetricsMetadata({
    id: "measurement-description",
    metrics: ["reviewWaitingHours"],
    metricDefinitions: { reviewWaitingHours: { unit: "hours", description: "Request-hours waiting, not labor." } },
  });
  assert.equal(metric.description, "Request-hours waiting, not labor.");
});

test("declared metric dependencies propagate only relevant limitations transitively", () => {
  const partial = buildMetricsMetadata({
    id: "partial-dependency-contract",
    metrics: ["base", "result"],
    metricDefinitions: { result: { dependsOn: ["base"] } },
  });
  assert.ok(partial.every(metric => metric.dependencyGraphStatus === "incomplete"));

  const entry = {
    id: "dependency-contract",
    metrics: ["defects", "rate", "cost", "waiting"],
    metricDependencyGraphStatus: /** @type {const} */ ("complete"),
    metricDefinitions: {
      defects: { dependsOn: [] },
      rate: { dependsOn: ["defects"] },
      cost: { dependsOn: ["rate"] },
      waiting: { dependsOn: [] },
    },
    limitations: [{ id: "censored", measurements: ["defects"] }],
  };
  const metadata = buildMetricsMetadata(entry);
  for (const name of ["rate", "cost"]) {
    const metric = metadata.find(item => item.name === name);
    assert.deepEqual(metric.limitations[0].propagatedFrom, ["defects"]);
    assert.deepEqual(metric.limitations, metricDefinition(entry, name).limitations);
  }
  assert.equal(metadata.find(item => item.name === "waiting").limitations, undefined);
  assert.throws(() => buildMetricsMetadata({
    ...entry, metricDependencyGraphStatus: "incomplete",
    metricDefinitions: { rate: { dependsOn: ["missing"] } },
  }), /Invalid metric dependencies/);
  assert.throws(() => buildMetricsMetadata({
    ...entry, metricDependencyGraphStatus: "incomplete",
    metricDefinitions: { rate: { dependsOn: ["cost"] }, cost: { dependsOn: ["rate"] } },
  }), /Cyclic metric dependency/);
  assert.throws(() => buildMetricsMetadata({
    ...entry, metricDefinitions: { defects: { dependsOn: [] } },
  }), /complete metric dependency graph must declare dependsOn/);
});

test("unknown and incomplete dependency graphs cannot promote outcomes with scoped limitations", () => {
  const scoped = { id: "latent-base", measurements: ["base"] };
  const entry = { id: "graph-outcome", metrics: ["value"], primary: "value",
    metricDefinitions: { value: { direction: "higher", dependsOn: [] } } };
  const [metric] = buildMetricsMetadata(entry);
  const values = [1, 2, 3, 4];
  const rows = arm => values.map(seed => ({ arm, seed, state: { value: arm === "A" ? 0 : 1 } }));
  const summaries = {
    A: { value: summarizeArmMetric(entry, "A", rows("A"), metric, values) },
    B: { value: summarizeArmMetric(entry, "B", rows("B"), metric, values) },
  };
  const comparisons = [{
    candidateArm: "B",
    referenceArm: "A",
    metrics: { value: compareMetricSeries(new Map(values.map(seed => [String(seed), 0])),
      new Map(values.map(seed => [String(seed), 1])), metric) },
  }];
  for (const dependencyGraphStatus of /** @type {const} */ (["unknown", "incomplete"])) {
    const uncertain = evaluateScientificOutcome({
      executionStatus: "completed",
      armNames: ["A", "B"],
      referenceArm: "A",
      metricsMeta: [{
        ...metric,
        dependencyGraphStatus,
      }],
      armSummaries: summaries,
      comparisons,
      limitations: [scoped],
    });
    assert.equal(uncertain.decision, "abstain");
    assert.equal(uncertain.observedPairedSeeds, 4);
    assert.match(uncertain.reason, /dependency graph is unknown or incomplete/);
  }

  const complete = evaluateScientificOutcome({
    executionStatus: "completed",
    armNames: ["A", "B"],
    referenceArm: "A",
    metricsMeta: [{
      ...metric,
      dependencyGraphStatus: "complete",
      dependsOn: [],
    }],
    armSummaries: summaries,
    comparisons,
  });
  assert.equal(complete.decision, "supported");
});

test("browser measurement snapshots preserve catalog declarations and graph/version contracts", () => {
  const entry = {
    id: "snapshot-study",
    template: "snapshot-template",
    measurementVersion: 3,
    metrics: ["base", "derived"],
    metricDefinitions: {
      base: { unit: "items" },
      derived: { unit: "fraction", dependsOn: ["base"] },
    },
    limitations: [{
      id: "base-caveat",
      classification: "assumed",
      quantity: "Derived outputs",
      basis: "Synthetic input.",
      measurements: ["base"],
      applicability: { population: "synthetic", intendedUse: "sensitivity only" },
    }],
  };
  const snapshot = studyMeasurementMetadataSnapshot(entry, "2027-01-01T00:00:00.000Z");
  assert.deepEqual(snapshot.source, { studyId: "snapshot-study", templateId: "snapshot-template" });
  assert.equal(snapshot.capturedAt, "2027-01-01T00:00:00.000Z");
  assert.equal(snapshot.measurementVersion, 3);
  assert.equal(snapshot.metricDependencyGraphVersion, 2);
  assert.equal(snapshot.metricDependencyGraphStatus, "incomplete");
  assert.equal(snapshot.limitationDeclarationsKnown, true);
  assert.deepEqual(snapshot.metricDefinitions.base.limitations, [entry.limitations[0]]);
  assert.deepEqual(snapshot.metricDefinitions.derived.limitations[0].propagatedFrom, ["base"]);
  assert.equal(snapshot.metricDefinitions.base.sourceMechanism, "snapshot-template");
  assert.deepEqual(snapshot.limitations, entry.limitations);
  assert.notEqual(snapshot.limitations, entry.limitations);
  assert.equal(studyMeasurementMetadataSnapshot({ ...entry, limitations: undefined }).limitationDeclarationsKnown, false);
});
