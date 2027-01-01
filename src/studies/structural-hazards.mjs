import { isDeepStrictEqual as same } from "node:util";
import { resolveTreatment } from "../engine/adoption-treatment.js";
import { group, mean, ratio, sum } from "../engine/experiment-statistics.js";
import { defectCount, intensity } from "../engine/playbooks/quality.js";
import { random } from "../engine/util.js";
import { calibrationPanels, hazards, holdout, minutes } from "./adoption-calibration.mjs";
import { productionMetrics } from "./adoption-production.mjs";

const arms = "ABEF";
const key = ({ seed, arm, resolved: r }) => `${seed}/${arm}/${r.minutes}/${r.agentHazard}`;
const risk = lambda => -Math.expm1(-lambda);

// Fixed code edits with room for another defect. Attempt receipts do not
// identify the ability and changed code size of every observed repair.
function repairControls(repair) {
  return [0, 1, 40].map(lines => {
    const lambda = intensity({ repair, burstStrengthPercent: 0 }, lines, repair.agentQuality, []);
    const counts = Array.from({ length: 256 }, (_, i) =>
      defectCount(lambda, random(`structural-repair:${i}`), repair.dispersion));
    return { lines, ability: repair.agentQuality, lambda, draws: counts.length,
      affected: counts.filter(Boolean).length, introductions: sum(counts) };
  });
}

// One observation per initial pull, even if it never reached review or had no findings.
function assessments(row) {
  const tasks = new Map(row.demand.flat().map(task => [task[0], task]));
  const pulls = new Map(row.quality.production.pulls.map(p => [p.pull, p]));
  const { assumptions } = row.effective;
  const result = row.tasks.assessments.map(a => {
    const p = pulls.get(a.pull);
    const [, assignee, domain] = tasks.get(a.target) ?? [];
    const skill = row.population[assignee]?.skills[domain];
    const h = a.initialHazard;
    const agent = Boolean(h);
    // Native four-day towns have no week-old burst history.
    const baseline = agent ? h.humanIntensity :
      intensity({ repair: assumptions.repair, burstStrengthPercent: 0 }, p.initialLines, a.quality, []);
    if (!Number.isFinite(skill) || skill < 70 || skill > 95 || !Number.isFinite(baseline) || baseline < 0 ||
        p.author && (p.author === "copilot") !== agent ||
        agent && (h.ratio !== row.resolved.agentHazard || h.intensity !== baseline * h.ratio))
      throw new Error(`Unmatched initial hazard ${key(row)}/${a.pull}`);
    return { agent, domain, skill, baseline, lambda: agent ? h.intensity : baseline,
      lines: p.initialLines, nominal: p.nominalLines, defects: a.defects.length };
  });
  const count = result.filter(p => p.agent).length;
  if (count !== row.values.agentSubmissions || !row.resolved.adopters && count ||
      assumptions.repair.dispersion !== 0 || row.quality.lineage.taskExposure.initialAssessmentReconciliation.status !== "reconciled")
    throw new Error(`Unreconciled hazard population ${key(row)}`);
  return result;
}

function exposure(pulls) {
  const defects = sum(pulls.map(p => p.defects));
  const lines = sum(pulls.map(p => p.lines));
  return {
    assessments: pulls.length, lines, defects, affected: pulls.filter(p => p.defects).length,
    humanIntensity: sum(pulls.map(p => p.baseline)), intensity: sum(pulls.map(p => p.lambda)),
    defectsPerAssessment: ratio(defects, pulls.length), defectsPer100Lines: ratio(100 * defects, lines),
  };
}

// Hold assessed opportunities fixed. These are Poisson incidence sensitivities, not
// alternative delivery trajectories. Shares are inherited neither by humans nor repairs.
function sensitivity(agent, sizeExponent) {
  const total = sum(agent.map(p => p.lambda));
  const weights = agent.map(p => p.lambda * (p.skill < 83 ? 1.5 : 0.5));
  const scale = ratio(total, sum(weights));
  const heterogeneous = weights.map(w => scale === null ? 0 : w * scale);
  const nominal = agent.every(p => p.nominal > 0 && [0, 1].includes(p.lines - p.nominal))
    ? agent.map(p => p.lambda * (p.nominal / p.lines) ** sizeExponent) : null;
  // Half of each marginal Poisson process is shared within domain. Two pulls
  // overlap on min(lambda_i, lambda_j)/2; their marginal risks do not change.
  let pairs = 0, independent = 0, shared = 0;
  for (const [i, a] of agent.entries()) for (const b of agent.slice(i + 1)) {
    if (a.domain !== b.domain) continue;
    pairs++;
    const both = risk(a.lambda) * risk(b.lambda);
    independent += both;
    shared += both + Math.exp(-a.lambda - b.lambda) * Math.expm1(Math.min(a.lambda, b.lambda) / 2);
  }
  return {
    expectedAffected: sum(agent.map(p => risk(p.lambda))),
    heterogeneousIntensity: sum(heterogeneous), heterogeneousAffected: sum(heterogeneous.map(risk)),
    noRetryIntensity: nominal && sum(nominal), noRetryAffected: nominal && sum(nominal.map(risk)),
    sameDomainPairs: pairs, independentBothAffected: ratio(independent, pairs),
    correlatedBothAffected: ratio(shared, pairs),
  };
}

