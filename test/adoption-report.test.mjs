import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { adoptionObservation } from "../public/cracktro/studies/adoption-trial.js";
import { resolveStudy } from "../public/studies.js";
import { METRIC_DEPENDENCY_GRAPH_VERSION } from "../public/study-metrics.js";
import { adoptionReport } from "../src/engine/adoption-report.js";
import { arms, validateDesign } from "../src/engine/adoption-treatment.js";
import { createCloverStudiesController } from "../src/engine/clover-studies.js";
import { compareStudyArms, studyLimitations } from "../src/engine/study-semantics.js";
import { boundPayloadSize, createStudiesMcpServer, MAX_MCP_RESPONSE_BYTES } from "../src/mcp/server.mjs";
import { startPreview } from "../src/runtime/serve.mjs";
import { recordedStudyLimitations, STUDIES_PATH } from "../src/server/studies-http.mjs";
import {
  createStudiesService,
  recomputeResultsFromRecord,
  requireMatchingAdoptionInputs,
} from "../src/studies/api.mjs";
import { buildMetricsMetadata, metricSemanticMismatches, reduceStudyResults } from "../src/studies/semantics.mjs";

const seed = 2701;
const template = "agent-adoption-verification";

function summarize({ entry, design }, trials) {
  return reduceStudyResults({
    studyId: entry.id, templateId: template, title: entry.title, question: entry.question, executionStatus: "completed",
    armNames: Object.keys(design.arms), referenceArm: "A", seeds: design.seeds, metricsMeta: buildMetricsMetadata(entry), trials,
  });
}

