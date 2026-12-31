import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { build } from "../scripts/build.mjs";
import C from "../public/engine/city.js";
import * as D from "../src/engine/debug.js";
import * as I from "../src/engine/issues.js";
import * as L from "../src/engine/layout.js";
import * as P from "../src/engine/picker.js";
import * as Q from "../src/engine/query.js";
import { execute } from "../src/engine/ghql.js";
import { runLogText } from "../src/engine/run-log.js";
import { createCityDatabase, TABLES } from "../src/engine/minimap.js";
import { workDetails } from "../src/engine/playbooks/table.js";
import { validate } from "../src/engine/ui/manifest.js";
import repairDiagnostics from "../src/engine/ui/repair-diagnostics.json" with { type: "json" };
import { STRUCTURES } from "../src/engine/render/buildings.js";
import { buildLayer, descendantPaths, drawSignals, layerPaths } from "../src/engine/render/layers.js";
import { buffer, STRIDE } from "../src/engine/render/mesh.js";

const state = (extra = {}) => ({
  name: "octo-org/engine",
  issues: [{ id: "i1" }, { id: "i2" }, { id: "i3" }],
  pulls: [{ id: "p1", state: "open", size: 200 }],
  runs: [{ id: "r1", status: "running" }],
  people: [{ id: "m", avatar: "mona", visits: ["p1"] }, { id: "d", avatar: "ducky", visits: ["i1", "r1"] }],
  ...extra,
});
const run = (world, seconds) => { for (let i = 0; i < Math.round(seconds * 30); i++) world.step(); return world; };

test("Planetariums round-trip as town data and local edits survive repository polls", () => {
  const tile = { id: "sky", name: "Night sky", summary: "Review issues", contributes: [
    { id: "review", point: "picker.views", view: { heading: "Review", filter: { kind: "issue" } } },
  ] };
  const world = C.createWorld(state({ planetariums: [tile] }));
  const lot = world.plan.lots.get(tile.id);
  assert.ok(lot);
  const saved = C.toState(world.model);
  assert.deepEqual(saved.planetariums, [tile]);
  saved.planetariums[0].contributes[0].view.heading = "Triage";
  assert.equal(world.model.byId.get(tile.id).contributes[0].view.heading, "Review");
  world.setPlanetarium(saved.planetariums[0]);
  world.update(state());
  assert.deepEqual(C.toState(world.model).planetariums, saved.planetariums);
  assert.deepEqual(world.plan.lots.get(tile.id), lot);
  assert.throws(() => world.setPlanetarium({ ...tile, id: "i1" }), /occupied/);
  world.update(state({ name: "other/repo" }));
  assert.equal(world.model.byId.has(tile.id), false);
});

// Mirror the diagnostic page's import map for one isolated world, never the production module graph.
async function loadFixture() {
  const url = new URL("../src/engine/world.js?fixture", import.meta.url).href;
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL === url && specifier === "./games.js") return next(new URL("./fixtures/game.js", import.meta.url).href);
      return next(specifier);
    },
  });
  try {
    /** @type {typeof import("../src/engine/world.js")} */
    const fixture = await import(url);
    return fixture;
  } finally {
    hooks.deregister();
  }
}

const fixture = await loadFixture();

test("the public ESM entry and modules are up to date", () => {
  build({ check: true });
});

test("work queues transfer selected crates to agent factories only on accepted dispatch", () => {
  const data = { ...state(), agents: [{ id: "triage", engine: "copilot" }],
    queues: [{ id: "inbox", agent: "triage", items: [{ id: "a", target: "i1" }, { id: "b", target: "i2" }] },
      { id: "later", items: [{ id: "a" }] }] };
  const world = C.createWorld(data, { map: { grid: "qH" } });
  const pool = () => world.model.byId.get("inbox");
  const dispatches = [];
  for (const event of ["workflow:triggered", "queue:dispatched", "workflow:started"])
    world.on(event, e => dispatches.push(e.runId));
  const lot = world.plan.lots.get("inbox");
  assert.equal(lot.bx, -1);
  assert.deepEqual(C.defineMap({ grid: "qH", pins: { q: "i1" } }).pinned.get("-1,0"), ["i1"]);
  assert.equal(world.dispatchWork("inbox", "b"), true);
  assert.equal(world.dispatchWork("inbox", "b"), false);
  world.step();
  assert.equal(world.workflowStatus("triage").target, "i2");
  world.step();
  assert.ok(Number.isSafeInteger(dispatches[0]));
  assert.deepEqual(dispatches, Array(3).fill(dispatches[0]));
  for (let i = 0; i < 3; i++) assert.ok(world.dispatch("triage"));
  assert.equal(world.dispatchWork("inbox", "a"), false);
  assert.deepEqual(pool().items.map(i => i.id), ["a"]);
  assert.ok(world.cancelWork("inbox", "a"));
  assert.equal(world.cancelWork("inbox", "a"), false);
  assert.equal(pool().state, "empty");
  assert.equal(world.model.byId.get("later").count, 1);
  assert.equal(world.workflowStatus("triage").queued, 3);
  assert.deepEqual(world.plan.lots.get("inbox"), lot);
  assert.equal(data.queues[0].items.length, 2);
  assert.throws(() => C.normalize({ queues: [{ id: "q", items: [{ id: 1 }, { id: "1" }] }] }), /duplicate item/);
  assert.throws(() => C.normalize({ queues: [{ id: "q", items: [{ id: "a", target: "missing" }] }] }), /target references unknown/);
  assert.throws(() => C.createWorld(data, undefined, { live: true }).cancelWork("inbox", "a"), /live city/);
});

test("map grids zone districts, reserve terrain and report bad tiles", () => {
  const map = C.defineMap({ grid: `
    ~~~~
    *Hii
    ..pp
  `, districts: { issue: "Bugs" } });
  const plan = C.layout(state(), null, map);
  for (const id of ["i1", "i2", "i3"]) assert.equal(plan.blocks.get(`${plan.lots.get(id).bx},${plan.lots.get(id).bz}`).kind, "issue");
  for (const [key] of map.terrain) assert.equal(plan.blocks.has(key), false, `terrain block ${key} stays unbuilt`);
  assert.equal(plan.terrain.get("0,-1"), "water");
  assert.equal(plan.terrain.get("-1,0"), "park");
  assert.ok(plan.bounds.minBz <= -1 && plan.bounds.maxBx >= 2);
  assert.equal(plan.map.districts.issue, "Bugs");
  // A relayout keeps the map and the lots.
  const next = C.layout({ ...state(), issues: [...state().issues, { id: "i4" }] }, plan);
  assert.equal(next.map, plan.map);
  assert.deepEqual(next.lots.get("i1"), plan.lots.get("i1"));
  assert.throws(() => C.defineMap({ grid: "..\n.." }), /exactly one town hall cell \(H\)/);
  assert.throws(() => C.defineMap({ grid: "HH" }), /exactly one town hall cell/);
  assert.throws(() => C.defineMap({ grid: "H?" }), /row 1 column 2 has unknown tile "\?"/);
  assert.throws(() => C.defineMap({ legend: { x: "lava" } }), /map.legend "x" is "lava"/);
});

test("worlds step deterministically from a seed", () => {
  const a = run(C.createWorld(state(), { seed: 7 }), 6), b = run(C.createWorld(state(), { seed: 7 }), 6);
  assert.deepEqual(a.snapshot(), b.snapshot());
  assert.equal(a.frame, 180);
  assert.ok(a.npcs.every(n => Number.isFinite(n.x) && Number.isFinite(n.z)));
  assert.notDeepEqual(run(C.createWorld(state(), { seed: 8 }), 6).snapshot().npcs, a.snapshot().npcs);
  // advance() runs fixed steps, caps a long frame and reports the interpolation alpha.
  const w = C.createWorld(state(), { step: 0.1 });
  assert.ok(Math.abs(w.advance(0.25) - 0.5) < 1e-9);
  assert.equal(w.frame, 2);
  w.advance(60);
  assert.ok(w.frame <= 10, `a slow frame runs at most 8 steps, ran ${w.frame}`);
});

test("a shared game seed gives each owner/repo a reproducible random stream", () => {
  const game = C.defineGame({ seed: 0 });
  const town = name => C.createWorld({ name }, game);
  const draws = w => [w.random(), w.random(), w.random()];
  const first = town("one/shared"), replay = town("one/shared");
  const start = draws(first);
  assert.deepEqual(draws(replay), start);
  assert.deepEqual(draws(town("One/Shared")), start);
  assert.notDeepEqual(draws(town("two/shared")), start);
  assert.notDeepEqual(draws(town("one/other")), start);
  first.update({ name: "one/shared", stars: 1 });
  assert.deepEqual(draws(first), draws(replay));
  first.update({ name: "two/shared" });
  assert.deepEqual(draws(first), draws(town("two/shared")));
});

test("an unstaffed world keeps calendar event order and starts new work on the next tick", () => {
  const data = { name: "sample/library", people: [], host: false };
  const w = C.createWorld(data, { features: { clover: false } });
  const seen = [];
  w.on("economy:month", e => seen.push(["month", e.month, w.frame]));
  w.on("economy:day", e => seen.push(["day", e.day, w.frame]));
  run(w, C.economy.dayLength * C.economy.days);
  assert.equal(w.npcs.length, 0);
  assert.equal(w.economy().month, 1);
  w.step();
  assert.equal(w.economy().month, 2);
  assert.equal(seen.length, C.economy.days - 1);
  w.update({ ...data, issues: [{ id: "new" }], agents: [{ id: "triage", engine: "copilot", workflow: { on: "issues" } }],
    runs: [{ id: "build", status: "success" }] });
  assert.ok(w.dispatchRun("build"));
  w.step();
  assert.deepEqual(seen.slice(-2), [["month", 2, w.frame - 1], ["day", 1, w.frame - 1]]);
  assert.equal(w.workflowStatus("triage").target, "new");
  run(w, 1.5);
  assert.ok(w.runStatus("build").running);
  assert.deepEqual(w.errors, []);
});

test("portal travel keeps one active reviewer, local work and a restorable home roster", () => {
  const home = C.createWorld(state(), { cast: { m: "reviewer" } });
  const other = C.createWorld(state({ name: "octo-org/other", people: [], issues: [{ id: "portal" }] }));
  home.enablePortal(true);
  other.enablePortal(false);
  assert.notEqual(other.portal.id, "portal");
  assert.equal(home.teleport("m", other), null);
  assert.match(home.teleport("m", other), /unavailable/);
  home.fileIssue({ title: "While away" });
  assert.equal(home.npc("m"), null);
  assert.deepEqual(home.playbooks.roster(), ["d"]);
  const save = P.saveOf(home);
  assert.ok(C.createWorld(save.data).npc("m"));
  assert.ok(!Object.hasOwn(save.lots, home.portal.id));
  assert.equal(other.npc("m").z, other.plan.lots.get(other.portal.id).z);
  run(other, 30);
  assert.equal(other.resolve("p1").review, "approved");
  assert.notEqual(home.resolve("p1").review, "approved");
  assert.equal(other.teleport("m", home), null);
  assert.deepEqual(home.npc("m").person.visits, ["p1"]);
  assert.equal(other.npc("m"), null);
});

test("world feature switches filter kinds and relationships across updates without mutating input", () => {
  const data = state({
    features: [{ id: "feature" }],
    pulls: [{ id: "p1", feature: "feature", closes: "i1" }],
    dependencies: [{ id: "dep" }], releases: [{ id: "release", tag: "v1" }],
    flows: [{ from: "i1", to: "p1" }],
  });
  const original = C.normalize(data);
  const features = { features: false, issues: false, dependencies: false, releases: false, people: false, economy: false };
  const world = C.createWorld(original, { features, map: { grid: "H", ring: 0 } });
  for (const id of ["feature", "i1", "dep", "release", "m"]) assert.equal(world.model.byId.has(id), false, id);
  const pull = world.model.byId.get("p1");
  assert.equal(pull.feature, "");
  assert.equal(pull.closes, "");
  assert.equal(pull.stack.feature, "");
  assert.ok(world.plan.lots.has("p1"));
  assert.deepEqual(world.model.flows, []);
  assert.equal(world.plan.river, null);
  assert.equal(world.economy(), null);
  world.update(data);
  assert.equal(world.plan.river, null);
  assert.equal(world.model.byId.has("i1"), false);
  assert.equal(original.byId.get("p1").feature, "feature");
  assert.equal(original.byId.get("p1").closes, "i1");
  assert.equal(original.people.length, 2);
  for (const invalid of [[], false, { unknown: true }, { releases: 0 }]) {
    assert.throws(() => C.defineGame({ features: invalid }), /game.features/);
  }
});

test("automatic halls scale with enabled world features and explicit map sizes round-trip", () => {
  const hall = count => {
    const features = Object.fromEntries(Object.keys(C.features).map((key, i) => [key, i < count]));
    return C.createWorld({}, { features }).plan.lots.get(C.HALL).hall.name;
  };
  assert.deepEqual([5, 6, 10, 11].map(hall), ["Village Hall", "City Hall", "City Hall", "Capital"]);
  const map = C.mapInput(C.defineMap({ townHall: "village" }));
  const world = C.createWorld({}, { map });
  world.update({ issues: [{ id: "new" }] });
  assert.equal(world.plan.lots.get(C.HALL).hall.name, "Village Hall");
  assert.throws(() => C.defineMap({ townHall: "castle" }), /map.townHall/);
});

test("opt-in Town Hall growth follows commits and releases", () => {
  const map = C.mapInput(C.defineMap({ growTownHall: true }));
  assert.equal(map.growTownHall, true);
  const world = C.createWorld({ branch: { files: [] } }, { map });
  assert.equal(world.plan.lots.get(C.HALL).hall.name, "Village Hall");
  world.update({ branch: { files: [{ path: "main.tb", content: "game" }] } });
  assert.equal(world.plan.lots.get(C.HALL).hall.name, "City Hall");
  world.release({ tag: "v1.0" });
  assert.equal(world.plan.lots.get(C.HALL).hall.name, "Capital");
  assert.throws(() => C.defineMap({ townHall: "village", growTownHall: true }), /growTownHall/);
});

test("towns keep a tile on every side of Town Hall and only enabled waterfronts get a river", () => {
  for (const map of [{ grid: "H", ring: 0 }, { grid: "Hii", ring: 0 }]) {
    const world = C.createWorld({}, { map, features: { dependencies: false, releases: false } });
    const { minBx, maxBx, minBz, maxBz } = world.plan.bounds;
    assert.ok(minBx <= -1 && maxBx >= 1 && minBz <= -1 && maxBz >= 1);
    assert.equal(world.plan.river, null);
  }
  for (const features of [{ dependencies: true, releases: false }, { dependencies: false, releases: true }, {}]) {
    assert.ok(C.createWorld({}, { features }).plan.river);
  }
});

test("workflows do not create disabled buildings or ship memory to a disabled data center", () => {
  const world = C.createWorld({
    agents: [{ id: "factory", engine: "copilot", workflow: { on: "workflow_dispatch", tools: ["repo-memory"], outputs: ["create-issue", "create-pull-request"] } }],
  }, { features: { issues: false, pulls: false, memories: false }, economy: false });
  assert.ok(world.dispatch("factory"));
  run(world, 12);
  assert.deepEqual(world.model.entities.map(e => e.kind), ["hall", "agent"]);
  assert.deepEqual(world.errors, []);
  assert.equal(world.npcs.length, 0);
});

test("built-in scripts react to events and data changes", () => {
  const world = C.createWorld(state(), { game: "greet", cast: { d: "reviewer" } });
  world.emit("wave", { client: "Mona" });
  world.update(state({ pulls: [{ id: "p1", state: "merged", size: 200 }] }));
  world.step();
  assert.equal(world.npc("m").speech.text, "hi Mona");
  assert.equal(world.npc("d").speech.text, "Shipped!");
  run(world, 3);
  assert.equal(world.npc("m").speech, null, "speech expires");
});

test("a failing script stops only its NPC and is reported", () => {
  const world = fixture.createWorld(state(), { game: "fixture", cast: { m: "clumsy" } });
  const errors = [];
  world.on("npc:error", e => errors.push(e));
  run(world, 3);
  assert.equal(world.npc("m").error, "dropped the build");
  assert.deepEqual(errors.map(e => [e.id, e.script]), [["m", "clumsy"]]);
  assert.equal(world.errors.length, 1);
  assert.equal(world.npc("d").error, null);
  assert.ok(world.npcs.length === 2);
});

test("games and people validate script names", () => {
  assert.throws(() => C.defineGame({ defaultScript: "nope" }), /game.defaultScript "nope" is not defined/);
  assert.throws(() => C.createWorld(state({ people: [{ id: "m", avatar: "mona", script: "nope" }] })), /person m script "nope" is not defined/);
  const world = C.createWorld(state());
  assert.throws(() => world.update(state({ people: [{ id: "m", avatar: "mona", script: "nope" }] })), /person m script "nope" is not defined/);
  assert.throws(() => C.defineGame({ cast: { m: "nope" } }), /game.cast.m script "nope" is not defined/);
  const cast = C.createWorld(state(), { defaultScript: "idle", cast: { m: "wander" } });
  assert.deepEqual(cast.npcs.map(n => [n.id, n.script]), [["m", "wander"], ["d", "idle"]]);
  assert.deepEqual(C.scripts, ["patrol", "wander", "idle", "reviewer", "greeter", "developer", "coder", "agent", "guide", "stargazer", "dependencyMaintainer"]);
});

test("games are picked by id; game options never carry game code", () => {
  assert.deepEqual(C.games, ["town", "stroll", "greet", "build"]);
  assert.ok(!("registerGame" in C));
  assert.throws(() => C.defineGame("fixture"), /not a defined game/);
  assert.throws(() => C.defineGame({ defaultScript: "clumsy" }), /not defined/);
  const town = C.createWorld(state());
  assert.equal(town.game.id, "town");
  assert.deepEqual(town.npcs.map(n => n.script), ["patrol", "patrol"]);
  const stroll = C.createWorld(state(), "stroll");
  assert.deepEqual(stroll.npcs.map(n => n.script), ["wander", "wander"]);
  assert.equal(C.defineGame({ game: "greet", seed: 2, cast: { m: "idle" } }).defaultScript, "greeter");
  for (const [input, error] of [
    [{ scripts: { *mine() {} } }, /game.scripts is not supported: RepoTown never runs game code/],
    [{ systems: [() => {}] }, /game.systems is not supported/],
    ["https://example.com/game.js", /is not a defined game/],
    [{ game: "nope" }, /"nope" is not a defined game \(town, stroll, greet, build\)/],
    ["toString", /not a defined game/],
    [{ file: "game.js" }, /file is not a game option/],
    [{ cast: { m: () => {} } }, /game.cast.m script/],
    [{ defaultScript: function* () {} }, /game.defaultScript/],
    [{ onTick() {} }, /game.onTick is not a game option/],
    [() => ({}), /must be a game id/],
    [new (class Game {})(), /must be a game id/],
  ]) assert.throws(() => C.defineGame(input), error);
  // A validated game is read-only: there is no way to add a script after defineGame().
  const game = C.defineGame("town");
  assert.throws(() => { game.scripts.set = () => {}; }, TypeError);
  assert.equal(game.scripts.has("toString"), false);
  assert.equal(Object.isFrozen(game.cast), true);
});

test("world repository limits count the starting town and reject invalid counts", () => {
  assert.equal(C.createWorld(state(), { maxRepos: 1 }).game.maxRepos, 1);
  for (const maxRepos of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, Infinity, null, true, "3"]) {
    assert.throws(() => C.defineGame({ maxRepos }), /game\.maxRepos/);
  }
});

const linked = () => ({
  name: "octo-org/engine",
  branch: { name: "release/1.x" },
  issues: [{ id: "i1", number: 12 }, { id: "i2", number: 7, repo: "octo-org/docs" }, { id: "i3" }],
  pulls: [{ id: "p1", number: 13, closes: "#12" }, { id: "p2" }],
  runs: [{ id: "r1", number: 4242, for: "https://github.com/octo-org/engine/pull/13" }],
  people: [{ id: "m", avatar: "mona", visits: ["octo-org/docs#7"] }],
  flows: [{ from: "#12", to: "#13" }],
});

