import { isDeepStrictEqual } from "node:util";
import { abc, historyMatch, posterior, screen } from "../../scripts/empirical/inference.mjs";
import { arms, observationProtocol, resolveTreatment } from "../engine/adoption-treatment.js";
import { group, mean, sum } from "../engine/experiment-statistics.js";
import { development as devSeeds, hazards, holdout, minutes as quotes } from "./adoption-calibration.mjs";

const simulation = devSeeds.slice(0, 2), observation = devSeeds.slice(2);
const forecast = holdout.slice(0, 2), intervention = holdout.slice(2);
const development = [..."ABCD"], staffing = [..."EFGH"];
const seeds = [...simulation, ...observation, ...forecast, ...intervention];
const byKey = (keys, read) => Object.fromEntries(keys.map(k => [k, read(k)]));
const choice = (values, weights) => ({ scope: "population", distribution: "choice", initial: values[0], values, weights });
const parameters = {
  agentHazard: choice(hazards, [2, 2, 4, 1, 1, 1, 1]),
  minutes: choice(quotes, [1, 1]),
};
const grid = parameters.agentHazard.values.flatMap((agentHazard, i) => parameters.minutes.values.map(minutes =>
  ({ agentHazard, minutes, mass: parameters.agentHazard.weights[i] })));
const total = sum(grid.map(p => p.mass));
const prior = {
  parameters, provenance: "spec/agent-adoption-mechanisms.json#/parameterLiterature",
  agentHazard: { sources: ["patchdiff-2025", "post-merge-2026"], context: "spec/empirical/adoption-defect-evidence.md",
    assumption: "Equal mass below, at and above sponsor parity. Selected failures and warnings do not identify initial faults." },
  minutes: { sources: ["delegation-2026", "review-assistance-2024", "sadowski-2018-google-code-review"],
    assumption: "Equal scenario mass. Neither feedback delay nor session time identifies active inspection or perceived cost." },
  transfer: "Context only; independent synthetic design weights, not literature effect estimates.",
};
const objectives = { arrivals: "submissions", throughput: "merges" };
const outcomes = [...Object.values(objectives), "cleanMerges", "introducedDefects", "reviewInspectionHours", "reviewWaitingHours"];
const design = {
  seed: 830000, trajectories: 12, waves: [total], replicates: simulation.length,
  cutoff: 3, tolerance: 3, particles: 128, generations: 2, budget: 4096,
  observables: byKey(Object.keys(objectives), () => ({ observation: .25, structural: 1, scale: 1 })),
};
const key = ({ agentHazard, minutes }, seed, arm) => `${agentHazard}:${minutes}:${seed}:${arm}`;

function indexGrid(rows) {
  const cells = new Map(), workloads = new Map();
  for (const { protocol, seed, arm, requested, resolved, inputs, demand, labor, verificationDemand, quality, values } of rows) {
    const { agentHazard, minutes } = resolved;
    const { verificationMinutes, ...fixed } = inputs;
    const expected = resolveTreatment({ mask: arms.indexOf(arm), testingMode: "natural", agentHazard, verificationMinutes: minutes });
    if (protocol !== observationProtocol(expected) || !seeds.includes(seed) || !parameters.agentHazard.values.includes(agentHazard) ||
        !parameters.minutes.values.includes(minutes) || !isDeepStrictEqual(resolved, expected) ||
        !isDeepStrictEqual(resolveTreatment(requested), expected) || !Array.isArray(demand) || fixed.seed !== seed ||
        verificationMinutes !== minutes || !isDeepStrictEqual(demand, fixed.demand) ||
        workloads.has(seed) && !isDeepStrictEqual(workloads.get(seed), fixed))
      throw new Error("Unmatched native adoption fit cell");
    if (!labor?.window || labor.window.partialHistory || !verificationDemand?.totals || !quality?.lineage ||
        !quality.production || outcomes.some(k => !Number.isFinite(values[k]) || values[k] < 0))
      throw new Error("Incomplete native adoption fit diagnostics");
    const id = key(resolved, seed, arm);
    if (cells.has(id)) throw new Error(`Duplicate adoption fit cell ${id}`);
    cells.set(id, values);
    workloads.set(seed, fixed);
  }
  if (cells.size !== grid.length * seeds.length * arms.length) throw new Error("Incomplete native adoption fit grid");
  return (point, seed, arm) => cells.get(key(point, seed, arm));
}

// Each town contributes one balanced PR-window statistic, not four independent arms.
function response(read, point, panel) {
  return byKey(Object.keys(objectives), k => panel.map(seed =>
    mean(development.map(arm => read(point, seed, arm)[objectives[k]]))));
}

function responseClasses(evaluate) {
  // The #546 objective compares marginal distributions, not their seed labels or covariance.
  const signature = point => JSON.stringify(Object.values(evaluate(point)).map(xs => xs.toSorted((a, b) => a - b)));
  const classes = Object.values(group(grid, signature, members => ({ members, mass: sum(members.map(p => p.mass)) })));
  return classes.map(({ members, mass }, index) => ({
    index, mass, members: members.map(({ agentHazard, minutes, mass: m }) => ({ agentHazard, minutes, conditional: m / mass })),
    aliased: Object.keys(parameters).filter(k => new Set(members.map(p => p[k])).size > 1),
  }));
}

