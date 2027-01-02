import { clamp, fail, hash, isObject } from "../util.js";
import {
  defectKey,
  indexNativeDefects,
  resolveNativeDefect,
  sameDefectIdentity,
} from "../defect-identity.js";
import { fields, whole } from "./manifest.js";
import { syncTestingRepairAttempts, verifyTestingRepairs } from "./testing-verification.js";
export { verifyTestingRepairs };
export {
  inspectActorQualityBeliefs, inspectTestingCheck, inspectTestingDefect, inspectTestingEvidence, qualitySummary, testingSnapshot,
} from "./testing-observations.js";
import { knowledge } from "./knowledge.js";
import { appendNativeDefectEvidence, generationKey, recordDefectDiscovery } from "./quality.js";
import { competency, developer } from "./settings.js";
import {
  MAX_ACTIVITY_RECEIPTS, MAX_CHECK_LOG, MAX_SETTLED_DEFECTS, effectiveReleasePressure, ensureTestingPopulationState,
  indexTestingDefect, initializeTestingState, lookupTestingDefect, recordActorBelief, retainSettledDefect,
} from "./testing-state.js";
import { notifyTestingIncident, revealModeledCost } from "./testing-incidents.js";
import { assertEvidenceCapacity, checkEvidenceCapacity, evidenceForCheck, linkEvidenceInvestigation } from "../testing-evidence.js";
export { notifyTestingIncident, inspectTestingIncident } from "./testing-incidents.js";
export { saveTesting } from "./testing-state.js";
import {
  DEFECT_CATEGORIES,
  resolveTestingStrategy,
  resolveTestingPolicy,
  createLatentDefect,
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
  evaluateCheckExecution,
  createTestingBeliefState,
  updateTestingBeliefs,
  chooseTestingAction,
  runExploratorySession,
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

const agentic = strategy => ["ai-generated", "agentic-exploratory"].includes(strategy?.name);

export function observeTestingStudy(ctx, options) {
  if (!["natural", "scheduled", "failure", "change-targeted", "matched"].includes(options?.mode) ||
      options.componentIds !== undefined && (options.mode !== "matched" || !Array.isArray(options.componentIds) ||
        !options.componentIds.length || options.componentIds.some(id => typeof id !== "string" || !id)) ||
      typeof options.candidate !== "function" || typeof options.check !== "function" || typeof options.day !== "function")
    fail("Invalid testing study options");
  const strategies = strategiesFor(ctx.config.testing, {});
  const first = strategies.find(s => s.execution !== "human");
  ctx.testingStudy = { ...options, pendingFailure: false, checkedRevisions: new Set() };
  return {
    resolved: strategies.map(s => s.name), firstAutomated: first?.name ?? null,
    eligible: strategies.some(agentic), selected: agentic(first),
  };
}

function defectCategoryForBug(bug, seed, itemKey, index) {
  if (bug.type === "security") return "integration-contract";
  if (bug.type === "integration") return "cross-component";
  const draw = uniform("testing:category", seed, itemKey, bug.id ?? index);
  const indexPick = Math.min(DEFECT_CATEGORIES.length - 1, Math.floor(draw * DEFECT_CATEGORIES.length));
  return DEFECT_CATEGORIES[indexPick];
}

export function initializeTesting(ctx, saved) {
  const cfg = ctx.config.testing;
  initializeTestingState(ctx, saved, cfg && !ctx.history && saved === undefined ? defaultInitialAssets(ctx, cfg) : []);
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
  if (t.introducedDefectIds.size + nativeBugs.size > MAX_ACTIVITY_RECEIPTS) {
    const newBugs = [...nativeBugs.values()].filter(b => !t.introducedDefectIds.has(defectKey(b.identity)));
    if (t.introducedDefectIds.size + newBugs.length > MAX_ACTIVITY_RECEIPTS) fail("Testing defect receipt capacity exceeded");
  }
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
    const key = defectKey(bug.identity);
    const candidateFixed = t.defectById.get(key);
    const alreadyFixed = candidateFixed?.status === "fixed" ? candidateFixed : null;
    if (alreadyFixed && bug.verificationStatus) {
      alreadyFixed.verificationStatus = bug.verificationStatus;
      alreadyFixed.verifiedAt = bug.verifiedAt ?? alreadyFixed.verifiedAt ?? null;
    }
    const fixed = prior.get(id);
    if (!fixed || t.settledDefectIds.has(key)) continue;
    fixed.status = "fixed";
    fixed.repairStatus = "fixed";
    fixed.fixedAt = ctx.now;
    fixed.resolvingRevision = bug.resolvingRevision;
    fixed.resolvedByRepairId = bug.resolvedByRepairId ?? null;
    fixed.verificationStatus = bug.verificationStatus ?? "pending";
    fixed.verifiedAt = bug.verifiedAt ?? null;
    t.settledDefectIds.add(key);
    t.population.resolved++;
    retainSettledDefect(t, "resolvedDefects", fixed);
    if (fixed.testingDiscovery && !t.creditedAvoidedDefectIds.has(key)) {
      t.creditedAvoidedDefectIds.add(key);
      t.avoidedIncidentCost += t.ledger.pricing.incidentBaseCost + fixed.severity * t.ledger.pricing.incidentSeverityCost;
    }
  }
  syncTestingRepairAttempts(t, p);
  const authorIsAgent = Boolean(p.identity?.engine);
  const authorBom = authorIsAgent ? createAgentTestingBom("alpha", { model: p.identity.engine }) : null;
  const source = generationKey(ctx, p);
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
    const key = defectKey(identity);
    if (!t.introducedDefectIds.has(key)) {
      t.introducedDefectIds.add(key);
      t.population.introduced++;
    }
    const category = defectCategoryForBug(bug, ctx.seed, source, idx);
    const severity = bug.blocking ? 0.8 : 0.45;
    const authorAssumptionFault = authorIsAgent && source === p.key && uniform("testing:shared-agent", ctx.seed, source, idx) < 0.42;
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
      implementationProvenance: {
        actorId: authorIsAgent ? p.identity.agentId : p.author,
        sessionId: p.identity?.sessionId,
        sharedContextGroupId: p.identity?.sharedContextGroupId,
      },
      authorAssumptionFault,
      discoverability: {
        category,
        regression: Boolean(bug.regression || bug.origin > 0 || identity.parentDefectId),
        affectedComponents: identity.affectedComponents,
        reproducibility: clamp01(0.45 + 0.45 * uniform("testing:repro", ctx.seed, source, idx)),
        observability: clamp01(0.4 + 0.45 * uniform("testing:obs", ctx.seed, source, idx)),
        triggerComplexity: clamp01(0.25 + 0.55 * uniform("testing:trig", ctx.seed, source, idx)),
        domainKnowledgeRequired: clamp01(0.2 + 0.6 * uniform("testing:dom", ctx.seed, source, idx)),
        specificationAmbiguity: clamp01(
          (1 - ctx.config.testing.requirementsQuality) * (0.5 + 0.5 * uniform("testing:amb", ctx.seed, source, idx))
        ),
      },
    });
    if (bug.found) created.firstDiscoverySource = bug.found === "review" ? "review" : "automated";
    indexTestingDefect(t, created);
    return created;
  });
  t.defects.set(p.key, rows);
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
    const key = defectKey(defect.identity);
    recordActorBelief(ctx, actor, "independent-discovery", `discovery:${p.id}:${key}:${actor}`, 0.6);
    if (p?.identity?.engine) {
      for (const participant of new Set([actor, p.sponsor].filter(Boolean))) {
        recordActorBelief(ctx, participant, "confirmed-agent-defect", `agent-defect:${p.id}:${key}:${participant}`, 0.65);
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
  const runKey = `${p.id}:r${revision}:run${serial}`;
  const repositoryId = p.repositoryId ?? p.repo;
  const checkId = repositoryId ? JSON.stringify([repositoryId, p.id, revision, serial]) : runKey;
  const previous = t.checkById.get(checkId);
  if (previous) return previous.failure;
  if (t.seenCheckOutcomeMap.has(checkId)) return t.seenCheckOutcomeMap.get(checkId);
  if (t.legacyCheckIds && t.seenCheckOutcomeMap.has(runKey)) return t.seenCheckOutcomeMap.get(runKey);
  if (t.seenCheckOutcomeMap.size >= MAX_ACTIVITY_RECEIPTS) fail("Testing check receipt capacity exceeded");
  produceTestingDefects(ctx, p);
  const cfg = ctx.config.testing;
  const defects = t.defects.get(p.key) ?? [];
  const strategies = strategiesFor(cfg, p).filter(s => s.execution !== "human");
  if (!strategies.length && !workflowFailure) return null;
  const study = ctx.testingStudy;
  let firstCheck = false, participant;
  if (study && p.regions?.length) {
    const key = JSON.stringify([repositoryId, p.id, p.episode ?? 0, revision]);
    firstCheck = !study.checkedRevisions.has(key);
    study.checkedRevisions.add(key);
    if (firstCheck && study.mode === "change-targeted") {
      participant = testingParticipant(ctx, ctx.roster());
      if (participant) invest(ctx, participant, study.mode, t.assets.filter(a => a.status !== "retired"), p.regions);
    }
  }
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
  const durationSeconds = Math.max(15, run?.seconds ?? 60);
  const runnerUtil = clamp01((ctx.jobs?.size ?? 1) / Math.max(2, ctx.config.runnerSlots ?? 4));
  const queueDelaySeconds = Math.round(runnerUtil * 45);
  const computeCost = suiteAssets.length ? durationSeconds * t.ledger.pricing.runnerSecondCost * Math.max(1, suiteAssets.length * 0.35) : 0;
  const envCost = suiteAssets.length ? (durationSeconds / 3600) * cfg.environmentHourlyCost : 0;
  const priorKnowledge = clamp01(
    ((p.regions ?? [p.domain ?? "core"]).reduce((acc, c) => acc + (t.exploratoryInsights.get(c) ?? 0), 0)) * 0.25
  );

  const infrastructure = run?.incident || run?.operationFailure || run?.executionFailure;
  const symptom = infrastructure ? "runner-error" : workflowFailure === "flake" ? "intermittent-failure" : "assertion-failure";
  const checkExec = workflowFailure ? {
    observable: { conclusion: "failure", symptom, durationSeconds, failingAssetIds: [], logClue: symptom },
    latent: { underlyingCause: infrastructure ? "infrastructure-failure" :
      workflowFailure === "flake" ? "flaky-test" : "genuine-defect", evidence: [], evaluations: [] },
  } : evaluateCheckExecution({
    seed: ctx.seed,
    runKey,
    assets: suiteAssets,
    defects,
    environmentFidelity: cfg.environmentFidelity,
    requirementsQuality: cfg.requirementsQuality,
    infrastructureFailureRate: 0.01,
    timeoutPressure: runnerUtil * 0.25,
    priorExploratoryKnowledge: priorKnowledge,
    independence: cfg.agentIndependence,
    executionOrdinal: run?.attempt ?? 0,
    traceDetection: study?.traceDetection,
  });
  const nativeBugs = indexNativeDefects(p, p.bugs ?? []);
  const defectsById = new Map(defects.map(d => [d.id, d]));
  const pending = new Map();
  for (const event of checkExec.latent.evidence ?? []) {
    const defect = defectsById.get(event.defectId);
    if (!defect) fail(`Testing evidence references unknown defect ${event.defectId}`);
    if (!pending.has(defect)) pending.set(defect, []);
    pending.get(defect).push({ ...event, checkId });
  }
  for (const [d, events] of pending) {
    assertEvidenceCapacity(d, events);
    checkEvidenceCapacity(resolveNativeDefect(d, nativeBugs), events.filter(event => event.detected).length);
  }
  if (run?.serial != null) run.testingCheckId = checkId;
  const cost = { prId: p.id, checkId, costKind: "runner-execution" };
  t.ledger.charge(`pr-compute:${p.key}:r${p.revision}:${t.chargeSeq++}`, "compute", computeCost, ctx.now, cost);
  t.ledger.charge(`pr-env:${p.key}:r${p.revision}:${t.chargeSeq++}`, "environment", envCost, ctx.now, cost);
  t.stats.runs++;
  const evidenceDefectIds = [];
  const confirmedEvidenceDefectIds = [];
  // Capture prior discovery before publishing any hits, so suite order cannot break ties.
  const evaluations = study?.traceDetection && (checkExec.latent.evaluations ?? []).map(({ defectId, ...result }) => {
    const defect = defectsById.get(defectId);
    return { ...result, defect: defectKey(defect.identity), known: Boolean(defect.firstDiscoverySource),
      affectedComponents: defect.discoverability.affectedComponents, category: defect.discoverability.category,
      agentAuthored: Boolean(defect.authorBom) };
  });
  const studyEvidence = study && (checkExec.latent.evidence ?? []).map(({ assetId, detected, defectId }) => {
    const defect = defectsById.get(defectId);
    return { assetId, detected, defect: defectKey(defect.identity), known: Boolean(defect.firstDiscoverySource) };
  });
  for (const event of checkExec.latent.evidence ?? []) {
    const defect = defectsById.get(event.defectId);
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
  const executed = !workflowFailure && !["runner-error", "env-error", "timed-out"].includes(checkExec.observable.symptom);
  if (executed) {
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
    repositoryId: repositoryId ?? "default",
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
  if (study) {
    if (failure) study.pendingFailure = true;
    study.check({
      failed: Boolean(failure), executed, assets: suiteAssets.map(a => a.id),
      ...(study.traceDetection && { checkId, revision, evaluations, cause: checkExec.latent.underlyingCause,
        coverage: new Map(suiteAssets.map(({ id, testRevision, codeCoverage, behavioralCoverage,
          oracleQuality, encodesIncorrectBehavior }) => [id, {
          testRevision, codeCoverage, behavioralCoverage, oracleQuality, encodesIncorrectBehavior,
        }])) }),
      evidence: studyEvidence, regions: p.regions ?? [], firstCheck, participant,
    });
  }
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
  const receipt = JSON.stringify([p.repositoryId ?? p.repo ?? "default", p.id, p.revision ?? 0, reviewerId, ctx.now ?? 0]);
  if (t.evaluatedReviewSessionSet.has(receipt) || (t.legacyCheckIds && t.evaluatedReviewSessionSet.has(sessionId))) return false;
  if (t.evaluatedReviewSessionSet.size >= MAX_ACTIVITY_RECEIPTS) fail("Testing review receipt capacity exceeded");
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

  const nativeBugs = indexNativeDefects(p, p.bugs ?? []);
  const defects = t.defects.get(p.key) ?? [];
  const channels = dev.testingParticipation === false ? 0 : Number(manualHours > 0 && Boolean(manual)) + Number(expHours > 0);
  for (const d of defects) {
    const bug = resolveNativeDefect(d, nativeBugs);
    checkEvidenceCapacity(d, channels + Number(Boolean(bug.found) && d.confirmedAt == null));
    checkEvidenceCapacity(bug, channels);
  }
  // Preserve findings from native code inspection even without a testing session.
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
  if (dev.testingParticipation === false) return false;
  t.evaluatedReviewSessions.push(receipt);
  t.evaluatedReviewSessionSet.add(receipt);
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
  const manualDetectedIds = [];
  let duplicateManual = 0;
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
        manualDetectedIds.push(d.id);
        if (bug.found || d.confirmedAt != null && d.firstDiscoveredBy && d.firstDiscoveredBy !== reviewerId) {
          // Split observed effort among the findings, not unobserved opportunities.
          duplicateManual++;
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
  if (manualDetectedIds.length) t.stats.duplicateDiscoveryEffortHours += manualHours * duplicateManual / manualDetectedIds.length;
  if (!expHours) {
    if (manualHours > 0) {
      verifyTestingRepairs(ctx, p, reviewerId, `manual:${sessionId}`, {
        componentIds: [component],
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

  const detected = new Set([...session.discoveredDefects, ...session.corroboratedDefects]);
  for (const d of defects) {
    if (!detected.has(d.id)) continue;
    publishFinding(ctx, p, d, resolveNativeDefect(d, nativeBugs), "review", reviewerId, {
      channel: "exploratory", strategy: exploration?.name ?? "exploratory", checkId: `exp:${sessionId}`,
    });
    if (session.discoveredDefects.includes(d.id)) {
      for (const comp of d.discoverability.affectedComponents) {
        t.exploratoryInsights.set(comp, clamp01((t.exploratoryInsights.get(comp) ?? 0) + 0.14));
      }
    }
  }
  if (session.discoveredDefects.length > 0) {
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
          defectIds: defects.filter(d => session.discoveredDefects.includes(d.id)).map(d => defectKey(d.identity)),
          costKind: "asset-implementation",
        },
      );
    }
    if (t.assets.length > cfg.maxActiveAssets) {
      t.assets = compactTestAssetCohorts(t.assets, cfg.maxActiveAssets);
    }
    found = true;
  }
  verifyTestingRepairs(ctx, p, reviewerId, `exp:${sessionId}`, {
    componentIds: [component],
    detectedDefectIds: [...manualDetectedIds, ...detected],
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
  const cfg = ctx.config.testing;
  produceTestingDefects(ctx, p);
  p.testingSettled = true;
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
      const key = defectKey(d.identity);
      if (!bug.resolved && !t.settledDefectIds.has(key)) {
        d.escapedObserved = Boolean(d.confirmedAt != null || d.incidentObservedAt != null);
        d.status = "escaped";
        d.escapedAt = ctx.now;
        d.releasePressureAtMerge = effectiveReleasePressure(ctx);
        if (sharedIncidentId) d.incidentId ??= String(sharedIncidentId);
        t.settledDefectIds.add(key);
        t.population.escaped++;
        if (cfg.escapeValuationPolicy !== "realized-incident") {
          const chargeRes = t.ledger.chargeIncident({
            incidentId: sharedIncidentId,
            defectId: key,
            severity: d.severity,
            tick: ctx.now,
            attribution: { prId: p.id, valuation: "modeled-expected", hidden: !d.escapedObserved },
          });
          d.remediationCostCharged = chargeRes.amount;
          d.sharedIncidentBaseDeduplicated = chargeRes.sharedBaseDeduplicated;
          d.modeledEntryId = chargeRes.entryId;
          if (sharedIncidentId) d.modeledIncidentId = String(sharedIncidentId);
          t.hiddenEscapeStats.costUsd += chargeRes.amount;
          t.hiddenEscapeStats.entries++;
          if (chargeRes.sharedBaseDeduplicated) t.hiddenEscapeStats.deduplicatedEntries++;
          else if (sharedIncidentId) t.hiddenEscapeStats.incidentBases++;
          if (d.escapedObserved) revealModeledCost(t, d);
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
      const key = defectKey(d.identity);
      if (t.settledDefectIds.has(key)) continue;
      d.status = "retired";
      d.retiredAt = ctx.now;
      t.settledDefectIds.add(key);
      t.population.retired++;
      retainSettledDefect(t, "retiredDefects", d);
    }
  }
  t.defects.delete(p.key);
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
  if (!Number.isSafeInteger(attempt) || attempt < 0) fail("Invalid investigation attempt");
  const triageKey = `${ownerId}:a${attempt}`;
  if (investigation) {
    if (!check || check.target !== _p.id || check.revision !== (_p.revision ?? 0) ||
        check.repositoryId && check.repositoryId !== (_p.repositoryId ?? _p.repo ?? "default") || !(seconds > 0)) return;
    check.triagedAttempts ??= [];
    if (check.triagedAttempts.includes(triageKey)) return;
    if (check.triagedBy && check.triagedBy !== ownerId && !options.concurrent && !options.supersede) return;
  }
  const cfg = ctx.config.testing;
  const hours = Math.max(0, seconds / 3600);
  t.stats.engineeringHours += hours;
  const triageHours = investigation ? hours : hours * 0.5;
  const matchingDefects = checkId ? investigationCandidates(t, check)
    .filter(d => evidenceForCheck(d, checkId).some(row => row.confirmedAt != null))
    .map(d => defectKey(d.identity)) : [];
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
    (check.triageEffort ??= {})[triageKey] = triageHours;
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

function investigationCandidates(t, check) {
  if (!check) return [];
  return Array.isArray(check.evidenceDefectIds)
    ? [...new Set(check.evidenceDefectIds)].map(id => lookupTestingDefect(t, check.repositoryId
      ? { repositoryId: check.repositoryId, changeId: String(check.target), defectId: id } : id)).filter(Boolean)
    : [...t.defectById.values()];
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
    options.attempt != null ||
    (options.concurrent && !check.investigatedBy.includes(ownerId)),
  );
  if (hasPrior && !allowAdditional) return false;

  const attempt = options.attempt ?? 0;
  if (!Number.isSafeInteger(attempt) || attempt < 0) fail("Invalid investigation attempt");
  const triageKey = `${ownerId}:a${attempt}`;
  if (check.triagedAttempts?.length && !check.triagedAttempts.includes(triageKey)) return false;
  if (check.investigationHistory.some(row => row.actorId === ownerId && row.attempt === attempt)) return false;
  const investigationId = JSON.stringify([check.checkId, "investigate", ownerId, attempt]);
  if (check.investigationIds.includes(investigationId)) return false;
  const effortHours = check.triageEffort?.[triageKey] ?? check.investigationHours ?? 0;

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
      effortHours,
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
  for (const defect of investigationCandidates(t, check)) {
    let matched = false;
    let confirmedMatched = false;
    for (const row of evidenceForCheck(defect, check.checkId)) {
      if (row.evidenceId) {
        linkEvidenceInvestigation(defect, row.evidenceId, investigationId);
        evidenceIds.push(row.evidenceId);
        if (row.confirmedAt != null) confirmedEvidenceIds.push(row.evidenceId);
      }
      matched = true;
      if (row.confirmedAt != null) confirmedMatched = true;
    }
    if (matched) defectIds.push(defect.id);
    if (confirmedMatched) confirmedDefectIds.push(defect.id);
  }

  const record = {
    investigationId,
    checkId: check.checkId,
    repositoryId: check.repositoryId,
    targetId: check.target ?? null,
    revision: check.revision ?? 0,
    serial: check.serial ?? run?.serial ?? null,
    attempt,
    actorId: ownerId,
    checkAt: check.at ?? check.triagedAt ?? ctx.now ?? 0,
    startedAt: check.triagedAt ?? ctx.now ?? 0,
    completedAt: ctx.now ?? 0,
    effortHours,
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
  if (cause === "genuine-defect" && confirmedEvidenceIds.length) {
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

  const roster = ctx.roster();
  const study = ctx.testingStudy;
  for (const id of roster) {
    if (ctx.config.developers?.[id]?.testingParticipation === false) continue;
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
      if (study?.mode !== "matched") invest(ctx, id, "natural", nonRetired);
    }
  }
  if (study) {
    // Batch new failed checks once per organizational day. The rolling five-check
    // signal for native decisions may persist for several days without a new failure.
    const trigger = study.mode === "matched" || study.mode === "scheduled" ||
      study.mode === "failure" && study.pendingFailure;
    study.pendingFailure = false;
    const participant = testingParticipant(ctx, roster);
    study.day({ actors: roster.length, trigger, participant });
    if (trigger && participant) invest(ctx, participant, study.mode, nonRetired, study.componentIds);
  }
}

function testingParticipant(ctx, roster) {
  return roster.find(id => ctx.config.developers?.[id]?.testingParticipation !== false);
}

function invest(ctx, id, source, nonRetired, componentIds = ["core-1"]) {
  const t = ctx.testing, cfg = ctx.config.testing;
  const day = Math.floor(ctx.now / 86400);
  const automated = strategiesFor(cfg, {}).find(s => s.execution !== "human");
  if (!automated || (source !== "natural" && !agentic(automated))) return;
  if (agentic(automated)) {
    const candidateId = source === "matched" ? `matched:${day}:${id}` : `agent-suite:${t.nextAssetSeq++}`;
    const authorBom = createAgentTestingBom("alpha");
    const testBom = createAgentTestingBom(cfg.agentIndependence.differentModelFamilies ? "beta" : "alpha");
    const cand = runAgenticTestPipeline({
      seed: ctx.seed,
      candidateId,
      tick: ctx.now,
      agentCapability: 0.74,
      environmentFidelity: cfg.environmentFidelity,
      existingCoverage: nonRetired.length ? nonRetired.reduce((s, a) => s + a.behavioralCoverage, 0) / nonRetired.length : 0.35,
      requirementsQuality: cfg.requirementsQuality,
      independence: cfg.agentIndependence,
      repository: ctx.model?.name ?? "default",
      strategy: automated.name,
      componentIds,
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
    const attribution = { actorId: id, ...(cand.asset?.id && { assetId: cand.asset.id }) };
    t.ledger.charge(`agent-inf:${day}:${id}:${t.chargeSeq++}`, "inference",
      cand.inferenceCalls * t.ledger.pricing.agentInferencePerCall, ctx.now,
      { ...attribution, costKind: "agent-inference" });
    if (cand.reviewHours > 0) {
      t.ledger.chargeEngineeringHours(`agent-rev:${day}:${id}:${t.chargeSeq++}`, "design", cand.reviewHours, ctx.now, true,
        { ...attribution, costKind: "human-inspection" });
      t.stats.automationHours += cand.reviewHours;
      t.stats.engineeringHours += cand.reviewHours;
    }
    if (cand.accepted && cand.asset) t.assets.push(cand.asset);
    ctx.testingStudy?.candidate({ source, id, candidateId, tick: ctx.now, assetId: cand.asset?.id ?? null,
      componentIds: [...componentIds], useful: Boolean(cand.useful) });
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
    for (const d of allOpen) {
      if (d.discoverability.affectedComponents.includes(component)) checkEvidenceCapacity(d, 1);
    }
    const firstActor = ctx.roster()[0];
    const belief = (firstActor && t.beliefs.get(firstActor)) ?? createTestingBeliefState();
    const playerSessionId = `player-exp:${t.chargeSeq++}`;
    const res = runExploratorySession({
      seed: ctx.seed,
      sessionId: playerSessionId,
      actor: firstActor ?? "player",
      tick: ctx.now,
      defects: allOpen,
      resultKey: d => defectKey(d.identity),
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
        if (found.has(defectKey(d.identity))) {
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
    if (t.notifiedIncidentSet.has(incidentId)) return false;
    notifyTestingIncident(ctx, {
      incidentId,
      componentIds: options.componentIds,
      severity: options.severity,
      participants: Array.isArray(options.participants) ? options.participants : [],
      broadcast: Boolean(options.broadcast),
    });
    return true;
  }
  fail(`Unknown testing intervention: ${action}`);
}
