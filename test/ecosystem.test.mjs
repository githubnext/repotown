import assert from "node:assert/strict";
import { test } from "node:test";
import example from "../public/ecosystem-example.json" with { type: "json" };
import C from "../src/engine/index.js";
import { createEcosystem } from "../src/engine/ecosystem/simulation.js";
import { generateEcosystem } from "../src/engine/ecosystem/network.js";
import { autosave, saveOf } from "../src/engine/picker.js";

const graph = example.game.simulation.ecosystem;
const ferry = e => e.view().repositories[1];
const tick = (worlds, minute) => {
  while (worlds[0].ecosystem.now < minute) for (const world of worlds) world.step();
};
const site = "port/ferry";
const dep = (name, range = "^1") => ({ name, range });
const pkg = name => ({ name, versions: [{ version: "1.0.0" }] });
function consumer(names, policy = {}) {
  return { repositories: [{ name: site, dependencies: names.map(name => dep(name)),
    policy: { mode: "automated", autoMerge: true, autoDeploy: true, ...policy } }], packages: names.map(pkg) };
}
const state = e => e.view().repositories[0];
const restore = (save, game) => C.createWorld(save.data, game, { ecosystemState: save.ecosystem, playbookState: save.playbooks });

test("one portfolio clock advances alongside a release and repair across three islands", () => {
  const portfolio = { ...C.migrationPortfolio(), framesPerSlot: 15 };
  const home = C.createWorld(example.data, { ...example.game, portfolio });
  const neighbors = example.neighbors.map(n => C.createWorld(n.data, n.game, { ecosystem: home.ecosystem }));
  home.release({ tag: "v1.0.1" }, "mona");
  tick([home, ...neighbors], 1080);
  const control = C.createPortfolio(portfolio);
  control.run(30);
  assert.deepEqual(home.portfolio.snapshot(), control.snapshot());
  const tickets = home.ecosystem.view().repositories.find(r => r.name === "port/tickets");
  assert.equal(tickets.deployed.find(edge => edge.name === "anchor").version, "1.0.2");
});

test("a build-only workflow on a triage board cannot complete fallback compatibility CI", () => {
  const w = C.createWorld({ ...example.neighbors[0].data,
    runs: [{ id: "ci", workflow: { on: ["pull_request"], jobs: ["build"] } }] }, example.game);
  w.playbooks.enable(C.playbooks[0], ["ducky"]);
  w.ecosystem.publish("anchor", { version: "1.0.1", capabilities: [] }, "owner");
  tick([w], 40);
  const [{ id, checks }] = C.toState(w.model).pulls;
  assert.equal(checks, "pending");
  assert(w.approve(id));
  assert.equal(w.merge(id), false);
  tick([w], 100);
  assert.equal(w.model.byId.get(id).checks, "failure");
  assert.equal(ferry(w.ecosystem).prs[0].state, "failed");
  assert(!w.ecosystem.view().history.some(h => h.type === "passed"));
});

test("a requested change blocks automatic acceptance of the same head", () => {
  const w = C.createWorld(example.neighbors[0].data, example.game);
  w.ecosystem.publish("anchor", { version: "1.0.1", capabilities: ["tie"] }, "owner");
  tick([w], 100);
  const [{ id }] = C.toState(w.model).pulls;
  assert(w.requestChanges(id));
  tick([w], 500);
  assert.equal(w.model.byId.get(id).review, "changes");
  assert.equal(w.ecosystem.metrics().merged, 0);
  assert(w.approve(id) && w.merge(id));
  assert.equal(ferry(w.ecosystem).installed[0].version, "1.0.1");
});

