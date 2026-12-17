import assert from "node:assert/strict";
import { test } from "node:test";
import { scan } from "../scripts/scan-town.mjs";
import { draw } from "../src/engine/playbooks/manifest.js";
import { readRecipe, recipe, samplePull } from "../src/engine/random-recipe.js";
import { enableStarters, randomWorld } from "../public/random-world.js";
import RepoTown from "../public/engine/city.js";
import { at, comment, detail, item, now, page, runner, scanned, timedRun, user } from "./fixtures/scan.mjs";

test("only human creations and open stock shape the profile; person-repo exposures include closed work", async () => {
  const calls = [];
  const rows = [
    item(1, { pull: false, created_at: at(86400), title: "private title" }),
    item(2, { pull: false, state: "closed" }), item(3), item(4, { user: user(3), state: "closed" }),
    item(5, { created_at: at(-86400) }), item(6, { user: { ...user(6), login: "CoPiLoT-swe-agent" } }),
    item(7, { user: { ...user(7), login: "private[BOT]" } }), item(8, { user: { type: "Bot" } }),
    item(9, { user: { type: "User" } }), item(10, { user: null, pull: false }),
    item(11, { created_at: at(-86400.001) }), item(12, { created_at: at(86400.001) }),
  ];
  const run = runner(rows, ({ source, repo }) => {
    if (source === "issues" && repo !== "first") return page(repo === "second" ? [item(1, { pull: false })] : []);
  }, calls);
  const world = await scanned(run, ["Private/Second", "private/first", "Private/FIRST", "private/third"]);
  const { scan: { observed: o, asOf }, ...base } = world;
  assert.equal(asOf, new Date(now).toISOString());
  assert.deepEqual(calls.filter(args => args[1].includes("/issues?")).map(args => args[1].split("/")[2]),
    ["first", "second", "third"]);
  assert.ok(calls.every(args => args.includes("--jq") && (args[1] === "rate_limit" || args.includes("--include"))));
  assert.equal(calls.length, 1 + 3 + 3 * 4);
  assert.deepEqual(o.activity.human, { issues: 3, pulls: 3, openIssues: 2, openPulls: 2 });
  assert.deepEqual(o.activity.unknown, { issues: 1, pulls: 1, openIssues: 1, openPulls: 1 });
  assert.equal(o.activity.copilot.pulls, 1);
  assert.equal(o.activity.bot.pulls, 2);
  assert.deepEqual([o.people, o.coders, o.regulars, o.issueRate, o.pullRate], [5, 2, 1, 0.5, 0.5]);
  assert.deepEqual(base, { seed: 42, repos: 3, size: 6, affinity: 25, experience: 50,
    profile: { issues: 1, pulls: 1, reviewers: 2 } });
  const text = JSON.stringify({ world }, null, 2);
  assert.doesNotMatch(text, /private|created_at|login|url|author|2026-05|https?:|eventId/i);
  assert.ok(Buffer.byteLength(text) <= 32768);
  const town = randomWorld(readRecipe(text));
  assert.equal(town.neighbors.length, 2);
  const initial = RepoTown.createWorld(town.data, town.game);
  enableStarters(initial, world.profile);
  const books = initial.playbooks.save().books;
  assert.equal(books.find(b => b.manifest.id === "town.review").developers.length, 2);
  assert.equal(books.find(b => b.manifest.id === "town.delegate").developers.length, 1);
});

test("bot-only, unidentified and empty samples cannot add human work or trigger detail calls", async t => {
  const warnings = t.mock.method(console, "warn", () => {});
  for (const rows of [[item(1, { user: { type: "Bot", login: "copilot[bot]" } })],
    [item(2, { user: { id: 20, type: "Organization" } })], []]) {
    const calls = [];
    const world = await scanned(runner(rows, undefined, calls));
    assert.equal(calls.length, 2);
    assert.equal(world.affinity, rows[0]?.number === 1 ? 100 : 0);
    assert.deepEqual(world.profile, { issues: 0, pulls: 0, reviewers: 2 });
    const o = world.scan.observed;
    assert.deepEqual([o.people, o.sampled, o.issueRate, o.pullRate], [0, 0, 0, 0]);
    assert.deepEqual(o.bands.all.merge, { n: 0, p50: null, p75: null, p90: null });
  }
  const diagnostics = warnings.mock.calls.map(call => call.arguments[0]).join(" ");
  assert.match(diagnostics, /empty human sample/i);
  assert.match(diagnostics, /clamped/i);
  assert.doesNotMatch(diagnostics, /private/);
});

