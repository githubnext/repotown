import assert from "node:assert/strict";
import { test } from "node:test";
import { algorithms, createPolicy } from "../src/engine/online-policy.js";
import { createProduction, restoreProduction } from "../src/engine/production.js";
import { design, optimize } from "../public/optimization.js";
import { benchmarkGrader, benchmarks, replayCase } from "../public/optimization-benchmarks.js";
import { diagnostics } from "../public/optimization-online.js";
import { run } from "../scripts/study.mjs";
import director from "../spec/empirical/optimization/v1/robust-director.json" with { type: "json" };
import rollout from "../spec/empirical/optimization/v1/robust-rollout.json" with { type: "json" };

const choose = (p, at, x = 1) => p.decide(at, [1, x], ["a", "b"], "a");

for (const algorithm of algorithms) test(`${algorithm}: delayed, out-of-order rewards survive JSON restore and reset`, () => {
  const options = { algorithm, seed: 17, window: 2, budget: 1 };
  const p = createPolicy(options);
  const first = choose(p, 1);
  choose(p, 2, -1);
  p.feedback(1, 3, .25);
  const restored = createPolicy(options, JSON.parse(JSON.stringify(p.save())));
  for (const policy of [p, restored]) {
    policy.feedback(0, 4, 1);
    assert.throws(() => policy.feedback(0, 5, 0), /duplicate/);
    assert.throws(() => choose(policy, 3), /observation/);
    for (let at = 5; at < 12; at++) {
      const d = choose(policy, at);
      assert.ok(d.probabilities[d.eligible.indexOf(d.action)] > 0);
      assert.ok(Math.abs(d.probabilities.reduce((a,b) => a+b) - 1) < 1e-12);
      policy.feedback(d.id, at + 1, .75);
    }
    const { trace, samples } = policy.save();
    assert.deepEqual(samples.map(s => s.reward), [.75, .75]);
    assert.ok(trace.filter(d => d.explored).length <= 1);
    assert.equal(trace[0].reward, 1);
    assert.equal(trace[1].reward, .25);
  }
  assert.deepEqual(restored.save(), p.save());
  p.reset();
  assert.deepEqual(choose(p, 1), first);
});

test("ridge predictions depend on context; frozen and abstained rewards cannot train", () => {
  const prior = [{ action: "a", context: [1, 1], reward: 1 }, { action: "b", context: [1, -1], reward: 1 }];
  const p = createPolicy({ algorithm: "linear", seed: 3, frozen: true, prior });
  assert.equal(choose(p, 1).action, "a");
  p.feedback(0, 2, 0);
  assert.equal(choose(p, 2, -1).action, "b");
  assert.deepEqual(p.save().samples, prior);
  const q = createPolicy({ algorithm: "epsilon", seed: 3, epsilon: .2 });
  const hold = q.decide(0, [1, 0], ["continue"], "continue");
  assert.ok(hold.abstained);
  q.feedback(hold.id, 1, 1);
  assert.deepEqual(q.save().samples, []);
  assert.deepEqual(choose(q, 2).probabilities, [.9, .1]);
  assert.throws(() => q.decide(3, [1, 0], ["a"], "b"), /observation/);
});

test("release choices replay without replacing an in-flight stage or allowing incompatible rollback", () => {
  const start = compatible => createProduction({ seed: "online", roster: ["pip"],
    initial: { id: "base", size: 0, quality: 1, debt: 0 }, config: { rollout: { compatible } } });
  const p = start(true), choice = { stages: [.1], window: 2, rollbackRate: .05 };
  assert.throws(() => start(false).configureRelease(choice), /release policy/);
  p.configureRelease(choice);
  p.request({ id: "new", size: 1, quality: 1, debt: 0 });
  p.step();
  assert.throws(() => p.configureRelease(choice), /release policy/);
  assert.deepEqual(restoreProduction(p.save()).snapshot(), p.snapshot());
});

test("proxy regret compares whole trajectories; missing samples and unresolved losses stay censored", () => {
  const trace = [.5, .1, .8, .7, .2].map(reward => ({ reward, action: "a", update: {} }));
  const controls = [[1, 0, .6, .6, .2], [0, 1, .6, .6, .2]].map(xs => xs.map(reward => ({ reward })));
  const g = diagnostics(trace, controls, 2);
  assert.ok(Math.abs(g.regret - .1) < 1e-12);
  assert.equal(g.recovery, 1);
  assert.equal(g.adaptation, 2);
  const censored = diagnostics([...trace, { action: "b" }], controls, 5);
  assert.equal(censored.recovery, null);
  assert.equal(censored.adaptation, null);
  assert.equal(censored.matched, 5);
});

for (const [name, archive] of Object.entries({ director, rollout })) {
  test(`${name}: worker decisions use the historical controls, separate priors and replay exactly`, async () => {
    const spec = structuredClone(benchmarks.get(`online-${name}`));
    for (const panel of Object.values(spec.panels)) {
      panel.replications = 2;
      panel.populations = panel.populations.slice(0, 1);
      panel.scenarios = panel.scenarios.slice(-1);
    }
    const real = benchmarkGrader(run);
    const options = { source: "test", jobs: 2 };
    let saved;
    const result = await optimize(spec, real, { ...options, checkpoint: state => { saved = structuredClone(state); } });
    assert.equal(result.trials.length, design(spec).trials);
    const { vectors, proposal, trials } = result;
    for (const [i, key] of ["reference", "global"].entries()) {
      const old = archive.vectors[archive.proposal.frozen[key].otherwise].parameters;
      assert.deepEqual(vectors[name === "director" ? i + 1 : 1].parameters.settings, old);
    }
    const prior = vectors[proposal.frozen].parameters.online.prior;
    assert.deepEqual(prior, vectors[proposal.online].parameters.online.prior);
    const training = trials.filter(t => t.split === "development" && t.id).flatMap(t => t.metrics.policyTrace);
    assert.deepEqual(prior, training.filter(d => d.update?.learned).sort((a,b) => a.update.at - b.update.at)
      .map(({ action, context, reward }) => ({ action, context, reward })));
    for (const { id, metrics } of trials.filter(t => t.split !== "development")) {
      assert.equal(metrics.policyTrace.some(d => d.update?.learned), id === proposal.online);
      assert.ok(metrics.policyTrace.every(d => !d.update || d.update.at > d.at));
    }
    const resumed = await optimize(spec, () => assert.fail("repeated worker"), { ...options, jobs: 1, resume: saved });
    assert.deepEqual(resumed, result);
    await replayCase(result, trials.length - 1, real);
    trials.at(-1).metrics.policyTrace[0].action = "altered";
    await assert.rejects(replayCase(result, trials.length - 1, real), /diverged on policy trace/);
  });
}
