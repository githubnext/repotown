import assert from "node:assert/strict";
import { test } from "node:test";
import C from "../public/engine/city.js";
import { ARCHITECTURES, architectureOf } from "../src/engine/architecture.js";
import { architecture } from "../src/engine/render/architecture.js";
import { STRUCTURES, EFFECTS, ALWAYS, airportFlight, dependencyVoyage, drawRain, lightning, releaseBoat } from "../src/engine/render/buildings.js";
import { buffer, STRIDE } from "../src/engine/render/mesh.js";
import { terrainContext, tileResolver } from "../src/engine/render/tiles.js";
import { validate } from "../src/engine/ui/manifest.js";
import tilePack from "../src/engine/ui/tiles.json" with { type: "json" };
import { LOT_SCENES, lotSceneOf, drawFreeLot, drawDistrictLot } from "../src/engine/render/lots.js";
import { ENGINES, KINDS } from "../src/engine/catalog.js";
import hud from "../src/engine/ui/hud.json" with { type: "json" };
import { ATLAS_SLOTS, signOf } from "../src/engine/render/atlas.js";
import { MOTION_TRAIL, MOTION_TRAIL_STILL } from "../src/engine/render/materials.js";
import { AIRPORT, heightOf, lotAt, roadAt } from "../src/engine/layout.js";
import { expandSlots, islandLayout, shippingLanes, sailingPosition, renderBudget } from "../src/engine/islands.js";
import { visibleTowns } from "../src/engine/render/islands.js";

const tileFor = tileResolver(validate(tilePack, new Set()).tiles);
const terrain = ctx => terrainContext(ctx, tileFor);

const state = (extra = {}) => ({
  name: "octo-org/hello-city",
  branch: { name: "main", status: "running" },
  issues: [{ id: "i1", title: "Flaky test" }, { id: "i2", state: "closed" }, { id: "i3", assignee: "copilot" }],
  pulls: [{ id: "p1", state: "open", size: 420, checks: "failure", closes: "i1" }, { id: "p2", state: "draft", size: 12 }, { id: "p3", state: "merged", size: 80 }],
  runs: [{ id: "r1", name: "CI", status: "running", for: "p1" }, { id: "r2", status: "failure", for: "branch" }, { id: "r3", status: "queued" }],
  agents: [{ id: "a1", name: "Issue triage", engine: "copilot", status: "running", for: "i3" }, { id: "a2", engine: "claude" }],
  people: [{ id: "m", avatar: "mona", visits: ["p1", "branch"] }, { id: "d", avatar: "ducky", visits: ["i1"] }],
  flows: [{ from: "i3", to: "a1" }, { from: "a1", to: "p1", active: false }],
  events: [{ time: "09:12", text: "CI failed on p1" }],
  ...extra,
});

test("workflow factories show their configured engine mark alongside the status badge", () => {
  const model = C.normalize({ agents: ENGINES.map(engine => ({ id: engine, engine, status: "idle" })) });
  for (const engine of ENGINES) {
    const marks = [];
    const ctx = { T: new Proxy({}, { get: () => [0.4, 0.5, 0.6] }), solid: buffer(), alpha: buffer(), c: rgb => [...rgb, 1, 0], stateColor: () => [0, 0, 0],
      sprite: slot => marks.push(ATLAS_SLOTS[slot]), basis: { right: [1, 0, 0] }, still: true };
    EFFECTS.agent(ctx, model.byId.get(engine), { x: 0, z: 0 }, 0);
    assert.deepEqual(marks.slice(0, 2), [engine, "agent:idle"]);
  }
});

test("TownByte snapshots preserve distinct main and PR source without truncation or ambiguity", () => {
  const file = content => ({ path: "main.tb", content });
  const main = file("flip()\r\n"), head = file("while 1");
  const roundTrip = C.toState(C.normalize({ branch: { files: [main] }, pulls: [{ id: "p", files: [head] }] }));
  assert.partialDeepStrictEqual(roundTrip.branch, { files: [file("flip()\n")] });
  assert.deepEqual(roundTrip.pulls[0].files, [head]);
  assert.throws(() => C.normalize({ branch: { files: [main, head] } }), /duplicate main\.tb/);
  assert.throws(() => C.normalize({ pulls: [{ id: "p", files: [file("#".repeat(4001))] }] }), /main\.tb exceeds/);
});

test("normalize validates the state and keeps the town hall reserved", () => {
  const input = state(), before = JSON.stringify(input), m = C.normalize(input);
  assert.equal(JSON.stringify(input), before);
  assert.equal(m.branch.id, C.HALL);
  assert.equal(m.branch.kind, "hall");
  assert.equal(m.entities.length, 12);
  assert.equal(m.people.length, 2);
  assert.equal(m.people[0].label, "Maintainer");
  assert.equal(m.people[1].label, "Contributor");
  assert.equal(m.byId.get("r1").state, "running");
  assert.equal(m.flows[1].active, false);
  assert.equal(m.byId.get("i1").label, "Flaky test");
  assert.equal(m.byId.get("i2").label, "i2");
  const bad = [
    [{ issues: [{ id: "branch" }] }, /"branch" is reserved/],
    [{ issues: [{ id: "x" }], pulls: [{ id: "x" }] }, /duplicate id x/],
    [{ pulls: [{ id: "p", state: "approved" }] }, /pull p state is "approved"/],
    [{ agents: [{ id: "a", engine: "gpt" }] }, /agent a engine/],
    [{ flows: [{ from: "branch", to: "nope" }] }, /to references unknown id nope/],
    [{ flows: [{ from: "branch", to: "branch" }] }, /loops on branch/],
    [{ runs: [{ id: "r", for: "r" }] }, /run r for references unknown pull or hall r/],
    [{ people: [{ id: "x", avatar: "octocat" }] }, /person x avatar/],
    [{ issues: [{ id: "i", url: "javascript:alert(1)" }] }, /http\(s\) URL/],
    [{ pulls: [{ id: "p", size: -1 }] }, /size must be a non-negative/],
  ];
  for (const [input, error] of bad) assert.throws(() => C.normalize(input), error);
  assert.throws(() => C.normalize([]), /^Error: RepoTown: state must be an object$/);
});

test("summarize counts what the HUD shows", () => {
  assert.deepEqual(C.summarize(C.normalize(state())), {
    openIssues: 2, closedIssues: 1, openPulls: 1, drafts: 1, merged: 1, running: 1, failing: 1, queued: 1, deployments: 0, releases: 0, activeAgents: 1, agents: 2, people: 2, blocked: 1, features: 0, dependencies: 0, outdated: 0, alerts: 0, scans: 0, openScans: 0, advisories: 0, openAdvisories: 0, memories: 0, secrets: 0, variables: 0,
  });
});

test("the river spans the town and the Shipyard stays on land outside buildable lots", () => {
  const empty = C.layout({}, null, { grid: "H", ring: 0 });
  assert.ok(empty.river.x0 <= roadAt(0) && empty.river.x1 >= roadAt(1));
  assert.ok(empty.river.z0 < empty.river.z1 && empty.river.z1 < roadAt(0));
  const releases = Array.from({ length: 12 }, (_, i) => ({ id: `ship-${i}`, tag: `v${i}` }));
  const small = C.layout({ releases }, empty);
  const grown = C.layout(state({ releases, issues: [...state().issues, ...Array.from({ length: 40 }, (_, i) => ({ id: `i-${i}` }))] }), small);
  for (const plan of [small, grown]) {
    const { river, bounds } = plan;
    assert.ok(river.z1 < roadAt(bounds.minBz));
    assert.ok(river.x0 <= roadAt(bounds.minBx) && river.x1 >= roadAt(bounds.maxBx + 1));
    const positions = new Set();
    for (const { id } of releases) {
      const { x, z } = plan.lots.get(id);
      assert.ok(x > river.x0 && x < river.x1 && z - 0.77 > river.z1 && z + 0.49 < river.bank);
      assert.equal(lotAt(plan, x, z), null);
      positions.add(`${x},${z}`);
    }
    assert.equal(positions.size, releases.length);
    assert.equal(C.route(plan, "branch", "ship-0").at(-2).z, roadAt(bounds.minBz));
  }
  assert.equal(small.blocks.size, 1);
  assert.ok(grown.river.bank < small.river.bank);
});

test("town culling retains edge and rooftop intersections but rejects rotated empty corners", () => {
  const camera = { x: 0, z: 0, yaw: 0, pitch: Math.PI / 4, k: 100 };
  const tile = { w: 1, h: 1, x: 0, z: 0, roof: 3 };
  const edge = { ...tile, x: 5.9 }, roof = { ...tile, z: 10 }, behind = { ...tile, z: -10 };
  assert.deepEqual(visibleTowns([edge, roof, behind], camera, 1000, 1000), [edge, roof]);
  camera.yaw = Math.PI / 4;
  assert.deepEqual(visibleTowns([{ ...tile, x: -10 }, tile], camera, 1000, 1000), [tile]);
});

