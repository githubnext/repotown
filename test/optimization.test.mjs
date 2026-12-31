import assert from "node:assert/strict";
import { test } from "node:test";
import { optimize, design } from "../public/optimization.js";
import { benchmarkGrader, benchmarks } from "../public/optimization-benchmarks.js";
import { action, risk } from "../public/optimization-robust.js";
import { directorConfig } from "../public/gameplay-director.js";
import { defineRollout } from "../src/engine/playbooks/rollout.js";
import { runRollout } from "../scripts/rollout-policy.mjs";
import { run } from "../scripts/study.mjs";
import rollout from "../spec/empirical/rollout-policy.json" with { type: "json" };

const source = "fixture-v1";
const fixture = {
  version: 1, grader: "fixture",
  seeds: { population: 10, environment: 11, analysis: 12, search: 13 },
  panels: {
    development: { populations: ["a", "b"], scenarios: ["quiet"], replications: 3 },
    validation: { populations: ["c"], scenarios: ["busy"], replications: 3 },
    heldOut: { populations: ["d"], scenarios: ["rare"], replications: 3 },
  },
  parameters: {
    load: { distribution: "uniform", min: 0, max: 1, initial: 0 },
    cost: { distribution: "choice", values: [0, 1], weights: [1, 2], initial: 0 },
  },
  constraints: [{ left: "cost", op: "<=", right: { parameter: "load" } }],
  objectives: [{ metric: "gain", direction: "max", weight: 1 }, { metric: "cost", direction: "min", weight: .1 }],
  maxTrials: 100, draws: 200, search: { algorithm: "grid", evaluations: 5, restarts: 1 },
};
const grade = ({ load, cost }, cell) => ({ gain: load * (cell.split === "development" ? 1 : -1) + cost, cost });

test("a high-scoring gameplay proposal cannot compensate for a failed or missing gate", async () => {
  const spec = { ...fixture, grader: "going-viral", objectives: [fixture.objectives[0],
    { metric: "gameAccepted", direction: "max", weight: 0 }] };
  for (const gate of [0, -1]) {
    const result = await optimize(spec, ({ load }, { split }) =>
      ({ gain: load * 100, gameAccepted: split === "heldOut" ? gate : 1 }), { source });
    assert.ok(result.proposal.comparisons.heldOut.metrics.score.delta > 0);
    assert.equal(result.proposal.status, "rejected");
  }
});

test("a held-out resource regression rejects a positive frozen score without changing the selected vector", async () => {
  const spec = structuredClone(fixture);
  spec.objectives[1].maxRegression = 0;
  const compare = adverse => optimize(spec, ({ load, cost }, { split }) =>
    ({ gain: 2 * load + cost, cost: split === adverse ? cost : 0 }), { source });
  const control = await compare(null), rejected = await compare("heldOut");
  assert.equal(control.proposal.status, "review only");
  assert.equal(rejected.proposal.id, control.proposal.id);
  assert(rejected.proposal.comparisons.heldOut.metrics.score.ci95[0] > 0);
  assert.equal(rejected.proposal.status, "rejected");
  assert(rejected.proposal.warnings.some(w => w.includes("heldOut: failed paired bounds on cost")));
});

const robust = {
  ...fixture, parameters: { choice: { distribution: "choice", values: [0, 1, 2], initial: 0 } },
  constraints: [], search: { algorithm: "grid", evaluations: 2, restarts: 1 },
  panels: { ...fixture.panels, development: { populations: ["a"], scenarios: ["quiet", "active"], replications: 6 } },
  robust: {
    reference: 1, folds: 2, repeats: 3, looks: [4, 6], alpha: .05, tail: .25, clip: 1, tolerance: .5,
    weights: { expected: 1 }, mass: { development: [2, 1], validation: [1], heldOut: [1] }, shifts: [[1, 2]],
    cohort: { feature: "capacity", threshold: 2 }, rules: [{ feature: "workload", threshold: 5 }],
    context: { quiet: { capacity: 1, workload: 1 }, active: { capacity: 2, workload: 5 },
      busy: { capacity: 3, workload: 4 }, rare: { capacity: 1, workload: 6 } },
  },
};
const routeGrade = ({ choice }, { scenario }) => ({
  gain: choice === 0 ? 0 : (scenario === "quiet") === (choice === 1) ? 1 : -1, cost: 0,
});

