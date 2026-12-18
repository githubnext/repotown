import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { inflateRawSync } from "node:zlib";
import { mine, serve, warp } from "../scripts/replay.mjs";
import { replayHistory } from "../scripts/policy/repository-history.mjs";
import { itemReader, mineRepository } from "../scripts/replay-github.mjs";
import { joinCity } from "../src/engine/net/join.js";
import { channel } from "../src/engine/net/rpc.js";
import { definePlaybook, REPLAY_BOOKS } from "../src/engine/playbooks/manifest.js";

const date = n => new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString();
const since = Date.parse(date(0)), until = Date.parse(date(20));
const user = { id: 125, login: "not-for-export" };
const body = "<!-- template -->First sentence. " + "Unabridged private content!".repeat(200);
const item = { number: 1, title: "A".repeat(1000), body, user, created_at: date(-10), updated_at: date(24), closed_at: date(24) };
const pull = { ...item, number: 2, title: "Change", body: `Fixes #1\n${body}`, pull_request: {}, created_at: date(1), closed_at: date(16) };

function destination(t) {
  const dir = mkdtempSync(join(tmpdir(), "repotown-replay-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, "town.sqlite");
}

function detail(preview, id, headers = {}) {
  const key = new URLSearchParams(new URL(preview.play).hash.slice(1)).get("replay");
  return fetch(`${preview.url}.repotown/replay?id=${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${key}`, ...headers } });
}

async function fixture(args) {
  if (args[0] === "agent-task") return JSON.stringify([{ id: "test", repository: "octo/example", createdAt: date(2), completedAt: date(6),
    state: "completed", pullRequestNumber: 2 }]);
  assert.equal(args[0], "api");
  const url = new URL(args[1], "https://example.org");
  const [, , owner, repo, ...parts] = url.pathname.split("/");
  assert.equal(owner, "octo");
  const path = parts.join("/");
  if (!path) return JSON.stringify({ default_branch: "main" });
  if (repo === "other") {
    if (path === "actions/runs") return '{"workflow_runs":[]}';
    if (path === "actions/workflows") return '{"workflows":[]}';
    return JSON.stringify(path === "commits" ? [{ author: user, sha: "abcdef", commit: { committer: { date: date(6) } } }] : []);
  }
  const data = {
    milestones: [{ number: 3, title: "Launch", description: body, created_at: date(-12) }],
    issues: [item, pull],
    "issues/1/timeline": [
      { event: "closed", created_at: date(-3) }, { event: "reopened", created_at: date(0), actor: user },
      { event: "commented", created_at: date(5), user, body }, { event: "closed", created_at: date(24) },
    ],
    "pulls/2": { ...pull, merged_at: date(16), merged_by: user, head: { ref: "feature" }, base: { ref: "main" }, additions: 8, deletions: 1 },
    "issues/2/timeline": [
      { event: "ready_for_review", created_at: date(3), actor: user },
      { event: "reviewed", submitted_at: date(8), user, state: "approved", body },
      { event: "added_to_merge_queue", created_at: date(9) }, { event: "removed_from_merge_queue", created_at: date(16) },
      { event: "closed", created_at: date(16) }, { event: "merged", created_at: date(16) },
    ],
    branches: [{ name: "memory/team" }],
    commits: [{ sha: "abcdef", author: user, commit: { committer: { date: date(4) }, message: body } }],
    "actions/workflows": { workflows: [{ id: 11, name: "Bot", created_at: date(4), path: "bot.lock.yml" }] },
    "actions/runs": { workflow_runs: [
      { id: 102, workflow_id: 11, name: "Bot", created_at: date(10), run_started_at: date(11), status: "in_progress" },
      { id: 101, workflow_id: 10, name: "CI", created_at: date(6), run_attempt: 2, run_started_at: date(12), status: "completed",
        conclusion: "failure", updated_at: date(15), pull_requests: [{ number: 2 }] },
    ] },
    "actions/runs/101/attempts/1": { run_started_at: date(7), updated_at: date(10), status: "completed", conclusion: "success" },
    releases: [{ id: 1, tag_name: "v1", published_at: date(20), body }],
    deployments: [{ id: 4, created_at: date(11), updated_at: date(12), environment: "production" }],
    "deployments/4/statuses": [{ state: "success", created_at: date(12) }],
    "dependabot/alerts": [{ number: 9, created_at: date(11), fixed_at: date(18) }],
    "code-scanning/alerts": [{ number: 10, created_at: date(11), dismissed_at: date(14) }],
    "security-advisories": [{ ghsa_id: "example", created_at: date(12), published_at: date(15) }],
    stargazers: [{ starred_at: date(19), user }],
  };
  return JSON.stringify(data[path] ?? []);
}

