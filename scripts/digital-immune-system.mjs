import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import "../public/cracktro/sim.js";
import recipe from "../public/cracktro/studies/digital-immune-system.json" with { type: "json" };
import { scenarioGenerator } from "../public/forecast/sampling.js";
import { digitalImmuneSystem, immuneConfig } from "../src/engine/ecosystem/digital-immune-system.js";
import { securityGovernor } from "../src/engine/ecosystem/security-governor.js";
import { bootstrap, mean, percentile } from "../src/engine/experiment-statistics.js";
import { isMain } from "../src/is-main.mjs";
import { abc, historyMatch, posterior } from "./empirical/inference.mjs";
import { fingerprint, observe } from "./empirical/telemetry.mjs";

const { seeds, arms, experiment: design, calibration: spec, steps } = recipe;
const project = (keys, get) => Object.fromEntries(keys.map(k => [k, get(k)]));
const coverage = ["repeat-report", "lesson-adoption", "case-closure", "lesson-receipt", "departure", "control-upkeep"];

// The fit sees case receipts and board activity only. Do not join on evaluator labels.
export function calibrationWindow(model, seed, days) {
  const events = [];
  function add(type, row, data = {}) {
    const id = `${type}:${row.issue ?? row.repo}:${row.id ?? row.day}`;
    events.push({ id, type, at: (row.day - 1) * 24, repo: row.repo, actor: row.owner ?? row.actor,
      objects: [{ kind: row.issue ? "issue" : "actor", id: row.issue ?? row.owner }], ...data });
  }
  for (const r of model.receipts()) {
    if (r.closed) add("case-closure", r, { duration: r.latency });
    else if (r.previous) add("repeat-report", r);
  }
  for (const e of model.timeline()) {
    if (e.type === "adopted" && e.scope !== "individual") add("lesson-adoption", e);
    if (e.type === "received") add("lesson-receipt", e, { latency: e.latency });
    if (e.type === "departed") add("departure", e);
    if (["upgraded", "retired", "migrated"].includes(e.type)) add("control-upkeep", e);
  }
  return fingerprint(observe({ version: 1, source: recipe.id, start: 0, end: days * 24, coverage, events },
    spec.lens, seed), Object.keys(spec.observables));
}

function fit() {
  function evaluate(point, seed) {
    const model = digitalImmuneSystem(seed, { ...arms.Shared, ...point });
    for (let i = 0; i < spec.days; i++) model.advance();
    return calibrationWindow(model, seed, spec.days);
  }
  const windows = spec.windows.map(seed => evaluate({}, seed));
  const observed = project(Object.keys(spec.observables), k => windows.flatMap(w => w[k]));
  const history = historyMatch(spec, observed, evaluate);
  const result = abc(spec, observed, history, evaluate);
  if (result.status !== "complete") throw new Error(`No complete population: ${result.status}, ${result.attempts} proposals`);
  return { windows, retained: history.nroy.length, attempts: result.attempts,
    generations: result.populations.map(({ particles: _particles, ...summary }) => summary),
    ...posterior(result.particles, spec.parameters) };
}

const metrics = ["day", "delivered", "offered", "humanOffers", "value", "automated", "rejected", "deferred", "developmentQueue",
  "queue", "learningQueue", "debt", "stock", "violations", "excess", "firstBreach", "lateGrowth", "productive",
  "bounded", "introduced", "eliminated", "novel", "related", "exact", "crossRepo", "regression", "relevant", "hazard",
  "firstExposure", "repeatExposure", "discovered", "discoveries", "falsePositive", "repeatReports", "successfulReviews",
  "candidates", "prevented", "harmful", "applied", "incorrect", "departed", "observed", "lessons", "documented", "validated",
  "received", "understood", "adopted", "lost", "retained", "acquisition", "diffusion", "adoption", "retention",
  "transfers", "transferred", "transferEffect", "teamCandidates", "teamEffect", "fresh", "freshEffect", "olderLessons",
  "olderEffect", "conflicts", "fatigued", "rediscovered", "disputed", "revisions",
  "activeControls", "controlRuns", "controlSpend", "falseAlarms", "investigations", "maintenance", "migrations",
  "duplicated", "retired", "drift", "blind", "learningWork", "investment", "maintenanceCost", "learningCost", "spent"];
const missing = new Set(["firstBreach", "hazard", "acquisition", "diffusion", "adoption", "retention",
  "transferEffect", "teamEffect", "freshEffect", "olderEffect"]);
const average = (rows, keys = metrics) => project(keys, k =>
  mean(rows.map(r => r[k]).filter(x => !missing.has(k) || x !== -1)));
