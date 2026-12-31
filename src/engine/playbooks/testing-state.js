import { clamp, fail, isObject } from "../util.js";
import { createDefectIdentity, defectKey, validateDefectIdentity } from "../defect-identity.js";
import { recordDeveloperBeliefEvidence } from "../developer-model.js";
import { createTestingBeliefState, createTestingLedger } from "../testing-model.js";
import { restoreEvidenceReceipts } from "../testing-evidence.js";
import { archiveConfirmations } from "../testing-provenance.js";
import { whole } from "./manifest.js";

function ledgerRatesFromConfig(cfg) {
  return {
    engineerHourlyCost: cfg.hourlyEngineeringCost,
    opportunityMultiplier: 1.25,
    runnerSecondCost: cfg.runnerCostPerMinute / 60,
    environmentHourCost: cfg.environmentHourlyCost,
    agentInferencePerCall: 0.45,
    releaseDelayHourCost: cfg.releaseDelayHourlyCost,
    incidentBaseCost: cfg.incidentRemediationCost * 0.6,
    incidentSeverityCost: cfg.incidentRemediationCost * 1.4,
  };
}

export const MAX_SETTLED_DEFECTS = 512;
export const MAX_CHECK_LOG = 96;
export const MAX_ACTIVITY_RECEIPTS = 65536;

export function createDefaultPopulation() {
  return {
    introduced: 0,
    reopened: 0,
    resolved: 0,
    escaped: 0,
    retired: 0,
    archivedResolved: 0,
    archivedEscaped: 0,
    archivedRetired: 0,
  };
}

function createDefaultArchivedTotals() {
  return {
    observations: 0,
    observableObservations: 0,
    confirmedDefects: 0,
    firstDiscoveries: 0,
    independentConfirmations: 0,
    regressions: 0,
    observableEscapedDefects: 0,
    observableRegressions: 0,
    undiscoveredEscapedDefects: 0,
    nonDefectFailedChecks: 0,
    observableNonDefectFailedChecks: 0,
    falsePositiveChecks: 0,
    confirmedFalseAlarms: 0,
    pendingDiagnoses: 0,
    incidents: 0,
    detectionLatencyHoursSum: 0,
    detectionLatencyCount: 0,
    diagnosisLatencyHoursSum: 0,
    diagnosisLatencyCount: 0,
    repairLatencyHoursSum: 0,
    repairLatencyCount: 0,
    verificationLatencyHoursSum: 0,
    verificationLatencyCount: 0,
  };
}

function createDefaultHiddenEscapeStats() {
  return {
    costUsd: 0,
    entries: 0,
    deduplicatedEntries: 0,
    incidentBases: 0,
  };
}

