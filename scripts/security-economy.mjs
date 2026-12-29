import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import recipe from "../public/cracktro/studies/security-economy.json" with { type: "json" };
import { studyValue } from "../public/studies.js";
import { securityEconomy } from "../src/engine/ecosystem/security-economy.js";
import { binaryDesign, bootstrap, frontier, mean, percentile } from "../src/engine/experiment-statistics.js";
import { scores } from "./empirical/forecast.mjs";

const { arms, seeds, experiment: design, steps } = recipe;
const names = Object.keys(arms);
const map = (keys, fn) => Object.fromEntries(keys.map(k => [k, fn(k)]));
const interval = xs => ({ mean: mean(xs), ci: bootstrap(xs, design.bootstrap, design.draws) });
const difference = (xs, ys, key) => interval(xs.map((x, i) => x[key] - ys[i][key]));
const main = ["loss", "welfare", "profit", "riskProfit", "delivered", "investment", "shortfall", "exhausted"];
const tape = new Map();

function simulate(seed, config) {
  const run = securityEconomy(seed, config);
  for (let i = 0; i < steps; i++) run.advance();
  const state = run.measures();
  assert.ok(Object.values(state).every(Number.isFinite));
  const key = [seed, config.scale ?? 1, config.growth ?? 0].join(":");
  if (tape.has(key)) assert.equal(state.offered, tape.get(key));
  tape.set(key, state.offered);
  assert.equal(state.loss, state.retained + state.transferred);
  assert.equal(state.loss, state.externality + state.residual + state.recovery);
  assert.equal(state.welfare, 2 * state.delivered - state.investment - state.development - state.loss);
  return state;
}

function summarize(rows, keys = main) {
  return map(keys, k => mean(rows.map(r => studyValue({ id: "security-economy" }, r[k], k)).filter(x => x != null)));
}

function observations(path) {
  const records = new Map();
  if (path) {
    for (const line of readFileSync(path, "utf8").trim().split("\n")) {
      const { arm, seed, config, position, state } = JSON.parse(line);
      const key = `${arm}:${seed}`;
      assert.ok(names.includes(arm) && seeds.includes(seed) && !records.has(key), key);
      assert.deepEqual(config, arms[arm]);
      assert.equal(position.step, steps);
      records.set(key, state);
    }
  }
  return map(names, arm => seeds.map(seed => {
    const state = simulate(seed, arms[arm]);
    if (path) assert.deepEqual(records.get(`${arm}:${seed}`), state);
    return state;
  }));
}

function contrast(rows, reference) {
  const result = map(main, k => difference(rows, reference, k));
  return { ...result, avoidedPerAddedCredit: result.investment.mean > 0 ?
    -result.loss.mean / result.investment.mean : null };
}

function experiment() {
  const cells = binaryDesign(Object.keys(design.factors), design.factors);
  const factorial = cells.map(cell => ({ ...cell, outcomes: map(design.cross, arm =>
    summarize(seeds.slice(0, 4).map(seed => simulate(seed, { ...arms[arm], ...cell })))) }));
  const scenarios = map(Object.keys(design.scenarios), k => summarize(
    seeds.map(seed => simulate(seed, design.scenarios[k])),
    [...main, "transferred", "pending", "selection", "gap", "supplierHHI", "tailDependence"]));
  const sensitivity = map(Object.keys(design.sensitivity), key => {
    const [low, high] = design.sensitivity[key].map(v =>
      seeds.map(seed => simulate(seed, { ...arms.Combined, [key]: v })));
    return map(["loss", "welfare", "prevention", "transferred", "insured"], k => difference(high, low, k));
  });
  return { factorial, scenarios, sensitivity };
}

