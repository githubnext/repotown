import { mean, percentile, sum } from "../engine/modules/experiment-statistics.js";
import { random } from "../engine/modules/util.js";
import { seedFor } from "./sampling.js";

const sorted = xs => xs.slice().sort((a, b) => a - b);
const variance = xs => {
  const m = mean(xs);
  return xs.length < 2 ? null : sum(xs.map(x => (x - m) ** 2)) / (xs.length - 1);
};

export function measure(path, outcome, horizon) {
  const { op, threshold } = outcome;
  if (op === "terminal") return path[horizon - 1];
  const values = path.slice(0, horizon);
  if (op === "sum") return sum(values);
  if (op === "min") return Math.min(...values);
  if (op === "max") return Math.max(...values);
  const first = values.findIndex(v => v >= threshold);
  if (op === "crossing") return Number(first !== -1);
  if (op === "duration") return values.filter(v => v >= threshold).length;
  if (op === "time") return first < 0 ? horizon : first + 1;
  if (first < 0) return 0;
  const recovery = values.findIndex((v, i) => i > first && v < threshold);
  return (recovery < 0 ? horizon - 1 : recovery) - first;
}

export function observe(states, outcomes) {
  return Object.fromEntries(Object.entries(outcomes).map(([name, o]) => {
    const terms = Object.entries(o.weights ?? { [o.metric]: 1 });
    return [name, states.map(state => {
      const value = sum(terms.map(([k, w]) => {
        if (!Number.isFinite(state[k])) throw new Error(`Missing numeric observation: ${k}`);
        return w * state[k];
      }));
      if (!Number.isFinite(value)) throw new Error(`Nonfinite derived outcome: ${name}`);
      return value;
    })];
  }));
}

// Empirical VaR and ES in outcome units. Include just enough of the
// boundary atom to integrate precisely the requested probability mass.
export function tail(values, level, direction) {
  const ordered = direction === "max" ? values : values.toReversed();
  const mass = (1 - level) * ordered.length;
  const n = Math.floor(mass), index = Math.ceil(level * ordered.length) - 1;
  return { var: ordered[ordered.length - 1 - index],
    shortfall: (sum(ordered.slice(0, n)) + (mass - n) * (ordered[n] ?? 0)) / mass };
}

export function inference(blocks) {
  const estimate = mean(blocks), n = blocks.length;
  const se = n > 1 ? Math.sqrt(variance(blocks) / n) : null;
  return { estimate, n, se, ci95: se === null ? null : [estimate - 1.96 * se, estimate + 1.96 * se] };
}

function pairedBootstrap(blocks, statistic, sampling) {
  const n = blocks.length, estimate = statistic(blocks);
  const rng = random(seedFor(sampling.seed, "analysis"));
  const replicates = Array.from({ length: sampling.draws ?? 500 }, () =>
    statistic(Array.from(blocks, () => blocks[Math.floor(rng() * n)])));
  if (estimate === null || !replicates.every(Number.isFinite)) return { estimate, n, se: null, ci95: null };
  replicates.sort((a, b) => a - b);
  return { estimate, n, se: Math.sqrt(variance(replicates)),
    ci95: [percentile(replicates, .025), percentile(replicates, .975)] };
}

export function sensitivity(design, blocks) {
  const { spec, stencils } = design;
  const estimates = stencils.map(stencil => {
    const { outcome, functional, terms, kind, center, horizon, threshold, p, x, h } = stencil;
    const target = spec.outcomes[outcome];
    const scale = values => {
      if (functional === "quantile") return percentile(sorted(values), p);
      if (functional === "shortfall") return tail(sorted(values), p, target.direction).shortfall;
      return mean(values);
    };
    const samples = blocks.map(block => block.rows.map(({ arms }) => {
      const read = (id, at) => {
        const value = measure(arms[id].path[outcome], target, at);
        return functional === "probability" ? Number(value >= threshold) : value;
      };
      return [read(0, horizon), ...terms.map(({ id, at }) => read(id, at))];
    }));
    const difference = row => sum(terms.map(({ weight }, j) => weight * (row[j + 1] - row[0])));
    const linear = kind !== "elasticity" && (functional === "mean" || functional === "probability");
    const result = linear ? inference(samples.map(rows => mean(rows.map(difference)))) :
      pairedBootstrap(samples, selected => {
        const rows = selected.flat();
        const aggregates = rows[0].map((_, j) => scale(rows.map(r => r[j])));
        const d = difference(aggregates);
        return kind === "elasticity" ? aggregates[0] ? d * center / aggregates[0] : null : d;
      }, spec.sampling);
    const flags = [...stencil.flags];
    const { estimate, ci95 } = result;
    if (!ci95 || ci95[0] <= 0 && ci95[1] >= 0) flags.push("unresolved");
    if (estimate === null) flags.push("zero denominator");
    const moved = samples.flat().filter(row => row.slice(1).some(v => v !== row[0])).length;
    if (moved && moved < samples.length * samples[0].length * .1) flags.push("sparse jumps");
    if (kind === "gamma" && (target.direction === "max" ? estimate < 0 : estimate > 0)) flags.push("diminishing returns");
    const cost = spec.controls[x]?.cost;
    const units = kind === "contrast" && !spec.controls[x].values ? Math.abs(stencil.to - center) : 1;
    const perCost = cost && units && ["delta", "contrast"].includes(kind) ?
      (target.direction === "max" ? 1 : -1) * estimate / (cost * units) : null;
    return { ...stencil, ...result, h, flags, perCost, intervalMethod: linear ? "block-normal" : "block-bootstrap" };
  });
  for (const r of estimates) {
    const others = estimates.filter(t => r.index === t.index && t !== r);
    if (others.some(t => t.ci95 && r.ci95 && (t.ci95[1] < r.ci95[0] || t.ci95[0] > r.ci95[1])))
      r.flags.push("step unstable");
    if (others.some(t => t.h > r.h && Math.abs(r.estimate) > 1.5 * Math.abs(t.estimate) &&
        r.flags.includes("step unstable"))) r.flags.push("possible discontinuity");
  }
  return estimates.sort((a, b) => Math.abs(b.estimate) - Math.abs(a.estimate));
}

