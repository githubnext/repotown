import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import C from "../public/engine/city.js";
import { saveOf } from "../src/engine/picker.js";
import {
  applyMergeToTesting,
  evaluateTestingOnPRCheck,
  initializeTesting,
  produceTestingDefects,
  saveTesting,
  testingSnapshot,
  testingSettings,
} from "../src/engine/playbooks/testing.js";
import {
  applyArchitecturalChange,
  chooseTestingAction,
  compactTestAssetCohorts,
  computeAssumptionCorrelation,
  createAgentTestingBom,
  createLatentDefect,
  createTestAsset,
  createTestingBeliefState,
  createTestingLedger,
  DEFECT_CATEGORIES,
  diagnoseTestingFailure,
  evaluateCheckExecution,
  evaluateConditionalDetection,
  EXECUTION_CAUSES,
  maintainTestAsset,
  quarantineTestAsset,
  reactivateTestAsset,
  resolveTestingPolicy,
  resolveTestingStrategy,
  retireTestAsset,
  runAgenticTestPipeline,
  runExploratorySession,
  TESTING_STRATEGIES,
  updateTestingBeliefs,
} from "../src/engine/testing-model.js";
import {
  computePairwiseMdv,
  discoverTestingParetoFrontier,
  testingSimulation,
} from "../src/engine/testing-study.js";
import {
  EMPIRICAL_CALIBRATION_TARGETS,
  EPISTEMIC_CATEGORIES,
  REFERENCE_PATTERNS,
  evaluateEmpiricalCalibration,
  runTestingValidationSuite,
  verifyEvidenceCatalog,
} from "../src/engine/testing-validation.js";
import {
  answerTestingQuestion,
  diagnoseTestingQuestion,
  sanitizeTestingState,
  TESTING_STARTER_PROMPTS,
} from "../src/engine/clover.js";
import {
  evaluateExploratoryReviewTesting,
  recordTestingInvestigation,
  recordTestingTriageAndRepair,
} from "../src/engine/playbooks/testing.js";
import { routeTestingStudy, TESTING_STUDIES } from "../src/engine/clover-studies.js";
import { createGameplay } from "../src/engine/gameplay.js";
import { defineGames } from "../src/engine/gameplay-definition.js";
import { createStudiesService } from "../src/studies/api.mjs";
import { forecast } from "../public/forecast/engine.js";
import { studyEvaluator } from "../public/forecast/study.js";
import { run } from "../scripts/study.mjs";

const TESTING_STUDY_IDS = [
  "testing-strategy-comparison",
  "testing-automation-roi",
  "testing-automation-saturation",
  "testing-flakiness-trust",
  "testing-agent-independence",
  "testing-organizational-maturity",
  "testing-adaptive-allocation",
];

function runSim(seed, config, weeks = 14) {
  const sim = testingSimulation(seed, config);
  for (let w = 0; w < weeks; w++) sim.advance();
  return sim.measures();
}

test("composable testing activities, 10 defect categories, conditional P(D), and deterministic non-redrawing", () => {
  assert.equal(TESTING_STRATEGIES.length, 8);
  assert.equal(DEFECT_CATEGORIES.length, 10);
  assert.equal(EXECUTION_CAUSES.length, 8);

  const hybrid = resolveTestingStrategy({
    name: "hybrid",
    design: "adaptive-agent",
    execution: "automated",
    evaluation: "invariants",
  });
  assert.equal(hybrid.evaluation, "invariants");
  assert.equal(hybrid.design, "adaptive-agent");

  const stagePolicy = resolveTestingPolicy({
    defaults: { strategy: "traditional-ci" },
    components: { payments: { strategy: "property-based" } },
    stages: { release: { strategy: "exploratory" } },
  }, { component: "payments", stage: "pull_request" });
  assert.equal(stagePolicy.primary.name, "property-based");

  const defect = createLatentDefect({
    seed: 7,
    id: "def-det-1",
    codeRevision: "rev-1",
    category: "functional-logic",
    severity: 0.75,
    discoverability: {
      reproducibility: 1.0,
      observability: 0.8,
      triggerComplexity: 0.65,
      domainKnowledgeRequired: 0.3,
      specificationAmbiguity: 0.25,
      affectedComponents: ["auth"],
    },
  });
  assert.equal(defect.status, "latent");

  const asset = createTestAsset({
    id: "suite-auth",
    strategy: "traditional-ci",
    componentIds: ["auth"],
    oracleQuality: 0.65,
    relevance: 0.55,
    flakiness: 0.0,
    testRevision: 1,
  });

  const stageProbs = evaluateConditionalDetection(defect, {
    seed: 7,
    asset,
    executionOrdinal: 0,
  });
  assert.ok(stageProbs.pTrigger > 0 && stageProbs.pTrigger <= 1);
  assert.ok(stageProbs.pObserveGivenTrigger > 0 && stageProbs.pObserveGivenTrigger <= 1);
  assert.ok(stageProbs.pRecognizeGivenObserve > 0 && stageProbs.pRecognizeGivenObserve <= 1);
  assert.ok(
    Math.abs(stageProbs.pDetect - stageProbs.pTrigger * stageProbs.pObserveGivenTrigger * stageProbs.pRecognizeGivenObserve) < 1e-12,
  );
  assert.equal(stageProbs.deterministic, true);

  // Deterministic non-redrawing: an unchanged deterministic test against unchanged software
  // must produce identical trigger/observe/recognize outcomes across execution ordinals.
  let missedSeed = null;
  for (let s = 1; s <= 200; s++) {
    const res = evaluateConditionalDetection(defect, { seed: s, asset, executionOrdinal: 0 });
    if (!res.detected) {
      missedSeed = s;
      break;
    }
  }
  assert.notEqual(missedSeed, null);
  for (let ordinal = 1; ordinal <= 25; ordinal++) {
    const repeatRes = evaluateConditionalDetection(defect, {
      seed: missedSeed,
      asset,
      executionOrdinal: ordinal,
    });
    assert.equal(repeatRes.detected, false);
  }

  // Exploratory (adaptive) sessions vary scenarios across execution ordinals while experiencing novelty decay.
  const expFirst = evaluateConditionalDetection(defect, {
    seed: missedSeed,
    strategy: "exploratory",
    executionOrdinal: 0,
    sessionOrdinalOnRevision: 0,
  });
  const expLater = evaluateConditionalDetection(defect, {
    seed: missedSeed,
    strategy: "exploratory",
    executionOrdinal: 3,
    sessionOrdinalOnRevision: 3,
  });
  assert.equal(expFirst.deterministic, false);
  assert.ok(expLater.pTrigger < expFirst.pTrigger);
});

