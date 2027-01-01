import town from "../../engine/modules/index.js";
import { compressIntake } from "../../engine/modules/adoption-treatment.js";
import { reviewReadiness } from "../../engine/modules/convergence-workload.js";
import { attentionProbes, observeReviewerService } from "../../engine/modules/convergence-service.js";
import { group } from "../../engine/modules/experiment-statistics.js";
import { handoffs, spatialPolicy, spatialProtocol } from "../../engine/modules/convergence-spatial.js";
import { whole } from "../../engine/modules/playbooks/manifest.js";
import { observeTownStudyCommon, secondsToHours } from "../../engine/modules/playbooks/study-observations.js";
import { canonical } from "../../engine/modules/util.js";
import { advanceTrust, aiTrustTown, arrivals, authors, trustObservation } from "./ai-trust-town.js";

const days = 4;
const baseReviewers = 2;
const ratio = (n, d) => Number.isFinite(n) && d > 0 ? n / d : null;

// Capture the keyed intake before closed issues can be evicted. The author
// strategy, additional reviewers and probe settings are treatments, not keys.
export function adoptionInputs(seed, { data, game, playbooks }, horizonDays = days) {
  const { developers, weeklyCoins, flakePercent, repair, testing, meetings, aiTrust } = game.simulation;
  const reviewers = playbooks.find(p => p.manifest === "town.review").developers.slice(0, baseReviewers);
  const profiles = Object.fromEntries([...authors, ...reviewers].map(id => {
    const profile = { ...developers[id] };
    delete profile.interactionStrategy;
    return [id, profile];
  }));
  const demand = Array.from({ length: horizonDays }, (_, day) => (day ? arrivals(seed, day, 1) : data.issues)
    .map(({ id, work }) => [id, work.assigneeId, work.domain, work.priority, ...work.regions]));
  return { seed, demand, profiles, domains: aiTrust.domains, repairerIds: reviewers, weeklyCoins, flakePercent, repair, testing, meetings,
    quality: game.quality, workflows: data.runs, verificationMinutes: aiTrust.verificationMinutes };
}

