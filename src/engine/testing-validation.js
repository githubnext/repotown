// Scientific validation, empirical calibration, Pattern-Oriented Modeling (POM),
// history matching, sensitivity/identifiability diagnostics, and held-out
// intervention validation for the RepoTown testing effectiveness model.
// Pure browser+Node engine module; zero Node-only imports.

import { testingSimulation } from "./testing-study.js";
import { clamp, fail, isObject, random } from "./util.js";

export const EPISTEMIC_CATEGORIES = Object.freeze([
  "empirically-supported",
  "calibrated-parameter",
  "assumed-mechanism",
  "unvalidated-hypothesis",
]);

export const TESTING_EVIDENCE_CLASSES = Object.freeze([
  "direct", "derived", "transferred", "synthetic", "qualitative", "hypothesis",
]);

export const VALIDATION_DISCREPANCY_CAUSES = Object.freeze([
  "identity-error",
  "duplicate-detection",
  "missing-exposure",
  "incorrect-attribution",
  "measurement-limitation",
  "parameter-uncertainty",
  "structural-model-inadequacy",
]);

export const PHASE_2C_BASELINE_VALIDATION = Object.freeze({
  calibrationSeeds: Object.freeze([11, 29, 47]),
  heldOutSeeds: Object.freeze([101, 137, 173]),
  patternsPassedCount: 4,
  patternsTotalCount: 7,
  failedPatterns: Object.freeze([
    "interface-volatility-maintenance",
    "weak-oracle-coverage-gap",
    "maintenance-starvation-decay",
  ]),
  failedInterventions: Object.freeze([
    "independent-review-plus-exploration-for-agents",
  ]),
  metrics: Object.freeze({
    "weak-oracle-coverage-gap": Object.freeze({
      passed: false,
      generativeCodeCoverage: 0.95,
      generativeActualDetection: 0.775,
      generativeMutationScore: 0.242,
      exploratoryActualDetection: 0.148,
    }),
    "interface-volatility-maintenance": Object.freeze({
      passed: false,
      stableMaintenanceBurden: 0.412,
      volatileMaintenanceBurden: 0.41,
      stableBacklog: 248.103,
      volatileBacklog: 739.064,
      stableAutomationRoi: 0.948,
      volatileAutomationRoi: 1.054,
    }),
    "maintenance-starvation-decay": Object.freeze({
      passed: false,
      maintainedAssetDecay: 0.145,
      starvedAssetDecay: 0.184,
      maintainedBacklog: 38.075,
      starvedBacklog: 2147.854,
      maintainedEscapedDefects: 49,
      starvedEscapedDefects: 44.333,
    }),
    "independent-review-plus-exploration-for-agents": Object.freeze({
      directionMatched: false,
      predictedDelta: 4.667,
      realizedHeldOutDelta: 1.333,
      heldOutSd: 3.512,
    }),
  }),
});

export const TESTING_VALIDATION_DISCREPANCIES = Object.freeze([
  Object.freeze({
    id: "weak-oracle-coverage-gap",
    kind: "reference-pattern",
    status: "resolved-by-consolidation",
    epistemicStatus: "empirically-supported",
    causes: Object.freeze([
      "duplicate-detection",
      "incorrect-attribution",
      "missing-exposure",
    ]),
    summary: "Weak-oracle generative suites previously drew 25 independent Bernoulli recognition checks per defect instead of sharing the weak-oracle recognition channel (`oracleQuality < 0.50`), while 4-engineer squad exploratory charters accumulated fatigue onto a single individual belief state.",
    phase2cResolution: "Resolved without coefficient tuning by sharing the weak-oracle recognition channel across non-human suites (`oracleQuality < 0.50`) while keeping input-trigger draws distinct, and attributing exploratory charter fatigue across the 4-engineer squad (`squadBeliefs`). Remaining single-week single-component exploratory inspection scope is preserved.",
    deferredPhase: null,
  }),
  Object.freeze({
    id: "interface-volatility-maintenance",
    kind: "reference-pattern",
    status: "unresolved-scientific-limitation",
    epistemicStatus: "empirically-supported",
    causes: Object.freeze([
      "incorrect-attribution",
      "measurement-limitation",
      "structural-model-inadequacy",
    ]),
    summary: "In `testingWorkloadCalendar`, `interfaceVolatilityPct` simultaneously increases exogenous latent defect generation (+6% introduced defects at 70% vs 10% volatility), inflating counterfactual `cfNone` avoidable incident losses while `maintenanceSharePct: 16` caps cash-paid maintenance and cash-basis `automationRoi` omits unpaid `maintenanceBacklog` liability.",
    phase2cResolution: "Preserved as a machine-readable scientific limitation to maintain byte-identical `testing-study-v1.json` (`testing-automation-roi`) replay; counterfactual diagnostics separate exogenous defect-inflow confounding and unpaid maintenance liability from suite repair cost.",
    deferredPhase: "2E",
  }),
  Object.freeze({
    id: "maintenance-starvation-decay",
    kind: "reference-pattern",
    status: "unresolved-scientific-limitation",
    epistemicStatus: "assumed-mechanism",
    causes: Object.freeze([
      "structural-model-inadequacy",
      "incorrect-attribution",
    ]),
    summary: "Aggregate `testing-study.js` allocates `investigationRemainingHours` outside `testingBudgetHours`, so false-alarm triage surges ($18.3k vs $8.0k) never crowd out authoring or feature delivery, while the `starved` arm (`automationSharePct: 85`) invests 2.7x more budget in fresh protected test creation than `maintained` (`automationSharePct: 50`).",
    phase2cResolution: "Preserved as a machine-readable scientific limitation without coefficient tuning. Equalizing net new-asset creation budget in counterfactual diagnostics increases `starved` escaped defects (`44.333 -> 48.667`); full human-capacity competition across triage, maintenance, authoring, and delivery belongs to shared capacity coupling.",
    deferredPhase: "2E-2F",
  }),
  Object.freeze({
    id: "independent-review-plus-exploration-for-agents",
    kind: "held-out-intervention",
    status: "unresolved-scientific-limitation",
    epistemicStatus: "unvalidated-hypothesis",
    causes: Object.freeze([
      "incorrect-attribution",
      "structural-model-inadequacy",
    ]),
    summary: "The held-out intervention switches `strategy: \"ai-generated\", agentSharePct: 85` to `strategy: \"hybrid\", agentSharePct: 30`, which disables `isAgenticStrategy` (`0` agentic tests generated, ignoring `sameAgentForTests`/`differentModelFamily`/`independentSpec`) and alters `testingWorkloadCalendar`'s exogenous defect stream.",
    phase2cResolution: "Preserved as a machine-readable scientific limitation. Unconfounded counterfactual holding `strategy: \"ai-generated\", agentSharePct: 85` fixed while isolating agent independence and human assertion review reduces `escapedDefects` on both calibration (`-8.667`) and held-out (`-14.333`) seeds.",
    deferredPhase: "2D-2G",
  }),
]);