test("first response uses source and numeric event ties, not page order, self, pending or unidentified events", async () => {
  const bot = { ...user(908), login: "copilot" };
  const run = runner([item(1, { created_at: at(0.85) })], ({ source, index }) => {
    if (source === "detail") return page({ ...detail, merged_at: at(12.35), closed_at: at(12.35) });
    if (source === "issueComment") return index === 1 ? page([comment(4, 3.1), comment(2, 3.1, bot),
      comment(7, 1, user(1)), comment(8, 1, null), comment(9, 0)], true) : page([comment(4, 1.2)]);
    if (source === "review") return page([
      { id: 2, user: user(909), state: "COMMENTED", submitted_at: at(3.1) },
      { id: 8, user: user(911), state: "PENDING", submitted_at: null },
    ]);
    if (source === "reviewComment") return page([comment(6, 3.1)]);
  });
  const { scan: { observed: { bands: { all } } } } = await scanned(run);
  assert.equal(all.humanFirst.n, 0);
  for (const metric of [all.botFirst, all.firstHuman, all.firstReview]) {
    assert.deepEqual(metric, { n: 1, p50: 2, p75: 2, p90: 2 });
  }
  assert.equal(all.merge.p50, 11);
});

test("response and merge censoring are independent of listing state, missing size, and incomplete histories", async () => {
  const rows = [item(1), item(2, { state: "closed" }), item(3), item(4), item(5), item(6)];
  const bot = { ...user(900), type: "Bot" };
  const run = runner(rows, ({ source, number }) => {
    if (source === "detail") return page([null, { ...detail, additions: null },
      { ...detail, merged_at: at(86400.001), closed_at: at(86400.001) },
      { ...detail, deletions: 20, closed_at: at(10) }, { ...detail, additions: 481, merged_at: at(86400) },
      { ...detail, additions: 480, merged_at: at(20) }, detail][number]);
    if (source === "issueComment") return page([[], [], [comment(1, 86400.001)], [comment(1, 10.001)],
      [comment(1, 86400)], [comment(1, 3)], [comment(1, 0, bot)]][number]);
    if (source === "review" && number === 6) return page([{ id: 1, user: user(903), state: "APPROVED", submitted_at: at(8) }]);
    if (source === "reviewComment" && number === 5) return page(Array(100).fill(comment(1, 1)), true);
  });
  const { scan: { observed: o } } = await scanned(run);
  const { all, small, medium, large } = o.bands;
  assert.deepEqual([o.unknownSize, all.lines.n, small.n, medium.n, large.n], [1, 5, 2, 2, 1]);
  assert.deepEqual([all.open, all.closedUnmerged, all.merge.n], [3, 1, 2]);
  assert.deepEqual([all.noResponseOpen, all.noResponseEnded, all.incomplete], [2, 1, 1]);
  assert.equal(medium.merge.p50, 20);
  assert.equal(medium.humanFirst.n, 0);
  assert.equal(large.humanFirst.p50, 86400);
  assert.deepEqual([small.botFirst.p50, small.firstHuman.p50, small.firstReview.p50], [0, 8, 8]);
  assert.equal(o.activity.human.openPulls, 5);
});

test("newest-first cap invalidates pooled rates; a page crossing the cutoff does not", async t => {
  const warnings = t.mock.method(console, "warn", () => {});
  for (const truncated of [false, true]) {
    const calls = [];
    const run = runner([], ({ source, index, repo }) => {
      if (source !== "issues" || repo !== "first") return;
      const rows = Array.from({ length: 100 }, (_, i) => item(i + 1, { pull: false }));
      if (!truncated && index === 2) rows[99].created_at = at(-86401);
      return page(rows, true);
    }, calls);
    const { scan: { observed: o } } = await scanned(run, ["private/first", "private/second"]);
    assert.equal(calls.length, truncated ? 7 : 4);
    assert.match(calls[1][1], /issues\?.*since=.*per_page=100&page=1$/);
    assert.deepEqual([o.truncatedRepos, o.activity.human.issues, o.issueRate, o.pullRate],
      truncated ? [1, 100, null, null] : [0, 100, 25, 0]);
  }
  assert.equal(warnings.mock.calls.filter(call => /truncated/i.test(call.arguments[0])).length, 1);
});

