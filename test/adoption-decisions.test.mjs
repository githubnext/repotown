import assert from "node:assert/strict";
import test from "node:test";
import { adoptionObservation } from "../public/cracktro/studies/adoption-trial.js";
import { resolveTreatment } from "../src/engine/adoption-treatment.js";
import { fixedReviewTrial } from "../src/engine/convergence-review.js";
import { calibrationPanels, development } from "../src/studies/adoption-calibration.mjs";
import { adoptionDecisions } from "../src/studies/adoption-decisions.mjs";

const low = { agentHazard: .5, minutes: 15, weight: 3 };
const high = { agentHazard: 2, minutes: 30, weight: 1 };
const population = [low, high];

function fixture(seeds, gain = undefined) {
  const rows = [], capacity = [];
  for (const p of population) for (const seed of seeds) {
    for (let i = 0; i <= 8; i++) {
      const extraSession = i === 8, mask = extraSession ? 1 : i;
      const requested = { mask, verificationMinutes: p.minutes, agentHazard: p.agentHazard, extraSession,
        testingMode: "natural", laborAccounting: true, verificationDemand: true, defectLineage: true };
      const resolved = resolveTreatment(requested);
      const second = extraSession && p === high;
      const effect = gain ? gain(p, seed) : p === low ? 2 : -1;
      const cleanMerges = 4 + (mask & 1 ? effect : 0) + Number(mask >= 4) + (second ? 2 : 0);
      const defectiveMerges = p === high && (mask & 1) ? 2 : 0;
      (extraSession ? capacity : rows).push({ seed, requested, resolved, arm: resolved.arm,
        effective: { ...resolved, verificationMinutes: p.minutes },
        inputs: { seed, verificationMinutes: p.minutes, demand: [seed] }, demand: [seed],
        population: Object.fromEntries(["ada", "bea", "cam", "dev"].map(a => [a, { sessionLimit: extraSession ? 2 : 1 }])),
        tasks: { peakDelegatedSessions: second ? 2 : 1 },
        values: { cleanMerges, defectiveMerges, merges: cleanMerges + defectiveMerges, unfinishedDemand: 2,
          extraPeerInspectionHours: mask >= 4 ? 1 : 0, concurrentAuthorTasks: 2, delegations: 2 } });
    }
  }
  return { rows, capacity };
}

test("weighted policy signs, regret and prior tilts retain assigned but unused capacity", () => {
  const { rows, capacity } = fixture([3]);
  const report = adoptionDecisions(rows, population, undefined, capacity);
  const { fitted, verificationVsAgentCapacity, uncertainty, priorSensitivity } = report;
  assert.deepEqual(fitted.effects.adoption, { delta: 1.25, probabilityImproves: .75, probabilityWorsens: .25,
    probabilityTied: 0, probabilityAboveMargin: .75, reversalFrequency: .375 });
  assert.equal(fitted.effects.reviewers.probabilityImproves, 1);
  assert.equal(fitted.effects.reviewers.probabilityAboveMargin, 0);
  assert.equal(fitted.effects.verificationVsAgentCapacity.probabilityImproves, .75);
  assert.equal(verificationVsAgentCapacity.noSecondSession, 1);
  assert.equal(verificationVsAgentCapacity.realizedEffect, "unsupported");
  assert.equal(fitted.expectedRegret.F, .25);
  assert.equal(fitted.expectedRegret["B+session"], .75);
  assert.equal(priorSensitivity.uniformAccepted.effects.adoption.probabilityImproves, .5);
  assert.equal(priorSensitivity.higherHazard.effects.adoption.probabilityImproves, 3 / 7);
  assert.equal(priorSensitivity.longerQuote.effects.adoption.probabilityImproves, .6);
  assert.equal(uncertainty.simulation.ci95, null);
  assert.equal(uncertainty.measurement.allMerges.effects.adoption.probabilityImproves, 1);
  assert.equal(uncertainty.structural.commonScope, null);
  assert.deepEqual(adoptionDecisions(rows.toReversed(), [high, { ...low, weight: 1 }, { ...low, weight: 2 }],
    undefined, capacity.toReversed()), report);
});