test("island detail responds to frame cadence, not isolated fast frames or suspended tabs", () => {
  const budget = renderBudget({ maxRepos: 4 });
  const sample = (fps, count = 6) => {
    for (let i = 0; i < fps; i++) budget.sample(1 / fps, count);
    return budget.limit;
  };
  assert.equal(sample(16), 3);
  assert.equal(budget.fps, 16);
  assert.equal(sample(16), 2);
  assert.equal(sample(16), 1);
  assert.equal(sample(16), 1);
  assert.equal(sample(64), 1);
  assert.equal(sample(64), 1);
  budget.sample(5, 6);
  assert.equal(sample(64), 1);
  assert.equal(sample(32), 1);
  assert.deepEqual(Array.from({ length: 12 }, () => sample(64)), [1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 4]);
  assert.equal(sample(16, 2), 1);
});

test("island detail honors configured frame and repository bounds", () => {
  const budget = renderBudget({ minFps: 45, minRepos: 2, maxRepos: 3 });
  assert.equal(budget.limit, 3);
  for (let i = 0; i < 64; i++) budget.sample(1 / 32, 6);
  assert.equal(budget.limit, 2);
  for (const options of [null, { minFps: 0 }, { minFps: Infinity }, { minRepos: 0 }, { maxRepos: 1.5 },
    { minRepos: 3, maxRepos: 2 }, { fps: 60 }]) assert.throws(() => renderBudget(options), /renderBudget/);
});

test("island channels clear unequal towns and carry matching upstream releases across the map", () => {
  const slots = [[0, 0]];
  const towns = [0, 1, 2, 3, 4, 5, 6].map(i => {
    expandSlots(slots, i);
    const model = C.normalize({
      name: `org/town-${i}`,
      releases: [{ id: "new", tag: "v2" }, { id: "old", tag: "v1" }],
      dependencies: i ? [{ id: "lib", name: "lib", upstream: "Org/Town-1", version: "1" }] : [],
    });
    return { model, layout: C.layout(model, null, { ring: i % 5 }) };
  });
  assert.equal(new Set(slots.map(([x, z]) => `${x},${z}`)).size, slots.length);
  for (const current of [0, 3, 6]) {
    const tiles = islandLayout(towns, current, slots);
    assert.equal(tiles[current].x, tiles[current].cx);
    assert.equal(tiles[current].z, tiles[current].cz);
    const [home, north, east] = tiles;
    const widest = dx => Math.max(...tiles.filter(t => t.dx === dx).map(t => t.w));
    const tallest = dz => Math.max(...tiles.filter(t => t.dz === dz).map(t => t.h));
    assert.ok(east.x - home.x - widest(0) - widest(1) < 5);
    assert.ok(home.z - north.z - tallest(0) - tallest(-1) < 5);
    for (const a of tiles) for (const b of tiles) if (a !== b) {
      assert.ok(Math.abs(a.x - b.x) > a.w + b.w || Math.abs(a.z - b.z) > a.h + b.h);
    }
    const lanes = shippingLanes(tiles);
    const deliveries = lanes.filter(l => l.dependency);
    assert.deepEqual(deliveries.map(l => [l.from.slot, l.to.slot, l.release.tag]),
      [[1, 2, "v1"], [1, 3, "v1"], [1, 4, "v1"], [1, 5, "v1"], [1, 6, "v1"]]);
    for (const { path } of lanes) for (let j = 0; j <= 100; j++) {
      const p = sailingPosition(path, j / 100);
      assert.ok(tiles.every(t => Math.abs(p.x - t.x) > t.w || Math.abs(p.z - t.z) > t.h));
    }
  }
});

test("one release boat at a time launches on the right and leaves the docks behind", () => {
  assert.equal(releaseBoat(C.layout({}).river, 0), null);
  const releases = [{ id: "a", tag: "v2" }, { id: "b", tag: "v1" }];
  const { river, lots } = C.layout({ releases }, null, { grid: "H", ring: 0 });
  const start = releaseBoat(river, 0), sailing = releaseBoat(river, 4), end = releaseBoat(river, 8.9);
  assert.equal(start.id, "a");
  assert.ok(start.x > lots.get("b").x && start.x < sailing.x && sailing.x < end.x);
  assert.ok(sailing.z < start.z && end.opacity < sailing.opacity);
  for (const { x, z } of [start, sailing, end]) {
    assert.ok(x - 0.62 > river.x0 && x + 0.68 < river.x1 && z - 0.31 > river.z0 && z + 0.31 < river.z1);
  }
  assert.equal(releaseBoat(river, 9.5), null);
  assert.equal(releaseBoat(river, 10).id, "b");
});

test("release tags, notes and asset counts survive edits and link to the repository host", () => {
  const releases = [{ id: "v", tag: "cli/v2+rc", name: "Preview", state: "prerelease", notes: "One\r\nTwo", assets: 5 }];
  const m = C.normalize(state({ releases, host: "https://git.example.org" }));
  assert.equal(C.summarize(m).releases, 1);
  const ship = C.normalize(C.toState(m)).byId.get("v");
  assert.equal(signOf(ship), "release:prerelease");
  assert.equal(ship.notes, "One\nTwo");
  assert.equal(ship.assets, 5);
  assert.equal(C.linkOf(m, ship).url, "https://git.example.org/octo-org/hello-city/releases/tag/cli%2Fv2%2Brc");
  assert.equal(C.normalize(state({ releases, host: false })).byId.get("v").url, "");
  assert.throws(() => C.normalize({ releases: [{ id: "v", tag: ".." }] }), /valid tag/);
  assert.throws(() => C.normalize({ releases: [{ id: "v", tag: "v1", assets: -1 }] }), /assets/);
});

test("an issue closed as not planned keeps its distinct sign until reopened", () => {
  const world = C.createWorld(state());
  world.editIssue("i1", { state: "closed", closeReason: "not planned" });
  world.editIssue("i1", { title: "New title" });
  const saved = C.createWorld(C.toState(world.model));
  const issue = () => saved.model.byId.get("i1");
  assert.equal(issue().closeReason, "not planned");
  assert.equal(signOf(issue()), "issue:not-planned");
  assert.equal(signOf(saved.model.byId.get("i2")), "issue:closed");
  saved.editIssue("i1", { state: "open" });
  assert.equal(issue().closeReason, undefined);
  assert.equal(signOf(issue()), "issue:open");
  saved.editIssue("i1", { state: "closed", closeReason: "completed" });
  assert.equal(signOf(issue()), "issue:closed");
});

test("deployment airports keep their lots, status and site links through world edits", () => {
  const deployments = [{ id: "pages", environment: "github-pages", status: "success" }, { id: "test", environment: "staging", status: "in_progress" }];
  const model = C.normalize(state({ deployments, flows: [{ from: "r1", to: "pages" }] }));
  const plan = C.layout(model, null, { grid: "H.s" });
  assert.equal(plan.lots.get("pages").bx, 2);
  assert.equal(C.summarize(model).deployments, 2);
  assert.equal(C.linkOf(model, model.byId.get("pages")).url, "https://octo-org.github.io/hello-city/");
  assert.equal(C.linkOf(model, model.byId.get("test")).url, "https://github.com/octo-org/hello-city/deployments");
  const saved = C.toState(model);
  saved.deployments[0].status = "failure";
  const updated = C.normalize(saved);
  assert.equal(signOf(updated.byId.get("pages")), "deployment:failure");
  assert.equal(updated.byId.get("test").state, "running");
  assert.deepEqual(C.layout(updated, plan).lots.get("pages"), plan.lots.get("pages"));
  assert.equal(C.normalize({ name: "Octo/octo.github.io", deployments }).byId.get("pages").url, "https://octo.github.io/");
  for (const host of [false, "https://git.example.org"]) assert.equal(C.normalize(state({ deployments, host })).byId.get("pages").url, "");
  assert.throws(() => C.normalize({ deployments: [{ id: "x", status: "bad" }] }), /deployment x status/);
  assert.throws(() => C.normalize({ deployments: [{ id: "x", url: "javascript:bad" }] }), /http\(s\) URL/);
});

