import { randomUUID } from "node:crypto";
import { validateMetricDependencyGraph } from "../../public/study-metrics.js";
import {
  catalog, shareLink, studyEntryForDesign, studyHistoricalDoc, studyId, studyLink, studyValue,
} from "../../public/studies.js";
import {
  compareStudyArms, DECISION_META, explainStudyResult, metricDefinition, studyLimitations, summarizeStudyRun,
} from "../engine/study-semantics.js";
import {
  buildPortableSpecFromManifest,
  createStudiesService,
  recomputeResultsFromRecord,
  StudyError,
} from "../studies/api.mjs";
import { METRIC_DEPENDENCY_GRAPH_VERSION } from "../studies/provenance.mjs";
import { localAccessError } from "./local-access.mjs";
import { readBody } from "./real.mjs";

export const STUDIES_PATH = "/.repotown/studies";
const MAX_BODY_BYTES = 512 * 1024;
const RUN_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}$/;

/**
 * Normalize canonical `semantics.mjs` direction strings (`higher-is-better` / `lower-is-better`)
 * into Study Card polarity strings (`higher` / `lower` / `neutral`).
 * @param {string | undefined} dir
 * @returns {"higher" | "lower" | "neutral"}
 */
function toCardDirection(dir) {
  if (dir === "higher-is-better" || dir === "higher") return "higher";
  if (dir === "lower-is-better" || dir === "lower") return "lower";
  return "neutral";
}

/**
 * Build Study Card comparisons directly from canonical `reduceStudyResults` output when raw trial rows
 * are not loaded in memory.
 * @param {Record<string, any>} canonicalResults
 * @param {any} entry
 * @param {readonly string[]} metrics
 */
function mapCanonicalComparisonsToCard(canonicalResults, entry, metrics) {
  const sci = canonicalResults.scientificOutcome ?? { decision: "abstain", reason: "" };
  const sciStatus = /** @type {keyof typeof DECISION_META} */ (
    Object.hasOwn(DECISION_META, sci.decision) ? sci.decision : "abstain"
  );
  const overallDecisionMeta = DECISION_META[sciStatus];

  return (canonicalResults.comparisons ?? []).map((/** @type {any} */ comp) => {
    const metricEntries = metrics.map(mName => {
      const m = comp.metrics?.[mName];
      const def = metricDefinition(entry, mName);
      const direction = m?.direction ? toCardDirection(m.direction) : def.direction;
      const nPaired = m?.nPairs ?? 0;
      const missingPairs = m?.missingPairs ?? 0;
      /** @type {keyof typeof DECISION_META} */
      let mStatus = "inconclusive";
      if (canonicalResults.adoption) mStatus = m?.ci95 ? "inconclusive" : "abstain";
      else if (direction === "neutral") mStatus = "abstain";
      else if (nPaired < 4 || !m?.ci95) mStatus = "insufficient-evidence";
      else if (m.directionallySupported) mStatus = "supported";
      else if (m.directionallyRegressed) mStatus = "rejected";
      const mMeta = DECISION_META[mStatus];
      return {
        metric: mName,
        label: m?.label ?? def.label,
        direction,
        nPaired,
        missingRef: missingPairs,
        missingArm: 0,
        referenceMean: m?.referenceMean ?? null,
        candidateMean: m?.candidateMean ?? null,
        meanDelta: m?.delta ?? null,
        pairedCi95: m?.ci95 ?? null,
        decisionStatus: mMeta.status,
        decisionLabel: mMeta.label,
      };
    });

    const primaryMetric = sci.endpoints ? null : sci.primaryMetric && metrics.includes(sci.primaryMetric)
      ? sci.primaryMetric
      : (metrics[0] ?? null);
    const primaryEntry = metricEntries.find(x => x.metric === primaryMetric) ?? metricEntries[0];
    const armDecisionMeta = canonicalResults.adoption || sci.endpoints || comp.candidateArm === sci.bestCandidateArm
      ? overallDecisionMeta
      : (DECISION_META[/** @type {keyof typeof DECISION_META} */ (primaryEntry?.decisionStatus ?? "abstain")] ?? overallDecisionMeta);

    return {
      referenceArm: comp.referenceArm,
      candidateArm: comp.candidateArm,
      sharedSeeds: primaryEntry?.nPaired ?? 0,
      primaryMetric,
      decision: {
        status: armDecisionMeta.status,
        label: armDecisionMeta.label,
        tone: armDecisionMeta.tone,
        icon: armDecisionMeta.icon,
        rationale: sci.reason || "",
      },
      metrics: metricEntries,
    };
  });
}

/**
 * Use only recorded identities and edges; unversioned graphs may be incomplete.
 * @param {string} id
 * @param {any} metadata
 */
