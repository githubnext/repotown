import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { offlineActionsWorkload } from "../public/cracktro/studies/actions-offline.js";
import { validateWorkloadRecord } from "../public/cracktro/studies/offline-workload.js";
import { runTrials } from "../scripts/study.mjs";
import { createWorkloadStudy } from "../src/studies/workload.mjs";
import { validateAndResolveStudy } from "../src/studies/definitions.mjs";
import { buildMetricsMetadata, compareMetricSeries } from "../src/studies/semantics.mjs";
import { createRunsStore, executeTrialInWorker } from "../src/studies/store.mjs";
import { catalog, dashboard, resolveStudy } from "../public/studies.js";

const revision = "4a2f286e8fe306aa959054086a99cd3d52702c9a";
const from = "2026-12-29T15:32:00Z";
const timestamp = seconds => new Date(Date.parse(from) + seconds * 1000).toISOString();
const jsonl = records => records.map(record => JSON.stringify(record)).join("\n") + "\n";

function attempt({ run = 6, seed = 42, repository = "synthetic/repo", at = 0, attempt = 1, safe = 20 } = {}) {
  /** @type {Array<[string, string[], number]>} */
  const topology = [
    ["setup", [], 2], ["agent", ["setup"], 10], ["detection", ["agent"], 1],
    ["safe_outputs", ["detection"], safe], ["evals", ["detection"], 3],
    ["push_evals_state", ["evals"], 1], ["conclusion", ["safe_outputs", "push_evals_state"], 1],
    ["cleanup", ["conclusion"], 1],
  ];
  return {
    schema: "gh-cao-offline-workload", schema_version: 1,
    generator: "github-history-simulator", generator_version: "2",
    scenario: "synthetic-test", scenario_seed: seed, as_of: "2026-12-29T20:00:00Z",
    repository, run_id: run, attempt, attempt_id: run * 10 + attempt,
    created_at: timestamp(at), run_started_at: timestamp(at), run_completed_at: timestamp(at + 100),
    status: "completed", conclusion: "success", agent_start_status: "started", failure_stage: null,
    request_count: 7, inference_time_ms: 999999, ai_credits: 3.125,
    usage: { present: true, github_api_calls: 0 },
    jobs: topology.map(([name, dependencies, duration], index) => ({
      id: index + 1, name, dependencies, dependency_ids: dependencies.map(dep => topology.findIndex(row => row[0] === dep) + 1),
      created_at: timestamp(at), started_at: timestamp(at + 50), completed_at: timestamp(at + 100),
      queue_ms: 999999, pickup_ms: 888888, duration_ms: duration * 1000,
    })),
  };
}

function specFor(records, options = {}) {
  return createWorkloadStudy({ id: "cao-offline-test",
    sources: [{ jsonl: jsonl(records), sourceRevision: revision }],
    capacities: [2], horizonSeconds: 15, filters: { from }, ...options });
}

function replay(spec, arm = Object.keys(spec.arms)[0], seed = spec.seeds[0]) {
  const workload = offlineActionsWorkload(spec.arms[arm], seed);
  workload.advance();
  return workload.observe();
}

test("offline importer validates schema and generator independently, ignoring unknown fields", () => {
  const record = attempt();
  /** @type {Array<[string, string | number, RegExp]>} */
  const incompatible = [
    ["schema", "other", /schema/], ["schema_version", 2, /schema/],
    ["generator", "enterprise-wasm", /generator/], ["generator_version", "1", /generator/],
    ["generator_version", 2, /generator/],
  ];
  for (const [field, value, error] of incompatible)
    assert.throws(() => specFor([{ ...record, [field]: value }]), error);
  assert.deepEqual(validateWorkloadRecord({ ...record, future_field: { anything: true } }), record);
  assert.throws(() => createWorkloadStudy({ sources: [] }), /study id/);
  assert.throws(() => specFor([record], { sources: [{ jsonl: jsonl([record]), sourceRevision: "main" }] }), /sourceRevision/);
  assert.throws(() => specFor([record], { capacities: [0] }), /capacities/);
  assert.throws(() => specFor([record], { horizonSeconds: 0 }), /horizon/);
});