const cache = new Map();
function trial(seed, input) {
  const config = immuneConfig(input), key = JSON.stringify([seed, config]);
  if (cache.has(key)) return cache.get(key);
  const model = digitalImmuneSystem(seed, config);
  const reference = config.policy === "none" && config.controller === "fixed" && config.quota === 1 &&
    !config.heldOut && seeds.includes(seed) ? securityGovernor(seed, { controller: "fixed", quota: 1, recovery: 239 }) : null;
  const curve = [];
  let prior = model.measures(), r;
  for (let day = 1; day <= steps; day++) {
    r = model.advance();
    if (reference && day <= 365) {
      const original = reference.advance();
      for (const k of Object.keys(original)) assert.deepEqual(r[k], original[k], `Governor drift: ${seed}/${day}/${k}`);
    }
    if (![182, 365, 547, 730].includes(day)) continue;
    const delta = k => r[k] - prior[k];
    const delivered = delta("delivered"), relevant = delta("relevant");
    curve.push({ day, delivered, debt: r.debt, relevant, introduced: delta("introduced"), reports: delta("discoveries"),
      hazard: relevant ? 100 * delta("repeats") / relevant : -1, retained: r.retained, lost: delta("lost"),
      prevented: delta("prevented"), harmful: delta("harmful"), cost: delta("learningCost") });
    prior = r;
  }
  assert.equal(r.day, steps);
  assert.equal(r.introduced, r.candidates - r.prevented + r.harmful);
  assert.equal(r.introduced, r.novel + r.exact + r.related + r.crossRepo + r.regression);
  assert.equal(r.stock, r.introduced - r.eliminated);
  assert.equal(r.offered, r.automated + r.rejected + r.deferred);
  assert.ok(Math.abs(r.firstExposure + r.repeatExposure - r.exposure) < 1e-6);
  assert.ok(r.repeats <= r.relevant && r.relevant <= r.delivered);
  assert.ok(metrics.every(k => Number.isFinite(r[k])));
  const row = { seed, ...project(metrics, k => r[k]), curve };
  cache.set(key, row);
  return row;
}

function estimate(values) {
  return { n: values.length, mean: mean(values), ci95: bootstrap(values, design.bootstrap, design.draws) };
}

export function paired(rows, base, expected) {
  assert.equal(new Set(expected).size, expected.length);
  for (const sample of [rows, base]) assert.deepEqual(sample.map(r => r.seed), expected);
  const difference = (k, sign = 1) => {
    const values = rows.flatMap((r, i) => {
      const b = base[i];
      assert.equal(r.offered, b.offered);
      assert.equal(r.humanOffers, b.humanOffers);
      if (missing.has(k) && (r[k] === -1 || b[k] === -1)) return [];
      return [sign * (r[k] - b[k])];
    });
    return estimate(values);
  };
  const avoided = difference("introduced", -1), cost = difference("learningCost");
  return { ...project(["delivered", "hazard", "debt", "violations", "discoveries", "spent"], k => difference(k)),
    avoided, cost, avoidedPer100: cost.mean > 0 ? 100 * avoided.mean / cost.mean : null };
}

function panel() {
  const rows = project(Object.keys(arms), name => seeds.map(seed => trial(seed, arms[name])));
  assert.ok(rows.None.every(r => r.firstBreach > 182 && r.firstBreach <= 365));
  const summary = project(Object.keys(arms), name => {
    const sample = rows[name], reference = name === "Adaptive" ? "Governed" : "None";
    const curve = sample[0].curve.map((r, i) => {
      const differences = sample.flatMap((s, j) => {
        const a = s.curve[i], b = rows[reference][j].curve[i];
        return a.relevant && b.relevant ? [a.hazard - b.hazard] : [];
      });
      return { ...average(sample.map(s => s.curve[i]), Object.keys(r)), hazardChange: estimate(differences) };
    });
    return { means: average(sample), curve, reference, contrast: paired(sample, rows[reference], seeds) };
  });
  return { rows, summary };
}

function population(mixture, seed, heldOut) {
  const factor = values => ({ kind: "empirical", values, uncertainty: "aleatory" });
  const generator = scenarioGenerator({ mixture, sampling: { seed, method: "monteCarlo", points: design.points },
    factors: { growth: factor([0, 30, 60]),
    novelty: factor([10, 40, 65]), dependencies: factor([20, 90]), adoption: factor([0, 50, 100]), restructure: factor([0, 1]) } });
  const rows = generator.block(0).map(({ model, inputs, seeds }) => ({ seed: seeds.exogenous, particle: model.id,
    config: { ...model.config, ...inputs({}), heldOut: Number(heldOut) } }));
  assert.equal(new Set(rows.map(r => r.seed)).size, design.points);
  return rows;
}

