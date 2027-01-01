import { mean, ratio, sum } from "../engine/experiment-statistics.js";
import { HOUR } from "../engine/playbooks/calendar.js";

function laborMetrics({ labor, values: v, quality, verificationDemand }) {
  const { scheduled, occupied, idle, blocked, byActivity: activity } = labor.humanCapacityHours;
  const { components, window } = labor;
  const seats = verificationDemand.totals;
  if (window.partialHistory || window.cutoffSeconds !== quality.censoring.cutoffSeconds ||
      Math.abs(scheduled - occupied - idle - blocked) > 1e-8 ||
      Math.abs(occupied - sum(Object.values(activity))) > 1e-8 ||
      occupied !== v.occupiedHours || components.outputComprehension.hours > activity.supervision + 1e-8 ||
      seats.assignedSeats + seats.unassignedSeats !== v.obligationEnd ||
      seats.cutoffCensoredSeats !== v.obligationEnd)
    throw new Error("Unreconciled adoption production labor or cutoff");

  return {
    scheduledHours: scheduled, occupiedHours: occupied, blockedHours: blocked, idleHours: idle,
    reusableAuthorHours: v.reusableAuthorHours,
    implementationHours: activity.implementation, nonImplementationHours: occupied - activity.implementation,
    specificationHours: activity.specification, delegationHours: activity.delegation,
    supervisionHours: activity.supervision, outputComprehensionHours: components.outputComprehension.hours,
    integrationHours: components.integration.hours, testingHours: activity.testing,
    reviewOccupationHours: components.review.hours, reinspectionHours: v.reinspectionHours,
    repairHours: activity.repair, reworkHours: components.rework.hours,
    agentHours: v.agentHours, reviewWaitingHours: v.reviewWaitingHours,
    occupiedHoursPerArrival: ratio(occupied, v.arrivals), occupiedHoursPerCleanMerge: ratio(occupied, v.cleanMerges),
    arrivals: v.arrivals, cleanMerges: v.cleanMerges, issueLeadHours: v.issueLeadHours,
    unfinishedDemand: v.unfinishedDemand, openPulls: v.openPulls, pendingVerifications: v.pendingVerifications,
    outstandingSeats: seats.cutoffCensoredSeats, unassignedSeats: seats.unassignedSeats,
    censoredDefects: v.censoredDefects, outstandingLatentDefects: v.outstandingLatentDefects,
  };
}

