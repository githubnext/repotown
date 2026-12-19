import { channel, CityError, Code } from "../net/rpc.js";
import { service } from "./service.js";

export function cardClient(rpc) {
  const call = (name, request, options = {}) => rpc.call(service + name, request, options);
  return {
    start: request => call("Start", request),
    submit: ({ id, token = null }, command) => call("Command", { id, token, command }),
    close: ({ id, token }) => call("Close", { id, token }),
    watch({ id, token = null }, receive, failed) {
      let state, stopped = false;
      const stream = call("Watch", { id, token }, { onMessage(frame) {
        if (frame.snapshot) state = frame.snapshot;
        else {
          if (frame.base !== state?.revision) throw new Error("Card revision gap; reconnect");
          state = { ...state, ...frame.changes, history: state.history.concat(frame.append) };
        }
        receive(structuredClone(state));
      } });
      stream.catch(error => { if (!stopped) failed(error); });
      return () => { stopped = true; stream.cancel?.(); };
    },
  };
}

export function localCards(onSignal = null) {
  const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module", name: "RepoTown cards" });
  const rpc = channel(worker);
  worker.addEventListener("error", e => rpc.close(new CityError(Code.UNAVAILABLE, e.message || "Card worker unavailable")));
  worker.addEventListener("message", ({ data }) => {
    if (Number.isFinite(data?.signal)) onSignal?.(data.signal);
  });
  return { ...cardClient(rpc),
    town: town => worker.postMessage({ town }),
    study: (definition, options) => rpc.call(service + "Study", { definition, options }),
    destroy() { rpc.close(); worker.terminate(); },
  };
}
