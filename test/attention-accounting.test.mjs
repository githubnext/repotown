import assert from "node:assert/strict";
import test from "node:test";
import { createDeveloperProfile } from "../src/engine/developer-model.js";
import { interval } from "../src/engine/playbooks/attention.js";
import { HOUR, settings } from "../src/engine/playbooks/settings.js";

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
      org: { projects: [project], invested: 0, actors: new Map(ids.map(id => [id, { employed: true, seconds: 0 }])) },
      stats: { steeringSeconds: 0, travelSeconds: 0, meetingSeconds: 0 },
    };
    interval(ctx, now + 60, { capacity: () => noCapacity ? 0 : 1 });
    const spent = mask ? 0 : 60;
    assert.deepEqual([100 - job.left, 100 - project.left, ctx.org.invested], [spent, spent, spent], `mask ${mask}`);
  }
});