test("Clover and the host use the same audited pilot contrasts, including reverse and partial views", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "adoption-report-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const service = createStudiesService({ cwd });
  const study = await resolveStudy(template);
  const { runId, trials, results } = await service.run(template, { jobs: 2 });
  const runDir = join(cwd, ".repotown", "runs", runId);
  const manifestPath = join(runDir, "manifest.json");
  const resultsPath = join(runDir, "results.json");
  const savedResultsText = await readFile(resultsPath, "utf8");
  const savedResults = JSON.parse(savedResultsText);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  delete manifest.studyMetadata.metricDependencyGraphVersion;
  manifest.studyMetadata.metricsMeta = manifest.studyMetadata.metricsMeta.map(
    ({ dependencyGraphStatus, ...metric }) => metric,
  );
  await writeFile(manifestPath, JSON.stringify(manifest));

  const legacyView = await service.results(runId);
  assert.equal(legacyView.recordedOutcomeStatus, "recorded");
  assert.deepEqual(legacyView.recordedScientificOutcome, savedResults.scientificOutcome);
  assert.ok(legacyView.completenessQualifiedOutcome);
  assert.equal(legacyView.recordedOutcomeMatchesReplay, true);
  assert.equal(await readFile(resultsPath, "utf8"), savedResultsText);
  const explanation = await service.explain(runId);
  assert.deepEqual(explanation.recordedScientificOutcome, savedResults.scientificOutcome);
  assert.ok(explanation.caveats.some(item => item.includes("current completeness-qualified replay")));
  const diagnosis = await service.diagnose(runId);
  assert.equal(diagnosis.interventionExposure, undefined);
  assert.deepEqual(diagnosis.recordedScientificOutcome, savedResults.scientificOutcome);
  assert.ok(diagnosis.completenessQualifiedOutcome);

  const noRecordedOutcome = { ...savedResults };
  delete noRecordedOutcome.scientificOutcome;
  const noRecordedOutcomeText = JSON.stringify(noRecordedOutcome);
  await writeFile(resultsPath, noRecordedOutcomeText);
  const unknownView = await service.results(runId);
  assert.equal(unknownView.recordedOutcomeStatus, "unknown");
  assert.equal(unknownView.recordedScientificOutcome, null);
  assert.equal(unknownView.recordedOutcomeMatchesReplay, null);
  assert.equal(unknownView.scientificOutcome.decision, "abstain");
  assert.match(unknownView.scientificOutcome.reason, /historical outcome is unknown/);
  assert.equal(await readFile(resultsPath, "utf8"), noRecordedOutcomeText);
  const unknownExplanation = await service.explain(runId);
  assert.equal(unknownExplanation.recordedOutcomeStatus, "unknown");
  assert.ok(unknownExplanation.caveats.some(item => item.includes("recorded historical decision is unknown")));

  const effect = results.adoption.metrics.cleanMerges.effects["C-A"];
  const clover = compareStudyArms(study, trials, { metrics: ["cleanMerges"] });
  const clean = clover.comparisons.find(c => c.candidateArm === "C").metrics[0];
  assert.deepEqual(clean.pairedCi95, effect.ci95);
  assert.equal(clean.decision.status, "inconclusive");
  assert.match(clean.decision.rationale, /Descriptive contrast/);
  assert.equal(clover.decision.status, "abstain");
  const reverse = await service.compare(runId, "A", { referenceArm: "C", metrics: ["cleanMerges"] });
  assert.deepEqual(reverse.comparisons[0].metrics.cleanMerges.ci95, [-effect.ci95[1], -effect.ci95[0]]);
  assert.ok("adoption" in reverse);
  assert.deepEqual(Object.keys(reverse.adoption.metrics), ["cleanMerges"]);
  const partial = trials.filter(r => ["A", "B"].includes(r.arm));
  assert.equal(summarize(study, partial).comparisons[0].metrics.cleanMerges.ci95, null);
  const incomplete = compareStudyArms(study, partial).comparisons[0].metrics[0];
  assert.equal(incomplete.pairedCi95, null);
  assert.equal(incomplete.decision.status, "abstain");

  const filtered = await service.results(runId, { metric: "verdicts", includeTrials: true, limit: 1 });
  assert.deepEqual(Object.keys(filtered.adoption.metrics), ["verdicts"]);
  assert.deepEqual(boundPayloadSize(filtered).payload.trials, trials.slice(0, 1));
  const page = await service.results(runId, { includeTrials: true, offset: 2 });
  for (const response of [page, { runId, results }, await service.compare(runId)]) {
    const { payload, text } = boundPayloadSize(response);
    assert.ok(Buffer.byteLength(text) <= MAX_MCP_RESPONSE_BYTES);
    const report = (payload.results ?? payload).adoption;
    assert.equal(report.truncated, true);
    assert.deepEqual(report.metrics.cleanMerges.effects["C-A"].ci95, effect.ci95);
    if (response === page) {
      assert.ok(payload.trials.length > 0);
      assert.deepEqual(payload.trials, trials.slice(2, 2 + payload.trials.length));
      assert.equal(payload.trialsPagination.limit, payload.trials.length);
      assert.equal(payload.trialsPagination.hasMore, true);
    }
  }
  assert.throws(() => boundPayloadSize({ trials: filtered.trials }, 512), /response limit/);
});

test("review-ready selects observable service outcomes and counts actual verdict pairs", async () => {
  const spec = { id: "ready-test", template, seeds: [seed], arms: Object.fromEntries([..."ACEG"].map((arm, i) =>
    [arm, { mask: 2 * i, panel: "review-ready" }])) };
  const study = await resolveStudy(spec);
  const service = createStudiesService();
  const definition = await service.describe(spec);
  const estimate = await service.estimate(spec);
  assert.equal(estimate.sequentialAllocationHint.strategy, "preserve-complete-factorial");
  assert.equal(definition.hypotheses[0].primaryMetric, "verdicts");
  assert.match(definition.fidelityProfile.time, /six-hour/);
  assert.match(definition.fidelityProfile.workload, /Eight identical matched ready revisions/);
  assert.equal(definition.metrics.items.find(item => item.name === "reviewWaitingHours").description,
    "Summed request-hours waiting through cutoff; not labor, inspection service or a per-request average.");
  assert.deepEqual(definition.metrics.items.map(m => m.name), study.entry.metrics);
  assert.ok(!study.entry.metrics.includes("cleanMerges"));
  assert.ok(definition.limitations.some(item => item.id === "adoption-empirical-validation-gap"));
  assert.ok(!definition.limitations.some(item => item.id === "adoption-cutoff-quality"));
  assert.ok(definition.metrics.items.find(item => item.name === "requestedInspectionHours").limitations
    .some(item => item.id === "adoption-assigned-quotes-only"));
  const rows = Object.entries(spec.arms).map(([arm, config]) => trial(arm, config));
  const summary = summarize(study, rows);
  assert.equal(summary.scientificOutcome.primaryMetric, "verdicts");
  assert.equal(summary.scientificOutcome.observedPairedSeeds, 1);
  assert.equal(compareStudyArms(study, rows).comparisons[0].primaryMetric, "verdicts");
});

