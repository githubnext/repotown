import assert from "node:assert/strict";
import test from "node:test";

import {
  DEVELOPER_CAPABILITIES,
  DEVELOPMENT_ACTIVITIES,
  DEVELOPER_INTERACTION_STRATEGIES,
  DEVELOPER_LEARNING_ALTERNATIVES,
  INDEPENDENT_ASSESSMENTS,
  createDeveloperProfile,
  developerMeasurements,
  developerProductivityMultiplier,
  effectiveSupervisionCapacity,
  interactionActivities,
  recordIndependentAssessment,
  recordDeveloperConfidenceEvidence,
  recordCompletedDeveloperTask,
  recordDeveloperActivity,
  validateDeveloperProfile,
} from "../src/engine/developer-model.js";
import town from "../public/engine/modules/index.js";
import { advanceTrust, aiTrustTown, trustObservation } from "../public/cracktro/studies/ai-trust-town.js";
import { assessmentTown, developerTrial, scoreAssessment } from "../public/cracktro/studies/developer-town.js";
import { developerSimulator } from "../public/cracktro/studies/developer-schema.js";
import studyH from "../spec/empirical/verification-paradox-study-h.json" with { type: "json" };
import equalEffort from "../spec/empirical/verification-paradox-equal-effort.json" with { type: "json" };
import saturation from "../public/cracktro/studies/developer-supervision-saturation.json" with { type: "json" };
import formation from "../public/cracktro/studies/developer-skill-formation.json" with { type: "json" };
import { accountSupervision, supervisionMetrics } from "../src/engine/playbooks/supervision.js";
import { saveOf } from "../public/engine/modules/picker.js";
import { createLatentDefect, evaluateConditionalDetection } from "../src/engine/testing-model.js";
import { settings } from "../src/engine/playbooks/settings.js";
import { assignment } from "../src/engine/playbooks/attention.js";
import { buildMetricsMetadata, reduceStudyResults } from "../src/studies/semantics.mjs";
import { executeTrialInWorker } from "../src/studies/store.mjs";
import studies from "../public/studies.json" with { type: "json" };

test("developer activity strategies assign cognition without outcome bonuses", () => {
  const manual = interactionActivities("manual", "implementation");
  const delegated = interactionActivities("delegator", "implementation");

  assert.equal(manual.find(row => row.id === "implementation").actor, "human");
  assert.equal(delegated.find(row => row.id === "implementation").actor, "agent");
  assert.ok(delegated.find(row => row.id === "verification").humanParticipation > 0);
  assert.ok(delegated.find(row => row.id === "verification").requiredCapabilities.includes("verification"));
  assert.equal(DEVELOPER_INTERACTION_STRATEGIES.length, 8);
  assert.throws(() => interactionActivities("unlisted", "implementation"), /Unknown developer interaction strategy/);
  assert.equal(settings({ developers: { ada: { interactionStrategy: "tutor" } } }).developers.ada.interactionStrategy, "tutor");
  assert.throws(() => settings({ developers: { ada: { interactionStrategy: "turbo" } } }), /interactionStrategy/);
  assert.equal(settings({ developers: { ada: { learningAlternative: "offloading" } } }).developers.ada.learningAlternative, "offloading");
  assert.throws(() => settings({ developers: { ada: { learningAlternative: "turbo" } } }), /learningAlternative/);
  assert.equal(settings({ developers: { ada: { learningRate: 0, forgettingRateDaily: 0 } } }).developers.ada.learningRate, 0);
  assert.throws(() => settings({ developers: { ada: { forgettingRateDaily: 0.2 } } }), /forgettingRateDaily/);
  assert.deepEqual(DEVELOPER_LEARNING_ALTERNATIVES, ["engagement", "neutral", "offloading"]);
  assert.equal(settings({}).developerModel, false);
  assert.equal(settings({ developerModel: true }).developerModel, true);
  assert.throws(() => settings({ developerModel: "enabled" }), /developerModel must be a boolean/);
});

