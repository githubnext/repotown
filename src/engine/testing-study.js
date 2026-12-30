import { createActionRuntime } from "./action-runtime.js";
import { defineActions } from "./actions.js";
import { frontier } from "./experiment-statistics.js";
import { fields, whole } from "./playbooks/manifest.js";
import {
  applyArchitecturalChange,
  chooseTestingAction,
  compactTestAssetCohorts,
  computeTestingMetrics,
  createAgentTestingBom,
  createLatentDefect,
  createTestAsset,
  createTestingBeliefState,
  createTestingLedger,
  DEFECT_CATEGORIES,
  evaluateCheckExecution,
  evaluateConditionalDetection,
  maintainTestAsset,
  observableDefects,
  quarantineTestAsset,
  reactivateTestAsset,
  resolveTestingPolicy,
  resolveTestingStrategy,
  retireTestAsset,
  runAgenticTestPipeline,
  runExploratorySession,
  TESTING_STRATEGIES,
  updateTestingBeliefs,
} from "./testing-model.js";
import { clamp, fail, hash, isObject, oneOf, random } from "./util.js";

export const ORG_ARCHETYPES = /** @type {const} */ ([
  "startup",
  "enterprise",
  "legacy",
  "saas",
  "regulated",
]);

export const QUARANTINE_POLICIES = /** @type {const} */ ([
  "none",
  "conservative",
  "proactive",
]);

export const DESIGN_ACTOR_OPTIONS = /** @type {const} */ ([
  "auto",
  "human",
  "adaptive-human",
  "human-properties",
  "algorithmic",
  "agent",
  "adaptive-agent",
]);

export const EXECUTION_ACTOR_OPTIONS = /** @type {const} */ ([
  "auto",
  "human",
  "automated",
  "generated",
  "agent",
]);

export const EVALUATION_ACTOR_OPTIONS = /** @type {const} */ ([
  "auto",
  "human",
  "assertions",
  "invariants",
  "explicit-oracles",
  "generated-assertions",
  "model-assisted",
]);

/**
 * Structural organizational profiles for Study F and cross-study calibration.
 * Avoids strategy-specific bonuses; only sets environmental & architectural context.
 * @type {Record<string, {
 *   components: number,
 *   revisionsPerWeek: number,
 *   incidentUnitCostUsd: number,
 *   environmentFidelity: number,
 *   requirementsQuality: number,
 *   volatilityScale: number,
 *   regressionCoupling: number,
 *   legacySeedAssets: number,
 *   legacyDebtPerAsset: number,
 *   legacyFlakiness: number,
 *   requiredCheckStrictness: number,
 *   deadlineOffset: number
 * }>}
 */
export const ARCHETYPE_PROFILES = Object.freeze({
  startup: {
    components: 4,
    revisionsPerWeek: 8,
    incidentUnitCostUsd: 1450,
    environmentFidelity: 0.68,
    requirementsQuality: 0.50,
    volatilityScale: 1.32,
    regressionCoupling: 0.92,
    legacySeedAssets: 2,
    legacyDebtPerAsset: 16,
    legacyFlakiness: 0.04,
    requiredCheckStrictness: 0.55,
    deadlineOffset: 0.14,
  },
  saas: {
    components: 6,
    revisionsPerWeek: 10,
    incidentUnitCostUsd: 2450,
    environmentFidelity: 0.82,
    requirementsQuality: 0.66,
    volatilityScale: 1.0,
    regressionCoupling: 1.0,
    legacySeedAssets: 6,
    legacyDebtPerAsset: 24,
    legacyFlakiness: 0.04,
    requiredCheckStrictness: 0.78,
    deadlineOffset: 0.04,
  },
  enterprise: {
    components: 8,
    revisionsPerWeek: 12,
    incidentUnitCostUsd: 4200,
    environmentFidelity: 0.78,
    requirementsQuality: 0.72,
    volatilityScale: 0.88,
    regressionCoupling: 1.15,
    legacySeedAssets: 12,
    legacyDebtPerAsset: 38,
    legacyFlakiness: 0.05,
    requiredCheckStrictness: 0.86,
    deadlineOffset: 0.0,
  },
  legacy: {
    components: 8,
    revisionsPerWeek: 8,
    incidentUnitCostUsd: 3400,
    environmentFidelity: 0.60,
    requirementsQuality: 0.54,
    volatilityScale: 0.95,
    regressionCoupling: 1.38,
    legacySeedAssets: 16,
    legacyDebtPerAsset: 110,
    legacyFlakiness: 0.14,
    requiredCheckStrictness: 0.68,
    deadlineOffset: 0.08,
  },
  regulated: {
    components: 6,
    revisionsPerWeek: 7,
    incidentUnitCostUsd: 7800,
    environmentFidelity: 0.86,
    requirementsQuality: 0.84,
    volatilityScale: 0.72,
    regressionCoupling: 1.05,
    legacySeedAssets: 10,
    legacyDebtPerAsset: 26,
    legacyFlakiness: 0.03,
    requiredCheckStrictness: 0.96,
    deadlineOffset: -0.08,
  },
});

const ALLOWED_STUDY_KEYS = [
  "strategy",
  "designActor",
  "executionActor",
  "evaluationActor",
  "orgArchetype",
  "testingBudgetHours",
  "automationSharePct",
  "exploratorySharePct",
  "maintenanceSharePct",
  "releasePerWeek",
  "interfaceVolatilityPct",
  "implementationCostMultiplierPct",
  "runnerPriceCentsPerMinute",
  "runnerCapacity",
  "oracleStrengthPct",
  "baseFlakinessPct",
  "maxCheckRetries",
  "quarantinePolicy",
  "investigationCapacityPct",
  "agentSharePct",
  "sameAgentForTests",
  "differentModelFamily",
  "independentSpec",
  "humanAssertionReviewPct",
  "propertyValidation",
  "historicalDefectReplay",
  "exploratoryExpertisePct",
  "convertExploratoryToRegression",
  "deadlinePressurePct",
  "adaptiveAllocation",
  "testSelectionPct",
  "maxHorizonWeeks",
];

function wholeDefault(val, min, max, fallback, label) {
  if (val === undefined) return fallback;
  whole(val, min, max, label);
  return /** @type {number} */ (val);
}

/**
 * @template {readonly string[]} T
 * @param {any} val
 * @param {T} list
 * @param {T[number]} fallback
 * @param {string} label
 * @returns {T[number]}
 */
function enumDefault(val, list, fallback, label) {
  if (val === undefined) return fallback;
  oneOf(val, list, label);
  return val;
}

export const TESTING_STUDY_METRICS = /** @type {const} */ ([
  "week",
  "uniqueConfirmedDefects",
  "severityWeightedDiscovery",
  "detectionProbability",
  "escapedDefects",
  "incidents",
  "regressionRecurrence",
  "avoidedDefects",
  "codeCoverage",
  "behavioralCoverage",
  "mutationScore",
  "actualDefectDetection",
  "productionQuality",
  "defectsPerHour",
  "costPerDiscovery",
  "marginalDiscoveryValue",
  "severityWeightedMdv",
  "detectionLatencyHours",
  "investigationLatencyHours",
  "ciTurnaroundMinutes",
  "runnerWaitMinutes",
  "flakinessRate",
  "falsePositiveRate",
  "failurePrecision",
  "testingCost",
  "totalCost",
  "netRoi",
  "automationRoi",
  "breakEven",
  "projectedBreakEven",
  "maintenanceBurden",
  "assetDecay",
  "obsoleteTests",
  "maintenanceBacklog",
  "uniqueManualDiscoveries",
  "uniqueAutomatedDiscoveries",
  "overlappingDiscoveries",
  "exploratoryConversionCount",
  "candidateAcceptanceRate",
  "usefulGenerationRate",
  "correlatedErrors",
  "signalTrust",
  "ignoredFailures",
  "testingAllocation",
  "deliveredFeatures",
  "humanWorkloadHours",
  "operationalRisk",
]);

/**
 * Validate and normalize study configuration.
 * @param {Record<string, any>} [input]
 */
