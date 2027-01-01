import assert from "node:assert/strict";
import test from "node:test";
import { adoptionObservation } from "../public/cracktro/studies/adoption-trial.js";
import { adoptionEffort } from "../src/studies/adoption-effort.mjs";

const panel = [223, 7].flatMap(seed => Array.from({ length: 8 }, (_, mask) => adoptionObservation(seed, {
  mask, laborAccounting: true, defectLineage: true, verificationDemand: true, testingMode: "natural",
})));
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);

test("paired labor bridge counts comprehension once and leaves missing work unpriced", () => {
  const result = adoptionEffort(JSON.parse(JSON.stringify(panel.toReversed())));
  assert.deepEqual(result.seeds, [7, 223]);
  for (const key of ["B-A", "D-C", "F-E", "H-G"]) {
    const [agent, manual] = key.split("-").map(k => result.arms[k]);
    const c = result.contrasts[key];
    close(c.implementationSavedHours, manual.byActivityHours.implementation - agent.byActivityHours.implementation);
    close(c.implementationSavedHours - c.nonImplementationAddedHours, manual.occupiedHours - agent.occupiedHours);
    close(c.occupiedSavedHours, -Object.values(c.byActivityDeltaHours).reduce((x, y) => x + y, 0));
    close(c.breakEvenExtraHoursPerDelegation * agent.delegatedClaims, c.occupiedSavedHours);
    assert.ok(agent.outputComprehensionHours > 0 && agent.outputComprehensionHours <= agent.byActivityHours.supervision);
    assert.equal(agent.integrationHours, null);
    assert.equal(agent.remediationHours, null);
  }
});

test("stress profiles change human demand by exposure and count reversals within seed", () => {
  const { profiles, contrasts } = adoptionEffort(panel);
  assert.equal(new Set(profiles.map(p => `${p.expertise}/${p.familiarity}/${p.complexity}`)).size, 8);
  const c = contrasts["B-A"];
  const losses = [];
  for (const p of profiles) {
    const estimate = c.sensitivity.find(s => s.profile === p.id);
    const savings = [7, 223].map(seed => {
      const [a, b] = panel.filter(r => r.seed === seed).map(r => r.values);
      const gross = a.implementationHours - b.implementationHours;
      const displaced = gross - (a.occupiedHours - b.occupiedHours);
      const cost = b.delegations * Object.values(p.extraHoursPerDelegation).reduce((x, y) => x + y, 0) +
        b.agentSubmissions * p.extraIntegrationHoursPerAgentSubmission +
        (b.escapedDefects - a.escapedDefects) * p.extraRemediationHoursPerEscape;
      return p.retainedImplementationFraction * gross - displaced - cost;
    });
    close(estimate.netHoursSaved, (savings[0] + savings[1]) / 2);
    assert.equal(estimate.seedsWithHigherLabor, savings.filter(x => x < 0).length);
    losses.push(estimate.netHoursSaved < 0);
  }
  assert.ok(losses.includes(true) && losses.includes(false));
});

test("effort rejects incomplete pairs, mismatched scenarios and partial labor", () => {
  assert.throws(() => adoptionEffort(panel.slice(1)), /Missing adoption cell/);
  assert.throws(() => adoptionEffort([...panel, panel[0]]), /Duplicate adoption cell/);
  const row = structuredClone(panel[0]);
  const changed = [row, ...panel.slice(1)];
  row.inputs.seed++;
  assert.throws(() => adoptionEffort(changed), /Unmatched adoption effort/);
  row.inputs.seed--;
  row.labor.window.partialHistory = true;
  assert.throws(() => adoptionEffort(changed), /labor or cutoff/);
  row.labor.window.partialHistory = false;
  row.values.agentSubmissions = null;
  assert.throws(() => adoptionEffort(changed), /Invalid adoption effort receipt/);
});
