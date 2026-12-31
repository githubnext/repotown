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
import { discoverPlaybooks } from "../../src/server/playbooks.mjs";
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
  "references/deliberation.md",
  "references/deliberation-policies.md",
  "references/design.md",
  "references/statebyte.md",
  "references/hosted-auth-spec.md",
  "references/playbooks.md",
  "references/reflection.md",
  "references/room.md",
  "references/runtime.md",
  "references/shaders.md",
  "references/soc2.md",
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
  const expected = [...new Set([...PUBLIC_FILES, ...cracktroFiles, "LICENSE"])].sort();
  const staged = walk(site);
  assert.deepEqual(staged, expected);
  const printables = readFileSync(join(site, "printables.js"), "utf8");
  for (const [, dependency] of printables.matchAll(/^import .+ from "\.\/([^"]+)"/gm)) {
    assert.ok(staged.includes(dependency), `Printables import ${dependency} must be staged`);
  }
  assert.ok(cracktroFiles.includes("cracktro/index.html"), "Cracktro deck is staged");
  assert.ok(!expected.some(file => file.endsWith(".d.ts") || file.endsWith("README.md")), "non-runtime Cracktro files are excluded");
  for (const file of [...PUBLIC_FILES, ...cracktroFiles]) {
    assert.deepEqual(readFileSync(join(site, file)), readFileSync(new URL(`../../public/${file}`, import.meta.url)), file);
  }
  const root = new URL("https://githubnext.github.io/repotown/");
  assert.ok(PUBLIC_FILES.includes("favicon.svg"));
  for (const file of ["index.html", "engine/fictional.html"]) {
    const html = readFileSync(join(site, file), "utf8");
    const link = html.match(/<link rel="icon" href="([^"]+)" type="image\/svg\+xml">/);
    assert.ok(link, `${file} declares a favicon`);
    assert.equal(new URL(link[1], new URL(file, root)).href, new URL("favicon.svg", root).href);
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
  const benchmark = JSON.parse(execFileSync(process.execPath, ["scripts/study.mjs", "calibrate", "benchmark"],
    { cwd: dir, encoding: "utf8" }));
  assert.ok(benchmark.validation.length > 0);
  if (process.platform !== "win32") {
    const cliEnv = { ...process.env, PATH: `${dirname(process.execPath)}:${process.env.PATH ?? ""}` };
    for (const subArgs of [
      ["studies", "twin", "demo"],
      ["studies", "pilot", "audit"],
      ["studies", "research", "example"],
    ]) {
      const adv = spawnSync(join(dir, "repotown"), subArgs, { cwd: dir, env: cliEnv, encoding: "utf8" });
      assert.equal(adv.status, 0, `${subArgs.join(" ")}: ${adv.stderr}`);
      assert.ok(JSON.parse(adv.stdout.trim()), `${subArgs.join(" ")} emits valid JSON`);
    }
  }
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
  const svg = await fetch(new URL("favicon.svg", url));
  assert.equal(svg.status, 200);
  assert.equal(svg.headers.get("content-type"), "image/svg+xml");
  const { default: city } = await import(pathToFileURL(join(dir, "public/engine/city.js")).href);
  assert.deepEqual(city.release, { repo: "githubnext/repotown", tag: "v1.2.3" });
  assert.ok(Object.isFrozen(city.release));
  assert.equal(city.createWorld({}).game.id, "town");
  const repository = await city.createWorld({ branch: { files: [{ path: "notes", content: "packaged" }] } }).gitRepository();
  assert.equal(await repository.read("notes"), "packaged");
  const script = await fetch(new URL("engine/city.js", url));
  assert.deepEqual(runtimeRelease(await script.text()), { repo: "githubnext/repotown", tag: "v1.2.3" });
  assert.equal((await fetch(new URL("src/engine/index.js", url))).status, 404);
  assert.equal((await fetch(room.join)).status, 200);
});

