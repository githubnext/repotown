// Pure zero-dependency declarative metric metadata, polarity, and missing/censoring rules
// shared across unbuilt Node CLI, browser Studies, MCP, and Clover.

/** @typedef {"higher" | "lower" | "neutral"} MetricDirection */

export const METRIC_DEPENDENCY_GRAPH_VERSION = 3;
export const reviewReadyMetrics = ["verdicts", "readyObligations", "requestedInspectionHours", "reviewInspectionHours", "reviewWaitingHours"];

const isPlainObject = v => v !== null && typeof v === "object" && !Array.isArray(v);
const validId = id => typeof id === "string" && id.trim() !== "";
const validIds = ids => Array.isArray(ids) && ids.every(validId) && new Set(ids).size === ids.length;
const sameIds = (ids, expected) => validIds(ids) && ids.length === expected.length && expected.every(id => ids.includes(id));

// Independent acceptance criteria for the audited reducers, never a source of
// replacement edges. Changing a reducer requires reviewing these obligations.
const adoptionAudit = {
  cleanMerges: {
    source: "playbooks/study-observations + testing-model/quality-measurements",
    mechanism: "review-route pull-ci-and-capacity defect-introduction revision-and-reverification",
    measurement: "stats.managedMerges stats.defectiveMerges", derived: "observeTownStudyCommon",
    treatment: "policy strategy", calibration: "game.simulation.repair.defectDensity",
    observation: "latent right-censored", qualification: "phase2gFamily",
  },
  implementationHours: {
    source: "playbooks/human-accounting", mechanism: "implementation-model human-accounting work-transitions",
    measurement: "byActivity.implementation", derived: "reconcileHumanAccounting",
    treatment: "implementation workTransition", calibration: "rule.model.workHours/code",
    qualification: "accountingResidualHours",
  },
  supervisionHours: {
    source: "playbooks/human-accounting",
    mechanism: "delegation-permission supervision-saturation steering-and-clarification human-accounting",
    measurement: "byActivity.supervision", derived: "reconcileHumanAccounting",
    treatment: "available delegation", calibration: "developers.supervisionCapacity developers.sessionLimit STEERING",
    qualification: "accountingResidualHours",
  },
  readyObligations: {
    source: "playbooks/review-ledger", mechanism: "review-route revision-and-reverification review-queue-observation",
    measurement: "lifecycle.revisionReadyAt obligations.terminatedAt reviewPanel.rows", derived: "reviewReadiness",
    treatment: "policy panel", observation: "unready-excluded", qualification: "obligationResidual",
  },
  requestedInspectionHours: {
    source: "adoption-exposure/reviewExposure", mechanism: "review-eligibility review-quotation",
    measurement: "attempts.quotation.minutes", derived: "reviewExposure", treatment: "reviewers reviewEffort minutes",
    calibration: "rule.model.workHours/review game.simulation.aiTrust.verificationMinutes",
    observation: "assigned-only", qualification: "quotation",
  },
  reviewInspectionHours: {
    source: "adoption-exposure/reviewExposure", mechanism: "review-service review-eligibility review-quotation",
    measurement: "attempts.inspectionSeconds", derived: "reviewExposure", treatment: "reviewers reviewEffort staffing",
    calibration: "rule.model.workHours/review game.simulation.aiTrust.verificationMinutes",
    observation: "partial-included", qualification: "organization.residualSeconds",
  },
  reviewWaitingHours: {
    source: "playbooks/review-ledger", mechanism: "review-queue-observation review-service review-eligibility",
    measurement: "requests.waitingSeconds archived.waitingSeconds", derived: "observeTownStudyCommon readyTrial",
    treatment: "reviewers staffing panel", observation: "right-censored", qualification: "request-residence",
  },
  introducedDefects: {
    source: "testing-model/quality-measurements",
    mechanism: "producer-quality defect-introduction revision-and-reverification",
    measurement: "population.introduced defect.identity", derived: "computeQualityMeasurements adoptionQuality",
    treatment: "defects", calibration: "game.quality.copilot.mean/aiTrustTown game.simulation.repair.defectDensity",
    observation: "latent unfinished-included", qualification: "severityDistribution.introduced",
  },
  escapedDefects: {
    source: "testing-model/quality-measurements",
    mechanism: "defect-introduction review-detection revision-and-reverification testing-provenance",
    measurement: "population.escaped defect.identity defect.status", derived: "computeQualityMeasurements adoptionQuality",
    treatment: "defects strategy", calibration: "game.simulation.repair.defectDensity",
    observation: "latent right-censored", qualification: "severityDistribution.escaped",
  },
  escapeProbability: {
    source: "adoption-quality/quality-measurements", mechanism: "defect-introduction testing-provenance",
    measurement: "escapedDefects introducedDefects", derived: "adoptionQuality ratio", treatment: "defects strategy",
    observation: "latent right-censored zero-denominator:null", qualification: "censoredDefects",
    ratio: { numerator: "escapedDefects", denominator: "introducedDefects" },
  },
  costPerCleanMergeUsd: {
    source: "adoption-economics/modeled-cost",
    mechanism: "inference-and-payroll testing-economics pull-ci-and-capacity human-accounting",
    measurement: "scheduledHours actions.service stats.tokenCost categories.inference incidentRemediationUsd escapedLiabilityUsd cleanMerges",
    derived: "reconcileEconomics payrollAllocationUsd runnerCostUsd agentCostUsd modeledCostUsd ratio",
    treatment: "staffing reviewers strategy",
    calibration: "game.simulation.testing.hourlyEngineeringCost game.simulation.testing.runnerCostPerMinute adoptionEconomics.usdPerMillionTokenEquivalents",
    observation: "latent zero-denominator:null", qualification: "valuation reconciliation.conserved",
    ratio: { numerator: "modeledCostUsd", denominator: "cleanMerges" },
  },
  verdicts: {
    source: "adoption-exposure/reviewExposure", mechanism: "review-service review-eligibility review-detection",
    measurement: "attempts.verdictAt", derived: "reviewExposure", treatment: "reviewers reviewEffort panel",
    calibration: "rule.model.workHours/review", observation: "completed-only", qualification: "organization.residualSeconds",
  },
  unfinishedDemand: {
    source: "playbooks/study-observations/intake", mechanism: "issue-intake submission-identity",
    measurement: "entities.kind entities.state", derived: "observeTownStudyCommon",
    treatment: "panel horizonDays", observation: "open-issues", qualification: "arrivals deliveredUnits",
  },
};
const commonAudit = {
  mechanism: [], measurement: [], derived: ["pairedDifference", "bootstrapMeanCi95"],
  treatment: ["resolveTreatment"], calibration: [], observation: ["cutoff", "missing:-1"],
  qualification: ["validateDesign", "exercised", "paired-seeds"],
};

