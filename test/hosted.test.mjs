import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { request } from "node:http";
import { test } from "node:test";
import { parseCLI, startPreview } from "../src/runtime/serve.mjs";
import { AUTH_PREFIX, createHostedAuth } from "../src/hosted.mjs";
import { tcpAddress } from "./address.mjs";

const env = { GITHUB_CLIENT_ID: "test-client", GITHUB_CLIENT_SECRET: "test-secret", REPOTOWN_ALLOWED_USER_IDS: "42, 43" };
const origin = "https://town.example";
const json = value => new Response(JSON.stringify(value), { headers: { "Content-Type": "application/json" } });
const user = { id: 42, login: "octocat" };

async function fixture(t, options = {}) {
  const calls = [], audit = [];
  const upstream = async (url, init) => {
    calls.push({ url, ...init });
    return url.endsWith("/access_token") ? json({ access_token: "test-token", token_type: "bearer" }) : json(user);
  };
  const { server } = await startPreview({
    port: 0, env, ...options,
    hosted: { url: origin, host: "127.0.0.1", fetch: upstream, audit: entry => audit.push(entry), ...options.hosted },
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const local = `http://127.0.0.1:${tcpAddress(server).port}`;
  const get = (path = "/", init = {}) => new Promise((resolve, reject) => {
    const body = init.body;
    const req = request(`${local}${path}`, {
      method: init.method, headers: { Host: new URL(origin).host,
        ...(body ? { "Content-Length": Buffer.byteLength(body) } : {}), ...init.headers },
    }, res => {
      const chunks = [], headers = new Headers();
      for (let i = 0; i < res.rawHeaders.length; i += 2) headers.append(res.rawHeaders[i], res.rawHeaders[i + 1]);
      res.on("data", chunk => chunks.push(chunk));
      res.on("end", () => resolve(new Response(Buffer.concat(chunks), { status: res.statusCode, headers })));
      res.on("error", reject);
    });
    req.on("error", reject);
    req.end(body);
  });
  const begin = async () => {
    const response = await get(`${AUTH_PREFIX}login`);
    assert.equal(response.status, 303);
    const location = new URL(response.headers.get("location"));
    return { location, state: location.searchParams.get("state"), cookie: response.headers.getSetCookie()[0].split(";")[0] };
  };
  const finish = flow => get(`${AUTH_PREFIX}callback?code=test-code&state=${flow.state}`, { headers: { Cookie: flow.cookie } });
  const login = async () => {
    const flow = await begin(), response = await finish(flow);
    assert.equal(response.status, 303);
    return response.headers.getSetCookie().find(value => value.startsWith("__Host-repotown-session=")).split(";")[0];
  };
  return { server, get, begin, finish, login, calls, audit };
}

test("hosted mode is explicit, fails closed and never exposes local capabilities", async () => {
  assert.deepEqual(parseCLI(["--hosted", "--hosted-url", origin]), {
    port: 4329, hosted: { url: origin, host: "0.0.0.0" },
  });
  assert.equal(parseCLI(["--hosted", "--hosted-url", origin, "--hosted-host", "127.0.0.1", "--city"]).hosted.host, "127.0.0.1");
  assert.throws(() => parseCLI(["--hosted"]), /requires --hosted-url/);
  assert.throws(() => parseCLI(["--hosted-url", origin]), /requires --hosted/);
  for (const flags of [["--room"], ["--city-read"], ["--city-write"], ["--city-tasks"], ["--multiplayer"], ["--multiplayer-port", "0"]])
    assert.throws(() => parseCLI(["--hosted", "--hosted-url", origin, ...flags]), /cannot be combined/);
  for (const extra of [{ city: {} }, { room: {} }, { multiplayer: {} }])
    await assert.rejects(startPreview({ hosted: { url: origin }, ...extra }), /cannot be combined/);
  for (const url of ["http://town.example", "https://town.example/path", "https://user:pass@town.example", "https://town.example/?q=1", "https://town.example/#x", "https://town.example:0", "invalid"])
    assert.throws(() => createHostedAuth({ url }, env), /must be an HTTPS origin/);
  assert.throws(() => createHostedAuth({ url: "http://127.0.0.1:4329" }, env), /loopback address/);
  assert.throws(() => createHostedAuth({ url: origin }, {}), /GITHUB_CLIENT_ID/);
  for (const ids of [undefined, "", "*", "octocat", "0", "-1", "42,", "1.5", "9007199254740992"])
    assert.throws(() => createHostedAuth({ url: origin }, { ...env, REPOTOWN_ALLOWED_USER_IDS: ids }), /REPOTOWN_ALLOWED_USER_IDS/);
  assert.throws(() => createHostedAuth({ url: origin }, env, "http://github.example"), /HTTPS GitHub/);
});

test("hosted content is protected, secure headers cover failures, and Host cannot be forwarded/spoofed", async t => {
  const { get } = await fixture(t);
  for (const path of ["/", "/engine/city.js", "/play.js", "/examples/history.json", "/.repotown/city/api/state", "/.repotown/room/api/state"]) {
    const response = await get(path);
    assert.equal(response.status, 401, path);
    assert.match(await response.text(), /Sign in with GitHub/);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("referrer-policy"), "same-origin");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(response.headers.get("strict-transport-security"), "max-age=31536000");
    const csp = response.headers.get("content-security-policy");
    assert.match(csp, /script-src 'self';/);
    assert.doesNotMatch(csp, /unsafe-eval|script-src[^;]*unsafe-inline/);
    assert.match(csp, /frame-ancestors 'none'/);
  }
  assert.equal((await get("/", { headers: { Host: "attacker.example", "X-Forwarded-Host": "town.example" } })).status, 403);
  assert.equal((await get("/", { headers: { "X-Forwarded-Host": "attacker.example" } })).status, 401);
  const session = await get(`${AUTH_PREFIX}session`);
  assert.equal(session.status, 401);
  assert.deepEqual(await session.json(), { user: null });
});

test("GitHub App OAuth uses browser-bound one-time state and PKCE, rotates sessions and exposes only identity", async t => {
  const { get, begin, finish, calls, audit } = await fixture(t);
  const flow = await begin();
  assert.equal(flow.location.origin, "https://github.com");
  assert.equal(flow.location.pathname, "/login/oauth/authorize");
  assert.equal(flow.location.searchParams.get("redirect_uri"), `${origin}${AUTH_PREFIX}callback`);
  assert.equal(flow.location.searchParams.get("client_id"), env.GITHUB_CLIENT_ID);
  assert.equal(flow.location.searchParams.get("code_challenge_method"), "S256");
  assert.equal(flow.location.searchParams.has("scope"), false);
  assert.equal(flow.state.length, 43);
  assert.equal((await get(`${AUTH_PREFIX}callback?code=test-code&state=${flow.state}`)).status, 400);
  assert.equal((await get(`${AUTH_PREFIX}callback?code=test-code&state=wrong`, { headers: { Cookie: flow.cookie } })).status, 400);
  assert.equal(calls.length, 0);
  const callback = await finish(flow);
  assert.equal(callback.status, 303);
  assert.equal(callback.headers.get("referrer-policy"), "no-referrer");
  assert.equal(callback.headers.get("location"), "/");
  const session = callback.headers.getSetCookie().find(value => value.startsWith("__Host-repotown-session="));
  assert.match(session, /Path=\/; HttpOnly; SameSite=Lax; Max-Age=28800; Secure/);
  const cookie = session.split(";")[0];
  assert.equal(calls.length, 2);
  const exchange = calls[0];
  assert.equal(exchange.url, "https://github.com/login/oauth/access_token");
  assert.equal(exchange.method, "POST");
  assert.equal(exchange.redirect, "error");
  assert.equal(exchange.body.get("client_secret"), env.GITHUB_CLIENT_SECRET);
  assert.equal(exchange.body.get("redirect_uri"), `${origin}${AUTH_PREFIX}callback`);
  assert.equal(createHash("sha256").update(exchange.body.get("code_verifier")).digest("base64url"), flow.location.searchParams.get("code_challenge"));
  assert.equal(calls[1].url, "https://api.github.com/user");
  assert.equal(calls[1].headers.Authorization, "Bearer test-token");
  assert.equal((await finish(flow)).status, 400);
  const headers = { Cookie: cookie };
  const response = await get("/", { headers });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Signed in as @octocat/);
  assert.doesNotMatch(html, /test-token|test-secret|test-code/);
  assert.equal((await get("/engine/city.js", { headers })).status, 200);
  assert.deepEqual(await (await get(`${AUTH_PREFIX}session`, { headers })).json(), { user });
  for (const path of ["/.repotown/city/api/state", "/.repotown/room/api/state", "/.git/config", "/src/hosted.mjs"])
    assert.equal((await get(path, { headers })).status, 404);
  const nextFlow = await begin();
  const next = await get(`${AUTH_PREFIX}callback?code=next-code&state=${nextFlow.state}`, { headers: { Cookie: `${nextFlow.cookie}; ${cookie}` } });
  assert.equal(next.status, 303);
  assert.equal((await get(`${AUTH_PREFIX}session`, { headers })).status, 401);
  assert.ok(audit.some(entry => entry.event === "auth.success" && entry.userId === 42));
  assert.doesNotMatch(JSON.stringify(audit), /test-secret|test-token|test-code|repotown-session/);
});

