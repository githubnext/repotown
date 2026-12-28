import assert from "node:assert/strict";
import test from "node:test";
import { advance } from "../public/cracktro/studies/study.js";
import { resolveStudy } from "../public/studies.js";
import { gradeResilience } from "../scripts/community-resilience.mjs";
import { runTrials } from "../scripts/study.mjs";

test("Growth bounds worker requests and observes the exact cutoff after a partial batch", async () => {
  const { runs: [trial] } = await resolveStudy({ id: "growth", template: "community-resilience",
    seeds: [101], arms: ["Growth"], steps: 19 });
  let step = 0;
  const sim = {
    runId: "growth", position: { step: 0 },
    async step(count) {
      assert.ok(count > 0 && count <= 2);
      step += count;
      return { position: { step } };
    },
    subscribe(emit) {
      emit({ runId: this.runId, position: { step } });
      return () => {};
    },
  };
  const snapshot = await advance(sim, trial.steps, trial.batchSteps);
  assert.equal(snapshot.position.step, 19);
});

test("matched workers replay paid mentoring, departures and paired intervals in seed order", async () => {
  const { design, url } = await resolveStudy({ id: "resilience-test", template: "community-resilience",
    seeds: [101, 102], arms: ["Delivery", "Mentoring", "Expert", "Departure"], steps: 16 });
  const rows = await runTrials(design, url, 2);
  assert.deepEqual(await runTrials(design, url, 1), rows);
  const results = gradeResilience(rows, design);
  assert.deepEqual(gradeResilience(rows.toReversed(), design), results);
  assert.ok(results.contrasts.Mentoring.differences.invested.ci95[0] > 0);
  assert.ok(results.contrasts.Departure.differences.churn.ci95[0] > 0);
  assert.equal(results.contrasts.Departure.differences.early.mean, 0);
  assert.throws(() => gradeResilience(rows.slice(1), design), /Missing trial/);
  assert.throws(() => gradeResilience([...rows, rows[0]], design), /Duplicate trial/);
  rows.at(-1).state.demand++;
  assert.throws(() => gradeResilience(rows, design), /Unmatched arrivals/);
});
