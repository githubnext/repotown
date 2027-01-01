import { isDeepStrictEqual } from "node:util";
import { adoptionReport } from "../engine/adoption-report.js";
import { phase2gTailStability } from "../engine/adoption-factorial.js";
import { studyQualification } from "../engine/study-semantics.js";
import { graphFingerprint } from "../engine/study-diagnostics.js";
import { validateMetricDependencyGraph } from "../../public/study-metrics.js";
import { METRIC_DEPENDENCY_GRAPH_VERSION, recordedStudyFingerprints, sha256Hex } from "./provenance.mjs";
import { validationStudyError } from "./definitions.mjs";

const arms = [..."ABCDEFGH"];
const provenanceKeys = ["gitCommit", "workerSha256", "recipeSha256", "oddSha256", "simRuntimeSha256", "implementationDigest", "implementationRevision"];

/** Describe whether the specialized family result meets the current dependency-graph gate. */
export function phase2gOutcomeQualification(metadata = {}) {
  const metrics = Array.isArray(metadata.metricsMeta) ? metadata.metricsMeta : [];
  const limitationDeclarationsPresent = Array.isArray(metadata.limitations) &&
    (metadata.limitationDeclarationsKnown === true ||
      (metadata.limitationDeclarationsKnown === undefined && metadata.limitations.length > 0));
  const scopedLimitations = metrics.some(metric =>
    metric.limitations?.some(limitation => Array.isArray(limitation.measurements))) ||
    (limitationDeclarationsPresent &&
      metadata.limitations.some(limitation => Array.isArray(limitation.measurements)));
  const evidence = studyQualification({ ...metadata, templateId: "agent-adoption-verification" });
  const graph = evidence.dependencyGraph;
  const graphComplete = metadata.measurementVersion === 1 &&
    evidence.dimensions.dependencyCompleteness.status === "supported";
  const graphIncomplete = metrics.some(metric =>
    metric.dependencyGraphStatus === "incomplete" ||
    (metric.dependencyGraphStatus === "complete" && !Array.isArray(metric.dependsOn)));
  const graphStatus = graphComplete ? "complete" : graphIncomplete ? "incomplete" : graph.status;
  const status = !limitationDeclarationsPresent || !graphComplete
    ? "not-qualified"
    : "eligible";
  return {
    status,
    graphStatus,
    graphVersion: metadata.metricDependencyGraphVersion ?? null,
    reasonCodes: [...evidence.dimensions.dependencyCompleteness.reasonCodes,
      ...(metadata.measurementVersion !== 1 ? ["MEASUREMENT_VERSION_MISSING_OR_INCOMPATIBLE"] : [])],
    limitationDeclarationsPresent,
    scopedLimitationsPresent: limitationDeclarationsPresent ? scopedLimitations : null,
    message: !limitationDeclarationsPresent
      ? "The Phase 2G family scorecard is preserved as computed, but limitation declarations are missing; their absence cannot be inferred. Treat family decisions as descriptive and not qualified."
      : status === "not-qualified"
        ? `The Phase 2G family scorecard is preserved as computed, but its decision labels are not graph-completeness-qualified: the dependency graph is ${graphStatus}. Check measurement version and limitation receipts. Treat family decisions as descriptive; downstream affected metrics cannot be ruled out.`
      : "The Phase 2G family scorecard is preserved as computed; the dependency-graph gate does not block its interpretation.",
  };
}