test("airport reserves six by two tiles, including cross streets, without taking the outer lots", () => {
  const model = C.normalize({ deployments: [{ id: "prod" }], issues: [{ id: "north" }, { id: "south" }] });
  const plan = C.layout(model, null, { grid: ["..N.", "H.A.", "..S."], pins: { A: "prod", N: "north", S: "south" } });
  const lot = plan.lots.get("prod");
  assert.deepEqual([lot.x, lot.z], [6, 0]);
  for (const z of [-0.5, 0.5]) {
    for (let x = 3.5; x < 9; x++) assert.equal(lotAt(plan, x, z), null);
    for (const x of [2.5, 9.5]) assert.ok(lotAt(plan, x, z));
  }
  for (const [from, to] of [["north", "south"], ["south", "north"]]) {
    const path = C.route(plan, from, to);
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i];
      assert.ok(a.x === b.x || a.z === b.z);
      if (Math.max(a.z, b.z) > -1 && Math.min(a.z, b.z) < 1) assert.ok(Math.abs(a.x - lot.x) > 3);
    }
  }
  const expanded = C.layout({ deployments: [{ id: "test" }, { id: "prod" }] }, plan);
  assert.deepEqual(expanded.lots.get("prod"), lot);
  const other = expanded.lots.get("test");
  assert.ok(Math.abs(other.x - lot.x) >= 6 || Math.abs(other.z - lot.z) >= 2);
});

test("indexed tile geometry follows the PR storey, shader channels, theme and render passes", () => {
  const vertices = [
    -0.4, 0, 0, 0, 0, 1, 1, 1, 1, 1, 0,
     0.4, 0, 0, 0, 0, 1, 1, 1, 1, 1, 0,
     0, 1, 0, 0, 0, 1, 1, 0.5, 0, 1, 0.75,
  ];
  const { tiles } = validate({ version: 1, id: "test", contributes: [
    { id: "custom", point: "city.tiles", view: { kind: "pull", draws: [
      { mode: "TRIANGLES", vertices, indices: [2, 0, 1], tone: "state" },
      { mode: "TRIANGLES", vertices: vertices.with(9, 0.5) },
      { mode: "LINES", vertices, indices: [0, 1, 1, 2] },
    ] } },
  ] }, new Set());
  const solid = buffer(), alpha = buffer(), lines = buffer();
  const e = { kind: "pull", stack: { feature: "a", floor: 1, base: 2, top: 3.5 } };
  tiles[0].draw({ solid, alpha, lines, c: (rgb, a, g) => [...rgb, a, g], stateColor: () => [0.25, 1, 0.5] }, e, { x: 3, z: -2 }, 42);
  assert.deepEqual([solid.count, alpha.count, lines.count], [3, 3, 4]);
  assert.deepEqual([...solid.view().slice(0, STRIDE)], [3, 3.5, -2, 0, 0, 1, 0.25, 0.5, 0, 1, 0.75, 42]);
  assert.equal(lines.view()[1], 2);
  assert.equal(alpha.view()[9], 0.5);
});

test("the airport mesh has a full-width runway, one tower and two distinct gates", () => {
  const solid = buffer(), T = new Proxy({}, { get: () => [0.4, 0.5, 0.6] });
  const airport = { kind: "deployment" };
  tileFor(airport).draw({ T, solid, c: rgb => rgb, stateColor: () => [0, 1, 0] }, airport, { x: 0, z: 0 }, 0);
  const data = solid.view(), surfaces = [];
  for (let i = 0; i < data.length; i += 6 * STRIDE) {
    if (data[i + 4] !== 1) continue;
    const [x, y, z] = data.subarray(i, i + 3);
    surfaces.push({ x, y, z, width: data[i + 2 * STRIDE] - x, depth: data[i + 2 * STRIDE + 2] - z });
  }
  assert.ok(surfaces.some(s => s.x === -3 && s.z === 0 && s.width === 6 && s.depth === 1));
  const wide = surfaces.filter(s => s.width > 1);
  const top = Math.max(...wide.map(s => s.y));
  const roofs = wide.filter(s => s.y === top);
  assert.equal(roofs.length, 2);
  for (const [i, roof] of roofs.entries()) {
    assert.ok(roof.x >= -2 + 2 * i && roof.x + roof.width <= 2 * i && roof.z + roof.depth <= 0);
  }
  const tower = surfaces.filter(s => s.y > 0.5);
  assert.ok(tower.length && tower.every(s => s.x >= -3 && s.x + s.width <= -2 && s.z >= -1 && s.z + s.depth <= 0));
});

test("aircraft taxi from the apron, take off, turn above the tower and land back at the stand", () => {
  const parked = airportFlight(0), taxi = airportFlight(0.1), roll = airportFlight(0.23);
  assert.ok(parked.x > 2 && parked.z < 0 && taxi.z > parked.z && taxi.x < parked.x);
  assert.ok(roll.z === 0.5 && roll.y === parked.y && Math.cos(roll.angle) < 0);
  const climb = airportFlight(0.35), turn = airportFlight(0.45), approach = airportFlight(0.55);
  assert.ok(climb.x < roll.x && climb.y > roll.y && turn.y > AIRPORT.height);
  assert.ok(approach.x > turn.x && approach.y < turn.y && Math.cos(approach.angle) > 0);
  assert.ok(climb.pitch > 0 && turn.bank > 0 && approach.pitch < 0);
  const landed = airportFlight(0.7);
  assert.ok(landed.y === parked.y && landed.z === 0.5 && Math.cos(landed.angle) > 0);
  assert.deepEqual(airportFlight(0.99), parked);
  let prev = parked;
  for (let i = 1; i <= 1000; i++) {
    const p = airportFlight(i / 1000);
    assert.ok(Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z) < 0.04);
    assert.ok(Math.cos(p.angle - prev.angle) > 0.99);
    if (p.y === parked.y) assert.ok(Math.hypot(p.pitch, p.bank) < 1e-10);
    assert.ok(Math.abs(p.x) + 0.47 <= AIRPORT.width / 2 && Math.abs(p.z) + 0.47 <= AIRPORT.depth / 2);
    if (Math.hypot(p.x - AIRPORT.towerX, p.z - AIRPORT.towerZ) < 0.95) assert.ok(p.y > AIRPORT.height);
    prev = p;
  }
});

test("airport traffic ignores deployment status and uses throughput only at the simulated airport", () => {
  const T = new Proxy({}, { get: () => [0.4, 0.5, 0.6] });
  function draw(flight, { id = "prod", state = "success", simulated = true, still = false, at = 0, time = 0, alpha = buffer(),
    health = "healthy", weather = "clear", freeze = null, backlog = 0, throughput = 1 } = {}) {
    const solid = buffer(), production = simulated ? { at, health, weather, freeze, telemetry: { backlog, throughput } } : null;
    const ctx = { T, solid, alpha, c: (rgb, opacity = 1) => [...rgb, opacity], airport: production && "prod", production, flight, still, time };
    EFFECTS.deployment(ctx, { id, state }, { x: 0, z: 0 }, 0);
    assert.ok(solid.view().every(Number.isFinite));
    return solid.view();
  }
  const ambient = { simulated: false };
  assert.notDeepEqual(draw(0, ambient), draw(0, { ...ambient, time: 2 }));
  for (const state of ["failure", "running", "inactive", "unknown"]) {
    assert.deepEqual(draw(0, { ...ambient, state, time: 2 }), draw(0, { ...ambient, time: 2 }));
  }
  assert.deepEqual(draw(0, { ...ambient, still: true, time: 3 }), draw(0));
  assert.notDeepEqual(draw(0, { id: "test", throughput: 0 }), draw(0, { id: "test", throughput: 0, time: 2 }));
  assert.notDeepEqual(draw(2, { freeze: {} }), draw(5, { freeze: {} }));
  assert.deepEqual(draw(2), draw(2, { time: 100, state: "failure" }));
  const runway = draw(2), parked = draw(0);
  for (let i = 0; i < parked.length; i += STRIDE) {
    assert.ok(parked[i] >= 2 && parked[i] <= 3 && parked[i + 2] < 0);
    assert.ok(runway[i + 2] > 0, "no duplicate aircraft remains on the apron");
  }
  assert.deepEqual(draw(4, { throughput: 0 }), parked);
  const outage = { health: "unavailable" };
  assert.deepEqual(draw(2, outage), draw(5, outage));
  assert.ok(draw(0, outage).length > draw(0).length);
  const alpha = buffer();
  for (const stop of [outage, { throughput: 0 }, { still: true }, { ...ambient, still: true }]) draw(3, { ...stop, alpha });
  assert.equal(alpha.count, 0, "grounded engines emit no smoke");
  draw(2.3, { alpha });
  const smoke = alpha.view(), sides = new Set(), roll = airportFlight(0.23);
  for (let i = 0; i < smoke.length; i += STRIDE) {
    assert.ok(smoke[i] > roll.x && smoke[i + 9] > 0 && smoke[i + 9] < 1);
    sides.add(Math.sign(smoke[i + 2] - roll.z));
  }
  assert.deepEqual(sides, new Set([-1, 1]), "both engines trail translucent smoke behind the plane");
  const storm = { weather: "storm", still: true, freeze: {}, backlog: 100 };
  assert.deepEqual(draw(0.25, storm), draw(0.75, { ...storm, at: 103.25 }));
  const rain = { weather: "rain" };
  assert.deepEqual(draw(0, rain), draw(0, { ...rain, time: 103 }));
  assert.notDeepEqual(draw(0, rain), draw(0, { ...rain, at: 0.25 }));
  assert.ok(draw(0, storm).length > draw(0, outage).length);
});

