import { defectKey, defectReference, projectDefectLifecycle, reconcileDefectPopulation } from "../defect-identity.js";
import { detectorAssessments } from "../testing-provenance.js";
import { evidenceReceiptStatus } from "../testing-evidence.js";
import { computeQualityMeasurements, computeTestingMetrics, observableDefects } from "../testing-model.js";
import { humanAccountingSnapshot } from "./human-accounting.js";
import { createDefaultPopulation, effectiveReleasePressure, lookupTestingDefect } from "./testing-state.js";

function copyObservableCheck(check) {
  const {
    underlyingCause: _hidden,
    failure: _routing,
    investigationHistory: _hist,
    defectEvidenceRecorded: _evRec,
    evidenceDefectIds: _evDefIds,
    ...observable
  } = check;
  return structuredClone(observable);
}

function observableInvestigation(inv) {
  const { evidenceIds: _rawEvidence, defectIds: _rawDefects, confirmedEvidenceIds, confirmedDefectIds, ...rest } = inv;
  return {
    ...rest,
    evidenceIds: [...(confirmedEvidenceIds ?? [])],
    defectIds: [...(confirmedDefectIds ?? [])],
  };
}

function observableDefect(t, id) {
  const keys = typeof id === "string" && t.localDefectKeys?.get(id);
  if (keys?.size > 1) {
    const matches = [...keys].map(key => t.defectById.get(key)).filter(isPlayerObservableDefect);
    return matches.length === 1 ? matches[0] : null;
  }
  const defect = lookupTestingDefect(t, id);
  return isPlayerObservableDefect(defect) ? defect : null;
}

function visibleId(t, id, repositoryId = undefined) {
  if (repositoryId) {
    for (const key of t.localDefectKeys.get(id) ?? []) {
      const d = t.defectById.get(key);
      if (d?.identity.repositoryId === repositoryId && isPlayerObservableDefect(d)) return true;
    }
    return false;
  }
  return Boolean(observableDefect(t, id));
}

function observableRepair(t, attempt, includeRegressions = false) {
  const { introducedDefectIds, ...repair } = attempt;
  const visible = id => visibleId(t, id, attempt.repositoryId);
  for (const key of ["defectIds", "targetDefectIds", "resolvedDefectIds", "incompleteDefectIds"]) {
    if (Array.isArray(repair[key])) repair[key] = repair[key].filter(visible);
  }
  if (includeRegressions) repair.introducedDefectIds = (introducedDefectIds ?? []).filter(visible);
  return repair;
}

