import { isDeepStrictEqual as same } from "node:util";
import { catalog } from "../../public/studies.js";
import { inactiveAdoption, interventionExposure, qualifyExposure } from "../engine/adoption-exposure.js";
import { arms, calibrationProtocol, resolveTreatment } from "../engine/adoption-treatment.js";
import { fingerprint } from "../engine/convergence-workload.js";
import { mean } from "../engine/experiment-statistics.js";
import { studyQualification } from "../engine/study-semantics.js";
import { productionMetrics } from "./adoption-production.mjs";
import { queueMetrics } from "./adoption-queues.mjs";
import { validationStudyError } from "./definitions.mjs";
import { sha256Hex } from "./provenance.mjs";

// Independent of any fitted population, weights or ranking.
const development = [830001, 830002, 830003, 830004];
const holdout = [830101, 830102, 830103, 830104];
const seeds = [...development, ...holdout];
const grid = [.5, .75, 1, 1.25, 1.5, 2, 2.5].flatMap(agentHazard =>
  [15, 30].map(minutes => ({ agentHazard, minutes })));
const key = (seed, arm, { agentHazard, minutes }) => `${seed}/${arm}/${agentHazard}/${minutes}`;
const directions = {
  implementationHours: -1, nonImplementationHours: 1, initialDefectsPerAssessment: 1,
  offeredSeats: 1, unassignedSeats: 1, reviewWaitingHours: 1,
};

function audit(rows) {
  if (!Array.isArray(rows) || rows.length !== grid.length * seeds.length * arms.length)
    throw validationStudyError("Expected the complete adoption falsification grid");
  const inputs = new Map(), populations = new Map(), cells = new Map();
  for (const row of rows) {
    const { seed, arm, requested, resolved, effective, values } = row;
    if (!seeds.includes(seed) || ![...arms].includes(arm) || !grid.some(p =>
      p.agentHazard === requested?.agentHazard && p.minutes === requested?.verificationMinutes))
      throw validationStudyError(`Unexpected adoption falsification cell ${seed}/${arm}`);
    const expected = resolveTreatment({ mask: arms.indexOf(arm), testingMode: "natural",
      agentHazard: requested.agentHazard, verificationMinutes: requested.verificationMinutes });
    const id = key(seed, arm, expected);
    if (cells.has(id)) throw validationStudyError(`Duplicate adoption falsification cell ${id}`);
    if (row.protocol !== calibrationProtocol || !same(expected, resolved) || !same(expected, resolveTreatment(requested)) ||
        !["defectLineage", "verificationDemand", "laborAccounting"].every(k => requested[k] === true) ||
        effective?.reviewers !== expected.reviewers || effective.reviewEffort !== expected.reviewEffort ||
        effective.verificationMinutes !== expected.minutes || effective.adopters !== expected.adopters ||
        row.testingFunnel?.mode !== expected.testingMode || values.observedDays !== expected.horizonDays)
      throw validationStudyError(`Unmatched adoption falsification treatment ${id}`);

    const { verificationMinutes, ...fixed } = row.inputs;
    const roster = `${seed}/${arm}`;
    if (fixed.seed !== seed || verificationMinutes !== expected.minutes || !same(fixed.demand, row.demand) ||
        !fixed.profiles || Object.entries(fixed.profiles).some(([id, profile]) => {
          const { interactionStrategy, ...attributes } = row.population[id] ?? {};
          return !same(attributes, profile);
        }) ||
        row.workloadDigest !== fingerprint(row.demand) || row.populationDigest !== fingerprint(row.population) ||
        inputs.has(seed) && !same(inputs.get(seed), fixed) ||
        populations.has(roster) && !same(populations.get(roster), row.population))
      throw validationStudyError(`Unmatched adoption falsification inputs ${id}`);
    inputs.set(seed, fixed);
    populations.set(roster, row.population);

    const production = productionMetrics(row), queue = queueMetrics(row);
    const hazards = row.tasks.assessments.flatMap(a => a.initialHazard ? [a.initialHazard] : []);
    if (hazards.length !== values.agentSubmissions || hazards.some(h => h.ratio !== expected.agentHazard ||
        !Number.isFinite(h.humanIntensity) || h.humanIntensity < 0 || h.intensity !== h.humanIntensity * h.ratio))
      throw validationStudyError(`Unmatched adoption hazard exposure ${id}`);
    if (Object.values(values).some(v => v !== null && !Number.isFinite(v)) ||
        ![values.cleanMerges, values.defectiveMerges].every(v => Number.isSafeInteger(v) && v >= 0) ||
        values.accountingResidualHours !== 0 || values.obligationResidual !== 0 ||
        values.cleanMerges + values.defectiveMerges !== values.merges ||
        values.implementationHours !== production.implementationHours)
      throw validationStudyError(`Unreconciled adoption falsification outcomes ${id}`);
    const { delegation, staffing } = interventionExposure(row);
    const eligible = [delegation, staffing].every(x => qualifyExposure(x, "policy-availability").status === "eligible");
    cells.set(id, {
      id, values: { ...production, ...queue }, eligible, inactive: Boolean(inactiveAdoption(row)),
      digest: sha256Hex({ values, production, queue, demand: row.demand, population: row.population }),
    });
  }
  // A renamed seed must not silently reuse the entire other scenario.
  const tapes = [...inputs.values()].map(({ demand, profiles }) => sha256Hex({ demand, profiles }));
  if (new Set(tapes).size !== seeds.length) throw validationStudyError("Repeated adoption falsification input tape");
  return cells;
}

