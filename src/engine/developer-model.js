import { clamp, fail, isObject } from "./util.js";
import { draw } from "./playbooks/manifest.js";
import { createAgentTestingBom, createLatentDefect, evaluateConditionalDetection } from "./testing-model.js";

export const DEVELOPER_CAPABILITIES = Object.freeze([
  "implementation",
  "comprehension",
  "debugging",
  "architecture",
  "specification",
  "decomposition",
  "verification",
  "agentOperation",
  "coordination",
  "metacognition",
]);

export const DEVELOPMENT_ACTIVITIES = Object.freeze({
  "problem-comprehension": { capabilities: { comprehension: 1, architecture: 0.2 } },
  "requirements-clarification": { capabilities: { specification: 1, comprehension: 0.2 } },
  "architecture-and-design": { capabilities: { architecture: 1, decomposition: 0.2 } },
  decomposition: { capabilities: { decomposition: 1, specification: 0.2 } },
  "context-preparation": { capabilities: { agentOperation: 0.2, comprehension: 0.4 } },
  implementation: { capabilities: { implementation: 1, debugging: 0.15 } },
  explanation: { capabilities: { comprehension: 0.5, metacognition: 0.5 } },
  inspection: { capabilities: { comprehension: 0.25, verification: 0.75 } },
  verification: { capabilities: { verification: 1, metacognition: 0.15 } },
  diagnosis: { capabilities: { debugging: 0.75, architecture: 0.25 } },
  correction: { capabilities: { implementation: 0.7, debugging: 0.3 } },
  "knowledge-consolidation": { capabilities: { comprehension: 0.3, metacognition: 0.3 } },
});

const HUMAN = ["human", 1, 1];
const SHARED = ["shared", 0.6, 0.65];
const AGENT = ["agent", 0, 0];

const strategyAssignments = {
  manual: {
    "problem-comprehension": HUMAN, "requirements-clarification": HUMAN, "architecture-and-design": HUMAN,
    decomposition: HUMAN, "context-preparation": HUMAN, implementation: HUMAN, explanation: HUMAN,
    inspection: HUMAN, verification: HUMAN, diagnosis: HUMAN, correction: HUMAN, "knowledge-consolidation": HUMAN,
  },
  autocomplete: {
    "problem-comprehension": HUMAN, "requirements-clarification": HUMAN, "architecture-and-design": HUMAN,
    decomposition: HUMAN, "context-preparation": SHARED, implementation: SHARED, explanation: HUMAN,
    inspection: HUMAN, verification: HUMAN, diagnosis: HUMAN, correction: SHARED, "knowledge-consolidation": HUMAN,
  },
  interactive: Object.fromEntries(Object.keys(DEVELOPMENT_ACTIVITIES).map(id => [id, SHARED])),
  tutor: {
    "problem-comprehension": HUMAN, "requirements-clarification": HUMAN, "architecture-and-design": SHARED,
    decomposition: HUMAN, "context-preparation": SHARED, implementation: SHARED, explanation: AGENT,
    inspection: HUMAN, verification: HUMAN, diagnosis: SHARED, correction: SHARED, "knowledge-consolidation": HUMAN,
  },
  supervisor: {
    "problem-comprehension": HUMAN, "requirements-clarification": HUMAN, "architecture-and-design": HUMAN,
    decomposition: HUMAN, "context-preparation": HUMAN, implementation: AGENT, explanation: AGENT,
    inspection: HUMAN, verification: HUMAN, diagnosis: HUMAN, correction: AGENT, "knowledge-consolidation": HUMAN,
  },
  delegator: {
    "problem-comprehension": HUMAN, "requirements-clarification": HUMAN, "architecture-and-design": HUMAN,
    decomposition: HUMAN, "context-preparation": HUMAN, implementation: AGENT, explanation: AGENT,
    inspection: SHARED, verification: SHARED, diagnosis: SHARED, correction: AGENT, "knowledge-consolidation": SHARED,
  },
  "parallel-delegation": {
    "problem-comprehension": HUMAN, "requirements-clarification": HUMAN, "architecture-and-design": HUMAN,
    decomposition: HUMAN, "context-preparation": HUMAN, implementation: AGENT, explanation: AGENT,
    inspection: SHARED, verification: SHARED, diagnosis: SHARED, correction: AGENT, "knowledge-consolidation": SHARED,
  },
  hybrid: Object.fromEntries(Object.keys(DEVELOPMENT_ACTIVITIES).map(id => [id, SHARED])),
};

export const DEVELOPER_INTERACTION_STRATEGIES = Object.freeze(Object.keys(strategyAssignments));
export const DEVELOPER_LEARNING_ALTERNATIVES = Object.freeze(["engagement", "neutral", "offloading"]);

