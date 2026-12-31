import { clamp, fail, hash, isObject } from "../util.js";
import {
  createDefectIdentity,
  indexNativeDefects,
  projectDefectLifecycle,
  reconcileDefectPopulation,
  resolveNativeDefect,
  sameDefectIdentity,
  validateDefectIdentity,
} from "../defect-identity.js";
import { fields, whole } from "./manifest.js";
import { humanAccountingSnapshot } from "./human-accounting.js";
import { knowledge } from "./knowledge.js";
import { appendNativeDefectEvidence, recordDefectDiscovery } from "./quality.js";
import { competency, developer } from "./settings.js";
import { recordDeveloperBeliefEvidence } from "../developer-model.js";
import {
  DEFECT_CATEGORIES,
  resolveTestingStrategy,
  resolveTestingPolicy,
  createLatentDefect,
  observableDefects,
  createAgentTestingBom,
  evaluateConditionalDetection,
  recordTestingEvidence,
  diagnoseTestingFailure,
  createTestAsset,
  applyArchitecturalChange,
  maintainTestAsset,
  quarantineTestAsset,
  reactivateTestAsset,
  retireTestAsset,
  compactTestAssetCohorts,
  runAgenticTestPipeline,
  createTestingLedger,
  evaluateCheckExecution,
  createTestingBeliefState,
  updateTestingBeliefs,
  chooseTestingAction,
  runExploratorySession,
  computeTestingMetrics,
  computeQualityMeasurements,
} from "../testing-model.js";

const clamp01 = v => clamp(v, 0, 1);

function uniform(...parts) {
  return hash(JSON.stringify(parts));
}

const ALLOWED_SETTINGS = [
  "defaultStrategy",
  "secondaryStrategies",
  "repositoryStrategy",
  "componentStrategies",
  "teamStrategies",
  "stageStrategies",
  "environmentFidelity",
  "requirementsQuality",
  "releasePressure",
  "interfaceVolatility",
  "flakinessBase",
  "hourlyEngineeringCost",
  "runnerCostPerMinute",
  "environmentHourlyCost",
  "incidentRemediationCost",
  "releaseDelayHourlyCost",
  "escapeValuationPolicy",
  "maxActiveAssets",
  "initialAssets",
  "agentIndependence",
  "exploratoryAllocation",
  "maintenanceAllocation",
];

const ALLOWED_INDEPENDENCE = [
  "separateAgents",
  "separateAgent",
  "differentModelFamilies",
  "differentModelFamily",
  "independentSpecifications",
  "independentSpecification",
  "humanReview",
  "humanReviewRigor",
  "propertyBasedValidation",
  "propertyValidation",
  "historicalDefectReplay",
];

function unit(value, fallback, label) {
  if (value === undefined) return fallback;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1) {
    fail(`${label} must be between 0 and 1`);
  }
  return value;
}

function positive(value, fallback, max, label) {
  if (value === undefined) return fallback;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > max) {
    fail(`${label} must be between 0 and ${max}`);
  }
  return value;
}

function strategyMap(map, label) {
  if (map === undefined) return {};
  if (!isObject(map)) fail(`${label} must be an object`);
  const out = {};
  for (const [key, spec] of Object.entries(map)) {
    if (!key || key.length > 64) fail(`${label} key must be 1..64 chars`);
    out[key] = resolveTestingStrategy(spec);
  }
  return out;
}

/**
 * Validate and normalize `game.simulation.testing` configuration.
 *
 * @param {Record<string, any> | boolean} [input]
 */
export function testingSettings(input = {}) {
  const at = "game.simulation.testing";
  if (input !== true && !isObject(input)) fail(`${at} must be an object or boolean`);
  /** @type {Record<string, any>} */
  const raw = input === true ? {} : /** @type {Record<string, any>} */ (input);
  fields(raw, ALLOWED_SETTINGS, at);

  const defaultStrategy = resolveTestingStrategy(raw.defaultStrategy ?? "traditional-ci");
  if (raw.secondaryStrategies !== undefined && (!Array.isArray(raw.secondaryStrategies) || raw.secondaryStrategies.length > 8)) {
    fail(`${at}.secondaryStrategies must be an array of at most 8 strategies`);
  }
  const secondaryStrategies = (raw.secondaryStrategies ?? []).map(resolveTestingStrategy);
  const repositoryStrategy = raw.repositoryStrategy !== undefined
    ? resolveTestingStrategy(raw.repositoryStrategy)
    : undefined;
  const componentStrategies = strategyMap(raw.componentStrategies, `${at}.componentStrategies`);
  const teamStrategies = strategyMap(raw.teamStrategies, `${at}.teamStrategies`);
  const stageStrategies = strategyMap(raw.stageStrategies, `${at}.stageStrategies`);

  let agentIndependence = {
    separateAgents: false,
    differentModelFamilies: false,
    independentSpecifications: false,
    humanReview: true,
    humanReviewRigor: 0.72,
    propertyBasedValidation: false,
    historicalDefectReplay: false,
  };
  if (raw.agentIndependence !== undefined) {
    if (!isObject(raw.agentIndependence)) fail(`${at}.agentIndependence must be an object`);
    fields(raw.agentIndependence, ALLOWED_INDEPENDENCE, `${at}.agentIndependence`);
    const ind = raw.agentIndependence;
    agentIndependence = {
      separateAgents: Boolean(ind.separateAgents ?? ind.separateAgent),
      differentModelFamilies: Boolean(ind.differentModelFamilies ?? ind.differentModelFamily),
      independentSpecifications: Boolean(ind.independentSpecifications ?? ind.independentSpecification),
      humanReview: ind.humanReview !== false,
      humanReviewRigor: unit(ind.humanReviewRigor, ind.humanReview === false ? 0.15 : 0.72, `${at}.agentIndependence.humanReviewRigor`),
      propertyBasedValidation: Boolean(ind.propertyBasedValidation ?? ind.propertyValidation),
      historicalDefectReplay: Boolean(ind.historicalDefectReplay),
    };
  }

  let initialAssets = [];
  if (raw.initialAssets !== undefined) {
    if (!Array.isArray(raw.initialAssets) || raw.initialAssets.length > 128) {
      fail(`${at}.initialAssets must be an array of at most 128 assets`);
    }
    initialAssets = raw.initialAssets.map((asset, index) => {
      if (!isObject(asset)) fail(`${at}.initialAssets[${index}] must be an object`);
      if (typeof asset.id !== "string" || !asset.id) fail(`${at}.initialAssets[${index}].id required`);
      resolveTestingStrategy(asset.strategy ?? defaultStrategy.name);
      return structuredClone(asset);
    });
  }

  return Object.freeze({
    defaultStrategy,
    secondaryStrategies,
    ...(repositoryStrategy && { repositoryStrategy }),
    componentStrategies,
    teamStrategies,
    stageStrategies,
    environmentFidelity: unit(raw.environmentFidelity, 0.82, `${at}.environmentFidelity`),
    requirementsQuality: unit(raw.requirementsQuality, 0.72, `${at}.requirementsQuality`),
    releasePressure: unit(raw.releasePressure, 0.35, `${at}.releasePressure`),
    interfaceVolatility: unit(raw.interfaceVolatility, 0.18, `${at}.interfaceVolatility`),
    flakinessBase: unit(raw.flakinessBase, 0.04, `${at}.flakinessBase`),
    hourlyEngineeringCost: positive(raw.hourlyEngineeringCost, 120, 10000, `${at}.hourlyEngineeringCost`),
    runnerCostPerMinute: positive(raw.runnerCostPerMinute, 0.016, 100, `${at}.runnerCostPerMinute`),
    environmentHourlyCost: positive(raw.environmentHourlyCost, 1.5, 1000, `${at}.environmentHourlyCost`),
    incidentRemediationCost: positive(raw.incidentRemediationCost, 2400, 1000000, `${at}.incidentRemediationCost`),
    releaseDelayHourlyCost: positive(raw.releaseDelayHourlyCost, 180, 100000, `${at}.releaseDelayHourlyCost`),
    escapeValuationPolicy: (() => {
      const policy = raw.escapeValuationPolicy ?? "merge-liability";
      if (policy !== "merge-liability" && policy !== "realized-incident") {
        fail(`${at}.escapeValuationPolicy must be "merge-liability" or "realized-incident"`);
      }
      return policy;
    })(),
    maxActiveAssets: whole(raw.maxActiveAssets ?? 48, 4, 256, `${at}.maxActiveAssets`),
    exploratoryAllocation: unit(raw.exploratoryAllocation, 0.2, `${at}.exploratoryAllocation`),
    maintenanceAllocation: unit(raw.maintenanceAllocation, 0.25, `${at}.maintenanceAllocation`),
    agentIndependence,
    initialAssets,
  });
}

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

function policyConfig(cfg) {
  const wrap = map => Object.fromEntries(Object.entries(map).map(([k, s]) => [k, { strategy: s }]));
  return {
    defaults: { strategy: cfg.defaultStrategy, secondaryStrategies: cfg.secondaryStrategies },
    repositories: cfg.repositoryStrategy ? { default: { strategy: cfg.repositoryStrategy } } : {},
    components: wrap(cfg.componentStrategies),
    teams: wrap(cfg.teamStrategies),
    stages: wrap(cfg.stageStrategies),
  };
}

function strategiesFor(cfg, p) {
  const policy = resolveTestingPolicy(policyConfig(cfg), {
    repository: "default", team: p.team ?? p.domain, component: p.regions?.[0] ?? p.domain, stage: "pull_request",
  });
  const strategies = [policy.primary, ...policy.secondary];
  return strategies.filter((s, i) => strategies.findIndex(other => other.name === s.name) === i);
}

function defectCategoryForBug(bug, seed, itemKey, index) {
  if (bug.type === "security") return "integration-contract";
  if (bug.type === "integration") return "cross-component";
  const draw = uniform("testing:category", seed, itemKey, bug.id ?? index);
  const indexPick = Math.min(DEFECT_CATEGORIES.length - 1, Math.floor(draw * DEFECT_CATEGORIES.length));
  return DEFECT_CATEGORIES[indexPick];
}

function defaultInitialAssets(ctx, cfg) {
  if (cfg.initialAssets.length) {
    return cfg.initialAssets.map((spec, index) => createTestAsset({
      ...spec,
      strategy: spec.strategy ?? cfg.defaultStrategy,
      createdAt: spec.createdAt ?? ctx.now,
      flakiness: spec.flakiness ?? cfg.flakinessBase,
      componentIds: spec.componentIds?.length ? spec.componentIds : [`core-${(index % 3) + 1}`],
    }));
  }
  const regions = new Set();
  for (const item of ctx.items.values()) {
    for (const r of item.regions ?? []) regions.add(r);
  }
  const regionList = [...regions].sort().slice(0, 6);
  if (!regionList.length) regionList.push("core");
  return regionList.flatMap((region, idx) => strategiesFor(cfg, { domain: region })
    .filter(s => s.execution !== "human").map((strategy, index) => createTestAsset({
      id: `suite:${region}:${idx + 1}:${index}`,
      strategy,
      componentIds: [region],
      createdAt: ctx.now,
      implementationCost: 240,
      executionCost: 2.2,
      oracleQuality: clamp01(0.68 + 0.14 * uniform("testing:oracle", ctx.seed, region)),
      relevance: clamp01(0.76 + 0.14 * uniform("testing:rel", ctx.seed, region)),
      flakiness: clamp01(cfg.flakinessBase * (0.65 + 0.7 * uniform("testing:flake", ctx.seed, region))),
      protectedDefectIds: idx % 2 === 0 ? [`seed-reg:${region}`] : [],
    })));
}

/**
 * Initialize or restore testing simulation state on `ctx`.
 *
 * @param {any} ctx
 * @param {any} [saved]
 */
const MAX_SETTLED_DEFECTS = 512;
const MAX_CHECK_LOG = 96;