function projectEconomics(ctx, defects, truth) {
  const t = ctx.testing;
  const confirmed = defects.filter(d => d.status === "confirmed" || d.status === "fixed" || d.confirmedAt != null);
  const ledgerSummary = t.ledger.summary({
    operational: !truth,
    avoidedIncidentCost: t.avoidedIncidentCost,
    uniqueConfirmedDefects: confirmed.length,
    severityWeightedDefects: confirmed.reduce((s, d) => s + d.severity, 0),
  });
  const humanSnap = ctx.humanAccounting ? humanAccountingSnapshot(ctx.humanAccounting, ctx.capacitySeconds) : null;
  const repairHoursFromScheduler = humanSnap?.actors
    ? Object.values(humanSnap.actors).reduce((s, a) => s + ((a.byActivity?.repair ?? 0) / 3600), 0)
    : 0;
  const reconciliation = t.ledger.reconcile({
    avoidedIncidentCost: t.avoidedIncidentCost,
    creditedAvoidedDefectIds: [...(t.creditedAvoidedDefectIds ?? [])],
    humanAccounting: humanSnap,
    repairHoursFromScheduler,
  });
  const valuations = t.ledger.incidentValuations();
  if (!truth) {
    valuations["modeled-expected"] = Math.max(0, valuations["modeled-expected"] - (t.hiddenEscapeStats?.costUsd ?? 0));
  }
  reconciliation.incidentValuationsUsd = Object.fromEntries(Object.entries(valuations).map(([k, v]) => [k, Number(v.toFixed(2))]));
  if (!truth) {
    const { costUsd = 0, entries = 0, deduplicatedEntries = 0 } = t.hiddenEscapeStats ?? {};
    if (entries > 0) {
      // Both ledger methods return fresh projections; never redact the underlying ledger.
      const visibleCost = amount => Math.max(0, amount - costUsd);
      ledgerSummary.categories.incidentRemediation = visibleCost(ledgerSummary.categories.incidentRemediation);
      ledgerSummary.incidentCost = visibleCost(ledgerSummary.incidentCost);
      ledgerSummary.lifetimeOwnershipCost = ledgerSummary.testingCost + ledgerSummary.incidentCost;
      ledgerSummary.entriesCharged = Math.max(0, ledgerSummary.entriesCharged - entries);
      const classes = reconciliation.costClassesUsd;
      classes.incidentRemediation = Number(visibleCost(classes.incidentRemediation).toFixed(2));
      reconciliation.totalExpenditureUsd = Number(visibleCost(reconciliation.totalExpenditureUsd).toFixed(2));
      reconciliation.sumOfCostClassesUsd = Number(visibleCost(reconciliation.sumOfCostClassesUsd).toFixed(2));
      reconciliation.residualUsd = Number((reconciliation.totalExpenditureUsd - reconciliation.sumOfCostClassesUsd).toFixed(4));
      reconciliation.conserved = reconciliation.singleChargeConserved && reconciliation.singleAvoidedBenefitConserved &&
        Math.abs(reconciliation.residualUsd) <= 0.02;
      reconciliation.netOwnershipCostUsd = Number((reconciliation.totalExpenditureUsd - reconciliation.avoidedIncidentCostUsd).toFixed(2));
      reconciliation.entriesCharged = Math.max(0, reconciliation.entriesCharged - entries);
      reconciliation.sharedIncidentsCount -= t.hiddenEscapeStats.incidentBases ?? 0;
      reconciliation.deduplicatedIncidentEntries = Math.max(0, reconciliation.deduplicatedIncidentEntries - deduplicatedEntries);
    }
  }
  return { economics: ledgerSummary, economicReconciliation: reconciliation };
}

function projectPopulation(population, openCount) {
  const { introduced, reopened, resolved, escaped, retired } = population;
  const common = { activeStart: 0, introduced, reopened, retired };
  return {
    repository: reconcileDefectPopulation({ ...common, resolved, activeEnd: openCount + escaped }),
    openChanges: {
      ...reconcileDefectPopulation({ ...common, resolved: resolved + escaped, activeEnd: openCount }),
      resolvedPreMerge: resolved,
      escapedToMerge: escaped,
    },
    archived: {
      resolved: population.archivedResolved,
      escaped: population.archivedEscaped,
      retired: population.archivedRetired,
    },
  };
}

function projectTesting(ctx, truth) {
  const t = ctx.testing;
  const openDefects = [...t.defects.values()].flat();
  const allDefects = [...openDefects, ...(t.resolvedDefects ?? []), ...(t.operationalEscapes?.values() ?? [])];
  const retained = [...allDefects, ...(t.retiredDefects ?? [])];
  const measured = truth ? retained : visibleDefects(t, retained);
  const population = t.population ?? createDefaultPopulation();
  const { economics, economicReconciliation } = projectEconomics(ctx, measured, truth);
  const qualityMeasurements = computeQualityMeasurements({
    defects: measured,
    openDefects: truth ? openDefects : measured.filter(d => d.status === "confirmed"),
    population: truth ? population : null,
    archivedTotals: t.archivedTotals,
    checkHistory: t.checkLog,
    investigations: t.investigations,
    repairs: t.repairs,
    incidents: t.incidents,
    duplicateDiscoveryEffortHours: t.stats.duplicateDiscoveryEffortHours ?? 0,
    resourceHours: t.stats.engineeringHours,
    now: ctx.now,
    truth,
  });
  const metrics = computeTestingMetrics({
    assets: t.assets,
    defects: truth ? allDefects : measured,
    ledgerSummary: economics,
    checkHistory: t.checkLog,
    agenticHistory: t.agenticLog,
    beliefsList: [...t.beliefs.values()],
    decisionsHistory: t.decisionsLog,
    allocationHours: {
      manual: t.stats.manualHours,
      automation: t.stats.automationHours,
      exploratory: t.stats.exploratoryHours,
      maintenance: t.stats.maintenanceHours,
    },
  });
  return {
    economics,
    economicReconciliation,
    metrics,
    qualityMeasurements,
    coverage: {
      codeCoverage: Number(metrics.codeCoverage.toFixed(4)),
      behavioralCoverage: Number(metrics.behavioralCoverage.toFixed(4)),
      mutationScore: Number(metrics.mutationScore.toFixed(4)),
    },
    measured,
    allDefects,
    counts: truth ? {
      population: projectPopulation(population, openDefects.length),
      latentDefectCount: allDefects.length,
      undiscoveredOpenCount: openDefects.filter(d => d.status === "latent" || d.status === "suspected").length,
    } : {},
  };
}

