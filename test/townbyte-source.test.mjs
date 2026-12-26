import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import C from "../src/engine/index.js";
import { catchIssues, catchStarter } from "../src/engine/townbyte/catch.js";
import { mergeText } from "../src/engine/townbyte/merge.js";
import { applyPatch, proposePatch } from "../src/engine/townbyte/rules.js";
import { createMachine } from "../src/engine/townbyte/runtime.js";
import { changeWhen, gameTiles } from "../src/engine/townbyte/tiles.js";

const spec = readFileSync(new URL("../skills/repotown/references/townbyte-spec.md", import.meta.url), "utf8");
const [paddle, game, , brokenMerge, starter] = [...spec.matchAll(/```text\n([\s\S]*?)```/g)].map(m => m[1]);
const [faster, slow, first] = [...spec.matchAll(/```json\n([\s\S]*?)```/g)].map(m => JSON.parse(m[1]));
const files = content => [{ path: "main.tb", content }];
const pull = (id, content) => ({ id, files: files(content), review: "approved" });
const rule = (...edits) => ({ version: 1, id: "change", edits });
const loop = { kind: "while", test: 1 };
const flip = { kind: "call", name: "flip", args: [] };
const initial = { id: "r1", source: paddle };

test("PromptByte keeps startup out of the frame loop and edits a guard without rewriting other lines", () => {
  const original = "x = 0  # once\nwhile 1:\n    x = x + 1  # move\n    flip()";
  const tiles = gameTiles(original);
  assert.deepEqual(tiles.setup[0].action.args, ["x", "0"]);
  assert.equal(tiles.frame.length, 1);
  const guarded = changeWhen(original, tiles.frame[0], "held(LEFT)");
  const right = changeWhen(guarded, gameTiles(guarded).frame[0], "held(RIGHT)");
  assert.equal(changeWhen(right, gameTiles(right).frame[0], ""), original);
  const machine = createMachine(right);
  machine.tick();
  assert.equal(machine.inspect().variables.x, 0);
  machine.input(2);
  machine.tick();
  machine.tick();
  assert.equal(machine.inspect().variables.x, 2);
});

test("PromptByte retains nested branches and rejects games it cannot represent rather than dropping code", () => {
  const tiles = gameTiles(game);
  assert.equal(tiles.frame[0].children.length, 4);
  assert.equal(tiles.frame[0].otherwise[0].test.text, "streak < 3");
  assert.throws(() => gameTiles("clear(15)\nflip()"), /game loop/);
  assert.throws(() => gameTiles("while 1:\n    if held(A):\n        flip()\n    flip()"), /one flip/);
});

test("PromptByte preserves fractional Change operands and structural edits round-trip as numbers", () => {
  const source = "x = -0.5\nwhile 1:\n    x = x - (2.5e-1)\n    flip()";
  assert.deepEqual(gameTiles(source).frame[0].action.args, ["x", "-2.5e-1"]);
  const start = { id: "s", source };
  const patch = proposePatch(start, "s", rule(
    { match: { kind: "assign", name: "x", value: -0.5 }, replace: { value: -1e-7 } },
    { match: .25, replace: { value: 1e21 } }));
  assert.equal(applyPatch(start, patch, "t").revision.source, source.replace("-0.5", "-1e-7").replace("2.5e-1", "1e+21"));
});

test("line merge preserves terminators and boundaries, groups intersecting changes and distinguishes absence", () => {
  const base = "a\nb\nc\nd\n";
  assert.equal(mergeText(base, "a\nX\nd\n", "a\nleft\nb\nc\nright\nd\n").join(""), "a\nleft\nX\nright\nd\n");
  assert.equal(mergeText(base, "a\nb\nc\nd", "A\nb\nc\nd\n").join(""), "A\nb\nc\nd");
  assert.equal(mergeText(base, "a\nx\nb\nc\nd\n", "a\nx\nb\nc\nD\n").join(""), "a\nx\nb\nc\nD\n");
  assert.deepEqual(mergeText(base, "a\nX\nd\n", "a\nb\nY\nc\nd\n")[1], { base: "b\nc\n", main: "X\n", head: "b\nY\nc\n" });
  assert.deepEqual(mergeText(base, "a\nX\nb\nc\nd\n", "a\nY\nb\nc\nd\n")[1], { base: "", main: "X\n", head: "Y\n" });
  assert.deepEqual(mergeText(null, "", "game"), [{ base: null, main: "", head: "game" }]);
  assert.deepEqual(mergeText("game", null, "edit"), [{ base: "game", main: null, head: "edit" }]);
  assert.deepEqual(mergeText("game", "game", null), [null]);
});

