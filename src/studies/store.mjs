// Persistent `.repotown/runs/<runId>/` store, file locking, idempotency, per-trial
// checkpointing, cancellation propagation, budget enforcement, stale PID recovery,
// deterministic resume/retry, and artifact catalog.
// NOTE: Lazy-loads CracktroSim only when executing trials; never imports public/engine/* at top level.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { availableParallelism } from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { Worker } from "node:worker_threads";
import {
  budgetStudyError,
  conflictStudyError,
  notFoundStudyError,
  StudyError,
  validationStudyError,
} from "./definitions.mjs";
import { createRunObserver, readRunEvents, readRunLogs } from "./events.mjs";
import { createStudyOtelExporter } from "./otel.mjs";
import { buildProvenanceManifest, METRIC_DEPENDENCY_GRAPH_VERSION, sha256File, sha256Hex } from "./provenance.mjs";
import { reduceStudyResults } from "./semantics.mjs";

export const RUN_LIFECYCLE_STATES = Object.freeze([
  "planned",
  "queued",
  "running",
  "checkpointed",
  "paused",
  "completed",
  "cancelled",
  "interrupted",
  "failed",
]);

const TERMINAL_STATES = new Set(["completed", "cancelled", "failed"]);
const RESUMABLE_STATES = new Set(["planned", "queued", "checkpointed", "paused", "interrupted", "cancelled", "failed"]);

const DAEMON_PATH = fileURLToPath(new URL("./daemon.mjs", import.meta.url));
const WORKER_SCRIPT_URL = new URL("../../scripts/study-worker.mjs", import.meta.url);
const PUBLIC_STUDIES_DIR_URL = new URL("../../public/cracktro/studies/", import.meta.url);

/**
 * Check whether an OS process PID is currently alive.
 * @param {number | null | undefined} pid
 */
export function isProcessAlive(pid) {
  if (typeof pid !== "number" || !Number.isInteger(pid) || pid <= 0) return false;
  if (pid === process.pid) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return /** @type {any} */ (err)?.code === "EPERM";
  }
}

/**
 * Sleep helper.
 * @param {number} ms
 */
const sleep = ms => new Promise(r => setTimeout(r, ms));

/**
 * Atomic JSON file write via sibling temp file + rename.
 * @param {string} targetPath
 * @param {unknown} data
 */
