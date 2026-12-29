import { mean, pearson, shuffled, sum } from "../policy/statistics.mjs";
import { seedFor } from "../../public/forecast/sampling.js";
import { wasserstein } from "./validation.mjs";

function check(rows, dimensions) {
  if (!dimensions || rows.some(x => x.length !== dimensions || !x.every(Number.isFinite)))
    throw new Error("Expected finite vectors of equal dimension");
}
const squared = (x, y) => sum(x.map((v, j) => (v - y[j]) ** 2));

// Empirical (V-statistic) distances; choose scale and bandwidth on development data.
export function joint(a, b, bandwidth = 1) {
  if (!a.length || !b.length) return null;
  check([...a, ...b], a[0].length);
  if (!(bandwidth > 0 && Number.isFinite(bandwidth))) throw new Error("Invalid bandwidth");
  function contrast(kernel) {
    const pair = (x, y) => mean(x.map(i => mean(y.map(j => kernel(squared(i, j))))));
    return pair(a, a) + pair(b, b) - 2 * pair(a, b);
  }
  return { energy: Math.max(0, -contrast(Math.sqrt)),
    mmd: Math.sqrt(Math.max(0, contrast(d => Math.exp(-d / (2 * bandwidth ** 2))))) };
}

export function temporal(a, b, period) {
  if (!Number.isSafeInteger(period) || period < 1) throw new Error("Invalid period");
  const lag = xs => xs.length < 3 ? null : pearson(xs.slice(1), xs.slice(0, -1));
  const x = lag(a), y = lag(b);
  const phase = (xs, k) => xs.filter((_, i) => i % period === k);
  return { lag1: x == null || y == null ? null : Math.abs(x - y), distribution: wasserstein(a, b),
    seasonal: Math.min(a.length, b.length) < 2 * period ? null :
      mean(Array.from({ length: period }, (_, k) => wasserstein(phase(a, k), phase(b, k)))) };
}

// Aalen-Johansen cumulative incidence. A null cause removes a censored subject
// after all tied events. Do not extrapolate past the shorter follow-up.
export function survival(a, b) {
  if (!a.length || !b.length) return null;
  const rows = [...a, ...b], causes = [...new Set(rows.map(r => r.cause).filter(c => c != null))];
  if (rows.some(r => !Number.isFinite(r.time) || r.time < 0 || r.cause !== null && typeof r.cause !== "string"))
    throw new Error("Invalid survival observation");
  const end = Math.min(...[a, b].map(xs => Math.max(...xs.map(r => r.time))));
  const times = [...new Set(rows.map(r => r.time))].filter(t => t <= end).sort((x, y) => x - y);
  function curve(xs) {
    let s = 1;
    const incidence = causes.map(() => 0);
    return times.map(t => {
      const n = xs.filter(r => r.time >= t).length;
      const events = xs.filter(r => r.time === t && r.cause !== null);
      causes.forEach((c, i) => { incidence[i] += s * events.filter(r => r.cause === c).length / n; });
      s *= 1 - events.length / n;
      return [s, ...incidence];
    });
  }
  const x = curve(a), y = curve(b);
  const difference = j => Math.max(...x.map((r, i) => Math.abs(r[j] - y[i][j])));
  return { end, survival: difference(0), incidence: Object.fromEntries(causes.map((c, i) => [c, difference(i + 1)])) };
}

// Each row is an independent cluster summary. Permute labels within split
// and refit the nearest-centroid classifier for every null draw.
export function classifier(training, evaluation, seed, draws = 199) {
  const samples = [training.real, training.simulated, evaluation.real, evaluation.simulated];
  if (samples.some(s => s.length < 2)) return null;
  if (!Number.isSafeInteger(draws) || draws < 1) throw new Error("Invalid permutations");
  const rows = samples.flat();
  if (new Set(rows.map(r => r.id)).size !== rows.length || rows.some(r => !r.id)) throw new Error("Reused cluster");
  check(rows.map(r => r.values), rows[0].values.length);
  function split(pair, i, name) {
    const xs = shuffled([...pair.real, ...pair.simulated], seedFor(seed, name, i));
    return { real: xs.slice(0, pair.real.length), simulated: xs.slice(pair.real.length) };
  }
  function score(fit, test) {
    const center = xs => xs[0].values.map((_, i) => mean(xs.map(r => r.values[i])));
    const a = center(fit.real), b = center(fit.simulated);
    const predict = r => Math.sign(squared(r.values, a) - squared(r.values, b));
    return .5 + (mean(test.simulated.map(predict)) - mean(test.real.map(predict))) / 4;
  }
  const accuracy = score(training, evaluation);
  let extreme = 0;
  for (let i = 0; i < draws; i++) if (score(split(training, i, "fit"), split(evaluation, i, "test")) >= accuracy) extreme++;
  return { accuracy, draws, p: (extreme + 1) / (draws + 1) };
}