/** Inspect observable testing state; only an explicit `true` includes ground truth. */
export function testingSnapshot(ctx, truth = false) {
  const t = ctx?.testing;
  if (!t) return null;
  const cfg = ctx.config.testing;
  const { retiredDefects = [], checkLog = [], investigations = [], repairs = [], incidents = [] } = t;
  const { metrics, measured, allDefects, counts, coverage, economics, economicReconciliation, qualityMeasurements } =
    projectTesting(ctx, truth === true);

  const repairCandidates = t.assets
    .filter(a => a.status !== "retired" && (a.maintenanceDebt > 0.25 || a.flakiness > 0.12 || a.obsolescence > 0.35))
    .map(a => ({
      id: a.id,
      strategy: { ...a.strategy },
      componentIds: [...(a.componentIds ?? [])],
      maintenanceDebt: Number(a.maintenanceDebt.toFixed(3)),
      flakiness: Number(a.flakiness.toFixed(3)),
      obsolescence: Number(a.obsolescence.toFixed(3)),
      oracleQuality: Number(a.oracleQuality.toFixed(3)),
      status: a.status,
      recommendation: a.obsolescence > 0.6 || a.redundancy > 0.7
        ? "retire"
        : a.flakiness > 0.22 && a.status !== "quarantined"
          ? "quarantine-or-stabilize"
          : "repair",
    }))
    .sort((a, b) => (b.maintenanceDebt + b.flakiness + b.obsolescence) - (a.maintenanceDebt + a.flakiness + a.obsolescence));

  // Public view omits hidden unconfirmed/latent defects and hidden check `underlyingCause`.
  const publicView = {
    defaultStrategy: cfg.defaultStrategy.name,
    releasePressure: effectiveReleasePressure(ctx),
    interfaceVolatility: cfg.interfaceVolatility,
    coverage,
    assets: {
      activeCount: t.assets.filter(a => a.status === "active").length,
      quarantinedCount: t.assets.filter(a => a.status === "quarantined").length,
      retiredCount: t.assets.filter(a => a.status === "retired").length,
      repairCandidates: repairCandidates.slice(0, 12),
    },
    confirmedDefects: truth === true ? visibleDefects(t, measured) : measured,
    recentChecks: checkLog.slice(-12).map(copyObservableCheck),
    investigations: investigations.slice(-24).map(observableInvestigation),
    repairs: repairs.slice(-24).map(rep => observableRepair(t, rep)),
    incidents: structuredClone(incidents.slice(-24)),
    economics,
    economicReconciliation,
    qualityMeasurements,
    sustainability: { ...metrics.sustainability },
    agentic: {
      candidatesGenerated: metrics.agentic.candidatesGenerated,
      candidateAcceptanceRate: metrics.agentic.candidateAcceptanceRate,
    },
    organization: {
      meanSignalTrust: Number(metrics.organization.meanSignalTrust.toFixed(4)),
      ignoredFailureRate: Number(metrics.organization.ignoredFailureRate.toFixed(4)),
      decisionCounts: { ...t.decisionCounts },
      hours: {
        engineeringHours: Number(t.stats.engineeringHours.toFixed(2)),
        manualHours: Number(t.stats.manualHours.toFixed(2)),
        automationHours: Number(t.stats.automationHours.toFixed(2)),
        exploratoryHours: Number(t.stats.exploratoryHours.toFixed(2)),
        maintenanceHours: Number(t.stats.maintenanceHours.toFixed(2)),
      },
    },
    exploratoryInsightsCount: t.exploratoryInsights.size,
  };

  if (truth !== true) return publicView;

  return structuredClone({
    ...publicView,
    groundTruth: {
      ...counts,
      escapedDefects: allDefects.filter(d => d.status === "escaped"),
      retiredDefects,
      investigations,
      repairs,
      incidents,
      lifecycleByDefect: Object.fromEntries(
        measured.map(d => [t.localDefectKeys?.get(d.id)?.size > 1 ? defectKey(d.identity) : d.id, projectDefectLifecycle({ defect: d })])
      ),
      checkUnderlyingCauses: checkLog.slice(-24),
      metrics,
      qualityMeasurements,
      economicReconciliation,
      defects: allDefects,
    },
  });
}

