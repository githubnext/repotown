import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

export const AUTH_PREFIX = "/.repotown/auth/";
const STATE_SECONDS = 600;
const DEVICE_SECONDS = 900;
const SESSION_SECONDS = 8 * 60 * 60;
const IDLE_MS = 30 * 60 * 1000;
const failure = (status, message) => Object.assign(new Error(message), { status });
const random = () => randomBytes(32).toString("base64url");
const cookies = req => new Map((req.headers.cookie || "").split(";").map(part => {
  const at = part.indexOf("=");
  return [part.slice(0, at).trim(), part.slice(at + 1)];
}));

/**
 * @param {{url?: string, host?: string, auth?: string, fetch?: typeof fetch, now?: () => number, audit?: (entry: object) => void}} [options]
 * @param {(req: import("node:http").IncomingMessage, event: string) => string | undefined} [observe]
 */
export function createHostedAuth({ url, host = "0.0.0.0", auth = "web", fetch: request = fetch, now = Date.now,
  audit = entry => console.info(`hosted: ${JSON.stringify(entry)}`),
} = {}, env = process.env, github = "https://github.com", observe = undefined) {
  let origin;
  try { origin = new URL(url); } catch { throw new Error("--hosted-url must be an HTTPS origin (HTTP is allowed on loopback for development)"); }
  const secure = origin.protocol === "https:";
  if ((!secure && !(origin.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname))) ||
      origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash || origin.port === "0")
    throw new Error("--hosted-url must be an HTTPS origin (HTTP is allowed on loopback for development)");
  if (!secure && !["localhost", "127.0.0.1", "::1"].includes(host))
    throw new Error("HTTP hosted development requires --hosted-host to be a loopback address");
  if (auth !== "web" && auth !== "device") throw new Error("--hosted-auth must be web or device");
  const device = auth === "device";
  if (!env.GITHUB_CLIENT_ID?.trim() || (!device && !env.GITHUB_CLIENT_SECRET?.trim()))
    throw new Error("--hosted requires GITHUB_CLIENT_ID and, for web sign-in, GITHUB_CLIENT_SECRET");
  const ids = (env.REPOTOWN_ALLOWED_USER_IDS || "").split(",").map(id => id.trim());
  if (ids.length > 1000 || ids.some(id => !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))))
    throw new Error("--hosted requires REPOTOWN_ALLOWED_USER_IDS: a comma-separated allowlist of numeric GitHub user IDs");
  const allowed = new Set(ids.map(Number));
  const githubURL = new URL(github);
  if (githubURL.protocol !== "https:" || githubURL.origin !== github || !/^[a-z0-9._:[\]-]+$/i.test(githubURL.host))
    throw new Error("Hosted GitHub authentication requires an HTTPS GitHub origin");
  const clientId = env.GITHUB_CLIENT_ID, clientSecret = device ? undefined : env.GITHUB_CLIENT_SECRET;
  const callback = `${origin.origin}${AUTH_PREFIX}callback`;
  const verification = `${github}/login/device`;
  const deviceScript = device && readFileSync(new URL("./server/device-login.js", import.meta.url));
  const apiOrigin = github === "https://github.com" ? "https://api.github.com" :
    githubURL.hostname.endsWith(".ghe.com") ? `https://api.${githubURL.host}` : github;
  const api = `${apiOrigin}${apiOrigin === github ? "/api/v3" : ""}/user`;
  const prefix = secure ? "__Host-" : "";
  const stateCookie = `${prefix}repotown-oauth`;
  const sessionCookie = `${prefix}repotown-session`;
  const pending = new Map(), sessions = new Map(), attempts = new Map();
  // Correlate requests without logging a credential, cookie hash or browser identifier.
  const auditIds = new WeakMap();
  const shutdown = new AbortController();
  let inFlight = 0;
  const record = (req, event, details = {}) => {
    const traceId = observe?.(req, event), attemptId = auditIds.get(req);
    audit({ time: new Date(now()).toISOString(), event, auth, ...(attemptId && { attemptId }), ...(traceId && { traceId }), ...details });
  };
  const cookie = (name, value, seconds) => `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure ? "; Secure" : ""}`;
  const redirect = (res, location) => res.writeHead(303, { Location: location }).end();
  const prune = map => {
    for (const [key, value] of map) if (value.expires <= now() || (value.lastSeen !== undefined && value.lastSeen + IDLE_MS <= now())) map.delete(key);
  };
  const userSession = req => {
    const key = cookies(req).get(sessionCookie), session = sessions.get(key);
    if (session?.expires > now() && session.lastSeen + IDLE_MS > now()) {
      session.lastSeen = now();
      return session.user;
    }
    if (session) {
      sessions.delete(key);
      record(req, "session.expired", { userId: session.user.id });
    }
    return null;
  };
  function throttle(req, res, poll = false) {
    prune(attempts);
    const peer = req.socket.remoteAddress;
    const limits = poll ? [["poll", 1200], [`poll:${peer}`, 300]] : [["global", 120], [peer, 30]];
    if (attempts.size + limits.filter(([key]) => !attempts.has(key)).length > 10000)
      throw failure(503, "Sign-in capacity reached; try again later");
    for (const [key, limit] of limits) {
      let bucket = attempts.get(key);
      if (!bucket) attempts.set(key, bucket = { count: 0, expires: now() + 60000 });
      if (++bucket.count > limit) {
        res.setHeader("Retry-After", String(Math.max(1, Math.ceil((bucket.expires - now()) / 1000))));
        throw failure(429, "Too many sign-in requests; try again later");
      }
    }
  }
  // Never include upstream bodies/errors: they may contain codes, tokens or secrets.
  const json = async (target, options) => {
    try {
      const response = await request(target, { ...options, redirect: "error", signal: AbortSignal.any([shutdown.signal, AbortSignal.timeout(10000)]) });
      if (!response.ok) throw new Error("GitHub request failed");
      const reader = response.body.getReader();
      const parts = [];
      let bytes = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          if (bytes > 65536) throw new Error("GitHub response too large");
          parts.push(Buffer.from(value));
        }
      } finally {
        await reader.cancel();
      }
      return JSON.parse(Buffer.concat(parts).toString("utf8"));
    } catch {
      throw failure(502, "GitHub sign-in failed; please start sign-in again");
    }
  };
  const post = (path, params) => json(`${github}${path}`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });
  async function exchange(work) {
    if (inFlight >= 20) throw failure(503, "Sign-in capacity reached; try again later");
    inFlight++;
    try { await work(); } finally { inFlight--; }
  }
  function checkCapacity() {
    prune(sessions);
    if (sessions.size >= 10000) throw failure(503, "Too many active sessions; try again later");
  }
  async function signIn(req, res, token, checkFlow) {
    if (!token || Object.hasOwn(token, "error") || typeof token.access_token !== "string" || !token.access_token.trim() ||
        typeof token.token_type !== "string" || token.token_type.toLowerCase() !== "bearer")
      throw failure(502, "GitHub did not issue a user access token; please start sign-in again");
    const user = await json(api, { headers: {
      Accept: "application/vnd.github+json", Authorization: `Bearer ${token.access_token}`, "User-Agent": "RepoTown",
    } });
    if (!user || !Number.isSafeInteger(user.id) || user.id <= 0 ||
        typeof user.login !== "string" || !/^[a-z\d](?:[a-z\d-]{0,38})$/i.test(user.login))
      throw failure(502, "GitHub returned an invalid user identity");
    if (!allowed.has(user.id)) {
      record(req, "auth.forbidden", { userId: user.id });
      throw failure(403, "Your GitHub account is not authorized for this server");
    }
    // Recheck after I/O: another request may have filled capacity or cancelled this grant.
    if (shutdown.signal.aborted || res.destroyed) throw failure(503, "Sign-in was interrupted; please start sign-in again");
    checkFlow?.();
    checkCapacity();
    const key = random();
    record(req, "auth.success", { userId: user.id });
    sessions.delete(cookies(req).get(sessionCookie));
    sessions.set(key, { user: { id: user.id, login: user.login }, expires: now() + SESSION_SECONDS * 1000, lastSeen: now() });
    res.setHeader("Set-Cookie", [cookie(stateCookie, "", 0), cookie(sessionCookie, key, SESSION_SECONDS)]);
    if (device) res.writeHead(204).end();
    else redirect(res, "/");
  }
  async function startDevice(req, res) {
    const start = now();
    const grant = await post("/login/device/code", { client_id: clientId });
    if (!grant || Object.hasOwn(grant, "error") || typeof grant.device_code !== "string" || !/^[\x21-\x7e]{1,1024}$/.test(grant.device_code) ||
        typeof grant.user_code !== "string" || !/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(grant.user_code) ||
        grant.verification_uri !== verification || !Number.isSafeInteger(grant.expires_in) || grant.expires_in <= 0)
      throw failure(502, "GitHub returned an invalid device authorization");
    const { interval = 5 } = grant;
    if (!Number.isSafeInteger(interval) || interval <= 0 || interval > DEVICE_SECONDS)
      throw failure(502, "Invalid device polling interval");
    const expires = start + Math.min(DEVICE_SECONDS, grant.expires_in) * 1000;
    const seconds = Math.floor((expires - now()) / 1000);
    if (seconds <= 0 || shutdown.signal.aborted || res.destroyed) throw failure(503, "Device sign-in interrupted");
    if (pending.size >= 1000) throw failure(503, "Too many pending sign-ins; try again later");
    const state = random(), tab = random(), attemptId = randomUUID();
    auditIds.set(req, attemptId);
    record(req, "device.started");
    pending.set(state, { code: grant.device_code, tab, attemptId, interval, next: now() + interval * 1000, expires });
    res.setHeader("Set-Cookie", cookie(stateCookie, state, seconds));
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" }).end(JSON.stringify({
      userCode: grant.user_code, tab, interval, expiresIn: seconds,
    }));
  }
  async function deviceAction(req, res, cancel) {
    const state = cookies(req).get(stateCookie);
    const flow = pending.get(state);
    if (!flow || req.headers["x-repotown-tab"] !== flow.tab) throw failure(400, "Invalid device sign-in");
    auditIds.set(req, flow.attemptId);
    const consume = () => {
      if (pending.delete(state) && !res.headersSent) res.setHeader("Set-Cookie", cookie(stateCookie, "", 0));
    };
    const checkFlow = () => {
      if (pending.get(state) !== flow) throw failure(410, "Device sign-in was cancelled");
      if (flow.expires <= now()) {
        consume();
        record(req, "device.expired");
        throw failure(410, "Device sign-in expired");
      }
    };
    checkFlow();
    if (cancel) {
      consume();
      record(req, "device.cancelled");
      res.writeHead(204).end();
      return;
    }
    const wait = seconds => res.writeHead(202, { "Retry-After": String(seconds) }).end();
    if (flow.busy) return wait(flow.interval);
    const remaining = flow.next - now();
    if (remaining > 0) return wait(Math.ceil(remaining / 1000));
    checkCapacity();
    await exchange(async () => {
      flow.busy = true;
      try {
        const token = await post("/login/oauth/access_token", {
          client_id: clientId, device_code: flow.code, grant_type: "urn:ietf:params:oauth:grant-type:device_code",
        });
        checkFlow();
        if (token?.error && token.access_token) throw failure(502, "Invalid device sign-in response");
        if (token?.error === "authorization_pending" || token?.error === "slow_down") {
          if (token.error === "slow_down") {
            if (token.interval !== undefined && (!Number.isSafeInteger(token.interval) || token.interval < 1 || token.interval > DEVICE_SECONDS))
              throw failure(502, "Invalid device polling interval");
            flow.interval = Math.max(flow.interval + 5, token.interval ?? 0);
            record(req, "device.slow_down");
          }
          flow.next = now() + flow.interval * 1000;
          flow.busy = false;
          return wait(flow.interval);
        }
        if (token?.error === "access_denied" || token?.error === "expired_token") {
          const denied = token.error === "access_denied";
          record(req, denied ? "device.denied" : "device.expired");
          throw failure(denied ? 403 : 410, denied ? "GitHub authorization was denied" : "Device sign-in expired");
        }
        await signIn(req, res, token, checkFlow);
      } finally {
        // Only an explicit pending response permits another exchange.
        if (flow.busy) consume();
      }
    });
  }
  function securityHeaders(res) {
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
    // The engine creates style elements and style attributes; scripts never need inline/eval.
    res.setHeader("Content-Security-Policy", [
      "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https://avatars.githubusercontent.com https://github.com/user-attachments/assets/ https://raw.githubusercontent.com https://user-images.githubusercontent.com https://private-user-images.githubusercontent.com https://github-production-user-asset-6210df.s3.amazonaws.com", `connect-src 'self' ${apiOrigin}`,
      "worker-src 'self'", "font-src 'self'", "base-uri 'none'", "object-src 'none'",
      "frame-ancestors 'none'", "form-action 'self'",
    ].join("; "));
    if (secure) res.setHeader("Strict-Transport-Security", "max-age=31536000");
  }
  async function handle(req, res) {
    if ((req.url || "").length > 4096) throw failure(414, "Request target is too long");
    if (!req.url?.startsWith("/") || req.url.startsWith("//")) throw failure(400, "Invalid request target");
    if (req.headers["transfer-encoding"] || (req.headers["content-length"] && req.headers["content-length"] !== "0")) {
      res.setHeader("Connection", "close");
      throw failure(413, "Hosted requests must not contain a body");
    }
    const target = new URL(req.url, origin);
    const path = target.pathname;
    if (!path.startsWith(AUTH_PREFIX)) return false;
    const logout = path === `${AUTH_PREFIX}logout`;
    const login = path === `${AUTH_PREFIX}login`;
    const poll = device && path === `${AUTH_PREFIX}poll`;
    const cancel = device && path === `${AUTH_PREFIX}cancel`;
    const method = logout || device && login || poll || cancel ? "POST" : "GET";
    if (req.method !== method) {
      res.setHeader("Allow", method);
      throw failure(405, `Only ${method} is supported`);
    }
    if (method === "POST" && req.headers.origin !== origin.origin) throw failure(403, "The configured origin is required");
    if (device && path === `${AUTH_PREFIX}device.js`) {
      res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" }).end(deviceScript);
    } else if (poll || cancel) {
      throttle(req, res, true);
      await deviceAction(req, res, cancel);
    } else if (login) {
      throttle(req, res);
      prune(pending);
      pending.delete(cookies(req).get(stateCookie));
      if (pending.size >= 1000) throw failure(503, "Too many pending sign-ins; try again later");
      if (device) {
        await exchange(() => startDevice(req, res));
        return true;
      }
      const state = random(), verifier = random();
      pending.set(state, { verifier, expires: now() + STATE_SECONDS * 1000 });
      res.setHeader("Set-Cookie", cookie(stateCookie, state, STATE_SECONDS));
      const authorize = new URL("/login/oauth/authorize", github);
      authorize.search = new URLSearchParams({
        client_id: clientId, redirect_uri: callback, state,
        code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
      }).toString();
      redirect(res, authorize.href);
    } else if (!device && path === `${AUTH_PREFIX}callback`) {
      res.setHeader("Referrer-Policy", "no-referrer");
      throttle(req, res);
      const state = target.searchParams.get("state");
      const flow = pending.get(state);
      if (!flow || flow.expires <= now() || cookies(req).get(stateCookie) !== state)
        throw failure(400, "Invalid or expired sign-in state; please start sign-in again");
      pending.delete(state);
      res.setHeader("Set-Cookie", cookie(stateCookie, "", 0));
      if (target.searchParams.has("error")) throw failure(400, "GitHub authorization was denied; please start sign-in again");
      const code = target.searchParams.get("code");
      if (!code || code.length > 1024 || target.searchParams.getAll("code").length !== 1 || target.searchParams.getAll("state").length !== 1)
        throw failure(400, "Missing or invalid GitHub authorization code");
      checkCapacity();
      await exchange(async () => {
        const token = await post("/login/oauth/access_token", {
          client_id: clientId, client_secret: clientSecret, code, redirect_uri: callback, code_verifier: flow.verifier,
        });
        await signIn(req, res, token, null);
      });
    } else if (logout) {
      const user = sessions.get(cookies(req).get(sessionCookie))?.user;
      sessions.delete(cookies(req).get(sessionCookie));
      pending.delete(cookies(req).get(stateCookie));
      res.setHeader("Set-Cookie", [cookie(sessionCookie, "", 0), cookie(stateCookie, "", 0)]);
      record(req, "session.logout", user ? { userId: user.id } : {});
      redirect(res, "/");
    } else if (path === `${AUTH_PREFIX}session`) {
      const user = userSession(req);
      res.writeHead(user ? 200 : 401, { "Content-Type": "application/json; charset=utf-8" }).end(JSON.stringify({ user }));
    } else throw failure(404, "Not found");
    return true;
  }
  function requireUser(req, res) {
    const user = userSession(req);
    if (user) return user;
    const page = device ? devicePage(verification) : `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Sign in - RepoTown</title><body><main><h1>RepoTown</h1><p>Sign in to play the hosted simulation.</p>
<a href="${AUTH_PREFIX}login">Sign in with GitHub</a></main></body></html>`;
    res.writeHead(401, { "Content-Type": "text/html; charset=utf-8" }).end(req.method === "HEAD" ? undefined : page);
    return null;
  }
  // Login is restricted to GitHub's ASCII username grammar before it reaches HTML.
  const accountHTML = user => `<aside style="position:fixed;right:8px;bottom:8px;z-index:10000;background:#fff;color:#111;padding:6px;border-radius:4px;font:14px sans-serif"><form action="${AUTH_PREFIX}logout" method="post">Signed in as @${user.login} <button type="submit">Sign out</button></form></aside>`;
  const auditFailure = (req, status) => record(req, "request.denied", { status });
  const cleanup = setInterval(() => prune(pending), 60000).unref();
  const close = () => { clearInterval(cleanup); shutdown.abort(); pending.clear(); sessions.clear(); attempts.clear(); };
  return { origin: origin.origin, authority: origin.host, host, handle, requireUser, accountHTML, securityHeaders, auditFailure, close };
}

