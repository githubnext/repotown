import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import test from "node:test";
import { runRepotownCli } from "../src/cli/repotown.mjs";
import { createStudiesMcpServer } from "../src/mcp/server.mjs";
import { resolveStudy } from "../public/studies.js";
import { phase2gCohort, phase2gOutcomeQualification, requalifyAdoptionCohort } from "../src/studies/adoption-cohort.mjs";
import { METRIC_DEPENDENCY_GRAPH_VERSION } from "../public/study-metrics.js";
import { createStudiesService } from "../src/studies/api.mjs";
import { buildMetricsMetadata } from "../src/studies/semantics.mjs";

test("cohort analysis rejects partial, corrupt, duplicated and incompatible batches", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "adoption-cohort-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const service = createStudiesService({ cwd });
  const { runId } = await service.run("agent-adoption-verification", { seeds: [810001], jobs: 2 });
  const record = service.inspectRun(runId);
  const replay = await service.replay(runId, { jobs: 1 });
  assert.equal(replay.matchesOriginal, true);
  assert.equal(replay.implementationMatches, true);
  assert.throws(() => phase2gCohort([record]), /each seed/);
  assert.throws(() => phase2gCohort([record, record]), /each seed/);
  await assert.rejects(() => service.adoptionCohort([runId, runId]), /unique/);
  const incomplete = structuredClone(record);
  incomplete.checkpoints.delete(0);
  assert.throws(() => phase2gCohort([incomplete]), /incomplete design or checkpoints/);
  const stopped = structuredClone(record);
  stopped.state.status = "cancelled";
  assert.throws(() => phase2gCohort([stopped]), /completed adoption run/);
  const changed = structuredClone(record);
  changed.manifest.fingerprints.gitCommit = "a".repeat(40);
  assert.throws(() => phase2gCohort([record, changed]), /incompatible provenance/);
  const corruptPlan = structuredClone(record);
  corruptPlan.manifest.trialsPlan[0].config.mask = 7;
  assert.throws(() => phase2gCohort([corruptPlan]), /seed fingerprint/);
  const wrongCell = structuredClone(record);
  wrongCell.checkpoints.get(0).trial.seed++;
  assert.throws(() => phase2gCohort([wrongCell]), /planned cell/);

  let stdout = "", stderr = "";
  const exit = await runRepotownCli(["studies", "adoption-cohort", runId, "--json"], {
    cwd, stdout: { write: chunk => { stdout += chunk; return true; } },
    stderr: { write: chunk => { stderr += chunk; return true; } },
  });
  assert.notEqual(exit, 0);
  assert.match(stdout + stderr, /each seed/);
});

test("MCP adoption cohort routes the complete report without truncation", async () => {
  const input = new PassThrough(), output = new PassThrough();
  const expected = { analysis: "phase-2g", runIds: ["one", "two"], seeds: [810001], trialCount: 8,
    provenance: {}, protocol: "test", audit: { status: "descriptive", inactive: [] },
    phase2g: { family: { "B-A": { delta: 1 } } } };
  let received;
  const service = createStudiesService();
  service.adoptionCohort = async ids => { received = ids; return expected; };
  const server = createStudiesMcpServer({ service });
  const running = server.serveStdio({ input, output });
  const response = new Promise(resolve => output.once("data", data => resolve(JSON.parse(String(data)))));
  input.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call",
    params: { name: "study_adoption_cohort", arguments: { runIds: ["one", "two"] } } }) + "\n");
  const result = await response;
  assert.deepEqual(received, ["one", "two"]);
  assert.deepEqual(result.result.structuredContent, expected);
  input.end();
  await running;
});

