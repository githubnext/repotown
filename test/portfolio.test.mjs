import assert from "node:assert/strict";
import { test } from "node:test";
import town from "../src/engine/index.js";
import { temporalEvidence } from "../src/engine/provenance.js";
import { portfolioProvenance } from "../src/engine/portfolio.js";

const migration = () => town.createPortfolio(town.migrationPortfolio());
const change = (id, patch) => ({ org: "harbor", by: "devon", kind: "work", id, patch });
const item = (snapshot, id) => snapshot.work.find(w => w.id === id);

test("a portfolio closure applies after regional overrides without closing app installations", () => {
  const config = {
    startDate: "2026-12-21T14:00:00Z",
    closures: [{ start: "2026-12-21T14:00:00Z", end: "2026-12-21T16:00:00Z" }],
    organizations: [{ id: "org", members: ["a"], owners: ["a"], baseRole: "write", agents: 1 }],
    actors: [{ id: "a", workCalendar: town.regionalCalendar({ timeZone: "America/New_York", fromYear: 2026 }) },
      { id: "bot", kind: "app", installations: { app: "write" } }],
    repositories: [{ id: "app", org: "org", approvals: 1 }],
    work: [{ id: "change", repo: "app", actor: "bot", reviewers: ["a"], effort: 1 }],
  };
  const sim = town.createPortfolio(config);
  sim.run(2);
  assert.equal(sim.report().awaitingReview, 1);
  const copy = town.restorePortfolio(JSON.parse(JSON.stringify(sim.snapshot())));
  copy.run(2);
  sim.run(2);
  assert.deepEqual(copy.snapshot(), sim.snapshot());
  assert.equal(sim.snapshot().events.find(e => e.type === "approve").time, 2);
});

test("a release freeze pauses deployment without consuming the shared lane or repeating approval", () => {
  const config = {
    startDate: "2026-12-21T09:00:00Z", switchCost: 0,
    organizations: [{ id: "org", members: ["a", "b"], owners: ["a"], baseRole: "write", deployments: 1 }],
    actors: [{ id: "a" }, { id: "b" }],
    repositories: [{ id: "app", org: "org", approvals: 1, releaseCalendar: {
      absences: [{ start: "2026-12-21T12:00:00Z", end: "2026-12-21T13:30:00Z" }] } },
    { id: "lib", org: "org" }],
    work: [{ id: "change", repo: "app", actor: "a", reviewers: ["b"], effort: 1, deploy: 2 },
      { id: "other", repo: "lib", actor: "b", at: 2, effort: 1, deploy: 1 }],
  };
  const sim = town.createPortfolio(config);
  sim.run(4);
  const checkpoint = sim.snapshot();
  assert.equal(item(checkpoint, "change").deploy, 1);
  const pending = portfolioProvenance(checkpoint).find(e => e.type === "release-wait");
  assert.deepEqual(pending.temporal, { start: 3, end: 4, category: "change-restriction" });
  const copy = town.restorePortfolio(JSON.parse(JSON.stringify(checkpoint)));
  sim.run(2);
  copy.run(2);
  const state = sim.snapshot();
  assert.deepEqual(state, copy.snapshot());
  assert.equal(item(state, "change").releaseWait, 2);
  assert.deepEqual(state.events.filter(e => e.type === "deploy").map(e => [e.work, e.time]),
    [["change", 2], ["other", 3], ["change", 5]]);
  assert.equal(state.events.filter(e => e.type === "approve").length, 1);
  const rows = portfolioProvenance(state);
  const completion = rows.find(e => e.type === "complete" && e.subject === "change");
  assert.deepEqual(temporalEvidence(rows, completion.id).totals, { "change-restriction": 2 });
});

test("an explicit emergency release exemption bypasses only the deployment window", () => {
  const config = {
    startDate: "2026-12-21T09:00:00Z", switchCost: 0,
    organizations: [{ id: "org", members: ["a", "b"], owners: ["a"], baseRole: "write", deployments: 1 }],
    actors: [{ id: "a" }, { id: "b" }],
    repositories: [{ id: "app", org: "org", approvals: 1,
      releaseCalendar: { shifts: [{ day: 1, start: 540, end: 1020 }] } }],
    work: [{ id: "repair", repo: "app", actor: "a", reviewers: ["b"], effort: 1, incident: true, deploy: 1 },
      { id: "routine", repo: "app", actor: "b", reviewers: ["a"], effort: 1, deploy: 1 }],
  };
  const frozen = town.createPortfolio(config);
  const exempt = town.createPortfolio({ ...config, repositories: [{ ...config.repositories[0], emergencyRelease: true }] });
  frozen.run(8);
  exempt.run(8);
  const before = frozen.snapshot(), after = exempt.snapshot();
  assert.equal(before.events.filter(e => e.type === "deploy").length, 0);
  assert.deepEqual(after.events.filter(e => e.type === "deploy").map(e => e.work), ["repair"]);
  assert.equal(after.events.find(e => e.type === "deploy").exemption, "emergency");
  assert.equal(portfolioProvenance(after).find(e => e.type === "deploy").exemption, "emergency");
  assert.ok(after.events.some(e => e.type === "approve" && e.work === "repair"));
  assert.ok(item(after, "routine").releaseWait > 0);
  assert.equal(item(after, "repair").releaseWait ?? 0, 0);
  const resumed = town.restorePortfolio(JSON.parse(JSON.stringify(after)));
  exempt.run(20);
  resumed.run(20);
  assert.deepEqual(resumed.snapshot(), exempt.snapshot());
  assert.equal(item(exempt.snapshot(), "routine").phase, "done");
  const noApproval = town.createPortfolio({ ...config,
    repositories: [{ ...config.repositories[0], approvals: 2, emergencyRelease: true }] });
  noApproval.run(8);
  assert.equal(noApproval.snapshot().events.filter(e => e.type === "deploy").length, 0);
  assert.throws(() => town.createPortfolio({ ...config,
    repositories: [{ ...config.repositories[0], emergencyRelease: "yes" }] }), /Invalid emergency release policy/);
});

test("risk-dependent release windows require an explicit classification", () => {
  const config = {
    startDate: "2026-12-21T09:00:00Z", switchCost: 0,
    organizations: [{ id: "org", members: ["a", "b", "c"], owners: ["a"], baseRole: "write" }],
    actors: [{ id: "a" }, { id: "b" }, { id: "c" }],
    repositories: [{ id: "app", org: "org", releaseRiskThreshold: .25,
      releaseCalendar: { shifts: [{ day: 1, start: 540, end: 1020 }] } }],
    work: [{ id: "low", repo: "app", actor: "a", effort: 1, deploy: 1, releaseRisk: .25 },
      { id: "high", repo: "app", actor: "b", effort: 1, deploy: 1, releaseRisk: .26 },
      { id: "unknown", repo: "app", actor: "c", effort: 1, deploy: 1 }],
  };
  const sim = town.createPortfolio(config);
  sim.run(8);
  const state = sim.snapshot();
  assert.deepEqual(state.events.filter(e => e.type === "deploy").map(e => e.work), ["low"]);
  assert.equal(state.events.find(e => e.type === "deploy").exemption, "risk");
  assert.ok(item(state, "high").releaseWait > 0);
  assert.ok(item(state, "unknown").releaseWait > 0);
  assert.throws(() => town.createPortfolio({ ...config,
    repositories: [{ ...config.repositories[0], releaseRiskThreshold: 2 }] }), /Invalid release risk threshold/);
  assert.throws(() => town.createPortfolio({ ...config,
    work: [{ ...config.work[0], releaseRisk: -1 }] }), /Invalid release risk/);
});

