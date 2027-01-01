import { observationProtocol, resolveTreatment, validateDesign } from "./adoption-treatment.js";
import { availableSeconds, DAY, HOUR, WORK_START } from "./playbooks/calendar.js";
import { fingerprint, reviewPanel, reviewReadiness } from "./convergence-workload.js";
import { canonical } from "./util.js";
import { exerciseAdoption, inactiveAdoption, reinspectionHours, reviewExposure } from "./adoption-exposure.js";
import { reviewRequestKey } from "./playbooks/review-ledger.js";
import { adoptionFactorial } from "./adoption-factorial.js";
import { pairedDifference } from "./paired-difference.js";

const same = (a, b) => canonical(a) === canonical(b);
const close = (a, b) => Math.abs(a - b) < 1e-8;
const fraction = (n, d) => d ? n / d : null;

function audit({ arm, seed, config, state }) {
  const row = JSON.parse(state.evidence);
  const { resolved: t, effective: e, exercised: x, values: v, attempts, organization } = row;
  if (row.protocol !== observationProtocol(t) ||
      row.seed !== seed || row.arm !== arm || t.arm !== arm ||
      !same(config, row.requested) || !same(t, resolveTreatment(config)) ||
      row.workloadDigest !== fingerprint(row.demand) || row.populationDigest !== fingerprint(row.population) ||
      !same(t.workTransition, e.movement) || e.reviewEffort !== t.reviewEffort || e.verificationMinutes !== t.minutes ||
      Object.entries(state).some(([key, value]) => key !== "evidence" && value !== (v[key] ?? -1)))
    throw new Error(`Unmatched adoption receipt: ${arm}/${seed}`);
  const requests = new Map(t.panel === "review-ready"
    ? row.demand.map(r => [reviewRequestKey(r.id, 0, r.revision), r.repository])
    : row.revisions.map(r => [r.key, r.repo]));
  for (const a of attempts) {
    const q = a.quotation;
    const agent = row.agentRequests.includes(a.requestKey);
    const fixed = t.reviewEffort === "fixed" || agent && ["legacy", "verification"].includes(t.reviewEffort);
    if (!requests.has(a.requestKey) || requests.get(a.requestKey) !== a.repositoryId ||
        a.requestKey !== reviewRequestKey(a.pull, a.revision, a.head, a.episode) ||
        !e.reviewerIds.includes(a.actorId) || q.policy !== t.reviewEffort || q.size !== a.size ||
        t.policy === "guarded" && t.panel !== "review-ready" && a.approvalSeats !== 1 ||
        !(q.baseMinutes > 0 && q.size > 0 && q.architectureMinutes >= 0) ||
        (t.reviewEffort === "risk-based" ? ![t.minutes, 2 * t.minutes].includes(q.overrideMinutes) :
          q.overrideMinutes !== (fixed ? t.minutes : null)) ||
        q.minutes !== (q.overrideMinutes ?? q.baseMinutes) * q.size + q.architectureMinutes ||
        a.demandSeconds < q.minutes * 60 || !(a.inspectionSeconds >= 0 && a.serviceSeconds >= a.inspectionSeconds))
      throw new Error("Invalid realized review quotation or service");
  }
  const service = reviewExposure(attempts, organization, v.readyObligations);
  const exercised = exerciseAdoption(row);
  if (exercised.agentAttempts !== x.agentAttempts || exercised.manualAttempts !== x.manualAttempts ||
      !same(exercised.inspectingReviewers, x.inspectingReviewers) || Object.entries(service).some(([key, value]) => v[key] !== value) ||
      organization.residualSeconds !== 0 ||
      organization.scheduledSeconds !== organization.occupiedSeconds + organization.idleSeconds + organization.blockedSeconds)
    throw new Error("Unreconciled adoption service");
  if (t.panel === "review-ready") {
    const panel = reviewPanel(seed, "D");
    if (!same(row.demand, panel.rows) || !same(row.inputs.calendar, panel.calendar) || row.inputs.cutoff !== panel.cutoff ||
        x.agentAttempts || !same(e.reviewerIds, ["eli", "fay", "gus", "hal"].slice(0, t.reviewers)) ||
        v.readyObligations !== panel.rows.length || v.qualifiedReviewerHours !== t.reviewers * 6)
      throw new Error("Unmatched review-ready inputs");
    return row;
  }
  const { staff, economics, quality, inputs, tasks } = row;
  for (const key of ["noPreparation", "noInterruption"]) {
    if (!t[key]) continue;
    const count = row.reviewBypasses?.[key] ?? 0;
    if (!row.reviewBypasses || !Number.isSafeInteger(count) || count < 0)
      throw new Error(`Missing review intervention exposure: ${arm}/${seed}`);
  }
  const funnel = row.testingFunnel;
  if (t.testingMode && (funnel?.mode !== t.testingMode || funnel.generated !== v.generatedCandidates ||
      funnel.independentSpecifications !== e.independentSpecifications || e.independentSpecifications !== Boolean(t.independentSpecifications) ||
      t.testingMode === "matched-regions" && !same(funnel.componentIds, [...new Set(inputs.demand.flat().flatMap(task => task.slice(4)))]) ||
      !Array.isArray(funnel.opportunities) || funnel.opportunities.length !== funnel.generated ||
      new Set(funnel.opportunities).size !== funnel.generated))
    throw new Error(`Unmatched adoption testing exposure: ${arm}/${seed}`);
  const authors = ["ada", "bea", "cam", "dev"];
  const hazards = tasks.assessments.flatMap(a => a.initialHazard ? [a.initialHazard] : []);
  if (hazards.length !== (t.agentHazard === undefined ? 0 : v.agentSubmissions) ||
      hazards.some(h => h.ratio !== t.agentHazard || !(h.humanIntensity >= 0) ||
        h.intensity !== h.humanIntensity * h.ratio) ||
      t.extraSession && authors.some(id => row.population[id].sessionLimit !== 2) ||
      t.specialist && !same(e.reviewerDomains.eli, ["api"]))
    throw new Error(`Unmatched calibration exposure: ${arm}/${seed}`);
  const reviewers = ["eli", "fay", "gus", "hal"].slice(0, t.reviewers);
  const reviewOnly = ["review-only", "reallocation"].includes(t.staffing) ? reviewers.slice(2) : [];
  const roster = t.staffing === "cross-trained" ? authors.concat(reviewers) : reviewers;
  const readiness = reviewReadiness(row.revisions);
  const scheduledPerPerson = (availableSeconds(WORK_START + DAY * t.horizonDays, null) -
    availableSeconds(WORK_START, null)) / HOUR;
  const exogenous = t.panel === "matched" ? row.demand : row.demand.map(day => day.slice(0, 4));
  if (inputs.seed !== seed || !same(exogenous, inputs.demand) ||
      v.arrivals !== row.demand.flat().length || v.arrivals !== v.unfinishedDemand + v.deliveredUnits ||
      e.adopters !== t.adopters || e.interactionStrategy !== t.interactionStrategy ||
      !same(e.authors, authors) || !same(e.delegateIds, authors.slice(0, t.adopters)) ||
      !same(e.reviewerIds, roster) || !same(staff.reviewOnlyIds, reviewOnly) ||
      !same(e.repairerIds, t.staffing === "shared" ? reviewers : reviewers.slice(0, 2)) ||
      !same(staff.testingIds, [...authors, ...reviewers].filter(id => !reviewOnly.includes(id))) ||
      e.runnerSlots !== t.runnerSlots || e.assumptions.runnerSlots !== t.runnerSlots ||
      e.assumptions.testing.defaultStrategy.name !== t.strategy ||
      t.policy === "guarded" && (e.assumptions.requiredReviewers !== 1 || e.assumptions.additionalReview ||
        row.revisions.some(r => r.obligations.length !== 1)) ||
      !same(e.agentDomains, t.available ? inputs.domains : []) || e.strategy !== t.strategy ||
      e.reviewers !== t.reviewers || !same(e.reviewerIds, staff.reviewerIds) || !same(e.repairerIds, staff.repairerIds) ||
      e.reviewerIds.some(id => !same(e.reviewerDomains[id], Object.keys(row.population[id].skills)) ||
        e.reviewerTeams[id] !== row.population[id].team) ||
      attempts.some(a => !e.reviewerDomains[a.actorId].includes(a.domain)) ||
      staff.staffing !== t.staffing || staff.reviewOnlyIds.length && (v.extraPeerTestingDecisions ||
        v.extraPeerTestingSessions || v.extraPeerRepairHours) ||
      v.scheduledHours !== scheduledPerPerson * (t.staffing === "reallocation" ? 6 : authors.length + reviewers.length) ||
      !close(v.qualifiedReviewerHours, roster.reduce((n, id) => n + staff.scheduledHoursByActor[id], 0)) ||
      v.reinspectionHours !== reinspectionHours(attempts) ||
      v.accountingResidualHours || v.obligationResidual || !close(v.scheduledHours, v.occupiedHours + v.idleHours + v.blockedHours) ||
      Object.entries(readiness).some(([key, value]) => v[key] !== value) ||
      x.delegations !== v.delegations || tasks.claims.filter(a => a.action === "delegate").length !== x.delegations ||
      x.generatedCandidates !== v.generatedCandidates ||
      x.matchedClaims !== v.matchedImplementationClaims || x.matchedDefects !== v.matchedDefectExposures ||
      !t.adopters && (x.agentAttempts || v.delegations || v.agentSubmissions) ||
      tasks.claims.length !== v.implementationClaims || tasks.assessments.length !== v.initialDefectExposures ||
      tasks.claims.filter(a => a.matched).length !== x.matchedClaims ||
      tasks.assessments.filter(a => a.matched).length !== x.matchedDefects ||
      tasks.claims.some(a => a.matched !== (t.implementation === "matched")) ||
      tasks.assessments.some(a => a.matched !== (t.defects === "matched")))
    throw new Error(`Unmatched adoption exposure: ${arm}/${seed}`);
  const { journal, valuation, lifecycle } = economics;
  const counts = distribution => Object.values(distribution).reduce((n, count) => n + count, 0);
  if (v.escapeProbability !== fraction(v.escapedDefects, v.introducedDefects) ||
      counts(quality.severityDistribution.introduced) !== v.introducedDefects ||
      counts(quality.severityDistribution.escaped) !== v.escapedDefects ||
      v.censoredDefects !== quality.censoring.openDefects || v.cleanMerges + v.defectiveMerges !== v.merges ||
      v.escapedDefectsPerAcceptedChange !== fraction(v.escapedDefects, v.merges) ||
      v.escapedDefectsPerDeliveredUnit !== fraction(v.escapedDefects, v.deliveredUnits) ||
      v.cashExpenditureCoins !== journal.currencies.coin.expenditure || v.cashSavingsUsd !== null ||
      v.reservedPayrollCoins !== journal.currencies.coin.reserved ||
      journal.unattributed !== 0 || !close(v.occupiedHours, journal.quantities.humanHours) ||
      !close(v.payrollAllocationUsd, v.scheduledHours * valuation.hourlyEngineeringCost) ||
      !close(v.runnerCostUsd, (journal.quantities.runnerHours + lifecycle.activeRunnerSeconds / 3600) * 60 * valuation.runnerCostPerMinute) ||
      !close(v.modeledCostUsd, v.payrollAllocationUsd + v.runnerCostUsd + v.agentCostUsd + v.incidentRemediationUsd + v.escapedLiabilityUsd) ||
      !close(v.netValueUsd, v.cleanMerges * valuation.cleanMergeValueUsd - v.modeledCostUsd) ||
      v.costPerCleanMergeUsd !== fraction(v.modeledCostUsd, v.cleanMerges) ||
      quality.censoring.cutoffSeconds !== (9 + 24 * t.horizonDays) * 3600 ||
      economics.lifecycle.cutoffSeconds !== quality.censoring.cutoffSeconds ||
      !economics.reconciliation.conserved || Object.values(economics.reconciliation.residuals).some(n => !close(n, 0)) ||
      [staff, quality, economics].some(source => Object.entries(source.values).some(([k, value]) => v[k] !== value)))
    throw new Error("Unreconciled quality or economic observation");
  return row;
}

