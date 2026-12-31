import { compareConvergence, contrasts, pairedDifference } from "./convergence.mjs";
import { fingerprint, measureReviews, reviewPanel, verifyReviewInputs, workingHours } from "../engine/convergence-workload.js";
import { mean } from "../engine/experiment-statistics.js";
import { canonical } from "../engine/util.js";

const byKey = (keys, read) => Object.fromEntries(keys.map(key => [key, read(key)]));
const fixedMetrics = {
  requested: { tolerance: 0, direction: "neutral" },
  requestedHours: { tolerance: 0, direction: "neutral" },
  eligibleHours: { tolerance: 0, direction: "neutral" },
  occupiedHours: { tolerance: .25, direction: "neutral" },
  deliveredHours: { tolerance: .25, direction: "neutral" },
  started: { tolerance: .25, direction: "neutral" },
  completed: { tolerance: .25, direction: "higher" },
  outstanding: { tolerance: .25, direction: "lower" },
  unfinishedHours: { tolerance: .25, direction: "lower" },
  queueMean: { tolerance: .1, direction: "lower", approximation: true },
  waitingHours: { tolerance: 1, direction: "lower", approximation: true },
  peakQueue: { tolerance: .25, direction: "lower", approximation: true },
};
export const completionEstimand = Object.freeze({
  metric: "completionSpread",
  estimand: "paired-cross-model-completion-differences",
  models: Object.freeze(["native", "portfolio", "twin"]),
  contrasts, tolerance: fixedMetrics.completed.tolerance,
  description: "Spread summarizes each seed. Assess all model pairs using signed and absolute differences of arm completions and factorial effects, not changes in spread.",
});

// Native-only diagnostics: zero is the reference for a directional effect,
// not a claim that a practical adoption threshold has been validated.
const verificationMetrics = {
  ...byKey(["submissions", "merges", "cleanMerges", "cleanMergesPerScheduledHour", "cleanMergesPerOccupiedHour"],
    () => ({ tolerance: 0, direction: "higher" })),
  ...byKey(["implementationHoursPerSubmission", "escapedDefects", "defectiveMerges", "expenditurePerCleanMergeUsd",
    "competingAssignmentHours", "ciWaitHours", "reviewWaitingHours", "unfinishedDemand"],
  () => ({ tolerance: 0, direction: "lower" })),
  ...byKey(["authorIdleHours", "activeAdopters", "delegations", "agentHours", "implementationHours", "supervisionHours",
    "reviewRequests", "readyRevisions", "readyObligations", "unreadySuperseded", "unreadyWithdrawn", "unreadyCensored",
    "obligationArrived", "obligationCompleted", "obligationEnd", "scheduledReviewerHours", "extraPeerAutomationDecisions",
    "reviewInspectionHours", "reviewServiceOccupationHours", "reviewDiscoveries", "repairHours", "ciServiceHours",
    "automationHours", "generatedCandidates", "pendingVerifications", "independentConfirmations", "totalExpenditureUsd"],
  () => ({ tolerance: 0, direction: "neutral" })),
};

function auditVerification({ requested, effective, values: v }, arm, probe = null) {
  const access = arm === "B" || arm === "D";
  const generated = probe === "strategy" || probe === "independentSpecifications";
  const authors = effective.authors;
  const crossRole = probe === "authorReview";
  if (requested.adopters !== (access ? 4 : 0) || requested.reviewers !== (arm === "C" || arm === "D" ? 4 : 2) ||
      requested.interactionStrategy !== (access ? "delegator" : "manual") ||
      requested.adopters !== effective.adopters || requested.reviewers !== effective.reviewers ||
      requested.interactionStrategy !== effective.interactionStrategy ||
      requested.runnerSlots !== (probe === "runnerSlots" ? 1 : 2) || requested.runnerSlots !== effective.runnerSlots ||
      requested.reviewEffort !== (probe === "reviewEffort" ? "baseline" : "verification") ||
      requested.reviewEffort !== effective.reviewEffort || requested.minutes !== 15 || effective.verificationMinutes !== 15 ||
      requested.authorReview !== crossRole || authors.length !== 4 ||
      authors.some(id => effective.reviewerIds.includes(id) !== crossRole || effective.delegateIds.includes(id) !== access) ||
      effective.strategy !== (generated ? "ai-generated" : "traditional-ci") ||
      effective.independentSpecifications !== (probe === "independentSpecifications") ||
      probe === "specialist" && canonical(effective.reviewerDomains.eli) !== canonical(["api"]))
    throw new Error("Unmatched Study H assignment");
  if (v.accountingResidualHours !== 0 || v.obligationResidual !== 0 ||
      v.obligationStart + v.obligationArrived - v.obligationCompleted - v.obligationSuperseded - v.obligationWithdrawn !== v.obligationEnd ||
      !(Math.abs(v.scheduledHours - v.occupiedHours - v.blockedHours - v.idleHours) < 1e-8) ||
      v.arrivals !== 16 || v.observedDays !== 4 || v.merges + v.unfinishedDemand !== v.arrivals ||
      v.cleanMerges + v.defectiveMerges !== v.merges ||
      v.readyRevisions != null && v.readyRevisions + v.unreadySuperseded + v.unreadyWithdrawn + v.unreadyCensored !== v.reviewRequests)
    throw new Error("Unreconciled Study H evidence");
}

