/* global CracktroSim */
// Illustrative: public aggregate scores only. No checkpoint or evidence leaves this worker.
CracktroSim.simulator({
  service: "repotown.study.v1.BlindInvestigator", model: "fixed-step", dt: 1,
  capabilities: { deterministic: true },
  types: {
    Config: { policy: [1, "string"], coverage: [2, "double", "optional"], days: [3, "uint32", "optional"],
      delay: [4, "uint32", "optional"], hours: [5, "uint32", "optional"], queries: [6, "uint32", "optional"],
      services: [7, "uint32", "optional"] },
    State: Object.fromEntries(["round", "entityPrecision", "entityRecall", "edgePrecision", "edgeRecall",
      "attribution", "blastError", "brier", "firstHypothesis", "containmentMinutes", "falseAttribution",
      "unnecessary", "uncertainty", "passiveMinutes", "customerMinutes", "contained", "repaired", "blocked",
      "telemetryDollars", "queryDollars", "hours", "totalCost", "receipts", "closedRecall", "unresolved"]
      .map((name, i) => [name, [i + 1, "double"]])),
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const { blindPair } = await import("../../engine/modules/ecosystem/blind-investigator.js");
    return blindPair(seed, config);
  },
  step(pair) { pair.advance(); },
  publicState(pair) { return pair.measures(); },
});