test("high code coverage can coexist with poor defect detection when test oracles are weak", () => {
  const weakOracle = runSim(73, {
    strategy: "generative",
    automationSharePct: 90,
    exploratorySharePct: 0,
    oracleStrengthPct: 18,
  }, 14);
  const strongOracle = runSim(73, {
    strategy: "property-based",
    automationSharePct: 75,
    exploratorySharePct: 15,
    oracleStrengthPct: 88,
  }, 14);

  assert.ok(weakOracle.codeCoverage >= 0.65, `expected high code coverage, got ${weakOracle.codeCoverage}`);
  assert.ok(weakOracle.behavioralCoverage < strongOracle.behavioralCoverage);
  assert.ok(weakOracle.mutationScore < strongOracle.mutationScore);
  assert.ok(weakOracle.actualDefectDetection < strongOracle.actualDefectDetection);
});

test("exploratory testing discovers ambiguous defects, accumulates domain knowledge, and converts finds into regression assets", () => {
  const ambiguousDefects = Array.from({ length: 12 }, (_, i) => createLatentDefect({
    seed: 19 + i,
    id: `ambig-${i}`,
    codeRevision: "rev-ambig",
    category: i % 2 === 0 ? "missing-requirements" : "usability-accessibility",
    severity: 0.82,
    discoverability: {
      reproducibility: 0.88,
      observability: 0.86,
      triggerComplexity: 0.28,
      domainKnowledgeRequired: 0.90,
      specificationAmbiguity: 0.92,
      affectedComponents: ["checkout"],
    },
  }));

  const ciEval = evaluateConditionalDetection(ambiguousDefects[0], {
    seed: 19,
    strategy: "traditional-ci",
  });
  const expEval = evaluateConditionalDetection(ambiguousDefects[0], {
    seed: 19,
    strategy: "exploratory",
    npcExpertise: 0.9,
    domainKnowledge: 0.9,
    componentFamiliarity: 0.88,
  });
  assert.ok(expEval.pDetect > ciEval.pDetect, `exploratory P(D)=${expEval.pDetect} should exceed CI P(D)=${ciEval.pDetect}`);

  const beliefs = createTestingBeliefState({
    domainExpertise: 0.9,
    componentFamiliarity: { checkout: 0.88 },
  });
  const session = runExploratorySession({
    seed: 19,
    sessionId: "charter-checkout",
    tick: 3,
    defects: ambiguousDefects,
    beliefs,
    component: "checkout",
    hours: 8.0,
    convertDiscoveries: true,
  });
  assert.ok(session.documentationGain > 0);
  assert.ok(session.requirementsClarityGain > 0);
  assert.ok(session.knowledgeTransferGain > 0);
  assert.ok(session.discoveredDefects.length > 0);
  assert.equal(session.createdRegressionAssets.length, session.discoveredDefects.length);
  assert.ok(session.createdRegressionAssets[0].protectedDefectIds.includes(session.discoveredDefects[0]));
});

test("test assets deteriorate under architectural churn, respond to maintenance/quarantine/retirement, and compact into cohorts", () => {
  const asset = createTestAsset({
    id: "asset-ui-1",
    strategy: "traditional-ci",
    componentIds: ["ui", "router"],
    createdAt: 0,
    oracleQuality: 0.82,
    relevance: 0.86,
    flakiness: 0.03,
  });

  for (let step = 1; step <= 6; step++) {
    applyArchitecturalChange(asset, {
      changedComponents: ["ui"],
      interfaceVolatility: 0.75,
      dependencyChurn: 0.55,
      behaviorShift: 0.65,
    });
  }
  const debtBeforeRepair = asset.maintenanceDebt;
  assert.ok(debtBeforeRepair > 0.25);
  assert.ok((asset.obsolescence ?? 0) > 0.15);
  assert.ok(asset.relevance < 0.86);

  quarantineTestAsset(asset, 6);
  assert.equal(asset.status, "quarantined");

  maintainTestAsset(asset, { now: 7, effortFraction: 0.92, oracleImprovement: 0.08 });
  reactivateTestAsset(asset, 7);
  assert.equal(asset.status, "active");
  assert.ok(asset.maintenanceDebt < debtBeforeRepair * 0.12);

  retireTestAsset(asset, 8);
  assert.equal(asset.status, "retired");

  // Cohort compaction bounds enterprise suite cardinality while preserving total cohort count.
  const largeSuite = Array.from({ length: 180 }, (_, idx) => createTestAsset({
    id: `bulk-${idx}`,
    strategy: idx % 2 === 0 ? "traditional-ci" : "ai-generated",
    componentIds: [idx % 3 === 0 ? "core" : "api"],
    oracleQuality: 0.65,
    relevance: 0.7,
    flakiness: 0.04,
  }));
  const compacted = compactTestAssetCohorts(largeSuite, 32);
  assert.ok(compacted.length <= 32);
  const totalWeight = compacted.reduce((sum, item) => sum + (item.cohortSize ?? 1), 0);
  assert.equal(totalWeight, 180);
});

