import { isDeepStrictEqual as same } from "node:util";
import control from "../../spec/empirical/fixtures/agent-adoption-calibration-v1.json" with { type: "json" };
import { arms, compressIntake } from "../engine/adoption-treatment.js";
import { approximation } from "../engine/convergence-aggregate.js";
import { reviewTreatments } from "../engine/convergence-service.js";
import { fingerprint, reviewPanel } from "../engine/convergence-workload.js";
import { mean } from "../engine/experiment-statistics.js";
import { HOUR } from "../engine/playbooks/calendar.js";
import { REVIEW_BLOCKER_CATEGORIES } from "../engine/playbooks/review-ledger.js";
import { adoptionBreakpoints } from "./adoption-breakpoints.mjs";
import { holdout as spent } from "./adoption-calibration.mjs";
import { auditedPanels } from "./adoption-calibration-report.mjs";
import { adoptionCongestion } from "./adoption-congestion.mjs";
import { replayStaffing } from "./adoption-fit.mjs";
import { queues } from "./adoption-structural.mjs";
import { transferStudy } from "./adoption-transfer.mjs";
import { compareConvergence } from "./convergence.mjs";
import { sha256Hex } from "./provenance.mjs";
import { arrivals, openingTape } from "./structural-arrivals.mjs";
import { staffingChallenge } from "./structural-challenge.mjs";
import { concurrency } from "./structural-concurrency.mjs";
import { detection } from "./structural-detection.mjs";
import { exposures } from "./structural-hazards.mjs";
import { qualification } from "./structural-qualification.mjs";
import { staffing, staffingPair } from "./structural-staffing.mjs";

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
  return adoptionBreakpoints(rows, { includeFixed: true }).map(({ minutes, points, reversals }) => ({
    minutes, hazardGrid: points.map(p => p.agentHazard),
    effects: by(Object.keys(reversals), key => points.map(p => p.cleanMerges[key].delta)),
    reversals,
  }));
}

