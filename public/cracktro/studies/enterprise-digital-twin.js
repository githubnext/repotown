/* global CracktroSim */
// Illustrative: the synthetic twin runs one day per step, with no live repository access.
const metrics = ["day", "credits", "executions", "proposals", "clean", "reviewQueue", "debt", "incidents", "coverage", "hidden"];
CracktroSim.simulator({
  service: "repotown.study.v1.EnterpriseDigitalTwin", model: "fixed-step", dt: 1,
  capabilities: { deterministic: true },
  types: {
    Config: { limit: [1, "uint32"] },
    State: Object.fromEntries(metrics.map((name, i) => [name, [i + 1, "double"]])),
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const { twinTrial } = await import("../../engine/modules/enterprise-twin.js");
    return twinTrial(seed, config);
  },
  step(trial) { trial.step(); },
  publicState(trial) {
    const state = trial.read();
    return Object.fromEntries(metrics.map(name => [name, state[name]]));
  },
});
