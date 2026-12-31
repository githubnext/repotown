import assert from "node:assert/strict";
import test from "node:test";
import { createHumanAccounting, humanAccountingSnapshot, reconcileHumanAccounting, recordCancelledHumanWork,
  recordHumanWorkIntervals, recordPresentation, recordTransition, restoreHumanAccounting } from "../src/engine/playbooks/human-accounting.js";
import { accountReviewLedgerInterval, createReviewLedger, recordReviewRequest, reviewLedgerSnapshot } from "../src/engine/playbooks/review-ledger.js";
import { reviewerOccupation } from "../src/engine/playbooks/reviewer-occupation.js";
import { HOUR, settings } from "../src/engine/playbooks/settings.js";

const job = { action: "review", target: "p", owner: "ada", task: "review-p", phase: "working", left: 0 };
const identity = { actorId: "ada", repositoryId: "org/repo", pull: "p", head: "r2", requestKey: "request" };
const ledger = (serviceOccupationSeconds, activeInspectionSeconds) => ({
  requests: [{ key: "request", pull: "p", head: "r2", repo: "org/repo", serviceOccupationSeconds, activeInspectionSeconds }],
});

function fixture() {
  return {
    config: settings({ calendar: { shifts: [{ day: 0, start: 540, end: 600 }] } }),
    now: 9 * HOUR, model: { name: "org/repo" }, items: new Map([["p", { revision: 2 }]]),
    held: new Set(["ada", "bea", "author"]), waiting: new Set(["bea"]),
    minds: new Map([["ada", { state: "inFlow", task: job.task, level: 1, incident: null }]]),
    humanAccounting: createHumanAccounting(9 * HOUR), reviewStudy: reviewerOccupation(["ada", "bea"], { ada: "North", bea: "South" }),
  };
}

test("allocated transitions survive interruption and save/restore without charging waiting or presentation as review", () => {
  const ctx = fixture();
  ctx.config = { ...ctx.config, workTransition: { version: 1, mode: "coordination" } };
  const pull = { id: "p", revision: 2, required: 1 };
  ctx.items.set("p", pull);
  ctx.model.byId = new Map([["p", { id: "p", kind: "pull", state: "open" }]]);
  ctx.reviewLedger = createReviewLedger();
  const current = { ...job, waitingLeft: 60, coordinationLeft: 120, parked: false };
  ctx.jobs = new Map([["p", current]]);
  recordReviewRequest(ctx.reviewLedger, ctx, pull);
  const host = { capacity: () => .5 };
  const step = active => {
    recordHumanWorkIntervals(ctx, active, [], 60, host);
    accountReviewLedgerInterval(ctx, active, 60, host);
    ctx.now += 60;
  };
  recordTransition(ctx, current, { eligible: true, crossRepository: true, waitingSeconds: 60, coordinationSeconds: 120 });
  recordPresentation(ctx, 120);
  step([current]);
  delete current.waitingLeft;
  step([current]);
  current.coordinationLeft -= 60;
  current.parked = true;
  step([]);
  ctx.humanAccounting = restoreHumanAccounting(JSON.parse(JSON.stringify(ctx.humanAccounting)), ctx.now);
  step([]);
  delete current.parked;
  step([current]);
  delete current.coordinationLeft;
  step([current]);
  const human = humanAccountingSnapshot(ctx.humanAccounting);
  const review = reviewLedgerSnapshot(ctx.reviewLedger, ctx.now);
  const { organization, teams } = ctx.reviewStudy.finish(human, review);
  assert.equal(organization.coordinationSeconds, 60);
  assert.equal(teams.North.coordinationSeconds, 60);
  assert.equal(organization.overheadSeconds, 60);
  assert.equal(organization.preparationSeconds, 0);
  assert.equal(organization.inspectionSeconds, 30);
  assert.equal(organization.serviceInspectionSeconds, 60);
  assert.equal(organization.serviceSeconds, 180);
  assert.equal(organization.residualSeconds, 0);
  assert.equal(review.requests[0].waitingSeconds, 180);
  assert.equal(human.transitions.byAction.review.waitingSeconds, 30);
  assert.equal(human.transitions.coordinationSeconds, 60);
  assert.equal(human.transitions.byAction.review.serviceSeconds, 30);
  assert.equal(human.transitions.serviceSeconds, human.productiveSeconds);
  assert.equal(human.transitions.occupiedSeconds, human.occupiedSeconds);
  assert.equal(human.transitions.unattributedSeconds, 0);
  assert.equal(human.transitions.presentationSeconds, 120);
  assert.equal(human.transitions.count, 1);
  assert.equal(human.transitions.interrupted, 1);
  assert.equal(human.transitions.crossRepository, 1);
  assert.equal(reconcileHumanAccounting(human).accountingResidualSeconds, 0);
});