test("logout is same-origin POST only, destroys the session and clears cookies", async t => {
  const { get, login, audit } = await fixture(t);
  const cookie = await login(), path = `${AUTH_PREFIX}logout`;
  assert.equal((await get(path, { headers: { Cookie: cookie } })).status, 405);
  for (const Origin of [undefined, "https://attacker.example", "null"]) {
    const headers = { Cookie: cookie, ...(Origin ? { Origin } : {}) };
    assert.equal((await get(path, { method: "POST", headers })).status, 403);
  }
  assert.equal((await get(`${AUTH_PREFIX}session`, { headers: { Cookie: cookie } })).status, 200);
  const response = await get(path, { method: "POST", headers: { Cookie: cookie, Origin: origin } });
  assert.equal(response.status, 303);
  assert.equal(response.headers.getSetCookie().length, 2);
  for (const value of response.headers.getSetCookie()) assert.match(value, /Max-Age=0/);
  assert.equal((await get(`${AUTH_PREFIX}session`, { headers: { Cookie: cookie } })).status, 401);
  assert.ok(audit.some(entry => entry.event === "session.logout" && entry.userId === 42));
});

test("state, idle and absolute session expiry are enforced server-side", async t => {
  let time = Date.now();
  const { get, begin, finish, login } = await fixture(t, { hosted: { now: () => time } });
  const flow = await begin();
  time += 600000;
  assert.equal((await finish(flow)).status, 400);
  let cookie = await login();
  time += 30 * 60 * 1000;
  assert.equal((await get(`${AUTH_PREFIX}session`, { headers: { Cookie: cookie } })).status, 401);
  cookie = await login();
  for (let i = 0; i < 47; i++) {
    time += 10 * 60 * 1000;
    assert.equal((await get(`${AUTH_PREFIX}session`, { headers: { Cookie: cookie } })).status, 200);
  }
  time += 10 * 60 * 1000;
  assert.equal((await get(`${AUTH_PREFIX}session`, { headers: { Cookie: cookie } })).status, 401);
});

