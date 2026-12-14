import { createTownByteHost } from "./host.js";
import { proposePatch, applyPatch } from "./rules.js";

const host = createTownByteHost();
self.onmessage = ({ data, ports }) => {
  if (data === "tick") host.tick();
  else if (data.type === "edit") {
    try {
      const patch = proposePatch(data.revision, data.expected, data.rule);
      self.postMessage({ patch, ...applyPatch(data.revision, patch, data.resultId) });
    } catch (err) { self.postMessage({ error: { ...err, message: err.message } }); }
  } else host.subscribe(data, ports[0]);
};