/** Analyze only the complete preregistered cohort, using verified checkpoints. */
export function phase2gCohort(records) {
  const seeds = [];
  const trials = [];
  let baseline;
  for (const { manifest: m, state, checkpoints } of records) {
    const fail = message => { throw validationStudyError(`${m.runId}: ${message}`); };
    if (state.status !== "completed" || m.templateId !== "agent-adoption-verification" ||
        state.runId !== m.runId || state.definitionSha256 !== m.fingerprints?.definitionSha256)
      fail("expected a completed adoption run with matching provenance");
    const f = m.fingerprints;
    if (provenanceKeys.some(key => typeof f[key] !== "string" || !f[key]) ||
        !/^[0-9a-f]{40,64}$/.test(f.gitCommit) ||
        ["workerSha256", "recipeSha256", "oddSha256", "simRuntimeSha256", "implementationDigest"]
          .some(key => !/^[0-9a-f]{64}$/.test(f[key])) ||
        f.implementationDigest !== sha256Hex({ workerSha256: f.workerSha256, recipeSha256: f.recipeSha256,
          simRuntimeSha256: f.simRuntimeSha256 }) || f.oddSha256 !== m.protocol.oddSha256 ||
        !m.environment?.nodeVersion || !m.environment.platform || !m.environment.arch)
      fail("missing or inconsistent source fingerprints");
    const comparable = { fingerprints: Object.fromEntries(provenanceKeys.map(key => [key, f[key]])),
      environment: { nodeVersion: m.environment.nodeVersion, platform: m.environment.platform, arch: m.environment.arch },
      protocol: m.protocol, model: m.design.model, steps: m.design.steps, batchSteps: m.design.batchSteps,
      arms: m.design.arms, studyId: m.studyId, metadata: m.studyMetadata };
    if (baseline && !isDeepStrictEqual(comparable, baseline)) fail("incompatible provenance or protocol");
    baseline ??= comparable;
    const d = m.design;
    if (!Array.isArray(d.seeds) || !d.seeds.length || Object.keys(d.arms).sort().join("") !== arms.join("") ||
        d.totalTrials !== d.seeds.length * arms.length || m.trialsPlan.length !== d.totalTrials ||
        checkpoints.size !== d.totalTrials)
      fail("incomplete design or checkpoints");
    const { definitionSha256, seedManifestSha256 } = recordedStudyFingerprints(m);
    if (definitionSha256 !== f.definitionSha256 || seedManifestSha256 !== f.seedManifestSha256)
      fail("invalid definition or seed fingerprint");
    for (let i = 0; i < d.totalTrials; i++) {
      const p = m.trialsPlan[i], cp = checkpoints.get(i), t = cp?.trial;
      if (!t || p.trialIndex !== i || cp.trialId !== p.trialId ||
          t.arm !== p.arm || t.seed !== p.seed || !d.seeds.includes(p.seed) ||
          !Object.hasOwn(d.arms, p.arm) || !isDeepStrictEqual(p.config, d.arms[p.arm]) ||
          !isDeepStrictEqual(t.config, p.config) || p.steps !== d.steps ||
          p.batchSteps !== d.batchSteps || t.position?.step !== d.steps)
        fail(`checkpoint ${i} does not match its planned cell`);
      trials.push(t);
    }
    seeds.push(...d.seeds);
  }
  if (seeds.length !== 80 || new Set(seeds).size !== 80 ||
      seeds.some(seed => !Number.isInteger(seed) || seed < 810001 || seed > 810080))
    throw validationStudyError("Phase 2G requires each seed 810001–810080 exactly once.");
  const report = adoptionReport(trials, seeds, arms, ["cleanMerges"], { analysis: "phase-2g" });
  if (report.status !== "descriptive" || !("phase2g" in report) || !report.phase2g?.fixedTargetComplete ||
      !("protocol" in report) || !("inactive" in report))
    throw validationStudyError("Phase 2G requires complete active audited treatments.");
  const qualification = phase2gOutcomeQualification({ ...baseline.metadata, measurementVersion: baseline.protocol.measurementVersion });
  return { analysis: "phase-2g", runIds: records.map(r => r.manifest.runId),
    seeds: seeds.toSorted((a, b) => a - b), trialCount: trials.length,
    provenance: baseline.fingerprints, protocol: report.protocol,
    audit: { status: report.status, inactive: report.inactive },
    phase2g: { ...report.phase2g, qualification } };
}

