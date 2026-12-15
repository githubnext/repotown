import { random } from "../../src/engine/util.js";
import { byAttainment } from "./evolution.mjs";
import { configuration } from "./train.mjs";

// Search in log coordinates so a step means the same relative change at every scale.
export function campaignSpace(design) {
  const { base, grid, epochs, configurations } = design.training;
  const keys = Object.keys(grid ?? {}).sort();
  if (design.architectures.length !== 1 || !keys.length || configurations < 4 || configurations > 10000 ||
      (configurations - 1) % 3 || keys.some(key => {
        const range = grid[key];
        return !["learningRate", "decay", "clip", "maximum"].includes(key) || Object.hasOwn(base ?? {}, key) ||
          !Array.isArray(range) || range.length !== 2 || !range.every(Number.isFinite) || !(range[1] > range[0] && range[0] > 0);
      })) throw new Error("Invalid SPSA campaign bounds, architecture or configuration budget");
  const fixed = { ...base, hidden: design.architectures[0], epochs };
  for (const edge of [0, 1]) configuration({ ...fixed, ...Object.fromEntries(keys.map(k => [k, grid[k][edge]])) });
  const parameters = point => Object.fromEntries(keys.map((key, j) => {
    const [lo, hi] = grid[key];
    return [key, Math.max(lo, Math.min(hi, Math.exp(Math.log(lo) + point[j] * (Math.log(hi) - Math.log(lo)))))];
  }));
  return { fixed, parameters, start: keys.map(() => .5), iterations: (configurations - 1) / 3 };
}

// Two common-seed probes estimate all partial derivatives, even for discontinuous town outcomes.
export function spsa(start, iterations, seed, measure, report) {
  const rng = random(seed), m = start.map(() => 0), v = start.map(() => 0);
  let point = start, updates = 0;
  const initial = measure(point, 0, 0);
  report({ step: 0, center: initial });
  for (let step = 1; step <= iterations; step++) {
    const radius = .2 / step ** .101, direction = point.map(() => rng() < .5 ? -1 : 1);
    const probe = sign => point.map((x, j) => x + sign * radius * direction[j]);
    const i = step * 3;
    const plus = measure(probe(1), i - 2, step), minus = measure(probe(-1), i - 1, step);
    if (plus === null || minus === null) {
      report({ step, plus, minus, radius, direction, skipped: true });
      continue;
    }
    const gradient = direction.map(sign => sign * (plus - minus) / (2 * radius));
    if (!gradient.every(Number.isFinite)) throw new RangeError("Non-finite campaign gradient");
    updates++;
    // Bias-corrected Adam. Reserve room for the next symmetric perturbation.
    const next = step === iterations ? 0 : .2 / (step + 1) ** .101;
    point = point.map((x, j) => {
      m[j] = .9 * m[j] + .1 * gradient[j];
      v[j] = .999 * v[j] + .001 * gradient[j] ** 2;
      const delta = .12 * (m[j] / (1 - .9 ** updates)) / (Math.sqrt(v[j] / (1 - .999 ** updates)) + 1e-8);
      return Math.max(next, Math.min(1 - next, x - delta));
    });
    report({ step, plus, minus, radius, direction, gradient, center: measure(point, i, step) });
  }
}

export function optimize(design, assess, progress) {
  const { fixed, parameters, start, iterations } = campaignSpace(design);
  const history = [], points = new Map();
  let winner = null, leader = null;
  const eligible = c => !c.unstable && !c.fitness.missed && !c.best.fitness.missed &&
    Math.min(c.score, c.best.score) >= design.thresholds.validationScore;
  const rank = (a, b) => Number(eligible(b)) - Number(eligible(a)) || byAttainment(a.fitness, b.fitness) || b.score - a.score;
  function measure(point, i, step) {
    const values = parameters(point), key = JSON.stringify(values);
    if (points.has(key)) return points.get(key);
    const candidate = assess({ ...fixed, ...values }, i, step, history);
    let loss = null;
    if (candidate) {
      const { fitness, score } = candidate;
      // A bounded surrogate guides descent; selection still uses the registered goal ordering.
      loss = (eligible(candidate) ? 0 : 3) + fitness.missed -
        (Math.tanh(fitness.worst) + Math.tanh(fitness.average)) / 2 - .1 * Math.tanh(score);
      if (!winner || rank(candidate, winner) < 0) {
        winner = candidate;
        leader = { i, values, fitness, score, eligible: eligible(candidate) };
      }
    }
    points.set(key, loss);
    return loss;
  }
  spsa(start, iterations, design.seeds.search, measure, row => {
    history.push({ ...row, leader, evaluated: points.size });
    progress?.(history);
  });
  return { winner, history };
}