function auditAdoptionGraph(entry, definitions, names, errors) {
  const reviewOnly = entry.primary === "verdicts" || definitions.verdicts?.role === "primary" ||
    entry.panel === "review-ready" || definitions.verdicts?.dependencyPanel === "review-ready";
  const expected = reviewOnly ? reviewReadyMetrics : Object.keys(adoptionAudit);
  if (!sameIds(names, expected)) errors.push("Missing or unexpected adoption metrics for this panel");
  for (const name of expected) {
    const metric = definitions[name], audit = adoptionAudit[name];
    if (!metric) {
      errors.push(`Missing adoption declaration for ${name}`);
      continue;
    }
    if (metric.version !== 1) errors.push(`Invalid adoption measurement version for ${name}`);
    if (metric.sourceMechanism !== audit.source) errors.push(`Stale source mechanism for ${name}`);
    const operands = Object.values(audit.ratio ?? {}).filter(input => Object.hasOwn(adoptionAudit, input));
    if (!sameIds(metric.dependsOn, operands)) errors.push(`Missing or conflicting dependsOn for ${name}`);
    if (audit.ratio || metric.ratio !== undefined) {
      for (const key of ["numerator", "denominator"]) {
        if (!audit.ratio || metric.ratio?.[key] !== audit.ratio[key])
          errors.push(`Missing or conflicting ratio ${key} for ${name}`);
      }
    }
    if (!isPlainObject(metric.dependencies) || !sameIds(Object.keys(metric.dependencies), Object.keys(commonAudit))) {
      errors.push(`Missing or unknown dependency types for ${name}`);
      continue;
    }
    for (const [kind, common] of Object.entries(commonAudit)) {
      const required = [...common, ...(audit[kind]?.split(" ") ?? [])];
      if (!sameIds(metric.dependencies[kind], required))
        errors.push(`Missing, stale or conflicting ${kind} dependencies for ${name}`);
    }
  }
  const caveats = new Map();
  for (const item of entry.limitations ?? []) {
    const scope = limitationScope(item, { measurementVersion: 1 });
    if (item.id?.startsWith("adoption-") && (!scope.applies || scope.missing.length))
      errors.push(`Conflicting applicability for ${item.id}`);
    caveats.set(item.id, item.measurements);
  }
  return caveats.has("adoption-empirical-validation-gap") && caveats.get("adoption-empirical-validation-gap") === undefined &&
    sameIds(caveats.get("adoption-assigned-quotes-only"), ["requestedInspectionHours"]) &&
    (reviewOnly || sameIds(caveats.get("adoption-cutoff-quality"), ["cleanMerges", "introducedDefects", "escapedDefects"]) &&
      sameIds(caveats.get("adoption-modeled-cost"), ["costPerCleanMergeUsd"]));
}