export const TESTING_EPISTEMIC_REGISTRY = Object.freeze([
  Object.freeze({
    id: "coverage-detection-decoupling",
    category: "empirically-supported",
    summary: "Automated structural coverage gains do not guarantee higher fault detection when test oracles mirror implementation behavior.",
    references: Object.freeze(["kurmaku-2022-meta-analysis", "fraser-2015-evosuite-testers", "rojas-2015-unit-dev"]),
  }),
  Object.freeze({
    id: "context-dependent-automation-roi",
    category: "empirically-supported",
    summary: "Test automation lifecycle ROI and break-even depend on release cadence, interface churn, authoring cost, and maintenance capacity.",
    references: Object.freeze(["dobslaw-2019-gui-roi", "enoiu-2017-industrial-control"]),
  }),
  Object.freeze({
    id: "exploratory-ambiguity-advantage",
    category: "empirically-supported",
    summary: "Skilled adaptive exploratory testing discovers ambiguous and cross-component behavioral defects more effectively than scripted checklists and seeds automated exploration.",
    references: Object.freeze(["afzal-2015-exploratory", "sunman-2022-prerecorded-web"]),
  }),
  Object.freeze({
    id: "flaky-signal-dominance",
    category: "empirically-supported",
    summary: "Non-deterministic test failures dominate CI failure alerts, inflate triage/rerun costs, and erode developer signal trust.",
    references: Object.freeze(["micco-2016-flaky-google"]),
  }),
  Object.freeze({
    id: "llm-candidate-assurance-funnel",
    category: "assumed-mechanism",
    summary: "The candidate funnel transfers class-level and recommendation-level filtering qualitatively; its net per-candidate yield is not a measured Meta rate.",
    references: Object.freeze(["alshahwan-2024-testgen-llm"]),
  }),
  Object.freeze({
    id: "automated-authoring-speedup",
    category: "empirically-supported",
    summary: "Authoring-time savings were reported for separate student and control-system tasks, not as a common per-asset savings interval.",
    references: Object.freeze(["rojas-2015-unit-dev", "enoiu-2017-industrial-control"]),
  }),
  Object.freeze({
    id: "npc-belief-ema-adaptation",
    category: "assumed-mechanism",
    summary: "Bounded asymmetric exponential moving-average updates govern NPC signalTrust, perceivedProtection, and perceivedExplorationValue.",
    references: Object.freeze(["micco-2016-flaky-google"]),
  }),
  Object.freeze({
    id: "maintenance-starvation-asset-decay",
    category: "assumed-mechanism",
    summary: "Unserviced interface churn accumulates maintenanceDebt, assertion obsolescence, and flakiness on TestAsset cohorts, eroding effective regression P(D).",
    references: Object.freeze(["dobslaw-2019-gui-roi", "micco-2016-flaky-google"]),
  }),
  Object.freeze({
    id: "shared-agent-assumption-correlation",
    category: "unvalidated-hypothesis",
    summary: "Sharing agent context and model lineage across implementation and test authoring induces correlated specification blind spots that pass green CI checks.",
    references: Object.freeze(["alshahwan-2024-testgen-llm", "fraser-2015-evosuite-testers"]),
  }),
  Object.freeze({
    id: "exploratory-to-regression-conversion-rate",
    category: "unvalidated-hypothesis",
    summary: "Longitudinal organizational conversion of confirmed exploratory findings into durable regression assets and domain knowledge.",
    references: Object.freeze(["afzal-2015-exploratory", "sunman-2022-prerecorded-web"]),
  }),
]);

export const TESTING_SCIENTIFIC_LIMITATIONS = Object.freeze([
  "Published unit-testing experiments (EvoSuite, Randoop, industrial PLC FBD) measure class- or module-level seeded/mutation faults rather than multi-year polyrepo production incidents.",
  "Observational industrial reports (Google flaky tests, Meta TestGen-LLM, GUI ROI case studies) lack randomized longitudinal defect-escape control arms across diverse org sizes.",
  "Correlated implementation-and-test error rates for synchronous multi-agent PR authoring remain an unvalidated research hypothesis parameterized explicitly rather than fixed.",
  "Without independent oracle-quality or mutation telemetry, low oracleStrength and high specificationAmbiguity are partially non-identifiable from aggregate escaped-defect counts alone.",
  "Without separate churn and repair-effort logs, interfaceVolatility and maintenanceCapacity exhibit structural trade-off non-identifiability when observing net maintenanceBacklog alone.",
  "No executable target is a matched external observation. Scenario points, ranges and discrepancy scales are assumptions; held-out seeds test synthetic replication only.",
  "In `interface-volatility-maintenance`, `interfaceVolatilityPct` couples interface churn to exogenous defect arrival in `testingWorkloadCalendar` while `maintenanceSharePct` caps paid maintenance and cash-basis `automationRoi` omits unpaid `maintenanceBacklog` liability (deferred to Phase 2E).",
  "In `maintenance-starvation-decay`, aggregate `investigationRemainingHours` does not compete with `testingBudgetHours` or feature delivery, and the `starved` arm invests 2.7x more budget in new protected test creation than `maintained` (deferred to Phase 2E/2F).",
  "In `independent-review-plus-exploration-for-agents`, switching `ai-generated` (`agentSharePct: 85`) to `hybrid` (`agentSharePct: 30`) disables `isAgenticStrategy` (`0` agentic tests) and shifts workload defect generation; holding workload fixed confirms the directional benefit of agent independence.",
]);

function mean(xs) {
  if (!xs.length) return 0;
  let total = 0;
  for (const x of xs) total += x;
  return total / xs.length;
}

function variance(xs) {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  let sumSq = 0;
  for (const x of xs) sumSq += (x - m) ** 2;
  return sumSq / (xs.length - 1);
}

function sd(xs) {
  return Math.sqrt(variance(xs));
}

function runScenario(config, steps, seeds) {
  const rows = [];
  for (const seed of seeds) {
    const model = testingSimulation(seed, { ...config, maxHorizonWeeks: Math.max(steps + 2, config.maxHorizonWeeks ?? 28) });
    for (let w = 0; w < steps; w++) model.advance();
    rows.push(model.measures());
  }
  const keys = Object.keys(rows[0] ?? {});
  const summary = {};
  for (const k of keys) {
    const vals = rows.map(r => r[k]).filter(v => typeof v === "number" && Number.isFinite(v));
    summary[k] = vals.length ? mean(vals) : 0;
  }
  return { rows, mean: summary, sd: Object.fromEntries(keys.map(k => [k, sd(rows.map(r => Number(r[k]) || 0))])) };
}