test("authorization is by immutable GitHub ID; malformed users and provider failures fail closed", async t => {
  for (const [result, status] of [
    [{ id: 99, login: "octocat" }, 403], [{ id: "42", login: "octocat" }, 502],
    [{ id: 42, login: "<script>" }, 502], [null, 502],
  ]) {
    const { begin, finish } = await fixture(t, { hosted: { fetch: async url =>
      url.endsWith("/access_token") ? json({ access_token: "test-token", token_type: "bearer" }) : json(result) } });
    const flow = await begin(), response = await finish(flow);
    assert.equal(response.status, status);
    assert.doesNotMatch(response.headers.get("set-cookie"), /repotown-session/);
  }
  for (const fetch of [
    async () => json({ error: "bad_verification_code", error_description: "test-secret" }),
    async () => json({ access_token: "test-secret", token_type: {} }),
    async () => new Response(null, { status: 302, headers: { Location: "https://attacker.example" } }),
    async () => new Response("test-secret", { status: 500 }),
    async () => new Response("x".repeat(65537)),
    async () => new Response("not JSON test-secret"),
    async () => { throw new Error("test-secret"); },
  ]) {
    const { begin, finish, audit } = await fixture(t, { hosted: { fetch } });
    const response = await finish(await begin());
    assert.equal(response.status, 502);
    assert.doesNotMatch(await response.text(), /test-secret/);
    assert.doesNotMatch(JSON.stringify(audit), /test-secret/);
  }
});