test("moving aircraft exhaust and boat wakes select the motion-trail shader materials", () => {
  const T = new Proxy({}, { get: () => [0.4, 0.5, 0.6] });
  const c = (rgb, alpha = 1, glow = 0) => [...rgb, alpha, glow];
  const hasTrail = (mesh, material) => {
    const glows = [...mesh.view()].filter((_, i) => i % STRIDE === 10);
    return glows.some(glow => glow >= material && glow < material + 1);
  };
  let exhaust = false;
  for (let time = 0; time <= 8 && !exhaust; time += 0.1) {
    const alpha = buffer();
    EFFECTS.deployment({ T, solid: buffer(), alpha, c, production: null, airport: null, flight: 0, still: false, time },
      { id: "moving-plane", state: "success" }, { x: 0, z: 0 }, ALWAYS);
    exhaust = hasTrail(alpha, MOTION_TRAIL);
  }
  assert.ok(exhaust, "aircraft exhaust uses the animated trail material");

  for (const [still, material] of [[false, MOTION_TRAIL], [true, MOTION_TRAIL_STILL]]) {
    const alpha = buffer();
    STRUCTURES.dependency({
      T, solid: buffer(), alpha, c, time: still ? 0 : 1, still, stateColor: () => [0.4, 0.5, 0.6],
    }, { id: "moving-boat", kind: "dependency", state: "healthy" },
    { x: 0, z: 0, angle: -Math.PI / 2, wake: 1 });
    assert.ok(hasTrail(alpha, material), `boat wake uses ${still ? "stationary" : "animated"} trail material`);
  }

  const factoryAlpha = buffer();
  EFFECTS.agent({
    T, solid: buffer(), alpha: factoryAlpha, c, stateColor: () => [0.4, 0.5, 0.6],
    sprite() {}, basis: { right: [1, 0, 0] }, time: 2, still: false,
  }, { id: "running-factory", state: "running" }, { x: 0, z: 0 }, ALWAYS);
  assert.ok(hasTrail(factoryAlpha, MOTION_TRAIL), "running factory cargo uses the animated trail material");
});

test("town rain falls with game time, stands still with reduced motion and leaves the airport shower to tile previews", () => {
  const T = new Proxy({}, { get: () => [0.4, 0.5, 0.6] }), area = { x0: -4, x1: 4, z0: -3, z1: 3 };
  function draw(weather, { time = 0, still = false, bolt = false } = {}) {
    const solid = buffer(), alpha = buffer();
    drawRain({ T, solid, alpha, c: (rgb, opacity = 1) => [...rgb, opacity], time, still }, area, weather, bolt);
    assert.ok(alpha.view().every(Number.isFinite) && solid.view().every(Number.isFinite));
    return { beams: alpha.view(), bolts: solid.count };
  }
  assert.equal(draw("clear").beams.length, 0);
  const { beams } = draw("rain");
  assert.ok(draw("storm").beams.length > beams.length);
  assert.notDeepEqual(draw("rain", { time: 0.3 }).beams, beams);
  assert.deepEqual(draw("rain", { time: 7, still: true }).beams, beams);
  for (let i = 0; i < beams.length; i += STRIDE) {
    const [x, y, z] = beams.subarray(i, i + 3);
    assert.ok(x > area.x0 - 0.02 && x < area.x1 + 0.2 && z > area.z0 - 0.02 && z < area.z1 + 0.02 && y > 0);
  }
  assert.equal(draw("storm").bolts, 0);
  assert.ok(draw("storm", { bolt: true }).bolts > 0, "lightning strikes during a storm");
  const flashes = Array.from({ length: 2000 }, (_, i) => lightning(i * 0.03)).filter(Boolean).length;
  assert.ok(flashes > 0 && flashes < 200, "lightning flickers briefly and rarely");
  const airport = raining => {
    const solid = buffer(), production = { at: 0, health: "healthy", weather: "storm", freeze: null, telemetry: { backlog: 0, throughput: 1 } };
    EFFECTS.deployment({ T, solid, alpha: buffer(), c: (rgb, opacity = 1) => [...rgb, opacity], airport: "prod", production, flight: 0,
      still: true, time: 0, raining }, { id: "prod", state: "success" }, { x: 0, z: 0 }, 0);
    return solid.count;
  };
  assert.ok(airport(false) > airport(true), "town-wide rain replaces the airport's own shower");
});

test("feature constructions keep dependency order, and closed PRs break out", () => {
  const m = C.normalize({
    features: [{ id: "f", title: "Search" }, { id: "g", title: "Empty" }],
    pulls: [
      { id: "m", feature: "f", state: "merged", health: 90 }, { id: "o", feature: "f", state: "open", review: "approved", health: 64 },
      { id: "d", feature: "f", state: "draft", size: 10 }, { id: "x", feature: "f", state: "closed" }, { id: "solo", state: "open" },
    ],
  });
  const f = m.byId.get("f"), floor = id => m.byId.get(id).stack;
  assert.deepEqual(f.stack.floors, ["m", "o", "d"]);
  assert.deepEqual(["m", "o", "d"].map(id => floor(id).floor), [0, 1, 2]);
  assert.equal(floor("m").top, floor("o").base, "floors stack on each other");
  assert.equal(floor("x").floor, -1, "a closed pull request broke out");
  assert.deepEqual([floor("d").last, floor("m").last], [true, false]);
  assert.equal(floor("o").ready, true, "approved, green and every floor below merged");
  assert.deepEqual([f.state, f.stack.health, m.byId.get("g").state], ["building", 90, "planned"]);
  assert.equal(floor("solo").blocked, true, "an unapproved open pull request blocks its building");
  assert.equal(m.byId.get("o").health, 64);
  assert.throws(() => C.normalize({ pulls: [{ id: "p", health: 101 }] }), /health must be a number from 0 to 100/);
  assert.throws(() => C.normalize({ pulls: [{ id: "p", feature: "nope" }] }), /nope/);

  const blocked = C.normalize({ features: [{ id: "f" }], pulls: [{ id: "a", feature: "f", state: "open" }, { id: "b", feature: "f", state: "open", review: "approved" }] });
  assert.equal(blocked.byId.get("f").state, "blocked");
  assert.equal(blocked.byId.get("b").stack.ready, false, "a floor cannot merge before the blocked floor below it");
  assert.equal(blocked.byId.get("b").stack.conflict, true);
  assert.equal(signOf(blocked.byId.get("b")), "pull:conflict");
  assert.deepEqual(C.summarize(blocked).blocked, 2);

  const p = C.layout(m), lot = p.lots.get("f");
  for (const id of ["m", "o", "d", "x"]) assert.deepEqual([p.lots.get(id).x, p.lots.get(id).z], [lot.x, lot.z], "floors stand on the feature's lot");
  assert.notDeepEqual([p.lots.get("solo").x, p.lots.get("solo").z], [lot.x, lot.z]);
});

test("draft foundations cannot be bypassed and conflicts clear only after earlier PRs merge", () => {
  const data = {
    features: [{ id: "f" }],
    pulls: [{ id: "base", feature: "f", state: "draft", checks: "success" },
      { id: "discarded", feature: "f", state: "closed" },
      { id: "upper", feature: "f", state: "open", review: "approved", checks: "success" }],
  };
  const world = C.createWorld(data, { economy: false, defaultScript: "idle" });
  const before = world.model.byId.get("upper").stack;
  assert.deepEqual(world.model.byId.get("f").stack.floors, ["base", "upper"]);
  assert.equal(before.conflict, true);
  assert.equal(world.merge("upper"), false, "green checks and approval do not bypass the foundation");
  assert.equal(world.model.byId.get("upper").state, "open");
  assert.equal(world.markReady("base"), true);
  assert.equal(world.approve("base"), true);
  assert.equal(world.merge("base"), true);
  const after = world.model.byId.get("upper").stack;
  assert.equal(after.conflict, false);
  assert.equal(after.ready, true);
  assert.equal(after.base, before.base, "merging does not move constructions");
  assert.equal(world.merge("upper"), true);
  assert.equal(world.model.byId.get("f").state, "shipped");
  assert.deepEqual(C.normalize(C.toState(world.model)).byId.get("f").stack.floors, ["base", "upper"]);
});