export const REFERENCE_PATTERNS = Object.freeze([
  Object.freeze({
    id: "repeated-regression-amortization",
    name: "Repeated regression execution",
    epistemicStatus: "empirically-supported",
    supportingReferenceIds: Object.freeze(["dobslaw-2019-gui-roi", "kurmaku-2022-meta-analysis", "enoiu-2017-industrial-control"]),
    expectedBehavior: "Automation amortizes initial investment under repeated releases and bounded interface volatility.",
    steps: 24,
    baselineConfig: Object.freeze({
      strategy: "scripted-manual",
      automationSharePct: 0,
      exploratorySharePct: 10,
      maintenanceSharePct: 5,
      releasePerWeek: 8,
      interfaceVolatilityPct: 14,
      implementationCostMultiplierPct: 80,
      runnerPriceCentsPerMinute: 2,
    }),
    treatmentConfig: Object.freeze({
      strategy: "traditional-ci",
      automationSharePct: 70,
      exploratorySharePct: 10,
      maintenanceSharePct: 20,
      releasePerWeek: 8,
      interfaceVolatilityPct: 14,
      implementationCostMultiplierPct: 80,
      runnerPriceCentsPerMinute: 2,
      oracleStrengthPct: 78,
    }),
    evaluate(baseline, treatment) {
      const observed = treatment.rows.filter(r => r.breakEven > 0);
      const finiteBreakEven = observed.length === treatment.rows.length;
      const positiveRoi = treatment.mean.automationRoi > 0;
      const fewerRegressions = treatment.mean.regressionRecurrence < baseline.mean.regressionRecurrence;
      return {
        passed: finiteBreakEven && positiveRoi && fewerRegressions,
        checks: { finiteBreakEven, positiveRoi, fewerRegressions },
        metrics: {
          automationRoi: treatment.mean.automationRoi,
          breakEvenWeeks: observed.length ? mean(observed.map(r => r.breakEven)) : null,
          censored: treatment.rows.length - observed.length,
          baselineRegressionRecurrence: baseline.mean.regressionRecurrence,
          automatedRegressionRecurrence: treatment.mean.regressionRecurrence,
        },
      };
    },
  }),
  Object.freeze({
    id: "interface-volatility-maintenance",
    name: "High interface volatility",
    epistemicStatus: "empirically-supported",
    supportingReferenceIds: Object.freeze(["dobslaw-2019-gui-roi"]),
    expectedBehavior: "Higher interface churn increases automation maintenance burden, backlog, and broken/obsolete assets.",
    steps: 20,
    baselineConfig: Object.freeze({
      strategy: "traditional-ci",
      interfaceVolatilityPct: 10,
      releasePerWeek: 4,
      maintenanceSharePct: 16,
    }),
    treatmentConfig: Object.freeze({
      strategy: "traditional-ci",
      interfaceVolatilityPct: 70,
      releasePerWeek: 4,
      maintenanceSharePct: 16,
    }),
    evaluate(stable, volatile) {
      const higherBurden = volatile.mean.maintenanceBurden > stable.mean.maintenanceBurden;
      const higherBacklog = volatile.mean.maintenanceBacklog > stable.mean.maintenanceBacklog;
      const lowerAutomationRoi = volatile.mean.automationRoi < stable.mean.automationRoi;
      return {
        passed: higherBurden && higherBacklog && lowerAutomationRoi,
        checks: { higherBurden, higherBacklog, lowerAutomationRoi },
        metrics: {
          stableMaintenanceBurden: stable.mean.maintenanceBurden,
          volatileMaintenanceBurden: volatile.mean.maintenanceBurden,
          stableBacklog: stable.mean.maintenanceBacklog,
          volatileBacklog: volatile.mean.maintenanceBacklog,
          stableAutomationRoi: stable.mean.automationRoi,
          volatileAutomationRoi: volatile.mean.automationRoi,
        },
      };
    },
  }),
  Object.freeze({
    id: "weak-oracle-coverage-gap",
    name: "Weak test oracles",
    epistemicStatus: "empirically-supported",
    supportingReferenceIds: Object.freeze([
      "kurmaku-2022-meta-analysis",
      "fraser-2015-evosuite-testers",
      "rojas-2015-unit-dev",
      "enoiu-2017-industrial-control",
    ]),
    expectedBehavior: "High structural code coverage coexists with poor defect detection when test assertions are weak.",
    steps: 16,
    baselineConfig: Object.freeze({
      strategy: "exploratory",
      automationSharePct: 0,
      exploratorySharePct: 90,
      maintenanceSharePct: 5,
      convertExploratoryToRegression: 0,
      oracleStrengthPct: 82,
      exploratoryExpertisePct: 78,
    }),
    treatmentConfig: Object.freeze({
      strategy: "generative",
      automationSharePct: 90,
      exploratorySharePct: 0,
      maintenanceSharePct: 10,
      oracleStrengthPct: 20,
    }),
    evaluate(exploratory, weakGenerative) {
      const highCodeCoverage = weakGenerative.mean.codeCoverage >= Math.max(0.70, exploratory.mean.codeCoverage + 0.15);
      const coverageDetectionGap = weakGenerative.mean.codeCoverage - weakGenerative.mean.actualDefectDetection >= 0.35;
      const weakerMutationThanCoverage = weakGenerative.mean.mutationScore < weakGenerative.mean.codeCoverage - 0.25;
      const lowerDetectionThanExploration = weakGenerative.mean.actualDefectDetection < exploratory.mean.actualDefectDetection;
      return {
        passed: highCodeCoverage && coverageDetectionGap && weakerMutationThanCoverage && lowerDetectionThanExploration,
        checks: { highCodeCoverage, coverageDetectionGap, weakerMutationThanCoverage, lowerDetectionThanExploration },
        metrics: {
          generativeCodeCoverage: weakGenerative.mean.codeCoverage,
          exploratoryCodeCoverage: exploratory.mean.codeCoverage,
          generativeActualDetection: weakGenerative.mean.actualDefectDetection,
          generativeMutationScore: weakGenerative.mean.mutationScore,
          exploratoryActualDetection: exploratory.mean.actualDefectDetection,
        },
      };
    },
  }),
  Object.freeze({
    id: "exploratory-ambiguous-defect-discovery",
    name: "Exploratory expertise",
    epistemicStatus: "empirically-supported",
    supportingReferenceIds: Object.freeze(["afzal-2015-exploratory", "sunman-2022-prerecorded-web"]),
    expectedBehavior: "Skilled exploratory testing discovers more ambiguous behavioral defects than equal-budget scripted manual testing.",
    steps: 16,
    baselineConfig: Object.freeze({
      strategy: "scripted-manual",
      orgArchetype: "startup",
      automationSharePct: 0,
      exploratorySharePct: 0,
      maintenanceSharePct: 5,
      exploratoryExpertisePct: 82,
    }),
    treatmentConfig: Object.freeze({
      strategy: "exploratory",
      orgArchetype: "startup",
      automationSharePct: 0,
      exploratorySharePct: 90,
      maintenanceSharePct: 5,
      exploratoryExpertisePct: 82,
    }),
    evaluate(scripted, exploratory) {
      const moreConfirmedDefects = exploratory.mean.uniqueConfirmedDefects > scripted.mean.uniqueConfirmedDefects;
      const higherSeverityWeighted = exploratory.mean.severityWeightedDiscovery > scripted.mean.severityWeightedDiscovery;
      // Coverage here measures persistent automated assets, absent in both human-only arms.
      return {
        passed: moreConfirmedDefects && higherSeverityWeighted,
        checks: { moreConfirmedDefects, higherSeverityWeighted },
        metrics: {
          scriptedConfirmedDefects: scripted.mean.uniqueConfirmedDefects,
          exploratoryConfirmedDefects: exploratory.mean.uniqueConfirmedDefects,
          scriptedBehavioralCoverage: scripted.mean.behavioralCoverage,
          exploratoryBehavioralCoverage: exploratory.mean.behavioralCoverage,
        },
      };
    },
  }),
  Object.freeze({
    id: "flakiness-triage-trust-erosion",
    name: "Increasing flakiness",
    epistemicStatus: "empirically-supported",
    supportingReferenceIds: Object.freeze(["micco-2016-flaky-google", "alshahwan-2024-testgen-llm"]),
    expectedBehavior: "Higher flakiness inflates false-positive CI noise and investigation load while eroding developer signal trust.",
    steps: 18,
    baselineConfig: Object.freeze({
      strategy: "traditional-ci",
      baseFlakinessPct: 3,
      maxCheckRetries: 0,
      quarantinePolicy: "none",
      investigationCapacityPct: 22,
    }),
    treatmentConfig: Object.freeze({
      strategy: "traditional-ci",
      baseFlakinessPct: 34,
      maxCheckRetries: 0,
      quarantinePolicy: "none",
      investigationCapacityPct: 14,
    }),
    evaluate(clean, flaky) {
      const higherFalsePositiveRate = flaky.mean.falsePositiveRate > clean.mean.falsePositiveRate;
      const lowerSignalTrust = flaky.mean.signalTrust < clean.mean.signalTrust;
      const moreIgnoredOrEscaped =
        flaky.mean.ignoredFailures > clean.mean.ignoredFailures ||
        flaky.mean.escapedDefects >= clean.mean.escapedDefects;
      return {
        passed: higherFalsePositiveRate && lowerSignalTrust && moreIgnoredOrEscaped,
        checks: { higherFalsePositiveRate, lowerSignalTrust, moreIgnoredOrEscaped },
        metrics: {
          cleanFalsePositiveRate: clean.mean.falsePositiveRate,
          flakyFalsePositiveRate: flaky.mean.falsePositiveRate,
          cleanSignalTrust: clean.mean.signalTrust,
          flakySignalTrust: flaky.mean.signalTrust,
          cleanIgnoredFailures: clean.mean.ignoredFailures,
          flakyIgnoredFailures: flaky.mean.ignoredFailures,
        },
      };
    },
  }),
  Object.freeze({
    id: "shared-agent-assumption-correlation",
    name: "Shared agent assumptions",
    epistemicStatus: "unvalidated-hypothesis",
    supportingReferenceIds: Object.freeze(["alshahwan-2024-testgen-llm", "fraser-2015-evosuite-testers"]),
    expectedBehavior: "Shared implementation/test agent context increases correlated specification errors and escapes relative to independent reviewed agent testing.",
    steps: 16,
    baselineConfig: Object.freeze({
      strategy: "ai-generated",
      agentSharePct: 85,
      sameAgentForTests: 1,
      differentModelFamily: 0,
      independentSpec: 0,
      propertyValidation: 0,
      humanAssertionReviewPct: 15,
    }),
    treatmentConfig: Object.freeze({
      strategy: "ai-generated",
      agentSharePct: 85,
      sameAgentForTests: 0,
      differentModelFamily: 1,
      independentSpec: 1,
      propertyValidation: 1,
      humanAssertionReviewPct: 80,
    }),
    evaluate(sharedAgent, independentAgent) {
      const fewerCorrelatedErrors = independentAgent.mean.correlatedErrors < sharedAgent.mean.correlatedErrors;
      const fewerEscapes = independentAgent.mean.escapedDefects <= sharedAgent.mean.escapedDefects;
      const higherQuality = independentAgent.mean.productionQuality > sharedAgent.mean.productionQuality;
      return {
        passed: fewerCorrelatedErrors && fewerEscapes && higherQuality,
        checks: { fewerCorrelatedErrors, fewerEscapes, higherQuality },
        metrics: {
          sharedCorrelatedErrors: sharedAgent.mean.correlatedErrors,
          independentCorrelatedErrors: independentAgent.mean.correlatedErrors,
          sharedEscapedDefects: sharedAgent.mean.escapedDefects,
          independentEscapedDefects: independentAgent.mean.escapedDefects,
          sharedProductionQuality: sharedAgent.mean.productionQuality,
          independentProductionQuality: independentAgent.mean.productionQuality,
        },
      };
    },
  }),
  Object.freeze({
    id: "maintenance-starvation-decay",
    name: "Maintenance starvation",
    epistemicStatus: "assumed-mechanism",
    supportingReferenceIds: Object.freeze(["dobslaw-2019-gui-roi", "micco-2016-flaky-google"]),
    expectedBehavior: "Starving test maintenance under ongoing interface evolution accelerates asset decay and degrades regression protection.",
    steps: 20,
    baselineConfig: Object.freeze({
      strategy: "traditional-ci",
      interfaceVolatilityPct: 48,
      maintenanceSharePct: 38,
      automationSharePct: 50,
      exploratorySharePct: 12,
      releasePerWeek: 5,
    }),
    treatmentConfig: Object.freeze({
      strategy: "traditional-ci",
      interfaceVolatilityPct: 48,
      maintenanceSharePct: 3,
      automationSharePct: 85,
      exploratorySharePct: 12,
      releasePerWeek: 5,
    }),
    evaluate(maintained, starved) {
      const higherAssetDecay = starved.mean.assetDecay > maintained.mean.assetDecay;
      const higherBacklog = starved.mean.maintenanceBacklog > maintained.mean.maintenanceBacklog;
      const worseProtection =
        starved.mean.regressionRecurrence >= maintained.mean.regressionRecurrence &&
        starved.mean.escapedDefects >= maintained.mean.escapedDefects &&
        (starved.mean.regressionRecurrence > maintained.mean.regressionRecurrence ||
          starved.mean.escapedDefects > maintained.mean.escapedDefects);
      return {
        passed: higherAssetDecay && higherBacklog && worseProtection,
        checks: { higherAssetDecay, higherBacklog, worseProtection },
        metrics: {
          maintainedAssetDecay: maintained.mean.assetDecay,
          starvedAssetDecay: starved.mean.assetDecay,
          maintainedBacklog: maintained.mean.maintenanceBacklog,
          starvedBacklog: starved.mean.maintenanceBacklog,
          maintainedEscapedDefects: maintained.mean.escapedDefects,
          starvedEscapedDefects: starved.mean.escapedDefects,
        },
      };
    },
  }),
]);

