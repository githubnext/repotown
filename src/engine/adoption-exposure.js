import { ratio, sum } from "./experiment-statistics.js";

// Keep the v1 receipt projection (including field order) independent of opt-in diagnostics.
export function exerciseAdoption({ attempts, agentRequests, values }) {
  const agentAttempts = attempts.filter(a => agentRequests.includes(a.requestKey)).length;
  return {
    agentAttempts,
    manualAttempts: attempts.length - agentAttempts,
    inspectingReviewers: [...new Set(attempts.filter(a => a.inspectionSeconds).map(a => a.actorId))],
    delegations: values.delegations ?? null, generatedCandidates: values.generatedCandidates ?? null,
    matchedClaims: values.matchedImplementationClaims ?? null, matchedDefects: values.matchedDefectExposures ?? null,
  };
}

const observed = value => Number.isFinite(value) && value >= 0 ? value : null;
const extras = ["gus", "hal"];

// Proximal outputs are not causal effects. A missing opportunity ledger is not
// evidence of zero opportunities, even if the downstream count is known.
export function interventionExposure(row) {
  const { resolved: t, values: v, attempts, effective, testingFunnel: funnel } = row;
  if (t.panel === "review-ready") throw new Error("Intervention exposure requires a native adoption observation");
  function stages(assignment, availability, eligibility, selection, executionMetric, deliveredMetric) {
    return {
      assignment, availability, eligibility: observed(eligibility), selection: observed(selection),
      executionMetric, execution: observed(v[executionMetric]),
      deliveredMetric, deliveredEffect: deliveredMetric ? observed(v[deliveredMetric]) : null,
    };
  }
  const extraAttempts = attempts?.filter(a => extras.includes(a.actorId)).length;
  const reviewers = stages(t.reviewers, t.reviewers === 4, null, extraAttempts,
    "extraPeerInspectionHours", "extraPeerReviewEvents");
  let staffing = { ...reviewers, assignment: t.staffing };
  if (t.staffing === "cross-trained") {
    const selections = effective?.authors && attempts?.filter(a => effective.authors.includes(a.actorId)).length;
    staffing = stages(t.staffing, true, null, selections, "authorInspectionHours", "authorReviewEvents");
  } else if (t.staffing === "shared") {
    staffing = stages(t.staffing, t.reviewers === 4, null, null, "extraPeerRepairHours", null);
  } else if (t.staffing === "existing") {
    staffing = stages(t.staffing, t.reviewers === 4, null, null, "extraPeerTestingDecisions", "extraPeerAutomationDecisions");
  }
  const overrides = attempts?.filter(a => a.quotation?.overrideMinutes != null);
  const targets = rows => rows?.map(r => r.target).sort() ?? null;
  return {
    delegation: stages(t.delegation, t.available, null, v.delegations, "agentHours", "agentSubmissions"),
    implementation: {
      ...stages(t.implementation, true, v.arrivals, v.tasksStarted, "implementationClaims", "submissions"),
      seed: row.seed, mode: t.implementation, opportunities: targets(row.tasks?.claims),
    },
    defects: {
      ...stages(t.defects, true, v.submissions, null, "initialDefectExposures", "initialDefects"),
      seed: row.seed, mode: t.defects, opportunities: targets(row.tasks?.assessments),
    },
    reviewers, staffing,
    reviewEffort: stages(t.reviewEffort, true, row.verificationDemand?.eligibleRevisions, v.assignedAttempts,
      "reviewInspectionHours", "verdicts"),
    // Only the quotation path is observable here, not a change in perceived delegation cost.
    verificationMinutes: {
      assignment: t.minutes, availability: ["fixed", "risk-based", "legacy", "verification"].includes(t.reviewEffort),
      eligibility: null, selection: overrides?.length ?? null,
      executionMetric: "inspectedOverrides", execution: overrides?.filter(a => a.inspectionSeconds > 0).length ?? null,
      deliveredMetric: "overrideVerdicts", deliveredEffect: overrides?.filter(a => a.verdictAt != null).length ?? null,
    },
    strategy: {
      ...stages(t.strategy, funnel?.strategyEligible ?? t.strategy === "ai-generated", funnel?.eligible, funnel?.selected,
        "generatedCandidates", null),
      deliveredMetric: "detections", deliveredEffect: observed(funnel?.detections),
      independentSpecifications: funnel?.independentSpecifications ?? null,
      seed: row.seed, mode: t.testingMode === "matched-regions" ? "matched" : t.testingMode ?? null,
      opportunities: funnel?.opportunities ?? null,
    },
  };
}

export function missingMorrisExposure({ implementation, defects, strategy }) {
  const required = [implementation, defects];
  if (strategy.assignment === "ai-generated") required.push(strategy);
  return required.filter(stage => !(stage.execution > 0)).map(stage => stage.executionMetric);
}

/** Qualify exposure only. Outcome completeness and statistical support are separate gates. */
export function qualifyExposure(intervention, estimand, reference = null) {
  const { assignment, availability, execution, mode, opportunities } = intervention;
  if (estimand === "policy-availability") {
    return assignment != null && typeof availability === "boolean"
      ? { status: "eligible", reason: "assignment-includes-zero-use" }
      : { status: "unsupported", reason: "missing-assignment-or-availability" };
  }
  if (estimand === "realized") {
    return observed(execution) === null ? { status: "unsupported", reason: "missing-execution" }
      : { status: "descriptive", reason: "post-treatment-selection" };
  }
  if (estimand !== "controlled") throw new Error("Unknown intervention estimand");
  const matched = mode === "matched" && reference?.mode === "matched" && intervention.executionMetric === reference.executionMetric &&
    Number.isInteger(intervention.seed) && intervention.seed === reference.seed &&
    Array.isArray(opportunities) && opportunities.length > 0 && Array.isArray(reference.opportunities) &&
    new Set(opportunities).size === opportunities.length &&
    opportunities.length === execution && execution === reference.execution && execution === reference.opportunities.length &&
    opportunities.every((id, i) => typeof id === "string" && id && id === reference.opportunities[i]);
  return matched ? { status: "eligible", reason: "matched-opportunities" }
    : { status: "unsupported", reason: "unmatched-or-missing-opportunities" };
}

// Frozen v1 gates precede the mechanism study. Do not apply post-treatment
// use filters from these historical panels to a policy-availability estimand.
export function inactiveAdoption({ resolved, exercised, attempts }) {
  return !attempts.length || resolved.adopters && (!exercised.delegations || !exercised.agentAttempts) ||
    resolved.reviewers === 4 && !exercised.inspectingReviewers.some(id => extras.includes(id));
}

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
