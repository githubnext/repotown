import assert from "node:assert/strict";
import { test } from "node:test";
import { createGameplay, replayWorkshop } from "../src/engine/gameplay.js";
import { defineGames } from "../src/engine/gameplay-definition.js";
import { gradeStrategies } from "../src/engine/gameplay-graders.js";
import catalog from "../src/engine/gameplay.contributes.json" with { type: "json" };
import { createStudiesService } from "../src/studies/api.mjs";
import { resolveStudy, studyValue } from "../public/studies.js";
import { run } from "../scripts/study.mjs";

const propose = { week: 2, task: "notes", action: "actions", draft: { rollout: "shadow" } };

test("authoring changes the contract, not observed work; attempts carry assets across chapters", () => {
  const variant = structuredClone(catalog.contributes[0]);
  variant.id = "turnaround";
  variant.game.version++;
  variant.game.scoring.product = 0;
  variant.game.actions = ["actions", "shadow"];
  const options = { definition: JSON.stringify(variant), gameVersion: 2 };
  assert.throws(() => createGameplay(7, { ...options, gameVersion: 1 }), /version/);
  assert.throws(() => defineGames({ ...catalog, contributes: [variant, variant] }), /Duplicate/);
  assert.throws(() => replayWorkshop({ ...options, decisions: [{ ...propose, draft: { rollout: "production" } }] }), /rollout/);
  const changed = replayWorkshop({ ...options, week: 5, decisions: [propose] }).report;
  const original = replayWorkshop({ week: 5, decisions: [propose] }).report;
  assert.deepEqual(original.assets, changed.assets);
  assert.equal(original.current.product, changed.current.product);
  assert.notEqual(original.current.score, changed.current.score);
  assert.equal(original.grades.retainedAssets, 1);
  assert.equal(original.grades.reachability, null);
  assert.equal(original.grades.accountingViolations, 0);
});

test("previews stay inert; protected shadow execution charges resources without taking delivery credit", () => {
  const preview = { task: "notes", action: "actions", draft: { jobs: ["lint", "test"], trigger: "workflow_dispatch" } };
  const { report } = replayWorkshop({ preview });
  assert.equal(report.assets.length, 0);
  assert.deepEqual(report.sample.samples.filter(s => s.decision === "matched").map(s => s.type), ["workflow_dispatch"]);
  assert.match(report.sample.yaml, /lint:/);
  const agent = replayWorkshop({ preview: { task: "notes", action: "agentic" } }).report.sample;
  assert.match(agent.markdown, /max-ai-credits: 100/);
  assert.match(agent.markdown, /safe-outputs:\s+create-pull-request:/);
  assert.throws(() => replayWorkshop({ preview: { ...preview, draft: { permissions: ["contents:write"] } } }), /contents:read/);
  assert.throws(() => replayWorkshop({ decisions: [{ ...propose, week: 1 }] }), /Unavailable/);
  const { model } = replayWorkshop({ week: 2, decisions: [propose] });
  assert.equal(model.snapshot().assets[0].deployed, null);
  model.advance();
  assert.deepEqual(model.snapshot().assets[0].history.find(e => e.action === "push").reviewers, ["mona"]);
  model.advance();
  const [shadow] = model.snapshot().assets;
  assert.ok(shadow.runs && shadow.runnerHours && shadow.cost);
  assert.equal(shadow.value, 0);
  model.act({ task: "notes", action: "production" });
  for (let i = 0; i < 3; i++) model.advance();
  assert.ok(model.snapshot().assets[0].value > 0);
  model.act({ task: "notes", action: "shadow" });
  assert.equal(model.snapshot().assets[0].plan.rollout, "shadow");
  assert.throws(() => model.act({ task: "notes", action: "production" }), /Unavailable/);
  const dispatch = { ...propose, draft: { trigger: "workflow_dispatch" } };
  const noRun = replayWorkshop({ week: 5, decisions: [dispatch] }).report;
  const run = replayWorkshop({ week: 5, decisions: [dispatch, { week: 3, task: "notes", action: "dispatch" }] }).report;
  assert.equal(noRun.assets[0].runs, 0);
  assert.equal(run.assets[0].runs, 1);
});

test("retiring a canary removes its file through review and leaves the recurring duty available for replacement", () => {
  const { model, report } = replayWorkshop({ week: 7, decisions: [{ ...propose, draft: { rollout: "canary" } }] });
  assert.ok(report.assets[0].runs < report.assets[0].requests);
  model.act({ task: "notes", action: "retire" });
  assert.ok(model.snapshot().assets[0].head);
  model.advance();
  const state = model.snapshot(), [retired] = state.assets;
  assert.equal(retired.head, null);
  assert.ok(retired.history.some(e => e.operation === "remove" && e.reviewers.length));
  assert.ok(state.tasks.find(t => t.id === "notes").choices.includes("agentic"));
  model.act({ task: "notes", action: "agentic" });
  assert.notEqual(model.snapshot().assets[1].id, retired.id);
});

