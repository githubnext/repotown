import town from "../../engine/modules/index.js";
import { attemptDeveloperProbe, recordIndependentAssessment, retainDeveloperPractice } from "../../engine/modules/developer-model.js";
import { observeTownStudyCommon } from "../../engine/modules/playbooks/study-observations.js";
import { advanceTrust, aiTrustTown, arrivals, authors, trustObservation } from "./ai-trust-town.js";

const day = 86400;
const sum = (rows, key) => rows.reduce((n, row) => n + row[key], 0);
const mean = (rows, key) => sum(rows, key) / rows.length;

function launch({ data, game, playbooks }) {
  const world = town.createWorld(data, game);
  for (const { manifest, developers } of playbooks)
    world.playbooks.enable(town.playbooks.find(book => book.id === manifest), developers);
  return world;
}

function snapshot(world) {
  const observed = trustObservation(world);
  const common = observeTownStudyCommon(world, { authorIds: authors });
  const actors = common.employedActors;
  const supervisors = actors.filter(a => authors.includes(a.id)).map(a => ({ id: a.id, ...a.supervision }));
  const hr = common.humanReconciliation;
  const qr = common.reviewQueueReconciliation;
  const obl = qr.obligations;
  return {
    merges: common.merges, cleanMerges: common.cleanMerges, defectiveMerges: common.defectiveMerges,
    trust: observed.trust,
    escapedSeverity: world.playbooks.save().organization.escapedSeverity ?? 0,
    openPulls: common.openPulls, unfinishedDemand: common.unfinishedDemand,
    backlog: observed.backlog, cognitiveParticipation: observed.cognitiveParticipation,
    humanHours: sum(actors.map(a => a.supervision), "humanEngineeringHours"),
    reviewHours: common.reviewHours,
    steeringHours: common.steeringHours,
    agentHours: sum(supervisors, "agentExecutionHours"),
    inferenceCost: common.inferenceCost,
    delegations: sum(supervisors, "completedSessions") + sum(supervisors, "abandonedSessions") +
      sum(supervisors, "activeAgentSessions") + sum(supervisors, "waitingSessions"),
    verified: observed.verified, completedSessions: sum(supervisors, "completedSessions"),
    supervisionLoad: mean(supervisors, "timeWeightedMeanLoad"), peakLoad: Math.max(...supervisors.map(s => s.peakLoad)),
    overloadFraction: mean(supervisors, "overloadFraction"),
    exposedSupervisors: supervisors.filter(s => s.overloadSeconds > 0).length,
    unattendedSessionHours: sum(supervisors, "unattendedSessionHours"),
    reconstructionHours: sum(supervisors, "reconstructionHours"),
    verificationBacklog: sum(supervisors, "verificationBacklog"), supervisors,
    reviewRequests: common.reviewRequests,
    pendingReviewRequests: common.pendingReviewRequests,
    reviewEvents: common.reviewEvents,
    scheduledAuthorHours: hr?.scheduledAuthorHours ?? 0,
    scheduledReviewerHours: hr?.scheduledReviewerHours ?? 0,
    implementationHours: hr?.implementationHours ?? 0,
    delegationHours: hr?.delegationHours ?? 0,
    supervisionHours: hr?.supervisionHours ?? 0,
    reviewOccupationHours: hr?.reviewOccupationHours ?? 0,
    productiveReviewHours: hr?.productiveReviewHours ?? 0,
    repairHours: hr?.repairHours ?? 0,
    productionHours: hr?.productionHours ?? 0,
    contextReconstructionHours: hr?.contextReconstructionHours ?? 0,
    otherOccupiedHours: hr?.otherOccupiedHours ?? 0,
    blockedHours: hr?.blockedHours ?? 0,
    idleHours: hr?.idleHours ?? 0,
    reusableCapacityHours: hr?.reusableCapacityHours ?? 0,
    accountingResidualHours: hr?.accountingResidualHours ?? 0,
    obligationStart: obl.start,
    obligationArrived: obl.arrived,
    obligationCompleted: obl.completed,
    obligationWithdrawn: obl.withdrawn,
    obligationSuperseded: obl.superseded,
    obligationEnd: obl.end,
    obligationResidual: obl.residual,
    unattributedObligations: qr.unattributedObligations,
    reviewWaitingHours: qr.reviewWaitingHours,
    reviewObligationWaitingHours: qr.reviewObligationWaitingHours,
    reviewInspectionHours: qr.reviewInspectionHours,
    humanReconciliation: hr,
    reviewQueueReconciliation: qr,
    reviewLedger: common.reviewLedger,
  };
}

// Start from an empty, identically staffed town, not the training queues.
// Each test has its own copy; neither practice nor feedback enters another test.
export function assessmentTown(seed, config, training, delayDays = 0, transfer = false) {
  const scenario = aiTrustTown(seed, { ...config, policy: "open", adopters: 0, interactionStrategy: "manual" });
  scenario.data.issues = [];
  if (transfer) {
    // The held-out UI domain never occurs in training. Match baseline skill
    // to a known domain rather than silently making these tasks ineligible.
    for (const person of Object.values(scenario.game.simulation.developers)) person.skills.ui = person.skills.api;
  }
  const fresh = launch(scenario);
  const playbookState = fresh.playbooks.save();
  for (const actor of playbookState.organization.actors) {
    if (!authors.includes(actor.id)) continue;
    const source = structuredClone(training.organization.actors.find(a => a.id === actor.id).developerProfile);
    retainDeveloperPractice(source, training.now + delayDays * day);
    actor.developerProfile.capabilities = source.capabilities;
    actor.developerProfile.learningAlternative = "neutral";
    actor.developerProfile.forgettingRateDaily = 0;
  }
  const world = town.createWorld(scenario.data, scenario.game, { playbookState });
  const state = town.toState(world.model);
  const form = transfer ? "transfer" : "assessment";
  state.issues = arrivals(`${config.workloadSeed ?? seed}:${form}`, 0, 1).map((issue, i) => ({
    ...issue, id: `${form}-${i}`, title: `Update ${form} component ${i}`,
    work: { ...issue.work, ...(transfer && { domain: "ui" }), regions: [`${form}-component-${i}`] },
  }));
  world.update(state);
  return world;
}

