// Browser-portable declarative metric semantics, paired/arm bootstrap CIs, and scientific decision evaluation.
import { mean, percentile } from "./experiment-statistics.js";
import { scenarioReferences } from "./gameplay-graders.js";
import { adoptionEffect, adoptionReport } from "./adoption-report.js";
import { assertContinuationReplication } from "./study-lineage.js";
import {
  bootstrapMeanCi95, GUARDRAIL_METRICS, isGuardrailMetric,
  metricDefinition, metricDenominator, metricDependencyGraphStatus, metricDirection, metricEpistemicStatus, metricLimitations,
  metricLabel, metricUnit, normalizeDirection, seededPrng, sortedQuantile,
  STUDY_DIRECTION_OVERRIDES, STUDY_MISSING_RULES, studyMetricValue,
} from "../../public/study-metrics.js";

export {
  bootstrapMeanCi95, GUARDRAIL_METRICS, isGuardrailMetric,
  metricDefinition, metricDenominator, metricDirection, metricEpistemicStatus,
  metricLabel, metricUnit, normalizeDirection, seededPrng, sortedQuantile,
  STUDY_DIRECTION_OVERRIDES, STUDY_MISSING_RULES, studyMetricValue,
};

/** @typedef {"supported" | "rejected" | "inconclusive" | "insufficient-evidence" | "abstain"} StudyDecisionStatus */
/** @typedef {import("../../public/study-metrics.js").MetricDirection} MetricDirection */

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

/**
 * Project study declarations onto selected metrics without inferring dependencies.
 * @param {any} entry
 * @param {readonly string[]} metrics
 * @param {string} [source]
 * @param {readonly string[]} [guardrails]
 * @param {readonly string[]} [decisionMetrics]
 */
export function studyLimitations(entry, metrics, source = "study catalog", guardrails = [], decisionMetrics = []) {
  const declarations = Array.isArray(entry?.limitations) ? entry.limitations : [];
  return declarations.flatMap(declaration => {
    if (!Array.isArray(declaration.measurements)) {
      return [{ source, scope: "study", declaration, appliesTo: [] }];
    }
    const appliesTo = [...new Set([...metrics, ...guardrails, ...decisionMetrics])].flatMap(metric => {
      if (entry.restrictToKnownMetrics && !entry.metrics.includes(metric)) return [];
      const match = metricLimitations({ ...entry, limitations: [declaration] }, metric)[0];
      return match ? [{
        metric,
        ...(guardrails.includes(metric) && { role: "guardrail" }),
        ...(!guardrails.includes(metric) && decisionMetrics.includes(metric) && { role: "decision input" }),
        ...(match.propagatedFrom && { propagatedFrom: match.propagatedFrom }),
      }] : [];
    });
    return appliesTo.length ? [{ source, scope: "measurement", declaration, appliesTo }] : [];
  });
}

/** @param {any[]} limitations @param {string} studyId */
export function formatStudyLimitations(limitations, studyId) {
  return limitations.map(({ source, scope, declaration, appliesTo }) => {
    const target = scope === "study" ? "study-wide" : appliesTo.map(({ metric, propagatedFrom, role }) =>
      `${metric}${propagatedFrom?.length ? ` (via ${propagatedFrom.join(", ")})` : ""}${role ? ` [${role}]` : ""}`).join(", ");
    const details = [
      `source: ${studyId}/${declaration.id} (${source})`,
      `scope: ${target}`,
      declaration.measurements?.length ? `declared measurements: ${declaration.measurements.join(", ")}` : "",
      declaration.applicability ? `applicability: ${JSON.stringify(declaration.applicability)}` : "",
    ].filter(Boolean).join("; ");
    return `Limitation (${details}): ${declaration.classification}: ${declaration.quantity} — ${declaration.basis}`;
  });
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
  const ci95 = count >= 2 && draws > 0 ? bootstrapMeanCi95(sorted, seedKey, draws, 0.05) : null;
  return { count, mean: avg, median, sd, min, max, ci95 };
}

/**
 * Summarize per-arm observations across study metrics, preserving missing/censored counts.
 * @param {{ entry: any, limitationEntry?: any, design: { arms: Record<string, any>, seeds: number[], steps: number }, spec?: { id?: string } }} study
 * @param {readonly any[]} rows
 * @param {{ allowPartial?: boolean, draws?: number, metrics?: readonly string[] }} [options]
 */
