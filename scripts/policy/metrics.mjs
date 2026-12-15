import { draw } from "../../src/engine/playbooks/manifest.js";
import { index, QUANTUM, rank } from "../../src/engine/playbooks/decision.js";
import { bound, forward, infer, quantize, transform } from "../../src/engine/playbooks/inference.js";
import { describe, group, mean, quantile, ratio, spearman, sum } from "./statistics.mjs";

export const utility = o => o.numerator / o.expectedMinutes100;
export const scores = (offers, applied) => offers.map((o, i) => utility(o) + applied[i] / QUANTUM);
const contextual = (o, f = o.features) => Math.min(3, f[index.ageHours] / 24) + f[index.is_review] * 2 +
  f[index.is_repair] + (f[index.forecast] > 60 ? 1 : 0) - Number(f[index.available] < 10 && f[index.pay] > 0);

function allowed(o, d, cohort) {
  return !cohort.repositories || cohort.repositories.includes(o.repository) ||
    cohort.repositories.includes(o.repository === d.town ? "home" : `neighbor${o.repository.slice(d.town.length)}`);
}

export function inCohort(d, cohort) {
  return (!cohort.roles || cohort.roles.includes(d.role)) && (!cohort.personalities || cohort.personalities.includes(d.personality)) &&
    (!cohort.owners || cohort.owners.includes(d.owner) || cohort.owners.includes(`slot-${d.slot}`)) &&
    (!cohort.towns || cohort.towns.includes(d.town) || cohort.towns.includes(d.family)) && d.offers.some(o => allowed(o, d, cohort));
}

export function cohortExposure(rows, cohort) {
  const exposed = rows.filter(d => inCohort(d, cohort));
  const summarize = ds => ({ decisions: ds.length, alternatives: ds.filter(d => d.offers.length > 1).length,
    unchosen: sum(ds.map(d => d.offers.length - 1)), unresolved: ds.filter(d => !d.outcome).length,
    completed: ds.filter(d => d.outcome?.status === "completed").length, cancelled: ds.filter(d => d.outcome?.status === "cancelled").length });
  const by = (key, levels) => Object.fromEntries((levels ?? [...new Set(rows.map(d => d[key]))])
    .map(value => [value, summarize(exposed.filter(d => d[key] === value))]));
  return { total: rows.length, ...summarize(exposed), byRole: by("role", cohort.roles), byPersonality: by("personality", cohort.personalities) };
}

export function predict(policy, d, authority = 1, cohort = {}) {
  const { offers } = d, eligible = inCohort(d, cohort);
  const limit = typeof policy === "string" ? 8 : bound(policy);
  if (typeof policy === "string" && !["random", "utility", "contextual"].includes(policy)) throw new TypeError("Unknown policy");
  if (!Number.isFinite(authority) || authority < 0 || authority > 1) throw new RangeError("Invalid residual authority");
  const applied = offers.map(o => {
    if (!eligible || !allowed(o, d, cohort)) return 0;
    const value = typeof policy === "string" ? policy === "contextual" ? contextual(o) : 0 : infer(policy, o.features);
    return quantize(value * authority, limit * authority);
  });
  let ranking = rank(offers, applied);
  let probabilities;
  if (policy === "random" && eligible) {
    // Fisher-Yates on a separate event-keyed stream, not a sequential draw from the town.
    const positions = ranking.filter(i => allowed(offers[i], d, cohort));
    probabilities = offers.map(o => allowed(o, d, cohort) ? 1 / positions.length : 0);
    for (let i = positions.length - 1; i > 0; i--) {
      const j = draw(i + 1, "explore", d.id, i);
      [positions[i], positions[j]] = [positions[j], positions[i]];
    }
    ranking = positions.concat(ranking.filter(i => !probabilities[i]));
  }
  return { applied, ranking, selected: ranking[0], eligible, ...(probabilities && { probabilities }) };
}

export function classification(rows) {
  const labels = [...new Set(rows.flatMap(r => [r.actual, r.predicted]))].sort();
  const confusion = group(rows, r => r.actual, actual => group(actual, r => r.predicted, a => a.length));
  const perAction = Object.fromEntries(labels.map(action => {
    const tp = confusion[action]?.[action] ?? 0, support = rows.filter(r => r.actual === action).length;
    return [action, { support, precision: ratio(tp, rows.filter(r => r.predicted === action).length), recall: ratio(tp, support) }];
  }));
  const micro = mean(rows.map(r => Number(r.actual === r.predicted)));
  const macro = key => mean(Object.values(perAction).map(a => a[key] ?? 0));
  return { confusion, perAction, micro: { precision: micro, recall: micro }, macro: { precision: macro("precision"), recall: macro("recall") } };
}

export function rankingMetrics(reference, predicted, order) {
  if (reference.length < 2) return null;
  let concordant = 0, discordant = 0, xTies = 0, yTies = 0;
  for (let i = 0; i < reference.length; i++) for (let j = 0; j < i; j++) {
    const a = Math.sign(reference[i] - reference[j]), b = Math.sign(predicted[i] - predicted[j]);
    if (!a && !b) continue;
    if (!a) xTies++;
    else if (!b) yTies++;
    else if (a === b) concordant++;
    else discordant++;
  }
  const ideal = reference.toSorted((a, b) => b - a), low = ideal.at(-1);
  const dcg = xs => sum(xs.map((v, i) => (v - low) / Math.log2(i + 2)));
  const pairs = concordant + discordant, position = order.findIndex(i => reference[i] === ideal[0]);
  return { pairwise: ratio(concordant + .5 * yTies, pairs + yTies),
    kendall: ratio(concordant - discordant, Math.sqrt((pairs + xTies) * (pairs + yTies))),
    spearman: spearman(reference, predicted), mrr: 1 / (position + 1), ndcg: ratio(dcg(order.map(i => reference[i])), dcg(ideal)),
    regret: ideal[0] - reference[order[0]], top: Number(position === 0) };
}

