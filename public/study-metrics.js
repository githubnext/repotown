// Pure zero-dependency declarative metric metadata, polarity, and missing/censoring rules
// shared across unbuilt Node CLI, browser Studies, MCP, and Clover.

/** @typedef {"higher" | "lower" | "neutral"} MetricDirection */

export const METRIC_DEPENDENCY_GRAPH_VERSION = 2;
export const reviewReadyMetrics = ["verdicts", "readyObligations", "requestedInspectionHours", "reviewInspectionHours", "reviewWaitingHours"];

/** @returns {"unknown" | "incomplete" | "complete"} */
export function metricDependencyGraphStatus(entry) {
  const definitions = entry.metricDefinitions ?? entry.metricDefs ?? entry.semantics?.metrics ?? {};
  const hasDeclaredEdges = Object.values(definitions).some(definition =>
    Object.hasOwn(definition ?? {}, "dependsOn"));
  const status = entry.metricDependencyGraphStatus ?? (hasDeclaredEdges ? "incomplete" : "unknown");
  if (status !== "unknown" && status !== "incomplete" && status !== "complete") {
    throw new TypeError(`Invalid metric dependency graph status: ${status}`);
  }
  return status;
}

const isPlainObject = v => v !== null && typeof v === "object" && !Array.isArray(v);

const SHARED_DIVIDEND_MISSING = Object.freeze([
  "detection", "recovery", "saturation", "onboarding", "first", "sustained", "costPerRepo", "perOutcome", "perInstall",
  "adoptionHours", "upgradeLatency", "repairEffort",
]);

const TESTING_STUDY_IDS = Object.freeze([
  "testing-strategy-comparison",
  "testing-automation-roi",
  "testing-automation-saturation",
  "testing-flakiness-trust",
  "testing-agent-independence",
  "testing-organizational-maturity",
  "testing-adaptive-allocation",
]);

const TESTING_MISSING_METRICS = Object.freeze({
  breakEven: -1,
  projectedBreakEven: -1,
  costPerDiscovery: -1,
  detectionLatencyHours: -1,
  investigationLatencyHours: -1,
});

const TESTING_LATENT_SET = new Set([
  "detectionProbability",
  "actualDefectDetection",
  "escapedDefects",
  "avoidedDefects",
  "mutationScore",
  "behavioralCoverage",
  "productionQuality",
  "correlatedErrors",
  "assetDecay",
  "obsoleteTests",
]);

/**
 * Declarative missing-value and censoring rules by study template ID.
 * Missing sentinels represent unobserved or right-censored events, never zero.
 * @type {Readonly<Record<string, { all?: number, except?: readonly string[], metrics?: Readonly<Record<string, number>> }>>}
 */
export const STUDY_MISSING_RULES = Object.freeze({
  ...Object.fromEntries(TESTING_STUDY_IDS.map(id => [id, Object.freeze({ metrics: TESTING_MISSING_METRICS })])),
  "going-viral": Object.freeze({
    metrics: Object.freeze({ uptime: -1, deployedUptime: -1, featureVelocity: -1, week16Uptime: -1, week16FeatureVelocity: -1,
      paybackWeeks: -1, investmentReturn: -2, resourceEfficiency: -1, financialSurvival: -1, tailMargin: -1e12,
      responseHours: -1, withinShift: -1,
      firstDecisionWeeks: -1, firstChapterWeeks: -1, repetitionShare: -1, administrativeShare: -1,
      decisionDensity: -1, peakPressure: -1, downstreamQueue: -1, maintenanceHours: -1, sustainability: -1,
      warningCoverage: -1, warningLeadRatio: -1, recoveryOptions: -1, recoveryCost: -1, recoveryWeeks: -1,
      unfairFailures: -1, retainedAssets: -1, reachability: -1, gameAccepted: -1 }),
  }),
  "security-economy": Object.freeze({
    metrics: Object.freeze({
      selection: -10,
      lossRatio: -1,
      combinedRatio: -1,
      volatility: -1,
      insurerHHI: -1,
      bookHHI: -1,
      supplierHHI: -1,
      tailDependence: -1,
    }),
  }),
  "enterprise-campaign-surge": Object.freeze({
    metrics: Object.freeze({
      recoveryDays: -1,
      postSurgeRecoveryHours: -1,
      budgetExhaustionDay: -1,
    }),
  }),
  monoculture: Object.freeze({ all: -1 }),
  "learning-dividend": Object.freeze({
    metrics: Object.freeze(Object.fromEntries([
      "firstDiagnosis", "subsequentDiagnosis", "survival", "reuseRate", "transferRate", "costPerLesson",
      "applicationsPerLesson", "duplicateRatio", "expertSaturation", ...SHARED_DIVIDEND_MISSING,
    ].map(metric => [metric, -1]))),
  }),
  "centralization-dividend": Object.freeze({
    metrics: Object.freeze(Object.fromEntries(SHARED_DIVIDEND_MISSING.map(metric => [metric, -1]))),
  }),
  "digital-immune-system": Object.freeze({ all: -1, except: Object.freeze(["lateGrowth"]) }),
  "automation-economics": Object.freeze({
    metrics: Object.freeze({
      breakEven: -1,
      perOutcome: -1,
      reliability: -1,
      perWorkflow: -1,
      frequency: -1,
      share: -1,
      sustainability: -1,
    }),
  }),
  "invisible-enterprise": Object.freeze({
    metrics: Object.freeze({
      capture: -1,
      loglinear: -1,
      weightedAudit: -1,
      estimate: -1,
      particles: -1,
      riskProbability: -1,
      brier: -1,
      logScore: -1,
      absoluteError: -1,
      squaredError: -1,
    }),
  }),
  "adaptive-director": Object.freeze({ all: -1 }),
  "adaptive-players": Object.freeze({ all: -1 }),
  "community-resilience": Object.freeze({ all: -1 }),
  "npc-cognition": Object.freeze({ all: -1 }),
  observability: Object.freeze({ all: -1 }),
  "trusted-maintainer": Object.freeze({ all: -1 }),
  "phishing-epidemic": Object.freeze({ all: -1 }),
  "blind-investigator": Object.freeze({ all: -1 }),
  "shared-build": Object.freeze({ all: -1 }),
  "security-marketplace": Object.freeze({ all: -1 }),
  "agent-arms-race": Object.freeze({ all: -1 }),
  "security-governor": Object.freeze({ all: -1 }),
});

