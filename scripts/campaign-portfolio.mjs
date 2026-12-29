import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { isMain } from "../src/is-main.mjs";
import { portfolioTrial } from "../src/engine/campaign-portfolio.js";
import { campaignModels, upstreamRevision } from "../src/engine/campaign-adapters.js";
import { stresses } from "../src/engine/campaign-allocation.js";
import { campaignEffects, campaignReport, contributions, estimate, portfolioFrontier, violates } from "../src/engine/campaign-analysis.js";
import { mean } from "../src/engine/experiment-statistics.js";
import { searchCandidates, searchSpace } from "../public/optimization-search.js";
import { tail } from "../public/forecast/statistics.js";
import { resolveStudy } from "../public/studies.js";
import recipe from "../public/cracktro/studies/campaign-portfolio.json" with { type: "json" };
import { runTrials } from "./study.mjs";

const experiment = "campaign-portfolio";
const map = (keys, fn) => Object.fromEntries(keys.map((k, i) => [k, fn(k, i)]));
const subsets = Object.keys(recipe.arms).slice(0, 8);
const policies = map(Object.keys(recipe.arms), name => ({ experiment, ...recipe.arms[name] }));
const outcomes = ["value", "clean", "alerts", "credits", "incidents", "review", "duplicates", "worstDecile"];
const development = [311, 313, 317, 331], validation = [401, 409, 419, 421], confirmation = [503, 509, 521, 523, 541, 547];

export async function portfolioRuns(record, jobs = 3) {
  const { design, url } = await resolveStudy(experiment);
  assert.deepEqual(record.policies, policies);
  assert.equal(record.reference, recipe.reference);
  assert.deepEqual(record.seeds, design.seeds.map(String));
  assert.equal(record.steps, design.steps);
  const rows = await runTrials(design, url, jobs);
  return map(Object.keys(policies), arm => design.seeds.map(seed => {
    const matches = rows.filter(r => r.arm === arm && r.seed === seed);
    assert.equal(matches.length, 1);
    const { state, position } = matches[0];
    assert.equal(position.step, design.steps);
    assert.equal(state.month, design.steps);
    assert(Object.values(state).every(Number.isFinite));
    return { seed: String(seed), metrics: state };
  }));
}

function run(seed, config, steps = recipe.steps) {
  const model = portfolioTrial(seed, config);
  for (let i = 0; i < steps; i++) model.step();
  return model.read();
}

export function factorialReport(blocks) {
  return map(outcomes, key => {
    const samples = blocks.map(rows => {
      const values = rows.map(r => r[key]);
      return { effects: campaignEffects(campaignModels, values), terms: contributions(campaignModels, values) };
    });
    return {
      interactions: samples[0].effects.map(({ a, b, conditional }, i) => ({ a, b,
        ...estimate(samples.map(s => s.effects[i].interaction)),
        conditional: conditional.map(({ given }, j) => ({ given, ...estimate(samples.map(s => s.effects[i].conditional[j].effect)) })) })),
      contributions: samples[0].terms.map(({ name }, i) => ({ name,
        ...map(["shapley", "marginal", "removal", "cannibalization"], k => estimate(samples.map(s => s.terms[i][k]))) })),
    };
  });
}

export function portfolioAnalysis(runs) {
  const fixed = recipe.seeds.map((_, i) => subsets.map(k => runs[k][i].metrics));
  const incremental = recipe.seeds.map(seed => subsets.map((_, mask) =>
    run(seed, { mask, budget: 30 * campaignModels.filter((_, i) => mask & 2 ** i).length })));
  return { fixed: factorialReport(fixed), incremental: factorialReport(incremental),
    incrementalCells: incremental.map(rows => rows.map(r => map(outcomes, k => r[k]))),
    coordination: campaignReport(runs, "Independent", tail) };
}

function paired(population, config, baseline = {}, steps = recipe.steps) {
  const pairs = population.map(seed => [run(seed, baseline, steps), run(seed, config, steps)]);
  const deltas = key => pairs.map(([a, b]) => b[key] - a[key]);
  return { ...map([...outcomes, "debt", "manualDeliveries", "reviewQueue", "savings", "optimizations", "blast",
    "runnerHours", "platformHours", "securityHours", "deploymentHours", "recovery", "delayed"], key => estimate(deltas(key))),
  violation: mean(pairs.map(([a, b]) => Number(violates(b, a)))) };
}

const choice = (initial, values) => ({ distribution: "choice", initial, values });
function intervention({ mask, policy, every, offset, share, scope, reservedReview, outstanding, diverse, learning, pauseAt, threshold }) {
  const campaigns = campaignModels.flatMap((model, i) => mask & 2 ** i ? [{ model, weight: i ? 1 : share,
    schedule: { every, offset: offset * i }, ...(scope && { exclude: [1, 2] }), threshold, pauseAt, resumeAt: 2 }] : []);
  return { campaigns, policy, reservedReview, outstanding, diverse, learning };
}