test("testing Study executions expose persisted break-even measurement versions", () => {
  const v1 = testingSimulation(7, { strategy: "traditional-ci" }).measures();
  const v2 = testingSimulation(7, { strategy: "traditional-ci", measurementVersion: 2 }).measures();
  assert.equal(Object.hasOwn(v1, "measurementVersion"), false);
  assert.equal(v2.measurementVersion, 2);
});

test("economics ledger enforces single-entry cost conservation, positive vs negative ROI, break-even, and MDV", () => {
  const profitable = createTestingLedger();
  profitable.charge("impl-1", "implementation", 1200, 0);
  assert.throws(() => profitable.charge("impl-1", "implementation", 1200, 0), /Duplicate testing cost charge/);
  for (let t = 1; t <= 8; t++) {
    profitable.charge(`comp-${t}`, "compute", 45, t);
    profitable.charge(`maint-${t}`, "maintenance", 55, t);
  }
  assert.equal(profitable.checkConservation(), true);
  const profSummary = profitable.summary({
    avoidedIncidentCost: 4200,
    uniqueConfirmedDefects: 14,
    severityWeightedDefects: 9.5,
  });
  assert.equal(profSummary.testingCost, profSummary.manualTotal + profSummary.automatedTotal);
  assert.ok(profSummary.roi > 0);
  assert.ok(profSummary.automationRoi > 0);
  assert.ok(profSummary.realizedBreakEvenTick >= 0);

  const unprofitable = createTestingLedger();
  unprofitable.charge("heavy-impl", "implementation", 9000, 0);
  unprofitable.charge("heavy-maint", "maintenance", 2400, 1);
  unprofitable.charge("heavy-triage", "triage", 1100, 1);
  assert.equal(unprofitable.checkConservation(), true);
  const lossSummary = unprofitable.summary({
    avoidedIncidentCost: 600,
    uniqueConfirmedDefects: 1,
    severityWeightedDefects: 0.4,
  });
  assert.ok(lossSummary.roi < 0);
  assert.equal(lossSummary.realizedBreakEvenTick, -1);

  const mdvGain = computePairwiseMdv(
    { uniqueConfirmedDefects: 12, severityWeightedDiscovery: 7.4, testingCost: 5500 },
    { uniqueConfirmedDefects: 6, severityWeightedDiscovery: 3.8, testingCost: 4000 },
  );
  assert.ok(mdvGain.mdvPerThousandUsd > 0);
  assert.ok(mdvGain.severityWeightedMdvPerThousandUsd > 0);
});

test("GitHub Actions check execution separates observable symptoms from underlying causes and flaky suites erode NPC signal trust", () => {
  const flakyAsset = createTestAsset({
    id: "flaky-e2e",
    strategy: "traditional-ci",
    componentIds: ["web"],
    flakiness: 0.65,
    oracleQuality: 0.7,
    relevance: 0.7,
  });

  let sawFlakyOutcome = false;
  for (let i = 0; i < 30; i++) {
    const check = evaluateCheckExecution({
      seed: 101 + i,
      runKey: `run:${i}`,
      assets: [flakyAsset],
      defects: [],
      environmentFidelity: 0.9,
      executionOrdinal: i,
    });
    assert.equal("underlyingCause" in check.observable, false);
    if (check.latent.underlyingCause === "flaky-test") {
      sawFlakyOutcome = true;
      assert.equal(check.observable.conclusion, "failure");
    }
  }
  assert.equal(sawFlakyOutcome, true);

  const beliefs = createTestingBeliefState({ signalTrust: 0.82 });
  for (let i = 0; i < 10; i++) {
    updateTestingBeliefs(beliefs, {
      type: "investigation-outcome",
      genuineDefect: false,
      cause: "flaky-test",
    });
  }
  assert.ok(beliefs.signalTrust < 0.45);

  const decision = chooseTestingAction(beliefs, {
    checkFailed: true,
    deadlinePressure: 0.88,
    maintenanceBacklogRatio: 0.6,
    retriesUsed: 0,
    maxRetries: 3,
  });
  assert.ok(
    decision.decision === "retry-check" || decision.decision === "accept-release-risk",
    `expected low-trust high-pressure bypass/retry, got ${decision.decision}`,
  );

  // Study simulation exercises the real GitHub Actions runtime.
  const simMeasures = runSim(7, { strategy: "traditional-ci", automationSharePct: 65 }, 6);
  assert.ok(simMeasures.ciTurnaroundMinutes > 0);
  assert.ok(simMeasures.testingCost > 0);
});

