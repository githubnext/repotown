// Canonical RepoTown Studies API (`createStudiesService`).
// Shared identically by `repotown studies` CLI, `repotown mcp` server, and programmatic callers.
// INVARIANT: Must never import `public/engine/*` at module load time so unbuilt checkouts work!
import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { availableParallelism } from "node:os";
import { extname, isAbsolute, join, normalize, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { catalog, shareLink, versionedStudy } from "../../public/studies.js";
import games from "../engine/gameplay.contributes.json" with { type: "json" };
import { isObject } from "../engine/util.js";
import { assertContinuationComparison } from "../engine/study-lineage.js";
import { ADVANCED_OPERATIONS, invokeAdvancedCli, runAdvancedProgrammatic } from "./advanced.mjs";
import { phase2gCohort, requalifyAdoptionCohort } from "./adoption-cohort.mjs";
import {
  buildStudyJsonSchema,
  conflictStudyError,
  createStudyVariant,
  listStudyCatalog,
  localCatalogInput,
  notFoundStudyError,
  registerStudySpec,
  StudyError,
  validateAndResolveStudy,
  validationStudyError,
} from "./definitions.mjs";
import { STUDY_EVENT_TYPES } from "./events.mjs";
import { assessFidelitySelection, buildStudyExecutionPlan, FIDELITY_SELECTION_SCHEMA } from "./planner.mjs";
import {
  createSanitizedBundle,
  METRIC_DEPENDENCY_GRAPH_VERSION,
  readGitCommit,
  recordedStudyFingerprints,
  sha256File,
  studyImplementationFingerprint,
  writePrivateOutsideRepo,
} from "./provenance.mjs";
import {
  buildMetricsMetadata,
  compareMetricSeries,
  diagnoseStudyRun,
  evaluateScientificOutcome,
  explainStudyResults,
  extractMetricSeries,
  metricSemanticMismatches,
  reduceStudyResults,
} from "./semantics.mjs";
import {
  createRunsStore,
  withAdoptionWorker,
  executeTrialInWorker,
  RUN_LIFECYCLE_STATES,
} from "./store.mjs";

const DEFAULT_REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));

export {
  budgetStudyError,
  conflictStudyError,
  notFoundStudyError,
  StudyError,
  validationStudyError,
} from "./definitions.mjs";
export { STUDY_EVENT_TYPES } from "./events.mjs";
export { RUN_LIFECYCLE_STATES } from "./store.mjs";

/**
 * Project an object to a subset of allowed top-level field names when `fields` is specified.
 * @template {Record<string, any>} T
 * @param {T} item
 * @param {string[] | string | undefined} fields
 * @returns {Partial<T> | T}
 */
export function projectFields(item, fields) {
  if (!fields || !item || typeof item !== "object") return item;
  const list = (Array.isArray(fields) ? fields : String(fields).split(","))
    .map(f => f.trim())
    .filter(Boolean);
  if (list.length === 0) return item;
  /** @type {Record<string, any>} */
  const out = {};
  for (const key of list) {
    if (Object.hasOwn(item, key)) out[key] = item[key];
  }
  return /** @type {Partial<T>} */ (out);
}

function projectAdoption(report, metrics) {
  if (!metrics || !report.metrics) return report;
  const { patterns, ...summary } = report;
  return { ...summary, metrics: projectFields(report.metrics, [...metrics]) };
}

/**
 * Compare the exogenous input tapes after each run's adoption audit has
 * established complete blocks and within-run matching.
 * @param {Array<any>} left
 * @param {Array<any>} right
 * @param {number[]} seeds
 */
export function requireMatchingAdoptionInputs(left, right, seeds) {
  for (const seed of seeds) {
    const a = left.find(row => row.seed === seed);
    const b = right.find(row => row.seed === seed);
    if (!a || !b || typeof a.state?.evidence !== "string" || typeof b.state?.evidence !== "string")
      throw validationStudyError(`Missing adoption input evidence for seed ${seed}.`);
    const inputsA = JSON.parse(a.state.evidence).inputs;
    const inputsB = JSON.parse(b.state.evidence).inputs;
    if (!isObject(inputsA) || !isObject(inputsB) || !isDeepStrictEqual(inputsA, inputsB))
      throw validationStudyError(`Cannot compare unmatched adoption inputs for seed ${seed}.`);
    const population = rows => {
      const profiles = {};
      for (const row of rows.filter(row => row.seed === seed)) {
        const people = JSON.parse(row.state.evidence).population;
        if (!isObject(people)) throw validationStudyError(`Missing adoption population for seed ${seed}.`);
        for (const [id, person] of Object.entries(people)) {
          if (!isObject(person)) throw validationStudyError(`Invalid adoption population for seed ${seed}.`);
          const { interactionStrategy, calendar, testingParticipation, ...attributes } = person;
          if (Object.hasOwn(profiles, id) && !isDeepStrictEqual(profiles[id], attributes))
            throw validationStudyError(`Unmatched adoption population within seed ${seed}.`);
          profiles[id] = attributes;
        }
      }
      return profiles;
    };
    if (!isDeepStrictEqual(population(left), population(right)))
      throw validationStudyError(`Cannot compare unmatched adoption populations for seed ${seed}.`);
  }
}

const ALLOWED_BUDGET_KEYS = new Set([
  "budgetSeconds",
  "maxTrials",
  "maxWorkers",
  "maxIterations",
  "researchBudget",
  "maxInferenceCalls",
  "maxAiCredits",
]);

/**
 * Validate runtime `options.budget` fields without rejecting runs whose planned trials
 * exceed `maxTrials` or `maxIterations` (runtime budgets pause execution at checkpoints).
 * @param {unknown} budget
 */
function validateRuntimeBudgetOptions(budget) {
  if (budget === undefined || budget === null) return;
  if (typeof budget !== "object" || Array.isArray(budget)) {
    throw validationStudyError("Runtime `budget` must be an object.");
  }
  for (const [bKey, bVal] of Object.entries(budget)) {
    if (bVal === undefined || bVal === null) continue;
    if (!ALLOWED_BUDGET_KEYS.has(bKey)) {
      throw validationStudyError(`Unknown budget field "${bKey}".`);
    }
    if (typeof bVal !== "number" || !Number.isFinite(bVal) || bVal < 0) {
      throw validationStudyError(`Budget "${bKey}" must be a non-negative finite number.`);
    }
    if ((bKey === "maxTrials" || bKey === "maxWorkers" || bKey === "maxIterations") && (!Number.isInteger(bVal) || bVal < 1)) {
      throw validationStudyError(`Budget "${bKey}" must be a positive integer.`);
    }
  }
}

/**
 * Strip volatile timestamp fields before comparing deterministic reduction outputs.
 * @param {any} value
 */
function stripGeneratedAt(value) {
  if (!value || typeof value !== "object") return value;
  const { generatedAt: _generatedAt, ...rest } = value;
  return rest;
}

/**
 * Extract ordered trial payloads (`0 .. totalTrials - 1`) from verified checkpoints.
 * @param {Record<string, any>} rec
 * @returns {Array<{ arm: string, seed: number | string, config?: Record<string, any>, position?: { step: number, time?: number }, state: Record<string, any> }>}
 */
function getOrderedCheckpointTrials(rec) {
  if (!rec?.manifest || !(rec.checkpoints instanceof Map)) {
    return Array.isArray(rec?.trials) ? rec.trials : [];
  }
  const total = rec.manifest.design?.totalTrials ?? rec.manifest.trialsPlan?.length ?? 0;
  const ordered = [];
  for (let i = 0; i < total; i++) {
    const cp = rec.checkpoints.get(i);
    if (cp?.trial) ordered.push(cp.trial);
  }
  return ordered;
}

/**
 * Keep only explicitly reported study limitations; an omitted or empty list is not
 * evidence that a study has no limitations.
 * @param {Array<[string, Record<string, any> | null | undefined]>} entries
 */
function studyLimitationsForComparison(entries) {
  const byRun = {};
  for (const [runId, summary] of entries) {
    if (Array.isArray(summary?.limitations) && summary.limitations.length > 0) {
      byRun[runId] = summary.limitations;
    }
  }
  return Object.keys(byRun).length > 0 ? byRun : undefined;
}

/**
 * Report only limitations explicitly scoped to this measurement in each run.
 * @param {Array<[string, Record<string, any> | null | undefined]>} entries
 * @param {string} metricName
 */
function measurementLimitationsForComparison(entries, metricName) {
  const byRun = {};
  for (const [runId, summary] of entries) {
    const metric = summary?.metrics?.find((/** @type {any} */ item) => item.name === metricName);
    if (Array.isArray(metric?.limitations) && metric.limitations.length > 0) {
      byRun[runId] = metric.limitations;
    }
  }
  return Object.keys(byRun).length > 0 ? byRun : undefined;
}

/**
 * Recompute `reduceStudyResults` directly from `rec.manifest` + verified `rec.checkpoints`
 * so tampered `results.json` files on disk never corrupt `results()`, `compare()`, or `verify()`.
 * @param {Record<string, any>} rec
 * @param {{ preserveLegacyOutcomeSemantics?: boolean }} [options]
 */
export function recomputeResultsFromRecord(rec, options = {}) {
  if (!rec || rec.historical) return rec?.results ?? null;
  if (!rec.manifest || !(rec.checkpoints instanceof Map) || rec.checkpoints.size === 0) {
    return rec.results ?? null;
  }
  const orderedTrials = getOrderedCheckpointTrials(rec);
  const graphVersion = rec.manifest.studyMetadata?.metricDependencyGraphVersion;
  const preserveLegacyOutcomeSemantics = options.preserveLegacyOutcomeSemantics ??
    (graphVersion === undefined || graphVersion < 2);
  const recordedMetrics = rec.manifest.studyMetadata?.metricsMeta ?? [];
  const metricsMeta = graphVersion === METRIC_DEPENDENCY_GRAPH_VERSION || preserveLegacyOutcomeSemantics ||
    (graphVersion === 2 && options.preserveLegacyOutcomeSemantics === undefined)
    ? recordedMetrics
    : recordedMetrics.map((/** @type {any} */ metric) => ({ ...metric, dependencyGraphStatus: "unknown" }));
  const fresh = reduceStudyResults({
    studyId: rec.manifest.studyId ?? rec.state?.studyId,
    templateId: rec.manifest.templateId ?? rec.state?.templateId,
    title: rec.manifest.title ?? rec.state?.studyId,
    question: rec.manifest.protocol?.question ?? "",
    interpretation: rec.manifest.studyMetadata?.interpretation ?? null,
    odd: rec.manifest.studyMetadata?.oddFile ?? null,
    measurementVersion: rec.manifest.protocol?.measurementVersion ?? null,
    metricDependencyGraphVersion: graphVersion,
    executionStatus: rec.state?.status ?? "completed",
    armNames: Object.keys(rec.manifest.design?.arms ?? {}),
    seeds: rec.manifest.design?.seeds ?? [],
    referenceArm: rec.manifest.protocol?.referenceArm ?? "reference",
    metricsMeta,
    limitations: rec.manifest.studyMetadata?.limitations ?? [],
    limitationDeclarationsKnown: rec.manifest.studyMetadata?.limitationDeclarationsKnown,
    preserveLegacyOutcomeSemantics,
    factorial: rec.manifest.studyMetadata?.factorial ?? null,
    trials: orderedTrials,
  });
  if (
    rec.results?.generatedAt !== undefined &&
    isDeepStrictEqual(stripGeneratedAt(rec.results), stripGeneratedAt(fresh))
  ) {
    return /** @type {typeof fresh & { generatedAt?: string }} */ ({
      ...fresh,
      generatedAt: rec.results.generatedAt,
    });
  }
  return fresh;
}

/**
 * Keep the outcome written by a historical run distinct from a current graph-qualified replay.
 * The recorded value is read only from the saved results artifact; missing values stay unknown.
 * @param {Record<string, any>} rec
 * @param {Record<string, any>} summary
 */
function addPreV2OutcomeContext(rec, summary) {
  if (!summary) return summary;
  const graphVersion = rec.manifest?.studyMetadata?.metricDependencyGraphVersion;
  if (rec.historical || (graphVersion !== undefined &&
      graphVersion >= METRIC_DEPENDENCY_GRAPH_VERSION)) return summary;

  const savedOutcome = rec.onDiskResults?.scientificOutcome;
  const recordedScientificOutcome = savedOutcome && typeof savedOutcome === "object" &&
    typeof savedOutcome.decision === "string" ? savedOutcome : null;
  const hasVerifiedCheckpoints = rec.checkpoints instanceof Map && rec.checkpoints.size > 0;
  const qualified = hasVerifiedCheckpoints
    ? recomputeResultsFromRecord(rec, { preserveLegacyOutcomeSemantics: false })
    : null;
  return {
    ...summary,
    ...(!recordedScientificOutcome && {
      scientificOutcome: {
        decision: "abstain",
        reason: "No scientific decision was present in the saved historical results artifact; the recorded historical outcome is unknown.",
        primaryMetric: null,
        referenceArm: summary.referenceArm,
        bestCandidateArm: null,
        minPairedSeedsRequired: null,
        observedPairedSeeds: null,
        guardrailViolations: [],
      },
    }),
    recordedScientificOutcome,
    recordedOutcomeStatus: recordedScientificOutcome ? "recorded" : "unknown",
    recordedOutcomeMatchesReplay: recordedScientificOutcome && hasVerifiedCheckpoints
      ? isDeepStrictEqual(
        stripGeneratedAt(recordedScientificOutcome),
        stripGeneratedAt(summary.scientificOutcome),
      )
      : null,
    completenessQualifiedOutcome: qualified?.scientificOutcome ?? null,
  };
}

function matchesTemplateArms(templateId, arms, defaults) {
  // Studies pins the contribution; the portable recipe resolves that same default at runtime.
  const definition = templateId === "going-viral" && JSON.stringify(games.contributes.find(c => c.id === templateId));
  return Object.entries(arms).every(([name, config]) => {
    if (!Object.hasOwn(defaults, name)) return false;
    const expected = definition && config.definition !== undefined ? { definition, ...defaults[name] } : defaults[name];
    return isDeepStrictEqual(config, expected);
  });
}

/**
 * Check whether every arm in `manifest.design.arms` matches a built-in arm config in `public/cracktro/studies/<templateId>.json`.
 * @param {Record<string, any>} manifest
 * @param {string} [repoRoot]
 */
