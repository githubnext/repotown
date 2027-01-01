import assert from "node:assert/strict";
import test from "node:test";
import { compare, feedback, run, summarize } from "../scripts/production-study.mjs";

test("production summaries preserve missing values and nearest-rank percentiles", () => {
  assert.deepEqual(summarize([null]), { n: 0 });
  assert.deepEqual(summarize([4, null]), { n: 1, mean: 4, sd: null, median: 4, p95: 4, ci95: null });
  const result = summarize([4, 1, null, 3, 2]);
  assert.equal(result.mean, 2.5);
  assert.equal(result.median, 2);
  assert.equal(result.p95, 4);
});

test("pair by seed before estimating uncertainty; missing durations aren't zero", () => {
  const rows = values => values.map((hours, seed) => ({ seed, metrics: { hours } }));
  const before = rows([10, 150, 3, null]), after = rows([12, 152, null, 3]);
  const { hours } = compare(before, after);
  assert.equal(hours.reference.n, 3);
  assert.equal(hours.treatment.n, 3);
  assert.equal(hours.delta.n, 2);
  assert.equal(hours.delta.mean, 2);
  assert.deepEqual(hours.delta.ci95, [2, 2]);
  assert.throws(() => compare(before, after.reverse()), assert.AssertionError);
});

test("quiet week counts requests once and leaves unobserved durations missing", () => {
  const { metrics } = run("quiet", { config: { baseline: 0 } });
  assert.equal(metrics.requests, 7 * 24 * 4 * 900);
  assert.equal(metrics.throughput, 1);
  assert.equal(metrics.availability, 1);
  assert.equal(metrics.resolutionHours, null);
  assert.equal(metrics.incidentHours, 0);
  assert.equal(metrics.deployments, 28);
  assert.equal(metrics.changeFailureRate, 0);
});

test("replay preserves a censored, unattended incident and its accumulated cost", () => {
  const options = { config: { intervention: false, baseline: 1, recovery: 0, delay: 8 } };
  const result = run("outage", options);
  assert.deepEqual(run("outage", options), result);
  const { metrics } = result;
  assert.equal(metrics.unresolved, 1);
  assert.equal(metrics.detectionHours, 2);
  assert.equal(metrics.resolutionHours, null);
  assert(metrics.incidentHours > 0);
  assert.equal(metrics.engineeringHours, 0);
  assert.equal(metrics.critical, 1);
  assert.equal(metrics.major + metrics.minor, 0);
  assert(metrics.failed > 0);
});

test("debt work competes with delivery and the same team rotates across weeks", () => {
  const rush = feedback("production-0", 2, false);
  const repay = feedback("production-0", 2, true);
  assert(repay.metrics.productionDebt < rush.metrics.productionDebt);
  assert(repay.metrics.delivered < rush.metrics.delivered);
  assert(repay.metrics.maintenance > 0);
  assert.equal(repay.weeks[0].postCall, null);
  for (let i = 1; i < repay.weeks.length; i++) {
    const week = repay.weeks[i];
    assert.notEqual(week.owner, repay.weeks[i - 1].owner);
    assert(Math.abs(week.onCall + week.postCall - week.capacity) < 1e-6);
  }
});