export function recordedStudyLimitations(id, metadata) {
  const recordedMetrics = metadata?.metricsMeta;
  const hasRecordedMetrics = Array.isArray(recordedMetrics);
  const statuses = new Set((hasRecordedMetrics ? recordedMetrics : [])
    .map((/** @type {any} */ metric) => metric.dependencyGraphStatus));
  const recordedGraphStatus = statuses.size === 1 ? [...statuses][0]
    : [...statuses].some(status => status === "incomplete" || status === "complete") ? "incomplete" : "unknown";
  const allEdgesDeclared = hasRecordedMetrics && recordedMetrics.length > 0 &&
    recordedMetrics.every((/** @type {any} */ metric) => Array.isArray(metric.dependsOn));
  const graph = validateMetricDependencyGraph({ ...metadata, templateId: id, metricsMeta: recordedMetrics ?? [] });
  const hasCompleteGraph = graph.status === "complete";
  const dependencyGraphStatus = graph.status;
  const hasRecordedLimitations = Array.isArray(metadata?.limitations) &&
    (metadata.limitationDeclarationsKnown === true ||
      (metadata.limitationDeclarationsKnown === undefined && metadata.limitations.length > 0));
  return {
    entry: {
      id,
      templateId: id,
      metricDependencyGraphVersion: metadata?.metricDependencyGraphVersion,
      metrics: hasRecordedMetrics ? recordedMetrics.map((/** @type {any} */ metric) => metric.name) : [],
      restrictToKnownMetrics: hasRecordedMetrics,
      metricDependencyGraphStatus: dependencyGraphStatus,
      limitationDeclarationsKnown: hasRecordedLimitations,
      metricDefinitions: Object.fromEntries((hasRecordedMetrics ? recordedMetrics : []).map((/** @type {any} */ metric) =>
        [metric.name, graph.coverage !== "unknown" && graph.coverage !== "invalid" ? metric : {}])),
      limitations: hasRecordedLimitations ? metadata.limitations : [],
    },
    source: hasCompleteGraph ? "run manifest" : "run manifest; metric dependency metadata unavailable or incomplete",
    notice: [
      !hasRecordedMetrics && "This run has no recorded metric dependency metadata; only directly declared limitations can be reported.",
      hasRecordedMetrics && !hasCompleteGraph && metadata?.metricDependencyGraphVersion !== METRIC_DEPENDENCY_GRAPH_VERSION &&
        "This run's recorded metric dependency graph provenance is unavailable or unsupported; recorded dependencies may be incomplete.",
      hasRecordedMetrics && metadata?.metricDependencyGraphVersion === METRIC_DEPENDENCY_GRAPH_VERSION &&
        dependencyGraphStatus !== "complete" &&
        `This run's metric dependency graph is ${dependencyGraphStatus}; undeclared edges may hide affected metrics.`,
      hasRecordedMetrics && metadata?.metricDependencyGraphVersion === METRIC_DEPENDENCY_GRAPH_VERSION &&
        recordedGraphStatus === "complete" && !allEdgesDeclared &&
        "This run marks its metric dependency graph complete but has undeclared metric edges.",
      !hasRecordedLimitations && "This run's limitation declarations are unavailable in the recorded metadata.",
    ].filter(Boolean).join(" ") || null,
  };
}

/**
 * Build a compact, LLM-safe and UI-ready Study Card payload from a study + live/partial run
 * OR completed canonical `results` (`arms`, `comparisons`, `scientificOutcome`).
 * Never includes raw trial arrays or large histories.
 */