test("denied authorization is explicit and consumes the flow", async t => {
  const { get, begin, finish, calls } = await fixture(t);
  const flow = await begin();
  const response = await get(`${AUTH_PREFIX}callback?error=access_denied&state=${flow.state}`, { headers: { Cookie: flow.cookie } });
  assert.equal(response.status, 400);
  assert.match(await response.text(), /authorization was denied/);
  assert.equal((await finish(flow)).status, 400);
  assert.equal(calls.length, 0);
});

test("hosted auth bounds request sizes and throttles direct peers without trusting forwarded IPs", async t => {
  const { get } = await fixture(t);
  assert.equal((await get(`${AUTH_PREFIX}callback?code=${"x".repeat(4096)}`)).status, 414);
  assert.equal((await get(`${AUTH_PREFIX}logout`, { method: "POST", body: "payload", headers: { Origin: origin } })).status, 413);
  for (let i = 0; i < 30; i++) {
    assert.equal((await get(`${AUTH_PREFIX}login`, { headers: { "X-Forwarded-For": `192.0.2.${i}` } })).status, 303);
  }
  const response = await get(`${AUTH_PREFIX}login`);
  assert.equal(response.status, 429);
  assert.ok(Number(response.headers.get("retry-after")) > 0);
});

test("enterprise GitHub origins use their own OAuth and REST endpoints", async t => {
  for (const [github, expected] of [["https://github.example", "https://github.example/api/v3/user"], ["https://octo.ghe.com", "https://api.octo.ghe.com/user"]]) {
    const { begin, finish, calls } = await fixture(t, { env: { ...env, GITHUB_SERVER_URL: github } });
    const flow = await begin();
    assert.equal(flow.location.origin, github);
    assert.equal((await finish(flow)).status, 303);
    assert.equal(calls[0].url, `${github}/login/oauth/access_token`);
    assert.equal(calls[1].url, expected);
  }
});

function authProbe(auth) {
  let peer = 0;
  return async (path, cookie = "") => {
    const response = {
      headers: new Map(), status: 200, body: "",
      setHeader(name, value) { this.headers.set(name.toLowerCase(), value); },
      writeHead(status, headers = {}) { this.status = status; for (const [name, value] of Object.entries(headers)) this.setHeader(name, value); return this; },
      end(body) { this.body = body; },
    };
    try {
      await auth.handle({ url: `${AUTH_PREFIX}${path}`, method: "GET", headers: { cookie }, socket: { remoteAddress: `peer-${peer++}` } }, response);
    } catch (error) {
      response.status = error.status;
      response.body = error.message;
    }
    return response;
  };
}

test("global admission and pending flow capacity have exact bounds and recover after expiry", async () => {
  let time = Date.now();
  const auth = createHostedAuth({ url: origin, audit() {}, now: () => time }, env);
  const probe = authProbe(auth);
  for (let i = 0; i < 1000; i++) {
    if (i > 0 && i % 120 === 0) {
      const limited = await probe("login");
      assert.equal(limited.status, 429);
      assert.equal(limited.headers.get("retry-after"), "60");
      time += 60000;
    }
    assert.equal((await probe("login")).status, 303);
  }
  assert.equal((await probe("login")).status, 503);
  time += 600000;
  assert.equal((await probe("login")).status, 303);
  auth.close();
});

test("callback exchanges stop at 20 concurrent requests and shutdown aborts them", async () => {
  const signals = [];
  const auth = createHostedAuth({
    url: origin, audit() {},
    fetch: async (_url, { signal }) => {
      signals.push(signal);
      return new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
    },
  }, env);
  const probe = authProbe(auth), flows = [];
  for (let i = 0; i < 21; i++) {
    const response = await probe("login");
    flows.push({
      state: new URL(response.headers.get("location")).searchParams.get("state"),
      cookie: response.headers.get("set-cookie").split(";")[0],
    });
  }
  const exchanges = flows.slice(0, 20).map(flow => probe(`callback?code=code&state=${flow.state}`, flow.cookie));
  assert.equal(signals.length, 20);
  const extra = flows[20];
  assert.equal((await probe(`callback?code=code&state=${extra.state}`, extra.cookie)).status, 503);
  auth.close();
  assert.equal(signals.every(signal => signal.aborted), true);
  assert.deepEqual((await Promise.all(exchanges)).map(response => response.status), Array(20).fill(502));
  assert.equal((await probe(`callback?code=code&state=${flows[0].state}`, flows[0].cookie)).status, 400);
});
