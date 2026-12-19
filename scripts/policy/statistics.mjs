import { random } from "../../src/engine/util.js";

export const sum = xs => xs.reduce((s, x) => s + x, 0);
export const mean = xs => xs.length ? sum(xs) / xs.length : null;
export function coefficientOfVariation(xs) {
  const average = mean(xs);
  return xs.length > 1 && average ? Math.sqrt(mean(xs.map(x => (x - average) ** 2))) / average : null;
}
export const ratio = (a, b) => b ? a / b : null;
export const counts = xs => group(xs, String, rows => rows.length);
export function group(rows, key, fn) {
  const groups = new Map();
  rows.forEach((row, i) => {
    const k = key(row, i);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(row);
  });
  return Object.fromEntries([...groups].map(([k, v]) => [k, fn(v)]));
}

export function shuffled(values, seed) {
  const rng = random(seed), copy = Array.from(values);
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function sorted(values) {
  const clean = [];
  for (const x of values) {
    if (x === null) continue;
    if (!Number.isFinite(x)) throw new TypeError("Expected a finite observation or null");
    clean.push(x);
  }
  return Float64Array.from(clean).sort();
}

function percentile(xs, p) {
  if (!(p >= 0 && p <= 1)) throw new RangeError("Invalid percentile");
  if (!xs.length) return null;
  const k = (xs.length - 1) * p, i = Math.floor(k);
  return xs[i] + (xs[Math.ceil(k)] - xs[i]) * (k - i);
}
export const quantile = (values, p) => percentile(sorted(values), p);
// Archived studies use order statistics rather than interpolation.
export function nearestRank(xs, p) {
  if (!(p >= 0 && p <= 1)) throw new RangeError("Expected a probability");
  return xs.length ? xs[Math.max(0, Math.ceil(xs.length * p) - 1)] : null;
}
export const variance = xs => covariance(xs, xs);

function complete(x, y) {
  if (x.length !== y.length) throw new RangeError("Unpaired observations");
  const a = [], b = [];
  for (let i = 0; i < x.length; i++) if (x[i] !== null && y[i] !== null) {
    if (!Number.isFinite(x[i]) || !Number.isFinite(y[i])) throw new TypeError("Non-finite observation");
    a.push(x[i]); b.push(y[i]);
  }
  return [a, b];
}

export function covariance(x, y) {
  const [a, b] = complete(x, y), u = mean(a), v = mean(b);
  if (a.length < 2) return null;
  return a.reduce((s, z, i) => s + (z - u) * (b[i] - v), 0) / (a.length - 1);
}

export function pearson(x, y) {
  const [a, b] = complete(x, y);
  return ratio(covariance(a, b), Math.sqrt(variance(a) * variance(b)));
}

function ranks(xs) {
  const order = Array.from(xs, (_, i) => i).sort((i, j) => xs[i] - xs[j]);
  const result = new Float64Array(xs.length);
  for (let i = 0; i < xs.length;) {
    let j = i + 1;
    while (j < xs.length && xs[order[j]] === xs[order[i]]) j++;
    for (let k = i; k < j; k++) result[order[k]] = (i + j + 1) / 2;
    i = j;
  }
  return result;
}

export function spearman(x, y) {
  const [a, b] = complete(x, y);
  return pearson(ranks(a), ranks(b));
}

export function frequency(xs) {
  const frequencies = counts(xs), proportions = Object.values(frequencies).map(n => n / xs.length);
  return { count: xs.length, frequencies, entropy: -sum(proportions.map(p => p * Math.log2(p))),
    largestShare: xs.length ? proportions.reduce((a, b) => Math.max(a, b), 0) : null };
}

// The outer bins extend to infinity. Freeze the internal edges from the reference sample.
export function histogram(values, edges = null) {
  const xs = sorted(values);
  if (!edges) edges = xs.length ? [...new Set(Array.from({ length: 9 }, (_, i) => percentile(xs, (i + 1) / 10)))] : [];
  const bins = new Uint32Array(edges.length + 1);
  let i = 0;
  for (const x of xs) {
    while (i < edges.length && x > edges[i]) i++;
    bins[i]++;
  }
  return { edges, counts: [...bins], missing: values.length - xs.length };
}

export function describe(values) {
  const xs = sorted(values), n = xs.length, q = p => percentile(xs, p);
  const v = variance(xs), q1 = q(.25), q3 = q(.75), iqr = n ? q3 - q1 : null;
  return { count: n, missing: values.length - n, missingRate: ratio(values.length - n, values.length),
    mean: mean(xs), variance: v, sd: v == null ? null : Math.sqrt(v), min: q(0), q1, median: q(.5), q3, iqr, p95: q(.95), max: q(1),
    outliers: xs.reduce((k, x) => k + Number(x < q1 - 1.5 * iqr || x > q3 + 1.5 * iqr), 0), histogram: histogram(values) };
}

function divergence(a, b, smoothing) {
  const n = sum(a), m = sum(b);
  if (!n || !m) return { js: null, psi: null };
  let js = 0, psi = 0;
  for (let i = 0; i < a.length; i++) {
    const p = (a[i] + smoothing) / (n + smoothing * a.length);
    const q = (b[i] + smoothing) / (m + smoothing * b.length);
    const mid = (p + q) / 2;
    js += (p * Math.log2(p / mid) + q * Math.log2(q / mid)) / 2;
    psi += (q - p) * Math.log(q / p);
  }
  return { js, psi };
}

export function distance(reference, current, categorical = false, smoothing = .5) {
  if (!(smoothing > 0)) throw new RangeError("Smoothing must be positive");
  if (categorical) {
    const x = counts(reference), y = counts(current), keys = [...new Set([...Object.keys(x), ...Object.keys(y)])].sort();
    const a = keys.map(k => Object.hasOwn(x, k) ? x[k] : 0), b = keys.map(k => Object.hasOwn(y, k) ? y[k] : 0);
    return { ...divergence(a, b, smoothing), shifts: Object.fromEntries(keys.map((k, i) =>
      [k, reference.length && current.length ? b[i] / current.length - a[i] / reference.length : null])) };
  }
  const x = sorted(reference), y = sorted(current);
  const r = histogram(reference), c = histogram(current, r.edges);
  const scores = { ...divergence([...r.counts, r.missing], [...c.counts, c.missing], smoothing), reference: r, current: c };
  if (!x.length || !y.length) return { ...scores, ks: null, wasserstein: null, meanShift: null, quantileShifts: null };
  let i = 0, j = 0, ks = 0, wasserstein = 0, last = Math.min(x[0], y[0]);
  while (i < x.length || j < y.length) {
    const next = Math.min(x[i] ?? Infinity, y[j] ?? Infinity);
    wasserstein += (next - last) * Math.abs(i / x.length - j / y.length);
    while (x[i] === next) i++;
    while (y[j] === next) j++;
    ks = Math.max(ks, Math.abs(i / x.length - j / y.length));
    last = next;
  }
  return { ...scores, ks, wasserstein, meanShift: mean(y) - mean(x),
    quantileShifts: [.1, .5, .9].map(p => percentile(y, p) - percentile(x, p)) };
}

function bootstrapInterval(draws, alpha, sample, endpoint) {
  const samples = new Float64Array(draws);
  for (let i = 0; i < draws; i++) {
    const x = sample(i);
    if (!Number.isFinite(x)) return null;
    samples[i] = x;
  }
  samples.sort();
  return [endpoint(samples, alpha / 2), endpoint(samples, 1 - alpha / 2)];
}

function resample(values, rng) {
  return Array.from(values, () => values[Math.floor(rng() * values.length)]);
}

export function bootstrap(values, seed, draws = 1000, alpha = .05, statistic = mean) {
  if (values.length < 2) return null;
  const rng = random(seed);
  return bootstrapInterval(draws, alpha, () => statistic(resample(values, rng)), percentile);
}

// Reuse the same sampled blocks for every endpoint of a matched comparison.
export function bootstrapBlocks(values, seed, draws = 1000, alpha = .05, endpoint = percentile) {
  const rng = random(seed);
  const blocks = Array.from({ length: draws }, () => resample(values, rng));
  return statistic => values.length < 2 ? null : bootstrapInterval(draws, alpha, i => statistic(blocks[i]), endpoint);
}

export function permutation(differences, seed, draws = 4096) {
  if (differences.length < 2) return null;
  const rng = random(seed), target = Math.abs(sum(differences)), exact = differences.length <= 16;
  const n = exact ? 2 ** differences.length : draws;
  let extreme = 0;
  for (let k = 0; k < n; k++) {
    const value = differences.reduce((s, x, i) => s + ((exact ? k & (1 << i) : rng() < .5) ? x : -x), 0);
    if (Math.abs(value) >= target - Number.EPSILON * Math.max(1, target)) extreme++;
  }
  return exact ? extreme / n : (extreme + 1) / (n + 1);
}

export function holm(pValues) {
  const out = pValues.map(() => null);
  let lower = 0;
  const order = pValues.map((_, i) => i).filter(i => pValues[i] != null).sort((i, j) => pValues[i] - pValues[j]);
  order.forEach((i, k) => { out[i] = lower = Math.max(lower, Math.min(1, pValues[i] * (pValues.length - k))); });
  return out;
}

// Normal approximation for planning paired runs (not the test used to qualify).
function cdf(z) {
  const t = 1 / (1 + .2316419 * Math.abs(z));
  const tail = .39894228 * Math.exp(-z * z / 2) * t *
    (.31938153 + t * (-.356563782 + t * (1.781477937 + t * (-1.821255978 + 1.330274429 * t))));
  return z < 0 ? tail : 1 - tail;
}
function normalQuantile(p) {
  let lo = -9, hi = 9;
  for (let i = 0; i < 60; i++) {
    const z = (lo + hi) / 2;
    if (cdf(z) < p) lo = z;
    else hi = z;
  }
  return hi;
}
export function planSamples(sd, improvement, n, alpha = .05, power = .8) {
  if (!(sd > 0 && improvement > 0 && power > .5 && power < 1 && alpha > 0 && alpha < 1)) throw new RangeError("Invalid power design");
  const z = normalQuantile(1 - alpha / 2), effect = improvement * Math.sqrt(n) / sd;
  return { required: Math.max(2, Math.ceil(((z + normalQuantile(power)) * sd / improvement) ** 2)),
    expectedPower: cdf(effect - z) + cdf(-effect - z) };
}

export function paired(baseline, candidate, metric, { direction = "max", margin = 0, minimum = 0, seed = "paired", alpha = .05 } = {}) {
  if (baseline.length !== candidate.length) throw new Error("Unmatched runs");
  const keys = new Set(), pairs = [];
  baseline.forEach((a, i) => {
    const b = candidate[i], key = JSON.stringify([a.seed, a.family, a.population]);
    if (!a.seed || !a.family || keys.has(key) || key !== JSON.stringify([b.seed, b.family, b.population]) ||
        a.initial !== b.initial || a.schedule !== b.schedule)
      throw new Error("Mismatched or duplicate paired scenario");
    keys.add(key);
    if (Number.isFinite(a.metrics[metric]) && Number.isFinite(b.metrics[metric]))
      pairs.push({ seed: a.seed, family: a.family, a: a.metrics[metric], b: b.metrics[metric] });
  });
  // One RNG seed is one block even when it appears in several workloads or populations.
  const average = rows => mean(rows.map(p => p.b - p.a));
  const blocks = Object.values(group(pairs, p => p.seed, rows => rows));
  const a = blocks.map(rows => mean(rows.map(p => p.a))), b = blocks.map(rows => mean(rows.map(p => p.b)));
  const diffs = blocks.map(average), delta = mean(diffs), v = variance(diffs);
  const interval = bootstrap(diffs, seed, 1000, alpha);
  const signed = interval && (direction === "max" ? interval : [-interval[1], -interval[0]]);
  const families = group(pairs, p => p.family, average);
  return { metric, n: diffs.length, runs: pairs.length, missing: baseline.length - pairs.length, families: Object.keys(families).length,
    baseline: { mean: mean(a), median: quantile(a, .5) }, candidate: { mean: mean(b), median: quantile(b, .5) },
    delta, relative: ratio(delta, Math.abs(mean(a))), interval, alpha, effectSize: ratio(delta, Math.sqrt(v)),
    seedVariance: v, familyVariance: variance(Object.values(families)), familyEffects: families,
    p: permutation(diffs, seed), practical: !!signed && signed[0] >= minimum,
    nonInferior: !!signed && signed[0] >= -margin, equivalent: !!signed && signed[0] >= -margin && signed[1] <= margin };
}
