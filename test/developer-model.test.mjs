import assert from "node:assert/strict";
import test from "node:test";

import {
  DEVELOPER_CAPABILITIES,
  DEVELOPER_INTERACTION_STRATEGIES,
  DEVELOPER_LEARNING_ALTERNATIVES,
  createDeveloperProfile,
  developerProductivityMultiplier,
  interactionActivities,
  recordDeveloperConfidenceEvidence,
  recordCompletedDeveloperTask,
  recordDeveloperActivity,
  validateDeveloperProfile,
} from "../src/engine/developer-model.js";
import town from "../public/engine/modules/index.js";
import { advanceTrust, aiTrustTown, startUnassistedAssessment, trustObservation } from "../public/cracktro/studies/ai-trust-town.js";
import { createLatentDefect, evaluateConditionalDetection } from "../src/engine/testing-model.js";
import { settings } from "../src/engine/playbooks/settings.js";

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
  assert.equal(trials.manual.observation.cognitiveParticipation, 1);
  assert.ok(trials.delegated.observation.cognitiveParticipation < trials.manual.observation.cognitiveParticipation);
  for (const trial of Object.values(trials)) {
    assert.ok(Number.isFinite(trial.observation.merges));
    assert.deepEqual(trial.world.errors, []);
  }
});

test("Study I resumes the canonical town for matched manual assessment work", () => {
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

    const assessment = startUnassistedAssessment(town, training, scenario.game);
    advanceTrust(town, assessment, seed, config, 3);
    const issues = assessment.model.entities
      .filter(entity => entity.kind === "issue" && entity.id.startsWith("day3-"))
      .map(({ id, label, work }) => ({ id, label, domain: work?.domain, regions: work?.regions }));
    advanceTrust(town, assessment, seed, config, 4, undefined, { addDemand: false });
    advanceTrust(town, assessment, seed, config, 5, undefined, { addDemand: false });
    const activityRows = assessment.playbooks.organization().actors
      .flatMap(actor => actor.developerActivities?.history ?? [])
      .filter(row => row.context?.target?.startsWith("day3-"));
    const choices = assessment.playbooks.aiTrust().residents.flatMap(person => person.choices)
      .filter(choice => choice.at >= 9 * 3600 + 3 * 86400);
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