test("optional replay observations exclude carry-in, self reviews and identifying data", async () => {
  const { observations } = await mineRepository("octo/example", since, since + 86400000,
    { run: fixture, warn: assert.fail, tasks: [], empirical: true });
  assert.deepEqual(observations.daily, [{ issues: 0, pulls: 1, merges: 1, backlog: 0 }]);
  assert.deepEqual(observations.latency, []);
  assert.equal(observations.ci.failureRate, 1);
  assert.equal(observations.ci.runs[1].retries, 1);
  assert.doesNotMatch(JSON.stringify(observations), /not-for-export|private|octo/);
});

test("repository fitting reads only the selected replay town's dated PR activity", async t => {
  const file = destination(t);
  await mine(file, ["octo/example", "octo/other"], since, until, { run: fixture });
  const history = await replayHistory(file, { town: 0, development: date(5), split: date(10) });
  assert.deepEqual(history.events.map(e => [e.verb, e.at]), [
    ["pull", date(1)], ["open", date(3)], ["review", date(8)], ["merge", date(16)],
  ]);
  assert.equal(history.events[2].actorKind, "unknown");
  assert.doesNotMatch(JSON.stringify(history), /First sentence|not-for-export|Fixes/);
  assert.deepEqual((await replayHistory(file, { town: 1 })).events, []);
});

