import { plan } from "./bindings.js";

const viewers = new Map();
self.onmessage = ({ data: { id, bindings, patch } }) => {
  if (!patch) { viewers.delete(id); return; }
  if (bindings) viewers.set(id, plan(bindings));
  const start = performance.now();
  const changes = viewers.get(id)(patch);
  self.postMessage({ id, changes, elapsed: performance.now() - start });
};
