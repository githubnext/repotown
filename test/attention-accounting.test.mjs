import assert from "node:assert/strict";
import test from "node:test";
import C from "../src/engine/index.js";
import { createDeveloperProfile } from "../src/engine/developer-model.js";
import { interval, observeHumanWorkIntervals, observeScheduledHumanWork } from "../src/engine/playbooks/attention.js";
import {
  humanConservationTolerance,
  createHumanAccounting,
  humanAccountingSnapshot,
  reconcileHumanAccounting,
  restoreHumanAccounting,
} from "../src/engine/playbooks/human-accounting.js";
import {
  releasePayrollClaim,
  reservePayrollClaim,
} from "../src/engine/playbooks/resource-claims.js";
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

test("a mentoring project and an emergency share the scheduler with active coding across restore", () => {
  const options = { step: 1 / 72, seed: "project-human-clock", simulation: {
    organization: {}, developerModel: true, setupMinutes: 0, manualMinutes: 0,
    meetings: [], focusMinutes: 1, flakePercent: 0,
  } };
  const input = { ...C.emptyCity("sample/project-human-clock"),
    issues: [{ id: "i", work: { domain: "ui", regions: ["menu"] } }] };
  const book = structuredClone(C.playbooks.find(entry => entry.id === "town.code"));
  const rule = book.contributes.find(row => row.rule).rule;
  rule.model = { ...rule.model, workMinutes: [[300, 50], [301, 50]] };
  delete rule.model.workHours;
  const world = C.createWorld(input, options);
  world.playbooks.enable(book, ["ducky"]);
  const step = (w, n) => { for (let i = 0; i < n; i++) w.step(); };
  step(world, 100);
  const board = world.playbooks;
  assert.equal(board.flow("ducky").cognitiveState, "inFlow");
  const checkpoint = JSON.parse(JSON.stringify(saveOf(world)));
  const restore = save => C.createWorld(save.data, options, { lots: save.lots, playbookState: save.playbooks });
  const control = restore(checkpoint);
  const path = board.organization().components[0].path;
  board.intervene("mentor", "ducky", { path, recipient: "mona" });
  const job = b => b.save().jobs.find(([, row]) => row.owner === "ducky")[1];
  const engineering = b => b.save().organization.actors.find(row => row.id === "ducky")
    .developerProfile.supervision.humanSeconds;
  const units = job(board).units;
  const before = board.organization();
  const humanBefore = engineering(board);
  step(world, 10);
  step(control, 10);
  assert.equal(job(board).units, units);
  assert.ok(job(control.playbooks).units < units);
  assert.equal(engineering(board), humanBefore);
  assert.ok(engineering(control.playbooks) > humanBefore);
  assert.equal(before.projects[0].left - board.organization().projects[0].left, 600);
  assert.equal(board.organization().invested - before.invested, 1200);
  for (const id of ["ducky", "mona"]) {
    const actor = state => state.actors.find(row => row.id === id);
    assert.equal(actor(board.organization()).seconds - actor(before).seconds, 600);
  }
  board.request("ducky", { source: "incident", activity: "respond", target: "incident",
    urgency: "emergency", seconds: 300 });
  world.step();
  assert.equal(board.flow("ducky").cognitiveState, "interrupted");
  const saved = JSON.parse(JSON.stringify(saveOf(world)));
  const resumed = restore(saved);
  const left = board.organization().projects[0].left;
  const interrupted = board.organization();
  step(world, 3);
  step(resumed, 3);
  assert.equal(board.organization().projects[0].left, left);
  assert.equal(board.organization().invested, interrupted.invested);
  for (const id of ["ducky", "mona"]) {
    const actor = state => state.actors.find(row => row.id === id);
    assert.equal(actor(board.organization()).seconds, actor(interrupted).seconds);
  }
  assert.equal(engineering(board), humanBefore);
  assert.equal(job(board).units, units);
  assert.deepEqual(resumed.playbooks.save(), board.save());
  step(world, 100);
  step(resumed, 100);
  assert.deepEqual(resumed.playbooks.save(), board.save());
  assert.deepEqual(C.toState(resumed.model), C.toState(world.model));
  assert.equal(board.organization().projects.length, 0);
  assert.ok(job(board).units < units);
  assert.ok(engineering(board) > humanBefore);
  assert.deepEqual(world.errors, []);
  assert.deepEqual(resumed.errors, []);
});