export function evaluateReferencePatterns({
  seeds = [11, 29, 47],
  overrides = {},
} = {}) {
  if (!Array.isArray(seeds) || !seeds.length) fail("Expected non-empty validation seeds");
  const results = REFERENCE_PATTERNS.map(pattern => {
    const extra = isObject(overrides[pattern.id]) ? overrides[pattern.id] : {};
    const baseline = runScenario({ ...pattern.baselineConfig, ...extra.baselineConfig }, pattern.steps, seeds);
    const treatment = runScenario({ ...pattern.treatmentConfig, ...extra.treatmentConfig }, pattern.steps, seeds);
    const outcome = pattern.evaluate(baseline, treatment);
    return {
      id: pattern.id,
      name: pattern.name,
      epistemicStatus: pattern.epistemicStatus,
      supportingReferenceIds: pattern.supportingReferenceIds,
      expectedBehavior: pattern.expectedBehavior,
      passed: outcome.passed,
      checks: outcome.checks,
      metrics: outcome.metrics,
    };
  });
  const failedPatterns = results.filter(r => !r.passed).map(r => r.id);
  return {
    seeds: [...seeds],
    totalCount: results.length,
    passedCount: results.length - failedPatterns.length,
    failedPatterns,
    allPassed: failedPatterns.length === 0,
    results,
  };
}

