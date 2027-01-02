import assert from "node:assert/strict";
import { before, test } from "node:test";
import { adoptionObservation } from "../public/cracktro/studies/adoption-trial.js";
import { arms, compressIntake, resolveTreatment } from "../src/engine/adoption-treatment.js";
import { hazards } from "../src/studies/adoption-calibration.mjs";
import { structuralPanels } from "../src/studies/adoption-structural.mjs";
import { exposures } from "../src/studies/structural-hazards.mjs";

// Exercise the full shape without evaluating any holdout town.
let rows, pressure, report;
before(() => {
  const { specs } = structuralPanels();
  const templates = Object.fromEntries([...arms].map(arm =>
    [arm, adoptionObservation(7, specs["grid-100-15"].arms[arm])]));
  const grid = prefix => Object.entries(specs).filter(([name]) => name.startsWith(prefix)).flatMap(([, spec]) =>
    spec.seeds.flatMap(seed => [...arms].map(arm => {
      const base = templates[arm], requested = spec.arms[arm], resolved = resolveTreatment(requested);
      const demand = resolved.compressedIntake ? compressIntake(base.demand) : base.demand;
      const assessments = base.tasks.assessments.map(a => !a.initialHazard ? a : {
        ...a, initialHazard: { ...a.initialHazard, ratio: resolved.agentHazard,
          intensity: a.initialHazard.humanIntensity * resolved.agentHazard },
      });
      return { ...base, seed, requested, resolved, demand,
        inputs: { ...base.inputs, seed, demand, verificationMinutes: resolved.minutes },
        effective: { ...base.effective, verificationMinutes: resolved.minutes }, tasks: { ...base.tasks, assessments } };
    })));
  rows = grid("grid-");
  pressure = grid("pressure-");
  report = exposures(rows, pressure);
});

test("hazard accounting includes unaffected assessments and separates introductions from inherited targets", () => {
  const [none, small, large] = report.repairControls;
  assert.equal(none.introductions, 0);
  assert.ok(small.affected > 0 && small.affected < large.affected);
  assert.deepEqual(exposures(rows.toReversed(), pressure.toReversed()), report);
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

test("both review modes and intake schedules join native clean reversals to paired opportunity and incidence", () => {
  assert.equal(report.surfaces.length, 16);
  for (const s of report.surfaces) {
    const grid = s.intake === "regular" ? report.grid : report.compressed;
    const points = grid.filter(p => p.minutes === s.minutes);
    assert.deepEqual(s.hazardGrid, points.map(p => p.agentHazard));
    assert.equal(s.reviewEffort, "DH".includes(s.contrast[0]) ? "fixed" : "baseline");
    assert.equal(s.reviewers, "FH".includes(s.contrast[0]) ? 4 : 2);
    assert.deepEqual(s.reversals, []);
    for (const [i, p] of points.entries()) {
      const d = s.delta;
      assert.equal(d.cleanMerges[i], d.submissions[i] - d.unmerged[i] - d.defectiveMerges[i]);
      assert.ok(Math.abs(d.initialVolumeComponent[i] + d.initialRateComponent[i] - d.initialDefects[i]) < 1e-10);
      assert.equal(d.introducedDefects[i], d.initialDefects[i] + d.repairDefects[i]);
      const c = p.observations[s.contrast[0]][0];
      assert.equal(s.agent.noRetryAffected[i], c.sensitivity.noRetryAffected);
      assert.equal(s.agent.heterogeneousAffected[i], c.sensitivity.heterogeneousAffected);
      assert.equal(s.agent.correlatedBothAffected[i], c.sensitivity.correlatedBothAffected);
    }
  }
  const changed = pressure.map(r => {
    if (r.resolved.minutes !== 30 || !"GH".includes(r.arm)) return r;
    const merges = r.arm === "G" ? 2 : [3, 2, 1, 1, 2, 3, 3][hazards.indexOf(r.resolved.agentHazard)];
    return { ...r, values: { ...r.values, merges, cleanMerges: merges, defectiveMerges: 0 } };
  });
  const surfaces = exposures(rows, changed).surfaces;
  const fixed = surfaces.find(s => s.intake === "compressed" && s.minutes === 30 && s.contrast === "H-G");
  assert.deepEqual(fixed.delta.cleanMerges, [1, 0, -1, -1, 0, 1, 1]);
  assert.deepEqual(fixed.reversals, [[.5, 1], [1.25, 2]]);
  assert.equal(surfaces.filter(s => s.reversals.length).length, 1);
});

test("partial repair and retry attribution withhold only the unsupported metrics", () => {
  const partial = rows.map(row => row.arm !== "B" ? row : { ...row, quality: { ...row.quality,
    lineage: { ...row.quality.lineage, repairAttemptExposure: {
      ...row.quality.lineage.repairAttemptExposure, complete: false,
    } } } });
  const index = pressure.findIndex(r => r.arm === "D");
  const bad = structuredClone(pressure[index]);
  bad.quality.production.pulls.find(p => p.author === "copilot").nominalLines = null;
  const { grid, surfaces } = exposures(partial, pressure.with(index, bad));
  const point = grid[0];
  assert.deepEqual(point.contrasts["B-A"].repairDefectsPerAttempt, { nPairs: 0, delta: null });
  assert.equal(point.contrasts["B-A"].repairDefects.nPairs, 4);
  const sampled = surfaces.find(s => s.intake === "regular" && s.contrast === "B-A");
  assert.equal(sampled.partialPairs.repairDefectsPerAttempt[0], 0);
  assert.equal(sampled.delta.repairDefectsPerAttempt[0], null);
  const fixed = surfaces.find(s => s.intake === "compressed" && s.contrast === "D-C");
  assert.equal(fixed.partialTowns.noRetryAffected[0], 3);
  assert.equal(fixed.partialPairs.inferredInitialRetries[0], 3);
  const original = report.surfaces.find(s => s.intake === "compressed" && s.contrast === "D-C");
  assert.deepEqual(fixed.delta.cleanMerges, original.delta.cleanMerges);
});

test("missing cells and falsified hazard receipts cannot silently change the exposure denominator", () => {
  assert.throws(() => exposures(rows.slice(1), pressure), /complete/);
  assert.throws(() => exposures(rows, [pressure[1], ...pressure.slice(1)]), /unique/);
  const bad = structuredClone(rows[1]);
  bad.tasks.assessments.find(a => a.initialHazard).initialHazard.intensity++;
  assert.throws(() => exposures([rows[0], bad, ...rows.slice(2)], pressure), /initial hazard/);
  const swapped = structuredClone(pressure[3]);
  swapped.demand = swapped.inputs.demand = rows[3].demand;
  assert.throws(() => exposures(rows, pressure.with(3, swapped)), /Unmatched structural/);
  const mislabeled = structuredClone(pressure[3]);
  mislabeled.effective.reviewEffort = "baseline";
  assert.throws(() => exposures(rows, pressure.with(3, mislabeled)), /Unmatched structural/);
  const inflated = structuredClone(rows[3]);
  inflated.values.cleanMerges++;
  assert.throws(() => exposures(rows.with(3, inflated), pressure), /Unreconciled hazard delivery/);
});
