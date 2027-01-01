import assert from "node:assert/strict";
import test from "node:test";
import { percentile, series } from "../src/engine/experiment-statistics.js";
import { summarizeObservations } from "../src/engine/study-semantics.js";
import { buildMetricsMetadata, summarizeArmMetric } from "../src/studies/semantics.mjs";

test("browser and Node study summaries agree on ordinary interpolated medians", () => {
  const entry = { id: "median-check", metrics: ["value"] };
  const [meta] = buildMetricsMetadata(entry);
  for (const values of [[], [3], [4, -2, 1], [1, 2, 4, 8], [-Number.MAX_VALUE, Number.MAX_VALUE]]) {
    const sorted = [...values].sort((a, b) => a - b);
    const expected = percentile(sorted, 0.5);
    const samples = values.map((value, seed) => ({ seed, state: { value } }));
    assert.equal(summarizeObservations(values).median, expected);
    assert.equal(summarizeArmMetric(entry, "control", samples, meta).median, expected);
  }
});

test("historical median functions retain their signed-zero distinction", () => {
  const entry = { id: "median-check", metrics: ["value"] };
  const [meta] = buildMetricsMetadata(entry);
  const browser = summarizeObservations([-0]).median;
  const node = summarizeArmMetric(entry, "control", [{ seed: 1, state: { value: -0 } }], meta).median;
  assert.ok(Object.is(browser, 0));
  assert.ok(Object.is(node, -0));
});

test("series retains historical nearest-rank percentiles", () => {
  for (const values of [[], [3], [4, 1, 3, 2], Array.from({ length: 20 }, (_, i) => i)]) {
    const sorted = [...values].sort((a, b) => a - b);
    const expected = q => sorted.length ? sorted[Math.ceil(q * sorted.length / 100) - 1] : null;
    assert.deepEqual(series(values), {
      n: sorted.length, p50: expected(50), p75: expected(75), p90: expected(90),
    });
  }
});