function createDefaultPopulation() {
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
    : ["core"];
  if (!d.identity) {
    d.identity = createDefectIdentity({
      defectId: d.id,
      repositoryId: d.repository ?? "default",
      originatingChangeId: String(d.introducedBy ?? fallbackChangeId ?? "historical-unknown"),
      originatingRevision: d.codeRevision ?? 0,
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
  return d;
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
  for (const list of defects.values()) {
    for (const d of list) {
      if (seenDefectIds.has(d.id)) fail(`Invalid saved testing state: duplicate defect ID ${d.id}`);
      seenDefectIds.add(d.id);
      openDefectIds.add(d.id);
    }
  }
  const retainedSettledIds = new Set();
  for (const d of [...resolvedDefects, ...retiredDefects]) {
    if (seenDefectIds.has(d.id)) fail(`Invalid saved testing state: duplicate or conflicting defect ID ${d.id}`);
    seenDefectIds.add(d.id);
    retainedSettledIds.add(d.id);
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
    if (noArchivedDefects && [...defectSet].some(id => !seenDefectIds.has(id))) {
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
    if (noArchivedDefects && [...resolvedSet, ...(rep.incompleteDefectIds ?? [])].some(id => !seenDefectIds.has(id))) {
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

function rebuildTestingIndexes(t) {
  t.defectById = new Map();
  for (const list of t.defects?.values() ?? []) {
    for (const d of list) if (d?.id) t.defectById.set(d.id, d);
  }
  for (const d of t.resolvedDefects ?? []) if (d?.id) t.defectById.set(d.id, d);
  for (const d of t.retiredDefects ?? []) if (d?.id) t.defectById.set(d.id, d);

  t.checkById = new Map();
  for (const c of t.checkLog ?? []) if (c?.checkId) t.checkById.set(c.checkId, c);

  t.repairById = new Map();
  for (const r of t.repairs ?? []) if (r?.repairId) t.repairById.set(r.repairId, r);

  t.evaluatedReviewSessionSet = new Set(t.evaluatedReviewSessions ?? []);
  t.notifiedIncidentSet = new Set(t.notifiedIncidentIds ?? []);
  t.seenCheckOutcomeMap = new Map(t.seenCheckOutcomes ?? []);
  return t;
}

/**
 * Initialize or restore testing simulation state on `ctx`.
 *
 * @param {any} ctx
 * @param {any} [saved]
 */
export function initializeTesting(ctx, saved) {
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
    const defects = new Map();
    for (const entry of saved.defects) {
      if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== "string" || !Array.isArray(entry[1])) {
        fail("Invalid saved testing defects map");
      }
      defects.set(entry[0], entry[1].map(d => migrateSavedTestingDefect(d, entry[0])));
    }
    const resolvedDefects = saved.resolvedDefects.map(d => migrateSavedTestingDefect(d));
    const retiredDefects = Array.isArray(saved.retiredDefects)
      ? saved.retiredDefects.map(d => migrateSavedTestingDefect(d))
      : [];
    const checkLog = structuredClone(saved.checkLog ?? []);
    const investigations = structuredClone(saved.investigations ?? []);
    const repairs = structuredClone(saved.repairs ?? []);
    validateRestoredTestingReferences({
      defects,
      resolvedDefects,
      retiredDefects,
      checkLog,
      investigations,
      repairs,
      savedPopulation: saved.population,
      savedSettledDefectIds: saved.settledDefectIds,
      savedIntroducedDefectIds: saved.introducedDefectIds,
    });
    const settledDefectIds = new Set(Array.isArray(saved.settledDefectIds)
      ? saved.settledDefectIds
      : [...resolvedDefects.map(d => d.id), ...retiredDefects.map(d => d.id)]);
    const introducedDefectIds = new Set(Array.isArray(saved.introducedDefectIds)
      ? saved.introducedDefectIds
      : [...[...defects.values()].flat().map(d => d.id), ...settledDefectIds]);
    const creditedAvoidedDefectIds = new Set(Array.isArray(saved.creditedAvoidedDefectIds)
      ? saved.creditedAvoidedDefectIds
      : resolvedDefects.filter(d => d.status === "fixed" && d.testingDiscovery).map(d => d.id));
    const defaultPopulation = {
      introduced: introducedDefectIds.size,
      reopened: 0,
      resolved: resolvedDefects.filter(d => d.status === "fixed").length,
      escaped: resolvedDefects.filter(d => d.status === "escaped").length,
      retired: retiredDefects.length,
      archivedResolved: 0,
      archivedEscaped: 0,
      archivedRetired: 0,
    };
    const archivedTotals = isObject(saved.archivedTotals)
      ? { ...createDefaultArchivedTotals(), ...structuredClone(saved.archivedTotals) }
      : createDefaultArchivedTotals();
    const inferredHiddenEscapes = resolvedDefects.filter(d =>
      d.status === "escaped" && d.escapedObserved === false && (d.remediationCostCharged ?? 0) > 0);
    const hiddenEscapeStats = isObject(saved.hiddenEscapeStats)
      ? { ...createDefaultHiddenEscapeStats(), ...structuredClone(saved.hiddenEscapeStats) }
      : {
          costUsd: inferredHiddenEscapes.reduce((s, d) => s + (d.remediationCostCharged ?? 0), 0),
          entries: inferredHiddenEscapes.length,
          deduplicatedEntries: inferredHiddenEscapes.filter(d => d.sharedIncidentBaseDeduplicated).length,
        };
    const operationalEscapes = new Map(Array.isArray(saved.operationalEscapes) ? structuredClone(saved.operationalEscapes) : []);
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
      seenCheckOutcomes: Array.isArray(saved.seenCheckOutcomes) ? structuredClone(saved.seenCheckOutcomes) : [],
      beliefs: new Map(structuredClone(saved.beliefs)),
      exploratoryInsights: new Map(structuredClone(saved.exploratoryInsights)),
      checkLog,
      investigations,
      repairs,
      incidents: structuredClone(saved.incidents ?? []),
      evaluatedReviewSessions: Array.isArray(saved.evaluatedReviewSessions) ? [...saved.evaluatedReviewSessions] : [],
      notifiedIncidentIds: Array.isArray(saved.notifiedIncidentIds) ? [...saved.notifiedIncidentIds] : [],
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
  const assets = defaultInitialAssets(ctx, cfg);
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

function ensureTestingPopulationState(t) {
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
    const distinctDetectors = Array.isArray(evicted.confirmedDetectorKeys) && evicted.confirmedDetectorKeys.length > 0
      ? evicted.confirmedDetectorKeys.length
      : new Set(
          evList
            .filter(e => e.confirmedAt != null)
            .map(e => `${e.channel ?? "automated"}:${e.strategy ?? "unknown"}:${e.assetId ?? e.actorId ?? "unknown"}`)
        ).size;
    t.archivedTotals.independentConfirmations += Math.max(0, distinctDetectors - 1);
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
  if (evicted.status === "escaped") {
    if (evicted.escapedObserved) {
      t.archivedTotals.observableEscapedDefects++;
    } else {
      if (evicted.confirmedAt == null) {
        t.archivedTotals.undiscoveredEscapedDefects++;
      }
      t.operationalEscapes.set(evicted.id, {
        id: evicted.id,
        severity: evicted.severity,
        affectedComponents: [...(evicted.discoverability?.affectedComponents ?? [])],
        authorBom: Boolean(evicted.authorBom),
        remediationCostCharged: evicted.remediationCostCharged ?? 0,
        sharedIncidentBaseDeduplicated: Boolean(evicted.sharedIncidentBaseDeduplicated),
        incidentId: evicted.incidentId ?? null,
        confirmedAt: evicted.confirmedAt ?? null,
        introducedAt: evicted.introducedAt ?? null,
        isRegression: isReg,
      });
      while (t.operationalEscapes.size > MAX_SETTLED_DEFECTS * 4) {
        const oldestKey = t.operationalEscapes.keys().next().value;
        if (oldestKey === undefined) break;
        t.operationalEscapes.delete(oldestKey);
      }
    }
  }
}

function retainSettledDefect(t, listKey, defect) {
  ensureTestingPopulationState(t);
  const list = t[listKey];
  list.push(defect);
  if (defect?.id) t.defectById.set(defect.id, defect);
  while (list.length > MAX_SETTLED_DEFECTS) {
    // Prefer evicting verified/settled records ahead of defects awaiting independent verification.
    let evictIdx = list.findIndex(d => d !== defect && d?.verificationStatus !== "pending");
    if (evictIdx < 0) evictIdx = 0;
    const [evicted] = list.splice(evictIdx, 1);
    if (evicted?.id) t.defectById.delete(evicted.id);
    if (listKey === "retiredDefects") {
      t.population.archivedRetired++;
    } else if (evicted?.status === "escaped") {
      t.population.archivedEscaped++;
    } else {
      t.population.archivedResolved++;
    }
    archiveSettledDefectTotals(t, evicted);
  }
}

function effectiveReleasePressure(ctx) {
  return ctx.testing?.releasePressureOverride ?? ctx.config.testing.releasePressure;
}

/**
 * Attach latent `DefectDiscoverability` models to bugs on a PR item when produced.
 *
 * @param {any} ctx
 * @param {any} p
 */
export function produceTestingDefects(ctx, p) {
  const t = ctx.testing;
  if (!t || p.kind !== "pull") return;
  ensureTestingPopulationState(t);
  const nativeBugs = indexNativeDefects(p, p.bugs ?? []);
  const resolvedBugs = indexNativeDefects(p, p.resolved ?? []);
  for (const id of nativeBugs.keys()) {
    if (resolvedBugs.has(id)) fail(`Duplicate native defect identity ${id} across active and resolved lists`);
  }
  const prior = new Map();
  for (const defect of t.defects.get(p.key) ?? []) {
    if (prior.has(defect.id)) fail(`Duplicate testing defect identity ${defect.id}`);
    prior.set(defect.id, defect);
  }
  for (const bug of resolvedBugs.values()) {
    const id = bug.identity.defectId;
    const candidateFixed = t.defectById.get(id);
    const alreadyFixed = candidateFixed?.status === "fixed" ? candidateFixed : null;
    if (alreadyFixed && bug.verificationStatus) {
      alreadyFixed.verificationStatus = bug.verificationStatus;
      alreadyFixed.verifiedAt = bug.verifiedAt ?? alreadyFixed.verifiedAt ?? null;
    }
    const fixed = prior.get(id);
    if (!fixed || t.settledDefectIds.has(id)) continue;
    fixed.status = "fixed";
    fixed.repairStatus = "fixed";
    fixed.fixedAt = ctx.now;
    fixed.resolvingRevision = bug.resolvingRevision;
    fixed.resolvedByRepairId = bug.resolvedByRepairId ?? null;
    fixed.verificationStatus = bug.verificationStatus ?? "pending";
    fixed.verifiedAt = bug.verifiedAt ?? null;
    t.settledDefectIds.add(id);
    t.population.resolved++;
    retainSettledDefect(t, "resolvedDefects", fixed);
    if (fixed.testingDiscovery && !t.creditedAvoidedDefectIds.has(id)) {
      t.creditedAvoidedDefectIds.add(id);
      t.avoidedIncidentCost += t.ledger.pricing.incidentBaseCost + fixed.severity * t.ledger.pricing.incidentSeverityCost;
    }
  }
  syncTestingRepairAttempts(t, p);
  const authorIsAgent = Boolean(p.identity?.engine);
  const authorBom = authorIsAgent ? createAgentTestingBom("alpha", { model: p.identity.engine }) : null;
  const rows = [...nativeBugs.values()].map((bug, idx) => {
    const identity = bug.identity;
    const existing = prior.get(identity.defectId);
    if (existing) {
      if (existing.identity && !sameDefectIdentity(existing.identity, identity)) {
        fail(`Testing defect identity mismatch for ${identity.defectId}`);
      }
      existing.identity ??= identity;
      existing.codeRevision = String(p.revision ?? 0);
      if (bug.found) existing.firstDiscoverySource ??= bug.found === "review" ? "review" : "automated";
      return existing;
    }
    if (!t.introducedDefectIds.has(identity.defectId)) {
      t.introducedDefectIds.add(identity.defectId);
      t.population.introduced++;
    }
    const category = defectCategoryForBug(bug, ctx.seed, p.key, idx);
    const severity = bug.blocking ? 0.8 : 0.45;
    const authorAssumptionFault = authorIsAgent && uniform("testing:shared-agent", ctx.seed, p.key, idx) < 0.42;
    const created = createLatentDefect({
      seed: ctx.seed,
      id: identity.defectId,
      identity,
      repository: identity.repositoryId,
      ownerTeam: p.domain ?? "core",
      category,
      severity,
      introducedAt: identity.introducedAt ?? ctx.now ?? 0,
      codeRevision: p.revision ?? 0,
      originDefectId: identity.parentDefectId ?? undefined,
      originatingRepairId: identity.originatingRepairId ?? undefined,
      authorBom,
      authorAssumptionFault,
      discoverability: {
        category,
        regression: Boolean(bug.regression || bug.origin > 0 || identity.parentDefectId),
        affectedComponents: identity.affectedComponents,
        reproducibility: clamp01(0.45 + 0.45 * uniform("testing:repro", ctx.seed, p.key, idx)),
        observability: clamp01(0.4 + 0.45 * uniform("testing:obs", ctx.seed, p.key, idx)),
        triggerComplexity: clamp01(0.25 + 0.55 * uniform("testing:trig", ctx.seed, p.key, idx)),
        domainKnowledgeRequired: clamp01(0.2 + 0.6 * uniform("testing:dom", ctx.seed, p.key, idx)),
        specificationAmbiguity: clamp01(
          (1 - ctx.config.testing.requirementsQuality) * (0.5 + 0.5 * uniform("testing:amb", ctx.seed, p.key, idx))
        ),
      },
    });
    if (bug.found) created.firstDiscoverySource = bug.found === "review" ? "review" : "automated";
    t.defectById.set(created.id, created);
    return created;
  });
  for (const row of rows) t.defectById.set(row.id, row);
  t.defects.set(p.key, rows);
}

function recordActorBelief(ctx, actorId, evidenceType, id, strength = 0.6) {
  if (!ctx?.config?.developerModel || !actorId) return false;
  const profile = ctx.org?.actors?.get(actorId)?.developerProfile;
  if (!profile) return false;
  return recordDeveloperBeliefEvidence(profile, {
    id,
    at: ctx.now ?? 0,
    evidenceType,
    strength: clamp01(Math.max(0.05, strength)),
  });
}

function publishFinding(ctx, p, defect, bug, source, actor, provenance = {}) {
  if (!bug) return;
  const channel = provenance.channel ?? (source === "review" ? "review" : "automated");
  appendNativeDefectEvidence(bug, p, {
    channel,
    strategy: provenance.strategy ?? (source === "review" ? "exploratory" : "testing-suite"),
    actorId: actor,
    assetId: provenance.assetId ?? null,
    checkId: provenance.checkId ?? `${source}:${p.id}:r${p.revision ?? 0}`,
    attempt: provenance.attempt ?? 0,
    at: ctx.now,
  });
  if (bug.found) {
    defect.firstDiscoverySource ??= bug.found === "review" ? "review" : "automated";
    return;
  }
  defect.testingDiscovery = true;
  defect.firstDiscoverySource = channel;
  bug.found = source;
  bug.detectedBy = actor;
  if (source === "review") {
    recordActorBelief(ctx, actor, "independent-discovery", `discovery:${p.id}:${defect.id}:${actor}`, 0.6);
    if (p?.identity?.engine) {
      for (const participant of new Set([actor, p.sponsor].filter(Boolean))) {
        recordActorBelief(ctx, participant, "confirmed-agent-defect", `agent-defect:${p.id}:${defect.id}:${participant}`, 0.65);
      }
    }
  }
  recordDefectDiscovery(ctx, bug, source, { requiredLedger: false });
  if (p.repair) p.repair.observedQuality = Math.max(0, p.repair.observedQuality -
    4 * bug.severity * (bug.category === "functional" ? 2 : 1));
  if (bug.architectureComponent) p.architecture.detections.push({
    component: bug.architectureComponent, source, by: actor, at: ctx.now,
  });
}

function retainCheck(ctx, row) {
  const t = ctx.testing;
  ensureTestingPopulationState(t);
  const log = t.checkLog;
  log.push(row);
  t.checkById.set(row.checkId, row);
  t.seenCheckOutcomes.push([row.checkId, row.failure ?? null]);
  t.seenCheckOutcomeMap.set(row.checkId, row.failure ?? null);
  while (t.seenCheckOutcomes.length > MAX_CHECK_LOG * 8) {
    const oldest = t.seenCheckOutcomes.shift();
    if (oldest?.[0] && !t.checkById.has(oldest[0])) {
      t.seenCheckOutcomeMap.delete(oldest[0]);
    }
  }
  if (log.length <= MAX_CHECK_LOG) return;
  const pinned = new Set([row.checkId]);
  const openTargetIds = new Set();
  for (const item of ctx.items?.values() ?? []) {
    if (item?.id != null) openTargetIds.add(item.id);
    for (const run of [item?.failedReadyRun, item?.failedRun]) {
      if (run?.testingCheckId) pinned.add(run.testingCheckId);
    }
  }
  for (let i = log.length - 1; i >= 0; i--) {
    const c = log[i];
    const investigated = (c.investigationHistory ?? []).some(inv => inv.cause && inv.cause !== "inconclusive");
    if (c.conclusion === "failure" && !investigated && openTargetIds.has(c.target)) {
      pinned.add(c.checkId);
    }
  }
  while (log.length > MAX_CHECK_LOG) {
    const index = log.findIndex(c => !pinned.has(c.checkId));
    if (index < 0) break;
    const [evicted] = log.splice(index, 1);
    if (evicted?.checkId) t.checkById.delete(evicted.checkId);
    if (evicted?.conclusion === "failure") {
      if (typeof evicted.underlyingCause === "string" && evicted.underlyingCause !== "genuine-defect") {
        t.archivedTotals.falsePositiveChecks++;
      }
      if (!evicted.defectEvidenceRecorded) {
        t.archivedTotals.nonDefectFailedChecks++;
      }
      if (!evicted.confirmedDefectEvidenceRecorded) {
        t.archivedTotals.observableNonDefectFailedChecks++;
      }
      const investigated = (evicted.investigationHistory ?? []).some(inv => inv.cause && inv.cause !== "inconclusive");
      if (!investigated) {
        t.archivedTotals.pendingDiagnoses++;
      }
    }
  }
}

/**
 * Execute persistent `TestAsset`s and conditional detection on a PR check run.
 *
 * @param {any} ctx
 * @param {any} p
 * @param {any} run
 * @param {boolean} [preview]
 * @param {string|null} [workflowFailure]
 */
export function evaluateTestingOnPRCheck(ctx, p, run, preview = false, workflowFailure = null) {
  const t = ctx.testing;
  if (!t || preview || p.kind !== "pull") return workflowFailure;
  ensureTestingPopulationState(t);
  const revision = p.revision ?? 0;
  const serial = run?.serial ?? `import:${p.episode ?? 0}`;
  const checkId = `${p.id}:r${revision}:run${serial}`;
  const previous = t.checkById.get(checkId);
  if (previous) return previous.failure;
  if (t.seenCheckOutcomeMap.has(checkId)) return t.seenCheckOutcomeMap.get(checkId);
  produceTestingDefects(ctx, p);
  const cfg = ctx.config.testing;
  const defects = t.defects.get(p.key) ?? [];
  const strategies = strategiesFor(cfg, p).filter(s => s.execution !== "human");
  if (!strategies.length && !workflowFailure) return null;
  const suiteAssets = [];
  for (const strategy of strategies) {
    const assets = t.assets.filter(a => a.strategy.name === strategy.name && a.strategy.execution !== "human");
    if (!assets.length) {
      suiteAssets.push(createTestAsset({
        id: `stage:${strategy.name}`, strategy, componentIds: p.regions?.length ? p.regions : [p.domain ?? "core"],
        flakiness: cfg.flakinessBase,
      }));
    } else {
      const matches = assets.filter(a => a.componentIds.some(c => p.regions?.includes(c) || c === p.domain || c.startsWith("core")));
      suiteAssets.push(...(matches.length ? matches : assets.slice(0, 3)).filter(a => a.status === "active"));
    }
  }
  if (!suiteAssets.length && !workflowFailure) return null;
  if (run?.serial != null) run.testingCheckId = checkId;

  const durationSeconds = Math.max(15, run?.seconds ?? 60);
  const runnerUtil = clamp01((ctx.jobs?.size ?? 1) / Math.max(2, ctx.config.runnerSlots ?? 4));
  const queueDelaySeconds = Math.round(runnerUtil * 45);
  const computeCost = suiteAssets.length ? durationSeconds * t.ledger.pricing.runnerSecondCost * Math.max(1, suiteAssets.length * 0.35) : 0;
  const envCost = suiteAssets.length ? (durationSeconds / 3600) * cfg.environmentHourlyCost : 0;
  t.ledger.charge(`pr-compute:${p.key}:r${p.revision}:${t.chargeSeq++}`, "compute", computeCost, ctx.now, {
    prId: p.id,
    checkId,
    costKind: "runner-execution",
  });
  t.ledger.charge(`pr-env:${p.key}:r${p.revision}:${t.chargeSeq++}`, "environment", envCost, ctx.now, {
    prId: p.id,
    checkId,
    costKind: "runner-execution",
  });
  t.stats.runs += 1;

  const priorKnowledge = clamp01(
    ((p.regions ?? [p.domain ?? "core"]).reduce((acc, c) => acc + (t.exploratoryInsights.get(c) ?? 0), 0)) * 0.25
  );

  const infrastructure = run?.incident || run?.operationFailure || run?.executionFailure;
  const symptom = infrastructure ? "runner-error" : workflowFailure === "flake" ? "intermittent-failure" : "assertion-failure";
  const checkExec = workflowFailure ? {
    observable: { conclusion: "failure", symptom, durationSeconds, failingAssetIds: [], logClue: symptom },
    latent: { underlyingCause: infrastructure ? "infrastructure-failure" :
      workflowFailure === "flake" ? "flaky-test" : "genuine-defect", evidence: [] },
  } : evaluateCheckExecution({
    seed: ctx.seed,
    runKey: checkId,
    assets: suiteAssets,
    defects,
    environmentFidelity: cfg.environmentFidelity,
    requirementsQuality: cfg.requirementsQuality,
    infrastructureFailureRate: 0.01,
    timeoutPressure: runnerUtil * 0.25,
    priorExploratoryKnowledge: priorKnowledge,
    independence: cfg.agentIndependence,
    executionOrdinal: run?.attempt ?? 0,
  });
  const nativeBugs = indexNativeDefects(p, p.bugs ?? []);
  const defectsById = new Map(defects.map(d => [d.id, d]));
  const evidenceDefectIds = [];
  const confirmedEvidenceDefectIds = [];
  for (const event of checkExec.latent.evidence ?? []) {
    const defect = defectsById.get(event.defectId);
    if (!defect) fail(`Testing evidence references unknown defect ${event.defectId}`);
    recordTestingEvidence(defect, { ...event, checkId, observedAt: ctx.now,
      confirmedAt: event.detected ? ctx.now : null });
    if (!evidenceDefectIds.includes(defect.id)) evidenceDefectIds.push(defect.id);
    if (event.detected) {
      if (!confirmedEvidenceDefectIds.includes(defect.id)) confirmedEvidenceDefectIds.push(defect.id);
      publishFinding(ctx, p, defect, resolveNativeDefect(defect, nativeBugs), "test", event.actor, {
        channel: event.channel ?? "automated",
        strategy: event.strategy,
        assetId: event.assetId ?? null,
        checkId,
        attempt: event.attempt ?? (run?.attempt ?? 0),
      });
    }
  }
  if (!workflowFailure && !["runner-error", "env-error", "timed-out"].includes(checkExec.observable.symptom)) {
    for (const asset of suiteAssets) asset.executionCount = (asset.executionCount ?? 0) + 1;
    verifyTestingRepairs(ctx, p, "CI", checkId, {
      suiteAssets,
      conclusion: checkExec.observable.conclusion,
      symptom: checkExec.observable.symptom,
      detectedDefectIds: confirmedEvidenceDefectIds,
    });
  }
  const failure = workflowFailure ?? (checkExec.observable.conclusion === "failure"
    ? checkExec.observable.symptom === "assertion-failure" ? "test" : "flake" : null);
  retainCheck(ctx, {
    checkId,
    serial,
    failure,
    attempt: run?.attempt ?? 0,
    previousRun: run?.previousRun ?? null,
    trigger: run?.trigger ?? "pull_request",
    at: ctx.now,
    target: p.id,
    revision: p.revision ?? 0,
    conclusion: checkExec.observable.conclusion,
    symptom: checkExec.observable.symptom,
    durationSeconds: checkExec.observable.durationSeconds,
    turnaroundSeconds: checkExec.observable.durationSeconds + queueDelaySeconds,
    exercisingAssetIds: suiteAssets.map(a => a.id),
    failingAssetIds: checkExec.observable.failingAssetIds,
    logClue: checkExec.observable.logClue,
    underlyingCause: checkExec.latent.underlyingCause,
    defectEvidenceRecorded: evidenceDefectIds.length > 0,
    confirmedDefectEvidenceRecorded: confirmedEvidenceDefectIds.length > 0,
    evidenceDefectIds,
    investigationHours: 0,
  });
  return failure;
}

/**
 * Model human review and exploratory testing sessions on a PR, converting discoveries
 * into organizational domain insights and regression `TestAsset`s.
 *
 * @param {any} ctx
 * @param {any} p
 * @param {string} reviewerId
 * @param {number} effortSeconds
 * @param {number} [effectiveSeconds]
 */
export function evaluateExploratoryReviewTesting(ctx, p, reviewerId, effortSeconds, effectiveSeconds = undefined) {
  const t = ctx.testing;
  if (!t || p.kind !== "pull") return false;
  ensureTestingPopulationState(t);
  const sessionId = `${p.id}:r${p.revision ?? 0}:${reviewerId}:${ctx.now ?? 0}`;
  if (t.evaluatedReviewSessionSet.has(sessionId)) return false;
  t.evaluatedReviewSessions.push(sessionId);
  t.evaluatedReviewSessionSet.add(sessionId);
  if (t.evaluatedReviewSessions.length > MAX_SETTLED_DEFECTS) {
    const evictedSession = t.evaluatedReviewSessions.shift();
    if (evictedSession) t.evaluatedReviewSessionSet.delete(evictedSession);
  }
  produceTestingDefects(ctx, p);
  const cfg = ctx.config.testing;
  const dev = developer(ctx.config, reviewerId);
  const expertise = clamp01((competency(dev, p.domain) ?? 65) / 100);
  const review = effectiveSeconds == null && ctx.jobs && [...ctx.jobs.values()].find(j =>
    j.action === "review" && j.owner === reviewerId && j.target === p.id);
  const hours = Math.max(0, (review?.productiveSeconds ?? effortSeconds) / 3600);
  const strategies = cfg.defaultStrategy ? strategiesFor(cfg, p) : [];
  const manual = strategies.find(s => s.execution === "human" && s.design !== "adaptive-human");
  const exploration = strategies.find(s => s.execution === "human" && s.design === "adaptive-human");
  const share = manual && !exploration ? 0 : exploration && !manual ? 1 : cfg.exploratoryAllocation;
  const expHours = hours * share;
  const manualHours = hours - expHours;

  t.stats.engineeringHours += hours;
  t.stats.exploratoryHours += expHours;
  t.stats.manualHours += manualHours;
  t.ledger.chargeEngineeringHours(
    `review-explore:${p.key}:${reviewerId}:${t.chargeSeq++}`,
    "manualExecution",
    manualHours + expHours,
    ctx.now,
    true,
    {
      prId: p.id,
      actorId: reviewerId,
      checkId: `exp:${sessionId}`,
      costKind: "human-inspection",
    },
  );

  const nativeBugs = indexNativeDefects(p, p.bugs ?? []);
  const defects = t.defects.get(p.key) ?? [];
  for (const d of defects) {
    const bug = resolveNativeDefect(d, nativeBugs);
    if (bug.found && d.confirmedAt == null) recordTestingEvidence(d, {
      strategy: bug.found === "review" ? "code-review" : "workflow",
      actor: bug.detectedBy ?? reviewerId,
      channel: bug.found === "review" ? "review" : "automated",
      checkId: `review:${sessionId}`,
      observedAt: ctx.now,
      confirmedAt: ctx.now,
    });
  }
  if (!hours) return false;

  let belief = t.beliefs.get(reviewerId);
  if (!belief) {
    belief = createTestingBeliefState({ domainExpertise: expertise });
    t.beliefs.set(reviewerId, belief);
  } else {
    belief.domainExpertise = clamp01(Math.max(belief.domainExpertise, expertise));
  }

  const component = p.regions?.[0] ?? p.domain ?? "core";
  const externalSkillModel = Boolean(ctx.org && ctx.config.organization?.knowledge);
  const reviewerProfile = ctx.config.developerModel
    ? ctx.org?.actors?.get(reviewerId)?.developerProfile
    : undefined;
  if (externalSkillModel) {
    belief.componentFamiliarity[component] = clamp01(0.55 + 0.39 * knowledge(ctx, reviewerId, p));
  }
  const effectiveHours = Math.max(0, (effectiveSeconds ?? effortSeconds) / 3600);
  const npcVerification = effectiveSeconds == null && reviewerProfile
    ? reviewerProfile.capabilities.verification : undefined;
  let found = false;
  if (manualHours > 0 && manual) {
    for (const d of defects) {
      const bug = resolveNativeDefect(d, nativeBugs);
      const result = evaluateConditionalDetection(d, {
        seed: ctx.seed, strategy: manual, componentIds: [component], availableTimeHours: manualHours,
        effectiveReviewHours: effectiveHours * (1 - share), npcExpertise: expertise, npcVerification,
        requirementsQuality: cfg.requirementsQuality, environmentFidelity: cfg.environmentFidelity,
      });
      if (result.observed) recordTestingEvidence(d, {
        strategy: manual.name, actor: reviewerId, channel: "manual", checkId: `manual:${sessionId}`,
        confidence: result.pRecognizeGivenObserve,
        observedAt: ctx.now, confirmedAt: result.detected ? ctx.now : null,
      });
      if (result.detected) {
        if (bug.found || d.confirmedAt != null && d.firstDiscoveredBy && d.firstDiscoveredBy !== reviewerId) {
          t.stats.duplicateDiscoveryEffortHours += manualHours / Math.max(1, defects.length);
        }
        const wasFound = Boolean(bug.found);
        publishFinding(ctx, p, d, bug, "review", reviewerId, {
          channel: "manual",
          strategy: manual.name,
          checkId: `manual:${sessionId}`,
        });
        if (!wasFound) found = true;
      }
    }
  }
  if (!expHours) {
    if (manualHours > 0) {
      const manualDetectedIds = defects.filter(d =>
        (d.evidence ?? []).some(e => e.checkId === `manual:${sessionId}` && e.confirmedAt != null)
      ).map(d => d.id);
      verifyTestingRepairs(ctx, p, reviewerId, `manual:${sessionId}`, {
        componentIds: p.regions?.length ? p.regions : [component],
        detectedDefectIds: manualDetectedIds,
      });
    }
    return found;
  }
  const session = runExploratorySession({
    seed: ctx.seed,
    sessionId: `exp:${sessionId}`,
    actor: reviewerId,
    tick: ctx.now,
    defects,
    beliefs: belief,
    component,
    hours: expHours,
    effectiveReviewHours: effectiveHours * share,
    npcVerification,
    environmentFidelity: cfg.environmentFidelity,
    requirementsQuality: cfg.requirementsQuality,
    documentationCapital: t.stats.documentationCapital,
    sessionOrdinalOnRevision: p.reviewers?.length ?? 0,
    convertDiscoveries: strategies.some(s => s.execution !== "human"),
    strategy: exploration ?? "exploratory",
    externalSkillModel,
  });

  t.stats.documentationCapital = clamp01(t.stats.documentationCapital + session.documentationGain);
  t.stats.duplicateDiscoveryEffortHours += session.duplicateDiscoveryEffortHours ?? 0;

  if (session.corroboratedDefects?.length > 0) {
    const corroboratedSet = new Set(session.corroboratedDefects);
    for (const d of defects) {
      if (!corroboratedSet.has(d.id)) continue;
      publishFinding(ctx, p, d, resolveNativeDefect(d, nativeBugs), "review", reviewerId, {
        channel: "exploratory",
        strategy: (exploration ?? { name: "exploratory" }).name ?? "exploratory",
        checkId: `exp:${sessionId}`,
      });
    }
  }

  if (session.discoveredDefects.length > 0) {
    const foundSet = new Set(session.discoveredDefects);
    for (const d of defects) {
      if (!foundSet.has(d.id)) continue;
      publishFinding(ctx, p, d, resolveNativeDefect(d, nativeBugs), "review", reviewerId, {
        channel: "exploratory",
        strategy: (exploration ?? { name: "exploratory" }).name ?? "exploratory",
        checkId: `exp:${sessionId}`,
      });
      for (const comp of d.discoverability.affectedComponents) {
        t.exploratoryInsights.set(comp, clamp01((t.exploratoryInsights.get(comp) ?? 0) + 0.14));
      }
    }
    for (const regAsset of session.createdRegressionAssets) {
      regAsset.id = `reg:${p.id}:${t.nextAssetSeq++}`;
      t.assets.push(regAsset);
      t.ledger.charge(
        `reg-asset:${regAsset.id}:${t.chargeSeq++}`,
        "implementation",
        regAsset.implementationCost * 0.5,
        ctx.now,
        {
          prId: p.id,
          assetId: regAsset.id,
          actorId: reviewerId,
          defectIds: session.discoveredDefects,
          costKind: "asset-implementation",
        },
      );
    }
    if (t.assets.length > cfg.maxActiveAssets) {
      t.assets = compactTestAssetCohorts(t.assets, cfg.maxActiveAssets);
    }
    verifyTestingRepairs(ctx, p, reviewerId, `exp:${sessionId}`, {
      componentIds: p.regions?.length ? p.regions : [component],
      detectedDefectIds: [...new Set([...session.discoveredDefects, ...(session.corroboratedDefects ?? [])])],
    });
    return true;
  }
  verifyTestingRepairs(ctx, p, reviewerId, `exp:${sessionId}`, {
    componentIds: p.regions?.length ? p.regions : [component],
    detectedDefectIds: [...(session.corroboratedDefects ?? [])],
  });
  return found;
}

/**
 * Apply architectural churn, obsolescence, and escaped-defect accounting when a PR closes or merges.
 *
 * @param {any} ctx
 * @param {any} p
 * @param {boolean} merged
 */
export function applyMergeToTesting(ctx, p, merged, options = {}) {
  const t = ctx.testing;
  if (!t || p.kind !== "pull" || p.testingSettled) return;
  ensureTestingPopulationState(t);
  p.testingSettled = true;
  const cfg = ctx.config.testing;
  produceTestingDefects(ctx, p);
  const defects = t.defects.get(p.key) ?? [];

  if (merged) {
    const changedComponents = p.regions?.length ? p.regions : [p.domain ?? "core"];
    for (const asset of t.assets) {
      applyArchitecturalChange(asset, {
        changedComponents,
        interfaceVolatility: cfg.interfaceVolatility,
        dependencyChurn: clamp01(cfg.interfaceVolatility * 0.65),
        behaviorShift: clamp01(cfg.interfaceVolatility * 0.75),
      });
    }

    const sharedIncidentId = options.incidentId ?? p.incidentId ?? undefined;
    const nativeBugs = indexNativeDefects(p, p.bugs ?? []);
    const directParticipants = [...new Set([p.author, p.sponsor, ...(p.reviewers ?? [])].filter(Boolean))];
    for (const d of defects) {
      const bug = resolveNativeDefect(d, nativeBugs);
      if (!bug.resolved && !t.settledDefectIds.has(d.id)) {
        d.escapedObserved = Boolean(d.confirmedAt != null || d.incidentObservedAt != null);
        d.status = "escaped";
        d.escapedAt = ctx.now;
        if (sharedIncidentId) d.incidentId ??= String(sharedIncidentId);
        t.settledDefectIds.add(d.id);
        t.population.escaped++;
        if (cfg.escapeValuationPolicy !== "realized-incident") {
          const chargeRes = t.ledger.chargeIncident({
            incidentId: sharedIncidentId,
            defectId: d.id,
            severity: d.severity,
            tick: ctx.now,
            attribution: { prId: p.id },
          });
          d.remediationCostCharged = chargeRes.amount;
          d.sharedIncidentBaseDeduplicated = chargeRes.sharedBaseDeduplicated;
          if (!d.escapedObserved && chargeRes.amount > 0) {
            t.hiddenEscapeStats.costUsd += chargeRes.amount;
            t.hiddenEscapeStats.entries += 1;
            if (chargeRes.sharedBaseDeduplicated) {
              t.hiddenEscapeStats.deduplicatedEntries += 1;
            }
          }
        } else {
          d.remediationCostCharged = 0;
        }
        if (d.escapedObserved) {
          for (const participantId of directParticipants) {
            const belief = t.beliefs.get(participantId);
            if (belief) updateTestingBeliefs(belief, { type: "escaped-defect", severity: d.severity });
          }
        }
        retainSettledDefect(t, "resolvedDefects", d);
      }
    }
  } else {
    for (const d of defects) {
      if (t.settledDefectIds.has(d.id)) continue;
      d.status = "retired";
      d.retiredAt = ctx.now;
      t.settledDefectIds.add(d.id);
      t.population.retired++;
      retainSettledDefect(t, "retiredDefects", d);
    }
  }
  t.defects.delete(p.key);
}

/**
 * Notify operational testing and developer belief models of an observed production incident.
 * Unobserved escaped defects remain silent until surfaced by an incident or report.
 */
export function notifyTestingIncident(ctx, {
  incidentId = undefined,
  defectIds = [],
  componentIds = [],
  severity = 0.7,
  participants = [],
  broadcast = false,
} = {}) {
  const t = ctx?.testing;
  if (!t || typeof incidentId !== "string" || !incidentId) return { matchedDefectIds: [], notifiedActors: [] };
  ensureTestingPopulationState(t);
  if (t.notifiedIncidentSet.has(incidentId)) {
    const prior = t.incidents.find(inc => inc.incidentId === incidentId);
    return { matchedDefectIds: [...(prior?.defectIds ?? [])], notifiedActors: [] };
  }
  const targetIds = new Set(Array.isArray(defectIds) ? defectIds.map(String) : []);
  const targetComponents = new Set(Array.isArray(componentIds) ? componentIds.map(String) : []);
  const matched = [];
  let anyActualSharedBaseDeduplicated = false;
  let actualChargedIncidentCost = 0;

  const revealHiddenEscapeCost = d => {
    const charged = d.remediationCostCharged ?? 0;
    if (charged > 0) {
      t.hiddenEscapeStats.costUsd = Math.max(0, t.hiddenEscapeStats.costUsd - charged);
      t.hiddenEscapeStats.entries = Math.max(0, t.hiddenEscapeStats.entries - 1);
      if (d.sharedIncidentBaseDeduplicated) {
        t.hiddenEscapeStats.deduplicatedEntries = Math.max(0, t.hiddenEscapeStats.deduplicatedEntries - 1);
      }
    }
  };

  for (const d of t.resolvedDefects) {
    if (d.status !== "escaped") continue;
    const matchesId = targetIds.size > 0 && targetIds.has(d.id);
    const matchesComponent = targetIds.size === 0 && targetComponents.size > 0 &&
      d.discoverability.affectedComponents.some(c => targetComponents.has(c));
    const matchesFallback = targetIds.size === 0 && targetComponents.size === 0 && d.escapedObserved === false;
    if (!matchesId && !matchesComponent && !matchesFallback) continue;
    const wasHidden = d.escapedObserved === false;
    d.escapedObserved = true;
    d.incidentObservedAt ??= ctx.now ?? 0;
    d.incidentId ??= incidentId;
    if (wasHidden) revealHiddenEscapeCost(d);
    if ((d.remediationCostCharged ?? 0) === 0) {
      const chargeRes = t.ledger.chargeIncident({
        incidentId,
        defectId: d.id,
        severity: d.severity,
        tick: ctx.now ?? 0,
        attribution: { actorId: participants[0] ?? "production" },
      });
      d.remediationCostCharged = chargeRes.amount;
      d.sharedIncidentBaseDeduplicated = chargeRes.sharedBaseDeduplicated;
      anyActualSharedBaseDeduplicated ||= chargeRes.sharedBaseDeduplicated;
      actualChargedIncidentCost += chargeRes.amount;
    } else {
      anyActualSharedBaseDeduplicated ||= Boolean(d.sharedIncidentBaseDeduplicated);
      actualChargedIncidentCost += d.remediationCostCharged ?? 0;
    }
    recordTestingEvidence(d, {
      strategy: "production-incident",
      actor: participants[0] ?? "production",
      channel: "incident",
      checkId: `incident:${incidentId}`,
      observedAt: ctx.now ?? 0,
      confirmedAt: ctx.now ?? 0,
    });
    d.status = "escaped";
    matched.push(d);
  }

  // Also match any older unobserved escapes compacted from `resolvedDefects` into `t.operationalEscapes`.
  for (const [escId, esc] of [...t.operationalEscapes.entries()]) {
    const matchesId = targetIds.size > 0 && targetIds.has(escId);
    const matchesComponent = targetIds.size === 0 && targetComponents.size > 0 &&
      (esc.affectedComponents ?? []).some(c => targetComponents.has(c));
    const matchesFallback = targetIds.size === 0 && targetComponents.size === 0 && matched.length === 0;
    if (!matchesId && !matchesComponent && !matchesFallback) continue;
    revealHiddenEscapeCost(esc);
    if ((esc.remediationCostCharged ?? 0) === 0) {
      const chargeRes = t.ledger.chargeIncident({
        incidentId,
        defectId: esc.id,
        severity: esc.severity,
        tick: ctx.now ?? 0,
        attribution: { actorId: participants[0] ?? "production" },
      });
      esc.remediationCostCharged = chargeRes.amount;
      esc.sharedIncidentBaseDeduplicated = chargeRes.sharedBaseDeduplicated;
      anyActualSharedBaseDeduplicated ||= chargeRes.sharedBaseDeduplicated;
      actualChargedIncidentCost += chargeRes.amount;
    } else {
      anyActualSharedBaseDeduplicated ||= Boolean(esc.sharedIncidentBaseDeduplicated);
      actualChargedIncidentCost += esc.remediationCostCharged ?? 0;
    }
    t.archivedTotals.observableEscapedDefects++;
    t.archivedTotals.observations++;
    t.archivedTotals.observableObservations++;
    if (esc.confirmedAt == null) {
      t.archivedTotals.confirmedDefects++;
      t.archivedTotals.firstDiscoveries++;
      t.archivedTotals.undiscoveredEscapedDefects = Math.max(0, (t.archivedTotals.undiscoveredEscapedDefects ?? 0) - 1);
      if (esc.introducedAt != null) {
        t.archivedTotals.detectionLatencyHoursSum += Math.max(0, (ctx.now ?? 0) - esc.introducedAt) / 3600;
        t.archivedTotals.detectionLatencyCount++;
      }
    }
    if (esc.isRegression) {
      t.archivedTotals.observableRegressions++;
    }
    t.operationalEscapes.delete(escId);
    matched.push(esc);
  }

  const recipients = broadcast
    ? [...(ctx.roster?.() ?? t.beliefs.keys())]
    : [...new Set(participants.filter(Boolean))];
  const effectiveSeverity = matched.length
    ? Math.max(...matched.map(d => d.severity))
    : clamp01(severity);
  t.notifiedIncidentIds.push(incidentId);
  t.notifiedIncidentSet.add(incidentId);
  if (t.notifiedIncidentIds.length > MAX_SETTLED_DEFECTS * 4) {
    const evictedIncidentId = t.notifiedIncidentIds.shift();
    if (evictedIncidentId) t.notifiedIncidentSet.delete(evictedIncidentId);
  }
  const sharedBaseCost = t.ledger.pricing.incidentBaseCost;
  const marginalSeverityCost = matched.length
    ? matched.reduce((s, d) => s + d.severity * t.ledger.pricing.incidentSeverityCost, 0)
    : effectiveSeverity * t.ledger.pricing.incidentSeverityCost;
  t.incidents.push({
    incidentId,
    observedAt: ctx.now ?? 0,
    defectIds: matched.map(d => d.id),
    severity: effectiveSeverity,
    sharedBaseCost,
    marginalSeverityCost,
    deduplicatedIncidentCost: matched.length > 0 ? actualChargedIncidentCost : sharedBaseCost + marginalSeverityCost,
    sharedBaseDeduplicated: anyActualSharedBaseDeduplicated,
  });
  if (t.incidents.length > MAX_SETTLED_DEFECTS) {
    t.incidents.shift();
    t.archivedTotals.incidents++;
  }
  for (const actorId of recipients) {
    let belief = t.beliefs.get(actorId);
    if (!belief && ctx.roster?.().includes(actorId)) {
      belief = createTestingBeliefState();
      t.beliefs.set(actorId, belief);
    }
    if (belief) {
      updateTestingBeliefs(belief, { type: "escaped-defect", severity: effectiveSeverity });
    }
    if (matched.some(d => d.authorBom)) {
      recordActorBelief(ctx, actorId, "confirmed-agent-defect", `incident:${incidentId}:agent:${actorId}`, effectiveSeverity);
    }
  }
  return { matchedDefectIds: matched.map(d => d.id), notifiedActors: recipients };
}

/**
 * Record failure triage / repair maintenance and update developer trust beliefs.
 *
 * @param {any} ctx
 * @param {any} _p
 * @param {string} ownerId
 * @param {number} seconds
 */
export function recordTestingTriageAndRepair(ctx, _p, ownerId, seconds, checkId = null, investigation = false, options = {}) {
  const t = ctx.testing;
  if (!t) return;
  ensureTestingPopulationState(t);
  const check = checkId ? t.checkById.get(checkId) : null;
  const attempt = options.attempt ?? 0;
  const triageKey = `${ownerId}:a${attempt}`;
  if (investigation) {
    if (!check || check.target !== _p.id || check.revision !== (_p.revision ?? 0) || !(seconds > 0)) return;
    check.triagedAttempts ??= [];
    if (check.triagedAttempts.includes(triageKey)) return;
    if (check.triagedBy && check.triagedBy !== ownerId && !options.concurrent && !options.supersede) return;
  }
  const cfg = ctx.config.testing;
  const hours = Math.max(0, seconds / 3600);
  t.stats.engineeringHours += hours;
  const triageHours = investigation ? hours : hours * 0.5;
  const matchingDefects = Array.isArray(check?.evidenceDefectIds)
    ? [...check.evidenceDefectIds]
    : checkId
      ? [...(t.defects?.values() ?? []), t.resolvedDefects ?? []].flat()
          .filter(d => (d?.evidence ?? []).some(e => e.checkId === checkId))
          .map(d => d.id)
      : [];
  t.ledger.chargeEngineeringHours(`triage:${ownerId}:${t.chargeSeq++}`, "triage", triageHours, ctx.now, true, {
    prId: _p?.id,
    checkId: checkId ?? undefined,
    actorId: ownerId,
    defectIds: matchingDefects,
    costKind: "investigation-labor",
  });
  if (check) {
    check.investigationHours = (check.investigationHours ?? 0) + triageHours;
  }
  if (investigation) {
    check.triagedBy ??= ownerId;
    check.triagedAt ??= ctx.now ?? 0;
    check.triagedActors ??= [];
    if (!check.triagedActors.includes(ownerId)) check.triagedActors.push(ownerId);
    check.triagedAttempts.push(triageKey);
    return;
  }

  const degraded = t.assets
    .filter(a => a.status !== "retired" && (a.maintenanceDebt > 0.25 || a.flakiness > 0.12))
    .sort((a, b) => (b.maintenanceDebt + b.flakiness) - (a.maintenanceDebt + a.flakiness))[0];
  if (degraded && hours && cfg.maintenanceAllocation) {
    const maintHours = hours * Math.min(0.5, cfg.maintenanceAllocation);
    t.stats.maintenanceHours += maintHours;
    maintainTestAsset(degraded, {
      now: ctx.now,
      effortFraction: clamp01(0.45 + maintHours),
    });
    t.ledger.chargeEngineeringHours(`maint:${degraded.id}:${t.chargeSeq++}`, "maintenance", maintHours, ctx.now, true, {
      prId: _p?.id,
      assetId: degraded.id,
      actorId: ownerId,
      costKind: "testing-maintenance",
    });
    if (t.beliefs.has(ownerId)) {
      const active = t.assets.filter(a => a.status !== "retired");
      const ratio = active.length ? active.reduce((s, a) => s + a.maintenanceDebt, 0) / active.length : 0;
      updateTestingBeliefs(t.beliefs.get(ownerId), { type: "maintenance-backlog", backlogRatio: ratio });
    }
  }
}

function cloneRepairAttempt(attempt) {
  return {
    ...attempt,
    ...(Array.isArray(attempt.defectIds) && { defectIds: [...attempt.defectIds] }),
    ...(Array.isArray(attempt.targetDefectIds) && { targetDefectIds: [...attempt.targetDefectIds] }),
    ...(Array.isArray(attempt.resolvedDefectIds) && { resolvedDefectIds: [...attempt.resolvedDefectIds] }),
    ...(Array.isArray(attempt.incompleteDefectIds) && { incompleteDefectIds: [...attempt.incompleteDefectIds] }),
    ...(Array.isArray(attempt.introducedDefectIds) && { introducedDefectIds: [...attempt.introducedDefectIds] }),
  };
}

function syncTestingRepairAttempts(t, p) {
  const attempts = p?.repair?.attempts;
  if (!Array.isArray(attempts) || !attempts.length) return;
  for (const attempt of attempts) {
    const copy = cloneRepairAttempt(attempt);
    const existing = t.repairById.get(attempt.repairId);
    if (existing) {
      Object.assign(existing, copy);
    } else {
      t.repairs.push(copy);
      t.repairById.set(copy.repairId, copy);
      if (t.repairs.length > MAX_SETTLED_DEFECTS) {
        const settledIdx = t.repairs.findIndex(r => r.verificationStatus !== "pending");
        const evictIdx = settledIdx >= 0 ? settledIdx : 0;
        const [evicted] = t.repairs.splice(evictIdx, 1);
        if (evicted?.repairId) t.repairById.delete(evicted.repairId);
        if (evicted) {
          const isResolved = evicted.outcome === "resolved" || evicted.outcome === "partial" ||
            (evicted.resolvedDefectIds?.length ?? 0) > 0;
          const doneAt = evicted.completedAt ?? evicted.at;
          if (isResolved && doneAt != null) {
            const startAt = evicted.startedAt ?? (evicted.effortSeconds != null ? doneAt - evicted.effortSeconds : doneAt);
            t.archivedTotals.repairLatencyHoursSum += Math.max(0, doneAt - startAt) / 3600;
            t.archivedTotals.repairLatencyCount++;
          }
          if (evicted.verifiedAt != null && doneAt != null &&
              (evicted.verificationStatus === "passed" || evicted.verificationStatus === "failed")) {
            t.archivedTotals.verificationLatencyHoursSum += Math.max(0, evicted.verifiedAt - doneAt) / 3600;
            t.archivedTotals.verificationLatencyCount++;
          }
        }
      }
    }
  }
}

function hasVerificationComponentCoverage(attemptComponents, options, actorId) {
  if (!attemptComponents.size) return true;
  const matchesComp = c => attemptComponents.has(c) || (attemptComponents.has("core") && typeof c === "string" && c.startsWith("core"));
  if (actorId === "CI" && Array.isArray(options?.suiteAssets)) {
    return options.suiteAssets.some(a =>
      a?.status === "active" && Array.isArray(a.componentIds) && a.componentIds.some(matchesComp)
    );
  }
  if (actorId !== "CI" && Array.isArray(options?.componentIds) && options.componentIds.length > 0) {
    return options.componentIds.some(matchesComp);
  }
  return true;
}

export function verifyTestingRepairs(ctx, p, actorId, checkId, options = {}) {
  const t = ctx.testing;
  if (!t || !p) return;
  ensureTestingPopulationState(t);
  const revision = p.revision ?? 0;
  const openDefects = t.defects.get(p.key) ?? [];
  const allTestingDefects = [...openDefects, ...t.resolvedDefects];
  const allNativeBugs = [...(p.bugs ?? []), ...(p.resolved ?? [])];
  for (const attempt of p.repair?.attempts ?? []) {
    const resultingRev = attempt.resultingRevision ?? attempt.revision ?? 0;
    if (attempt.verificationStatus !== "pending" || revision < resultingRev) continue;
    if (actorId !== "CI" && actorId === attempt.actorId) continue;
    if (options?.sharedContextGroupId && attempt.sharedContextGroupId &&
        options.sharedContextGroupId === attempt.sharedContextGroupId) {
      continue;
    }

    const targetIds = [...new Set([
      ...(attempt.targetDefectIds ?? []),
      ...(attempt.resolvedDefectIds ?? []),
      ...(attempt.defectIds ?? []),
    ])];
    const targetSet = new Set(targetIds);
    const attemptComponents = new Set();
    for (const id of targetIds) {
      const td = t.defectById.get(id);
      for (const comp of td?.discoverability?.affectedComponents ?? []) attemptComponents.add(comp);
      const nb = allNativeBugs.find(b => b.identity?.defectId === id || b.id === id);
      for (const comp of nb?.components ?? []) attemptComponents.add(comp);
      if (nb?.architectureComponent) attemptComponents.add(nb.architectureComponent);
      if (nb?.localComponent) attemptComponents.add(nb.localComponent);
    }
    if (!attemptComponents.size) {
      for (const comp of (p.regions?.length ? p.regions : [p.domain ?? "core"])) attemptComponents.add(comp);
    }
    if (!hasVerificationComponentCoverage(attemptComponents, options, actorId)) continue;

    const confirmedRegression = allTestingDefects.some(d =>
      d.originatingRepairId === attempt.repairId && d.status === "confirmed") ||
      (p.bugs ?? []).some(b => b.identity?.originatingRepairId === attempt.repairId && b.found != null && !b.resolved);
    const hasExplicitChannelSignal = options && (options.conclusion !== undefined || options.detectedDefectIds !== undefined);
    const observedTargetFailure = hasExplicitChannelSignal
      ? (actorId === "CI"
          ? options.conclusion === "failure"
          : (options.detectedDefectIds ?? []).some(id => targetSet.has(id)))
      : allTestingDefects.some(d =>
          targetSet.has(d.id) &&
          (d.evidence ?? []).some(e => e.confirmedAt != null && (e.revision ?? 0) >= resultingRev)
        );
    const failed = Boolean(confirmedRegression || observedTargetFailure);
    const isIndependent = Boolean(actorId) && actorId !== attempt.actorId &&
      !(options?.sharedContextGroupId && attempt.sharedContextGroupId &&
        options.sharedContextGroupId === attempt.sharedContextGroupId);
    attempt.verificationStatus = failed ? "failed" : "passed";
    attempt.independentlyVerified = !failed && isIndependent;
    attempt.verifiedAt = ctx.now;
    attempt.verifiedBy = actorId;
    attempt.verificationCheckId = checkId;
    if (!attempt.assisted && attempt.actorId) {
      recordActorBelief(
        ctx,
        attempt.actorId,
        failed ? "failed-repair" : "successful-repair",
        `repair:${attempt.repairId}:${attempt.verificationStatus}`,
        failed ? 0.75 : 0.65,
      );
    }
    for (const b of p.resolved ?? []) {
      if (b.resolvedByRepairId === attempt.repairId && b.verificationStatus === "pending") {
        b.verificationStatus = attempt.verificationStatus;
        b.independentlyVerified = attempt.independentlyVerified;
        b.verifiedAt = ctx.now;
      }
    }
    for (const d of t.resolvedDefects) {
      if (d.resolvedByRepairId === attempt.repairId && d.verificationStatus === "pending") {
        d.verificationStatus = attempt.verificationStatus;
        d.independentlyVerified = attempt.independentlyVerified;
        d.verifiedAt = ctx.now;
        d.verifiedByCheckId = checkId;
      }
    }
  }
  for (const d of t.resolvedDefects) {
    if (d.status === "fixed" && d.verificationStatus === "pending" && d.identity?.originatingChangeId === String(p.id) &&
        revision >= Number(d.resolvingRevision ?? 0)) {
      const repairRec = d.resolvedByRepairId ? t.repairById.get(d.resolvedByRepairId) : null;
      if (actorId !== "CI" && repairRec?.actorId && actorId === repairRec.actorId) continue;
      const dComps = new Set(d.discoverability?.affectedComponents ?? [p.domain ?? "core"]);
      if (!hasVerificationComponentCoverage(dComps, options, actorId)) continue;
      const confirmedRegression = allTestingDefects.some(reg =>
        reg.originDefectId === d.id && reg.status === "confirmed");
      const failed = Boolean(confirmedRegression || (actorId === "CI" && options?.conclusion === "failure"));
      d.verificationStatus = failed ? "failed" : "passed";
      d.independentlyVerified = !failed && Boolean(actorId) && actorId !== repairRec?.actorId;
      d.verifiedAt = ctx.now;
      d.verifiedByCheckId = checkId;
    }
  }
  syncTestingRepairAttempts(t, p);
}

function pushInvestigationRecord(t, record) {
  t.investigations.push(record);
  if (t.investigations.length > MAX_SETTLED_DEFECTS) {
    const settledIdx = t.investigations.findIndex(inv => inv.cause !== "inconclusive");
    const evictIdx = settledIdx >= 0 ? settledIdx : 0;
    const [evicted] = t.investigations.splice(evictIdx, 1);
    if (evicted && (evicted.cause === "flaky-test" || evicted.cause === "environment-failure")) {
      t.archivedTotals.confirmedFalseAlarms++;
    }
    if (evicted && evicted.cause && evicted.cause !== "inconclusive" && evicted.completedAt != null) {
      const checkAt = evicted.checkAt ?? evicted.startedAt ?? evicted.completedAt;
      t.archivedTotals.diagnosisLatencyHoursSum += Math.max(0, evicted.completedAt - checkAt) / 3600;
      t.archivedTotals.diagnosisLatencyCount++;
    }
  }
}

export function recordTestingInvestigation(ctx, ownerId, run, diagnosis = undefined, confidence = undefined, options = {}) {
  const t = ctx.testing;
  if (!t || !run?.testingCheckId) return false;
  ensureTestingPopulationState(t);
  const check = t.checkById.get(run.testingCheckId);
  if (!check || check.serial != null && (check.serial !== run.serial || !check.triagedBy)) return false;
  if (!t.beliefs.has(ownerId)) {
    if (!ctx.roster?.().includes(ownerId)) return false;
    t.beliefs.set(ownerId, createTestingBeliefState());
  }
  if (check.conclusion && check.conclusion !== "failure") return false;
  if (check.triagedBy && check.triagedBy !== ownerId && !options.concurrent && !options.supersede && !check.triagedActors?.includes(ownerId)) return false;

  const inferred = diagnoseTestingFailure(check);
  diagnosis ??= inferred?.diagnosis;
  confidence ??= inferred?.confidence;
  if (inferred && diagnosis !== "inconclusive") {
    if (inferred.diagnosis === "environment" && diagnosis === "flake") diagnosis = "environment";
    confidence = Math.min(confidence, inferred.confidence);
  }
  check.investigationIds ??= [];
  check.investigatedBy ??= [];
  check.investigationHistory ??= [];

  const hasPrior = check.investigationIds.length > 0;
  const allowAdditional = Boolean(
    options.supersede ||
    (options.attempt != null && options.attempt >= check.investigationHistory.length) ||
    (options.concurrent && !check.investigatedBy.includes(ownerId)),
  );
  if (hasPrior && !allowAdditional) return false;

  const attempt = options.attempt ?? check.investigationHistory.length;
  const investigationId = attempt === 0 && !check.investigationIds.includes(`${check.checkId}:investigate:${ownerId}`)
    ? `${check.checkId}:investigate:${ownerId}`
    : `${check.checkId}:investigate:${ownerId}:a${attempt}`;
  if (check.investigationIds.includes(investigationId)) return false;

  if (diagnosis === "inconclusive") {
    const inconclusiveRecord = {
      investigationId,
      checkId: check.checkId,
      targetId: check.target ?? null,
      revision: check.revision ?? 0,
      serial: check.serial ?? run?.serial ?? null,
      attempt,
      actorId: ownerId,
      checkAt: check.at ?? check.triagedAt ?? ctx.now ?? 0,
      startedAt: check.triagedAt ?? ctx.now ?? 0,
      completedAt: ctx.now ?? 0,
      effortHours: check.investigationHours ?? 0,
      diagnosis: "inconclusive",
      cause: "inconclusive",
      confidence: clamp01(Number.isFinite(confidence) ? confidence : 0),
      confirmedEvidenceIds: [],
      evidenceIds: [],
      confirmedDefectIds: [],
      defectIds: [],
      supersedesInvestigationId: null,
    };
    check.investigationIds.push(investigationId);
    check.investigationHistory.push(inconclusiveRecord);
    if (!check.investigatedBy.includes(ownerId)) check.investigatedBy.push(ownerId);
    check.investigationOutcome ??= "inconclusive";
    check.investigationConfidence ??= inconclusiveRecord.confidence;
    pushInvestigationRecord(t, inconclusiveRecord);
    recordActorBelief(ctx, ownerId, "unexplained-failure", `${investigationId}:unexplained`, 0.7);
    return true;
  }

  const cause = diagnosis === "code" ? "genuine-defect" :
    diagnosis === "flake" ? "flaky-test" :
      ["environment", "dependency", "rate-limit", "timeout"].includes(diagnosis) ? "environment-failure" : null;
  if (!cause || !Number.isFinite(confidence) || confidence <= 0) return false;

  const priorConclusive = [...check.investigationHistory].reverse().find(r => r.cause !== "inconclusive") ?? null;
  const supersedesInvestigationId = (options.supersede || (priorConclusive && priorConclusive.diagnosis !== diagnosis))
    ? priorConclusive?.investigationId ?? null
    : null;

  const evidenceIds = [];
  const confirmedEvidenceIds = [];
  const defectIds = [];
  const confirmedDefectIds = [];
  const candidateDefects = Array.isArray(check.evidenceDefectIds)
    ? [...new Set(check.evidenceDefectIds)].map(id => t.defectById.get(id)).filter(Boolean)
    : [...(t.defects?.values() ?? []), t.resolvedDefects ?? []].flat();
  for (const defect of candidateDefects) {
    let matched = false;
    let confirmedMatched = false;
    for (const row of defect.evidence ?? []) {
      if (row.checkId === check.checkId) {
        row.investigationId = investigationId;
        row.investigationIds = [...new Set([...(row.investigationIds ?? []), investigationId])];
        if (row.evidenceId) {
          evidenceIds.push(row.evidenceId);
          if (row.confirmedAt != null) confirmedEvidenceIds.push(row.evidenceId);
        }
        matched = true;
        if (row.confirmedAt != null) confirmedMatched = true;
      }
    }
    if (matched) defectIds.push(defect.id);
    if (confirmedMatched) confirmedDefectIds.push(defect.id);
  }

  const record = {
    investigationId,
    checkId: check.checkId,
    targetId: check.target ?? null,
    revision: check.revision ?? 0,
    serial: check.serial ?? run?.serial ?? null,
    attempt,
    actorId: ownerId,
    checkAt: check.at ?? check.triagedAt ?? ctx.now ?? 0,
    startedAt: check.triagedAt ?? ctx.now ?? 0,
    completedAt: ctx.now ?? 0,
    effortHours: check.investigationHours ?? 0,
    diagnosis,
    cause,
    confidence: clamp01(confidence),
    confirmedEvidenceIds,
    evidenceIds,
    confirmedDefectIds,
    defectIds,
    supersedesInvestigationId,
  };
  check.investigationIds.push(investigationId);
  check.investigationHistory.push(record);
  if (!check.investigatedBy.includes(ownerId)) check.investigatedBy.push(ownerId);
  check.investigationOutcome = diagnosis;
  check.investigationConfidence = record.confidence;
  pushInvestigationRecord(t, record);

  updateTestingBeliefs(t.beliefs.get(ownerId), {
    type: "investigation-outcome",
    genuineDefect: cause === "genuine-defect",
    cause,
    confidence: record.confidence,
  });
  recordActorBelief(ctx, ownerId, "explained-failure", `${investigationId}:explained`, record.confidence);
  if (cause === "flaky-test") {
    recordActorBelief(ctx, ownerId, "confirmed-flaky-test", `${investigationId}:flake`, record.confidence);
  }
  if (cause === "genuine-defect") {
    const targetPull = check.target != null ? ctx.items?.get(check.target) : null;
    if (targetPull?.identity?.engine) {
      for (const participant of new Set([ownerId, targetPull.sponsor].filter(Boolean))) {
        recordActorBelief(
          ctx,
          participant,
          "confirmed-agent-defect",
          `${investigationId}:agent-defect:${participant}`,
          record.confidence,
        );
      }
    }
  }
  if (supersedesInvestigationId && priorConclusive && priorConclusive.diagnosis !== diagnosis) {
    recordActorBelief(
      ctx,
      priorConclusive.actorId,
      "incorrect-personal-diagnosis",
      `${investigationId}:superseded:${priorConclusive.investigationId}`,
      0.5 * record.confidence,
    );
  }
  return true;
}

/**
 * Periodic organizational testing decisions (emergent maintenance, quarantine, agentic generation, bypass).
 *
 * @param {any} ctx
 */
export function stepTestingOrganization(ctx) {
  const t = ctx.testing;
  if (!t) return;
  const day = Math.floor(ctx.now / 86400);
  if (day <= t.lastStepDay) return;
  t.lastStepDay = day;

  const cfg = ctx.config.testing;
  const nonRetired = t.assets.filter(a => a.status !== "retired");
  const meanBacklog = nonRetired.length
    ? nonRetired.reduce((s, a) => s + a.maintenanceDebt, 0) / nonRetired.length
    : 0;
  const recentFailure = t.checkLog.slice(-5).findLast(c => c.conclusion === "failure");
  const recentCheckFailed = Boolean(recentFailure);
  const pressure = effectiveReleasePressure(ctx);

  for (const id of ctx.roster()) {
    let belief = t.beliefs.get(id);
    if (!belief) {
      belief = createTestingBeliefState();
      t.beliefs.set(id, belief);
    }
    updateTestingBeliefs(belief, { type: "rest" });
    updateTestingBeliefs(belief, { type: "maintenance-backlog", backlogRatio: meanBacklog });

    const { decision } = chooseTestingAction(belief, {
      deadlinePressure: pressure,
      maintenanceBacklogRatio: meanBacklog,
      checkFailed: recentCheckFailed,
      retriesUsed: 0,
      maxRetries: 2,
      unguardedFixedDefects: t.resolvedDefects.filter(d =>
        d.status === "fixed" && d.confirmedAt != null && d.discoveredBy.length === 1).length,
      changeAmbiguity: 1 - cfg.requirementsQuality,
      symptom: recentFailure?.symptom,
      requiredChecks: true,
      allowBypass: pressure > 0.55,
    });
    t.decisionCounts[decision] = (t.decisionCounts[decision] ?? 0) + 1;
    t.decisionsLog.push({ at: ctx.now, actor: id, decision, checkFailed: recentCheckFailed });
    if (t.decisionsLog.length > 128) t.decisionsLog.shift();

    if (decision === "repair-or-quarantine-test") {
      const flakiest = t.assets.find(a => a.status === "active" && recentFailure?.investigationOutcome === "flake" &&
        recentFailure.failingAssetIds.includes(a.id));
      if (flakiest) {
        quarantineTestAsset(flakiest, ctx.now);
      } else {
        const worst = t.assets
          .filter(a => a.status !== "retired" && a.maintenanceDebt > 0.2)
          .sort((a, b) => b.maintenanceDebt - a.maintenanceDebt)[0];
        if (worst) {
          maintainTestAsset(worst, { now: ctx.now, effortFraction: 0.55 });
          const maintHours = 0.5;
          t.ledger.chargeEngineeringHours(`org-maint:${worst.id}:${t.chargeSeq++}`, "maintenance", maintHours, ctx.now, true, {
            assetId: worst.id,
            actorId: id,
            costKind: "testing-maintenance",
          });
          t.stats.maintenanceHours += maintHours;
          t.stats.engineeringHours += maintHours;
        }
      }
    } else if (decision === "invest-in-automation" || decision === "add-regression-protection") {
      const automated = strategiesFor(cfg, {}).find(s => s.execution !== "human");
      if (!automated) continue;
      const strategyName = automated.name;
      if (strategyName === "ai-generated" || strategyName === "agentic-exploratory") {
        const authorBom = createAgentTestingBom("alpha");
        const testBom = createAgentTestingBom(cfg.agentIndependence.differentModelFamilies ? "beta" : "alpha");
        const cand = runAgenticTestPipeline({
          seed: ctx.seed,
          candidateId: `agent-suite:${t.nextAssetSeq++}`,
          tick: ctx.now,
          agentCapability: 0.74,
          environmentFidelity: cfg.environmentFidelity,
          existingCoverage: nonRetired.length ? nonRetired.reduce((s, a) => s + a.behavioralCoverage, 0) / nonRetired.length : 0.35,
          requirementsQuality: cfg.requirementsQuality,
          independence: cfg.agentIndependence,
          repository: ctx.model?.name ?? "default",
          strategy: strategyName,
          componentIds: ["core-1"],
          rates: t.ledger.pricing,
          authorBom,
          testBom,
          authorAssumptionFault: !cfg.agentIndependence.separateAgents && uniform("testing:org-fault", ctx.seed, day, id) < 0.35,
          coverageGapGuided: true,
        });
        t.agenticLog.push({
          accepted: cand.accepted,
          useful: Boolean(cand.useful),
          sharedAssumptionError: cand.sharedAssumptionError,
          rejectedStage: cand.rejectedStage,
        });
        if (t.agenticLog.length > 128) t.agenticLog.shift();
        t.ledger.charge(
          `agent-inf:${day}:${id}:${t.chargeSeq++}`,
          "inference",
          cand.inferenceCalls * t.ledger.pricing.agentInferencePerCall,
          ctx.now,
          {
            actorId: id,
            ...(cand.asset?.id && { assetId: cand.asset.id }),
            costKind: "agent-inference",
          },
        );
        if (cand.reviewHours > 0) {
          t.ledger.chargeEngineeringHours(`agent-rev:${day}:${id}:${t.chargeSeq++}`, "design", cand.reviewHours, ctx.now, true, {
            actorId: id,
            ...(cand.asset?.id && { assetId: cand.asset.id }),
            costKind: "human-inspection",
          });
          t.stats.automationHours += cand.reviewHours;
          t.stats.engineeringHours += cand.reviewHours;
        }
        if (cand.accepted && cand.asset) {
          t.assets.push(cand.asset);
        }
      } else {
        const asset = createTestAsset({
          id: `auto-suite:${t.nextAssetSeq++}`,
          strategy: automated,
          componentIds: ["core-1"],
          createdAt: ctx.now,
          flakiness: cfg.flakinessBase,
        });
        t.assets.push(asset);
        t.ledger.charge(`auto-impl:${asset.id}:${t.chargeSeq++}`, "implementation", asset.implementationCost, ctx.now, {
          assetId: asset.id,
          actorId: id,
          costKind: "asset-implementation",
        });
        const implHours = asset.implementationCost / Math.max(1, cfg.hourlyEngineeringCost);
        t.stats.automationHours += implHours;
        t.stats.engineeringHours += implHours;
      }
      if (t.assets.length > cfg.maxActiveAssets) {
        t.assets = compactTestAssetCohorts(t.assets, cfg.maxActiveAssets);
      }
    }
  }
}

/**
 * Player / Clover intervention API for testing investments, repairs, retirement, exploratory sessions, and release pressure.
 *
 * @param {any} ctx
 * @param {string} action
 * @param {Record<string, any>} [options]
 */
export function interveneTesting(ctx, action, options = {}) {
  const t = ctx?.testing;
  if (!t) fail("Testing model is not enabled in this town");
  const cfg = ctx.config.testing;

  if (action === "repair-asset") {
    const asset = t.assets.find(a => a.id === options.assetId && a.status !== "retired");
    if (!asset) return false;
    const effort = clamp01(options.effort ?? 0.8);
    maintainTestAsset(asset, { now: ctx.now, effortFraction: effort, oracleImprovement: 0.05 });
    const hours = 0.75 * effort;
    t.ledger.chargeEngineeringHours(`player-maint:${asset.id}:${t.chargeSeq++}`, "maintenance", hours, ctx.now, true, {
      assetId: asset.id,
      actorId: "player",
      costKind: "testing-maintenance",
    });
    t.stats.maintenanceHours += hours;
    t.stats.engineeringHours += hours;
    return true;
  }
  if (action === "retire-asset") {
    const asset = t.assets.find(a => a.id === options.assetId && a.status !== "retired");
    if (!asset) return false;
    retireTestAsset(asset, ctx.now);
    return true;
  }
  if (action === "quarantine-asset") {
    const asset = t.assets.find(a => a.id === options.assetId && a.status === "active");
    if (!asset) return false;
    quarantineTestAsset(asset, ctx.now);
    return true;
  }
  if (action === "reactivate-asset") {
    const asset = t.assets.find(a => a.id === options.assetId && a.status === "quarantined");
    if (!asset) return false;
    reactivateTestAsset(asset, ctx.now);
    return true;
  }
  if (action === "invest-strategy") {
    const asset = createTestAsset({
      id: `player-suite:${t.nextAssetSeq++}`,
      strategy: options.strategy ?? cfg.defaultStrategy,
      componentIds: Array.isArray(options.componentIds) && options.componentIds.length ? options.componentIds : ["core-1"],
      createdAt: ctx.now,
      flakiness: cfg.flakinessBase,
    });
    t.assets.push(asset);
    t.ledger.charge(`player-impl:${asset.id}:${t.chargeSeq++}`, "implementation", asset.implementationCost, ctx.now, {
      assetId: asset.id,
      actorId: "player",
      costKind: "asset-implementation",
    });
    const hours = asset.implementationCost / Math.max(1, cfg.hourlyEngineeringCost);
    t.stats.automationHours += hours;
    t.stats.engineeringHours += hours;
    return true;
  }
  if (action === "set-release-pressure") {
    t.releasePressureOverride = unit(options.releasePressure, cfg.releasePressure, "releasePressure");
    return true;
  }
  if (action === "run-exploratory-session") {
    const component = typeof options.component === "string" && options.component ? options.component : "core";
    const hours = positive(options.hours, 1.5, 40, "hours");
    const allOpen = [...t.defects.values()].flat();
    const firstActor = ctx.roster()[0];
    const belief = (firstActor && t.beliefs.get(firstActor)) ?? createTestingBeliefState();
    const playerSessionId = `player-exp:${t.chargeSeq++}`;
    const res = runExploratorySession({
      seed: ctx.seed,
      sessionId: playerSessionId,
      actor: firstActor ?? "player",
      tick: ctx.now,
      defects: allOpen,
      beliefs: belief,
      component,
      hours,
      environmentFidelity: cfg.environmentFidelity,
      requirementsQuality: cfg.requirementsQuality,
      documentationCapital: t.stats.documentationCapital,
      convertDiscoveries: strategiesFor(cfg, { domain: component }).some(s => s.execution !== "human"),
      strategy: "exploratory",
    });
    t.stats.exploratoryHours += hours;
    t.stats.engineeringHours += hours;
    t.stats.duplicateDiscoveryEffortHours += res.duplicateDiscoveryEffortHours ?? 0;
    t.ledger.chargeEngineeringHours(`player-exp-cost:${t.chargeSeq++}`, "manualExecution", hours, ctx.now, true, {
      actorId: firstActor ?? "player",
      checkId: playerSessionId,
      defectIds: [...res.discoveredDefects, ...(res.corroboratedDefects ?? [])],
      costKind: "human-inspection",
    });
    const found = new Set([...res.discoveredDefects, ...(res.corroboratedDefects ?? [])]);
    for (const p of ctx.items.values()) {
      const defects = t.defects.get(p.key) ?? [];
      if (!defects.length) continue;
      const nativeBugs = indexNativeDefects(p, p.bugs ?? []);
      for (const d of defects) {
        if (found.has(d.id)) {
          publishFinding(ctx, p, d, resolveNativeDefect(d, nativeBugs), "review", firstActor ?? "player", {
            channel: "exploratory",
            strategy: "exploratory",
            checkId: playerSessionId,
          });
        }
      }
    }
    for (const reg of res.createdRegressionAssets) {
      reg.id = `player-reg:${t.nextAssetSeq++}`;
      t.assets.push(reg);
      t.ledger.charge(`player-convert:${reg.id}:${t.chargeSeq++}`, "implementation", reg.implementationCost, ctx.now, {
        assetId: reg.id,
        actorId: firstActor ?? "player",
        defectIds: res.discoveredDefects,
        costKind: "asset-implementation",
      });
    }
    return true;
  }
  if (action === "report-incident") {
    const incidentId = typeof options.incidentId === "string" && options.incidentId
      ? options.incidentId
      : `player-incident:${t.chargeSeq++}`;
    const res = notifyTestingIncident(ctx, {
      incidentId,
      defectIds: options.defectIds,
      componentIds: options.componentIds,
      severity: options.severity,
      participants: Array.isArray(options.participants) ? options.participants : [],
      broadcast: Boolean(options.broadcast),
    });
    return res.matchedDefectIds.length > 0 || res.notifiedActors.length > 0;
  }
  fail(`Unknown testing intervention: ${action}`);
}

function copyObservableCheck(check) {
  const {
    underlyingCause: _hidden,
    failure: _routing,
    investigationHistory: _hist,
    defectEvidenceRecorded: _evRec,
    evidenceDefectIds: _evDefIds,
    ...observable
  } = check;
  return {
    ...observable,
    ...(Array.isArray(observable.failingAssetIds) && { failingAssetIds: [...observable.failingAssetIds] }),
    ...(Array.isArray(observable.exercisingAssetIds) && { exercisingAssetIds: [...observable.exercisingAssetIds] }),
    ...(Array.isArray(observable.investigationIds) && { investigationIds: [...observable.investigationIds] }),
    ...(Array.isArray(observable.investigatedBy) && { investigatedBy: [...observable.investigatedBy] }),
    ...(Array.isArray(observable.triagedActors) && { triagedActors: [...observable.triagedActors] }),
    ...(Array.isArray(observable.triagedAttempts) && { triagedAttempts: [...observable.triagedAttempts] }),
  };
}

/**
 * Inspect testing state. Strictly separates observable player/agent data (`truth === false`)
 * from privileged scientific ground truth (`truth === true`).
 * Never mutates engine state.
 *
 * @param {any} ctx
 * @param {boolean} [truth]
 */
export function testingSnapshot(ctx, truth = false) {
  const t = ctx?.testing;
  if (!t) return null;
  const cfg = ctx.config.testing;
  const resolvedDefects = t.resolvedDefects ?? [];
  const retiredDefects = t.retiredDefects ?? [];
  const checkLog = t.checkLog ?? [];
  const investigations = t.investigations ?? [];
  const repairs = t.repairs ?? [];
  const incidents = t.incidents ?? [];
  const population = t.population ?? createDefaultPopulation();
  const archivedTotals = t.archivedTotals ?? null;
  const openDefects = [...(t.defects?.values() ?? [])].flat();
  const allDefects = [
    ...openDefects,
    ...resolvedDefects,
  ];
  const visibleDefects = observableDefects([...allDefects, ...retiredDefects]).filter(d => d.status !== "suspected");
  const confirmed = [...allDefects, ...retiredDefects].filter(d =>
    d.status === "confirmed" || d.status === "fixed" || d.confirmedAt != null);
  const ledgerSummary = t.ledger.summary({
    avoidedIncidentCost: t.avoidedIncidentCost,
    uniqueConfirmedDefects: confirmed.length,
    severityWeightedDefects: confirmed.reduce((s, d) => s + d.severity, 0),
  });
  const fallbackUnobservedCharged = allDefects.filter(d =>
    d.status === "escaped" && d.escapedObserved === false && (d.remediationCostCharged ?? 0) > 0);
  const hiddenEscapeCost = t.hiddenEscapeStats
    ? t.hiddenEscapeStats.costUsd
    : fallbackUnobservedCharged.reduce((s, d) => s + (d.remediationCostCharged ?? 0), 0);
  const hiddenEscapeEntries = t.hiddenEscapeStats
    ? t.hiddenEscapeStats.entries
    : fallbackUnobservedCharged.length;
  const hiddenDeduplicatedEntries = t.hiddenEscapeStats
    ? (t.hiddenEscapeStats.deduplicatedEntries ?? 0)
    : fallbackUnobservedCharged.filter(d => d.sharedIncidentBaseDeduplicated).length;
  const publicEconomics = hiddenEscapeEntries > 0
    ? {
        ...ledgerSummary,
        categories: {
          ...ledgerSummary.categories,
          incidentRemediation: Math.max(0, ledgerSummary.categories.incidentRemediation - hiddenEscapeCost),
        },
        incidentCost: Math.max(0, ledgerSummary.incidentCost - hiddenEscapeCost),
        lifetimeOwnershipCost: Math.max(0, ledgerSummary.lifetimeOwnershipCost - hiddenEscapeCost),
        entriesCharged: Math.max(0, ledgerSummary.entriesCharged - hiddenEscapeEntries),
      }
    : ledgerSummary;
  const humanSnap = ctx.humanAccounting ? humanAccountingSnapshot(ctx.humanAccounting, ctx.capacitySeconds) : null;
  const repairHoursFromScheduler = humanSnap?.actors
    ? Object.values(humanSnap.actors).reduce((s, a) => s + ((a.byActivity?.repair ?? 0) / 3600), 0)
    : 0;
  const fullEconomicReconciliation = t.ledger.reconcile({
    avoidedIncidentCost: t.avoidedIncidentCost,
    creditedAvoidedDefectIds: [...(t.creditedAvoidedDefectIds ?? [])],
    humanAccounting: humanSnap,
    repairHoursFromScheduler,
  });
  const observableSharedIncidentsCount = incidents.filter(inc => inc.sharedBaseDeduplicated === true).length;
  const publicEconomicReconciliation = hiddenEscapeEntries > 0 ||
      observableSharedIncidentsCount !== fullEconomicReconciliation.sharedIncidentsCount
    ? (() => {
        const nextIncidentRem = Number(Math.max(0, fullEconomicReconciliation.costClassesUsd.incidentRemediation - hiddenEscapeCost).toFixed(2));
        const nextTotal = Number(Math.max(0, fullEconomicReconciliation.totalExpenditureUsd - hiddenEscapeCost).toFixed(2));
        const nextSum = Number(Math.max(0, fullEconomicReconciliation.sumOfCostClassesUsd - hiddenEscapeCost).toFixed(2));
        const residualUsd = Number((nextTotal - nextSum).toFixed(4));
        return {
          ...fullEconomicReconciliation,
          costClassesUsd: {
            ...fullEconomicReconciliation.costClassesUsd,
            incidentRemediation: nextIncidentRem,
          },
          totalExpenditureUsd: nextTotal,
          sumOfCostClassesUsd: nextSum,
          residualUsd,
          conserved: Math.abs(residualUsd) <= 0.02,
          netOwnershipCostUsd: Number((nextTotal - fullEconomicReconciliation.avoidedIncidentCostUsd).toFixed(2)),
          entriesCharged: Math.max(0, fullEconomicReconciliation.entriesCharged - hiddenEscapeEntries),
          sharedIncidentsCount: observableSharedIncidentsCount,
          deduplicatedIncidentEntries: Math.max(
            0,
            (fullEconomicReconciliation.deduplicatedIncidentEntries ?? 0) - hiddenDeduplicatedEntries,
          ),
        };
      })()
    : fullEconomicReconciliation;
  const publicQualityMeasurements = computeQualityMeasurements({
    defects: visibleDefects,
    openDefects: visibleDefects.filter(d => d.status === "confirmed"),
    archivedTotals,
    checkHistory: checkLog,
    investigations,
    repairs,
    incidents,
    duplicateDiscoveryEffortHours: t.stats.duplicateDiscoveryEffortHours ?? 0,
    resourceHours: t.stats.engineeringHours,
    now: ctx.now,
    truth: false,
  });
  const beliefsList = [...t.beliefs.values()];
  const allocationHours = {
    manual: t.stats.manualHours,
    automation: t.stats.automationHours,
    exploratory: t.stats.exploratoryHours,
    maintenance: t.stats.maintenanceHours,
  };

  const publicMetrics = computeTestingMetrics({
    assets: t.assets,
    defects: visibleDefects,
    ledgerSummary: publicEconomics,
    checkHistory: checkLog,
    agenticHistory: t.agenticLog,
    beliefsList,
    decisionsHistory: t.decisionsLog,
    allocationHours,
  });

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
    coverage: {
      codeCoverage: Number(publicMetrics.codeCoverage.toFixed(4)),
      behavioralCoverage: Number(publicMetrics.behavioralCoverage.toFixed(4)),
      mutationScore: Number(publicMetrics.mutationScore.toFixed(4)),
    },
    assets: {
      activeCount: t.assets.filter(a => a.status === "active").length,
      quarantinedCount: t.assets.filter(a => a.status === "quarantined").length,
      retiredCount: t.assets.filter(a => a.status === "retired").length,
      repairCandidates: repairCandidates.slice(0, 12),
    },
    confirmedDefects: visibleDefects,
    recentChecks: checkLog.slice(-12).map(copyObservableCheck),
    investigations: investigations.slice(-24).map(({
      evidenceIds: _latentEv,
      defectIds: _latentDef,
      confirmedEvidenceIds,
      confirmedDefectIds,
      ...pubInv
    }) => ({
      ...pubInv,
      evidenceIds: [...(confirmedEvidenceIds ?? [])],
      defectIds: [...(confirmedDefectIds ?? [])],
    })),
    repairs: repairs.slice(-24).map(rep => {
      const { introducedDefectIds: _latentRegressions, ...pubRepair } = cloneRepairAttempt(rep);
      return pubRepair;
    }),
    incidents: incidents.slice(-24).map(inc => ({
      ...inc,
      defectIds: [...(inc.defectIds ?? [])],
    })),
    economics: {
      ...publicEconomics,
      categories: { ...publicEconomics.categories },
    },
    economicReconciliation: {
      ...publicEconomicReconciliation,
      costClassesUsd: { ...publicEconomicReconciliation.costClassesUsd },
      ...(publicEconomicReconciliation.humanCrossCheck && {
        humanCrossCheck: { ...publicEconomicReconciliation.humanCrossCheck },
      }),
    },
    qualityMeasurements: publicQualityMeasurements,
    sustainability: { ...publicMetrics.sustainability },
    agentic: {
      candidatesGenerated: publicMetrics.agentic.candidatesGenerated,
      candidateAcceptanceRate: publicMetrics.agentic.candidateAcceptanceRate,
    },
    organization: {
      meanSignalTrust: Number(publicMetrics.organization.meanSignalTrust.toFixed(4)),
      ignoredFailureRate: Number(publicMetrics.organization.ignoredFailureRate.toFixed(4)),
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

  const fullMetrics = computeTestingMetrics({
    assets: t.assets,
    defects: allDefects,
    ledgerSummary,
    checkHistory: checkLog,
    agenticHistory: t.agenticLog,
    beliefsList,
    decisionsHistory: t.decisionsLog,
    allocationHours,
  });

  const fullQualityMeasurements = computeQualityMeasurements({
    defects: [...allDefects, ...retiredDefects],
    openDefects,
    population,
    archivedTotals,
    checkHistory: checkLog,
    investigations,
    repairs,
    incidents,
    duplicateDiscoveryEffortHours: t.stats.duplicateDiscoveryEffortHours ?? 0,
    resourceHours: t.stats.engineeringHours,
    now: ctx.now,
    truth: true,
  });

  return structuredClone({
    ...publicView,
    coverage: {
      codeCoverage: Number(fullMetrics.codeCoverage.toFixed(4)),
      behavioralCoverage: Number(fullMetrics.behavioralCoverage.toFixed(4)),
      mutationScore: Number(fullMetrics.mutationScore.toFixed(4)),
    },
    economics: ledgerSummary,
    economicReconciliation: fullEconomicReconciliation,
    qualityMeasurements: fullQualityMeasurements,
    groundTruth: {
      latentDefectCount: allDefects.length,
      undiscoveredOpenCount: allDefects.filter(d => d.status === "latent" || d.status === "suspected").length,
      escapedDefects: allDefects.filter(d => d.status === "escaped"),
      retiredDefects,
      investigations,
      repairs,
      incidents,
      population: {
        repository: reconcileDefectPopulation({
          activeStart: 0,
          introduced: population.introduced,
          reopened: population.reopened,
          resolved: population.resolved,
          retired: population.retired,
          activeEnd: openDefects.length + population.escaped,
        }),
        openChanges: {
          ...reconcileDefectPopulation({
            activeStart: 0,
            introduced: population.introduced,
            reopened: population.reopened,
            resolved: population.resolved + population.escaped,
            retired: population.retired,
            activeEnd: openDefects.length,
          }),
          resolvedPreMerge: population.resolved,
          escapedToMerge: population.escaped,
        },
        archived: {
          resolved: population.archivedResolved,
          escaped: population.archivedEscaped,
          retired: population.archivedRetired,
        },
      },
      lifecycleByDefect: Object.fromEntries(
        [...allDefects, ...retiredDefects].map(d => [d.id, projectDefectLifecycle({ defect: d })])
      ),
      checkUnderlyingCauses: checkLog.slice(-24),
      metrics: fullMetrics,
      qualityMeasurements: fullQualityMeasurements,
      economicReconciliation: fullEconomicReconciliation,
      defects: allDefects,
    },
  });
}

function isPlayerObservableDefect(defect) {
  if (!defect) return false;
  if (defect.status === "latent" || defect.status === "suspected") return false;
  if (defect.status === "escaped" && defect.escapedObserved === false) return false;
  if (defect.status === "retired" && defect.confirmedAt == null) return false;
  return true;
}

function lookupTestingDefectById(t, id) {
  if (!t || typeof id !== "string" || !id) return null;
  if (t.defectById instanceof Map) return t.defectById.get(id) ?? null;
  for (const list of t.defects?.values() ?? []) {
    const found = list.find(d => d.id === id);
    if (found) return found;
  }
  return (t.resolvedDefects ?? []).find(d => d.id === id) ??
    (t.retiredDefects ?? []).find(d => d.id === id) ??
    null;
}

function filterObservableAttributionEntry(entry, t) {
  const next = { ...entry };
  if (typeof next.defectId === "string") {
    if (!isPlayerObservableDefect(lookupTestingDefectById(t, next.defectId))) {
      delete next.defectId;
    }
  }
  if (Array.isArray(next.defectIds)) {
    next.defectIds = next.defectIds.filter(id => isPlayerObservableDefect(lookupTestingDefectById(t, id)));
  }
  return next;
}

/**
 * Pure read-only operator/scientist inspection of a single defect by canonical ID.
 * When `truth !== true`, returns `null` for latent, unconfirmed suspected, or unobserved
 * escaped defects (indistinguishable from an unknown defect ID).
 *
 * @param {any} ctx
 * @param {string} defectId
 * @param {boolean} [truth]
 */
export function inspectTestingDefect(ctx, defectId, truth = false) {
  const t = ctx?.testing;
  if (!t || typeof defectId !== "string" || !defectId) return null;
  const lookupDefect = id => lookupTestingDefectById(t, id);
  const defect = lookupDefect(defectId);
  if (!defect) return null;
  if (truth !== true && !isPlayerObservableDefect(defect)) return null;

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
  const firstDetected = evidenceList.find(ev => ev.detected === true || ev.confirmedAt != null) ?? evidenceList[0] ?? null;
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

  const independentConfirmers = [...new Set(
    evidenceList
      .filter(ev => (ev.channel === "review" || ev.channel === "exploratory") &&
        (ev.actorId ?? ev.actor) &&
        (ev.detected || ev.confirmedAt != null))
      .map(ev => ev.actorId ?? ev.actor)
  )];

  const investigations = (t.investigations ?? [])
    .filter(inv =>
      truth === true
        ? (inv.defectIds ?? []).includes(defect.id)
        : (inv.confirmedDefectIds ?? []).includes(defect.id)
    )
    .map(inv => {
      if (truth === true) return structuredClone(inv);
      const { evidenceIds: _latEv, defectIds: _latDef, confirmedEvidenceIds, confirmedDefectIds, ...pub } = inv;
      return {
        ...pub,
        evidenceIds: [...(confirmedEvidenceIds ?? [])],
        defectIds: [...(confirmedDefectIds ?? [])],
      };
    });

  const repairs = (t.repairs ?? [])
    .filter(rep => {
      const touched = new Set([
        ...(rep.defectIds ?? []),
        ...(rep.targetDefectIds ?? []),
        ...(rep.resolvedDefectIds ?? []),
      ]);
      return touched.has(defect.id) || defect.resolvedByRepairId === rep.repairId;
    })
    .map(rep => {
      const observableRegressions = (rep.introducedDefectIds ?? []).filter(regId => {
        if (truth === true) return true;
        const reg = lookupDefect(regId);
        return isPlayerObservableDefect(reg);
      });
      const { introducedDefectIds: _raw, ...rest } = rep;
      return {
        ...rest,
        introducedDefectIds: observableRegressions,
      };
    });

  const introducedRegressions = repairs.flatMap(r => r.introducedDefectIds);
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
    if (independentConfirmers.length === 0) reasons.push("uninspected-or-missed-in-review");
    if (effectiveReleasePressure(ctx) > 0.65) reasons.push("merged-under-release-pressure");
    if (evidenceList.some(ev => ev.symptom && !ev.detected && ev.confirmedAt == null)) reasons.push("flaky-or-unconfirmed-signal");
    if (!reasons.length) reasons.push("probabilistic-detection-miss");
    escapeExplanation = {
      escaped: true,
      escapedAt: defect.escapedAt ?? null,
      escapedObserved: Boolean(defect.escapedObserved),
      reasons,
    };
  }

  const rawEntries = t.ledger
    .entriesFor({ defectId: defect.id })
    .filter(e => {
      if (truth === true) return true;
      if (e.costKind === "incident-remediation" && defect.status === "escaped" && defect.escapedObserved === false) return false;
      return true;
    })
    .map(e => (truth === true ? e : filterObservableAttributionEntry(e, t)));
  const totalAmountUsd = Number(rawEntries.reduce((s, e) => s + (e.amount ?? 0), 0).toFixed(2));
  const totalEngineeringHours = Number(rawEntries.reduce((s, e) => s + (e.quantityHours ?? e.hours ?? 0), 0).toFixed(4));
  const seenIds = new Set();
  const duplicateEntryIds = [];
  for (const e of rawEntries) {
    if (seenIds.has(e.entryId)) duplicateEntryIds.push(e.entryId);
    seenIds.add(e.entryId);
  }
  const linkedIncidents = (t.incidents ?? []).filter(inc =>
    (inc.defectIds ?? inc.matchedDefectIds ?? []).includes(defect.id)
  );

  const invIds = new Set(investigations.map(i => i.investigationId));
  const repIds = new Set(repairs.map(r => r.repairId));
  const learningByActor = [];
  for (const [actorId, actor] of ctx.org?.actors?.entries() ?? []) {
    const profile = actor?.developerProfile;
    const evList = profile?.beliefs?.beliefEvidence ?? [];
    const related = evList.filter(ev =>
      typeof ev.id === "string" && (
        ev.id.includes(defect.id) ||
        [...invIds].some(invId => ev.id.startsWith(`${invId}:`)) ||
        [...repIds].some(repId => ev.id.startsWith(`repair:${repId}:`)) ||
        linkedIncidents.some(inc => ev.id.includes(`incident:${inc.incidentId}`))
      )
    );
    if (related.length) {
      learningByActor.push({
        actorId,
        events: structuredClone(related),
      });
    }
  }

  const categoryRevealed = truth === true ||
    defect.confirmedAt != null ||
    defect.status === "confirmed" ||
    defect.status === "fixed" ||
    (defect.status === "escaped" && Boolean(defect.escapedObserved));

  return structuredClone({
    id: defect.id,
    status: defect.status,
    category: categoryRevealed ? (defect.discoverability?.category ?? defect.category ?? "unknown") : "unknown",
    severity: defect.severity,
    originChangeId: defect.identity?.originatingChangeId ?? defect.introducedBy ?? null,
    originRevision: defect.identity?.originatingRevision ?? defect.codeRevision ?? 0,
    originDefectId: defect.originDefectId ?? defect.identity?.parentDefectId ?? null,
    originatingRepairId: defect.originatingRepairId ?? defect.identity?.originatingRepairId ?? null,
    affectedComponents,
    firstDiscovery,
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
    economicAttribution: {
      entries: rawEntries,
      totalAmountUsd,
      totalEngineeringHours,
    },
    duplicateAttributionAudit: {
      hasDuplicateEntryIds: duplicateEntryIds.length > 0,
      duplicateEntryIds,
      sharedIncidentDeduplicated: Boolean(defect.sharedIncidentBaseDeduplicated) ||
        rawEntries.some(e => e.sharedBaseDeduplicated === true) ||
        linkedIncidents.some(inc => inc.sharedBaseDeduplicated === true),
      avoidedCreditClaimedOnce: Boolean(t.creditedAvoidedDefectIds?.has(defect.id)),
    },
  });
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
  const rawLedgerEntries = t.ledger.entriesFor({ checkId });
  const ledgerEntries = truth === true
    ? rawLedgerEntries
    : rawLedgerEntries.map(e => filterObservableAttributionEntry(e, t));
  const linkedInvestigations = (t.investigations ?? [])
    .filter(inv => inv.checkId === checkId)
    .map(inv => {
      if (truth === true) return structuredClone(inv);
      const { evidenceIds: _latEv, defectIds: _latDef, confirmedEvidenceIds, confirmedDefectIds, ...pub } = inv;
      return {
        ...pub,
        evidenceIds: [...(confirmedEvidenceIds ?? [])],
        defectIds: [...(confirmedDefectIds ?? [])],
      };
    });
  if (truth === true) {
    const { underlyingCause, failure, investigationHistory, ...rest } = check;
    return structuredClone({
      ...rest,
      underlyingCause,
      failure,
      investigationHistory: investigationHistory ?? [],
      investigations: linkedInvestigations,
      economicAttribution: {
        entries: ledgerEntries,
        totalAmountUsd: Number(ledgerEntries.reduce((s, e) => s + (e.amount ?? 0), 0).toFixed(2)),
        totalEngineeringHours: Number(ledgerEntries.reduce((s, e) => s + (e.quantityHours ?? e.hours ?? 0), 0).toFixed(4)),
      },
    });
  }
  const observable = copyObservableCheck(check);
  return {
    ...observable,
    investigations: linkedInvestigations,
    economicAttribution: {
      entries: ledgerEntries,
      totalAmountUsd: Number(ledgerEntries.reduce((s, e) => s + (e.amount ?? 0), 0).toFixed(2)),
      totalEngineeringHours: Number(ledgerEntries.reduce((s, e) => s + (e.quantityHours ?? e.hours ?? 0), 0).toFixed(4)),
    },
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
  if (truth !== true) {
    const snap = testingSnapshot(ctx, false);
    if (!snap) return null;
    return {
      epistemicMode: "observable",
      qualityMeasurements: snap.qualityMeasurements,
      economicReconciliation: snap.economicReconciliation,
      coverage: snap.coverage,
      confirmedDefectCount: snap.qualityMeasurements.confirmedDefects,
      incidentCount: snap.qualityMeasurements.incidents,
      meanSignalTrust: snap.organization.meanSignalTrust,
      ignoredFailureRate: snap.organization.ignoredFailureRate,
    };
  }
  const resolvedDefects = t.resolvedDefects ?? [];
  const retiredDefects = t.retiredDefects ?? [];
  const checkLog = t.checkLog ?? [];
  const investigations = t.investigations ?? [];
  const repairs = t.repairs ?? [];
  const incidents = t.incidents ?? [];
  const population = t.population ?? createDefaultPopulation();
  const archivedTotals = t.archivedTotals ?? null;
  const openDefects = [...(t.defects?.values() ?? [])].flat();
  const allDefects = [...openDefects, ...resolvedDefects];
  const confirmed = [...allDefects, ...retiredDefects].filter(d =>
    d.status === "confirmed" || d.status === "fixed" || d.confirmedAt != null);
  const ledgerSummary = t.ledger.summary({
    avoidedIncidentCost: t.avoidedIncidentCost,
    uniqueConfirmedDefects: confirmed.length,
    severityWeightedDefects: confirmed.reduce((s, d) => s + d.severity, 0),
  });
  const humanSnap = ctx.humanAccounting ? humanAccountingSnapshot(ctx.humanAccounting, ctx.capacitySeconds) : null;
  const repairHoursFromScheduler = humanSnap?.actors
    ? Object.values(humanSnap.actors).reduce((s, a) => s + ((a.byActivity?.repair ?? 0) / 3600), 0)
    : 0;
  const fullEconomicReconciliation = t.ledger.reconcile({
    avoidedIncidentCost: t.avoidedIncidentCost,
    creditedAvoidedDefectIds: [...(t.creditedAvoidedDefectIds ?? [])],
    humanAccounting: humanSnap,
    repairHoursFromScheduler,
  });
  const fullMetrics = computeTestingMetrics({
    assets: t.assets,
    defects: allDefects,
    ledgerSummary,
    checkHistory: checkLog,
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
  const fullQualityMeasurements = computeQualityMeasurements({
    defects: [...allDefects, ...retiredDefects],
    openDefects,
    population,
    archivedTotals,
    checkHistory: checkLog,
    investigations,
    repairs,
    incidents,
    duplicateDiscoveryEffortHours: t.stats.duplicateDiscoveryEffortHours ?? 0,
    resourceHours: t.stats.engineeringHours,
    now: ctx.now,
    truth: true,
  });
  return {
    epistemicMode: "ground-truth",
    qualityMeasurements: fullQualityMeasurements,
    economicReconciliation: {
      ...fullEconomicReconciliation,
      costClassesUsd: { ...fullEconomicReconciliation.costClassesUsd },
      ...(fullEconomicReconciliation.humanCrossCheck && {
        humanCrossCheck: { ...fullEconomicReconciliation.humanCrossCheck },
      }),
    },
    coverage: {
      codeCoverage: Number(fullMetrics.codeCoverage.toFixed(4)),
      behavioralCoverage: Number(fullMetrics.behavioralCoverage.toFixed(4)),
      mutationScore: Number(fullMetrics.mutationScore.toFixed(4)),
    },
    confirmedDefectCount: fullQualityMeasurements.confirmedDefects,
    incidentCount: fullQualityMeasurements.incidents,
    meanSignalTrust: Number(fullMetrics.organization.meanSignalTrust.toFixed(4)),
    ignoredFailureRate: Number(fullMetrics.organization.ignoredFailureRate.toFixed(4)),
    population: {
      repository: reconcileDefectPopulation({
        activeStart: 0,
        introduced: population.introduced,
        reopened: population.reopened,
        resolved: population.resolved,
        retired: population.retired,
        activeEnd: openDefects.length + population.escaped,
      }),
      openChanges: {
        ...reconcileDefectPopulation({
          activeStart: 0,
          introduced: population.introduced,
          reopened: population.reopened,
          resolved: population.resolved + population.escaped,
          retired: population.retired,
          activeEnd: openDefects.length,
        }),
        resolvedPreMerge: population.resolved,
        escapedToMerge: population.escaped,
      },
      archived: {
        resolved: population.archivedResolved,
        escaped: population.archivedEscaped,
        retired: population.archivedRetired,
      },
    },
    latentDefectCount: allDefects.length,
    undiscoveredOpenCount: allDefects.filter(d => d.status === "latent" || d.status === "suspected").length,
  };
}