test("only daily issue and PR producers become farms, including after workflow edits", () => {
  const world = C.createWorld({ agents: [{ id: "a", engine: "copilot" }] });
  const edit = (on, ...outputs) => {
    world.setWorkflow("a", { on, outputs });
    return world.model.byId.get("a");
  };
  assert.equal(edit("issues", "create-pull-request").farm, false);
  assert.equal(edit("schedule", "add-comment", "create-issue").farm, true);
  assert.equal(edit("schedule", "create-pull-request-review-comment").farm, false);
  const agent = edit("schedule", "create-pull-request");
  assert.equal(agent.farm, true);
  assert.equal(C.normalize(C.toState(world.model)).byId.get("a").farm, true);
  const T = new Proxy({}, { get: () => [0.4, 0.5, 0.6] });
  const draw = e => {
    const solid = buffer();
    STRUCTURES.agent({ T, solid, c: rgb => rgb }, e, { x: 0, z: 0 }, 0);
    const vertices = solid.view();
    assert.ok(vertices.every(Number.isFinite));
    for (let i = 0; i < vertices.length; i += STRIDE) {
      assert.ok(Math.abs(vertices[i]) <= 1 && Math.abs(vertices[i + 2]) <= 0.5, "within the 2x1 lot");
    }
    return vertices;
  };
  assert.notDeepEqual(draw(agent), draw(edit("schedule", "create-discussion")));
});

test("an agentic workflow takes a 2x1 lot and an R&D lab stays 1x1", () => {
  const world = C.createWorld({ agents: [{ id: "a", engine: "copilot" }, { id: "lab", engine: "copilot", lab: true }] });
  const a = world.plan.lots.get("a"), lab = world.plan.lots.get("lab");
  assert.equal(a.wide, true);
  assert.equal(a.slot % 2, 0);
  const slots = world.plan.blocks.get(`${a.bx},${a.bz}`).slots;
  assert.equal(slots[a.slot], "a");
  assert.equal(slots[a.slot + 1], "a");
  assert.ok(!lab.wide);
  assert.equal(world.plan.blocks.get(`${lab.bx},${lab.bz}`).slots.filter(id => id === "lab").length, 1);
});

test("threat detection marks a failed run's safe outputs as quarantined until the next run", () => {
  const model = flagged => C.normalize({ agents: [{ id: "a", engine: "copilot", ...flagged }] }).byId.get("a");
  assert.equal(model({ status: "failure", threat: true }).threat, true);
  assert.equal(model({ status: "success", threat: true }).threat, undefined, "only a failed run can be flagged");
  assert.equal(model({ status: "failure", threat: true, lab: true }).threat, undefined);
  assert.throws(() => model({ status: "failure", threat: "yes" }), /threat must be a boolean/);
  assert.equal(C.normalize(C.toState(C.normalize({ agents: [{ id: "a", engine: "copilot", status: "failure", threat: true }] }))).byId.get("a").threat, true);

  const world = C.createWorld({ agents: [{ id: "a", engine: "copilot", status: "failure", threat: true, workflow: { on: "workflow_dispatch" } }] });
  assert.equal(world.model.byId.get("a").threat, true);
  const T = new Proxy({}, { get: () => [0.4, 0.5, 0.6] }), solid = buffer(), alpha = buffer();
  const ctx = { T, solid, alpha, c: rgb => rgb, stateColor: () => [1, 0, 0], sprite: () => {}, basis: { right: [1, 0, 0] }, time: 0, still: true };
  const e = world.model.byId.get("a"), lot = world.plan.lots.get("a");
  EFFECTS.agent(ctx, e, lot, 0);
  const flaggedAlpha = alpha.view().length;
  const clear = { ...e, threat: undefined }, calm = buffer();
  EFFECTS.agent({ ...ctx, solid: buffer(), alpha: calm }, clear, lot, 0);
  assert.ok(flaggedAlpha > calm.view().length, "the alarm and quarantine glow draw over the scan");
  assert.equal(world.dispatch("a"), true);
  for (let i = 0; i < 300 && world.model.byId.get("a").state !== "running"; i++) world.step();
  assert.equal(world.model.byId.get("a").state, "running");
  assert.equal(world.model.byId.get("a").threat, undefined, "starting the next run clears the flag");
});

test("PR buildings grow with changed lines and keep their lot and stack order", () => {
  const w = C.createWorld({ features: [{ id: "f" }], pulls: [
    { id: "lower", feature: "f" }, { id: "upper", feature: "f" }, { id: "solo" },
  ] });
  const { x, z } = w.plan.lots.get("solo");
  let height = 0;
  for (const [size, design] of [[0, "house"], [19, "house"], [20, "apartment"], [99, "apartment"],
    [100, "high-rise"], [499, "high-rise"], [500, "empire-state-building"]]) {
    const state = C.toState(w.model);
    state.pulls[0].size = state.pulls[2].size = size;
    w.update(state);
    const lower = w.resolve("lower"), upper = w.resolve("upper"), solo = w.resolve("solo");
    assert.equal(architectureOf(solo).id, design);
    assert.equal(architectureOf(lower).id, design);
    assert.equal(upper.stack.base, lower.stack.top);
    assert.ok(solo.stack.top > height);
    assert.equal(solo.stack.top, heightOf(solo));
    height = solo.stack.top;
    assert.deepEqual([w.plan.lots.get("solo").x, w.plan.lots.get("solo").z], [x, z]);
  }
});

test("the PR architecture library gives every size a stable, bounded construction in each state", () => {
  const T = Object.fromEntries(["building", "roof", "road", "bg", "fg", "info", "accent", "done", "fail", "warn", "line", "run"].map((k, i) => [k, [0.1 + i * 0.03, 0.3, 0.5]]));
  const mesh = (id, state, feature = false) => {
    const m = C.normalize({ features: feature ? [{ id: "f" }] : [], pulls: [
      { id, state, size: [0, 40, 180, 650][Number(id.slice(3)) % 4], review: "approved", ...(feature ? { feature: "f" } : {}) },
      ...(feature ? [{ id: "next", feature: "f", state: "draft" }] : []),
    ] });
    const e = m.byId.get(id), solid = buffer(), lines = buffer();
    STRUCTURES.pull({ T, solid, lines, c: (rgb, a = 1, glow = 0) => [...rgb, a, glow] }, e, { x: 2, z: 3 }, -1000);
    for (const data of [solid.view(), lines.view()]) {
      assert.ok(data.every(Number.isFinite), `${id} ${state}: finite mesh`);
      for (let i = 0; i < data.length; i += STRIDE) {
        assert.ok(Math.abs(data[i] - 2) <= 0.65 && Math.abs(data[i + 2] - 3) <= 0.65, "fits its lot");
        assert.ok(data[i + 1] >= 0 && data[i + 1] <= e.stack.top + 1e-6, "fits its picking span");
      }
    }
    return { e, solid: solid.view(), lines: lines.view() };
  };
  assert.deepEqual(ARCHITECTURES.map(a => a.label), ["House", "Apartment", "High rise", "Empire State Building"]);
  assert.equal(ARCHITECTURES.filter(a => a.group === "basic").length, 3);
  assert.equal(ARCHITECTURES.filter(a => a.group === "landmark").length, 1);
  const ids = Array.from({ length: 120 }, (_, i) => `pr-${i}`);
  const house = buffer();
  architecture({ T, solid: house, c: rgb => rgb }, { id: "pr-0", size: 0, state: "draft" }, { x: 0, z: 0 }, 0, 1, -1000);
  const vertices = house.view();
  let slopedRoof = false;
  for (let i = 0; i < vertices.length; i += 3 * STRIDE) {
    const axis = n => [vertices[i + n], vertices[i + STRIDE + n], vertices[i + 2 * STRIDE + n]];
    const [dx, dy, dz] = [0, 1, 2].map(n => Math.max(...axis(n)) - Math.min(...axis(n)));
    assert.ok(Math.min(dx, dz) < 0.08, "no diagonals across roof panels or horizontal faces");
    if (dy > 0.08 && Math.max(dx, dz) > 0.08) {
      assert.ok(Math.min(...axis(1)) > 0.5, "no diagonals across walls");
      slopedRoof = true;
    }
  }
  assert.ok(slopedRoof, "the outline retains the sloped gable edges");
  const signatures = new Set(), glows = new Set(), lights = new Set();
  for (const id of ids) {
    const open = mesh(id, "open"), merged = mesh(id, "merged"), draft = mesh(id, "draft");
    const positions = data => Array.from(data).filter((_, i) => i % STRIDE < 3);
    assert.deepEqual(positions(open.solid), positions(merged.solid), "merging preserves the architecture");
    assert.ok(draft.solid.some((y, i) => i % STRIDE === 1 && y > draft.e.stack.top / 2), "draft beams rise above the foundation");
    assert.equal(draft.lines.length, open.lines.length, "draft outlines do not use single-pixel lines");
    assert.deepEqual(mesh(id, "open").solid, open.solid, "deterministic geometry and finishes");
    assert.equal(architectureOf(open.e), architectureOf(mesh(id, "open", true).e), "same design when stacked");
    mesh(id, "draft", true);
    mesh(id, "closed");
    signatures.add(JSON.stringify(positions(open.solid)));
    for (let i = 0; i < merged.solid.length; i += STRIDE) if (merged.solid[i + 10] > 0) {
      glows.add(merged.solid[i + 10].toFixed(3));
      lights.add(Array.from(merged.solid.subarray(i + 6, i + 9), v => v.toFixed(3)).join());
    }
  }
  assert.ok(glows.size >= 20 && lights.size >= 20, `merged windows vary in light (${glows.size} glows, ${lights.size} colours)`);
  assert.equal(signatures.size, ids.length, "individual proportions and orientations distinguish PRs");
});