test("CLI, MCP and server-backed Clover separate a run's testing exposure from published panels", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "adoption-diagnose-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const env = { ...process.env, REPOTOWN_STUDIES_DIR: join(cwd, ".repotown") };
  const service = createStudiesService({ cwd, env });
  const { runId } = await service.run({ id: "one-matched", template, seeds: [seed],
    arms: { A: { mask: 0, strategy: "ai-generated", testingMode: "matched" } } }, { jobs: 1 });
  const cli = JSON.parse(execFileSync("./repotown", ["studies", "diagnose", runId, "--json"], { env, encoding: "utf8" }));
  assert.equal(cli.interventionExposure.cells, 1);
  assert.equal(cli.interventionExposure.testing.totals.generated, 4);
  assert.equal(cli.interventionExposure.interventions.strategy.execution.positive, 1);
  assert.equal(cli.publishedMechanisms.status, "exploratory");
  assert.ok(cli.publishedMechanisms.policySteps.cleanMerges > cli.publishedMechanisms.historicalSteps.cleanMerges);
  assert.ok(Buffer.byteLength(JSON.stringify(cli)) < MAX_MCP_RESPONSE_BYTES);
  const messages = [];
  await createStudiesMcpServer({ env }).handleMessage({ jsonrpc: "2.0", id: 1, method: "tools/call",
    params: { name: "study_diagnose", arguments: { runId } } }, message => messages.push(message));
  assert.deepEqual(messages[0].result.structuredContent, cli);
  const preview = await startPreview({ cwd, port: 0, env: { REPO: "octo/demo", REPOTOWN_STUDIES_DIR: env.REPOTOWN_STUDIES_DIR } });
  t.after(() => preview.server.close());
  const token = new URLSearchParams(new URL(preview.modelsUrl).hash.slice(1)).get("studies");
  assert.ok(token);
  const controller = createCloverStudiesController({ serverApi: { endpoint: new URL(STUDIES_PATH, preview.url).href, token } });
  const clover = await controller.handleCommand(`/studies diagnose ${runId}`);
  assert.deepEqual(clover.diagnosis, cli);
  assert.match(clover.text, /published Phase 2G\.2 synthetic panels, not this run/);
  assert.match(clover.text, /This run: 1 cell;/);

  const point = "grid-75-30";
  const spec = JSON.parse(execFileSync("./repotown", ["studies", "adoption-panels", "--calibration", "--point", point, "--json"],
    { env, encoding: "utf8" }));
  assert.equal(spec.arms.B.agentHazard, 0.75);
  await createStudiesMcpServer({ env }).handleMessage({ jsonrpc: "2.0", id: 2, method: "tools/call",
    params: { name: "study_adoption_calibration", arguments: { point } } }, message => messages.push(message));
  assert.deepEqual(messages.at(-1).result.structuredContent, spec);
  const staged = await controller.handleCommand(`/studies calibration ${point}`);
  assert.deepEqual(staged.calibration, spec);
  assert.match((await controller.handleCommand("/studies plan")).text, /64 trial\(s\)/);
  await assert.rejects(controller.handleCommand(`/studies calibration scorecard ${runId}`), /distinct completed calibration/);
});

