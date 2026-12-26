import { random } from "./util.js";

export const sum = xs => xs.reduce((s, x) => s + x, 0);
export const mean = xs => xs.length ? sum(xs) / xs.length : null;
export const ratio = (a, b) => b ? a / b : null;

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