test("testing triage attributes investigation effort only to its causally identified check", () => {
  const first = {
    checkId: "pr-1:r1:run5",
    target: "pr-1",
    revision: 1,
    investigationHours: 0,
  };
  const later = {
    checkId: "pr-2:r1:run6",
    target: "pr-2",
    revision: 1,
    investigationHours: 0,
  };
  const ctx = {
    now: 60,
    config: { testing: { maintenanceAllocation: 0 } },
    testing: {
      chargeSeq: 1,
      stats: { engineeringHours: 0, maintenanceHours: 0 },
      ledger: createTestingLedger(),
      checkLog: [first, later],
      assets: [],
      beliefs: new Map(),
    },
  };

  recordTestingTriageAndRepair(ctx, { id: "pr-1", revision: 2 }, "developer-1", 3600, first.checkId);

  assert.equal(first.investigationHours, 0.5);
  assert.equal(later.investigationHours, 0);
  assert.equal(ctx.testing.stats.engineeringHours, 1);
});

test("testing beliefs learn only from a completed, identified investigation", () => {
  const beliefs = createTestingBeliefState({ signalTrust: 0.82 });
  const check = { checkId: "pr-1:r1:run5", investigationIds: [] };
  const run = { serial: 5, testingCheckId: check.checkId };
  const ctx = { testing: { checkLog: [check], beliefs: new Map([["developer-1", beliefs]]) } };

  assert.equal(recordTestingInvestigation(ctx, "developer-1", run, "unknown", 1), false);
  assert.equal(beliefs.signalTrust, 0.82);
  assert.equal(recordTestingInvestigation(ctx, "developer-1", run, "flake", 0.5), true);
  const afterInvestigation = beliefs.signalTrust;
  assert.ok(afterInvestigation < 0.82);
  assert.equal(check.investigationOutcome, "flake");
  assert.equal(recordTestingInvestigation(ctx, "developer-1", run, "flake", 0.5), false);
  assert.equal(beliefs.signalTrust, afterInvestigation);
});

test("operational investigation and follow-up choices ignore latent check causes", () => {
  const investigate = underlyingCause => {
    const beliefs = createTestingBeliefState();
    const check = {
      checkId: "pr-1:r1:run5",
      conclusion: "failure",
      symptom: "assertion-failure",
      underlyingCause,
      investigationIds: [],
    };
    const ctx = { testing: { checkLog: [check], beliefs: new Map([["developer-1", beliefs]]) } };
    assert.equal(recordTestingInvestigation(ctx, "developer-1", { testingCheckId: check.checkId }), true);
    return {
      diagnosis: check.investigationOutcome,
      beliefs,
      nextAction: chooseTestingAction(beliefs, { checkFailed: true, symptom: check.symptom }),
    };
  };

  assert.deepEqual(investigate("genuine-defect"), investigate("flaky-test"));
  assert.equal(investigate("flaky-test").diagnosis, "code");
});

test("workflow flakes and modeled assertions retain distinct attempts across investigation, retry and restore", () => {
  const book = structuredClone(C.playbooks[0]);
  book.contributes.at(-1).rule.model = {
    version: 1, preferenceOffset: [[-1, 50], [1, 50]], startDelayMinutes: [[0, 50], [1, 50]],
    workMinutes: [[1, 50], [2, 50]], outcome: [["rerun", 99], ["blocked", 1]],
  };
  for (const flakePercent of [50, 0]) {
    const options = { step: 1 / 72, seed: 1, simulation: {
      setupMinutes: 0, manualMinutes: 0, meetings: [], focusMinutes: 1, flakePercent,
      testing: { initialAssets: [{ id: "suite", brokenAssertion: 1, flakiness: 0 }] },
      recovery: { policy: "classified" },
    } };
    const world = C.createWorld({
      ...C.emptyCity("sample/playbooks"), runs: [{ id: "ci", status: "success" }],
      pulls: [{ id: "p", author: "copilot", health: 100, work: { regions: ["x"] } }],
    }, options);
    world.playbooks.enable(C.playbooks[1], ["mona"]);
    world.playbooks.pin(book);
    for (let i = 0; i < 30; i++) world.step();
    assert.equal(world.resolve("p").checks, "failure");
    const saved = JSON.parse(JSON.stringify(saveOf(world)));
    const before = world.playbooks.testing();
    assert.equal(before.recentChecks[0].investigationHours, 0);
    const replay = hiddenCause => {
      const copy = structuredClone(saved);
      copy.playbooks.testing.checkLog[0].underlyingCause = hiddenCause;
      let w = C.createWorld(copy.data, options, { lots: copy.lots, playbookState: copy.playbooks });
      w.playbooks.enable(book, ["ducky"]);
      let restored = false;
      for (let i = 0; i < 160; i++) {
        w.step();
        if (restored) continue;
        const checkpoint = saveOf(w);
        const claim = checkpoint.playbooks.jobs.find(([, j]) => j.action === "investigate")?.[1];
        if (!claim) continue;
        assert.equal(claim.investigationSerial, before.recentChecks[0].serial);
        w = C.createWorld(checkpoint.data, options, { lots: checkpoint.lots, playbookState: checkpoint.playbooks });
        restored = true;
      }
      assert.ok(restored);
      assert.equal(w.resolve("p").checks, "failure");
      return w.playbooks.testing();
    };
    const after = replay("genuine-defect");
    assert.deepEqual(after, replay("broken-assertion"));
    const [first, retry] = after.recentChecks;
    assert.equal(first.investigationOutcome, flakePercent ? "flake" : "code");
    assert.ok(first.investigationHours > 0 && first.investigationConfidence < 1);
    assert.equal(first.investigationIds.length, 1);
    assert.notEqual(after.organization.meanSignalTrust, before.organization.meanSignalTrust);
    if (flakePercent) {
      assert.notEqual(first.checkId, retry.checkId);
      assert.equal(retry.previousRun, first.serial);
      assert.equal(retry.investigationHours, 0);
      assert.deepEqual(retry.failingAssetIds, ["suite"]);
    } else assert.equal(retry, undefined);
  }
});

