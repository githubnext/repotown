import { bootstrap, mean } from "./experiment-statistics.js";
import { fail } from "./util.js";

// Payback *against keeping Local* is different from the within-arm
// break-even against manual duties. A zero pre-migration gap is not payback.
export function dividend(path, local) {
  if (!path.length || path.length !== local.length) fail("Unmatched ownership paths");
  let first = null, sustained = null;
  const differences = path.map((row, i) => {
    if (row.month !== i + 1 || row.month !== local[i].month) fail("Unmatched ownership horizons");
    const delta = row.benefit - local[i].benefit;
    if (!Number.isFinite(delta)) fail("Nonfinite ownership dividend");
    if (delta > 0) {
      first ??= row.month;
      sustained ??= row.month;
    } else sustained = null;
    return delta;
  });
  return { first, sustained, differences };
}

export function matchedEstimate(values) {
  return { mean: mean(values), ci95: bootstrap(values, 921) };
}

export function summarizeOwnership(runs) {
  const keys = ["cost", "benefit", "useful", "maintenance", "clean", "repoHours", "backlog"];
  const result = {};
  for (const [arm, rows] of Object.entries(runs)) {
    if (rows.length !== runs.Local.length || rows.some((r, i) => r.seed !== runs.Local[i].seed))
      fail("Unmatched ownership seeds");
    result[arm] = Object.fromEntries(keys.map(key => [key, matchedEstimate(rows.map(({ metrics }, i) => {
      const base = runs.Local[i].metrics[key];
      if (!Number.isFinite(metrics[key]) || !Number.isFinite(base)) fail(`Missing ownership metric: ${key}`);
      return metrics[key] - base;
    }))]));
  }
  return result;
}

export function crossings(points) {
  const transitions = [];
  for (const [i, point] of points.entries()) {
    if (i && (point.mean > 0) !== (points[i - 1].mean > 0))
      transitions.push({ from: points[i - 1].x, to: point.x, enters: point.mean > 0 });
  }
  return { minimumObserved: points.find(p => p.mean > 0)?.x ?? null, transitions };
}
