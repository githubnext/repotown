import assert from "node:assert/strict";
import { test } from "node:test";
import C from "../public/engine/city.js";
import { createGameplay, restoreGameplay } from "../public/engine/modules/gameplay.js";
import { portable } from "../src/engine/checkpoint.js";
import { aiTrustTown, openPullCount } from "../public/cracktro/studies/ai-trust-town.js";
import { continuationCases } from "../public/cracktro/studies/continuation-panel.js";

const clone = value => JSON.parse(JSON.stringify(value));

function nativeTown(seed) {
  const scenario = aiTrustTown(seed, {
    policy: "open",
    minutes: 20,
    failure: true,
    adopters: 2,
    developerModel: true,
    interactionStrategy: "delegator",
  });
  const game = {
    ...scenario.game,
    seed,
    simulation: { ...scenario.game.simulation, explain: true },
  };
  const world = C.createWorld(scenario.data, game);
  for (const { manifest, developers } of scenario.playbooks) {
    world.playbooks.enable(C.playbooks.find(b => b.id === manifest), developers);
  }
  return world;
}

test("native continuation cuts preserve real pending review, payroll, live-state and stream state", () => {
  const cases = [
    { seed: 7, openPulls: 0, openRequest: false, reviewJob: 0 },
    { seed: 19, openPulls: 1, openRequest: true, reviewJob: 0 },
    { seed: 41, openPulls: 1, openRequest: true, reviewJob: 1 },
  ];

  for (const expected of cases) {
    const control = nativeTown(expected.seed);
    const savedWorld = nativeTown(expected.seed);
    for (let i = 0; i < 95; i++) {
      control.step();
      savedWorld.step();
    }

    const saved = clone(savedWorld.playbooks.save());
    const cut = savedWorld.checkpoint();
    const openPullIds = savedWorld.model.entities
      .filter(entity => entity.kind === "pull" && (entity.state === "open" || entity.state === "draft"))
      .map(entity => entity.id);
    assert.equal(openPullCount(savedWorld.model.entities), expected.openPulls, `seed ${expected.seed} open-pull precondition`);
    const openRequest = (saved.reviewLedger.requests ?? [])
      .some(request => openPullIds.includes(request.pull));
    assert.equal(openRequest, expected.openRequest,
      `seed ${expected.seed} open review request precondition`);

    const codeJobs = saved.jobs.filter(([, job]) => job.action === "code").length;
    const reviewJobs = saved.jobs.filter(([, job]) => job.action === "review").length;
    const repairJobs = saved.jobs.filter(([, job]) => job.action === "repair").length;
    assert.ok(saved.jobs.length > 0, `seed ${expected.seed} has active assignments`);
    assert.ok(codeJobs > 0, `seed ${expected.seed} has active code assignments`);
    assert.equal(reviewJobs, expected.reviewJob, `seed ${expected.seed} active-review precondition`);
    assert.ok(saved.payroll.reserved > 0, `seed ${expected.seed} has payroll reservations`);
    assert.equal(repairJobs, 0,
      `seed ${expected.seed} has no active repair job; cumulative repair activity is not live repair state`);

    const totals = saved.humanAccounting.totals;
    assert.ok(totals.scheduledSeconds > 0, `seed ${expected.seed} has human accounting`);
    // The byActivity counters are cumulative. They do not prove a live pending
    // supervision session or outstanding repair at this cut.
    assert.equal(saved.jobs.filter(([, job]) =>
      ["answer", "delegate", "supervise", "session"].includes(job.action) ||
      ["answer", "delegate", "supervise", "session"].includes(job.phase)).length, 0,
      `seed ${expected.seed} has no constructible live supervision session`);

    assert.ok(cut.domains.execution.streams.npc >= 0);
    const work = cut.domains.playbooks?.work ?? cut.domains.actions;
    assert.ok(work?.streams?.economy >= 0);
    assert.ok(work?.streams?.quality >= 0);
    assert.ok(work?.streams?.actions >= 0);

    assert.ok(saved.humanAccounting.pendingTransitions == null,
      "this fixture does not contain an interrupted work transition");
    assert.equal(saved.waiting.length, 0, "this fixture does not contain an organizational decision");
    assert.equal(saved.testing?.entriesCharged ?? 0, 0,
      "this fixture has no active testing charge to construct defect/repair coverage");

    const scenario = aiTrustTown(expected.seed, {
      policy: "open",
      minutes: 20,
      failure: true,
      adopters: 2,
      developerModel: true,
      interactionStrategy: "delegator",
    });
    const restored = C.createWorld(null, {
      ...scenario.game,
      seed: expected.seed,
      simulation: { ...scenario.game.simulation, explain: true },
    }, { checkpoint: cut });

    for (let i = 95; i < 240; i++) {
      control.step();
      restored.step();
    }

    assert.deepEqual(portable(restored.checkpoint()), portable(control.checkpoint()),
      `seed ${expected.seed} native checkpoint continues exactly`);
    assert.deepEqual(
      Array.from({ length: 5 }, () => restored.random()),
      Array.from({ length: 5 }, () => control.random()),
      `seed ${expected.seed} random-stream suffix matches`,
    );
  }
});

test("Actions continuation cut contains real active and capacity-queued jobs", () => {
  const fixture = continuationCases(19).actions;
  const control = fixture.start();
  const saved = fixture.start();
  for (let i = 1; i <= fixture.boundary; i++) {
    fixture.step(control, i);
    fixture.step(saved, i);
  }

  const cut = clone(fixture.save(saved));
  const queued = cut.runs.flatMap(([, run]) => run.jobs.filter(job => job.phase === "capacity"));
  const running = cut.runs.flatMap(([, run]) => run.jobs.filter(job => job.phase === "running"));
  assert.ok(running.length > 0, "one Actions job is running at the cut");
  assert.ok(queued.length > 0, "another Actions job is capacity-queued at the cut");

  const restored = fixture.restore(clone(cut));
  for (let i = fixture.boundary + 1; i <= fixture.horizon; i++) {
    fixture.step(control, i);
  }
  for (let i = fixture.boundary + 1; i <= fixture.horizon; i++) fixture.step(restored, i);

  assert.deepEqual(portable(fixture.save(control)), portable(fixture.save(restored)),
    "Actions snapshot and suffix match across restore");
});

test("Workshop branches retain the exact week-four parent and intervention identity", () => {
  for (const seed of [7, 19, 41]) {
    const baseline = createGameplay(seed);
    for (let i = 0; i < 4; i++) baseline.advance();
    const parent = baseline.checkpoint();

    const noIntervention = restoreGameplay(parent, null);
    for (let i = 4; i < 12; i++) noIntervention.advance();
    assert.equal(noIntervention.checkpoint().parent, null);
    assert.equal(noIntervention.checkpoint().intervention, null);

    for (const intervention of [
      { task: "notes", action: "hire" },
      { task: "notes", action: "actions" },
    ]) {
      const branch = restoreGameplay(parent, clone(intervention));
      for (let i = 4; i < 12; i++) branch.advance();
      const cut = branch.checkpoint();
      assert.equal(cut.parent, parent.id);
      assert.deepEqual(cut.intervention, intervention);
    }
  }
});