export function testingStudySettings(input = {}) {
  const at = "testingStudy";
  if (!isObject(input)) fail(`${at} must be an object`);
  fields(input, ALLOWED_STUDY_KEYS, at);
  return {
    strategy: enumDefault(input.strategy, TESTING_STRATEGIES, "traditional-ci", `${at}.strategy`),
    designActor: enumDefault(input.designActor, DESIGN_ACTOR_OPTIONS, "auto", `${at}.designActor`),
    executionActor: enumDefault(input.executionActor, EXECUTION_ACTOR_OPTIONS, "auto", `${at}.executionActor`),
    evaluationActor: enumDefault(input.evaluationActor, EVALUATION_ACTOR_OPTIONS, "auto", `${at}.evaluationActor`),
    orgArchetype: enumDefault(input.orgArchetype, ORG_ARCHETYPES, "saas", `${at}.orgArchetype`),
    testingBudgetHours: wholeDefault(input.testingBudgetHours, 0, 120, 24, `${at}.testingBudgetHours`),
    automationSharePct: wholeDefault(input.automationSharePct, 0, 100, 55, `${at}.automationSharePct`),
    exploratorySharePct: wholeDefault(input.exploratorySharePct, 0, 100, 35, `${at}.exploratorySharePct`),
    maintenanceSharePct: wholeDefault(input.maintenanceSharePct, 0, 85, 20, `${at}.maintenanceSharePct`),
    releasePerWeek: wholeDefault(input.releasePerWeek, 1, 28, 4, `${at}.releasePerWeek`),
    interfaceVolatilityPct: wholeDefault(input.interfaceVolatilityPct, 0, 100, 22, `${at}.interfaceVolatilityPct`),
    implementationCostMultiplierPct: wholeDefault(input.implementationCostMultiplierPct, 25, 300, 100, `${at}.implementationCostMultiplierPct`),
    runnerPriceCentsPerMinute: wholeDefault(input.runnerPriceCentsPerMinute, 0, 60, 2, `${at}.runnerPriceCentsPerMinute`),
    runnerCapacity: wholeDefault(input.runnerCapacity, 1, 32, 6, `${at}.runnerCapacity`),
    oracleStrengthPct: wholeDefault(input.oracleStrengthPct, 5, 100, 72, `${at}.oracleStrengthPct`),
    baseFlakinessPct: wholeDefault(input.baseFlakinessPct, 0, 65, 5, `${at}.baseFlakinessPct`),
    maxCheckRetries: wholeDefault(input.maxCheckRetries, 0, 4, 1, `${at}.maxCheckRetries`),
    quarantinePolicy: enumDefault(input.quarantinePolicy, QUARANTINE_POLICIES, "conservative", `${at}.quarantinePolicy`),
    investigationCapacityPct: wholeDefault(input.investigationCapacityPct, 10, 150, 100, `${at}.investigationCapacityPct`),
    agentSharePct: wholeDefault(input.agentSharePct, 0, 100, 35, `${at}.agentSharePct`),
    sameAgentForTests: wholeDefault(input.sameAgentForTests, 0, 1, 0, `${at}.sameAgentForTests`),
    differentModelFamily: wholeDefault(input.differentModelFamily, 0, 1, 0, `${at}.differentModelFamily`),
    independentSpec: wholeDefault(input.independentSpec, 0, 1, 0, `${at}.independentSpec`),
    humanAssertionReviewPct: wholeDefault(input.humanAssertionReviewPct, 0, 100, 60, `${at}.humanAssertionReviewPct`),
    propertyValidation: wholeDefault(input.propertyValidation, 0, 1, 0, `${at}.propertyValidation`),
    historicalDefectReplay: wholeDefault(input.historicalDefectReplay, 0, 1, 0, `${at}.historicalDefectReplay`),
    exploratoryExpertisePct: wholeDefault(input.exploratoryExpertisePct, 10, 100, 68, `${at}.exploratoryExpertisePct`),
    convertExploratoryToRegression: wholeDefault(input.convertExploratoryToRegression, 0, 1, 1, `${at}.convertExploratoryToRegression`),
    deadlinePressurePct: wholeDefault(input.deadlinePressurePct, 0, 100, 28, `${at}.deadlinePressurePct`),
    adaptiveAllocation: wholeDefault(input.adaptiveAllocation, 0, 1, 0, `${at}.adaptiveAllocation`),
    testSelectionPct: wholeDefault(input.testSelectionPct, 10, 100, 100, `${at}.testSelectionPct`),
    maxHorizonWeeks: wholeDefault(input.maxHorizonWeeks, 4, 156, 104, `${at}.maxHorizonWeeks`),
  };
}

/**
 * Resolve strategy descriptor from declarative study parameters.
 * @param {ReturnType<typeof testingStudySettings>} settings
 */
export function resolveStudyTestingStrategy(settings) {
  /** @type {Record<string, any>} */
  const spec = { name: settings.strategy };
  if (settings.designActor !== "auto") spec.design = settings.designActor;
  if (settings.executionActor !== "auto") spec.execution = settings.executionActor;
  if (settings.evaluationActor !== "auto") spec.evaluation = settings.evaluationActor;
  return resolveTestingStrategy(spec);
}

/**
 * Generate an immutable common-random-number (CRN) workload calendar so all
 * strategies, sensitivity arms, and counterfactuals face identical product
 * revisions, latent defects, architectural churn, and infrastructure draws.
 *
 * @param {string | number} seed
 * @param {ReturnType<typeof testingStudySettings>} settings
 */
export function testingWorkloadCalendar(seed, settings) {
  const profile = ARCHETYPE_PROFILES[settings.orgArchetype] ?? ARCHETYPE_PROFILES.saas;
  const maxWeeks = Math.max(4, settings.maxHorizonWeeks);
  const componentIds = Array.from({ length: profile.components }, (_, i) => `comp-${i + 1}`);
  const volatilityBase = clamp((settings.interfaceVolatilityPct / 100) * profile.volatilityScale, 0, 1);
  const agentShare = clamp(settings.agentSharePct / 100, 0, 1);

  /** @type {Array<{
   *   week: number,
   *   revisions: Array<{
   *     id: string,
   *     ordinal: number,
   *     componentId: string,
   *     secondaryComponentId: string,
   *     authoredByAgent: boolean,
   *     authorVariant: string,
   *     interfaceDelta: number,
   *     dependencyDelta: number,
   *     behaviorDelta: number,
   *     defects: Array<ReturnType<typeof createLatentDefect>>,
   *     releaseGate: boolean
   *   }>
   * }>} */
  const weeks = [];

  /**
   * Lazily materialize a deterministic week on demand so short horizons never pay for 104-week calendars.
   * @param {number} week
   */
  function buildWeek(week) {
    const weekRng = random(`${seed}:testing-calendar:week:${week}`);
    const jitter = Math.floor(weekRng() * 3) - 1;
    const cadenceFactor = clamp(0.40 + 0.60 * (settings.releasePerWeek / 4), 0.38, 2.6);
    const revCount = Math.max(2, Math.round(profile.revisionsPerWeek * cadenceFactor) + jitter);
    const releaseStride = Math.max(1, Math.floor(revCount / Math.max(1, settings.releasePerWeek)));
    const revisions = [];

    for (let r = 0; r < revCount; r++) {
      const revId = `rev-${week}-${r + 1}`;
      const revRng = random(`${seed}:testing-calendar:${revId}`);
      const compIdx = Math.floor(revRng() * componentIds.length);
      const secondIdx = (compIdx + 1 + Math.floor(revRng() * Math.max(1, componentIds.length - 1))) % componentIds.length;
      const componentId = componentIds[compIdx];
      const secondaryComponentId = componentIds[secondIdx];
      const authoredByAgent = revRng() < agentShare;
      const authorVariant = authoredByAgent ? "copilot-impl-v1" : "human-author";

      const interfaceDelta = revRng() < volatilityBase
        ? clamp(0.14 + 0.52 * revRng() * volatilityBase, 0, 0.85)
        : clamp(0.02 * revRng(), 0, 0.05);
      const dependencyDelta = revRng() < volatilityBase * 0.65
        ? clamp(0.10 + 0.40 * revRng() * volatilityBase, 0, 0.75)
        : 0;
      const behaviorDelta = clamp(0.06 + 0.34 * revRng() * (0.4 + volatilityBase), 0, 0.80);

      // Latent defect arrival per revision across all 10 categories, scaling with release cadence pressure.
      const releasePressureBoost = clamp((settings.releasePerWeek - 4) * 0.012, -0.04, 0.16);
      const defectMean = clamp(
        0.34 + 0.04 * interfaceDelta + releasePressureBoost + 0.12 * (authoredByAgent ? 0.28 : 0) + 0.08 * (profile.regressionCoupling - 1),
        0.12,
        0.92,
      );
      const defects = [];
      const maxSlots = 2;
      for (let slot = 0; slot < maxSlots; slot++) {
        const slotProb = slot === 0 ? defectMean : defectMean * 0.26 * profile.regressionCoupling;
        if (revRng() >= slotProb) continue;

        const isRegression = slot === 1 || revRng() < clamp(0.24 * profile.regressionCoupling, 0.08, 0.52);
        const catRoll = revRng();
        /** @type {typeof DEFECT_CATEGORIES[number]} */
        let category;
        if (isRegression && catRoll < 0.35) {
          category = "regression";
        } else {
          const nonRegIdx = Math.floor(revRng() * DEFECT_CATEGORIES.length);
          category = DEFECT_CATEGORIES[nonRegIdx];
        }

        const regressionFlag = isRegression || category === "regression";
        const originSlot = 1 + Math.floor(revRng() * 4);
        const originDefectId = regressionFlag ? `origin:${componentId}:slot-${originSlot}` : null;

        const crossComp = category === "cross-component" || category === "integration-contract" || revRng() < 0.24;
        const severity = clamp(0.22 + 0.72 * Math.pow(revRng(), 1.25), 0.12, 0.98);
        const authorBom = authoredByAgent
          ? createAgentTestingBom(authorVariant, { instructions: `spec:${componentId}` })
          : undefined;
        const authorAssumptionFault = authoredByAgent && revRng() < 0.44;

        defects.push(createLatentDefect({
          id: `${revId}:d${slot + 1}`,
          seed: hash(`${seed}:${revId}:d${slot + 1}`),
          codeRevision: revId,
          severity,
          introducedAt: (week - 1) * 168 + Math.round((r / revCount) * 120),
          originDefectId,
          authorBom,
          authorAssumptionFault,
          discoverability: {
            category,
            regression: regressionFlag,
            affectedComponents: crossComp ? [componentId, secondaryComponentId] : [componentId],
          },
        }));
      }

      revisions.push({
        id: revId,
        ordinal: (week - 1) * profile.revisionsPerWeek + r + 1,
        componentId,
        secondaryComponentId,
        authoredByAgent,
        authorVariant,
        interfaceDelta,
        dependencyDelta,
        behaviorDelta,
        defects,
        releaseGate: ((r + 1) % releaseStride === 0) || r === revCount - 1,
      });
    }

    return { week, revisions };
  }

  /**
   * @param {number} index0
   */
  function getWeek(index0) {
    if (index0 < 0 || index0 >= maxWeeks) return null;
    while (weeks.length <= index0) {
      weeks.push(buildWeek(weeks.length + 1));
    }
    return weeks[index0];
  }

  return {
    seed: String(seed),
    maxWeeks,
    profile,
    componentIds,
    weeks,
    getWeek,
  };
}

/**
 * Execute one lightweight track (primary or CRN counterfactual) for a single week.
 * When `withActionsRuntime` is true, dispatches real GitHub Actions workflow runs
 * on `createActionRuntime` to model runner contention, retries, cancellations, and compute billing.
 *
 * @param {object} track
 * @param {object} weekEntry
 */
