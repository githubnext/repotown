import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { glob, lstat, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { join, resolve } from "node:path";
import { Worker } from "node:worker_threads";
import CracktroSim from "../../public/cracktro/sim.js";
import { observeTrial } from "../../public/cracktro/studies/study.js";
import {
  catalog, dashboard, resolveStudy, shareLink, studyHistoricalDoc, studyId, studyLink, studyValue,
} from "../../public/studies.js";
import {
  compareStudyArms, DECISION_META, explainStudyResult, metricDefinition, summarizeStudyRun,
} from "../engine/study-semantics.js";
import { localAccessError } from "./local-access.mjs";
import { readBody } from "./real.mjs";

export const STUDIES_PATH = "/.repotown/studies";
const MAX_STORED_RUNS = 64;
const MAX_BODY_BYTES = 512 * 1024;
const RUN_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}$/;

function nodeWorker(model) {
  const thread = new Worker(new URL("../../scripts/study-worker.mjs", import.meta.url), { workerData: model });
  const events = new EventTarget();
  const exited = new Promise(resolveExit => thread.once("exit", resolveExit));
  thread.on("message", data => events.dispatchEvent(new MessageEvent("message", { data })));
  thread.on("error", error => events.dispatchEvent(Object.assign(new Event("error"), { error })));
  thread.on("messageerror", () => events.dispatchEvent(new Event("messageerror")));
  return Object.assign(events, {
    exited,
    postMessage: message => thread.postMessage(message),
    terminate: () => thread.terminate(),
  });
}

async function runNodeTrial({ model, arm, seed, config, steps, batchSteps = steps, trajectory = false }, signal) {
  if (!model.startsWith("file:")) throw new Error("Study models must be local files");
  if (signal?.aborted) throw signal.reason ?? Object.assign(new Error("Study cancelled."), { name: "AbortError" });
  const worker = nodeWorker(model);
  const sim = CracktroSim.create({ worker: () => worker, config, seed });
  let onAbort;
  try {
    const aborted = signal ? new Promise((_, reject) => {
      if (signal.aborted) {
        reject(signal.reason ?? Object.assign(new Error("Study cancelled."), { name: "AbortError" }));
        return;
      }
      onAbort = () => {
        void worker.terminate();
        reject(signal.reason ?? Object.assign(new Error("Study cancelled."), { name: "AbortError" }));
      };
      signal.addEventListener("abort", onAbort, { once: true });
    }) : null;
    await (aborted ? Promise.race([sim.ready, aborted]) : sim.ready);
    const observed = observeTrial(sim, steps, batchSteps, trajectory);
    const { position, state, states } = await (aborted ? Promise.race([observed, aborted]) : observed);
    return { arm, seed, config, position, state, ...(trajectory && { states }) };
  } catch (error) {
    if (signal?.aborted || error?.name === "AbortError") {
      throw Object.assign(new Error("Study cancelled."), { name: "AbortError" });
    }
    throw new Error(`${arm} (seed ${seed}): ${error.message}`, { cause: error });
  } finally {
    if (signal && onAbort) signal.removeEventListener("abort", onAbort);
    await sim.close().catch(() => {});
    await worker.exited;
  }
}

async function safeJsonFile(path, maxBytes = 8 * 1024 * 1024) {
  const stat = await lstat(path);
  if (!stat.isFile() || stat.size > maxBytes) throw new Error("Invalid study file");
  return JSON.parse(await readFile(path, "utf8"));
}

/**
 * Build a compact, LLM-safe and UI-ready Study Card payload from a study + run/comparison state.
 * Never includes raw trial arrays or large histories.
 */
export function buildStudyCardPayload(study, {
  run = null,
  comparison = null,
  selectedMetrics = undefined,
  referenceArm = undefined,
} = {}) {
  const { entry, spec, design, runs } = study;
  const metrics = (selectedMetrics?.length ? selectedMetrics : entry.metrics).slice(0, 6);
  const rows = run?.rows ?? [];
  const totalTrials = run?.totalTrials ?? runs.length;
  const completedTrials = run?.completedTrials ?? rows.length;
  const status = run?.status ?? "ready";
  const comp = comparison ?? (rows.length > 0 ? compareStudyArms(study, rows, {
    referenceArm,
    metrics,
    allowPartial: true,
  }) : null);

  const armSummaries = rows.length > 0
    ? summarizeStudyRun(study, rows, { allowPartial: true, metrics })
    : Object.keys(design.arms).map(arm => ({
      arm,
      completedSeeds: 0,
      expectedSeeds: design.seeds.length,
      metrics: Object.fromEntries(metrics.map(m => [m, {
        ...metricDefinition(entry, m),
        nTotal: 0, nObserved: 0, nMissing: 0, missingRate: 0,
        count: 0, mean: null, median: null, sd: null, min: null, max: null, ci95: null,
      }])),
    }));

  const decision = comp?.decision ?? (status === "running" ? {
    ...DECISION_META["insufficient-evidence"],
    rationale: `Running synthetic trials (${completedTrials} of ${totalTrials} complete)…`,
    caveats: [],
  } : status === "cancelled" ? {
    ...DECISION_META["insufficient-evidence"],
    rationale: `Stopped at ${completedTrials} of ${totalTrials} trials. Resume to finish all matched seeds.`,
    caveats: [],
  } : {
    ...DECISION_META.abstain,
    rationale: "Planned design; run the study to observe synthetic outcomes across matched seeds.",
    caveats: [],
  });

  return {
    kind: "study-card",
    studyId: run?.studyId ?? spec.id,
    template: entry.id,
    title: entry.title,
    question: entry.question,
    odd: entry.odd,
    historicalDoc: studyHistoricalDoc(entry),
    interpretation: entry.interpretation ?? null,
    runId: run?.runId ?? null,
    status,
    completedTrials,
    totalTrials,
    steps: design.steps,
    seeds: design.seeds,
    arms: Object.keys(design.arms),
    referenceArm: comp?.referenceArm ?? referenceArm ?? Object.keys(design.arms)[0] ?? null,
    selectedMetrics: metrics,
    armSummaries: armSummaries.map(a => ({
      arm: a.arm,
      completedSeeds: a.completedSeeds,
      expectedSeeds: a.expectedSeeds,
      metrics: Object.fromEntries(metrics.map(m => {
        const stat = a.metrics[m];
        return [m, {
          label: stat.label,
          direction: stat.direction,
          nObserved: stat.nObserved,
          nMissing: stat.nMissing,
          mean: stat.mean,
          ci95: stat.ci95,
        }];
      })),
    })),
    comparisons: (comp?.comparisons ?? []).map(c => ({
      referenceArm: c.referenceArm,
      candidateArm: c.candidateArm,
      sharedSeeds: c.sharedSeeds,
      primaryMetric: c.primaryMetric,
      decision: {
        status: c.decision.status,
        label: c.decision.label,
        tone: c.decision.tone,
        icon: c.decision.icon,
        rationale: c.decision.rationale,
      },
      metrics: c.metrics.map(m => ({
        metric: m.metric,
        label: m.label,
        direction: m.direction,
        nPaired: m.nPaired,
        missingRef: m.missingRef,
        missingArm: m.missingArm,
        referenceMean: m.referenceMean,
        candidateMean: m.candidateMean,
        meanDelta: m.meanDelta,
        pairedCi95: m.pairedCi95,
        decisionStatus: m.decision.status,
        decisionLabel: m.decision.label,
      })),
    })),
    decision: {
      status: decision.status,
      label: decision.label,
      tone: decision.tone,
      icon: decision.icon,
      rationale: decision.rationale,
      caveats: decision.caveats ?? [],
    },
    shareUrl: shareLink(spec),
    studyUrl: studyLink(spec),
  };
}

