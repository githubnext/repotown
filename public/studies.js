import entries from "./studies.json" with { type: "json" };
import viral from "./cracktro/studies/going-viral.json" with { type: "json" };
import { observeTrial, trials } from "./cracktro/studies/study.js";
import {
  METRIC_DEPENDENCY_GRAPH_VERSION, metricDefinition, metricDependencyGraphStatus, reviewReadyMetrics, studyMetricValue,
} from "./study-metrics.js";

export const STUDIES_API_PATH = "/.repotown/studies";
export const studyId = /^[a-z][a-z0-9-]{0,47}$/;
export const catalog = new Map();
for (const entry of entries) {
  const { id, title, question, odd, metrics, assets } = entry;
  if (!studyId.test(id) || catalog.has(id) || !title.trim() || !question.trim() || !odd ||
      !metrics.length || new Set(metrics).size !== metrics.length ||
      !assets.every(file => /^[a-z0-9-]+\.(js|json|html)$/.test(file))) throw new Error(`Invalid or duplicate study: ${id}`);
  catalog.set(id, entry);
}

// These are named variants of one trusted worker, not new simulation models.
export const gameplayFamilies = new Map(Object.entries(viral.families).map(([id, family]) => {
  const base = catalog.get("going-viral");
  return [id, { ...base, id, template: base.id, title: family.title, question: family.question,
    odd: "automation-gameplay.md", primary: family.metric,
    interpretation: "Synthetic gameplay only. Compare policies within each scenario prefix on matched seeds. Inspect gates separately.",
    metrics: [family.metric, ...base.metrics.filter(m => m !== family.metric)] }];
}));

export function gameplaySpec(id, gameDefinition) {
  const family = viral.families[id];
  const { weeks: steps, seeds = viral.seeds } = family;
  const arms = {};
  for (const [name, settings] of Object.entries(family.scenarios ?? { Base: {} })) {
    const contribution = JSON.parse(gameDefinition(family.game));
    const { game } = contribution;
    const { frequency, hours = 14, demand, turn, capital, decisions, automation, ...scenario } = settings;
    Object.assign(game.scenario, scenario);
    if (automation) Object.assign(game.scenario.automation, automation);
    if (demand) Object.assign(game.scenario.market, { demand, turn });
    if (capital != null) game.scenario.market.capital = capital;
    if (decisions) game.pacing.decisions = decisions;
    if (frequency != null) game.capabilities.push({ id: "integration", title: "Reconcile integration reports",
      pressure: "customers", at: 1, hours, frequency, repo: "parcel" });
    if (steps < game.pacing.weeks) {
      game.pacing.weeks = steps;
      game.chapters = game.chapters.filter(c => c.until <= steps);
    }
    if (id === "strategic-diversity") game.objectives.push({ metric: "insolvent", max: 0 });
    Object.assign(game.graders, { accountingViolations: { max: 0 }, exploitSignals: { max: 0 }, waitingWeeks: { max: 4 } });
    for (const policy of family.policies) arms[`${name}/${policy}`] = {
      policy, gameVersion: game.version, definition: JSON.stringify(contribution),
    };
  }
  return { id, template: "going-viral", steps, seeds, arms };
}

export function expandGameplaySpec(spec, gameDefinition) {
  const family = spec.family ?? spec.template ?? spec.id;
  if (spec.template && spec.template !== family && spec.template !== "going-viral")
    throw new Error("Gameplay families require the Going Viral worker.");
  const preset = gameplaySpec(family, gameDefinition);
  const result = { ...preset, ...spec, template: preset.template, family };
  if (Array.isArray(spec.arms)) result.arms = selectStudyArms(preset.arms, spec.arms, family);
  return result;
}

/** @param {{ archive?: string, historicalDoc?: string } | null | undefined} entry */
export function studyHistoricalDoc(entry) {
  return entry?.historicalDoc || entry?.archive || null;
}

/** @param {{ id?: string, archive?: string, historicalDoc?: string, exploreMode?: string } | null | undefined} entry */
export function isSnapshotExplore(entry) {
  return entry?.exploreMode === "snapshot" || Boolean(studyHistoricalDoc(entry)) ||
    ["observability", "actions-capacity", "runner-provisioning", "enterprise-capacity", "calibrated-enterprise", "enterprise-digital-twin"].includes(entry?.id ?? "");
}

