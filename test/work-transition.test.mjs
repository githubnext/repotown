import assert from "node:assert/strict";
import test from "node:test";
import { HALL } from "../src/engine/catalog.js";
import { settings } from "../src/engine/playbooks/settings.js";
import {
  quoteTransitionMinutes, requiresRoute, transitionPolicy, workIdentity, workTransition,
} from "../src/engine/playbooks/work-transition.js";

const job = Object.freeze({ action: "review", target: "pull", owner: "ada" });
const policy = (mode, extra) => ({ version: 1, mode, ...extra });
function fixture(workTransition) {
  const config = settings({
    ...(workTransition && { workTransition }),
    developers: { ada: { team: "red" }, eli: { team: "blue" } },
  });
  const model = { name: "app", repositoryId: "home", byId: new Map([
    ["issue", { repo: "tools" }], ["local", {}], ["pull", {}],
  ]) };
  const items = new Map([
    ["issue", { author: "ada" }], ["pull", { repo: "app", sponsor: "eli" }],
  ]);
  return { config, model, items, previousWork: new Map() };
}

test("the optional policy rejects unknown, duplicate and incompatible charges and actions", () => {
  assert.equal(Object.hasOwn(settings(), "workTransition"), false);
  for (const workTransition of [
    null, { mode: "legacy" }, { version: 1 }, { version: 2, mode: "remote" }, policy("walk"),
    policy("remote", { minutes: {} }), policy("coordination"), policy("hybrid"),
    policy("coordination", { minutes: {}, physicalActions: [] }),
    policy("hybrid", { minutes: {}, physicalActions: ["code", "code"] }),
    policy("hybrid", { minutes: {}, physicalActions: ["walk"] }),
    ...[{ waiting: -1 }, { handoff: 1.5 }, { crossTeam: 1441 }, { crossRepository: NaN },
      { cognitive: 4 }, { setup: 10 }, { repairTransfer: 15 }].map(minutes => policy("coordination", { minutes })),
  ]) assert.throws(() => settings({ workTransition }), /workTransition/);
});

test("physical and instant modes require a route, but only charged travel advances the clock", () => {
  for (const mode of [undefined, "legacy", "physical", "instant", "remote"]) {
    const ctx = fixture(mode && policy(mode));
    const routed = mode !== "remote";
    assert.equal(requiresRoute(ctx, job), routed);
    const failed = workTransition(ctx, job, null, "assignment", false);
    assert.equal(failed.eligible, !routed);
    assert.equal(failed.reason, routed ? "route unavailable" : null);
    assert.equal(failed.scientificSeconds, 0);
    const charged = routed && mode !== "instant";
    for (const cause of ["assignment", "response", "return"]) {
      const d = workTransition(ctx, job, null, cause, 48);
      assert.equal(d.physicalSeconds, charged ? 48 : 0);
      assert.equal(d.scientificSeconds, d.physicalSeconds);
      assert.equal(workTransition(ctx, job, null, cause, 0).eligible, true);
    }
    assert.equal(quoteTransitionMinutes(ctx, job, "assignment"), charged ? 60 : 0);
    for (const cause of ["brief", "verify"]) {
      assert.equal(workTransition(ctx, job, null, cause, false).eligible, true);
      assert.equal(quoteTransitionMinutes(ctx, job, cause), 0);
    }
  }
});

test("work identity uses the repository and author or sponsor, not the walk destination", () => {
  const ctx = fixture(policy("hybrid", { physicalActions: ["place", "dinner"], minutes: { handoff: 3 } }));
  const place = { ...job, action: "place", target: "issue" };
  assert.deepEqual(workIdentity(ctx, place), { repository: "tools", team: "red", action: "place", target: "issue" });
  assert.equal(workIdentity(ctx, job).repository, workIdentity(ctx, { ...job, target: "local" }).repository);
  assert.equal(workIdentity(ctx, job).team, "blue");
  const trip = workTransition(ctx, place, null, "assignment", 12);
  assert.equal(trip.destination, HALL);
  assert.equal(trip.scientificSeconds, 12 + 3 * 60);
  assert.equal(workTransition(ctx, place, null, "assignment", false).scientificSeconds, 0);
  assert.equal(transitionPolicy(ctx, place).mode, "physical");
  assert.equal(requiresRoute(ctx, { action: "dinner" }), true);
  assert.equal(transitionPolicy(ctx, job).mode, "coordination");
  assert.equal(quoteTransitionMinutes(ctx, place, "assignment"), 63);
  assert.equal(quoteTransitionMinutes(ctx, job, "assignment"), 3);
});