test("Town Hall uses the Actions signs for default-branch CI", () => {
  for (const status of ["pending", "running", "failure", "success"]) {
    const { branch } = C.normalize({ branch: { status } });
    assert.equal(signOf(branch), signOf({ kind: "run", state: status === "pending" ? "queued" : status }));
  }
});

test("each hall fits its selected lot footprint and the clock tower reaches its advertised height", () => {
  const T = { building: [0.3, 0.3, 0.3], roof: [0.4, 0.4, 0.4], bg: [0, 0, 0], fg: [1, 1, 1], accent: [0, 1, 0] };
  const model = C.normalize(state());
  let lastHeight = 0;
  for (const [townHall, [width, depth]] of Object.entries({ village: [1, 1], city: [2, 1], capital: [2, 2] })) {
    const plan = C.layout(model, null, { townHall }), lot = plan.lots.get(C.HALL), solid = buffer();
    STRUCTURES.hall({ T, solid, c: rgb => rgb }, model.branch, lot, -1000);
    const vertices = solid.view();
    assert.ok(vertices.every(Number.isFinite));
    const extent = axis => Math.max(...vertices.filter((_, i) => i % STRIDE === axis).map(Math.abs));
    assert.ok(extent(0) > width * 0.4 && extent(0) <= width / 2);
    assert.ok(extent(2) > depth * 0.4 && extent(2) <= depth / 2);
    assert.ok(extent(1) > lastHeight && Math.abs(extent(1) - heightOf(model.branch, lot)) < 1e-6);
    lastHeight = extent(1);
    assert.equal(lotAt(plan, 0.8, 0.8), null, "unused plaza space stays reserved");
  }
});

test("enterprise house types keep distinct, lot-sized architecture through a city snapshot", () => {
  const houses = Object.entries(C.enterprise.neighborhoods).flatMap(([neighborhood, types]) =>
    types.filter(type => type !== "Town Hall").map(type => ({ neighborhood, type, name: "Shared label", id: `house:${type}` })));
  const model = C.normalize(C.toState(C.normalize({ houses })));
  const T = new Proxy({}, { get: () => [0.4, 0.5, 0.6] });
  const signatures = new Set(), lot = { x: 3, z: -2, slot: 3 };
  for (const { id, type } of houses) {
    const e = model.byId.get(id), solid = buffer();
    tileFor(e).draw({ T, solid, c: rgb => rgb }, e, lot, 0);
    const v = solid.view(), positions = [];
    assert.ok(v.every(Number.isFinite) && solid.count <= 2048, type);
    let peak = 0;
    for (let i = 0; i < v.length; i += STRIDE) {
      const x = v[i] - lot.x, y = v[i + 1], z = v[i + 2] - lot.z;
      assert.ok(Math.abs(x) <= .5 && Math.abs(z) <= .5 && y >= 0, type);
      peak = Math.max(peak, y);
      positions.push(x, y, z);
    }
    assert.ok(peak > .36 && Math.abs(peak - heightOf(e, lot)) < 1e-6, `${type}: picking matches roof`);
    signatures.add(JSON.stringify(positions));
  }
  assert.equal(signatures.size, houses.length, "geometry distinguishes houses even without colors or labels");
});

const deps = () => C.normalize({
  name: "octo-org/power",
  dependencies: [
    { id: "react", version: "18.2.0", latest: "18.2.0", ecosystem: "npm" },
    { id: "lodash", version: "4.17.20", latest: "4.17.21", ecosystem: "npm" },
    { id: "requests", version: "2.25.0", ecosystem: "pip" },
    { id: "axios", version: "0.21.0", severity: "critical", number: 12, ecosystem: "npm" },
    { id: "minimist", version: "1.2.5", severity: "low", ecosystem: "npm" },
    { id: "pinned", version: "1.0.0", latest: "2.0.0", state: "healthy" },
    { id: "cobra", ecosystem: "go" }, { id: "viper", ecosystem: "go" },
  ],
});

test("dependencies keep their versions, ecosystem neighbours and Dependabot links", () => {
  const m = deps(), dep = id => m.byId.get(id);
  assert.deepEqual(["react", "lodash", "requests", "axios", "minimist", "pinned"].map(id => dep(id).state), ["healthy", "outdated", "healthy", "alert", "alert", "healthy"]);
  assert.deepEqual(["react", "lodash", "axios", "minimist"].map(id => dep(id).line), [{ prev: "", next: "lodash" }, { prev: "react", next: "axios" }, { prev: "lodash", next: "minimist" }, { prev: "axios", next: "" }]);
  assert.deepEqual([dep("requests").line, dep("pinned").line], [{ prev: "", next: "" }, { prev: "", next: "" }]);
  const s = C.summarize(m);
  assert.deepEqual([s.dependencies, s.outdated, s.alerts], [8, 1, 2]);
  assert.equal(dep("axios").url, "https://github.com/octo-org/power/security/dependabot/12");
  assert.equal(dep("axios").ref, "alert 12");
  assert.equal(C.resolveRef(m, "https://github.com/octo-org/power/security/dependabot/12")?.id, "axios");
  assert.throws(() => C.normalize({ dependencies: [{ id: "x", severity: "urgent" }] }), /dependency x severity/);
  assert.throws(() => C.normalize({ dependencies: [{ id: "x", state: "broken" }] }), /dependency x state/);
  const back = C.normalize(C.toState(m));
  assert.deepEqual(back.entities.filter(e => e.kind === "dependency").map(e => [e.id, e.state, e.version, e.latest, e.severity, e.line.next]),
    m.entities.filter(e => e.kind === "dependency").map(e => [e.id, e.state, e.version, e.latest, e.severity, e.line.next]));
});

test("code scanning alerts become hazard plots in the Issues district with code scanning links", () => {
  const m = C.normalize({ name: "octo-org/power", issues: [{ id: "i" }], codeScanning: [
    { id: "scan-7", number: 7, rule: "js/sql-injection", title: "SQL injection", severity: "critical", path: "src/db.js", line: 12 },
    { id: "scan-3", number: 3, rule: "js/xss", state: "fixed" },
  ] });
  const scan = m.byId.get("scan-7");
  assert.deepEqual([scan.kind, scan.state, scan.label, scan.tool, scan.severity], ["scan", "open", "SQL injection", "CodeQL", "critical"]);
  assert.equal(m.byId.get("scan-3").label, "js/xss");
  assert.equal(scan.url, "https://github.com/octo-org/power/security/code-scanning/7");
  assert.equal(scan.ref, "code scanning 7");
  assert.equal(C.resolveRef(m, "https://github.com/octo-org/power/security/code-scanning/7")?.id, "scan-7");
  const s = C.summarize(m);
  assert.deepEqual([s.scans, s.openScans], [2, 1]);
  const plan = C.layout(m), lot = plan.lots.get("scan-7"), block = plan.blocks.get(`${lot.bx},${lot.bz}`);
  assert.equal(block.kind, "issue");
  assert.throws(() => C.normalize({ codeScanning: [{ id: "x", severity: "moderate" }] }), /code scanning alert x severity/);
  assert.throws(() => C.normalize({ codeScanning: [{ id: "x", state: "alert" }] }), /code scanning alert x state/);
  const back = C.normalize(C.toState(m));
  const facts = model => model.entities.filter(e => e.kind === "scan").map(e => [e.id, e.state, e.severity, e.rule, e.path, e.line]);
  assert.deepEqual(facts(back), facts(m));
});