export const MAX_BROWSER_SEEDS = 64;
export const MAX_BROWSER_TRIALS = 128;
export const MAX_HOST_SEEDS = 512;
export const MAX_HOST_TRIALS = 4096;

export const versionedStudy = template => template === "testing-automation-roi" || template === "cross-model-convergence";

export function studyEntryForDesign(entry, arms) {
  if (entry.id !== "agent-adoption-verification") return entry;
  const first = Object.values(arms)[0];
  const drain = first?.horizon === "seven-day-drain";
  if (drain || first?.horizon === "seven-day-exploratory") {
    const limitations = entry.limitations?.map(limitation => limitation.applicability?.forecastHorizonDays === 4 ?
      { ...limitation, applicability: { ...limitation.applicability, forecastHorizonDays: 7,
        ...(limitation.id === "adoption-cutoff-quality" && { operatingRegime: "seven-day exploratory native adoption" }) } } : limitation);
    return { ...entry,
      fidelityProfile: { ...entry.fidelityProfile,
        time: drain ? "Four intake days followed by one working day and an unstaffed weekend for queue drain." :
          "Seven calendar days for exploratory matched adoption, including an unstaffed weekend, without warm-up or queue drain.",
        workload: `Four synthetic authors and ${drain ? "sixteen" : "twenty"} keyed weekday maintenance issues, two runner slots and one independent approval; extra reviewers are review-only by default.` },
      interpretation: `${entry.interpretation} Exploratory seven-day horizon: unequal exposure and right censoring preclude interpreting cumulative counts as rates.`,
      ...(limitations && { limitations }) };
  }
  if (first?.panel !== "review-ready") return entry;
  const limitations = entry.limitations?.flatMap(limitation => {
    if (!Array.isArray(limitation.measurements)) return [limitation];
    const measurements = limitation.measurements.filter(name => reviewReadyMetrics.includes(name));
    return measurements.length ? [{ ...limitation, measurements }] : [];
  });
  return { ...entry, primary: "verdicts",
    question: "How do review effort and reviewer capacity change completed verdicts for identical ready revisions?",
    interpretation: "Matched review service only. Verdicts are not approvals, clean deliveries or an adoption effect.",
    fidelityProfile: { ...entry.fidelityProfile,
      executionPath: "Native reviewer service replay; no upstream adoption or defect generation.",
      granularity: "Individual review requests, approval seats and reviewer service attempts.",
      time: "One six-hour reviewer shift with a fixed cutoff; no queue drain.",
      workload: "Eight identical matched ready revisions, with two or four reviewers." },
    ...(limitations && { limitations }),
    metrics: [...reviewReadyMetrics] };
}

export function studyEntryForSpec(spec, entry) {
  const family = gameplayFamilies.get(spec.family ?? spec.id);
  if (spec.family !== undefined && (!family || spec.template !== family.template))
    throw new Error("Expected a gameplay family of the Going Viral worker.");
  if (spec.measurementVersion === undefined)
    return family && spec.template === family.template ? { ...family, id: entry.id } : entry;
  if (!versionedStudy(entry.id) ||
      (spec.measurementVersion !== 1 && spec.measurementVersion !== 2)) {
    throw new Error("Unsupported Study measurement version.");
  }
  return { ...entry, measurementVersion: spec.measurementVersion };
}

export function selectStudyArms(available, names, template) {
  if (!names.length) throw new Error("Select at least one study arm.");
  if (new Set(names).size !== names.length) throw new Error("Arm names must be distinct.");
  return Object.fromEntries(names.map(name => {
    if (typeof name !== "string" || !Object.hasOwn(available, name))
      throw new Error(`Unknown arm "${name}" for template "${template}". Available arms: ${Object.keys(available).join(", ")}.`);
    return [name, available[name]];
  }));
}

export function convergenceArmError(recipe, name, config) {
  if (!Object.hasOwn(recipe.arms, name) || config.mask !== recipe.arms[name].mask)
    return "Convergence arms must retain their registered treatment masks.";
  return null;
}