test("strategy and task combinations preserve assignments, capability resolution and learning", () => {
  const capabilities = {
    "problem-comprehension": { comprehension: 1, architecture: 0.2 },
    "requirements-clarification": { specification: 1, comprehension: 0.2 },
    "architecture-and-design": { architecture: 1, decomposition: 0.2 },
    decomposition: { decomposition: 1, specification: 0.2 },
    "context-preparation": { agentOperation: 0.2, comprehension: 0.4 },
    implementation: { implementation: 1, debugging: 0.15 },
    explanation: { comprehension: 0.5, metacognition: 0.5 },
    inspection: { comprehension: 0.25, verification: 0.75 },
    verification: { verification: 1, metacognition: 0.15 },
    diagnosis: { debugging: 0.75, architecture: 0.25 },
    correction: { implementation: 0.7, debugging: 0.3 },
    "knowledge-consolidation": { comprehension: 0.3, metacognition: 0.3 },
  };
  const ids = Object.keys(capabilities);
  const tasks = {
    implementation: [0, 1, 2, 3, 4, 5, 7, 8, 11],
    review: [0, 7, 8, 9, 6, 11],
    investigation: [0, 7, 9, 6, 11],
    correction: [0, 9, 10, 8, 11],
    specification: [0, 1, 3, 6, 11],
  };
  const assignments = {
    manual:              "HHHHHHHHHHHH",
    autocomplete:        "HHHHSSHHHHSH",
    interactive:         "SSSSSSSSSSSS",
    tutor:               "HHSHSSAHHSSH",
    supervisor:          "HHHHHAAHHHAH",
    delegator:           "HHHHHAASSSAS",
    "parallel-delegation": "HHHHHAASSSAS",
    hybrid:              "SSSSSSSSSSSS",
  };
  const participation = { H: ["human", 1, 1], S: ["shared", 0.6, 0.65], A: ["agent", 0, 0] };
  assert.deepEqual(DEVELOPER_INTERACTION_STRATEGIES, Object.keys(assignments));
  assert.deepEqual(DEVELOPMENT_ACTIVITIES, Object.fromEntries(ids.map(id => [id, { capabilities: capabilities[id] }])));
  assert.throws(() => interactionActivities("manual", "unknown"), /Unknown developer task/);

  for (const [strategy, codes] of Object.entries(assignments)) {
    for (const [task, indices] of Object.entries(tasks)) {
      const activities = interactionActivities(strategy, task);
      assert.deepEqual(activities.map(row => row.id), indices.map(index => ids[index]), `${strategy}/${task} order`);
      const expected = Object.fromEntries(DEVELOPER_CAPABILITIES.map(key => [key, 0.5]));
      let humanHours = 0, cognitiveHours = 0;
      const profile = createDeveloperProfile(1, "matrix", 0, "engagement", {
        learningRate: 0.2, forgettingRateDaily: 0,
      });
      for (const key of DEVELOPER_CAPABILITIES) profile.capabilities[key] = profile.baseline[key] = 0.5;
      activities.forEach((row, position) => {
        const [actor, human, cognition] = participation[codes[indices[position]]];
        assert.deepEqual([row.actor, row.humanParticipation, row.cognitiveEngagement], [actor, human, cognition],
          `${strategy}/${task}/${row.id}`);
        assert.deepEqual(row.requiredCapabilities, Object.keys(capabilities[row.id]));
        assert.deepEqual(row.learningOpportunities, capabilities[row.id]);
        assert.deepEqual(row.dependsOn, position ? [activities[position - 1].id] : []);
        humanHours += human;
        cognitiveHours += human * cognition;
        for (const [key, weight] of Object.entries(capabilities[row.id]))
          expected[key] += 0.2 * 0.5 * cognition * human * weight * (1 - expected[key]);
      });
      recordCompletedDeveloperTask(profile, {
        task, strategy, effortSeconds: activities.length * 3600, at: 1, feedback: 1, challenge: 1,
        context: { target: "pr-1", domain: "core", components: ["src"], revision: 1 },
        evidence: { action: "code", outcome: "Merged", revision: 1 },
      });
      assert.deepEqual(profile.history.map(row => [row.activity, row.actor, row.humanParticipation, row.cognitiveEngagement]),
        activities.map(row => [row.id, row.actor, row.humanParticipation, row.cognitiveEngagement]));
      assert.ok(Math.abs(profile.humanActivityHours - humanHours) < 1e-12);
      assert.ok(Math.abs(profile.cognitiveHours - cognitiveHours) < 1e-12);
      for (const key of DEVELOPER_CAPABILITIES)
        assert.ok(Math.abs(profile.capabilities[key] - expected[key]) < 1e-12, `${strategy}/${task}/${key}`);
    }
  }
});

test("activity capability resolution keeps learning separate from evidence metadata", () => {
  const activity = interactionActivities("manual", "specification")[1];
  const profile = createDeveloperProfile(12, "capability-resolution", 0, "engagement", {
    learningRate: 0.2, forgettingRateDaily: 0,
  });
  const before = { ...profile.capabilities };
  const supplied = { implementation: 0.8 };
  recordDeveloperActivity(profile, {
    activity: activity.id, at: 1, effortHours: 1, engagement: 1, feedback: 1, challenge: 1,
    learningOpportunities: supplied,
  });

  assert.deepEqual(profile.history[0].requiredCapabilities, ["specification", "comprehension"]);
  assert.deepEqual(profile.history[0].learningOpportunities, { implementation: 0.8 });
  assert.ok(profile.capabilities.specification > before.specification);
  assert.ok(profile.capabilities.comprehension > before.comprehension);
  assert.equal(profile.capabilities.implementation, before.implementation);
  supplied.implementation = 0.1;
  activity.learningOpportunities.specification = 0;
  assert.equal(profile.history[0].learningOpportunities.implementation, 0.8);
  assert.equal(interactionActivities("manual", "specification")[1].learningOpportunities.specification, 1);
});