test("rank selects exactly 20 distinct human pulls, independent of listing order", async () => {
  const rows = Array.from({ length: 32 }, (_, i) => item(i + 1));
  const rank = n => draw(2 ** 32, 42, "scan-v2", "private/first", n);
  const expected = rows.map(row => row.number).sort((a, b) => rank(a) - rank(b) || a - b).slice(0, 20);
  for (const order of [rows, rows.toReversed()]) {
    const chosen = [];
    await scanned(runner(order, ({ number, source }) => {
      if (source === "detail") chosen.push(number);
    }));
    assert.deepEqual(chosen, expected);
  }
});

test("invalid inputs, reserve before and during requests, malformed data and API errors fail closed", async () => {
  const calls = [];
  const run = runner([], undefined, calls);
  for (const days of [0, 31, 1.5]) await assert.rejects(scan(["a/b"], { now, days, run }), /days/);
  await assert.rejects(scan(["a/b"], { now, seed: 2 ** 32, run }), /seed/);
  await assert.rejects(scan(["a/b", "not-a-repo"], { now, run }), /OWNER\/REPO/);
  assert.equal(calls.length, 0);
  for (const response of ["50", "null", "{}", "invalid"]) {
    let count = 0;
    await assert.rejects(scanned(async () => { count++; return response; }), /quota|JSON/);
    assert.equal(count, 1);
  }
  await assert.rejects(scanned(runner([item(1)], ({ source }) => source === "detail" ? page(detail, false, 50) : undefined, calls)), /quota/);
  assert.equal(calls.length, 3);
  await assert.rejects(scanned(runner([], () => "HTTP/2 200 OK\n\n[]")), /rate limit/);
  await assert.rejects(scanned(runner([item(1, { created_at: "bad date" })])), /Malformed/);
  await assert.rejects(scanned(runner([item(1)], ({ source }) => source === "detail" ? page({ ...detail, additions: -1 }) : undefined)), /Malformed/);
  await assert.rejects(scanned(async () => { throw Error("private/repo"); }), error => !String(error).includes("private"));
});

test("scan v2 rejects malformed or inconsistent aggregates and normalizes field order for URL and storage", async () => {
  const world = await scanned(timedRun());
  assert.deepEqual(world.scan.observed.bands.all.humanFirst, { n: 10, p50: 5, p75: 8, p90: 9 });
  for (const corrupt of [
    w => { w.scan.version = 1; }, w => { w.scan.asOf = "2026-06-01"; }, w => { w.scan.gameplay.tailCap = 3; },
    w => { w.scan.gameplay.timing = "slow"; }, w => { w.scan.observed.activity.bot.author = "private"; },
    w => { w.scan.observed.pullRate = 3; }, w => { w.scan.observed.regulars++; }, w => { w.scan.observed.sampled++; },
    w => { w.scan.observed.activity.human.openIssues++; }, w => { w.scan.observed.bands.large.n++; },
    w => { w.scan.observed.bands.all.humanFirst.p75 = 3; }, w => { w.scan.observed.bands.small.lines.p90 = 100; },
    w => { w.scan.observed.bands.all.firstReview.p50 = 0; }, w => { w.scan.observed.bands.small.noResponseEnded++; },
    w => { w.scan.observed.bands.small.firstHuman.p90 = 172801; }, w => { w.scan.observed.bands.all.incomplete = -1; },
    w => { w.workload = 1; }, w => { delete w.profile; }, w => { w.profile.pulls = 17; },
  ]) {
    const bad = structuredClone(world);
    corrupt(bad);
    assert.throws(() => recipe(bad), String(corrupt));
  }
  const reverse = o => o && typeof o === "object" ? Object.fromEntries(Object.entries(o).reverse().map(([k, v]) => [k, reverse(v)])) : o;
  const text = JSON.stringify({ world: reverse(world) });
  const url = new URLSearchParams({ config: text });
  const config = readRecipe(new URLSearchParams(url.toString()).get("config"));
  assert.equal(JSON.stringify(randomWorld(config).config), JSON.stringify(world));
  assert.deepEqual(randomWorld(config), randomWorld(world));
  assert.doesNotThrow(() => readRecipe(text.padEnd(32768)));
  assert.throws(() => readRecipe(text.padEnd(32769)), /32 KiB/);
  assert.throws(() => readRecipe("é".repeat(17000)), /32 KiB/);
});

