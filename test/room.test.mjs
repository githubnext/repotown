// Join rate limits on the participant listener (one address gets a small burst, while a --room-url tunnel, where every
// phone arrives from loopback, falls back to the room-wide limit only), the typed join code and its wrong-guess budget,
// the preview's token-free room status, kicking, GitHub usernames (resolved by the phone or by a public lookup, never
// twice in the room), the anonymous mascot names, the pipe that relays opaque frames between the presenter and
// participants, and the room server's lack of file-system access.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { connect } from "node:net";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { startPreview } from "../src/runtime/serve.mjs";
import roomTransport from "../src/engine/net/transport.js";
import { CODE, LIMITS, createRoom, normalizeCode, normalizeLogin, startRoom } from "../src/room/server.mjs";
import { acceptSocket } from "../src/room/socket.mjs";
import { tcpAddress } from "./address.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

const join = (port, host, key, login) => new Promise((resolve, reject) => {
  const body = JSON.stringify({ key, login, resolved: true });
  const req = request({ host: "127.0.0.1", port, method: "POST", path: "/api/join", headers: { host, "content-type": "application/json", "content-length": Buffer.byteLength(body) } }, res => {
    res.resume();
    res.on("end", () => resolve(res.statusCode));
  });
  req.on("error", reject);
  req.end(body);
});

test("joins through the tunnel host skip the per-address limit; direct joins from one address do not", async () => {
  const live = await startRoom({ host: "127.0.0.1", port: 0, url: "https://room.example.test" });
  try {
    const port = tcpAddress(live.server).port, key = live.room.joinKey();
    const tunneled = [];
    for (let i = 0; i < 30; i++) tunneled.push(await join(port, "room.example.test", key, `t${i}`));
    assert.deepEqual(new Set(tunneled), new Set([200]), "30 phones behind the tunnel all join");
    const direct = [];
    for (let i = 0; i < 30; i++) direct.push(await join(port, `localhost:${port}`, key, `d${i}`));
    assert.ok(direct.includes(429), "one direct address is throttled after its burst");
    assert.equal(direct.indexOf(429), direct.lastIndexOf(200) + 1, "throttling starts once the burst is spent");
  } finally {
    live.server.close();
  }
});

const failWith = (status, promise, pattern) => assert.rejects(promise, { status, message: pattern });
const fail403 = (promise, pattern) => failWith(403, promise, pattern);
// joins as a login the phone already resolved on api.github.com
const as = login => ({ login, resolved: true });
// a well-formed code that is not the room's current one
const wrong = code => (code[0] === "A" ? "B" : "A") + code.slice(1);

test("a typed 6-character code joins in any case and with spaces or dashes", async () => {
  assert.equal(normalizeCode(" ab3-x9z "), "AB3X9Z");
  assert.equal(normalizeCode("AB3X9"), "");
  assert.equal(normalizeCode("AB3X9Z!"), "");
  let t = 0;
  const room = createRoom({ join: "http://192.0.2.1:4330/", now: () => (t += 60_000) });
  try {
    const code = room.joinCode();
    assert.match(code, new RegExp(`^[${CODE.alphabet}]{${CODE.length}}$`));
    assert.equal(room.state().join.code, code);
    const typed = `${code.slice(0, 3).toLowerCase()}-${code.slice(3)}`;
    assert.equal((await room.join({ code: typed, ...as("Ada") }, null)).login, "Ada");
    await fail403(room.join({ code: wrong(code), ...as("Bob") }, null), /not valid/);
    await fail403(room.join({ key: code, ...as("Bob") }, null), /link is not valid/);
  } finally {
    room.close();
  }
});

