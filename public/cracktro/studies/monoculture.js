/* global CracktroSim */
// Illustrative enterprise. One step closes one synthetic month.
const controls = ["policy", "vote", "model", "split", "width", "reviewers", "providers", "repositories",
  "strength", "adoption", "novelty", "release", "switching", "skew", "pace", "limit", "reserve", "capacity", "budget"];
const metrics = ["month", "cost", "maintenance", "integration", "validation", "retention", "migration",
  "switches", "upgrades", "displaced", "delivered", "escaped", "defects", "loss", "largest", "peak",
  "saturated", "recovered", "reservedUsed", "pending", "human", "observedMisses", "reviewedErrors",
  "producerDifferent", "informationDifferent", "probes", "miss", "pair", "conditional", "triple",
  "effective", "joint", "agreement", "disagreement", "lastBenefit", "actualMiss", "implementationDiversity",
  "informationDiversity", "saturation", "modelHHI", "evidenceHHI"];
CracktroSim.simulator({
  service: "repotown.study.v1.Monoculture", model: "fixed-step", capabilities: { deterministic: true }, dt: 1,
  types: {
    Config: { ...Object.fromEntries(controls.map((k, i) => [k, [i + 1, i < 3 ? "string" : "uint32", "optional"]])),
      inspectAt: [100, "uint32", "optional"] },
    State: { ...Object.fromEntries(metrics.map((k, i) => [k, [i + 1, "double"]])),
      evidence: [100, "string", "optional"] },
  },
  config: "Config", state: "State",
  async init({ inspectAt, ...config }, { seed }) {
    const { monoculture } = await import("../../engine/modules/monoculture.js");
    return { model: monoculture(seed, config, !!inspectAt), inspectAt };
  },
  step({ model }) { model.step(); },
  publicState({ model, inspectAt }) {
    const state = model.read();
    if (inspectAt && state.month === inspectAt) state.evidence = JSON.stringify(model.inspect());
    return state;
  },
});
