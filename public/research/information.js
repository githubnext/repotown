import { mean, sum } from "../engine/modules/experiment-statistics.js";

export const expectation = (weights, values) => sum(weights.map((w, i) => w * values[i]));
export const entropy = weights => -sum(weights.map(p => p ? p * Math.log2(p) : 0));
const best = (weights, utilities) => Math.max(...utilities.map(u => expectation(weights, u)));
const variance = (w, xs) => {
  const center = expectation(w, xs);
  return expectation(w, xs.map(x => (x - center) ** 2));
};

function partition(weights, labels) {
  return [...new Set(labels)].map(label => weights.map((p, i) => labels[i] === label ? p : 0));
}

export function condition(weights, likelihood, positive) {
  const joint = weights.map((p, i) => p * (positive ? likelihood[i] : 1 - likelihood[i]));
  const mass = sum(joint);
  if (!mass) throw Error("Observation outside model support");
  return joint.map(p => p / mass);
}

// Enumerate the posterior predictive branches. Each utility vector is one
// available action, indexed by the same joint particles as the likelihood.
export function information({ weights, likelihood, families, parameter, prediction, utilities, cost = 0 }) {
  const bounded = xs => xs.every(x => Number.isFinite(x) && x >= 0 && x <= 1);
  if (!weights.length || !bounded(weights) || Math.abs(sum(weights) - 1) > 1e-9 || !bounded(likelihood) ||
      !utilities.length || !Number.isFinite(cost) || cost < 0 || families.length !== weights.length ||
      ![parameter, prediction, likelihood, ...utilities].every(xs => xs.length === weights.length && xs.every(Number.isFinite)))
    throw Error("Invalid joint research distribution");
  const value = best(weights, utilities);
  const perfect = labels => sum(partition(weights, labels).map(w => best(w, utilities))) - value;
  const evpi = expectation(weights, weights.map((_, i) => Math.max(...utilities.map(u => u[i])))) - value;
  const probability = expectation(weights, likelihood);
  const branches = [false, true].flatMap(positive => {
    const mass = positive ? probability : 1 - probability;
    return mass > 1e-14 ? [{ mass, w: condition(weights, likelihood, positive) }] : [];
  });
  const after = f => sum(branches.map(({ mass, w }) => mass * f(w)));
  const reduction = f => Math.max(0, f(weights) - after(f));
  const modelEntropy = w => entropy(partition(w, families).map(sum));
  const evsi = Math.max(0, after(w => best(w, utilities)) - value);
  return { probability, information: reduction(entropy), expectedEntropy: after(entropy),
    discrimination: reduction(modelEntropy), parameterReduction: reduction(w => variance(w, parameter)),
    predictiveReduction: reduction(w => variance(w, prediction)), evpi, parameterEVPPI: perfect(parameter),
    modelEVPPI: perfect(families), evsi, expectedRegret: Math.max(0, evpi - evsi), net: evsi - cost };
}

// Union bound over every registered endpoint, design and look. Each observation
// must be a fresh matched block, never a worker step or individual ticket.
export function simultaneous(xs, tests, alpha = .05) {
  if (!Number.isSafeInteger(tests) || tests < 1 || !(alpha > 0 && alpha < 1) ||
      !xs.length || !xs.every(x => x === 0 || x === 1)) throw Error("Expected bounded binary blocks");
  const estimate = mean(xs), radius = Math.sqrt(Math.log(2 * tests / alpha) / (2 * xs.length));
  return { estimate, radius, lower: Math.max(0, estimate - radius), upper: Math.min(1, estimate + radius) };
}

// Bayesian linear regression with unit Gaussian prior and fixed observation
// variance. Rank-one updates avoid inverting a potentially singular design.
export function regression(rows, noise = .25) {
  if (!rows.length || !(noise > 0) || !Number.isFinite(noise)) throw Error("Missing surrogate support");
  const n = rows[0].x.length;
  const valid = x => x.length === n && n > 0 && x.every(Number.isFinite);
  const dot = (a, b) => sum(a.map((v, i) => v * b[i]));
  let coefficients = Array(n).fill(0);
  let covariance = coefficients.map((_, i) => coefficients.map((_, j) => Number(i === j)));
  for (const { x, y } of rows) {
    if (!valid(x) || !Number.isFinite(y)) throw Error("Invalid surrogate data");
    const projected = covariance.map(row => dot(row, x));
    const scale = noise + dot(x, projected), residual = y - dot(x, coefficients);
    coefficients = coefficients.map((b, i) => b + projected[i] * residual / scale);
    covariance = covariance.map((row, i) => row.map((v, j) => v - projected[i] * projected[j] / scale));
  }
  return x => {
    if (!valid(x)) throw Error("Invalid surrogate query");
    const extrapolation = x.some((v, j) => rows.every(r => v < r.x[j]) || rows.every(r => v > r.x[j]));
    const sd = Math.sqrt(noise + dot(x, covariance.map(row => dot(row, x))));
    return { estimate: dot(x, coefficients), sd, extrapolation };
  };
}
