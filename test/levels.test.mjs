import assert from "node:assert/strict";
import { test } from "node:test";
import RepoTown from "../public/engine/city.js";
import { createLevels, levels, playLevel } from "../public/levels.js";

test("lesson halls follow the feature allowlist unless the designer picks a size", () => {
  const first = levels[0], { game } = first.config;
  const lessons = createLevels([
    first,
    { ...first, id: "tools", features: ["task", "merge", "editor"] },
    { ...first, id: "full", features: ["task", "merge", "editor", "minimap", "sessions"] },
    { ...first, id: "override", config: { ...first.config, game: { ...game, map: { ...game.map, townHall: "capital" } } } },
  ], { localStorage: { getItem: () => null, setItem() {} } });
  assert.deepEqual(lessons.map(({ config }) => {
    const world = RepoTown.createWorld(config.data, config.game);
    return world.plan.lots.get(RepoTown.HALL).hall.name;
  }), ["Village Hall", "City Hall", "Capital", "Capital"]);
});

test("levels unlock only after their prerequisites and restore partial progress by id", () => {
  const saved = new Map();
  const host = { localStorage: { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) } };
  const first = levels[0];
  const definitions = [
    first,
    { ...first, id: "two", requires: [first.id], metric: { ...first.metric, target: 2 } },
    { ...first, id: "three", requires: [first.id, "two"] },
  ];
  const [one, two, three] = createLevels(definitions, host);
  assert.equal(two.blockedBy, one);
  two.record("pullsMerged");
  one.record("issuesCreated");
  assert.equal(one.complete, false);
  one.record("pullsMerged");
  assert.equal(two.blockedBy, undefined);
  assert.equal(two.count, 0);
  two.record("pullsMerged");
  assert.equal(three.blockedBy, two);

  const [a, b, c] = createLevels(definitions, host);
  assert.equal(a.complete, true);
  assert.equal(b.count, 1);
  assert.equal(c.blockedBy, b);
  b.record("pullsMerged");
  b.record("pullsMerged");
  assert.equal(b.count, 2);
  assert.equal(c.blockedBy, undefined);
  assert.equal(c.count, 0);
});

test("only the assigned task's ready pull is offered for review, and only its merge unlocks the next level", () => {
  const [first, second] = createLevels(levels, { localStorage: { getItem: () => null, setItem() {} } });
  const world = RepoTown.createWorld(first.config.data, first.config.game);
  const mission = playLevel(first, world, () => {});
  mission.action().run(null);
  const other = world.code(world.fileIssue({ title: "Unrelated" }));
  world.markReady(other);
  world.approve(other);
  world.merge(other);
  world.step();
  assert.equal(mission.busy, true);
  for (let i = 0; i < 600; i++) world.step();
  assert.equal(mission.busy, false);
  assert.equal(second.blockedBy, first);
  assert.equal(mission.selects(other), false);
  const pull = world.model.entities.find(e => e.kind === "pull" && e.state === "open");
  assert.ok(mission.selects(pull.id));
  mission.action().run(null);
  assert.equal(world.model.byId.get(pull.id).state, "merged");
  assert.equal(world.model.byId.get(pull.closes).state, "closed");
  assert.equal(second.blockedBy, undefined);
  assert.deepEqual(world.errors, []);
});

test("additional tools are enabled only in the level that opts into them", () => {
  const [first, second] = createLevels([
    { ...levels[0], features: ["task", "merge", "issues", "minimap"] }, levels[1],
  ], { localStorage: { getItem: () => null, setItem() {} } });
  assert.ok(first.config.issues && first.config.minimap);
  assert.ok(!first.config.sessions && !first.config.editor);
  assert.ok(!second.config.issues && !second.config.minimap);
  assert.equal(RepoTown.defineGame(first.config.game).features.dependencies, false);
  assert.equal(RepoTown.defineGame(first.config.game).features.releases, false);
  assert.equal(RepoTown.createWorld(first.config.data, first.config.game).plan.river, null);
});

test("misconfigured levels cannot silently share progress or lock themselves", () => {
  const first = levels[0];
  const host = { localStorage: { getItem: () => null, setItem() {} } };
  assert.throws(() => createLevels([first, first], host), /duplicate level/);
  assert.throws(() => createLevels([{ ...first, requires: [first.id] }], host), /earlier level/);
  assert.throws(() => createLevels([{ ...first, metric: { ...first.metric, target: 0 } }], host), /Invalid target/);
  assert.throws(() => createLevels([{ ...first, features: ["task"] }], host), /requires task and merge/);
});