test("Study runs expose opt-in diagnostics without changing treatment resolution", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "adoption-diagnostics-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const service = createStudiesService({ cwd });
  const spec = { id: "adoption-diagnostics", template, seeds: [seed],
    arms: { A: { mask: 0 } }, parameters: { defectLineage: true, verificationDemand: true, laborAccounting: true } };
  const { trials, results } = await service.run(spec, { jobs: 1 });
  const row = JSON.parse(trials[0].state.evidence);
  assert.equal(results.adoption.status, "unsupported");
  assert.equal(row.quality.lineage.protocol, "repotown.adoption-defect-lineage/v1");
  assert.equal(row.verificationDemand.totals.cutoffCensoredSeats, row.values.obligationEnd);
  assert.equal(row.verificationDemand.totals.unassignedEffortSeconds, null);
  assert.equal(row.labor.protocol, "repotown.adoption-labor/v1");
  assert.equal(row.labor.humanCapacityHours.occupied, row.values.occupiedHours);
  assert.equal(row.labor.components.outputComprehension.hours, row.values.outputComprehensionHours);
  assert.equal(row.labor.components.rework.hours, null);
  assert.equal(Object.hasOwn(row.resolved, "includeDefectLineage"), false);
  const baseline = adoptionObservation(seed, { mask: 0 });
  assert.equal(Object.hasOwn(baseline, "labor"), false);
  const withLabor = adoptionObservation(seed, { mask: 0, laborAccounting: true });
  delete withLabor.labor;
  delete withLabor.requested.laborAccounting;
  assert.equal(JSON.stringify(withLabor), JSON.stringify(baseline));
  const replay = adoptionObservation(seed, { mask: 0, panel: "review-ready", verificationDemand: true });
  assert.equal(replay.verificationDemand.totals.unassignedEffortSeconds, null);
  assert.throws(() => adoptionObservation(seed, { mask: 0, defectLineage: "true" }), /must be a boolean/);
  assert.throws(() => adoptionObservation(seed, { mask: 0, laborAccounting: "true" }), /must be a boolean/);
  assert.throws(() => adoptionObservation(seed, { mask: 0, panel: "review-ready", laborAccounting: true }),
    /only for native adoption trials/);
});

test("cross-run adoption comparisons require matching input tapes, not only seed labels", () => {
  const left = [trial("A"), trial("E")];
  const right = [trial("B"), trial("F")];
  assert.doesNotThrow(() => requireMatchingAdoptionInputs(left, right, [seed]));
  const altered = structuredClone(right);
  const receipt = JSON.parse(altered[0].state.evidence);
  receipt.inputs.weeklyCoins++;
  altered[0].state.evidence = JSON.stringify(receipt);
  assert.throws(() => requireMatchingAdoptionInputs(left, altered, [seed]), /unmatched adoption inputs/);
  const population = structuredClone(right);
  const extraReviewer = JSON.parse(population[1].state.evidence);
  extraReviewer.population.gus.skills.api++;
  population[1].state.evidence = JSON.stringify(extraReviewer);
  assert.throws(() => requireMatchingAdoptionInputs(left, population, [seed]), /unmatched adoption populations/);
  assert.throws(() => requireMatchingAdoptionInputs(left, [], [seed]), /Missing adoption input evidence/);
});

test("adoption cutoff caveats follow declared quality dependencies", async () => {
  const { entry } = await resolveStudy(template);
  const metadata = buildMetricsMetadata(entry);
  const escape = metadata.find(item => item.name === "escapeProbability");
  const cost = metadata.find(item => item.name === "costPerCleanMergeUsd");
  const waiting = metadata.find(item => item.name === "reviewWaitingHours");
  assert.ok(escape && cost && waiting);
  assert.deepEqual(escape.limitations.find(item => item.id === "adoption-cutoff-quality").propagatedFrom,
    ["introducedDefects", "escapedDefects"]);
  assert.deepEqual(cost.limitations.find(item => item.id === "adoption-cutoff-quality").propagatedFrom, ["cleanMerges"]);
  assert.ok(!waiting.limitations?.some(item => item.id === "adoption-cutoff-quality"));
});

