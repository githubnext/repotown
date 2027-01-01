import assert from "node:assert/strict";
import test from "node:test";
import town from "../src/engine/index.js";
import { aiTrustTown, advanceTrust } from "../public/cracktro/studies/ai-trust-town.js";
import { prepareTesting } from "../public/cracktro/studies/adoption-testing.js";

function trial(testingMode, changes = {}, seed = 950101) {
  const treatment = { testingMode, policy: "guarded", developerModel: true, horizonDays: 4,
    adopters: 0, interactionStrategy: "manual" };
  const scenario = aiTrustTown(seed, treatment);
  const { data, game, playbooks } = scenario;
  Object.assign(game.simulation.testing, { defaultStrategy: "ai-generated", ...changes });
  game.simulation.developers.fay.testingParticipation = false;
  const testing = testingMode && prepareTesting(seed, scenario, treatment);
  const world = town.createWorld(data, game, { scientific: true });
  for (const { manifest, developers } of playbooks)
    world.playbooks.enable(town.playbooks.find(p => p.id === manifest), developers);
  if (testing) testing.attach(world);
  for (let day = 0; day < treatment.horizonDays; day++) advanceTrust(town, world, seed, treatment, day);
  assert.deepEqual(world.errors, []);
  return { state: world.playbooks.save(), funnel: testing?.observe(world) };
}

test("natural tracing preserves decisions, draw addresses and outcomes without manufacturing uptake", () => {
  const { state, funnel } = trial("natural");
  assert.deepEqual(state, trial(undefined).state);
  assert.equal(funnel.excludedParticipation, 4);
  assert.equal(funnel.recentFailureDecisions + funnel.otherDecisions, funnel.decisions);
  assert.equal(funnel.generated, funnel.investments);
  assert.equal(funnel.generated, 0);
  assert.ok(funnel.seededExecutions > 0);
  assert.equal(funnel.executions, 0);
});

test("an earlier automated strategy suppresses a resolved AI secondary even with scheduled opportunities", () => {
  const { funnel } = trial("scheduled", { repositoryStrategy: "traditional-ci", secondaryStrategies: ["ai-generated"] });
  assert.equal(funnel.firstAutomated, "traditional-ci");
  assert.ok(funnel.eligible >= 4);
  assert.equal(funnel.suppressed, funnel.eligible);
  assert.equal(funnel.generated, 0);
});

test("schedule and newly failed checks add real pipeline attempts, not guaranteed test assets", () => {
  const { funnel: schedule, state } = trial("scheduled");
  assert.equal(schedule.policyAttempts, 4);
  assert.equal(schedule.generated, schedule.investments + 4);
  assert.ok(schedule.accepted < schedule.generated);
  assert.equal(schedule.executions, state.testing.assets.filter(a => a.id.startsWith("ai-agent-suite:"))
    .reduce((n, a) => n + (a.executionCount ?? 0), 0));
  const { funnel, state: triggered } = trial("failure", { flakinessBase: 1 });
  const failures = triggered.testing.checkLog.filter(c => c.conclusion === "failure" && c.at < 4 * 86400);
  assert.equal(funnel.policyAttempts, new Set(failures.map(c => Math.floor(c.at / 86400))).size);
  assert.ok(funnel.policyAttempts > 0);
  assert.ok(funnel.recentFailureDecisions > 0);
});

test("matched specification policies receive identical controlled attempts including rejected candidates", () => {
  const left = trial("matched").funnel;
  const right = trial("matched", { agentIndependence: { independentSpecifications: true } }).funnel;
  assert.equal(left.generated, 4);
  assert.equal(right.naturalAttempts, 0);
  assert.deepEqual(left.opportunities, right.opportunities);
  assert.ok(left.accepted > 0 && left.accepted < left.generated);
  assert.ok(left.executed > 0);
  assert.ok(left.detections <= left.observations);
});