export const DEVELOPER_ROLES = Object.freeze([
  "author",
  "sponsor",
  "implementer",
  "reviewer",
  "investigator",
  "fixer",
  "verifier",
]);

export const DEVELOPER_BELIEF_EVIDENCE_TYPES = Object.freeze([
  "confirmed-agent-defect",
  "confirmed-flaky-test",
  "incorrect-personal-diagnosis",
  "independent-discovery",
  "successful-repair",
  "failed-repair",
  "policy-rejection",
  "policy-acceptance",
  "unexplained-failure",
  "explained-failure",
]);

export const INDEPENDENT_ASSESSMENTS = Object.freeze([
  "independent-implementation",
  "change-explanation",
  "regression-diagnosis",
  "incorrect-patch-review",
  "unfamiliar-code-modification",
  "agent-outage",
  "degraded-agent",
  "stronger-model-adoption",
  "generated-code-incident-recovery",
  "delayed-retention",
]);

const taskActivities = {
  implementation: [
    "problem-comprehension", "requirements-clarification", "architecture-and-design", "decomposition",
    "context-preparation", "implementation", "inspection", "verification", "knowledge-consolidation",
  ],
  review: ["problem-comprehension", "inspection", "verification", "diagnosis", "explanation", "knowledge-consolidation"],
  recognition: ["problem-comprehension", "inspection", "verification", "diagnosis", "knowledge-consolidation"],
  investigation: ["problem-comprehension", "inspection", "diagnosis", "explanation", "knowledge-consolidation"],
  correction: ["problem-comprehension", "diagnosis", "correction", "verification", "knowledge-consolidation"],
  "test-design": [
    "problem-comprehension", "requirements-clarification", "implementation", "verification", "knowledge-consolidation",
  ],
  "incident-recovery": [
    "problem-comprehension", "diagnosis", "correction", "explanation", "knowledge-consolidation",
  ],
  explanation: ["problem-comprehension", "explanation", "knowledge-consolidation"],
  specification: ["problem-comprehension", "requirements-clarification", "decomposition", "explanation", "knowledge-consolidation"],
};

const activityEvidence = {
  "problem-comprehension": "problem-model",
  "requirements-clarification": "acceptance-criteria",
  "architecture-and-design": "design-decision",
  decomposition: "task-breakdown",
  "context-preparation": "agent-context",
  implementation: "patch",
  explanation: "change-explanation",
  inspection: "review-observation",
  verification: "verification-result",
  diagnosis: "cause-hypothesis",
  correction: "revised-patch",
  "knowledge-consolidation": "retained-lesson",
};

const unit = value => clamp(value, 0, 1);
const activityKey = id => Object.hasOwn(DEVELOPMENT_ACTIVITIES, id);
const actors = ["human", "agent", "shared"];

function validContext(context) {
  return isObject(context) && typeof context.target === "string" && typeof context.domain === "string" &&
    Array.isArray(context.components) && context.components.every(component => typeof component === "string") &&
    Number.isSafeInteger(context.revision) && context.revision >= 0;
}

function validEvidence(evidence) {
  return isObject(evidence) && typeof evidence.action === "string" &&
    typeof evidence.outcome === "string" && Number.isSafeInteger(evidence.revision) && evidence.revision >= 0;
}

