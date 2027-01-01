import assert from "node:assert/strict";
import { before, test } from "node:test";
import { adoptionObservation } from "../public/cracktro/studies/adoption-trial.js";
import { resolveTreatment } from "../src/engine/adoption-treatment.js";
import { calibrationPanels } from "../src/studies/adoption-calibration.mjs";
import { exposures } from "../src/studies/structural-hazards.mjs";

// Exercise the full shape without evaluating any holdout town.
let rows;
before(() => {
  const { holdout, specs } = calibrationPanels();
  const templates = Object.fromEntries([..."ABEF"].map(arm =>
    [arm, adoptionObservation(7, specs["grid-100-15"].arms[arm])]));
  rows = Object.entries(specs).filter(([name]) => name.startsWith("grid-")).flatMap(([, spec]) =>
    holdout.flatMap(seed => [..."ABEF"].map(arm => {
      const base = templates[arm], requested = spec.arms[arm], resolved = resolveTreatment(requested);
      const assessments = base.tasks.assessments.map(a => !a.initialHazard ? a : {
        ...a, initialHazard: { ...a.initialHazard, ratio: resolved.agentHazard,
          intensity: a.initialHazard.humanIntensity * resolved.agentHazard },
      });
      return { ...base, seed, requested, resolved, inputs: { ...base.inputs, seed, verificationMinutes: resolved.minutes },
        tasks: { ...base.tasks, assessments } };
    })));
});

test("hazard accounting includes unaffected assessments and separates introductions from inherited targets", () => {
  const report = exposures(rows);
  const [none, small, large] = report.repairControls;
  assert.equal(none.introductions, 0);
  assert.ok(small.affected > 0 && small.affected < large.affected);
  assert.deepEqual(exposures(rows.toReversed()), report);
  const { A, B, F } = report.grid[0].observations;
  assert.equal(A[0].agent.defectsPerAssessment, null);
  const b = B[0], s = b.sensitivity;
  assert.equal(b.agent.assessments + b.human.assessments, b.submissions);
  assert.ok(b.agent.affected < b.agent.assessments && b.agent.assessments > 0);
  assert.equal(b.initialDefects, b.agent.defects + b.human.defects);
  assert.equal(b.introducedDefects, b.initialDefects + b.repairDefects);
  assert.equal(b.agent.intensity, b.agent.humanIntensity / 2);
  assert.ok(Math.abs(s.heterogeneousIntensity - b.agent.intensity) < 1e-10);
  assert.notEqual(s.heterogeneousAffected, s.expectedAffected);
  assert.ok(s.correlatedBothAffected > s.independentBothAffected);
  assert.equal(s.noRetryIntensity, b.agent.intensity);
  assert.ok(F[0].sensitivity.noRetryIntensity < F[0].agent.intensity);
  assert.ok(F[0].inheritedRepairTargets > 0);
  assert.equal(F[0].introducedDefects, F[0].initialDefects + F[0].repairDefects);
  assert.equal(A[0].sensitivity.correlatedBothAffected, null);
});

test("partial repair attribution withholds attempt rates, not the observed introductions", () => {
  const partial = rows.map(row => row.arm !== "B" ? row : { ...row, quality: { ...row.quality,
    lineage: { ...row.quality.lineage, repairAttemptExposure: {
      ...row.quality.lineage.repairAttemptExposure, complete: false,
    } } } });
  const point = exposures(partial).grid[0];
  assert.deepEqual(point.contrasts["B-A"].repairDefectsPerAttempt, { nPairs: 0, delta: null });
  assert.equal(point.contrasts["B-A"].repairDefects.nPairs, 4);
});

test("missing cells and falsified hazard receipts cannot silently change the exposure denominator", () => {
  assert.throws(() => exposures(rows.slice(1)), /complete/);
  assert.throws(() => exposures([rows[1], ...rows.slice(1)]), /unique/);
  const bad = structuredClone(rows[1]);
  bad.tasks.assessments.find(a => a.initialHazard).initialHazard.intensity++;
  assert.throws(() => exposures([rows[0], bad, ...rows.slice(2)]), /initial hazard/);
});