test("wrong typed codes rotate the code, then pause typed joins until the presenter renews it", async () => {
  let t = 0;
  const room = createRoom({ join: "http://192.0.2.1:4330/", now: () => (t += 60_000) });
  try {
    const first = room.joinCode();
    for (let i = 1; i < CODE.guesses; i++) await fail403(room.join({ code: wrong(first), ...as("x") }, null), /not valid/);
    assert.equal(room.joinCode(), first, "the code survives fewer than CODE.guesses misses");
    await fail403(room.join({ code: wrong(first), ...as("x") }, null), /not valid/);
    assert.notEqual(room.joinCode(), first, "the budget's last miss rotates the code");
    await fail403(room.join({ code: first, ...as("x") }, "198.51.100.7"), /not valid/);
    assert.equal((await room.join({ code: room.joinCode(), ...as("Ada") }, null)).login, "Ada");

    // the stale code above already spent one guess against this code
    for (let i = 1; i < CODE.rotations * CODE.guesses; i++) await fail403(room.join({ code: wrong(room.joinCode()), ...as("x") }, null), /not valid/);
    assert.equal(room.state().join.paused, true);
    await fail403(room.join({ code: room.joinCode(), ...as("Bob") }, null), /paused/);
    assert.equal((await room.join({ key: room.joinKey(), ...as("Cy") }, null)).login, "Cy", "the QR link still joins");

    const key = room.joinKey();
    room.command({ op: "rotate" });
    assert.equal(room.state().join.paused, false);
    assert.notEqual(room.joinKey(), key);
    assert.equal((await room.join({ code: room.joinCode(), ...as("Bob") }, null)).login, "Bob");
  } finally {
    room.close();
  }
});

test("the preview's room status needs no token and carries no secrets", async () => {
  const preview = await startPreview({ cwd: ROOT, port: 0, room: { host: "127.0.0.1", port: 0 } });
  try {
    const api = new URL("/.repotown/room/api/", preview.url);
    const status = await fetch(new URL("status", api));
    assert.equal(status.status, 200);
    assert.deepEqual(await status.json(), { room: true, count: 0 });
    assert.equal((await fetch(new URL("state", api))).status, 401);
    assert.equal((await fetch(new URL("status", api), { method: "POST" })).status, 401);
    const mona = await fetch(new URL("/avatars/mona.jpg", `http://127.0.0.1:${tcpAddress(preview.room.server).port}/`));
    assert.equal(mona.status, 200);
    assert.equal(mona.headers.get("content-type"), "image/jpeg");
    assert.deepEqual(Buffer.from(await mona.arrayBuffer()), readFileSync(new URL("../public/engine/assets/avatars/mona.jpg", import.meta.url)));
  } finally {
    preview.server.close();
  }
});

test("kicking a participant renews the join key and code so the kicked phone cannot join again", async () => {
  let t = 0;
  const room = createRoom({ join: "http://192.0.2.1:4330/", now: () => (t += 60_000) });
  try {
    const key = room.joinKey(), code = room.joinCode();
    const rogue = await room.join({ key, ...as("Rogue") }, null);
    await room.join({ code, ...as("Ada") }, null);
    room.command({ op: "kick", participant: rogue.id });
    assert.deepEqual(room.state().participants.map(p => p.login), ["Ada"], "others stay in");
    await fail403(room.join({ key, ...as("Rogue") }, null), /link is not valid/);
    await fail403(room.join({ code, ...as("Rogue") }, null), /not valid/);
    assert.equal((await room.join({ key: room.joinKey(), ...as("Bob") }, null)).login, "Bob", "the new QR link joins");
  } finally {
    room.close();
  }
});

