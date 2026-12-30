import assert from "node:assert/strict";
import test from "node:test";
import C from "../src/engine/index.js";
import { createDeveloperProfile } from "../src/engine/developer-model.js";
import { interval, observeScheduledHumanWork } from "../src/engine/playbooks/attention.js";
import { accountSupervision, observeSupervisionIntervals } from "../src/engine/playbooks/supervision.js";
import { saveOf } from "../src/engine/picker.js";
import { HOUR, settings } from "../src/engine/playbooks/settings.js";

test("scheduled human work projects the selected clocks without charging them", () => {
  const steering = { owner: "ada", action: "delegate", phase: "verify" };
  const travel = { owner: "grace", action: "code", phase: "traveling", left: 60 };
  const agent = { owner: "ada", action: "delegate", phase: "edit" };
  const project = { owner: "lin", recipient: "mona", left: 100 };
  const input = structuredClone({ steering, travel, agent, project });
  const rows = observeScheduledHumanWork([steering, travel, agent], [project], 60);
  assert.deepEqual(rows.map(({ id, seconds, travelSeconds, engineeringSeconds }) =>
    [id, seconds, travelSeconds, engineeringSeconds]), [
    ["lin", 60, 0, 0], ["mona", 60, 0, 0],
    ["ada", 60, 0, 60], ["grace", 60, 60, 0],
  ]);
  assert.equal(rows[0].project, project);
  assert.equal(rows[2].job, steering);
  assert.deepEqual({ steering, travel, agent, project }, input);
});

test("one human clock serves sessions in turn while agents run and CI waits, conserving interrupted effort", () => {
  const profile = createDeveloperProfile(1, "ducky"), clock = profile.supervision;
  const session = (target, phase, left, extra) => ({ owner: "ducky", action: "delegate", target, phase, left, ...extra });
  const first = session("first", "verify", 100, { ready: 1, reconstruct: 40 });
  const second = session("second", "verify", 100, { ready: 2 });
  const agent = session("edit", "edit", 300, { productiveSeconds: 0 });
  const ci = session("ci", "ci", 0, { ci: { due: 11 * HOUR } });
  const ctx = {
    config: settings({ developerModel: true }), now: 10 * HOUR, wake: Infinity,
    jobs: new Map([second, first, agent, ci].map(job => [job.target, job])),
    held: new Set(), books: new Map(), minds: new Map(), items: new Map(), model: { byId: new Map() },
    org: { projects: [], actors: new Map([["ducky", { seconds: 0, developerProfile: profile }]]) },
    stats: { steeringSeconds: 0, travelSeconds: 0, meetingSeconds: 0 },
  };
  const advance = seconds => interval(ctx, ctx.now + seconds, { capacity: () => 1 });
  const left = () => [first.left, second.left, agent.left, ci.left];

  advance(60);
  assert.deepEqual(left(), [40, 100, 240, 0]);

  ctx.meeting = { action: "meeting", people: ["ducky"], end: ctx.now + 60 };
  advance(60);
  assert.deepEqual(left(), [40, 100, 180, 0]);
  assert.equal(clock.humanSeconds, 60);

  ctx.meeting = null;
  advance(100);
  assert.deepEqual(left(), [0, 100, 140, 0]);
  assert.deepEqual([first.steering.verify, clock.reconstructionSeconds, first.reconstruct], [60, 40, 0]);

  ctx.jobs.delete(first.target);
  advance(100);
  assert.deepEqual(left(), [0, 0, 40, 0]);
  assert.equal(agent.productiveSeconds, 260);
  assert.deepEqual([clock.humanSeconds, clock.steeringSeconds, ctx.stats.steeringSeconds], [200, 200, 200]);
  assert.equal(clock.agentSeconds, 260);
  // second waits 160 seconds and first waits 60 in the meeting; CI adds nothing.
  assert.equal(clock.unattendedSeconds, 220);
});

