import { compareConvergence, contrasts, pairedDifference } from "./convergence.mjs";
import { reviewerServiceReport } from "./reviewer-service.mjs";
import { defectIdentityId } from "../engine/defect-identity.js";
import { investmentReturn, reconcileEconomics, transactionId } from "../engine/economic-accounting.js";
import { spatialReport } from "./spatial.mjs";
import { adoptionReport } from "./spatial-adoption.mjs";
import { activityPolicy, spatialProtocol } from "../engine/convergence-spatial.js";
import {
  completionCounts, fingerprint, measureReviews, reviewPanel, reviewReadiness, verifyReviewInputs, workingHours,
} from "../engine/convergence-workload.js";
import { mean, sum } from "../engine/experiment-statistics.js";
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

// This describes only the matched review-ready completion endpoint.
export function completionComparability(fixed) {
  const metric = fixed.metrics.completed;
  const numerical = pair => {
    const observations = [...Object.values(pair.arms), ...Object.values(pair.effects)];
    if (observations.some(x => !x.nPairs)) return "unsupported";
    if (fixed.seeds < fixed.minPairedSeeds || observations.some(x => x.missing)) return "inconclusive";
    if (observations.every(x => x.exact)) return "observed-exact";
    if (observations.every(x => x.decision === "practically-equivalent")) return "within-margin";
    if (observations.some(x => ["increase", "decrease"].includes(x.decision))) return "outside-margin";
    return "inconclusive";
  };
  return {
    endpoint: "completed",
    semantic: {
      status: "conditional-proxy",
      boundary: "First native verdict, including rejection, versus a fully serviced aggregate quote on the matched review-ready cohort.",
      limitations: "Aggregate service is not achieved scrutiny or acceptance; upstream production, quality and within-week portfolio timing are unsupported.",
    },
    comparisons: metric.comparisons.map(pair => ({
      reference: pair.reference, candidate: pair.candidate,
      numerical: { status: numerical(pair), tolerance: metric.tolerance },
      policy: {
        contrasts: byKey(contrasts.filter(c => c !== "interaction"), contrast => {
          const reference = metric.byModel[pair.reference].effects[contrast];
          const candidate = metric.byModel[pair.candidate].effects[contrast];
          const status = !reference.nPairs || !candidate.nPairs ? "unsupported"
            : reference.preferred && candidate.preferred ?
              reference.preferred === candidate.preferred ? "agreement" : "reversal"
              : "inconclusive";
          return { status, reference: reference.preferred ?? null, candidate: candidate.preferred ?? null };
        }),
      },
    })),
  };
}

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
    "automationHours", "generatedCandidates", "pendingVerifications", "independentConfirmations", "totalExpenditureUsd",
    "repairVerificationOutcomes", "introducedDefects", "reviewEvents", "confirmedDefects"],
  () => ({ tolerance: 0, direction: "neutral" })),
};

function sameRoster(actual, expected) {
  return Array.isArray(actual) && Array.isArray(expected) && actual.length === expected.length &&
    new Set(expected).size === expected.length && expected.every(id => typeof id === "string" && id && actual.includes(id));
}

