import assert from "node:assert/strict";
import test from "node:test";
import { exerciseAdoption, inactiveAdoption, interventionExposure, qualifyExposure } from "../src/engine/adoption-exposure.js";
import { resolveTreatment } from "../src/engine/adoption-treatment.js";

test("assignment retains measured non-use without imputing stages or changing the historical activity gate", () => {
  const row = {
    resolved: resolveTreatment({ mask: 5, strategy: "ai-generated", staffing: "shared" }),
    attempts: [{ requestKey: "a", actorId: "eli", inspectionSeconds: 0 },
      { requestKey: "b", actorId: "gus", inspectionSeconds: 90 }],
    agentRequests: ["a"], values: { delegations: 0, generatedCandidates: 0, extraPeerRepairHours: 0 },
  };
  const exercised = exerciseAdoption(row);
  assert.deepEqual(exercised, { agentAttempts: 1, manualAttempts: 1, inspectingReviewers: ["gus"],
    delegations: 0, generatedCandidates: 0, matchedClaims: null, matchedDefects: null });
  assert.equal(inactiveAdoption({ ...row, exercised }), true);
  const { strategy, staffing, delegation } = interventionExposure(row);
  assert.equal(delegation.availability, true);
  assert.equal(delegation.selection, 0);
  assert.equal(delegation.execution, null);
  assert.equal(staffing.execution, 0);
  assert.equal(staffing.deliveredEffect, null);
  assert.equal(strategy.execution, 0);
  assert.equal(strategy.eligibility, null);
  assert.equal(strategy.selection, null);
  assert.equal(strategy.deliveredEffect, null);
  assert.equal(qualifyExposure(strategy, "policy-availability").status, "eligible");
  assert.equal(qualifyExposure(strategy, "realized").status, "descriptive");
  assert.equal(qualifyExposure(delegation, "realized").status, "unsupported");
  assert.equal(qualifyExposure(strategy, "controlled", strategy).status, "unsupported");
});

test("controlled generation requires nonempty matched opportunity identities, not assignments, counts or seeds alone", () => {
  const row = {
    seed: 17, resolved: resolveTreatment({ mask: 0, strategy: "ai-generated", testingMode: "matched" }),
    values: { generatedCandidates: 4 },
    testingFunnel: { eligible: 6, selected: 4, opportunities: ["a", "b", "c", "d"], detections: 0 },
  };
  const { strategy } = interventionExposure(row);
  assert.deepEqual([strategy.eligibility, strategy.selection, strategy.execution, strategy.deliveredEffect], [6, 4, 4, 0]);
  const compare = patch => qualifyExposure(strategy, "controlled", { ...strategy, ...patch }).status;
  assert.equal(compare({}), "eligible");
  for (const patch of [{ seed: 18 }, { opportunities: ["a", "b", "d", "c"] }, { opportunities: null },
    { execution: 3 }, { mode: "natural" }]) assert.equal(compare(patch), "unsupported");
});

test("task exposures retain repeated targets and do not confuse claims with assessments", () => {
  const row = {
    seed: 17, resolved: resolveTreatment({ mask: 0, implementation: "matched", defects: "matched" }),
    tasks: { claims: [{ target: "b" }, { target: "a" }, { target: "a" }], assessments: [{ target: "a" }] },
    values: { implementationClaims: 3, initialDefectExposures: 1, initialDefects: 0 },
  };
  const { implementation, defects } = interventionExposure(row);
  assert.equal(defects.deliveredEffect, 0);
  assert.deepEqual(implementation.opportunities, ["a", "a", "b"]);
  assert.equal(qualifyExposure(implementation, "controlled", defects).status, "unsupported");
  assert.equal(qualifyExposure(implementation, "controlled", { ...implementation,
    opportunities: ["a", "b", "b"] }).status, "unsupported");
});