test("weighted lower tail splits ties at the mass boundary and penalizes only strict regressions", () => {
  const points = [{ delta: -2, weight: 1, stratum: 0 }, { delta: -1, weight: 2, stratum: 0 },
    { delta: 4, weight: 1, stratum: 1 }];
  assert.deepEqual(risk(points, { tail: .5, tolerance: 1 }), {
    expected: 0, worst: -4 / 3, cvar: -1.5, regret: 1, variance: 5.5, regression: .25,
  });
});

test("downside weighting can reject the mean winner without clipping the reported gain", async () => {
  const spec = { ...robust, robust: { ...robust.robust, weights: { expected: 1, cvar: 1 } } };
  const result = await optimize(spec, ({ choice }, { scenario }) => ({
    gain: choice === 1 ? scenario === "quiet" ? 2 : -1 : choice === 2 ? .25 : 0, cost: 0,
  }), { source });
  assert.equal(result.proposal.frozen.expected.otherwise, 1);
  assert.equal(result.proposal.frozen.global.otherwise, 2);
  assert.equal(result.proposal.panels.development.expected.distribution.expected, 1);
  assert.equal(result.pilot[0].bounded.expected, 1 / 3);
});

test("blocked cross-fitting, shift sensitivity and frozen routing cannot see test outcomes", async () => {
  const a = await optimize(robust, routeGrade, { source });
  const { frozen, panels } = a.proposal;
  assert.equal(frozen.global.otherwise, 1);
  assert.equal(a.analysis.shifts[0].winners.global.policy.otherwise, 2);
  assert.equal(panels.development.global.metrics.score.delta, 1 / 3);
  assert.equal(panels.development.conditional.distribution.expected, 1);
  assert.equal(panels.heldOut.cohort.gap, 2);
  assert.equal(panels.heldOut.conditional.gap, 0);
  assert.equal(action(frozen.conditional, { workload: 5 }), 2);
  assert.equal(a.folds.length, 10);
  for (let i = 0; i < 3; i++)
    assert.deepEqual(a.folds.filter(f => f.repeat === i).flatMap(f => f.blocks).sort(), [0, 1, 2, 3]);
  const b = await optimize(robust, (p, cell) => cell.split === "development" ? routeGrade(p, cell) :
    { gain: p.choice * 20, cost: 0 }, { source });
  assert.deepEqual(b.proposal.frozen, frozen);
  assert.deepEqual(b.race, a.race);
  assert.deepEqual(b.folds, a.folds);
  assert.notDeepEqual(b.proposal.panels.heldOut, panels.heldOut);
  const fold = a.folds.find(f => f.stratum === 0);
  const changed = await optimize(robust, (p, cell) => cell.scenario === "quiet" || fold.blocks.includes(cell.replicate) ?
    { gain: -p.choice, cost: 0 } : routeGrade(p, cell), { source });
  const refit = changed.folds.find(f => f.stratum === 0);
  assert.deepEqual(refit.results.global, { ...fold.results.global, test: -2, gap: 3 });
});

test("simultaneous racing spends fewer blocks only after separation and replays across job counts", async () => {
  const spec = { ...robust, maxTrials: 6200,
    panels: { ...robust.panels, development: { ...robust.panels.development, replications: 1024 } },
    robust: { ...robust.robust, looks: [4, 512, 1024] } };
  const result = await optimize(spec, routeGrade, { source, jobs: 32 });
  assert.equal(result.stop, "separated");
  assert.equal(result.race[0].eliminated.length, 0);
  assert.equal(result.race.at(-1).n, 512);
  assert.equal(result.race.at(-1).remaining, 3);
  assert.ok(result.trials.length < design(spec).trials);
  const controller = new AbortController();
  let resume, calls = 0;
  const grader = (p, c) => { calls++; return routeGrade(p, c); };
  await assert.rejects(optimize(robust, grader, { source, jobs: 3, signal: controller.signal,
    checkpoint(state) { resume = structuredClone(state); if (state.cache.length > 36) controller.abort(); } }), /abort/i);
  const restored = await optimize(robust, grader, { source, resume, jobs: 4 });
  assert.equal(restored.stop, "budget");
  assert.equal(calls, restored.trials.length);
  assert.deepEqual(restored, await optimize(robust, routeGrade, { source }));
});