export function manifestHasCustomArmConfigs(manifest, repoRoot = DEFAULT_REPO_ROOT) {
  const templateId = manifest.templateId ?? manifest.studyId;
  const designArms = manifest.design?.arms ?? {};
  try {
    const recipePath = join(repoRoot, "public/cracktro/studies", `${templateId}.json`);
    if (!existsSync(recipePath)) return true;
    const recipe = JSON.parse(readFileSync(recipePath, "utf8"));
    if (!recipe?.arms || typeof recipe.arms !== "object") return true;
    return !matchesTemplateArms(templateId, designArms, recipe.arms);
  } catch {
    return true;
  }
}

/**
 * Build a browser-portable study spec (`public/studies.js` `resolveStudy`-compatible) from a run manifest.
 * Preserves custom arm config objects (`spec.arms = structuredClone(manifest.design.arms)`) when parameter
 * or arm overrides differ from template defaults!
 * @param {Record<string, any>} manifest
 * @param {string} repoRoot
 */
export function buildPortableSpecFromManifest(manifest, repoRoot = DEFAULT_REPO_ROOT) {
  const templateId = manifest.templateId ?? manifest.studyId;
  const version = versionedStudy(templateId)
    ? { measurementVersion: manifest.protocol?.measurementVersion ?? 1 } : {};
  const armNames = Object.keys(manifest.design?.arms ?? {});
  const seeds = manifest.design?.seeds ?? [];
  const steps = manifest.design?.steps;
  let recipe = null;
  try {
    const recipePath = join(repoRoot, "public/cracktro/studies", `${templateId}.json`);
    if (existsSync(recipePath)) recipe = JSON.parse(readFileSync(recipePath, "utf8"));
  } catch {}

  const templateArmNames = recipe?.arms ? Object.keys(recipe.arms) : [];
  const hasCustomArmConfigs = manifestHasCustomArmConfigs(manifest, repoRoot);
  const sameSeeds = recipe ? isDeepStrictEqual(seeds, recipe.seeds) : false;
  const sameSteps = recipe ? steps === recipe.steps : false;
  const sameArms = recipe ? isDeepStrictEqual(armNames, templateArmNames) : false;

  if (manifest.studyId === templateId && !hasCustomArmConfigs && sameSeeds && sameSteps && sameArms) {
    return { id: templateId, ...version };
  }

  const safeCustomId = catalog.has(manifest.studyId)
    ? `${String(templateId).slice(0, 43)}-run`
    : manifest.studyId;

  return {
    id: safeCustomId,
    template: templateId,
    ...(manifest.protocol?.gameplay?.family && { family: manifest.protocol.gameplay.family }),
    ...version,
    seeds: [...seeds],
    steps,
    arms: hasCustomArmConfigs ? structuredClone(manifest.design.arms) : armNames,
  };
}

const SCRIPT_ONLY_HISTORICAL_SELECTORS = new Set([
  "security-campaigns",
  "campaign-portfolio",
  "centralization-dividend",
  "npc-skills",
  "cost-of-automation",
  "monday-morning",
  "endless-pull-request",
  "fragile-ecosystem",
  "npc-cognition",
  "aiTrust",
  "enterprise-aw",
]);

/**
 * Load raw Format v1 historical JSON from `legacy-archive.mjs` or `<repoRoot>/spec/experiments/<id>.json`.
 * @param {string} id
 * @param {string} repoRoot
 * @returns {Promise<{ cleanId: string, raw: Record<string, any> } | null>}
 */
async function loadHistoricalRaw(id, repoRoot) {
  const cleanId = String(id).replace(/\.json$/, "").trim();
  if (!/^[a-z0-9][a-z0-9-]{0,95}$/i.test(cleanId)) return null;

  if (resolve(repoRoot) === resolve(DEFAULT_REPO_ROOT)) {
    try {
      const legacyMod = await import("./legacy-archive.mjs");
      if (typeof legacyMod.loadArchiveRecord === "function") {
        const raw = legacyMod.loadArchiveRecord(cleanId);
        if (raw) return { cleanId, raw };
      }
    } catch {
      // Non-date-prefixed ID or missing file; check direct path fallback below
    }
  }

  const expPath = join(repoRoot, "spec/experiments", `${cleanId}.json`);
  if (!existsSync(expPath)) return null;
  const raw = JSON.parse(readFileSync(expPath, "utf8"));
  return { cleanId, raw };
}

/**
 * Attempt to load and normalize a historical experiment record from `spec/experiments/<id>.json`.
 * @param {string} id
 * @param {string} repoRoot
 */
async function loadHistoricalExperimentRecord(id, repoRoot) {
  const loaded = await loadHistoricalRaw(id, repoRoot);
  if (!loaded) return null;
  let unpacked = null;
  try {
    const legacyMod = await import("./legacy-archive.mjs");
    if (typeof legacyMod.unpackArchiveRecord === "function") {
      unpacked = legacyMod.unpackArchiveRecord(loaded.raw);
    }
  } catch {
    // Allow minimal synthetic test fixtures in custom repoRoot without full v1 commit metadata
  }
  return normalizeHistoricalToRecord(loaded.cleanId, loaded.raw, unpacked);
}

/**
 * Normalize a `spec/experiments/<id>.json` Format v1 record into virtual trials, descriptive
 * arm summaries, true per-arm `references` contrasts, and a scientific `abstain` outcome.
 * @param {string} id
 * @param {Record<string, any>} raw
 * @param {Record<string, Array<{ seed: string, metrics: Record<string, number | null> }>> | null} [unpacked]
 */
function normalizeHistoricalToRecord(id, raw, unpacked = null) {
  if (raw.results && raw.trials) return raw;
  const measurements = raw.measurements ?? {};
  const armNames = Object.keys(measurements);
  const seeds = Array.isArray(raw.seeds) ? raw.seeds : [];
  const firstArmObj = armNames.length ? (measurements[armNames[0]] ?? {}) : {};
  const metricNames = Object.keys(firstArmObj).filter(k => Array.isArray(firstArmObj[k]));
  const metricsMeta = buildMetricsMetadata({ id: raw.id ?? id, metrics: metricNames });

  const trials = [];
  for (const arm of armNames) {
    const unpackedRows = unpacked?.[arm] ?? null;
    const armMetrics = measurements[arm] ?? {};
    const rowCount = unpackedRows
      ? unpackedRows.length
      : (seeds.length || (metricNames.length ? (armMetrics[metricNames[0]]?.length ?? 0) : 0));
    for (let i = 0; i < rowCount; i++) {
      const seed = unpackedRows ? unpackedRows[i].seed : (seeds[i] ?? i);
      /** @type {Record<string, any>} */
      const state = {};
      for (const m of metricNames) {
        const val = unpackedRows ? unpackedRows[i].metrics[m] : armMetrics[m]?.[i];
        if (typeof val === "number" || val === null) state[m] = val;
      }
      trials.push({
        arm,
        seed,
        config: raw.policies?.[arm] ?? {},
        position: { step: raw.steps ?? 1, time: raw.steps ?? 1 },
        state,
      });
    }
  }

  const referenceArm = raw.reference && armNames.includes(raw.reference)
    ? raw.reference
    : (armNames[0] ?? "reference");

  const baseReduced = reduceStudyResults({
    studyId: raw.id ?? id,
    templateId: raw.id ?? id,
    title: raw.id ?? id,
    question: raw.question ?? "",
    interpretation: raw.finding ?? null,
    odd: null,
    measurementVersion: raw.version ?? 1,
    executionStatus: "completed",
    armNames,
    seeds,
    referenceArm,
    metricsMeta,
    trials,
  });

  // Build true per-arm paired comparisons honoring `raw.references` (e.g. rollout-policy rush-narrow vs rush-immediate)
  const entryLike = { id: raw.id ?? id, metrics: metricsMeta.map(m => m.name) };
  /** @type {Record<string, Record<string, Map<string, number | null>>>} */
  const seriesByArmMetric = {};
  for (const arm of armNames) {
    const samples = trials.filter(r => r.arm === arm);
    seriesByArmMetric[arm] = {};
    for (const meta of metricsMeta) {
      seriesByArmMetric[arm][meta.name] = extractMetricSeries(entryLike, samples, meta).bySeed;
    }
  }

  const hasReferencesMap = Boolean(raw.references && typeof raw.references === "object" && !Array.isArray(raw.references));
  const comparisons = [];
  for (const arm of armNames) {
    const isRollout = raw.policies?.[arm]?.experiment === "rollout-policy";
    const hasExplicitRef = hasReferencesMap && Object.hasOwn(raw.references, arm);
    const refArmForArm = hasExplicitRef
      ? raw.references[arm]
      : isRollout
        ? arm
        : referenceArm;
    if (!refArmForArm || refArmForArm === arm || !armNames.includes(refArmForArm)) continue;

    // Skip cross-cohort baselines when `raw.references` omits secondary baseline arms
    if (!hasExplicitRef && raw.policies?.[arm] && raw.policies?.[refArmForArm]) {
      const polA = raw.policies[arm];
      const polR = raw.policies[refArmForArm];
      if (polA.inputs && polR.inputs && !isDeepStrictEqual(polA.inputs, polR.inputs)) continue;
      if (polA.profile !== undefined && polR.profile !== undefined &&
          (polA.profile !== polR.profile || polA.runnerSlots !== polR.runnerSlots)) continue;
      const prefixA = /^(deadline|compute)-/.exec(arm)?.[1] ?? null;
      const prefixR = /^(deadline|compute)-/.exec(refArmForArm)?.[1] ?? null;
      if (prefixA && prefixR && prefixA !== prefixR) continue;
    }

    /** @type {Record<string, any>} */
    const mComp = {};
    for (const meta of metricsMeta) {
      const refMap = seriesByArmMetric[refArmForArm]?.[meta.name] ?? new Map();
      const candMap = seriesByArmMetric[arm]?.[meta.name] ?? new Map();
      mComp[meta.name] = compareMetricSeries(refMap, candMap, meta, {
        seedKey: `cmp:${raw.id ?? id}:${refArmForArm}:${arm}:${meta.name}`,
      });
    }
    comparisons.push({
      referenceArm: refArmForArm,
      candidateArm: arm,
      metrics: mComp,
    });
  }

  const distinctRefArms = [...new Set(comparisons.map(c => c.referenceArm))];
  const primaryMeta = metricsMeta.find(m => m.role === "primary" && m.direction !== "neutral")
    ?? metricsMeta.find(m => m.direction !== "neutral" && m.role !== "cost")
    ?? metricsMeta.find(m => m.direction !== "neutral")
    ?? metricsMeta[0]
    ?? null;
  const maxObservedPairs = primaryMeta && comparisons.length > 0
    ? Math.max(0, ...comparisons.map(c => c.metrics[primaryMeta.name]?.nPairs ?? 0))
    : seeds.length;

  const abstainReason = distinctRefArms.length > 1
    ? `Historical Format v1 archive "${raw.id ?? id}" evaluates multiple paired baselines (${distinctRefArms.join(", ")}); descriptive per-arm contrasts and original findings are preserved without fabricating a single-reference automated claim.`
    : `Historical Format v1 archive "${raw.id ?? id}"${raw.commit ? ` (recorded at commit ${raw.commit.slice(0, 10)})` : ""} predates frozen catalog study protocol parity; descriptive arm summaries, paired contrasts, and original finding are preserved without automated claim promotion.`;

  const results = {
    ...baseReduced,
    comparisons,
    references: raw.references ?? null,
    finding: raw.finding ?? null,
    findings: raw.findings ?? null,
    scientificOutcome: {
      decision: /** @type {import("./semantics.mjs").ScientificDecision} */ ("abstain"),
      reason: abstainReason,
      confidenceLevel: 0.95,
      primaryMetric: primaryMeta?.name ?? null,
      referenceArm,
      bestCandidateArm: null,
      minPairedSeedsRequired: 4,
      observedPairedSeeds: maxObservedPairs,
      guardrailViolations: [],
    },
  };

  return {
    runId: raw.id ?? id,
    historical: true,
    source: "spec/experiments",
    commit: raw.commit ?? null,
    node: raw.node ?? null,
    references: raw.references ?? null,
    finding: raw.finding ?? null,
    findings: raw.findings ?? null,
    state: {
      runId: raw.id ?? id,
      studyId: raw.id ?? id,
      status: "completed",
      historical: true,
      progress: {
        totalTrials: trials.length,
        completedTrials: trials.length,
        failedTrials: 0,
        activeTrials: 0,
        percent: 100,
      },
      budget: null,
    },
    trials,
    results,
  };
}

/**
 * Locate a catalog study worker whose `arms` map `panel === archiveId`, if one exists.
 * @param {string} archiveId
 * @param {string} repoRoot
 */
function findCatalogPanelMapping(archiveId, repoRoot) {
  for (const entry of catalog.values()) {
    try {
      const recipePath = join(repoRoot, "public/cracktro/studies", `${entry.id}.json`);
      if (!existsSync(recipePath)) continue;
      const recipe = JSON.parse(readFileSync(recipePath, "utf8"));
      /** @type {Record<string, { arm: string, config: Record<string, any> }>} */
      const policyMap = {};
      for (const [armName, cfg] of Object.entries(recipe.arms ?? {})) {
        if (cfg && typeof cfg === "object" && cfg.panel === archiveId) {
          policyMap[cfg.policy ?? armName] = { arm: armName, config: cfg };
        }
      }
      if (Object.keys(policyMap).length > 0) {
        return { templateId: entry.id, model: recipe.model, steps: recipe.steps ?? 1, policyMap };
      }
    } catch {}
  }
  return null;
}

/**
 * Determine whether a Format v1 historical selector maps to a current catalog / engine simulator.
 * @param {string} archiveId
 * @param {Record<string, any>} raw
 * @param {string} repoRoot
 */
function resolveHistoricalReplayAdapter(archiveId, raw, repoRoot) {
  const panelMapping = findCatalogPanelMapping(archiveId, repoRoot);
  if (panelMapping) {
    return { kind: /** @type {const} */ ("panel-worker"), templateId: panelMapping.templateId, panelMapping };
  }
  const refArm = raw.reference && raw.policies?.[raw.reference]
    ? raw.reference
    : Object.keys(raw.policies ?? {})[0];
  const selector = raw.policies?.[refArm]?.experiment ?? "playbook-study";
  if (SCRIPT_ONLY_HISTORICAL_SELECTORS.has(selector)) {
    return null;
  }
  const catalogFamily = selector === "flow"
    ? "developer-flow"
    : selector === "live" || selector === "scheduled"
      ? "change-bursts"
      : selector === "quality"
        ? "quality-path"
        : catalog.has(selector)
          ? selector
          : "playbook-policies";
  return { kind: /** @type {const} */ ("archive-simulator"), templateId: catalogFamily, selector };
}