test("explicit legacy counts only elapsed travel on cancellation; omitted policy keeps historical ledgers", () => {
  for (const explicit of [false, true]) {
    const ctx = fixture();
    if (explicit) ctx.config = { ...ctx.config, workTransition: { version: 1, mode: "legacy" } };
    const current = { ...job, returning: 3600 };
    recordTransition(ctx, current, { eligible: true, physicalSeconds: 3600 });
    recordHumanWorkIntervals(ctx, [current], [], 30);
    recordCancelledHumanWork(ctx.humanAccounting, current);
    const human = humanAccountingSnapshot(ctx.humanAccounting);
    assert.equal(human.byActivity.travel, 30);
    assert.equal(human.productiveSeconds, 0);
    if (explicit) {
      assert.equal(human.transitions.physicalSeconds, 30);
      assert.equal(human.transitions.serviceSeconds, 0);
      assert.equal(human.transitions.interrupted, 1);
    } else {
      assert.equal("transitions" in human, false);
      assert.equal("coordination" in human.byActivity, false);
    }
  }
});

test("zero-route actions distinguish productive incident and organization work from local test exposure", () => {
  const ctx = fixture();
  ctx.config = { ...ctx.config, workTransition: { version: 1, mode: "remote" } };
  const local = { ...job, action: "code", phase: "test", left: 60 };
  ctx.minds.set("bea", { state: "interrupted", task: null, level: 0, incident: "production" });
  recordHumanWorkIntervals(ctx, [local], [{ owner: "author", action: "mentor" }], 60,
    { capacity: id => id === "bea" ? 0 : 1 });
  const { byAction, physicalSeconds, serviceSeconds, count } = humanAccountingSnapshot(ctx.humanAccounting).transitions;
  assert.equal(byAction.mentor.serviceSeconds, 60);
  assert.equal(byAction.incident.serviceSeconds, 60);
  assert.equal(byAction.testing.occupiedSeconds, 60);
  assert.equal(byAction.testing.serviceSeconds, 0);
  assert.equal(serviceSeconds, 120);
  assert.equal(physicalSeconds, 0);
  assert.equal(count, 0);
});

test("review runs reconcile occupied phases without counting security, cognitive limits or non-review work twice", () => {
  const ctx = fixture(), { service, finish } = ctx.reviewStudy;
  const advance = (change, inspecting = false) => {
    recordHumanWorkIntervals(ctx, [{ ...job, ...change }], [], 60);
    service({ ...identity, start: ctx.now, end: ctx.now + 60, inspecting });
    ctx.now += 60;
  };
  advance({ phase: "preparing", left: 60 });
  advance({ coordinationLeft: 60 });
  advance({ phase: "traveling", left: 60 });
  const mind = ctx.minds.get("ada");
  mind.state = "concentrating";
  advance({});
  mind.state = "recovering";
  advance({});
  mind.state = "inFlow";
  advance({}, true);
  advance({}, true);
  advance({ phase: "validating", left: 60 });
  Object.assign(mind, { until: ctx.now + 60, securityWork: "p" });
  recordHumanWorkIntervals(ctx, [], [], 60);
  ctx.now += 60;
  recordHumanWorkIntervals(ctx, [], [], 60);
  const human = humanAccountingSnapshot(ctx.humanAccounting), review = ledger(480, 120);
  const before = structuredClone({ human, review });
  const report = finish(human, review);
  assert.deepEqual({ human, review }, before);
  assert.deepEqual(finish(human, review), report);
  const { actors, teams, organization: team, intervals } = report;
  assert.deepEqual(teams.North, actors.ada);
  assert.deepEqual(teams.South, actors.bea);
  assert.deepEqual(Object.keys(actors), ["ada", "bea"]);
  assert.equal(team.scheduledSeconds, 1200);
  assert.equal(team.blockedSeconds, 600);
  assert.equal(team.idleSeconds, 60);
  assert.equal(team.otherSeconds, 60);
  assert.equal(team.securitySeconds, 60);
  assert.equal(team.reviewSeconds, 480);
  assert.equal(team.inspectionSeconds, 120);
  assert.equal(team.travelSeconds, 60);
  assert.equal(team.contextSeconds, 60);
  assert.equal(team.cognitiveSeconds, 120);
  assert.equal(team.preparationSeconds, 120);
  assert.equal(team.overheadSeconds, 120);
  assert.equal(team.disagreementSeconds, 0);
  assert.equal(team.residualSeconds, 0);
  assert.equal(intervals.length, 7);
  const inspection = intervals.find(row => row.inspecting);
  assert.equal(inspection.end - inspection.start, 120);
  assert.equal(inspection.elapsedSeconds, 120);
  for (const [key, value] of Object.entries(identity)) assert.equal(inspection[key], value);
  assert.throws(() => finish(human, ledger(480, 60)), /active inspection/);
  assert.throws(() => finish(human, { requests: [] }), /archived service/);
  assert.deepEqual(finish(human, { requests: [], archived: review.requests[0] }), report);
  human.actors.ada.occupiedSeconds++;
  assert.throws(() => finish(human, review), /occupiedSeconds/);
});

