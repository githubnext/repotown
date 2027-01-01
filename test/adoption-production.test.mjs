import assert from "node:assert/strict";
import test from "node:test";
import { adoptionObservation } from "../public/cracktro/studies/adoption-trial.js";
import { productionMetrics } from "../src/studies/adoption-production.mjs";

const diagnostics = { laborAccounting: true, defectLineage: true, verificationDemand: true, testingMode: "natural" };

test("production reconciles human hours without charging supervision subsets or queue residence twice", () => {
  const row = adoptionObservation(223, { ...diagnostics, mask: 1 });
  const m = productionMetrics(row);
  assert.ok(Object.values(m).every(n => n === null || Number.isFinite(n)));
  assert.ok(m.outputComprehensionHours > 0 && m.outputComprehensionHours <= m.supervisionHours);
  assert.ok(m.reviewWaitingHours > m.occupiedHours && m.agentHours > 0);
  assert.ok(Math.abs(m.scheduledHours - m.blockedHours - m.idleHours - m.occupiedHours) < 1e-8);
  assert.equal(m.implementationHours + m.nonImplementationHours, m.occupiedHours);
  assert.equal(m.integrationHours, null);
  assert.equal(m.reworkHours, null);
  assert.ok(m.unassignedSeats > 0 && m.unassignedSeats <= m.outstandingSeats);
  assert.ok(m.productionRevisions > row.attempts.length);
  assert.ok(m.inheritedRepairTargets > 0 && m.repeatRepairRevisions > 0);
  assert.equal(m.initialDefects + m.repairDefects, m.introducedDefects);
  assert.equal(m.repairDefectsPerAttempt, 0);
  row.quality.lineage.repairAttemptExposure.complete = false;
  assert.equal(productionMetrics(row).repairDefectsPerAttempt, null);
  row.labor.window.partialHistory = true;
  assert.throws(() => productionMetrics(row), /labor or cutoff/);
});

test("matched initial generation excludes local retry churn but still measures all submitted lines", () => {
  const row = adoptionObservation(7, { ...diagnostics, mask: 0, defects: "matched" });
  const m = productionMetrics(row);
  assert.ok(m.inferredInitialRetries > 0);
  assert.equal(m.initialGenerationLines + m.inferredInitialRetries, m.initialChangedLines);
  assert.ok(m.changedLines > m.initialChangedLines);
  assert.equal(m.changedLines - m.initialChangedLines, m.repairChangedLines);
  assert.equal(m.initialDefectsPer100GenerationLines, 100 * m.initialDefects / m.initialGenerationLines);
  assert.ok(m.timedSubmissions < m.implementationClaims && m.claimToRequestHours > 0);
  assert.equal(m.delegatedDemandPerClaim, null);
  row.quality.production.pulls[0].changedLines = null;
  assert.equal(productionMetrics(row).introducedDefectsPer100ChangedLines, null);
  row.quality.production.pulls.pop();
  assert.throws(() => productionMetrics(row), /production opportunities/);
});