function reproducesSurfaces(maps) {
  return same(maps.map(({ minutes, hazardGrid, effects, reversals }, i) => {
    const keys = Object.keys(historical.D2[i].effects);
    return { minutes, hazardGrid, effects: by(keys, k => effects[k]), reversals: by(keys, k => reversals[k]) };
  }), historical.D2.map(({ minutes, hazardGrid, effects, reversals }) => ({ minutes, hazardGrid, effects, reversals })));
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

function timingPressure(rows) {
  return by([...arms], arm => {
    const towns = rows.filter(r => r.arm === arm).map(r => openingTape(r).workload);
    const daily = by(["demand", "submissions"], k => towns[0][k].map((_, day) => mean(towns.map(t => t[k][day]))));
    const totals = by(["sameDay", "carried", "unsubmitted", "repairs", "ciRetries"], k => mean(towns.map(t => t[k])));
    return { towns: towns.length, ...daily, ...totals };
  });
}

function rankings(transfer) {
  const result = transferStudy(spent, transfer);
  return by(["admissions", "size"], name => {
    const rows = result[name].observations.flatMap(({ seed, digest, workload, arm, outcomes }) => {
      const panel = reviewPanel(seed, name === "admissions" ? arm : "AB".includes(arm) ? "B" : "D");
      const input = name === "size" && "BD".includes(arm) ? reviewTreatments(panel).small.input : panel;
      if (fingerprint(input.rows) !== workload) throw new Error("Unmatched service approximation");
      const { indivisible, onsite } = approximation(input, outcomes.native.completed);
      const counts = { ...by(Object.keys(outcomes), k => outcomes[k].completed), indivisible, onsite };
      return Object.entries(counts).map(([model, completed]) => ({ seed, digest, arm, mode: "fixed", model, values: { completed } }));
    });
    const { byModel, comparisons } = compareConvergence(rows, { completed: { tolerance: .25, direction: "higher" } }).metrics.completed;
    const againstNative = comparisons.filter(c => c.reference === "native" || c.candidate === "native");
    return { order: by(Object.keys(byModel), k => byModel[k].ranking),
      agreement: Object.fromEntries(againstNative.map(c => [c.reference === "native" ? c.candidate : c.reference, c.rankingAgreement])) };
  });
}

export function waitingEffect(base, staffed) {
  function clocks(row) {
    const { onShiftBlockerSeconds } = row.verificationDemand;
    const waiting = row.values.reviewWaitingHours;
    if (!Number.isFinite(waiting) || Object.entries(onShiftBlockerSeconds).some(([code, seconds]) =>
      !REVIEW_BLOCKER_CATEGORIES.includes(code) || !Number.isFinite(seconds) || seconds < 0))
      throw new Error("Invalid request waiting evidence");
    const onShift = Object.values(onShiftBlockerSeconds).reduce((n, v) => n + v, 0);
    const offShift = waiting - onShift / HOUR;
    if (offShift < -1e-8) throw new Error("Blocker time exceeds request waiting");
    return { offShift, ...by(REVIEW_BLOCKER_CATEGORIES, code => (onShiftBlockerSeconds[code] ?? 0) / HOUR) };
  }
  const a = clocks(base), b = clocks(staffed);
  return by(Object.keys(a), k => b[k] - a[k]);
}

// Each clock reconciles independently. Queue diagnostics are not additive hours.
function staffingErrors(rows, checks) {
  return by(Object.keys(checks), arm => {
    const values = (seed, p) => {
      const read = a => rows.find(r => r.arm === a && r.seed === seed && r.resolved.minutes === p.minutes &&
        r.resolved.agentHazard === p.agentHazard);
      const base = read("ABCD"["EFGH".indexOf(arm)]), staffed = read(arm);
      const r = staffingPair(base, staffed);
      const d = r.delta;
      const occupation = { scheduled: d.qualifiedReviewerHours, idle: -d.reviewerIdleHours,
        blocked: -d.reviewerBlockedHours, competing: -d.reviewerOtherHours, preparation: -d.reviewPreparationHours,
        context: -d.reviewContextHours, overhead: -d.reviewTravelAndOverheadHours,
        serviceLessAllocated: d.reviewInspectionHours - d.allocatedInspectionHours };
      const service = { fluid: r.fluid.reviewInspectionHours, indivisibility: r.indivisible.reviewInspectionHours - r.fluid.reviewInspectionHours,
        variability: r.heterogeneous.reviewInspectionHours - r.indivisible.reviewInspectionHours,
        prices: r.realizedPrices.reviewInspectionHours - r.heterogeneous.reviewInspectionHours,
        eligibility: r.qualified.reviewInspectionHours - r.realizedPrices.reviewInspectionHours,
        preparation: r.withPreparation.reviewInspectionHours - r.qualified.reviewInspectionHours,
        changedIntake: r.changedIntake.reviewInspectionHours, unexplained: r.residual.reviewInspectionHours };
      const queue = { laterReadyAssignedFirst: d.laterReadyAssignedFirst, inspectionFragments: d.inspectionFragments,
        interruptions: d.reviewInterruptions, saturation: d.reviewerSaturation, partialHours: d.partialInspectionHours };
      return { occupation, service, waiting: waitingEffect(base, staffed), queue };
    };
    const observed = spent.slice(2).map(s => values(s, { minutes: 15, agentHazard: 1 }));
    const predicted = historical.synthetic.population.flatMap(p => spent.slice(0, 2).map(s => ({
      weight: p.weight / 2, parts: values(s, p),
    })));
    return by(Object.keys(observed[0]), group => {
      const residual = by(Object.keys(observed[0][group]), k => mean(observed.map(o => o[group][k])) -
        predicted.reduce((n, p) => n + p.weight * p.parts[group][k], 0));
      const total = Object.values(residual).reduce((n, r) => n + r, 0);
      const endpoint = group === "waiting" ? "reviewWaitingHours" : "reviewInspectionHours";
      if (group !== "queue" && (!Number.isFinite(total) || Math.abs(total - checks[arm][endpoint].residual) > 1e-8))
        throw new Error("Unreconciled staffing residual");
      return residual;
    });
  });
}

function diagnostics({ arrivals, staffing, concurrency, detection, exposures }) {
  const example = exposures.grid.find(p => p.minutes === 15 && p.agentHazard === 1);
  return {
    arrivals: { survivors: arrivals.survivors, decision: arrivals.decision, correlations: arrivals.correlations,
      fullWeek: arrivals.folds.map(({ repo, windows }) => {
        const { models } = windows[1];
        return { repo, models: by(Object.keys(models), k => {
          const { paths, dailyMAE, coveredDays, volumePass, burstinessPass, joint, missing,
            gapW1Hours, clockTV, weekdayTV, falsifiers } = models[k];
          return { paths, dailyMAE, coveredDays, volumePass, burstinessPass, joint, missing,
            gapW1Hours, clockTV, weekdayTV, falsifiers };
        }) };
      }) },
    staffing: by(Object.keys(staffing.effects.native.paired), k => {
      const { fixedIntakeMAE, queueAblations, delta, residual } = staffing.effects.native.paired[k];
      return { fixedIntakeMAE, queueAblations, realizedInspectionHours: delta.reviewInspectionHours, residual };
    }),
    opportunity: concurrency.opportunity,
    concurrency: by(["ordinary", "pressure", "supervision", "strategy"], k => {
      const { contrast, exercisedTowns, zeroOverlapTowns, means, marginal } = concurrency[k];
      return { contrast, exercisedTowns, zeroOverlapTowns, means, marginal };
    }),
    detection: { targeted: detection.targeted.totals, independent: detection.independent.totals,
      firstLoss: by(["targeted", "independent"], k => detection[k].firstLoss),
      coverage: by(["targeted", "independent"], k => detection[k].coverage),
      affected: detection.targeted.affected, probes: by(Object.keys(detection.probes), k => {
        const { checks, triggered, observed, recognized, confirmations, failedChecks, nonDefectFailures } = detection.probes[k];
        return { checks, triggered, observed, recognized, confirmations, failedChecks, nonDefectFailures };
      }) },
    parityAt15Minutes: example.contrasts, repairControls: exposures.repairControls, hazardSurfaces: exposures.surfaces,
  };
}

export function analyzeStructural({ specs, protocol }, runIds, loadRun) {
  if (sha256Hex(control) !== digest) throw new Error("Historical calibration receipt changed");
  const { runs, transfer, decoded } = auditedPanels(specs, runIds, loadRun);
  const { "challenge-regular": regular, "challenge-compressed": compressed, ...panels } = decoded;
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
    exposures: exposures(grid, pressure),
  };
  const scorecard = {
    historical: { canonicalSha256: digest, arrivalComparisons: historical.D3.comparisons,
      jointSupport: historical.D3.withJointArrivalSupport, misses: historical.synthetic.holdoutMisses,
      capacity: historical.D4.capacity, targeted: historical.testing["change-targeted"],
      rankings: by(Object.keys(historical.D5), k => by(Object.keys(historical.D5[k]), m => historical.D5[k][m].rankingAgreement)) },
    replay: { support, ordering, predictions,
      staffingErrors: { regular: staffingErrors(grid, predictions.regular.checks),
        compressed: staffingErrors(pressure, predictions.compressed.checks) },
      matchedArrivalSupport: { regular: openingSupport(panels["grid-100-15"]), compressed: openingSupport(panels["pressure-100-15"]) },
      timingPressure: { regular: timingPressure(panels["grid-100-15"]), compressed: timingPressure(panels["pressure-100-15"]) },
      changedControlTrials: [...queues, "transfer"].filter(k => runs[k].trialDigest !== control.runs[k].trialDigest),
      reproducesMisses: same(predictions.regular.misses, historical.synthetic.holdoutMisses),
      reproducesSurfaces: reproducesSurfaces(maps.regular) },
    maps, diagnostics: diagnostics(mechanisms),
    challenge: staffingChallenge(regular, compressed),
    calibration: { status: "blocked", reason: "No independently qualified organizational, temporal or intervention evidence.",
      historyMatching: null, abcSmc: null, workplacePopulation: null },
  };
  const analysis = { protocol, status: "abstain", scope: "Development diagnostics and synthetic replication only; no workplace coverage.",
    scorecard, audit, ...mechanisms };
  return { ...analysis, analysisDigest: sha256Hex(analysis), runs };
}