function devicePage(verification) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Sign in - RepoTown</title>
<style>
:root{color-scheme:light dark;font:16px/1.5 var(--sans,"Mona Sans",system-ui,sans-serif);color:light-dark(#1f2328,#f0f6fc);background:light-dark(#fff,#0d1117)}
main{max-width:28rem;margin:10vh auto;padding:1.5rem;border:1px solid light-dark(#d1d9e0,#3d444d);border-radius:12px}
h1{font-size:1.5rem;margin:0}a{color:light-dark(#0969da,#79c0ff);overflow-wrap:anywhere}
code{font:700 1.8rem var(--mono,"Monaspace Neon",monospace);user-select:all}
button{border:1px solid light-dark(#d1d9e0,#3d444d);border-radius:6px;padding:.4rem 1rem;font:inherit;cursor:pointer}
#start{background:#1a7f37;color:white;font-weight:600}
</style><main><h1>Sign in to RepoTown</h1>
<p id="status" role="status">Use a device code to play the hosted simulation.</p>
<button id="start" disabled>Sign in with GitHub</button>
<section hidden><p>Open <a href="${verification}" target="_blank" rel="noopener noreferrer">${verification}</a> and enter this code:</p>
<code></code><p>Only approve a sign-in you started here. Never share this code or enter a code sent by someone else.</p>
<button id="cancel">Cancel</button></section>
<noscript>Enable JavaScript to sign in with a device code.</noscript></main>
<script type="module" src="${AUTH_PREFIX}device.js"></script></html>`;
}
