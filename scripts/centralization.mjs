import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { centralization } from "../src/engine/centralization.js";
import { crossings, dividend, matchedEstimate } from "../src/engine/ownership-analysis.js";
import { mean } from "../src/engine/experiment-statistics.js";
import { tail } from "../public/forecast/statistics.js";
import { resolveStudy, studyValue } from "../public/studies.js";
import { runTrials } from "./study.mjs";
import recipe from "../public/cracktro/studies/centralization-dividend.json" with { type: "json" };

const experiment = "centralization-dividend";
const strategies = Object.keys(recipe.arms);
const policies = Object.fromEntries(strategies.map(strategy => [strategy, { experiment, strategy }]));
const map = (keys, fn) => Object.fromEntries(keys.map(key => [key, fn(key)]));
const seeds = [601, 602, 603, 604, 605, 606];
const sizes = [10, 100, 1000, 10000];
const horizons = [12, 24, 36];
const file = new URL("../public/cracktro/studies/ownership-surface.json", import.meta.url);

export async function ownershipRuns(record, jobs = 2) {
  const { design, url, entry } = await resolveStudy(experiment);
  assert.deepEqual(record.policies, policies);
  assert.equal(record.reference, recipe.reference);
  assert.deepEqual(record.seeds, design.seeds.map(String));
  assert.equal(record.steps, design.steps);
  const rows = await runTrials(design, url, jobs);
  return map(strategies, arm => design.seeds.map(seed => {
    const matches = rows.filter(r => r.arm === arm && r.seed === seed);
    assert.equal(matches.length, 1);
    const { position, state } = matches[0];
    assert.equal(position.step, design.steps);
    assert.equal(state.month, design.steps);
    assert(Object.values(state).every(Number.isFinite));
    return { seed: String(seed), metrics: map(Object.keys(state), key => studyValue(entry, state[key], key)) };
  }));
}

export function summarizeOwnership(runs) {
  const base = runs.Local;
  return map(Object.keys(runs), arm => {
    const rows = runs[arm];
    assert.equal(rows.length, base.length);
    return map(["cost", "benefit", "useful", "maintenance", "clean", "repoHours", "backlog"], key =>
      matchedEstimate(rows.map(({ seed, metrics }, i) => {
        assert.equal(seed, base[i].seed);
        return metrics[key] - base[i].metrics[key];
      })));
  });
}

function run(seed, settings, months) {
  const sim = centralization(seed, settings);
  return Array.from({ length: months }, () => sim.step());
}

function compare(settings, population, checkpoints, arms = policiesForStudy()) {
  assert.equal(new Set(population).size, population.length);
  const paths = map(Object.keys(arms), arm => population.map(seed =>
    run(seed, { ...settings, ...arms[arm] }, checkpoints.at(-1))));
  return checkpoints.map(month => ({
    settings, month,
    results: map(Object.keys(arms), arm => {
      const paired = paths[arm].map((path, i) => {
        const base = paths.Local[i], row = path[month - 1], ref = base[month - 1];
        assert.equal(row.month, month);
        for (const key of ["demand", "repositories", "workforce", ...(settings.estimand === "native" ? [] : ["attempts", "potential"])])
          assert.equal(row[key], ref[key], `Unmatched ${key} at ${arm}/${population[i]}`);
        const { first, sustained } = dividend(path.slice(0, month), base.slice(0, month));
        const delta = row.benefit - ref.benefit;
        const recovered = row.planned > 0 && row.planned === row.migrated && delta > 0;
        return { delta, first, sustained, recovered, cost: row.cost - ref.cost, clean: row.clean - ref.clean,
          loss: row.discountedLoss - ref.discountedLoss, backlog: row.backlog, liability: row.liability,
          uncovered: row.uninstalled + row.unsupported, saturation: row.saturation, migrated: row.migrated,
          exposure: row.repoHours, faultBlast: row.faultBlast, maintenance: row.maintenance,
          platformBacklog: row.platformBacklog, recoveredHours: row.capacityRecovered - ref.capacityRecovered };
      });
      const values = key => paired.map(r => r[key]);
      const deltas = values("delta");
      const risk = tail(deltas.toSorted((a, b) => a - b), .9, "max");
      const average = key => mean(values(key));
      return { ...matchedEstimate(deltas), deltas, first: values("first"), sustained: values("sustained"),
        recoveryProbability: settings.start === "migration" && arm !== "Local" ?
          mean(paired.map(r => Number(r.recovered))) : null,
        varLoss: -risk.var, cvarLoss: -risk.shortfall,
        ...map(["cost", "clean", "loss", "backlog", "liability", "uncovered", "saturation", "migrated",
          "exposure", "faultBlast", "maintenance", "platformBacklog", "recoveredHours"], average) };
    }),
  }));
}