// Shared entries can select trials, never supply a worker URL or executable code.
export async function resolveStudy(input, { maxSeeds = MAX_HOST_SEEDS, maxTrials = MAX_HOST_TRIALS } = {}) {
  let spec = typeof input === "string" ? { id: input } : input;
  if (gameplayFamilies.has(spec?.family ?? spec?.template ?? spec?.id)) {
    const { gameDefinition } = await import("./engine/modules/gameplay-definition.js");
    spec = expandGameplaySpec(spec, gameDefinition);
  }
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) throw new Error("Expected a study entry.");
  const { id, template = id } = spec;
  const catalogEntry = catalog.get(template);
  if (!catalogEntry) throw new Error(`Unknown study: ${template}`);
  const entry = studyEntryForSpec(spec, catalogEntry);
  if (typeof id !== "string" || !studyId.test(id) ||
      (catalog.has(id) && Object.keys(spec).some(key => key !== "id" && key !== "measurementVersion")) ||
      Object.keys(spec).some(key => !["id", "template", "family", "seeds", "steps", "arms", "measurementVersion"].includes(key))) {
    throw new Error("Use a new lowercase study ID and only template, seeds, steps, arms and measurementVersion.");
  }
  const url = new URL(`./cracktro/studies/${template}.json`, import.meta.url);
  const { default: recipe } = await import(url.href, { with: { type: "json" } });
  const { seeds = recipe.seeds, steps = recipe.steps, arms = Object.keys(recipe.arms) } = spec;
  if (recipe.model !== `./${template}.js`) throw new Error(`Unexpected model for ${template}`);
  if (!Array.isArray(seeds) || seeds.length > maxSeeds || new Set(seeds).size !== seeds.length)
    throw new Error(`Choose up to ${maxSeeds} distinct seeds.`);
  if (steps > recipe.steps) throw new Error(`Maximum horizon: ${recipe.steps} steps.`);
  /** @type {any} */
  let selected;
  if (Array.isArray(arms)) {
    if (arms.length * seeds.length > maxTrials)
      throw new Error(`Choose distinct template arms and at most ${maxTrials} trials.`);
    selected = selectStudyArms(recipe.arms, arms, template);
  } else if (arms && typeof arms === "object") {
    const armEntries = Object.entries(arms);
    const isPlainArmObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
    if (!armEntries.length || !armEntries.every(([name, cfg]) => typeof name === "string" && name.trim().length > 0 && isPlainArmObj(cfg)) ||
        armEntries.length * seeds.length > maxTrials)
      throw new Error(`Choose distinct arm configurations and at most ${maxTrials} trials.`);
    selected = Object.fromEntries(armEntries.map(([name, cfg]) => [name, { ...cfg }]));
  } else {
    throw new Error(`Choose distinct template arms and at most ${maxTrials} trials.`);
  }
  if (template === "agent-adoption-verification") {
    const { validateDesign } = await import("./engine/modules/adoption-treatment.js");
    validateDesign(selected);
  }
  if (template === "cross-model-convergence") {
    for (const [name, config] of Object.entries(selected)) {
      const error = convergenceArmError(recipe, name, config);
      if (error) throw new Error(error);
    }
  }
  if ((template.startsWith("testing-") || versionedStudy(template)) && Object.values(selected).some(config =>
    config.measurementVersion !== undefined && config.measurementVersion !== (entry.measurementVersion ?? 1))) {
    throw new Error("Worker measurement version must match the Study protocol.");
  }
  if (versionedStudy(template) && entry.measurementVersion === 2) {
    selected = Object.fromEntries(Object.entries(selected).map(([name, config]) =>
      [name, { ...config, measurementVersion: 2 }]));
  }
  const browserRunnable = seeds.length <= MAX_BROWSER_SEEDS &&
    Object.keys(selected).length * seeds.length <= MAX_BROWSER_TRIALS;
  const design = { model: recipe.model, seeds, steps, arms: selected, batchSteps: recipe.batchSteps };
  const runs = trials(design, url);
  const pinnedSpec = versionedStudy(template) ? { ...spec, measurementVersion: entry.measurementVersion } : spec;
  return { entry: studyEntryForDesign(entry, selected), spec: pinnedSpec, design, runs, url, browserRunnable };
}

export function studyValue(entry, value, metric = "") {
  return studyMetricValue(entry, value, metric);
}