/**
 * Validate catalog entries, browser snapshots or run metadata plus templateId.
 * Never fill a recorded gap from today's catalog, even for a known template.
 * @param {any} entry
 * @returns {{ status: "unknown" | "incomplete" | "complete", coverage: "unknown" | "incomplete" | "structurally-complete" | "semantically-audited" | "invalid", errors: string[] }}
 */
export function validateMetricDependencyGraph(entry = {}) {
  const errors = [];
  const version = entry?.metricDependencyGraphVersion;
  const recorded = entry?.metricsMeta !== undefined || entry?.source?.templateId !== undefined;
  if ((recorded || version !== undefined) && version !== METRIC_DEPENDENCY_GRAPH_VERSION)
    return { status: "unknown", coverage: "unknown", errors: [`Unknown metric dependency graph version: ${version}`] };
  const list = Array.isArray(entry?.metricsMeta) ? entry.metricsMeta : null;
  const raw = entry?.metricDefinitions ?? entry?.metricDefs ?? entry?.semantics?.metrics;
  const definitions = list ? Object.fromEntries(list.map(metric => [metric?.name ?? metric?.id, metric])) : raw ?? {};
  const names = list ? list.map(metric => metric?.name ?? metric?.id) : entry?.metrics ?? Object.keys(definitions);
  if (!validIds(names) || !isPlainObject(definitions))
    return { status: "incomplete", coverage: "invalid", errors: ["Invalid or duplicate metric IDs"] };
  const sources = [entry?.metricDefinitions, entry?.metricDefs, entry?.semantics?.metrics, entry?.metricsMeta];
  if (sources.filter(source => source !== undefined).length > 1 || entry?.metricsMeta !== undefined && !list ||
      list && entry.metrics !== undefined && !sameIds(entry.metrics, names))
    errors.push("Conflicting metric declarations");
  const known = new Set(names);
  const template = entry?.templateId ?? entry?.source?.templateId ?? entry?.template ?? entry?.id;
  const adoption = template === "agent-adoption-verification" && version === METRIC_DEPENDENCY_GRAPH_VERSION;
  const measurementVersion = entry?.measurementVersion;
  if (measurementVersion !== undefined && (!Number.isSafeInteger(measurementVersion) ||
      measurementVersion < 1 || adoption && measurementVersion !== 1))
    errors.push("Invalid study measurement version");
  const states = new Set([entry?.metricDependencyGraphStatus, ...names.map(name => definitions[name]?.dependencyGraphStatus)]);
  states.delete(undefined);
  for (const status of states) if (!["unknown", "incomplete", "complete"].includes(status))
    errors.push(`Invalid metric dependency graph status: ${status}`);
  if (states.size > 1) errors.push("Conflicting metric dependency graph statuses");
  const declared = names.filter(name => Object.hasOwn(definitions[name] ?? {}, "dependsOn"));
  const complete = names.length > 0 && declared.length === names.length;
  if (states.has("complete") && !complete)
    errors.push("A complete metric dependency graph must declare dependsOn for every metric.");
  const reviewProjection = adoption && entry.primary === "verdicts";
  for (const name of Object.keys(definitions)) {
    if (!known.has(name) && (!reviewProjection || !Object.hasOwn(adoptionAudit, name)))
      errors.push(`Unreachable metric declaration: ${name}`);
  }

  const visiting = new Set(), visited = new Set();
  function visit(name) {
    if (visiting.has(name)) return errors.push(`Cyclic metric dependency: ${name}`);
    if (visited.has(name)) return;
    const definition = definitions[name] ?? {};
    const { dependsOn, ratio } = definition;
    if (["id", "name"].some(key => definition[key] !== undefined && definition[key] !== name))
      errors.push(`Conflicting metric identity: ${name}`);
    if (definition.version !== undefined && (!Number.isSafeInteger(definition.version) || definition.version < 1))
      errors.push(`Invalid measurement version for ${name}`);
    if (Object.hasOwn(definition, "dependsOn") && (!validIds(dependsOn) || dependsOn.some(dep => !known.has(dep)))) {
      errors.push(`Invalid metric dependencies for ${name}`);
      return;
    }
    if (ratio !== undefined) for (const part of ["numerator", "denominator"]) {
      const input = ratio?.[part];
      if (!validId(input) || !(dependsOn?.includes(input) ||
          (!known.has(input) && Array.isArray(definition.dependencies?.derived) && definition.dependencies.derived.includes(input))))
        errors.push(`Missing or unreachable ratio ${part} for ${name}`);
    }
    visiting.add(name);
    for (const dependency of dependsOn ?? []) visit(dependency);
    visiting.delete(name);
    visited.add(name);
  }
  for (const name of names) visit(name);
  const limitations = entry?.limitations ?? [];
  if (!Array.isArray(limitations) || !validIds(limitations.map(item => item?.id))) {
    errors.push("Invalid or duplicate limitation IDs");
  } else for (const { id, measurements } of limitations) {
    if (measurements === undefined) continue;
    if (!Array.isArray(measurements)) errors.push(`Limitation "${id}" measurements must be an array.`);
    else if (!measurements.length || !validIds(measurements))
      errors.push(`Limitation "${id}" has invalid, duplicate or empty measurements.`);
    else if (measurements.some(name => !known.has(name)))
      errors.push(`Limitation "${id}" references unknown metric(s): ${measurements.filter(name => !known.has(name)).join(", ")}.`);
  }
  const audited = adoption && !errors.length && auditAdoptionGraph(entry, definitions, names, errors);
  if (errors.length) return { status: "incomplete", coverage: "invalid", errors };
  if (audited && !states.has("incomplete") && !states.has("unknown") &&
      (!recorded || (list ? list.every(item => item.dependencyGraphStatus === "complete") : states.has("complete"))))
    return { status: "complete", coverage: "semantically-audited", errors };
  if (!declared.length) return { status: "unknown", coverage: "unknown", errors };
  return { status: "incomplete", coverage: complete ? "structurally-complete" : "incomplete", errors };
}

