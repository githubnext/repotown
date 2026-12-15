import { index, QUANTUM, schema } from "../../src/engine/playbooks/decision.js";
import { infer } from "../../src/engine/playbooks/inference.js";
import { decisions, developmentFolds, digest } from "./data.mjs";
import { campaignSpace, optimize } from "./campaign.mjs";
import { attainment, byAttainment, developmentTowns, evolutionSpace, offspring } from "./evolution.mjs";
import { evaluate, inCohort, predict, utility } from "./metrics.mjs";
import { configuration, train } from "./train.mjs";
import { describe, group, mean, quantile, shuffled, sum } from "./statistics.mjs";

export function baselinePolicies(training, validation, design, production, timings = []) {
  const policies = { utility: "utility", random: "random", contextual: "contextual" };
  for (const [name, hidden] of [["linear", []], ["tiny", [4]]]) {
    const config = { ...design.training.base, hidden, epochs: design.training.epochs };
    const checkpoint = train(training, validation, config, design.seeds.training[0], timings);
    policies[name] = checkpoint.model;
  }
  if (production) policies.production = production;
  return policies;
}

export function configurations(design) {
  const { grid, base, search, configurations: limit, epochs } = design.training;
  if (search === "spsa") {
    const { fixed, parameters, start } = campaignSpace(design);
    return [{ ...fixed, ...parameters(start) }];
  }
  let configs = [{ ...base, epochs }];
  for (const [key, values] of Object.entries({ ...grid, hidden: design.architectures }).sort(([a], [b]) => a.localeCompare(b))) {
    if (!Array.isArray(values) || !values.length || configs.length * values.length > 10000)
      throw new Error(`Invalid or excessive grid for ${key}`);
    configs = configs.flatMap(c => values.map(x => ({ ...c, [key]: x })));
  }
  if (configs.some(c => c.epochs > epochs)) throw new Error("Epoch budget exceeded");
  if (search === "evolution") return evolutionSpace(configs, design);
  if (search === "random") configs = shuffled(configs, design.seeds.search);
  return configs.slice(0, limit);
}

export function observedScore(metrics, objective) {
  const score = objective === "mae" ? metrics.outcome?.mae == null ? null : -metrics.outcome.mae :
    objective === "ndcg" ? metrics.ranking.ndcg : metrics.alternatives.top1;
  return Number.isFinite(score) ? score : null;
}

export function selectionScore(metrics, objective) {
  const score = observedScore(metrics, objective);
  if (score === null) throw new Error(`No validation evidence for ${objective}`);
  return score;
}

// Follow one fixed validation decision, not a hand-picked success or a test example.
function inferencePreview(model, decision, cohort) {
  const { ranking, applied } = predict(model, decision, 1, cohort);
  const shown = ranking.slice(0, 4);
  if (!shown.includes(decision.selected)) shown.push(decision.selected);
  return { role: decision.role, total: ranking.length, offers: shown.map(index => {
    const offer = decision.offers[index];
    return { rank: ranking.indexOf(index) + 1, action: offer.action, target: offer.target, recorded: index === decision.selected,
      utility: utility(offer), adjustment: applied[index] / QUANTUM };
  }) };
}

function trial(config, design, stages, round, i, seed, training, validation, timings, progress) {
  const { training: budget, cohort } = design;
  const epochs = Math.min(config.epochs, Math.max(1, Math.floor(budget.epochs / 2 ** (stages - round))));
  const params = configuration({ ...config, epochs }), start = timings.length;
  const example = validation.find(d => d.offers.length > 1 && inCohort(d, cohort));
  try {
    const checkpoint = train(training, validation, params, seed, timings, (model, history, bestEpoch, steps) => {
      history.at(-1).inference = example ? inferencePreview(model, example, cohort) : null;
      progress?.({ type: "fit", config: params, seed, bestEpoch, steps, history });
    });
    return { round, i, seed, params, checkpoint, steps: checkpoint.steps, epochs: checkpoint.history.length };
  } catch (error) {
    if (!(error instanceof RangeError) && !/^No (usable .* labels|features left)$/.test(error.message)) throw error;
    return { round, i, seed, params, error: error.message, nonFinite: /non-finite/i.test(error.message),
      gradientExamples: sum(timings.slice(start).map(t => t.gradientExamples)),
      epochs: timings.length - start, steps: sum(timings.slice(start).map(t => t.steps)) };
  } finally {
    for (const record of timings.slice(start)) Object.assign(record, { round, configuration: i });
  }
}