test("a PR grows with its diff, not unchanged source or later changes to main", () => {
  const base = "x = 1\n".repeat(100);
  const w = C.createWorld({ branch: { files: files(base) }, pulls: [pull("p", base)] });
  const initial = w.resolve("p");
  assert.equal(initial.size, 0);
  const state = C.toState(w.model);
  state.pulls[0].files = files("y = 2\n".repeat(20) + base);
  w.update(state);
  const edited = w.resolve("p");
  assert.equal(edited.size, 20);
  assert.ok(edited.stack.top > initial.stack.top);
  assert.ok(w.merge("p"));
  const saved = C.createWorld(JSON.parse(JSON.stringify(C.toState(w.model))));
  assert.equal(saved.resolve("p").size, edited.size);
  assert.equal(saved.resolve("p").stack.top, edited.stack.top);
});

test("a player's TownByte proposal leaves main and Pages alone until an independently reviewed merge", () => {
  const notes = { path: "README", content: "keep" };
  const w = C.createWorld({
    name: "sample/archanoid",
    people: [{ id: "mona", avatar: "mona" }],
    branch: { files: [notes] },
    runs: [{ id: "pages", status: "success", workflow: { on: ["push"], jobs: [{ id: "deploy", steps: ["deploy-pages"] }] } }],
  }, { seed: "archanoid-1", features: { npcEditor: true } });
  w.playbooks.enable(C.playbooks.find(book => book.id === "town.review"), ["mona"]);
  const id = w.proposeTownByte(undefined, paddle);
  const pr = w.resolve(id);
  assert.equal(pr.author, "You");
  assert.deepEqual(pr.files, [notes, ...files(paddle)]);
  assert.deepEqual(w.model.branch.files, [notes]);
  assert.equal(w.model.entities.some(e => e.kind === "deployment"), false);
  assert.equal(w.approve(id, "You"), false);
  assert.equal(w.merge(id, "You"), false);
  for (let i = 0; i < 6000 && w.resolve(id).review !== "approved"; i++) w.step();
  assert.equal(w.resolve(id).review, "approved");
  assert.equal(w.resolve(id).state, "merged");
  assert.throws(() => w.proposeTownByte(undefined, game), /on main changed/);
  assert.throws(() => w.proposeTownByte(paddle, "clear("), SyntaxError);
  assert.equal(w.model.entities.filter(e => e.kind === "pull").length, 1);
  let site;
  for (let i = 0; i < 900; i++) {
    w.step();
    site = w.model.entities.find(e => e.kind === "deployment" && e.state === "success");
    if (site) break;
  }
  assert.equal(site?.sourceRevision, w.model.branch.sourceRevision);
  assert.deepEqual(site.files, files(paddle));
  const published = createMachine(site.files[0].content);
  published.tick();
  assert.equal(published.pixels[108 * 80 + 38], 0x77);
  published.input(2);
  published.tick();
  published.tick();
  assert.equal(published.pixels[108 * 80 + 38], 0xff);
  assert.equal(published.pixels[108 * 80 + 39], 0x77);
});

test("source snapshots count removed files, replacements and additions once, and shrink on revert", () => {
  const base = [...files("x = 1\n"), { path: "old.rb", content: "old\n".repeat(18) }, { path: "keep.rb", content: "same\n" }];
  const head = [...files("x = 2\n"), { path: "new.rb", content: "new\n" }, base[2]];
  const w = C.createWorld({ branch: { files: base }, pulls: [{ id: "p", files: head }] });
  assert.equal(w.resolve("p").size, 21);
  const state = C.toState(w.model);
  state.pulls[0].files = base;
  w.update(state);
  assert.equal(w.resolve("p").size, 0);
});

