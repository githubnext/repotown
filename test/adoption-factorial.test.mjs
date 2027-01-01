import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { adoptionFactorial, phase2gTailStability } from "../src/engine/adoption-factorial.js";
import { bootstrapMeanCi95 } from "../public/study-metrics.js";

const seeds = [7, 19, 41, 73, 101];
const offsets = { A: 0, B: 1, C: 2, D: 6, E: 4, F: 7, G: 6, H: 14 };
const threeWay = "((H-G)-(F-E))-((D-C)-(B-A))";

function panel(ids = seeds) {
  return Object.entries(offsets).flatMap(([arm, offset]) =>
    ids.map((seed, i) => ({ arm, seed, values: { cleanMerges: offset + i, hours: offset / 2 + i } })));
}

test("all adoption effects use matched seeds, including both interactions and the three-way", () => {
  const rows = panel();
  const result = adoptionFactorial(rows, seeds);
  const scrambled = [...rows.filter(r => r.arm !== "B"), ...rows.filter(r => r.arm === "B").reverse()];
  assert.deepEqual(adoptionFactorial(scrambled, seeds.toReversed()), result);
  const { cleanMerges, hours } = result.metrics;
  assert.equal(result.pilotBudget, null);
  assert.equal(cleanMerges.arms.C.mean, 4);
  const deltas = { "B-A": 1, "D-C": 4, "C-A": 2, "D-B": 5, "F-B": 6, "E-A": 4,
    "H-G": 8, "F-E": 3, "H-F": 7, "G-E": 2, "(D-C)-(B-A)": 3, "(F-E)-(B-A)": 2, [threeWay]: 2 };
  for (const [name, value] of Object.entries(deltas)) {
    assert.equal(cleanMerges.effects[name].delta, value);
    assert.deepEqual(cleanMerges.effects[name].ci95, [value, value]);
    assert.equal(hours.effects[name].delta, value / 2);
  }
  assert.equal(cleanMerges.effects["B-A"].decision, "practically-equivalent");
  assert.equal(hours.effects["B-A"].decision, "increase");
});

test("incomplete pairs withhold intervals only for affected estimates; smoke runs remain descriptive", () => {
  const rows = panel();
  rows[0].values.hours = null;
  const { arms, effects } = adoptionFactorial(rows, seeds).metrics.hours;
  assert.deepEqual(arms.A, { n: 4, mean: 2.5, missing: 1, ci95: null });
  for (const name of ["B-A", "(D-C)-(B-A)", "(F-E)-(B-A)", threeWay]) {
    assert.equal(effects[name].missing, 1);
    assert.equal(effects[name].nPairs, 4);
    assert.equal(effects[name].ci95, null);
    assert.equal(effects[name].decision, "inconclusive");
  }
  assert.deepEqual(effects["D-C"].ci95, [2, 2]);
  const smoke = adoptionFactorial(panel([7]), [7]).metrics.cleanMerges;
  assert.equal(smoke.arms.A.ci95, null);
  assert.equal(smoke.effects[threeWay].ci95, null);
});

test("pilot uses sample variance of nine prespecified contrasts, not supplementary effects", () => {
  const pilot = [2701, 2702, 2703, 2704];
  function budget(scale) {
    const rows = panel(pilot);
    for (const { arm, seed, values } of rows) {
      const i = seed - 2701;
      values.cleanMerges = arm === "G" ? 3 * i : arm === "H" ? (3 + scale) * i : 0;
    }
    return adoptionFactorial(rows, pilot.toReversed()).pilotBudget;
  }
  assert.equal(budget(0).planned, 8);
  const plan = budget(1);
  assert.equal(Object.keys(plan.variances).length, 9);
  assert.equal(plan.variances[threeWay], 5 / 3);
  assert.equal(plan.maxVariance, 5 / 3);
  assert.equal(plan.planned, 13);
  assert.equal(plan.capped, false);
  const capped = budget(2);
  assert.equal(capped.uncapped, 52);
  assert.equal(capped.capped, true);
  assert.deepEqual(capped.replicationSeeds, Array.from({ length: 16 }, (_, i) => 3701 + i));
  const incomplete = panel(pilot);
  incomplete[0].values.cleanMerges = null;
  assert.throws(() => adoptionFactorial(incomplete, pilot), /Incomplete pilot/);
});