// A separate receipt binds the current interpretation to exact replays. It never
// patches the historical manifest or upgrades the graph that produced it.
export async function requalifyAdoptionCohort(records, report, current, verify) {
  const { entry, metricsMeta, fingerprints, revision, runtimeSha256 } = current;
  const { protocol, studyMetadata: saved, environment, design } = records[0].manifest;
  const measurementVersion = entry.measurementVersion ?? 1;
  const failedChecks = [];
  const graph = validateMetricDependencyGraph(entry);
  if (graph.coverage !== "semantically-audited") failedChecks.push("GRAPH_NOT_AUDITED");
  const baseline = saved?.metricDependencyGraphVersion === 2 &&
    report.provenance.gitCommit === "1943b193d922b0a2c7ed0e9691a5e8844f78fa96";
  if (![2, METRIC_DEPENDENCY_GRAPH_VERSION].includes(saved?.metricDependencyGraphVersion) ||
      (saved.metricDependencyGraphVersion === METRIC_DEPENDENCY_GRAPH_VERSION &&
        phase2gOutcomeQualification({ ...saved, measurementVersion: protocol.measurementVersion }).status !== "eligible") ||
      saved.limitationDeclarationsKnown !== true || !isDeepStrictEqual(saved.limitations, entry.limitations))
    failedChecks.push("INCOMPATIBLE_DECLARATIONS");
  // #634 named the ledger rather than its unchanged reviewExposure reducer.
  const correctedSources = baseline ? {
    reviewInspectionHours: "playbooks/review-ledger", verdicts: "playbooks/review-ledger/review-attempts",
  } : {};
  const fields = ["name", "version", "unit", "aggregation", "observationInterval", "population",
    "sentinel", "epistemicStatus", "denominator", "direction", "role", "missingData", "censoredWhenSentinel"];
  if (protocol.measurementVersion !== measurementVersion || saved?.metricsMeta?.length !== metricsMeta.length ||
      metricsMeta.some((metric, i) => {
        const recorded = saved.metricsMeta[i];
        const expected = baseline ? metric.limitations?.map(({ dependencyPaths, ...rest }) => rest) : metric.limitations;
        return fields.some(key => metric[key] !== recorded?.[key]) ||
          recorded.sourceMechanism !== (correctedSources[metric.name] ?? metric.sourceMechanism) ||
          !isDeepStrictEqual(recorded.limitations, expected);
      }))
    failedChecks.push("MEASUREMENT_MISMATCH");
  if (Object.entries(fingerprints).some(([key, digest]) => !digest || report.provenance[key] !== digest) ||
      environment.nodeVersion !== process.version || environment.arch !== process.arch ||
      environment.platform !== process.platform || design.model !== current.model ||
      design.steps !== current.steps || design.batchSteps !== current.batchSteps ||
      !isDeepStrictEqual(design.arms, current.arms) || protocol.oddSha256 !== current.oddSha256)
    failedChecks.push("IMPLEMENTATION_OR_PROTOCOL_MISMATCH");
  const replay = [];
  if (!failedChecks.length) {
    for (const { manifest } of records) {
      const result = await verify(manifest.runId);
      replay.push({ runId: manifest.runId, cells: manifest.design.totalTrials, verified: result.verified,
        definitionSha256: manifest.fingerprints.definitionSha256, seedManifestSha256: manifest.fingerprints.seedManifestSha256,
        mismatches: result.mismatches.length, failedChecks: result.checks.filter(check => !check.ok).map(check => check.id) });
    }
    if (replay.some(batch => !batch.verified)) failedChecks.push("VERIFY_FAILED");
  }
  const reusable = !failedChecks.length;
  const qualification = studyQualification(entry, {
    metrics: ["cleanMerges"], executionStatus: "completed", adoption: report.audit,
    evidence: { reproducibility: replay.length ? replay.every(batch => batch.verified) : undefined,
      internalValidity: reusable },
    decision: reusable ? { status: Object.values(report.phase2g.family).some(effect =>
      effect.decision === "inconclusive") ? "inconclusive" : "supported" } : undefined,
  });
  const contrasts = Object.fromEntries(Object.entries(report.phase2g.family).map(([name, effect]) =>
    [name, { decision: effect.decision, statisticalSupport: effect.decision === "inconclusive" ? "inconclusive" : "supported",
      status: !reusable ? "unqualified" : effect.decision === "inconclusive" ? "inconclusive" : "conditionally-supported" }]));
  return {
    schemaVersion: "repotown.adoption.qualification.v1", studyId: entry.id, revision, measurementVersion,
    nodeVersion: process.version, runtimeSha256, implementationDigest: fingerprints.implementationDigest,
    graphVersion: METRIC_DEPENDENCY_GRAPH_VERSION, graphFingerprint: await graphFingerprint(METRIC_DEPENDENCY_GRAPH_VERSION, metricsMeta),
    recordedGraphVersion: saved?.metricDependencyGraphVersion ?? null, recordedStatus: report.phase2g.qualification.status,
    correctedSources,
    failedChecks, replay, ...qualification, contrasts,
    limitations: entry.limitations.filter(item => qualification.limitationIds.includes(item.id)),
    remainingWork: reusable ? ["Independent workplace observations", "Held-out intervention validation",
      "Follow unfinished work and defects beyond cutoff for eventual quality"] : ["Re-execute all fixed blocks with compatible evidence"],
    ...(reusable && { supplemental: phase2gTailStability(records.flatMap(({ checkpoints }) =>
      [...checkpoints.values()].map(({ trial: { arm, seed, state } }) =>
        ({ arm, seed, values: { cleanMerges: state.cleanMerges } }))), report.seeds) }),
  };
}