/**
 * Canonical Phase 2C Section 10 quality measurement definitions.
 * Declares units, polarity, epistemic status, denominators, observation intervals,
 * censoring sentinels, measurement version, and canonical source mechanism.
 */
const QUALITY_METRIC_DEFINITIONS_V1 = Object.freeze({
  introducedDefects: Object.freeze({
    id: "introducedDefects",
    label: "Introduced defects",
    unit: "count",
    direction: "lower",
    epistemicStatus: "latent",
    observationInterval: "study-horizon",
    population: "repository-changes",
    denominator: "study-horizon",
    missingSentinel: -1,
    censored: true,
    version: 1,
    sourceMechanism: "testing-model/quality-measurements",
  }),
  observations: Object.freeze({
    id: "observations",
    label: "Observations",
    unit: "count",
    direction: "neutral",
    epistemicStatus: "observed",
    observationInterval: "study-horizon",
    population: "verification-channels",
    denominator: "study-horizon",
    missingSentinel: null,
    censored: false,
    version: 1,
    sourceMechanism: "testing-model/quality-measurements",
  }),
  confirmedDefects: Object.freeze({
    id: "confirmedDefects",
    label: "Confirmed defects",
    unit: "count",
    direction: "neutral",
    epistemicStatus: "observed",
    observationInterval: "study-horizon",
    population: "diagnosed-defects",
    denominator: "study-horizon",
    missingSentinel: null,
    censored: false,
    version: 1,
    sourceMechanism: "testing-model/quality-measurements",
  }),
  firstDiscoveries: Object.freeze({
    id: "firstDiscoveries",
    label: "First discoveries",
    unit: "count",
    direction: "higher",
    epistemicStatus: "observed",
    observationInterval: "study-horizon",
    population: "unique-discovered-defects",
    denominator: "study-horizon",
    missingSentinel: null,
    censored: false,
    version: 1,
    sourceMechanism: "testing-model/quality-measurements",
  }),
  independentConfirmations: Object.freeze({
    id: "independentConfirmations",
    label: "Independent confirmations",
    unit: "count",
    direction: "higher",
    epistemicStatus: "observed",
    observationInterval: "study-horizon",
    population: "corroborating-findings",
    denominator: "confirmed-defects",
    missingSentinel: null,
    censored: false,
    version: 1,
    sourceMechanism: "testing-model/quality-measurements",
  }),
  duplicateDiscoveryEffortHours: Object.freeze({
    id: "duplicateDiscoveryEffortHours",
    label: "Duplicate discovery effort",
    unit: "hours",
    direction: "lower",
    epistemicStatus: "observed",
    observationInterval: "study-horizon",
    population: "human-inspection-sessions",
    denominator: "quality-engineering-hours",
    missingSentinel: null,
    censored: false,
    version: 1,
    sourceMechanism: "testing-model/quality-measurements",
  }),
  falsePositives: Object.freeze({
    id: "falsePositives",
    label: "False positives",
    unit: "count",
    direction: "lower",
    epistemicStatus: "latent",
    observationInterval: "study-horizon",
    population: "failing-checks",
    denominator: "failing-checks",
    missingSentinel: -1,
    censored: true,
    version: 1,
    sourceMechanism: "testing-model/quality-measurements",
  }),
  confirmedFalseAlarms: Object.freeze({
    id: "confirmedFalseAlarms",
    label: "Confirmed false alarms",
    unit: "count",
    direction: "lower",
    epistemicStatus: "observed",
    observationInterval: "study-horizon",
    population: "completed-investigations",
    denominator: "completed-investigations",
    missingSentinel: null,
    censored: false,
    version: 1,
    sourceMechanism: "testing-model/quality-measurements",
  }),
  detectionLatencyHours: Object.freeze({
    id: "detectionLatencyHours",
    label: "Detection latency",
    unit: "hours",
    direction: "lower",
    epistemicStatus: "latent",
    observationInterval: "introduction-to-first-discovery",
    population: "confirmed-defects",
    denominator: "uncensored-detections",
    missingSentinel: -1,
    censored: true,
    version: 1,
    sourceMechanism: "testing-model/quality-measurements",
  }),
  diagnosisLatencyHours: Object.freeze({
    id: "diagnosisLatencyHours",
    label: "Diagnosis latency",
    unit: "hours",
    direction: "lower",
    epistemicStatus: "observed",
    observationInterval: "observation-to-diagnosis",
    population: "conclusive-investigations",
    denominator: "uncensored-diagnoses",
    missingSentinel: -1,
    censored: true,
    version: 1,
    sourceMechanism: "testing-model/quality-measurements",
  }),
  repairLatencyHours: Object.freeze({
    id: "repairLatencyHours",
    label: "Repair latency",
    unit: "hours",
    direction: "lower",
    epistemicStatus: "observed",
    observationInterval: "diagnosis-to-correction",
    population: "resolved-repairs",
    denominator: "uncensored-repairs",
    missingSentinel: -1,
    censored: true,
    version: 1,
    sourceMechanism: "testing-model/quality-measurements",
  }),
  verificationLatencyHours: Object.freeze({
    id: "verificationLatencyHours",
    label: "Verification latency",
    unit: "hours",
    direction: "lower",
    epistemicStatus: "observed",
    observationInterval: "correction-to-verification",
    population: "verified-repairs",
    denominator: "uncensored-verifications",
    missingSentinel: -1,
    censored: true,
    version: 1,
    sourceMechanism: "testing-model/quality-measurements",
  }),
  escapedDefects: Object.freeze({
    id: "escapedDefects",
    label: "Escaped defects",
    unit: "count",
    direction: "lower",
    epistemicStatus: "latent",
    observationInterval: "study-horizon",
    population: "merged-changes",
    denominator: "merged-changes",
    missingSentinel: null,
    censored: false,
    version: 1,
    sourceMechanism: "testing-model/quality-measurements",
  }),
  incidents: Object.freeze({
    id: "incidents",
    label: "Incidents",
    unit: "count",
    direction: "lower",
    epistemicStatus: "observed",
    observationInterval: "study-horizon",
    population: "operational-incidents",
    denominator: "study-horizon",
    missingSentinel: null,
    censored: false,
    version: 1,
    sourceMechanism: "testing-model/quality-measurements",
  }),
  regressions: Object.freeze({
    id: "regressions",
    label: "Regressions",
    unit: "count",
    direction: "lower",
    epistemicStatus: "observed",
    observationInterval: "study-horizon",
    population: "corrective-changes",
    denominator: "repairs",
    missingSentinel: null,
    censored: false,
    version: 1,
    sourceMechanism: "testing-model/quality-measurements",
  }),
  residualDefects: Object.freeze({
    id: "residualDefects",
    label: "Residual defects",
    unit: "count",
    direction: "lower",
    epistemicStatus: "observed",
    observationInterval: "horizon-cutoff",
    population: "unresolved-defects-at-cutoff",
    denominator: "cutoff-population",
    missingSentinel: null,
    censored: false,
    version: 1,
    sourceMechanism: "testing-model/quality-measurements",
  }),
  discoveryEfficiency: Object.freeze({
    id: "discoveryEfficiency",
    label: "Discovery efficiency",
    unit: "rate",
    direction: "higher",
    epistemicStatus: "observed",
    observationInterval: "study-horizon",
    population: "unique-discovered-defects",
    denominator: "quality-engineering-hours",
    missingSentinel: -1,
    censored: true,
    version: 1,
    sourceMechanism: "testing-model/quality-measurements",
  }),
});