function observe(world, demand) {
  const state = world.playbooks.save();
  const { runners, humanAccounting, testing } = world.playbooks.snapshot();
  const common = observeTownStudyCommon(world, { authorIds: authors });
  const { stats, humanReconciliation: hr, reviewQueueReconciliation: qr, reviewLedger } = common;
  const trust = JSON.parse(trustObservation(world).metrics);
  const truth = world.playbooks.qualitySummary(true).qualityMeasurements;
  const quality = common.qualityMeasurements;
  const expenditure = common.qualityEconomicReconciliation?.totalExpenditureUsd ?? null;
  const actors = authors.map(id => humanAccounting.actors[id]);
  const authorHours = key => secondsToHours(actors.reduce((n, actor) => n + actor[key], 0));
  const occupiedHours = secondsToHours(humanAccounting.occupiedSeconds);
  const obligations = qr.obligations;
  const books = world.playbooks.entries().filter(p => p.enabled);
  const assigned = manifest => books.find(p => p.manifest.id === manifest)?.developers.map(d => d.id) ?? [];
  const delegates = assigned("town.delegate");
  const reviewers = assigned("town.review");
  const supervisors = common.employedActors.filter(a => authors.includes(a.id));
  const repairers = assigned("town.repair");
  const extraPeers = reviewers.filter(id => !repairers.includes(id) && !authors.includes(id));
  const arrivals = demand.flat().length;
  if (stats.issuesDelivered + common.unfinishedDemand !== arrivals) throw new Error("Unreconciled verification intake");
  if (reviewLedger.archived?.terminalRequests || reviewLedger.archived?.events) throw new Error("Incomplete review evidence");
  const byRequest = group(reviewLedger.obligations, seat => seat.requestKey,
    seats => seats.map(({ seatIndex, status, terminatedAt }) => ({ seatIndex, status, terminatedAt })));
  const revisions = reviewLedger.requests.map(r => ({
    repo: r.repo, key: r.key, readyAt: r.lifecycle.revisionReadyAt, status: r.status,
    obligations: byRequest[r.key],
  }));
  const readiness = reviewReadiness(revisions);
  const strategies = new Set(authors.map(id => state.config.developers[id].interactionStrategy));
  if (strategies.size !== 1) throw new Error("Mixed Study H author strategies");
  const effective = {
    authors: assigned("town.code"), adopters: delegates.length, delegateIds: delegates,
    interactionStrategy: [...strategies][0],
    reviewers: reviewers.filter(id => !authors.includes(id)).length, reviewerIds: reviewers,
    repairerIds: repairers, runnerSlots: state.config.runnerSlots,
    reviewEffort: state.config.aiTrust.reviewEffort ?? "verification",
    verificationMinutes: state.config.aiTrust.verificationMinutes,
    reviewerDomains: Object.fromEntries(reviewers.map(id => [id, Object.keys(state.config.developers[id].skills)])),
    reviewerTeams: Object.fromEntries(reviewers.map(id => [id, state.config.developers[id].team])),
    strategy: state.config.testing.defaultStrategy.name,
    independentSpecifications: state.config.testing.agentIndependence.independentSpecifications,
  };
  const values = {
    observedDays: demand.length, arrivals, submissions: stats.submissions,
    unfinishedDemand: common.unfinishedDemand, openPulls: common.openPulls, backlog: trust.backlog,
    delegations: trust.delegations, verified: trust.verified, activeAdopters: trust.active,
    agentSubmissions: new Set(reviewLedger.requests.filter(r => r.author === "copilot").map(r => r.pull)).size,
    humanHours: common.employedActors.reduce((n, a) => n + a.supervision.humanEngineeringHours, 0),
    agentHours: supervisors.reduce((n, a) => n + a.supervision.agentExecutionHours, 0),
    steeringHours: common.steeringHours, cognitiveParticipation: common.cognitiveParticipation,
    scheduledHours: hr.scheduledHours, scheduledAuthorHours: hr.scheduledAuthorHours,
    scheduledReviewerHours: hr.scheduledReviewerHours, occupiedHours, blockedHours: hr.blockedHours,
    idleHours: hr.idleHours, authorIdleHours: authorHours("idleSeconds"),
    reusableAuthorHours: authorHours("reusableIdleSeconds"), accountingResidualHours: hr.accountingResidualHours,
    implementationHours: hr.implementationHours, delegationHours: hr.delegationHours,
    supervisionHours: hr.supervisionHours, repairHours: hr.repairHours,
    implementationHoursPerSubmission: ratio(hr.implementationHours, stats.submissions),
    reviewRequests: common.reviewRequests, reviewEvents: common.reviewEvents,
    readyRevisions: readiness.readyRevisions, readyObligations: readiness.readyObligations,
    unreadySuperseded: readiness.unreadySuperseded, unreadyWithdrawn: readiness.unreadyWithdrawn,
    unreadyCensored: readiness.unreadyCensored,
    authorReviewEvents: reviewLedger.events.filter(e => authors.includes(e.reviewer)).length,
    obligationStart: obligations.start, obligationArrived: obligations.arrived, obligationCompleted: obligations.completed,
    obligationSuperseded: obligations.superseded, obligationWithdrawn: obligations.withdrawn,
    obligationEnd: obligations.end, obligationResidual: obligations.residual,
    reviewWaitingHours: qr.reviewWaitingHours, reviewObligationWaitingHours: qr.reviewObligationWaitingHours,
    competingAssignmentHours: qr.onShiftBlockerHours["competing-assignment"] ?? 0,
    ciPrerequisiteHours: qr.onShiftBlockerHours["ci-prerequisites"] ?? 0,
    contributorExclusionHours: qr.onShiftBlockerHours["contributor-exclusion"] ?? 0,
    reviewHours: common.reviewHours, reviewOccupationHours: hr.reviewOccupationHours,
    reviewServiceOccupationHours: qr.reviewServiceOccupationHours, reviewInspectionHours: qr.reviewInspectionHours,
    reviewDiscoveries: testing.confirmedDefects.filter(d => d.firstDiscoverySource === "review").length,
    generatedCandidates: testing.agentic.candidatesGenerated,
    automationHours: testing.organization.hours.automationHours,
    extraPeerAutomationDecisions: state.testing.decisionsLog.length >= 128 ? null :
      state.testing.decisionsLog.filter(d => extraPeers.includes(d.actor) &&
        ["invest-in-automation", "add-regression-protection"].includes(d.decision)).length,
    confirmedDefects: quality.confirmedDefects, independentConfirmations: quality.independentConfirmations,
    repairVerificationOutcomes: quality.denominators.uncensoredVerifications,
    pendingVerifications: quality.censoring.pendingVerifications,
    ciRuns: runners.pr.completed, ciWaitHours: secondsToHours(runners.pr.wait),
    ciServiceHours: secondsToHours(runners.pr.service),
    merges: common.merges, cleanMerges: common.cleanMerges, defectiveMerges: common.defectiveMerges,
    introducedDefects: truth.introducedDefects, escapedDefects: truth.escapedDefects,
    escapedSeverity: state.organization.escapedSeverity ?? 0,
    cleanMergesPerScheduledHour: ratio(common.cleanMerges, hr.scheduledHours),
    cleanMergesPerOccupiedHour: ratio(common.cleanMerges, occupiedHours),
    inferenceCost: common.inferenceCost, totalExpenditureUsd: expenditure,
    expenditurePerCleanMergeUsd: ratio(expenditure, common.cleanMerges),
  };
  if (state.config.workTransition) {
    const { transitions, byActivity } = humanAccounting;
    const { manualHours, exploratoryHours, maintenanceHours } = testing.organization.hours;
    const outcomes = {
      productiveHours: secondsToHours(humanAccounting.productiveSeconds),
      travelHours: secondsToHours(byActivity.travel), coordinationHours: secondsToHours(byActivity.coordination),
      contextReconstructionHours: hr.contextReconstructionHours, flowBreaks: stats.flowBreaks,
      testingHours: secondsToHours(byActivity.testing), manualTestingHours: manualHours, exploratoryHours, maintenanceHours,
      firstDiscoveries: quality.firstDiscoveries, totalConfirmations: quality.totalConfirmations,
      detectionFraction: ratio(quality.firstDiscoveries, truth.introducedDefects),
      escapeFraction: ratio(truth.escapedDefects, truth.introducedDefects),
      issueLeadHours: ratio(secondsToHours(stats.issueLeadSeconds), stats.issuesDelivered),
    };
    return { effective, values, revisions, movement: { policy: state.config.workTransition, transitions, outcomes } };
  }
  return { effective, values, revisions };
}

