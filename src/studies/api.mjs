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
import { catalog, shareLink } from "../../public/studies.js";
import { ADVANCED_OPERATIONS, invokeAdvancedCli, runAdvancedProgrammatic } from "./advanced.mjs";
import {
  buildStudyJsonSchema,
  conflictStudyError,
  createStudyVariant,
  listStudyCatalog,
  notFoundStudyError,
  registerStudySpec,
  StudyError,
  validateAndResolveStudy,
  validationStudyError,
} from "./definitions.mjs";
import { STUDY_EVENT_TYPES } from "./events.mjs";
import { buildStudyExecutionPlan } from "./planner.mjs";
import {
  createSanitizedBundle,
  sha256File,
  sha256Hex,
  writePrivateOutsideRepo,
} from "./provenance.mjs";
import {
  buildMetricsMetadata,
  compareMetricSeries,
  diagnoseStudyRun,
  evaluateScientificOutcome,
  explainStudyResults,
  extractMetricSeries,
  reduceStudyResults,
} from "./semantics.mjs";
import {
  createRunsStore,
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

/**
 * Attempt to load a historical experiment record from `src/studies/legacy-archive.mjs` (if merged)
 * with a clean built-in fallback reading `spec/experiments/<id>.json`.
 * @param {string} id
 * @param {string} repoRoot
 */
async function loadHistoricalExperimentRecord(id, repoRoot) {
  const cleanId = String(id).replace(/\.json$/, "").trim();
  if (!/^[a-z0-9][a-z0-9-]{0,95}$/i.test(cleanId)) return null;

  // Dynamic import of optional sibling module `src/studies/legacy-archive.mjs`
  try {
    const legacyModulePath = "./legacy-archive.mjs";
    const legacyMod = await import(legacyModulePath);
    const loader = legacyMod.loadLegacyExperiment
      ?? legacyMod.readLegacyExperiment
      ?? legacyMod.getLegacyExperiment
      ?? legacyMod.resolveHistoricalExperiment;
    if (typeof loader === "function") {
      const loaded = await loader(cleanId, { repoRoot });
      if (loaded) return normalizeHistoricalToRecord(cleanId, loaded);
    }
  } catch {
    // Module not yet merged or record not in helper; fall back to direct spec/experiments lookup
  }

  const expPath = join(repoRoot, "spec/experiments", `${cleanId}.json`);
  if (!existsSync(expPath)) return null;
  const raw = JSON.parse(readFileSync(expPath, "utf8"));
  return normalizeHistoricalToRecord(cleanId, raw);
}

/**
 * Normalize a `spec/experiments/<id>.json` record into virtual trials & reduced study results.
 * @param {string} id
 * @param {Record<string, any>} raw
 */
function normalizeHistoricalToRecord(id, raw) {
  if (raw.results && raw.trials) return raw;
  const measurements = raw.measurements ?? {};
  const armNames = Object.keys(measurements);
  const seeds = Array.isArray(raw.seeds) ? raw.seeds : [];
  const firstArmObj = armNames.length ? (measurements[armNames[0]] ?? {}) : {};
  const metricNames = Object.keys(firstArmObj).filter(k => Array.isArray(firstArmObj[k]));
  const metricsMeta = buildMetricsMetadata({ id, metrics: metricNames });

  const trials = [];
  for (const arm of armNames) {
    const armMetrics = measurements[arm] ?? {};
    const rowCount = seeds.length || (metricNames.length ? (armMetrics[metricNames[0]]?.length ?? 0) : 0);
    for (let i = 0; i < rowCount; i++) {
      const seed = seeds[i] ?? i;
      /** @type {Record<string, any>} */
      const state = {};
      for (const m of metricNames) {
        const val = armMetrics[m]?.[i];
        if (typeof val === "number") state[m] = val;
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

  const results = reduceStudyResults({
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

  return {
    runId: raw.id ?? id,
    historical: true,
    source: "spec/experiments",
    commit: raw.commit ?? null,
    node: raw.node ?? null,
    finding: raw.finding ?? null,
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
 * Start a lightweight local preview HTTP server rooted at `<repoRoot>/public`.
 * @param {string} publicRoot
 * @param {number} [port]
 * @returns {Promise<{ server: import("node:http").Server, port: number }>}
 */
function startPreviewServer(publicRoot, port = 0) {
  const server = createServer((req, res) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url ?? "/", "http://127.0.0.1").pathname);
    } catch {
      res.writeHead(400).end();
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
   *   limit?: number,
   *   offset?: number,
   *   fields?: string[] | string
   * }} [options]
   */
  async function list(options = {}) {
    const all = await listStudyCatalog({
      cwd,
      repoRoot,
      env,
      source: options.source,
      includeLocal: options.includeLocal,
      query: options.query,
    });
    const offset = Math.max(0, Number(options.offset ?? 0) || 0);
    const limit = Math.max(1, Math.min(200, Number(options.limit ?? 100) || 100));
    const slice = all.slice(offset, offset + limit).map(item => projectFields(item, options.fields));
    return {
      studies: slice,
      total: all.length,
      limit,
      offset,
    };
  }

  /**
   * Keyword search across studies.
   * @param {{ query: string, limit?: number, offset?: number, fields?: string[] | string }} options
   */
  async function search(options) {
    const query = String(options?.query ?? "").trim();
    if (!query) {
      throw validationStudyError("Search requires a non-empty `query` string.");
    }
    const res = await list({
      query,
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
        "run", "runs", "status", "events", "logs",
        "cancel", "resume", "retry",
        "results", "metrics", "compare", "explain", "diagnose",
        "artifacts", "replay", "verify", "export", "share", "open",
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
   *   budget?: Record<string, any>
   * }} [options]
   */
  async function plan(idOrSpec, options = {}) {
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
    return buildStudyExecutionPlan(check.resolved, {
      jobs: options.jobs,
      budget: options.budget,
      historicalRuns,
    });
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
    return store.startRun(check.resolved, options);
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
    const summary = loaded.results ?? reduceStudyResults({
      studyId: loaded.manifest?.studyId ?? loaded.state.studyId,
      templateId: loaded.manifest?.templateId ?? loaded.state.templateId,
      title: loaded.manifest?.title ?? loaded.state.studyId,
      question: loaded.manifest?.protocol?.question ?? "",
      executionStatus: loaded.state.status,
      armNames: Object.keys(loaded.manifest?.design?.arms ?? {}),
      seeds: loaded.manifest?.design?.seeds ?? [],
      referenceArm: loaded.manifest?.protocol?.referenceArm ?? "reference",
      metricsMeta: loaded.manifest?.studyMetadata?.metricsMeta ?? [],
      trials: loaded.trials,
    });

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
      historical: Boolean(loaded.historical),
      executionStatus: loaded.state.status,
      scientificOutcome: summary.scientificOutcome,
      referenceArm: summary.referenceArm,
      armNames: summary.armNames,
      seeds: summary.seeds,
      trialCount: loaded.trials.length,
      expectedTrials: summary.expectedTrials,
      metrics: filteredMetrics,
      arms: filteredArms,
      comparisons: filteredComparisons,
    };

    if (options.includeTrials) {
      const matchingTrials = armFilter
        ? loaded.trials.filter((/** @type {any} */ t) => t.arm === armFilter)
        : loaded.trials;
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
      metrics: res.metrics,
      arms: res.arms,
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
    const sumA = recA.results;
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
      const refArm = options.referenceArm ?? options.armA ?? sumA.referenceArm;
      const targetArms = runB && runB !== runA
        ? [runB]
        : options.armB
          ? [options.armB]
          : sumA.armNames.filter((/** @type {string} */ a) => a !== refArm);

      if (!sumA.armNames.includes(refArm)) {
        throw notFoundStudyError(`Reference arm "${refArm}" not found in ${runA}.`);
      }
      const metricsList = sumA.metrics.filter((/** @type {any} */ m) => !metricSubset || metricSubset.has(m.name));
      const entryLike = { id: sumA.templateId || sumA.studyId, metrics: metricsList.map((/** @type {any} */ m) => m.name) };
      const refTrials = recA.trials.filter((/** @type {any} */ t) => t.arm === refArm);

      const comparisons = targetArms.map((/** @type {string} */ candArm) => {
        if (!sumA.armNames.includes(candArm)) {
          throw notFoundStudyError(`Candidate arm "${candArm}" not found in ${runA}.`);
        }
        const candTrials = recA.trials.filter((/** @type {any} */ t) => t.arm === candArm);
        /** @type {Record<string, any>} */
        const mComp = {};
        for (const meta of metricsList) {
          const refSeries = extractMetricSeries(entryLike, refTrials, meta);
          const candSeries = extractMetricSeries(entryLike, candTrials, meta);
          mComp[meta.name] = compareMetricSeries(refSeries.bySeed, candSeries.bySeed, meta, {
            seedKey: `intra:${runA}:${refArm}:${candArm}:${meta.name}`,
          });
        }
        return {
          referenceArm: refArm,
          candidateArm: candArm,
          metrics: mComp,
        };
      });

      const outcome = evaluateScientificOutcome({
        executionStatus: recA.state.status,
        armNames: [refArm, ...targetArms],
        referenceArm: refArm,
        metricsMeta: metricsList,
        armSummaries: sumA.arms,
        comparisons,
      });

      return {
        mode: "intra-run",
        runA,
        runB: runA,
        studyId: sumA.studyId,
        referenceArm: refArm,
        candidateArms: targetArms,
        comparisons,
        regressions: comparisons.flatMap((/** @type {any} */ c) =>
          Object.values(c.metrics)
            .filter((/** @type {any} */ m) => m.directionallyRegressed)
            .map((/** @type {any} */ m) => ({ arm: c.candidateArm, metric: m.metric, delta: m.delta, ci95: m.ci95 })),
        ),
        scientificOutcome: outcome,
      };
    }

    // Cross-run comparison: compare shared arms (or explicit armA vs armB) between runA (baseline) and runB (candidate)
    const sumB = recB.results;
    const sharedMetrics = sumA.metrics.filter(
      (/** @type {any} */ m) =>
        sumB.metrics.some((/** @type {any} */ mb) => mb.name === m.name) &&
        (!metricSubset || metricSubset.has(m.name)),
    );
    if (sharedMetrics.length === 0) {
      throw validationStudyError(`Runs ${runA} and ${runB} share no common metrics to compare.`);
    }

    const entryLike = { id: sumB.templateId || sumB.studyId, metrics: sharedMetrics.map((/** @type {any} */ m) => m.name) };
    const armPairs = options.armA || options.armB
      ? [[options.armA ?? options.referenceArm ?? sumA.referenceArm, options.armB ?? options.armA ?? sumB.referenceArm]]
      : sumA.armNames
        .filter((/** @type {string} */ a) => sumB.armNames.includes(a))
        .map((/** @type {string} */ a) => [a, a]);

    if (armPairs.length === 0) {
      armPairs.push([options.referenceArm ?? sumA.referenceArm, sumB.referenceArm]);
    }

    const comparisons = armPairs.map(([armInA, armInB]) => {
      const trialsA = recA.trials.filter((/** @type {any} */ t) => t.arm === armInA);
      const trialsB = recB.trials.filter((/** @type {any} */ t) => t.arm === armInB);
      /** @type {Record<string, any>} */
      const mComp = {};
      for (const meta of sharedMetrics) {
        const sA = extractMetricSeries(entryLike, trialsA, meta);
        const sB = extractMetricSeries(entryLike, trialsB, meta);
        mComp[meta.name] = compareMetricSeries(sA.bySeed, sB.bySeed, meta, {
          seedKey: `cross:${runA}:${armInA}:${runB}:${armInB}:${meta.name}`,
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
    const syntheticArmSummaries = {
      [comparisons[0].referenceArm]: sumA.arms[armPairs[0][0]] ?? {},
      ...Object.fromEntries(comparisons.map(c => [c.candidateArm, sumB.arms[c.armB] ?? {}])),
    };
    const outcome = evaluateScientificOutcome({
      executionStatus: bothCompleted ? "completed" : "incomplete",
      armNames: [comparisons[0].referenceArm, ...comparisons.map(c => c.candidateArm)],
      referenceArm: comparisons[0].referenceArm,
      metricsMeta: sharedMetrics,
      armSummaries: syntheticArmSummaries,
      comparisons,
    });

    return {
      mode: "cross-run",
      runA,
      runB: /** @type {string} */ (runB),
      studyA: sumA.studyId,
      studyB: sumB.studyId,
      comparisons,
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

  /**
   * Audience-tailored explanation (`player`, `developer`, `researcher`) of `runId`.
   * @param {string} runId
   * @param {{ audience?: "player" | "developer" | "researcher" }} [options]
   */
  async function explain(runId, options = {}) {
    const loaded = await loadRunOrArchive(runId);
    if (!loaded.results) {
      throw conflictStudyError(`Run ${runId} has no observations yet (status: ${loaded.state.status}).`);
    }
    return explainStudyResults(loaded.results, {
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
    return diagnoseStudyRun(loaded.state, loaded.results);
  }

  /**
   * List persisted artifacts and SHA-256 digests for `runId`.
   * @param {string} runId
   */
  function artifacts(runId) {
    return store.listArtifacts(runId);
  }

  /**
   * Deterministically re-execute all trials (or a single `trialIndex`) from `runId`'s manifest
   * and compare bit-for-bit against recorded observations.
   * @param {string} runId
   * @param {{ jobs?: number, trialIndex?: number, signal?: AbortSignal }} [options]
   */
  async function replay(runId, options = {}) {
    const rec = store.loadRunRecord(runId);
    const { manifest, checkpoints } = rec;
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
      Array.from({ length: maxJobs }, async () => {
        for (const [idx, item] of iter) {
          replayed[idx] = await trialRunner(
            {
              model: modelHref,
              arm: item.arm,
              seed: item.seed,
              config: item.config,
              steps: item.steps,
              batchSteps: item.batchSteps,
            },
            { signal: options.signal },
          );
        }
      }),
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

    const currentWorkerSha = sha256File(fileURLToPath(new URL(manifest.design.model, recipeUrl)));
    const implementationMatches = currentWorkerSha === manifest.fingerprints.workerSha256;

    return {
      runId,
      studyId: manifest.studyId,
      templateId: manifest.templateId,
      replayedCount: replayed.length,
      matchesOriginal: mismatches.length === 0,
      implementationMatches,
      mismatches,
      trials: replayed,
    };
  }

  /**
   * Verify provenance manifest hashes, checkpoint digests, implementation fingerprints,
   * and bit-for-bit deterministic trial reproduction for `runId`.
   * @param {string} runId
   * @param {{ jobs?: number, signal?: AbortSignal }} [options]
   */
  async function verify(runId, options = {}) {
    const rec = store.loadRunRecord(runId);
    const { manifest, state, checkpoints } = rec;

    const expectedSeedManifest = manifest.trialsPlan.map((/** @type {any} */ t) => ({
      trialIndex: t.trialIndex,
      trialId: t.trialId,
      arm: t.arm,
      seed: t.seed,
      steps: t.steps,
      configSha256: sha256Hex(t.config),
    }));
    const recomputedSeedSha = sha256Hex(expectedSeedManifest);
    const seedManifestValid = recomputedSeedSha === manifest.fingerprints.seedManifestSha256;

    const recomputedDefSha = sha256Hex({
      templateId: manifest.templateId,
      studyId: manifest.studyId,
      measurementVersion: manifest.protocol.measurementVersion,
      model: manifest.design.model,
      steps: manifest.design.steps,
      batchSteps: manifest.design.batchSteps,
      seeds: manifest.design.seeds,
      arms: manifest.design.arms,
    });
    const definitionManifestValid = recomputedDefSha === manifest.fingerprints.definitionSha256;

    const recipePath = join(repoRoot, "public/cracktro/studies", `${manifest.templateId}.json`);
    const workerPath = join(repoRoot, "public/cracktro/studies", manifest.design.model.replace(/^\.\//, ""));
    const currentWorkerSha = sha256File(workerPath);
    const currentRecipeSha = sha256File(recipePath);
    const implementationMatches = currentWorkerSha === manifest.fingerprints.workerSha256 &&
      currentRecipeSha === manifest.fingerprints.recipeSha256;

    const completeCheckpoints = checkpoints.size === manifest.design.totalTrials;
    const replayOutcome = await replay(runId, { jobs: options.jobs, signal: options.signal });

    const checks = [
      { id: "definition-fingerprint", ok: definitionManifestValid, expected: manifest.fingerprints.definitionSha256, actual: recomputedDefSha },
      { id: "seed-manifest-fingerprint", ok: seedManifestValid, expected: manifest.fingerprints.seedManifestSha256, actual: recomputedSeedSha },
      { id: "implementation-fingerprint", ok: implementationMatches, expected: manifest.fingerprints.workerSha256, actual: currentWorkerSha },
      { id: "complete-checkpoints", ok: completeCheckpoints, expected: manifest.design.totalTrials, actual: checkpoints.size },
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
        results: rec.results,
        trials: rec.trials,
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
      resultsSummary: rec.results,
      trials: rec.trials,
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
   * @param {string | Record<string, any>} idOrRunId
   */
  async function share(idOrRunId) {
    if (typeof idOrRunId === "string") {
      try {
        const rec = store.loadRunRecord(idOrRunId);
        const m = rec.manifest;
        const portableSpec = {
          id: m.studyId,
          ...(m.studyId !== m.templateId ? { template: m.templateId } : {}),
          seeds: m.design.seeds,
          steps: m.design.steps,
          arms: Object.keys(m.design.arms),
        };
        const url = shareLink(portableSpec);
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
    const armNames = Array.isArray(spec.arms) ? spec.arms : Object.keys(spec.arms ?? templateEntry.arms);
    const canUsePortableHash = !spec.parameters && armNames.every(name => Object.hasOwn(templateEntry.arms, name));
    if (!canUsePortableHash) {
      throw validationStudyError(
        `Study "${spec.id}" uses custom parameter overrides that cannot be encoded as a template-only share hash; use 'repotown studies export <RUN_ID> --sanitized' instead.`,
      );
    }
    const portable = {
      id: spec.id,
      ...(spec.template ? { template: spec.template } : {}),
      ...(spec.seeds ? { seeds: spec.seeds } : {}),
      ...(spec.steps ? { steps: spec.steps } : {}),
      ...(spec.arms ? { arms: armNames } : {}),
    };
    return {
      id: spec.id,
      shareUrl: shareLink(portable),
      spec: portable,
    };
  }

  /**
   * Start (or print) a local preview URL for a study or persisted run in `studies.html`.
   * @param {string} [idOrRunId]
   * @param {{ port?: number, printOnly?: boolean }} [options]
   */
  async function open(idOrRunId, options = {}) {
    let suffix = "studies.html";
    if (idOrRunId) {
      try {
        const rec = store.loadRunRecord(idOrRunId);
        suffix = `studies.html?run=${encodeURIComponent(rec.state.runId)}#${encodeURIComponent(rec.manifest.templateId)}`;
      } catch {
        const shared = await share(idOrRunId);
        const hash = new URL(shared.shareUrl).hash;
        suffix = `studies.html${hash}`;
      }
    }

    const requestedPort = options.port !== undefined ? Number(options.port) : 0;
    if (options.printOnly) {
      const displayPort = requestedPort > 0 ? requestedPort : 8080;
      return {
        url: `http://127.0.0.1:${displayPort}/${suffix}`,
        relativeUrl: suffix,
        port: displayPort,
        serverStarted: false,
      };
    }

    const { server, port } = await startPreviewServer(join(repoRoot, "public"), requestedPort);
    return {
      url: `http://127.0.0.1:${port}/${suffix}`,
      relativeUrl: suffix,
      port,
      serverStarted: true,
      server,
      close: () => new Promise(res => server.close(() => res(undefined))),
    };
  }

  return {
    cwd,
    repoRoot,
    list,
    search,
    describe,
    schema,
    capabilities,
    create,
    validate,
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
}
