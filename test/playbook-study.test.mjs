import assert from "node:assert/strict";
import test from "node:test";
import { contrast, run, scorecard } from "../scripts/playbook-study.mjs";
import { frontier } from "../scripts/tune-playbooks.mjs";
import { pack, unpack } from "../scripts/experiments.mjs";
import flow from "../spec/experiments/2026-12-14-flow.json" with { type: "json" };

test("a blocked review cohort stays in the wait metric but has no measured review or escape rate", () => {
  const row = run("blocked", { weeklyCoins: 0 });
  const scores = scorecard([row]);
  assert.equal(scores.unreviewed, 20);
  assert.equal(scores.cappedHours, 120);
  assert.equal(scores.medianHours, null);
  assert.equal(scores.busiestShare, null);
  assert.equal(scores.merges, 0);
  assert.equal(scores.escapesPer100, null);
  assert.equal(scores.exhaustedHours, 0);
  assert(scores.payrollBlocked > 0);
});

test("delayed reviewers join after day one; tracing preserves choices and counts first reviews only once", () => {
  const options = { delayedReviewers: true, requiredReviewers: 2 };
  const trace = [];
  const row = run("review-0", options, trace);
  assert.deepEqual(row, run(row.seed, options));
  const reviews = trace.filter(e => e.type === "playbook:completed" && e.action === "review");
  assert.equal(reviews.length, row.metrics.reviews);
  const joined = trace.findLast(e => e.type === "playbook:enabled" && e.id === "town.review");
  const resumed = reviews.find(e => e.owner !== "ada");
  assert(resumed.time >= joined.time);
  assert(Math.abs(row.metrics.recoveryHours - (resumed.time - joined.time) / 3600) < 1e-9);
  const initial = reviews.filter(e => /^p\d+$/.test(e.target));
  const served = new Set(initial.map(e => e.target));
  assert(initial.length > served.size);
  assert.equal(row.metrics.unreviewed, 20 - served.size);
  assert(trace.some(e => e.type === "playbook:claimed" && e.parts && e.alternatives.length && e.rejected.length));
});

test("bootstrap pairs seeds, recomputes pooled rates, and subtracts the low-budget effect", () => {
  const rows = (a, b) => [a, b].map((merges, seed) => ({ seed, metrics: { merges, escaped: seed } }));
  const low = rows(1, 9), high = rows(3, 11);
  const effect = contrast(low, high);
  assert.deepEqual(effect.merges.ci95, [2, 2]);
  assert.equal(scorecard(low).escapesPer100, 10);
  assert.equal(effect.escapesPer100.delta, 100 / 14 - 10);
  assert.deepEqual(effect.escapesPer100.ci95, [100 / 14 - 10, 0]);
  assert.equal(contrast(high, rows(8, 16), low, high).merges.delta, 3);
  assert.equal(contrast(low, rows(0, 0)).escapesPer100.delta, null);
  assert.throws(() => contrast(low, high.toReversed()), assert.AssertionError);
});

test("Pareto selection keeps cost and quality trade-offs without rewarding missing exposure", () => {
  const base = { merges: 5, paid: 10, cappedHours: 32, escapesPer100: 2 };
  assert.deepEqual(frontier({
    base, faster: { ...base, merges: 6, paid: 12 }, safer: { ...base, escapesPer100: 0, cappedHours: 40 },
    slower: { ...base, cappedHours: 35 }, missing: { ...base, paid: 0, escapesPer100: null },
  }), ["base", "faster", "safer"]);
});

test("archiving preserves paired samples, including unobserved waits, without mixing seed orders", () => {
  const { measurements, ...metadata } = flow;
  const runs = unpack(flow);
  assert.deepEqual(pack(metadata, runs).measurements, measurements);
  assert.deepEqual(scorecard(runs.reference).recoveryHours, null);
  assert.throws(() => pack(metadata, { ...runs, treatment: runs.treatment.toReversed() }), /seed order/);
});

test("the experiment reader rejects incompatible formats and incomplete series", () => {
  assert.throws(() => unpack({ ...flow, version: 2 }), /Unsupported experiment/);
  assert.throws(() => unpack({ ...flow, seeds: [...flow.seeds, flow.seeds[0]] }), /distinct seed/);
  const broken = structuredClone(flow);
  broken.measurements.treatment.merges.pop();
  assert.throws(() => unpack(broken), /treatment.merges/);
});
