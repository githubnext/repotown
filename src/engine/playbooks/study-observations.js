import { reconcileHumanAccounting } from "./human-accounting.js";
import { openPullCount } from "./review-queue-measurement.js";

export const secondsToMinutes = seconds => (Number(seconds) || 0) / 60;
export const secondsToHours = seconds => (Number(seconds) || 0) / 3600;

/**
 * Activity-weighted cognitive participation across employed developers in `targetIds`
 * (or all employed actors when `targetIds` is omitted).
 */
export function computeActivityCognitiveParticipation(actors = [], targetIds = null) {
  const filterSet = targetIds?.length ? new Set(targetIds) : null;
  const selected = actors.filter(a => a && (!filterSet || filterSet.has(a.id)));
  let totalHours = 0;
  let weighted = 0;
  for (const actor of selected) {
    const hours = Object.values(actor.developerActivities?.hours ?? {}).reduce((a, b) => a + b, 0);
    const share = actor.developerMeasurements?.cognitiveParticipation ?? 0;
    totalHours += hours;
    weighted += share * hours;
  }
  return totalHours ? weighted / totalHours : 0;
}

/**
 * Shared read-only town study observation projection consumed by AI Trust,
 * Augmented Developer Studies (H–J), Verification K1–K8, and gameplay diagnostics.
 * Never mutates simulation state or consumes random draws.
 */
export function observeTownStudyCommon(world, { authorIds = [], reviewerIds = [] } = {}) {
  const snap = world.playbooks.snapshot();
  const {
    stats,
    payroll,
    error,
    humanAccounting = null,
    reviewLedger = { requests: [], events: [], obligations: [], reconciliation: null, blockerSeconds: {} },
  } = snap;
  if (error || world.errors?.length) throw new Error(error ?? JSON.stringify(world.errors));

  const entities = world.model.entities ?? [...world.model.byId.values()];
  const openPulls = openPullCount(entities);
  const unfinishedDemand = entities.filter(e => e.kind === "issue" && e.state === "open").length;
  const organization = world.playbooks.organization();
  const employedActors = organization?.actors.filter(a => a.employed) ?? [];
  const resolvedReviewers = reviewerIds.length
    ? reviewerIds
    : employedActors.map(a => a.id).filter(id => !authorIds.includes(id));

  const cognitiveParticipation = computeActivityCognitiveParticipation(employedActors, authorIds);
  const humanReconciliation = reconcileHumanAccounting(humanAccounting, {
    authorIds,
    reviewerIds: resolvedReviewers,
  });

  const rec = reviewLedger.reconciliation ?? {
    pulls: { start: 0, arrived: 0, completed: 0, withdrawn: 0, superseded: 0, reopened: 0, invalidated: 0, end: 0, residual: 0 },
    revisions: { start: 0, arrived: 0, completed: 0, withdrawn: 0, superseded: 0, reopened: 0, invalidated: 0, end: 0, residual: 0 },
    obligations: { start: 0, arrived: 0, completed: 0, withdrawn: 0, superseded: 0, reopened: 0, invalidated: 0, end: 0, residual: 0 },
    unattributedObligations: 0,
  };
  const archived = reviewLedger.archived ?? {};
  const totalRequests = reviewLedger.requests.length + (archived.terminalRequests ?? 0);
  const pendingReviewRequests = reviewLedger.requests.filter(row => row.status === "open" && row.firstReviewAt == null).length;
  const totalEvents = reviewLedger.events.length + (archived.events ?? 0);
  const waitingSeconds = (archived.waitingSeconds ?? 0) +
    reviewLedger.requests.reduce((sum, r) => sum + (r.waitingSeconds ?? 0), 0);
  const obligationWaitingSeconds = (archived.obligationWaitingSeconds ?? 0) +
    reviewLedger.requests.reduce((sum, r) => sum + (r.obligationWaitingSeconds ?? 0), 0);
  const inspectionSeconds = (archived.activeInspectionSeconds ?? 0) +
    reviewLedger.requests.reduce((sum, r) => sum + (r.activeInspectionSeconds ?? 0), 0);
  const serviceSeconds = (archived.serviceOccupationSeconds ?? 0) +
    reviewLedger.requests.reduce((sum, r) => sum + (r.serviceOccupationSeconds ?? 0), 0);
  const blockerHours = Object.fromEntries(
    Object.entries(reviewLedger.blockerSeconds ?? {}).map(([code, sec]) => [code, secondsToHours(sec)]),
  );
  const onShiftBlockerHours = Object.fromEntries(
    Object.entries(reviewLedger.onShiftBlockerSeconds ?? {}).map(([code, sec]) => [code, secondsToHours(sec)]),
  );
  const obligationBlockerHours = Object.fromEntries(
    Object.entries(reviewLedger.obligationBlockerSeconds ?? {}).map(([code, sec]) => [code, secondsToHours(sec)]),
  );

  const reviewQueueReconciliation = {
    pulls: rec.pulls,
    revisions: rec.revisions,
    obligations: rec.obligations,
    unattributedObligations: rec.unattributedObligations ?? 0,
    reviewWaitingHours: secondsToHours(waitingSeconds),
    reviewObligationWaitingHours: secondsToHours(obligationWaitingSeconds),
    reviewInspectionHours: secondsToHours(inspectionSeconds),
    reviewServiceOccupationHours: secondsToHours(serviceSeconds),
    blockerHours,
    onShiftBlockerHours,
    obligationBlockerHours,
  };

  return {
    stats,
    payroll,
    employedActors,
    openPulls,
    unfinishedDemand,
    merges: stats.merges,
    cleanMerges: stats.managedMerges - stats.defectiveMerges,
    defectiveMerges: stats.defectiveMerges,
    reviewHours: secondsToHours(stats.reviewSeconds),
    steeringHours: secondsToHours(stats.steeringSeconds),
    inferenceCost: stats.tokenCost / 100000,
    cognitiveParticipation,
    reviewLedger,
    reviewRequests: totalRequests,
    pendingReviewRequests,
    reviewEvents: totalEvents,
    humanReconciliation,
    reviewQueueReconciliation,
    qualityMeasurements: snap.testing?.qualityMeasurements ?? null,
    qualityEconomicReconciliation: snap.testing?.economicReconciliation ?? null,
  };
}

