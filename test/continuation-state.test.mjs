import assert from "node:assert/strict";
import { test } from "node:test";
import C from "../public/engine/city.js";
import { createGameplay, restoreGameplay } from "../public/engine/modules/gameplay.js";
import { portable } from "../src/engine/checkpoint.js";
import { aiTrustTown, openPullCount } from "../public/cracktro/studies/ai-trust-town.js";
import { continuationCases } from "../public/cracktro/studies/continuation-panel.js";
import { changeTown } from "../public/cracktro/studies/change-town.js";
import saturation from "../public/cracktro/studies/developer-supervision-saturation.json" with { type: "json" };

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
    const cut = clone(savedWorld.checkpoint());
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
      `seed ${expected.seed} has no matching supervision-session job at this cut`);

    assert.ok(cut.domains.execution.streams.npc >= 0);
    const work = cut.domains.playbooks?.work ?? cut.domains.actions;
    assert.ok(work?.streams?.economy >= 0);
    assert.ok(work?.streams?.quality >= 0);
    assert.ok(work?.streams?.actions >= 0);

    assert.ok(saved.humanAccounting.pendingTransitions == null,
      "no pending human-accounting transition is recorded at this cut");
    assert.equal(saved.waiting.length, 0, "the playbook waiting list is empty at this cut");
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

test("native JSON continuation preserves active delegation, supervision and defect repair", async t => {
  const cases = [
    { seed: 7, frame: 1, phase: "edit" },
    { seed: 19, frame: 4, phase: "verify", owner: "bea" },
    { seed: 41, frame: 3, phase: "ask", owner: "ada" },
    { seed: 19, frame: 9, phase: "repair" },
  ];

  for (const { seed, frame, phase, owner } of cases) {
    await t.test(`seed ${seed}, frame ${frame}: ${phase}`, () => {
      const fixture = continuationCases(seed).town;
      const control = fixture.start();
      const checkpointed = fixture.start();
      for (let i = 0; i < frame; i++) {
        control.step();
        checkpointed.step();
      }

      const cut = clone(checkpointed.checkpoint());
      const saved = cut.domains.playbooks;
      const jobs = saved.jobs.map(([, job]) => job);
      if (phase === "repair") {
        const job = jobs.find(job => job.action === "repair" && job.left > 0);
        assert.ok(job, "repair assignment is active");
        assert.equal(job.target, "day0-0-pr-2");
        assert.ok(job.findings.includes("1:0:2"));
        const item = saved.items.find(([id]) => id === job.target)?.[1];
        const finding = item?.bugs.find(bug => bug.id === "1:0:2");
        assert.ok(finding?.assigned && !finding.resolved && finding.remainingMinutes > 0);
        const defect = saved.testing.defects.flatMap(([, defects]) => defects)
          .find(defect => defect.id === finding.identity.defectId);
        assert.equal(defect?.id, "day0-0-pr-2:bug:1:0:2");
        assert.equal(defect.status, "confirmed");
        assert.equal(defect.identity.originatingChangeId, job.target);
        assert.ok(defect.evidence.some(evidence => evidence.defectId === defect.id && evidence.confirmedAt != null));
      } else {
        const sessions = jobs.filter(job => job.action === "delegate" && job.phase === phase && job.left > 0);
        assert.ok(sessions.length > 0, `unfinished ${phase} session exists`);
        if (phase === "edit") assert.equal(sessions.length, 2);
        if (phase === "ask") assert.ok(sessions.some(job => job.clarify === true));
        if (owner) {
          assert.ok(sessions.some(job => job.owner === owner), `${owner} owns the unfinished session`);
          assert.ok(checkpointed.playbooks.status(owner).sessions.some(session => session.phase === phase),
            `${owner}'s live status exposes the ${phase} session`);
        }
      }

      const restored = fixture.restore(cut);
      assert.deepEqual(portable(restored.checkpoint()), cut, "the JSON cut restores exactly");
      for (let i = frame; i < fixture.horizon; i++) {
        control.step();
        restored.step();
      }
      assert.deepEqual(portable(restored.checkpoint()), portable(control.checkpoint()),
        "the restored and uninterrupted native suffixes match");
    });
  }
});