function advanceTrackOneWeek(track, weekEntry) {
  const {
    seed,
    settings,
    profile,
    componentIds,
    budgetScale,
    runtime,
    ledger,
  } = track;
  const week = weekEntry.week;
  const baseHours = settings.testingBudgetHours * budgetScale;
  const totalTeamEngineeringHours = 160; // 4-engineer squad @ 40h/week
  track.cumulativeTeamHours += totalTeamEngineeringHours;

  // Dynamic NPC allocation adjustment when adaptiveAllocation === 1.
  if (settings.adaptiveAllocation === 1 && week > 1) {
    const decision = chooseTestingAction(track.beliefs, {
      checkFailed: track.recentCheckFailures > 0,
      deadlinePressure: track.effectiveDeadlinePressure,
      maintenanceBacklogRatio: clamp(track.currentBacklogHours() / Math.max(4, baseHours), 0, 1),
      unguardedFixes: track.recentEscapedCount,
      changeAmbiguity: clamp(1 - track.lastBehavioralCoverage, 0, 1),
    });
    track.decisionsHistory.push({
      tick: week,
      checkFailed: false,
      decision: decision.decision,
    });
    if (decision.decision === "repair-or-quarantine-test") {
      track.dynamicMaintShare = clamp(track.dynamicMaintShare + 0.07, 0.08, 0.58);
    } else if (decision.decision === "perform-exploratory-testing") {
      track.dynamicExploratoryShare = clamp(track.dynamicExploratoryShare + 0.06, 0.12, 0.75);
      track.dynamicAutoShare = clamp(track.dynamicAutoShare - 0.04, 0.10, 0.85);
    } else if (decision.decision === "invest-in-automation" || decision.decision === "add-regression-protection") {
      track.dynamicAutoShare = clamp(track.dynamicAutoShare + 0.06, 0.10, 0.88);
    } else if (decision.decision === "defer-maintenance") {
      track.dynamicMaintShare = clamp(track.dynamicMaintShare - 0.05, 0.04, 0.55);
    }
  }

  track.recentCheckFailures = 0;
  track.recentEscapedCount = 0;

  const maintShare = clamp(track.dynamicMaintShare, 0, 0.85);
  const remainingShare = Math.max(0, 1 - maintShare);
  const autoShare = clamp(track.dynamicAutoShare, 0, 1) * remainingShare;
  const humanTestingShare = Math.max(0, remainingShare - autoShare);
  const exploratoryFractionOfHuman = track.resolvedStrategy.name === "exploratory"
    ? Math.max(0.75, settings.exploratorySharePct / 100)
    : track.resolvedStrategy.name === "scripted-manual"
      ? Math.min(0.15, settings.exploratorySharePct / 100)
      : clamp(track.dynamicExploratoryShare, 0, 1);

  const plannedMaintenanceHours = baseHours * maintShare;
  const plannedAutoInvestmentHours = baseHours * autoShare;
  const plannedExploratoryHours = baseHours * humanTestingShare * exploratoryFractionOfHuman;
  const plannedScriptedManualHours = baseHours * humanTestingShare * (1 - exploratoryFractionOfHuman);

  const strategyPolicy = {
    defaultStrategy: {
      name: settings.strategy,
      ...(settings.designActor !== "auto" && { design: settings.designActor }),
      ...(settings.executionActor !== "auto" && { execution: settings.executionActor }),
      ...(settings.evaluationActor !== "auto" && { evaluation: settings.evaluationActor }),
    },
  };

  const independence = {
    separateAgents: settings.sameAgentForTests === 0,
    differentModelFamilies: settings.differentModelFamily === 1,
    independentSpecifications: settings.independentSpec === 1,
    humanReview: settings.humanAssertionReviewPct > 15,
    humanReviewRigor: settings.humanAssertionReviewPct / 100,
    propertyBasedValidation: settings.propertyValidation === 1,
    historicalDefectReplay: settings.historicalDefectReplay === 1,
  };

  const testingAgentBom = settings.sameAgentForTests === 1
    ? createAgentTestingBom("copilot-impl-v1", { instructions: `spec:${componentIds[0]}` })
    : createAgentTestingBom(
        settings.differentModelFamily === 1 ? "independent-verifier-v2" : "copilot-test-v1",
        {
          family: settings.differentModelFamily === 1 ? "verifier-family-b" : "family-copilot-impl-v1",
          instructions: settings.independentSpec === 1 ? "independent-spec-oracle" : `spec:${componentIds[0]}`,
        },
      );

  // 1. Automated / agentic test creation investment for this week.
  const usesAutomatedAssets = (
    track.resolvedStrategy.execution !== "human" ||
    plannedAutoInvestmentHours >= 0.35
  ) && !(track.resolvedStrategy.name === "scripted-manual" && settings.automationSharePct === 0)
    && !(track.resolvedStrategy.name === "exploratory" && settings.automationSharePct === 0 && settings.convertExploratoryToRegression === 0);

  if (usesAutomatedAssets && week === 1 && budgetScale > 0) {
    const implMul = settings.implementationCostMultiplierPct / 100;
    const harnessSetupHours = 18.0 * implMul * budgetScale;
    track.allocationHours.automatedCreation += harnessSetupHours;
    track.humanWorkloadHours += harnessSetupHours;
    ledger.chargeEngineeringHours(
      "w1:harness-pipeline-setup",
      "implementation",
      harnessSetupHours,
      week,
      true,
    );
  }

  if (usesAutomatedAssets && plannedAutoInvestmentHours > 0.15) {
    const implMul = settings.implementationCostMultiplierPct / 100;
    const isAgenticStrategy =
      track.resolvedStrategy.name === "ai-generated" ||
      track.resolvedStrategy.name === "agentic-exploratory" ||
      track.resolvedStrategy.design === "agent" ||
      track.resolvedStrategy.design === "adaptive-agent";

    const unitCreationHours = clamp(
      (isAgenticStrategy ? 0.85 : 2.15) * implMul,
      0.30,
      9.0,
    );
    const candidatesCount = Math.min(10, Math.max(0, Math.floor(plannedAutoInvestmentHours / unitCreationHours)));
    const oracleStrength = settings.oracleStrengthPct / 100;
    const suiteFlakinessTarget = clamp(settings.baseFlakinessPct / 100, 0, 0.90);
    const perAssetFlakiness = clamp(1 - Math.pow(1 - suiteFlakinessTarget, 1 / 18), 0, 0.65);

    for (let c = 0; c < candidatesCount; c++) {
      const targetComp = componentIds[(week + c) % componentIds.length];
      const secondComp = componentIds[(week + c + 1) % componentIds.length];
      const activeCompAssets = track.assets.filter(a => a.status === "active" && a.componentIds.includes(targetComp));
      const existingCoverage = clamp(1 - Math.exp(-0.22 * activeCompAssets.length), 0, 0.96);

      if (isAgenticStrategy) {
        const authorBom = settings.agentSharePct >= 25
          ? createAgentTestingBom("copilot-impl-v1", { instructions: `spec:${targetComp}` })
          : undefined;
        const candidateRes = runAgenticTestPipeline({
          seed: hash(`${seed}:w${week}:cand:${c}`),
          candidateId: `ag-w${week}-${c + 1}`,
          agentCapability: track.resolvedStrategy.name === "agentic-exploratory" ? 0.82 : 0.74,
          strategy: track.resolvedStrategy.name,
          componentIds: [targetComp, secondComp],
          tick: week * 7,
          authorBom,
          testBom: testingAgentBom,
          independence,
          existingCoverage,
          requirementsQuality: clamp(profile.requirementsQuality + track.requirementsBonus, 0.20, 0.98),
          environmentFidelity: profile.environmentFidelity,
        });
        track.agenticHistory.push(candidateRes);
        const humanSupervisionHours = candidateRes.reviewHours + 0.15;
        track.allocationHours.automatedCreation += humanSupervisionHours;
        track.humanWorkloadHours += humanSupervisionHours;
        ledger.chargeEngineeringHours(
          `w${week}:cand:${c}:review`,
          "implementation",
          humanSupervisionHours,
          week,
          true,
        );
        ledger.charge(
          `w${week}:cand:${c}:inference`,
          "inference",
          candidateRes.inferenceCalls * ledger.pricing.agentInferencePerCall,
          week,
        );
        if (candidateRes.accepted && candidateRes.asset) {
          candidateRes.asset.oracleQuality = clamp(
            candidateRes.asset.oracleQuality * (0.15 + 0.85 * oracleStrength),
            0.04,
            0.98,
          );
          candidateRes.asset.behavioralCoverage = clamp(
            (candidateRes.asset.codeCoverage ?? 0.65) * (0.18 + 0.72 * candidateRes.asset.oracleQuality),
            0.05,
            0.90,
          );
          candidateRes.asset.mutationScore = clamp(
            candidateRes.asset.oracleQuality * (candidateRes.sharedAssumptionError ? 0.34 : 0.86),
            0.03,
            0.96,
          );
          candidateRes.asset.flakiness = clamp(
            Math.max(candidateRes.asset.flakiness * 0.35, perAssetFlakiness * 1.15),
            0,
            0.70,
          );
          track.assets.push(candidateRes.asset);
        }
      } else {
        const assetStrat = resolvePolicyStrategyForAsset(strategyPolicy, targetComp);
        const protectedSlot = `origin:${targetComp}:slot-${((week + c) % 4) + 1}`;
        const created = createTestAsset({
          id: `ci-w${week}-${c + 1}`,
          strategy: assetStrat,
          componentIds: c % 3 === 0 ? [targetComp, secondComp] : [targetComp],
          createdAt: week,
          implementationCost: unitCreationHours * ledger.pricing.engineerHourlyCost,
          oracleQuality: clamp(
            oracleStrength * (assetStrat === "property-based" ? 1.12 : 1.0),
            0.05,
            0.98,
          ),
          relevance: clamp(0.86 - 0.22 * existingCoverage, 0.35, 0.96),
          flakiness: clamp(
            perAssetFlakiness * (assetStrat === "generative" ? 1.25 : 0.85) * (settings.quarantinePolicy === "proactive" ? 0.65 : 1.0),
            0,
            0.65,
          ),
          redundancy: clamp(existingCoverage * 0.55, 0, 0.78),
          codeCoverage: clamp(0.56 - 0.16 * existingCoverage, 0.24, 0.82),
          behavioralCoverage: clamp(0.54 * oracleStrength * (1 - 0.25 * existingCoverage), 0.05, 0.82),
          mutationScore: clamp(oracleStrength * (assetStrat === "property-based" ? 0.92 : 0.78), 0.04, 0.96),
          protectedDefectIds: [protectedSlot],
        });
        track.assets.push(created);
        track.allocationHours.automatedCreation += unitCreationHours;
        track.humanWorkloadHours += unitCreationHours;
        ledger.chargeEngineeringHours(
          `w${week}:ci:${c}:impl`,
          "implementation",
          unitCreationHours,
          week,
          true,
        );
      }
    }
  }

  // 2. Process revisions, architectural churn, CI check execution, manual testing, and merges.
  // Aggregate weekly component churn so test asset decay reflects weekly architectural drift.
  /** @type {Map<string, { interfaceDelta: number, dependencyDelta: number, behaviorDelta: number }>} */
  const weeklyComponentChurn = new Map();
  for (const rev of weekEntry.revisions) {
    const prev = weeklyComponentChurn.get(rev.componentId) ?? { interfaceDelta: 0, dependencyDelta: 0, behaviorDelta: 0 };
    prev.interfaceDelta = clamp(prev.interfaceDelta + rev.interfaceDelta * 0.65, 0, 1);
    prev.dependencyDelta = clamp(prev.dependencyDelta + rev.dependencyDelta * 0.60, 0, 1);
    prev.behaviorDelta = clamp(prev.behaviorDelta + rev.behaviorDelta * 0.50, 0, 1);
    weeklyComponentChurn.set(rev.componentId, prev);
  }
  for (const [compId, churn] of weeklyComponentChurn.entries()) {
    if (churn.interfaceDelta > 0.02 || churn.dependencyDelta > 0.02 || churn.behaviorDelta > 0.05) {
      track.assets = track.assets.map(asset => {
        if (asset.status === "retired") return asset;
        return applyArchitecturalChange(asset, {
          changedComponents: [compId],
          interfaceVolatility: churn.interfaceDelta * 0.72,
          dependencyChurn: churn.dependencyDelta * 0.65,
          behaviorShift: churn.behaviorDelta * 0.55,
        });
      });
    }
  }

  // Run proactive weekly suite maintenance before revision checks when maintenance hours are budgeted.
  let remainingMaintHours = plannedMaintenanceHours;
  if (remainingMaintHours > 0.10) {
    const hourlyRate = ledger.pricing.engineerHourlyCost;
    const candidates = track.assets
      .map((a, idx) => ({ a, idx }))
      .filter(({ a }) => a.status !== "retired" && (a.maintenanceDebt > 5 || (a.brokenAssertion ?? 0) > 0.03 || a.flakiness > 0.02 || a.status === "quarantined"))
      .sort((x, y) => ((y.a.maintenanceDebt / hourlyRate) + (y.a.brokenAssertion ?? 0) + y.a.flakiness + (y.a.status === "quarantined" ? 0.5 : 0)) - ((x.a.maintenanceDebt / hourlyRate) + (x.a.brokenAssertion ?? 0) + x.a.flakiness + (x.a.status === "quarantined" ? 0.5 : 0)));

    for (const { a, idx } of candidates) {
      if (remainingMaintHours <= 0.05) break;
      if ((a.obsolescence ?? 0) > 0.72 && a.relevance < 0.22) {
        track.assets[idx] = retireTestAsset(a, week);
        continue;
      }
      const debtHours = a.maintenanceDebt / hourlyRate;
      const needed = Math.max(a.status === "quarantined" ? 0.65 : 0.20, debtHours + (a.status === "quarantined" ? 1.15 : 0));
      const spent = Math.min(remainingMaintHours, needed);
      const effortFraction = clamp(spent / needed, 0.15, 1);
      const { asset: repaired } = maintainTestAsset(a, {
        now: week,
        effortFraction,
        oracleImprovement: 0.04 * (settings.oracleStrengthPct / 100),
      });
      track.assets[idx] = repaired.status === "quarantined" && effortFraction >= 0.75 && repaired.flakiness <= 0.012 && (repaired.brokenAssertion ?? 0) <= 0.05
        ? reactivateTestAsset(repaired, week)
        : repaired;
      remainingMaintHours -= spent;
      track.allocationHours.maintenance += spent;
      track.humanWorkloadHours += spent;
      ledger.chargeEngineeringHours(
        `w${week}:maint:${a.id}`,
        "maintenance",
        spent,
        week,
        true,
      );
    }
  }

  const revCount = weekEntry.revisions.length;
  const scriptedHoursPerRev = revCount > 0 ? plannedScriptedManualHours / revCount : 0;
  let investigationRemainingHours = Math.max(
    0.5,
    (baseHours * 0.45 + 6.0) * (settings.investigationCapacityPct / 100),
  );

  let weekClockSeconds = (week - 1) * 7 * 86400;
  const stepStrideSeconds = Math.floor((5 * 86400) / Math.max(1, revCount));

  for (const rev of weekEntry.revisions) {
    weekClockSeconds += stepStrideSeconds;

    // Clone revision defects so primary & counterfactual tracks never mutate shared objects.
    const revDefects = rev.defects.map(d => structuredClone(d));
    for (const d of revDefects) track.defects.push(d);

    // Active test selection & prioritization subset.
    const activeAssets = track.assets.filter(a => a.status === "active");
    const selectionFraction = clamp(settings.testSelectionPct / 100, 0.1, 1);
    const prioritizedAssets = [...activeAssets].sort((a, b) => {
      const aMatch = a.componentIds.includes(rev.componentId) ? 1 : 0;
      const bMatch = b.componentIds.includes(rev.componentId) ? 1 : 0;
      if (aMatch !== bMatch) return bMatch - aMatch;
      return b.relevance - a.relevance;
    });
    const selectedCount = Math.max(
      0,
      Math.min(prioritizedAssets.length, Math.ceil(prioritizedAssets.length * selectionFraction)),
    );
    const selectedAssets = prioritizedAssets.slice(0, selectedCount);

    let revisionBlockedOrFixed = false;
    let checkTurnaroundSeconds = 0;

    // 2a. Automated GitHub Actions workflow + check execution.
    if (selectedAssets.length > 0 && (rev.releaseGate || track.resolvedStrategy.execution !== "human")) {
      const totalCohortUnits = selectedAssets.reduce((s, a) => s + (a.cohortSize ?? 1), 0);
      if (runtime && rev.releaseGate) {
        runtime.advance(weekClockSeconds);
        // Supersede previous in-flight run on rapid revision cadence when releasePerWeek is high.
        const workflowName = totalCohortUnits > 28 ? "ci-heavy" : "ci";
        runtime.publish({
          organization: "studio",
          enterprise: "example",
          repository: "studio/product",
          type: "pull_request",
          activity: "synchronize",
          actor: rev.authoredByAgent ? "bot" : "developer",
          sha: rev.id,
        }, workflowName);
      }

      const maxRetries = settings.maxCheckRetries;
      let finalAttemptResult = null;
      let attemptsUsed = 0;
      const openRevisionDefects = revDefects.filter(d => d.status === "latent");

      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        attemptsUsed++;
        const queuePressure = clamp(
          (totalCohortUnits / Math.max(1, settings.runnerCapacity * 12)) - 0.55,
          0,
          0.95,
        );
        const checkEval = evaluateCheckExecution({
          seed: hash(`${seed}:${rev.id}`),
          runKey: `${rev.id}:attempt:${attempt}`,
          assets: selectedAssets,
          defects: openRevisionDefects,
          environmentFidelity: clamp(profile.environmentFidelity + track.requirementsBonus * 0.25, 0.25, 0.98),
          requirementsQuality: clamp(profile.requirementsQuality + track.requirementsBonus, 0.20, 0.98),
          infrastructureFailureRate: 0.008,
          timeoutPressure: queuePressure * 0.22,
          priorExploratoryKnowledge: clamp((track.beliefs.componentFamiliarity[rev.componentId] ?? 0.2) * 0.65, 0, 0.95),
          independence,
          executionOrdinal: attempt,
        });
        finalAttemptResult = checkEval;
        checkTurnaroundSeconds += checkEval.observable.durationSeconds * (1 + 0.45 * queuePressure);

        // Charge test environment cost per check attempt.
        if (!runtime) {
          const fallbackComputeUsd = checkEval.observable.durationSeconds * ledger.pricing.runnerSecondCost;
          ledger.charge(`${rev.id}:a${attempt}:compute`, "compute", fallbackComputeUsd, week);
        }
        ledger.charge(
          `${rev.id}:a${attempt}:env`,
          "environment",
          0.06 * Math.min(8, Math.ceil(totalCohortUnits / 10)),
          week,
        );

        if (checkEval.observable.conclusion === "success") break;
        if (
          attempt < maxRetries &&
          (checkEval.observable.symptom === "intermittent-failure" ||
            checkEval.observable.symptom === "runner-error" ||
            track.beliefs.signalTrust < 0.86)
        ) {
          continue;
        }
        break;
      }

      if (finalAttemptResult) {
        const checkFailed = finalAttemptResult.observable.conclusion === "failure";
        let investigationHours = 0;

        if (checkFailed) {
          track.recentCheckFailures++;
          const actionChoice = chooseTestingAction(track.beliefs, {
            checkFailed: true,
            symptom: finalAttemptResult.observable.symptom,
            retriesUsed: maxRetries,
            maxRetries,
            deadlinePressure: track.effectiveDeadlinePressure,
            maintenanceBacklogRatio: clamp(track.currentBacklogHours() / Math.max(4, baseHours), 0, 1),
            unguardedFixes: track.recentEscapedCount,
            changeAmbiguity: clamp(rev.behaviorDelta, 0.1, 0.95),
          });
          track.decisionsHistory.push({
            tick: week,
            checkFailed: true,
            decision: actionChoice.decision,
          });

          const bypassedOrIgnored = actionChoice.decision === "accept-release-risk";

          if (!bypassedOrIgnored && investigationRemainingHours > 0.12) {
            const neededHours = finalAttemptResult.latent.underlyingCause === "flaky-test"
              ? 0.45
              : finalAttemptResult.latent.underlyingCause === "broken-assertion"
                ? 0.60
                : 0.75;
            investigationHours = Math.min(investigationRemainingHours, neededHours);
            investigationRemainingHours -= investigationHours;
            track.allocationHours.triage += investigationHours;
            track.humanWorkloadHours += investigationHours;
            ledger.chargeEngineeringHours(
              `${rev.id}:triage`,
              "triage",
              investigationHours,
              week,
              true,
            );

            const trueAlarm = finalAttemptResult.latent.underlyingCause === "genuine-defect";
            track.beliefs = updateTestingBeliefs(track.beliefs, {
              type: "investigation-outcome",
              genuineDefect: trueAlarm,
              cause: finalAttemptResult.latent.underlyingCause,
            });

            if (trueAlarm && finalAttemptResult.latent.detectedDefects.length > 0) {
              const confirmHour = (week - 1) * 168 + 18 + Math.round(checkTurnaroundSeconds / 3600) + investigationHours;
              const detectedIdSet = new Set(finalAttemptResult.latent.detectedDefects);
              for (const d of revDefects) {
                if (detectedIdSet.has(d.id)) {
                  confirmDefectInTrack(d, "automated", confirmHour);
                }
              }
              revisionBlockedOrFixed = true;
            } else if (!trueAlarm) {
              // Triage repair + quarantine policy handling on flaky or broken test assets!
              applyQuarantinePolicyToFailingAssets(
                track,
                finalAttemptResult.latent.flakyAssetIds,
                finalAttemptResult.latent.brokenAssetIds,
                week,
              );
            }
          } else {
            // Failure signal ignored or bypassed under low trust / deadline pressure / exhausted triage!
            track.ignoredFailuresCount++;
            track.beliefs = updateTestingBeliefs(track.beliefs, { type: "uninvestigated-failure" });
          }
        } else if (finalAttemptResult.observable.conclusion === "success") {
          track.beliefs = updateTestingBeliefs(track.beliefs, { type: "clean-check" });
        }

        track.checkHistory.push({
          revId: rev.id,
          week,
          attempts: attemptsUsed,
          conclusion: finalAttemptResult.observable.conclusion,
          underlyingCause: finalAttemptResult.latent.underlyingCause,
          durationSeconds: finalAttemptResult.observable.durationSeconds,
          turnaroundSeconds: checkTurnaroundSeconds,
          investigationHours,
        });

        // Release delay cost when check turnaround + retries exceed normal flow window.
        if (checkTurnaroundSeconds > 420 && rev.releaseGate) {
          const delayedHours = (checkTurnaroundSeconds - 420) / 3600;
          ledger.charge(
            `${rev.id}:release-delay`,
            "releaseDelay",
            delayedHours * ledger.pricing.releaseDelayHourCost * 0.25,
            week,
          );
        }
      }
    }

    // 2b. Scripted manual testing on revision/release gate when manual hours are budgeted.
    if (scriptedHoursPerRev > 0.04) {
      const designOverhead = rev.ordinal <= profile.revisionsPerWeek ? scriptedHoursPerRev * 0.28 : scriptedHoursPerRev * 0.08;
      const execHours = scriptedHoursPerRev - designOverhead;
      track.allocationHours.manualScripted += scriptedHoursPerRev;
      track.humanWorkloadHours += scriptedHoursPerRev;
      ledger.chargeEngineeringHours(`${rev.id}:manual-design`, "design", designOverhead, week, true);
      ledger.chargeEngineeringHours(`${rev.id}:manual-exec`, "manualExecution", execHours, week, true);

      const oracleQ = clamp((settings.oracleStrengthPct / 100) * 0.92, 0.12, 0.96);
      for (const defect of revDefects) {
        if (defect.status === "escaped") continue;
        const det = evaluateConditionalDetection(defect, {
          seed: hash(`${seed}:manual:${rev.id}`),
          strategy: "scripted-manual",
          codeCoverage: clamp(0.32 + 0.35 * Math.min(1, execHours / 1.2), 0.10, 0.82),
          behavioralCoverage: clamp(0.30 + 0.34 * Math.min(1, execHours / 1.2), 0.10, 0.80),
          relevance: clamp(0.68 + 0.20 * (profile.requirementsQuality + track.requirementsBonus), 0.25, 0.95),
          oracleQuality: oracleQ,
          npcExpertise: 0.62,
          componentFamiliarity: clamp(track.beliefs.componentFamiliarity[rev.componentId] ?? 0.55, 0.15, 0.95),
          availableTimeHours: clamp(execHours, 0.08, 3.0),
          environmentFidelity: profile.environmentFidelity,
          requirementsQuality: clamp(profile.requirementsQuality + track.requirementsBonus, 0.20, 0.98),
          scenarioKey: `scripted-plan:${rev.componentId}:v${Math.floor(week / 4)}`,
          codeRevision: rev.behaviorDelta > 0.32 ? rev.id : `stable:${rev.componentId}`,
        });
        if (det.detected) {
          const confirmHour = (week - 1) * 168 + 32;
          confirmDefectInTrack(defect, "manual", confirmHour);
          revisionBlockedOrFixed = true;
        }
      }
    }

    // Track delivered product features (revisions integrated; blocked ones require quick fix effort).
    if (!revisionBlockedOrFixed || track.effectiveDeadlinePressure < 0.85) {
      track.deliveredFeatures++;
    }
  }

  // Advance real GitHub Actions runtime to end of week and charge exact incremental runner cost once.
  if (runtime) {
    const weekEndSeconds = week * 7 * 86400;
    runtime.advance(weekEndSeconds);
    runtime.check();
    const inspected = runtime.inspect();
    const cumulativeRunnerUsd = inspected.totals.cost + inspected.totals.infrastructure;
    const deltaUsd = Math.max(0, cumulativeRunnerUsd - track.lastChargedRuntimeUsd);
    track.lastChargedRuntimeUsd = cumulativeRunnerUsd;
    if (deltaUsd > 0) {
      ledger.charge(`w${week}:actions-pool`, "compute", deltaUsd, week);
    }
    track.latestQueueWaitSeconds = inspected.resources?.eligibleWait ?? inspected.queueLatency?.mean ?? 0;
    track.latestRuntimeLatencyP95 = inspected.queueLatency?.p95 ?? 0;
  }

  // 3. Exploratory testing sessions (human or agentic exploratory) across active defects!
  // Recover fatigue partly between weeks before running new exploratory charters.
  updateTestingBeliefs(track.beliefs, { type: "rest" });
  const isAgenticExploratory =
    track.resolvedStrategy.name === "agentic-exploratory" ||
    track.resolvedStrategy.design === "adaptive-agent";
  const totalExploratoryHours = plannedExploratoryHours +
    (isAgenticExploratory ? plannedAutoInvestmentHours * 0.35 : 0);

  if (totalExploratoryHours > 0.20) {
    const weekStartHour = (week - 1) * 168;
    // Prioritize components modified this week across multiple exploratory charters!
    const changedComps = [...new Set(weekEntry.revisions.map(r => r.componentId))];
    const charterPool = changedComps.length > 0
      ? [...changedComps, ...componentIds.filter(c => !changedComps.includes(c))]
      : componentIds;
    const charterCount = clamp(Math.ceil(totalExploratoryHours / 3.0), 1, charterPool.length);
    const hoursPerCharter = totalExploratoryHours / charterCount;
    const allowRegressionConversion =
      settings.convertExploratoryToRegression === 1 &&
      !(track.resolvedStrategy.name === "scripted-manual" && settings.automationSharePct === 0);

    const currentWeekPool = track.defects.filter(
      d => d.status === "latent" || d.status === "suspected" || (d.status === "confirmed" && d.introducedAt >= weekStartHour),
    );
    const alreadyConfirmedIds = new Set(currentWeekPool.filter(d => d.status === "confirmed").map(d => d.id));
    for (const d of currentWeekPool) {
      if (alreadyConfirmedIds.has(d.id)) d.status = "latent";
    }

    const sessionStrat = isAgenticExploratory ? "agentic-exploratory" : "exploratory";
    let totalDocGain = 0;
    let totalReqGain = 0;
    const discoveredIdSet = new Set();
    const newRegressionAssets = [];

    for (let cIdx = 0; cIdx < charterCount; cIdx++) {
      const sessionComp = charterPool[(week + cIdx - 1) % charterPool.length];
      const expRes = runExploratorySession({
        seed: hash(`${seed}:exp:${week}:${cIdx}`),
        sessionId: `w${week}:${sessionComp}:${cIdx}`,
        tick: (week - 1) * 168 + 44 + cIdx * 3,
        defects: currentWeekPool,
        beliefs: track.beliefs,
        component: sessionComp,
        hours: hoursPerCharter,
        environmentFidelity: profile.environmentFidelity,
        requirementsQuality: clamp(profile.requirementsQuality + track.requirementsBonus, 0.20, 0.98),
        documentationCapital: track.documentationCapital,
        sessionOrdinalOnRevision: 0,
        convertDiscoveries: allowRegressionConversion,
        strategy: sessionStrat,
      });
      totalDocGain += expRes.documentationGain;
      totalReqGain += expRes.requirementsClarityGain;
      for (const did of expRes.discoveredDefects) discoveredIdSet.add(did);
      for (const ra of expRes.createdRegressionAssets) newRegressionAssets.push(ra);
    }

    for (const d of currentWeekPool) {
      if (alreadyConfirmedIds.has(d.id)) d.status = "confirmed";
    }

    if (isAgenticExploratory) {
      const humanShare = totalExploratoryHours * 0.30;
      track.allocationHours.exploratory += humanShare;
      track.humanWorkloadHours += humanShare;
      ledger.chargeEngineeringHours(`w${week}:ag-exp:human`, "manualExecution", humanShare, week, true);
      ledger.charge(
        `w${week}:ag-exp:inf`,
        "inference",
        Math.ceil(totalExploratoryHours * 4) * ledger.pricing.agentInferencePerCall,
        week,
      );
    } else {
      track.allocationHours.exploratory += totalExploratoryHours;
      track.humanWorkloadHours += totalExploratoryHours;
      ledger.chargeEngineeringHours(`w${week}:exp:design`, "design", totalExploratoryHours * 0.30, week, true);
      ledger.chargeEngineeringHours(`w${week}:exp:exec`, "manualExecution", totalExploratoryHours * 0.70, week, true);
    }

    track.documentationCapital = clamp(track.documentationCapital + totalDocGain, 0, 1.5);
    track.requirementsBonus = clamp(track.requirementsBonus + totalReqGain, 0, 0.32);

    for (const d of currentWeekPool) {
      if (discoveredIdSet.has(d.id)) {
        confirmDefectInTrack(d, isAgenticExploratory ? "automated" : "manual", (week - 1) * 168 + 48);
      }
    }

    if (newRegressionAssets.length > 0) {
      track.exploratoryConversionCount += newRegressionAssets.length;
      for (const regAsset of newRegressionAssets) {
        regAsset.createdAt = week;
        regAsset.lastMaintainedAt = week;
        track.assets.push(regAsset);
        const convHours = 0.55 * (settings.implementationCostMultiplierPct / 100);
        track.allocationHours.automatedCreation += convHours;
        track.humanWorkloadHours += convHours;
        ledger.chargeEngineeringHours(
          `w${week}:conv:${regAsset.id}`,
          "implementation",
          convHours,
          week,
          true,
        );
      }
    }
  }

  // 4. Bound test asset count via cohort compaction for enterprise-scale performance.
  if (track.assets.length > 28) {
    track.assets = compactTestAssetCohorts(track.assets, 20);
  }

  // 5. Uncaught defects from this week's revisions escape into production at release!
  const newlyEscaped = [];
  for (const d of track.defects) {
    if (d.status === "latent") {
      d.status = "escaped";
      newlyEscaped.push(d);
    }
  }
  track.recentEscapedCount = newlyEscaped.length;

  for (const esc of newlyEscaped) {
    track.beliefs = updateTestingBeliefs(track.beliefs, {
      type: "escaped-defect",
      severity: esc.severity,
    });
    let incidentUsd;
    if (esc.severity >= 0.42) {
      track.incidentsCount++;
      incidentUsd = profile.incidentUnitCostUsd * (0.45 + esc.severity);
    } else {
      incidentUsd = profile.incidentUnitCostUsd * 0.18 * esc.severity;
    }
    track.incidentRemediationCostUsd += incidentUsd;
    ledger.charge(`esc:${esc.id}:remed`, "incidentRemediation", incidentUsd, week);
  }

  track.beliefs = updateTestingBeliefs(track.beliefs, {
    type: "maintenance-backlog",
    backlogRatio: clamp(track.currentBacklogHours() / Math.max(4, baseHours), 0, 1),
  });

  const activeNow = track.assets.filter(a => a.status === "active");
  track.lastBehavioralCoverage = activeNow.length > 0
    ? clamp(1 - activeNow.reduce((p, a) => p * (1 - 0.45 * clamp(a.behavioralCoverage * (1 - a.obsolescence), 0, 0.92)), 1), 0, 0.99)
    : 0;
  track.week = week;
}