test("participants join with a GitHub username, resolved by the phone or a public lookup, and only once", async () => {
  assert.equal(normalizeLogin(" @Octo-Cat "), "Octo-Cat");
  for (const bad of ["", "-a", "a-", "a--b", "a_b", "<img src=x>", "a".repeat(40)]) assert.equal(normalizeLogin(bad), "", bad);
  const asked = [];
  const lookup = async login => {
    asked.push(login);
    if (login === "down") throw new Error("gh: rate limited");
    return { "octocat": { login: "octocat", type: "User" }, "github": { login: "github", type: "Organization" } }[login.toLowerCase()] ?? null;
  };
  let t = 0;
  const room = createRoom({ join: "http://192.0.2.1:4330/", now: () => (t += 60_000), lookup });
  try {
    const key = room.joinKey();
    const ada = await room.join({ key, login: "@Ada", resolved: true }, null);
    assert.deepEqual([ada.login, ada.avatar], ["Ada", "https://avatars.githubusercontent.com/Ada?s=96"]);
    assert.deepEqual(asked, [], "a login the phone resolved is not looked up again");
    await failWith(409, room.join({ key, login: "ADA", resolved: true }, null), /@ADA is already in the room/);

    assert.equal((await room.join({ key, login: "OCTOCAT" }, null)).login, "octocat", "the lookup gives the canonical case");
    await failWith(409, room.join({ key, login: "OctoCat" }, null), /already in the room/);
    await failWith(404, room.join({ key, login: "ghost-user" }, null), /No GitHub user named @ghost-user/);
    await failWith(400, room.join({ key, login: "github" }, null), /organization/);
    await failWith(503, room.join({ key, login: "down" }, null), /try again/);
    await failWith(400, room.join({ key, login: "<img src=x onerror=x>", resolved: true }, null), /github\.com username/);
    assert.deepEqual(asked, ["OCTOCAT", "ghost-user", "github", "down"], "existing participants are refused before any lookup");

    assert.deepEqual(room.state().participants.map(p => [p.login, p.avatar]), [
      ["Ada", "https://avatars.githubusercontent.com/Ada?s=96"], ["octocat", "https://avatars.githubusercontent.com/octocat?s=96"]]);
  } finally {
    room.close();
  }
  const offline = createRoom({ join: "http://192.0.2.1:4330/" });
  try {
    await failWith(503, offline.join({ key: offline.joinKey(), login: "octocat" }, null), /GitHub username/);
  } finally {
    offline.close();
  }
});

test("anyone may join as mona or ducky, any number of times, without a GitHub lookup", async () => {
  const asked = [];
  let t = 0;
  const room = createRoom({ join: "http://192.0.2.1:4330/", now: () => (t += 60_000), lookup: async login => { asked.push(login); return null; } });
  try {
    const key = room.joinKey();
    const first = await room.join({ key, login: "Mona" }, null);
    assert.deepEqual([first.login, first.avatar, first.anonymous], ["mona", null, true]);
    await room.join({ key, login: "@mona" }, null);
    await room.join({ key, login: "DUCKY", resolved: true }, null);
    await room.join({ key, login: "ada", resolved: true }, null);
    assert.deepEqual(asked, [], "anonymous names are never looked up");
    assert.deepEqual(room.state().participants.map(p => [p.login, p.avatar, p.anonymous]), [
      ["mona", null, true], ["mona", null, true], ["ducky", null, true], ["ada", "https://avatars.githubusercontent.com/ada?s=96", false]]);
  } finally {
    room.close();
  }
});

