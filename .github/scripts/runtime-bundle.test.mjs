import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { runtimeRelease, stampRuntime } from "../../scripts/release.mjs";
import { checkRuntimeJSON } from "../../scripts/runtime-files.mjs";
import { PUBLIC_FILES } from "../../src/runtime/serve.mjs";
import { buildPluginBundle, buildRuntimeBundle, MANIFEST, RUNTIME_FILES, tar } from "./runtime-bundle.mjs";

const sha256 = data => createHash("sha256").update(data).digest("hex");
const walk = dir => readdirSync(dir, { withFileTypes: true, recursive: true })
  .filter(entry => entry.isFile())
  .map(entry => relative(dir, join(entry.parentPath, entry.name)))
  .sort();
const markdownLinks = text => {
  const prose = text.replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[ \t]*$/gm, "")
    .replace(/(`+)([^\n]*?)\1/g, "");
  return [...prose.matchAll(/\]\(([^)\s]+)\)/g)].map(([, href]) => href);
};

const designReferences = [
  "references/branding.md",
  "references/city-server-spec.md",
  "references/city.md",
  "references/copilot-sdk-commands.md",
  "references/cracktro.md",
  "references/design.md",
  "references/statebyte.md",
  "references/hosted-auth-spec.md",
  "references/playbooks.md",
  "references/reflection.md",
  "references/room.md",
  "references/runtime.md",
  "references/townbyte-spec.md",
];

test("Pages stages only public game files and the license in a fresh directory", t => {
  const dir = mkdtempSync(join(tmpdir(), "repotown-pages-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const site = join(dir, "site");
  const script = fileURLToPath(new URL("./pages.mjs", import.meta.url));
  const stage = () => execFileSync(process.execPath, [script, site], { stdio: "pipe" });
  stage();
  const cracktroDir = fileURLToPath(new URL("../../public/cracktro", import.meta.url));
  const cracktroFiles = walk(cracktroDir)
    .filter(file => !file.endsWith(".d.ts") && !file.endsWith("README.md"))
    .map(file => `cracktro/${file}`);
  const expected = [...PUBLIC_FILES, ...cracktroFiles, "LICENSE"].sort();
  assert.deepEqual(walk(site), expected);
  assert.ok(cracktroFiles.includes("cracktro/index.html"), "Cracktro deck is staged");
  assert.ok(!expected.some(file => file.endsWith(".d.ts") || file.endsWith("README.md")), "non-runtime Cracktro files are excluded");
  for (const file of [...PUBLIC_FILES, ...cracktroFiles]) {
    assert.deepEqual(readFileSync(join(site, file)), readFileSync(new URL(`../../public/${file}`, import.meta.url)), file);
  }
  const root = new URL("https://githubnext.github.io/repotown/");
  const clover = "engine/assets/avatars/clover.jpg";
  assert.ok(PUBLIC_FILES.includes(clover));
  for (const file of ["index.html", "engine/fictional.html"]) {
    const html = readFileSync(join(site, file), "utf8");
    const link = html.match(/<link rel="icon" href="([^"]+)">/);
    assert.ok(link, `${file} declares a favicon`);
    assert.equal(new URL(link[1], new URL(file, root)).href, new URL(clover, root).href);
  }
  const icon = readFileSync(join(site, "favicon.ico"));
  assert.equal(icon.readUInt32LE(0), 0x00010000, "the staged favicon has an ICO header");
  assert.throws(stage, /EEXIST/);
});

test("build validation rejects missing server and browser JSON modules and stale copies", () => {
  const server = "src/engine/ui/hud.json", browser = "public/engine/modules/ui/hud.json";
  for (const missing of [server, browser]) {
    assert.throws(() => checkRuntimeJSON(RUNTIME_FILES.filter(([path]) => path !== missing)),
      { message: `Runtime package is missing ${missing}` });
  }
  const stale = RUNTIME_FILES.map(([path, source]) => [path, path === browser ? join(dirname(source), "extension.schema.json") : source]);
  assert.throws(() => checkRuntimeJSON(stale), /stale public\/engine\/modules\/ui\/hud\.json/);
});

test("the released game runs from its archive, matching sources and the manifest", async t => {
  const bundle = buildRuntimeBundle("v1.2.3");
  const dir = mkdtempSync(join(tmpdir(), "repotown-runtime-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  execFileSync("tar", ["-xzf", "-", "-C", dir], { input: bundle.archive });

  const expected = [...RUNTIME_FILES.map(([path]) => path), MANIFEST].sort();
  assert.deepEqual(walk(dir), expected);
  assert.ok(!expected.some(path => path.startsWith("test/") || path === "public/examples/game.js"));
  for (const path of ["SKILL.md", ...designReferences]) {
    assert.ok(expected.includes(`skills/repotown/${path}`), path);
  }
  for (const path of ["public/index.html", "public/preview.json", "public/play.js", "public/engine/city.js", "public/engine/room.js",
    "src/server/hosted-login.html", "src/server/hosted-login.js", "src/server/device-login.js",
    "public/engine/assets/avatars/mona.jpg", "public/engine/assets/avatars/ducky.jpg", "public/engine/assets/avatars/clover.jpg", "LICENSE"]) {
    assert.ok(expected.includes(path), path);
  }

  assert.equal(runtimeRelease(readFileSync(new URL("../../public/engine/city.js", import.meta.url), "utf8")), null);
  assert.deepEqual(runtimeRelease(readFileSync(join(dir, "public/engine/city.js"), "utf8")), { repo: "githubnext/repotown", tag: "v1.2.3" });

  const manifest = JSON.parse(readFileSync(join(dir, MANIFEST), "utf8"));
  assert.equal(manifest.version, "1.2.3");
  assert.deepEqual(manifest.files.map(file => file.path), RUNTIME_FILES.map(([path]) => path));
  for (const [path, source] of RUNTIME_FILES) {
    const data = readFileSync(join(dir, path));
    if (path === "package.json") {
      const pkg = JSON.parse(data.toString("utf8"));
      assert.equal(pkg.devDependencies, undefined);
      assert.equal(pkg.scripts.prestart, undefined);
    } else {
      const expected = path === "public/engine/city.js" ? Buffer.from(stampRuntime(readFileSync(source, "utf8"), "v1.2.3")) : readFileSync(source);
      assert.deepEqual(data, expected, path);
    }
    assert.deepEqual(manifest.files.find(file => file.path === path), { path, size: data.length, sha256: sha256(data) });
  }
  const help = command => execFileSync("npm", ["run", "--silent", command, "--", "--help"], { cwd: dir, encoding: "utf8" });
  assert.match(help("serve"), /^Usage: node src\/runtime\/serve\.mjs /);
  assert.match(help("diagnose"), /^Usage: node src\/runtime\/diagnose\.mjs .*city .*query/);
  const checked = execFileSync(process.execPath, ["skills/repotown/scripts/statebyte.mjs", "skills/repotown/references/statebyte.md"],
    { cwd: dir, encoding: "utf8" });
  assert.match(checked, /configurations/);
  const machines = JSON.parse(execFileSync("npm", ["run", "--silent", "statebyte", "--", "--json"], { cwd: dir, encoding: "utf8" }));
  for (const name of ["DeveloperTask", "DeveloperCoding", "AgentSession", "AgentCoding"]) {
    assert.ok(machines.some(m => m.name === name && m.ok), name);
  }
  const { startPreview } = await import(pathToFileURL(join(dir, "src/runtime/serve.mjs")).href);
  const { server, url, room } = await startPreview({ cwd: dir, port: 0, room: { host: "127.0.0.1", port: 0 } });
  t.after(() => server.close());
  assert.match(await (await fetch(url)).text(), /<script type="module" src="play\.js">/);
  const icon = await fetch(new URL("favicon.ico", url));
  assert.equal(icon.status, 200);
  assert.equal(icon.headers.get("content-type"), "image/vnd.microsoft.icon");
  const { default: city } = await import(pathToFileURL(join(dir, "public/engine/city.js")).href);
  assert.deepEqual(city.release, { repo: "githubnext/repotown", tag: "v1.2.3" });
  assert.ok(Object.isFrozen(city.release));
  assert.equal(city.createWorld({}).game.id, "town");
  const script = await fetch(new URL("engine/city.js", url));
  assert.deepEqual(runtimeRelease(await script.text()), { repo: "githubnext/repotown", tag: "v1.2.3" });
  assert.equal((await fetch(new URL("src/engine/index.js", url))).status, 404);
  assert.equal((await fetch(room.join)).status, 200);
});

test("the packaged Copilot plugin opens its stamped game without a checkout or build tools", t => {
  const workspace = mkdtempSync(join(tmpdir(), "repotown-plugin-"));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  const dir = join(workspace, "plugin");
  mkdirSync(dir);
  const bundle = buildPluginBundle("v1.2.3");
  execFileSync("tar", ["-xzf", "-", "-C", dir], { input: bundle.archive });
  const read = path => JSON.parse(readFileSync(join(dir, path), "utf8"));
  const plugin = read("plugin.json"), catalog = read(".github/plugin/marketplace.json");
  assert.equal(plugin.version, "1.2.3");
  assert.partialDeepStrictEqual(catalog.plugins, [{ name: plugin.name, version: plugin.version, source: "." }]);
  const extension = `com.github.copilot/extensions/${plugin.name}`;
  const [canvas] = read(`${extension}/extension.json`).canvases;
  assert.equal(canvas.id, plugin.name);
  assert.equal(plugin.extensions["com.github.copilot"].logo, `${extension}/${canvas.icon}`);
  assert.ok(readFileSync(join(dir, extension, canvas.icon)).length);
  assert.ok(readFileSync(join(dir, "skills", plugin.name, "SKILL.md")).length);
  const files = walk(dir);
  assert.ok(!files.some(path => /^(scripts|test|node_modules|\.github\/(?:copilot|workflows))\//.test(path)));

  // Supply only the host API, outside the package, and activate the real extension in a fresh process.
  const sdk = join(workspace, "node_modules/@microsoft/copilot-sdk");
  mkdirSync(sdk, { recursive: true });
  writeFileSync(join(sdk, "package.json"), JSON.stringify({ exports: { "./extension": "./host.mjs" } }));
  writeFileSync(join(sdk, "host.mjs"), `
    export const createCanvas = definition => definition;
    export async function joinSession({ canvases }) {
      const [canvas] = canvases.definitions;
      const { url } = await canvas.open({ instanceId: "packaged" });
      const page = await fetch(url);
      const settings = await fetch(new URL("preview.json", url));
      if (!page.ok || !settings.ok || !Object.hasOwn((await settings.json()).meta, "repotown-copilot-canvas"))
        throw new Error("Canvas failed to open");
      const plain = await canvas.open({ instanceId: "plain", input: { testPage: true } });
      const html = await fetch(plain.url);
      if (!html.ok || (await html.text()).includes("<script")) throw new Error("Expected a static test page");
      const quiet = await canvas.open({ instanceId: "quiet", input: { iframe: true, diagnostics: false } });
      const wrapper = await fetch(quiet.url);
      if (!wrapper.ok || !(await wrapper.text()).includes("iframe")) throw new Error("Canvas wrapper failed to open");
      const engine = await fetch(new URL("engine/city.js", url));
      process.stdout.write(await engine.text(), () => process.exit(0));
    }
  `);
  const game = spawnSync(process.execPath, [join(dir, extension, "extension.mjs")],
    { cwd: workspace, encoding: "utf8", stdio: "pipe", timeout: 15000 });
  assert.equal(game.status, 0, game.error?.message ?? game.stderr);
  assert.match(game.stderr, /HTTP \[packaged\] GET \/: 200/);
  assert.match(game.stderr, /HTTP \[plain\] GET \/_repotown\/test\.html: 200/);
  assert.doesNotMatch(game.stderr, /HTTP \[quiet\]/);
  assert.deepEqual(runtimeRelease(game.stdout), { repo: "githubnext/repotown", tag: "v1.2.3" });
  assert.deepEqual(walk(dir), files);
  for (const file of bundle.manifest.files) assert.equal(sha256(readFileSync(join(dir, file.path))), file.sha256, file.path);
});

test("release bundles are reproducible and checksummed in sha256sum format", () => {
  for (const [name, build] of Object.entries({ runtime: buildRuntimeBundle, "copilot-plugin": buildPluginBundle })) {
    const a = build("v0.0.4", { mtime: 1700000000 });
    const b = build("v0.0.4", { mtime: 1700000000 });
    assert.deepEqual(a.archive, b.archive);
    assert.equal(a.checksums, `${sha256(a.archive)}  repotown-${name}-v0.0.4.tar.gz\n`);
  }
});

test("rejects tags that are not stable semantic versions", () => {
  for (const tag of ["1.2.3", "v1.2", "v1.2.3-rc.1", "v01.2.3"]) {
    assert.throws(() => buildRuntimeBundle(tag), /vMAJOR\.MINOR\.PATCH/);
  }
});

test("skill link discovery ignores Markdown examples in code", () => {
  assert.deepEqual(markdownLinks("[guide](guide.md) `![caption](url)`\n```md\n[example](missing.md)\n```\n[section](#heading)"),
    ["guide.md", "#heading"]);
});

test("all game designer guidance and its local links stay inside the copied skill", t => {
  const workspace = mkdtempSync(join(tmpdir(), "repotown-skill-docs-"));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  const skill = join(workspace, "repotown");
  cpSync(new URL("../../skills/repotown/", import.meta.url), skill, { recursive: true });

  for (const path of ["SKILL.md", ...designReferences]) {
    const file = join(skill, path);
    const text = readFileSync(file, "utf8");
    assert.ok(text.trim(), path);
    for (const href of markdownLinks(text)) {
      if (URL.canParse(href)) continue;
      const [local, anchor] = href.split("#");
      const target = local ? resolve(dirname(file), local) : file;
      const rel = relative(skill, target);
      assert.ok(!rel.startsWith("..") && !isAbsolute(rel), `${path}: ${href} leaves the skill`);
      const content = readFileSync(target, "utf8");
      if (anchor) {
        const headings = [...content.matchAll(/^#{1,6} (.+)$/gm)]
          .map(([, heading]) => heading.toLowerCase().replace(/[^a-z0-9 _-]/g, "").replaceAll(" ", "-"));
        assert.ok(headings.includes(anchor), `${path}: ${href} has no matching heading`);
      }
    }
  }
});

test("the copied skill downloads only the selected release and rejects a corrupt archive before extraction", t => {
  const workspace = mkdtempSync(join(tmpdir(), "repotown-skill-"));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  const skill = join(workspace, ".agents/skills/repotown");
  cpSync(new URL("../../skills/repotown/", import.meta.url), skill, { recursive: true });

  const bin = join(workspace, "bin");
  const assets = join(workspace, "assets");
  const downloads = join(workspace, "tmp");
  for (const dir of [bin, assets, downloads]) mkdirSync(dir);
  const name = "repotown-runtime-v1.2.3.tar.gz";
  const serve = "console.log('ready from the copied skill');\n";
  const archive = gzipSync(tar([["src/runtime/serve.mjs", Buffer.from(serve)]]));
  writeFileSync(join(assets, name), archive);
  writeFileSync(join(assets, "SHA256SUMS"), `${sha256(archive)}  ${name}\n`);
  writeFileSync(join(bin, "gh"), `#!/bin/sh
set -eu
case "$*" in
  "release view --repo githubnext/repotown --json tagName --jq .tagName")
    printf '%s\\n' v1.2.3 ;;
  "release download v1.2.3 --repo githubnext/repotown --pattern ${name} --pattern SHA256SUMS")
    cp "$FIXTURE_ASSETS/${name}" "$FIXTURE_ASSETS/SHA256SUMS" .
    printf '%s\\n' 'Downloaded assets' ;;
  *) exit 1 ;;
esac
`, { mode: 0o755 });

  const fetchRuntime = () => spawnSync(process.execPath, [join(skill, "scripts/fetch-runtime.mjs")], {
    cwd: workspace,
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, TMPDIR: downloads, FIXTURE_ASSETS: assets },
    encoding: "utf8",
  });
  const result = fetchRuntime();
  assert.equal(result.status, 0, result.stderr);
  const runtime = result.stdout.trim();
  assert.deepEqual(walk(runtime), ["src/runtime/serve.mjs"]);
  assert.equal(readFileSync(join(runtime, "src/runtime/serve.mjs"), "utf8"), serve);
  assert.match(result.stderr, /Downloaded assets/);
  const before = readdirSync(downloads);

  writeFileSync(join(assets, name), "not a tar archive");
  const corrupt = fetchRuntime();
  assert.notEqual(corrupt.status, 0);
  assert.equal(corrupt.stdout, "");
  assert.match(corrupt.stderr, /SHA-256 mismatch for repotown-runtime-v1\.2\.3\.tar\.gz/);
  assert.deepEqual(readdirSync(downloads), before, "no partial runtime is left behind");
});