test("jobs and organization projects spend a resident's time under the same availability", () => {
  for (let mask = 0; mask < 16; mask++) {
    const [offDuty, inMeeting, noCapacity, interrupted] = [1, 2, 4, 8].map(bit => !!(mask & bit));
    const now = (offDuty ? 20 : 10) * HOUR;
    const job = { owner: "ducky", action: "delegate", target: "i", phase: "verify", ready: 1, left: 100 };
    const project = { owner: "mona", recipient: null, left: 100 };
    const ids = [job.owner, project.owner];
    const ctx = {
      config: settings({}), now, wake: Infinity, jobs: new Map([[job.target, job]]),
      held: new Set(), books: new Map(), items: new Map(), model: { byId: new Map() },
      minds: new Map(interrupted ? ids.map(id => [id, { until: now + 1000 }]) : []),
      meeting: inMeeting ? { action: "meeting", people: ids, end: now + 1000 } : null,
      org: { projects: [project], invested: 0, actors: new Map(ids.map(id =>
        [id, { employed: true, seconds: 0, developerProfile: createDeveloperProfile(1, id) }])) },
      stats: { steeringSeconds: 0, travelSeconds: 0, meetingSeconds: 0 },
    };
    interval(ctx, now + 60, { capacity: () => noCapacity ? 0 : 1 });
    const spent = mask ? 0 : 60;
    assert.deepEqual([100 - job.left, 100 - project.left, ctx.org.invested], [spent, spent, spent], `mask ${mask}`);
    assert.deepEqual(ids.map(id => ctx.org.actors.get(id).seconds), [spent, spent], `mask ${mask}`);
    assert.deepEqual(ids.map(id => ctx.org.actors.get(id).developerProfile.supervision.humanSeconds),
      [spent, 0], `mask ${mask}`);
  }
});

test("a project reserves both participants while the owner's agent continues independently", () => {
  const people = ["ada", "grace"];
  const actors = new Map(people.map(id => [id, {
    employed: true, seconds: 0, developerProfile: createDeveloperProfile(1, id),
  }]));
  const verify = { owner: "ada", action: "delegate", target: "verify", phase: "verify", ready: 1, left: 100 };
  const agent = { owner: "ada", action: "delegate", target: "agent", phase: "edit", left: 100, productiveSeconds: 0 };
  const other = { owner: "grace", action: "delegate", target: "other", phase: "verify", ready: 1, left: 100 };
  const project = { owner: "ada", recipient: "grace", left: 60 };
  const ctx = {
    config: settings({ developerModel: true }), now: 10 * HOUR, wake: Infinity,
    jobs: new Map([verify, agent, other].map(job => [job.target, job])),
    held: new Set(), books: new Map(), minds: new Map(), items: new Map(), model: { byId: new Map() },
    org: { projects: [project], invested: 0, actors },
    stats: { steeringSeconds: 0, travelSeconds: 0, meetingSeconds: 0 },
  };
  interval(ctx, ctx.now + 60, { capacity: () => 1 });
  assert.deepEqual([verify.left, other.left, agent.left, project.left], [100, 100, 40, 0]);
  assert.deepEqual(people.map(id => actors.get(id).seconds), [60, 60]);
  assert.deepEqual(people.map(id => actors.get(id).developerProfile.supervision.humanSeconds), [0, 0]);
  assert.equal(ctx.org.invested, 120);

  ctx.org.projects = [];
  interval(ctx, ctx.now + 40, { capacity: () => 1 });
  assert.deepEqual([verify.left, other.left, agent.left], [60, 60, 0]);
  assert.deepEqual(people.map(id => actors.get(id).seconds), [100, 100]);
  assert.deepEqual(people.map(id => actors.get(id).developerProfile.supervision.humanSeconds), [40, 40]);
});