test("adoption metric contracts match reducer units, denominators, missingness and comparison limits", async () => {
  const { entry } = await resolveStudy(template);
  const metadata = buildMetricsMetadata(entry);
  assert.equal(metadata.length, 13);
  const byName = Object.fromEntries(metadata.map(metric => [metric.name, metric]));
  const units = {
    cleanMerges: "items", implementationHours: "hours", supervisionHours: "hours",
    readyObligations: "items", requestedInspectionHours: "hours", reviewInspectionHours: "hours",
    reviewWaitingHours: "hours", introducedDefects: "defects", escapedDefects: "defects",
    escapeProbability: "fraction", costPerCleanMergeUsd: "USD/clean merge",
    verdicts: "review verdicts", unfinishedDemand: "issues",
  };
  for (const [name, unit] of Object.entries(units)) {
    const metric = byName[name];
    const declared = entry.metricDefinitions[name];
    assert.equal(metric.id, name);
    assert.equal(metric.name, name);
    assert.equal(metric.version, 1);
    assert.equal(metric.unit, unit);
    assert.ok(metric.population && metric.denominator && metric.observationInterval && metric.aggregation);
    for (const field of ["population", "denominator", "observationInterval", "aggregation", "sourceMechanism",
      "fidelity", "uncertainty", "comparisonCompatibility"]) {
      assert.equal(metric[field], declared[field], `${name}.${field} is preserved in resolved metadata`);
    }
    assert.equal(metric.sentinel, -1, `${name} retains the catalog missing-value sentinel`);
    assert.equal(metric.censoredWhenSentinel, false, `${name}'s unavailable sentinel is not itself censoring`);
    assert.match(metric.missingData, /null or -1|null when/);
    assert.ok(metric.sourceMechanism);
    assert.ok(metric.fidelity);
    assert.ok(metric.uncertainty);
    assert.ok(metric.comparisonCompatibility);
  }
  assert.equal(byName.escapeProbability.denominator, "Introduced defects; null when introducedDefects is zero.");
  assert.equal(byName.costPerCleanMergeUsd.denominator, "Clean merges; null when cleanMerges is zero.");
  assert.deepEqual(byName.escapeProbability.dependsOn, ["escapedDefects", "introducedDefects"]);
  assert.deepEqual(byName.costPerCleanMergeUsd.dependsOn, ["cleanMerges"]);
  assert.match(byName.requestedInspectionHours.description, /not productive inspection time/);
  assert.match(byName.reviewWaitingHours.description, /not labor/);
  assert.match(byName.verdicts.description, /not approvals/);
  assert.equal(byName.escapedDefects.epistemicStatus, "latent");
  assert.equal(byName.implementationHours.epistemicStatus, "observed");
  assert.ok(metricSemanticMismatches(byName.cleanMerges,
    { ...byName.cleanMerges, fidelity: "different implementation" }).some(reason => reason.includes("fidelity")));
  assert.ok(metricSemanticMismatches(byName.cleanMerges,
    { ...byName.cleanMerges, uncertainty: "different method" }).some(reason => reason.includes("uncertainty")));
  assert.ok(metricSemanticMismatches(byName.cleanMerges,
    { ...byName.cleanMerges, comparisonCompatibility: undefined }).some(reason => reason.includes("comparisonCompatibility")));
});