export function scoreAssessment({ task, response = null, component = null, submitted = false, merged = false }) {
  switch (task) {
    case "independent-implementation":
    case "unfamiliar-code-modification":
    case "delayed-retention":
      return Number(submitted && merged);
    case "regression-diagnosis":
      return Number(!!component && response?.component === component && response?.finding === "regression");
    case "change-explanation":
    case "incorrect-patch-review":
      return Number(!!component && response?.component === component && response?.finding === "functional-logic");
    default: throw new Error(`Unknown assessment: ${task}`);
  }
}

function assessmentResults(training, worlds, seed) {
  const subjects = training.organization.actors.filter(a => authors.includes(a.id));
  const scores = [];
  const submissions = worlds.map(world => world.model.entities.filter(e => e.kind === "pull"));
  for (const actor of subjects) {
    const profile = structuredClone(actor.developerProfile);
    const row = { id: actor.id };
    const record = (task, result, elapsedSeconds) => {
      const score = scoreAssessment({ task, ...result });
      recordIndependentAssessment(profile, {
        id: `held-out:${seed}:${task}`, task, at: training.now + elapsedSeconds, assistance: false, score,
      });
      return score;
    };
    for (const task of ["regression-diagnosis", "change-explanation", "incorrect-patch-review"]) {
      const component = `probe-${actor.id}-${task}`;
      const { response, hours } = attemptDeveloperProbe(actor.developerProfile, { task, component, seed, at: training.now });
      row[task] = record(task, { component, response }, hours * 3600);
    }
    for (const [task, index] of [["independent-implementation", 0], ["unfamiliar-code-modification", 2], ["delayed-retention", 1]]) {
      const pull = submissions[index].find(p => p.work?.authorId === actor.id);
      row[task] = record(task, { submitted: !!pull, merged: pull?.state === "merged" }, (index === 1 ? 31 : 3) * day);
    }
    row.confidenceError = profile.beliefs.personalConfidence - row["independent-implementation"];
    row.assessments = profile.assessments;
    scores.push(row);
  }
  const immediate = worlds[0];
  const { stats } = immediate.playbooks.snapshot();
  return {
    heldOutSubmittedPullRequests: stats.submissions, heldOutMergedPulls: stats.merges,
    heldOutOpenIssues: immediate.model.entities.filter(e => e.kind === "issue" && e.state === "open").length,
    heldOutHumanActivityHours: snapshot(immediate).humanHours,
    heldOutCognitiveParticipation: trustObservation(immediate).cognitiveParticipation,
    independentPerformance: mean(scores, "independent-implementation"), delayedRetention: mean(scores, "delayed-retention"),
    transferPerformance: mean(scores, "unfamiliar-code-modification"), diagnosisRate: mean(scores, "regression-diagnosis"),
    explanationRate: mean(scores, "change-explanation"), recognitionRate: mean(scores, "incorrect-patch-review"),
    confidenceCalibration: mean(scores, "confidenceError"), scores,
  };
}

export function developerTrial(seed, config, assess) {
  const steps = assess ? 3 : 4;
  const horizon = config.horizonDays ?? steps;
  if (!Number.isInteger(horizon) || horizon < steps || horizon > 364) throw new Error("Invalid developer study horizon");
  if (!config.developerModel) throw new Error("Developer studies require developerModel");
  const world = launch(aiTrustTown(seed, config));
  let elapsed = 0, step = 0, training, worlds;
  const trajectory = [];
  return {
    advance() {
      if (step < steps) {
        const cutoff = Math.floor((step + 1) * horizon / steps);
        while (elapsed < cutoff) {
          // For extended observation use matched weekly bursts, not an
          // ever-growing intake beyond the town's live entity limit.
          advanceTrust(town, world, seed, config, elapsed, undefined,
            elapsed < 7 && !config.fixedArrivals && !config.stopArrivals ? {} :
              { addDemand: !config.fixedArrivals && !config.stopArrivals && elapsed % 7 === 0, load: 1 });
          elapsed++;
        }
        if (assess) {
          training = world.playbooks.save();
          const profiles = training.organization.actors.filter(a => authors.includes(a.id)).map(a => a.developerProfile);
          for (const profile of profiles) retainDeveloperPractice(profile, training.now);
          trajectory.push({ day: elapsed, implementation: mean(profiles.map(p => p.capabilities), "implementation"),
            verification: mean(profiles.map(p => p.capabilities), "verification") });
        }
      } else if (assess) {
        worlds ??= [assessmentTown(seed, config, training), assessmentTown(seed, config, training, 28),
          assessmentTown(seed, config, training, 0, true)];
        for (const w of worlds) advanceTrust(town, w, seed, config, step - steps, undefined, { addDemand: false });
      }
      step++;
    },
    observe() {
      const metrics = { ...snapshot(world), observedDays: elapsed };
      if (assess && trajectory.length) Object.assign(metrics, { trajectory,
        latentImplementation: trajectory.at(-1).implementation, latentVerification: trajectory.at(-1).verification });
      return { ...metrics, ...(worlds && step === steps + 3 ? assessmentResults(training, worlds, seed) : {}) };
    },
  };
}