/**
 * Resolve asset-level strategy name from policy.
 * @param {object} policy
 * @param {string} componentId
 */
function resolvePolicyStrategyForAsset(policy, componentId) {
  const res = resolveTestingPolicy(policy, { component: componentId, stage: "pull_request" });
  return TESTING_STRATEGIES.includes(/** @type {any} */ (res.name)) ? res.name : "traditional-ci";
}

/**
 * Mark a defect confirmed (or record overlapping multi-strategy discovery if already confirmed in the same revision window).
 * @param {any} defect
 * @param {"manual" | "automated"} channel
 * @param {number} confirmHour
 */
function confirmDefectInTrack(defect, channel, confirmHour) {
  if (!defect.discoveredBy.includes(channel)) {
    defect.discoveredBy.push(channel);
  }
  if (defect.status === "latent") {
    defect.status = "confirmed";
    defect.confirmedAt = confirmHour;
    defect.observableEvidence = {
      channel,
      confirmedAt: confirmHour,
    };
  }
}

/**
 * Apply configured quarantine policy to flaky or broken test assets after triage.
 * @param {any} track
 * @param {string[]} flakyIds
 * @param {string[]} brokenIds
 * @param {number} week
 */
function applyQuarantinePolicyToFailingAssets(track, flakyIds, brokenIds, week) {
  const policy = track.settings.quarantinePolicy;
  const maintAllocated = track.settings.maintenanceSharePct > 0;
  const flakySet = new Set(flakyIds);
  const brokenSet = new Set(brokenIds);

  track.assets = track.assets.map(asset => {
    if (asset.status !== "active") return asset;
    // When engineers triage a broken assertion and maintenance isn't completely starved, they update the broken assertion on the PR.
    let updated = asset;
    if (brokenSet.has(asset.id)) {
      const repairRatio = maintAllocated ? 0.18 : 0.72;
      updated = {
        ...asset,
        brokenAssertion: clamp((asset.brokenAssertion ?? 0) * repairRatio, 0, 0.95),
        maintenanceDebt: Math.max(0, asset.maintenanceDebt * (maintAllocated ? 0.65 : 0.92)),
      };
    }
    if (policy === "none") return updated;
    if (policy === "proactive" && (flakySet.has(updated.id) || brokenSet.has(updated.id))) {
      if (updated.flakiness >= 0.008 || (updated.brokenAssertion ?? 0) >= 0.08) {
        return quarantineTestAsset(updated, week);
      }
    }
    if (policy === "conservative" && (flakySet.has(updated.id) || brokenSet.has(updated.id))) {
      const strikes = (updated.flakeStrikes ?? 0) + (flakySet.has(updated.id) ? 1 : 0);
      const withStrike = { ...updated, flakeStrikes: strikes };
      if (strikes >= 2 || withStrike.flakiness >= 0.028 || ((withStrike.brokenAssertion ?? 0) >= 0.18 && withStrike.maintenanceDebt >= 25)) {
        return quarantineTestAsset(withStrike, week);
      }
      return withStrike;
    }
    return updated;
  });
}