export function buildStudyCardPayload(study, {
  run = null,
  results: canonicalResults = null,
  comparison = null,
  selectedMetrics = undefined,
  referenceArm = undefined,
} = {}) {
  const { entry, spec, design, runs } = study;
  const metrics = (selectedMetrics?.length ? selectedMetrics : entry.metrics).slice(0, 6);

  const runState = run?.state ?? run;
  const rows = Array.isArray(run?.rows)
    ? run.rows
    : Array.isArray(run?.trials)
      ? run.trials
      : [];
  const effectiveResults = canonicalResults
    ?? (run?.manifest && run?.checkpoints ? recomputeResultsFromRecord(run) : (run?.results ?? null));

  const hasRunEvidence = Boolean(runState || effectiveResults || rows.length > 0);
  const status = runState?.status ?? effectiveResults?.executionStatus ?? "ready";
  const defaultTotal = runs?.length ?? (Object.keys(design.arms).length * design.seeds.length);
  const totalTrials = runState?.totalTrials
    ?? runState?.progress?.totalTrials
    ?? effectiveResults?.expectedTrials
    ?? (rows.length > 0 ? Math.max(rows.length, defaultTotal) : defaultTotal);
  const completedTrials = runState?.completedTrials
    ?? runState?.progress?.completedTrials
    ?? effectiveResults?.trialCount
    ?? rows.length;

  const isIncompleteRun = hasRunEvidence && (status !== "completed" || completedTrials < totalTrials);
  const incompleteRationale = `${completedTrials} of ${totalTrials} trials complete (status: ${status}); scientific claims require a completed matched panel.`;

  const comp = comparison ?? (rows.length > 0 ? compareStudyArms(study, rows, {
    referenceArm: referenceArm ?? effectiveResults?.referenceArm,
    metrics,
    allowPartial: true,
  }) : null);

  let formattedArmSummaries;
  if (rows.length > 0) {
    const summarized = comp?.arms ?? summarizeStudyRun(study, rows, { allowPartial: true, metrics });
    formattedArmSummaries = summarized.map(a => ({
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
    }));
  } else if (effectiveResults?.arms) {
    formattedArmSummaries = Object.keys(design.arms).map(arm => {
      const armStats = effectiveResults.arms[arm] ?? {};
      const firstStat = /** @type {any} */ (Object.values(armStats)[0]);
      return {
        arm,
        completedSeeds: firstStat?.totalTrials ?? (status === "completed" ? design.seeds.length : 0),
        expectedSeeds: design.seeds.length,
        metrics: Object.fromEntries(metrics.map(m => {
          const stat = armStats[m];
          const def = metricDefinition(entry, m);
          const nMissing = (stat?.missingCount ?? 0) + (stat?.censoredCount ?? 0);
          return [m, {
            label: stat?.label ?? def.label,
            direction: stat?.direction ? toCardDirection(stat.direction) : def.direction,
            nObserved: stat?.count ?? 0,
            nMissing,
            mean: stat?.mean ?? null,
            ci95: stat?.ci95 ?? null,
          }];
        })),
      };
    });
  } else {
    formattedArmSummaries = Object.keys(design.arms).map(arm => ({
      arm,
      completedSeeds: 0,
      expectedSeeds: design.seeds.length,
      metrics: Object.fromEntries(metrics.map(m => {
        const def = metricDefinition(entry, m);
        return [m, {
          label: def.label,
          direction: def.direction,
          nObserved: 0,
          nMissing: 0,
          mean: null,
          ci95: null,
        }];
      })),
    }));
  }

  const rawFormattedComparisons = comp
    ? (comp.comparisons ?? []).map(c => ({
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
    }))
    : effectiveResults?.comparisons
      ? mapCanonicalComparisonsToCard(effectiveResults, entry, metrics)
      : [];

  const formattedComparisons = isIncompleteRun
    ? rawFormattedComparisons.map((/** @type {any} */ c) => ({
      ...c,
      decision: {
        status: DECISION_META.abstain.status,
        label: DECISION_META.abstain.label,
        tone: DECISION_META.abstain.tone,
        icon: DECISION_META.abstain.icon,
        rationale: incompleteRationale,
      },
      metrics: c.metrics.map((/** @type {any} */ m) => ({
        ...m,
        decisionStatus: DECISION_META.abstain.status,
        decisionLabel: DECISION_META.abstain.label,
      })),
    }))
    : rawFormattedComparisons;

  let decision;
  if (isIncompleteRun) {
    decision = {
      ...DECISION_META.abstain,
      rationale: incompleteRationale,
      caveats: comparison?.decision?.caveats ?? comp?.decision?.caveats ?? [],
    };
  } else if (comparison?.decision) {
    decision = comparison.decision;
  } else if (effectiveResults?.scientificOutcome && !referenceArm && !selectedMetrics?.length) {
    const hasRecordedOutcome = Boolean(effectiveResults.recordedOutcomeStatus);
    const sci = hasRecordedOutcome
      ? effectiveResults.recordedOutcomeStatus === "recorded" && effectiveResults.recordedOutcomeMatchesReplay === true
        ? effectiveResults.completenessQualifiedOutcome : null
      : effectiveResults.scientificOutcome;
    const sciKey = /** @type {keyof typeof DECISION_META} */ (
      sci && Object.hasOwn(DECISION_META, sci.decision) ? sci.decision : "abstain"
    );
    decision = {
      ...DECISION_META[sciKey],
      rationale: sci?.reason ?? "The saved historical decision or its verified replay is unavailable or inconsistent.",
      caveats: comp?.decision?.caveats ?? [],
    };
  } else if (comp?.decision) {
    decision = comp.decision;
  } else if (hasRunEvidence && status === "completed") {
    decision = {
      ...DECISION_META["insufficient-evidence"],
      rationale: `Completed ${completedTrials} of ${totalTrials} synthetic trial(s); insufficient paired observations for comparative inference.`,
      caveats: [],
    };
  } else {
    decision = {
      ...DECISION_META.abstain,
      rationale: "Planned design; run the study to observe synthetic outcomes across matched seeds.",
      caveats: [],
    };
  }

  let safeShareUrl = null;
  try {
    safeShareUrl = shareLink(spec);
  } catch {
    safeShareUrl = null;
  }

  return {
    kind: "study-card",
    studyId: runState?.studyId ?? effectiveResults?.studyId ?? spec.id,
    template: entry.id,
    title: entry.title,
    question: entry.question,
    odd: entry.odd,
    historicalDoc: studyHistoricalDoc(entry),
    interpretation: entry.interpretation ?? effectiveResults?.interpretation ?? null,
    runId: runState?.runId ?? effectiveResults?.runId ?? null,
    status,
    completedTrials,
    totalTrials,
    steps: design.steps,
    seeds: design.seeds,
    arms: Object.keys(design.arms),
    referenceArm: comp?.referenceArm ?? effectiveResults?.referenceArm ?? referenceArm ?? Object.keys(design.arms)[0] ?? null,
    selectedMetrics: metrics,
    limitations: studyLimitations(study.limitationEntry ?? entry,
      selectedMetrics?.length ? selectedMetrics
        : study.limitationEntry?.restrictToKnownMetrics ? study.limitationEntry.metrics : entry.metrics,
      study.limitationSource, comp?.evaluatedGuardrails, comp?.implicitDecisionMetrics),
    limitationNotice: study.limitationNotice ?? null,
    armSummaries: formattedArmSummaries,
    comparisons: formattedComparisons,
    decision: {
      status: decision.status,
      label: decision.label,
      tone: decision.tone,
      icon: decision.icon,
      rationale: decision.rationale,
      caveats: decision.caveats ?? [],
    },
    shareUrl: safeShareUrl,
    studyUrl: studyLink(spec),
  };
}

/**
 * Map a StudyError into an HTTP-friendly Error carrying `.status`.
 * @param {any} err
 */
function toHttpStudyError(err) {
  if (err instanceof StudyError) {
    const status = err.code === "ERR_NOT_FOUND" ? 404 : err.code === "ERR_CONFLICT" ? 409 : 400;
    return Object.assign(new Error(err.message, { cause: err }), { status, code: err.code });
  }
  return err;
}

/**
 * Create a unified Studies backend that delegates directly to canonical `createStudiesService` (`../studies/api.mjs`),
 * sharing the exact `.repotown/runs/` (or `$REPOTOWN_STUDIES_DIR/runs/`) store across CLI, MCP, HTTP, and Clover.
 *
 * @param {{
 *   cwd?: string,
 *   repoRoot?: string,
 *   env?: NodeJS.ProcessEnv,
 *   service?: ReturnType<typeof createStudiesService>
 * }} [options]
 */