export async function optimize() {
  const spec = { parameters: {
    mask: choice(7, [0, 1, 2, 3, 4, 5, 6, 7]), policy: choice("demand", ["independent", "equal", "demand", "review", "adaptive"]),
    every: choice(48, [24, 48, 168]), offset: choice(0, [0, 6, 12]), share: choice(1, [1, 2, 4]),
    scope: choice(0, [0, 1]), reservedReview: choice(0, [0, 2]), outstanding: choice(3, [1, 3, 6]),
    diverse: choice(0, [0, 1]), learning: choice("enterprise", ["none", "repository", "enterprise"]),
    pauseAt: choice(40, [10, 20, 40]), threshold: choice(55, [35, 55, 90]),
  }, constraints: [], seeds: { search: 215 }, search: { algorithm: "hill", evaluations: 24, restarts: 2, probes: 7 } };
  const space = searchSpace(spec);
  const human = development.map(seed => run(seed, { mask: 0 }));
  function evaluate(parameters, { id }) {
    const settings = intervention(parameters);
    const rows = development.map(seed => run(seed, settings));
    const violation = mean(rows.map((r, i) => Number(violates(r, human[i]))));
    const means = map(outcomes, k => mean(rows.map(r => r[k])));
    return { parameters, id, ...means, violation, score: means.value - violation * 1e6 };
  }
  const { history, paths, stops } = await searchCandidates(spec, space, evaluate(space.baseline, { id: 0 }), evaluate);
  const finalist = history.toSorted((a, b) => b.score - a.score)[0];
  const frozen = intervention(finalist.parameters);
  const validate = paired(validation, frozen);
  const confirm = paired(confirmation, frozen);
  return { spec, development, validation, confirmation, history, paths, stops, finalist: finalist.id, frozen,
    frontier: portfolioFrontier(history).map(c => c.id), validate, confirm,
    decision: "abstain: synthetic interventions only; no independent evidence of predictive adequacy" };
}

function sensitivity() {
  const population = [617, 619, 631];
  const probes = { budget: [30, 90, 320], review: [2, 16], staff: [0, 2], frequency: [0, 75], recurrence: [5, 95],
    heterogeneity: [0, 100], overlap: [0, 100], concentration: [0, 100], telemetry: [30, 100], capability: [50, 100],
    every: [24, 168], hosted: [1, 6], selfHosted: [0, 2], specialists: [1, 8], windows: [1, 16], attention: [5, 40] };
  const points = Object.entries(probes).flatMap(([key, values]) => values.map(value => ({ [key]: value })));
  const comparisons = points.map(settings => {
    const baseline = { ...settings, ...(settings.selfHosted != null && { campaigns: campaignModels.map(model =>
      ({ model, runner: "self-hosted" })) }) };
    const contrast = paired(population, { ...baseline, policy: "demand" }, baseline);
    const values = population.map(seed => run(seed, baseline).value);
    return { settings, independent: estimate(values), coordination: contrast["value"], violation: contrast.violation };
  });
  return { population, comparisons, stresses: map(Object.keys(stresses), stress =>
    paired(population, { stress, policy: "review" }, { stress }, stress === "The Last 10,000 Credits" ? 1 : 6)),
  stagger: paired(population, { campaigns: campaignModels.map((model, i) => ({ model, schedule: { offset: 6 * i } })) }),
  diversity: paired(population, { diverse: 1, outage: 3 }, { outage: 3 }),
  suspension: paired(population, { campaigns: ["repo-assist", "dependabot", { model: "optimization", suspend: 6, resume: 15 }] }),
  recovery: paired(population, { stop: 52 }, {}, 24) };
}

function scale() {
  return [10, 100, 1000, 10000].map(repositories => {
    const settings = { repositories, every: 168, budget: 90, staff: Math.ceil(repositories / 100) };
    const rows = ["independent", "demand"].map(policy => {
      const r = run(757, { ...settings, policy }, 1);
      return { policy, ...map([...outcomes, "hidden", "debt", "unselected"], k => r[k]) };
    });
    return { seed: 757, months: 1, settings, rows };
  });
}

if (isMain(import.meta.url)) {
  const command = process.argv[2];
  if (command === "archive") {
    const { pack, saveExperiment } = await import("./experiments.mjs");
    const metadata = { id: recipe.id, question: recipe.question, node: process.version, steps: recipe.steps,
      commit: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(), upstreamRevision,
      seeds: recipe.seeds.map(String), reference: recipe.reference, policies };
    const runs = await portfolioRuns(metadata);
    saveExperiment(pack({ ...metadata, ...portfolioAnalysis(runs) }, runs));
  } else {
    assert(["optimize", "sensitivity", "scale"].includes(command), "Expected archive, optimize, scale or sensitivity");
    const result = command === "optimize" ? await optimize() : command === "scale" ? scale() : sensitivity();
    writeFileSync(new URL(`../spec/empirical/campaign-portfolio-${command}.json`, import.meta.url), `${JSON.stringify(result, null, 2)}\n`);
  }
}
