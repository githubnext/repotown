// Live room server for src/runtime/serve.mjs --room: participants join from their phones on a second listener, and the host
// reads and drives the room through a token-protected API on the loopback preview server. See room.md.
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { createServer as createHttpServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { networkInterfaces } from "node:os";
import { CSS, HTML, JS } from "./phone/page.mjs";
import { encodeQR, qrPath } from "./qr.mjs";
import { acceptSocket } from "./socket.mjs";
import roomTransport from "../engine/net/transport.js";

export const LIMITS = Object.freeze({
  body: 1024, commandBody: 8192,
  streamsPerParticipant: 2, presenterStreams: 8, maxParticipants: 5000, backlog: 64 * 1024,
  // the pipe (see room.md): bodies and stream backlogs, frames per participant send, channels per stream
  pipeBody: 1024 * 1024, pipeSend: 16 * 1024, pipeBacklog: 256 * 1024, pipeFrames: 64, pipeChannels: 4,
});
export const PRESENTER_PREFIX = "/.repotown/room/api/";
/** A github.com username: 1-39 letters, digits or single inner hyphens. */
export const GITHUB_LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
/**
 * Anonymous names: anyone may join as one of the GitHub mascots instead of a username, as many times as they like.
 * They skip the GitHub lookup and show the mascot (assets/avatars/<name>.jpg) instead of a GitHub avatar.
 */
export const ANONYMOUS = Object.freeze(["mona", "ducky"]);
/** Avatar image for a validated login; phones and the host load it straight from GitHub. */
export const avatarURL = login => `https://avatars.githubusercontent.com/${login}?s=96`;
const PIPE = /^[a-z][a-z0-9_.-]{0,31}$/;
/**
 * Short join code people can type: CODE.length characters from A-Z and 0-9, 36^6 ≈ 2.2e9 codes. It can only be
 * guessed online, and the room caps wrong guesses room-wide: after CODE.guesses misses the code rotates, and after
 * CODE.rotations automatic rotations typed codes pause until the presenter picks New join code (scanning the QR
 * code keeps working). Between presenter rotations an attacker gets at most guesses × (rotations + 1) tries, a
 * ≈5e-7 chance.
 */
export const CODE = Object.freeze({ alphabet: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789", length: 6, guesses: 100, rotations: 10 });
const FLUSH_MS = 100, HEARTBEAT_MS = 20_000;

// The phone page, held in memory: the room server never reads or writes files.
const STATIC = new Map([
  ["/", [Buffer.from(HTML), "text/html; charset=utf-8"]],
  ["/phone.js", [Buffer.from(JS), "text/javascript; charset=utf-8"]],
  ["/phone.css", [Buffer.from(CSS), "text/css; charset=utf-8"]],
]);
// Phones resolve usernames against api.github.com themselves and show avatars from avatars.githubusercontent.com.
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self' https://api.github.com; " +
  "img-src 'self' data: https://avatars.githubusercontent.com; " +
  "base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

const secret = (bytes = 32) => randomBytes(bytes).toString("base64url");
const makeCode = () => Array.from({ length: CODE.length }, () => CODE.alphabet[randomInt(CODE.alphabet.length)]).join("");
/** Uppercases a typed join code and drops spaces and dashes; "" when it cannot be a join code. */
export function normalizeCode(value) {
  if (typeof value !== "string" || value.length > 32) return "";
  const code = value.toUpperCase().replace(/[\s-]+/g, "");
  return code.length === CODE.length && [...code].every(c => CODE.alphabet.includes(c)) ? code : "";
}
const digest = value => createHash("sha256").update(String(value)).digest();
/** Constant-time string comparison (both sides hashed to equal length first). */
export const sameSecret = (given, expected) => typeof given === "string" && timingSafeEqual(digest(given), digest(expected));
const fail = (status, message, headers) => Object.assign(new Error(message), { status, headers });
const bearer = req => /^Bearer ([A-Za-z0-9_-]{16,128})$/.exec(req.headers.authorization || "")?.[1];
const checkPipe = ch => {
  if (typeof ch !== "string" || !PIPE.test(ch)) throw fail(400, "pipe channel must be 1-32 lowercase letters, digits, '_', '.' or '-', starting with a letter");
  return ch;
};
/** The channels a stream subscribes to with ?pipe=a,b (none without the parameter). */
function pipesOf(req) {
  const value = new URL(req.url || "/", "http://room").searchParams.get("pipe");
  if (value === null) return null;
  const list = [...new Set(value.split(","))].map(checkPipe);
  if (list.length > LIMITS.pipeChannels) throw fail(400, `a stream can subscribe to at most ${LIMITS.pipeChannels} pipe channels`);
  return new Set(list);
}
const pipeEvent = data => `event: pipe\ndata: ${JSON.stringify(data)}\n\n`;

/** Trims a typed GitHub username and a leading "@"; "" when it cannot be a github.com login. */
export function normalizeLogin(value) {
  if (typeof value !== "string" || value.length > 64) return "";
  const login = value.trim().replace(/^@/, "");
  return GITHUB_LOGIN.test(login) ? login : "";
}

/** Token bucket: `burst` requests at once, refilled at `rate` per second. */
function bucket(burst, rate, now) {
  let tokens = burst, at = now();
  return {
    take() {
      const t = now();
      tokens = Math.min(burst, tokens + ((t - at) / 1000) * rate);
      at = t;
      if (tokens < 1) return Math.ceil((1 - tokens) / rate);
      tokens -= 1;
      return 0;
    },
    full: () => Math.min(burst, tokens + ((now() - at) / 1000) * rate) >= burst,
  };
}
function limiter(burst, rate, now, cap = 10_000) {
  const buckets = new Map();
  return key => {
    if (!buckets.has(key)) {
      if (buckets.size >= cap) for (const [k, b] of buckets) if (b.full()) buckets.delete(k);
      if (buckets.size >= cap) return 1;
      buckets.set(key, bucket(burst, rate, now));
    }
    return buckets.get(key).take();
  };
}

/**
 * Room state and HTTP handlers, independent of any listener. `join` is the public base URL phones open. `lookup(login)`
 * resolves a GitHub username for phones that could not reach api.github.com themselves (rate limited): it resolves to
 * `{ login, type }` with the canonical login, to null when no such user exists, and rejects when GitHub can't be asked.
 * serve.mjs passes room/github.mjs, which asks `gh api`; without it, such joins get 503. `mascots` maps ANONYMOUS
 * names to their JPEG bytes, served to phones at /avatars/<name>.jpg (serve.mjs reads them; this server never does).
 * @param {{ join?: string, max?: number, now?: () => number, lookup?: ((login: string) => Promise<{ login: string, type?: string } | null>) | null, mascots?: Record<string, Buffer> }} options
 */
export function createRoom({ join, max = 500, now = Date.now, lookup = null, mascots = {} } = {}) {
  if (!Number.isInteger(max) || max < 1 || max > LIMITS.maxParticipants) {
    throw new Error(`--room-max must be an integer from 1 to ${LIMITS.maxParticipants}`);
  }
  const hostToken = secret();
  let joinKey = secret(16), joinCode = makeCode(), joinInfo = null;
  // wrong typed codes against the current code, and automatic rotations since the presenter last renewed it
  let misses = 0, autoRotations = 0;
  const participants = new Map(), byToken = new Map();
  let nextId = 1, version = 0, flushTimer = null, closed = false;
  const presenterStreams = new Set();
  let participantStreamCount = 0;
  const joinLimit = limiter(20, 2, now), globalJoin = bucket(200, 50, now);
  // server-side GitHub lookups spend the presenter's gh quota: room-wide budget, cached and coalesced per login
  const lookupLimit = bucket(30, 2, now), lookups = new Map();
  const mascotFiles = new Map(ANONYMOUS.filter(name => Buffer.isBuffer(mascots[name])).map(name => [`/avatars/${name}.jpg`, mascots[name]]));
  // The pipe: opaque frames on named channels between one presenter stream per channel (its owner) and participants.
  const owners = new Map(), subscribed = new WeakMap(), caps = new WeakMap();
  const pipeLimit = limiter(40, 20, now), globalPipe = bucket(1000, 500, now);

  const joinURL = () => `${join}#k=${joinKey}`;
  const info = () => {
    if (!joinInfo) {
      const url = joinURL(), qr = encodeQR(url, { ecl: "M" });
      joinInfo = { url, base: join, key: joinKey, code: joinCode, paused: autoRotations > CODE.rotations, qr: { size: qr.size, path: qrPath(qr.modules) } };
    }
    return joinInfo;
  };
  function presenterView() {
    return {
      version, max, count: participants.size, join: info(),
      participants: [...participants.values()].map(({ id, login, avatar, anonymous }) => ({ id, login, avatar, anonymous })),
    };
  }
  /** What every participant gets, computed once per update; never holds privileged data. */
  function participantShared() {
    return {
      version, count: participants.size,
    };
  }
  function youOf(who) {
    return {
      id: who.id, login: who.login, avatar: who.avatar, anonymous: who.anonymous,
    };
  }
  const participantView = (who, shared = participantShared()) => ({ ...shared, you: youOf(who) });

  const send = (res, data) => {
    if (res.writableLength > (caps.get(res) ?? LIMITS.backlog)) return res.destroy();
    res.write(data);
  };
  function flush() {
    flushTimer = null;
    if (closed) return;
    const pdata = `data: ${JSON.stringify(presenterView())}\n\n`;
    for (const res of presenterStreams) send(res, pdata);
    // The shared part is serialized once; each participant adds only their small `you` object.
    const tail = JSON.stringify(participantShared()).slice(1);
    for (const who of participants.values()) {
      if (!who.streams.size) continue;
      const data = `data: {"you":${JSON.stringify(youOf(who))},${tail}\n\n`;
      for (const res of who.streams) send(res, data);
    }
  }
  function changed() {
    version++;
    if (!flushTimer && !closed) flushTimer = setTimeout(flush, FLUSH_MS);
  }
  const heartbeat = setInterval(() => {
    for (const res of presenterStreams) send(res, ": ping\n\n");
    for (const who of participants.values()) for (const res of who.streams) send(res, ": ping\n\n");
  }, HEARTBEAT_MS);
  heartbeat.unref();

  function removeParticipant(who) {
    participants.delete(who.id);
    byToken.delete(who.token);
    for (const res of who.streams) res.end("event: end\ndata: {}\n\n");
    changed();
  }

  function command(input) {
    const op = input?.op;
    if (op === "rotate") renew();
    else if (op === "kick") {
      const who = participants.get(input.participant);
      // The kicked phone still holds the join key, so renew the key and code to keep it from joining again.
      if (who) {
        removeParticipant(who);
        renew();
      }
    } else throw fail(400, "op must be rotate or kick");
    return presenterView();
  }

  /** Issues a new join key and code (the old ones stop working) and resets the wrong-guess budget. */
  function renew() {
    joinKey = secret(16);
    joinCode = makeCode();
    misses = autoRotations = 0;
    joinInfo = null;
    changed();
  }

  /** Checks a typed join code against the room-wide wrong-guess budget (see CODE). */
  function checkCode(value) {
    if (autoRotations > CODE.rotations) throw fail(403, "Typed join codes are paused; scan the QR code on the big screen");
    if (sameSecret(normalizeCode(value), joinCode)) return;
    if (++misses >= CODE.guesses) {
      misses = 0;
      autoRotations++;
      joinCode = makeCode();
      joinInfo = null;
      changed();
    }
    throw fail(403, "This join code is not valid; check the code on the big screen");
  }

  /** Resolves a username with `lookup` (see createRoom) to its canonical login. */
  async function resolveLogin(login) {
    const key = login.toLowerCase();
    if (!lookups.has(key)) {
      if (!lookup) throw fail(503, "Couldn't check your GitHub username; try again in a minute");
      const wait = lookupLimit.take();
      if (wait) throw fail(429, "Too many GitHub lookups; try again shortly", { "Retry-After": String(wait) });
      if (lookups.size >= 5000) lookups.clear();
      const pending = Promise.resolve().then(() => lookup(login)).catch(error => {
        lookups.delete(key);
        console.error(`room: GitHub lookup failed: ${error.message}`);
        throw fail(503, "Couldn't check your GitHub username; try again in a minute");
      });
      lookups.set(key, pending);
    }
    const found = await lookups.get(key);
    if (!found || !normalizeLogin(found.login) || found.login.toLowerCase() !== key) throw fail(404, `No GitHub user named @${login}`);
    if (found.type === "Organization") throw fail(400, `@${found.login} is an organization; enter your personal GitHub username`);
    return found.login;
  }
  const taken = login => {
    const key = login.toLowerCase();
    for (const p of participants.values()) if (p.login.toLowerCase() === key) return true;
    return false;
  };

  /**
   * Joins with `key` (from the QR code's link) or a typed `code`, and a GitHub `login`. `resolved: true` says the phone
   * already found the login on api.github.com (it sends the canonical case); otherwise the room asks `lookup`.
   * Usernames are self-declared, not authenticated, and each may be in the room once; ANONYMOUS names (any case) skip
   * the lookup and may be used by any number of participants. `ip` null: the request came
   * through the --room-url tunnel, whose address is shared by every phone.
   * @param {{ key?: string, code?: string, login?: string, resolved?: boolean }} [request]
   */
  async function joinRoom({ key, code, login, resolved } = {}, ip = "") {
    const wait = (ip === null ? 0 : joinLimit(ip)) || globalJoin.take();
    if (wait) throw fail(429, "Too many join attempts; try again shortly", { "Retry-After": String(wait) });
    if (key !== undefined) {
      if (!sameSecret(key, joinKey)) throw fail(403, "This join link is not valid; scan the code on screen again");
    } else checkCode(code);
    let name = normalizeLogin(login);
    if (!name) throw fail(400, "Enter your github.com username (letters, digits and hyphens)");
    if (participants.size >= max) throw fail(503, "The room is full");
    const anonymous = ANONYMOUS.includes(name.toLowerCase());
    if (anonymous) name = name.toLowerCase();
    else {
      if (taken(name)) throw fail(409, `@${name} is already in the room`);
      if (resolved !== true) name = await resolveLogin(name);
      if (participants.size >= max) throw fail(503, "The room is full");
      if (taken(name)) throw fail(409, `@${name} is already in the room`);
    }
    const token = secret(), who = {
      id: `p${nextId++}`, login: name, avatar: anonymous ? null : avatarURL(name), anonymous,
      token: digest(token).toString("hex"), streams: new Set(),
    };
    participants.set(who.id, who);
    byToken.set(who.token, who);
    changed();
    return { token, id: who.id, login: who.login, avatar: who.avatar, anonymous };
  }
  function participantFor(req) {
    return participantByToken(bearer(req));
  }
  function participantByToken(token) {
    const who = token && byToken.get(digest(token).toString("hex"));
    if (!who) throw fail(401, "Not joined");
    return who;
  }
  const listening = (who, ch) => [...who.streams].some(res => subscribed.get(res)?.has(ch));
  /** A participant's frames to the presenter stream that owns the channel.
   * @param {{id: string, streams: Set<object>}} who
   * @param {{ ch?: string, data?: string[] }} [request]
   */
  function forward(who, { ch, data } = {}) {
    const wait = pipeLimit(who.id) || globalPipe.take();
    if (wait) throw fail(429, "Slow down", { "Retry-After": String(wait) });
    checkPipe(ch);
    if (!Array.isArray(data) || !data.length || data.length > LIMITS.pipeFrames || data.some(d => typeof d !== "string")) {
      throw fail(400, `pipe data must be 1-${LIMITS.pipeFrames} strings`);
    }
    // Replies go to the participant's events stream, so it must be open first.
    if (!listening(who, ch)) throw fail(409, `Open /api/events?pipe=${ch} before sending on it`);
    const owner = owners.get(ch);
    if (!owner) throw fail(409, `Nothing is listening on pipe channel ${ch}`);
    send(owner, pipeEvent({ ch, from: who.id, data }));
    return { ok: true };
  }
  /** The presenter's frames to participants: messages is [[participant id, frame], ...]. Reports who is gone.
   * @param {{ ch?: string, messages?: [string, string][] }} [request]
   */
  function deliver({ ch, messages } = {}) {
    checkPipe(ch);
    if (!Array.isArray(messages) || messages.some(m => !Array.isArray(m) || m.length !== 2 || typeof m[0] !== "string" || typeof m[1] !== "string")) {
      throw fail(400, "pipe messages must be [participant id, string] pairs");
    }
    const byWho = new Map();
    for (const [to, data] of messages) (byWho.get(to) || byWho.set(to, []).get(to)).push(data);
    let sent = 0;
    const gone = [];
    for (const [to, data] of byWho) {
      const who = participants.get(to), streams = who ? [...who.streams].filter(res => subscribed.get(res)?.has(ch)) : [];
      if (!streams.length) gone.push(to);
      const event = pipeEvent({ ch, data });
      for (const res of streams) send(res, event);
      sent += streams.length ? data.length : 0;
    }
    return { sent, gone };
  }
  /** A presenter stream ended: its channels have no owner, so participants on them learn the game is gone. */
  function release(res) {
    for (const [ch, owner] of owners) {
      if (owner !== res) continue;
      owners.delete(ch);
      const event = pipeEvent({ ch, closed: true });
      for (const who of participants.values()) for (const s of who.streams) if (subscribed.get(s)?.has(ch)) send(s, event);
    }
  }

  function stream(res, set, first, onClose, pipes = null, cap = LIMITS.pipeBacklog) {
    if (pipes) {
      subscribed.set(res, pipes);
      caps.set(res, cap);
    }
    set.add(res);
    const done = () => {
      if (set.delete(res)) onClose?.();
    };
    res.onClose(done);
    res.write(`retry: 2000\ndata: ${JSON.stringify(first)}\n\n`);
  }

  function subscribe(req, res, who) {
    const pipes = pipesOf(req);
    if (who) {
      if (participantStreamCount >= max * LIMITS.streamsPerParticipant) throw fail(503, "Too many connections");
      if (who.streams.size >= LIMITS.streamsPerParticipant) [...who.streams][0].end();
      participantStreamCount++;
      stream(res, who.streams, participantView(who), () => {
        participantStreamCount--;
        for (const ch of pipes || []) if (!listening(who, ch)) owners.get(ch) && send(owners.get(ch), pipeEvent({ ch, from: who.id, closed: true }));
      }, pipes);
      if (pipes?.has("city-play") && owners.has("city-play")) send(res, pipeEvent({ ch: "city-play", open: true }));
      return;
    }
    if (presenterStreams.size >= LIMITS.presenterStreams) throw fail(429, "Too many presenter streams");
    for (const ch of pipes || []) if (owners.has(ch)) throw fail(409, `Another presenter window serves pipe channel ${ch}`);
    stream(res, presenterStreams, presenterView(), () => release(res), pipes, LIMITS.pipeBody);
    for (const ch of pipes || []) {
      owners.set(ch, res);
      if (ch === "city-play") {
        const event = pipeEvent({ ch, open: true });
        for (const who of participants.values()) for (const s of who.streams) if (subscribed.get(s)?.has(ch)) send(s, event);
      }
    }
  }

  // A long poll holds its subscription between HTTP responses so pipe frames and ownership survive the gap.
  const polling = new Map();
  function events(req, res, who = null) {
    const id = req.headers["x-room-poll"];
    if (!id) {
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("X-Accel-Buffering", "no");
      res.onClose = fn => res.on("close", fn);
      subscribe(req, res, who);
      return;
    }
    if (id !== "new") {
      const poll = polling.get(id);
      if (!poll || poll.who !== who) throw fail(410, "Room stream expired");
      if (req.headers["x-room-close"]) {
        poll.end();
        return res.writeHead(204).end();
      }
      return poll.wait(res);
    }
    const key = secret();
    let pending = null, queue = "", timer, done;
    function flush() {
      if (!pending || !queue) return;
      const response = pending;
      pending = null;
      response.writeHead(200, { "X-Room-Poll": key, "Content-Type": "text/plain; charset=utf-8" });
      response.end(queue);
      queue = "";
      poll.writableLength = 0;
      timer = setTimeout(() => poll.end(), 15_000);
      timer.unref();
    }
    const poll = {
      who, writableLength: 0,
      onClose(fn) { done = fn; },
      wait(response) {
        if (pending) throw fail(409, "Poll already in progress");
        clearTimeout(timer);
        pending = response;
        response.once("close", () => { if (pending === response) poll.end(); });
        flush();
      },
      write(data) {
        queue += data;
        flush();
        poll.writableLength = Buffer.byteLength(queue);
      },
      destroy() { poll.end(); },
      end(data) {
        if (!polling.delete(key)) return;
        if (data) poll.write(data);
        clearTimeout(timer);
        pending?.destroy();
        done();
      },
    };
    subscribe(req, poll, who);
    polling.set(key, poll);
    poll.wait(res);
  }

  const sockets = new Set();
  function upgrade(req, socket, head, presenter, origins) {
    const path = presenter ? `${PRESENTER_PREFIX}events` : "/api/events";
    if (closed || req.url.split("?")[0] !== path) return socket.destroy();
    try { sameOrigin(req, origins); } catch { return socket.destroy(); }
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    let ready = false, who = null;
    acceptSocket(req, socket, head, (presenter ? LIMITS.pipeBody : LIMITS.pipeSend) + 64, (peer, text) => {
      let id = 0;
      try {
        if (!ready) {
          if (presenter) {
            if (!sameSecret(text, hostToken)) throw fail(401, "Presenter token required");
          } else who = participantByToken(text);
          subscribe(req, peer, who);
          ready = true;
          return;
        }
        const match = /^(\d{1,12}) (command|pipe|send)\n/.exec(text);
        if (!match) return peer.destroy();
        id = Number(match[1]);
        const op = match[2], body = text.slice(match[0].length);
        const limit = presenter ? (op === "pipe" ? LIMITS.pipeBody : LIMITS.commandBody) : (op === "send" ? LIMITS.pipeSend : LIMITS.body);
        if (Buffer.byteLength(body) > limit) throw fail(413, "Request body is too large");
        const data = parseBody(body);
        let result;
        if (presenter && op === "command") result = command(data);
        else if (presenter && op === "pipe") result = deliver(data);
        else if (!presenter && op === "send") result = forward(who, data);
        else throw fail(403, "Operation not allowed");
        send(peer, JSON.stringify({ id, status: 200, result }));
      } catch (error) {
        if (!error.status) console.error(`room: ${error.message}`);
        send(peer, JSON.stringify({ id, status: error.status || 500, retry: error.headers?.["Retry-After"],
          result: { error: error.status ? error.message : "Internal error" } }));
        if (!ready) peer.end();
      }
    });
  }

  /** Handles /.repotown/room/api/* on the loopback preview server (Host already checked by serve.mjs). */
  async function presenter(req, res) {
    headers(res);
    try {
      sameOrigin(req, [`http://${req.headers.host}`]);
      const path = (req.url || "").split("?")[0].slice(PRESENTER_PREFIX.length);
      if (path === "transport.js" && req.method === "GET") {
        res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" });
        return res.end(`export default ${roomTransport}`);
      }
      // No secret: lets a window opened without the presenter token show the room and its joined count.
      if (path === "status" && req.method === "GET") return json(res, 200, { room: true, count: participants.size });
      if (!sameSecret(bearer(req), hostToken)) throw fail(401, "Presenter token required");
      if (path === "state" && req.method === "GET") return json(res, 200, presenterView());
      if (path === "events" && req.method === "GET") return events(req, res);
      if (path === "command" && req.method === "POST") return json(res, 200, command(await body(req, LIMITS.commandBody)));
      if (path === "pipe" && req.method === "POST") return json(res, 200, deliver(await body(req, LIMITS.pipeBody)));
      if (["state", "events", "command", "pipe"].includes(path)) throw fail(405, "Method not allowed");
      throw fail(404, "Not found");
    } catch (error) {
      problem(res, error);
    }
  }

  /**
   * Handles every request on the participant listener. `origin(req)` lists allowed
   * Origins; `client` keys the per-address join limit (null: the shared tunnel address, global limit only).
   */
  async function participant(req, res, origin, client = req.socket.remoteAddress) {
    headers(res);
    try {
      const path = (req.url || "").split("?")[0];
      if (req.method === "GET" || req.method === "HEAD") {
        const mascot = mascotFiles.get(path);
        if (mascot) {
          res.writeHead(200, { "Content-Type": "image/jpeg", "Content-Length": mascot.length, "Cache-Control": "public, max-age=86400" });
          return res.end(req.method === "HEAD" ? undefined : mascot);
        }
        const asset = STATIC.get(path);
        if (asset) {
          const [data, type] = asset;
          res.writeHead(200, { "Content-Type": type, "Content-Length": data.length });
          return res.end(req.method === "HEAD" ? undefined : data);
        }
        if (path === "/api/events" && req.method === "GET") {
          return events(req, res, participantFor(req));
        }
        throw fail(404, "Not found");
      }
      if (req.method !== "POST") throw fail(405, "Method not allowed", { Allow: "GET, HEAD, POST" });
      sameOrigin(req, origin(req));
      if (path === "/api/join") return json(res, 200, await joinRoom(await body(req, LIMITS.body), client));
      if (path === "/api/send") {
        const who = participantFor(req);
        return json(res, 200, forward(who, await body(req, LIMITS.pipeSend)));
      }
      if (path === "/api/leave") {
        removeParticipant(participantFor(req));
        return json(res, 200, { ok: true });
      }
      throw fail(404, "Not found");
    } catch (error) {
      problem(res, error);
    }
  }

  function close() {
    closed = true;
    clearTimeout(flushTimer);
    clearInterval(heartbeat);
    owners.clear();
    for (const socket of sockets) socket.destroy();
    for (const res of presenterStreams) res.end();
    for (const who of participants.values()) for (const res of who.streams) res.end();
  }

  return {
    hostToken, presenter, participant, upgrade, command, close, join: joinRoom,
    joinKey: () => joinKey, joinCode: () => joinCode, joinURL, state: presenterView,
  };
}

function headers(res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Content-Security-Policy", CSP);
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
}
function json(res, status, data) {
  const text = JSON.stringify(data);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Content-Length": Buffer.byteLength(text) });
  res.end(text);
}
function problem(res, error) {
  const status = error.status || 500;
  if (status === 500) console.error(`room: ${error.message}`);
  if (res.headersSent) return res.destroy();
  for (const [k, v] of Object.entries(error.headers || {})) res.setHeader(k, v);
  if (status === 413) res.setHeader("Connection", "close");
  json(res, status, { error: status === 500 ? "Internal error" : error.message });
}
/** Rejects cross-site requests: browsers send Origin/Sec-Fetch-Site on fetch(), and they must match this server. */
function sameOrigin(req, allowed) {
  const origin = req.headers.origin, site = req.headers["sec-fetch-site"];
  if (site && site !== "same-origin" && site !== "none") throw fail(403, "Cross-site request rejected");
  if (origin !== undefined && !allowed.includes(origin)) throw fail(403, "Cross-origin request rejected");
}
async function body(req, limit) {
  if (!/^application\/json(\s*;|$)/i.test(req.headers["content-type"] || "")) throw fail(415, "Content-Type must be application/json");
  if (Number(req.headers["content-length"] || 0) > limit) throw fail(413, "Request body is too large");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw fail(413, "Request body is too large");
    chunks.push(chunk);
  }
  return parseBody(Buffer.concat(chunks).toString("utf8"));
}
function parseBody(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw fail(400, "Body must be JSON");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw fail(400, "Body must be a JSON object");
  return data;
}

const WILDCARD = new Set(["0.0.0.0", "::", ""]);
/** Interface addresses the participant listener answers to, and the address phones should open. */
export function lanAddresses(host) {
  if (!WILDCARD.has(host)) return { hosts: [host], preferred: host };
  const all = Object.values(networkInterfaces()).flat().filter(Boolean)
    .filter(a => a.family === "IPv4" || (host === "::" && a.family === "IPv6" && !a.address.startsWith("fe80")));
  const hosts = all.map(a => a.address);
  const preferred = all.find(a => a.family === "IPv4" && !a.internal)?.address || "127.0.0.1";
  return { hosts: [...new Set(["127.0.0.1", ...hosts])], preferred };
}
const hostPort = (address, port) => `${address.includes(":") ? `[${address}]` : address}:${port}`;

/** Validates --room-url: an http(s) origin with no path, query, fragment or credentials. */
export function parseRoomURL(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("--room-url must be an absolute http(s) URL");
  }
  if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password ||
    url.pathname !== "/" || url.search || url.hash) {
    throw new Error("--room-url must be an http(s) origin such as https://room.example.com, without a path");
  }
  return url;
}