/**
 * Create a unified Studies service that dynamically delegates to `../studies/api.mjs` when available
 * and falls back cleanly to `public/studies.js` + `study-worker.mjs` + `study-semantics.js`.
 *
 * @param {{ cwd?: string, env?: NodeJS.ProcessEnv }} [options]
 */
export function createStudiesBackend({ cwd = process.cwd(), env = process.env } = {}) {
  const customDir = env.REPOTOWN_STUDIES_DIR ? resolve(cwd, env.REPOTOWN_STUDIES_DIR) : null;
  const defaultStudiesDir = customDir ?? resolve(cwd, ".repotown/studies");
  const defaultRunsDir = join(defaultStudiesDir, "runs");

  /** @type {Map<string, any>} */
  const memorySpecs = new Map();
  /** @type {Map<string, any>} */
  const runs = new Map();
  /** @type {Map<string, { controller: AbortController, promise: Promise<any> }>} */
  const activeControllers = new Map();

  let canonicalPromise = null;
  async function loadCanonicalService() {
    if (canonicalPromise !== null) return canonicalPromise;
    canonicalPromise = import(new URL("../studies/api.mjs", import.meta.url).href)
      .then(mod => typeof mod.createStudiesService === "function" ? mod.createStudiesService({ cwd, env }) : null)
      .catch(() => null);
    return canonicalPromise;
  }

  function shouldPersistToDisk() {
    if (customDir) return true;
    return existsSync(defaultRunsDir);
  }

  async function persistRunRecord(record) {
    if (!shouldPersistToDisk()) return;
    try {
      await mkdir(defaultRunsDir, { recursive: true });
      const file = join(defaultRunsDir, `${record.runId}.json`);
      const tmp = `${file}.${process.pid}.tmp`;
      await writeFile(tmp, `${JSON.stringify(record, null, 2)}\n`, "utf8");
      await rename(tmp, file);
    } catch { /* non-fatal if directory is read-only */ }
  }

  async function readDiskRun(runId) {
    if (!RUN_ID_RE.test(runId)) return null;
    for (const dir of [defaultRunsDir, resolve(cwd, ".repotown/research/runs")]) {
      const path = join(dir, `${runId}.json`);
      try {
        const data = await safeJsonFile(path);
        if (data && typeof data === "object") {
          const normalized = normalizeExternalRun(runId, data);
          if (normalized) return normalized;
        }
      } catch { /* try next */ }
    }
    const canonical = await loadCanonicalService();
    if (canonical) {
      for (const method of ["getRun", "status", "results"]) {
        if (typeof canonical[method] === "function") {
          try {
            const found = await canonical[method](runId);
            if (found) return normalizeExternalRun(runId, found);
          } catch { /* ignore */ }
        }
      }
    }
    return null;
  }

  function normalizeExternalRun(runId, raw) {
    const record = raw.run && typeof raw.run === "object" ? raw.run : raw;
    const spec = raw.spec ?? record.spec ?? (typeof record.studyId === "string" ? { id: record.studyId } : null);
    if (!spec) return null;
    const rows = Array.isArray(raw.rows) ? raw.rows : Array.isArray(record.rows) ? record.rows : Array.isArray(record.trials) ? record.trials : [];
    return {
      runId: record.runId ?? record.id ?? runId,
      studyId: spec.id,
      template: spec.template ?? spec.id,
      spec,
      status: record.status ?? (rows.length ? "completed" : "ready"),
      createdAt: record.createdAt ?? new Date().toISOString(),
      updatedAt: record.updatedAt ?? new Date().toISOString(),
      completedTrials: record.completedTrials ?? rows.length,
      totalTrials: record.totalTrials ?? rows.length,
      rows,
      error: record.error ?? null,
    };
  }

  async function discoverLocalSpecs() {
    const items = new Map(memorySpecs);
    try {
      const stat = await lstat(defaultStudiesDir);
      if (stat.isDirectory()) {
        for await (const file of glob("*.json", { cwd: defaultStudiesDir })) {
          const id = file.slice(0, -5);
          if (!studyId.test(id) || catalog.has(id)) continue;
          try {
            const spec = await safeJsonFile(join(defaultStudiesDir, file), 64 * 1024);
            if (spec?.id === id) items.set(id, spec);
          } catch { /* ignore invalid local file */ }
        }
      }
    } catch { /* directory absent */ }
    return items;
  }

  async function resolveTarget(input) {
    if (input && typeof input === "object" && !Array.isArray(input)) {
      if (typeof input.id === "string" && catalog.has(input.id) && Object.keys(input).length > 1 && !input.template) {
        return resolveStudy({ ...input, id: `${input.id}-custom`, template: input.id });
      }
      if (typeof input.id === "string" && !input.template) {
        const locals = await discoverLocalSpecs();
        const saved = locals.get(input.id);
        if (saved) return resolveStudy({ ...saved, ...input });
      }
      return resolveStudy(input);
    }
    if (typeof input !== "string" || !input.trim()) throw new Error("Expected a study ID or specification.");
    const id = input.trim();
    if (catalog.has(id)) return resolveStudy(id);
    const locals = await discoverLocalSpecs();
    if (locals.has(id)) return resolveStudy(locals.get(id));
    throw new Error(`Unknown study: ${id}`);
  }

  async function listStudies({ query = "" } = {}) {
    const locals = await discoverLocalSpecs();
    const items = [
      ...[...catalog.values()].map(entry => ({
        id: entry.id,
        template: entry.id,
        title: entry.title,
        question: entry.question,
        odd: entry.odd,
        historicalDoc: studyHistoricalDoc(entry),
        metrics: entry.metrics,
        source: "builtin",
      })),
      ...[...locals.values()].map(spec => {
        const entry = catalog.get(spec.template ?? spec.id);
        return {
          id: spec.id,
          template: spec.template ?? spec.id,
          title: entry ? `${entry.title} (local)` : spec.id,
          question: entry?.question ?? "",
          odd: entry?.odd ?? "",
          historicalDoc: studyHistoricalDoc(entry),
          metrics: entry?.metrics ?? [],
          source: "local",
        };
      }),
    ];
    const needle = String(query ?? "").trim().toLowerCase();
    if (!needle) return items;
    return items.filter(item =>
      [item.id, item.title, item.question, item.odd, ...item.metrics]
        .some(field => String(field ?? "").toLowerCase().includes(needle)),
    );
  }

  async function describeStudy(idOrSpec) {
    const study = await resolveTarget(idOrSpec);
    const { entry, spec, design, runs: trialList } = study;
    const latest = await findLatestRunForStudy(spec.id);
    const studyCard = buildStudyCardPayload(study, { run: latest });
    return {
      study: {
        id: spec.id,
        template: entry.id,
        title: entry.title,
        question: entry.question,
        odd: entry.odd,
        historicalDoc: studyHistoricalDoc(entry),
        interpretation: entry.interpretation ?? null,
        steps: design.steps,
        seeds: design.seeds,
        arms: design.arms,
        totalTrials: trialList.length,
        metrics: entry.metrics.map(m => metricDefinition(entry, m)),
      },
      studyCard,
    };
  }

  async function createCustomStudy(spec, { persist = false } = {}) {
    if (!spec || typeof spec !== "object" || Array.isArray(spec)) throw new Error("Expected a study specification object.");
    const locals = await discoverLocalSpecs();
    if (catalog.has(spec.id) || locals.has(spec.id)) {
      throw new Error(`Study already registered: ${spec.id}`);
    }
    const study = await resolveStudy(spec);
    memorySpecs.set(study.spec.id, study.spec);
    if (persist || customDir || existsSync(defaultStudiesDir)) {
      await mkdir(defaultStudiesDir, { recursive: true });
      const file = join(defaultStudiesDir, `${study.spec.id}.json`);
      await writeFile(file, `${JSON.stringify(study.spec, null, 2)}\n`, { flag: "wx" });
    }
    const studyCard = buildStudyCardPayload(study);
    return { spec: study.spec, design: study.design, totalTrials: study.runs.length, studyCard };
  }

  /** @param {Record<string, any>} [options] */
  async function planStudy({ id, spec, seeds, steps, arms, budget } = {}) {
    const base = spec ?? (typeof id === "string" ? id : null);
    if (!base) throw new Error("Specify a study ID or spec to plan.");
    const baseStudy = await resolveTarget(base);
    const hasOverrides = seeds !== undefined || steps !== undefined || arms !== undefined;
    const plannedSpec = hasOverrides ? {
      id: catalog.has(baseStudy.spec.id) ? `${baseStudy.spec.id}-plan` : baseStudy.spec.id,
      template: baseStudy.entry.id,
      ...(seeds !== undefined ? { seeds } : { seeds: baseStudy.design.seeds }),
      ...(steps !== undefined ? { steps } : { steps: baseStudy.design.steps }),
      ...(arms !== undefined ? { arms } : { arms: Object.keys(baseStudy.design.arms) }),
    } : baseStudy.spec;
    const resolved = hasOverrides ? await resolveStudy(plannedSpec) : baseStudy;
    const maxTrials = budget?.maxTrials ?? 128;
    const withinBudget = resolved.runs.length <= maxTrials;
    const studyCard = buildStudyCardPayload(resolved);
    return {
      plan: {
        studyId: baseStudy.spec.id,
        template: resolved.entry.id,
        title: resolved.entry.title,
        question: resolved.entry.question,
        arms: Object.keys(resolved.design.arms),
        seeds: resolved.design.seeds,
        steps: resolved.design.steps,
        totalTrials: resolved.runs.length,
        maxTrials,
        withinBudget,
        metrics: resolved.entry.metrics.slice(0, 8).map(m => metricDefinition(resolved.entry, m)),
      },
      studyCard,
    };
  }

  function compactRunView(record) {
    const { rows: _rows, ...rest } = record;
    return { ...rest, completedTrials: record.rows.length };
  }

  async function findLatestRunForStudy(id) {
    for (const record of [...runs.values()].reverse()) {
      if (record.studyId === id || record.template === id) return record;
    }
    return null;
  }

  async function getRunRecord(runId) {
    if (!runId || typeof runId !== "string" || !RUN_ID_RE.test(runId)) {
      throw new Error(`Invalid run ID: ${runId}`);
    }
    if (runs.has(runId)) return runs.get(runId);
    const disk = await readDiskRun(runId);
    if (disk) {
      runs.set(disk.runId, disk);
      return disk;
    }
    return null;
  }

  async function listRuns({ studyId: filterStudy = "" } = {}) {
    try {
      if (existsSync(defaultRunsDir)) {
        for await (const file of glob("*.json", { cwd: defaultRunsDir })) {
          const id = file.slice(0, -5);
          if (!runs.has(id)) {
            const disk = await readDiskRun(id);
            if (disk) runs.set(disk.runId, disk);
          }
        }
      }
    } catch { /* ignore */ }
    const all = [...runs.values()].reverse();
    const filtered = filterStudy ? all.filter(r => r.studyId === filterStudy || r.template === filterStudy) : all;
    return filtered.slice(0, 32).map(compactRunView);
  }

  function executeRunInBackground(study, record, jobs) {
    const controller = new AbortController();
    const workerCount = Math.max(1, Math.min(8, Number.isSafeInteger(jobs) ? jobs : Math.min(4, availableParallelism())));
    const existing = new Map(record.rows.map(row => [`${row.arm}\0${row.seed}`, row]));
    const ordered = new Array(study.runs.length);
    /** @type {number[]} */
    const pending = [];
    for (let i = 0; i < study.runs.length; i++) {
      const trial = study.runs[i];
      const prior = existing.get(`${trial.arm}\0${trial.seed}`);
      if (prior && prior.position?.step === trial.steps) ordered[i] = prior;
      else pending.push(i);
    }
    record.rows = ordered.filter(Boolean);
    record.completedTrials = record.rows.length;
    record.status = "running";
    record.error = null;
    record.updatedAt = new Date().toISOString();

    let cursor = 0;
    /** @type {any} */
    let firstError = null;
    const promise = (async () => {
      async function consume() {
        while (cursor < pending.length && !firstError) {
          if (controller.signal.aborted) {
            firstError ??= Object.assign(new Error("Study cancelled."), { name: "AbortError" });
            return;
          }
          const index = pending[cursor++];
          try {
            const row = await runNodeTrial(study.runs[index], controller.signal);
            ordered[index] = row;
            record.rows = ordered.filter(Boolean);
            record.completedTrials = record.rows.length;
            record.updatedAt = new Date().toISOString();
          } catch (error) {
            firstError ??= error;
            return;
          }
        }
      }
      try {
        if (pending.length > 0) {
          await Promise.all(Array.from({ length: Math.min(workerCount, pending.length) }, consume));
        }
        if (firstError) {
          if (controller.signal.aborted || firstError?.name === "AbortError") {
            record.status = "cancelled";
            record.error = null;
          } else {
            record.status = "failed";
            record.error = firstError.message;
          }
        } else {
          record.rows = ordered;
          record.completedTrials = ordered.length;
          record.status = "completed";
        }
      } finally {
        record.updatedAt = new Date().toISOString();
        activeControllers.delete(record.runId);
        await persistRunRecord(record);
      }
      return record;
    })();

    activeControllers.set(record.runId, { controller, promise });
    return promise;
  }

  /** @param {Record<string, any>} [options] */
  async function startRun({ id, spec, seeds, steps, arms, jobs, wait = false, timeoutMs = 60000, budget } = {}) {
    const base = spec ?? id;
    if (!base) throw new Error("Specify a study ID or specification to run.");
    const baseStudy = await resolveTarget(base);
    const hasOverrides = seeds !== undefined || steps !== undefined || arms !== undefined;
    const effectiveSpec = hasOverrides ? {
      id: catalog.has(baseStudy.spec.id) ? `${baseStudy.spec.id}-run` : baseStudy.spec.id,
      template: baseStudy.entry.id,
      ...(seeds !== undefined ? { seeds } : { seeds: baseStudy.design.seeds }),
      ...(steps !== undefined ? { steps } : { steps: baseStudy.design.steps }),
      ...(arms !== undefined ? { arms } : { arms: Object.keys(baseStudy.design.arms) }),
    } : baseStudy.spec;
    const study = hasOverrides ? await resolveStudy(effectiveSpec) : baseStudy;
    if (budget?.maxTrials !== undefined && study.runs.length > budget.maxTrials) {
      throw new Error(`Requested ${study.runs.length} trials, exceeding budget limit of ${budget.maxTrials} trials.`);
    }
    if (runs.size >= MAX_STORED_RUNS) {
      const oldestFinished = [...runs.entries()].find(([, r]) => r.status !== "running");
      if (oldestFinished) runs.delete(oldestFinished[0]);
    }
    const runId = `run-${study.entry.id}-${randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const record = {
      runId,
      studyId: baseStudy.spec.id,
      template: study.entry.id,
      spec: effectiveSpec,
      design: study.design,
      status: "running",
      createdAt: now,
      updatedAt: now,
      completedTrials: 0,
      totalTrials: study.runs.length,
      rows: [],
      error: null,
    };
    runs.set(runId, record);
    await persistRunRecord(record);
    const promise = executeRunInBackground(study, record, jobs);
    if (wait) {
      await Promise.race([
        promise,
        new Promise(resolveTimer => setTimeout(resolveTimer, Math.max(100, Math.min(timeoutMs, 85000))).unref()),
      ]);
    }
    const studyCard = buildStudyCardPayload(study, { run: record });
    return { run: compactRunView(record), studyCard };
  }

  async function getStatus(runId) {
    const record = await getRunRecord(runId);
    if (!record) throw Object.assign(new Error(`Unknown study run: ${runId}`), { status: 404 });
    const study = await resolveStudy(record.spec);
    const studyCard = buildStudyCardPayload(study, { run: record });
    return { run: compactRunView(record), studyCard };
  }

  async function cancelRun(runId) {
    const record = await getRunRecord(runId);
    if (!record) throw Object.assign(new Error(`Unknown study run: ${runId}`), { status: 404 });
    const active = activeControllers.get(runId);
    if (active) {
      active.controller.abort(Object.assign(new Error("Study cancelled."), { name: "AbortError" }));
      await active.promise.catch(() => {});
    } else if (record.status === "running") {
      record.status = "cancelled";
      record.updatedAt = new Date().toISOString();
      await persistRunRecord(record);
    }
    const study = await resolveStudy(record.spec);
    const studyCard = buildStudyCardPayload(study, { run: record });
    return { run: compactRunView(record), studyCard };
  }

  /**
   * @param {string} runId
   * @param {Record<string, any>} [options]
   */
  async function resumeRun(runId, { jobs, wait = false, timeoutMs = 60000 } = {}) {
    const record = await getRunRecord(runId);
    if (!record) throw Object.assign(new Error(`Unknown study run: ${runId}`), { status: 404 });
    const study = await resolveStudy(record.spec);
    if (record.status === "running" && activeControllers.has(runId)) {
      if (wait) await activeControllers.get(runId).promise.catch(() => {});
      return { run: compactRunView(record), studyCard: buildStudyCardPayload(study, { run: record }) };
    }
    if (record.status === "completed" && record.rows.length === study.runs.length) {
      return { run: compactRunView(record), studyCard: buildStudyCardPayload(study, { run: record }) };
    }
    const promise = executeRunInBackground(study, record, jobs);
    if (wait) {
      await Promise.race([
        promise,
        new Promise(resolveTimer => setTimeout(resolveTimer, Math.max(100, Math.min(timeoutMs, 85000))).unref()),
      ]);
    }
    return { run: compactRunView(record), studyCard: buildStudyCardPayload(study, { run: record }) };
  }

  /** @param {Record<string, any>} [options] */
  async function resolveRunOrLatest({ runId, id } = {}) {
    if (runId) {
      const record = await getRunRecord(runId);
      if (!record) throw Object.assign(new Error(`Unknown study run: ${runId}`), { status: 404 });
      return record;
    }
    if (id) {
      const latest = await findLatestRunForStudy(id);
      if (!latest) throw Object.assign(new Error(`No recorded runs for study "${id}". Run the study first.`), { status: 404 });
      return latest;
    }
    const newest = [...runs.values()].at(-1);
    if (!newest) throw Object.assign(new Error("No study runs recorded yet."), { status: 404 });
    return newest;
  }

  /** @param {Record<string, any>} [options] */
  async function getResults({ runId, id, metrics, includeRows = false } = {}) {
    const record = await resolveRunOrLatest({ runId, id });
    const study = await resolveStudy(record.spec);
    const complete = record.rows.length === study.runs.length && record.status === "completed";
    const summary = complete
      ? dashboard(study, record.rows)
      : summarizeStudyRun(study, record.rows, { allowPartial: true, metrics }).map(s => ({
        arm: s.arm,
        means: s.means,
        observations: s.observations,
      }));
    const comparison = record.rows.length > 0
      ? compareStudyArms(study, record.rows, { metrics, allowPartial: true })
      : null;
    const studyCard = buildStudyCardPayload(study, { run: record, comparison, selectedMetrics: metrics });
    return {
      run: compactRunView(record),
      spec: record.spec,
      design: study.design,
      summary: summary.map(({ arm, means, observations }) => ({
        arm,
        means: Object.fromEntries((metrics?.length ? metrics : study.entry.metrics).map((m, i) => [
          m,
          observations[i]?.length ? Number(means[i].toFixed(4)) : null,
        ])),
        observedCounts: Object.fromEntries((metrics?.length ? metrics : study.entry.metrics).map((m, i) => [
          m,
          observations[i]?.length ?? 0,
        ])),
      })),
      decision: studyCard.decision,
      studyCard,
      ...(includeRows ? {
        rows: record.rows.map(row => ({
          arm: row.arm,
          seed: row.seed,
          config: row.config,
          position: row.position,
          state: Object.fromEntries([
            ...study.entry.metrics.map(m => [m, row.state?.[m]]),
            ...(study.entry.measurementVersion ? [["measurementVersion", row.state?.measurementVersion]] : []),
            ...(row.state?.history !== undefined ? [["history", row.state.history]] : []),
            ...(row.state?.roles !== undefined ? [["roles", row.state.roles]] : []),
            ...(row.state?.bottleneck !== undefined ? [["bottleneck", row.state.bottleneck]] : []),
          ]),
        })),
        observedRows: record.rows.map(row => ({
          arm: row.arm,
          seed: row.seed,
          metrics: Object.fromEntries(study.entry.metrics.map(m => [m, studyValue(study.entry, row.state?.[m], m)])),
        })),
      } : {}),
    };
  }

  /** @param {Record<string, any>} [options] */
  async function compareRun({
    runId, id, referenceArm, candidateArm, metrics, direction, minSeeds, minEffect,
  } = {}) {
    const record = await resolveRunOrLatest({ runId, id });
    const study = await resolveStudy(record.spec);
    const report = compareStudyArms(study, record.rows, {
      referenceArm,
      candidateArm,
      metrics,
      direction,
      minSeeds,
      minEffect,
      allowPartial: true,
    });
    const studyCard = buildStudyCardPayload(study, {
      run: record,
      comparison: report,
      selectedMetrics: metrics,
      referenceArm: report.referenceArm,
    });
    return {
      run: compactRunView(record),
      comparison: {
        studyId: report.studyId,
        referenceArm: report.referenceArm,
        selectedMetrics: report.selectedMetrics,
        decision: report.decision,
        comparisons: studyCard.comparisons,
        scopeNote: report.scopeNote,
      },
      studyCard,
    };
  }

  /** @param {Record<string, any>} [options] */
  async function explainRun({
    runId, id, referenceArm, candidateArm, metrics, direction, extrapolated = false,
  } = {}) {
    const record = await resolveRunOrLatest({ runId, id });
    const study = await resolveStudy(record.spec);
    const { report, text } = explainStudyResult(study, record.rows, {
      referenceArm,
      candidateArm,
      metrics,
      direction,
      extrapolated,
      allowPartial: true,
    });
    const studyCard = buildStudyCardPayload(study, {
      run: record,
      comparison: report,
      selectedMetrics: metrics,
      referenceArm: report.referenceArm,
    });
    return {
      run: compactRunView(record),
      explanation: text,
      decision: report.decision,
      scopeNote: report.scopeNote,
      studyCard,
    };
  }

  function close() {
    for (const { controller } of activeControllers.values()) {
      controller.abort(Object.assign(new Error("Server closed."), { name: "AbortError" }));
    }
    activeControllers.clear();
  }

  return {
    listStudies,
    describeStudy,
    createCustomStudy,
    planStudy,
    listRuns,
    getRunRecord,
    startRun,
    getStatus,
    cancelRun,
    resumeRun,
    getResults,
    compareRun,
    explainRun,
    close,
  };
}

const readOnlyToolAnnotations = Object.freeze({ readOnlyHint: true, openWorldHint: false });

export const STUDY_MCP_TOOLS = Object.freeze([
  Object.freeze({
    name: "study_list",
    title: "List RepoTown Studies",
    description: "List or search built-in and registered RepoTown synthetic simulation studies by keyword.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        query: { type: "string", maxLength: 120, description: "Optional search keyword across ID, title, question, ODD, and metrics." },
      },
    },
    annotations: readOnlyToolAnnotations,
  }),
  Object.freeze({
    name: "study_describe",
    title: "Describe RepoTown Study",
    description: "Inspect a study's research question, ODD specification, arms, seeds, step horizon, and metric definitions.",
    inputSchema: {
      type: "object",
      required: ["id"],
      additionalProperties: false,
      properties: {
        id: { type: "string", minLength: 1, maxLength: 64 },
      },
    },
    annotations: readOnlyToolAnnotations,
  }),
  Object.freeze({
    name: "study_plan",
    title: "Plan RepoTown Study",
    description: "Validate a study configuration (seeds, steps, arms) and check trial budget without starting workers.",
    inputSchema: {
      type: "object",
      required: ["id"],
      additionalProperties: false,
      properties: {
        id: { type: "string", minLength: 1, maxLength: 64 },
        seeds: { type: "array", items: { type: "integer", minimum: 0 }, minItems: 1, maxItems: 64 },
        steps: { type: "integer", minimum: 1 },
        arms: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 16 },
        maxTrials: { type: "integer", minimum: 1, maximum: 128 },
      },
    },
    annotations: readOnlyToolAnnotations,
  }),
  Object.freeze({
    name: "study_run",
    title: "Run RepoTown Study",
    description: "Execute matched synthetic study trials in isolated workers without mutating the active town.",
    inputSchema: {
      type: "object",
      required: ["id"],
      additionalProperties: false,
      properties: {
        id: { type: "string", minLength: 1, maxLength: 64 },
        seeds: { type: "array", items: { type: "integer", minimum: 0 }, minItems: 1, maxItems: 64 },
        steps: { type: "integer", minimum: 1 },
        arms: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 16 },
        jobs: { type: "integer", minimum: 1, maximum: 8 },
        wait: { type: "boolean" },
        maxTrials: { type: "integer", minimum: 1, maximum: 128 },
      },
    },
    annotations: readOnlyToolAnnotations,
  }),
  Object.freeze({
    name: "study_status",
    title: "Check Study Run Status",
    description: "Read current completion status and trial count for a study run.",
    inputSchema: {
      type: "object",
      required: ["runId"],
      additionalProperties: false,
      properties: {
        runId: { type: "string", minLength: 1, maxLength: 96 },
      },
    },
    annotations: readOnlyToolAnnotations,
  }),
  Object.freeze({
    name: "study_cancel",
    title: "Cancel Study Run",
    description: "Stop an active study run while preserving completed trials.",
    inputSchema: {
      type: "object",
      required: ["runId"],
      additionalProperties: false,
      properties: {
        runId: { type: "string", minLength: 1, maxLength: 96 },
      },
    },
    annotations: readOnlyToolAnnotations,
  }),
  Object.freeze({
    name: "study_resume",
    title: "Resume Study Run",
    description: "Resume a stopped or partial study run without repeating completed seeds.",
    inputSchema: {
      type: "object",
      required: ["runId"],
      additionalProperties: false,
      properties: {
        runId: { type: "string", minLength: 1, maxLength: 96 },
        jobs: { type: "integer", minimum: 1, maximum: 8 },
        wait: { type: "boolean" },
      },
    },
    annotations: readOnlyToolAnnotations,
  }),
  Object.freeze({
    name: "study_results",
    title: "Read Study Results",
    description: "Read compact per-arm summaries, observed/censored counts, and decision status for a run.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        runId: { type: "string", minLength: 1, maxLength: 96 },
        id: { type: "string", minLength: 1, maxLength: 64 },
        metrics: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 12 },
      },
    },
    annotations: readOnlyToolAnnotations,
  }),
  Object.freeze({
    name: "study_compare",
    title: "Compare Study Arms",
    description: "Compare study arms on matched seeds using paired 95% bootstrap CIs and scientific decision rules.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        runId: { type: "string", minLength: 1, maxLength: 96 },
        id: { type: "string", minLength: 1, maxLength: 64 },
        referenceArm: { type: "string", minLength: 1, maxLength: 120 },
        candidateArm: { type: "string", minLength: 1, maxLength: 120 },
        metrics: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 12 },
        direction: { type: "string", enum: ["higher", "lower", "neutral"] },
        minSeeds: { type: "integer", minimum: 2, maximum: 64 },
        minEffect: { type: "number", minimum: 0 },
      },
    },
    annotations: readOnlyToolAnnotations,
  }),
  Object.freeze({
    name: "study_explain",
    title: "Explain Study Result",
    description: "Generate a faithful scientific explanation of observed trial evidence, censoring, abstention, and ODD scope.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        runId: { type: "string", minLength: 1, maxLength: 96 },
        id: { type: "string", minLength: 1, maxLength: 64 },
        referenceArm: { type: "string", minLength: 1, maxLength: 120 },
        candidateArm: { type: "string", minLength: 1, maxLength: 120 },
        metrics: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 12 },
        direction: { type: "string", enum: ["higher", "lower", "neutral"] },
        extrapolated: { type: "boolean" },
      },
    },
    annotations: readOnlyToolAnnotations,
  }),
]);

/**
 * Validate tool arguments before executing a Clover study tool.
 * @param {string} name
 * @param {any} args
 * @returns {string | null} Error message if invalid, or null if valid.
 */
export function validateStudyToolArgs(name, args) {
  const tool = STUDY_MCP_TOOLS.find(t => t.name === name);
  if (!tool) return `Unknown study tool: ${name}`;
  if (args == null) args = {};
  if (typeof args !== "object" || Array.isArray(args)) return "Expected an arguments object.";
  const schema = /** @type {any} */ (tool.inputSchema);
  const allowed = Object.keys(schema.properties ?? {});
  for (const key of Object.keys(args)) {
    if (!allowed.includes(key)) return `Unexpected argument "${key}" for ${name}.`;
  }
  for (const req of schema.required ?? []) {
    if (args[req] === undefined || args[req] === null || args[req] === "") {
      return `Missing required argument "${req}" for ${name}.`;
    }
  }
  if (args.id !== undefined && (typeof args.id !== "string" || args.id.length > 64)) return "Invalid study id.";
  if (args.runId !== undefined && (typeof args.runId !== "string" || !RUN_ID_RE.test(args.runId))) return "Invalid runId.";
  if (args.query !== undefined && (typeof args.query !== "string" || args.query.length > 120)) return "Invalid query.";
  if (args.seeds !== undefined && (!Array.isArray(args.seeds) || !args.seeds.length || args.seeds.length > 64 ||
      !args.seeds.every(n => Number.isSafeInteger(n) && n >= 0 && n <= 0xffffffff))) {
    return "seeds must be 1–64 non-negative uint32 integers.";
  }
  if (args.steps !== undefined && (!Number.isSafeInteger(args.steps) || args.steps < 1)) return "steps must be a positive integer.";
  if (args.arms !== undefined && (!Array.isArray(args.arms) || !args.arms.length || args.arms.length > 16 ||
      !args.arms.every(a => typeof a === "string" && a.trim().length > 0))) {
    return "arms must be 1–16 non-empty arm names.";
  }
  if (args.metrics !== undefined && (!Array.isArray(args.metrics) || !args.metrics.length || args.metrics.length > 12 ||
      !args.metrics.every(m => typeof m === "string" && m.trim().length > 0))) {
    return "metrics must be 1–12 metric names.";
  }
  if (args.direction !== undefined && !["higher", "lower", "neutral"].includes(args.direction)) {
    return "direction must be higher, lower, or neutral.";
  }
  if (args.maxTrials !== undefined && (!Number.isSafeInteger(args.maxTrials) || args.maxTrials < 1 || args.maxTrials > 128)) {
    return "maxTrials must be an integer between 1 and 128.";
  }
  if (args.jobs !== undefined && (!Number.isSafeInteger(args.jobs) || args.jobs < 1 || args.jobs > 8)) {
    return "jobs must be an integer between 1 and 8.";
  }
  if (args.wait !== undefined && typeof args.wait !== "boolean") return "wait must be a boolean.";
  if (args.extrapolated !== undefined && typeof args.extrapolated !== "boolean") return "extrapolated must be a boolean.";
  if (args.minSeeds !== undefined && (!Number.isSafeInteger(args.minSeeds) || args.minSeeds < 2 || args.minSeeds > 64)) {
    return "minSeeds must be an integer between 2 and 64.";
  }
  if (args.minEffect !== undefined && (typeof args.minEffect !== "number" || !Number.isFinite(args.minEffect) || args.minEffect < 0)) {
    return "minEffect must be a non-negative number.";
  }
  return null;
}

/**
 * Execute a validated Clover study tool against `backend`, returning compact LLM-safe summaries
 * (never raw trial populations) and an interactive `studyCard` when applicable.
 *
 * @param {ReturnType<typeof createStudiesBackend>} backend
 * @param {string} name
 * @param {Record<string, any>} [args]
 */
export async function executeStudyTool(backend, name, args = {}) {
  const err = validateStudyToolArgs(name, args);
  if (err) throw new Error(err);

  switch (name) {
    case "study_list": {
      const items = await backend.listStudies({ query: args.query ?? "" });
      return {
        summaryForLlm: {
          ok: true,
          total: items.length,
          studies: items.slice(0, 25).map(({ id, title, question, metrics, source }) => ({
            id,
            title,
            question,
            metrics: metrics.slice(0, 6),
            source,
          })),
          truncated: items.length > 25,
        },
        studyCard: null,
      };
    }
    case "study_describe": {
      const { study, studyCard } = await backend.describeStudy(args.id);
      return {
        summaryForLlm: {
          ok: true,
          study: {
            id: study.id,
            template: study.template,
            title: study.title,
            question: study.question,
            odd: study.odd,
            interpretation: study.interpretation,
            steps: study.steps,
            seedCount: study.seeds.length,
            defaultSeeds: study.seeds.slice(0, 16),
            arms: Object.keys(study.arms),
            totalTrials: study.totalTrials,
            metrics: study.metrics.slice(0, 12),
          },
        },
        studyCard,
      };
    }
    case "study_plan": {
      const { plan, studyCard } = await backend.planStudy({
        id: args.id,
        seeds: args.seeds,
        steps: args.steps,
        arms: args.arms,
        budget: args.maxTrials !== undefined ? { maxTrials: args.maxTrials } : undefined,
      });
      return {
        summaryForLlm: { ok: true, plan },
        studyCard,
      };
    }
    case "study_run": {
      const wait = args.wait ?? true;
      const { run, studyCard } = await backend.startRun({
        id: args.id,
        seeds: args.seeds,
        steps: args.steps,
        arms: args.arms,
        jobs: args.jobs,
        wait,
        timeoutMs: 45000,
        budget: args.maxTrials !== undefined ? { maxTrials: args.maxTrials } : undefined,
      });
      return {
        summaryForLlm: {
          ok: true,
          run,
          decision: studyCard.decision,
          armSummaries: studyCard.armSummaries,
          comparisons: studyCard.comparisons,
        },
        studyCard,
      };
    }
    case "study_status": {
      const { run, studyCard } = await backend.getStatus(args.runId);
      return {
        summaryForLlm: { ok: true, run, decision: studyCard.decision },
        studyCard,
      };
    }
    case "study_cancel": {
      const { run, studyCard } = await backend.cancelRun(args.runId);
      return {
        summaryForLlm: { ok: true, run, decision: studyCard.decision },
        studyCard,
      };
    }
    case "study_resume": {
      const wait = args.wait ?? true;
      const { run, studyCard } = await backend.resumeRun(args.runId, { jobs: args.jobs, wait, timeoutMs: 45000 });
      return {
        summaryForLlm: {
          ok: true,
          run,
          decision: studyCard.decision,
          armSummaries: studyCard.armSummaries,
          comparisons: studyCard.comparisons,
        },
        studyCard,
      };
    }
    case "study_results": {
      const res = await backend.getResults({
        runId: args.runId,
        id: args.id,
        metrics: args.metrics,
        includeRows: false,
      });
      return {
        summaryForLlm: {
          ok: true,
          run: res.run,
          summary: res.summary,
          decision: res.decision,
        },
        studyCard: res.studyCard,
      };
    }
    case "study_compare": {
      const res = await backend.compareRun({
        runId: args.runId,
        id: args.id,
        referenceArm: args.referenceArm,
        candidateArm: args.candidateArm,
        metrics: args.metrics,
        direction: args.direction,
        minSeeds: args.minSeeds,
        minEffect: args.minEffect,
      });
      return {
        summaryForLlm: {
          ok: true,
          run: res.run,
          comparison: res.comparison,
        },
        studyCard: res.studyCard,
      };
    }
    case "study_explain": {
      const res = await backend.explainRun({
        runId: args.runId,
        id: args.id,
        referenceArm: args.referenceArm,
        candidateArm: args.candidateArm,
        metrics: args.metrics,
        direction: args.direction,
        extrapolated: Boolean(args.extrapolated),
      });
      return {
        summaryForLlm: {
          ok: true,
          run: res.run,
          decision: res.decision,
          explanation: res.explanation,
          scopeNote: res.scopeNote,
        },
        studyCard: res.studyCard,
      };
    }
    default:
      throw new Error(`Unknown study tool: ${name}`);
  }
}

/**
 * Create the loopback-authenticated `/.repotown/studies` HTTP handler for `startPreview`.
 * @param {{ cwd?: string, env?: NodeJS.ProcessEnv, backend?: ReturnType<typeof createStudiesBackend> }} [options]
 */
export function createStudiesHttp({ cwd = process.cwd(), env = process.env, backend = createStudiesBackend({ cwd, env }) } = {}) {
  const token = randomUUID();

  function json(res, status, payload) {
    const body = JSON.stringify(payload);
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": Buffer.byteLength(body),
    });
    res.end(body);
  }

  return {
    token,
    backend,
    close() { backend.close(); },
    async handle(req, res) {
      if (req.method !== "GET" && req.method !== "POST") {
        res.setHeader("Allow", "GET, POST");
        return json(res, 405, { error: "Only GET and POST are supported." });
      }
      const denied = localAccessError(req, token);
      if (denied) return json(res, denied.status, { error: denied.error });

      const parsed = new URL(req.url || STUDIES_PATH, "http://localhost");
      const sub = parsed.pathname.slice(STUDIES_PATH.length).replace(/^\/+/, "");

      try {
        if (req.method === "GET") {
          if (!sub) {
            const query = parsed.searchParams.get("q") ?? "";
            const [studies, runs] = await Promise.all([
              backend.listStudies({ query }),
              backend.listRuns({ studyId: parsed.searchParams.get("study") ?? "" }),
            ]);
            return json(res, 200, { studies, runs });
          }
          if (sub === "describe") {
            const id = parsed.searchParams.get("id");
            if (!id) return json(res, 400, { error: "Missing study id parameter." });
            return json(res, 200, await backend.describeStudy(id));
          }
          if (sub === "runs") {
            const runs = await backend.listRuns({ studyId: parsed.searchParams.get("study") ?? "" });
            return json(res, 200, { runs });
          }
          if (sub.startsWith("runs/")) {
            const runId = decodeURIComponent(sub.slice(5));
            const compact = parsed.searchParams.get("compact") === "1";
            return json(res, 200, await backend.getResults({ runId, includeRows: !compact }));
          }
          return json(res, 404, { error: "Unknown studies endpoint." });
        }

        const body = await readBody(req, MAX_BODY_BYTES);
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          return json(res, 400, { error: "Expected a JSON object body." });
        }
        const { action } = body;
        switch (action) {
          case "list":
          case "search":
            return json(res, 200, { studies: await backend.listStudies({ query: body.query ?? "" }) });
          case "describe":
            return json(res, 200, await backend.describeStudy(body.spec ?? body.id));
          case "create":
          case "register":
            return json(res, 200, await backend.createCustomStudy(body.spec, { persist: Boolean(body.persist) }));
          case "plan":
            return json(res, 200, await backend.planStudy(body));
          case "run":
            return json(res, 200, await backend.startRun({ ...body, wait: Boolean(body.wait) }));
          case "runs":
            return json(res, 200, { runs: await backend.listRuns({ studyId: body.studyId ?? body.id ?? "" }) });
          case "status":
            return json(res, 200, await backend.getStatus(body.runId));
          case "cancel":
            return json(res, 200, await backend.cancelRun(body.runId));
          case "resume":
            return json(res, 200, await backend.resumeRun(body.runId, { jobs: body.jobs, wait: Boolean(body.wait) }));
          case "results":
            return json(res, 200, await backend.getResults({
              runId: body.runId,
              id: body.id,
              metrics: body.metrics,
              includeRows: Boolean(body.includeRows),
            }));
          case "compare":
            return json(res, 200, await backend.compareRun(body));
          case "explain":
            return json(res, 200, await backend.explainRun(body));
          default:
            return json(res, 400, { error: `Unknown studies action: ${String(action)}` });
        }
      } catch (error) {
        const status = error?.status ?? (/^Unknown study/.test(error?.message ?? "") ? 404 : 400);
        return json(res, status, { error: error?.message || "Studies request failed." });
      }
    },
  };
}