export function createDeveloperProfile(seed, id, now = 0, learningAlternative = "engagement", rates = {}) {
  if (!DEVELOPER_LEARNING_ALTERNATIVES.includes(learningAlternative))
    fail(`Unknown developer learning alternative: ${learningAlternative}`);
  const rate = (value, fallback, name, maximum = 1) => {
    if (value !== undefined && (!Number.isFinite(value) || value < 0 || value > maximum))
      fail(`Invalid developer ${name}`);
    return value ?? fallback;
  };
  const shared = draw(10001, seed, "developer-capability-prior", id, "shared") / 10000;
  const capabilities = Object.fromEntries(DEVELOPER_CAPABILITIES.map(key => {
    const noise = draw(10001, seed, "developer-capability-prior", id, key) / 10000;
    return [key, unit(0.12 + 0.68 * shared + 0.2 * noise)];
  }));
  return {
    id,
    capabilities,
    baseline: { ...capabilities },
    learningRate: rate(rates.learningRate, 0.06 + 0.08 * draw(10001, seed, "developer-learning-rate", id) / 10000, "learning rate"),
    forgettingRateDaily: rate(rates.forgettingRateDaily,
      0.00005 + 0.00025 * draw(10001, seed, "developer-forgetting-rate", id) / 10000, "forgetting rate", 0.1),
    learningAlternative,
    beliefs: {
      personalConfidence: 0.35 + 0.3 * draw(10001, seed, "developer-confidence-prior", id) / 10000,
      agentReliability: 0.5 + 0.2 * draw(10001, seed, "developer-belief-prior", id, "agentReliability") / 10000,
      signalTrust: 0.65 + 0.2 * draw(10001, seed, "developer-belief-prior", id, "signalTrust") / 10000,
      verificationConfidence: 0.4 + 0.25 * draw(10001, seed, "developer-belief-prior", id, "verification") / 10000,
      debuggingConfidence: 0.4 + 0.25 * draw(10001, seed, "developer-belief-prior", id, "debugging") / 10000,
      workflowExpectations: 0.5 + 0.25 * draw(10001, seed, "developer-belief-prior", id, "workflow") / 10000,
      unresolvedUncertainty: 0.15 + 0.15 * draw(10001, seed, "developer-belief-prior", id, "uncertainty") / 10000,
      confidenceEvidence: [],
      beliefEvidence: [],
    },
    lastUpdated: now,
    activityHours: {},
    activityCounts: {},
    roleActivityHours: {},
    roleActivityCounts: {},
    completedWorkKeys: [],
    humanActivityHours: 0,
    cognitiveHours: 0,
    supervision: {
      since: now, loadSeconds: 0, peakLoad: 0, overloadSeconds: 0, unattendedSeconds: 0,
      steeringSeconds: 0, reconstructionSeconds: 0, agentSeconds: 0, humanSeconds: 0, reworkSeconds: 0,
      completed: 0, abandoned: 0, steeringDelays: [],
    },
    history: [],
    assessments: [],
  };
}

export function normalizeDeveloperBeliefs(profile, seed = 1, id = profile?.id ?? "dev") {
  if (!isObject(profile?.beliefs)) return profile;
  const b = profile.beliefs;
  b.agentReliability ??= 0.5 + 0.2 * draw(10001, seed, "developer-belief-prior", id, "agentReliability") / 10000;
  b.signalTrust ??= 0.65 + 0.2 * draw(10001, seed, "developer-belief-prior", id, "signalTrust") / 10000;
  b.verificationConfidence ??= 0.4 + 0.25 * draw(10001, seed, "developer-belief-prior", id, "verification") / 10000;
  b.debuggingConfidence ??= 0.4 + 0.25 * draw(10001, seed, "developer-belief-prior", id, "debugging") / 10000;
  b.workflowExpectations ??= 0.5 + 0.25 * draw(10001, seed, "developer-belief-prior", id, "workflow") / 10000;
  b.unresolvedUncertainty ??= 0.15 + 0.15 * draw(10001, seed, "developer-belief-prior", id, "uncertainty") / 10000;
  b.beliefEvidence ??= [];
  profile.roleActivityHours ??= {};
  profile.roleActivityCounts ??= {};
  profile.completedWorkKeys ??= [];
  return profile;
}

