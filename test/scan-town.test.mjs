import assert from "node:assert/strict";
import { test } from "node:test";
import { scan } from "../scripts/scan-town.mjs";
import { enableStarters, randomWorld } from "../public/random-world.js";
import RepoTown from "../public/engine/city.js";

const now = Date.parse("2026-06-01T00:00:00Z");
const recent = { created: "2026-05-31T00:00:00Z", open: true };
const page = (rows, remaining = 500, next = false) =>
  `HTTP/2 200 OK\r\nX-RateLimit-Remaining: ${remaining}\r\n${next ? 'Link: <url>; rel="next"\r\n' : ""}\r\n${JSON.stringify(rows)}`;

test("pooled activity produces a reproducible synthetic recipe with runnable NPC assignments", async () => {
  const calls = [];
  const rows = [
    { ...recent, author: 101, title: "private title" }, { ...recent, author: 102 },
    { ...recent, author: 103, pull: true }, { ...recent, author: 103, pull: true, open: false },
    { ...recent, author: 104, pull: true }, { ...recent, author: 105, pull: true, copilot: true, bot: true },
    { ...recent, author: 106, created: "2026-05-01T23:59:59Z" },
  ];
  const result = await scan(["Private/First", "private/first", "private/second"], { now, seed: 42, run: async args => {
    calls.push(args);
    return page(calls.length === 1 ? rows : rows.slice(0, 2));
  } });
  assert.equal(calls.length, 2);
  assert.match(calls[0][1], /issues\?.*since=2026-05-02T00:00:00.000Z/);
  assert.deepEqual(result, { world: { seed: 42, repos: 2, size: 6, affinity: 25, experience: 50,
    profile: { issues: 2, pulls: 2, reviewers: 2 } } });
  const town = randomWorld(result.world);
  assert.deepEqual(randomWorld(JSON.parse(JSON.stringify(town.config))), town);
  assert.equal(town.neighbors.length, 1);
  assert.equal(town.data.issues.length, 2);
  assert.equal(town.data.pulls.length, 2);
  const world = RepoTown.createWorld(town.data, town.game);
  enableStarters(world, result.world.profile);
  const books = world.playbooks.save().books;
  assert.equal(books.find(b => b.manifest.id === "town.review").developers.length, 2);
  assert.equal(books.find(b => b.manifest.id === "town.delegate").developers.length, 1);
  assert.throws(() => randomWorld({ ...result.world, profile: { ...result.world.profile, pulls: 2000 } }), /pulls/);
  assert.throws(() => randomWorld({ ...result.world, workload: 1 }), /either/);
});

test("invalid windows never call gh; pagination stops before spending the rate limit reserve", async () => {
  let calls = 0;
  const run = async () => {
    calls++;
    return page(Array(100).fill(recent), 50, true);
  };
  for (const days of [0, 31, 1.5]) await assert.rejects(scan(["a/b"], { now, days, run }), /days/);
  await assert.rejects(scan(["a/b", "not-a-repo"], { now, run }), /OWNER\/REPO/);
  assert.equal(calls, 0);
  await assert.rejects(scan(["a/b"], { now, run }), /quota/);
  assert.equal(calls, 1);
});

test("newest-first pagination ignores old items recently updated and stops at the cutoff", async () => {
  const paths = [];
  const { world } = await scan(["a/b"], { now, days: 2, run: async args => {
    paths.push(args[1]);
    const row = paths.length === 1 ? { ...recent, open: false } : { ...recent, created: "2026-05-29T00:00:00Z" };
    return page([recent, ...Array(99).fill(row)], 200, true);
  } });
  assert.equal(paths.length, 2);
  assert.match(paths[1], /since=2026-05-30T00:00:00.000Z.*page=2$/);
  assert.equal(world.profile.issues, 2);
});
