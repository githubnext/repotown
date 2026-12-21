/* global CracktroSim */
// Pedagogical daily batches, not GitHub merge decisions or measured review rates.
CracktroSim.simulator({
  service: "repotown.study.v1.Dummy",
  model: "fixed-step",
  capabilities: { deterministic: true },
  types: {
    Config: { capacity: [1, "uint32"] },
    State: { arrived: [1, "double"], reviewed: [2, "double"], waiting: [3, "double"] },
  },
  config: "Config",
  state: "State",
  init({ capacity }) {
    if (!capacity) throw new Error("Expected positive review capacity");
    return { arrived: 0, reviewed: 0 };
  },
  step(state, { config, random }) {
    state.arrived += Math.floor(random() * 4);
    state.reviewed = Math.min(state.arrived, state.reviewed + config.capacity);
  },
  publicState({ arrived, reviewed }) {
    return { arrived, reviewed, waiting: arrived - reviewed };
  },
});
