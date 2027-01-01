import { createDefectIdentity, validateDefectIdentity } from "./defect-identity.js";
import { transaction, transactionId } from "./economic-accounting.js";
import { sum } from "./experiment-statistics.js";
import { commonCause, domains, overlap } from "./technology.js";
import { recordTestingEvidence, restoreEvidenceReceipts } from "./testing-evidence.js";
import { assetProvenance, confirmationMetrics, implementationProvenance } from "./testing-provenance.js";
import { clamp, fail, hash, isObject, oneOf, random } from "./util.js";

export { recordTestingEvidence };

/**
 * @typedef {"selection" | "generation" | "execution" | "evaluation" | "investigation" | "maintenance"} TestingActivity
 * @typedef {"scripted-manual" | "exploratory" | "traditional-ci" | "property-based" | "generative" | "ai-generated" | "agentic-exploratory" | "hybrid"} TestingStrategyName
 * @typedef {"functional-logic" | "boundary-conditions" | "integration-contract" | "concurrency-timing" | "performance-resource" | "configuration-compatibility" | "usability-accessibility" | "missing-requirements" | "cross-component" | "regression"} DefectCategory
 *
 * @typedef {Object} TestingStrategy
 * @property {TestingStrategyName} name
 * @property {"human" | "adaptive-human" | "human-properties" | "algorithmic" | "agent" | "adaptive-agent"} design
 * @property {"human" | "automated" | "generated" | "agent"} execution
 * @property {"human" | "assertions" | "invariants" | "explicit-oracles" | "generated-assertions" | "model-assisted"} evaluation
 * @property {"checklist" | "risk-based" | "all-affected" | "coverage-guided" | "agent-prioritized"} [selection]
 * @property {"human" | "agent-assisted" | "automated-bisect"} [investigation]
 * @property {"manual" | "human-refactor" | "agent-assisted"} [maintenance]
 * @property {Record<string, number>} [weights]
 *
 * @typedef {Object} DefectDiscoverability
 * @property {DefectCategory} category
 * @property {number} reproducibility
 * @property {number} observability
 * @property {number} triggerComplexity
 * @property {number} domainKnowledgeRequired
 * @property {number} specificationAmbiguity
 * @property {boolean} regression
 * @property {string[]} affectedComponents
 *
 * @typedef {Object} LatentDefect
 * @property {string} id
 * @property {string} repository
 * @property {string} [ownerTeam]
 * @property {number} severity
 * @property {number | null} introducedAt
 * @property {string} codeRevision
 * @property {number} propagationRisk
 * @property {"latent" | "suspected" | "confirmed" | "fixed" | "escaped" | "retired"} status
 * @property {DefectDiscoverability} discoverability
 * @property {import("./defect-identity.js").DefectIdentity} [identity]
 * @property {string} [originDefectId]
 * @property {Record<string, string>} [authorBom]
 * @property {Record<string, string>} [implementationProvenance]
 * @property {boolean} [authorAssumptionFault]
 * @property {string[]} discoveredBy
 * @property {Record<string, any>[]} evidence
 * @property {number | null} firstObservedAt
 * @property {number | null} confirmedAt
 * @property {number | null} fixedAt
 * @property {number | null} escapedAt
 * @property {number | null} [retiredAt]
 * @property {number | null} [incidentAt]
 * @property {string | null} [firstDiscoverySource]
 * @property {boolean} [testingDiscovery]
 * @property {number | string | null} [resolvingRevision]
 * @property {string | null} [originatingRepairId]
 * @property {string | null} [resolvedByRepairId]
 * @property {"unassigned" | "in-progress" | "fixed"} [repairStatus]
 * @property {"not-needed" | "pending" | "passed" | "failed"} [verificationStatus]
 * @property {number | null} [verifiedAt]
 * @property {string | null} [verifiedByCheckId]
 * @property {boolean} [escapedObserved]
 * @property {number | null} [incidentObservedAt]
 * @property {string | null} [incidentId]
 * @property {number} [remediationCostCharged]
 * @property {boolean} [sharedIncidentBaseDeduplicated]
 * @property {boolean} [historicalAttributionUnknown]
 * @property {number} [archivedEvidenceCount]
 * @property {number} [archivedConfirmedEvidenceCount]
 * @property {DefectCategory | "unknown"} [category]
 * @property {string[]} [affectedComponents]
 * @property {number | null} [resolvedAt]
 * @property {boolean} [regression]
 * @property {string[]} [confirmedDetectorKeys]
 * @property {Record<string, any>[]} [confirmedDetectors]
 * @property {string} [firstConfirmationEvidenceId]
 * @property {Record<string, any>} [evidenceReceipts]
 * @property {boolean} [independentlyVerified]
 *
 * @typedef {Object} TestAsset
 * @property {string} id
 * @property {TestingStrategy} strategy
 * @property {string[]} componentIds
 * @property {number} createdAt
 * @property {number} lastMaintainedAt
 * @property {number} implementationCost
 * @property {number} executionCost
 * @property {number} maintenanceDebt
 * @property {number} oracleQuality
 * @property {number} relevance
 * @property {number} flakiness
 * @property {string} [repository]
 * @property {"candidate" | "active" | "quarantined" | "retired"} [status]
 * @property {number} [testRevision]
 * @property {number} [codeCoverage]
 * @property {number} [behavioralCoverage]
 * @property {number} [mutationScore]
 * @property {number} [obsolescence]
 * @property {number} [brokenAssertion]
 * @property {boolean} [encodesIncorrectBehavior]
 * @property {string[]} [protectedDefectIds]
 * @property {string | null} [duplicateOf]
 * @property {number} [redundancy]
 * @property {number} [cohortSize]
 * @property {Record<string, string> | null} [agentBom]
 * @property {boolean} [sharedAssumptionBlindSpot]
 */

export const TESTING_ACTIVITIES = Object.freeze([
  "selection",
  "generation",
  "execution",
  "evaluation",
  "investigation",
  "maintenance",
]);

export const TESTING_STRATEGIES = Object.freeze([
  "scripted-manual",
  "exploratory",
  "traditional-ci",
  "property-based",
  "generative",
  "ai-generated",
  "agentic-exploratory",
  "hybrid",
]);

export const LIFECYCLE_STAGES = Object.freeze([
  "authoring",
  "pull_request",
  "merge_queue",
  "release",
  "nightly",
  "incident_response",
]);

export const DEFECT_CATEGORIES = Object.freeze([
  "functional-logic",
  "boundary-conditions",
  "integration-contract",
  "concurrency-timing",
  "performance-resource",
  "configuration-compatibility",
  "usability-accessibility",
  "missing-requirements",
  "cross-component",
  "regression",
]);

export const EXECUTION_CAUSES = Object.freeze([
  "clean-pass",
  "genuine-defect",
  "flaky-test",
  "broken-assertion",
  "infrastructure-failure",
  "environment-mismatch",
  "timeout",
  "inconclusive",
]);

export const TESTING_DECISIONS = Object.freeze([
  "investigate-failure",
  "retry-check",
  "repair-or-quarantine-test",
  "add-regression-protection",
  "perform-exploratory-testing",
  "invest-in-automation",
  "defer-maintenance",
  "request-specialist-review",
  "accept-release-risk",
]);

export const AGENT_TESTING_CAPABILITIES = Object.freeze([
  "test-generation",
  "coverage-gap-identification",
  "adaptive-exploration",
  "failure-classification",
  "regression-reproduction",
  "test-maintenance",
  "assertion-review",
]);

/** @type {Readonly<Record<TestingStrategyName, TestingStrategy>>} */
export const STRATEGY_DEFINITIONS = Object.freeze({
  "scripted-manual": Object.freeze({
    name: "scripted-manual",
    design: "human",
    execution: "human",
    evaluation: "human",
    selection: "checklist",
    investigation: "human",
    maintenance: "manual",
  }),
  exploratory: Object.freeze({
    name: "exploratory",
    design: "adaptive-human",
    execution: "human",
    evaluation: "human",
    selection: "risk-based",
    investigation: "human",
    maintenance: "manual",
  }),
  "traditional-ci": Object.freeze({
    name: "traditional-ci",
    design: "human",
    execution: "automated",
    evaluation: "assertions",
    selection: "all-affected",
    investigation: "human",
    maintenance: "human-refactor",
  }),
  "property-based": Object.freeze({
    name: "property-based",
    design: "human-properties",
    execution: "generated",
    evaluation: "invariants",
    selection: "coverage-guided",
    investigation: "automated-bisect",
    maintenance: "human-refactor",
  }),
  generative: Object.freeze({
    name: "generative",
    design: "algorithmic",
    execution: "automated",
    evaluation: "explicit-oracles",
    selection: "coverage-guided",
    investigation: "automated-bisect",
    maintenance: "human-refactor",
  }),
  "ai-generated": Object.freeze({
    name: "ai-generated",
    design: "agent",
    execution: "automated",
    evaluation: "generated-assertions",
    selection: "coverage-guided",
    investigation: "agent-assisted",
    maintenance: "agent-assisted",
  }),
  "agentic-exploratory": Object.freeze({
    name: "agentic-exploratory",
    design: "adaptive-agent",
    execution: "agent",
    evaluation: "model-assisted",
    selection: "agent-prioritized",
    investigation: "agent-assisted",
    maintenance: "agent-assisted",
  }),
  hybrid: Object.freeze({
    name: "hybrid",
    design: "adaptive-human",
    execution: "automated",
    evaluation: "assertions",
    selection: "risk-based",
    investigation: "agent-assisted",
    maintenance: "human-refactor",
  }),
});

const DESIGN_MODES = ["human", "adaptive-human", "human-properties", "algorithmic", "agent", "adaptive-agent"];
const EXECUTION_MODES = ["human", "automated", "generated", "agent"];
const EVALUATION_MODES = ["human", "assertions", "invariants", "explicit-oracles", "generated-assertions", "model-assisted"];
const SELECTION_MODES = ["checklist", "risk-based", "all-affected", "coverage-guided", "agent-prioritized"];
const INVESTIGATION_MODES = ["human", "agent-assisted", "automated-bisect"];
const MAINTENANCE_MODES = ["manual", "human-refactor", "agent-assisted"];

// Category structural profiles: baseline discoverability traits when generating synthetic defects.
export const CATEGORY_PROFILES = Object.freeze({
  "functional-logic": { reproducibility: 0.98, observability: 0.82, triggerComplexity: 0.35, domainKnowledgeRequired: 0.42, specificationAmbiguity: 0.30 },
  "boundary-conditions": { reproducibility: 0.99, observability: 0.78, triggerComplexity: 0.58, domainKnowledgeRequired: 0.25, specificationAmbiguity: 0.24 },
  "integration-contract": { reproducibility: 0.90, observability: 0.70, triggerComplexity: 0.52, domainKnowledgeRequired: 0.45, specificationAmbiguity: 0.42 },
  "concurrency-timing": { reproducibility: 0.28, observability: 0.52, triggerComplexity: 0.76, domainKnowledgeRequired: 0.48, specificationAmbiguity: 0.22 },
  "performance-resource": { reproducibility: 0.72, observability: 0.58, triggerComplexity: 0.64, domainKnowledgeRequired: 0.40, specificationAmbiguity: 0.34 },
  "configuration-compatibility": { reproducibility: 0.84, observability: 0.66, triggerComplexity: 0.56, domainKnowledgeRequired: 0.38, specificationAmbiguity: 0.36 },
  "usability-accessibility": { reproducibility: 0.95, observability: 0.48, triggerComplexity: 0.32, domainKnowledgeRequired: 0.62, specificationAmbiguity: 0.68 },
  "missing-requirements": { reproducibility: 0.96, observability: 0.60, triggerComplexity: 0.44, domainKnowledgeRequired: 0.80, specificationAmbiguity: 0.82 },
  "cross-component": { reproducibility: 0.82, observability: 0.56, triggerComplexity: 0.72, domainKnowledgeRequired: 0.66, specificationAmbiguity: 0.54 },
  regression: { reproducibility: 0.97, observability: 0.84, triggerComplexity: 0.34, domainKnowledgeRequired: 0.32, specificationAmbiguity: 0.20 },
});

const DESIGN_INPUT_REACH = Object.freeze({
  human: { base: 0.58, complexityPenalty: 0.42, boundaryBoost: 0.04, interactionBoost: 0.06 },
  "adaptive-human": { base: 0.72, complexityPenalty: 0.24, boundaryBoost: 0.10, interactionBoost: 0.22 },
  "human-properties": { base: 0.76, complexityPenalty: 0.18, boundaryBoost: 0.26, interactionBoost: 0.08 },
  algorithmic: { base: 0.74, complexityPenalty: 0.20, boundaryBoost: 0.24, interactionBoost: 0.06 },
  agent: { base: 0.68, complexityPenalty: 0.30, boundaryBoost: 0.14, interactionBoost: 0.08 },
  "adaptive-agent": { base: 0.73, complexityPenalty: 0.24, boundaryBoost: 0.16, interactionBoost: 0.16 },
});

const DEFAULT_RATES = Object.freeze({
  engineerHourlyCost: 95,
  opportunityMultiplier: 0.35,
  runnerSecondCost: 0.0024,
  environmentHourCost: 6.5,
  agentInferencePerCall: 0.45,
  releaseDelayHourCost: 140,
  incidentBaseCost: 2600,
  incidentSeverityCost: 8400,
});

const unit = (v, fallback = 0.5) => clamp(Number.isFinite(v) ? v : fallback, 0, 1);

/**
 * Normalize a strategy name or partial strategy specification into a validated TestingStrategy.
 * @param {string | Partial<TestingStrategy>} spec
 * @returns {TestingStrategy}
 */
export function resolveTestingStrategy(spec) {
  if (typeof spec === "string") {
    oneOf(spec, TESTING_STRATEGIES, "testing strategy");
    return structuredClone(STRATEGY_DEFINITIONS[spec]);
  }
  if (!isObject(spec)) fail("Testing strategy must be a strategy name or object");
  const name = spec.name ?? "hybrid";
  oneOf(name, TESTING_STRATEGIES, "testing strategy name");
  const base = STRATEGY_DEFINITIONS[name];
  const resolved = {
    name,
    design: spec.design ?? base.design,
    execution: spec.execution ?? base.execution,
    evaluation: spec.evaluation ?? base.evaluation,
    selection: spec.selection ?? base.selection,
    investigation: spec.investigation ?? base.investigation,
    maintenance: spec.maintenance ?? base.maintenance,
    ...(spec.weights ? { weights: structuredClone(spec.weights) } : {}),
  };
  oneOf(resolved.design, DESIGN_MODES, "testing design mode");
  oneOf(resolved.execution, EXECUTION_MODES, "testing execution mode");
  oneOf(resolved.evaluation, EVALUATION_MODES, "testing evaluation mode");
  oneOf(resolved.selection, SELECTION_MODES, "testing selection mode");
  oneOf(resolved.investigation, INVESTIGATION_MODES, "testing investigation mode");
  oneOf(resolved.maintenance, MAINTENANCE_MODES, "testing maintenance mode");
  return resolved;
}

/**
 * Resolve declarative testing policy across repository, component, team and lifecycle stage.
 * More specific scopes override broader defaults while preserving independent activity overrides.
 * @param {Record<string, any>} policy
 * @param {{ repository?: string, component?: string, team?: string, stage?: string }} context
 */