export function studyMeasurementMetadataSnapshot(entry, capturedAt = new Date().toISOString()) {
  return {
    source: { studyId: entry.id, templateId: entry.template ?? entry.id },
    capturedAt,
    measurementVersion: entry.measurementVersion ?? 1,
    metricDependencyGraphVersion: METRIC_DEPENDENCY_GRAPH_VERSION,
    metricDependencyGraphStatus: metricDependencyGraphStatus(entry),
    metrics: [...entry.metrics],
    metricDefinitions: Object.fromEntries(entry.metrics.map(metric => [metric, metricDefinition(entry, metric)])),
    limitations: structuredClone(entry.limitations ?? []),
    limitationDeclarationsKnown: Array.isArray(entry.limitations),
  };
}

const syntheticActionsMetrics = ["cancellations", "wasted", "cost", "utilization", "violations"];
const offlineActionsMetrics = ["workflowElapsed", "agentStartDelay", "runnerSeconds", "knownCredits", "missingCreditAttempts"];

export function dashboard({ entry, design }, rows) {
  return Object.keys(design.arms).map(arm => {
    const samples = rows.filter(row => row.arm === arm);
    if (samples.length !== design.seeds.length || samples.some((row, i) =>
      row.seed !== design.seeds[i] || row.position.step !== design.steps)) throw new Error(`Incomplete trials for ${arm}`);
    if (entry.measurementVersion && samples.some(row =>
      (row.state.measurementVersion === undefined && versionedStudy(entry.id)
        ? 1 : row.state.measurementVersion) !== entry.measurementVersion))
      throw new Error(`Wrong measurement version for ${arm}`);
    const actionsCapacity = entry.id === "actions-capacity";
    const offlineReplay = actionsCapacity && Boolean(design.arms[arm]?.workload);
    const inapplicable = !actionsCapacity ? [] : offlineReplay ? syntheticActionsMetrics : offlineActionsMetrics;
    const observations = entry.metrics.map(metric => samples.flatMap(({ state }) => {
      const value = state[metric];
      const unknownCredits = offlineReplay && metric === "inference" &&
        Number.isInteger(state.missingCreditAttempts) && state.missingCreditAttempts > 0;
      if (value === undefined && (inapplicable.includes(metric) || unknownCredits)) return [];
      if (!Number.isFinite(value)) throw new Error(`Missing numeric observation: ${metric}`);
      return studyValue(entry, value, metric) === null ? [] : [value];
    }));
    const means = observations.map(values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : -1);
    return { arm, means, observations };
  });
}

export function studyLink(spec) {
  const template = spec.template ?? spec.id;
  if (versionedStudy(template)) {
    const entry = studyEntryForSpec(spec, catalog.get(template));
    spec = { ...spec, measurementVersion: entry.measurementVersion ?? 1 };
  }
  const url = new URL("./studies.html", import.meta.url);
  url.hash = catalog.has(spec.id) && spec.measurementVersion === undefined ? spec.id : encodeURIComponent(JSON.stringify(spec));
  return url.href;
}

export function shareLink(spec) {
  if (spec && typeof spec === "object") {
    if (spec.arms !== undefined && !Array.isArray(spec.arms)) {
      throw new Error("Custom arm parameter configurations cannot be encoded as a template-only share hash; export results JSON instead.");
    }
    if (Array.isArray(spec.seeds) && spec.seeds.length > MAX_BROWSER_SEEDS) {
      throw new Error(`Portable browser share links support up to ${MAX_BROWSER_SEEDS} seeds; use sanitized JSON export instead.`);
    }
    if (Array.isArray(spec.seeds) && Array.isArray(spec.arms) && spec.arms.length * spec.seeds.length > MAX_BROWSER_TRIALS) {
      throw new Error(`Portable browser share links support up to ${MAX_BROWSER_TRIALS} trials; use sanitized JSON export instead.`);
    }
  }
  return `https://githubnext.github.io/repotown/studies.html${new URL(studyLink(spec)).hash}`;
}

export const savedStudiesKey = "repotown.studies.v1";
export function savedStudies() {
  return JSON.parse(localStorage.getItem(savedStudiesKey) ?? "[]");
}

