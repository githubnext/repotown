import assert from "node:assert/strict";
import test from "node:test";
import { createGameplay, restoreGameplay } from "../src/engine/gameplay.js";
import { compareStudyArms, summarizeStudyRun } from "../src/engine/study-semantics.js";
import { buildMetricsMetadata, extractMetricSeries, reduceStudyResults } from "../src/studies/semantics.mjs";

const seeds = [7, 19, 41, 73];
const arms = ["Single", "Staffing"];
const entry = { id: "deterministic-continuation", metrics: ["product"] };
const study = { entry, design: { arms: { Single: {}, Staffing: {} }, seeds, steps: 1 } };
const metricsMeta = buildMetricsMetadata(entry);

function trials() {
  return seeds.flatMap(seed => {
    const model = createGameplay(seed);
    for (let week = 0; week < 4; week++) model.advance();
    const parent = model.checkpoint();
    const child = restoreGameplay(parent, { task: "notes", action: "hire" }).checkpoint();
    assert.equal(child.parent, parent.id);
    return arms.map((arm, i) => ({ seed, arm, position: { step: 1 }, state: {
      product: seed + i, evidence: JSON.stringify({ parent: parent.id }),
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
  for (const evidence of [undefined, "{", "{}", JSON.stringify({ parent: null })]) {
    const rows = trials();
    rows[0].state.evidence = evidence;
    assert.throws(() => host(rows), /Unknown continuation replication lineage/);
    assert.throws(() => compareStudyArms(study, rows), /Unknown continuation replication lineage/);
  }
});