test("longitudinal learning requires human engagement and remains distinct from assisted task output", () => {
  const manual = createDeveloperProfile(12, "manual", 0);
  const delegated = createDeveloperProfile(12, "delegated", 0);
  const manualStart = manual.capabilities.implementation;
  const delegatedStart = delegated.capabilities.implementation;
  const taskEvidence = {
    context: { target: "pr-1", domain: "core", components: ["src"], revision: 1 },
    evidence: { action: "code", outcome: "Merged", revision: 1 },
  };

  recordCompletedDeveloperTask(manual, {
    task: "implementation", strategy: "manual", effortSeconds: 8 * 3600, feedback: 1, challenge: 1, at: 1,
    ...taskEvidence,
  });
  recordCompletedDeveloperTask(delegated, {
    task: "implementation", strategy: "delegator", effortSeconds: 8 * 3600, feedback: 1, challenge: 1, at: 1,
    ...taskEvidence,
  });

  assert.ok(manual.capabilities.implementation > manualStart);
  assert.equal(delegated.capabilities.implementation, delegatedStart);
  assert.ok(delegated.capabilities.comprehension > delegated.baseline.comprehension);
  assert.equal(manual.history[0].actor, "human");
  assert.deepEqual(manual.history[0].context, taskEvidence.context);
  assert.deepEqual(manual.history[0].evidence, taskEvidence.evidence);
  assert.ok(manual.history[0].requiredCapabilities.includes("comprehension"));
  assert.equal(manual.history[0].costTreatment, "existing-job-accounting");
  assert.equal(delegated.history.find(row => row.activity === "implementation").actor, "agent");
  assert.equal(Object.keys(manual.capabilities).length, DEVELOPER_CAPABILITIES.length);
  validateDeveloperProfile(manual, 1);
});

test("capability retention decays toward the initial prior and rejects malformed activity evidence", () => {
  const profile = createDeveloperProfile(88, "developer", 0);
  const initial = profile.capabilities.verification;
  recordDeveloperActivity(profile, {
    activity: "verification", at: 10, effortHours: 8, engagement: 1, feedback: 1, challenge: 1,
  });
  const practiced = profile.capabilities.verification;
  assert.ok(practiced > initial);

  recordDeveloperActivity(profile, {
    activity: "verification", at: 10 + 365 * 86400, effortHours: 0, engagement: 0, feedback: 0, challenge: 0,
  });
  assert.ok(profile.capabilities.verification < practiced);
  assert.ok(profile.capabilities.verification > initial);
  assert.throws(() => recordDeveloperActivity(profile, {
    activity: "not-an-activity", at: profile.lastUpdated, effortHours: 1, engagement: 1, feedback: 1, challenge: 1,
  }), /Invalid developer activity evidence/);
});

test("learning alternatives preserve neutral outcomes and model offloading as loss of acquired practice", () => {
  const neutral = createDeveloperProfile(88, "neutral", 0, "neutral");
  const neutralStart = neutral.capabilities.implementation;
  recordDeveloperActivity(neutral, {
    activity: "implementation", at: 1, effortHours: 8, engagement: 1, feedback: 1, challenge: 1,
  });
  assert.equal(neutral.capabilities.implementation, neutralStart);

  const offloading = createDeveloperProfile(88, "offloading", 0, "offloading");
  const baseline = offloading.baseline.implementation;
  offloading.capabilities.implementation = Math.min(1, baseline + 0.2);
  const prior = offloading.capabilities.implementation;
  recordDeveloperActivity(offloading, {
    activity: "implementation", at: 1, effortHours: 8, engagement: 0, humanParticipation: 0,
    actor: "agent", feedback: 1, challenge: 1,
  });
  assert.ok(offloading.capabilities.implementation < prior);
  assert.ok(offloading.capabilities.implementation >= baseline);
});

test("per-developer learning and forgetting rates are configurable, including a no-forgetting control", () => {
  const profile = createDeveloperProfile(88, "configured", 0, "engagement", {
    learningRate: 0.25, forgettingRateDaily: 0,
  });
  assert.equal(profile.learningRate, 0.25);
  assert.equal(profile.forgettingRateDaily, 0);
  assert.throws(() => createDeveloperProfile(88, "bad", 0, "engagement", { forgettingRateDaily: 0.2 }),
    /Invalid developer forgetting rate/);
});

