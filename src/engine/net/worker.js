// Runs a city server in a Web Worker. The page calls spawn() to start a worker from engine/city.js itself (no Blob,
// no eval) and connect() clients to it; the bundle sees it runs in that worker and calls worker() to host the server.
// Control frames on the Worker itself (same JSON envelope as rpc.js):
//   init  { data, game, rate, file } load the game's file, if any, and start the server             page -> worker
//   port  { clientId?, n? } serve one client on the transferred MessagePort, bound to clientId       page -> worker
//   drop  { n }             quietly end the calls of served port n (its relayed client left)         page -> worker
//   close {}                stop the server and close the worker                                     page -> worker
//   ready {}                the server is running                                                    worker -> page
//   fatal { s }             the server failed to start, or refused a port (on the Worker and ports)  worker -> page
"use strict";

const { Code, CityError, toStatus, fromStatus, frame, parseFrame, portEndpoint } = require("./rpc.js");
const { createServer } = require("./server.js");
const { connect } = require("./client.js");
const { defineGame } = require("../world.js");
const { withLoading } = require("../games.js");

const root = globalThis;
// The worker's name: engine/city.js loaded in a worker with this name hosts a server (see index.js).
const WORKER_NAME = "repotown-city";
// Resolved while the bundle evaluates: the worker runs this same file, plus at most the game's own file.
const SELF_URL = (() => { try { return /** @type {HTMLScriptElement} */ (root.document?.currentScript)?.src || ""; } catch { return ""; } })();

// A game file the worker may load: a same-origin .js file, as recorded by registerGame from the page's <script src>.
function gameFile(file, scope) {
  if (file == null) return null;
  let url = null;
  try { url = new URL(String(file), scope.location?.href); } catch { /* invalid */ }
  const origin = scope.location ? new URL(scope.location.href).origin : null;
  if (!url || !/^(https?|file):$/.test(url.protocol) || url.origin !== origin || !/\.js$/i.test(url.pathname)) throw new CityError(Code.INVALID_ARGUMENT, "RepoTown: a game file must be a same-origin .js file");
  return url.href;
}

/**
 * Starts a city server in a Web Worker. options: data (repository state); game, a game id or data options (see
 * defineGame; never code); rate (snapshot Hz). The worker runs engine/city.js from the page's <script src> URL and, for
 * a game registered by a game file, that same file. Returns { ready, worker, serve(endpoint, options),
 * connect(options), terminate() }.
 */
