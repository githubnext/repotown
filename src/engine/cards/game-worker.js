import { serve } from "../net/rpc.js";
import { createCardGameService } from "./game-service.js";
import { createSyntheticCardTown } from "./town.js";

const service = createCardGameService();
const connections = new Map();
let ready = false;
self.onmessage = ({ data, ports }) => {
  if (data?.type === "init" && !ready) {
    try {
      const town = data.environment ? createSyntheticCardTown(data.environment) : null;
      if (data.checkpoint !== undefined) service.restore("local", data.checkpoint, town);
      else service.add("local", data.definition, data.seed, data.controllers, town,
        { replayIdentitySeed: data.replayIdentitySeed });
      ready = true;
      self.postMessage({ type: "ready" });
    } catch (error) {
      self.postMessage({ type: "error", message: error.message });
    }
  } else if (data?.type === "checkpoint" && ready && Number.isSafeInteger(data.id) && data.id > 0) {
    try { self.postMessage({ type: "checkpoint", id: data.id, value: service.checkpoint("local") }); }
    catch (error) { self.postMessage({ type: "checkpoint", id: data.id, error: error.message }); }
  } else if (data?.type === "port" && ready && ports[0] && [0, 1, null].includes(data.seat) &&
      Number.isSafeInteger(data.id) && data.id > 0 && !connections.has(data.id)) {
    connections.set(data.id, { port: ports[0], rpc: serve(ports[0], service.bind(() => data.seat)) });
  } else if (data?.type === "drop" && connections.has(data.id)) {
    const connection = connections.get(data.id);
    connections.delete(data.id);
    connection.rpc.close(true);
    connection.port.close();
  }
};
