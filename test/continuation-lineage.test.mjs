import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createGameplay, restoreGameplay } from "../src/engine/gameplay.js";
import { compareStudyArms, summarizeStudyRun } from "../src/engine/study-semantics.js";
import { createStudiesService } from "../src/studies/api.mjs";
import { buildMetricsMetadata, extractMetricSeries, reduceStudyResults } from "../src/studies/semantics.mjs";

const seeds = [7, 19, 41, 73];
const arms = ["Single", "Staffing"];
const entry = { id: "deterministic-continuation", metrics: ["product"] };
const study = { entry, design: { arms: { Single: {}, Staffing: {} }, seeds, steps: 1 } };
const metricsMeta = buildMetricsMetadata(entry);

function parentFor(seed) {
  const model = createGameplay(seed);
  for (let week = 0; week < 4; week++) model.advance();
  return JSON.parse(JSON.stringify(model.checkpoint()));
}

function trials() {
  return seeds.flatMap(seed => {
    const parent = parentFor(seed);
    const child = restoreGameplay(parent, { task: "notes", action: "hire" }).checkpoint();
    assert.equal(child.parent, parent.id);
    return arms.map((arm, i) => ({ seed, arm, position: { step: 1 }, state: {
      product: seed + i, evidence: JSON.stringify({ parent: i ? child.parent : parent.id }),
    } }));
  });
}

function host(rows) {
  return reduceStudyResults({ studyId: entry.id, templateId: entry.id, title: "Continuation",
    question: "Compare branches", executionStatus: "completed", armNames: arms, seeds,
    referenceArm: "Single", metricsMeta, trials: rows });
}

test("continuation statistics pair real shared parents within seeds without pooling branches", () => {
  const rows = trials();
  const browser = compareStudyArms(study, rows);
  const reduced = host(rows);
  assert.equal(browser.comparisons[0].metrics[0].nPaired, seeds.length);
  assert.equal(reduced.comparisons[0].metrics.product.nPairs, seeds.length);
  assert.equal(reduced.arms.Single.product.count, seeds.length);
  assert.equal(reduced.arms.Staffing.product.count, seeds.length);
});

test("continuation statistics reject repeated or inconsistent prefix identities", () => {
  const original = trials();
  for (const corrupt of [
    rows => { rows[2].state.evidence = rows[0].state.evidence; },
    rows => { rows[1].state.evidence = rows[2].state.evidence; },
    rows => { rows.push(structuredClone(rows[0])); },
  ]) {
    const rows = structuredClone(original);
    corrupt(rows);
    assert.throws(() => host(rows), /Invalid replication/);
    assert.throws(() => compareStudyArms(study, rows), /Invalid replication/);
    assert.throws(() => summarizeStudyRun(study, rows, { allowPartial: true }), /Invalid replication/);
  }
  const sameArm = structuredClone(original.filter(row => row.arm === "Single"));
  sameArm[1].state.evidence = sameArm[0].state.evidence;
  assert.throws(() => extractMetricSeries(entry, sameArm, metricsMeta[0]), /common-prefix/);
});

test("missing or malformed continuation ancestry is unknown, not independent", () => {
  const rows = trials();
  const invalidParents = [null, 7, "town/1:01234567", "workshop/1:0123456", "workshop/1:01234567-extra"];
  for (const evidence of [undefined, "{", "{}", ...invalidParents.map(parent => JSON.stringify({ parent }))]) {
    rows[0].state.evidence = evidence;
    assert.throws(() => host(rows), /Unknown continuation replication lineage/);
    assert.throws(() => compareStudyArms(study, rows), /Unknown continuation replication lineage/);
  }
});

test("cross-run Studies comparison checks parent identity before pairing", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "continuation-lineage-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const service = mode => createStudiesService({ cwd, trialRunner: async item => {
    const seed = Number(item.seed);
    const parentSeed = mode === "different" && seed === 19 ? 999 : mode === "reused" && seed === 41 ? 7 : seed;
    return { arm: item.arm, seed: item.seed, config: item.config, position: { step: item.steps, time: item.steps },
      state: { comparisons: 8, bytes: 100, residual: 0, duplicates: 0, product: item.seed, cash: item.seed,
        evidence: JSON.stringify({ parent: parentFor(parentSeed).id }) } };
  } });
  const original = service("matched"), altered = service("different"), reused = service("reused");
  const options = { arms: ["Single", "Staffing"], seeds: [7, 19], jobs: 1 };
  const first = await original.run("deterministic-continuation", options);
  const matched = await original.run("deterministic-continuation", options);
  const different = await altered.run("deterministic-continuation", options);
  const otherSeeds = await reused.run("deterministic-continuation", { ...options, seeds: [41, 73] });
  const paired = await original.compare(first.runId, matched.runId, { armA: "Single", armB: "Staffing" });
  assert.equal(paired.comparisons[0].metrics.product.nPairs, 2);
  const sameArm = await original.compare(first.runId, matched.runId, { armA: "Single", armB: "Single" });
  assert.equal(sameArm.comparisons[0].metrics.product.nPairs, 2);
  await assert.rejects(() => original.compare(first.runId, different.runId), /unmatched continuation parents/);
  await assert.rejects(() => original.compare(first.runId, otherSeeds.runId), /common-prefix branches assigned to different seeds/);
});