export function resolveTestingPolicy(policy = {}, context = {}) {
  const stage = context.stage ?? "pull_request";
  if (context.stage != null) oneOf(stage, LIFECYCLE_STAGES, "lifecycle stage");
  const layers = [
    policy.defaults,
    context.team && policy.teams?.[context.team],
    context.repository && policy.repositories?.[context.repository],
    context.component && policy.components?.[context.component],
    policy.stages?.[stage],
    context.repository && policy.repositoryStages?.[context.repository]?.[stage],
  ].filter(isObject);
  const merged = Object.assign({
    strategy: "traditional-ci",
    secondaryStrategies: [],
    allocation: { manual: 0.15, exploratory: 0.15, automated: 0.50, agentic: 0.10, maintenance: 0.10 },
    timeBudgetHours: 1.5,
    environmentFidelity: 0.82,
    requirementsQuality: 0.68,
    maxRetries: 1,
    quarantineFlakinessThreshold: 0.22,
    requiredChecks: true,
    independence: {},
  }, ...layers);
  const primary = resolveTestingStrategy(
    isObject(merged.activities)
      ? { ...(typeof merged.strategy === "string" ? { name: merged.strategy } : merged.strategy), ...merged.activities }
      : merged.strategy,
  );
  const secondary = (merged.secondaryStrategies ?? []).map(resolveTestingStrategy);
  return {
    ...merged,
    stage,
    primary,
    secondary,
  };
}

/**
 * Validate and normalize a DefectDiscoverability record.
 * @param {Partial<DefectDiscoverability>} input
 * @returns {DefectDiscoverability}
 */
export function createDefectDiscoverability(input = {}) {
  const category = input.category ?? "functional-logic";
  oneOf(category, DEFECT_CATEGORIES, "defect category");
  const base = CATEGORY_PROFILES[category];
  const affectedComponents = Array.isArray(input.affectedComponents) && input.affectedComponents.length
    ? [...new Set(input.affectedComponents.map(String))]
    : ["core"];
  return {
    category,
    reproducibility: unit(input.reproducibility, base.reproducibility),
    observability: unit(input.observability, base.observability),
    triggerComplexity: unit(input.triggerComplexity, base.triggerComplexity),
    domainKnowledgeRequired: unit(input.domainKnowledgeRequired, base.domainKnowledgeRequired),
    specificationAmbiguity: unit(input.specificationAmbiguity, base.specificationAmbiguity),
    regression: Boolean(input.regression ?? (category === "regression")),
    affectedComponents,
  };
}

/**
 * Sample a latent defect from architectural and revision context without exposing it to non-privileged callers.
 */
/**
 * Create a latent defect with explicit discoverability profile, category, and severity.
 * @param {Record<string, any>} [input]
 * @returns {LatentDefect}
 */
export function createLatentDefect(input = {}) {
  const seedKey = JSON.stringify([input.seed ?? 1, "defect", input.id ?? "d0", input.codeRevision ?? "r0"]);
  const rng = random(seedKey);
  const category = input.category ?? DEFECT_CATEGORIES[Math.floor(rng() * DEFECT_CATEGORIES.length)];
  const base = CATEGORY_PROFILES[category];
  const jitter = (center, spread = 0.22) => clamp(center + (rng() - 0.5) * 2 * spread, 0.03, 0.99);
  const discoverability = createDefectDiscoverability({
    category,
    reproducibility: input.discoverability?.reproducibility ?? jitter(base.reproducibility, 0.18),
    observability: input.discoverability?.observability ?? jitter(base.observability, 0.20),
    triggerComplexity: input.discoverability?.triggerComplexity ?? jitter(base.triggerComplexity, 0.22),
    domainKnowledgeRequired: input.discoverability?.domainKnowledgeRequired ?? jitter(base.domainKnowledgeRequired, 0.22),
    specificationAmbiguity: input.discoverability?.specificationAmbiguity ?? jitter(base.specificationAmbiguity, 0.22),
    regression: input.discoverability?.regression ?? (category === "regression" || Boolean(input.originDefectId)),
    affectedComponents: input.discoverability?.affectedComponents ?? input.affectedComponents ?? ["core"],
  });
  const id = String(input.id ?? `defect:${Math.floor(rng() * 1e9)}`);
  const repository = String(input.repository ?? "app/service");
  const codeRevision = String(input.codeRevision ?? "rev:1");
  const introducedAt = input.introducedAt === null ? null : Number.isFinite(input.introducedAt) ? input.introducedAt : 0;
  const identity = input.identity
    ? validateDefectIdentity(input.identity)
    : createDefectIdentity({
      defectId: id,
      repositoryId: repository || "default",
      originatingChangeId: String(input.originatingChangeId ?? (repository || "default")),
      originatingRevision: codeRevision || "0",
      introducedAt,
      affectedComponents: discoverability.affectedComponents,
      parentDefectId: input.originDefectId ? String(input.originDefectId) : input.parentDefectId,
      originatingRepairId: input.originatingRepairId,
    });
  const defect = {
    id,
    identity,
    repository,
    ownerTeam: String(input.ownerTeam ?? "core-team"),
    severity: clamp(input.severity ?? (0.20 + 0.75 * Math.pow(rng(), 1.25)), 0.05, 1),
    introducedAt,
    codeRevision,
    propagationRisk: unit(input.propagationRisk, discoverability.affectedComponents.length > 1 ? 0.65 : 0.28),
    status: input.status ?? "latent",
    discoverability,
    ...(input.originDefectId ? { originDefectId: String(input.originDefectId) } : {}),
    ...(input.originatingRepairId ? { originatingRepairId: String(input.originatingRepairId) } : {}),
    ...(input.resolvedByRepairId ? { resolvedByRepairId: String(input.resolvedByRepairId) } : {}),
    ...(input.authorBom ? { authorBom: structuredClone(input.authorBom) } : {}),
    ...(input.implementationProvenance && { implementationProvenance: structuredClone(input.implementationProvenance) }),
    authorAssumptionFault: Boolean(input.authorAssumptionFault ?? false),
    discoveredBy: Array.isArray(input.discoveredBy) ? [...input.discoveredBy] : [],
    evidence: structuredClone(input.evidence ?? []),
    ...(input.evidenceReceipts != null && { evidenceReceipts: structuredClone(input.evidenceReceipts) }),
    ...(input.seenEvidenceKeys !== undefined && { seenEvidenceKeys: input.seenEvidenceKeys }),
    ...(input.archivedEvidenceCount != null && { archivedEvidenceCount: input.archivedEvidenceCount }),
    ...(input.archivedConfirmedEvidenceCount != null && { archivedConfirmedEvidenceCount: input.archivedConfirmedEvidenceCount }),
    ...(input.firstConfirmationEvidenceId != null && { firstConfirmationEvidenceId: input.firstConfirmationEvidenceId }),
    ...(input.confirmedDetectorKeys && { confirmedDetectorKeys: [...input.confirmedDetectorKeys] }),
    ...(input.confirmedDetectors && { confirmedDetectors: structuredClone(input.confirmedDetectors) }),
    firstObservedAt: input.firstObservedAt ?? null,
    confirmedAt: input.confirmedAt ?? null,
    fixedAt: input.fixedAt ?? null,
    escapedAt: input.escapedAt ?? null,
    retiredAt: input.retiredAt ?? null,
    incidentAt: input.incidentAt ?? null,
    firstDiscoverySource: input.firstDiscoverySource ?? null,
    verificationStatus: input.verificationStatus ?? "not-needed",
    verifiedAt: input.verifiedAt ?? null,
    verifiedByCheckId: input.verifiedByCheckId ?? null,
  };
  return input.evidence || input.evidenceReceipts || input.archivedEvidenceCount || input.seenEvidenceKeys
    ? restoreEvidenceReceipts(defect) : defect;
}

function cloneEvidenceEntry(e) {
  return structuredClone(e);
}

export function isPlayerObservableDefect(defect) {
  return defect?.status === "confirmed" || defect?.status === "fixed" ||
    (defect?.status === "escaped" && defect.escapedObserved === true) ||
    (defect?.status === "retired" && defect.confirmedAt != null);
}

/** @param {LatentDefect[]} defects */
export function observableDefects(defects) {
  return defects
    .filter(isPlayerObservableDefect)
    .map(d => {
      const implementation = d.confirmedAt != null ? implementationProvenance(d) : undefined;
      return {
        id: d.id,
        repository: d.repository,
        ownerTeam: d.ownerTeam,
        severity: d.severity,
        status: d.status,
        category: d.discoverability?.category ?? d.category ?? "unknown",
        affectedComponents: [...(d.discoverability?.affectedComponents ?? d.affectedComponents ?? [])],
        discoveredBy: [...(d.discoveredBy ?? [])],
        evidence: (d.evidence ?? []).filter(e => e.confirmedAt != null).map(cloneEvidenceEntry),
        firstObservedAt: d.firstObservedAt,
        confirmedAt: d.confirmedAt,
        fixedAt: d.fixedAt,
        resolvedAt: d.resolvedAt ?? d.fixedAt ?? null,
        verifiedAt: d.verifiedAt ?? null,
        verificationStatus: d.verificationStatus ?? null,
        escapedAt: d.escapedObserved ? (d.escapedAt ?? null) : null,
        escapedObserved: Boolean(d.escapedObserved),
        incidentAt: d.incidentAt ?? null,
        incidentObservedAt: d.incidentObservedAt ?? null,
        incidentId: d.escapedObserved ? (d.incidentId ?? null) : null,
        regression: Boolean(d.discoverability?.regression ?? d.regression),
        originDefectId: d.originDefectId ?? d.identity?.parentDefectId ?? null,
        originatingRepairId: d.originatingRepairId ?? d.identity?.originatingRepairId ?? null,
        firstDiscoverySource: d.confirmedAt != null ? (d.firstDiscoverySource ?? null) : null,
        ...(implementation && { implementationProvenance: implementation }),
        confirmedDetectorKeys: [...(d.confirmedDetectorKeys ?? [])],
        ...(d.confirmedDetectors && { confirmedDetectors: structuredClone(d.confirmedDetectors) }),
        ...(d.retiredAt != null ? { retiredAt: d.retiredAt } : {}),
        ...(d.historicalAttributionUnknown === true ? { historicalAttributionUnknown: true } : {}),
        ...((d.archivedConfirmedEvidenceCount ?? 0) > 0 ? { archivedConfirmedEvidenceCount: d.archivedConfirmedEvidenceCount } : {}),
      };
    });
}

/**
 * Create a default technology Bill of Materials (BOM) compatible with src/engine/technology.js.
 */
export function createAgentTestingBom(variant = "alpha", overrides = {}) {
  return {
    family: `family-${variant}`,
    version: `model-${variant}@1`,
    engine: `runtime-${variant}`,
    instructions: `spec-${variant}`,
    library: `runner-lib-std`,
    pool: `hosted-pool`,
    store: `repo-context`,
    knowledge: `domain-${variant}`,
    dataset: `train-${variant}`,
    rubric: `assertions-${variant}`,
    ...overrides,
  };
}

/**
 * Simulation hypothesis based on technology.js BOM overlap and policy controls.
 * This sampling parameter is not evidence that two confirmations are independent.
 */
export function computeAssumptionCorrelation(authorBom, testBom, independence = {}, hypotheses = {}) {
  if (!authorBom || !testBom) return 0;
  const bomOverlap = overlap(authorBom, testBom, domains);
  const baseCoupling = clamp(hypotheses.sharedAssumptionStrength ?? 0.78, 0, 1);
  let coupling = bomOverlap * baseCoupling;
  if (independence.separateAgents) coupling *= 1 - clamp(hypotheses.separateAgentReduction ?? 0.22, 0, 0.95);
  if (independence.differentModelFamilies) coupling *= 1 - clamp(hypotheses.differentFamilyReduction ?? 0.38, 0, 0.95);
  if (independence.independentSpecifications) coupling *= 1 - clamp(hypotheses.independentSpecReduction ?? 0.42, 0, 0.95);
  if (independence.humanReview) coupling *= 1 - clamp(hypotheses.humanReviewReduction ?? 0.35, 0, 0.95) * unit(independence.humanReviewRigor, 0.7);
  if (independence.propertyBasedValidation) coupling *= 1 - clamp(hypotheses.propertyValidationReduction ?? 0.32, 0, 0.95);
  if (independence.historicalDefectReplay) coupling *= 1 - clamp(hypotheses.historicalReplayReduction ?? 0.24, 0, 0.95);
  return clamp(coupling, 0, 0.98);
}

/**
 * Evaluate conditional defect detection stages P(D) = P(T) * P(O | T) * P(R | O, T).
 * Preserves deterministic repeatability: repeating an unchanged deterministic test on unchanged code
 * against a deterministic defect uses a fixed structural footprint and never redraws discovery.
 */
