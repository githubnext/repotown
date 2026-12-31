import { bootstrapMeanCi95, sortedQuantile } from "../../public/study-metrics.js";
import { mean } from "./experiment-statistics.js";

export const minPairedSeeds = 4;
export const draws = 1000;
const numeric = (a, b) => a - b;

export function pairedDifference(left, right, tolerance, key) {
  if (left.length !== right.length) throw new Error("Unmatched series");
  const x = [], y = [], diffs = [], relative = [];
  for (let i = 0; i < left.length; i++) {
    if (left[i] == null || right[i] == null) continue;
    if (!Number.isFinite(left[i]) || !Number.isFinite(right[i])) throw new Error("Invalid paired observation");
    x.push(left[i]);
    y.push(right[i]);
    const delta = left[i] - right[i];
    diffs.push(delta);
    if (right[i] !== 0) relative.push(delta / Math.abs(right[i]));
  }
  const nPairs = diffs.length;
  const missing = left.length - nPairs;
  const sufficient = !missing && nPairs >= minPairedSeeds;
  const ci95 = sufficient ? bootstrapMeanCi95(diffs, key, draws) : null;
  const absolute = diffs.map(Math.abs);
  const absoluteCi95 = sufficient ? bootstrapMeanCi95(absolute, key, draws) : null;
  let decision = "inconclusive";
  if (ci95 && absoluteCi95) {
    if (ci95[0] >= -tolerance && ci95[1] <= tolerance && absoluteCi95[1] <= tolerance)
      decision = "practically-equivalent";
    else if (ci95[0] > tolerance) decision = "increase";
    else if (ci95[1] < -tolerance) decision = "decrease";
  }
  x.sort(numeric);
  y.sort(numeric);
  const shift = p => nPairs ? sortedQuantile(x, p) - sortedQuantile(y, p) : null;
  return {
    nPairs, missing, delta: mean(diffs), ci95, meanAbsolute: mean(absolute), absoluteCi95,
    relativeDelta: relative.length === nPairs ? mean(relative) : null, undefinedAtZero: nPairs - relative.length,
    medianShift: shift(0.5), p95Shift: shift(0.95),
    wasserstein1: mean(x.map((v, i) => Math.abs(v - y[i]))),
    exact: nPairs > 0 && !missing && diffs.every(d => d === 0), decision,
  };
}