test("a configured production operator gates deployment across the weekend", () => {
  const config = {
    startDate: "2026-12-18T16:00:00Z", switchCost: 0,
    organizations: [{ id: "org", members: ["owner", "operator"], owners: ["owner"], baseRole: "write", agents: 1 }],
    actors: [{ id: "owner" }, { id: "operator" }, { id: "bot", kind: "app", installations: { app: "write" } }],
    repositories: [{ id: "app", org: "org", deploymentOperators: ["operator"] }],
    work: [{ id: "release", repo: "app", actor: "bot", effort: 1, deploy: 1 }],
  };
  const sim = town.createPortfolio(config);
  sim.run(65);
  assert.equal(item(sim.snapshot(), "release").phase, "review");
  assert.equal(sim.snapshot().events.filter(e => e.type === "deploy").length, 0);
  const active = sim.activeWork();
  assert.deepEqual(active, [{ id: "release", repo: "app", phase: "review", deploy: 1 }]);
  const labor = sim.humanLabor();
  assert.equal(labor.spent, 0); // Only the app has worked.
  labor.spent = -1;
  assert.ok(sim.humanLabor().spent >= 0);
  active[0].phase = "done";
  assert.equal(item(sim.snapshot(), "release").phase, "review");
  const restored = town.restorePortfolio(JSON.parse(JSON.stringify(sim.snapshot())));
  sim.run(1);
  restored.run(1);
  assert.deepEqual(restored.snapshot(), sim.snapshot());
  const state = sim.snapshot();
  assert.equal(state.events.find(e => e.type === "deploy").actor, "operator");
  assert.equal(state.events.find(e => e.type === "deploy").time, 65);
  assert.equal(state.actors.find(a => a.id === "operator").spent, 1);
  assert.equal(sim.humanLabor().spent, 1);
  const rows = portfolioProvenance(state);
  const complete = rows.find(e => e.type === "complete" && e.subject === "release");
  assert.equal(temporalEvidence(rows, complete.id).totals.unstaffed, 64);
  const emergency = town.createPortfolio({ ...config,
    repositories: [{ ...config.repositories[0], emergencyRelease: true,
      releaseCalendar: { shifts: [{ day: 1, start: 540, end: 1020 }] } }],
    work: [{ ...config.work[0], incident: true }] });
  emergency.run(65);
  assert.equal(emergency.snapshot().events.filter(e => e.type === "deploy").length, 0);
  emergency.step();
  assert.equal(emergency.snapshot().events.find(e => e.type === "deploy").exemption, "emergency");
  assert.throws(() => town.createPortfolio({ ...config,
    repositories: [{ ...config.repositories[0], deploymentOperators: ["bot"] }] }), /must be human/);
});

test("production operators compete for time and require current repository authority", () => {
  const config = {
    startDate: "2026-12-21T09:00:00Z", switchCost: 0,
    organizations: [{ id: "org", members: ["owner", "operator"], owners: ["owner"], baseRole: "read", agents: 1 }],
    actors: [{ id: "owner" }, { id: "operator" }, { id: "bot", kind: "app", installations: { app: "write" } }],
    repositories: [{ id: "app", org: "org", deploymentOperators: ["operator"] }],
    work: [{ id: "release", repo: "app", actor: "bot", effort: 1, deploy: 1 }],
  };
  const sim = town.createPortfolio(config);
  sim.run(3);
  assert.equal(sim.snapshot().events.filter(e => e.type === "deploy").length, 0);
  sim.command({ org: "org", by: "owner", kind: "repository", id: "app", patch: { grants: { operator: "write" } } });
  sim.command({ org: "org", by: "owner", kind: "work", id: "routine", patch: {
    repo: "app", actor: "operator", effort: 2, at: 3,
  } });
  sim.run(4);
  const state = sim.snapshot(), rows = portfolioProvenance(state);
  const complete = rows.find(e => e.type === "complete" && e.subject === "release");
  const totals = temporalEvidence(rows, complete.id).totals;
  assert.equal(totals["missing-authority"], 2);
  assert.equal(totals.contention, 2);
  const operatorEvents = state.events.filter(e => e.actor === "operator" &&
    ["work", "deployment-operator"].includes(e.type));
  assert.equal(new Set(operatorEvents.map(e => e.time)).size, operatorEvents.length);
  assert.equal(state.actors.find(a => a.id === "operator").spent, operatorEvents.length);
  const operator = rows.find(e => e.type === "deployment-operator" && e.subject === "release");
  assert.ok(operator.parents.some(id => rows.find(e => e.id === id)?.type === "granted"));
});

test("a deferred human Actions offer reserves the operator's slot", () => {
  const sim = town.createPortfolio({
    startDate: "2026-12-21T09:00:00Z", switchCost: 0,
    organizations: [{ id: "org", members: ["operator"], owners: ["operator"], baseRole: "write",
      runners: 2, agents: 1, credits: 100 }],
    actors: [{ id: "operator" }, { id: "bot", kind: "app", installations: { app: "write" } }],
    repositories: [{ id: "app", org: "org", deploymentOperators: ["operator"] }],
    workflows: [{ id: "workflow", org: "org", actor: "operator" }],
    work: [{ id: "release", repo: "app", actor: "bot", effort: 1, deploy: 1 },
      { id: "task", repo: "app", actor: "operator", at: 1, effort: 1, workflow: "workflow" }],
  });
  sim.run(4);
  const state = sim.snapshot();
  const work = state.events.find(e => e.type === "work" && e.work === "task");
  const deploy = state.events.find(e => e.type === "deployment-operator" && e.work === "release");
  assert.equal(work.time, 1);
  assert.equal(deploy.time, 2);
  assert.equal(item(state, "release").operatorWait, 1);
  assert.equal(state.actors.find(a => a.id === "operator").spent, 2);
});

test("operator attempts consume time while Actions runners are busy", () => {
  const sim = town.createPortfolio({
    startDate: "2026-12-21T09:00:00Z", switchCost: 0,
    organizations: [{ id: "org", members: ["a", "operator"], owners: ["a"], baseRole: "write",
      runners: 1, agents: 1 }],
    actors: [{ id: "a" }, { id: "operator" }, { id: "bot", kind: "app", installations: { app: "write" } }],
    repositories: [{ id: "app", org: "org", deploymentOperators: ["operator"] }],
    work: [{ id: "build", repo: "app", actor: "a", effort: 1, ci: 2, priority: 20 },
      { id: "release", repo: "app", actor: "bot", effort: 1, deploy: 2 }],
  });
  sim.run(2);
  const checkpoint = sim.snapshot();
  const restored = town.restorePortfolio(JSON.parse(JSON.stringify(checkpoint)));
  sim.run(4);
  restored.run(4);
  const state = sim.snapshot();
  assert.deepEqual(restored.snapshot(), state);
  const attempts = state.events.filter(e => e.type === "deployment-operator" && e.work === "release");
  const deployments = state.events.filter(e => e.type === "deploy" && e.work === "release");
  assert.equal(attempts.length, 4);
  assert.equal(deployments.length, 2);
  assert.equal(item(state, "release").operatorWait, 2);
  assert.equal(state.actors.find(a => a.id === "operator").spent, attempts.length);
  const rows = portfolioProvenance(state);
  const complete = rows.find(e => e.type === "complete" && e.subject === "release");
  assert.equal(temporalEvidence(rows, complete.id).totals.contention, 2);
});