test("personal confidence uses deduplicated observable evidence, not capability values", () => {
  const profile = createDeveloperProfile(88, "developer");
  const capabilitySnapshot = { ...profile.capabilities };
  const start = profile.beliefs.personalConfidence;
  assert.equal(recordDeveloperConfidenceEvidence(profile, {
    id: "pr:1:merged", at: 1, outcome: "verified-independent-delivery", strength: 0.5,
  }), true);
  const afterDelivery = profile.beliefs.personalConfidence;
  assert.ok(afterDelivery > start);
  assert.equal(recordDeveloperConfidenceEvidence(profile, {
    id: "pr:1:merged", at: 1, outcome: "verified-independent-delivery", strength: 0.5,
  }), false);
  assert.equal(recordDeveloperConfidenceEvidence(profile, {
    id: "pr:2:review:bea", at: 2, outcome: "review-rejection", strength: 0.25,
  }), true);
  assert.ok(profile.beliefs.personalConfidence < afterDelivery);
  assert.deepEqual(profile.capabilities, capabilitySnapshot);
  assert.throws(() => recordDeveloperConfidenceEvidence(profile, {
    id: "latent", at: 3, outcome: "underlying-defect", strength: 1,
  }), /Invalid developer confidence evidence/);
});

test("supervision and independent assessments use observable controls, not latent capability", () => {
  const profile = createDeveloperProfile(88, "assessed");
  const saturated = effectiveSupervisionCapacity(8, 2, 0);
  const coordinated = effectiveSupervisionCapacity(8, 4, 1);
  assert.equal(saturated.saturated, true);
  assert.equal(coordinated.saturated, false);

  assert.equal(recordIndependentAssessment(profile, {
    id: "assessment-1",
    at: 1,
    task: "independent-implementation",
    assistance: false,
    score: 0.72,
    controls: { repeatedTesting: false, practiceEffect: false },
  }), true);
  assert.equal(recordIndependentAssessment(profile, {
    id: "assessment-1",
    at: 1,
    task: "independent-implementation",
    assistance: false,
    score: 0.72,
  }), false);
  assert.ok(INDEPENDENT_ASSESSMENTS.includes("agent-outage"));
  assert.equal(profile.assessments[0].score, 0.72);
  assert.deepEqual(profile.assessments[0].controls, { repeatedTesting: false, practiceEffect: false });
  assert.throws(() => recordIndependentAssessment(profile, {
    id: "bad-assessment",
    at: 2,
    task: "latent-capability",
    assistance: false,
    score: 0.5,
  }), /Invalid independent developer assessment/);
  validateDeveloperProfile(profile, 1);
});

test("developer measurements preserve matched assisted and independent outcomes", () => {
  const profile = createDeveloperProfile(88, "measured");
  recordDeveloperActivity(profile, {
    activity: "implementation", at: 1, effortHours: 8, humanParticipation: 1,
    cognitiveEngagement: 0.8, engagement: 0.8, feedback: 1, challenge: 1,
  });
  const measurements = developerMeasurements(profile, {
    verifiedObjectives: 4,
    delegatedTasks: 4,
    humanLaborHours: 8,
    supervisionHours: 2,
    reworkHours: 1,
    assistedOutcome: 0.8,
    independentOutcome: 0.6,
    predictedConfidence: 0.9,
    observedPerformance: 0.6,
  });
  assert.equal(measurements.humanLeverage, 0.5);
  assert.equal(measurements.supervisionBurden, 0.5);
  assert.equal(measurements.reworkAmplification, 0.25);
  assert.ok(Math.abs(measurements.assistanceBenefit - 0.2) < 1e-12);
  assert.ok(Math.abs(measurements.agentDependency - 0.25) < 1e-12);
  assert.ok(Math.abs(measurements.confidenceCalibration - 0.3) < 1e-12);
  assert.equal(developerMeasurements(profile, { assistedOutcome: .7, independentOutcome: 0 }).agentDependency, 1);
  assert.equal(developerMeasurements(profile, { assistedOutcome: 0, independentOutcome: .7 }).agentDependency, null);
  for (let at = 2; at <= 160; at++) recordDeveloperActivity(profile, {
    activity: "implementation", at, effortHours: 1, humanParticipation: 1,
    cognitiveEngagement: 0.8, engagement: 0.8, feedback: 1, challenge: 1,
  });
  assert.ok(Math.abs(developerMeasurements(profile).cognitiveParticipation - .8) < 1e-12);
  assert.equal(developerMeasurements(profile, { verifiedObjectives: 167 }).humanLeverage, 1);
});

test("developer verification capability changes recognition without changing test triggering", () => {
  const defect = createLatentDefect({
    seed: 8,
    id: "verification-capability",
    category: "functional-logic",
    discoverability: {
      affectedComponents: ["core"],
      domainKnowledgeRequired: 0.2,
      specificationAmbiguity: 0.1,
    },
  });
  const base = {
    seed: 8,
    strategy: "exploratory",
    componentIds: ["core"],
    npcExpertise: 0.6,
    componentFamiliarity: 0.6,
    executionOrdinal: 1,
  };
  const lower = evaluateConditionalDetection(defect, { ...base, npcVerification: 0.2 });
  const higher = evaluateConditionalDetection(defect, { ...base, npcVerification: 0.9 });

  assert.equal(lower.pTrigger, higher.pTrigger);
  assert.equal(lower.pObserveGivenTrigger, higher.pObserveGivenTrigger);
  assert.ok(higher.pRecognizeGivenObserve > lower.pRecognizeGivenObserve);
});

