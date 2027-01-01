import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildPortableSpecFromManifest, createStudiesService } from "../src/studies/api.mjs";
import { executeTrialInWorker } from "../src/studies/store.mjs";
import { createStudiesBackend } from "../src/server/studies-http.mjs";
import {
  dashboard, lastRun, lastRunMeasurementMetadata, loadStudyRun, resolveStudy, saveLocalRun, shareLink, showStudy,
  studyMeasurementMetadataSnapshot,
} from "../public/studies.js";
import { createCloverStudiesController, createStudyConversationContext } from "../src/engine/clover-studies.js";
import { METRIC_DEPENDENCY_GRAPH_VERSION } from "../public/study-metrics.js";

const repoRoot = fileURLToPath(new URL("../", import.meta.url));

function browserStorage(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
  };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
  });
  return storage;
}

test("pre-change persisted v1 testing Study resumes, verifies and replays unchanged under the v2 catalog", async t => {
  const cwd = join(repoRoot, ".repotown", `testing-ledger-regression-${randomUUID()}`);
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const fixture = JSON.parse(await readFile(new URL("./fixtures/testing-study-v1.json", import.meta.url), "utf8"));
  const manifest = JSON.parse(fixture.files["manifest.json"]);
  const runDir = join(cwd, ".repotown/runs", manifest.runId);
  for (const [file, contents] of Object.entries(fixture.files)) {
    await mkdir(dirname(join(runDir, file)), { recursive: true });
    await writeFile(join(runDir, file), String(contents));
  }

  const service = createStudiesService({ cwd, repoRoot });
  const current = await service.describe("testing-automation-roi");
  assert.equal(current.version, 2);
  assert.equal(manifest.protocol.measurementVersion, 1);
  assert.ok(manifest.trialsPlan.every(trial => !Object.hasOwn(trial.config, "measurementVersion")));
  const originalCheckpoint = await readFile(join(runDir, "checkpoints/trial-0000.json"), "utf8");
  const resumed = await service.resume(manifest.runId, { jobs: 1, budget: { maxTrials: 2 } });
  assert.equal(resumed.status, "completed");
  assert.deepEqual(resumed.trials, fixture.expectedTrials);
  assert.equal(await readFile(join(runDir, "checkpoints/trial-0000.json"), "utf8"), originalCheckpoint);
  assert.equal(await readFile(join(runDir, "manifest.json"), "utf8"), fixture.files["manifest.json"]);
  const expectedResults = { ...fixture.expectedResults };
  /** @type {Record<string, any>} */
  const actualResults = { ...resumed.results };
  delete expectedResults.generatedAt;
  delete actualResults.generatedAt;
  assert.deepEqual(actualResults, expectedResults);
  assert.equal((await service.replay(manifest.runId, { jobs: 1 })).matchesOriginal, true);
  const verification = await service.verify(manifest.runId, { jobs: 1 });
  assert.equal(verification.verified, true, JSON.stringify(verification.checks));

  // Reload from disk rather than relying on any service or model instance state.
  const reloaded = createStudiesService({ cwd, repoRoot });
  assert.equal((await reloaded.verify(manifest.runId, { jobs: 1 })).verified, true);

  const portable = buildPortableSpecFromManifest(manifest, repoRoot);
  assert.equal(portable.measurementVersion, 1);
  const validated = await reloaded.validate(portable);
  assert.equal(validated.valid, true, JSON.stringify(validated.errors));
  assert.equal(validated.normalized.measurementVersion, 1);
  const described = await reloaded.describe(portable);
  assert.equal(described.version, 1);
  for (const url of [described.visualization.shareUrl, described.visualization.localHref, described.visualization.dashboardUrl]) {
    assert.equal(JSON.parse(decodeURIComponent(new URL(url, "https://example.test/").hash.slice(1))).measurementVersion, 1);
  }
  const schema = await reloaded.schema(portable);
  assert.deepEqual(schema.properties.measurementVersion.enum, [1, 2]);
  assert.equal(schema.properties.measurementVersion.default, 1);
  await assert.rejects(() => reloaded.plan(portable, { parameters: { measurementVersion: 2 } }),
    /must match the Study protocol/);
  const planned = await reloaded.plan(portable, {
    seeds: [7, 19], steps: 4, arms: ["High-cadence stable"], jobs: 1,
  });
  const currentPlan = await reloaded.plan({ ...portable, measurementVersion: 2 }, { jobs: 1 });
  assert.notEqual(planned.definitionSha256, currentPlan.definitionSha256);
  const reproduced = await reloaded.run(portable, { jobs: 1, seeds: [7, 19], steps: 4, arms: ["High-cadence stable"] });
  assert.equal(reproduced.manifest.protocol.measurementVersion, 1);
  assert.equal(reproduced.manifest.fingerprints.definitionSha256, planned.definitionSha256);
  assert.deepEqual(reproduced.trials, fixture.expectedTrials);
  assert.equal((await reloaded.verify(reproduced.runId, { jobs: 1 })).verified, true);
  assert.deepEqual(JSON.parse(decodeURIComponent(new URL((await reloaded.share(portable)).shareUrl).hash.slice(1))), portable);
  const historical = await resolveStudy(portable);
  assert.equal(historical.entry.measurementVersion, 1);
  assert.equal((await resolveStudy("testing-automation-roi")).entry.measurementVersion, 2);
  assert.equal(dashboard(historical, resumed.trials).length, 1);
  const mismatchedRows = structuredClone(resumed.trials);
  mismatchedRows[0].state.measurementVersion = 2;
  assert.throws(() => dashboard(historical, mismatchedRows), /Wrong measurement version/);

  const backend = createStudiesBackend({ cwd, repoRoot, service: reloaded });
  t.after(() => backend.close());
  const presented = await backend.getRawRun(manifest.runId);
  const presentedStudy = await resolveStudy(presented.spec);
  assert.equal(presentedStudy.entry.measurementVersion, 1);
  assert.equal(dashboard(presentedStudy, presented.rows).length, 1);
  const shared = await reloaded.share(manifest.runId);
  assert.equal(shared.shareUrl, shareLink(portable));
  const linkedSpec = JSON.parse(decodeURIComponent(new URL(shared.shareUrl).hash.slice(1)));
  assert.equal(linkedSpec.measurementVersion, 1);
  const linkedStudy = await resolveStudy(linkedSpec);
  assert.equal(dashboard(linkedStudy, fixture.expectedTrials).length, 1);
  const builtIn = { id: manifest.templateId, measurementVersion: 1 };
  for (const override of [{ seeds: [7, 19] }, { steps: 4 }, { arms: ["High-cadence stable"] }]) {
    const selection = await reloaded.share({ ...builtIn, ...override });
    const resolved = await resolveStudy(JSON.parse(decodeURIComponent(new URL(selection.shareUrl).hash.slice(1))));
    assert.notEqual(selection.spec.id, builtIn.id);
    assert.ok("template" in selection.spec);
    assert.equal(selection.spec.template, builtIn.id);
    assert.equal(resolved.spec.id, selection.spec.id);
    assert.equal(resolved.entry.measurementVersion, 1);
    if ("seeds" in override) assert.deepEqual(resolved.design.seeds, override.seeds);
    if ("steps" in override) assert.equal(resolved.design.steps, override.steps);
    if ("arms" in override) assert.deepEqual(Object.keys(resolved.design.arms), override.arms);
  }
  const combined = { ...builtIn, seeds: [7, 19], steps: 4, arms: ["High-cadence stable"] };
  const builtInShared = await reloaded.share(combined);
  const builtInLinked = await resolveStudy(JSON.parse(decodeURIComponent(new URL(builtInShared.shareUrl).hash.slice(1))));
  assert.deepEqual(builtInLinked.spec, builtInShared.spec);
  const builtInDescription = await reloaded.describe(combined);
  const describedLink = await resolveStudy(JSON.parse(decodeURIComponent(new URL(builtInDescription.visualization.shareUrl).hash.slice(1))));
  assert.equal(describedLink.entry.measurementVersion, 1);
  assert.deepEqual(describedLink.design, builtInLinked.design);
  const linkedRows = [];
  for (const trial of builtInLinked.runs) linkedRows.push(await executeTrialInWorker(trial));
  assert.deepEqual(linkedRows, fixture.expectedTrials);
  assert.equal(dashboard(linkedStudy, linkedRows).length, 1);
});