function forecast(mixture) {
  const training = population(mixture, design.train, false);
  const scores = design.candidates.flatMap(arm => [1, 2].map(quota => {
    const sample = training.map(({ seed, config }) => trial(seed, { ...config, ...arms[arm], quota }));
    return { arm, quota, score: mean(sample.map(r => r.value - r.spent / 20 - r.excess / 5 - 250 * (1 - r.productive))),
      ...average(sample, ["delivered", "debt", "bounded"]) };
  }));
  const selected = scores.reduce((a, b) => a.score >= b.score ? a : b);
  const test = population(mixture, design.test, true), ids = test.map(r => r.seed);
  assert.ok(!training.some(r => ids.includes(r.seed)));
  const evaluate = (arm, quota) => test.map(({ seed, config }) => trial(seed, { ...config, ...arms[arm], quota }));
  const low = evaluate("None", 1), matched = evaluate("None", selected.quota);
  const finalist = evaluate(selected.arm, selected.quota);
  function compare(sample, reference) {
    const rows = sample.map((r, i) => ({ seed: r.seed, delivered: r.delivered, introduced: r.introduced,
      debt: r.debt, bounded: r.bounded, firstBreach: r.firstBreach, cost: r.learningCost,
      offset: Number(r.delivered > low[i].delivered && r.introduced <= low[i].introduced) }));
    const interval = k => [.05, .5, .95].map(q => percentile(rows.map(r => r[k]).sort((a, b) => a - b), q));
    return { rows, predictions: project(["delivered", "introduced", "debt"], interval),
      offsets: rows.filter(r => r.offset).length, bounded: rows.filter(r => r.bounded).length,
      vsLow: paired(sample, low, ids), vsMatched: paired(sample, reference, ids) };
  }
  const high = evaluate("None", 2);
  return { training, scores, selected, test, low: compare(low, low), matched: compare(matched, matched),
    finalist: compare(finalist, matched), expanded: compare(evaluate("Validated", 2), high) };
}

// Supplemental, after the audit rerun. Freeze both policy and quota; never refit or reselect here.
function confirmation(mixture, prediction) {
  assert.equal(prediction.selected.arm, "Adaptive");
  assert.equal(prediction.selected.quota, 1);
  const sample = population(mixture, 7104, true);
  const ids = sample.map(r => r.seed);
  assert.ok(![...prediction.training, ...prediction.test].some(r => ids.includes(r.seed)));
  const evaluate = arm => sample.map(({ seed, config }) => trial(seed, { ...config, ...arms[arm], quota: 1 }));
  const low = evaluate("None"), governed = evaluate("Governed"), adaptive = evaluate("Adaptive");
  return { sample, vsFixed: paired(adaptive, low, ids), vsGoverned: paired(adaptive, governed, ids),
    offsets: adaptive.filter((r, i) => r.delivered > low[i].delivered && r.introduced <= low[i].introduced).length,
    bounded: adaptive.filter(r => r.bounded).length,
    means: average(adaptive, ["delivered", "introduced", "debt", "prevented", "harmful", "productive"]) };
}

async function run() {
  const { rows, summary } = panel();
  console.table(Object.entries(summary).map(([arm, { means: r }]) => ({ arm, delivered: r.delivered,
    introduced: r.introduced, prevented: r.prevented, debt: r.debt, hazard: r.hazard })));
  const scenarios = project(Object.keys(design.scenarios), name => {
    const play = arm => design.crossSeeds.map(seed => trial(seed, { ...arms[arm], ...design.scenarios[name] }));
    const ref = play("None");
    return project(design.crossArms, arm => {
      const sample = play(arm);
      return { means: average(sample, ["delivered", "introduced", "debt", "hazard", "prevented", "learningCost",
        "discoveries", "bounded", "departed", "lost", "retained"]), paired: paired(sample, ref, design.crossSeeds) };
    });
  });
  const frontier = project(design.frontierArms, arm => design.quotas.map(quota => {
    const sample = seeds.map(seed => trial(seed, { ...arms[arm], quota }));
    return { quota, ...average(sample, ["delivered", "productive", "bounded", "lateGrowth", "debt"]),
      within: mean(sample.map(r => Number(!r.violations))) };
  }));
  const calibration = fit(), prediction = forecast(calibration.mixture);
  const report = { id: recipe.id, steps, rows, summary, scenarios, frontier, calibration, prediction,
    confirmation: confirmation(calibration.mixture, prediction) };
  const json = JSON.stringify(report, (_, value) => {
    if (typeof value !== "number") return value;
    assert.ok(Number.isFinite(value));
    return Number(value.toFixed(6));
  }, 2);
  await writeFile(new URL("../spec/empirical/digital-immune-system-results.json", import.meta.url), json + "\n");
  console.log("Frozen transfer", prediction.selected, prediction.finalist.offsets, prediction.finalist.bounded);
}

if (isMain(import.meta.url)) await run();