test("implementation capability changes human effort while delegated implementation remains agent-driven", () => {
  const low = createDeveloperProfile(5, "low");
  const high = structuredClone(low);
  low.capabilities.implementation = 0;
  high.capabilities.implementation = 1;

  assert.ok(developerProductivityMultiplier(high, "manual", "implementation") >
    developerProductivityMultiplier(low, "manual", "implementation"));
  assert.equal(developerProductivityMultiplier(low, "delegator", "implementation"), 1);
  assert.equal(developerProductivityMultiplier(high, "delegator", "implementation"), 1);
});

test("known repair units are conserved when human correction speed changes", () => {
  function repair(skill) {
    const developerProfile = createDeveloperProfile(11, "ada");
    developerProfile.capabilities.implementation = skill;
    const item = { key: "p", domain: "api", files: [], extra: 0,
      bugs: [{ id: "b", found: "review", blocking: true, units: 360000, components: ["api"] }] };
    const ctx = { config: settings({ developerModel: true, organization: { knowledge: false, memory: false } }),
      now: 0, payroll: { period: 1 }, items: new Map([["p", item]]),
      org: { actors: new Map([["ada", { developerProfile, skills: [] }]]) } };
    return assignment(ctx, { action: "repair", owner: "ada", target: "p", size: 1, key: ["p"],
      familiarity: 50, localChecks: "test", model: { startDelayMinutes: [[0, 100]], workMinutes: [[10, 100]] } });
  }
  const low = repair(0), high = repair(1);
  assert.deepEqual(low.findings, ["b"]);
  assert.equal(low.units, high.units);
  assert.ok(low.units / low.speed > high.units / high.speed);
});

test("Study H applies matched access treatments through canonical NPC activity", () => {
  const seed = 41;
  const config = {
    manual: { policy: "open", minutes: 15, failure: false, adopters: 0, developerModel: true, interactionStrategy: "manual" },
    delegated: { policy: "open", minutes: 15, failure: false, adopters: 4, developerModel: true, interactionStrategy: "delegator" },
  };
  const trials = Object.fromEntries(Object.entries(config).map(([arm, parameters]) => {
    const scenario = aiTrustTown(seed, parameters);
    const world = town.createWorld(scenario.data, scenario.game);
    for (const { manifest, developers } of scenario.playbooks)
      world.playbooks.enable(town.playbooks.find(book => book.id === manifest), developers);
    for (let step = 0; step < 4; step++) advanceTrust(town, world, seed, parameters, step);
    return [arm, { world, observation: trustObservation(world), issues: scenario.data.issues }];
  }));

  assert.deepEqual(trials.manual.issues, trials.delegated.issues);
  assert.ok(Math.abs(trials.manual.observation.cognitiveParticipation - 1) < 1e-12);
  assert.ok(trials.delegated.observation.cognitiveParticipation < trials.manual.observation.cognitiveParticipation);
  for (const trial of Object.values(trials)) {
    assert.ok(Number.isFinite(trial.observation.merges));
    const { stats, reviewLedger } = trial.world.playbooks.snapshot();
    assert.ok(reviewLedger.requests.length > 0);
    assert.equal(reviewLedger.events.length, stats.reviews);
    assert.ok(reviewLedger.events.every(event => event.reviewer && event.head));
    assert.deepEqual(trial.world.errors, []);
  }
});

test("Study H accepts an opt-in review effort counterfactual without changing its defaults", () => {
  const config = { policy: "open", minutes: 15, failure: false, adopters: 4, developerModel: true,
    interactionStrategy: "delegator" };
  assert.deepEqual(developerSimulator("test").types.Config.reviewEffort, [16, "string", "optional"]);
  const original = aiTrustTown(41, config);
  const baseline = aiTrustTown(41, { ...config, reviewEffort: "baseline" });
  assert.equal(original.game.simulation.aiTrust.verificationMinutes, 15);
  assert.equal(original.game.simulation.aiTrust.reviewEffort, undefined);
  assert.equal(baseline.game.simulation.aiTrust.reviewEffort, "baseline");
  assert.deepEqual(baseline.data, original.data);
  assert.doesNotThrow(() => town.createWorld(baseline.data, baseline.game));
  assert.throws(() => {
    const invalid = aiTrustTown(41, { ...config, reviewEffort: "invalid" });
    town.createWorld(invalid.data, invalid.game);
  }, /reviewEffort/);
});

