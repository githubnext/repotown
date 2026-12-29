import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import evidence from "../public/research/evidence.json" with { type: "json" };
import benchmark from "../spec/empirical/research-benchmark.json" with { type: "json" };
import { condition, information, regression, simultaneous } from "../public/research/information.js";
import { defaults, plan, protocol, screens, strategies } from "../public/research/design.js";
import { designs, enterpriseGrader, forecastManifest, policies } from "../public/research/enterprise.js";
import { research } from "../public/research/campaign.js";
import { digest } from "../scripts/empirical/enterprise-validation.mjs";
import { confirm } from "../scripts/empirical/research.mjs";
import { workerRevision } from "../scripts/empirical/research-evidence.mjs";
import { run } from "../scripts/study.mjs";

const source = "research-test";
const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-10, `${x} != ${y}`);
const observation = signal => ({ signal, win: signal, delta: signal ? 3 : -1, rare: 0, wait: 1, queue: 2, utilization: .4 });
const grade = (_parameters, cell) => observation(cell.replicate % 2);

test("binary channel: one bit, partial information, decision switching, uninformative and costly data", () => {
  const prior = { weights: [.5, .5], families: ["a", "b"], parameter: [0, 2], prediction: [1, 3],
    utilities: [[1, 0], [0, 1]], likelihood: [0, 1] };
  const perfect = information(prior);
  for (const k of ["information", "discrimination", "parameterReduction", "predictiveReduction"]) close(perfect[k], 1);
  for (const k of ["evpi", "parameterEVPPI", "modelEVPPI", "evsi"]) close(perfect[k], .5);
  const noisy = information({ ...prior, families: ["a", "a"], likelihood: [.25, .75], cost: .3 });
  close(noisy.information, .18872187554086717);
  close(noisy.evsi, .25);
  close(noisy.expectedRegret, .25);
  close(noisy.net, -.05);
  close(noisy.modelEVPPI, 0);
  const unrelated = information({ ...prior, likelihood: [.5, .5] });
  close(unrelated.information, 0);
  close(unrelated.evsi, 0);
  close(information({ ...prior, utilities: [[1, 1], [0, .5]] }).evpi, 0);
  assert.throws(() => information({ ...prior, weights: [1, 1] }), /Invalid/);
  assert.throws(() => condition([1], [0], true), /support/);
});

test("matched response archive is reproducible; a withheld configuration validates the screen", async () => {
  const { body } = evidence;
  assert.equal(digest(body), evidence.fingerprint);
  assert.equal(body.implementation, workerRevision());
  assert.equal(body.manifest, digest([designs, forecastManifest, policies]));
  const evaluate = await enterpriseGrader(run);
  const actual = await evaluate({ design: designs[0], world: body.prior.worlds[0].config }, body.seeds[0]);
  assert.deepEqual(actual, body.responses[0].samples[0][0]);
  const predict = regression([{ x: [1, 2], y: 1 }, { x: [1, 3], y: 0 }]);
  assert.ok(predict([1, 10]).extrapolation && !predict([1, 2.5]).extrapolation);
  assert.ok(predict([1, 10]).sd > predict([1, 2.5]).sd);
  const model = screens(body);
  assert.ok(model.surrogate.rmse > 0 && model.surrogate.rmse < .25);
  assert.ok(model.queue.bias > 0 && model.queue.se > 0);
  assert.ok(model.surrogate.stress.extrapolation);
  assert.notEqual(body.fidelity.reduced.bias, 0);
});

test("matched benchmark conserves the common cap and exposes both wins and losses against simple designs", () => {
  assert.equal(benchmark.evidence, evidence.fingerprint);
  const cases = new Map();
  for (const r of benchmark.rows) {
    const key = `${r.seed}:${r.world}`;
    if (!cases.has(key)) cases.set(key, new Set());
    const methods = cases.get(key);
    assert.ok(!methods.has(r.strategy));
    methods.add(r.strategy);
    const charges = r.selection.reduce((cost, id) => cost + designs.find(d => d.id === id).cost, r.overhead);
    assert.equal(charges, r.cost);
    assert.equal(r.cost + r.remaining, benchmark.budget);
    assert.ok(r.remaining >= 0);
  }
  for (const methods of cases.values()) assert.deepEqual(methods, new Set(strategies));
  for (const strategy of ["random", "lhs", "factorial"]) {
    const fixed = benchmark.rows.filter(r => r.strategy === strategy);
    for (const row of fixed) assert.deepEqual(row.selection, fixed.find(r => r.seed === row.seed).selection);
  }
  const efficiency = strategy => {
    const rows = benchmark.rows.filter(r => r.strategy === strategy);
    return rows.reduce((s, r) => s + r.bits / r.hours, 0) / rows.length;
  };
  assert.ok(efficiency("information") > Math.max(efficiency("random"), efficiency("lhs")));
  assert.ok(efficiency("uncertainty") < efficiency("factorial"));
});

