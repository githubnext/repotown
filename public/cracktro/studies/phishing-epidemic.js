/* global CracktroSim */
// Illustrative, paired enterprises. Only aggregate offline observations leave the worker.
const measures = ["day", "customerMinutes", "affected", "campaigns", "recognized", "contained", "reported",
  "firstReportMinutes", "sufficientMinutes", "recognitionMinutes", "containmentMinutes", "reports", "duplicates",
  "warnings", "precision", "pending", "investigatorMinutes", "utilization", "unresolved", "employeeMinutes",
  "trust", "falseSuspicion", "falseWarnings", "falseHolds", "cleanMinutes", "cleanTrust", "recoveries", "sufficient"];
CracktroSim.simulator({
  service: "repotown.study.v1.PhishingEpidemic", model: "fixed-step", capabilities: { deterministic: true }, dt: 1,
  types: {
    Config: {
      training: [1, "double", "optional"], friction: [2, "double", "optional"], participation: [3, "double", "optional"],
      safety: [4, "double", "optional"], champions: [5, "bool"], responders: [6, "uint32", "optional"],
      continuous: [7, "bool"], distributed: [8, "bool"], automated: [9, "bool"], warning: [10, "string", "optional"],
      threshold: [11, "uint32", "optional"], connectivity: [12, "double", "optional"], topology: [13, "string", "optional"],
      workload: [14, "double", "optional"], turnover: [15, "double", "optional"], automationBias: [16, "double", "optional"],
      schedule: [17, "string", "optional"], handoffMinutes: [18, "uint32", "optional"],
    },
    State: Object.fromEntries(measures.map((name, i) => [name, [i + 1, "double"]])),
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const { epidemicPair } = await import("../../engine/modules/ecosystem/phishing-epidemic.js");
    return epidemicPair(seed, config);
  },
  step(pair) { pair.advance(); },
  publicState(pair) { return pair.measures(); },
});