function confirmationDefinition(id, label, population, direction = "neutral") {
  return Object.freeze({
    ...QUALITY_METRIC_DEFINITIONS_V1.independentConfirmations,
    id,
    label,
    population,
    direction,
    version: 2,
    sourceMechanism: "testing-provenance/structural-comparison",
  });
}

const confirmations = Object.freeze({
  totalConfirmations: confirmationDefinition("totalConfirmations",
    "Confirmed observations", "confirmed-observations"),
  distinctConfirmations: confirmationDefinition("distinctConfirmations",
    "Distinct confirming detectors", "confirming-detectors"),
  independentConfirmations: confirmationDefinition("independentConfirmations",
    "Structurally independent confirmations", "structurally-separate-sources", "higher"),
  correlatedConfirmations: confirmationDefinition("correlatedConfirmations",
    "Confirmations with shared sources", "shared-source-confirmations"),
  unknownIndependence: confirmationDefinition("unknownIndependence",
    "Confirmations with incomplete provenance", "unknown-source-confirmations"),
});

export const QUALITY_METRIC_DEFINITIONS = Object.freeze({ ...QUALITY_METRIC_DEFINITIONS_V1, ...confirmations });

export function qualityMetricDefinitions(measurementVersion = 2) {
  if (measurementVersion === 1) return QUALITY_METRIC_DEFINITIONS_V1;
  if (measurementVersion === 2) return QUALITY_METRIC_DEFINITIONS;
  throw new Error("Unsupported quality measurement version");
}

const PHASE_2C_DEDICATED_QUALITY_METRICS = new Set([
  "introducedDefects",
  "confirmedDefects",
  "firstDiscoveries",
  ...Object.keys(confirmations),
  "duplicateDiscoveryEffortHours",
  "confirmedFalseAlarms",
  "diagnosisLatencyHours",
  "repairLatencyHours",
  "verificationLatencyHours",
  "residualDefects",
  "discoveryEfficiency",
]);

const HIGHER_METRICS = new Set([
  "accepted", "accuracy", "acquired", "activated", "active", "actualDefectDetection", "adopted", "adoptions", "applications",
  "attribution", "attributionAccuracy", "automationRoi", "autonomous", "autonomousDays", "avoidedDefects", "behavioralCoverage",
  "benefit", "bounded", "boundsFeasible", "candidateAcceptanceRate", "capacityRecovered", "caught",
  "certified", "clean", "cleanMerged", "cleanMerges", "cleanRetained", "cleanTrust", "closedRecall",
  "competence", "completeness", "completed", "contained", "coverage", "dau", "defectsPerHour", "delivered",
  "deliveredFeatures", "deliveredValue", "deployments", "detected", "detectionProbability", "diagnosed",
  "discovered", "discoveryEfficiency", "discoveryRate", "diversity", "documentation",
  "ecosystemBenefit", "edgePrecision", "edgeRecall", "effective", "effectiveCoverage", "efficiency",
  "eliminated", "entityPrecision", "entityRecall", "ess", "exploratoryConversionCount", "failurePrecision",
  "fairness", "featureHours", "firstDiscoveries", "fit", "flowPct",
  "green", "gross", "growthRatio", "handsOff", "humanMerges", "identified", "independent", "independentConfirmations", "independentCoverage",
  "informationGain", "informationPerCredit", "interpretationAccuracy", "intervalCovered", "jain",
  "learning", "leverage", "managedMerges", "marginalDiscoveryValue", "mau", "merged", "merges", "mutationScore",
  "net", "netRoi", "novelty", "objectives", "ordinaryDeployments",
  "output", "outsideMerges", "pointEstimateAvailable", "postDeparture", "precision", "prevented", "privateBenefit", "privateReturn",
  "product", "productionQuality", "profit", "progression", "qualified", "rareCapture", "reactivated", "realizedValue", "recall",
  "recognized", "recovered", "recoveries", "redundancy", "releases", "reliability", "remediated",
  "remediationRate", "removed", "repaired", "reputation", "restored", "retained", "retention", "reuseRate",
  "reviewed", "riskProfit", "satisfaction", "savings", "severityWeightedDiscovery", "severityWeightedMdv",
  "signalTrust", "socialReturn", "stability", "stars", "success", "successRate",
  "sufficient", "suitability", "survival", "sustainability", "sustainable", "teamValue", "transfer", "transferRate", "truckFactor",
  "trust", "understood", "uniqueAutomatedDiscoveries", "uniqueConfirmedDefects", "uniqueManualDiscoveries",
  "useful", "usefulGenerationRate", "validatedApplications", "value", "verificationRate", "verified", "verifiedRepairs",
  "wau", "welfare", "won", "workflowCompleted", "worst",
]);

