import assert from "node:assert/strict";
import test from "node:test";
import { scenario } from "../public/cracktro/studies/monday-morning-model.js";
import recipe from "../public/cracktro/studies/monday-morning.json" with { type: "json" };
import { runTrials } from "../scripts/study.mjs";
import { weekendPortfolio } from "../src/engine/enterprise-example.js";
import { createPortfolio } from "../src/engine/portfolio.js";
import { random } from "../src/engine/util.js";

const url = new URL("../public/cracktro/studies/monday-morning.json", import.meta.url);
const input = policy => scenario(42, policy, { weekendPortfolio, random });

test("Monday policies preserve assigned population, budgets, demand and seeded fault inputs", () => {
  const demand = config => config.work.filter(w => !w.incident).map(({ id, at, repo, effort, files, reviewers }) =>
    ({ id, at, repo, effort, files, reviewers }));
  const reference = input("continuous");
  for (const { policy } of Object.values(recipe.arms)) {
    const config = input(policy);
    assert.deepEqual(config.actors.map(a => a.id), reference.actors.map(a => a.id));
    assert.deepEqual(config.organizations, reference.organizations);
    assert.deepEqual(demand(config), demand(reference));
  }
  assert.deepEqual(input("incident").work, input("rest").work);
});

test("worker matches the playable Monday cutoff and counts approval only after service", async () => {
  const design = { ...recipe, steps: 65, seeds: [42], arms: { rest: recipe.arms["Compensatory rest"] } };
  const [{ state }] = await runTrials(design, url, 1);
  const world = createPortfolio(weekendPortfolio());
  world.run(65);
  const monday = world.snapshot();
  assert.deepEqual(state.mondays, [monday.work.filter(w => w.phase === "review").length]);
  assert.equal(state.queued, monday.work.filter(w => w.phase === "queued").length);
  assert.equal(state.credits, monday.pools[0].spent);
  assert.equal(state.due, monday.actors.find(a => a.id === "sam").compensatoryDue);
  assert.equal(state.reviews, 0);
  const [after] = await runTrials({ ...design, steps: 100, batchSteps: 25 }, url, 1);
  assert.ok(after.state.elapsed > after.state.working && after.state.working >= after.state.reviews);
  assert.equal(after.state.recovery, state.due);
});

test("measured weeks exclude warm-up while retaining holiday carryover and gated builds", async () => {
  const arms = { base: recipe.arms.Continuous, holiday: recipe.arms.Holiday, screen: recipe.arms["Preliminary screen"] };
  const [base, holiday, screen] = (await runTrials({ ...recipe, seeds: [42], arms }, url, 2)).map(row => row.state);
  assert.equal(base.mondays.length, 10);
  assert.equal(base.credits, 10 * 27);
  assert.ok(Math.max(...holiday.mondays) > Math.max(...base.mondays));
  assert.ok(holiday.elapsed > base.elapsed);
  assert.ok(base.escaped > 0 && screen.escaped === 0 && screen.failed > base.failed);
});