export function validateDeveloperProfile(profile, now = Number.MAX_SAFE_INTEGER) {
  const bounded = value => Number.isFinite(value) && value >= 0 && value <= 1;
  const nonnegative = value => Number.isFinite(value) && value >= 0;
  const optionalBounded = value => value === undefined || bounded(value);
  if (!isObject(profile) || typeof profile.id !== "string" || !profile.id ||
      !isObject(profile.capabilities) || !isObject(profile.baseline) ||
      !DEVELOPER_LEARNING_ALTERNATIVES.includes(profile.learningAlternative) ||
      DEVELOPER_CAPABILITIES.some(key => !bounded(profile.capabilities[key]) || !bounded(profile.baseline[key])) ||
      !bounded(profile.learningRate) || !bounded(profile.forgettingRateDaily) || profile.forgettingRateDaily > 0.1 ||
      !isObject(profile.beliefs) || !bounded(profile.beliefs.personalConfidence) ||
      !optionalBounded(profile.beliefs.agentReliability) ||
      !optionalBounded(profile.beliefs.signalTrust) ||
      !optionalBounded(profile.beliefs.verificationConfidence) ||
      !optionalBounded(profile.beliefs.debuggingConfidence) ||
      !optionalBounded(profile.beliefs.workflowExpectations) ||
      !optionalBounded(profile.beliefs.unresolvedUncertainty) ||
      !Array.isArray(profile.beliefs.confidenceEvidence) || profile.beliefs.confidenceEvidence.length > 32 ||
      profile.beliefs.confidenceEvidence.some(row =>
        typeof row.id !== "string" || !row.id || !Number.isSafeInteger(row.at) || row.at < 0 || row.at > now ||
        !["verified-independent-delivery", "review-rejection", "incorrect-diagnosis"].includes(row.outcome) ||
        !bounded(row.strength) || !bounded(row.before) || !bounded(row.after)) ||
      (profile.beliefs.beliefEvidence !== undefined && (
        !Array.isArray(profile.beliefs.beliefEvidence) || profile.beliefs.beliefEvidence.length > 32 ||
        profile.beliefs.beliefEvidence.some(row =>
          typeof row.id !== "string" || !row.id || !Number.isSafeInteger(row.at) || row.at < 0 || row.at > now ||
          !DEVELOPER_BELIEF_EVIDENCE_TYPES.includes(row.evidenceType) ||
          typeof row.dimension !== "string" || !row.dimension ||
          !bounded(row.strength) || !bounded(row.before) || !bounded(row.after)))) ||
      !Number.isSafeInteger(profile.lastUpdated) || profile.lastUpdated < 0 || profile.lastUpdated > now ||
      !isObject(profile.activityHours) || !isObject(profile.activityCounts) ||
      !nonnegative(profile.humanActivityHours) || !nonnegative(profile.cognitiveHours) ||
      !isObject(profile.supervision) || profile.supervision.since > now ||
      !["since", "loadSeconds", "peakLoad", "overloadSeconds", "unattendedSeconds", "steeringSeconds",
        "reconstructionSeconds", "agentSeconds", "humanSeconds", "reworkSeconds", "completed", "abandoned"]
        .every(k => nonnegative(profile.supervision[k])) ||
      !Array.isArray(profile.supervision.steeringDelays) || profile.supervision.steeringDelays.length > 256 ||
      !profile.supervision.steeringDelays.every(nonnegative) ||
      Object.entries(profile.activityHours).some(([key, value]) => !activityKey(key) || !Number.isFinite(value) || value < 0) ||
      Object.entries(profile.activityCounts).some(([key, value]) => !activityKey(key) || !Number.isSafeInteger(value) || value < 0) ||
      (profile.roleActivityHours !== undefined && (
        !isObject(profile.roleActivityHours) ||
        Object.entries(profile.roleActivityHours).some(([key, value]) => !DEVELOPER_ROLES.includes(key) || !Number.isFinite(value) || value < 0))) ||
      (profile.roleActivityCounts !== undefined && (
        !isObject(profile.roleActivityCounts) ||
        Object.entries(profile.roleActivityCounts).some(([key, value]) => !DEVELOPER_ROLES.includes(key) || !Number.isSafeInteger(value) || value < 0))) ||
      (profile.completedWorkKeys !== undefined && (
        !Array.isArray(profile.completedWorkKeys) || profile.completedWorkKeys.length > 512 ||
        profile.completedWorkKeys.some(key => typeof key !== "string" || !key))) ||
      !Array.isArray(profile.history) || profile.history.length > 64 ||
      profile.history.some(row => !Number.isSafeInteger(row.at) || row.at < 0 || row.at > now ||
        !activityKey(row.activity) || !Number.isFinite(row.effortHours) || row.effortHours < 0 ||
        !bounded(row.engagement) || !bounded(row.feedback) || !bounded(row.challenge) ||
        !actors.includes(row.actor) || !bounded(row.humanParticipation) || !bounded(row.cognitiveEngagement) ||
        (row.role !== undefined && !DEVELOPER_ROLES.includes(row.role)) ||
        (row.workKey !== undefined && (typeof row.workKey !== "string" || !row.workKey)) ||
        !Array.isArray(row.requiredCapabilities) ||
        row.requiredCapabilities.some(key => !DEVELOPER_CAPABILITIES.includes(key)) ||
        !Array.isArray(row.contextAvailability) || row.contextAvailability.some(key => typeof key !== "string") ||
        !Array.isArray(row.dependsOn) || row.dependsOn.some(key => !activityKey(key)) ||
        !isObject(row.learningOpportunities) ||
        Object.entries(row.learningOpportunities).some(([key, value]) =>
          !DEVELOPER_CAPABILITIES.includes(key) || !Number.isFinite(value) || value < 0 || value > 1) ||
        typeof row.evidenceType !== "string" || row.costTreatment !== "existing-job-accounting" ||
        row.context !== undefined && !validContext(row.context) ||
        row.evidence !== undefined && !validEvidence(row.evidence) ||
        !isObject(row.capabilities) || DEVELOPER_CAPABILITIES.some(key => !bounded(row.capabilities[key]))) ||
      !Array.isArray(profile.assessments) || profile.assessments.length > 32 ||
      profile.assessments.some(row => typeof row.id !== "string" || !row.id ||
        !Number.isSafeInteger(row.at) || row.at < 0 || row.at > now ||
        !INDEPENDENT_ASSESSMENTS.includes(row.task) ||
        !bounded(row.score) ||
        typeof row.assistance !== "boolean" ||
        !isObject(row.controls) || typeof row.controls.repeatedTesting !== "boolean" ||
        typeof row.controls.practiceEffect !== "boolean"))
    fail("Invalid developer capability profile");
  return profile;
}