const LOWER_METRICS = new Set([
  "abandoned", "absoluteError", "acknowledgementMinutes", "activeMinutes", "actualDebt", "actualError",
  "adoptionDays", "adoptionHours", "affected", "agentMinutes", "alerts", "amplification", "annualLoss",
  "assetDecay", "authorizationMinutes", "backlog", "backlogGrowth", "bankruptcies", "beliefError", "billed", "blastError",
  "blocked", "blockedHours", "bookHHI", "breakEven", "brier",
  "budgetExhausted", "calibrationError", "cancellations", "cancelled", "cappedHours", "cappedSeconds",
  "censored", "churned", "ciMinutes", "ciTurnaroundMinutes", "cleanBacklog",
  "cleanHeld", "cleanMinutes", "cofailure", "cohortExposure", "cohortPending", "collisions",
  "combinedRatio", "compromised", "concentration", "conditionDays", "conflicts", "containmentMinutes",
  "correlatedErrors", "cost", "costPerAccepted", "costPerDiscovery", "costPerLesson", "costPerRecovery", "costPerRepo", "credits",
  "criticalMisses", "customerDays", "customerExposure", "customerMinutes", "damage", "debt",
  "debtDays", "decisionLoss", "decisionMinutes", "decisionRegret", "defaults", "defective",
  "defectiveMerges", "defensiveMinutes", "deferred", "deferredFixes", "delayed", "departed", "dependence",
  "deploymentDays", "deskMinutes", "detectionHours", "detectionLatencyHours", "detectionMinutes", "developerHours", "developerMinutes",
  "developmentQueue", "diagnosisHours", "discountedLoss", "displaced",
  "displacedDeployments", "distrust", "dormant", "duplicateHours", "duplicateRate", "duplicateRatio",
  "duplicates", "effort", "elapsed", "eligibleWait", "employeeMinutes", "engineeringHours", "error", "escaped", "escapedDefects",
  "evidenceHHI", "excess", "excluded", "exhausted", "expenses",
  "expertQueue", "expertSaturation", "exposed", "exposure", "exposureMinutes", "externality",
  "failed", "failures", "falseAlarms", "falseAssurance", "falseAttribution", "falseHolds",
  "falsePositive", "falsePositiveRate", "falsePositives", "falseReassurance", "falseSuspicion", "falseWarnings",
  "fatigue", "firstBreach", "firstCost", "firstDiagnosis", "firstExposure", "firstReportMinutes", "fixedExposure",
  "flakinessRate", "followExposure", "followPending", "fragmentation", "frozenHours", "gap", "gpuWait", "harmful", "hazard",
  "hhi", "hidden", "humanHours", "humanMinutes", "humanWorkloadHours",
  "ignoredFailures", "impactBeforeDetection", "incomplete", "incompleteIntake", "incorrect", "incorrectCost",
  "incidents", "infrastructure", "infrastructureDollars", "insurerHHI", "integrationQueue", "interest",
  "interference", "interruptions", "interventions", "introduced", "invalidRate", "investigationHours",
  "investigationLatencyHours", "investigatorMinutes", "irrecoverable", "jobFailures", "knowledgeDowntime",
  "lag", "lagMinutes", "latencyHours", "leadHours", "leadMinutes", "learningCost", "learningQueue",
  "localHours", "logScore", "loss", "lossHHI",
  "lossRatio", "lost", "maintainerMinutes", "maintenance", "maintenanceBacklog", "maintenanceBurden",
  "maintenanceCost", "maintenancePerConsumer", "measurementSpent",
  "migrationCost", "missed", "missedFixes", "mistakes", "monday", "mondayDrift", "nightPages",
  "obsoleteTests", "observedError", "open", "openIncidents", "operating", "operationalHours", "operationalRisk",
  "operations", "oscillation", "outage", "outageMinutes",
  "outstanding", "overshoot", "overtime", "p95", "paid", "passiveMinutes", "patchesPending", "patchMinutes", "peak",
  "peakBacklog", "peakLoss", "peakOpen", "peakRecovery", "pending", "perInstall", "perOutcome",
  "perWorkflow", "platformBacklog", "platformHours", "premiums", "principal", "projectedBreakEven", "propagationCost", "queryDollars",
  "queue", "queued", "queueMinutes", "rebuildCost", "recognitionMinutes", "recoveryDays", "recoveryDebt",
  "recoveryHours", "recoveryMinutes", "recurrences", "regression", "regressionRecurrence", "remediation", "remaining", "repairBacklog",
  "repairDays", "repairEffort", "repairHours", "repairLoad", "repairSpent", "repairWait", "repeated",
  "repeatExposure", "repeatReports", "replacementCost", "repoHours", "reserveCost", "residentSeconds",
  "residual", "residualExposure", "responseHours", "retestBacklog", "reversals",
  "reviewHours", "reviewMinutes", "reviewQueue", "reviewSeconds", "reviewWait", "rework",
  "rollbacks", "runFailures", "runnerHours", "runnerQueue", "runnerWait", "runnerWaitMinutes", "saturated", "securityDebt",
  "securitySpend", "severe", "sharedAncestry", "shortfall", "silentChurn", "spend", "spent",
  "squaredError", "startup", "stock", "subsequentCost", "subsequentDiagnosis", "sufficientMinutes",
  "supplierHHI", "switches", "tailDependence", "telemetryDollars", "testingCost", "timeToDiversity", "timeToUpgrade",
  "tokenCost", "totalCost", "totalDollars", "triageLoad", "unanswered", "unattended", "uncompensated",
  "uncontained", "undiscovered", "undiscoveredDays", "unfinished", "uninsured", "unmet", "unnecessary",
  "unnecessaryEscalations", "unnecessaryQuarantines", "unnecessaryRebuilds", "unrecovered", "unreleased",
  "unresolved", "unreviewed", "unseen", "unserved", "unsubmitted", "unsupported", "unverified", "upgradeLatency",
  "upstreamUnseen", "usersAtRisk", "validationBacklog", "validationDays", "violations", "volatility", "wait",
  "waiting", "wasted", "withdrawn",
  "obligationEnd", "pendingReviewRequests",
  "reviewObligationWaitingHours", "reviewWaitingHours", "unattributedObligations",
  "confirmedFalseAlarms", "diagnosisLatencyHours", "duplicateDiscoveryEffortHours",
  "introducedDefects", "repairLatencyHours", "residualDefects", "verificationLatencyHours",
]);