export function outcomeMetrics(rows) {
  const errors = rows.map(({ actual, predicted }) => predicted - actual), abs = errors.map(Math.abs);
  const mae = group => mean(group.map(r => Math.abs(r.actual - r.predicted)));
  return { mae: mean(abs), rmse: rows.length ? Math.sqrt(mean(errors.map(v => v * v))) : null, medianAbsolute: quantile(abs, .5),
    p90Absolute: quantile(abs, .9), p99Absolute: quantile(abs, .99), residuals: describe(errors),
    byAction: group(rows, r => r.action, mae), byScenario: group(rows, r => r.family, mae), byHorizon: group(rows, r => r.horizon, mae) };
}

export function calibration(rows, bins = 10) {
  if (!Number.isInteger(bins) || bins < 1 || rows.some(r => ![0, 1].includes(r.actual) ||
      !Number.isFinite(r.probability) || r.probability < 0 || r.probability > 1)) throw new Error("Expected explicit binary probabilities and labels");
  const reliability = group(rows, r => Math.min(bins - 1, Math.floor(r.probability * bins)), items => ({
    n: items.length, probability: mean(items.map(r => r.probability)), observed: mean(items.map(r => r.actual)),
  }));
  return { bins, reliability, brier: mean(rows.map(r => (r.actual - r.probability) ** 2)),
    logLoss: mean(rows.map(r => -Math.log(Math.max(1e-15, r.actual ? r.probability : 1 - r.probability)))),
    ece: ratio(sum(Object.values(reliability).map(b => b.n * Math.abs(b.probability - b.observed))), rows.length) };
}

export function loggedValue(rows, policy, reward) {
  const estimates = [];
  let supported = false;
  for (const d of rows) {
    const i = predict(policy, d).selected, p = d.probabilities[i];
    if (d.probabilities.length !== d.offers.length || d.probabilities.some(x => !(x > 0 && x <= 1)) ||
        Math.abs(sum(d.probabilities) - 1) > 1e-8) throw new Error("Insufficient logged exploration support");
    if (d.offers.length > 1) supported = true;
    if (!d.outcome) throw new Error("Censored outcome in logged evaluation");
    estimates.push(d.selected === i ? reward(d.outcome) / p : 0);
  }
  if (!supported) throw new Error("Insufficient logged exploration support");
  return { n: rows.length, inversePropensity: mean(estimates) };
}

export function evaluate(rows, policy, cohort = {}, k = 3) {
  if (!rows.length) throw new Error("No decisions for evaluation");
  const observations = [], ranking = [], outcomes = [];
  let adjustments = 0, saturated = 0;
  for (const d of rows) {
    const { selected, ranking: order, applied, eligible } = predict(policy, d, 1, cohort), top = d.selected;
    if (!eligible) continue;
    const o = d.offers[selected];
    const ambiguous = d.offers.length > 1 && Math.abs(utility(d.offers[0]) - utility(d.offers[1])) <= .5;
    observations.push({ id: d.id, actual: d.action, predicted: o.action, role: d.role, personality: d.personality,
      correct: Number(selected === top), topK: Number(order.slice(0, k).includes(top)), ambiguous, contention: d.occupied > 0,
      choice: d.offers.length > 1, run: d.run });
    if (d.reference && d.offers.length > 1) {
      const values = policy === "random" ? order.map((_, i) => -order.indexOf(i)) : scores(d.offers, applied);
      ranking.push(rankingMetrics(d.reference, values, order));
    }
    if (policy.loss === "outcome" && d.outcome?.status === "completed") {
      const { raw } = forward(policy, transform(policy.transform, d.offers[top].features), d.offers[top].features);
      const actual = (d.outcome.time - d.time) / 3600;
      outcomes.push({ actual, predicted: Math.max(0, Math.expm1(-raw)), action: d.action, family: d.family, horizon: d.horizon });
    }
    if (typeof policy !== "string") {
      adjustments += applied.length;
      saturated += applied.filter(x => Math.abs(x / QUANTUM) >= .99 * bound(policy)).length;
    }
  }
  const agreement = xs => ({ n: xs.length, top1: mean(xs.map(r => r.correct)) });
  return { version: 1, total: rows.length, ...agreement(observations), k, topK: mean(observations.map(r => r.topK)),
    alternatives: agreement(observations.filter(r => r.choice)), byRole: group(observations, r => r.role, agreement),
    byPersonality: group(observations, r => r.personality, agreement), byRun: group(observations, r => r.run, agreement),
    ambiguous: agreement(observations.filter(r => r.ambiguous)), contention: agreement(observations.filter(r => r.contention)),
    classification: classification(observations), saturation: ratio(saturated, adjustments),
    ranking: Object.fromEntries(Object.keys(ranking[0] ?? {}).map(key =>
      [key, mean(ranking.map(r => r[key]).filter(Number.isFinite))])),
    outcome: outcomes.length ? outcomeMetrics(outcomes) : null };
}