test("rejects malformed metrics and unmatched, missing or duplicate adoption cells", () => {
  const rows = panel();
  assert.throws(() => adoptionFactorial(rows, [...seeds, 7]), /seeds/);
  assert.throws(() => adoptionFactorial(rows, seeds.slice(1)), /Unexpected/);
  assert.throws(() => adoptionFactorial(rows.slice(1), seeds), /Missing/);
  assert.throws(() => adoptionFactorial(rows.with(0, rows[1]), seeds), /Duplicate/);
  assert.throws(() => adoptionFactorial(rows.with(0, { ...rows[0], arm: "I" }), seeds), /Unexpected/);
  rows[1].values.hours = Infinity;
  assert.throws(() => adoptionFactorial(rows, seeds), /hours/);
  const switched = { ...rows[1], values: { cleanMerges: 0, other: 42 } };
  assert.throws(() => adoptionFactorial([rows[0], switched, ...rows.slice(2)], seeds), /hours/);
});

test("v1 synthetic fixture preserves historical pointwise numerical conventions", () => {
  const fixture = JSON.parse(readFileSync(new URL("./fixtures/adoption-factorial-v1.json", import.meta.url), "utf8"));
  const rows = [..."ABCDEFGH"].flatMap((arm, j) => seeds.map((seed, i) =>
    ({ arm, seed, values: { cleanMerges: (i * i + j * i + j) % 13 } })));
  const { arms, effects } = adoptionFactorial(rows, seeds).metrics.cleanMerges;
  assert.deepEqual(arms.A, fixture.armA);
  assert.deepEqual(effects["B-A"], fixture.bMinusA);
  assert.deepEqual(effects["(D-C)-(B-A)"], fixture.reviewInteraction);
});

test("phase 2G uses nine adjusted, within-seed contrasts without changing pointwise output", () => {
  const ids = Array.from({ length: 80 }, (_, i) => 810001 + i);
  const rows = [..."ABCDEFGH"].flatMap((arm, j) => ids.map((seed, i) =>
    ({ arm, seed, values: { cleanMerges: i * 10 + (i * (j + 1) + j * j) % 11 } })));
  const legacy = adoptionFactorial(rows, ids);
  const result = adoptionFactorial(rows, ids, { analysis: "phase-2g" });
  assert.deepEqual({ seeds: result.seeds, metrics: result.metrics, pilotBudget: result.pilotBudget }, legacy);
  const analysis = result.phase2g;
  assert.deepEqual(Object.keys(analysis.family), [
    "B-A", "D-C", "C-A", "D-B", "F-B", "E-A",
    "(D-C)-(B-A)", "(F-E)-(B-A)", threeWay,
  ]);
  assert.equal(analysis.fixedTargetComplete, true);
  assert.equal(analysis.familyAlpha, 0.05);
  assert.equal(analysis.perContrastAlpha, 0.05 / 9);
  assert.equal(analysis.draws, 1000);
  assert.equal(analysis.practicalMargin, 1);
  const expected = ids.map((_, i) => {
    const value = j => (i * (j + 1) + j * j) % 11;
    const ba = value(1) - value(0), dc = value(3) - value(2), fe = value(5) - value(4);
    return { "B-A": ba, "D-C": dc, "C-A": value(2) - value(0), "D-B": value(3) - value(1),
      "F-B": value(5) - value(1), "E-A": value(4) - value(0), "(D-C)-(B-A)": dc - ba,
      "(F-E)-(B-A)": fe - ba, [threeWay]: (value(7) - value(6)) - fe - (dc - ba) };
  });
  for (const [name, effect] of Object.entries(analysis.family)) {
    const perSeed = expected.map(row => row[name]);
    assert.equal(effect.delta, perSeed.reduce((a, b) => a + b, 0) / 80);
    assert.deepEqual(effect.simultaneousCi,
      bootstrapMeanCi95(perSeed, `adoption-phase-2g:cleanMerges:${name}`, 1000, 0.05 / 9));
    assert.equal(effect.halfWidth, (effect.simultaneousCi[1] - effect.simultaneousCi[0]) / 2);
  }
  assert.deepEqual(adoptionFactorial(rows.toReversed(), ids.toReversed(), { analysis: "phase-2g" }).phase2g, analysis);
});

