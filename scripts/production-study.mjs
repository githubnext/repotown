// Paired, synthetic runs of the game engine. A seed, not a tick or incident,
// is one independent observation.
import assert from "node:assert/strict";
import { feedback, roster, run, scenarios } from "../src/engine/studies/production-study.js";
export { feedback, run };

const sum = values => values.reduce((a, b) => a + b, 0);
const mean = values => values.length ? sum(values) / values.length : null;
const quantile = (sorted, p) => sorted[Math.ceil(sorted.length * p) - 1];

export function summarize(values) {
  const sorted = values.filter(v => v != null).sort((a, b) => a - b);
  assert(sorted.every(Number.isFinite));
  const n = sorted.length;
  if (!n) return { n };
  const average = mean(sorted);
  const sd = n > 1 ? Math.sqrt(sum(sorted.map(v => (v - average) ** 2)) / (n - 1)) : null;
  const margin = sd == null ? null : 1.96 * sd / Math.sqrt(n);
  return { n, mean: average, sd, median: quantile(sorted, .5), p95: quantile(sorted, .95),
    ci95: margin == null ? null : [average - margin, average + margin] };
}

export function compare(reference, treatment) {
  assert.deepEqual(reference.map(r => r.seed), treatment.map(r => r.seed));
  return Object.fromEntries(Object.keys(reference[0].metrics).map(key => {
    const before = reference.map(r => r.metrics[key]);
    const after = treatment.map(r => r.metrics[key]);
    const delta = after.map((v, i) => v == null || before[i] == null ? null : v - before[i]);
    return [key, { reference: summarize(before), treatment: summarize(after), delta: summarize(delta) }];
  }));
}


function longitudinal(seeds) {
  return Object.fromEntries([1, 2, 4, 8].map(people => {
    const accumulate = seeds.map(seed => feedback(seed, people, false));
    const repay = seeds.map(seed => feedback(seed, people, true));
    return [people, { accumulate, repay, comparison: compare(accumulate, repay) }];
  }));
}

// Warning thresholds, not assertions that extreme outcomes are impossible.
function pathologies(rows) {
  const count = test => rows.filter(row => test(row.metrics)).length;
  return {
    weeks: rows.length,
    noFault: count(m => m.faults === 0),
    dayUnavailable: count(m => m.unavailable >= 24),
    weekMostlyFrozen: count(m => m.frozenHours >= 84),
    heldAtCutoff: count(m => m.pending > 0),
    noDelivery: count(m => !m.deployments),
    restThreshold: count(m => m.peakFatigue >= .7),
    chronicFatigue: count(m => m.tiredHours >= 24),
    rapidTransitions: count(m => m.oscillations >= 84),
    overloaded: count(m => m.engineeringHours > 40),
    noRest: count(m => m.tiredHours > 0 && !m.recoveryHours),
    featureStarvation: count(m => m.featureHours < roster.length * 4),
    oldQueue: count(m => m.maxAge >= 24),
    unresolved: count(m => m.unresolved > 0),
    invalid: count(m => m.minor + m.major + m.critical !== m.incidents ||
      m.failed < 0 || m.failed > m.requests || m.affected > m.deployments ||
      m.peakFatigue > 1 || m.frozenHours > 168 || m.degraded + m.unavailable > 168),
  };
}

export function study(count = 128) {
  const seeds = Array.from({ length: count }, (_, i) => `production-${i}`);
  const runs = Object.fromEntries(Object.entries(scenarios).map(([name, options]) =>
    [name, seeds.map(seed => run(seed, options))]));
  const pairs = Object.keys(scenarios).slice(1).map(name => ["baseline", name]);
  pairs.push(["lowDebt", "highDebt"], ["lowQuality", "highQuality"], ["clear", "storm"],
    ["clearLow", "clearHigh"], ["stormLow", "stormHigh"], ["frequent", "batched"]);
  const comparisons = Object.fromEntries(pairs.map(([a, b]) => [`${b}-${a}`, compare(runs[a], runs[b])]));
  const interaction = Object.fromEntries(Object.keys(runs.baseline[0].metrics).map(key => [key,
    summarize(seeds.map((_, i) => {
      const [a, b, c, d] = ["stormHigh", "stormLow", "clearHigh", "clearLow"].map(name => runs[name][i].metrics[key]);
      return [a, b, c, d].includes(null) ? null : (a - b) - (c - d);
    })),
  ]));
  const checks = Object.fromEntries(Object.entries(runs).map(([name, rows]) => [name, pathologies(rows)]));
  return { scenarios, runs, comparisons, interaction, checks, longitudinal: longitudinal(seeds) };
}

if (import.meta.main) console.log(JSON.stringify(study()));
