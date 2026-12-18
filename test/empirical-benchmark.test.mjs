import assert from "node:assert/strict";
import { test } from "node:test";
import { partition, simulate } from "../scripts/empirical/benchmark.mjs";
import { collect } from "../scripts/empirical/collect.mjs";

const daily = Array(5).fill({ issues: 1, pulls: 0, merges: 0, backlog: 0 });
const train = { repo: "a/b", split: "training", start: "2026-11-02", end: "2026-11-07", daily };
const holdout = { repo: "a/c", split: "validation", start: "2026-11-09", end: "2026-11-14", daily };

test("reject repository or temporal leakage and unknown arrival counts before fitting", () => {
  const split = change => partition({ version: 1, windows: [train, { ...holdout, ...change }] });
  assert.deepEqual(split({}).training, [train]);
  assert.throws(() => split({ repo: "A/B" }), /separate/);
  assert.throws(() => split({ start: train.start, end: train.end }), /later/);
  assert.throws(() => split({ daily: Array(5).fill({ ...daily[0], pulls: null }) }), /Missing/);
});

test("public collection refuses private repositories or truncated searches", async () => {
  await assert.rejects(collect(1, async () => '{"visibility":"private"}'), /public/);
  await assert.rejects(collect(1, async args => args[1].startsWith("search/") ?
    '{"items":[],"total_count":101}' : '{"visibility":"public"}'), /Incomplete search/);
});

test("study observations count community and resident work but not carry-in PRs", () => {
  const sample = simulate("bench", { community: { issuesPerWeek: 12, pullsPerWeek: 14 }, reviewers: 4 });
  let backlog = 0, issues = 0, pulls = 0;
  for (const row of sample.daily) {
    issues += row.issues;
    pulls += row.pulls;
    backlog += row.pulls - row.merges;
    assert.equal(row.backlog, backlog);
  }
  assert.ok(issues && pulls && sample.latency.length);
  assert.equal(sample.collaboration.length, pulls);
  assert.equal(sample.contributions.reduce((n, x) => n + x, 0), issues + pulls);
});
