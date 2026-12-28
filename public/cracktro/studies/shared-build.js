/* global CracktroSim */
// Illustrative: synthetic service demand, resource faults, detection and prices.
CracktroSim.simulator({
  service: "repotown.study.v1.SharedBuild", model: "fixed-step", dt: 1,
  capabilities: { deterministic: true },
  types: {
    Config: { pools: [1, "uint32"], capacity: [2, "uint32", "optional"], verifiers: [3, "uint32", "optional"],
      layout: [4, "string", "optional"], isolatedCache: [5, "bool", "optional"], ephemeral: [6, "bool", "optional"],
      coverage: [7, "uint32", "optional"], policy: [8, "string", "optional"], scenario: [9, "string", "optional"] },
    State: Object.fromEntries(["repositories", "organizations", "services", "exposed", "commonCauses", "concentration",
      "customerMinutes", "outageMinutes", "quarantines", "unnecessaryQuarantines", "unnecessaryRebuilds", "backlog",
      "peakBacklog", "amplification", "recoveryMinutes", "unresolved", "verified", "utilization", "queueMinutes",
      "queued", "failed", "patchesPending", "patchMinutes", "ordinary", "developerHours", "infrastructureDollars",
      "totalDollars", "recall", "cacheHits"].map((name, i) => [name, [i + 1, "double"]])),
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const { sharedBuild } = await import("../../engine/modules/ecosystem/shared-build.js");
    return sharedBuild(seed, config);
  },
  step(trial) { trial.advance(); },
  publicState(trial) { return trial.measures(); },
});
