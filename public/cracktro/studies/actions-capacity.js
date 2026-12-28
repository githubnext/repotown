/* global CracktroSim */
CracktroSim.simulator({
  service: "repotown.study.v1.ActionsCapacity",
  model: "fixed-step",
  capabilities: { deterministic: true },
  dt: 1800,
  types: {
    Config: {
      capacity: [1, "uint32"], repos: [2, "uint32"], demand: [3, "double"], amplification: [4, "uint32"],
      parallel: [5, "uint32", "optional"], service: [6, "double", "optional"], failureRate: [7, "double", "optional"],
      burst: [8, "uint32", "optional"], policy: [9, "string"], fidelity: [10, "string"],
    },
    State: {
      backlog: [1, "uint32"], success: [2, "uint32"], cancellations: [3, "uint32"], p95: [4, "double"],
      cost: [5, "double"], inference: [6, "double"], utilization: [7, "double"], wasted: [8, "double"], violations: [9, "uint32"],
    },
  },
  config: "Config",
  state: "State",
  async init(config, { seed }) {
    const { actionsWorkload } = await import("./actions-workload.js");
    return actionsWorkload(config, seed);
  },
  step(workload, { time, dt }) { workload.advance(time + dt); },
  publicState(workload) { return workload.observe(); },
});