export function writeJsonAtomic(targetPath, data) {
  mkdirSync(resolve(targetPath, ".."), { recursive: true });
  const tempPath = `${targetPath}.${process.pid}.${randomUUID()}.tmp`;
  writeFileSync(tempPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  renameSync(tempPath, targetPath);
}

/**
 * Read JSON file safely.
 * @param {string} targetPath
 */
export function readJsonFile(targetPath) {
  return JSON.parse(readFileSync(targetPath, "utf8"));
}

/**
 * Execute an async critical section under an exclusive filesystem lock file,
 * automatically recovering stale locks left by dead processes.
 * @template T
 * @param {string} lockPath
 * @param {() => Promise<T> | T} fn
 * @param {{ timeoutMs?: number }} [options]
 * @returns {Promise<T>}
 */
export async function withFileLock(lockPath, fn, options = {}) {
  const timeoutMs = options.timeoutMs ?? 10000;
  mkdirSync(resolve(lockPath, ".."), { recursive: true });
  const deadline = Date.now() + timeoutMs;
  let acquired = false;

  while (!acquired) {
    try {
      const fd = openSync(lockPath, "wx", 0o600);
      try {
        writeFileSync(fd, JSON.stringify({ pid: process.pid, createdAt: Date.now() }));
      } finally {
        closeSync(fd);
      }
      acquired = true;
    } catch (err) {
      if (/** @type {any} */ (err)?.code !== "EEXIST") throw err;
      try {
        const info = JSON.parse(readFileSync(lockPath, "utf8"));
        if (!isProcessAlive(info?.pid) && Date.now() - (info?.createdAt ?? 0) > 50) {
          try { unlinkSync(lockPath); } catch {}
          continue;
        }
      } catch {
        // Torn lock file: wait briefly then check age
        try {
          const st = statSync(lockPath);
          if (Date.now() - st.mtimeMs > 5000) unlinkSync(lockPath);
        } catch {}
      }
      if (Date.now() >= deadline) {
        throw conflictStudyError(`Timed out acquiring lock: ${lockPath}`);
      }
      await sleep(15);
    }
  }

  try {
    return await fn();
  } finally {
    try { unlinkSync(lockPath); } catch {}
  }
}

/**
 * Validate a run identifier to prevent path traversal.
 * @param {string} runId
 */
export function assertValidRunId(runId) {
  if (typeof runId !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{1,95}$/.test(runId)) {
    throw validationStudyError(`Invalid run ID "${runId}".`);
  }
  return runId;
}

/**
 * Generate a sortable, collision-free run ID (`run-<timestamp>-<studySlug>-<rand>`).
 * @param {string} studyId
 */
export function generateRunId(studyId) {
  const slug = String(studyId || "study").replace(/[^a-z0-9-]/gi, "-").slice(0, 24);
  const stamp = new Date().toISOString().replace(/[-:T.Z]/g, "").slice(0, 14);
  return `run-${stamp}-${slug}-${randomUUID().slice(0, 8)}`;
}

function openTrialWorker(model) {
  const thread = new Worker(WORKER_SCRIPT_URL, { workerData: model, execArgv: [] });
  const events = new EventTarget();
  const exited = new Promise(resolveExit => thread.once("exit", resolveExit));
  thread.on("message", data => events.dispatchEvent(new MessageEvent("message", { data })));
  thread.on("error", error => events.dispatchEvent(Object.assign(new Event("error"), { error })));
  thread.on("messageerror", () => events.dispatchEvent(new Event("messageerror")));
  return Object.assign(events, {
    exited,
    postMessage: (/** @type {any} */ message) => thread.postMessage(message),
    terminate: () => thread.terminate(),
  });
}

// Reuse only the adoption worker's immutable module graph. Reset invokes the
// simulator's normal init with the next planned seed and complete config.
export async function withAdoptionWorker(template, run) {
  if (template !== "agent-adoption-verification") return run(undefined);
  const slot = { worker: null, sim: null, uses: 0 };
  try {
    return await run(slot);
  } finally {
    if (slot.worker) await slot.worker.terminate();
  }
}

/**
 * Execute a single CracktroSim trial inside a dedicated Node worker thread,
 * honoring `AbortSignal` by terminating the worker immediately on abort.
 * @param {{
 *   model: string,
 *   arm: string,
 *   seed: number,
 *   config: Record<string, any>,
 *   steps: number,
 *   batchSteps?: number,
 *   trajectory?: boolean
 * }} trial
 * @param {{
 *   slot?: {worker: ReturnType<typeof openTrialWorker> | null, sim: ReturnType<typeof import("../../public/cracktro/sim.js").default.create> | null, uses: number},
 *   signal?: AbortSignal,
 *   onProgress?: (step: number, totalSteps: number) => void
 * }} [opts]
 */
export async function executeTrialInWorker(trial, opts = {}) {
  const { model, arm, seed, config, steps, batchSteps = steps, trajectory = false } = trial;
  if (!model.startsWith("file:")) {
    throw validationStudyError("Study models must resolve to local file: URLs.");
  }
  if (opts.signal?.aborted) {
    const abortErr = new Error("Trial aborted");
    abortErr.name = "AbortError";
    throw abortErr;
  }

  const [{ default: CracktroSim }, { observeTrial, waitForSnapshot }] = await Promise.all([
    import("../../public/cracktro/sim.js"),
    import("../../public/cracktro/studies/study.js"),
  ]);

  const slot = opts.slot;
  const workerAdapter = slot?.worker ?? openTrialWorker(model);
  let aborted = false;
  /** @type {(() => void) | null} */
  let onAbort = null;
  const abortPromise = opts.signal
    ? new Promise((_, reject) => {
      onAbort = () => {
        if (aborted) return;
        aborted = true;
        const abortErr = new Error("Trial cancelled");
        abortErr.name = "AbortError";
        workerAdapter.dispatchEvent(Object.assign(new Event("error"), { error: abortErr }));
        workerAdapter.terminate().catch(() => {});
        reject(abortErr);
      };
      if (opts.signal.aborted) onAbort();
      else opts.signal.addEventListener("abort", onAbort, { once: true });
    })
    : null;
  abortPromise?.catch(() => {});

  const sim = slot?.sim ?? CracktroSim.create({ worker: () => workerAdapter, config, seed, timeout: 60000 });
  let keep = false;
  try {
    const ready = slot?.sim ? sim.reset({ config, seed }).then(() => waitForSnapshot(sim, 0)) : sim.ready;
    await (abortPromise ? Promise.race([ready, abortPromise]) : ready);
    if (aborted || opts.signal?.aborted) {
      const abortErr = new Error("Trial cancelled");
      abortErr.name = "AbortError";
      throw abortErr;
    }
    const observed = observeTrial(sim, steps, batchSteps, trajectory);
    const { position, state, states } = await (abortPromise ? Promise.race([observed, abortPromise]) : observed);
    opts.onProgress?.(position.step, steps);
    if (slot && ++slot.uses < 32) {
      slot.worker = workerAdapter;
      slot.sim = sim;
      keep = true;
    }
    return {
      arm,
      seed,
      config,
      position,
      state,
      ...(trajectory ? { states } : {}),
    };
  } catch (err) {
    if (aborted || opts.signal?.aborted || /** @type {any} */ (err)?.name === "AbortError") {
      const abortErr = new Error("Trial cancelled");
      abortErr.name = "AbortError";
      throw abortErr;
    }
    throw new Error(`${arm} (seed ${seed}): ${/** @type {any} */ (err).message}`, { cause: err });
  } finally {
    if (opts.signal && onAbort) opts.signal.removeEventListener("abort", onAbort);
    if (!keep) {
      if (slot) Object.assign(slot, { worker: null, sim: null, uses: 0 });
      if (!aborted && !opts.signal?.aborted) {
        try { await sim.close(); } catch {}
      }
      await workerAdapter.exited;
    }
  }
}

/**
 * Format padded checkpoint filename for `trialIndex`.
 * @param {number} trialIndex
 */
function checkpointFileName(trialIndex) {
  return `trial-${String(trialIndex).padStart(4, "0")}.json`;
}

/**
 * Load all valid completed trial checkpoints in a run directory, keyed by `trialIndex`.
 * @param {string} runDir
 * @param {Record<string, any>} [manifest] Strict recovery: never silently replace an invalid or duplicate checkpoint.
 * @returns {Map<number, Record<string, any>>}
 */
export function loadCompletedCheckpoints(runDir, manifest = undefined) {
  const cpDir = join(runDir, "checkpoints");
  /** @type {Map<number, Record<string, any>>} */
  const map = new Map();
  if (!existsSync(cpDir)) return map;
  const manifestSha256 = manifest && sha256Hex(manifest);
  for (const name of readdirSync(cpDir).sort()) {
    if (!name.endsWith(".json") || name.endsWith(".tmp")) continue;
    try {
      const cp = readJsonFile(join(cpDir, name));
      if (!Number.isInteger(cp?.trialIndex) || !cp.trial || cp.sha256 !== sha256Hex(cp.trial))
        throw new Error("invalid trial digest");
      if (manifest) {
        const p = manifest.trialsPlan[cp.trialIndex], t = cp.trial;
        if (!p || p.trialIndex !== cp.trialIndex || cp.trialId !== p.trialId ||
            name !== checkpointFileName(cp.trialIndex) || map.has(cp.trialIndex) ||
            t.arm !== p.arm || t.seed !== p.seed || !isDeepStrictEqual(t.config, p.config) ||
            t.position?.step !== p.steps || cp.runId !== manifest.runId ||
            cp.manifestSha256 !== manifestSha256)
          throw new Error("duplicate or mismatched planned cell or provenance");
      }
      map.set(cp.trialIndex, cp);
    } catch (error) {
      if (manifest) throw validationStudyError(`${manifest.runId}: invalid checkpoint ${name}: ${error.message}`);
      // Ignore corrupt/torn checkpoint file
    }
  }
  return map;
}

/**
 * Write ordered `trials.jsonl` from checkpoints in exact `0 .. totalTrials-1` order.
 * @param {string} runDir
 * @param {Map<number, Record<string, any>>} checkpoints
 * @param {number} totalTrials
 */
function writeOrderedTrialsJsonl(runDir, checkpoints, totalTrials) {
  const ordered = [];
  for (let i = 0; i < totalTrials; i++) {
    const cp = checkpoints.get(i);
    if (cp?.trial) ordered.push(cp.trial);
  }
  const target = join(runDir, "trials.jsonl");
  const temp = `${target}.${process.pid}.${randomUUID()}.tmp`;
  const text = ordered.map(row => JSON.stringify(row)).join("\n") + (ordered.length ? "\n" : "");
  writeFileSync(temp, text, "utf8");
  renameSync(temp, target);
  return ordered;
}

/**
 * Reconcile a run's `state.json` if its recorded worker PID is no longer alive.
 * Automatically transitions orphaned `running`/`queued` runs to `cancelled` (if cancelRequested) or `interrupted`.
 * @param {string} runDir
 */
export function reconcileRunState(runDir) {
  const statePath = join(runDir, "state.json");
  if (!existsSync(statePath)) return null;
  const state = readJsonFile(statePath);
  if ((state.status === "running" || state.status === "queued") && state.pid && !isProcessAlive(state.pid)) {
    const manifestPath = join(runDir, "manifest.json");
    const manifest = existsSync(manifestPath) ? readJsonFile(manifestPath) : null;
    const checkpoints = loadCompletedCheckpoints(runDir, manifest?.executionContract ? manifest : undefined);
    const totalTrials = state.progress?.totalTrials ?? manifest?.design?.totalTrials ?? 0;
    const completedTrials = checkpoints.size;
    const nextStatus = state.cancelRequested ? "cancelled" : "interrupted";
    const nowIso = new Date().toISOString();
    state.status = nextStatus;
    state.phase = nextStatus;
    state.pid = null;
    state.updatedAt = nowIso;
    if (nextStatus === "cancelled") state.completedAt = nowIso;
    if (state.progress) {
      state.progress.completedTrials = completedTrials;
      state.progress.activeTrials = 0;
      state.progress.percent = totalTrials > 0 ? Math.round((completedTrials / totalTrials) * 1000) / 10 : 100;
    }
    writeJsonAtomic(statePath, state);
    if (manifest) {
      const observer = createRunObserver({
        runDir,
        runId: state.runId,
        studyId: state.studyId,
        correlationId: manifest.correlationId,
      });
      if (nextStatus === "cancelled") {
        observer.emit("study.cancelled", {
          phase: "cancelled",
          progress: state.progress,
          budget: state.budget,
          data: { reason: "reconciled-after-process-exit", completedTrials, totalTrials },
        });
      } else {
        observer.log("warn", `Detected dead worker PID; marked run as interrupted (${completedTrials}/${totalTrials} trials checkpointed).`);
      }
    }
  }
  return state;
}

/**
 * Build initial `state.json` structure for a newly planned run.
 * @param {{
 *   runId: string,
 *   studyId: string,
 *   templateId: string,
 *   definitionSha256: string,
 *   steps: number,
 *   totalTrials: number,
 *   effectiveJobs: number,
 *   background: boolean,
 *   budget: Record<string, any>
 * }} params
 */
function createInitialState({
  runId,
  studyId,
  templateId,
  definitionSha256,
  steps,
  totalTrials,
  effectiveJobs,
  background,
  budget,
}) {
  const nowIso = new Date().toISOString();
  return {
    runId,
    studyId,
    templateId,
    definitionSha256,
    steps,
    effectiveJobs,
    status: "planned",
    phase: "planning",
    pid: null,
    background,
    cancelRequested: false,
    createdAt: nowIso,
    startedAt: null,
    updatedAt: nowIso,
    completedAt: null,
    elapsedMs: 0,
    progress: {
      totalTrials,
      completedTrials: 0,
      failedTrials: 0,
      activeTrials: 0,
      percent: 0,
      throughputTrialsPerSec: 0,
      etaMs: null,
    },
    budget: {
      limits: {
        budgetSeconds: budget.budgetSeconds ?? null,
        maxTrials: budget.maxTrials ?? null,
        maxWorkers: budget.maxWorkers ?? null,
        maxIterations: budget.maxIterations ?? null,
        researchBudget: budget.researchBudget ?? null,
        maxInferenceCalls: budget.maxInferenceCalls ?? 0,
        maxAiCredits: budget.maxAiCredits ?? null,
      },
      consumed: {
        wallSeconds: 0,
        trialsExecuted: 0,
        trialsFailed: 0,
        stepIterations: 0,
        peakWorkers: 0,
        inferenceCalls: 0,
      },
      simulatedTown: {
        totalAiCredits: 0,
        maxTrialAiCredits: 0,
        note: "Simulated in-town credits only; zero external AI billing.",
      },
      exhausted: null,
    },
    trialStatuses: {},
    error: null,
  };
}

/**
 * Core execution engine that drives a persisted run directory from its current checkpoints
 * to completion, pause (budget), cancellation, or failure.
 * Usable both in-process and from the detached `src/studies/daemon.mjs` worker.
 * @param {{
 *   runDir: string,
 *   jobs?: number,
 *   budgetOverrides?: Record<string, any>,
 *   failedOnly?: boolean,
 *   trajectory?: boolean,
 *   signal?: AbortSignal,
 *   env?: Record<string, string | undefined>,
 *   onEvent?: (event: import("./events.mjs").StudyEvent) => void,
 *   trialRunner?: typeof executeTrialInWorker
 * }} params
 */
export async function executePersistedRun({
  runDir,
  jobs,
  budgetOverrides = {},
  failedOnly = false,
  trajectory = false,
  signal,
  env = process.env,
  onEvent,
  trialRunner = executeTrialInWorker,
}) {
  const manifestPath = join(runDir, "manifest.json");
  const statePath = join(runDir, "state.json");
  const manifest = readJsonFile(manifestPath);
  const state = readJsonFile(statePath);

  // Merge any updated budget limits (e.g. from `resume --budget-seconds ...`)
  if (budgetOverrides && Object.keys(budgetOverrides).length > 0) {
    state.budget.limits = {
      ...state.budget.limits,
      ...Object.fromEntries(Object.entries(budgetOverrides).filter(([, v]) => v !== undefined)),
    };
    state.budget.exhausted = null;
  }

  const otelExporter = createStudyOtelExporter({ env });
  const observer = createRunObserver({
    runDir,
    runId: manifest.runId,
    studyId: manifest.studyId,
    correlationId: manifest.correlationId,
    otelExporter,
    onEvent,
  });

  const checkpoints = loadCompletedCheckpoints(runDir, manifest.executionContract ? manifest : undefined);
  const manifestSha256 = manifest.executionContract && sha256Hex(manifest);
  /** @type {Array<Record<string, any>>} */
  const trialsPlan = manifest.trialsPlan;
  const totalTrials = trialsPlan.length;

  // Reconstruct consumed trial and step counters from verified checkpoints and prior failed
  // attempts so an interrupted crash never undercharges on resume().
  let sumCheckpointSteps = 0;
  for (const [trialIdx, cp] of checkpoints.entries()) {
    const plannedSteps = trialsPlan[trialIdx]?.steps ?? cp.trial?.position?.step ?? manifest.design.steps ?? 0;
    sumCheckpointSteps += Number(plannedSteps) || 0;
  }
  const allFailedAttemptUnits = Object.entries(state.trialStatuses ?? {})
    .reduce((acc, [idx, st]) => {
      const attempts = Math.max(0, Number(/** @type {any} */ (st)?.attempts ?? 0));
      if (checkpoints.has(Number(idx))) {
        return acc + Math.max(0, attempts - 1);
      }
      if (/** @type {any} */ (st)?.status === "failed") {
        return acc + Math.max(1, attempts);
      }
      return acc;
    }, 0);
  state.budget.consumed.trialsExecuted = Math.max(
    state.budget.consumed.trialsExecuted ?? 0,
    checkpoints.size + allFailedAttemptUnits,
  );
  state.budget.consumed.trialsFailed = Math.max(
    state.budget.consumed.trialsFailed ?? 0,
    allFailedAttemptUnits,
  );
  state.budget.consumed.stepIterations = Math.max(state.budget.consumed.stepIterations ?? 0, sumCheckpointSteps);

  // Determine pending trial indices in deterministic order
  const pendingTrials = trialsPlan.filter(t => {
    if (checkpoints.has(t.trialIndex)) return false;
    if (failedOnly) {
      const prevStatus = state.trialStatuses?.[t.trialIndex]?.status;
      return prevStatus === "failed";
    }
    return true;
  });

  const requestedJobs = jobs !== undefined && Number.isFinite(Number(jobs))
    ? Math.max(1, Math.floor(Number(jobs)))
    : (state.effectiveJobs ?? availableParallelism());
  const maxWorkersCap = typeof state.budget.limits.maxWorkers === "number" && state.budget.limits.maxWorkers >= 1
    ? Math.floor(state.budget.limits.maxWorkers)
    : requestedJobs;
  const effectiveJobs = Math.max(1, Math.min(requestedJobs, maxWorkersCap, Math.max(1, pendingTrials.length)));

  const priorElapsedMs = Number(state.elapsedMs ?? 0);
  const runStartMs = Date.now();
  const nowIso = new Date().toISOString();

  state.status = "running";
  state.phase = "running";
  state.pid = process.pid;
  state.cancelRequested = false;
  state.error = null;
  state.effectiveJobs = effectiveJobs;
  state.startedAt = state.startedAt ?? nowIso;
  state.updatedAt = nowIso;
  state.progress.completedTrials = checkpoints.size;
  state.progress.failedTrials = 0;
  state.progress.percent = totalTrials > 0 ? Math.round((checkpoints.size / totalTrials) * 1000) / 10 : 100;
  writeJsonAtomic(statePath, state);

  const internalAbort = new AbortController();
  /** @type {"cancelled" | "budget" | null} */
  let stopKind = null;
  /** @type {{ reason: string, limitName: string, limitValue: number, observedValue: number } | null} */
  let budgetExhaustion = null;

  const onExternalAbort = () => {
    stopKind = "cancelled";
    state.cancelRequested = true;
    internalAbort.abort();
  };
  if (signal) {
    if (signal.aborted) onExternalAbort();
    else signal.addEventListener("abort", onExternalAbort, { once: true });
  }

  // Poll `state.json` every 80ms so cross-process `studies cancel RUN_ID` stops active trials promptly
  const cancelPollTimer = setInterval(() => {
    try {
      const diskState = readJsonFile(statePath);
      if (diskState.cancelRequested) {
        stopKind = "cancelled";
        state.cancelRequested = true;
        internalAbort.abort();
      }
    } catch {}
  }, 80);
  cancelPollTimer.unref?.();

  // Enforce wall-clock `budgetSeconds` timer if configured
  /** @type {ReturnType<typeof setTimeout> | null} */
  let budgetTimer = null;
  if (typeof state.budget.limits.budgetSeconds === "number" && state.budget.limits.budgetSeconds >= 0) {
    const remainingMs = Math.max(0, state.budget.limits.budgetSeconds * 1000 - priorElapsedMs);
    if (remainingMs === 0 && pendingTrials.length > 0) {
      stopKind = "budget";
      budgetExhaustion = {
        reason: `Wall-clock budget of ${state.budget.limits.budgetSeconds}s exhausted before starting trials.`,
        limitName: "budgetSeconds",
        limitValue: state.budget.limits.budgetSeconds,
        observedValue: +(priorElapsedMs / 1000).toFixed(3),
      };
      internalAbort.abort();
    } else if (pendingTrials.length > 0) {
      budgetTimer = setTimeout(() => {
        const elapsedSec = +((priorElapsedMs + (Date.now() - runStartMs)) / 1000).toFixed(3);
        stopKind = "budget";
        budgetExhaustion = {
          reason: `Wall-clock budget of ${state.budget.limits.budgetSeconds}s exceeded (${elapsedSec}s).`,
          limitName: "budgetSeconds",
          limitValue: state.budget.limits.budgetSeconds,
          observedValue: elapsedSec,
        };
        internalAbort.abort();
      }, remainingMs);
      budgetTimer.unref?.();
    }
  }

  function refreshMetricsState(activeCount = 0) {
    const elapsedMs = priorElapsedMs + (Date.now() - runStartMs);
    const completed = checkpoints.size;
    const rate = elapsedMs > 0 ? (completed / (elapsedMs / 1000)) : 0;
    const remaining = Math.max(0, totalTrials - completed);
    state.elapsedMs = elapsedMs;
    state.updatedAt = new Date().toISOString();
    state.progress = {
      totalTrials,
      completedTrials: completed,
      failedTrials: Object.values(state.trialStatuses).filter((/** @type {any} */ s) => s.status === "failed").length,
      activeTrials: activeCount,
      percent: totalTrials > 0 ? Math.round((completed / totalTrials) * 1000) / 10 : 100,
      throughputTrialsPerSec: +rate.toFixed(3),
      etaMs: rate > 0 && remaining > 0 ? Math.round((remaining / rate) * 1000) : 0,
    };
    state.budget.consumed.wallSeconds = +(elapsedMs / 1000).toFixed(3);
    state.budget.consumed.peakWorkers = Math.max(state.budget.consumed.peakWorkers ?? 0, activeCount);
  }

  function persistStatePreserveCancel(activeCount = 0) {
    try {
      const diskState = readJsonFile(statePath);
      if (diskState.cancelRequested) {
        state.cancelRequested = true;
        stopKind = "cancelled";
        internalAbort.abort();
      }
    } catch {}
    refreshMetricsState(activeCount);
    writeJsonAtomic(statePath, state);
  }

  observer.emit("study.started", {
    phase: "running",
    progress: state.progress,
    budget: state.budget,
    data: {
      effectiveJobs,
      reusedCheckpoints: checkpoints.size,
      pendingTrials: pendingTrials.length,
    },
  });

  // Seed simulated credits from already-checkpointed trials
  let totalSimCredits = 0;
  let maxSimCredits = 0;
  for (const cp of checkpoints.values()) {
    const credits = Number(cp.trial?.state?.credits ?? cp.trial?.state?.spent ?? 0);
    if (Number.isFinite(credits) && credits > 0) {
      totalSimCredits += credits;
      maxSimCredits = Math.max(maxSimCredits, credits);
    }
  }
  state.budget.simulatedTown.totalAiCredits = totalSimCredits;
  state.budget.simulatedTown.maxTrialAiCredits = maxSimCredits;

  const startedArms = new Set();
  const queue = pendingTrials.values();
  let activeWorkers = 0;
  let inFlightTrials = 0;
  let inFlightStepIterations = 0;
  /** @type {Array<{ trialId: string, arm: string, seed: number, message: string }>} */
  const trialFailures = [];

  /**
   * Check pre-dispatch quantitative budgets (`maxTrials`, `maxIterations`, `researchBudget`, `maxAiCredits`)
   * accounting synchronously for in-flight reservations.
   * @param {Record<string, any>} nextTrial
   */
  function checkPreTrialBudget(nextTrial) {
    const limits = state.budget.limits;
    const projectedTrials = state.budget.consumed.trialsExecuted + inFlightTrials;
    const projectedSteps = state.budget.consumed.stepIterations + inFlightStepIterations + nextTrial.steps;
    if (typeof limits.maxTrials === "number" && projectedTrials >= limits.maxTrials) {
      return {
        limitName: "maxTrials",
        limitValue: limits.maxTrials,
        observedValue: projectedTrials,
        reason: `Reached maxTrials budget (${limits.maxTrials}).`,
      };
    }
    if (typeof limits.maxIterations === "number" && projectedSteps > limits.maxIterations) {
      return {
        limitName: "maxIterations",
        limitValue: limits.maxIterations,
        observedValue: projectedSteps,
        reason: `Next trial (${nextTrial.steps} steps) would exceed maxIterations (${limits.maxIterations}).`,
      };
    }
    if (typeof limits.researchBudget === "number" && projectedTrials >= limits.researchBudget) {
      return {
        limitName: "researchBudget",
        limitValue: limits.researchBudget,
        observedValue: projectedTrials,
        reason: `Reached researchBudget (${limits.researchBudget}).`,
      };
    }
    if (typeof limits.maxAiCredits === "number" && state.budget.simulatedTown.totalAiCredits > limits.maxAiCredits) {
      return {
        limitName: "maxAiCredits",
        limitValue: limits.maxAiCredits,
        observedValue: state.budget.simulatedTown.totalAiCredits,
        reason: `Simulated town AI credits (${state.budget.simulatedTown.totalAiCredits}) exceeded maxAiCredits (${limits.maxAiCredits}).`,
      };
    }
    return null;
  }

  async function workerLoop(slot) {
    for (const planItem of queue) {
      if (internalAbort.signal.aborted || stopKind) return;

      const preBudget = checkPreTrialBudget(planItem);
      if (preBudget) {
        stopKind = "budget";
        budgetExhaustion ??= preBudget;
        if (preBudget.limitName === "maxAiCredits") {
          internalAbort.abort();
        }
        return;
      }

      // Reserve trial & step budget synchronously before any await so concurrent workers never overshoot
      inFlightTrials += 1;
      inFlightStepIterations += planItem.steps;
      let reservationSettled = false;

      if (!startedArms.has(planItem.arm)) {
        startedArms.add(planItem.arm);
        observer.emit("arm.started", {
          phase: "running",
          arm: planItem.arm,
          progress: state.progress,
          data: { config: planItem.config },
        });
      }

      activeWorkers++;
      const prevAttempts = state.trialStatuses[planItem.trialIndex]?.attempts ?? 0;
      state.trialStatuses[planItem.trialIndex] = {
        status: "running",
        attempts: prevAttempts + 1,
        startedAt: new Date().toISOString(),
      };
      persistStatePreserveCancel(activeWorkers);

      observer.emit("trial.started", {
        phase: "running",
        arm: planItem.arm,
        seed: planItem.seed,
        trialId: planItem.trialId,
        progress: state.progress,
        data: { trialIndex: planItem.trialIndex, steps: planItem.steps, attempt: prevAttempts + 1 },
      });

      const t0 = Date.now();
      const resolvedModel = planItem.model && String(planItem.model).startsWith("file:")
        ? planItem.model
        : new URL(
          manifest.design.model,
          new URL(`${manifest.templateId}.json`, PUBLIC_STUDIES_DIR_URL),
        ).href;
      try {
        const trialResult = await trialRunner(
          /** @type {any} */ ({ ...planItem, model: resolvedModel, trajectory }),
          {
            slot,
            signal: internalAbort.signal,
            onProgress(step, targetSteps) {
              observer.emit("trial.progress", {
                phase: "running",
                arm: planItem.arm,
                seed: planItem.seed,
                trialId: planItem.trialId,
                progress: state.progress,
                data: { step, targetSteps },
              });
            },
          },
        );
        const durationMs = Date.now() - t0;

        // Atomically write trial checkpoint immediately so recovery never loses completed work
        const cpName = checkpointFileName(planItem.trialIndex);
        const cpRel = `checkpoints/${cpName}`;
        const cpRecord = {
          ...(manifest.executionContract && { runId: manifest.runId, manifestSha256 }),
          trialIndex: planItem.trialIndex,
          trialId: planItem.trialId,
          completedAt: new Date().toISOString(),
          durationMs,
          sha256: sha256Hex(trialResult),
          trial: trialResult,
        };
        writeJsonAtomic(join(runDir, cpRel), cpRecord);
        checkpoints.set(planItem.trialIndex, cpRecord);

        state.budget.consumed.trialsExecuted += 1;
        state.budget.consumed.stepIterations += planItem.steps;
        inFlightTrials -= 1;
        inFlightStepIterations -= planItem.steps;
        reservationSettled = true;

        const simCredits = Number(trialResult?.state?.credits ?? trialResult?.state?.spent ?? 0);
        if (Number.isFinite(simCredits) && simCredits > 0) {
          state.budget.simulatedTown.totalAiCredits += simCredits;
          state.budget.simulatedTown.maxTrialAiCredits = Math.max(
            state.budget.simulatedTown.maxTrialAiCredits,
            simCredits,
          );
        }

        state.trialStatuses[planItem.trialIndex] = {
          status: "completed",
          attempts: prevAttempts + 1,
          durationMs,
          checkpointFile: cpRel,
        };
        activeWorkers--;
        persistStatePreserveCancel(activeWorkers);

        observer.emit("trial.completed", {
          phase: "running",
          arm: planItem.arm,
          seed: planItem.seed,
          trialId: planItem.trialId,
          progress: state.progress,
          budget: state.budget,
          data: { trialIndex: planItem.trialIndex, durationMs, step: trialResult.position?.step ?? planItem.steps },
        });
        observer.emit("checkpoint.saved", {
          phase: "checkpointing",
          arm: planItem.arm,
          seed: planItem.seed,
          trialId: planItem.trialId,
          progress: state.progress,
          data: { checkpointFile: cpRel, sha256: cpRecord.sha256 },
        });
        observer.emit("budget.updated", {
          phase: "running",
          progress: state.progress,
          budget: state.budget,
          data: {
            trialsExecuted: state.budget.consumed.trialsExecuted,
            wallSeconds: state.budget.consumed.wallSeconds,
            simulatedAiCredits: state.budget.simulatedTown.totalAiCredits,
          },
        });

        // Post-trial simulated credit guardrail check
        if (typeof state.budget.limits.maxAiCredits === "number" &&
            state.budget.simulatedTown.totalAiCredits > state.budget.limits.maxAiCredits) {
          stopKind = "budget";
          budgetExhaustion = {
            limitName: "maxAiCredits",
            limitValue: state.budget.limits.maxAiCredits,
            observedValue: state.budget.simulatedTown.totalAiCredits,
            reason: `Simulated town AI credits (${state.budget.simulatedTown.totalAiCredits}) exceeded maxAiCredits (${state.budget.limits.maxAiCredits}).`,
          };
          internalAbort.abort();
          return;
        }
      } catch (err) {
        const durationMs = Date.now() - t0;
        activeWorkers--;
        if (internalAbort.signal.aborted || state.cancelRequested || /** @type {any} */ (err)?.name === "AbortError") {
          state.trialStatuses[planItem.trialIndex] = {
            status: "cancelled",
            attempts: prevAttempts + 1,
            durationMs,
          };
          persistStatePreserveCancel(activeWorkers);
          return;
        }

        const errMessage = /** @type {any} */ (err)?.message || String(err);
        state.budget.consumed.trialsExecuted += 1;
        state.budget.consumed.trialsFailed = (state.budget.consumed.trialsFailed ?? 0) + 1;
        inFlightTrials -= 1;
        inFlightStepIterations -= planItem.steps;
        reservationSettled = true;

        state.trialStatuses[planItem.trialIndex] = {
          status: "failed",
          attempts: prevAttempts + 1,
          durationMs,
          error: errMessage,
        };
        trialFailures.push({
          trialId: planItem.trialId,
          arm: planItem.arm,
          seed: planItem.seed,
          message: errMessage,
        });
        persistStatePreserveCancel(activeWorkers);
        observer.log("error", `Trial ${planItem.trialId} failed: ${errMessage}`, { source: "worker" });
        observer.emit("trial.failed", {
          phase: "running",
          arm: planItem.arm,
          seed: planItem.seed,
          trialId: planItem.trialId,
          progress: state.progress,
          data: { trialIndex: planItem.trialIndex, durationMs, error: errMessage },
        });
      } finally {
        if (!reservationSettled) {
          inFlightTrials -= 1;
          inFlightStepIterations -= planItem.steps;
        }
      }
    }
  }

  try {
    if (pendingTrials.length > 0 && !internalAbort.signal.aborted) {
      // Calibration uses the same bounded reset path as the amended Morris screen and replay.
      const reuse = manifest.executionContract || manifest.studyId.startsWith("adoption-g3-v1-");
      await Promise.all(Array.from({ length: effectiveJobs }, () =>
        withAdoptionWorker(reuse && manifest.templateId, workerLoop)));
    }
  } finally {
    clearInterval(cancelPollTimer);
    if (budgetTimer) clearTimeout(budgetTimer);
    if (signal) signal.removeEventListener("abort", onExternalAbort);
  }

  // Always compact ordered trials.jsonl from whatever checkpoints succeeded so far
  const orderedTrials = writeOrderedTrialsJsonl(runDir, checkpoints, totalTrials);
  const trialsFileSha = sha256File(join(runDir, "trials.jsonl"));
  observer.emit("artifact.created", {
    phase: "reducing",
    progress: state.progress,
    data: { name: "trials.jsonl", trialsCount: orderedTrials.length, sha256: trialsFileSha },
  });

  // Handle cancellation
  if (stopKind === "cancelled" || state.cancelRequested) {
    state.status = "cancelled";
    state.phase = "cancelled";
    state.pid = null;
    state.completedAt = new Date().toISOString();
    refreshMetricsState(0);
    writeJsonAtomic(statePath, state);
    observer.emit("study.cancelled", {
      phase: "cancelled",
      progress: state.progress,
      budget: state.budget,
      data: { completedTrials: checkpoints.size, totalTrials },
    });
    await otelExporter.flush();
    return { manifest, state, trials: orderedTrials, results: null };
  }

  // Handle failed trials first (even if stopKind === "budget" was reached after a trial failed!)
  const unresolvedFailures = Object.entries(state.trialStatuses)
    .filter(([idx, s]) => !checkpoints.has(Number(idx)) && /** @type {any} */ (s)?.status === "failed");
  if (trialFailures.length > 0 || (stopKind !== "budget" && unresolvedFailures.length > 0)) {
    if (stopKind === "budget" && budgetExhaustion) {
      if (budgetExhaustion.limitName === "maxTrials" || budgetExhaustion.limitName === "researchBudget") {
        budgetExhaustion.observedValue = state.budget.consumed.trialsExecuted;
      }
      state.budget.exhausted = budgetExhaustion;
    }
    const msg = trialFailures[0]?.message ?? `Run failed with ${unresolvedFailures.length} failed trial(s).`;
    state.status = "failed";
    state.phase = "failed";
    state.pid = null;
    state.completedAt = new Date().toISOString();
    state.error = {
      code: "ERR_TRIAL_FAILED",
      message: msg,
      failedTrials: trialFailures,
    };
    refreshMetricsState(0);
    writeJsonAtomic(statePath, state);
    observer.emit("study.failed", {
      phase: "failed",
      progress: state.progress,
      budget: state.budget,
      data: { error: msg, failedCount: unresolvedFailures.length, completedTrials: checkpoints.size },
    });
    await otelExporter.flush();
    throw new StudyError(msg, {
      code: "ERR_TRIAL_FAILED",
      exitCode: 1,
      details: { runId: manifest.runId, failedTrials: trialFailures, budget: state.budget },
      hint: manifest.executionContract?.command ?? `Run 'repotown studies retry ${manifest.runId} --failed-only' to re-run failed trials.`,
    });
  }

  // Handle budget pause/stop when no trials failed
  if (stopKind === "budget" && budgetExhaustion) {
    if (budgetExhaustion.limitName === "maxTrials" || budgetExhaustion.limitName === "researchBudget") {
      budgetExhaustion.observedValue = state.budget.consumed.trialsExecuted;
    }
    state.status = "paused";
    state.phase = "paused";
    state.pid = null;
    state.budget.exhausted = budgetExhaustion;
    refreshMetricsState(0);
    writeJsonAtomic(statePath, state);
    observer.emit("budget.updated", {
      phase: "paused",
      progress: state.progress,
      budget: state.budget,
      data: { exhausted: true, ...budgetExhaustion },
    });
    await otelExporter.flush();
    throw budgetStudyError(
      budgetExhaustion.reason,
      { runId: manifest.runId, status: "paused", budget: state.budget, completedTrials: checkpoints.size, totalTrials },
      manifest.executionContract?.command ??
        `Run 'repotown studies resume ${manifest.runId}' with an increased budget to continue from ${checkpoints.size}/${totalTrials} saved checkpoints.`,
    );
  }

  // Validate completeness of arm×seed matrix
  if (orderedTrials.length !== totalTrials) {
    const msg = `Incomplete trial matrix: expected ${totalTrials} trials, found ${orderedTrials.length}.`;
    state.status = "failed";
    state.phase = "failed";
    state.pid = null;
    state.error = { code: "ERR_VALIDATION", message: msg };
    refreshMetricsState(0);
    writeJsonAtomic(statePath, state);
    observer.emit("validation.failed", {
      phase: "reducing",
      data: { message: msg, expected: totalTrials, observed: orderedTrials.length },
    });
    observer.emit("study.failed", {
      phase: "failed",
      data: { error: msg },
    });
    await otelExporter.flush();
    throw validationStudyError(msg);
  }

  // Reduce results & emit convergence + completion
  const resultsSummary = reduceStudyResults({
    studyId: manifest.studyId,
    templateId: manifest.templateId,
    title: manifest.title,
    question: manifest.protocol.question,
    interpretation: manifest.studyMetadata?.interpretation ?? null,
    odd: manifest.studyMetadata?.oddFile ?? null,
    measurementVersion: manifest.protocol.measurementVersion,
    metricDependencyGraphVersion: manifest.studyMetadata?.metricDependencyGraphVersion,
    executionStatus: "completed",
    armNames: Object.keys(manifest.design.arms),
    seeds: manifest.design.seeds,
    referenceArm: manifest.protocol.referenceArm,
    metricsMeta: manifest.studyMetadata?.metricsMeta ?? [],
    limitations: manifest.studyMetadata?.limitations ?? [],
    limitationDeclarationsKnown: manifest.studyMetadata?.limitationDeclarationsKnown,
    factorial: manifest.studyMetadata?.factorial ?? null,
    trials: orderedTrials,
  });

  writeJsonAtomic(join(runDir, "results.json"), resultsSummary);
  observer.emit("convergence.updated", {
    phase: "reducing",
    progress: state.progress,
    data: {
      scientificDecision: resultsSummary.scientificOutcome.decision,
      primaryMetric: resultsSummary.scientificOutcome.primaryMetric,
      observedPairedSeeds: resultsSummary.scientificOutcome.observedPairedSeeds,
    },
  });
  observer.emit("artifact.created", {
    phase: "reducing",
    progress: state.progress,
    data: { name: "results.json", sha256: sha256File(join(runDir, "results.json")) },
  });

  state.status = "completed";
  state.phase = "completed";
  state.pid = null;
  state.completedAt = new Date().toISOString();
  refreshMetricsState(0);
  writeJsonAtomic(statePath, state);

  observer.emit("study.completed", {
    phase: "completed",
    progress: state.progress,
    budget: state.budget,
    data: {
      scientificDecision: resultsSummary.scientificOutcome.decision,
      bestCandidateArm: resultsSummary.scientificOutcome.bestCandidateArm,
      elapsedMs: state.elapsedMs,
    },
  });
  await otelExporter.flush();

  return {
    manifest,
    state,
    trials: orderedTrials,
    results: resultsSummary,
  };
}

/**
 * Create a run store manager rooted at `<cwd>/.repotown/runs`.
 * @param {{
 *   cwd?: string,
 *   repoRoot: string,
 *   env?: Record<string, string | undefined>,
 *   trialRunner?: typeof executeTrialInWorker
 * }} config
 */
export function createRunsStore({ cwd = process.cwd(), repoRoot, env = process.env, trialRunner = executeTrialInWorker }) {
  const runsRoot = env?.REPOTOWN_STUDIES_DIR
    ? join(resolve(cwd, env.REPOTOWN_STUDIES_DIR), "runs")
    : resolve(cwd, ".repotown/runs");
  const locksDir = join(runsRoot, "_locks");
  const idempotencyFile = join(runsRoot, "idempotency.json");

  function getRunDir(runId) {
    assertValidRunId(runId);
    const dir = join(runsRoot, runId);
    if (!existsSync(dir) || !existsSync(join(dir, "manifest.json"))) {
      throw notFoundStudyError(
        `Unknown run ID: ${runId}`,
        "Run 'repotown studies runs' to list persisted study runs.",
      );
    }
    return dir;
  }

  /**
   * Spawn detached background daemon executing `runDir`.
   * @param {string} runDir
   * @param {{ jobs?: number, failedOnly?: boolean, trajectory?: boolean }} [opts]
   */
  function launchBackgroundDaemon(runDir, opts = {}) {
    const args = [
      DAEMON_PATH,
      "--run-dir",
      runDir,
      ...(opts.jobs !== undefined ? ["--jobs", String(opts.jobs)] : []),
      ...(opts.failedOnly ? ["--failed-only"] : []),
      ...(opts.trajectory ? ["--trajectory"] : []),
    ];
    const child = spawn(process.execPath, args, {
      cwd,
      detached: true,
      stdio: "ignore",
      env: { ...process.env, ...env },
    });
    child.unref();
    return child.pid ?? null;
  }

  function prepareManifest(resolved, runId, options) {
    const draftManifest = buildProvenanceManifest({
      runId,
      studyDef: resolved.definition,
      spec: resolved.spec,
      design: resolved.design,
      trialsPlan: resolved.trialsPlan,
      workerFilePath: resolved.workerFilePath,
      recipeFilePath: resolved.recipeFilePath,
      oddFilePath: resolved.oddFilePath,
      repoRoot,
      options: {
        jobs: options.jobs,
        background: Boolean(options.background),
        idempotencyKey: options.idempotencyKey?.trim() || null,
        correlationId: options.correlationId,
      },
    });
    // Persist semantic metadata in manifest so daemon/resume/results work standalone without re-resolving
    /** @type {any} */ (draftManifest).studyMetadata = {
      interpretation: resolved.definition.interpretation,
      oddFile: resolved.entry.odd,
      metricsMeta: resolved.metricsMeta,
      metricDependencyGraphVersion: METRIC_DEPENDENCY_GRAPH_VERSION,
      limitations: resolved.definition.limitations ?? [],
      limitationDeclarationsKnown: Array.isArray(resolved.entry.limitations),
      factorial: resolved.definition.factorial ?? null,
    };
    if (options.executionContract) Object.assign(draftManifest, { executionContract: options.executionContract });
    return draftManifest;
  }

  /**
   * Initialize and execute (sync or background) a resolved study run, honoring `idempotencyKey`.
   * @param {NonNullable<Awaited<ReturnType<import("./definitions.mjs").validateAndResolveStudy>>["resolved"]>} resolved
   * @param {{
   *   jobs?: number,
   *   background?: boolean,
   *   budget?: Record<string, any>,
   *   idempotencyKey?: string,
   *   correlationId?: string,
   *   executionContract?: Record<string, any>,
   *   trajectory?: boolean,
   *   signal?: AbortSignal,
   *   onEvent?: (event: import("./events.mjs").StudyEvent) => void
   * }} [options]
   */
  async function startRun(resolved, options = {}) {
    mkdirSync(runsRoot, { recursive: true });
    const background = Boolean(options.background);
    const idempotencyKey = options.idempotencyKey?.trim() || null;
    const mergedBudget = { ...(resolved.budget ?? {}), ...(options.budget ?? {}) };
    const tempRunId = generateRunId(resolved.definition.id);
    const draftManifest = prepareManifest(resolved, tempRunId, options);

    /** @type {string | null} */
    let existingRunId = null;
    /** @type {string | null} */
    let createdRunDir = null;

    await withFileLock(join(locksDir, "idempotency.lock"), async () => {
      /** @type {Record<string, { runId: string, definitionSha256: string, createdAt: string }>} */
      const map = existsSync(idempotencyFile) ? readJsonFile(idempotencyFile) : {};
      if (idempotencyKey && Object.hasOwn(map, idempotencyKey)) {
        const entry = map[idempotencyKey];
        const candidateDir = join(runsRoot, entry.runId);
        if (existsSync(join(candidateDir, "manifest.json"))) {
          if (entry.definitionSha256 !== draftManifest.fingerprints.definitionSha256) {
            throw conflictStudyError(
              `Idempotency key "${idempotencyKey}" is already bound to run ${entry.runId} with a different study configuration.`,
            );
          }
          existingRunId = entry.runId;
          return;
        }
      }

      const runDir = join(runsRoot, tempRunId);
      mkdirSync(join(runDir, "checkpoints"), { recursive: true });
      const requestedJobs = options.jobs !== undefined && Number.isFinite(Number(options.jobs))
        ? Math.max(1, Math.floor(Number(options.jobs)))
        : availableParallelism();
      const initialState = createInitialState({
        runId: tempRunId,
        studyId: resolved.definition.id,
        templateId: resolved.definition.template,
        definitionSha256: draftManifest.fingerprints.definitionSha256,
        steps: resolved.design.steps,
        totalTrials: resolved.trialsPlan.length,
        effectiveJobs: Math.min(requestedJobs, Math.max(1, resolved.trialsPlan.length)),
        background,
        budget: mergedBudget,
      });
      if (!background) {
        initialState.status = "queued";
        initialState.pid = process.pid;
      }
      writeJsonAtomic(join(runDir, "manifest.json"), draftManifest);
      writeJsonAtomic(join(runDir, "state.json"), initialState);

      const otelExporter = createStudyOtelExporter({ env });
      const observer = createRunObserver({
        runDir,
        runId: tempRunId,
        studyId: resolved.definition.id,
        correlationId: draftManifest.correlationId,
        otelExporter,
        onEvent: options.onEvent,
      });
      observer.emit("study.planned", {
        phase: "planning",
        progress: initialState.progress,
        budget: initialState.budget,
        data: {
          totalTrials: resolved.trialsPlan.length,
          arms: Object.keys(resolved.design.arms),
          seeds: resolved.design.seeds,
          steps: resolved.design.steps,
          background,
        },
      });
      await otelExporter.flush();

      if (idempotencyKey) {
        map[idempotencyKey] = {
          runId: tempRunId,
          definitionSha256: draftManifest.fingerprints.definitionSha256,
          createdAt: draftManifest.createdAt,
        };
        writeJsonAtomic(idempotencyFile, map);
      }
      createdRunDir = runDir;
    });

    if (existingRunId) {
      const existingDir = getRunDir(existingRunId);
      let state = reconcileRunState(existingDir);
      if (background) {
        return {
          runId: existingRunId,
          studyId: state.studyId,
          templateId: state.templateId,
          status: state.status,
          background: true,
          pid: state.pid,
          idempotentReplay: true,
          progress: state.progress,
          budget: state.budget,
        };
      }
      // Wait for an active concurrent run with the same idempotencyKey to reach a non-running state
      const waitDeadline = Date.now() + 60000;
      while ((state.status === "running" || state.status === "queued") && Date.now() < waitDeadline) {
        await sleep(30);
        state = reconcileRunState(existingDir);
      }
      const manifest = readJsonFile(join(existingDir, "manifest.json"));
      const checkpoints = loadCompletedCheckpoints(existingDir);
      const trials = [];
      for (let i = 0; i < manifest.design.totalTrials; i++) {
        const cp = checkpoints.get(i);
        if (cp?.trial) trials.push(cp.trial);
      }
      const resultsPath = join(existingDir, "results.json");
      const results = existsSync(resultsPath) ? readJsonFile(resultsPath) : null;
      return {
        runId: existingRunId,
        studyId: state.studyId,
        templateId: state.templateId,
        status: state.status,
        background: false,
        idempotentReplay: true,
        progress: state.progress,
        budget: state.budget,
        manifest,
        trials,
        results,
      };
    }

    const runDir = /** @type {string} */ (createdRunDir);
    if (background) {
      const statePath = join(runDir, "state.json");
      const state = readJsonFile(statePath);
      state.status = "queued";
      state.phase = "queued";
      const pid = launchBackgroundDaemon(runDir, {
        jobs: options.jobs,
        trajectory: options.trajectory,
      });
      state.pid = pid;
      state.updatedAt = new Date().toISOString();
      writeJsonAtomic(statePath, state);
      return {
        runId: tempRunId,
        studyId: state.studyId,
        templateId: state.templateId,
        status: state.status,
        background: true,
        pid,
        idempotentReplay: false,
        progress: state.progress,
        budget: state.budget,
      };
    }

    const outcome = await executePersistedRun({
      runDir,
      jobs: options.jobs,
      trajectory: options.trajectory,
      signal: options.signal,
      env,
      onEvent: options.onEvent,
      trialRunner,
    });

    return {
      runId: outcome.state.runId,
      studyId: outcome.state.studyId,
      templateId: outcome.state.templateId,
      status: outcome.state.status,
      background: false,
      idempotentReplay: false,
      elapsedMs: outcome.state.elapsedMs,
      progress: outcome.state.progress,
      budget: outcome.state.budget,
      manifest: outcome.manifest,
      trials: outcome.trials,
      results: outcome.results,
    };
  }

  /**
   * List persisted runs in `.repotown/runs/` (automatically marking dead PIDs as `interrupted`).
   * @param {{ status?: string, studyId?: string, limit?: number, offset?: number }} [filter]
   */
  function listRuns(filter = {}) {
    if (!existsSync(runsRoot)) return { runs: [], total: 0, limit: filter.limit ?? 50, offset: filter.offset ?? 0 };
    const entries = readdirSync(runsRoot, { withFileTypes: true })
      .filter(d => d.isDirectory() && !d.name.startsWith("_"));

    const items = [];
    for (const d of entries) {
      const runDir = join(runsRoot, d.name);
      if (!existsSync(join(runDir, "state.json"))) continue;
      try {
        const state = reconcileRunState(runDir);
        if (!state) continue;
        if (filter.status && state.status !== filter.status) continue;
        if (filter.studyId && state.studyId !== filter.studyId && state.templateId !== filter.studyId) continue;
        items.push({
          runId: state.runId,
          studyId: state.studyId,
          templateId: state.templateId,
          definitionSha256: state.definitionSha256,
          steps: state.steps,
          effectiveJobs: state.effectiveJobs,
          status: state.status,
          phase: state.phase,
          background: state.background,
          pid: state.pid,
          createdAt: state.createdAt,
          startedAt: state.startedAt,
          updatedAt: state.updatedAt,
          completedAt: state.completedAt,
          elapsedMs: state.elapsedMs,
          progress: state.progress,
          budget: state.budget,
        });
      } catch {}
    }

    items.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const offset = Math.max(0, Number(filter.offset ?? 0) || 0);
    const limit = Math.max(1, Math.min(200, Number(filter.limit ?? 50) || 50));
    return {
      runs: items.slice(offset, offset + limit),
      total: items.length,
      limit,
      offset,
    };
  }

  /**
   * Read authoritative run status (reconciling stale PIDs automatically).
   * @param {string} runId
   */
  function getStatus(runId) {
    const runDir = getRunDir(runId);
    const state = reconcileRunState(runDir);
    const manifest = readJsonFile(join(runDir, "manifest.json"));
    return {
      runId: state.runId,
      studyId: state.studyId,
      templateId: state.templateId,
      title: manifest.title,
      status: state.status,
      phase: state.phase,
      background: state.background,
      pid: state.pid,
      cancelRequested: Boolean(state.cancelRequested),
      createdAt: state.createdAt,
      startedAt: state.startedAt,
      updatedAt: state.updatedAt,
      completedAt: state.completedAt,
      elapsedMs: state.elapsedMs,
      progress: state.progress,
      budget: state.budget,
      error: state.error,
      fingerprints: manifest.fingerprints,
    };
  }

  /**
   * Cancel an active or paused/queued run, preserving completed trial checkpoints.
   * @param {string} runId
   * @param {{ reason?: string }} [options]
   */
  async function cancelRun(runId, options = {}) {
    const runDir = getRunDir(runId);
    const statePath = join(runDir, "state.json");
    let state = reconcileRunState(runDir);
    const manifest = readJsonFile(join(runDir, "manifest.json"));

    if (state.status === "completed" || state.status === "cancelled") {
      return {
        runId,
        studyId: state.studyId,
        status: state.status,
        alreadyTerminal: true,
        progress: state.progress,
      };
    }

    state.cancelRequested = true;
    state.updatedAt = new Date().toISOString();
    writeJsonAtomic(statePath, state);

    const activePid = state.pid;
    if (activePid && activePid !== process.pid && isProcessAlive(activePid)) {
      try {
        process.kill(activePid, "SIGTERM");
      } catch {}
      // Wait briefly for daemon to flush cancellation event & exit cleanly
      const deadline = Date.now() + 2000;
      while (isProcessAlive(activePid) && Date.now() < deadline) {
        await sleep(30);
      }
      if (isProcessAlive(activePid)) {
        try {
          process.kill(activePid, "SIGKILL");
        } catch {}
      }
    }

    state = reconcileRunState(runDir);
    if (!TERMINAL_STATES.has(state.status) && (!state.pid || state.pid !== process.pid)) {
      const checkpoints = loadCompletedCheckpoints(runDir);
      writeOrderedTrialsJsonl(runDir, checkpoints, manifest.design.totalTrials);
      state.status = "cancelled";
      state.phase = "cancelled";
      state.pid = null;
      state.completedAt = new Date().toISOString();
      state.progress.completedTrials = checkpoints.size;
      state.progress.activeTrials = 0;
      writeJsonAtomic(statePath, state);

      const observer = createRunObserver({
        runDir,
        runId,
        studyId: state.studyId,
        correlationId: manifest.correlationId,
      });
      observer.emit("study.cancelled", {
        phase: "cancelled",
        progress: state.progress,
        budget: state.budget,
        data: { reason: options.reason ?? "user-cancelled", completedTrials: checkpoints.size },
      });
    }

    return {
      runId,
      studyId: state.studyId,
      status: state.status,
      cancelRequested: true,
      progress: state.progress,
    };
  }

  /**
   * Resume an interrupted, paused, checkpointed, planned, or cancelled run from saved checkpoints.
   * @param {string} runId
   * @param {{
   *   executionContract?: Record<string, any>,
   *   jobs?: number,
   *   background?: boolean,
   *   budget?: Record<string, any>,
   *   signal?: AbortSignal,
   *   onEvent?: (event: import("./events.mjs").StudyEvent) => void
   * }} [options]
   */
  async function resumeRun(runId, options = {}) {
    const runDir = getRunDir(runId);
    const { executionContract } = readJsonFile(join(runDir, "manifest.json"));
    if (!isDeepStrictEqual(executionContract, options.executionContract))
      throw conflictStudyError(`Use the registered recovery command for ${runId}: ${executionContract?.command}.`);
    const state = reconcileRunState(runDir);
    if (state.status === "completed") {
      throw conflictStudyError(`Run ${runId} is already completed.`, `Inspect results with 'repotown studies results ${runId}'.`);
    }
    if (state.status === "running" && state.pid && isProcessAlive(state.pid)) {
      throw conflictStudyError(`Run ${runId} is currently running (PID ${state.pid}).`);
    }
    if (!RESUMABLE_STATES.has(state.status)) {
      throw conflictStudyError(`Run ${runId} cannot be resumed from state "${state.status}".`);
    }

    if (options.background) {
      const statePath = join(runDir, "state.json");
      if (options.budget) {
        state.budget.limits = { ...state.budget.limits, ...options.budget };
        state.budget.exhausted = null;
      }
      state.status = "queued";
      state.phase = "queued";
      state.cancelRequested = false;
      const pid = launchBackgroundDaemon(runDir, { jobs: options.jobs });
      state.pid = pid;
      state.updatedAt = new Date().toISOString();
      writeJsonAtomic(statePath, state);
      return {
        runId,
        studyId: state.studyId,
        templateId: state.templateId,
        status: state.status,
        background: true,
        pid,
        progress: state.progress,
        budget: state.budget,
      };
    }

    const outcome = await executePersistedRun({
      runDir,
      jobs: options.jobs,
      budgetOverrides: options.budget,
      failedOnly: false,
      signal: options.signal,
      env,
      onEvent: options.onEvent,
      trialRunner,
    });

    return {
      runId: outcome.state.runId,
      studyId: outcome.state.studyId,
      templateId: outcome.state.templateId,
      status: outcome.state.status,
      background: false,
      elapsedMs: outcome.state.elapsedMs,
      progress: outcome.state.progress,
      budget: outcome.state.budget,
      manifest: outcome.manifest,
      trials: outcome.trials,
      results: outcome.results,
    };
  }

  /**
   * Retry failed (or incomplete) trials of a run while reusing completed checkpoints.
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
  async function retryRun(runId, options = {}) {
    const runDir = getRunDir(runId);
    const { executionContract } = readJsonFile(join(runDir, "manifest.json"));
    if (executionContract)
      throw conflictStudyError(`Use the registered recovery command for ${runId}: ${executionContract.command}.`);
    const state = reconcileRunState(runDir);
    if (state.status === "running" && state.pid && isProcessAlive(state.pid)) {
      throw conflictStudyError(`Run ${runId} is currently running (PID ${state.pid}).`);
    }
    const failedOnly = options.failedOnly !== false;
    if (options.background) {
      const statePath = join(runDir, "state.json");
      state.status = "queued";
      state.phase = "queued";
      state.cancelRequested = false;
      const pid = launchBackgroundDaemon(runDir, { jobs: options.jobs, failedOnly });
      state.pid = pid;
      state.updatedAt = new Date().toISOString();
      writeJsonAtomic(statePath, state);
      return {
        runId,
        studyId: state.studyId,
        templateId: state.templateId,
        status: state.status,
        background: true,
        pid,
        progress: state.progress,
        budget: state.budget,
      };
    }

    const outcome = await executePersistedRun({
      runDir,
      jobs: options.jobs,
      budgetOverrides: options.budget,
      failedOnly,
      signal: options.signal,
      env,
      onEvent: options.onEvent,
      trialRunner,
    });

    return {
      runId: outcome.state.runId,
      studyId: outcome.state.studyId,
      templateId: outcome.state.templateId,
      status: outcome.state.status,
      background: false,
      elapsedMs: outcome.state.elapsedMs,
      progress: outcome.state.progress,
      budget: outcome.state.budget,
      manifest: outcome.manifest,
      trials: outcome.trials,
      results: outcome.results,
    };
  }

  /**
   * Read full persisted run bundle (`manifest`, `state`, `trials`, `results`, `onDiskResults`).
   * Re-reduces `results` deterministically from verified `checkpoints` + `manifest` when completed
   * so tampered `results.json` files are never served directly.
   * @param {string} runId
   */
  function loadRunRecord(runId) {
    const runDir = getRunDir(runId);
    const state = reconcileRunState(runDir);
    const manifest = readJsonFile(join(runDir, "manifest.json"));
    const checkpoints = loadCompletedCheckpoints(runDir, manifest.executionContract ? manifest : undefined);
    const trials = [];
    for (let i = 0; i < manifest.design.totalTrials; i++) {
      const cp = checkpoints.get(i);
      if (cp?.trial) trials.push(cp.trial);
    }
    const resultsPath = join(runDir, "results.json");
    const onDiskResults = existsSync(resultsPath) ? readJsonFile(resultsPath) : null;
    let results = onDiskResults;
    if ((state.status === "completed" || !results) && trials.length > 0) {
      const recomputed = reduceStudyResults({
        studyId: manifest.studyId,
        templateId: manifest.templateId,
        title: manifest.title,
        question: manifest.protocol.question,
        interpretation: manifest.studyMetadata?.interpretation ?? null,
        odd: manifest.studyMetadata?.oddFile ?? null,
        measurementVersion: manifest.protocol.measurementVersion,
        metricDependencyGraphVersion: manifest.studyMetadata?.metricDependencyGraphVersion,
        executionStatus: state.status,
        armNames: Object.keys(manifest.design.arms),
        seeds: manifest.design.seeds,
        referenceArm: manifest.protocol.referenceArm,
        metricsMeta: manifest.studyMetadata?.metricsMeta ?? [],
        limitations: manifest.studyMetadata?.limitations ?? [],
        limitationDeclarationsKnown: manifest.studyMetadata?.limitationDeclarationsKnown,
        factorial: manifest.studyMetadata?.factorial ?? null,
        trials,
      });
      if (onDiskResults && typeof onDiskResults === "object" && "generatedAt" in onDiskResults) {
        const { generatedAt, ...restDisk } = onDiskResults;
        results = isDeepStrictEqual(restDisk, recomputed) ? { ...recomputed, generatedAt } : recomputed;
      } else {
        results = recomputed;
      }
    }
    return { runDir, manifest, state, trials, results, onDiskResults, checkpoints };
  }

  /**
   * List all persisted files/artifacts for `runId` with byte sizes and SHA-256 digests.
   * @param {string} runId
   */
  function listArtifacts(runId) {
    const runDir = getRunDir(runId);
    reconcileRunState(runDir);
    /** @type {Array<{ name: string, relativePath: string, kind: string, bytes: number, sha256: string | null }>} */
    const artifacts = [];

    const topFiles = [
      ["manifest.json", "provenance-manifest"],
      ["state.json", "lifecycle-state"],
      ["events.jsonl", "event-stream"],
      ["logs.jsonl", "diagnostic-logs"],
      ["trials.jsonl", "trial-observations"],
      ["results.json", "aggregated-results"],
    ];
    for (const [file, kind] of topFiles) {
      const full = join(runDir, file);
      if (existsSync(full)) {
        const st = statSync(full);
        artifacts.push({
          name: file,
          relativePath: relative(cwd, full),
          kind,
          bytes: st.size,
          sha256: sha256File(full),
        });
      }
    }

    const cpDir = join(runDir, "checkpoints");
    if (existsSync(cpDir)) {
      for (const cp of readdirSync(cpDir).sort()) {
        if (!cp.endsWith(".json")) continue;
        const full = join(cpDir, cp);
        const st = statSync(full);
        artifacts.push({
          name: `checkpoints/${cp}`,
          relativePath: relative(cwd, full),
          kind: "trial-checkpoint",
          bytes: st.size,
          sha256: sha256File(full),
        });
      }
    }

    return {
      runId,
      totalBytes: artifacts.reduce((acc, a) => acc + a.bytes, 0),
      artifacts,
    };
  }

  return {
    runsRoot,
    getRunDir,
    prepareManifest,
    startRun,
    listRuns,
    getStatus,
    cancelRun,
    resumeRun,
    retryRun,
    loadRunRecord,
    listArtifacts,
    readEvents: (/** @type {string} */ runId, /** @type {any} */ opts) => readRunEvents(getRunDir(runId), opts),
    readLogs: (/** @type {string} */ runId, /** @type {any} */ opts) => readRunLogs(getRunDir(runId), opts),
  };
}