/** @type {Readonly<Record<string, Readonly<Record<string, MetricDirection>>>>} */
export const STUDY_DIRECTION_OVERRIDES = Object.freeze({
  ...Object.fromEntries(TESTING_STUDY_IDS.map(id => [id, Object.freeze({
    codeCoverage: "neutral",
    overlappingDiscoveries: "neutral",
    testingAllocation: "neutral",
  })])),
  "security-economy": Object.freeze({ retained: "lower" }),
  "invisible-enterprise": Object.freeze({ logScore: "lower" }),
  "enterprise-campaign-surge": Object.freeze({
    clean: "higher",
    reviewQueue: "lower",
    reviewQueueTw: "lower",
    reviewWipTw: "lower",
    reviewWaitMean: "lower",
    reviewWaitP50: "lower",
    reviewWaitP75: "lower",
    reviewWaitP90: "lower",
    reviewWaitP99: "lower",
    reviewServiceMean: "lower",
    reviewServiceP90: "lower",
    backlogAgeMean: "lower",
    backlogAgeP90: "lower",
    reviewUtilization: "neutral",
    reviewSaturationHours: "lower",
    reviewInterruptions: "lower",
    runnerWaitMean: "lower",
    runnerWaitP90: "lower",
    runnerWaitP99: "lower",
    runnerServiceMean: "lower",
    runnerLeaseUtilization: "neutral",
    runnerServiceUtilization: "neutral",
    runnerSaturationHours: "lower",
    throughputPerDay: "higher",
    crossTeamDisplacementHours: "lower",
    displacedAdmissions: "lower",
    strandedRejections: "lower",
    postSurgeRecoveryHours: "lower",
    unfinishedAtSurgeEnd: "lower",
    budgetExhaustionDay: "higher",
    rightCensoredItems: "lower",
    reviewRmstHours: "lower",
    littleLawRelError: "lower",
    peak: "lower",
    recoveryDays: "lower",
    teamInequality: "lower",
    credits: "lower",
    cancellations: "neutral",
    attention: "lower",
    hidden: "lower",
    debt: "lower",
    coverage: "higher",
    saturation: "neutral",
    peakAfterSurge: "lower",
  }),
  "enterprise-temporal-resolution": Object.freeze({
    reviewQueueAbsBias: "lower",
    reviewQueueBias: "neutral",
    reviewQueueRelBias: "neutral",
    reviewPeakAttenuation: "lower",
    reviewTransientMissRate: "lower",
    reviewL1Error: "lower",
    reviewVarianceRetention: "higher",
    runnerPeakAttenuation: "lower",
    runnerTransientMissRate: "lower",
    runnerL1Error: "lower",
    envelopeRetention: "higher",
    reviewQueueMean: "neutral",
    reviewQueuePeak: "neutral",
    reviewQueueTrue: "neutral",
  }),
});

/** @type {Readonly<Record<string, ReadonlySet<string>>>} */
const STUDY_LATENT_METRICS = Object.freeze({
  ...Object.fromEntries(TESTING_STUDY_IDS.map(id => [id, TESTING_LATENT_SET])),
  "silent-dependency": new Set(["breadth"]),
});

export const GUARDRAIL_METRICS = new Set([
  "incidents", "openIncidents", "alerts", "violations", "criticalMisses", "escaped", "escapedDefects",
  "defectiveMerges", "defective", "failures", "runFailures", "unresolved", "unrecovered",
  "uncontained", "customerExposure", "exposureMinutes", "customerMinutes", "customerDays",
  "outageMinutes", "outage", "loss", "peakLoss", "damage", "debt", "securityDebt", "actualDebt",
  "falseSuspicion", "falsePositives", "falseAlarms", "irrecoverable", "correlatedErrors", "operationalRisk",
]);

/**
 * Determine whether a non-primary metric acts as a safety/quality guardrail.
 * @param {string} name
 * @param {boolean} [isPrimary]
 */
export function isGuardrailMetric(name, isPrimary = false) {
  return !isPrimary && GUARDRAIL_METRICS.has(name);
}

/**
 * Deterministic fnv1a32 + mulberry32 PRNG hashed from a string seed key.
 * @param {string | number} key
 */
export function seededPrng(key) {
  let h = 0x811c9dc5;
  const text = String(key);
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Linear interpolation quantile on a sorted Float64Array or numeric array.
 * @param {Float64Array | readonly number[]} sortedValues
 * @param {number} p
 */
export function sortedQuantile(sortedValues, p) {
  const n = sortedValues.length;
  if (!n) return null;
  if (n === 1) return sortedValues[0];
  const clamped = Math.max(0, Math.min(1, p));
  const idx = clamped * (n - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sortedValues[lo];
  const low = sortedValues[lo], high = sortedValues[hi], weight = idx - lo;
  return Number.isFinite(high - low) ? low + (high - low) * weight : low * (1 - weight) + high * weight;
}

/**
 * Single canonical deterministic percentile bootstrap 95% CI of the mean,
 * shared identically across Node (`src/studies/semantics.mjs`) and browser (`src/engine/study-semantics.js`).
 * Sorts a copy of `values` before resampling so results are invariant to row order.
 * @param {readonly number[]} values
 * @param {string | number} seedKey
 * @param {number} [draws]
 * @param {number} [alpha]
 * @returns {[number, number] | null}
 */
export function bootstrapMeanCi95(values, seedKey, draws = 1000, alpha = 0.05) {
  const n = values.length;
  if (n < 2) return null;
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(values[i])) return null;
  }
  const sample = Float64Array.from(values).sort();
  if (sample[0] === sample[n - 1]) return [sample[0], sample[0]];
  const rng = seededPrng(seedKey);
  const means = new Float64Array(draws);
  for (let d = 0; d < draws; d++) {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      sum += sample[Math.floor(rng() * n)];
    }
    means[d] = sum / n;
  }
  means.sort();
  const lo = sortedQuantile(means, alpha / 2);
  const hi = sortedQuantile(means, 1 - alpha / 2);
  return lo !== null && hi !== null ? [lo, hi] : null;
}