test("robust routing rejects latent labels, invalid weights, non-fixed searches and excess budgets", () => {
  const check = changes => design({ ...robust, robust: { ...robust.robust, ...changes } });
  assert.throws(() => check({ rules: [{ feature: "populationSeed", threshold: 1 }] }), /observable/);
  assert.throws(() => check({ context: { ...robust.robust.context, rare: { ...robust.robust.context.rare, quality: 1 } } }), /quality/);
  assert.throws(() => check({ mass: { ...robust.robust.mass, development: [1, 0] } }), /mass/);
  assert.throws(() => check({ looks: [4, 4, 6] }), /looks/);
  assert.throws(() => design({ ...robust, search: { ...robust.search, algorithm: "hill" } }), /fixed grid/);
  assert.throws(() => design({ ...robust, maxTrials: 53 }), /maxTrials/);
});

test("a constrained grid freezes a development trade-off, reports paired losses and never selects on test", async () => {
  const result = await optimize(fixture, grade, { source, jobs: 2 });
  const { proposal, history, trials, sensitivity } = result;
  assert.deepEqual(history.map(r => r.parameters), [
    { load: 0, cost: 0 }, { load: .5, cost: 0 }, { load: 1, cost: 0 }, { load: 1, cost: 1 },
  ]);
  assert.deepEqual(result.pareto, [2, 3]);
  assert.deepEqual(sensitivity.map(r => r.delta), [.5, 1]);
  assert.equal(proposal.id, 3);
  assert.ok(proposal.comparisons.heldOut.metrics.score.ci95.every(n => Math.abs(n + .1) < 1e-12));
  assert.deepEqual(proposal.comparisons.heldOut.cohorts[0].regressions, ["cost"]);
  assert.ok(proposal.warnings.includes("heldOut: possible overfitting"));
  const held = trials.filter(r => r.split === "heldOut");
  assert.deepEqual(held.map(r => r.id), [0, 0, 0, 3, 3, 3]);
  assert.equal(proposal.comparisons.heldOut.failures[0].populationSeed, held[0].populationSeed);
  const seeds = rows => rows.map(r => [r.populationSeed, r.environmentSeed]);
  assert.deepEqual(seeds(held.slice(0, 3)), seeds(held.slice(3)));
  assert.equal(new Set(seeds(trials).flat()).size, 18);
  const alternate = await optimize(fixture, (p, cell) => cell.split === "development" ? grade(p, cell) :
    { gain: 10 * p.load, cost: p.cost }, { source });
  assert.equal(alternate.proposal.id, proposal.id);
  assert.deepEqual(alternate.history, history);
});

test("bootstrap resamples matched replicate blocks, not individual crossed cohorts", async () => {
  const result = await optimize(fixture, ({ load, cost }, { population, replicate }) => ({
    gain: load * (population === "a" ? replicate + 2 : -replicate), cost,
  }), { source });
  const comparison = result.proposal.comparisons.development;
  assert.deepEqual(comparison.metrics.score.ci95, [1, 1]);
  assert.equal(comparison.unstable, true);
  assert.deepEqual(comparison.cohorts[1].regressions, ["gain"]);
});

test("parallel cancellation checkpoints resume without re-simulating cells or changing order", async () => {
  const controller = new AbortController();
  const spec = { ...fixture, search: { algorithm: "pareto", evaluations: 7, restarts: 2 } };
  let resume, calls = 0;
  const grader = async (p, cell) => {
    calls++;
    if (cell.replicate === 0) await new Promise(resolve => setImmediate(resolve));
    return grade(p, cell);
  };
  await assert.rejects(optimize(spec, grader, { source, jobs: 3, signal: controller.signal,
    checkpoint(state) {
      resume = JSON.parse(JSON.stringify(state));
      if (state.cache.length >= 9) controller.abort();
    } }), { name: "AbortError" });
  const result = await optimize(spec, grader, { source, jobs: 2, resume });
  assert.equal(calls, result.trials.length);
  assert.deepEqual(result, await optimize(spec, grade, { source }));
  await assert.rejects(optimize(spec, grade, { source: "new grader", resume }), /Incompatible/);
  await assert.rejects(optimize(fixture, grade, { source, resume }), /Incompatible/);
});