test("operator allocations distinguish routine and incident deployments", () => {
  const sim = town.createPortfolio({
    startDate: "2026-12-21T09:00:00Z", switchCost: 0,
    organizations: [{ id: "org", members: ["operator"], owners: ["operator"], baseRole: "write", agents: 2 }],
    actors: [{ id: "operator", strategy: "dedicated", allocation: { other: 1 } },
      { id: "bot", kind: "app", installations: { app: "write", other: "write" } }],
    repositories: [{ id: "app", org: "org", deploymentOperators: ["operator"] }, { id: "other", org: "org" }],
    work: [{ id: "routine", repo: "app", actor: "bot", effort: 1, deploy: 1 },
      { id: "repair", repo: "app", actor: "bot", effort: 1, deploy: 1, incident: true }],
  });
  sim.run(4);
  assert.deepEqual(sim.snapshot().events.filter(e => e.type === "deploy").map(e => e.work), ["repair"]);
  sim.command({ org: "org", by: "operator", kind: "actor", id: "operator", patch: { allocation: { app: 1 } } });
  sim.run(2);
  assert.equal(item(sim.snapshot(), "routine").phase, "done");
});

test("operators reconstruct context before deploying after switching repositories", () => {
  const sim = town.createPortfolio({
    startDate: "2026-12-21T09:00:00Z", switchCost: 2,
    organizations: [{ id: "org", members: ["operator"], owners: ["operator"], baseRole: "write", agents: 1 }],
    actors: [{ id: "operator" }, { id: "bot", kind: "app", installations: { app: "write" } }],
    repositories: [{ id: "app", org: "org", deploymentOperators: ["operator"] }, { id: "other", org: "org" }],
    work: [{ id: "release", repo: "app", actor: "bot", effort: 1, deploy: 1 },
      { id: "other-work", repo: "other", actor: "operator", effort: 1 }],
  });
  sim.run(5);
  const state = sim.snapshot();
  assert.deepEqual(state.events.filter(e => e.type === "reconstruct" && e.work === "release").map(e => e.time), [1, 2]);
  assert.equal(state.events.find(e => e.type === "deploy").time, 3);
  const rows = portfolioProvenance(state);
  const complete = rows.find(e => e.type === "complete" && e.subject === "release");
  assert.equal(temporalEvidence(rows, complete.id).totals.handoff, 2);
  assert.equal(state.actors.find(a => a.id === "operator").spent, 4);
});

test("idle jumps preserve every counter and wake for CI, reviewer shifts and intervening arrivals", () => {
  const config = {
    startDate: "2026-12-18T16:00:00Z",
    organizations: [{ id: "org", members: ["a", "b"], owners: ["a"], baseRole: "write", runners: 2, burst: 1 }],
    actors: [{ id: "a" }, { id: "b", workCalendar: { offsetMinutes: 120,
      transitions: [{ at: "2026-12-20T01:00:00Z", offsetMinutes: 60 }],
      absences: [{ start: "2026-12-21T08:00:00Z", end: "2026-12-21T09:30:00Z" }] } }],
    repositories: [{ id: "app", org: "org", approvals: 1 }],
    work: [
      { id: "pr", repo: "app", actor: "a", reviewers: ["b"], effort: 1, ci: 2 },
      { id: "dependent", repo: "app", actor: "b", reviewers: ["a"], effort: 1, needs: ["pr"] },
      { id: "weekend", repo: "app", actor: "a", reviewers: ["b"], effort: 3, at: 30 },
      { id: "later", repo: "app", actor: "b", reviewers: ["a"], effort: 1, at: 17520 },
    ],
  };
  const fast = town.createPortfolio(config), slow = town.createPortfolio(config);
  for (const end of [3, 30, 64, 65, 66, 99, 17520, 17600]) {
    fast.run(end - fast.time);
    while (slow.time < end) slow.step();
    assert.deepEqual(fast.snapshot(), slow.snapshot());
  }
  assert.equal(fast.snapshot().events.find(e => e.type === "approve").time, 66);
  assert.deepEqual(town.replayPortfolio(fast.snapshot()).snapshot(), slow.snapshot());
});
function conserved({ actors, events, pools, time }) {
  const services = events.filter(e => ["reconstruct", "work", "approve", "brief", "town-service"].includes(e.type));
  assert.equal(new Set(services.map(e => `${e.actor}:${e.time}`)).size, services.length);
  assert.equal(actors.reduce((sum, a) => sum + a.spent, 0), services.length);
  for (const p of pools) {
    assert.ok(p.service <= p.capacity);
    assert.equal(p.service, events.filter(e => e.pool === p.id && e.type === "ci").length);
  }
  for (const a of actors) {
    assert.ok(a.spent <= time);
    assert.equal(a.local.reduce((sum, r) => sum + r.spent, 0), a.spent);
  }
}

test("the incident preempts one specialist and consumes the same two runners as migration work", () => {
  const sim = migration();
  sim.run(40);
  const state = sim.snapshot();
  conserved(state);
  const builds = state.events.filter(e => e.type === "ci");
  assert.ok(builds.every(e => builds.filter(other => e.time === other.time).length <= 2));
  assert.ok(builds.some(e => e.work === "outage"));
  assert.ok(item(state, "schema").queue > 0);
  const specialist = state.events.filter(e => e.actor === "sam" && e.type === "work").map(e => e.work);
  assert.ok(specialist.indexOf("contract") < specialist.indexOf("outage") && specialist.lastIndexOf("contract") > specialist.indexOf("outage"));
  assert.ok(item(state, "adapter").blocked >= item(state, "contract").doneAt);
  assert.equal(state.events.filter(e => e.objective === "migration").length, 1);
  assert.equal(sim.report().value, 125);
});

test("local optimization and reassignment have measurable, different opportunity costs", () => {
  const base = migration(), local = migration(), moved = migration();
  local.command(change("cache", { priority: 9 }));
  moved.command(change("outage", { actor: "bea" }));
  for (const sim of [base, local, moved]) sim.run(33);
  assert.ok(item(local.snapshot(), "cache").doneAt < item(base.snapshot(), "cache").doneAt);
  assert.ok(local.report().value < base.report().value);
  assert.ok(item(moved.snapshot(), "schema").queue > item(base.snapshot(), "schema").queue);
});

test("JSON restore and command replay preserve event order across every migration boundary", () => {
  const sim = migration();
  sim.run(3);
  sim.command(change("cache", { priority: 9 }));
  assert.throws(() => sim.command({ ...change("contract", { actor: "alex" }), by: "alex" }), /Unauthorized/);
  for (let i = 0; i < 38; i++) {
    const checkpoint = JSON.parse(JSON.stringify(sim.snapshot()));
    const restored = town.restorePortfolio(checkpoint);
    restored.step();
    sim.step();
    assert.deepEqual(restored.snapshot(), sim.snapshot());
    assert.deepEqual(town.replayPortfolio(checkpoint).snapshot(), checkpoint);
  }
  const controller = new AbortController();
  controller.abort();
  assert.throws(() => sim.run(1, controller.signal), /abort/i);
  assert.equal(sim.time, 41);
  assert.throws(() => sim.run(Infinity), /length/);
});

test("one server clock advances all islands with or without subscribers", t => {
  const data = { name: "harbor/platform", host: false };
  const game = { portfolio: { ...town.migrationPortfolio(), framesPerSlot: 2 } };
  const server = town.createServer(data, game), other = town.createServer(data, game);
  t.after(() => { server.close(); other.close(); });
  const updates = [];
  server.watch({ clientId: "island" }, d => updates.push(d.portfolio));
  for (let i = 0; i < 12; i++) { server.step(); other.step(); }
  server.flush();
  assert.deepEqual(updates.at(-1), other.world.portfolio.report());
  assert.equal(updates.at(-1).time, 6);
  assert.deepEqual(server.world.snapshot().portfolio, other.world.snapshot().portfolio);
  assert.equal(town.createWorld(data).snapshot().portfolio, undefined);
});