test("the packaged Copilot plugin opens its stamped game and fits the session checkout without build tools", async t => {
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
  assert.ok(!files.includes("scripts/build.mjs"));
  assert.ok(!files.some(path => /^(test|node_modules|\.github\/(?:copilot|workflows))\//.test(path)));

  const checkout = join(workspace, "checkout");
  execFileSync("git", ["init", "-q", checkout]);
  execFileSync("git", ["remote", "add", "origin", "git@github.com:octo/current.git"], { cwd: checkout });
  mkdirSync(join(checkout, "subdir"));
  const books = join(checkout, ".repotown", "playbooks");
  mkdirSync(books, { recursive: true });
  writeFileSync(join(books, "fit.town.review.json"), '{"local":true}');
  const ago = days => new Date(Date.now() - days * 86400000).toISOString();
  const pulls = [20, 9, 3].map((days, i) => ({ number: i + 1, createdAt: ago(days),
    reviews: [{ state: "APPROVED", submittedAt: ago(days - .5) }] }));
  writeFileSync(join(workspace, "gh"), `#!/bin/sh
case "$*" in
  "repo view octo/current "*) echo '{"nameWithOwner":"octo/current"}' ;;
  "api user "*) echo octocat ;;
  "api rate_limit "*) echo 500 ;;
  "api repos/octo/current/issues?"*)
    echo scan >> scans
    printf 'HTTP/2 200 OK\\r\\nX-RateLimit-Remaining: 500\\r\\n\\r\\n'
    echo '[{"number":1,"created_at":"${ago(9)}","state":"open","pull":true,"user":{"id":123456789,"type":"User","login":"octocat"}}]' ;;
  "api repos/octo/current/pulls/1 "*) printf 'HTTP/2 200 OK\\r\\nX-RateLimit-Remaining: 499\\r\\n\\r\\n{"additions":20,"deletions":5,"merged_at":null,"closed_at":null}\\n' ;;
  "api repos/octo/current/issues/1/comments?"* | "api repos/octo/current/pulls/1/reviews?"* | "api repos/octo/current/pulls/1/comments?"*)
    printf 'HTTP/2 200 OK\\r\\nX-RateLimit-Remaining: 498\\r\\n\\r\\n[]\\n' ;;
  "pr list --repo=octo/current "*"--json=number,createdAt,reviews "*) echo '${JSON.stringify(pulls)}' ;;
  "issue list --repo=octo/current "*"--json=createdAt "*) echo '${JSON.stringify([ago(9), ago(3)])}' ;;
  *) echo '[]' ;;
esac
`, { mode: 0o755 });

  // Supply only the host API, outside the package, and activate the real extension in a fresh process.
  const sdk = join(workspace, "node_modules/@microsoft/copilot-sdk");
  mkdirSync(sdk, { recursive: true });
  writeFileSync(join(sdk, "package.json"), JSON.stringify({ exports: { "./extension": "./host.mjs" } }));
  writeFileSync(join(sdk, "host.mjs"), `
    import assert from "node:assert/strict";
    import { existsSync, readdirSync } from "node:fs";
    import { resolve } from "node:path";
    import { setTimeout as delay } from "node:timers/promises";
    export const createCanvas = definition => definition;
    export async function joinSession({ canvases }) {
      const [canvas] = canvases.definitions;
      const { url } = await canvas.open({ instanceId: "packaged" });
      const page = await fetch(url);
      const settings = await fetch(new URL("preview.json", url));
      const { meta } = await settings.json();
      if (!page.ok || !settings.ok || !Object.hasOwn(meta, "repotown-copilot-canvas") || meta["repotown-live"])
        throw new Error("Canvas failed to open");
      const session = { workingDirectory: resolve("checkout/subdir") };
      const plain = await canvas.open({ instanceId: "plain", session, input: { testPage: true } });
      const html = await fetch(plain.url);
      if (!html.ok || (await html.text()).includes("<script")) throw new Error("Expected a static test page");
      assert.ok(!existsSync("checkout/.repotown/playbooks/.fit"));
      const live = new URL((await canvas.open({ instanceId: "live", session })).url);
      assert.equal(live.hash, "");
      assert.equal((await (await fetch(new URL("preview.json", live))).json()).meta["repotown-live"], "true");
      const launch = await fetch(new URL("/_repotown/canvas/launch", live), { method: "POST", headers: {
        origin: live.origin, "X-RepoTown-View": "live", authorization: "Bearer " + live.searchParams.get("canvas-launch"),
      } });
      const keys = await launch.json();
      assert.ok(keys.city && keys.clover && !live.href.includes(keys.city));
      const catalog = await fetch(new URL(".repotown/clover", live), { headers: { authorization: "Bearer " + keys.clover } });
      assert.equal((await catalog.json()).repo, "octo/current");
      const state = await fetch(new URL(".repotown/city/api/state", live), { headers: { authorization: "Bearer " + keys.city } });
      assert.partialDeepStrictEqual(await state.json(), { repo: "octo/current", mode: "write", data: { name: "octo/current" } });
      await canvas.onClose({ instanceId: "live" });
      const dir = resolve("checkout/.repotown/playbooks/.fit");
      const fitted = () => existsSync(dir) && readdirSync(dir).some(file => file.endsWith(".json"));
      for (let i = 0; i < 600 && !fitted(); i++) await delay(100);
      assert.ok(fitted(), "Packaged Canvas did not finish the first-open fit");
      const quiet = await canvas.open({ instanceId: "quiet", input: { iframe: true, diagnostics: false } });
      const wrapper = await fetch(quiet.url);
      if (!wrapper.ok || !(await wrapper.text()).includes("iframe")) throw new Error("Canvas wrapper failed to open");
      const engine = await fetch(new URL("engine/city.js", url));
      process.stdout.write(await engine.text(), () => process.exit(0));
    }
  `);
  const game = spawnSync(process.execPath, [join(dir, extension, "extension.mjs")],
    { cwd: workspace, env: { ...process.env, PATH: `${workspace}:${process.env.PATH}`, GH_HOST: "github.com", REPO: "other/unrelated" },
      encoding: "utf8", stdio: "pipe", timeout: 70000 });
  assert.equal(game.status, 0, game.error?.message ?? game.stderr);
  assert.match(game.stderr, /HTTP \[packaged\] GET \/: 200/);
  assert.match(game.stderr, /HTTP \[plain\] GET \/_repotown\/test\.html: 200/);
  assert.doesNotMatch(game.stderr, /HTTP \[quiet\]/);
  assert.equal(readFileSync(join(workspace, "scans"), "utf8"), "scan\n");
  const archive = join(books, ".fit", readdirSync(join(books, ".fit")).find(name => name.endsWith(".json")));
  const report = readFileSync(archive, "utf8");
  assert.doesNotMatch(report, /123456789/);
  const fit = JSON.parse(report);
  assert.equal(fit.repository, "github.com/octo/current");
  assert.deepEqual(fit.objectives.review.targets.development, { count: 1, rates: [0, 1, 1] });
  assert.equal(fit.objectives.createIssue.targets.development.count, 5);
  assert.equal(fit.objectives.createIssue.targets.holdout.count, 2);
  assert.deepEqual(fit.npcSelectors.map(n => n.id), fit.design.settings.town.npcs.map(n => n.id));
  assert.ok(fit.npcSelectors.some(n => n.model?.weights.length) && fit.policy.weights.length);
  assert.deepEqual(fit.installed, ["fit.town.createIssue"]);
  assert.deepEqual((await discoverPlaybooks(checkout)).manifests.map(book => book.id), fit.installed);
  assert.equal(readFileSync(join(books, "fit.town.review.json"), "utf8"), '{"local":true}');
  const { fitCheckout } = await import(pathToFileURL(join(dir, extension, "fit.mjs")).href);
  const reopen = () => fitCheckout({ root: checkout, repo: "Octo/Current" }, { env: { GH_HOST: "github.com" }, run: assert.fail });
  assert.match(await reopen(), /Reusing/);
  writeFileSync(archive, "{}");
  await assert.rejects(reopen(), /Invalid NPC fit report/);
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
