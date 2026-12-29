import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import recipe from "../public/cracktro/studies/monoculture.json" with { type: "json" };
import baseline from "../spec/experiments/2026-12-29-centralization-dividend.json" with { type: "json" };
import { tail } from "../public/forecast/statistics.js";
import { dependence } from "../src/engine/dependence.js";
import { binaryContrast, binaryDesign, bootstrap, frontier, mean, sum } from "../src/engine/experiment-statistics.js";
import { monoculture } from "../src/engine/monoculture.js";
import { dimensions } from "../src/engine/technology.js";
import { matchedEstimate } from "../src/engine/ownership-analysis.js";
import { posterior } from "./empirical/inference.mjs";
import { pearson } from "./policy/statistics.mjs";

const { arms, seeds, steps } = recipe;
const map = (keys, f) => Object.fromEntries(keys.map(k => [k, f(k)]));
const indexes = n => Array.from({ length: n }, (_, i) => i);
const shortfall = values => tail(values.toSorted((a, b) => a - b), .95, "min").shortfall;
const shockJoint = (p, share) => 2 * p - 1 + (1 - p) ** (2 - share);

export function validateDependence(model, n = 100000) {
  const p = model === "gaussian" ? .5 : .25, ids = [0, 1, 2];
  const votes = ids.map(() => []);
  const sample = dependence(1249, model);
  for (let i = 0; i < n; i++) for (const j of ids) {
    const factors = { [`root:${i}`]: .2, [`branch:${j < 2 ? 0 : 1}:${i}`]: .4 };
    votes[j].push(Number(sample(`${i}:${j}`, factors) < p));
  }
  const marginal = votes.map(mean);
  const pairs = ids.map(i => ids.map(j => {
    const share = model === "independent" ? 0 : i + j === 1 ? .6 : .2;
    const target = i === j ? p : model === "gaussian" ?
      .25 + Math.asin(share) / (2 * Math.PI) : shockJoint(p, share);
    const joint = mean(votes[i].map((x, k) => x * votes[j][k]));
    const correlation = pearson(votes[i], votes[j]), rho = (target - p ** 2) / (p * (1 - p));
    assert(Math.abs(target - joint) < .01 && Math.abs(rho - correlation) < .03, `${model} ${i},${j}`);
    return { target, joint, rho, correlation };
  }));
  return { model, n, p, marginal, pairs };
}

// One or both votes survive redaction. Under a matched marginal the
// one-vote likelihood is constant in the shared hazard fraction.
function recovery() {
  const values = [20, 40, 60, 80], p = .25;
  return values.map(strength => {
    const sample = dependence(521 + strength, "shock");
    const counts = [0, 0, 0];
    for (const i of indexes(500)) {
      const factors = { [`case:${i}`]: strength / 100 };
      counts[Number(sample(`a:${i}`, factors) < p) + Number(sample(`b:${i}`, factors) < p)]++;
    }
    const logL = values.map(s => {
      const joint = shockJoint(p, s / 100);
      return sum([1 - 2 * p + joint, 2 * (p - joint), joint].map((q, i) => counts[i] * Math.log(q)));
    });
    const weights = logL.map(x => Math.exp(x - Math.max(...logL)));
    const fit = w => posterior(values.map((v, i) => ({ point: { strength: v }, weight: w[i] / sum(w) })),
      { strength: { values } });
    return { strength, counts, redacted: fit(values.map(() => 1)).marginals.strength,
      paired: fit(weights).marginals.strength, mixture: fit(weights).mixture };
  });
}

function run(seed, config, months = steps) {
  const sim = monoculture(seed, config);
  for (let i = 0; i < months; i++) sim.step();
  const row = sim.read();
  assert.equal(row.delivered + row.escaped + row.displaced, months * (config.repositories ?? 12));
  assert.equal(row.escaped, row.recovered + row.pending);
  return { ...row, profile: sim.profile(), marginal: sim.marginal() };
}

const stats = ["effective", "miss", "pair", "conditional", "triple", "joint", "agreement", "actualMiss",
  "lastBenefit", "implementationDiversity", "informationDiversity", "loss", "escaped", "delivered", "cost",
  "maintenance", "integration", "validation", "retention", "migration", "switches", "reservedUsed", "peak",
  "largest", "saturation", "pending", "displaced"];
const means = rows => map(stats, k => mean(rows.map(r => r[k]).filter(x => x !== -1)));
const paired = (a, b, k) => matchedEstimate(a.map((r, i) => r[k] - b[i][k]));
const compare = (a, b) => map(["loss", "cost", "delivered", "joint", "effective"], k => paired(a, b, k));
const panel = config => seeds.map(seed => run(seed, config));
const layers = ["model", "harness", "evidence", "infrastructure", "memory"];

// Each layer has just two HHI levels in the factorial. Freeze the training
// mean at each level, then score on entirely new enterprise seeds.
function predictLoss(training) {
  const heldOut = indexes(16).map(i => indexes(32).map(split => run(20000 + i, { split })));
  const reference = mean(training.map(r => r.largest));
  const mse = (rows, predict) => mean(rows.map(r => (r.largest - predict(r)) ** 2));
  const baseline = heldOut.map(rows => mse(rows, () => reference));
  return { mse: mean(baseline), layers: map(dimensions, k => {
    const level = r => r.profile[k].hhi;
    const estimates = new Map([...new Set(training.map(level))].map(x =>
      [x, mean(training.filter(r => level(r) === x).map(r => r.largest))]));
    const errors = heldOut.map(rows => mse(rows, r => estimates.get(level(r))));
    return { mse: mean(errors), difference: matchedEstimate(errors.map((x, i) => x - baseline[i])) };
  }) };
}