export function evaluateConditionalDetection(defect, context) {
  const strategy = resolveTestingStrategy(context.strategy ?? context.asset?.strategy ?? "traditional-ci");
  const disc = defect.discoverability;
  const asset = context.asset ?? null;
  const affected = disc.affectedComponents;
  const coveredIds = context.componentIds ?? asset?.componentIds ?? affected;
  const componentOverlap = affected.length
    ? affected.filter(c => coveredIds.includes(c)).length / affected.length
    : 1;
  if (componentOverlap <= 0 || (Number.isFinite(context.availableTimeHours) && context.availableTimeHours <= 0)) {
    return { pTrigger: 0, pObserveGivenTrigger: 0, pObserved: 0, pRecognizeGivenObserve: 0, pDetect: 0,
      triggered: false, observed: false, recognized: false, detected: false, deterministic: true, correlatedBlindSpot: false };
  }

  const obsolescence = unit(asset?.obsolescence, 0);
  const relevance = unit(context.relevance ?? asset?.relevance, 0.72) * (1 - 0.80 * obsolescence);
  const behavioralCoverage = unit(context.behavioralCoverage ?? asset?.behavioralCoverage, 0.52);
  const codeCoverage = unit(context.codeCoverage ?? asset?.codeCoverage, 0.65);
  const oracleQuality = unit(context.oracleQuality ?? asset?.oracleQuality, 0.65);
  const envFidelity = unit(context.environmentFidelity, 0.80);
  const reqQuality = unit(context.requirementsQuality, 0.68);
  const expertise = unit(context.npcExpertise, 0.62);
  const verification = unit(context.npcVerification, expertise);
  const familiarity = unit(context.componentFamiliarity, 0.58);
  const timeBudget = Math.max(0, Number.isFinite(context.availableTimeHours) ? context.availableTimeHours : 1);
  const fatigue = unit(context.explorationFatigue, 0);
  const priorExploratory = unit(context.priorExploratoryKnowledge, 0);
  const duplicatePenalty = asset?.duplicateOf ? (1 - 0.88 * unit(asset.redundancy, 0.9)) : (1 - 0.45 * unit(asset?.redundancy, 0));

  // Regression protection: maintained regression assets targeting a previously fixed origin defect retain high path reach.
  const protectsOrigin = Boolean(
    disc.regression && defect.originDefectId && asset?.protectedDefectIds?.includes(defect.originDefectId),
  );

  // Stage 1: P(T) — Triggering the defect.
  const reachProfile = DESIGN_INPUT_REACH[strategy.design];
  const timeFactor = strategy.execution === "human" || strategy.design === "adaptive-human"
    ? (1 - Math.exp(-1.15 * timeBudget)) * (1 - 0.42 * fatigue)
    : strategy.design === "adaptive-agent"
      ? 1 - Math.exp(-2.8 * timeBudget)
      : 1 - Math.exp(-7.5 * timeBudget);
  const categoryStretch =
    (disc.category === "boundary-conditions" ? reachProfile.boundaryBoost : 0) +
    (disc.category === "cross-component" || disc.category === "integration-contract" ? reachProfile.interactionBoost : 0) +
    (disc.category === "concurrency-timing" && (strategy.execution === "generated" || strategy.design === "algorithmic") ? 0.14 : 0) +
    (disc.category === "configuration-compatibility" ? 0.18 * (envFidelity - 0.5) : 0);
  const humanExplorerSkill = 0.65 * expertise + 0.35 * familiarity;
  const effectiveBaseReach = strategy.design === "adaptive-human"
    ? reachProfile.base * (0.42 + 0.68 * humanExplorerSkill)
    : reachProfile.base;
  const adaptiveSkill = strategy.design === "adaptive-human"
    ? 0.26 * expertise + 0.14 * familiarity
    : strategy.design === "adaptive-agent"
      ? 0.16 * reqQuality + 0.14 * priorExploratory
      : 0;
  // Pre-recorded / prior human exploration boosts subsequent automated and generative scenario reach (ScienceDirect 2022).
  const explorationTransfer = strategy.execution !== "human" ? 0.22 * priorExploratory : 0.10 * priorExploratory;
  const coverageSignal = 0.35 * codeCoverage + 0.65 * behavioralCoverage;
  const baseTrigger = (
    effectiveBaseReach -
    reachProfile.complexityPenalty * disc.triggerComplexity +
    categoryStretch +
    adaptiveSkill +
    explorationTransfer
  ) * componentOverlap * (0.32 + 0.68 * relevance) * (0.38 + 0.62 * coverageSignal) * timeFactor;
  const zeroAutomatedCoverage = strategy.execution !== "human" &&
    (context.codeCoverage ?? asset?.codeCoverage) === 0 &&
    (context.behavioralCoverage ?? asset?.behavioralCoverage) === 0;
  const pTrigger = zeroAutomatedCoverage ? 0 : clamp(
    protectsOrigin ? Math.max(baseTrigger, 0.90 * (1 - obsolescence)) : baseTrigger * duplicatePenalty,
    0,
    0.99,
  );

  // Stage 2: P(O | T) — Observing defect consequences given trigger.
  const programmaticPenalty =
    disc.category === "usability-accessibility" && strategy.execution === "automated"
      ? 0.42
      : disc.category === "performance-resource" && envFidelity < 0.65
        ? 0.28
        : 0;
  const timingFactor = disc.reproducibility >= 0.999 ? 1 : (0.18 + 0.82 * disc.reproducibility);
  const pObserveGivenTrigger = clamp(
    (0.22 + 0.78 * disc.observability) * (0.35 + 0.65 * envFidelity) * timingFactor * (1 - programmaticPenalty),
    0,
    0.99,
  );

  // Stage 3: P(R | O, T) — Recognizing observed behavior as incorrect (the oracle problem).
  let oraclePower;
  if (strategy.evaluation === "human") {
    const domainFit = clamp(1 - 1.15 * Math.max(0, disc.domainKnowledgeRequired - (0.65 * expertise + 0.35 * familiarity)), 0.15, 1);
    const ambiguityHandling = 1 - 0.52 * disc.specificationAmbiguity * (1 - 0.85 * verification);
    oraclePower = (0.14 + 0.60 * verification + 0.22 * familiarity) * domainFit * ambiguityHandling * (1 - 0.28 * fatigue);
    if (context.effectiveReviewHours != null) {
      oraclePower *= 1 - Math.exp(-4 * Math.max(0, context.effectiveReviewHours));
    }
  } else if (strategy.evaluation === "invariants") {
    const invariantFit = 1 - 0.58 * disc.specificationAmbiguity - 0.34 * disc.domainKnowledgeRequired * (1 - reqQuality);
    oraclePower = (0.22 + 0.78 * oracleQuality) * clamp(invariantFit, 0.12, 1);
  } else if (strategy.evaluation === "generated-assertions") {
    const specCeiling = 1 - 0.68 * disc.specificationAmbiguity * (1 - reqQuality) - 0.42 * disc.domainKnowledgeRequired * (1 - reqQuality);
    oraclePower = oracleQuality * clamp(specCeiling, 0.08, 1);
  } else if (strategy.evaluation === "model-assisted") {
    const contextCeiling = 1 - 0.46 * disc.specificationAmbiguity * (1 - reqQuality) - 0.36 * disc.domainKnowledgeRequired * (1 - 0.5 * (reqQuality + priorExploratory));
    oraclePower = (0.20 + 0.72 * oracleQuality) * clamp(contextCeiling, 0.14, 1);
  } else {
    // "assertions" or "explicit-oracles"
    const specCeiling = 1 - 0.55 * disc.specificationAmbiguity * (1 - reqQuality) -
      (disc.category === "missing-requirements" ? 0.45 * (1 - reqQuality) : 0);
    oraclePower = oracleQuality * clamp(specCeiling, 0.10, 1);
  }

  // Correlated implementation & testing error penalty when shared assumptions blind the test oracle.
  const assumptionCorrelation = computeAssumptionCorrelation(
    defect.authorBom,
    context.agentBom ?? asset?.agentBom,
    context.independence,
    context.hypotheses,
  );
  const blindKey = `${context.seed ?? 1}|blind|${defect.id}|${asset?.id ?? strategy.name}`;
  const correlatedBlindSpot = Boolean(
    asset?.encodesIncorrectBehavior ||
    asset?.sharedAssumptionBlindSpot ||
    (assumptionCorrelation > 0 && (defect.authorAssumptionFault || strategy.evaluation === "generated-assertions" || strategy.evaluation === "model-assisted") &&
      hash(blindKey) < assumptionCorrelation),
  );
  if (correlatedBlindSpot) {
    oraclePower *= clamp(1 - (0.68 + 0.26 * assumptionCorrelation), 0.02, 0.45);
  }
  if (asset?.encodesIncorrectBehavior) {
    oraclePower *= 0.08;
  }
  if (protectsOrigin && !asset?.encodesIncorrectBehavior && !correlatedBlindSpot) {
    oraclePower = Math.max(oraclePower, 0.88 * oracleQuality);
  }

  const pRecognizeGivenObserve = oracleQuality <= 0 ? 0 : clamp(oraclePower, 0, 0.99);

  // Deterministic vs stochastic draw keying:
  // Unchanged deterministic executions on unchanged code Revision & testRevision must never redraw deterministic defects.
  const deterministicScenario =
    (strategy.execution === "automated" || strategy.name === "scripted-manual") &&
    strategy.design !== "adaptive-human" &&
    strategy.design !== "adaptive-agent" &&
    strategy.design !== "algorithmic";
  const keyPrefix = deterministicScenario
    ? `det|${context.seed ?? 1}|${asset?.id ?? strategy.name}|${asset?.testRevision ?? 1}|${defect.id}|${defect.codeRevision}|${context.scenarioKey ?? ""}`
    : `var|${context.seed ?? 1}|${asset?.id ?? strategy.name}|${asset?.testRevision ?? 1}|${defect.id}|${defect.codeRevision}|${context.scenarioKey ?? ""}|${context.executionOrdinal ?? 0}`;

  // Diminishing scenario novelty on repeated non-deterministic sessions against the same revision.
  const sessionIndex = Math.max(0, context.sessionOrdinalOnRevision ?? 0);
  const noveltyDecay = deterministicScenario ? 1 : Math.pow(0.82, sessionIndex);
  const effectiveTrigger = pTrigger * noveltyDecay;

  const uTrigger = hash(`${keyPrefix}|T`);
  const uObserve = disc.reproducibility >= 0.999 && deterministicScenario
    ? hash(`${keyPrefix}|O`)
    : hash(`${keyPrefix}|O|${context.executionOrdinal ?? 0}`);
  // Correlated oracle blind spots across redundant tests: weak/assertion-free suites share oracle limitations on the same defect,
  // whereas strong independent assertions (`oracleQuality > 0.55`) contribute distinct behavioral checks.
  const sharedWeakOracle =
    (deterministicScenario || strategy.execution !== "human") && oracleQuality < 0.50;
  const oracleChannelKey = sharedWeakOracle
    ? `oracle-shared|${context.seed ?? 1}|${strategy.evaluation}|${defect.id}|${defect.codeRevision}`
    : `${keyPrefix}|R${deterministicScenario ? "" : `|${context.executionOrdinal ?? 0}`}`;
  const uRecognize = hash(oracleChannelKey);

  const triggered = uTrigger < effectiveTrigger;
  const observed = triggered && uObserve < pObserveGivenTrigger;
  const recognized = observed && uRecognize < pRecognizeGivenObserve;

  const pObserved = effectiveTrigger * pObserveGivenTrigger;
  return {
    pTrigger: effectiveTrigger,
    pObserveGivenTrigger,
    pObserved,
    pRecognizeGivenObserve,
    pDetect: pObserved * pRecognizeGivenObserve,
    triggered,
    observed,
    recognized,
    detected: recognized,
    deterministic: deterministicScenario && disc.reproducibility >= 0.999,
    correlatedBlindSpot,
    assumptionCorrelation,
  };
}

/**
 * Create a persistent TestAsset engineering artifact.
 * @param {Omit<Partial<TestAsset>, "strategy"> & { strategy?: string | Partial<TestingStrategy>, now?: number }} [input]
 * @returns {TestAsset}
 */
export function createTestAsset(input = {}) {
  const strategy = resolveTestingStrategy(input.strategy ?? "traditional-ci");
  const now = Number.isFinite(input.createdAt) ? input.createdAt : (input.now ?? 0);
  const componentIds = Array.isArray(input.componentIds) && input.componentIds.length
    ? [...new Set(input.componentIds.map(String))]
    : ["core"];
  const oracleQuality = unit(input.oracleQuality, strategy.evaluation === "generated-assertions" ? 0.48 : 0.72);
  const codeCoverage = unit(input.codeCoverage, strategy.design === "agent" || strategy.design === "algorithmic" ? 0.78 : 0.62);
  const behavioralCoverage = unit(
    input.behavioralCoverage,
    0.45 * codeCoverage + 0.55 * oracleQuality * (strategy.design === "human-properties" ? 1.05 : 0.85),
  );
  const mutationScore = unit(
    input.mutationScore,
    0.25 * codeCoverage + 0.75 * oracleQuality * (input.encodesIncorrectBehavior ? 0.25 : 1),
  );
  return {
    id: String(input.id ?? `test:${now}:${Math.round(hash(JSON.stringify([input, now])) * 1e6)}`),
    repository: String(input.repository ?? "app/service"),
    strategy,
    componentIds,
    createdAt: now,
    lastMaintainedAt: Number.isFinite(input.lastMaintainedAt) ? input.lastMaintainedAt : now,
    implementationCost: Math.max(0, Number.isFinite(input.implementationCost) ? input.implementationCost : 140),
    executionCost: Math.max(0.01, Number.isFinite(input.executionCost) ? input.executionCost : 0.45),
    maintenanceDebt: Math.max(0, Number.isFinite(input.maintenanceDebt) ? input.maintenanceDebt : 0),
    oracleQuality,
    relevance: unit(input.relevance, 0.84),
    flakiness: clamp(Number.isFinite(input.flakiness) ? input.flakiness : 0.02, 0, 0.95),
    status: input.status ?? "active",
    testRevision: Number.isSafeInteger(input.testRevision) && input.testRevision > 0 ? input.testRevision : 1,
    codeCoverage,
    behavioralCoverage,
    mutationScore,
    obsolescence: unit(input.obsolescence, 0),
    brokenAssertion: unit(input.brokenAssertion, 0),
    encodesIncorrectBehavior: Boolean(input.encodesIncorrectBehavior ?? false),
    protectedDefectIds: Array.isArray(input.protectedDefectIds) ? [...input.protectedDefectIds] : [],
    duplicateOf: input.duplicateOf ?? null,
    redundancy: unit(input.redundancy, input.duplicateOf ? 0.9 : 0),
    cohortSize: Math.max(1, Math.round(input.cohortSize ?? 1)),
    agentBom: input.agentBom ? structuredClone(input.agentBom) : null,
    sharedAssumptionBlindSpot: Boolean(input.sharedAssumptionBlindSpot ?? false),
  };
}

/**
 * Deteriorate test assets when software interfaces, dependencies or behaviors change.
 * @param {TestAsset} asset
 * @param {{ changedComponents?: string[], interfaceVolatility?: number, dependencyChurn?: number, behaviorShift?: number }} change
 */
export function applyArchitecturalChange(asset, change = {}) {
  if (asset.status === "retired") return asset;
  const changed = change.changedComponents ?? asset.componentIds;
  const touched = asset.componentIds.filter(c => changed.includes(c)).length / Math.max(1, asset.componentIds.length);
  if (touched <= 0) return asset;
  const volatility = unit(change.interfaceVolatility, 0.25) * touched;
  const depChurn = unit(change.dependencyChurn, 0.15) * touched;
  const behaviorShift = unit(change.behaviorShift, 0.20) * touched;
  // Tightly coupled brittle assertions suffer higher breakage than invariant properties.
  const brittleness = asset.strategy.evaluation === "invariants"
    ? 0.45
    : asset.strategy.evaluation === "generated-assertions"
      ? 1.25
      : 1.0;
  const addedDebt = (14 * volatility + 8 * depChurn + 10 * behaviorShift) * brittleness * asset.cohortSize;
  asset.maintenanceDebt = Math.max(0, asset.maintenanceDebt + addedDebt);
  asset.obsolescence = clamp((asset.obsolescence ?? 0) + (0.16 * behaviorShift + 0.10 * volatility) * brittleness, 0, 0.98);
  asset.relevance = clamp(asset.relevance * (1 - 0.14 * behaviorShift - 0.08 * volatility), 0.04, 1);
  asset.oracleQuality = clamp(asset.oracleQuality * (1 - 0.10 * behaviorShift * brittleness), 0.05, 1);
  asset.brokenAssertion = clamp((asset.brokenAssertion ?? 0) + (0.042 * volatility + 0.022 * behaviorShift) * brittleness, 0, 0.95);
  asset.flakiness = clamp(asset.flakiness + 0.008 * depChurn + 0.004 * volatility, 0, 0.92);
  asset.mutationScore = clamp(0.25 * (asset.codeCoverage ?? 0.5) + 0.75 * asset.oracleQuality * (1 - 0.6 * asset.obsolescence), 0, 1);
  return asset;
}

/**
 * Maintain and repair a TestAsset, restoring assertion health and clearing debt.
 */
export function maintainTestAsset(asset, { now = 0, effortFraction = 1, oracleImprovement = 0.06 } = {}) {
  if (asset.status === "retired") return { asset, clearedDebt: 0 };
  const fraction = clamp(effortFraction, 0, 1);
  const clearedDebt = asset.maintenanceDebt * fraction;
  asset.maintenanceDebt = Math.max(0, asset.maintenanceDebt - clearedDebt);
  asset.brokenAssertion = clamp((asset.brokenAssertion ?? 0) * (1 - 0.92 * fraction), 0, 1);
  asset.obsolescence = clamp((asset.obsolescence ?? 0) * (1 - 0.85 * fraction), 0, 1);
  asset.flakiness = clamp(asset.flakiness * (1 - 0.78 * fraction), 0.002, 0.95);
  asset.relevance = clamp(asset.relevance + 0.24 * fraction * (1 - asset.relevance), 0.05, 0.98);
  asset.oracleQuality = clamp(asset.oracleQuality + oracleImprovement * fraction * (1 - asset.oracleQuality), 0.05, 0.98);
  if (fraction >= 0.7) asset.encodesIncorrectBehavior = false;
  if (fraction >= 0.6) asset.flakeStrikes = 0;
  asset.lastMaintainedAt = now;
  asset.testRevision = (asset.testRevision ?? 1) + 1;
  if (asset.status === "quarantined" && fraction >= 0.75 && asset.flakiness <= 0.012 && (asset.brokenAssertion ?? 0) <= 0.05) {
    asset.status = "active";
  }
  asset.mutationScore = clamp(0.25 * (asset.codeCoverage ?? 0.5) + 0.75 * asset.oracleQuality * (1 - 0.5 * asset.obsolescence), 0, 1);
  return { asset, clearedDebt };
}

export function quarantineTestAsset(asset, now = 0) {
  if (asset.status !== "retired") {
    asset.status = "quarantined";
    asset.lastMaintainedAt = now;
  }
  return asset;
}

export function reactivateTestAsset(asset, now = 0) {
  if (asset.status === "quarantined") {
    asset.status = "active";
    asset.lastMaintainedAt = now;
  }
  return asset;
}

export function retireTestAsset(asset, now = 0) {
  asset.status = "retired";
  asset.lastMaintainedAt = now;
  return asset;
}

