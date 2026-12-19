// Carries city RPC frames over a live room pipe, the same channel the room server already holds
// open to every participant. The presenter page hosts the server with hostRoom(); a participant reaches it through
// roomEndpoint(), an endpoint for connect(). The room relays frames untouched, and the server binds each
// participant's connection to its room id, so a participant can only read and write as itself.
import { Code, CityError, frame, parseFrame, toStatus } from "./rpc.js";
import { SERVICE } from "./server.js";
import roomTransport from "./transport.js";

const MAX_FRAMES = 64, MAX_BODY = 15 * 1024, WATCH = `/${SERVICE}/Watch`;
const encoder = new TextEncoder();
const utf8 = s => encoder.encode(s).length; // the room limits bodies in bytes
const PART_CHARS = 256 * 1024, MAX_PARTS = 32;

// A serialized JSON slice takes at most three UTF-8 bytes per code unit in the
// pipe's outer JSON (plus boundary surrogate escapes), below the 960 KiB batch.
function sendFrame(pipe, to, data) {
  if (data.length <= PART_CHARS) {
    pipe.send(to, data);
    return;
  }
  const count = Math.ceil(data.length / PART_CHARS);
  if (count > MAX_PARTS) {
    pipe.send(to, frame({ k: "fatal", s: { code: Code.UNAVAILABLE, message: "RepoTown: room response too large" } }));
    return;
  }
  for (let i = 0; i < count; i++) pipe.send(to, `~city:${i}/${count}:` + data.slice(i * PART_CHARS, (i + 1) * PART_CHARS));
}

// The host owns the connection and credentials. Never open or close a host socket here.
function sharedRoom(room) {
  return room ?? globalThis.RepoTownRoom ?? globalThis.CracktroRoom;
}

function roomActive(room) {
  try {
    const connection = sharedRoom(room);
    return !!connection && connection.status?.() !== "off";
  } catch { return true; } // Never enable writes when room state is unknown.
}

/**
 * Hosts target (a createServer() server or a spawn() handle) for the participants of the live room. options: room
 * (defaults to the page's room), channel (pipe channel, default "city"), onError(err), cardSeats(participantId)
 * (trusted host-assigned game-to-seat map).
 * Each participant gets its own endpoint, bound to its participant id, when its first frame arrives; it ends when the
 * participant leaves the channel, and a participant's new Watch (a reconnect) replaces it, since the participant id
 * names one replica. Returns { close() }.
 */
function hostRoom(target, options = {}) {
  const room = sharedRoom(options.room);
  if (typeof room?.pipe !== "function") throw new CityError(Code.FAILED_PRECONDITION, "RepoTown: hostRoom needs a room with pipe()");
  if (typeof target?.serve !== "function") throw new CityError(Code.INVALID_ARGUMENT, "RepoTown: hostRoom needs a server from createServer() or spawn()");
  const links = new Map();
  const drop = from => {
    const link = links.get(from);
    if (!link) return;
    links.delete(from);
    link.served?.close(true);
  };
  const pipe = room.pipe(options.channel ?? "city", {
    message(from, data) {
      let link = links.get(from);
      const m = typeof data === "string" && data.includes(WATCH) ? parseFrame(data) : null;
      if (m?.k === "call" && m.m === WATCH) {
        if (link?.watching) { drop(from); link = null; }
        if (link) link.watching = true;
      }
      if (!link) {
        const listeners = new Set();
        link = { watching: m?.k === "call" && m.m === WATCH, deliver: d => { for (const fn of [...listeners]) fn(d); } };
        links.set(from, link);
        const endpoint = { post: d => sendFrame(pipe, from, d), listen(fn) { listeners.add(fn); return () => listeners.delete(fn); } };
        try {
          const seats = options.cardSeats?.(from);
          if (seats !== undefined && (!seats || typeof seats !== "object" || Array.isArray(seats) ||
              Object.keys(seats).length > 32 || Object.values(seats).some(seat => ![0, 1, null].includes(seat))))
            throw new CityError(Code.INVALID_ARGUMENT, "RepoTown: invalid card-game seat assignments");
          const cardSeat = seats === undefined ? undefined : id => Object.hasOwn(seats, id) ? seats[id] : undefined;
          link.served = target.serve(endpoint, { clientId: from, cardSeats: seats, cardSeat });
        } catch (err) {
          links.delete(from);
          pipe.send(from, frame({ k: "fatal", s: toStatus(err) }));
          return;
        }
      }
      link.deliver(data);
    },
    leave: drop,
    reset() { for (const from of [...links.keys()]) drop(from); },
    error(err) { options.onError?.(err); },
  });
  return { close() { for (const from of [...links.keys()]) drop(from); pipe.close(); } };
}

/**
 * Endpoint for connect() that reaches a hostRoom() server as a joined room participant. options: url (the room
 * origin), token (from POST /api/join), channel (default "city"), fetch. Frames sent before the pipe stream opens
 * wait for it; the connection fails with UNAVAILABLE when the stream or the host goes away. A participant already
 * listening to this channel can lend { post, subscribe } instead of handing over a URL and token.
 */