test("only host-granted portfolio actions can run on a bound client and stale decisions abort", async t => {
  const server = town.createServer({ name: "harbor/platform", host: false }, { portfolio: town.migrationPortfolio() });
  t.after(() => server.close());
  const { port1, port2 } = new MessageChannel();
  const portfolioActions = { expedite: change("cache", { priority: 9 }) };
  server.serve(port2, { clientId: "manager", portfolioActions });
  const client = town.connect(port1, { id: "manager" });
  t.after(() => { client.close(); port1.close(); port2.close(); });
  await client.ready;
  await assert.rejects(client.portfolioAction("unknown"), { status: "PERMISSION_DENIED" });
  const result = await client.portfolioAction("expedite");
  await assert.rejects(client.portfolioAction("expedite"), { status: "ABORTED" });
  assert.equal(item(server.world.portfolio.snapshot(), "cache").priority, 9);
  server.flush();
  await assert.rejects(client.portfolioAction("unknown"), { status: "PERMISSION_DENIED" });
  assert.deepEqual(result, { events: client.portfolio.events });
  assert.equal(client.portfolio.time, 0);
});

test("AI-native maintenance uses installed apps, consumes credits and competes for runners", () => {
  const config = town.generatePortfolio({ seed: 1, archetype: "ai", repositories: 5, developers: 4, automation: 100 });
  const sim = town.createPortfolio(config);
  sim.run(80);
  const state = sim.snapshot();
  const delegated = state.work.filter(w => w.workflow);
  assert.equal(delegated.length, 10);
  assert.ok(delegated.every(w => w.actor === config.workflows[0].actor && w.paid));
  assert.ok(state.pools[0].spent > 0 && state.pools[0].wait > 0);
  conserved(state);
});

test("automation windows pause service without losing work, charging twice or bypassing human review", () => {
  const scenario = automationSchedule => ({
    startDate: "2026-12-25T16:00:00Z",
    actors: [{ id: "app", kind: "app", installations: { repo: "write" }, automationSchedule }, { id: "person" }],
    repositories: [{ id: "repo", grants: { person: "write" }, approvals: 1, credits: 1 }],
    work: [{ id: "task", actor: "app", repo: "repo", effort: 2, credits: 1, ci: 1, reviewers: ["person"] }],
  });
  const weekend = { shifts: [5, 6].map(day => ({ day, start: 0, end: 1440 })) };
  for (const [policy, expected] of [
    [{ mode: "window" }, [0, 65]], [{ mode: "outside" }, [1, 2]],
    [{ mode: "window", calendar: weekend }, [8, 9]], [{ mode: "review-capacity" }, [0, 65]],
  ]) {
    const sim = town.createPortfolio(scenario(policy));
    sim.run(2);
    const copy = town.restorePortfolio(JSON.parse(JSON.stringify(sim.snapshot())));
    sim.run(70);
    copy.run(70);
    const state = sim.snapshot();
    assert.deepEqual(copy.snapshot(), state);
    assert.deepEqual(town.replayPortfolio(state).snapshot(), state);
    assert.deepEqual(state.events.filter(e => e.type === "work").map(e => e.time), expected);
    assert.equal(state.pools[0].spent, 1);
    assert.equal(state.events.find(e => e.type === "ci").time, expected[1] + 1);
    assert.ok(state.events.find(e => e.type === "approve").time >= 65);
    assert.equal(item(state, "task").phase, "done");
    conserved(state);
  }
  const blocked = scenario({ mode: "review-capacity" });
  blocked.repositories[0].grants.person = "read";
  const sim = town.createPortfolio(blocked);
  sim.run(72);
  assert.equal(sim.snapshot().pools[0].spent, 0);
  assert.throws(() => town.definePortfolio(scenario({ mode: "invalid" })), /automationSchedule/);
  assert.throws(() => town.definePortfolio(scenario({ mode: "window", calendar: null })), /calendar/);
});

test("overlapping generated teams conserve actor, runner and payroll slots across seeds", () => {
  for (let seed = 0; seed < 15; seed++) {
    const config = town.generatePortfolio({ seed, archetype: "federated", repositories: 20, developers: 16 });
    for (const org of config.organizations) org.payroll = 12;
    const sim = town.createPortfolio(config);
    sim.run(32);
    const state = sim.snapshot();
    conserved(state);
    assert.ok(state.pools.every(p => p.payroll <= 12));
    assert.deepEqual(town.replayPortfolio(state).snapshot(), state);
  }
});

test("detailed failed tests stay red and cannot supply downstream evidence", () => {
  const config = town.migrationPortfolio();
  config.repositories[0].fidelity = "detailed";
  Object.assign(config.work[0], { actions: { on: ["pull_request"], jobs: ["test"] }, files: [{ build: true, test: false }] });
  const sim = town.createPortfolio(config);
  sim.run(48);
  const state = sim.snapshot();
  assert.equal(item(state, "contract").phase, "failed");
  assert.equal(item(state, "adapter").phase, "blocked");
  assert.ok(!state.delivered.includes("migration"));
});

test("a scheduled repair cannot start before its target actually fails on main", () => {
  const ticket = { repo: "app", actor: "devon", effort: 1, reviewers: ["kai"], product: true, deploy: 1 };
  const sim = town.createPortfolio({
    organizations: [{ id: "harbor", members: ["devon", "kai"], owners: ["devon"], baseRole: "write", runners: 1 }],
    actors: [{ id: "devon" }, { id: "kai" }],
    repositories: [{ id: "app", org: "harbor", fidelity: "detailed", approvals: 1 }],
    work: [{ ...ticket, id: "change", at: 6, mainTest: false },
      { ...ticket, id: "repair", repairsMain: "change", mainTest: true }],
  });
  sim.run(14);
  const { events, redMain } = sim.snapshot();
  const failure = events.find(e => e.type === "main-checks" && e.conclusion === "failure");
  assert.ok(events.find(e => e.type === "work" && e.work === "repair").time > failure.time);
  assert.deepEqual(events.filter(e => e.type === "deploy").map(e => e.work), ["repair"]);
  assert.equal(redMain, undefined);
});