function migrateSavedTestingDefect(rawDefect, fallbackChangeId = null) {
  if (!isObject(rawDefect) || typeof rawDefect.id !== "string" || !rawDefect.id) {
    fail("Invalid saved testing defect");
  }
  const d = structuredClone(rawDefect);
  d.discoveredBy = Array.isArray(d.discoveredBy) ? [...d.discoveredBy] : [];
  d.evidence = Array.isArray(d.evidence)
    ? d.evidence.map((ev, idx) => {
        if (!isObject(ev)) fail("Invalid saved testing defect evidence");
        if (typeof ev.evidenceId === "string" && ev.evidenceId) {
          return ev;
        }
        // Historical pre-2C evidence row: preserve unknown actor as null without fabricating attribution.
        const actorId = ev.actorId ?? ev.actor ?? null;
        const rev = ev.revision ?? d.codeRevision ?? 0;
        const channel = ev.channel ?? "automated";
        const strategy = ev.strategy ?? "historical";
        const checkId = ev.checkId ?? `historical:${d.id}:${idx}`;
        const attempt = ev.attempt ?? 0;
        return {
          ...ev,
          actorId,
          defectId: ev.defectId ?? d.id,
          revision: rev,
          channel,
          strategy,
          checkId,
          attempt,
          evidenceId: `${d.id}@${rev}:${channel}:${strategy}:${ev.assetId ?? "none"}:${actorId ?? "unknown"}:${checkId}:${attempt}`,
        };
      })
    : [];
  if (d.discoveredBy.length > 0 && d.evidence.length === 0) {
    d.historicalAttributionUnknown = true;
  }
  const components = d.discoverability?.affectedComponents?.length
    ? d.discoverability.affectedComponents
    : d.affectedComponents?.length ? d.affectedComponents : ["core"];
  if (!d.identity) {
    d.codeRevision ??= "historical-unknown";
    d.identity = createDefectIdentity({
      defectId: d.id,
      repositoryId: d.repository ?? "default",
      originatingChangeId: String(d.introducedBy ?? fallbackChangeId ?? "historical-unknown"),
      originatingRevision: d.codeRevision,
      introducedAt: Number.isFinite(d.introducedAt) ? d.introducedAt : 0,
      affectedComponents: components,
      ...(d.originDefectId ? { parentDefectId: String(d.originDefectId) } : {}),
      ...(d.originatingRepairId ? { originatingRepairId: String(d.originatingRepairId) } : {}),
    });
  } else {
    d.identity = validateDefectIdentity(d.identity);
    if (d.identity.defectId !== d.id) {
      fail(`Invalid saved testing defect identity mismatch: ${d.identity.defectId} !== ${d.id}`);
    }
  }
  if (d.originDefectId === d.id || d.identity.parentDefectId === d.id) {
    fail(`Invalid saved testing defect lineage cycle on ${d.id}`);
  }
  return restoreEvidenceReceipts(d);
}

