import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { campaignPortfolio } from "../src/engine/campaign-portfolio.js";
import { securityGovernor } from "../src/engine/ecosystem/security-governor.js";
import { traceProvenance } from "../src/engine/provenance.js";
import { createStudiesMcpServer } from "../src/mcp/server.mjs";
import { createStudiesService } from "../src/studies/api.mjs";

test("campaign expansion competes with remediation on the same runner and wallet", () => {
  function run(extra) {
    const campaigns = [...extra, "assessment", { model: "assurance", requires: ["assessment"] },
      { model: "remediation", requires: ["assurance"] }];
    const model = campaignPortfolio(7, { version: 1, campaigns, security: {}, budget: 180, policy: "equal",
      ownership: "CAO", hosted: 1, overlap: 100, telemetry: 90, lag: 1, repositories: 10, trace: 1,
      every: 168, concurrency: 24, specialists: 6 });
    for (let month = 0; month < 4; month++) model.step();
    const row = model.read();
    assert.ok(row.credits <= row.available);
    assert.equal(row.arrivals, row.securityDebt + row.unverified + row.verified);
    const { events } = model.inspect().security;
    const recovery = events.find(e => e.repo === "enterprise/r6" && e.type === "verified recovery");
    assert.ok(recovery);
    const path = traceProvenance(events, recovery.id);
    const repair = path.find(e => e.type === "remediation");
    const retest = path.find(e => e.type === "independent retest");
    assert.ok(repair && retest && repair.at < retest.at);
    assert.notEqual(repair.actor, retest.actor);
    return { row, repair: repair.at, recovery: recovery.at };
  }
  const baseline = run([]), expanded = run(["repo-assist", "dependabot", "optimization"]);
  assert.equal(expanded.row.arrivals, baseline.row.arrivals);
  assert.equal(expanded.row.available, baseline.row.available);
  assert.ok(expanded.row.runnerWait > baseline.row.runnerWait);
  assert.ok(expanded.repair > baseline.repair);
  assert.ok(expanded.recovery > baseline.recovery);
});

test("delayed telemetry changes shadow decisions without changing the daily plant trajectory", () => {
  function run(latency) {
    const model = securityGovernor(7, { shadow: 1, coverage: 100, sampling: 100, uncertainty: 0, latency });
    const truth = Array.from({ length: 56 }, () => {
      const { observation, estimate, exhaustion, ...physical } = model.advance();
      if (observation) assert.ok(observation.at <= physical.day - latency);
      return physical;
    });
    const proposals = model.decisions.filter(d => d.outcome === "allow").map(d => [d.day, d.key, d.value]);
    assert.ok(proposals.length);
    return { truth, proposals };
  }
  const early = run(1), late = run(5);
  assert.deepEqual(early.truth, late.truth);
  assert.notDeepEqual(early.proposals, late.proposals);
});

test("MCP resumes a budget-paused study and a separate CLI process reads the same ordered panel", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "repotown-panel-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const repoRoot = fileURLToPath(new URL("../", import.meta.url));
  const env = { REPOTOWN_STUDIES_DIR: cwd };
  const service = createStudiesService({ cwd, repoRoot, env });
  await assert.rejects(service.run("dummy", { seeds: [7, 19], jobs: 1, budget: { maxTrials: 1 } }),
    { code: "ERR_BUDGET" });
  const [{ runId }] = service.runs().runs;
  const before = await service.results(runId, { includeTrials: true });
  assert.equal(before.trials.length, 1);
  const mcp = createStudiesMcpServer({ cwd, repoRoot, env });
  await mcp.handleMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: {
    name: "study_resume", arguments: { runId, jobs: 2, budget: { maxTrials: 4 } },
  } }, message => {
    assert.equal(message.result.structuredContent.runId, runId);
    assert.equal(message.result.structuredContent.status, "completed");
  });
  const result = JSON.parse(execFileSync(process.execPath, [join(repoRoot, "src/cli/repotown.mjs"),
    "studies", "results", runId, "--include-trials", "--json"], { cwd, env, encoding: "utf8" }));
  assert.equal(result.runId, runId);
  assert.deepEqual(result.trials[0], before.trials[0]);
  assert.deepEqual(result.trials.map(row => [row.arm, row.seed]),
    result.armNames.flatMap(arm => [[arm, 7], [arm, 19]]));
  assert.equal(result.scientificOutcome.decision, "insufficient-evidence");
  assert.equal(service.events(runId, { limit: 100 }).events.filter(e => e.type === "trial.started").length, 4);
});
