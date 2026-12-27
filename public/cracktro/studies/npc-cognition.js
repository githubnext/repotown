/* global CracktroSim */
// Production playbook board; illustrative local classifier and price schedule.
CracktroSim.simulator({
  service: "repotown.study.v1.NpcCognition",
  model: "fixed-step", capabilities: { deterministic: true }, dt: 1,
  types: {
    Config: { policy: [1, "string"] },
    State: { merges: [1, "uint32"], completed: [2, "uint32"], tasks: [3, "uint32"], handoffs: [4, "uint32"],
      escaped: [5, "uint32"], reviews: [6, "uint32"], collisions: [7, "uint32"], coverage: [8, "double"],
      redundancy: [9, "double"], postDeparture: [10, "uint32"], changes: [11, "uint32"], flips: [12, "uint32"],
      fallbacks: [13, "uint32"], questions: [14, "uint32"], tokens: [15, "uint32"], cost: [16, "double"] },
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const [{ default: town }, scenario] = await Promise.all([
      import("../../engine/modules/index.js"), import("./cognition-town.js"),
    ]);
    return { scenario, state: await scenario.startCognition(town, seed, config) };
  },
  step({ scenario, state }, { time }) { return scenario.advanceCognition(state, time); },
  publicState({ scenario, state }) { return scenario.cognitionMeasures(state); },
});