test("a failed main test stops the whole product team until a fresh reviewed repair passes on main", () => {
  const members = ["devon", "kai", "mona", "ducky"];
  const ticket = { repo: "app", actor: "devon", effort: 1, reviewers: members, product: true, deploy: 1 };
  const sim = town.createPortfolio({
    organizations: [{ id: "harbor", members, owners: ["devon"], baseRole: "write", runners: 1 }],
    actors: members.map(id => ({ id })),
    repositories: [{ id: "app", org: "harbor", fidelity: "detailed", approvals: 1 }, { id: "other", org: "harbor" }],
    work: [{ ...ticket, id: "original", mainTest: false, priority: 3 },
      { id: "independent", repo: "other", at: 5, actor: "kai", product: true, effort: 1 },
      ...members.map(actor => ({ ...ticket, id: `feature-${actor}`, actor, effort: 20, mainTest: true }))],
  });
  sim.run(4);
  const red = sim.snapshot();
  assert.deepEqual(red.redMain, [["app", "original"]]);
  assert.equal(red.events.filter(e => e.type === "deploy").length, 0);
  assert.throws(() => sim.command({ kind: "retry", by: "devon", org: "harbor", id: "original" }), /new repair PR/);
  const copy = town.restorePortfolio(JSON.parse(JSON.stringify(red)));
  for (const world of [sim, copy]) {
    world.run(5);
    assert.equal(item(world.snapshot(), "independent").phase, "done");
    for (const actor of members) assert.equal(item(world.snapshot(), `feature-${actor}`).remaining,
      item(red, `feature-${actor}`).remaining);
    world.command(change("rejected", { ...ticket, repairsMain: "original", mainTest: true,
      files: [{ review: false }] }));
    world.run(4);
    assert.equal(item(world.snapshot(), "rejected").phase, "failed");
    assert.deepEqual(world.snapshot().redMain, red.redMain);
    world.command(change("repair", { ...ticket, repairsMain: "original", mainTest: true, ci: 1 }));
    world.run(10);
  }
  const state = sim.snapshot();
  assert.deepEqual(copy.snapshot(), state);
  assert.deepEqual(town.replayPortfolio(state).snapshot(), state);
  assert.throws(() => sim.command({ kind: "retry", by: "devon", org: "harbor", id: "original" }), /new repair PR/);
  const checks = state.events.filter(e => e.type === "main-checks");
  assert.deepEqual(checks.map(e => [e.work, e.conclusion]), [["original", "failure"], ["repair", "success"]]);
  assert.ok(state.events.some(e => e.type === "approve" && e.work === "repair" && e.actor !== ticket.actor));
  assert.equal(item(state, "repair").phase, "done");
  for (const actor of members) {
    const slots = state.events.filter(e => e.type === "work" && e.work === `feature-${actor}`);
    assert.ok(slots.some(e => e.time > checks[1].time));
    assert.ok(!slots.some(e => e.time > checks[0].time && e.time <= checks[1].time));
  }
});

test("rollback retracts value and invalidates downstream work without duplicating costs on replay", () => {
  const sim = migration();
  sim.run(40);
  sim.command({ by: "devon", org: "harbor", kind: "rollback", id: "contract" });
  const before = sim.snapshot();
  assert.deepEqual(new Set(before.delivered), new Set(["latency", "recovery"]));
  assert.equal(item(before, "activate").revision, 2);
  const other = town.restorePortfolio(JSON.parse(JSON.stringify(before)));
  sim.run(50);
  other.run(50);
  assert.deepEqual(sim.snapshot(), other.snapshot());
  assert.deepEqual(town.replayPortfolio(sim.snapshot()).snapshot(), sim.snapshot());
  const report = town.portfolioMetrics(sim.snapshot());
  assert.equal(report.value, 125);
  assert.equal(report.workforce.length, 4);
  assert.ok(report.congruence > 0 && report.congruence <= 1);
});

test("new towns require a grant and cross-town knowledge transfer consumes actual time", () => {
  const sim = migration();
  sim.run(40);
  const add = (kind, id, patch) => sim.command({ by: "devon", org: "harbor", kind, id, patch });
  add("repository", "docs", {});
  add("work", "handbook", { repo: "docs", actor: "sam", transferFrom: "platform", effort: 1 });
  sim.run(2);
  assert.equal(item(sim.snapshot(), "handbook").waiting, 2);
  add("team", "mentors", { members: ["sam"], grants: { docs: "write" } });
  sim.run(5);
  const state = sim.snapshot();
  assert.equal(item(state, "handbook").phase, "done");
  assert.ok(state.events.some(e => e.type === "transfer" && e.work === "handbook"));
  conserved(state);
  assert.deepEqual(town.replayPortfolio(state).snapshot(), state);
});

test("a budgeted manager sees arrived tasks only and replay needs no model", async () => {
  const config = town.migrationPortfolio();
  config.work.find(w => w.id === "client").reviewers = [];
  const sim = town.createPortfolio(config);
  sim.run(8);
  assert.throws(() => sim.management("sam", "harbor"), /Unauthorized/);
  let calls = 0;
  const manager = town.portfolioManager({ by: "devon", org: "harbor", threshold: 1, limits: { requests: 1 },
    provider: { input: 100, output: 10, pricing: { request: .01, question: 0, inputPerMillion: 0, outputPerMillion: 0 },
      choose({ evidence, choices }) {
        calls++;
        assert.ok(evidence.tasks.every(w => !("failed" in w) && !("files" in w) && w.phase !== "scheduled"));
        return { index: choices.findIndex(c => c.id === "client") };
      } } });
  assert.equal(await manager.decide(sim), true);
  assert.equal(await manager.decide(sim), false);
  sim.run(40);
  assert.equal(calls, 1);
  assert.equal(item(sim.snapshot(), "client").phase, "done");
  assert.deepEqual(town.replayPortfolio(sim.snapshot()).snapshot(), sim.snapshot());
});

test("a manager can form and staff a response team only after observed demand", async () => {
  const sim = migration();
  const manager = town.portfolioManager({ by: "devon", org: "harbor", threshold: 1, responses: [
    { repo: "application", phase: "ready", minimum: 1,
      change: { kind: "team", id: "support", patch: { members: ["alex", "bea"] }, transition: 2 } },
  ] });
  assert.equal(await manager.decide(sim), false);
  sim.run(3);
  assert.equal(await manager.decide(sim), true);
  const state = sim.snapshot();
  assert.equal(state.config.teams.at(-1).id, "support");
  assert.deepEqual(state.events.filter(e => e.type === "transition").map(e => e.actor), ["alex", "bea"]);
  assert.deepEqual(town.replayPortfolio(state).snapshot(), state);
});

test("credits, dedicated capacity and emergency reservations are not fungible", () => {
  const config = {
    organizations: [{ id: "org", runners: 2, credits: 3, emergency: 1 }],
    actors: ["a", "b", "c"].map(id => ({ id })),
    repositories: [{ id: "x", org: "org", reserved: 1, grants: { a: "write" } },
      { id: "y", org: "org", grants: { b: "write", c: "write" } }],
    work: [{ id: "p", actor: "a", repo: "x", effort: 1, ci: 2, credits: 3 },
      { id: "q", actor: "b", repo: "y", effort: 1, ci: 2, credits: 1 },
      { id: "r", actor: "c", repo: "y", effort: 1, ci: 2, incident: true },
      { id: "s", actor: "c", repo: "y", effort: 1, ci: 1 }],
  };
  const sim = town.createPortfolio(config);
  sim.run(6);
  const state = sim.snapshot();
  assert.equal(state.pools[0].spent, 3);
  assert.equal(state.pools[0].service, 4);
  assert.deepEqual(state.work.map(w => w.phase), ["done", "ready", "done", "queued"]);
  conserved(state);
});

test("Actions attempts share one quota across reserved, emergency and burst lanes and resume after a budget change", () => {
  const members = ["a", "b", "c", "d"];
  const sim = town.createPortfolio({
    organizations: [{ id: "org", runners: 2, emergency: 1, burst: 1, quota: 3,
      members, owners: ["a"], baseRole: "write" }],
    actors: members.map(id => ({ id })),
    repositories: [{ id: "lib", org: "org", reserved: 1 }, { id: "app", org: "org", fidelity: "aggregate", meanCI: 1 }],
    work: [
      { id: "library", repo: "lib", actor: "a", effort: 1, ci: 1 },
      { id: "routine", repo: "app", actor: "b", effort: 1, ci: 5 },
      { id: "urgent", repo: "app", actor: "c", effort: 1, ci: 5, priority: 10 },
      { id: "incident", repo: "app", actor: "d", effort: 1, ci: 5, incident: true },
    ],
  });
  sim.run(4);
  const checkpoint = sim.snapshot();
  const grants = checkpoint.events.filter(e => e.type === "ci");
  assert.deepEqual(Object.fromEntries(grants.map(e => [e.work, e.lane])),
    { library: "reserved:lib", incident: "emergency:org", urgent: "burst:org" });
  assert.equal(item(checkpoint, "routine").queue, 3);
  const restored = town.restorePortfolio(JSON.parse(JSON.stringify(checkpoint)));
  for (const s of [sim, restored]) {
    s.command({ kind: "organization", id: "org", org: "org", by: "a", patch: { quota: 4, burst: 0, runners: 3 } });
    s.run(2);
  }
  const state = sim.snapshot();
  assert.equal(item(state, "routine").phase, "done");
  assert.equal(state.actions.totals.service, 4);
  assert.equal(state.events.find(e => e.type === "ci" && e.work === "routine").lane, "shared:org");
  assert.deepEqual(restored.snapshot(), state);
  assert.deepEqual(town.replayPortfolio(state).snapshot(), state);
  conserved(state);
});