export function effectiveSupervisionCapacity(activeAgentSessions, supervisionCapacity = 1, coordinationTooling = 0) {
  if (!Number.isSafeInteger(activeAgentSessions) || activeAgentSessions < 0 ||
      !Number.isFinite(supervisionCapacity) || supervisionCapacity <= 0 ||
      !Number.isFinite(coordinationTooling) || coordinationTooling < 0 || coordinationTooling > 1)
    fail("Invalid developer supervision inputs");
  const effectiveCapacity = supervisionCapacity * (1 + coordinationTooling);
  return {
    effectiveCapacity,
    supervisionLoad: activeAgentSessions / effectiveCapacity,
    saturated: activeAgentSessions > effectiveCapacity,
  };
}

export function recordIndependentAssessment(profile, {
  id,
  at,
  task,
  assistance,
  score,
  controls = { repeatedTesting: false, practiceEffect: false },
}) {
  validateDeveloperProfile(profile, at);
  if (typeof id !== "string" || !id ||
      !Number.isSafeInteger(at) || at < 0 || !INDEPENDENT_ASSESSMENTS.includes(task) ||
      typeof assistance !== "boolean" || !Number.isFinite(score) || score < 0 || score > 1 ||
      !isObject(controls) || typeof controls.repeatedTesting !== "boolean" ||
      typeof controls.practiceEffect !== "boolean")
    fail("Invalid independent developer assessment");
  if (profile.assessments.some(row => row.id === id)) return false;
  profile.assessments.push({
    id,
    at,
    task,
    assistance,
    score,
    controls: { repeatedTesting: controls.repeatedTesting, practiceEffect: controls.practiceEffect },
  });
  if (profile.assessments.length > 32) profile.assessments.shift();
  return true;
}

// A disposable attempt uses the normal human detection stages. Return only
// the submitted observation; the independent answer key lives in the study.
export function attemptDeveloperProbe(profile, { task, component, seed, at }) {
  const activity = {
    "incorrect-patch-review": "verification",
    "change-explanation": "explanation",
    "regression-diagnosis": "diagnosis",
  }[task];
  if (!activity) fail("Unknown developer probe");
  const copy = structuredClone(profile);
  retainDeveloperPractice(copy, at);
  const defect = createLatentDefect({ seed, id: `${task}:${component}`,
    category: task === "regression-diagnosis" ? "regression" : "functional-logic",
    authorBom: task === "regression-diagnosis" ? undefined : createAgentTestingBom("assessment"),
    discoverability: { affectedComponents: [component], reproducibility: 1 } });
  const hours = 0.5;
  const result = evaluateConditionalDetection(defect, {
    seed, strategy: "exploratory", componentIds: [component], componentFamiliarity: 0,
    npcExpertise: copy.capabilities.comprehension, effectiveReviewHours: hours, availableTimeHours: hours,
    npcVerification: activity === "diagnosis" ? copy.capabilities.debugging :
      activity === "explanation" ? copy.capabilities.comprehension : copy.capabilities.verification,
  });
  const response = result.recognized ? { component, finding: defect.discoverability.category } : null;
  recordDeveloperActivity(copy, { activity, at: at + hours * 3600, effortHours: hours,
    engagement: 1, feedback: 0, challenge: 1, strategy: "manual" });
  return { task, response, hours };
}

export function developerMeasurements(profile, observations = {}) {
  validateDeveloperProfile(profile);
  const activityHours = Object.values(profile.activityHours).reduce((sum, value) => sum + value, 0);
  const cognitiveParticipation = activityHours ? unit(profile.cognitiveHours / activityHours) : 0;
  const { verifiedObjectives, humanLaborHours = profile.humanActivityHours,
    supervisionHours = profile.supervision.steeringSeconds / 3600, reworkHours,
    delegatedTasks = profile.supervision.completed } = observations;
  const assistedOutcome = Number.isFinite(observations.assistedOutcome) ? clamp(observations.assistedOutcome, 0, 1) : null;
  const independentOutcome = Number.isFinite(observations.independentOutcome)
    ? clamp(observations.independentOutcome, 0, 1) : null;
  const predictedConfidence = Number.isFinite(observations.predictedConfidence)
    ? clamp(observations.predictedConfidence, 0, 1) : null;
  const observedPerformance = Number.isFinite(observations.observedPerformance)
    ? clamp(observations.observedPerformance, 0, 1) : null;
  return {
    humanLeverage: humanLaborHours > 0 && verifiedObjectives != null ? verifiedObjectives / humanLaborHours : null,
    supervisionBurden: delegatedTasks > 0 ? supervisionHours / delegatedTasks : null,
    cognitiveParticipation,
    reworkAmplification: verifiedObjectives > 0 && reworkHours != null ? reworkHours / verifiedObjectives : null,
    assistanceBenefit: assistedOutcome !== null && independentOutcome !== null
      ? assistedOutcome - independentOutcome : null,
    agentDependency: assistedOutcome > 0 && independentOutcome !== null ? 1 - independentOutcome / assistedOutcome : null,
    confidenceCalibration: predictedConfidence !== null && observedPerformance !== null
      ? predictedConfidence - observedPerformance : null,
  };
}

