import { isDeepStrictEqual as same } from "node:util";
import { observationProtocol, resolveTreatment } from "../engine/adoption-treatment.js";
import { fingerprint } from "../engine/convergence-workload.js";
import { mean, ratio, sum } from "../engine/experiment-statistics.js";
import { pairedDifference } from "../engine/paired-difference.js";
import { testingSummary } from "./adoption-mechanisms.mjs";

const policies = ["natural", "scheduled", "failure", "change-targeted"];
const counts = ["checks", "checkedChanges", "overlapExecutions", "usefulExecutions", "distinctDetections",
  "exclusiveFirstDetections", "independentDetections", "correlatedDetections", "unknownDetections"];
const charges = ["maintenanceHours", "maintenanceSpendUsd", "maintenanceBacklogUsd", "candidateReviewHours", "inferenceUsd"];
const outcomes = ["cleanMerges", "unfinishedDemand", "introducedDefects", "escapedDefects", "censoredDefects",
  "independentConfirmations", "agentCostUsd", "runnerCostUsd", "escapedLiabilityUsd", "modeledCostUsd",
  "deliveryValueUsd", "netValueUsd"];
const byKey = (keys, fn) => Object.fromEntries(keys.map(k => [k, fn(k)]));
const count = n => Number.isSafeInteger(n) && n >= 0;
const key = (mode, arm, seed) => `${mode}:${arm}:${seed}`;

function measurements(row) {
  const { testingFunnel: f, resolved: t, values: v, economics } = row;
  const m = f?.investment;
  if (!m || f.mode !== t.testingMode || f.firstAutomated !== "ai-generated" || f.generated !== v.generatedCandidates ||
      f.days !== t.horizonDays || f.replaced || f.naturalAttempts !== f.investments ||
      f.policyAttempts !== f.triggers - f.noParticipant ||
      f.mode === "natural" && f.triggers || f.mode === "scheduled" && f.triggers !== f.days ||
      f.mode === "failure" && f.triggers > Math.min(f.failedChecks, f.days) ||
      f.mode === "change-targeted" && f.triggers !== m.checkedChanges ||
      !Object.values(m.decisionCounts).every(count) || sum(Object.values(m.decisionCounts)) !== f.decisions ||
      (m.decisionCounts["invest-in-automation"] ?? 0) !== f.automation ||
      (m.decisionCounts["add-regression-protection"] ?? 0) !== f.regression ||
      !counts.every(k => count(m[k])) || m.checkedChanges > m.checks || f.failedChecks > m.checks ||
      m.usefulExecutions > m.overlapExecutions || m.overlapExecutions > f.executions ||
      m.exclusiveFirstDetections > m.distinctDetections ||
      !charges.every(k => Number.isFinite(m[k]) && m[k] >= 0))
    throw new Error("Invalid adoption investment diagnostics");
  const classified = m.independentDetections + m.correlatedDetections + m.unknownDetections;
  if (classified < m.distinctDetections || classified > f.detections || m.distinctDetections > v.introducedDefects ||
      m.independentDetections > v.independentConfirmations)
    throw new Error("Invalid generated detector counts");

  const submitted = new Set(row.tasks.assessments.map(a => a.target));
  const regions = row.demand.flat().filter(task => submitted.has(task[0])).map(task => task.slice(4));
  const accepted = m.targets.filter(a => a.assetId);
  if (m.targets.length !== f.generated || new Set(f.opportunities).size !== f.generated ||
      m.targets.filter(a => a.source === "natural").length !== f.naturalAttempts ||
      accepted.length !== f.accepted || new Set(accepted.map(a => a.assetId)).size !== f.accepted ||
      m.targets.some(a => a.source !== "natural" && a.source !== f.mode ||
        typeof a.useful !== "boolean" || a.useful && !a.assetId ||
        (a.source === "change-targeted" ? !regions.some(ids => same(ids, a.componentIds)) : !same(a.componentIds, ["core-1"]))))
    throw new Error("Unmatched adoption investment targets");
  if (!economics.reconciliation.conserved || outcomes.some(k => !Number.isFinite(v[k])) ||
      Object.entries(economics.values).some(([k, value]) => v[k] !== value) ||
      v.netValueUsd !== v.deliveryValueUsd - v.modeledCostUsd)
    throw new Error("Unreconciled adoption investment outcomes");
  return { ...byKey([...counts, ...charges], k => m[k]), ...byKey(outcomes, k => v[k]),
    usefulAccepted: accepted.filter(a => a.useful).length };
}