/**
 * Aggregate fine-grained TestAssets into bounded homogeneous cohorts when enterprise suites grow large.
 * Preserves total execution cost, maintenance debt, coverage, flakiness and regression protection.
 * @param {TestAsset[]} assets
 * @param {number} [maxIndividual=96]
 * @returns {TestAsset[]}
 */
export function compactTestAssetCohorts(assets, maxIndividual = 96) {
  if (assets.length <= maxIndividual) return assets;
  const groups = new Map();
  const preserved = [];
  for (const asset of assets) {
    if (asset.status !== "active" || (asset.protectedDefectIds?.length ?? 0) > 0) {
      preserved.push(asset);
      continue;
    }
    const key = `${asset.repository ?? "repo"}|${asset.strategy.name}|${asset.componentIds.slice().sort().join(",")}`;
    let list = groups.get(key);
    if (!list) {
      list = [];
      groups.set(key, list);
    }
    list.push(asset);
  }
  const compacted = [...preserved];
  for (const [key, list] of groups) {
    if (list.length <= 3) {
      compacted.push(...list);
      continue;
    }
    const totalCount = sum(list.map(a => a.cohortSize ?? 1));
    const weighted = field => sum(list.map(a => (a[field] ?? 0) * (a.cohortSize ?? 1))) / totalCount;
    const unionCoverage = field => clamp(1 - list.reduce((prod, a) => prod * (1 - clamp(a[field] ?? 0, 0, 0.92)), 1), 0, 0.94);
    const meanFlakiness = weighted("flakiness");
    const effectiveFlakeExponent = Math.pow(totalCount, 0.14);
    compacted.push(createTestAsset({
      id: `cohort:${key}:${list[0].createdAt}`,
      repository: list[0].repository,
      strategy: list[0].strategy,
      componentIds: list[0].componentIds,
      createdAt: Math.min(...list.map(a => a.createdAt)),
      lastMaintainedAt: Math.max(...list.map(a => a.lastMaintainedAt)),
      implementationCost: sum(list.map(a => a.implementationCost)),
      executionCost: sum(list.map(a => a.executionCost)),
      maintenanceDebt: sum(list.map(a => a.maintenanceDebt)),
      oracleQuality: weighted("oracleQuality"),
      relevance: weighted("relevance"),
      flakiness: clamp(1 - Math.pow(1 - clamp(meanFlakiness, 0, 0.90), effectiveFlakeExponent), 0, 0.92),
      status: "active",
      testRevision: Math.max(...list.map(a => a.testRevision ?? 1)),
      codeCoverage: unionCoverage("codeCoverage"),
      behavioralCoverage: clamp(unionCoverage("behavioralCoverage") * (0.20 + 0.80 * weighted("oracleQuality")), 0, 0.94),
      mutationScore: weighted("mutationScore"),
      obsolescence: weighted("obsolescence"),
      brokenAssertion: clamp(weighted("brokenAssertion"), 0, 0.92),
      encodesIncorrectBehavior: list.some(a => a.encodesIncorrectBehavior),
      redundancy: clamp(weighted("redundancy") + 0.04 * Math.log1p(totalCount), 0, 0.95),
      cohortSize: totalCount,
      agentBom: list.find(a => a.agentBom)?.agentBom ?? null,
      sharedAssumptionBlindSpot: list.some(a => a.sharedAssumptionBlindSpot),
    }));
  }
  return compacted;
}

/**
 * Model the 4-stage agentic test generation & acceptance pipeline (Meta TestGen-LLM pattern):
 * Generated candidate -> Builds -> Runs reliably -> Adds protection -> Review accepted -> Maintained test asset.
 */
export function runAgenticTestPipeline(input = {}) {
  const seed = input.seed ?? 1;
  const candidateId = String(input.candidateId ?? "cand:1");
  const rng = random(JSON.stringify([seed, "agentic-pipeline", candidateId, input.tick ?? 0]));
  const capability = unit(input.agentCapability, 0.72);
  const envStability = unit(input.environmentFidelity, 0.82);
  const existingCoverage = unit(input.existingCoverage, 0.55);
  const reviewRigor = input.independence?.humanReview ? unit(input.independence.humanReviewRigor, 0.72) : 0.18;
  const reqQuality = unit(input.requirementsQuality, 0.65);

  const copula = input.copula ?? commonCause(seed, input.commonCauseIntensity ?? 55, input.evidenceShare ?? 35);
  const authorBom = input.authorBom ?? createAgentTestingBom("alpha");
  const testBom = input.testBom ?? (
    input.independence?.differentModelFamilies
      ? createAgentTestingBom("beta", {
          instructions: input.independence?.independentSpecifications ? "spec-independent" : authorBom.instructions,
          rubric: input.independence?.propertyBasedValidation ? "property-invariants" : "assertions-beta",
        })
      : createAgentTestingBom("alpha", {
          instructions: input.independence?.independentSpecifications ? "spec-independent" : authorBom.instructions,
          rubric: input.independence?.propertyBasedValidation ? "property-invariants" : authorBom.rubric,
        })
  );
  const week = Math.max(1, Math.floor((input.tick ?? 0) / 7) + 1);
  const authorFault = Boolean(input.authorAssumptionFault ?? copula(authorBom, input.org ?? "org", week, `${candidateId}:dev`));
  const testFault = copula(testBom, input.org ?? "org", week, `${candidateId}:test`);
  const correlation = computeAssumptionCorrelation(authorBom, testBom, input.independence, input.hypotheses);
  const sharedAssumptionError = authorFault && (testFault || rng() < correlation);

  // Gate 1: Builds cleanly.
  const pBuilds = clamp(0.48 + 0.44 * capability, 0.1, 0.98);
  const builds = rng() < pBuilds;
  if (!builds) {
    return { accepted: false, rejectedStage: "builds", sharedAssumptionError, correlation, asset: null,
      inferenceCalls: 1, reviewHours: 0.02 };
  }

  // Gate 2: Runs reliably across smoke repeats (assured non-flaky execution filter).
  const candidateFlakiness = clamp((0.18 * (1 - capability) + 0.14 * (1 - envStability)) * (0.5 + rng()), 0.005, 0.65);
  const runsReliably = rng() < clamp(0.92 - 1.35 * candidateFlakiness, 0.15, 0.98);
  if (!runsReliably) {
    return { accepted: false, rejectedStage: "runs-reliably", sharedAssumptionError, correlation, asset: null,
      inferenceCalls: 1.4, reviewHours: 0.04 };
  }

  // Gate 3: Adds measurable coverage or protection beyond existing suite.
  const saturationPenalty = Math.pow(existingCoverage, 1.35);
  const gapTargeting = input.coverageGapGuided ? 0.22 : 0;
  const pAddsProtection = clamp((0.78 - 0.58 * saturationPenalty + gapTargeting) * (0.55 + 0.45 * capability), 0.06, 0.95);
  const addsProtection = rng() < pAddsProtection;
  if (!addsProtection) {
    return { accepted: false, rejectedStage: "adds-protection", sharedAssumptionError, correlation, asset: null,
      inferenceCalls: 1.6, reviewHours: 0.05 };
  }

  // Gate 4: Human or independent assertion review acceptance.
  // Rigorous review catches incorrect/tautological assertions, while weak review lets shared-assumption assertions slip into the suite!
  const tautological = rng() < 0.28 * (1 - capability) * (1 - reqQuality);
  const badOracle = sharedAssumptionError || tautological;
  const pCatchBadOracle = clamp(
    0.20 + 0.68 * reviewRigor + (input.independence?.propertyBasedValidation ? 0.18 : 0) + (input.independence?.historicalDefectReplay ? 0.14 : 0),
    0.10,
    0.96,
  );
  const rejectedByReview = badOracle ? rng() < pCatchBadOracle : rng() < 0.12 * reviewRigor;
  const reviewHours = 0.08 + 0.28 * reviewRigor;
  if (rejectedByReview) {
    return { accepted: false, rejectedStage: "review", sharedAssumptionError, correlation, asset: null,
      inferenceCalls: 1.8, reviewHours };
  }

  const baseOracle = badOracle
    ? clamp(0.16 + 0.18 * capability, 0.08, 0.36)
    : clamp(0.42 + 0.38 * capability * (0.55 + 0.45 * reqQuality) + 0.12 * reviewRigor, 0.18, 0.92);
  const asset = createTestAsset({
    id: `ai-${candidateId}`,
    repository: input.repository ?? "app/service",
    strategy: input.strategy ?? "ai-generated",
    componentIds: input.componentIds ?? ["core"],
    createdAt: input.tick ?? 0,
    implementationCost: (input.rates?.agentInferencePerCall ?? DEFAULT_RATES.agentInferencePerCall) * 1.8 +
      reviewHours * (input.rates?.engineerHourlyCost ?? DEFAULT_RATES.engineerHourlyCost),
    executionCost: input.executionCost ?? 0.42,
    oracleQuality: baseOracle,
    relevance: clamp(0.68 + 0.22 * capability - 0.18 * existingCoverage, 0.22, 0.95),
    flakiness: clamp(candidateFlakiness * 0.55, 0.006, 0.35),
    codeCoverage: clamp(0.62 + 0.28 * capability, 0.25, 0.96),
    behavioralCoverage: clamp(0.32 + 0.46 * baseOracle, 0.12, 0.88),
    encodesIncorrectBehavior: sharedAssumptionError,
    redundancy: clamp(0.35 * existingCoverage, 0, 0.85),
    agentBom: testBom,
    sharedAssumptionBlindSpot: sharedAssumptionError,
  });

  return {
    accepted: true,
    rejectedStage: null,
    sharedAssumptionError,
    correlation,
    useful: !badOracle && asset.oracleQuality >= 0.45,
    asset,
    inferenceCalls: 1.8,
    reviewHours,
  };
}

const MAX_LEDGER_ATTRIBUTIONS = 512;

function defaultCostKind(category) {
  if (category === "design" || category === "manualExecution") return "human-inspection";
  if (category === "triage") return "investigation-labor";
  if (category === "maintenance") return "testing-maintenance";
  if (category === "compute" || category === "environment") return "runner-execution";
  if (category === "inference") return "agent-inference";
  if (category === "incidentRemediation") return "incident-remediation";
  if (category === "implementation") return "asset-implementation";
  return "release-delay";
}

/**
 * Single-entry economic ledger for manual, exploratory, automated and agentic testing.
 * Enforces exact single-charge conservation per entryId and optional entity-level provenance.
 */