test("Study H reproduces both archived review policies at the published terminal cutoffs", async () => {
  for (const { design, trials, runId, protocol } of [studyH, equalEffort]) {
    const model = new URL("../public/cracktro/studies/developer-assistance-productivity.js", import.meta.url).href;
    const arms = new Map(Object.entries(design.arms));
    assert.equal(trials.length, design.totalTrials);
    for (const { arm, seed, position, metrics } of trials) {
      const label = `${runId}: ${arm}, seed ${seed}`;
      const config = arms.get(arm);
      assert.ok(config);
      const trial = await executeTrialInWorker({ model, arm, seed, config, steps: design.steps, batchSteps: design.batchSteps });
      assert.deepEqual(trial.position, position, label);
      assert.equal(trial.state.measurementVersion, protocol.measurementVersion, label);
      const observed = JSON.parse(trial.state.metrics);
      assert.deepEqual(Object.fromEntries(Object.keys(metrics).map(key => [key, observed[key]])), metrics, label);
    }
  }
});

test("Study I transplants learned capabilities into identical fresh manual assessment towns", () => {
  const seed = 41;
  const treatments = [
    { adopters: 0, interactionStrategy: "manual" },
    { adopters: 4, interactionStrategy: "delegator" },
  ];
  const outcomes = treatments.map(treatment => {
    const config = { policy: "open", minutes: 15, failure: false, developerModel: true, ...treatment };
    const scenario = aiTrustTown(seed, config);
    const training = town.createWorld(scenario.data, scenario.game);
    for (const { manifest, developers } of scenario.playbooks)
      training.playbooks.enable(town.playbooks.find(book => book.id === manifest), developers);
    for (let step = 0; step < 3; step++) advanceTrust(town, training, seed, config, step);

    const assessment = assessmentTown(seed, config, training.playbooks.save());
    assert.equal(assessment.playbooks.save().jobs.length, 0);
    assert.equal(assessment.playbooks.snapshot().stats.submissions, 0);
    const issues = assessment.model.entities
      .filter(entity => entity.kind === "issue")
      .map(({ id, label, work }) => ({ id, label, domain: work?.domain, regions: work?.regions }));
    for (let i = 0; i < 3; i++) advanceTrust(town, assessment, seed, config, i, undefined, { addDemand: false });
    const activityRows = assessment.playbooks.organization().actors
      .flatMap(actor => actor.developerActivities?.history ?? [])
      .filter(row => row.context?.target?.startsWith("assessment-"));
    const choices = assessment.playbooks.aiTrust().residents.flatMap(person => person.choices);
    return { issues, activityRows, choices, errors: assessment.errors };
  });

  assert.equal(outcomes[0].issues.length, 4);
  assert.deepEqual(outcomes[0].issues, outcomes[1].issues);
  for (const { activityRows, choices, errors } of outcomes) {
    assert.ok(activityRows.length > 0);
    assert.ok(activityRows.every(row => row.strategy === "manual" && row.humanParticipation === 1));
    assert.ok(choices.length > 0);
    assert.ok(choices.every(choice => choice.action !== "delegate"));
    assert.deepEqual(errors, []);
  }
});

test("Study I counts merged submissions and neutral controls remove the training queue effect", () => {
  const outcomes = ["neutral-manual", "neutral-tutor", "neutral-delegator"].map(arm => {
    const trial = developerTrial(223, formation.arms[arm], true);
    for (let i = 0; i < formation.steps; i++) trial.advance();
    const result = trial.observe();
    for (const { assessments } of result.scores) {
      const time = task => assessments.find(a => a.task === task).at;
      assert.equal(time("delayed-retention") - time("independent-implementation"), 28 * 86400);
    }
    assert.ok(result.heldOutMergedPulls > 0);
    assert.equal(result.heldOutMergedPulls + result.heldOutOpenIssues, 4);
    assert.ok(result.heldOutSubmittedPullRequests >= result.heldOutMergedPulls);
    assert.ok(result.heldOutHumanActivityHours > 0);
    return result.scores.map(row => row.assessments);
  });
  assert.deepEqual(outcomes[0], outcomes[1]);
  assert.deepEqual(outcomes[0], outcomes[2]);
  const evidence = { task: "independent-implementation", submitted: true, merged: false,
    get capabilities() { throw new Error("hidden"); } };
  assert.equal(scoreAssessment(evidence), 0);
  evidence.merged = true;
  assert.equal(scoreAssessment(evidence), 1);
});

test("Study I excludes missing assessments without excluding genuine negative confidence errors", () => {
  const entry = studies.find(s => s.id === "developer-skill-formation");
  const result = reduceStudyResults({
    studyId: entry.id, templateId: entry.id, title: entry.title, question: entry.question,
    executionStatus: "completed", armNames: ["manual"], seeds: [1, 2], referenceArm: "manual",
    metricsMeta: buildMetricsMetadata(entry),
    trials: [{ arm: "manual", seed: 1, state: { heldOutMergedPulls: -1, confidenceCalibration: -2 } },
      { arm: "manual", seed: 2, state: { heldOutMergedPulls: 0, confidenceCalibration: -1 } }],
  });
  assert.equal(result.arms.manual.heldOutMergedPulls.mean, 0);
  assert.equal(result.arms.manual.confidenceCalibration.mean, -1);
});