function roomEndpoint(options = {}) {
  const { channel = "city", connection } = options;
  const doFetch = options.fetch ?? globalThis.fetch;
  if (connection != null) {
    if (typeof connection.post !== "function" || typeof connection.subscribe !== "function")
      throw new CityError(Code.INVALID_ARGUMENT, "RepoTown: shared participant connection needs post and subscribe");
  } else if (typeof doFetch !== "function" || !options.url || !options.token)
    throw new CityError(Code.INVALID_ARGUMENT, "RepoTown: roomEndpoint needs url, token and fetch");
  const listeners = new Set(), abort = new AbortController();
  const parts = [];
  let expected = 0;
  let queue = [], open = false, sending = false, closed = false, send, openingRetries = 3;
  const emit = d => { for (const fn of [...listeners]) fn(d); };
  const fail = message => {
    if (closed) return;
    closed = true; queue = []; parts.length = 0;
    abort.abort();
    emit(frame({ k: "fatal", s: { code: Code.UNAVAILABLE, message: `RepoTown: ${message}` } }));
  };
  function receive(event) {
    if (closed || event?.ch !== channel) return;
    if (event.closed) return fail("the room host left");
    // One ordered stream per participant. Only complete frames reach RPC and return Watch credit.
    for (const d of Array.isArray(event.data) ? event.data : []) {
      if (typeof d !== "string") {
        if (parts.length) return fail("invalid room response fragment");
        continue;
      }
      if (!parts.length && !d.startsWith("~city:")) { emit(d); continue; }
      const header = /^~city:(\d+)\/(\d+):/.exec(d);
      if (!header || Number(header[1]) !== parts.length) return fail("missing room response fragment");
      const count = Number(header[2]), part = d.slice(header[0].length);
      if (count < 2 || count > MAX_PARTS || (parts.length && count !== expected) ||
          !part.length || part.length > PART_CHARS || (parts.length + 1 < count && part.length !== PART_CHARS))
        return fail("invalid room response fragment");
      expected = count;
      parts.push(part);
      if (parts.length === expected) emit(parts.splice(0).join(""));
    }
  }

  async function flush() {
    if (sending || !open || closed) return;
    sending = true;
    try {
      while (queue.length && !closed) {
        let size = 40, n = 0;
        for (let len; n < queue.length && n < MAX_FRAMES && size + (len = utf8(JSON.stringify(queue[n])) + 1) <= MAX_BODY; n++) size += len;
        if (!n) {
          // One frame over the pipe's body limit: fail that call locally instead of the whole connection.
          const id = parseFrame(queue.shift())?.id;
          if (typeof id === "number") emit(frame({ k: "end", id, s: { code: Code.INVALID_ARGUMENT, message: "RepoTown: request too large for the room pipe" } }));
          continue;
        }
        const res = await send("send", JSON.stringify({ ch: channel, data: queue.slice(0, n) }));
        // The presenter may still be reopening its stream to claim this channel.
        if (res.status === 409 && openingRetries > 0) {
          openingRetries--;
          await new Promise(r => setTimeout(r, 100));
          continue;
        }
        if (res.status === 429) {
          await new Promise(r => setTimeout(r, 1000 * Math.min(5, Number(res.headers.get("retry-after")) || 1)));
          continue;
        }
        if (!res.ok) return fail(`room pipe send failed (${res.status})`);
        openingRetries = 0;
        queue.splice(0, n);
      }
    } catch (err) { fail(`room pipe send failed (${err?.message || err})`); } finally { sending = false; }
  }

  async function stream() {
    const base = String(options.url).replace(/\/+$/, "");
    const res = await roomTransport(`${base}/api/events?pipe=${encodeURIComponent(channel)}`, options.token, abort.signal,
      doFetch, options.fetch ? null : globalThis.WebSocket);
    if (!res.ok || !res.body) return fail(`room pipe stream refused (${res.status})`);
    send = res.post;
    const reader = res.body.getReader(), decoder = new TextDecoder();
    let buffer = "", type = "message", data = [];
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl;
      while ((nl = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, nl).replace(/\r$/, "");
        buffer = buffer.slice(nl + 1);
        if (line.startsWith("event:")) type = line.slice(6).trim();
        else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
        else if (!line) {
          if (!open && data.length) { open = true; flush(); }
          if (type === "pipe" && data.length) {
            let event = null;
            try { event = JSON.parse(data.join("\n")); } catch { /* ignore malformed events */ }
            receive(event);
          }
          type = "message"; data = [];
        }
      }
    }
    fail("the room stream ended");
  }

  if (connection) {
    send = connection.post.bind(connection);
    connection.subscribe(channel, receive, abort.signal);
    open = true;
  } else stream().catch(err => fail(`room pipe stream failed (${err?.message || err})`));

  return {
    post(d) { if (!closed) { queue.push(String(d)); flush(); } },
    listen(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    close() { closed = true; queue = []; parts.length = 0; abort.abort(); },
  };
}

export { hostRoom, roomEndpoint, sharedRoom, roomActive };
