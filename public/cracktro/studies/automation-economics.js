/* global CracktroSim */
// Illustrative portfolio, with one synchronized worker step per work week.
const controls = ["policy", "frequency", "evolution", "churn", "complexity", "capacity", "capability",
  "price", "supervision", "retirement", "delegation"];
const metrics = ["week", "cost", "gross", "net", "savings", "maintenance", "perWorkflow", "share", "perOutcome",
  "reliability", "incidents", "frequency", "breakEven", "backlog", "debt", "displaced", "product", "value", "manual",
  "accepted", "human", "hours", "exposure", "runs", "failures", "rejected", "outstanding", "concentration",
  "workflows", "sustainability", "implementation", "supervision", "retired"];
CracktroSim.simulator({
  service: "repotown.study.v1.AutomationEconomics", model: "fixed-step", capabilities: { deterministic: true }, dt: 1,
  types: {
    Config: Object.fromEntries(controls.map((key, i) => [key, [i + 1, i ? "uint32" : "string", "optional"]])),
    State: Object.fromEntries(metrics.map((key, i) => [key, [i + 1, "double"]])),
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const { automationEconomics } = await import("../../engine/modules/automation-economics.js");
    return automationEconomics(seed, config);
  },
  step(model) { model.advance(); },
  publicState(model) { return model.measures(); },
});
