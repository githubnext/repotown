import { test } from "node:test";
import assert from "node:assert/strict";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { parseCLI, startPreview } from "../src/runtime/serve.mjs";
import { tcpAddress } from "./address.mjs";
import { modelInventory } from "../src/server/models.mjs";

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

test("model discovery is advertised only on the local preview and refuses cross-origin requests", async t => {
  const { url } = await preview(t, { cwd: tmpdir() });
  assert.match(await (await fetch(url)).text(), /<meta name="repotown-models" content="\/.repotown\/models">/);
  assert.equal((await get(url, "/.repotown/models", { method: "POST" })).status, 405);
  assert.equal((await get(url, "/.repotown/models", { headers: { origin: "https://evil.example" } })).status, 403);
  assert.equal((await get(url, "/.repotown/models", { headers: { "sec-fetch-site": "cross-site" } })).status, 403);
  const room = await preview(t, { cwd: tmpdir(), room: { host: "127.0.0.1", port: 0 } });
  assert.doesNotMatch(await (await fetch(room.url)).text(), /repotown-models/);
  assert.equal((await fetch(new URL("/.repotown/models", room.url))).status, 404);
  const missing = await preview(t, { cwd: tmpdir(), env: { PATH: "" } });
  const response = await fetch(new URL("/.repotown/models", missing.url));
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /use a router block/);
});

test("--city serves a standalone simulation from any working directory", async t => {
  const { url } = await preview(t, { ...parseCLI(["--city"]), cwd: tmpdir() });
  const html = await (await fetch(url)).text();
  assert.match(html, /Capture City trace/);
  assert.doesNotMatch(html, /runtime\.js|room\.js|(?:src|href)="https?:\/\//);
  for (const path of [".git/config", "src/runtime/serve.mjs", "src/runtime/diagnose.mjs", "engine/runtime.js", "examples/game.js", "test/fixtures/game.js"]) {
    assert.equal((await fetch(new URL(path, url))).status, 404);
  }
  for (const path of ["play.js", "levels.js", "engine/city.js", "engine/modules/index.js", "engine/modules/net/worker.js", "engine/debug.js", "examples/index.js", "examples/history.json",
    "engine/assets/avatars/mona.jpg", "engine/assets/avatars/ducky.jpg"]) {
    const response = await fetch(new URL(path, url));
    assert.equal(response.status, 200);
    await response.body.cancel();
  }
  for (const flag of ["--city-read", "--city-write"]) assert.throws(() => parseCLI(["--city", flag]), /--city cannot be combined/);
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
  assert.match(html, /<meta name="repotown-city-host" content="https:\/\/git\.example\.org:8443">/);
  const next = await preview(t, { cwd, env });
  assert.match(await (await fetch(next.url)).text(), /content="https:\/\/octo\.ghe\.com"/);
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
  const post = { method: "POST", headers, body: "{}" };
  assert.equal((await fetch(`${base}action`, post)).status, 403);
  assert.equal((await fetch(`${base}task`, { ...post, headers: { ...headers, authorization: "Bearer participant" } })).status, 401);
  assert.equal((await fetch(`${base}task`, { ...post, headers: { ...headers, origin: "https://example.com" } })).status, 403);
});

test("the for-real city API rides the loopback preview behind the token in the printed URL", async t => {
  const cwd = tmpdir();
  const run = async args => {
    if (args[0] === "api") return "octocat";
    if (args[0] === "repo") return JSON.stringify({ nameWithOwner: "octo/city", url: "https://github.com/octo/city", defaultBranchRef: { name: "main" } });
    return "[]";
  };
  await assert.rejects(startPreview({ cwd, port: 0, room: {}, city: { mode: "read", repo: "octo/city", run } }), /single player only/);
  const { url, city, cityUrl } = await preview(t, { cwd, city: { mode: "read", repo: "octo/city", interval: 60000, run } });
  assert.equal(cityUrl, `${url}#city=${city.token}`);
  assert.equal((await get(url, "/.repotown/city/api/state")).status, 401);
  const res = await get(url, "/.repotown/city/api/state", { headers: { Authorization: `Bearer ${city.token}` } });
  assert.equal(res.status, 200);
  assert.equal(JSON.parse(res.body).data.name, "octo/city");
  assert.equal((await get(url, "/.repotown/city/api/state", { headers: { Host: "evil.example", Authorization: `Bearer ${city.token}` } })).status, 403);
});