function predictive(read, population, panel, truth, targets, paired = false) {
  return byKey(paired ? staffing : development, arm => {
    const baseline = development[staffing.indexOf(arm)];
    return byKey(outcomes, k => {
      const value = (point, seed) => read(point, seed, arm)[k] - (paired ? read(point, seed, baseline)[k] : 0);
      const samples = population.flatMap(p => panel.map(seed => ({ x: value(p, seed), weight: p.weight / panel.length })))
        .sort((a, b) => a.x - b.x);
      const predicted = sum(samples.map(s => s.x * s.weight));
      const interval = [.025, .975].map(q => samples.find(s => (q -= s.weight) <= 0).x);
      if (!truth) return { predicted, interval };
      const observed = targets.map(seed => value(truth, seed));
      const actual = mean(observed);
      return { predicted, interval, observed, actual, residual: actual - predicted,
        outside: observed.some(x => x < interval[0] || x > interval[1]) };
    });
  });
}

// Score a frozen population on the original intervention split without refitting.
export function replayStaffing(rows, population) {
  const cells = new Map(rows.map(({ resolved, seed, arm, values }) => [key(resolved, seed, arm), values]));
  if (cells.size !== rows.length || rows.length !== grid.length * holdout.length * arms.length)
    throw new Error("Incomplete staffing replay");
  return predictive((point, seed, arm) => {
    const values = cells.get(key(point, seed, arm));
    if (!values || outcomes.some(k => !Number.isFinite(values[k])))
      throw new Error("Missing staffing prediction endpoint");
    return values;
  }, population, forecast, { agentHazard: 1, minutes: 15 }, intervention, true);
}

function expand(particles, classes) {
  const weights = group(particles, p => p.point.response, ps => sum(ps.map(p => p.weight)));
  return classes.flatMap(({ index, members }) => !weights[index] ? [] :
    members.map(({ agentHazard, minutes, conditional }) => ({ agentHazard, minutes, weight: weights[index] * conditional })));
}

/** Reduce audited native observations only. No imported proxies or user-selected fit endpoints. */
export function adoptionFit(rows, options = {}) {
  const { synthetic } = options;
  if (Object.keys(options).some(k => k !== "synthetic") || synthetic !== undefined &&
      (!grid.some(p => p.agentHazard === synthetic?.agentHazard && p.minutes === synthetic.minutes) ||
      Object.keys(synthetic).length !== 2))
    throw new Error("Expected only a synthetic adoption grid point or no target");
  const read = indexGrid(rows);
  const evaluate = point => response(read, point, simulation);
  const classes = responseClasses(evaluate);
  const population = grid.map(({ agentHazard, minutes, mass }) => ({ agentHazard, minutes, weight: mass / total }));
  const report = {
    protocol: "native-adoption-fit/v1", source: synthetic ? "synthetic" : "no-compatible-observations",
    split: { simulation, observation, forecast, intervention, development, staffing },
    prior, design, objectives, priorPredictive: predictive(read, population, simulation, synthetic, observation),
    screening: screen({ ...design, parameters }, evaluate, { pairedReplicates: simulation.length }),
    identifiability: { classes, scope: "Distinct marginal responses on development seeds only; aliases retain prior odds." },
    history: null, abc: null, population: [], posterior: null, posteriorPredictive: null, holdout: null,
  };
  if (!synthetic) return structuredClone({ ...report, status: "abstain", reason: "No compatible empirical observation model." });

  const target = response(read, synthetic, observation);
  const spec = { ...design, parameters: { response: choice(classes.map(c => c.index), classes.map(c => c.mass)) } };
  // Each synchronous #546 proposal consumes one complete block in order. Proposal RNG
  // seeds are not additional towns and must not bootstrap or duplicate native observations.
  const samples = classes.map(c => evaluate(c.members[0]));
  let replicate = 0;
  const sample = ({ response }) => {
    const i = replicate++ % simulation.length;
    return byKey(Object.keys(objectives), k => [samples[response][k][i]]);
  };
  const history = historyMatch(spec, target, sample);
  const results = history.waves[0].results;
  if (new Set(results.map(r => r.point.response)).size !== classes.length)
    throw new Error("Incomplete adoption history coverage");
  const fit = { ...report, synthetic, target, history: { status: history.status, priorVolume: history.waves[0].priorVolume,
    classes: classes.map(({ index }) => {
      const { evidence, retained, reasons, distance } = results.find(r => r.point.response === index);
      return { index, evidence, retained, reasons, distance };
    }) } };
  if (history.status === "empty") return structuredClone({ ...fit, status: "empty" });
  if (classes.length === 1) return structuredClone({ ...fit, status: "unsupported", reason: "No distinguishable response." });

  const result = abc(spec, target, history, sample);
  fit.abc = { status: result.status, attempts: result.attempts, incomplete: result.incomplete,
    populations: result.populations.map(({ particles, ...stats }) => ({ ...stats, population: expand(particles, classes) })) };
  if (result.status !== "complete") return structuredClone({ ...fit, status: result.status });
  fit.population = fit.abc.populations.at(-1).population;
  const { marginals, correlations } = posterior(fit.population.map(({ weight, ...point }) => ({ point, weight })), parameters);
  fit.posterior = { marginals, correlations };
  fit.posteriorPredictive = predictive(read, fit.population, simulation, synthetic, observation);
  fit.holdout = predictive(read, fit.population, forecast, synthetic, intervention, true);
  return structuredClone({ ...fit, status: "complete" });
}