/**
 * Create a mutable simulation track (primary or CRN counterfactual).
 * @param {object} params
 * @param {string} params.seed
 * @param {ReturnType<typeof testingStudySettings>} params.settings
 * @param {ReturnType<typeof testingWorkloadCalendar>} params.calendar
 * @param {number} params.budgetScale
 * @param {boolean} params.withActionsRuntime
 */
function createTrack({ seed, settings, calendar, budgetScale, withActionsRuntime }) {
  const { profile, componentIds } = calendar;
  const resolvedStrategy = resolveStudyTestingStrategy(settings);
  const runnerUsdPerSecond = (settings.runnerPriceCentsPerMinute / 100) / 60;
  const ledger = createTestingLedger({
    engineerHourlyCost: 95,
    opportunityMultiplier: 0.35,
    runnerSecondCost: runnerUsdPerSecond,
    agentInferencePerCall: 0.45,
    environmentHourCost: 6.5,
    releaseDelayHourCost: 140,
  });

  // Seed existing suite assets (e.g., larger & flakier in legacy orgs, lean in startups).
  /** @type {Array<ReturnType<typeof createTestAsset>>} */
  const assets = [];
  const seedCount = budgetScale > 0 && settings.automationSharePct > 0
    ? profile.legacySeedAssets
    : (settings.orgArchetype === "legacy" && budgetScale > 0 ? Math.ceil(profile.legacySeedAssets / 2) : 0);

  const seedSuiteFlake = clamp(1 - Math.pow(1 - clamp(settings.baseFlakinessPct / 100, 0, 0.90), 1 / 18), 0, 0.65);
  for (let i = 0; i < seedCount; i++) {
    const comp = componentIds[i % componentIds.length];
    assets.push(createTestAsset({
      id: `seed-asset-${i + 1}`,
      strategy: "traditional-ci",
      componentIds: [comp],
      createdAt: 0,
      implementationCost: 1.8 * ledger.pricing.engineerHourlyCost,
      maintenanceDebt: profile.legacyDebtPerAsset,
      oracleQuality: clamp((settings.oracleStrengthPct / 100) * (settings.orgArchetype === "legacy" ? 0.78 : 0.94), 0.10, 0.96),
      relevance: settings.orgArchetype === "legacy" ? 0.62 : 0.84,
      flakiness: clamp(Math.max(seedSuiteFlake, profile.legacyFlakiness * 0.25), 0, 0.65),
      obsolescence: settings.orgArchetype === "legacy" ? 0.28 : 0.06,
      codeCoverage: 0.44,
      behavioralCoverage: 0.36 * (settings.oracleStrengthPct / 100),
      mutationScore: 0.68 * (settings.oracleStrengthPct / 100),
      protectedDefectIds: [`origin:${comp}:slot-${(i % 4) + 1}`],
    }));
  }

  let runtime = null;
  if (withActionsRuntime) {
    runtime = createActionRuntime({
      seed: `${seed}:actions`,
      policy: "fifo",
      fidelity: "job",
      failureRate: 0.008,
      traceLimit: 250,
      stepSeconds: { distribution: "lognormal", mean: 28, sigma: 0.35 },
      slo: 420,
      pools: [{
        id: "linux",
        organization: "studio",
        capacity: settings.runnerCapacity,
        burst: Math.max(1, Math.floor(settings.runnerCapacity / 2)),
        provision: 45,
        cooldown: 60,
        price: runnerUsdPerSecond,
        idlePrice: runnerUsdPerSecond * 0.04,
        labels: ["ubuntu-latest"],
        cpu: 4,
        memory: 16,
      }],
    }, null, {
      quote(e, workflow) {
        return {
          sampleKey: [e.repository, workflow, e.sha],
          inference: resolvedStrategy.name === "ai-generated" || resolvedStrategy.name === "agentic-exploratory" ? 1 : 0,
        };
      },
    });

    const ciStandard = defineActions({
      on: ["pull_request"],
      concurrency: "ci-pr",
      cancelInProgress: true,
      jobs: [
        { id: "build", steps: ["checkout", "cache", "build"] },
        {
          id: "test",
          needs: ["build"],
          retries: settings.maxCheckRetries,
          steps: ["test", "upload-artifact"],
          strategy: { matrix: { shard: [0, 1] } },
        },
      ],
    });
    const ciHeavy = defineActions({
      on: ["pull_request"],
      concurrency: "ci-pr-heavy",
      cancelInProgress: true,
      jobs: [
        { id: "build", steps: ["checkout", "cache", "build"] },
        {
          id: "test",
          needs: ["build"],
          retries: settings.maxCheckRetries,
          steps: ["test", "upload-artifact"],
          strategy: { matrix: { shard: [0, 1] } },
        },
        {
          id: "e2e",
          needs: ["build"],
          retries: settings.maxCheckRetries,
          steps: ["playwright", "upload-artifact"],
          strategy: { matrix: { shard: [0, 1] } },
        },
      ],
    });
    runtime.register("studio/product", "ci", ciStandard, {
      organization: "studio",
      enterprise: "example",
      workflowClass: "ci",
    });
    runtime.register("studio/product", "ci-heavy", ciHeavy, {
      organization: "studio",
      enterprise: "example",
      workflowClass: "ci-heavy",
    });
  }

  const effectiveDeadlinePressure = clamp(
    (settings.deadlinePressurePct / 100) + profile.deadlineOffset + Math.max(0, (settings.releasePerWeek - 6) * 0.015),
    0,
    0.98,
  );

  const beliefs = createTestingBeliefState({
    signalTrust: settings.orgArchetype === "legacy" ? 0.64 : 0.78,
    domainExpertise: clamp(settings.exploratoryExpertisePct / 100, 0.1, 0.98),
    componentFamiliarity: Object.fromEntries(
      componentIds.map(id => [id, clamp(settings.exploratoryExpertisePct / 100, 0.1, 0.98)]),
    ),
  });

  const track = {
    seed,
    settings,
    profile,
    componentIds,
    budgetScale,
    resolvedStrategy,
    runtime,
    ledger,
    assets,
    /** @type {Array<ReturnType<typeof createLatentDefect>>} */
    defects: [],
    /** @type {any[]} */
    checkHistory: [],
    /** @type {any[]} */
    agenticHistory: [],
    /** @type {any[]} */
    decisionsHistory: [],
    beliefs,
    effectiveDeadlinePressure,
    dynamicAutoShare: settings.automationSharePct / 100,
    dynamicExploratoryShare: settings.exploratorySharePct / 100,
    dynamicMaintShare: settings.maintenanceSharePct / 100,
    allocationHours: {
      manualScripted: 0,
      exploratory: 0,
      automatedCreation: 0,
      maintenance: 0,
      triage: 0,
    },
    cumulativeTeamHours: 0,
    humanWorkloadHours: 0,
    deliveredFeatures: 0,
    incidentsCount: 0,
    incidentRemediationCostUsd: 0,
    ignoredFailuresCount: 0,
    exploratoryConversionCount: 0,
    documentationCapital: 0.25,
    requirementsBonus: 0,
    recentCheckFailures: 0,
    recentEscapedCount: 0,
    lastBehavioralCoverage: 0,
    lastChargedRuntimeUsd: 0,
    latestQueueWaitSeconds: 0,
    latestRuntimeLatencyP95: 0,
    week: 0,
    currentBacklogHours() {
      return this.assets
        .filter(a => a.status !== "retired")
        .reduce((s, a) => s + a.maintenanceDebt, 0) / this.ledger.pricing.engineerHourlyCost;
    },
  };

  return track;
}