const STATIC_MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".woff2": "font/woff2",
};

/**
 * Start a lightweight local preview HTTP server rooted at `<repoRoot>/public`,
 * optionally mounting `/preview.json` and `/.repotown/studies`.
 * @param {string} publicRoot
 * @param {number} [port]
 * @param {{ studiesHttp?: { endpoint: string, token: string, handle: (req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse) => Promise<unknown> | unknown } | null }} [opts]
 * @returns {Promise<{ server: import("node:http").Server, port: number }>}
 */
function startPreviewServer(publicRoot, port = 0, opts = {}) {
  const studiesHttp = opts.studiesHttp ?? null;
  const server = createServer(async (req, res) => {
    const hostHeader = String(req.headers.host ?? "");
    if (hostHeader && !/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(hostHeader)) {
      res.writeHead(403, { "content-type": "text/plain; charset=utf-8" }).end("Loopback Host required.");
      return;
    }

    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url ?? "/", "http://127.0.0.1").pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }

    if (
      studiesHttp &&
      (pathname === studiesHttp.endpoint || pathname.startsWith(`${studiesHttp.endpoint}/`))
    ) {
      await studiesHttp.handle(req, res);
      return;
    }

    if (pathname === "/preview.json") {
      if (req.method !== "GET" && req.method !== "HEAD") {
        res.setHeader("Allow", "GET, HEAD");
        res.writeHead(405).end();
        return;
      }
      const previewPayload = JSON.stringify({
        mode: "local",
        meta: studiesHttp ? { "repotown-studies": studiesHttp.endpoint } : {},
      });
      res.writeHead(200, {
        "content-type": STATIC_MIME[".json"],
        "content-length": Buffer.byteLength(previewPayload),
        "cache-control": "no-store",
      });
      res.end(req.method === "HEAD" ? undefined : previewPayload);
      return;
    }

    if (pathname.endsWith("/")) pathname += "index.html";
    const file = normalize(join(publicRoot, pathname));
    const rel = relative(publicRoot, file);
    if (isAbsolute(rel) || rel === ".." || rel.startsWith(`..${sep}`) || !existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    try {
      const ext = extname(file);
      res.writeHead(200, { "content-type": STATIC_MIME[/** @type {keyof typeof STATIC_MIME} */ (ext)] || "application/octet-stream" });
      res.end(readFileSync(file));
    } catch {
      res.writeHead(404).end();
    }
  });

  return new Promise((resolveServer, rejectServer) => {
    server.once("error", rejectServer);
    server.listen(port, "127.0.0.1", () => {
      const addr = server.address();
      const boundPort = typeof addr === "object" && addr ? addr.port : port;
      resolveServer({ server, port: boundPort });
    });
  });
}

/**
 * Create the canonical RepoTown Studies service.
 * @param {{
 *   cwd?: string,
 *   repoRoot?: string,
 *   env?: Record<string, string | undefined>,
 *   allowExternalFiles?: boolean,
 *   trialRunner?: typeof executeTrialInWorker
 * }} [config]
 */
