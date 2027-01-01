// Pre-execution resource planning, budget estimation, historical run calibration,
// host compute vs simulated enterprise cost separation, and sequential allocation hints (#576).
import { availableParallelism } from "node:os";
import { METRIC_DEPENDENCY_GRAPH_VERSION, studyDefinitionFingerprint } from "./provenance.mjs";

export const FIDELITY_SELECTION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["question", "requiredOutcomes", "population", "intervention", "observationHorizon", "resolution", "accuracy"],
  properties: {
    question: { type: "string", minLength: 1, pattern: "\\S" },
    requiredOutcomes: { type: "array", minItems: 1, items: { type: "string", minLength: 1, pattern: "\\S" } },
    population: { type: "string", minLength: 1, pattern: "\\S" },
    intervention: { type: "string", minLength: 1, pattern: "\\S" },
    observationHorizon: { type: "string", minLength: 1, pattern: "\\S" },
    resolution: { type: "string", minLength: 1, pattern: "\\S", description: 'Requested resolution, or "recommended".' },
    accuracy: { type: "string", minLength: 1, pattern: "\\S", description: "Required accuracy or tolerance, including units and context." },
    candidates: {
      type: "array", maxItems: 16, uniqueItems: true,
      items: { type: "string", pattern: "^[A-Za-z0-9][A-Za-z0-9-]{0,95}$" },
    },
  },
};

/**
 * Current catalog profiles are descriptive, not validated applicability or accuracy claims.
 * @param {Record<string, any>} request
 * @param {Array<Record<string, any>>} definitions
 */
export function assessFidelitySelection(request, definitions) {
  return {
    status: "abstain",
    selected: null,
    request,
    costRanking: { status: "not-performed", reason: "No candidate has established scientific applicability." },
    rejected: definitions.map(definition => ({
      studyId: definition.id,
      templateId: definition.template,
      profileBasis: definition.fidelityProfile?.basis ?? null,
      reasons: [
        { code: "applicability-unknown", message: "This planner has not established applicability to the requested question, outcomes, population and intervention." },
        { code: "validated-range-unknown", message: "This planner has not established a validated range for the requested intervention and observation horizon." },
        { code: "resolution-unknown", message: "This planner has not established the requested or recommended resolution." },
        { code: "accuracy-unknown", message: "This planner has not established that the requested accuracy or tolerance is met." },
      ],
    })),
  };
}

/**
 * Build a comprehensive pre-execution plan & resource estimate for a resolved study.
 * Never fabricates duration numbers when no historical calibration runs exist (`estimatedMs: "unknown"`).
 * @param {NonNullable<Awaited<ReturnType<import("./definitions.mjs").validateAndResolveStudy>>["resolved"]>} resolved
 * @param {{
 *   jobs?: number,
 *   budget?: Record<string, any>,
 *   historicalRuns?: Array<Record<string, any>>
 * }} [options]
 */