export function createTestingLedger(rates = {}, saved = null, measurementVersion = undefined) {
  const pricing = { ...DEFAULT_RATES, ...rates };
  const resolvedMeasurementVersion = saved
    ? (saved.measurementVersion === undefined ? 1 : saved.measurementVersion)
    : (measurementVersion === undefined ? 1 : measurementVersion);
  if (resolvedMeasurementVersion !== 1 && resolvedMeasurementVersion !== 2) {
    fail("Unsupported testing ledger measurement version");
  }
  if (measurementVersion !== undefined && measurementVersion !== resolvedMeasurementVersion) {
    fail("Conflicting testing ledger measurement version");
  }
  const versionFields = resolvedMeasurementVersion === 2 ? { measurementVersion: 2 } : {};
  const validId = id => typeof id === "string" && id.length > 0;
  const validAmount = n => Number.isFinite(n) && n >= 0;
  const validCount = n => Number.isSafeInteger(n) && n >= 0;
  const valuations = ["modeled-expected", "realized-incident"];
  const validValuation = (value, incident, defect) => valuations.includes(value) &&
    (incident !== null || value === "modeled-expected") && (defect !== null || value === "realized-incident");
  const incidentPrefix = "incident-v2:";
  const incidentEntryId = (incident, defect) => incidentPrefix + JSON.stringify([incident, defect]);
  function savedIds(ids = []) {
    if (!Array.isArray(ids) || ids.some(id => !validId(id))) fail("Invalid saved testing charge IDs");
    const unique = new Set(ids);
    if (unique.size !== ids.length) fail("Invalid saved testing charge IDs");
    return unique;
  }
  const seen = savedIds(saved?.chargedEntryIds);
  let entriesCharged = saved ? saved.entriesCharged : 0;
  if (!validCount(entriesCharged) || entriesCharged < seen.size) fail("Invalid saved testing charge IDs");
  const baseEntryByIncident = new Map();
  const chargedRemediationDefectIds = new Set();
  const legacyIncidentEntries = new Map();
  let deduplicatedIncidentEntries = 0;
  /** @type {Array<Record<string, any>>} */
  const attributions = saved?.attributions === undefined ? [] : structuredClone(saved.attributions);
  let archivedAttributionCount = saved?.archivedAttributionCount ?? 0;
  /** @type {Record<string, { count: number, amount: number, hours: number }>} */
  const archivedByCostKind = structuredClone(saved?.archivedByCostKind ?? {});
  const archivedByValuation = { "modeled-expected": 0, "realized-incident": 0 };
  const categories = {
    design: 0,
    manualExecution: 0,
    implementation: 0,
    compute: 0,
    inference: 0,
    environment: 0,
    triage: 0,
    maintenance: 0,
    releaseDelay: 0,
    incidentRemediation: 0,
  };
  /** @type {Array<{ tick: number, manualCost: number, automatedCost: number, incidentCost: number, uniqueDefects: number }>} */
  const timeline = [];
  const timelineByTick = new Map();
  if (saved) {
    if (!isObject(saved.categories) || !Array.isArray(saved.timeline)) fail("Invalid saved testing ledger");
    for (const key of Object.keys(categories)) {
      const amount = saved.categories[key];
      if (!validAmount(amount)) fail("Invalid saved testing costs");
      categories[key] = amount;
    }
    for (const row of saved.timeline) {
      validateTick(row?.tick);
      if (timelineByTick.has(row.tick) || ![row.manualCost, row.automatedCost, row.incidentCost].every(validAmount)) {
        fail("Invalid saved testing timeline");
      }
      const clonedRow = { ...row };
      timeline.push(clonedRow);
      timelineByTick.set(clonedRow.tick, clonedRow);
    }
    checkConservation();
    restoreAttributions();
  }
  // Legacy saves retain their count, but cannot recover IDs they never stored.
  const priorEntries = entriesCharged - seen.size;
  if (saved?.unidentifiedEntries !== undefined && priorEntries !== saved.unidentifiedEntries) {
    fail("Invalid saved testing charge IDs");
  }

  function validateTick(tick) {
    if (!validAmount(tick) || resolvedMeasurementVersion === 2 &&
        (!Number.isSafeInteger(tick) || tick >= Number.MAX_SAFE_INTEGER)) {
      fail("Invalid testing ledger tick");
    }
  }

  function registerIncident(incident, defect, entryId) {
    if (incident !== null) {
      if (baseEntryByIncident.has(incident)) deduplicatedIncidentEntries++;
      else baseEntryByIncident.set(incident, entryId);
    }
    if (defect !== null) chargedRemediationDefectIds.add(defect);
  }

  function restoreAttributions() {
    if (!Array.isArray(attributions) || attributions.length > MAX_LEDGER_ATTRIBUTIONS ||
        !validCount(archivedAttributionCount) || archivedAttributionCount + attributions.length > entriesCharged ||
        !isObject(archivedByCostKind) || Object.entries(archivedByCostKind).some(([kind, bucket]) =>
          !kind || kind in Object.prototype || !validCount(bucket?.count) ||
          !validAmount(bucket.amount) || !validAmount(bucket.hours)) ||
        sum(Object.values(archivedByCostKind).map(bucket => bucket.count)) !== archivedAttributionCount) {
      fail("Invalid saved testing attribution archive");
    }
    if (saved.archivedByValuation !== undefined) {
      if (!isObject(saved.archivedByValuation) || Object.keys(saved.archivedByValuation).length !== valuations.length ||
          !valuations.every(k => validAmount(saved.archivedByValuation[k])) ||
          sum(Object.values(saved.archivedByValuation)) > (archivedByCostKind["incident-remediation"]?.amount ?? 0) + 1e-6) {
        fail("Invalid saved testing valuation archive");
      }
      for (const kind of valuations) archivedByValuation[kind] = saved.archivedByValuation[kind];
    }
    const rows = new Map();
    for (const row of attributions) {
      if (!isObject(row) || !validId(row.entryId) || rows.has(row.entryId) ||
          !Object.hasOwn(categories, row.category) || !validId(row.costKind) || row.costKind in Object.prototype ||
          !validAmount(row.amount) || row.quantityHours !== undefined && !validAmount(row.quantityHours) ||
          row.laborValue !== undefined && (!validAmount(row.laborValue) || row.laborValue > row.amount) ||
          !timelineByTick.has(row.tick) || saved.chargedEntryIds !== undefined && !seen.has(row.entryId)) {
        fail("Invalid saved testing attribution");
      }
      rows.set(row.entryId, row);
      seen.add(row.entryId);
    }
    const incidents = savedIds(saved.chargedIncidentIds);
    const defects = savedIds(saved.chargedRemediationDefectIds);
    const completeIndex = seen.size + (saved.unidentifiedEntries ?? 0) === entriesCharged;
    let compactedIncidents = 0;
    // Entry IDs survive detail compaction. Rebuild the base and marginal indexes
    // in posting order rather than trusting independently mutable saved sets.
    for (const entry of seen) {
      const row = rows.get(entry);
      let incident, defect;
      if (entry.startsWith(incidentPrefix)) {
        let pair;
        try { pair = JSON.parse(entry.slice(incidentPrefix.length)); } catch { fail("Invalid saved testing incident key"); }
        if (!completeIndex || !Array.isArray(pair) || pair.length !== 2 || entry !== incidentEntryId(pair[0], pair[1])) {
          fail("Invalid saved testing incident key");
        }
        [incident, defect] = pair;
        if (!row) {
          if (!saved.archivedByValuation || ++compactedIncidents > (archivedByCostKind["incident-remediation"]?.count ?? 0)) {
            fail("Invalid saved testing incident archive");
          }
        } else if (!validValuation(row.valuation, incident, defect) ||
            !validAmount(row.baseCharged) || !validAmount(row.severityCharged) ||
            row.amount !== row.baseCharged + row.severityCharged ||
            baseEntryByIncident.has(incident) && row.baseCharged !== 0 ||
            defect === null && row.severityCharged !== 0) {
          fail("Invalid saved testing incident valuation");
        }
      } else if (entry.startsWith("incident:")) {
        // Pre-tuple saves used unescaped separators. Only recover a unique
        // interpretation; neither the valuation nor missing provenance is known.
        const raw = entry.slice("incident:".length);
        const matches = defects.has(raw) ? [[null, raw]] : [];
        for (const match of raw.matchAll(/:defect:/g)) {
          const prefix = raw.slice(0, match.index);
          const suffix = raw.slice(match.index + match[0].length);
          if (incidents.has(prefix) && defects.has(suffix)) matches.push([prefix, suffix]);
        }
        // Older `incident:<defect>:<sequence>` posts carry no causal index.
        // Keep their original replay IDs and USD without guessing a linkage.
        if (!matches.length && !row && /:\d+$/.test(raw)) continue;
        if (matches.length !== 1 || row?.valuation !== undefined) fail("Invalid or ambiguous saved testing incident identity");
        [incident, defect] = matches[0];
        const key = incidentEntryId(incident, defect);
        if (seen.has(key)) fail("Duplicate saved testing incident charge");
        legacyIncidentEntries.set(key, entry);
        if (row) row.historicalAttributionUnknown = true;
      } else {
        if (row?.valuation !== undefined || row?.sharedBaseDeduplicated !== undefined ||
            row?.category === "incidentRemediation" && (row.defectId != null || row.incidentId != null)) {
          fail("Invalid saved testing incident attribution");
        }
        continue;
      }
      const shared = baseEntryByIncident.has(incident);
      if (incident !== null && !validId(incident) || defect !== null && !validId(defect) ||
          defect === null && (incident === null || shared) ||
          row && (row.category !== "incidentRemediation" || row.costKind !== "incident-remediation" ||
            (row.incidentId ?? null) !== incident || (row.defectId ?? null) !== defect ||
            (row.sharedBaseDeduplicated ?? false) !== shared)) fail("Invalid saved testing incident charge");
      registerIncident(incident, defect, entry);
    }
    if (incidents.size !== baseEntryByIncident.size || defects.size !== chargedRemediationDefectIds.size ||
        [...incidents].some(id => !baseEntryByIncident.has(id)) || [...defects].some(id => !chargedRemediationDefectIds.has(id))) {
      fail("Invalid saved testing incident charge IDs");
    }
    incidentValuations();
  }

  function attributionFor(entryId, category, amount, tick, attribution) {
    if (!attribution || typeof attribution !== "object") return;
    const costKind = typeof attribution.costKind === "string" && attribution.costKind
      ? attribution.costKind
      : defaultCostKind(category);
    if (costKind in Object.prototype || attribution.quantityHours !== undefined && !validAmount(attribution.quantityHours) ||
        attribution.laborValue !== undefined && (!validAmount(attribution.laborValue) || attribution.laborValue > amount)) {
      fail("Invalid testing charge attribution");
    }
    return {
      entryId,
      category,
      costKind,
      amount,
      tick,
      ...(Number.isFinite(attribution.quantityHours) && { quantityHours: Number(attribution.quantityHours) }),
      ...(attribution.laborValue !== undefined && { laborValue: attribution.laborValue }),
      ...(attribution.defectId != null && { defectId: String(attribution.defectId) }),
      ...(Array.isArray(attribution.defectIds) && attribution.defectIds.length > 0 && {
        defectIds: [...new Set(attribution.defectIds.map(String))],
      }),
      ...(attribution.evidenceId != null && { evidenceId: String(attribution.evidenceId) }),
      ...(attribution.investigationId != null && { investigationId: String(attribution.investigationId) }),
      ...(attribution.repairId != null && { repairId: String(attribution.repairId) }),
      ...(attribution.assetId != null && { assetId: String(attribution.assetId) }),
      ...(attribution.checkId != null && { checkId: String(attribution.checkId) }),
      ...(attribution.prId != null && { prId: attribution.prId }),
      ...(attribution.incidentId != null && { incidentId: String(attribution.incidentId) }),
      ...(attribution.actorId != null && { actorId: String(attribution.actorId) }),
      ...(attribution.valuation && {
        valuation: attribution.valuation,
        baseCharged: attribution.baseCharged,
        severityCharged: attribution.severityCharged,
      }),
      ...(attribution.sharedBaseDeduplicated === true && { sharedBaseDeduplicated: true }),
    };
  }

  function recordAttribution(row, hidden) {
    attributions.push(row);
    // Unobserved valuations must never displace an operational charge.
    if (hidden || attributions.length > MAX_LEDGER_ATTRIBUTIONS) {
      const oldest = hidden ? attributions.pop() : attributions.shift();
      archivedAttributionCount++;
      const bucket = (archivedByCostKind[oldest.costKind] ??= { count: 0, amount: 0, hours: 0 });
      bucket.count++;
      bucket.amount += oldest.amount;
      bucket.hours += oldest.quantityHours ?? 0;
      if (oldest.valuation) archivedByValuation[oldest.valuation] += oldest.amount;
    }
  }

  function charge(entryId, category, amount, tick = 0, attribution = undefined) {
    if (!validId(entryId)) fail("Testing ledger entryId is required");
    if (entryId.startsWith(incidentPrefix) || entryId.startsWith("incident:") ||
        attribution?.valuation !== undefined || attribution?.sharedBaseDeduplicated !== undefined ||
        category === "incidentRemediation" && (attribution?.incidentId != null ||
          attribution?.defectId != null || attribution?.defectIds?.length)) {
      fail("Use chargeIncident for attributed incident remediation");
    }
    return postCharge(entryId, category, amount, tick, attribution);
  }

  function postCharge(entryId, category, amount, tick, attribution) {
    if (seen.has(entryId)) fail(`Duplicate testing cost charge: ${entryId}`);
    if (!Object.hasOwn(categories, category)) fail(`Unknown testing cost category: ${category}`);
    if (!validAmount(amount)) fail(`Invalid testing cost amount for ${category}: ${amount}`);
    validateTick(tick);
    if (!Number.isSafeInteger(entriesCharged + 1) || !Number.isFinite(sum(Object.values(categories)) + amount)) {
      fail("Testing ledger cost overflow");
    }
    const row = attributionFor(entryId, category, amount, tick, attribution);
    seen.add(entryId);
    entriesCharged++;
    categories[category] += amount;
    let bucket = timelineByTick.get(tick);
    if (!bucket) {
      bucket = { tick, manualCost: 0, automatedCost: 0, incidentCost: 0, uniqueDefects: 0 };
      timeline.push(bucket);
      timelineByTick.set(tick, bucket);
    }
    if (category === "design" || category === "manualExecution") bucket.manualCost += amount;
    else if (category === "incidentRemediation") bucket.incidentCost += amount;
    else bucket.automatedCost += amount;
    if (row) recordAttribution(row, attribution.hidden === true);
    return amount;
  }

  function chargeEngineeringHours(entryId, category, hours, tick = 0, includeOpportunity = true, attribution = undefined) {
    const cleanHours = Math.max(0, hours);
    const rate = pricing.engineerHourlyCost * (includeOpportunity ? 1 + pricing.opportunityMultiplier : 1);
    const enrichedAttribution = { ...attribution, quantityHours: cleanHours,
      laborValue: Math.min(cleanHours * rate, cleanHours * pricing.engineerHourlyCost) };
    return charge(entryId, category, cleanHours * rate, tick, enrichedAttribution);
  }

  /**
   * The first named posting carries the base; each (incident, defect) carries
   * one marginal. A defect without an incident is an independent modeled loss.
   * @param {Record<string, any>} [options]
   */
  function chargeIncident({
    incidentId = undefined,
    defectId = undefined,
    severity = 0.5,
    tick = 0,
    attribution = undefined,
  } = {}) {
    if (incidentId == null && defectId == null || [incidentId, defectId].some(id =>
      id != null && !validId(id) && !Number.isSafeInteger(id))) fail("Invalid testing incident or defect identity");
    const defectKey = defectId == null ? null : String(defectId);
    const incidentKey = incidentId == null ? null : String(incidentId);
    const valuation = attribution?.valuation ?? (incidentKey === null ? "modeled-expected" : "realized-incident");
    if (!validValuation(valuation, incidentKey, defectKey)) fail("Invalid testing incident valuation");
    const key = incidentEntryId(incidentKey, defectKey);
    const baseEntry = baseEntryByIncident.get(incidentKey);
    const entryId = (defectKey === null ? baseEntry : legacyIncidentEntries.get(key)) ?? key;
    const sharedBaseDeduplicated = baseEntry !== undefined;
    if (seen.has(entryId)) {
      return {
        entryId,
        amount: 0,
        baseCharged: 0,
        severityCharged: 0,
        alreadyCharged: true,
        sharedBaseDeduplicated: false,
      };
    }
    if (!validAmount(pricing.incidentBaseCost) || !validAmount(pricing.incidentSeverityCost) ||
        defectKey !== null && !Number.isFinite(severity)) fail("Invalid testing incident cost");
    const baseCharged = sharedBaseDeduplicated ? 0 : pricing.incidentBaseCost;
    const severityCharged = defectKey === null ? 0 : clamp(severity, 0, 1) * pricing.incidentSeverityCost;
    const amount = baseCharged + severityCharged;
    postCharge(entryId, "incidentRemediation", amount, tick, {
      ...(attribution && typeof attribution === "object" ? attribution : {}),
      costKind: "incident-remediation",
      valuation,
      baseCharged,
      severityCharged,
      defectId: defectKey,
      incidentId: incidentKey,
      sharedBaseDeduplicated,
    });
    registerIncident(incidentKey, defectKey, entryId);
    return {
      entryId,
      amount,
      baseCharged,
      severityCharged,
      alreadyCharged: false,
      sharedBaseDeduplicated,
    };
  }

  // Internal valuation trace only. Avoided value is counterfactual, never an
  // incident posting; older and unattributed charges stay explicitly unknown.
  function incidentValuations() {
    const totals = { ...archivedByValuation };
    for (const row of attributions) if (row.valuation) totals[row.valuation] += row.amount;
    const unknown = categories.incidentRemediation - sum(Object.values(totals));
    if (!Number.isFinite(unknown) || unknown < -1e-6) fail("Invalid saved testing incident valuation totals");
    return { ...totals, unknown: Math.max(0, unknown) };
  }

  function cloneAttributionRow(row) {
    return {
      ...row,
      ...(Array.isArray(row.defectIds) && { defectIds: [...row.defectIds] }),
    };
  }

  // Testing prices work rather than paying wages or billing a second runner.
  // Never recover hidden or compacted detail from the deduplication index.
  function transactions(repository = null) {
    return attributions.map(row => transaction({
      id: transactionId("testing", repository, row.entryId), source: "testing", category: row.costKind,
      time: row.tick, clock: "tick", repository, work: row.prId ?? row.repairId, automation: row.assetId,
      attempt: row.checkId, actor: row.actorId, incident: row.incidentId, defect: row.defectId,
      valuation: row.valuation, currency: "USD",
      quantities: row.quantityHours == null ? {} : { estimatedHumanHours: row.quantityHours },
      amounts: row.laborValue == null ? { estimatedCost: row.amount } :
        { laborValue: row.laborValue, opportunityCost: row.amount - row.laborValue },
    }));
  }

  /** @param {Record<string, any>} [filter] */
  function entriesFor(filter = {}) {
    if (!filter || typeof filter !== "object") return attributions.map(cloneAttributionRow);
    return attributions.filter(row => {
      if (filter.defectId != null) {
        const key = String(filter.defectId);
        if (row.defectId !== key && !(Array.isArray(row.defectIds) && row.defectIds.includes(key))) return false;
      }
      if (filter.evidenceId != null && row.evidenceId !== String(filter.evidenceId)) return false;
      if (filter.investigationId != null && row.investigationId !== String(filter.investigationId)) return false;
      if (filter.repairId != null && row.repairId !== String(filter.repairId)) return false;
      if (filter.assetId != null && row.assetId !== String(filter.assetId)) return false;
      if (filter.checkId != null && row.checkId !== String(filter.checkId)) return false;
      if (filter.prId != null && row.prId !== filter.prId) return false;
      if (filter.incidentId != null && row.incidentId !== String(filter.incidentId)) return false;
      if (filter.actorId != null && row.actorId !== String(filter.actorId)) return false;
      if (filter.costKind != null && row.costKind !== String(filter.costKind)) return false;
      if (filter.valuation != null && row.valuation !== filter.valuation) return false;
      return true;
    }).map(cloneAttributionRow);
  }

  /** @param {Record<string, any>} [options] */
  function reconcile({
    avoidedIncidentCost = 0,
    creditedAvoidedDefectIds = [],
    humanAccounting = null,
    repairHoursFromScheduler = 0,
  } = {}) {
    const ledgerConserved = checkConservation();
    const hoursForKind = kind => (archivedByCostKind[kind]?.hours ?? 0) +
      sum(attributions.filter(a => a.costKind === kind).map(a => a.quantityHours ?? 0));
    const uniqueCreditedIds = new Set(creditedAvoidedDefectIds.map(String));
    const duplicateAvoidedCredits = Math.max(0, creditedAvoidedDefectIds.length - uniqueCreditedIds.size);
    const duplicateCharges = priorEntries ? null : entriesCharged - seen.size;
    const expenditureClassesUsd = {
      humanInspection: categories.design + categories.manualExecution,
      investigationLabor: categories.triage,
      repairLabor: 0,
      testingMaintenance: categories.maintenance,
      assetImplementation: categories.implementation,
      runnerExecution: categories.compute + categories.environment,
      agentInference: categories.inference,
      releaseDelay: categories.releaseDelay,
      incidentRemediation: categories.incidentRemediation,
    };
    const totalExpenditureUsd = Number(sum(Object.values(categories)).toFixed(2));
    const sumOfCostClassesUsd = Number(sum(Object.values(expenditureClassesUsd)).toFixed(2));
    const residualUsd = Number((totalExpenditureUsd - sumOfCostClassesUsd).toFixed(4));
    const avoidedIncidentCostUsd = Number((Number(avoidedIncidentCost) || 0).toFixed(2));
    const singleChargeConserved = ledgerConserved && duplicateCharges === 0;
    const conserved = singleChargeConserved && Math.abs(residualUsd) <= 0.02 && duplicateAvoidedCredits === 0;
    return {
      conserved,
      singleChargeConserved,
      duplicateCharges,
      duplicateAvoidedCredits,
      singleAvoidedBenefitConserved: duplicateAvoidedCredits === 0,
      sharedIncidentsCount: baseEntryByIncident.size,
      deduplicatedIncidentEntries,
      entriesCharged,
      totalExpenditureUsd,
      sumOfCostClassesUsd,
      residualUsd,
      avoidedIncidentCostUsd,
      netOwnershipCostUsd: Number((totalExpenditureUsd - avoidedIncidentCostUsd).toFixed(2)),
      humanLaborOverlapPolicy: "separate-domain-valuation-do-not-sum",
      costClassesUsd: {
        ...expenditureClassesUsd,
        estimatedAvoidedExpenditure: avoidedIncidentCost,
      },
      physicalQuantities: {
        humanInspectionHours: hoursForKind("human-inspection"),
        investigationLaborHours: hoursForKind("investigation-labor"),
        repairLaborHours: Math.max(0, repairHoursFromScheduler),
        testingMaintenanceHours: hoursForKind("testing-maintenance"),
      },
      accountingBoundary: {
        humanLaborOverlapPolicy: "separate-domain-valuation-do-not-sum",
        schedulerHumanAccountingPresent: Boolean(humanAccounting),
        repairLaborChargedInTestingLedgerUsd: 0,
        doubleCountedHumanHours: 0,
      },
    };
  }

  function summary({
    avoidedIncidentCost = 0,
    automatedAvoidedIncidentCost = undefined,
    uniqueConfirmedDefects = 0,
    severityWeightedDefects = 0,
    baselineCost = 0,
    baselineDefects = 0,
    baselineSeverityDefects = 0,
    operational = false,
  } = {}) {
    if (resolvedMeasurementVersion === 2 &&
        [avoidedIncidentCost, automatedAvoidedIncidentCost === undefined ? 0 : automatedAvoidedIncidentCost]
          .some(amount => !Number.isFinite(amount) || amount < 0)) {
      fail("Invalid testing ledger avoided incident cost");
    }
    const manualTotal = categories.design + categories.manualExecution;
    const automatedTotal =
      categories.implementation +
      categories.compute +
      categories.inference +
      categories.environment +
      categories.triage +
      categories.maintenance +
      categories.releaseDelay;
    const testingCost = manualTotal + automatedTotal;
    const lifetimeOwnershipCost = testingCost + categories.incidentRemediation;
    const netBenefit = avoidedIncidentCost - testingCost;
    const roi = testingCost > 0 ? netBenefit / testingCost : 0;

    const autoBenefitTotal = automatedAvoidedIncidentCost !== undefined
      ? automatedAvoidedIncidentCost
      : (testingCost > 0 ? avoidedIncidentCost * (automatedTotal / testingCost) : 0);
    const automationRoi = automatedTotal > 0 ? (autoBenefitTotal - automatedTotal) / automatedTotal : 0;

    // Realized break-even tick where cumulative automation avoided incident value >= cumulative automation investment.
    const sorted = timeline.filter(row => !operational || row.automatedCost || row.manualCost).sort((a, b) => a.tick - b.tick);
    const totalTicks = sorted.length ? Math.max(1, sorted.at(-1).tick + 1) : 1;
    const avoidedPerTick = autoBenefitTotal / totalTicks;
    let cumAuto = 0;
    let cumBenefit = 0;
    let realizedBreakEvenTick = -1;
    if (categories.implementation > 0) {
      if (resolvedMeasurementVersion === 1) {
        for (const step of sorted) {
          cumAuto += step.automatedCost;
          cumBenefit += avoidedPerTick;
          if (realizedBreakEvenTick < 0 && cumAuto > 0 && cumBenefit >= cumAuto) {
            realizedBreakEvenTick = step.tick;
          }
        }
      } else {
        // Costs are constant between charges; solve the retrospective linear benefit
        // crossing within each interval without iterating over empty calendar ticks.
        // Compare exact binary64 values as integers so rounding cannot move an
        // exact crossing past the next charge (and products cannot overflow).
        const view = new DataView(new ArrayBuffer(8));
        function binaryAmount(amount) {
          view.setFloat64(0, amount);
          const bits = view.getBigUint64(0);
          const exponent = Number((bits >> 52n) & 0x7ffn);
          return {
            units: (bits & ((1n << 52n) - 1n)) | (exponent ? 1n << 52n : 0n),
            exponent: exponent ? exponent - 1075 : -1074,
          };
        }
        const benefit = binaryAmount(autoBenefitTotal);
        for (const [index, step] of sorted.entries()) {
          cumAuto += step.automatedCost;
          if (cumAuto <= 0 || autoBenefitTotal <= 0 || cumAuto > autoBenefitTotal) continue;
          const end = (sorted[index + 1]?.tick ?? totalTicks) - 1;
          const cost = binaryAmount(cumAuto);
          const shift = cost.exponent - benefit.exponent;
          const numerator = (cost.units * BigInt(totalTicks)) << BigInt(Math.max(0, shift));
          const denominator = benefit.units << BigInt(Math.max(0, -shift));
          const periods = (numerator + denominator - 1n) / denominator;
          const candidate = Math.max(step.tick, Number(periods) - 1);
          if (candidate <= end) {
            realizedBreakEvenTick = candidate;
            break;
          }
        }
      }
    }
    const recurringRate = sorted.length
      ? (automatedTotal - categories.implementation) / totalTicks
      : 0;
    const netRecurringGain = avoidedPerTick - recurringRate;
    const projectedBreakEvenTick = realizedBreakEvenTick >= 0
      ? realizedBreakEvenTick
      : netRecurringGain > 1e-6 && categories.implementation > 0
        ? Math.ceil(categories.implementation / netRecurringGain)
        : -1;

    const deltaCost = testingCost - baselineCost;
    const deltaDefects = uniqueConfirmedDefects - baselineDefects;
    const deltaSeverity = severityWeightedDefects - baselineSeverityDefects;
    const mdv = Math.abs(deltaCost) > 1e-6 ? deltaDefects / (deltaCost / 1000) : (testingCost > 0 ? uniqueConfirmedDefects / (testingCost / 1000) : 0);
    const severityWeightedMdv = Math.abs(deltaCost) > 1e-6
      ? deltaSeverity / (deltaCost / 1000)
      : (testingCost > 0 ? severityWeightedDefects / (testingCost / 1000) : 0);

    return {
      ...versionFields,
      categories: { ...categories },
      manualTotal,
      automatedTotal,
      testingCost,
      incidentCost: categories.incidentRemediation,
      lifetimeOwnershipCost,
      avoidedIncidentCost,
      automatedAvoidedIncidentCost: autoBenefitTotal,
      netBenefit,
      roi,
      automationRoi,
      realizedBreakEvenTick,
      projectedBreakEvenTick,
      marginalDiscoveryValue: mdv,
      severityWeightedMdv,
      entriesCharged,
    };
  }

  function checkConservation() {
    const total = sum(Object.values(categories));
    let manual = 0, automated = 0, incident = 0;
    for (const row of timeline) {
      manual += row.manualCost;
      automated += row.automatedCost;
      incident += row.incidentCost;
    }
    if (!Number.isFinite(total) || !Number.isFinite(manual + automated + incident)) {
      fail("Testing economic ledger cost overflow");
    }
    const differs = (expected, actual) => Math.abs(expected - actual) > 1e-6 * Math.max(1, expected);
    if (differs(total, manual + automated + incident) || differs(categories.incidentRemediation, incident) ||
        differs(categories.design + categories.manualExecution, manual)) {
      fail("Testing economic ledger failed single-charge conservation");
    }
    return true;
  }

  const snapshot = () => ({
    ...versionFields,
    categories: { ...categories },
    entriesCharged,
    chargedEntryIds: [...seen],
    ...(priorEntries > 0 && { unidentifiedEntries: priorEntries }),
    timeline: structuredClone(timeline),
    ...(baseEntryByIncident.size > 0 && { chargedIncidentIds: [...baseEntryByIncident.keys()] }),
    ...(chargedRemediationDefectIds.size > 0 && { chargedRemediationDefectIds: [...chargedRemediationDefectIds] }),
    ...(attributions.length > 0 && { attributions: structuredClone(attributions) }),
    ...(archivedAttributionCount > 0 && {
      archivedAttributionCount,
      archivedByCostKind: structuredClone(archivedByCostKind),
      archivedByValuation: { ...archivedByValuation },
    }),
  });
  return {
    pricing,
    charge,
    chargeEngineeringHours,
    chargeIncident,
    transactions,
    incidentValuations,
    entriesFor,
    reconcile,
    summary,
    snapshot,
    checkConservation,
    hasCharged: id => seen.has(id),
  };
}

