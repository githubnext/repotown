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
      commons: [11, "bool", "optional"], sigma: [12, "double", "optional"], agentLimit: [13, "uint32", "optional"],
      weight: [14, "double", "optional"], scheduled: [15, "uint32", "optional"], gpu: [16, "uint32", "optional"],
      outages: [17, "bool", "optional"], cancelRate: [18, "double", "optional"], retries: [19, "uint32", "optional"],
      reserve: [20, "uint32", "optional"], ageSeconds: [21, "double", "optional"], backfillSeconds: [22, "double", "optional"],
      mix: [23, "double", "optional"], shared: [24, "bool", "optional"],
      workload: [25, "string", "optional"], agentOnly: [26, "bool", "optional"],
    },
    State: {
      backlog: [1, "uint32"], success: [2, "uint32"], cancellations: [3, "uint32", "optional"], p95: [4, "double"],
      cost: [5, "double", "optional"], inference: [6, "double", "optional"], utilization: [7, "double", "optional"],
      wasted: [8, "double", "optional"], violations: [9, "uint32", "optional"],
      occupied: [10, "double", "optional"], waiting: [11, "double", "optional"], eligibleWait: [12, "double", "optional"],
      starvation: [13, "uint32", "optional"], jain: [14, "double", "optional"], worst: [15, "double", "optional"],
      accepted: [16, "uint32", "optional"], merged: [17, "uint32", "optional"], value: [18, "double", "optional"],
      reviewLoad: [19, "double", "optional"], reviewQueue: [20, "uint32", "optional"], integrationQueue: [21, "uint32", "optional"],
      rework: [22, "uint32", "optional"], debt: [23, "double", "optional"], incidents: [24, "uint32", "optional"],
      shortWait: [25, "double", "optional"], neighborWait: [26, "double", "optional"], gpuStarved: [27, "uint32", "optional"],
      retries: [28, "uint32", "optional"], cancelledExecution: [29, "double", "optional"], allocation: [30, "string", "optional"],
      grantJain: [31, "double", "optional"], throughput: [32, "double", "optional"],
      workflowElapsed: [33, "double", "optional"], agentStartDelay: [34, "double", "optional"],
      runnerSeconds: [35, "double", "optional"], knownCredits: [36, "double", "optional"],
      missingCreditAttempts: [37, "uint32", "optional"], replay: [38, "string", "optional"],
    },
  },
  config: "Config",
  state: "State",
  async init(config, { seed }) {
    if (config.workload) {
      const { offlineActionsWorkload } = await import("./actions-offline.js");
      return offlineActionsWorkload(config, seed);
    }
    const { actionsWorkload } = await import("./actions-workload.js");
    return actionsWorkload(config, seed);
  },
  step(workload, { time, dt }) { workload.advance(time + dt); },
  publicState(workload) { return workload.observe(); },
});