test("pinned v1 catalog results recover the actual pre-versioning cache without rewriting observations or metadata", async t => {
  const storage = browserStorage(t);
  const fixture = JSON.parse(await readFile(new URL("./fixtures/testing-study-v1.json", import.meta.url), "utf8"));
  const manifest = JSON.parse(fixture.files["manifest.json"]);
  const spec = buildPortableSpecFromManifest(manifest, repoRoot);
  const historical = await resolveStudy(spec);
  const legacyKey = `repotown.study.results.${spec.id}.${JSON.stringify(historical.design)}`;
  const versionedKey = `repotown.study.results.${spec.id}.v1.${JSON.stringify(historical.design)}`;
  assert.equal(lastRun(historical), null);
  const original = JSON.stringify(fixture.expectedTrials);
  storage.setItem(legacyKey, original);
  assert.deepEqual(lastRun(historical), fixture.expectedTrials);
  assert.equal(dashboard(historical, lastRun(historical)).length, 1);
  const shown = [];
  await showStudy({ ui: { async showStudy(payload) { shown.push(payload); } } }, historical);
  assert.equal(shown.length, 1);
  assert.equal(shown[0].id, spec.id);
  assert.equal(storage.getItem(legacyKey), original);
  assert.equal(storage.getItem(versionedKey), null);

  const current = await resolveStudy({ ...spec, measurementVersion: 2 });
  storage.setItem(`repotown.study.results.${spec.id}.${JSON.stringify(current.design)}`, original);
  assert.equal(lastRun(current), null);
  const inconsistent = structuredClone(fixture.expectedTrials);
  inconsistent[0].state.measurementVersion = 2;
  storage.setItem(legacyKey, JSON.stringify(inconsistent));
  assert.throws(() => lastRun(historical), /conflicting persisted evidence/);
  const wrongHorizon = structuredClone(fixture.expectedTrials);
  wrongHorizon[0].position.step++;
  storage.setItem(legacyKey, JSON.stringify(wrongHorizon));
  assert.throws(() => lastRun(historical), /Incomplete trials/);
  storage.setItem(legacyKey, original);
  storage.setItem(versionedKey, JSON.stringify([]));
  assert.deepEqual(lastRun(historical), []);
  assert.equal(storage.getItem(legacyKey), original);
});