test("Study J distinguishes inadequate exposure, missing mechanism, low power and inconclusive delivery", () => {
  const entry = studies.find(s => s.id === "developer-supervision-saturation");
  function reason(exposedSupervisors, reconstructionHours, n = 4) {
    const seeds = saturation.seeds.slice(0, n);
    return reduceStudyResults({
      studyId: entry.id, templateId: entry.id, title: entry.title, question: entry.question,
      executionStatus: "completed", armNames: Object.keys(saturation.arms), seeds, referenceArm: "A",
      metricsMeta: buildMetricsMetadata(entry), factorial: entry.factorial,
      trials: seeds.flatMap(seed => Object.entries(saturation.arms).map(([arm, config]) => ({
        arm, config, seed, state: { merges: 1, exposedSupervisors, reconstructionHours },
      }))),
    }).scientificOutcome.reason;
  }
  assert.match(reason(0, 0), /Insufficient treatment exposure/);
  assert.match(reason(4, 0), /Disconnected mechanism/);
  assert.match(reason(4, 1, 2), /Insufficient power/);
  assert.match(reason(4, 1), /inconclusive/);
});

test("time-weighted supervision is individual, not a historical count or a population total", () => {
  function run(concurrent, people) {
    const actors = new Map(Array.from({ length: people }, (_, i) => [String(i),
      { developerProfile: createDeveloperProfile(1, String(i)) }]));
    const ctx = { config: settings({ developerModel: true }), org: { actors }, jobs: new Map(), now: 0 };
    const state = actors.get("0").developerProfile.supervision;
    for (let n = 0; n < 10; n += concurrent) {
      for (const owner of actors.keys()) for (let i = 0; i < concurrent; i++)
        ctx.jobs.set(`${owner}:${i}`, { owner, action: "delegate", phase: "edit" });
      accountSupervision(ctx, [...ctx.jobs.values()], 60);
      ctx.now += 60;
      state.completed += concurrent;
      ctx.jobs.clear();
    }
    ctx.now = 600;
    return supervisionMetrics(ctx, "0", state);
  }
  const sequential = run(1, 1), parallel = run(10, 1);
  assert.deepEqual(run(10, 4), parallel);
  assert.equal(sequential.overloadSeconds, 0);
  assert.equal(parallel.overloadSeconds, 60);
  assert.equal(parallel.instantaneousLoad, 0);
  assert.equal(parallel.peakLoad, 10);
  assert.equal(parallel.timeWeightedMeanLoad, sequential.timeWeightedMeanLoad);
  assert.equal(parallel.overloadFraction, .1);
});

test("Study J consumes one human clock during overload and preserves state across mid-session restore", () => {
  function run(config, resume) {
    const scenario = aiTrustTown(223, config);
    let world = town.createWorld(scenario.data, scenario.game);
    for (const { manifest, developers } of scenario.playbooks)
      world.playbooks.enable(town.playbooks.find(book => book.id === manifest), developers);
    world.step();
    if (resume) {
      const saved = saveOf(world);
      assert.ok(saved.playbooks.jobs.length);
      world = town.createWorld(saved.data, scenario.game, { lots: saved.lots, playbookState: saved.playbooks });
    }
    for (let i = 1; i < 80; i++) world.step();
    const actors = world.playbooks.organization().actors.filter(a => a.employed);
    const hours = actors.reduce((n, a) => n + a.supervision.supervisionHours, 0);
    assert.ok(Math.abs(hours * 3600 - world.playbooks.snapshot().stats.steeringSeconds) < 1e-7);
    for (const actor of actors) {
      const s = actor.supervision;
      assert.ok(s.supervisionHours <= s.humanEngineeringHours && s.humanEngineeringHours <= 8);
      assert.ok(actor.developerActivities.history.every(r => r.evidence.action !== "code" || r.actor === "human"));
      assert.ok(!("capabilities" in actor));
    }
    assert.deepEqual(world.errors, []);
    return actors;
  }
  const loaded = run(saturation.arms.A, false);
  assert.deepEqual(run(saturation.arms.A, true), loaded);
  assert.ok(loaded.some(a => a.supervision.overloadSeconds > 0 && a.supervision.reconstructionHours > 0));
  assert.ok(run(saturation.arms.D, false).every(a => !a.supervision.overloadSeconds && !a.supervision.reconstructionHours));
});