test("legacy run reads preserve recorded outcome parity while v2 interpretation gates unknown graphs", () => {
  const entry = {
    id: "legacy-adoption-test",
    metrics: ["value", "base"],
    metricDefinitions: {
      value: { direction: "higher", unit: "items" },
      base: { direction: "neutral", unit: "items" },
    },
    limitations: [{ id: "base-gap", measurements: ["base"] }],
  };
  const metricsMeta = buildMetricsMetadata(entry).map(({ dependencyGraphStatus, ...legacyMetric }) => legacyMetric);
  const seeds = [1, 2, 3, 4];
  const trials = seeds.flatMap(seed => [
    { arm: "A", seed, state: { value: 0, base: 0 } },
    { arm: "B", seed, state: { value: 1, base: 0 } },
  ]);
  const reduceInput = {
    studyId: entry.id,
    templateId: entry.id,
    title: "Legacy outcome parity",
    question: "Does the candidate improve?",
    executionStatus: "completed",
    armNames: ["A", "B"],
    seeds,
    referenceArm: "A",
    metricsMeta,
    limitations: entry.limitations,
    trials,
  };
  const recordedResults = reduceStudyResults({
    ...reduceInput,
    preserveLegacyOutcomeSemantics: true,
  });
  assert.equal(recordedResults.scientificOutcome.decision, "supported");

  const record = {
    manifest: {
      studyId: entry.id,
      templateId: entry.id,
      title: reduceInput.title,
      protocol: { question: reduceInput.question, measurementVersion: 1, referenceArm: "A" },
      design: { arms: { A: {}, B: {} }, seeds, totalTrials: trials.length },
      studyMetadata: { metricsMeta, limitations: entry.limitations, metricDependencyGraphVersion: 1 },
    },
    state: { status: "completed", studyId: entry.id },
    checkpoints: new Map(trials.map((trial, index) => [index, { trial }])),
    results: recordedResults,
  };
  const recomputedLegacy = recomputeResultsFromRecord(record);
  assert.deepEqual(recomputedLegacy, recordedResults);

  const v2Record = structuredClone(record);
  v2Record.manifest.studyMetadata.metricDependencyGraphVersion = 2;
  v2Record.manifest.studyMetadata.metricsMeta = metricsMeta.map(metric =>
    ({ ...metric, dependencyGraphStatus: "unknown" }));
  const interpretedV2 = recomputeResultsFromRecord(v2Record);
  assert.equal(interpretedV2.scientificOutcome.decision, "abstain");
  assert.equal(interpretedV2.scientificOutcome.observedPairedSeeds, 4);
  const unsupportedGraph = structuredClone(v2Record);
  unsupportedGraph.manifest.studyMetadata.metricDependencyGraphVersion = METRIC_DEPENDENCY_GRAPH_VERSION + 1;
  unsupportedGraph.manifest.studyMetadata.metricsMeta = metricsMeta.map(metric =>
    ({ ...metric, dependencyGraphStatus: "complete", dependsOn: [] }));
  const interpretedUnsupported = recomputeResultsFromRecord(unsupportedGraph);
  assert.equal(interpretedUnsupported.scientificOutcome.decision, "abstain");
  assert.match(interpretedUnsupported.scientificOutcome.reason, /dependency graph is unknown or incomplete/);
  unsupportedGraph.manifest.studyMetadata.metricDependencyGraphVersion = METRIC_DEPENDENCY_GRAPH_VERSION;
  assert.equal(recomputeResultsFromRecord(unsupportedGraph).scientificOutcome.decision, "abstain");
});

test("adoption dependency declarations follow actual metric reducers without inferring shared-event edges", async () => {
  const { entry } = await resolveStudy(template);
  const observation = adoptionObservation(seed, { mask: 0 });
  const { values, economics } = observation;
  assert.equal(values.escapeProbability, values.introducedDefects > 0
    ? values.escapedDefects / values.introducedDefects : null);
  assert.equal(values.costPerCleanMergeUsd, values.cleanMerges > 0
    ? economics.values.modeledCostUsd / values.cleanMerges : null);

  const direct = Object.fromEntries(buildMetricsMetadata(entry)
    .filter(metric => metric.dependsOn?.length).map(metric => [metric.name, metric.dependsOn]));
  assert.deepEqual(direct, {
    escapeProbability: ["escapedDefects", "introducedDefects"],
    costPerCleanMergeUsd: ["cleanMerges"],
  });
  const scoped = {
    ...entry,
    limitations: [
      { id: "introductions", measurements: ["introducedDefects"] },
      { id: "quotes", measurements: ["requestedInspectionHours"] },
    ],
  };
  const byMetric = Object.fromEntries(buildMetricsMetadata(scoped).map(metric => [metric.name, metric.limitations ?? []]));
  assert.deepEqual(byMetric.escapeProbability[0].propagatedFrom, ["introducedDefects"]);
  for (const name of ["escapedDefects", "cleanMerges", "costPerCleanMergeUsd", "reviewInspectionHours",
    "reviewWaitingHours", "readyObligations", "verdicts"]) {
    assert.deepEqual(byMetric[name], [], `${name} has no declared dependency on those measurements`);
  }
});

test("historical adoption limitation scope keeps its recorded graph and versions", async () => {
  const { entry } = await resolveStudy(template);
  const metadata = buildMetricsMetadata(entry);
  const cutoff = entry.limitations.find(item => item.id === "adoption-cutoff-quality");
  const historical = recordedStudyLimitations(template, {
    metricsMeta: metadata.map(({ name, version }) => ({ name, version })),
    limitations: [cutoff],
  });
  assert.ok(metadata.every(metric => metric.version === 1));
  assert.match(historical.notice, /graph provenance is unavailable or unsupported/);
  assert.deepEqual(studyLimitations(historical.entry, ["escapeProbability"], historical.source), []);
  assert.deepEqual(studyLimitations(historical.entry, ["cleanMerges"], historical.source)[0].appliesTo,
    [{ metric: "cleanMerges" }]);
  assert.deepEqual(studyLimitations(entry, ["escapeProbability"])[0].scope, "study");
  assert.ok(studyLimitations(entry, ["escapeProbability"])
    .some(item => item.declaration.id === "adoption-cutoff-quality"));
});