export async function registerStudy(spec) {
  const study = await resolveStudy(spec, { maxSeeds: MAX_BROWSER_SEEDS, maxTrials: MAX_BROWSER_TRIALS });
  const saved = savedStudies();
  if (catalog.has(study.spec.id) || gameplayFamilies.has(study.spec.id) || saved.some(item => item.id === study.spec.id))
    throw new Error(`Study already registered: ${study.spec.id}`);
  localStorage.setItem(savedStudiesKey, JSON.stringify([...saved, study.spec]));
  return study;
}

export async function simulator() {
  return (await import("./cracktro/sim.js")).default;
}

/**
 * Extract and persist the private loopback studies token from the URL fragment without sending it over HTTP.
 * @param {Window & typeof globalThis} [win]
 * @returns {string | null}
 */
export function consumeStudiesToken(win = typeof window !== "undefined" ? window : undefined) {
  if (!win?.location) return null;
  try {
    const search = new URLSearchParams(win.location.search);
    if (search.has("practice")) return null;
  } catch { /* ignore malformed URL */ }
  const raw = win.location.hash.slice(1);
  let fresh = null;
  if (raw) {
    const parts = raw.split("&").filter(Boolean);
    if (
      !raw.startsWith("{") &&
      !raw.startsWith("%7B") &&
      !raw.startsWith("run:") &&
      parts.length > 0 &&
      parts.every(part => part.includes("="))
    ) {
      const params = new URLSearchParams(raw);
      fresh = params.get("studies");
      if (fresh !== null) {
        params.delete("studies");
        const nextHash = params.toString();
        win.history?.replaceState?.(win.history.state, "", win.location.pathname + win.location.search + (nextHash ? `#${nextHash}` : ""));
      }
    } else {
      const match = /^(?:(.*)&)?studies=([a-z0-9-]+)(?:&(.*))?$/i.exec(raw);
      if (match) {
        fresh = match[2];
        const rest = [match[1], match[3]].filter(Boolean).join("&");
        win.history?.replaceState?.(win.history.state, "", win.location.pathname + win.location.search + (rest ? `#${rest}` : ""));
      }
    }
  }
  try {
    if (fresh) win.sessionStorage?.setItem("repotown-studies", fresh);
    return fresh || win.sessionStorage?.getItem("repotown-studies") || null;
  } catch {
    return fresh;
  }
}

/**
 * Resolve loopback studies API configuration when running inside a local RepoTown preview.
 * @param {Window & typeof globalThis} [win]
 * @returns {Promise<{ endpoint: string, token: string } | null>}
 */
export async function resolveStudiesApi(win = typeof window !== "undefined" ? window : undefined) {
  if (!win?.document) return null;
  const token = consumeStudiesToken(win);
  if (!token) return null;
  const meta = win.document.querySelector('meta[name="repotown-studies"]');
  if (meta) return { endpoint: meta.getAttribute("content") || STUDIES_API_PATH, token };
  try {
    const response = await win.fetch("./preview.json", { mode: "same-origin", redirect: "error", cache: "no-store" });
    if (!response.ok) return null;
    const preview = await response.json();
    const endpoint = preview?.meta?.["repotown-studies"];
    return typeof endpoint === "string" && endpoint ? { endpoint, token } : null;
  } catch {
    return null;
  }
}

/**
 * Build a local dashboard link for a persisted run, carrying the loopback token in the fragment when needed.
 * Never include tokens in `shareLink`.
 * @param {string} runId
 * @param {{ spec?: { id: string, [k: string]: any }, token?: string | null, baseUrl?: string }} [options]
 */
export function studyRunLink(runId, { spec, token = null, baseUrl } = {}) {
  const url = new URL("./studies.html", baseUrl ?? import.meta.url);
  url.searchParams.set("run", runId);
  const hashParts = [];
  if (spec) hashParts.push(catalog.has(spec.id) && Object.keys(spec).length === 1 ? spec.id : encodeURIComponent(JSON.stringify(spec)));
  if (token) hashParts.push(`studies=${token}`);
  if (hashParts.length) url.hash = hashParts.join("&");
  return url.href;
}

const localRunsKey = "repotown.study.runs.v1";
const hasStorage = () => typeof window !== "undefined" || Boolean(Object.getOwnPropertyDescriptor(globalThis, "localStorage")?.value);

