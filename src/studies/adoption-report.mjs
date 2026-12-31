import { protocol, resolveTreatment, validateDesign } from "../engine/adoption-treatment.js";
import { fingerprint, reviewPanel, reviewReadiness } from "../engine/convergence-workload.js";
import { canonical } from "../engine/util.js";
import { adoptionFactorial } from "./adoption-factorial.mjs";
import { pairedDifference } from "./convergence.mjs";

const same = (a, b) => canonical(a) === canonical(b);
const close = (a, b) => Math.abs(a - b) < 1e-8;
const fraction = (n, d) => d ? n / d : null;

function audit({ arm, seed, config, state }) {
  const row = JSON.parse(state.evidence);
  const { resolved: t, effective: e, exercised: x, values: v, attempts, organization } = row;
  if (row.protocol !== protocol || row.seed !== seed || row.arm !== arm || t.arm !== arm ||
      !same(config, row.requested) || !same(t, resolveTreatment(config)) ||
      row.workloadDigest !== fingerprint(row.demand) || row.populationDigest !== fingerprint(row.population) ||
      !same(t.workTransition, e.movement) || e.reviewEffort !== t.reviewEffort || e.verificationMinutes !== t.minutes ||
      Object.entries(state).some(([key, value]) => key !== "evidence" && value !== (v[key] ?? -1)))
    throw new Error(`Unmatched adoption receipt: ${arm}/${seed}`);
  const inspecting = new Set();
  let requested = 0, inspection = 0, agents = 0;
  for (const a of attempts) {
    const q = a.quotation;
    const agent = row.agentRequests.includes(a.requestKey);
    if (agent) agents++;
    if (a.inspectionSeconds > 0) inspecting.add(a.actorId);
    const fixed = t.reviewEffort === "fixed" || agent && ["legacy", "verification"].includes(t.reviewEffort);
    if (!e.reviewerIds.includes(a.actorId) || q.policy !== t.reviewEffort || q.size !== a.size ||
        !(q.baseMinutes > 0 && q.size > 0 && q.architectureMinutes >= 0) ||
        (t.reviewEffort === "risk-based" ? ![t.minutes, 2 * t.minutes].includes(q.overrideMinutes) :
          q.overrideMinutes !== (fixed ? t.minutes : null)) ||
        q.minutes !== (q.overrideMinutes ?? q.baseMinutes) * q.size + q.architectureMinutes ||
        a.demandSeconds < q.minutes * 60 || !(a.inspectionSeconds >= 0 && a.serviceSeconds >= a.inspectionSeconds))
      throw new Error("Invalid realized review quotation or service");
    requested += q.minutes;
    inspection += a.inspectionSeconds;
  }
  if (agents !== x.agentAttempts || attempts.length - agents !== x.manualAttempts ||
      !same([...inspecting], x.inspectingReviewers) || v.assignedAttempts !== attempts.length ||
      !close(v.requestedInspectionHours, requested / 60) || !close(v.reviewInspectionHours, inspection / 3600) ||
      !close(v.qualifiedReviewerHours, organization.scheduledSeconds / 3600) || organization.residualSeconds ||
      v.verdicts !== attempts.filter(a => a.verdictAt !== null).length)
    throw new Error("Unreconciled adoption service");
  if (t.panel === "review-ready") {
    const panel = reviewPanel(seed, "D");
    if (!same(row.demand, panel.rows) || !same(row.inputs.calendar, panel.calendar) || row.inputs.cutoff !== panel.cutoff ||
        agents || e.reviewerIds.length !== t.reviewers || v.qualifiedReviewerHours !== t.reviewers * 6)
      throw new Error("Unmatched review-ready inputs");
    return row;
  }
  const { staff, economics, quality, inputs, tasks } = row;
  const readiness = reviewReadiness(row.revisions);
  if (inputs.seed !== seed || !same(row.demand.map(day => day.slice(0, 4)), inputs.demand) ||
      t.panel === "matched" && !same(row.demand, inputs.demand) ||
      v.arrivals !== row.demand.flat().length || v.arrivals !== v.unfinishedDemand + v.deliveredUnits ||
      e.adopters !== t.adopters || e.interactionStrategy !== t.interactionStrategy ||
      !same(e.agentDomains, t.available ? inputs.domains : []) || e.strategy !== t.strategy ||
      e.reviewers !== t.reviewers || !same(e.reviewerIds, staff.reviewerIds) || !same(e.repairerIds, staff.repairerIds) ||
      e.reviewerIds.some(id => !e.reviewerDomains[id]?.length || !e.reviewerTeams[id]) ||
      staff.staffing !== t.staffing || staff.reviewOnlyIds.length && (v.extraPeerTestingDecisions ||
        v.extraPeerTestingSessions || v.extraPeerRepairHours) ||
      t.staffing === "reallocation" && v.scheduledHours !== 192 ||
      v.accountingResidualHours || v.obligationResidual || !close(v.scheduledHours, v.occupiedHours + v.idleHours + v.blockedHours) ||
      Object.entries(readiness).some(([key, value]) => v[key] !== value) ||
      x.delegations !== v.delegations || !t.adopters && (agents || v.delegations || v.agentSubmissions) ||
      tasks.claims.length !== v.implementationClaims || tasks.assessments.length !== v.initialDefectExposures ||
      tasks.claims.some(a => a.matched !== (t.implementation === "matched")) ||
      tasks.assessments.some(a => a.matched !== (t.defects === "matched")))
    throw new Error(`Unmatched adoption exposure: ${arm}/${seed}`);
  if (v.escapeProbability !== fraction(v.escapedDefects, v.introducedDefects) ||
      v.costPerCleanMergeUsd !== fraction(v.modeledCostUsd, v.cleanMerges) ||
      quality.censoring.cutoffSeconds !== (9 + 24 * t.horizonDays) * 3600 ||
      economics.lifecycle.cutoffSeconds !== quality.censoring.cutoffSeconds ||
      !economics.reconciliation.conserved || Object.values(economics.reconciliation.residuals).some(n => !close(n, 0)) ||
      [staff, quality, economics].some(source => Object.entries(source.values).some(([k, value]) => v[k] !== value)))
    throw new Error("Unreconciled quality or economic observation");
  return row;
}