const stagesFor = (design, size) => design.training.search === "halving" ? Math.ceil(Math.log2(size)) : 0;

// V6 ends at the first valid fit. V7 reuses the entire prefix, including unsuccessful fits.
export function firstFit(training, validation, design, timings, progress = null) {
  const space = configurations(design), stages = stagesFor(design, space.length), attempts = [];
  const pool = space.slice(0, design.training.evolution?.population ?? space.length);
  for (const [i, config] of pool.entries()) for (const seed of design.seeds.training) {
    const fit = trial(config, design, stages, 0, i, seed, training, validation, timings, progress);
    if (fit.checkpoint) return { ...fit.checkpoint, i, attempts, passed: true };
    attempts.push(fit);
  }
  return { version: 1, attempts, passed: false, failures: ["No candidate could be trained"] };
}

export function poolFits(design, reference, { i, config, parent, mutation }, results) {
  const scores = describe(results.map(r => r.score));
  const fitness = reference && attainment(design, results.flatMap(() => reference), results.flatMap(r => r.runs));
  return { i, config, score: scores.mean, sd: scores.sd, unstable: scores.sd > design.thresholds.seedSD,
    ...(reference && { fitness, parent, mutation }),
    best: results.sort((a, b) => (reference && byAttainment(a.fitness, b.fitness)) || b.score - a.score || a.loss - b.loss)[0] };
}

export function search(training, validation, design, timings = [], initial = null, progress = null) {
  const { training: budget, seeds } = design;
  const attempts = [], seedsPerConfig = seeds.training.length;
  const space = configurations(design), size = budget.evolution?.population ?? space.length;
  let pool = space.slice(0, size).map((config, i) => ({ config, i, parent: null, mutation: null })), round = 0;
  const visited = new Set(pool.map(p => p.i)), elite = [], generations = [];
  const campaign = budget.search === "spsa";
  const reference = campaign || budget.evolution ? developmentTowns(design) : null;
  let towns = reference?.length ?? 0;
  let winner = null;
  const halving = budget.search === "halving";
  const stages = stagesFor(design, pool.length);
  function assess(pool, round) {
    const survivors = [];
    for (const { config, i, parent, mutation } of pool) {
      const results = [];
      for (const seed of seeds.training) {
        const previous = round === 0 && initial?.attempts.find(a => a.i === i && a.seed === seed);
        if (previous) { attempts.push(previous); continue; }
        const fit = round === 0 && initial?.i === i && seed === initial.seed ?
          { round, i, seed, params: initial.config, checkpoint: initial, steps: initial.steps, epochs: initial.history.length } :
          trial(config, design, stages, round, i, seed, training, validation, timings, progress);
        const { checkpoint } = fit;
        if (!checkpoint) { attempts.push(fit); continue; }
        try {
          const metrics = evaluate(validation, checkpoint.model, design.cohort), score = selectionScore(metrics, budget.objective);
          const runs = reference && developmentTowns(design, checkpoint.model);
          const fitness = runs && attainment(design, reference, runs);
          const result = { ...fit, score, bestEpoch: checkpoint.bestEpoch, loss: checkpoint.bestLoss, metrics,
            ...(reference && { parent, mutation, runs, fitness }) };
          towns += runs?.length ?? 0;
          if (reference && (!fitness || checkpoint.alerts.includes("divergence"))) {
            attempts.push({ ...result, error: fitness ? "Divergent optimization" : "Incomplete or invalid development towns" });
            continue;
          }
          results.push(result); attempts.push(result);
        } catch (error) {
          if (!(error instanceof RangeError) && !error.message.startsWith("No validation evidence")) throw error;
          attempts.push({ ...fit, error: error.message, nonFinite: /non-finite/i.test(error.message) });
        }
      }
      if (results.length !== seedsPerConfig) continue;
      survivors.push(poolFits(design, reference, { i, config, parent, mutation }, results));
    }
    return survivors;
  }
  function report(selection) {
    return { version: 1, attempts, ...selection,
      cost: { fits: attempts.length, epochs: sum(attempts.map(r => r.epochs)), towns,
        gradientExamples: sum(attempts.map(r => r.checkpoint?.gradientExamples ?? r.gradientExamples)),
        steps: sum(attempts.map(r => r.steps)), trainingDecisions: training.length, validationDecisions: validation.length } };
  }
  if (campaign) {
    const result = optimize(design, (config, i, step, history) => {
      progress?.({ type: "campaign", history, towns, current: { i, step } });
      return assess([{ config, i, parent: null, mutation: null }], step)[0];
    }, history => progress?.({ type: "campaign", history, towns, current: null }));
    return report({ winner: result.winner, campaign: { reference, history: result.history } });
  }
  do {
    const survivors = assess(pool, round);
    const ranked = reference ? elite : survivors;
    if (reference) elite.push(...survivors);
    ranked.sort((a, b) => Number(a.unstable) - Number(b.unstable) || (reference && byAttainment(a.fitness, b.fitness)) || b.score - a.score ||
      a.best.checkpoint.model.weights.length - b.best.checkpoint.model.weights.length || a.i - b.i);
    winner = ranked[0] ?? null;
    if (reference) {
      const generation = { round, candidates: pool.map(p => p.i), leader: winner?.i ?? null, fitness: winner?.fitness ?? null,
        preferences: winner?.config.preferences ?? null };
      generations.push(generation);
      progress?.({ type: "generation", generations, towns });
      if (!winner || visited.size >= budget.configurations) break;
      pool = offspring(space, elite, visited, Math.min(size, budget.configurations - visited.size));
      round++;
      continue;
    }
    if (!halving || !winner || round === stages) break;
    pool = survivors.slice(0, Math.ceil(survivors.length / 2));
    round++;
  } while (pool.length);
  return report({ winner, ...(reference && { evolution: { reference, generations } }) });
}

