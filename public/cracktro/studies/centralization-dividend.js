/* global CracktroSim */
// Illustrative enterprise. One synchronized step closes a fiscal month.
const controls = ["strategy", "estimand", "start", "eligibility", "owner", "implementation", "configuration",
  "execution", "authorization", "repositories", "density", "frequency", "divergence", "heterogeneity", "expertise",
  "complexity", "utilization", "staff", "latency", "pins", "sharedFailure", "independentFailure", "capability",
  "growth", "churn", "shock", "migrate", "sequence", "cadence", "canary", "versions", "exceptions", "customization",
  "retirement", "delegation", "abandon", "defer", "wage", "runner", "impact", "discount", "detailed", "populationSeed", "localFailure", "commonShare"];
const metrics = ["month", "repositories", "added", "removed", "installations", "active", "uninstalled", "builds",
  "repairs", "adopted", "retired", "abandoned", "unsupported", "demand", "attempts", "useful", "failed", "duplicated",
  "credits", "runnerHours", "localHours", "platformHours", "platformCapacity", "maintenance", "review", "product",
  "manual", "cost", "loss", "benefit", "backlog", "platformBacklog", "skew", "incidents", "blast", "repoHours",
  "detection", "recovery", "costPerRepo", "perOutcome", "perInstall", "onboarding", "saturation", "capacityRecovered",
  "displaced", "clean", "liability", "first", "sustained", "ageHours", "potential", "faultBlast", "recoveryPeak",
  "support", "modifications", "adoptionHours", "repairEffort", "discountedLoss", "planned", "migrated", "openIncidents",
  "productReview", "replacement", "replaced", "workforce", "manualHours", "deferred", "gross", "jobFailures", "upgradeLatency"];
CracktroSim.simulator({
  service: "repotown.study.v1.CentralizationDividend", model: "fixed-step", dt: 1,
  capabilities: { deterministic: true },
  types: {
    Installation: { repository: [1, "uint32", "optional"], workflow: [2, "uint32", "optional"], strategy: [3, "string"],
      owner: [4, "string", "optional"], implementation: [5, "string", "optional"], configuration: [6, "string", "optional"],
      execution: [7, "string", "optional"], authorization: [8, "string", "optional"] },
    Config: { ...Object.fromEntries(controls.map((k, i) => [k, [i + 1, i < 9 ? "string" : "uint32", "optional"]])),
      portfolio: [98, "Installation", "repeated"], from: [99, "string", "optional"], trace: [100, "bool", "optional"] },
    State: { ...Object.fromEntries(metrics.map((k, i) => [k, [i + 1, "double"]])),
      evidence: [100, "string", "optional"] },
  },
  config: "Config", state: "State",
  async init({ trace, ...config }, { seed }) {
    const { centralization } = await import("../../engine/modules/centralization.js");
    return { model: centralization(seed, config), trace };
  },
  step({ model }) { model.step(); },
  publicState({ model, trace }) {
    return { ...model.read() ?? Object.fromEntries(metrics.map(k => [k, 0])),
      ...(trace && { evidence: JSON.stringify(model.inspect()) }) };
  },
});
