// Declarative metric metadata, missingness/censoring normalization, deterministic bootstrap
// intervals, scientific outcome decisions, and audience-tailored explanations.
// NOTE: Must never import public/engine/* so offline/unbuilt checkouts work cleanly.
import { studyValue } from "../../public/studies.js";

/**
 * @typedef {"higher-is-better" | "lower-is-better" | "neutral"} MetricDirection
 * @typedef {"primary" | "guardrail" | "cost" | "diagnostic"} MetricRole
 * @typedef {"supported" | "rejected" | "inconclusive" | "insufficient-evidence" | "abstain"} ScientificDecision
 *
 * @typedef {{
 *   name: string,
 *   label: string,
 *   unit: string,
 *   direction: MetricDirection,
 *   role: MetricRole,
 *   sentinel: number | null,
 *   censoredWhenSentinel: boolean,
 *   wireType: string,
 *   description: string
 * }} MetricMetadata
 */

const HIGHER_IS_BETTER = new Set([
  "value", "benefit", "welfare", "clean", "cleanMerges", "cleanMerged", "cleanRetained",
  "completed", "qualified", "verified", "verifiedRepairs", "merged", "merges", "managedMerges",
  "outsideMerges", "delivered", "deliveredValue", "realizedValue", "useful", "autonomous",
  "autonomousDays", "handsOff", "green", "savings", "net", "gross", "accuracy",
  "attributionAccuracy", "interpretationAccuracy", "precision", "entityPrecision", "edgePrecision",
  "recall", "entityRecall", "edgeRecall", "closedRecall", "rareCapture", "completeness",
  "coverage", "effectiveCoverage", "independentCoverage", "retention", "satisfaction", "trust",
  "cleanTrust", "jain", "fairness", "efficiency", "privateBenefit", "ecosystemBenefit",
  "privateReturn", "socialReturn", "product", "output", "recovered", "recoveries", "restored",
  "contained", "recognized", "prevented", "eliminated", "truckFactor", "documentation",
  "redundancy", "flowPct", "success", "successRate", "reliability", "sustainability",
  "sustainable", "leverage", "competence", "fit", "progression", "learning", "stability",
  "suitability", "diversity", "novelty", "identified", "pointEstimateAvailable", "boundsFeasible",
  "intervalCovered", "informationGain", "informationPerCredit", "teamValue", "active", "retained",
  "validatedApplications", "reuseRate", "transferRate", "survival", "capacityRecovered",
  "reviewed",
]);

const LOWER_IS_BETTER = new Set([
  "cost", "totalCost", "totalDollars", "infrastructureDollars", "telemetryDollars", "queryDollars",
  "tokenCost", "migrationCost", "rebuildCost", "reserveCost", "maintenanceCost", "learningCost",
  "incorrectCost", "costPerRepo", "perOutcome", "perInstall", "costPerLesson", "costPerRecovery",
  "costPerAccepted", "firstCost", "subsequentCost", "billed", "infrastructure", "expenses",
  "premiums", "paid", "spent", "credits", "securitySpend", "measurementSpent", "repairSpent",
  "runnerHours", "reviewSeconds", "reviewMinutes", "reviewHours", "localHours", "platformHours",
  "repoHours", "developerHours", "developerMinutes", "maintainerMinutes", "investigatorMinutes",
  "employeeMinutes", "engineeringHours", "humanHours", "humanMinutes", "agentMinutes",
  "activeMinutes", "residentSeconds", "cappedHours", "cappedSeconds", "ciMinutes", "repairHours",
  "repairEffort", "adoptionHours", "investigationHours", "duplicateHours", "deskMinutes",
  "defensiveMinutes", "debt", "securityDebt", "actualDebt", "recoveryDebt", "debtDays",
  "principal", "interest", "remediation", "incidents", "openIncidents", "failures", "runFailures",
  "jobFailures", "failed", "escaped", "defective", "defectiveMerges", "unresolved", "unfinished",
  "remaining", "unmet", "unserved", "unsubmitted", "unreviewed", "incomplete", "incompleteIntake",
  "backlog", "platformBacklog", "validationBacklog", "repairBacklog", "retestBacklog",
  "peakBacklog", "backlogGrowth", "open", "peakOpen", "pending", "followPending", "cohortPending",
  "patchesPending", "waiting", "wait", "runnerWait", "reviewWait", "gpuWait", "eligibleWait",
  "repairWait", "queue", "reviewQueue", "runnerQueue", "integrationQueue", "learningQueue",
  "expertQueue", "developmentQueue", "queued", "queueMinutes", "p95", "latencyHours", "leadHours",
  "leadMinutes", "decisionMinutes", "responseHours", "detectionHours", "diagnosisHours",
  "recoveryHours", "detectionMinutes", "acknowledgementMinutes", "containmentMinutes",
  "recoveryMinutes", "authorizationMinutes", "firstReportMinutes", "sufficientMinutes",
  "recognitionMinutes", "upgradeLatency", "timeToUpgrade", "timeToDiversity", "breakEven",
  "firstBreach", "violations", "criticalMisses", "shortfall", "excess", "overshoot", "loss",
  "annualLoss", "peakLoss", "discountedLoss", "decisionLoss", "decisionRegret", "damage",
  "harmful", "customerExposure", "exposure", "fixedExposure", "cohortExposure", "followExposure",
  "firstExposure", "repeatExposure", "exposureMinutes", "customerMinutes", "passiveMinutes",
  "cleanMinutes", "customerDays", "outageMinutes", "outage", "conditionDays", "undiscoveredDays",
  "validationDays", "repairDays", "deploymentDays", "adoptionDays", "knowledgeDowntime",
  "residualExposure", "residual", "undiscovered", "unverified", "unseen", "upstreamUnseen",
  "hidden", "compromised", "exposed", "affected", "usersAtRisk", "falsePositives", "falsePositive",
  "falseAlarms", "falseSuspicion", "falseWarnings", "falseHolds", "falseAttribution",
  "falseReassurance", "falseAssurance", "unnecessary", "unnecessaryEscalations",
  "unnecessaryQuarantines", "unnecessaryRebuilds", "incorrect", "mistakes", "collisions",
  "conflicts", "duplicates", "duplicateRatio", "duplicateRate", "invalidRate", "abandoned",
  "unanswered", "excluded", "lost", "departed", "churned", "silentChurn", "withdrawn", "defaults",
  "bankruptcies", "irrecoverable", "uncontained", "unrecovered", "missed", "missedFixes",
  "unsupported", "calibrationError", "brier", "logScore", "absoluteError", "squaredError",
  "blastError", "beliefError", "error", "actualError", "cancellations", "cancelled", "wasted",
  "interruptions", "overtime", "fatigue", "nightPages", "frozenHours", "blocked", "blockedHours",
  "triageLoad", "repairLoad", "displaced", "displacedDeployments", "switches", "oscillation",
  "reversals", "rework", "interventions", "operations", "hazard", "recurrences", "repeatReports",
  "repeated", "lossRatio", "combinedRatio", "volatility", "supplierHHI", "insurerHHI", "bookHHI",
  "lossHHI", "hhi", "evidenceHHI", "concentration", "tailDependence", "interference",
  "budgetExhausted", "saturated", "exhausted", "alerts",
]);