/**
 * Execute an automated test check and separate underlying ground-truth cause from observable CI symptoms.
 */
export function evaluateCheckExecution({
  seed = 1,
  runKey = "run:1",
  assets = [],
  defects = [],
  environmentFidelity = 0.82,
  requirementsQuality = 0.68,
  infrastructureFailureRate = 0.012,
  timeoutPressure = 0.02,
  priorExploratoryKnowledge = 0,
  independence = {},
  hypotheses = {},
  executionOrdinal = 0,
  traceDetection = false,
}) {
  const activeAssets = assets.filter(a => a.status === "active");
  const rng = random(JSON.stringify([seed, "check-exec", runKey, executionOrdinal]));

  if (!activeAssets.length) {
    return {
      observable: { conclusion: "neutral", symptom: "no-active-tests", durationSeconds: 2, failingAssetIds: [], logClue: "empty-suite" },
      latent: { underlyingCause: "clean-pass", triggeredDefects: [], observedDefects: [], detectedDefects: [], flakyAssetIds: [], brokenAssetIds: [] },
    };
  }

  // Infrastructure and timeout failures occur at the runner/environment boundary.
  if (rng() < infrastructureFailureRate) {
    return {
      observable: { conclusion: "failure", symptom: "runner-error", durationSeconds: 18, failingAssetIds: [], logClue: "runner-lost" },
      latent: { underlyingCause: "infrastructure-failure", triggeredDefects: [], observedDefects: [], detectedDefects: [], flakyAssetIds: [], brokenAssetIds: [] },
    };
  }
  const suiteSeconds = sum(activeAssets.map(a => Math.max(2, a.executionCost * 35)));
  if (rng() < clamp(timeoutPressure * Math.max(0, (suiteSeconds - 420) / 2400), 0, 0.65)) {
    return {
      observable: { conclusion: "failure", symptom: "timed-out", durationSeconds: suiteSeconds, failingAssetIds: [activeAssets[0].id], logClue: "step-timeout" },
      latent: { underlyingCause: "timeout", triggeredDefects: [], observedDefects: [], detectedDefects: [], flakyAssetIds: [], brokenAssetIds: [] },
    };
  }
  if (rng() < clamp(0.025 * Math.pow(1 - environmentFidelity, 1.5), 0, 0.28)) {
    return {
      observable: { conclusion: "failure", symptom: "env-error", durationSeconds: Math.round(suiteSeconds * 0.45), failingAssetIds: [activeAssets[0].id], logClue: "config-drift" },
      latent: { underlyingCause: "environment-mismatch", triggeredDefects: [], observedDefects: [], detectedDefects: [], flakyAssetIds: [], brokenAssetIds: [] },
    };
  }

  const triggeredDefects = new Set();
  const observedDefects = new Set();
  const detectedDefects = new Set();
  const flakyAssetIds = [];
  const brokenAssetIds = [];
  const failingAssetIds = new Set();

  const evidence = [];
  const evaluations = traceDetection ? [] : null;
  const liveDefects = defects.filter(d => d.status !== "fixed" && d.status !== "escaped" && d.status !== "retired");
  for (const asset of activeAssets) {
    const assetKey = `${seed}|asset-exec|${runKey}|${asset.id}|${executionOrdinal}`;
    if (hash(`${assetKey}|broken`) < (asset.brokenAssertion ?? 0)) {
      brokenAssetIds.push(asset.id);
      failingAssetIds.add(asset.id);
    }
    if (hash(`${assetKey}|flaky`) < asset.flakiness) {
      flakyAssetIds.push(asset.id);
      failingAssetIds.add(asset.id);
    }
    const provenance = assetProvenance(asset);
    for (const defect of liveDefects) {
      const res = evaluateConditionalDetection(defect, {
        seed,
        asset,
        strategy: asset.strategy,
        environmentFidelity,
        requirementsQuality,
        priorExploratoryKnowledge,
        independence,
        hypotheses,
        executionOrdinal,
        availableTimeHours: Math.max(0.2, (asset.executionCost * 0.6) / Math.max(1, asset.cohortSize ?? 1)),
      });
      evaluations?.push({ assetId: asset.id, defectId: defect.id, ...res });
      if (res.triggered) triggeredDefects.add(defect.id);
      if (res.observed) {
        observedDefects.add(defect.id);
        evidence.push({
          defectId: defect.id,
          strategy: asset.strategy.name,
          assetId: asset.id,
          actor: asset.strategy.execution === "agent" ? "agent" : "CI",
          channel: "automated",
          ...(provenance && { provenance }),
          attempt: executionOrdinal,
          confidence: res.pRecognizeGivenObserve,
          detected: res.detected,
        });
      }
      if (res.detected) {
        detectedDefects.add(defect.id);
        failingAssetIds.add(asset.id);
      }
    }
  }

  let underlyingCause = "clean-pass";
  if (detectedDefects.size > 0) underlyingCause = "genuine-defect";
  else if (brokenAssetIds.length > 0) underlyingCause = "broken-assertion";
  else if (flakyAssetIds.length > 0) underlyingCause = "flaky-test";
  else if (observedDefects.size > 0 && rng() < 0.25) underlyingCause = "inconclusive";

  const failed = underlyingCause !== "clean-pass" && underlyingCause !== "inconclusive";
  const conclusion = failed ? "failure" : underlyingCause === "inconclusive" ? "neutral" : "success";
  const symptom = !failed
    ? (underlyingCause === "inconclusive" ? "ambiguous-log" : "green")
    : flakyAssetIds.length > 0 && detectedDefects.size === 0
      ? "intermittent-failure"
      : "assertion-failure";

  return {
    observable: {
      conclusion,
      symptom,
      durationSeconds: Math.round(suiteSeconds),
      failingAssetIds: [...failingAssetIds],
      logClue: symptom,
    },
    latent: {
      underlyingCause,
      evidence,
      triggeredDefects: [...triggeredDefects],
      observedDefects: [...observedDefects],
      detectedDefects: [...detectedDefects],
      ...(evaluations && { evaluations }),
      flakyAssetIds,
      brokenAssetIds,
    },
  };
}

// Classification uses the observable log only. A diagnosis is not the answer key.
export function diagnoseTestingFailure({ symptom, conclusion }) {
  if (conclusion !== "failure") return null;
  switch (symptom) {
    case "intermittent-failure": return { diagnosis: "flake", confidence: 0.75, hours: 0.45 };
    case "assertion-failure": return { diagnosis: "code", confidence: 0.65, hours: 0.75 };
    case "runner-error": case "env-error": case "timed-out":
      return { diagnosis: "environment", confidence: 0.85, hours: 0.6 };
    default: return null;
  }
}

/**
 * Create an NPC testing belief and expertise state.
 */