test("coordination is additive, independent of geography, and never reapplied on return", () => {
  const minutes = { handoff: 1, crossRepository: 2, crossTeam: 3, crossFunctional: 4, waiting: 5 };
  const ctx = fixture(policy("coordination", { minutes }));
  const previous = workIdentity(ctx, { ...job, action: "code", target: "issue" });
  ctx.previousWork.set(job.owner, previous);
  const before = structuredClone(ctx);
  const decision = workTransition(ctx, job, previous, "assignment", false);
  assert.deepEqual(decision.charges, { handoff: 60, crossRepository: 120, crossTeam: 180, crossFunctional: 240 });
  assert.equal(decision.coordinationSeconds, 600);
  assert.equal(decision.waitingSeconds, 300);
  assert.equal(decision.scientificSeconds, 900);
  assert.equal(decision.physicalSeconds, 0);
  assert.equal(decision.crossRepository, true);
  assert.equal(quoteTransitionMinutes(ctx, job, "assignment"), 15);
  assert.deepEqual(workTransition(ctx, job, previous, "assignment", 3600), decision);
  assert.equal(workTransition(ctx, job, previous, "return", 3600).scientificSeconds, 0);
  assert.deepEqual(ctx, before);
  const agent = { ...job, action: "delegate" };
  for (const cause of ["brief", "response", "verify"]) {
    for (const prior of [null, workIdentity(ctx, agent)]) {
      const d = workTransition(ctx, agent, prior, cause, 0);
      assert.equal(d.coordinationSeconds, 60);
      assert.equal(d.waitingSeconds, 300);
    }
  }
  const wait = fixture(policy("coordination", { minutes: { waiting: 7 } }));
  assert.equal(workTransition(wait, job, null, "assignment", 3600).coordinationSeconds, 0);
  const child = fixture(policy("coordination", { minutes: { handoff: 10 } }));
  child.objective = { children: [{ id: agent.target }] };
  assert.equal(quoteTransitionMinutes(child, agent, "brief"), 0);
  assert.equal(workTransition(child, { ...agent, objectiveId: "plan" }, null, "brief", 0).coordinationSeconds, 0);
});

test("explicit prices respect existing preparation, focus, repair transfer and agent service boundaries", () => {
  const minutes = { contextAcquisition: 1, reviewPreparation: 2, escalation: 3, interruptionReturn: 4,
    authorization: 5, agentSync: 6, waiting: 7 };
  const ctx = fixture(policy("coordination", { minutes }));
  const decide = (action, cause = "assignment", extra, previous) =>
    workTransition(ctx, { ...job, action, ...extra }, previous, cause, 0);
  const repair = { escalate: true };
  assert.deepEqual(decide("review").charges, {});
  assert.deepEqual(decide("code").charges, {});
  assert.deepEqual(decide("repair", "assignment", repair).charges, {});
  assert.deepEqual(decide("investigate").charges, { contextAcquisition: 60 });
  assert.deepEqual(decide("ready").charges, { contextAcquisition: 60, authorization: 300 });
  const previous = workIdentity(ctx, { ...job, action: "code", target: "issue" });
  assert.deepEqual(decide("code", "assignment", {}, previous).charges, { authorization: 300 });
  for (const cause of ["brief", "response", "verify"])
    assert.deepEqual(decide("delegate", cause).charges, { agentSync: 360 });
  const resumed = decide("review", "return");
  assert.deepEqual(resumed.charges, { interruptionReturn: 240 });
  assert.equal(resumed.waitingSeconds, 0);
  ctx.config = settings({ workTransition: ctx.config.workTransition, setupMinutes: 0, repair: { transferMinutes: 0 } });
  assert.deepEqual(decide("review").charges, { reviewPreparation: 120 });
  assert.deepEqual(decide("repair", "assignment", repair).charges, { escalation: 180 });
  assert.deepEqual(decide("repair").charges, {});
  ctx.reviewStudy = { noPreparation: true };
  assert.deepEqual(decide("review").charges, {});
});

test("review-study overrides affect neither quotes nor unrelated work and only annotate exposure", () => {
  for (const configured of [undefined, policy("coordination", { minutes: { handoff: 3, waiting: 4 } })]) {
    const ctx = fixture(configured);
    const coding = { ...job, action: "code" };
    const baseline = workTransition(ctx, coding, null, "assignment", 60);
    for (const transit of ["zero", "remote", "coordination"]) {
      ctx.reviewStudy = { transit, exposure: () => assert.fail("pure decisions cannot publish exposure") };
      const d = workTransition(ctx, job, null, "assignment", 60);
      assert.equal(d.mode, transit === "zero" ? "instant" : transit);
      assert.equal(d.exposure, "transit");
      assert.equal(d.scientificSeconds, transit === "coordination" ? 900 : 0);
      assert.equal(workTransition(ctx, job, null, "return", 60).scientificSeconds, 0);
      assert.deepEqual(workTransition(ctx, coding, null, "assignment", 60), baseline);
      assert.equal(quoteTransitionMinutes(ctx, job, "assignment"), configured ? 7 : 60);
      if (transit === "zero") for (const route of [0, false])
        assert.equal(workTransition(ctx, job, null, "assignment", route).exposure, null);
    }
  }
});
