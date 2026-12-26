import { test } from "node:test";
import assert from "node:assert/strict";
import { request } from "node:http";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseCLI, startPreview } from "../src/runtime/serve.mjs";
import { tcpAddress } from "./address.mjs";
import { modelInventory } from "../src/server/models.mjs";
import { discoverPlaybooks, PLAYBOOKS_PATH } from "../src/server/playbooks.mjs";
import { STARTERS } from "../src/engine/playbooks/manifest.js";
import { PAGES_PREVIEW_CSP, PAGES_PREVIEW_FEATURES } from "../src/pages-preview.js";

test("the private launch catalog snapshots only bounded, valid playbooks from the launching checkout", async t => {
  const root = await mkdtemp(join(tmpdir(), "repotown-playbooks-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = join(root, ".repotown", "playbooks");
  await mkdir(dir, { recursive: true });
  const book = id => JSON.stringify({ ...STARTERS[0], id });
  for (const [name, content] of Object.entries({
    "z.json": book("last"), "a.json": book("first"), "bad.json": "not JSON", "hidden.js": book("ignore"),
    "one.json": book("duplicate"), "two.json": book("duplicate"), "big.json": " ".repeat(32769),
  })) await writeFile(join(dir, name), content);
  await symlink(join(dir, "a.json"), join(dir, "linked.json"));
  const outside = await preview(t, { cwd: root });
  assert.equal((await get(outside.url, PLAYBOOKS_PATH)).status, 404);
  execFileSync("git", ["init", "-q"], { cwd: root });
  const { url, modelsUrl } = await preview(t, { cwd: dir });
  const key = new URLSearchParams(new URL(modelsUrl).hash.slice(1)).get("playbooks");
  const html = (await get(url, "/")).body;
  assert.ok(key && !html.includes(key) && !html.includes("simulation.queries"));
  const settings = await get(url, "/preview.json");
  assert.equal(JSON.parse(settings.body).meta["repotown-playbooks"], PLAYBOOKS_PATH);
  assert.ok(!settings.body.includes(key) && !settings.body.includes("simulation.queries"));
  const headers = { authorization: `Bearer ${key}` };
  assert.equal((await get(url, PLAYBOOKS_PATH)).status, 401);
  assert.equal((await get(url, PLAYBOOKS_PATH, { headers: { ...headers, forwarded: "for=127.0.0.1" } })).status, 403);
  assert.equal((await get(url, PLAYBOOKS_PATH, { headers: { ...headers, origin: "https://example.org" } })).status, 403);
  assert.equal((await get(url, PLAYBOOKS_PATH, { method: "POST", headers })).status, 405);
  await writeFile(join(dir, "a.json"), book("changed"));
  const response = await get(url, PLAYBOOKS_PATH, { headers });
  assert.equal(response.headers["cache-control"], "no-store");
  const result = JSON.parse(response.body);
  assert.deepEqual(result.manifests.map(m => m.id), ["first", "last"]);
  assert.deepEqual(result.diagnostics.map(s => s.split(":")[0]).sort(), ["bad.json", "big.json", "linked.json", "one.json", "two.json"]);
  assert.ok(!response.body.includes(root));
  const room = await preview(t, { cwd: root, room: { host: "127.0.0.1", port: 0 } });
  assert.equal((await get(room.url, PLAYBOOKS_PATH, { headers })).status, 404);
  await rename(dir, join(root, "elsewhere"));
  await symlink(join(root, "elsewhere"), dir, "junction");
  const linked = await discoverPlaybooks(root);
  assert.deepEqual(linked.manifests, []);
  assert.match(linked.diagnostics[0], /regular directory/);
});

test("model discovery deduplicates local inventory and aliases, caches calls and retries failures", async () => {
  const calls = [];
  let broken = true;
  const load = modelInventory({ run: async args => {
    calls.push(args);
    if (broken) throw new Error("gh-aw unavailable");
    return JSON.stringify({ catalog: [{ provider: "copilot", model: "gpt-5" }], observed: [{ provider: "copilot", model: "gpt-5", sources: "/private/path" }],
      aliases: [{ alias: "agent" }, { alias: "bad\nmodel" }, { alias: "router/fast" }] });
  } });
  await assert.rejects(load(), /gh-aw unavailable/);
  broken = false;
  const [a, b] = await Promise.all([load(), load()]);
  assert.deepEqual(a, { models: ["agent", "copilot/gpt-5"] });
  assert.equal(a, b);
  assert.equal(await load(), a);
  assert.deepEqual(calls, Array(2).fill(["aw", "models", "--json", "--refresh-observed=false"]));
});

test("model discovery requires the local model key and a direct same-origin request", async t => {
  const { url, modelsUrl } = await preview(t, { cwd: tmpdir(), env: { PATH: "" } });
  const key = new URLSearchParams(new URL(modelsUrl).hash.slice(1)).get("models");
  const html = await (await fetch(url)).text();
  assert.ok(key && !html.includes(key));
  const settings = await get(url, "/preview.json");
  assert.equal(JSON.parse(settings.body).meta["repotown-models"], "/.repotown/models");
  assert.ok(!settings.body.includes(key));
  const authorization = `Bearer ${key}`;
  assert.equal((await get(url, "/.repotown/models")).status, 401);
  assert.equal((await get(url, "/.repotown/models", { headers: { authorization, forwarded: "for=127.0.0.1" } })).status, 403);
  assert.equal((await get(url, "/.repotown/models", { method: "POST" })).status, 405);
  assert.equal((await get(url, "/.repotown/models", { headers: { origin: "https://evil.example" } })).status, 403);
  assert.equal((await get(url, "/.repotown/models", { headers: { "sec-fetch-site": "cross-site" } })).status, 403);
  const room = await preview(t, { cwd: tmpdir(), room: { host: "127.0.0.1", port: 0 } });
  assert.doesNotMatch((await get(room.url, "/preview.json")).body, /repotown-models/);
  assert.equal((await fetch(new URL("/.repotown/models", room.url))).status, 404);
  const response = await fetch(new URL("/.repotown/models", url), { headers: { authorization } });
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /use a router block/);
});

test("the Pages preview document is sandboxed, permissionless and matches its static policy", async t => {
  const { url } = await preview(t, {});
  const response = await get(url, "/pages-preview.html");
  assert.equal(response.status, 200);
  const csp = response.headers["content-security-policy"];
  assert.equal(csp, PAGES_PREVIEW_CSP);
  assert.match(csp, /^sandbox allow-scripts;/);
  assert.doesNotMatch(csp, /allow-same-origin|allow-popups|allow-top-navigation|allow-forms|unsafe-eval/);
  // Static hosts only get the meta tag, so it must carry the same fetch restrictions.
  const meta = response.body.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  assert.equal(`sandbox allow-scripts; ${meta}`, PAGES_PREVIEW_CSP);
  assert.equal(response.headers["permissions-policy"], PAGES_PREVIEW_FEATURES.map(feature => `${feature}=()`).join(", "));
  assert.partialDeepStrictEqual(response.headers, {
    "referrer-policy": "no-referrer", "x-content-type-options": "nosniff", "cross-origin-resource-policy": "same-origin",
  });
  assert.equal((await get(url, "/pages.html")).headers["content-security-policy"], undefined);
});

test("--city serves a standalone simulation from any working directory", async t => {
  const { url } = await preview(t, { ...parseCLI(["--city"]), cwd: tmpdir() });
  const html = await (await fetch(url)).text();
  assert.match(html, /Capture City trace/);
  assert.doesNotMatch(html, /runtime\.js|room\.js|(?:src|href)="https?:\/\//);
  for (const path of [".git/config", "src/runtime/serve.mjs", "src/runtime/diagnose.mjs", "engine/runtime.js", "examples/game.js", "test/fixtures/game.js"]) {
    assert.equal((await fetch(new URL(path, url))).status, 404);
  }
  for (const path of ["play.js", "title-tour.js", "levels.js", "mona.js", "engine/city.js", "engine/modules/index.js", "engine/modules/net/worker.js", "engine/debug.js", "examples/index.js", "examples/history.json",
    "engine/assets/avatars/mona.jpg", "engine/assets/avatars/ducky.jpg", "engine/assets/avatars/waypoint.jpg", "engine/assets/avatars/tusk.jpg",
    "engine/assets/avatars/pip.jpg", "engine/assets/avatars/patch.jpg", "engine/assets/avatars/beacon.jpg", "engine/assets/avatars/howl.jpg"]) {
    const response = await fetch(new URL(path, url));
    assert.equal(response.status, 200);
    await response.body.cancel();
  }
  for (const flag of ["--city-read", "--city-write"]) assert.throws(() => parseCLI(["--city", flag]), /--city cannot be combined/);
});

test("tutorial reload is limited to explicit requests on the direct local simulation", async t => {
  const { url } = await preview(t, {});
  const path = "/.repotown/tutorial";
  const headers = { "X-RepoTown-Reload": "page" };
  assert.equal(JSON.parse((await get(url, "/preview.json")).body).meta["repotown-tutorial"], path);
  assert.doesNotMatch((await get(url, "/preview.json", { headers: { forwarded: "for=localhost" } })).body, /repotown-tutorial/);
  assert.equal((await get(url, path, { method: "POST" })).status, 400);
  for (const extra of [{ "x-forwarded-host": "localhost" }, { origin: "https://example.org" }, { "sec-fetch-site": "cross-site" }]) {
    assert.equal((await get(url, path, { method: "POST", headers: { ...headers, ...extra } })).status, 403);
  }
  const room = await preview(t, { room: { host: "127.0.0.1", port: 0 } });
  assert.doesNotMatch((await get(room.url, "/preview.json")).body, /repotown-tutorial/);
  assert.equal((await get(room.url, path)).status, 404);
});

test("city flags pick read or write mode, are single player only and validate the poll interval", () => {
  assert.deepEqual(parseCLI(["--city-read"]).city, { mode: "read", repo: undefined, interval: 30000 });
  assert.deepEqual(parseCLI(["--city-read", "--city-write", "--city-repo", "octo/city", "--city-interval", "10"]).city, { mode: "write", repo: "octo/city", interval: 10000 });
  assert.equal(parseCLI(["--port", "0"]).city, undefined);
  assert.throws(() => parseCLI(["--city-write", "--room"]), /single player only; drop --room/);
  assert.throws(() => parseCLI(["--city-repo", "octo/city"]), /requires --city-read or --city-write/);
  assert.throws(() => parseCLI(["--city-read", "--city-interval", "1"]), /--city-interval/);
});

async function preview(t, options) {
  const result = await startPreview({ ...options, port: 0 });
  t.after(() => new Promise((resolve, reject) => result.server.close(error => error ? reject(error) : resolve())));
  assert.equal(tcpAddress(result.server).address, "127.0.0.1");
  return result;
}

function get(url, path, { method = "GET", headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = request(new URL(url), { path, method, headers }, res => {
      const chunks = [];
      res.on("data", chunk => chunks.push(chunk));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, bytes: Buffer.concat(chunks), body: Buffer.concat(chunks).toString() }));
      res.on("error", reject);
    });
    req.on("error", reject);
    req.end();
  });
}
test("preview captures the City host at startup for live links and the browser picker", async t => {
  const cwd = tmpdir();
  const env = { GITHUB_SERVER_URL: "https://git.example.org:8443/" };
  const run = async args => args[0] === "api" ? "octocat" : args[0] === "repo" ? '{"nameWithOwner":"octo/city"}' : "[]";
  const { url, city } = await preview(t, { cwd, env, city: { repo: "octo/city", run } });
  env.GH_HOST = "octo.ghe.com";
  await city.poll();
  assert.equal(city.state().url, "https://git.example.org:8443/octo/city");
  const page = await fetch(url);
  const html = await page.text();
  assert.equal(Number(page.headers.get("content-length")), Buffer.byteLength(html));
  assert.doesNotMatch(html, /git\.example\.org/);
  assert.equal(JSON.parse((await get(url, "/preview.json")).body).meta["repotown-city-host"], "https://git.example.org:8443");
  const next = await preview(t, { cwd, env });
  assert.equal(JSON.parse((await get(next.url, "/preview.json")).body).meta["repotown-city-host"], "https://octo.ghe.com");
  await assert.rejects(startPreview({ cwd, env: { GITHUB_SERVER_URL: "https://git.example.org/path" } }), /HTTP\(S\) origin/);
});

