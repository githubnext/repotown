const Config = {
  policy: [1, "string"], minutes: [2, "uint32"], failure: [3, "bool"],
  adopters: [4, "uint32", "optional"], reviewers: [5, "uint32", "optional"],
  productivity: [6, "uint32", "optional"], defectDensity: [7, "double", "optional"],
  populationSeed: [8, "uint32", "optional"], workloadSeed: [9, "uint32", "optional"],
  developerModel: [10, "bool", "optional"], interactionStrategy: [11, "string", "optional"],
  supervisionCapacity: [12, "uint32", "optional"], coordinationTooling: [13, "double", "optional"],
  learningAlternative: [14, "string", "optional"], horizonDays: [15, "uint32", "optional"],
  reviewEffort: [16, "string", "optional"],
  reviewStaffing: [17, "uint32", "optional"], staffing: [18, "string", "optional"],
  payroll: [19, "uint32", "optional"], fixedArrivals: [20, "bool", "optional"],
  stopArrivals: [21, "bool", "optional"], repairCompetition: [22, "uint32", "optional"],
  quality: [23, "uint32", "optional"], complexity: [24, "uint32", "optional"],
};

const measures = ["merges", "cleanMerges", "escapedSeverity", "unfinishedDemand", "openPulls", "backlog",
  "delegations", "verified", "humanHours", "reviewHours", "steeringHours", "agentHours", "inferenceCost",
  "cognitiveParticipation", "supervisionLoad", "peakLoad", "overloadFraction", "unattendedSessionHours",
  "reconstructionHours", "exposedSupervisors", "verificationBacklog", "observedDays", "completedSessions",
  "trust", "defectiveMerges"];
measures.push("reviewRequests", "pendingReviewRequests", "reviewEvents", "reviewResidenceHours",
  "scheduledPersonHours", "activePersonHours", "idlePersonHours", "blockedPersonHours", "overlapPersonHours");
const assessment = ["heldOutSubmittedPullRequests", "heldOutMergedPulls", "heldOutOpenIssues",
  "heldOutHumanActivityHours", "heldOutCognitiveParticipation", "independentPerformance", "delayedRetention",
  "transferPerformance", "diagnosisRate", "explanationRate", "recognitionRate", "confidenceCalibration",
  "latentImplementation", "latentVerification"];

export function developerSimulator(service, assess = false) {
  const keys = assess ? measures.concat(assessment) : measures;
  const State = { metrics: [1, "string"], measurementVersion: [2, "uint32"],
    ...Object.fromEntries(keys.map((key, i) => [key, [i + 3, "double"]])) };
  return {
    service: `repotown.study.v1.${service}`, model: "fixed-step", capabilities: { deterministic: true }, dt: 1,
    types: { Config, State }, config: "Config", state: "State",
    async init(config, { seed }) {
      const scenario = await import("./developer-town.js");
      return scenario.developerTrial(seed, config, assess);
    },
    step(trial) { trial.advance(); },
    publicState(trial) {
      const metrics = trial.observe();
      return { metrics: JSON.stringify(metrics), measurementVersion: 2,
        ...Object.fromEntries(keys.map(k => [k, metrics[k] ?? (k === "confidenceCalibration" ? -2 : -1)])) };
    },
  };
}
