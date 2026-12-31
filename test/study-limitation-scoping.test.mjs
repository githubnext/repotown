import assert from "node:assert/strict";
import test from "node:test";
import { buildMetricsMetadata, metricSemanticMismatches } from "../src/studies/semantics.mjs";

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
    denominator: "completed and censored requests", aggregation: "sum", version: 1 };
  assert.deepEqual(metricSemanticMismatches(waiting, { ...waiting }), []);
  assert.match(metricSemanticMismatches(waiting, { ...waiting, unit: "person-hours" }).join(), /unit/);
  assert.match(metricSemanticMismatches(waiting, { ...waiting, denominator: "completed requests" }).join(), /denominator/);
  assert.match(metricSemanticMismatches({ id: "verdicts" }, { id: "cleanMerges" }).join(), /id/);
  assert.match(metricSemanticMismatches(waiting, { ...waiting, version: 2 }).join(), /version/);
});

test("declared measurement descriptions survive metadata projection", () => {
  const [metric] = buildMetricsMetadata({
    id: "measurement-description",
    metrics: ["reviewWaitingHours"],
    metricDefinitions: { reviewWaitingHours: { unit: "hours", description: "Request-hours waiting, not labor." } },
  });
  assert.equal(metric.description, "Request-hours waiting, not labor.");
});