/**
 * Format a camelCase metric identifier into a sentence-case human label.
 * @param {string} name
 */
export function metricLabel(name) {
  if (!name) return "";
  const spaced = name
    .replace(/HHI/g, " HHI")
    .replace(/Pct$/g, " (%)")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .trim();
  return spaced[0].toUpperCase() + spaced.slice(1).toLowerCase().replace(/\bhhi\b/g, "HHI");
}

/**
 * Infer canonical unit for a metric identifier.
 * @param {any} entry
 * @param {string} name
 */
export function metricUnit(entry, name) {
  const declared = entry?.metricDefinitions?.[name] ?? entry?.metricDefs?.[name] ?? entry?.semantics?.metrics?.[name];
  if (typeof declared?.unit === "string" && declared.unit.trim()) return declared.unit.trim();
  if (PHASE_2C_DEDICATED_QUALITY_METRICS.has(name)) return QUALITY_METRIC_DEFINITIONS[name].unit;
  if (name === "p95") return "minutes";
  if (/(Hours|Hour)$/.test(name) || ["elapsed", "working"].includes(name)) return "hours";
  if (/(Minutes|Minute)$/.test(name)) return "minutes";
  if (/(Seconds|Second)$/.test(name) || name === "invested") return "seconds";
  if (/(Days|Day)$/.test(name) || name === "day") return "days";
  if (/(Weeks|Week)$/.test(name) || name === "week" || name === "breakEven") return "weeks";
  if (name === "month") return "months";
  if (name === "quarter") return "quarters";
  if (name === "credits" || name.endsWith("Credits")) return "credits";
  if (/(Dollars|Cost)$/.test(name) || ["cost", "savings", "premiums", "billed", "paid", "welfare", "profit", "riskProfit"].includes(name)) {
    return "usd";
  }
  if (/Pct$/.test(name) || name === "confidence" || name === "difficultyDelta") return "percentage";
  if (/HHI$/.test(name) || name === "hhi") return "hhi";
  if (/(Rate|Ratio|Share|Utilization|Retention|Attenuation)$/.test(name) || ["accuracy", "precision", "recall", "entityPrecision", "entityRecall",
    "edgePrecision", "edgeRecall", "closedRecall", "coverage", "effectiveCoverage", "independentCoverage",
    "retention", "utilization", "saturation", "jain", "fairness", "reliability", "overlap", "agreement",
    "cofailure", "riskProbability", "prevalence", "survival"].includes(name)) {
    return "fraction";
  }
  if (["brier", "logScore", "absoluteError", "squaredError", "calibrationError"].includes(name)) return "score";
  if (["value", "benefit", "privateBenefit", "ecosystemBenefit", "deliveredValue", "realizedValue", "loss", "peakLoss"].includes(name)) {
    return "value";
  }
  return "count";
}

/**
 * Resolve declarative epistemic status (`"latent" | "observed"`) for a study metric.
 * @param {any} entry
 * @param {string} metric
 * @returns {"latent" | "observed"}
 */
export function metricEpistemicStatus(entry, metric) {
  const declared = entry?.metricDefinitions?.[metric] ?? entry?.metricDefs?.[metric] ?? entry?.semantics?.metrics?.[metric];
  if (declared?.epistemicStatus === "latent" || declared?.epistemicStatus === "observed") {
    return declared.epistemicStatus;
  }
  if (PHASE_2C_DEDICATED_QUALITY_METRICS.has(metric)) return QUALITY_METRIC_DEFINITIONS[metric].epistemicStatus;
  const studyId = entry?.template ?? entry?.id ?? "";
  if (STUDY_LATENT_METRICS[studyId]?.has(metric) || (entry?.id && STUDY_LATENT_METRICS[entry.id]?.has(metric))) {
    return "latent";
  }
  if (/^(actual|hidden|latent|true|unobserved)([A-Z]|$)/.test(metric)) {
    return "latent";
  }
  return "observed";
}

/**
 * Resolve declarative denominator metadata for a metric.
 * @param {any} entry
 * @param {string} metric
 * @param {number | null} [sentinel]
 * @returns {string}
 */
export function metricDenominator(entry, metric, sentinel = null) {
  const declared = entry?.metricDefinitions?.[metric] ?? entry?.metricDefs?.[metric] ?? entry?.semantics?.metrics?.[metric];
  if (typeof declared?.denominator === "string" && declared.denominator.trim()) return declared.denominator.trim();
  if (PHASE_2C_DEDICATED_QUALITY_METRICS.has(metric)) return QUALITY_METRIC_DEFINITIONS[metric].denominator;
  if (metric === "costPerRepo") return "repositories";
  if (metric === "perInstall") return "installations";
  if (metric === "perOutcome") return "outcomes";
  if (metric === "perWorkflow") return "workflows";
  if (metric === "costPerLesson" || metric === "applicationsPerLesson") return "lessons";
  if (metric === "costPerRecovery") return "recoveries";
  if (metric === "costPerAccepted") return "accepted-submissions";
  if (metric === "maintenancePerConsumer") return "consumers";
  if (metric === "lossRatio" || metric === "combinedRatio") return "earned-premium";
  if (metric === "reuseRate" || metric === "transferRate") return "eligible-cases";
  if (metric === "discoveryRate" || metric === "remediationRate" || metric === "verificationRate") return "opportunities";
  if (metric === "successRate") return "attempts";
  if (metric === "duplicateRate" || metric === "duplicateRatio" || metric === "invalidRate") return "submissions";
  if (sentinel !== null && sentinel !== undefined) return "uncensored-trials";
  return "all-trials";
}

