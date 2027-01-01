import { compareStudyArms, studyQualification } from "./study-semantics.js";
import { METRIC_DEPENDENCY_GRAPH_VERSION } from "../../public/study-metrics.js";

// Hash the same recorded fields in browser snapshots and host manifests.
// This identifies the declarations, not the authenticity of the evidence.
export async function graphFingerprint(version, metrics) {
  if (!version || !metrics.length || !globalThis.crypto?.subtle) return null;
  const graph = metrics.map(({ name, version, dependsOn, dependencies, ratio }) =>
    [name, version, Array.isArray(dependsOn) ? dependsOn.toSorted() : null,
      dependencies && Object.entries(dependencies).sort(), ratio?.numerator, ratio?.denominator]);
  const bytes = new TextEncoder().encode(JSON.stringify([version, graph.sort()]));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("");
}

/** Project only recorded evidence; never substitute a current catalog graph for a run. */
export async function studyDiagnostics(entry, diagnosis, evidenceRefs) {
  const { executionStatus, progress, runId, findings = [] } = diagnosis;
  const metrics = entry.metricsMeta ?? (entry.metrics ?? []).map(name => ({ ...entry.metricDefinitions[name], name }));
  const graphVersion = entry.metricDependencyGraphVersion ?? null;
  const qualification = diagnosis.qualification ?? studyQualification(entry, { executionStatus });
  const missingDependencies = metrics.filter(m => !Array.isArray(m.dependsOn)).map(m => m.name);
  const failedChecks = [
    ...qualification.dependencyGraph.errors,
    ...Object.values(qualification.dimensions).flatMap(d => d.status === "contradicted" ? d.reasonCodes : []),
    ...findings.filter(f => f.severity !== "info").map(f => f.code),
  ];
  const remainingTrials = Number.isInteger(progress?.totalTrials) && Number.isInteger(progress?.completedTrials)
    ? Math.max(0, progress.totalTrials - progress.completedTrials) : null;
  return {
    ...diagnosis,
    graphVersion,
    graphFingerprint: await graphFingerprint(graphVersion, metrics),
    measurementVersion: entry.measurementVersion ?? null,
    qualification,
    missingDependencies,
    applicableLimitations: (entry.limitations ?? []).filter(d => qualification.limitationIds.includes(d.id)),
    failedChecks,
    evidenceRefs,
    historicalReuse: graphVersion !== METRIC_DEPENDENCY_GRAPH_VERSION ? "descriptive-only" : "not-assessed",
    remainingWork: { trials: remainingTrials, estimatedSeconds: remainingTrials === 0 ? 0 : null },
    safeNextOperations: diagnosis.source === "browser" ? ["inspect-metadata", "download-diagnostics"]
      : [`repotown studies results ${runId} --json`, `repotown studies explain ${runId} --json`],
    inspectionCost: { trials: 0, externalInferenceCalls: 0 },
  };
}

export async function browserStudyDiagnostics(study, run) {
  const snapshot = run.measurementMetadataSnapshot;
  const rows = run.rows ?? [];
  const entry = snapshot ?? { metricsMeta: [], limitationDeclarationsKnown: false };
  const current = snapshot?.metricDependencyGraphVersion === METRIC_DEPENDENCY_GRAPH_VERSION &&
    snapshot.source?.studyId === study.spec.id && snapshot.source.templateId === (study.entry.template ?? study.entry.id) &&
    snapshot.metrics?.every(name => snapshot.metricDefinitions?.[name]?.direction);
  // Unversioned workers have a v1 measurement snapshot but no per-row version field.
  const recorded = current && { ...snapshot, id: snapshot.source.studyId, template: snapshot.source.templateId,
    measurementVersion: snapshot.measurementVersion === 1 && rows.every(row => row.state?.measurementVersion === undefined)
      ? undefined : snapshot.measurementVersion };
  const report = recorded && rows.length ? compareStudyArms({ ...study, entry: recorded, limitationEntry: snapshot }, rows,
    { allowPartial: true, incomplete: run.status === "completed" ? undefined : run }) : null;
  return studyDiagnostics(entry, {
    source: "browser", studyId: study.spec.id, runId: run.runId ?? null,
    executionStatus: run.status, scientificDecision: report?.decision.status ?? "abstain",
    qualification: report?.qualification,
    progress: { totalTrials: study.runs.length, completedTrials: rows.length },
  }, snapshot ? [{ source: "browser-local snapshot", capturedAt: snapshot.capturedAt, authenticated: false }] : []);
}