test("an incident takes the next free runner and invalidating a revision cancels its in-flight attempt", () => {
  const members = ["a", "b", "c"];
  const sim = town.createPortfolio({
    organizations: [{ id: "org", members, owners: ["a"], baseRole: "write", runners: 1 }],
    actors: members.map(id => ({ id })),
    repositories: [{ id: "app", org: "org" }],
    work: [
      { id: "first", repo: "app", actor: "a", effort: 1, ci: 1, priority: 3 },
      { id: "waiting", repo: "app", actor: "b", effort: 1, ci: 4, needs: ["first"], speculative: true },
      { id: "outage", repo: "app", actor: "c", effort: 2, ci: 1, incident: true },
    ],
  });
  sim.run(4);
  const before = sim.snapshot(), prior = item(before, "waiting").ciRun;
  assert.deepEqual(before.events.filter(e => e.type === "ci").map(e => e.work), ["first", "outage", "waiting"]);
  sim.command({ by: "a", org: "org", kind: "rollback", id: "first" });
  sim.run(10);
  const state = sim.snapshot(), runs = new Map(state.actions.runs);
  assert.equal(runs.get(prior).conclusion, "cancelled");
  assert.equal(runs.get(item(state, "waiting").ciRun).event.parent, prior);
  assert.equal(state.pools[0].runs.counts.pr.wasted, 1);
  assert.equal(item(state, "waiting").phase, "done");
  assert.deepEqual(town.replayPortfolio(state).snapshot(), state);
  conserved(state);
});

test("agentic workflow hours and approved deployments wait for CI without phantom charges or lost failures", () => {
  const sim = town.createPortfolio({
    seed: 1, organizations: [{ id: "org", runners: 1, members: ["a", "b"], owners: ["a"], baseRole: "write", credits: 100 }],
    actors: [{ id: "a" }, { id: "b" }, { id: "bot", kind: "app", installations: { app: "write" } }],
    repositories: [{ id: "app", org: "org" }],
    workflows: [{ id: "maintenance", org: "org", actor: "bot", failure: true }],
    work: [
      { id: "build", repo: "app", actor: "a", effort: 1, ci: 2, priority: 20 },
      { id: "release", repo: "app", actor: "b", effort: 1, deploy: 1, priority: 10 },
      { id: "patch", repo: "app", actor: "a", at: 1, effort: 1, workflow: "maintenance" },
    ],
  });
  sim.run(2);
  const checkpoint = sim.snapshot();
  assert.equal(checkpoint.pools[0].spent, 0);
  assert.equal(item(checkpoint, "patch").remaining, 1);
  assert.equal(item(checkpoint, "release").deploy, 1);
  const restored = town.restorePortfolio(JSON.parse(JSON.stringify(checkpoint)));
  sim.run(4);
  restored.run(4);
  const state = sim.snapshot();
  assert.deepEqual(state.events.filter(e => e.type === "ci").map(e => e.kind), ["pr", "pr", "deploy", "agent"]);
  assert.equal(item(state, "patch").phase, "failed");
  assert.equal(state.pools[0].runs.counts.agent.failed, 1);
  assert.equal(state.pools[0].spent, state.events.find(e => e.type === "work" && e.actor === "bot").credits);
  assert.deepEqual(restored.snapshot(), state);
  conserved(state);
});

test("native towns share one developer and release operational consumers only after native merges", () => {
  const members = ["ada", "bob"];
  const sim = town.createPortfolio({
    seed: 42, organizations: [{ id: "studio", members, owners: ["ada"], runners: 2, baseRole: "write" }],
    repositories: [...["lib", "api"].map(id => ({ id, org: "studio", fidelity: "detailed", reserved: 1, approvals: 1,
      town: { residents: members, simulation: { flakePercent: 0, conflictPercent: 0, meetings: [] } } })),
    { id: "app", org: "studio" }],
    actors: members.map(id => ({ id, focus: 4 })),
    work: [...["lib", "api"].map(repo => ({ id: `build-${repo}`, repo, actor: "ada", reviewers: ["bob"], effort: 1 })),
      { id: "use", repo: "app", actor: "ada", effort: 1, needs: ["build-lib", "build-api"] }],
    objectives: [{ id: "release", needs: ["use"], value: 7 }],
  });
  sim.run(4);
  const checkpoint = JSON.parse(JSON.stringify(sim.snapshot()));
  const resumed = town.restorePortfolio(checkpoint);
  sim.run(236);
  resumed.run(236);
  const state = sim.snapshot();
  conserved(state);
  assert.equal(sim.report().value, 7);
  assert.equal(state.actions.totals.service, 0, "the board's reservation is not charged again to the shared scheduler");
  assert.ok(state.events.some(e => e.type === "ci" && e.kind === "native" && e.lane === `reserved:${e.repo}` && e.seconds > 0));
  for (const repo of state.towns) {
    assert.equal(repo.data.pulls[0].state, "merged");
    assert.equal(repo.data.issues[0].state, "closed");
    assert.ok(repo.playbooks.pool.counts.pr.completed > 0);
    assert.ok(item(state, `build-${repo.id}`).doneAt < item(state, "use").doneAt);
  }
  assert.deepEqual(JSON.parse(JSON.stringify(resumed.snapshot())), JSON.parse(JSON.stringify(state)));
  assert.deepEqual(town.replayPortfolio(state).snapshot(), state);
});

test("one resident calendar gates native and operational work across the weekend and replays", () => {
  const members = ["ada", "bob"], startSecond = 4 * 86400 + 16 * 3600;
  const config = {
    seed: 42, startSecond, day: 24,
    organizations: [{ id: "studio", members, owners: ["ada"], runners: 2, baseRole: "write" }],
    actors: members.map(id => ({ id, workCalendar: {} })),
    repositories: [...["lib", "api"].map(id => ({ id, org: "studio", fidelity: "detailed", reserved: 1, approvals: 1,
      town: { residents: members, simulation: { flakePercent: 0, conflictPercent: 0, meetings: [] } } })),
    { id: "app", org: "studio" }],
    work: [...["lib", "api"].map(repo => ({ id: `build-${repo}`, repo, actor: "ada", reviewers: ["bob"], effort: 1 })),
      { id: "use", repo: "app", actor: "ada", effort: 8 }],
  };
  const sim = town.createPortfolio(config);
  sim.run(10);
  const resumed = town.restorePortfolio(JSON.parse(JSON.stringify(sim.snapshot())));
  sim.run(60);
  resumed.run(60);
  const state = sim.snapshot();
  conserved(state);
  assert.deepEqual(resumed.snapshot(), state);
  assert.deepEqual(town.replayPortfolio(state).snapshot(), state);
  const service = state.events.filter(e => ["work", "approve", "town-service", "reconstruct"].includes(e.type));
  assert.ok(service.some(e => e.time === 0));
  assert.ok(service.some(e => e.time >= 65));
  assert.ok(service.every(e => e.time === 0 || e.time >= 65), "human slots do not work through the weekend");
  assert.ok(state.towns.every(t => t.playbooks.now === startSecond + 70 * 3600));
});

