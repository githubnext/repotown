import { index, schema } from "../../src/engine/playbooks/decision.js";
import { infer } from "../../src/engine/playbooks/inference.js";
import { components, decisions, digest } from "./data.mjs";
import { evaluate } from "./metrics.mjs";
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
  let configs = [{ ...base, epochs }];
  for (const [key, values] of Object.entries({ ...grid, hidden: design.architectures }).sort(([a], [b]) => a.localeCompare(b))) {
    if (!Array.isArray(values) || !values.length || configs.length * values.length > 10000)
      throw new Error(`Invalid or excessive grid for ${key}`);
    configs = configs.flatMap(c => values.map(x => ({ ...c, [key]: x })));
  }
  if (configs.some(c => c.epochs > epochs)) throw new Error("Epoch budget exceeded");
  if (search === "random") configs = shuffled(configs, design.seeds.search);
  return configs.slice(0, limit);
}

export function selectionScore(metrics, objective) {
  const score = objective === "mae" ? metrics.outcome?.mae == null ? null : -metrics.outcome.mae :
    objective === "ndcg" ? metrics.ranking.ndcg : metrics.alternatives.top1;
  if (!Number.isFinite(score)) throw new Error(`No validation evidence for ${objective}`);
  return score;
}

function trial(config, budget, stages, round, i, seed, training, validation, timings) {
  const epochs = Math.min(config.epochs, Math.max(1, Math.floor(budget.epochs / 2 ** (stages - round))));
  const params = configuration({ ...config, epochs }), start = timings.length;
  try {
    const checkpoint = train(training, validation, params, seed, timings);
    return { round, i, seed, params, checkpoint, steps: checkpoint.steps, epochs: checkpoint.history.length };
  } catch (error) {
    if (!(error instanceof RangeError) && !/^No (usable .* labels|features left)$/.test(error.message)) throw error;
    return { round, i, seed, params, error: error.message, nonFinite: /non-finite/i.test(error.message),
      epochs: timings.length - start, steps: sum(timings.slice(start).map(t => t.steps)) };
  } finally {
    for (const record of timings.slice(start)) Object.assign(record, { round, configuration: i });
  }
}

const stagesFor = (design, size) => design.training.search === "halving" ? Math.ceil(Math.log2(size)) : 0;

// V6 ends at the first valid fit. V7 reuses the entire prefix, including unsuccessful fits.
export function firstFit(training, validation, design, timings) {
  const pool = configurations(design), stages = stagesFor(design, pool.length), attempts = [];
  for (const [i, config] of pool.entries()) for (const seed of design.seeds.training) {
    const fit = trial(config, design.training, stages, 0, i, seed, training, validation, timings);
    if (fit.checkpoint) return { ...fit.checkpoint, i, attempts, passed: true };
    attempts.push(fit);
  }
  return { version: 1, attempts, passed: false, failures: ["No candidate could be trained"] };
}

