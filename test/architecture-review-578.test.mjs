import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { resolveStudy } from "../public/studies.js";
import { campaignPortfolio } from "../src/engine/campaign-portfolio.js";
import { campaignSurgeTrial } from "../src/engine/enterprise-twin.js";
import { securityGovernor } from "../src/engine/ecosystem/security-governor.js";
import { traceProvenance } from "../src/engine/provenance.js";
import { compareStudyArms } from "../src/engine/study-semantics.js";
import { createStudiesMcpServer } from "../src/mcp/server.mjs";
import { createStudiesService } from "../src/studies/api.mjs";
import { buildMetricsMetadata, reduceStudyResults } from "../src/studies/semantics.mjs";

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

test("campaign surge replay is deterministic and exposes its factorial state", () => {
  function run(mask) {
    const trial = campaignSurgeTrial(7, { mask });
    for (let day = 0; day < 42; day++) trial.step();
    return trial.read();
  }
  const baseline = run(0);
  const replay = run(0);
  const combined = run(63);
  assert.deepEqual(replay, baseline);
  assert.partialDeepStrictEqual(baseline, { day: 42, factorQueueMode: 0 });
  assert.partialDeepStrictEqual(combined, { factorQueueMode: 1, factorAgentMode: 1 });
  assert.ok(combined.cancellations > baseline.cancellations);
  assert.ok("credits" in combined && typeof combined.credits === "number" && combined.credits >= 0);
  assert.ok(combined.reviewQueue >= 0);
  assert.ok(Number.isFinite(combined.teamInequality));
});

test("a complete tie arm cannot lend evidence to a selectively observed candidate", () => {
  const seeds = Array.from({ length: 10 }, (_, i) => i + 1);
  const armNames = ["reference", "candidate", "tie"];
  const metricsMeta = buildMetricsMetadata({ id: "dummy", metrics: ["reviewed"] });
  function compare(observed) {
    const trials = armNames.flatMap(arm => seeds.map(seed => ({
      arm, seed,
      state: arm !== "candidate" ? { reviewed: 1 } : seed <= observed ? { reviewed: 10 } : {},
    })));
    return reduceStudyResults({
      studyId: "dummy", templateId: "dummy", title: "Review capacity", executionStatus: "completed",
      question: "Does capacity improve reviews?", armNames, referenceArm: "reference", seeds, trials, metricsMeta,
    }).scientificOutcome;
  }
  for (const observed of [2, 4, 6]) {
    const outcome = compare(observed);
    assert.notEqual(outcome.decision, "supported");
    assert.equal(outcome.bestCandidateArm, null);
  }
  assert.equal(compare(10).bestCandidateArm, "candidate");
});

test("registered factorial metadata estimates paired main effects and two-factor interactions", () => {
  const seeds = [7, 19];
  const factors = [
    { id: "capacity", name: "Capacity", field: "capacity", low: "low", high: "high" },
    { id: "adaptation", name: "Adaptation", field: "adaptation", low: "fixed", high: "adaptive" },
  ];
  /** @type {[capacity: string, adaptation: string, arm: string, x: number, y: number][]} */
  const cells = [
    ["low", "fixed", "00", 0, 0],
    ["high", "fixed", "10", 1, 0],
    ["low", "adaptive", "01", 0, 1],
    ["high", "adaptive", "11", 1, 1],
  ];
  const trials = seeds.flatMap(seed => cells.map(([capacity, adaptation, arm, x, y]) => ({
    arm,
    seed,
    config: { capacity, adaptation },
    state: { outcome: seed + 3 * x + 2 * y + 4 * x * y },
  })));
  const result = reduceStudyResults({
    studyId: "factorial",
    templateId: "dummy",
    title: "Factorial test",
    question: "Test interactions",
    executionStatus: "completed",
    armNames: ["00", "01", "10", "11"],
    referenceArm: "00",
    seeds,
    metricsMeta: buildMetricsMetadata({ id: "dummy", metrics: ["outcome"] }),
    factorial: { factors, metrics: ["outcome"] },
    trials,
  });
  assert.equal(result.factorialEffects.status, "estimated");
  assert.equal(result.factorialEffects.mainEffects.find(effect => effect.factorId === "capacity").estimate, 5);
  assert.equal(result.factorialEffects.mainEffects.find(effect => effect.factorId === "adaptation").estimate, 4);
  assert.equal(result.factorialEffects.interactions[0].estimate, 4);
  assert.deepEqual(result.factorialEffects.interactions[0].ci95, [4, 4]);
  assert.equal(result.scientificOutcome.decision, "abstain");
});

