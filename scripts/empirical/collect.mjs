import assert from "node:assert/strict";
import { ghRunner } from "../../src/server/real.mjs";
import { replayReads } from "../replay-github.mjs";
import { observe } from "./observations.mjs";

// Fixed public allowlist. Never persist API responses, account keys or free text.
const groups = [
  ["training", "2026-11-02", ["expressjs/express", "cli/cli"]],
  ["validation", "2026-11-09", ["sindresorhus/got", "actions/runner-images", "dependabot/dependabot-core"]],
];
const date = (start, days) => new Date(Date.parse(start) + days * 86400000).toISOString().slice(0, 10);

export async function collect(limit, run = ghRunner(), full = false) {
  assert(Number.isSafeInteger(limit) && limit >= 0 && limit <= 100, "Expected 0..100 details per window");
  const read = replayReads(run, console.warn);
  const get = async path => JSON.parse(await read(["api", path]));
  const windows = [];
  for (const [split, start, repos] of groups) for (const repo of repos) {
    const base = `repos/${repo}`, range = `${start}..${date(start, 4)}`, end = date(start, 5);
    assert.equal((await get(base)).visibility, "public");
    async function search(kind) {
      // Search has its own smaller quota, separate from replay's core reserve.
      const path = `search/issues?q=repo:${repo}+is:${kind}+created:${range}&sort=created&order=asc&per_page=100`;
      const data = JSON.parse(await run(["api", path]));
      assert(!data.incomplete_results && data.total_count === data.items.length && data.total_count <= 100,
        "Incomplete search; narrow the window");
      return data.items;
    }
    const issues = await search("issue"), pulls = await search("pr");
    const n = Math.min(limit, pulls.length);
    for (const pull of pulls) pull.merged_at = pull.pull_request.merged_at;
    for (let i = 0; i < n; i++) {
      const pull = pulls[Math.floor((i + .5) * pulls.length / n)];
      const path = `${base}/pulls/${pull.number}`;
      const detail = await get(path);
      const reviews = await get(`${path}/reviews?per_page=100`);
      Object.assign(pull, detail);
      if (reviews.length < 100) pull.reviews = reviews;
    }
    const actions = await get(`${base}/actions/runs?created=${range}&per_page=100`);
    const sample = observe({ start, end, issues, pulls, runs: actions.workflow_runs });
    windows.push({ repo, split, start, end, details: n, totalRuns: actions.total_count,
      daily: sample.daily, latency: sample.latency, contributions: sample.contributions,
      collaboration: sample.collaboration, activity: sample.activity, coverage: sample.coverage,
      correlations: sample.correlations, mergeProbability: sample.mergeProbability, resolved: sample.resolved,
      ciFailureRate: sample.ci.failureRate, decidedRuns: sample.ci.decided, ...(full && sample) });
  }
  return { version: 1, source: "GitHub REST public search, pull details, reviews and Actions runs",
    collected: new Date().toISOString().slice(0, 10), limit, windows };
}

if (import.meta.main) console.log(JSON.stringify(await collect(Number(process.argv[2] ?? 5), ghRunner(),
  process.argv.includes("--full")), null, 2));
