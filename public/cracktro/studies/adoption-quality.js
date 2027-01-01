import { group, ratio, sum } from "../../engine/modules/experiment-statistics.js";
import { HOUR } from "../../engine/modules/playbooks/calendar.js";
import { linesForRegions } from "../../engine/modules/playbooks/coding.js";
import { MAX_SETTLED_DEFECTS } from "../../engine/modules/playbooks/testing-state.js";
import { isPlayerObservableDefect } from "../../engine/modules/testing-model.js";
import { defectKey, reconcileDefectPopulation, validateDefectIdentity } from "../../engine/modules/defect-identity.js";

const severityCounts = defects => group(defects, d => d.severity, rows => rows.length);

function evidenceCount(defect) {
  if (!Array.isArray(defect.evidence)) return null;
  const archived = defect.archivedEvidenceCount ?? 0;
  const receiptCount = Object.keys(defect.evidenceReceipts ?? {}).length;
  if (!Number.isSafeInteger(archived) || archived < 0 || archived !== receiptCount) return null;
  return archived + defect.evidence.length;
}

function defectLineage(testing, records, taskReceipts = {}) {
  const assessmentReceiptsObserved = Array.isArray(taskReceipts.assessments);
  const claimReceiptsObserved = Array.isArray(taskReceipts.claims);
  const assessments = assessmentReceiptsObserved ? taskReceipts.assessments : [];
  const claims = claimReceiptsObserved ? taskReceipts.claims : [];
  const repairReceiptsObserved = Array.isArray(testing.repairs);
  const testingRepairs = repairReceiptsObserved ? testing.repairs : [];
  const population = testing.population ?? {};
  const unqualifiedRepairAttempts = testingRepairs.filter(attempt =>
    typeof attempt?.repairId !== "string" || !attempt.repairId ||
    typeof attempt.targetId !== "string" || !attempt.targetId ||
    typeof (attempt.repositoryId ?? attempt.repository) !== "string" ||
    !(attempt.repositoryId ?? attempt.repository)).length;
  const pullTasks = new Map();
  const assessmentRows = [];
  let invalidAssessments = 0;
  for (const row of assessments) {
    if (typeof row?.pull !== "string" || !row.pull || typeof row.target !== "string" || !row.target ||
        !Array.isArray(row.defects)) {
      invalidAssessments++;
      continue;
    }
    if (pullTasks.has(row.pull)) throw new Error(`Duplicate adoption task assessment for ${row.pull}`);
    pullTasks.set(row.pull, row.target);
    assessmentRows.push(row);
  }

  const repairsByKey = new Map();
  const repairHistoryComplete = repairReceiptsObserved && testingRepairs.length < MAX_SETTLED_DEFECTS &&
    (testing.archivedTotals?.repairLatencyCount ?? 0) === 0 && unqualifiedRepairAttempts === 0;
  for (const attempt of testingRepairs) {
    const repositoryId = attempt.repositoryId ?? attempt.repository;
    if (typeof attempt.repairId !== "string" || !attempt.repairId ||
        typeof attempt.targetId !== "string" || !attempt.targetId ||
        typeof repositoryId !== "string" || !repositoryId) continue;
    const key = JSON.stringify([repositoryId, attempt.targetId, attempt.repairId]);
    if (repairsByKey.has(key)) throw new Error(`Duplicate adoption repair attempt ${attempt.repairId}`);
    repairsByKey.set(key, attempt);
  }

  const identityRows = [];
  const recordsByKey = new Map();
  const recordsByPullAndDefect = new Map();
  let missingIdentityCount = 0;
  for (const record of records) {
    if (!record.identity) {
      missingIdentityCount++;
      continue;
    }
    const identity = validateDefectIdentity(record.identity);
    if (record.id != null && record.id !== identity.defectId) throw new Error("Adoption defect identity does not match its record");
    const key = defectKey(identity);
    if (recordsByKey.has(key)) throw new Error(`Duplicate adoption defect identity ${identity.defectId}`);
    const repairKey = identity.originatingRepairId
      ? JSON.stringify([identity.repositoryId, identity.originatingChangeId, identity.originatingRepairId])
      : null;
    const repair = repairKey ? repairsByKey.get(repairKey) ?? null : null;
    const repairIntroductionRecorded = Boolean(repair &&
      Array.isArray(repair.introducedDefectIds) && repair.introducedDefectIds.includes(identity.defectId));
    const taskId = pullTasks.get(identity.originatingChangeId) ?? null;
    const observations = evidenceCount(record);
    const originRevision = Number(identity.originatingRevision);
    const latestTestingRevision = Number(record.codeRevision);
    const carriedForwardToLaterRevision = Number.isSafeInteger(originRevision) &&
      Number.isSafeInteger(latestTestingRevision) ? latestTestingRevision > originRevision : null;
    const introducedByRepair = Boolean(identity.originatingRepairId);
    const introductionKind = introducedByRepair
      ? repairIntroductionRecorded ? "repair" : repair ? "repair-attempt-unreconciled" : "repair-attempt-unobserved"
      : taskId ? "initial-implementation" : "unclassified";
    const row = {
      defectKey: key,
      defectId: identity.defectId,
      taskId,
      pullId: identity.originatingChangeId,
      originRevision: identity.originatingRevision,
      latestTestingRevision: Number.isSafeInteger(latestTestingRevision) ? latestTestingRevision : null,
      carriedForwardToLaterRevision,
      originatingRepairId: identity.originatingRepairId ?? null,
      introductionKind,
      parentDefectId: identity.parentDefectId ?? null,
      parentRetained: identity.parentDefectId == null ? null :
        recordsByKey.has(defectKey({ ...identity, defectId: identity.parentDefectId })),
      observationCount: observations,
      repeatedObservationCount: observations == null ? null : Math.max(0, observations - 1),
    };
    identityRows.push(row);
    recordsByKey.set(key, { identity, record, row });
    recordsByPullAndDefect.set(JSON.stringify([
      identity.repositoryId, identity.originatingChangeId, identity.defectId,
    ]), { identity, record, row });
  }

  // Resolve parent references after indexing all retained identities.
  for (const row of identityRows) {
    if (row.parentDefectId == null) continue;
    const record = recordsByKey.get(row.defectKey);
    row.parentRetained = recordsByKey.has(defectKey({
      ...record.identity,
      defectId: row.parentDefectId,
    }));
  }

  const taskRows = new Map();
  const claimsByTask = new Map();
  for (const claim of claims) {
    if (typeof claim?.target === "string" && claim.target) {
      claimsByTask.set(claim.target, (claimsByTask.get(claim.target) ?? 0) + 1);
    }
  }
  for (const assessment of assessmentRows) {
    const taskId = assessment.target;
    if (!taskRows.has(taskId)) taskRows.set(taskId, {
      taskId, assessedPulls: [],
      implementationClaimEvents: claimReceiptsObserved ? claimsByTask.get(taskId) ?? 0 : null,
      introducedDefectIds: [],
    });
    taskRows.get(taskId).assessedPulls.push(assessment.pull);
  }
  for (const row of identityRows) {
    if (row.taskId != null) {
      const task = taskRows.get(row.taskId);
      task?.introducedDefectIds.push(row.defectId);
    }
  }
  for (const task of taskRows.values()) task.introducedDefectCount = task.introducedDefectIds.length;

  const initialReconciliation = assessmentRows.map(assessment => {
    const observed = identityRows.filter(row => row.pullId === assessment.pull && row.originatingRepairId == null).length;
    const expected = assessment.defects.length;
    return {
      taskId: assessment.target, pullId: assessment.pull, expected, observed,
      status: expected === observed ? "reconciled" : "incomplete",
    };
  });
  const allIdentityRecordsPresent = missingIdentityCount === 0 && identityRows.length === records.length;
  const allDefectsTaskLinked = identityRows.every(row => row.taskId != null);
  const taskReceiptsComplete = assessmentReceiptsObserved && invalidAssessments === 0 &&
    assessmentRows.length === assessments.length;

  const revisionCounts = new Map();
  for (const row of identityRows) {
    revisionCounts.set(row.originRevision, (revisionCounts.get(row.originRevision) ?? 0) + 1);
  }
  const byOriginRevision = Object.fromEntries([...revisionCounts].sort(([left], [right]) => left.localeCompare(right)));
  const repairExposureRows = [];
  const inheritedTargetKeys = new Set();
  let unresolvedRepairTargets = 0;
  for (const attempt of testingRepairs) {
    const repositoryId = attempt.repositoryId ?? attempt.repository;
    if (typeof repositoryId !== "string" || typeof attempt.targetId !== "string") continue;
    const fromRevision = Number(attempt.fromRevision);
    const targetIds = Array.isArray(attempt.targetDefectIds) ? attempt.targetDefectIds : [];
    const targets = targetIds.map(defectId => recordsByPullAndDefect.get(JSON.stringify([
      repositoryId, attempt.targetId, defectId,
    ])) ?? null);
    const sameRevisionTargets = targets.filter(target =>
      target && Number.isSafeInteger(fromRevision) &&
      Number(target.identity.originatingRevision) === fromRevision);
    const inheritedTargets = targets.filter(target =>
      target && Number.isSafeInteger(fromRevision) &&
      Number(target.identity.originatingRevision) < fromRevision);
    const unknownOriginTargets = targets.filter(target =>
      target && !Number.isSafeInteger(Number(target.identity.originatingRevision)));
    for (const target of inheritedTargets) inheritedTargetKeys.add(target.row.defectKey);
    unresolvedRepairTargets += targets.filter(target => target == null).length;

    const introduced = identityRows.filter(row => {
      const identity = recordsByKey.get(row.defectKey).identity;
      return identity.originatingRepairId === attempt.repairId &&
        identity.originatingChangeId === attempt.targetId && identity.repositoryId === repositoryId;
    });
    const receiptIds = Array.isArray(attempt.introducedDefectIds) ? attempt.introducedDefectIds : null;
    const introducedIdsMatch = receiptIds != null &&
      receiptIds.length === new Set(receiptIds).size &&
      introduced.length === receiptIds.length &&
      introduced.every(row => receiptIds.includes(row.defectId));
    repairExposureRows.push({
      repairAttemptId: attempt.repairId,
      taskId: pullTasks.get(attempt.targetId) ?? null,
      pullId: attempt.targetId,
      fromRevision: attempt.fromRevision ?? null,
      resultingRevision: attempt.resultingRevision ?? null,
      targetDefectCount: targetIds.length,
      inheritedTargetCount: inheritedTargets.length,
      sameRevisionTargetCount: sameRevisionTargets.length,
      unknownOriginTargetCount: unknownOriginTargets.length,
      unresolvedTargetCount: targets.filter(target => target == null).length,
      introducedDefectCount: introduced.length,
      introductionReconciled: introducedIdsMatch,
    });
  }
  const repairIntroductions = identityRows.filter(row => row.originatingRepairId != null);
  const linkedRepairIntroductions = repairIntroductions.filter(row => {
    const identity = recordsByKey.get(row.defectKey).identity;
    const attempt = repairsByKey.get(JSON.stringify([
      identity.repositoryId, row.pullId, row.originatingRepairId,
    ]));
    return Array.isArray(attempt?.introducedDefectIds) && attempt.introducedDefectIds.includes(row.defectId);
  });
  const repairIntroductionsWithoutAttempt = repairIntroductions.filter(row =>
    !repairsByKey.has(JSON.stringify([
      recordsByKey.get(row.defectKey).identity.repositoryId, row.pullId, row.originatingRepairId,
    ])));
  const unreconciledRepairIntroductions = repairIntroductions.filter(row =>
    !repairIntroductionsWithoutAttempt.includes(row) && !linkedRepairIntroductions.includes(row));
  const repairIntroductionAttributionComplete = missingIdentityCount === 0 &&
    repairIntroductionsWithoutAttempt.length === 0 && unreconciledRepairIntroductions.length === 0 &&
    repairExposureRows.every(row => row.introductionReconciled);
  const carriedForwardDefects = identityRows.filter(row => row.carriedForwardToLaterRevision === true);
  const observationCountsComplete = missingIdentityCount === 0 &&
    identityRows.every(row => row.observationCount != null);
  const resolvedPreMerge = population.resolved ?? 0;
  const escapedToMerge = population.escaped ?? 0;
  const populationReconciliation = {
    ...reconcileDefectPopulation({
      introduced: population.introduced,
      reopened: population.reopened,
      resolved: resolvedPreMerge + escapedToMerge,
      retired: population.retired,
      activeEnd: records.length
        ? records.filter(record => !record.status || !["fixed", "escaped", "retired"].includes(record.status)).length
        : 0,
    }),
    resolvedPreMerge,
    escapedToMerge,
    archived: {
      resolved: population.archivedResolved ?? 0,
      escaped: population.archivedEscaped ?? 0,
      retired: population.archivedRetired ?? 0,
    },
  };

  return {
    protocol: "repotown.adoption-defect-lineage/v1",
    uniqueIntroductions: identityRows.length,
    unattributedDefects: { total: missingIdentityCount, taskUnlinked: identityRows.filter(row => row.taskId == null).length },
    defects: identityRows,
    taskExposure: {
      status: !assessmentReceiptsObserved ? "unobserved" : invalidAssessments ? "incomplete" : "observed",
      assessedPulls: assessmentRows.length,
      distinctTasks: taskRows.size,
      claimedTaskCount: claimReceiptsObserved ? claimsByTask.size : null,
      unassessedClaimedTaskCount: claimReceiptsObserved
        ? [...claimsByTask.keys()].filter(taskId => !taskRows.has(taskId)).length : null,
      introducedDefectsPerAssessedPull: taskReceiptsComplete && allIdentityRecordsPresent && allDefectsTaskLinked
        ? ratio(identityRows.length, assessmentRows.length) : null,
      introducedDefectsPerTask: taskReceiptsComplete && allIdentityRecordsPresent && allDefectsTaskLinked
        ? ratio(identityRows.length, taskRows.size) : null,
      byTask: [...taskRows.values()],
      initialAssessmentReconciliation: {
        status: !assessmentReceiptsObserved ? "unobserved" :
          invalidAssessments ? "incomplete" :
          initialReconciliation.every(row => row.status === "reconciled") ? "reconciled" : "incomplete",
        rows: initialReconciliation,
        invalidAssessmentReceipts: invalidAssessments,
      },
      implementationClaimsObserved: claimReceiptsObserved ? claims.length : null,
      implementationAttemptAttribution: {
        count: null,
        status: "unobserved",
        reason: "Claim receipts identify task and claim event but do not join a claim to the resulting pull, revision, or defect.",
      },
    },
    revisionExposure: {
      introductionsByOriginRevision: byOriginRevision,
      observedOriginRevisionCount: Object.keys(byOriginRevision).length,
      exposedRevisionDenominator: null,
      rate: null,
      reason: "Receipts identify defect-origin revisions but do not enumerate all exposed revisions, including revisions with no defects.",
    },
    inheritedFindings: {
      carriedForwardDefectCount: carriedForwardDefects.length,
      carriedForwardDefects: carriedForwardDefects.map(row => ({
        defectId: row.defectId, taskId: row.taskId, pullId: row.pullId,
        originRevision: row.originRevision, latestTestingRevision: row.latestTestingRevision,
      })),
      repairTargetExposureCount: repairExposureRows.reduce((count, row) => count + row.inheritedTargetCount, 0),
    },
    repairAttemptExposure: {
      status: repairHistoryComplete ? "complete" : repairReceiptsObserved ? "partial" : "unobserved",
      observedAttemptCount: repairReceiptsObserved ? testingRepairs.length : null,
      unqualifiedAttemptCount: repairReceiptsObserved ? unqualifiedRepairAttempts : null,
      complete: repairHistoryComplete,
      attemptDenominator: repairHistoryComplete ? testingRepairs.length : null,
      introductionsPerAttempt: repairHistoryComplete && repairIntroductionAttributionComplete
        ? ratio(linkedRepairIntroductions.length, testingRepairs.length) : null,
      linkedIntroductions: linkedRepairIntroductions.length,
      introductionsWithUnobservedAttempt: repairIntroductionsWithoutAttempt.length,
      unreconciledIntroductions: unreconciledRepairIntroductions.length,
      inheritedDefectCount: repairReceiptsObserved ? inheritedTargetKeys.size : null,
      inheritedFindingAttemptExposures: repairReceiptsObserved
        ? repairExposureRows.reduce((count, row) => count + row.inheritedTargetCount, 0) : null,
      unresolvedTargetReferences: repairReceiptsObserved ? unresolvedRepairTargets : null,
      byAttempt: repairReceiptsObserved ? repairExposureRows : null,
      reason: !repairHistoryComplete
        ? "The complete repair-attempt denominator is unavailable because attempt receipts are missing, capped, archived, or unqualified."
        : !repairIntroductionAttributionComplete
          ? "The repair-introduction numerator is incomplete because defect identities or attempt attribution do not reconcile."
          : null,
    },
    observations: {
      count: observationCountsComplete
        ? identityRows.reduce((count, row) => count + row.observationCount, 0) : null,
      repeatedAfterFirst: observationCountsComplete
        ? identityRows.reduce((count, row) => count + row.repeatedObservationCount, 0) : null,
      complete: observationCountsComplete,
      uniqueIdentity: "A distinct testing evidence receipt tuple; confirmation is a transition, not another observation.",
    },
    reopenedFindings: {
      count: null,
      status: "unobserved",
      storedPopulationCounter: Number.isSafeInteger(testing.population?.reopened)
        ? testing.population.reopened : null,
      reason: "The lifecycle counter is retained for conservation, but no native event receipt identifies a transition that reopens a previously resolved finding.",
    },
    populationReconciliation,
  };
}

