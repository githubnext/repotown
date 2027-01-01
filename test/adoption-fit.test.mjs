import assert from "node:assert/strict";
import test from "node:test";
import { arms, observationProtocol, resolveTreatment } from "../src/engine/adoption-treatment.js";
import { adoptionFit } from "../src/studies/adoption-fit.mjs";

const synthetic = { agentHazard: 1, minutes: 15 };

// A deterministic recovery fixture, not simulated evidence. Only B/D respond to hazard;
// only C/D respond to minutes. Observation and forecast windows have different noise.
function fixture() {
  const rows = [];
  for (const [i, agentHazard] of [.5, .75, 1, 1.25, 1.5, 2, 2.5].entries()) {
    for (const verificationMinutes of [15, 30]) {
      for (const seed of [830001, 830002, 830003, 830004, 830101, 830102, 830103, 830104]) {
        const noise = [0, 1, 0, 2][seed % 100 - 1];
        for (const [mask, arm] of [...arms].entries()) {
          const requested = { mask, agentHazard, verificationMinutes, testingMode: "natural",
            laborAccounting: true, verificationDemand: true, defectLineage: true };
          const resolved = resolveTreatment(requested);
          const submissions = (mask & 1 ? 80 - 10 * i : 25) + noise;
          const merges = 10 - (mask & 2 && verificationMinutes === 30 ? 8 : 0) + noise + (mask & 4 ? 2 : 0);
          rows.push({ arm, seed, protocol: observationProtocol(resolved), requested, resolved, demand: [[seed]],
            inputs: { seed, verificationMinutes, demand: [[seed]] },
            labor: { window: { partialHistory: false } }, verificationDemand: { totals: {} },
            quality: { production: {}, lineage: {} },
            values: { submissions, merges, cleanMerges: merges - 1, introducedDefects: i + noise,
              reviewInspectionHours: 2, reviewWaitingHours: 4 } });
        }
      }
    }
  }
  return rows;
}

test("native synthetic recovery keeps weighted populations and freezes before independent staffing evaluation", () => {
  const rows = fixture();
  const fit = adoptionFit(rows, { synthetic });
  assert.equal(fit.status, "complete");
  assert.ok(fit.screening.agentHazard.arrivals.muStar > 0);
  assert.equal(fit.screening.agentHazard.throughput.muStar, 0);
  assert.ok(fit.screening.minutes.throughput.muStar > 0);
  assert.equal(fit.abc.populations.length, 2);
  assert.equal(fit.population.length, 1);
  assert.ok(Math.abs(fit.population[0].weight - 1) < 1e-10);
  assert.equal(fit.posterior.marginals.agentHazard.mass[0].value, 1);
  assert.equal(fit.posterior.marginals.minutes.mass[0].value, 15);
  assert.equal(fit.holdout.H.merges.actual, 2);
  assert.ok(Math.abs(fit.posteriorPredictive.B.submissions.residual - .5) < 1e-10);
  for (const row of rows) {
    if (row.seed >= 830103 && row.arm === "H") row.values.merges += 5;
    if (row.seed === 830003 && row.arm === "B") row.values.introducedDefects += 100;
    if (row.seed < 830100 && row.arm === "E") row.values.submissions += 20;
  }
  const changed = adoptionFit(rows.reverse(), { synthetic });
  assert.deepEqual(changed.history, fit.history);
  assert.deepEqual(changed.abc, fit.abc);
  assert.equal(changed.holdout.H.merges.actual, 7);
  assert.ok(changed.holdout.H.merges.outside);
  assert.ok(changed.posteriorPredictive.B.introducedDefects.outside);
});

test("observational aliases retain prior odds, not artificial identification from latent truth", () => {
  const rows = fixture();
  for (const row of rows) {
    if (row.resolved.agentHazard === 1.25 && row.resolved.available) row.values.submissions += 10;
  }
  const fit = adoptionFit(rows, { synthetic });
  assert.equal(fit.population.length, 2);
  assert.ok(Math.abs(fit.population[0].weight - .8) < 1e-10);
  assert.ok(Math.abs(fit.population[1].weight - .2) < 1e-10);
  for (const row of rows) Object.assign(row.values, { submissions: 10, merges: 2 });
  const constant = adoptionFit(rows, { synthetic });
  assert.equal(constant.status, "unsupported");
  assert.deepEqual(constant.population, []);
});

test("misspecification leaves an empty history and preserves the discrepancy without widening tolerances", () => {
  const rows = fixture();
  for (const row of rows) {
    if ([830003, 830004].includes(row.seed)) row.values.submissions += 100;
  }
  const fit = adoptionFit(rows, { synthetic });
  assert.equal(fit.status, "empty");
  assert.equal(fit.history.priorVolume, 0);
  assert.ok(fit.history.classes.every(c => c.reasons.includes("arrivals") && c.evidence.arrivals.variances.structural === 1));
  assert.ok(fit.priorPredictive.D.submissions.outside);
  assert.deepEqual(fit.population, []);
  assert.equal(fit.posterior, null);
  assert.equal(fit.holdout, null);
});

test("no empirical posterior, incompatible objectives or partial and relabelled grid cells", () => {
  const rows = fixture();
  const empirical = adoptionFit(rows);
  assert.equal(empirical.status, "abstain");
  assert.deepEqual(empirical.population, []);
  assert.throws(() => adoptionFit(rows, { observed: { introducedDefects: [1] } }), /synthetic/);
  assert.throws(() => adoptionFit(rows.slice(1)), /Incomplete/);
  assert.throws(() => adoptionFit([...rows, rows[0]]), /Duplicate/);
  rows[0].requested.verificationMinutes = 30;
  assert.throws(() => adoptionFit(rows), /Unmatched/);
});