/**
 * Normalize a declared metric polarity string into a canonical MetricDirection.
 * @param {unknown} raw
 * @returns {MetricDirection | null}
 */
export function normalizeDirection(raw) {
  if (raw === "higher" || raw === "higher-is-better" || raw === "max" || raw === "increase" || raw === "up") return "higher";
  if (raw === "lower" || raw === "lower-is-better" || raw === "min" || raw === "decrease" || raw === "down") return "lower";
  if (raw === "neutral" || raw === "none") return "neutral";
  return null;
}

/**
 * Resolve declarative metric polarity (`"higher" | "lower" | "neutral"`).
 * @param {{ id?: string, template?: string, metricDefinitions?: Record<string, any>, metricDefs?: Record<string, any>, semantics?: Record<string, any>, directions?: Record<string, any> } | null | undefined} entry
 * @param {string} metric
 * @returns {MetricDirection}
 */
export function metricDirection(entry, metric) {
  const studyId = entry?.template ?? entry?.id ?? "";
  const declared = entry?.metricDefinitions?.[metric]?.direction ??
    entry?.metricDefs?.[metric]?.direction ??
    entry?.semantics?.metrics?.[metric]?.direction ??
    entry?.directions?.[metric];
  const normalized = normalizeDirection(declared);
  if (normalized) return normalized;
  const override = STUDY_DIRECTION_OVERRIDES[studyId]?.[metric] ?? (entry?.id ? STUDY_DIRECTION_OVERRIDES[entry.id]?.[metric] : undefined);
  if (override) return override;
  if (HIGHER_METRICS.has(metric)) return "higher";
  if (LOWER_METRICS.has(metric)) return "lower";
  if (/(Cost|Loss|Error|Wait|Backlog|Exposure|Debt|Failures|Misses|Violations|Shortfall)$/.test(metric)) return "lower";
  if (/(Benefit|Savings|Accuracy|Recall|Precision|Merges|Completed|Delivered)$/.test(metric)) return "higher";
  return "neutral";
}

/**
 * Infer canonical source mechanism owning a metric.
 * @param {any} entry
 * @param {string} metric
 */
export function metricSourceMechanism(entry, metric) {
  const declared = entry?.metricDefinitions?.[metric] ?? entry?.metricDefs?.[metric] ?? entry?.semantics?.metrics?.[metric];
  if (typeof declared?.sourceMechanism === "string" && declared.sourceMechanism.trim()) {
    return declared.sourceMechanism.trim();
  }
  if (Object.hasOwn(confirmations, metric)) return confirmationDescriptor(entry, metric).sourceMechanism;
  const studyId = entry?.template ?? entry?.id ?? "";
  if (TESTING_STUDY_IDS.includes(studyId)) return "testing-model";
  if (studyId.startsWith("actions-")) return "action-resources";
  if (studyId.startsWith("enterprise-")) return "enterprise-twin";
  if (studyId === "campaign-portfolio") return "campaign-portfolio";
  if (/^(scheduled(?:Author|Reviewer|Other)?|implementation|delegation|supervision|reviewOccupation|productiveReview|repair|production|contextReconstruction|otherOccupied|blocked|idle|reusableCapacity|accountingResidual)Hours$/.test(metric)) {
    return "playbooks/human-accounting";
  }
  if (/^(reviewRequests|pendingReviewRequests|reviewEvents|obligation|unattributedObligations|review(?:Obligation)?WaitingHours|reviewInspectionHours)/.test(metric)) {
    return "playbooks/review-ledger";
  }
  if (/^(supervisionLoad|peakLoad|overloadFraction|unattendedSessionHours|exposedSupervisors|verificationBacklog)$/.test(metric)) {
    return "playbooks/supervision";
  }
  if (PHASE_2C_DEDICATED_QUALITY_METRICS.has(metric)) {
    return QUALITY_METRIC_DEFINITIONS[metric].sourceMechanism;
  }
  return studyId || "simulation";
}

function confirmationDescriptor(entry, metric) {
  const version = entry?.qualityMeasurementVersion ?? entry?.measurementVersion;
  return version === 1 && metric === "independentConfirmations"
    ? QUALITY_METRIC_DEFINITIONS_V1.independentConfirmations
    : confirmations[metric];
}

/**
 * Follow only explicitly declared metric dependencies; a missing dependency
 * declaration is not evidence that a metric is unaffected.
 * @param {any} entry
 * @param {string} metric
 */
export function metricLimitations(entry, metric) {
  const definitions = entry?.metricDefinitions ?? entry?.metricDefs ?? entry?.semantics?.metrics ?? {};
  const known = new Set(entry?.metrics ?? Object.keys(definitions));
  if (entry?.metricDependencyGraphStatus === "complete" && [...known].some(name =>
    !Array.isArray(definitions[name]?.dependsOn))) {
    throw new TypeError("A complete metric dependency graph must declare dependsOn for every metric.");
  }
  const ancestors = new Set();
  const visiting = new Set();
  function visit(name) {
    if (visiting.has(name)) throw new Error(`Cyclic metric dependency: ${name}`);
    if (ancestors.has(name)) return;
    visiting.add(name);
    const dependencies = definitions[name]?.dependsOn ?? [];
    if (!Array.isArray(dependencies) || dependencies.some(dep => typeof dep !== "string" || !known.has(dep)))
      throw new Error(`Invalid metric dependencies for ${name}`);
    for (const dependency of dependencies) visit(dependency);
    visiting.delete(name);
    ancestors.add(name);
  }
  visit(metric);
  const limitations = Array.isArray(entry?.limitations) ? entry.limitations : [];
  return limitations.flatMap(limitation => {
    if (!Array.isArray(limitation?.measurements)) return [];
    if (limitation.measurements.includes(metric)) return [limitation];
    const propagatedFrom = limitation.measurements.filter(name => ancestors.has(name));
    return propagatedFrom.length ? [{ ...limitation, propagatedFrom }] : [];
  });
}

