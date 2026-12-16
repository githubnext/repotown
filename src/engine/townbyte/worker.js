import { createTownByteHost } from "./host.js";
import { proposePatch, applyPatch } from "./rules.js";
import { gameTiles } from "./tiles.js";

const host = createTownByteHost();
self.onmessage = ({ data, ports }) => {
  if (data === "tick") host.tick();
  else if (data.type === "tiles") {
    try { self.postMessage({ game: gameTiles(data.source) }); }
    catch (err) { self.postMessage({ error: err.line ? `main.tb:${err.line}: ${err.message}` : err.message }); }
  } else if (data.type === "edit") {
    try {
      const patch = proposePatch(data.revision, data.expected, data.rule);
      self.postMessage({ patch, ...applyPatch(data.revision, patch, data.resultId) });
    } catch (err) { self.postMessage({ error: { ...err, message: err.message } }); }
  } else host.subscribe(data, ports[0]);
};