function cell(row) {
  const m = productionMetrics(row);
  const pulls = assessments(row);
  const agent = pulls.filter(p => p.agent);
  return {
    seed: row.seed, agent: exposure(agent), human: exposure(pulls.filter(p => !p.agent)),
    agentByDomain: group(agent, p => p.domain, exposure),
    agentBySkill: group(agent, p => p.skill < 83 ? "70-82" : "83-95", exposure),
    sensitivity: sensitivity(agent, row.effective.assumptions.repair.sizeExponent),
    arrivals: m.arrivals, unstartedTasks: m.unstartedTasks, claims: m.implementationClaims,
    repeatClaims: m.repeatClaims, inProgress: m.implementationsInProgress,
    cancelled: m.cancelledImplementations, assessedTasks: m.assessedTasks, submissions: m.submissions,
    initialDefects: m.initialDefects, initialAssumptionFaults: m.initialAssumptionFaults,
    initialDefectsPerArrival: ratio(m.initialDefects, m.arrivals),
    initialDefectsPerAssessment: m.initialDefectsPerAssessment, initialLines: m.initialGenerationLines,
    inferredInitialRetries: m.inferredInitialRetries, ciRetries: m.ciRetries,
    repairRevisions: m.repairRevisions, repeatRepairRevisions: m.repeatRepairRevisions,
    repairAttempts: m.repairAttempts, repairLines: m.repairChangedLines, repairDefects: m.repairDefects,
    repairDefectsPer100RepairLines: ratio(100 * m.repairDefects, m.repairChangedLines),
    repairDefectsPerAttempt: m.repairDefectsPerAttempt, inheritedRepairTargets: m.inheritedRepairTargets,
    repeatedObservations: m.repeatedObservations, introducedDefects: m.introducedDefects,
    introducedDefectsPerArrival: ratio(m.introducedDefects, m.arrivals),
    introducedDefectsPerTask: m.introducedDefectsPerTask, introducedDefectsPerClaim: m.introducedDefectsPerClaim,
    introducedDefectsPerSubmission: m.introducedDefectsPerSubmission, changedLines: m.changedLines,
    productionRevisions: m.productionRevisions,
    introducedDefectsPerProductionRevision: m.introducedDefectsPerProductionRevision,
    introducedDefectsPer100ChangedLines: m.introducedDefectsPer100ChangedLines,
    cleanMerges: m.cleanMerges, openPulls: m.openPulls, censoredDefects: m.censoredDefects,
    outstandingLatentDefects: m.outstandingLatentDefects,
  };
}

function compare(access, manual) {
  return Object.fromEntries(["initialDefects", "initialDefectsPerArrival", "initialDefectsPerAssessment",
    "repairDefects", "repairDefectsPerAttempt", "introducedDefects", "introducedDefectsPerArrival", "introducedDefectsPerTask",
    "introducedDefectsPerProductionRevision", "introducedDefectsPer100ChangedLines", "cleanMerges"].map(metric => {
    const deltas = access.flatMap((a, i) => {
      const b = manual[i];
      return a[metric] === null || b[metric] === null ? [] : [a[metric] - b[metric]];
    });
    return [metric, { nPairs: deltas.length, delta: mean(deltas) }];
  }));
}

/** Structural diagnostics on the spent calibration grid; no new qualification data. */
export function exposures(rows) {
  const cells = new Map(rows.map(r => [key(r), r]));
  if (rows.length !== holdout.length * arms.length * minutes.length * hazards.length || cells.size !== rows.length)
    throw new Error("Expected complete, unique structural hazard grid");
  const { specs } = calibrationPanels();
  const grid = minutes.flatMap(quote => hazards.map(agentHazard => {
    const settings = specs[`grid-${agentHazard * 100}-${quote}`].arms;
    const observations = {};
    for (const arm of arms) {
      observations[arm] = holdout.map(seed => {
        const id = `${seed}/${arm}/${quote}/${agentHazard}`;
        const row = cells.get(id);
        const reference = cells.get(`${seed}/A/${quote}/1`);
        if (!row || !reference || !same(row.requested, settings[arm]) ||
            !same(row.resolved, resolveTreatment(settings[arm])) || !same(row.inputs, reference.inputs) ||
            !same(row.demand, reference.demand) || row.inputs.seed !== seed || row.inputs.verificationMinutes !== quote)
          throw new Error(`Unmatched structural hazard cell ${id}`);
        return cell(row);
      });
    }
    const { A, B, E, F } = observations;
    return { minutes: quote, agentHazard, observations, contrasts: { "B-A": compare(B, A), "F-E": compare(F, E) } };
  }));
  const repair = rows[0].effective.assumptions.repair;
  if (rows.some(row => !same(row.effective.assumptions.repair, repair)))
    throw new Error("Unmatched repair assumptions");
  return { protocol: "structural-hazards/v1", seeds: holdout, grid, repairControls: repairControls(repair) };
}
