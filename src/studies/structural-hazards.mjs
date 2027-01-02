import { isDeepStrictEqual as same } from "node:util";
import { arms, compressIntake, resolveTreatment } from "../engine/adoption-treatment.js";
import { group, mean, ratio, sum } from "../engine/experiment-statistics.js";
import { defectCount, intensity } from "../engine/playbooks/quality.js";
import { random } from "../engine/util.js";
import { adoptionBreakpoints } from "./adoption-breakpoints.mjs";
import { hazards, holdout, minutes } from "./adoption-calibration.mjs";
import { productionMetrics } from "./adoption-production.mjs";
import { structuralPanels } from "./adoption-structural.mjs";

const contrasts = ["B-A", "F-E", "D-C", "H-G"];
const by = (keys, read) => Object.fromEntries(keys.map(k => [k, read(k)]));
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
    if (!Number.isFinite(skill) || skill < 70 || skill > 95 || row.inputs.profiles[assignee]?.skills[domain] !== skill ||
        !Number.isFinite(baseline) || baseline < 0 ||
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
  const { merges, defectiveMerges } = row.values;
  if (merges !== m.cleanMerges + defectiveMerges || merges > m.submissions ||
      ![merges, m.cleanMerges, defectiveMerges].every(n => Number.isSafeInteger(n) && n >= 0))
    throw new Error(`Unreconciled hazard delivery ${key(row)}`);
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
    cleanMerges: m.cleanMerges, defectiveMerges, unmerged: m.submissions - merges,
    openPulls: m.openPulls, censoredDefects: m.censoredDefects,
    outstandingLatentDefects: m.outstandingLatentDefects,
  };
}

const metrics = ["claims", "assessedTasks", "submissions", "unmerged", "defectiveMerges", "cleanMerges", "censoredDefects",
  "initialLines", "initialDefects", "initialDefectsPerArrival", "initialDefectsPerAssessment",
  "inferredInitialRetries", "ciRetries", "repairRevisions", "repeatRepairRevisions", "repairLines",
  "repairAttempts", "inheritedRepairTargets", "repairDefects", "repairDefectsPerAttempt",
  "introducedDefects", "introducedDefectsPerArrival", "introducedDefectsPerTask",
  "introducedDefectsPerProductionRevision", "introducedDefectsPer100ChangedLines"];

function compare(access, manual) {
  function paired(read) {
    const deltas = access.map((a, i) => read(a, manual[i])).filter(d => d !== null);
    return { nPairs: deltas.length, delta: mean(deltas) };
  }
  // Symmetric product difference: Δ(N × rate) = ΔN × midpoint(rate) + midpoint(N) × Δrate.
  function component(volume) {
    return paired((a, b) => {
      const x = a.initialDefectsPerAssessment, y = b.initialDefectsPerAssessment;
      if (x === null || y === null) return null;
      return volume ? (a.submissions - b.submissions) * (x + y) / 2 : (a.submissions + b.submissions) * (x - y) / 2;
    });
  }
  return {
    ...by(metrics, k => paired((a, b) => a[k] === null || b[k] === null ? null : a[k] - b[k])),
    initialVolumeComponent: component(true), initialRateComponent: component(false),
  };
}

function index(rows) {
  if (!Array.isArray(rows)) throw new Error("Expected complete regular and compressed structural hazard grids");
  const cells = new Map(rows.map(r => [key(r), r]));
  if (rows.length !== holdout.length * arms.length * minutes.length * hazards.length || cells.size !== rows.length)
    throw new Error("Expected complete, unique structural hazard grid");
  return cells;
}

function reduceGrid(cells, regular, specs, prefix) {
  return minutes.flatMap(quote => hazards.map(agentHazard => {
    const settings = specs[`${prefix}-${agentHazard * 100}-${quote}`].arms;
    const observations = {};
    for (const arm of arms) {
      observations[arm] = holdout.map(seed => {
        const id = `${seed}/${arm}/${quote}/${agentHazard}`;
        const row = cells.get(id);
        const reference = regular.get(`${seed}/A/${minutes[0]}/1`);
        if (!row || !reference) throw new Error(`Missing structural hazard cell ${prefix}/${id}`);
        const inputs = { ...reference.inputs, verificationMinutes: quote };
        if (prefix === "pressure") inputs.demand = compressIntake(inputs.demand);
        if (!same(row.requested, settings[arm]) || !same(row.resolved, resolveTreatment(settings[arm])) ||
            !same(row.inputs, inputs) || row.inputs.seed !== seed || !same(row.demand, inputs.demand) ||
            row.effective.reviewEffort !== row.resolved.reviewEffort || row.effective.reviewers !== row.resolved.reviewers ||
            row.effective.verificationMinutes !== quote)
          throw new Error(`Unmatched structural hazard cell ${prefix}/${id}`);
        return cell(row);
      });
    }
    return { minutes: quote, agentHazard, observations,
      contrasts: by(contrasts, ([a, , b]) => compare(observations[a], observations[b])) };
  }));
}

// Keep the native decision grid, including ties and no-crossing surfaces. Incidence
// controls on the assisted arm have no corresponding manual-agent observations.
function surfaces(intake, rows, grid) {
  return adoptionBreakpoints(rows, { includeFixed: true }).flatMap(({ minutes, points, reversals }) => {
    const block = grid.filter(p => p.minutes === minutes);
    return contrasts.map(contrast => {
      const arm = contrast[0];
      const paired = block.map(p => p.contrasts[contrast]);
      const delta = by(Object.keys(paired[0]), k => paired.map(c => c[k].delta));
      if (!same(delta.cleanMerges, points.map(p => p.cleanMerges[contrast].delta)))
        throw new Error(`Unmatched clean hazard surface ${intake}/${minutes}/${contrast}`);
      const partialPairs = by(Object.keys(delta).filter(k => paired.some(c => c[k].nPairs !== holdout.length)),
        k => paired.map(c => c[k].nPairs));
      const partialTowns = {};
      const agent = by(["assessments", "lines", "defects", "affected", "humanIntensity", "intensity",
        "expectedAffected", "heterogeneousAffected", "noRetryIntensity", "noRetryAffected", "sameDomainPairs",
        "independentBothAffected", "correlatedBothAffected"], k => {
        const values = block.map(p => p.observations[arm]
          .map(c => Object.hasOwn(c.agent, k) ? c.agent[k] : c.sensitivity[k]).filter(v => v !== null));
        if (values.some(xs => xs.length !== holdout.length)) partialTowns[k] = values.map(xs => xs.length);
        return values.map(mean);
      });
      const { reviewEffort, reviewers } = rows.find(r => r.arm === arm).resolved;
      return { intake, minutes, reviewEffort, reviewers, contrast, hazardGrid: hazards,
        reversals: reversals[contrast].observed, delta, agent, towns: holdout.length, partialPairs, partialTowns };
    });
  });
}

/** Structural diagnostics on the two spent factorial grids; no new qualification data. */
export function exposures(rows, pressure) {
  const regular = index(rows), compressedCells = index(pressure);
  const { specs } = structuralPanels();
  const grid = reduceGrid(regular, regular, specs, "grid");
  const compressed = reduceGrid(compressedCells, regular, specs, "pressure");
  const repair = rows[0].effective.assumptions.repair;
  if ([...rows, ...pressure].some(row => !same(row.effective.assumptions.repair, repair)))
    throw new Error("Unmatched repair assumptions");
  return { protocol: "structural-hazards/v2", seeds: holdout, grid, compressed, repairControls: repairControls(repair),
    surfaces: [...surfaces("regular", rows, grid), ...surfaces("compressed", pressure, compressed)] };
}