test("supervision accounts each owner's sessions once while preserving active and waiting distinctions", () => {
  const actors = new Map(["ada", "grace"].map(id => [id, {
    developerProfile: createDeveloperProfile(1, id),
  }]));
  const active = { owner: "ada", action: "delegate", phase: "edit" };
  const ci = { owner: "ada", action: "delegate", phase: "ci" };
  const unattended = { owner: "grace", action: "delegate", phase: "verify", steeringRequestedAt: 0 };
  const personal = { owner: "grace", action: "code", phase: "edit" };
  const ctx = {
    config: settings({ developerModel: true }),
    now: 60,
    jobs: new Map([active, ci, unattended, personal].map((job, i) => [String(i), job])),
    org: { actors },
  };

  const observed = observeSupervisionIntervals(ctx, [active], 60);
  assert.deepEqual(observed.map(({ id, loadSeconds, sessions }) =>
    [id, loadSeconds, sessions.map(({ job, unattended: waiting, agentExecution }) =>
      [job.owner, waiting, agentExecution])]), [
    ["ada", 60, [["ada", false, true], ["ada", false, false]]],
    ["grace", 60, [["grace", true, false]]],
  ]);
  assert.deepEqual([actors.get("ada").developerProfile.supervision.loadSeconds,
    actors.get("ada").developerProfile.supervision.agentSeconds,
    actors.get("grace").developerProfile.supervision.unattendedSeconds], [0, 0, 0]);
  assert.equal(unattended.steeringRequestedAt, 0);

  accountSupervision(ctx, [active], 60);

  const ada = actors.get("ada").developerProfile.supervision;
  const grace = actors.get("grace").developerProfile.supervision;
  assert.deepEqual([ada.loadSeconds, ada.agentSeconds, ada.overloadSeconds], [60, 60, 0]);
  assert.deepEqual([grace.loadSeconds, grace.unattendedSeconds, grace.steeringDelays.length], [60, 60, 0]);
  assert.equal(ada.agentSeconds, observed.flatMap(row => row.sessions).filter(row => row.agentExecution).length * 60);
  assert.equal(grace.unattendedSeconds, observed.flatMap(row => row.sessions).filter(row => row.unattended).length * 60);
  assert.equal(unattended.steeringRequestedAt, 0);
});

test("developer-model supervision intervals continue identically across a mid-session save", () => {
  const options = { step: 1 / 72, seed: "supervision-interval-restore", simulation: {
    developerModel: true, setupMinutes: 0, manualMinutes: 0, meetings: [], focusMinutes: 12, flakePercent: 0,
  } };
  const input = { ...C.emptyCity("sample/supervision-interval-restore"), issues: [{ id: "i" }] };
  const book = structuredClone(C.playbooks.find(entry => entry.id === "town.delegate"));
  book.contributes.at(-1).rule.model = {
    version: 1, preferenceOffset: [[-1, 50], [1, 50]], startDelayMinutes: [[0, 50], [1, 50]],
    workMinutes: [[120, 50], [121, 50]],
    ...(book.contributes.at(-1).rule.model.outcome && { outcome: book.contributes.at(-1).rule.model.outcome }),
  };
  const world = C.createWorld(input, options);
  world.playbooks.enable(book, ["ducky"]);
  for (let i = 0; i < 10; i++) world.step();

  const saved = JSON.parse(JSON.stringify(saveOf(world)));
  const job = saved.playbooks.jobs.find(([, claim]) => claim.action === "delegate")[1];
  const supervision = saved.playbooks.organization.actors.find(actor => actor.id === "ducky").developerProfile.supervision;
  assert.equal(job.phase, "edit");
  assert.ok(job.productiveSeconds > 0);
  assert.ok(supervision.loadSeconds > 0 && supervision.agentSeconds > 0);

  const restored = C.createWorld(saved.data, options, { lots: saved.lots, playbookState: saved.playbooks });
  for (let i = 0; i < 25; i++) {
    world.step();
    restored.step();
  }
  assert.deepEqual(restored.playbooks.save(), world.playbooks.save());
  assert.deepEqual(C.toState(restored.model), C.toState(world.model));
  assert.deepEqual(restored.errors, []);
  assert.deepEqual(world.errors, []);
});
