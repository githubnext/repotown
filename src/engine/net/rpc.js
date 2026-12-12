// gRPC-style RPC over MessagePort-like endpoints, with the same JSON text frames as engine/sim.js:
//   call   { m: "/pkg.Service/Method", t: timeoutMs, p }  request (HEADERS + DATA)        client -> server
//   msg    { p }                    one streamed response message                        server -> client
//   end    { p?, s: status }        unary response (p) or stream trailer (grpc-status)   server -> client
//   cancel {}                       client cancels call id (RST_STREAM)                  client -> server
//   ack    { n }                    stream credit (WINDOW_UPDATE)                        client -> server
//   fatal  { s }                    the server failed; every call fails with s           server -> client
// Unary calls and server streams only; payloads are plain JSON validated by the handlers (see spec/city.proto).
"use strict";

const Code = Object.freeze({ OK: 0, CANCELLED: 1, UNKNOWN: 2, INVALID_ARGUMENT: 3, DEADLINE_EXCEEDED: 4, NOT_FOUND: 5, ALREADY_EXISTS: 6,
  PERMISSION_DENIED: 7, FAILED_PRECONDITION: 9, ABORTED: 10, UNIMPLEMENTED: 12, INTERNAL: 13, UNAVAILABLE: 14 });
const NAMES = Object.fromEntries(Object.entries(Code).map(([k, v]) => [v, k]));

/** An RPC failure with a gRPC status code (err.code is the number, err.status its name). */
class CityError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "CityError"; this.code = code; this.status = NAMES[code] || "UNKNOWN";
  }
}
// Validation errors from normalize() and the op checks are the caller's fault: INVALID_ARGUMENT.
const toStatus = e => ({ code: e instanceof CityError ? e.code : Code.INVALID_ARGUMENT, message: String(e?.message || e).slice(0, 500) });
const fromStatus = s => new CityError(Number.isInteger(s?.code) ? s.code : Code.UNKNOWN, String(s?.message || "RPC failed"));
const OK = Object.freeze({ code: Code.OK, message: "" });

const frame = env => JSON.stringify({ cs: 1, ...env });
const parseFrame = d => {
  if (typeof d !== "string" || !d.startsWith('{"cs":1')) return null;
  try { const m = JSON.parse(d); return m && m.cs === 1 && typeof m.k === "string" ? m : null; } catch { return null; }
};

/** Adapts a Worker, MessagePort or worker global to { post(frame, transfer), listen(fn) -> unlisten, close() }. */
function portEndpoint(port) {
  if (typeof port?.post === "function" && typeof port.listen === "function") return port;
  if (typeof port?.postMessage !== "function" || typeof port.addEventListener !== "function") throw new CityError(Code.INVALID_ARGUMENT, "RepoTown: endpoint must be a MessagePort, a Worker or { post, listen }");
  return {
    post: (m, transfer) => port.postMessage(m, transfer || []),
    listen(fn) {
      const h = e => fn(e.data, e);
      port.addEventListener("message", h);
      port.start?.();
      return () => port.removeEventListener("message", h);
    },
    close: () => port.close?.(),
  };
}

/**
 * Serves methods on an endpoint. methods maps "/pkg.Service/Method" to { stream?, handler(request, ctx) }; unary
 * handlers return the response, stream handlers call ctx.stream.send(msg) (false once the call is gone) and may set
 * ctx.stream.onAck(n) to learn about returned credit. ctx.onCancel(fn) runs when the call ends without a clean finish.
 */