test("offline importer preserves per-attempt provenance, exclusions and cancelled retry missingness", () => {
  const success = attempt();
  const cancelled = { ...attempt({ attempt: 2 }), conclusion: "cancelled",
    agent_start_status: "cancelled_before_agent", failure_stage: "cancelled",
    request_count: 0, inference_time_ms: 0, ai_credits: 0,
    usage: { present: false, github_api_calls: null, missing_reason: "cancelled_before_agent" }, jobs: [] };
  const setup = { ...attempt({ run: 7 }), conclusion: "failure", agent_start_status: "setup_failure", failure_stage: "setup" };
  const failed = { ...attempt({ run: 8 }), conclusion: "failure", failure_stage: "agent" };
  const pending = { ...attempt({ run: 9 }), conclusion: null, status: "in_progress" };
  const skipped = { ...attempt({ run: 10 }), conclusion: "skipped" };
  const single = attempt({ run: 11 });
  single.jobs = [{ ...single.jobs[1], dependencies: [], dependency_ids: [] }];
  const outside = attempt({ run: 12, at: 60 });
  const raw = jsonl([success, cancelled, setup, failed, pending, skipped, single, outside]);
  const scenario = { name: success.scenario, seed: 42, repositories: 6, history: { as_of: success.as_of, days: 1, runs_per_day: 120 } };
  const spec = specFor([], { sources: [{ jsonl: raw, sourceRevision: revision, scenario }],
    filters: { from, until: timestamp(60) } });
  const { provenance, records } = JSON.parse(Object.values(spec.arms)[0].workload).sources[0];
  assert.equal(provenance.digest, createHash("sha256").update(raw).digest("hex"));
  assert.equal(provenance.sourceRevision, revision);
  assert.deepEqual(provenance.scenario, scenario);
  assert.equal(provenance.scenarioCompleteness, "supplied");
  assert.equal(provenance.inputAttempts, 8);
  assert.equal(provenance.selectedAttempts, 1);
  assert.deepEqual(provenance.exclusionCounts, { cancelled_before_agent: 1, setup_failure: 1, agent_failure: 1,
    no_conclusion: 1, skipped: 1, single_job: 1, outside_window: 1 });
  assert.deepEqual(provenance.exclusions[0].usage, cancelled.usage);
  assert.equal(provenance.exclusions[0].ai_credits, 0);
  assert.deepEqual(records, [success]);
  assert.throws(() => specFor([success, success]), /Duplicate attempt/);
  assert.throws(() => specFor([{ ...cancelled, ai_credits: null }, success]), /zero attempt costs/);
  assert.equal(replay(specFor([single], { filters: { multiJobOnly: false } })).success, 1);
});

test("offline importer rejects malformed dependencies, cycles, nullable costs and inconsistent job IDs", () => {
  for (const mutate of [
    record => { record.jobs[0].duration_ms = -1; },
    record => { record.jobs[1].dependencies = ["absent"]; },
    record => { record.jobs[1].dependency_ids = [99]; },
    record => { record.jobs[0].dependencies = ["agent"]; record.jobs[0].dependency_ids = [2]; },
    record => { record.jobs[0].id = 2; },
    record => { record.jobs[0].pickup_ms = null; },
    record => { delete record.ai_credits; },
    record => { record.created_at = "yesterday"; },
    record => { record.created_at = "2026-02-30T00:00:00Z"; },
    record => { record.created_at = "2026-12-29T24:00:00Z"; },
    record => { record.usage = { present: false, github_api_calls: 0 }; },
  ]) {
    const record = attempt();
    mutate(record);
    assert.throws(() => specFor([record]));
  }
  const unsafe = attempt();
  unsafe.jobs.find(job => job.name === "conclusion").dependencies = ["push_evals_state"];
  unsafe.jobs.find(job => job.name === "conclusion").dependency_ids = [6];
  assert.throws(() => specFor([unsafe]), /both safe_outputs and push_evals_state/);
  const zero = attempt({ run: 20 });
  zero.jobs[0].duration_ms = 0;
  const state = replay(specFor([attempt(), zero]));
  assert.equal(JSON.parse(state.replay).provenance.exclusionCounts.unsupported_zero_service, 1);
  assert.throws(() => specFor([zero]), /unsupported_zero_service/);
});