test("a fresh neighbor board reconnects pending checks and keeps a saved change request", async () => {
  const home = C.createWorld(example.data, example.game);
  const mount = w => C.createWorld(example.neighbors[0].data, example.neighbors[0].game, { ecosystem: w.ecosystem });
  mount(home);
  home.ecosystem.publish("anchor", { version: "1.0.1", capabilities: ["tie"] }, "owner");
  home.ecosystem.advanceTo(50);
  const resumed = restore(JSON.parse(JSON.stringify(saveOf(home))), home.game);
  const neighbor = mount(resumed);
  assert.equal(C.toState(neighbor.model).pulls[0].checks, "pending");
  resumed.ecosystem.advanceTo(100);
  const [{ id, checks }] = C.toState(neighbor.model).pulls;
  assert.equal(checks, "success");
  let saved;
  const store = autosave(resumed, { put: (_key, data) => { saved = data; } },
    { timer: { setTimeout: () => 1, clearTimeout() {} } });
  assert(neighbor.requestChanges(id));
  await store.flush();
  store.stop();
  const copy = restore(saved, home.game), board = mount(copy);
  copy.ecosystem.advanceTo(500);
  const [pull] = C.toState(board.model).pulls;
  assert.equal(pull.review, "changes");
  assert.equal(copy.ecosystem.metrics().merged, 0);
  assert(board.approve(pull.id) && board.merge(pull.id));
  assert.equal(copy.ecosystem.metrics().opened, 1);
  assert.equal(ferry(copy.ecosystem).installed[0].version, "1.0.1");
});

test("invalid release and child dependency channels cannot poison later calendar events", () => {
  const e = createEcosystem(consumer(["x"]));
  for (const fields of [{ channel: "not valid" }, { dependencies: [{ ...dep("x"), channel: "" }] }])
    assert.throws(() => e.publish("x", { version: "1.1.0", ...fields }, "owner"), /Invalid package channel/);
  assert(e.publish("x", { version: "1.1.0" }, "owner"));
  e.advanceTo(500);
  assert.equal(e.metrics().releases, 1);
  assert.equal(state(e).deployed[0].version, "1.1.0");
});

test("changing one member of a checked group does not discard the other updates", () => {
  for (const decision of ["pin", "ignore", "defer", "supersede"]) {
    const e = createEcosystem(consumer(["x", "y"], { group: true }));
    for (const name of ["x", "y"]) e.publish(name, { version: "1.1.0" }, "owner");
    e.advanceTo(15);
    assert.equal(state(e).open, 1);
    if (decision === "supersede") e.publish("x", { version: "1.2.0" }, "owner");
    else e.decide(site, decision, "x", "ducky");
    e.advanceTo(1500);
    assert.deepEqual(state(e).deployed.map(edge => edge.version), [decision === "supersede" ? "1.2.0" : "1.0.0", "1.1.0"], decision);
    assert.deepEqual(e.save().queue, []);
  }
});

test("defer cancels queued manual work without ignoring the next release", () => {
  const e = createEcosystem(consumer(["x"], { mode: "manual", manualReview: true }));
  e.publish("x", { version: "1.1.0" }, "owner");
  e.advanceTo(30);
  e.decide(site, "defer", "x", "ducky");
  e.advanceTo(600);
  assert.equal(e.metrics().opened, 0);
  e.publish("x", { version: "1.2.0" }, "owner");
  e.advanceTo(1200);
  assert.equal(state(e).deployed[0].version, "1.2.0");
});

test("a second merge during registry propagation reaches downstream consumers after a save", () => {
  const game = structuredClone(example.game), config = game.simulation.ecosystem;
  config.repositories[1].dependencies.push({ ...dep("rope"), requires: [] });
  config.packages.push({ name: "rope", repo: "port/anchor", versions: [{ version: "1.0.0", capabilities: [], dependencies: [] }] });
  const release = config.packages[1].versions[0];
  assert("dependencies" in release);
  release.dependencies.push({ ...dep("rope", "1.0.0"), requires: [] });
  const w = C.createWorld(example.neighbors[0].data, game);
  for (const name of ["anchor", "rope"]) w.ecosystem.publish(name, { version: "1.0.1", capabilities: ["tie"] }, "owner");
  w.ecosystem.advanceTo(160);
  for (const { id } of C.toState(w.model).pulls) assert(w.approve(id) && w.merge(id));
  const copy = restore(JSON.parse(JSON.stringify(saveOf(w))), game);
  copy.ecosystem.advanceTo(1600);
  const tickets = copy.ecosystem.view().repositories[2];
  assert.deepEqual(tickets.deployed.map(edge => edge.version), ["1.0.2", "1.0.1", "1.0.1"]);
  assert.deepEqual(copy.ecosystem.save().queue, []);
});