test("conflicts survive save, reject stale reviews and preserve both parents on resolution and merge", async () => {
  const start = { branch: { files: [...files("x = 1\n"), { path: "notes", content: "keep" }] },
    pulls: [pull("a", "x = 2\n"), pull("b", "x = 3\n")] };
  let w = C.createWorld(start);
  const before = w.resolve("b").sourceMerge;
  assert.ok(w.merge("a"));
  assert.equal(w.merge("b"), false);
  assert.equal(w.resolveTownByte("b", before, ["head"]), false);
  w = C.createWorld(JSON.parse(JSON.stringify(C.toState(w.model))));
  const review = w.resolve("b").sourceMerge;
  assert.deepEqual(review.conflicts, [{ base: "x = 1\n", main: "x = 2\n", head: "x = 3\n" }]);
  assert.equal(w.resolve("b").files[0].content, "x = 3\n");
  assert.throws(() => w.resolveTownByte("b", review, []), /every conflict/);
  assert.ok(w.resolveTownByte("b", review, ["head"]));
  assert.deepEqual(w.model.branch.townbyte.revisions.at(-1).parents, [review.main, review.head]);
  assert.equal(w.merge("b"), false);
  w.approve("b");
  assert.equal(w.merge("b", "", review), false);
  const current = w.resolve("b").sourceMerge;
  assert.ok(w.merge("b", "", current));
  assert.deepEqual(w.model.branch.townbyte.revisions.at(-1).parents, [current.main, current.head]);
  assert.equal(w.model.branch.files.find(f => f.path === "notes").content, "keep");
  assert.equal(w.model.branch.files.find(f => f.path === "main.tb").content, "x = 3\n");
  const repo = await w.gitRepository("source");
  const [merge] = await repo.log(w.model.branch.sourceRevision);
  assert.deepEqual(merge.parents, [repo.revisions[current.main], repo.revisions[current.head]]);
  assert.deepEqual((await repo.log("pull/b"))[0].parents, [repo.revisions[review.main], repo.revisions[review.head]]);
  assert.equal(await repo.read("notes"), "keep");
  assert.equal(await repo.read("main.tb", review.main), "x = 2\n");
});

