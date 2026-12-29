import { digitalImmuneSystem, immuneConfig } from "./engine/modules/ecosystem/digital-immune-system.js";
import { whole } from "./engine/modules/playbooks/manifest.js";

self.onmessage = ({ data: { seed, days, input, reference } }) => {
  try {
    whole(days, 1, 730, "replay length");
    const policy = immuneConfig(input);
    function play(config, inspect) {
      const model = digitalImmuneSystem(seed, config);
      const path = Array.from({ length: days }, () => {
        const { delivered, automated, debt, violations, prevented, harmful, learningCost, introduced, discoveries,
          departed, adopted, lost, retained, activeControls, learningQueue, received, understood, hazard } = model.advance();
        return { delivered, automated, debt, violations, prevented, harmful, learningCost, introduced, discoveries,
          departed, adopted, lost, retained, activeControls, learningQueue, received, understood, hazard };
      });
      if (!inspect) return { path };
      const receipts = model.receipts().filter(r => !r.closed).map(({ applied, ...report }) => {
        if (!applied) return report;
        const { id, issue, practice, owner, kind, age, version, control, rules, drift } = applied;
        return { ...report, applied: { id, issue, practice, owner, kind, age, version, control, rules, drift } };
      });
      return { path, graph: model.graph, timeline: model.timeline(), receipts,
        decisions: model.decisions().filter(d => d.key === "learning") };
    }
    self.postMessage({ current: play(policy, true), baseline: play({ ...policy, ...reference }, false) });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