test("frozen decisions ignore protected outcomes, respond to new discoveries and retain negative results", async () => {
  const first = plan(evidence, defaults, []);
  const altered = structuredClone(evidence);
  altered.body.exercise = [];
  assert.deepEqual(plan(altered, defaults, []), first);
  const a = await research(evidence, { batch: 1, compute: 64 }, () => observation(0), { source });
  const b = await research(evidence, { batch: 1, compute: 64 }, () => observation(1), { source });
  assert.notDeepEqual(a.state.posterior, b.state.posterior);
  assert.notEqual(a.state.recommendation, b.state.recommendation);
  assert.equal(a.history[0].completed[0].finding, "negative or null");
  assert.ok(a.history.every(r => r.manifest.alternatives.length && r.manifest.selected.every(s => s.design.cost)));
  assert.ok(first.efficient.some(p => p.ids.length === 2 && p.evsi <= first.rows[0].score.evpi + 1e-10));
  assert.throws(() => protocol({ authorized: true }), /not supported/);
  await assert.rejects(research(evidence, {}, grade, { source, choices: ["pilot"] }), /Ineligible/);
});

test("interruption inside a frozen batch resumes without sampling completed pairs again", async () => {
  const controller = new AbortController();
  const snapshots = [];
  let calls = 0;
  const evaluate = (p, cell) => { calls++; return grade(p, cell); };
  await assert.rejects(research(evidence, {}, evaluate, { source, signal: controller.signal, checkpoint(data) {
    snapshots.push(structuredClone(data));
    if (data.cache.length) controller.abort();
  } }), { name: "AbortError" });
  const resume = snapshots.at(-1);
  assert.equal(resume.pending.selected.length, 2);
  assert.equal(resume.cache.length, 1);
  const replay = await research(evidence, {}, evaluate, { source, resume });
  assert.equal(calls, replay.state.multiplicity);
  assert.deepEqual(replay, await research(evidence, {}, grade, { source, jobs: 2 }));
  await assert.rejects(research(evidence, { seed: 0 }, grade, { source, resume }), /Incompatible/);
  resume.pending.selected.reverse();
  await assert.rejects(research(evidence, {}, grade, { source, resume }), /Changed frozen/);
});

test("all acquisition strategies conserve paired cost, protect empirical resources, and can decline further work", async () => {
  for (const strategy of strategies) {
    const { state, history } = await research(evidence, { strategy, compute: 65, empirical: 3 }, grade, { source });
    const cost = history.reduce((n, b) => n + b.overhead + b.manifest.selected.reduce((s, e) => s + e.design.cost, 0), 0);
    assert.equal(cost + state.remaining.compute, 65);
    assert.ok(cost <= 65 && state.costs.acquisition > 0);
    assert.equal(state.remaining.empirical, 3);
    assert.equal(new Set(history.flatMap(b => b.completed.map(r => r.seed))).size, state.multiplicity);
  }
  const stopped = await research(evidence, { strategy: "decision", utilityCost: 1 }, assert.fail, { source });
  assert.match(stopped.stop, /not worthwhile/);
  assert.equal(stopped.state.costs.simulation, 0);
  assert.throws(() => protocol({ compute: 30, confirmation: 1 }), /budget/);
});

test("extra acquisition draws refine future scores, never count as discovery or leak into earlier decisions", async () => {
  const report = await research(evidence, { refinements: 1 }, grade, { source });
  const first = report.history[0];
  const { id, cost } = first.manifest.refinement;
  assert.equal(first.refinement.samples.length, evidence.body.prior.worlds.length);
  assert.equal(report.state.costs.acquisition, report.history.length * report.overhead + cost);
  assert.equal(report.state.multiplicity, report.history.flatMap(b => b.completed).length);
  const initial = first.manifest.selected.find(r => r.id === id);
  assert.notDeepEqual(initial.score.likelihood, report.rows.find(r => r.id === id).score.likelihood);
  const limited = await research(evidence, { questions: ["rank"], stopOnDecision: true, threshold: .2, minInformation: 0,
    maxLooks: 64, compute: 4000, batch: 1, precision: .01 }, () => observation(1), { source });
  assert.match(limited.stop, /decision bound/);
  assert.ok(limited.history.every(b => b.manifest.selected.every(r => r.design.question === "rank")));
  assert.ok(limited.state.remaining.compute > 0);
});

test("simultaneous bounds cover all looks; independent replication is reserved once even after a null", async t => {
  const interval = simultaneous(Array(100).fill(0), 100);
  close(interval.upper, Math.sqrt(Math.log(4000) / 200));
  assert.throws(() => simultaneous([2], 1), /binary/);
  const report = await research(evidence, { confirmation: 2, compute: 96 }, grade, { source });
  const dir = mkdtempSync(join(tmpdir(), "repotown-confirm-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const receipt = await confirm(report, grade, dir, {});
  assert.equal(receipt.cost, report.state.costs.reserved);
  assert.equal(receipt.status, "inconclusive or contradicted");
  assert.equal(receipt.deployment, "abstain");
  const used = report.history.flatMap(b => b.completed.map(r => r.seed));
  const independent = Object.values(receipt.registration.cells).flat().map(c => c.environmentSeed);
  assert.ok(independent.every(seed => !used.includes(seed)));
  await assert.rejects(confirm(report, assert.fail, dir, {}), { code: "EEXIST" });
});