test("concurrent failures pin causal check IDs and never learn from infrastructure or incomplete diagnoses", () => {
  const ctx = { config: { testing: testingSettings() }, seed: 11, now: 15, items: new Map(), roster: () => ["a"] };
  initializeTesting(ctx);
  const p = { kind: "pull", id: "p", key: "p", bugs: [], revision: 0 };
  ctx.items.set(p.id, p);
  p.failedRun = { serial: 1, incident: { kind: "runner" } };
  p.failedReadyRun = { serial: 2, trigger: "ready_for_review" };
  for (const run of [p.failedRun, p.failedReadyRun]) evaluateTestingOnPRCheck(ctx, p, run, false, "flake");
  for (let serial = 3; serial < 110; serial++) evaluateTestingOnPRCheck(ctx, p, { serial });
  initializeTesting(ctx, saveTesting(ctx.testing));
  const belief = ctx.testing.beliefs.get("a");
  const initial = belief.signalTrust;
  recordTestingTriageAndRepair(ctx, p, "a", 600, p.failedRun.testingCheckId, true);
  recordTestingTriageAndRepair(ctx, p, "a", 600, p.failedRun.testingCheckId, true);
  assert.equal(ctx.testing.stats.engineeringHours, 1 / 6);
  assert.ok(recordTestingInvestigation(ctx, "a", p.failedRun));
  assert.equal(belief.signalTrust, initial);
  assert.equal(belief.infrastructureFailuresObserved, 1);
  assert.equal(recordTestingInvestigation(ctx, "a", p.failedReadyRun, "unknown", 0), false);
  assert.equal(belief.signalTrust, initial);
  assert.equal(ctx.testing.checkLog.find(c => c.serial === 2).investigationHours, 0);
  assert.equal(diagnoseTestingFailure({ conclusion: "success", symptom: "assertion-failure" }), null);
});

test("human-only policies neither seed nor run automatic assets; effective review time changes recognition only", () => {
  for (const defaultStrategy of ["scripted-manual", "exploratory"]) {
    const ctx = { config: { testing: testingSettings({ defaultStrategy }) }, now: 0, items: new Map(), roster: () => [] };
    initializeTesting(ctx);
    const p = { id: "p", key: "p", kind: "pull", bugs: [{ id: "b", blocking: true }] };
    evaluateTestingOnPRCheck(ctx, p, { serial: 1 });
    assert.equal(ctx.testing.assets.length, 0);
    assert.equal(ctx.testing.checkLog.length, 0);
    assert.equal(ctx.testing.ledger.summary().testingCost, 0);
    assert.equal(p.bugs[0].found, undefined);
    const defect = createLatentDefect({ id: "d" });
    const outcome = effectiveReviewHours => evaluateConditionalDetection(defect, {
      strategy: defaultStrategy, availableTimeHours: 1, effectiveReviewHours,
    });
    assert.equal(outcome(0).pTrigger, outcome(1).pTrigger);
    assert.equal(outcome(0).pRecognizeGivenObserve, 0);
    assert.ok(outcome(1).pRecognizeGivenObserve > 0);
  }
});

test("secondary detection follows stable bug identity, retains overlapping evidence and credits only resolved defects", () => {
  const testing = testingSettings({ secondaryStrategies: ["property-based"], initialAssets: [
    { id: "primary", componentIds: ["other"], flakiness: 0 },
    { id: "secondary", strategy: "property-based", componentIds: ["core"], oracleQuality: 1, flakiness: 0 },
  ] });
  const ctx = { config: { testing }, seed: 7, now: 10, items: new Map(), roster: () => [] };
  initializeTesting(ctx);
  const p = { kind: "pull", id: "p", key: "p", regions: ["core"], revision: 0,
    bugs: Array.from({ length: 120 }, (_, id) => ({ id: String(id), units: 1, blocking: true, found: null })) };
  evaluateTestingOnPRCheck(ctx, p, { serial: 1 });
  const first = p.bugs.find(b => b.found);
  const d = ctx.testing.defects.get(p.key).find(d => d.id === `p:bug:${first.id}`);
  assert.deepEqual(d.discoveredBy, ["property-based"]);
  assert.equal(d.evidence[0].assetId, "secondary");
  assert.equal(d.evidence[0].revision, 0);
  assert.equal(d.evidence[0].defectId, d.id);
  assert.equal(d.evidence[0].actorId, "CI");
  assert.equal(ctx.testing.avoidedIncidentCost, 0);
  ctx.testing.assets[0].componentIds = ["core"];
  evaluateTestingOnPRCheck(ctx, p, { serial: 2, attempt: 1 });
  assert.ok(ctx.testing.defects.get(p.key).some(defect => defect.discoveredBy.length === 2));
  p.resolved = [{ ...first, resolved: true, resolvingRevision: 1 }];
  p.bugs = [{ id: "new", units: 1, blocking: true, found: null }, ...p.bugs.filter(b => b !== first).reverse()];
  p.revision++;
  produceTestingDefects(ctx, p);
  produceTestingDefects(ctx, p);
  assert.equal(ctx.testing.resolvedDefects.length, 1);
  assert.equal(ctx.testing.resolvedDefects[0].id, d.id);
  assert.equal(ctx.testing.defects.get(p.key)[0].id, "p:bug:new");
  const avoided = ctx.testing.avoidedIncidentCost;
  assert.ok(avoided > 0);
  applyMergeToTesting(ctx, p, true);
  const report = testingSnapshot(ctx, true);
  assert.equal(report.economics.avoidedIncidentCost, avoided);
  assert.equal(report.groundTruth.escapedDefects.length, p.bugs.length);
});

