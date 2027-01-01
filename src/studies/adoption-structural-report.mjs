import { isDeepStrictEqual as same } from "node:util";
import control from "../../spec/empirical/fixtures/agent-adoption-calibration-v1.json" with { type: "json" };
import { compressIntake } from "../engine/adoption-treatment.js";
import { mean } from "../engine/experiment-statistics.js";
import { adoptionBreakpoints } from "./adoption-breakpoints.mjs";
import { holdout as spent } from "./adoption-calibration.mjs";
import { auditedPanels } from "./adoption-calibration-report.mjs";
import { adoptionCongestion } from "./adoption-congestion.mjs";
import { replayStaffing } from "./adoption-fit.mjs";
import { queues } from "./adoption-structural.mjs";
import { transferStudy } from "./adoption-transfer.mjs";
import { sha256Hex } from "./provenance.mjs";
import { arrivals } from "./structural-arrivals.mjs";
import { concurrency } from "./structural-concurrency.mjs";
import { detection } from "./structural-detection.mjs";
import { exposures } from "./structural-hazards.mjs";
import { qualification } from "./structural-qualification.mjs";
import { staffing } from "./structural-staffing.mjs";

const digest = "8943651c9017eecdaa5219fa41b093c3b96da120493ef4543fee28366be75249";
const by = (keys, read) => Object.fromEntries(keys.map(k => [k, read(k)]));
const historical = control.scorecard;

function forecast(rows) {
  const checks = replayStaffing(rows, historical.synthetic.population);
  const arms = Object.keys(checks);
  const misses = by(arms, arm => Object.keys(checks[arm]).filter(k => checks[arm][k].outside));
  const endpoints = Object.keys(checks.E);
  return { checks, misses, total: arms.length * endpoints.length, failed: Object.values(misses).flat().length,
    meanAbsoluteResidual: by(endpoints, k => mean(arms.map(a => Math.abs(checks[a][k].residual)))) };
}

function surface(rows) {
  return adoptionBreakpoints(rows).map(({ minutes, points, reversals }) => ({
    minutes, hazardGrid: points.map(p => p.agentHazard),
    effects: by(Object.keys(reversals), key => points.map(p => p.cleanMerges[key].delta)),
    reversals,
  }));
}

export function checkPressure(grid, pressure) {
  const inputs = new Map();
  for (const { seed, inputs: { verificationMinutes, ...fixed } } of grid) {
    if (inputs.has(seed) && !same(inputs.get(seed), fixed)) throw new Error("Unmatched regular grid");
    inputs.set(seed, fixed);
  }
  for (const { seed, inputs: { verificationMinutes, ...fixed } } of pressure) {
    const regular = inputs.get(seed);
    if (!regular || !same(fixed, { ...regular, demand: compressIntake(regular.demand) }))
      throw new Error("Unmatched pressure workload");
  }
}

function openingSupport(rows) {
  const pairs = adoptionCongestion(rows).contrasts.flatMap(c => c.arrivalOverlap);
  return { comparisons: pairs.length, withJointArrivalSupport: pairs.filter(p => p.burstinessAndVolume.nPairs > 0).length };
}

function rankings(transfer) {
  const result = transferStudy(spent, transfer);
  return by(["admissions", "size"], name => {
    const { estimates, transfer } = result[name].endpoints.completed;
    return { order: by(Object.keys(estimates), k => estimates[k].ranking),
      agreement: by(Object.keys(transfer), k => transfer[k].rankingAgreement) };
  });
}

export function analyzeStructural({ specs, protocol }, runIds, loadRun) {
  if (sha256Hex(control) !== digest) throw new Error("Historical calibration receipt changed");
  const { runs, transfer, decoded: panels } = auditedPanels(specs, runIds, loadRun);
  const audit = qualification(panels);
  const select = prefix => Object.keys(panels).filter(k => k.startsWith(prefix)).flatMap(k => panels[k]);
  const grid = select("grid-"), pressure = select("pressure-");
  checkPressure(grid, pressure);
  const maps = { regular: surface(grid), compressed: surface(pressure) };
  const predictions = { regular: forecast(grid), compressed: forecast(pressure) };
  const support = openingSupport(queues.flatMap(k => panels[k]));
  const ordering = rankings(transfer);
  const mechanisms = {
    arrivals: arrivals(panels.native), staffing: staffing(panels), concurrency: concurrency(panels),
    detection: detection({ targeted: panels.targeted, independent: panels.independent }),
    exposures: exposures(grid.filter(row => "ABEF".includes(row.arm))),
  };
  const scorecard = {
    historical: { canonicalSha256: digest, arrivalComparisons: historical.D3.comparisons,
      jointSupport: historical.D3.withJointArrivalSupport, misses: historical.synthetic.holdoutMisses,
      capacity: historical.D4.capacity, targeted: historical.testing["change-targeted"],
      rankings: by(Object.keys(historical.D5), k => by(Object.keys(historical.D5[k]), m => historical.D5[k][m].rankingAgreement)) },
    replay: { support, ordering, predictions,
      reproducesMisses: same(predictions.regular.misses, historical.synthetic.holdoutMisses),
      reproducesSurfaces: same(maps.regular, historical.D2.map(({ minutes, hazardGrid, effects, reversals }) =>
        ({ minutes, hazardGrid, effects, reversals }))) },
    maps,
    calibration: { status: "blocked", reason: "No independently qualified organizational, temporal or intervention evidence.",
      historyMatching: null, abcSmc: null, workplacePopulation: null },
  };
  const analysis = { protocol, status: "abstain", scope: "Development diagnostics only; no fresh predictive coverage.",
    scorecard, audit, ...mechanisms };
  return { ...analysis, analysisDigest: sha256Hex(analysis), runs };
}