test("signs follow seed means; every bootstrap draw keeps opposite parameter responses paired", () => {
  const { rows } = fixture([1, 2, 3, 4], (p, seed) => (p === low ? 1 : -1) * (seed % 2 ? 1 : -1));
  const result = adoptionDecisions(rows, [{ ...low, weight: 1 }, high]);
  assert.equal(result.fitted.effects.adoption.probabilityTied, 1);
  assert.equal(result.fitted.effects.adoption.reversalFrequency, 0);
  assert.deepEqual(result.uncertainty.simulation.ci95.effects.adoption.delta, [0, 0]);
  assert.deepEqual(result.uncertainty.simulation.ci95.effects.adoption.probabilityImproves, [0, .5]);
  assert.equal(result.verificationVsAgentCapacity.probabilityImproves, null);
  assert.equal(result.fitted.expectedRegret.F, 0);
});

test("the main effects balance all four contrasts rather than extrapolating from baseline", () => {
  const { rows } = fixture([3], () => 0);
  const values = rows.find(r => r.arm === "H").values;
  values.merges = values.cleanMerges = 0;
  const { effects } = adoptionDecisions(rows, [low]).fitted;
  assert.equal(effects["B-A"].delta, 0);
  assert.equal(effects["H-G"].delta, -5);
  assert.equal(effects.adoption.delta, -1.25);
  assert.equal(effects["F-B"].delta, 1);
  assert.equal(effects["H-D"].delta, -4);
  assert.equal(effects.reviewers.delta, -.25);
});

test("incomplete, contaminated or unmatched decisions cannot silently change the population", () => {
  const { rows, capacity } = fixture([3]);
  assert.throws(() => adoptionDecisions(fixture(development).rows, population), /Development/);
  assert.throws(() => adoptionDecisions(rows.slice(0, 8), population), /Missing accepted/);
  assert.throws(() => adoptionDecisions(rows.slice(1), population), /Missing adoption/);
  assert.throws(() => adoptionDecisions([...rows, rows[0]], population), /Duplicate adoption/);
  assert.throws(() => adoptionDecisions(rows, [{ ...low, weight: 0 }]), /population mass/);
  assert.throws(() => adoptionDecisions(rows, [{ ...low, weight: -1 }]), /population weight/);
  assert.throws(() => adoptionDecisions(rows, population, undefined, capacity.slice(1)), /Incomplete extra/);
  capacity[0].tasks.peakDelegatedSessions = null;
  assert.throws(() => adoptionDecisions(rows, population, undefined, capacity), /Unmatched extra/);
  rows[0].inputs.demand = [4];
  assert.throws(() => adoptionDecisions(rows, population), /Unmatched adoption decision inputs/);
});

test("native receipts and separate convergence trials transfer only comparable review service", () => {
  const seed = 223, { specs } = calibrationPanels();
  const rows = Object.values(specs["grid-50-15"].arms).map(config => adoptionObservation(seed, config));
  const capacity = adoptionObservation(seed, specs["capacity-50-15"].arms.B);
  const trials = [..."ABCD"].map((arm, mask) => ({ seed, arm, config: { mask },
    state: { evidence: JSON.stringify({ seed, arm, fixed: fixedReviewTrial(seed, arm) }) } }));
  const result = adoptionDecisions(rows, [low], trials, [capacity]);
  const { commonScope, cleanDeliveryTransfer } = result.uncertainty.structural;
  assert.equal(cleanDeliveryTransfer, "unsupported");
  assert.equal(commonScope.admissions.endpoints.waitingHours.transfer.portfolio.errors, null);
  assert.ok(Number.isFinite(commonScope.size.endpoints.completed.transfer.twin.errors.effects.interaction.delta));
  assert.equal(result.fitted.effects.verificationVsAgentCapacity.delta, rows[5].values.cleanMerges - capacity.values.cleanMerges);
});