test("a crisis needs a warning and a recovery observation before recovery time can be graded", () => {
  const variant = structuredClone(catalog.contributes[0]);
  Object.assign(variant.game.crisis, { metric: "debt", warn: 1, fail: 2, recover: 0 });
  const { model, report } = replayWorkshop({ definition: JSON.stringify(variant), week: 5, decisions: [propose] });
  assert.equal(report.status, "crisis");
  assert.equal(report.grades.warningCoverage, 0);
  assert.equal(report.grades.recoveryWeeks, null);
  model.act({ task: "notes", action: "maintain" });
  model.advance();
  const recovered = model.snapshot();
  assert.equal(recovered.status, "playing");
  assert.equal(recovered.grades.recoveryWeeks, 1);
  assert.ok(recovered.grades.recoveryCost > 0);
});

test("observable pressures unlock work, delegation costs payroll and credits, and a fleet campaign shares one dependency", () => {
  const decisions = [{ week: 2, task: "notes", action: "vendor" }, { week: 2, task: "links", action: "assist" }];
  const { model, report } = replayWorkshop({ week: 4, decisions });
  assert.ok(report.current.credits > 0 && report.current.vendorCost > 0);
  assert.ok(report.tasks.some(t => t.id === "hr"));
  assert.ok(!replayWorkshop({ week: 4 }).report.tasks.some(t => t.id === "hr"));
  assert.throws(() => model.act({ action: "campaign", targets: ["notes", "links"] }), /both repositories/);
  assert.equal(model.snapshot().assets.length, 0);
  model.act({ action: "campaign", targets: ["notes", "operations"] });
  model.advance();
  const [shared, ...callers] = model.snapshot().assets;
  assert.deepEqual(callers.map(a => a.repo), ["parcel", "platform"]);
  assert.ok(callers.every(a => a.actions.jobs[0].uses.includes(shared.id)));
});

test("distinct fleet campaigns do not count as repeated interventions", () => {
  const decisions = [["notes", "operations"], ["links", "finance"]].map(targets => ({ week: 12, action: "campaign", targets }));
  const { report } = replayWorkshop({ week: 13, decisions });
  assert.equal(report.grades.repetitionShare, 0);
});

test("only scored human evidence supplies experience and learning grades, never synthetic returns", () => {
  const evidence = { cohort: "pilot", questionnaires: [
    { instrument: "PENS", protocol: "licensed scoring key", dimensions: { autonomy: 5, competence: 4, relatedness: 3 } },
    { instrument: "GUESS-18", protocol: "published scoring key", dimensions: { enjoyment: 6 } },
  ], probes: { pre: [1, 4], post: [3, 4], transfer: [1, 2] } };
  assert.throws(() => replayWorkshop({ evidence }), /human/);
  const { report } = replayWorkshop({ policy: "human", evidence, elapsedSeconds: 1300, decisions: [propose] });
  assert.equal(report.playtime.withinBudget, false);
  assert.equal(report.participant.educational.skillGain, .5);
  assert.equal(report.participant.educational.riskUnderstanding, null);
  assert.deepEqual(report.participant.scores.PENS, evidence.questionnaires[0]);
  assert.deepEqual(report.grades, replayWorkshop({ decisions: [propose] }).report.grades);
  assert.throws(() => replayWorkshop({ policy: "human", evidence: { ...evidence, probes: { pre: [5, 4] } } }), /integer/);
});

test("Studies pins definitions, excludes human policy arms and reproduces seeded gameplay at cutoff", async () => {
  const service = createStudiesService();
  const def = await service.describe("going-viral");
  assert.deepEqual(JSON.parse(def.arms.definitions.Manual.definition), catalog.contributes[0]);
  for (const parameters of [{ policy: "human" }, { gameVersion: 2 }, { decisions: 0 }, { growth: 1001 }]) {
    const check = await service.validate({ id: "invalid-viral", template: "going-viral", parameters });
    assert.equal(check.valid, false);
  }
  const { runs, entry } = await resolveStudy({ id: "viral-smoke", template: "going-viral", arms: ["Selective"], seeds: [7] });
  const { state } = await run(runs[0]);
  const model = createGameplay(7, runs[0].config);
  const initial = model.measures();
  for (const [name, value] of Object.entries(model.snapshot().grades)) {
    assert.equal(studyValue(entry, initial[name], name), value, name);
  }
  for (let i = 0; i < 16; i++) model.advance();
  assert.deepEqual(state, model.measures());
  assert.equal(studyValue(entry, -1, "warningCoverage"), null);
  assert.equal(studyValue(entry, -1, "score"), -1);
  const pair = [{ arm: "one", seed: 7, state }, { arm: "two", seed: 7, state }];
  assert.equal(gradeStrategies(pair.slice(1), ["one", "two"], [7]), null);
  assert.equal(gradeStrategies([pair[0], pair[0]], ["one", "two"], [7]), null);
  assert.equal(gradeStrategies(pair, ["one", "two"], [7]).dominance, 0);
});