test("autosave sees Shipyard publication immediately, then graph-only edits and time", async () => {
  const w = C.createWorld(example.data, example.game), saves = [];
  const store = autosave(w, { put: (_key, data) => saves.push(data) }, { timer: { setTimeout: () => 1, clearTimeout() {} } });
  w.release({ tag: "v1.0.1" }, "mona");
  await store.flush();
  const copy = restore(saves[0], example.game);
  for (const world of [w, copy]) tick([world], 100);
  assert.equal(ferry(copy.ecosystem).prs[0].state, "failed");
  assert.deepEqual(copy.ecosystem.view(), w.ecosystem.view());
  await store.flush();
  assert.equal(saves[1].ecosystem.now, w.ecosystem.now);
  w.ecosystem.capacity(site, 90);
  await store.flush();
  await store.flush();
  assert.equal(saves.length, 3);
  assert.equal(saves[2].ecosystem.repositories[1].policy.capacity, 90);
  store.stop();
});

for (const queue of [false, true]) test(`independent ${queue ? "merge queue" : "same-tick"} landings preserve both locks and the production build`, () => {
  const names = ["a", "b"], ecosystem = consumer(names, { autoMerge: false });
  const data = { ...example.neighbors[0].data, deployments: [{ id: "site", environment: "production" }],
    runs: [{ id: "ci", workflow: { on: ["merge_group"], jobs: ["test"] } }] };
  const w = C.createWorld(data, { ...example.game, production: { baseline: 0, delay: 0 },
    simulation: { ecosystem, flakePercent: 0, ...(queue && { mergeQueue: { minMerge: 2, maxMerge: 2, fillMinutes: 20 } }) } });
  if (queue) w.playbooks.enable(C.playbooks[0], ["ducky"]);
  for (const name of names) w.ecosystem.publish(name, { version: "1.1.0" }, "owner");
  tick([w], 30);
  for (const { id } of C.toState(w.model).pulls) {
    assert(w.approve(id));
    assert(queue ? w.addToMergeQueue(id, w.queueStatus(id).H) : w.merge(id));
  }
  if (queue) {
    tick([w], 100);
    assert.equal(w.playbooks.snapshot().integration.stats.pushes, 1);
  }
  const saved = saveOf(w);
  assert.deepEqual(saved.data.pulls.map(p => p.state), ["merged", "merged"]);
  assert.deepEqual(saved.ecosystem.repositories[0].installed.map(e => e.version), ["1.1.0", "1.1.0"]);
  assert.equal(saved.ecosystem.repositories[0].prs.length, 0);
  tick([w], 600);
  assert.deepEqual(state(w.ecosystem).deployed.map(e => e.version), ["1.1.0", "1.1.0"]);
  assert.equal(w.ecosystem.metrics().opened, 2);
  assert.deepEqual(w.errors, []);
});

test("pin, withdrawal and additional disclosure revoke a checked update before a board or scheduled merge", () => {
  for (const action of ["pin", "withdrawn", "disclose"]) {
    const ecosystem = consumer(["x"]);
    const w = C.createWorld(example.neighbors[0].data, { simulation: { ecosystem } }), e = w.ecosystem;
    e.publish("x", { version: "1.1.0" }, "owner");
    if (action === "disclose") e.advisory({ name: "x", range: "1.0.0" });
    tick([w], 15);
    const [{ id, checks }] = C.toState(w.model).pulls;
    assert.equal(checks, "success");
    assert(w.approve(id));
    if (action === "pin") e.decide(site, action, "x", "ducky");
    else if (action === "withdrawn") e.status("x", action, "1.1.0");
    else e.advisory({ name: "x", range: "1.1.0" });
    tick([w], 20);
    assert.equal(w.merge(id), false);
    tick([w], 500);
    assert.equal(state(e).installed[0].version, "1.0.0");
    assert.equal(state(e).deployed[0].version, "1.0.0");
    if (action === "pin") assert.equal(state(e).dependencies[0].range, "1.0.0");
    if (action === "disclose") assert(state(e).blocked);
  }
});

