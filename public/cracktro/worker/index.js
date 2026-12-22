import { createRuntime } from "./runtime.js";
import { sharedViews, WRITE_SEQ, READY_BANK, LAYOUT_VERSION, SLOT_COUNT } from "../protocol.js";

export function enginePort(send, options = {}) {
  /** @type {ReturnType<typeof sharedViews> | undefined} */
  let shared;
  let runtime, playing = false, loaded = false, time = 0;
  const buffers = [];
  function render(t, initial = false) {
    if (!loaded) return;
    const { ops, slots, layoutVersion, values, changed } = runtime.sampleAt(t);
    time = t;
    if (initial || ops.length || changed) send({ type: "patch", ops, slots, layoutVersion });
    if (shared) {
      const { header, banks, times } = shared;
      const bank = 1 - Atomics.load(header, READY_BANK);
      Atomics.store(header, SLOT_COUNT, -1);
      banks[bank].set(values);
      times[bank] = t;
      Atomics.store(header, LAYOUT_VERSION, layoutVersion);
      Atomics.store(header, READY_BANK, bank);
      Atomics.store(header, SLOT_COUNT, values.length);
      Atomics.add(header, WRITE_SEQ, 1);
    } else {
      const buffer = buffers.pop();
      const output = buffer?.byteLength === values.byteLength ? new Float32Array(buffer) : values;
      if (output !== values) output.set(values);
      send({ type: "frame", layoutVersion, t, values: output }, [output.buffer]);
    }
  }
  return message => {
    try {
      switch (message.type) {
        case "init":
          shared = message.transport === "sab" ? sharedViews(message.sab) : undefined;
          runtime = createRuntime({ ...options, capacity: shared?.banks[0].length ?? Infinity });
          break;
        case "load": {
          const error = runtime.load(message.graph, message.tracks);
          if (error) return send(error);
          loaded = true;
          render(time, true);
          break;
        }
        case "tick": if (playing) render(message.t); break;
        case "play": playing = true; break;
        case "pause": playing = false; break;
        case "seek":
          if (message.steps) runtime.input("steps", message.steps);
          time = message.t;
          render(time);
          break;
        case "input": runtime.input(message.kind, message.data); render(time); break;
        case "canvasReady": runtime.canvasReady(message.id, message.canvas); render(time); break;
        case "returnBuffer": if (buffers.length < 2) buffers.push(message.buffer); break;
        default: throw new Error(`Unknown worker message ${message.type}`);
      }
    } catch (error) {
      send({ type: "error", message: error.message, detail: error.detail });
    }
  };
}

if (typeof self !== "undefined" && self.constructor.name === "DedicatedWorkerGlobalScope") {
  const receive = enginePort((message, transfers) => self.postMessage(message, transfers));
  self.onmessage = ({ data }) => receive(data);
}
