import { parentPort, Worker, workerData } from "node:worker_threads";
import { seedFor } from "../../public/forecast/sampling.js";
import { bootstrap, counts, group, mean, sum } from "../policy/statistics.mjs";
import { simulator, WEEK } from "./enterprise-model.mjs";
import { randomizedRanks, simulationCalibration } from "./inference.mjs";
import { fingerprint } from "./telemetry.mjs";

const record = (keys, f) => Object.fromEntries(keys.map(k => [k, f(k)]));
const measures = ["base", "borrowed", "service", "total"];
const ownership = ["base", "borrowed"];
const capacity = point => point.base + point.borrowed;
const read = (point, key) => key === "total" ? capacity(point) : point[key];

// Exact finite prior for this experiment, not a factorization of arbitrary
// constrained or hierarchical priors.
function referencePrior(spec) {
  const keys = Object.keys(spec.parameters);
  if (keys.length !== 3 || spec.constraints?.length || Object.keys(spec.fixed ?? {}).length ||
      !["base", "borrowed", "service"].every(k => spec.parameters[k]?.distribution === "choice" &&
        !spec.parameters[k].parent && spec.parameters[k].values.every(Number.isSafeInteger)))
    throw new Error("Recovery requires the independent discrete runner and service priors");
  let rows = [{ point: {}, weight: 1 }];
  for (const k of keys) {
    const { values, weights = values.map(() => 1) } = spec.parameters[k];
    const total = sum(weights);
    rows = rows.flatMap(row => values.map((value, i) =>
      ({ point: { ...row.point, [k]: value }, weight: row.weight * weights[i] / total })));
  }
  return rows;
}

// Only total capacity enters the scheduler during the pre-intervention week.
export function averageOwnership(particles, prior) {
  const cell = p => `${capacity(p.point)}:${p.point.service}`;
  const masses = rows => group(rows, cell, xs => sum(xs.map(r => r.weight)));
  const posterior = masses(particles), baseline = masses(prior);
  if (Object.keys(posterior).some(k => !baseline[k])) throw new Error("Runner split outside prior support");
  return prior.filter(p => posterior[cell(p)]).map(p =>
    ({ point: p.point, weight: posterior[cell(p)] * p.weight / baseline[cell(p)] }));
}

function recoveryScore(rows, truth, key) {
  const actual = read(truth, key);
  const mass = group(rows, r => read(r.point, key), xs => sum(xs.map(r => r.weight)));
  const support = [...new Set([...Object.keys(mass).map(Number), actual])].sort((a, b) => a - b);
  // Integrate the squared CDF error exactly, including a truth outside fitted support.
  let cdf = 0, crps = 0, lower, upper;
  for (const [i, x] of support.entries()) {
    cdf += mass[x] ?? 0;
    if (cdf >= .05) lower ??= x;
    if (cdf >= .95) upper ??= x;
    if (i + 1 < support.length) crps += (support[i + 1] - x) * (cdf - Number(x >= actual)) ** 2;
  }
  return { crps, truthMass: mass[actual] ?? 0, coverage: Number(lower <= actual && actual <= upper), width: upper - lower };
}

function scoreTrial(trial, spec, prior) {
  const { particles, ranks, ...row } = trial;
  if (trial.status !== "complete") return row;
  const { seed, truth } = trial;
  const averaged = averageOwnership(particles, prior);
  const total = randomizedRanks(particles.map(p => ({ ...p, point: { total: capacity(p.point) } })),
    { total: capacity(truth) }, { total: {} }, spec.particles, seedFor(seed, "total"));
  const split = randomizedRanks(averaged, truth, record(ownership, k => spec.parameters[k]),
    spec.particles, seedFor(seed, "split"));
  return { ...row, ranks: { ...ranks, ...total }, splitRanks: split,
    prior: record(measures, k => recoveryScore(prior, truth, k)),
    raw: record(measures, k => recoveryScore(particles, truth, k)),
    averaged: record(ownership, k => recoveryScore(averaged, truth, k)) };
}