test("native fractional production capacity scales coding but not human or project elapsed clocks", () => {
  const options = { step: 1 / 72, seed: "fractional-human-clock",
    production: { baseline: 0, order: ["ducky"], monitoring: .5 },
    simulation: { organization: {}, developerModel: true, setupMinutes: 0, manualMinutes: 0,
      meetings: [], focusMinutes: 1, flakePercent: 0 } };
  const input = { ...C.emptyCity("sample/fractional-human-clock"), deployments: [{ id: "site" }],
    issues: [{ id: "i", work: { domain: "ui", regions: ["menu"] } }] };
  const book = structuredClone(C.playbooks.find(entry => entry.id === "town.code"));
  const rule = book.contributes.find(row => row.rule).rule;
  rule.model = { ...rule.model, workMinutes: [[300, 50], [301, 50]] };
  delete rule.model.workHours;
  const world = C.createWorld(input, options);
  world.playbooks.enable(book, ["ducky"]);
  const step = (w, n) => { for (let i = 0; i < n; i++) w.step(); };
  const job = w => w.playbooks.save().jobs.find(([, row]) => row.owner === "ducky")[1];
  const actor = (w, id = "ducky") => w.playbooks.save().organization.actors.find(row => row.id === id);
  const engineer = w => w.production.engineers.find(row => row.id === "ducky");
  step(world, 90);
  assert.equal(world.playbooks.flow("ducky").cognitiveState, "inFlow");
  assert.equal(engineer(world).efficiency, .5);

  const before = { units: job(world).units, productive: job(world).productiveSeconds,
    seconds: actor(world).seconds, human: actor(world).developerProfile.supervision.humanSeconds,
    operational: engineer(world).operationalHours };
  step(world, 15);
  assert.equal(before.units - job(world).units, 900 * 50);
  assert.equal(job(world).productiveSeconds - before.productive, 900);
  assert.equal(actor(world).seconds - before.seconds, 900);
  assert.equal(actor(world).developerProfile.supervision.humanSeconds - before.human, 900);
  assert.equal((engineer(world).operationalHours - before.operational) * 3600, 450);

  const board = world.playbooks;
  const path = board.organization().components[0].path;
  board.intervene("mentor", "ducky", { path, recipient: "mona" });
  const saved = JSON.parse(JSON.stringify(saveOf(world)));
  const resumed = C.createWorld(saved.data, options, { lots: saved.lots, playbookState: saved.playbooks });
  assert.equal(resumed.production.at, 0);
  assert.equal(engineer(resumed).operationalHours, 0);
  assert.equal(engineer(resumed).efficiency, 1);
  const projectBefore = board.organization();
  const actorsBefore = board.save().organization.actors;
  const jobBefore = job(world);
  const operationalBefore = engineer(world).operationalHours;
  step(world, 15);
  step(resumed, 15);
  const projectAfter = board.organization();
  assert.equal(projectBefore.projects[0].left - projectAfter.projects[0].left, 900);
  assert.equal(projectAfter.invested - projectBefore.invested, 1800);
  assert.equal(job(world).units, jobBefore.units);
  for (const id of ["ducky", "mona"]) {
    const savedActor = actorsBefore.find(row => row.id === id);
    assert.equal(actor(world, id).seconds - savedActor.seconds, 900);
    assert.equal(actor(resumed, id).seconds, actor(world, id).seconds);
  }
  assert.equal(actor(world).developerProfile.supervision.humanSeconds,
    actorsBefore.find(row => row.id === "ducky").developerProfile.supervision.humanSeconds);
  assert.equal((engineer(world).operationalHours - operationalBefore) * 3600, 450);
  assert.equal(engineer(resumed).operationalHours * 3600, 450);
  assert.equal(resumed.playbooks.organization().projects[0].left, projectAfter.projects[0].left);
  const accounting = world.playbooks.snapshot().humanAccounting;
  assert.equal(accounting.residualSeconds, 0);
  assert.ok(accounting.byActivity.production >= 900);
  assert.ok(accounting.byActivity.implementation >= 450);
  assert.equal(accounting.byActivity["organizational-work"], 450);
  assert.deepEqual(world.errors, []);
  assert.deepEqual(resumed.errors, []);
});