test("legacy browser-local testing runs recover only supported, coherent persisted version evidence", async t => {
  const storage = browserStorage(t);
  const fixture = JSON.parse(await readFile(new URL("./fixtures/testing-study-v1.json", import.meta.url), "utf8"));
  const manifest = JSON.parse(fixture.files["manifest.json"]);
  const { measurementVersion, ...unversioned } = buildPortableSpecFromManifest(manifest, repoRoot);
  assert.equal(measurementVersion, 1);
  const oldRecord = {
    runId: "local-pre-upgrade-testing", studyId: unversioned.id, template: manifest.templateId,
    spec: unversioned, design: manifest.design, rows: fixture.expectedTrials, status: "completed",
  };
  saveLocalRun(oldRecord);
  const originalStorage = storage.getItem("repotown.study.runs.v1");
  const recovered = await loadStudyRun(oldRecord.runId);
  assert.equal(recovered.spec.measurementVersion, 1);
  assert.equal(recovered.run.measurementMetadataSnapshot, undefined);
  const historical = await resolveStudy(recovered.spec);
  assert.equal(dashboard(historical, recovered.rows).length, 1);
  assert.deepEqual(recovered.rows, fixture.expectedTrials);
  assert.equal(storage.getItem("repotown.study.runs.v1"), originalStorage);
  const linked = await resolveStudy(JSON.parse(decodeURIComponent(new URL(shareLink(recovered.spec)).hash.slice(1))));
  assert.equal(linked.entry.measurementVersion, 1);
  assert.equal(dashboard(linked, recovered.rows).length, 1);

  saveLocalRun({ ...oldRecord, runId: "local-metadata-only", protocol: { measurementVersion: 1 }, rows: [] });
  assert.equal((await loadStudyRun("local-metadata-only")).spec.measurementVersion, 1);
  /** @type {Array<[string, Record<string, any>]>} */
  const invalidRecords = [
    ["local-ambiguous", { rows: [] }],
    ["local-conflicting", { protocol: { measurementVersion: 2 } }],
    ["local-invalid", { measurementVersion: 3 }],
    ["local-incomplete", { rows: [{ state: {} }] }],
  ];
  for (const [runId, overrides] of invalidRecords) {
    saveLocalRun({ ...oldRecord, runId, ...overrides });
    await assert.rejects(() => loadStudyRun(runId), /persisted|historical testing measurement version/);
  }

  const current = await resolveStudy({ ...unversioned, measurementVersion: 2 });
  const row = await executeTrialInWorker(current.runs[0]);
  saveLocalRun({ ...oldRecord, runId: "local-observed-v2", design: current.design, rows: [row], status: "cancelled" });
  assert.equal((await loadStudyRun("local-observed-v2")).spec.measurementVersion, 2);
});