export function search(training, validation, design, timings = [], initial = null) {
  const { training: budget, seeds } = design;
  const attempts = [], seedsPerConfig = seeds.training.length;
  let pool = configurations(design).map((config, i) => ({ config, i })), round = 0;
  let winner = null;
  const halving = budget.search === "halving";
  const stages = stagesFor(design, pool.length);
  do {
    const survivors = [];
    for (const { config, i } of pool) {
      const results = [];
      for (const seed of seeds.training) {
        const previous = round === 0 && initial?.attempts.find(a => a.i === i && a.seed === seed);
        if (previous) { attempts.push(previous); continue; }
        const fit = round === 0 && initial?.i === i && seed === initial.seed ?
          { round, i, seed, params: initial.config, checkpoint: initial, steps: initial.steps, epochs: initial.history.length } :
          trial(config, budget, stages, round, i, seed, training, validation, timings);
        const { checkpoint } = fit;
        if (!checkpoint) { attempts.push(fit); continue; }
        try {
          const metrics = evaluate(validation, checkpoint.model, design.cohort), score = selectionScore(metrics, budget.objective);
          const result = { ...fit, score, bestEpoch: checkpoint.bestEpoch, loss: checkpoint.bestLoss, metrics };
          results.push(result); attempts.push(result);
        } catch (error) {
          if (!(error instanceof RangeError) && !error.message.startsWith("No validation evidence")) throw error;
          attempts.push({ ...fit, error: error.message, nonFinite: /non-finite/i.test(error.message) });
        }
      }
      if (results.length !== seedsPerConfig) continue;
      const scores = describe(results.map(r => r.score));
      survivors.push({ i, config, score: scores.mean, sd: scores.sd, unstable: scores.sd > design.thresholds.seedSD,
        best: results.sort((a, b) => b.score - a.score || a.loss - b.loss)[0] });
    }
    survivors.sort((a, b) => Number(a.unstable) - Number(b.unstable) || b.score - a.score ||
      a.best.checkpoint.model.weights.length - b.best.checkpoint.model.weights.length || a.i - b.i);
    winner = survivors[0] ?? null;
    if (!halving || !winner || round === stages) break;
    pool = survivors.slice(0, Math.ceil(survivors.length / 2));
    round++;
  } while (pool.length);
  return { version: 1, attempts, winner, cost: { fits: attempts.length, epochs: sum(attempts.map(r => r.epochs)),
    steps: sum(attempts.map(r => r.steps)), trainingDecisions: training.length, validationDecisions: validation.length } };
}

function folds(runs, k, seed) {
  const groups = shuffled(components(runs), seed);
  if (!Number.isInteger(k) || k < 2 || k > groups.length) throw new Error("Insufficient groups for cross-validation");
  return Array.from({ length: k }, (_, i) => ({
    training: groups.filter((_, j) => j % k !== i).flat(),
    validation: groups.filter((_, j) => j % k === i).flat(),
  }));
}

// The independent test set is not an argument to any of the development routines.
export function crossValidate(runs, design, nested = false, timings = []) {
  const { training: { folds: k, objective }, seeds } = design;
  const blocks = components(runs);
  const extra = blocks.filter(b => b.some(r => r.sampling.source !== "natural" || r.sampling.weight !== 1)).flat();
  const natural = runs.filter(r => !extra.includes(r));
  if (extra.some(r => r.sampling.source === "ood")) throw new Error("OOD leakage in development folds");
  const outer = folds(natural, k, seeds.split).map(({ training, validation }, i) => {
    if (!nested) {
      const result = search(decisions([...training, ...extra]), decisions(validation), design, timings);
      return { fold: i, heldOut: validation.map(r => r.id), score: result.winner?.score ?? null, ...result };
    }
    const inner = folds(training, k, `${seeds.split}:${i}`).map(f =>
      search(decisions([...f.training, ...extra]), decisions(f.validation), design, timings));
    const scores = group(inner.flatMap(r => r.attempts.filter(a => !("error" in a))), a => a.i, a => a);
    const ranked = Object.values(scores).map(entries => {
      const last = entries.filter(e => e.round === Math.max(...entries.map(a => a.round)));
      return { entries: last, score: mean(last.map(a => a.score)) };
    }).filter(s => s.entries.length === k * seeds.training.length).sort((a, b) => b.score - a.score);
    if (!ranked.length) return { fold: i, inner, score: null, error: "No candidate completed every inner fold" };
    const choice = ranked[0].entries[0];
    // Freeze duration on the inner validation folds before the outer score is measured.
    const epochs = Math.max(1, Math.round(mean(ranked[0].entries.map(a => a.bestEpoch))));
    const refit = train(decisions([...training, ...extra]), null, { ...choice.params, epochs }, seeds.training[0], timings);
    const metrics = evaluate(decisions(validation), refit.model, design.cohort);
    return { fold: i, inner, epochs, heldOut: validation.map(r => r.id), score: selectionScore(metrics, objective), metrics };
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