/**
 * Starts the participant listener. `tls` holds the PEM certificate and key contents (serve.mjs reads the
 * --room-cert/--room-key files); the room server itself never touches the file system.
 * `lookup` and `mascots` are createRoom's GitHub username lookup and anonymous avatars.
 * @param {{ host?: string, port?: number, url?: string, tls?: { cert: string|Buffer, key: string|Buffer }, max?: number, lookup?: any, mascots?: Record<string, Buffer>, now?: () => number }} options
 */
export async function startRoom({ host = "0.0.0.0", port = 4330, url, tls = null, max = 500, lookup = null, mascots = {}, now } = {}) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("--room-port must be an integer from 0 to 65535");
  if (tls && !(tls.cert && tls.key)) throw new Error("--room-cert and --room-key must be used together");
  const publicURL = url === undefined ? undefined : parseRoomURL(url);
  const options = { maxHeaderSize: 8192, requestTimeout: 15_000, headersTimeout: 10_000, keepAliveTimeout: 5_000 };
  let hosts = new Set(), room;
  const scheme = tls ? "https" : "http";
  const origin = r => [`${scheme}://${r.headers.host.toLowerCase()}`, ...(publicURL ? [publicURL.origin] : [])];
  const handler = (req, res) => {
    const reqHost = (req.headers.host || "").toLowerCase();
    if (!hosts.has(reqHost)) {
      res.writeHead(421, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
      return res.end("421: Unknown host\n");
    }
    if (tls) res.setHeader("Strict-Transport-Security", "max-age=31536000");
    // A tunnel (cloudflared, devtunnel) connects from loopback for every phone, so its address keys no per-address limit.
    const remote = req.socket.remoteAddress || "";
    const tunneled = publicURL && reqHost === publicURL.host && /^(127\.|::1$|::ffff:127\.)/.test(remote);
    room.participant(req, res, origin, tunneled ? null : remote);
  };
  const server = tls ? createHttpsServer({ ...options, cert: tls.cert, key: tls.key }, handler) : createHttpServer(options, handler);
  server.maxHeadersCount = 64;
  server.maxRequestsPerSocket = 1000;
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.removeListener("error", reject);
      resolve();
    });
  });
  const bound = /** @type {{port: number}} */ (server.address()).port;
  const { hosts: addresses, preferred } = lanAddresses(host);
  hosts = new Set([...addresses.map(a => hostPort(a, bound)), `localhost:${bound}`].map(h => h.toLowerCase()));
  if (publicURL) hosts.add(publicURL.host);
  const join = publicURL ? publicURL.href : `${scheme}://${hostPort(preferred, bound)}/`;
  // `now` (tests): the room's clock for rate limits
  room = createRoom({ join, max, lookup, mascots, ...(now ? { now } : {}) });
  server.on("upgrade", (req, socket, head) => {
    if (!hosts.has((req.headers.host || "").toLowerCase())) return socket.destroy();
    room.upgrade(req, socket, head, false, origin(req));
  });
  const close = server.close.bind(server);
  server.close = callback => {
    room.close();
    server.closeAllConnections();
    return close(callback);
  };
  const plaintext = !tls && !(publicURL?.protocol === "https:") && !["127.0.0.1", "::1", "localhost"].includes(host);
  return { server, room, join, hosts: [...hosts], plaintext };
}
