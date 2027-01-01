import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { run } from "../scripts/study.mjs";
import { forecastCLI } from "../scripts/forecast.mjs";
import { scores } from "../scripts/empirical/forecast.mjs";
import { benchmark, queue } from "../scripts/forecast-benchmark.mjs";
import { gaussianRoot, trajectory } from "../public/forecast/correlation.js";
import { forecastDesign } from "../public/forecast/design.js";
import { forecast as execute, scenarios } from "../public/forecast/engine.js";
import { eventUniform, uniforms } from "../public/forecast/sampling.js";
import { measure, tail } from "../public/forecast/statistics.js";
import { studyEvaluator } from "../public/forecast/study.js";
import { optimizeForecast } from "../public/forecast/decision.js";
import examples from "../public/forecast/examples.json" with { type: "json" };

const options = { source: "analytic-v1" };
async function forecast(spec, evaluate, settings) {
  const report = await execute(spec, evaluate, settings);
  assert.ok("forecasts" in report);
  return report;
}
const normal = { kind: "normal", mean: 0, scale: 1, uncertainty: "parameter" };
const input = {
  version: 1, study: "analytic", arm: "surface", kind: "projection", origin: "t=0", horizons: [1, 2, 3],
  controls: { a: { value: 2, min: 0, max: 4, cost: 2 }, b: { value: 1, min: 0, max: 2 } },
  factors: { z: normal }, outcomes: { v: { metric: "v", op: "terminal", direction: "max" } },
  sampling: { seed: 7, blocks: 12, points: 16, method: "lhs", maxTrials: 10000, draws: 100 },
  risk: { level: .9, quantiles: [.25, .75] },
};
const greek = (kind, x, other = {}) => ({ kind, x, outcome: "v", steps: [.25], ...other });
const model = f => ({ config, steps }) => Array.from({ length: steps }, (_, i) => ({ v: f(config, i + 1) }));
function near(actual, expected, tolerance = 1e-9) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} vs ${expected}`);
}

test("opt-in forecast evidence retains outcome-specific uncertainty without claiming validation", async () => {
  const spec = { ...input, outcomes: { ...input.outcomes,
    other: { metric: "other", op: "terminal", direction: "min" } },
  sampling: { ...input.sampling, looks: [2, 8, 12], precision: { outcome: "v", range: [0, 1], halfWidth: .6 } },
  sensitivities: [greek("delta", "a", { horizon: 2 })] };
  const evaluate = ({ config, steps }) => Array.from({ length: steps }, () => ({ v: .5, other: config.a }));
  const base = await forecast(spec, evaluate, options);
  const enriched = await forecast(spec, evaluate, { ...options, evidence: true });
  assert.ok("evidence" in enriched);
  const { evidence, ...unchanged } = enriched;
  assert.deepEqual(unchanged, base);
  assert.equal(evidence.provenance.source, options.source);
  assert.equal(evidence.provenance.verification, "unverified");
  assert.equal(evidence.claimScope, "unestablished");
  assert.equal(evidence.externalValidation, "unknown");
  assert.equal(evidence.sampling.blocks, base.blocks.length);
  assert.deepEqual(evidence.sampling.simultaneous95, base.history.at(-1).simultaneous95);
  assert.equal(base.stop, "precision");
  assert.ok(base.blocks.length < spec.sampling.blocks);
  assert.match(evidence.interpretation.meanInterval, /early precision stop/);
  assert.deepEqual(evidence.outcomes.v[1].band, base.forecasts.v[1].band);
  assert.deepEqual(evidence.outcomes.v[1].meanInterval95, base.forecasts.v[1].ci95);
  assert.deepEqual(evidence.outcomes.v[1].sensitivities[0].flags, base.greeks[0].flags);
  assert.deepEqual(evidence.outcomes.v[0].sensitivities, []);
  assert.deepEqual(evidence.outcomes.other[1].sensitivities, []);
  await assert.rejects(execute(spec, evaluate, { ...options, evidence: true, shard: { index: 0, count: 2 } }),
    /complete forecast/);
});

test("forecast evidence distinguishes interim monitoring from a final-only precision look", async () => {
  const evaluate = model(() => .5);
  const precision = { outcome: "v", range: [0, 1], halfWidth: .001 };
  const budget = await forecast({ ...input, sampling: { ...input.sampling, looks: [2, 8, 12], precision } },
    evaluate, { ...options, evidence: true });
  assert.ok("evidence" in budget);
  assert.equal(budget.stop, "budget");
  assert.equal(budget.blocks.length, input.sampling.blocks);
  assert.match(budget.evidence.interpretation.meanInterval, /interim precision monitoring \(no early stop\)/);
  const final = await forecast({ ...input, sampling: { ...input.sampling, looks: [12],
    precision: { ...precision, halfWidth: 1 } } }, evaluate, { ...options, evidence: true });
  assert.ok("evidence" in final);
  assert.equal(final.stop, "precision");
  assert.equal(final.blocks.length, input.sampling.blocks);
  assert.equal(final.evidence.interpretation.meanInterval, "Nominal block-normal interval for the mean");
});

test("forecast CLI replays evidence while updating the recorded source label", async t => {
  const dir = mkdtempSync(join(tmpdir(), "repotown-forecast-evidence-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const spec = { ...input, study: "dummy", arm: "Two reviews per day", horizons: [1], factors: {},
    controls: { capacity: { value: 2, min: 1, max: 3, integer: true } },
    sampling: { ...input.sampling, blocks: 2, points: 1,
      precision: { outcome: "v", range: [0, 1000], halfWidth: 1000 } },
    outcomes: { v: { metric: "waiting", direction: "min", op: "terminal" } } };
  const path = join(dir, "spec.json"), archivePath = join(dir, "archive.json");
  writeFileSync(path, JSON.stringify(spec));
  const log = t.mock.method(console, "log", () => {});
  await forecastCLI([path, "--evidence"], run);
  const original = JSON.parse(log.mock.calls[0].arguments[0]);
  original.identity.source = original.evidence.provenance.source = "prior-source";
  original.evidence.interpretation.meanInterval = "Block-normal interval; descriptive after adaptive stopping";
  writeFileSync(archivePath, JSON.stringify(original));
  await forecastCLI(["--replay", archivePath], run);
  const replay = JSON.parse(log.mock.calls[1].arguments[0]);
  assert.notEqual(replay.identity.source, "prior-source");
  assert.equal(replay.evidence.provenance.source, replay.identity.source);
  assert.equal(replay.evidence.interpretation.meanInterval, "Nominal block-normal interval for the mean");
  assert.deepEqual(replay.forecasts, original.forecasts);
});

test("every single-row root has the requested Gram matrix and preserves all other trajectories", () => {
  const matrix = [[1, .3, -.2], [.3, 1, .4], [-.2, .4, 1]], root = gaussianRoot(matrix);
  const vectors = matrix.map((_, i) => matrix.map((_, j) => Number(i === j)));
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3;
    const { bump, domain } = root.pair(i, j);
    for (const method of ["row", "full"]) {
      const { sample } = bump(.08, method), columns = vectors.map(z => sample(z));
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
        const gram = columns.reduce((s, c) => s + c[a] * c[b], 0);
        near(gram, matrix[a][b] + (a === i && b === j || a === j && b === i ? .08 : 0));
      }
    }
    const paths = trajectory(vectors, .8, root.sample), changed = trajectory(vectors, .8, bump(-.05).sample);
    paths.forEach((p, t) => p.forEach((v, k) => { if (k !== i) assert.equal(changed[t][k], v); }));
    assert.throws(() => bump(domain[1] - matrix[i][j] + 1e-6), /Infeasible/);
    assert.throws(() => bump(domain[0] - matrix[i][j] - 1e-6), /Infeasible/);
  }
  assert.throws(() => gaussianRoot([[1, 1], [1, 1]]), /Singular/);
  assert.throws(() => gaussianRoot([[1, .2], [.1, 1]]), /symmetric/);
  const almost = gaussianRoot([[1, 1 - 1e-8], [1 - 1e-8, 1]]);
  assert.throws(() => almost.pair(0, 1).bump(1e-7), /Infeasible/);
  near(almost.pair(0, 1).bump(-.01).sample([1, 0])[0] ** 2 +
    almost.pair(0, 1).bump(-.01).sample([0, 1])[0] ** 2, 1);
});

test("polynomial derivatives, matched scale, elasticity, horizon and categorical contrast", async () => {
  const spec = { ...input, controls: { ...input.controls, mode: { value: "a", values: ["a", "b"] } },
    sensitivities: [greek("delta", "a", { steps: [.25, .5] }), greek("gamma", "a"),
      greek("crossGamma", "a", { y: "b" }), greek("theta", undefined, { horizon: 2, steps: [1] }),
      greek("vega", "z"), greek("elasticity", "a"), { kind: "contrast", x: "mode", to: "b", outcome: "v" }] };
  const result = await forecast(spec, model(({ a, b, z, mode }, t) => a * a + 3 * a * b + z ** 2 + t + Number(mode === "b")), options);
  const get = kind => result.greeks.find(r => r.kind === kind);
  for (const [kind, expected] of Object.entries({ delta: 7, gamma: 2, crossGamma: 3, theta: 1, contrast: 1 }))
    near(get(kind).estimate, expected);
  near(get("vega").estimate, 2, .35);
  near(get("elasticity").estimate, 14 / result.forecasts.v.at(-1).mean);
  near(get("delta").se, 0);
  near(get("delta").perCost, 3.5);
  assert.equal(get("vega").n, 12);
  assert.equal(result.greeks.filter(g => g.kind === "delta").length, 2);
  assert.throws(() => forecastDesign({ ...spec, sensitivities: [greek("delta", "a", { steps: [3] })] }), /domain/);
});

test("quantile and shortfall are bumped as functionals, with paired block resampling", async () => {
  const spec = { ...input, sensitivities: ["quantile", "shortfall"].map(functional =>
    greek("delta", "a", { functional, p: .9 })) };
  const result = await forecast(spec, model(({ a, z }) => a * z), options);
  const q = result.greeks.find(g => g.functional === "quantile");
  const es = result.greeks.find(g => g.functional === "shortfall");
  near(q.estimate, 1.282, .15);
  near(es.estimate, -1.755, .25);
  assert.ok(q.se > 0 && es.se > 0);
  assert.deepEqual(tail([1, 3, 4], .5, "max"), { var: 3, shortfall: 5 / 3 });
  const nonlinear = await forecast({ ...spec, sensitivities: [greek("delta", "a", { functional: "quantile", p: .9 })] },
    model(({ a, z }) => (a - 2) * z), options);
  near(nonlinear.greeks[0].estimate, 0, .15);
});

test("mixed control and distribution interactions shift locations on the same latent draw", async () => {
  const spec = { ...input, factors: { z: normal, w: normal }, correlation: [[1, .6], [.6, 1]],
    sensitivities: [greek("crossGamma", "a", { y: "z" }), greek("crossGamma", "z", { y: "w" })] };
  const { greeks } = await forecast(spec, model(({ a, z, w }) => a * z - 3 * w * z), options);
  near(greeks.find(g => g.x === "a").estimate, 1);
  near(greeks.find(g => g.x === "z").estimate, -3);
  for (const g of greeks) near(g.se, 0);
});

test("step diagnostics expose discontinuities, boundary effects and undefined ratios", async () => {
  const spec = { ...input, sensitivities: [greek("delta", "a", { steps: [.25, 2] }), greek("elasticity", "a")] };
  const report = await forecast(spec, model(({ a }) => Number(a > 2)), options);
  const fine = report.greeks.find(r => r.kind === "delta" && r.h === .25);
  assert.ok(fine.flags.includes("possible discontinuity") && fine.flags.includes("step unstable"));
  assert.ok(report.greeks.find(r => r.h === 2).flags.includes("boundary"));
  const elasticity = report.greeks.find(r => r.kind === "elasticity");
  assert.equal(elasticity.estimate, null);
  assert.ok(elasticity.flags.includes("unresolved"));
  await assert.rejects(forecast(spec, model(() => NaN), options), /observation/);
});

test("probability difference estimates Gaussian density; correlated product estimates latent rho", async () => {
  const probability = await forecast({ ...input, sampling: { ...input.sampling, points: 128 },
    sensitivities: [greek("delta", "a", { functional: "probability", threshold: 2 })] }, model(({ a, z }) => a + z), options);
  near(probability.greeks[0].estimate, 1 / Math.sqrt(2 * Math.PI), .015);
  const spec = { ...input, factors: { z: normal, y: normal }, correlation: [[1, .4], [.4, 1]],
    sampling: { ...input.sampling, points: 128, method: "halton" },
    sensitivities: ["row", "full"].map(method => greek("correlation", "z", { y: "y", method, steps: [.01] })) };
  const product = await forecast(spec, model(({ z, y }) => z * y), options);
  near(product.forecasts.v[0].mean, .4, .05);
  near(product.dependence[0].realized, .4, .05);
  for (const g of product.greeks) near(g.estimate, 1, .1);
  assert.throws(() => forecastDesign({ ...spec, correlation: [[1, .999], [.999, 1]] }), /Infeasible/);
});

test("named events, nested designs, stress and mixture rows respect the independent unit", async () => {
  const before = eventUniform(9, "workload", "Monday", 4);
  eventUniform(9, "npc", "different branch");
  assert.equal(before, eventUniform(9, "workload", "Monday", 4));
  assert.notEqual(before, eventUniform(9, "incident", "Monday", 4));
  for (const method of ["lhs", "stratified"]) {
    const values = uniforms(method, 16, 0, 42);
    assert.equal(new Set(values.map(u => Math.floor(u * 16))).size, 16);
  }
  const spec = { ...input, sampling: { ...input.sampling, inner: 3 }, factors: { z: normal, w: { ...normal, uncertainty: "aleatory" } },
    mixture: [{ id: "large", weight: 2, config: { size: 20 } }, { id: "small", weight: 1, config: { size: 10 } }],
    stress: [{ id: "rare", seed: 11, config: { z: 1e5, w: 0, size: 1 } }] };
  const [a, b] = scenarios(forecastDesign(spec), 0);
  assert.equal(a.arms[0].config.z, b.arms[0].config.z);
  assert.equal(a.stratum, b.stratum);
  assert.notEqual(a.arms[0].config.w, b.arms[0].config.w);
  const r = await forecast(spec, model(({ z, w, size }) => z + w + size), options);
  assert.equal(r.forecasts.v[0].n, 12);
  near(r.forecasts.v[0].mean, 16.67, .5);
  assert.equal(r.stress[0].path.v[0], 100001);
  assert.throws(() => forecastDesign({ ...spec, correlation: [[1, .1], [.1, 1]] }), /level/);
  const repeated = async inner => (await forecast({ ...input, sampling: { ...input.sampling, points: 1, inner } },
    model(({ z }) => z), options)).forecasts.v[0];
  const single = await repeated(1), nested = await repeated(8);
  near(nested.variance, single.variance);
  near(nested.se, single.se);
});

test("bounded precision looks, path restrictions, queue oracle and proper scores", async () => {
  const values = [0, 1, 3, 1, 0];
  for (const [op, expected] of Object.entries({ terminal: 0, sum: 5, min: 0, max: 3, duration: 3, time: 2, crossing: 1, recovery: 3 }))
    assert.equal(measure(values, { op, threshold: 1 }, 5), expected);
  assert.equal(measure([0, 0], { op: "time", threshold: 1 }, 2), 2);
  const spec = { ...input, sampling: { ...input.sampling, looks: [2, 8, 12],
    precision: { outcome: "v", range: [0, 1], halfWidth: .6 } } };
  const r = await forecast(spec, model(() => .5), options);
  assert.equal(r.blocks.length, 8);
  assert.equal(r.stop, "precision");
  await assert.rejects(forecast(spec, model(() => 2), options), /bounds/);
  const q = await forecast({ ...input, factors: { z: { kind: "empirical", values: Array.from({ length: 16 }, (_, i) => i),
    uncertainty: "aleatory" } }, sensitivities: [greek("delta", "a", { steps: [1] }), greek("gamma", "a", { steps: [1] })] },
  model(({ z, a }) => queue(a, [z % 4, z >> 2])), options);
  near(q.forecasts.v[0].mean, .375);
  near(q.greeks.find(g => g.kind === "delta").estimate, -.6875);
  near(q.greeks.find(g => g.kind === "gamma").estimate, .625);
  assert.deepEqual(scores([0, 2], 1, 1), { error: 0, crps: .5, brier: .25, coverage: 1 });
});

test("study worker count, checkpoint cancellation, shard merge, reuse and guardrails", async () => {
  const spec = { ...input, study: "dummy", arm: "Two reviews per day", factors: {},
    sampling: { ...input.sampling, blocks: 4, points: 1 }, controls: { capacity: { value: 2, min: 1, max: 3, integer: true } },
    outcomes: { v: { metric: "waiting", direction: "min", op: "terminal" } }, reference: { capacity: 1 },
    sensitivities: [greek("delta", "capacity", { steps: [1] })] };
  const evaluate = await studyEvaluator(spec, run);
  const one = await forecast(spec, evaluate, options);
  const checkpoints = [];
  const controller = new AbortController();
  await assert.rejects(forecast(spec, evaluate, { ...options, jobs: 2, signal: controller.signal,
    checkpoint(s) { checkpoints.push(structuredClone(s)); controller.abort(); } }), /abort/i);
  const [saved] = checkpoints;
  assert.equal(saved.blocks.length, 2);
  assert.deepEqual(await forecast(spec, evaluate, { ...options, jobs: 2, resume: [saved] }), one);
  const parts = [];
  for (const index of [1, 0]) parts.push(await execute(spec, evaluate, { ...options, shard: { index, count: 2 } }));
  const noRun = await studyEvaluator(spec, () => assert.fail("Recomputed"));
  assert.deepEqual(await forecast(spec, noRun, { ...options, resume: parts }), one);
  await assert.rejects(forecast(spec, evaluate, { ...options, resume: [saved, saved] }), /duplicate/);
  await assert.rejects(forecast(spec, evaluate, { source: "other", resume: [saved] }), /Incompatible/);
  saved.blocks[0].rows[0].arms[0].path.v.pop();
  await assert.rejects(forecast(spec, evaluate, { ...options, resume: [saved] }), /trajectory/);
});

test("v1 study archives regenerate every matched input and refit without worker execution", async () => {
  for (const [name, spec] of Object.entries(examples)) {
    const file = new URL(`../spec/empirical/forecast/v1/${name}.json`, import.meta.url);
    const { optimization, ...archive } = JSON.parse(readFileSync(file, "utf8"));
    const evaluate = await studyEvaluator(spec, () => assert.fail("Unexpected simulation on archive reuse"));
    const report = await forecast(spec, evaluate, { source: archive.identity.source, resume: [archive], jobs: 3 });
    assert.deepEqual(JSON.parse(JSON.stringify(report)), archive);
    if (optimization) assert.equal(optimization.source, archive.identity.source);
  }
});

test("local proposals face independent full trials, chance constraints and held-out rejection", async () => {
  const spec = { ...input, sampling: { ...input.sampling, points: 1 },
    sensitivities: [greek("delta", "a")], optimization: { outcome: "v", proposals: 2, maxTrials: 60, replications: 4, downside: .25 },
    outcomes: { ...input.outcomes, cost: { metric: "cost", op: "terminal", direction: "min", unacceptable: 2 } },
    constraints: [{ outcome: "cost", maxProbability: 0 }] };
  const evaluate = ({ config: { a }, steps }) => Array.from({ length: steps }, () => ({ v: a, cost: a }));
  const pilot = await forecast(spec, evaluate, options);
  const seen = new Set(pilot.blocks.map(b => b.rows[0].seeds.exogenous));
  const archive = await optimizeForecast(pilot, trial => {
    assert.ok(!seen.has(trial.seeds.exogenous));
    return evaluate(trial);
  }, options);
  assert.equal(archive.proposal.diff[0].after.a, 1.75);
  assert.equal(archive.survives, false);
  assert.equal(archive.safe, true);
});

test("analytical benchmark measures finite-sample coverage, convergence and reduced noise", () => {
  const { row, full, coverage, varianceRatio } = benchmark(8, 2048);
  near(row.estimate, 1, 4 * row.se);
  near(full.estimate, 1, 4 * full.se);
  assert.ok(varianceRatio > 1 && row.bumpBytes < full.bumpBytes);
  assert.ok(coverage.every(c => c.coverage > .85 && c.coverage < 1 && Math.abs(c.bias) < .1));
  near(coverage[0].se / coverage[2].se, 4, .3);
});
