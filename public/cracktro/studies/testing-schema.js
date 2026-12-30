// Shared zero-dependency CracktroSim worker schema for Studies A-G on software testing effectiveness and economics.
export const TESTING_STRING_CONTROLS = [
  "strategy",
  "designActor",
  "executionActor",
  "evaluationActor",
  "orgArchetype",
  "quarantinePolicy",
];

export const TESTING_INT_CONTROLS = [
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
  "measurementVersion",
];

export const TESTING_METRICS = [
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
];

export const Config = {
  ...Object.fromEntries(TESTING_STRING_CONTROLS.map((k, i) => [k, [i + 1, "string", "optional"]])),
  ...Object.fromEntries(
    TESTING_INT_CONTROLS.map((k, i) => [k, [TESTING_STRING_CONTROLS.length + i + 1, "uint32", "optional"]]),
  ),
};

export const State = {
  ...Object.fromEntries(TESTING_METRICS.map((k, i) => [k, [i + 1, "double"]])),
  measurementVersion: [TESTING_METRICS.length + 1, "double", "optional"],
};

/**
 * Create a CracktroSim fixed-step simulator descriptor for a testing study.
 * @param {string} service
 */
export function testingSimulator(service) {
  return {
    service,
    model: "fixed-step",
    capabilities: { deterministic: true },
    dt: 1,
    types: { Config, State },
    config: "Config",
    state: "State",
    async init(config, { seed }) {
      const { testingSimulation } = await import("../../engine/modules/testing-study.js");
      return testingSimulation(seed, config);
    },
    step(model) {
      model.advance();
    },
    publicState(model) {
      return model.measures();
    },
  };
}