test("fractional capacity and off-shift overlap are not charged as human inspection", () => {
  const ctx = fixture();
  ctx.now = 10 * HOUR - 60;
  const { service, finish } = ctx.reviewStudy;
  const host = { capacity: () => .5 };
  recordHumanWorkIntervals(ctx, [job], [], 120, host);
  service({ ...identity, start: ctx.now, end: ctx.now + 120, inspecting: true });
  ctx.now += 120;
  assert.deepEqual(recordHumanWorkIntervals(ctx, [], [], 60, host), []);
  const { actors: { ada }, intervals } = finish(humanAccountingSnapshot(ctx.humanAccounting), ledger(120, 120));
  assert.equal(ada.scheduledSeconds, 60);
  assert.equal(ada.otherSeconds, 30);
  assert.equal(ada.inspectionSeconds, 30);
  assert.equal(ada.serviceInspectionSeconds, 120);
  assert.equal(ada.offShiftSeconds, 60);
  assert.equal(ada.allocationGapSeconds, 30);
  assert.equal(ada.disagreementSeconds, 90);
  assert.equal(ada.unattributedIntervals, 0);
  assert.equal(intervals[0].allocatedFraction, .25);
});

test("fully off-shift service is explicit unmatched evidence, never scheduled capacity", () => {
  const ctx = fixture();
  ctx.now = 11 * HOUR;
  assert.deepEqual(recordHumanWorkIntervals(ctx, [job], [], 60), []);
  ctx.reviewStudy.service({ ...identity, start: ctx.now, end: ctx.now + 60, inspecting: true });
  const { organization: team, intervals } = ctx.reviewStudy.finish(humanAccountingSnapshot(ctx.humanAccounting), ledger(60, 60));
  assert.equal(team.scheduledSeconds, 0);
  assert.equal(team.reviewSeconds, 0);
  assert.equal(team.allocationGapSeconds, 0);
  assert.equal(team.offShiftSeconds, 60);
  assert.equal(team.unmatchedInspectionSeconds, 60);
  assert.equal(team.residualSeconds, 60);
  assert.equal(intervals[0].matched, false);
  assert.equal(intervals[0].offShiftSeconds, 60);
});

test("the same request key in two repositories has independent receipts", () => {
  const ctx = fixture();
  const requests = [];
  for (const repo of ["org/repo", "other/repo"]) {
    ctx.model.name = repo;
    recordHumanWorkIntervals(ctx, [job], [], 60);
    ctx.reviewStudy.service({ ...identity, repositoryId: repo, start: ctx.now, end: ctx.now + 60, inspecting: true });
    requests.push({ ...ledger(60, 60).requests[0], repo });
    ctx.now += 60;
  }
  const { organization: team, intervals } = ctx.reviewStudy.finish(humanAccountingSnapshot(ctx.humanAccounting), { requests });
  assert.equal(team.residualSeconds, 0);
  assert.deepEqual(intervals.map(r => r.repositoryId), ["org/repo", "other/repo"]);
});

test("equal totals cannot hide unmatched inspections or a wrong actor, repository, pull, head or timestamp", () => {
  for (const mismatch of [{ actorId: "bea" }, { repositoryId: "other" }, { pull: "q" }, { head: "r1" },
    { start: 9 * HOUR + 1, end: 9 * HOUR + 61 }]) {
    const ctx = fixture();
    recordHumanWorkIntervals(ctx, [job], [], 60);
    const row = { ...identity, start: ctx.now, end: ctx.now + 60, inspecting: true, ...mismatch };
    ctx.reviewStudy.service(row);
    const review = ledger(60, 60);
    Object.assign(review.requests[0], { repo: row.repositoryId, pull: row.pull, head: row.head });
    const { organization: team, intervals } = ctx.reviewStudy.finish(humanAccountingSnapshot(ctx.humanAccounting), review);
    assert.equal(team.unattributedIntervals, 2);
    assert.equal(team.residualSeconds, 120);
    assert.equal(team.unmatchedInspectionSeconds, 120);
    assert.equal(team.disagreementSeconds, 120);
    assert.equal(intervals.length, 2);
    assert.ok(intervals.every(r => !r.matched));
  }
});
