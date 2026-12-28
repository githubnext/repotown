/* global CracktroSim */
// Illustrative matched enterprises. Only the offline observer compares the two tapes.
const measures = ["day", "requests", "opportunities", "verified", "verificationRate", "independent", "reported",
  "abstained", "attributed", "exposureMinutes", "customerMinutes", "residual", "recovered", "merged",
  "releases", "developerMinutes", "maintainerMinutes", "backlog", "concentration", "fatigue", "retained",
  "falseSuspicion", "excluded", "cleanMinutes", "cleanMerged", "cleanRetained", "cleanBacklog", "cleanHeld", "attributionAccuracy"];
CracktroSim.simulator({
  service: "repotown.study.v1.TrustedMaintainer", model: "fixed-step", capabilities: { deterministic: true }, dt: 1,
  types: {
    Config: {
      gate: [1, "bool"], staff: [2, "uint32", "optional"], succession: [3, "string", "optional"],
      reserve: [4, "double", "optional"], independent: [5, "bool"], safety: [6, "double", "optional"],
      reporting: [7, "double", "optional"], delegate: [8, "bool"], automationBias: [9, "double", "optional"],
      history: [10, "bool", "optional"], capacity: [11, "uint32", "optional"], burnout: [12, "double", "optional"],
      growth: [13, "double", "optional"],
    },
    State: Object.fromEntries(measures.map((name, i) => [name, [i + 1, "double"]])),
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const { maintainerPair } = await import("../../engine/modules/ecosystem/trusted-maintainer.js");
    return maintainerPair(seed, config);
  },
  step(pair) { pair.advance(); },
  publicState(pair) { return pair.measures(); },
});