function isPlayerObservableDefect(defect) {
  return defect?.status === "confirmed" || defect?.status === "fixed" ||
    (defect?.status === "escaped" && defect.escapedObserved === true) ||
    (defect?.status === "retired" && defect.confirmedAt != null);
}

function visibleDefects(t, retained) {
  const visible = observableDefects(retained.filter(isPlayerObservableDefect));
  for (const d of visible) {
    if (d.originDefectId && !visibleId(t, d.originDefectId, d.repository)) d.originDefectId = null;
  }
  return visible;
}

function filterObservableAttributionEntry(entry, t) {
  const next = { ...entry };
  if (next.defectId && !visibleId(t, next.defectId)) delete next.defectId;
  if (Array.isArray(next.defectIds)) {
    next.defectIds = next.defectIds.filter(id => visibleId(t, id));
    if (!next.defectIds.length) delete next.defectIds;
  }
  return next;
}

function economicAttribution(t, query, truth) {
  const rows = t.ledger.entriesFor(query);
  const entries = truth === true ? rows : rows.map(entry => filterObservableAttributionEntry(entry, t));
  return {
    entries,
    totalAmountUsd: Number(entries.reduce((s, e) => s + (e.amount ?? 0), 0).toFixed(2)),
    totalEngineeringHours: Number(entries.reduce((s, e) => s + (e.quantityHours ?? e.hours ?? 0), 0).toFixed(4)),
  };
}

/**
 * Pure read-only operator/scientist inspection of a single defect by canonical ID.
 * When `truth !== true`, returns `null` for latent, unconfirmed suspected, or unobserved
 * escaped defects (indistinguishable from an unknown defect ID).
 *
 * @param {any} ctx
 * @param {string | {repositoryId:string, changeId:string, defectId:string}} defectId
 * @param {boolean} [truth]
 */