// Follow-up diagnostics, not inputs to the policy search or the forecast.
function signaling() {
  return [20, 90].map(quality => {
    const history = map(["none", "certificate", "independent"], assurance =>
      seeds.map(seed => simulate(seed, { assurance, quality, transparent: 0 })));
    const flat = seeds.map(seed => simulate(seed, { quality, transparent: 0, insurance: "flat" }));
    return { quality, flatSelection: interval(flat.map(r => r.selection)),
      certificateMinusNone: contrast(history.certificate, history.none),
      assurance: map(Object.keys(history), key => summarize(history[key],
        ["selection", "certified", "falseAssurance", "compliance", "profit", "loss", "welfare", "delivered"])) };
  });
}

// Integer frequency weights define the predictive mixture, not independent
// observations. Keep a single welfare difference per seed for inference.
function population(arm, panel, stress = {}) {
  return panel.map(seed => design.populations.map(({ weight, ...stratum }) =>
    ({ weight, ...simulate(seed, { ...stratum, ...arms[arm], ...stress }) })));
}
const mixture = rows => rows.flatMap(r => Array(r.weight).fill(r));
const annual = rows => rows.map(r => r.annualLoss);
function trainForecast() {
  const train = map(names, arm => population(arm, design.training).flat());
  const policy = names.map(arm => Object.assign({ arm }, summarize(mixture(train[arm]))));
  const efficient = frontier(policy, x => [-x.riskProfit, -x.delivered, x.investment, x.shortfall]).map(x => x.arm);
  const chosen = policy.toSorted((a, b) => b.welfare - a.welfare)[0].arm;
  const baseline = annual(mixture(train[chosen])).sort((a, b) => a - b);
  const frozen = design.populations.map((_, i) =>
    annual(train[chosen].filter((_, index) => index % design.populations.length === i)).sort((a, b) => a - b));
  return { policy, efficient, chosen, frozen, baseline };
}

function forecast({ policy, efficient, chosen, frozen, baseline }) {
  function evaluate(panel, stress = {}) {
    const trials = population(chosen, panel, stress), reference = population("Self", panel, stress);
    const gain = interval(trials.map((rows, i) => mean(mixture(rows).map(x => x.welfare)) -
      mean(mixture(reference[i]).map(x => x.welfare))));
    const predictions = mixture(trials.flatMap(rows => rows.map((r, i) => ({
      weight: r.weight, ...scores(frozen[i], r.annualLoss, 500),
      baseline: scores(baseline, r.annualLoss, 500).crps }))));
    const diagnostics = summarize(predictions, ["crps", "baseline", "error", "coverage", "brier"]);
    return { ...diagnostics, gain, observed: mean(annual(mixture(trials.flat()))),
      pass: diagnostics.coverage >= .85 && diagnostics.crps < diagnostics.baseline && gain.ci[0] > 0 };
  }
  const validation = evaluate(design.validation), structural = evaluate(design.stress, design.structural);
  return { policy, efficient, chosen, frozen, expected: mean(baseline), range: [.05, .95].map(q => percentile(baseline, q)),
    validation, structural, decision: validation.pass && structural.pass ? "within-model candidate" : "abstain" };
}

const partitions = [seeds, design.training, design.validation, design.stress].flat();
assert.equal(new Set(partitions).size, partitions.length);
if (process.argv[2] === "--freeze") {
  console.log(JSON.stringify(trainForecast()));
  process.exitCode = 0;
} else {
  const trained = trainForecast();
  if (process.argv[3]) assert.deepEqual(JSON.parse(readFileSync(process.argv[3], "utf8")), trained, "Changed forecast");
  console.log(JSON.stringify(report(trained), (_, value) => typeof value === "number" ? Number(value.toFixed(4)) : value));
}

function report(trained) {
  const runs = observations(process.argv[2]);
  return {
    seeds, steps, fields: main,
    observations: map(names, arm => runs[arm].map(r => main.map(k => r[k]))),
    means: map(names, arm => summarize(runs[arm], Object.keys(runs.Self[0]))),
    versusSelf: map(names.slice(1), arm => contrast(runs[arm], runs.Self)),
    ...experiment(), forecast: forecast(trained), exploratory: signaling(),
  };
}