export function formatStudyDiagnostics(d) {
  const { dimensions, dependencyGraph, limitationIds } = d.qualification;
  const published = d.publishedMechanisms;
  return [
    `${d.studyId} · ${d.runId ?? "browser-local"} · ${d.executionStatus} · ${d.scientificDecision}`,
    `Measurement: ${d.measurementVersion ?? "unknown"} · Dependency graph: ${d.graphVersion ?? "unknown"} (${dependencyGraph.coverage})`,
    `Graph SHA-256: ${d.graphFingerprint ?? "unavailable"} · Historical reuse: ${d.historicalReuse}`,
    ...Object.entries(dimensions).map(([key, value]) => `${key}: ${value.status} (${value.reasonCodes.join(", ")})`),
    `Missing dependencies: ${d.missingDependencies.join(", ") || (dependencyGraph.coverage === "unknown" ? "unknown" : "none identified")}`,
    `Applicable limitations: ${limitationIds.join(", ") || "none recorded"}`,
    `Failed checks: ${d.failedChecks.join(", ") || "none recorded"}`,
    `Evidence: ${d.evidenceRefs.map(ref => ref.source).join(", ") || "unavailable"}`,
    `Remaining: ${d.remainingWork.trials ?? "unknown"} trials · estimated seconds: ${d.remainingWork.estimatedSeconds ?? "unknown"}`,
    ...(d.morris ? d.morris.status === "unavailable" ? [`Morris unavailable: ${d.morris.reason}`] : [
      `Morris: ${d.morris.completedCells}/${d.morris.plannedCells} cells; ${d.morris.remainingCells} remaining (${d.morris.estimatedExecutionSeconds ?? "unknown"} s estimated)`,
      `Next operation: ${d.morris.operation}`,
      ...(d.morris.sensitivity ? [d.morris.interpretation, ...Object.entries(d.morris.sensitivity).map(([name, effects]) =>
        `${name}: ${effects.map(e => `${e.factor} ${e.muStar.toPrecision(3)} (n=${e.validTrajectories})`).join(", ") || "no supported steps"}`)] : []),
    ] : []),
    ...(d.interventionExposure ? [
      `This run: ${d.interventionExposure.cells} cell${d.interventionExposure.cells === 1 ? "" : "s"}; ` +
      `generated / accepted / executed / detecting test assets: ` +
      ["generated", "accepted", "executed", "detecting"].map(k => d.interventionExposure.testing.totals[k]).join(" / "),
      ...Object.values(d.interventionExposure.estimands),
    ] : []),
    ...(published ? [
      `${published.source} (${published.status}, ${published.cells} cells):`,
      `AI testing: ${published.aiTesting.exits.noRequest}/${published.aiTesting.cells} cells made no generation request. ` +
      `Clean-merge transitions: ${published.historicalSteps.cleanMerges} historical, ${published.policySteps.cleanMerges} including non-use.`,
      `80-seed B-A: ${published.D1.occupiedHours.delta.toFixed(2)} occupied human hours, ` +
      `${published.D2.anchor.introducedDefects.delta.toFixed(2)} introductions, ${published.D3.reviewWaitingHours.delta.toFixed(2)} waiting hours.`,
      `Pilot clean merges B-A (native / matched demand / matched defects / both): ` +
      Object.values(published.cleanMergePilot).map(row => row.delta).join(" / "),
      `Adoption × staffing (native / sustained / drain): ` +
      ["native", "sustained", "drain"].map(k => published.D4[k].delta).join(" / "),
      published.limits,
    ] : []),
    ...(d.parameterEvidenceGaps ? [`Parameter evidence gaps: ${d.parameterEvidenceGaps.join(", ")}`] : []),
    `Read-only (0 trials, 0 external inference calls): ${d.safeNextOperations.join(" · ")}`,
  ].join("\n");
}