function validateRestoredTestingReferences({
  defects,
  resolvedDefects,
  retiredDefects,
  checkLog,
  investigations,
  repairs,
  savedPopulation,
  savedSettledDefectIds,
  savedIntroducedDefectIds,
}) {
  const openDefectIds = new Set();
  const seenDefectIds = new Set();
  const localIds = new Set();
  for (const list of defects.values()) {
    for (const d of list) {
      const key = defectKey(d.identity);
      if (seenDefectIds.has(key)) fail(`Invalid saved testing state: duplicate defect ID ${d.id}`);
      seenDefectIds.add(key);
      localIds.add(d.id);
      openDefectIds.add(key);
    }
  }
  const retainedSettledIds = new Set();
  for (const d of [...resolvedDefects, ...retiredDefects]) {
    const key = defectKey(d.identity);
    if (seenDefectIds.has(key)) fail(`Invalid saved testing state: duplicate or conflicting defect ID ${d.id}`);
    seenDefectIds.add(key);
    localIds.add(d.id);
    retainedSettledIds.add(key);
  }

  if (Array.isArray(savedSettledDefectIds)) {
    const settledSet = new Set(savedSettledDefectIds);
    for (const id of openDefectIds) {
      if (settledSet.has(id)) fail(`Invalid saved testing state: open defect ${id} marked settled`);
    }
    for (const id of retainedSettledIds) {
      if (!settledSet.has(id)) fail(`Invalid saved testing state: settled defect ${id} missing from settledDefectIds`);
    }
  }
  if (Array.isArray(savedIntroducedDefectIds)) {
    const introSet = new Set(savedIntroducedDefectIds);
    for (const id of seenDefectIds) {
      if (!introSet.has(id)) fail(`Invalid saved testing state: defect ${id} missing from introducedDefectIds`);
    }
    if (Array.isArray(savedSettledDefectIds)) {
      for (const id of savedSettledDefectIds) {
        if (!introSet.has(id)) fail(`Invalid saved testing state: settled defect ${id} missing from introducedDefectIds`);
      }
    }
  }

  const seenCheckIds = new Set();
  for (const c of checkLog) {
    if (!isObject(c) || typeof c.checkId !== "string" || !c.checkId || seenCheckIds.has(c.checkId)) {
      fail("Invalid saved testing checkLog references");
    }
    seenCheckIds.add(c.checkId);
  }

  const noArchivedDefects = !isObject(savedPopulation) ||
    ((savedPopulation.archivedResolved ?? 0) === 0 &&
      (savedPopulation.archivedEscaped ?? 0) === 0 &&
      (savedPopulation.archivedRetired ?? 0) === 0);

  const seenInvIds = new Set();
  for (const inv of investigations) {
    if (!isObject(inv) || typeof inv.investigationId !== "string" || !inv.investigationId ||
        seenInvIds.has(inv.investigationId) || typeof inv.checkId !== "string" || !inv.checkId ||
        inv.supersedesInvestigationId === inv.investigationId) {
      fail("Invalid saved testing investigation references");
    }
    const defectSet = new Set(inv.defectIds ?? []);
    if ((inv.confirmedDefectIds ?? []).some(id => !defectSet.has(id))) {
      fail("Invalid saved testing investigation defect references");
    }
    if (noArchivedDefects && [...defectSet].some(id => !localIds.has(id))) {
      fail("Invalid saved testing investigation dangling defect reference");
    }
    seenInvIds.add(inv.investigationId);
  }
  if (investigations.length < MAX_SETTLED_DEFECTS) {
    for (const inv of investigations) {
      if (inv.supersedesInvestigationId != null && !seenInvIds.has(inv.supersedesInvestigationId)) {
        fail("Invalid saved testing investigation supersedes reference");
      }
    }
  }

  const seenRepairIds = new Set();
  for (const rep of repairs) {
    if (!isObject(rep) || typeof rep.repairId !== "string" || !rep.repairId ||
        seenRepairIds.has(rep.repairId) ||
        !["not-needed", "pending", "passed", "failed"].includes(rep.verificationStatus ?? "pending")) {
      fail("Invalid saved testing repair references");
    }
    const resolvedSet = new Set(rep.resolvedDefectIds ?? []);
    if ((rep.incompleteDefectIds ?? []).some(id => resolvedSet.has(id))) {
      fail("Invalid saved testing repair defect overlap");
    }
    if (noArchivedDefects && [...resolvedSet, ...(rep.incompleteDefectIds ?? [])].some(id => !localIds.has(id))) {
      fail("Invalid saved testing repair dangling defect reference");
    }
    seenRepairIds.add(rep.repairId);
  }

  if (isObject(savedPopulation)) {
    const keys = ["introduced", "reopened", "resolved", "escaped", "retired", "archivedResolved", "archivedEscaped", "archivedRetired"];
    for (const k of keys) {
      if (savedPopulation[k] !== undefined && (!Number.isSafeInteger(savedPopulation[k]) || savedPopulation[k] < 0)) {
        fail(`Invalid saved testing population counter: ${k}`);
      }
    }
    const openCount = [...defects.values()].reduce((s, list) => s + list.length, 0);
    const intro = savedPopulation.introduced ?? 0;
    const reop = savedPopulation.reopened ?? 0;
    const res = savedPopulation.resolved ?? 0;
    const esc = savedPopulation.escaped ?? 0;
    const ret = savedPopulation.retired ?? 0;
    if (intro + reop !== openCount + res + esc + ret) {
      fail("Invalid saved testing population conservation");
    }
  }
}

export function indexTestingDefect(t, d) {
  const key = defectKey(d.identity);
  t.defectById.set(key, d);
  if (!t.localDefectKeys.has(d.id)) t.localDefectKeys.set(d.id, new Set());
  t.localDefectKeys.get(d.id).add(key);
}

export function lookupTestingDefect(t, idOrRef) {
  if (typeof idOrRef === "object" && idOrRef) return t.defectById.get(defectKey(idOrRef)) ?? null;
  const keys = t.localDefectKeys?.get(idOrRef);
  if (keys?.size > 1) return null;
  return t.defectById?.get(keys?.values().next().value ?? idOrRef) ?? null;
}

