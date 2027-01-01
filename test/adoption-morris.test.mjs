import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { copyFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import design from "../spec/empirical/fixtures/agent-adoption-morris-screen-v1.json" with { type: "json" };
import historic from "../spec/empirical/fixtures/agent-adoption-morris-screen-run-manifest.json" with { type: "json" };
import { adoptionMorrisDesign } from "../src/studies/adoption-morris.mjs";
import { createStudiesService } from "../src/studies/api.mjs";
import { sha256Hex } from "../src/studies/provenance.mjs";
import { readJsonFile, writeJsonAtomic } from "../src/studies/store.mjs";

// Inject a transport stub, not simulator outcomes. Stop before any scientific reduction.
function fixture(t, dispatch) {
  const cwd = join(".repotown", `morris-test-${randomUUID()}`);
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  return createStudiesService({ cwd, env: {}, trialRunner: async (trial, options) => {
    dispatch(trial, options.signal);
    const { arm, seed, config } = trial;
    return { arm, seed, config, position: { step: 1 }, state: {} };
  } });
}

test("regeneration preserves all streams, arm identities and the historical point without reusing its runtime", async () => {
  assert.throws(() => adoptionMorrisDesign(process.cwd(), historic.environment.nodeVersion), /requires Node/);
  const { points } = adoptionMorrisDesign(process.cwd());
  assert.deepEqual(points[0].spec.arms, historic.design.arms);
  assert.equal(new Set(points.map(({ spec }) => spec.id)).size, 32);
  const service = createStudiesService();
  for (const { index, spec, point, screenStreamSeed } of points) {
    assert.deepEqual(point, design.points[index].point);
    assert.equal(screenStreamSeed, design.points[index].screenStreamSeed);
    assert.deepEqual(spec.seeds, design.replication.seeds);
    assert.notEqual(spec.id, design.points[index].studyId);
    const validation = await service.validate(spec);
    assert.ok(validation.valid, JSON.stringify(validation.errors));
    assert.deepEqual(validation.normalized.arms, spec.arms);
    for (const [mask, arm] of design.replication.arms.entries()) {
      const config = spec.arms[arm];
      assert.equal(config.mask, mask);
      assert.equal(config.reviewEffort, point.reviewPair.split("/")[Number(Boolean(mask & 2))]);
      assert.equal(config.delegation, mask & 1 ? point.delegation : "manual");
      assert.equal(config.verificationMinutes, Math.round(point.verificationMinutes));
    }
  }
});

test("a budget cut and dead process resume one run in plan order without replaying saved cells", async t => {
  const attempts = [];
  let stop = new AbortController();
  const service = fixture(t, (trial, signal) => {
    attempts.push(trial);
    if (attempts.length === 2) {
      t.mock.timers.tick(900000);
      assert.ok(signal.aborted);
      signal.throwIfAborted();
    }
    if (attempts.length >= 3) stop.abort();
  });
  await assert.rejects(service.adoptionMorris({ point: 1 }), /recover point 0/);
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: Date.now() });
  await assert.rejects(service.adoptionMorris({ point: 0 }), /Wall-clock budget/);
  t.mock.timers.reset();
  const [{ record }] = (await service.adoptionMorris({ records: true })).panels;
  assert.equal(record.state.status, "paused");
  assert.equal(record.checkpoints.size, 1);
  const id = record.manifest.runId;
  await assert.rejects(service.resume(id), /registered recovery/);
  await assert.rejects(service.retry(id), /registered recovery/);
  const resumed = await service.adoptionMorris({ point: 0, signal: stop.signal });
  assert.equal(resumed.points[0].runId, id);
  assert.equal(resumed.completedCells, 2);
  assert.deepEqual(attempts[1], attempts[2]);
  const file = join(record.runDir, "state.json");
  writeJsonAtomic(file, { ...readJsonFile(file), status: "running", pid: 2147483647, cancelRequested: false });
  stop = new AbortController();
  const recovered = await service.adoptionMorris({ point: 0, signal: stop.signal });
  assert.equal(recovered.points[0].runId, id);
  assert.equal(recovered.remainingCells, 1021);
  const diagnostic = await service.diagnose(id);
  assert.equal(diagnostic.morris.remainingCells, 1021);
  assert.equal(diagnostic.morris.incompletePoints.length, 32);
  assert.equal(diagnostic.morris.operation, "./repotown studies adoption-morris --point 0 --json");
  assert.equal(diagnostic.morris.sensitivity, undefined);
  assert.deepEqual(attempts.map(a => a.trialIndex), [0, 1, 1, 2]);
  assert.deepEqual(await service.adoptionMorris(), recovered);
});

test("failed cells keep their inputs, including after later successes, and merge by the planned index", async t => {
  const attempts = [];
  let stop = new AbortController();
  const service = fixture(t, trial => {
    attempts.push(trial);
    if (attempts.length === 1) throw new Error("injected failure");
    stop.abort();
  });
  const first = await service.adoptionMorris({ point: 0, signal: stop.signal });
  assert.equal(first.points[0].failedCells, 1);
  assert.equal(first.completedCells, 1);
  stop = new AbortController();
  await service.adoptionMorris({ point: 0, signal: stop.signal });
  const [{ record }] = (await service.adoptionMorris({ records: true })).panels;
  assert.deepEqual(attempts[0], attempts[2]);
  assert.deepEqual(record.trials.map(t => t.seed), [950101, 950102]);
  assert.equal(record.manifest.runId, first.points[0].runId);
});

test("rejects drift, duplicates, missing cells and mismatched checkpoints even with a valid payload digest", async t => {
  const stop = new AbortController();
  const service = fixture(t, () => stop.abort());
  await service.adoptionMorris({ point: 0, signal: stop.signal });
  const [{ record }] = (await service.adoptionMorris({ records: true })).panels;
  const file = join(record.runDir, "manifest.json");
  for (const change of [
    m => { m.environment.nodeVersion = "v26.15.2"; },
    m => { m.executionContract.runtimeSha256 = "0".repeat(64); },
    m => { m.trialsPlan[1].config.mask = 7; },
    m => { m.studyMetadata.metricDependencyGraphVersion++; },
  ]) {
    const modified = structuredClone(record.manifest);
    change(modified);
    writeJsonAtomic(file, modified);
    await assert.rejects(service.adoptionMorris({ point: 0 }), /incompatible/);
  }
  writeJsonAtomic(file, record.manifest);
  const cpFile = join(record.runDir, "checkpoints/trial-0000.json");
  const duplicate = join(record.runDir, "checkpoints/duplicate.json");
  copyFileSync(cpFile, duplicate);
  await assert.rejects(service.adoptionMorris(), /duplicate/);
  rmSync(duplicate);
  const cp = readJsonFile(cpFile);
  cp.trial.seed++;
  cp.sha256 = sha256Hex(cp.trial);
  writeJsonAtomic(cpFile, cp);
  await assert.rejects(service.adoptionMorris({ point: 0 }), /mismatched planned cell/);
  rmSync(cpFile);
  await assert.rejects(service.adoptionMorris(), /missing checkpoint/);
});