test("actual scheduler waits for both run 6 branches and conserves service and attempt credits", () => {
  const spec = specFor([attempt()]);
  const state = replay(spec);
  const details = JSON.parse(state.replay);
  const jobs = Object.fromEntries(details.attempts[0].jobs.map(job => [job.id, job]));
  assert.equal(jobs.safe_outputs.endedAt, 33);
  assert.equal(jobs.push_evals_state.endedAt, 17);
  assert.equal(jobs.conclusion.startedAt, 33);
  assert.equal(state.workflowElapsed, 35);
  assert.equal(state.p95, 0);
  assert.equal(state.agentStartDelay, 2);
  assert.equal(details.attempts[0].workflowStartedAt, 0);
  assert.equal(details.attempts[0].agentStartedAt, 2);
  assert.equal(state.runnerSeconds, 39);
  assert.equal(state.inference, 3.125);
  assert.equal(state.backlog, 1);
  assert.deepEqual(details.attempts[0].identity, ["synthetic/repo", 6, 1]);
  assert.deepEqual(replay(spec), state);
});

test("identities, simultaneous waves, cutoff, zero waits and post-cutoff completions survive replay", () => {
  const records = [attempt({ run: 2, at: 10 }), attempt({ run: 1 }), attempt({ run: 1, repository: "synthetic/other" }),
    attempt({ run: 1, attempt: 2, at: 10 })];
  const state = replay(specFor(records, { capacities: [1], horizonSeconds: 5 }));
  const details = JSON.parse(state.replay);
  assert.equal(state.backlog, 2); // Later arrivals are not outstanding yet.
  assert.equal(state.success, 4);
  assert.equal(state.runnerSeconds, 4 * 39);
  assert.equal(state.inference, 4 * 3.125);
  assert.equal(new Set(details.attempts.map(row => JSON.stringify(row.identity))).size, 4);
  assert.ok(details.attempts.every(row => row.endedAt > 5));
  const waits = details.attempts.flatMap(row => row.jobs.map(job => job.startedAt - job.eligibleAt)).sort((a, b) => a - b);
  const elapsed = details.attempts.map(row => row.endedAt - row.createdAt).sort((a, b) => a - b);
  assert.ok(waits.includes(0));
  assert.equal(state.p95, waits[Math.ceil(.95 * waits.length) - 1]);
  assert.equal(state.workflowElapsed, elapsed[Math.ceil(.95 * elapsed.length) - 1]);
});

test("missing attempt credits remain missing; single-agent baseline is explicitly opt-in", () => {
  const record = { ...attempt(), ai_credits: null, request_count: null, inference_time_ms: null,
    usage: { present: false, github_api_calls: null, missing_reason: "session_not_modeled" } };
  const state = replay(specFor([record]));
  assert.equal(state.inference, undefined);
  assert.equal(state.knownCredits, 0);
  assert.equal(state.missingCreditAttempts, 1);
  assert.equal(JSON.parse(state.replay).attempts[0].aiCredits, null);
  assert.equal(Object.keys(specFor([attempt()]).arms).length, 2);
  const spec = specFor([attempt()], { includeBaseline: true });
  const baseline = replay(spec, "Agent only / github / 2");
  assert.equal(baseline.runnerSeconds, 10);
  assert.equal(baseline.inference, 3.125);
  assert.equal(JSON.parse(baseline.replay).topology, "agent-only");
  const edited = specFor([attempt()]);
  const config = Object.values(edited.arms)[0];
  const payload = JSON.parse(config.workload);
  payload.sources[0].records[0].conclusion = "failure";
  config.workload = JSON.stringify(payload);
  assert.throws(() => replay(edited), /Unsupported/);
});