// Scenario diagnostics, not measurements. Range and both SDs are assumed tolerances.
export const EMPIRICAL_CALIBRATION_TARGETS = Object.freeze([
  Object.freeze({
    id: "alshahwan-2024-candidate-funnel",
    referenceId: "alshahwan-2024-testgen-llm",
    evidenceClass: "transferred",
    denominator: "All raw generated candidate tests in the simulation",
    transformation: "0.25 × 0.73 = 0.1825 only under an assumed one-class/one-candidate/one-recommendation mapping.",
    limitation: "Reels/Stories classes with any coverage gain and test-a-thon recommendations have different units and populations.",
    description: "Assured LLM test candidate acceptance rate after build, non-flakiness, protection, and human review filters",
    config: Object.freeze({ strategy: "ai-generated", agentSharePct: 80, humanAssertionReviewPct: 73, baseFlakinessPct: 12, oracleStrengthPct: 62 }),
    steps: 16,
    metric: "candidateAcceptanceRate",
    targetPoint: 0.1825,
    targetRange: Object.freeze([0.05, 0.45]),
    obsSd: 0.075,
    discrepancySd: 0.05,
  }),
  Object.freeze({
    id: "fraser-2015-coverage-without-oracle-gain",
    referenceId: "fraser-2015-evosuite-testers",
    evidenceClass: "synthetic",
    denominator: "Mean component structural coverage minus confirmed defects / introduced defects",
    transformation: "Difference of two simulated proportions; 0.58 is an assumed stress-test point.",
    limitation: "Relative coverage changes in Java experiments do not estimate this absolute cross-metric gap.",
    description: "Coverage gap (codeCoverage minus actualDefectDetection) under weak implementation-derived assertions",
    config: Object.freeze({ strategy: "generative", oracleStrengthPct: 22, automationSharePct: 90, exploratorySharePct: 0 }),
    steps: 14,
    derive: state => state.codeCoverage - state.actualDefectDetection,
    metric: "coverageDetectionGap",
    targetPoint: 0.58,
    targetRange: Object.freeze([0.25, 0.90]),
    obsSd: 0.14,
    discrepancySd: 0.10,
  }),
  Object.freeze({
    id: "dobslaw-2019-favorable-break-even",
    referenceId: "dobslaw-2019-gui-roi",
    evidenceClass: "synthetic",
    denominator: "Uncensored simulated SaaS runs, weeks since starting automation",
    transformation: "First cumulative avoided-incident benefit crossing automation cost; -1 is right-censored. Eight weeks is assumed.",
    limitation: "Weekly GUI labor-cost parity at 18 and 36 weeks is not an avoided-incident payback time.",
    description: "Finite automation break-even window (weeks) under frequent releases and moderate interface churn",
    config: Object.freeze({
      strategy: "traditional-ci",
      releasePerWeek: 8,
      interfaceVolatilityPct: 14,
      implementationCostMultiplierPct: 80,
      maintenanceSharePct: 22,
    }),
    steps: 24,
    metric: "breakEven",
    targetPoint: 8,
    targetRange: Object.freeze([2, 22]),
    obsSd: 4.0,
    discrepancySd: 3.0,
  }),
  Object.freeze({
    id: "micco-2016-flaky-false-alarm-share",
    referenceId: "micco-2016-flaky-google",
    evidenceClass: "synthetic",
    denominator: "All suite attempts, including retries",
    transformation: "Flaky-test or broken-assertion failures / all attempts; 0.34 is an assumed stress-test point.",
    limitation: "Neither flaky results / Google test runs nor flaky transitions / pass-to-fail transitions measure this share.",
    description: "False test alarms per attempted check, excluding infrastructure failures from the numerator",
    config: Object.freeze({ strategy: "traditional-ci", baseFlakinessPct: 28, maxCheckRetries: 0, quarantinePolicy: "none" }),
    steps: 16,
    metric: "falsePositiveRate",
    targetPoint: 0.34,
    targetRange: Object.freeze([0.10, 0.85]),
    obsSd: 0.12,
    discrepancySd: 0.07,
  }),
  Object.freeze({
    id: "sunman-2022-hybrid-exploratory-priming",
    referenceId: "sunman-2022-prerecorded-web",
    evidenceClass: "synthetic",
    denominator: "Components represented by the simulated suite and workload",
    transformation: "Mean oracle-weighted behavioral coverage; 0.65 is assumed.",
    limitation: "Web crawler reach conditioned on recorded traces gives a qualitative direction, not an absolute coverage target.",
    description: "Behavioral coverage proportion when human exploratory sessions seed automated regression protection",
    config: Object.freeze({
      strategy: "hybrid",
      exploratorySharePct: 30,
      automationSharePct: 50,
      agentSharePct: 20,
      convertExploratoryToRegression: 1,
      exploratoryExpertisePct: 78,
    }),
    steps: 16,
    metric: "behavioralCoverage",
    targetPoint: 0.65,
    targetRange: Object.freeze([0.35, 0.92]),
    obsSd: 0.09,
    discrepancySd: 0.06,
  }),
]);

export function computeImplausibility({ simulatedMean, simulatedSd = 0, targetPoint, obsSd = 1, discrepancySd = 0 }) {
  const denom = Math.sqrt(simulatedSd ** 2 + obsSd ** 2 + discrepancySd ** 2);
  if (!(denom > 0)) return 0;
  return Math.abs(simulatedMean - targetPoint) / denom;
}

export function evaluateEmpiricalCalibration({
  seeds = [13, 31, 53],
  implausibilityCutoff = 3.0,
  targets = EMPIRICAL_CALIBRATION_TARGETS,
} = {}) {
  const evaluations = targets.map(t => {
    const res = runScenario(t.config, t.steps, seeds);
    const derive = /** @type {any} */ (t).derive;
    const values = res.rows.map(r => (typeof derive === "function" ? derive(r) : r[t.metric]))
      .filter(v => Number.isFinite(v) && !(t.metric === "breakEven" && v < 0));
    const missingOrCensored = seeds.length - values.length;
    const simMean = mean(values);
    const simSd = sd(values);
    const implausibility = computeImplausibility({
      simulatedMean: simMean,
      simulatedSd: simSd,
      targetPoint: t.targetPoint,
      obsSd: t.obsSd,
      discrepancySd: t.discrepancySd,
    });
    const inRange = simMean >= t.targetRange[0] && simMean <= t.targetRange[1];
    return {
      id: t.id,
      referenceId: t.referenceId,
      metric: t.metric,
      evidenceClass: t.evidenceClass,
      denominator: t.denominator,
      transformation: t.transformation,
      limitation: t.limitation,
      uncertainty: { assumedTargetSd: t.obsSd, assumedDiscrepancySd: t.discrepancySd },
      missingOrCensored,
      simulatedMean: values.length ? Number(simMean.toFixed(3)) : null,
      simulatedSd: values.length > 1 ? Number(simSd.toFixed(3)) : null,
      targetPoint: t.targetPoint,
      targetRange: t.targetRange,
      inRange: values.length > 0 && inRange,
      implausibility: values.length ? Number(implausibility.toFixed(3)) : null,
      nonImplausible: values.length > 0 && !missingOrCensored && implausibility <= implausibilityCutoff,
    };
  });
  const failedTargets = evaluations.filter(e => !e.nonImplausible || !e.inRange).map(e => e.id);
  return {
    seeds: [...seeds],
    implausibilityCutoff,
    maxImplausibility: Math.max(0, ...evaluations.map(e => e.implausibility ?? 0)),
    failedTargets,
    allScenarioChecksPassed: failedTargets.length === 0,
    independentEvidence: false,
    evaluations,
  };
}

