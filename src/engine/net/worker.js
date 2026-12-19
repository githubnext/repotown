// The engine entry module hosts the server in a named module worker.
// Control frames on the Worker itself (same JSON envelope as rpc.js):
//   init  { data, game, rate } start the server                                                    page -> worker
//   port  { clientId?, n? } serve one client on the transferred MessagePort, bound to clientId       page -> worker
//   drop  { n }             quietly end the calls of served port n (its relayed client left)         page -> worker
//   card  { n, entry }      register a match from trusted host data                                 page -> worker
//   cardCheckpoint { n, id } obtain a private host checkpoint                                      page -> worker
//   cardResult { n, s? }    confirm or reject a registration                                       worker -> page
//   close {}                stop the server and close the worker                                     page -> worker
//   ready {}                the server is running                                                    worker -> page
//   fatal { s }             the server failed to start, or refused a port (on the Worker and ports)  worker -> page
import { Code, CityError, toStatus, fromStatus, frame, parseFrame, portEndpoint } from "./rpc.js";
import { createServer } from "./server.js";
import { connect } from "./client.js";
import { defineGame } from "../world.js";
import { bindTownByteWorker } from "../townbyte/client.js";
import { gameSource } from "../townbyte/history.js";
import { createTownByteHost } from "../townbyte/host.js";
import { createCardGameService } from "../cards/game-service.js";
import { createSyntheticCardTown, createWorkerCardTown } from "../cards/town.js";

const root = globalThis;
const WORKER_NAME = "repotown-city";

/**
 * Starts a city server in a Web Worker. options: data (repository state); game, a game id or data options (see
 * defineGame; never code); rate (snapshot Hz); cardGames (host-supplied data definitions).
 * Each trusted serve/connect call can bind a cardSeats map for that connection.
 * Returns { ready, worker, serve(endpoint, options),
 * connect(options), terminate() }.
 */
function spawn(options = {}) {
  if (typeof root.Worker !== "function" || typeof root.MessageChannel !== "function") throw new CityError(Code.UNIMPLEMENTED, "RepoTown: spawn() needs a browser with Web Workers");
  const game = options.game ?? null;
  let checked;
  try { checked = defineGame(game ?? {}); } catch (err) { throw new CityError(Code.INVALID_ARGUMENT, err.message); }
  if (checked === game) throw new CityError(Code.INVALID_ARGUMENT, "RepoTown: pass spawn() a game id or data options, not a defineGame() result");
  const w = new Worker(new URL("../index.js", import.meta.url), { type: "module", name: WORKER_NAME }), host = portEndpoint(w);
  let failed = null, settle, nextRegistration = 0;
  const registrations = new Map();
  const rejectRegistrations = error => {
    for (const pending of registrations.values()) pending.reject(error);
    registrations.clear();
  };
  const ready = new Promise((resolve, reject) => { settle = { resolve, reject }; });
  ready.catch(() => {});
  const unlisten = host.listen(raw => {
    const m = parseFrame(raw);
    if (m?.k === "ready") settle.resolve(handle);
    else if (m?.k === "fatal") { failed = fromStatus(m.s); settle.reject(failed); rejectRegistrations(failed); }
    else if (m?.k === "cardResult") {
      const pending = registrations.get(m.n);
      if (pending) {
        registrations.delete(m.n);
        if (m.s) pending.reject(fromStatus(m.s));
        else pending.resolve(m.p);
      }
    }
  });
  w.addEventListener("error", e => {
    failed = new CityError(Code.INTERNAL, `RepoTown: worker failed: ${e.message || "could not load the engine module"}`);
    settle.reject(failed);
    rejectRegistrations(failed);
  });
  host.post(frame({ k: "init", p: { data: options.data, game, rate: options.rate, cardGames: options.cardGames } }));
  const clients = new Set();
  let served = 0;
  async function cardRequest(kind, payload) {
    await ready;
    if (failed) throw failed;
    const n = ++nextRegistration;
    return new Promise((resolve, reject) => {
      registrations.set(n, { resolve, reject });
      try { host.post(frame({ k: kind, n, p: payload })); }
      catch (error) { registrations.delete(n); reject(error); }
    });
  }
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
      host.post(frame({ k: "port", p: { clientId: serveOptions.clientId, cardSeats: serveOptions.cardSeats, n } }), [port2]);
      port1.onmessage = e => endpoint.post(e.data);
      const unlisten = endpoint.listen(d => port1.postMessage(d));
      return { close() { unlisten(); port1.close(); host.post(frame({ k: "drop", p: { n } })); } };
    },
    /** Connects a new client replica over its own MessageChannel; await client.ready before using it. */
    connect(clientOptions) {
      const { port1, port2 } = new root.MessageChannel();
      host.post(frame({ k: "port", p: { cardSeats: clientOptions?.cardSeats } }), [port2]);
      const client = connect(port1, clientOptions);
      bindTownByteWorker(client, w);
      clients.add(client);
      return client;
    },
    /** Registers a new independent match from trusted host data, without restarting the city. */
    registerCardGame: entry => cardRequest("card", entry),
    /** Returns the complete private checkpoint to the trusted worker host. */
    cardGameCheckpoint: id => cardRequest("cardCheckpoint", id),
    terminate() {
      failed = new CityError(Code.CANCELLED, "RepoTown: worker terminated");
      settle.reject(failed);
      rejectRegistrations(failed);
      for (const c of clients) c.close();
      clients.clear(); unlisten();
      host.post(frame({ k: "close" }));
      w.terminate();
    },
  };
  return handle;
}