export function run(seed, requested, options = null, workTransition = null, prepare = null) {
  const scenario = aiTrustTown(seed, requested);
  const horizonDays = prepare ? requested.horizonDays : days;
  const matchedInputs = structuredClone(adoptionInputs(seed, scenario, horizonDays));
  if (prepare && requested.compressedIntake) matchedInputs.demand = compressIntake(matchedInputs.demand);
  if (prepare && requested.drain) matchedInputs.demand = matchedInputs.demand.map((day, i) => i < 4 ? day : []);
  const { data, game, playbooks } = scenario;
  if (requested.specialist) {
    const person = game.simulation.developers.eli;
    person.skills = { api: person.skills.api };
  }
  if (requested.extraSession) {
    for (const id of authors) game.simulation.developers[id].sessionLimit = 2;
  }
  const intervention = prepare?.(seed, scenario, requested);
  const intendedReviewers = [...playbooks.find(p => p.manifest === "town.review").developers];
  game.simulation.runnerSlots = requested.runnerSlots;
  if (workTransition) Object.assign(game.simulation, { workTransition });
  if (requested.strategy) game.simulation.testing.defaultStrategy = requested.strategy;
  if (requested.independentSpecifications) game.simulation.testing.agentIndependence = { independentSpecifications: true };
  const world = town.createWorld(data, game, { scientific: true });
  for (const { manifest, developers } of playbooks) {
    // aiTrustTown ordinarily gives every reviewer repair work as well.
    // Keep repair fixed. All residents still participate in testing decisions.
    const assigned = intervention ? developers : manifest === "town.repair" ? developers.slice(0, baseReviewers) :
      requested.authorReview && manifest === "town.review" ? [...developers, ...authors] : developers;
    world.playbooks.enable(town.playbooks.find(book => book.id === manifest), assigned);
  }
  const teams = Object.fromEntries(intendedReviewers.map(id => {
    if (typeof id !== "string") throw new Error("Expected named Study H reviewers");
    return [id, game.simulation.developers[id].team];
  }));
  const finish = options && observeReviewerService(world, intendedReviewers, teams, options);
  for (let day = 0; day < horizonDays; day++) {
    if (intervention) intervention.advance(town, world, day);
    else advanceTrust(town, world, seed, requested, day);
  }
  const observation = observe(world, intervention?.demand ?? matchedInputs.demand);
  const snapshot = finish && world.playbooks.snapshot();
  const service = finish?.(snapshot.humanAccounting, snapshot.reviewLedger);
  if (intervention) return intervention.finish(world, matchedInputs, observation, service);
  return { matchedInputs, requested, intendedReviewers, ...observation, service };
}

