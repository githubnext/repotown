import assert from "node:assert/strict";
import test from "node:test";
import { contrast, run, scorecard } from "../scripts/playbook-study.mjs";
import { frontier } from "../scripts/tune-playbooks.mjs";
import { pack, unpack } from "../scripts/experiments.mjs";
import { mergeInterval, recipe } from "../scripts/explore-delegation.mjs";
import { behaviorPlan, behaviorReport } from "../scripts/explore-behaviors.mjs";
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
  const options = { delayedReviewers: true, requiredReviewers: 2, repair: { defectDensity: 0 } };
  const trace = [];
  const row = run("review-0", options, trace);
  assert.deepEqual(row, run(row.seed, options));
  assert("reviews" in row.metrics);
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

test("Waypoint only places backlog issues and never joins the developer roster", () => {
  for (const placement of ["preplaced", "backlog"]) {
    const trace = [];
    const { metrics } = run("review-0", { placement }, trace);
    assert("firstDaySubmissions" in metrics);
    const claims = trace.filter(e => e.type === "playbook:claimed" && e.owner === "pm");
    assert(claims.every(e => e.action === "place"));
    assert.equal(new Set(claims.map(e => e.target)).size, placement === "backlog" ? 24 : 0);
    assert(metrics.firstDaySubmissions > 0 && metrics.firstDaySubmissions <= metrics.submissions);
  }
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

test("the quality study separates test exposure, debt and surviving defects", () => {
  const row = run("quality-control-1", { experiment: "quality", debt: false, flakePercent: 0 });
  const m = row.metrics;
  assert.equal(m.principal + m.interest + m.retries + m.prFlakes + m.mainFlakes, 0);
  assert.ok(m.prTests > 0 && m.mainTests > 0 && m.qualityPoints > 0);
  assert.ok(m.prFindingRuns > 0 && m.prFindingRuns + m.prTestBreaks <= m.prTests);
  assert.equal(m.initial + m.regressions, m.removed + m.escaped + m.pending);
  assert.ok(m.defectiveMerges <= m.escaped && m.defectiveMerges <= m.merges);
  const blocked = run("quality-control", { experiment: "quality", weeklyCoins: 0, agents: false, runs: [] });
  const scores = scorecard([blocked]);
  assert.equal(scores.defectivePercent, null);
  assert.equal(scores.prFlakePercent, null);
  assert.equal(scores.prRedPercent, null);
  assert.equal(scores.mainRedPercent, null);
});

test("quality rates pool attempts and behaviors, not weekly percentages", () => {
  const rows = [1, 9].map((n, seed) => ({ seed, metrics: {
    behaviors: n, qualityPoints: seed ? 900 : 50, initial: 1 - seed, merges: n, escaped: 2 * seed, defectiveMerges: seed,
    prTests: n + 1, prTestBreaks: 1, prFindingRuns: 1, prFlakes: seed, mainTests: n, mainTestBreaks: seed, mainFlakes: 1,
  } }));
  const scores = scorecard(rows);
  assert.equal(scores.meanQuality, 95);
  assert.equal(scores.initialPer100, 10);
  assert.equal(scores.defectivePercent, 10);
  assert.equal(scores.escapesPer100, 20);
  assert.equal(scores.prFlakePercent, 10);
  assert.equal(scores.prRedPercent, 500 / 12);
  assert.equal(scores.mainRedPercent, 30);
  const clean = rows.map(({ seed, metrics }) => ({ seed, metrics: { ...metrics, mainFlakes: 0 } }));
  const effect = contrast(clean, rows);
  assert.equal(effect.mainRedPercent.delta, 20);
  assert.deepEqual(effect.mainRedPercent.ci95, [100 / 9, 100]);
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

test("delegation exploration changes only access to agents and keeps batches independent", () => {
  const study = recipe("2026-12-14", "a", "slow-ci", 12);
  const { developers, mixed } = study.policies;
  assert.equal(developers.agents, false);
  assert.deepEqual(mixed, { ...developers, agents: true });
  const other = recipe("2026-12-14", "b", "slow-ci", 12);
  assert(!study.seeds.some(seed => other.seeds.includes(seed)));
  assert.throws(() => recipe("2026-12-14", "b", "missing", 12), /Unknown workload/);
});

test("NPC exploration balances workloads and behaviors, remembering even unmerged attempts", () => {
  const [first] = behaviorPlan([], []).choices;
  const previous = { policies: first.policies };
  const attempts = [{ key: first.key, id: `2026-12-14-behavior-${first.key}` }];
  const plan = behaviorPlan([previous, flow], attempts);
  assert.equal(plan.covered, 1);
  assert.deepEqual(plan.choices, behaviorPlan([], attempts).choices);
  assert.deepEqual(plan.choices, behaviorPlan([previous], []).choices);
  assert(plan.choices.every(c => c.behavior !== first.behavior && c.workload !== first.workload));
  assert.throws(() => behaviorPlan([], [...attempts, ...attempts]), /duplicate/);
  for (let i = 1; i < plan.total; i++) {
    const { key, change, policies } = behaviorPlan([], attempts).choices[0];
    const { developers, mixed, changedDevelopers, changedMixed } = policies;
    assert.deepEqual(changedDevelopers, { ...developers, ...change });
    assert.deepEqual(changedMixed, { ...mixed, ...change });
    assert.notDeepEqual(mixed, changedMixed);
    attempts.push({ key, id: `2026-12-14-behavior-${key}`, interaction: 0 });
  }
  assert.deepEqual(behaviorPlan([], attempts).choices, []);
});

test("NPC results compare the two changes, not the two final throughputs", () => {
  const { policies } = behaviorPlan([], []).choices[0];
  const seeds = ["a", "b"];
  const arm = merges => seeds.map(seed => ({ seed, metrics: { merges, escaped: 1, calls: 0,
    open: 2, cappedHours: 5, pending: 1, paid: 0, unsubmitted: 1 } }));
  const record = pack({ ...flow, policies, seeds, reference: "developers" }, {
    developers: arm(10), mixed: arm(15), changedDevelopers: arm(12), changedMixed: arm(16),
  });
  const { interaction, report } = behaviorReport(record);
  assert.equal(interaction, -1);
  assert.match(report, /changedMixed .* 2\/32/);
  record.measurements.changedDevelopers.calls[0] = 1;
  assert.throws(() => behaviorReport(record), /Unexpected agent call/);
});

test("delegation intervals use matched differences and ten-comparison critical values", () => {
  const rows = recipe("2026-12-14", "test", "standard", 12).seeds.map((seed, i) =>
    ({ seed, metrics: { merges: i % 4 * 5 } }));
  const mixed = rows.map(({ seed, metrics }, i) => ({ seed, metrics: { merges: metrics.merges + 1 + 2 * (i % 2) } }));
  const { mean, lower, upper } = mergeInterval(rows, mixed);
  assert.equal(mean, 2);
  assert(Math.abs(lower - (2 - 2.85690522 / Math.sqrt(127))) < 1e-8);
  assert.equal(lower + upper, 4);
  assert.deepEqual(mergeInterval(rows, rows), { mean: 0, sd: 0, lower: null, upper: null });
  assert.throws(() => mergeInterval(rows, mixed.toReversed()), assert.AssertionError);
  assert.throws(() => mergeInterval(rows.slice(1), mixed.slice(1)), assert.AssertionError);
});
