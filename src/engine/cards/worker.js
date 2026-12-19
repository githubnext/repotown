import { serve } from "../net/rpc.js";
import { createCardService, controlledTown, service } from "./service.js";
import { study } from "./study.js";

let read = controlledTown();
const host = createCardService({
  readTown: () => read(),
  emit(value) {
    globalThis.postMessage({ signal: value });
    return true;
  },
});
globalThis.addEventListener("message", ({ data }) => {
  if (data?.town) read = controlledTown(data.town);
});
serve(globalThis, {
  ...host.methods,
  [`${service}Study`]: { handler({ definition, options }, ctx) {
    const abort = new AbortController();
    ctx.onCancel(() => abort.abort());
    return study(definition, options, abort.signal);
  } },
});