// The independent test set is not an argument to any of the development routines.
export function crossValidate(runs, design, nested = false, timings = []) {
  // Fold diagnostics compare the underlying neural grid, never reuse goal-selection towns.
  if (design.training.evolution || design.training.search === "spsa")
    design = { ...design, training: { ...design.training, search: "grid", evolution: null } };
  const { training: { folds: k, objective }, seeds } = design;
  const folds = developmentFolds(runs, design, seeds.split, nested);
  if (!folds.length) throw new Error("Insufficient groups for cross-validation");
  const finalRound = stagesFor(design, configurations(design).length);
  const membership = f => ({ training: f.training.map(r => r.id), heldOut: f.validation.map(r => r.id), excluded: f.excluded.map(r => r.id) });
  const fit = f => search(decisions(f.training), decisions(f.validation), design, timings);
  const outer = folds.map((f, i) => {
    const info = { fold: i, ...membership(f) };
    if (!nested) {
      const result = fit(f);
      return { ...info, score: result.winner?.score ?? null, ...result };
    }
    const inner = developmentFolds(f.training, design, `${seeds.split}:${i}`).map(g => ({ ...membership(g), ...fit(g) }));
    const inconclusive = error => ({ ...info, inner, score: null, error });
    if (!inner.length) return inconclusive("Insufficient groups for inner validation");
    // Early eliminations can have a full set of first-round scores, but are not finalists.
    const scores = group(inner.flatMap(r => r.attempts.filter(a => a.round === finalRound && Number.isFinite(a.score))), a => a.i, a => a);
    const ranked = Object.values(scores).filter(entries => entries.length === k * seeds.training.length)
      .map(entries => ({ entries, score: mean(entries.map(a => a.score)) })).sort((a, b) => b.score - a.score);
    if (!ranked.length) return inconclusive("No candidate completed every inner fold at the final budget");
    const validation = decisions(f.validation);
    if (!validation.length) return inconclusive("No decisions for outer validation");
    const choice = ranked[0].entries[0];
    // Freeze duration on the inner validation folds before the outer score is measured.
    const epochs = Math.max(1, Math.round(mean(ranked[0].entries.map(a => a.bestEpoch))));
    const refit = train(decisions(f.training), null, { ...choice.params, epochs }, seeds.training[0], timings);
    const metrics = evaluate(validation, refit.model, design.cohort), score = observedScore(metrics, objective);
    if (score === null) return inconclusive(`No validation evidence for ${objective}`);
    return { ...info, inner, epochs, configuration: choice.i, score, metrics };
  });
  return { version: 1, nested, outer, scores: describe(outer.map(f => f.score)) };
}