export function developerLayers(profile, {
  componentFamiliarity = [],
  institutionalMemory = [],
  operationalTelemetry = {},
  assessments = profile?.assessments ?? [],
} = {}) {
  validateDeveloperProfile(profile);
  normalizeDeveloperBeliefs(profile);
  const roleHours = Object.fromEntries(DEVELOPER_ROLES.map(role => [role, profile.roleActivityHours?.[role] ?? 0]));
  const roleCounts = Object.fromEntries(DEVELOPER_ROLES.map(role => [role, profile.roleActivityCounts?.[role] ?? 0]));
  return {
    latentCapabilities: { ...profile.capabilities },
    componentFamiliarity: structuredClone(componentFamiliarity),
    beliefs: {
      personalConfidence: profile.beliefs.personalConfidence,
      agentReliability: profile.beliefs.agentReliability,
      signalTrust: profile.beliefs.signalTrust,
      verificationConfidence: profile.beliefs.verificationConfidence,
      debuggingConfidence: profile.beliefs.debuggingConfidence,
      workflowExpectations: profile.beliefs.workflowExpectations,
      unresolvedUncertainty: profile.beliefs.unresolvedUncertainty,
      confidenceEvidence: structuredClone(profile.beliefs.confidenceEvidence),
      beliefEvidence: structuredClone(profile.beliefs.beliefEvidence),
    },
    institutionalMemory: structuredClone(institutionalMemory),
    operationalTelemetry: {
      ...structuredClone(operationalTelemetry),
      roleParticipation: {
        hours: roleHours,
        counts: roleCounts,
      },
      independentAssessments: structuredClone(assessments),
    },
  };
}

export function recordDeveloperConfidenceEvidence(profile, { id, at, outcome, strength = 1 }) {
  validateDeveloperProfile(profile, at);
  if (typeof id !== "string" || !id || !Number.isSafeInteger(at) || at < 0 ||
      !["verified-independent-delivery", "review-rejection", "incorrect-diagnosis"].includes(outcome) ||
      !Number.isFinite(strength) || strength <= 0 || strength > 1)
    fail("Invalid developer confidence evidence");
  if (profile.beliefs.confidenceEvidence.some(row => row.id === id)) return false;
  const before = profile.beliefs.personalConfidence;
  const target = outcome === "verified-independent-delivery" ? 1 : 0;
  const after = unit(before + 0.12 * strength * (target - before));
  profile.beliefs.personalConfidence = after;
  profile.beliefs.confidenceEvidence.push({ id, at, outcome, strength, before, after });
  if (profile.beliefs.confidenceEvidence.length > 32) profile.beliefs.confidenceEvidence.shift();
  return true;
}

const BELIEF_EVIDENCE_TARGETS = {
  "confirmed-agent-defect": ["agentReliability", 0, 0.12],
  "confirmed-flaky-test": ["signalTrust", 0, 0.10],
  "independent-discovery": ["verificationConfidence", 1, 0.12],
  "successful-repair": ["debuggingConfidence", 1, 0.12],
  "failed-repair": ["debuggingConfidence", 0, 0.12],
  "policy-rejection": ["workflowExpectations", 0, 0.12],
  "policy-acceptance": ["workflowExpectations", 1, 0.08],
  "unexplained-failure": ["unresolvedUncertainty", 1, 0.14],
  "explained-failure": ["unresolvedUncertainty", 0, 0.10],
};

