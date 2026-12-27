import { hash, random } from "../engine/modules/util.js";
import { gaussianRoot } from "./correlation.js";

const primes = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53];
export const streams = ["exogenous", "population", "npc", "workload", "incident", "intervention"];
export const seedFor = (...address) => hash(JSON.stringify(address)) * 2 ** 32;
export const eventUniform = (seed, stream, ...event) => random(seedFor(seed, stream, ...event))();

function halton(n, base) {
  let value = 0, weight = 1;
  for (; n; n = Math.floor(n / base)) value += (n % base) * (weight /= base);
  return value;
}

// Each block is a fresh randomization, not one point in a dependent design.
export function uniforms(method, size, dimension, seed) {
  const rng = random(seed);
  if (method === "halton" && dimension >= primes.length) throw new Error("Halton supports at most 16 dimensions");
  const shift = rng();
  const strata = Array.from({ length: size }, (_, i) => i);
  if (method === "lhs" || method === "stratified" && !dimension) {
    for (let i = size - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [strata[i], strata[j]] = [strata[j], strata[i]];
    }
    return strata.map(i => (i + rng()) / size);
  }
  return strata.map(i => method === "halton" ? (halton(i + 1, primes[dimension]) + shift) % 1 : rng());
}

function cdf(z) {
  const x = Math.abs(z), t = 1 / (1 + .2316419 * x);
  const q = Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI) * t *
    (.319381530 + t * (-.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z === 0 ? .5 : z < 0 ? q : 1 - q;
}

function discrete(values, weights = values.map(() => 1)) {
  const total = weights.reduce((a, b) => a + b, 0);
  if (!values.length || values.length !== weights.length || !weights.every(w => w > 0 && Number.isFinite(w)) ||
      !Number.isFinite(total)) throw new Error("Invalid empirical distribution or scenario weights");
  return u => {
    let remaining = u * total;
    for (let i = 0; i < weights.length; ++i) if ((remaining -= weights[i]) < 0) return values[i];
    return values.at(-1);
  };
}

export function marginal(factor) {
  const { kind, mean, scale, integer, values, weights } = factor;
  if (kind === "empirical") {
    const choose = discrete(values, weights);
    return z => choose(cdf(z));
  }
  if (!["normal", "uniform"].includes(kind) || !Number.isFinite(mean) || !Number.isFinite(scale) || scale < 0)
    throw new Error("Expected normal or uniform with finite mean and nonnegative scale");
  return z => {
    const value = mean + scale * (kind === "normal" ? z : 2 * cdf(z) - 1);
    if (!Number.isFinite(value)) throw new Error("Nonfinite factor");
    return integer ? Math.round(value) : value;
  };
}

export function scenarioGenerator(spec) {
  const { sampling: { seed, method, points = 1, inner = 1 }, factors, mixture } = spec;
  const names = Object.keys(factors), nested = names.map(k => factors[k].uncertainty === "aleatory");
  const matrix = spec.correlation ?? names.map((_, i) => names.map((_, j) => Number(i === j)));
  if (matrix.length !== names.length || matrix.some((row, i) =>
    row.some((rho, j) => rho !== 0 && nested[i] !== nested[j])))
    throw new Error("Correlation requires factors in the same sampling level");
  const root = gaussianRoot(matrix);
  const transforms = names.map(k => marginal(factors[k]));
  const choose = mixture && discrete(mixture, mixture.map(m => m.weight));
  function block(index) {
    const columns = names.map((name, j) => uniforms(method, points, j, seedFor(seed, index, name, "outer")));
    const models = choose && uniforms(method, points, names.length, seedFor(seed, index, "mixture"));
    const rows = [];
    for (let point = 0; point < points; point++) {
      const model = choose?.(models[point]);
      const noise = names.map((name, j) => nested[j] && inner > 1 ?
        uniforms(method, inner, j, seedFor(seed, index, point, name, "inner")) : null);
      for (let repeat = 0; repeat < inner; repeat++) {
        const z = columns.map((column, j) => globalThis.CracktroSim.statistics.normalQuantile(
          Math.max(Number.EPSILON, noise[j]?.[repeat] ?? column[point])));
        const latent = root.sample(z);
        const seeds = Object.fromEntries(streams.map(name => [name, seedFor(seed, index, point, repeat, name)]));
        function inputs({ bump = undefined, transforms: replacements = {} }) {
          const data = bump ? bump.sample(z, latent) : latent;
          return Object.fromEntries(names.map((key, i) =>
            [key, (replacements[key] ?? transforms[i])(data[i])]));
        }
        rows.push({ point, repeat, seeds, latent, model, inputs });
      }
    }
    return rows;
  }
  return { block, pair: (x, y) => root.pair(names.indexOf(x), names.indexOf(y)) };
}