test("the room server and everything it imports never touch the file system", async () => {
  const seen = new Set(), queue = [new URL("../src/room/server.mjs", import.meta.url)];
  while (queue.length) {
    const url = queue.pop();
    if (seen.has(url.href)) continue;
    seen.add(url.href);
    const source = readFileSync(url, "utf8");
    assert.doesNotMatch(source, /\bimport\s*\(|\brequire\s*\(|process\.binding|createRequire/, `${url.pathname} loads modules dynamically`);
    for (const [, spec] of source.matchAll(/^\s*(?:import|export)\b[^"'`;]*?from\s*["']([^"']+)["']/gm)) {
      assert.doesNotMatch(spec, /^(node:)?fs(\/|$)/, `${url.pathname} imports ${spec}`);
      if (spec.startsWith(".")) queue.push(new URL(spec, url));
      else assert.match(spec, /^node:(crypto|http|https|os)$/, `${url.pathname} imports ${spec}`);
    }
  }
  assert.ok(seen.size >= 4, "server.mjs, qr.mjs and phone/page.mjs are checked");

  const live = await startRoom({ host: "127.0.0.1", port: 0 });
  try {
    const base = `http://localhost:${tcpAddress(live.server).port}`;
    const page = await fetch(`${base}/`);
    assert.match(page.headers.get("content-type"), /^text\/html/);
    assert.match(await page.text(), /<script type="module" src="\/phone\.js"><\/script>/);
    const script = await (await fetch(`${base}/phone.js`)).text();
    assert.doesNotThrow(() => new Function(script), "the phone script parses");
    assert.match(script, /^\(function phone\(\) \{/);
    assert.equal((await fetch(`${base}/phone.css`)).status, 200);
    assert.equal((await fetch(`${base}/server.mjs`)).status, 404);
  } finally {
    live.server.close();
  }
});

/** Reads a server-sent event stream: next() resolves to the next { type, data } event. */
async function events(url, headers) {
  const controller = new AbortController();
  const res = await fetch(url, { headers, signal: controller.signal });
  if (!res.ok) {
    controller.abort();
    return { status: res.status, error: (await res.json().catch(() => ({}))).error };
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader(), queue = [], waiting = [];
  (async () => {
    let buffer = "";
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        for (let at; (at = buffer.indexOf("\n\n")) >= 0;) {
          const block = buffer.slice(0, at);
          buffer = buffer.slice(at + 2);
          let type = "message", data = "";
          for (const line of block.split("\n")) {
            if (line.startsWith("event:")) type = line.slice(6).trim();
            else if (line.startsWith("data:")) data += line.slice(5).trim();
          }
          if (data) (waiting.shift() || (e => queue.push(e)))({ type, data: JSON.parse(data) });
        }
      }
    } catch {}
    for (const w of waiting.splice(0)) w(null);
  })();
  return {
    status: res.status,
    next: () => (queue.length ? Promise.resolve(queue.shift()) : new Promise(r => waiting.push(r))),
    async pipe() { for (let e; (e = await this.next());) if (e.type === "pipe") return e.data; return null; },
    close: () => controller.abort(),
  };
}

test("phones discover City whether they join before or after the game opens", { timeout: 10000 }, async () => {
  const preview = await startPreview({ cwd: ROOT, port: 0, room: { host: "127.0.0.1", port: 0 } });
  const open = [];
  try {
    const { room, join } = preview.room;
    const phone = async () => {
      const who = await room.join({ key: room.joinKey(), login: "ducky" }, null);
      const stream = await events(new URL("/api/events?pipe=city-play", join), { authorization: `Bearer ${who.token}` });
      open.push(stream);
      assert.equal((await stream.next()).type, "message");
      return stream;
    };
    const early = await phone();
    const owner = await events(new URL("/.repotown/room/api/events?pipe=city-play", preview.url), { authorization: `Bearer ${room.hostToken}` });
    open.push(owner);
    const late = await phone();
    for (const s of [early, late]) assert.deepEqual(await s.pipe(), { ch: "city-play", open: true });
    owner.close();
    for (const s of [early, late]) assert.deepEqual(await s.pipe(), { ch: "city-play", closed: true });
  } finally {
    for (const s of open) s.close?.();
    preview.server.close();
  }
});

for (const mode of ["WebSocket", "SSE", "long poll"]) {
  test(`room transport relays City frames in both directions over ${mode}`, { timeout: 10000 }, async () => {
    const preview = await startPreview({ cwd: ROOT, port: 0, room: { host: "127.0.0.1", port: 0 } });
    const stop = new AbortController(), room = preview.room.room;
    const requests = [];
    const request = (url, init) => {
      requests.push(init.method || "GET");
      if (mode === "long poll" && init.headers.accept) return Promise.resolve(new Response(null, { status: 406 }));
      return fetch(url, init);
    };
    class RefusedSocket {
      onerror;
      constructor() { queueMicrotask(() => this.onerror()); }
      close() {}
      send() { assert.fail("a refused socket cannot send"); }
    }
    const socket = mode === "WebSocket" ? WebSocket : mode === "SSE" ? RefusedSocket : null;
    const open = (url, token) => roomTransport(url, token, stop.signal, request, socket);
    async function pipe(reader) {
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        assert.ok(!done);
        buffer += value;
        const match = /event: pipe\ndata: (.+)\n\n/.exec(buffer);
        if (match) return JSON.parse(match[1]);
      }
    }
    try {
      const who = await room.join({ key: room.joinKey(), login: "mona" }, null);
      const hostURL = new URL("/.repotown/room/api/events?pipe=city", preview.url);
      const phoneURL = new URL("/api/events?pipe=city", preview.room.join);
      const host = await open(hostURL, room.hostToken);
      assert.equal((await open(hostURL, room.hostToken)).status, 409);
      assert.equal((await open(phoneURL, room.hostToken)).status, 401);
      const phone = await open(phoneURL, who.token);
      const owner = host.body.pipeThrough(new TextDecoderStream()).getReader();
      const client = phone.body.pipeThrough(new TextDecoderStream()).getReader();
      assert.match((await owner.read()).value, /retry:/);
      assert.match((await client.read()).value, /retry:/);
      assert.equal((await phone.post("send", JSON.stringify({ ch: "city", data: ["hello"] }))).status, 200);
      assert.deepEqual(await pipe(owner), { ch: "city", from: who.id, data: ["hello"] });
      const text = "城".repeat(24000);
      const reply = await host.post("pipe", JSON.stringify({ ch: "city", messages: [[who.id, text]] }));
      assert.deepEqual(await reply.json(), { sent: 1, gone: [] });
      assert.deepEqual(await pipe(client), { ch: "city", data: [text] });
      if (mode === "WebSocket") {
        assert.equal((await phone.post("command", '{"op":"rotate"}')).status, 403);
        assert.deepEqual(requests, [], "no HTTP stream or POST on a healthy socket");
      } else assert.equal(requests.filter(r => r === "POST").length, 2);
    } finally {
      stop.abort();
      preview.server.close();
    }
  });
}

test("the pipe relays frames between the presenter window that owns a channel and participants", async () => {
  const preview = await startPreview({ cwd: ROOT, port: 0, room: { host: "127.0.0.1", port: 0 } });
  const open = [];
  try {
    const api = new URL("/.repotown/room/api/", preview.url), host = { authorization: `Bearer ${preview.room.room.hostToken}` };
    const phone = `http://127.0.0.1:${tcpAddress(preview.room.server).port}`;
    const post = (url, headers, body) => fetch(url, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(body) });
    const ada = await preview.room.room.join({ key: preview.room.room.joinKey(), login: "Ada", resolved: true }, null), as = { authorization: `Bearer ${ada.token}` };

    assert.equal((await post(`${phone}/api/send`, as, { ch: "city", data: ["x"] })).status, 409, "send needs a subscribed stream");
    const mine = await events(`${phone}/api/events?pipe=city`, as);
    open.push(mine);
    assert.equal((await mine.next()).type, "message", "the participant view comes first");
    assert.equal((await post(`${phone}/api/send`, as, { ch: "city", data: ["x"] })).status, 409, "nobody owns the channel yet");

    const owner = await events(`${new URL("events", api)}?pipe=city`, host);
    open.push(owner);
    await owner.next();
    assert.equal((await events(`${new URL("events", api)}?pipe=city`, host)).status, 409, "one presenter stream owns a channel");
    assert.equal((await events(`${new URL("events", api)}?pipe=City`, host)).status, 400);

    assert.equal((await post(`${phone}/api/send`, as, { ch: "city", data: ["hello", "again"] })).status, 200);
    assert.deepEqual(await owner.pipe(), { ch: "city", from: ada.id, data: ["hello", "again"] });
    for (const bad of [{ ch: "city", data: [] }, { ch: "city", data: [1] }, { ch: "city", data: Array(LIMITS.pipeFrames + 1).fill("x") }]) {
      assert.equal((await post(`${phone}/api/send`, as, bad)).status, 400);
    }

    const reply = await post(new URL("pipe", api), host, { ch: "city", messages: [[ada.id, "hi"], ["p999", "lost"], [ada.id, "there"]] });
    assert.deepEqual(await reply.json(), { sent: 2, gone: ["p999"] });
    assert.deepEqual(await mine.pipe(), { ch: "city", data: ["hi", "there"] });
    assert.equal((await post(new URL("pipe", api), {}, { ch: "city", messages: [] })).status, 401, "the presenter token is required");

    mine.close();
    assert.deepEqual(await owner.pipe(), { ch: "city", from: ada.id, closed: true }, "the owner learns the participant left the channel");
    const again = await events(`${phone}/api/events?pipe=city`, as);
    open.push(again);
    await again.next();
    owner.close();
    assert.deepEqual(await again.pipe(), { ch: "city", closed: true }, "participants learn the owner is gone");

    const next = await events(`${new URL("events", api)}?pipe=city`, host);
    open.push(next);
    await next.next();
    preview.room.room.command({ op: "kick", participant: ada.id });
    assert.deepEqual(await next.pipe(), { ch: "city", from: ada.id, closed: true }, "a kicked participant leaves the channel");
  } finally {
    for (const e of open) e.close?.();
    preview.server.close();
  }
});

test("phone username fallback reads only the public GitHub API without presenter credentials", async t => {
  const { publicLookup } = await import("../src/room/github.mjs");
  const request = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://api.github.com/users/octocat");
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    assert.equal(new Headers(options.headers).has("authorization"), false);
    return Response.json({ login: "Octocat", type: "User", id: 123 });
  });
  assert.equal(await publicLookup("a--b"), null);
  assert.equal(request.mock.callCount(), 0);
  assert.deepEqual(await publicLookup("octocat"), { login: "Octocat", type: "User" });
  request.mock.mockImplementationOnce(async () => new Response(null, { status: 404 }));
  assert.equal(await publicLookup("unknown"), null);
  request.mock.mockImplementationOnce(async () => new Response(null, { status: 429 }));
  await assert.rejects(publicLookup("octocat"), /HTTP 429/);
});