function trial(arm, settings, trialSeed = seed) {
  const config = { mask: arms.indexOf(arm), ...settings };
  const row = adoptionObservation(trialSeed, config);
  return { seed: trialSeed, arm, config, state: { verdicts: row.values.verdicts, evidence: JSON.stringify(row) } };
}

test("Phase 2G family is available only after its full exposure and protocol audit", () => {
  const phaseSeed = 810001;
  const rows = [...arms].map(arm => trial(arm, {}, phaseSeed));
  const report = adoptionReport(rows, [phaseSeed], [...arms], null, { analysis: "phase-2g" });
  assert.equal(report.status, "descriptive");
  assert.ok("phase2g" in report && report.phase2g);
  assert.equal(report.phase2g.observedSeeds, 1);
  assert.equal(report.phase2g.fixedTargetComplete, false);
  assert.ok(Object.values(report.phase2g.family).every(effect => effect.decision === "inconclusive"));
  const alternate = [...arms].map(arm => trial(arm, {
    reviewEffort: "ABEF".includes(arm) ? "matched" : "fixed",
  }, phaseSeed));
  assert.throws(() => adoptionReport(alternate, [phaseSeed], [...arms], null, { analysis: "phase-2g" }),
    /preregistered adoption protocol/);
  const passive = [...arms].map(arm => trial(arm, { testingMode: "natural" }, phaseSeed));
  assert.throws(() => adoptionReport(passive, [phaseSeed], [...arms], null, { analysis: "phase-2g" }),
    /preregistered adoption protocol/);
  const receipt = JSON.parse(passive[0].state.evidence);
  receipt.testingFunnel.generated++;
  passive[0].state.evidence = JSON.stringify(receipt);
  assert.throws(() => adoptionReport(passive, [phaseSeed], [...arms]), /Unmatched adoption testing exposure/);
});

test("native guarded block separates origin and effort and rejects corrupted receipts", () => {
  const rows = [...arms].map(arm => trial(arm));
  const report = () => adoptionReport(rows, [seed], [...arms]);
  assert.equal(report().status, "descriptive");
  const receipts = rows.map(r => JSON.parse(r.state.evidence));
  assert.ok(receipts.every(r => r.revisions.every(rev => rev.obligations.length === 1)));
  assert.ok(receipts[1].exercised.agentAttempts > 0);
  assert.ok(receipts[1].attempts.every(a => a.quotation.overrideMinutes === null));
  assert.ok(receipts[2].exercised.manualAttempts > 0);
  assert.ok(receipts[2].attempts.every(a => a.quotation.overrideMinutes === 15));
  for (const corrupt of [
    r => r.attempts[0].quotation.minutes++,
    r => r.attempts[0].approvalSeats++,
    r => r.attempts[0].requestKey = "missing",
    r => r.values.inspectionPerCompletedSize = 50,
    r => r.values.inspectionPerReadyObligation = 50,
    r => r.effective.reviewerTeams.eli = "wrong",
    r => r.inputs.weeklyCoins++,
    r => r.tasks.claims[0].action = "delegate",
    r => r.quality.censoring.openDefects++,
    r => r.economics.journal.currencies.coin.expenditure++,
  ]) {
    const changed = structuredClone(receipts[0]);
    corrupt(changed);
    rows[0].state.evidence = JSON.stringify(changed);
    assert.throws(report, /Invalid realized|Unmatched adoption|Unreconciled/);
  }
});