function serve(endpoint, methods) {
  endpoint = portEndpoint(endpoint);
  const calls = new Map();
  const post = msg => endpoint.post(frame(msg));
  // Ends a call: trailers (and a unary payload) go to the client unless it cancelled; cleanups run on failure.
  const end = (id, status, payload, notify = true) => {
    const call = calls.get(id);
    if (!call) return;
    calls.delete(id); clearTimeout(call.timer);
    if (status.code !== Code.OK) for (const fn of call.cancel) { try { fn(status); } catch { /* keep cleaning up */ } }
    if (notify) post(payload === undefined ? { k: "end", id, s: status } : { k: "end", id, s: status, p: payload });
  };
  const unlisten = endpoint.listen(raw => {
    const msg = parseFrame(raw);
    if (!msg) return;
    const { id } = msg;
    if (msg.k === "cancel") return end(id, { code: Code.CANCELLED, message: "call cancelled by client" }, undefined, false);
    if (msg.k === "ack") { const s = calls.get(id)?.stream; if (s?.onAck) s.onAck(Math.max(1, msg.n | 0)); return; }
    if (msg.k !== "call" || typeof id !== "number" || calls.has(id)) return;
    const call = { cancel: [], timer: null, stream: null };
    calls.set(id, call);
    if (msg.t > 0) call.timer = setTimeout(() => end(id, { code: Code.DEADLINE_EXCEEDED, message: `deadline of ${msg.t}ms exceeded` }), msg.t);
    const m = Object.prototype.hasOwnProperty.call(methods, msg.m) ? methods[msg.m] : null;
    if (!m) return end(id, { code: Code.UNIMPLEMENTED, message: `unknown method ${msg.m}` });
    const ctx = { id, onCancel(fn) {
      // A synchronous endpoint may cancel while the handler is sending its initial snapshot.
      if (calls.get(id) === call) call.cancel.push(fn);
      else fn({ code: Code.CANCELLED, message: "call already ended" });
    } };
    if (m.stream) {
      call.stream = ctx.stream = {
        send(value) {
          if (calls.get(id) !== call) return false;
          try { post({ k: "msg", id, p: value }); }
          catch (err) {
            // A broken transport cannot carry trailers. Release the stream and its deadline locally.
            if (calls.get(id) === call) end(id, { code: Code.UNAVAILABLE, message: "stream delivery failed" }, undefined, false);
            throw err;
          }
          return true;
        },
        end(status = OK) { end(id, status); },
        onAck: null,
      };
    }
    let out;
    try { out = m.handler(msg.p ?? {}, ctx); } catch (e) { return end(id, toStatus(e)); }
    Promise.resolve(out).then(v => { if (!m.stream) end(id, OK, v ?? {}); }, e => end(id, toStatus(e)));
  });
  return {
    calls,
    /** Ends every call with UNAVAILABLE; quiet skips telling the client (its transport is gone or taken over). */
    close(quiet = false) { unlisten(); for (const id of [...calls.keys()]) end(id, { code: Code.UNAVAILABLE, message: "server closed" }, undefined, !quiet); },
  };
}

/**
 * Client half: call(path, request, { timeout, onMessage }) returns a promise of the unary response (or of a stream's
 * clean end) with a cancel() method. close() fails every pending call with UNAVAILABLE.
 */
function channel(endpoint) {
  endpoint = portEndpoint(endpoint);
  let serial = 0, closed = null;
  const pending = new Map();
  const drop = id => { const c = pending.get(id); if (!c) return null; pending.delete(id); clearTimeout(c.timer); return c; };
  const unlisten = endpoint.listen(raw => {
    const msg = parseFrame(raw);
    if (!msg) return;
    if (msg.k === "fatal") { api.close(fromStatus(msg.s)); return; }
    const call = pending.get(msg.id);
    if (!call) return;
    if (msg.k === "msg" && call.onMessage) {
      try { call.onMessage(msg.p); } catch (e) { drop(msg.id); endpoint.post(frame({ k: "cancel", id: msg.id })); call.reject(e); return; }
      // Credit returns from a later task so a busy stream cannot starve timers and input (as in engine/sim.js).
      setTimeout(() => { if (pending.has(msg.id) && !closed) endpoint.post(frame({ k: "ack", id: msg.id, n: 1 })); }, 0);
    } else if (msg.k === "end") {
      drop(msg.id);
      if (msg.s?.code !== Code.OK) call.reject(fromStatus(msg.s));
      else call.resolve(msg.p);
    }
  });
  /** @returns {Promise<unknown> & { cancel?: () => void }} */
  function call(path, request, opts = {}) {
    if (closed) return Promise.reject(closed);
    const id = ++serial, timeout = opts.timeout > 0 ? opts.timeout : 0;
    const entry = { onMessage: opts.onMessage, timer: null, resolve: null, reject: null };
    const promise = new Promise((resolve, reject) => { entry.resolve = resolve; entry.reject = reject; });
    pending.set(id, entry);
    const abort = e => { if (drop(id)) { if (!closed) endpoint.post(frame({ k: "cancel", id })); entry.reject(e); } };
    if (timeout) entry.timer = setTimeout(() => abort(new CityError(Code.DEADLINE_EXCEEDED, `${path}: deadline of ${timeout}ms exceeded`)), timeout);
    endpoint.post(frame({ k: "call", id, m: path, t: timeout, p: request }));
    return Object.assign(promise, { cancel: () => abort(new CityError(Code.CANCELLED, `${path}: cancelled`)) });
  }
  const api = {
    call,
    pending,
    get closed() { return closed; },
    close(e = new CityError(Code.UNAVAILABLE, "channel closed")) {
      if (closed) return;
      for (const id of [...pending.keys()]) { const c = drop(id); endpoint.post(frame({ k: "cancel", id })); c.reject(e); }
      closed = e;
      unlisten();
    },
  };
  return api;
}

module.exports = { Code, CityError, toStatus, fromStatus, frame, parseFrame, portEndpoint, serve, channel };
