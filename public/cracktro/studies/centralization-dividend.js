/* global CracktroSim */
// Illustrative enterprise. One synchronized step closes a fiscal month.
import { Config, Installation, State, metrics } from "./ownership-schema.js";

CracktroSim.simulator({
  service: "repotown.study.v1.CentralizationDividend", model: "fixed-step", dt: 1,
  capabilities: { deterministic: true },
  types: { Installation, Config, State: State(metrics) },
  config: "Config", state: "State",
  async init({ trace, ...config }, { seed }) {
    const { centralization } = await import("../../engine/modules/centralization.js");
    return { model: centralization(seed, config), trace };
  },
  step({ model }) { model.step(); },
  publicState({ model, trace }) {
    return { ...model.read() ?? Object.fromEntries(metrics.map(k => [k, 0])),
      ...(trace && { evidence: JSON.stringify(model.inspect()) }) };
  },
});