test("delayed human work and constrained transitive updates assess the version they propose", () => {
  for (const manual of [false, true]) {
    const input = consumer([manual ? "x" : "parent"], manual ? { mode: "manual", manualReview: true } : {});
    if (!manual) {
      input.packages[0].versions[0].dependencies = [dep("x")];
      input.packages.push(pkg("x"));
    }
    const e = createEcosystem(input);
    if (manual) e.publish("x", { version: "1.0.1" }, "owner");
    else e.publish("x", { version: "2.0.0" }, "owner");
    e.advanceTo(30);
    e.publish("x", { version: "1.1.0", knownDefect: true }, "owner");
    e.advanceTo(1000);
    assert(e.view().history.some(h => h.type === "defer" && h.version === "1.1.0"));
    assert(!e.view().history.some(h => h.changes?.some(c => c.version === "1.1.0")));
    assert.equal(state(e).installed.at(-1).version, "1.0.0");
  }
});

test("security resolution selects a safe intermediate version and unrelated merges preserve exact-pin conflicts", () => {
  const input = consumer(["x", "y"], { mode: "security" });
  input.repositories[0].dependencies[1].range = "1.0.0";
  const e = createEcosystem(input);
  for (const version of ["1.1.0", "1.2.0"]) e.publish("x", { version }, "owner");
  e.advisory({ name: "x", range: "1.0.0 || 1.2.0" });
  e.advisory({ name: "y", range: "1.0.0" });
  e.advanceTo(500);
  assert.deepEqual(state(e).installed.map(edge => edge.version), ["1.1.0", "1.0.0"]);
  assert.deepEqual(state(e).liveAlerts, ["y"]);
  assert.deepEqual(state(e).conflicts, ["No mutually compatible remediation"]);
  assert.equal(e.metrics().blocked, 1);
});

test("pending and newly installed edges discover transitive fixes published before landing", () => {
  for (const advisory of [true, false]) {
    const input = consumer(["parent"]);
    input.packages.push(pkg("x"));
    const e = createEcosystem(input);
    e.publish("parent", { version: "1.1.0", dependencies: [dep("x")] }, "owner");
    e.advanceTo(20);
    if (advisory) e.advisory({ name: "x", range: "1.0.0" });
    e.advanceTo(40);
    e.publish("x", { version: "1.1.0" }, "owner");
    e.advanceTo(2000);
    assert.equal(state(e).deployed.find(edge => edge.name === "x")?.version, "1.1.0");
    assert.deepEqual(state(e).liveAlerts, []);
    assert.equal(state(e).blocked, false);
    assert.deepEqual(e.save().queue, []);
  }
});

test("Shipyard to downstream recovery crosses real PRs, reports, locks and distinct deployments", () => {
  const home = C.createWorld(example.data, example.game), e = home.ecosystem;
  const worlds = [home, ...example.neighbors.map(n => C.createWorld(n.data, n.game, { ecosystem: e }))];
  const consumer = worlds[1], pulls = () => C.toState(consumer.model).pulls;
  home.release({ tag: "v1.0.1" }, "mona");
  tick(worlds, 20);
  assert.equal(pulls().length, 0);
  assert.equal(e.view().packages[0].versions.length, 1);
  tick(worlds, 100);
  assert.equal(pulls()[0].checks, "failure");
  assert.equal(consumer.merge(pulls()[0].id), false);
  assert.equal(ferry(e).installed[0].version, "1.0.0");
  assert.equal(C.toState(home.model).issues.length, 0);
  tick(worlds, 180);
  assert.match(C.toState(home.model).issues[0].body, /port\/ferry.*requires tie/);
  tick(worlds, 710);
  assert.deepEqual(pulls().map(p => [p.state, p.checks]), [["closed", "failure"], ["merged", "success"]]);
  assert.equal(ferry(e).installed[0].version, "1.0.2");
  assert.equal(ferry(e).deployed[0].version, "1.0.0");
  tick(worlds, 1000);
  const { history, repositories } = e.view();
  assert.equal(repositories[2].deployed.find(edge => edge.depth === 2).version, "1.0.2");
  assert.equal(C.toState(worlds[2].model).dependencies[0].version, "1.0.1");
  for (const h of history.slice(1)) assert(history.some(prev => prev.id === h.parent && prev.at <= h.at));
  for (const w of worlds) assert.deepEqual(w.errors, []);
});