function auditVerification({ requested, intendedReviewers, effective, values: v, revisions }, arm, intake, probe = null) {
  const access = arm === "B" || arm === "D";
  const generated = probe === "strategy" || probe === "independentSpecifications";
  const authors = intake.demand[0].map(item => item[1]);
  const crossRole = probe === "authorReview";
  if (!Array.isArray(intendedReviewers)) throw new Error("Missing Study H reviewer roster");
  const reviewers = crossRole ? [...intendedReviewers, ...authors] : intendedReviewers;
  if (!sameRoster(effective.authors, authors) || !sameRoster(effective.delegateIds, access ? authors : []) ||
      !sameRoster(effective.repairerIds, intake.repairerIds) || intake.repairerIds.length !== 2 ||
      !sameRoster(intendedReviewers.slice(0, 2), intake.repairerIds) || intendedReviewers.length !== requested.reviewers ||
      intendedReviewers.some(id => authors.includes(id)) || !sameRoster(effective.reviewerIds, reviewers) ||
      !sameRoster(Object.keys(effective.reviewerDomains), reviewers) ||
      !sameRoster(Object.keys(effective.reviewerTeams ?? {}), reviewers) ||
      reviewers.some(id => effective.reviewerTeams[id] !== (intake.profiles[id]?.team ??
        intake.profiles[intake.repairerIds[intendedReviewers.indexOf(id) % 2]]?.team)) ||
      reviewers.some(id => !sameRoster(effective.reviewerDomains[id], probe === "specialist" && id === "eli"
        ? ["api"] : intake.domains)) ||
      !sameRoster(Object.keys(intake.profiles), [...authors, ...intake.repairerIds]) ||
      intake.demand.some(day => !sameRoster(day.map(item => item[1]), authors)))
    throw new Error("Unmatched Study H roster");
  if (requested.adopters !== (access ? 4 : 0) || requested.reviewers !== (arm === "C" || arm === "D" ? 4 : 2) ||
      requested.interactionStrategy !== (access ? "delegator" : "manual") ||
      requested.adopters !== effective.adopters || requested.reviewers !== effective.reviewers ||
      requested.interactionStrategy !== effective.interactionStrategy ||
      requested.runnerSlots !== (probe === "runnerSlots" ? 1 : 2) || requested.runnerSlots !== effective.runnerSlots ||
      requested.reviewEffort !== (probe === "reviewEffort" ? "baseline" : "verification") ||
      requested.reviewEffort !== effective.reviewEffort || requested.minutes !== 15 || effective.verificationMinutes !== 15 ||
      requested.authorReview !== crossRole || authors.length !== 4 ||
      requested.horizonDays !== 4 || requested.horizonDays !== intake.demand.length ||
      Boolean(requested.specialist) !== (probe === "specialist") ||
      Boolean(requested.independentSpecifications) !== (probe === "independentSpecifications") ||
      (requested.strategy ?? intake.testing.defaultStrategy) !== effective.strategy ||
      effective.strategy !== (generated ? "ai-generated" : "traditional-ci") ||
      effective.independentSpecifications !== (probe === "independentSpecifications"))
    throw new Error("Unmatched Study H assignment");
  const readiness = reviewReadiness(revisions);
  if (Object.entries(readiness).some(([key, count]) => v[key] !== count) ||
      v.accountingResidualHours !== 0 || v.obligationResidual !== 0 || v.obligationStart !== 0 ||
      !(Math.abs(v.scheduledHours - v.occupiedHours - v.blockedHours - v.idleHours) < 1e-8) ||
      v.arrivals !== intake.demand.flat().length || v.observedDays !== requested.horizonDays ||
      v.merges + v.unfinishedDemand !== v.arrivals || v.cleanMerges + v.defectiveMerges !== v.merges ||
      !Number.isInteger(v.activeAdopters) || v.activeAdopters < 0 || v.activeAdopters > effective.adopters)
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
  const staffing = endogenous.requested.reviewers;
  const block = inputs.get(seed) ?? { workload, rosters: new Map() };
  if (endogenous.matchedInputs.seed !== seed || block.workload !== workload ||
      block.rosters.has(staffing) && !sameRoster(endogenous.intendedReviewers, block.rosters.get(staffing)))
    throw new Error("Unmatched Study H intake");
  block.rosters.set(staffing, endogenous.intendedReviewers);
  inputs.set(seed, block);
  auditVerification(endogenous, arm, endogenous.matchedInputs);
  for (const [name, probe] of Object.entries(endogenous.probes ?? {}))
    auditVerification(probe, arm, endogenous.matchedInputs, name);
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

function spreadOf(cell, fixed, matched = false) {
  if (completionEstimand.models.some(name => cell?.[name] == null)) return null;
  const { spread } = completionCounts(cell.native, cell.twin, cell.portfolio, fixed.rows.length);
  if (cell.spread != null && cell.spread !== spread ||
      matched && completionEstimand.models.some(name => cell[name] !== fixed.models[name].values.completed))
    throw new Error("Unmatched ablation counts");
  return spread;
}

function partitionEffect(fixed, model) {
  const campaigns = new Set(fixed.rows.map(r => r.campaign));
  if (fixed.requested.reviewers !== campaigns.size || !Array.isArray(fixed.partitioned) ||
      fixed.partitioned.length !== campaigns.size) return null;
  let completed = 0;
  for (const pool of fixed.partitioned) {
    const values = pool[model];
    if (values?.completed == null) return null;
    const cohort = fixed.rows.filter(r => r.campaign === pool.campaign);
    const count = cohort.length;
    if (!campaigns.delete(pool.campaign) || values.requested !== count ||
        values.requestedHours !== cohort.reduce((n, r) => n + r.verificationHours, 0) || !Number.isSafeInteger(values.completed) ||
        values.completed < 0 || values.completed > count || values.outstanding !== count - values.completed ||
        values.eligibleHours !== fixed.models[model].values.eligibleHours / fixed.requested.reviewers)
      throw new Error("Unmatched campaign partition");
    completed += values.completed;
  }
  return completed - fixed.models[model].values.completed;
}

function ablations(rows) {
  const stages = ["workload", "calendars", "eligibility", "demand", "order"];
  const unsupported = [];
  const pairedMean = (name, read) => {
    const values = rows.map(({ fixed }) => read(fixed));
    if (values.every(Number.isFinite)) return mean(values);
    unsupported.push(name);
    return null;
  };
  const spread = byKey(stages, stage => pairedMean(stage, fixed =>
    spreadOf(fixed.alignment?.[stage], fixed, stage === "demand")));
  const interaction = pairedMean("calendarDemandInteraction", fixed => {
    const c = fixed.alignment?.calendarDemand;
    if (completionEstimand.models.some(name => c?.calendar?.[name] != null && fixed.alignment.eligibility?.[name] != null &&
        c.calendar[name] !== fixed.alignment.eligibility[name])) throw new Error("Unmatched calendar ablation counts");
    const cells = ["both", "demand", "calendar", "neither"].map(key => spreadOf(c?.[key], fixed, key === "both"));
    return cells.every(Number.isFinite) ? cells[0] - cells[1] - cells[2] + cells[3] : null;
  });
  return {
    meanCompletionSpread: spread,
    calendarDemandInteraction: interaction,
    partitionMinusShared: byKey(["twin", "portfolio"], name =>
      pairedMean(`partitionMinusShared.${name}`, fixed => partitionEffect(fixed, name))),
    unsupported,
    nativeNonInspectionHours: mean(rows.map(({ fixed }) =>
      fixed.models.native.values.occupiedHours - fixed.models.native.values.deliveredHours)),
  };
}

function matchedIncident({ defect, evidence, repair }) {
  if (!defect || !evidence || !repair) return false;
  const [confirmed, revision, channel, strategy, , detector, check] = JSON.parse(evidence);
  const [repository, change, kind, next, author] = JSON.parse(repair);
  return channel === "incident" && strategy === "production-incident" && detector === "production" &&
    check?.startsWith("deployment:") && confirmed === defect && repository === "parcel" &&
    change && author && kind === "repair" && Number.isSafeInteger(revision) && revision >= 0 &&
    next === revision + 1 && defectIdentityId(change, revision) === defect;
}

function economicComparisons(panel, fixed) {
  const { inputs, services, actions, twin, enterprise, gameplay: game } = panel;
  const native = fixed.accounting;
  const ids = ["recurring", "assisted", "supervision", "ci", "maintenance", "recovery", "escape",
    "template-0", "links-0", "archive-0"];
  if (panel.version !== 1 || !panel.treatment || panel.digest !== fingerprint(inputs) ||
      inputs.length !== ids.length || services.length !== ids.length ||
      ids.some((id, i) => id !== inputs[i].id || id !== services[i].id) ||
      !matchedIncident(panel) ||
      actions.length !== 3 || reconcileEconomics(actions).transactions !== 3 ||
      new Set(actions.map(a => a.run)).size !== 3 ||
      actions.some(a => a.stage !== "settled" || a.source !== "actions" || a.automation !== "ci" ||
        a.repository !== "enterprise/r1" || a.currency !== "runner-cost-unit" ||
        a.id !== transactionId("actions", a.repository, a.run, a.attempt)) ||
      !Number.isFinite(twin.debt) || twin.debt <= 0 || !(enterprise.committed > 0) || !(game.cash < 0))
    throw new Error("Unmatched economic panel");
  const [manual, assist, supervise, ci, upkeep, retry, escape, ...shared] = services;
  const allocation = sum(shared.map(r => r.expenditure));
  const comparisons = [];
  function compare(scenario, reference, candidate, metric, left, right, reason = null) {
    if (!Number.isFinite(left) || !(Number.isFinite(right) || reason && right === null))
      throw new Error("Invalid economic observation");
    const difference = right === null ? null : right - left;
    const classification = reason ?? (Math.abs(difference) <= 1e-8 ? "exact-equivalence" :
      candidate === "journal" ? "implementation-defect" : "unexplained-divergence");
    comparisons.push({ scenario, reference, candidate, metric, left, right, difference, classification });
  }
  compare("recurring", "native", "journal", "occupiedHours", fixed.values.occupiedHours, native.quantities.humanHours);
  compare("recurring", "native", "campaign", "payroll", native.currencies.coin.expenditure, null, "measurement-incompatibility");
  compare("recurring", "gameplay", "campaign", "humanHours", inputs[0].hours, manual.humanHours);
  compare("recurring", "gameplay", "campaign", "payroll", game.payroll, manual.expenditure);
  compare("recurring", "gameplay", "campaign", "alternativeWage", game.payroll, manual.humanHours * 90, "configuration-difference");
  compare("assisted", "gameplay", "campaign", "humanHours", inputs[1].hours, assist.humanHours);
  compare("assisted", "gameplay", "campaign", "supervision", inputs[2].hours, supervise.humanHours);
  compare("assisted", "gameplay", "twin", "credits", inputs[1].credits, twin.credits);
  compare("assisted", "gameplay", "twin", "supervision", inputs[2].hours, null, "measurement-incompatibility");
  compare("ci", "actions", "campaign", "runnerHours", actions[0].quantities.runnerHours, ci.runnerHours);
  compare("ci", "actions", "twin", "runnerHours", actions[0].quantities.runnerHours, twin.runnerHours);
  compare("ci", "actions", "campaign", "matchedTariff", actions[0].amounts.expenditure, ci.expenditure);
  compare("maintenance", "gameplay", "campaign", "humanHours", inputs[4].hours, upkeep.humanHours);
  compare("recovery", "actions", "campaign", "failedAndRetryCost", sum(actions.slice(1).map(a => a.amounts.expenditure)), retry.expenditure);
  compare("escape", "gameplay", "campaign", "remediation", game.remediation, escape.expenditure);
  compare("escape", "gameplay", "twin", "remediatedHours", inputs[6].hours, null, "intentional-fidelity-difference");
  compare("shared", "gameplay", "campaign", "allocation", game.allocation, allocation);
  compare("shared", "gameplay", "campaign", "netValue", game.netValue,
    investmentReturn(game.gross, sum(shared.map(r => r.humanHours)), 60, allocation).netValue);
  compare("insolvency", "gameplay", "journal", "cash", game.cash, game.journal.revenue - game.journal.expenditure);
  compare("insolvency", "gameplay", "journal", "committed", game.committed, game.journal.committed);
  compare("insolvency", "enterprise", "journal", "unpaidInvestment", enterprise.committed, enterprise.journal.committed);
  compare("insolvency", "enterprise", "journal", "expenditure", enterprise.actual, enterprise.journal.expenditure);
  return comparisons;
}

function activityReport(rows) {
  const cells = rows.filter(r => r.arm === "A").sort((a, b) => a.seed - b.seed).map(r => r.activity);
  return byKey(spatialProtocol.policies, mode => {
    const series = cells.map(c => c[mode]);
    const policy = activityPolicy(mode);
    for (const t of series) {
      if (canonical(t.policy) !== canonical(policy) || t.incident !== 600 || t.meeting !== 900 ||
          t.scheduled !== 8 * 3600 || t.occupied + t.blocked + t.idle !== t.scheduled ||
          t.escalation !== (mode === "coordination" ? spatialProtocol.incidentEscalationMinutes * 60 : 0) ||
          t.submitted !== Number(t.leadHours != null) ||
          !["legacy", "physical"].includes(mode) && t.physical !== 0)
        throw new Error("Unreconciled incident response panel");
    }
    return { policy, means: byKey(Object.keys(series[0]).filter(k => k !== "policy"), key =>
      series.every(t => Number.isFinite(t[key])) ? mean(series.map(t => t[key])) : null) };
  });
}

export function convergenceReport(trials, seeds, protocol = null) {
  if (trials.length !== seeds.length * 4 || !seeds.length)
    return { status: "inconclusive", headline: "A complete A-D block per seed is required." };
  const evidence = trials.map(t => t.state?.evidence ? JSON.parse(t.state.evidence) : null);
  if (evidence.some(r => !r?.fixed || !r?.endogenous?.effective?.strategy || r.endogenous.values?.readyRevisions == null ||
      !r.endogenous.revisions || !r.endogenous.intendedReviewers || !r.fixed.models?.native?.service || !r.endogenous.service))
    return { status: "unsupported", headline: "Missing matched review, roster, service, testing strategy or readiness evidence. Rerun the complete panel." };
  const inputs = new Map();
  const rows = trials.map((trial, i) => audit(trial, evidence[i], inputs));
  const version = protocol ?? trials[0].state.measurementVersion ?? 1;
  if (![1, 2].includes(version) || trials.some(({ config, state }, i) =>
    (config.measurementVersion ?? 1) !== version || (state.measurementVersion ?? 1) !== version ||
    !!rows[i].spatial !== (version === 2) || !!rows[i].adoption !== (version === 2) ||
    !!rows[i].activity !== (version === 2 && rows[i].arm === "A")))
    throw new Error("Unmatched work-transition protocol");
  if (inputs.size !== seeds.length || seeds.some(seed => !inputs.has(seed))) throw new Error("Unmatched convergence seeds");
  const reviewerService = reviewerServiceReport(rows);
  const panels = rows.filter(r => r.arm === "A" && r.economics);
  if (panels.length && panels.length !== seeds.length || rows.some(r => r.arm !== "A" && r.economics))
    throw new Error("Incomplete economic panel");
  const counts = {};
  const economics = panels.map(({ seed, economics, fixed }) => {
    if (seed !== economics.seed || economics.treatment !== panels[0].economics.treatment)
      throw new Error("Unmatched economic treatment");
    const comparisons = economicComparisons(economics, fixed.models.native);
    for (const { classification } of comparisons) counts[classification] = (counts[classification] ?? 0) + 1;
    return { seed, digest: economics.digest, comparisons };
  });
  const spatial = version === 2 && { ...spatialReport(rows), activity: activityReport(rows), adoption: adoptionReport(rows) };
  const fixed = compareConvergence(rows.flatMap(({ seed, arm, fixed }) =>
    Object.entries(fixed.models).map(([model, { values }]) =>
      ({ seed, arm, model, mode: fixed.mode, digest: fixed.digest, values }))), fixedMetrics);
  const verification = compareConvergence(rows.map(({ seed, arm, endogenous }) =>
    ({ seed, arm, model: "native", mode: endogenous.mode, digest: fingerprint(endogenous.matchedInputs),
      values: endogenous.values })), verificationMetrics);
  const access = rows.filter(r => r.arm === "B").sort((a, b) => a.seed - b.seed);
  const probes = byKey(["authorReview", "reviewEffort", "runnerSlots", "specialist", "strategy", "independentSpecifications"], name => {
    const reference = name === "independentSpecifications" ? "strategy" : "B";
    const treatment = access.map(r => r.endogenous.probes?.[name]);
    const baseline = access.map(r => reference === "B" ? r.endogenous : r.endogenous.probes?.[reference]);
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
    economics: { panels: economics.length, status: economics.length === seeds.length ? "measured" : "unsupported", counts },
    ...(spatial && { spatial: { geographyFailures: spatial.geography.failures.length,
      remoteCleanMergeInteraction: spatial.adoption.modes.remote.interactions["B-A"].cleanMerges,
      remoteReversals: spatial.remote.reversals.length } }),
    reviewerService: {
      armD: byKey(["scheduledHours", "occupiedHours", "travelHours", "preparationHours", "inspectionHours",
        "cognitiveHours", "residualHours", "disagreementHours", "unattributedIntervals"],
      name => reviewerService.arms.D.fixed.time[name].mean),
      noTransit: reviewerService.arms.D.mechanisms.noTransit.completed,
      onsiteError: reviewerService.arms.D.approximation.shared.error.onsite.meanAbsolute,
      interpretation: reviewerService.interpretation,
    },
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
    fixed, completionComparability: completionComparability(fixed),
    verification, probes, reviewerService, economics, ...(version === 2 ? { spatial } : {}),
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
