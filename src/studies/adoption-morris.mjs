import { existsSync, globSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { screen } from "../../scripts/empirical/inference.mjs";
import { validateDesign } from "../engine/adoption-treatment.js";
import { validateAndResolveStudy, validationStudyError } from "./definitions.mjs";
import { sha256File, sha256Hex } from "./provenance.mjs";
import { loadCompletedCheckpoints, readJsonFile, reconcileRunState, withFileLock } from "./store.mjs";

const fixtures = "spec/empirical/fixtures";
const amendmentPath = `${fixtures}/agent-adoption-morris-amendment-v2.json`;
const check = (ok, message) => { if (!ok) throw validationStudyError(`Adoption Morris: ${message}`); };

export function adoptionRuntimeSha256(repoRoot) {
  // The worker runs the built engine. Reports and research qualification are not executable town inputs.
  const files = globSync(["public/engine/modules/**/*.{js,json}", "public/cracktro/studies/adoption-*.js",
    "public/cracktro/studies/agent-adoption-verification.{js,json}", "public/cracktro/studies/ai-trust-{town.js,design.json}",
    "public/cracktro/studies/{convergence-verification,ownership-schema,study}.js",
    "public/cracktro/sim.js", "scripts/study-worker.mjs"], { cwd: repoRoot,
    exclude: ["public/engine/modules/{adoption-factorial,adoption-report,study-lineage,study-semantics,study-diagnostics,clover-studies}.js",
      "public/engine/modules/{ui,render}/**"] }).sort();
  check(files.includes("public/engine/modules/index.js"), "build the engine before running or recovering.");
  return sha256Hex(files.map(file => [file, sha256File(join(repoRoot, file))]));
}

/** Reproduce the prior-quantile design, not simulated outcomes. */
export function adoptionMorrisDesign(repoRoot, nodeVersion = String(process.version)) {
  const amendment = readJsonFile(join(repoRoot, amendmentPath));
  check(/^v?\d+\.\d+\.\d+$/.test(nodeVersion) &&
    nodeVersion.replace(/^v/, "").localeCompare(amendment.minimumNode, "en", { numeric: true }) >= 0,
  `requires Node >=${amendment.minimumNode}.`);
  const path = join(repoRoot, fixtures, amendment.design);
  check(sha256File(path) === amendment.designSha256, "frozen design fingerprint mismatch.");
  const { study, generator, points, replication, armMapping, run } = readJsonFile(path);
  check(amendment.study === study && amendment.supersedesExecutionOnly === run.runId &&
    amendment.workerLimit === 1 && amendment.maxTrials === replication.cellsPerPoint &&
    amendment.maxIterations === replication.maxIterations && amendment.externalInferenceCalls === 0 &&
    points.length === replication.plannedPoints &&
    isDeepStrictEqual(Object.keys(generator.parameters), generator.factorOrder), "inconsistent amendment or design.");
  for (const source of generator.sourceDependencies) {
    const expected = source.sourcePath === generator.sourcePath ? amendment.generatorSourceSha256 : source.sha256;
    check(sha256File(join(repoRoot, source.sourcePath)) === expected, `generator drift: ${source.sourcePath}.`);
  }
  const generated = [];
  screen({ ...generator, observables: {} }, (point, screenStreamSeed) => {
    const index = generated.length;
    const id = `${amendment.id}-${String(index).padStart(2, "0")}`;
    check(points[index]?.index === index && points[index].screenStreamSeed === screenStreamSeed &&
      isDeepStrictEqual(point, points[index].point), `generator mismatch at point ${index}.`);
    const { reviewPair, delegation, verificationMinutes, ...common } = point;
    const pair = armMapping.reviewPair[reviewPair];
    const arms = Object.fromEntries(replication.arms.map((arm, mask) => [arm, {
      mask, reviewEffort: mask & 2 ? pair.masksWithBit2 : pair.masksWithoutBit2,
      verificationMinutes: Math.round(verificationMinutes), available: Boolean(mask & 1),
      delegation: mask & 1 ? delegation : "manual", ...armMapping.fixedControls, ...common,
    }]));
    validateDesign(arms);
    generated.push({ index, point, screenStreamSeed, spec: { id, template: study, seeds: replication.seeds, arms } });
  });
  check(generated.length === points.length, "generator count mismatch.");
  const archived = join(repoRoot, run.runManifestPath);
  check(sha256File(archived) === run.runManifestSha256 &&
    isDeepStrictEqual(readJsonFile(archived).design.arms, generated[0].spec.arms), "archived point 0 mismatch.");
  return { amendment, replication, points: generated };
}

function persistedPoints(store, points, amendment) {
  const found = new Map();
  if (!existsSync(store.runsRoot)) return found;
  const keysFile = join(store.runsRoot, "idempotency.json");
  const keys = existsSync(keysFile) ? readJsonFile(keysFile) : {};
  for (const entry of readdirSync(store.runsRoot, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith("_")) continue;
    const file = join(store.runsRoot, entry.name, "manifest.json");
    const named = entry.name.includes(`-${amendment.id}-`);
    if (!named && !existsSync(file)) continue;
    const m = readJsonFile(file);
    if (!named && m.executionContract?.amendment !== amendment.id && !m.studyId?.startsWith(`${amendment.id}-`)) continue;
    const id = m.studyId;
    check(m.runId === entry.name && points.some(p => p.spec.id === id) && !found.has(id),
      `unknown or duplicate run ${entry.name}.`);
    found.set(id, m);
  }
  for (const { spec: { id } } of points) {
    if (Object.hasOwn(keys, id)) check(found.get(id)?.runId === keys[id].runId &&
      found.get(id)?.fingerprints?.definitionSha256 === keys[id].definitionSha256, `broken idempotency binding for ${id}.`);
  }
  return found;
}

async function inspectPoint(store, context, item, manifest, contract) {
  const { spec, index } = item;
  const { resolved, errors } = await validateAndResolveStudy(spec, context);
  check(resolved && isDeepStrictEqual(resolved.design.arms, spec.arms) &&
    isDeepStrictEqual(resolved.design.seeds, spec.seeds), `invalid resolution for ${spec.id}: ${JSON.stringify(errors)}.`);
  const options = { jobs: 1, idempotencyKey: spec.id, executionContract: { ...contract, index,
    command: `./repotown studies adoption-morris --point ${index} --json` } };
  if (!manifest) return { resolved, options, record: null };
  const expected = store.prepareManifest(resolved, manifest.runId, options);
  // A documentation-only commit need not invalidate a run. Check actual source and protocol bytes.
  const { gitCommit } = manifest.fingerprints;
  check(/^[0-9a-f]{40}$/.test(gitCommit), `${spec.id}: invalid git revision.`);
  expected.fingerprints.implementationRevision = expected.fingerprints.implementationRevision.replace(
    expected.fingerprints.gitCommit, gitCommit);
  expected.fingerprints.gitCommit = gitCommit;
  expected.createdAt = manifest.createdAt;
  expected.correlationId = manifest.correlationId;
  check(sha256Hex(expected) === sha256Hex(manifest), `${spec.id}: incompatible runtime, design or provenance.`);
  const runDir = store.getRunDir(manifest.runId);
  const state = reconcileRunState(runDir);
  check(state?.runId === manifest.runId && state.studyId === spec.id && state.templateId === spec.template &&
    state.definitionSha256 === manifest.fingerprints.definitionSha256 && state.effectiveJobs === 1 &&
    state.budget.limits.maxWorkers === 1 && state.budget.consumed.peakWorkers <= 1 &&
    state.budget.limits.maxIterations === manifest.trialsPlan.length &&
    state.budget.limits.maxInferenceCalls === 0 &&
    state.budget.consumed.inferenceCalls === 0 && state.progress.totalTrials === manifest.trialsPlan.length,
  `${spec.id}: incompatible persisted state.`);
  const checkpoints = loadCompletedCheckpoints(runDir, manifest);
  const trials = [];
  for (const { trialIndex, trialId } of manifest.trialsPlan) {
    const cp = checkpoints.get(trialIndex);
    if (cp) trials.push(cp.trial);
    else check(state.status !== "completed" && state.trialStatuses[trialIndex]?.status !== "completed",
      `${spec.id}: missing checkpoint ${trialId}.`);
  }
  check(state.progress.completedTrials <= trials.length, `${spec.id}: missing completed cells.`);
  if (state.status === "completed") check(state.progress.completedTrials === trials.length &&
    !state.progress.failedTrials && !state.progress.activeTrials, `${spec.id}: inconsistent completed state.`);
  return { resolved, options, record: { runDir, manifest, state, checkpoints, trials } };
}

function progress(item, record) {
  const { spec, index } = item;
  const plan = Object.keys(spec.arms).flatMap(arm => spec.seeds.map(seed => `${arm}#seed-${seed}`));
  const remaining = plan.filter((_, i) => !record?.checkpoints.has(i));
  return { index, studyId: spec.id, runId: record?.manifest.runId ?? null, status: record?.state.status ?? "unstarted",
    completedCells: plan.length - remaining.length, remainingCells: remaining.length,
    elapsedMs: record?.state.elapsedMs ?? 0, failedCells: record?.state.progress.failedTrials ?? 0,
    checkpointDigest: record ? sha256Hex(plan.map((id, i) => [id, record.checkpoints.get(i)?.sha256 ?? null])) : null,
    ...(record && remaining.length && { remaining }) };
}

function recoveryDesign(repoRoot) {
  const { amendment, replication, points } = adoptionMorrisDesign(repoRoot);
  const contract = { amendment: amendment.id, amendmentSha256: sha256File(join(repoRoot, amendmentPath)),
    designSha256: amendment.designSha256, runtimeSha256: adoptionRuntimeSha256(repoRoot) };
  return { amendment, replication, points, contract };
}

export async function validateMorrisReplay(store, context, manifest) {
  const { points, contract } = recoveryDesign(context.repoRoot);
  const item = points[manifest.executionContract.index];
  check(item?.spec.id === manifest.studyId, "incompatible point identity.");
  await inspectPoint(store, context, item, manifest, contract);
}

/** One invocation can dispatch only the first incomplete point; all work stays in the Studies store. */
export async function adoptionMorris(store, context, { point = undefined, signal = undefined,
  onEvent = undefined, records = false } = {}) {
  const { amendment, replication, points, contract } = recoveryDesign(context.repoRoot);
  const inspect = async () => {
    const found = persistedPoints(store, points, amendment);
    const rows = [];
    const panels = [];
    let next = null, pending = null;
    for (const item of points) {
      const manifest = found.get(item.spec.id);
      const inspected = manifest || point === item.index
        ? await inspectPoint(store, context, item, manifest, contract) : null;
      const record = inspected?.record ?? null;
      check(!next || !record, `out-of-order run for ${item.spec.id}.`);
      if (record?.state.status !== "completed") next ??= item;
      if (item.index === point && record?.state.status !== "completed") {
        check(next.index === point, `recover point ${next.index} first.`);
        pending = inspected;
      }
      rows.push(progress(item, record));
      if (records) panels.push({ ...item, record });
    }
    if (pending) {
      const { options, resolved, record } = pending;
      const budget = { maxWorkers: amendment.workerLimit, maxInferenceCalls: amendment.externalInferenceCalls,
        maxIterations: amendment.maxIterations, maxTrials: amendment.maxTrials,
        budgetSeconds: amendment.budgetSecondsPerPoint };
      if (record) {
        // Store limits are cumulative. Re-open just the remaining matrix, with a fresh attempt clock.
        budget.budgetSeconds += record.state.elapsedMs / 1000;
        for (const trial of Object.values(record.state.trialStatuses)) budget.maxTrials += trial.attempts;
        budget.maxTrials -= record.checkpoints.size;
        await store.resumeRun(record.manifest.runId, { ...options, budget, signal, onEvent });
      } else {
        await store.startRun(resolved, { ...options, budget, signal, onEvent });
      }
      const completed = persistedPoints(store, points, amendment).get(next.spec.id);
      check(completed, "dispatched point is missing its manifest.");
      const checked = await inspectPoint(store, context, next, completed, contract);
      rows[next.index] = progress(next, checked.record);
      if (checked.record.state.status === "completed") next = points[next.index + 1] ?? null;
    }
    const completedCells = rows.reduce((n, row) => n + row.completedCells, 0);
    return { ...contract, nodeVersion: process.version, plannedPoints: points.length,
      completedPoints: rows.filter(row => row.status === "completed").length,
      plannedCells: replication.plannedCells, completedCells, remainingCells: replication.plannedCells - completedCells,
      nextPoint: next?.index ?? null, points: rows, ...(records && { panels }) };
  };
  if (point === undefined) return inspect();
  check(Number.isInteger(point) && points[point] && !records, "specify one point index from 0 through 31.");
  return withFileLock(join(store.runsRoot, "_locks", `${amendment.id}.lock`), inspect, { timeoutMs: 100 });
}

export async function diagnoseMorris(store, context) {
  const { points, panels, ...summary } = await adoptionMorris(store, context, { records: true });
  const remaining = points.filter(row => row.status !== "completed");
  const active = remaining[0];
  const completed = points.filter(row => row.status === "completed");
  const elapsed = completed.reduce((ms, p) => ms + p.elapsedMs, 0);
  const cells = completed.reduce((n, p) => n + p.completedCells, 0);
  const recovery = {
    ...summary, next: active ?? null, incompletePoints: remaining.map(p => p.index),
    estimatedExecutionSeconds: !active ? 0 : !cells ? null : Math.ceil(elapsed * summary.remainingCells / (1000 * cells)),
    estimateBasis: "Mean completed point seconds per cell, excluding replay, startup and analysis.",
    operation: !active ? "./repotown studies adoption-morris --analysis --json"
      : active.status === "running" ? `./repotown studies status ${active.runId} --json`
        : `./repotown studies adoption-morris --point ${active.index} --json`,
  };
  if (active) return recovery;
  const { adoptionSensitivity } = await import("./adoption-sensitivity.mjs");
  const analysis = adoptionSensitivity(panels);
  if (analysis.status !== "exploratory") throw validationStudyError("Incomplete Morris coverage.");
  const sensitivity = Object.fromEntries(Object.entries(analysis.balanced).map(([metric, { ranking, statistics }]) =>
    [metric, ranking.map(factor => {
      const { muStar, n, leaveOneOutRanks } = statistics[factor];
      return { factor, muStar, validTrajectories: n, leaveOneOutRanks };
    })]));
  return { ...recovery, interpretation: analysis.interpretation, sensitivity };
}
