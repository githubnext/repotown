import assert from "node:assert/strict";
import test from "node:test";
import { adoptionFactorial } from "../src/studies/adoption-factorial.mjs";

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