export function createStudiesBackend({
  cwd = process.cwd(),
  repoRoot = undefined,
  env = process.env,
  service: providedService = undefined,
} = {}) {
  const service = providedService ?? createStudiesService({ cwd, repoRoot, env });
  const hasExplicitStudiesDir = Boolean(env?.REPOTOWN_STUDIES_DIR);

  /**
   * Ephemeral spec overlay used ONLY when `createCustomStudy(spec, { persist: false })` is invoked
   * without `REPOTOWN_STUDIES_DIR` so read-only tests never dirty the repository checkout with spec files.
   * All runs execute and persist through canonical `service`!
   * @type {Map<string, Record<string, any>>}
   */
  const memorySpecs = new Map();

  /**
   * Active in-process AbortControllers for HTTP/Clover `wait: false` runs so `cancelRun` and `close()`
   * terminate worker threads deterministically without leaving orphan processes.
   * @type {Map<string, { controller: AbortController, promise: Promise<any> }>}
   */
  const inFlight = new Map();

  function resolveInputWithMemory(idOrSpec) {
    if (typeof idOrSpec === "string") {
      const trimmed = idOrSpec.trim();
      if (!trimmed) throw new Error("Expected a study ID or specification.");
      if (memorySpecs.has(trimmed)) return memorySpecs.get(trimmed);
      return trimmed;
    }
    if (idOrSpec && typeof idOrSpec === "object" && !Array.isArray(idOrSpec)) {
      if (typeof idOrSpec.id === "string" && !idOrSpec.template && memorySpecs.has(idOrSpec.id)) {
        return { ...memorySpecs.get(idOrSpec.id), ...idOrSpec };
      }
      if (typeof idOrSpec.id === "string" && catalog.has(idOrSpec.id) && Object.keys(idOrSpec).length > 1 && !idOrSpec.template) {
        return { ...idOrSpec, id: `${idOrSpec.id.slice(0, 40)}-custom`, template: idOrSpec.id };
      }
      return idOrSpec;
    }
    throw new Error("Expected a study ID or specification.");
  }

  /**
   * Build a `{ entry, spec, design, runs }` study view from a unified `service.describe` definition.
   * @param {Record<string, any>} def
   */
  function studyViewFromDefinition(def) {
    const templateId = def.template ?? def.id;
    const catalogEntry = catalog.get(templateId) ?? {
      id: templateId,
      title: def.title ?? def.id,
      question: def.question ?? "",
      odd: typeof def.odd === "string" ? def.odd : (def.odd?.file ?? ""),
      metrics: (def.metrics?.items ?? []).map((/** @type {any} */ m) => m.name),
    };
    const entry = templateId === "testing-automation-roi"
      ? { ...catalogEntry, measurementVersion: def.version ?? 1 } : catalogEntry;
    const design = {
      model: `./${templateId}.js`,
      seeds: def.design?.seeds ?? def.population?.seeds ?? [],
      steps: def.design?.steps ?? 1,
      batchSteps: def.design?.batchSteps ?? def.design?.steps ?? 1,
      arms: def.arms?.definitions ?? {},
    };
    const portableSpec = buildPortableSpecFromManifest(
      {
        studyId: def.id,
        templateId,
        protocol: { measurementVersion: def.version ?? 1 },
        design,
      },
      service.repoRoot,
    );
    const totalTrials = def.design?.totalTrials ?? (Object.keys(design.arms).length * design.seeds.length);
    return {
      entry: studyEntryForDesign(entry, design.arms),
      spec: portableSpec,
      design,
      runs: Array.from({ length: totalTrials }),
    };
  }

  /**
   * Convert a canonical `service.inspectRun(runId)` bundle into `{ study, compactRun, rows, verifiedResults, portableSpec }`.
   * @param {ReturnType<typeof service.inspectRun>} rec
   */
  function buildViewFromRunRecord(rec) {
    const { manifest, state } = rec;
    const templateId = manifest.templateId ?? state.templateId ?? manifest.studyId;
    const catalogEntry = catalog.get(templateId) ?? {
      id: templateId,
      title: manifest.title ?? manifest.studyId,
      question: manifest.protocol?.question ?? "",
      odd: manifest.studyMetadata?.oddFile ?? "",
      interpretation: manifest.studyMetadata?.interpretation ?? null,
      metrics: (manifest.studyMetadata?.metricsMeta ?? []).map((/** @type {any} */ m) => m.name),
    };
    const entry = templateId === "testing-automation-roi"
      ? { ...catalogEntry, measurementVersion: manifest.protocol?.measurementVersion ?? 1 }
      : catalogEntry;
    const portableSpec = buildPortableSpecFromManifest(manifest, service.repoRoot);
    const recordedLimitations = recordedStudyLimitations(templateId, {
      ...manifest.studyMetadata, measurementVersion: manifest.protocol?.measurementVersion,
    });
    const study = {
      entry: studyEntryForDesign(entry, manifest.design.arms),
      limitationEntry: recordedLimitations.entry,
      limitationSource: recordedLimitations.source,
      limitationNotice: recordedLimitations.notice,
      spec: portableSpec,
      design: manifest.design,
      runs: manifest.trialsPlan ?? [],
    };
    const verifiedResults = recomputeResultsFromRecord(rec);
    const rows = Array.isArray(rec.trials) ? rec.trials : [];
    const totalTrials = state.progress?.totalTrials ?? manifest.design?.totalTrials ?? rows.length;
    const completedTrials = state.progress?.completedTrials ?? rows.length;

    const compactRun = {
      runId: state.runId,
      studyId: state.studyId,
      template: templateId,
      templateId,
      spec: portableSpec,
      status: state.status,
      createdAt: state.createdAt,
      startedAt: state.startedAt ?? null,
      updatedAt: state.updatedAt,
      completedAt: state.completedAt ?? null,
      completedTrials,
      totalTrials,
      progress: state.progress,
      budget: state.budget ?? null,
      error: typeof state.error === "string" ? state.error : (state.error?.message ?? null),
    };

    return { study, compactRun, rows, verifiedResults, portableSpec };
  }

  function inspectCanonicalRun(runId) {
    if (!runId || typeof runId !== "string" || !RUN_ID_RE.test(runId)) {
      throw Object.assign(new Error(`Invalid run ID: ${runId}`), { status: 400 });
    }
    try {
      return service.inspectRun(runId);
    } catch (err) {
      throw toHttpStudyError(err);
    }
  }

  /** @param {{ runId?: string, id?: string }} [options] */
  function resolveRunIdOrLatest({ runId, id } = {}) {
    if (runId) {
      inspectCanonicalRun(runId);
      return runId;
    }
    if (id) {
      const targetId = String(id).trim();
      const matched = service.runs({ studyId: targetId, limit: 1 }).runs[0];
      if (!matched) {
        throw Object.assign(new Error(`No recorded runs for study "${targetId}". Run the study first.`), { status: 404 });
      }
      return matched.runId;
    }
    const latest = service.runs({ limit: 1 }).runs[0];
    if (!latest) {
      throw Object.assign(new Error("No study runs recorded yet."), { status: 404 });
    }
    return latest.runId;
  }

  async function listStudies({ query = "" } = {}) {
    const res = await service.list({ query: query || undefined, limit: 200 });
    const seen = new Set();
    const items = res.studies.map((/** @type {any} */ s) => {
      seen.add(s.id);
      const entry = catalog.get(s.template ?? s.id);
      return {
        id: s.id,
        template: s.template ?? s.id,
        title: s.source === "local" && entry && s.title === entry.title ? `${entry.title} (local)` : s.title,
        question: s.question ?? entry?.question ?? "",
        odd: typeof s.odd === "string" ? s.odd : (s.odd?.file ?? entry?.odd ?? ""),
        historicalDoc: studyHistoricalDoc(entry),
        metrics: Array.isArray(s.metrics) ? s.metrics : (entry?.metrics ?? []),
        source: s.source ?? (catalog.has(s.id) ? "builtin" : "local"),
      };
    });

    const needle = String(query ?? "").trim().toLowerCase();
    for (const [memId, spec] of memorySpecs) {
      if (seen.has(memId)) continue;
      const entry = catalog.get(spec.template ?? spec.id);
      const item = {
        id: memId,
        template: spec.template ?? spec.id,
        title: entry ? `${entry.title} (local)` : memId,
        question: spec.question ?? entry?.question ?? "",
        odd: entry?.odd ?? "",
        historicalDoc: studyHistoricalDoc(entry),
        metrics: entry?.metrics ?? [],
        source: "local",
      };
      if (
        !needle ||
        [item.id, item.title, item.question, item.odd, ...item.metrics]
          .some(f => String(f ?? "").toLowerCase().includes(needle))
      ) {
        items.push(item);
      }
    }
    return items;
  }

  async function describeStudy(idOrSpec) {
    let def;
    try {
      def = await service.describe(resolveInputWithMemory(idOrSpec));
    } catch (err) {
      if (err instanceof StudyError && err.code === "ERR_NOT_FOUND") {
        throw Object.assign(new Error(`Unknown study: ${String(idOrSpec)}`), { status: 404 });
      }
      throw toHttpStudyError(err);
    }

    const studyView = studyViewFromDefinition(def);
    const latestRunMeta = service.runs({ studyId: def.id, limit: 1 }).runs[0] ?? null;
    let studyCard;
    if (latestRunMeta) {
      const rec = service.inspectRun(latestRunMeta.runId);
      const { study: runStudy, verifiedResults } = buildViewFromRunRecord(rec);
      studyCard = buildStudyCardPayload(runStudy, { run: rec, results: verifiedResults });
    } else {
      studyCard = buildStudyCardPayload(studyView);
    }

    return {
      study: {
        id: def.id,
        template: def.template,
        title: def.title,
        question: def.question,
        odd: studyView.entry.odd,
        historicalDoc: studyHistoricalDoc(studyView.entry),
        interpretation: def.interpretation ?? null,
        steps: studyView.design.steps,
        seeds: studyView.design.seeds,
        arms: studyView.design.arms,
        totalTrials: studyView.runs.length,
        metrics: studyView.entry.metrics.map((/** @type {string} */ m) => metricDefinition(studyView.entry, m)),
      },
      studyCard,
    };
  }

  async function createCustomStudy(spec, { persist = false } = {}) {
    if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
      throw new Error("Expected a study specification object.");
    }
    if (typeof spec.id !== "string" || !studyId.test(spec.id)) {
      throw new Error(`Invalid study ID "${spec.id ?? ""}".`);
    }
    if (catalog.has(spec.id) || memorySpecs.has(spec.id)) {
      throw Object.assign(new Error(`Study already registered: ${spec.id}`), { status: 409 });
    }
    const existingLocal = await service.list({ source: "local", limit: 200 });
    if (existingLocal.studies.some((/** @type {any} */ s) => s.id === spec.id)) {
      throw Object.assign(new Error(`Study already registered: ${spec.id}`), { status: 409 });
    }

    const validation = await service.validate(spec);
    if (!validation.valid || !validation.normalized) {
      throw new Error(validation.errors.map((/** @type {any} */ e) => e.message).join("; ") || "Invalid study specification.");
    }

    if (persist || hasExplicitStudiesDir) {
      try {
        await service.register(validation.normalized);
      } catch (err) {
        throw toHttpStudyError(err);
      }
    } else {
      memorySpecs.set(validation.normalized.id, validation.normalized);
    }

    const def = await service.describe(resolveInputWithMemory(validation.normalized.id));
    const studyView = studyViewFromDefinition(def);
    const studyCard = buildStudyCardPayload(studyView);
    return {
      spec: validation.normalized,
      design: studyView.design,
      totalTrials: studyView.runs.length,
      studyCard,
    };
  }

  /** @param {Record<string, any>} [options] */
  async function planStudy({ id, spec, seeds, steps, arms, parameters, budget } = {}) {
    const rawBase = spec ?? (typeof id === "string" ? id : null);
    if (!rawBase) throw new Error("Specify a study ID or spec to plan.");
    const target = resolveInputWithMemory(rawBase);

    let fullPlan;
    let def;
    try {
      fullPlan = await service.plan(target, { seeds, steps, arms, parameters, budget });
      def = await service.describe(target);
    } catch (err) {
      if (err instanceof StudyError && err.code === "ERR_NOT_FOUND") {
        throw Object.assign(new Error(`Unknown study: ${String(rawBase)}`), { status: 404 });
      }
      throw toHttpStudyError(err);
    }

    const baseView = studyViewFromDefinition(def);
    const plannedArmNames = fullPlan.arms.names;
    const plannedSeeds = fullPlan.population.seeds;
    const selectedArms = fullPlan.arms.parameterCombinations
      ?? Object.fromEntries(plannedArmNames.map((/** @type {string} */ a) => [a, baseView.design.arms[a] ?? {}]));
    const plannedStudyView = {
      entry: baseView.entry,
      spec: buildPortableSpecFromManifest(
        {
          studyId: fullPlan.studyId,
          templateId: fullPlan.templateId,
          protocol: { measurementVersion: def.version ?? 1 },
          design: {
            seeds: plannedSeeds,
            steps: fullPlan.horizon.steps,
            arms: selectedArms,
          },
        },
        service.repoRoot,
      ),
      design: {
        ...baseView.design,
        seeds: plannedSeeds,
        steps: fullPlan.horizon.steps,
        arms: selectedArms,
      },
      runs: Array.from({ length: fullPlan.trials.totalTrials }),
    };

    const maxTrials = budget?.maxTrials ?? 128;
    const withinBudget = fullPlan.budgetCheck.withinBudget && fullPlan.trials.totalTrials <= maxTrials;
    const studyCard = buildStudyCardPayload(plannedStudyView);

    return {
      plan: {
        studyId: fullPlan.studyId,
        template: fullPlan.templateId,
        title: baseView.entry.title,
        question: baseView.entry.question,
        arms: plannedArmNames,
        seeds: plannedSeeds,
        steps: fullPlan.horizon.steps,
        totalTrials: fullPlan.trials.totalTrials,
        maxTrials,
        withinBudget,
        metrics: baseView.entry.metrics.slice(0, 8).map((/** @type {string} */ m) => metricDefinition(baseView.entry, m)),
      },
      studyCard,
    };
  }

  async function listRuns({ studyId: filterStudy = "" } = {}) {
    const listed = service.runs({
      studyId: filterStudy ? String(filterStudy).trim() : undefined,
      limit: 50,
    });
    return listed.runs.map((/** @type {any} */ item) => {
      try {
        const rec = service.inspectRun(item.runId);
        return buildViewFromRunRecord(rec).compactRun;
      } catch {
        return {
          runId: item.runId,
          studyId: item.studyId,
          template: item.templateId ?? item.studyId,
          templateId: item.templateId ?? item.studyId,
          spec: { id: item.templateId ?? item.studyId },
          status: item.status,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
          completedTrials: item.progress?.completedTrials ?? 0,
          totalTrials: item.progress?.totalTrials ?? 0,
          progress: item.progress,
          error: null,
        };
      }
    });
  }

  /** @param {Record<string, any>} [options] */
  async function startRun({
    id, spec, seeds, steps, arms, parameters, jobs, wait = false, timeoutMs = 60000, budget,
  } = {}) {
    const rawBase = spec ?? id;
    if (!rawBase) throw new Error("Specify a study ID or specification to run.");
    const target = resolveInputWithMemory(rawBase);

    const controller = new AbortController();
    /** @type {string | null} */
    let startedRunId = null;
    /** @type {((runId: string) => void) | null} */
    let notifyStarted = null;
    const startedPromise = new Promise(resolveStart => {
      notifyStarted = resolveStart;
    });

    const rawExec = service.run(target, {
      seeds,
      steps,
      arms,
      parameters,
      jobs,
      budget,
      background: false,
      signal: controller.signal,
      onEvent(ev) {
        if (!startedRunId && ev?.runId) {
          startedRunId = ev.runId;
          inFlight.set(ev.runId, { controller, promise: settledPromise });
        }
        if (ev?.runId && (ev.type === "study.started" || ev.type === "study.completed" || ev.type === "study.cancelled")) {
          notifyStarted?.(ev.runId);
        }
      },
    });

    const settledPromise = rawExec
      .then(res => {
        if (!startedRunId && res?.runId) startedRunId = res.runId;
        if (res?.runId) notifyStarted?.(res.runId);
        return res;
      })
      .catch(err => {
        const details = /** @type {any} */ (err instanceof StudyError ? err.details : null);
        if (err instanceof StudyError && err.code === "ERR_BUDGET" && details?.runId) {
          startedRunId = details.runId;
          notifyStarted?.(details.runId);
          return details;
        }
        throw toHttpStudyError(err);
      })
      .finally(() => {
        if (startedRunId) inFlight.delete(startedRunId);
      });

    if (wait) {
      await Promise.race([
        settledPromise,
        new Promise(resolveTimer => setTimeout(resolveTimer, Math.max(100, Math.min(timeoutMs, 85000))).unref()),
      ]);
      // Prevent unhandled rejection if run continues in background after timeoutMs
      settledPromise.catch(() => {});
    } else {
      await Promise.race([startedPromise, settledPromise]);
      settledPromise.catch(() => {});
    }

    if (!startedRunId) {
      throw new Error("Failed to initialize study run.");
    }

    const rec = inspectCanonicalRun(startedRunId);
    const { study, compactRun, verifiedResults } = buildViewFromRunRecord(rec);
    const studyCard = buildStudyCardPayload(study, { run: rec, results: verifiedResults });
    return { run: compactRun, studyCard };
  }

  async function getStatus(runId) {
    const rec = inspectCanonicalRun(runId);
    const { study, compactRun, verifiedResults } = buildViewFromRunRecord(rec);
    const studyCard = buildStudyCardPayload(study, { run: rec, results: verifiedResults });
    return { run: compactRun, studyCard };
  }

  async function cancelRun(runId) {
    inspectCanonicalRun(runId);
    const active = inFlight.get(runId);
    if (active) {
      active.controller.abort(Object.assign(new Error("Study cancelled."), { name: "AbortError" }));
      await active.promise.catch(() => {});
    }
    try {
      await service.cancel(runId, { reason: "http-cancel" });
    } catch (err) {
      if (!(err instanceof StudyError && err.code === "ERR_CONFLICT")) {
        throw toHttpStudyError(err);
      }
    }
    const rec = inspectCanonicalRun(runId);
    const { study, compactRun, verifiedResults } = buildViewFromRunRecord(rec);
    const studyCard = buildStudyCardPayload(study, { run: rec, results: verifiedResults });
    return { run: compactRun, studyCard };
  }

  /**
   * @param {string} runId
   * @param {Record<string, any>} [options]
   */
  async function resumeRun(runId, { jobs, budget, wait = false, timeoutMs = 60000 } = {}) {
    const initialRec = inspectCanonicalRun(runId);
    if (initialRec.state.status === "completed" && initialRec.trials.length === initialRec.manifest.design.totalTrials) {
      const { study, compactRun, verifiedResults } = buildViewFromRunRecord(initialRec);
      return { run: compactRun, studyCard: buildStudyCardPayload(study, { run: initialRec, results: verifiedResults }) };
    }
    const existingActive = inFlight.get(runId);
    if (existingActive) {
      if (wait) await existingActive.promise.catch(() => {});
      const rec = inspectCanonicalRun(runId);
      const { study, compactRun, verifiedResults } = buildViewFromRunRecord(rec);
      return { run: compactRun, studyCard: buildStudyCardPayload(study, { run: rec, results: verifiedResults }) };
    }

    const controller = new AbortController();
    /** @type {(() => void) | null} */
    let notifyStarted = null;
    const startedPromise = new Promise(resolveStart => {
      notifyStarted = () => resolveStart(undefined);
    });

    const rawResume = service.resume(runId, {
      jobs,
      budget,
      background: false,
      signal: controller.signal,
      onEvent(ev) {
        if (ev?.type === "study.started" || ev?.type === "study.completed" || ev?.type === "study.cancelled") {
          notifyStarted?.();
        }
      },
    });

    const settledPromise = rawResume
      .catch(err => {
        if (err instanceof StudyError && err.code === "ERR_BUDGET") {
          notifyStarted?.();
          return err.details;
        }
        throw toHttpStudyError(err);
      })
      .finally(() => {
        inFlight.delete(runId);
      });

    inFlight.set(runId, { controller, promise: settledPromise });

    if (wait) {
      await Promise.race([
        settledPromise,
        new Promise(resolveTimer => setTimeout(resolveTimer, Math.max(100, Math.min(timeoutMs, 85000))).unref()),
      ]);
      settledPromise.catch(() => {});
    } else {
      await Promise.race([startedPromise, settledPromise]);
      settledPromise.catch(() => {});
    }

    const rec = inspectCanonicalRun(runId);
    const { study, compactRun, verifiedResults } = buildViewFromRunRecord(rec);
    const studyCard = buildStudyCardPayload(study, { run: rec, results: verifiedResults });
    return { run: compactRun, studyCard };
  }

  /**
   * Return the full persisted run record (`{ run, spec, design, rows, results, decision, studyCard }`)
   * for `studies.html?run=<runId>` and programmatic callers, preserving custom arm config objects.
   * @param {string} runId
   */
  async function getRawRun(runId) {
    // The portable spec already preserves overrides. Adding them to a bare catalog ID makes it invalid.
    return getResults({ runId, includeRows: true });
  }

  /** @param {Record<string, any>} [options] */
  async function getResults({ runId, id, metrics, includeRows = false } = {}) {
    const targetRunId = resolveRunIdOrLatest({ runId, id });
    const rec = inspectCanonicalRun(targetRunId);
    const canonicalResults = await service.results(targetRunId, { includeTrials: false });
    const { study, compactRun, rows, verifiedResults, portableSpec } = buildViewFromRunRecord(rec);

    const selectedMetricNames = metrics?.length ? metrics : study.entry.metrics;
    const summary = Object.keys(study.design.arms).map(arm => {
      const armStats = verifiedResults?.arms?.[arm] ?? {};
      return {
        arm,
        means: Object.fromEntries(selectedMetricNames.map((/** @type {string} */ m) => {
          const meanVal = armStats[m]?.mean;
          return [m, typeof meanVal === "number" && Number.isFinite(meanVal) ? Number(meanVal.toFixed(4)) : null];
        })),
        observedCounts: Object.fromEntries(selectedMetricNames.map((/** @type {string} */ m) => [
          m,
          armStats[m]?.count ?? 0,
        ])),
      };
    });

    const studyCard = buildStudyCardPayload(study, {
      run: rec,
      results: verifiedResults,
      selectedMetrics: metrics,
    });

    return {
      run: compactRun,
      spec: portableSpec,
      design: study.design,
      summary,
      results: canonicalResults,
      decision: studyCard.decision,
      studyCard,
      ...(includeRows ? {
        rows: rows.map(row => ({
          arm: row.arm,
          seed: row.seed,
          config: row.config,
          position: row.position,
          state: row.state,
        })),
        observedRows: rows.map(row => ({
          arm: row.arm,
          seed: row.seed,
          metrics: Object.fromEntries(study.entry.metrics.map((/** @type {string} */ m) => [
            m,
            studyValue(study.entry, row.state?.[m], m),
          ])),
        })),
      } : {}),
    };
  }

  /** @param {Record<string, any>} [options] */
  async function compareRun({
    runId, id, referenceArm, candidateArm, metrics, direction, minSeeds, minEffect,
  } = {}) {
    const targetRunId = resolveRunIdOrLatest({ runId, id });
    const rec = inspectCanonicalRun(targetRunId);
    const { study, compactRun, rows, verifiedResults } = buildViewFromRunRecord(rec);

    // Delegate canonical comparison check to `service.compare` while formatting Study Card report
    await service.compare(targetRunId, undefined, {
      referenceArm,
      armB: candidateArm,
      metrics,
    });

    const report = compareStudyArms(study, rows, {
      referenceArm: referenceArm ?? verifiedResults?.referenceArm,
      candidateArm,
      metrics,
      direction,
      minSeeds,
      minEffect,
      allowPartial: true,
    });
    const studyCard = buildStudyCardPayload(study, {
      run: rec,
      results: verifiedResults,
      comparison: report,
      selectedMetrics: metrics,
      referenceArm: report.referenceArm,
    });
    return {
      run: compactRun,
      comparison: {
        studyId: compactRun.studyId,
        referenceArm: report.referenceArm,
        selectedMetrics: report.selectedMetrics,
        limitations: studyCard.limitations,
        limitationNotice: studyCard.limitationNotice,
        decision: studyCard.decision,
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
    const targetRunId = resolveRunIdOrLatest({ runId, id });
    const rec = inspectCanonicalRun(targetRunId);
    const { study, compactRun, rows, verifiedResults } = buildViewFromRunRecord(rec);

    const isIncomplete = compactRun.status !== "completed" || compactRun.completedTrials < compactRun.totalTrials;
    const { report, text } = explainStudyResult(study, rows, {
      referenceArm: referenceArm ?? verifiedResults?.referenceArm,
      candidateArm,
      metrics,
      direction,
      extrapolated,
      allowPartial: true,
      incomplete: isIncomplete ? {
        status: compactRun.status,
        completedTrials: compactRun.completedTrials,
        totalTrials: compactRun.totalTrials,
      } : undefined,
    });

    let canonicalExplain = null;
    if (rows.length > 0 && !isIncomplete) {
      try {
        canonicalExplain = await service.explain(targetRunId, { audience: "researcher" });
      } catch {}
    }

    const studyCard = buildStudyCardPayload(study, {
      run: rec,
      results: verifiedResults,
      comparison: report,
      selectedMetrics: metrics,
      referenceArm: report.referenceArm,
    });

    return {
      run: compactRun,
      explanation: text,
      canonicalExplanation: canonicalExplain,
      decision: studyCard.decision,
      scopeNote: report.scopeNote,
      studyCard,
    };
  }

  function close() {
    const pending = [...inFlight.values()];
    for (const { controller } of pending) {
      controller.abort(Object.assign(new Error("Server closed."), { name: "AbortError" }));
    }
    inFlight.clear();
    return Promise.allSettled(pending.map(p => p.promise));
  }

  return {
    service,
    listStudies,
    describeStudy,
    createCustomStudy,
    planStudy,
    listRuns,
    getRawRun,
    getRunRecord: getRawRun,
    startRun,
    getStatus,
    cancelRun,
    resumeRun,
    getResults,
    diagnoseRun: runId => service.diagnose(runId),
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
    name: "study_diagnose",
    title: "Inspect Study Evidence",
    description: "Read qualification, graph coverage, evidence gaps and remaining work. Does not execute trials.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["runId"],
      properties: { runId: { type: "string", minLength: 1, maxLength: 96 } },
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
          limitationNotice: studyCard.limitationNotice,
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
          limitationNotice: studyCard.limitationNotice,
        },
        studyCard,
      };
    }
    case "study_status": {
      const { run, studyCard } = await backend.getStatus(args.runId);
      return {
        summaryForLlm: { ok: true, run, decision: studyCard.decision, limitationNotice: studyCard.limitationNotice },
        studyCard,
      };
    }
    case "study_cancel": {
      const { run, studyCard } = await backend.cancelRun(args.runId);
      return {
        summaryForLlm: { ok: true, run, decision: studyCard.decision, limitationNotice: studyCard.limitationNotice },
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
          limitationNotice: studyCard.limitationNotice,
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
          limitations: res.studyCard.limitations,
          limitationNotice: res.studyCard.limitationNotice,
          ...(res.results?.convergence?.diagnostics?.reviewerService && {
            reviewerService: res.results.convergence.diagnostics.reviewerService,
            economics: res.results.convergence.diagnostics.economics,
          }),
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
          limitationNotice: res.studyCard.limitationNotice,
        },
        studyCard: res.studyCard,
      };
    }
    case "study_diagnose":
      return { summaryForLlm: await backend.diagnoseRun(args.runId), studyCard: null };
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
          limitationNotice: res.studyCard.limitationNotice,
        },
        studyCard: res.studyCard,
      };
    }
    default:
      throw new Error(`Unknown study tool: ${name}`);
  }
}