/**
 * Resolve full declarative metadata for a study metric.
 * @param {any} entry
 * @param {string} metric
 */
export function metricDefinition(entry, metric) {
  const studyId = entry?.template ?? entry?.id ?? "";
  const declared = entry?.metricDefinitions?.[metric] ?? entry?.metricDefs?.[metric] ?? entry?.semantics?.metrics?.[metric] ??
    (Object.hasOwn(confirmations, metric) ? confirmationDescriptor(entry, metric) : null);
  const rule = STUDY_MISSING_RULES[entry?.id ?? ""] ?? STUDY_MISSING_RULES[studyId];
  let sentinel = declared?.missingSentinel ??
    (Array.isArray(declared?.missingValues) ? declared.missingValues[0] : undefined);
  if (sentinel === undefined && typeof entry?.missingSentinel === "number") {
    const keep = Array.isArray(entry.allowNegativeMetrics) && entry.allowNegativeMetrics.includes(metric);
    if (!keep) sentinel = entry.missingSentinel;
  }
  if (sentinel === undefined && PHASE_2C_DEDICATED_QUALITY_METRICS.has(metric)) {
    sentinel = QUALITY_METRIC_DEFINITIONS[metric].missingSentinel;
  }
  if (sentinel === undefined) {
    sentinel = rule?.metrics && Object.hasOwn(rule.metrics, metric)
      ? rule.metrics[metric]
      : rule?.all !== undefined && !(rule.except && rule.except.includes(metric))
        ? rule.all
        : null;
  }
  const resolvedSentinel = sentinel ?? null;
  const declaredLimitations = metricLimitations(entry, metric);
  return {
    id: metric,
    name: metric,
    label: typeof declared?.label === "string" && declared.label.trim() ? declared.label.trim() : metricLabel(metric),
    direction: metricDirection(entry, metric),
    unit: metricUnit(entry, metric),
    missingSentinel: resolvedSentinel,
    censored: resolvedSentinel !== null,
    missingData: typeof declared?.missingData === "string" && declared.missingData.trim()
      ? declared.missingData.trim()
      : resolvedSentinel !== null ? `sentinel:${resolvedSentinel}` : "complete-finite-required",
    epistemicStatus: metricEpistemicStatus(entry, metric),
    observationInterval: typeof declared?.observationInterval === "string" && declared.observationInterval.trim()
      ? declared.observationInterval.trim()
      : entry?.exploreMode === "trajectory" ? "step-trajectory" : "study-horizon",
    aggregation: typeof declared?.aggregation === "string" && declared.aggregation.trim()
      ? declared.aggregation.trim()
      : "terminal-trial-mean",
    population: typeof declared?.population === "string" && declared.population.trim()
      ? declared.population.trim()
      : "synthetic-town-seed",
    ...(Array.isArray(declared?.dependsOn)
      ? { dependsOn: [...declared.dependsOn] } : {}),
    ...(typeof declared?.description === "string" && declared.description.trim()
      ? { description: declared.description.trim() } : {}),
    denominator: metricDenominator(entry, metric, resolvedSentinel),
    version: Number.isInteger(declared?.version) ? declared.version : (entry?.measurementVersion ?? 1),
    sourceMechanism: metricSourceMechanism(entry, metric),
    ...(typeof declared?.fidelity === "string" && declared.fidelity.trim()
      ? { fidelity: declared.fidelity.trim() } : {}),
    ...(typeof declared?.uncertainty === "string" && declared.uncertainty.trim()
      ? { uncertainty: declared.uncertainty.trim() } : {}),
    ...(typeof declared?.comparisonCompatibility === "string" && declared.comparisonCompatibility.trim()
      ? { comparisonCompatibility: declared.comparisonCompatibility.trim() } : {}),
    ...(declaredLimitations.length ? { limitations: declaredLimitations } : {}),
  };
}

/**
 * Convert raw trial observation into `number | null`, honoring declarative missing/censoring rules.
 * Missing values are returned as `null` (never coerced to zero).
 * @param {any} entry
 * @param {number} value
 * @param {string} [metric]
 * @returns {number | null}
 */
export function studyMetricValue(entry, value, metric = "") {
  if (value == null || Number.isNaN(value)) return null;
  const declared = entry?.metricDefinitions?.[metric] ?? entry?.metricDefs?.[metric] ?? entry?.semantics?.metrics?.[metric];
  if (isPlainObject(declared)) {
    if (Array.isArray(declared.missingValues) && declared.missingValues.includes(value)) return null;
    if (typeof declared.missingSentinel === "number" && value === declared.missingSentinel) return null;
    if (declared.missingValues !== undefined || declared.missingSentinel !== undefined) return value;
  }
  if (typeof entry?.missingSentinel === "number") {
    const keep = Array.isArray(entry.allowNegativeMetrics) && entry.allowNegativeMetrics.includes(metric);
    if (!keep && value === entry.missingSentinel) return null;
  }
  const studyId = entry?.id ?? entry?.template ?? "";
  const rule = STUDY_MISSING_RULES[studyId] ?? (entry?.template ? STUDY_MISSING_RULES[entry.template] : undefined);
  if (!rule) {
    if (PHASE_2C_DEDICATED_QUALITY_METRICS.has(metric) && QUALITY_METRIC_DEFINITIONS[metric].missingSentinel !== null && value === QUALITY_METRIC_DEFINITIONS[metric].missingSentinel) {
      return null;
    }
    return value;
  }
  if (rule.metrics && Object.hasOwn(rule.metrics, metric) && value === rule.metrics[metric]) return null;
  if (rule.all !== undefined && value === rule.all && !(rule.except && rule.except.includes(metric))) return null;
  if (PHASE_2C_DEDICATED_QUALITY_METRICS.has(metric) && QUALITY_METRIC_DEFINITIONS[metric].missingSentinel !== null && value === QUALITY_METRIC_DEFINITIONS[metric].missingSentinel) {
    return null;
  }
  return value;
}
