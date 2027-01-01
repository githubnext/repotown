// Declarative metric metadata, missingness/censoring normalization, deterministic bootstrap
// intervals, scientific outcome decisions, and audience-tailored explanations.
// NOTE: Must never import public/engine/* so offline/unbuilt checkouts work cleanly.
import { gradeStrategies, scenarioReferences } from "../engine/gameplay-graders.js";
import { completionEstimand, convergenceReport } from "./convergence-report.mjs";
import { adoptionEffect, adoptionReport } from "../engine/adoption-report.js";
import { assertContinuationReplication } from "../engine/study-lineage.js";
import { studyQualification } from "../engine/study-semantics.js";
import {
  bootstrapMeanCi95,
  GUARDRAIL_METRICS,
  limitationScope,
  metricDependencyGraphStatus,
  metricDefinition as baseMetricDefinition,
  metricDirection as baseMetricDirection,
  metricLabel,
  metricUnit,
  QUALITY_METRIC_DEFINITIONS,
  reviewReadyMetrics,
  seededPrng,
  sortedQuantile,
  studyMetricValue,
} from "../../public/study-metrics.js";

export { QUALITY_METRIC_DEFINITIONS, seededPrng, sortedQuantile };

/**
 * @typedef {"higher-is-better" | "lower-is-better" | "neutral"} MetricDirection
 * @typedef {"primary" | "guardrail" | "cost" | "diagnostic"} MetricRole
 * @typedef {"supported" | "rejected" | "inconclusive" | "insufficient-evidence" | "abstain"} ScientificDecision
 *
 * @typedef {{
 *   id: string,
 *   name: string,
 *   label: string,
 *   unit: string,
 *   direction: MetricDirection,
 *   role: MetricRole,
 *   sentinel: number | null,
 *   censoredWhenSentinel: boolean,
 *   missingData: string,
 *   epistemicStatus: "latent" | "observed",
 *   observationInterval: string,
 *   aggregation: string,
 *   population: string,
 *   denominator: string,
 *   version: number,
 *   sourceMechanism: string,
 *   dependencyGraphStatus?: "unknown" | "incomplete" | "complete",
 *   fidelity?: string,
 *   uncertainty?: string,
 *   comparisonCompatibility?: string,
 *   dependsOn?: string[],
 *   dependencies?: Record<string, string[]>,
 *   ratio?: { numerator: string, denominator: string },
 *   wireType: string,
 *   description: string,
 *   limitations?: Array<Record<string, any>>
 * }} MetricMetadata
 */

/**
 * Convert short polarity (`"higher" | "lower" | "neutral"`) to canonical semantic direction.
 * @param {"higher" | "lower" | "neutral"} dir
 * @returns {MetricDirection}
 */
function toSemanticDirection(dir) {
  if (dir === "higher") return "higher-is-better";
  if (dir === "lower") return "lower-is-better";
  return "neutral";
}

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

const DIAGNOSTIC_CLOCK_METRICS = new Set([
  "day", "week", "month", "quarter", "arrived", "arrivals", "offered", "requests", "demand",
  "measurementVersion", "particles", "ess",
]);

const CENSORED_TIME_METRICS = new Set([
  "firstDecisionWeeks", "firstChapterWeeks", "recoveryWeeks",
  "breakEven", "detectionHours", "diagnosisHours", "recoveryHours", "detectionMinutes",
  "acknowledgementMinutes", "containmentMinutes", "recoveryMinutes", "authorizationMinutes",
  "firstReportMinutes", "sufficientMinutes", "recognitionMinutes", "firstDiagnosis",
  "subsequentDiagnosis", "firstBreach", "firstHypothesis", "recoveryDays", "postSurgeRecoveryHours",
  "budgetExhaustionDay", "timeToDiversity", "timeToUpgrade",
  "upgradeLatency", "exhaustion", "decisionMinutes", "leadMinutes",
  "detectionLatencyHours", "diagnosisLatencyHours", "repairLatencyHours", "verificationLatencyHours",
]);

/**
 * Humanize a lowerCamelCase identifier.
 * @param {string} name
 */
export function humanizeMetricName(name) {
  return metricLabel(name);
}

/**
 * Infer canonical unit for a metric name.
 * @param {string} name
 * @param {any} [entry]
 */
export function inferMetricUnit(name, entry = null) {
  return metricUnit(entry, name);
}

/**
 * Infer direction of improvement for a metric directly from the shared `public/study-metrics.js` contract.
 * @param {string} name
 * @param {any} [entry]
 * @returns {MetricDirection}
 */
export function inferMetricDirection(name, entry = null) {
  return toSemanticDirection(baseMetricDirection(entry, name));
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
  const def = baseMetricDefinition(entry, metric);
  if (def.missingSentinel !== null) return def.missingSentinel;
  if (studyMetricValue(entry, -10, metric) === null && studyMetricValue(entry, -1, metric) !== null) return -10;
  if (studyMetricValue(entry, -1, metric) === null) return -1;
  return null;
}

/**
 * Build declarative metadata for all metrics of a study.
 * @param {{
 *   id: string,
 *   template?: string,
 *   primary?: string,
 *   metrics: string[],
 *   metricDefinitions?: Record<string, any>,
 *   metricDependencyGraphStatus?: "unknown" | "incomplete" | "complete",
 *   metricDependencyGraphVersion?: number,
 *   interpretation?: string,
 *   limitations?: Array<Record<string, any>>
 * }} entry
 * @param {Record<string, any>} [stateFields]
 * @returns {MetricMetadata[]}
 */
export function buildMetricsMetadata(entry, stateFields = {}) {
  const declaredLimitations = Array.isArray(entry.limitations) ? entry.limitations : [];
  const canonicalMetrics = new Set(entry.metrics ?? []);
  const dependencyGraphStatus = metricDependencyGraphStatus(entry);
  for (const limitation of declaredLimitations) {
    if (!Object.hasOwn(limitation ?? {}, "measurements")) continue;
    if (!Array.isArray(limitation.measurements)) {
      throw new TypeError(`Limitation "${limitation.id ?? "unknown"}" measurements must be an array.`);
    }
    const invalidMetrics = limitation.measurements.filter(
      name => typeof name !== "string" || !canonicalMetrics.has(name),
    );
    if (invalidMetrics.length > 0) {
      throw new TypeError(
        `Limitation "${limitation.id ?? "unknown"}" references unknown metric(s): ${invalidMetrics.join(", ")}.`,
      );
    }
  }

  const list = (entry.metrics ?? []).map((name, index) => {
    const baseDef = baseMetricDefinition(entry, name);
    const direction = toSemanticDirection(baseDef.direction);
    const sentinel = detectSentinel(entry, name);
    const censoredWhenSentinel = sentinel !== null && CENSORED_TIME_METRICS.has(name);
    const spec = stateFields?.[name];
    const wireType = Array.isArray(spec) ? String(spec[1]) : "double";
    const unit = baseDef.unit;
    let role = inferMetricRole(name, index, direction);
    if (entry.primary && (entry.id === "going-viral" || entry.id === "agent-adoption-verification")) {
      if (name === entry.primary) role = "primary";
      else if (role === "primary") role = "diagnostic";
    }
    if ((entry.template ?? entry.id) === "cross-model-convergence") {
      if (name === completionEstimand.metric) role = "primary";
      else if (role === "primary") role = "diagnostic";
    }
    const limitations = baseDef.limitations ?? [];
    return {
      id: name,
      name,
      label: baseDef.label,
      unit,
      direction,
      role,
      sentinel,
      censoredWhenSentinel,
      missingData: censoredWhenSentinel ? `right-censored-sentinel:${sentinel}` : baseDef.missingData,
      epistemicStatus: baseDef.epistemicStatus,
      observationInterval: baseDef.observationInterval,
      aggregation: baseDef.aggregation,
      population: baseDef.population,
      denominator: baseDef.denominator,
      version: baseDef.version,
      sourceMechanism: baseDef.sourceMechanism,
      dependencyGraphStatus,
      ...(baseDef.fidelity && { fidelity: baseDef.fidelity }),
      ...(baseDef.uncertainty && { uncertainty: baseDef.uncertainty }),
      ...(baseDef.comparisonCompatibility && { comparisonCompatibility: baseDef.comparisonCompatibility }),
      ...(Array.isArray(baseDef.dependsOn) && { dependsOn: baseDef.dependsOn }),
      ...(baseDef.dependencies && { dependencies: structuredClone(baseDef.dependencies) }),
      ...(baseDef.ratio && { ratio: structuredClone(baseDef.ratio) }),
      wireType,
      description: baseDef.description ?? `${baseDef.label} (${unit}, ${direction}${sentinel !== null ? `, ${censoredWhenSentinel ? "right-censored" : "unavailable"} when ${sentinel}` : ""})`,
      ...(limitations.length ? { limitations } : {}),
    };
  });
  if (list.length && !list.some(m => m.role === "primary")) {
    const candidate = list.find(m => m.direction !== "neutral" && !DIAGNOSTIC_CLOCK_METRICS.has(m.name)) ?? list[0];
    candidate.role = "primary";
  }
  return list;
}

