// Offline search only. Neither the tuned policies nor the holdout results are
// applied to player towns.
import assert from "node:assert/strict";
import { random } from "../src/engine/util.js";
import { contrast, report, run, scorecard } from "./playbook-study.mjs";

const objectives = { merges: "max", escapesPer100: "min", cappedHours: "min", paid: "min" };
const policies = {};
for (const weeklyCoins of [140, 210, 280, 350]) {
  for (const reviewCoins of [1, 2, 3, 4, 5]) {
    for (const reviewPriority of [5, 8, 10, 12]) {
      policies[`${weeklyCoins}-${reviewCoins}-${reviewPriority}`] = { weeklyCoins, reviewCoins, reviewPriority };
    }
  }
}
const baseline = "140-1-5";
const workloads = {
  standard: {}, manual: { agents: false }, delayed: { delayedReviewers: true },
  slowCI: { buildMinutes: 20, flakePercent: 50, conflictPercent: 60 },
};

export function frontier(scores, directions = objectives) {
  const keys = Object.keys(directions);
  const eligible = Object.keys(scores).filter(id => keys.every(key => Number.isFinite(scores[id][key])));
  return eligible.filter(id => !eligible.some(other =>
    keys.every(key => directions[key] === "max" ? scores[other][key] >= scores[id][key] : scores[other][key] <= scores[id][key]) &&
    keys.some(key => scores[other][key] !== scores[id][key])));
}

export function tune() {
  const training = Array.from({ length: 8 }, (_, i) => `review-${i}`);
  const holdout = Array.from({ length: 8 }, (_, i) => `holdout-${i}`);
  const runs = {}, scores = {};
  const rng = random("review-search");
  const pick = ids => ids[Math.floor(rng() * ids.length)];
  const ids = Object.keys(policies);
  function evaluate(id) {
    if (!runs[id]) {
      runs[id] = training.map(seed => run(seed, policies[id]));
      scores[id] = scorecard(runs[id]);
    }
    return id;
  }
  const best = pool => frontier(Object.fromEntries(pool.map(id => [id, scores[id]])));
  // Equal evaluation budgets, including the same initial population.
  const control = [evaluate(baseline)];
  while (control.length < 10) control.push(evaluate(pick(ids.filter(id => !control.includes(id)))));
  const evolved = control.slice(0, 5);
  while (evolved.length < control.length) {
    const parents = best(evolved);
    const candidates = ids.filter(id => !evolved.includes(id) && parents.some(parent =>
      Object.keys(policies[id]).filter(key => policies[id][key] !== policies[parent][key]).length === 1));
    assert(candidates.length, "No unseen single-knob mutations");
    evolved.push(evaluate(pick(candidates)));
  }
  const finalists = [...new Set([baseline, ...frontier(scores)])];
  const validation = {};
  for (const [name, options] of Object.entries(workloads)) {
    const rows = Object.fromEntries(finalists.map(id =>
      [id, holdout.map(seed => run(seed, { ...policies[id], ...options }))]));
    const means = Object.fromEntries(finalists.map(id => [id, scorecard(rows[id])]));
    const comparisons = Object.fromEntries(finalists.slice(1).map(id => [id, contrast(rows[baseline], rows[id])]));
    validation[name] = { options, means, comparisons, runs: rows };
  }
  return { objectives, baseline, policies: Object.fromEntries(Object.keys(runs).map(id => [id, policies[id]])),
    random: { evaluated: control, frontier: best(control) }, evolutionary: { evaluated: evolved, frontier: best(evolved) },
    scores, runs, finalists, validation };
}

if (import.meta.main) report(tune());