test("native JSON continuation preserves a blocked steering request until service", () => {
  const { data, game, playbooks } = aiTrustTown(223, saturation.arms.A);
  const start = () => {
    const world = C.createWorld(data, game);
    for (const book of playbooks) {
      world.playbooks.enable(C.playbooks.find(candidate => candidate.id === book.manifest), book.developers);
    }
    return world;
  };
  const control = start(), checkpointed = start();
  for (let i = 0; i < 5; i++) { control.step(); checkpointed.step(); }

  const cut = clone(checkpointed.checkpoint());
  const saved = cut.domains.playbooks;
  const blocked = saved.jobs.find(([seat]) => seat === "issue:day0-4")?.[1];
  assert.equal(blocked?.owner, "ada");
  assert.equal(blocked.target, "day0-4");
  assert.equal(blocked.action, "delegate");
  assert.equal(blocked.phase, "verify");
  assert.ok(blocked.left > 0 && Number.isFinite(blocked.steeringRequestedAt) && blocked.steeringRequestedAt < saved.now);
  assert.equal(blocked.steering.verify, 0);
  const ada = checkpointed.playbooks.organization().actors.find(actor => actor.id === "ada");
  assert.equal(ada.supervision.blockedSessions, 1);
  assert.equal(checkpointed.playbooks.status("ada").doing.target, "day0-0");
  const priorDelays = saved.organization.actors.find(actor => actor.id === "ada").developerProfile.supervision.steeringDelays;

  const resumed = C.createWorld(null, game, { checkpoint: cut });
  assert.deepEqual(portable(resumed.checkpoint()), cut);
  control.step();
  resumed.step();
  for (const world of [control, resumed]) {
    const after = world.playbooks.save();
    const job = after.jobs.find(([seat]) => seat === "issue:day0-4")?.[1];
    assert.equal(job?.steeringRequestedAt, undefined);
    assert.ok(job.steering.verify > 0 && job.left < blocked.left);
    const delays = after.organization.actors.find(actor => actor.id === "ada").developerProfile.supervision.steeringDelays;
    assert.equal(delays.length, priorDelays.length + 1);
    assert.deepEqual(delays.slice(0, -1), priorDelays);
    assert.ok(delays.at(-1) > 0);
    assert.equal(world.playbooks.organization().actors.find(actor => actor.id === "ada").supervision.blockedSessions, 0);
  }
  assert.deepEqual(portable(resumed.checkpoint()), portable(control.checkpoint()));
  for (let i = 6; i < 80; i++) { control.step(); resumed.step(); }
  assert.deepEqual(portable(resumed.checkpoint()), portable(control.checkpoint()));
  assert.deepEqual(control.errors, []);
  assert.deepEqual(resumed.errors, []);
});

test("native JSON continuation resumes a review interrupted by clarification", () => {
  const [, review, , , delegate] = C.playbooks;
  const short = (book, minutes) => {
    const copy = structuredClone(book), rule = copy.contributes.at(-1).rule;
    rule.model = { version: 1, preferenceOffset: [[-1, 50], [1, 50]],
      startDelayMinutes: [[0, 50], [1, 50]], workMinutes: [[minutes, 50], [minutes + 1, 50]],
      ...(rule.model.outcome && { outcome: rule.model.outcome }) };
    return copy;
  };
  const data = { ...C.emptyCity("sample/playbooks"), issues: [{ id: "x" }],
    pulls: [{ id: "p", author: "copilot", checks: "success", health: 100 }] };
  const game = { step: 1 / 72, seed: 8, simulation: {
    setupMinutes: 0, manualMinutes: 0, meetings: [{ start: 570, minutes: 10 }], focusMinutes: 1,
    flakePercent: 0, developers: { ducky: { proficiency: "learning" } },
  } };
  const start = () => {
    const world = C.createWorld(data, game);
    world.playbooks.enable(short(review, 210), [{ id: "ducky", priority: 80 }]);
    world.playbooks.enable(short(delegate, 2), ["ducky"]);
    return world;
  };
  const control = start(), checkpointed = start();
  for (let i = 0; i < 87; i++) { control.step(); checkpointed.step(); }

  const status = checkpointed.playbooks.status("ducky");
  assert.equal(status.doing.phase, "answering");
  assert.equal(status.doing.target, "x");
  assert.equal(status.interrupted.action, "review");
  assert.equal(status.interrupted.target, "p");
  assert.equal(status.interrupted.phase, "traveling");
  assert.ok(status.sessions.some(session => session.target === "x" && session.phase === "ask"));
  const cut = clone(checkpointed.checkpoint());
  const reviewJob = cut.domains.playbooks.jobs.find(([, job]) => job.action === "review" && job.target === "p")?.[1];
  assert.ok(reviewJob?.left > 0);
  assert.equal(reviewJob.productiveSeconds, 0);
  const resumed = C.createWorld(null, game, { checkpoint: cut });
  assert.deepEqual(portable(resumed.checkpoint()), cut);
  for (let i = 0; i < 100; i++) { control.step(); resumed.step(); }
  for (const world of [control, resumed]) {
    assert.equal(world.playbooks.currentWork("ducky").target, "p");
    assert.equal(world.playbooks.currentWork("ducky").phase, "working");
  }
  assert.deepEqual(portable(resumed.checkpoint()), portable(control.checkpoint()));
});