const SHARED_OBSERVABLE_QUALITY_METRICS = [
  "confirmedDefects", "firstDiscoveries", "totalConfirmations", "distinctConfirmations",
  "independentConfirmations", "unknownIndependence", "correlatedConfirmations",
  "duplicateDiscoveryEffortHours", "confirmedFalseAlarms", "diagnosisLatencyHours",
  "repairLatencyHours", "verificationLatencyHours", "incidents", "regressions",
  "residualDefects", "discoveryEfficiency",
];

export const FAMILY_COMPARABLE_METRICS = Object.freeze({
  "native-town": Object.freeze([
    "merges", "cleanMerges", "openPulls", "unfinishedDemand", "humanHours", "reviewHours",
    "steeringHours", "scheduledAuthorHours", "scheduledReviewerHours", "blockedHours",
    "idleHours", "accountingResidualHours", "obligationEnd", "obligationResidual",
    "escapedDefects", ...SHARED_OBSERVABLE_QUALITY_METRICS,
  ]),
  "ai-trust": Object.freeze([
    "merges", "openPulls", "backlog", "delegations", "verified", "reviewHours",
    "steeringHours", "cognitiveParticipation", "trust",
    ...SHARED_OBSERVABLE_QUALITY_METRICS,
  ]),
  "developer-study": Object.freeze([
    "merges", "cleanMerges", "openPulls", "unfinishedDemand", "backlog", "delegations",
    "verified", "humanHours", "reviewHours", "steeringHours", "cognitiveParticipation",
    "scheduledAuthorHours", "scheduledReviewerHours", "blockedHours", "idleHours",
    "accountingResidualHours", "obligationEnd", "obligationResidual",
    "escapedDefects", ...SHARED_OBSERVABLE_QUALITY_METRICS,
  ]),
  "testing-effectiveness": Object.freeze([
    "escapedDefects", "productionQuality", "testingCost", "netRoi",
    ...SHARED_OBSERVABLE_QUALITY_METRICS,
  ]),
  "enterprise-twin": Object.freeze([
    "clean", "reviewQueue", "reviewWaitMean", "runnerWaitMean", "credits", "debt",
  ]),
  "campaign-portfolio": Object.freeze([
    "clean", "credits", "runnerHours", "suspended", "alerts",
  ]),
  "offline-actions": Object.freeze([
    "completed", "success", "runnerWaitMinutes", "runnerHours", "cost",
  ]),
});