test("testing tracks bill one runtime workflow per attempt, and none without automated investment", () => {
  for (const options of [{ strategy: "hybrid", baseFlakinessPct: 30 }, { testingBudgetHours: 0 },
    { strategy: "exploratory", orgArchetype: "legacy" }, { strategy: "scripted-manual" }]) {
    const sim = testingSimulation(7, options);
    for (let week = 0; week < 4; week++) sim.advance();
    const state = sim.inspect(true);
    for (const t of state.accounting) {
      assert.equal(t.attempts, t.runs);
      assert.ok(Math.abs(t.costs.compute - t.runnerCost) < 1e-8);
      if (t.budgetScale && options.strategy === "hybrid") assert.ok(t.runs > 0 && t.costs.compute > 0);
      else assert.equal(t.runs + t.costs.compute + t.costs.environment + t.costs.implementation, 0);
    }
    const m = sim.measures();
    assert.equal(m.uniqueConfirmedDefects + m.escapedDefects, state.defects.length);
    assert.equal(m.uniqueConfirmedDefects, m.uniqueManualDiscoveries + m.uniqueAutomatedDiscoveries + m.overlappingDiscoveries);
    assert.ok(sim.inspect().checks.every(c => !("underlyingCause" in c)));
  }
});

test("exploratory review is accounted after another detector finds the defect without double-counting it", () => {
  const ctx = {
    seed: 33,
    now: 120,
    config: {
      developers: { "developer-1": { skills: { core: 75 } } },
      testing: { requirementsQuality: 0.7, exploratoryAllocation: 0.25, environmentFidelity: 0.85, maxActiveAssets: 48 },
    },
    org: { actors: new Map() },
    testing: {
      chargeSeq: 1,
      nextAssetSeq: 1,
      stats: { engineeringHours: 0, exploratoryHours: 0, manualHours: 0, documentationCapital: 0.45 },
      ledger: createTestingLedger(),
      defects: new Map(),
      beliefs: new Map([["developer-1", createTestingBeliefState()]]),
      exploratoryInsights: new Map(),
      assets: [],
      avoidedIncidentCost: 0,
    },
  };
  const pr = {
    id: "pr-1",
    key: "pr-1:head",
    kind: "pull",
    revision: 1,
    domain: "core",
    regions: ["core"],
    reviewers: [],
    bugs: [{ id: "bug-1", blocking: true, found: "review" }],
  };

  assert.equal(evaluateExploratoryReviewTesting(ctx, pr, "developer-1", 1800), false);
  assert.equal(ctx.testing.stats.exploratoryHours, 0.125);
  assert.ok(ctx.testing.ledger.summary().categories.manualExecution > 0);
  assert.ok(ctx.testing.stats.documentationCapital > 0.45);
  assert.equal(ctx.testing.avoidedIncidentCost, 0);
  assert.equal(pr.bugs[0].found, "review");
  assert.equal(ctx.testing.assets.length, 0);
});

test("agentic testing pipeline enforces the 4-stage funnel and models correlated implementation-test errors", () => {
  const authorBom = createAgentTestingBom("alpha");
  const sameCorr = computeAssumptionCorrelation(authorBom, authorBom, { separateAgents: false });
  const indepBom = createAgentTestingBom("beta");
  const indepCorr = computeAssumptionCorrelation(authorBom, indepBom, {
    separateAgents: true,
    differentModelFamilies: true,
    independentSpecifications: true,
    humanReview: true,
    humanReviewRigor: 0.85,
    propertyBasedValidation: true,
    historicalDefectReplay: true,
  });
  assert.ok(sameCorr > indepCorr + 0.45);

  let sharedAccepted = 0;
  let sharedCorrelated = 0;
  let indepAccepted = 0;
  let indepCorrelated = 0;

  for (let i = 0; i < 80; i++) {
    const shared = runAgenticTestPipeline({
      seed: 137,
      candidateId: `shared-${i}`,
      tick: i,
      authorAssumptionFault: true,
      authorBom,
      testBom: authorBom,
      independence: { separateAgents: false, humanReview: false },
    });
    if (shared.accepted) {
      sharedAccepted++;
      if (shared.asset.encodesIncorrectBehavior) sharedCorrelated++;
    }

    const independent = runAgenticTestPipeline({
      seed: 137,
      candidateId: `indep-${i}`,
      tick: i,
      authorAssumptionFault: true,
      authorBom,
      testBom: indepBom,
      independence: {
        separateAgents: true,
        differentModelFamilies: true,
        independentSpecifications: true,
        humanReview: true,
        humanReviewRigor: 0.85,
        propertyBasedValidation: true,
        historicalDefectReplay: true,
      },
    });
    if (independent.accepted) {
      indepAccepted++;
      if (independent.asset.encodesIncorrectBehavior) indepCorrelated++;
    }
  }

  assert.ok(sharedAccepted > 0 && sharedAccepted < 80, "4-stage funnel should filter candidates");
  assert.ok(indepAccepted > 0 && indepAccepted < 80);
  const sharedRate = sharedCorrelated / sharedAccepted;
  const indepRate = indepCorrelated / indepAccepted;
  assert.ok(sharedRate > indepRate, `expected shared correlated rate (${sharedRate}) > independent (${indepRate})`);
});

