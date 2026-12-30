import { clamp, fail, hash, isObject } from "../util.js";
import { fields, whole } from "./manifest.js";
import { competency, developer } from "./settings.js";
import {
  TESTING_STRATEGIES,
  DEFECT_CATEGORIES,
  resolveTestingStrategy,
  resolveTestingPolicy,
  createLatentDefect,
  observableDefects,
  createAgentTestingBom,
  evaluateConditionalDetection,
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
} from "../testing-model.js";

const clamp01 = v => clamp(v, 0, 1);

function uniform(...parts) {
  return hash(JSON.stringify(parts)) / 4294967296;
}

const ALLOWED_SETTINGS = [
  "defaultStrategy",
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
    defaults: { strategy: cfg.defaultStrategy },
    repositories: cfg.repositoryStrategy ? { default: { strategy: cfg.repositoryStrategy } } : {},
    components: wrap(cfg.componentStrategies),
    teams: wrap(cfg.teamStrategies),
    stages: wrap(cfg.stageStrategies),
  };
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
      strategy: typeof spec.strategy === "string" ? spec.strategy : cfg.defaultStrategy.name,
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
  const strategyName = Object.hasOwn(TESTING_STRATEGIES, cfg.defaultStrategy.name)
    ? cfg.defaultStrategy.name
    : "traditional-ci";
  return regionList.map((region, idx) => createTestAsset({
    id: `suite:${region}:${idx + 1}`,
    strategy: strategyName === "scripted-manual" || strategyName === "exploratory" ? "traditional-ci" : strategyName,
    componentIds: [region],
    createdAt: ctx.now,
    implementationCost: 240,
    executionCost: 2.2,
    oracleQuality: clamp01(0.68 + 0.14 * uniform("testing:oracle", ctx.seed, region)),
    relevance: clamp01(0.76 + 0.14 * uniform("testing:rel", ctx.seed, region)),
    flakiness: clamp01(cfg.flakinessBase * (0.65 + 0.7 * uniform("testing:flake", ctx.seed, region))),
    protectedDefectIds: idx % 2 === 0 ? [`seed-reg:${region}`] : [],
  }));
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
        !Array.isArray(saved.exploratoryInsights) || !isObject(saved.ledgerTotals) || !isObject(saved.stats)) {
      fail("Invalid saved testing state");
    }
    const ledger = createTestingLedger(ledgerRatesFromConfig(cfg));
    for (const [cat, amount] of Object.entries(saved.ledgerTotals)) {
      if (typeof amount === "number" && amount > 0) {
        ledger.charge(`restored:${cat}`, cat, amount, 0);
      }
    }
    ctx.testing = {
      nextAssetSeq: whole(saved.nextAssetSeq ?? 1, 1, 1000000, "saved testing asset seq"),
      chargeSeq: whole(saved.chargeSeq ?? 1, 1, 10000000, "saved testing charge seq"),
      releasePressureOverride: saved.releasePressureOverride ?? null,
      assets: structuredClone(saved.assets),
      defects: new Map(structuredClone(saved.defects)),
      resolvedDefects: structuredClone(saved.resolvedDefects),
      beliefs: new Map(structuredClone(saved.beliefs)),
      exploratoryInsights: new Map(structuredClone(saved.exploratoryInsights)),
      checkLog: structuredClone(saved.checkLog ?? []),
      agenticLog: structuredClone(saved.agenticLog ?? []),
      decisionsLog: structuredClone(saved.decisionsLog ?? []),
      decisionCounts: structuredClone(saved.decisionCounts ?? {}),
      avoidedIncidentCost: Number(saved.avoidedIncidentCost ?? 0),
      stats: structuredClone(saved.stats),
      ledger,
      lastStepDay: whole(saved.lastStepDay ?? 0, 0, 1000000, "saved testing day"),
    };
    return;
  }

  const ledger = createTestingLedger(ledgerRatesFromConfig(cfg));
  const assets = defaultInitialAssets(ctx, cfg);
  let chargeSeq = 1;
  for (const asset of assets) {
    ledger.charge(`init-asset:${asset.id}:${chargeSeq++}`, "implementation", asset.implementationCost, ctx.now);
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
    beliefs,
    exploratoryInsights: new Map(),
    checkLog: [],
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
  return structuredClone({
    nextAssetSeq: testing.nextAssetSeq,
    chargeSeq: testing.chargeSeq,
    releasePressureOverride: testing.releasePressureOverride,
    assets: testing.assets,
    defects: [...testing.defects.entries()],
    resolvedDefects: testing.resolvedDefects.slice(-256),
    beliefs: [...testing.beliefs.entries()],
    exploratoryInsights: [...testing.exploratoryInsights.entries()],
    checkLog: testing.checkLog.slice(-64),
    agenticLog: testing.agenticLog.slice(-64),
    decisionsLog: testing.decisionsLog.slice(-64),
    decisionCounts: testing.decisionCounts,
    avoidedIncidentCost: testing.avoidedIncidentCost,
    stats: testing.stats,
    lastStepDay: testing.lastStepDay,
    ledgerTotals: { ...testing.ledger.totals },
  });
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
  if (t.defects.has(p.key)) return;
  const authorIsAgent = Boolean(p.identity?.engine);
  const authorBom = authorIsAgent ? createAgentTestingBom("alpha", { model: p.identity.engine }) : null;
  const rows = (p.bugs ?? []).map((bug, idx) => {
    const category = defectCategoryForBug(bug, ctx.seed, p.key, idx);
    const severity = bug.blocking ? 0.8 : 0.45;
    const authorAssumptionFault = authorIsAgent && uniform("testing:shared-agent", ctx.seed, p.key, idx) < 0.42;
    return createLatentDefect({
      seed: ctx.seed,
      id: `${p.id}:bug:${bug.id ?? idx}`,
      repository: p.repo ?? "default",
      ownerTeam: p.domain ?? "core",
      category,
      severity,
      introducedAt: ctx.now,
      codeRevision: p.revision ?? 0,
      authorBom,
      authorAssumptionFault,
      discoverability: {
        category,
        regression: Boolean(bug.regression),
        affectedComponents: p.regions?.length ? p.regions : [p.domain ?? "core"],
        reproducibility: clamp01(0.45 + 0.45 * uniform("testing:repro", ctx.seed, p.key, idx)),
        observability: clamp01(0.4 + 0.45 * uniform("testing:obs", ctx.seed, p.key, idx)),
        triggerComplexity: clamp01(0.25 + 0.55 * uniform("testing:trig", ctx.seed, p.key, idx)),
        domainKnowledgeRequired: clamp01(0.2 + 0.6 * uniform("testing:dom", ctx.seed, p.key, idx)),
        specificationAmbiguity: clamp01(
          (1 - ctx.config.testing.requirementsQuality) * (0.5 + 0.5 * uniform("testing:amb", ctx.seed, p.key, idx))
        ),
      },
    });
  });
  t.defects.set(p.key, rows);
}