test("native JSON continuation resumes productive review interrupted by a meeting", () => {
  const book = structuredClone(C.playbooks.find(candidate => candidate.id === "town.review"));
  const rule = book.contributes.at(-1).rule;
  rule.model = { version: 1, preferenceOffset: [[-1, 50], [1, 50]], startDelayMinutes: [[0, 50], [1, 50]],
    workMinutes: [[210, 50], [211, 50]], ...(rule.model.outcome && { outcome: rule.model.outcome }) };
  const data = { ...C.emptyCity("sample/review"), people: [{ id: "a", avatar: "ducky" }],
    pulls: [{ id: "p", author: "copilot", checks: "success" }] };
  const game = { step: 1 / 72, seed: "dispatch-save", simulation: {
    setupMinutes: 0, manualMinutes: 0, meetings: [{ start: 720, minutes: 20 }], focusMinutes: 1,
    developers: { a: { skills: { ui: 80 } } },
  } };
  const start = () => {
    const world = C.createWorld(data, game);
    world.playbooks.enable(book, ["a"]);
    return world;
  };
  const control = start(), checkpointed = start();
  for (let i = 0; i < 181; i++) { control.step(); checkpointed.step(); }

  const cut = clone(checkpointed.checkpoint());
  const job = cut.domains.playbooks.jobs.find(([, row]) => row.action === "review" && row.target === "p")?.[1];
  assert.ok(job?.productiveSeconds > 0 && job.units > 0);
  assert.equal(job.phase, "working");
  assert.equal(checkpointed.playbooks.status("a").doing.phase, "interrupted");
  assert.equal(checkpointed.playbooks.status("a").paused, "In a meeting");
  const resumed = C.createWorld(null, game, { checkpoint: cut });
  assert.deepEqual(portable(resumed.checkpoint()), cut);

  for (let i = 0; i < 21; i++) { control.step(); resumed.step(); }
  for (const world of [control, resumed]) {
    const continued = world.playbooks.save().jobs.find(([, row]) => row.action === "review" && row.target === "p")?.[1];
    assert.ok(continued?.productiveSeconds > job.productiveSeconds && continued.units < job.units);
    assert.equal(world.playbooks.status("a").doing.phase, "working");
  }
  assert.deepEqual(portable(resumed.checkpoint()), portable(control.checkpoint()));
  for (let i = 0; i < 230; i++) { control.step(); resumed.step(); }
  assert.deepEqual(portable(resumed.checkpoint()), portable(control.checkpoint()));
  assert.deepEqual(control.errors, []);
  assert.deepEqual(resumed.errors, []);
});

test("native JSON continuation retains a pending organizational decision", () => {
  const { data, game, playbooks } = changeTown(101);
  game.simulation.deliberation = {
    id: "rfc", target: "identity", objective: "String IDs", requireDecision: true,
    actors: [{ id: "ada", role: "maintainer", priors: { cli: .1 }, horizon: 0 },
      { id: "bea", role: "architect", priors: { cli: .9 }, horizon: 3 },
      { id: "cam", role: "developer" }],
    authority: "ada", expert: "bea", leader: "cam", owners: ["bea"],
    claims: [{ id: "cli", text: "The CLI uses numeric IDs", kind: "dependency", truth: true }],
    events: [{ author: "ada", kind: "proposal", proposal: {
      id: "adapter", action: "adapter", cost: 30, maintenance: 2, benefit: 100, assumptions: ["cli"],
    } }],
  };
  const start = () => {
    const world = C.createWorld(data, game);
    for (const book of playbooks) world.playbooks.enable(book.manifest, book.developers);
    world.playbooks.discuss("vote", { choice: "adapter" });
    return world;
  };
  const control = start(), checkpointed = start();
  const cut = clone(checkpointed.checkpoint());
  const discussion = cut.domains.playbooks.discussion;
  assert.equal(discussion.target, "identity");
  assert.equal(discussion.config.requireDecision, true);
  assert.equal(discussion.state, "discussion");
  assert.equal(discussion.records.length, 0);
  const vote = discussion.events.find(event => event.kind === "commitment" && event.choice === "adapter");
  assert.ok(vote && discussion.pending.some(message => message.id === vote.id));
  const resumed = C.createWorld(null, game, { checkpoint: cut });
  assert.deepEqual(portable(resumed.checkpoint()), cut);

  for (const world of [control, resumed]) {
    world.step();
    assert.equal(world.playbooks.save().jobs.length, 0, "work remains gated before a decision");
    assert.ok(world.playbooks.status("ada").rejected.some(item =>
      item.target === "identity" && item.reason === "Awaiting organizational decision"));
    assert.equal(world.playbooks.discuss("record").choice, "adapter");
    for (let i = 0; i < 260; i++) world.step();
    assert.deepEqual(world.errors, []);
    assert.equal(world.playbooks.architectureReport().history[0].approach, "adapter");
    assert.ok(world.playbooks.snapshot().stats.reviews > 0);
    assert.equal(world.playbooks.discussion().state, "evaluated");
  }
  assert.deepEqual(portable(resumed.checkpoint()), portable(control.checkpoint()));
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
