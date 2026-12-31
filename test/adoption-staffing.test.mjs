import assert from "node:assert/strict";
import test from "node:test";
import town from "../public/engine/modules/index.js";
import { advanceTrust, aiTrustTown, authors } from "../public/cracktro/studies/ai-trust-town.js";
import { prepareStaffing } from "../public/cracktro/studies/adoption-staffing.js";

function run(staffing, reviewers = 4, adopters = 4) {
  const seed = 223;
  const treatment = { policy: adopters ? "open" : "guarded", reviewers, staffing, adopters,
    developerModel: true, minutes: 15, interactionStrategy: adopters ? "delegator" : "manual" };
  const scenario = aiTrustTown(seed, treatment);
  const observe = prepareStaffing(scenario, treatment);
  const { data, game, playbooks } = scenario;
  const world = town.createWorld(data, game, { scientific: true });
  for (const { manifest, developers } of playbooks)
    world.playbooks.enable(town.playbooks.find(b => b.id === manifest), developers);
  for (let day = 0; day < 4; day++) advanceTrust(town, world, seed, treatment, day);
  assert.deepEqual(world.errors, []);
  return { world, ...observe(world) };
}

test("added reviewers inspect code without testing or repair; shared roles receive both", () => {
  const dedicated = run("review-only"), existing = run("existing"), shared = run("shared");
  assert.deepEqual(dedicated.reviewerIds, existing.reviewerIds);
  assert.deepEqual(dedicated.repairerIds, existing.repairerIds);
  assert.deepEqual(dedicated.scheduledHoursByActor, shared.scheduledHoursByActor);
  assert.ok(dedicated.values.extraPeerReviewEvents > 0 && dedicated.values.extraPeerInspectionHours > 0);
  assert.equal(dedicated.values.extraPeerTestingDecisions, 0);
  assert.equal(dedicated.values.extraPeerTestingSessions, 0);
  assert.equal(dedicated.values.extraPeerRepairHours, 0);
  assert.ok(existing.values.extraPeerTestingSessions > 0 && existing.values.extraPeerTestingDecisions > 0);
  assert.equal(existing.values.extraPeerRepairHours, 0);
  assert.ok(shared.values.extraPeerTestingDecisions > 0 && shared.values.extraPeerRepairHours > 0);
});

test("reallocation transfers actual scheduled hours from authors without changing total labor", () => {
  const baseline = run("reallocation", 2), moved = run("reallocation");
  const hours = row => row.world.playbooks.snapshot().humanAccounting.scheduledSeconds / 3600;
  assert.equal(hours(moved), hours(baseline));
  const released = authors.reduce((n, id) => n + baseline.scheduledHoursByActor[id] - moved.scheduledHoursByActor[id], 0);
  assert.ok(released > 0);
  assert.equal(moved.reviewOnlyIds.reduce((n, id) => n + moved.scheduledHoursByActor[id], 0), released);
  assert.deepEqual(moved.testingIds, baseline.testingIds);
});

test("cross-trained authors review other people's work, never their own code or delegation", () => {
  for (const adopters of [0, 4]) {
    const { world, values } = run("cross-trained", 2, adopters);
    assert.ok(values.authorReviewEvents > 0);
    const { reviewLedger, testing } = world.playbooks.save();
    const reviews = reviewLedger.events.filter(e => authors.includes(e.reviewer));
    assert.ok(reviews.some(e => world.model.byId.get(e.pull).work[adopters ? "sponsor" : "authorId"]));
    for (const { pull, reviewer, revision } of reviews) {
      const { sponsor, authorId } = world.model.byId.get(pull).work;
      assert.notEqual(reviewer, sponsor);
      assert.notEqual(reviewer, authorId);
      assert.ok(!testing.repairs.some(r => r.targetId === pull && r.resultingRevision === revision && r.actorId === reviewer));
    }
  }
});
