import assert from "node:assert/strict";
import test from "node:test";
import { adoptionTrial, verificationTrial } from "../public/cracktro/studies/convergence-verification.js";
import { adoptionReport } from "../src/studies/spatial-adoption.mjs";

function trial(seed, arm) {
  const endogenous = verificationTrial(seed, arm);
  return { seed, arm, endogenous, adoption: adoptionTrial(seed, arm, endogenous) };
}

const rows = [..."ABCD"].map(arm => trial(223, arm));

test("explicit adoption policies preserve Study H effort and account for actual exposure", () => {
  const { endogenous, adoption: { modes, handoff } } = rows[1];
  const { legacy, remote, coordination, physical } = modes;
  for (const [metric, value] of Object.entries(endogenous.values)) assert.equal(legacy.values[metric], value, metric);
  assert.ok(physical.values.travelHours > 0);
  assert.notEqual(physical.values.travelHours, legacy.values.travelHours);
  assert.deepEqual(handoff[0].values, remote.values);
  assert.ok(legacy.values.reviewTransitHours > 0);
  assert.ok(coordination.values.reviewCoordinationHours > 0);
  assert.equal(remote.values.reviewTransitHours, 0);
  assert.equal(remote.values.reviewCoordinationHours, 0);
  assert.ok(coordination.transitions.byAction.delegate.coordinationSeconds > 0);
  for (const { values, transitions } of [...Object.values(modes), ...Object.values(handoff)]) {
    assert.equal(values.productiveHours, transitions.serviceSeconds / 3600);
    assert.equal(values.reviewResidualHours, 0);
    assert.equal(transitions.unattributedSeconds, 0);
    assert.equal(values.effectiveImplementationHours, (transitions.byAction.code?.serviceSeconds ?? 0) / 3600);
    assert.ok(values.issueLeadHours > 0);
  }
});

test("adoption interactions pair within seed and do not infer from a smoke panel", () => {
  const { status, modes, handoff } = adoptionReport(rows.toReversed());
  assert.equal(status, "insufficient-evidence");
  for (const contrast of ["B-A", "D-C"]) {
    const [b, a] = contrast.split("-");
    const difference = mode => mode.arms[b].cleanMerges - mode.arms[a].cleanMerges;
    assert.equal(modes.remote.effects[contrast].cleanMerges.delta, difference(modes.remote));
    const interaction = modes.remote.interactions[contrast].cleanMerges;
    assert.equal(interaction.delta, difference(modes.remote) - difference(modes.legacy));
    assert.equal(interaction.change, "inconclusive");
    assert.equal(interaction.ci95, null);
  }
  assert.equal(modes.legacy.activities.A.delegate.status, "zero-exposure");
  assert.equal(modes.remote.activities.B.review.status, "zero-cost");
  assert.deepEqual(handoff[15].effects["B-A"], modes.coordination.effects["B-A"]);
  assert.deepEqual(handoff[0].arms.B, modes.remote.arms.B);
  assert.ok(handoff[60].arms.A.coordinationHours > handoff[5].arms.A.coordinationHours);
});

test("adoption reducer rejects switched policies, unmatched cohorts and inconsistent time", () => {
  const copy = structuredClone(rows);
  const cell = copy[0].adoption.modes.remote;
  cell.transitions.byAction.review.serviceSeconds++;
  assert.throws(() => adoptionReport(copy), /transitions/);
  cell.policy.mode = "legacy";
  assert.throws(() => adoptionReport(copy), /receipt/);
  copy[0].adoption.receipt.seed++;
  assert.throws(() => adoptionReport(copy), /assignment/);
  assert.throws(() => adoptionReport(rows.slice(1)), /panel/);
});