function rebuildTestingIndexes(t) {
  t.defectById = new Map();
  t.localDefectKeys = new Map();
  for (const list of t.defects?.values() ?? []) {
    for (const d of list) indexTestingDefect(t, d);
  }
  for (const d of t.resolvedDefects) indexTestingDefect(t, d);
  for (const d of t.retiredDefects) indexTestingDefect(t, d);
  for (const d of t.operationalEscapes.values()) indexTestingDefect(t, d);
  t.observableModeledIncidents = new Set();
  for (const d of t.defectById.values()) {
    if (d.escapedObserved && d.modeledIncidentId) t.observableModeledIncidents.add(d.modeledIncidentId);
  }

  t.checkById = new Map();
  for (const c of t.checkLog ?? []) if (c?.checkId) t.checkById.set(c.checkId, c);

  t.repairById = new Map();
  for (const r of t.repairs ?? []) if (r?.repairId) t.repairById.set(r.repairId, r);

  t.evaluatedReviewSessionSet = new Set(t.evaluatedReviewSessions ?? []);
  t.notifiedIncidentSet = new Set(t.notifiedIncidentIds);
  t.seenCheckOutcomeMap = new Map(t.seenCheckOutcomes ?? []);
  if (t.notifiedIncidentSet.size !== t.notifiedIncidentIds.length ||
      t.notifiedIncidentSet.size !== t.incidents.length + t.archivedTotals.incidents ||
      t.incidents.some(report => !t.notifiedIncidentSet.has(report.incidentId))) {
    fail("Unsupported testing replay: incomplete incident receipts");
  }
  if (t.seenCheckOutcomeMap.size !== t.seenCheckOutcomes.length || t.stats.runs > t.seenCheckOutcomeMap.size ||
      t.evaluatedReviewSessionSet.size !== t.evaluatedReviewSessions.length) {
    fail("Unsupported testing replay: incomplete check or review receipts");
  }
  if ([t.notifiedIncidentSet, t.seenCheckOutcomeMap, t.evaluatedReviewSessionSet, t.introducedDefectIds]
    .some(receipts => receipts.size > MAX_ACTIVITY_RECEIPTS)) fail("Testing activity receipt capacity exceeded");
  return t;
}

/**
 * Initialize or restore testing simulation state on `ctx`.
 *
 * @param {any} ctx
 * @param {any} saved
 * @param {any[]} initialAssets
 */