export function inspectTestingDefect(ctx, defectId, truth = false) {
  const t = ctx?.testing;
  if (!t || !defectId) return null;
  const defect = truth === true ? lookupTestingDefect(t, defectId) : observableDefect(t, defectId);
  if (!defect) return null;

  const affectedComponents = defect.discoverability?.affectedComponents ?? [];
  const exercisingAssets = (t.assets ?? [])
    .filter(a => a.componentIds?.some(c => affectedComponents.includes(c) || c.startsWith("core")))
    .map(a => ({
      id: a.id,
      strategy: a.strategy,
      status: a.status,
      componentIds: [...(a.componentIds ?? [])],
      oracleQuality: Number((a.oracleQuality ?? 0).toFixed(3)),
      flakiness: Number((a.flakiness ?? 0).toFixed(3)),
    }));
  const exercisingAssetIdSet = new Set(exercisingAssets.map(a => a.id));
  const evidenceList = (defect.evidence ?? []).filter(ev =>
    truth === true || ev.confirmedAt != null
  );
  const defectCheckIdSet = new Set(evidenceList.map(ev => ev.checkId).filter(Boolean));
  const exercisingChecks = (t.checkLog ?? [])
    .filter(c => !c.repositoryId || c.repositoryId === defect.identity.repositoryId)
    .filter(c =>
      c.target === defect.introducedBy ||
      String(c.target) === String(defect.identity?.originatingChangeId ?? defect.introducedBy) ||
      (c.exercisingAssetIds ?? []).some(id => exercisingAssetIdSet.has(id)) ||
      defectCheckIdSet.has(c.checkId)
    )
    .map(c => {
      if (truth === true) {
        const { failure: _failure, investigationHistory: _hist, ...withCause } = c;
        return withCause;
      }
      return copyObservableCheck(c);
    });
  const firstDetected = evidenceList.find(ev => ev.evidenceId === defect.firstConfirmationEvidenceId) ??
    evidenceList.find(ev => ev.confirmedAt != null);
  const firstDiscovery = firstDetected
    ? {
        actorId: firstDetected.actorId ?? firstDetected.actor ?? null,
        channel: firstDetected.channel ?? defect.firstDiscoverySource ?? null,
        strategy: firstDetected.strategy ?? null,
        checkId: firstDetected.checkId ?? null,
        evidenceId: firstDetected.evidenceId ?? null,
        tick: firstDetected.confirmedAt ?? firstDetected.observedAt ?? defect.confirmedAt ?? null,
        ...(defect.historicalAttributionUnknown && { historicalAttributionUnknown: true }),
      }
    : defect.confirmedAt != null
      ? {
          actorId: defect.historicalAttributionUnknown ? null : (defect.firstDiscoveredBy ?? null),
          channel: defect.firstDiscoverySource ?? null,
          strategy: null,
          checkId: null,
          evidenceId: null,
          tick: defect.confirmedAt,
          ...(defect.historicalAttributionUnknown && { historicalAttributionUnknown: true }),
        }
      : null;

  const confirmations = detectorAssessments(defect);
  const independentConfirmers = [...new Set(confirmations.filter(c => c.classification === "independent")
    .map(c => c.actorId).filter(Boolean))];

  const investigations = (t.investigations ?? [])
    .filter(inv => !inv.repositoryId || inv.repositoryId === defect.identity.repositoryId)
    .filter(inv =>
      truth === true
        ? (inv.defectIds ?? []).includes(defect.id)
        : (inv.confirmedDefectIds ?? []).includes(defect.id)
    )
    .map(inv => truth === true ? inv : observableInvestigation(inv));

  const repairs = (t.repairs ?? [])
    .filter(rep => !rep.repositoryId || rep.repositoryId === defect.identity.repositoryId)
    .filter(rep => {
      const touched = new Set([
        ...(rep.defectIds ?? []),
        ...(rep.targetDefectIds ?? []),
        ...(rep.resolvedDefectIds ?? []),
      ]);
      return touched.has(defect.id) || defect.resolvedByRepairId === rep.repairId;
    })
    .map(rep => truth === true ? rep : observableRepair(t, rep, true));

  const introducedRegressions = repairs.flatMap(r => r.introducedDefectIds ?? []);
  const isRepairIndependentlyVerified = r =>
    (r.verificationStatus === "passed" || r.independentlyVerified === true) &&
    r.independentlyVerified !== false &&
    Boolean(r.verifiedBy) &&
    r.verifiedBy !== r.actorId;
  const independentlyVerified = repairs.length > 0
    ? repairs.some(isRepairIndependentlyVerified)
    : Boolean(defect.independentlyVerified ?? (defect.verificationStatus === "passed" && defect.verifiedByCheckId));
  const verificationDetails = repairs.map(r => ({
    repairId: r.repairId,
    actorId: r.actorId,
    verificationStatus: r.verificationStatus ?? (r.independentlyVerified ? "passed" : "pending"),
    independentlyVerified: isRepairIndependentlyVerified(r),
    verifiedBy: r.verifiedBy ?? null,
    verifiedAt: r.verifiedAt ?? null,
    verificationCheckId: r.verificationCheckId ?? r.verificationChannel ?? null,
  }));

  let escapeExplanation = null;
  if (defect.status === "escaped") {
    const reasons = [];
    if (exercisingAssets.filter(a => a.status === "active").length === 0) reasons.push("no-exercising-assets");
    else if (exercisingAssets.every(a => a.oracleQuality < 0.6)) reasons.push("low-oracle-quality");
    if ((ctx.config?.testing?.environmentFidelity ?? 1) < 0.65) reasons.push("low-environment-fidelity");
    if (!confirmations.some(c => ["review", "exploratory"].includes(c.channel))) reasons.push("no-confirmed-review-finding");
    if (defect.releasePressureAtMerge > 0.65) reasons.push("merged-under-release-pressure");
    if (evidenceList.some(ev => ev.symptom && !ev.detected && ev.confirmedAt == null)) reasons.push("flaky-or-unconfirmed-signal");
    if (!reasons.length) reasons.push("cause-unknown");
    escapeExplanation = {
      escaped: true,
      escapedAt: defect.escapedAt ?? null,
      escapedObserved: Boolean(defect.escapedObserved),
      interpretation: "Possible contributors, not a diagnosis. Asset and environment conditions describe the current suite.",
      reasons,
    };
  }

  const key = defectKey(defect.identity);
  const attribution = economicAttribution(t, { defectId: key }, truth);
  if (!truth && defect.modeledEntryId && defect.observableModeledCost != null) {
    const entries = attribution.entries.filter(row => row.entryId !== defect.modeledEntryId);
    const baseCharged = defect.visibleSharedBase ? 0 : t.ledger.pricing.incidentBaseCost;
    entries.push({
      entryId: defect.modeledEntryId, defectId: key, tick: defect.escapedAt,
      category: "incidentRemediation", costKind: "incident-remediation", valuation: "modeled-expected",
      ...(defect.modeledIncidentId && { incidentId: defect.modeledIncidentId }),
      sharedBaseDeduplicated: defect.visibleSharedBase, baseCharged,
      severityCharged: defect.observableModeledCost - baseCharged, amount: defect.observableModeledCost,
    });
    attribution.entries = entries;
    attribution.totalAmountUsd = Number(entries.reduce((s, e) => s + e.amount, 0).toFixed(2));
  }
  const seenIds = new Set();
  const duplicateEntryIds = [];
  for (const e of attribution.entries) {
    if (seenIds.has(e.entryId)) duplicateEntryIds.push(e.entryId);
    seenIds.add(e.entryId);
  }
  const linkedIncidents = (t.incidents ?? []).filter(inc => inc.attributionHistory
    ? inc.attributionHistory.some(row => row.defectRefs.some(ref => defectKey(ref) === key))
    : (inc.defectIds ?? []).includes(defect.id));

  const invIds = new Set(investigations.map(i => i.investigationId));
  const repIds = new Set(repairs.map(r => r.repairId));
  const learningByActor = [];
  for (const [actorId, actor] of ctx.org?.actors?.entries() ?? []) {
    const profile = actor?.developerProfile;
    const evList = profile?.beliefs?.beliefEvidence ?? [];
    const related = evList.filter(ev =>
      typeof ev.id === "string" && (
        ev.id === `discovery:${defect.identity.originatingChangeId}:${key}:${actorId}` ||
        ev.id === `agent-defect:${defect.identity.originatingChangeId}:${key}:${actorId}` ||
        [...invIds].some(invId => ev.id.startsWith(`${invId}:`)) ||
        [...repIds].some(repId => ev.id.startsWith(`repair:${repId}:`)) ||
        linkedIncidents.some(inc => ev.id === `incident:${inc.incidentId}:agent:${actorId}`)
      )
    );
    if (related.length) {
      learningByActor.push({
        actorId,
        events: structuredClone(related),
      });
    }
  }

  const origin = defect.originDefectId ?? defect.identity?.parentDefectId ?? null;

  return structuredClone({
    id: defect.id,
    reference: defectReference(defect.identity),
    status: defect.status,
    category: defect.discoverability?.category ?? defect.category ?? "unknown",
    severity: defect.severity,
    originChangeId: defect.identity?.originatingChangeId ?? defect.introducedBy ?? null,
    originRevision: defect.identity?.originatingRevision ?? defect.codeRevision ?? 0,
    originDefectId: truth === true || (origin && visibleId(t, origin, defect.identity.repositoryId)) ? origin : null,
    originatingRepairId: defect.originatingRepairId ?? defect.identity?.originatingRepairId ?? null,
    affectedComponents,
    firstDiscovery,
    confirmations,
    independentConfirmers,
    exercisingAssets,
    exercisingChecks,
    supportingEvidence: evidenceList,
    investigations,
    repairs,
    repairedBy: [...new Set(repairs.map(r => r.actorId).filter(Boolean))],
    introducedRegressions,
    independentlyVerified,
    verificationDetails,
    escapeExplanation,
    incidents: linkedIncidents,
    learningByActor,
    economicAttribution: attribution,
    duplicateAttributionAudit: {
      hasDuplicateEntryIds: duplicateEntryIds.length > 0,
      duplicateEntryIds,
      sharedIncidentDeduplicated: Boolean(truth ? defect.sharedIncidentBaseDeduplicated : defect.visibleSharedBase) ||
        attribution.entries.some(e => e.sharedBaseDeduplicated === true) ||
        linkedIncidents.some(inc => inc.sharedBaseDeduplicated === true),
      avoidedCreditClaimedOnce: Boolean(t.creditedAvoidedDefectIds?.has(defectKey(defect.identity))),
    },
  });
}

