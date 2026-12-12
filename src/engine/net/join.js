// Joins a shared city hosted by `node src/runtime/serve.mjs --multiplayer` (src/server/multiplayer.mjs) without a room: every player is
// an equal client replica on one WebSocket. The first message is the join token; the server answers
// {"hello":{"id","players","invite"}}, then carries City RPC frames both ways plus {"players":n} roster updates.
// The server binds the connection to the id it assigned, so a player can only read and write as itself.
"use strict";

const { Code, CityError, frame } = require("./rpc.js");
const { connect } = require("./client.js");

const HELLO_TIMEOUT = 5000;
const PATH = "/.repotown/multiplayer/socket";

/**
 * Joins a shared city. options: token (from the join link), url (the server origin or socket URL, default the page's
 * origin), WebSocket (default the global), delay (interpolation delay for connect()). Resolves once the replica is
 * ready with { id, client, invite, players, onPlayers(fn) -> off, close() }; pass client to mount() or view() as world.
 */
async function joinCity(options = {}) {
  const Socket = options.WebSocket ?? globalThis.WebSocket;
  if (typeof options.token !== "string" || !options.token) throw new CityError(Code.INVALID_ARGUMENT, "RepoTown: joinCity needs the join token");
  if (typeof Socket !== "function") throw new CityError(Code.FAILED_PRECONDITION, "RepoTown: joinCity needs WebSocket");
  const base = options.url ?? globalThis.location?.href;
  if (!base) throw new CityError(Code.INVALID_ARGUMENT, "RepoTown: joinCity needs the server url");
  const address = new URL(base);
  if (address.protocol === "http:" || address.protocol === "https:") address.protocol = address.protocol === "https:" ? "wss:" : "ws:";
  if (address.protocol !== "ws:" && address.protocol !== "wss:") throw new CityError(Code.INVALID_ARGUMENT, "RepoTown: joinCity needs an http(s) or ws(s) url");
  if (address.pathname !== PATH) address.pathname = PATH;
  address.search = address.hash = "";

  const ws = new Socket(address.href);
  const listeners = new Set(), rosters = new Set();
  let players = 0, ended = false, hello = null;
  const emit = d => { for (const fn of [...listeners]) fn(d); };
  const roster = n => { players = n; for (const fn of [...rosters]) { try { fn(n); } catch { /* keep notifying */ } } };
  const session = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { reject(new CityError(Code.DEADLINE_EXCEEDED, "RepoTown: the shared city did not answer")); ws.close(); }, HELLO_TIMEOUT);
    ws.onopen = () => ws.send(options.token);
    ws.onclose = ws.onerror = () => {
      clearTimeout(timer);
      if (!hello) return reject(new CityError(Code.UNAVAILABLE, "RepoTown: could not join the shared city"));
      if (ended) return;
      ended = true;
      emit(frame({ k: "fatal", s: { code: Code.UNAVAILABLE, message: "RepoTown: the shared city closed the connection" } }));
    };
    ws.onmessage = ({ data }) => {
      if (typeof data !== "string") return;
      if (data.startsWith('{"cs":1')) return hello && emit(data);
      if (!data.startsWith("{")) return; // keepalive
      let msg;
      try { msg = JSON.parse(data); } catch { return; }
      if (!hello && typeof msg?.error === "string") {
        clearTimeout(timer);
        hello = false;
        return reject(new CityError(Code.PERMISSION_DENIED, `RepoTown: ${msg.error.slice(0, 200)}`));
      }
      if (!hello && typeof msg?.hello?.id === "string") {
        clearTimeout(timer);
        hello = msg.hello;
        players = Number.isSafeInteger(hello.players) ? hello.players : 1;
        return resolve(hello);
      }
      if (hello && Number.isSafeInteger(msg?.players) && msg.players >= 0) roster(msg.players);
    };
  });
  const endpoint = {
    post(d) { if (!ended && ws.readyState === 1) ws.send(String(d)); },
    listen(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    close() { ended = true; ws.close(); },
  };
  const client = connect(endpoint, { id: session.id, delay: options.delay });
  try { await client.ready; } catch (err) { endpoint.close(); throw err; }
  const invite = typeof session.invite === "string" && /^https?:\/\//.test(session.invite) ? session.invite : null;
  return {
    id: session.id, client, invite,
    get players() { return players; },
    onPlayers(fn) { rosters.add(fn); return () => rosters.delete(fn); },
    close() { client.close(); },
  };
}

module.exports = { joinCity, MULTIPLAYER_PATH: PATH };