test("shared WebSockets answer occasional pings but close a connection that floods control frames", async t => {
  const server = createServer();
  server.on("upgrade", (req, socket, head) => acceptSocket(req, socket, head, 1024, () => {}));
  await new Promise(resolve => server.listen(0, "127.0.0.1", () => resolve(undefined)));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const client = connect(tcpAddress(server).port, "127.0.0.1");
  let received = Buffer.alloc(0);
  client.on("data", (/** @type {Buffer} */ chunk) => { received = Buffer.concat([received, chunk]); });
  const closed = new Promise(resolve => client.on("close", resolve));
  client.write("GET / HTTP/1.1\r\nHost: localhost\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" +
    "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n");
  const ping = Buffer.from([0x89, 0x80, 0, 0, 0, 0]);
  client.write(ping);
  for (const end = Date.now() + 3000; !received.includes(Buffer.from([0x8a, 0x00])); await new Promise(r => setTimeout(r, 5)))
    if (Date.now() > end) assert.fail("timed out waiting for the pong");
  client.write(Buffer.concat(Array(20).fill(ping)));
  await closed;
  const pongs = received.subarray(received.indexOf("\r\n\r\n") + 4);
  assert.ok(pongs.length / 2 <= 8, `answered ${pongs.length / 2} pings`);
});
