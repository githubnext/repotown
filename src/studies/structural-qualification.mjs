import { isDeepStrictEqual as same } from "node:util";
import { catalog } from "../../public/studies.js";
import { interventionExposure, qualifyExposure } from "../engine/adoption-exposure.js";
import { adoptionSeries } from "../engine/adoption-factorial.js";
import { observationProtocol, resolveTreatment } from "../engine/adoption-treatment.js";
import { fingerprint } from "../engine/convergence-workload.js";
import { mean } from "../engine/experiment-statistics.js";
import { studyQualification } from "../engine/study-semantics.js";
import { development, holdout as spent } from "./adoption-calibration.mjs";
import { structuralPanels } from "./adoption-structural.mjs";
import { productionMetrics } from "./adoption-production.mjs";
import { queueMetrics } from "./adoption-queues.mjs";
import { sha256Hex } from "./provenance.mjs";

const developmentSeeds = [...development, ...spent];
const directions = {
  implementationHours: -1, nonImplementationHours: 1, initialDefectsPerAssessment: 1,
  offeredSeats: 1, unassignedSeats: 1, reviewWaitingHours: 1,
};

function falsify(rows) {
  const series = adoptionSeries(rows, development);
  const checks = [];
  function check(metric, contrast, direction, deltas) {
    const missingSeeds = development.filter((_, i) => !Number.isFinite(deltas[i]));
    const delta = missingSeeds.length ? null : mean(deltas);
    checks.push({ metric, contrast, direction, delta, missingSeeds,
      status: delta === null ? "inconclusive" : delta * direction > 0 ? "not-falsified" : "counterexample" });
  }
  for (const [metric, direction] of Object.entries(directions))
    for (const contrast of ["B-A", "D-C", "F-E", "H-G"]) check(metric, contrast, direction, series[metric][contrast]);
  const clean = series.cleanMerges;
  check("cleanMerges", "(F-E)-(B-A)", 1, clean["(F-E)-(B-A)"]);
  check("cleanMerges", "(H-G)-(D-C)", 1, clean["H-G"].map((v, i) => v - clean["D-C"][i]));
  return checks;
}