// Keep one exact assignment receipt per arm, not a copy of the full service
// trace per treatment. All cells must match before discarding their receipts.
export function adoptionTrial(seed, arm, endogenous) {
  const { requested, matchedInputs, intendedReviewers, effective } = endogenous;
  const receipt = { seed, arm, requested, matchedInputs, intendedReviewers, effective };
  if (matchedInputs.seed !== seed || !["A", "B", "C", "D"].includes(arm) ||
      effective.reviewEffort !== "verification" || effective.verificationMinutes !== 15)
    throw new Error("Invalid adoption baseline");
  /** @param {string} mode @param {number} [handoff] */
  function cell(mode, handoff = spatialProtocol.adoptionHandoffMinutes) {
    const policy = spatialPolicy(mode, handoff);
    const { values, service, revisions, movement, ...actual } = run(seed, requested, {}, policy);
    if (canonical({ seed, arm, ...actual }) !== canonical(receipt) || canonical(movement.policy) !== canonical(policy))
      throw new Error("Unmatched adoption treatment");
    const { organization: review, intervals, attempts } = service;
    if (mode === "legacy" && (canonical(values) !== canonical(endogenous.values) ||
        canonical(revisions) !== canonical(endogenous.revisions) || canonical(attempts) !== canonical(endogenous.service.attempts)))
      throw new Error("Legacy adoption outcomes changed");
    const inspections = intervals.filter(r => r.category === "inspection");
    const inspected = new Set(inspections.map(r => canonical([r.repositoryId, r.requestKey, r.actorId])));
    const effectiveImplementationHours = secondsToHours(movement.transitions.byAction.code?.serviceSeconds);
    return {
      seed, arm, policy: movement.policy, transitions: movement.transitions,
      values: {
        ...values, ...movement.outcomes,
        reviewerIdleHours: secondsToHours(review.idleSeconds), reviewerOccupiedHours: secondsToHours(review.occupiedSeconds),
        reviewerBlockedHours: secondsToHours(review.blockedSeconds), reviewAllocatedInspectionHours: secondsToHours(review.inspectionSeconds),
        reviewDisagreementHours: secondsToHours(review.disagreementSeconds),
        reviewPreparationHours: secondsToHours(review.preparationSeconds), reviewTransitHours: secondsToHours(review.travelSeconds),
        reviewCoordinationHours: secondsToHours(review.coordinationSeconds), reviewRecoveryHours: secondsToHours(review.contextSeconds),
        reviewResidualHours: secondsToHours(review.residualSeconds), unattributedIntervals: review.unattributedIntervals,
        reviewInterruptions: attempts.reduce((n, a) => n + a.interruptions.length, 0),
        fragmentation: ratio(inspections.length, inspected.size),
        effectiveImplementationHours, effectiveImplementationHoursPerSubmission: ratio(effectiveImplementationHours, values.submissions),
      },
    };
  }
  const modes = { legacy: cell("legacy"), remote: cell("remote"), coordination: cell("coordination"), physical: cell("physical") };
  // The 15-minute cell above is the shared center of the sensitivity grid.
  const handoff = arm === "A" || arm === "B" ?
    Object.fromEntries(handoffs.filter(m => m !== spatialProtocol.adoptionHandoffMinutes)
      .map(minutes => [minutes, cell("coordination", minutes)])) : {};
  return { receipt, modes, handoff };
}