function policiesForStudy() {
  return map(strategies, arm => recipe.arms[arm]);
}

const axes = {
  frequency: [0, 3, 6, 12, 24], utilization: [0, 25, 50, 75, 100], heterogeneity: [0, 25, 50, 75, 100],
  sharedFailure: [0, 10, 30, 60, 100], staff: [1, 2, 3, 4], complexity: [1, 3, 5], density: [1, 3, 5],
  divergence: [0, 2, 6], expertise: [0, 50, 100], latency: [0, 2, 6], growth: [0, 2, 5], churn: [0, 2, 5],
};

function surfaces() {
  const scale = [];
  for (const estimand of ["equivalent", "native"]) for (const start of ["greenfield", "migration"]) {
    for (const repositories of sizes) {
      const staff = Math.max(1, repositories / 100);
      scale.push(...compare({ repositories, staff, start, estimand }, seeds, horizons));
      console.error(estimand, start, repositories);
    }
  }
  const screen = [], thresholds = [];
  const screenSeeds = [701, 702, 703, 704, 705, 706, 707, 708];
  for (const [axis, levels] of Object.entries(axes)) {
    const rows = levels.map(x => {
      const [row] = compare({ repositories: 100, start: "migration", estimand: "equivalent", [axis]: x }, screenSeeds, [24]);
      screen.push({ axis, x, ...row });
      return { x, ...row.results };
    });
    for (const arm of strategies.slice(1)) thresholds.push({ axis, arm,
      ...crossings(rows.map(r => ({ x: r.x, mean: r[arm].mean }))) });
    if (axis === "heterogeneity") thresholds.push({ axis, arm: "Hybrid vs CAO",
      ...crossings(rows.map(r => ({ x: r.x, mean: r.Hybrid.mean - r.CAO.mean }))) });
  }
  const staffing = [];
  for (const repositories of [50, 100, 200, 400]) for (const staff of [1, 2, 4]) {
    const [row] = compare({ repositories, staff, start: "greenfield", estimand: "native" }, screenSeeds, [12]);
    staffing.push(row);
  }
  const sustainable = map(strategies.slice(1), arm => {
    const cells = staffing.filter(({ settings, results }) => {
      const r = results[arm];
      return r.saturation >= 0 && r.saturation <= .9 && r.uncovered <= .05 * settings.repositories * 2 &&
        r.backlog < settings.staff * 40;
    });
    return cells.length ? Math.max(...cells.map(({ settings: s }) => s.repositories / s.staff)) : null;
  });
  const marginal = map(strategies, strategy => matchedEstimate(screenSeeds.map(seed =>
    run(seed, { strategy, repositories: 101 }, 12).at(-1).cost - run(seed, { strategy }, 12).at(-1).cost)));
  const validationSeeds = Array.from({ length: 24 }, (_, i) => 801 + i);
  const validation = [
    { repositories: 10, frequency: 1 }, { repositories: 100, frequency: 12, impact: 0 },
    { repositories: 100, frequency: 12, impact: 2 }, { repositories: 200, heterogeneity: 95, divergence: 4 },
  ].flatMap(config => compare({ start: "migration", estimand: "native", ...config }, validationSeeds, [24], {
    ...recipe.arms, Frequent: { strategy: "CAO", eligibility: "frequent" },
    Standard: { strategy: "CAO", eligibility: "standard" },
  }));
  const sizeThresholds = [];
  for (const estimand of ["equivalent", "native"]) for (const start of ["greenfield", "migration"])
    for (const month of horizons) for (const arm of strategies.slice(1)) {
      const panel = scale.filter(r => r.settings.estimand === estimand && r.settings.start === start && r.month === month);
      sizeThresholds.push({ estimand, start, month, arm,
        ...crossings(panel.map(r => ({ x: r.settings.repositories, mean: r.results[arm].mean }))) });
    }
  return { seeds, screenSeeds, validationSeeds, scale, sizeThresholds, screen, thresholds, staffing,
    sustainable, marginal, validation };
}

function benchmark() {
  for (const repositories of [10, 100, 1000, 10000]) {
    const timings = [], paths = [];
    for (const detailed of repositories <= 100 ? [0, 1] : [0]) {
      const start = performance.now();
      paths.push(strategies.flatMap(strategy => run(7, { repositories, strategy, detailed,
        staff: Math.max(1, repositories / 100), start: "migration", shock: 5, estimand: "native" }, 36)));
      timings.push(Math.round(performance.now() - start));
    }
    if (paths.length === 2) assert.deepEqual(paths[0], paths[1]);
    console.log({ repositories, timings, maxError: paths.length === 2 ? 0 : null });
  }
}

