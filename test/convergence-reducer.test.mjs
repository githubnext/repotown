import assert from "node:assert/strict";
import { test } from "node:test";
import { compareConvergence } from "../src/studies/convergence.mjs";

const metrics = { cost: { tolerance: 1, direction: "lower" } };
function fixture(models, count = 4) {
  return Object.entries(models).flatMap(([model, costs]) => costs.flatMap((cost, index) =>
    Array.from({ length: count }, (_, seed) => ({
      seed, model, arm: "ABCD"[index], mode: "fixed", digest: `cohort-${seed}`,
      values: { cost: typeof cost === "function" ? cost(seed) : cost },
    }))));
}

test("paired policy rankings can reverse B vs C even with the same best arm", () => {
  const rows = fixture({ first: [10, 4, 8, 2], second: [10, 8, 4, 2] });
  const report = compareConvergence(rows, metrics);
  const { byModel, comparisons: [pair] } = report.metrics.cost;
  assert.deepEqual(byModel.first.ranking, [["D"], ["B"], ["C"], ["A"]]);
  assert.deepEqual(byModel.second.ranking, [["D"], ["C"], ["B"], ["A"]]);
  assert.deepEqual(report.reversals, [{
    metric: "cost", reference: "first", candidate: "second", contrast: "B-C", from: "B", to: "C",
  }]);
  assert.equal(pair.classification, "policy-reversal");
  assert.equal(pair.rankingAgreement, false);
  assert.equal(pair.effects["B-C"].delta, 8);
  assert.deepEqual(pair.effects["B-C"].ci95, [8, 8]);
  assert.equal(pair.arms.B.relativeDelta, 1);
  assert.equal(pair.arms.C.relativeDelta, -0.5);
  assert.equal(pair.arms.C.wasserstein1, 4);
  assert.equal(pair.effects.interaction.undefinedAtZero, 4);
  assert.equal(pair.effects.interaction.relativeDelta, null);
  const neutral = compareConvergence(rows, { cost: { ...metrics.cost, direction: "neutral" } });
  assert.deepEqual(neutral.metrics.cost.byModel.first.ranking, []);
  assert.deepEqual(neutral.reversals, []);
  for (const row of rows) if (row.arm === "A") row.values.cost = null;
  const partial = compareConvergence(rows, metrics);
  assert.deepEqual(partial.reversals, report.reversals);
  assert.equal(partial.metrics.cost.comparisons[0].classification, "policy-reversal");
  assert.equal(partial.metrics.cost.comparisons[0].effects["B-A"].nPairs, 0);
});

test("equivalence requires contained uncertainty, not equality of means or an underpowered exact match", () => {
  const rows = fixture({
    a: [2, 2, 2, 2],
    b: [3, 3, 3, 3],
    c: [seed => seed % 2 ? 12 : -8, 2, 2, 2],
  });
  const report = compareConvergence(rows, metrics);
  assert.deepEqual(compareConvergence(rows.reverse(), metrics), report);
  const [close, noisy] = report.metrics.cost.comparisons;
  assert.equal(close.classification, "practically-equivalent");
  assert.equal(close.arms.A.exact, false);
  assert.equal(close.effects["D-B"].exact, true);
  assert.equal(noisy.arms.A.delta, 0);
  assert.equal(noisy.arms.A.meanAbsolute, 10);
  assert.equal(noisy.arms.A.p95Shift, 10);
  assert.equal(noisy.arms.A.decision, "inconclusive");
  assert.equal(noisy.classification, "inconclusive");
  const shifted = fixture({ a: [0, 3, 6, 9], b: [20, 23, 26, 29] });
  const [offset] = compareConvergence(shifted, metrics).metrics.cost.comparisons;
  assert.equal(offset.arms.A.decision, "increase");
  assert.equal(offset.classification, "material-divergence");
  const sample = fixture({ a: [1, 2, 3, 4], b: [1, 2, 3, 4] }, 2);
  const [small] = compareConvergence(sample, metrics).metrics.cost.comparisons;
  assert.equal(small.arms.A.exact, true);
  assert.equal(small.classification, "inconclusive");
});

test("single endogenous panel reports paired interaction, ties and missing observations without imputation", () => {
  const rows = fixture({ native: [seed => seed, seed => seed, seed => seed + 2, seed => seed + 6] }, 5);
  for (const row of rows) row.mode = "endogenous";
  const { byModel: { native }, comparisons } = compareConvergence(rows, metrics).metrics.cost;
  assert.deepEqual(comparisons, []);
  assert.deepEqual(native.ranking, [["A", "B"], ["C"], ["D"]]);
  assert.deepEqual(native.effects.interaction.ci95, [4, 4]);
  assert.equal(native.effects["D-C"].delta, 4);
  assert.equal(native.effects["D-B"].delta, 6);
  rows[0].values.cost = null;
  const partial = compareConvergence(rows, metrics).metrics.cost.byModel.native;
  assert.deepEqual(partial.ranking, []);
  assert.equal(partial.effects.interaction.nPairs, 4);
  assert.equal(partial.effects.interaction.missing, 1);
  assert.equal(partial.effects.interaction.decision, "inconclusive");
  assert.equal(partial.effects["B-A"].exact, false);
  assert.equal(partial.effects["D-B"].nPairs, 5);
});

test("reject damaged or unmatched panels before computing differences", () => {
  const rows = fixture({ a: [0, 0, 0, 0], b: [0, 0, 0, 0] });
  const replace = edits => compareConvergence([{ ...rows[0], ...edits }, ...rows.slice(1)], metrics);
  assert.throws(() => replace({ mode: "endogenous" }), /Mixed/);
  assert.throws(() => replace({ digest: "other" }), /digest mismatch/);
  assert.throws(() => replace({ seed: -1 }), /Invalid/);
  assert.throws(() => replace({ values: { cost: NaN } }), /Invalid/);
  assert.throws(() => compareConvergence(rows.slice(1), metrics), /Missing cell/);
  assert.throws(() => compareConvergence([...rows, rows[0]], metrics), /Duplicate cell/);
});

test("identical variable effects share bootstrap uncertainty across resolutions", () => {
  const values = [0, seed => seed * seed, seed => seed + 1, 3];
  const { metrics: { cost } } = compareConvergence(fixture({ a: values, b: values }, 8), metrics);
  assert.equal(cost.comparisons[0].classification, "exact-agreement");
  assert.deepEqual(cost.byModel.a.effects, cost.byModel.b.effects);
});