function spawn(options = {}) {
  if (typeof root.Worker !== "function" || typeof root.MessageChannel !== "function") throw new CityError(Code.UNIMPLEMENTED, "RepoTown: spawn() needs a browser with Web Workers");
  const game = options.game ?? null;
  let checked;
  try { checked = defineGame(game ?? {}); } catch (err) { throw new CityError(Code.INVALID_ARGUMENT, err.message); }
  if (checked === game) throw new CityError(Code.INVALID_ARGUMENT, "RepoTown: pass spawn() a game id or data options, not a defineGame() result");
  if (!SELF_URL) throw new CityError(Code.UNIMPLEMENTED, "RepoTown: spawn() needs engine/city.js loaded with a <script src>");
  if (checked.file === "") throw new CityError(Code.UNIMPLEMENTED, `RepoTown: game "${checked.id}" was not registered from a game file URL`);
  const w = new Worker(SELF_URL, { name: WORKER_NAME }), host = portEndpoint(w);
  let failed = null, settle;
  const ready = new Promise((resolve, reject) => { settle = { resolve, reject }; });
  ready.catch(() => {});
  const unlisten = host.listen(raw => {
    const m = parseFrame(raw);
    if (m?.k === "ready") settle.resolve(handle);
    else if (m?.k === "fatal") { failed = fromStatus(m.s); settle.reject(failed); }
  });
  w.addEventListener("error", e => {
    failed = new CityError(Code.INTERNAL, `RepoTown: worker failed: ${e.message || "could not load engine/city.js"}`);
    settle.reject(failed);
  });
  host.post(frame({ k: "init", p: { data: options.data, game, rate: options.rate, file: checked.file } }));
  const clients = new Set();
  let served = 0;
  const handle = {
    ready,
    worker: w,
    /**
     * Serves the worker's server on another endpoint ({ post, listen }, such as a room pipe link) through a new
     * MessageChannel; options.clientId binds it (see server.serve). close() quietly ends its calls on the server, in
     * order with later serve() calls (so a returning client id is free again).
     */
    serve(endpoint, serveOptions = {}) {
      endpoint = portEndpoint(endpoint);
      const { port1, port2 } = new root.MessageChannel(), n = ++served;
      host.post(frame({ k: "port", p: { clientId: serveOptions.clientId, n } }), [port2]);
      port1.onmessage = e => endpoint.post(e.data);
      const unlisten = endpoint.listen(d => port1.postMessage(d));
      return { close() { unlisten(); port1.close(); host.post(frame({ k: "drop", p: { n } })); } };
    },
    /** Connects a new client replica over its own MessageChannel; await client.ready before using it. */
    connect(clientOptions) {
      const { port1, port2 } = new root.MessageChannel();
      host.post(frame({ k: "port" }), [port2]);
      const client = connect(port1, clientOptions);
      clients.add(client);
      return client;
    },
    terminate() {
      settle.reject(new CityError(Code.CANCELLED, "RepoTown: worker terminated"));
      for (const c of clients) c.close();
      clients.clear(); unlisten();
      host.post(frame({ k: "close" }));
      w.terminate();
    },
  };
  return handle;
}

/**
 * The worker side: hosts one server for the page that spawned it, for the game named in the init frame, after loading
 * that game's file (init.file) with importScripts. scope is the worker global (or any MessagePort-like object, for
 * tests).
 */
function worker(scope = root) {
  const host = portEndpoint(scope), queued = [], served = new Map();
  let server = null, fatal = null;
  const refuse = (port, s = fatal) => { port.postMessage(frame({ k: "fatal", s })); port.close?.(); };
  // A bad clientId refuses only that port.
  const serve = (port, opts) => {
    try {
      const s = server.serve(port, opts);
      if (opts.n) served.set(opts.n, s);
    } catch (err) { refuse(port, toStatus(err)); }
  };
  const unlisten = host.listen((raw, event) => {
    const m = parseFrame(raw);
    if (!m) return;
    if (m.k === "init" && !server && !fatal) {
      try {
        const file = gameFile(m.p?.file, scope);
        if (file) {
          if (typeof scope.importScripts !== "function") throw new CityError(Code.UNIMPLEMENTED, "RepoTown: this worker cannot load game files");
          withLoading(file, () => scope.importScripts(file));
        }
        server = createServer(m.p?.data, m.p?.game ?? null, { rate: m.p?.rate ?? undefined }).start();
        host.post(frame({ k: "ready" }));
      } catch (err) {
        fatal = toStatus(err);
        host.post(frame({ k: "fatal", s: fatal }));
      }
      for (const [port, opts] of queued.splice(0)) (server ? serve(port, opts) : refuse(port));
    } else if (m.k === "port") {
      const port = event?.ports?.[0];
      if (!port) return;
      const opts = { clientId: m.p?.clientId, n: Number.isInteger(m.p?.n) ? m.p.n : 0 };
      if (server) serve(port, opts);
      else if (fatal) refuse(port);
      else queued.push([port, opts]);
    } else if (m.k === "drop") {
      served.get(m.p?.n)?.close(true);
      served.delete(m.p?.n);
      const i = queued.findIndex(([, opts]) => opts.n && opts.n === m.p?.n);
      if (i >= 0) queued.splice(i, 1)[0][0].close?.();
    } else if (m.k === "close") {
      server?.close(); unlisten();
      for (const [port] of queued.splice(0)) port.close?.();
      scope.close?.();
    }
  });
  return { get server() { return server; } };
}

module.exports = { spawn, worker, WORKER_NAME };
