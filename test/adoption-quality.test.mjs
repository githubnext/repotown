import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { adoptionQuality } from "../public/cracktro/studies/adoption-quality.js";
import { createDefectIdentity } from "../src/engine/defect-identity.js";

function observe({
  open = [], settled = [], retired = [], merges = [], issuesDelivered = 0, attempts = [],
  repairs = [], population = {}, receipts = {}, includeLineage = false, values = {},
}) {
  const state = {
    now: 10 * 3600, stats: { issuesDelivered }, merges,
    testing: {
      defects: [["pull", open]], resolvedDefects: settled, retiredDefects: retired, population,
      ...(repairs !== null && { repairs }),
    },
  };
  const inputs = {
    merges: 0, cleanMerges: 0, defectiveMerges: 0, introducedDefects: 0, escapedDefects: 0,
    reviewInspectionHours: 0, reviewEvents: 0, openPulls: 0, pendingVerifications: 0, ...values,
  };
  const service = { attempts };
  return includeLineage
    ? adoptionQuality(
      { playbooks: { save: () => state } }, inputs, service, { includeLineage: true, taskReceipts: receipts },
    )
    : adoptionQuality({ playbooks: { save: () => state } }, inputs, service);
}

/**
 * @param {{ id: string, revision?: string | number, codeRevision?: string | number,
 *   repairId?: string, parentDefectId?: string, evidence?: Array<{evidenceId: string}>,
 *   archived?: number, status?: string }} options
 */
function defect({
  id, revision = 0, codeRevision = revision, repairId, parentDefectId, evidence = [], archived = 0, status = "suspected",
}) {
  const identity = createDefectIdentity({
    defectId: id, repositoryId: "repo-1", originatingChangeId: "pull-1", originatingRevision: revision,
    introducedAt: 100, affectedComponents: ["core"], originatingRepairId: repairId, parentDefectId,
  });
  const evidenceReceipts = Object.fromEntries(Array.from({ length: archived }, (_, index) => [`archived-${index}`, {}]));
  return {
    id, identity, evidence, archivedEvidenceCount: archived, evidenceReceipts,
    status, codeRevision, introducedAt: 100, severity: .45,
  };
}

test("default adoption quality remains byte-for-byte compatible with the historical v1 fixture", () => {
  const historicalFixture = JSON.parse(readFileSync(
    new URL("./fixtures/adoption-quality-v1-empty.json", import.meta.url), "utf8",
  ));
  assert.equal(JSON.stringify(observe({})), JSON.stringify(historicalFixture));
});

test("adoption quality separates delivered issues, accepted PRs, defect exposure and inspection effort", () => {
  const result = observe({
    merges: [{ time: 6 * 3600 }, { time: 8 * 3600 }], issuesDelivered: 1,
    open: [
      { status: "suspected", introducedAt: 8 * 3600, severity: .45 },
      { status: "confirmed", introducedAt: 9 * 3600, severity: .8 },
    ],
    settled: [
      { status: "fixed", introducedAt: 0, fixedAt: 3600, severity: .45 },
      { status: "escaped", introducedAt: 3600, escapedAt: 6 * 3600, severity: .8, escapedObserved: false },
      { status: "escaped", introducedAt: 0, confirmedAt: 3600, escapedAt: 6 * 3600, severity: .8, escapedObserved: true },
    ],
    retired: [{ status: "retired", introducedAt: 0, retiredAt: 3 * 3600, severity: .45 }],
    attempts: [
      { verdict: "changes", discoveries: 1, confirmations: 2, inspectionSeconds: 3600 },
      { status: "right_censored", verdict: null, partial: true, inspectionSeconds: 1800 },
    ],
    values: { merges: 2, cleanMerges: 1, defectiveMerges: 1, introducedDefects: 6, escapedDefects: 2,
      reviewInspectionHours: 1.5, reviewEvents: 1, reviewDiscoveries: 0, firstDiscoveries: 3 },
  });
  const v = result.values;
  assert.equal(v.escapedDefectsPerAcceptedChange, 1);
  assert.equal(v.escapedDefectsPerDeliveredUnit, 2);
  assert.equal(v.escapeProbability, 2 / 6);
  assert.equal(v.cleanAcceptanceRate, .5);
  assert.equal(v.discoveriesPerInspectionHour, 1 / 1.5);
  assert.equal(v.partialInspectionHours, .5);
  assert.equal(v.defectHoursAtRisk, 2 + 1 + 1 + 5 + 6 + 3);
  assert.equal(v.acceptedChangeObservationHours, 6);
  assert.equal(v.censoredDefects, 2);
  assert.equal(v.outstandingLatentDefects, 2);
  assert.equal(v.hiddenEscapes, 1);
  assert.equal(result.censoring.pendingInspections, 1);
  assert.deepEqual(result.severityDistribution.introduced, { "0.45": 3, "0.8": 3 });
  assert.deepEqual(result.severityDistribution.escaped, { "0.8": 2 });
  assert.ok(result.latent.includes("escapeProbability"));
  assert.ok(Object.values(v).every(Number.isFinite));
});

