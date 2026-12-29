// Pure zero-dependency declarative metric metadata, polarity, and missing/censoring rules
// shared across unbuilt Node CLI, browser Studies, MCP, and Clover.

/** @typedef {"higher" | "lower" | "neutral"} MetricDirection */

const isPlainObject = v => v !== null && typeof v === "object" && !Array.isArray(v);

const SHARED_DIVIDEND_MISSING = Object.freeze([
  "detection", "recovery", "saturation", "onboarding", "first", "sustained", "costPerRepo", "perOutcome", "perInstall",
  "adoptionHours", "upgradeLatency", "repairEffort",
]);

/**
 * Declarative missing-value and censoring rules by study template ID.
 * Missing sentinels represent unobserved or right-censored events, never zero.
 * @type {Readonly<Record<string, { all?: number, except?: readonly string[], metrics?: Readonly<Record<string, number>> }>>}
 */
export const STUDY_MISSING_RULES = Object.freeze({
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

const HIGHER_METRICS = new Set([
  "accepted", "accuracy", "acquired", "activated", "active", "adopted", "adoptions", "applications",
  "attribution", "attributionAccuracy", "autonomous", "autonomousDays", "benefit", "bounded", "caught",
  "certified", "clean", "cleanMerged", "cleanMerges", "cleanRetained", "cleanTrust", "closedRecall",
  "competence", "completeness", "completed", "contained", "coverage", "dau", "delivered", "deliveredValue",
  "deployments", "detected", "diagnosed", "discovered", "discoveryRate", "diversity", "documentation",
  "ecosystemBenefit", "edgePrecision", "edgeRecall", "effective", "effectiveCoverage", "efficiency",
  "eliminated", "entityPrecision", "entityRecall", "ess", "fairness", "featureHours", "fit", "flowPct",
  "green", "gross", "growthRatio", "handsOff", "identified", "independent", "independentCoverage",
  "informationGain", "informationPerCredit", "interpretationAccuracy", "intervalCovered", "jain",
  "learning", "leverage", "managedMerges", "mau", "merged", "merges", "net", "objectives", "ordinaryDeployments",
  "output", "outsideMerges", "postDeparture", "precision", "prevented", "privateBenefit", "privateReturn",
  "product", "progression", "qualified", "rareCapture", "reactivated", "realizedValue", "recall",
  "recognized", "recovered", "recoveries", "redundancy", "releases", "reliability", "remediated",
  "remediationRate", "removed", "reputation", "restored", "retained", "retention", "reuseRate",
  "reviewed", "satisfaction", "savings", "socialReturn", "stability", "stars", "success", "successRate",
  "sufficient", "suitability", "survival", "sustainability", "sustainable", "transfer", "truckFactor",
  "trust", "understood", "useful", "validatedApplications", "value", "verified", "verifiedRepairs",
  "wau", "welfare", "won", "worst",
]);

const LOWER_METRICS = new Set([
  "abandoned", "absoluteError", "actualDebt", "actualError", "affected", "amplification", "annualLoss",
  "backlog", "backlogGrowth", "bankruptcies", "billed", "blastError", "blocked", "bookHHI", "brier",
  "budgetExhausted", "calibrationError", "cancellations", "censored", "churned", "cleanBacklog",
  "cleanHeld", "cleanMinutes", "cofailure", "cohortExposure", "cohortPending", "collisions",
  "combinedRatio", "compromised", "concentration", "conditionDays", "conflicts", "containmentMinutes",
  "cost", "costPerAccepted", "costPerLesson", "costPerRecovery", "costPerRepo", "credits",
  "criticalMisses", "customerDays", "customerExposure", "customerMinutes", "damage", "debt",
  "debtDays", "decisionLoss", "decisionMinutes", "decisionRegret", "defaults", "defective",
  "defectiveMerges", "deferred", "deferredFixes", "delayed", "dependence", "deploymentDays",
  "detectionHours", "detectionMinutes", "developmentQueue", "diagnosisHours", "displaced",
  "displacedDeployments", "distrust", "dormant", "duplicateHours", "duplicateRate", "duplicateRatio",
  "duplicates", "elapsed", "error", "escaped", "evidenceHHI", "excess", "excluded", "exhausted",
  "expertQueue", "expertSaturation", "exposed", "exposure", "exposureMinutes", "externality",
  "failed", "failures", "falseAlarms", "falseAssurance", "falseAttribution", "falseHolds",
  "falsePositive", "falsePositives", "falseReassurance", "falseSuspicion", "falseWarnings",
  "fatigue", "firstCost", "firstReportMinutes", "fixedExposure", "followExposure", "followPending",
  "fragmentation", "frozenHours", "gap", "gpuWait", "harmful", "hazard", "hhi", "hidden",
  "impactBeforeDetection", "incomplete", "incompleteIntake", "incorrect", "incorrectCost",
  "infrastructure", "infrastructureDollars", "insurerHHI", "integrationQueue", "interest",
  "interference", "interruptions", "introduced", "invalidRate", "irrecoverable", "knowledgeDowntime",
  "lag", "lagMinutes", "leadMinutes", "learningCost", "learningQueue", "loss", "lossHHI",
  "lossRatio", "lost", "maintenance", "maintenanceCost", "maintenancePerConsumer", "measurementSpent",
  "migrationCost", "missed", "missedFixes", "mistakes", "monday", "mondayDrift", "nightPages",
  "open", "operating", "oscillation", "outage", "outageMinutes", "outstanding", "overshoot",
  "overtime", "p95", "paid", "passiveMinutes", "patchesPending", "patchMinutes", "peak",
  "peakBacklog", "peakLoss", "peakOpen", "peakRecovery", "pending", "perInstall", "perOutcome",
  "perWorkflow", "principal", "propagationCost", "queryDollars", "queue", "queued", "queueMinutes",
  "rebuildCost", "recoveryDays", "recoveryDebt", "recoveryHours", "recoveryMinutes", "recurrences",
  "regression", "remediation", "remaining", "repairBacklog", "repairDays", "repairEffort",
  "repairLoad", "repairSpent", "repairWait", "repeated", "repeatExposure", "repeatReports",
  "replacementCost", "reserveCost", "residual", "residualExposure", "retestBacklog", "reversals",
  "reviewHours", "reviewMinutes", "reviewQueue", "reviewSeconds", "reviewWait", "rework",
  "rollbacks", "runFailures", "runnerHours", "runnerWait", "saturated", "securityDebt",
  "securitySpend", "severe", "sharedAncestry", "shortfall", "silentChurn", "spend", "spent",
  "squaredError", "startup", "stock", "subsequentCost", "supplierHHI", "tailDependence",
  "telemetryDollars", "timeToDiversity", "timeToUpgrade", "tokenCost", "totalCost", "totalDollars",
  "triageLoad", "unanswered", "unattended", "uncompensated", "uncontained", "undiscovered",
  "undiscoveredDays", "unfinished", "uninsured", "unmet", "unnecessary", "unnecessaryEscalations",
  "unnecessaryQuarantines", "unnecessaryRebuilds", "unrecovered", "unreleased", "unresolved",
  "unseen", "unsubmitted", "unsupported", "unverified", "upgradeLatency", "upstreamUnseen",
  "usersAtRisk", "validationBacklog", "validationDays", "violations", "volatility", "wait",
  "waiting", "wasted",
]);

/** @type {Readonly<Record<string, Readonly<Record<string, MetricDirection>>>>} */
const STUDY_DIRECTION_OVERRIDES = Object.freeze({
  "security-economy": Object.freeze({ retained: "lower" }),
  "invisible-enterprise": Object.freeze({ logScore: "higher" }),
});

/**
 * Format a camelCase metric identifier into a sentence-case human label.
 * @param {string} name
 */
export function metricLabel(name) {
  if (!name) return "";
  return name[0].toUpperCase() + name.slice(1).replace(/[A-Z]/g, c => ` ${c.toLowerCase()}`);
}

/**
 * Normalize a declared metric polarity string into a canonical MetricDirection.
 * @param {unknown} raw
 * @returns {MetricDirection | null}
 */
export function normalizeDirection(raw) {
  if (raw === "higher" || raw === "max" || raw === "increase" || raw === "up") return "higher";
  if (raw === "lower" || raw === "min" || raw === "decrease" || raw === "down") return "lower";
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
  return "neutral";
}

/**
 * Resolve full declarative metadata for a study metric.
 * @param {any} entry
 * @param {string} metric
 */
export function metricDefinition(entry, metric) {
  const studyId = entry?.template ?? entry?.id ?? "";
  const declared = entry?.metricDefinitions?.[metric] ?? entry?.metricDefs?.[metric] ?? entry?.semantics?.metrics?.[metric] ?? null;
  const rule = STUDY_MISSING_RULES[entry?.id ?? ""] ?? STUDY_MISSING_RULES[studyId];
  const sentinel = declared?.missingSentinel ??
    (Array.isArray(declared?.missingValues) ? declared.missingValues[0] : undefined) ??
    (rule?.metrics && Object.hasOwn(rule.metrics, metric) ? rule.metrics[metric]
      : rule?.all !== undefined && !(rule.except && rule.except.includes(metric)) ? rule.all : null);
  return {
    name: metric,
    label: typeof declared?.label === "string" && declared.label.trim() ? declared.label.trim() : metricLabel(metric),
    direction: metricDirection(entry, metric),
    unit: typeof declared?.unit === "string" ? declared.unit : "",
    missingSentinel: sentinel ?? null,
    censored: sentinel !== null && sentinel !== undefined,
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
  if (!rule) return value;
  if (rule.metrics && Object.hasOwn(rule.metrics, metric) && value === rule.metrics[metric]) return null;
  if (rule.all !== undefined && value === rule.all && !(rule.except && rule.except.includes(metric))) return null;
  return value;
}