// Escape is a merge event. Discovery alone does not remove a defect from risk.
function exposure(d, cutoff) {
  const end = d.status === "escaped" ? d.escapedAt : d.status === "fixed" ? d.fixedAt :
    d.status === "retired" ? d.retiredAt : cutoff;
  if (!Number.isFinite(d.introducedAt) || !Number.isFinite(end) || d.introducedAt < 0 ||
      end < d.introducedAt || end > cutoff) throw new Error("Invalid adoption defect exposure");
  return end - d.introducedAt;
}

// Include unassigned revisions and pulls with no defects, not just reviewed changes.
function productionExposure(world, stats, reviewLedger) {
  const initial = new Map(reviewLedger.requests.filter(r => r.revision === 0).map(r => [r.pull, r]));
  const pulls = world.playbooks.repairs().map(p => {
    const entity = world.model.byId.get(p.id);
    const request = initial.get(p.id);
    return {
      pull: p.id, initialRequestedAt: request?.requestedAt ?? null, author: request?.author ?? null,
      nominalLines: entity?.work?.regions ? linesForRegions(entity.work.regions.length) : null,
      initialLines: p.initialSize, changedLines: entity?.size ?? null,
      revisions: p.revisions, regressions: p.regressions,
      remainingKnownMinutes: p.state === "open" ? p.remainingMinutes : 0,
    };
  });
  return { protocol: "repotown.adoption-production/v1", pulls, ciRetries: stats.retries, repairs: stats.repairs };
}

