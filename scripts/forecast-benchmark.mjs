import CracktroSim from "../public/cracktro/sim.js";
import { gaussianRoot } from "../public/forecast/correlation.js";
import { inference } from "../public/forecast/statistics.js";
import { random } from "../src/engine/util.js";
import { mean } from "../src/engine/experiment-statistics.js";

// Independent two-day queue oracle: uniform arrivals in {0,1,2,3}.
export function queue(capacity, arrivals) {
  return arrivals.reduce((n, batch) => Math.max(0, n + batch - capacity), 0);
}

export function benchmark(dimension = 16, count = 8192) {
  const rho = .4, h = .01;
  const matrix = Array.from({ length: dimension }, (_, i) =>
    Array.from({ length: dimension }, (_, j) => i === j ? 1 : rho));
  const root = gaussianRoot(matrix);
  const rng = random("correlation benchmark v1");
  const normal = () => CracktroSim.statistics.normalQuantile(rng() || Number.EPSILON);
  const paths = Array.from({ length: count }, () => {
    const z = Array.from({ length: dimension }, normal);
    return { z, base: root.sample(z) };
  });
  const value = xs => xs[0] * xs[1] + 3 * xs[1] + xs.at(-1);
  function run(method) {
    const started = performance.now();
    const updates = [];
    for (let i = 0; i < dimension; i++) for (let j = i + 1; j < dimension; j++) {
      const pair = root.pair(i, j);
      updates.push(pair.bump(h, method), pair.bump(-h, method));
    }
    const setupMs = performance.now() - started;
    const [plus, minus] = updates;
    const sample = ({ z, base }) => (value(plus.sample(z, base)) - value(minus.sample(z, base))) / (2 * h);
    paths.slice(0, 256).forEach(sample);
    const start = performance.now();
    const estimates = paths.map(sample);
    const evaluationMs = performance.now() - start;
    const stats = inference(estimates);
    return { ...stats, bias: stats.estimate - 1, variance: stats.se ** 2 * count,
      bumpBytes: updates.reduce((s, u) => s + u.bytes, 0), setupMs, evaluationMs };
  }
  const row = run("row"), full = run("full");
  const coverage = [];
  for (const size of [32, 128, 512]) {
    const trials = [];
    for (let i = 0; i < 256; i++) {
      const estimates = Array.from({ length: size }, () => {
        const z = normal();
        return ((1 + h + z) ** 2 - (1 - h + z) ** 2) / (2 * h);
      });
      trials.push(inference(estimates));
    }
    coverage.push({ size, bias: mean(trials.map(t => t.estimate - 2)), se: mean(trials.map(t => t.se)),
      coverage: mean(trials.map(t => Number(t.ci95[0] <= 2 && t.ci95[1] >= 2))) });
  }
  const exactQueue = [1, 2, 3].map(c => mean(Array.from({ length: 16 }, (_, i) => queue(c, [i % 4, i >> 2]))));
  return { node: process.version, dimension, count, rho, h, row, full, varianceRatio: full.variance / row.variance,
    coverage, exactQueue };
}

if (import.meta.main) console.log(JSON.stringify(benchmark(), null, 2));