const COST_METRICS = new Set([
  "cost", "totalCost", "totalDollars", "infrastructureDollars", "telemetryDollars", "queryDollars",
  "tokenCost", "migrationCost", "rebuildCost", "reserveCost", "maintenanceCost", "learningCost",
  "incorrectCost", "billed", "infrastructure", "expenses", "premiums", "paid", "spent", "credits",
  "securitySpend", "measurementSpent", "repairSpent", "runnerHours", "reviewSeconds",
  "reviewMinutes", "reviewHours", "localHours", "platformHours", "repoHours", "developerHours",
  "developerMinutes", "maintainerMinutes", "investigatorMinutes", "employeeMinutes",
  "engineeringHours", "humanHours", "humanMinutes", "agentMinutes", "residentSeconds", "ciMinutes",
  "tokens", "inferenceUnits", "compute", "operations", "interventions", "investment", "invested",
]);

const GUARDRAIL_METRICS = new Set([
  "incidents", "openIncidents", "alerts", "violations", "criticalMisses", "escaped",
  "defectiveMerges", "defective", "failures", "runFailures", "unresolved", "unrecovered",
  "uncontained", "customerExposure", "exposureMinutes", "customerMinutes", "customerDays",
  "outageMinutes", "outage", "loss", "peakLoss", "damage", "debt", "securityDebt", "actualDebt",
  "falseSuspicion", "falsePositives", "falseAlarms", "irrecoverable",
]);

const DIAGNOSTIC_CLOCK_METRICS = new Set([
  "day", "week", "month", "quarter", "arrived", "arrivals", "offered", "requests", "demand",
  "measurementVersion", "particles", "ess",
]);

const CENSORED_TIME_METRICS = new Set([
  "breakEven", "detectionHours", "diagnosisHours", "recoveryHours", "detectionMinutes",
  "acknowledgementMinutes", "containmentMinutes", "recoveryMinutes", "authorizationMinutes",
  "firstReportMinutes", "sufficientMinutes", "recognitionMinutes", "firstDiagnosis",
  "subsequentDiagnosis", "firstBreach", "firstHypothesis", "timeToDiversity", "timeToUpgrade",
  "upgradeLatency", "exhaustion", "decisionMinutes", "leadMinutes",
]);

/**
 * Humanize a lowerCamelCase identifier.
 * @param {string} name
 */
export function humanizeMetricName(name) {
  if (!name) return "";
  const spaced = name
    .replace(/HHI/g, " HHI")
    .replace(/Pct$/g, " (%)")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .trim();
  return spaced[0].toUpperCase() + spaced.slice(1).toLowerCase().replace(/\bhhi\b/g, "HHI");
}

/**
 * Infer canonical unit for a metric name.
 * @param {string} name
 */
