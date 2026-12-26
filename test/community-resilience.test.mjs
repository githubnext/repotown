import assert from "node:assert/strict";
import test from "node:test";
import { resolveStudy } from "../public/studies.js";
import { gradeResilience } from "../scripts/community-resilience.mjs";
import { runTrials } from "../scripts/study.mjs";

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