test("phase 2G withholds incomplete blocks and never makes partial-cohort decisions", () => {
  const ids = Array.from({ length: 80 }, (_, i) => 810001 + i);
  const rows = panel(ids);
  const complete = adoptionFactorial(rows, ids, { analysis: "phase-2g" }).phase2g;
  assert.equal(complete.family["B-A"].decision, "inconclusive");
  assert.equal(complete.family["(D-C)-(B-A)"].decision, "increase");
  for (const row of rows) if (row.arm === "B") row.values.cleanMerges -= 0.5;
  assert.equal(adoptionFactorial(rows, ids, { analysis: "phase-2g" }).phase2g.family["B-A"].decision,
    "practically-equivalent");
  rows.find(row => row.arm === "H").values.cleanMerges = null;
  const incomplete = adoptionFactorial(rows, ids, { analysis: "phase-2g" }).phase2g;
  assert.equal(incomplete.incompleteBlocks, 1);
  assert.equal(incomplete.fixedTargetComplete, false);
  assert.equal(incomplete.family[threeWay].nPairs, 79);
  assert.equal(incomplete.family["B-A"].nPairs, 80);
  for (const effect of Object.values(incomplete.family)) {
    assert.equal(effect.simultaneousCi, null);
    assert.equal(effect.decision, "inconclusive");
  }
  const partialIds = ids.slice(0, 5);
  const partial = adoptionFactorial(panel(partialIds), partialIds, { analysis: "phase-2g" }).phase2g;
  assert.equal(partial.fixedTargetComplete, false);
  assert.deepEqual(partial.family["B-A"].simultaneousCi, [1, 1]);
  assert.equal(partial.family["B-A"].decision, "inconclusive");
  assert.throws(() => adoptionFactorial(panel(), seeds, { analysis: "phase-2g" }), /phase 2G seed/);
  assert.throws(() => adoptionFactorial(panel(), seeds, { analysis: "other" }), /Unknown/);
  assert.throws(() => adoptionFactorial(panel(partialIds).slice(1), partialIds, { analysis: "phase-2g" }), /Missing/);
});

test("supplemental tail check uses the same complete seed contrasts and never replaces the primary intervals", () => {
  const ids = Array.from({ length: 80 }, (_, i) => 810001 + i);
  const rows = panel(ids);
  for (const row of rows) if (row.arm === "H") row.values.cleanMerges += row.seed % 13;
  const primary = adoptionFactorial(rows, ids, { analysis: "phase-2g" }).phase2g;
  const check = phase2gTailStability(rows.toReversed(), ids);
  assert.deepEqual(Object.keys(check.family), Object.keys(primary.family));
  for (const [name, effect] of Object.entries(check.family)) {
    const { simultaneousCi, decision } = primary.family[name];
    assert.deepEqual(effect.primary, { simultaneousCi, decision });
    assert.equal(effect.agreements, 10);
  }
  assert.equal(check.family["B-A"].primary.decision, "inconclusive"); // touches the margin
  const xs = ids.map(seed => 2 + seed % 13);
  const cis = Array.from({ length: 10 }, (_, i) =>
    bootstrapMeanCi95(xs, `posthoc-phase2g-tail-stability:${threeWay}:${i}`, 20000, 0.05 / 9));
  const range = i => [Math.min(...cis.map(ci => ci[i])), Math.max(...cis.map(ci => ci[i]))];
  assert.deepEqual(check.family[threeWay].lowerRange, range(0));
  assert.deepEqual(check.family[threeWay].upperRange, range(1));
  assert.equal(check.supplementalCost.bootstrapMeans, 200000);
  assert.throws(() => phase2gTailStability(panel(ids.slice(1)), ids.slice(1)), /complete Phase 2G/);
  rows[0].values.cleanMerges = null;
  assert.throws(() => phase2gTailStability(rows, ids), /complete Phase 2G/);
});
