import { mean, ratio, sum } from "../engine/experiment-statistics.js";
import { HOUR } from "../engine/playbooks/calendar.js";

function burstiness(times) {
  if (times.length < 3) return null;
  times.sort((a, b) => a - b);
  const gaps = times.slice(1).map((at, i) => at - times[i]);
  const average = mean(gaps);
  const sd = Math.sqrt(sum(gaps.map(gap => (gap - average) ** 2)) / (gaps.length - 1));
  return ratio(sd - average, sd + average);
}

function followUp(dayFour, values) {
  const { obligationArrived, obligationEnd, reviewWaitingHours } = values;
  const outcomes = dayFour?.carryOutcomes;
  const completed = outcomes?.filter(s => s === "completed").length;
  const remaining = outcomes?.filter(s => s === "open").length;
  const removed = outcomes?.filter(s => s === "withdrawn" || s === "superseded").length;
  if (dayFour && (completed + remaining + removed !== dayFour.open || remaining > obligationEnd ||
      dayFour.arrived > obligationArrived || dayFour.waitingSeconds / HOUR > reviewWaitingHours))
    throw new Error("Unreconciled day-four review carry");
  return {
    dayFourSeats: dayFour?.open ?? obligationEnd,
    dayFourSeatsCompleted: completed ?? null, dayFourSeatsRemaining: remaining ?? null,
    dayFourSeatsRemoved: removed ?? null,
    dayFourCompletionFraction: dayFour ? ratio(completed, dayFour.open) : null,
    additionalSeats: dayFour ? obligationArrived - dayFour.arrived : null,
    additionalWaitHours: dayFour ? reviewWaitingHours - dayFour.waitingSeconds / HOUR : null,
    netSeatsCleared: dayFour ? dayFour.open - obligationEnd : null,
  };
}

// One native adoption observation. A revision may need several approval seats
// and have several attempts; neither a quote nor a verdict is a seat receipt.
export function queueMetrics(row) {
  const { verificationDemand: demand, organization: reviewers, values, attempts } = row;
  const window = row.labor?.window;
  if (!demand?.totals || !window || window.partialHistory || !Array.isArray(row.revisions) ||
      !Number.isInteger(demand.inspectionRuns) || !Number.isInteger(demand.inspectedPairs) ||
      (values.observedDays === 7) !== Boolean(demand.dayFour))
    throw new Error("Missing native adoption queue receipts");
  const { totals, requests } = demand;
  const { assignedSeats, unassignedSeats, everReadyUnassignedSeats, neverReadyUnassignedSeats,
    cutoffCensoredSeats, completedSeats, withdrawnSeats, supersededSeats, assignedQuoteSeconds } = totals;
  if (values.obligationStart || values.obligationResidual || values.obligationEnd !== cutoffCensoredSeats ||
      values.obligationArrived !== completedSeats + withdrawnSeats + supersededSeats + cutoffCensoredSeats ||
      assignedSeats + unassignedSeats !== cutoffCensoredSeats ||
      everReadyUnassignedSeats + neverReadyUnassignedSeats !== unassignedSeats ||
      values.assignedAttempts !== attempts.length || requests.length !== values.reviewRequests ||
      totals.unassignedEffortSeconds !== null)
    throw new Error("Unreconciled adoption review demand");

  const ready = requests.filter(r => r.readyAt !== null);
  const assigned = ready.filter(r => r.attempts.length);
  const unstarted = ready.filter(r => !r.attempts.length && r.status === "open");
  const starts = assigned.map(r => Math.min(...r.attempts.map(a => a.assignedAt)) - r.readyAt);
  const ages = unstarted.map(r => window.cutoffSeconds - r.readyAt);
  if (ready.length !== values.readyRevisions || [...starts, ...ages].some(seconds => seconds < 0))
    throw new Error("Unreconciled review readiness");
  const scheduled = reviewers.scheduledSeconds;
  const result = {
    offeredSeats: values.obligationArrived, readySeats: values.readyObligations,
    readyRevisions: ready.length, eligibleRevisions: demand.eligibleRevisions,
    offeredRevisions: demand.offeredRevisions, assignedRevisions: requests.filter(r => r.attempts.length).length,
    completedSeats, supersededSeats, withdrawnSeats, cutoffCensoredSeats,
    assignedSeats, unassignedSeats, everReadyUnassignedSeats, neverReadyUnassignedSeats,
    assignedAttempts: attempts.length, partialAttempts: values.partialAttempts, verdicts: values.verdicts,
    requestedInspectionHours: values.requestedInspectionHours,
    assignedQuoteHours: assignedQuoteSeconds === null ? null : assignedQuoteSeconds / HOUR,
    knownAssignedQuoteHours: totals.knownAssignedQuoteSeconds / HOUR,
    unknownAssignedQuotes: totals.unknownAssignedQuotes, unassignedEffortHours: null,
    readySeatsPerReviewerHour: ratio(values.readyObligations * HOUR, scheduled),
    readyBurstiness: burstiness(ready.map(r => r.readyAt)),
    reviewerSaturation: ratio(reviewers.occupiedSeconds, scheduled),
    reviewSaturation: ratio(reviewers.reviewSeconds, scheduled),
    qualifiedReviewerHours: scheduled / HOUR, reviewerIdleHours: reviewers.idleSeconds / HOUR,
    reviewerOtherHours: reviewers.otherSeconds / HOUR, reviewerBlockedHours: reviewers.blockedSeconds / HOUR,
    reviewServiceHours: totals.serviceSeconds / HOUR, reviewInspectionHours: totals.inspectionSeconds / HOUR,
    reviewAllocatedInspectionHours: reviewers.inspectionSeconds / HOUR,
    reviewPreparationHours: reviewers.preparationSeconds / HOUR,
    preparationShare: ratio(reviewers.preparationSeconds, reviewers.reviewSeconds),
    reviewContextHours: reviewers.contextSeconds / HOUR,
    fragmentation: ratio(demand.inspectionRuns, demand.inspectedPairs),
    reviewInterruptions: sum(attempts.map(a => a.interruptions.length)),
    reviewWaitingHours: values.reviewWaitingHours, reviewObligationWaitingHours: values.reviewObligationWaitingHours,
    onShiftWaitHours: sum(Object.values(demand.onShiftBlockerSeconds)) / HOUR,
    competingAssignmentHours: values.competingAssignmentHours, ciPrerequisiteHours: values.ciPrerequisiteHours,
    contributorExclusionHours: values.contributorExclusionHours,
    meanFirstAssignmentWaitHours: ratio(sum(starts), HOUR * starts.length),
    unstartedReadyRevisions: unstarted.length, unstartedReadyAgeHours: sum(ages) / HOUR,
    ...followUp(demand.dayFour, values),
  };
  if (!Object.values(result).every(v => v === null || Number.isFinite(v)))
    throw new Error("Incomplete adoption queue metrics");
  return result;
}
