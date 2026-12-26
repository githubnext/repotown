import assert from "node:assert/strict";
import { measurementVersion } from "../public/organization.js";

export function assertMeasurement(s, key) {
  assert.equal(s.measurementVersion, measurementVersion, `Wrong measurement version at ${key}`);
  for (const k of ["arrived", "completed", "qualified", "remaining", "interventions", "failures", "unresolved",
    "verifiedRepairs", "incompleteIntake", "recovered"])
    assert(Number.isSafeInteger(s[k]) && s[k] >= 0, `Invalid ${k} at ${key}`);
  assert(s.arrived === s.completed + s.remaining && s.qualified <= s.completed &&
    s.incompleteIntake <= s.remaining && s.failures <= s.arrived && s.unresolved + s.verifiedRepairs <= s.failures &&
    s.recovered <= Math.min(s.qualified, s.failures - s.unresolved), `Inconsistent outcomes ${key}`);
  if (s.operations !== undefined) {
    const operations = typeof s.operations === "string" ? JSON.parse(s.operations) : s.operations;
    const counts = Object.values(operations);
    assert(counts.every(n => Number.isSafeInteger(n) && n >= 0) && counts.reduce((a, b) => a + b, 0) === s.interventions &&
      operations.recovery === s.recoveryOps && s.completed === s.manual + s.delegated &&
      s.automated <= Math.min(s.qualified, s.delegated, s.workflowCompleted) && s.workflowCompleted <= s.completed &&
      Math.max(s.missingLabels, s.missingReplies) <= s.incompleteIntake && s.incompleteIntake <= s.missingLabels + s.missingReplies &&
      s.open <= s.remaining && s.remaining <= s.open + s.incompleteIntake, `Inconsistent organization ${key}`);
  }
  if (s.roles !== undefined) {
    const roles = typeof s.roles === "string" ? JSON.parse(s.roles) : s.roles;
    for (const [role, r] of Object.entries(roles)) {
      const actors = [r.manual, r.assisted, r.team, r.workflow, r.dispatched, r.other];
      assert(actors.every(n => Number.isSafeInteger(n) && n >= 0) && r.served === actors.reduce((a, b) => a + b) &&
        r.served <= r.eligible && r.independent === r.team + r.workflow, `Invalid ${role} evidence ${key}`);
    }
    assert(roles.label.served + s.missingLabels === s.arrived && roles.reply.served + s.missingReplies === roles.reply.eligible &&
      s.automated <= Math.min(roles.label.workflow, roles.review.team, roles.test.workflow) &&
      s.automated <= s.arrived - roles.reply.eligible + roles.reply.workflow, `Missing delivery evidence ${key}`);
  }
}