export function recoverySummary(rows, spec) {
  const complete = rows.filter(r => r.status === "complete");
  const n = complete.length;
  const status = { trials: rows.length, completed: n, outcomes: counts(rows.map(r => r.status)),
    byCapacity: group(rows.filter(r => r.truth), r => capacity(r.truth), xs => counts(xs.map(r => r.status))) };
  if (!n) return { ...status, status: "unsupported" };
  const radius = Math.min(1, Math.sqrt(Math.log(2 * (measures.length + ownership.length) / .05) / (2 * n)));
  function ranks(key, field) {
    const histogram = Array(spec.particles + 1).fill(0);
    for (const row of complete) histogram[row[field][key]]++;
    let cumulative = 0;
    const deviation = Math.max(...histogram.map((count, i) =>
      Math.abs((cumulative += count) / n - (i + 1) / histogram.length)));
    return { histogram, deviation, outsideBand: deviation > radius };
  }
  function comparison(key, method, baseline) {
    const changes = complete.map(r => r[baseline][key].crps - r[method][key].crps);
    return { reduction: mean(changes), interval95: bootstrap(changes, seedFor(spec.seed, "recovery", key, method)) };
  }
  const summary = (key, method) => record(["crps", "truthMass", "coverage", "width"],
    metric => mean(complete.map(r => r[method][key][metric])));
  return { ...status, status: n < rows.length ? "conditional on completion" : "scored", simultaneous95Radius: radius,
    measures: record(measures, k => ({
      prior: summary(k, "prior"), raw: summary(k, "raw"), ranks: ranks(k, "ranks"),
      priorMinusRaw: comparison(k, "raw", "prior"),
      ...(ownership.includes(k) && { averaged: summary(k, "averaged"), splitRanks: ranks(k, "splitRanks"),
        rawMinusAveraged: comparison(k, "averaged", "raw") }),
    })) };
}

const windows = 4;

function recover(spec, trials, offset) {
  const prior = referencePrior(spec);
  const model = simulator(spec, { start: 0, end: WEEK });
  const keys = Object.keys(spec.observables);
  return simulationCalibration(spec, (point, seed) => fingerprint(model(point, seed), keys), trials, windows, offset)
    .map(trial => scoreTrial(trial, spec, prior));
}

if (workerData?.task === "enterprise-recovery")
  parentPort.postMessage(recover(workerData.spec, workerData.trials, workerData.offset));

// Contiguous ranges keep trial addresses and bootstrap order independent of parallelism.
export async function recoveryPanel(spec, trials, aggregate = false, jobs = 1) {
  if (!Number.isSafeInteger(trials) || trials < 1 || trials > 1000) throw new Error("Invalid recovery trial count");
  if (!Number.isSafeInteger(jobs) || jobs < 1 || jobs > 32) throw new Error("Expected 1 to 32 recovery jobs");
  const n = Math.min(jobs, trials);
  const workers = [];
  async function parallel() {
    try {
      const parts = await Promise.all(Array.from({ length: n }, (_, i) => new Promise((resolve, reject) => {
        const offset = Math.floor(i * trials / n);
        const worker = new Worker(new URL(import.meta.url), { workerData: {
          task: "enterprise-recovery", spec, offset, trials: Math.floor((i + 1) * trials / n) - offset,
        } });
        workers.push(worker);
        worker.once("message", resolve);
        worker.once("error", reject);
        worker.once("exit", code => reject(new Error(`Recovery worker exited without results (${code})`)));
      })));
      return parts.flat();
    } finally {
      await Promise.all(workers.map(w => w.terminate()));
    }
  }
  const rows = n === 1 ? recover(spec, trials, 0) : await parallel();
  return { version: 1, study: "The Calibrated Enterprise", source: "synthetic", protocol: "sbc-panel-v1",
    design: spec, windows, trainingHours: WEEK, summary: recoverySummary(rows, spec), ...(!aggregate && { rows }),
    limitations: ["Within-model parameter recovery only; no protected outcomes used",
      "Ranks test the finite ABC algorithm, not exact inference. No detected deviation is not proof of calibration."] };
}