/**
 * Create the loopback-authenticated `/.repotown/studies` HTTP handler for `startPreview` and `service.open`.
 * @param {{
 *   cwd?: string,
 *   repoRoot?: string,
 *   env?: NodeJS.ProcessEnv,
 *   service?: ReturnType<typeof createStudiesService>,
 *   backend?: ReturnType<typeof createStudiesBackend>
 * }} [options]
 */
export function createStudiesHttp({
  cwd = process.cwd(),
  repoRoot = undefined,
  env = process.env,
  service = undefined,
  backend = createStudiesBackend({ cwd, repoRoot, env, service }),
} = {}) {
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
    endpoint: STUDIES_PATH,
    token,
    backend,
    close() { return backend.close(); },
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
            return json(res, 200, compact ? await backend.getResults({ runId, includeRows: false }) : await backend.getRawRun(runId));
          }
          return json(res, 404, { error: "Unknown studies endpoint." });
        }

        const body = await readBody(req, MAX_BODY_BYTES);
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          return json(res, 400, { error: "Expected a JSON object body." });
        }
        const { action } = body;
        switch (action) {
          case "adoption-calibration":
            return json(res, 200, await backend.service.adoptionCalibration(body));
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
          case "diagnose":
            return json(res, 200, await backend.diagnoseRun(body.runId));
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