test("reference and offers share size and timing tickets across repository navigation; no merge is drawn", async () => {
  const world = await scanned(timedRun(), ["private/a", "private/b"]);
  const reference = randomWorld(world);
  assert.deepEqual(reference.neighbors[0].data, randomWorld(world, 2).data);
  world.scan.gameplay.timing = "offers";
  const offers = randomWorld(world);
  const initial = RepoTown.createWorld(offers.data, offers.game);
  for (const [i, pull] of offers.data.pulls.entries()) {
    const baseline = reference.data.pulls[i];
    const sample = samplePull(world, 1, pull.id);
    assert.ok(sample.size >= 0 && sample.size <= 99);
    assert.equal(sample.timingBand, "small");
    assert.equal(sample.n, 20);
    assert.equal(baseline.size, sample.size);
    assert.deepEqual(pull.work.responsePlan, { first: "human", seconds: sample.seconds });
    assert.deepEqual(initial.model.byId.get(pull.id).work.responsePlan, pull.work.responsePlan);
    assert.deepEqual(pull, { ...baseline, work: { ...baseline.work, responsePlan: pull.work.responsePlan } });
    assert.equal(pull.review, "pending");
    assert.equal(pull.state, undefined);
  }
});

test("sparse series fall back independently, missing size never draws an empty band, sparse offers stay human", async () => {
  const rows = Array.from({ length: 11 }, (_, i) => item(i + 1));
  const respond = ({ source, number }) => {
    if (source === "detail" && number > 1) return page({ ...detail, additions: null });
    if (source === "reviewComment") return page([comment(1, 100, { ...user(701), type: "Bot" })]);
  };
  const world = await scanned(runner(rows, respond));
  world.scan.gameplay.timing = "offers";
  const sample = samplePull(world, 1, "pull-1");
  assert.deepEqual([sample.band, sample.pairBand, sample.first, sample.timingBand, sample.n], ["small", "all", "bot", "all", 11]);
  assert.equal(randomWorld(world).data.pulls[0].work.responsePlan.first, "bot");
  const sparse = await scanned(runner(rows.slice(1), ({ source, number }) => source === "reviewComment" && number === 2 ?
    page([comment(1, 5)]) : respond({ source, number })));
  sparse.scan.gameplay.timing = "offers";
  for (const pull of randomWorld(sparse).data.pulls) {
    assert.equal(pull.size, undefined);
    assert.equal(pull.work.responsePlan, undefined);
    assert.equal(samplePull(sparse, 1, pull.id).seconds, null);
  }
});

test("a dense responder mix can select a sparse component; only its timing falls back, with a synthetic upper tail", async () => {
  const rows = Array.from({ length: 20 }, (_, i) => item(i + 1));
  const run = runner(rows, ({ source, number }) => {
    if (source === "detail" && number > 10) return page({ ...detail, additions: 99 });
    if (source === "issueComment") return page([comment(1, 100, number % 2 ? { ...user(902), type: "Bot" } : user(901))]);
  });
  const world = await scanned(run, ["private/first"], 10);
  const values = [1, 2, 4].map(cap => {
    world.scan.gameplay.tailCap = cap;
    const sample = samplePull(world, 1, "pull-1");
    assert.deepEqual([sample.size, sample.pairBand, sample.first, sample.timingBand, sample.n], [99, "small", "bot", "all", 10]);
    return sample.seconds;
  });
  assert.deepEqual(values, [100, 193, 380]);
});