export function buildStudyExecutionPlan(resolved, options = {}) {
  const { definition, design, trialsPlan } = resolved;
  const cpuParallelism = availableParallelism();
  const budget = {
    ...(resolved.budget ?? {}),
    ...(options.budget ?? {}),
  };

  const requestedJobs = options.jobs !== undefined && Number.isFinite(Number(options.jobs))
    ? Math.max(1, Math.floor(Number(options.jobs)))
    : cpuParallelism;
  const maxWorkersCap = typeof budget.maxWorkers === "number" && budget.maxWorkers >= 1
    ? Math.floor(budget.maxWorkers)
    : requestedJobs;
  const totalTrials = trialsPlan.length;
  const effectiveJobs = Math.max(1, Math.min(requestedJobs, maxWorkersCap, Math.max(1, totalTrials)));

  const definitionSha256 = studyDefinitionFingerprint({
    templateId: definition.template,
    studyId: definition.id,
    gameplay: definition.gameplay,
    workTransitions: definition.workTransitions,
    measurementVersion: definition.version ?? 1,
    model: design.model,
    steps: design.steps,
    batchSteps: design.batchSteps ?? design.steps,
    seeds: design.seeds,
    arms: design.arms,
    question: definition.question,
    interpretation: definition.interpretation ?? null,
    metrics: definition.metrics?.items ?? [],
    metricDependencyGraphVersion: METRIC_DEPENDENCY_GRAPH_VERSION,
    limitationDeclarationsKnown: Array.isArray(definition.limitations),
    factorial: definition.factorial ?? null,
    limitations: definition.limitations ?? [],
  });

  // Check historical persisted runs for exact cached measurements and duration calibration
  const history = options.historicalRuns ?? [];
  const exactCachedRun = history.find(
    r => r.status === "completed" && r.definitionSha256 === definitionSha256,
  );
  const cachedMeasurements = exactCachedRun
    ? (exactCachedRun.progress?.completedTrials ?? totalTrials)
    : 0;

  const templateCompletedRuns = history.filter(
    r => r.templateId === definition.template && r.status === "completed" &&
      typeof r.elapsedMs === "number" && r.elapsedMs > 0 &&
      (r.progress?.completedTrials ?? 0) > 0,
  );

  /** @type {number | "unknown"} */
  let estimatedMs = "unknown";
  /** @type {number | "unknown"} */
  let perTrialStepMs = "unknown";
  let durationCalibrated = false;
  let calibrationBasis = "uncalibrated (no prior completed local runs for this template)";

  if (templateCompletedRuns.length > 0) {
    let weightedMs = 0;
    let totalStepsExecuted = 0;
    for (const run of templateCompletedRuns) {
      const completed = run.progress?.completedTrials ?? 1;
      const stepsPerTrial = run.steps ?? design.steps;
      const workerScale = Math.max(1, Math.min(completed, run.effectiveJobs ?? 1));
      weightedMs += run.elapsedMs * workerScale;
      totalStepsExecuted += completed * stepsPerTrial;
    }
    if (totalStepsExecuted > 0) {
      perTrialStepMs = weightedMs / totalStepsExecuted;
      const waves = Math.ceil(totalTrials / effectiveJobs);
      estimatedMs = Math.max(1, Math.round(waves * design.steps * perTrialStepMs));
      durationCalibrated = true;
      calibrationBasis = `calibrated from ${templateCompletedRuns.length} completed local run(s) of "${definition.template}"`;
    }
  }

  const perWorkerMb = definition.template === "dummy" ? 24 : 64;
  const estimatedMemoryMb = 48 + effectiveJobs * perWorkerMb;
  const metricCount = definition.metrics.items.length;
  const bytesPerTrialRecord = 220 + metricCount * 28;
  const estimatedArtifactBytes = 4096 + totalTrials * (bytesPerTrialRecord * 2 + 320);

  const totalStepIterations = totalTrials * design.steps;
  const tracksSimulatedCredits = definition.metrics.items.some(m => m.name === "credits" || m.name === "spent");

  /** @type {string[]} */
  const budgetViolations = [];
  if (typeof budget.maxTrials === "number" && totalTrials > budget.maxTrials) {
    budgetViolations.push(`Planned trials (${totalTrials}) exceed budget.maxTrials (${budget.maxTrials}).`);
  }
  if (typeof budget.maxIterations === "number" && totalStepIterations > budget.maxIterations) {
    budgetViolations.push(`Planned step iterations (${totalStepIterations}) exceed budget.maxIterations (${budget.maxIterations}).`);
  }
  if (durationCalibrated && typeof estimatedMs === "number" && typeof budget.budgetSeconds === "number" && estimatedMs > budget.budgetSeconds * 1000) {
    budgetViolations.push(`Calibrated estimated duration (${(estimatedMs / 1000).toFixed(2)}s) exceeds budget.budgetSeconds (${budget.budgetSeconds}s).`);
  }

  // Sequential design allocation hint (#576) when budget is constrained or screening multiple arms
  const armNames = Object.keys(design.arms);
  const referenceArm = definition.arms.referenceArm;
  const isConstrained = budgetViolations.length > 0 ||
    typeof budget.maxTrials === "number" ||
    typeof budget.budgetSeconds === "number" ||
    typeof budget.researchBudget === "number";

  let sequentialAllocationHint = null;
  if (definition.gameplay?.family) {
    sequentialAllocationHint = {
      reference: "#576",
      applicable: false,
      strategy: "preserve-matched-scenarios",
      summary: "Keep all policies on the same seeds within each scenario. Do not prune on held-out results.",
    };
  } else if (definition.template === "agent-adoption-verification" && armNames.length === 1) {
    sequentialAllocationHint = {
      reference: "#576",
      applicable: false,
      strategy: "diagnostic-single-arm",
      summary: "A single arm is diagnostic only; it cannot estimate factorial contrasts or interactions.",
    };
  } else if (definition.factorial || definition.template === "agent-adoption-verification") {
    sequentialAllocationHint = {
      reference: "#576",
      applicable: false,
      strategy: "preserve-complete-factorial",
      summary: "Keep every factor combination on matched seeds; pruning arms breaks estimability of factorial main effects and interactions.",
    };
  } else if (isConstrained || (armNames.length > 2 && design.seeds.length >= 4)) {
    const capTrials = typeof budget.maxTrials === "number"
      ? Math.max(armNames.length, Math.floor(budget.maxTrials))
      : totalTrials;
    const stage1Budget = Math.max(armNames.length * 2, Math.floor(capTrials * 0.4));
    const pilotSeedCount = Math.max(1, Math.min(design.seeds.length, Math.floor(stage1Budget / Math.max(1, armNames.length))));
    const pilotSeeds = design.seeds.slice(0, pilotSeedCount);
    const remainingSeeds = design.seeds.slice(pilotSeedCount);
    sequentialAllocationHint = {
      reference: "#576",
      applicable: true,
      strategy: "two-stage-matched-screening",
      summary: armNames.length > 2
        ? `Screen all ${armNames.length} arms on ${pilotSeeds.length} matched pilot seed(s) (${pilotSeeds.join(",")}), prune dominated candidates relative to "${referenceArm}", and allocate remaining budget across ${remainingSeeds.length} fresh confirmation seed(s).`
        : `Run ${pilotSeeds.length} matched pilot seed(s) (${pilotSeeds.join(",")}) first to calibrate variance and per-trial runtime before committing remaining budget (${remainingSeeds.length} held-out seed(s)).`,
      stage1Pilot: {
        arms: armNames,
        referenceArm,
        seeds: pilotSeeds,
        trials: armNames.length * pilotSeeds.length,
      },
      stage2Confirmation: {
        maxRetainedCandidateArms: Math.min(2, Math.max(1, armNames.length - 1)),
        referenceArm,
        reservedSeeds: remainingSeeds,
      },
    };
  }

  return {
    studyId: definition.id,
    templateId: definition.template,
    title: definition.title,
    ...(definition.fidelityProfile ? { fidelityProfile: definition.fidelityProfile } : {}),
    ...(definition.limitations?.length ? { limitations: definition.limitations } : {}),
    definitionSha256,
    arms: {
      count: armNames.length,
      referenceArm,
      names: armNames,
      parameterCombinations: design.arms,
    },
    population: {
      unitOfReplication: definition.population.unitOfReplication,
      seedCount: design.seeds.length,
      seeds: [...design.seeds],
      replicationsPerArm: design.seeds.length,
    },
    trials: {
      totalTrials,
      cachedMeasurements,
      cachedRunId: exactCachedRun?.runId ?? null,
      uncachedTrials: exactCachedRun ? 0 : totalTrials,
      ordering: "arm-then-seed",
      preview: trialsPlan.slice(0, 8).map(t => ({
        trialIndex: t.trialIndex,
        trialId: t.trialId,
        arm: t.arm,
        seed: t.seed,
        steps: t.steps,
      })),
    },
    horizon: {
      steps: design.steps,
      maxSteps: definition.design.maxSteps,
      batchSteps: design.batchSteps,
      dt: definition.model.dt,
      totalStepIterations,
    },
    execution: {
      requestedJobs,
      effectiveJobs,
      availableParallelism: cpuParallelism,
      workerIsolation: "node:worker_threads",
      deterministic: definition.model.deterministic,
    },
    estimates: {
      duration: {
        calibrated: durationCalibrated,
        estimatedMs,
        perTrialStepMs,
        basis: calibrationBasis,
      },
      memory: {
        estimatedPeakMb: estimatedMemoryMb,
        perWorkerMb,
      },
      artifacts: {
        estimatedBytes: estimatedArtifactBytes,
        files: [
          "manifest.json",
          "state.json",
          "events.jsonl",
          "logs.jsonl",
          "trials.jsonl",
          "results.json",
          "checkpoints/",
        ],
      },
    },
    externalInference: {
      required: false,
      estimatedCalls: 0,
      maxInferenceCalls: budget.maxInferenceCalls ?? 0,
      note: "RepoTown statistical simulation studies execute deterministically in local worker threads without external LLM or cloud inference calls.",
    },
    costSeparation: {
      computationalBudget: {
        kind: "host-execution",
        budgetSeconds: budget.budgetSeconds ?? null,
        maxTrials: budget.maxTrials ?? null,
        maxWorkers: effectiveJobs,
        maxIterations: budget.maxIterations ?? null,
        researchBudget: budget.researchBudget ?? null,
        maxInferenceCalls: budget.maxInferenceCalls ?? 0,
      },
      simulatedEnterpriseCost: {
        kind: "in-simulation-model-quantity",
        tracksSimulatedAiCredits: tracksSimulatedCredits,
        maxSimulatedAiCredits: budget.maxAiCredits ?? null,
        note: "Simulated AI credits, runner hours, and payroll dollars exist strictly inside the synthetic town and never consume real billing or API credits.",
      },
    },
    budgetCheck: {
      withinBudget: budgetViolations.length === 0,
      violations: budgetViolations,
    },
    sequentialAllocationHint,
  };
}