export function inspectTestingEvidence(ctx, defectId, evidenceId) {
  if (!ctx?.testing || !evidenceId) return null;
  const defect = observableDefect(ctx.testing, defectId);
  if (!defect) return null;
  const receipt = evidenceReceiptStatus(defect, evidenceId);
  return receipt?.confirmed ? receipt : null;
}

/**
 * Pure read-only inspection of a CI/testing check run by `checkId`.
 * Strips hidden `underlyingCause` and unconfirmed defect IDs unless `truth === true`.
 *
 * @param {any} ctx
 * @param {string} checkId
 * @param {boolean} [truth]
 */
export function inspectTestingCheck(ctx, checkId, truth = false) {
  const t = ctx?.testing;
  if (!t || typeof checkId !== "string" || !checkId) return null;
  const check = t.checkById instanceof Map
    ? t.checkById.get(checkId)
    : (t.checkLog ?? []).find(c => c.checkId === checkId);
  if (!check) return null;
  const linkedInvestigations = (t.investigations ?? [])
    .filter(inv => inv.checkId === checkId)
    .map(inv => truth === true ? structuredClone(inv) : observableInvestigation(inv));
  const observable = truth === true
    ? structuredClone({ ...check, investigationHistory: check.investigationHistory ?? [] })
    : copyObservableCheck(check);
  return {
    ...observable,
    investigations: linkedInvestigations,
    economicAttribution: economicAttribution(t, { checkId }, truth),
  };
}