export function metricDependencyGraphStatus(entry) {
  const result = validateMetricDependencyGraph(entry);
  if (result.coverage === "invalid") throw new TypeError(result.errors.join("; "));
  return result.status;
}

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

/** Unknown scope retains the caveat, never silently excludes it. */
export function limitationScope(limitation, context = {}) {
  const scope = limitation?.applicability ?? {};
  const missing = [];
  for (const key of ["scenario", "intervention", "measurementVersion", "modelVersion", "version"]) {
    const expected = scope[key] ?? scope[`${key}s`];
    if (expected == null) continue;
    const actual = context?.[key] ?? (key === "version" ? context?.measurementVersion : undefined);
    if (actual == null) missing.push(key);
    else if (![expected].flat().some(value => [actual].flat().includes(value))) return { applies: false, missing: [] };
  }
  return { applies: true, missing };
}

/**
 * Follow declared metric edges, not shared sources. Keep one shortest path
 * from the selected metric to each affected input, even in diamond DAGs.
 * @param {any} entry
 * @param {string} metric
 * @param {any} [context]
 */
export function metricLimitations(entry, metric, context = entry) {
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
  const paths = new Map([[metric, [metric]]]);
  for (const [name, path] of paths) {
    for (const dependency of definitions[name]?.dependsOn ?? []) {
      if (!paths.has(dependency)) paths.set(dependency, [...path, dependency]);
    }
  }
  const limitations = Array.isArray(entry?.limitations) ? entry.limitations : [];
  const matches = new Map();
  for (const limitation of limitations) {
    if (!Array.isArray(limitation?.measurements) || !limitationScope(limitation, context).applies) continue;
    const id = limitation.id ?? limitation;
    const previous = matches.get(id);
    if (limitation.measurements.includes(metric)) matches.set(id, limitation);
    else if (!previous || previous.propagatedFrom) {
      const propagatedFrom = [...new Set([...(previous?.propagatedFrom ?? []),
        ...limitation.measurements.filter(name => ancestors.has(name))])];
      if (propagatedFrom.length) matches.set(id, {
        ...limitation, propagatedFrom, dependencyPaths: propagatedFrom.map(name => paths.get(name)),
      });
    }
  }
  return [...matches.values()];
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
    ...(declared?.dependencies && { dependencies: structuredClone(declared.dependencies) }),
    ...(declared?.ratio && { ratio: { ...declared.ratio } }),
    ...(declared?.dependencies && entry?.primary === "verdicts" && { dependencyPanel: "review-ready" }),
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
