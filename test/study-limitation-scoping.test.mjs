import assert from "node:assert/strict";
import test from "node:test";
import { buildMetricsMetadata } from "../src/studies/semantics.mjs";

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