/**
 * Pure read-only inspection of an actor's observable quality/testing beliefs,
 * trust rationale, and role-attributed learning provenance. Never exposes latent defects.
 *
 * @param {any} ctx
 * @param {string} actorId
 */
export function inspectActorQualityBeliefs(ctx, actorId) {
  const t = ctx?.testing;
  if (!t || typeof actorId !== "string" || !actorId) return null;
  const belief = t.beliefs?.get(actorId);
  const devProfile = ctx.config?.developerModel ? ctx.org?.actors?.get(actorId)?.developerProfile : null;
  if (!belief && !devProfile) return null;

  const reasons = [];
  if (belief) {
    if (belief.falseAlarmsObserved > 0) {
      reasons.push(`Observed ${belief.falseAlarmsObserved} flaky or false-alarm failure(s) (signalTrust=${belief.signalTrust.toFixed(3)})`);
    }
    if (belief.truePositivesObserved > 0) {
      reasons.push(`Confirmed ${belief.truePositivesObserved} genuine test catch(es) (protectionConfidence=${belief.protectionConfidence.toFixed(3)})`);
    }
    if (belief.escapedDefectsObserved > 0) {
      reasons.push(`Notified of ${belief.escapedDefectsObserved} escaped incident(s) (protectionConfidence=${belief.protectionConfidence.toFixed(3)})`);
    }
    if (belief.exploratoryFinds > 0) {
      reasons.push(`Found ${belief.exploratoryFinds} defect(s) via exploratory inspection (perceivedExploratoryValue=${belief.perceivedExploratoryValue.toFixed(3)})`);
    }
  }
  if (devProfile?.beliefs?.beliefEvidence?.length) {
    const latest = devProfile.beliefs.beliefEvidence.slice(-3).map(e => `${e.evidenceType}->${e.dimension}`);
    reasons.push(`Recorded ${devProfile.beliefs.beliefEvidence.length} developer belief evidence update(s) (${latest.join(", ")})`);
  }
  if (!reasons.length) {
    reasons.push("Retains baseline prior testing beliefs (no contradictory false alarms, catches, or incidents observed yet)");
  }

  return structuredClone({
    actorId,
    testingBeliefs: belief
      ? {
          signalTrust: Number(belief.signalTrust.toFixed(4)),
          protectionConfidence: Number(belief.protectionConfidence.toFixed(4)),
          perceivedExploratoryValue: Number(belief.perceivedExploratoryValue.toFixed(4)),
          perceivedAutomationRoi: Number(belief.perceivedAutomationRoi.toFixed(4)),
          truePositivesObserved: belief.truePositivesObserved,
          falseAlarmsObserved: belief.falseAlarmsObserved,
          escapedDefectsObserved: belief.escapedDefectsObserved,
          exploratoryFinds: belief.exploratoryFinds,
          infrastructureFailuresObserved: belief.infrastructureFailuresObserved ?? 0,
        }
      : null,
    developerBeliefs: devProfile?.beliefs
      ? {
          personalConfidence: Number((devProfile.beliefs.personalConfidence ?? 0).toFixed(4)),
          agentReliability: Number((devProfile.beliefs.agentReliability ?? 0).toFixed(4)),
          signalTrust: Number((devProfile.beliefs.signalTrust ?? 0).toFixed(4)),
          verificationConfidence: Number((devProfile.beliefs.verificationConfidence ?? 0).toFixed(4)),
          debuggingConfidence: Number((devProfile.beliefs.debuggingConfidence ?? 0).toFixed(4)),
          workflowExpectations: Number((devProfile.beliefs.workflowExpectations ?? 0).toFixed(4)),
          unresolvedUncertainty: Number((devProfile.beliefs.unresolvedUncertainty ?? 0).toFixed(4)),
          evidenceCount: devProfile.beliefs.beliefEvidence?.length ?? 0,
          recentEvidence: (devProfile.beliefs.beliefEvidence ?? []).slice(-12),
          roleActivityHours: { ...(devProfile.roleActivityHours ?? {}) },
          roleActivityCounts: { ...(devProfile.roleActivityCounts ?? {}) },
        }
      : null,
    trustRationale: reasons,
  });
}

/**
 * Compact quality, provenance, and economic conservation summary.
 * Respects `truth` epistemic gating (`false` by default).
 *
 * @param {any} ctx
 * @param {boolean} [truth]
 */
export function qualitySummary(ctx, truth = false) {
  const t = ctx?.testing;
  if (!t) return null;
  const { qualityMeasurements, economicReconciliation, coverage, metrics, counts } = projectTesting(ctx, truth === true);
  return {
    epistemicMode: truth === true ? "ground-truth" : "observable",
    qualityMeasurements,
    economicReconciliation,
    coverage,
    confirmedDefectCount: qualityMeasurements.confirmedDefects,
    incidentCount: qualityMeasurements.incidents,
    meanSignalTrust: Number(metrics.organization.meanSignalTrust.toFixed(4)),
    ignoredFailureRate: Number(metrics.organization.ignoredFailureRate.toFixed(4)),
    ...counts,
  };
}