function generationMetrics({ tasks, quality, resolved, revisions, values: v }) {
  const { production, lineage } = quality;
  const { pulls, repairs } = production;
  const { taskExposure, repairAttemptExposure: attempts } = lineage;
  const { claims, assessments } = tasks;
  const byPull = new Map(assessments.map(a => [a.pull, a]));
  const initial = sum(assessments.map(a => a.defects.length));
  const regressions = sum(pulls.map(p => p.regressions));
  if (claims.length !== v.implementationClaims ||
      claims.length !== v.submissions + v.implementationsInProgress + v.cancelledImplementations ||
      new Set(claims.map(c => c.target)).size !== v.tasksStarted ||
      byPull.size !== assessments.length || assessments.length !== v.submissions ||
      pulls.length !== v.submissions || new Set(pulls.map(p => p.pull)).size !== pulls.length ||
      pulls.some(p => !byPull.has(p.pull)) || sum(pulls.map(p => p.revisions)) !== repairs ||
      initial !== v.initialDefects || initial + regressions !== v.introducedDefects ||
      lineage.uniqueIntroductions + lineage.unattributedDefects.total !== v.introducedDefects)
    throw new Error("Unreconciled adoption production opportunities");

  // Do not assign a successful pull to one of several claims by guesswork.
  const claimByTask = new Map(claims.map(c => [c.target, c]));
  const singleAttempts = new Set(taskExposure.byTask
    .filter(t => t.implementationClaimEvents === 1 && t.assessedPulls.length === 1).map(t => t.taskId));
  const elapsed = [];
  for (const p of pulls) {
    const task = byPull.get(p.pull).target;
    if (singleAttempts.has(task) && p.initialRequestedAt != null) {
      const duration = p.initialRequestedAt - claimByTask.get(task).at;
      if (duration < 0) throw new Error("Invalid adoption production timing");
      elapsed.push(duration / HOUR);
    }
  }

  const initialLines = sum(pulls.map(p => p.initialLines));
  const changedLines = pulls.every(p => Number.isFinite(p.changedLines) && p.changedLines >= p.initialLines)
    ? sum(pulls.map(p => p.changedLines)) : null;
  const nominalLines = pulls.every(p => Number.isFinite(p.nominalLines)) ? sum(pulls.map(p => p.nominalLines)) : null;
  const generationLines = resolved.defects === "matched" ? nominalLines : initialLines;
  const agentPulls = pulls.filter(p => p.author === "copilot");
  const delegated = claims.filter(c => c.action === "delegate");
  const completeRepairs = attempts.complete && attempts.attemptDenominator === repairs;
  const traits = assessments.flatMap(a => a.defects);
  return {
    implementationClaims: claims.length, repeatClaims: claims.length - v.tasksStarted,
    unstartedTasks: v.unstartedTasks, implementationsInProgress: v.implementationsInProgress,
    cancelledImplementations: v.cancelledImplementations, delegatedClaims: delegated.length,
    implementationDemandHours: v.implementationDemandHours, implementationDemandPerClaim: v.implementationDemandPerClaim,
    delegatedDemandPerClaim: mean(delegated.map(c => c.base / HOUR)),
    matchedImplementationClaims: v.matchedImplementationClaims, matchedDefectExposures: v.matchedDefectExposures,
    timedSubmissions: elapsed.length, claimToRequestHours: mean(elapsed),
    submissions: v.submissions, agentSubmissions: v.agentSubmissions, assessedTasks: taskExposure.distinctTasks,
    initialAssessments: assessments.length, initialDefects: initial, initialDefectsPerAssessment: ratio(initial, assessments.length),
    initialQuality: mean(assessments.map(a => a.quality)),
    agentInitialDefects: pulls.every(p => p.author) ? sum(agentPulls.map(p => byPull.get(p.pull).defects.length)) : null,
    initialAssumptionFaults: traits.every(d => typeof d.authorAssumptionFault === "boolean")
      ? traits.filter(d => d.authorAssumptionFault).length : null,
    initialChangedLines: initialLines, initialGenerationLines: generationLines,
    initialDefectsPer100GenerationLines: ratio(100 * initial, generationLines),
    inferredInitialRetries: nominalLines != null && pulls.every(p => [0, 1].includes(p.initialLines - p.nominalLines))
      ? initialLines - nominalLines : null,
    ciRetries: production.ciRetries, changedLines, repairChangedLines: changedLines == null ? null : changedLines - initialLines,
    repairRevisions: repairs, reviewRevisions: revisions.length, productionRevisions: pulls.length + repairs,
    repeatRepairRevisions: sum(pulls.map(p => Math.max(0, p.revisions - 1))),
    repairAttempts: completeRepairs ? attempts.attemptDenominator : null, repairDefects: regressions,
    repairDefectsPerAttempt: completeRepairs && attempts.linkedIntroductions === regressions
      ? attempts.introductionsPerAttempt : null,
    linkedRepairDefects: attempts.linkedIntroductions,
    inheritedRepairTargets: completeRepairs && !attempts.unresolvedTargetReferences
      ? attempts.inheritedFindingAttemptExposures : null,
    remainingKnownRepairDemandHours: sum(pulls.map(p => p.remainingKnownMinutes)) / 60,
    repeatedObservations: lineage.observations.repeatedAfterFirst,
    introducedDefects: v.introducedDefects,
    introducedDefectsPerClaim: ratio(v.introducedDefects, claims.length),
    introducedDefectsPerTask: taskExposure.introducedDefectsPerTask,
    introducedDefectsPerSubmission: ratio(v.introducedDefects, v.submissions),
    introducedDefectsPerProductionRevision: ratio(v.introducedDefects, pulls.length + repairs),
    introducedDefectsPer100ChangedLines: ratio(100 * v.introducedDefects, changedLines),
  };
}

/** Reduce one audited native trial. Contrasts must retain the seed as the pairing unit. */
export function productionMetrics(row) {
  if (!row.labor || !row.quality?.lineage || !row.quality.production || !row.verificationDemand)
    throw new Error("Missing adoption production diagnostics");
  const metrics = { ...laborMetrics(row), ...generationMetrics(row) };
  for (const [name, value] of Object.entries(metrics)) {
    if (value !== null && !Number.isFinite(value)) throw new Error(`Invalid adoption production metric: ${name}`);
  }
  return metrics;
}
