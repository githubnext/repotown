import { readFileSync } from "node:fs";
import "../../public/cracktro/sim.js";
import { mean, percentile, sum } from "../../src/engine/experiment-statistics.js";
import { benchmark, partition, simulate } from "./benchmark.mjs";
import { forecast } from "../../public/forecast/engine.js";
import { seedFor } from "../../public/forecast/sampling.js";

// Exact empirical CRPS, with the pairwise absolute distance computed by rank.
export function scores(sample, actual, threshold, level = .9) {
  if (!sample.length || !sample.every(Number.isFinite) || !Number.isFinite(actual) ||
      !Number.isFinite(threshold) || !(level > 0 && level < 1)) throw new Error("Invalid predictive sample");
  const xs = sample.toSorted((x, y) => x - y), n = xs.length;
  const q = (1 - level) / 2;
  const probability = mean(xs.map(x => Number(x >= threshold)));
  return { error: mean(xs) - actual, coverage: Number(percentile(xs, q) <= actual && actual <= percentile(xs, 1 - q)),
    crps: mean(xs.map(x => Math.abs(x - actual))) - sum(xs.map((x, i) => (2 * i - n + 1) * x)) / n ** 2,
    brier: (probability - Number(actual >= threshold)) ** 2 };
}

// Calibrate once before the first origin. Only completed days from this
// repository are available to the expanding-window bootstrap.
export async function backtest(cohort, trials = 16) {
  const { training, validation } = partition(cohort);
  const { recipe, results } = benchmark(cohort, trials);
  const calibrated = results.design.testSeeds.map(seed => simulate(seed, recipe.policy).daily);
  const rows = [];
  for (const { repo, start, daily } of validation) {
    for (let day = 1; day < daily.length; day++) {
      const origin = `${repo}:${start}+${day}`;
      const history = daily.slice(0, day).map(d => d.merges);
      const spec = {
        version: 1, study: "empirical-weekdays", arm: "bootstrap", origin, kind: "projection", controls: {},
        horizons: [1], factors: { merges: { kind: "empirical", uncertainty: "aleatory", values: history } },
        sampling: { blocks: 64, seed: seedFor("rolling", origin), method: "mc", maxTrials: 64 },
        outcomes: { merges: { op: "terminal", metric: "merges", direction: "max" } },
        risk: { level: .9, quantiles: [.05, .95] },
      };
      const result = await forecast(spec, ({ config }) => [config], { source: "weekday-bootstrap-v1" });
      const samples = { projection: result.blocks.map(b => b.rows[0].arms[0].path.merges[0]),
        persistence: [history.at(-1)], seasonal: training.map(w => w.daily[day].merges),
        calibrated: calibrated.map(days => days[day].merges) };
      const actual = daily[day].merges;
      const measures = Object.fromEntries(Object.entries(samples).map(([k, xs]) => [k, scores(xs, actual, 1)]));
      for (const m of Object.values(measures)) m.pairedAbsoluteError = Math.abs(m.error) - Math.abs(measures.persistence.error);
      rows.push({ origin, actual, measures });
    }
  }
  const summary = Object.fromEntries(Object.keys(rows[0].measures).map(k => [k,
    Object.fromEntries(Object.keys(rows[0].measures[k]).map(m => [m, mean(rows.map(r => r.measures[k][m]))]))]));
  return { recipe, design: results.design, rows, summary };
}

if (import.meta.main) {
  const cohort = JSON.parse(readFileSync(process.argv[2] ?? new URL("../../spec/empirical/cohort.json", import.meta.url), "utf8"));
  console.log(JSON.stringify(await backtest(cohort, Number(process.argv[3] ?? 16))));
}