/**
 * Host the built-in game named in the init frame.
 * @param {typeof globalThis | MessagePort} [scope]
 */
function worker(scope = root) {
  const host = portEndpoint(scope), queued = [], served = new Map();
  let server = null, fatal = null, games = null, cardGames = null;
  const refuse = (port, s = fatal) => { port.postMessage(frame({ k: "fatal", s })); port.close?.(); };
  function registerCardGame(entry) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry) ||
        Object.keys(entry).some(key => !["id", "definition", "seed", "controllers", "environment", "cityTown", "replayIdentitySeed", "checkpoint"].includes(key)) ||
        entry.environment && entry.cityTown || Object.hasOwn(entry, "checkpoint") &&
          (!entry.checkpoint || ["definition", "seed", "controllers", "replayIdentitySeed"].some(key => Object.hasOwn(entry, key))))
      throw new CityError(Code.INVALID_ARGUMENT, "RepoTown: invalid card-game registration");
    const town = entry.cityTown ? createWorkerCardTown(server, entry.cityTown) :
      entry.environment ? createSyntheticCardTown(entry.environment) : null;
    if (Object.hasOwn(entry, "checkpoint")) cardGames.restore(entry.id, entry.checkpoint, town);
    else cardGames.add(entry.id, entry.definition, entry.seed, entry.controllers, town, { replayIdentitySeed: entry.replayIdentitySeed });
  }
  function subscribeGame(request, port) {
    const world = server?.world, item = world?.model.byId.get(request.id);
    const source = gameSource(item);
    if (!world || request.repo !== world.model.name || typeof source !== "string" || !item.sourceRevision || request.revision !== item.sourceRevision ||
        request.source != null && request.source !== source) {
      throw new Error("Source revision is not confirmed. Retry after the town updates.");
    }
    if (!games) {
      games = createTownByteHost();
      world.onStep(games.tick);
    }
    games.subscribe({ repo: request.repo, revision: item.sourceRevision, source }, port);
  }
  // A bad clientId refuses only that port.
  const serve = (port, opts) => {
    try {
      const seats = opts.cardSeats;
      if (seats !== undefined && (!seats || typeof seats !== "object" || Array.isArray(seats) ||
          Object.keys(seats).length > 32 || Object.values(seats).some(seat => ![0, 1, null].includes(seat))))
        throw new CityError(Code.INVALID_ARGUMENT, "RepoTown: invalid card-game seat assignments");
      const cardSeat = seats === undefined ? undefined : id => Object.hasOwn(seats, id) ? seats[id] : undefined;
      const s = server.serve(port, { ...opts, subscribeGame, cardSeat });
      if (opts.n) served.set(opts.n, s);
    } catch (err) { refuse(port, toStatus(err)); }
  };
  const unlisten = host.listen((raw, event) => {
    // Local binary display ports are separate from the JSON city replication stream.
    if (raw?.townbyte === true && event.ports?.[0]) {
      const port = event.ports[0], world = server?.world;
      if (raw.expected) {
        try {
          const resolved = world && raw.repo === world.model.name && world.resolveTownByte(raw.id, raw.expected, raw.choices);
          port.postMessage({ resolved });
        } catch (err) { port.postMessage({ error: err.message }); }
        port.close();
        return;
      }
      try { subscribeGame(raw, port); }
      catch (err) {
        port.postMessage({ unavailable: err.message });
        port.close();
      }
      return;
    }
    const m = parseFrame(raw);
    if (!m) return;
    if (m.k === "init" && !server && !fatal) {
      try {
        if (m.p?.file != null) throw new CityError(Code.INVALID_ARGUMENT, "RepoTown: custom game files are not supported");
        const definitions = m.p?.cardGames ?? [];
        if (!Array.isArray(definitions) || definitions.length > 32)
          throw new CityError(Code.INVALID_ARGUMENT, "RepoTown: invalid card-game registrations");
        cardGames = createCardGameService();
        server = createServer(m.p?.data, m.p?.game ?? null, { rate: m.p?.rate ?? undefined, cardGames });
        for (const entry of definitions) registerCardGame(entry);
        server.start();
        host.post(frame({ k: "ready" }));
      } catch (err) {
        server?.close();
        server = null;
        fatal = toStatus(err);
        host.post(frame({ k: "fatal", s: fatal }));
      }
      for (const [port, opts] of queued.splice(0)) (server ? serve(port, opts) : refuse(port));
    } else if (m.k === "card" && server && Number.isSafeInteger(m.n) && m.n > 0) {
      try { registerCardGame(m.p); host.post(frame({ k: "cardResult", n: m.n })); }
      catch (err) { host.post(frame({ k: "cardResult", n: m.n, s: toStatus(err) })); }
    } else if (m.k === "cardCheckpoint" && server && Number.isSafeInteger(m.n) && m.n > 0) {
      try { host.post(frame({ k: "cardResult", n: m.n, p: cardGames.checkpoint(m.p) })); }
      catch (err) { host.post(frame({ k: "cardResult", n: m.n, s: toStatus(err) })); }
    } else if (m.k === "port") {
      const port = event?.ports?.[0];
      if (!port) return;
      const opts = { clientId: m.p?.clientId, cardSeats: m.p?.cardSeats, n: Number.isInteger(m.p?.n) ? m.p.n : 0 };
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

export { spawn, worker, WORKER_NAME };
