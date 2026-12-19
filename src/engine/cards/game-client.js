import { channel } from "../net/rpc.js";
import { CARD_GAME_SERVICE } from "./game-service.js";

export function cardGameChannel(getChannel, game) {
  const request = name => `${CARD_GAME_SERVICE}/${name}`;
  return {
    snapshot: () => getChannel().call(request("Snapshot"), { game }),
    legal: () => getChannel().call(request("Legal"), { game }),
    history: () => getChannel().call(request("History"), { game }),
    explain: command => getChannel().call(request("Explain"), { game, command }),
    decide: () => getChannel().call(request("Decide"), { game }),
    submit: command => getChannel().call(request("Command"), { game, command }),
    act: command => getChannel().call(request("Act"), { game, ...command }),
    watch(receive) {
      let state = null;
      return getChannel().call(request("Watch"), { game }, { onMessage(delta) {
        if (delta?.full === true && delta.state?.revision === delta.revision) state = structuredClone(delta.state);
        else if (delta?.full === false && state && Number.isSafeInteger(delta.revision) && delta.revision > state.revision &&
            delta.baseRevision === state.revision && delta.changes &&
            typeof delta.changes === "object" && !Array.isArray(delta.changes)) {
          const next = { ...state, ...delta.changes };
          if (next.revision !== delta.revision) throw new Error("Invalid card-game delta revision.");
          state = next;
        } else throw new Error("Card-game stream is out of sync; reconnect for a snapshot.");
        receive(structuredClone(state));
      } });
    },
  };
}

export function spawnCardGame(definition, seed, controllers = [null, null], environment = null, options = {}) {
  if (options.checkpoint !== undefined && (definition !== null || seed !== undefined ||
      !Array.isArray(controllers) || controllers.length !== 2 || controllers.some(controller => controller !== null) ||
      options.replayIdentitySeed !== undefined)) throw new TypeError("Checkpoint cannot be combined with a new card-game definition or controllers.");
  const worker = new Worker(new URL("./game-worker.js", import.meta.url), { type: "module", name: "RepoTown cards" });
  let resolve, reject, closed = false, started = false, serial = 0;
  const connections = new Set(), checkpoints = new Map();
  const ready = new Promise((ok, fail) => { resolve = ok; reject = fail; });
  ready.catch(() => {});
  function fail(error) {
    if (closed) return;
    closed = true;
    reject(error);
    for (const pending of checkpoints.values()) pending.reject(error);
    checkpoints.clear();
    for (const connection of connections) connection.close();
    connections.clear();
    worker.terminate();
  }
  worker.addEventListener("message", ({ data }) => {
    if (data?.type === "ready") { started = true; resolve(); }
    else if (data?.type === "error") fail(new Error(data.message));
    else if (data?.type === "checkpoint") {
      const pending = checkpoints.get(data.id);
      if (pending) {
        checkpoints.delete(data.id);
        if (data.error) pending.reject(new Error(data.error));
        else pending.resolve(data.value);
      }
    }
  });
  worker.addEventListener("error", event => fail(new Error(event.message || "Card-game worker failed.")));
  worker.postMessage({ type: "init", definition, seed, controllers, environment, replayIdentitySeed: options.replayIdentitySeed,
    checkpoint: options.checkpoint });
  return {
    ready,
    checkpoint() {
      if (closed) throw new Error("Card-game worker is closed.");
      if (!started) throw new Error("Wait for the card-game worker to be ready.");
      const id = ++serial;
      return new Promise((resolve, reject) => {
        checkpoints.set(id, { resolve, reject });
        try { worker.postMessage({ type: "checkpoint", id }); }
        catch (error) { checkpoints.delete(id); reject(error); }
      });
    },
    connect(seat) {
      if (closed) throw new Error("Card-game worker is closed.");
      if (!started) throw new Error("Wait for the card-game worker to be ready.");
      if (![0, 1, null].includes(seat)) throw new TypeError("Invalid card-game seat.");
      const { port1, port2 } = new MessageChannel();
      const id = ++serial;
      worker.postMessage({ type: "port", seat, id }, [port2]);
      const rpc = channel(port1);
      const connection = { close() { rpc.close(); port1.close(); } };
      connections.add(connection);
      return {
        ...cardGameChannel(() => rpc, "local"),
        close() {
          if (!connections.delete(connection)) return;
          connection.close();
          worker.postMessage({ type: "drop", id });
        },
      };
    },
    close() {
      fail(new Error("Card-game worker is closed."));
    },
  };
}

/** Restore a private host checkpoint; the environment must be recovered separately. */
export function restoreCardGame(checkpoint, environment = null) {
  if (!checkpoint || typeof checkpoint !== "object" || Array.isArray(checkpoint))
    throw new TypeError("Invalid card-game checkpoint.");
  return spawnCardGame(null, undefined, [null, null], environment, { checkpoint });
}
