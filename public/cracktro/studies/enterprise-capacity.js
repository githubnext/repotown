/* global CracktroSim */
const metrics = ["value", "accepted", "merged", "offered", "cost", "billed", "infrastructure", "costPerAccepted",
  "utilization", "idle", "p95", "eligibleWait", "misses", "criticalMisses", "criticalRatio", "budgetExhausted",
  "budgetWaiting", "policyWaiting", "interference", "opportunity", "jain", "worst", "growthRatio", "drf", "gpuStarved",
  "gpuWait", "reviewQueue", "integrationQueue", "reviewLoad", "interruptions", "rework", "debt", "incidents",
  "superseded", "failedSeconds", "sessions", "violations", "rejected", "commands", "authorChanges", "denied",
  "success", "backlog"];
CracktroSim.simulator({
  service: "repotown.study.v1.EnterpriseCapacity",
  model: "fixed-step",
  capabilities: { deterministic: true },
  dt: 1800,
  types: {
    Config: {
      regime: [1, "string", "optional"], infrastructure: [2, "string", "optional"], admin: [3, "string", "optional"],
      budget: [4, "string", "optional"], orgs: [5, "uint32", "optional"], heterogeneity: [6, "double", "optional"],
      adoption: [7, "double", "optional"], capacity: [8, "uint32", "optional"], gpu: [9, "uint32", "optional"],
      latency: [10, "double", "optional"], reviewFactor: [11, "double", "optional"], budgetTotal: [12, "double", "optional"],
      elasticity: [13, "double", "optional"], demand: [14, "double", "optional"], correlated: [15, "bool", "optional"],
      ramp: [16, "bool", "optional"], topology: [17, "string", "optional"], gpuDemand: [18, "double", "optional"],
      headroom: [19, "double", "optional"],
    },
    State: { ...Object.fromEntries(metrics.map((key, i) => [key, [i + 1, "double"]])),
      organizations: [metrics.length + 1, "string"] },
  },
  config: "Config",
  state: "State",
  async init(config, { seed }) {
    const { enterpriseWorkload } = await import("./enterprise-workload.js");
    return enterpriseWorkload(config, seed);
  },
  step(workload, { time, dt }) { workload.advance(time + dt); },
  publicState(workload) {
    const { growing, critical, ...state } = workload.observe();
    return state;
  },
});