export function savedLocalRuns() {
  if (!hasStorage()) return [];
  try {
    return JSON.parse(localStorage.getItem(localRunsKey) ?? "[]");
  } catch {
    return [];
  }
}

export function saveLocalRun(record) {
  if (!hasStorage()) return;
  try {
    const runs = savedLocalRuns().filter(item => item.runId !== record.runId);
    runs.unshift(record);
    localStorage.setItem(localRunsKey, JSON.stringify(runs.slice(0, 24)));
  } catch { /* storage quota or private mode */ }
}

function recoverVersionedRun(record) {
  const spec = record.spec;
  const template = spec?.template ?? record.template ?? record.templateId ?? spec?.id ?? record.studyId;
  if (!versionedStudy(template)) return record;
  const versions = new Set();
  function observe(version) {
    if (version === undefined) return;
    if (version !== 1 && version !== 2) throw new Error("Unsupported persisted Study measurement version.");
    versions.add(version);
  }
  for (const version of [spec?.measurementVersion, record.measurementVersion,
    record.protocol?.measurementVersion, record.manifest?.protocol?.measurementVersion,
    record.entry?.measurementVersion]) observe(version);
  for (const config of Object.values(record.design?.arms ?? {})) observe(config?.measurementVersion);
  for (const row of record.rows ?? []) {
    const required = template === "cross-model-convergence" ? ["nativeCompleted", "completionSpread"] :
      ["week", "testingCost", "automationRoi", "projectedBreakEven"];
    if (!row.state || !required.every(metric => Number.isFinite(row.state[metric]))) {
      throw new Error("Cannot determine measurement version from incomplete persisted observations.");
    }
    // Unversioned observations belong to the original worker contract.
    observe(row.state.measurementVersion === undefined ? 1 : row.state.measurementVersion);
    observe(row.config?.measurementVersion);
  }
  if (versions.size !== 1) {
    throw new Error("Cannot determine measurement version: missing or conflicting persisted evidence.");
  }
  const [measurementVersion] = versions;
  if (spec !== undefined && (!spec || typeof spec !== "object" || Array.isArray(spec))) {
    throw new Error("Cannot determine historical specification from malformed persisted input.");
  }
  const id = record.studyId ?? template;
  const pinnedSpec = spec ?? { id, ...(id !== template ? { template } : {}) };
  return { ...record, spec: { ...pinnedSpec, measurementVersion } };
}

/**
 * Load a persisted run by ID from the loopback Studies API or browser storage.
 * @param {string} runId
 * @param {{ win?: Window & typeof globalThis }} [options]
 */
export async function loadStudyRun(runId, { win } = {}) {
  const api = await resolveStudiesApi(win);
  if (api) {
    const response = await (win?.fetch ?? fetch)(`${api.endpoint}/runs/${encodeURIComponent(runId)}`, {
      mode: "same-origin",
      redirect: "error",
      cache: "no-store",
      headers: { Authorization: `Bearer ${api.token}` },
    });
    if (response.ok) {
      const payload = await response.json();
      return { source: "server", ...payload };
    }
    if (response.status !== 404) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.error || `Could not load study run ${runId} (HTTP ${response.status}).`);
    }
  }
  const local = savedLocalRuns().find(item => item.runId === runId);
  if (local) {
    const recovered = recoverVersionedRun(local);
    return { source: "browser", run: recovered, spec: recovered.spec, rows: recovered.rows ?? [] };
  }
  throw new Error(`Unknown study run: ${runId}`);
}

