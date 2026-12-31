import { clamp, fail, hash, isObject } from "../util.js";
import {
  indexNativeDefects,
  projectDefectLifecycle,
  reconcileDefectPopulation,
  resolveNativeDefect,
  sameDefectIdentity,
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
    const defects = new Map(structuredClone(saved.defects));
    const resolvedDefects = structuredClone(saved.resolvedDefects);
    const retiredDefects = Array.isArray(saved.retiredDefects) ? structuredClone(saved.retiredDefects) : [];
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
    ctx.testing = {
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
      beliefs: new Map(structuredClone(saved.beliefs)),
      exploratoryInsights: new Map(structuredClone(saved.exploratoryInsights)),
      checkLog: structuredClone(saved.checkLog ?? []),
      investigations: structuredClone(saved.investigations ?? []),
      repairs: structuredClone(saved.repairs ?? []),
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
    };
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

  ctx.testing = {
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
    population: {
      introduced: 0,
      reopened: 0,
      resolved: 0,
      escaped: 0,
      retired: 0,
      archivedResolved: 0,
      archivedEscaped: 0,
      archivedRetired: 0,
    },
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
  };
}

/**
 * Serialize testing state for deterministic save/restore.
 *
 * @param {any} testing
 */
export function saveTesting(testing) {
  ensureTestingPopulationState(testing);
  return structuredClone({
    nextAssetSeq: testing.nextAssetSeq,
    chargeSeq: testing.chargeSeq,
    releasePressureOverride: testing.releasePressureOverride,
    assets: testing.assets,
    defects: [...testing.defects.entries()],
    resolvedDefects: testing.resolvedDefects,
    retiredDefects: testing.retiredDefects,
    introducedDefectIds: [...testing.introducedDefectIds],
    settledDefectIds: [...testing.settledDefectIds],
    creditedAvoidedDefectIds: [...testing.creditedAvoidedDefectIds],
    population: testing.population,
    beliefs: [...testing.beliefs.entries()],
    exploratoryInsights: [...testing.exploratoryInsights.entries()],
    checkLog: testing.checkLog,
    investigations: testing.investigations,
    repairs: testing.repairs,
    incidents: testing.incidents ?? [],
    evaluatedReviewSessions: testing.evaluatedReviewSessions ?? [],
    notifiedIncidentIds: testing.notifiedIncidentIds ?? [],
    agenticLog: testing.agenticLog,
    decisionsLog: testing.decisionsLog,
    decisionCounts: testing.decisionCounts,
    avoidedIncidentCost: testing.avoidedIncidentCost,
    stats: testing.stats,
    lastStepDay: testing.lastStepDay,
    ledger: testing.ledger.snapshot(),
  });
}