/**
 * Create a complete reproducible testing study simulation with CRN counterfactuals.
 *
 * @param {string | number} seed
 * @param {Record<string, any>} [config]
 */
export function testingSimulation(seed, config = {}) {
  const settings = testingStudySettings(config);
  const calendar = testingWorkloadCalendar(seed, settings);

  const primary = createTrack({
    seed: String(seed),
    settings,
    calendar,
    budgetScale: 1.0,
    withActionsRuntime: true,
  });
  // Counterfactual 1: Zero discretionary testing on identical CRN revision stream -> causal avoided defects & ROI.
  const counterfactualNone = createTrack({
    seed: String(seed),
    settings: { ...settings, testingBudgetHours: 0, automationSharePct: 0, exploratorySharePct: 0, maintenanceSharePct: 0 },
    calendar,
    budgetScale: 0,
    withActionsRuntime: false,
  });
  // Counterfactual 2: 80% marginal investment on identical CRN stream -> local Marginal Discovery Value (MDV).
  const counterfactualMarginal = createTrack({
    seed: String(seed),
    settings,
    calendar,
    budgetScale: 0.80,
    withActionsRuntime: false,
  });

  /** @type {number} */
  let realizedBreakEvenWeek = -1;

  function computeAutomatedAvoidedUsd() {
    const unitCost = calendar.profile.incidentUnitCostUsd;
    let total = 0;
    for (const d of primary.defects) {
      if (d.status !== "confirmed" && d.status !== "fixed") continue;
      if (!d.discoveredBy.includes("automated")) continue;
      const share = d.discoveredBy.length > 1 ? 0.5 : 1.0;
      const escCost = d.severity >= 0.42
        ? unitCost * (0.45 + d.severity)
        : unitCost * 0.18 * d.severity;
      total += escCost * share;
    }
    return total;
  }

  function advance() {
    const nextIdx = primary.week;
    const weekEntry = calendar.getWeek(nextIdx);
    if (!weekEntry) return measures();

    advanceTrackOneWeek(primary, weekEntry);
    advanceTrackOneWeek(counterfactualNone, weekEntry);
    advanceTrackOneWeek(counterfactualMarginal, weekEntry);

    if (realizedBreakEvenWeek === -1) {
      const avoidedUsdSoFar = Math.max(0, counterfactualNone.incidentRemediationCostUsd - primary.incidentRemediationCostUsd);
      const autoAvoidedUsdSoFar = computeAutomatedAvoidedUsd();
      const currentLedger = primary.ledger.summary({
        avoidedIncidentCost: avoidedUsdSoFar,
        automatedAvoidedIncidentCost: autoAvoidedUsdSoFar,
      });
      if (
        primary.week >= 2 &&
        currentLedger.categories.implementation > 0 &&
        autoAvoidedUsdSoFar >= currentLedger.automatedTotal
      ) {
        realizedBreakEvenWeek = primary.week;
      }
    }

    return measures();
  }

  function measures() {
    const cfNoneEscaped = counterfactualNone.defects.filter(d => d.status === "escaped").length;
    const primaryEscaped = primary.defects.filter(d => d.status === "escaped").length;
    const avoidedDefects = Math.max(0, cfNoneEscaped - primaryEscaped);
    const avoidedIncidentCost = Math.max(
      0,
      counterfactualNone.incidentRemediationCostUsd - primary.incidentRemediationCostUsd,
    );
    const automatedAvoidedIncidentCost = computeAutomatedAvoidedUsd();

    const cfMargConfirmed = counterfactualMarginal.defects.filter(d => d.status === "confirmed" || d.status === "fixed");
    const cfMargLedger = counterfactualMarginal.ledger.summary({ avoidedIncidentCost: 0 });
    const cfMargSeverity = cfMargConfirmed.reduce((s, d) => s + d.severity, 0);

    const primaryConfirmed = primary.defects.filter(d => d.status === "confirmed" || d.status === "fixed");
    const primarySeverity = primaryConfirmed.reduce((s, d) => s + d.severity, 0);

    const ledgerSummary = primary.ledger.summary({
      avoidedIncidentCost,
      automatedAvoidedIncidentCost,
      uniqueConfirmedDefects: primaryConfirmed.length,
      severityWeightedDefects: primarySeverity,
      baselineCost: cfMargLedger.testingCost,
      baselineDefects: cfMargConfirmed.length,
      baselineSeverityDefects: cfMargSeverity,
    });

    const core = computeTestingMetrics({
      assets: primary.assets,
      defects: primary.defects,
      ledgerSummary,
      checkHistory: primary.checkHistory,
      agenticHistory: primary.agenticHistory,
      beliefsList: [primary.beliefs],
      decisionsHistory: primary.decisionsHistory,
      allocationHours: primary.allocationHours,
    });

    const activeAssets = primary.assets.filter(a => a.status === "active");
    const totalActiveUnits = activeAssets.reduce((s, a) => s + (a.cohortSize ?? 1), 0);
    const meanOracle = totalActiveUnits > 0
      ? activeAssets.reduce((s, a) => s + a.oracleQuality * (a.cohortSize ?? 1), 0) / totalActiveUnits
      : settings.oracleStrengthPct / 100;
    const assetDecay = activeAssets.length > 0
      ? clamp(1 - core.sustainability.meanAssetRelevance * meanOracle, 0, 1)
      : 0;
    const obsoleteTests = activeAssets
      .filter(a => (a.obsolescence ?? 0) > 0.45)
      .reduce((s, a) => s + (a.cohortSize ?? 1), 0);

    const failedChecksCount = primary.checkHistory.filter(c => c.conclusion === "failure").length;
    const investigationLatencyHours = failedChecksCount > 0
      ? primary.checkHistory.reduce((s, c) => s + (c.investigationHours ?? 0), 0) / failedChecksCount
      : -1;

    const totalTestingHours = Object.values(primary.allocationHours).reduce((s, v) => s + v, 0);
    const maintAndTriageHours = primary.allocationHours.maintenance + primary.allocationHours.triage;
    const maintenanceBurden = primary.cumulativeTeamHours > 0
      ? clamp(maintAndTriageHours / primary.cumulativeTeamHours, 0, 1)
      : 0;
    const testingAllocation = primary.cumulativeTeamHours > 0
      ? clamp(totalTestingHours / primary.cumulativeTeamHours, 0, 1)
      : 0;

    // Scale MDV to defects per $1,000 incremental spend so values are human-readable (~0.05..2.5).
    const deltaSpendUsd = ledgerSummary.testingCost - cfMargLedger.testingCost;
    const marginalDiscoveryValue = Math.abs(deltaSpendUsd) > 1
      ? ((primaryConfirmed.length - cfMargConfirmed.length) / deltaSpendUsd) * 1000
      : 0;
    const severityWeightedMdv = Math.abs(deltaSpendUsd) > 1
      ? ((primarySeverity - cfMargSeverity) / deltaSpendUsd) * 1000
      : 0;

    const escapedSeverity = primary.defects
      .filter(d => d.status === "escaped")
      .reduce((s, d) => s + d.severity, 0);
    const operationalRisk = Number((escapedSeverity * 10 + primary.incidentsCount * 2.5).toFixed(4));

    const ciTurnaroundMinutes = Number(
      ((core.feedback.meanCiTurnaroundSeconds + primary.latestQueueWaitSeconds * 0.35) / 60).toFixed(4),
    );
    const runnerWaitMinutes = Number((primary.latestQueueWaitSeconds / 60).toFixed(4));

    // Classify unique vs overlapping discoveries across human (manual/exploratory) and automated/agentic channels!
    const HUMAN_CHANNELS = new Set(["manual", "scripted-manual", "exploratory"]);
    let uniqueManualDiscoveries = 0;
    let uniqueAutomatedDiscoveries = 0;
    let overlappingDiscoveries = 0;
    for (const d of primaryConfirmed) {
      const hasHuman = d.discoveredBy.some(ch => HUMAN_CHANNELS.has(ch));
      const hasAuto = d.discoveredBy.some(ch => !HUMAN_CHANNELS.has(ch));
      if (hasHuman && hasAuto) overlappingDiscoveries++;
      else if (hasHuman) uniqueManualDiscoveries++;
      else if (hasAuto) uniqueAutomatedDiscoveries++;
    }

    return {
      week: primary.week,
      uniqueConfirmedDefects: core.detection.uniqueConfirmedDefects,
      severityWeightedDiscovery: Number(core.detection.severityWeightedDiscovery.toFixed(4)),
      detectionProbability: Number(core.detection.detectionProbability.toFixed(4)),
      escapedDefects: core.prevention.escapedDefects,
      incidents: primary.incidentsCount,
      regressionRecurrence: Number(core.prevention.regressionRecurrenceRate.toFixed(4)),
      avoidedDefects,
      codeCoverage: Number(core.codeCoverage.toFixed(4)),
      behavioralCoverage: Number(core.behavioralCoverage.toFixed(4)),
      mutationScore: Number(core.mutationScore.toFixed(4)),
      actualDefectDetection: Number(core.actualDefectDetection.toFixed(4)),
      productionQuality: Number(core.productionQuality.toFixed(4)),
      defectsPerHour: Number(core.efficiency.defectsPerEngineeringHour.toFixed(4)),
      costPerDiscovery: core.efficiency.costPerDiscovery < 0 ? -1 : Number(core.efficiency.costPerDiscovery.toFixed(2)),
      marginalDiscoveryValue: Number(marginalDiscoveryValue.toFixed(4)),
      severityWeightedMdv: Number(severityWeightedMdv.toFixed(4)),
      detectionLatencyHours: core.feedback.meanDetectionLatency < 0 ? -1 : Number(core.feedback.meanDetectionLatency.toFixed(2)),
      investigationLatencyHours: investigationLatencyHours < 0 ? -1 : Number(investigationLatencyHours.toFixed(2)),
      ciTurnaroundMinutes,
      runnerWaitMinutes,
      flakinessRate: Number(core.reliability.meanFlakiness.toFixed(4)),
      falsePositiveRate: Number(core.reliability.falsePositiveRate.toFixed(4)),
      failurePrecision: Number(core.reliability.failurePrecision.toFixed(4)),
      testingCost: Number(ledgerSummary.testingCost.toFixed(2)),
      totalCost: Number(ledgerSummary.lifetimeOwnershipCost.toFixed(2)),
      netRoi: Number(ledgerSummary.roi.toFixed(4)),
      automationRoi: Number(ledgerSummary.automationRoi.toFixed(4)),
      breakEven: realizedBreakEvenWeek,
      projectedBreakEven: realizedBreakEvenWeek >= 0 ? realizedBreakEvenWeek : ledgerSummary.projectedBreakEvenTick,
      maintenanceBurden: Number(maintenanceBurden.toFixed(4)),
      assetDecay: Number(assetDecay.toFixed(4)),
      obsoleteTests,
      maintenanceBacklog: Number(core.sustainability.maintenanceBacklog.toFixed(2)),
      uniqueManualDiscoveries,
      uniqueAutomatedDiscoveries,
      overlappingDiscoveries,
      exploratoryConversionCount: primary.exploratoryConversionCount,
      candidateAcceptanceRate: Number(core.agentic.candidateAcceptanceRate.toFixed(4)),
      usefulGenerationRate: Number(core.agentic.usefulGenerationRate.toFixed(4)),
      correlatedErrors: primary.agenticHistory.filter(c => c.sharedAssumptionError).length,
      signalTrust: Number(core.organization.meanSignalTrust.toFixed(4)),
      ignoredFailures: primary.ignoredFailuresCount,
      testingAllocation: Number(testingAllocation.toFixed(4)),
      deliveredFeatures: primary.deliveredFeatures,
      humanWorkloadHours: Number(primary.humanWorkloadHours.toFixed(2)),
      operationalRisk,
    };
  }

  /**
   * Inspect simulation state while enforcing observable vs privileged ground-truth separation.
   * @param {boolean} [privileged=false]
   */
  function inspect(privileged = false) {
    const visibleDefects = privileged ? primary.defects : observableDefects(primary.defects);
    const visibleChecks = primary.checkHistory.map(c => privileged
      ? c
      : {
          revId: c.revId,
          week: c.week,
          attempts: c.attempts,
          conclusion: c.conclusion,
          durationSeconds: c.durationSeconds,
          turnaroundSeconds: c.turnaroundSeconds,
          investigationHours: c.investigationHours,
        });
    return {
      settings,
      week: primary.week,
      beliefs: structuredClone(primary.beliefs),
      assets: structuredClone(primary.assets),
      defects: structuredClone(visibleDefects),
      checks: visibleChecks,
      conservation: primary.ledger.checkConservation(),
      ...(privileged && {
        latentDefectCount: primary.defects.filter(d => d.status === "latent").length,
        escapedLatentUnconfirmed: primary.defects.filter(d => d.status === "escaped").length,
      }),
    };
  }

  function paretoPoint() {
    const m = measures();
    return {
      productionQuality: m.productionQuality,
      totalCost: m.totalCost,
      deliveredFeatures: m.deliveredFeatures,
      humanWorkloadHours: m.humanWorkloadHours,
      operationalRisk: m.operationalRisk,
    };
  }

  return {
    settings,
    calendar,
    advance,
    measures,
    inspect,
    paretoPoint,
  };
}

