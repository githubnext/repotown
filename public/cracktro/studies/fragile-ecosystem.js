/* global CracktroSim */
CracktroSim.simulator({
  service: "repotown.study.v1.FragileEcosystem",
  model: "fixed-step", capabilities: { deterministic: true }, dt: 1,
  types: {
    Config: { policy: [1, "string"], includeView: [2, "bool"], topology: [3, "string"],
      shock: [4, "string"], departure: [5, "bool"], upstreamMinutes: [6, "uint32"],
      abandon: [7, "bool"], constraint: [8, "string"], downstreamMinutes: [9, "uint32"] },
    State: {
      day: [1, "uint32"], workload: [2, "uint32"], view: [3, "string"],
      opened: [4, "uint32"], merged: [5, "uint32"], failed: [6, "uint32"], backlog: [7, "uint32"],
      lag: [8, "double"], incidents: [9, "uint32"], affected: [10, "double"], recovered: [11, "uint32"],
      developerMinutes: [12, "double"], ciMinutes: [13, "double"], exposureMinutes: [14, "double"],
      contributions: [15, "uint32"], releases: [16, "uint32"], consumers: [17, "uint32"],
      deployments: [18, "uint32"], issues: [19, "uint32"], blocked: [20, "uint32"],
      fragmentation: [21, "double"], recoveryMinutes: [22, "double"], cost: [23, "double"],
      peakOpen: [24, "uint32"], unsupported: [25, "uint32"], usersAtRisk: [26, "double"],
      lagMinutes: [27, "double"], missedFixes: [28, "uint32"], migrations: [29, "double"],
      maxCascade: [30, "uint32"], automation: [31, "uint32"], exposed: [32, "uint32"], potential: [33, "uint32"],
      maintenancePerConsumer: [34, "double"], successRate: [35, "double"], timeToUpgrade: [36, "double"],
      replacementCost: [37, "double"], downstreamUsers: [38, "double"],
    },
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const scenario = await import("./fragile-town.js");
    return { scenario, trial: scenario.createTrial(seed, config) };
  },
  step({ scenario, trial }, { time }) { scenario.advanceDay(trial, time + 1); },
  publicState({ scenario, trial }, { config }) { return scenario.observation(trial, config.includeView); },
});