function partition(cells, sample, block) {
  const entries = grid.flatMap(point => sample.flatMap(seed => [...block].map(arm => {
    const id = key(seed, arm, point);
    return [id, cells.get(id)];
  })));
  const receipt = { seeds: [...sample], arms: block, cells: entries.length,
    sha256: sha256Hex(entries.map(([id, cell]) => [id, cell.digest])) };
  return { receipt, cells: new Map(entries) };
}

function negativeControls(cells) {
  const agentHazard = { comparisons: 0, mismatches: [] };
  const minutes = { comparisons: 0, mismatches: [] };
  for (const point of grid) for (const seed of seeds) for (const arm of "ACEG") {
    const id = key(seed, arm, point);
    function compare(control, reference) {
      control.comparisons++;
      if (cells.get(id).digest !== cells.get(key(seed, arm, reference)).digest) control.mismatches.push(id);
    }
    if (point.agentHazard !== 1) compare(agentHazard, { ...point, agentHazard: 1 });
    if (point.minutes !== 15 && "AE".includes(arm)) compare(minutes, { ...point, minutes: 15 });
  }
  return { agentHazard, minutes };
}

function check(cells, sample, metric, direction, pairs) {
  const estimates = grid.flatMap(point => pairs.map(([a, b, c, d]) => {
    const deltas = sample.map(seed => {
      const read = arm => cells.get(key(seed, arm, point)).values[metric];
      const values = (c ? [a, b, c, d] : [a, b]).map(read);
      if (!values.every(Number.isFinite)) return null;
      return values[0] - values[1] - (c ? values[2] - values[3] : 0);
    });
    const missingSeeds = sample.filter((_, i) => deltas[i] === null);
    const delta = missingSeeds.length ? null : mean(deltas);
    return { ...point, contrast: c ? `(${a}-${b})-(${c}-${d})` : `${a}-${b}`, delta, missingSeeds,
      status: delta === null ? "inconclusive" : delta * direction > 0 ? "not-falsified" : "counterexample" };
  }));
  const counterexamples = estimates.filter(e => e.status === "counterexample").length;
  const incomplete = estimates.filter(e => e.status === "inconclusive").length;
  return { direction: direction > 0 ? "increase" : "decrease", counterexamples, incomplete, estimates };
}

function predictions(cells, sample, pairs) {
  return Object.fromEntries(Object.entries(directions).map(([metric, sign]) =>
    [metric, check(cells, sample, metric, sign, pairs)]));
}

/** Post-freeze diagnostic on full, checkpoint-audited observations. Never selects candidates. */
export function adoptionFalsification(rows) {
  const cells = audit(rows);
  const dev = partition(cells, development, "ABCD");
  const quarantine = partition(cells, development, "EFGH");
  const controls = partition(cells, holdout, "ABCD");
  const intervention = partition(cells, holdout, "EFGH");
  const protectedCells = new Map([...controls.cells, ...intervention.cells]);
  const analyzed = [...dev.cells.values(), ...protectedCells.values()];
  const placebos = negativeControls(cells);
  const qualification = studyQualification(catalog.get("agent-adoption-verification"), {
    metrics: ["implementationHours", "reviewWaitingHours", "cleanMerges"],
    evidence: { accounting: true, treatmentExposure: analyzed.map(c => c.eligible),
      internalValidity: Object.values(placebos).every(p => !p.mismatches.length) },
    decision: { status: "insufficient-evidence" },
  });
  return {
    protocol: "adoption-falsification/v1",
    split: { development: dev.receipt, quarantine: quarantine.receipt, controls: controls.receipt,
      intervention: intervention.receipt, accessHistory: "unverified" },
    exposure: { estimand: "policy-availability", cells: analyzed.length,
      inactive: analyzed.filter(c => c.inactive).map(c => c.id) },
    negativeControls: placebos,
    development: predictions(dev.cells, development, ["BA", "DC"]),
    holdout: { ...predictions(intervention.cells, holdout, ["FE", "HG"]),
      cleanMerges: check(protectedCells, holdout, "cleanMerges", 1, ["FEBA", "HGDC"]) },
    qualification,
  };
}