/**
 * Compute exact pairwise Marginal Discovery Value (MDV) and severity-weighted MDV
 * between two evaluated arm snapshots without collapsing into a single composite score.
 *
 * @param {Record<string, number>} candidateState
 * @param {Record<string, number>} referenceState
 */
export function computePairwiseMdv(candidateState, referenceState) {
  const deltaCost = (candidateState.testingCost ?? 0) - (referenceState.testingCost ?? 0);
  const deltaDefects = (candidateState.uniqueConfirmedDefects ?? 0) - (referenceState.uniqueConfirmedDefects ?? 0);
  const deltaSeverity = (candidateState.severityWeightedDiscovery ?? 0) - (referenceState.severityWeightedDiscovery ?? 0);
  if (Math.abs(deltaCost) <= 1e-6) {
    return {
      deltaDefects,
      deltaSeverity,
      deltaCost,
      mdvPerUsd: 0,
      mdvPerThousandUsd: 0,
      severityWeightedMdvPerUsd: 0,
      severityWeightedMdvPerThousandUsd: 0,
    };
  }
  return {
    deltaDefects,
    deltaSeverity,
    deltaCost,
    mdvPerUsd: deltaDefects / deltaCost,
    mdvPerThousandUsd: (deltaDefects / deltaCost) * 1000,
    severityWeightedMdvPerUsd: deltaSeverity / deltaCost,
    severityWeightedMdvPerThousandUsd: (deltaSeverity / deltaCost) * 1000,
  };
}