export function createTestingBeliefState(initial = {}) {
  return {
    signalTrust: unit(initial.signalTrust, 0.78),
    protectionConfidence: unit(initial.protectionConfidence, 0.68),
    perceivedExploratoryValue: unit(initial.perceivedExploratoryValue, 0.55),
    perceivedAutomationRoi: unit(initial.perceivedAutomationRoi, 0.60),
    domainExpertise: unit(initial.domainExpertise, 0.62),
    componentFamiliarity: isObject(initial.componentFamiliarity) ? { ...initial.componentFamiliarity } : { core: 0.60 },
    explorationFatigue: unit(initial.explorationFatigue, 0.05),
    truePositivesObserved: 0,
    falseAlarmsObserved: 0,
    escapedDefectsObserved: 0,
    exploratoryFinds: 0,
  };
}

/**
 * Update NPC beliefs from observed testing, triage, exploration, and production escape outcomes.
 */
export function updateTestingBeliefs(beliefs, event) {
  if (event.type === "investigation-outcome") {
    const confidence = unit(event.confidence, 1);
    if (!confidence) return beliefs;
    if (event.cause === "environment-failure") {
      beliefs.infrastructureFailuresObserved = (beliefs.infrastructureFailuresObserved ?? 0) + 1;
      return beliefs;
    }
    if (event.genuineDefect) {
      beliefs.truePositivesObserved++;
      beliefs.signalTrust = clamp(beliefs.signalTrust + 0.09 * confidence * (1 - beliefs.signalTrust), 0.05, 0.99);
      beliefs.protectionConfidence = clamp(beliefs.protectionConfidence + 0.05 * confidence * (1 - beliefs.protectionConfidence), 0.05, 0.98);
    } else {
      beliefs.falseAlarmsObserved++;
      const penalty = event.cause === "flaky-test"
        ? 0.085
        : event.cause === "broken-assertion"
          ? 0.045
          : 0.022;
      beliefs.signalTrust = clamp(beliefs.signalTrust - penalty * confidence, 0.04, 0.99);
      beliefs.perceivedAutomationRoi = clamp(beliefs.perceivedAutomationRoi - 0.04 * confidence, 0.05, 0.98);
    }
  } else if (event.type === "clean-check") {
    if (beliefs.signalTrust < 0.86) {
      beliefs.signalTrust = clamp(beliefs.signalTrust + 0.008 * (0.86 - beliefs.signalTrust), 0.04, 0.99);
    }
  } else if (event.type === "escaped-defect") {
    beliefs.escapedDefectsObserved++;
    const drop = 0.06 + 0.09 * unit(event.severity, 0.5);
    beliefs.protectionConfidence = clamp(beliefs.protectionConfidence - drop, 0.04, 0.98);
    beliefs.perceivedExploratoryValue = clamp(beliefs.perceivedExploratoryValue + 0.05, 0.05, 0.98);
  } else if (event.type === "exploratory-session") {
    if ((event.discoveries ?? 0) > 0) {
      beliefs.exploratoryFinds += event.discoveries;
      beliefs.perceivedExploratoryValue = clamp(beliefs.perceivedExploratoryValue + 0.07 * event.discoveries, 0.05, 0.98);
    } else {
      beliefs.perceivedExploratoryValue = clamp(beliefs.perceivedExploratoryValue - 0.02, 0.05, 0.98);
    }
    if (!event.skipSkillIncrement) {
      const comp = event.component ?? "core";
      const curFam = beliefs.componentFamiliarity[comp] ?? 0.5;
      beliefs.componentFamiliarity[comp] = clamp(curFam + 0.018 * (0.94 - curFam), 0.05, 0.99);
      beliefs.domainExpertise = clamp(beliefs.domainExpertise + 0.003 * (0.94 - beliefs.domainExpertise), 0.05, 0.99);
    }
    beliefs.explorationFatigue = clamp(beliefs.explorationFatigue + 0.045 * Math.max(0.2, event.hours ?? 1), 0, 0.92);
  } else if (event.type === "rest") {
    beliefs.explorationFatigue = clamp(beliefs.explorationFatigue * 0.45, 0, 0.92);
  } else if (event.type === "maintenance-backlog") {
    const burden = unit(event.backlogRatio, 0);
    beliefs.perceivedAutomationRoi = clamp(beliefs.perceivedAutomationRoi * (1 - 0.08 * burden), 0.05, 0.98);
  }
  return beliefs;
}

/**
 * Choose an NPC testing decision from observable evidence, beliefs, maintenance backlog and deadline pressure.
 */
export function chooseTestingAction(beliefs, context = {}) {
  const deadlinePressure = unit(context.deadlinePressure, 0.30);
  const maintenanceBacklog = unit(context.maintenanceBacklogRatio, 0.15);
  const hasFailure = Boolean(context.checkFailed);
  const retriesUsed = context.retriesUsed ?? 0;
  const maxRetries = context.maxRetries ?? 2;
  const unguardedFixes = context.unguardedFixedDefects ?? 0;
  const ambiguity = unit(context.changeAmbiguity, 0.35);

  /** @type {Record<string, number>} */
  const scores = {};
  if (hasFailure) {
    scores["investigate-failure"] = 0.30 + 0.62 * beliefs.signalTrust - 0.28 * deadlinePressure;
    scores["retry-check"] = retriesUsed < maxRetries
      ? 0.24 + 0.58 * (1 - beliefs.signalTrust) + 0.22 * deadlinePressure
      : -1;
    scores["repair-or-quarantine-test"] = (context.symptom === "intermittent-failure" ? 0.36 : 0.18) +
      0.42 * maintenanceBacklog - 0.30 * deadlinePressure;
    scores["accept-release-risk"] = context.requiredChecks && !context.allowBypass
      ? -1
      : -0.06 + 0.52 * deadlinePressure + 0.58 * Math.max(0, 0.72 - beliefs.signalTrust);
    scores["request-specialist-review"] = 0.14 + 0.35 * ambiguity + 0.20 * beliefs.signalTrust - 0.22 * deadlinePressure;
  } else {
    scores["add-regression-protection"] = unguardedFixes > 0
      ? 0.42 + 0.32 * (1 - beliefs.protectionConfidence) - 0.24 * deadlinePressure
      : 0.10;
    scores["perform-exploratory-testing"] = 0.20 + 0.48 * beliefs.perceivedExploratoryValue +
      0.26 * ambiguity - 0.28 * beliefs.explorationFatigue - 0.25 * deadlinePressure;
    scores["invest-in-automation"] = 0.18 + 0.45 * beliefs.perceivedAutomationRoi +
      0.25 * (1 - beliefs.protectionConfidence) - 0.38 * maintenanceBacklog - 0.22 * deadlinePressure;
    scores["repair-or-quarantine-test"] = maintenanceBacklog > 0.22
      ? 0.22 + 0.56 * maintenanceBacklog - 0.32 * deadlinePressure
      : 0.06;
    scores["defer-maintenance"] = 0.12 + 0.52 * deadlinePressure + 0.24 * maintenanceBacklog * deadlinePressure;
    scores["request-specialist-review"] = ambiguity > 0.55 ? 0.26 + 0.38 * ambiguity - 0.20 * deadlinePressure : 0.08;
    scores["accept-release-risk"] = 0.16 + 0.48 * deadlinePressure + 0.22 * beliefs.protectionConfidence;
  }

  let best = "defer-maintenance";
  let bestScore = -Infinity;
  for (const [decision, score] of Object.entries(scores)) {
    if (score > bestScore) {
      bestScore = score;
      best = decision;
    }
  }
  return { decision: best, scores };
}

/**
 * Run an adaptive exploratory testing session and convert confirmed discoveries into
 * reusable regression test assets, documentation capital, and improved requirements.
 */
export function runExploratorySession({
  seed = 1,
  sessionId = "exp:1",
  tick = 0,
  defects = [],
  beliefs,
  component = "core",
  hours = 1.5,
  environmentFidelity = 0.84,
  requirementsQuality = 0.65,
  npcVerification = undefined,
  effectiveReviewHours = undefined,
  actor = "tester",
  humanChannel = "exploratory",
  documentationCapital = 0.50,
  sessionOrdinalOnRevision = 0,
  convertDiscoveries = true,
  strategy = "exploratory",
  externalSkillModel = false,
  resultKey = defect => defect.id,
}) {
  const resolvedStrategy = resolveTestingStrategy(strategy);
  const familiarity = beliefs.componentFamiliarity[component] ?? 0.55;
  const candidates = defects.filter(d => d.status !== "fixed" && d.status !== "escaped" && d.status !== "retired" &&
    d.discoverability.affectedComponents.includes(component));

  const discovered = [];
  const corroborated = [];
  const observations = [];
  const perDefectHours = hours / Math.max(1, Math.min(4, candidates.length));
  for (let i = 0; i < candidates.length; i++) {
    const defect = candidates[i];
    const res = evaluateConditionalDetection(defect, {
      seed,
      strategy: resolvedStrategy,
      componentIds: [component],
      environmentFidelity,
      requirementsQuality: clamp(requirementsQuality + 0.18 * documentationCapital, 0, 0.98),
      npcExpertise: beliefs.domainExpertise,
      npcVerification,
      effectiveReviewHours,
      componentFamiliarity: familiarity,
      availableTimeHours: perDefectHours,
      explorationFatigue: beliefs.explorationFatigue,
      priorExploratoryKnowledge: familiarity * 0.5,
      executionOrdinal: i + tick * 17,
      sessionOrdinalOnRevision,
    });
    if (!res.observed) continue;
    const first = recordTestingEvidence(defect, {
      strategy: resolvedStrategy.name, actor, channel: resolvedStrategy.execution === "human" ? humanChannel : "automated",
      checkId: sessionId, observedAt: tick, confirmedAt: res.detected ? tick : null,
    });
    if (!res.detected) observations.push(defect.id);
    if (first) discovered.push(defect);
    else if (res.detected) corroborated.push(defect);
  }

  /** @type {TestAsset[]} */
  const createdRegressionAssets = [];
  let addedDocumentation = 0.02 * Math.min(2, hours) * (1 - documentationCapital);
  let addedRequirementsClarity = 0.015 * Math.min(2, hours) * (1 - requirementsQuality);

  if (convertDiscoveries) {
    for (const defect of discovered) {
      addedDocumentation += 0.045 * (1 - documentationCapital);
      addedRequirementsClarity += 0.05 * defect.discoverability.specificationAmbiguity * (1 - requirementsQuality);
      createdRegressionAssets.push(createTestAsset({
        id: `reg:${sessionId}:${defect.id}`,
        repository: defect.repository,
        strategy: "traditional-ci",
        componentIds: [...defect.discoverability.affectedComponents],
        createdAt: tick,
        implementationCost: 85,
        executionCost: 0.35,
        oracleQuality: clamp(0.74 + 0.18 * beliefs.domainExpertise, 0.4, 0.96),
        relevance: 0.90,
        flakiness: 0.012,
        codeCoverage: 0.68,
        behavioralCoverage: 0.72,
        protectedDefectIds: [defect.id],
      }));
    }
  }

  updateTestingBeliefs(beliefs, {
    type: "exploratory-session",
    discoveries: discovered.length,
    component,
    hours,
    skipSkillIncrement: Boolean(externalSkillModel),
  });

  return {
    discoveredDefects: discovered.map(resultKey),
    corroboratedDefects: corroborated.map(resultKey),
    duplicateDiscoveryEffortHours: corroborated.length
      ? hours * corroborated.length / (discovered.length + corroborated.length) : 0,
    unexpectedObservations: observations,
    createdRegressionAssets,
    documentationGain: clamp(addedDocumentation, 0, 0.35),
    requirementsClarityGain: clamp(addedRequirementsClarity, 0, 0.35),
    knowledgeTransferGain: 0.03 * discovered.length + 0.01 * hours,
  };
}

/**
 * Compute comprehensive 10-dimension testing telemetry, keeping coverage, mutation score,
 * actual defect detection and production quality strictly distinct.
 */