/**
 * Report declared semantic differences without treating matching metadata as
 * evidence of numerical equivalence or an independently validated model.
 * @param {Partial<MetricMetadata>} a
 * @param {Partial<MetricMetadata>} b
 * @returns {string[]}
 */
export function metricSemanticMismatches(a, b) {
  /** @type {(keyof MetricMetadata)[]} */
  const fields = ["id", "unit", "direction", "population", "denominator", "observationInterval",
    "aggregation", "version", "epistemicStatus", "sentinel", "censoredWhenSentinel", "missingData", "sourceMechanism",
    "fidelity", "uncertainty", "comparisonCompatibility"];
  const mismatches = fields.flatMap(field => {
    const left = a[field], right = b[field];
    if (["fidelity", "uncertainty", "comparisonCompatibility"].includes(field) &&
        left === undefined && right === undefined) return [];
    const unknown = value => value === undefined || field !== "sentinel" && (value === null || value === "");
    if (unknown(left) || unknown(right)) {
      if (field === "dependsOn" && left === undefined && right === undefined) return [];
      return [`${a.name ?? a.id ?? "metric"} ${field} is not declared on ${unknown(left) && unknown(right) ?
        "either run" : unknown(left) ? "the first run" : "the second run"}`];
    }
    if (left === right) return [];
    if (Array.isArray(left) && Array.isArray(right) &&
        JSON.stringify([...left].sort()) === JSON.stringify([...right].sort())) return [];
    return [`${a.name ?? a.id ?? "metric"} ${field} "${String(left)}" vs "${String(right)}"`];
  });
  const graphA = a.dependencyGraphStatus ?? "unknown";
  const graphB = b.dependencyGraphStatus ?? "unknown";
  if (graphA !== "complete" || graphB !== "complete") {
    mismatches.push(`metric dependency graph is not known complete (first: ${graphA}; second: ${graphB})`);
  } else if (!Array.isArray(a.dependsOn) || !Array.isArray(b.dependsOn)) {
    mismatches.push("metric dependency graph is marked complete but a metric's dependencies are undeclared");
  } else if (JSON.stringify([...a.dependsOn].sort()) !== JSON.stringify([...b.dependsOn].sort())) {
    mismatches.push(`metric dependency graph edges differ (${JSON.stringify(a.dependsOn)} vs ${JSON.stringify(b.dependsOn)})`);
  }
  const typedEdges = dependencies => Object.keys(dependencies ?? {}).sort()
    .map(key => [key, Array.isArray(dependencies[key]) ? [...dependencies[key]].sort() : null]);
  if (JSON.stringify(typedEdges(a.dependencies)) !== JSON.stringify(typedEdges(b.dependencies)))
    mismatches.push("metric dependency graph typed edges differ");
  if (a.ratio?.numerator !== b.ratio?.numerator || a.ratio?.denominator !== b.ratio?.denominator)
    mismatches.push("metric dependency graph ratio operands differ");
  return mismatches;
}

/**
 * Normalize raw state observations for a metric, accounting for sentinels, missingness, and censoring.
 * @param {{ id: string }} entry
 * @param {Array<{ seed: number | string, state: Record<string, any> }>} samples
 * @param {MetricMetadata} meta
 * @param {ReadonlyArray<number | string>} [plannedSeeds]
 */
export function extractMetricSeries(entry, samples, meta, plannedSeeds) {
  assertContinuationReplication(entry.id, samples);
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
    const cleaned = raw === meta.sentinel ? null : studyMetricValue(entry, raw, meta.name);
    if (cleaned === null) {
      if (meta.censoredWhenSentinel) censoredCount++;
      else missingCount++;
      bySeed.set(seedKey, null);
      continue;
    }
    observed.push(cleaned);
    bySeed.set(seedKey, cleaned);
  }

  if (Array.isArray(plannedSeeds)) {
    for (const s of plannedSeeds) {
      const key = String(s);
      if (!bySeed.has(key)) {
        missingCount++;
        bySeed.set(key, null);
      }
    }
  }

  const totalCount = Array.isArray(plannedSeeds) ? Math.max(samples.length, plannedSeeds.length) : samples.length;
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
 * @param {ReadonlyArray<number | string>} [plannedSeeds]
 */
