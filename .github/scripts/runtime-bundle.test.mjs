import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runtimeRelease, stampRuntime } from "../../release.mjs";
import { PUBLIC_FILES } from "../../serve.mjs";
import { buildRuntimeBundle, MANIFEST, RUNTIME_FILES } from "./runtime-bundle.mjs";

const sha256 = data => createHash("sha256").update(data).digest("hex");
const walk = dir => readdirSync(dir, { withFileTypes: true, recursive: true })
  .filter(entry => entry.isFile())
  .map(entry => relative(dir, join(entry.parentPath, entry.name)))
  .sort();

test("Pages stages only public game files and the license in a fresh directory", t => {
  const dir = mkdtempSync(join(tmpdir(), "repotown-pages-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const site = join(dir, "site");
  const script = fileURLToPath(new URL("./pages.mjs", import.meta.url));
  const stage = () => execFileSync(process.execPath, [script, site], { stdio: "pipe" });
  stage();
  assert.deepEqual(walk(site), [...PUBLIC_FILES, "LICENSE"].sort());
  for (const file of PUBLIC_FILES) {
    assert.deepEqual(readFileSync(join(site, file)), readFileSync(new URL(`../../${file}`, import.meta.url)), file);
  }
  assert.throws(stage, /EEXIST/);
});

test("the released game runs from its archive, matching sources and the manifest", async t => {
  const bundle = buildRuntimeBundle("v1.2.3");
  const dir = mkdtempSync(join(tmpdir(), "repotown-runtime-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  execFileSync("tar", ["-xzf", "-", "-C", dir], { input: bundle.archive });

  const expected = [...RUNTIME_FILES.map(([path]) => path), MANIFEST].sort();
  assert.deepEqual(walk(dir), expected);
  for (const path of ["index.html", "play.js", "engine/city.js", "engine/room.js", "engine/assets/avatars/mona.jpg", "engine/assets/avatars/ducky.jpg", "LICENSE"]) {
    assert.ok(expected.includes(path), path);
  }

  assert.equal(runtimeRelease(readFileSync(RUNTIME_FILES.find(([path]) => path === "engine/city.js")[1], "utf8")), null);
  assert.deepEqual(runtimeRelease(readFileSync(join(dir, "engine/city.js"), "utf8")), { repo: "githubnext/repotown", tag: "v1.2.3" });

  const manifest = JSON.parse(readFileSync(join(dir, MANIFEST), "utf8"));
  assert.equal(manifest.version, "1.2.3");
  assert.deepEqual(manifest.files.map(file => file.path), RUNTIME_FILES.map(([path]) => path));
  for (const [path, source] of RUNTIME_FILES) {
    const data = readFileSync(join(dir, path));
    const expected = path === "engine/city.js" ? Buffer.from(stampRuntime(readFileSync(source, "utf8"), "v1.2.3")) : readFileSync(source);
    assert.deepEqual(data, expected, path);
    assert.deepEqual(manifest.files.find(file => file.path === path), { path, size: data.length, sha256: sha256(data) });
  }
  const { startPreview } = await import(pathToFileURL(join(dir, "serve.mjs")));
  const { server, url, room } = await startPreview({ cwd: dir, port: 0, room: { host: "127.0.0.1", port: 0 } });
  t.after(() => server.close());
  assert.match(await (await fetch(url)).text(), /src="engine\/city\.js"/);
  assert.equal((await fetch(room.join)).status, 200);
});

test("is reproducible and checksummed in sha256sum format", () => {
  const a = buildRuntimeBundle("v0.0.4", { mtime: 1700000000 });
  const b = buildRuntimeBundle("v0.0.4", { mtime: 1700000000 });
  assert.deepEqual(a.archive, b.archive);
  assert.equal(a.checksums, `${sha256(a.archive)}  repotown-runtime-v0.0.4.tar.gz\n`);
});

test("rejects tags that are not stable semantic versions", () => {
  for (const tag of ["1.2.3", "v1.2", "v1.2.3-rc.1", "v01.2.3"]) {
    assert.throws(() => buildRuntimeBundle(tag), /vMAJOR\.MINOR\.PATCH/);
  }
});