test("dependency upstream repositories do not change the consuming repository's alert identity", () => {
  const m = C.normalize({ name: "octo/town", dependencies: [
    { id: "vendor", upstream: "vendor/project", upstreamOwnerId: 123, repo: "consumer/app", number: 12 },
    { id: "unknown", name: "@scope/package", ecosystem: "npm", repo: "consumer/app", number: 13 },
    { id: "action", name: "actions/checkout", ecosystem: "actions" },
  ] });
  const back = C.normalize(C.toState(m));
  assert.equal(back.byId.get("vendor").upstream, "vendor/project");
  assert.equal(back.byId.get("vendor").ownerAvatar, "https://avatars.githubusercontent.com/u/123?s=96&v=4");
  assert.equal(back.byId.get("vendor").url, "https://github.com/consumer/app/security/dependabot/12");
  assert.equal(back.byId.get("unknown").ownerAvatar, "");
  assert.equal(back.byId.get("action").upstream, "actions/checkout");
  assert.equal(back.byId.get("action").ownerAvatar, "https://avatars.githubusercontent.com/actions?s=96");
  assert.throws(() => C.normalize({ dependencies: [{ id: "bad", upstream: "../avatar" }] }), /upstream/);
  assert.throws(() => C.normalize({ dependencies: [{ id: "bad", upstreamOwnerId: -1 }] }), /upstreamOwnerId/);
});

test("dependency berths and turning boats stay off land and out of the Shipyard channel", () => {
  const dependencies = Array.from({ length: 25 }, (_, i) => ({ id: `pkg-${i}` }));
  const map = { grid: "Hd1", ring: 0, pins: { 1: "pkg-0" } };
  const p = C.layout({ dependencies, releases: [{ id: "ship", tag: "v1" }] }, null, map);
  const { river, lots } = p, berths = dependencies.map(e => lots.get(e.id));
  assert.equal(p.blocks.size, 1);
  assert.equal(C.route(p, "branch", "pkg-0").at(-2).z, roadAt(p.bounds.minBz));
  for (const lot of berths) {
    assert.equal(lotAt(p, lot.x, lot.z), null);
    assert.ok(lot.z < river.z1 && lot.z > river.z1 - 1, "moored against the town bank");
    for (const other of berths) if (other !== lot) assert.ok(Math.hypot(other.x - lot.x, other.z - lot.z) > 1.5);
    for (const time of [0, 1, 2, 3, 4, 4.7]) {
      const { x, z } = dependencyVoyage(lot, time);
      assert.ok(x - 0.7 > river.x0 && x + 0.7 < river.x1 && z - 0.7 > river.z0);
      assert.ok(x + 0.7 < releaseBoat(river, 0).x - 0.62);
    }
  }
});

test("alert boats sink bow first and leak oil even with reduced motion", () => {
  const m = deps(), T = new Proxy({}, { get: () => [0.4, 0.5, 0.6] });
  function draw(id, time = 0, still = true) {
    const e = m.byId.get(id), lot = { x: 0, z: 0 }, solid = buffer(), alpha = buffer();
    const ctx = { T, solid, alpha, c: (rgb, a = 1, glow = 0) => [...rgb, a, glow], stateColor: () => [0.4, 0.5, 0.6], time, still };
    STRUCTURES.dependency(ctx, e, lot);
    EFFECTS.dependency(ctx, e, lot);
    const v = solid.view();
    assert.ok(v.every(Number.isFinite) && alpha.view().every(Number.isFinite));
    const ys = v.filter((_, i) => i % STRIDE === 1);
    assert.ok(Math.max(...ys) <= heightOf(e) + 1e-6);
    return { bow: Math.min(...ys), oil: alpha.view() };
  }
  for (const id of ["react", "lodash"]) {
    const boat = draw(id);
    assert.equal(boat.bow, 0);
    assert.equal(boat.oil.length, 0);
  }
  const critical = draw("axios"), low = draw("minimist");
  assert.ok(critical.bow < -0.3 && low.bow < -0.3);
  assert.ok(critical.oil.length > low.oil.length && low.oil.length > 0);
  assert.deepEqual(critical, draw("axios", 1));
  assert.notDeepEqual(draw("axios", 0, false), draw("axios", 1, false));
});

test("free lots vary between a lawn, trees, a meadow, a garden and a parking lot, each inside its lot", () => {
  const T = new Proxy({}, { get: (_, k) => (k === "light" ? false : [0.4, 0.5, 0.6]) });
  const seen = new Set();
  for (let i = 0; i < 100; i++) seen.add(lotSceneOf(i / 100));
  assert.deepEqual([...seen].sort(), [...LOT_SCENES].sort(), "every scene has a share of lots");
  const meshes = new Set();
  for (const scene of LOT_SCENES) {
    const solid = buffer(), shown = drawFreeLot(terrain({ T, solid, c: (rgb, a = 1, glow = 0) => [...rgb, a, glow], born: -1000 }), 3, -2, 0.1, scene);
    assert.equal(shown, scene);
    const v = solid.view();
    assert.ok(v.every(Number.isFinite), `${scene}: finite mesh`);
    for (let j = 0; j < v.length; j += STRIDE) assert.ok(Math.abs(v[j] - 3) <= 0.48 + 1e-5 && Math.abs(v[j + 2] + 2) <= 0.48 + 1e-5 && v[j + 1] >= 0, `${scene}: fits its lot`);
    meshes.add(solid.count);
  }
  assert.equal(meshes.size, LOT_SCENES.length, "each scene draws something different");
});

test("district paving stays distinct without colour and persists under buildings", () => {
  const T = new Proxy({}, { get: () => [0.4, 0.5, 0.6] });
  const paving = new Set();
  for (const kind of KINDS) {
    const style = hud.contributes.find(c => c.lot?.district === kind).lot;
    const draw = occupied => {
      const solid = buffer();
      drawDistrictLot(terrain({ T, solid, c: rgb => [...rgb, 1, 0], born: -1000 }), style, 3, -2, 0.1, occupied);
      return solid.view();
    };
    const built = draw(true), vacant = draw(false);
    assert.deepEqual(vacant.slice(0, built.length), built, kind);
    assert.ok(vacant.every(Number.isFinite), kind);
    for (let j = 0; j < built.length; j += STRIDE) {
      assert.ok(Math.abs(built[j] - 3) <= 0.5 && Math.abs(built[j + 2] + 2) <= 0.5, kind);
      assert.ok(built[j + 1] < 0.005, `${kind} paving stays below lot decorations`);
    }
    paving.add(built.join(","));
  }
  assert.equal(paving.size, KINDS.length);
});

test("empty-lot decorations keep a hint of colour without competing with status signs", () => {
  const grey = [0.5, 0.5, 0.5], accent = [1, 0, 0];
  const T = { park: grey, ground: grey, road: grey, building: grey, bg: grey, fg: grey,
    ok: accent, run: accent, done: accent, warn: accent, fail: accent, info: accent, idle: accent };
  for (const scene of ["trees", "meadow", "garden", "parking"]) {
    const solid = buffer();
    drawFreeLot(terrain({ T, solid, c: rgb => rgb, born: -1000 }), 0, 0, 0.9, scene);
    const v = solid.view();
    let peak = 0;
    for (let j = 6; j < v.length; j += STRIDE) peak = Math.max(peak, v[j] - v[j + 1]);
    assert.ok(peak > 0 && peak < 0.5, `${scene}: less than half the status colour's channel spread (${peak})`);
  }
});

test("a meadow keeps its wildflowers in place across redraws", () => {
  const T = new Proxy({}, { get: () => [0.4, 0.5, 0.6] });
  const draw = r => {
    const solid = buffer();
    assert.equal(drawFreeLot(terrain({ T, solid, c: rgb => [...rgb, 1, 0], born: -1000 }), 0, 0, r), "meadow");
    return solid.view();
  };
  assert.deepEqual(draw(0.86), draw(0.86));
  assert.notDeepEqual(draw(0.86), draw(0.9));
});

const plan = n => C.layout(C.normalize({
  issues: Array.from({ length: n }, (_, i) => ({ id: `i${i}` })),
  pulls: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, size: i * 10 })),
  runs: Array.from({ length: n }, (_, i) => ({ id: `r${i}` })),
  agents: Array.from({ length: n }, (_, i) => ({ id: `a${i}`, engine: C.engines[i % C.engines.length] })),
}));

