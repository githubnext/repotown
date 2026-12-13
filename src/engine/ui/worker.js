import { plan } from "./bindings.js";
import { createAnalytics } from "./analytics.js";
import { ANALYTICS_PROTOCOL } from "./analytics-protocol.js";

const viewers = new Map();
const analytics = new Map();
self.onmessage = ({ data }) => {
  const { id, bindings, patch } = data;
  if (data.protocol === ANALYTICS_PROTOCOL) {
    try {
      if (!analytics.has(id)) analytics.set(id, createAnalytics());
      const result = analytics.get(id).dispatch(data);
      self.postMessage({ protocol: ANALYTICS_PROTOCOL, id, request: data.request, result });
    } catch (error) {
      self.postMessage({ protocol: ANALYTICS_PROTOCOL, id, request: data.request, error: error.message });
    }
    return;
  }
  if (!patch) { viewers.delete(id); analytics.delete(id); return; }
  if (bindings) viewers.set(id, plan(bindings));
  const start = performance.now();
  const changes = viewers.get(id)(patch);
  self.postMessage({ id, changes, elapsed: performance.now() - start });
};