function summarize(rows, metrics) {
  const { cells, exits, totals } = testingSummary(rows);
  const decisions = {};
  for (const row of rows) {
    for (const [action, n] of Object.entries(row.testingFunnel.investment.decisionCounts))
      decisions[action] = (decisions[action] ?? 0) + n;
  }
  const t = { ...totals, ...byKey(Object.keys(metrics[0]), k => sum(metrics.map(m => m[k]))) };
  return { cells, exits, decisions, totals: t, rates: {
    investmentPerDecision: ratio(t.investments, t.decisions),
    investmentWithoutRecentFailure: ratio(t.investments, t.decisions - t.recentFailureDecisions),
    triggersPerDay: ratio(t.triggers, t.days), candidatesPerDay: ratio(t.generated, t.days),
    acceptance: ratio(t.accepted, t.generated), executionPerAccepted: ratio(t.executed, t.accepted),
    overlapPerExecution: ratio(t.overlapExecutions, t.executions), usefulPerExecution: ratio(t.usefulExecutions, t.executions),
    independentPerExecution: ratio(t.independentDetections, t.executions),
    executionPerChange: ratio(t.executions, t.checkedChanges), costPerCleanMergeUsd: ratio(t.modeledCostUsd, t.cleanMerges),
  } };
}

/** Paired policy comparison. Arm masks share a seed, not independent replicates. */
export function adoptionInvestment(rows) {
  const seeds = [...new Set(rows.map(r => r.seed))].sort((a, b) => a - b);
  const arms = [...new Set(rows.map(r => r.arm))].sort();
  const cells = new Map();
  for (const row of rows) {
    const { seed, arm, resolved: t, inputs, demand, population } = row;
    const id = key(t.testingMode, arm, seed);
    if (!policies.includes(t.testingMode) || t.strategy !== "ai-generated" || row.effective.strategy !== t.strategy ||
        t.panel !== "matched" || row.values.observedDays !== t.horizonDays ||
        cells.has(id) || !count(seed) || seed > 0xffffffff || t.arm !== arm || inputs.seed !== seed ||
        row.protocol !== observationProtocol(t) || !same(t, resolveTreatment(row.requested)) ||
        !same(demand, inputs.demand) || row.workloadDigest !== fingerprint(demand) ||
        row.populationDigest !== fingerprint(population))
      throw new Error(`Invalid or duplicate adoption investment cell: ${id}`);
    cells.set(id, row);
  }
  if (!cells.size || cells.size !== policies.length * seeds.length * arms.length)
    throw new Error("Incomplete adoption investment block");

  const series = {};
  const modes = byKey(policies, mode => {
    const ordered = seeds.flatMap(seed => arms.map(arm => {
      const row = cells.get(key(mode, arm, seed));
      const reference = cells.get(key("natural", arm, seed));
      const baseline = cells.get(key("natural", arm, seeds[0]));
      if (!same(row.resolved, { ...baseline.resolved, testingMode: mode }) ||
          !same(row.population, reference.population) || !same(row.inputs, cells.get(key("natural", arms[0], seed)).inputs) ||
          !same(row.effective.assumptions, reference.effective.assumptions) ||
          !same(row.economics.valuation, reference.economics.valuation))
        throw new Error(`Unmatched adoption investment controls: ${key(mode, arm, seed)}`);
      return row;
    }));
    const metrics = ordered.map(measurements);
    const comparison = ["investments", "generated", "accepted", "executions", "detections", ...Object.keys(metrics[0])];
    series[mode] = byKey(comparison, k => seeds.map((_, i) => mean(arms.map((_, j) => {
      const index = i * arms.length + j;
      return metrics[index][k] ?? ordered[index].testingFunnel[k];
    }))));
    return summarize(ordered, metrics);
  });
  const contrasts = byKey(policies.slice(1), mode => byKey(Object.keys(series.natural), k => {
    const { nPairs, delta, ci95 } = pairedDifference(series[mode][k], series.natural[k], 0, `investment:${mode}:${k}`);
    return { nPairs, delta, ci95 };
  }));
  const returns = byKey(policies.slice(1), mode => {
    const { modeledCostUsd, netValueUsd } = contrasts[mode];
    return { netPerAdditionalDollar: modeledCostUsd.delta > 0 ? netValueUsd.delta / modeledCostUsd.delta : null };
  });
  return { schemaVersion: "repotown.adoption-investment/v1", status: "exploratory", seeds, arms, modes, contrasts, returns };
}
