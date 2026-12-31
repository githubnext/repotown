import { reconcileEconomics } from "../../engine/modules/economic-accounting.js";
import { ratio, sum } from "../../engine/modules/experiment-statistics.js";
import { availableSeconds, HOUR, WORK_START } from "../../engine/modules/playbooks/calendar.js";
import { createTestingLedger } from "../../engine/modules/testing-model.js";
import { authors } from "./ai-trust-town.js";

// A single cutoff, not a stream of payroll balances or an invoice in USD.
export function adoptionEconomics(world, values, service) {
  const { repo, now, payroll, stats, testing, config, humanAccounting } = world.playbooks.save();
  const ledger = createTestingLedger({}, testing.ledger);
  const testingRows = ledger.transactions(repo);
  const journal = reconcileEconomics([
    ...world.playbooks.transactions(), ...world.actions.transactions(), ...testingRows,
  ]);
  const { coin, USD } = journal.currencies;
  const { laborValue = 0, opportunityCost = 0, estimatedCost = 0 } = USD ?? {};
  const { humanHours = 0, runnerHours = 0 } = journal.quantities;
  const { hourlyEngineeringCost, runnerCostPerMinute, escapeValuationPolicy } = config.testing;
  const valuation = {
    hourlyEngineeringCost, runnerCostPerMinute, escapeValuationPolicy,
    usdPerMillionTokenEquivalents: 10, cleanMergeValueUsd: 2400,
    basis: "Synthetic scheduled payroll plus service and incident estimates; clean delivery value is not revenue.",
    overlap: "Occupied labor, review and repair are payroll subsets. Testing labor, opportunity and runner valuations are separate views.",
  };

  // Hidden merge liabilities have aggregate valuations but no operational
  // receipt. Never reconstruct a transaction from the deduplication index.
  const archived = testing.ledger.archivedByCostKind ?? {};
  const archivedIncident = archived["incident-remediation"];
  const incident = ledger.incidentValuations();
  const escapedLiabilityUsd = incident["modeled-expected"];
  const incidentRemediationUsd = incident["realized-incident"];
  const { categories, entriesCharged } = testing.ledger;
  const testingTotal = sum(Object.values(categories));
  const hiddenLiabilityUsd = testing.hiddenEscapeStats.costUsd;
  const testingResidual = testingTotal - hiddenLiabilityUsd - values.totalExpenditureUsd;

  // Actions settles each job once. In-flight usage already consumed capacity,
  // including work that may be cancelled after this observation.
  const activeSeconds = world.actions.pending ? sum(world.actions.snapshot().runs.flatMap(([, run]) =>
    run.jobs.filter(j => !j.conclusion).map(j => j.usage))) : 0;
  const runnerServiceHours = world.actions.service / HOUR;
  const runnerCostUsd = runnerServiceHours * 60 * runnerCostPerMinute;
  const agentCostUsd = stats.tokenCost * valuation.usdPerMillionTokenEquivalents / 1e6 + categories.inference;
  const baselineHours = (authors.length + 2) * (availableSeconds(now, null) - availableSeconds(WORK_START, null)) / HOUR;
  const payrollAllocationUsd = values.scheduledHours * hourlyEngineeringCost;
  const addedPayrollUsd = (values.scheduledHours - baselineHours) * hourlyEngineeringCost;
  const modeledLaborValueUsd = humanHours * hourlyEngineeringCost;
  const reviewLaborValueUsd = service.organization.reviewSeconds / HOUR * hourlyEngineeringCost;
  const remediationCostUsd = values.repairHours * hourlyEngineeringCost;
  const modeledCostUsd = payrollAllocationUsd + runnerCostUsd + agentCostUsd + incidentRemediationUsd + escapedLiabilityUsd;
  const deliveryValueUsd = values.cleanMerges * valuation.cleanMergeValueUsd;

  const residuals = {
    issuedCoins: payroll.issued - payroll.available - payroll.expired - coin.reserved - coin.expenditure,
    paidCoins: payroll.paid - coin.expenditure, reservedCoins: payroll.reserved - coin.reserved,
    occupiedHours: humanHours - values.occupiedHours,
    scheduledHours: values.scheduledHours - humanHours - values.idleHours - values.blockedHours,
    repairHours: values.repairHours - humanAccounting.totals.byActivity.repair / HOUR,
    runnerHours: runnerServiceHours - runnerHours - activeSeconds / HOUR,
    testingEntries: entriesCharged - testingRows.length - (archivedIncident?.count ?? 0),
    testingUsd: testingTotal - laborValue - opportunityCost - estimatedCost - (archivedIncident?.amount ?? 0),
    incidentsUsd: categories.incidentRemediation - escapedLiabilityUsd - incidentRemediationUsd,
    cleanMerges: stats.managedMerges - stats.defectiveMerges - values.cleanMerges,
  };
  if (journal.unattributed || !ledger.checkConservation() || !Number.isFinite(testingResidual) ||
      Math.abs(testingResidual) > 0.011 || Object.values(residuals).some(n => !Number.isFinite(n) || Math.abs(n) > 1e-8))
    throw new Error("Unreconciled adoption economics");

  return {
    values: {
      cashExpenditureCoins: coin.expenditure, reservedPayrollCoins: coin.reserved, cashSavingsUsd: null,
      payrollAllocationUsd, addedPayrollUsd, modeledLaborValueUsd, reviewLaborValueUsd, remediationCostUsd,
      testingLaborValueUsd: laborValue, opportunityCostUsd: opportunityCost,
      runnerServiceHours, runnerCostUsd, agentCostUsd, incidentRemediationUsd, escapedLiabilityUsd, hiddenLiabilityUsd,
      modeledCostUsd, costPerCleanMergeUsd: ratio(modeledCostUsd, values.cleanMerges),
      deliveryValueUsd, netValueUsd: deliveryValueUsd - modeledCostUsd,
    },
    valuation, journal,
    lifecycle: {
      cutoffSeconds: now, payroll, activeRunnerSeconds: activeSeconds, tokenEquivalents: stats.tokenCost,
      testingEntries: entriesCharged, archivedIncidentEntries: archivedIncident?.count ?? 0,
    },
    reconciliation: { conserved: true, residuals, observableRoundingUsd: testingResidual },
  };
}
