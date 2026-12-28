/* global CracktroSim */
CracktroSim.simulator({
  service: "repotown.study.v1.RunnerProvisioning",
  model: "fixed-step",
  capabilities: { deterministic: true },
  dt: 1800,
  types: {
    Config: {
      scaling: [1, "string"], scenario: [2, "string", "optional"], warm: [3, "uint32", "optional"],
      up: [4, "uint32", "optional"], down: [5, "uint32", "optional"], spread: [6, "double", "optional"],
    },
    State: Object.fromEntries(["p95", "violations", "startup", "shortfall", "utilization", "idle", "infrastructure",
      "execution", "cost", "coverage", "error", "reversals", "unused", "cancelledExecution", "wasted", "jain",
      "accepted", "lead", "merged", "value", "reviewQueue", "integrationQueue", "rework", "incidents", "requests",
      "failures", "gpuWait", "backlog", "eligibleWait", "agentTime", "pendingWait", "capacityWait", "inference",
      "success", "cancellations", "occupied", "retries", "waiting", "starvation", "gpuStarved", "shortWait",
      "neighborWait", "grantJain", "worst", "reviewLoad", "debt", "throughput"]
      .map((key, i) => [key, [i + 1, "double"]])),
  },
  config: "Config",
  state: "State",
  async init(config, { seed }) {
    const { provisioningWorkload } = await import("./provisioning-workload.js");
    return provisioningWorkload(config, seed);
  },
  step(workload, { time, dt }) { workload.advance(time + dt); },
  publicState(workload) {
    const { allocation, ...metrics } = workload.observe();
    return metrics;
  },
});