test("native residents reject conflicting clocks and calendars unless an actor profile resolves the calendar", () => {
  const base = {
    organizations: [{ id: "studio", members: ["ada"], owners: ["ada"], runners: 2, baseRole: "write" }],
    actors: [{ id: "ada" }],
    repositories: ["lib", "api"].map(id => ({ id, org: "studio", fidelity: "detailed", reserved: 1,
      town: { residents: ["ada"], simulation: { meetings: [] } } })),
    work: [],
  };
  const differentClock = structuredClone(base);
  differentClock.repositories[0].town.simulation.startSecond = 4 * 86400;
  differentClock.repositories[1].town.simulation.startSecond = 5 * 86400;
  assert.throws(() => town.createPortfolio(differentClock), /different portfolio clock/);
  const extraRunner = structuredClone(base);
  extraRunner.repositories[0].town.simulation.actions = { pools: [{ id: "town", capacity: 1, burst: 1 }] };
  assert.throws(() => town.createPortfolio(extraRunner), /one reserved runner/);
  extraRunner.repositories[0].town.simulation.actions = { capacity: 2 };
  assert.throws(() => town.createPortfolio(extraRunner), /one reserved runner/);
  const differentCalendar = structuredClone(base);
  differentCalendar.repositories[0].town.simulation.calendar = { offsetMinutes: 60 };
  assert.throws(() => town.createPortfolio(differentCalendar), /Conflicting calendars/);
  differentCalendar.actors[0].workCalendar = { offsetMinutes: 120 };
  const sim = town.createPortfolio(differentCalendar);
  sim.run(2);
  assert.ok(sim.snapshot().towns.every(t => t.playbooks.config.developers.ada.calendar.offsetMinutes === 120));
  assert.deepEqual(town.restorePortfolio(JSON.parse(JSON.stringify(sim.snapshot()))).snapshot(), sim.snapshot());
});

test("only the configured on-call responder handles an off-shift incident", () => {
  const sim = town.createPortfolio({
    startSecond: 4 * 86400 + 17 * 3600, day: 24,
    organizations: [{ id: "org", members: ["a", "b"], owners: ["a"], baseRole: "write" }],
    actors: [{ id: "a", workCalendar: {} }, { id: "b", workCalendar: {} }],
    teams: [{ id: "ops", org: "org", members: ["a"] }],
    repositories: [{ id: "service", org: "org" }],
    work: [
      { id: "outage", repo: "service", actor: "a", effort: 2, incident: true, onCall: "ops" },
      { id: "planned", repo: "service", actor: "b", effort: 1 },
    ],
  });
  sim.run(4);
  const state = sim.snapshot();
  assert.ok(state.events.some(event => event.type === "work" && event.work === "outage" && event.actor === "a"));
  assert.ok(!state.events.some(event => event.type === "work" && event.work === "planned"));
  conserved(state);
});

test("a Sunday backup earns recovery on the next available shift, shared across repositories", () => {
  const config = {
    startDate: "2026-12-27T23:00:00Z", day: 24, switchCost: 0,
    organizations: [{ id: "org", members: ["a", "b"], owners: ["a"], baseRole: "write" }],
    actors: [{ id: "a", workCalendar: { absences: [{ start: "2026-12-27T23:30:00Z", end: "2026-12-28T02:00:00Z" }] } },
      { id: "b", compensatoryHours: 2 }],
    teams: [{ id: "ops", org: "org", members: ["a"] }, { id: "backup", org: "org", members: ["b"] }],
    repositories: [{ id: "service", org: "org" }, { id: "app", org: "org" }],
    work: [{ id: "outage", repo: "service", actor: "a", effort: 1, incident: true, onCall: "ops", secondaryOnCall: "backup" },
      { id: "planned", repo: "app", actor: "b", effort: 1 }],
  };
  const sim = town.createPortfolio(config);
  sim.run(11);
  const forecast = town.portfolioStaffing(sim.snapshot(), ["a", "b", "b"]);
  assert.deepEqual(forecast.coverage.slice(0, 3), [1, 2, 2]);
  assert.deepEqual(forecast.people[1].hours.slice(0, 2), ["rest", "available"]);
  assert.equal(forecast.people[1].scheduled, 1);
  const copy = town.restorePortfolio(JSON.parse(JSON.stringify(sim.snapshot())));
  sim.run(4);
  copy.run(4);
  const state = sim.snapshot();
  assert.deepEqual(copy.snapshot(), state);
  assert.deepEqual(town.replayPortfolio(state).snapshot(), state);
  assert.deepEqual(state.events.filter(e => e.type === "work").map(e => [e.work, e.actor, e.time]),
    [["outage", "b", 0], ["planned", "b", 12]]);
  assert.deepEqual(state.events.filter(e => e.type === "compensatory-rest").map(e => e.time), [10, 11]);
  const backup = town.portfolioMetrics(state).workforce.find(a => a.id === "b");
  assert.deepEqual([backup.afterHours, backup.compensatoryDue, backup.compensatoryTaken], [1, 0, 2]);
  conserved(state);
  const uncovered = town.createPortfolio({ ...config, work: [{ ...config.work[0], secondaryOnCall: undefined }] });
  uncovered.run(3);
  assert.equal(item(uncovered.snapshot(), "outage").remaining, 1);
});

test("a native repair returns to the author and resumes its review through the merge queue", () => {
  const members = ["a", "b"];
  const sim = town.createPortfolio({ seed: 42,
    organizations: [{ id: "o", members, owners: ["a"], baseRole: "write", runners: 1 }],
    actors: members.map(id => ({ id })),
    repositories: [{ id: "lib", org: "o", approvals: 1, reserved: 1, fidelity: "detailed",
      town: { residents: members, simulation: { mergeQueue: { autoEnter: true }, flakePercent: 0, conflictPercent: 0, meetings: [] } } }],
    work: [{ repo: "lib", id: "one", actor: "a", reviewers: ["b"], effort: 1 }],
  });
  const json = sim => JSON.parse(JSON.stringify(sim.snapshot()));
  sim.run(77);
  const resumed = town.restorePortfolio(json(sim));
  sim.run(163);
  resumed.run(163);
  const state = json(sim);
  assert.deepEqual(json(resumed), state);
  assert.equal(state.towns[0].playbooks.integration.stats.landed, 1);
  const repairs = state.towns[0].playbooks.trace.filter(e => e.type === "completed" && e.action === "repair");
  assert.ok(repairs.length > 0 && repairs.every(e => e.owner === "a"));
  assert.ok(state.events.some(e => e.type === "town-check" && e.kind === "group"));
});

test("native merge group eviction requires explicit owner re-entry and replays without free retries", () => {
  const members = ["ada", "bob"];
  const sim = town.createPortfolio({ seed: 42,
    organizations: [{ id: "studio", members, owners: ["ada"], baseRole: "write", runners: 1 }],
    actors: members.map(id => ({ id })),
    repositories: [{ id: "lib", org: "studio", approvals: 1, reserved: 1, fidelity: "detailed",
      town: { residents: members, simulation: { mergeQueue: { autoEnter: true }, flakePercent: 25, conflictPercent: 0, meetings: [] } } }],
    work: [{ repo: "lib", id: "interface", actor: "ada", reviewers: ["bob"], effort: 1 }],
  });
  sim.run(120);
  assert.equal(sim.snapshot().towns[0].playbooks.integration.stats.evictions.failure, 1);
  const change = { by: "ada", org: "studio", kind: "enqueue", id: "interface" };
  assert.throws(() => sim.command({ ...change, by: "bob" }), /Unauthorized/);
  sim.command(change);
  sim.run(12);
  const state = sim.snapshot();
  assert.equal(state.towns[0].playbooks.integration.stats.requested, 2);
  assert.deepEqual(town.replayPortfolio(state).snapshot(), state);
});