export async function runTrial({ arm, seed, model, config, steps, batchSteps = steps, trajectory = false, signal = undefined }) {
  signal?.throwIfAborted?.();
  const runtime = await simulator();
  const sim = runtime.create({ model, config, seed });
  let onAbort;
  try {
    const aborted = signal ? new Promise((_, reject) => {
      if (signal.aborted) {
        reject(signal.reason ?? new DOMException("Study cancelled.", "AbortError"));
        return;
      }
      onAbort = () => {
        void sim.close();
        reject(signal.reason ?? new DOMException("Study cancelled.", "AbortError"));
      };
      signal.addEventListener("abort", onAbort, { once: true });
    }) : null;
    await (aborted ? Promise.race([sim.ready, aborted]) : sim.ready);
    const observed = observeTrial(sim, steps, batchSteps, trajectory);
    const { state, position, states } = await (aborted ? Promise.race([observed, aborted]) : observed);
    return { arm, seed, config, state, position, ...(trajectory && { states }) };
  } catch (error) {
    if (signal?.aborted || error?.name === "AbortError") {
      throw signal?.reason ?? (error instanceof Error ? error : new DOMException("Study cancelled.", "AbortError"));
    }
    throw new Error(`${arm} (seed ${seed}): ${error.message}`, { cause: error });
  } finally {
    if (signal && onAbort) signal.removeEventListener("abort", onAbort);
    await sim.close();
  }
}

/**
 * Execute all or remaining trials in `study.runs` with optional parallelism, cancellation, and checkpoint resume.
 * @param {Awaited<ReturnType<typeof resolveStudy>>} study
 * @param {(done: number, total: number, row?: any) => void} [progress]
 * @param {{ signal?: AbortSignal, jobs?: number, initialRows?: any[], onRow?: (row: any, index: number) => void, persist?: boolean }} [options]
 */
export async function runStudy(study, progress = (_done, _total) => {}, options = {}) {
  const { signal, jobs = 1, initialRows = [], onRow, persist = true } = options;
  const measurementMetadataSnapshot = studyMeasurementMetadataSnapshot(study.entry);
  const workerCount = Math.max(1, Math.min(8, Number.isSafeInteger(jobs) ? jobs : 1));
  const existing = new Map(initialRows.map(row => [`${row.arm}\0${row.seed}`, row]));
  /** @type {any[]} */
  const ordered = new Array(study.runs.length);
  /** @type {number[]} */
  const pendingIndices = [];
  let completed = 0;

  for (let i = 0; i < study.runs.length; i++) {
    const trial = study.runs[i];
    const prior = existing.get(`${trial.arm}\0${trial.seed}`);
    if (prior && prior.position?.step === trial.steps) {
      ordered[i] = prior;
      completed++;
    } else {
      pendingIndices.push(i);
    }
  }
  if (completed > 0 && pendingIndices.length > 0) progress(completed, study.runs.length);

  let cursor = 0;
  /** @type {any} */
  let firstError = null;
  async function worker() {
    while (cursor < pendingIndices.length && !firstError) {
      if (signal?.aborted) {
        firstError ??= signal.reason ?? new DOMException("Study cancelled.", "AbortError");
        return;
      }
      const index = pendingIndices[cursor++];
      try {
        const row = await runTrial({ ...study.runs[index], signal });
        ordered[index] = row;
        completed++;
        onRow?.(row, index);
        progress(completed, study.runs.length, row);
      } catch (error) {
        firstError ??= error;
        return;
      }
    }
  }

  if (pendingIndices.length > 0) {
    await Promise.all(Array.from({ length: Math.min(workerCount, pendingIndices.length) }, worker));
  }
  if (firstError) {
    const partialRows = ordered.filter(Boolean);
    if (firstError && typeof firstError === "object") {
      try { firstError.partialRows = partialRows; } catch { /* immutable error */ }
    }
    throw firstError;
  }

  const rows = ordered;
  const summary = dashboard(study, rows);
  if (persist) {
    try {
      localStorage.setItem(resultKey(study), JSON.stringify({ rows, measurementMetadataSnapshot }));
    } catch { /* quota */ }
  }
  return { summary, rows, measurementMetadataSnapshot };
}

function resultKey({ spec, design, entry }) {
  const version = entry.measurementVersion ? `.v${entry.measurementVersion}` : "";
  return `repotown.study.results.${spec.id}${version}.${JSON.stringify(design)}`;
}

function readResultCache(key) {
  const raw = localStorage.getItem(key);
  if (raw === null) return null;
  const saved = JSON.parse(raw);
  if (Array.isArray(saved)) return { rows: saved, measurementMetadataSnapshot: null };
  if (!saved || typeof saved !== "object" || !Array.isArray(saved.rows)) {
    throw new Error("Invalid saved study result cache.");
  }
  return {
    rows: saved.rows,
    measurementMetadataSnapshot: saved.measurementMetadataSnapshot ?? null,
  };
}