test("review playbooks use actual Actions runner slots and cannot approve away a contract failure", () => {
  const data = { ...example.neighbors[0].data, runs: [{ id: "ci", status: "success",
    workflow: { on: ["pull_request"], jobs: [{ id: "test", steps: ["test"] }] } }] };
  const world = C.createWorld(data, { ...example.game, simulation: { ecosystem: graph, runnerSlots: 1, flakePercent: 0 } });
  world.playbooks.enable(C.playbooks[1], ["ducky"]);
  world.ecosystem.publish("anchor", { version: "1.0.1", capabilities: [] }, "producer");
  tick([world], 7000);
  const pool = world.playbooks.save().pool.counts.pr;
  assert.equal(pool.failed, 1);
  assert.equal(pool.completed, 2);
  assert(pool.service > 0);
  assert.deepEqual(C.toState(world.model).pulls.map(p => p.state), ["closed", "merged"]);
  assert.equal(ferry(world.ecosystem).deployed[0].version, "1.0.2");
  assert.deepEqual(world.errors, []);
});

test("an assigned resident can report a red dependency pull without automatic feedback", () => {
  const config = structuredClone(graph);
  config.repositories[1].policy.report = false;
  const game = { ...example.game, cast: { ducky: "dependencyMaintainer" }, simulation: { ecosystem: config } };
  const w = C.createWorld(example.neighbors[0].data, game);
  w.ecosystem.publish("anchor", { version: "1.0.1", capabilities: [] }, "producer");
  tick([w], 120);
  assert.equal(w.ecosystem.metrics().issues, 0);
  tick([w], 500);
  const reports = w.ecosystem.view().history.filter(h => h.type === "reported");
  assert.deepEqual(reports.map(h => h.actor), ["Developer"]);
  assert.deepEqual(w.errors, []);
});

test("a hidden regression can escape testing, stall without upstream capacity, then recover on an explicit fix", () => {
  const config = structuredClone(graph);
  config.repositories[1].policy.coverage = 0;
  config.repositories[2].policy.coverage = 0;
  config.repositories[0].policy.capacity = 0;
  const e = createEcosystem(config);
  e.publish("anchor", { version: "1.0.1", capabilities: ["tie"], regression: true }, "producer");
  e.advanceTo(95);
  assert(!JSON.stringify(e.view()).includes("regression"));
  assert.equal(e.metrics().incidents, 0);
  const restored = createEcosystem(null, JSON.parse(JSON.stringify(e.save())));
  for (const sim of [e, restored]) {
    sim.advanceTo(1800);
    assert.equal(sim.metrics().incidents, 2);
    assert.equal(sim.metrics().issues, 1);
    assert.equal(sim.metrics().recovered, 0);
    sim.publish("anchor", { version: "1.0.2", capabilities: ["tie"], fix: true }, "contributor");
    sim.advanceTo(3000);
    assert.equal(sim.metrics().recovered, 2);
  }
  assert.deepEqual(restored.view(), e.view());
  assert.deepEqual(restored.metrics(), e.metrics());
});

