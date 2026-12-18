import assert from "node:assert/strict";
import test from "node:test";
import { distribution, run } from "../scripts/repair-study.mjs";

test("repair tails keep real zeros but exclude missing durations", () => {
  const d = distribution([null, 0, 2, 2, 1, 1, 0, 0, 0, 4, 90]);
  assert.deepEqual([d.n, d.zeroShare, d.p50, d.p90, d.p99], [10, .4, 1, 4, 90]);
  assert.equal(d.topFifthShare, .94);
  assert(d.skewness > 0);
  assert.equal(distribution([0, 0]).topFifthShare, null);
  assert.deepEqual(distribution([null]), { n: 0 });
});

test("same-town replay, censored work and defect-free ablation", () => {
  const seed = "repair-test-censored";
  const early = run(seed, { days: .025 });
  assert.deepEqual(early, run(seed, { days: .025 }));
  assert.equal(early.metrics.merges, 0);
  assert.equal(early.metrics.open, early.rows.length);
  assert.equal(early.metrics.zeroReworkShare, null);
  const clean = run(seed, { repair: { defectDensity: 0 } });
  assert(clean.metrics.merges > 0);
  assert.equal(clean.metrics.initial + clean.metrics.escaped + clean.metrics.activeMinutes, 0);
  assert.equal(clean.metrics.zeroReworkShare, 1);
});

test("matched PR cohorts show size and quality gradients in aggregate, not a per-PR constraint", () => {
  const seeds = Array.from({ length: 8 }, (_, i) => `repair-gradient-${i}`);
  const cohort = options => seeds.map(seed => run(seed, { ...options, days: .25 }).metrics.initial);
  const total = values => values.reduce((a, b) => a + b, 0);
  const control = cohort({});
  assert(total(cohort({ size: 20 })) < total(control));
  assert(total(control) < total(cohort({ size: 400 })));
  assert(total(cohort({ quality: 35 })) > total(control));
  assert.equal(total(cohort({ quality: 100 })), 0);
  assert(new Set(control).size > 1);
});

test("mixed backlog exercises real reviewed revisions and counts town capacity once", () => {
  const { metrics, rows } = run("repair-test-team", { quality: 30, issues: 6, ci: true, days: 8 });
  assert(metrics.submissions > 0 && metrics.implementationMinutes > 0);
  assert(metrics.revisions > 0 && metrics.activeMinutes > 0 && metrics.reviewMinutes > 0);
  assert(metrics.capacityMinutes > 0);
  assert.equal(metrics.capacityMinutes, Math.max(...rows.map(p => p.capacityMinutes)));
  assert(metrics.merges > 0 && metrics.cleanMerges <= metrics.merges);
  assert(rows.some(p => p.elapsedMinutes > p.activeMinutes && p.activeMinutes > 0));
});

test("agents without coverage do not implicitly repair work; an explicit human rule can", () => {
  const options = { quality: 30, issues: 6, ci: true, days: 8, policy: "agent", repair: { agentCoverage: 0 } };
  const { metrics: only } = run("repair-test-agent", options);
  const { metrics: fallback } = run("repair-test-agent", { ...options, fallback: true });
  assert.equal(only.agentMinutes + only.humanMinutes + fallback.agentMinutes, 0);
  assert.equal(only.repaired, 0);
  assert(fallback.humanMinutes > 0 && fallback.repaired > only.repaired);
});
