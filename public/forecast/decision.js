import { optimize } from "../optimization.js";
import { risk } from "../optimization-robust.js";
import { mean, sum } from "../engine/modules/experiment-statistics.js";
import { fields, whole } from "../engine/modules/playbooks/manifest.js";
import { forecastDesign } from "./design.js";
import { scenarios } from "./engine.js";
import { measure, observe } from "./statistics.js";
import { seedFor } from "./sampling.js";

export function proposals(result) {
  const { controls, optimization: { outcome, proposals }, outcomes } = result.identity.spec;
  const sign = outcomes[outcome].direction === "max" ? 1 : -1;
  const candidates = new Map();
  for (const { kind, x, estimate, h, to, functional, outcome: name, horizon } of result.greeks) {
    if (!controls[x] || !["delta", "contrast"].includes(kind) || name !== outcome || functional !== "mean" ||
        horizon !== result.identity.spec.horizons.at(-1)) continue;
    const { value, values, cost = 1 } = controls[x];
    for (const change of kind === "delta" ? [-h, h] : [1]) {
      const policy = { [x]: kind === "delta" ? value + change : to };
      const units = kind === "contrast" && !values ? Math.abs(to - value) : Math.abs(change);
      if (!units) continue;
      const perCost = sign * estimate * change / (cost * units);
      candidates.set(JSON.stringify(policy), { policy, perCost });
    }
  }
  return [...candidates.values()].sort((a, b) => b.perCost - a.perCost).slice(0, proposals);
}

// Freeze proposals before constructing independent optimization panels.
// Each grade is one complete randomized block, not one nested path.
export async function optimizeForecast(result, evaluate, options) {
  const { spec } = result.identity;
  fields(spec.optimization, ["outcome", "replications", "proposals", "maxTrials", "downside"], "forecast optimization");
  const { outcome, replications, maxTrials, downside, proposals: limit } = spec.optimization;
  whole(limit, 1, 64, "proposals");
  whole(replications, 2, 10000, "replications");
  whole(maxTrials, 1, 1000000, "optimization trial budget");
  if (!Object.hasOwn(spec.outcomes, outcome) || !Number.isFinite(downside) || downside < 0)
    throw new Error("Invalid forecast optimization objective");
  const candidates = proposals(result);
  if (!candidates.length) throw new Error("No local intervention proposals");
  const target = spec.outcomes[outcome], horizon = spec.horizons.at(-1);
  const policies = [{}, ...candidates.map(c => c.policy)];
  const strata = spec.mixture ?? [{ id: "default", config: {}, weight: 1 }];
  const mass = sum(strata.map(s => s.weight));
  const limits = (spec.constraints ?? []).map((rule, i) => ({ ...rule, metric: `violation${i}` }));
  const panels = Object.fromEntries(["development", "validation", "heldOut"].map(split =>
    [split, { populations: [`${split}-population`], scenarios: strata.map(m => `${split}:${m.id}`), replications }]));
  const seed = key => seedFor("forecast-optimization", spec.sampling.seed, key);
  const trials = replications * (policies.length + 4) * strata.length * (spec.sampling.points ?? 1) * (spec.sampling.inner ?? 1);
  if (trials > maxTrials) throw new Error(`Optimization requires ${trials} simulations, exceeding maxTrials`);
  const search = {
    version: 1, grader: "forecast", inputs: { spec, candidates }, panels, maxTrials,
    seeds: Object.fromEntries(["environment", "search", "population", "analysis"].map(k => [k, seed(k)])),
    parameters: { policy: { distribution: "choice", initial: {}, values: policies } }, constraints: [],
    objectives: [{ metric: "utility", direction: "max", weight: 1 },
      ...limits.map(({ metric }) => ({ metric, direction: "min", weight: 0 }))],
    draws: spec.sampling.draws ?? 500, search: { algorithm: "sensitivity", evaluations: candidates.length, restarts: 1 },
  };
  const design = forecastDesign({ ...spec, sensitivities: [], reference: undefined, mixture: undefined });
  const baselines = new Map();
  const archive = await optimize(search, async ({ policy }, cell) => {
    const idx = panels[cell.split].scenarios.indexOf(cell.scenario);
    const key = JSON.stringify([cell.split, cell.replicate, idx]);
    const rows = scenarios(design, `optimization:${cell.split}:${cell.environmentSeed}:${cell.populationSeed}`);
    const points = [];
    const violations = Object.fromEntries(limits.map(({ metric }) => [metric, 0]));
    for (const [i, row] of rows.entries()) {
      options.signal?.throwIfAborted();
      const config = { ...row.arms[0].config, ...strata[idx].config, ...policy };
      const states = await evaluate({ config, seeds: row.seeds, steps: horizon });
      if (states.length !== horizon) throw new Error("Incomplete intervention trajectory");
      const path = observe(states, spec.outcomes);
      const value = k => measure(path[k], spec.outcomes[k], horizon);
      const sign = target.direction === "max" ? 1 : -1;
      if (!Object.keys(policy).length) baselines.set(`${key}:${i}`, value(outcome));
      points.push({ stratum: idx, weight: 1, delta: sign * (value(outcome) - baselines.get(`${key}:${i}`)) });
      for (const rule of limits) {
        const o = spec.outcomes[rule.outcome];
        if (o.direction === "max" ? value(rule.outcome) < o.unacceptable : value(rule.outcome) > o.unacceptable)
          violations[rule.metric]++;
      }
    }
    for (const { metric } of limits) violations[metric] /= rows.length;
    const { expected, cvar } = risk(points, { tail: 1 - spec.risk.level, tolerance: 0 });
    return { utility: (expected + downside * Math.min(0, cvar)) * strata.length * strata[idx].weight / mass, ...violations };
  }, { ...options, feasible: (rows, cells) => panels.development.scenarios.every(id =>
    limits.every(rule => mean(rows.filter((_, i) => cells[i].scenario === id).map(r => r[rule.metric])) <= rule.maxProbability)) });
  const comparisons = Object.values(archive.proposal.comparisons);
  const safe = comparisons.every(c => c.cohorts.every(cohort => limits.every(rule =>
    cohort.metrics[rule.metric].candidate <= rule.maxProbability)));
  const survives = safe && comparisons.slice(1).every(c => c.metrics.score.ci95?.[0] > 0);
  return { ...archive, safe, survives, simulations: trials };
}
