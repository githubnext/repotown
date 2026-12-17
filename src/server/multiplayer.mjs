// Shared multiplayer without a room: this process runs the authoritative City simulation and every browser that opens
// the join link plays it as an equal client replica over one WebSocket (src/engine/net/join.js). There is no presenter,
// phone page or relay. The join token rides in the link's fragment and is the first socket message; the server binds
// each connection to the player id it assigns, so a player can only read and write as itself.
import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer as createHttpServer } from "node:http";
import { acceptSocket } from "../room/socket.mjs";
import { lanAddresses, parseRoomURL } from "../room/server.mjs";
import createDebug from "../debug.mjs";
import City from "../engine/index.js";
const log = createDebug("repotown:multiplayer");

export const MULTIPLAYER_PATH = "/.repotown/multiplayer/socket";
export const MULTIPLAYER_META = '<meta name="repotown-multiplayer" content="true">';
const MAX_MESSAGE = 256 * 1024, MAX_BUFFERED = 8 * 1024 * 1024, BURST = 200, REFILL = 100, PING = 20_000;

// Synthetic starting town for players to build on together.
export const SHARED_CITY = Object.freeze({
  name: "repotown/shared",
  issues: [{ id: "bug", number: 1, title: "Fix the station clock", state: "open" }],
  pulls: [{ id: "fix", number: 2, title: "Repair the clock", state: "open", checks: "success", review: "approved", closes: "bug" }],
  agents: [{ id: "triage", name: "Issue triage", engine: "copilot", workflow: { on: "issues", outputs: ["add-labels"] } }],
  people: [{ id: "m", avatar: "mona", visits: ["triage", "fix"] }, { id: "d", avatar: "ducky", visits: ["bug"] }],
});

const hostPort = (address, port) => `${address.includes(":") ? `[${address}]` : address}:${port}`;
const same = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * Hosts one shared city. `files(req, res)` serves the game page and engine (serve.mjs supplies it and injects
 * MULTIPLAYER_META into the page). `data` is repository data (default SHARED_CITY) and `game` a game id.
 * Returns { server, city, token, join, hosts, plaintext, players, upgrade(req, socket, head), close() }.
 * @param {{host?: string, port?: number, url?: string, max?: number, data?: object, game?: string, rate?: number, replay?: object,
 *   issueDecisions?: import("../engine/net/decisions.js").Decisions, files?: import("node:http").RequestListener}} [options]
 */
export async function startMultiplayer({ host = "0.0.0.0", port = 4331, url, max = 16, data = SHARED_CITY, game = "town", rate = 20, replay, issueDecisions, files } = {}) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("--multiplayer-port must be an integer from 0 to 65535");
  if (!Number.isInteger(max) || max < 1 || max > 256) throw new Error("--multiplayer-max must be an integer from 1 to 256");
  if (typeof game !== "string" || !City.games.includes(game)) throw new Error(`--multiplayer-game must be one of ${City.games.join(", ")}`);
  if (typeof files !== "function") throw new Error("startMultiplayer needs a files handler");
  let publicURL;
  try { publicURL = url === undefined ? undefined : parseRoomURL(url); } catch (error) { throw new Error(error.message.replace("--room-url", "--multiplayer-url")); }
  const city = City.createServer(replay ?? data, game, { rate, replay: !!replay, playbooks: !!issueDecisions, issueDecisions });
  const token = randomBytes(18).toString("base64url");
  const peers = new Map();
  let next = 0, hosts = new Set(), join = "";

  const broadcast = () => {
    const text = JSON.stringify({ players: peers.size });
    for (const peer of peers.keys()) peer.write(text);
  };
  function leave(peer) {
    const state = peers.get(peer);
    if (!state) return;
    peers.delete(peer);
    clearInterval(state.ping);
    state.served.close(true);
    for (const fn of [...state.listeners]) state.listeners.delete(fn);
    log("player %s left (%d playing)", state.id, peers.size);
    broadcast();
  }
  const pending = new WeakSet();
  function receive(peer, text) {
    const state = peers.get(peer);
    if (!state) {
      if (pending.has(peer)) return;
      pending.add(peer);
      if (!same(text, token)) return peer.end(JSON.stringify({ error: "This join link is not valid. Ask the host for a new one." }));
      if (peers.size >= max) return peer.end(JSON.stringify({ error: `The shared city is full (${max} players).` }));
      const id = `p${++next}`, listeners = new Set();
      const endpoint = {
        post(d) {
          if (peer.writableLength > MAX_BUFFERED) return peer.destroy();
          peer.write(d);
        },
        listen(fn) { listeners.add(fn); return () => listeners.delete(fn); },
      };
      const entry = { id, listeners, tokens: BURST, at: Date.now(), served: null, ping: null };
      peers.set(peer, entry);
      peer.onClose(() => leave(peer));
      peer.write(JSON.stringify({ hello: { id, players: peers.size, invite: join } }));
      entry.served = city.serve(endpoint, { clientId: id });
      entry.ping = setInterval(() => peer.write(": ping\n\n"), PING);
      log("player %s joined (%d playing)", id, peers.size);
      broadcast();
      return;
    }
    const now = Date.now();
    state.tokens = Math.min(BURST, state.tokens + ((now - state.at) / 1000) * REFILL);
    state.at = now;
    if (--state.tokens < 0) return peer.end(JSON.stringify({ error: "Too many messages." }));
    for (const fn of [...state.listeners]) fn(text);
  }
  function upgrade(req, socket, head) {
    if (new URL(req.url || "/", "http://x").pathname !== MULTIPLAYER_PATH) return socket.destroy();
    acceptSocket(req, socket, head, MAX_MESSAGE, receive);
  }

  const server = createHttpServer({ maxHeaderSize: 8192, requestTimeout: 15_000, headersTimeout: 10_000, keepAliveTimeout: 5_000 }, (req, res) => {
    if (!hosts.has((req.headers.host || "").toLowerCase())) {
      res.writeHead(421, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
      return res.end("421: Unknown host\n");
    }
    files(req, res);
  });
  server.maxHeadersCount = 64;
  server.on("upgrade", (req, socket, head) => {
    if (!hosts.has((req.headers.host || "").toLowerCase())) return socket.destroy();
    upgrade(req, socket, head);
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => { server.removeListener("error", reject); resolve(); });
  });
  const bound = /** @type {import("node:net").AddressInfo} */ (server.address()).port;
  const { hosts: addresses, preferred } = lanAddresses(host);
  hosts = new Set([...addresses.map(a => hostPort(a, bound)), `localhost:${bound}`].map(h => h.toLowerCase()));
  if (publicURL) hosts.add(publicURL.host);
  join = `${publicURL ? publicURL.href : `http://${hostPort(preferred, bound)}/`}#join=${token}`;
  city.start();
  const close = server.close.bind(server);
  server.close = callback => {
    for (const peer of [...peers.keys()]) { leave(peer); peer.destroy(); }
    city.close();
    server.closeAllConnections();
    return close(callback);
  };
  const plaintext = !(publicURL?.protocol === "https:") && !["127.0.0.1", "::1", "localhost"].includes(host);
  return { server, city, token, join, hosts: [...hosts], plaintext, upgrade, close: () => server.close(),
    get players() { return peers.size; } };
}