test("a compact log restores the boundary and replays two repositories through the same ordered cursor", async t => {
  const file = destination(t);
  const count = await mine(file, ["Octo/Example", "octo/other", "octo/example"], since, until, { run: fixture });
  const db = new DatabaseSync(file, { readOnly: true });
  const recorded = readFileSync(file);
  const raw = recorded.toString() + db.prepare("SELECT baseline FROM towns").all().map(({ baseline }) => {
    assert.ok(baseline instanceof Uint8Array);
    return inflateRawSync(baseline).toString();
  }).join("");
  db.close();
  for (const fragment of [user.login, "Unabridged private", "A".repeat(161), "<!-- template", "pull_request", "committer"]) assert.ok(!raw.includes(fragment));
  const reads = [];
  const session = await serve(file, { async run(args) {
    reads.push(args[1]);
    if (args[1].endsWith("/releases/1")) return JSON.stringify({ id: 1, name: "Release", body });
    if (args[1].endsWith("/milestones/3")) return JSON.stringify({ number: 3, title: "Milestone", description: body });
    if (args[1].endsWith("/pulls/2")) return JSON.stringify({ number: 2, title: "PR", body });
    return JSON.stringify({ number: 1, title: "Edited title", body, user });
  } });
  t.after(session.close);
  assert.equal(session.towns.size, 2);
  const [{ city, preview }, other] = session.towns.values();
  assert.equal(city.model.byId.get("issue-1").state, "closed");
  assert.equal(city.model.byId.get("issue-1").label, "A".repeat(160));
  assert.equal(city.model.byId.get("issue-1").body, "First sentence.");
  assert.equal(city.model.byId.get("feature-3").body, "First sentence.");
  const join = () => joinCity({ url: preview.url, token: preview.multiplayer.token });
  const early = await join();
  t.after(() => early.close());
  assert.equal(city.world.replay, true);
  assert.equal(city.world.live, false);
  assert.throws(() => city.world.fileIssue({ title: "Unrecorded" }), /replay is read-only/);
  assert.equal(early.client.replay, true);
  const ops = [{ op: "put", key: "issues/extra", value: {} }];
  const rejected = early.client.transact(ops);
  assert.equal(early.client.pending, 0);
  assert.equal(early.client.resolve("extra"), null);
  await assert.rejects(rejected, { status: "PERMISSION_DENIED" });
  assert.throws(() => early.client.update({}), /replay is read-only/);
  assert.throws(() => early.client.emit("wave"), /replay is read-only/);
  const { port1, port2 } = new MessageChannel(), rpc = channel(port1);
  const connection = city.serve(port2);
  try {
    await assert.rejects(rpc.call("/cracktro.city.v1.City/Transact", { clientId: "observer", seq: 1, ops }), { status: "PERMISSION_DENIED" });
  } finally { connection.close(); rpc.close(); port1.close(); port2.close(); }
  const seen = [], choices = [], checks = new Set();
  for (const town of session.towns.values()) {
    town.city.world.on("replay:activity", e => seen.push(e.at));
    town.city.world.on("replay:choice", e => choices.push(e.playbook));
  }
  let delay;
  do {
    delay = session.step();
    for (const town of session.towns.values()) town.city.step().step().flush();
    checks.add(city.model.byId.get("pull-2")?.checks);
    if (seen.at(-1) === since + 1000) assert.equal(city.model.byId.get("pull-2").state, "draft");
  } while (delay != null);
  assert.equal(seen.length, count);
  assert.deepEqual(seen, seen.slice().sort((a, b) => a - b));
  assert.equal(seen[0], since);
  assert.equal(seen.at(-1), until);
  assert.deepEqual(city.world.errors, []);
  assert.ok(choices.includes("town.review"));
  assert.ok(choices.includes("town.code"));
  assert.ok(checks.has("success"));
  assert.equal(other.city.model.people[0].id, city.model.people[0].id);
  assert.equal(city.model.byId.get("issue-1").state, "open");
  assert.equal(city.model.byId.get("pull-2").state, "merged");
  assert.equal(city.model.byId.get("pull-2").review, "approved");
  assert.equal(city.model.byId.get("pull-2").checks, "failure");
  assert.equal(city.model.byId.get("pull-2").closes, "issue-1");
  assert.equal(city.model.byId.get("merge").count, 0);
  assert.equal(city.model.byId.get("agent-11").state, "running");
  assert.equal(city.data().agents.find(a => a.lab).status, "success");
  assert.equal(city.model.byId.get("scan-10").state, "dismissed");
  assert.equal(city.model.byId.has("dep-9"), false);
  assert.equal(city.data().advisories[0].state, "published");
  assert.equal(city.data().deployments[0].status, "success");
  assert.equal(city.data().memories.length, 1);
  assert.equal(city.data().releases.length, 1);
  assert.equal(city.data().releases[0].notes, "First sentence.");
  assert.equal(city.model.byId.get("pull-2").body, "Fixes #1");
  assert.equal(city.data().flows.length, 1);
  assert.equal(city.data().stars, 1);
  assert.equal(city.data().features.length, 1);
  const late = await join();
  t.after(() => late.close());
  assert.equal(late.client.replay, true);
  for (let i = 0; i < 100 && early.client.revision !== city.revision; i++) await new Promise(r => setTimeout(r, 10));
  const revision = city.revision;
  assert.ok(!early.invite.includes("replay="));
  assert.ok(!("resolveReplayItem" in early.client));
  const path = ".repotown/replay?id=issue-1";
  assert.equal((await fetch(`${preview.url}${path}`)).status, 401);
  for (const token of [preview.multiplayer.token, new URLSearchParams(new URL(other.preview.play).hash.slice(1)).get("replay")]) {
    assert.equal((await detail(preview, "issue-1", { Authorization: `Bearer ${token}` })).status, 401);
  }
  assert.equal((await detail(preview, "issue-1", { "X-Forwarded-Host": "example.org" })).status, 403);
  assert.equal((await fetch(new URL(path, early.invite))).status, 404);
  assert.equal((await detail(preview, "repos/octo/other/issues/1")).status, 404);
  assert.equal((await detail(preview, "issue-404")).status, 404);
  assert.equal((await detail(preview, "branch")).status, 404);
  assert.deepEqual(reads, []);
  assert.deepEqual(await (await detail(preview, "issue-1")).json(), { title: "Edited title", body });
  assert.deepEqual(await (await detail(preview, "pull-2")).json(), { title: "PR", body });
  assert.deepEqual(await (await detail(preview, "feature-3")).json(), { title: "Milestone", body });
  assert.deepEqual(await (await detail(preview, "release-1")).json(), { title: "Release", body });
  assert.deepEqual(reads, ["issues/1", "pulls/2", "milestones/3", "releases/1"].map(path => `repos/octo/example/${path}`));
  assert.equal(city.revision, revision);
  assert.equal(late.client.model.byId.get("issue-1").body, "First sentence.");
  assert.deepEqual(readFileSync(file), recorded);
  for (const { client } of [early, late]) assert.deepEqual(client.data(), city.data());
  const again = await serve(file, { from: until });
  t.after(again.close);
  assert.equal(again.step(), null);
  assert.deepEqual(again.towns.get(0).city.data(), city.data());
});