/**
 * Execute persistent `TestAsset`s and conditional detection on a PR check run.
 *
 * @param {any} ctx
 * @param {any} p
 * @param {any} run
 * @param {boolean} [preview]
 */
export function evaluateTestingOnPRCheck(ctx, p, run, preview = false) {
  const t = ctx.testing;
  if (!t || preview || p.kind !== "pull") return false;
  produceTestingDefects(ctx, p);
  const cfg = ctx.config.testing;
  const defects = t.defects.get(p.key) ?? [];
  for (const d of defects) d.codeRevision = p.revision ?? 0;

  const matchingAssets = t.assets.filter(a => a.status === "active" &&
    a.componentIds.some(c => p.regions?.includes(c) || c === p.domain || c.startsWith("core")));
  const suiteAssets = matchingAssets.length
    ? matchingAssets
    : t.assets.filter(a => a.status === "active").slice(0, 3);

  const durationSeconds = Math.max(15, run?.seconds ?? 60);
  const runnerUtil = clamp01((ctx.jobs?.size ?? 1) / Math.max(2, ctx.config.runnerSlots ?? 4));
  const queueDelaySeconds = Math.round(runnerUtil * 45);
  const computeCost = durationSeconds * t.ledger.rates.runnerSecondCost * Math.max(1, suiteAssets.length * 0.35);
  const envCost = (durationSeconds / 3600) * cfg.environmentHourlyCost;
  t.ledger.charge(`pr-compute:${p.key}:r${p.revision}:${t.chargeSeq++}`, "compute", computeCost, ctx.now);
  t.ledger.charge(`pr-env:${p.key}:r${p.revision}:${t.chargeSeq++}`, "environment", envCost, ctx.now);
  t.stats.runs += 1;

  const resolvedPolicy = resolveTestingPolicy(policyConfig(cfg), {
    repository: p.repo ?? "default",
    component: p.regions?.[0] ?? p.domain,
    stage: "pull_request",
  });
  const primaryStrategy = resolvedPolicy.primary;

  const priorKnowledge = clamp01(
    ((p.regions ?? [p.domain ?? "core"]).reduce((acc, c) => acc + (t.exploratoryInsights.get(c) ?? 0), 0)) * 0.25
  );

  const checkExec = evaluateCheckExecution({
    seed: ctx.seed,
    runKey: `${p.key}:r${p.revision ?? 0}:run${t.stats.runs}`,
    assets: suiteAssets.length
      ? suiteAssets
      : [createTestAsset({
        id: "transient-suite",
        strategy: primaryStrategy.name === "scripted-manual" || primaryStrategy.name === "exploratory"
          ? "traditional-ci"
          : primaryStrategy.name,
        componentIds: p.regions?.length ? p.regions : ["core"],
        flakiness: cfg.flakinessBase,
      })],
    defects,
    environmentFidelity: cfg.environmentFidelity,
    requirementsQuality: cfg.requirementsQuality,
    infrastructureFailureRate: 0.01,
    timeoutPressure: runnerUtil * 0.25,
    priorExploratoryKnowledge: priorKnowledge,
    independence: cfg.agentIndependence,
    executionOrdinal: t.stats.runs,
  });
  const checkId = `${p.id}:r${p.revision ?? 0}:run${run?.serial ?? t.stats.runs}`;
  if (run) run.testingCheckId = checkId;

  const detectedIds = new Set(checkExec.latent.detectedDefects);

  // Also run secondary / agentic / manual PR-stage strategies when configured.
  for (const sec of [primaryStrategy, ...resolvedPolicy.secondary]) {
    if (sec.execution === "automated" && suiteAssets.length) continue;
    const testBom = sec.design.includes("agent")
      ? createAgentTestingBom(cfg.agentIndependence.differentModelFamilies ? "beta" : "alpha")
      : null;
    for (const d of defects) {
      if (detectedIds.has(d.id)) continue;
      const cond = evaluateConditionalDetection(d, {
        seed: ctx.seed,
        strategy: sec,
        componentIds: p.regions?.length ? p.regions : [p.domain ?? "core"],
        environmentFidelity: cfg.environmentFidelity,
        requirementsQuality: cfg.requirementsQuality,
        availableTimeHours: Math.max(0.05, durationSeconds / 3600),
        priorExploratoryKnowledge: priorKnowledge,
        agentBom: testBom,
        independence: cfg.agentIndependence,
        executionOrdinal: t.stats.runs,
      });
      if (cond.detected) detectedIds.add(d.id);
    }
  }

  let anyDetected = false;
  for (let i = 0; i < defects.length; i++) {
    const d = defects[i];
    if (detectedIds.has(d.id)) {
      anyDetected = true;
      if (d.status === "latent" || d.status === "suspected") {
        const previouslyFound = Boolean(p.bugs?.[i]?.found);
        d.status = "confirmed";
        d.firstObservedAt ??= ctx.now;
        d.confirmedAt ??= ctx.now;
        if (!previouslyFound)
          t.avoidedIncidentCost += t.ledger.rates.incidentBaseCost + d.severity * t.ledger.rates.incidentSeverityCost;
      }
      if (!d.discoveredBy.includes(primaryStrategy.name)) {
        d.discoveredBy.push(primaryStrategy.name);
      }
      if (p.bugs?.[i] && !p.bugs[i].found) {
        p.bugs[i].found = "test";
      }
    }
  }

  for (const asset of suiteAssets) {
    asset.executionCount = (asset.executionCount ?? 0) + 1;
  }

  t.checkLog.push({
    checkId,
    at: ctx.now,
    target: p.id,
    revision: p.revision ?? 0,
    conclusion: checkExec.observable.conclusion,
    symptom: checkExec.observable.symptom,
    durationSeconds: checkExec.observable.durationSeconds,
    turnaroundSeconds: checkExec.observable.durationSeconds + queueDelaySeconds,
    failingAssetIds: checkExec.observable.failingAssetIds,
    logClue: checkExec.observable.logClue,
    underlyingCause: checkExec.latent.underlyingCause,
    investigationHours: 0,
  });
  if (t.checkLog.length > 96) t.checkLog.shift();

  return anyDetected;
}

