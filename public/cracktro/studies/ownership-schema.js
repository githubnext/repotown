// Both dividend studies use the same portfolio, ownership controls and ledger.
const controls = ["strategy", "estimand", "start", "eligibility", "owner", "implementation", "configuration",
  "execution", "authorization", "repositories", "density", "frequency", "divergence", "heterogeneity", "expertise",
  "complexity", "utilization", "staff", "latency", "pins", "sharedFailure", "independentFailure", "capability",
  "growth", "churn", "shock", "migrate", "sequence", "cadence", "canary", "versions", "exceptions", "customization",
  "retirement", "delegation", "abandon", "defer", "wage", "runner", "impact", "discount", "detailed", "populationSeed", "localFailure"];
export const metrics = ["month", "repositories", "added", "removed", "installations", "active", "uninstalled", "builds",
  "repairs", "adopted", "retired", "abandoned", "unsupported", "demand", "attempts", "useful", "failed", "duplicated",
  "credits", "runnerHours", "localHours", "platformHours", "platformCapacity", "maintenance", "review", "product",
  "manual", "cost", "loss", "benefit", "backlog", "platformBacklog", "skew", "incidents", "blast", "repoHours",
  "detection", "recovery", "costPerRepo", "perOutcome", "perInstall", "onboarding", "saturation", "capacityRecovered",
  "displaced", "clean", "liability", "first", "sustained", "ageHours", "potential", "faultBlast", "recoveryPeak",
  "support", "modifications", "adoptionHours", "repairEffort", "discountedLoss", "planned", "migrated", "openIncidents",
  "productReview", "replacement", "replaced", "workforce", "manualHours", "deferred", "gross", "jobFailures", "upgradeLatency"];
export const Installation = { repository: [1, "uint32", "optional"], workflow: [2, "uint32", "optional"], strategy: [3, "string"],
  owner: [4, "string", "optional"], implementation: [5, "string", "optional"], configuration: [6, "string", "optional"],
  execution: [7, "string", "optional"], authorization: [8, "string", "optional"] };
export const Config = { ...Object.fromEntries(controls.map((k, i) => [k, [i + 1, i < 9 ? "string" : "uint32", "optional"]])),
  portfolio: [98, "Installation", "repeated"], from: [99, "string", "optional"], trace: [100, "bool", "optional"] };
export const State = (names, evidence = 100) => ({ ...Object.fromEntries(names.map((k, i) => [k, [i + 1, "double"]])),
  evidence: [evidence, "string", "optional"] });
