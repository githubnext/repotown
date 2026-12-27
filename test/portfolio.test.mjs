import assert from "node:assert/strict";
import { test } from "node:test";
import town from "../src/engine/index.js";

const migration = () => town.createPortfolio(town.migrationPortfolio());
const change = (id, patch) => ({ org: "harbor", by: "devon", kind: "work", id, patch });
const item = (snapshot, id) => snapshot.work.find(w => w.id === id);
function conserved({ actors, events, pools, time }) {
  const services = events.filter(e => ["reconstruct", "work", "approve", "brief"].includes(e.type));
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