/**
 * Model human review and exploratory testing sessions on a PR, converting discoveries
 * into organizational domain insights and regression `TestAsset`s.
 *
 * @param {any} ctx
 * @param {any} p
 * @param {string} reviewerId
 * @param {number} effortSeconds
 */
export function evaluateExploratoryReviewTesting(ctx, p, reviewerId, effortSeconds) {
  const t = ctx.testing;
  if (!t || p.kind !== "pull") return false;
  produceTestingDefects(ctx, p);
  const cfg = ctx.config.testing;
  const dev = developer(ctx.config, reviewerId);
  const expertise = clamp01((competency(dev, p.domain) ?? 65) / 100);
  const hours = Math.max(0.08, effortSeconds / 3600);
  const expHours = hours * cfg.exploratoryAllocation;
  const manualHours = hours * (1 - cfg.exploratoryAllocation);

  t.stats.engineeringHours += hours;
  t.stats.exploratoryHours += expHours;
  t.stats.manualHours += manualHours;
  t.ledger.chargeEngineeringHours(
    `review-explore:${p.key}:${reviewerId}:${t.chargeSeq++}`,
    "manualExecution",
    expHours,
    ctx.now,
    true,
  );

  const defects = t.defects.get(p.key) ?? [];
  if (!defects.length) return false;
  const unrecognizedDefects = defects.filter((d, index) =>
    (d.status === "latent" || d.status === "suspected") && !p.bugs?.[index]?.found);

  let belief = t.beliefs.get(reviewerId);
  if (!belief) {
    belief = createTestingBeliefState({ domainExpertise: expertise });
    t.beliefs.set(reviewerId, belief);
  } else {
    belief.domainExpertise = clamp01(Math.max(belief.domainExpertise, expertise));
  }

  const component = p.regions?.[0] ?? p.domain ?? "core";
  const session = runExploratorySession({
    seed: ctx.seed,
    sessionId: `exp:${p.id}:${reviewerId}:${p.reviewers?.length ?? 0}`,
    tick: ctx.now,
    defects: unrecognizedDefects,
    beliefs: belief,
    component,
    hours: Math.max(0.1, expHours),
    environmentFidelity: cfg.environmentFidelity,
    requirementsQuality: cfg.requirementsQuality,
    ...(ctx.config.developerModel && {
      npcVerification: ctx.org?.actors.get(reviewerId)?.developerProfile?.capabilities.verification,
    }),
    documentationCapital: t.stats.documentationCapital,
    sessionOrdinalOnRevision: p.reviewers?.length ?? 0,
    convertDiscoveries: true,
    strategy: "exploratory",
  });

  t.stats.documentationCapital = clamp01(t.stats.documentationCapital + session.documentationGain);

  if (session.discoveredDefects.length > 0) {
    const foundSet = new Set(session.discoveredDefects);
    for (let i = 0; i < defects.length; i++) {
      const d = defects[i];
      if (!foundSet.has(d.id)) continue;
      t.avoidedIncidentCost += t.ledger.rates.incidentBaseCost + d.severity * t.ledger.rates.incidentSeverityCost;
      if (p.bugs?.[i] && !p.bugs[i].found) {
        p.bugs[i].found = "review";
      }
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
      );
    }
    if (t.assets.length > cfg.maxActiveAssets) {
      t.assets = compactTestAssetCohorts(t.assets, cfg.maxActiveAssets);
    }
    return true;
  }
  return false;
}