test("coordinate, adaptive hill, random restarts and one-factor sensitivity are bounded and deterministic", async () => {
  const parameters = { load: fixture.parameters.load };
  const objective = ({ load }) => ({ gain: 1 - (load - .63) ** 2, cost: 0 });
  for (const algorithm of ["coordinate", "hill", "random", "sensitivity"]) {
    const restarts = algorithm === "random" ? 2 : 1;
    const spec = { ...fixture, parameters, constraints: [], maxTrials: 200,
      search: { algorithm, restarts, evaluations: 20 } };
    const result = await optimize(spec, objective, { source });
    assert.deepEqual(await optimize(spec, objective, { source, jobs: 4 }), result);
    assert.ok(result.history.length <= 21 && result.history.length > 1);
    assert.ok(result.proposal.comparisons.development.metrics.gain.delta > 0);
    if (algorithm === "random") {
      assert.deepEqual(result.paths.map(path => path.length), [10, 10]);
      assert.notDeepEqual(result.history[1].parameters, result.history[11].parameters);
    }
    if (algorithm === "hill") assert.ok(new Set(result.history.slice(1).map(h => h.step)).size > 1);
    if (algorithm === "coordinate") assert.equal(result.history[result.proposal.id].parameters.load, .75);
    if (algorithm === "sensitivity") assert.deepEqual(result.sensitivity.map(row => row.after), [.5, 1]);
  }
  const stopped = await optimize({ ...fixture, search: { ...fixture.search, target: .4 } }, grade, { source });
  assert.deepEqual(stopped.stops, ["target"]);
  assert.equal(stopped.history.length, 2);
});

test("reject leakage, excess budgets, invalid constraints and missing grades", async () => {
  const { panels } = fixture;
  for (const panel of [{ populations: ["a"] }, { scenarios: ["busy"] }, { replications: 1 }]) {
    assert.throws(() => design({ ...fixture, panels: { ...panels, heldOut: { ...panels.heldOut, ...panel } } }));
  }
  assert.throws(() => design({ ...fixture, maxTrials: 47 }), /maxTrials/);
  assert.throws(() => design({ ...fixture, constraints: [{ left: "missing", op: "=", right: 1 }] }), /parameter/);
  await assert.rejects(optimize(fixture, () => ({ gain: 1, cost: null }), { source }), /nonfinite grade/);
});

test("benchmark baselines match gameplay defaults and the rollout worker reproduces experiment metrics", async () => {
  const director = benchmarks.get("director"), deployment = benchmarks.get("rollout");
  const defaults = directorConfig();
  for (const [name, value] of Object.entries(design(director).space.baseline))
    assert.equal(name.split(".").reduce((v, key) => v[key], defaults), value);
  const { space, cells } = design(deployment);
  assert.deepEqual(defineRollout(space.baseline), defineRollout(rollout.design.arms.immediate));
  assert.ok("base" in deployment.inputs);
  assert.deepEqual(deployment.inputs.base, rollout.design.inputs);
  assert.deepEqual(deployment.inputs.scenarios, rollout.design.services);
  const cell = cells.development[0];
  const expected = runRollout(cell.environmentSeed, { inputs: rollout.design.inputs, policy: {} }, cell.populationSeed);
  const { latencyHours, ...observed } = await benchmarkGrader(run)(space.baseline, cell, deployment);
  assert.deepEqual(observed, expected);
  assert.ok(latencyHours > 0);
  const player = design(director);
  const result = await benchmarkGrader(run)(player.space.baseline, player.cells.development[0], director);
  const original = await run({ model: new URL("../public/cracktro/studies/adaptive-players.js", import.meta.url).href,
    arm: "original", steps: 14, seed: player.cells.development[0].environmentSeed,
    config: { playerSeed: player.cells.development[0].populationSeed, profile: "Explorer", director: "adaptive", learning: true } });
  assert.equal(result.workload, original.state.workload);
  assert.equal(result.trajectory, original.state.trajectory);
  assert.equal(result.suitability, original.state.suitability);
});
