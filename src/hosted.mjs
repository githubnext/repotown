import { createHash, randomBytes } from "node:crypto";

export const AUTH_PREFIX = "/.repotown/auth/";
const STATE_SECONDS = 600;
const SESSION_SECONDS = 8 * 60 * 60;
const IDLE_MS = 30 * 60 * 1000;
const failure = (status, message) => Object.assign(new Error(message), { status });
const random = () => randomBytes(32).toString("base64url");
const cookies = req => new Map((req.headers.cookie || "").split(";").map(part => {
  const at = part.indexOf("=");
  return [part.slice(0, at).trim(), part.slice(at + 1)];
}));

/** @param {{url?: string, host?: string, fetch?: typeof fetch, now?: () => number, audit?: (entry: object) => void}} [options] */
export function createHostedAuth({ url, host = "0.0.0.0", fetch: request = fetch, now = Date.now,
  audit = entry => console.info(`hosted: ${JSON.stringify(entry)}`),
} = {}, env = process.env, github = "https://github.com") {
  let origin;
  try { origin = new URL(url); } catch { throw new Error("--hosted-url must be an HTTPS origin (HTTP is allowed on loopback for development)"); }
  const secure = origin.protocol === "https:";
  if ((!secure && !(origin.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname))) ||
      origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash || origin.port === "0")
    throw new Error("--hosted-url must be an HTTPS origin (HTTP is allowed on loopback for development)");
  if (!secure && !["localhost", "127.0.0.1", "::1"].includes(host))
    throw new Error("HTTP hosted development requires --hosted-host to be a loopback address");
  if (!env.GITHUB_CLIENT_ID?.trim() || !env.GITHUB_CLIENT_SECRET?.trim())
    throw new Error("--hosted requires GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET for a GitHub App");
  const ids = (env.REPOTOWN_ALLOWED_USER_IDS || "").split(",").map(id => id.trim());
  if (ids.length > 1000 || ids.some(id => !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))))
    throw new Error("--hosted requires REPOTOWN_ALLOWED_USER_IDS: a comma-separated allowlist of numeric GitHub user IDs");
  const allowed = new Set(ids.map(Number));
  if (new URL(github).protocol !== "https:") throw new Error("Hosted GitHub authentication requires an HTTPS GitHub origin");
  const clientId = env.GITHUB_CLIENT_ID, clientSecret = env.GITHUB_CLIENT_SECRET;
  const callback = `${origin.origin}${AUTH_PREFIX}callback`;
  const githubURL = new URL(github);
  const apiOrigin = github === "https://github.com" ? "https://api.github.com" :
    githubURL.hostname.endsWith(".ghe.com") ? `https://api.${githubURL.host}` : github;
  const api = `${apiOrigin}${apiOrigin === github ? "/api/v3" : ""}/user`;
  const prefix = secure ? "__Host-" : "";
  const stateCookie = `${prefix}repotown-oauth`;
  const sessionCookie = `${prefix}repotown-session`;
  const pending = new Map(), sessions = new Map(), attempts = new Map();
  const shutdown = new AbortController();
  let inFlight = 0;
  const record = (event, details = {}) => audit({ time: new Date(now()).toISOString(), event, ...details });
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
      record("session.expired", { userId: session.user.id });
    }
    return null;
  };
  function throttle(req, res) {
    prune(attempts);
    const peer = req.socket.remoteAddress;
    const limits = [["global", 120], [peer, 30]];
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
    const method = logout ? "POST" : "GET";
    if (req.method !== method) {
      res.setHeader("Allow", method);
      throw failure(405, `Only ${method} is supported`);
    }
    if (path === `${AUTH_PREFIX}login`) {
      throttle(req, res);
      prune(pending);
      if (pending.size >= 1000) throw failure(503, "Too many pending sign-ins; try again later");
      pending.delete(cookies(req).get(stateCookie));
      const state = random(), verifier = random();
      pending.set(state, { verifier, expires: now() + STATE_SECONDS * 1000 });
      res.setHeader("Set-Cookie", cookie(stateCookie, state, STATE_SECONDS));
      const authorize = new URL("/login/oauth/authorize", github);
      authorize.search = new URLSearchParams({
        client_id: clientId, redirect_uri: callback, state,
        code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
      }).toString();
      redirect(res, authorize.href);
    } else if (path === `${AUTH_PREFIX}callback`) {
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
      prune(sessions);
      if (sessions.size >= 10000) throw failure(503, "Too many active sessions; try again later");
      if (inFlight >= 20) throw failure(503, "Sign-in capacity reached; try again later");
      inFlight++;
      try {
        const token = await json(`${github}/login/oauth/access_token`, {
          method: "POST",
          headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, code, redirect_uri: callback, code_verifier: flow.verifier }),
        });
        if (!token || token.error || typeof token.access_token !== "string" || !token.access_token ||
            typeof token.token_type !== "string" || token.token_type.toLowerCase() !== "bearer")
          throw failure(502, "GitHub did not issue a user access token; please start sign-in again");
        const user = await json(api, { headers: {
          Accept: "application/vnd.github+json", Authorization: `Bearer ${token.access_token}`, "User-Agent": "RepoTown",
        } });
        if (!user || !Number.isSafeInteger(user.id) || user.id <= 0 ||
            typeof user.login !== "string" || !/^[a-z\d](?:[a-z\d-]{0,38})$/i.test(user.login))
          throw failure(502, "GitHub returned an invalid user identity");
        if (!allowed.has(user.id)) {
          record("auth.forbidden", { userId: user.id });
          throw failure(403, "Your GitHub account is not authorized for this server");
        }
        // Recheck after asynchronous I/O so concurrent callbacks cannot exceed the cap.
        if (sessions.size >= 10000) throw failure(503, "Too many active sessions; try again later");
        if (shutdown.signal.aborted || res.destroyed) throw failure(503, "Sign-in was interrupted; please start sign-in again");
        // Authentication only: discard GitHub tokens, retain only the verified identity.
        const key = random();
        sessions.delete(cookies(req).get(sessionCookie));
        sessions.set(key, { user: { id: user.id, login: user.login }, expires: now() + SESSION_SECONDS * 1000, lastSeen: now() });
        res.setHeader("Set-Cookie", [cookie(stateCookie, "", 0), cookie(sessionCookie, key, SESSION_SECONDS)]);
        record("auth.success", { userId: user.id });
        redirect(res, "/");
      } finally {
        inFlight--;
      }
    } else if (logout) {
      if (req.headers.origin !== origin.origin) throw failure(403, "Logout requires the configured origin");
      const user = sessions.get(cookies(req).get(sessionCookie))?.user;
      sessions.delete(cookies(req).get(sessionCookie));
      pending.delete(cookies(req).get(stateCookie));
      res.setHeader("Set-Cookie", [cookie(sessionCookie, "", 0), cookie(stateCookie, "", 0)]);
      record("session.logout", user ? { userId: user.id } : {});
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
    const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Sign in - RepoTown</title><body><main><h1>RepoTown</h1><p>Sign in to play the hosted simulation.</p>
<a href="${AUTH_PREFIX}login">Sign in with GitHub</a></main></body></html>`;
    res.writeHead(401, { "Content-Type": "text/html; charset=utf-8" }).end(req.method === "HEAD" ? undefined : page);
    return null;
  }
  // Login is restricted to GitHub's ASCII username grammar before it reaches HTML.
  const accountHTML = user => `<aside style="position:fixed;right:8px;bottom:8px;z-index:10000;background:#fff;color:#111;padding:6px;border-radius:4px;font:14px sans-serif"><form action="${AUTH_PREFIX}logout" method="post">Signed in as @${user.login} <button type="submit">Sign out</button></form></aside>`;
  const auditFailure = status => record("request.denied", { status });
  const close = () => { shutdown.abort(); pending.clear(); sessions.clear(); attempts.clear(); };
  return { origin: origin.origin, authority: origin.host, host, handle, requireUser, accountHTML, securityHeaders, auditFailure, close };
}
