import { validationStudyError } from "./definitions.mjs";
import { auditRun } from "./adoption-mechanisms.mjs";
import { holdout } from "./adoption-calibration.mjs";
import { adoptionFit } from "./adoption-fit.mjs";
import { adoptionFalsification } from "./adoption-falsification.mjs";
import { adoptionBreakpoints } from "./adoption-breakpoints.mjs";
import { adoptionDecisions } from "./adoption-decisions.mjs";
import { adoptionCongestion } from "./adoption-congestion.mjs";
import { adoptionEffort } from "./adoption-effort.mjs";
import { adoptionInvestment } from "./adoption-investment.mjs";
import { transferStudy } from "./adoption-transfer.mjs";
import { sha256Hex } from "./provenance.mjs";

const mapValues = (obj, read) => Object.fromEntries(Object.entries(obj).map(([key, value]) => [key, read(value, key)]));

function scorecard({ empirical, synthetic, decisions, falsification, breakpoints, effort, investment, congestion }) {
  const fit = decisions.fitted;
  const transfer = decisions.uncertainty?.structural.commonScope ?? decisions.commonScope;
  const misses = checks => checks && mapValues(checks, arm => Object.keys(arm).filter(k => arm[k].outside));
  const counterexamples = panel => mapValues(panel, metric => metric.counterexamples);
  const { implementationSavedHours, nonImplementationAddedHours, occupiedSavedHours, sensitivity } = effort.contrasts["B-A"];
  const overlap = congestion.contrasts.flatMap(c => c.arrivalOverlap);
  return {
    empirical: { status: empirical.status, reason: empirical.reason, eligibleWorkplacePopulation: null },
    synthetic: { status: synthetic.status, classes: synthetic.identifiability.classes.length,
      population: synthetic.population, priorMisses: misses(synthetic.priorPredictive),
      posteriorMisses: misses(synthetic.posteriorPredictive), holdoutMisses: misses(synthetic.holdout) },
    D1: { implementationSavedHours, nonImplementationAddedHours, occupiedSavedHours,
      profilesWithHigherLabor: sensitivity.filter(p => p.netHoursSaved < 0).map(p => p.profile) },
    D2: breakpoints.map(({ minutes, points, reversals }) => ({ minutes,
      hazardGrid: points.map(p => p.agentHazard),
      warning: points.map(p => p.congestionWarning),
      warningShare: points.map(p => p.warningShare),
      effects: mapValues(reversals, (_, key) => points.map(p => p.cleanMerges[key].delta)),
      reversals })),
    D3: { comparisons: overlap.length,
      withJointArrivalSupport: overlap.filter(r => r.burstinessAndVolume.nPairs > 0).length,
      waiting: congestion.contrasts.filter(c => c.contrast === "B-A").map(({ controls, waiting }) => ({
        staffing: controls.staffing, specialist: Boolean(controls.specialist), implementation: controls.implementation,
        days: controls.horizonDays, drain: Boolean(controls.drain), ...waiting })) },
    D4: { source: synthetic.source, status: decisions.status, effects: fit?.effects ?? null, expectedRegret: fit?.expectedRegret ?? null,
      capacity: decisions.verificationVsAgentCapacity ?? null, simulation: decisions.uncertainty?.simulation ?? null,
      sensitivity: decisions.priorSensitivity ? mapValues(decisions.priorSensitivity, s => s.effects) : null },
    D5: mapValues({ admissions: transfer.admissions, size: transfer.size }, scope =>
      mapValues(scope.endpoints.completed.transfer, adapter => ({
        rankingAgreement: adapter.rankingAgreement, interactionError: adapter.errors.effects.interaction }))),
    testing: mapValues(investment.modes, ({ totals }, mode) => ({
      investments: totals.investments, generated: totals.generated, accepted: totals.accepted, executions: totals.executions,
      usefulExecutions: totals.usefulExecutions, independentDetections: totals.independentDetections,
      correlatedDetections: totals.correlatedDetections, unknownDetections: totals.unknownDetections,
      exclusiveFirstDetections: totals.exclusiveFirstDetections, maintenanceHours: totals.maintenanceHours,
      maintenanceBacklogUsd: totals.maintenanceBacklogUsd, cleanMergesChange: investment.contrasts[mode]?.cleanMerges ?? null,
      netValueChangeUsd: investment.contrasts[mode]?.netValueUsd ?? null })),
    split: falsification.split,
    qualification: falsification.qualification,
    counterexamples: { development: counterexamples(falsification.development), holdout: counterexamples(falsification.holdout) },
    negativeControls: falsification.negativeControls,
  };
}

export function auditedPanels(specs, runIds, loadRun) {
  const names = Object.keys(specs);
  if (!Array.isArray(runIds) || runIds.length !== names.length || new Set(runIds).size !== names.length)
    throw validationStudyError(`Expected ${names.length} distinct completed calibration runs.`);
  const points = new Map();
  for (const id of runIds) {
    const record = loadRun(id);
    const name = names.find(k => specs[k].id === record.manifest.studyId);
    if (!name || points.has(name) || id !== record.manifest.runId)
      throw validationStudyError(`Unexpected or duplicate calibration run: ${id}`);
    points.set(name, { receipt: auditRun(record, specs[name]), trials: record.trials });
  }
  const runs = Object.fromEntries(names.map(k => [k, points.get(k).receipt]));
  if (names.some(k => runs[k].node !== runs.native.node ||
      k !== "transfer" && runs[k].implementation !== runs.native.implementation))
    throw validationStudyError("Inconsistent native calibration workers or Node versions.");

  return { runs, transfer: points.get("transfer").trials,
    decoded: Object.fromEntries(names.filter(k => k !== "transfer").map(k =>
      [k, points.get(k).trials.map(t => JSON.parse(t.state.evidence))])) };
}

export function analyzeCalibration({ specs, protocol }, runIds, loadRun) {
  const { runs, transfer, decoded } = auditedPanels(specs, runIds, loadRun);
  const names = Object.keys(specs);
  const panels = names.filter(k => k !== "transfer");
  const rows = keys => keys.flatMap(k => decoded[k]);
  const select = prefix => rows(panels.filter(k => k.startsWith(prefix)));
  const grid = select("grid-");
  const empirical = adoptionFit(grid);
  const synthetic = adoptionFit(grid, { synthetic: { agentHazard: 1, minutes: 15 } });
  const populationDigest = sha256Hex(synthetic.population);
  const falsification = adoptionFalsification(grid);
  const evaluation = grid.filter(row => holdout.includes(row.seed));
  const isolation = Object.values(falsification.negativeControls).every(c => !c.mismatches.length);
  const decisions = isolation && synthetic.population.length
    ? adoptionDecisions(evaluation, synthetic.population, transfer, select("capacity-"))
    : { status: "abstain", reason: isolation ? synthetic.status : "failed negative controls",
      commonScope: transferStudy(holdout, transfer) };
  const queuePanels = panels.filter(k => !/^(grid|capacity|testing)-/.test(k));
  const analysis = {
    protocol, status: "exploratory",
    scope: "Synthetic recovery and decision replay only. No workplace posterior or staffing recommendation.",
    empirical, synthetic, populationDigest, falsification, decisions,
    breakpoints: adoptionBreakpoints(evaluation),
    effort: adoptionEffort(rows(["native"])),
    congestion: adoptionCongestion(rows(queuePanels)),
    investment: adoptionInvestment(select("testing-")),
  };
  return { ...analysis, runs, scorecard: scorecard(analysis), analysisDigest: sha256Hex(analysis) };
}