test("delayed disclosure separates transitive and live risk; remediation respects exact constraints", () => {
  const config = structuredClone(graph);
  Object.assign(config.repositories[1].policy, { mode: "security", autoDeploy: false, republish: false });
  const e = createEcosystem(config);
  const advisory = { name: "anchor", range: "<1.0.1", discovery: 30, disclosure: 20 };
  e.advisory(advisory);
  e.advisory(advisory);
  e.advanceTo(49);
  assert.equal(e.metrics().exposed, 0);
  e.advanceTo(50);
  assert.equal(e.metrics().exposed, 2);
  assert.equal(e.view().history.filter(h => h.type === "disclosed").length, 1);
  e.publish("anchor", { version: "1.0.1", capabilities: ["tie"], fix: true }, "owner");
  e.advanceTo(500);
  assert.equal(e.metrics().exposed, 1);
  assert.equal(e.metrics().exposureMinutes, 900);
  assert.deepEqual(ferry(e).liveAlerts, ["anchor"]);
  assert(e.view().repositories[2].blocked);
  e.decide("port/ferry", "deploy", "anchor", "ducky");
  e.advanceTo(600);
  assert.deepEqual(ferry(e).liveAlerts, []);
  assert.equal(e.metrics().exposureMinutes, 1000);
});

test("unavailable registries, ignored updates and disabled automation leave installs untouched", () => {
  const config = structuredClone(graph);
  Object.assign(config.repositories[1].policy, { rules: [{ name: "anchor", ignore: "1.0.1" }] });
  const e = createEcosystem(config);
  e.registry("npm", false);
  const v = { version: "1.0.1" };
  assert.equal(e.publish("anchor", v, "owner"), false);
  e.registry("npm", true);
  assert.equal(e.publish("anchor", v, "owner"), true);
  assert.equal(e.publish("anchor", v, "owner"), false);
  e.advanceTo(1440);
  assert.equal(e.metrics().opened, 0);
  assert.equal(ferry(e).lag, 1);
  assert.throws(() => e.advanceTo(0), /backwards/);
  assert.equal(C.createWorld(example.data).ecosystem, null);
  assert.equal(C.createWorld(example.data, example.game, { live: true }).ecosystem, null);
});

test("an imported stale lock is discovered on startup but still needs review and a separate deployment", () => {
  const data = { repositories: [{ name: "org/site", dependencies: [{ name: "lib", range: "^1.0.0" }],
    lock: [{ from: null, name: "lib", version: "1.0.0" }], policy: { mode: "automated" } }],
    packages: [{ name: "lib", versions: [{ version: "1.0.0" }, { version: "1.0.1", at: -50 }] }] };
  const e = createEcosystem(data);
  e.advanceTo(60);
  assert.equal(e.metrics().opened, 1);
  assert.equal(e.metrics().merged, 0);
  const restored = createEcosystem(null, JSON.parse(JSON.stringify(e.save())));
  restored.decide("org/site", "merge", "lib", "reviewer");
  restored.advanceTo(600);
  const [site] = restored.view().repositories;
  assert.equal(site.installed[0].version, "1.0.1");
  assert.equal(site.deployed[0].version, "1.0.0");
  assert.equal(restored.metrics().opened, 1);
});

test("a cyclic shared dependency receives one update per consumer, with bounded retained history", () => {
  const config = generateEcosystem({ size: 10, topology: "cycle", distributions: { mode: "automated", kind: "runtime", range: "^1.0.0" } });
  for (const r of config.repositories) Object.assign(r.policy, { autoMerge: true, autoDeploy: true, republish: true });
  const e = createEcosystem(config);
  e.publish("pkg-0", { ...config.packages[0].versions[0], version: "1.0.1" }, "owner");
  e.advanceTo(10000);
  assert.equal(e.metrics().opened, 10);
  assert.equal(e.metrics().releases, 1);
  assert.deepEqual(e.save().queue, []);
  for (let i = 0; i < 2050; i++) e.capacity("org/repo-1", i);
  assert.equal(e.view().history.length, 2048);
});

