import { isDeepStrictEqual } from "node:util";
import { adoptionReport } from "../engine/adoption-report.js";
import { METRIC_DEPENDENCY_GRAPH_VERSION, sha256Hex, studyDefinitionFingerprint } from "./provenance.mjs";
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
  const graphComplete = metadata.metricDependencyGraphVersion === METRIC_DEPENDENCY_GRAPH_VERSION &&
    metrics.length > 0 && metrics.every(metric =>
      metric.dependencyGraphStatus === "complete" && Array.isArray(metric.dependsOn));
  const graphIncomplete = metrics.some(metric =>
    metric.dependencyGraphStatus === "incomplete" ||
    (metric.dependencyGraphStatus === "complete" && !Array.isArray(metric.dependsOn)));
  const graphStatus = graphComplete ? "complete" : graphIncomplete ? "incomplete" : "unknown";
  const status = !limitationDeclarationsPresent || (scopedLimitations && !graphComplete)
    ? "not-qualified"
    : "eligible";
  return {
    status,
    graphStatus,
    graphVersion: metadata.metricDependencyGraphVersion ?? null,
    limitationDeclarationsPresent,
    scopedLimitationsPresent: limitationDeclarationsPresent ? scopedLimitations : null,
    message: !limitationDeclarationsPresent
      ? "The Phase 2G family scorecard is preserved as computed, but limitation declarations are missing; their absence cannot be inferred. Treat family decisions as descriptive and not qualified."
      : status === "not-qualified"
        ? `The Phase 2G family scorecard is preserved as computed, but its decision labels are not graph-completeness-qualified: measurement-scoped limitations are present and the dependency graph is ${graphStatus}. Treat family decisions as descriptive; downstream affected metrics cannot be ruled out.`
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
    const def = studyDefinitionFingerprint({
      templateId: m.templateId, studyId: m.studyId, gameplay: m.protocol.gameplay,
      workTransitions: m.protocol.workTransitions, measurementVersion: m.protocol.measurementVersion,
      model: d.model, steps: d.steps, batchSteps: d.batchSteps, seeds: d.seeds, arms: d.arms,
      question: m.protocol.question, interpretation: m.studyMetadata?.interpretation ?? null,
      metrics: m.studyMetadata?.metricsMeta ?? [], factorial: m.studyMetadata?.factorial ?? null,
      metricDependencyGraphVersion: m.studyMetadata?.metricDependencyGraphVersion,
      ...(m.studyMetadata?.limitationDeclarationsKnown !== undefined && {
        limitationDeclarationsKnown: m.studyMetadata.limitationDeclarationsKnown,
      }),
      limitations: m.studyMetadata?.limitations ?? [],
    });
    const plan = m.trialsPlan.map(t => ({ trialIndex: t.trialIndex, trialId: t.trialId,
      arm: t.arm, seed: t.seed, steps: t.steps, configSha256: sha256Hex(t.config) }));
    if (def !== f.definitionSha256 || sha256Hex(plan) !== f.seedManifestSha256)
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
  const qualification = phase2gOutcomeQualification(baseline.metadata);
  return { analysis: "phase-2g", runIds: records.map(r => r.manifest.runId),
    seeds: seeds.toSorted((a, b) => a - b), trialCount: trials.length,
    provenance: baseline.fingerprints, protocol: report.protocol,
    audit: { status: report.status, inactive: report.inactive },
    phase2g: { ...report.phase2g, qualification } };
}