export function computeTestingMetrics({
  assets = [],
  defects = [],
  ledgerSummary,
  checkHistory = [],
  agenticHistory = [],
  beliefsList = [],
  decisionsHistory = [],
  allocationHours = {},
}) {
  const active = assets.filter(a => a.status === "active");
  const totalCohortCount = sum(active.map(a => a.cohortSize ?? 1));
  const weightedAsset = field => totalCohortCount > 0
    ? sum(active.map(a => (a[field] ?? 0) * (a.cohortSize ?? 1))) / totalCohortCount
    : 0;

  // Distinct structural vs behavioral vs fault-seeded vs actual quality measures,
  // aggregated per component so coverage of one module never masks untested modules:
  const componentSet = new Set();
  for (const a of assets) {
    for (const cid of a.componentIds ?? ["core"]) componentSet.add(cid);
  }
  for (const d of defects) {
    for (const cid of d.discoverability?.affectedComponents ?? d.affectedComponents ?? ["core"]) componentSet.add(cid);
  }
  if (!componentSet.size) componentSet.add("core");
  const allComponents = [...componentSet];

  let codeCovSum = 0;
  let behavCovSum = 0;
  for (const cid of allComponents) {
    const covering = active.filter(a => (a.componentIds ?? ["core"]).includes(cid));
    if (!covering.length) continue;
    const compUnits = sum(covering.map(a => a.cohortSize ?? 1));
    const compMeanOracle = compUnits > 0
      ? sum(covering.map(a => a.oracleQuality * (a.cohortSize ?? 1))) / compUnits
      : 0.5;
    const compCode = clamp(
      1 - covering.reduce((p, a) => {
        const eff = clamp((a.codeCoverage ?? 0) * (1 - 0.45 * clamp(a.redundancy ?? 0, 0, 0.95)), 0, 0.92);
        return p * (1 - eff);
      }, 1),
      0,
      0.95,
    );
    const rawBehav = clamp(
      1 - covering.reduce((p, a) => {
        const eff = clamp(
          (a.behavioralCoverage ?? 0) * (1 - (a.obsolescence ?? 0)) * (1 - 0.45 * clamp(a.redundancy ?? 0, 0, 0.95)),
          0,
          0.92,
        );
        return p * (1 - eff);
      }, 1),
      0,
      0.95,
    );
    const compBehav = clamp(rawBehav * (0.18 + 0.82 * compMeanOracle), 0, 0.95);
    codeCovSum += compCode;
    behavCovSum += compBehav;
  }
  const codeCoverage = active.length ? clamp(codeCovSum / allComponents.length, 0, 0.99) : 0;
  const behavioralCoverage = active.length ? clamp(behavCovSum / allComponents.length, 0, 0.99) : 0;
  const mutationScore = clamp(weightedAsset("mutationScore"), 0, 1);

  const confirmed = defects.filter(d => d.status === "confirmed" || d.status === "fixed");
  const escaped = defects.filter(d => d.status === "escaped");
  const regressions = defects.filter(d => Boolean(d.discoverability?.regression ?? d.regression));
  const escapedRegressions = regressions.filter(d => d.status === "escaped");
  const totalIntroduced = defects.length;

  const actualDefectDetection = totalIntroduced > 0 ? confirmed.length / totalIntroduced : 1;
  const escapedSeveritySum = sum(escaped.map(d => d.severity));
  const totalSeveritySum = Math.max(1e-6, sum(defects.map(d => d.severity)));
  const productionQuality = totalIntroduced > 0 ? clamp(1 - escapedSeveritySum / totalSeveritySum, 0, 1) : 1;

  // Complementarity: unique vs overlapping discoveries across strategies.
  /** @type {Record<string, number>} */
  const uniqueByStrategy = {};
  let multiStrategyOverlaps = 0;
  for (const d of confirmed) {
    if (d.discoveredBy.length === 1) {
      const s = d.discoveredBy[0];
      uniqueByStrategy[s] = (uniqueByStrategy[s] ?? 0) + 1;
    } else if (d.discoveredBy.length > 1) {
      multiStrategyOverlaps++;
    }
  }

  // Reliability & feedback latency from check executions.
  const failedChecks = checkHistory.filter(c => c.conclusion === "failure");
  const falsePositiveChecks = failedChecks.filter(c => ["flaky-test", "broken-assertion"].includes(c.underlyingCause));
  const infrastructureFailures = failedChecks.filter(c =>
    ["timeout", "environment-mismatch", "infrastructure-failure"].includes(c.underlyingCause));
  const truePositiveChecks = failedChecks.filter(c => c.underlyingCause === "genuine-defect");
  const falsePositiveRate = checkHistory.length > 0 ? falsePositiveChecks.length / checkHistory.length : 0;
  const testFailures = truePositiveChecks.length + falsePositiveChecks.length;
  const failurePrecision = testFailures > 0 ? truePositiveChecks.length / testFailures : 1;
  const meanCiTurnaroundSeconds = checkHistory.length > 0
    ? sum(checkHistory.map(c => c.turnaroundSeconds ?? c.durationSeconds ?? 0)) / checkHistory.length
    : 0;
  const detectionLatencies = confirmed
    .filter(d => d.confirmedAt != null)
    .map(d => Math.max(0, d.confirmedAt - d.introducedAt));
  const meanDetectionLatency = detectionLatencies.length > 0
    ? sum(detectionLatencies) / detectionLatencies.length
    : -1;

  // Agentic testing pipeline metrics.
  const totalCandidates = agenticHistory.length;
  const acceptedCandidates = agenticHistory.filter(c => c.accepted);
  const usefulCandidates = agenticHistory.filter(c => c.accepted && c.useful);
  const correlatedCandidates = agenticHistory.filter(c => c.sharedAssumptionError);

  // Sustainability & organization metrics.
  const maintenanceBacklog = sum(assets.filter(a => a.status !== "retired").map(a => a.maintenanceDebt));
  const obsoleteAssetFraction = active.length > 0
    ? active.filter(a => (a.obsolescence ?? 0) > 0.45).length / active.length
    : 0;
  const meanSignalTrust = beliefsList.length > 0
    ? sum(beliefsList.map(b => b.signalTrust)) / beliefsList.length
    : 0.78;
  const ignoredFailureActions = decisionsHistory.filter(d => d.checkFailed && (d.decision === "accept-release-risk" || d.decision === "retry-check")).length;
  const failedDecisionOpportunities = decisionsHistory.filter(d => d.checkFailed).length;
  const ignoredFailureRate = failedDecisionOpportunities > 0 ? ignoredFailureActions / failedDecisionOpportunities : 0;

  const totalHours = Math.max(1e-6, sum(Object.values(allocationHours)));
  const defectsPerEngineeringHour = confirmed.length / totalHours;
  const costPerDiscovery = confirmed.length > 0 ? (ledgerSummary?.testingCost ?? 0) / confirmed.length : -1;

  return {
    codeCoverage,
    behavioralCoverage,
    mutationScore,
    actualDefectDetection,
    productionQuality,
    detection: {
      uniqueConfirmedDefects: confirmed.length,
      severityWeightedDiscovery: sum(confirmed.map(d => d.severity)),
      detectionProbability: actualDefectDetection,
    },
    prevention: {
      regressionRecurrenceRate: regressions.length > 0 ? escapedRegressions.length / regressions.length : 0,
      escapedDefects: escaped.length,
      productionIncidents: escaped.filter(d => d.severity >= 0.35).length,
    },
    efficiency: {
      defectsPerEngineeringHour,
      costPerDiscovery,
      marginalDiscoveryValue: ledgerSummary?.marginalDiscoveryValue ?? 0,
      severityWeightedMdv: ledgerSummary?.severityWeightedMdv ?? 0,
    },
    feedback: {
      meanDetectionLatency,
      meanInvestigationLatency: checkHistory.length > 0
        ? sum(checkHistory.map(c => c.investigationHours ?? 0)) / Math.max(1, failedChecks.length)
        : 0,
      meanCiTurnaroundSeconds,
    },
    reliability: {
      meanFlakiness: weightedAsset("flakiness"),
      infrastructureFailures: infrastructureFailures.length,
      flakyAttempts: failedChecks.filter(c => c.underlyingCause === "flaky-test").length,
      falsePositiveRate,
      failurePrecision,
    },
    economics: ledgerSummary ?? null,
    sustainability: {
      meanAssetRelevance: weightedAsset("relevance"),
      obsoleteAssetFraction,
      maintenanceBacklog,
      quarantinedAssets: assets.filter(a => a.status === "quarantined").length,
      activeAssets: totalCohortCount,
    },
    complementarity: {
      uniqueByStrategy,
      multiStrategyOverlaps,
    },
    agentic: {
      candidatesGenerated: totalCandidates,
      candidateAcceptanceRate: totalCandidates > 0 ? acceptedCandidates.length / totalCandidates : 0,
      usefulGenerationRate: totalCandidates > 0 ? usefulCandidates.length / totalCandidates : 0,
      correlatedErrorRate: totalCandidates > 0 ? correlatedCandidates.length / totalCandidates : 0,
    },
    organization: {
      meanSignalTrust,
      ignoredFailureRate,
      allocationShares: Object.fromEntries(
        Object.entries(allocationHours).map(([k, v]) => [k, v / totalHours]),
      ),
    },
  };
}

export const QUALITY_MEASUREMENT_VERSION = 2;

/**
 * Canonical Phase 2C Section 10 quality measurement projection.
 * Version 1 named any additional detector an independent confirmation. Version 2
 * distinguishes structural separation from shared or unknown source provenance.
 */
export function computeQualityMeasurements({
  measurementVersion = QUALITY_MEASUREMENT_VERSION,
  defects = [],
  openDefects = undefined,
  population = null,
  archivedTotals = null,
  checkHistory = [],
  investigations = [],
  repairs = [],
  incidents = [],
  duplicateDiscoveryEffortHours = 0,
  resourceHours = 0,
  now = 0,
  secondsPerHour = 3600,
  truth = false,
} = {}) {
  if (measurementVersion !== 1 && measurementVersion !== 2) fail("Unsupported quality measurement version");
  const unitScale = secondsPerHour > 0 ? secondsPerHour : 3600;
  const archived = archivedTotals ?? {};
  const visible = truth ? defects : defects.filter(isPlayerObservableDefect);
  const resolvedOpen = Array.isArray(openDefects)
    ? openDefects
    : defects.filter(d => d.status === "latent" || d.status === "suspected" || d.status === "confirmed");

  const evidenceCheckIds = new Set();
  let defectEvidenceCount = 0;
  for (const d of visible) {
    const evList = truth
      ? (d.evidence ?? [])
      : (d.evidence ?? []).filter(e => e.confirmedAt != null);
    const archivedEvCount = truth
      ? (d.archivedEvidenceCount ?? 0)
      : (d.archivedConfirmedEvidenceCount ?? 0);
    defectEvidenceCount += evList.length + archivedEvCount;
    for (const e of evList) {
      if (e.checkId) evidenceCheckIds.add(e.checkId);
    }
  }
  const hasRecordedEvidence = c => truth
    ? Boolean(c.defectEvidenceRecorded) || Boolean(c.checkId && evidenceCheckIds.has(c.checkId))
    : Boolean(c.confirmedDefectEvidenceRecorded) || Boolean(c.checkId && evidenceCheckIds.has(c.checkId));
  const nonDefectFailureObservations = checkHistory
    .filter(c => c.conclusion === "failure" && !hasRecordedEvidence(c))
    .length;
  const archivedObservations = truth
    ? (archived.observations ?? 0) + (archived.nonDefectFailedChecks ?? 0)
    : (archived.observableObservations ?? 0) +
      (archived.observableNonDefectFailedChecks ?? archived.nonDefectFailedChecks ?? 0);
  const observations = defectEvidenceCount + nonDefectFailureObservations + archivedObservations;

  const confirmedList = visible.filter(d =>
    d.confirmedAt != null ||
    d.status === "confirmed" ||
    d.status === "fixed" ||
    (d.status === "escaped" && (truth || Boolean(d.escapedObserved)) && d.confirmedAt != null));
  const confirmedDefects = confirmedList.length + (archived.confirmedDefects ?? 0);
  const firstDiscoveries = visible.filter(d => d.firstDiscoverySource != null || d.confirmedAt != null).length +
    (archived.firstDiscoveries ?? 0);
  const confirmations = confirmationMetrics(confirmedList, archived, measurementVersion);

  const falsePositives = truth
    ? checkHistory.filter(c =>
        c.conclusion === "failure" &&
        typeof c.underlyingCause === "string" &&
        c.underlyingCause !== "genuine-defect").length + (archived.falsePositiveChecks ?? 0)
    : null;
  const confirmedFalseAlarms = investigations.filter(inv =>
    inv.cause === "flaky-test" || inv.cause === "environment-failure").length + (archived.confirmedFalseAlarms ?? 0);

  const detectionSamples = truth
    ? defects
        .filter(d => d.confirmedAt != null && d.introducedAt != null)
        .map(d => Math.max(0, d.confirmedAt - d.introducedAt) / unitScale)
    : [];
  const totalDetectionsCount = detectionSamples.length + (archived.detectionLatencyCount ?? 0);
  const detectionLatencyHours = truth
    ? (totalDetectionsCount > 0
        ? (sum(detectionSamples) + (archived.detectionLatencyHoursSum ?? 0)) / totalDetectionsCount
        : null)
    : null;
  const undiscoveredDefects = truth
    ? defects.filter(d => d.confirmedAt == null && d.status !== "retired").length +
      (archived.undiscoveredEscapedDefects ?? 0)
    : null;

  const checkById = new Map(checkHistory.filter(c => c.checkId).map(c => [c.checkId, c]));
  const conclusiveInvestigations = investigations.filter(inv => inv.cause && inv.cause !== "inconclusive");
  const diagnosisSamples = conclusiveInvestigations
    .filter(inv => inv.completedAt != null)
    .map(inv => {
      const checkAt = inv.checkAt ?? checkById.get(inv.checkId)?.at ?? inv.startedAt ?? inv.completedAt;
      return Math.max(0, inv.completedAt - checkAt) / unitScale;
    });
  const totalDiagnosesCount = diagnosisSamples.length + (archived.diagnosisLatencyCount ?? 0);
  const diagnosisLatencyHours = totalDiagnosesCount > 0
    ? (sum(diagnosisSamples) + (archived.diagnosisLatencyHoursSum ?? 0)) / totalDiagnosesCount
    : null;
  const conclusivelyInvestigatedChecks = new Set(conclusiveInvestigations.map(inv => inv.checkId).filter(Boolean));
  const pendingDiagnoses = checkHistory
    .filter(c => c.conclusion === "failure" && (!c.checkId || !conclusivelyInvestigatedChecks.has(c.checkId)))
    .length + (archived.pendingDiagnoses ?? 0);

  const resolvedRepairs = repairs.filter(r =>
    (r.outcome === "resolved" || r.outcome === "partial" || (r.resolvedDefectIds?.length ?? 0) > 0) &&
    (r.completedAt != null || r.at != null));
  const useRepairRecords = resolvedRepairs.length > 0 || (archived.repairLatencyCount ?? 0) > 0;
  const repairSamples = useRepairRecords
    ? resolvedRepairs.map(r => {
        const doneAt = r.completedAt ?? r.at;
        const startAt = r.startedAt ?? (r.effortSeconds != null ? doneAt - r.effortSeconds : doneAt);
        return Math.max(0, doneAt - startAt) / unitScale;
      })
    : confirmedList
        .filter(d => d.resolvedAt != null && d.confirmedAt != null)
        .map(d => Math.max(0, d.resolvedAt - d.confirmedAt) / unitScale);
  const totalRepairsCount = repairSamples.length + (useRepairRecords ? (archived.repairLatencyCount ?? 0) : 0);
  const repairLatencyHours = totalRepairsCount > 0
    ? (sum(repairSamples) + (useRepairRecords ? (archived.repairLatencyHoursSum ?? 0) : 0)) / totalRepairsCount
    : null;
  const pendingRepairs = visible.filter(d => d.status === "confirmed").length;

  const verifiedRepairs = repairs.filter(r =>
    r.verifiedAt != null &&
    (r.completedAt != null || r.at != null) &&
    (r.verificationStatus === "passed" || r.verificationStatus === "failed"));
  const useVerifiedRepairRecords = verifiedRepairs.length > 0 || (archived.verificationLatencyCount ?? 0) > 0;
  const verificationSamples = useVerifiedRepairRecords
    ? verifiedRepairs.map(r => Math.max(0, r.verifiedAt - (r.completedAt ?? r.at)) / unitScale)
    : confirmedList
        .filter(d => d.verifiedAt != null && d.resolvedAt != null)
        .map(d => Math.max(0, d.verifiedAt - d.resolvedAt) / unitScale);
  const totalVerificationsCount = verificationSamples.length +
    (useVerifiedRepairRecords ? (archived.verificationLatencyCount ?? 0) : 0);
  const verificationLatencyHours = totalVerificationsCount > 0
    ? (sum(verificationSamples) + (useVerifiedRepairRecords ? (archived.verificationLatencyHoursSum ?? 0) : 0)) /
      totalVerificationsCount
    : null;
  const pendingVerifications = repairs.length > 0 || archived.pendingVerifications
    ? (archived.pendingVerifications ?? 0) + repairs.filter(r =>
        (r.outcome === "resolved" || r.outcome === "partial" || (r.resolvedDefectIds?.length ?? 0) > 0) &&
        (r.verificationStatus === "pending" || r.verifiedAt == null)).length
    : confirmedList.filter(d => d.status === "fixed" && d.verifiedAt == null).length;

  const escapedDefects = truth
    ? (population ? population.escaped : defects.filter(d => d.status === "escaped").length)
    : visible.filter(d => d.status === "escaped" && Boolean(d.escapedObserved)).length +
      (archived.observableEscapedDefects ?? 0);
  const incidentCount = (Array.isArray(incidents) ? incidents.length : Number(incidents) || 0) +
    (archived.incidents ?? 0);
  const isRegression = d =>
    Boolean(d.discoverability?.regression ?? d.regression) || d.originatingRepairId != null;
  const regressions = (truth ? defects : visible).filter(isRegression).length +
    (truth ? (archived.regressions ?? 0) : (archived.observableRegressions ?? 0));
  const residualDefects = truth
    ? resolvedOpen.length + escapedDefects
    : visible.filter(d => d.status === "confirmed" || (d.status === "escaped" && Boolean(d.escapedObserved))).length +
      (archived.observableEscapedDefects ?? 0);
  const introducedDefects = truth
    ? (population ? population.introduced : defects.length)
    : null;
  const cleanResourceHours = Math.max(0, Number(resourceHours) || 0);
  const discoveryEfficiency = cleanResourceHours > 0
    ? firstDiscoveries / cleanResourceHours
    : null;

  return {
    measurementVersion,
    epistemicMode: truth ? "ground-truth" : "observable",
    horizonSeconds: Math.max(0, Number(now) || 0),
    introducedDefects,
    observations,
    confirmedDefects,
    firstDiscoveries,
    ...confirmations,
    duplicateDiscoveryEffortHours: Math.max(0, Number(duplicateDiscoveryEffortHours) || 0),
    falsePositives,
    confirmedFalseAlarms,
    detectionLatencyHours,
    diagnosisLatencyHours,
    repairLatencyHours,
    verificationLatencyHours,
    escapedDefects,
    incidents: incidentCount,
    regressions,
    residualDefects,
    discoveryEfficiency,
    denominators: {
      resourceHours: cleanResourceHours,
      uncensoredDetections: truth ? totalDetectionsCount : null,
      uncensoredDiagnoses: totalDiagnosesCount,
      uncensoredRepairs: totalRepairsCount,
      uncensoredVerifications: totalVerificationsCount,
    },
    censoring: {
      undiscoveredDefects,
      pendingDiagnoses,
      pendingRepairs,
      pendingVerifications,
    },
  };
}
