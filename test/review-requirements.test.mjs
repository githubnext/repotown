import assert from "node:assert/strict";
import test from "node:test";
import { currentReviewPath, enroll, goal, validateRoute } from "../src/engine/playbooks/review-path.js";
import { reviewRequirements, reviewerExclusion } from "../src/engine/playbooks/review-requirements.js";

test("review requirements report outstanding human approvals without substituting the repository minimum", () => {
  const p = { required: 1, humanGoal: 2, votes: ["a"] };
  assert.deepEqual(reviewRequirements(p), { required: 2, approvals: 1, outstanding: 1, needed: true, met: false });
  p.votes.push("b", "c");
  assert.deepEqual(reviewRequirements(p), { required: 2, approvals: 3, outstanding: 0, needed: false, met: true });
  p.humanGoal = 0;
  assert.equal(reviewRequirements(p).met, true);
  p.humanGoal = undefined;
  p.votes.length = 0;
  assert.deepEqual(reviewRequirements(p), { required: 1, approvals: 0, outstanding: 1, needed: true, met: false });
  assert.equal(goal({ required: 0, route: "mixed" }), 1);
  assert.equal(goal({ required: 0, route: "bot" }), 0);
});

test("review independence and saved paths are scoped to a head", () => {
  const ctx = { history: true, now: 20 };
  const p = { key: "pull", head: "one", required: 2, managed: true, opened: 10,
    contributors: ["author"], reviewers: [], votes: [] };
  const e = {};
  enroll(ctx, p, e);
  assert.equal(currentReviewPath(p), true);
  validateRoute(ctx, p, e);
  assert.equal(reviewerExclusion(p, "author"), "Contributor cannot review");
  assert.equal(reviewerExclusion(p, "alice"), null);
  p.reviewers.push("alice");
  p.votes.push("alice");
  Object.assign(p, { firstHumanAt: 20 });
  assert.equal(reviewerExclusion(p, "alice"), "Already reviewed this head");
  validateRoute(ctx, p, e);
  p.reviewers.push("alice");
  assert.throws(() => validateRoute(ctx, p, e), /Invalid saved review route/);
  p.reviewers.pop();
  p.head = "two";
  assert.equal(currentReviewPath(p), false);
  assert.throws(() => validateRoute(ctx, p, e), /Invalid saved review route/);
  // Push paths clear the old votes and reviewers and set the new contributors.
  p.votes = [];
  p.reviewers = [];
  p.contributors = ["author", "bob"];
  enroll(ctx, p, e);
  assert.equal(currentReviewPath(p), true);
  assert.equal(reviewRequirements(p).outstanding, 2);
  assert.equal(reviewerExclusion(p, "alice"), null);
  assert.equal(reviewerExclusion(p, "bob"), "Contributor cannot review");
  validateRoute(ctx, p, e);
  p.reviewers.push("bob");
  Object.assign(p, { firstHumanAt: 20 });
  assert.throws(() => validateRoute(ctx, p, e), /Invalid saved review route/);
});