export function adoptionEffect(report, metric, candidate, reference) {
  if (report.status !== "descriptive") return null;
  const effects = report.metrics[metric]?.effects;
  const direct = effects?.[`${candidate}-${reference}`];
  if (direct) return direct;
  const reverse = effects?.[`${reference}-${candidate}`];
  if (!reverse) return null;
  return { nPairs: reverse.nPairs, delta: reverse.delta === null ? null : -reverse.delta,
    ci95: reverse.ci95 ? [-reverse.ci95[1], -reverse.ci95[0]] : null,
    decision: reverse.decision === "increase" ? "decrease" : reverse.decision === "decrease" ? "increase" : reverse.decision };
}

function replay(rows, seeds) {
  /** @type {Record<string, { effects: Record<string, ReturnType<typeof pairedDifference>> }>} */
  const metrics = {};
  for (const name of Object.keys(rows[0].values)) {
    const data = arm => seeds.map(seed => rows.find(r => r.seed === seed && r.arm === arm).values[name]);
    const effects = Object.fromEntries(["C-A", "G-E", "E-A", "G-C"].map(contrast => {
      const [left, right] = contrast.split("-");
      return [contrast, pairedDifference(data(left), data(right), 0, `review-ready:${name}:${contrast}`)];
    }));
    metrics[name] = { effects };
  }
  return { metrics };
}