export function adoptionQuality(world, values, service, { includeLineage = false, includeProduction = false, taskReceipts = {} } = {}) {
  const { now, stats, testing, merges, reviewLedger } = world.playbooks.save();
  const { introducedDefects, escapedDefects, cleanMerges, reviewInspectionHours } = values;
  const open = testing.defects.flatMap(([, defects]) => defects);
  const escaped = testing.resolvedDefects.filter(d => d.status === "escaped");
  const introduced = [...open, ...testing.resolvedDefects, ...testing.retiredDefects];
  if (introduced.length !== introducedDefects || escaped.length !== escapedDefects ||
      merges.length !== values.merges || cleanMerges + values.defectiveMerges !== values.merges)
    throw new Error("Incomplete adoption quality history");

  const { attempts } = service;
  const verdicts = attempts.filter(a => a.verdict != null);
  const inspectionSeconds = sum(attempts.map(a => a.inspectionSeconds));
  if (verdicts.length !== values.reviewEvents || inspectionSeconds / HOUR !== reviewInspectionHours ||
      verdicts.some(a => !Number.isSafeInteger(a.discoveries) || a.discoveries < 0))
    throw new Error("Unreconciled adoption inspection evidence");
  // Verdict findings include manual and exploratory first discoveries on the
  // same inspection, unlike the narrower firstDiscoverySource === "review".
  const inspectionDiscoveries = sum(verdicts.map(a => a.discoveries));
  const latentOpenDefects = open.filter(d => !isPlayerObservableDefect(d)).length;
  const hiddenEscapes = escaped.filter(d => !isPlayerObservableDefect(d)).length;
  const deliveredUnits = stats.issuesDelivered;
  const result = {
    values: {
      deliveredUnits,
      escapedDefectsPerAcceptedChange: ratio(escapedDefects, values.merges),
      escapedDefectsPerDeliveredUnit: ratio(escapedDefects, deliveredUnits),
      escapeProbability: ratio(escapedDefects, introducedDefects),
      cleanAcceptanceRate: ratio(cleanMerges, values.merges),
      inspectionDiscoveries, discoveriesPerInspectionHour: ratio(inspectionDiscoveries, reviewInspectionHours),
      partialInspectionHours: sum(attempts.filter(a => a.partial).map(a => a.inspectionSeconds)) / HOUR,
      latentOpenDefects, hiddenEscapes, outstandingLatentDefects: latentOpenDefects + hiddenEscapes,
      censoredDefects: open.length, defectHoursAtRisk: sum(introduced.map(d => exposure(d, now))) / HOUR,
      acceptedChangeObservationHours: sum(merges.map(m => now - m.time)) / HOUR,
    },
    latent: ["introducedDefects", "escapedDefects", "escapedSeverity", "cleanMerges", "defectiveMerges",
      "detectionFraction", "escapeFraction", "escapeProbability", "escapedDefectsPerAcceptedChange", "escapedDefectsPerDeliveredUnit",
      "cleanAcceptanceRate", "latentOpenDefects", "hiddenEscapes", "outstandingLatentDefects", "censoredDefects",
      "defectHoursAtRisk", "severityDistribution"],
    severityDistribution: {
      scale: "Testing defect severity, not the native escapedSeverity point total",
      introduced: severityCounts(introduced), escaped: severityCounts(escaped),
    },
    denominators: {
      acceptedChanges: values.merges, deliveredIssues: deliveredUnits, introducedDefects,
      activeInspectionHours: reviewInspectionHours,
    },
    censoring: {
      cutoffSeconds: now, openPulls: values.openPulls, pendingVerifications: values.pendingVerifications,
      openDefects: open.length, pendingInspections: attempts.filter(a => a.status === "right_censored").length,
      exposure: "Defects: introduction to escape, fix, retirement or cutoff. Accepted changes: merge to cutoff.",
      interpretation: "Open defects are right-censored for escape. Rates include only events through cutoff and all partial inspection time.",
    },
  };
  if (includeLineage === true) result.lineage = defectLineage(testing, introduced, taskReceipts);
  if (includeProduction === true) result.production = productionExposure(world, stats, reviewLedger);
  return result;
}
