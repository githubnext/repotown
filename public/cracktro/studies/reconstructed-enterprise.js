/* global CracktroSim */
// Illustrative without a local frozen state; the same worker accepts forecast draws.
CracktroSim.simulator({
  service: "repotown.study.v1.ReconstructedEnterprise", model: "fixed-step", dt: 1,
  capabilities: { deterministic: true },
  types: {
    Config: { initialState: [1, "string", "optional"], demand: [2, "string", "optional"],
      environment: [3, "string", "optional"], service: [4, "uint32", "optional"], effort: [5, "uint32", "optional"],
      simplified: [6, "bool", "optional"], attention: [7, "uint32", "optional"], question: [8, "string", "optional"],
      maintenance: [9, "bool", "optional"], feedback: [10, "bool", "optional"], installation: [11, "bool", "optional"] },
    State: { completed: [1, "uint32"], unfinished: [2, "uint32"], reviews: [3, "uint32"],
      runnerHours: [4, "uint32"], wait: [5, "uint32"], workflows: [6, "uint32"], merges: [7, "uint32"],
      product: [8, "uint32", "optional"] },
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const { continuation, illustration } = await import("./continuation-model.js");
    return continuation(config.initialState ? JSON.parse(config.initialState) : illustration(),
      JSON.parse(config.demand ?? "[]"), { ...config, schedule: JSON.parse(config.environment ?? "[]") }, seed);
  },
  step(run) { run.step(); },
  publicState: run => run.read(),
});