test("the Actions capacity dashboard summarizes the registered synthetic recipe without replay measurements", async () => {
  const study = await resolveStudy({ id: "sample", template: "actions-capacity", seeds: [41] });
  const rows = await runTrials(study.design, study.url, 2);
  const summary = dashboard(study, rows);
  assert.deepEqual(summary.map(row => row.arm), ["Two runners", "Four runners"]);
  for (const [index, row] of rows.entries()) {
    const metrics = study.entry.metrics;
    const lastSynthetic = metrics.indexOf("violations") + 1;
    assert.deepEqual(summary[index].observations.slice(0, lastSynthetic),
      metrics.slice(0, lastSynthetic).map(metric => [row.state[metric]]));
    assert.deepEqual(summary[index].observations.slice(lastSynthetic), [[], [], [], [], []]);
  }
  delete rows[0].state.cancellations;
  assert.throws(() => dashboard(study, rows), /Missing numeric observation: cancellations/);
});

test("the Actions capacity dashboard keeps replay observations and does not total unknown credits", async () => {
  const { id, template, steps, seeds, arms } = specFor([], { sources: [
    { jsonl: jsonl([attempt({ seed: 41 })]), sourceRevision: revision },
    { jsonl: jsonl([{ ...attempt(), ai_credits: null }, attempt({ run: 7, at: 60 })]), sourceRevision: revision },
  ] });
  const study = await resolveStudy({ id, template, steps, seeds, arms });
  const rows = await runTrials(study.design, study.url, 2);
  for (const { observations } of dashboard(study, rows)) {
    const values = metric => observations[study.entry.metrics.indexOf(metric)];
    assert.deepEqual(values("p95"), [0, 0]);
    assert.deepEqual(values("workflowElapsed"), [35, 35]);
    assert.deepEqual(values("agentStartDelay"), [2, 2]);
    assert.deepEqual(values("runnerSeconds"), [39, 78]);
    assert.deepEqual(values("inference"), [3.125]);
    assert.deepEqual(values("knownCredits"), [3.125, 3.125]);
    assert.deepEqual(values("missingCreditAttempts"), [0, 1]);
    for (const metric of ["cancellations", "wasted", "cost", "utilization", "violations"])
      assert.deepEqual(values(metric), []);
  }
  const missingElapsed = structuredClone(rows);
  delete missingElapsed[0].state.workflowElapsed;
  assert.throws(() => dashboard(study, missingElapsed), /Missing numeric observation: workflowElapsed/);
  delete rows[0].state.inference;
  assert.throws(() => dashboard(study, rows), /Missing numeric observation: inference/);
});

test("imported variants use normal Studies planning/worker execution and paired uncertainty intervals", async () => {
  const seeds = [7, 19, 41, 73];
  const spec = specFor([], { capacities: [2],
    sources: seeds.map(seed => ({ jsonl: jsonl([attempt({ seed, safe: seed })]), sourceRevision: revision })) });
  const check = await validateAndResolveStudy(spec, { repoRoot: fileURLToPath(new URL("../", import.meta.url)) });
  assert.deepEqual(check.errors, []);
  assert.equal(check.valid, true);
  assert.equal(check.resolved.trialsPlan.length, 8);
  const trial = await executeTrialInWorker(check.resolved.trialsPlan[0]);
  assert.equal(trial.position.step, 1);
  assert.equal(trial.state.runnerSeconds, 26);
  assert.equal(trial.state.inference, 3.125);
  const missingSpec = specFor([{ ...attempt(), ai_credits: null }]);
  const missingCheck = await validateAndResolveStudy(missingSpec);
  const missingTrial = await executeTrialInWorker(missingCheck.resolved.trialsPlan[0]);
  assert.equal(missingTrial.state.inference, undefined);
  assert.equal(missingTrial.state.missingCreditAttempts, 1);
  const metadata = buildMetricsMetadata(catalog.get("actions-capacity"));
  for (const name of ["p95", "workflowElapsed", "agentStartDelay", "runnerSeconds"]) {
    const meta = metadata.find(item => item.name === name);
    assert.equal(meta.unit, "seconds");
    const ref = new Map(), cand = new Map();
    for (const seed of seeds) {
      ref.set(String(seed), replay(spec, "Chains / github / 2", seed)[name]);
      cand.set(String(seed), replay(spec, "Chains / fifo / 2", seed)[name]);
    }
    const comparison = compareMetricSeries(ref, cand, meta);
    assert.equal(comparison.paired, true);
    assert.equal(comparison.nPairs, 4);
    assert.ok(Array.isArray(comparison.ci95));
    assert.deepEqual(comparison.ci95, [0, 0]); // One isolated chain cannot identify a queue policy advantage.
  }
});