test("a production freeze holds the deployed graph while a reviewed update reaches main", () => {
  const data = { ...example.neighbors[0].data, deployments: [{ id: "site", environment: "production" }] };
  const w = C.createWorld(data, { ...example.game, production: { baseline: 0, delay: 0 } });
  const e = w.ecosystem;
  w.freezeDeploys(true);
  e.publish("anchor", { version: "1.0.1", capabilities: ["tie"] }, "producer");
  tick([w], 600);
  assert.equal(ferry(e).installed[0].version, "1.0.1");
  assert.equal(ferry(e).deployed[0].version, "1.0.0");
  assert.throws(() => e.decide(data.name, "deploy", "anchor", "ducky"), /production deployment/);
  w.freezeDeploys(false);
  tick([w], 900);
  assert.equal(ferry(e).deployed[0].version, "1.0.1");
  assert.deepEqual(w.errors, []);
});

test("concurrent updates revalidate stale locks, preserve ignores and count downstream consumers once", () => {
  const config = structuredClone(graph);
  config.packages.push({ name: "ropes", repo: "port/anchor", versions: [{ version: "1.0.0", capabilities: [], dependencies: [] }] });
  config.repositories[1].dependencies.push({ name: "ropes", range: "^1.0.0", requires: [] });
  Object.assign(config.repositories[1].policy, { republish: false, rules: [{ name: "anchor", ignore: "1.0.2" }] });
  const e = createEcosystem(config);
  assert.equal(e.impact("port/anchor").consumers, 2);
  assert.equal(e.impact("port/anchor").obligations, 3);
  for (const version of ["1.0.1", "1.0.2"]) e.publish("anchor", { version, capabilities: ["tie"] }, "owner");
  e.publish("ropes", { version: "1.0.1" }, "owner");
  e.advanceTo(1200);
  assert(e.view().history.some(h => h.type === "rebased"));
  assert.deepEqual(ferry(e).installed.map(edge => edge.version), ["1.0.1", "1.0.1"]);
  assert.equal(e.metrics().merged, 2);
  assert.equal(e.metrics().open, 0);
});

test("temporary fork replaces a direct dock only after review and leaves the existing release intact", () => {
  const w = C.createWorld(example.neighbors[0].data, example.game);
  const e = w.ecosystem;
  e.status("anchor", "abandoned");
  assert.equal(e.decide("port/ferry", "fork", "anchor", "ducky", "fork-anchor"), true);
  assert.equal(ferry(e).dependencies[0].name, "anchor");
  tick([w], 800);
  assert.deepEqual(C.toState(w.model).dependencies.map(d => d.name), ["fork-anchor"]);
  assert.equal(e.metrics().replaced, 1);
  assert.equal(e.impact("port/anchor").consumers, 1);
  assert.equal(e.topology().cyclicComponents, 1);
  assert.equal(e.view().packages[0].status, "abandoned");
});

test("bounded evidence, explicit contributions and migration notes respect human capacity and survive a save", () => {
  const config = structuredClone(graph);
  config.repositories[1].policy.report = false;
  config.repositories[0].policy.repair = false;
  const e = createEcosystem(config);
  e.publish("anchor", { version: "1.0.1", capabilities: ["tie"], regression: true }, "producer");
  e.advanceTo(45);
  const visible = e.evidence("port/ferry", "anchor");
  assert.equal(visible.check, "checking");
  assert(!JSON.stringify(visible).includes("regression"));
  assert.equal(e.decide("port/ferry", "contribute", "anchor", "ducky"), false);
  e.advanceTo(100);
  assert.equal(e.decide("port/ferry", "contribute", "anchor", "ducky"), true);
  assert.equal(e.decide("port/ferry", "contribute", "anchor", "ducky"), false);
  e.advanceTo(400);
  assert.equal(e.metrics().contributions, 1);
  assert.equal(e.impact("port/anchor").supportRequests, 1);
  assert(e.decide("port/anchor", "document", "anchor", "mona", "Wait for the compatibility patch."));
  assert.equal(e.evidence("port/ferry", "anchor").guidance, undefined);
  const restored = createEcosystem(null, JSON.parse(JSON.stringify(e.save())));
  restored.advanceTo(600);
  assert.match(restored.evidence("port/ferry", "anchor").guidance, /compatibility patch/);
  assert(restored.decide("port/anchor", "repair", "anchor", "mona"));
  restored.advanceTo(1500);
  assert.equal(ferry(restored).deployed[0].version, "1.0.2");
});
