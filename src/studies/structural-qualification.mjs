import { createRequire } from "node:module";
import { isDeepStrictEqual as same } from "node:util";
import { catalog } from "../../public/studies.js";
import { interventionExposure, qualifyExposure } from "../engine/adoption-exposure.js";
import { adoptionSeries } from "../engine/adoption-factorial.js";
import { compressIntake, observationProtocol, resolveTreatment } from "../engine/adoption-treatment.js";
import { fingerprint } from "../engine/convergence-workload.js";
import { mean } from "../engine/experiment-statistics.js";
import { studyQualification } from "../engine/study-semantics.js";
import { development, holdout as spent } from "./adoption-calibration.mjs";
import { structuralPanels } from "./adoption-structural.mjs";
import { productionMetrics } from "./adoption-production.mjs";
import { queueMetrics } from "./adoption-queues.mjs";
import { sha256Hex } from "./provenance.mjs";

const developmentSeeds = [...development, ...spent];
// Worker helpers depend on generated engine modules. Load only when auditing
// a run, so the Studies catalog and design still import before a build.
const requireWorker = createRequire(new URL("../../public/cracktro/studies/", import.meta.url));
const directions = {
  implementationHours: -1, nonImplementationHours: 1, initialDefectsPerAssessment: 1,
  offeredSeats: 1, unassignedSeats: 1, reviewWaitingHours: 1,
};

