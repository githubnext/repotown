import { connect } from "./client.js";
import { createServer } from "./server.js";
import { CityError, Code, portEndpoint } from "./rpc.js";

// Discovery and roster only. Each client (including the host's own viewer)
// gets a separate duplex channel so other screens don't receive its deltas.
function hostScreens(bus, host, server, game) {
  const peers = new Map();
  const roster = () => bus.postMessage({ host, players: peers.size });
  bus.onmessage = ({ data }) => {
    if (data?.find) return bus.postMessage({ host, game, ready: true });
    const id = data?.id;
    if (data?.host !== host || typeof id !== "string" || id.length !== 36) return;
    if (data.leave) {
      peers.get(id)?.();
      peers.delete(id);
      roster();
    } else if (data.join && !peers.has(id)) {
      const pipe = new BroadcastChannel(`${bus.name}:${host}:${id}`);
      const served = server.serve(pipe, { clientId: id });
      peers.set(id, () => { served.close(true); pipe.close(); });
      bus.postMessage({ host, joined: id });
      roster();
    }
  };
  server.start();
  bus.postMessage({ host, game, ready: true });
  return () => {
    for (const close of peers.values()) close();
    server.close();
    bus.close();
  };
}

/** Join one same-origin screen group. The exclusive lock passes to the next
 * waiting window even if the previous host exits without firing pagehide. */
export async function joinScreens({ name = "default", data, game = "town" }) {
  if (!globalThis.navigator?.locks || !globalThis.BroadcastChannel)
    throw new CityError(Code.FAILED_PRECONDITION, "RepoTown: shared screens need Web Locks and BroadcastChannel on HTTPS or localhost");
  const id = crypto.randomUUID(), key = `repotown:screens:${name}`;
  const bus = new BroadcastChannel(key), controller = new AbortController();
  const rosters = new Set();
  let host, pipe, client, players = 0, stop, confirmed, restart, rejectJoin;
  function dispose() {
    if (controller.signal.aborted) return;
    globalThis.removeEventListener("pagehide", close);
    bus.postMessage({ host, id, leave: true });
    pipe?.close();
    bus.close();
    stop?.();
    controller.abort();
  }
  function close() {
    if (client) client.close();
    else { dispose(); rejectJoin(new CityError(Code.CANCELLED, "RepoTown: screen closed")); }
  }
  const joined = new Promise((resolve, reject) => {
    rejectJoin = reject;
    bus.onmessage = ({ data: message }) => {
      if (message?.ready && typeof message.host === "string" && message.host !== host) {
        host = message.host;
        game = message.game;
        bus.postMessage({ host, id, join: true });
      } else if (message?.host === host && host) {
        if (message.joined === id) {
          const previous = pipe;
          pipe = new BroadcastChannel(`${key}:${host}:${id}`);
          const endpoint = { ...portEndpoint(pipe), close: dispose };
          if (client) restart(endpoint);
          else client = connect(endpoint, { id, onRestart(snapshot, reset) { confirmed = snapshot; restart = reset; } });
          previous?.close();
          client.ready.then(resolve, reject);
        } else if (Number.isSafeInteger(message.players)) {
          players = message.players;
          for (const fn of rosters) fn(players);
        }
      }
    };
  });
  globalThis.addEventListener("pagehide", close);
  const { signal } = controller;
  navigator.locks.request(key, { signal }, () => {
    const server = createServer(client?.connected ? confirmed() : data, game);
    stop = hostScreens(new BroadcastChannel(key), id, server, game);
    return new Promise(resolve => signal.addEventListener("abort", () => resolve(undefined), { once: true }));
  }).catch(error => {
    if (signal.aborted) return;
    rejectJoin(error);
    close();
  });
  bus.postMessage({ find: true });
  const timeout = setTimeout(() => rejectJoin(new CityError(Code.DEADLINE_EXCEEDED, "RepoTown: the screen host did not answer")), 10000);
  try { await joined; }
  catch (error) { close(); throw error; }
  finally { clearTimeout(timeout); }
  return {
    id, client, invite: null, close,
    get players() { return players; },
    onPlayers(fn) { rosters.add(fn); return () => rosters.delete(fn); },
  };
}