test("cloud tasks are an explicit presenter capability, never a participant or ordinary write capability", async t => {
  assert.throws(() => parseCLI(["--city-tasks"]), /requires --room/);
  assert.throws(() => parseCLI(["--room", "--city-tasks", "--city-write"]), /single player/);
  const options = parseCLI(["--room", "--room-host", "127.0.0.1", "--room-port", "0", "--city-tasks", "--city-repo", "octo/city"]);
  options.city.run = async args => args[0] === "api" ? "octocat" : args[0] === "repo" ? '{"nameWithOwner":"octo/city"}' : "[]";
  const { url, room, presenter } = await preview(t, { ...options, cwd: tmpdir() });
  const params = new URLSearchParams(new URL(presenter).hash.slice(1));
  assert.equal(params.get("room"), room.room.hostToken);
  assert.equal(params.has("city"), false);
  const base = new URL("/.repotown/city/api/", url);
  const headers = { authorization: `Bearer ${params.get("room")}`, "content-type": "application/json" };
  const state = await (await fetch(`${base}state`, { headers })).json();
  assert.deepEqual(state.tasks, []);
  assert.equal(state.mode, "read");
  const post = { method: "POST", headers: { ...headers, origin: base.origin }, body: "{}" };
  assert.equal((await fetch(`${base}action`, post)).status, 403);
  assert.equal((await fetch(`${base}task`, { ...post, headers: { ...post.headers, authorization: "Bearer participant" } })).status, 401);
  assert.equal((await fetch(`${base}task`, { ...post, headers: { ...post.headers, "x-real-ip": "127.0.0.1" } })).status, 403);
  assert.equal((await fetch(`${base}task`, { ...post, headers: { ...headers, origin: "https://example.com" } })).status, 403);
});