test("cross-training accepts native reviewer order; fixed replay supports service comparisons only", () => {
  const row = trial("A", { staffing: "cross-trained" });
  assert.equal(adoptionReport([row], [seed], ["A"]).status, "unsupported");
  const cells = [..."ACEG"];
  const replay = adoptionReport(cells.map(arm => trial(arm, { panel: "review-ready" })), [seed], cells);
  assert.equal(replay.status, "descriptive");
  assert.ok("metrics" in replay);
  assert.equal(replay.metrics.verdicts.effects["C-A"].nPairs, 1);
  assert.equal(replay.metrics.cleanMerges, undefined);
  assert.throws(() => validateDesign({ B: { mask: 1, panel: "review-ready" } }), /Review-ready/);
  assert.throws(() => validateDesign(Object.fromEntries(cells.map((arm, i) =>
    [arm, { mask: 2 * i, panel: "review-ready", reviewEffort: i % 2 ? "risk-based" : "fixed" }]))), /Inactive/);
  assert.throws(() => validateDesign(Object.fromEntries([...arms].map((arm, mask) =>
    [arm, { mask, reviewEffort: "baseline" }]))), /Inactive/);
});

test("four-day receipts retain historical output and the exploratory horizon uses matched weekday exposure", async () => {
  const hashes = [
    "43cf417fd4e21664cda7a0365df3791232d235f8263aa7e2f54db45071778d10",
    "27ec67cb5758f1d1ff05325b0601b07da41a71a8dcf3303b901348fadc1219f3",
  ];
  const historical = hashes.map((hash, mask) => {
    const receipt = adoptionObservation(seed, { mask });
    assert.equal(createHash("sha256").update(JSON.stringify(receipt)).digest("hex"), hash);
    return receipt;
  });
  const rows = [...arms].map(arm => trial(arm, { horizon: "seven-day-exploratory" }));
  const receipts = rows.map(r => JSON.parse(r.state.evidence));
  const definition = await createStudiesService().describe({ id: "horizon-test", template, seeds: [seed],
    parameters: { horizon: "seven-day-exploratory" } });
  assert.match(definition.fidelityProfile.time, /Seven calendar days/);
  assert.equal(definition.limitations.find(item => item.id === "adoption-cutoff-quality").applicability.forecastHorizonDays, 7);
  const report = adoptionReport(rows, [seed], [...arms]);
  assert.ok("protocol" in report);
  assert.equal(report.protocol, "agent-adoption-verification/horizon-exploratory-v1");
  assert.deepEqual(receipts[0].demand.slice(0, 4), historical[0].demand);
  assert.deepEqual(receipts[1].demand.slice(0, 4), historical[1].demand);
  for (const mask of [0, 1]) {
    const { demand: shortDemand, ...shortInputs } = historical[mask].inputs;
    const { demand: longDemand, ...longInputs } = receipts[mask].inputs;
    assert.deepEqual(shortInputs, longInputs);
    assert.deepEqual(shortDemand, longDemand.slice(0, 4));
    assert.deepEqual(historical[mask].population, receipts[mask].population);
  }
  for (const row of receipts) {
    assert.deepEqual(row.demand, receipts[0].demand);
    assert.deepEqual(row.demand.map(day => day.length), [4, 4, 4, 4, 4, 0, 0]);
    assert.equal(row.values.arrivals, 20);
    assert.equal(row.values.scheduledHours, row.resolved.reviewers === 2 ? 240 : 320);
    assert.equal(row.quality.censoring.cutoffSeconds, (9 + 7 * 24) * 3600);
    assert.equal(row.values.lostAuthorCapacityHours, 0);
  }
  assert.throws(() => validateDesign({ A: { mask: 0, panel: "endogenous", horizon: "seven-day-exploratory" } }), /matched intake/);
  assert.throws(() => validateDesign({ A: { mask: 0, panel: "review-ready", horizon: "seven-day-exploratory" } }), /matched intake/);
  assert.throws(() => validateDesign(Object.fromEntries([...arms].map((arm, mask) =>
    [arm, { mask, ...(mask === 1 && { horizon: "seven-day-exploratory" }) }]))), /Unmatched adoption controls/);
  const reallocated = trial("E", { horizon: "seven-day-exploratory", staffing: "reallocation" });
  assert.equal(adoptionReport([reallocated], [seed], ["E"]).status, "unsupported");
  const values = JSON.parse(reallocated.state.evidence).values;
  assert.equal(values.scheduledHours, 240);
  assert.equal(values.lostAuthorCapacityHours, 80);
});