// A separate confirmation panel for the high-upkeep and complexity
// signals in the screen. Keep the exploratory grids and seeds immutable.
function confirmation() {
  const population = Array.from({ length: 32 }, (_, i) => 901 + i);
  const results = [];
  for (const factors of [{ frequency: 24 }, { complexity: 5 }]) {
    for (const sharedFailure of [0, 8, 30, 60, 100]) {
      const [row] = compare({ repositories: 100, start: "migration", estimand: "equivalent",
        ...factors, sharedFailure }, population, [24]);
      const { Hybrid, Reusable, CAO } = row.results;
      const contrast = other => matchedEstimate(Hybrid.deltas.map((x, i) => x - other.deltas[i]));
      results.push({ ...row, hybridVsReusable: contrast(Reusable), hybridVsCAO: contrast(CAO) });
    }
  }
  return { population, results };
}

// Read only the frozen finalist. Evaluate the simple comparators on the
// same unseen enterprises, never by passing them back to the search.
async function audit() {
  const { design } = await import("../public/optimization.js");
  const { benchmarkGrader, benchmarks } = await import("../public/optimization-benchmarks.js");
  const { run } = await import("./study.mjs");
  const read = folder => JSON.parse(readFileSync(new URL(`../spec/empirical/${folder}/v1/centralization.json`, import.meta.url), "utf8"));
  const { proposal, spec, trials, history } = read("optimization");
  assert.deepEqual(spec, benchmarks.get("centralization"));
  const baseline = history[0].parameters, grade = benchmarkGrader(run);
  const comparisons = {};
  const cells = design(spec).cells.heldOut;
  const challenger = trials.filter(t => t.id === proposal.id && t.split === "heldOut");
  assert.equal(challenger.length, cells.length);
  for (const [name, config] of Object.entries({ All: {}, Frequent: { eligibility: "frequent" },
    Standard: { eligibility: "standard" }, Local: { strategy: "Local" } })) {
    const deltas = [];
    for (const [i, cell] of cells.entries()) {
      const { metrics, id, ...draw } = challenger[i];
      assert.deepEqual(draw, cell);
      const control = await grade({ ...baseline, ...config }, cell, spec);
      deltas.push(metrics.benefit - control.benefit);
    }
    comparisons[name] = matchedEstimate(deltas);
  }
  const { blocks, reference } = read("forecast");
  const deltas = blocks.map(block => block.rows.map(({ arms }) =>
    arms[0].path.benefit.at(-1) - arms[reference].path.benefit.at(-1)));
  const variance = values => {
    const center = mean(values);
    return values.reduce((s, x) => s + (x - center) ** 2, 0) / (values.length - 1);
  };
  const within = mean(deltas.map(variance));
  const between = variance(deltas.map(mean)) - within / deltas[0].length;
  return { finalist: history.find(h => h.id === proposal.id).parameters, comparisons,
    forecast: matchedEstimate(deltas.map(mean)),
    simulationSD: Math.sqrt(within), parameterVariance: between, parameterSD: between >= 0 ? Math.sqrt(between) : null };
}

if (import.meta.main) {
  const [command] = process.argv.slice(2);
  if (command === "benchmark") benchmark();
  else if (command === "confirm") console.log(JSON.stringify(confirmation()));
  else if (command === "audit") console.log(JSON.stringify(await audit(), null, 2));
  else if (command === "surfaces" || command === "verify") {
    const output = JSON.stringify(surfaces(), (_, v) => {
      if (typeof v !== "number") return v;
      assert(Number.isFinite(v));
      return Math.round(v * 10000) / 10000;
    }) + "\n";
    if (command === "verify") assert.equal(readFileSync(file, "utf8"), output);
    else writeFileSync(file, output);
  } else if (command === "record") {
    const { pack, saveExperiment } = await import("./experiments.mjs");
    assert(!execFileSync("git", ["status", "--porcelain", "--", "src/engine", "scripts", "public"],
      { encoding: "utf8" }).trim(), "Commit the study before recording");
    const record = { id: recipe.id, question: recipe.question, node: process.version, steps: recipe.steps,
      commit: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
      seeds: recipe.seeds.map(String), reference: recipe.reference, policies };
    const runs = await ownershipRuns(record);
    const { mean, ci95 } = summarizeOwnership(runs).CAO.benefit;
    const finding = `Synthetic first-year CAO minus Local discounted benefit: $${Math.round(mean)} (paired 95% interval ${ci95.map(Math.round).join(" to ")}).`;
    saveExperiment(pack({ ...record, finding }, runs));
  } else assert.fail("Expected record | surfaces | verify | benchmark | audit | confirm");
}