export function summarizeArmMetric(entry, arm, samples, meta, plannedSeeds) {
  const series = extractMetricSeries(entry, samples, meta, plannedSeeds);
  const xs = Float64Array.from(series.observed).sort();
  const n = xs.length;
  const meanVal = n > 0 ? series.observed.reduce((a, b) => a + b, 0) / n : null;
  let sd = null;
  if (n >= 2 && meanVal !== null) {
    const variance = series.observed.reduce((acc, x) => acc + (x - meanVal) ** 2, 0) / (n - 1);
    sd = Math.sqrt(variance);
  }
  const ci95 = n >= 2 ? bootstrapMeanCi95(series.observed, `arm:${entry.id}:${arm}:${meta.name}`) : null;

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
 * @param {{ seedKey?: string, draws?: number, descriptive?: boolean, adoption?: { report: any, candidate: string, reference: string } }} [options]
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
    const pair = options.adoption;
    const ci95 = pair ? adoptionEffect(pair.report, meta.name, pair.candidate, pair.reference)?.ci95 ?? null :
      (options.descriptive ? nPairs >= 4 && !missingPairs : nPairs >= 2) ? bootstrapMeanCi95(diffs, seedKey, draws) : null;
    const relativeDelta = delta !== null && refMean !== null && Math.abs(refMean) > 1e-12
      ? delta / Math.abs(refMean)
      : null;
    const standardizedEffect = delta !== null && sdDiff !== null && sdDiff > 1e-12
      ? delta / sdDiff
      : null;

    let directionallySupported = false;
    let directionallyRegressed = false;
    if (ci95 !== null && !options.descriptive && !pair) {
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
  if (!options.adoption && refObs.length >= 2 && candObs.length >= 2) {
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
  if (ci95 !== null && !options.descriptive) {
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
 *   limitations?: Array<Record<string, any>>,
 *   limitationDeclarationsKnown?: boolean,
 *   context?: Record<string, any>,
 *   preserveLegacyOutcomeSemantics?: boolean,
 *   separateEndpoints?: boolean,
 *   minPairedSeeds?: number
 * }} params
 */
export function evaluateScientificOutcome(params) {
  const scoped = limitation => Array.isArray(limitation.measurements) && limitationScope(limitation, params.context).applies;
  const hasScopedLimitations = params.metricsMeta.some(metric =>
    metric.limitations?.some(scoped)) || params.limitations?.some(scoped);
  const missingDeclarations = params.limitationDeclarationsKnown === false;
  if (!params.preserveLegacyOutcomeSemantics && (missingDeclarations || (hasScopedLimitations &&
      params.metricsMeta.some(metric => metric.dependencyGraphStatus !== "complete")))) {
    const primaryMetric = params.metricsMeta.find(metric =>
      metric.role === "primary" && metric.direction !== "neutral") ??
      params.metricsMeta.find(metric => metric.direction !== "neutral" && metric.role !== "cost") ??
      params.metricsMeta.find(metric => metric.direction !== "neutral") ??
      params.metricsMeta[0];
    const observedCounts = primaryMetric
      ? params.comparisons.map(comparison => comparison.metrics[primaryMetric.name]?.nPairs)
        .filter(count => Number.isInteger(count) && count >= 0)
      : [];
    return {
      decision: /** @type {ScientificDecision} */ ("abstain"),
      reason: missingDeclarations
        ? "The study did not declare its limitations; downstream limitations are unknown."
        : "A measurement-scoped limitation is present, but the metric dependency graph is unknown or incomplete; downstream affected metrics cannot be ruled out.",
      confidenceLevel: 0.95,
      primaryMetric: primaryMetric?.name ?? null,
      referenceArm: params.referenceArm,
      bestCandidateArm: null,
      minPairedSeedsRequired: params.minPairedSeeds ?? 4,
      observedPairedSeeds: observedCounts.length ? Math.max(...observedCounts) : null,
      guardrailViolations: [],
    };
  }
  if (!params.separateEndpoints) return evaluateEndpoint(params);
  const guardrails = params.metricsMeta.filter(m => m.role === "guardrail");
  const endpoints = params.metricsMeta.filter(m => m.role === "primary").map(metric =>
    evaluateEndpoint({ ...params, metricsMeta: [metric, ...guardrails] }));
  return {
    ...endpoints[0],
    decision: /** @type {ScientificDecision} */ ("abstain"),
    reason: `No composite winner. Separate endpoint decisions: ${endpoints.map(e => `${e.primaryMetric}: ${e.decision}`).join("; ")}. Inspect paired intervals and gates for the same arm.`,
    primaryMetric: null,
    referenceArm: params.referenceArm,
    bestCandidateArm: null,
    endpoints,
  };
}

/** @param {Parameters<typeof evaluateScientificOutcome>[0]} params */
function evaluateEndpoint({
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

  if (!primaryMeta || primaryMeta.direction === "neutral" || armNames.length < 2 || comparisons.length === 0) {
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

  const evaluated = comparisons.map(comp => {
    const contrastRef = comp.referenceArm ?? referenceArm;
    const primaryComp = comp.metrics[primaryMeta.name];
    const refSummary = armSummaries[contrastRef]?.[primaryMeta.name];
    const candSummary = armSummaries[comp.candidateArm]?.[primaryMeta.name];
    const pairMissingRate = primaryComp && primaryComp.sharedSeeds > 0
      ? primaryComp.missingPairs / primaryComp.sharedSeeds
      : 0;
    const refUnavailable = refSummary?.unavailableRate ?? 0;
    const candUnavailable = Math.max(candSummary?.unavailableRate ?? 0, refUnavailable === 0 ? pairMissingRate : 0);
    const nPairs = primaryComp?.nPairs ?? 0;

    /** @type {"valid" | "abstain" | "insufficient-evidence"} */
    let gateStatus = "valid";
    let gateReason = "";
    if (refUnavailable > 0.5 || candUnavailable > 0.5) {
      gateStatus = "abstain";
      const worstArm = candUnavailable >= refUnavailable ? comp.candidateArm : contrastRef;
      const worstRate = Math.max(refUnavailable, candUnavailable);
      gateReason = `Primary metric "${primaryMeta.name}" is missing or right-censored in ${(worstRate * 100).toFixed(0)}% of "${worstArm}" trials (>50% threshold).`;
    } else if (Math.abs(candUnavailable - refUnavailable) > 0.35) {
      gateStatus = "abstain";
      gateReason = `Differential missingness/censoring on "${primaryMeta.name}" between "${comp.candidateArm}" (${(candUnavailable * 100).toFixed(0)}%) and "${contrastRef}" (${(refUnavailable * 100).toFixed(0)}%) exceeds the 35% threshold.`;
    } else if (nPairs < minPairedSeeds) {
      gateStatus = "insufficient-evidence";
      gateReason = `Observed ${nPairs} matched seed pair(s) on primary metric "${primaryMeta.name}" for "${comp.candidateArm}" vs "${contrastRef}", fewer than the minimum ${minPairedSeeds} paired replications required to rule out seed noise.`;
    }

    /** @type {Array<Record<string, any>>} */
    const violations = [];
    /** @type {Array<Record<string, any>>} */
    const unassessableGuardrails = [];
    for (const g of guardrails) {
      const gComp = comp.metrics[g.name];
      const gRefSummary = armSummaries[contrastRef]?.[g.name];
      const gCandSummary = armSummaries[comp.candidateArm]?.[g.name];
      const gPairMissingRate = gComp && gComp.sharedSeeds > 0
        ? gComp.missingPairs / gComp.sharedSeeds
        : 0;
      const gRefUnavailable = gRefSummary?.unavailableRate ?? 0;
      const gCandUnavailable = Math.max(gCandSummary?.unavailableRate ?? 0, gRefUnavailable === 0 ? gPairMissingRate : 0);
      const gPairs = gComp?.nPairs ?? 0;
      const gHighMissing = gRefUnavailable > 0.5 || gCandUnavailable > 0.5;
      const gHighDiff = Math.abs(gCandUnavailable - gRefUnavailable) > 0.35;
      const gUnderpowered = gPairs < minPairedSeeds;

      if (gHighMissing || gHighDiff || gUnderpowered) {
        unassessableGuardrails.push({
          arm: comp.candidateArm,
          metric: g.name,
          status: gHighMissing || gHighDiff ? "abstain" : "insufficient-evidence",
          highMissingness: gHighMissing,
          unassessable: true,
          delta: gComp?.delta ?? null,
          ci95: gComp?.ci95 ?? null,
          reason: gHighMissing
            ? `Guardrail "${g.name}" missing/censored in ${(Math.max(gRefUnavailable, gCandUnavailable) * 100).toFixed(0)}% of trials (>50% threshold).`
            : gHighDiff
              ? `Guardrail "${g.name}" differential missingness (${(Math.abs(gCandUnavailable - gRefUnavailable) * 100).toFixed(0)}%) exceeds 35% threshold.`
              : `Guardrail "${g.name}" observed only ${gPairs}/${minPairedSeeds} paired seeds.`,
        });
      } else if (gComp?.directionallyRegressed) {
        violations.push({
          arm: comp.candidateArm,
          metric: g.name,
          status: "regressed",
          unassessable: false,
          delta: gComp.delta,
          ci95: gComp.ci95,
        });
      }
    }

    const orientedScore = primaryComp?.delta == null
      ? -Infinity
      : (primaryMeta.direction === "lower-is-better" ? -primaryComp.delta : primaryComp.delta);
    return {
      candidateArm: comp.candidateArm,
      referenceArm: contrastRef,
      primary: primaryComp,
      violations,
      unassessableGuardrails,
      orientedScore,
      gateStatus,
      gateReason,
    };
  });

  const validContrasts = evaluated.filter(e => e.gateStatus === "valid").sort((a, b) => b.orientedScore - a.orientedScore);
  const insufficientContrasts = evaluated.filter(e => e.gateStatus === "insufficient-evidence");
  const abstainedContrasts = evaluated.filter(e => e.gateStatus === "abstain");

  if (validContrasts.length === 0) {
    if (insufficientContrasts.length > 0) {
      const maxPairs = Math.max(0, ...insufficientContrasts.map(e => e.primary?.nPairs ?? 0));
      const top = insufficientContrasts[0];
      return {
        decision: /** @type {ScientificDecision} */ ("insufficient-evidence"),
        reason: top.gateReason,
        confidenceLevel: 0.95,
        primaryMetric: primaryMeta.name,
        referenceArm: top.referenceArm,
        bestCandidateArm: null,
        minPairedSeedsRequired: minPairedSeeds,
        observedPairedSeeds: maxPairs,
        guardrailViolations: [],
      };
    }
    const topAbstain = abstainedContrasts[0];
    return {
      decision: /** @type {ScientificDecision} */ ("abstain"),
      reason: topAbstain?.gateReason ?? `Primary metric "${primaryMeta.name}" exceeded missingness/censoring bounds.`,
      confidenceLevel: 0.95,
      primaryMetric: primaryMeta.name,
      referenceArm: topAbstain?.referenceArm ?? referenceArm,
      bestCandidateArm: null,
      minPairedSeedsRequired: minPairedSeeds,
      observedPairedSeeds: topAbstain?.primary?.nPairs ?? 0,
      guardrailViolations: [],
    };
  }

  const cleanSupported = validContrasts.filter(e =>
    e.primary?.directionallySupported && e.violations.length === 0 && e.unassessableGuardrails.length === 0,
  );

  if (cleanSupported.length > 0) {
    const winner = cleanSupported[0];
    const [lo, hi] = winner.primary.ci95 ?? [null, null];
    return {
      decision: /** @type {ScientificDecision} */ ("supported"),
      reason: `Candidate arm "${winner.candidateArm}" improved "${primaryMeta.name}" over "${winner.referenceArm}" by ${winner.primary.delta?.toFixed(3)} (95% paired CI [${lo?.toFixed(3)}, ${hi?.toFixed(3)}], n=${winner.primary.nPairs}) with no guardrail regressions.`,
      confidenceLevel: 0.95,
      primaryMetric: primaryMeta.name,
      referenceArm: winner.referenceArm,
      bestCandidateArm: winner.candidateArm,
      minPairedSeedsRequired: minPairedSeeds,
      observedPairedSeeds: winner.primary.nPairs,
      guardrailViolations: [],
    };
  }

  const supportedWithGuardrailTradeoff = validContrasts.filter(e => e.primary?.directionallySupported && e.violations.length > 0);
  if (supportedWithGuardrailTradeoff.length > 0) {
    const top = supportedWithGuardrailTradeoff[0];
    return {
      decision: /** @type {ScientificDecision} */ ("inconclusive"),
      reason: `Candidate arm "${top.candidateArm}" improved "${primaryMeta.name}" over "${top.referenceArm}", but regressed guardrail metric(s): ${top.violations.map(v => v.metric).join(", ")}.`,
      confidenceLevel: 0.95,
      primaryMetric: primaryMeta.name,
      referenceArm: top.referenceArm,
      bestCandidateArm: null,
      minPairedSeedsRequired: minPairedSeeds,
      observedPairedSeeds: top.primary.nPairs,
      guardrailViolations: [...top.violations, ...top.unassessableGuardrails],
    };
  }

  const supportedWithUnassessableGuardrail = validContrasts.filter(e =>
    e.primary?.directionallySupported && e.unassessableGuardrails.length > 0,
  );
  if (supportedWithUnassessableGuardrail.length > 0) {
    const top = supportedWithUnassessableGuardrail[0];
    const hasHighMissing = top.unassessableGuardrails.some(g => g.highMissingness);
    const hasOtherValidNonSupported = validContrasts.some(e => !e.primary?.directionallySupported);
    const downgradedDecision = hasHighMissing && !hasOtherValidNonSupported
      ? /** @type {ScientificDecision} */ ("abstain")
      : /** @type {ScientificDecision} */ ("inconclusive");
    return {
      decision: downgradedDecision,
      reason: `Candidate arm "${top.candidateArm}" improved "${primaryMeta.name}" over "${top.referenceArm}", but guardrail metric(s) could not be assessed (${top.unassessableGuardrails.map(g => `${g.metric}: ${g.reason}`).join("; ")}).`,
      confidenceLevel: 0.95,
      primaryMetric: primaryMeta.name,
      referenceArm: top.referenceArm,
      bestCandidateArm: null,
      minPairedSeedsRequired: minPairedSeeds,
      observedPairedSeeds: top.primary.nPairs,
      guardrailViolations: [...top.unassessableGuardrails],
    };
  }

  const allRegressed = validContrasts.length === evaluated.length && validContrasts.every(e =>
    e.primary?.directionallyRegressed || (e.violations.length > 0 && e.orientedScore < 0),
  );
  if (allRegressed) {
    const best = validContrasts[0];
    return {
      decision: /** @type {ScientificDecision} */ ("rejected"),
      reason: `All candidate arm(s) regressed on primary metric "${primaryMeta.name}" or violated guardrails without primary benefit relative to "${best.referenceArm}".`,
      confidenceLevel: 0.95,
      primaryMetric: primaryMeta.name,
      referenceArm: best.referenceArm,
      bestCandidateArm: null,
      minPairedSeedsRequired: minPairedSeeds,
      observedPairedSeeds: best.primary?.nPairs ?? 0,
      guardrailViolations: validContrasts.flatMap(e => e.violations),
    };
  }

  const best = validContrasts[0];
  const [lo, hi] = best?.primary?.ci95 ?? [null, null];
  return {
    decision: /** @type {ScientificDecision} */ ("inconclusive"),
    reason: `95% paired bootstrap CI [${lo?.toFixed(3) ?? "null"}, ${hi?.toFixed(3) ?? "null"}] on "${primaryMeta.name}" straddles zero across ${best?.primary?.nPairs ?? 0} matched seeds; effect is indistinguishable from zero at alpha=0.05.`,
    confidenceLevel: 0.95,
    primaryMetric: primaryMeta.name,
    referenceArm: best?.referenceArm ?? referenceArm,
    bestCandidateArm: null,
    minPairedSeedsRequired: minPairedSeeds,
    observedPairedSeeds: best?.primary?.nPairs ?? 0,
    guardrailViolations: validContrasts.flatMap(e => e.violations),
  };
}

function factorialLevel(config, factor) {
  if (Number.isInteger(factor.bit) && typeof config?.mask === "number") {
    return (config.mask & (1 << factor.bit)) === 0 ? factor.low : factor.high;
  }
  if (typeof factor.field === "string") {
    const value = config?.[factor.field];
    return value === factor.low || value === factor.high ? value : null;
  }
  return null;
}

function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function factorialMetricValue(row, metric, entryLike) {
  const value = studyMetricValue(entryLike, row?.state?.[metric], metric);
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function logGamma(z) {
  const coeff = [
    676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012,
    9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  const w = z - 1;
  let x = 0.99999999999980993;
  for (let i = 0; i < coeff.length; i++) x += coeff[i] / (w + i + 1);
  const t = w + coeff.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (w + 0.5) * Math.log(t) - t + Math.log(x);
}

function betaContinuedFraction(a, b, x) {
  const eps = 3e-12;
  const fpMin = 1e-30;
  const qab = a + b, qap = a + 1, qam = a - 1;
  let c = 1;
  let d = 1 - qab * x / qap;
  if (Math.abs(d) < fpMin) d = fpMin;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 200; m++) {
    const m2 = 2 * m;
    let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    h *= d * c;
    aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < eps) break;
  }
  return h;
}

function regularizedIncompleteBeta(a, b, x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) return bt * betaContinuedFraction(a, b, x) / a;
  return 1 - bt * betaContinuedFraction(b, a, 1 - x) / b;
}

/**
 * Exact two-sided Student-t p-value for statistic `tStat` with `df` degrees of freedom.
 * @param {number} tStat
 * @param {number} df
 */
export function studentTTwoSidedP(tStat, df) {
  if (!Number.isFinite(df) || df < 1) return null;
  if (!Number.isFinite(tStat)) return 0;
  if (tStat === 0) return 1;
  const x = df / (df + tStat * tStat);
  return Math.max(0, Math.min(1, regularizedIncompleteBeta(df / 2, 0.5, x)));
}

/**
 * Two-sided paired Student-t test on independent seed-level effect contrasts.
 * @param {readonly number[]} values
 */
function pairedTTest(values) {
  const n = values.length;
  if (n < 2) return { se: null, tStat: null, pValue: null };
  const avg = mean(values);
  const variance = values.reduce((acc, v) => acc + (v - avg) ** 2, 0) / (n - 1);
  const se = Math.sqrt(variance / n);
  if (se === 0) {
    return { se: 0, tStat: Math.abs(avg) > 1e-12 ? Infinity : 0, pValue: Math.abs(avg) > 1e-12 ? 0 : 1 };
  }
  const tStat = avg / se;
  return { se, tStat, pValue: studentTTwoSidedP(tStat, n - 1) };
}

/**
 * Apply Benjamini-Hochberg FDR q-values and Holm-Bonferroni FWER adjusted p-values
 * in place across a family of factorial effect objects.
 * @param {Array<Record<string, any>>} family
 */
export function applyMultipleTestingAdjustments(family) {
  const indexed = family
    .map((item, idx) => ({ idx, p: item.pValue }))
    .filter(entry => typeof entry.p === "number" && Number.isFinite(entry.p));
  const m = indexed.length;
  for (const item of family) {
    item.bhQValue = null;
    item.holmPValue = null;
    item.statisticallySupported = false;
    item.fwerSupported = false;
  }
  if (!m) return;
  indexed.sort((a, b) => a.p - b.p || a.idx - b.idx);

  // Benjamini-Hochberg step-up q-values (monotone non-decreasing in sorted p)
  const bh = new Array(m);
  let minQ = 1;
  for (let i = m - 1; i >= 0; i--) {
    const rawQ = (indexed[i].p * m) / (i + 1);
    minQ = Math.min(minQ, rawQ);
    bh[i] = Math.min(1, Math.max(0, minQ));
  }

  // Holm-Bonferroni step-down FWER p-values (monotone non-decreasing in sorted p)
  const holm = new Array(m);
  let maxP = 0;
  for (let i = 0; i < m; i++) {
    const rawP = indexed[i].p * (m - i);
    maxP = Math.max(maxP, rawP);
    holm[i] = Math.min(1, Math.max(0, maxP));
  }

  for (let i = 0; i < m; i++) {
    const item = family[indexed[i].idx];
    item.bhQValue = bh[i];
    item.holmPValue = holm[i];
    const ci = item.ci95;
    const ciExcludesZero = Array.isArray(ci) && (ci[0] > 0 || ci[1] < 0);
    item.statisticallySupported = bh[i] < 0.05 && ciExcludesZero;
    item.fwerSupported = holm[i] < 0.05 && ciExcludesZero;
  }
}

/**
 * Estimate paired factorial main effects and two-factor difference-in-differences.
 * Each seed contributes one estimate after averaging over the other factor cells.
 * Applies Benjamini-Hochberg FDR, Holm-Bonferroni FWER, and censoring diagnostics.
 * @param {any} factorial
 * @param {Array<{ arm: string, seed: number | string, config?: Record<string, any>, state: Record<string, any> }>} trials
 * @param {Array<number | string>} seeds
 * @param {Record<string, any>} entryLike
 * @param {string} seedKey
 */
function estimateFactorialEffects(factorial, trials, seeds, entryLike, seedKey) {
  const factors = factorial?.factors;
  const metrics = factorial?.metrics;
  if (!Array.isArray(factors) || factors.length < 2 || factors.length > 10 ||
      !Array.isArray(metrics) || metrics.length === 0) {
    return { status: "invalid-design", reason: "Factorial metadata requires 2 to 10 factors and at least one metric." };
  }

  const levelsByFactor = factors.map(factor => [factor.low, factor.high]);
  if (new Set(factors.map(factor => factor?.id)).size !== factors.length ||
      factors.some((factor, index) =>
    typeof factor?.id !== "string" || factor.id.length === 0 ||
    factor.low === undefined || factor.high === undefined || factor.low === factor.high ||
    (factor.bit !== undefined && (!Number.isInteger(factor.bit) || factor.bit < 0 || factor.bit > 31)) ||
    !levelsByFactor[index].every(level => ["string", "number", "boolean"].includes(typeof level)),
  )) {
    return { status: "invalid-design", reason: "Every factor must declare a unique ID, two distinct scalar levels and a valid configuration field or bit." };
  }

  const cells = new Map();
  for (const row of trials) {
    const values = factors.map(factor => factorialLevel(row.config, factor));
    if (values.some(value => value === null)) {
      return { status: "invalid-design", reason: "A trial configuration does not expose all declared factorial levels." };
    }
    const key = JSON.stringify([row.seed, ...values]);
    if (cells.has(key)) {
      return { status: "invalid-design", reason: "Duplicate seed-by-factor cells prevent paired factorial estimation." };
    }
    cells.set(key, row);
  }

  const lookup = (seed, values) => cells.get(JSON.stringify([seed, ...values]));
  const metricValue = (row, metric) => row ? factorialMetricValue(row, metric, entryLike) : null;
  const isRowCensored = (row, metric) => Boolean(row && row.state && row.state[metric] !== undefined && metricValue(row, metric) === null);
  const nFactors = factors.length;
  const mainFamilySize = metrics.length * nFactors;
  const interactionFamilySize = metrics.length * ((nFactors * (nFactors - 1)) / 2);
  const mainEffects = [];
  const interactions = [];

  for (const metric of metrics) {
    for (let factorIndex = 0; factorIndex < nFactors; factorIndex++) {
      const factor = factors[factorIndex];
      const otherIndices = factors.map((_, i) => i).filter(i => i !== factorIndex);
      const blocksPerSeed = 1 << otherIndices.length;
      const seedEffects = [];
      let completeBlocks = 0;
      let censoredBlocks = 0;
      for (const seed of seeds) {
        const contrasts = [];
        for (let block = 0; block < blocksPerSeed; block++) {
          const lowValues = factors.map((f, i) => i === factorIndex ? f.low :
            (block & (1 << otherIndices.indexOf(i))) === 0 ? f.low : f.high);
          const highValues = [...lowValues];
          highValues[factorIndex] = factor.high;
          const lowRow = lookup(seed, lowValues);
          const highRow = lookup(seed, highValues);
          const low = metricValue(lowRow, metric);
          const high = metricValue(highRow, metric);
          if (low === null || high === null) {
            if (isRowCensored(lowRow, metric) || isRowCensored(highRow, metric)) censoredBlocks++;
            continue;
          }
          contrasts.push(high - low);
          completeBlocks++;
        }
        if (contrasts.length === blocksPerSeed) seedEffects.push(mean(contrasts));
      }
      const totalBlocks = blocksPerSeed * seeds.length;
      const estimate = seedEffects.length ? mean(seedEffects) : null;
      const tTest = pairedTTest(seedEffects);
      const simDraws = Math.max(2000, Math.min(8000, mainFamilySize * 40));
      mainEffects.push({
        factorId: factor.id,
        factorName: factor.name ?? factor.id,
        low: factor.low,
        high: factor.high,
        metric,
        estimate,
        se: tTest.se,
        tStat: tTest.tStat,
        pValue: tTest.pValue,
        bhQValue: /** @type {number | null} */ (null),
        holmPValue: /** @type {number | null} */ (null),
        statisticallySupported: false,
        fwerSupported: false,
        ci95: bootstrapMeanCi95(seedEffects, `${seedKey}:main:${factor.id}:${metric}`),
        simultaneousCi95: bootstrapMeanCi95(
          seedEffects,
          `${seedKey}:main-sim:${factor.id}:${metric}`,
          simDraws,
          0.05 / Math.max(1, mainFamilySize),
        ),
        nSeeds: seedEffects.length,
        completeBlocks,
        missingBlocks: totalBlocks - completeBlocks,
        censoredBlocks,
        censoringShare: totalBlocks > 0 ? censoredBlocks / totalBlocks : 0,
      });
    }

    for (let first = 0; first < nFactors; first++) {
      for (let second = first + 1; second < nFactors; second++) {
        const left = factors[first], right = factors[second];
        const otherIndices = factors.map((_, i) => i).filter(i => i !== first && i !== second);
        const blocksPerSeed = 1 << otherIndices.length;
        const seedEffects = [];
        let completeBlocks = 0;
        let censoredBlocks = 0;
        for (const seed of seeds) {
          const contrasts = [];
          for (let block = 0; block < blocksPerSeed; block++) {
            const values = factors.map((factor, i) => {
              if (i === first || i === second) return factor.low;
              return (block & (1 << otherIndices.indexOf(i))) === 0 ? factor.low : factor.high;
            });
            const llRow = lookup(seed, values);
            values[first] = left.high;
            const hlRow = lookup(seed, values);
            values[second] = right.high;
            const hhRow = lookup(seed, values);
            values[first] = left.low;
            const lhRow = lookup(seed, values);
            const ll = metricValue(llRow, metric);
            const hl = metricValue(hlRow, metric);
            const hh = metricValue(hhRow, metric);
            const lh = metricValue(lhRow, metric);
            if ([ll, hl, hh, lh].some(value => value === null)) {
              if ([llRow, hlRow, hhRow, lhRow].some(r => isRowCensored(r, metric))) censoredBlocks++;
              continue;
            }
            contrasts.push(hh - hl - lh + ll);
            completeBlocks++;
          }
          if (contrasts.length === blocksPerSeed) seedEffects.push(mean(contrasts));
        }
        const totalBlocks = blocksPerSeed * seeds.length;
        const tTest = pairedTTest(seedEffects);
        const simDraws = Math.max(2000, Math.min(8000, interactionFamilySize * 20));
        interactions.push({
          factorIds: [left.id, right.id],
          factorNames: [left.name ?? left.id, right.name ?? right.id],
          metric,
          estimand: "high-high minus high-low minus low-high plus low-low",
          estimate: seedEffects.length ? mean(seedEffects) : null,
          se: tTest.se,
          tStat: tTest.tStat,
          pValue: tTest.pValue,
          bhQValue: /** @type {number | null} */ (null),
          holmPValue: /** @type {number | null} */ (null),
          statisticallySupported: false,
          fwerSupported: false,
          ci95: bootstrapMeanCi95(seedEffects, `${seedKey}:interaction:${left.id}:${right.id}:${metric}`),
          simultaneousCi95: bootstrapMeanCi95(
            seedEffects,
            `${seedKey}:interaction-sim:${left.id}:${right.id}:${metric}`,
            simDraws,
            0.05 / Math.max(1, interactionFamilySize),
          ),
          nSeeds: seedEffects.length,
          completeBlocks,
          missingBlocks: totalBlocks - completeBlocks,
          censoredBlocks,
          censoringShare: totalBlocks > 0 ? censoredBlocks / totalBlocks : 0,
        });
      }
    }
  }

  applyMultipleTestingAdjustments(mainEffects);
  applyMultipleTestingAdjustments(interactions);

  const allEffects = [...mainEffects, ...interactions];
  const anyEstimated = allEffects.some(effect => effect.nSeeds >= 2 && effect.estimate !== null);
  const allEstimated = allEffects.every(effect => effect.nSeeds >= 2 && effect.estimate !== null);
  return {
    status: allEstimated
      ? "estimated"
      : (anyEstimated && allEffects.some(e => e.censoredBlocks > 0)
        ? "partially-censored"
        : "insufficient-complete-blocks"),
    estimand: "paired high-minus-low effect averaged over all other factor combinations",
    interactionEstimand: "paired high-high minus high-low minus low-high plus low-low, averaged over other factors",
    intervalMethod: factorial.intervalMethod ?? "paired-percentile-bootstrap-1000",
    multiplicity: {
      method: "benjamini-hochberg-fdr+holm-bonferroni-fwer",
      alpha: 0.05,
      mainFamilySize: mainEffects.length,
      interactionFamilySize: interactions.length,
      supportedMainEffectsFdr: mainEffects.filter(e => e.statisticallySupported).length,
      supportedMainEffectsFwer: mainEffects.filter(e => e.fwerSupported).length,
      supportedInteractionsFdr: interactions.filter(e => e.statisticallySupported).length,
      supportedInteractionsFwer: interactions.filter(e => e.fwerSupported).length,
      partiallyCensoredEffects: allEffects.filter(e => e.censoredBlocks > 0).length,
    },
    factors: factors.map(({ id, name, low, high }) => ({ id, name: name ?? id, low, high })),
    metrics: [...metrics],
    mainEffects,
    interactions,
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
 *   metricDependencyGraphVersion?: number,
 *   context?: Record<string, any>,
 *   evidence?: Record<string, boolean | boolean[]>,
 *   executionStatus: string,
 *   armNames: string[],
 *   seeds: Array<number | string>,
 *   referenceArm: string,
 *   metricsMeta: MetricMetadata[],
 *   limitations?: Array<Record<string, any>>,
 *   limitationDeclarationsKnown?: boolean,
 *   preserveLegacyOutcomeSemantics?: boolean,
 *   factorial?: Record<string, any>,
 *   trials: Array<{ arm: string, seed: number | string, config?: Record<string, any>, position?: { step: number, time?: number }, state: Record<string, any> }>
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
    metricsMeta: declaredMetrics,
    limitations = [],
    limitationDeclarationsKnown,
    preserveLegacyOutcomeSemantics = false,
    factorial = null,
    trials,
  } = input;

  assertContinuationReplication(templateId || studyId, trials);
  const adoption = templateId === "agent-adoption-verification" ? adoptionReport(trials, seeds, armNames) : null;
  // Earlier replay manifests include the production endpoints with missing sentinels.
  const metricsMeta = adoption?.panel === "review-ready" ? reviewReadyMetrics.flatMap(name =>
    declaredMetrics.filter(m => m.name === name).map(m => ({ ...m,
      role: /** @type {MetricRole} */ (name === "verdicts" ? "primary" : "diagnostic") }))) : declaredMetrics;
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
      const series = extractMetricSeries(entryLike, samples, meta, seeds);
      seriesByArmMetric[arm][meta.name] = series.bySeed;
      armSummaries[arm][meta.name] = summarizeArmMetric(entryLike, arm, samples, meta, seeds);
      if (adoption) armSummaries[arm][meta.name].ci95 = "metrics" in adoption
        ? adoption.metrics[meta.name]?.arms?.[arm]?.ci95 ?? null : null;
    }
  }

  const grouped = templateId === "going-viral" ? scenarioReferences(armNames, effectiveRef) : null;
  const referenceFor = arm => grouped?.get(arm.split("/")[0]) ?? effectiveRef;
  const comparisons = armNames
    .filter(arm => arm !== referenceFor(arm))
    .map(candidateArm => {
      const referenceArm = referenceFor(candidateArm);
      /** @type {Record<string, ReturnType<typeof compareMetricSeries>>} */
      const metrics = {};
      for (const meta of metricsMeta) {
        const refMap = seriesByArmMetric[referenceArm]?.[meta.name] ?? new Map();
        const candMap = seriesByArmMetric[candidateArm]?.[meta.name] ?? new Map();
        const comparison = compareMetricSeries(refMap, candMap, meta, {
          seedKey: `pair:${templateId || studyId}:${referenceArm}:${candidateArm}:${meta.name}`,
          adoption: adoption ? { report: adoption, candidate: candidateArm, reference: referenceArm } : undefined,
        });
        metrics[meta.name] = meta.limitations?.length
          ? { ...comparison, limitations: meta.limitations }
          : comparison;
      }
      return {
        referenceArm,
        candidateArm,
        metrics,
      };
    });

  const primaryMetric = templateId === "cross-model-convergence" ? completionEstimand.metric : metricsMeta[0]?.name ?? null;
  let outcome = adoption
    ? {
      decision: /** @type {ScientificDecision} */ ("abstain"),
      reason: adoption.headline, confidenceLevel: 0.95, primaryMetric,
      referenceArm: effectiveRef, bestCandidateArm: null, minPairedSeedsRequired: 4,
      observedPairedSeeds: "metrics" in adoption ? Math.min(...Object.values(adoption.metrics[primaryMetric].effects)
        .map(effect => effect.nPairs)) : 0, guardrailViolations: [],
    }
    : versionMismatchCount > 0
    ? {
      decision: /** @type {ScientificDecision} */ ("abstain"),
      reason: `Detected ${versionMismatchCount} trial(s) with mismatched measurementVersion (expected v${measurementVersion}).`,
      confidenceLevel: 0.95,
      primaryMetric,
      referenceArm: effectiveRef,
      bestCandidateArm: null,
      minPairedSeedsRequired: 4,
      observedPairedSeeds: 0,
      guardrailViolations: [],
    }
    : grouped?.size > 1
      ? {
        decision: /** @type {ScientificDecision} */ ("abstain"),
        reason: "Separate scenarios. Inspect each policy against its own scenario reference and check gate passes; no pooled winner.",
        confidenceLevel: 0.95,
        primaryMetric: null,
        referenceArm: effectiveRef,
        bestCandidateArm: null,
        minPairedSeedsRequired: 4,
        observedPairedSeeds: seeds.length,
        guardrailViolations: [],
        endpoints: [],
      }
    : factorial
      ? {
        decision: /** @type {ScientificDecision} */ ("abstain"),
        reason: "Factorial contrasts describe this synthetic model's response only; empirical predictive validity and causal intervention effects are unestablished.",
        confidenceLevel: 0.95,
        primaryMetric,
        referenceArm: effectiveRef,
        bestCandidateArm: null,
        minPairedSeedsRequired: 4,
        observedPairedSeeds: seeds.length,
        guardrailViolations: [],
      }
    : evaluateScientificOutcome({
      separateEndpoints: templateId === "going-viral" && measurementVersion >= 2,
      executionStatus,
      armNames,
      referenceArm: effectiveRef,
      metricsMeta,
      armSummaries,
      comparisons,
      limitations,
      context: { measurementVersion, ...input.context },
      preserveLegacyOutcomeSemantics,
    });

  if (!preserveLegacyOutcomeSemantics && limitationDeclarationsKnown === false) {
    outcome = { ...outcome, decision: "abstain", bestCandidateArm: null,
      reason: "The study did not declare its limitations; downstream limitations are unknown." };
  }

  const factorialEffects = factorial
    ? estimateFactorialEffects(factorial, trials, seeds, entryLike, `${templateId || studyId}:factorial`)
    : null;

  if (templateId === "developer-supervision-saturation" && factorialEffects && !versionMismatchCount) {
    const low = trials.filter(r => r.config?.supervisionCapacity === 1 && r.config.coordinationTooling === 0);
    const exposed = low.filter(r => r.state.exposedSupervisors > 0);
    const exercised = exposed.filter(r => r.state.reconstructionHours > 0);
    const outcomeEffect = factorialEffects.mainEffects?.filter(e => e.metric === "merges") ?? [];
    if (trials.length !== armNames.length * seeds.length || factorialEffects.status === "invalid-design" ||
        armNames.length !== 4 || low.length !== seeds.length) {
      outcome.reason = "Incomplete supervision factorial: all four matched cells are required.";
    } else if (!exposed.length) {
      outcome.reason = "Insufficient treatment exposure: no low-capacity supervisor exceeded capacity.";
    } else if (!exercised.length) {
      outcome.reason = "Disconnected mechanism: overload was observed but no context reconstruction consumed attention.";
    } else if (exercised.length < outcome.minPairedSeedsRequired) {
      outcome.decision = "insufficient-evidence";
      outcome.reason = `Insufficient power: ${exercised.length} exposed seed blocks with intervention, minimum ${outcome.minPairedSeedsRequired}.`;
    } else {
      const label = outcomeEffect.some(e => e.fwerSupported) ? "A merge main effect survived multiplicity correction" :
        "Merge main effects are inconclusive after multiplicity correction";
      outcome.reason = `${label}. Reconstruction consumed attention in ${exercised.length}/${seeds.length} baseline blocks. ` +
        "Inspect paired factorial intervals and interaction; no empirical winner.";
    }
  }

  const current = input.metricDependencyGraphVersion >= 3;
  const statisticalDecision = current && outcome.decision === "abstain" && !adoption &&
    !versionMismatchCount && !(grouped?.size > 1) && !factorial
    ? evaluateScientificOutcome({
      executionStatus, armNames, referenceArm: effectiveRef, metricsMeta, armSummaries, comparisons,
      separateEndpoints: templateId === "going-viral" && measurementVersion >= 2,
      preserveLegacyOutcomeSemantics: true,
    }) : outcome;
  const qualification = current ? studyQualification({
    templateId, metricsMeta, limitations, limitationDeclarationsKnown, measurementVersion,
    metricDependencyGraphVersion: input.metricDependencyGraphVersion,
  }, { executionStatus, decision: statisticalDecision, adoption, context: input.context, evidence: input.evidence }) : null;
  const decisionMetrics = new Set(metricsMeta.filter(m => m.role === "guardrail" || m.role === "primary").map(m => m.name));
  if (!preserveLegacyOutcomeSemantics && qualification && qualification.dependencyGraph.status !== "complete" &&
      (qualification.dependencyGraph.coverage === "invalid" || limitations.some(item => Array.isArray(item.measurements))) &&
      outcome.decision !== "abstain") {
    outcome = { ...outcome, decision: "abstain", bestCandidateArm: null,
      reason: "The metric dependency graph is unknown or incomplete; recorded coverage cannot support this claim." };
  }
  if (!preserveLegacyOutcomeSemantics && qualification?.lostLimitations.some(({ metric }) =>
    decisionMetrics.has(metric) || metric === outcome.primaryMetric)) {
    outcome = { ...outcome, decision: "abstain", bestCandidateArm: null,
      reason: "Recorded limitations are missing from aggregated metric evidence." };
  }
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
    ...(qualification && { qualification }),
    ...(adoption && { adoption }),
    ...(templateId === "cross-model-convergence" && { convergence: convergenceReport(trials, seeds, measurementVersion) }),
    ...(templateId === "going-viral" && { gameplay: versionMismatchCount ? null : gradeStrategies(trials, armNames, seeds) }),
    ...(limitations.length ? { limitations } : {}),
    ...(factorialEffects ? { factorialEffects } : {}),
  };
}