export function initializeTestingState(ctx, saved, initialAssets) {
  const cfg = ctx.config.testing;
  if (!cfg || ctx.history) {
    ctx.testing = null;
    return;
  }
  if (saved !== undefined) {
    if (!isObject(saved) || !Array.isArray(saved.assets) || !Array.isArray(saved.defects) ||
        !Array.isArray(saved.resolvedDefects) || !Array.isArray(saved.beliefs) ||
        !Array.isArray(saved.exploratoryInsights) || !isObject(saved.ledger) || !isObject(saved.ledger.categories) ||
        !Array.isArray(saved.ledger.timeline) || !isObject(saved.stats)) {
      fail("Invalid saved testing state");
    }
    const ledger = createTestingLedger(ledgerRatesFromConfig(cfg), saved.ledger);
    if (saved.qualityStateVersion == null && saved.evaluatedReviewSessions?.length >= MAX_SETTLED_DEFECTS) {
      fail("Unsupported historical testing replay: incomplete review receipts");
    }
    const defects = new Map();
    for (const entry of saved.defects) {
      if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== "string" || !Array.isArray(entry[1])) {
        fail("Invalid saved testing defects map");
      }
      if (defects.has(entry[0])) fail("Invalid saved testing defects map: duplicate change");
      defects.set(entry[0], entry[1].map(d => migrateSavedTestingDefect(d, entry[0])));
    }
    const resolvedDefects = saved.resolvedDefects.map(d => migrateSavedTestingDefect(d));
    const retiredDefects = Array.isArray(saved.retiredDefects)
      ? saved.retiredDefects.map(d => migrateSavedTestingDefect(d))
      : [];
    const checkLog = structuredClone(saved.checkLog ?? []);
    const investigations = structuredClone(saved.investigations ?? []);
    const repairs = structuredClone(saved.repairs ?? []);
    const archivedTotals = isObject(saved.archivedTotals)
      ? { ...createDefaultArchivedTotals(), ...structuredClone(saved.archivedTotals) }
      : createDefaultArchivedTotals();
    const operationalEscapes = new Map();
    for (const [key, raw] of saved.operationalEscapes ?? []) {
      const d = migrateSavedTestingDefect(raw);
      if (!raw.identity) {
        // Pre-2C.10 compacted escapes were already included in archive counters.
        d.historicalAttributionUnknown = true;
        d.status = "escaped";
        d.escapedObserved = false;
        d.discoverability = { category: "unknown", regression: d.isRegression, affectedComponents: d.affectedComponents };
        if (d.isRegression) archivedTotals.regressions--;
        if (d.confirmedAt == null) archivedTotals.undiscoveredEscapedDefects--;
      }
      const scoped = defectKey(d.identity);
      if (d.status !== "escaped" || operationalEscapes.has(scoped) || (raw.identity && scoped !== key)) {
        fail("Invalid saved operational escape");
      }
      operationalEscapes.set(scoped, d);
    }
    const settled = [...resolvedDefects, ...retiredDefects, ...operationalEscapes.values()];
    const retained = [...[...defects.values()].flat(), ...settled];
    const legacyKeys = saved.qualityStateVersion == null ? new Map(retained.map(d => [d.id, defectKey(d.identity)])) : null;
    const keys = ids => legacyKeys ? ids?.map(id => legacyKeys.get(id) ?? id) : ids;
    const settledDefectIds = new Set(keys(saved.settledDefectIds) ?? settled.map(d => defectKey(d.identity)));
    const introducedDefectIds = new Set(keys(saved.introducedDefectIds) ??
      [...retained.map(d => defectKey(d.identity)), ...settledDefectIds]);
    const creditedAvoidedDefectIds = new Set(keys(saved.creditedAvoidedDefectIds) ??
      resolvedDefects.filter(d => d.status === "fixed" && d.testingDiscovery).map(d => defectKey(d.identity)));
    validateRestoredTestingReferences({
      defects,
      resolvedDefects: [...resolvedDefects, ...operationalEscapes.values()],
      retiredDefects,
      checkLog,
      investigations,
      repairs,
      savedPopulation: saved.population,
      savedSettledDefectIds: [...settledDefectIds],
      savedIntroducedDefectIds: [...introducedDefectIds],
    });
    const defaultPopulation = {
      introduced: introducedDefectIds.size,
      reopened: 0,
      resolved: resolvedDefects.filter(d => d.status === "fixed").length,
      escaped: resolvedDefects.filter(d => d.status === "escaped").length + operationalEscapes.size,
      retired: retiredDefects.length,
      archivedResolved: 0,
      archivedEscaped: 0,
      archivedRetired: 0,
    };
    const inferredHiddenEscapes = settled.filter(d =>
      d.status === "escaped" && !d.escapedObserved && (d.modeledEntryId || d.remediationCostCharged > 0));
    const hiddenEscapeStats = isObject(saved.hiddenEscapeStats)
      ? { ...createDefaultHiddenEscapeStats(), ...structuredClone(saved.hiddenEscapeStats) }
      : {
          costUsd: inferredHiddenEscapes.reduce((s, d) => s + (d.remediationCostCharged ?? 0), 0),
          entries: inferredHiddenEscapes.length,
          deduplicatedEntries: inferredHiddenEscapes.filter(d => d.sharedIncidentBaseDeduplicated).length,
          incidentBases: new Set(inferredHiddenEscapes.map(d => d.modeledIncidentId).filter(Boolean)).size,
        };
    ctx.testing = rebuildTestingIndexes({
      nextAssetSeq: whole(saved.nextAssetSeq ?? 1, 1, 1000000, "saved testing asset seq"),
      chargeSeq: whole(saved.chargeSeq ?? 1, 1, 10000000, "saved testing charge seq"),
      releasePressureOverride: saved.releasePressureOverride ?? null,
      assets: structuredClone(saved.assets),
      defects,
      resolvedDefects,
      retiredDefects,
      introducedDefectIds,
      settledDefectIds,
      creditedAvoidedDefectIds,
      population: isObject(saved.population) ? { ...defaultPopulation, ...saved.population } : defaultPopulation,
      archivedTotals,
      hiddenEscapeStats,
      operationalEscapes,
      legacyCheckIds: saved.legacyCheckIds ?? saved.qualityStateVersion == null,
      seenCheckOutcomes: Array.isArray(saved.seenCheckOutcomes) ? structuredClone(saved.seenCheckOutcomes) : [],
      beliefs: new Map(structuredClone(saved.beliefs)),
      exploratoryInsights: new Map(structuredClone(saved.exploratoryInsights)),
      checkLog,
      investigations,
      repairs,
      incidents: structuredClone(saved.incidents ?? []),
      evaluatedReviewSessions: Array.isArray(saved.evaluatedReviewSessions) ? [...saved.evaluatedReviewSessions] : [],
      notifiedIncidentIds: saved.notifiedIncidentIds?.slice() ?? (saved.incidents ?? []).map(i => i.incidentId),
      agenticLog: structuredClone(saved.agenticLog ?? []),
      decisionsLog: structuredClone(saved.decisionsLog ?? []),
      decisionCounts: structuredClone(saved.decisionCounts ?? {}),
      avoidedIncidentCost: Number(saved.avoidedIncidentCost ?? 0),
      stats: {
        duplicateDiscoveryEffortHours: 0,
        ...structuredClone(saved.stats),
      },
      ledger,
      lastStepDay: whole(saved.lastStepDay ?? 0, 0, 1000000, "saved testing day"),
    });
    return;
  }

  const ledger = createTestingLedger(ledgerRatesFromConfig(cfg));
  const assets = initialAssets;
  let chargeSeq = 1;
  for (const asset of assets) {
    ledger.charge(`init-asset:${asset.id}:${chargeSeq++}`, "implementation", asset.implementationCost, ctx.now, {
      assetId: asset.id,
      costKind: "asset-implementation",
    });
  }

  const beliefs = new Map();
  for (const id of ctx.roster()) {
    beliefs.set(id, createTestingBeliefState());
  }

  ctx.testing = rebuildTestingIndexes({
    nextAssetSeq: assets.length + 1,
    chargeSeq,
    releasePressureOverride: null,
    assets,
    defects: new Map(),
    resolvedDefects: [],
    retiredDefects: [],
    introducedDefectIds: new Set(),
    settledDefectIds: new Set(),
    creditedAvoidedDefectIds: new Set(),
    population: createDefaultPopulation(),
    archivedTotals: createDefaultArchivedTotals(),
    hiddenEscapeStats: createDefaultHiddenEscapeStats(),
    operationalEscapes: new Map(),
    seenCheckOutcomes: [],
    beliefs,
    exploratoryInsights: new Map(),
    checkLog: [],
    investigations: [],
    repairs: [],
    incidents: [],
    evaluatedReviewSessions: [],
    notifiedIncidentIds: [],
    agenticLog: [],
    decisionsLog: [],
    decisionCounts: {},
    avoidedIncidentCost: 0,
    stats: {
      runs: 0,
      engineeringHours: 0,
      manualHours: 0,
      automationHours: 0,
      exploratoryHours: 0,
      maintenanceHours: 0,
      duplicateDiscoveryEffortHours: 0,
      documentationCapital: 0.45,
    },
    ledger,
    lastStepDay: Math.floor(ctx.now / 86400),
  });
}