test("Clover seeds, steps and arms overrides retain the old fixture's pinned protocol through execution", async t => {
  browserStorage(t);
  const fixture = JSON.parse(await readFile(new URL("./fixtures/testing-study-v1.json", import.meta.url), "utf8"));
  const manifest = JSON.parse(fixture.files["manifest.json"]);
  const portable = buildPortableSpecFromManifest(manifest, repoRoot);
  const context = createStudyConversationContext({ maxBudget: 10 });
  context.currentDraft = portable;
  context.currentStudy = portable.id;
  const controller = createCloverStudiesController({
    context,
    async runStudyOverride(study, progress, options = {}) {
      assert.equal(study.spec.measurementVersion, 1);
      assert.equal(study.entry.measurementVersion, 1);
      const rows = [];
      for (const trial of study.runs) {
        const row = await executeTrialInWorker(trial);
        rows.push(row);
        options.onRow?.(row, rows.length - 1);
        progress(rows.length, study.runs.length, row);
      }
      return { summary: dashboard(study, rows), rows };
    },
  });
  for (const override of ["seeds=7,19", "steps=4", 'arms="High-cadence stable"']) {
    await controller.handleCommand(`/studies plan ${override}`);
    assert.equal(context.currentDraft.measurementVersion, 1);
  }
  const run = await controller.handleCommand('/studies run seeds=7,19 steps=4 arms="High-cadence stable"');
  const completed = await run.completion;
  assert.deepEqual(completed.rows, fixture.expectedTrials);
  const recovered = await loadStudyRun(run.runId);
  assert.equal(recovered.spec.measurementVersion, 1);
  assert.equal(recovered.run.measurementMetadataSnapshot.metricDependencyGraphVersion, METRIC_DEPENDENCY_GRAPH_VERSION);
  assert.equal(recovered.run.measurementMetadataSnapshot.measurementVersion, 1);
  assert.deepEqual(recovered.run.measurementMetadataSnapshot.source, {
    studyId: manifest.templateId,
    templateId: manifest.templateId,
  });
  const recordedMetric = recovered.run.measurementMetadataSnapshot.metrics[0];
  assert.ok(recovered.run.measurementMetadataSnapshot.metricDefinitions[recordedMetric]);
  assert.ok(Array.isArray(recovered.run.measurementMetadataSnapshot.limitations));
  const shared = await controller.handleCommand("/studies share");
  assert.equal(JSON.parse(decodeURIComponent(new URL(shared.text).hash.slice(1))).measurementVersion, 1);
  context.currentDraft = { ...portable, measurementVersion: 3 };
  await assert.rejects(() => controller.handleCommand("/studies plan steps=4"), /Unsupported Study measurement version/);
});