function falsify(rows, seeds) {
  const series = adoptionSeries(rows, seeds);
  const checks = [];
  function check(metric, contrast, direction, deltas) {
    const missingSeeds = seeds.filter((_, i) => !Number.isFinite(deltas[i]));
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

function reservations() {
  const rules = {
    protocol: "structural-reservations/v1", source: "external-only",
    organization: {
      select: "first-consenting-eligible-unseen-organization", withhold: "all-repositories-and-windows",
      targets: ["opening-count-distribution", "outstanding-unreviewed-work"],
    },
    time: {
      select: "first-complete-post-freeze-window-in-development-organization", days: 7,
      exclude: ["overlapping-follow-up", "previously-observed-tasks"],
      targets: ["opening-counts", "elapsed-first-verdict-with-censoring"],
    },
    intervention: {
      select: "first-independent-reviewer-capacity-change-in-another-unseen-organization",
      require: ["pre-and-post-windows", "contemporaneous-controls", "assignment", "actual-coverage"],
      targets: ["controlled-change-in-outstanding-unreviewed-work"],
    },
    disjointBy: ["organization", "repository", "cohort", "task"],
    privateManifestFields: ["organization", "repository", "cohort", "task", "window", "measurement-definitions",
      "exclusions", "missingness"],
    beforeDisclosure: ["private-manifest-digest", "verified-access-log", "measurement-compatibility",
      "frozen-implementation-and-inputs", "estimands", "discrepancies", "tolerances", "intervals", "stopping-rule"],
    onDisclosure: "spend-entire-block-no-reuse",
  };
  return { rules, sha256: sha256Hex(rules) };
}

// Rebuild exogenous inputs only. Matching arms to each other cannot detect
// substitution of an entire town, even if the supplied fingerprints agree.
function checkInputs(row, id) {
  const { prepareStaffing } = requireWorker("./adoption-staffing.js");
  const { aiTrustTown, authors } = requireWorker("./ai-trust-town.js");
  const { adoptionInputs } = requireWorker("./convergence-verification.js");
  const { seed, resolved, effective } = row;
  const scenario = aiTrustTown(seed, resolved);
  const inputs = structuredClone(adoptionInputs(seed, scenario, resolved.horizonDays));
  if (resolved.compressedIntake) inputs.demand = compressIntake(inputs.demand);
  if (resolved.drain) inputs.demand = inputs.demand.map((day, i) => i < 4 ? day : []);
  const population = scenario.game.simulation.developers;
  if (resolved.specialist) population.eli.skills = { api: population.eli.skills.api };
  if (resolved.extraSession) for (const author of authors) population[author].sessionLimit = 2;
  prepareStaffing(scenario, resolved);
  // Board assignments are serialized in actor order, even when cross-training
  // appends authors after reviewers in the scenario declaration.
  const roster = manifest => scenario.playbooks.find(book => book.manifest === manifest).developers.toSorted();
  const reviewers = roster("town.review");
  const domains = Object.fromEntries(reviewers.map(id => [id, Object.keys(population[id].skills)]));
  if (!same(row.inputs, inputs) || !same(row.demand, inputs.demand) || !same(row.population, population) ||
      row.workloadDigest !== fingerprint(inputs.demand) || row.populationDigest !== fingerprint(population))
    throw new Error(`Unmatched structural inputs ${id}`);
  if (!same(effective.authors, authors) || !same(effective.delegateIds, resolved.adopters ? authors : []) ||
      !same(effective.reviewerIds, reviewers) || !same(effective.reviewerDomains, domains) ||
      !same(effective.repairerIds, roster("town.repair")) ||
      !same(effective.agentDomains, resolved.available ? inputs.domains : []))
    throw new Error(`Unmatched structural assignment ${id}`);
}

/** Validate the complete declared design without reading outcomes. */
export function checkStructuralPanel(name, rows, spec) {
  if (spec?.template !== "agent-adoption-verification" || !spec.seeds?.length || !Object.keys(spec.arms ?? {}).length ||
      !Array.isArray(rows) || rows.length !== spec.seeds.length * Object.keys(spec.arms).length)
    throw new Error(`Incomplete structural panel ${name}`);
  const seen = new Set();
  for (const row of rows) {
    if (!spec.seeds.includes(row?.seed) || row.inputs?.seed !== row.seed)
      throw new Error(`Unexpected structural seed in ${name}`);
    const { seed, arm, requested, resolved, effective } = row;
    const id = `${name}/${seed}/${arm}`;
    if (seen.has(id)) throw new Error(`Duplicate structural cell ${id}`);
    seen.add(id);
    if (!Object.hasOwn(spec.arms, arm) || !same(requested, spec.arms[arm]) ||
        !same(resolveTreatment(requested), resolved) || resolved.arm !== arm || resolved.panel !== "matched" ||
        row.protocol !== observationProtocol(resolved) || effective?.reviewers !== resolved.reviewers ||
        effective.adopters !== resolved.adopters || effective.reviewEffort !== resolved.reviewEffort ||
        effective.verificationMinutes !== resolved.minutes || effective.interactionStrategy !== resolved.interactionStrategy ||
        effective.strategy !== resolved.strategy || effective.independentSpecifications !== !!resolved.independentSpecifications ||
        effective.runnerSlots !== resolved.runnerSlots || !same(effective.movement, resolved.workTransition))
      throw new Error(`Unmatched structural treatment ${id}`);
    checkInputs(row, id);
  }
}

function preflight(panels) {
  const names = Object.keys(panels ?? {}).sort();
  if (!names.includes("native")) throw new Error("Missing native development panel");
  const { specs } = structuralPanels();
  const expected = Object.keys(specs).filter(k => k !== "transfer" && !k.startsWith("challenge-"));
  const blocks = new Map();
  for (const name of names) {
    if (!expected.includes(name)) throw new Error(`Expected only development seeds in ${name}`);
    const rows = panels[name];
    if (!Array.isArray(rows) || rows.some(r => !developmentSeeds.includes(r?.seed) || !specs[name].seeds.includes(r.seed)))
      throw new Error(`Expected only development seeds in ${name}`);
    checkStructuralPanel(name, rows, specs[name]);
    blocks.set(name, rows.toSorted((a, b) => a.seed - b.seed || a.arm.localeCompare(b.arm)));
  }
  return { blocks, missingPanels: expected.filter(k => !blocks.has(k)) };
}

/** Development-only: never consult holdout outcomes or accept fit/selection parameters. */
export function qualification(panels) {
  const { blocks, missingPanels } = preflight(panels);
  const cells = [], availability = [], zeroUse = [];
  const stressTests = { seeds: [...spent], panels: {}, counterexamples: 0, inconclusive: 0 };
  let predictions;
  const placebos = new Map();
  const negativeControls = {
    manualDelegation: { comparisons: 0, mismatches: [] },
    traditionalGeneration: { comparisons: 0, mismatches: [] },
    agentHazard: { comparisons: 0, mismatches: [] },
    verificationMinutes: { comparisons: 0, mismatches: [] },
  };
  for (const [name, rows] of blocks) {
    const sample = [];
    const grid = /^(grid|pressure)-/.test(name);
    for (const row of rows) {
      const { seed, arm, requested, resolved, values } = row;
      const id = `${name}/${seed}/${arm}`;
      if (values.observedDays !== resolved.horizonDays || row.testingFunnel?.mode !== resolved.testingMode)
        throw new Error(`Unmatched structural treatment ${id}`);
      const production = productionMetrics(row), queue = queueMetrics(row);
      if (Object.values(values).some(v => v !== null && !Number.isFinite(v)) ||
          values.accountingResidualHours !== 0 || values.obligationResidual !== 0 ||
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
        if (grid) placebos.set(id, sha256Hex({
          values, production, queue, demand: row.demand, population: row.population,
        }));
      }
      if (resolved.strategy === "traditional-ci") {
        negativeControls.traditionalGeneration.comparisons++;
        if (values.generatedCandidates !== 0 || row.testingFunnel.generated !== 0)
          negativeControls.traditionalGeneration.mismatches.push(id);
      }
      if (name === "native" || grid) sample.push({ seed, arm, values: { ...production, ...queue } });
      cells.push([id, sha256Hex({ requested, values, production, queue, inputs: row.inputs })]);
    }
    if (name === "native") predictions = falsify(sample, development);
    if (grid) {
      const checks = falsify(sample, spent);
      const counterexamples = checks.flatMap((c, i) => c.status === "counterexample" ? [i] : []);
      stressTests.panels[name] = {
        deltas: checks.map(c => c.delta), counterexamples,
        missingSeeds: Object.fromEntries(checks.flatMap((c, i) => c.missingSeeds.length ? [[i, c.missingSeeds]] : [])),
      };
      stressTests.counterexamples += counterexamples.length;
      stressTests.inconclusive += checks.filter(c => c.status === "inconclusive").length;
    }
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
  const isolation = Object.values(negativeControls).some(c => c.mismatches.length) ? false :
    missingPanels.length ? undefined : Object.values(negativeControls).every(c => c.comparisons > 0);
  return {
    protocol: "structural-qualification/v1", status: "abstain",
    development: { seeds: [...developmentSeeds], cells: cells.length, sha256: sha256Hex(cells),
      previouslyHeldOut: [...spent], analysisSeeds: [...development], missingPanels },
    holdouts: { accessHistory: "unverified", manifestDigest: null, preregistration: reservations(),
      organization: { status: "reserved", observations: 0 },
      time: { status: "reserved", observations: 0 },
      intervention: { status: "reserved", observations: 0 } },
    exposure: { estimand: "policy-availability", zeroUse },
    negativeControls, predictions, stressTests,
    ...studyQualification(catalog.get("agent-adoption-verification"), {
      metrics: ["implementationHours", "reviewWaitingHours", "cleanMerges"],
      evidence: { accounting: true, treatmentExposure: availability, internalValidity: isolation },
      decision: { status: "insufficient-evidence" },
    }),
  };
}