test("Phase 2G family interpretation discloses an unqualified dependency graph", async () => {
  const { entry } = await resolveStudy("agent-adoption-verification");
  const currentAdoptionMetadata = {
    measurementVersion: 1,
    metricDependencyGraphVersion: METRIC_DEPENDENCY_GRAPH_VERSION,
    limitations: entry.limitations,
    limitationDeclarationsKnown: true,
    metricsMeta: buildMetricsMetadata(entry),
  };
  assert.equal(phase2gOutcomeQualification(currentAdoptionMetadata).status, "eligible");
  for (const change of [
    metadata => delete metadata.measurementVersion,
    metadata => delete metadata.metricsMeta.find(metric => metric.name === "cleanMerges").limitations,
    metadata => { metadata.limitations[2].applicability.measurementVersion = 999; },
  ]) {
    const corrupted = structuredClone(currentAdoptionMetadata);
    change(corrupted);
    assert.equal(phase2gOutcomeQualification(corrupted).status, "not-qualified");
  }
  const qualification = phase2gOutcomeQualification({
    metricDependencyGraphVersion: 2,
    limitations: entry.limitations,
    metricsMeta: currentAdoptionMetadata.metricsMeta.map(metric => ({ ...metric, dependencyGraphStatus: "incomplete" })),
  });
  assert.equal(qualification.status, "not-qualified");
  assert.equal(qualification.graphStatus, "incomplete");
  assert.equal(qualification.scopedLimitationsPresent, true);
  assert.match(qualification.message, /scorecard is preserved as computed/);
  assert.match(qualification.message, /Treat family decisions as descriptive/);

  const scoped = { id: "cutoff", measurements: ["cleanMerges"] };
  const complete = phase2gOutcomeQualification({
    metricDependencyGraphVersion: 2,
    limitations: [scoped],
    metricsMeta: [
      { name: "cleanMerges", dependencyGraphStatus: "complete", dependsOn: [] },
    ],
  });
  assert.equal(complete.status, "not-qualified");
  assert.equal(complete.graphStatus, "unknown");
});

test("Phase 2G qualification distinguishes missing, explicitly empty, and legacy limitation metadata", () => {
  const missing = phase2gOutcomeQualification({});
  assert.equal(missing.status, "not-qualified");
  assert.equal(missing.limitationDeclarationsPresent, false);
  assert.equal(missing.scopedLimitationsPresent, null);
  assert.match(missing.message, /limitation declarations are missing/);

  assert.equal(phase2gOutcomeQualification({ limitations: [] }).status, "not-qualified");
  const empty = phase2gOutcomeQualification({ limitations: [], limitationDeclarationsKnown: true });
  assert.equal(empty.status, "not-qualified");
  assert.equal(empty.limitationDeclarationsPresent, true);
  assert.equal(empty.scopedLimitationsPresent, false);

  const legacy = phase2gOutcomeQualification({
    metricDependencyGraphVersion: 1,
    limitations: [{ id: "legacy-gap", measurements: ["cleanMerges"] }],
    metricsMeta: [{ name: "cleanMerges" }],
  });

  assert.equal(legacy.status, "not-qualified");
  assert.equal(legacy.graphStatus, "unknown");
  assert.equal(legacy.graphVersion, 1);
});

test("current graph coverage cannot rescue an incompatible implementation or measurement", async () => {
    const { entry } = await resolveStudy("agent-adoption-verification");
    const metricsMeta = buildMetricsMetadata(entry);
    const saved = { metricDependencyGraphVersion: 2, limitations: entry.limitations, metricsMeta, limitationDeclarationsKnown: true };
    const manifest = { protocol: { measurementVersion: 2 }, studyMetadata: saved,
      environment: { nodeVersion: process.version, platform: process.platform, arch: process.arch }, design: {} };
    const report = { provenance: { implementationDigest: "old" }, phase2g: {
      qualification: { status: "not-qualified" }, family: { "D-B": { decision: "increase" } },
    } };
    const assessment = await requalifyAdoptionCohort([{ manifest }], report, {
      entry, metricsMeta, fingerprints: { implementationDigest: "changed" },
    }, () => assert.fail("incompatible evidence must not be replayed as current"));
    assert.deepEqual(assessment.failedChecks, ["MEASUREMENT_MISMATCH", "IMPLEMENTATION_OR_PROTOCOL_MISMATCH"]);
    assert.equal(assessment.contrasts["D-B"].status, "unqualified");
    assert.equal(assessment.dimensions.empiricalValidity.status, "unqualified");
    assert.equal(assessment.supplemental, undefined);
});