export function inferMetricUnit(name) {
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
  if (/(Rate|Ratio|Share)$/.test(name) || ["accuracy", "precision", "recall", "entityPrecision", "entityRecall",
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
 * Infer direction of improvement for a metric.
 * @param {string} name
 * @returns {MetricDirection}
 */
export function inferMetricDirection(name) {
  if (HIGHER_IS_BETTER.has(name)) return "higher-is-better";
  if (LOWER_IS_BETTER.has(name)) return "lower-is-better";
  if (/(Cost|Loss|Error|Wait|Backlog|Exposure|Debt|Failures|Misses|Violations|Shortfall)$/.test(name)) {
    return "lower-is-better";
  }
  if (/(Benefit|Savings|Accuracy|Recall|Precision|Merges|Completed|Delivered)$/.test(name)) {
    return "higher-is-better";
  }
  return "neutral";
}

/**
 * Infer semantic role of a metric within a study's metric list.
 * @param {string} name
 * @param {number} index
 * @param {MetricDirection} direction
 * @returns {MetricRole}
 */
export function inferMetricRole(name, index, direction) {
  if (DIAGNOSTIC_CLOCK_METRICS.has(name)) return "diagnostic";
  if (index === 0 && direction !== "neutral" && !COST_METRICS.has(name)) return "primary";
  if (GUARDRAIL_METRICS.has(name)) return index === 0 ? "primary" : "guardrail";
  if (COST_METRICS.has(name)) return "cost";
  if (index <= 1 && direction !== "neutral") return "primary";
  return "diagnostic";
}

/**
 * Detect whether a study entry uses a sentinel (-1 or -10) for missing/censored values on `metric`.
 * @param {{ id: string }} entry
 * @param {string} metric
 * @returns {number | null}
 */
export function detectSentinel(entry, metric) {
  if (!entry?.id) return null;
  if (studyValue(entry, -10, metric) === null && studyValue(entry, -1, metric) !== null) return -10;
  if (studyValue(entry, -1, metric) === null) return -1;
  return null;
}

/**
 * Build declarative metadata for all metrics of a study.
 * @param {{ id: string, metrics: string[], interpretation?: string }} entry
 * @param {Record<string, any>} [stateFields]
 * @returns {MetricMetadata[]}
 */
export function buildMetricsMetadata(entry, stateFields = {}) {
  const list = (entry.metrics ?? []).map((name, index) => {
    const direction = inferMetricDirection(name);
    const sentinel = detectSentinel(entry, name);
    const censoredWhenSentinel = sentinel !== null && CENSORED_TIME_METRICS.has(name);
    const spec = stateFields?.[name];
    const wireType = Array.isArray(spec) ? String(spec[1]) : "double";
    const unit = inferMetricUnit(name);
    const role = inferMetricRole(name, index, direction);
    return {
      name,
      label: humanizeMetricName(name),
      unit,
      direction,
      role,
      sentinel,
      censoredWhenSentinel,
      wireType,
      description: `${humanizeMetricName(name)} (${unit}, ${direction}${sentinel !== null ? `, ${censoredWhenSentinel ? "right-censored" : "unavailable"} when ${sentinel}` : ""})`,
    };
  });
  if (list.length && !list.some(m => m.role === "primary")) {
    const candidate = list.find(m => m.direction !== "neutral" && !DIAGNOSTIC_CLOCK_METRICS.has(m.name)) ?? list[0];
    candidate.role = "primary";
  }
  return list;
}

/**
 * Deterministic mulberry32 PRNG hashed from a string seed.
 * @param {string} key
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
 * Linear interpolation quantile on a sorted Float64Array.
 * @param {Float64Array} sortedValues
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
  return sortedValues[lo] + (sortedValues[hi] - sortedValues[lo]) * (idx - lo);
}

/**
 * Compute deterministic percentile bootstrap CI of the mean.
 * @param {number[]} values
 * @param {string} seedKey
 * @param {number} [draws]
 * @param {number} [alpha]
 * @returns {[number, number] | null}
 */
export function bootstrapMeanCi(values, seedKey, draws = 1000, alpha = 0.05) {
  const n = values.length;
  if (n < 2) return null;
  const first = values[0];
  if (values.every(v => v === first)) return [first, first];
  const rng = seededPrng(seedKey);
  const means = new Float64Array(draws);
  for (let d = 0; d < draws; d++) {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      sum += values[Math.floor(rng() * n)];
    }
    means[d] = sum / n;
  }
  means.sort();
  const lo = sortedQuantile(means, alpha / 2);
  const hi = sortedQuantile(means, 1 - alpha / 2);
  return lo !== null && hi !== null ? [lo, hi] : null;
}

/**
 * Normalize raw state observations for a metric, accounting for sentinels, missingness, and censoring.
 * @param {{ id: string }} entry
 * @param {Array<{ seed: number | string, state: Record<string, any> }>} samples
 * @param {MetricMetadata} meta
 */
export function extractMetricSeries(entry, samples, meta) {
  /** @type {number[]} */
  const observed = [];
  /** @type {Map<string, number | null>} */
  const bySeed = new Map();
  let missingCount = 0;
  let censoredCount = 0;

  for (const row of samples) {
    const raw = row?.state?.[meta.name];
    const seedKey = String(row.seed);
    if (typeof raw !== "number" || !Number.isFinite(raw)) {
      missingCount++;
      bySeed.set(seedKey, null);
      continue;
    }
    const cleaned = studyValue(entry, raw, meta.name);
    if (cleaned === null) {
      if (meta.censoredWhenSentinel) censoredCount++;
      else missingCount++;
      bySeed.set(seedKey, null);
      continue;
    }
    observed.push(cleaned);
    bySeed.set(seedKey, cleaned);
  }

  const totalCount = samples.length;
  const unavailableCount = missingCount + censoredCount;
  return {
    observed,
    bySeed,
    totalCount,
    observedCount: observed.length,
    missingCount,
    censoredCount,
    unavailableRate: totalCount > 0 ? unavailableCount / totalCount : 0,
  };
}

/**
 * Summarize an arm's metric distribution with deterministic 95% bootstrap CI.
 * @param {{ id: string }} entry
 * @param {string} arm
 * @param {Array<{ seed: number | string, state: Record<string, any> }>} samples
 * @param {MetricMetadata} meta
 */
export function summarizeArmMetric(entry, arm, samples, meta) {
  const series = extractMetricSeries(entry, samples, meta);
  const xs = Float64Array.from(series.observed).sort();
  const n = xs.length;
  const meanVal = n > 0 ? series.observed.reduce((a, b) => a + b, 0) / n : null;
  let sd = null;
  if (n >= 2 && meanVal !== null) {
    const variance = series.observed.reduce((acc, x) => acc + (x - meanVal) ** 2, 0) / (n - 1);
    sd = Math.sqrt(variance);
  }
  const ci95 = n >= 2 ? bootstrapMeanCi(series.observed, `arm:${entry.id}:${arm}:${meta.name}`) : null;

  return {
    metric: meta.name,
    label: meta.label,
    unit: meta.unit,
    direction: meta.direction,
    role: meta.role,
    count: n,
    totalTrials: series.totalCount,
    missingCount: series.missingCount,
    censoredCount: series.censoredCount,
    unavailableRate: series.unavailableRate,
    mean: meanVal,
    sd,
    min: sortedQuantile(xs, 0),
    q25: sortedQuantile(xs, 0.25),
    median: sortedQuantile(xs, 0.5),
    q75: sortedQuantile(xs, 0.75),
    p95: sortedQuantile(xs, 0.95),
    max: sortedQuantile(xs, 1),
    ci95,
  };
}

/**
 * Compare candidate vs reference arm series (paired by seed when seeds overlap, unpaired difference of means otherwise).
 * @param {Map<string, number | null>} refBySeed
 * @param {Map<string, number | null>} candBySeed
 * @param {MetricMetadata} meta
 * @param {{ seedKey?: string, draws?: number }} [options]
 */
export function compareMetricSeries(refBySeed, candBySeed, meta, options = {}) {
  const sharedSeeds = [...refBySeed.keys()].filter(s => candBySeed.has(s));
  const draws = options.draws ?? 1000;
  const seedKey = options.seedKey ?? `pair:${meta.name}`;

  if (sharedSeeds.length > 0) {
    /** @type {number[]} */
    const diffs = [];
    /** @type {number[]} */
    const refVals = [];
    /** @type {number[]} */
    const candVals = [];
    let wins = 0;
    let losses = 0;
    let ties = 0;
    let missingPairs = 0;

    for (const s of sharedSeeds) {
      const r = refBySeed.get(s);
      const c = candBySeed.get(s);
      if (r === null || r === undefined || c === null || c === undefined) {
        missingPairs++;
        continue;
      }
      const d = c - r;
      refVals.push(r);
      candVals.push(c);
      diffs.push(d);
      const oriented = meta.direction === "lower-is-better" ? -d : d;
      if (oriented > 0) wins++;
      else if (oriented < 0) losses++;
      else ties++;
    }

    const nPairs = diffs.length;
    const refMean = nPairs ? refVals.reduce((a, b) => a + b, 0) / nPairs : null;
    const candMean = nPairs ? candVals.reduce((a, b) => a + b, 0) / nPairs : null;
    const delta = nPairs ? diffs.reduce((a, b) => a + b, 0) / nPairs : null;
    let sdDiff = null;
    if (nPairs >= 2 && delta !== null) {
      const v = diffs.reduce((acc, x) => acc + (x - delta) ** 2, 0) / (nPairs - 1);
      sdDiff = Math.sqrt(v);
    }
    const ci95 = nPairs >= 2 ? bootstrapMeanCi(diffs, seedKey, draws) : null;
    const relativeDelta = delta !== null && refMean !== null && Math.abs(refMean) > 1e-12
      ? delta / Math.abs(refMean)
      : null;
    const standardizedEffect = delta !== null && sdDiff !== null && sdDiff > 1e-12
      ? delta / sdDiff
      : null;

    let directionallySupported = false;
    let directionallyRegressed = false;
    if (ci95 !== null) {
      if (meta.direction === "higher-is-better") {
        directionallySupported = ci95[0] > 0;
        directionallyRegressed = ci95[1] < 0;
      } else if (meta.direction === "lower-is-better") {
        directionallySupported = ci95[1] < 0;
        directionallyRegressed = ci95[0] > 0;
      }
    }

    return {
      metric: meta.name,
      label: meta.label,
      unit: meta.unit,
      direction: meta.direction,
      role: meta.role,
      paired: true,
      nPairs,
      sharedSeeds: sharedSeeds.length,
      missingPairs,
      referenceMean: refMean,
      candidateMean: candMean,
      delta,
      relativeDelta,
      ci95,
      sdDiff,
      standardizedEffect,
      wins,
      losses,
      ties,
      directionallySupported,
      directionallyRegressed,
    };
  }

  const refObs = [...refBySeed.values()].filter((v) => typeof v === "number" && Number.isFinite(v));
  const candObs = [...candBySeed.values()].filter((v) => typeof v === "number" && Number.isFinite(v));
  const refMean = refObs.length ? refObs.reduce((a, b) => a + b, 0) / refObs.length : null;
  const candMean = candObs.length ? candObs.reduce((a, b) => a + b, 0) / candObs.length : null;
  const delta = refMean !== null && candMean !== null ? candMean - refMean : null;
  /** @type {[number, number] | null} */
  let ci95 = null;
  if (refObs.length >= 2 && candObs.length >= 2) {
    const rng = seededPrng(`${seedKey}:unpaired`);
    const boot = new Float64Array(draws);
    for (let d = 0; d < draws; d++) {
      let sr = 0;
      let sc = 0;
      for (let i = 0; i < refObs.length; i++) sr += refObs[Math.floor(rng() * refObs.length)];
      for (let j = 0; j < candObs.length; j++) sc += candObs[Math.floor(rng() * candObs.length)];
      boot[d] = sc / candObs.length - sr / refObs.length;
    }
    boot.sort();
    const lo = sortedQuantile(boot, 0.025);
    const hi = sortedQuantile(boot, 0.975);
    if (lo !== null && hi !== null) ci95 = [lo, hi];
  }
  let directionallySupported = false;
  let directionallyRegressed = false;
  if (ci95 !== null) {
    if (meta.direction === "higher-is-better") {
      directionallySupported = ci95[0] > 0;
      directionallyRegressed = ci95[1] < 0;
    } else if (meta.direction === "lower-is-better") {
      directionallySupported = ci95[1] < 0;
      directionallyRegressed = ci95[0] > 0;
    }
  }
  return {
    metric: meta.name,
    label: meta.label,
    unit: meta.unit,
    direction: meta.direction,
    role: meta.role,
    paired: false,
    nPairs: Math.min(refObs.length, candObs.length),
    sharedSeeds: 0,
    missingPairs: 0,
    referenceMean: refMean,
    candidateMean: candMean,
    delta,
    relativeDelta: delta !== null && refMean !== null && Math.abs(refMean) > 1e-12 ? delta / Math.abs(refMean) : null,
    ci95,
    sdDiff: null,
    standardizedEffect: null,
    wins: 0,
    losses: 0,
    ties: 0,
    directionallySupported,
    directionallyRegressed,
  };
}

/**
 * Evaluate the scientific outcome decision of a study run separately from execution status.
 * @param {{
 *   executionStatus: string,
 *   armNames: string[],
 *   referenceArm: string,
 *   metricsMeta: MetricMetadata[],
 *   armSummaries: Record<string, Record<string, ReturnType<typeof summarizeArmMetric>>>,
 *   comparisons: Array<{ candidateArm: string, referenceArm: string, metrics: Record<string, ReturnType<typeof compareMetricSeries>> }>,
 *   minPairedSeeds?: number
 * }} params
 */
export function evaluateScientificOutcome({
  executionStatus,
  armNames,
  referenceArm,
  metricsMeta,
  armSummaries,
  comparisons,
  minPairedSeeds = 4,
}) {
  const primaryMeta = metricsMeta.find(m => m.role === "primary" && m.direction !== "neutral")
    ?? metricsMeta.find(m => m.direction !== "neutral" && m.role !== "cost")
    ?? metricsMeta.find(m => m.direction !== "neutral")
    ?? metricsMeta[0]
    ?? null;
  const guardrails = metricsMeta.filter(m => m.role === "guardrail" && m.name !== primaryMeta?.name);

  if (executionStatus !== "completed") {
    return {
      decision: /** @type {ScientificDecision} */ ("abstain"),
      reason: `Run execution status is "${executionStatus}"; scientific claims require a completed matched panel.`,
      confidenceLevel: 0.95,
      primaryMetric: primaryMeta?.name ?? null,
      referenceArm,
      bestCandidateArm: null,
      minPairedSeedsRequired: minPairedSeeds,
      observedPairedSeeds: 0,
      guardrailViolations: [],
    };
  }

  if (!primaryMeta || armNames.length < 2 || comparisons.length === 0) {
    return {
      decision: /** @type {ScientificDecision} */ ("abstain"),
      reason: armNames.length < 2
        ? "Single-arm execution has no counterfactual comparison arm; abstaining from comparative claim."
        : "No directional primary estimand defined for comparative evaluation.",
      confidenceLevel: 0.95,
      primaryMetric: primaryMeta?.name ?? null,
      referenceArm,
      bestCandidateArm: null,
      minPairedSeedsRequired: minPairedSeeds,
      observedPairedSeeds: armSummaries[referenceArm]?.[primaryMeta?.name ?? ""]?.count ?? 0,
      guardrailViolations: [],
    };
  }

  const refPrimary = armSummaries[referenceArm]?.[primaryMeta.name];
  if (refPrimary && refPrimary.unavailableRate > 0.5) {
    return {
      decision: /** @type {ScientificDecision} */ ("abstain"),
      reason: `Primary metric "${primaryMeta.name}" is missing or right-censored in ${(refPrimary.unavailableRate * 100).toFixed(0)}% of reference trials (>50% threshold).`,
      confidenceLevel: 0.95,
      primaryMetric: primaryMeta.name,
      referenceArm,
      bestCandidateArm: null,
      minPairedSeedsRequired: minPairedSeeds,
      observedPairedSeeds: refPrimary.count,
      guardrailViolations: [],
    };
  }

  const maxPairs = Math.max(0, ...comparisons.map(c => c.metrics[primaryMeta.name]?.nPairs ?? 0));
  if (maxPairs < minPairedSeeds) {
    return {
      decision: /** @type {ScientificDecision} */ ("insufficient-evidence"),
      reason: `Observed ${maxPairs} matched seed pair(s) on primary metric "${primaryMeta.name}", fewer than the minimum ${minPairedSeeds} paired replications required to rule out seed noise.`,
      confidenceLevel: 0.95,
      primaryMetric: primaryMeta.name,
      referenceArm,
      bestCandidateArm: null,
      minPairedSeedsRequired: minPairedSeeds,
      observedPairedSeeds: maxPairs,
      guardrailViolations: [],
    };
  }

  const evaluated = comparisons.map(comp => {
    const primaryComp = comp.metrics[primaryMeta.name];
    const violations = guardrails
      .filter(g => comp.metrics[g.name]?.directionallyRegressed)
      .map(g => ({
        arm: comp.candidateArm,
        metric: g.name,
        delta: comp.metrics[g.name].delta,
        ci95: comp.metrics[g.name].ci95,
      }));
    const orientedScore = primaryComp?.delta == null
      ? -Infinity
      : (primaryMeta.direction === "lower-is-better" ? -primaryComp.delta : primaryComp.delta);
    return {
      candidateArm: comp.candidateArm,
      primary: primaryComp,
      violations,
      orientedScore,
    };
  });

  evaluated.sort((a, b) => b.orientedScore - a.orientedScore);
  const cleanSupported = evaluated.filter(e => e.primary?.directionallySupported && e.violations.length === 0);

  if (cleanSupported.length > 0) {
    const winner = cleanSupported[0];
    const [lo, hi] = winner.primary.ci95 ?? [null, null];
    return {
      decision: /** @type {ScientificDecision} */ ("supported"),
      reason: `Candidate arm "${winner.candidateArm}" improved "${primaryMeta.name}" over "${referenceArm}" by ${winner.primary.delta?.toFixed(3)} (95% paired CI [${lo?.toFixed(3)}, ${hi?.toFixed(3)}], n=${winner.primary.nPairs}) with no guardrail regressions.`,
      confidenceLevel: 0.95,
      primaryMetric: primaryMeta.name,
      referenceArm,
      bestCandidateArm: winner.candidateArm,
      minPairedSeedsRequired: minPairedSeeds,
      observedPairedSeeds: winner.primary.nPairs,
      guardrailViolations: [],
    };
  }

  const supportedWithGuardrailTradeoff = evaluated.filter(e => e.primary?.directionallySupported && e.violations.length > 0);
  if (supportedWithGuardrailTradeoff.length > 0) {
    const top = supportedWithGuardrailTradeoff[0];
    return {
      decision: /** @type {ScientificDecision} */ ("inconclusive"),
      reason: `Candidate arm "${top.candidateArm}" improved "${primaryMeta.name}" over "${referenceArm}", but regressed guardrail metric(s): ${top.violations.map(v => v.metric).join(", ")}.`,
      confidenceLevel: 0.95,
      primaryMetric: primaryMeta.name,
      referenceArm,
      bestCandidateArm: null,
      minPairedSeedsRequired: minPairedSeeds,
      observedPairedSeeds: top.primary.nPairs,
      guardrailViolations: top.violations,
    };
  }

  const allRegressed = evaluated.length > 0 && evaluated.every(e =>
    e.primary?.directionallyRegressed || (e.violations.length > 0 && e.orientedScore < 0),
  );
  if (allRegressed) {
    const best = evaluated[0];
    return {
      decision: /** @type {ScientificDecision} */ ("rejected"),
      reason: `All candidate arm(s) regressed on primary metric "${primaryMeta.name}" or violated guardrails without primary benefit relative to "${referenceArm}".`,
      confidenceLevel: 0.95,
      primaryMetric: primaryMeta.name,
      referenceArm,
      bestCandidateArm: null,
      minPairedSeedsRequired: minPairedSeeds,
      observedPairedSeeds: best.primary?.nPairs ?? maxPairs,
      guardrailViolations: evaluated.flatMap(e => e.violations),
    };
  }

  const best = evaluated[0];
  const [lo, hi] = best?.primary?.ci95 ?? [null, null];
  return {
    decision: /** @type {ScientificDecision} */ ("inconclusive"),
    reason: `95% paired bootstrap CI [${lo?.toFixed(3) ?? "null"}, ${hi?.toFixed(3) ?? "null"}] on "${primaryMeta.name}" straddles zero across ${best?.primary?.nPairs ?? maxPairs} matched seeds; effect is indistinguishable from zero at alpha=0.05.`,
    confidenceLevel: 0.95,
    primaryMetric: primaryMeta.name,
    referenceArm,
    bestCandidateArm: null,
    minPairedSeedsRequired: minPairedSeeds,
    observedPairedSeeds: best?.primary?.nPairs ?? maxPairs,
    guardrailViolations: evaluated.flatMap(e => e.violations),
  };
}

/**
 * Aggregate completed or partial trial rows into arm summaries, pairwise comparisons, and scientific outcome.
 * @param {{
 *   studyId: string,
 *   templateId: string,
 *   title: string,
 *   question: string,
 *   interpretation?: string | null,
 *   odd?: string | null,
 *   measurementVersion?: number | null,
 *   executionStatus: string,
 *   armNames: string[],
 *   seeds: Array<number | string>,
 *   referenceArm: string,
 *   metricsMeta: MetricMetadata[],
 *   trials: Array<{ arm: string, seed: number | string, position?: { step: number, time?: number }, state: Record<string, any> }>
 * }} input
 */
export function reduceStudyResults(input) {
  const {
    studyId,
    templateId,
    title,
    question,
    interpretation = null,
    odd = null,
    measurementVersion = null,
    executionStatus,
    armNames,
    seeds,
    referenceArm,
    metricsMeta,
    trials,
  } = input;

  const entryLike = { id: templateId || studyId, metrics: metricsMeta.map(m => m.name) };
  const effectiveRef = armNames.includes(referenceArm) ? referenceArm : (armNames[0] ?? referenceArm);

  /** @type {Record<string, Record<string, ReturnType<typeof summarizeArmMetric>>>} */
  const armSummaries = {};
  /** @type {Record<string, Record<string, Map<string, number | null>>>} */
  const seriesByArmMetric = {};

  let versionMismatchCount = 0;
  for (const row of trials) {
    if (measurementVersion && row?.state?.measurementVersion !== undefined && row.state.measurementVersion !== measurementVersion) {
      versionMismatchCount++;
    }
  }

  for (const arm of armNames) {
    const samples = trials.filter(r => r.arm === arm);
    armSummaries[arm] = {};
    seriesByArmMetric[arm] = {};
    for (const meta of metricsMeta) {
      const series = extractMetricSeries(entryLike, samples, meta);
      seriesByArmMetric[arm][meta.name] = series.bySeed;
      armSummaries[arm][meta.name] = summarizeArmMetric(entryLike, arm, samples, meta);
    }
  }

  const comparisons = armNames
    .filter(arm => arm !== effectiveRef)
    .map(candidateArm => {
      /** @type {Record<string, ReturnType<typeof compareMetricSeries>>} */
      const metrics = {};
      for (const meta of metricsMeta) {
        const refMap = seriesByArmMetric[effectiveRef]?.[meta.name] ?? new Map();
        const candMap = seriesByArmMetric[candidateArm]?.[meta.name] ?? new Map();
        metrics[meta.name] = compareMetricSeries(refMap, candMap, meta, {
          seedKey: `cmp:${studyId}:${effectiveRef}:${candidateArm}:${meta.name}`,
        });
      }
      return {
        referenceArm: effectiveRef,
        candidateArm,
        metrics,
      };
    });

  const outcome = versionMismatchCount > 0
    ? {
      decision: /** @type {ScientificDecision} */ ("abstain"),
      reason: `Detected ${versionMismatchCount} trial(s) with mismatched measurementVersion (expected v${measurementVersion}).`,
      confidenceLevel: 0.95,
      primaryMetric: metricsMeta[0]?.name ?? null,
      referenceArm: effectiveRef,
      bestCandidateArm: null,
      minPairedSeedsRequired: 4,
      observedPairedSeeds: 0,
      guardrailViolations: [],
    }
    : evaluateScientificOutcome({
      executionStatus,
      armNames,
      referenceArm: effectiveRef,
      metricsMeta,
      armSummaries,
      comparisons,
    });

  return {
    studyId,
    templateId,
    title,
    question,
    interpretation,
    odd,
    executionStatus,
    referenceArm: effectiveRef,
    armNames,
    seeds,
    trialCount: trials.length,
    expectedTrials: armNames.length * seeds.length,
    metrics: metricsMeta,
    arms: armSummaries,
    comparisons,
    scientificOutcome: outcome,
  };
}

/**
 * Tailor a structured explanation of study results for `player`, `developer`, or `researcher`.
 * @param {ReturnType<typeof reduceStudyResults>} summary
 * @param {{ audience?: "player" | "developer" | "researcher", runId?: string | null }} [options]
 */
export function explainStudyResults(summary, { audience = "researcher", runId = null } = {}) {
  const outcome = summary.scientificOutcome;
  const primary = summary.metrics.find(m => m.name === outcome.primaryMetric) ?? summary.metrics[0];
  const refStats = primary ? summary.arms[summary.referenceArm]?.[primary.name] : null;
  const bestArm = outcome.bestCandidateArm
    ?? summary.comparisons[0]?.candidateArm
    ?? null;
  const topComp = bestArm && primary
    ? summary.comparisons.find(c => c.candidateArm === bestArm)?.metrics?.[primary.name]
    : null;

  const censoredMetrics = summary.metrics
    .filter(m => Object.values(summary.arms).some(a => (a[m.name]?.censoredCount ?? 0) > 0))
    .map(m => m.name);
  const missingMetrics = summary.metrics
    .filter(m => Object.values(summary.arms).some(a => (a[m.name]?.missingCount ?? 0) > 0))
    .map(m => m.name);

  let headline = `${summary.title}: ${outcome.decision.toUpperCase()} — ${outcome.reason}`;
  /** @type {string[]} */
  const takeaways = [];
  /** @type {string[]} */
  const caveats = [
    "Simulated RepoTown trials evaluate mechanism trade-offs on matched synthetic seeds, not empirical production forecasts.",
  ];
  if (summary.interpretation) caveats.push(summary.interpretation);
  if (censoredMetrics.length) {
    caveats.push(`Right-censored observations occurred on: ${censoredMetrics.join(", ")} (read conditional means alongside event counts).`);
  }
  if (missingMetrics.length) {
    caveats.push(`Unavailable/sentinel measurements omitted on: ${missingMetrics.join(", ")}.`);
  }

  if (audience === "player") {
    headline = outcome.decision === "supported" && bestArm
      ? `In your simulated town, "${bestArm}" outperformed "${summary.referenceArm}" across matched scenarios.`
      : outcome.decision === "insufficient-evidence"
        ? `Too few town replays (${outcome.observedPairedSeeds}) to tell whether policy differences beat luck.`
        : `Across matched towns, no policy cleanly beat "${summary.referenceArm}" without trade-offs.`;
    if (primary && refStats?.mean != null) {
      takeaways.push(`Baseline "${summary.referenceArm}" averaged ${refStats.mean.toFixed(2)} ${primary.unit} on ${primary.label}.`);
    }
    if (bestArm && topComp?.delta != null && primary) {
      takeaways.push(`Switching to "${bestArm}" shifted ${primary.label} by ${topComp.delta >= 0 ? "+" : ""}${topComp.delta.toFixed(2)} ${primary.unit}.`);
    }
    if (outcome.guardrailViolations.length > 0) {
      takeaways.push(`Watch out: ${outcome.guardrailViolations.map(v => `${v.arm} worsened ${v.metric}`).join("; ")}.`);
    }
    takeaways.push(`Open studies.html#${summary.studyId} to explore individual town seeds at the cutoff.`);
  } else if (audience === "developer") {
    if (primary && refStats?.mean != null) {
      takeaways.push(`Reference arm "${summary.referenceArm}" mean ${primary.name}=${refStats.mean.toFixed(3)} (${refStats.count}/${refStats.totalTrials} observed).`);
    }
    if (bestArm && topComp && primary) {
      takeaways.push(`Comparison "${bestArm}" vs "${summary.referenceArm}": delta=${topComp.delta?.toFixed(3) ?? "n/a"}, 95% CI=${JSON.stringify(topComp.ci95)}, wins=${topComp.wins}/${topComp.nPairs}.`);
    }
    if (runId) {
      takeaways.push(`Verify determinism with: repotown studies verify ${runId}`);
    }
  } else {
    takeaways.push(`Question: ${summary.question}`);
    takeaways.push(`Execution status: ${summary.executionStatus}; Scientific decision: ${outcome.decision} (95% paired percentile bootstrap, 1,000 resamples).`);
    if (primary && refStats) {
      takeaways.push(`Estimand: paired seed mean contrast on "${primary.name}" (${primary.unit}, ${primary.direction}) against reference "${summary.referenceArm}".`);
    }
    if (bestArm && topComp) {
      takeaways.push(`Top contrast (${bestArm} - ${summary.referenceArm}): delta=${topComp.delta?.toFixed(4) ?? "null"}, CI95=[${topComp.ci95 ? topComp.ci95.map(v => v.toFixed(4)).join(", ") : "null"}], n=${topComp.nPairs}.`);
    }
    if (summary.odd) {
      takeaways.push(`ODD protocol: spec/empirical/${summary.odd}`);
    }
  }

  return {
    runId,
    studyId: summary.studyId,
    audience,
    executionStatus: summary.executionStatus,
    scientificDecision: outcome.decision,
    headline,
    reason: outcome.reason,
    primaryMetric: primary?.name ?? null,
    referenceArm: summary.referenceArm,
    bestCandidateArm: outcome.bestCandidateArm,
    takeaways,
    uncertainty: {
      method: "paired-percentile-bootstrap-1000",
      confidenceLevel: 0.95,
      observedPairedSeeds: outcome.observedPairedSeeds,
      minPairedSeedsRequired: outcome.minPairedSeedsRequired,
      censoredMetrics,
      missingMetrics,
    },
    guardrailViolations: outcome.guardrailViolations,
    caveats,
  };
}

/**
 * Produce structured operational + statistical diagnostics for a run.
 * @param {Record<string, any>} state
 * @param {ReturnType<typeof reduceStudyResults> | null} summary
 */
export function diagnoseStudyRun(state, summary) {
  /** @type {Array<{ severity: "error" | "warning" | "info", code: string, message: string, remediation?: string }>} */
  const findings = [];

  if (state.status === "failed") {
    findings.push({
      severity: "error",
      code: "RUN_FAILED",
      message: state.error?.message || `Run failed with ${state.progress?.failedTrials ?? 1} failed trial(s).`,
      remediation: `Inspect 'repotown studies logs ${state.runId}' and run 'repotown studies retry ${state.runId} --failed-only'.`,
    });
  } else if (state.status === "interrupted") {
    findings.push({
      severity: "warning",
      code: "RUN_INTERRUPTED",
      message: `Worker process exited before completing (${state.progress?.completedTrials ?? 0}/${state.progress?.totalTrials ?? 0} trials checkpointed).`,
      remediation: `Run 'repotown studies resume ${state.runId}' to continue from saved checkpoints.`,
    });
  } else if (state.status === "cancelled") {
    findings.push({
      severity: "info",
      code: "RUN_CANCELLED",
      message: `Run was cancelled at ${state.progress?.completedTrials ?? 0}/${state.progress?.totalTrials ?? 0} completed trials.`,
      remediation: `Partial checkpoints are preserved; use 'repotown studies resume ${state.runId}' if you wish to finish.`,
    });
  } else if (state.status === "paused" && state.budget?.exhausted) {
    findings.push({
      severity: "warning",
      code: "BUDGET_EXHAUSTED",
      message: `Run paused because ${state.budget.exhausted.limitName} reached limit (${state.budget.exhausted.observedValue} >= ${state.budget.exhausted.limitValue}).`,
      remediation: `Resume with a larger budget using 'repotown studies resume ${state.runId}'.`,
    });
  }

  if (summary) {
    const outcome = summary.scientificOutcome;
    if (outcome.decision === "insufficient-evidence") {
      findings.push({
        severity: "warning",
        code: "UNDERPOWERED_SAMPLE",
        message: outcome.reason,
        remediation: `Increase seed count to at least ${outcome.minPairedSeedsRequired} distinct uint32 seeds for paired bootstrap inference.`,
      });
    }
    if (outcome.guardrailViolations.length > 0) {
      findings.push({
        severity: "warning",
        code: "GUARDRAIL_REGRESSION",
        message: `Candidate arm(s) regressed guardrail metrics: ${outcome.guardrailViolations.map(v => `${v.arm}:${v.metric}`).join(", ")}.`,
        remediation: "Inspect full multi-metric results before adopting a policy that improves throughput at the expense of incidents or debt.",
      });
    }
    for (const meta of summary.metrics) {
      for (const arm of summary.armNames) {
        const stat = summary.arms[arm]?.[meta.name];
        if (stat && stat.unavailableRate > 0.25) {
          findings.push({
            severity: stat.unavailableRate > 0.5 && meta.role === "primary" ? "warning" : "info",
            code: stat.censoredCount > 0 ? "HIGH_CENSORING" : "HIGH_MISSINGNESS",
            message: `Arm "${arm}" metric "${meta.name}" has ${(stat.unavailableRate * 100).toFixed(0)}% unavailable/censored values (${stat.censoredCount} censored, ${stat.missingCount} missing of ${stat.totalTrials}).`,
            remediation: "Interpret conditional timing/rate metrics alongside completion fractions or lengthen step horizon if supported.",
          });
        }
      }
    }
  }

  const hasError = findings.some(f => f.severity === "error");
  const hasWarning = findings.some(f => f.severity === "warning");

  return {
    runId: state.runId,
    studyId: state.studyId,
    ok: !hasError,
    health: hasError ? "unhealthy" : hasWarning ? "degraded" : "healthy",
    executionStatus: state.status,
    scientificDecision: summary?.scientificOutcome?.decision ?? "abstain",
    progress: state.progress,
    budget: state.budget,
    findings,
    recommendations: /** @type {string[]} */ (findings.map(f => f.remediation).filter(Boolean)),
  };
}
