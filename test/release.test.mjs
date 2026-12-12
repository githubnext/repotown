import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Script } from "node:vm";
import { cutReleaseNotes, RELEASE_NOTES_FILE, runtimeRelease, stampRuntime } from "../scripts/release.mjs";
const ROOT = fileURLToPath(new URL("../", import.meta.url));
const RUNTIME = readFileSync(new URL("../public/engine/city.js", import.meta.url), "utf8");
test("the runtime source is unversioned and stamps exactly once", () => {
  assert.equal(runtimeRelease(RUNTIME), null);
  const stamped = stampRuntime(RUNTIME, "v1.2.3");
  assert.deepEqual(runtimeRelease(stamped), { repo: "githubnext/repotown", tag: "v1.2.3" });
  assert.doesNotThrow(() => new Script(stamped), "stamped city.js stays valid JavaScript");
  assert.equal(stamped.length - RUNTIME.length, JSON.stringify({ repo: "githubnext/repotown", tag: "v1.2.3" }).length - 4);
  assert.throws(() => stampRuntime(stamped, "v1.2.4"), /no unstamped repotown-release marker/);
  assert.throws(() => stampRuntime(RUNTIME, "main"), /vMAJOR\.MINOR\.PATCH/);
  assert.match(RUNTIME, /release: RELEASE && Object\.freeze\(\{ \.\.\.RELEASE \}\)/);
});

const NOTES = `# Notes

## Recording a breaking change

Add entries under \`Unreleased\`.

## Unreleased

### New break

Migrate it.

## v0.1.15

### Old break
`;

const section = (text, name) => {
  const start = text.indexOf(`\n## ${name}\n`);
  assert.notEqual(start, -1, `missing ## ${name}`);
  const end = text.indexOf("\n## ", start + 1);
  return text.slice(start + name.length + 5, end < 0 ? undefined : end);
};

test("cutting a release files Unreleased entries under the tag and starts an empty Unreleased", () => {
  const cut = cutReleaseNotes(NOTES, "v0.4.0");
  assert.equal(section(cut, "Unreleased").trim(), "", "a tagged release keeps no entries under Unreleased");
  assert.match(section(cut, "v0.4.0"), /^\n### New break\n\nMigrate it\.\n$/);
  assert.match(section(cut, "v0.1.15"), /### Old break/);
  assert.deepEqual([...cut.matchAll(/^## (.+)$/gm)].map(m => m[1]), ["Recording a breaking change", "Unreleased", "v0.4.0", "v0.1.15"]);
  assert.equal(cutReleaseNotes(cut, "v0.4.1"), cut, "an empty Unreleased adds no version section");
});

test("cutting release notes rejects bad tags, duplicate versions and a missing Unreleased", () => {
  assert.throws(() => cutReleaseNotes(NOTES, "main"), /vMAJOR\.MINOR\.PATCH/);
  assert.throws(() => cutReleaseNotes(NOTES, "v0.1.15"), /already have a "## v0\.1\.15" section/);
  assert.throws(() => cutReleaseNotes(NOTES.replace("## Unreleased", "## v0.2.0"), "v0.4.0"), /exactly one "## Unreleased"/);
});

test("release.mjs notes rewrites the release notes file in place", t => {
  const dir = mkdtempSync(join(ROOT, ".repotown-notes-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "release-notes.md");
  writeFileSync(file, NOTES);
  const run = tag => execFileSync("node", [join(ROOT, "scripts/release.mjs"), "notes", tag, file], { encoding: "utf8" });
  assert.match(run("v0.4.0"), /filed Unreleased entries under v0\.4\.0/);
  assert.equal(readFileSync(file, "utf8"), cutReleaseNotes(NOTES, "v0.4.0"));
  assert.match(run("v0.4.1"), /no Unreleased entries/);
  assert.equal(readFileSync(file, "utf8"), cutReleaseNotes(NOTES, "v0.4.0"));
});

test("release-notes.md files entries under Unreleased first, then releases newest first", () => {
  const headings = [...readFileSync(RELEASE_NOTES_FILE, "utf8").matchAll(/^## (.+)$/gm)].map(m => m[1]).slice(1);
  assert.equal(headings[0], "Unreleased");
  const versions = headings.slice(1).map(tag => {
    const m = /^v(\d+)\.(\d+)\.(\d+)$/.exec(tag);
    assert.ok(m, `"## ${tag}" is not a release section`);
    return m.slice(1).map(Number);
  });
  for (let i = 1; i < versions.length; i += 1) {
    const [a, b] = [versions[i - 1], versions[i]];
    assert.ok((a[0] - b[0] || a[1] - b[1] || a[2] - b[2]) > 0, `${headings[i]} must be newer than ${headings[i + 1]}`);
  }
});