/**
 * Serialize testing state for deterministic save/restore.
 *
 * @param {any} testing
 */
export function saveTesting(testing) {
  return structuredClone({
    qualityStateVersion: 2,
    ...(testing.legacyCheckIds && { legacyCheckIds: true }),
    nextAssetSeq: testing.nextAssetSeq,
    chargeSeq: testing.chargeSeq,
    releasePressureOverride: testing.releasePressureOverride,
    assets: testing.assets,
    defects: [...(testing.defects?.entries() ?? [])],
    resolvedDefects: testing.resolvedDefects ?? [],
    retiredDefects: testing.retiredDefects ?? [],
    introducedDefectIds: [...(testing.introducedDefectIds ?? [])],
    settledDefectIds: [...(testing.settledDefectIds ?? [])],
    creditedAvoidedDefectIds: [...(testing.creditedAvoidedDefectIds ?? [])],
    population: testing.population ?? createDefaultPopulation(),
    archivedTotals: testing.archivedTotals ?? createDefaultArchivedTotals(),
    hiddenEscapeStats: testing.hiddenEscapeStats ?? createDefaultHiddenEscapeStats(),
    operationalEscapes: [...(testing.operationalEscapes?.entries() ?? [])],
    seenCheckOutcomes: testing.seenCheckOutcomes ?? [],
    beliefs: [...(testing.beliefs?.entries() ?? [])],
    exploratoryInsights: [...(testing.exploratoryInsights?.entries() ?? [])],
    checkLog: testing.checkLog ?? [],
    investigations: testing.investigations ?? [],
    repairs: testing.repairs ?? [],
    incidents: testing.incidents ?? [],
    evaluatedReviewSessions: testing.evaluatedReviewSessions ?? [],
    notifiedIncidentIds: testing.notifiedIncidentIds ?? [],
    agenticLog: testing.agenticLog ?? [],
    decisionsLog: testing.decisionsLog ?? [],
    decisionCounts: testing.decisionCounts ?? {},
    avoidedIncidentCost: testing.avoidedIncidentCost ?? 0,
    stats: testing.stats ?? {},
    lastStepDay: testing.lastStepDay ?? 0,
    ledger: testing.ledger.snapshot(),
  });
}