export function summarizeStudyRun(study, rows, { allowPartial = false, draws = 1000, metrics: selected } = {}) {
  const { entry, design } = study;
  const templateId = entry.template ?? entry.id;
  assertContinuationReplication(templateId, rows);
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
    if (entry.measurementVersion && samples.some(row =>
      (row.state?.measurementVersion === undefined && templateId === "testing-automation-roi"
        ? 1 : row.state?.measurementVersion) !== entry.measurementVersion)) {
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
      const stats = summarizeObservations(observed, `arm:${templateId}:${arm}:${metric}`,
        templateId === "agent-adoption-verification" ? 0 : draws);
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
  minSeeds = 4,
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
 * @param {{ entry: any, limitationEntry?: any, design: { arms: Record<string, any>, seeds: number[], steps: number }, spec?: { id?: string } }} study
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
  const limitationEntry = study.limitationEntry ?? entry;
  const scopedLimitations = limitationEntry.limitations?.some(limitation => Array.isArray(limitation.measurements));
  const graphUnqualified = limitationEntry.limitationDeclarationsKnown === false ||
    (scopedLimitations && metricDependencyGraphStatus(limitationEntry) !== "complete");
  const allArms = Object.keys(design.arms);
  if (!allArms.length) throw new Error("Study has no arms to compare.");
  const referenceArm = options.referenceArm ?? allArms[0];
  if (!Object.hasOwn(design.arms, referenceArm)) {
    throw new Error(`Unknown reference arm "${referenceArm}". Available arms: ${allArms.join(", ")}.`);
  }
  const requestedMetrics = (options.metrics?.length ? [...options.metrics] : [...entry.metrics]).filter(m => entry.metrics.includes(m));
  if (!requestedMetrics.length) throw new Error(`No matching metrics in ${entry.id}. Available: ${entry.metrics.join(", ")}.`);
  const requestedSet = new Set(requestedMetrics);
  // Always include all study guardrail metrics during decision evaluation so projecting/slicing
  // metrics (e.g., Study Card `.slice(0, 6)` or `{ metrics: ["value"] }`) never drops a guardrail!
  const evalMetrics = [
    ...requestedMetrics,
    ...entry.metrics.filter(m => !requestedSet.has(m) && isGuardrailMetric(m, false)),
  ];
  const templateId = entry.template ?? entry.id;
  if (templateId === "cross-model-convergence" && !evalMetrics.includes("completionSpread"))
    evalMetrics.push("completionSpread");
  const adoption = templateId === "agent-adoption-verification"
    ? adoptionReport(rows, design.seeds, allArms, evalMetrics) : null;

  const fullArmSummaries = summarizeStudyRun(study, rows, {
    allowPartial: options.allowPartial ?? true,
    draws: options.draws ?? 1000,
    metrics: evalMetrics,
  });
  const byArm = new Map(fullArmSummaries.map(s => [s.arm, s]));
  if (adoption) for (const summary of fullArmSummaries) for (const metric of evalMetrics) {
    summary.metrics[metric].ci95 = "metrics" in adoption ? adoption.metrics[metric]?.arms?.[summary.arm]?.ci95 ?? null : null;
  }
  const armSummaries = fullArmSummaries.map(s => ({
    ...s,
    metrics: Object.fromEntries(requestedMetrics.map(m => [m, s.metrics[m]])),
  }));
  const references = templateId === "going-viral" ? scenarioReferences(allArms, referenceArm) : null;
  const referenceFor = arm => references?.get(arm.split("/")[0]) ?? referenceArm;
  const candidates = options.candidateArm
    ? [options.candidateArm]
    : allArms.filter(a => a !== referenceFor(a));
  for (const arm of candidates) {
    if (!Object.hasOwn(design.arms, arm)) {
      throw new Error(`Unknown candidate arm "${arm}". Available arms: ${allArms.join(", ")}.`);
    }
  }

  const separateEndpoints = templateId === "going-viral" && entry.measurementVersion >= 2;
  const minSeedsReq = options.minSeeds ?? 4;
  const maxMissingCap = options.maxMissingRate ?? 0.5;
  const maxDiffMissingCap = options.maxDifferentialMissing ?? 0.35;

  const comparisons = candidates.map(arm => {
    const referenceArm = referenceFor(arm);
    const refRows = new Map(rows.filter(r => r.arm === referenceArm).map(r => [r.seed, r]));
    const candRows = new Map(rows.filter(r => r.arm === arm).map(r => [r.seed, r]));
    const sharedSeeds = design.seeds.filter(seed => refRows.has(seed) && candRows.has(seed));
    const allMetricResults = evalMetrics.map((metric, idx) => {
      const def = metricDefinition(entry, metric);
      const effectiveDirection = idx === 0 && options.direction ? options.direction : def.direction;
      let missingRef = 0, missingArm = 0;
      /** @type {number[]} */
      const deltas = [];
      /** @type {number[]} */
      const pairedRef = [];
      /** @type {number[]} */
      const pairedArm = [];
      for (const seed of design.seeds) {
        const refRow = refRows.get(seed);
        const candRow = candRows.get(seed);
        const rawRef = refRow?.state?.[metric];
        const rawArm = candRow?.state?.[metric];
        const rv = typeof rawRef === "number" && Number.isFinite(rawRef) ? studyMetricValue(entry, rawRef, metric) : null;
        const av = typeof rawArm === "number" && Number.isFinite(rawArm) ? studyMetricValue(entry, rawArm, metric) : null;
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
        `pair:${templateId}:${referenceArm}:${arm}:${metric}`,
        adoption ? 0 : options.draws ?? 1000,
      );
      const effect = adoption && adoptionEffect(adoption, metric, arm, referenceArm);
      if (adoption) deltaStats.ci95 = effect?.ci95 ?? null;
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
        invalidReason: adoption ? adoption.headline : null,
        extrapolated: options.extrapolated ?? false,
      }, {
        minSeeds: minSeedsReq,
        maxMissingRate: maxMissingCap,
        maxDifferentialMissing: maxDiffMissingCap,
        minEffect: options.minEffect ?? 0,
      });
      if (effect?.ci95) {
        Object.assign(decision, DECISION_META.inconclusive, {
          rationale: `${adoption.headline} Descriptive contrast: ${effect.decision}. No policy recommendation.`,
        });
      }
      if (graphUnqualified) {
        Object.assign(decision, DECISION_META.abstain, {
          rationale: limitationEntry.limitationDeclarationsKnown === false
            ? "Recorded limitation declarations are unavailable."
            : "Measurement-scoped limitations are present, but the metric dependency graph is unknown or incomplete.",
        });
      }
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

    // Primary metric is the first directional requested metric if available, otherwise requestedMetrics[0].
    const requestedResults = allMetricResults.filter(m => requestedSet.has(m.metric));
    const primary = adoption ? requestedResults.find(m => m.metric === (entry.primary ?? "cleanMerges")) ?? requestedResults[0]
      : templateId === "cross-model-convergence"
      ? allMetricResults.find(m => m.metric === "completionSpread")
      : requestedResults.find(m => m.direction !== "neutral") ?? requestedResults[0];
    const regressions = allMetricResults.filter(m =>
      m !== primary &&
      (!separateEndpoints && requestedSet.has(m.metric) || isGuardrailMetric(m.metric, false)) &&
      m.decision.status === "rejected",
    );
    const unassessableGuardrails = allMetricResults.filter(m => {
      if (!isGuardrailMetric(m.metric, m === primary)) return false;
      const refMiss = m.nSeeds > 0 ? m.missingRef / m.nSeeds : 1;
      const candMiss = m.nSeeds > 0 ? m.missingArm / m.nSeeds : 1;
      return refMiss > maxMissingCap ||
        candMiss > maxMissingCap ||
        Math.abs(candMiss - refMiss) > maxDiffMissingCap ||
        m.nPaired < minSeedsReq;
    });
    const guardrailViolations = [
      ...regressions.map(r => ({
        arm,
        metric: r.metric,
        status: "regressed",
        unassessable: false,
        delta: r.meanDelta,
        ci95: r.pairedCi95,
        reason: r.decision.rationale,
      })),
      ...unassessableGuardrails.map(g => ({
        arm,
        metric: g.metric,
        status: g.decision.status,
        unassessable: true,
        delta: g.meanDelta,
        ci95: g.pairedCi95,
        reason: `Guardrail "${g.metric}" is unassessable: ${g.decision.rationale}`,
      })),
    ];

    let overallDecision = primary.decision;
    if (adoption) {
      overallDecision = { ...primary.decision, ...DECISION_META.abstain,
        rationale: adoption.headline };
    } else if (templateId === "cross-model-convergence") {
      overallDecision = { ...primary.decision, ...DECISION_META.abstain,
        rationale: "Compare review completions across resolutions separately from native adoption. No composite winner or empirical forecast." };
    } else if (separateEndpoints) {
      overallDecision = {
        ...primary.decision,
        ...DECISION_META.abstain,
        metric: "",
        metricLabel: "Separate endpoints",
        direction: "neutral",
        meanDelta: null,
        pairedCi95: null,
        rationale: entry.primary ? `Inspect ${entry.primary} and gameplay gates within the same scenario. No composite winner.` :
          "No composite winner. Compare service uptime and working features per week separately for the same policy.",
        caveats: [],
      };
    } else if (overallDecision.status === "supported" && regressions.length) {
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
    } else if (overallDecision.status === "supported" && unassessableGuardrails.length) {
      const unassessableNames = unassessableGuardrails.map(g => g.metric).join(", ");
      const highGuardrailMissing = unassessableGuardrails.some(g =>
        g.nSeeds > 0 && Math.max(g.missingRef, g.missingArm) / g.nSeeds > maxMissingCap,
      );
      const nextStatus = highGuardrailMissing ? "abstain" : "inconclusive";
      overallDecision = {
        ...DECISION_META[nextStatus],
        metric: primary.metric,
        metricLabel: primary.label,
        direction: primary.direction,
        nSeeds: primary.nSeeds,
        nPaired: primary.nPaired,
        missingRate: primary.decision.missingRate,
        differentialMissingness: primary.decision.differentialMissingness,
        meanDelta: primary.meanDelta,
        pairedCi95: primary.pairedCi95,
        rationale: `${primary.decision.rationale} However, guardrail metric(s) (${unassessableNames}) could not be assessed due to missingness/censoring or insufficient paired seeds.`,
        caveats: [...primary.decision.caveats, `Unassessable guardrail(s): ${unassessableNames}.`],
      };
    }

    return {
      referenceArm,
      candidateArm: arm,
      sharedSeeds: sharedSeeds.length,
      expectedSeeds: design.seeds.length,
      primaryMetric: separateEndpoints ? null : primary.metric,
      decision: overallDecision,
      guardrailViolations,
      evaluatedGuardrails: allMetricResults.filter(m => isGuardrailMetric(m.metric, m === primary)).map(m => m.metric),
      implicitDecisionMetrics: requestedSet.has(primary.metric) ? [] : [primary.metric],
      metrics: requestedResults,
    };
  });

  const scored = comparisons.map(comp => {
    const primary = comp.metrics.find(m => m.metric === comp.primaryMetric) ?? comp.metrics[0];
    const orientedScore = primary?.meanDelta == null
      ? -Infinity
      : (primary.direction === "lower" ? -primary.meanDelta : primary.meanDelta);
    return { comp, orientedScore };
  }).sort((a, b) => b.orientedScore - a.orientedScore);

  const supportedComps = scored.filter(s => s.comp.decision.status === "supported");
  const validEvaluated = scored.filter(s => s.comp.decision.status === "inconclusive" || s.comp.decision.status === "rejected");
  const unassessableGuardrailAbstains = scored.filter(s =>
    s.comp.decision.status === "abstain" && s.comp.guardrailViolations?.some(v => v.unassessable),
  );
  const insufficientComps = scored.filter(s => s.comp.decision.status === "insufficient-evidence");

  let bestCandidateArm = null;
  let headline;
  if (supportedComps.length > 0) {
    bestCandidateArm = supportedComps[0].comp.candidateArm;
    headline = supportedComps[0].comp.decision;
  } else if (unassessableGuardrailAbstains.length > 0 && validEvaluated.length === 0) {
    headline = unassessableGuardrailAbstains[0].comp.decision;
  } else if (validEvaluated.length > 0) {
    if (validEvaluated.length === scored.length && validEvaluated.every(s => s.comp.decision.status === "rejected")) {
      headline = validEvaluated[0].comp.decision;
    } else {
      const topInconclusive = validEvaluated.find(s => s.comp.decision.status === "inconclusive");
      if (topInconclusive) {
        headline = topInconclusive.comp.decision;
      } else {
        const fallback = validEvaluated[0].comp.decision;
        headline = {
          ...fallback,
          ...DECISION_META.inconclusive,
          rationale: `${fallback.rationale} At least one other candidate contrast was gated out due to missingness or insufficient paired seeds.`,
        };
      }
    }
  } else if (insufficientComps.length > 0) {
    headline = insufficientComps[0].comp.decision;
  } else if (comparisons[0]) {
    headline = comparisons[0].decision;
  } else {
    headline = {
      ...DECISION_META["insufficient-evidence"],
      metric: requestedMetrics[0],
      metricLabel: metricLabel(requestedMetrics[0]),
      direction: metricDirection(entry, requestedMetrics[0]),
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
  }

  return {
    studyId: study.spec?.id ?? entry.id,
    template: entry.id,
    title: entry.title,
    question: entry.question,
    steps: design.steps,
    seeds: design.seeds,
    referenceArm,
    bestCandidateArm,
    selectedMetrics: requestedMetrics,
    evaluatedGuardrails: [...new Set(comparisons.flatMap(c => c.evaluatedGuardrails))],
    implicitDecisionMetrics: [...new Set(comparisons.flatMap(c => c.implicitDecisionMetrics))],
    arms: armSummaries,
    comparisons,
    guardrailViolations: comparisons.flatMap(c => c.guardrailViolations ?? []),
    decision: headline,
    scopeNote: "Synthetic RepoTown simulation under ODD assumptions; applies only to tested seeds, arms, and step horizon.",
  };
}

/**
 * Produce a concise, scientifically faithful explanation of a study's results and decision status.
 * @param {{ entry: any, limitationEntry?: any, limitationSource?: string, limitationNotice?: string | null, design: { arms: Record<string, any>, seeds: number[], steps: number }, spec?: { id?: string } }} study
 * @param {readonly any[]} rows
 * @param {Parameters<typeof compareStudyArms>[2] & { incomplete?: { status: string, completedTrials: number, totalTrials: number } }} [options]
 */
export function explainStudyResult(study, rows, options = {}) {
  const report = compareStudyArms(study, rows, options);
  const inc = options.incomplete;
  const isIncomplete = Boolean(inc && (inc.status !== "completed" || inc.completedTrials < inc.totalTrials));
  if (isIncomplete && inc) {
    const abstainRationale = `${inc.completedTrials} of ${inc.totalTrials} trials complete (status: ${inc.status}); scientific claims require a completed matched panel.`;
    const abstainDecision = {
      ...report.decision,
      ...DECISION_META.abstain,
      rationale: abstainRationale,
    };
    const lines = [
      `${report.title} (${report.studyId}) · Abstain: ${abstainRationale}`,
      `Partial scope: ${inc.completedTrials}/${inc.totalTrials} trial(s) observed across ${Object.keys(study.design.arms).length} arm(s) × ${study.design.seeds.length} planned seed(s), ${study.design.steps} step(s) against reference "${report.referenceArm}".`,
    ];
    for (const comp of report.comparisons.slice(0, 3)) {
      const top = comp.metrics.slice(0, 3).map(m => {
        if (m.meanDelta === null) return `${m.label}: unobserved/censored`;
        const ci = m.pairedCi95 ? ` [${formatNum(m.pairedCi95[0])}, ${formatNum(m.pairedCi95[1])}]` : "";
        return `${m.label} ${formatSigned(m.meanDelta)}${ci} (partial, n=${m.nPaired}/${m.nSeeds} — abstain)`;
      });
      lines.push(`- ${comp.candidateArm} vs ${comp.referenceArm}: ${top.join(" · ")}`);
    }
    if (study.entry.interpretation) lines.push(`ODD note: ${study.entry.interpretation}`);
    if (study.limitationNotice) lines.push(`Note: ${study.limitationNotice}`);
    lines.push(...formatStudyLimitations(studyLimitations(study.limitationEntry ?? study.entry, report.selectedMetrics, study.limitationSource, report.evaluatedGuardrails, report.implicitDecisionMetrics), study.entry.id));
    lines.push(report.scopeNote);
    return {
      report: { ...report, decision: abstainDecision },
      text: lines.join("\n"),
    };
  }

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
  if (study.limitationNotice) lines.push(`Note: ${study.limitationNotice}`);
  lines.push(...formatStudyLimitations(studyLimitations(study.limitationEntry ?? study.entry, report.selectedMetrics, study.limitationSource, report.evaluatedGuardrails, report.implicitDecisionMetrics), study.entry.id));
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