test("town checks use the configured suite, seeded defect mix and runner and incident prices", () => {
  const testing = testingSettings({
    defaultStrategy: "property-based", runnerCostPerMinute: 2, incidentRemediationCost: 100,
  });
  const ctx = { config: { testing }, seed: "checks", now: 0, items: new Map(), roster: () => [] };
  initializeTesting(ctx);
  assert.equal(ctx.testing.assets[0].strategy.name, "property-based");
  const pull = {
    kind: "pull", key: "pull:1", id: 1, revision: 0,
    bugs: Array.from({ length: 20 }, (_, id) => ({ id, units: 1, blocking: true })),
  };
  evaluateTestingOnPRCheck(ctx, pull, { seconds: 60 });
  const defects = ctx.testing.defects.get(pull.key);
  assert.ok(new Set(defects.map(d => d.discoverability.category)).size > 1);
  const missed = defects.filter(d => d.status === "latent").length;
  assert.ok(missed > 0);
  applyMergeToTesting(ctx, pull, true);
  const { categories } = ctx.testing.ledger.summary();
  assert.equal(categories.compute, 2);
  // Merging without a repair leaves even confirmed defects in production.
  assert.equal(categories.incidentRemediation, pull.bugs.length * (60 + 0.8 * 140));
});

test("town simulation and Clover diagnostics preserve strict epistemic boundary between player view and ground truth", () => {
  const options = {
    step: 1 / 72,
    seed: "testing-epistemic",
    simulation: {
      setupMinutes: 0,
      manualMinutes: 0,
      meetings: [],
      focusMinutes: 1,
      testing: { defaultStrategy: "traditional-ci" },
    },
  };
  const world = C.createWorld(C.emptyCity("sample/testing"), options);
  for (let step = 0; step < 24; step++) world.step();

  const publicTesting = world.playbooks.testing(false);
  const truthTesting = world.playbooks.testing(true);

  assert.equal("groundTruth" in publicTesting, false);
  assert.equal(
    publicTesting.confirmedDefects.some(d => d.status === "latent" || d.status === "suspected"),
    false,
  );
  assert.equal(
    publicTesting.recentChecks.some(c => "underlyingCause" in c),
    false,
  );
  assert.ok("groundTruth" in truthTesting);
  assert.equal(typeof truthTesting.groundTruth.latentDefectCount, "number");

  // Player interventions mutate testing configuration cleanly and round-trip through save/load.
  assert.equal(world.playbooks.testingIntervene("invest-strategy", { strategy: "property-based" }), true);
  assert.equal(world.playbooks.testingIntervene("set-release-pressure", { releasePressure: 0.72 }), true);
  assert.equal(world.playbooks.testingIntervene("run-exploratory-session", { hours: 2.5 }), true);

  const saved = JSON.parse(JSON.stringify(saveOf(world)));
  const restored = C.createWorld(saved.data, options, { lots: saved.lots, playbookState: saved.playbooks });
  assert.equal(restored.playbooks.testing(false).releasePressure, 0.72);
  assert.equal(restored.playbooks.testing(false).assets.activeCount, world.playbooks.testing(false).assets.activeCount);
  assert.deepEqual(restored.playbooks.testing(false).economics, world.playbooks.testing(false).economics);

  // Clover sanitizer strips injected ground-truth fields and answers all 6 starter prompts.
  const poisonedState = {
    ...truthTesting,
    defects: [
      { id: "secret-latent-bug", status: "latent", severity: 0.99, componentId: "vault" },
      { id: "known-escaped-bug", status: "escaped", severity: 0.7, componentId: "checkout" },
    ],
  };
  const sanitized = sanitizeTestingState(poisonedState);
  assert.equal(sanitized.confirmedDefects.some(d => d.id === "secret-latent-bug"), false);
  assert.equal(sanitized.confirmedDefects.some(d => d.id === "known-escaped-bug"), true);

  for (const starter of TESTING_STARTER_PROMPTS) {
    const diag = diagnoseTestingQuestion(starter.prompt, poisonedState);
    assert.ok(diag, `expected diagnosis for: ${starter.prompt}`);
    assert.equal(diag.studyId, starter.studyId);
    assert.equal(diag.answer.includes("secret-latent-bug"), false);
    assert.ok(answerTestingQuestion(starter.prompt, poisonedState).includes(`/studies run ${starter.studyId}`));
    const routed = routeTestingStudy(starter.prompt);
    assert.ok(routed, `expected study route for: ${starter.prompt}`);
  }
  assert.equal(TESTING_STUDIES.length, 7);
});