test("browser result cache snapshots metadata with new rows and leaves legacy array caches provenance-free", async t => {
  const storage = browserStorage(t);
  const study = await resolveStudy({
    id: "local-metadata-cache",
    template: "agent-adoption-verification",
    seeds: [7],
    arms: ["A"],
  });
  const version = study.entry.measurementVersion ? `.v${study.entry.measurementVersion}` : "";
  const key = `repotown.study.results.${study.spec.id}${version}.${JSON.stringify(study.design)}`;
  const rows = [];
  const snapshot = studyMeasurementMetadataSnapshot(study.entry, "2027-01-01T00:00:00.000Z");
  storage.setItem(key, JSON.stringify({ rows, measurementMetadataSnapshot: snapshot }));
  assert.deepEqual(lastRunMeasurementMetadata(study), snapshot);
  storage.setItem(key, JSON.stringify(rows));
  assert.equal(lastRunMeasurementMetadata(study), null);
});

test("v2 testing Study persists its version through worker encoding, resume and deterministic replay", async t => {
  const cwd = join(repoRoot, ".repotown", `testing-ledger-v2-${randomUUID()}`);
  await mkdir(cwd, { recursive: true });
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const service = createStudiesService({ cwd, repoRoot });
  const unsupported = { id: "testing-automation-roi", measurementVersion: 3 };
  assert.equal((await service.validate(unsupported)).valid, false);
  await assert.rejects(() => service.plan(unsupported), /Unsupported Study measurement version/);
  await assert.rejects(() => service.run(unsupported), /Unsupported Study measurement version/);
  const invalidVersion = await service.validate({
    id: "testing-ledger-wrong-version", template: "testing-automation-roi",
    parameters: { measurementVersion: 1 },
  });
  assert.equal(invalidVersion.valid, false);
  assert.ok(invalidVersion.errors.some(error => error.message.includes("match the Study protocol")));
  let runId;
  await assert.rejects(() => service.run("testing-automation-roi", {
    arms: ["High-cadence stable"], seeds: [7, 19], steps: 4, jobs: 1, budget: { maxTrials: 1 },
  }), (/** @type {any} */ error) => {
    assert.equal(error.code, "ERR_BUDGET");
    runId = error.details.runId;
    return true;
  });
  const resumed = await service.resume(runId, { jobs: 1, budget: { maxTrials: 2 } });
  assert.equal(resumed.manifest.protocol.measurementVersion, 2);
  assert.ok(resumed.manifest.trialsPlan.every(trial => trial.config.measurementVersion === 2));
  assert.ok(resumed.trials.every(trial => trial.state.measurementVersion === 2));
  assert.equal((await service.verify(runId, { jobs: 1 })).verified, true);
});

test("browser-resolved testing Study transports the declared v2 version", async () => {
  await assert.rejects(() => resolveStudy({
    id: "testing-ledger-browser-wrong-version", template: "testing-automation-roi",
    arms: { Downgrade: { measurementVersion: 1 } }, seeds: [7], steps: 4,
  }), /match the Study protocol/);
  const study = await resolveStudy({
    id: "testing-ledger-browser-version", template: "testing-automation-roi",
    arms: ["High-cadence stable"], seeds: [7], steps: 4,
  });
  assert.equal(study.runs[0].config.measurementVersion, 2);
  const row = await executeTrialInWorker(study.runs[0]);
  assert.equal(row.state.measurementVersion, 2);
  assert.equal(dashboard(study, [row]).length, 1);

  for (const version of [1, 2]) {
    const spec = { id: "testing-automation-roi", measurementVersion: version };
    const linkedSpec = JSON.parse(decodeURIComponent(new URL(shareLink(spec)).hash.slice(1)));
    assert.deepEqual(linkedSpec, spec);
    assert.equal((await resolveStudy(linkedSpec)).entry.measurementVersion, version);
  }
  const defaultLink = JSON.parse(decodeURIComponent(new URL(shareLink({ id: "testing-automation-roi" })).hash.slice(1)));
  assert.equal(defaultLink.measurementVersion, 2);
  assert.throws(() => shareLink({ id: "testing-automation-roi", measurementVersion: 3 }), /Unsupported Study measurement version/);
  await assert.rejects(() => resolveStudy({ id: "testing-automation-roi", measurementVersion: 3 }), /Unsupported Study measurement version/);
});
