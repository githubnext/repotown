import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { request } from "node:http";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseCLI, startPreview } from "../src/runtime/serve.mjs";

const C = createRequire(import.meta.url)("../public/engine/city.js");
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(ok, what) {
  for (const end = Date.now() + 3000; !ok();) {
    if (Date.now() > end) assert.fail(`timed out waiting for ${what}`);
    await wait(5);
  }
}

async function shared(t, multiplayer = {}, extra = {}) {
  const result = await startPreview({ port: 0, multiplayer: { host: "127.0.0.1", port: 0, ...multiplayer }, ...extra });
  const open = [];
  t.after(() => {
    for (const s of open) s.close();
    return new Promise(resolve => result.server.close(() => resolve()));
  });
  const join = async (url = result.url, token = result.multiplayer.token) => {
    const session = await C.joinCity({ url, token });
    open.push(session);
    return session;
  };
  return { ...result, join };
}

// Raw socket: authenticate, then send frames as the given player.
function socket(url, token) {
  const ws = new WebSocket(new URL("/.repotown/multiplayer/socket", url.replace(/^http/, "ws")));
  const messages = [];
  ws.onmessage = e => messages.push(e.data);
  ws.onopen = () => ws.send(token);
  return { ws, messages };
}

test("--multiplayer parses its own listener and refuses rooms and live city flags", () => {
  assert.deepEqual(parseCLI(["--multiplayer"]), { port: 4329, multiplayer: { host: "0.0.0.0", port: 4331, url: undefined, max: 16, data: undefined, game: "town" } });
  assert.deepEqual(parseCLI(["--multiplayer", "--multiplayer-port", "0", "--multiplayer-max", "4", "--multiplayer-game", "build"]).multiplayer,
    { host: "0.0.0.0", port: 0, url: undefined, max: 4, data: undefined, game: "build" });
  assert.throws(() => parseCLI(["--multiplayer-port", "0"]), /requires --multiplayer/);
  for (const flag of ["--room", "--city", "--city-read"]) assert.throws(() => parseCLI(["--multiplayer", flag]), /--multiplayer cannot be combined/);
});

test("players share one authoritative city without a room", async t => {
  const { url, play, multiplayer, join } = await shared(t);
  assert.match(play, new RegExp(`^${url}#join=${multiplayer.token}$`));
  for (const origin of [url, multiplayer.join.split("#")[0]]) {
    const html = await (await fetch(origin)).text();
    assert.match(html, /<meta name="repotown-multiplayer" content="true">/);
    assert.doesNotMatch(html, /room\.js/);
  }
  const a = await join(), b = await join(multiplayer.join);
  assert.notEqual(a.id, b.id);
  assert.equal(b.invite, multiplayer.join);
  await until(() => a.players === 2 && b.players === 2, "both rosters");
  await a.client.transact([{ op: "put", key: "issues/shared", value: { id: "shared", title: "Filed by A" } }]);
  await until(() => b.client.data().issues.some(i => i.id === "shared"), "B to see A's issue");
  b.close();
  await until(() => a.players === 1 && multiplayer.players === 1, "the roster to drop B");
});

test("the join token, the player cap and the assigned id gate every connection", async t => {
  const { url, multiplayer, join } = await shared(t, { max: 1 });
  await assert.rejects(join(url, "not-the-token"), /join link is not valid/);
  const a = await join();
  await assert.rejects(join(), /full \(1 players\)/);
  a.close();
  await until(() => multiplayer.players === 0, "A to leave");

  // A player cannot act as another id: the server binds the socket to the id it assigned.
  const raw = socket(url, multiplayer.token);
  await until(() => raw.messages.some(m => m.includes('"hello"')), "hello");
  const { id } = JSON.parse(raw.messages.find(m => m.includes('"hello"'))).hello;
  raw.ws.send(JSON.stringify({ cs: 1, k: "call", id: 1, m: `/${C.protocol.service}/Transact`, p: { clientId: `${id}x`, seq: 1, ops: [] } }));
  await until(() => raw.messages.some(m => m.includes('"k":"end"')), "the Transact reply");
  assert.equal(JSON.parse(raw.messages.find(m => m.includes('"k":"end"'))).s.code, C.Code.PERMISSION_DENIED);
  raw.ws.close();

  const foreign = await new Promise((resolve, reject) => {
    const req = request(multiplayer.join.split("#")[0], { headers: { host: "evil.example:80" } }, res => { res.resume(); resolve(res.statusCode); });
    req.on("error", reject).end();
  });
  assert.equal(foreign, 421);
});

test("--multiplayer-data and --multiplayer-game choose the starting city", async t => {
  const dir = mkdtempSync(join(tmpdir(), "repotown-mp-"));
  writeFileSync(join(dir, "city.json"), JSON.stringify({ name: "octo/shared", issues: [{ id: "only", title: "From a file" }] }));
  const { multiplayer, join: enter } = await shared(t, { data: "city.json", game: "build" }, { cwd: dir });
  const a = await enter();
  assert.equal(a.client.game, "build");
  assert.deepEqual(a.client.data().issues.map(i => i.id), ["only"]);
  assert.equal(multiplayer.city.model.name, "octo/shared");
  await assert.rejects(startPreview({ port: 0, cwd: dir, multiplayer: { host: "127.0.0.1", port: 0, data: "missing.json" } }), /--multiplayer-data/);
  await assert.rejects(startPreview({ port: 0, multiplayer: { host: "127.0.0.1", port: 0, game: "nope" } }), /--multiplayer-game/);
});
