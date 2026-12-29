// Browser-portable declarative metric semantics, paired/arm bootstrap CIs, and scientific decision evaluation.
import { bootstrap, mean, percentile } from "./experiment-statistics.js";
import { isObject } from "./util.js";

/** @typedef {"supported" | "rejected" | "inconclusive" | "insufficient-evidence" | "abstain"} StudyDecisionStatus */
/** @typedef {"higher" | "lower" | "neutral"} MetricDirection */

export const STUDY_DECISIONS = Object.freeze([
  "supported",
  "rejected",
  "inconclusive",
  "insufficient-evidence",
  "abstain",
]);

/** @type {Readonly<Record<StudyDecisionStatus, { status: StudyDecisionStatus, label: string, tone: string, icon: string }>>} */
export const DECISION_META = Object.freeze({
  supported: Object.freeze({ status: "supported", label: "Supported", tone: "ok", icon: "check-circle" }),
  rejected: Object.freeze({ status: "rejected", label: "Rejected", tone: "fail", icon: "x-circle" }),
  inconclusive: Object.freeze({ status: "inconclusive", label: "Inconclusive", tone: "warn", icon: "clock" }),
  "insufficient-evidence": Object.freeze({
    status: "insufficient-evidence",
    label: "Insufficient evidence",
    tone: "info",
    icon: "hourglass",
  }),
  abstain: Object.freeze({ status: "abstain", label: "Abstain", tone: "idle", icon: "circle-slash" }),
});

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
  if (isObject(declared)) {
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

/**
 * Summarize finite observed values with deterministic bootstrap 95% CI.
 * @param {readonly number[]} values
 * @param {string | number} [seedKey]
 * @param {number} [draws]
 */
export function summarizeObservations(values, seedKey = "study-ci", draws = 1000) {
  const count = values.length;
  if (!count) {
    return { count: 0, mean: null, median: null, sd: null, min: null, max: null, ci95: null };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const min = sorted[0], max = sorted[sorted.length - 1];
  const avg = /** @type {number} */ (mean(sorted));
  const median = percentile(sorted, 0.5);
  const variance = count > 1 ? sorted.reduce((acc, x) => acc + (x - avg) ** 2, 0) / (count - 1) : 0;
  const sd = count > 1 ? Math.sqrt(variance) : 0;
  /** @type {[number, number] | null} */
  let ci95 = null;
  if (count >= 2) {
    ci95 = min === max ? [avg, avg] : /** @type {[number, number] | null} */ (bootstrap(sorted, seedKey, draws, 0.05));
  }
  return { count, mean: avg, median, sd, min, max, ci95 };
}

/**
 * Summarize per-arm observations across study metrics, preserving missing/censored counts.
 * @param {{ entry: any, design: { arms: Record<string, any>, seeds: number[], steps: number }, spec?: { id?: string } }} study
 * @param {readonly any[]} rows
 * @param {{ allowPartial?: boolean, draws?: number, metrics?: readonly string[] }} [options]
 */
export function summarizeStudyRun(study, rows, { allowPartial = false, draws = 1000, metrics: selected } = {}) {
  const { entry, design } = study;
  const metrics = selected?.length ? [...selected] : [...entry.metrics];
  const arms = Object.keys(design.arms);
  return arms.map(arm => {
    const samples = rows.filter(row => row.arm === arm);
    if (!allowPartial) {
      if (samples.length !== design.seeds.length || samples.some((row, i) =>
        row.seed !== design.seeds[i] || row.position?.step !== design.steps)) {
        throw new Error(`Incomplete trials for ${arm}`);
      }
    }
    if (entry.measurementVersion && samples.some(row => row.state?.measurementVersion !== entry.measurementVersion)) {
      throw new Error(`Wrong measurement version for ${arm}`);
    }
    const byMetric = Object.fromEntries(metrics.map(metric => {
      const rawValues = samples.map(row => row.state?.[metric]);
      if (!allowPartial && !rawValues.every(Number.isFinite)) {
        throw new Error(`Missing numeric observation: ${metric}`);
      }
      const finite = rawValues.filter(Number.isFinite);
      const observed = /** @type {number[]} */ (finite.map(v => studyMetricValue(entry, v, metric)).filter(v => v !== null));
      const nTotal = allowPartial ? finite.length : samples.length;
      const nObserved = observed.length;
      const nMissing = Math.max(0, nTotal - nObserved);
      const stats = summarizeObservations(observed, `${study.spec?.id ?? entry.id}:${arm}:${metric}`, draws);
      return [metric, {
        ...metricDefinition(entry, metric),
        nTotal,
        nObserved,
        nMissing,
        missingRate: nTotal > 0 ? nMissing / nTotal : 0,
        observations: observed,
        ...stats,
      }];
    }));
    return {
      arm,
      completedSeeds: samples.length,
      expectedSeeds: design.seeds.length,
      metrics: byMetric,
      observations: metrics.map(m => byMetric[m].observations),
      means: metrics.map(m => byMetric[m].nObserved ? /** @type {number} */ (byMetric[m].mean) : -1),
    };
  });
}

/**
 * Evaluate a scientific decision (`supported | rejected | inconclusive | insufficient-evidence | abstain`)
 * for a paired or two-sample arm comparison on one metric.
 *
 * @param {{
 *   metric: string,
 *   label?: string,
 *   direction: MetricDirection,
 *   nSeeds: number,
 *   nPaired: number,
 *   missingRef: number,
 *   missingArm: number,
 *   meanRef: number | null,
 *   meanArm: number | null,
 *   meanDelta: number | null,
 *   pairedCi95: [number, number] | null,
 *   extrapolated?: boolean,
 *   invalidReason?: string | null,
 * }} comparison
 * @param {{
 *   minSeeds?: number,
 *   maxMissingRate?: number,
 *   maxDifferentialMissing?: number,
 *   minEffect?: number,
 * }} [options]
 */
export function evaluateStudyDecision(comparison, {
  minSeeds = 3,
  maxMissingRate = 0.5,
  maxDifferentialMissing = 0.35,
  minEffect = 0,
} = {}) {
  const {
    metric, label = metricLabel(metric), direction, nSeeds, nPaired,
    missingRef, missingArm, meanDelta, pairedCi95, extrapolated = false, invalidReason = null,
  } = comparison;
  /** @type {string[]} */
  const caveats = [];
  const totalMissingRate = nSeeds > 0 ? Math.max(missingRef, missingArm) / nSeeds : 1;
  const differentialMissingness = nSeeds > 0 ? Math.abs(missingRef - missingArm) / nSeeds : 0;
  if (missingRef > 0 || missingArm > 0) {
    caveats.push(`${missingRef + missingArm} censored/missing observation(s) excluded rather than treated as zero.`);
  }

  const finish = (/** @type {StudyDecisionStatus} */ status, /** @type {string} */ rationale) => ({
    ...DECISION_META[status],
    metric,
    metricLabel: label,
    direction,
    nSeeds,
    nPaired,
    missingRate: totalMissingRate,
    differentialMissingness,
    meanDelta,
    pairedCi95,
    rationale,
    caveats,
  });

  if (invalidReason) return finish("abstain", invalidReason);
  if (extrapolated) {
    return finish("abstain", "Cannot extrapolate beyond the tested horizon, seed panel, or parameter range without running that design.");
  }
  if (direction === "neutral") {
    return finish("abstain", `${label} is a descriptive quantity without a declared improvement direction; specify a target metric or hypothesis direction.`);
  }
  if (nSeeds > 0 && nPaired === 0) {
    return finish("abstain", `All ${label.toLowerCase()} observations were censored or unavailable in at least one arm.`);
  }
  if (nSeeds >= minSeeds && totalMissingRate > maxMissingRate) {
    return finish("abstain", `${Math.round(totalMissingRate * 100)}% of ${label.toLowerCase()} observations are censored/missing, exceeding the ${Math.round(maxMissingRate * 100)}% reliability ceiling.`);
  }
  if (nSeeds >= minSeeds && differentialMissingness > maxDifferentialMissing) {
    return finish("abstain", `Differential censoring between arms (${Math.round(differentialMissingness * 100)}%) prevents an unbiased paired comparison on ${label.toLowerCase()}.`);
  }
  if (nPaired < minSeeds || !pairedCi95 || meanDelta === null) {
    return finish(
      "insufficient-evidence",
      `Only ${nPaired} matched seed${nPaired === 1 ? "" : "s"} observed for ${label.toLowerCase()} (need at least ${minSeeds} matched seeds for 95% paired bootstrap inference).`,
    );
  }

  const [lo, hi] = pairedCi95;
  const threshold = Math.max(0, minEffect);
  if (direction === "higher") {
    if (lo > threshold) {
      return finish("supported", `${label} increased by ${formatSigned(meanDelta)} (95% paired CI [${formatNum(lo)}, ${formatNum(hi)}]) across ${nPaired} matched seeds.`);
    }
    if (hi < (threshold > 0 ? threshold : 0)) {
      return finish("rejected", `${label} changed by ${formatSigned(meanDelta)} (95% paired CI [${formatNum(lo)}, ${formatNum(hi)}]), moving against higher-is-better.`);
    }
    return finish("inconclusive", `${label} mean difference is ${formatSigned(meanDelta)}, whose 95% paired CI [${formatNum(lo)}, ${formatNum(hi)}] crosses ${threshold}.`);
  }

  // direction === "lower"
  if (hi < -threshold) {
    return finish("supported", `${label} decreased by ${formatNum(Math.abs(meanDelta))} (${formatSigned(meanDelta)}, 95% paired CI [${formatNum(lo)}, ${formatNum(hi)}]) across ${nPaired} matched seeds.`);
  }
  if (lo > -(threshold > 0 ? threshold : 0)) {
    return finish("rejected", `${label} changed by ${formatSigned(meanDelta)} (95% paired CI [${formatNum(lo)}, ${formatNum(hi)}]), moving against lower-is-better.`);
  }
  return finish("inconclusive", `${label} mean difference is ${formatSigned(meanDelta)}, whose 95% paired CI [${formatNum(lo)}, ${formatNum(hi)}] crosses ${-threshold}.`);
}

/**
 * Compare candidate arm(s) against a reference arm using matched seed pairing and bootstrap CIs.
 * @param {{ entry: any, design: { arms: Record<string, any>, seeds: number[], steps: number }, spec?: { id?: string } }} study
 * @param {readonly any[]} rows
 * @param {{
 *   referenceArm?: string,
 *   candidateArm?: string,
 *   metrics?: readonly string[],
 *   direction?: MetricDirection,
 *   minSeeds?: number,
 *   maxMissingRate?: number,
 *   maxDifferentialMissing?: number,
 *   minEffect?: number,
 *   draws?: number,
 *   allowPartial?: boolean,
 *   extrapolated?: boolean,
 * }} [options]
 */
export function compareStudyArms(study, rows, options = {}) {
  const { entry, design } = study;
  const allArms = Object.keys(design.arms);
  if (!allArms.length) throw new Error("Study has no arms to compare.");
  const referenceArm = options.referenceArm ?? allArms[0];
  if (!Object.hasOwn(design.arms, referenceArm)) {
    throw new Error(`Unknown reference arm "${referenceArm}". Available arms: ${allArms.join(", ")}.`);
  }
  const metrics = (options.metrics?.length ? [...options.metrics] : [...entry.metrics]).filter(m => entry.metrics.includes(m));
  if (!metrics.length) throw new Error(`No matching metrics in ${entry.id}. Available: ${entry.metrics.join(", ")}.`);

  const armSummaries = summarizeStudyRun(study, rows, {
    allowPartial: options.allowPartial ?? true,
    draws: options.draws ?? 1000,
    metrics,
  });
  const byArm = new Map(armSummaries.map(s => [s.arm, s]));
  const refRows = new Map(rows.filter(r => r.arm === referenceArm).map(r => [r.seed, r]));

  const candidates = options.candidateArm
    ? [options.candidateArm]
    : allArms.filter(a => a !== referenceArm);
  for (const arm of candidates) {
    if (!Object.hasOwn(design.arms, arm)) {
      throw new Error(`Unknown candidate arm "${arm}". Available arms: ${allArms.join(", ")}.`);
    }
  }

  const comparisons = candidates.map(arm => {
    const candRows = new Map(rows.filter(r => r.arm === arm).map(r => [r.seed, r]));
    const sharedSeeds = design.seeds.filter(seed => refRows.has(seed) && candRows.has(seed));
    const metricResults = metrics.map((metric, idx) => {
      const def = metricDefinition(entry, metric);
      const effectiveDirection = idx === 0 && options.direction ? options.direction : def.direction;
      let missingRef = 0, missingArm = 0;
      /** @type {number[]} */
      const deltas = [];
      /** @type {number[]} */
      const pairedRef = [];
      /** @type {number[]} */
      const pairedArm = [];
      for (const seed of sharedSeeds) {
        const rv = studyMetricValue(entry, refRows.get(seed).state?.[metric], metric);
        const av = studyMetricValue(entry, candRows.get(seed).state?.[metric], metric);
        if (rv === null) missingRef++;
        if (av === null) missingArm++;
        if (rv !== null && av !== null) {
          pairedRef.push(rv);
          pairedArm.push(av);
          deltas.push(av - rv);
        }
      }
      const deltaStats = summarizeObservations(
        deltas,
        `paired:${study.spec?.id ?? entry.id}:${referenceArm}:${arm}:${metric}`,
        options.draws ?? 1000,
      );
      const refSummary = byArm.get(referenceArm)?.metrics[metric];
      const armSummary = byArm.get(arm)?.metrics[metric];
      const decision = evaluateStudyDecision({
        metric,
        label: def.label,
        direction: effectiveDirection,
        nSeeds: design.seeds.length,
        nPaired: deltas.length,
        missingRef,
        missingArm,
        meanRef: refSummary?.mean ?? null,
        meanArm: armSummary?.mean ?? null,
        meanDelta: deltaStats.mean,
        pairedCi95: deltaStats.ci95,
        extrapolated: options.extrapolated ?? false,
      }, {
        minSeeds: options.minSeeds ?? 3,
        maxMissingRate: options.maxMissingRate ?? 0.5,
        maxDifferentialMissing: options.maxDifferentialMissing ?? 0.35,
        minEffect: options.minEffect ?? 0,
      });
      const refMean = refSummary?.mean ?? null;
      const relativeDelta = refMean !== null && refMean !== 0 && deltaStats.mean !== null
        ? deltaStats.mean / Math.abs(refMean)
        : null;
      return {
        metric,
        label: def.label,
        direction: effectiveDirection,
        nSeeds: design.seeds.length,
        nPaired: deltas.length,
        missingRef,
        missingArm,
        referenceMean: refMean,
        referenceCi95: refSummary?.ci95 ?? null,
        candidateMean: armSummary?.mean ?? null,
        candidateCi95: armSummary?.ci95 ?? null,
        meanDelta: deltaStats.mean,
        relativeDelta,
        pairedCi95: deltaStats.ci95,
        decision,
      };
    });

    // Primary metric is the first directional metric if available, otherwise metrics[0].
    const primary = metricResults.find(m => m.direction !== "neutral") ?? metricResults[0];
    const regressions = metricResults.filter(m => m !== primary && m.decision.status === "rejected");
    let overallDecision = primary.decision;
    if (overallDecision.status === "supported" && regressions.length) {
      const regressedNames = regressions.map(r => r.label.toLowerCase()).join(", ");
      overallDecision = {
        ...DECISION_META.inconclusive,
        metric: primary.metric,
        metricLabel: primary.label,
        direction: primary.direction,
        nSeeds: primary.nSeeds,
        nPaired: primary.nPaired,
        missingRate: primary.decision.missingRate,
        differentialMissingness: primary.decision.differentialMissingness,
        meanDelta: primary.meanDelta,
        pairedCi95: primary.pairedCi95,
        rationale: `${primary.decision.rationale} However, ${regressedNames} worsened significantly on the same seeds, creating a policy trade-off.`,
        caveats: [...primary.decision.caveats, `Trade-off detected on: ${regressedNames}.`],
      };
    }

    return {
      referenceArm,
      candidateArm: arm,
      sharedSeeds: sharedSeeds.length,
      expectedSeeds: design.seeds.length,
      primaryMetric: primary.metric,
      decision: overallDecision,
      metrics: metricResults,
    };
  });

  const headline = comparisons[0]?.decision ?? {
    ...DECISION_META["insufficient-evidence"],
    metric: metrics[0],
    metricLabel: metricLabel(metrics[0]),
    direction: metricDirection(entry, metrics[0]),
    nSeeds: design.seeds.length,
    nPaired: 0,
    missingRate: 0,
    differentialMissingness: 0,
    meanDelta: null,
    pairedCi95: null,
    rationale: allArms.length < 2
      ? "Single-arm study run; add a second arm to evaluate a comparative claim."
      : "No completed comparison pairs available yet.",
    caveats: [],
  };

  return {
    studyId: study.spec?.id ?? entry.id,
    template: entry.id,
    title: entry.title,
    question: entry.question,
    steps: design.steps,
    seeds: design.seeds,
    referenceArm,
    selectedMetrics: metrics,
    arms: armSummaries,
    comparisons,
    decision: headline,
    scopeNote: "Synthetic RepoTown simulation under ODD assumptions; applies only to tested seeds, arms, and step horizon.",
  };
}

/**
 * Produce a concise, scientifically faithful explanation of a study's results and decision status.
 * @param {{ entry: any, design: { arms: Record<string, any>, seeds: number[], steps: number }, spec?: { id?: string } }} study
 * @param {readonly any[]} rows
 * @param {Parameters<typeof compareStudyArms>[2]} [options]
 */
export function explainStudyResult(study, rows, options = {}) {
  const report = compareStudyArms(study, rows, options);
  const { decision } = report;
  const lines = [
    `${report.title} (${report.studyId}) · ${decision.label}: ${decision.rationale}`,
    `Tested scope: ${Object.keys(study.design.arms).length} arm(s) × ${study.design.seeds.length} matched seed(s), ${study.design.steps} step(s) against reference "${report.referenceArm}".`,
  ];
  for (const comp of report.comparisons.slice(0, 3)) {
    const top = comp.metrics.slice(0, 3).map(m => {
      if (m.meanDelta === null) return `${m.label}: unobserved/censored`;
      const ci = m.pairedCi95 ? ` [${formatNum(m.pairedCi95[0])}, ${formatNum(m.pairedCi95[1])}]` : "";
      return `${m.label} ${formatSigned(m.meanDelta)}${ci} (${m.decision.label.toLowerCase()})`;
    });
    lines.push(`- ${comp.candidateArm} vs ${comp.referenceArm}: ${top.join(" · ")}`);
  }
  for (const caveat of decision.caveats) lines.push(`Note: ${caveat}`);
  if (study.entry.interpretation) lines.push(`ODD note: ${study.entry.interpretation}`);
  lines.push(report.scopeNote);
  return { report, text: lines.join("\n") };
}

/** @param {number} value */
export function formatNum(value) {
  if (!Number.isFinite(value)) return "—";
  if (value !== 0 && Math.abs(value) < 0.001) return Number(value.toPrecision(3)).toExponential();
  return String(Number(value.toFixed(3)));
}

/** @param {number} value */
export function formatSigned(value) {
  if (!Number.isFinite(value)) return "—";
  const formatted = formatNum(value);
  return value > 0 ? `+${formatted}` : formatted;
}
