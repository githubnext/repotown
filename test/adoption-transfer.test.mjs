import assert from "node:assert/strict";
import test from "node:test";
import { fixedReviewTrial } from "../src/engine/convergence-review.js";
import { transferStudy } from "../src/studies/adoption-transfer.mjs";

const seed = 950101;
let fixture;
function block() {
  return fixture ??= [..."ABCD"].map((arm, mask) => ({ seed, arm, config: { mask },
    state: { evidence: JSON.stringify({ seed, arm, fixed: fixedReviewTrial(seed, arm) }) } }));
}

test("transfer rejects empty or repeated blocks rather than manufacturing replication", () => {
  for (const seeds of [[], [7, 7], [1, -1], [2 ** 32]]) assert.throws(() => transferStudy(seeds, []), /distinct uint32/);
  assert.throws(() => transferStudy([seed], []), /complete convergence block/);
  const rows = block();
  assert.throws(() => transferStudy([seed], [rows[1], ...rows.slice(1)]), /Missing convergence cell/);
  assert.throws(() => transferStudy([seed + 1], rows), /Missing convergence cell/);
});

test("transfer refuses relabeled, corrupted and unsupported evidence", () => {
  const rows = block();
  function changed(edit) {
    const evidence = JSON.parse(rows[1].state.evidence);
    edit(evidence);
    return transferStudy([seed], [rows[0], { ...rows[1], state: { evidence: JSON.stringify(evidence) } }, ...rows.slice(2)]);
  }
  assert.throws(() => changed(e => e.arm = "A"), /Unmatched convergence treatment/);
  assert.throws(() => changed(e => e.fixed.digest = "other"), /Unmatched convergence treatment/);
  assert.throws(() => changed(e => e.fixed.rows[0].verificationHours++), /Unmatched review input/);
  assert.throws(() => changed(e => e.fixed.models.twin.values.completed++), /Unmatched review opportunities/);
  assert.throws(() => changed(e => e.fixed.mechanisms.small = null), /Unsupported native/);
});

test("conditional transfer preserves intervention opportunities, including missing clocks and omitted mechanisms", () => {
  const { admissions, size, omitted } = transferStudy([seed], block().toReversed());
  const [, lowStaff, , highStaff] = admissions.observations;
  const [mixed, small, staffed, both] = size.observations;
  assert.deepEqual(mixed, { ...lowStaff, arm: "A" });
  assert.deepEqual(staffed, { ...highStaff, arm: "C" });
  assert.equal(mixed.workload, staffed.workload);
  assert.equal(small.workload, both.workload);
  assert.equal(small.admissions, mixed.admissions);
  assert.ok(small.offeredHours < mixed.offeredHours);
  assert.equal(small.scheduledHours, mixed.scheduledHours);
  assert.equal(both.scheduledHours, 2 * small.scheduledHours);
  for (const row of size.observations) {
    for (const model of ["native", "twin", "portfolio"]) {
      const v = row.outcomes[model];
      assert.equal(v.deliveredHours + v.unfinishedHours, row.offeredHours);
      assert.ok(v.completed <= v.started && v.started <= row.admissions);
    }
  }
  const { waitingHours, completed } = size.endpoints;
  assert.equal(waitingHours.estimates.portfolio, null);
  assert.equal(waitingHours.transfer.portfolio.errors, null);
  assert.equal(waitingHours.transfer.portfolio.policies.unsupported.length, 6);
  const interaction = model => both.outcomes[model].completed - staffed.outcomes[model].completed
    - (small.outcomes[model].completed - mixed.outcomes[model].completed);
  assert.equal(completed.transfer.twin.errors.effects.interaction.delta, interaction("twin") - interaction("native"));
  assert.equal(completed.transfer.twin.policies.inconclusive.length, 6);
  assert.ok(omitted.observations.some(r => r.remoteAssignments > 0 && r.travelHours > 0 && r.remote !== r.legacy));
  assert.ok(omitted.observations.every(r => r.preparationBypasses > 0));
});
