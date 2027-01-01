import assert from "node:assert/strict";
import test from "node:test";
import { screen } from "../scripts/empirical/inference.mjs";
import design from "../spec/empirical/fixtures/agent-adoption-morris-screen-v1.json" with { type: "json" };
import receipt from "../spec/empirical/fixtures/agent-adoption-qualification-v1.json" with { type: "json" };
import { adoptionSensitivity, screenAdoptionPanels } from "../src/studies/adoption-sensitivity.mjs";

const { generator, response: { outcomes }, replication: { seeds, arms } } = design;

test("published support follows audited exposure at both ends, not completed trial counts", () => {
  const { morris, cohort } = receipt;
  assert.equal(morris.runtimeSha256, cohort.requalification.runtimeSha256);
  assert.equal(morris.graphFingerprint, cohort.requalification.graphFingerprint);
  assert.equal(new Set(morris.points.map(p => p.runId)).size, design.replication.plannedPoints);
  assert.equal(morris.points.length, design.points.length);
  assert.equal(morris.completedCells, seeds.length * arms.length * morris.points.length);
  assert.ok(morris.points.every(p => p.verified && !p.mismatches));
  const active = morris.points.map(p => !p.inactive.length && !p.noGeneratedCandidate.length);
  for (const [i, factor] of generator.factorOrder.entries()) {
    const eligible = [];
    for (let t = 0; t < generator.trajectories; t++) {
      const start = t * (generator.factorOrder.length + 1) + i;
      if (active[start] && active[start + 1]) eligible.push(t);
    }
    for (const metric of outcomes) {
      const { ranking, statistics } = morris.balanced[metric];
      const observed = statistics[factor];
      assert.deepEqual(observed.validTrajectories, eligible.filter(t => {
        const start = t * (generator.factorOrder.length + 1) + i;
        return !morris.points.slice(start, start + 2).some(p =>
          p.missing.some(row => row.outcomes.includes(metric)));
      }));
      assert.equal(observed.completePairs, observed.validTrajectories.length * seeds.length);
      assert.equal(ranking.includes(factor), observed.completePairs > 0);
      if (!observed.completePairs) assert.equal(observed.muStar, null);
    }
  }
});

function panels() {
  return design.points.map(item => {
    const { point, index } = item;
    const rows = seeds.flatMap((seed, i) => arms.map(arm => {
      const increment = point.implementation === "matched" ? 1 + Math.floor(index / 8) : 0;
      const clean = i + (arm === "B" ? increment * 8 : 0);
      const values = Object.fromEntries(outcomes.map(k => [k, clean]));
      if (arm === "A" && i === 0) values.escapeProbability = null;
      return { arm, seed, values };
    })).reverse();
    return { ...item, rows, inactive: [], unexposed: [] };
  });
}

test("paired screen adds support diagnostics without changing the frozen design or legacy result", () => {
  const spec = { ...generator, observables: { y: {} } };
  const seen = [];
  const legacy = screen(spec, (point, screenStreamSeed) => {
    seen.push({ point, screenStreamSeed });
    return { y: [point.implementation === "matched" ? 1 : 0] };
  });
  assert.deepEqual(seen, design.points.map(({ point, screenStreamSeed }) => ({ point, screenStreamSeed })));
  assert.deepEqual(legacy.implementation.y, { n: 4, muStar: 2,
    signed: { estimate: 2, n: 4, se: 0, ci95: [2, 2] }, insensitive: false });
  let next = 0;
  const paired = screen(spec, () => ({ y: ++next === 1 ? [1, 2, 3] : [1, 2, 3, 4] }), { pairedReplicates: 4 });
  assert.equal(paired.implementation.y.completePairs, 12);
  assert.equal(paired.implementation.y.transitions[0].status, "missing");
  assert.equal(paired.defects.y.completePairs, 16);
});

test("balanced responses, within-seed contrasts and trajectory ranks preserve nulls and ties", () => {
  const input = panels();
  const { balanced, supplemental } = screenAdoptionPanels(input);
  assert.deepEqual(Object.keys(balanced), outcomes);
  const clean = balanced.cleanMerges.statistics;
  assert.deepEqual(clean.implementation.elementaryEffects, [2, 4, 6, 8]);
  assert.equal(clean.implementation.muStar, 5);
  assert.equal(clean.implementation.signedMean, 5);
  assert.equal(clean.implementation.sd, Math.sqrt(20 / 3));
  assert.deepEqual(clean.implementation.leaveOneOutRanks, [1, 1, 1, 1]);
  assert.equal(clean.staffing.signedMean, null);
  assert.equal(clean.staffing.rank, 2);
  assert.equal(clean.defects.rank, 2);
  assert.deepEqual(balanced.escapeProbability.ranking, []);
  assert.equal(balanced.escapeProbability.statistics.implementation.rank, null);
  for (const [name, value] of Object.entries({ "B-A": 40, "F-E": 0, "(F-E)-(B-A)": -40, "(D-C)-(B-A)": -40 }))
    assert.equal(supplemental[name].cleanMerges.statistics.implementation.signedMean, value);
});

test("incomplete runs withhold ranks, while missing and unsupported endpoints reject only applicable steps", () => {
  const partial = adoptionSensitivity([{ record: { state: { status: "completed" } } }]);
  assert.equal(partial.completedPoints, 1);
  assert.ok(!("balanced" in partial));
  const input = panels();
  input[1].rows[0].values.costPerCleanMergeUsd = null; // H is not part of B−A.
  input[12].inactive.push({ arm: "E", seed: seeds[0] });
  input[22].unexposed.push({ arm: "A", seed: seeds[1] });
  const { balanced, supplemental } = screenAdoptionPanels(input);
  const cost = balanced.costPerCleanMergeUsd.statistics;
  assert.equal(cost.implementation.completePairs, 12);
  assert.deepEqual(cost.defects.missingTransitions, [0]);
  assert.deepEqual(cost.strategy.unsupportedTransitions, [1]);
  assert.deepEqual(cost.verificationMinutes.unsupportedTransitions, [1]);
  assert.deepEqual(cost.delegation.unsupportedTransitions, [2]);
  assert.equal(supplemental["B-A"].costPerCleanMergeUsd.statistics.implementation.completePairs, 16);
  const policy = screenAdoptionPanels(input, { estimand: "policy-availability" });
  assert.equal(policy.balanced.cleanMerges.statistics.strategy.completePairs, 16);
  assert.equal(policy.balanced.cleanMerges.statistics.delegation.completePairs, 16);
  assert.equal(policy.balanced.costPerCleanMergeUsd.statistics.implementation.completePairs, 12);
  assert.equal(policy.balanced.escapeProbability.statistics.implementation.completePairs, 0);
  assert.throws(() => screenAdoptionPanels(input, { estimand: "realized" }), /realized exposure/);
  input[0].screenStreamSeed++;
  assert.throws(() => screenAdoptionPanels(input), /Unmatched Morris/);
});
