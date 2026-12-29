/* global CracktroSim */
// Illustrative: noisy indications, attention costs and transfer rates are synthetic.
const controls = ["policy", "controller", "quota", "effort", "turnover", "transfer", "halfLife",
  "accuracy", "growth", "novelty", "restructure", "dependencies", "adoption", "heldOut"];
const metrics = ["day", "delivered", "value", "offered", "automated", "deferred", "rejected", "developmentQueue",
  "debt", "stock", "firstBreach", "violations", "lateGrowth", "productive", "bounded", "introduced", "eliminated",
  "novel", "exact", "related", "crossRepo", "regression", "relevant", "hazard", "firstExposure", "repeatExposure",
  "discoveries", "discovered", "repeatReports", "falsePositive", "prevented", "harmful", "observed", "lessons",
  "validated", "received", "understood", "adopted", "retained", "lost", "departed", "acquisition", "diffusion",
  "adoption", "retention", "transfers", "transferEffect", "teamEffect", "freshEffect", "olderEffect", "applied", "incorrect",
  "activeControls", "controlRuns", "falseAlarms", "maintenance", "maintenanceCost", "controlSpend", "learningQueue", "learningCost", "spent"];
CracktroSim.simulator({
  service: "repotown.study.v1.DigitalImmuneSystem", model: "fixed-step", capabilities: { deterministic: true }, dt: 1,
  types: {
    Config: Object.fromEntries(controls.map((key, i) => [key, [i + 1, i < 2 ? "string" : "uint32", "optional"]])),
    State: Object.fromEntries(metrics.map((key, i) => [key, [i + 1, "double"]])),
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const { digitalImmuneSystem } = await import("../../engine/modules/ecosystem/digital-immune-system.js");
    return digitalImmuneSystem(seed, config);
  },
  step(model) { model.advance(); },
  publicState(model) {
    const row = model.measures();
    return Object.fromEntries(metrics.map(key => [key, row[key]]));
  },
});