/**
 * Multi-objective Pareto frontier discovery across Quality, Cost, Delivery speed,
 * Human workload, and Operational risk (Section 12, Study G).
 * Never collapses objectives into a scalar composite score by default.
 *
 * Accepts either pre-evaluated `{ id, config?, metrics }[]` items OR a Monte Carlo
 * evaluation spec `{ seeds, weeks, candidates: Array<{ id, config }> }`.
 *
 * @param {Array<{ id: string, config?: Record<string, any>, metrics: Record<string, number> }> | { seeds?: Array<string | number>, weeks?: number, candidates?: Array<{ id: string, config: Record<string, any> }> }} input
 */
export function discoverTestingParetoFrontier(input) {
  /** @type {Array<{ id: string, config?: Record<string, any>, metrics: Record<string, number> }>} */
  let evaluated;
  if (Array.isArray(input)) {
    if (input.length === 0) return [];
    evaluated = input;
  } else if (isObject(input)) {
    const seeds = input.seeds ?? [11, 29];
    const weeks = input.weeks ?? 16;
    const specs = input.candidates ?? [
      { id: "manual-scripted", config: { strategy: "scripted-manual", automationSharePct: 0, exploratorySharePct: 10, maintenanceSharePct: 0 } },
      { id: "exploratory-heavy", config: { strategy: "exploratory", automationSharePct: 15, exploratorySharePct: 80, maintenanceSharePct: 10 } },
      { id: "traditional-ci", config: { strategy: "traditional-ci", automationSharePct: 70, exploratorySharePct: 15, maintenanceSharePct: 22 } },
      { id: "ai-unreviewed", config: { strategy: "ai-generated", automationSharePct: 75, agentSharePct: 65, sameAgentForTests: 1, humanAssertionReviewPct: 15, maintenanceSharePct: 18 } },
      { id: "independent-agent-hybrid", config: { strategy: "hybrid", automationSharePct: 48, exploratorySharePct: 45, maintenanceSharePct: 22, agentSharePct: 45, sameAgentForTests: 0, differentModelFamily: 1, independentSpec: 1, adaptiveAllocation: 1 } },
    ];
    evaluated = specs.map(spec => {
      const accum = { productionQuality: 0, totalCost: 0, deliveredFeatures: 0, humanWorkloadHours: 0, operationalRisk: 0 };
      for (const s of seeds) {
        const sim = testingSimulation(s, spec.config);
        for (let w = 0; w < weeks; w++) sim.advance();
        const m = sim.measures();
        accum.productionQuality += m.productionQuality / seeds.length;
        accum.totalCost += m.totalCost / seeds.length;
        accum.deliveredFeatures += m.deliveredFeatures / seeds.length;
        accum.humanWorkloadHours += m.humanWorkloadHours / seeds.length;
        accum.operationalRisk += m.operationalRisk / seeds.length;
      }
      return { id: spec.id, config: spec.config, metrics: accum };
    });
  } else {
    return [];
  }
  return frontier(evaluated, item => [
    -(item.metrics.productionQuality ?? 0),
    item.metrics.totalCost ?? 0,
    -(item.metrics.deliveredFeatures ?? 0),
    item.metrics.humanWorkloadHours ?? 0,
    item.metrics.operationalRisk ?? 0,
  ]);
}