test("Studies A-G, 5-objective Pareto frontier, forecast specification, and campaign gameplay execute reproducibly", async () => {
  const storageDir = await mkdtemp(join(tmpdir(), "repotown-testing-studies-"));
  try {
    const service = createStudiesService({ cwd: storageDir });
    const listed = await service.list({ query: "testing-", limit: 50 });
    const listedIds = new Set(listed.studies.map(s => s.id));
    for (const id of TESTING_STUDY_IDS) {
      assert.ok(listedIds.has(id), `missing study ${id} in catalog`);
      const desc = await service.describe(id);
      assert.equal(desc.id, id);
      assert.ok(desc.arms.count >= 6);
      if (id === "testing-agent-independence") {
        const [review, agent] = desc.treatmentAudit.comparisons;
        assert.deepEqual(review.factors, ["humanAssertionReviewPct"]);
        assert.equal(review.confounded, false);
        assert.deepEqual(agent.factors, ["sameAgentForTests", "humanAssertionReviewPct"]);
        assert.equal(agent.confounded, true);
      }
      const schema = await service.schema(id);
      assert.equal(schema.$schema, "https://json-schema.org/draft/2020-12/schema");
      const plan = await service.plan(id, { seeds: [7, 19], steps: 4 });
      assert.ok(plan.trials.totalTrials >= 12);
    }

    // Run reproducible 2-seed verification on Study A and confirm identical deterministic replay.
    const runA = await service.run("testing-strategy-comparison", { seeds: [7, 19], steps: 5, jobs: 2 });
    const runB = await service.run("testing-strategy-comparison", { seeds: [7, 19], steps: 5, jobs: 2 });
    assert.equal(runA.status, "completed");
    assert.equal(runB.status, "completed");
    const resultsA = await service.results(runA.runId);
    const resultsB = await service.results(runB.runId);
    assert.deepEqual(resultsA.arms, resultsB.arms);

    // Verify 5-objective Pareto frontier discovery without single-score collapse.
    const paretoFrontier = discoverTestingParetoFrontier({
      seeds: [7, 19],
      weeks: 6,
    });
    assert.ok(paretoFrontier.length >= 2, "expected multiple trade-off allocations on the 5-objective Pareto frontier");
    for (const point of paretoFrontier) {
      assert.ok("productionQuality" in point.metrics);
      assert.ok("totalCost" in point.metrics);
      assert.ok("deliveredFeatures" in point.metrics);
      assert.ok("humanWorkloadHours" in point.metrics);
      assert.ok("operationalRisk" in point.metrics);
    }

    // Verify Monte Carlo forecast specification on testing-adaptive-allocation.
    const forecastSpec = JSON.parse(
      readFileSync(new URL("../public/forecast/testing-allocation.json", import.meta.url), "utf8"),
    );
    const fastSpec = {
      ...forecastSpec,
      horizons: [4, 6],
      sampling: { ...forecastSpec.sampling, blocks: 2, maxTrials: 24 },
    };
    const evaluate = await studyEvaluator(fastSpec, run);
    const forecastReport = await forecast(fastSpec, evaluate, { source: "test", jobs: 2 });
    assert.ok("greeks" in forecastReport);
    assert.equal(forecastReport.blocks.length, 2);
    assert.equal(forecastReport.greeks.length, fastSpec.sensitivities.length);

    // Verify configurable campaign gameplay definition (`testing-effectiveness`).
    const catalog = JSON.parse(
      readFileSync(new URL("../src/engine/gameplay.contributes.json", import.meta.url), "utf8"),
    );
    const games = defineGames(catalog);
    assert.ok(games.find(g => g.id === "testing-effectiveness"), "expected testing-effectiveness campaign game");
    const entry = catalog.contributes.find(c => c.id === "testing-effectiveness");
    const session = createGameplay(7, { definition: JSON.stringify(entry) });
    const view = session.snapshot();
    assert.equal(view.game.id, "testing-effectiveness");
    assert.equal(view.game.chapters.length, 3);
  } finally {
    await rm(storageDir, { recursive: true, force: true });
  }
});

test("a censored automation horizon is neither a negative week nor a successful calibration", () => {
  const target = EMPIRICAL_CALIBRATION_TARGETS.find(t => t.metric === "breakEven");
  const config = { ...target.config, testingBudgetHours: 0 };
  const report = evaluateEmpiricalCalibration({
    seeds: [1], targets: [{ ...target, config }],
  });
  assert.equal(report.evaluations[0].simulatedMean, null);
  assert.equal(report.evaluations[0].missingOrCensored, 1);
  assert.deepEqual(report.failedTargets, [target.id]);
});

test("scientific validation reports synthetic scenario mismatches, history matching, sensitivity and held-out directions", () => {
  assert.equal(EPISTEMIC_CATEGORIES.length, 4);
  assert.equal(REFERENCE_PATTERNS.length, 7);
  assert.ok(EMPIRICAL_CALIBRATION_TARGETS.length >= 5);

  const evidenceCatalog = JSON.parse(
    readFileSync(new URL("../spec/empirical/testing-evidence.json", import.meta.url), "utf8"),
  );
  const report = runTestingValidationSuite({ evidenceCatalog });

  assert.equal(report.patterns.passedCount + report.patterns.failedPatterns.length, 7);
  assert.equal(report.calibration.independentEvidence, false);
  assert.ok(report.calibration.evaluations.every(e => e.denominator && e.limitation && e.transformation &&
    ["transferred", "synthetic"].includes(e.evidenceClass)));
  assert.ok(report.historyMatching.nroyCount > 0);
  assert.ok(Object.keys(report.sensitivity.indices).length >= 5);
  assert.ok(Array.isArray(report.sensitivity.identifiability.collinearPairs));
  assert.equal(report.heldOutInterventions.independentEvidence, false);
  assert.equal(report.heldOutInterventions.allDirectionsReplicated,
    report.heldOutInterventions.results.every(r => r.directionMatched));
  assert.equal(report.catalogCheck.valid, true);
  evidenceCatalog.scenarioChecks["alshahwan-2024-candidate-funnel"].evidenceClass = "direct";
  assert.equal(verifyEvidenceCatalog(evidenceCatalog).valid, false);
  assert.ok(report.limitations.length >= 4);
});