/** Development-only: never consult holdout outcomes or accept fit/selection parameters. */
export function qualification(panels) {
  if (!panels || !Object.hasOwn(panels, "native")) throw new Error("Missing native development panel");
  const { specs } = structuralPanels();
  // Screen the entire split before opening even the first cell's outcomes.
  for (const [name, rows] of Object.entries(panels)) {
    const spec = specs[name];
    if (spec?.template !== "agent-adoption-verification" || !Array.isArray(rows) || rows.some(r =>
      !developmentSeeds.includes(r?.seed) || !spec.seeds.includes(r.seed) || r.inputs?.seed !== r.seed))
      throw new Error(`Expected only development seeds in ${name}`);
    if (rows.length !== spec.seeds.length * Object.keys(spec.arms).length)
      throw new Error(`Incomplete structural panel ${name}`);
  }
  const missingPanels = Object.keys(specs).filter(k => k !== "transfer" && !Object.hasOwn(panels, k));
  const cells = [], baseline = [], availability = [], zeroUse = [];
  const placebos = new Map();
  const negativeControls = {
    manualDelegation: { comparisons: 0, mismatches: [] },
    traditionalGeneration: { comparisons: 0, mismatches: [] },
    agentHazard: { comparisons: 0, mismatches: [] },
    verificationMinutes: { comparisons: 0, mismatches: [] },
  };
  for (const name of Object.keys(panels).sort()) {
    const inputs = new Map(), seen = new Set();
    for (const row of panels[name].toSorted((a, b) => a.seed - b.seed || a.arm.localeCompare(b.arm))) {
      const { seed, arm, requested, resolved, effective, values } = row;
      const id = `${name}/${seed}/${arm}`;
      if (seen.has(id)) throw new Error(`Duplicate structural cell ${id}`);
      seen.add(id);
      if (!same(resolveTreatment(requested), resolved) || resolved.arm !== arm || resolved.panel !== "matched" ||
          row.protocol !== observationProtocol(resolved) || effective.reviewers !== resolved.reviewers ||
          effective.adopters !== resolved.adopters || effective.reviewEffort !== resolved.reviewEffort ||
          effective.verificationMinutes !== resolved.minutes || values.observedDays !== resolved.horizonDays ||
          row.testingFunnel?.mode !== resolved.testingMode || !same(requested, specs[name].arms[arm]))
        throw new Error(`Unmatched structural treatment ${id}`);
      if (!same(row.inputs.demand, row.demand) || row.workloadDigest !== fingerprint(row.demand) ||
          row.populationDigest !== fingerprint(row.population) ||
          inputs.has(seed) && !same(inputs.get(seed), row.inputs))
        throw new Error(`Unmatched structural inputs ${id}`);
      inputs.set(seed, row.inputs);
      const production = productionMetrics(row), queue = queueMetrics(row);
      if (values.accountingResidualHours !== 0 || values.obligationResidual !== 0 ||
          ![values.cleanMerges, values.defectiveMerges].every(n => Number.isSafeInteger(n) && n >= 0) ||
          values.cleanMerges + values.defectiveMerges !== values.merges ||
          values.implementationHours !== production.implementationHours)
        throw new Error(`Unreconciled structural outcomes ${id}`);
      const { delegation, staffing } = interventionExposure(row);
      availability.push([delegation, staffing].every(stage =>
        qualifyExposure(stage, "policy-availability").status === "eligible"));
      if (resolved.adopters && delegation.execution === 0) zeroUse.push(id);
      if (!resolved.available) {
        negativeControls.manualDelegation.comparisons++;
        if (values.delegations !== 0 || production.delegatedClaims !== 0 || values.agentSubmissions !== 0)
          negativeControls.manualDelegation.mismatches.push(id);
        if (/^(grid|pressure)-/.test(name)) placebos.set(id, sha256Hex({
          values, production, queue, demand: row.demand, population: row.population,
        }));
      }
      if (resolved.strategy === "traditional-ci") {
        negativeControls.traditionalGeneration.comparisons++;
        if (values.generatedCandidates !== 0 || row.testingFunnel.generated !== 0)
          negativeControls.traditionalGeneration.mismatches.push(id);
      }
      if (name === "native") baseline.push({ seed, arm, values: { ...production, ...queue } });
      cells.push([id, sha256Hex({ requested, values, production, queue, inputs: row.inputs })]);
    }
    const tapes = [...inputs.values()].map(({ demand, profiles }) => sha256Hex({ demand, profiles }));
    if (new Set(tapes).size !== inputs.size) throw new Error(`Repeated structural input tape in ${name}`);
  }
  for (const [id, digest] of placebos) {
    const [point, seed, arm] = id.split("/");
    const [group, hazard, minutes] = point.split("-");
    function compare(control, reference) {
      if (!placebos.has(reference)) return;
      control.comparisons++;
      if (placebos.get(reference) !== digest) control.mismatches.push(id);
    }
    if (hazard !== "100") compare(negativeControls.agentHazard, `${group}-100-${minutes}/${seed}/${arm}`);
    if (minutes !== "15" && "AE".includes(arm))
      compare(negativeControls.verificationMinutes, `${group}-${hazard}-15/${seed}/${arm}`);
  }
  const predictions = falsify(baseline);
  const isolation = Object.values(negativeControls).some(c => c.mismatches.length) ? false :
    missingPanels.length ? undefined : Object.values(negativeControls).every(c => c.comparisons > 0);
  return {
    protocol: "structural-qualification/v1", status: "abstain",
    development: { seeds: [...developmentSeeds], cells: cells.length, sha256: sha256Hex(cells),
      previouslyHeldOut: [...spent], analysisSeeds: [...development], missingPanels },
    holdouts: { accessHistory: "unverified", manifestDigest: null,
      organization: { status: "reserved", observations: 0 },
      time: { status: "reserved", observations: 0 },
      intervention: { status: "reserved", observations: 0 } },
    exposure: { estimand: "policy-availability", zeroUse },
    negativeControls, predictions,
    ...studyQualification(catalog.get("agent-adoption-verification"), {
      metrics: ["implementationHours", "reviewWaitingHours", "cleanMerges"],
      evidence: { accounting: true, treatmentExposure: availability, internalValidity: isolation },
      decision: { status: "insufficient-evidence" },
    }),
  };
}