test("NPCs perform work before the log corrects provisional results and enforces blocked operations", async t => {
  const file = destination(t);
  await mine(file, ["octo/example"], since, until, { async run(args) {
    if (args[1].includes("/issues/2/timeline?")) return JSON.stringify([
      { event: "reviewed", submitted_at: date(8), user, state: "changes_requested" },
    ]);
    if (args[1].includes("/issues?")) return JSON.stringify([{ ...item, created_at: date(0), closed_at: null }, pull]);
    if (args[1].includes("/issues/1/timeline?")) return "[]";
    return fixture(args);
  } });
  const session = await serve(file);
  t.after(session.close);
  const [{ city }] = session.towns.values();
  const attempts = [], built = [];
  city.world.on("replay:attempt", e => attempts.push([e.action, e.applied, e.playbook]));
  city.world.on("pull:built", e => built.push(e.id));
  session.begin();
  assert.match(city.model.byId.get("issue-1").timeline[0].text, /opened this issue/);
  session.step();
  assert.match(city.model.byId.get("issue-1").timeline[0].text, /Issue #1 opened/);
  session.begin();
  assert.deepEqual(city.world.errors, []);
  assert.equal(city.model.byId.get("pull-2").state, "draft");
  assert.match(city.model.byId.get("pull-2").branch, /^work\//);
  session.step();
  assert.equal(city.model.byId.get("pull-2").state, "open");
  assert.match(city.model.byId.get("pull-2").branch, /^head [a-f0-9]{12}$/);
  while (session.step() != null) city.step();
  city.step().step();
  assert.deepEqual(city.world.errors, []);
  assert.deepEqual(built, ["pull-2"]);
  assert.deepEqual(attempts, [
    ["createIssue", true, "town.createIssue"], ["code", true, "town.code"],
    ["review", true, "town.review"], ["merge", false, "town.merge"],
  ]);
  assert.equal(city.model.byId.get("pull-2").state, "merged");
  assert.equal(city.model.byId.get("pull-2").review, "changes");
  assert.equal(city.model.byId.get("issue-1").state, "open");
  const folded = await serve(file, { from: until });
  t.after(folded.close);
  folded.step();
  assert.deepEqual(city.data(), folded.towns.get(0).city.data());
  const timed = await serve(file, { rate: 20 });
  t.after(timed.close);
  const live = timed.towns.get(0).city, states = [];
  const watcher = live.watch({ clientId: "observer" }, delta => {
    const pull = delta.rows?.find(row => row.key === "pulls/pull-2");
    if (pull) states.push(pull.value.state);
    if (!delta.full) watcher.ack();
  });
  t.after(() => watcher.close());
  await timed.play();
  live.flush();
  assert.ok(states.indexOf("draft") >= 0 && states.indexOf("draft") < states.indexOf("open"));
  assert.equal(states.at(-1), "merged");
  assert.deepEqual(live.data(), city.data());
});

test("the recorded closer and reopener pick issue transition playbooks before reconciliation", async t => {
  const file = destination(t), closer = { id: 126 };
  await mine(file, ["octo/other"], since, until, { async run(args) {
    if (args[1].includes("/issues?")) return JSON.stringify([{ ...item, closed_at: date(3), state_reason: "not_planned", closed_by: closer }]);
    if (args[1].includes("/issues/1/timeline?")) return JSON.stringify([
      { event: "closed", created_at: date(1), actor: closer, user },
      { event: "reopened", created_at: date(2), actor: user },
    ]);
    return fixture(args);
  } });
  const session = await serve(file);
  t.after(session.close);
  const [{ city }] = session.towns.values();
  const author = city.model.people[0], choices = [], edits = [];
  city.world.on("replay:choice", e => choices.push([e.from, e.playbook, e.destination]));
  city.world.on("issue:edited", e => edits.push([e.by, e.state]));
  const issue = () => city.model.byId.get("issue-1");
  assert.equal(issue().state, "open");
  session.begin();
  const other = city.model.people.find(p => p.id !== author.id);
  assert.equal(issue().state, "closed");
  assert.equal(issue().closeReason, undefined);
  session.step();
  session.begin();
  assert.equal(issue().state, "open");
  session.step();
  session.begin();
  assert.equal(issue().state, "closed");
  assert.equal(issue().closeReason, "not planned");
  session.step();
  city.step();
  assert.deepEqual(choices, [
    [other.id, "town.closeIssue", "issue-1"], [author.id, "town.reopenIssue", "issue-1"], [other.id, "town.closeIssue", "issue-1"],
  ]);
  assert.deepEqual(edits, [[other.label, "closed"], [author.label, "open"], [other.label, "closed"]]);
  assert.deepEqual(city.world.errors, []);
  assert.throws(() => definePlaybook(REPLAY_BOOKS.find(book => book.id === "town.closeIssue")), /action.id/);
});

test("overlapping dialog reads share in-flight requests but do not cache full content", async () => {
  const calls = [];
  let release = () => {};
  const loading = new Promise(resolve => { release = () => resolve(undefined); });
  const read = itemReader(async ([, path]) => {
    calls.push(path);
    if (calls.length === 1) await loading;
    return JSON.stringify({ number: 1, title: path, body });
  });
  const issue = { kind: "issue", id: "issue-1" };
  const first = read("octo/example", issue), again = read("octo/example", issue), next = read("octo/other", issue);
  await Promise.resolve();
  assert.deepEqual(calls, ["repos/octo/example/issues/1"]);
  release();
  assert.deepEqual(await first, await again);
  assert.equal((await next).title, "repos/octo/other/issues/1");
  await read("octo/example", issue);
  assert.deepEqual(calls, ["repos/octo/example/issues/1", "repos/octo/other/issues/1", "repos/octo/example/issues/1"]);
});

test("interactive reads respect a shared rate limit without stopping playback or dropping excerpts", async t => {
  const file = destination(t);
  await mine(file, ["octo/example"], since, until, { run: fixture });
  const calls = [];
  t.mock.method(Date, "now", () => since);
  const session = await serve(file, { async run(args) {
    calls.push(args[1]);
    throw Object.assign(Error("HTTP 403"), { quota: { status: 403, remaining: 0, reset: since + 5000 } });
  } });
  t.after(session.close);
  const [{ city, preview }] = session.towns.values();
  assert.equal((await detail(preview, "feature-3")).status, 429);
  session.step();
  assert.match((await (await detail(preview, "issue-1")).json()).error, /Try again in 6s/);
  assert.deepEqual(calls, ["repos/octo/example/milestones/3"]);
  assert.equal(city.model.byId.get("issue-1").state, "open");
});

test("page boundaries preserve ties and API failures do not publish a partial replay", async t => {
  const file = destination(t);
  const waits = [];
  const run = async args => {
    const path = args[1];
    if (path.includes("/stargazers?")) return JSON.stringify(Array.from({ length: path.includes("page=2") ? 1 : 100 }, () => ({ starred_at: date(0) })));
    return fixture(args);
  };
  await assert.rejects(mine(file, ["octo/other", "octo/bad"], since, until, { wait: ms => waits.push(ms), warn() {}, run(args) {
    if (args[1].includes("/bad/milestones")) throw Error("HTTP 403 secondary rate limit");
    return run(args);
  } }), /rate limit persisted/);
  assert.deepEqual(waits, [60000, 120000, 240000]);
  assert.equal(existsSync(file), false);
  assert.equal(await mine(file, ["octo/other"], since, until, { run }), 102);
  await assert.rejects(mine(file, ["octo/other"], since, until, { run }), /EEXIST/);
  const session = await serve(file, { from: since + 1 });
  t.after(session.close);
  assert.equal(session.towns.get(0).city.data().stars, 101);
});

test("quota waits span repositories and a throttled second page retries without duplicating the first", async t => {
  const file = destination(t), waits = [], warnings = [];
  t.mock.method(Date, "now", () => since);
  let pages = 0, tasks = 0, forbidden = 0;
  const count = await mine(file, ["octo/other", "octo/second"], since, until, {
    wait: ms => waits.push(ms), warn: message => warnings.push(message),
    async run(args) {
      if (args[0] === "agent-task") {
        if (++tasks === 1) throw Error("HTTP 429");
        return "[]";
      }
      assert.ok(args.includes("--include"));
      const path = args[1];
      if (path.includes("/other/stargazers?")) {
        pages++;
        if (pages === 1) return JSON.stringify(Array.from({ length: 100 }, () => ({ starred_at: date(0) })));
        assert.match(path, /&page=2$/);
        if (pages === 2) return "HTTP/2.0 429 Too Many Requests\r\nRetry-After: 3\r\n\r\n{}";
        return `HTTP/2 200 OK\nX-RateLimit-Remaining: 50\nX-RateLimit-Reset: ${since / 1000 + 9}\n\n[{"starred_at":"${date(1)}"}]`;
      }
      if (path === "repos/octo/second") assert.deepEqual(waits, [60000, 3000, 10000]);
      if (path.includes("/second/milestones?")) {
        forbidden++;
        throw Error("HTTP 403 Resource not accessible");
      }
      return fixture(args.map(arg => arg.replace("/second", "/other")));
    },
  });
  assert.equal(count, 103);
  assert.equal(forbidden, 1);
  assert.equal(pages, 3);
  assert.match(warnings.at(-1), /milestones unavailable/);
});

test("the density clock stretches bursts, compresses downtime and settles back at the target rate", () => {
  const delay = warp(2);
  assert.equal(delay(1000), 500);
  assert.equal(delay(0), 250);
  assert.equal(delay(86400000), 1000);
  for (let i = 0; i < 50; i++) delay(100);
  assert.ok(Math.abs(delay(100) - 500) < 1);
  assert.throws(() => warp(0), /rate/);
});

test("the shared clock waits for a watcher and plays an offline log without exceeding the resident limit", async t => {
  const file = destination(t);
  await mine(file, ["octo/other"], since, until, { async run(args) {
    if (args[1].includes("/commits?")) return JSON.stringify(Array.from({ length: 66 }, (_, index) => ({
      author: { id: index + 1 }, sha: `sha${index}`, commit: { committer: { date: date(index < 65 ? 1 : 2) } },
    })));
    return fixture(args);
  } });
  const session = await serve(file, { from: since + 2000, rate: 20 });
  t.after(session.close);
  const [{ city }] = session.towns.values();
  assert.equal(city.model.people.length, 64);
  const before = city.data().people.map(p => p.id), playing = session.play();
  assert.equal(city.revision, 1);
  const watcher = city.watch({ clientId: "observer" }, () => {});
  t.after(() => watcher.close());
  assert.equal(await playing, 1);
  assert.equal(city.model.people.length, 64);
  assert.ok(!city.model.byId.has(before[0]));
});
