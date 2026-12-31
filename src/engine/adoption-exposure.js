import { ratio, sum } from "./experiment-statistics.js";

export function reinspectionHours(attempts) {
  return sum(attempts.filter(a => a.revision > 0).map(a => a.inspectionSeconds)) / 3600;
}

export function reviewExposure(attempts, organization, ready) {
  const minutes = sum(attempts.map(a => a.quotation.minutes));
  const completed = attempts.filter(a => a.verdictAt !== null);
  const inspected = sum(attempts.map(a => a.inspectionSeconds)) / 3600;
  return {
    assignedAttempts: attempts.length,
    requestedInspectionHours: minutes / 60,
    reviewInspectionHours: inspected,
    reviewPreparationHours: organization.preparationSeconds / 3600,
    reviewAllocatedInspectionHours: organization.inspectionSeconds / 3600,
    qualifiedReviewerHours: organization.scheduledSeconds / 3600,
    reviewerSaturation: ratio(organization.occupiedSeconds, organization.scheduledSeconds),
    inspectionPerReadyObligation: ratio(inspected, ready),
    quotedFractionInspected: ratio(inspected, minutes / 60),
    reviewResidualHours: organization.residualSeconds / 3600,
    partialAttempts: attempts.filter(a => a.partial).length,
    verdicts: completed.length,
    inspectionPerCompletedSize: ratio(sum(completed.map(a => a.inspectionSeconds)) / 3600, sum(completed.map(a => a.size))),
  };
}
