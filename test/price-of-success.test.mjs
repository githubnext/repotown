import assert from "node:assert/strict";
import test from "node:test";
import { resolveStudy } from "../public/studies.js";
import { analyzeSuccess, pagingPanel } from "../scripts/price-of-success.mjs";
import { runTrials } from "../scripts/study.mjs";

test("Price of Success matches the roadmap, not user demand, across worker counts", async () => {
  const { design, url } = await resolveStudy({ id: "primary", template: "price-of-success",
    seeds: [101, 102], arms: ["Viral", "Growth", "External"], steps: 5 });
  const rows = await runTrials(design, url, 2);
  assert.deepEqual(await runTrials(design, url, 1), rows);
  const results = analyzeSuccess(rows, design);
  assert.deepEqual(analyzeSuccess(rows.toReversed(), design), results);
  const growth = results.contrasts.find(c => c.arm === "Viral");
  assert.ok(growth.differences.acquired.ci95[0] > 0);
  const external = rows.filter(row => row.arm === "External");
  assert.ok(external.every(row => row.state.reports === 0));
  assert.ok(external.some(row => row.state.incomingIssues > 0));
  for (const { state } of rows) {
    const cohorts = JSON.parse(state.cohorts);
    assert.ok(new Set(cohorts.map(g => g.intensity)).size > 1);
    assert.equal(cohorts.reduce((n, g) => n + g.active, 0), state.active);
    assert.equal(state.active, 500 + state.activated + state.reactivated - state.churned);
  }
  assert.throws(() => analyzeSuccess(rows.slice(1), design), /Missing trial/);
  assert.throws(() => analyzeSuccess([...rows, rows[0]], design), /Duplicate trial/);
  rows[0].position.step--;
  assert.throws(() => analyzeSuccess(rows, design), /Wrong cutoff/);
  rows[0].position.step++;
  rows[0].state.roadmap = rows[0].state.roadmap.replace(/"[a-z]+"/, '"different"');
  assert.throws(() => analyzeSuccess(rows, design), /Unmatched roadmap/);
});

test("documentation and recovery spend time, without altering the pre-intervention trajectory", async () => {
  const { design, url } = await resolveStudy({ id: "timing", template: "price-of-success",
    seeds: [101], arms: ["Docs", "Features", "Recovery", "Decline"], steps: 10 });
  const rows = await runTrials(design, url, 2);
  const [docs, features, recovery, decline] = rows.map(row => row.state);
  assert.ok(docs.invested > features.invested);
  assert.deepEqual(JSON.parse(recovery.history).slice(0, 7), JSON.parse(decline.history).slice(0, 7));
  assert.ok(recovery.invested > decline.invested);
  assert.equal(analyzeSuccess(rows, design).contrasts[0].differences.invested.ci95, null);
});

test("a paging contrast pairs incident hours and unfinished incidents on the same storm", async () => {
  const { url } = await resolveStudy("price-of-success");
  const panel = { ...pagingPanel(), seeds: [101], steps: 7 };
  const rows = await runTrials(panel, url, 1);
  const { contrasts: [{ differences }] } = analyzeSuccess(rows, panel);
  assert.ok(rows[0].state.recoveryHours > 0);
  for (const key of ["recoveryHours", "unresolved"])
    assert.equal(differences[key].delta, rows[1].state[key] - rows[0].state[key]);
});