export function recordDeveloperBeliefEvidence(profile, { id, at, evidenceType, strength = 1 }) {
  validateDeveloperProfile(profile, at);
  if (typeof id !== "string" || !id || !Number.isSafeInteger(at) || at < 0 ||
      !DEVELOPER_BELIEF_EVIDENCE_TYPES.includes(evidenceType) ||
      !Number.isFinite(strength) || strength <= 0 || strength > 1)
    fail("Invalid developer belief evidence");
  normalizeDeveloperBeliefs(profile);
  if (evidenceType === "incorrect-personal-diagnosis") {
    const before = profile.beliefs.personalConfidence;
    const applied = recordDeveloperConfidenceEvidence(profile, {
      id,
      at,
      outcome: "incorrect-diagnosis",
      strength,
    });
    if (!applied) return false;
    profile.beliefs.beliefEvidence.push({
      id,
      at,
      evidenceType,
      dimension: "personalConfidence",
      strength,
      before,
      after: profile.beliefs.personalConfidence,
    });
    if (profile.beliefs.beliefEvidence.length > 32) profile.beliefs.beliefEvidence.shift();
    return true;
  }
  if (profile.beliefs.beliefEvidence.some(row => row.id === id)) return false;
  const [dimension, target, rate] = BELIEF_EVIDENCE_TARGETS[evidenceType];
  const before = profile.beliefs[dimension];
  const after = unit(before + rate * strength * (target - before));
  profile.beliefs[dimension] = after;
  profile.beliefs.beliefEvidence.push({
    id,
    at,
    evidenceType,
    dimension,
    strength,
    before,
    after,
  });
  if (profile.beliefs.beliefEvidence.length > 32) profile.beliefs.beliefEvidence.shift();
  return true;
}

export function interactionActivities(strategy, task) {
  const assignments = strategyAssignments[strategy];
  const activities = taskActivities[task];
  if (!assignments) fail(`Unknown developer interaction strategy: ${strategy}`);
  if (!activities) fail(`Unknown developer task: ${task}`);
  return activities.map((id, index) => {
    const [actor, humanParticipation, cognitiveEngagement] = assignments[id];
    const capabilities = DEVELOPMENT_ACTIVITIES[id].capabilities;
    return {
      id,
      actor,
      humanParticipation,
      cognitiveEngagement,
      requiredCapabilities: Object.keys(capabilities),
      contextAvailability: ["task", "domain", "components", "revision"],
      dependsOn: index ? [activities[index - 1]] : [],
      evidenceType: activityEvidence[id],
      learningOpportunities: { ...capabilities },
      costTreatment: "existing-job-accounting",
    };
  });
}

export function developerProductivityMultiplier(profile, strategy, task) {
  validateDeveloperProfile(profile);
  if (task !== "implementation" && task !== "correction")
    fail(`Unknown human development task for productivity: ${task}`);
  const activity = interactionActivities(strategy, task).find(row =>
    row.id === (task === "implementation" ? "implementation" : "correction"));
  const participation = activity?.humanParticipation ?? 0;
  return 1 + 0.30 * participation * (profile.capabilities.implementation - 0.5);
}

export function retainDeveloperPractice(profile, now) {
  if (now < profile.lastUpdated) fail("Developer evidence cannot move backwards in time");
  const days = (now - profile.lastUpdated) / 86400;
  if (days) {
    const retained = (1 - profile.forgettingRateDaily) ** days;
    for (const key of DEVELOPER_CAPABILITIES) {
      profile.capabilities[key] = unit(profile.baseline[key] +
        (profile.capabilities[key] - profile.baseline[key]) * retained);
    }
    profile.lastUpdated = now;
  }
}

