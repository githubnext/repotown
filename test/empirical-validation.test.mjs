import assert from "node:assert/strict";
import { test } from "node:test";
import { validate, wasserstein } from "../scripts/empirical/validation.mjs";

function sample(merges) {
  return {
    daily: merges.map((value, i) => ({ issues: i, pulls: i + 1, merges: value, backlog: 10 + i })),
    latency: [1, 2, 3, 4], contributions: [2, 2], collaboration: [0, 1, 1, 2],
  };
}

test("empirical Wasserstein integrates unequal samples with ties without mutating them", () => {
  const a = [6, 0], b = [0, 0, 6];
  assert.ok(Math.abs(wasserstein(a, b) - 1) < 1e-12);
  assert.equal(wasserstein(b, a), wasserstein(a, b));
  assert.deepEqual(a, [6, 0]);
  assert.equal(wasserstein([], b), null);
});

test("identical samples match with reproducible block intervals and common histogram bins", () => {
  const data = sample([0, 1, 2, 3, 4, 5, 6, 7]);
  const result = validate(data, data);
  assert.deepEqual(result.failures, []);
  assert.deepEqual(result.unavailable, []);
  const { merges, latency } = result.diagnostics.distributions;
  assert.deepEqual(merges.histogram.observed, merges.histogram.simulated);
  assert.equal(merges.observed.median, 3.5);
  assert.deepEqual(merges.observed.mean95, validate(data, data).diagnostics.distributions.merges.observed.mean95);
  assert.ok(merges.observed.mean95[0] < 3.5 && merges.observed.mean95[1] > 3.5);
  assert.equal(latency.observed.median, 2.5);
});

test("a CDF gap exactly at the practical limit is not a failure", () => {
  const data = sample([0, 1, 2]);
  const result = validate({ ...data, collaboration: [0, 0, 0, 0, 1] },
    { ...data, collaboration: [0, 0, 0, 1, 1] });
  assert.deepEqual(result.failures, []);
});

test("reordering alone can break serial and cross-series dependence", () => {
  const result = validate(sample([0, 0, 0, 1, 1, 1]), sample([1, 0, 1, 0, 1, 0]));
  assert.equal(result.diagnostics.distributions.merges.wasserstein, 0);
  assert.equal(result.diagnostics.temporal.merges.simulated.lag1, -1);
  assert.ok(result.failures.some(f => f.startsWith("merges.lag1:")));
  assert.ok(result.failures.some(f => f.startsWith("correlation.merges.issues:")));
});

test("reports burst, review, concentration and backlog discrepancies by metric", () => {
  const observed = sample([2, 2, 2, 2]);
  const simulated = sample([0, 0, 0, 8]);
  simulated.daily.forEach(day => { day.backlog += 50; });
  simulated.latency = [24, 48];
  simulated.contributions = [4];
  simulated.collaboration = [0, 0];
  const result = validate(observed, simulated);
  assert.deepEqual(result.diagnostics.concentration, { observed: .5, simulated: 1 });
  for (const key of ["merges.burstiness", "latency.wasserstein", "backlog.wasserstein",
    "contributions.hhi", "collaboration.ks"]) {
    assert.ok(result.failures.some(f => f.startsWith(`${key}:`)), key);
  }
});

test("unavailable data and constant series do not become zero distances or correlations", () => {
  const data = sample([0, 0, 0]);
  const result = validate(data, { ...data, latency: [], contributions: [], collaboration: [0] });
  assert.equal(result.diagnostics.distributions.latency.ks, null);
  assert.equal(result.diagnostics.correlation.observed[2][2], null);
  for (const key of ["merges.lag1", "latency.wasserstein", "contributions.hhi", "collaboration.mean95"]) {
    assert.ok(result.unavailable.includes(key), key);
  }
  assert.throws(() => validate(data, sample([NaN])), /merges/);
});
