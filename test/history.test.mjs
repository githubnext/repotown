import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mock, test } from "node:test";
import { compile, gitEvents, githubEvents, groupEvents, main, mascot, readGit } from "../src/server/history.mjs";
import C from "../public/engine/city.js";

const RS = "\x1e", US = "\x1f";
const commit = (sha, time, name, subject, body = "", stat = "") => `${RS}${sha}${US}${time}${US}${name}${US}${name}@example.com${US}${subject}${US}${body}${US}${stat}`;

test("mascot maps Copilot, bots, maintainers and everyone else without keeping logins", () => {
  const team = new Set(["octocat"]);
  assert.equal(mascot("Copilot", team), "copilot");
  assert.equal(mascot("dependabot[bot]", team), "");
  assert.equal(mascot(["Octo Cat", "123+octocat@users.noreply.github.com"], team), "mona");
  assert.equal(mascot("someone", team), "ducky");
});

test("gitEvents reads merge and squash commits, closing keywords and sizes", () => {
  const log = [
    commit("a".repeat(40), "2026-01-01T10:00:00Z", "Ann", "Merge pull request #3 from ann/x", "Add the parser\n\nFixes #1", "\n 2 files changed, 10 insertions(+), 2 deletions(-)\n"),
    commit("b".repeat(40), "2026-01-02T10:00:00Z", "Bob", "Tidy docs"),
    commit("c".repeat(40), "2026-01-03T10:00:00Z", "Copilot", "Speed up layout (#4)", "closes #2", "\n 1 file changed, 5 insertions(+)\n"),
  ].join("");
  const events = gitEvents(log, { maintainers: new Set(["ann"]) });
  assert.deepEqual(events.map(e => `${e.kind}:${e.action}:${e.number}`), ["pull:merged:3", "issue:closed:1", "pull:merged:4", "issue:closed:2"]);
  assert.deepEqual([events[0].title, events[0].size, events[0].by, events[0].closes], ["Add the parser", 12, "mona", [1]]);
  assert.deepEqual([events[2].title, events[2].size, events[2].by], ["Speed up layout", 5, "copilot"]);
  assert.equal(gitEvents(log, { commits: "all" }).filter(e => e.kind === "commit").length, 1);
  // Without pull request merges, commits stand in for them.
  const plain = gitEvents(commit("d".repeat(40), "2026-01-04T00:00:00Z", "Dee", "Initial commit"));
  assert.deepEqual(plain.map(e => [e.kind, e.title]), [["commit", "Initial commit"]]);
});

const PULLS = [
  { number: 10, title: "First feature", createdAt: "2026-02-01T09:00:00Z", mergedAt: "2026-02-03T09:00:00Z", closedAt: "2026-02-03T09:00:00Z", additions: 40, deletions: 2,
    author: { login: "ducky-dev" }, mergedBy: { login: "maint" }, closingIssuesReferences: [{ number: 7, repository: { name: "city", owner: { login: "octo" } } }, { number: 9, repository: { name: "other", owner: { login: "octo" } } }] },
  { number: 11, title: "Abandoned idea", createdAt: "2026-02-02T09:00:00Z", closedAt: "2026-02-04T09:00:00Z", isDraft: true, additions: 1, deletions: 0, author: { login: "maint" } },
  { number: 12, title: "Still open", createdAt: "2026-02-05T09:00:00Z", isDraft: true, additions: 3, deletions: 3, author: { login: "Copilot" } },
];
const ISSUES = [
  { number: 7, title: "Parser crashes", createdAt: "2026-01-30T09:00:00Z", closedAt: "2026-02-03T09:00:00Z", labels: [{ name: "bug" }] },
  { number: 8, title: "Docs gap", createdAt: "2026-02-04T12:00:00Z" },
];

test("githubEvents turns pull requests and issues into a lifecycle; compile replays it", () => {
  const events = githubEvents({ pulls: PULLS, issues: ISSUES }, { repo: "octo/city" });
  const opened = events.find(e => e.number === 10 && e.action === "opened");
  assert.ok("closes" in opened);
  assert.deepEqual(opened.closes, [7]);
  assert.partialDeepStrictEqual(opened, { by: "ducky" });
  assert.partialDeepStrictEqual(events.find(e => e.number === 11), { by: "mona" });
  const playlist = compile(events, { repo: "octo/city", branch: "trunk", bucket: "event" });
  const list = C.definePlaylist(playlist);
  assert.equal(list.length, events.length);
  assert.ok(!JSON.stringify(playlist).includes("maint") && !JSON.stringify(playlist).includes("ducky-dev"), "no logins in the playlist");
  const end = list.state(list.length);
  assert.equal(end.branch.name, "trunk");
  assert.deepEqual(end.pulls.map(p => [p.id, p.state]), [["pull-10", "merged"], ["pull-11", "closed"], ["pull-12", "draft"]]);
  assert.equal(end.pulls[0].closes, "issue-7");
  assert.deepEqual(C.normalize(end).byId.get("pull-10").related.map(link => link.ref), ["#7", "octo/other#9"]);
  assert.deepEqual(end.issues.map(i => [i.id, i.state]), [["issue-7", "closed"], ["issue-8", "open"]]);
  assert.equal(end.events.at(-1).text, "#12 opened: Still open");
  assert.equal(list.frames[0].text, "Issue #7 opened: Parser crashes");
  assert.deepEqual(list.state(0).pulls, []);
});