export const UNSUPPORTED_CROSS_MODEL_COMPARISONS = Object.freeze([
  Object.freeze({
    id: "human-calendar-vs-budget-share",
    families: Object.freeze(["testing-effectiveness", "developer-study"]),
    metrics: Object.freeze(["scheduledAuthorHours", "scheduledReviewerHours", "testingAllocation"]),
    reason: "Standalone testing-effectiveness studies allocate fractional testing effort budgets without individual developer shift calendars.",
  }),
  Object.freeze({
    id: "testing-usd-vs-scheduler-hours",
    families: Object.freeze(["testing-effectiveness", "native-town"]),
    metrics: Object.freeze(["testingCost", "humanHours"]),
    reason: "Testing ledger USD valuations monetize testing labor in the cost domain and must not be summed with or compared directly as scheduler human hours.",
  }),
  Object.freeze({
    id: "latent-ground-truth-vs-observable-stock",
    families: Object.freeze(["testing-effectiveness", "native-town"]),
    metrics: Object.freeze(["introducedDefects", "confirmedDefects"]),
    reason: "Privileged ground-truth defect introduction counts include undiscovered latent faults that are unobservable to players and NPCs.",
  }),
  Object.freeze({
    id: "aggregate-queue-vs-review-obligations",
    families: Object.freeze(["enterprise-twin", "developer-study"]),
    metrics: Object.freeze(["reviewQueue", "obligationEnd"]),
    reason: "Enterprise digital twin queues aggregate unattributed work items rather than individual actor-attributed GitHub review obligations.",
  }),
]);

/**
 * Pure diagnostic adapter answering the nine Section 10 operator & scientific questions
 * directly from simulation snapshots without reconstructing simulator behavior.
 */