/**
 * Tailor a structured explanation of study results for `player`, `developer`, or `researcher`.
 * @param {ReturnType<typeof reduceStudyResults> & {
 *   recordedOutcomeStatus?: "recorded" | "unknown",
 *   recordedScientificOutcome?: { decision: string } | null,
 *   recordedOutcomeMatchesReplay?: boolean | null,
 *   completenessQualifiedOutcome?: { decision: string } | null
 * }} summary
 * @param {{ audience?: "player" | "developer" | "researcher", runId?: string | null }} [options]
 */
export function explainStudyResults(summary, { audience = "researcher", runId = null } = {}) {
  const outcome = summary.scientificOutcome;
  const endpoints = "endpoints" in outcome ? summary.metrics.filter(m => m.role === "primary") : null;
  const primary = endpoints ? null : summary.metrics.find(m => m.name === outcome.primaryMetric) ?? summary.metrics[0];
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
  const modelLimitations = summary.limitations ?? [];

  let headline = `${summary.title}: ${outcome.decision.toUpperCase()} — ${outcome.reason}`;
  /** @type {string[]} */
  const takeaways = [];
  /** @type {string[]} */
  const caveats = [
    "Simulated RepoTown trials evaluate mechanism trade-offs on matched synthetic seeds, not empirical production forecasts.",
  ];
  if (summary.recordedOutcomeStatus === "unknown") {
    caveats.push("No scientific decision was present in the saved pre-v2 results artifact; the recorded historical decision is unknown.");
  } else if (summary.recordedOutcomeStatus === "recorded") {
    caveats.push(
      `Saved pre-v2 decision: ${summary.recordedScientificOutcome?.decision ?? "unknown"}; ` +
      `current completeness-qualified replay: ${summary.completenessQualifiedOutcome?.decision ?? "unavailable"}.`,
    );
  }
  if (summary.interpretation) caveats.push(summary.interpretation);
  if (censoredMetrics.length) {
    caveats.push(`Right-censored observations occurred on: ${censoredMetrics.join(", ")} (read conditional means alongside event counts).`);
  }
  if (missingMetrics.length) {
    caveats.push(`Unavailable/sentinel measurements omitted on: ${missingMetrics.join(", ")}.`);
  }
  for (const limitation of modelLimitations) {
    const scope = limitation.measurements?.length ? ` [measurements: ${limitation.measurements.join(", ")}]` : "";
    caveats.push(`${limitation.classification}: ${limitation.quantity}${scope} — ${limitation.basis}`);
  }

  if (summary.adoption) {
    const report = summary.adoption;
    headline = `${summary.title}: ${report.headline}`;
    if ("metrics" in report) {
      const replay = report.panel === "review-ready";
      const { A, B, C, E } = report.treatments;
      takeaways.push(`${A.reviewEffort} vs ${C.reviewEffort} (${C.minutes} min/unit setting), ${A.reviewers} vs ${E.reviewers} peers, ${E.staffing}. ` +
        (replay ? "Identical revisions; no adoption effect." : `Manual vs ${B.delegation}; ${B.policy}, ${B.strategy}, ${B.workTransition.mode}.`));
      for (const key of replay ? ["C-A", "G-E", "E-A", "G-C"] : ["B-A", "D-C", "F-E", "H-G", "F-B", "E-A", "C-A", "D-B"]) {
        const effect = report.metrics[replay ? "verdicts" : "cleanMerges"].effects[key];
        const interval = effect.ci95?.map(v => v.toFixed(2)).join(", ") ?? "unavailable";
        takeaways.push(`${key}: ${replay ? "verdicts" : "clean merges"} ${effect.delta?.toFixed(2) ?? "unavailable"} (95% CI ${interval}; ${effect.nPairs} pairs).`);
      }
      caveats.push("Use the adoption report for assigned effort, realized inspection, escape denominators and three-way interaction. No simultaneous significance claim.");
      if (!replay) caveats.push("Open defects are censored. Escapes per introduction through cutoff are not eventual risks. Modeled labor is not a cash saving.");
    }
  } else if (summary.convergence) {
    headline = `${summary.title}: ${summary.convergence.headline}`;
    if ("diagnostics" in summary.convergence && summary.convergence.diagnostics) {
      const { diagnostics, reversals } = summary.convergence;
      for (const { reference, candidate, metric, contrast, from, to } of reversals)
        takeaways.push(`Reversal on ${metric} (${contrast}): ${reference} favors ${from}, ${candidate} favors ${to}.`);
      const format = effect => effect.delta == null ? "unavailable" :
        `${effect.delta.toFixed(3)} (${effect.ci95 ? `95% CI ${effect.ci95.map(x => x.toFixed(3)).join(" to ")}` : "insufficient seeds"})`;
      for (const [model, effect] of Object.entries(diagnostics.fixedStaffingAtHighIntake)) {
        const choice = diagnostics.fixedIntakeVsStaffing[model];
        takeaways.push(`Fixed ${model}: extra reviewers at high intake (D-B) changed completed reviews by ${format(effect)}. Intake vs staffing (B-C): ${choice.preferred ? `favors ${choice.preferred}` : choice.decision}.`);
      }
      const access = diagnostics.nativeAccessAtBaselineStaffing;
      if (diagnostics.reviewerService) {
        const { armD: d, noTransit, interpretation } = diagnostics.reviewerService;
        takeaways.push(`Arm D: ${d.occupiedHours.toFixed(3)} occupied reviewer-hours included ${d.travelHours.toFixed(3)} travel, ${d.preparationHours.toFixed(3)} preparation and ${d.inspectionHours.toFixed(3)} inspection. Unexplained: ${d.residualHours.toFixed(3)} hours. Removing transit changed completions by ${format(noTransit)}.`);
        caveats.push(interpretation);
      }
      takeaways.push(`Separate native adoption bundle (B-A): ready obligations ${format(access.readyObligations)}, author idle hours ${format(access.authorIdleHours)}, competing-assignment request-hours ${format(access.competingAssignmentHours)}.`);
      takeaways.push(`Native clean-merge interaction with staffing: ${format(diagnostics.nativeCleanMergeInteraction)}.`);
      caveats.push(diagnostics.interpretation);
    }
  } else if (endpoints) {
    for (const comparison of summary.comparisons) {
      const effects = endpoints.map(({ name }) => {
        const m = comparison.metrics[name];
        const percent = m.unit === "fraction";
        const format = (/** @type {number} */ v) => percent ? (100 * v).toFixed(2) : v.toFixed(4);
        const interval = m.ci95?.map(format).join(", ") ?? "unavailable";
        return `${m.label}: ${m.delta == null ? "unavailable" : format(m.delta)} ${percent ? "percentage points" : m.unit} (95% CI [${interval}], n=${m.nPairs})`;
      });
      takeaways.push(`${comparison.candidateArm} - ${comparison.referenceArm}: ${effects.join("; ")}.`);
    }
  } else if (audience === "player") {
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
    if (summary.factorialEffects?.multiplicity) {
      const m = summary.factorialEffects.multiplicity;
      takeaways.push(
        `Factorial multiplicity (${m.method}, alpha=${m.alpha}): ${m.supportedMainEffectsFdr}/${m.mainFamilySize} main effects and ${m.supportedInteractionsFdr}/${m.interactionFamilySize} two-factor interactions supported after BH-FDR (${m.supportedMainEffectsFwer} main, ${m.supportedInteractionsFwer} interactions after Holm-Bonferroni FWER).`,
      );
      if (m.partiallyCensoredEffects > 0) {
        caveats.push(`Factorial censoring: ${m.partiallyCensoredEffects} factorial effect contrasts had right-censored blocks excluded from complete-block averages; interpret alongside survival/RMST metrics.`);
      }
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
    ...(summary.qualification && { qualification: summary.qualification }),
    ...(summary.recordedOutcomeStatus ? {
      recordedOutcomeStatus: summary.recordedOutcomeStatus,
      recordedScientificOutcome: summary.recordedScientificOutcome,
      recordedOutcomeMatchesReplay: summary.recordedOutcomeMatchesReplay,
      completenessQualifiedOutcome: summary.completenessQualifiedOutcome,
    } : {}),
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
    ...(summary?.qualification && { qualification: summary.qualification }),
    progress: state.progress,
    budget: state.budget,
    findings,
    recommendations: /** @type {string[]} */ (findings.map(f => f.remediation).filter(Boolean)),
  };
}