const TASKS = [
  { id: "t1", state: "completed", repository: "Octo/City", createdAt: "2026-01-31T09:00:00Z", completedAt: "2026-02-01T10:00:00Z", pullRequestNumber: 10, pullRequestTitle: "First feature" },
  { id: "t2", state: "completed", repository: "octo/city", createdAt: "2026-02-02T09:00:00Z", completedAt: "2026-02-02T12:00:00Z", pullRequestNumber: 10 },
  { id: "t3", state: "in_progress", repository: "octo/city", createdAt: "2026-02-05T09:30:00Z", pullRequestNumber: 12, pullRequestTitle: "Still open" },
  { id: "t4", state: "in_progress", repository: "octo/other", createdAt: "2026-02-01T09:00:00Z", pullRequestNumber: 3 },
  { id: "t5", state: "queued", repository: null, createdAt: "2026-02-01T09:00:00Z", pullRequestNumber: 0 },
];

test("Copilot agent tasks become coding agents sitting on the issue their pull request closes, or by the pull request", () => {
  const events = githubEvents({ pulls: PULLS, issues: ISSUES, tasks: TASKS }, { repo: "octo/city" });
  assert.deepEqual(events.filter(e => e.kind === "agent").map(e => [e.action, e.number, e.time]),
    [["started", 10, "2026-01-31T09:00:00Z"], ["finished", 10, "2026-02-02T12:00:00Z"], ["started", 12, "2026-02-05T09:30:00Z"]],
    "one agent per pull request of the repository, from its first session to its last");
  const list = C.definePlaylist(compile(events, { repo: "octo/city", bucket: "event" }));
  const agents = i => list.state(i).people.filter(p => p.avatar === "copilot");
  const at = text => list.frames.findIndex(f => f.text.startsWith(text)) + 1;
  assert.equal(list.frames[at("Copilot started on #10") - 1].text, "Copilot started on #10: First feature");
  assert.deepEqual(agents(at("Copilot started on #10")), [{ id: "copilot-10", avatar: "copilot", label: "Copilot coding agent", visits: [], script: "agent" }],
    "before its pull request opens it waits at the town hall");
  assert.deepEqual(agents(at("#10 opened")).map(p => p.visits), [["issue-7"]], "it sits on the issue the pull request closes");
  assert.deepEqual(agents(at("Copilot finished #10")), [], "it leaves when the task finishes");
  assert.deepEqual(agents(list.length).map(p => [p.id, p.visits]), [["copilot-12", ["pull-12"]]], "with no issue it stands by its pull request");
  const world = C.createWorld(list.state(list.length), { economy: false });
  assert.equal(world.npc("copilot-12").script, "agent");
  assert.deepEqual(world.errors, []);
});

test("compile folds history before since and beyond frames into the start, and keeps at most keep buildings", () => {
  const events = githubEvents({ pulls: PULLS, issues: ISSUES }, { repo: "octo/city" });
  const folded = C.definePlaylist(compile(events, { repo: "octo/city", since: "2026-02-03", bucket: "day" }));
  assert.deepEqual(folded.state(0).pulls.map(p => p.state), ["open", "open"], "finished pull requests never replay as drafts");
  assert.deepEqual(folded.frames.map(f => f.time), ["2026-02-03", "2026-02-04", "2026-02-05"]);
  assert.equal(folded.frames[0].text, "1 pull request merged, 1 issue closed");
  const capped = C.definePlaylist(compile(events, { repo: "octo/city", frames: 2, bucket: "event" }));
  assert.equal(capped.length, 2);
  assert.deepEqual(capped.state(0).issues.map(i => i.id), ["issue-7"]);
  const small = C.definePlaylist(compile(events, { repo: "octo/city", keep: 2, bucket: "event" }));
  for (let i = 0; i <= small.length; i++) {
    const s = small.state(i);
    assert.ok(s.issues.length + s.pulls.length <= 2, `position ${i} keeps at most 2 buildings`);
  }
  // The merged pull request outlived its issue, so it no longer claims to close it.
  assert.ok(small.state(small.length).pulls.every(p => !p.closes));
  assert.equal(groupEvents(events, "auto", 4).length, 4);
  assert.equal(groupEvents(events.toSorted((a, b) => a.time.localeCompare(b.time)), "week").length, 2);
});

