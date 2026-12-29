import assert from "node:assert/strict";
import { test } from "node:test";
import { forecastDesign } from "../public/forecast/design.js";
import { scenarios } from "../public/forecast/engine.js";
import { studyEvaluator } from "../public/forecast/study.js";
import { design } from "../public/optimization.js";
import { benchmarkGrader } from "../public/optimization-benchmarks.js";
import { fitLearning, learningTargets } from "../scripts/empirical/learning-calibration.mjs";
import { learningExample as panel } from "../scripts/empirical/learning-example.mjs";
import { run } from "../scripts/study.mjs";
import projection from "../spec/empirical/learning-forecast.json" with { type: "json" };
import search from "../spec/empirical/learning-optimization.json" with { type: "json" };

test("offline evidence separates elapsed diagnosis, investigation labor, actual reuse and case mix", () => {
  const p = panel();
  const { targets, confounding, selection } = learningTargets(p, p.training);
  assert.deepEqual(targets, { firstDiagnosis: 40, subsequentDiagnosis: 37, investigations: 3,
    investigationHours: 9.5, duplicateHours: 1.5, applications: 1, transfers: 1,
    incorrect: 0, validatedApplications: 1, repairEffort: 5 });
  assert.equal(selection.repeatShare, 2 / 3);
  assert.deepEqual(confounding, { naiveHours: -3, matchedHours: -26, matched: 2, unmatched: 1 });
  assert(!JSON.stringify(targets).includes(p.training.repositories[0]));
  p.diagnoses[1].source = p.diagnoses[2].id;
  assert.throws(() => learningTargets(p, p.training), /future source/);
});

test("an unseen diagnosis remains censored; incomplete coverage cannot imply zero reuse", () => {
  const p = panel();
  p.diagnoses[2].observedAt = p.training.end;
  const cutoff = learningTargets(p, p.training);
  assert.equal(cutoff.timeToDiagnosis.censored, 1);
  assert(cutoff.timeToDiagnosis.tail > 0);
  assert.equal(cutoff.selection.diagnosed, 2);
  assert(!("applications" in cutoff.targets));
  p.store.coverage = [];
  assert.deepEqual(learningTargets(p, p.training).targets, { repairEffort: 5 });
  assert.throws(() => fitLearning(p), /coverage/);
});

test("compare observed patches and hold maintainer assignment fixed without exposing identities", () => {
  const p = panel();
  for (const [i, d] of p.diagnoses.entries()) Object.assign(d, {
    maintainer: i === 1 ? "second" : "first", workerRelease: i === 1 ? null : "version-A",
    edits: ["common", `edit-${i}`],
  });
  const { targets, checks } = learningTargets(p, p.training);
  assert.equal(targets.workerVersions, 1);
  assert.equal(targets.concentration, 5 / 9);
  assert.equal(checks.transferHours, 136);
  assert.equal(checks.editSimilarity, 1 / 3);
  assert.equal(checks.sameMaintainer.matchedHours, -26);
  assert(!JSON.stringify(checks).includes("version-A"));
  p.diagnoses[0].observedAt = 181;
  assert.throws(() => learningTargets(p, p.training), /future source/);
});

test("a pre-existing open investigation enters late; missing evidence is not independent reinvestigation", () => {
  const p = panel();
  const later = learningTargets(p, { start: 10, end: 672, repositories: p.training.repositories });
  assert.equal(later.timeToDiagnosis.truncated, 1);
  assert.equal(later.selection.carryIn, 1);
  assert(!("investigations" in later.targets));
  delete p.diagnoses[2].source;
  const partial = learningTargets(p, p.training);
  assert.equal(partial.selection.unknownReuse, 1);
  assert(!("applications" in partial.targets));
  assert(!("duplicateHours" in partial.targets));
});

test("disjoint evaluation data can change scores, never the fitted parameters or forecasts", () => {
  const p = panel(), result = fitLearning(p);
  p.diagnoses[3].hours += 12;
  const changed = fitLearning(p);
  assert.deepEqual(result.fit, changed.fit);
  assert.deepEqual(result.evaluation[0].prediction, changed.evaluation[0].prediction);
  assert.notDeepEqual(result.evaluation[0].observed.targets, changed.evaluation[0].observed.targets);
  p.holdouts[0].seeds[0] = 31;
  assert.throws(() => fitLearning(p), /Repeated simulation seed/);
  p.holdouts[0] = { ...p.training, seeds: [91, 92] };
  assert.throws(() => fitLearning(p), /Overlapping/);
});

test("forecast and hill-climbing worker run matched learning interventions, not changes to the workload", async () => {
  const forecast = forecastDesign(projection);
  const evaluate = await studyEvaluator(projection, run);
  const { arms, seeds } = scenarios(forecast, 0)[0];
  const [base, control] = await Promise.all([0, forecast.reference].map(async i =>
    (await evaluate({ config: arms[i].config, seeds, steps: forecast.steps })).at(-1)));
  assert.equal(base.demand, control.demand);
  assert.equal(control.investment, 0);
  assert(base.investment > 0);
  const { space, cells } = design(search);
  const grade = benchmarkGrader(run);
  const row = await grade(space.baseline, cells.heldOut[0], search);
  assert(search.objectives.every(o => Number.isFinite(row[o.metric])));
  await assert.rejects(grade({ ...space.baseline, turnover: 0 }, cells.development[0], search), /turnover/);
});