export function verificationTrial(seed, arm) {
  whole(seed, 0, 0xffffffff, "seed");
  if (!["A", "B", "C", "D"].includes(arm)) throw new Error(`Unknown verification arm: ${arm}`);
  const access = arm === "B" || arm === "D";
  const requested = {
    policy: "open", developerModel: true, minutes: 15, horizonDays: days,
    adopters: access ? authors.length : 0, interactionStrategy: access ? "delegator" : "manual",
    reviewers: arm === "C" || arm === "D" ? 4 : baseReviewers, authorReview: false,
    reviewEffort: "verification", runnerSlots: 2,
  };
  const trial = run(seed, requested, {});
  const unsupported = [
    "Preassigned implementation and inspection hours: native service depends on realized work and dispatch.",
    "Simultaneous idle authors and waiting reviews: actor-hours and on-shift request-hours are separate aggregates.",
    "Pure scrutiny or automation adoption: effort changes routing; switching CI strategies does not guarantee generated assets.",
    "Full organizational ROI: the observable testing ledger does not value all native labor and delivery.",
    "Pure reviewer effect in Study H: added residents also participate in organizational testing decisions.",
  ];
  // Diagnostics anchored at B. The specification contrast uses the same
  // generated suite policy as its reference, not traditional CI.
  /** @type {Record<string, Omit<ReturnType<typeof run>, "matchedInputs">>} */
  const probes = {};
  const attention = {};
  if (arm === "B") {
    for (const [key, options] of Object.entries(attentionProbes)) {
      const { matchedInputs, service, values, effective } = run(seed, requested, options);
      if (JSON.stringify(matchedInputs) !== JSON.stringify(trial.matchedInputs) ||
          JSON.stringify(effective) !== JSON.stringify(trial.effective)) throw new Error("Unmatched attention probe");
      attention[key] = { options, exposure: service.exposure, inspectionHours: values.reviewInspectionHours,
        completed: values.reviewEvents, attempts: service.attempts.map(a =>
          [a.repositoryId, a.requestKey, a.actorId, a.attempt, a.inspectionSeconds, a.verdict, a.productiveSeconds]) };
    }
    for (const [key, change] of Object.entries({
      authorReview: { authorReview: true }, reviewEffort: { reviewEffort: "baseline" }, runnerSlots: { runnerSlots: 1 },
      specialist: { specialist: true }, strategy: { strategy: "ai-generated" },
      independentSpecifications: { strategy: "ai-generated", independentSpecifications: true },
    })) {
      const { matchedInputs, ...probe } = run(seed, { ...requested, ...change });
      if (JSON.stringify(matchedInputs) !== JSON.stringify(trial.matchedInputs)) throw new Error("Unmatched verification probe");
      probes[key] = probe;
    }
  }
  return { ...trial, unsupported, probes, attention };
}
