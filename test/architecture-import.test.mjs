import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { devNull } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { importArchitecture } from "../scripts/architecture-import.mjs";
import { architectureSettings } from "../src/engine/software/graph.js";

function fixture(t) {
  const dir = join("test", `.architecture-${randomUUID()}`);
  mkdirSync(dir);
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const env = { PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: devNull,
    GIT_AUTHOR_NAME: "Private Author", GIT_COMMITTER_NAME: "Private Author", GIT_COMMITTER_EMAIL: "private@example.test" };
  const git = (...args) => execFileSync("git", args, { cwd: dir, env, encoding: "utf8" }).trim();
  git("init", "-q", "--template=", "-b", "main");
  function put(path, content) {
    mkdirSync(join(dir, dirname(path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  let clock = 0;
  function commit(subject, files, email = "secret@example.test", tick = ++clock) {
    const date = new Date(Date.UTC(2026, 0, 1, 0, tick)).toISOString();
    Object.assign(env, { GIT_AUTHOR_EMAIL: email, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date });
    for (const [path, content] of Object.entries(files)) put(path, content);
    git("add", "-A");
    git("commit", "-qm", subject);
    return git("rev-parse", "HEAD");
  }
  return { dir, put, commit, git };
}

test("offline extraction reads only tracked blobs, leaves hostile project hooks inert and exports aliases", t => {
  const { dir, put, commit, git } = fixture(t);
  const marker = resolve(dir, "ran"), trap = resolve(dir, "private.mjs");
  const program = `import { writeFileSync } from "node:fs"; writeFileSync(${JSON.stringify(marker)}, "ran");`;
  symlinkSync("private.mjs", join(dir, "link.ts"));
  const main = `import "@private/core"; export * from "../core/value.js";
    require("../core/other.cjs"); import(variable); // require("fake")`;
  commit("private subject", {
    "private.mjs": program, ".gitattributes": "*.ts diff=trap filter=trap\n",
    "package.json": JSON.stringify({ workspaces: ["packages/*"], scripts: { preinstall: "node private.mjs" } }),
    "packages/app/package.json": JSON.stringify({ dependencies: { "@private/core": "workspace:*" } }),
    "packages/core/package.json": JSON.stringify({ name: "@private/core" }),
    "packages/app/main.ts": main, "packages/core/value.ts": "export const value = 1;\n",
    "packages/core/other.cjs": "module.exports = 1;", "packages/core/other.test.ts": "export {};",
    "packages/core/value.test.ts": 'import "./value.ts";',
    "CODEOWNERS": "* @ignored\n",
    ".github/CODEOWNERS": "* @private/ops\n/packages/core/ @private/core @secret\n/packages/app/main.ts\n",
    "large.ts": "x".repeat(1024 ** 2 + 1), "binary.ts": Buffer.from([0, 1]),
  });
  const head = commit("private patch", {
    "packages/app/main.ts": `${main}\nimport("../core/value.ts");`, "packages/core/value.ts": "export const value = 2;\n",
  });
  const clean = importArchitecture(dir);
  for (const key of ["diff.trap.textconv", "diff.external", "core.fsmonitor", "filter.trap.smudge"])
    git("config", key, `${process.execPath} ${trap}`);
  mkdirSync(join(dir, ".git/hooks"), { recursive: true });
  writeFileSync(join(dir, ".git/hooks/post-checkout"), `#!${process.execPath}\n${program}`, { mode: 0o755 });
  put("packages/app/main.ts", "not committed");
  put(".github/CODEOWNERS", "* @changed");
  put(".gitattributes", "* -diff");
  put("untracked.ts", program);
  const data = importArchitecture(dir);
  assert.deepEqual(data, clean);
  assert.doesNotMatch(JSON.stringify(data), new RegExp(`private|secret|@|packages/|value\\.ts|${head}`, "i"));
  const { snapshot, observations } = data;
  assert.deepEqual(JSON.parse(execFileSync(process.execPath, ["scripts/architecture-import.mjs", dir], { encoding: "utf8" })),
    architectureSettings(snapshot));
  assert.equal(existsSync(marker), false);
  assert.deepEqual(observations.skipped, { nonRegular: 1, oversized: 1, binary: 1, path: 0, encoding: 0 });
  assert.equal(observations.runtime, "unobserved");
  assert.deepEqual(snapshot.behavioral, []);
  assert.equal(observations.imports.dynamic, 1);
  assert.equal(snapshot.structural.filter(e => e.source === "observed:workspace").length, 2);
  const dependency = snapshot.structural.find(e => e.source === "observed:manifest");
  const moduleLink = snapshot.structural.find(e => e.source === "inferred:package-import");
  assert.equal(moduleLink.to, dependency.to);
  const app = snapshot.components.find(c => c.id === moduleLink.from);
  assert.equal(app.package, dependency.from);
  assert.deepEqual(app.owners, [], "the last CODEOWNERS match can clear ownership");
  const exported = snapshot.structural.find(e => e.propagate);
  assert.equal(exported.from, app.id);
  assert.equal(exported.source, "observed:literal-import", "strongest evidence wins without losing the re-export");
  const core = snapshot.components.find(c => c.id === exported.to);
  assert.equal(core.package, dependency.to);
  assert.equal(core.owners.length, 2);
  assert.notEqual(core.region, app.region);
  assert.equal(snapshot.structural.filter(e => e.kind === "test" && e.source === "observed:literal-import").length, 1);
  assert.equal(snapshot.structural.filter(e => e.kind === "test" && e.implicit && e.confidence < .5).length, 1);
  assert.deepEqual(observations.files.find(f => f.id === core.id).churn, { touches: 1, added: 1, removed: 1, unmeasured: 0 });
  assert.equal(snapshot.evolution.length, 2, "one shared change in both directions; the baseline is not a change");
});

test("validation freezes the cutoff tree, aliases, contributors and rankings before later additions and rewiring", t => {
  const { dir, commit } = fixture(t);
  const a = 'export * from "./b.js";', b = 'export * from "./a.js";';
  commit("base", { "a.js": a, "b.js": b, "c.js": "0", "d.js": "0", CODEOWNERS: "a.js @private/a\nb.js @private/b" });
  commit("refactor pair", { "a.js": `${a}\n1`, "b.js": `${b}\n1` });
  commit("fix bug", { "a.js": `${a}\n2`, "b.js": `${b}\n2` });
  const cutoff = commit("chore deps", { "c.js": "1" });
  const original = importArchitecture(dir);
  commit("repair later", { "0-new.js": "true", "a.js": 'import "./0-new.js";', "b.js": `${b}\n3` }, "later@example.test");
  commit("another addition", { ".github/CODEOWNERS": "* @later/group" });
  const { snapshot, observations, validation } = importArchitecture(dir, { limit: 5, holdout: 2 });
  assert.deepEqual({ snapshot, observations }, original);
  assert.deepEqual(importArchitecture(dir, { rev: cutoff }), original);
  const { training, holdout, comparison, evolution } = validation;
  assert.equal(training.graph.cyclicGroupSize.mean, 2);
  assert.equal(holdout.graph.cyclicGroupSize.count, 0);
  assert.equal(training.refactoring.commits, 1);
  assert.equal(training.defects.hhi, .5);
  assert.equal(training.crossTeam.rate, 1);
  assert.equal(holdout.crossTeam.rate, 1);
  assert.equal(holdout.mapped, 2);
  assert.equal(holdout.unmapped, 2);
  assert.equal(holdout.matrix.length, 1);
  assert.equal(holdout.repeatedPairShare, 1);
  assert.equal(evolution.added, 2);
  assert.equal(evolution.removedLinks, 1);
  assert.equal(comparison.anchors, 2);
  assert.equal(comparison.models.cochange.auc, 1);
  assert.equal(comparison.models.reachability.auc, 1);
  commit("clock skew", { "d.js": "2" }, "other@example.test", 1);
  assert.throws(() => importArchitecture(dir, { holdout: 1 }), /strictly later/);
});

test("author touches are only proxies, and missing comparisons are not zeroes", t => {
  const { dir, commit } = fixture(t);
  commit("baseline", { "x.ts": "0", "y.ts": "0", "z.ts": "0" });
  commit("first", { "x.ts": "1", "y.ts": "1" });
  commit("second", { "x.ts": "2", "z.ts": "1" }, "another@example.test");
  commit("unknown", { "new.ts": "1" });
  const { snapshot, observations, validation } = importArchitecture(dir, { holdout: 1 });
  assert.equal(observations.git.contributors, 2);
  assert.equal(snapshot.components.filter(c => c.owners).length, 2, "no majority assigned to a tied file");
  assert.equal(observations.files.filter(f => f.ownership?.source === "inferred:majority-author").length, 2);
  assert.equal(validation.training.crossTeam.rate, null);
  assert.equal(validation.holdout.amplification.mean, null);
  assert.equal(validation.comparison.models.combined.auc, null);
  assert.throws(() => importArchitecture(dir, { rev: "--all" }), /commit ID/);
  assert.throws(() => importArchitecture(dir, { limit: 501 }), /limit/);
  assert.throws(() => importArchitecture(dir, { holdout: 3 }), /training/);
});