export function ensureTestingPopulationState(t) {
  t.resolvedDefects ??= [];
  t.retiredDefects ??= [];
  t.investigations ??= [];
  t.repairs ??= [];
  t.incidents ??= [];
  t.notifiedIncidentIds ??= [];
  t.evaluatedReviewSessions ??= [];
  t.introducedDefectIds ??= new Set();
  t.settledDefectIds ??= new Set();
  t.creditedAvoidedDefectIds ??= new Set();
  t.stats ??= {
    runs: 0,
    engineeringHours: 0,
    manualHours: 0,
    automationHours: 0,
    exploratoryHours: 0,
    maintenanceHours: 0,
    duplicateDiscoveryEffortHours: 0,
    documentationCapital: 0.45,
  };
  t.stats.duplicateDiscoveryEffortHours ??= 0;
  t.population ??= createDefaultPopulation();
  t.archivedTotals ??= createDefaultArchivedTotals();
  t.hiddenEscapeStats ??= createDefaultHiddenEscapeStats();
  t.operationalEscapes ??= new Map();
  t.seenCheckOutcomes ??= [];
  if (!t.defectById || !t.checkById || !t.repairById || !t.evaluatedReviewSessionSet || !t.notifiedIncidentSet || !t.seenCheckOutcomeMap) {
    rebuildTestingIndexes(t);
  }
}

function archiveSettledDefectTotals(t, evicted) {
  if (!evicted) return;
  const evList = evicted.evidence ?? [];
  const evConfirmed = evList.filter(e => e.confirmedAt != null).length + (evicted.archivedConfirmedEvidenceCount ?? 0);
  const evTotal = evList.length + (evicted.archivedEvidenceCount ?? 0);
  t.archivedTotals.observations += evTotal;
  const wasConfirmed = evicted.confirmedAt != null || evicted.status === "confirmed" || evicted.status === "fixed";
  const wasObservable = wasConfirmed || (evicted.status === "escaped" && Boolean(evicted.escapedObserved));
  if (wasObservable) {
    t.archivedTotals.observableObservations += evConfirmed;
  }
  if (wasConfirmed) {
    t.archivedTotals.confirmedDefects++;
    archiveConfirmations(t.archivedTotals, evicted);
  }
  if (evicted.firstDiscoverySource != null || evicted.confirmedAt != null) {
    t.archivedTotals.firstDiscoveries++;
  }
  if (evicted.confirmedAt != null && evicted.introducedAt != null) {
    t.archivedTotals.detectionLatencyHoursSum += Math.max(0, evicted.confirmedAt - evicted.introducedAt) / 3600;
    t.archivedTotals.detectionLatencyCount++;
  }
  const isReg = Boolean(evicted.discoverability?.regression ?? evicted.regression) || evicted.originatingRepairId != null;
  if (isReg) {
    t.archivedTotals.regressions++;
    if (wasObservable) t.archivedTotals.observableRegressions++;
  }
}