test("surge recovery censoring is machine-readable and never treated as zero", () => {
  const [recovery] = buildMetricsMetadata({
    id: "enterprise-campaign-surge",
    metrics: ["recoveryDays"],
  });
  assert.equal(recovery.sentinel, -1);
  assert.equal(recovery.censoredWhenSentinel, true);
  const result = reduceStudyResults({
    studyId: "enterprise-campaign-surge",
    templateId: "enterprise-campaign-surge",
    title: "Enterprise Campaign Surge",
    question: "How fast is recovery?",
    executionStatus: "completed",
    armNames: ["reference", "candidate"],
    referenceArm: "reference",
    seeds: [7, 19],
    metricsMeta: [recovery],
    limitations: [{ id: "test", classification: "unidentifiable", quantity: "field validity", basis: "No empirical observations." }],
    trials: ["reference", "candidate"].flatMap(arm => [7, 19].map(seed => ({
      arm,
      seed,
      state: { recoveryDays: -1 },
    }))),
  });
  assert.equal(result.arms.reference.recoveryDays.censoredCount, 2);
  assert.equal(result.arms.reference.recoveryDays.mean, null);
  assert.equal(result.limitations[0].classification, "unidentifiable");
});

test("campaign value alone cannot establish support when alerts are missing or worse", async () => {
  const seeds = [1, 2, 3, 4, 5, 6];
  const armNames = ["Human", "Repo Assist"];
  const study = await resolveStudy({ id: "alert-panel", template: "campaign-portfolio", seeds, arms: armNames });
  const { entry, design } = study;
  const control = Object.fromEntries(entry.metrics.map(name => [name, 1]));
  for (const [alerts, expected] of [[null, "abstain"], [10, "inconclusive"], [1, "supported"]]) {
    const trials = armNames.flatMap(arm => seeds.map(seed => ({
      arm, seed, position: { step: design.steps },
      state: arm === "Human" ? control : { ...control, value: 10, alerts },
    })));
    const result = reduceStudyResults({
      studyId: study.spec.id, templateId: entry.id, title: entry.title, question: entry.question,
      executionStatus: "completed", armNames, referenceArm: "Human", seeds, trials,
      metricsMeta: buildMetricsMetadata(entry),
    });
    assert.equal(result.scientificOutcome.decision, expected);
    assert.equal(compareStudyArms(study, trials).decision.status, expected);
  }
});

test("MCP resumes a budget-paused study after stale accounting and CLI reads the same ordered panel", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "repotown-panel-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const repoRoot = fileURLToPath(new URL("../", import.meta.url));
  const env = { REPOTOWN_STUDIES_DIR: cwd };
  const service = createStudiesService({ cwd, repoRoot, env });
  await assert.rejects(service.run("dummy", { seeds: [7, 19], jobs: 2, budget: { researchBudget: 1 } }),
    { code: "ERR_BUDGET" });
  const [{ runId }] = service.runs().runs;
  const before = await service.results(runId, { includeTrials: true });
  assert.equal(before.trials.length, 1);

  // Simulate a crash after the first checkpoint but before its counters reached state.json.
  const path = join(cwd, "runs", runId, "state.json");
  const state = JSON.parse(await readFile(path, "utf8"));
  state.budget.consumed.trialsExecuted = 0;
  state.budget.consumed.stepIterations = 0;
  await writeFile(path, JSON.stringify(state));
  const recovered = createStudiesService({ cwd, repoRoot, env });
  await assert.rejects(recovered.resume(runId, { jobs: 2 }), { code: "ERR_BUDGET" });
  const { budget, progress } = recovered.status(runId);
  assert.equal(progress.completedTrials, 1);
  assert.equal(budget.consumed.trialsExecuted, 1);
  assert.equal(budget.consumed.stepIterations, before.trials[0].position.step);

  const mcp = createStudiesMcpServer({ cwd, repoRoot, env });
  await mcp.handleMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: {
    name: "study_resume", arguments: { runId, jobs: 2, budget: { researchBudget: 4 } },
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
