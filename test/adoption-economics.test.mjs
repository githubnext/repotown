import assert from "node:assert/strict";
import test from "node:test";
import { adoptionObservation } from "../public/cracktro/studies/adoption-trial.js";

test("adoption prices the schedule once, not occupied time or a second testing invoice", () => {
  const manual = adoptionObservation(223, { mask: 0 }).values;
  const access = adoptionObservation(223, { mask: 1 }).values;
  const { economics, values: staffed } = adoptionObservation(223, { mask: 5 });
  const reallocated = adoptionObservation(223, { mask: 5, staffing: "reallocation" }).values;
  const { valuation, journal, lifecycle, reconciliation } = economics;
  const wage = valuation.hourlyEngineeringCost;
  assert.ok(access.modeledLaborValueUsd < manual.modeledLaborValueUsd);
  assert.equal(access.payrollAllocationUsd, manual.payrollAllocationUsd);
  assert.equal(access.cashSavingsUsd, null);
  assert.equal(staffed.addedPayrollUsd, 64 * wage);
  assert.equal(staffed.payrollAllocationUsd - access.payrollAllocationUsd, staffed.addedPayrollUsd);
  assert.equal(reallocated.addedPayrollUsd, 0);
  assert.equal(reallocated.payrollAllocationUsd, access.payrollAllocationUsd);

  assert.ok(staffed.reservedPayrollCoins > 0);
  assert.equal(staffed.cashExpenditureCoins, lifecycle.payroll.paid);
  assert.equal(staffed.reservedPayrollCoins, lifecycle.payroll.reserved);
  assert.equal(journal.currencies.USD.expenditure, 0);
  assert.ok(staffed.opportunityCostUsd > 0 && staffed.remediationCostUsd > 0);
  assert.ok(staffed.agentCostUsd > 0 && staffed.runnerCostUsd > 0);
  assert.ok(staffed.escapedLiabilityUsd > staffed.hiddenLiabilityUsd && staffed.hiddenLiabilityUsd > 0);
  assert.equal(staffed.incidentRemediationUsd, 0);
  assert.equal(staffed.modeledCostUsd, staffed.scheduledHours * wage +
    staffed.runnerCostUsd + staffed.agentCostUsd + staffed.escapedLiabilityUsd);
  assert.equal(staffed.netValueUsd, staffed.cleanMerges * valuation.cleanMergeValueUsd - staffed.modeledCostUsd);
  assert.equal(staffed.costPerCleanMergeUsd, staffed.modeledCostUsd / staffed.cleanMerges);
  assert.ok(Object.values(reconciliation.residuals).every(n => Math.abs(n) < 1e-8));
});

test("no clean delivery leaves cost per clean merge missing without erasing costs", () => {
  const { values } = adoptionObservation(9, { mask: 1, policy: "open" });
  assert.equal(values.cleanMerges, 0);
  assert.equal(values.costPerCleanMergeUsd, null);
  assert.ok(values.modeledCostUsd > 0);
  assert.equal(values.netValueUsd, -values.modeledCostUsd);
});