test("Study H and Verification K1–K2 reconcile human time and review obligations with zero residual", async () => {
  const { explainTownResourceState } = await import("../src/engine/playbooks/study-observations.js");
  const k1Model = new URL("../public/cracktro/studies/verification-k1.js", import.meta.url).href;
  const k2Model = new URL("../public/cracktro/studies/verification-k2.js", import.meta.url).href;
  const k1Entry = studies.find(s => s.id === "verification-k1");
  const k2Entry = studies.find(s => s.id === "verification-k2");
  assert.equal(k1Entry.measurementVersion, 3);
  assert.equal(k2Entry.measurementVersion, 3);

  const seed = studyH.design.seeds[0];
  const k1Manual = await executeTrialInWorker({
    model: k1Model, arm: "manual", seed, config: studyH.design.arms.manual, steps: 4, batchSteps: 4,
  });
  const k2Delegated = await executeTrialInWorker({
    model: k2Model, arm: "delegated", seed, config: studyH.design.arms.delegated, steps: 4, batchSteps: 4,
  });
  assert.equal(k1Manual.state.measurementVersion, 3);
  assert.equal(k2Delegated.state.measurementVersion, 3);

  for (const metric of k1Entry.metrics) assert.ok(Number.isFinite(k1Manual.state[metric]), `K1 metric ${metric}`);
  for (const metric of k2Entry.metrics) assert.ok(Number.isFinite(k2Delegated.state[metric]), `K2 metric ${metric}`);

  assert.equal(k1Manual.state.scheduledAuthorHours, 128);
  assert.equal(k1Manual.state.scheduledReviewerHours, 64);
  assert.equal(k1Manual.state.accountingResidualHours, 0);
  assert.equal(k2Delegated.state.accountingResidualHours, 0);
  assert.equal(k2Delegated.state.obligationResidual, 0);
  assert.equal(k2Delegated.state.unattributedObligations, 0);
  assert.equal(
    k2Delegated.state.obligationStart + k2Delegated.state.obligationArrived -
      k2Delegated.state.obligationCompleted - k2Delegated.state.obligationWithdrawn -
      k2Delegated.state.obligationSuperseded,
    k2Delegated.state.obligationEnd,
  );
  assert.ok(k2Delegated.state.idleHours > k1Manual.state.idleHours, "delegation shifts author time into idle/reusable capacity");
  assert.ok(k2Delegated.state.reusableCapacityHours > 0 && k2Delegated.state.reusableCapacityHours < k2Delegated.state.idleHours);

  // Verify Section 10 operator diagnostic questions are pure, read-only, and reflect mentoring unavailability.
  const { metricDefinition } = await import("../public/study-metrics.js");
  assert.equal(metricDefinition(k1Entry, "accountingResidualHours").direction, "neutral");
  assert.equal(metricDefinition(k2Entry, "obligationResidual").direction, "neutral");
  assert.equal(metricDefinition(k1Entry, "scheduledAuthorHours").sourceMechanism, "playbooks/human-accounting");
  assert.equal(metricDefinition(k1Entry, "scheduledReviewerHours").sourceMechanism, "playbooks/human-accounting");

  const scenario = aiTrustTown(seed, studyH.design.arms.delegated);
  const world = town.createWorld(scenario.data, scenario.game);
  for (const { manifest, developers } of scenario.playbooks)
    world.playbooks.enable(town.playbooks.find(book => book.id === manifest), developers);
  for (let i = 0; i < 80; i++) world.step();
  const savedBefore = JSON.stringify(world.playbooks.save());
  const explainer = explainTownResourceState(world, { authorIds: ["ada", "bea", "cam", "dev"], reviewerIds: ["eli", "fay"] });
  assert.equal(explainer.conservesHumanTime().conserved, true);
  assert.ok(explainer.developerDay("ada").scheduledHours > 0);
  assert.equal(typeof explainer.reviewerAvailability("eli").available, "boolean");
  assert.equal(explainer.reviewerAvailability("nonexistent").reason, "Unknown reviewer");
  assert.ok(Array.isArray(explainer.dispatchableReviewObligations()));
  assert.ok(explainer.reviewerRepairShare().scheduledReviewerHours > 0);
  assert.equal(explainer.engineeringHoursReconciliation().accountingResidualSeconds, 0);
  assert.ok(explainer.deliveryBottleneck().reviewWaitingHours >= 0);
  assert.ok(explainer.comparableMeasurements("native-town", "developer-study").includes("merges"));
  assert.equal(JSON.stringify(world.playbooks.save()), savedBefore, "diagnostic queries must not mutate state");

  // Mentoring/organizational reservation marks reviewer unavailable in explainTownResourceState.
  const compPath = world.playbooks.organization().components[0]?.path;
  if (compPath) {
    world.playbooks.intervene("mentor", "eli", { path: compPath, recipient: "ada" });
    assert.equal(explainer.reviewerAvailability("eli").available, false);
    assert.equal(explainer.reviewerAvailability("eli").reason, "Investing in community");
  }
});