const MAX_SETTLED_DEFECTS = 512;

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
  t.population ??= {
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

function retainSettledDefect(t, listKey, defect) {
  ensureTestingPopulationState(t);
  const list = t[listKey];
  list.push(defect);
  while (list.length > MAX_SETTLED_DEFECTS) {
    const evicted = list.shift();
    if (listKey === "retiredDefects") t.population.archivedRetired++;
    else if (evicted?.status === "escaped") t.population.archivedEscaped++;
    else t.population.archivedResolved++;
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
    const alreadyFixed = t.resolvedDefects.find(d => d.id === id && d.status === "fixed");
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
    return created;
  });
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
  const log = ctx.testing.checkLog;
  log.push(row);
  if (log.length <= 96) return;
  const pinned = new Set([row.checkId]);
  for (const item of ctx.items.values()) {
    for (const run of [item.failedReadyRun, item.failedRun]) if (run?.testingCheckId) pinned.add(run.testingCheckId);
  }
  const index = log.findIndex(c => !pinned.has(c.checkId));
  if (index >= 0) log.splice(index, 1);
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
  const revision = p.revision ?? 0;
  const serial = run?.serial ?? `import:${p.episode ?? 0}`;
  const checkId = `${p.id}:r${revision}:run${serial}`;
  const previous = t.checkLog.find(c => c.checkId === checkId);
  if (previous) return previous.failure;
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
  for (const event of checkExec.latent.evidence ?? []) {
    const defect = defectsById.get(event.defectId);
    if (!defect) fail(`Testing evidence references unknown defect ${event.defectId}`);
    recordTestingEvidence(defect, { ...event, checkId, observedAt: ctx.now,
      confirmedAt: event.detected ? ctx.now : null });
    if (event.detected) {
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
    verifyTestingRepairs(ctx, p, "CI", checkId);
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
  if (t.evaluatedReviewSessions.includes(sessionId)) return false;
  t.evaluatedReviewSessions.push(sessionId);
  if (t.evaluatedReviewSessions.length > MAX_SETTLED_DEFECTS) t.evaluatedReviewSessions.shift();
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
    if (manualHours > 0) verifyTestingRepairs(ctx, p, reviewerId, `manual:${sessionId}`);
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
    verifyTestingRepairs(ctx, p, reviewerId, `exp:${sessionId}`);
    return true;
  }
  verifyTestingRepairs(ctx, p, reviewerId, `exp:${sessionId}`);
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
  const alreadyNotified = t.notifiedIncidentIds.includes(incidentId);
  const targetIds = new Set(Array.isArray(defectIds) ? defectIds.map(String) : []);
  const targetComponents = new Set(Array.isArray(componentIds) ? componentIds.map(String) : []);
  const matched = [];
  for (const d of t.resolvedDefects) {
    if (d.status !== "escaped") continue;
    const matchesId = targetIds.size > 0 && targetIds.has(d.id);
    const matchesComponent = targetIds.size === 0 && targetComponents.size > 0 &&
      d.discoverability.affectedComponents.some(c => targetComponents.has(c));
    const matchesFallback = targetIds.size === 0 && targetComponents.size === 0 && d.escapedObserved === false;
    if (!matchesId && !matchesComponent && !matchesFallback) continue;
    d.escapedObserved = true;
    d.incidentObservedAt ??= ctx.now ?? 0;
    d.incidentId ??= incidentId;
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
    } else if (matched.length > 0 && d.incidentId === incidentId) {
      d.sharedIncidentBaseDeduplicated = true;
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
  const recipients = broadcast
    ? [...(ctx.roster?.() ?? t.beliefs.keys())]
    : [...new Set(participants.filter(Boolean))];
  const effectiveSeverity = matched.length
    ? Math.max(...matched.map(d => d.severity))
    : clamp01(severity);
  if (!alreadyNotified) {
    t.notifiedIncidentIds.push(incidentId);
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
      deduplicatedIncidentCost: sharedBaseCost + marginalSeverityCost,
      sharedBaseDeduplicated: matched.length > 1,
    });
    if (t.incidents.length > MAX_SETTLED_DEFECTS) t.incidents.shift();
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
  }
  return { matchedDefectIds: matched.map(d => d.id), notifiedActors: alreadyNotified ? [] : recipients };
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
  const check = checkId && t.checkLog.find(row => row.checkId === checkId);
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
  const matchingDefects = checkId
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

function syncTestingRepairAttempts(t, p) {
  const attempts = p?.repair?.attempts;
  if (!Array.isArray(attempts) || !attempts.length) return;
  for (const attempt of attempts) {
    const existing = t.repairs.find(r => r.repairId === attempt.repairId);
    if (existing) {
      Object.assign(existing, structuredClone(attempt));
    } else {
      t.repairs.push(structuredClone(attempt));
      if (t.repairs.length > MAX_SETTLED_DEFECTS) t.repairs.shift();
    }
  }
}

export function verifyTestingRepairs(ctx, p, actorId, checkId) {
  const t = ctx.testing;
  if (!t || !p) return;
  ensureTestingPopulationState(t);
  const revision = p.revision ?? 0;
  const openDefects = t.defects.get(p.key) ?? [];
  const allTestingDefects = [...openDefects, ...t.resolvedDefects];
  for (const attempt of p.repair?.attempts ?? []) {
    if (attempt.verificationStatus !== "pending" || revision < (attempt.resultingRevision ?? attempt.revision ?? 0)) continue;
    const confirmedRegression = allTestingDefects.some(d =>
      d.originatingRepairId === attempt.repairId && d.status === "confirmed") ||
      (p.bugs ?? []).some(b => b.identity?.originatingRepairId === attempt.repairId && b.found != null && !b.resolved);
    const failed = (attempt.incompleteDefectIds?.length ?? 0) > 0 || confirmedRegression;
    attempt.verificationStatus = failed ? "failed" : "passed";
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
        b.verifiedAt = ctx.now;
      }
    }
    for (const d of t.resolvedDefects) {
      if (d.resolvedByRepairId === attempt.repairId && d.verificationStatus === "pending") {
        d.verificationStatus = attempt.verificationStatus;
        d.verifiedAt = ctx.now;
        d.verifiedByCheckId = checkId;
      }
    }
  }
  for (const d of t.resolvedDefects) {
    if (d.status === "fixed" && d.verificationStatus === "pending" && d.identity?.originatingChangeId === String(p.id) &&
        revision >= Number(d.resolvingRevision ?? 0)) {
      const confirmedRegression = allTestingDefects.some(reg =>
        reg.originDefectId === d.id && reg.status === "confirmed");
      d.verificationStatus = confirmedRegression ? "failed" : "passed";
      d.verifiedAt = ctx.now;
      d.verifiedByCheckId = checkId;
    }
  }
  syncTestingRepairAttempts(t, p);
}

