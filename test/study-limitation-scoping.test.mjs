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
});
