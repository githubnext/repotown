import assert from "node:assert/strict";
import { test } from "node:test";
import RepoTown from "../public/engine/city.js";
import { dashboard, resolveStudy } from "../public/studies.js";
import recipe from "../public/cracktro/studies/fragile-ecosystem.json" with { type: "json" };
import { advanceDay, bindTrial, createTrial, observation, scenario } from "../public/cracktro/studies/fragile-town.js";
import { ecosystemReport, ecosystemRuns } from "../scripts/fragile-ecosystem.mjs";
import { runTrials } from "../scripts/study.mjs";

test("a release, a failed check and downstream recovery occur at distinct checkpoints", () => {
  const trial = createTrial(7, { policy: "automated" });
  advanceDay(trial, 1);
  const first = observation(trial, true);
  const { now, history } = JSON.parse(first.view);
  assert.equal(now, 1440);
  assert(history.some(e => e.type === "published" && e.name === "pkg-0" && e.at === 60));
  assert(first.opened > 0 && first.merged === 0);
  advanceDay(trial, 2);
  const second = observation(trial);
  assert(second.failed > 0 && second.incidents > 0 && second.recovered === 0);
  for (let day = 3; day <= 14; day++) advanceDay(trial, day);
  assert(observation(trial).recovered > 0);
  const pinned = createTrial(7, { policy: "pinned" });
  for (let day = 1; day <= 14; day++) advanceDay(pinned, day);
  const stalled = observation(pinned);
  assert.equal(stalled.workload, first.workload);
  assert(stalled.exposureMinutes > 0 && stalled.merged === 0 && stalled.lag > 0);
});

test("matched shocks have distinct causes and upstream capacity changes time to repair", () => {
  const arms = { Automated: recipe.arms.Automated, ...recipe.sensitivityArms };
  const outcomes = Object.fromEntries(Object.entries(arms).map(([arm, config]) => {
    const trial = createTrial(7, config);
    for (let day = 1; day <= 8; day++) advanceDay(trial, day);
    const { history } = trial.view();
    const failure = history.find(e => e.type === "failed" && e.name === "pkg-0");
    const repair = history.find(e => e.type === "published" && e.name === "pkg-0" && e.version === "1.0.2");
    const direct = history.some(e => e.type === "failed" && e.name === "pkg-0" && e.depth === 1);
    return [arm, { workload: trial.fingerprint, failure: failure?.reason, direct, repair: repair?.at }];
  }));
  assert.equal(new Set(Object.values(outcomes).map(o => o.workload)).size, 1);
  assert.equal(outcomes["No bad release"].failure, undefined);
  assert.equal(outcomes.Automated.failure, "requires api");
  assert.equal(outcomes["Behavioral defect"].failure, "behavior");
  assert.equal(outcomes["Maintainer departure"].repair, undefined);
  assert.equal(outcomes["Critical abandonment"].repair, undefined);
  assert.equal(outcomes["Exact declarations"].direct, false);
  assert.equal(outcomes["Exact declarations"].failure, "requires api"); // Published transitives still float.
  assert.equal(outcomes["Compatible declarations"].direct, true);
  assert(outcomes["Upstream investment"].repair < outcomes.Automated.repair);
  assert(outcomes.Automated.repair < outcomes["Lean upstream"].repair);
});

test("shared workers reproduce the daily replay and paired inference rejects damaged panels", async () => {
  const study = await resolveStudy({ id: "small", template: "fragile-ecosystem",
    arms: ["Manual", "Automated", "Grouped"], seeds: [7, 19], steps: 4 });
  const { design, url } = study;
  const rows = await runTrials(design, url, 2);
  assert.deepEqual(rows, await runTrials(design, url, 1));
  dashboard(study, rows);
  const graph = scenario(7, design.arms.Automated);
  const world = RepoTown.createWorld({ name: graph.repositories[0].name, host: false },
    { game: "town", seed: 7, simulation: { ecosystem: graph } });
  const trial = bindTrial(world.ecosystem, graph);
  for (let day = 1; day <= design.steps; day++) advanceDay(trial, day);
  assert.deepEqual(world.errors, []);
  assert.deepEqual(rows[2].state, observation(trial));
  const { runs } = ecosystemRuns(rows.toReversed(), design);
  assert.deepEqual(runs.Automated.map(row => row.seed), ["7", "19"]);
  const { comparisons } = ecosystemReport(runs);
  const grouped = runs.Grouped.map(({ metrics }, i) => metrics.peakOpen - runs.Automated[i].metrics.peakOpen);
  assert.ok(grouped.some(delta => delta < 0));
  assert.equal(comparisons.Grouped.differences.peakOpen.delta, (grouped[0] + grouped[1]) / 2);
  const incidents = comparisons.Automated.differences.incidents;
  const deltas = runs.Automated.map(({ metrics }, i) => metrics.incidents - runs.Manual[i].metrics.incidents);
  assert.equal(incidents.delta, (deltas[0] + deltas[1]) / 2);
  assert.deepEqual(incidents.ci95, [Math.min(...deltas), Math.max(...deltas)]);
  assert.throws(() => ecosystemRuns(rows.slice(1), design), /Missing trial/);
  assert.throws(() => ecosystemRuns([...rows, rows[0]], design), /Duplicate trial/);
  rows[0].state.workload++;
  assert.throws(() => ecosystemRuns(rows, design), /Unmatched workload/);
});