test("offline workload trials persist source provenance and paired results in the normal run store", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "repotown-offline-workload-"));
  try {
    const repoRoot = fileURLToPath(new URL("../", import.meta.url));
    const spec = specFor([attempt()], { horizonSeconds: 15 });
    const check = await validateAndResolveStudy(spec, { cwd, repoRoot });
    const store = createRunsStore({ cwd, repoRoot });
    const run = await store.startRun(check.resolved, { jobs: 1 });
    assert.equal(run.status, "completed");
    assert.equal(run.trials.length, 2);
    const record = store.loadRunRecord(run.runId);
    assert.deepEqual(record.manifest.design.seeds, [42]);
    for (const trial of record.trials) {
      assert.equal(trial.state.runnerSeconds, 39);
      assert.equal(trial.state.inference, 3.125);
      assert.equal(JSON.parse(trial.state.replay).provenance.sourceRevision, revision);
      assert.equal(JSON.parse(trial.config.workload).sources[0].provenance.selectedAttempts, 1);
    }
    assert.ok(record.manifest.fingerprints.seedManifestSha256);
    assert.equal(record.results.comparisons.length, 1);
    assert.equal(record.results.comparisons[0].metrics.workflowElapsed.nPairs, 1);
    assert.equal(record.results.comparisons[0].metrics.workflowElapsed.ci95, null);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test("pinned gh-cao compatibility comparison (requires the independently generated JSONL)", {
  skip: !process.env.REPOTOWN_CAO_WORKLOAD,
}, async () => {
  const raw = await readFile(process.env.REPOTOWN_CAO_WORKLOAD, "utf8");
  assert.equal(createHash("sha256").update(raw).digest("hex"),
    "d0dc79f4aab396f360d801358e1bce21745e0ca12c9e1a4929a4a521081c754b");
  const spec = specFor([], { sources: [{ jsonl: raw, sourceRevision: revision }],
    filters: { from, until: "2026-12-29T19:32:00Z" }, horizonSeconds: 14400,
    capacities: [1, 2, 3, 4, 6, 8] });
  const source = JSON.parse(Object.values(spec.arms)[0].workload).sources[0];
  assert.equal(source.provenance.inputAttempts, 720);
  assert.equal(source.provenance.selectedAttempts, 58);
  const sizes = source.records.map(record => record.jobs.length);
  assert.deepEqual([6, 8, 9].map(size => sizes.filter(n => n === size).length), [28, 19, 11]);
  assert.equal(sizes.reduce((a, b) => a + b, 0), 419);
  const expected = {
    "Chains / github / 2": [68.5 * 60, 105.5 * 60, 18],
    "Chains / fifo / 2": [28.6 * 60, 163 * 60, 29],
    "Chains / github / 3": [8.3 * 60, 27.3 * 60, 1],
    "Chains / fifo / 3": [5.3 * 60, 36.5 * 60, 0],
    "Chains / github / 4": [35.1, 18.5 * 60, 0],
    "Chains / fifo / 4": [90, 21 * 60, 0],
  };
  for (const arm of Object.keys(spec.arms)) {
    const state = replay(spec, arm);
    assert.equal(Number((state.runnerSeconds / 3600).toFixed(2)), 10.68);
    assert.equal(Number(state.inference.toFixed(2)), 208.36);
    if (expected[arm]) {
      const [wait, elapsed, backlog] = expected[arm];
      assert.ok(Math.abs(state.p95 - wait) <= 3.1, `${arm}: job wait ${state.p95}`);
      assert.ok(Math.abs(state.workflowElapsed - elapsed) <= 3.1, `${arm}: workflow elapsed ${state.workflowElapsed}`);
      assert.equal(state.backlog, backlog, arm);
    }
    assert.deepEqual(replay(spec, arm), state);
  }
});
