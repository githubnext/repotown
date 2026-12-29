import { monoculture, monocultureConfig } from "./engine/modules/ecosystem/monoculture.js";
import { whole } from "./engine/modules/playbooks/manifest.js";

self.onmessage = ({ data: { seed, weeks, input, reference } }) => {
  try {
    whole(weeks, 1, 104, "replay length");
    const policy = monocultureConfig(input);
    function play(config, trace) {
      const model = monoculture(seed, config, trace);
      const rows = Array.from({ length: weeks }, () => {
        model.advance();
        const { efficiency, effective, shortfall, peakLoss, loss, hours } = model.measures();
        return { efficiency, effective, shortfall, peakLoss, loss, hours };
      });
      const { path, events, decisions } = model.report();
      return { path, rows, events, decisions: trace ? decisions.map(({ day, key, reason, outcome, due }) =>
        ({ day, key, reason, outcome, due })) : [] };
    }
    self.postMessage({ current: play(policy, true), baseline: play({ ...policy, ...reference }, false) });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
