/* global CracktroSim */
CracktroSim.simulator({
  service: "repotown.study.v1.CalibratedEnterprise", model: "fixed-step", dt: 1,
  capabilities: { deterministic: true },
  types: {
    Config: { base: [1, "uint32"], borrowed: [2, "uint32"], service: [3, "uint32"],
      increaseTo: [4, "uint32", "optional"], upkeep: [5, "bool", "optional"], changeAt: [6, "uint32", "optional"],
      requireReviews: [7, "uint32", "optional"], strategy: [8, "string", "optional"], staff: [9, "string", "optional"],
      approvals: [10, "uint32", "optional"], shift: [11, "uint32", "optional"], automate: [12, "bool", "optional"],
      ...Object.fromEntries(["service", "shift", "approvals"].flatMap((key, i) =>
        ["Platform", "Api", "Web", "Mobile"].map((repo, j) => [key + repo, [13 + 4 * i + j, "uint32", "optional"]]))) },
    State: { completed: [1, "uint32"], arrived: [2, "uint32"], reviews: [3, "uint32"],
      runnerHours: [4, "uint32"], wait: [5, "uint32"], unfinished: [6, "uint32"] },
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const { enterprise } = await import("./calibrated-enterprise-model.js");
    return enterprise(seed, config);
  },
  step(run) { run.step(); },
  publicState: run => run.read(),
});