// History matching across uncertain structural parameters to characterize non-ruled-out-yet (NROY) space.
export function runHistoryMatching({
  candidates = 16,
  seed = 701,
  seeds = [17, 37],
  implausibilityCutoff = 3.0,
} = {}) {
  const rng = random(seed);
  const bounds = {
    oracleStrengthPct: [25, 92],
    interfaceVolatilityPct: [8, 65],
    maintenanceSharePct: [6, 42],
    baseFlakinessPct: [3, 34],
    humanAssertionReviewPct: [15, 90],
  };
  const draws = [];
  for (let i = 0; i < candidates; i++) {
    const theta = {
      oracleStrengthPct: Math.round(
        bounds.oracleStrengthPct[0] + rng() * (bounds.oracleStrengthPct[1] - bounds.oracleStrengthPct[0]),
      ),
      interfaceVolatilityPct: Math.round(
        bounds.interfaceVolatilityPct[0] + rng() * (bounds.interfaceVolatilityPct[1] - bounds.interfaceVolatilityPct[0]),
      ),
      maintenanceSharePct: Math.round(
        bounds.maintenanceSharePct[0] + rng() * (bounds.maintenanceSharePct[1] - bounds.maintenanceSharePct[0]),
      ),
      baseFlakinessPct: Math.round(
        bounds.baseFlakinessPct[0] + rng() * (bounds.baseFlakinessPct[1] - bounds.baseFlakinessPct[0]),
      ),
      humanAssertionReviewPct: Math.round(
        bounds.humanAssertionReviewPct[0] +
          rng() * (bounds.humanAssertionReviewPct[1] - bounds.humanAssertionReviewPct[0]),
      ),
    };
    const ci = runScenario(
      {
        strategy: "traditional-ci",
        oracleStrengthPct: theta.oracleStrengthPct,
        interfaceVolatilityPct: theta.interfaceVolatilityPct,
        maintenanceSharePct: theta.maintenanceSharePct,
        baseFlakinessPct: theta.baseFlakinessPct,
        releasePerWeek: 6,
      },
      16,
      seeds,
    );
    const llm = runScenario(
      {
        strategy: "ai-generated",
        agentSharePct: 80,
        oracleStrengthPct: theta.oracleStrengthPct,
        baseFlakinessPct: theta.baseFlakinessPct,
        humanAssertionReviewPct: theta.humanAssertionReviewPct,
      },
      12,
      seeds,
    );
    const impRoi = computeImplausibility({
      simulatedMean: ci.mean.automationRoi,
      simulatedSd: ci.sd.automationRoi,
      targetPoint: 0.35,
      obsSd: 0.45,
      discrepancySd: 0.30,
    });
    const impTrust = computeImplausibility({
      simulatedMean: ci.mean.signalTrust,
      simulatedSd: ci.sd.signalTrust,
      targetPoint: 0.72,
      obsSd: 0.14,
      discrepancySd: 0.08,
    });
    const impFunnel = computeImplausibility({
      simulatedMean: llm.mean.candidateAcceptanceRate,
      simulatedSd: llm.sd.candidateAcceptanceRate,
      targetPoint: 0.18,
      obsSd: 0.08,
      discrepancySd: 0.05,
    });
    const maxI = Math.max(impRoi, impTrust, impFunnel);
    draws.push({
      index: i,
      parameters: theta,
      maxImplausibility: Number(maxI.toFixed(3)),
      nonImplausible: maxI <= implausibilityCutoff,
    });
  }
  const nroy = draws.filter(d => d.nonImplausible);
  const parameterUncertainty = {};
  for (const key of Object.keys(bounds)) {
    const retained = nroy.map(d => d.parameters[key]);
    parameterUncertainty[key] = retained.length
      ? {
          priorRange: bounds[key],
          nroyRange: [Math.min(...retained), Math.max(...retained)],
          nroyMean: Number(mean(retained).toFixed(2)),
          nroySd: Number(sd(retained).toFixed(2)),
        }
      : { priorRange: bounds[key], nroyRange: null, nroyMean: null, nroySd: null };
  }
  return {
    candidates,
    evidenceClass: "synthetic",
    implausibilityCutoff,
    nroyCount: nroy.length,
    nroyFraction: Number((nroy.length / Math.max(1, candidates)).toFixed(3)),
    parameterUncertainty,
    draws,
  };
}

// Morris elementary-effects sensitivity analysis and collinearity-based non-identifiability diagnostics.
export function analyzeTestingSensitivity({
  trajectories = 4,
  seed = 907,
  seeds = [19, 41],
  steps = 14,
  outcomes = ["actualDefectDetection", "automationRoi", "signalTrust", "escapedDefects", "maintenanceBacklog"],
} = {}) {
  const rng = random(seed);
  const specs = [
    { name: "oracleStrengthPct", min: 25, max: 85, delta: 24 },
    { name: "interfaceVolatilityPct", min: 10, max: 66, delta: 24 },
    { name: "maintenanceSharePct", min: 6, max: 42, delta: 16 },
    { name: "baseFlakinessPct", min: 4, max: 32, delta: 14 },
    { name: "exploratorySharePct", min: 5, max: 45, delta: 18 },
    { name: "exploratoryExpertisePct", min: 35, max: 85, delta: 22 },
  ];

  const effects = Object.fromEntries(specs.map(s => [s.name, Object.fromEntries(outcomes.map(o => [o, []]))]));

  for (let t = 0; t < trajectories; t++) {
    const current = {
      strategy: "hybrid",
      automationSharePct: 50,
      agentSharePct: 20,
    };
    for (const s of specs) {
      current[s.name] = Math.round(s.min + rng() * (s.max - s.min));
    }
    let base = runScenario(current, steps, seeds).mean;
    for (const s of specs) {
      const up = current[s.name] + s.delta <= s.max;
      const nextVal = up ? current[s.name] + s.delta : current[s.name] - s.delta;
      const stepSigned = (nextVal - current[s.name]) / (s.max - s.min);
      const nextCfg = { ...current, [s.name]: clamp(nextVal, s.min, s.max) };
      const shifted = runScenario(nextCfg, steps, seeds).mean;
      for (const o of outcomes) {
        const ee = stepSigned !== 0 ? ((shifted[o] ?? 0) - (base[o] ?? 0)) / stepSigned : 0;
        effects[s.name][o].push(ee);
      }
      current[s.name] = nextCfg[s.name];
      base = shifted;
    }
  }

  const indices = {};
  const jacobianColumns = {};
  for (const s of specs) {
    indices[s.name] = {};
    jacobianColumns[s.name] = [];
    for (const o of outcomes) {
      const vals = effects[s.name][o];
      const mu = mean(vals);
      const muStar = mean(vals.map(Math.abs));
      const sigma = sd(vals);
      indices[s.name][o] = {
        mu: Number(mu.toFixed(3)),
        muStar: Number(muStar.toFixed(3)),
        sigma: Number(sigma.toFixed(3)),
      };
      jacobianColumns[s.name].push(mu);
    }
  }

  // Pairwise cosine similarity on normalized outcome gradients diagnoses locally collinear parameters.
  const scaleByOutcome = outcomes.map((_, idx) => {
    const norms = specs.map(s => Math.abs(jacobianColumns[s.name][idx]));
    return Math.max(1e-6, mean(norms));
  });
  const normalized = Object.fromEntries(
    specs.map(s => [s.name, jacobianColumns[s.name].map((v, idx) => v / scaleByOutcome[idx])]),
  );
  const collinearPairs = [];
  for (let i = 0; i < specs.length; i++) {
    for (let j = i + 1; j < specs.length; j++) {
      const a = normalized[specs[i].name];
      const b = normalized[specs[j].name];
      let dot = 0;
      let na = 0;
      let nb = 0;
      for (let k = 0; k < a.length; k++) {
        dot += a[k] * b[k];
        na += a[k] ** 2;
        nb += b[k] ** 2;
      }
      const cosine = na > 0 && nb > 0 ? dot / Math.sqrt(na * nb) : 0;
      if (Math.abs(cosine) >= 0.78) {
        collinearPairs.push({
          parameters: [specs[i].name, specs[j].name],
          cosineSimilarity: Number(cosine.toFixed(3)),
          interpretation:
            cosine < 0
              ? "Compensating parameters: opposing shifts produce similar aggregate trajectories unless intermediate telemetry separates them."
              : "Reinforcing parameters: joint identification requires orthogonal measurement channels.",
        });
      }
    }
  }

  return {
    trajectories,
    outcomes: [...outcomes],
    indices,
    identifiability: {
      collinearPairs,
      structuralNotes: [
        "interfaceVolatilityPct and maintenanceSharePct trade off directly in maintenanceBacklog unless churn and repair hours are logged separately.",
        "oracleStrengthPct and exploratoryExpertisePct jointly raise P(O|T) and P(R|O,T); separating them requires mutationScore / assertion telemetry alongside exploratory session logs.",
      ],
    },
  };
}