test("readGit and the CLI mine a real repository into a valid playlist", () => {
  const dir = mkdtempSync(join(tmpdir(), "repotown-history-"));
  try {
    const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8", env: { ...process.env, GIT_CONFIG_COUNT: "0", GIT_AUTHOR_DATE: "2026-03-01T10:00:00Z", GIT_COMMITTER_DATE: "2026-03-01T10:00:00Z" } });
    git("init", "-q", "-b", "main");
    git("config", "user.name", "Octo"); git("config", "user.email", "octo@example.com"); git("config", "commit.gpgsign", "false");
    writeFileSync(join(dir, "a.txt"), "one\n"); git("add", "."); git("commit", "-qm", "Initial commit");
    writeFileSync(join(dir, "a.txt"), "one\ntwo\n"); git("commit", "-qam", "Add two (#1)", "-m", "Fixes #5");
    git("checkout", "-qb", "topic"); writeFileSync(join(dir, "b.txt"), "b\n"); git("add", "."); git("commit", "-qm", "Topic work");
    git("checkout", "-q", "main"); git("merge", "-q", "--no-ff", "topic", "-m", "Merge pull request #2 from octo/topic", "-m", "Add topic");
    const read = readGit({ dir });
    assert.equal(read.branch, "main");
    assert.deepEqual(read.events.map(e => `${e.kind}:${e.number}`), ["pull:1", "issue:5", "pull:2"]);
    assert.equal(read.events[2].size, 1);
    const out = join(dir, "out", "history.json");
    const logs = [];
    main(["--dir", dir, "--repo", "octo/city", "--out", out, "--bucket", "event"], { log: s => logs.push(s), write: () => assert.fail("writes to --out") });
    const list = C.definePlaylist(JSON.parse(readFileSync(out, "utf8")));
    assert.equal(list.source.kind, "git");
    assert.equal(list.source.rev.length, 40);
    assert.deepEqual(list.state(list.length).pulls.map(p => p.id), ["pull-1", "pull-2"]);
    assert.match(logs.join(""), /3 frames from 3 events/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

const PLAYLIST = () => compile(githubEvents({ pulls: PULLS, issues: ISSUES }, { repo: "octo/city" }), { repo: "octo/city", bucket: "event" });

test("definePlaylist rejects malformed playlists and names the bad frame", () => {
  const good = PLAYLIST();
  assert.equal(C.definePlaylist({ ...good, format: "cracktro-city-playlist" }).format, "repotown-city-playlist");
  assert.throws(() => C.definePlaylist({ ...good, format: "x" }), /format must be "repotown-city-playlist"/);
  assert.throws(() => C.definePlaylist({ ...good, version: 2 }), /version 2 is not supported/);
  assert.throws(() => C.definePlaylist({ ...good, frames: [{ ops: [{ op: "emit", type: "x" }] }] }), /frames\[0\] ops\[0\] must be a put, merge or delete op/);
  assert.throws(() => C.definePlaylist({ ...good, frames: [{ ops: [{ op: "merge", key: "pulls/nope", value: { state: "merged" } }] }] }), /frames\[0\]: merge pulls\/nope: no such row/);
  assert.throws(() => C.definePlaylist({ ...good, frames: [{ ops: [{ op: "put", key: "pulls/p", value: { state: "bogus" } }] }] }), /frames\[0\]: pull p state/);
  assert.equal(C.definePlaylist(C.definePlaylist(good)).length, good.frames.length);
});

test("play steps a viewer through the playlist on a timer, loops, seeks and stops", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const seen = [], frames = [];
    const viewer = { update: state => seen.push(state.pulls.length + state.issues.length) };
    const player = C.play(viewer, PLAYLIST(), { interval: 1, onFrame: f => frames.push(f) });
    assert.equal(player.position, 0);
    assert.equal(player.playing, true);
    mock.timers.tick(1000);
    assert.equal(player.position, 1);
    assert.equal(player.frame.text, "Issue #7 opened: Parser crashes");
    player.pause();
    mock.timers.tick(5000);
    assert.equal(player.position, 1);
    player.seek(99);
    assert.equal(player.position, player.length);
    player.play();
    assert.equal(player.position, 0, "playing from the end restarts");
    for (let i = 0; i < player.length; i++) mock.timers.tick(1000);
    assert.equal(player.position, player.length);
    mock.timers.tick(1000);
    assert.equal(player.playing, false);
    assert.equal(frames.at(-1).done, true);
    assert.equal(seen.at(-1), 5, "the viewer ends on every building");
    const looping = C.play({ update() {} }, PLAYLIST(), { interval: 1, loop: true, position: 8 });
    mock.timers.tick(1000);
    mock.timers.tick(1000);
    assert.equal(looping.position, 1);
    looping.cancel();
    mock.timers.tick(5000);
    assert.equal(looping.position, 1);
    assert.throws(() => C.play({}, PLAYLIST()), /viewer with update/);
    assert.throws(() => C.play(viewer, PLAYLIST(), { interval: 0 }), /interval/);
  } finally { mock.timers.reset(); }
});