function replay(rows, seeds) {
  const metrics = {};
  for (const name of Object.keys(rows[0].values)) {
    const data = arm => seeds.map(seed => rows.find(r => r.seed === seed && r.arm === arm).values[name]);
    const effects = {};
    for (const contrast of ["C-A", "G-E", "E-A", "G-C"]) {
      const [left, right] = contrast.split("-");
      effects[contrast] = pairedDifference(data(left), data(right), 0, `review-ready:${name}:${contrast}`);
    }
    metrics[name] = { effects };
  }
  return { metrics };
}

const components = {
  acceleration: ["implementationHours", -1], amplification: ["readyObligations", 1],
  congestion: ["reviewWaitingHours", 1], dilution: ["inspectionPerReadyObligation", -1],
  deterioration: ["escapeProbability", 1], limitation: ["cleanMerges", -1],
};

function paradox(metrics, contrast) {
  return Object.fromEntries(Object.entries(components).map(([name, [metric, sign]]) => {
    const { decision, delta, ci95, nPairs } = metrics[metric].effects[contrast];
    const direction = decision === "increase" ? 1 : decision === "decrease" ? -1 : 0;
    const pattern = direction ? direction === sign ? "present" : "reversed" :
      decision === "practically-equivalent" ? name === "limitation" ? "flat" : "absent" : "inconclusive";
    return [name, { metric, pattern, delta, ci95, nPairs }];
  }));
}

export function adoptionReport(trials, seeds, armNames) {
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
    if (!same(block.map(r => r.arm).sort(), [...armNames].sort())) throw new Error("Missing or duplicate adoption cell");
    for (const r of block) {
      if (!same(r.requested, configs[r.arm]) || !same(r.inputs, block[0].inputs) ||
          panel !== "review-ready" && !same(r.economics.valuation, block[0].economics.valuation))
        throw new Error("Unmatched adoption scenarios");
      const x = r.exercised;
      if (!r.attempts.length || r.resolved.adopters && (!x.delegations || !x.agentAttempts) ||
          r.resolved.reviewers === 4 && !x.inspectingReviewers.some(id => ["gus", "hal"].includes(id)))
        inactive.push({ seed, arm: r.arm });
      (exposure[r.arm] ??= []).push({ seed, ...x, workloadDigest: r.workloadDigest, populationDigest: r.populationDigest });
    }
  }
  const base = { protocol, panel, treatments: Object.fromEntries(rows.map(r => [r.arm, r.resolved])), exposure, inactive };
  if (armNames.length === 1 || inactive.length) return { ...base, status: "unsupported",
    headline: "Single cell or inactive treatment. Inspect exposure; no factorial claim." };
  if (panel === "review-ready") return { ...base, status: "descriptive", ...replay(rows, seeds),
    headline: "Matched revisions: service contrasts only. No adoption or economic effect." };
  const { metrics, pilotBudget } = adoptionFactorial(rows, seeds);
  const patterns = Object.fromEntries(["B-A", "D-C", "F-E", "H-G"].map(key => [key, paradox(metrics, key)]));
  return { ...base, status: "descriptive", metrics, patterns, pilotBudget: panel === "matched" ? pilotBudget : null,
    headline: `${panel}: ${seeds.length} paired seeds. Pointwise intervals only; inspect clean delivery, censoring and modeled cost separately.` };
}
