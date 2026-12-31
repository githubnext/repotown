import { compareConvergence, pairedDifference } from "./convergence.mjs";
import { fingerprint, reviewKey, reviewPanel, verifyReviewInputs, workingHours } from "../engine/convergence-workload.js";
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
// Native-only diagnostics: zero is the reference for a directional effect,
// not a claim that a practical adoption threshold has been validated.
const verificationMetrics = {
  ...byKey(["submissions", "merges", "cleanMerges", "cleanMergesPerScheduledHour", "cleanMergesPerOccupiedHour"],
    () => ({ tolerance: 0, direction: "higher" })),
  ...byKey(["implementationHoursPerSubmission", "escapedDefects", "defectiveMerges", "expenditurePerCleanMergeUsd",
    "competingAssignmentHours", "ciWaitHours", "reviewWaitingHours", "unfinishedDemand"],
  () => ({ tolerance: 0, direction: "lower" })),
  ...byKey(["authorIdleHours", "activeAdopters", "delegations", "agentHours", "implementationHours", "supervisionHours",
    "reviewRequests", "obligationArrived", "obligationCompleted", "obligationEnd", "scheduledReviewerHours",
    "reviewInspectionHours", "reviewServiceOccupationHours", "reviewDiscoveries", "repairHours", "ciServiceHours",
    "automationHours", "generatedCandidates", "pendingVerifications", "independentConfirmations", "totalExpenditureUsd"],
  () => ({ tolerance: 0, direction: "neutral" })),
};

function audit({ seed, arm, config, state }, inputs) {
  const evidence = JSON.parse(state.evidence);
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
  const { requested, effective } = endogenous;
  if (requested.adopters !== (["B", "D"].includes(arm) ? 4 : 0) || requested.reviewers !== 2 * fixed.requested.reviewers ||
      requested.adopters !== effective.adopters || requested.reviewers !== effective.reviewers ||
      requested.interactionStrategy !== effective.interactionStrategy) throw new Error("Unmatched Study H assignment");
  const hours = workingHours(fixed.calendar, 0, fixed.cutoff) * fixed.requested.reviewers;
  const demand = fixed.rows.reduce((n, r) => n + r.verificationHours, 0);
  for (const name of ["native", "twin", "portfolio"]) {
    const { digest, effective, receipts, values } = fixed.models[name];
    if (digest !== fixed.workloadDigest || effective.admissions !== fixed.rows.length ||
        effective.eligibleHours !== hours || effective.requestedHours !== demand ||
        Object.keys(receipts).length !== fixed.rows.length || fixed.rows.some(r => !Object.hasOwn(receipts, reviewKey(r))) ||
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
  const inputs = new Map();
  const rows = trials.map(trial => audit(trial, inputs));
  if (inputs.size !== seeds.length || seeds.some(seed => !inputs.has(seed))) throw new Error("Unmatched convergence seeds");
  const fixed = compareConvergence(rows.flatMap(({ seed, arm, fixed }) =>
    Object.entries(fixed.models).map(([model, { values }]) =>
      ({ seed, arm, model, mode: fixed.mode, digest: fixed.digest, values }))), fixedMetrics);
  const verification = compareConvergence(rows.map(({ seed, arm, endogenous }) =>
    ({ seed, arm, model: "native", mode: endogenous.mode, digest: fingerprint(endogenous.matchedInputs),
      values: endogenous.values })), verificationMetrics);
  const access = rows.filter(r => r.arm === "B");
  const probes = byKey(["authorReview", "reviewEffort", "runnerSlots", "specialist", "strategy", "independentSpecifications"], name => {
    const reference = name === "independentSpecifications" ? "strategy" : "B";
    const treatment = access.map(r => r.endogenous.probes[name]);
    const baseline = access.map(r => reference === "B" ? r.endogenous : r.endogenous.probes[reference]);
    if (treatment.some(r => !r) || baseline.some(r => !r)) return { reference, status: "unsupported" };
    return { reference, generatedCandidates: mean(treatment.map(r => r.values.generatedCandidates)),
      effects: byKey(Object.keys(verificationMetrics), metric => pairedDifference(
        treatment.map(r => r.values[metric]), baseline.map(r => r.values[metric]), 0, `probe:${name}:${metric}`)) };
  });
  const comparisons = fixed.metrics.completed.comparisons;
  const headline = `${fixed.reversals.length} supported policy reversals on ${seeds.length} synthetic seeds. ` +
    comparisons.map(c => `${c.reference}/${c.candidate} completions: ${c.classification}`).join("; ") + ".";
  return {
    status: "measured", headline, reversals: fixed.reversals,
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