export function recordTestingInvestigation(ctx, ownerId, run, diagnosis = undefined, confidence = undefined, options = {}) {
  const t = ctx.testing;
  const check = run?.testingCheckId && t?.checkLog.find(row => row.checkId === run.testingCheckId);
  if (!check || check.serial != null && (check.serial !== run.serial || !check.triagedBy)) return false;
  if (!t.beliefs.has(ownerId)) {
    if (!ctx.roster?.().includes(ownerId)) return false;
    t.beliefs.set(ownerId, createTestingBeliefState());
  }
  if (check.conclusion && check.conclusion !== "failure") return false;
  if (check.triagedBy && check.triagedBy !== ownerId && !options.concurrent && !options.supersede && !check.triagedActors?.includes(ownerId)) return false;
  ensureTestingPopulationState(t);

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
    t.investigations.push(inconclusiveRecord);
    if (t.investigations.length > MAX_SETTLED_DEFECTS) t.investigations.shift();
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
  const allDefectLists = [...(t.defects?.values() ?? []), t.resolvedDefects ?? []];
  for (const defects of allDefectLists) for (const defect of defects) {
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
  t.investigations.push(record);
  if (t.investigations.length > MAX_SETTLED_DEFECTS) t.investigations.shift();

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

/**
 * Inspect testing state. Strictly separates observable player/agent data (`truth === false`)
 * from privileged scientific ground truth (`truth === true`).
 *
 * @param {any} ctx
 * @param {boolean} [truth]
 */
export function testingSnapshot(ctx, truth = false) {
  const t = ctx?.testing;
  if (!t) return null;
  ensureTestingPopulationState(t);
  const cfg = ctx.config.testing;
  const openDefects = [...t.defects.values()].flat();
  const allDefects = [
    ...openDefects,
    ...t.resolvedDefects,
  ];
  const visibleDefects = observableDefects(allDefects).filter(d => d.status !== "suspected");
  const confirmed = allDefects.filter(d => d.status === "confirmed" || d.status === "fixed");
  const ledgerSummary = t.ledger.summary({
    avoidedIncidentCost: t.avoidedIncidentCost,
    uniqueConfirmedDefects: confirmed.length,
    severityWeightedDefects: confirmed.reduce((s, d) => s + d.severity, 0),
  });
  const unobservedEscapedDefects = allDefects.filter(d => d.status === "escaped" && d.escapedObserved === false);
  const unobservedEscapedCharged = unobservedEscapedDefects.filter(d => (d.remediationCostCharged ?? 0) > 0);
  const unobservedEscapedCost = unobservedEscapedCharged
    .reduce((s, d) => s + (d.remediationCostCharged ?? 0), 0);
  const publicEconomics = unobservedEscapedCharged.length > 0
    ? {
        ...ledgerSummary,
        categories: {
          ...ledgerSummary.categories,
          incidentRemediation: Math.max(0, ledgerSummary.categories.incidentRemediation - unobservedEscapedCost),
        },
        incidentCost: Math.max(0, ledgerSummary.incidentCost - unobservedEscapedCost),
        lifetimeOwnershipCost: Math.max(0, ledgerSummary.lifetimeOwnershipCost - unobservedEscapedCost),
        entriesCharged: Math.max(0, ledgerSummary.entriesCharged - unobservedEscapedCharged.length),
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
  const publicEconomicReconciliation = unobservedEscapedCharged.length > 0
    ? (() => {
        const nextIncidentRem = Number(Math.max(0, fullEconomicReconciliation.costClassesUsd.incidentRemediation - unobservedEscapedCost).toFixed(2));
        const nextTotal = Number(Math.max(0, fullEconomicReconciliation.totalExpenditureUsd - unobservedEscapedCost).toFixed(2));
        const nextSum = Number(Math.max(0, fullEconomicReconciliation.sumOfCostClassesUsd - unobservedEscapedCost).toFixed(2));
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
          entriesCharged: Math.max(0, fullEconomicReconciliation.entriesCharged - unobservedEscapedCharged.length),
        };
      })()
    : fullEconomicReconciliation;
  const publicQualityMeasurements = computeQualityMeasurements({
    defects: visibleDefects,
    openDefects: visibleDefects.filter(d => d.status === "confirmed"),
    checkHistory: t.checkLog,
    investigations: t.investigations,
    repairs: t.repairs,
    incidents: t.incidents ?? [],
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
    checkHistory: t.checkLog,
    agenticHistory: t.agenticLog,
    beliefsList,
    decisionsHistory: t.decisionsLog,
    allocationHours,
  });

  const repairCandidates = t.assets
    .filter(a => a.status !== "retired" && (a.maintenanceDebt > 0.25 || a.flakiness > 0.12 || a.obsolescence > 0.35))
    .map(a => ({
      id: a.id,
      strategy: a.strategy,
      componentIds: a.componentIds,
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
    recentChecks: t.checkLog.slice(-12).map(({
      underlyingCause: _hidden,
      failure: _routing,
      investigationHistory: _hist,
      ...observable
    }) => observable),
    investigations: t.investigations.slice(-24).map(({
      evidenceIds: _latentEv,
      defectIds: _latentDef,
      confirmedEvidenceIds,
      confirmedDefectIds,
      ...pubInv
    }) => ({
      ...pubInv,
      evidenceIds: confirmedEvidenceIds ?? [],
      defectIds: confirmedDefectIds ?? [],
    })),
    repairs: t.repairs.slice(-24).map(({
      introducedDefectIds: _latentRegressions,
      ...pubRepair
    }) => pubRepair),
    incidents: (t.incidents ?? []).slice(-24),
    economics: publicEconomics,
    economicReconciliation: publicEconomicReconciliation,
    qualityMeasurements: publicQualityMeasurements,
    sustainability: publicMetrics.sustainability,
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

  if (truth !== true) return structuredClone(publicView);

  const fullMetrics = computeTestingMetrics({
    assets: t.assets,
    defects: allDefects,
    ledgerSummary,
    checkHistory: t.checkLog,
    agenticHistory: t.agenticLog,
    beliefsList,
    decisionsHistory: t.decisionsLog,
    allocationHours,
  });

  const fullQualityMeasurements = computeQualityMeasurements({
    defects: [...allDefects, ...t.retiredDefects],
    openDefects,
    population: t.population,
    checkHistory: t.checkLog,
    investigations: t.investigations,
    repairs: t.repairs,
    incidents: t.incidents ?? [],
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
      retiredDefects: t.retiredDefects,
      investigations: t.investigations,
      repairs: t.repairs,
      incidents: t.incidents ?? [],
      population: {
        repository: reconcileDefectPopulation({
          activeStart: 0,
          introduced: t.population.introduced,
          reopened: t.population.reopened,
          resolved: t.population.resolved,
          retired: t.population.retired,
          activeEnd: openDefects.length + t.population.escaped,
        }),
        openChanges: {
          ...reconcileDefectPopulation({
            activeStart: 0,
            introduced: t.population.introduced,
            reopened: t.population.reopened,
            resolved: t.population.resolved + t.population.escaped,
            retired: t.population.retired,
            activeEnd: openDefects.length,
          }),
          resolvedPreMerge: t.population.resolved,
          escapedToMerge: t.population.escaped,
        },
        archived: {
          resolved: t.population.archivedResolved,
          escaped: t.population.archivedEscaped,
          retired: t.population.archivedRetired,
        },
      },
      lifecycleByDefect: Object.fromEntries(
        [...allDefects, ...t.retiredDefects].map(d => [d.id, projectDefectLifecycle({ defect: d })])
      ),
      checkUnderlyingCauses: t.checkLog.slice(-24),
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
  const openDefects = [...(t.defects?.values() ?? [])].flat();
  const allDefects = [...openDefects, ...(t.resolvedDefects ?? []), ...(t.retiredDefects ?? [])];
  const defect = allDefects.find(d => d.id === defectId);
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
  const exercisingChecks = (t.checkLog ?? [])
    .filter(c =>
      c.target === defect.introducedBy ||
      String(c.target) === String(defect.identity?.originatingChangeId ?? defect.introducedBy) ||
      (c.exercisingAssetIds ?? []).some(id => exercisingAssets.some(a => a.id === id)) ||
      (defect.evidence ?? []).some(ev => ev.checkId === c.checkId)
    )
    .map(c => {
      const { underlyingCause, failure: _failure, investigationHistory: _hist, ...observable } = c;
      return truth === true ? { ...observable, underlyingCause } : observable;
    });

  const evidenceList = (defect.evidence ?? []).filter(ev =>
    truth === true || ev.confirmedAt != null || ev.detected === true || defect.confirmedAt != null
  );
  const firstDetected = evidenceList.find(ev => ev.detected === true || ev.confirmedAt != null) ?? evidenceList[0] ?? null;
  const firstDiscovery = firstDetected
    ? {
        actorId: firstDetected.actor ?? null,
        channel: firstDetected.channel ?? defect.firstDiscoverySource ?? null,
        strategy: firstDetected.strategy ?? null,
        checkId: firstDetected.checkId ?? null,
        evidenceId: firstDetected.evidenceId ?? null,
        tick: firstDetected.confirmedAt ?? firstDetected.observedAt ?? defect.confirmedAt ?? null,
      }
    : defect.confirmedAt != null
      ? {
          actorId: null,
          channel: defect.firstDiscoverySource ?? null,
          strategy: null,
          checkId: null,
          evidenceId: null,
          tick: defect.confirmedAt,
        }
      : null;

  const independentConfirmers = [...new Set(
    evidenceList
      .filter(ev => (ev.channel === "review" || ev.channel === "exploratory") && ev.actor && (ev.detected || ev.confirmedAt != null))
      .map(ev => ev.actor)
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
        const reg = allDefects.find(d => d.id === regId);
        return isPlayerObservableDefect(reg);
      });
      const { introducedDefectIds: _raw, ...rest } = rep;
      return {
        ...rest,
        introducedDefectIds: observableRegressions,
      };
    });

  const introducedRegressions = repairs.flatMap(r => r.introducedDefectIds);
  const independentlyVerified = repairs.some(r => r.verificationStatus === "passed" || r.independentlyVerified === true) ||
    defect.verificationStatus === "passed";
  const verificationDetails = repairs.map(r => ({
    repairId: r.repairId,
    actorId: r.actorId,
    verificationStatus: r.verificationStatus ?? (r.independentlyVerified ? "passed" : "pending"),
    independentlyVerified: r.verificationStatus === "passed" || Boolean(r.independentlyVerified),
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
    if ((defect.evidence ?? []).some(ev => ev.symptom && !ev.detected)) reasons.push("flaky-or-unconfirmed-signal");
    if (!reasons.length) reasons.push("probabilistic-detection-miss");
    escapeExplanation = {
      escaped: true,
      escapedAt: defect.escapedAt ?? null,
      escapedObserved: Boolean(defect.escapedObserved),
      reasons,
    };
  }

  const rawEntries = t.ledger.entriesFor({ defectId: defect.id }).filter(e => {
    if (truth === true) return true;
    if (e.costKind === "incident-remediation" && defect.status === "escaped" && defect.escapedObserved === false) return false;
    return true;
  });
  const totalAmountUsd = Number(rawEntries.reduce((s, e) => s + (e.amount ?? 0), 0).toFixed(2));
  const totalEngineeringHours = Number(rawEntries.reduce((s, e) => s + (e.quantityHours ?? e.hours ?? 0), 0).toFixed(4));
  const seenIds = new Set();
  const duplicateEntryIds = [];
  for (const e of rawEntries) {
    if (seenIds.has(e.entryId)) duplicateEntryIds.push(e.entryId);
    seenIds.add(e.entryId);
  }
  const linkedIncidents = (t.incidents ?? []).filter(inc => (inc.matchedDefectIds ?? []).includes(defect.id));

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

  return structuredClone({
    id: defect.id,
    status: defect.status,
    category: defect.category,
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
      sharedIncidentDeduplicated: rawEntries.some(e => e.sharedBaseDeduplicated === true) ||
        linkedIncidents.some(inc => (inc.matchedDefectIds?.length ?? 0) > 1),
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
  const check = (t.checkLog ?? []).find(c => c.checkId === checkId);
  if (!check) return null;
  const ledgerEntries = t.ledger.entriesFor({ checkId });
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
  const { underlyingCause, failure, investigationHistory, ...observable } = check;
  return structuredClone({
    ...observable,
    ...(truth === true && {
      underlyingCause,
      failure,
      investigationHistory: investigationHistory ?? [],
    }),
    investigations: linkedInvestigations,
    economicAttribution: {
      entries: ledgerEntries,
      totalAmountUsd: Number(ledgerEntries.reduce((s, e) => s + (e.amount ?? 0), 0).toFixed(2)),
      totalEngineeringHours: Number(ledgerEntries.reduce((s, e) => s + (e.quantityHours ?? e.hours ?? 0), 0).toFixed(4)),
    },
  });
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
  const snap = testingSnapshot(ctx, truth === true);
  if (!snap) return null;
  return {
    epistemicMode: truth === true ? "ground-truth" : "observable",
    qualityMeasurements: snap.qualityMeasurements,
    economicReconciliation: snap.economicReconciliation,
    coverage: snap.coverage,
    confirmedDefectCount: snap.confirmedDefects.length,
    incidentCount: snap.incidents.length,
    meanSignalTrust: snap.organization.meanSignalTrust,
    ignoredFailureRate: snap.organization.ignoredFailureRate,
    ...(truth === true && snap.groundTruth && {
      population: snap.groundTruth.population,
      latentDefectCount: snap.groundTruth.latentDefectCount,
      undiscoveredOpenCount: snap.groundTruth.undiscoveredOpenCount,
    }),
  };
}
