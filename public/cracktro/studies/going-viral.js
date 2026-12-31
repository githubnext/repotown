/* global CracktroSim */
const metrics = ["measurementVersion", "gameVersion", "week", "score", "product", "outstanding", "credits", "incidents",
  "gameAccepted", "firstDecisionWeeks", "decisionDensity", "diversity", "repetitionShare", "administrativeShare",
  "waitingWeeks", "firstChapterWeeks", "reachability", "peakPressure", "scarceWeeks", "accountingViolations",
  "warningCoverage", "warningLeadRatio", "recoveryOptions", "recoveryCost", "recoveryWeeks", "unfairFailures",
  "retainedAssets", "downstreamQueue", "maintenanceHours", "migrations", "sustainability",
  "uptime", "featureVelocity", "features", "unfinishedFeatures", "deployments", "rawFeatures", "featureDeployments",
  "preDeploymentHours", "availableHours", "outageHours", "outages", "recoveries", "openOutages",
  "escapes", "manualCaught", "testsCaught", "reviewCaught", "manualTestHours", "testRunnerHours", "repairHours",
  "testCost", "automationCost", "staffHours", "runnerHours", "vendorCost", "staffCost", "runnerCost", "deployedUptime",
  "week16Uptime", "week16FeatureVelocity", "featureDemand", "productDemand",
  "mainTestHours", "mainFailures", "mainRepairPRs", "mainBlocked", "mainBlockedHours", "mainDeveloperHours",
  "gateVersion", "cash", "profit", "savings", "capacityReleased", "paybackWeeks", "financialSurvival",
  "investmentReturn", "opportunityCost", "resourceEfficiency", "tailMargin", "exploitSignals", "policyVersion",
  "responseHours", "withinShift"];
CracktroSim.simulator({
  service: "repotown.study.v1.GoingViral", model: "fixed-step", capabilities: { deterministic: true }, dt: 1,
  types: {
    Config: { policy: [1, "string"], gameVersion: [2, "uint32"], growth: [3, "uint32", "optional"],
      decisions: [4, "uint32", "optional"], repetition: [5, "uint32", "optional"], definition: [6, "string", "optional"],
      developers: [7, "uint32", "optional"] },
    State: Object.fromEntries(metrics.map((key, i) => [key, [i + 1, "double"]])),
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const { createGameplay } = await import("../../engine/modules/gameplay.js");
    if (!config.policy || ["human", "llm"].includes(config.policy)) throw new Error("Expected a synthetic player policy");
    return createGameplay(seed, config);
  },
  step(model) { model.advance(); },
  publicState(model) { return model.measures(); },
});