test("layout is deterministic, never overlaps and grows each district toward its own quadrant", () => {
  const a = plan(30), b = plan(30);
  assert.deepEqual([...a.lots], [...b.lots]);
  const cells = new Set();
  for (const lot of a.lots.values()) {
    if (lot.kind === "hall") { assert.deepEqual([lot.x, lot.z], [0, 0]); continue; }
    const key = `${lot.x},${lot.z}`;
    assert.ok(!cells.has(key), `overlap at ${key}`);
    cells.add(key);
    assert.ok(!(lot.bx === 0 && lot.bz === 0), `${lot.id} built on the town hall block`);
    assert.equal(a.blocks.get(`${lot.bx},${lot.bz}`).kind, lot.kind);
  }
  const mean = kind => {
    const lots = [...a.lots.values()].filter(lot => lot.kind === kind);
    return [lots.reduce((n, l) => n + l.x, 0) / lots.length, lots.reduce((n, l) => n + l.z, 0) / lots.length];
  };
  const quadrants = { issue: [-1, -1], pull: [1, -1], run: [1, 1], agent: [-1, 1] };
  for (const [kind, [sx, sz]] of Object.entries(quadrants)) {
    const [x, z] = mean(kind);
    assert.ok(Math.sign(x) === sx && Math.sign(z) === sz, `${kind} centroid ${x},${z}`);
  }
  const { minBx, maxBx, minBz, maxBz } = a.bounds;
  for (const block of a.blocks.values()) assert.ok(block.bx > minBx && block.bx < maxBx && block.bz > minBz && block.bz < maxBz);
});

test("layout keeps surviving buildings in place and refills their district first", () => {
  const before = C.layout(C.normalize(state()));
  const data = state();
  const next = { ...data, issues: [...data.issues.filter(issue => issue.id !== "i2"), { id: "i9" }] };
  const after = C.layout(C.normalize(next), before);
  for (const [id, lot] of before.lots) if (id !== "i2") assert.deepEqual(after.lots.get(id), lot, id);
  assert.equal(after.lots.has("i2"), false);
  const i9 = after.lots.get("i9");
  assert.equal(`${i9.bx},${i9.bz}`, `${before.lots.get("i1").bx},${before.lots.get("i1").bz}`);
});

test("routes run along the roads between lot centres", () => {
  const p = plan(9), onRoad = v => Math.abs((((v + 1.5) % 3) + 3) % 3) < 1e-9;
  const ids = [...p.lots.keys()];
  for (const from of ids.slice(0, 12)) for (const to of ids.slice(-12)) {
    if (from === to) continue;
    const path = C.route(p, from, to), a = p.lots.get(from), b = p.lots.get(to);
    assert.deepEqual(path[0], { x: a.x, z: a.z });
    assert.deepEqual(path[path.length - 1], { x: b.x, z: b.z });
    for (let i = 1; i < path.length; i++) {
      const s = path[i - 1], t = path[i];
      assert.ok(s.x === t.x || s.z === t.z, `diagonal step ${from}→${to}`);
      if (i > 1 && i < path.length - 1) assert.ok(s.x === t.x ? onRoad(s.x) : onRoad(s.z), `off-road segment ${from}→${to} ${JSON.stringify([s, t])}`);
    }
  }
  assert.throws(() => C.route(p, "branch", "nope"), /unknown lot nope/);
});

const ADVISORY = "GHSA-2222-3333-4444";
const advisoryWorld = (advisories, options) => C.createWorld({ name: "octo/app", advisories }, undefined, options);
const advanceGame = (world, seconds) => { const end = world.time + seconds; while (world.time < end) world.advance(0.1); };

test("security advisories validate GitHub ids and keep CVE state consistent with publication", () => {
  const model = C.normalize({ name: "octo/app", advisories: [
    { id: ADVISORY, title: "RCE", severity: "critical", reporter: "mona" },
    { id: "a2", state: "published", cve: "CVE-2025-12345" },
  ] });
  const draft = model.byId.get(ADVISORY), published = model.byId.get("a2");
  assert.deepEqual([draft.state, draft.ghsa, draft.ref, draft.url], ["draft", ADVISORY, ADVISORY, `https://github.com/octo/app/security/advisories/${ADVISORY}`]);
  assert.equal(C.resolveRef(model, `https://github.com/octo/app/security/advisories/${ADVISORY.toLowerCase()}`), draft);
  assert.equal(published.cveState, "published");
  assert.deepEqual([C.summarize(model).advisories, C.summarize(model).openAdvisories], [2, 1]);
  const bad = advisory => assert.throws(() => C.normalize({ advisories: [{ id: "a", ...advisory }] }));
  bad({ ghsa: "GHSA-aaaa-bbbb-cccc" });
  bad({ cve: "CVE-25-1" });
  bad({ cveState: "requested", cve: "CVE-2025-12345" });
  bad({ cveState: "reserved" });
  bad({ state: "draft", cveState: "published", cve: "CVE-2025-12345" });
  bad({ state: "published", cveState: "reserved", cve: "CVE-2025-12345" });
  bad({ reporter: "not a login" });
});

test("CityAdvisory: maintainer transitions follow GitHub's state machine", () => {
  // The ADVISORY_ACTIONS table checked in spec/CityAdvisory.tla.
  const allowed = { accept: ["triage"], close: ["triage", "draft"], reopen: ["closed"], publish: ["draft"], requestCve: ["draft", "published"] };
  const next = { accept: "draft", close: "closed", reopen: "draft", publish: "published" };
  for (const [action, from] of Object.entries(allowed)) {
    for (const state of ["triage", "draft", "published", "closed", "withdrawn"]) {
      const world = advisoryWorld([{ id: ADVISORY, state }]);
      assert.equal(world.advisory(ADVISORY, action, "You"), from.includes(state), `${action} from ${state}`);
      const e = world.model.byId.get(ADVISORY);
      assert.equal(e.state, from.includes(state) ? next[action] ?? state : state, `${action} from ${state}`);
    }
  }
  const world = advisoryWorld([{ id: ADVISORY }]);
  assert.throws(() => world.advisory(ADVISORY, "withdraw"), /unknown action/);
  assert.throws(() => world.advisory("nope", "publish"), /unknown security advisory/);
});

test("CityAdvisory: GitHub reserves a requested CVE after its review and publishes it with the advisory", () => {
  const world = advisoryWorld([{ id: ADVISORY }, { id: "a2", state: "published" }]);
  assert.equal(world.advisory(ADVISORY, "requestCve", "You"), true);
  assert.equal(world.advisory(ADVISORY, "requestCve", "You"), false);
  assert.equal(world.advisory("a2", "requestCve", "You"), true);
  advanceGame(world, 50);
  assert.equal(world.model.byId.get(ADVISORY).cveState, "requested");
  advanceGame(world, 20);
  const draft = world.model.byId.get(ADVISORY), published = world.model.byId.get("a2");
  assert.match(draft.cve, /^CVE-2026-\d{5}$/);
  assert.equal(draft.cveState, "reserved");
  assert.equal(published.cveState, "published");
  assert.equal(world.advisory(ADVISORY, "publish", "You"), true);
  assert.deepEqual([world.model.byId.get(ADVISORY).state, world.model.byId.get(ADVISORY).cveState], ["published", "published"]);
  assert.equal(advisoryWorld([{ id: ADVISORY }]).model.byId.get(ADVISORY).cve, "", "ids come only from GitHub's review");
});

test("CityAdvisory: shared and live cities never change private advisories", () => {
  assert.throws(() => advisoryWorld([{ id: ADVISORY }], { replicated: true }).advisory(ADVISORY, "publish"), /unavailable in multiplayer/);
  assert.throws(() => advisoryWorld([{ id: ADVISORY }], { live: true }).advisory(ADVISORY, "publish"), /live city/);
  const server = C.createServer({ name: "octo/app", advisories: [{ id: ADVISORY }] });
  try { assert.equal(server.world.model.byId.has(ADVISORY), false); } finally { server.close(); }
});

test("the SOC 2 archive fits its lot and tells its states apart without colour", () => {
  const T = new Proxy({}, { get: () => [0.4, 0.5, 0.6] }), lot = { x: 3, z: -2 }, shapes = new Set();
  for (const state of ["review", "unknown", "clear"]) {
    const e = { id: "soc2", kind: "soc2", state }, solid = buffer(), positions = [];
    tileFor(e).draw({ T, solid, c: rgb => rgb, stateColor: () => [0.4, 0.5, 0.6] }, e, lot, 0);
    const v = solid.view();
    let peak = 0;
    for (let i = 0; i < v.length; i += STRIDE) {
      const x = v[i] - lot.x, y = v[i + 1], z = v[i + 2] - lot.z;
      assert.ok(Math.abs(x) <= .5 && Math.abs(z) <= .5 && y >= 0, state);
      peak = Math.max(peak, y);
      positions.push(x, y, z);
    }
    assert.ok(Math.abs(peak - heightOf(e, lot)) < 1e-6, `${state}: picking matches roof`);
    shapes.add(JSON.stringify(positions));
  }
  assert.equal(shapes.size, 3);
});