test("a native merge waits for current organization rules and resumes after a checkpoint", () => {
  const members = ["ada", "bob"];
  const sim = town.createPortfolio({
    seed: 42, organizations: [{ id: "studio", members, owners: ["ada"], runners: 1, baseRole: "write",
      rulesets: [{ checks: ["external"] }] }],
    repositories: [{ id: "lib", org: "studio", fidelity: "detailed", reserved: 1, approvals: 1,
      town: { residents: members, simulation: { flakePercent: 0, conflictPercent: 0, meetings: [] } } }],
    actors: members.map(id => ({ id })),
    work: [{ id: "build-lib", repo: "lib", actor: "ada", reviewers: ["bob"], effort: 1 }],
  });
  sim.run(120);
  const checkpoint = JSON.parse(JSON.stringify(sim.snapshot()));
  assert.equal(checkpoint.towns[0].data.pulls[0].state, "open");
  assert.equal(checkpoint.towns[0].data.pulls[0].review, "approved");
  const restored = town.restorePortfolio(checkpoint);
  restored.command({ by: "ada", org: "studio", kind: "organization", id: "studio", patch: { rulesets: [] } });
  restored.run(12);
  assert.equal(restored.snapshot().towns[0].data.pulls[0].state, "merged");
  assert.equal(restored.report().repositories[0].done, 1);
});

test("team membership and observed technical edges can favor different component placements", async () => {
  const members = ["owner", "dev"];
  const config = {
    organizations: [{ id: "org", owners: ["owner"], members, baseRole: "write" }],
    actors: members.map(id => ({ id })),
    teams: [{ id: "product", org: "org", members: ["dev"] }],
    repositories: [{ id: "app", org: "org", primaryTeam: "product" }, { id: "lib", org: "org" },
      { id: "old", org: "org" }],
    work: [{ id: "contract", repo: "lib", actor: "owner", effort: 3 },
      { id: "adapter", component: "client", repo: "old", placements: ["app", "lib"], moveCost: 2,
        actor: "dev", needs: ["contract"], effort: 1 }],
  };
  for (const [placement, expected] of [["fixed", "old"], ["team", "app"], ["dependencies", "lib"]]) {
    const sim = town.createPortfolio(config);
    sim.step();
    await town.portfolioManager({ by: "owner", org: "org", placement }).decide(sim);
    sim.run(12);
    const state = sim.snapshot();
    assert.equal(item(state, "adapter").repo, expected);
    assert.equal(state.actors.find(a => a.id === "dev").spent, placement === "fixed" ? 1 : 3);
    assert.equal(item(state, "adapter").phase, "done");
    assert.deepEqual(town.replayPortfolio(state).snapshot(), state);
    assert.throws(() => sim.command({ by: "owner", org: "org", kind: "place", id: "adapter", repo: "lib" }), /placement/);
  }
});

test("a detailed Actions DAG uses one global runner per active job and skips only dependents", () => {
  const sim = town.createPortfolio({
    actors: [{ id: "writer" }],
    repositories: [{ id: "lib", fidelity: "detailed", runners: 2, grants: { writer: "write" } }],
    work: [{ id: "compile", actor: "writer", repo: "lib", effort: 1, files: [{ build: false, test: true }],
      actions: { on: ["pull_request"], jobs: [
        { id: "build", steps: ["build"] }, { id: "lint", steps: ["checkout", "lint"] },
        { id: "test", needs: ["build"], steps: ["test"] },
      ] } }],
  });
  sim.run(2);
  assert.equal(sim.report().pools[0].busy, 2);
  const restored = town.restorePortfolio(sim.snapshot());
  sim.run(4);
  restored.run(4);
  const state = sim.snapshot();
  assert.deepEqual(restored.snapshot(), state);
  assert.deepEqual(state.work[0].jobs.map(j => j.phase), ["failure", "success", "skipped"]);
  assert.equal(state.pools[0].service, 3);
  assert.equal(state.pools[0].wait, 0, "pending needs are not waiting for a runner");
  const [run] = new Map(state.actions.runs).values();
  assert.deepEqual(state.work[0].jobs.map(j => j.key), run.jobs.map(j => j.key));
  assert.deepEqual(state.events.filter(e => e.type === "ci").map(e => e.step), ["build", "checkout", "lint"]);
  assert.equal(state.work[0].phase, "failed");
});

test("channel membership, repository access and agent opt-in are independent memory gates", () => {
  for (const allowed of [false, true]) {
    const base = town.migrationPortfolio();
    const robot = { id: "robot", kind: "app", installations: { application: "write", platform: "read" } };
    const config = { ...base, actors: [...base.actors, robot],
      channels: [{ ...base.channels[0], agents: allowed ? ["robot"] : [] }] };
    const task = config.work.find(w => w.id === "adapter");
    task.actor = "robot";
    const sim = town.createPortfolio(config);
    sim.run(40);
    const state = sim.snapshot();
    assert.equal(state.events.some(e => e.type === "read" && e.actor === "robot"), allowed);
    const platform = state.community.find(b => b.id === "platform");
    const sam = new Map(platform.actors).get("sam");
    assert.ok(state.actors.find(a => a.id === "sam").motivation > .7);
    assert.ok(sam.evidence.some(e => e.kind === "delivery" && e.good > 0));
    assert.ok(sam.edges.some(edge => edge.to === "devon"));
    assert.deepEqual(town.replayPortfolio(state).snapshot(), state);
  }
});

test("revoking a channel or source grant stops retrieval without removing local experience", () => {
  for (const [kind, id, patch] of [["channel", "contracts", { teams: ["core"] }],
    ["team", "engineering", { grants: { application: "read" } }]]) {
    const sim = migration();
    sim.run(16);
    sim.command({ by: "devon", org: "harbor", kind, id, patch });
    const restored = town.restorePortfolio(JSON.parse(JSON.stringify(sim.snapshot())));
    sim.run(24);
    restored.run(24);
    const state = sim.snapshot();
    assert.deepEqual(state.events.filter(e => e.type === "read").map(e => e.time), [15]);
    assert.deepEqual(restored.snapshot(), state);
    assert.deepEqual(town.replayPortfolio(state).snapshot(), state);
  }
});

test("live team changes replace offers, charge transition slots and still require permission and a willing playbook", () => {
  const sim = town.createPortfolio({
    organizations: [{ id: "org", members: ["a", "b"], owners: ["a"] }],
    actors: [{ id: "a", playbook: "offer = 0\npriority = event_priority" }, { id: "b" }],
    teams: [{ id: "ops", org: "org", members: ["a"], grants: { tools: "write" } }],
    repositories: [{ id: "tools", org: "org" }],
    work: [{ id: "rotate", actor: "a", repo: "tools", team: "ops", effort: 1 }],
  });
  sim.run(2);
  sim.command({ org: "org", by: "a", kind: "team", id: "ops", patch: { members: ["b"] }, transition: 2 });
  sim.run(4);
  const state = sim.snapshot();
  assert.equal(state.work[0].actor, "b");
  assert.equal(state.work[0].waiting, 4);
  assert.deepEqual(town.replayPortfolio(state).snapshot(), state);
});