test("canonical human interval accounting conserves scheduled time across delegation, CI wait, review phases and cancellation", () => {
  const options = {
    step: 1 / 72,
    seed: "canonical-human-conservation",
    simulation: {
      developerModel: true,
      organization: {},
      meetings: [{ start: 660, minutes: 30 }],
      flakePercent: 0,
      runnerSlots: 1,
    },
  };
  const input = {
    ...C.emptyCity("sample/canonical-human-conservation"),
    people: [
      { id: "ada", avatar: "mona", script: "idle" },
      { id: "eli", avatar: "ducky", script: "idle" },
    ],
    runs: [{ id: "ci", workflow: { on: ["pull_request"], jobs: ["build", "test"] } }],
    issues: [
      { id: "i-1", work: { domain: "api", assigneeId: "ada", regions: ["auth"] } },
      { id: "i-2", work: { domain: "api", assigneeId: "ada", regions: ["billing"] } },
    ],
  };
  const world = C.createWorld(input, options);
  world.playbooks.enable(C.playbooks.find(b => b.id === "town.delegate"), ["ada"]);
  world.playbooks.enable(C.playbooks.find(b => b.id === "town.review"), ["eli"]);
  world.playbooks.enable(C.playbooks.find(b => b.id === "town.repair"), ["eli"]);

  for (let i = 0; i < 60; i++) world.step();

  // Exercise pure interval observation: repeated calls do not mutate state or advance accounting.
  const saveBeforeObserve = JSON.stringify(world.playbooks.save());
  const firstSnap = world.playbooks.snapshot().humanAccounting;
  const secondSnap = world.playbooks.snapshot().humanAccounting;
  assert.deepEqual(secondSnap, firstSnap);
  assert.equal(JSON.stringify(world.playbooks.save()), saveBeforeObserve);

  for (let i = 0; i < 180; i++) world.step();
  const snap = world.playbooks.snapshot();
  const human = snap.humanAccounting;
  assert.equal(human.residualSeconds, 0);
  assert.equal(human.scheduledSeconds, human.occupiedSeconds + human.blockedSeconds + human.idleSeconds);
  for (const actor of Object.values(human.actors)) {
    assert.equal(actor.residualSeconds, 0);
    assert.equal(actor.scheduledSeconds, actor.occupiedSeconds + actor.blockedSeconds + actor.idleSeconds);
  }
  const report = reconcileHumanAccounting(human, { authorIds: ["ada"], reviewerIds: ["eli"] });
  assert.equal(report.accountingResidualSeconds, 0);
  assert.equal(report.accountingResidualHours, 0);
  assert.ok(report.delegationHours > 0);
  assert.ok(report.otherOccupiedHours > 0, "meetings/travel/testing captured");

  // Verify restore validation and trace bounds on standalone human accounting.
  const traced = createHumanAccounting(10 * HOUR, { traceLimit: 2 });
  const ctx = {
    config: settings({ developerModel: true }),
    now: 10 * HOUR,
    wake: Infinity,
    jobs: new Map(),
    held: new Set(["ada"]),
    books: new Map(),
    minds: new Map(),
    humanAccounting: traced,
  };
  for (let step = 0; step < 3; step++) {
    const rows = observeHumanWorkIntervals(ctx, [], [], 60, { capacity: () => 0.5 });
    const fractionSum = rows.filter(r => r.actorId === "ada").reduce((s, r) => s + r.allocatedFraction, 0);
    assert.ok(fractionSum <= 1 + 1e-9);
    interval(ctx, ctx.now + 60, { capacity: () => 0.5 });
  }
  assert.equal(traced.intervals.length, 2);
  assert.ok(traced.droppedIntervals > 0);
  const restored = restoreHumanAccounting(JSON.parse(JSON.stringify(traced)), ctx.now, 10 * HOUR);
  assert.deepEqual(humanAccountingSnapshot(restored), humanAccountingSnapshot(traced));
});

