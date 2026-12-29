import { random } from "./util.js";

export function shuffled(values, seed) {
  const rng = random(seed), copy = Array.from(values);
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export const sum = xs => xs.reduce((s, x) => s + x, 0);
export const mean = xs => xs.length ? sum(xs) / xs.length : null;
export const ratio = (a, b) => b ? a / b : null;

// The first factor varies fastest. Reuse the same order when computing
// a within-block main effect or a difference of differences.
export function binaryDesign(names, levels = {}) {
  if (!names.length || names.length > 16 || new Set(names).size !== names.length ||
      names.some(k => Object.hasOwn(levels, k) && levels[k].length !== 2)) throw new Error("Invalid binary design");
  return Array.from({ length: 2 ** names.length }, (_, mask) =>
    Object.fromEntries(names.map((name, i) => [name, (levels[name] ?? [false, true])[(mask >> i) & 1]])));
}

export function binaryContrast(rows, names, a, b, read) {
  if (rows.length !== 2 ** names.length || !names.includes(a) || !names.includes(b))
    throw new Error("Incomplete factorial or unknown factor");
  const x = 1 << names.indexOf(a), y = 1 << names.indexOf(b);
  return mean(rows.flatMap((row, index) => {
    if (index & (x | y)) return [];
    const d = read(rows[index + x]) - read(row);
    return [a === b ? d : read(rows[index + x + y]) - read(rows[index + y]) - d];
  }));
}

export function group(rows, key, fn) {
  const groups = new Map();
  rows.forEach((row, i) => {
    const k = key(row, i);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(row);
  });
  return Object.fromEntries([...groups].map(([k, v]) => [k, fn(v)]));
}

export function percentile(xs, p) {
  if (!(p >= 0 && p <= 1)) throw new RangeError("Invalid percentile");
  if (!xs.length) return null;
  const k = (xs.length - 1) * p, i = Math.floor(k);
  const low = xs[i], high = xs[Math.ceil(k)], weight = k - i;
  // Opposite finite extremes can overflow the difference.
  return Number.isFinite(high - low) ? low + (high - low) * weight : low * (1 - weight) + high * weight;
}

// Empirical VaR and ES in outcome units. Include just enough of the
// boundary atom to integrate precisely the requested probability mass.
export function tail(values, level, direction) {
  const ordered = direction === "max" ? values : values.toReversed();
  const mass = (1 - level) * ordered.length;
  const n = Math.floor(mass), index = Math.ceil(level * ordered.length) - 1;
  return { var: ordered[ordered.length - 1 - index],
    shortfall: (sum(ordered.slice(0, n)) + (mass - n) * (ordered[n] ?? 0)) / mass };
}

export function bootstrap(values, seed, draws = 1000, alpha = .05, statistic = mean, endpoint = percentile) {
  if (values.length < 2) return null;
  const rng = random(seed), samples = new Float64Array(draws);
  for (let i = 0; i < draws; i++) {
    const x = statistic(Array.from(values, () => values[Math.floor(rng() * values.length)]));
    if (!Number.isFinite(x)) return null;
    samples[i] = x;
  }
  samples.sort();
  return [endpoint(samples, alpha / 2), endpoint(samples, 1 - alpha / 2)];
}

export function frontier(items, loss) {
  const points = items.map(loss);
  return items.filter((_, i) => !points.some(y =>
    points[i].every((v, j) => v >= y[j]) && points[i].some((v, j) => v > y[j])));
}

export function coefficientOfVariation(xs) {
  const average = mean(xs);
  return xs.length > 1 && average ? Math.sqrt(mean(xs.map(x => (x - average) ** 2))) / average : null;
}

// Archived studies use order statistics rather than interpolation.
export function nearestRank(xs, p) {
  if (!(p >= 0 && p <= 1)) throw new RangeError("Expected a probability");
  return xs.length ? xs[Math.max(0, Math.ceil(xs.length * p) - 1)] : null;
}

export function series(values) {
  const sorted = [...values].sort((a, b) => a - b), n = sorted.length;
  const quantile = q => n ? sorted[Math.ceil(q * n / 100) - 1] : null;
  return { n, p50: quantile(50), p75: quantile(75), p90: quantile(90) };
}
