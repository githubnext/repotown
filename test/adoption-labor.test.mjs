import assert from "node:assert/strict";
import test from "node:test";
import { adoptionLabor } from "../public/cracktro/studies/adoption-labor.js";
import { adoptionObservation } from "../public/cracktro/studies/adoption-trial.js";
import { HUMAN_ACTIVITIES } from "../src/engine/playbooks/human-accounting.js";

function inputs() {
  const byActivity = Object.fromEntries(HUMAN_ACTIVITIES.map(name => [name, 0]));
  Object.assign(byActivity, {
    specification: 3600, implementation: 7200, delegation: 1800, supervision: 3600,
    testing: 3600, "review-preparation": 900, inspection: 1800, repair: 900,
  });
  const occupiedSeconds = Object.values(byActivity).reduce((a, b) => a + b, 0);
  return {
    human: { since: 0, partialHistory: false, byActivity, transitions: {},
      scheduledSeconds: occupiedSeconds + 3600, occupiedSeconds, blockedSeconds: 1800, idleSeconds: 1800 },
    service: { comprehensionSeconds: 900 },
    values: { agentHours: 9, reviewWaitingHours: 12 },
  };
}

test("labor diagnostics preserve human capacity buckets and separate overlapping clocks", () => {
  const { human, service, values } = inputs();
  const result = adoptionLabor(human, service, values, 86400);
  assert.equal(result.protocol, "repotown.adoption-labor/v1");
  assert.equal(result.humanCapacityHours.occupied, human.occupiedSeconds / 3600);
  assert.equal(result.components.specification.hours, 1);
  assert.equal(result.components.implementation.hours, 2);
  assert.equal(result.components.review.hours, .75);
  assert.equal(result.components.outputComprehension.hours, .25);
  assert.equal(result.components.outputComprehension.overlaps, "supervision");
  assert.equal(result.otherClocks.authorSelectedAgentCodingPhaseSessionHours, 9);
  assert.equal(result.otherClocks.reviewWaitingRequestHours, 12);
  for (const name of ["taskUnderstanding", "integration", "rework", "remediation"]) {
    assert.deepEqual(result.components[name], { hours: null, status: "unobserved" });
  }
  human.partialHistory = true;
  assert.equal(adoptionLabor(human, service, values, 86400).window.partialHistory, true);
});

test("labor diagnostics reject missing and inconsistent source accounting", () => {
  const { human, service, values } = inputs();
  assert.throws(() => adoptionLabor(human, {}, values, 86400), /Incomplete adoption labor/);
  const incomplete = structuredClone(human);
  delete incomplete.byActivity.testing;
  assert.throws(() => adoptionLabor(incomplete, service, values, 86400), /Incomplete adoption labor activities/);
  assert.throws(() => adoptionLabor(human, { comprehensionSeconds: 3601 }, values, 86400), /Unreconciled/);
  human.occupiedSeconds++;
  assert.throws(() => adoptionLabor(human, service, values, 86400), /Unreconciled/);
});

test("native delegated work exposes comprehension as a supervision subset", () => {
  const { labor, values } = adoptionObservation(223, { mask: 1, laborAccounting: true });
  assert.ok(labor.components.delegation.hours > 0);
  assert.ok(labor.components.outputComprehension.hours > 0);
  assert.ok(labor.components.outputComprehension.hours <= labor.components.supervision.hours);
  assert.equal(labor.otherClocks.authorSelectedAgentCodingPhaseSessionHours, values.agentHours);
  assert.equal(labor.otherClocks.reviewWaitingRequestHours, values.reviewWaitingHours);
});