const components = {
  acceleration: ["implementationDemandPerClaim", -1], humanDisplacement: ["implementationHours", -1],
  amplification: ["readyObligations", 1], congestion: ["reviewWaitingHours", 1],
  coverage: ["inspectionPerReadyObligation", -1], dilution: ["inspectionPerCompletedSize", -1],
  deterioration: ["escapeProbability", 1], limitation: ["cleanMerges", -1],
};

function paradox(metrics, contrast) {
  return Object.fromEntries(Object.entries(components).map(([name, [metric, sign]]) => {
    const { decision, delta, ci95, nPairs } = metrics[metric].effects[contrast];
    const direction = decision === "increase" ? 1 : decision === "decrease" ? -1 : 0;
    const censored = name === "deterioration" && [...contrast.split("-")].some(arm => metrics.censoredDefects.arms[arm].mean > 0);
    const pattern = censored ? "inconclusive" : direction ? direction === sign ? "present" : "reversed" :
      decision === "practically-equivalent" && metric !== "cleanMerges" ? "absent" : "inconclusive";
    return [name, { metric, pattern, delta, ci95, nPairs, censored }];
  }));
}

export function adoptionReport(trials, seeds, armNames, selected = null, options = {}) {
  if (options.analysis !== undefined && options.analysis !== "phase-2g")
    throw new Error("Unknown adoption analysis");
  if (!trials.length || trials.length !== seeds.length * armNames.length)
    return { status: "incomplete", headline: "Incomplete adoption block; no paired inference." };
  const rows = trials.map(audit);
  const configs = Object.fromEntries(rows.map(r => [r.arm, r.requested]));
  validateDesign(configs);
  const panel = rows[0].resolved.panel;
  const exposure = {};
  const inactive = [];
  for (const seed of seeds) {
    const block = rows.filter(r => r.seed === seed);
    const draws = new Map();
    function match(key, value) {
      if (draws.has(key) && !same(draws.get(key), value)) throw new Error("Unmatched adoption causal draw");
      draws.set(key, value);
    }
    if (!same(block.map(r => r.arm).sort(), [...armNames].sort())) throw new Error("Missing or duplicate adoption cell");
    for (const r of block) {
      if (!same(r.requested, configs[r.arm]) || !same(r.inputs, block[0].inputs) ||
          panel !== "review-ready" && (!same(r.economics.valuation, block[0].economics.valuation) ||
            !same(r.effective.assumptions, block[0].effective.assumptions)))
        throw new Error("Unmatched adoption scenarios");
      for (const c of r.tasks?.claims ?? []) if (c.matched) match(`claim:${c.target}`, [c.base, c.delay]);
      for (const d of r.tasks?.assessments ?? []) if (d.matched) match(`defect:${d.target}`, [d.quality, d.defects]);
      for (const [id, profile] of Object.entries(r.population)) {
        const { interactionStrategy, calendar, ...attributes } = profile;
        match(`person:${id}`, attributes);
      }
      if (inactiveAdoption(r)) inactive.push({ seed, arm: r.arm });
      (exposure[r.arm] ??= []).push({ seed, ...r.exercised, workloadDigest: r.workloadDigest, populationDigest: r.populationDigest });
    }
  }
  const base = { protocol: rows[0].protocol, panel, treatments: Object.fromEntries(rows.map(r => [r.arm, r.resolved])), exposure, inactive };
  if (armNames.length === 1 || inactive.length) return { ...base, status: "unsupported",
    headline: "Single cell or inactive treatment. Inspect exposure; no factorial claim." };
  if (options.analysis === "phase-2g" && (
    [...armNames].sort().join("") !== "ABCDEFGH" ||
    rows.some(({ resolved: t }) => t.panel !== "matched" || t.horizonDays !== 4 || t.testingMode || t.agentHazard !== undefined || t.policy !== "guarded" ||
      t.implementation !== "native" || t.defects !== "native" || t.staffing !== "review-only" ||
      t.strategy !== "traditional-ci" || t.minutes !== 15 || t.workTransition.mode !== "remote" ||
      t.reviewEffort !== ("CDGH".includes(t.arm) ? "fixed" : "baseline"))
  )) throw new Error("Phase 2G analysis requires its preregistered adoption protocol");
  if (panel === "review-ready") return { ...base, status: "descriptive", ...replay(rows, seeds),
    headline: "Matched revisions: service contrasts only. No adoption or economic effect." };
  const keys = selected && new Set([...selected, "cleanMerges", "censoredDefects", ...Object.values(components).map(([metric]) => metric)]);
  const series = keys ? rows.map(({ arm, seed, values }) => ({
    arm, seed, values: Object.fromEntries([...keys].map(key => [key, values[key]])),
  })) : rows;
  const { metrics, pilotBudget, phase2g } = adoptionFactorial(series, seeds, options);
  for (const effect of Object.values(metrics.cleanMerges.effects))
    if (effect.decision === "practically-equivalent") effect.decision = "inconclusive";
  const patterns = Object.fromEntries(["B-A", "D-C", "F-E", "H-G"].map(key => [key, paradox(metrics, key)]));
  return { ...base, status: "descriptive", metrics, patterns, pilotBudget: panel === "matched" ? pilotBudget : null,
    ...(options.analysis === "phase-2g" && { phase2g }),
    headline: `${panel}: ${seeds.length} paired seeds. Exploratory pointwise intervals only; inspect clean delivery, censoring and modeled cost separately.` };
}
