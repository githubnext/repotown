import assert from "node:assert/strict";
import test from "node:test";
import { adoptionObservation } from "../public/cracktro/studies/adoption-trial.js";
import { calibrationPanels } from "../src/studies/adoption-calibration.mjs";
import { staffing, staffingPair } from "../src/studies/structural-staffing.mjs";

const { specs } = calibrationPanels();
const observed = (arm, name = "native") => adoptionObservation(830001, specs[name].arms[arm]);
const b = observed("B"), f = observed("F");
const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-8, `${x} versus ${y}`);

test("finite staffing contrasts separate indivisibility, price variation, setup and changes in ready work", () => {
  const result = staffingPair(b, f);
  assert.notEqual(result.indivisible.verdictRevisions, result.fluid.verdictRevisions);
  assert.notEqual(result.indivisible.firstAssignmentWaitHours, result.heterogeneous.firstAssignmentWaitHours);
  assert.deepEqual(result.realizedPrices, result.qualified);
  assert.notEqual(result.qualified.verdictRevisions, result.withPreparation.verdictRevisions);
  for (const key of Object.keys(result.residual)) {
    close(result.delta[key], result.withPreparation[key] + result.changedIntake[key] + result.residual[key]);
  }
  assert.ok(result.base.unknownReadyQuotes > 0);
  assert.equal(result.base.unassignedEffortHours, null);
  const partial = f.attempts.filter(a => a.partial);
  assert.ok(partial.some(a => a.inspectionSeconds === a.demandSeconds && a.verdictAt === null));
  close(result.staffed.partialInspectionHours, partial.reduce((s, a) => s + a.inspectionSeconds, 0) / 3600);
  close(result.inspectionResidual.indivisible - result.excludingPartialResidual.indivisible,
    result.delta.partialInspectionHours - result.indivisible.partialInspectionHours);
  assert.equal(result.staffed.verdictRevisions, f.values.verdicts);
  assert.notEqual(result.delta.reviewWaitingHours, result.delta.firstAssignmentWaitHours);
});

test("restricting reviewer domains changes the matched lane comparison", () => {
  const r = staffingPair(observed("B", "specialist"), observed("F", "specialist"));
  assert.ok(r.base.missingQualificationHours > 0);
  assert.notEqual(r.realizedPrices.verdictRevisions, r.qualified.verdictRevisions);
});

test("reject missing panels, duplicates, unpaired workloads and inconsistent receipt prices", () => {
  assert.throws(() => staffing({ native: [b, f] }), /Incomplete/);
  assert.throws(() => staffing({ native: Array(32).fill(b) }), /duplicate/);
  assert.throws(() => staffingPair(b, { ...f, inputs: { ...f.inputs, seed: 830002 } }), /Unmatched/);
  const corrupt = structuredClone(b);
  corrupt.verificationDemand.requests.find(r => r.attempts.length).attempts[0].demandSeconds++;
  assert.throws(() => staffingPair(corrupt, f), /review-ready/);
});
