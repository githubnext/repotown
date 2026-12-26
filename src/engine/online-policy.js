import { fail, oneOf, random } from "./util.js";
import { whole } from "./playbooks/manifest.js";

export const algorithms = ["epsilon", "ucb", "thompson", "linear"];
const dot = (a, b) => a.reduce((s, n, i) => s + n * b[i], 0);
const best = scores => scores.indexOf(Math.max(...scores));

// Disjoint ridge regression, starting with identity precision. Refit the
// retained window so expired observations leave neither means nor bonuses.
function linear(rows, x) {
  const inverse = x.map((_, i) => x.map((_, j) => Number(i === j)));
  const b = x.map(() => 0);
  for (const { context, reward } of rows) {
    const v = inverse.map(row => dot(row, context));
    const scale = 1 + dot(context, v);
    for (let i = 0; i < x.length; i++) {
      b[i] += context[i] * reward;
      for (let j = 0; j < x.length; j++) inverse[i][j] -= v[i] * v[j] / scale;
    }
  }
  const v = inverse.map(row => dot(row, x));
  return { mean: dot(v, b), uncertainty: Math.sqrt(Math.max(0, dot(v, x))) };
}

export function createPolicy(options, saved = undefined) {
  options = structuredClone(options);
  const { algorithm, seed, frozen = false, epsilon = .15, budget = 4, window = 64, prior = [] } = options;
  oneOf(algorithm, algorithms, "online algorithm");
  whole(window, 1, 100000, "feedback window");
  whole(budget, 0, 100000, "exploration budget");
  if (!(Number.isFinite(epsilon) && epsilon >= 0 && epsilon <= 1) ||
      !(Number.isSafeInteger(seed) || typeof seed === "string" && seed.length) ||
      typeof frozen !== "boolean") fail("Invalid online settings");
  const initial = structuredClone(prior.slice(-window));
  let samples, trace, spent, clock;
  function reset() {
    samples = structuredClone(initial);
    trace = [];
    spent = 0;
    clock = null;
  }
  reset();
  if (saved) {
    if (JSON.stringify(saved.options) !== JSON.stringify(options)) fail("Incompatible policy checkpoint");
    ({ samples, trace, spent, clock } = structuredClone(saved));
  }
  function decide(at, context, eligible, fallback) {
    const id = trace.length;
    if (!Number.isFinite(at) || clock !== null && at < clock || at <= trace.at(-1)?.at ||
        !Array.isArray(eligible) || !Array.isArray(context) || !context.length ||
        !context.every(n => Number.isFinite(n) && Math.abs(n) <= 1) ||
        trace.length && trace[0].context.length !== context.length ||
        samples.some(s => s.context.length !== context.length || !s.context.every(Number.isFinite) ||
          !Number.isFinite(s.reward) || s.reward < 0 || s.reward > 1) ||
        new Set(eligible).size !== eligible.length || !eligible.includes(fallback) ||
        !eligible.every(a => typeof a === "string" && a)) fail("Invalid policy observation");
    const estimates = eligible.map(action => {
      const rows = samples.filter(s => s.action === action);
      if (algorithm === "linear") return linear(rows, context);
      const n = rows.length, total = rows.reduce((sum, s) => sum + s.reward, 0);
      if (algorithm === "thompson") return { mean: (.5 + total) / (1 + n), uncertainty: .5 / Math.sqrt(1 + n) };
      return { mean: n ? total / n : .5, uncertainty: n ? Math.sqrt(2 * Math.log(1 + samples.length) / n) : 10 };
    });
    const means = estimates.map(e => e.mean), greedy = best(means);
    const probabilities = eligible.map(() => 0);
    if (spent >= budget || eligible.length === 1) probabilities[greedy] = 1;
    else if (algorithm === "epsilon") {
      probabilities.fill(epsilon / eligible.length);
      probabilities[greedy] += 1 - epsilon;
    } else if (algorithm === "thompson") {
      // Gaussian Thompson sampling: condition on a logged finite proposal
      // pool, then draw from its exact categorical distribution.
      const rng = random(`${seed}:posterior:${id}`);
      const normal = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
      for (let i = 0; i < 64; i++)
        probabilities[best(estimates.map(e => e.mean + e.uncertainty * normal()))] += 1 / 64;
    } else {
      probabilities[best(estimates.map(e => e.mean + e.uncertainty))] = 1;
    }
    let draw = random(`${seed}:choice:${id}`)();
    const index = probabilities.findIndex(p => (draw -= p) < 0);
    const explored = index !== greedy;
    if (explored) spent++;
    const row = { id, at, context: [...context], eligible: [...eligible], estimates, probabilities,
      action: eligible[index], abstained: eligible.length === 1, explored, fallback };
    trace.push(row);
    clock = at;
    return structuredClone(row);
  }
  function feedback(id, at, reward) {
    const row = trace[id];
    if (!Number.isSafeInteger(id) || !row || row.update || !Number.isFinite(at) || at < clock || at <= row.at || !Number.isFinite(reward) ||
        reward < 0 || reward > 1) fail("Invalid or duplicate delayed reward");
    const learned = !frozen && !row.abstained;
    if (learned) {
      samples.push({ context: row.context, action: row.action, reward });
      if (samples.length > window) samples.shift();
    }
    row.reward = reward;
    row.update = { at, learned, samples: samples.length };
    clock = at;
  }
  return { decide, feedback, reset, save: () => structuredClone({ options, samples, trace, spent, clock }) };
}