test("defect lineage reconciles task, origin revision, repair attempts and distinct observations", () => {
  const originalId = "pull-1:bug:original";
  const regressionId = "pull-1:bug:regression";
  const original = defect({
    id: originalId, codeRevision: 1, status: "confirmed",
    evidence: [{ evidenceId: "obs-1" }, { evidenceId: "obs-2" }], archived: 1,
  });
  const regression = defect({
    id: regressionId, revision: 2, repairId: "repair-1", parentDefectId: originalId,
    evidence: [{ evidenceId: "obs-3" }],
  });
  const result = observe({
    open: [original, regression],
    values: { introducedDefects: 2 },
    includeLineage: true,
    population: { introduced: 2, reopened: 0, resolved: 0, retired: 0 },
    receipts: {
      claims: [{ target: "issue-1" }, { target: "issue-1" }],
      assessments: [{ target: "issue-1", pull: "pull-1", defects: [{}] }],
    },
    repairs: [{
      repairId: "repair-1", repositoryId: "repo-1", targetId: "pull-1",
      fromRevision: 1, resultingRevision: 2, targetDefectIds: [originalId],
      introducedDefectIds: [regressionId],
    }],
  });

  const { lineage } = result;
  assert.equal(lineage.protocol, "repotown.adoption-defect-lineage/v1");
  assert.equal(lineage.uniqueIntroductions, 2);
  assert.equal(lineage.taskExposure.distinctTasks, 1);
  assert.equal(lineage.taskExposure.introducedDefectsPerAssessedPull, 2);
  assert.equal(lineage.taskExposure.byTask[0].implementationClaimEvents, 2);
  assert.equal(lineage.taskExposure.initialAssessmentReconciliation.status, "reconciled");
  assert.deepEqual(lineage.revisionExposure.introductionsByOriginRevision, { "0": 1, "2": 1 });
  assert.equal(lineage.revisionExposure.exposedRevisionDenominator, null);
  assert.equal(lineage.repairAttemptExposure.introductionsPerAttempt, 1);
  assert.equal(lineage.repairAttemptExposure.inheritedDefectCount, 1);
  assert.equal(lineage.inheritedFindings.carriedForwardDefectCount, 1);
  assert.equal(lineage.repairAttemptExposure.byAttempt[0].introductionReconciled, true);
  assert.equal(lineage.defects.find(row => row.defectId === regressionId).introductionKind, "repair");
  assert.equal(lineage.defects.find(row => row.defectId === regressionId).parentRetained, true);
  assert.equal(lineage.observations.count, 4);
  assert.equal(lineage.observations.repeatedAfterFirst, 2);
  assert.equal(lineage.reopenedFindings.count, null);
  assert.equal(lineage.reopenedFindings.storedPopulationCounter, 0);
  assert.equal(lineage.populationReconciliation.conserved, true);
});

test("missing task and attempt joins remain unknown instead of becoming zero exposure", () => {
  const missingAttempt = defect({ id: "pull-1:bug:unknown", revision: "historical-unknown" });
  const { lineage } = observe({
    open: [missingAttempt], values: { introducedDefects: 1 },
    includeLineage: true,
    receipts: { claims: [{ target: "issue-1" }] },
  });

  assert.equal(lineage.taskExposure.introducedDefectsPerAssessedPull, null);
  assert.equal(lineage.taskExposure.implementationAttemptAttribution.count, null);
  assert.equal(lineage.revisionExposure.rate, null);
  assert.equal(lineage.repairAttemptExposure.attemptDenominator, 0);
  assert.equal(lineage.reopenedFindings.status, "unobserved");

  const missingRepairReceipts = observe({
    open: [missingAttempt], values: { introducedDefects: 1 }, repairs: null,
    includeLineage: true,
    receipts: { assessments: [{ target: "issue-1", pull: "pull-1", defects: [{}] }] },
  }).lineage;
  assert.equal(missingRepairReceipts.repairAttemptExposure.status, "unobserved");
  assert.equal(missingRepairReceipts.repairAttemptExposure.attemptDenominator, null);
});

test("repair introduction rate requires a fully reconciled numerator", () => {
  const repair = {
    repairId: "repair-1", repositoryId: "repo-1", targetId: "pull-1",
    fromRevision: 0, resultingRevision: 1, targetDefectIds: [], introducedDefectIds: [],
  };
  const cases = [
    { open: [defect({ id: "pull-1:bug:unlinked", repairId: "repair-missing" })], repair },
    { open: [defect({ id: "pull-1:bug:unreconciled", repairId: "repair-1" })], repair },
    { open: [{ status: "suspected", introducedAt: 100, severity: .45 }], repair },
    { open: [], repair: { ...repair, introducedDefectIds: ["pull-1:bug:missing-record"] } },
    { open: [], repair: { ...repair, introducedDefectIds: undefined } },
  ];
  for (const { open, repair: attempt } of cases) {
    const { repairAttemptExposure } = observe({
      open, values: { introducedDefects: open.length }, repairs: [attempt], includeLineage: true,
    }).lineage;
    assert.equal(repairAttemptExposure.attemptDenominator, 1);
    assert.equal(repairAttemptExposure.introductionsPerAttempt, null);
    assert.match(repairAttemptExposure.reason, /numerator is incomplete/);
  }
});

test("empty denominators are missing; truncated histories cannot masquerade as zero exposure", () => {
  const { values } = observe({});
  for (const key of ["escapedDefectsPerAcceptedChange", "escapedDefectsPerDeliveredUnit", "escapeProbability",
    "cleanAcceptanceRate", "discoveriesPerInspectionHour"]) assert.equal(values[key], null);
  assert.equal(values.defectHoursAtRisk, 0);
  assert.throws(() => observe({ values: { introducedDefects: 1 } }), /Incomplete adoption quality/);
  assert.throws(() => observe({ values: { reviewInspectionHours: 1 } }), /Unreconciled adoption inspection/);
  assert.throws(() => observe({ values: { introducedDefects: 1 },
    settled: [{ status: "fixed", introducedAt: 3600, fixedAt: 3599 }] }), /Invalid adoption defect exposure/);
});