export function learningCurve(training, validation, design, config, timings = []) {
  const curves = [], valid = decisions(validation), objective = design.training.objective;
  const capacities = [...new Map([[], [4], ...design.architectures].map(h => [String(h), h])).values()];
  for (const seed of design.seeds.training) {
    const ordered = shuffled(training, `curve:${seed}`);
    for (const hidden of capacities) {
      let previous;
      for (const fraction of design.training.fractions) {
        const subset = ordered.slice(0, Math.max(1, Math.ceil(fraction * ordered.length))), rows = decisions(subset);
        const point = { seed, hidden, fraction, runs: subset.length, samples: rows.length };
        const start = timings.length;
        try {
          const fit = train(rows, valid, { ...config, hidden }, seed, timings);
          const score = selectionScore(evaluate(valid, fit.model, design.cohort), objective), history = fit.history[fit.bestEpoch - 1];
          const improvement = previous ? score - previous.score : null;
          const row = { ...point, score, trainingScore: selectionScore(evaluate(rows, fit.model, design.cohort), objective),
            trainingLoss: history.trainingLoss, validationLoss: history.validationLoss, gap: history.gap, steps: fit.steps,
            alerts: fit.alerts, perSample: previous && rows.length !== previous.samples ? improvement / (rows.length - previous.samples) : null,
            perRun: previous && subset.length !== previous.runs ? improvement / (subset.length - previous.runs) : null };
          curves.push(row);
          timings.push({ ...point, curveMs: sum(timings.slice(start).map(t => t.durationMs)) });
          previous = row;
        } catch (error) {
          curves.push({ ...point, error: error.message });
        }
      }
    }
  }
  const successful = curves.filter(c => !c.error), full = successful.filter(c => c.fraction === 1);
  const capacity = group(full, c => JSON.stringify(c.hidden), a => describe(a.map(c => c.score)));
  const signals = [];
  if (full.some(c => c.perSample > 0 && c.gap > 0)) signals.push("collect-more-independent-runs");
  if (full.some(c => c.alerts.some(a => ["divergence", "vanishing-gradients", "underfitting"].includes(a)))) signals.push("inspect-optimization");
  if (capacity["[]"] && Object.values(capacity).some(v => v.mean > capacity["[]"].mean + .01)) signals.push("capacity-sensitive");
  const labels = group(training.flatMap(r => r.decisions), d => digest(d.offers.map(o => o.features)), a => new Set(a.map(d => d.selected)).size);
  if (Object.values(labels).some(n => n > 1)) signals.push("inspect-label-noise-or-omitted-features");
  if (full.some(c => c.trainingScore < design.thresholds.validationScore && !c.alerts.length)) signals.push("inspect-features-and-objective");
  return { version: 1, curves, capacity, diagnosticHypotheses: signals };
}

export function ablate(training, validation, design, winner, timings = []) {
  const { model, seed, config } = winner;
  const score = (rows, policy) => selectionScore(evaluate(rows, policy, design.cohort), design.training.objective);
  const base = score(validation, model), offers = validation.flatMap(d => d.offers);
  const groups = [...new Set(schema.features.map(f => f.group))];
  const ablation = groups.map(name => {
    const fit = train(training, validation, { ...config, omit: [...config.omit, name] }, seed, timings);
    const value = score(validation, fit.model);
    return { name, score: value, improvement: base - value, parameters: fit.model.weights.length };
  });
  const importance = schema.features.map(({ name, group, min, max }, i) => {
    const xs = offers.map(o => o.features[i]), permuted = shuffled(xs, `${seed}:${name}`);
    let n = 0;
    const changed = validation.map(d => ({ ...d, offers: d.offers.map(o => {
      const features = [...o.features];
      features[i] = permuted[n++];
      return { ...o, features };
    }) }));
    const values = [...new Set([.1, .5, .9].map(p => quantile(xs, p)))].filter(Number.isFinite);
    const dependence = group === "action" ? [] : values.map(value => ({ value,
      adjustment: mean(offers.map(o => infer(model, o.features.with(index[name], value)))) }));
    const local = offers.flatMap(o => {
      if (o.features[i] === null) return [];
      const x = o.features[i], next = Math.max(min, Math.min(max, x + (x === max ? -1 : 1) * .01 * Math.max(1, Math.abs(x))));
      return [Math.abs(infer(model, o.features.with(i, next)) - infer(model, o.features))];
    });
    return { name, group, permutationLoss: base - score(changed, model), dependence, local: describe(local) };
  });
  return { version: 1, base, ablation, importance, interpretation: "Predictive only. Correlated inputs and off-manifold perturbations are not causal interventions." };
}