/**
 * Apply architectural churn, obsolescence, and escaped-defect accounting when a PR closes or merges.
 *
 * @param {any} ctx
 * @param {any} p
 * @param {boolean} merged
 */
export function applyMergeToTesting(ctx, p, merged) {
  const t = ctx.testing;
  if (!t || p.kind !== "pull") return;
  const cfg = ctx.config.testing;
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

    for (let i = 0; i < defects.length; i++) {
      const d = defects[i];
      const bug = p.bugs?.[i];
      const fixed = bug ? bug.units === 0 || Boolean(bug.found && p.revision > 0) : d.status === "confirmed";
      if (fixed) {
        d.status = "fixed";
        d.confirmedAt ??= ctx.now;
        d.fixedAt = ctx.now;
      } else if (d.status !== "confirmed" && d.status !== "fixed") {
        d.status = "escaped";
        d.escapedAt = ctx.now;
        const remediation = t.ledger.rates.incidentBaseCost + d.severity * t.ledger.rates.incidentSeverityCost;
        t.ledger.charge(`incident:${d.id}:${t.chargeSeq++}`, "incidentRemediation", remediation, ctx.now);
        for (const belief of t.beliefs.values()) {
          updateTestingBeliefs(belief, { type: "escaped-defect", severity: d.severity });
        }
      }
      t.resolvedDefects.push(d);
    }
    if (t.resolvedDefects.length > 512) {
      t.resolvedDefects = t.resolvedDefects.slice(-512);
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
export function recordTestingTriageAndRepair(ctx, _p, ownerId, seconds, checkId = null) {
  const t = ctx.testing;
  if (!t) return;
  const cfg = ctx.config.testing;
  const hours = Math.max(0.05, seconds / 3600);
  t.stats.engineeringHours += hours;
  t.ledger.chargeEngineeringHours(`triage:${ownerId}:${t.chargeSeq++}`, "triage", hours * 0.5, ctx.now, true);
  const check = checkId && t.checkLog.find(row => row.checkId === checkId);
  if (check) {
    check.investigationHours = (check.investigationHours ?? 0) + hours * 0.5;
  }

  const degraded = t.assets
    .filter(a => a.status !== "retired" && (a.maintenanceDebt > 0.25 || a.flakiness > 0.12))
    .sort((a, b) => (b.maintenanceDebt + b.flakiness) - (a.maintenanceDebt + a.flakiness))[0];
  if (degraded) {
    const maintHours = hours * cfg.maintenanceAllocation;
    t.stats.maintenanceHours += maintHours;
    maintainTestAsset(degraded, {
      now: ctx.now,
      effortFraction: clamp01(0.45 + maintHours),
    });
    t.ledger.chargeEngineeringHours(`maint:${degraded.id}:${t.chargeSeq++}`, "maintenance", maintHours, ctx.now, true);
    if (t.beliefs.has(ownerId)) {
      const active = t.assets.filter(a => a.status !== "retired");
      const ratio = active.length ? active.reduce((s, a) => s + a.maintenanceDebt, 0) / active.length : 0;
      updateTestingBeliefs(t.beliefs.get(ownerId), { type: "maintenance-backlog", backlogRatio: ratio });
    }
  }
}

export function recordTestingInvestigation(ctx, ownerId, run, diagnosis, confidence = 1) {
  const t = ctx.testing;
  const check = run?.testingCheckId && t?.checkLog.find(row => row.checkId === run.testingCheckId);
  if (!check || !t.beliefs.has(ownerId)) return false;
  check.investigationIds ??= [];
  const investigationId = `${ownerId}:${run.serial}`;
  if (check.investigationIds.includes(investigationId)) return false;

  const cause = diagnosis === "code" ? "genuine-defect" :
    diagnosis === "flake" ? "flaky-test" :
      ["environment", "dependency", "rate-limit", "timeout"].includes(diagnosis) ? "environment-failure" : null;
  if (!cause || !Number.isFinite(confidence) || confidence <= 0) return false;
  check.investigationIds.push(investigationId);
  check.investigationOutcome = diagnosis;
  updateTestingBeliefs(t.beliefs.get(ownerId), {
    type: "investigation-outcome",
    genuineDefect: cause === "genuine-defect",
    cause,
    confidence: clamp01(confidence),
  });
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
  const recentCheckFailed = t.checkLog.slice(-5).some(c => c.conclusion === "failure");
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
      unguardedFixedDefects: t.resolvedDefects.filter(d => d.status === "fixed" && d.discoveredBy.length === 1).length,
      changeAmbiguity: 1 - cfg.requirementsQuality,
      symptom: t.checkLog.at(-1)?.symptom ?? "failing-assertion",
      requiredChecks: true,
      allowBypass: pressure > 0.55,
    });
    t.decisionCounts[decision] = (t.decisionCounts[decision] ?? 0) + 1;
    t.decisionsLog.push({ at: ctx.now, actor: id, decision, checkFailed: recentCheckFailed });
    if (t.decisionsLog.length > 128) t.decisionsLog.shift();

    if (decision === "repair-or-quarantine-test") {
      const flakiest = t.assets.find(a => a.status === "active" && a.flakiness > 0.2);
      if (flakiest) {
        quarantineTestAsset(flakiest, ctx.now);
      } else {
        const worst = t.assets
          .filter(a => a.status !== "retired" && a.maintenanceDebt > 0.2)
          .sort((a, b) => b.maintenanceDebt - a.maintenanceDebt)[0];
        if (worst) {
          maintainTestAsset(worst, { now: ctx.now, effortFraction: 0.55 });
          const maintHours = 0.5;
          t.ledger.chargeEngineeringHours(`org-maint:${worst.id}:${t.chargeSeq++}`, "maintenance", maintHours, ctx.now, true);
          t.stats.maintenanceHours += maintHours;
          t.stats.engineeringHours += maintHours;
        }
      }
    } else if (decision === "invest-in-automation" || decision === "add-regression-protection") {
      const strategyName = cfg.defaultStrategy.name;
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
          rates: t.ledger.rates,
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
          cand.inferenceCalls * t.ledger.rates.agentInferencePerCall,
          ctx.now,
        );
        if (cand.reviewHours > 0) {
          t.ledger.chargeEngineeringHours(`agent-rev:${day}:${id}:${t.chargeSeq++}`, "design", cand.reviewHours, ctx.now, true);
          t.stats.automationHours += cand.reviewHours;
          t.stats.engineeringHours += cand.reviewHours;
        }
        if (cand.accepted && cand.asset) {
          t.assets.push(cand.asset);
        }
      } else {
        const asset = createTestAsset({
          id: `auto-suite:${t.nextAssetSeq++}`,
          strategy: strategyName === "scripted-manual" || strategyName === "exploratory" ? "traditional-ci" : strategyName,
          componentIds: ["core-1"],
          createdAt: ctx.now,
          flakiness: cfg.flakinessBase,
        });
        t.assets.push(asset);
        t.ledger.charge(`auto-impl:${asset.id}:${t.chargeSeq++}`, "implementation", asset.implementationCost, ctx.now);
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
    t.ledger.chargeEngineeringHours(`player-maint:${asset.id}:${t.chargeSeq++}`, "maintenance", hours, ctx.now, true);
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
    const strategy = resolveTestingStrategy(options.strategy ?? cfg.defaultStrategy.name);
    const asset = createTestAsset({
      id: `player-suite:${t.nextAssetSeq++}`,
      strategy: strategy.name,
      componentIds: Array.isArray(options.componentIds) && options.componentIds.length ? options.componentIds : ["core-1"],
      createdAt: ctx.now,
      flakiness: cfg.flakinessBase,
    });
    t.assets.push(asset);
    t.ledger.charge(`player-impl:${asset.id}:${t.chargeSeq++}`, "implementation", asset.implementationCost, ctx.now);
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
    const res = runExploratorySession({
      seed: ctx.seed,
      sessionId: `player-exp:${t.chargeSeq++}`,
      tick: ctx.now,
      defects: allOpen,
      beliefs: belief,
      component,
      hours,
      environmentFidelity: cfg.environmentFidelity,
      requirementsQuality: cfg.requirementsQuality,
      documentationCapital: t.stats.documentationCapital,
      convertDiscoveries: true,
      strategy: "exploratory",
    });
    t.stats.exploratoryHours += hours;
    t.stats.engineeringHours += hours;
    t.ledger.chargeEngineeringHours(`player-exp-cost:${t.chargeSeq++}`, "manualExecution", hours, ctx.now, true);
    for (const reg of res.createdRegressionAssets) {
      reg.id = `player-reg:${t.nextAssetSeq++}`;
      t.assets.push(reg);
    }
    return true;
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
  const cfg = ctx.config.testing;
  const allDefects = [
    ...[...t.defects.values()].flat(),
    ...t.resolvedDefects,
  ];
  const visibleDefects = observableDefects(allDefects);
  const confirmed = allDefects.filter(d => d.status === "confirmed" || d.status === "fixed");
  const ledgerSummary = t.ledger.summary({
    avoidedIncidentCost: t.avoidedIncidentCost,
    uniqueConfirmedDefects: confirmed.length,
    severityWeightedDefects: confirmed.reduce((s, d) => s + d.severity, 0),
  });
  const beliefsList = [...t.beliefs.values()];

  const fullMetrics = computeTestingMetrics({
    assets: t.assets,
    defects: allDefects,
    ledgerSummary,
    checkHistory: t.checkLog,
    agenticHistory: t.agenticLog,
    beliefsList,
    decisionsHistory: t.decisionsLog,
    allocationHours: {
      manual: t.stats.manualHours,
      automation: t.stats.automationHours,
      exploratory: t.stats.exploratoryHours,
      maintenance: t.stats.maintenanceHours,
    },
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
      codeCoverage: Number(fullMetrics.codeCoverage.toFixed(4)),
      behavioralCoverage: Number(fullMetrics.behavioralCoverage.toFixed(4)),
      mutationScore: Number(fullMetrics.mutationScore.toFixed(4)),
    },
    assets: {
      activeCount: t.assets.filter(a => a.status === "active").length,
      quarantinedCount: t.assets.filter(a => a.status === "quarantined").length,
      retiredCount: t.assets.filter(a => a.status === "retired").length,
      repairCandidates: repairCandidates.slice(0, 12),
    },
    confirmedDefects: visibleDefects,
    recentChecks: t.checkLog.slice(-12).map(({ underlyingCause: _hidden, ...observable }) => observable),
    economics: ledgerSummary,
    sustainability: fullMetrics.sustainability,
    agentic: {
      candidatesGenerated: fullMetrics.agentic.candidatesGenerated,
      candidateAcceptanceRate: fullMetrics.agentic.candidateAcceptanceRate,
    },
    organization: {
      meanSignalTrust: Number(fullMetrics.organization.meanSignalTrust.toFixed(4)),
      ignoredFailureRate: Number(fullMetrics.organization.ignoredFailureRate.toFixed(4)),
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

  return structuredClone({
    ...publicView,
    groundTruth: {
      latentDefectCount: allDefects.length,
      undiscoveredOpenCount: allDefects.filter(d => d.status === "latent" || d.status === "suspected").length,
      escapedDefects: allDefects.filter(d => d.status === "escaped"),
      checkUnderlyingCauses: t.checkLog.slice(-24),
      metrics: fullMetrics,
    },
  });
}