export function lastRun(study) {
  const current = readResultCache(resultKey(study));
  if (current) return current.rows;
  if (!versionedStudy(study.entry.id) || study.entry.measurementVersion !== 1) return null;
  const legacyKey = `repotown.study.results.${study.spec.id}.${JSON.stringify(study.design)}`;
  const legacy = readResultCache(legacyKey);
  if (!legacy) return null;
  const rows = legacy.rows;
  recoverVersionedRun({ spec: study.spec, design: study.design, rows });
  dashboard(study, rows);
  return rows;
}

export function lastRunMeasurementMetadata(study) {
  return readResultCache(resultKey(study))?.measurementMetadataSnapshot ?? null;
}

export async function showStudy(viewer, study, rowsOverride = null) {
  const trials = rowsOverride ?? lastRun(study);
  if (!trials) throw new Error(`No results yet. Try /studies run ${study.spec.id}`);
  const { spec, entry: { metrics }, design } = study;
  const summary = dashboard(study, trials);
  const rows = metrics.flatMap((metric, i) => {
    const peak = Math.max(0, ...summary.filter(item => item.observations[i].length).map(item => item.means[i]));
    return [
      ...summary.map(({ arm, means, observations }) => ({ kind: "mean", arm, metric, value: observations[i].length ? means[i] : null, peak })),
      ...trials.map(({ arm, seed, state }) => ({ kind: "trial", arm, seed, metric, value: studyValue(study.entry, state[metric], metric) })),
    ];
  });
  await viewer.ui.showStudy({ id: spec.id, metrics, steps: design.steps,
    seeds: design.seeds.length, rows: rows.map((row, index) => ({ id: String(index), ...row })) });
}

export async function studyCommand(text, progress) {
  const [, action = "list", id, template, seeds, steps, ...extra] = text.split(/\s+/);
  if (action === "forecast" && !id)
    return { text: "Compare synthetic projections on matched scenarios. Nothing is applied to your town.",
      href: new URL("./studies.html?cityTime#forecast", import.meta.url).href, label: "Forecast study outcomes" };
  if (action === "list" && !id) {
    const lines = [...catalog.values()].map(entry => `${entry.id}: ${entry.title}`);
    for (const saved of savedStudies()) lines.push(`${saved.id}: ${saved.template} (local)`);
    return { text: [...lines, "/studies create my-review review-gates 7,19", "/studies run my-review"].join("\n"),
      href: new URL("./studies.html", import.meta.url).href, label: "Browse studies" };
  }
  let study;
  if (action === "create" && id && template && !extra.length) {
    if (seeds && !/^\d+(,\d+)*$/.test(seeds)) throw new Error("Use comma-separated seeds, e.g. 7,19.");
    study = await registerStudy({ id, template, ...(seeds && { seeds: seeds.split(",").map(Number) }),
      ...(steps && { steps: Number(steps) }) });
  } else if (action === "register" && id) {
    study = await registerStudy(JSON.parse(text.replace(/^\/studies\s+register\s+/, "")));
  } else if (["run", "show", "share", "dashboard"].includes(action) && id && !template) {
    study = await resolveStudy(savedStudies().find(item => item.id === id) ?? id);
  } else {
    throw new Error("Usage: /studies list | forecast | create ID TEMPLATE [7,19] [STEPS] | register JSON | show/run/dashboard/share ID");
  }
  const { spec, entry, design, runs } = study;
  let reply = `${spec.id} · ${runs.length} trials · ${design.steps} steps\n${entry.question}`;
  if (action === "run") {
    const { summary } = await runStudy(study, progress);
    reply = `${spec.id} · ${runs.length} trials complete. Means by arm:\n` + summary.map(({ arm, means }) =>
      `${arm}: ${entry.metrics.map((name, i) => `${name} ${+means[i].toFixed(3)}`).join(", ")}`).join("\n");
  } else if (action === "share") reply = shareLink(spec);
  else if (action === "create" || action === "register") reply += `\nRegistered locally. Try /studies run ${spec.id}`;
  return { text: reply, href: studyLink(spec), label: "Study details and downloads",
    ...(["run", "dashboard"].includes(action) && { study }) };
}
