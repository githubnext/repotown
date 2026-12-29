import assert from "node:assert/strict";
import test from "node:test";
import { architecture, pairedContrasts, simulate, summarize } from "../scripts/coordination-tax.mjs";
import { runTrials } from "../scripts/study.mjs";
import { random } from "../src/engine/util.js";
import { assign, population } from "../public/cracktro/studies/coordination-tax-model.js";
import recipe from "../public/cracktro/studies/coordination-tax.json" with { type: "json" };

const url = new URL("../public/cracktro/studies/coordination-tax.json", import.meta.url);

test("architecture probes keep the same workload while observing physical dependency edges", async () => {
  const { pairs } = await architecture("development");
  for (const { seed, states } of pairs) {
    const size = population(seed, random).work.length;
    for (const state of Object.values(states))
      assert.equal(state.repositories.reduce((n, repo) => n + repo.demand, 0), size);
    assert.equal(states.fixed.moved, 0);
    assert.ok(states.team.home > states.fixed.home);
    assert.ok(states.dependencies.crossings < states.fixed.crossings);
  }
});

test("repository consolidation preserves logical demand and shared resources induce one paired observation per seed", () => {
  const { pairs, effects } = pairedContrasts("development");
  assert.equal(pairs.length, recipe.seeds.length);
  for (const { states } of pairs) {
    const demand = state => state.repositories.map(r => r.completed + r.unfinished);
    assert.deepEqual(demand(states.pool), demand(states.monorepo));
    assert.deepEqual(demand(states.growth), demand(states.restructure));
    assert.deepEqual(demand(states.growth), demand(states.hire));
    assert.deepEqual(demand(states.hire), demand(states.train));
    assert.deepEqual(demand(states.local), demand(states.unattended));
    assert.deepEqual(demand(states.unattended), demand(states.operated));
    assert.deepEqual(demand(states.operated), demand(states.backups));
    assert.ok(states.monorepo.switches === 0);
  }
  assert.ok(pairs.some(({ states }) => states.operated.spent !== states.unattended.spent));
  assert.ok(pairs.some(({ states }) => states.backups.completed !== states.operated.completed));
  for (const result of Object.values(effects)) assert.ok(result.value.ci95.every(Number.isFinite));
});

test("arms change eligibility and policy, not people, tasks, initial authors or dependencies", () => {
  const initial = population(7, random);
  for (const options of Object.values(recipe.arms)) {
    const config = assign(population(7, random), options);
    assert.deepEqual(config.actors.map(({ strategy, focus, allocation, ...a }) => a), initial.actors);
    assert.deepEqual(config.work.map(({ candidates, reviewers, workflow, ...w }) => w), initial.work);
    assert.deepEqual(config.objectives, initial.objectives);
  }
  assert(!recipe.holdout.seeds.some(seed => recipe.seeds.includes(seed)));
  for (const structure of recipe.holdout.structures) {
    const other = population(7, random, structure);
    const demand = p => p.work.map(({ needs, ...w }) => w);
    assert.deepEqual(demand(other), demand(initial));
    assert.notDeepEqual(other.work, initial.work);
  }
});

test("worker replay matches direct scheduling, including app costs and failed work", async () => {
  const arms = Object.fromEntries(["Dedicated teams", "Shared pool", "Automated routine work"].map(k => [k, recipe.arms[k]]));
  const design = { ...recipe, arms, seeds: [7] };
  const parallel = await runTrials(design, url, 2);
  const serial = await runTrials(design, url, 1);
  assert.deepEqual(parallel, serial);
  const rows = simulate("development");
  for (const { arm, seed, state } of parallel) {
    assert.deepEqual(state, rows.find(r => r.arm === arm && r.seed === seed).state);
    assert.equal(state.completed + state.unfinished, population(seed, random).work.length);
    assert.equal(state.wait, state.repositories.reduce((n, r) => n + r.queue, 0));
  }
  assert(parallel[1].state.lost > 0);
  assert(parallel[2].state.credits > 0 && parallel[2].state.appSlots > 0);
  assert(parallel[2].state.failed > 0 && parallel[2].state.failed <= parallel[2].state.unfinished);
});

test("paired organization bootstrap rejects damaged panels and restores seed order", () => {
  const rows = simulate("freeSwitching");
  assert(rows.every(r => r.state.lost === 0));
  assert.throws(() => summarize("freeSwitching", rows.slice(1)), /Missing/);
  assert.throws(() => summarize("freeSwitching", [...rows, rows[0]]), /Duplicate/);
  assert.throws(() => summarize("development", rows), /Unexpected/);
  const report = summarize("freeSwitching", rows);
  assert.deepEqual(report, summarize("freeSwitching", rows.reverse()));
  assert.deepEqual(report["Dedicated teams"].effects.value.ci95, [0, 0]);
  assert.equal(report["Shared pool"].organizations, recipe.seeds.length);
  assert.equal(report["Shared pool"].distribution.unfinished.max,
    Math.max(...rows.filter(r => r.arm === "Shared pool").flatMap(r => r.state.repositories.map(repo => repo.unfinished))));
});
