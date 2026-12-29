/* global CracktroSim */
// Illustrative enterprise; scheduling and inference assumptions in the Phase 9 ODD+D.
const controls = ["controller", "delegated", "shadow", "scenario", "latency", "limit", "quota", "benign",
  "verifiers", "allocation", "elasticity", "reliability", "coverage", "outage", "bias", "provision", "shock", "commonShare"];
const metrics = ["day", "delivered", "value", "admitted", "offered", "debt", "estimate", "limit", "stock",
  "queue", "developmentQueue", "verified", "violations", "excess", "overshoot", "switches", "spent",
  "inference", "fairness", "rejected", "exhaustion", "admission", "human", "saturation", "reversals"];
CracktroSim.simulator({
  service: "repotown.study.v1.SecurityGovernor", model: "fixed-step", capabilities: { deterministic: true }, dt: 1,
  types: {
    Config: Object.fromEntries(controls.map((key, i) => [key, [i + 1,
      ["controller", "scenario"].includes(key) ? "string" : "uint32", "optional"]])),
    State: Object.fromEntries(metrics.map((key, i) => [key, [i + 1, "double"]])),
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const { securityGovernor } = await import("../../engine/modules/ecosystem/security-governor.js");
    return securityGovernor(seed, config);
  },
  step(model) { model.advance(); },
  publicState(model) {
    const row = model.measures();
    return Object.fromEntries(metrics.map(key => [key, row[key]]));
  },
});
