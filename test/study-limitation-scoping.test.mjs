import assert from "node:assert/strict";
import test from "node:test";
import {
  buildMetricsMetadata,
  compareMetricSeries,
  evaluateScientificOutcome,
  metricSemanticMismatches,
  summarizeArmMetric,
} from "../src/studies/semantics.mjs";
import { METRIC_DEPENDENCY_GRAPH_VERSION, metricDefinition, validateMetricDependencyGraph } from "../public/study-metrics.js";
import { studyEntryForDesign, studyMeasurementMetadataSnapshot } from "../public/studies.js";
import catalog from "../public/studies.json" with { type: "json" };
import inventory from "../spec/agent-adoption-mechanisms.json" with { type: "json" };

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
  assert.equal(snapshot.metricDependencyGraphVersion, METRIC_DEPENDENCY_GRAPH_VERSION);
  assert.equal(snapshot.metricDependencyGraphStatus, "incomplete");
  assert.equal(snapshot.limitationDeclarationsKnown, true);
  assert.deepEqual(snapshot.metricDefinitions.base.limitations, [entry.limitations[0]]);
  assert.deepEqual(snapshot.metricDefinitions.derived.limitations[0].propagatedFrom, ["base"]);
  assert.equal(snapshot.metricDefinitions.base.sourceMechanism, "snapshot-template");
  assert.deepEqual(snapshot.limitations, entry.limitations);
  assert.notEqual(snapshot.limitations, entry.limitations);
  assert.equal(studyMeasurementMetadataSnapshot({ ...entry, limitations: undefined }).limitationDeclarationsKnown, false);
});

const adoption = catalog.find(entry => entry.id === "agent-adoption-verification");

test("adoption measurement audit survives both persisted projections and resolves real mechanism and input IDs", () => {
  const mechanisms = new Set(inventory.mechanisms.map(row => row.id));
  const inputs = new Set(inventory.parameterEvidence.parameters.map(row => row.identity));
  for (const entry of [adoption, studyEntryForDesign(adoption, { A: { panel: "review-ready" } })]) {
    const snapshot = studyMeasurementMetadataSnapshot(entry);
    const stored = {
      templateId: adoption.id, metricDependencyGraphVersion: snapshot.metricDependencyGraphVersion,
      metricsMeta: buildMetricsMetadata(entry), limitations: entry.limitations,
    };
    for (const record of [entry, snapshot, stored]) {
      assert.deepEqual(validateMetricDependencyGraph(record), {
        status: "complete", coverage: "semantically-audited", errors: [],
      });
    }
    for (const metric of stored.metricsMeta) {
      for (const id of metric.dependencies.mechanism) assert.ok(mechanisms.has(id), `${metric.name}: ${id}`);
      for (const id of metric.dependencies.calibration) assert.ok(inputs.has(id), `${metric.name}: ${id}`);
    }
  }
});

test("explicit leaves and a complete assertion are not evidence of a semantic audit", () => {
  const fixture = {
    id: "unaudited", metrics: ["x", "y"], metricDependencyGraphStatus: "complete",
    metricDefinitions: { x: { dependsOn: [] }, y: { dependsOn: ["x"] } },
  };
  assert.deepEqual(validateMetricDependencyGraph(fixture), {
    status: "incomplete", coverage: "structurally-complete", errors: [],
  });
  const snapshot = studyMeasurementMetadataSnapshot(adoption);
  for (const definition of Object.values(snapshot.metricDefinitions)) definition.dependsOn = [];
  assert.equal(validateMetricDependencyGraph(snapshot).coverage, "invalid");
  const original = studyMeasurementMetadataSnapshot(adoption);
  for (const version of [undefined, 1, 2, METRIC_DEPENDENCY_GRAPH_VERSION + 1]) {
    const record = { ...original, metricDependencyGraphVersion: version };
    assert.equal(validateMetricDependencyGraph(record).status, "unknown");
    assert.equal(validateMetricDependencyGraph(record).coverage, "unknown");
  }
  assert.equal(validateMetricDependencyGraph({ ...original, limitations: [] }).status, "incomplete");
});

test("recorded adoption validation rejects incomplete reductions, including the noncatalog cost numerator", () => {
  const record = {
    templateId: adoption.id, metricDependencyGraphVersion: METRIC_DEPENDENCY_GRAPH_VERSION,
    metricsMeta: buildMetricsMetadata(adoption), limitations: adoption.limitations,
  };
  for (const [name, mutate] of /** @type {const} */ ([
    ["escapeProbability", metric => metric.dependsOn.pop()],
    ["escapeProbability", metric => delete metric.ratio.denominator],
    ["costPerCleanMergeUsd", metric => { metric.ratio.numerator = "agentCostUsd"; }],
    ["costPerCleanMergeUsd", metric => { metric.dependencies.derived = metric.dependencies.derived.filter(id => id !== "modeledCostUsd"); }],
    ["readyObligations", metric => delete metric.dependsOn],
    ["reviewInspectionHours", metric => { metric.sourceMechanism = "retired"; }],
    ["implementationHours", metric => metric.dependencies.mechanism.push("retired")],
    ["supervisionHours", metric => metric.dependencies.measurement.pop()],
    ["escapedDefects", metric => { metric.version = 99; }],
    ["cleanMerges", metric => { metric.dependencyGraphStatus = "unknown"; }],
    ["verdicts", metric => { metric.id = "other"; }],
  ])) {
    const copy = structuredClone(record);
    mutate(copy.metricsMeta.find(metric => metric.name === name));
    assert.equal(validateMetricDependencyGraph(copy).coverage, "invalid", name);
  }
  assert.equal(validateMetricDependencyGraph(record).status, "complete");
});

test("whole graph validation checks disconnected declarations and limitation references", () => {
  for (const mutate of [
    record => record.metrics.push("cleanMerges"),
    record => record.limitations.push(record.limitations[0]),
    record => record.limitations[1].measurements.push("orphan"),
    record => { record.limitations[1].measurements = []; },
    record => record.metricDefinitions.verdicts.dependsOn.push("unknown"),
    record => record.metricDefinitions.cleanMerges.dependsOn.push("costPerCleanMergeUsd"),
    record => { record.metricDefinitions.unreachable = { dependsOn: [] }; },
    record => { record.measurementVersion = -1; },
    record => { record.metricsMeta = []; },
    record => { record.metricDefs = { verdicts: { dependsOn: ["cleanMerges"] } }; },
  ]) {
    const record = studyMeasurementMetadataSnapshot(adoption);
    mutate(record);
    assert.equal(validateMetricDependencyGraph(record).coverage, "invalid");
  }
});
