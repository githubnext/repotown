import assert from "node:assert/strict";
import test from "node:test";
import { createStudiesService } from "../src/studies/api.mjs";
import { resolveTreatment, validateDesign } from "../src/engine/adoption-treatment.js";
import { hazards, holdout, minutes } from "../src/studies/adoption-calibration.mjs";
import { adoptionBreakpoints } from "../src/studies/adoption-breakpoints.mjs";
import { sha256Hex } from "../src/studies/provenance.mjs";
import receipt from "../spec/empirical/fixtures/agent-adoption-calibration-v1.json" with { type: "json" };

test("published calibration separates complete paired replay from empirical support", async () => {
  const { specs } = await createStudiesService().adoptionPanels(undefined, undefined, true);
  assert.deepEqual(Object.keys(receipt.runs), Object.keys(specs));
  for (const [name, spec] of Object.entries(specs))
    assert.equal(receipt.runs[name].cells, spec.seeds.length * Object.keys(spec.arms).length);
  const { empirical, synthetic, D3, D4, negativeControls } = receipt.scorecard;
  assert.equal(empirical.status, "abstain");
  assert.equal(empirical.eligibleWorkplacePopulation, null);
  assert.equal(D3.withJointArrivalSupport, 0);
  assert.equal(D4.source, "synthetic");
  assert.equal(sha256Hex(synthetic.population), receipt.populationDigest);
  assert.ok(Math.abs(synthetic.population.reduce((sum, point) => sum + point.weight, 0) - 1) < 1e-10);
  for (const control of Object.values(negativeControls)) assert.deepEqual(control.mismatches, []);
  assert.ok(Object.values(synthetic.holdoutMisses).every(metrics => metrics.includes("reviewWaitingHours")));
  assert.equal(D4.capacity.noSecondSession, D4.capacity.pairs);
  assert.equal(D4.capacity.realizedEffect, "unsupported");
});

test("calibration panels round-trip through Studies without changing the historical control", async () => {
  const service = createStudiesService();
  const { specs } = await service.adoptionPanels(undefined, undefined, true);
  const historical = await service.adoptionPanels(undefined, "native");
  assert.deepEqual(specs.native.arms, historical.arms);
  for (const spec of Object.values(specs)) {
    const validation = await service.validate(spec);
    assert.ok(validation.valid, JSON.stringify(validation.errors));
    assert.deepEqual(validation.normalized.arms, spec.arms);
  }
  const mixed = structuredClone(specs["grid-100-15"].arms);
  mixed.B.agentHazard = 0.5;
  assert.throws(() => validateDesign(mixed), /Unmatched/);
});

test("hazard overrides cannot silently bind to the wrong population", () => {
  for (const agentHazard of [0, 2.51, NaN, "1", null])
    assert.throws(() => resolveTreatment({ mask: 1, agentHazard }), /agentHazard/);
  for (const options of [{ defects: "matched" }, { panel: "review-ready" }, { panel: "endogenous" }])
    assert.throws(() => resolveTreatment({ mask: 0, agentHazard: 1, ...options }), /agentHazard/);
});

test("breakpoint brackets preserve repeated crossings, ties and congestion without imputing missing data", () => {
  const rows = [];
  for (const [i, agentHazard] of hazards.entries()) for (const quote of minutes)
    for (const seed of holdout) for (const arm of "ABCDEFGH") {
      const diff = arm === "B" ? [1, 0, -1, 1, 1, 0, 0][i] : 0;
      rows.push({ arm, seed, resolved: { agentHazard, minutes: quote },
        values: { cleanMerges: 2 + diff, submissions: arm === "B" ? 5 : 4, reviewWaitingHours: arm === "B" ? 10 : 5 } });
    }
  const [map] = adoptionBreakpoints(rows.reverse());
  assert.deepEqual(map.reversals["B-A"].observed, [[0.5, 1], [1, 1.25]]);
  assert.equal(map.reversals["B-A"].noReversal, 0);
  assert.equal(map.reversals["E-A"].noReversal, map.reversals["E-A"].draws);
  assert.equal(map.points[1].warningShare, 1);
  assert.equal(map.points[0].congestionWarning, false);
  rows[0].values.submissions = null;
  assert.throws(() => adoptionBreakpoints(rows), /Incomplete/);
});
