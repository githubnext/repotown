import assert from "node:assert/strict";
import { test } from "node:test";
import { createMastery, masteryRegistry } from "../public/mastery.js";
import { openProfile, profileKey } from "../public/mastery-profile.js";
import { resolveStudy } from "../public/studies.js";
import { runTrials } from "../scripts/study.mjs";
import { analyzeMastery } from "../scripts/player-mastery.mjs";

const example = { activity: "intake", target: "guide", domain: "docs", tick: 1, attempt: 0,
  assistance: null, difficulty: 2, success: true, consequence: "classified" };
const intake = model => model.snapshot().estimates["community-management"];

test("opportunity corrections, familiarity, hint fading and diverse success determine stages", () => {
  const model = createMastery();
  assert.equal(intake(model).estimate, null);
  const miss = { ...example, success: false, assistance: "hint", consequence: "incorrect-label" };
  assert.ok(model.record(miss));
  assert.equal(intake(model).stage, "Discovering");
  assert.throws(() => model.record(example), /Inconsistent/);
  assert.ok(model.record({ ...example, assistance: "hint", tick: 2 }));
  assert.equal(intake(model).stage, "Assisted");
  assert.equal(intake(model).recovery, 1);
  assert.equal(intake(model).dimensions.recovery.assistedSuccesses, 1);
  assert.equal(model.record({ ...example, tick: 3 }), false);
  assert.equal(model.record({ ...example, assistance: "hint", target: "other", attempt: 2 }), false);
  assert.equal(intake(model).observations, 2);
  assert.ok(model.record({ ...example, attempt: 3 }));
  assert.equal(intake(model).stage, "Independent");
  for (const domain of ["ui", "api", "db", "ops", "ci"]) {
    model.record({ ...example, target: domain, domain, attempt: 3 });
    if (domain === "api") assert.equal(intake(model).stage, "Proficient");
  }
  assert.equal(intake(model).stage, "Expert");
  assert.equal(intake(model).dimensions.transfer.observations, 5);
  assert.deepEqual(intake(model).recent, [1, 1, 1, 1, 1]);
  assert.equal(intake(model).dimensions.knowledge.estimate, null);
  const snapshot = model.snapshot();
  snapshot.evidence[0].success = true;
  assert.equal(model.snapshot().evidence[0].success, false);
});

test("registry binds attribution; custom evidence and estimator cannot mistake system work for execution", () => {
  const extension = { version: 1, contributes: [{ point: "mastery.evidence", id: "spec-check", skill: "requirements",
    dimension: "knowledge", actor: "player", quality: "direct", source: "rubric:graded" }] };
  const catalog = masteryRegistry(extension);
  assert.throws(() => masteryRegistry(extension, extension), /evidence/);
  const model = createMastery({ catalog, update: (_, e) => e.difficulty / 3 });
  model.record({ ...example, activity: "spec-check" });
  model.record({ ...example, activity: "team" });
  model.record({ ...example, activity: "triage" });
  assert.throws(() => model.record({ ...example, activity: "team", actor: "player" }), /actor/);
  const { estimates, evidence } = model.snapshot();
  assert.equal(estimates.requirements.dimensions.knowledge.estimate, 2 / 3);
  assert.equal(estimates.requirements.estimate, null);
  assert.equal(estimates.delegation.dimensions.delegation.observations, 0);
  assert.equal(estimates.automation.system.successes, 1);
  assert.equal(estimates.automation.independent, 0);
  assert.deepEqual(evidence.map(e => e.actor), ["player", "npc", "workflow"]);
});

test("profile rebuilds from evidence, resists replay, migrates and rejects invalid replacements atomically", () => {
  const files = new Map([["campaign", "won"]]);
  const storage = { getItem: key => files.get(key) ?? null, setItem: (k, v) => files.set(k, v), removeItem: k => files.delete(k) };
  const first = openProfile(storage);
  first.beginAttempt()(example);
  const next = openProfile(storage);
  const write = next.beginAttempt();
  write(example);
  write({ ...example, domain: "api", target: "request" });
  assert.equal(intake(next).observations, 2);
  assert.equal(intake(next).transfer, 1);
  assert.throws(() => first.reset(), /another tab/);
  const snapshot = next.snapshot(), json = next.export(), { evidence } = JSON.parse(json);
  for (const invalid of [{ version: 3, evidence }, { version: 2, evidence: [...evidence, ...evidence] },
    { version: 2, evidence: [{ ...example, difficulty: 9 }] }, { version: 2, evidence: [{ ...example, estimate: 1 }] }])
    assert.throws(() => next.import(JSON.stringify(invalid)));
  assert.equal(files.get(profileKey), json);
  next.reset();
  assert.deepEqual([...files], [["campaign", "won"]]);
  next.import(JSON.stringify({ version: 1, evidence: evidence.map(({ tick, ...row }) => ({ ...row, frame: tick })) }));
  assert.deepEqual(openProfile(storage).snapshot(), snapshot);
  assert.equal(JSON.parse(next.export()).version, 2);
  next.reset();
  write({ ...example, domain: "ops" });
  assert.equal(intake(next).observations, 1);
  assert.equal(intake(next).transfer, 0);
});

test("matched learners separate system performance, hints, recovery and repeated mistakes", async () => {
  const { design, url } = await resolveStudy({ id: "matched", template: "player-mastery", seeds: [101, 102] });
  const rows = await runTrials(design, url, 3);
  assert.deepEqual(rows, await runTrials(design, url, 1));
  const { arms, contrasts } = analyzeMastery(rows.toReversed(), design);
  const dependent = arms["Automation-dependent player"];
  assert.equal(dependent.estimate.mean, null);
  assert.ok(dependent.qualified.min > 0 && dependent.incompleteIntake.min > 0);
  assert.equal(contrasts["Expert orchestrator - Automation-dependent player"].estimate.missing, 2);
  assert.equal(contrasts["Experienced player - Improving learner"].earlyEstimate.mean, 8);
  assert.throws(() => analyzeMastery(rows.slice(1), design), /Missing trial/);
  assert.throws(() => analyzeMastery([...rows, rows[0]], design), /Duplicate trial/);
  const changed = structuredClone(rows);
  changed.at(-1).state.workload = "different";
  assert.throws(() => analyzeMastery(changed, design), /Unmatched demand/);
  for (const seed of design.seeds) {
    const states = rows.filter(row => row.seed === seed).map(row => row.state);
    assert.equal(new Set(states.map(s => s.workload)).size, 1);
    const [novice, improving, experienced, hinted, dependent, expert] = states;
    assert.ok(novice.interventions > 50 && novice.observations === 1);
    assert.ok(improving.estimate > improving.earlyEstimate && improving.recovery === 1);
    assert.ok(experienced.confidence > novice.confidence && experienced.difficultyDelta > 0);
    assert.ok(experienced.transfer > 0 && hinted.transfer === 0 && hinted.independent === 0);
    assert.equal(hinted.assisted, experienced.independent);
    assert.ok(dependent.system > 0 && dependent.estimate === -1 && dependent.confidence === 0);
    assert.ok(expert.independent === 1 && expert.delegation && expert.automation && expert.governance);
  }
});