test("native Git can clone an isolated source bundle with nested paths, deletion and memory refs", async t => {
  const w = C.createWorld({ branch: { name: "trunk", files: [...files("flip()"), { path: "docs/intro.md", content: "hello" }] },
    pulls: [{ id: "p", branch: "work/delete", files: [] }],
    memories: [{ id: "memory/docs", files: [{ path: "log.txt", content: "entry" }] }] });
  const repo = await w.gitRepository();
  assert.deepEqual(await repo.files("work/delete"), []);
  const diff = await repo.diff("trunk", "work/delete");
  assert.deepEqual(diff.map(row => row.path), ["docs/intro.md", "main.tb"]);
  assert.ok(diff.every(row => row.before && !row.after));
  await assert.rejects(repo.read("main.tb", "unknown"), /Unknown Git revision/);
  const cwd = mkdtempSync(join(tmpdir(), "repotown-bundle-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  writeFileSync(join(cwd, "town.bundle"), await repo.bundle());
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  git("clone", "--quiet", "--bare", "town.bundle", "town");
  git("--git-dir=town", "fsck", "--strict");
  assert.equal(git("--git-dir=town", "rev-parse", "HEAD"), repo.head);
  assert.equal(git("--git-dir=town", "show", "trunk:docs/intro.md"), "hello");
  assert.equal(git("--git-dir=town", "show", "memory/docs:log.txt"), "entry");
  assert.equal(git("--git-dir=town", "ls-tree", "work/delete"), "");
});

test("ambiguous branch and revision names require an explicit commit OID", async () => {
  const w = C.createWorld({ branch: { files: files("initial") },
    pulls: [{ id: "p", branch: "tb000001", files: files("proposal") }] });
  const repo = await w.gitRepository();
  await assert.rejects(repo.read("main.tb", "tb000001"), /Ambiguous Git revision/);
  assert.equal(await repo.read("main.tb", repo.revisions.tb000001), "initial");
  assert.equal(await repo.read("main.tb", repo.branches.tb000001), "proposal");
});

test("branchless pulls get distinct Git-safe refs even for reserved characters and suffixes", async () => {
  const ids = ["p*1", "p%2A1", ".hidden", "p..1", "p.", "p.lock"];
  const w = C.createWorld({ branch: { files: files("initial") }, pulls: ids.map(id => ({ id, files: files(id) })) });
  const repo = await w.gitRepository();
  assert.equal(await repo.read("main.tb"), "initial");
  const refs = Object.keys(repo.branches).filter(name => name.startsWith("pull/"));
  assert.deepEqual((await Promise.all(refs.map(ref => repo.read("main.tb", ref)))).sort(), ids.sort());
});

test("Git rejects invalid refs and ambiguous tree paths without touching the town", async () => {
  for (const path of ["../bad", ".git/config", "bad\\path", "a//b"]) {
    const w = C.createWorld({ branch: { files: [{ path, content: "text" }] } });
    await assert.rejects(w.gitRepository(), /Invalid Git path/);
    assert.equal(w.model.branch.files[0].path, path);
  }
  await assert.rejects(C.createWorld({ branch: { name: "bad..branch" } }).gitRepository(), /ref/i);
});

test("exported files are independent and stale snapshots cannot reuse revision IDs", () => {
  const w = C.createWorld({ branch: { files: files("flip()") }, pulls: [pull("p", "clear(2)")] });
  const stale = C.toState(w.model), draft = C.toState(w.model);
  draft.branch.files[0].content = "clear(1)";
  draft.pulls[0].files[0].content = "clear(3)";
  assert.equal(w.model.branch.files[0].content, "flip()");
  assert.equal(w.resolve("p").files[0].content, "clear(2)");
  w.update(draft);
  const review = w.resolve("p").sourceMerge;
  assert.throws(() => w.update(stale), /STALE TownByte/);
  const rewritten = structuredClone(C.toState(w.model));
  rewritten.branch.townbyte.revisions[0].source = "clear(4)";
  assert.throws(() => w.update(rewritten), /STALE TownByte/);
  assert.equal(w.resolve("p").sourceMerge, review);
  assert.deepEqual(review.conflicts, [{ base: "flip()", main: "clear(1)", head: "clear(3)" }]);
});

test("a clean merge can break syntax but never silently truncate main", () => {
  const w = C.createWorld({ branch: { files: files(brokenMerge) }, pulls: [
    pull("a", brokenMerge.replace("        x = 76\n", "")), pull("b", brokenMerge.replace("        y = 108\n", ""))] });
  assert.ok(w.merge("a") && w.merge("b"));
  assert.throws(() => createMachine(w.model.branch.files[0].content), { code: "INDENT", line: 4 });
  const big = "#".repeat(2050);
  const large = C.createWorld({ branch: { files: files("flip()\n") }, pulls: [
    pull("a", `${big}\nflip()\n`), pull("b", `flip()\n${big}`)] });
  assert.ok(large.merge("a"));
  const history = large.model.branch.townbyte;
  assert.equal(large.merge("b"), false);
  assert.match(large.resolve("b").sourceMerge.problem, /4000/);
  assert.equal(large.model.branch.townbyte, history);
});

test("the published rule examples match structure, preserve trivia, and replay exactly once", () => {
  const patch = proposePatch(initial, "r1", faster);
  assert.deepEqual(patch.edits, [{ start: 15, end: 16, expected: "1", replacement: "2" }]);
  assert.equal(applyPatch(initial, patch, "r2").revision.source, paddle.replace("speed = 1", "speed = 2"));
  const right = proposePatch(initial, "r1", slow);
  assert.equal(applyPatch(initial, right, "r2").revision.source, paddle.replace("x + speed\n", "x + 1\n"));
  const start = { id: "starter", source: starter };
  const insert = proposePatch(start, start.id, first);
  const { revision } = applyPatch(start, insert, "done");
  assert.equal(applyPatch(revision, structuredClone(insert), "new").status, "UNCHANGED");
  assert.throws(() => applyPatch({ ...revision, id: "another" }, insert, "new"), { code: "STALE" });
  assert.throws(() => applyPatch({ ...revision, source: starter }, insert, "new"), { code: "STALE" });
  assert.throws(() => applyPatch({ ...revision, applied: null }, insert, "new"), { code: "STALE" });
  assert.throws(() => applyPatch({ ...initial, source: paddle.replace("speed = 1", "speed = 4") }, patch, "r2"), { code: "STALE" });
  assert.throws(() => proposePatch(initial, "r0", faster), { code: "STALE" });
});

test("rules reject malformed, competing or destructive edits and preserve capture precedence", () => {
  const match = { kind: "assign", name: "speed" };
  const change = { match, replace: { value: 2 } };
  for (const [candidate, code] of [
    [rule({ ...change, match: { ...match, name: "missing" } }), "NO_MATCH"],
    [rule({ within: loop, match: { kind: "assign", name: "x" }, replace: { value: 1 } }), "AMBIGUOUS"],
    [rule(change, change), "OVERLAP"], [rule({ match: loop, before: [flip] }, { match: loop, before: [flip] }), "OVERLAP"],
    [rule({ ...change, before: [flip] }), "INVALID_RULE"], [rule({ match, replace: { value: { use: "x" } } }), "INVALID_RULE"],
    [rule({ match, replace: { value: { kind: "assign", name: "n", value: 1 } } }), "INVALID_RULE"],
    [rule({ match, replace: { value: flip } }), "INVALID_RULE"],
    [rule({ match, after: [{ kind: "call", name: "held", args: [1] }] }), "INVALID_RULE"],
    [rule({ match, after: [{ ...flip, args: [1] }] }), "INVALID_RULE"],
    [rule({ match, after: [] }), "INVALID_RULE"], [rule({ ...change, run: "flip" }), "INVALID_RULE"],
    [rule(...Array(17).fill(change)), "INVALID_RULE"], [{ ...rule(change), version: 2 }, "INVALID_RULE"],
    [{ ...rule(change), id: "x".repeat(16384) }, "INVALID_RULE"],
  ]) assert.throws(() => proposePatch(initial, "r1", candidate), { code });
  const source = { id: "s", source: "if 1:\n    x = y +  z  # keep\n    flip()" };
  assert.throws(() => proposePatch(source, "s", rule({ match: { kind: "if" }, replace: { body: [flip] } })), { code: "COMMENT" });
  const capture = rule({ match: { kind: "assign", value: { capture: "sum" } },
    replace: { value: { kind: "binary", op: "*", left: { use: "sum" }, right: 2 } } });
  assert.equal(proposePatch(source, "s", capture).edits[0].replacement, "(y +  z) * 2");
  const after = proposePatch(source, "s", rule({ match: flip, after: [flip] }));
  assert.equal(applyPatch(source, after, "t").revision.source, `${source.source}\n    flip()`);
  const grouped = { id: "g", source: "x = (held((LEFT)))  # input" };
  const changeButton = rule({ match: { kind: "call", name: "held" }, replace: { args: [1] } });
  const patch = proposePatch(grouped, "g", changeButton);
  assert.equal(applyPatch(grouped, patch, "h").revision.source, "x = (held(1))  # input");
});

test("only the recorded fault can repair the exact broken line", () => {
  const v = { id: "start", source: "while 1:  # tick\n    flip()\n" };
  const drop = proposePatch(v, v.id, rule({ match: loop, fault: "drop-colon" }));
  assert.throws(() => applyPatch(v, { ...drop, fault: undefined }, "bad"), { code: "MISSING_COLON" });
  const broken = applyPatch(v, drop, "broken").revision;
  const fix = rule({ repair: true });
  assert.equal(broken.fault.column, 8);
  assert.throws(() => proposePatch(broken, broken.id, faster), { code: "MISSING_COLON" });
  assert.throws(() => proposePatch({ ...broken, source: broken.source.replace("tick", "other") }, broken.id, fix), { code: "STALE" });
  const patch = proposePatch(broken, broken.id, fix);
  assert.equal(applyPatch(broken, patch, "fixed").revision.source, v.source);
});

test("Ducky's six issues build the exact game through runnable, independently merged PRs", () => {
  assert.equal(catchStarter, starter);
  const w = C.createWorld({ branch: { files: files(starter) } });
  let predecessor = "starter";
  for (const issue of catchIssues) {
    assert.equal(issue.predecessor, predecessor);
    let current = w.model.branch.townbyte.revisions.at(-1);
    for (const step of issue.rules) current = applyPatch(current, proposePatch(current, current.id, step), step.id).revision;
    const state = C.toState(w.model);
    state.pulls.push(pull(issue.id, current.source));
    w.update(state);
    const machine = createMachine(w.resolve(issue.id).files[0].content);
    for (let frame = 1; frame <= 315; frame++) {
      machine.input(issue.id === "G2" || issue.id === "G6" && frame >= 106 && frame <= 131 ? 2 :
        issue.id === "G6" && frame >= 211 && frame <= 262 ? 1 : 0);
      machine.tick();
      assert.equal(machine.frame, frame);
      const vars = machine.inspect().variables;
      if (issue.id === "G1") assert.equal(machine.pixels[108 * 80 + 38], 0x77);
      if (issue.id === "G2" && frame >= 40) assert.equal(vars.x, 152);
      if (issue.id === "G3") assert.equal(machine.pixels[39], 0x33);
      if (issue.id === "G4" && frame === 105) assert.deepEqual([vars.dx, vars.y], [130, 0]);
      if (issue.id === "G5") assert.equal(vars.streak, Number(frame >= 105 && frame < 210));
      if (issue.id === "G6") assert.equal(vars.streak, Math.floor(frame / 105));
    }
    assert.ok(w.merge(issue.id));
    predecessor = issue.id;
  }
  assert.equal(w.model.branch.files[0].content, game);
});