function audit({ seed, arm, config, state }, evidence, inputs) {
  const { fixed, endogenous } = evidence;
  const expected = reviewPanel(seed, arm);
  if (evidence.seed !== seed || evidence.arm !== arm || "ABCD"[config.mask] !== arm ||
      fixed.mode !== "fixed" || endogenous.mode !== "endogenous" ||
      fixed.digest !== expected.digest || fixed.workloadDigest !== verifyReviewInputs(expected.rows, fixed.rows) ||
      fixed.cutoff !== expected.cutoff || canonical(fixed.calendar) !== canonical(expected.calendar) ||
      canonical(fixed.requested) !== canonical(expected.requested)) throw new Error("Unmatched convergence treatment");
  const workload = canonical(endogenous.matchedInputs);
  if (endogenous.matchedInputs.seed !== seed || inputs.has(seed) && inputs.get(seed) !== workload)
    throw new Error("Unmatched Study H intake");
  inputs.set(seed, workload);
  auditVerification(endogenous, arm);
  for (const [name, probe] of Object.entries(endogenous.probes)) auditVerification(probe, arm, name);
  const hours = workingHours(fixed.calendar, 0, fixed.cutoff) * fixed.requested.reviewers;
  const demand = fixed.rows.reduce((n, r) => n + r.verificationHours, 0);
  const counts = Object.values(fixed.models).map(m => m.values.completed);
  if (counts.length !== 3 || state.completionSpread !== Math.max(...counts) - Math.min(...counts) ||
      state.eligibleHours !== hours || state.requestedHours !== demand ||
      ["authorIdleHours", "competingAssignmentHours", "cleanMerges", "escapedDefects"].some(k => state[k] !== endogenous.values[k]))
    throw new Error("Unmatched convergence observations");
  for (const name of completionEstimand.models) {
    const { digest, effective, receipts, values } = fixed.models[name];
    const observed = measureReviews(expected, fixed.rows, new Map(Object.entries(receipts)), hours,
      values.occupiedHours, name !== "portfolio");
    if (digest !== observed.digest || canonical(effective) !== canonical(observed.effective) ||
        canonical(values) !== canonical(observed.values) || name !== "native" && values.occupiedHours !== values.deliveredHours ||
        values.completed !== state[`${name}Completed`] || values.unfinishedHours !== state[`${name}UnfinishedHours`])
      throw new Error(`Unmatched ${name} receipts`);
  }
  return evidence;
}

function ablations(rows) {
  const stages = ["workload", "calendars", "eligibility", "demand", "order"];
  const spread = byKey(stages, stage => mean(rows.map(r => r.fixed.alignment[stage].spread)));
  const interaction = rows.map(({ fixed: { alignment: { calendarDemand: c } } }) =>
    c.both.spread - c.demand.spread - c.calendar.spread + c.neither.spread);
  const partition = rows.filter(r => r.fixed.partitioned);
  return {
    meanCompletionSpread: spread,
    calendarDemandInteraction: mean(interaction),
    partitionMinusShared: byKey(["twin", "portfolio"], name => mean(partition.map(({ fixed }) =>
      fixed.partitioned.reduce((n, p) => n + p[name].completed, 0) - fixed.models[name].values.completed))),
    nativeNonInspectionHours: mean(rows.map(({ fixed }) =>
      fixed.models.native.values.occupiedHours - fixed.models.native.values.deliveredHours)),
  };
}