// Held-out intervention validation on strictly disjoint seeds and unseen regime configurations.
export function validateHeldOutInterventions({
  calibrationSeeds = [11, 29, 47],
  heldOutSeeds = [101, 137, 173],
} = {}) {
  const seen = new Set(calibrationSeeds);
  if (heldOutSeeds.some(s => seen.has(s))) {
    fail("Held-out intervention validation requires seeds disjoint from calibrationSeeds");
  }

  const interventions = [
    {
      id: "quarantine-and-repair-flaky-ci",
      description: "Enable proactive quarantine and expand maintenance/triage capacity in a flaky legacy enterprise suite",
      controlConfig: {
        strategy: "traditional-ci",
        orgArchetype: "legacy",
        baseFlakinessPct: 28,
        quarantinePolicy: "none",
        maintenanceSharePct: 10,
        investigationCapacityPct: 14,
      },
      interventionConfig: {
        strategy: "traditional-ci",
        orgArchetype: "legacy",
        baseFlakinessPct: 28,
        quarantinePolicy: "proactive",
        maintenanceSharePct: 30,
        investigationCapacityPct: 28,
      },
      steps: 18,
      metric: "signalTrust",
      expectedDirection: "increase",
    },
    {
      id: "independent-review-plus-exploration-for-agents",
      description: "Separate implementation/test agent context and add exploratory sessions in a high-frequency SaaS repo",
      controlConfig: {
        strategy: "ai-generated",
        orgArchetype: "saas",
        agentSharePct: 85,
        sameAgentForTests: 1,
        differentModelFamily: 0,
        humanAssertionReviewPct: 15,
      },
      interventionConfig: {
        strategy: "hybrid",
        orgArchetype: "saas",
        exploratorySharePct: 30,
        automationSharePct: 50,
        agentSharePct: 30,
        sameAgentForTests: 0,
        differentModelFamily: 1,
        independentSpec: 1,
        humanAssertionReviewPct: 80,
      },
      steps: 16,
      metric: "escapedDefects",
      expectedDirection: "decrease",
    },
  ];

  const results = interventions.map(spec => {
    const devControl = runScenario(spec.controlConfig, spec.steps, calibrationSeeds);
    const devTreated = runScenario(spec.interventionConfig, spec.steps, calibrationSeeds);
    const predictedDelta = devTreated.mean[spec.metric] - devControl.mean[spec.metric];

    const heldControl = runScenario(spec.controlConfig, spec.steps, heldOutSeeds);
    const heldTreated = runScenario(spec.interventionConfig, spec.steps, heldOutSeeds);
    const realizedDeltas = heldOutSeeds.map(
      (_, i) => heldTreated.rows[i][spec.metric] - heldControl.rows[i][spec.metric],
    );
    const realizedDelta = mean(realizedDeltas);
    const directionMatched =
      spec.expectedDirection === "increase"
        ? predictedDelta > 0 && realizedDelta > 0
        : predictedDelta < 0 && realizedDelta < 0;

    return {
      id: spec.id,
      metric: spec.metric,
      expectedDirection: spec.expectedDirection,
      predictedDelta: Number(predictedDelta.toFixed(3)),
      realizedHeldOutDelta: Number(realizedDelta.toFixed(3)),
      heldOutSd: Number(sd(realizedDeltas).toFixed(3)),
      directionMatched,
    };
  });

  const failedInterventions = results.filter(r => !r.directionMatched).map(r => r.id);
  return {
    calibrationSeeds: [...calibrationSeeds],
    heldOutSeeds: [...heldOutSeeds],
    evidenceClass: "synthetic",
    independentEvidence: false,
    failedInterventions,
    allDirectionsReplicated: failedInterventions.length === 0,
    results,
  };
}

export function verifyEvidenceCatalog(evidenceCatalog) {
  if (!isObject(evidenceCatalog) || evidenceCatalog.version !== 1 || evidenceCatalog.model !== "testing-effectiveness") {
    fail("Invalid testing-evidence catalog header");
  }
  const referenceIds = new Set((evidenceCatalog.references ?? []).map(r => r.id));
  const catalogPatternIds = new Set((evidenceCatalog.patterns ?? []).map(p => p.id));
  const missingPatterns = REFERENCE_PATTERNS.filter(p => !catalogPatternIds.has(p.id)).map(p => p.id);
  const brokenRefs = REFERENCE_PATTERNS.flatMap(p =>
    p.supportingReferenceIds.filter(ref => !referenceIds.has(ref)).map(ref => `${p.id}->${ref}`),
  );
  const invalidTargets = EMPIRICAL_CALIBRATION_TARGETS.filter(t => !referenceIds.has(t.referenceId) ||
    evidenceCatalog.scenarioChecks?.[t.id]?.evidenceClass !== t.evidenceClass ||
    evidenceCatalog.scenarioChecks?.[t.id]?.assumedSd?.[0] !== t.obsSd ||
    evidenceCatalog.scenarioChecks?.[t.id]?.assumedSd?.[1] !== t.discrepancySd ||
    evidenceCatalog.scenarioChecks?.[t.id]?.point !== t.targetPoint).map(t => t.id);
  for (const source of evidenceCatalog.references) for (const target of source.calibrationTargets) {
    if (!TESTING_EVIDENCE_CLASSES.includes(target.evidenceClass) || !target.denominator || !target.transformation)
      invalidTargets.push(target.id);
  }
  const invalidDiscrepancies = [];
  if (Array.isArray(evidenceCatalog.validationDiscrepancies)) {
    const byId = new Map(evidenceCatalog.validationDiscrepancies.map(d => [d.id, d]));
    for (const expected of TESTING_VALIDATION_DISCREPANCIES) {
      const actual = byId.get(expected.id);
      if (
        !actual ||
        actual.status !== expected.status ||
        actual.kind !== expected.kind ||
        !Array.isArray(actual.causes) ||
        !actual.causes.length ||
        actual.causes.some(c => !VALIDATION_DISCREPANCY_CAUSES.includes(c))
      ) {
        invalidDiscrepancies.push(expected.id);
      }
    }
  } else {
    invalidDiscrepancies.push(...TESTING_VALIDATION_DISCREPANCIES.map(d => d.id));
  }
  return {
    referenceCount: referenceIds.size,
    patternCount: catalogPatternIds.size,
    studyCount: Array.isArray(evidenceCatalog.studies) ? evidenceCatalog.studies.length : 0,
    discrepancyCount: Array.isArray(evidenceCatalog.validationDiscrepancies)
      ? evidenceCatalog.validationDiscrepancies.length
      : 0,
    missingPatterns,
    brokenRefs,
    invalidTargets,
    invalidDiscrepancies,
    valid:
      referenceIds.size >= 9 &&
      !missingPatterns.length &&
      !brokenRefs.length &&
      !invalidTargets.length &&
      !invalidDiscrepancies.length,
  };
}

