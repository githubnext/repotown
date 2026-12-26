import assert from "node:assert/strict";
import { test } from "node:test";
import { design, optimize } from "../public/optimization.js";
import { benchmarkGrader, benchmarks } from "../public/optimization-benchmarks.js";
import { action } from "../public/optimization-robust.js";
import { run } from "../scripts/study.mjs";
import { replayCase } from "../scripts/optimize.mjs";
import { bootstrap, mean, sum } from "../src/engine/experiment-statistics.js";
import director from "../spec/empirical/optimization/v1/robust-director.json" with { type: "json" };
import rollout from "../spec/empirical/optimization/v1/robust-rollout.json" with { type: "json" };

for (const [name, archive] of Object.entries({ director, rollout })) {
  test(`v1 ${name}: refit from archived observations and replay a real matched pair`, async () => {
    const spec = benchmarks.get(`robust-${name}`);
    assert.deepEqual(spec, archive.spec);
    let cursor = 0;
    const result = await optimize(spec, (parameters, cell) => {
      const { id, metrics, ...observed } = archive.trials[cursor++];
      assert.deepEqual(observed, cell);
      assert.deepEqual(archive.vectors[id].parameters, parameters);
      return metrics;
    }, { source: archive.source, jobs: 3 });
    assert.deepEqual(result, archive);
    const index = archive.trials.findIndex(t => t.split === "heldOut" && t.id === 1);
    await replayCase(archive, index, benchmarkGrader(run));
    await assert.rejects(replayCase(archive, index, () => ({})), /diverged/);
  });
}

test("historical audit: the frozen deployment strategies still lose on the published Phase 6 panel", async () => {
  const original = benchmarks.get("rollout"), grade = benchmarkGrader(run);
  const { spec, proposal: { frozen }, vectors } = rollout;
  const gains = Object.keys(frozen).map(() => []);
  for (const cell of design(original).cells.heldOut) {
    const scores = new Map();
    const ids = Object.values(frozen).map(policy => action(policy, spec.robust.context[cell.scenario]));
    for (const id of new Set([0, ...ids])) {
      const metrics = await grade(vectors[id].parameters, cell, original);
      scores.set(id, sum(original.objectives.map(o => (o.direction === "min" ? -1 : 1) * o.weight * metrics[o.metric])));
    }
    ids.forEach((id, i) => (gains[i][cell.replicate] ??= []).push(scores.get(id) - scores.get(0)));
  }
  for (const rows of gains) {
    const blocks = rows.map(mean);
    const bounds = bootstrap(blocks, JSON.stringify([original.seeds.analysis, "heldOut"]), original.draws);
    assert.deepEqual([mean(blocks), ...bounds].map(n => n.toFixed(3)), ["-1.097", "-1.304", "-0.904"]);
  }
});