export function explainTownResourceState(world, { authorIds = [], reviewerIds = [] } = {}) {
  const common = observeTownStudyCommon(world, { authorIds, reviewerIds });
  const snap = world.playbooks.snapshot();
  const human = snap.humanAccounting;
  const resolvedReviewers = reviewerIds.length
    ? reviewerIds
    : common.employedActors.map(a => a.id).filter(id => !authorIds.includes(id));

  return {
    developerDay(actorId) {
      const row = human?.actors?.[actorId];
      if (!row) return null;
      return {
        actorId,
        scheduledHours: secondsToHours(row.scheduledSeconds),
        occupiedHours: secondsToHours(row.occupiedSeconds),
        blockedHours: secondsToHours(row.blockedSeconds),
        idleHours: secondsToHours(row.idleSeconds),
        reusableIdleHours: secondsToHours(row.reusableIdleSeconds),
        productiveHours: secondsToHours(row.productiveSeconds),
        residualSeconds: row.residualSeconds,
        byActivityHours: Object.fromEntries(
          Object.entries(row.byActivity).map(([k, v]) => [k, secondsToHours(v)]),
        ),
        blockedByReasonHours: Object.fromEntries(
          Object.entries(row.blockedByReason).map(([k, v]) => [k, secondsToHours(v)]),
        ),
      };
    },
    reviewerAvailability(reviewerId) {
      const knownPerson = world.model.people?.some(p => p.id === reviewerId) ||
        world.model.byId?.get(reviewerId)?.kind === "person";
      if (!knownPerson) return { reviewerId, available: false, reason: "Unknown reviewer" };
      const orgProjects = world.playbooks.organization()?.projects ?? [];
      const activeProject = orgProjects.find(j => j.owner === reviewerId || j.recipient === reviewerId);
      const status = world.playbooks.status(reviewerId);
      if (!status) {
        if (activeProject) return { reviewerId, available: false, reason: "Investing in community", doing: null, awaitingCI: null };
        return { reviewerId, available: false, reason: "Unassigned from active playbooks", doing: null, awaitingCI: null };
      }
      const steeringSession = status.sessions?.find(s => ["brief", "ask", "verify"].includes(s.phase));
      const unavailableReason = activeProject
        ? "Investing in community"
        : status.reason === "Not participating" || status.reason === "Investing in community" || status.reason === "Waiting for a safe stop"
          ? status.reason
          : status.paused ?? (status.doing
            ? `Occupied with ${status.doing.action} on ${status.doing.target}`
            : steeringSession ? "Steering an agent" : null);
      return {
        reviewerId,
        available: unavailableReason === null,
        reason: unavailableReason,
        doing: status.doing,
        awaitingCI: status.awaitingCI,
      };
    },
    dispatchableReviewObligations() {
      const openEntities = world.model.entities.filter(e => e.kind === "pull" && e.state === "open");
      const dispatchable = [];
      for (const e of openEntities) {
        const info = world.playbooks.inspect(e.id);
        if (!info?.reviewEligibility) continue;
        const availableOffers = info.reviewEligibility.reviewers.filter(r => r.offerAvailable).map(r => r.id);
        if (availableOffers.length) {
          dispatchable.push({ pullId: e.id, head: info.head, availableReviewers: availableOffers });
        }
      }
      return dispatchable;
    },
    taskBlockers(workItemId) {
      const info = world.playbooks.inspect(workItemId);
      const reqs = common.reviewLedger.requests.filter(r => r.pull === workItemId);
      const latest = reqs.at(-1) ?? null;
      return {
        workItemId,
        inspectorReason: info?.reason ?? null,
        currentBlockers: latest?.currentBlockers ?? [],
        observedBlockers: latest?.observedBlockers ?? [],
        blockerSeconds: latest?.blockerSeconds ?? {},
      };
    },
    reviewerRepairShare(ids = resolvedReviewers) {
      let scheduled = 0, repair = 0, reviewOcc = 0;
      for (const id of ids) {
        const a = human?.actors?.[id];
        if (!a) continue;
        scheduled += a.scheduledSeconds;
        repair += a.byActivity.repair ?? 0;
        reviewOcc += (a.byActivity["review-preparation"] ?? 0) + (a.byActivity.inspection ?? 0);
      }
      return {
        reviewerIds: ids,
        scheduledReviewerHours: secondsToHours(scheduled),
        reviewerRepairHours: secondsToHours(repair),
        reviewerReviewOccupationHours: secondsToHours(reviewOcc),
        repairShareOfScheduled: scheduled ? repair / scheduled : 0,
      };
    },
    engineeringHoursReconciliation() {
      return common.humanReconciliation;
    },
    deliveryBottleneck() {
      const onShift = common.reviewQueueReconciliation.onShiftBlockerHours ?? {};
      const wallClock = common.reviewQueueReconciliation.blockerHours ?? {};
      const onShiftEntries = Object.entries(onShift).sort((a, b) => b[1] - a[1]);
      const wallEntries = Object.entries(wallClock).sort((a, b) => b[1] - a[1]);
      return {
        topReviewBlocker: onShiftEntries[0]?.[0] ?? wallEntries[0]?.[0] ?? null,
        topReviewBlockerHours: onShiftEntries[0]?.[1] ?? wallEntries[0]?.[1] ?? 0,
        topWallClockReviewBlocker: wallEntries[0]?.[0] ?? null,
        topWallClockReviewBlockerHours: wallEntries[0]?.[1] ?? 0,
        reviewWaitingHours: common.reviewQueueReconciliation.reviewWaitingHours,
        reviewObligationWaitingHours: common.reviewQueueReconciliation.reviewObligationWaitingHours,
        ciDebtHours: secondsToHours(snap.stats.ciDebtSeconds),
        payrollAvailable: snap.payroll.available,
        onShiftBlockerHours: onShift,
        blockerHours: wallClock,
      };
    },
    conservesHumanTime() {
      return {
        conserved: (human?.residualSeconds ?? 0) === 0,
        scheduledSeconds: human?.scheduledSeconds ?? 0,
        occupiedSeconds: human?.occupiedSeconds ?? 0,
        blockedSeconds: human?.blockedSeconds ?? 0,
        idleSeconds: human?.idleSeconds ?? 0,
        residualSeconds: human?.residualSeconds ?? 0,
      };
    },
    comparableMeasurements(familyA, familyB) {
      const a = FAMILY_COMPARABLE_METRICS[familyA] ?? [];
      const bSet = new Set(FAMILY_COMPARABLE_METRICS[familyB] ?? []);
      return a.filter(m => bSet.has(m));
    },
    unsupportedComparisons(familyA, familyB) {
      return UNSUPPORTED_CROSS_MODEL_COMPARISONS.filter(rule =>
        rule.families.includes(familyA) && rule.families.includes(familyB),
      );
    },
    quality(options = {}) {
      return explainTownQualityState(world, options);
    },
  };
}