test("empty playbook roster, long fractional horizons, security-review completion and payroll claims conserve invariants", () => {
  // 1. Empty playbook roster with testing + organization enabled schedules 0 staff (0 residual).
  const emptyWorld = C.createWorld(C.emptyCity("sample/empty-roster"), {
    step: 1 / 72,
    seed: "empty-roster",
    simulation: { testing: {}, organization: {}, meetings: [], flakePercent: 0 },
  });
  for (let i = 0; i < 5; i++) emptyWorld.step();
  const emptyHuman = emptyWorld.playbooks.snapshot().humanAccounting;
  assert.equal(emptyHuman.scheduledSeconds, 0);
  assert.equal(emptyHuman.idleSeconds, 0);
  assert.equal(emptyHuman.residualSeconds, 0);

  // 2. Long fractional-capacity accumulation (400,000 intervals at 0.33) survives restore validation cleanly.
  const longLedger = createHumanAccounting(0);
  longLedger.actors.ada = {
    actorId: "ada",
    scheduledSeconds: 0,
    occupiedSeconds: 0,
    blockedSeconds: 0,
    idleSeconds: 0,
    idleWithActiveSessionsSeconds: 0,
    portfolioLeasedSeconds: 0,
    productiveSeconds: 0,
    learningSeconds: 0,
    cognitiveSeconds: 0,
    cancelledProductiveSeconds: 0,
    cancelledJobs: 0,
    byActivity: Object.fromEntries([
      "implementation", "specification", "delegation", "supervision", "review-preparation",
      "inspection", "testing", "diagnosis", "repair", "production", "organizational-work",
      "meetings", "travel", "context-reconstruction",
    ].map(k => [k, 0])),
    blockedByReason: {},
  };
  for (let i = 0; i < 400000; i++) {
    const prod = 60 * (1 - 0.33);
    const impl = 60 * 0.33;
    longLedger.actors.ada.scheduledSeconds += 60;
    longLedger.actors.ada.occupiedSeconds += prod + impl;
    longLedger.actors.ada.byActivity.production += prod;
    longLedger.actors.ada.byActivity.implementation += impl;
    longLedger.totals.scheduledSeconds += 60;
    longLedger.totals.occupiedSeconds += prod + impl;
    longLedger.totals.byActivity.production += prod;
    longLedger.totals.byActivity.implementation += impl;
  }
  assert.ok(humanConservationTolerance(longLedger.totals.scheduledSeconds) > 1e-6);
  const restoredLong = restoreHumanAccounting(JSON.parse(JSON.stringify(longLedger)), 400000 * 60, 0);
  assert.equal(humanAccountingSnapshot(restoredLong).residualSeconds, 0);

  // 3. Final security-review interval records inspection before accountDuty clears securityWork.
  let finishedSecurity = null;
  const secLedger = createHumanAccounting(10 * HOUR);
  const secCtx = {
    config: settings({}),
    now: 10 * HOUR,
    wake: Infinity,
    jobs: new Map(),
    held: new Set(["ada"]),
    books: new Map(),
    minds: new Map([["ada", {
      until: 10 * HOUR + 60,
      securityWork: "sec-1",
      totals: { duty: 0, blocked: 0 },
    }]]),
    finishReview(id, ok) { finishedSecurity = [id, ok]; },
    capacity: () => 1,
    humanAccounting: secLedger,
  };
  interval(secCtx, 10 * HOUR + 60, { capacity: () => 1 });
  assert.deepEqual(finishedSecurity, ["sec-1", true]);
  assert.equal(secLedger.totals.byActivity.inspection, 60);
  assert.equal(secLedger.totals.blockedSeconds, 0);
  assert.equal(secLedger.totals.occupiedSeconds, 60);

  // 4. Seat-keyed payroll reservation is idempotent per payroll ledger, clone-isolated, and rejects post-release charge.
  const payroll = { period: 0, issued: 100, available: 100, reserved: 0, paid: 0, expired: 0 };
  const job = { seat: "pull:pr-1", pay: 25, period: 0 };
  assert.equal(reservePayrollClaim(payroll, job), true);
  assert.equal(reservePayrollClaim(payroll, { ...job }), false, "duplicate seat on same payroll rejected");
  assert.deepEqual([payroll.available, payroll.reserved], [75, 25]);

  const clonedPayroll = structuredClone(payroll);
  const clonedJobs = new Map([["pull:pr-1", structuredClone(job)]]);
  assert.equal(reservePayrollClaim(clonedPayroll, { ...job }, clonedJobs), false, "cloned active seat recognized");

  assert.equal(releasePayrollClaim(payroll, job, false), true);
  assert.deepEqual([payroll.available, payroll.reserved, payroll.paid], [100, 0, 0]);
  assert.throws(() => releasePayrollClaim(payroll, job, true), /already released/);

  // 5. Disabling a playbook mid-job retains the active owner in humanAccounting with zero residual.
  const midDisableWorld = C.createWorld({
    ...C.emptyCity("sample/mid-disable"),
    people: [
      { id: "ada", avatar: "mona", script: "idle" },
      { id: "eli", avatar: "ducky", script: "idle" },
    ],
    pulls: [{ id: "pr-empty-head", author: "mona", checks: "success" }],
  }, { step: 1 / 72, seed: "mid-disable", simulation: { requiredReviewers: 1, meetings: [], focusMinutes: 1 } });
  midDisableWorld.playbooks.enable(C.playbooks.find(b => b.id === "town.review"), ["eli"]);
  for (let i = 0; i < 5; i++) midDisableWorld.step();
  assert.ok(midDisableWorld.playbooks.save().jobs.length > 0, "review claimed before disable");
  midDisableWorld.playbooks.disable("town.review");
  for (let i = 0; i < 800; i++) midDisableWorld.step();
  const midSnap = midDisableWorld.playbooks.snapshot();
  assert.equal(midSnap.stats.reviews, 1);
  assert.ok(midSnap.humanAccounting.byActivity.inspection > 0, "in-flight disabled-book review accounted");
  assert.equal(midSnap.humanAccounting.residualSeconds, 0);
  // Also verifies empty-head PR head normalization in reviewLedger!
  assert.ok(midSnap.reviewLedger.requests[0].activeInspectionSeconds > 0);
  assert.ok(midSnap.reviewLedger.requests[0].lifecycle.inspectionStartedAt != null);
  assert.equal(midSnap.reviewLedger.events[0].head, midSnap.reviewLedger.requests[0].head);
});
