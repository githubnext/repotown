import assert from "node:assert/strict";
import { before, test } from "node:test";
import { adoptionObservation } from "../public/cracktro/studies/adoption-trial.js";
import { resolveTreatment } from "../src/engine/adoption-treatment.js";
import { fingerprint } from "../src/engine/convergence-workload.js";
import { calibrationPanels } from "../src/studies/adoption-calibration.mjs";
import { adoptionFalsification } from "../src/studies/adoption-falsification.mjs";
import { adoptionFit } from "../src/studies/adoption-fit.mjs";

// Mock a complete design from one unrelated town. Never open the protected towns in tests.
let rows;
before(() => {
  const { specs } = calibrationPanels();
  const templates = Object.fromEntries(Object.entries(specs["grid-100-15"].arms)
    .map(([arm, config]) => [arm, adoptionObservation(223, config)]));
  rows = Object.entries(specs).filter(([name]) => name.startsWith("grid-")).flatMap(([, spec]) =>
    spec.seeds.flatMap(seed => Object.entries(spec.arms).map(([arm, requested]) => {
      const base = templates[arm];
      const resolved = resolveTreatment(requested);
      const demand = structuredClone(base.demand);
      demand[0][0].push(`fixture-${seed}`);
      const assessments = base.tasks.assessments.map(a => !a.initialHazard ? a : {
        ...a, initialHazard: { ...a.initialHazard, ratio: resolved.agentHazard,
          intensity: a.initialHazard.humanIntensity * resolved.agentHazard },
      });
      const cleanMerges = { A: 2, B: 3, C: 2, D: 3, E: 3, F: 4, G: 3, H: 5 }[arm];
      return { ...base, seed, requested, resolved, demand, workloadDigest: fingerprint(demand),
        tasks: { ...base.tasks, assessments },
        inputs: { ...base.inputs, seed, demand, verificationMinutes: resolved.minutes },
        effective: { ...base.effective, verificationMinutes: resolved.minutes },
        values: { ...base.values, cleanMerges, merges: cleanMerges + base.values.defectiveMerges } };
    })));
});

test("strict staffing direction admits a tie as a counterexample; protected outcomes never enter development", () => {
  const audit = adoptionFalsification(rows);
  assert.deepEqual(adoptionFalsification(rows.toReversed()), audit);
  assert.equal(audit.negativeControls.agentHazard.comparisons, 384);
  assert.equal(audit.negativeControls.minutes.comparisons, 112);
  assert.deepEqual(audit.negativeControls.agentHazard.mismatches, []);
  assert.deepEqual(audit.negativeControls.minutes.mismatches, []);
  assert.equal(audit.holdout.cleanMerges.counterexamples, 14);
  assert.deepEqual(audit.holdout.cleanMerges.estimates.slice(0, 2).map(e => e.delta), [0, 1]);
  assert.equal(audit.exposure.cells, 672);
  assert.equal(audit.qualification.dimensions.internalValidity.status, "conditionally-supported");
  for (const k of ["statisticalSupport", "empiricalValidity", "interventionValidity", "reproducibility"])
    assert.equal(audit.qualification.dimensions[k].status, "unqualified");
  const altered = rows.map(r => r.arm !== "F" ? r : { ...r,
    values: { ...r.values, cleanMerges: r.values.cleanMerges + 1, merges: r.values.merges + 1 } });
  const changed = adoptionFalsification(altered);
  assert.deepEqual(changed.development, audit.development);
  assert.deepEqual(changed.split.development, audit.split.development);
  assert.notEqual(changed.split.quarantine.sha256, audit.split.quarantine.sha256);
  assert.notEqual(changed.split.intervention.sha256, audit.split.intervention.sha256);
  assert.equal(changed.holdout.cleanMerges.counterexamples, 0);
});

test("a manual placebo violation contradicts isolation without dropping or repairing that cell", () => {
  const [first, ...rest] = rows;
  const audit = adoptionFalsification([{ ...first, values: { ...first.values, reviewWaitingHours: 0 } }, ...rest]);
  assert.deepEqual(audit.negativeControls.agentHazard.mismatches, ["830001/A/0.5/15"]);
  assert.deepEqual(audit.negativeControls.minutes.mismatches, ["830001/A/0.5/30"]);
  assert.equal(audit.qualification.dimensions.internalValidity.status, "contradicted");
  assert.equal(audit.development.reviewWaitingHours.estimates.length, 28);
});

test("duplicate, relabelled, misassigned and unaccounted cells cannot certify a split", () => {
  const [first, ...rest] = rows;
  assert.throws(() => adoptionFalsification(rest), /complete/);
  assert.throws(() => adoptionFalsification([rest[0], ...rest]), /Duplicate/);
  assert.throws(() => adoptionFalsification([{ ...first, seed: 830101 }, ...rest]), /inputs/);
  assert.throws(() => adoptionFalsification([{ ...first, requested: { ...first.requested, agentHazard: 1 } }, ...rest]),
    /treatment/);
  assert.throws(() => adoptionFalsification([{ ...first, labor: null }, ...rest]), /production diagnostics/);
});

test("changing both held-out columns and quarantined staffing cannot change any synthetic fit output except holdout", () => {
  const options = { synthetic: { agentHazard: 1, minutes: 15 } };
  const fixture = rows.map(r => ({ ...r, values: { ...r.values,
    submissions: r.resolved.available ? 30 - 4 * r.resolved.agentHazard : 12 } }));
  const { holdout, ...fit } = adoptionFit(fixture, options);
  assert.equal(fit.status, "complete");
  for (const r of fixture) {
    if (r.seed < 830100 && "ABCD".includes(r.arm)) continue;
    r.values.merges += r.requested.mask + 1;
    r.values.submissions += 100;
  }
  const { holdout: changed, ...refit } = adoptionFit(fixture.toReversed(), options);
  assert.deepEqual(refit, fit);
  assert.notDeepEqual(changed, holdout);
});