export function retainSettledDefect(t, listKey, defect) {
  ensureTestingPopulationState(t);
  const list = t[listKey];
  list.push(defect);
  indexTestingDefect(t, defect);
  while (list.length > MAX_SETTLED_DEFECTS) {
    // Prefer evicting verified/settled records ahead of defects awaiting independent verification.
    let evictIdx = list.findIndex(d => d.status === "escaped" && !d.escapedObserved);
    if (evictIdx < 0) evictIdx = list.findIndex(d => d.confirmedAt == null && d.status === "retired");
    if (evictIdx < 0) evictIdx = list.findIndex(d => d !== defect && d?.verificationStatus !== "pending");
    if (evictIdx < 0) evictIdx = 0;
    const [evicted] = list.splice(evictIdx, 1);
    const key = defectKey(evicted.identity);
    if (listKey === "retiredDefects") {
      t.population.archivedRetired++;
    } else if (evicted?.status === "escaped") {
      t.population.archivedEscaped++;
      // A merged but unresolved defect remains an operational target. Drop
      // sampling parameters, not evidence or the ability to diagnose it again.
      const { category, regression, affectedComponents } = evicted.discoverability;
      const compact = {
        id: evicted.id, identity: evicted.identity, codeRevision: evicted.codeRevision,
        repository: evicted.repository, ownerTeam: evicted.ownerTeam, severity: evicted.severity,
        introducedAt: evicted.introducedAt, status: evicted.status, escapedAt: evicted.escapedAt,
        escapedObserved: evicted.escapedObserved, discoverability: { category, regression, affectedComponents },
        discoveredBy: evicted.discoveredBy, evidence: evicted.evidence,
      };
      for (const field of ["authorBom", "implementationProvenance", "originDefectId", "originatingRepairId",
        "incidentId", "incidentObservedAt", "firstObservedAt", "confirmedAt", "firstDiscoverySource",
        "firstConfirmationEvidenceId", "confirmedDetectorKeys", "confirmedDetectors", "evidenceReceipts",
        "archivedEvidenceCount", "archivedConfirmedEvidenceCount", "historicalAttributionUnknown",
        "remediationCostCharged", "sharedIncidentBaseDeduplicated", "modeledIncidentId", "modeledEntryId",
        "observableModeledCost", "visibleSharedBase", "releasePressureAtMerge"]) {
        if (evicted[field] != null) compact[field] = evicted[field];
      }
      t.operationalEscapes.set(key, compact);
      t.defectById.set(key, compact);
      continue;
    } else {
      t.population.archivedResolved++;
    }
    t.defectById.delete(key);
    const local = t.localDefectKeys.get(evicted.id);
    local.delete(key);
    if (!local.size) t.localDefectKeys.delete(evicted.id);
    archiveSettledDefectTotals(t, evicted);
  }
}

export function effectiveReleasePressure(ctx) {
  return ctx.testing?.releasePressureOverride ?? ctx.config.testing.releasePressure;
}

export function recordActorBelief(ctx, actorId, evidenceType, id, strength = 0.6) {
  if (!ctx?.config?.developerModel || !actorId) return false;
  const profile = ctx.org?.actors?.get(actorId)?.developerProfile;
  if (!profile) return false;
  return recordDeveloperBeliefEvidence(profile, {
    id,
    at: ctx.now ?? 0,
    evidenceType,
    strength: clamp(strength, 0.05, 1),
  });
}