export function recordDeveloperActivity(profile, event) {
  validateDeveloperProfile(profile);
  if (!activityKey(event.activity) || !Number.isSafeInteger(event.at) || event.at < profile.lastUpdated ||
      !Number.isFinite(event.effortHours) || event.effortHours < 0 ||
      ![event.engagement, event.feedback, event.challenge].every(Number.isFinite) ||
      ![event.engagement, event.feedback, event.challenge].every(value => value >= 0 && value <= 1) ||
      (event.role !== undefined && !DEVELOPER_ROLES.includes(event.role)) ||
      (event.workKey !== undefined && (typeof event.workKey !== "string" || !event.workKey)))
    fail("Invalid developer activity evidence");
  if (event.workKey && profile.history.some(row => row.workKey === event.workKey && row.activity === event.activity))
    return profile;

  retainDeveloperPractice(profile, event.at);
  const participation = unit(event.humanParticipation ?? event.engagement);
  const actor = event.actor ?? (participation === 0 ? "agent" : participation === 1 ? "human" : "shared");
  const cognitiveEngagement = unit(event.cognitiveEngagement ?? event.engagement);
  const engagement = unit(event.engagement) * participation;
  const feedback = unit(event.feedback);
  const challenge = unit(event.challenge);
  const activityCapabilities = DEVELOPMENT_ACTIVITIES[event.activity].capabilities;
  const requiredCapabilities = Object.keys(activityCapabilities);
  if (!actors.includes(actor) || event.context !== undefined && !validContext(event.context) ||
      event.evidence !== undefined && !validEvidence(event.evidence))
    fail("Invalid developer activity evidence");
  const hours = event.effortHours;
  const practice = Math.min(8, hours);
  const dose = practice / (practice + 1);
  for (const [capability, transfer] of Object.entries(activityCapabilities)) {
    const current = profile.capabilities[capability];
    const growth = profile.learningAlternative === "neutral" ? 0 : profile.learningRate * dose * engagement * feedback *
      (0.25 + 0.75 * challenge) * transfer * (1 - current);
    const offloading = profile.learningAlternative === "offloading"
      ? profile.learningRate * 0.25 * dose * (1 - participation) * Math.max(0, current - profile.baseline[capability])
      : 0;
    profile.capabilities[capability] = unit(current + growth - offloading);
  }
  profile.activityHours[event.activity] = (profile.activityHours[event.activity] ?? 0) + hours;
  profile.humanActivityHours += hours * participation;
  profile.cognitiveHours += hours * participation * cognitiveEngagement;
  profile.activityCounts[event.activity] = (profile.activityCounts[event.activity] ?? 0) + 1;
  if (event.role !== undefined) {
    profile.roleActivityHours ??= {};
    profile.roleActivityCounts ??= {};
    profile.roleActivityHours[event.role] = (profile.roleActivityHours[event.role] ?? 0) + hours;
    profile.roleActivityCounts[event.role] = (profile.roleActivityCounts[event.role] ?? 0) + 1;
  }
  profile.history.push({
    at: event.at,
    activity: event.activity,
    actor,
    ...(event.role !== undefined && { role: event.role }),
    ...(event.workKey !== undefined && { workKey: event.workKey }),
    humanParticipation: participation,
    cognitiveEngagement,
    effortHours: hours,
    engagement,
    feedback,
    challenge,
    requiredCapabilities,
    contextAvailability: [...(event.contextAvailability ?? [])],
    dependsOn: [...(event.dependsOn ?? [])],
    learningOpportunities: { ...(event.learningOpportunities ?? activityCapabilities) },
    evidenceType: activityEvidence[event.activity],
    costTreatment: "existing-job-accounting",
    ...(event.context && { context: { ...event.context, components: [...event.context.components] } }),
    ...(event.evidence && { evidence: { ...event.evidence } }),
    strategy: event.strategy,
    capabilities: { ...profile.capabilities },
  });
  if (profile.history.length > 64) profile.history.shift();
  return profile;
}

export function recordCompletedDeveloperTask(profile, {
  task,
  strategy,
  effortSeconds,
  steering = undefined,
  feedback = 0.5,
  challenge = 0.5,
  at,
  context = undefined,
  evidence = undefined,
  role = undefined,
  workKey = undefined,
}) {
  if (role !== undefined && !DEVELOPER_ROLES.includes(role))
    fail(`Unknown developer role: ${role}`);
  if (workKey !== undefined && (typeof workKey !== "string" || !workKey))
    fail("Invalid developer work key");
  if (workKey) {
    const completedKeys = (profile.completedWorkKeys ??= []);
    if (completedKeys.includes(workKey) || profile.history.some(row => row.workKey === workKey))
      return null;
    completedKeys.push(workKey);
    if (completedKeys.length > 512) completedKeys.shift();
  }
  const activities = interactionActivities(strategy, task);
  // The scheduler, not a strategy label, determines whose clock advanced.
  if (steering) {
    const phases = [
      ["context-preparation", steering.brief],
      ["requirements-clarification", steering.ask],
      [task === "correction" ? "correction" : "implementation", effortSeconds],
      ...(strategy === "tutor" ? [["explanation", steering.verify / 2]] : []),
      ["verification", steering.verify / (strategy === "tutor" ? 2 : 1)],
    ];
    for (const [activity, seconds] of phases) {
      if (!seconds) continue;
      const machine = activity === "implementation" || activity === "correction";
      const engagement = machine ? 0 : strategyAssignments[strategy][activity][2];
      recordDeveloperActivity(profile, {
        activity, at, strategy, effortHours: seconds / 3600, actor: machine ? "agent" : "human",
        humanParticipation: machine ? 0 : 1, engagement, cognitiveEngagement: engagement,
        feedback, challenge, context, evidence, contextAvailability: activities[0].contextAvailability,
        role, workKey,
      });
    }
    return profile;
  }
  const hours = Math.max(0, effortSeconds) / 3600 / activities.length;
  for (const activity of activities) {
    recordDeveloperActivity(profile, {
      activity: activity.id,
      at,
      effortHours: hours,
      humanParticipation: activity.humanParticipation,
      engagement: activity.cognitiveEngagement,
      actor: activity.actor,
      cognitiveEngagement: activity.cognitiveEngagement,
      contextAvailability: activity.contextAvailability,
      dependsOn: activity.dependsOn,
      learningOpportunities: activity.learningOpportunities,
      feedback,
      challenge,
      context,
      evidence,
      strategy,
      role,
      workKey,
    });
  }
  return profile;
}