/**
 * Pure read-only Section 14 quality, provenance, and economic reconciliation explainer.
 * Defaults to player-safe observable mode (`truth: false`), never mutating state or RNG.
 */
export function explainTownQualityState(world, { truth = false } = {}) {
  const allowTruth = truth === true;
  return {
    defect(defectId) {
      return world.playbooks.inspectDefect?.(defectId, allowTruth) ?? null;
    },
    incident(incidentId) {
      return world.playbooks.inspectTestingIncident?.(incidentId) ?? null;
    },
    evidence(defectId, evidenceId) {
      return world.playbooks.inspectTestingEvidence?.(defectId, evidenceId) ?? null;
    },
    check(checkId) {
      return world.playbooks.inspectTestingCheck?.(checkId, allowTruth) ?? null;
    },
    actorBeliefs(actorId) {
      return world.playbooks.inspectQualityBeliefs?.(actorId) ?? null;
    },
    summary() {
      return world.playbooks.qualitySummary?.(allowTruth) ?? null;
    },
    conservesQualityEconomics() {
      const sum = world.playbooks.qualitySummary?.(allowTruth);
      const rec = sum?.economicReconciliation ?? null;
      if (!rec) return { available: false, conserved: true, residualUsd: 0 };
      return {
        available: true,
        conserved: rec.conserved,
        residualUsd: rec.residualUsd,
        totalExpenditureUsd: rec.totalExpenditureUsd,
        avoidedIncidentCostUsd: rec.avoidedIncidentCostUsd,
        humanLaborOverlapPolicy: rec.humanLaborOverlapPolicy,
      };
    },
    conservesDefectPopulation() {
      if (!allowTruth) {
        return {
          epistemicRestricted: true,
          reason: "Population conservation requires ground-truth mode (truth: true).",
        };
      }
      const snap = world.playbooks.testing?.(true);
      const pop = snap?.groundTruth?.population?.repository ?? null;
      if (!pop) return { available: false, conserved: true, residual: 0 };
      return {
        available: true,
        conserved: pop.residual === 0,
        ...pop,
      };
    },
    unsupportedCrossModelComparisons(familyA, familyB) {
      return UNSUPPORTED_CROSS_MODEL_COMPARISONS.filter(rule =>
        rule.families.includes(familyA) && rule.families.includes(familyB),
      );
    },
  };
}
