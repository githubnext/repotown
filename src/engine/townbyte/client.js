import { gameSource } from "./history.js";
import { watchGame } from "./stream.js";

const workers = new WeakMap();

/** Preview a deterministic source change without starting a game or writing a ref. */
export async function editTownByte(revision, expected, rule, resultId) {
  const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module", name: "townbyte-edit" });
  try {
    return await new Promise((resolve, reject) => {
      worker.onerror = event => reject(new Error(event.message));
      worker.onmessageerror = () => reject(new Error("Cannot read TownByte edit result."));
      worker.onmessage = ({ data }) => {
        if (data.error) reject(Object.assign(new Error(data.error.message), data.error));
        else resolve(data);
      };
      worker.postMessage({ type: "edit", revision, expected, rule, resultId });
    });
  } finally { worker.terminate(); }
}

export function bindTownByteWorker(client, worker) {
  workers.set(client, { worker, count: 0 });
}

export function resolveSource(world, id, { main, head, base }, choices) {
  const expected = { main, head, base };
  if (world.resolveTownByte) return world.resolveTownByte(id, expected, choices);
  const service = workers.get(world);
  if (!service) throw new Error("Resolve this conflict in the host town.");
  return new Promise((resolve, reject) => {
    const { port1, port2 } = new MessageChannel();
    const off = world.on("disconnected", () => finish({ error: "TownByte worker disconnected." }));
    function finish({ error, resolved = false }) {
      port1.close();
      off();
      if (error) reject(new Error(error));
      else resolve(resolved);
    }
    port1.onmessage = event => finish(event.data);
    service.worker.postMessage({ townbyte: true, repo: world.model.name, id, expected, choices }, [port2]);
  });
}

export function subscribeGame(world, item, receive, unavailable) {
  let service = workers.get(world);
  if (!service) {
    if (!world.onStep) return watchGame(world, item, receive, unavailable);
    const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module", name: "townbyte" });
    service = { worker, count: 0, off: world.onStep(() => worker.postMessage("tick")) };
    workers.set(world, service);
  }
  service.count++;
  const request = { id: item.id, repo: world.model.name, source: gameSource(item), revision: item.sourceRevision };
  return connect(service.worker, request, receive, unavailable, fail => {
    const off = world.on("disconnected", fail);
    return () => {
      off();
      if (!--service.count && service.off) {
        service.off();
        service.worker.terminate();
        workers.delete(world);
      }
    };
  });
}

// Drafts have their own clock and worker. Never send draft source or input to a shared town.
export function subscribePreview(worker, source, receive, unavailable) {
  return connect(worker, { source, revision: "preview" }, receive, unavailable, () => {
    const clock = setInterval(() => worker.postMessage("tick"), 1000 / 15);
    return () => clearInterval(clock);
  });
}

function connect(worker, request, receive, unavailable, subscribe) {
  const { port1, port2 } = new MessageChannel();
  let generation = 0, seq = 0, closed = false;
  const fail = () => { close(); unavailable("TownByte worker disconnected."); };
  const off = subscribe(fail);
  worker.addEventListener("error", fail);
  port1.onmessageerror = fail;
  port1.onmessage = ({ data }) => {
    if (closed) return;
    if (data.unavailable) { close(); unavailable(data.unavailable); return; }
    generation = data.generation;
    receive(data);
    port1.postMessage({ type: "ack", seq: data.seq });
  };
  worker.postMessage({ townbyte: true, ...request }, [port2]);
  function close() {
    if (closed) return;
    closed = true;
    worker.removeEventListener("error", fail);
    port1.postMessage({ type: "close" });
    port1.close();
    off();
  }
  return { close, send(type, mask = 0) { if (!closed) port1.postMessage({ type, generation, mask, seq: ++seq }); } };
}