export function reassessValidationDiscrepancies({
  calibrationSeeds = [11, 29, 47],
  heldOutSeeds = [101, 137, 173],
  patterns = null,
  heldOutInterventions = null,
} = {}) {
  const patternReport = patterns ?? evaluateReferencePatterns({ seeds: calibrationSeeds });
  const heldOutReport = heldOutInterventions ?? validateHeldOutInterventions({ calibrationSeeds, heldOutSeeds });
  const patternById = new Map(patternReport.results.map(r => [r.id, r]));
  const heldOutById = new Map(heldOutReport.results.map(r => [r.id, r]));

  // Counterfactual 1: interface-volatility-maintenance accrual liability & workload defect delta
  const volSpec = REFERENCE_PATTERNS.find(p => p.id === "interface-volatility-maintenance");
  const volStable = runScenario(volSpec.baselineConfig, volSpec.steps, calibrationSeeds);
  const volVolatile = runScenario(volSpec.treatmentConfig, volSpec.steps, calibrationSeeds);
  const stableIntroduced = volStable.mean.uniqueConfirmedDefects + volStable.mean.escapedDefects;
  const volatileIntroduced = volVolatile.mean.uniqueConfirmedDefects + volVolatile.mean.escapedDefects;
  const stableAccrualCost = volStable.mean.testingCost + volStable.mean.maintenanceBacklog;
  const volatileAccrualCost = volVolatile.mean.testingCost + volVolatile.mean.maintenanceBacklog;

  // Counterfactual 2: maintenance-starvation-decay with equalized new-asset creation budget (~31% of total budget)
  const starvSpec = REFERENCE_PATTERNS.find(p => p.id === "maintenance-starvation-decay");
  const equalizedStarved = runScenario({
    ...starvSpec.treatmentConfig,
    automationSharePct: 32,
    exploratorySharePct: 0,
  }, starvSpec.steps, calibrationSeeds);

  // Counterfactual 3: unconfounded agent independence on held-out seeds (fixed strategy & workload)
  const agentControlCfg = {
    strategy: "ai-generated",
    orgArchetype: "saas",
    agentSharePct: 85,
    sameAgentForTests: 1,
    differentModelFamily: 0,
    independentSpec: 0,
    humanAssertionReviewPct: 15,
  };
  const agentUnconfoundedCfg = {
    strategy: "ai-generated",
    orgArchetype: "saas",
    agentSharePct: 85,
    sameAgentForTests: 0,
    differentModelFamily: 1,
    independentSpec: 1,
    propertyValidation: 1,
    humanAssertionReviewPct: 80,
  };
  const agentCalCtrl = runScenario(agentControlCfg, 16, calibrationSeeds);
  const agentCalTrt = runScenario(agentUnconfoundedCfg, 16, calibrationSeeds);
  const agentHeldCtrl = runScenario(agentControlCfg, 16, heldOutSeeds);
  const agentHeldTrt = runScenario(agentUnconfoundedCfg, 16, heldOutSeeds);

  const counterexamples = {
    "weak-oracle-coverage-gap": {
      before: PHASE_2C_BASELINE_VALIDATION.metrics["weak-oracle-coverage-gap"],
      after: patternById.get("weak-oracle-coverage-gap")?.metrics ?? null,
      passedAfterConsolidation: Boolean(patternById.get("weak-oracle-coverage-gap")?.passed),
    },
    "interface-volatility-maintenance": {
      before: PHASE_2C_BASELINE_VALIDATION.metrics["interface-volatility-maintenance"],
      after: patternById.get("interface-volatility-maintenance")?.metrics ?? null,
      passedAfterConsolidation: Boolean(patternById.get("interface-volatility-maintenance")?.passed),
      exogenousIntroducedDefectDelta: Number((volatileIntroduced - stableIntroduced).toFixed(3)),
      unpaidBacklogDeltaUsd: Number((volVolatile.mean.maintenanceBacklog - volStable.mean.maintenanceBacklog).toFixed(3)),
      stableAccrualCostUsd: Number(stableAccrualCost.toFixed(3)),
      volatileAccrualCostUsd: Number(volatileAccrualCost.toFixed(3)),
    },
    "maintenance-starvation-decay": {
      before: PHASE_2C_BASELINE_VALIDATION.metrics["maintenance-starvation-decay"],
      after: patternById.get("maintenance-starvation-decay")?.metrics ?? null,
      passedAfterConsolidation: Boolean(patternById.get("maintenance-starvation-decay")?.passed),
      equalizedBudgetStarvedEscapedDefects: Number(equalizedStarved.mean.escapedDefects.toFixed(3)),
      rawStarvedEscapedDefects: Number((patternById.get("maintenance-starvation-decay")?.metrics?.starvedEscapedDefects ?? 0).toFixed(3)),
      maintainedEscapedDefects: Number((patternById.get("maintenance-starvation-decay")?.metrics?.maintainedEscapedDefects ?? 0).toFixed(3)),
    },
    "independent-review-plus-exploration-for-agents": {
      before: PHASE_2C_BASELINE_VALIDATION.metrics["independent-review-plus-exploration-for-agents"],
      after: heldOutById.get("independent-review-plus-exploration-for-agents") ?? null,
      passedAfterConsolidation: Boolean(heldOutById.get("independent-review-plus-exploration-for-agents")?.directionMatched),
      unconfoundedCalibrationEscapedDelta: Number((agentCalTrt.mean.escapedDefects - agentCalCtrl.mean.escapedDefects).toFixed(3)),
      unconfoundedHeldOutEscapedDelta: Number((agentHeldTrt.mean.escapedDefects - agentHeldCtrl.mean.escapedDefects).toFixed(3)),
      unconfoundedDirectionMatched:
        agentCalTrt.mean.escapedDefects < agentCalCtrl.mean.escapedDefects &&
        agentHeldTrt.mean.escapedDefects < agentHeldCtrl.mean.escapedDefects,
    },
  };

  const items = TESTING_VALIDATION_DISCREPANCIES.map(entry => ({
    ...entry,
    diagnostics: counterexamples[entry.id],
  }));

  return {
    taxonomy: VALIDATION_DISCREPANCY_CAUSES,
    beforeSummary: {
      patternsPassedCount: PHASE_2C_BASELINE_VALIDATION.patternsPassedCount,
      patternsTotalCount: PHASE_2C_BASELINE_VALIDATION.patternsTotalCount,
      failedPatterns: [...PHASE_2C_BASELINE_VALIDATION.failedPatterns],
      failedInterventions: [...PHASE_2C_BASELINE_VALIDATION.failedInterventions],
    },
    afterSummary: {
      patternsPassedCount: patternReport.passedCount,
      patternsTotalCount: patternReport.totalCount,
      failedPatterns: [...patternReport.failedPatterns],
      failedInterventions: [...heldOutReport.failedInterventions],
    },
    resolvedIds: items.filter(d => d.status === "resolved-by-consolidation").map(d => d.id),
    unresolvedIds: items.filter(d => d.status === "unresolved-scientific-limitation").map(d => d.id),
    discrepancies: items,
  };
}

export function runTestingValidationSuite(options = {}) {
  const calibrationSeeds = options.calibrationSeeds ?? [11, 29, 47];
  const heldOutSeeds = options.heldOutSeeds ?? [101, 137, 173];
  const patterns = evaluateReferencePatterns({ seeds: calibrationSeeds, overrides: options.patternOverrides });
  const calibration = evaluateEmpiricalCalibration({ seeds: calibrationSeeds });
  const historyMatching = runHistoryMatching({
    candidates: options.historyCandidates ?? 14,
    seeds: calibrationSeeds.slice(0, 2),
  });
  const sensitivity = analyzeTestingSensitivity({
    trajectories: options.sensitivityTrajectories ?? 3,
    seeds: calibrationSeeds.slice(0, 2),
  });
  const heldOutInterventions = validateHeldOutInterventions({ calibrationSeeds, heldOutSeeds });
  const discrepancyReassessment = reassessValidationDiscrepancies({
    calibrationSeeds,
    heldOutSeeds,
    patterns,
    heldOutInterventions,
  });
  const catalogCheck = options.evidenceCatalog ? verifyEvidenceCatalog(options.evidenceCatalog) : null;

  return {
    epistemicCategories: EPISTEMIC_CATEGORIES,
    evidenceClasses: TESTING_EVIDENCE_CLASSES,
    discrepancyCauses: VALIDATION_DISCREPANCY_CAUSES,
    epistemicRegistry: TESTING_EPISTEMIC_REGISTRY,
    patterns,
    calibration,
    historyMatching,
    sensitivity,
    heldOutInterventions,
    discrepancyReassessment,
    catalogCheck,
    limitations: TESTING_SCIENTIFIC_LIMITATIONS,
  };
}