test("the for-real city API rides the loopback preview behind the token in the printed URL", async t => {
  const cwd = tmpdir();
  let time = 0, calls = 0;
  const run = async args => {
    calls++;
    if (args[0] === "api") return "octocat";
    if (args[0] === "repo") return JSON.stringify({ nameWithOwner: "octo/city", url: "https://github.com/octo/city", defaultBranchRef: { name: "main" } });
    return "[]";
  };
  await assert.rejects(startPreview({ cwd, port: 0, room: {}, city: { mode: "read", repo: "octo/city", run } }), /single player only/);
  const { url, city, cityUrl } = await preview(t, { cwd, copilotSdk: true, env: { PATH: "" },
    city: { mode: "read", repo: "octo/city", interval: 60000, run, now: () => time } });
  const keys = new URLSearchParams(new URL(cityUrl).hash.slice(1));
  assert.equal(keys.get("city"), city.token);
  assert.ok(keys.get("models") && keys.get("clover"));
  const auth = { authorization: `Bearer ${city.token}` };
  for (const name of ["clover", "models"]) {
    assert.equal((await get(url, `/.repotown/${name}`, { headers: auth })).status, 401);
    assert.equal((await get(url, "/.repotown/city/api/state", { headers: { authorization: `Bearer ${keys.get(name)}` } })).status, 401);
  }
  assert.equal((await get(url, "/.repotown/city/api/state")).status, 401);
  for (const path of ["state", "issue?id=issue-1", "workflow?id=agent-1"]) {
    for (const headers of [{ origin: "https://example.org" }, { "x-forwarded-for": "127.0.0.1" }, { "sec-fetch-site": "cross-site" }])
      assert.equal((await get(url, `/.repotown/city/api/${path}`, { headers: { ...auth, ...headers } })).status, 403);
  }
  assert.equal(calls, 0, "startup and refused requests must not start polling");
  const res = await get(url, "/.repotown/city/api/state", { headers: auth });
  assert.equal(res.status, 200);
  assert.equal(JSON.parse(res.body).data.name, "octo/city");
  const first = calls;
  assert.ok(first > 0);
  await get(url, "/.repotown/city/api/state", { headers: auth });
  time += 60000;
  assert.equal((await get(url, "/.repotown/city/api/state")).status, 401);
  assert.equal(calls, first);
  await get(url, "/.repotown/city/api/state", { headers: auth });
  assert.ok(calls > first, "an authorized state request refreshes an expired snapshot");
  assert.equal((await get(url, "/.repotown/city/api/state", { headers: { Host: "evil.example", Authorization: `Bearer ${city.token}` } })).status, 403);
});