function experiments() {
  const blocks = seeds.map(seed => indexes(32).map(split => run(seed, { split })));
  const effects = map(layers, name => map(["joint", "loss", "effective"], key =>
    matchedEstimate(blocks.map(rows => binaryContrast(rows, layers, name, name, r => r[key])))));
  const levels = { repositories: [6, 24], release: [2, 6], adoption: [50, 100], novelty: [10, 60], strength: [40, 95] };
  const contexts = binaryDesign(Object.keys(levels), levels).map(config => {
    const a = panel(config), b = panel({ ...config, ...arms.Governor });
    return { config, loss: paired(b, a, "loss"), delivered: paired(b, a, "delivered") };
  });
  const limited = map(["Copies", "Governor", "Independent stacks"], arm => means(panel({ ...arms[arm], budget: 235 })));
  const sameSpend = map(["Shared evidence", "Shared instructions"], arm => means(panel(arms[arm])));
  const [a, b] = Object.values(sameSpend);
  assert.equal(a.cost, b.cost);
  assert.equal(a.delivered + a.escaped, b.delivered + b.escaped);
  const hhi = blocks.flat().map(r => r.profile);
  const associations = map(dimensions, k => pearson(hhi.map(p => p[k].hhi), blocks.flat().map(r => r.largest)));
  return { effects, contexts, limited, sameSpend, associations, prediction: predictLoss(blocks.flat()) };
}

function ownership() {
  assert.deepEqual(baseline.seeds, seeds.map(String));
  // Keep the original ownership ledger intact. Price only incremental
  // verification exposure, not the outages already charged by that study.
  const portfolios = { Local: arms.Local, Templates: arms["Models only"], Reusable: arms["Shared instructions"],
    CAO: arms.Copies, Hybrid: arms.Governor };
  return [0, 40, 80, 95].map(strength => {
    const exposure = map(Object.keys(portfolios), arm => seeds.map(seed =>
      run(seed, { ...portfolios[arm], strength, repositories: 100, capacity: 17 }, 12).loss));
    return { strength, arms: map(Object.keys(portfolios), arm => {
      const gains = baseline.measurements[arm].benefit.map((x, i) => x - baseline.measurements.Local.benefit[i]);
      const extra = exposure[arm].map((x, i) => x - exposure.Local[i]);
      return { dividend: matchedEstimate(gains), extra: matchedEstimate(extra),
        breakEven: mean(extra) > 0 && mean(gains) > 0 ? mean(gains) / mean(extra) : null };
    }) };
  });
}

function optimize() {
  const choices = [1, 2, 3, 5, 10].map(width => {
    const config = { width, split: width === 1 ? 0 : 31 };
    const { cost, delivered, loss } = means(panel(config));
    return { config, cost, delivered, loss };
  });
  const best = Math.min(...choices.map(c => c.loss));
  const selected = choices.filter(c => c.loss <= best * 1.1 && c.delivered >= choices[0].delivered * .95)
    .sort((a, b) => a.cost - b.cost)[0];
  assert(selected);
  const policies = { Copies: arms.Copies, Governor: arms.Governor, Unreserved: { ...arms.Governor, reserve: 0 },
    Selected: selected.config };
  const stress = map(Object.keys(policies), k => indexes(512).map(i =>
    run(10000 + i, { ...policies[k], strength: 95, novelty: 60 })));
  return { choices, frontier: frontier(choices, c => [c.cost, c.loss, -c.delivered]), selected,
    stress: map(Object.keys(stress), k => {
      const rows = stress[k], losses = rows.map(r => r.loss);
      return { means: means(rows), es95: shortfall(losses), ci95: bootstrap(losses, 902, 500, .05, shortfall),
        tailShare: .05 * shortfall(losses) / mean(losses), vsCopies: compare(rows, stress.Copies) };
    }), reserve: compare(stress.Governor, stress.Unreserved) };
}

function study() {
  const rows = map(Object.keys(arms), arm => panel(arms[arm]));
  const observations = map(Object.keys(arms), k => ({
    means: means(rows[k]), marginal: rows[k][0].marginal.map((_, i) => mean(rows[k].map(r => r.marginal[i]))),
    profile: map(dimensions, d => map(Object.keys(rows[k][0].profile[d]), key => mean(rows[k].map(r => r.profile[d][key])))),
    bySeed: rows[k].map(({ effective, miss, joint, loss, cost, delivered }) => [effective, miss, joint, loss, cost, delivered]),
  }));
  const calibration = recovery();
  const weighted = calibration.map(({ strength, mixture }) => ({ strength,
    forecast: sum(mixture.map(p => p.weight * mean(seeds.map(seed => run(seed + 500, p.config).loss)))) }));
  return { id: recipe.id, seeds, columns: ["effective", "miss", "joint", "loss", "cost", "delivered"],
    observations, primary: compare(rows["Independent stacks"], rows.Copies),
    validation: ["independent", "gaussian", "shock"].map(model => validateDependence(model)),
    calibration, weighted, ...experiments(), ownership: ownership(), optimization: optimize() };
}

if (import.meta.main) {
  const json = JSON.stringify(study(), (_, x) => {
    if (typeof x !== "number") return x;
    assert(Number.isFinite(x));
    return Number(x.toFixed(6));
  }, 2) + "\n";
  if (process.argv.includes("--write")) writeFileSync(new URL("../spec/empirical/monoculture-results.json", import.meta.url), json);
  else process.stdout.write(json);
}