function correlation(xs, ys) {
  if (![xs, ys].every(values => values.every(v => Number.isFinite(v) || typeof v === "boolean"))) return null;
  const mx = mean(xs), my = mean(ys);
  const denom = Math.sqrt(variance(xs) * variance(ys)) * (xs.length - 1);
  return denom ? sum(xs.map((x, i) => (x - mx) * (ys[i] - my))) / denom : null;
}

// Rank associations on the original input scale, not derivatives with
// incompatible units. Correlated inputs can share the same signal.
function associations(keys, rows, outcomes, deltas) {
  return keys.map(key => {
    const xs = rows.map(r => r.arms[0].config[key]);
    return { key, outcome: correlation(xs, outcomes), ...(deltas && { benefit: correlation(xs, deltas) }) };
  }).sort((a, b) => Math.abs(b.outcome) - Math.abs(a.outcome));
}

export function distribution(design, blocks) {
  const { spec, reference } = design, { level, quantiles } = spec.risk;
  const rows = blocks.flatMap(b => b.rows);
  const keys = Object.keys(spec.factors);
  const dependence = keys.flatMap((x, i) => keys.slice(i + 1).map((y, j) => ({
    x, y, latent: spec.correlation?.[i][i + j + 1] ?? 0,
    realized: correlation(rows.map(r => r.arms[0].config[x]), rows.map(r => r.arms[0].config[y])),
  })));
  const forecasts = Object.fromEntries(Object.entries(spec.outcomes).map(([key, o]) => {
    const sign = o.direction === "max" ? 1 : -1;
    const values = spec.horizons.map(horizon => {
      const value = (r, id) => measure(r.arms[id].path[key], o, horizon);
      const xs = rows.map(r => value(r, 0)), ordered = sorted(xs);
      const stats = inference(blocks.map(b => mean(b.rows.map(r => value(r, 0)))));
      const comparison = reference && rows.map((r, i) => sign * (xs[i] - value(r, reference)));
      const paired = reference && inference(blocks.map(b => mean(b.rows.map(r =>
        sign * (value(r, 0) - value(r, reference))))));
      const median = percentile(ordered, .5);
      const sampled = (q) => xs.indexOf(ordered[Math.round(q * (ordered.length - 1))]);
      const probability = o.unacceptable === undefined ? null : mean(xs.map(x => Number(sign * (x - o.unacceptable) < 0)));
      // Correct the empirical second central moment for the variance of the
      // estimated mean. Repeating an outer draw must not dilute this correction.
      const pathVariance = mean(xs.map(x => (x - stats.estimate) ** 2)) + stats.se ** 2;
      return { horizon, ...stats, mean: stats.estimate, variance: pathVariance, median,
        quantiles: Object.fromEntries(quantiles.map(q => [q, percentile(ordered, q)])),
        band: [percentile(ordered, (1 - level) / 2), percentile(ordered, (1 + level) / 2)],
        ...tail(ordered, level, o.direction), probability,
        associations: associations(keys, rows, xs, comparison),
        ...(o.op === "time" && { byDeadline: mean(rows.map(r =>
          Number(r.arms[0].path[key].slice(0, horizon).some(v => v >= o.threshold)))) }),
        ...(comparison && { improvement: mean(comparison.map(x => Number(x > 0))),
          downside: mean(comparison.map(x => Math.max(0, -x))), delta: paired.estimate, paired }),
        examples: { minimum: sampled(0), median: sampled(.5), maximum: sampled(1) } };
    });
    return [key, values];
  }));
  const constraints = (spec.constraints ?? []).map(rule => {
    const probability = forecasts[rule.outcome].at(-1).probability;
    return { ...rule, probability, satisfied: probability <= rule.maxProbability };
  });
  return { forecasts, dependence, constraints };
}