export function createStudiesService(config = {}) {
  const cwd = resolve(config.cwd ?? process.cwd());
  const repoRoot = resolve(config.repoRoot ?? config.env?.REPOTOWN_ROOT ?? process.env.REPOTOWN_ROOT ?? DEFAULT_REPO_ROOT);
  const env = config.env ?? process.env;
  const allowExternalFiles = config.allowExternalFiles !== false;
  const trialRunner = config.trialRunner ?? executeTrialInWorker;

  const store = createRunsStore({ cwd, repoRoot, env, trialRunner });

  const baseContext = { cwd, repoRoot, env, allowExternalFiles };

  /**
   * List built-in and local studies with optional filtering, pagination, and field projection.
   * @param {{
   *   source?: "all" | "builtin" | "local",
   *   includeLocal?: boolean,
   *   query?: string,
   *   parameterQuery?: string,
   *   details?: boolean,
   *   limit?: number,
   *   offset?: number,
   *   fields?: string[] | string
   * }} [options]
   */
  async function list(options = {}) {
    let all = await listStudyCatalog({
      cwd,
      repoRoot,
      env,
      source: options.source,
      includeLocal: options.includeLocal,
      query: options.query,
    });
    const parameterQuery = options.parameterQuery?.trim().toLowerCase();
    if (options.parameterQuery !== undefined && !parameterQuery) {
      throw validationStudyError("Parameter search requires a non-empty `parameterQuery` string.");
    }
    const definitions = new Map();
    if (parameterQuery) {
      const matches = [];
      for (const item of all) {
        const catalogInput = localCatalogInput(item);
        const definition = catalogInput
          ? await describeCatalogInput(item.id, catalogInput)
          : await describe(item.id);
        const parameters = definition.parameters.items.filter(parameter =>
          [parameter.name, parameter.label, parameter.description]
            .some(value => String(value ?? "").toLowerCase().includes(parameterQuery)));
        if (!parameters.length) continue;
        const match = { ...item, parameterMatches: { model: definition.model, items: parameters } };
        definitions.set(match, definition);
        matches.push(match);
      }
      all = matches;
    }
    const offset = Math.max(0, Number(options.offset ?? 0) || 0);
    const limit = Math.max(1, Math.min(200, Number(options.limit ?? 100) || 100));
    const page = all.slice(offset, offset + limit);
    const includeDefinition = options.details && Object.hasOwn(projectFields({ definition: true }, options.fields), "definition");
    const slice = await Promise.all(page.map(async item => {
      if (!includeDefinition) return projectFields(item, options.fields);
      const catalogInput = localCatalogInput(item);
      const definition = definitions.get(item) ?? (catalogInput
        ? await describeCatalogInput(item.id, catalogInput)
        : await describe(item.id));
      return projectFields({ ...item, definition }, options.fields);
    }));
    return {
      studies: slice,
      total: all.length,
      limit,
      offset,
    };
  }

  /**
   * Keyword search across studies.
   * @param {{ query: string, parameters?: boolean, details?: boolean, limit?: number, offset?: number, fields?: string[] | string }} options
   */
  async function search(options) {
    const query = String(options?.query ?? "").trim();
    if (!query) {
      throw validationStudyError("Search requires a non-empty `query` string.");
    }
    const res = await list({
      ...(options.parameters ? { parameterQuery: query } : { query }),
      details: options.details,
      limit: options.limit ?? 50,
      offset: options.offset ?? 0,
      fields: options.fields,
    });
    return {
      query,
      ...res,
    };
  }

  /**
   * Return the complete unified study definition for a built-in, local, inline, or historical study.
   * @param {string | Record<string, any>} idOrSpec
   */
  async function describe(idOrSpec) {
    try {
      const check = await validateAndResolveStudy(idOrSpec, baseContext);
      if (!check.valid || !check.resolved) {
        throw validationStudyError(check.errors.map(e => `${e.path}: ${e.message}`).join("; "), check.errors);
      }
      return check.resolved.definition;
    } catch (err) {
      if (typeof idOrSpec === "string" && err instanceof StudyError && err.code === "ERR_NOT_FOUND") {
        const hist = await loadHistoricalExperimentRecord(idOrSpec, repoRoot);
        if (hist) {
          return {
            id: hist.runId,
            template: hist.runId,
            source: "historical-archive",
            version: 1,
            title: hist.runId,
            question: hist.results.question,
            interpretation: hist.finding,
            arms: {
              referenceArm: hist.results.referenceArm,
              names: hist.results.armNames,
              count: hist.results.armNames.length,
            },
            design: {
              steps: 1,
              seeds: hist.results.seeds,
              totalTrials: hist.trials.length,
            },
            metrics: { items: hist.results.metrics },
            provenance: { commit: hist.commit, node: hist.node },
          };
        }
      }
      throw err;
    }
  }

  /**
   * Resolve the exact local catalog entry rather than re-resolving its displayed ID.
   * @param {string} id
   * @param {NonNullable<ReturnType<typeof localCatalogInput>>} catalogInput
   */
  async function describeCatalogInput(id, catalogInput) {
    const check = await validateAndResolveStudy(id, { ...baseContext, catalogInput });
    if (!check.valid || !check.resolved) {
      throw validationStudyError(check.errors.map(e => `${e.path}: ${e.message}`).join("; "), check.errors);
    }
    return check.resolved.definition;
  }

  /**
   * Return the Draft 2020-12 JSON Schema for creating/configuring/running a study variant.
   * @param {string | Record<string, any>} idOrSpec
   */
  async function schema(idOrSpec) {
    return buildStudyJsonSchema(idOrSpec, baseContext);
  }

  /**
   * Declarative capabilities registry for CLI, MCP, and Clover discovery.
   */
  function capabilities() {
    const engineBuilt = existsSync(join(repoRoot, "public/engine/city.js")) &&
      existsSync(join(repoRoot, "public/engine/modules/index.js"));
    return {
      version: "1.0.0",
      coreOperations: [
        "list", "search", "describe", "schema", "capabilities",
        "create", "validate", "register", "plan", "estimate",
        "importWorkload",
        "run", "runs", "status", "events", "logs",
        "cancel", "resume", "retry",
        "results", "metrics", "compare", "explain", "diagnose",
        "artifacts", "replay", "verify", "export", "share", "open", "workshop",
      ],
      advancedOperations: ADVANCED_OPERATIONS,
      executionModes: ["sync", "background", "browser-worker"],
      lifecycleStates: [...RUN_LIFECYCLE_STATES],
      scientificDecisions: [
        "supported",
        "rejected",
        "inconclusive",
        "insufficient-evidence",
        "abstain",
      ],
      eventTypes: [...STUDY_EVENT_TYPES],
      limits: {
        maxSeedsPerStudy: 64,
        maxTrialsPerStudy: 128,
        minPairedSeedsForClaim: 4,
        mcpDefaultBackgroundThresholdTrials: 8,
      },
      environment: {
        nodeVersion: process.version,
        platform: process.platform,
        arch: process.arch,
        availableParallelism: availableParallelism(),
        engineBuilt,
        builtinStudiesCount: catalog.size,
        otelConfigured: Boolean(env.REPOTOWN_STUDY_OTEL_ENDPOINT?.trim()),
        otelSeparatedFromCityTelemetry: true,
      },
    };
  }

  /**
   * Author and validate a study variant definition.
   * @param {Parameters<typeof createStudyVariant>[0]} input
   */
  async function create(input) {
    return createStudyVariant(input, baseContext);
  }

  /**
   * Validate a study spec object, file, or ID without executing trials.
   * @param {string | Record<string, any>} specOrFile
   */
  async function validate(specOrFile) {
    const check = await validateAndResolveStudy(specOrFile, baseContext);
    return {
      valid: check.valid,
      errors: check.errors,
      warnings: check.warnings,
      normalized: check.normalized,
    };
  }

  /**
   * Import opt-in workload data and create a validated actions-capacity study variant.
   * @param {{
   *   id: string,
   *   sources: Array<{ jsonl: string, sourceRevision: string, scenario?: Record<string, any> }>,
   *   filters?: { from?: string, until?: string, multiJobOnly?: boolean },
   *   capacities?: number[],
   *   horizonSeconds?: number,
   *   includeBaseline?: boolean
   * }} input
   */
  async function importWorkload(input) {
    const { createWorkloadStudy } = await import("./workload.mjs");
    const spec = createWorkloadStudy(input);
    const check = await validate(spec);
    if (!check.valid) {
      throw validationStudyError(
        `Imported workload study failed validation: ${check.errors.map((e) => `${e.path}: ${e.message}`).join("; ")}`,
        check.errors,
      );
    }
    return { spec: check.normalized ?? spec };
  }

  /**
   * Register a validated study variant in `<cwd>/.repotown/studies/<id>.json` (`wx`).
   * @param {string | Record<string, any>} specOrFile
   */
  async function register(specOrFile) {
    return registerStudySpec(specOrFile, baseContext);
  }

  /**
   * Compute pre-execution plan & resource budget analysis for `idOrSpec`.
   * @param {string | Record<string, any>} idOrSpec
   * @param {{
   *   jobs?: number,
   *   seed?: number,
   *   seeds?: number[],
   *   steps?: number,
   *   arms?: string[] | Record<string, Record<string, any>>,
   *   parameters?: Record<string, any>,
   *   budget?: Record<string, any>,
   *   fidelitySelection?: Record<string, any>
   * }} [options]
   * @returns {Promise<ReturnType<typeof buildStudyExecutionPlan> & { fidelitySelection?: ReturnType<typeof assessFidelitySelection> }>}
   */
  async function plan(idOrSpec, options = {}) {
    validateRuntimeBudgetOptions(options.budget);
    const check = await validateAndResolveStudy(idOrSpec, {
      ...baseContext,
      overrides: {
        seed: options.seed,
        seeds: options.seeds,
        steps: options.steps,
        arms: options.arms,
        parameters: options.parameters,
        budget: options.budget,
      },
    });
    if (!check.valid || !check.resolved) {
      throw validationStudyError(check.errors.map(e => `${e.path}: ${e.message}`).join("; "), check.errors);
    }
    const historicalRuns = store.listRuns({ limit: 200 }).runs;
    const result = buildStudyExecutionPlan(check.resolved, {
      jobs: options.jobs,
      budget: options.budget,
      historicalRuns,
    });
    if (options.fidelitySelection !== undefined) {
      const request = options.fidelitySelection;
      if (!request || typeof request !== "object" || Array.isArray(request)) {
        throw validationStudyError("fidelitySelection must be an object.");
      }
      const allowed = Object.keys(FIDELITY_SELECTION_SCHEMA.properties);
      if (Object.keys(request).some(key => !allowed.includes(key))) {
        throw validationStudyError("fidelitySelection contains an unknown field.");
      }
      for (const key of ["question", "population", "intervention", "observationHorizon", "resolution", "accuracy"]) {
        if (typeof request[key] !== "string" || !request[key].trim()) {
          throw validationStudyError(`fidelitySelection.${key} must be a non-empty string.`);
        }
      }
      if (!Array.isArray(request.requiredOutcomes) || !request.requiredOutcomes.length ||
          request.requiredOutcomes.some(value => typeof value !== "string" || !value.trim())) {
        throw validationStudyError("fidelitySelection.requiredOutcomes must be a non-empty array of non-empty strings.");
      }
      const candidates = request.candidates === undefined ? [] : request.candidates;
      if (!Array.isArray(candidates) || candidates.length > 16 ||
          candidates.some(id => typeof id !== "string" || !/^[a-z0-9][a-z0-9-]{0,95}$/i.test(id)) ||
          new Set(candidates).size !== candidates.length) {
        throw validationStudyError("fidelitySelection.candidates must contain at most 16 distinct study IDs.");
      }
      const definitions = [check.resolved.definition];
      for (const id of candidates) {
        if (id === check.resolved.definition.id) continue;
        const candidate = await validateAndResolveStudy(id, baseContext);
        if (!candidate.valid || !candidate.resolved) {
          throw validationStudyError(candidate.errors.map(e => `${e.path}: ${e.message}`).join("; "), candidate.errors);
        }
        definitions.push(candidate.resolved.definition);
      }
      return { ...result, fidelitySelection: assessFidelitySelection(request, definitions) };
    }
    return result;
  }

  /**
   * Resource, runtime, memory, artifact, and cost-separation estimate for `idOrSpec`.
   * @param {string | Record<string, any>} idOrSpec
   * @param {Parameters<typeof plan>[1]} [options]
   */
  async function estimate(idOrSpec, options = {}) {
    const fullPlan = await plan(idOrSpec, options);
    return {
      studyId: fullPlan.studyId,
      templateId: fullPlan.templateId,
      ...(fullPlan.fidelityProfile ? { fidelityProfile: fullPlan.fidelityProfile } : {}),
      ...(fullPlan.fidelitySelection ? { fidelitySelection: fullPlan.fidelitySelection } : {}),
      ...(fullPlan.limitations?.length ? { limitations: fullPlan.limitations } : {}),
      totalTrials: fullPlan.trials.totalTrials,
      cachedMeasurements: fullPlan.trials.cachedMeasurements,
      uncachedTrials: fullPlan.trials.uncachedTrials,
      horizon: fullPlan.horizon,
      execution: fullPlan.execution,
      estimates: fullPlan.estimates,
      externalInference: fullPlan.externalInference,
      costSeparation: fullPlan.costSeparation,
      budgetCheck: fullPlan.budgetCheck,
      sequentialAllocationHint: fullPlan.sequentialAllocationHint,
    };
  }

  /**
   * Execute a study synchronously or in a detached background worker, persisting lifecycle state
   * under `<cwd>/.repotown/runs/<runId>/`.
   * @param {string | Record<string, any>} idOrSpec
   * @param {{
   *   jobs?: number,
   *   background?: boolean,
   *   seed?: number,
   *   seeds?: number[],
   *   steps?: number,
   *   arms?: string[] | Record<string, Record<string, any>>,
   *   parameters?: Record<string, any>,
   *   budget?: Record<string, any>,
   *   idempotencyKey?: string,
   *   correlationId?: string,
   *   trajectory?: boolean,
   *   signal?: AbortSignal,
   *   onEvent?: (event: import("./events.mjs").StudyEvent) => void
   * }} [options]
   */
  async function run(idOrSpec, options = {}) {
    validateRuntimeBudgetOptions(options.budget);
    const check = await validateAndResolveStudy(idOrSpec, {
      ...baseContext,
      overrides: {
        seed: options.seed,
        seeds: options.seeds,
        steps: options.steps,
        arms: options.arms,
        parameters: options.parameters,
        budget: options.budget,
      },
    });
    if (!check.valid || !check.resolved) {
      throw validationStudyError(check.errors.map(e => `${e.path}: ${e.message}`).join("; "), check.errors);
    }

    if (check.resolved.definition.id.startsWith("adoption-morris-v2-") ||
        options.idempotencyKey?.trim().startsWith("adoption-morris-v2-"))
      throw validationStudyError("Use 'repotown studies adoption-morris --point INDEX' for the amended screen.");

    // Bound worker concurrency against runtime trial/iteration caps so parallel workers never overshoot maxTrials/maxIterations
    let cappedJobs = options.jobs;
    const mergedBudget = { ...(check.resolved.budget ?? {}), ...(options.budget ?? {}) };
    const maxTrialsCap = typeof mergedBudget.maxTrials === "number" ? Math.max(1, Math.floor(mergedBudget.maxTrials)) : null;
    const maxIterTrialsCap = typeof mergedBudget.maxIterations === "number" && check.resolved.design.steps > 0
      ? Math.max(1, Math.floor(mergedBudget.maxIterations / check.resolved.design.steps))
      : null;
    for (const cap of [maxTrialsCap, maxIterTrialsCap]) {
      if (cap !== null) {
        cappedJobs = cappedJobs !== undefined ? Math.min(Number(cappedJobs), cap) : cap;
      }
    }

    return store.startRun(check.resolved, {
      ...options,
      ...(cappedJobs !== undefined ? { jobs: cappedJobs } : {}),
    });
  }

  /**
   * List persisted runs (reconciling stale PIDs to `interrupted` automatically).
   * @param {{ status?: string, studyId?: string, limit?: number, offset?: number, fields?: string[] | string }} [options]
   */
  function runs(options = {}) {
    const res = store.listRuns(options);
    return {
      ...res,
      runs: res.runs.map(r => projectFields(r, options.fields)),
    };
  }

  /**
   * Read authoritative run status.
   * @param {string} runId
   */
  function status(runId) {
    return store.getStatus(runId);
  }

  /**
   * Read cursor-paginated structured lifecycle events for `runId`.
   * @param {string} runId
   * @param {{ cursor?: number, limit?: number, types?: string[] | string }} [options]
   */
  function events(runId, options = {}) {
    return store.readEvents(runId, options);
  }

  /**
   * Read cursor-paginated diagnostic logs for `runId`.
   * @param {string} runId
   * @param {{ cursor?: number, limit?: number }} [options]
   */
  function logs(runId, options = {}) {
    return store.readLogs(runId, options);
  }

  /**
   * Cancel a running, queued, or paused run cleanly.
   * @param {string} runId
   * @param {{ reason?: string }} [options]
   */
  async function cancel(runId, options = {}) {
    return store.cancelRun(runId, options);
  }

  /**
   * Resume an interrupted, paused, checkpointed, planned, or cancelled run from saved checkpoints.
   * @param {string} runId
   * @param {{
   *   jobs?: number,
   *   background?: boolean,
   *   budget?: Record<string, any>,
   *   signal?: AbortSignal,
   *   onEvent?: (event: import("./events.mjs").StudyEvent) => void
   * }} [options]
   */
  async function resume(runId, options = {}) {
    return store.resumeRun(runId, options);
  }

  /**
   * Replay failed (or incomplete) trials in an existing run.
   * @param {string} runId
   * @param {{
   *   failedOnly?: boolean,
   *   jobs?: number,
   *   background?: boolean,
   *   budget?: Record<string, any>,
   *   signal?: AbortSignal,
   *   onEvent?: (event: import("./events.mjs").StudyEvent) => void
   * }} [options]
   */
  async function retry(runId, options = {}) {
    return store.retryRun(runId, options);
  }

  /**
   * Internal helper to load either a persisted `.repotown/runs/<runId>` or a historical `spec/experiments/<id>.json`.
   * @param {string} runIdOrArchive
   */
  async function loadRunOrArchive(runIdOrArchive) {
    try {
      const rec = store.loadRunRecord(runIdOrArchive);
      return { ...rec, historical: false };
    } catch (err) {
      if (err instanceof StudyError && err.code === "ERR_NOT_FOUND") {
        const hist = await loadHistoricalExperimentRecord(runIdOrArchive, repoRoot);
        if (hist) return hist;
      }
      throw err;
    }
  }

  /**
   * Return aggregated arm summaries, metric metadata, missingness/censoring counts, 95% CIs,
   * and scientific outcome decision for `runId` (or historical `spec/experiments/<id>`).
   * @param {string} runId
   * @param {{
   *   arm?: string,
   *   metric?: string,
   *   includeTrials?: boolean,
   *   limit?: number,
   *   offset?: number,
   *   fields?: string[] | string
   * }} [options]
   */
  async function results(runId, options = {}) {
    const loaded = await loadRunOrArchive(runId);
    const orderedTrials = loaded.historical ? loaded.trials : getOrderedCheckpointTrials(loaded);
    const reducedSummary = loaded.historical
      ? loaded.results
      : (recomputeResultsFromRecord(loaded) ?? reduceStudyResults({
        studyId: loaded.manifest?.studyId ?? loaded.state.studyId,
        templateId: loaded.manifest?.templateId ?? loaded.state.templateId,
        title: loaded.manifest?.title ?? loaded.state.studyId,
        question: loaded.manifest?.protocol?.question ?? "",
        executionStatus: loaded.state.status,
        armNames: Object.keys(loaded.manifest?.design?.arms ?? {}),
        seeds: loaded.manifest?.design?.seeds ?? [],
        referenceArm: loaded.manifest?.protocol?.referenceArm ?? "reference",
        metricsMeta: loaded.manifest?.studyMetadata?.metricsMeta ?? [],
        limitations: loaded.manifest?.studyMetadata?.limitations ?? [],
        factorial: loaded.manifest?.studyMetadata?.factorial ?? null,
        trials: orderedTrials,
      }));
    const summary = loaded.historical ? reducedSummary : addPreV2OutcomeContext(loaded, reducedSummary);

    const armFilter = options.arm?.trim();
    const metricFilter = options.metric?.trim();

    let filteredArms = summary.arms;
    if (armFilter) {
      if (!Object.hasOwn(summary.arms, armFilter)) {
        throw notFoundStudyError(`Arm "${armFilter}" not found in run ${runId}. Available arms: ${summary.armNames.join(", ")}.`);
      }
      filteredArms = { [armFilter]: summary.arms[armFilter] };
    }

    if (metricFilter) {
      const hasMetric = summary.metrics.some((/** @type {any} */ m) => m.name === metricFilter);
      if (!hasMetric) {
        throw notFoundStudyError(`Metric "${metricFilter}" not found in run ${runId}.`);
      }
      filteredArms = Object.fromEntries(
        Object.entries(filteredArms).map(([a, mMap]) => [a, { [metricFilter]: mMap[metricFilter] }]),
      );
    }

    const filteredMetrics = metricFilter
      ? summary.metrics.filter((/** @type {any} */ m) => m.name === metricFilter)
      : summary.metrics;

    const filteredComparisons = summary.comparisons
      .filter((/** @type {any} */ c) => !armFilter || c.candidateArm === armFilter || c.referenceArm === armFilter)
      .map((/** @type {any} */ c) => metricFilter ? { ...c, metrics: { [metricFilter]: c.metrics[metricFilter] } } : c);

    /** @type {Record<string, any>} */
    const payload = {
      runId: loaded.state.runId,
      studyId: summary.studyId,
      templateId: summary.templateId,
      title: summary.title,
      question: summary.question,
      interpretation: summary.interpretation,
      ...(summary.limitations?.length ? { limitations: summary.limitations } : {}),
      ...(summary.factorialEffects ? { factorialEffects: summary.factorialEffects } : {}),
      ...(summary.convergence && { convergence: summary.convergence }),
      ...(summary.adoption && { adoption: projectAdoption(summary.adoption, metricFilter ? [metricFilter] : null) }),
      ...(summary.templateId === "going-viral" && { gameplay: summary.gameplay }),
      historical: Boolean(loaded.historical),
      ...(loaded.historical ? {
        references: loaded.references ?? summary.references ?? null,
        finding: loaded.finding ?? summary.finding ?? null,
        findings: loaded.findings ?? summary.findings ?? null,
        recordedCommit: loaded.commit ?? null,
      } : {}),
      executionStatus: loaded.state.status,
      scientificOutcome: summary.scientificOutcome,
      ...(summary.qualification && { qualification: summary.qualification }),
      ...(summary.recordedOutcomeStatus ? {
        recordedOutcomeStatus: summary.recordedOutcomeStatus,
        recordedScientificOutcome: summary.recordedScientificOutcome,
        recordedOutcomeMatchesReplay: summary.recordedOutcomeMatchesReplay,
        completenessQualifiedOutcome: summary.completenessQualifiedOutcome,
      } : {}),
      referenceArm: summary.referenceArm,
      armNames: summary.armNames,
      seeds: summary.seeds,
      trialCount: orderedTrials.length,
      expectedTrials: summary.expectedTrials,
      metrics: filteredMetrics,
      arms: filteredArms,
      comparisons: filteredComparisons,
    };

    if (options.includeTrials) {
      const matchingTrials = armFilter
        ? orderedTrials.filter((/** @type {any} */ t) => t.arm === armFilter)
        : orderedTrials;
      const offset = Math.max(0, Number(options.offset ?? 0) || 0);
      const limit = Math.max(1, Math.min(200, Number(options.limit ?? 100) || 100));
      payload.trials = matchingTrials.slice(offset, offset + limit);
      payload.trialsPagination = {
        total: matchingTrials.length,
        limit,
        offset,
        hasMore: offset + limit < matchingTrials.length,
      };
    }

    return projectFields(payload, options.fields);
  }

  /**
   * @param {string[]} runIds
   * @param {{requalify?: boolean, jobs?: number, signal?: AbortSignal}} [options]
   */
  async function adoptionCohort(runIds, options = {}) {
    if (!Array.isArray(runIds) || !runIds.length || runIds.some(id => typeof id !== "string" || !id.trim()) ||
        new Set(runIds).size !== runIds.length)
      throw validationStudyError("Supply unique persisted run IDs for the Phase 2G cohort.");
    const records = runIds.map(id => store.loadRunRecord(id))
      .sort((a, b) => a.manifest.design.seeds[0] - b.manifest.design.seeds[0]);
    const report = phase2gCohort(records);
    if (!options.requalify) return report;
    const { resolved, errors } = await validateAndResolveStudy("agent-adoption-verification", baseContext);
    if (!resolved) throw validationStudyError("Cannot resolve the adoption protocol.", errors);
    const { adoptionRuntimeSha256 } = await import("./adoption-morris.mjs");
    const { entry, metricsMeta, design, workerFilePath, recipeFilePath, oddFilePath } = resolved;
    const requalification = await requalifyAdoptionCohort(records, report, {
      entry, metricsMeta, model: design.model, arms: design.arms, steps: design.steps, batchSteps: design.batchSteps,
      oddSha256: sha256File(oddFilePath),
      fingerprints: studyImplementationFingerprint(workerFilePath, recipeFilePath, repoRoot),
      revision: readGitCommit(repoRoot), runtimeSha256: adoptionRuntimeSha256(repoRoot),
    }, runId => verify(runId, options));
    return { ...report, requalification };
  }

  /**
   * Return declarative metric definitions and per-arm metric summaries for `runId`.
   * @param {string} runId
   */
  async function metrics(runId) {
    const res = await results(runId);
    return {
      runId: res.runId,
      studyId: res.studyId,
      executionStatus: res.executionStatus,
      scientificOutcome: res.scientificOutcome,
      ...(res.recordedOutcomeStatus ? {
        recordedOutcomeStatus: res.recordedOutcomeStatus,
        recordedScientificOutcome: res.recordedScientificOutcome,
        recordedOutcomeMatchesReplay: res.recordedOutcomeMatchesReplay,
        completenessQualifiedOutcome: res.completenessQualifiedOutcome,
      } : {}),
      metrics: res.metrics,
      arms: res.arms,
      ...(res.limitations?.length ? { limitations: res.limitations } : {}),
      ...(res.factorialEffects ? { factorialEffects: res.factorialEffects } : {}),
    };
  }

  /**
   * Paired seed-matched and arm-level comparison between two runs (`runA` vs `runB`),
   * or between two arms within a single run when `runB` names an arm of `runA` (or is omitted).
   * @param {string} runA
   * @param {string} [runB]
   * @param {{
   *   armA?: string,
   *   armB?: string,
   *   referenceArm?: string,
   *   metrics?: string[] | string
   * }} [options]
   */
  async function compare(runA, runB, options = {}) {
    const recA = await loadRunOrArchive(runA);
    const sumA = recA.historical ? recA.results : recomputeResultsFromRecord(recA);
    const separateEndpoints = Boolean(sumA.scientificOutcome?.endpoints);
    const trialsListA = recA.historical ? recA.trials : getOrderedCheckpointTrials(recA);
    const metricSubset = options.metrics
      ? new Set((Array.isArray(options.metrics) ? options.metrics : String(options.metrics).split(",")).map(s => s.trim()).filter(Boolean))
      : null;

    // Intra-run comparison if runB is omitted or matches an arm name inside recA (and is not a separate run)
    let recB = null;
    if (runB && runB !== runA) {
      try {
        recB = await loadRunOrArchive(runB);
      } catch (err) {
        if (sumA?.armNames?.includes(runB)) {
          recB = null;
        } else {
          throw err;
        }
      }
    }

    if (!recB) {
      if (
        recA.historical &&
        !runB &&
        !options.referenceArm &&
        !options.armA &&
        !options.armB
      ) {
        const metricsList = sumA.metrics.filter((/** @type {any} */ m) => !metricSubset || metricSubset.has(m.name));
        const allowedMetricNames = new Set(metricsList.map((/** @type {any} */ m) => m.name));
        const histComparisons = sumA.comparisons.map((/** @type {any} */ c) => ({
          ...c,
          metrics: Object.fromEntries(Object.entries(c.metrics)
            .filter(([k]) => allowedMetricNames.has(k))
            .map(([metricName, result]) => {
              const limitations = measurementLimitationsForComparison([[runA, sumA]], metricName);
              return [metricName, {
                ...result,
                ...(limitations ? { limitationsByRun: limitations } : {}),
              }];
            })),
        }));
        const studyLimitations = studyLimitationsForComparison([[runA, sumA]]);
        return {
          mode: "intra-run",
          runA,
          runB: runA,
          studyId: sumA.studyId,
          historical: true,
          references: recA.references ?? null,
          referenceArm: sumA.referenceArm,
          candidateArms: histComparisons.map((/** @type {any} */ c) => c.candidateArm),
          comparability: { comparable: true, reasons: [] },
          comparisons: histComparisons,
          regressions: histComparisons.flatMap((/** @type {any} */ c) =>
            Object.values(c.metrics)
              .filter((/** @type {any} */ m) => m.directionallyRegressed)
              .map((/** @type {any} */ m) => ({ arm: c.candidateArm, metric: m.metric, delta: m.delta, ci95: m.ci95 })),
          ),
          ...(studyLimitations ? { studyLimitations } : {}),
          scientificOutcome: sumA.scientificOutcome,
        };
      }

      const refArm = options.referenceArm ?? options.armA ?? sumA.referenceArm;
      const targetArms = runB && runB !== runA
        ? [runB]
        : options.armB
          ? [options.armB]
          : sumA.armNames.filter((/** @type {string} */ a) => a !== refArm);

      if (!sumA.armNames.includes(refArm)) {
        throw notFoundStudyError(`Reference arm "${refArm}" not found in ${runIdOrStr(runA)}.`);
      }
      const templateId = sumA.templateId || sumA.studyId;
      const displayMetricsList = sumA.metrics.filter((/** @type {any} */ m) => !metricSubset || metricSubset.has(m.name));
      if (displayMetricsList.length === 0) {
        throw validationStudyError(`No matching metrics in ${runA}.`);
      }
      const displayNames = new Set(displayMetricsList.map((/** @type {any} */ m) => m.name));
      // Always evaluate all study guardrail metrics alongside requested metrics so metric projection
      // (e.g. `metrics: ["value"]`) can never suppress a guardrail regression or unassessable guardrail!
      const evalMetricsList = sumA.metrics.filter(
        (/** @type {any} */ m) => displayNames.has(m.name) || m.role === "guardrail" || separateEndpoints && m.role === "primary",
      );
      const entryLike = { id: templateId, metrics: evalMetricsList.map((/** @type {any} */ m) => m.name) };
      const refTrials = trialsListA.filter((/** @type {any} */ t) => t.arm === refArm);

      const fullComparisons = targetArms.map((/** @type {string} */ candArm) => {
        if (!sumA.armNames.includes(candArm)) {
          throw notFoundStudyError(`Candidate arm "${candArm}" not found in ${runA}.`);
        }
        const precomputed = sumA.comparisons?.find(
          (/** @type {any} */ c) => c.referenceArm === refArm && c.candidateArm === candArm,
        );
        const candTrials = trialsListA.filter((/** @type {any} */ t) => t.arm === candArm);
        /** @type {Record<string, any>} */
        const mComp = {};
        for (const meta of evalMetricsList) {
          if (precomputed?.metrics?.[meta.name]) {
            mComp[meta.name] = precomputed.metrics[meta.name];
          } else {
            const refSeries = extractMetricSeries(entryLike, refTrials, meta);
            const candSeries = extractMetricSeries(entryLike, candTrials, meta);
            mComp[meta.name] = compareMetricSeries(refSeries.bySeed, candSeries.bySeed, meta, {
              seedKey: `pair:${templateId}:${refArm}:${candArm}:${meta.name}`,
              adoption: sumA.adoption ? { report: sumA.adoption, candidate: candArm, reference: refArm } : undefined,
            });
          }
        }
        return {
          referenceArm: refArm,
          candidateArm: candArm,
          metrics: mComp,
        };
      });

      const outcome = recA.historical || sumA.convergence || sumA.adoption
        ? {
          ...sumA.scientificOutcome,
          referenceArm: refArm,
        }
        : evaluateScientificOutcome({
          separateEndpoints,
          executionStatus: recA.state.status,
          armNames: [refArm, ...targetArms],
          referenceArm: refArm,
          metricsMeta: evalMetricsList,
          armSummaries: sumA.arms,
          comparisons: fullComparisons,
          limitations: sumA.limitations ?? [],
          limitationDeclarationsKnown: recA.manifest?.studyMetadata?.limitationDeclarationsKnown,
        });

      const comparisons = fullComparisons.map(c => ({
        ...c,
        metrics: Object.fromEntries(
          Object.entries(c.metrics)
            .filter(([mName]) => displayNames.has(mName))
            .map(([metricName, result]) => {
              const limitations = measurementLimitationsForComparison([[runA, sumA]], metricName);
              return [metricName, {
                ...result,
                ...(limitations ? { limitationsByRun: limitations } : {}),
              }];
            }),
        ),
      }));

      const studyLimitations = studyLimitationsForComparison([[runA, sumA]]);
      return {
        mode: "intra-run",
        runA,
        runB: runA,
        studyId: sumA.studyId,
        referenceArm: refArm,
        candidateArms: targetArms,
        ...(sumA.convergence && { convergence: sumA.convergence }),
        ...(sumA.adoption && { adoption: projectAdoption(sumA.adoption, metricSubset) }),
        comparability: { comparable: true, reasons: [] },
        comparisons,
        regressions: fullComparisons.flatMap((/** @type {any} */ c) =>
          Object.values(c.metrics)
            .filter((/** @type {any} */ m) => m.directionallyRegressed)
            .map((/** @type {any} */ m) => ({ arm: c.candidateArm, metric: m.metric, delta: m.delta, ci95: m.ci95 })),
        ),
        ...(studyLimitations ? { studyLimitations } : {}),
        scientificOutcome: outcome,
      };
    }

    // Cross-run comparison: compare shared arms (or explicit armA vs armB) between runA (baseline) and runB (candidate)
    const sumB = recB.historical ? recB.results : recomputeResultsFromRecord(recB);
    if ((sumA.adoption || sumB.adoption) && (!sumA.adoption || !sumB.adoption ||
        sumA.adoption.panel !== sumB.adoption.panel || sumA.adoption.status !== "descriptive" ||
        sumB.adoption.status !== "descriptive" || sumA.seeds.length !== sumB.seeds.length ||
        sumA.seeds.some(seed => !sumB.seeds.includes(seed))))
      throw new Error("Adoption comparisons require complete, exposed blocks with identical seeds in the same workload panel.");
    const trialsListB = recB.historical ? recB.trials : getOrderedCheckpointTrials(recB);
    if (sumA.adoption) requireMatchingAdoptionInputs(trialsListA, trialsListB, sumA.seeds);
    const studyLimitations = studyLimitationsForComparison([[runA, sumA], [runB, sumB]]);
    const allSharedMetrics = sumA.metrics.filter(
      (/** @type {any} */ m) => sumB.metrics.some((/** @type {any} */ mb) => mb.name === m.name),
    );
    const displaySharedMetrics = allSharedMetrics.filter(
      (/** @type {any} */ m) => !metricSubset || metricSubset.has(m.name),
    );
    if (displaySharedMetrics.length === 0) {
      throw validationStudyError(`Runs ${runA} and ${runB} share no common metrics to compare.`);
    }
    const displaySharedSet = new Set(displaySharedMetrics.map((/** @type {any} */ m) => m.name));
    const sharedMetrics = allSharedMetrics.filter(
      (/** @type {any} */ m) => displaySharedSet.has(m.name) || m.role === "guardrail" || separateEndpoints && m.role === "primary",
    );

    // Evaluate scientific comparability across templates, measurementVersions, step horizons (steps & dt), and metric semantics
    /** @type {string[]} */
    const incomparabilityReasons = [];
    const templateA = recA.manifest?.templateId ?? sumA.templateId ?? sumA.studyId;
    const templateB = recB.manifest?.templateId ?? sumB.templateId ?? sumB.studyId;
    assertContinuationComparison(templateA, templateB, trialsListA, trialsListB);
    if (templateA !== templateB) {
      incomparabilityReasons.push(`Mismatched study templates ("${templateA}" vs "${templateB}").`);
    }

    const versionA = recA.manifest?.protocol?.measurementVersion ?? sumA.measurementVersion ?? 1;
    const versionB = recB.manifest?.protocol?.measurementVersion ?? sumB.measurementVersion ?? 1;
    if (versionA !== versionB) {
      incomparabilityReasons.push(`Mismatched measurementVersion (v${versionA} vs v${versionB}).`);
    }
    if (!isDeepStrictEqual(recA.manifest?.protocol?.workTransitions, recB.manifest?.protocol?.workTransitions))
      incomparabilityReasons.push("Mismatched work-transition protocols.");

    const stepsA = recA.manifest?.design?.steps ?? recA.state?.steps ?? trialsListA[0]?.position?.step ?? null;
    const stepsB = recB.manifest?.design?.steps ?? recB.state?.steps ?? trialsListB[0]?.position?.step ?? null;
    if (stepsA !== null && stepsB !== null && stepsA !== stepsB) {
      incomparabilityReasons.push(`Different simulation horizons (steps=${stepsA} vs steps=${stepsB}).`);
    }

    const inferDt = (/** @type {any} */ rec, /** @type {any[]} */ tList) => {
      if (typeof rec.manifest?.design?.dt === "number") return rec.manifest.design.dt;
      if (typeof rec.manifest?.model?.dt === "number") return rec.manifest.model.dt;
      const pos = tList[0]?.position;
      if (pos && typeof pos.step === "number" && pos.step > 0 && typeof pos.time === "number") {
        return pos.time / pos.step;
      }
      return null;
    };
    const dtA = inferDt(recA, trialsListA);
    const dtB = inferDt(recB, trialsListB);
    if (dtA !== null && dtB !== null && Math.abs(dtA - dtB) > 1e-9) {
      incomparabilityReasons.push(`Different simulation step durations (dt=${dtA} vs dt=${dtB}).`);
    }
    if (sumA.templateId === sumB.templateId && sharedMetrics.some(meta => meta.name === "observedDays")) {
      const days = new Set([...trialsListA, ...trialsListB].map(row => row.state?.observedDays));
      if (days.size > 1) incomparabilityReasons.push("Different simulated developer observation horizons.");
    }

    const metricSemanticsMismatches = [];
    const dependencyGraphWarnings = [];
    const limitationDeclarationsKnown = [recA, recB].every(rec => {
      const metadata = rec.manifest?.studyMetadata;
      return Array.isArray(metadata?.limitations) &&
        (metadata.limitationDeclarationsKnown === true ||
          (metadata.limitationDeclarationsKnown === undefined && metadata.limitations.length > 0));
    });
    if (!limitationDeclarationsKnown) {
      incomparabilityReasons.push("Recorded limitation declarations are unavailable for one or both runs.");
    }
    const hasScopedLimitations = [...sumA.metrics, ...sumB.metrics].some(metric =>
      metric.limitations?.some((/** @type {any} */ limitation) => Array.isArray(limitation.measurements))) ||
      [...(sumA.limitations ?? []), ...(sumB.limitations ?? [])]
        .some((/** @type {any} */ limitation) => Array.isArray(limitation.measurements));
    for (const metaA of sharedMetrics) {
      const metaB = sumB.metrics.find((/** @type {any} */ mb) => mb.name === metaA.name);
      if (!metaB) continue;
      const graphA = recA.manifest?.studyMetadata?.metricDependencyGraphVersion === METRIC_DEPENDENCY_GRAPH_VERSION
        ? metaA : { ...metaA, dependencyGraphStatus: "unknown" };
      const graphB = recB.manifest?.studyMetadata?.metricDependencyGraphVersion === METRIC_DEPENDENCY_GRAPH_VERSION
        ? metaB : { ...metaB, dependencyGraphStatus: "unknown" };
      for (const mismatch of metricSemanticMismatches(graphA, graphB)) {
        if (mismatch.startsWith("metric dependency graph is not known complete")) dependencyGraphWarnings.push(mismatch);
        else metricSemanticsMismatches.push(mismatch);
      }
    }
    if (metricSemanticsMismatches.length > 0) {
      throw validationStudyError(`Cannot compare incompatible metric semantics (${metricSemanticsMismatches.join("; ")}).`);
    }
    const uniqueDependencyGraphWarnings = [...new Set(dependencyGraphWarnings)];
    if (hasScopedLimitations || !limitationDeclarationsKnown) incomparabilityReasons.push(...uniqueDependencyGraphWarnings);

    const comparability = {
      comparable: incomparabilityReasons.length === 0,
      reasons: incomparabilityReasons,
      ...(uniqueDependencyGraphWarnings.length && !hasScopedLimitations && limitationDeclarationsKnown
        ? { warnings: uniqueDependencyGraphWarnings } : {}),
    };

    const entryLike = { id: sumB.templateId || sumB.studyId, metrics: sharedMetrics.map((/** @type {any} */ m) => m.name) };
    const armPairs = options.armA || options.armB
      ? [[options.armA ?? options.referenceArm ?? sumA.referenceArm, options.armB ?? options.armA ?? sumB.referenceArm]]
      : sumA.armNames
        .filter((/** @type {string} */ a) => sumB.armNames.includes(a))
        .map((/** @type {string} */ a) => [a, a]);

    if (armPairs.length === 0) {
      armPairs.push([options.referenceArm ?? sumA.referenceArm, sumB.referenceArm]);
    }

    const seedNamespaceA = sumA.templateId || sumA.studyId;
    const seedNamespaceB = sumB.templateId || sumB.studyId;
    const comparisons = armPairs.map(([armInA, armInB]) => {
      if (!sumA.armNames.includes(armInA)) {
        throw notFoundStudyError(`Arm "${armInA}" not found in ${runA}.`);
      }
      if (!sumB.armNames.includes(armInB)) {
        throw notFoundStudyError(`Arm "${armInB}" not found in ${runB}.`);
      }
      const trialsA = trialsListA.filter((/** @type {any} */ t) => t.arm === armInA);
      const trialsB = trialsListB.filter((/** @type {any} */ t) => t.arm === armInB);
      /** @type {Record<string, any>} */
      const mComp = {};
      for (const meta of sharedMetrics) {
        const sA = extractMetricSeries(entryLike, trialsA, meta);
        const sB = extractMetricSeries(entryLike, trialsB, meta);
        mComp[meta.name] = compareMetricSeries(sA.bySeed, sB.bySeed, meta, {
          seedKey: `cross:${seedNamespaceA}:${armInA}:${seedNamespaceB}:${armInB}:${meta.name}`,
          descriptive: Boolean(sumA.adoption),
        });
      }
      return {
        referenceArm: `${runA}:${armInA}`,
        candidateArm: `${runB}:${armInB}`,
        armA: armInA,
        armB: armInB,
        metrics: mComp,
      };
    });

    const bothCompleted = recA.state.status === "completed" && recB.state.status === "completed";
    /** @type {Record<string, any>} */
    const syntheticArmSummaries = {};
    for (const c of comparisons) {
      syntheticArmSummaries[c.referenceArm] = sumA.arms[c.armA] ?? {};
      syntheticArmSummaries[c.candidateArm] = sumB.arms[c.armB] ?? {};
    }

    const primaryMeta = sharedMetrics.find((/** @type {any} */ m) => m.role === "primary" && m.direction !== "neutral")
      ?? sharedMetrics.find((/** @type {any} */ m) => m.direction !== "neutral" && m.role !== "cost")
      ?? sharedMetrics.find((/** @type {any} */ m) => m.direction !== "neutral")
      ?? sharedMetrics[0]
      ?? null;

    let outcome;
    if (!comparability.comparable) {
      const maxObservedPairs = primaryMeta
        ? Math.max(0, ...comparisons.map(c => c.metrics[primaryMeta.name]?.nPairs ?? 0))
        : 0;
      outcome = {
        decision: /** @type {import("./semantics.mjs").ScientificDecision} */ ("abstain"),
        reason: `Abstaining from comparative claim across scientifically incomparable runs: ${incomparabilityReasons.join(" ")}`,
        confidenceLevel: 0.95,
        primaryMetric: primaryMeta?.name ?? null,
        referenceArm: comparisons[0].referenceArm,
        bestCandidateArm: null,
        minPairedSeedsRequired: 4,
        observedPairedSeeds: maxObservedPairs,
        guardrailViolations: [],
      };
    } else if (sumA.adoption) {
      outcome = { ...sumA.scientificOutcome, decision: "abstain", bestCandidateArm: null,
        reason: "Compare paired adoption contrasts within each design. No pooled economic or quality winner." };
    } else if (sumA.convergence || sumB.convergence) {
      outcome = { ...sumA.scientificOutcome, decision: "abstain", bestCandidateArm: null,
        reason: "Cross-model contrasts describe internal consistency only; no composite policy winner." };
    } else if (recA.historical || recB.historical) {
      const maxObservedPairs = primaryMeta
        ? Math.max(0, ...comparisons.map(c => c.metrics[primaryMeta.name]?.nPairs ?? 0))
        : 0;
      outcome = {
        decision: /** @type {import("./semantics.mjs").ScientificDecision} */ ("abstain"),
        reason: "Cross-run comparison includes a Format v1 historical archive record; descriptive contrasts are reported without automated claim promotion.",
        confidenceLevel: 0.95,
        primaryMetric: primaryMeta?.name ?? null,
        referenceArm: comparisons[0].referenceArm,
        bestCandidateArm: null,
        minPairedSeedsRequired: 4,
        observedPairedSeeds: maxObservedPairs,
        guardrailViolations: [],
      };
    } else {
      const uniqueArmIds = [...new Set(comparisons.flatMap(c => [c.referenceArm, c.candidateArm]))];
      outcome = evaluateScientificOutcome({
        separateEndpoints,
        executionStatus: bothCompleted ? "completed" : "incomplete",
        armNames: uniqueArmIds,
        referenceArm: comparisons[0].referenceArm,
        metricsMeta: sharedMetrics,
        armSummaries: syntheticArmSummaries,
        comparisons,
      });

      // Ensure multi-arm cross-run winner names its own `${runA}:${armA}` reference arm!
      if (outcome.bestCandidateArm) {
        const winningComp = comparisons.find(c => c.candidateArm === outcome.bestCandidateArm);
        if (winningComp && winningComp.referenceArm !== outcome.referenceArm) {
          const prevRef = outcome.referenceArm;
          outcome = {
            ...outcome,
            referenceArm: winningComp.referenceArm,
            reason: outcome.reason.replace(`over "${prevRef}"`, `over "${winningComp.referenceArm}"`),
          };
        }
      }
    }

    return {
      mode: "cross-run",
      runA,
      runB: /** @type {string} */ (runB),
      studyA: sumA.studyId,
      studyB: sumB.studyId,
      comparability,
      ...(studyLimitations ? { studyLimitations } : {}),
      comparisons: comparisons.map(c => ({
        ...c,
        metrics: Object.fromEntries(
          Object.entries(c.metrics)
            .filter(([mName]) => displaySharedSet.has(mName))
            .map(([metricName, result]) => {
              const limitations = measurementLimitationsForComparison(
                [[runA, sumA], [runB, sumB]],
                metricName,
              );
              return [metricName, {
                ...result,
                ...(limitations ? { limitationsByRun: limitations } : {}),
              }];
            }),
        ),
      })),
      regressions: comparisons.flatMap(c =>
        Object.values(c.metrics)
          .filter((/** @type {any} */ m) => m.directionallyRegressed)
          .map((/** @type {any} */ m) => ({
            armA: c.armA,
            armB: c.armB,
            metric: m.metric,
            delta: m.delta,
            ci95: m.ci95,
          })),
      ),
      scientificOutcome: outcome,
    };
  }

  function runIdOrStr(val) {
    return String(val);
  }

  /**
   * Audience-tailored explanation (`player`, `developer`, `researcher`) of `runId`.
   * @param {string} runId
   * @param {{ audience?: "player" | "developer" | "researcher" }} [options]
   */
  async function explain(runId, options = {}) {
    const loaded = await loadRunOrArchive(runId);
    const reducedSummary = loaded.historical ? loaded.results : recomputeResultsFromRecord(loaded);
    const summary = loaded.historical ? reducedSummary : addPreV2OutcomeContext(loaded, reducedSummary);
    if (!summary) {
      throw conflictStudyError(`Run ${runId} has no observations yet (status: ${loaded.state.status}).`);
    }
    return explainStudyResults(summary, {
      audience: options.audience ?? "researcher",
      runId: loaded.state.runId,
    });
  }

  /**
   * Operational and statistical health diagnosis for `runId`.
   * @param {string} runId
   */
  async function diagnose(runId) {
    const loaded = await loadRunOrArchive(runId);
    const reducedSummary = loaded.historical ? loaded.results : recomputeResultsFromRecord(loaded);
    const summary = loaded.historical ? reducedSummary : addPreV2OutcomeContext(loaded, reducedSummary);
    const { studyDiagnostics } = await import("../engine/study-diagnostics.js");
    const manifest = loaded.manifest;
    const metadata = {
      metricsMeta: [], ...manifest?.studyMetadata, templateId: manifest?.templateId,
      measurementVersion: manifest?.protocol?.measurementVersion ?? summary?.measurementVersion,
    };
    /** @type {Array<{source: string, runId?: string, definitionSha256?: string, count?: number}>} */
    const evidenceRefs = loaded.historical ? [{ source: "historical archive", runId }]
      : [{ source: "manifest.json", definitionSha256: manifest.fingerprints?.definitionSha256 },
        { source: "verified checkpoints", count: loaded.checkpoints?.size ?? 0 }];
    const diagnosis = await studyDiagnostics(metadata, {
      ...diagnoseStudyRun(loaded.state, summary),
      ...(summary?.recordedOutcomeStatus ? {
        scientificDecision: summary.recordedOutcomeMatchesReplay === true
          ? summary.completenessQualifiedOutcome?.decision ?? "abstain" : "abstain",
        recordedOutcomeStatus: summary.recordedOutcomeStatus,
        recordedScientificOutcome: summary.recordedScientificOutcome,
        recordedOutcomeMatchesReplay: summary.recordedOutcomeMatchesReplay,
        completenessQualifiedOutcome: summary.completenessQualifiedOutcome,
      } : {}),
    }, evidenceRefs);
    if (metadata.templateId !== "agent-adoption-verification") return diagnosis;
    const { default: audit } = await import("../../spec/agent-adoption-mechanisms.json", { with: { type: "json" } });
    const { exposureDiagnosis, mechanismScorecard } = await import("./adoption-mechanisms.mjs");
    const publication = "spec/empirical/fixtures/agent-adoption-mechanisms-v1.json";
    const publishedMechanisms = mechanismScorecard(JSON.parse(readFileSync(new URL(`../../${publication}`, import.meta.url), "utf8")));
    const exposure = !loaded.historical && loaded.state.status === "completed" ? exposureDiagnosis(loaded.trials) : null;
    const parameterEvidenceGaps = audit.parameterEvidence.parameters
      .filter(row => row.calibration === "unknown").map(row => row.identity);
    evidenceRefs.push({ source: "spec/agent-adoption-mechanisms.json#parameterEvidence" },
      { source: "spec/agent-adoption-mechanisms.json#parameterLiterature" }, { source: publication });
    const research = { parameterEvidenceGaps, parameterLiterature: audit.parameterLiterature, publishedMechanisms,
      ...(exposure && { interventionExposure: exposure }) };
    try {
      const { diagnoseMorris } = await import("./adoption-morris.mjs");
      const morris = await diagnoseMorris(store, baseContext);
      return { ...diagnosis, ...research, morris };
    } catch (error) {
      if (!(error instanceof StudyError)) throw error;
      return { ...diagnosis, ...research, morris: { status: "unavailable", reason: error.message },
        failedChecks: [...diagnosis.failedChecks, "MORRIS_PROGRESS_UNVERIFIED"] };
    }
  }

  /**
   * List persisted artifacts and SHA-256 digests for `runId`.
   * @param {string} runId
   */
  function artifacts(runId) {
    return store.listArtifacts(runId);
  }

  /**
   * Replay a Format v1 historical archive record (`spec/experiments/<id>.json`) on the current engine
   * when mapped to a current catalog worker/simulator, or report `historical-replay-unavailable`.
   * @param {string} archiveId
   * @param {{ jobs?: number, trialIndex?: number, signal?: AbortSignal, exhaustive?: boolean }} [options]
   */
  async function replayHistoricalArchive(archiveId, options = {}) {
    const histRaw = await loadHistoricalRaw(archiveId, repoRoot);
    if (!histRaw) {
      throw notFoundStudyError(
        `Unknown run ID: ${archiveId}`,
        "Run 'repotown studies runs' to list persisted study runs.",
      );
    }
    const { cleanId, raw } = histRaw;
    const legacyMod = await import("./legacy-archive.mjs");
    const unpacked = legacyMod.unpackArchiveRecord(raw);
    const adapter = resolveHistoricalReplayAdapter(cleanId, raw, repoRoot);

    if (!adapter) {
      return {
        runId: cleanId,
        studyId: cleanId,
        historical: true,
        recordedCommit: raw.commit ?? null,
        status: "historical-replay-unavailable",
        matchesOriginal: null,
        reproducedOnCurrentEngine: null,
        replayedCount: 0,
        mismatches: [],
        reason: `Historical Format v1 archive "${cleanId}" is not mapped to a standalone catalog study worker on the current engine; use verify("${cleanId}") to verify Format v1 archive integrity.`,
        trials: [],
      };
    }

    const armNames = Object.keys(unpacked);
    const seeds = Array.isArray(raw.seeds) ? raw.seeds : [];
    const allItems = [];
    let flatIdx = 0;
    for (const arm of armNames) {
      const rows = unpacked[arm] ?? [];
      for (let seedIdx = 0; seedIdx < rows.length; seedIdx++) {
        allItems.push({
          trialIndex: flatIdx++,
          trialId: `${arm}#seed-${rows[seedIdx].seed}`,
          arm,
          seedIdx,
          seed: rows[seedIdx].seed,
          archivedMetrics: rows[seedIdx].metrics,
        });
      }
    }

    let selectedItems;
    if (options.trialIndex !== undefined) {
      selectedItems = allItems.filter(it => it.trialIndex === Number(options.trialIndex));
      if (selectedItems.length === 0) {
        throw notFoundStudyError(`Trial index ${options.trialIndex} not found in historical archive ${cleanId}.`);
      }
    } else if (options.exhaustive || allItems.length <= 8) {
      selectedItems = allItems;
    } else {
      // Probe seed index 0 across arms first so multi-hundred-trial v1 archives detect engine drift promptly
      selectedItems = allItems.filter(it => it.seedIdx === 0);
    }

    /** @type {Array<{ trialIndex: number, trialId: string, arm: string, seed: string | number, metrics: Record<string, any> }>} */
    const simulated = [];

    if (adapter.kind === "panel-worker") {
      const { panelMapping } = adapter;
      const recipeUrl = new URL(
        `public/cracktro/studies/${panelMapping.templateId}.json`,
        `file://${repoRoot.endsWith("/") ? repoRoot : `${repoRoot}/`}`,
      );
      const modelHref = new URL(panelMapping.model, recipeUrl).href;
      const maxJobs = Math.max(
        1,
        Math.min(
          options.jobs !== undefined ? Math.floor(Number(options.jobs)) : availableParallelism(),
          selectedItems.length,
        ),
      );
      const out = new Array(selectedItems.length);
      const iter = selectedItems.entries();
      await Promise.all(
        Array.from({ length: maxJobs }, async () => {
          for (const [idx, item] of iter) {
            const mapped = panelMapping.policyMap[item.arm];
            if (!mapped) {
              out[idx] = { ...item, metrics: null, unmappedArm: true };
              continue;
            }
            const res = await trialRunner(
              {
                model: modelHref,
                arm: mapped.arm,
                seed: item.seedIdx,
                config: mapped.config,
                steps: panelMapping.steps,
                batchSteps: panelMapping.steps,
              },
              { signal: options.signal },
            );
            const { townSeed: _townSeed, ...numericState } = res.state ?? {};
            out[idx] = {
              trialIndex: item.trialIndex,
              trialId: item.trialId,
              arm: item.arm,
              seed: item.seed,
              metrics: numericState,
            };
          }
        }),
      );
      simulated.push(...out);
    } else {
      for (const item of selectedItems) {
        options.signal?.throwIfAborted?.();
        const subRecipe = {
          policies: { [item.arm]: raw.policies[item.arm] },
          seeds: [String(seeds[item.seedIdx] ?? item.seed)],
        };
        const simOut = legacyMod.simulateArchiveRecipe(subRecipe);
        const row = simOut[item.arm]?.[0];
        simulated.push({
          trialIndex: item.trialIndex,
          trialId: item.trialId,
          arm: item.arm,
          seed: item.seed,
          metrics: row?.metrics ?? {},
        });
      }
    }

    const mismatches = [];
    for (let i = 0; i < selectedItems.length; i++) {
      const item = selectedItems[i];
      const fresh = simulated[i]?.metrics ?? {};
      const metricDiffs = {};
      for (const [k, expectedVal] of Object.entries(item.archivedMetrics ?? {})) {
        const actualVal = Object.hasOwn(fresh, k) ? fresh[k] : null;
        if (!isDeepStrictEqual(actualVal, expectedVal)) {
          metricDiffs[k] = { archived: expectedVal, currentEngine: actualVal };
        }
      }
      if (Object.keys(metricDiffs).length > 0) {
        mismatches.push({
          trialIndex: item.trialIndex,
          trialId: item.trialId,
          arm: item.arm,
          seed: item.seed,
          reason: "historical-engine-drift",
          differingMetrics: Object.keys(metricDiffs),
          sampleDiffs: Object.fromEntries(Object.entries(metricDiffs).slice(0, 5)),
        });
      }
    }

    const matchesOriginal = mismatches.length === 0;
    return {
      runId: cleanId,
      studyId: cleanId,
      templateId: adapter.templateId,
      historical: true,
      recordedCommit: raw.commit ?? null,
      status: matchesOriginal ? "reproduced" : "historical-engine-drift",
      replayedCount: simulated.length,
      totalArchivedTrials: allItems.length,
      matchesOriginal,
      reproducedOnCurrentEngine: matchesOriginal,
      mismatches,
      reason: matchesOriginal
        ? `Re-executed ${simulated.length} archived trial(s) on current engine; all checked observations matched Format v1 archive "${cleanId}".`
        : `Current simulation engine differs from Format v1 archive "${cleanId}" recorded at commit ${raw.commit ?? "unknown"} (${mismatches.length}/${simulated.length} checked trial(s) diverged due to post-archive engine evolution).`,
      trials: simulated,
    };
  }

  /**
   * Deterministically re-execute all trials (or a single `trialIndex`) from `runId`'s manifest
   * and compare bit-for-bit against recorded observations (or diagnose historical Format v1 drift).
   * @param {string} runId
   * @param {{ jobs?: number, trialIndex?: number, signal?: AbortSignal, exhaustive?: boolean }} [options]
   */
  async function replay(runId, options = {}) {
    let rec;
    try {
      rec = store.loadRunRecord(runId);
    } catch (err) {
      if (err instanceof StudyError && err.code === "ERR_NOT_FOUND") {
        return replayHistoricalArchive(runId, options);
      }
      throw err;
    }
    const { manifest, checkpoints } = rec;
    if (manifest.executionContract?.amendment) {
      const { validateMorrisReplay } = await import("./adoption-morris.mjs");
      await validateMorrisReplay(store, baseContext, manifest);
    }
    /** @type {Array<Record<string, any>>} */
    const planItems = options.trialIndex !== undefined
      ? manifest.trialsPlan.filter((/** @type {any} */ t) => t.trialIndex === Number(options.trialIndex))
      : manifest.trialsPlan;

    if (planItems.length === 0) {
      throw notFoundStudyError(`Trial index ${options.trialIndex} not found in run ${runId}.`);
    }

    // Re-resolve local worker URL relative to current repoRoot so portable runs across checkouts work
    const recipeUrl = new URL(`public/cracktro/studies/${manifest.templateId}.json`, `file://${repoRoot.endsWith("/") ? repoRoot : `${repoRoot}/`}`);
    const modelHref = new URL(manifest.design.model, recipeUrl).href;

    const maxJobs = Math.max(
      1,
      Math.min(
        options.jobs !== undefined ? Math.floor(Number(options.jobs)) : availableParallelism(),
        planItems.length,
      ),
    );
    /** @type {Array<Record<string, any>>} */
    const replayed = new Array(planItems.length);
    const iter = planItems.entries();
    await Promise.all(
      Array.from({ length: maxJobs }, () => withAdoptionWorker(manifest.templateId, async slot => {
        for (const [idx, item] of iter) {
          replayed[idx] = await trialRunner(
            {
              model: modelHref,
              arm: item.arm,
              seed: item.seed,
              config: item.config,
              steps: item.steps,
              batchSteps: item.batchSteps,
              trajectory: Array.isArray(checkpoints.get(item.trialIndex)?.trial?.states),
            },
            { signal: options.signal, slot },
          );
        }
      })),
    );

    const mismatches = [];
    for (let i = 0; i < planItems.length; i++) {
      const item = planItems[i];
      const original = checkpoints.get(item.trialIndex)?.trial;
      const fresh = replayed[i];
      if (!original) {
        mismatches.push({ trialIndex: item.trialIndex, trialId: item.trialId, reason: "missing-original-checkpoint" });
      } else if (!isDeepStrictEqual(original, fresh)) {
        mismatches.push({
          trialIndex: item.trialIndex,
          trialId: item.trialId,
          reason: "state-or-position-diverged",
          expectedPosition: original.position,
          actualPosition: fresh.position,
        });
      }
    }

    const current = studyImplementationFingerprint(fileURLToPath(modelHref), fileURLToPath(recipeUrl), repoRoot);
    const implementationMatches = Object.entries(current).every(([key, digest]) =>
      digest && digest === manifest.fingerprints[key]);

    return {
      runId,
      studyId: manifest.studyId,
      templateId: manifest.templateId,
      replayedCount: replayed.length,
      matchesOriginal: mismatches.length === 0,
      implementationMatches,
      currentImplementationDigest: current.implementationDigest,
      mismatches,
      trials: replayed,
    };
  }

  /**
   * Verify provenance manifest hashes, checkpoint digests, on-disk reduction/log integrity,
   * implementation fingerprints, and bit-for-bit deterministic trial reproduction for `runId`
   * (or Format v1 structural & unpack integrity for historical `spec/experiments/<id>.json` records).
   * @param {string} runId
   * @param {{ jobs?: number, signal?: AbortSignal }} [options]
   */
  async function verify(runId, options = {}) {
    let rec;
    try {
      rec = store.loadRunRecord(runId);
    } catch (err) {
      if (err instanceof StudyError && err.code === "ERR_NOT_FOUND") {
        const histRaw = await loadHistoricalRaw(runId, repoRoot);
        if (histRaw) {
          const { cleanId, raw } = histRaw;
          const legacyMod = await import("./legacy-archive.mjs");
          let recipeValid = false;
          let unpackValid = false;
          let unpackedCount = 0;
          /** @type {string | null} */
          let validationDetail = null;
          try {
            legacyMod.validateArchiveRecipe(/** @type {any} */ (raw));
            recipeValid = true;
            const unpacked = legacyMod.unpackArchiveRecord(/** @type {any} */ (raw));
            unpackedCount = Object.values(unpacked).reduce((acc, arr) => acc + arr.length, 0);
            unpackValid = unpackedCount > 0;
          } catch (vErr) {
            validationDetail = /** @type {any} */ (vErr)?.message || String(vErr);
          }
          const commitValid = typeof raw.commit === "string" && /^[0-9a-f]{40}$/.test(raw.commit);
          const versionValid = raw.version === 1;
          const checks = [
            { id: "archive-format-version", ok: versionValid, expected: 1, actual: raw.version ?? null },
            { id: "recorded-commit-sha", ok: commitValid, actual: raw.commit ?? null },
            { id: "archive-recipe-schema", ok: recipeValid, ...(validationDetail && !recipeValid ? { error: validationDetail } : {}) },
            { id: "archive-measurements-unpack", ok: unpackValid, trialsCount: unpackedCount, ...(validationDetail && !unpackValid ? { error: validationDetail } : {}) },
          ];
          return {
            verified: checks.every(c => c.ok),
            runId: cleanId,
            studyId: cleanId,
            historical: true,
            executionStatus: "completed",
            verificationScope: "archive-format-integrity",
            engineParity: "historical-engine-not-reexecuted",
            recordedCommit: raw.commit ?? null,
            recordedNode: raw.node ?? null,
            checks,
            mismatches: [],
          };
        }
      }
      throw err;
    }

    const { manifest, state, checkpoints } = rec;
    const runDir = rec.runDir ?? store.getRunDir(runId);

    const { seedManifestSha256: recomputedSeedSha, definitionSha256: recomputedDefSha } =
      recordedStudyFingerprints(manifest);
    const seedManifestValid = recomputedSeedSha === manifest.fingerprints.seedManifestSha256;
    const definitionManifestValid = recomputedDefSha === manifest.fingerprints.definitionSha256;

    const completeCheckpoints = checkpoints.size === manifest.design.totalTrials;
    const orderedCheckpointTrials = getOrderedCheckpointTrials(rec);

    // Check raw on-disk `trials.jsonl` against verified checkpoints
    let trialsMatch = false;
    const trialsJsonlPath = join(runDir, "trials.jsonl");
    if (existsSync(trialsJsonlPath)) {
      try {
        const rawLines = readFileSync(trialsJsonlPath, "utf8").split("\n").map(l => l.trim()).filter(Boolean);
        const diskTrials = rawLines.map(l => JSON.parse(l));
        trialsMatch = isDeepStrictEqual(diskTrials, orderedCheckpointTrials);
      } catch {
        trialsMatch = false;
      }
    }

    // Check raw on-disk `results.json` against fresh reduction from verified checkpoints + manifest
    let resultsMatch = false;
    const resultsJsonPath = join(runDir, "results.json");
    const expectedResults = recomputeResultsFromRecord(rec);
    if (existsSync(resultsJsonPath) && expectedResults) {
      try {
        const diskResults = JSON.parse(readFileSync(resultsJsonPath, "utf8"));
        resultsMatch = isDeepStrictEqual(stripGeneratedAt(diskResults), stripGeneratedAt(expectedResults));
      } catch {
        resultsMatch = false;
      }
    }

    const replayOutcome = await replay(runId, { jobs: options.jobs, signal: options.signal });

    const checks = [
      { id: "definition-fingerprint", ok: definitionManifestValid, expected: manifest.fingerprints.definitionSha256, actual: recomputedDefSha },
      { id: "seed-manifest-fingerprint", ok: seedManifestValid, expected: manifest.fingerprints.seedManifestSha256, actual: recomputedSeedSha },
      { id: "implementation-fingerprint", ok: replayOutcome.implementationMatches,
        expected: manifest.fingerprints.implementationDigest, actual: replayOutcome.currentImplementationDigest },
      { id: "complete-checkpoints", ok: completeCheckpoints, expected: manifest.design.totalTrials, actual: checkpoints.size },
      { id: "trials-log-integrity", ok: trialsMatch },
      { id: "results-reduction-integrity", ok: resultsMatch },
      { id: "deterministic-replay", ok: replayOutcome.matchesOriginal, mismatches: replayOutcome.mismatches.length },
    ];

    const verified = state.status === "completed" && checks.every(c => c.ok);
    return {
      verified,
      runId,
      studyId: manifest.studyId,
      executionStatus: state.status,
      checks,
      mismatches: replayOutcome.mismatches,
      fingerprints: manifest.fingerprints,
    };
  }

  /**
   * Export a run bundle (`sanitized: true` by default).
   * Unsanitized exports (`sanitized: false`) require an `--out` destination outside the repository
   * checkout and are written atomically with `0o600` permissions.
   * @param {string} runId
   * @param {{ sanitized?: boolean, out?: string }} [options]
   */
  async function exportRun(runId, options = {}) {
    const sanitized = options.sanitized !== false;
    const rec = store.loadRunRecord(runId);
    const orderedTrials = getOrderedCheckpointTrials(rec);
    const verifiedResults = recomputeResultsFromRecord(rec);
    const artifactCatalog = store.listArtifacts(runId);

    if (!sanitized) {
      if (!options.out) {
        throw validationStudyError(
          "Unsanitized export requires an explicit `out` path outside the repository checkout.",
        );
      }
      const rawBundle = {
        schemaVersion: "repotown.study.bundle.v1",
        sanitized: false,
        exportedAt: new Date().toISOString(),
        manifest: rec.manifest,
        state: rec.state,
        results: verifiedResults,
        trials: orderedTrials,
        artifacts: artifactCatalog.artifacts,
      };
      const safePath = writePrivateOutsideRepo(options.out, `${JSON.stringify(rawBundle, null, 2)}\n`, repoRoot);
      return {
        runId,
        sanitized: false,
        mode: "0600",
        outPath: safePath,
        bundle: rawBundle,
      };
    }

    const bundle = createSanitizedBundle({
      manifest: rec.manifest,
      state: rec.state,
      resultsSummary: verifiedResults,
      trials: orderedTrials,
      artifacts: artifactCatalog.artifacts,
    });

    let outPath = null;
    if (options.out) {
      outPath = resolve(cwd, options.out);
      await mkdir(resolve(outPath, ".."), { recursive: true });
      await writeFile(outPath, `${JSON.stringify(bundle, null, 2)}\n`, "utf8");
    }

    return {
      runId,
      sanitized: true,
      ...(outPath ? { outPath } : {}),
      bundle,
    };
  }

  /**
   * Produce shareable GitHub Pages link for a study ID, spec, or run ID.
   * Refuses lossy URL hash sharing when a run or spec uses custom parameter/arm configurations.
   * @param {string | Record<string, any>} idOrRunId
   */
  async function share(idOrRunId) {
    if (typeof idOrRunId === "string") {
      try {
        const rec = store.loadRunRecord(idOrRunId);
        const m = rec.manifest;
        if (manifestHasCustomArmConfigs(m, repoRoot)) {
          throw validationStudyError(
            `Run "${idOrRunId}" (study "${m.studyId}") uses custom parameter or arm configurations that cannot be encoded as a lossless template URL hash; use 'repotown studies export ${idOrRunId} --sanitized' instead.`,
          );
        }
        const seedCount = Array.isArray(m.design?.seeds) ? m.design.seeds.length : 0;
        const armCount = m.design?.arms ? Object.keys(m.design.arms).length : 0;
        if (seedCount > 64 || armCount * seedCount > 128) {
          throw validationStudyError(
            `Run "${idOrRunId}" (${seedCount} seeds, ${armCount * seedCount} trials) exceeds the 64-seed / 128-trial portable browser share-link limit; use 'repotown studies export ${idOrRunId} --sanitized' instead.`,
          );
        }
        const portableSpec = buildPortableSpecFromManifest(m, repoRoot);
        let url;
        try {
          url = shareLink(portableSpec);
        } catch (linkErr) {
          throw validationStudyError(/** @type {any} */ (linkErr)?.message || "Cannot encode study share link.");
        }
        return { id: m.studyId, runId: idOrRunId, shareUrl: url, spec: portableSpec };
      } catch (err) {
        if (!(err instanceof StudyError && err.code === "ERR_NOT_FOUND")) throw err;
      }
    }

    const check = await validateAndResolveStudy(idOrRunId, baseContext);
    if (!check.valid || !check.normalized || !check.resolved) {
      throw validationStudyError(check.errors.map(e => `${e.path}: ${e.message}`).join("; "), check.errors);
    }
    const spec = check.normalized;
    const templateEntry = check.resolved.recipe;
    const resolvedArms = check.resolved.design.arms;
    if (!matchesTemplateArms(check.resolved.definition.template, resolvedArms, templateEntry.arms)) {
      throw validationStudyError(
        `Study "${spec.id}" uses custom parameter overrides that cannot be encoded as a template-only share hash; use 'repotown studies export <RUN_ID> --sanitized' instead.`,
      );
    }
    const resolvedSeedCount = check.resolved.design.seeds.length;
    const armNames = Object.keys(resolvedArms);
    if (resolvedSeedCount > 64 || armNames.length * resolvedSeedCount > 128) {
      throw validationStudyError(
        `Study "${spec.id}" (${resolvedSeedCount} seeds, ${armNames.length * resolvedSeedCount} trials) exceeds the 64-seed / 128-trial portable browser share-link limit; use 'repotown studies export <RUN_ID> --sanitized' instead.`,
      );
    }
    const portable = versionedStudy(check.resolved.definition.template)
      ? buildPortableSpecFromManifest({
        studyId: spec.id,
        templateId: check.resolved.definition.template,
        protocol: { measurementVersion: check.resolved.definition.version },
        design: check.resolved.design,
      }, repoRoot) : {
      id: spec.id,
      ...(spec.measurementVersion !== undefined ? { measurementVersion: spec.measurementVersion } : {}),
      ...(spec.template && spec.template !== spec.id ? { template: spec.template } : {}),
      ...(spec.seeds ? { seeds: spec.seeds } : {}),
      ...(spec.steps ? { steps: spec.steps } : {}),
      ...(spec.arms ? { arms: armNames } : {}),
    };
    let url;
    try {
      url = shareLink(portable);
    } catch (linkErr) {
      throw validationStudyError(/** @type {any} */ (linkErr)?.message || "Cannot encode study share link.");
    }
    return {
      id: spec.id,
      shareUrl: url,
      spec: portable,
    };
  }

  /**
   * Start (or print) a local preview URL for a study or persisted run in `studies.html`.
   * Lazily imports `../server/studies-http.mjs` to preserve the unbuilt-checkout startup invariant!
   * @param {string} [idOrRunId]
   * @param {{ port?: number, printOnly?: boolean }} [options]
   */
  async function open(idOrRunId, options = {}) {
    const requestedPort = options.port !== undefined ? Number(options.port) : 0;
    /** @type {ReturnType<typeof store.loadRunRecord> | null} */
    let persistedRun = null;
    /** @type {string | null} */
    let studyShareHash = null;

    if (idOrRunId) {
      try {
        persistedRun = store.loadRunRecord(idOrRunId);
      } catch (err) {
        if (!(err instanceof StudyError && err.code === "ERR_NOT_FOUND")) throw err;
        const shared = await share(idOrRunId);
        studyShareHash = new URL(shared.shareUrl).hash;
      }
    }

    if (options.printOnly) {
      const displayPort = requestedPort > 0 ? requestedPort : 8080;
      const baseOrigin = `http://127.0.0.1:${displayPort}/`;
      let fullUrl = `${baseOrigin}studies.html`;
      if (persistedRun) {
        const m = persistedRun.manifest;
        const runIdEnc = encodeURIComponent(persistedRun.state.runId);
        const tplEnc = encodeURIComponent(m.templateId ?? m.studyId);
        fullUrl = `${baseOrigin}studies.html?run=${runIdEnc}#${tplEnc}`;
      } else if (studyShareHash) {
        fullUrl = `${baseOrigin}studies.html${studyShareHash}`;
      }
      const relativeUrl = fullUrl.slice(baseOrigin.length);
      return {
        url: fullUrl,
        relativeUrl,
        port: displayPort,
        serverStarted: false,
      };
    }

    const { createStudiesHttp } = await import("../server/studies-http.mjs");
    const studiesHttp = createStudiesHttp({ cwd, env, service });
    const { server, port } = await startPreviewServer(join(repoRoot, "public"), requestedPort, {
      studiesHttp,
    });
    const baseOrigin = `http://127.0.0.1:${port}/`;
    let fullUrl = `${baseOrigin}studies.html#studies=${encodeURIComponent(studiesHttp.token)}`;
    if (persistedRun) {
      const m = persistedRun.manifest;
      const runIdEnc = encodeURIComponent(persistedRun.state.runId);
      const tplEnc = encodeURIComponent(m.templateId ?? m.studyId);
      const tokEnc = encodeURIComponent(studiesHttp.token);
      fullUrl = `${baseOrigin}studies.html?run=${runIdEnc}#${tplEnc}&studies=${tokEnc}`;
    } else if (studyShareHash) {
      const cleanHash = studyShareHash.replace(/^#/, "");
      fullUrl = `${baseOrigin}studies.html#${cleanHash ? `${cleanHash}&` : ""}studies=${encodeURIComponent(studiesHttp.token)}`;
    }
    const relativeUrl = fullUrl.slice(baseOrigin.length);

    return {
      url: fullUrl,
      relativeUrl,
      port,
      token: studiesHttp.token,
      endpoint: studiesHttp.endpoint,
      serverStarted: true,
      server,
      close: () => new Promise(res => {
        studiesHttp.close();
        server.close(() => res(undefined));
      }),
    };
  }

  const service = {
    cwd,
    repoRoot,
    list,
    search,
    describe,
    schema,
    capabilities,
    /** @param {{runId?: string, [key: string]: unknown}} trace */
    async workshop(trace = {}) {
      if (!isObject(trace)) throw validationStudyError("Workshop trace must be an object.");
      const { runId, ...input } = trace;
      const { replayWorkshop, workshopLimitations } = await import("../engine/gameplay.js");
      let report;
      try {
        report = replayWorkshop(input).report;
      } catch (error) {
        throw validationStudyError(error.message);
      }
      const scientificContext = workshopLimitations(report.game, catalog.get("going-viral"));
      const enrichedReport = { ...report, scientificContext };
      if (runId == null) return enrichedReport;
      const record = store.loadRunRecord(runId);
      if (record.manifest.templateId !== "going-viral" || record.manifest.protocol.measurementVersion !== 3)
        throw validationStudyError("Select a matching gameplay study and measurement version.");
      const { defineGame, gameSettings } = await import("../engine/gameplay-definition.js");
      const synthetic = getOrderedCheckpointTrials(record).filter(trial => {
        const cfg = record.manifest.design.arms[trial.arm];
        return trial.seed === report.seed && trial.position?.step === report.current.week &&
          isDeepStrictEqual(defineGame(JSON.parse(cfg.definition)), report.game) &&
          isDeepStrictEqual(gameSettings(report.game, cfg), report.settings);
      }).map(({ arm, state }) => ({ arm, state }));
      if (!synthetic.length) throw validationStudyError("No synthetic rows match the game, settings, seed and cutoff.");
      return { ...enrichedReport, comparison: { runId, synthetic } };
    },
    create,
    validate,
    importWorkload,
    register,
    plan,
    estimate,
    run,
    runs,
    status,
    inspectRun: (/** @type {string} */ runId) => store.loadRunRecord(runId),
    events,
    logs,
    cancel,
    resume,
    retry,
    results,
    adoptionCohort,
    async adoptionPanels(runIds, point, calibration = false, structural = false) {
      if (structural && calibration) throw validationStudyError("Choose either structural or calibration panels.");
      const design = structural ? (await import("./adoption-structural.mjs")).structuralPanels() : calibration
        ? (await import("./adoption-calibration.mjs")).calibrationPanels()
        : (await import("./adoption-panels.mjs")).adoptionPanels(repoRoot);
      if (point !== undefined) {
        if (!Object.hasOwn(design.specs, point)) throw validationStudyError("Unknown adoption panel point.");
        return design.specs[point];
      }
      if (!runIds) return design;
      if (structural && "protocol" in design) {
        const { analyzeStructural } = await import("./adoption-structural-report.mjs");
        return analyzeStructural(design, runIds, store.loadRunRecord);
      }
      if ("protocol" in design) {
        const { analyzeCalibration } = await import("./adoption-calibration-report.mjs");
        return analyzeCalibration(design, runIds, store.loadRunRecord);
      }
      const { analyzeMechanisms } = await import("./adoption-mechanisms.mjs");
      return analyzeMechanisms(design, runIds, store.loadRunRecord);
    },
    /** @param {{ point?: string, runIds?: string[], section?: string }} request */
    async adoptionCalibration({ point, runIds, section }) {
      if (point !== undefined && (typeof point !== "string" || runIds !== undefined) ||
          (section !== undefined) !== (runIds !== undefined) ||
          runIds !== undefined && (!Array.isArray(runIds) || runIds.some(id => typeof id !== "string") ||
            typeof section !== "string"))
        throw validationStudyError("Specify one calibration point or a result section and all completed run IDs.");
      const report = await this.adoptionPanels(runIds, point, true);
      if (point !== undefined) return report;
      if (!runIds) return { protocol: report.protocol, points: Object.keys(report.specs) };
      if (!Object.hasOwn(report, section)) throw validationStudyError("Unknown calibration result section.");
      return { protocol: report.protocol, scope: report.scope, [section]: report[section] };
    },
    async adoptionMorris(options = {}) {
      const { adoptionMorris } = await import("./adoption-morris.mjs");
      return adoptionMorris(store, baseContext, options);
    },
    metrics,
    compare,
    explain,
    diagnose,
    artifacts,
    replay,
    verify,
    export: exportRun,
    share,
    open,
    // Advanced research operations (programmatic & CLI passthrough)
    advanced: runAdvancedProgrammatic,
    advancedCli: invokeAdvancedCli,
    forecast: (/** @type {Record<string, any>} */ params) => runAdvancedProgrammatic("forecast", params),
    optimize: (/** @type {Record<string, any>} */ params) => runAdvancedProgrammatic("optimize", params),
    calibrate: (/** @type {Record<string, any>} */ params) => runAdvancedProgrammatic("calibrate", params),
    reconstruct: (/** @type {Record<string, any>} */ params) => runAdvancedProgrammatic("reconstruct", params),
    predictive: (/** @type {Record<string, any>} */ params) => runAdvancedProgrammatic("predictive", params),
    adequacy: (/** @type {Record<string, any>} */ params) => runAdvancedProgrammatic("adequacy", params),
    intervene: (/** @type {Record<string, any>} */ params) => runAdvancedProgrammatic("intervene", params),
    pilot: (/** @type {Record<string, any>} */ params) => runAdvancedProgrammatic("pilot", params),
    research: (/** @type {Record<string, any>} */ params) => runAdvancedProgrammatic("research", params),
    twin: (/** @type {Record<string, any>} */ params) => runAdvancedProgrammatic("twin", params),
  };

  return service;
}