export function convergenceReport(trials, seeds) {
  if (trials.length !== seeds.length * 4 || !seeds.length)
    return { status: "inconclusive", headline: "A complete A-D block per seed is required." };
  const evidence = trials.map(t => t.state?.evidence ? JSON.parse(t.state.evidence) : null);
  if (evidence.some(r => !r?.fixed || !r?.endogenous?.effective?.strategy || r.endogenous.values?.readyRevisions == null))
    return { status: "unsupported", headline: "Missing matched review, testing strategy or readiness evidence. Rerun the complete panel." };
  const inputs = new Map();
  const rows = trials.map((trial, i) => audit(trial, evidence[i], inputs));
  if (inputs.size !== seeds.length || seeds.some(seed => !inputs.has(seed))) throw new Error("Unmatched convergence seeds");
  const fixed = compareConvergence(rows.flatMap(({ seed, arm, fixed }) =>
    Object.entries(fixed.models).map(([model, { values }]) =>
      ({ seed, arm, model, mode: fixed.mode, digest: fixed.digest, values }))), fixedMetrics);
  const verification = compareConvergence(rows.map(({ seed, arm, endogenous }) =>
    ({ seed, arm, model: "native", mode: endogenous.mode, digest: fingerprint(endogenous.matchedInputs),
      values: endogenous.values })), verificationMetrics);
  const access = rows.filter(r => r.arm === "B").sort((a, b) => a.seed - b.seed);
  const probes = byKey(["authorReview", "reviewEffort", "runnerSlots", "specialist", "strategy", "independentSpecifications"], name => {
    const reference = name === "independentSpecifications" ? "strategy" : "B";
    const treatment = access.map(r => r.endogenous.probes[name]);
    const baseline = access.map(r => reference === "B" ? r.endogenous : r.endogenous.probes[reference]);
    if (treatment.some(r => !r) || baseline.some(r => !r)) return { reference, status: "unsupported" };
    const generation = treatment.map(r => r.values.generatedCandidates);
    return { reference, generatedCandidates: generation.every(Number.isFinite) ? mean(generation) : null,
      seedsWithGeneration: generation.every(Number.isFinite) ? generation.filter(n => n > 0).length : null,
      effects: byKey(Object.keys(verificationMetrics), metric => pairedDifference(
        treatment.map(r => r.values[metric]), baseline.map(r => r.values[metric]), 0, `probe:${name}:${metric}`)) };
  });
  const comparisons = fixed.metrics.completed.comparisons;
  const headline = `${fixed.reversals.length} supported policy reversals on ${seeds.length} synthetic seeds. ` +
    comparisons.map(c => `${c.reference}/${c.candidate} completions: ${c.classification}`).join("; ") + ".";
  const effects = metric => verification.metrics[metric].byModel.native.effects;
  const diagnostics = {
    fixedStaffingAtHighIntake: byKey(fixed.models, model => fixed.metrics.completed.byModel[model].effects["D-B"]),
    fixedIntakeVsStaffing: byKey(fixed.models, model => fixed.metrics.completed.byModel[model].effects["B-C"]),
    nativeAccessAtBaselineStaffing: byKey(["submissions", "implementationHours", "authorIdleHours", "readyObligations",
      "competingAssignmentHours", "reviewInspectionHours", "cleanMerges", "escapedDefects"], k => effects(k)["B-A"]),
    nativeCleanMergeInteraction: effects("cleanMerges").interaction,
    interpretation: "Fixed: compare service with native non-inspection occupation and conditional order replay. Study H: added residents also make automation decisions. Neither panel identifies empirical effects.",
  };
  return {
    status: "measured", headline, reversals: fixed.reversals,
    diagnostics,
    inputs: { equivalent: true, source: "synthetic", fixedTrials: rows.length,
      receipts: rows.map(({ seed, arm, fixed, endogenous }) => ({
        seed, arm, digest: fixed.workloadDigest, requested: fixed.requested, applied: fixed.models.native.effective,
        access: endogenous.requested.adopters, activeAdopters: endogenous.values.activeAdopters,
        reviewers: endogenous.effective.reviewers,
      })) },
    fixed, verification, probes,
    controls: rows.filter(r => r.arm === "A").map(r => ({ seed: r.seed, ...r.fixed.controls })),
    alignment: byKey([..."ABCD"], arm => ablations(rows.filter(r => r.arm === arm))),
    unsupported: [
      "Weekly portfolio service has no within-week start times or time-weighted waiting observations.",
      "Review-ready replay cannot identify implementation, acceptance, clean acceptance, abandonment, rework, detection, escapes or economic return.",
      "No cross-model transfer of agent assistance, heterogeneous expertise, automation, correlated failures or adaptive feedback.",
      ...rows[0].endogenous.unsupported,
    ],
  };
}
