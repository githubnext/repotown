import { bootstrapMeanCi95, sortedQuantile } from "../../public/study-metrics.js";
import { mean } from "../engine/experiment-statistics.js";

const arms = ["A", "B", "C", "D"];
export const contrasts = Object.freeze(["B-A", "C-A", "D-C", "D-B", "B-C", "D-A", "interaction"]);
const minPairedSeeds = 4;
const draws = 1000;
const byKey = (keys, value) => Object.fromEntries(keys.map(key => [key, value(key)]));
const numeric = (a, b) => a - b;

function panel(rows) {
  const cells = new Map(), digests = new Map();
  const mode = rows[0]?.mode;
  if (!["fixed", "endogenous"].includes(mode)) throw new Error("Expected nonempty fixed or endogenous panel");
  for (const { seed, model, arm, mode: rowMode, digest, values } of rows) {
    if (mode !== rowMode) throw new Error("Mixed convergence modes");
    if (seed !== (seed >>> 0) || !arms.includes(arm) || typeof model !== "string" || !model.trim() ||
        typeof digest !== "string" || !digest.trim() || !values || typeof values !== "object" || Array.isArray(values))
      throw new Error("Invalid convergence row");
    if (digests.has(seed) && digests.get(seed) !== digest) throw new Error(`Cohort digest mismatch: ${seed}`);
    digests.set(seed, digest);
    if (!cells.has(model)) cells.set(model, byKey(arms, () => new Map()));
    const column = cells.get(model)[arm];
    if (column.has(seed)) throw new Error(`Duplicate cell: ${model}/${arm}/${seed}`);
    column.set(seed, values);
  }
  const seeds = [...digests.keys()].sort(numeric);
  const models = [...cells.keys()].sort();
  for (const model of models) for (const arm of arms) for (const seed of seeds) {
    if (!cells.get(model)[arm].has(seed)) throw new Error(`Missing cell: ${model}/${arm}/${seed}`);
  }
  return { cells, models, seeds, mode };
}

// Build contrasts before averaging or resampling: one observation per matched seed.
function series(columns, seeds, metric) {
  const data = byKey(arms, arm => seeds.map(seed => {
    const value = columns[arm].get(seed)[metric];
    if (value == null) return null;
    if (!Number.isFinite(value)) throw new Error(`Invalid ${metric} observation: ${arm}/${seed}`);
    return value;
  }));
  const effects = {};
  for (const contrast of contrasts) {
    const [a, b] = contrast === "interaction" ? ["D-C", "B-A"] : contrast.split("-");
    const left = data[a], right = data[b];
    data[contrast] = left.map((x, i) => x === null || right[i] === null ? null : x - right[i]);
    effects[contrast] = { left, right };
  }
  return { data, effects };
}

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

function summarize({ data, effects }, direction, tolerance, key) {
  const levels = byKey(arms, arm => {
    const values = data[arm].filter(Number.isFinite);
    return { mean: mean(values), missing: data[arm].length - values.length,
      ci95: values.length === data[arm].length && values.length >= minPairedSeeds ?
        bootstrapMeanCi95(values, `${key}:${arm}`, draws) : null };
  });
  const ranking = [];
  if (direction !== "neutral" && arms.every(arm => !levels[arm].missing)) {
    const order = direction === "higher" ? -1 : 1;
    for (const arm of [...arms].sort((a, b) => order * (levels[a].mean - levels[b].mean))) {
      const tier = ranking.at(-1);
      if (tier && levels[tier[0]].mean === levels[arm].mean) tier.push(arm);
      else ranking.push([arm]);
    }
  }
  return { arms: levels, ranking, effects: byKey(contrasts, contrast => {
    const { left, right } = effects[contrast];
    const result = pairedDifference(left, right, tolerance, `${key}:${contrast}`);
    if (direction !== "neutral" && contrast !== "interaction" && ["increase", "decrease"].includes(result.decision)) {
      const preferLeft = (direction === "higher") === (result.decision === "increase");
      result.preferred = contrast.split("-")[preferLeft ? 0 : 1];
    }
    return result;
  }) };
}

/**
 * Compare normalized A–D panels. Exact matches and mean ranks describe only the observed seeds.
 * Relative deltas average paired differences divided by |reference|, undefined at any zero.
 * Cross-model deltas are candidate minus reference, including differences of factorial effects.
 */
export function compareConvergence(rows, metrics) {
  const { cells, models, seeds, mode } = panel(rows);
  const reversals = [];
  const results = byKey(Object.keys(metrics).sort(), metric => {
    const { tolerance, direction, approximation = false } = metrics[metric];
    if (!Number.isFinite(tolerance) || tolerance < 0 || !["higher", "lower", "neutral"].includes(direction) ||
        typeof approximation !== "boolean") throw new Error(`Invalid convergence metric: ${metric}`);
    const samples = byKey(models, model => series(cells.get(model), seeds, metric));
    // An identical effect series must not acquire a different interval just
    // because the adapter has another name.
    const key = JSON.stringify([mode, metric]);
    const byModel = byKey(models, model => summarize(samples[model], direction, tolerance, key));
    const comparisons = [];
    for (const [i, reference] of models.entries()) for (const candidate of models.slice(i + 1)) {
      const compare = name => pairedDifference(samples[candidate].data[name], samples[reference].data[name],
        tolerance, `${key}:${name}`);
      const levels = byKey(arms, compare), effects = byKey(contrasts, compare);
      const all = [...Object.values(levels), ...Object.values(effects)];
      let reversal = false, directionAgreement = true;
      for (const contrast of contrasts) {
        const baseline = byModel[reference].effects[contrast];
        const alternative = byModel[candidate].effects[contrast];
        if (baseline.decision === "inconclusive" || baseline.decision !== alternative.decision)
          directionAgreement = false;
        const from = baseline.preferred, to = alternative.preferred;
        if (from && to && from !== to) {
          reversals.push({ metric, reference, candidate, contrast, from, to });
          reversal = true;
        }
      }
      const ranking = model => byModel[model].ranking;
      const rankingAgreement = ranking(reference).length && ranking(candidate).length ?
        JSON.stringify(ranking(reference)) === JSON.stringify(ranking(candidate)) : null;
      const classification = reversal ? "policy-reversal"
        : all.some(x => !x.nPairs) ? "unsupported"
        : seeds.length < minPairedSeeds || all.some(x => x.missing) ? "inconclusive"
        : all.every(x => x.exact) ? "exact-agreement"
        : all.every(x => x.decision === "practically-equivalent") ? "practically-equivalent"
        : approximation && directionAgreement && all.some(x => ["increase", "decrease"].includes(x.decision)) ? "expected-approximation"
        : all.some(x => ["increase", "decrease"].includes(x.decision)) ? "material-divergence"
        : "inconclusive";
      comparisons.push({ reference, candidate, arms: levels, effects, rankingAgreement, classification });
    }
    return { tolerance, direction, approximation, byModel, comparisons };
  });
  return { mode, models, seeds: seeds.length, minPairedSeeds, draws, metrics: results, reversals };
}