test("GitHub references link entities back to GitHub and resolve to buildings", () => {
  const m = C.normalize(linked());
  const url = id => m.byId.get(id).url;
  assert.equal(m.url, "https://github.com/octo-org/engine");
  assert.equal(url("i1"), "https://github.com/octo-org/engine/issues/12");
  assert.equal(url("i2"), "https://github.com/octo-org/docs/issues/7");
  assert.equal(url("p1"), "https://github.com/octo-org/engine/pull/13");
  assert.equal(url("r1"), "https://github.com/octo-org/engine/actions/runs/4242");
  assert.equal(url("branch"), "https://github.com/octo-org/engine/tree/release/1.x");
  assert.equal(url("i3"), "");
  assert.deepEqual([m.byId.get("i1").ref, m.byId.get("i2").ref], ["#12", "octo-org/docs#7"]);
  // References in closes, for, visits and flows resolve to ids.
  assert.equal(m.byId.get("p1").closes, "i1");
  assert.equal(m.byId.get("r1").for, "p1");
  assert.deepEqual(m.people[0].visits, ["i2"]);
  assert.deepEqual([m.flows[0].from, m.flows[0].to], ["i1", "p1"]);
  for (const [ref, id] of [["#13", "p1"], ["octo-org/engine#12", "i1"], ["https://github.com/octo-org/docs/issues/7", "i2"],
    ["https://github.com/octo-org/engine/actions/runs/4242", "r1"], ["https://github.com/octo-org/engine", "branch"], ["p2", "p2"]]) assert.equal(C.resolveRef(m, ref)?.id, id, ref);
  assert.equal(C.resolveRef(m, "#99"), null);
  // Every item leads back to GitHub: its own page, else the closest one.
  const link = (model, id) => C.linkOf(model, model.byId.get(id));
  assert.deepEqual(link(m, "p1"), { url: "https://github.com/octo-org/engine/pull/13", text: "#13", title: "#13", exact: true });
  assert.equal(link(m, "branch").text, "release/1.x");
  const titled = C.normalize({ ...linked(), features: [{ id: "f", title: 'Say "hi"' }], issues: [{ id: "i3", title: "Dark mode" }], pulls: [{ id: "p2", title: "Faster" }],
    runs: [{ id: "r2", name: "CI" }], agents: [{ id: "a", name: "Triage", engine: "copilot" }], people: [{ id: "m", avatar: "mona" }], flows: [] });
  const search = q => `https://github.com/search?type=issues&q=${encodeURIComponent(q)}`;
  assert.deepEqual(link(titled, "i3"), { url: search('repo:octo-org/engine is:issue "Dark mode"'), text: "Search", title: "a search for \u201CDark mode\u201D in octo-org/engine", exact: false });
  assert.equal(link(titled, "p2").url, search('repo:octo-org/engine is:pr "Faster"'));
  assert.equal(link(titled, "f").url, search('repo:octo-org/engine "Say hi"'));
  assert.equal(link(titled, "r2").url, "https://github.com/octo-org/engine/actions");
  assert.equal(link(titled, "a").url, "https://github.com/octo-org/engine/actions");
  assert.deepEqual(link(titled, "m"), { url: "https://github.com/octo-org/engine", text: "octo-org/engine", title: "octo-org/engine", exact: false });
  assert.equal(link(C.normalize({ ...linked(), host: false }), "i3"), null);
  assert.equal(link(C.normalize({ name: "Demo", issues: [{ id: "i" }] }), "i"), null);
  assert.equal(C.normalize({ ...linked(), host: "https://ghe.example.com/" }).byId.get("i1").url, "https://ghe.example.com/octo-org/engine/issues/12");
  assert.equal(C.normalize({ ...linked(), issues: [{ id: "i1", number: 12, url: "https://example.com/x" }], pulls: [], runs: [], flows: [], people: [] }).byId.get("i1").url, "https://example.com/x");
  assert.throws(() => C.normalize({ ...linked(), pulls: [{ id: "p1", number: 13, closes: "#99" }] }), /pull p1 closes references unknown issue #99/);
  assert.throws(() => C.normalize({ issues: [{ id: "a", number: 1 }, { id: "b", number: 1 }] }), /issue b and issue a are both #1/);
  assert.throws(() => C.normalize({ issues: [{ id: "a", number: 0 }] }), /number must be a positive integer/);
  assert.throws(() => C.normalize({ issues: [{ id: "a", repo: "nope" }] }), /repo must look like owner\/name/);
});

test("map pins reserve blocks for the GitHub items they name", () => {
  const map = C.defineMap({ grid: "1H2\n.3.", pins: { 1: "#13", 2: ["octo-org/docs#7", "#12", "#13"], 3: "#404" } });
  const plan = C.layout(linked(), null, map);
  const at = id => { const l = plan.lots.get(id); return `${l.bx},${l.bz}`; };
  assert.equal(at("p1"), "-1,0");
  assert.deepEqual([at("i2"), at("i1")], ["1,0", "1,0"]);
  assert.equal(plan.blocks.get("1,0").slots.filter(Boolean).length, 2, "a pin of another kind or an already pinned item is skipped");
  assert.notEqual(at("i3"), "1,0", "unpinned buildings never move into a pinned block");
  assert.notEqual(at("p2"), "-1,0");
  for (const l of plan.lots.values()) assert.notEqual(`${l.bx},${l.bz}`, "0,1", "an unresolved pin keeps its block empty");
  // Pins beat the previous layout.
  const moved = C.layout(linked(), C.layout(linked()), map);
  assert.equal(`${moved.lots.get("p1").bx},${moved.lots.get("p1").bz}`, "-1,0");
  assert.throws(() => C.defineMap({ grid: "H", pins: { i: "#1" } }), /map.pins "i" is already the issue tile/);
  assert.throws(() => C.defineMap({ grid: "H", pins: { 1: ["#1", "#2", "#3", "#4", "#5"] } }), /must name 1 to 4 references/);
});

test("fixture scripts resolve GitHub references, wait for events and react to changes", () => {
  const data = linked();
  data.people.push({ id: "d", avatar: "ducky", visits: [] });
  const world = fixture.createWorld(data, { game: "fixture", cast: { m: "courier", d: "watcher" } });
  const events = [];
  world.on("*", e => events.push(e.type === "npc:said" ? `said ${e.text}` : e.type));
  const m = world.npc("m");
  assert.equal(m.memory.got, "p1");
  assert.equal(m.walking, true);
  run(world, 30);
  assert.equal(m.lot, "i2");
  assert.equal(m.walking, false);
  assert.equal(m.speech, null);
  assert.ok(events.includes("npc:arrived") && events.indexOf("npc:arrived") < events.indexOf("said arrived true"));
  world.emit("bell", { loud: false });
  run(world, 0.2);
  assert.equal(m.memory.rang, undefined);
  world.emit("bell", { loud: true });
  run(world, 0.2);
  assert.equal(m.memory.rang, true);
  assert.ok(events.includes("done"));
  world.update({ ...data, pulls: [{ ...data.pulls[0], state: "merged" }, data.pulls[1]] });
  world.step();
  assert.deepEqual(world.npc("d").memory.change, ["p1", ["state", "debt"], "open"]);
});

test("workflows validate their trigger, tools and safe outputs and export gh-aw markdown", () => {
  assert.deepEqual({ ...C.defineWorkflow() }, { on: "workflow_dispatch", schedule: null, tools: [], outputs: ["add-comment"], prompt: "", maxAic: null, maxDailyAic: null,
    engine: null, model: "", reaction: null, stopAfter: "", timeoutMinutes: null, network: [], permissions: [], imports: [], memoryBranch: "" });
  const wf = C.defineWorkflow({ on: "issues", tools: ["github", "github"], outputs: ["add-labels", "add-comment"], prompt: "  Triage it.  " });
  assert.deepEqual(wf.tools, ["github"]);
  assert.equal(wf.prompt, "Triage it.");
  assert.ok(Object.isFrozen(wf));
  assert.throws(() => C.defineWorkflow({ on: "fork" }), /on.*issues/);
  assert.throws(() => C.defineWorkflow({ outputs: ["delete-repo"] }), /delete-repo/);
  assert.throws(() => C.defineWorkflow({ tools: "bash" }), /tools/);
  const model = C.normalize(state({ agents: [{ id: "triage", name: "Issue triage", engine: "copilot", workflow: wf }] }));
  const md = C.toMarkdown(model.byId.get("triage"));
  assert.match(md, /^---\non:\n {2}issues:\n {4}types: \[opened\]\n/);
  assert.match(md, /engine: copilot\n/);
  assert.match(md, /tools:\n {2}github:\n/);
  assert.match(md, /safe-outputs:\n {2}add-labels:\n {2}add-comment:\n---\n/);
  assert.match(md, /# Issue triage\n\nTriage it\.\n$/);
  // toState round-trips a normalized model.
  assert.deepEqual(C.normalize(C.toState(model)).byId.get("triage").workflow, wf);
});

test("workflows persist and export router levels and explicit model selections", () => {
  for (const model of ["router", "router/economy", "router/balanced", "router/robust", "copilot/gpt-5.3-codex?effort=high", "claude-sonnet-5"]) {
    const workflow = C.defineWorkflow({ model });
    const normalized = C.normalize(state({ agents: [{ id: "a", engine: "copilot", workflow }] }));
    assert.equal(C.normalize(C.toState(normalized)).byId.get("a").workflow.model, model);
    assert.match(C.toMarkdown(normalized.byId.get("a")), new RegExp(`^model: ${JSON.stringify(model).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "m"));
  }
  for (const model of [42, {}, "router/fast", "bad\nmodel", "${{ secrets.MODEL }}", "x".repeat(201)]) {
    assert.throws(() => C.defineWorkflow({ model }), /workflow.model/);
  }
  assert.doesNotMatch(C.toMarkdown({ engine: "copilot" }), /^model:/m);
});

test("Actions workflows validate jobs, steps and needs and export GitHub Actions YAML", () => {
  const def = C.defineActions();
  assert.deepEqual(def.on, ["push", "pull_request", "workflow_dispatch"]);
  assert.deepEqual(def.jobs.map(j => [j.id, j.needs]), [["build", []], ["test", ["build"]]]);
  assert.ok(Object.isFrozen(def));
  const wf = C.defineActions({ on: ["push", "schedule"], jobs: [{ id: "build" }, { id: "test", needs: ["build"] }], permissions: ["contents:read", "contents:write"], cron: "0 6 * * *", concurrency: "ci", cancelInProgress: true });
  assert.deepEqual(wf.permissions, ["contents:write"], "a write scope drops the same scope's read");
  assert.deepEqual(wf.jobs[1].steps, ["checkout", "setup-node", "install", "test"], "a new job gets its default steps");
  assert.throws(() => C.defineActions({ jobs: [{ id: "build", needs: ["test"] }, { id: "test", needs: ["build"] }] }), /cycle/);
  assert.throws(() => C.defineActions({ jobs: [{ id: "build", needs: ["build"] }] }), /build/);
  assert.throws(() => C.defineActions({ jobs: [{ id: "build", steps: ["rm-rf"] }] }), /rm-rf/);
  assert.throws(() => C.defineActions({ on: ["fork"] }), /fork/);
  assert.throws(() => C.defineActions({ cron: "daily" }), /cron/);
  const model = C.normalize(state({ runs: [{ id: "r1", status: "success", workflow: wf }] }));
  const yaml = C.toYaml(model.byId.get("r1"), "main");
  assert.match(yaml, /on:\n {2}push:\n {2}schedule:\n {4}- cron: "0 6 \* \* \*"\n/);
  assert.match(yaml, /permissions:\n {2}contents: write\n/);
  assert.match(yaml, /concurrency:\n {2}group: "ci"\n {2}cancel-in-progress: true\n/);
  assert.match(yaml, / {2}test:\n {4}needs: \[build\]\n {4}runs-on: ubuntu-latest\n/);
  assert.match(yaml, /- uses: actions\/checkout@v4\n/);
  assert.deepEqual(C.normalize(C.toState(model)).byId.get("r1").workflow, wf, "toState round-trips a crafted workflow");
  assert.equal(C.toState(C.normalize(state())).runs[0].workflow, undefined, "the default workflow stays out of the state");
});

test("upgrading a dependency clears its Dependabot alert and updates its version", () => {
  const world = C.createWorld(state({ dependencies: [
    { id: "axios", version: "0.21.0", latest: "1.6.0", severity: "high", number: 7, ecosystem: "npm" },
    { id: "react", version: "18.2.0", latest: "18.2.0", ecosystem: "npm" },
  ] }), { seed: 2 });
  const seen = [];
  world.on("dependency:upgraded", e => seen.push([e.id, e.by]));
  assert.equal(world.model.byId.get("axios").state, "alert");
  assert.equal(world.upgrade("axios", "mona"), true);
  const dep = world.model.byId.get("axios");
  assert.deepEqual([dep.state, dep.version, dep.severity, dep.number], ["healthy", "1.6.0", "", 0]);
  run(world, 0.1);
  assert.deepEqual(seen, [["axios", "mona"]]);
  assert.equal(world.upgrade("react"), false, "a healthy dependency needs no upgrade");
  assert.throws(() => world.upgrade("i1"), /unknown dependency i1/);
});

test("Actions runs dispatch through workflow_dispatch, run their jobs in needs order and survive data updates", () => {
  const world = C.createWorld(state({ runs: [{ id: "r1", status: "success" }] }), { seed: 2 });
  const seen = [];
  for (const type of ["actions:dispatched", "actions:started", "actions:completed"]) world.on(type, e => seen.push([type, e.id, e.conclusion || ""]));
  assert.equal(world.dispatchRun("r1"), true);
  assert.equal(world.runStatus("r1").queued, true);
  assert.equal(world.dispatchRun("r1"), false);
  assert.equal(world.runStatus("r1").reason, "busy");
  run(world, 1.5);
  const mid = world.runStatus("r1");
  assert.equal(mid.running, true);
  assert.equal(world.model.byId.get("r1").state, "running");
  assert.equal(mid.jobs[1].state, "queued", "test waits for build");
  run(world, 20);
  const done = world.runStatus("r1");
  assert.ok(!done.running && !done.queued);
  assert.ok(["success", "failure"].includes(world.model.byId.get("r1").state));
  assert.deepEqual(seen.map(s => s[0]), ["actions:dispatched", "actions:started", "actions:completed"]);
  assert.equal(seen[2][2], world.model.byId.get("r1").state);
  // Without workflow_dispatch the run cannot be dispatched.
  world.setActions("r1", { on: ["push"], jobs: [{ id: "lint" }] });
  assert.equal(world.dispatchRun("r1"), false);
  assert.equal(world.runStatus("r1").reason, "trigger");
  // A crafted workflow survives data updates that do not carry one.
  world.update(state({ runs: [{ id: "r1", status: "success" }] }));
  assert.deepEqual(world.model.byId.get("r1").workflow.jobs.map(j => j.id), ["lint"]);
  assert.throws(() => world.setActions("r1", { jobs: [{ id: "build", needs: ["build"] }] }), /build/);
});

test("a simulated deploy-pages job updates one airport, but a skipped job does not deploy", () => {
  const data = { name: "octo/city", runs: [{ id: "docs", status: "success", workflow: {
    on: ["workflow_dispatch"], jobs: [{ id: "docs" }, { id: "deploy", needs: ["docs"] }],
  } }] };
  const world = C.createWorld(data, { seed: 1 });
  const sites = () => world.model.entities.filter(e => e.kind === "deployment");
  world.dispatchRun("docs");
  run(world, 2);
  assert.equal(sites().length, 0, "building the artifact is not a deployment");
  run(world, 2.5);
  assert.equal(sites()[0].state, "running");
  run(world, 2);
  assert.equal(sites()[0].state, "success");
  assert.equal(sites()[0].url, "https://octo.github.io/city/");
  const lot = world.plan.lots.get(sites()[0].id);
  world.dispatchRun("docs");
  run(world, 7);
  assert.equal(sites().length, 1);
  assert.deepEqual(world.plan.lots.get(sites()[0].id), lot);
  const skipped = C.createWorld(data, { seed: 4 });
  skipped.dispatchRun("docs");
  run(skipped, 7);
  assert.equal(skipped.runStatus("docs").jobs[1].state, "skipped");
  assert.equal(C.summarize(skipped.model).deployments, 0);
  const conditional = C.createWorld(data, { seed: 1 });
  conditional.setActions("docs", { on: ["workflow_dispatch"], jobs: [
    { id: "deploy", steps: ["build", { step: "deploy-pages", if: false }] },
  ] });
  conditional.dispatchRun("docs");
  run(conditional, 7);
  assert.equal(conditional.runStatus("docs").state, "success");
  assert.equal(C.summarize(conditional.model).deployments, 0);
});

test("an Actions run log follows its running steps, failed job and skipped dependents", () => {
  const data = { name: "octo/city", runs: [{ id: "docs", status: "success", workflow: {
    on: ["workflow_dispatch"], jobs: [{ id: "docs" }, { id: "deploy", needs: ["docs"] }],
  } }] };
  const world = C.createWorld(data, { seed: 1 });
  const log = () => runLogText(world.model.byId.get("docs").workflow, world.model.byId.get("docs"), world.runStatus("docs").jobs);
  world.dispatchRun("docs");
  assert.match(log(), /▸ docs\n {2}Waiting for a runner/);
  run(world, 2.5);
  assert.match(log(), /Set up job on ubuntu-latest\n {2}✓ Run actions\/checkout@v4\n {2}… Run actions\/setup-node@v4\n\n▸ deploy\n {2}Waiting/);
  const failed = C.createWorld(data, { seed: 4 });
  failed.dispatchRun("docs");
  run(failed, 7);
  const text = runLogText(failed.model.byId.get("docs").workflow, failed.model.byId.get("docs"), failed.runStatus("docs").jobs);
  assert.match(text, /✗ Run actions\/upload-pages-artifact@v3\n {4}Error: Process completed with exit code 1\.\n\n▸ deploy\n {2}Skipped: docs did not succeed$/);
  // A run loaded as failed, with no recorded jobs, blames its last job.
  assert.match(runLogText(world.model.byId.get("docs").workflow, { state: "failure" }), /▸ docs[^▸]+Complete job\n\n▸ deploy\n[^✓]+✗ Run actions\/deploy-pages@v4/);
});

test("Pages retains the TownByte revision captured at dispatch until another successful deployment", () => {
  const first = "clear(1)\nflip()\n", second = "clear(2)\nflip()\n";
  const world = C.createWorld({ name: "octo/game", branch: { files: [{ path: "main.tb", content: first }] },
    runs: [{ id: "pages", status: "success", workflow: {
      on: ["workflow_dispatch"], jobs: [{ id: "docs" }, { id: "deploy", needs: ["docs"] }],
    } }] }, { seed: 33 });
  assert.equal(world.dispatchRun("pages"), true);
  const state = C.toState(world.model);
  state.branch.files[0].content = second;
  world.update(state);
  run(world, 7);
  let site = world.model.entities.find(e => e.kind === "deployment");
  assert.equal(site.state, "success");
  assert.equal(site.files[0].content, first);
  assert.equal(site.run, "pages");
  assert.notEqual(site.sourceRevision, world.model.branch.sourceRevision);
  const saved = C.toState(world.model);
  assert.equal(C.normalize(saved).byId.get(site.id).files[0].content, first);
  world.dispatchRun("pages");
  run(world, 7);
  site = world.model.byId.get(site.id);
  assert.equal(site.state, "failure");
  assert.equal(site.files[0].content, first);
  world.dispatchRun("pages");
  run(world, 7);
  site = world.model.byId.get(site.id);
  assert.equal(site.state, "success");
  assert.equal(site.files[0].content, second);
});

test("workflows cover the gh-aw frontmatter: engine, reaction, stop-after, permissions, network, imports and timeouts", () => {
  const wf = C.defineWorkflow({ on: "slash_command", engine: "claude", reaction: "eyes", stopAfter: "+30d", timeoutMinutes: 15,
    permissions: ["issues", "contents"], network: ["defaults", "python"], imports: ["shared/mcp/tavily.md", "githubnext/agentics/shared/a.md@v1"],
    tools: ["playwright"], outputs: ["create-discussion", "noop"] });
  for (const [bad, pattern] of [[{ engine: "gpt" }, /engine/], [{ reaction: "wave" }, /reaction/], [{ stopAfter: "30 days" }, /stopAfter/],
    [{ timeoutMinutes: 0 }, /timeoutMinutes/], [{ permissions: ["admin"] }, /admin/], [{ network: ["*"] }, /network/],
    [{ imports: ["../secrets.md"] }, /imports/], [{ imports: ["https://example.com/x.md"] }, /imports/]]) assert.throws(() => C.defineWorkflow(bad), pattern);
  const model = C.normalize(state({ agents: [{ id: "plan", name: "Plan It!", engine: "copilot", workflow: wf }] }));
  assert.equal(model.byId.get("plan").engine, "claude", "the workflow's engine: picks the agent's engine");
  const md = C.toMarkdown(model.byId.get("plan"));
  assert.match(md, /^---\non:\n {2}slash_command:\n {4}name: plan-it\n {2}reaction: "eyes"\n {2}stop-after: "\+30d"\npermissions:\n {2}issues: read\n {2}contents: read\nengine: claude\ntimeout-minutes: 15\n/);
  assert.match(md, /network:\n {2}allowed:\n {4}- defaults\n {4}- python\nimports:\n {2}- shared\/mcp\/tavily\.md\n {2}- githubnext\/agentics\/shared\/a\.md@v1\ntools:\n {2}playwright:\nsafe-outputs:\n {2}create-discussion:\n {2}noop:\n---/);
  assert.deepEqual(C.normalize(C.toState(model)).byId.get("plan").workflow, wf);
});

test("closing a pull request leaves its linked issue open and cannot close a merged one", () => {
  const world = C.createWorld(state({ issues: [{ id: "i1" }], pulls: [{ id: "p1", state: "open", closes: "i1" }, { id: "p2", state: "merged" }] }));
  const events = [];
  world.on("pull:closed", event => events.push(event));
  assert.ok(world.closePull("p1", "You"));
  assert.equal(world.closePull("p1", "You"), false);
  assert.equal(world.closePull("p2", "You"), false);
  world.step();
  assert.deepEqual(events, [{ type: "pull:closed", id: "p1", by: "You" }]);
  assert.equal(world.model.byId.get("p1").state, "closed");
  assert.equal(world.model.byId.get("i1").state, "open");
  assert.match(world.model.byId.get("p1").timeline.at(-1).text, /You closed this pull request/);
});

test("merging completes only open issues with closing links in the same update", () => {
  const world = C.createWorld(state({
    issues: [{ id: "i1" }, { id: "i2", related: [{ relation: "closedBy", ref: "p1" }] },
      { id: "i3", state: "closed", closeReason: "not planned" }, { id: "i4" }],
    pulls: [{ id: "p1", number: 5, state: "open", checks: "success", closes: "i1",
      related: [{ relation: "closes", ref: "i3" }, { relation: "mentions", ref: "i4" }] }],
  }));
  assert.equal(world.merge("p1"), false);
  assert.equal(world.model.byId.get("i1").state, "open");
  world.approve("p1");
  assert.ok(world.merge("p1"));
  const atMerge = C.toState(world.model).issues;
  assert.deepEqual(atMerge.map(i => [i.state, i.closeReason]), [
    ["closed", "completed"], ["closed", "completed"], ["closed", "not planned"], ["open", undefined],
  ]);
  assert.match(atMerge[0].timeline.at(-1).text, /#5/);
  assert.equal(atMerge[2].timeline, undefined);
});

test("imported draft files get opening checks, not ready checks until the transition", () => {
  const world = C.createWorld(state({ people: [], pulls: [
    { id: "draft", state: "draft", work: { regions: ["form"], files: [{ path: "ui:form", build: true, test: false, use: true }] } },
    { id: "direct", work: { regions: ["form"], files: [{ path: "ui:form", build: true, test: false, use: true }] } },
  ], runs: [
    { id: "build", status: "success", workflow: { on: "pull_request", jobs: ["build"] } },
    { id: "test", status: "success", workflow: { on: "ready_for_review", jobs: ["test"] } },
  ] }));
  assert.equal(world.resolve("draft").checks, "success");
  assert.ok(world.markReady("draft"));
  assert.equal(world.resolve("draft").checks, "pending");
  run(world, 5);
  assert.equal(world.resolve("draft").checks, "failure");
  assert.equal(world.resolve("direct").checks, "success");
});

test("ready for review targets the transitioned PR once, separately from opening it", () => {
  const world = C.createWorld(state({ pulls: [], people: [], agents: [
    { id: "opened", engine: "copilot", workflow: { on: "pull_request", outputs: ["noop"] } },
    { id: "ready", engine: "copilot", workflow: { on: "ready_for_review", outputs: ["noop"] } },
  ], runs: [
    { id: "check", status: "success", workflow: { on: "ready_for_review", jobs: ["test"] } },
    { id: "ordinary", status: "success", workflow: { on: "pull_request", jobs: ["build"] } },
  ] }), { seed: 3, economy: false });
  const agents = [], actions = [];
  world.on("workflow:triggered", e => agents.push([e.trigger, e.target]));
  world.on("actions:dispatched", e => actions.push([e.id, e.trigger, e.target]));
  const a = world.code("i1"), b = world.code("i2");
  run(world, 1);
  assert.deepEqual(agents, [["pull_request", a], ["pull_request", b]]);
  assert.deepEqual(actions, [["ordinary", "pull_request", a], ["ordinary", "pull_request", b]]);
  assert.ok(world.markReady(a));
  assert.equal(world.markReady(a), false);
  assert.ok(world.markReady(b));
  world.comment(a, "Ready now");
  run(world, 20);
  assert.deepEqual(agents.slice(2), [["ready_for_review", a], ["ready_for_review", b]]);
  assert.deepEqual(actions.slice(2), [["check", "ready_for_review", a], ["check", "ready_for_review", b]]);
  assert.equal(world.resolve("check").for, b);
  assert.deepEqual(world.errors, []);
});

test("ready Actions dispatch respects the pull request base branch filter", () => {
  const world = C.createWorld(state({ people: [], pulls: [
    { id: "main", state: "draft", base: "main" },
    { id: "release", state: "draft", base: "release" },
  ], runs: [{ id: "ci", status: "success", workflow: {
    on: "ready_for_review", branches: { pull_request: ["release"] }, jobs: ["test"],
  } }] }));
  const targets = [];
  world.on("actions:dispatched", e => targets.push(e.target));
  world.markReady("main");
  world.markReady("release");
  run(world, 20);
  assert.deepEqual(targets, ["release"]);
});

test("ready events are admitted independently of the building's imported busy status", () => {
  const world = C.createWorld(state({ people: [], pulls: [{ id: "a", state: "draft" }, { id: "b", state: "draft" }],
    runs: [{ id: "ci", status: "running", workflow: { on: "ready_for_review", jobs: ["test"] } }],
  }));
  const targets = [];
  world.on("actions:dispatched", e => targets.push(e.target));
  world.markReady("a");
  run(world, 1);
  assert.deepEqual(targets, ["a"]);
  const next = C.toState(world.model);
  next.runs[0].status = "success";
  world.update(next);
  run(world, 20);
  assert.deepEqual(targets, ["a"]);
  world.markReady("b");
  run(world, 1);
  assert.deepEqual(targets, ["a", "b"]);
});

test("review and CI completion trigger workflows, and pull request outputs act on the pull request", () => {
  const world = C.createWorld(state({ pulls: [{ id: "p1", state: "open", closes: "i1" }], agents: [
    { id: "rev", name: "Reviewer", engine: "copilot", workflow: { on: "pull_request_review", outputs: ["close-pull-request"] } },
    { id: "doc", name: "CI doctor", engine: "copilot", workflow: { on: "workflow_run", outputs: ["add-comment"] } },
  ] }), { seed: 3, economy: false });
  const fired = [];
  world.on("workflow:triggered", e => fired.push(`${e.id}:${e.trigger}`));
  const next = C.toState(world.model);
  next.pulls[0].review = "changes";
  next.runs[0].status = "failure";
  world.update(next);
  run(world, 10);
  assert.deepEqual(fired.sort(), ["doc:workflow_run", "rev:pull_request_review"]);
  assert.equal(world.model.byId.get("p1").state, "closed", "close-pull-request closed the reviewed pull request");
  assert.deepEqual(C.toState(world.model).issues[0], next.issues[0]);
});

test("queued and overlapping agent executions keep trigger-time outputs through delivery and cancellation", () => {
  function replay() {
    const world = C.createWorld(state({ agents: [{ id: "a", engine: "copilot",
      workflow: { on: "issues", outputs: ["add-labels"] } }] }), { economy: false });
    const events = [];
    world.on("*", e => { if (e.type.startsWith("workflow:") && e.type !== "workflow:changed") events.push(e); });
    world.fileIssue({ title: "New request" }, "You");
    world.step();
    const target = C.toState(world.model).issues.at(-1).id;
    world.setWorkflow("a", { outputs: ["add-comment"] });
    world.dispatch("a", target);
    world.setWorkflow("a", { outputs: ["add-labels"] });
    world.dispatch("a", target);
    run(world, 10);
    assert.deepEqual(world.errors, []);
    const ids = events.filter(e => e.type === "workflow:triggered").map(e => e.runId);
    assert.equal(new Set(ids).size, 3);
    for (const [i, id] of ids.entries()) {
      assert.ok(Number.isSafeInteger(id));
      const trace = events.filter(e => e.runId === id);
      assert.deepEqual(trace.map(e => e.type), ["workflow:triggered", "workflow:started", "workflow:output",
        "workflow:completed", i === 2 ? "workflow:cancelled" : "workflow:delivered"]);
      assert.ok(trace.every(e => e.trigger === (i ? "workflow_dispatch" : "issues") && e.target === target));
      assert.equal(trace.at(-1).output, i === 1 ? "add-comment" : "add-labels");
    }
    return events;
  }
  assert.deepEqual(replay(), replay());
});

test("safe outputs travel as separate NPC cargo before becoming buildings or waiting work", () => {
  const outputs = ["create-issue", "create-pull-request", "enqueue", "add-labels"];
  const world = C.createWorld(state({ agents: [{ id: "a", engine: "claude", workflow: { outputs } }],
    queues: [{ id: "q", agent: "a" }] }), { economy: false });
  const arrived = [], added = [];
  world.on("workflow:delivered", e => arrived.push(e.output));
  world.on("entity:added", e => added.push(e.id));
  world.dispatch("a", "i1");
  run(world, 2.2);
  const cargo = () => world.snapshot().npcs.filter(n => n.carrying);
  const couriers = cargo();
  assert.deepEqual(couriers.map(n => n.carrying.output), outputs);
  assert.ok(couriers.every(n => n.walking && world.npc(n.id).person.avatar === "claude"));
  const [issue, pr, work] = couriers.map(n => n.carrying.item);
  const lot = world.plan.lots.get(issue.id);
  assert.ok(lot);
  assert.equal(L.lotAt(world.plan, lot.x, lot.z), null);
  assert.equal(world.model.byId.has(issue.id), false);
  assert.equal(world.model.byId.has(pr.id), false);
  assert.equal(world.model.byId.get("q").count, 0);
  assert.equal(world.dispatchWork("q", work.id), false);
  assert.equal(world.cancelWork("q", work.id), false);
  assert.deepEqual(world.model.byId.get("i1").labels, []);
  assert.deepEqual(added, []);
  world.update(C.toState(world.model));
  run(world, 0.8);
  const first = world.npc(couriers[0].id);
  assert.notDeepEqual([first.x, first.z], [couriers[0].x, couriers[0].z]);
  assert.deepEqual(arrived, []);
  run(world, 2);
  assert.deepEqual(cargo(), []);
  assert.deepEqual(arrived, outputs);
  assert.deepEqual(added, [issue.id, pr.id]);
  assert.deepEqual(world.plan.lots.get(issue.id), lot);
  assert.equal(world.model.byId.get(pr.id).closes, "i1");
  assert.deepEqual(world.model.byId.get("i1").labels, ["agentic-workflow"]);
  assert.deepEqual(world.model.byId.get("q").items, [work]);
  assert.equal(world.dispatchWork("q", work.id), true);
  assert.deepEqual(world.errors, []);
});

test("a removed destination cancels its courier without overwriting replacement data", () => {
  const world = C.createWorld(state({ agents: [{ id: "a", engine: "pi", workflow: { outputs: ["create-issue", "add-comment"] } }] }), { economy: false });
  const cancelled = [], comments = [];
  world.on("workflow:cancelled", e => cancelled.push(e.output));
  world.on("comment:added", e => comments.push(e));
  world.dispatch("a", "i1");
  run(world, 2.5);
  const id = world.npcs.find(n => n.carrying?.output === "create-issue").target;
  world.update({ issues: [{ id, title: "External issue" }] });
  run(world, 3);
  assert.deepEqual(cancelled, ["create-issue", "add-comment"]);
  assert.deepEqual(comments, []);
  assert.equal(world.model.byId.get(id).label, "External issue");
  assert.equal(world.npcs.length, 0);
  assert.deepEqual(world.errors, []);
});

test("concurrent deliveries keep distinct stable ids even with a maximum-length factory name", () => {
  const id = "a".repeat(120);
  const world = C.createWorld({ agents: [{ id, engine: "pi", workflow: { outputs: ["create-issue", "create-pull-request"] } }] }, { economy: false });
  world.dispatch(id);
  run(world, 2.5);
  const targets = world.npcs.map(n => n.carrying.item.id);
  assert.equal(new Set(targets).size, 2);
  run(world, 2);
  assert.deepEqual(targets.map(t => world.model.byId.get(t)?.kind), ["issue", "pull"]);
  assert.deepEqual(world.errors, []);
});

test("agentic workflows run on their trigger and their safe outputs edit the city", () => {
  const world = C.createWorld(state({ agents: [
    { id: "triage", name: "Triage", engine: "copilot", workflow: { on: "issues", tools: ["github"], outputs: ["add-labels", "add-comment", "create-pull-request"] } },
    { id: "closer", name: "Closer", engine: "claude", workflow: { on: "issue_comment", outputs: ["close-issue"] } },
  ] }), { seed: 3, economy: false });
  const seen = [];
  for (const name of ["workflow:triggered", "workflow:output", "workflow:completed"]) world.on(name, e => seen.push([name, e.id || e.agent, e.output || e.trigger || ""]));
  world.update({ ...C.toState(world.model), issues: [...C.toState(world.model).issues,
    { id: "bug", work: { regions: ["form", "menu", "theme", "layout"] } }] });
  run(world, 10);
  const m = world.model;
  assert.deepEqual(m.byId.get("bug").labels, ["agentic-workflow"]);
  assert.equal(m.byId.get("bug").state, "closed", "the comment triggered the closer");
  const pr = m.entities.find(e => e.kind === "pull" && e.closes === "bug");
  assert.ok(pr, "the triage agent opened a pull request closing the issue");
  assert.equal(pr.size, 650, "factory output uses the issue's four-region scope");
  assert.equal(m.byId.get("triage").state, "success");
  assert.deepEqual(seen.filter(([n]) => n === "workflow:triggered").map(([, id, t]) => `${id}:${t}`).slice(0, 2), ["triage:issues", "closer:issue_comment"]);
  assert.ok(seen.some(([n, id, o]) => n === "workflow:output" && id === "triage" && o === "add-labels"));
  assert.ok(m.events.some(e => /Triage/.test(e.text)), "runs reach the advisor ticker");
});

test("synthetic episodes mine preloaded work, preserving directions through forks, cycles and disconnected flows", () => {
  const data = {
    name: "octo/city",
    issues: [{ id: "bug", number: 1, related: [{ relation: "closedBy", ref: "fix" }, { relation: "mentions", ref: "other/repo#1" }] },
      { id: "next", related: [{ relation: "blockedBy", ref: "#1" }] }],
    pulls: [{ id: "fix", closes: "#1" }],
    runs: [{ id: "ci", for: "fix", status: "success" }],
    agents: [{ id: "a", engine: "copilot" }, { id: "b", engine: "copilot" }],
    flows: [{ from: "fix", to: "ci", label: "checks" }, { from: "fix", to: "ci", label: "checks" },
      { from: "a", to: "b", label: "dispatch-workflow", active: false }],
  };
  const world = C.createWorld(data);
  const sample = world.episodes();
  assert.equal(sample.runs, 0);
  assert.equal(sample.episodes.length, 2);
  assert.deepEqual(new Set(sample.episodes[0]), new Set([
    { from: "fix", to: "ci", trait: "flow", label: "checks" },
    { from: "ci", to: "fix", trait: "for" },
    { from: "fix", to: "bug", trait: "closes" },
    { from: "bug", to: "next", trait: "blocks" },
  ]));
  assert.deepEqual(sample.episodes[1], [{ from: "a", to: "b", trait: "dispatch-workflow" }]);
  assert.ok(sample.traits.every(edge => edge.count === 1));
  assert.equal(sample.traits.length, 5);
  world.update({ ...data, stars: 5 });
  run(world, 1.2);
  assert.equal(world.episodes(), sample);
  world.update({ ...data, flows: [{ from: "b", to: "next" }, ...data.flows] });
  run(world, .5);
  assert.equal(world.episodes(), sample);
  run(world, .6);
  assert.equal(world.episodes().episodes.length, 1);
  assert.equal(world.episodes().traits.length, 6);
  world.update({ name: "other/city", issues: [{ id: "bug" }] });
  assert.deepEqual(world.episodes(), { runs: 0, traits: [], episodes: [] });
});

test("synthetic episodes follow new and removed work without agents or a viewer", () => {
  const world = C.createWorld({ issues: [{ id: "bug" }] });
  const pull = world.code("bug");
  run(world, 1.2);
  assert.deepEqual(world.episodes().episodes, [[{ from: pull, to: "bug", trait: "closes" }]]);
  world.update({ issues: [{ id: "bug" }], pulls: [{ id: pull }] });
  run(world, 1.2);
  assert.deepEqual(world.episodes().episodes, []);
  assert.deepEqual(world.errors, []);
});

test("dense work episodes stay bounded and recover when links are removed", () => {
  const issues = Array.from({ length: 22 }, (_, i) => ({ id: `task-${i}` }));
  const dense = issues.map(item => ({ ...item, related: issues.map(({ id }) => ({ ref: id, relation: "mentions" })) }));
  const world = C.createWorld({ issues: dense });
  assert.equal(world.episodes().limited, true);
  assert.equal(world.episodes().traits.length, 400);
  assert.equal(world.episodes().episodes.flat().length, 400);
  world.update({ issues });
  run(world, 1.2);
  assert.deepEqual(world.episodes(), { runs: 0, traits: [], episodes: [] });
});

test("synthetic episodes sample dirty runs at most once per game second", () => {
  const world = C.createWorld({ agents: ["a", "b"].map(id => ({ id, engine: "copilot", workflow: { outputs: ["noop"] } })) });
  const empty = world.episodes();
  world.dispatch("a");
  run(world, .9);
  assert.equal(world.episodes(), empty);
  run(world, .2);
  const first = world.episodes();
  assert.equal(first.runs, 1);
  world.dispatch("b");
  run(world, .7);
  assert.equal(world.episodes(), first);
  run(world, .4);
  const second = world.episodes();
  assert.equal(second.runs, 2);
  run(world, 5);
  assert.equal(world.episodes(), second);
});

test("synthetic episodes follow delivered issues, comments and PRs, not shared targets", () => {
  const world = C.createWorld({ agents: [
    { id: "report", engine: "copilot", workflow: { outputs: ["create-issue"] } },
    { id: "triage", engine: "copilot", workflow: { on: "issues", outputs: ["add-comment", "create-pull-request"] } },
    { id: "listen", engine: "copilot", workflow: { on: "issue_comment", outputs: ["noop"] } },
    { id: "review", engine: "copilot", workflow: { on: "pull_request", outputs: ["noop"] } },
  ] }, { economy: false });
  world.dispatch("report");
  run(world, 2.5);
  assert.deepEqual(world.episodes(), { runs: 1, traits: [], episodes: [] }, "the courier is still travelling");
  run(world, 12);
  const chain = [
    { from: "report", to: "triage", source: 1, target: 2, trait: "issues" },
    { from: "triage", to: "listen", source: 2, target: 3, trait: "issue_comment" },
    { from: "triage", to: "review", source: 2, target: 4, trait: "pull_request" },
  ];
  const handoffs = () => world.episodes().episodes.filter(([edge]) => edge.source != null);
  assert.equal(world.episodes().runs, 4);
  assert.deepEqual(handoffs(), [chain]);
  const issue = world.model.entities.find(e => e.kind === "issue");
  world.comment(issue.id, "My own comment");
  run(world, 3);
  assert.equal(world.episodes().runs, 5);
  assert.deepEqual(handoffs(), [chain]);
  world.dispatch("triage", issue.id);
  run(world, 10);
  assert.deepEqual(handoffs(), [chain, [
    { from: "triage", to: "listen", source: 6, target: 7, trait: "issue_comment" },
    { from: "triage", to: "review", source: 6, target: 8, trait: "pull_request" },
  ]]);
  assert.deepEqual(world.episodes().traits.filter(t => t.trait !== "for").map(t => t.count), [1, 2, 2]);
  assert.deepEqual(world.errors, []);
});

test("synthetic episodes count started queue handoffs and expire old lineage", () => {
  const world = C.createWorld({ queues: [{ id: "q", agent: "worker" }], agents: [
    { id: "producer", engine: "copilot", workflow: { outputs: ["enqueue"] } },
    { id: "worker", engine: "copilot", workflow: { outputs: ["noop"] } },
  ] }, { economy: false });
  world.dispatch("producer", "q");
  run(world, 5);
  const item = world.resolve("q").items[0];
  assert.ok(world.dispatchWork("q", item.id));
  assert.equal(world.episodes().runs, 1);
  assert.deepEqual(world.episodes().episodes, [[{ from: "q", to: "worker", trait: "worker" }]]);
  run(world, 1.1);
  const edge = { from: "producer", to: "worker", trait: "enqueue" };
  assert.deepEqual(world.episodes(), { runs: 2, traits: [{ ...edge, count: 1 }], episodes: [[{ ...edge, source: 1, target: 2 }]] });
  for (let i = 0; i < 19; i++) {
    world.dispatch("worker");
    run(world, 3);
  }
  assert.deepEqual(world.episodes(), { runs: 20, traits: [], episodes: [] });
  assert.deepEqual(world.errors, []);
});

test("agentic workflow memory grows with successful runs that use a memory tool", () => {
  assert.throws(() => C.normalize({ name: "o/r", agents: [{ id: "a", engine: "copilot", memory: 9 }] }), /agent a: memory must be an integer from 0 to 8/);
  const world = C.createWorld(state({ agents: [
    { id: "keeper", name: "Keeper", engine: "copilot", memory: 7, workflow: { on: "workflow_dispatch", tools: ["cache-memory", "repo-memory"], outputs: ["noop"] } },
    { id: "plain", name: "Plain", engine: "copilot", workflow: { on: "workflow_dispatch", tools: ["github"], outputs: ["noop"] } },
  ] }), { seed: 3, economy: false });
  for (const id of ["keeper", "plain"]) world.dispatch(id);
  run(world, 10);
  assert.equal(world.model.byId.get("keeper").memory, 8, "a successful run stored one more entry");
  assert.equal(world.model.byId.get("plain").memory, 0, "a workflow without a memory tool keeps none");
  world.dispatch("keeper");
  run(world, 10);
  assert.equal(world.model.byId.get("keeper").memory, 8, "memory is capped");
  assert.equal(C.toState(world.model).agents.find(a => a.id === "keeper").memory, 8, "memory round-trips through toState");
});

test("comment and repo memory travel to the PR floor and branch independently", () => {
  const world = C.createWorld({ features: [{ id: "f" }], pulls: [{ id: "p", feature: "f" }],
    agents: [{ id: "a", engine: "pi", workflow: { tools: ["comment-memory", "repo-memory"], outputs: ["noop"] } }] }, { economy: false });
  const arrived = [];
  world.on("workflow:memory", e => arrived.push(e.target));
  world.dispatch("a", "p");
  run(world, 5);
  const notes = world.snapshot().npcs.map(n => n.carrying);
  assert.deepEqual(notes.map(n => [n.output, n.target]), [["repo-memory", "memory/default"], ["comment-memory", "p"]]);
  assert.equal(world.model.byId.get("p").commentMemory, undefined);
  assert.deepEqual(world.model.byId.get("memory/default").files, []);
  assert.deepEqual(arrived, []);
  const state = C.toState(world.model);
  state.pulls[0].commentMemory = "Prior note\n";
  world.update(state);
  run(world, 2);
  assert.deepEqual(arrived, ["memory/default", "p"]);
  assert.equal(C.toState(world.model).pulls[0].commentMemory, `Prior note\n${notes[1].item.line}\n`);
  assert.equal(world.model.byId.get("f").commentMemory, undefined);
  assert.equal(world.model.byId.get("memory/default").files.length, 1);
  assert.deepEqual(world.errors, []);
});

test("comment memory follows a newly created PR and cancels if its reserved id is taken", () => {
  for (const replace of [false, true]) {
    const world = C.createWorld({ agents: [{ id: "a", engine: "pi", workflow: { tools: ["comment-memory"], outputs: ["create-pull-request"] } }] }, { economy: false });
    world.dispatch("a");
    run(world, 4);
    const [pr, note] = world.npcs;
    assert.equal(note.target, pr.target);
    const id = pr.target;
    if (replace) world.update({ pulls: [{ id, title: "External" }] });
    run(world, 2);
    assert.equal(world.model.byId.get(id).commentMemory, replace ? undefined : `${note.carrying.item.line}\n`);
    assert.deepEqual(world.npcs, []);
    assert.deepEqual(world.errors, []);
  }
});

test("each repo-memory branch is a data center that successful runs commit notes to", () => {
  for (const branch of ["main", "memory/adaptive-routing/x", "memory/../x"]) assert.throws(() => C.normalize({ name: "o/r", memories: [{ id: branch }] }), /branch must be a namespaced branch/);
  assert.throws(() => C.normalize({ name: "o/r", agents: [{ id: "a", engine: "copilot", workflow: { tools: ["repo-memory"], memoryBranch: "notes" } }] }), /memoryBranch must be a namespaced branch/);
  const world = C.createWorld(state({
    agents: [
      { id: "triage", name: "Triage", engine: "copilot", workflow: { on: "workflow_dispatch", tools: ["repo-memory"], memoryBranch: "memory/triage", outputs: ["noop"] } },
      { id: "docs", name: "Docs", engine: "claude", workflow: { on: "workflow_dispatch", tools: ["repo-memory"], outputs: ["noop"] } },
      { id: "cache", name: "Cache", engine: "copilot", workflow: { on: "workflow_dispatch", tools: ["cache-memory"], outputs: ["noop"] } },
    ],
    memories: [{ id: "memory/triage", files: [{ path: "seen.md", content: "# Seen\r\n- i1\r\n" }] }],
  }), { seed: 3, economy: false });
  const centers = () => world.model.entities.filter(e => e.kind === "memory");
  assert.deepEqual(centers().map(e => [e.id, e.state, e.agents, e.files.length]), [["memory/triage", "stored", ["triage"], 1], ["memory/default", "empty", ["docs"], 0]], "one per branch, cache-memory has none");
  assert.equal(world.model.byId.get("memory/triage").files[0].content, "# Seen\n- i1\n");
  assert.equal(world.model.byId.get("memory/default").url, "https://github.com/octo-org/engine/tree/memory/default");
  assert.ok(world.plan.lots.has("memory/default"), "data centers get a lot");
  assert.deepEqual(C.toState(world.model).memories.map(m => m.id), ["memory/triage"], "a data center only agents imply is not stored");
  const carried = [];
  world.on("workflow:memory", ({ agent, branch }) => carried.push({ agent, branch }));
  world.dispatch("docs");
  run(world, 1);
  assert.equal(world.model.byId.get("memory/default").state, "writing");
  run(world, 10);
  assert.deepEqual(carried, [{ agent: "docs", branch: "memory/default" }], "an NPC carries the memory unit to the branch");
  const notes = world.model.byId.get("memory/default");
  assert.deepEqual([notes.state, notes.files.map(f => f.path)], ["stored", ["docs.md"]]);
  assert.match(notes.files[0].content, /^# Docs\n- repository: no safe outputs\n$/);
  assert.equal(C.normalize(C.toState(world.model)).byId.get("memory/default").files[0].content, notes.files[0].content, "notes round-trip");
  assert.match(C.toMarkdown(world.model.byId.get("triage")), /tools:\n {2}repo-memory:\n {4}branch-name: memory\/triage\n/);
});

test("Actions secrets and variables are one bank vault that never holds secret values", () => {
  assert.throws(() => C.normalize({ name: "o/r", secrets: [{ name: "TOKEN", value: "x" }] }), /value/);
  assert.throws(() => C.normalize({ name: "o/r", secrets: [{ name: "GITHUB_TOKEN" }] }), /GITHUB_/);
  assert.throws(() => C.normalize({ name: "o/r", variables: [{ name: "1X", value: "" }] }), /name/);
  assert.throws(() => C.normalize({ name: "o/r", variables: [{ name: "env", value: "a" }, { name: "ENV", value: "b" }] }), /duplicate/);
  assert.equal(C.createWorld(state({}), { seed: 1, economy: false }).model.entities.some(e => e.kind === "bank"), false, "no bank without secrets or variables");
  const world = C.createWorld(state({
    secrets: [{ name: "npm_token", updatedAt: "2026-01-02T00:00:00Z" }],
    variables: [{ name: "region", value: "us-east\r\n" }],
  }), { seed: 1, economy: false });
  const bank = world.model.entities.find(e => e.kind === "bank");
  assert.deepEqual([bank.id, bank.state, bank.secrets.map(s => s.name), bank.variables.map(v => [v.name, v.value])], ["actions:secrets", "stored", ["NPM_TOKEN"], [["REGION", "us-east\n"]]]);
  assert.equal(bank.url, "https://github.com/octo-org/engine/settings/secrets/actions");
  assert.ok(world.plan.lots.has(bank.id), "the bank gets a lot");
  assert.deepEqual([C.summarize(world.model).secrets, C.summarize(world.model).variables], [1, 1]);
  const saved = C.toState(world.model);
  assert.deepEqual([saved.secrets, saved.variables], [[{ name: "NPM_TOKEN", updatedAt: "2026-01-02T00:00:00Z" }], [{ name: "REGION", value: "us-east\n" }]]);
  assert.deepEqual(C.toState(C.normalize(saved)).secrets, saved.secrets, "round-trips");
});

test("the AI Credits cost model matches the gh-aw run distribution", () => {
  // mulberry32: a seeded rng independent of the engine's.
  let seed = 7;
  const rng = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = weights => { let u = rng(); for (const [k, w] of Object.entries(weights)) if ((u -= w) < 0) return k; return Object.keys(weights).at(-1); };
  // The gh-aw engine and trigger mix (Oct-Nov 2026): median 3.78 AIC, p90 13.7, 14% failed runs.
  const engines = { copilot: 0.68, codex: 0.16, pi: 0.1, claude: 0.06 }, triggers = { pull_request: 0.66, schedule: 0.17, workflow_dispatch: 0.14, issues: 0.03 };
  const runs = [];
  for (let i = 0; i < 1000; i++) {
    const agent = { id: `w${i}`, engine: pick(engines), workflow: { on: pick(triggers), tools: Array(Math.floor(rng() * 3)).fill("github") } };
    for (let j = 0; j < 5; j++) runs.push(C.sampleRun(agent, rng));
  }
  const aic = runs.map(r => r.aic).sort((a, b) => a - b), q = p => aic[Math.floor(p * aic.length)];
  assert.ok(q(0.5) > 3 && q(0.5) < 5, `median ${q(0.5)}`);
  assert.ok(q(0.9) > 10 && q(0.9) < 19, `p90 ${q(0.9)}`);
  const failed = runs.filter(r => r.failed).length / runs.length;
  assert.ok(failed > 0.11 && failed < 0.17, `failure rate ${failed}`);
});

test("agent factories stall at max-daily-ai-credits and resume the next game day", () => {
  const world = C.createWorld(state({ agents: [{ id: "t", name: "T", engine: "copilot", workflow: { on: "issues", outputs: ["add-labels"], maxDailyAic: 0.01 } }] }), { seed: 0 });
  world.update({ ...C.toState(world.model), issues: [...C.toState(world.model).issues, { id: "a" }, { id: "b" }] });
  run(world, 5);
  assert.deepEqual([world.workflowStatus("t").stalled, world.workflowStatus("t").queued], [true, 1], "the second issue waits for tomorrow");
  assert.equal(world.dispatch("t"), true, "a manual dispatch skips the daily guardrail, as in gh-aw");
  run(world, 5);
  assert.equal(world.economy().factories.t.runs, 2);
  run(world, 15);
  const e = world.economy();
  assert.deepEqual([e.day, e.factories.t.runs, e.factories.t.stalled], [2, 3, false]);
  assert.equal(e.stalledDays, 1);
  assert.ok(e.value >= 2 && e.wallet < e.budget, "runs cost AIC and adopted labels earn Value");
});

test("max-ai-credits fails a run, and an empty budget breaks every factory until next month", () => {
  let world = C.createWorld(state({ agents: [{ id: "x", name: "X", engine: "claude", workflow: { outputs: ["create-issue"], maxAic: 0.01 } }] }), { seed: 1 });
  const bills = [];
  world.on("economy:charged", e => bills.push(e.transaction));
  const issues = world.model.entities.filter(e => e.kind === "issue").length;
  world.dispatch("x");
  run(world, 6);
  assert.equal(world.model.byId.get("x").state, "failure");
  assert.equal(world.economy().factories.x.spent, 0.01, "the firewall stops the run at its cap");
  assert.equal(world.workflowStatus("x").lastAic, 0.01);
  assert.equal(world.workflowStatus("x").lifecycle.status, "degraded");
  assert.deepEqual(bills.map(b => b.quantities.credits), [0.01]);
  assert.ok(world.actions.transactions().some(row => row.run === bills[0].attempt && row.quantities.runnerHours > 0));
  assert.equal(world.model.entities.filter(e => e.kind === "issue").length, issues, "a failed run delivers nothing");

  world = C.createWorld(state({ agents: [{ id: "x", name: "X", engine: "copilot" }] }), { seed: 1, economy: { budget: 0.01, build: 0 } });
  const seen = [];
  for (const type of ["economy:broken", "economy:month"]) world.on(type, () => seen.push(type));
  world.dispatch("x");
  run(world, 6);
  assert.equal(world.economy().broken, true);
  assert.partialDeepStrictEqual(world.economy(), { stalledDays: 1, exhaustedDay: 1 });
  assert.equal(world.dispatch("x"), false, "a broken city cannot run its factories");
  assert.equal(world.model.byId.get("x").state, "failure");
  run(world, C.economy.dayLength * C.economy.days);
  assert.deepEqual([world.economy().broken, world.economy().month, world.model.byId.get("x").state], [false, 2, "idle"], "the next month refills the budget");
  assert.partialDeepStrictEqual(world.economy(), { stalledDays: 0, exhaustedDay: 0 });
  assert.partialDeepStrictEqual(world.economy().factories.x, { spent: 0, lastAic: 0.01 }, "the actual charge survives a refill");
  assert.deepEqual(seen, ["economy:broken", "economy:month"]);
});

test("developers approve, rework and merge floors, and build new ones, in the build game", () => {
  const data = {
    name: "floors", features: [{ id: "f", title: "Search" }],
    pulls: [{ id: "a", feature: "f", state: "merged", health: 80 }, { id: "b", feature: "f", state: "open", health: 20 }, { id: "c", feature: "f", state: "draft", health: 70 }],
    people: [{ id: "m", avatar: "mona" }],
  };
  const world = C.createWorld(data, { game: "build", seed: 3 });
  const reviewed = [];
  world.on("pull:reviewed", e => reviewed.push(e.verdict));
  world.on("pull:repaired", () => reviewed.push("repaired"));
  run(world, 60);
  const b = world.model.byId.get("b");
  assert.equal(b.state, "merged", "Mona merged the floor once she approved it");
  assert.ok(b.health >= 20);
  assert.deepEqual(reviewed.slice(0, 3), ["changes", "repaired", "approved"], "a shoddy floor is reworked before it is approved");
  assert.ok(world.model.byId.get("f").stack.floors.length > 3, "developers build new floors");
  assert.ok(world.model.entities.filter(e => e.kind === "pull" && e.stack?.feature === "f").every(e => e.author !== "mona" || e.health != null));
  assert.deepEqual(world.errors, []);
});

test("developers do not keep reviewing approved PRs with dependency conflicts", () => {
  const world = C.createWorld({
    features: [{ id: "f" }],
    pulls: [{ id: "base", feature: "f", state: "draft" },
      { id: "upper", feature: "f", state: "open", review: "approved", checks: "success" }],
    people: [{ id: "m", avatar: "mona" }],
  }, { game: "build", seed: 3, economy: false });
  const reviewed = [];
  world.on("pull:reviewed", e => reviewed.push(e.id));
  run(world, 90);
  assert.equal(world.model.byId.get("base").state, "merged");
  assert.equal(world.model.byId.get("upper").state, "merged");
  assert.ok(!reviewed.includes("upper"), "approval is not repeated while waiting for the foundation");
});

test("floor health is drawn per producer from a seeded quality distribution", () => {
  const data = { name: "q", features: [{ id: "f", title: "F" }], agents: [{ id: "p", engine: "pi", for: "f", workflow: { outputs: ["create-pull-request"] } }] };
  const healths = (game, n = 3) => {
    const world = C.createWorld(data, { economy: false, ...game });
    for (let i = 0; i < n; i++) world.build("f", "ducky");
    world.dispatch("p");
    run(world, 30);
    return world.model.entities.filter(e => e.kind === "pull").map(e => [e.feature, e.author, e.health]);
  };
  const one = healths({ seed: 1 });
  assert.deepEqual(healths({ seed: 1 }), one, "the same seed builds the same floors");
  assert.ok(one.some(([feature, author]) => feature === "f" && author === "pi"), "an agent's pull request becomes a floor of the feature it works on");
  assert.ok(one.every(([, , h]) => h >= 5 && h <= 100));
  const sound = healths({ seed: 1, quality: { ducky: { mean: 100, spread: 0 }, pi: { mean: 100, spread: 0 } } });
  assert.ok(sound.every(([, , h]) => h === 100), "the quality option retunes a producer");
  assert.equal(C.quality.mona.mean > C.quality.pi.mean, true);
  assert.throws(() => C.defineGame({ quality: { gpt: { mean: 50 } } }), /not a floor producer/);
  assert.throws(() => C.defineGame({ quality: { mona: { mean: 120 } } }), /mean must be a number from 0 to 100/);
});

test("delivery counts applied effects, not runs, in-flight cargo or unsupported adoption decisions", () => {
  const world = C.createWorld(state({ agents: [{ id: "a", engine: "pi", workflow: { outputs: ["add-comment", "enqueue"] } }],
    queues: [{ id: "q", agent: "a" }] }), { seed: 1 });
  world.dispatch("a", "i1");
  run(world, 2.2);
  assert.equal(world.economy().runs, 1);
  assert.equal(world.economy().adoption.delivered, 0);
  assert.equal(world.economy().adoption.rate, null);
  run(world, 10);
  assert.deepEqual(world.economy().adoption, { delivered: 2, adopted: 1, acceptedHuman: 0, acceptedFallback: 1,
    rejected: 0, pending: 0, unknown: 1, rate: 1 });
  assert.deepEqual(world.economy().factories.a.adoption, world.economy().adoption);
});

test("CityAdoption: applied mutations count immediately, independently of coin rewards; repeats are not effects", () => {
  const world = C.createWorld({ issues: [{ id: "i" }], agents: [{ id: "a", engine: "pi", workflow: { outputs: ["close-issue"] } }] }, { seed: 1 });
  const credits = [], arrivals = [], cancelled = [];
  world.on("economy:value", event => credits.push(event));
  world.on("workflow:delivered", () => arrivals.push(world.economy().adoption));
  world.on("workflow:cancelled", event => cancelled.push(event.output));
  world.dispatch("a", "i");
  run(world, 10);
  assert.partialDeepStrictEqual(credits[0], { adopted: true, outcome: "acceptedFallback", value: 0 });
  assert.partialDeepStrictEqual(arrivals[0], { delivered: 1, acceptedFallback: 1, pending: 0, rate: 1 });
  world.dispatch("a", "i");
  run(world, 10);
  assert.deepEqual(cancelled, ["close-issue"]);
  assert.deepEqual(world.economy().adoption, arrivals[0]);
});

test("CityAdoption: closing a blocked PR overrides a sampled merge without paying or double counting", () => {
  const world = C.createWorld({ agents: [{ id: "p", engine: "pi", workflow: { outputs: ["create-pull-request"] } }] }, { seed: 2 });
  world.dispatch("p");
  run(world, 70);
  assert.equal(world.economy().adoption.pending, 1);
  const next = C.toState(world.model);
  next.pulls[0].state = "closed";
  world.update(next);
  run(world, 5);
  assert.partialDeepStrictEqual(world.economy().adoption, { delivered: 1, rejected: 1, pending: 0, acceptedHuman: 0, rate: 0 });
  assert.equal(world.economy().value, 0);
});

test("adopted agent outputs earn Value, building factories costs AIC and economy settings are validated", () => {
  const world = C.createWorld(state({ agents: [{ id: "p", name: "P", engine: "copilot", workflow: { outputs: ["add-labels", "create-pull-request"] } }] }), { seed: 1 });
  world.dispatch("p", "i1");
  run(world, 70);
  const find = w => w.model.entities.find(e => e.kind === "pull" && e.labels?.includes("agentic-workflow")) || w.model.entities.find(e => e.kind === "pull" && e.id !== "p1");
  // An adopted pull request waits, blocking its building, until a developer approves it.
  const approve = w => { const open = find(w); if (open.state === "open") { assert.ok(open.stack.blocked); w.approve(open.id, "Mona"); run(w, 70); } };
  approve(world);
  const pr = find(world);
  assert.ok(["merged", "closed"].includes(pr.state), "maintainers decide on the agent's pull request");
  assert.equal(world.model.byId.get("i1")?.state, pr.state === "merged" ? undefined : "open");
  assert.equal(world.economy().value, pr.state === "merged" ? 11 : 1);
  assert.deepEqual(world.economy().targetValue, pr.state === "merged" ? { [pr.id]: 10 } : { i1: 1 });
  assert.equal(world.economy().factories.p.value, world.economy().value);
  const merged = Number(pr.state === "merged");
  assert.deepEqual(world.economy().adoption, { delivered: 2, adopted: 1 + merged, acceptedHuman: merged, acceptedFallback: 1,
    rejected: 1 - merged, pending: 0, unknown: 0, rate: (1 + merged) / 2 });
  const again = C.createWorld(state({ agents: [{ id: "p", name: "P", engine: "copilot", workflow: { outputs: ["add-labels", "create-pull-request"] } }] }), { seed: 1 });
  again.dispatch("p", "i1");
  run(again, 70);
  approve(again);
  assert.deepEqual(again.economy(), world.economy(), "the same seed spends and earns the same");

  const before = world.economy().wallet;
  const built = world.addWorkflow({}, {});
  assert.partialDeepStrictEqual(world.economy().factories[built], { lastAic: null, spent: C.economy.defaults.build, today: 0 });
  assert.equal(world.economy().wallet, before - C.economy.defaults.build);
  const poor = C.createWorld(state(), { economy: { budget: 5 } });
  assert.throws(() => poor.addWorkflow({}, {}), /costs 10 AIC; only 5 AIC left/);
  const exact = C.createWorld(state({ agents: [{ id: "existing", engine: "copilot" }] }), { economy: { budget: 10 } });
  const last = exact.addWorkflow({}, {});
  assert.equal(exact.economy().broken, true);
  assert.equal(exact.model.byId.get("existing").state, "failure");
  assert.equal(exact.model.byId.get(last).state, "failure");
  assert.equal(exact.dispatch(last), false);
  assert.equal(C.createWorld(state(), { economy: false }).economy(), null);
  assert.throws(() => C.createWorld(state(), { economy: { coins: 1 } }), /not an economy option/);
  assert.throws(() => C.defineWorkflow({ maxDailyAic: -1 }), /positive number of AI Credits/);
  const md = C.toMarkdown(C.createWorld(state({ agents: [{ id: "a", name: "A", engine: "copilot", workflow: { maxAic: 50, maxDailyAic: 200 } }] }), { economy: false }).model.byId.get("a"));
  assert.match(md, /^max-ai-credits: 50\nmax-daily-ai-credits: 200$/m);
});

test("workflow edits survive data updates, and new workflows can be added and dispatched", () => {
  const world = C.createWorld(state({ agents: [{ id: "a", name: "A", engine: "copilot" }] }), { seed: 1, economy: false });
  assert.equal(world.model.byId.get("a").workflow.on, "workflow_dispatch", "agents default to a manual workflow");
  const before = world.version;
  world.setWorkflow("a", { on: "schedule", outputs: ["create-issue"] });
  assert.ok(world.version > before);
  world.update(state({ agents: [{ id: "a", name: "A", engine: "copilot" }] }));
  assert.deepEqual(world.model.byId.get("a").workflow.outputs, ["create-issue"], "editor changes are kept across updates");
  assert.throws(() => world.setWorkflow("i1", {}), /unknown agent i1/);
  const id = world.addWorkflow({ outputs: ["create-issue"] }, { name: "Reporter" });
  assert.equal(world.model.byId.get(id).label, "Reporter");
  assert.equal(world.dispatch(id), true);
  run(world, 0.1);
  assert.equal(world.workflowStatus(id).running, true);
  run(world, 4);
  assert.equal(world.workflowStatus(id).running, false);
  assert.ok(world.model.entities.some(e => e.kind === "issue" && e.labels.includes("agentic-workflow")), "create-issue opened an issue");

  world.update(state({ agents: [{ id: "a", name: "A", engine: "copilot" }] }));
  assert.ok(world.model.byId.has(id), "factories added in the editor survive data updates");
  assert.ok(world.model.entities.some(e => e.kind === "issue" && e.labels.includes("agentic-workflow")), "workflow-created issues survive data updates");
});

test("scheduled workflows recur at the chosen cadence in game time", () => {
  for (const [schedule, interval] of /** @type {const} */ ([["1h", 20 / 24], ["12h", 10], [undefined, 20], ["1w", 140]])) {
    const world = C.createWorld(state({ agents: [
      { id: "a", name: "Scheduled", engine: "copilot", workflow: { on: "schedule", schedule, outputs: [] } },
    ] }), { economy: false });
    const times = [];
    world.on("workflow:triggered", event => { if (event.id === "a") times.push(world.time); });
    run(world, 2.2 * interval);
    assert.ok(times.length >= 2, `expected recurring ${schedule ?? "default"} triggers`);
    assert.ok(Math.abs(times[1] - times[0] - interval) < 0.04, `${schedule ?? "default"}: ${times}`);
  }
  assert.throws(() => C.defineWorkflow({ on: "schedule", schedule: "2h" }), /workflow\.schedule/);
});

test("people file issues: a zoned plot about a building, kept across updates, that triggers on: issues factories", () => {
  const data = state({ host: "https://github.com", runs: [{ id: "r1", name: "CI", status: "failure", url: "https://github.com/octo-org/engine/actions/runs/7" }],
    agents: [{ id: "a", name: "Triage", engine: "copilot", workflow: { on: "issues", outputs: ["add-comment"] } }] });
  const world = C.createWorld(data, { seed: 1, economy: false }), filed = [];
  world.on("issue:filed", e => filed.push(e));
  const id = world.fileIssue({ title: " Fix  CI ", labels: ["bug", "bug"], assignee: "mona", about: "r1" }, "Ducky");
  const issue = world.model.byId.get(id);
  assert.deepEqual([issue.kind, issue.label, issue.state, issue.labels, issue.assignee], ["issue", "Fix CI", "open", ["bug"], "mona"]);
  assert.ok(world.model.flows.some(f => f.from === id && f.to === "r1" && f.label === "about"), "a flow links the issue to its building");
  run(world, 0.1);
  assert.deepEqual(filed.map(e => [e.id, e.about, e.by]), [[id, "r1", "Ducky"]]);
  assert.equal(world.workflowStatus("a").running, true, "the new issue fires on: issues");
  world.update(data);
  assert.ok(world.model.byId.has(id), "filed issues survive data updates");
  assert.throws(() => world.fileIssue({ title: "  " }), /title is required/);
  assert.throws(() => world.fileIssue({ title: "x", assignee: "octocat" }), /assignee/);
  assert.throws(() => world.fileIssue({ title: "x", about: "nope" }), /unknown building/);
});

test("task agents walk to pending labs in FIFO order independently of workflow capacity and credits", () => {
  const labs = ["a", "b", "c", "d"].map(id => ({ id, engine: "copilot", lab: true, sessionPrompt: id, status: "pending" }));
  const world = C.createWorld(state({ agents: [...labs, { id: "factory", engine: "copilot" }], people: [] }),
    { seed: 1, economy: { budget: 0.01, build: 0 } });
  const sessions = () => labs.map(({ id }) => {
    const e = world.model.byId.get(id);
    return e.queuePosition ?? e.state;
  });
  world.dispatch("factory");
  world.step();
  assert.deepEqual(sessions(), [1, 2, 3, 4]);
  assert.deepEqual(world.npcs.map(n => n.target), ["a", "b"]);
  assert.equal(world.model.byId.get("factory").state, "running");
  world.replySession("d", "Keep my place");
  run(world, 2);
  assert.deepEqual(world.npcs.map(n => n.lot), ["a", "b"]);
  assert.deepEqual(sessions(), ["running", "running", 1, 2]);
  world.replySession("a", "More work");
  const worker = world.npcs.find(n => n.lot === "a"), phases = [];
  for (let i = 0; i < 4 * 30; i++) {
    if (worker.memory.phase !== phases.at(-1)) phases.push(worker.memory.phase);
    world.step();
  }
  assert.deepEqual(phases, ["think", "edit", "writeTests", "build", "test", "commitPush"]);
  assert.equal(world.economy().broken, true);
  assert.deepEqual(sessions(), ["running", "success", 1, 2]);
  assert.deepEqual(world.npcs.map(n => n.target || n.lot), ["a", "c"]);
  world.replySession("b", "Back to the end");
  assert.deepEqual(sessions(), ["running", 3, 1, 2]);
  const restored = C.createWorld(P.saveOf(world).data, { maxTaskAgents: 1 });
  run(restored, 6);
  assert.equal(restored.model.byId.get("c").state, "running");
  assert.equal(restored.model.byId.get("b").queuePosition, 2);
  assert.equal(restored.npcs.length, 1);
  run(restored, 16);
  assert.ok(labs.every(({ id }) => restored.model.byId.get(id).state === "success"));
  assert.equal(restored.npcs.length, 0);
  assert.throws(() => C.createWorld(state(), { maxTaskAgents: 0 }), /maxTaskAgents/);
});

test("lab spend counts completed jobs, not messages, and stays separate from the factory budget", () => {
  const lab = { id: "lab", engine: "copilot", lab: true, sessionPrompt: "Review", status: "running" };
  const world = C.createWorld({ agents: [lab] });
  run(world, 1);
  world.replySession("lab", "Check examples too");
  assert.equal(world.model.byId.get("lab").sessionAic, 0);
  run(world, 5);
  const cost = C.economy.cost.median.copilot;
  assert.equal(world.model.byId.get("lab").sessionAic, cost);
  const restored = C.createWorld(P.saveOf(world).data);
  restored.replySession("lab", "Check links");
  run(restored, 7);
  assert.equal(restored.model.byId.get("lab").sessionAic, cost * 2);
  assert.equal(restored.economy().spent, 0);
  assert.throws(() => C.normalize({ agents: [{ ...lab, sessionAic: -1 }] }), /sessionAic/);
});

test("standalone sessions keep the chosen lot and status across city updates and saves", () => {
  const data = state(), world = C.createWorld(data, { seed: 1, economy: false });
  const pull = world.plan.lots.get("p1");
  const lot = [0, 1, 2, 3].map(slot => L.lotAt(world.plan, L.PITCH * pull.bx + slot % 2 - 0.5, L.PITCH * pull.bz + (slot >> 1) - 0.5)).find(Boolean);
  const prompt = "Update the docs\nCheck the examples";
  assert.equal(lot.district, "pull");
  assert.throws(() => world.startSession(prompt, { x: L.roadAt(pull.bx), z: pull.z }), /empty lot/);
  assert.throws(() => world.startSession(prompt, pull), /empty lot/);
  const id = world.startSession(prompt, lot);
  assert.throws(() => world.startSession("Try another", lot), /empty lot/);
  assert.throws(() => world.dispatch(id), /unknown agent/);
  world.update(data);
  assert.partialDeepStrictEqual(world.model.byId.get(id), { label: "Update the docs", sessionPrompt: prompt, state: "pending", queuePosition: 1, lab: true });
  const saved = P.saveOf(world);
  const restored = C.createWorld(saved.data, { seed: 1, economy: false }, { lots: saved.lots });
  run(restored, 6);
  assert.partialDeepStrictEqual(restored.plan.lots.get(id), { bx: lot.bx, bz: lot.bz, slot: lot.slot });
  assert.partialDeepStrictEqual(restored.model.byId.get(id), { state: "success", sessionPrompt: prompt });
  assert.throws(() => restored.replySession(id, "  "), /Enter a prompt/);
  assert.throws(() => restored.replySession("p1", "Hello"), /Unknown simulated session/);
  restored.replySession(id, " Check the examples ");
  run(restored, 3);
  restored.replySession(id, "Check links too");
  run(restored, 2);
  assert.partialDeepStrictEqual(restored.model.byId.get(id), { state: "running", label: "Update the docs", sessionPrompt: "Check links too" });
  run(restored, 3);
  const reopened = C.createWorld(P.saveOf(restored).data);
  assert.partialDeepStrictEqual(reopened.model.byId.get(id), { state: "success", sessionPrompt: "Check links too",
    sessionHistory: [{ prompt, status: "success" }, { prompt: "Check the examples", status: "running" }] });
  assert.deepEqual(restored.model.entities.filter(e => e.kind === "pull").map(e => e.id), ["p1"]);
  const live = C.createWorld(data, {}, { live: true });
  assert.throws(() => live.startSession(prompt, lot), /live city/);
  assert.throws(() => live.replySession(id, prompt), /live city/);
});

test("an issue assigned to a coding agent summons its NPC, who opens a draft pull request beside the plot, marks it ready and leaves", () => {
  const world = C.createWorld(state({ issues: [{ id: "i1", assignee: "copilot" }, { id: "i2" }, { id: "i3" }] }), { seed: 1, economy: false }), events = [];
  world.on("*", e => { if (["agent:assigned", "pull:built", "pull:ready", "agent:left"].includes(e.type)) events.push(e); });
  run(world, 1);
  assert.equal(world.model.people.length, 2, "issues assigned in the initial data summon no one");
  const id = world.fileIssue({ title: "Add dark mode", assignee: "copilot" }, "Mona");
  assert.deepEqual(world.model.byId.get(id).timeline.map(e => e.text), ["Mona opened this issue", "Mona assigned Copilot"]);
  run(world, 0.1);
  const agent = world.model.people.find(p => p.avatar === "copilot");
  assert.deepEqual([agent.label, agent.visits, agent.script], ["Copilot coding agent", [id], "coder"]);
  assert.ok(world.npc(agent.id), "the coding agent walks the city");
  world.update(state());
  assert.ok(world.model.byId.has(agent.id), "the agent survives data updates");
  run(world, 40);
  const pr = world.model.entities.find(e => e.kind === "pull" && e.closes === id);
  assert.deepEqual([pr.label, pr.state, pr.author], ["Add dark mode", "open", "copilot"], "it built a pull request that closes the issue and marked it ready");
  assert.equal(pr.body, "Fixes Add dark mode\n\n**Changes**\n- Implemented the change requested in the issue\n- Added tests covering it\n- Built the project and ran the automated tests");
  assert.equal(C.createWorld(C.toState(world.model)).model.byId.get(pr.id).body, pr.body);
  assert.equal(world.model.byId.get(id).timeline.at(-1).text, "Copilot linked a pull request that will close this issue");
  const lot = world.plan.lots.get(pr.id), plot = world.plan.lots.get(id);
  assert.ok(Math.max(Math.abs(lot.bx - plot.bx), Math.abs(lot.bz - plot.bz)) <= 1, "the pull request stands beside the issue's plot");
  assert.equal(world.model.byId.has(agent.id), false, "the agent left");
  assert.equal(world.npc(agent.id), null);
  assert.deepEqual(events.map(e => e.type), ["agent:assigned", "pull:built", "pull:ready", "agent:left"]);
  assert.deepEqual(world.errors, []);
});

test("Copilot returns to its pull request to address review feedback that mentions @copilot", () => {
  const world = C.createWorld(state(), { seed: 1, economy: false }), events = [];
  world.on("*", e => { if (["agent:revising", "pull:revised", "agent:left"].includes(e.type)) events.push(e.type); });
  const issue = world.fileIssue({ title: "Add dark mode", assignee: "copilot" }, "Mona");
  run(world, 40);
  const pr = world.model.entities.find(e => e.kind === "pull" && e.closes === issue);
  assert.equal(pr.state, "open");
  events.length = 0;
  world.requestChanges(pr.id, "You", "Looks off, but no mention");
  run(world, 10);
  assert.deepEqual(events, [], "Copilot only acts on feedback that mentions it");
  const size = world.model.byId.get(pr.id).size;
  world.requestChanges(pr.id, "You", "@copilot please add a test for the contrast");
  run(world, 0.1);
  const agent = world.model.people.find(p => p.avatar === "copilot");
  assert.deepEqual(agent?.visits, [pr.id], "the agent works on the pull request itself");
  world.comment(pr.id, "@copilot and update the docs", "You");
  run(world, 0.1);
  assert.equal(world.model.people.filter(p => p.avatar === "copilot").length, 1, "one agent per pull request");
  run(world, 40);
  const after = world.model.byId.get(pr.id);
  assert.equal(after.state, "open");
  assert.equal(after.review, "", "pushing changes asks for a fresh review");
  assert.ok(after.size > size);
  assert.match(after.timeline.at(-1).text, /Copilot pushed changes/);
  assert.deepEqual(events, ["agent:revising", "pull:revised", "agent:left"]);
  assert.deepEqual(world.errors, []);
});

test("guidance affects only the running Copilot factory job", () => {
  const world = C.createWorld({ name: "octo-org/tests", issues: [{ id: "i1" }], agents: [
    { id: "p", name: "Tests", engine: "copilot", workflow: { outputs: ["create-pull-request"] } },
  ] }, { seed: 1, economy: false });
  assert.equal(world.steer("p", "Too early"), false);
  world.dispatch("p", "i1");
  world.step();
  assert.equal(world.steer("p", "Add regression tests", "Mona"), true);
  run(world, 5);
  assert.equal(world.steer("p", "Too late"), false);
  world.dispatch("p", "i1");
  run(world, 5);
  assert.deepEqual(world.model.entities.filter(e => e.kind === "pull").map(e => e.label),
    ["Tests: Add regression tests", "Tests: changes"]);
});

test("a coding agent walks out of Town Hall, works seated on its issue and walks back inside", () => {
  const world = C.createWorld(state(), { seed: 1, economy: false });
  const id = world.fileIssue({ title: "Add dark mode", assignee: "copilot" }, "Mona");
  world.step();
  const agentId = world.model.people.find(p => p.script === "coder").id, npc = () => world.npc(agentId), plot = world.plan.lots.get(id);
  const hall = world.plan.lots.get(C.HALL);
  assert.deepEqual([npc().px, npc().pz, npc().target], [hall.x, hall.z, id]);
  assert.ok(npc().walking && npc().x !== hall.x, "it steps out of Town Hall toward the issue");
  const construction = [];
  for (const event of ["pull:built", "pull:edited", "pull:ready"]) world.on(event, ({ id: pullId }) => {
    const pr = world.resolve(pullId);
    construction.push({ event, size: pr.size, height: pr.stack.top, state: pr.state, branch: pr.branch });
    assert.equal(npc().seated, id, "it works on the pull request from its seat");
  });
  for (let i = 0; i < 30 * 20 && !npc().seated; i++) world.step();
  assert.equal(npc().seated, id, "it sits on the issue's plot");
  assert.deepEqual([npc().x, npc().z, npc().lot, npc().walking], [plot.x, plot.z, id, false], "in the middle of the tile");
  assert.equal(world.snapshot().npcs.find(n => n.id === agentId).seated, id);
  const phases = [];
  for (let i = 0; i < 8 * 30 && npc().seated; i++) {
    world.step();
    const phase = npc()?.memory.phase;
    if (phase && phase !== phases.at(-1)) phases.push(phase);
  }
  assert.deepEqual(phases, ["think", "edit", "writeTests", "build", "test", "commitPush"]);
  assert.deepEqual(construction.map(c => c.event), ["pull:built", "pull:edited", "pull:ready"]);
  const [start, edit, ready] = construction;
  assert.equal(start.size, 0);
  assert.equal(edit.branch, start.branch);
  assert.equal(edit.state, "draft");
  assert.ok(edit.size > 0 && edit.height > start.height);
  assert.equal(ready.height, edit.height);
  assert.equal(world.model.entities.find(e => e.kind === "pull" && e.closes === id)?.state, "open");
  assert.deepEqual([npc().seated, npc().walking, npc().target], [null, true, C.HALL]);
  for (let i = 0; i < 30 * 20 && npc().walking; i++) world.step();
  assert.deepEqual([npc().lot, npc().x, npc().z, npc().seated], [C.HALL, hall.x, hall.z, null]);
  assert.notEqual(npc().px, hall.x, "it walks the last step inside before leaving");
  world.step();
  assert.equal(world.npc(agentId), null, "and left the city");
  assert.deepEqual(world.errors, []);
});

test("developers leave a teammate's draft alone while its author acquires flow", () => {
  const people = ["mona", "ducky", "tusk"].map(avatar => ({ id: avatar, avatar, script: "developer" }));
  const world = C.createWorld({ features: [{ id: "feature" }], people },
    { seed: 1, economy: false, simulation: { focusMinutes: 240 } });
  const ready = [], starts = [];
  world.on("pull:ready", ({ id }) => ready.push(world.resolve(id).size));
  world.on("pull:built", ({ id }) => {
    const author = world.npcs.find(n => n.memory.editing === id);
    starts.push(author?.memory.focus?.state);
  });
  run(world, 40);
  assert.ok(starts.length && starts.every(state => state === "concentrating"));
  assert.ok(ready.length && ready.every(size => size > 0));
  assert.deepEqual(world.errors, []);
});

test("developers leave the coding agent's draft alone through build and test", () => {
  const world = C.createWorld({ people: [{ id: "dev", avatar: "mona", script: "developer" }] }, { seed: 1, economy: false });
  const ready = [];
  world.on("pull:ready", ({ by }) => ready.push(by));
  world.fileIssue({ title: "Feature", assignee: "copilot" });
  run(world, 15);
  assert.deepEqual(ready, ["Copilot coding agent"]);
  assert.deepEqual(world.errors, []);
});

test("closing the issue stops pending edits or publication without discarding the draft", () => {
  for (const phase of ["edit", "build"]) {
    const world = C.createWorld({}, { seed: 1, economy: false });
    const issue = world.fileIssue({ title: "Feature", assignee: "copilot" });
    for (let i = 0; i < 600 && !world.npcs.some(n => n.memory.phase === phase); i++) world.step();
    const draft = world.model.entities.find(e => e.closes === issue);
    assert.equal(draft.size > 0, phase === "build");
    world.editIssue(issue, { state: "closed" });
    run(world, 15);
    const pull = world.resolve(draft.id);
    assert.deepEqual([pull.state, pull.size], ["draft", draft.size]);
    assert.equal(world.npcs.length, 0);
    assert.deepEqual(world.errors, []);
  }
});

test("successive NPC edits accumulate the scoped change only on simulated drafts", () => {
  const data = { pulls: [{ id: "p", branch: "work/topics", state: "draft", size: 19, work: { regions: ["form", "menu"] } }],
    people: ["mona", "ducky"].map(avatar => ({ id: avatar, avatar, visits: ["p"], script: "editor" })) };
  for (const live of [false, true]) {
    const world = fixture.createWorld(data, { game: "fixture" }, { live });
    const sizes = [];
    world.on("pull:edited", ({ size }) => sizes.push(size));
    run(world, 3);
    assert.deepEqual(world.errors, []);
    assert.deepEqual(sizes, live ? [] : [199, 379, 559, 739]);
    assert.equal(world.resolve("p").size, live ? 19 : 739);
  }
});

test("the agent script sits on the first issue it visits, stands by other buildings and follows data updates", () => {
  const data = state({ people: [{ id: "task-1", avatar: "copilot", visits: ["i1"], script: "agent" }] });
  const world = C.createWorld(data, { seed: 5, economy: false });
  run(world, 30);
  const npc = world.npc("task-1"), plot = world.plan.lots.get("i1");
  assert.deepEqual([npc.seated, npc.x, npc.z], ["i1", plot.x, plot.z]);
  assert.equal(world.model.byId.get("task-1").label, "Copilot coding agent");
  world.update(state({ pulls: [{ id: "p9", state: "open" }], people: [{ id: "task-1", avatar: "copilot", visits: ["p9"], script: "agent" }] }));
  run(world, 30);
  assert.deepEqual([npc.seated, npc.lot, npc.walking], [null, "p9", false], "a pull request is a building: it stands at the door");
  world.update(state({ people: [{ id: "task-1", avatar: "copilot", visits: [], script: "agent" }] }));
  run(world, 30);
  assert.equal(npc.lot, C.HALL, "with nothing to visit it waits at the town hall");
  assert.deepEqual(world.errors, []);
});

test("assigning an existing issue to an engine summons one coding agent, who builds a floor of the feature it is about", () => {
  const data = state({ features: [{ id: "f", title: "Search" }], flows: [{ from: "i2", to: "f", label: "about" }] });
  const world = C.createWorld(data, { seed: 2, economy: false });
  run(world, 0.5);
  const next = { ...data, issues: data.issues.map(i => i.id === "i2" ? { ...i, assignee: "claude" } : i) };
  world.update(next);
  world.update(next);
  run(world, 0.1);
  const agents = world.model.people.filter(p => p.script === "coder");
  assert.deepEqual(agents.map(p => [p.avatar, p.visits[0]]), [["claude", "i2"]], "one agent per issue");
  run(world, 40);
  const pr = world.model.entities.find(e => e.kind === "pull" && e.closes === "i2");
  assert.deepEqual([pr.feature, pr.author], ["f", "claude"]);
  assert.equal(pr.body, "", "other engines do not inherit Copilot's description");
  assert.equal(world.model.people.some(p => p.script === "coder"), false);
  assert.throws(() => world.code("i1", "octocat"), /producer/);
  assert.throws(() => world.code("nope"), /unknown issue/);
  world.editIssue("i3", { assignee: "codex" }, "Mona");
  run(world, 0.1);
  assert.deepEqual(world.model.people.filter(p => p.script === "coder").map(p => [p.avatar, p.visits[0]]), [["codex", "i3"]], "editing an issue's assignee summons too");
});

test("a coding agent gives up and leaves when its issue is closed first", () => {
  const world = C.createWorld(state(), { seed: 3, economy: false });
  const id = world.fileIssue({ title: "Flaky test", assignee: "codex" });
  run(world, 0.1);
  assert.ok(world.model.people.some(p => p.avatar === "codex"), "the agent came");
  const data = state();
  world.update({ ...data, issues: [...world.model.entities.filter(e => e.kind === "issue").map(e => ({ id: e.id, title: e.label, state: e.id === id ? "closed" : e.state, ...(e.assignee ? { assignee: e.assignee } : {}) }))] });
  run(world, 30);
  assert.equal(world.model.entities.some(e => e.kind === "pull" && e.closes === id), false);
  assert.equal(world.model.people.some(p => p.avatar === "codex"), false);
});

test("closed issues expire after a full game day and release their lots and references", () => {
  const world = C.createWorld(state({
    pulls: [{ id: "p1", closes: "i1" }], flows: [{ from: "i1", to: "p1" }],
  }), { economy: false });
  run(world, 5);
  world.editIssue("i1", { state: "closed" });
  run(world, 10);
  world.comment("i1", "Thanks");
  run(world, 10).step();
  assert.equal(world.model.byId.has("i1"), false);
  assert.equal(world.plan.lots.has("i1"), false);
  assert.equal(world.model.byId.get("p1").closes, "");
  assert.deepEqual(world.model.flows, []);
  assert.deepEqual(world.model.byId.get("d").visits, ["r1"]);
  assert.ok(world.model.byId.has("i2"));
});

test("reopening cancels expiry and closing again starts a fresh world-specific interval", () => {
  const world = C.createWorld({}, { closedIssueRetentionDays: 2 });
  const id = world.fileIssue({ title: "Fix CI" });
  world.editIssue(id, { state: "closed" });
  run(world, 30);
  world.editIssue(id, { state: "open" });
  run(world, 11);
  world.editIssue(id, { state: "closed" });
  run(world, 39);
  assert.ok(world.model.byId.has(id));
  run(world, 1);
  assert.equal(world.model.byId.has(id), false);
  world.update({});
  assert.equal(world.model.byId.has(id), false);
});

test("initially closed issues age only in simulations with retention enabled", () => {
  const data = { issues: [{ id: "done", state: "closed" }] };
  for (const [game, options] of [[{ closedIssueRetentionDays: 0 }, {}], [{}, { live: true }], [{}, { history: true }]]) {
    assert.ok(run(C.createWorld(data, game, options), 21).model.byId.has("done"));
  }
  const world = run(C.createWorld(data), 19);
  assert.ok(world.model.byId.has("done"));
  assert.equal(run(world, 1).model.byId.has("done"), false);
  assert.throws(() => C.defineGame({ closedIssueRetentionDays: -1 }), /closedIssueRetentionDays/);
});

test("people edit issues: title, labels, assignee, about and state change in place and survive updates", () => {
  const data = state({ runs: [{ id: "r1", name: "CI", status: "failure" }] });
  const world = C.createWorld(data, { seed: 1, economy: false }), edited = [];
  world.on("issue:edited", e => edited.push(e));
  const id = world.fileIssue({ title: "Fix CI", labels: ["bug"], assignee: "mona", about: "r1" }, "You");
  assert.deepEqual(world.editIssue(id, { title: "Fix CI" }), [], "an unchanged issue reports no changes");
  assert.deepEqual(world.editIssue(id, { title: " Make  CI green ", labels: ["enhancement"], assignee: "", about: "i1", state: "closed" }, "Ducky"),
    ["title", "labels", "assignee", "about", "state"]);
  const issue = world.model.byId.get(id);
  assert.deepEqual([issue.label, issue.labels, issue.assignee, issue.state], ["Make CI green", ["enhancement"], "", "closed"]);
  assert.deepEqual(world.model.flows.filter(f => f.from === id).map(f => [f.to, f.label]), [["i1", "about"]], "the about flow moves to the new building");
  run(world, 0.1);
  assert.deepEqual(edited.map(e => [e.id, e.state, e.by]), [[id, "closed", "Ducky"]]);
  world.update(data);
  assert.equal(world.model.byId.get(id).label, "Make CI green", "edits to filed issues survive data updates");
  assert.deepEqual(world.editIssue("i1", { labels: ["question"] }), ["labels"], "data issues are editable too");
  assert.deepEqual(world.model.byId.get("i1").labels, ["question"]);
  assert.throws(() => world.editIssue("r1", { title: "x" }), /unknown issue/);
  assert.throws(() => world.editIssue(id, { title: " " }), /editIssue: title is required/);
  assert.throws(() => world.editIssue(id, { state: "merged" }), /state/);
  assert.throws(() => world.editIssue(id, { about: id }), /about itself/);
});

test("issue descriptions preserve Markdown and the timeline follows the issue through saved state", () => {
  const world = C.createWorld({ issues: [{ id: "other", body: "Unrelated" }] }, { seed: 1 });
  const id = world.fileIssue({ title: "Repair the clock", body: "Start here" }, "You");
  const body = "## Steps\r\n\r\n    check the gears\r\n";
  assert.deepEqual(world.editIssue(id, { body }, "Ducky"), ["body"]);
  assert.deepEqual(world.editIssue(id, { body }), [], "resaving the same description does not record another edit");
  assert.throws(() => world.editIssue(id, { body: "x".repeat(4001) }), /body must be text of at most 4000/);
  const reopened = C.createWorld(C.toState(world.model), { seed: 1 });
  const issue = reopened.model.byId.get(id);
  assert.equal(issue.body, "## Steps\n\n    check the gears\n");
  assert.deepEqual(issue.timeline.map(e => e.text), ["You opened this issue", "Ducky edited this issue (description)"]);
  assert.deepEqual(reopened.model.byId.get("other").timeline, []);
  assert.deepEqual(reopened.editIssue(id, { body: "" }), ["body"]);
  assert.equal(reopened.model.byId.get(id).body, "");
});

test("PR feedback survives save and comments leave the review verdict alone", () => {
  const world = C.createWorld({ pulls: [{ id: "p", state: "draft", checks: "failure" }] });
  const comments = [], verdicts = [];
  world.on("comment:added", e => comments.push(e.text));
  world.on("pull:reviewed", e => verdicts.push(e.verdict));
  assert.equal(world.approve("p", "You"), false);
  assert.equal(world.comment("p", "Still working?", "You"), true);
  world.markReady("p");
  const feedback = `Check the boundary:\n${"x".repeat(100)}`;
  assert.ok(world.requestChanges("p", "You", feedback));
  assert.ok(world.comment("p", "See the last frame.", "You"));
  assert.equal(world.resolve("p").review, "changes");
  assert.ok(world.approve("p", "You", "Looks good."));
  world.step();
  const saved = C.createWorld(C.toState(world.model)).resolve("p");
  assert.deepEqual(comments, ["Still working?", "See the last frame."]);
  assert.deepEqual(verdicts, ["changes", "approved"]);
  assert.deepEqual(saved.timeline.map(entry => entry.body), [comments[0], feedback, comments[1], "Looks good."]);
  assert.deepEqual([saved.review, saved.checks, saved.state], ["approved", "failure", "open"]);
});

test("issue assignments and removals appear once in the saved timeline", () => {
  const world = C.createWorld({ issues: [{ id: "i" }] }, { seed: 1 });
  world.editIssue("i", { assignee: "copilot" }, "Mona");
  world.editIssue("i", { assignee: "copilot" }, "Mona");
  world.editIssue("i", { assignee: "ducky", title: "New title" }, "Mona");
  world.editIssue("i", { assignee: "" }, "Mona");
  const saved = C.createWorld(C.toState(world.model));
  assert.deepEqual(saved.model.byId.get("i").timeline.map(e => e.text), [
    "Mona assigned Copilot", "Mona edited this issue (title)", "Mona unassigned Copilot",
    "Mona assigned Ducky", "Mona unassigned Ducky",
  ]);
});

test("issue comments keep Markdown in saved activity and fire issue_comment without editing the issue", () => {
  const world = C.createWorld({ issues: [{ id: "i", state: "closed", body: "Unchanged" }],
    agents: [{ id: "a", engine: "copilot", workflow: { on: "issue_comment", outputs: ["noop"] } }] }, { seed: 1 });
  const comments = [];
  world.on("comment:added", e => comments.push([e.target, e.by, e.text]));
  assert.equal(world.comment("i", " \n "), false);
  assert.throws(() => world.comment("i", "x".repeat(4001)), /at most 4000/);
  const message = `## Notes\n\n    ${"x".repeat(240)}`;
  assert.equal(world.comment("i", message, "Mona"), true);
  world.step();
  assert.deepEqual(comments, [["i", "Mona", message]]);
  assert.equal(world.workflowStatus("a").target, "i");
  const issue = C.createWorld(C.toState(world.model)).model.byId.get("i");
  assert.equal(issue.body, "Unchanged");
  assert.equal(issue.state, "closed");
  assert.deepEqual(issue.timeline, [{ text: "Mona commented", time: "0:00", body: message }]);
});

test("players build on free lots in any district: lotAt finds them, and new issues and factories take the chosen lot", () => {
  const world = C.createWorld(state(), { seed: 1, economy: false }), plan = world.plan;
  const issues = [...plan.blocks.values()].find(b => b.kind === "issue");
  const slot = issues.slots.indexOf(null), x = L.PITCH * issues.bx + (slot % 2) - 0.5, z = L.PITCH * issues.bz + (slot >> 1) - 0.5;
  assert.ok(slot >= 0, "the issues district has a free lot");
  const free = L.lotAt(plan, x + 0.3, z - 0.3);
  // A factory is 2x1, so it needs the free lot's row partner too.
  const kinds = issues.slots[slot ^ 1] == null ? ["issue", "agent"] : ["issue"];
  assert.deepEqual(free, { bx: issues.bx, bz: issues.bz, slot, x, z, kinds, district: "issue" });
  const taken = plan.lots.get("i1");
  assert.equal(L.lotAt(plan, taken.x, taken.z), null, "a built lot is not free");
  assert.equal(L.lotAt(plan, 0, 0), null, "nor is the town hall block");
  assert.equal(L.lotAt(plan, L.roadAt(issues.bx), z), null, "nor a street");
  const b = plan.bounds, open = [];
  for (let bz = b.minBz; bz <= b.maxBz; bz++) for (let bx = b.minBx; bx <= b.maxBx; bx++) if (!plan.blocks.has(L.keyOf(bx, bz)) && !plan.terrain.has(L.keyOf(bx, bz)) && !plan.map.zoned.has(L.keyOf(bx, bz))) open.push([bx, bz]);
  const park = L.lotAt(plan, L.PITCH * open[0][0] + 0.5, L.PITCH * open[0][1] + 0.5);
  assert.deepEqual([park.kinds, park.district], [["issue", "agent"], null], "open parkland takes either");
  const id = world.fileIssue({ title: "Here" }, "You", { lot: free });
  assert.deepEqual([world.plan.lots.get(id).bx, world.plan.lots.get(id).bz, world.plan.lots.get(id).slot], [free.bx, free.bz, free.slot]);
  const agent = world.addWorkflow({}, { lot: park });
  assert.deepEqual([world.plan.lots.get(agent).bx, world.plan.lots.get(agent).bz, world.plan.lots.get(agent).slot], [park.bx, park.bz, park.slot & ~1], "the 2x1 factory takes the chosen lot's row");
  const beside = L.lotAt(world.plan, L.PITCH * park.bx + 0.5 - (park.slot % 2), L.PITCH * park.bz + 0.5 - (park.slot >> 1));
  assert.equal(beside.district, "agent", "the factory zoned its block for agents");
  const there = world.fileIssue({ title: "Among the factories" }, "You", { lot: beside });
  assert.deepEqual([world.plan.lots.get(there).bx, world.plan.lots.get(there).bz, world.plan.lots.get(there).slot], [beside.bx, beside.bz, beside.slot], "an issue builds in the agents district");
  const pairOf = b => [0, 2].find(i => b.slots[i] == null && b.slots[i + 1] == null) ?? -1;
  const pulls = [...world.plan.blocks.values()].find(b => b.kind === "pull" && !b.pinned && pairOf(b) >= 0);
  assert.ok(pulls, "a pull request block has a free row");
  const pullSlot = pairOf(pulls), pullLot = L.lotAt(world.plan, L.PITCH * pulls.bx + (pullSlot % 2) - 0.5, L.PITCH * pulls.bz + (pullSlot >> 1) - 0.5);
  assert.deepEqual([pullLot.kinds, pullLot.district], [["issue", "agent"], "pull"], "pull request blocks take issues and factories too");
  const factory = world.addWorkflow({}, { lot: pullLot });
  assert.deepEqual([world.plan.lots.get(factory).bx, world.plan.lots.get(factory).bz, world.plan.lots.get(factory).slot], [pulls.bx, pulls.bz, pullSlot]);
  assert.equal(world.plan.blocks.get(L.keyOf(pulls.bx, pulls.bz)).kind, "pull", "the block keeps its district");
  world.update(state());
  assert.deepEqual([world.plan.lots.get(id).bx, world.plan.lots.get(id).slot], [free.bx, free.slot], "the chosen lot is kept across updates");
  assert.deepEqual([world.plan.lots.get(there).bx, world.plan.lots.get(there).bz, world.plan.lots.get(there).slot], [beside.bx, beside.bz, beside.slot], "so is a lot in another district");
  assert.deepEqual([world.plan.lots.get(factory).bx, world.plan.lots.get(factory).bz, world.plan.lots.get(factory).slot], [pulls.bx, pulls.bz, pullSlot]);
  assert.equal(world.plan.blocks.get(L.keyOf(pulls.bx, pulls.bz)).kind, "pull");
});

test("ambient links follow direct work descendants once, not mentions, blockers or missing lots", () => {
  const model = C.normalize({
    issues: [
      { id: "epic", number: 1, related: [{ relation: "subIssue", ref: "#2" }] },
      { id: "task", number: 2, related: [{ relation: "parent", ref: "epic" }, { relation: "subIssue", ref: "#99" }] },
      { id: "other", body: "See #1", related: [{ relation: "blocks", ref: "task" }] },
    ],
    pulls: [{ id: "fix", closes: "task" }],
    runs: [{ id: "ci", for: "fix" }],
    agents: [{ id: "agent", engine: "copilot", for: "task" }],
    flows: [{ from: "epic", to: "branch", label: "about" }, { from: "other", to: "branch" }],
  });
  const plan = L.layout(model);
  const pairs = () => descendantPaths(model, plan).map(({ from, to }) => `${from}>${to}`).sort();
  assert.deepEqual(pairs(), ["branch>epic", "epic>task", "fix>ci", "task>agent", "task>fix"]);
  const parent = descendantPaths(model, plan).find(p => p.from === "epic");
  assert.deepEqual(parent, layerPaths({ relations: ["subIssue"] }, model, plan).paths[0]);
  assert.ok(parent.path.length > 2 && parent.path.every(({ x, z }, i, path) => !i || x === path[i - 1].x || z === path[i - 1].z));
  plan.lots.delete("task");
  assert.deepEqual(pairs(), ["branch>epic", "fix>ci"]);
});

test("circuit dots use the line colour at half opacity in the blended pass", () => {
  const solid = buffer(), alpha = buffer(), signals = [];
  const T = { bg: [0, 0, 0], road: [0, 0, 0], accent: [0.25, 0.5, 1] };
  const path = [{ x: 0, z: 0 }, { x: 3, z: 0 }];
  buildLayer({ solid, T, c: (rgb, a, glow) => [...rgb, a, glow] }, [{ from: "a", to: "b", path, length: 3 }], "accent", null, signals);
  drawSignals({ alpha, time: 1 }, signals);
  assert.deepEqual([...alpha.view().slice(6, 10)], [...T.accent, 0.5]);
});

test("circuit dots follow the source-to-target direction around corners and down a tower", () => {
  const centre = (path, time, vertical = false) => {
    const alpha = buffer();
    drawSignals({ alpha, time }, [{ path, vertical, distance: 2, count: 1, phase: 0, light: [1, 1, 1, 0.5] }]);
    const vertices = alpha.view();
    return [0, 1, 2].map(axis => {
      const coords = vertices.filter((_, i) => i % STRIDE === axis);
      return (Math.min(...coords) + Math.max(...coords)) / 2;
    });
  };
  const road = [{ x: 1, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 1 }];
  const [x1, , z1] = centre(road, 0.4), [x2, , z2] = centre(road, 1.2);
  assert.ok(x1 > 0 && x1 < 1 && z1 === 0);
  assert.ok(x2 === 0 && z2 > 0 && z2 < 1);
  const tower = [{ x: 0, y: 2, z: 0 }, { x: 0, y: 0, z: 0 }];
  assert.ok(centre(tower, 0.4, true)[1] > centre(tower, 1.2, true)[1]);
});

test("an issue is a low zoned plot: its Octicon on the ground, stakes while open, cones and a trailer once assigned", () => {
  const rgb = [0.5, 0.5, 0.5], T = Object.fromEntries(["road", "fg", "bg", "park", "building", "roof", "open", "done", "idle", "warn"].map(k => [k, rgb]));
  const draw = e => {
    const g = buffer(); STRUCTURES.issue({ T, solid: g, c: (col, a = 1, glow = 0) => [...col, a, glow] }, e, { x: 0, z: 0 }, 0);
    const v = g.view(), ys = []; for (let i = 1; i < v.length; i += STRIDE) ys.push(v[i]);
    return { count: g.count, top: Math.max(...ys) };
  };
  const open = draw({ state: "open", assignee: null }), assigned = draw({ state: "open", assignee: "copilot" }), closed = draw({ state: "closed", assignee: "copilot" });
  for (const d of [open, assigned, closed]) assert.ok(d.top <= 0.2 + 1e-6, `no house: the plot stays low (${d.top})`);
  assert.ok(assigned.count > open.count && open.count > closed.count, "cones and a trailer once assigned; a closed plot drops its stakes");
  const notPlanned = draw({ state: "closed", closeReason: "not planned" });
  assert.ok(notPlanned.count < closed.count, "the slash replaces both strokes of the checkmark");
});

test("the issue tool prefills a permit from its target and links GitHub's new issue page", () => {
  const model = C.normalize(state({ host: "https://github.com", runs: [{ id: "r1", name: "CI", status: "failure", url: "https://github.com/octo-org/engine/actions/runs/7" }],
    agents: [{ id: "a", name: "Docs", engine: "claude" }] }));
  assert.deepEqual(I.suggestIssue(model.byId.get("r1")), { title: "Fix failing run: CI", body: "", labels: ["bug"], assignee: "", about: "r1" });
  assert.equal(I.suggestIssue(model.byId.get("a")).assignee, "claude", "pointing at an agent factory assigns its engine");
  assert.equal(I.suggestIssue(model.people.find(p => p.avatar === "ducky")).assignee, "ducky", "pointing at a person assigns them");
  assert.deepEqual(I.suggestIssue(null), { title: "", body: "", labels: [], assignee: "", about: "" });
  assert.equal(I.newIssueUrl(model, { title: "Fix CI & more", labels: ["bug", "good first issue"], about: "r1" }),
    "https://github.com/octo-org/engine/issues/new?title=Fix%20CI%20%26%20more&labels=bug%2Cgood%20first%20issue&body=Related%20to%20https%3A%2F%2Fgithub.com%2Focto-org%2Fengine%2Factions%2Fruns%2F7");
  assert.equal(I.newIssueUrl(C.normalize(state({ host: false })), { title: "x" }), "", "no link without a repository host");
});

test("issue body templates substitute labels literally and bound the expanded draft", () => {
  const target = { kind: "issue", id: "i", label: "$& $' $` $$ <b>" };
  const templates = [{ kind: "issue", body: "Inspect {label}\r\nAgain: {label}" }];
  const expected = `Inspect ${target.label}\nAgain: ${target.label}`;
  assert.equal(I.suggestIssue(target, templates).body, expected);
  assert.equal(I.suggestIssue(target, [{ kind: "issue", body: "{label}".repeat(600) }]).body,
    target.label.repeat(600).slice(0, I.MAX_BODY));
  assert.equal(I.suggestIssue(target, [{ kind: "run", body: "no" }]).body, "");
});

// A minimal in-memory IndexedDB factory: open/upgrade, one object store, get/getAllKeys/put/delete/clear.
const fakeIndexedDB = () => {
  const dbs = new Map(), later = fn => setTimeout(fn, 0);
  const request = (run, tx) => { const r = {}; later(() => { try { r.result = run(); r.onsuccess?.(); } catch (e) { r.error = e; r.onerror?.(); } tx?.done(); }); return r; };
  return {
    dbs,
    open(name) {
      const r = {};
      later(() => {
        const fresh = !dbs.has(name), stores = dbs.get(name) || new Map();
        dbs.set(name, stores);
        r.result = {
          objectStoreNames: { contains: s => stores.has(s) },
          createObjectStore: s => stores.set(s, new Map()),
          close() {},
          transaction(s, mode) {
            const data = stores.get(s), tx = { done: () => later(() => tx.oncomplete?.()) };
            const clone = v => (v === undefined ? undefined : structuredClone(v));
            tx.objectStore = () => ({
              get: k => request(() => clone(data.get(k)), tx),
              getAllKeys: () => request(() => [...data.keys()].sort(), tx),
              put: (v, k) => request(() => { if (mode !== "readwrite") throw new Error("read only"); data.set(k, clone(v)); return k; }, tx),
              delete: k => request(() => { data.delete(k); }, tx),
              clear: () => request(() => { data.clear(); }, tx),
            });
            return tx;
          },
        };
        if (fresh) r.onupgradeneeded?.();
        r.onsuccess?.();
      });
      return r;
    },
  };
};

test("openSaved keeps every repository's city in one IndexedDB database per deployment, and listSaved finds them", async () => {
  const indexedDB = fakeIndexedDB();
  assert.equal(C.dbName({ location: { hostname: "octo.github.io", pathname: "/town/play/index.html" } }), "repotown-city:/town/", "a Pages project site");
  assert.equal(C.dbName({ location: { hostname: "octo.github.io", pathname: "/" } }), "repotown-city:/", "a Pages user site");
  assert.equal(C.dbName({ location: { hostname: "games.example.com", pathname: "/town/" } }), "repotown-city:/", "any other origin is one deployment");
  assert.equal(C.dbName({ database: "mine" }), "mine");
  await assert.rejects(C.openSaved("", { indexedDB }), /repository name/);
  assert.equal(await C.openSaved("octo/city", { indexedDB: null }), null, "no IndexedDB: no saved city");
  const where = { indexedDB, location: { hostname: "octo.github.io", pathname: "/talk/" } };
  const db = await C.openSaved("octo/city", where);
  assert.deepEqual([db.name, db.repo], ["repotown-city:/talk/", "octo/city"]);
  assert.equal(await db.get("state"), null);
  await db.put("state", { data: { name: "octo/city" }, n: 1 });
  await db.put("github", { repo: "octo/city" });
  assert.deepEqual(await db.get("state"), { data: { name: "octo/city" }, n: 1 });
  await (await C.openSaved("synthetic/empty", where)).put("state", {});
  await (await C.openSaved("octo/other", { indexedDB, database: "elsewhere" })).put("state", {});
  assert.deepEqual([...indexedDB.dbs.keys()], ["repotown-city:/talk/", "elsewhere"], "one database per deployment, not per repository");
  assert.deepEqual(await C.listSaved(where), ["octo/city", "synthetic/empty"], "the deployment's cities, by repository name");
  await db.clear();
  assert.deepEqual([await db.get("state"), await db.get("github")], [null, null], "clear forgets the city");
  assert.deepEqual(await C.listSaved(where), ["synthetic/empty"], "and only that city");
});

test("a synthetic city round-trips through its save: state, lots and the player's chosen lots", async () => {
  const empty = C.emptyCity();
  assert.equal(empty.name, "synthetic/empty");
  assert.equal(C.normalize(empty).entities.filter(e => e.kind !== "hall").length, 0, "the empty city has nothing but the town hall");
  // p1 stands on a lot far from its district, as when a player built it there.
  const far = { bx: 5, bz: -4, slot: 2 };
  const world = C.createWorld(state(), { seed: "s" }, { lots: { p1: far, nope: far, i1: null } });
  assert.deepEqual(C.lotsOf(world.plan).p1, far, "options.lots places a building on its saved lot");
  assert.notDeepEqual(C.lotsOf(C.createWorld(state(), { seed: "s" }).plan).p1, far, "zoning alone puts it elsewhere");
  assert.equal(C.lotsOf(world.plan).branch, undefined, "the town hall has no lot to save");
  const save = P.saveOf(world);
  assert.equal(P.loadOf(save), save);
  assert.equal(P.loadOf({ data: {} }), null, "another format is not a save");
  const restored = C.createWorld(JSON.parse(JSON.stringify(save.data)), { seed: "s" }, { lots: JSON.parse(JSON.stringify(save.lots)) });
  assert.deepEqual(C.lotsOf(restored.plan), C.lotsOf(world.plan), "every building reopens on its lot");
  const entities = w => w.model.entities.map(e => [e.kind, e.id, e.state, e.label]);
  assert.deepEqual(entities(restored), entities(world), "and every building comes back as it was");

  const db = await C.openSaved("octo-org/engine", { indexedDB: fakeIndexedDB() });
  const timer = { setTimeout: () => 1, clearTimeout() {} };
  const saver = P.autosave(world, db, { timer });
  await saver.flush();
  assert.equal(await db.get("state"), null, "nothing changed since the city opened: nothing to save");
  const now = C.toState(world.model);
  world.update({ ...now, issues: [...now.issues, { id: "i9", title: "New" }] });
  await saver.flush();
  const saved = await db.get("state");
  assert.equal(saved.format, P.FORMAT);
  assert.deepEqual(saved.data.issues.map(i => i.id), ["i1", "i2", "i3", "i9"]);
  assert.deepEqual(saved.lots.p1, far);
  saver.stop();
});

const restRepo = {
  full_name: "octo/pub", html_url: "https://github.com/octo/pub", default_branch: "main", owner: { login: "octo" }, stargazers_count: 42,
};
const restPoll = () => ({
  repo: restRepo,
  issues: [
    { number: 1, title: "Open bug", state: "open", created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-02T00:00:00Z", labels: [{ name: "bug" }], assignees: [{ login: "Copilot" }], user: { login: "alice" }, author_association: "NONE", html_url: "https://github.com/octo/pub/issues/1" },
    { number: 2, title: "A pull request in the issues list", state: "open", pull_request: {}, created_at: "2026-01-01T00:00:00Z" },
    { number: 3, title: "Old idea", state: "closed", state_reason: "not_planned", created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-03T00:00:00Z", labels: [], assignees: [], user: { login: "octo" }, author_association: "OWNER" },
  ],
  pulls: [
    { number: 4, title: "Fix the bug", state: "open", draft: false, body: "Fixes #1", head: { ref: "fix" }, user: { login: "octo" }, author_association: "OWNER", updated_at: "2026-01-04T00:00:00Z", html_url: "https://github.com/octo/pub/pull/4" },
    { number: 5, title: "Shipped", state: "closed", merged_at: "2026-01-05T00:00:00Z", user: { login: "dependabot[bot]" }, updated_at: "2026-01-05T00:00:00Z" },
    { number: 6, title: "WIP", state: "open", draft: true, user: { login: "bob" }, author_association: "CONTRIBUTOR", updated_at: "2026-01-06T00:00:00Z" },
  ],
  workflows: [{ id: 10, name: "CI", path: ".github/workflows/ci.yml", state: "active" }, { id: 11, name: "Triage", path: ".github/workflows/triage.lock.yml", state: "active" }],
  runs: [
    { id: 100, workflow_id: 10, name: "CI", status: "completed", conclusion: "failure", head_branch: "main", updated_at: "2026-01-06T00:00:00Z" },
    { id: 99, workflow_id: 10, name: "CI", status: "completed", conclusion: "success", head_branch: "main" },
    { id: 101, workflow_id: 11, name: "Triage", status: "in_progress", head_branch: "main" },
  ],
});

test("public related work keeps all closing issues, mentions and off-town references separate", () => {
  const raw = restPoll();
  Object.assign(raw.pulls[0], { body: "Fixes #1, resolves #3. Closes Other/Repo#1. See #6, https://github.com/octo/pub/pull/6 and `#99`. https://example.org/octo/pub/issues/12",
    requested_reviewers: [{ login: "review-person" }], requested_teams: [{ slug: "private-team" }] });
  const data = C.fromRest(raw);
  const { byId } = C.normalize(data);
  const pull = byId.get("pull-4");
  assert.deepEqual(pull.related.map(r => [r.relation, r.id || r.url]), [
    ["closes", "issue-1"], ["closes", "issue-3"], ["closes", "https://github.com/other/repo/issues/1"], ["mentions", "pull-6"],
  ]);
  assert.deepEqual(byId.get("issue-3").related.map(r => r.relation), ["closedBy"]);
  assert.deepEqual(byId.get("pull-6").related.map(r => r.relation), ["mentionedBy"]);
  assert.deepEqual(pull.reviewers, ["ducky", "team"]);
  assert.doesNotMatch(JSON.stringify(data), /review-person|private-team|Fixes #1/);
});

test("related work resolves in the source repository and deduplicates inverse relationships", () => {
  const { byId } = C.normalize({ name: "town/main", host: false, issues: [
    { id: "local", number: 1 }, { id: "remote", number: 1, repo: "other/repo", related: [{ relation: "blocks", ref: "task" }] },
    { id: "task", repo: "other/repo", number: 2, related: [{ relation: "blockedBy", ref: "#1" }, { relation: "parent", ref: "#8" }] },
  ] });
  assert.deepEqual(byId.get("local").related, []);
  assert.deepEqual(byId.get("task").related.map(r => [r.relation, r.ref, r.url]), [["blockedBy", "other/repo#1", ""], ["parent", "other/repo#8", ""]]);
  assert.throws(() => C.normalize({ issues: [{ id: "bad", related: [{ relation: "blocks", ref: "missing" }] }] }), /unknown related work/);
});

test("fromRest maps an anonymous REST poll to city data without logins", () => {
  const d = C.fromRest(restPoll());
  assert.equal(d.name, "octo/pub");
  assert.deepEqual(d.branch, { name: "main", status: "failure", url: "https://github.com/octo/pub/tree/main" }, "the default branch's newest CI run sets the hall");
  assert.deepEqual(d.issues.map(i => [i.id, i.state, i.assignee ?? ""]), [["issue-1", "open", "copilot"], ["issue-3", "closed", ""]], "pull requests leave the issues list");
  assert.equal(C.normalize(d).byId.get("issue-3").closeReason, "not planned");
  assert.equal(C.normalize(d).byId.get("pull-4").branch, "fix");
  assert.deepEqual(d.pulls.map(p => [p.id, p.state, p.author ?? "", p.closes ?? "", p.review ?? ""]),
    [["pull-4", "open", "mona", "issue-1", "pending"], ["pull-5", "merged", "", "", "approved"], ["pull-6", "draft", "ducky", "", ""]]);
  assert.deepEqual(d.runs.map(r => [r.id, r.status, r.for]), [["run-100", "failure", "branch"]], "each workflow's newest run");
  assert.deepEqual(d.agents.map(a => [a.id, a.name, a.status]), [["agent-11", "Triage", "running"]], "gh-aw lock files are agent factories");
  assert.ok(!JSON.stringify(d).match(/alice|bob|"octo"/), "no logins reach the data");
  assert.equal(C.normalize(d).entities.length > 5, true);
  assert.equal(C.parseRepo("https://github.com/octo/pub.git"), "octo/pub");
  assert.equal(C.parseRepo(" octo/pub/ "), "octo/pub");
  assert.throws(() => C.parseRepo("octo"), /owner\/name/);
  assert.throws(() => C.parseRepo("../etc/passwd"), /owner\/name/);
});

test("public CI uses the newest default-branch run even when a PR owns the factory", () => {
  const raw = restPoll();
  raw.runs.unshift({ ...raw.runs[0], id: 102, head_branch: "fix", conclusion: "success" });
  const data = C.fromRest(raw);
  assert.equal(data.branch.status, "failure");
  assert.equal(data.runs[0].for, "pull-4");
  raw.runs[1].conclusion = "cancelled";
  assert.equal(C.fromRest(raw).branch.status, "pending");
});

test("the preview host defaults the City client unless the game specifies a host", t => {
  const previous = globalThis.document;
  t.after(() => { if (previous === undefined) delete globalThis.document; else globalThis.document = previous; });
  Object.assign(globalThis, { document: { querySelector: selector => selector === 'meta[name="repotown-city-host"]' ? { content: "https://git.example.org" } : null } });
  assert.equal(C.publicRepo("https://git.example.org/octo/pub").url, "https://git.example.org/octo/pub");
  assert.equal(C.publicRepo("octo/pub", { host: "https://github.com" }).url, "https://github.com/octo/pub");
});

test("publicRepo keeps Enterprise REST requests, links and cached snapshots on the selected deployment", async () => {
  assert.equal(C.parseRepo("octo.ghe.com/dev_octo/pub", { host: "https://octo.ghe.com" }), "dev_octo/pub");
  const store = await C.openSaved("octo/pub", { indexedDB: fakeIndexedDB() });
  await store.put("github", { repo: "octo/pub", fetched: Date.now(), data: { host: "https://github.com" } });
  for (const [host, base, api] of [
    ["https://git.example.org:8443", "https://git.example.org:8443/api/v3"],
    ["https://octo.ghe.com", "https://api.octo.ghe.com"],
    ["https://octo.ghe.com", "https://rest.example.org/custom", "https://rest.example.org/custom/"],
  ]) {
    const calls = [];
    const fetch = async (url, init) => {
      calls.push(url);
      assert.equal(init.credentials, "omit");
      return { ok: true, json: async () => calls.length === 1 ? { full_name: "octo/pub" } : [] };
    };
    const client = C.publicRepo(`${host}/octo/pub.git`, { host: `${host}/`, api, fetch, store });
    assert.equal(client.url, `${host}/octo/pub`);
    client.start();
    await client.ready;
    await client.refresh();
    client.stop();
    assert.equal(client.error, "");
    assert.deepEqual(calls.map(url => url.split("?")[0]), ["", "/issues", "/pulls", "/actions/workflows", "/actions/runs", "/deployments", "/releases"]
      .map(path => `${base}/repos/octo/pub${path}`));
    assert.equal(client.data.branch.url, `${host}/octo/pub/tree/main`);
    assert.throws(() => C.parseRepo("https://github.com/octo/pub", { host }), /owner\/name/);
  }
  store.close();
});

test("public source browsing stays on the default branch and previews only small text files", async () => {
  const base = "https://api.github.com/repos/octo/pub";
  const replies = new Map([
    [base, { ...restRepo, default_branch: "release/next" }],
    [`${base}/contents?ref=release%2Fnext`, [{ name: "a #.js", type: "file", url: "https://other.example" }]],
    [`${base}/contents/a%20%23.js?ref=release%2Fnext`, { type: "file", content: Buffer.from("café").toString("base64") }],
    [`${base}/contents/image?ref=release%2Fnext`, { type: "file", content: "AA==" }],
    [`${base}/contents/large?ref=release%2Fnext`, { type: "file", size: 65537 }],
  ]);
  const client = C.publicRepo("octo/pub", { fetch: async url => Response.json(replies.get(url) ?? []) });
  await client.refresh();
  assert.deepEqual((await client.browse("")).entries, [{ name: "a #.js", type: "file" }]);
  assert.equal((await client.browse("a #.js")).content, "café");
  assert.match((await client.browse("image")).message, /UTF-8/);
  assert.match((await client.browse("large")).message, /64 KB/);
});

test("public deployments use the latest environment status, prioritize Pages and never follow API-provided URLs", async () => {
  const paths = [];
  const fetch = async url => {
    const path = url.replace("https://api.github.com/repos/octo/pub", "").split("?")[0];
    paths.push(path);
    const body = {
      "": { ...restRepo, has_pages: true },
      "/deployments": [{ id: 6, environment: "Preview", statuses_url: "https://other.example" }, { id: 5, environment: "preview" },
        { id: 4, environment: "production" }, { id: 3, environment: "dev" }, { id: 2, environment: "github-pages" }],
      "/deployments/6/statuses": [{ state: "in_progress", environment_url: "javascript:bad" }],
      "/deployments/4/statuses": [{ state: "success", environment_url: "https://app.example.org/" }],
      "/deployments/2/statuses": [{ state: "success", target_url: "https://logs.example.org/" }],
      "/pages": { html_url: "https://docs.example.org/" },
    }[path] ?? [];
    return { ok: true, json: async () => body };
  };
  const client = C.publicRepo("octo/pub", { fetch });
  await client.refresh();
  assert.equal(client.error, "");
  assert.deepEqual(paths.filter(p => p.endsWith("/statuses")).sort(), ["/deployments/2/statuses", "/deployments/4/statuses", "/deployments/6/statuses"]);
  assert.equal(paths.length, 11);
  assert.deepEqual(client.data.deployments, [
    { id: "deployment-github-pages", environment: "github-pages", status: "success", url: "https://docs.example.org/" },
    { id: "deployment-preview", environment: "Preview", status: "running" },
    { id: "deployment-production", environment: "production", status: "success", url: "https://app.example.org/" },
  ]);
  const legacy = C.normalize(C.fromRest({ repo: { ...restRepo, has_pages: true } }));
  assert.equal(legacy.byId.get("deployment-github-pages").url, "https://octo.github.io/pub/");
});

test("publicRepo follows a public repository anonymously, read only, from its saved snapshot first", async () => {
  const raw = restPoll(), calls = [];
  let limited = false;
  const fetch = async (url, init) => {
    calls.push(url);
    assert.equal(init.credentials, "omit");
    assert.equal(init.headers.Authorization, undefined, "no token");
    if (limited) return { ok: false, status: 403, headers: { get: k => ({ "x-ratelimit-remaining": "0", "x-ratelimit-reset": "0" })[k] ?? null }, json: async () => ({}) };
    const path = url.replace("https://api.github.com/repos/octo/pub", "").split("?")[0];
    const body = { "": raw.repo, "/issues": raw.issues, "/pulls": raw.pulls, "/actions/workflows": { workflows: raw.workflows }, "/actions/runs": { workflow_runs: raw.runs }, "/deployments": [],
      "/contents/.github/workflows/triage.md": { type: "file", content: btoa("---\non:\n  workflow_dispatch:\n    inputs:\n      issue:\n        type: string\n---\n") },
      "/releases": [{ id: 88, tag_name: "v1", body: "Changes", assets: [{ name: "bundle" }], published_at: "2026-01-02T00:00:00Z" }] }[path];
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => body };
  };
  let clock = 1_000_000;
  const now = () => clock, timer = { setTimeout: () => 1, clearTimeout() {} };
  const store = await C.openSaved("octo/pub", { indexedDB: fakeIndexedDB() });
  const client = C.publicRepo("octo/pub", { fetch, store, now, timer });
  assert.equal(client.mode, "read");
  assert.equal(client.anonymous, true);
  await assert.rejects(client.act(), /read only/);
  client.start();
  await client.ready;
  await client.refresh();
  assert.equal(client.data.name, "octo/pub");
  assert.equal((await client.description("pull-4")).body, "Fixes #1");
  assert.equal(client.data.pulls[0].body, undefined);
  assert.equal(calls.length, 8, "seven base requests and one workflow source; a simultaneous refresh joins the poll");
  assert.equal(client.data.agents[0].dispatchRole, "worker");
  assert.deepEqual(client.data.releases, [{ id: "release-88", tag: "v1", name: "v1", state: "published", notes: "Changes", assets: 1, publishedAt: "2026-01-02T00:00:00Z" }]);
  client.stop();
  assert.equal((await store.get("github")).data.name, "octo/pub", "the snapshot is saved");

  // A second visit within the interval opens the saved snapshot without asking GitHub.
  calls.length = 0;
  const again = C.publicRepo("octo/pub", { fetch, store, now, timer });
  again.start();
  await again.ready;
  await again.refresh();
  assert.equal(again.data.name, "octo/pub");
  assert.equal(again.data.stars, 42);
  assert.deepEqual(again.data.releases, client.data.releases);
  assert.equal(calls.length, 0, "a fresh snapshot costs no request");

  // Once the anonymous rate limit is used up, the city keeps the snapshot and says why.
  clock += 3_600_000; limited = true;
  await again.refresh();
  assert.match(again.error, /rate limit/);
  assert.equal(again.data.name, "octo/pub");
  again.stop();
  assert.throws(() => C.publicRepo("not a repo", { fetch }), /owner\/name/);
});

test("debug queries read a tracked world's game state as plain data and never change it", () => {
  const world = C.createWorld(state({ features: [{ id: "f", title: "Search" }], pulls: [{ id: "p1", number: 7, state: "open", size: 200, feature: "f" }] }), { seed: "debug" });
  const id = D.track({ id: "town", world, selected: () => "p1", active: () => true });
  try {
    assert.throws(() => D.query("nope", "state"), /unknown city nope; live cities: .*town/);
    assert.throws(() => D.query("town", "screenshot"), /screenshot unavailable for city town/);
    run(world, 1);
    world.emit("custom:ping", { id: "m", note: "hello" });
    run(world, 0.2);
    const before = JSON.stringify(world.snapshot());
    const s = D.query("town", "state");
    assert.partialDeepStrictEqual(s, { id: "town", repo: "octo-org/engine", game: "town", npcs: 2, selected: "p1", active: true, vitals: { openPulls: 1, features: 1 } });
    assert.ok(D.diagnostics().cities.some(c => c.id === "town"));
    assert.deepEqual(D.diagnostics({ within: { contains: () => false } }).cities, []);
    const page = query => {
      const result = D.query("town", query);
      assert.ok("items" in result);
      return result;
    };
    assert.deepEqual(page({ what: "entities", kind: "issue", limit: 2 }), { city: "town", total: 3, more: 1, items: page({ what: "entities", kind: "issue" }).items.slice(0, 2) });
    const pull = D.query("#town", { what: "entity", ref: "#7" });
    assert.partialDeepStrictEqual(pull, { id: "p1", kind: "pull", feature: "f", stack: { floor: 0 } });
    assert.ok("lot" in pull && typeof pull.lot.x === "number");
    const feature = D.query("town", { what: "entity", ref: "f" });
    assert.ok("floors" in feature && Array.isArray(feature.floors));
    assert.deepEqual(feature.floors.map(f => f.id), ["p1"]);
    const npcs = page({ what: "npcs", script: "patrol" });
    assert.deepEqual(npcs.items.map(n => n.id).sort(), ["d", "m"]);
    assert.equal(typeof npcs.items[0].x, "number");
    const npc = D.query("town", { what: "npc", ref: "m" });
    assert.ok("visits" in npc);
    assert.deepEqual(npc.visits, ["p1"]);
    const events = page({ what: "events", type: "custom:ping" });
    assert.deepEqual(events.items.map(e => [e.type, e.note]), [["custom:ping", "hello"]]);
    assert.ok(page({ what: "events", type: "npc:" }).items.every(e => e.type.startsWith("npc:")));
    assert.deepEqual(D.query("town", "errors"), { city: "town", total: 0, items: [] });
    assert.throws(() => D.query("town", { what: "npcs", state: "dancing" }), /walking, seated, idle, error/);
    assert.throws(() => D.query("town", { what: "eval" }), /what must be one of/);
    assert.throws(() => D.query("town", { what: "npc", ref: "nobody" }), /no NPC nobody/);
    assert.throws(() => D.query("town", { what: "npcs", limit: 0 }), /limit must be a positive integer/);
    assert.equal(JSON.stringify(world.snapshot()), before, "queries leave the world untouched");
    world.on("custom:failure", () => { throw new Error("listener failed"); });
    for (let i = 0; i < 6; i++) world.emit("custom:failure");
    world.step();
    assert.equal(page({ what: "errors", match: "listener failed" }).total, 6);
  } finally {
    D.untrack(id);
  }
  assert.throws(() => D.query(null, "state"), /no city is live/);
});

test("repair diagnostics opt into hidden findings separately from the inspector, GHQL and map", () => {
  const world = C.createWorld({ ...C.emptyCity("sample/playbooks"), pulls: [
    { id: "p1", number: 12, size: 300, checks: "success", work: { initialQuality: 10 } },
  ] }, { seed: "ui-repair", step: 1 / 72, simulation: { setupMinutes: 0, manualMinutes: 0, meetings: [], focusMinutes: 1, flakePercent: 0 } });
  const board = world.playbooks;
  board.enable(C.playbooks.find(book => book.id === "town.review"), ["mona"]);
  board.enable(C.playbooks.find(book => book.id === "town.repair"), ["ducky"]);
  world.step();
  const id = D.track({ world });
  try {
    const before = board.save(), details = () => workDetails(world, world.model.byId.get("p1")).flat().join(" ");
    const query = options => D.query(id, { what: "repairs", ...options });
    const [row] = query({ ref: "#12" }).items;
    assert.ok(row.generated > 0 && !row.detected && !("defects" in row));
    assert.deepEqual(query({ hidden: true, offset: 1 }).items, []);
    const [truth] = query({ hidden: true, state: "open" }).items;
    assert.equal(truth.defects.length, row.generated);
    assert.ok(truth.defects.every(d => !d.found));
    const db = createCityDatabase({ model: () => world.model, people: () => world.npcs, repairs: board.repairs })();
    assert.deepEqual(execute("{ repairs(where: {state: {_eq: open}}) { id remainingMinutes defects { id } } }", db),
      { repairs: [{ id: "p1", remainingMinutes: 0, defects: null }] });
    const layer = validate(repairDiagnostics, new Set()).layers.get("hidden-defects");
    assert.deepEqual(Q.rows(layer.compiled, db), [{ id: "p1", title: "p1", value: row.generated }]);
    assert.match(details(), /100% now/);
    assert.doesNotMatch(details() + JSON.stringify(D.query(id, { what: "entity", ref: "#12" })), /Severity|generated|defects/);
    assert.throws(() => query({ hidden: "true" }), /boolean/);
    assert.throws(() => D.query(id, { what: "entity", ref: "#12", hidden: true }), /requires a repairs or specifications query/);
    assert.deepEqual(board.save(), before);
    for (let i = 0; i < 720 && !board.inspect("p1")?.findings.length; i++) world.step();
    const seen = board.inspect("p1").findings;
    assert.ok(seen.length);
    assert.equal(details().match(/Severity/g).length, seen.length);
    assert.match(details(), /Blocking · .* min remaining/);
  } finally { D.untrack(id); }
});

test("city CLI and WebMCP quality queries expose symptoms without turning guesses into evidence", () => {
  const world = C.createWorld(C.emptyCity("sample/quality"), {
    seed: "quality", simulation: { testing: { escapeValuationPolicy: "realized-incident" } },
  });
  const id = D.track({ world });
  try {
    world.playbooks.testingIntervene("report-incident", { incidentId: "outage", componentIds: ["api"], defectIds: ["guess"] });
    const before = world.playbooks.save();
    const query = (kind, ref) => D.query(id, { what: "quality", kind, ref }).quality;
    const report = query("incident", "outage");
    assert.equal(report.attributionStatus, "suspected");
    assert.deepEqual(report.defectRefs, []);
    assert.equal(report.sharedBaseCost, query("summary", undefined).economicReconciliation.incidentValuationsUsd["realized-incident"]);
    assert.equal(query("defect", "guess"), null);
    assert.throws(() => D.query(id, { what: "quality", hidden: true }), /hidden requires/);
    assert.deepEqual(world.playbooks.save(), before);
  } finally { D.untrack(id); }
});

test("simulated towns draw seeded weather that an operator can override", () => {
  const sky = world => Array.from({ length: 40 }, () => { run(world, 5); return world.weather; });
  const a = run(C.createWorld(state(), { seed: 4 }), 2.5), b = run(C.createWorld(state(), { seed: 4 }), 2.5);
  const seen = sky(a);
  assert.deepEqual(sky(b), seen, "the same seed replays the same sky");
  assert.ok(["clear", "rain", "storm"].every(w => seen.includes(w)), seen.join());
  assert.ok(seen.every((w, i) => i % 2 === 0 || i === seen.length - 1 || w === seen[i + 1]), "weather holds for 12 town hours");
  assert.equal(a.setWeather("storm"), true);
  assert.equal(a.weather, "storm");
  assert.equal(a.weatherOverride, "storm");
  assert.equal(sky(a).join(), Array(40).fill("storm").join());
  a.setWeather(null);
  assert.equal(a.weather, b.weather);
  assert.throws(() => a.setWeather("snow"), /weather is "snow"; expected one of clear, rain, storm/);
  const id = D.track({ world: a });
  try { assert.equal(D.query(id, "state").weather, a.weather); } finally { D.untrack(id); }
  const off = C.createWorld(state(), { weather: false });
  assert.equal(off.weather, null);
  assert.throws(() => off.setWeather("rain"), /Weather simulation is unavailable/);
  assert.equal(C.createWorld(state(), {}, { live: true }).weather, null, "a live repository shows no simulated sky");
  const dry = C.createWorld(state(), { seed: 4, weather: { rainChance: 0, stormChance: 0 } });
  assert.equal(sky(dry).join(), Array(40).fill("clear").join());
  assert.throws(() => C.defineGame({ weather: { hours: 0 } }), /game.weather.hours must be a whole number from 1 to 168/);
  assert.throws(() => C.defineGame({ weather: { rainChance: .8, stormChance: .3 } }), /at most 1/);
  assert.throws(() => C.defineGame({ weather: { snow: 1 } }), /game.weather.snow is not a weather option/);
  const airport = C.createWorld(state({ deployments: [{ id: "airport" }] }), { seed: 8, production: { weather: "storm" },
    weather: { rainChance: 0, stormChance: 0 } });
  assert.equal(airport.weather, "storm", "the town shows the production simulation's sky");
  airport.setWeather("clear");
  run(airport, 1);
  assert.equal(airport.production.weather, "clear");
  assert.equal(airport.weather, "clear");
});

test("production telemetry and on-call work are queryable by lot without exposing the fault journal", () => {
  const world = C.createWorld(state({ deployments: [{ id: "airport" }] }), { seed: 8, production: {
    order: ["m", "d"], baseline: 1, betaStress: 6, weather: "storm", delay: 0 } });
  const db = createCityDatabase({ model: () => world.model, people: () => world.npcs, health: () => null,
    failing: () => false, tone: () => "idle", production: () => world.production });
  const rows = sql => Q.rows(Q.compile(sql, { tables: TABLES }), db());
  assert.deepEqual(rows("SELECT activity FROM engineers WHERE onCall").map(r => r.id), ["m"]);
  assert.deepEqual(rows("SELECT incident FROM incidents"), []);
  world.advance(0.25);
  assert.ok(world.productionTruth().fault);
  assert.deepEqual(rows("SELECT version, weather, cause FROM production WHERE frozen"),
    [{ id: "airport", version: "initial", weather: "storm", cause: null }]);
  assert.deepEqual(rows("SELECT failed FROM telemetry"), [{ id: "airport", failed: world.production.telemetry.failed }]);
  assert.deepEqual(execute("{ production { owner telemetry { failed } } }", db()),
    { production: [{ owner: "m", telemetry: { failed: world.production.telemetry.failed } }] });
  assert.deepEqual(rows("SELECT incident, stage FROM incidents WHERE resolved IS NULL"), [{ id: "airport", incident: 1, stage: "detected" }]);
  assert.ok(rows("SELECT name FROM alerts WHERE page").length > 0);
  const id = D.track({ world });
  try {
    assert.partialDeepStrictEqual(D.query(id, "state"), { production: { weather: "storm", owner: "m" } });
    const result = D.query(id, "production");
    assert.partialDeepStrictEqual(result, { production: { incident: { stage: "detected" } } });
    assert.doesNotMatch(JSON.stringify(result), /"faults?"|"cause"/);
    run(world, 60);
    assert.ok(world.production.alerts.length > 50);
    assert.deepEqual(D.query(id, "production"), { city: id, production: world.production }, "do not truncate the bounded public journal");
  } finally { D.untrack(id); }
});

test("the minimap's SQL dialect compiles to ghql and filters, sorts and limits rows", () => {
  const compiled = Q.compile("select title, tone as status from pulls where state in ('open', 'draft') and not busy or stack.blocked order by number desc limit 2 union select title, tone as status from people where busy");
  assert.equal(compiled.ghql, `{
  pulls(where: {_or: [{_and: [{state: {_in: ["open", "draft"]}}, {_not: {busy: {_eq: true}}}]}, {stack: {blocked: {_eq: true}}}]}, order_by: [{number: desc}], limit: 2) { title status: tone id }
  people(where: {busy: {_eq: true}}) { title status: tone id }
}`);
  const pulls = [
    { id: "a", title: "A", tone: "open", state: "open", busy: false, number: 1 },
    { id: "b", title: "B", tone: "run", state: "open", busy: true, number: 2, stack: { blocked: true } },
    { id: "c", title: "C", tone: "idle", state: "draft", busy: false, number: 3 },
    { id: "d", title: "D", tone: "done", state: "merged", busy: false, number: 4 },
  ];
  const people = [{ id: "p", title: "P", tone: "agent", busy: true }, { id: "q", title: "Q", tone: "info", busy: false }];
  const root = { pulls: args => Q.table(pulls, args), people: args => Q.table(people, args) };
  assert.deepEqual(Q.rows(compiled, root).map(r => r.id), ["c", "b", "p"]);
  const ids = sql => Q.rows(Q.compile(sql), root).map(r => r.id);
  assert.deepEqual(ids("SELECT id FROM pulls WHERE title LIKE 'a%' OR number >= 4"), ["a", "d"]);
  assert.deepEqual(ids("SELECT id FROM pulls WHERE stack IS NULL AND state NOT IN ('merged') AND number <> 3"), ["a"]);
  assert.deepEqual(ids("SELECT id FROM pulls WHERE title = 'it''s'"), []);
  assert.throws(() => Q.rows(Q.compile("SELECT stack AS status FROM pulls WHERE busy"), root), /pulls\[0\]\.status \(stack\) is an object/);
  for (const [sql, error] of /** @type {[string, RegExp][]} */ ([
    ["SELECT FROM pulls", /at 7: expected a column, found FROM/],
    ["SELECT id FROM pulls WHERE", /expected a field, found the end/],
    ["SELECT id FROM pulls LIMIT -1", /LIMIT must be a whole number/],
    ["SELECT id, id FROM pulls", /column id is selected twice/],
    ["SELECT id FROM issues", /unknown table issues; expected one of pulls, people/],
    ["SELECT id FROM pulls; DROP TABLE pulls", /unexpected ";"/],
  ])) assert.throws(() => Q.compile(sql, { tables: ["pulls", "people"] }), error, sql);
});

test("SQL computed projections use bounded arithmetic and CASE over GHQL rows", () => {
  const data = [
    { id: "b", health: 4, state: "open", stack: { blocked: true } },
    { id: "a", health: 4, state: "open", stack: { blocked: false } },
    { id: "c", health: null, state: "closed", stack: null },
  ];
  const root = { pulls: args => Q.table(data, args) };
  const sql = "SELECT id, (health + :bonus) * 2 AS score, CASE WHEN stack.blocked OR state = 'closed' THEN 0 ELSE health / 2 END AS impact FROM pulls ORDER BY score DESC";
  const compiled = Q.compile(sql, { parameters: { bonus: 1 } });
  assert.match(compiled.ghql, /stack \{ blocked \}/);
  assert.deepEqual(Q.rows(compiled, root), [
    { id: "a", score: 10, impact: 2 },
    { id: "b", score: 10, impact: 0 },
    { id: "c", score: null, impact: 0 },
  ]);
  assert.deepEqual(Q.rows(Q.compile("SELECT health - 2 AS delta FROM pulls WHERE health >= -5 LIMIT 1"), root),
    [{ delta: 2, id: "a" }]);
  assert.deepEqual(Q.rows(Q.compile("SELECT case, end FROM pulls"), { pulls: () => [{ id: "p", case: 1, end: 2 }] }),
    [{ case: 1, end: 2, id: "p" }]);
  assert.throws(() => Q.compile("SELECT health + 1 FROM pulls"), /computed projection requires AS/);
  assert.throws(() => Q.rows(Q.compile("SELECT health / 0 AS bad FROM pulls"), root), /division by zero/);
  assert.throws(() => Q.rows(Q.compile("SELECT health + 1 AS bad FROM pulls"),
    { pulls: () => Array(10001).fill({ id: "x", health: 1 }) }), /projection input exceeds 10000/);
});

test("SQL aggregates group filtered GHQL rows with deterministic ordering and SQL null semantics", () => {
  const pulls = [
    { id: "1", state: "open", health: 20 },
    { id: "2", state: "closed", health: null },
    { id: "3", state: "open", health: 40 },
    { id: "4", state: "closed", health: 10 },
  ];
  const root = { pulls: args => Q.table(pulls, args) };
  const query = Q.compile("SELECT state, COUNT(*) AS total, COUNT(health) AS measured, SUM(health) AS sum, AVG(health) AS avg, MIN(health) AS min, MAX(health) AS max FROM pulls GROUP BY state ORDER BY total DESC");
  assert.match(query.ghql, /pulls\(limit: 10001\) \{ state health \}/);
  assert.deepEqual(Q.rows(query, root), [
    { state: "closed", total: 2, measured: 1, sum: 10, avg: 10, min: 10, max: 10 },
    { state: "open", total: 2, measured: 2, sum: 60, avg: 30, min: 20, max: 40 },
  ]);
  assert.deepEqual(Q.rows(Q.compile("SELECT COUNT(*) AS n, SUM(health) AS sum FROM pulls WHERE state = 'missing'"), root), [{ n: 0, sum: null }]);
  assert.deepEqual(Q.rows(Q.compile("SELECT state AS status, COUNT(*) AS n FROM pulls GROUP BY state ORDER BY n DESC LIMIT 1"), root), [{ status: "closed", n: 2 }]);
  assert.deepEqual(Q.rows(query, { pulls: args => Q.table([...pulls].reverse(), args) }), Q.rows(query, root));
});

test("SQL aggregates accept bounded arithmetic and conditional arguments", () => {
  const pulls = [
    { id: "1", state: "open", health: 20, stack: { blocked: true } },
    { id: "2", state: "open", health: null, stack: { blocked: false } },
    { id: "3", state: "closed", health: 10, stack: { blocked: false } },
  ];
  const root = { pulls: args => Q.table(pulls, args) };
  const sql = "SELECT state, SUM(health * :factor) AS total, COUNT(health + 1) AS measured, " +
    "SUM(CASE WHEN stack.blocked THEN 1 ELSE 0 END) AS blocked FROM pulls GROUP BY state ORDER BY state";
  const query = Q.compile(sql, { parameters: { factor: 2 } });
  assert.match(query.ghql, /stack \{ blocked \}/);
  assert.deepEqual(Q.rows(query, root), [
    { state: "closed", total: 20, measured: 1, blocked: 0 },
    { state: "open", total: 40, measured: 1, blocked: 1 },
  ]);
  assert.deepEqual(Q.rows(Q.compile("SELECT SUM(1) AS total FROM pulls"), root), [{ total: 3 }]);
  assert.deepEqual(Q.rows(Q.compile("SELECT SUM(health * 2) AS total FROM pulls WHERE state = 'missing'"), root), [{ total: null }]);
  assert.throws(() => Q.rows(Q.compile("SELECT SUM(health / 0) AS total FROM pulls"), root), /division by zero/);
});

test("SQL aggregates reject ambiguous queries, nonnumeric metrics and oversized inputs", () => {
  for (const [sql, message] of /** @type {[string, RegExp][]} */ ([
    ["SELECT state, COUNT(*) AS n FROM pulls", /state must appear in GROUP BY/],
    ["SELECT COUNT(*) FROM pulls", /requires AS/],
    ["SELECT SUM(*) AS n FROM pulls", /requires a field/],
    ["SELECT COUNT(*) AS n FROM pulls GROUP BY state", /must be selected/],
    ["SELECT COUNT(*) AS n FROM pulls ORDER BY state", /must name a selected column/],
  ])) assert.throws(() => Q.compile(sql), message);
  assert.throws(() => Q.rows(Q.compile("SELECT SUM(state) AS n FROM pulls"), { pulls: () => [{ state: "open" }] }), /requires finite numbers/);
  assert.throws(() => Q.rows(Q.compile("SELECT COUNT(*) AS n FROM pulls"), { pulls: () => Array.from({ length: 10001 }, (_, id) => ({ id })) }), /exceeds 10000 rows/);
});

test("SQL named parameters bind scalar values without interpolating query text", () => {
  const source = "SELECT id FROM pulls WHERE state = :state AND number >= :from ORDER BY number";
  const root = { pulls: args => Q.table([
    { id: "p", state: "open", number: 2 },
    { id: "q", state: "open' OR state = 'closed", number: 3 },
    { id: "r", state: "closed", number: 4 },
  ], args) };
  const options = { parameters: { state: "open' OR state = 'closed", from: 1 } };
  assert.deepEqual(Q.rows(Q.compile(source, options), root).map(row => row.id), ["q"]);
  assert.throws(() => Q.compile(source, { parameters: { state: "open" } }), /missing parameter :from/);
  assert.throws(() => Q.compile(source, { parameters: { state: "open", from: Infinity } }), /parameter :from must be a scalar/);
});

test("SQL LIKE preserves wildcard and case semantics within a work budget", () => {
  const values = ["", "Alpha", "alpha\nbeta", "A.b", "ſ", "S", "K", "k", "Σ", "ς"];
  const data = values.map((title, id) => ({ id: String(id), title }));
  const root = { pulls: args => Q.table(data, args) };
  for (const pattern of ["%", "a%", "a_b", "%a%", "A.b", "_", "s", "k", "σ", "%%%%"]) {
    const expected = new RegExp(`^${pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".")}$`, "is");
    const query = Q.compile("SELECT id FROM pulls WHERE title LIKE :pattern", { parameters: { pattern } });
    assert.deepEqual(Q.rows(query, root).map(row => row.id), data.filter(row => expected.test(row.title)).map(row => row.id), pattern);
  }
  const pattern = `%${"a".repeat(120)}b`, long = { pulls: args => Q.table([{ id: "p", title: "a".repeat(10000) }], args) };
  assert.throws(() => Q.rows(Q.compile("SELECT id FROM pulls WHERE title LIKE :pattern", { parameters: { pattern } }), long), /LIKE evaluation exceeds/);
  assert.throws(() => Q.rows(Q.compile("SELECT SUM(CASE WHEN title LIKE :pattern THEN 1 ELSE 0 END) AS n FROM pulls", { parameters: { pattern } }), long), /LIKE evaluation exceeds/);
});

test("SQL time buckets group numeric simulation-time observations", () => {
  const source = "SELECT TIME_BUCKET(:width, time) AS bucket, COUNT(*) AS n, SUM(value) AS total FROM observations WHERE time >= :start GROUP BY bucket ORDER BY bucket";
  const query = Q.compile(source, { parameters: { width: 10, start: 0 } });
  const root = { observations: args => Q.table([
    { id: "1", time: 1, value: 2 }, { id: "2", time: 9, value: 3 },
    { id: "3", time: 10, value: 4 }, { id: "4", time: 20, value: null },
  ], args) };
  assert.deepEqual(Q.rows(query, root), [{ bucket: 0, n: 2, total: 5 }, { bucket: 10, n: 1, total: 4 }, { bucket: 20, n: 1, total: null }]);
  assert.throws(() => Q.compile(source, { parameters: { width: 0, start: 0 } }), /TIME_BUCKET width/);
  assert.throws(() => Q.compile("SELECT TIME_BUCKET(10, time) AS bucket FROM observations"), /requires an aggregate query/);
  assert.throws(() => Q.rows(Q.compile("SELECT TIME_BUCKET(10, time) AS bucket, COUNT(*) AS n FROM observations GROUP BY bucket"),
    { observations: () => [{ time: "bad" }] }), /requires a finite number/);
});

test("SQL ORDER BY LIMIT top-K preserves exact tie stability and GHQL error paths stay intact", () => {
  const rows = Array.from({ length: 40 }, (_, i) => ({
    id: `r${String(i).padStart(2, "0")}`,
    score: i % 5,
    title: i % 7 === 0 ? null : `Item ${i % 4}`,
  }));
  const root = { pulls: args => Q.table(rows, args) };
  for (const limit of [0, 1, 5, 9, 40]) {
    const top = Q.rows(Q.compile(`SELECT id, score, title FROM pulls ORDER BY score ASC, title DESC LIMIT ${limit}`), root);
    const full = Q.rows(Q.compile("SELECT id, score, title FROM pulls ORDER BY score ASC, title DESC"), root).slice(0, limit);
    assert.deepEqual(top, full, `limit=${limit}`);
  }
  // Single-key tie-breaking must keep original input order identically to full sort.
  const singleTop = Q.table(rows, { order_by: [{ score: "asc" }], limit: 6 });
  const singleFull = Q.table(rows, { order_by: [{ score: "asc" }] }).slice(0, 6);
  assert.deepEqual(singleTop, singleFull);

  // GHQL error path formatting across nested arrays, objects and aliases.
  assert.throws(() => execute("{ items: list { nested { leaf } } }", { list: [{ nested: { leaf: { bad: 1 } } }] }),
    { message: /^items\[0\]\.nested\.leaf is an object; select its fields$/ });
  assert.throws(() => execute("{ items: list { sub: nested { x } } }", { list: [{ nested: 42 }] }),
    { message: /^items\[0\]\.sub \(nested\) has no fields to select$/ });
});

