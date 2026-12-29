import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { run, runTrials, study } from "../scripts/study.mjs";
import { analyze, balanceWarnings, grade } from "../scripts/gameplay-balance.mjs";
import { analyzeOrganizations, gradeOrganization, panel, strategyGrades } from "../scripts/organizational-leverage.mjs";
import { catalog, dashboard, resolveStudy, shareLink, studyValue } from "../public/studies.js";
import { actionsWorkload } from "../public/cracktro/studies/actions-workload.js";
import { commonsArms } from "../public/cracktro/studies/runner-commons.js";
import { exerciseTrial } from "../public/cracktro/studies/commons-exercise.js";

const recipe = fileURLToPath(new URL("../public/cracktro/studies/dummy.json", import.meta.url));

test("archived selections map indices to the original seeds and recompute with the current runner", async () => {
  const record = JSON.parse(await readFile(new URL("../spec/experiments/2026-12-16-flow-policies.json", import.meta.url), "utf8"));
  const { runFlow } = await import("../scripts/flow-study.mjs");
  const sample = await resolveStudy({ id: "flow-check", template: "developer-flow", arms: ["quiet"], seeds: [1] });
  const [trial] = sample.runs;
  const { state } = await run(trial);
  assert.equal(state.townSeed, record.seeds[1]);
  const { metrics } = runFlow(record.seeds[1], record.policies.quiet);
  for (const key of sample.entry.metrics) assert.equal(state[key], metrics[key]);
  await assert.rejects(run({ ...trial, config: { ...trial.config, policy: "missing" } }), /Unknown experiment arm/);
});

test("the dependency dashboard uses the integrity grader's exposure, not the operational counter", async () => {
  const { silentDependency } = await import("../src/engine/ecosystem/silent-dependency.js");
  const { integrityReport } = await import("../src/engine/ecosystem/integrity.js");
  const { runs: [trial] } = await resolveStudy("silent-dependency");
  const { state } = await run(trial);
  const graph = silentDependency("port-1");
  assert.equal(state.exposureMinutes, integrityReport(graph.save()).metrics.exposureMinutes);
  assert.equal(state.deployments, graph.metrics().deployments);
});

test("Runner Commons pairs offers, incidents and latent job requirements across policy and retry order", async () => {
  const arms = commonsArms({ outages: true, failureRate: .2, retries: 2 });
  const fifo = actionsWorkload(arms.fifo, 41), service = actionsWorkload(arms.service, 41);
  for (const sim of [fifo, service]) for (let step = 1; step <= 4; step++) sim.advance(step * 1800);
  assert.deepEqual(fifo.offers, service.offers);
  assert.deepEqual(fifo.outages, service.outages);
  const jobs = sim => new Map(sim.runtime.inspect().runs.flatMap(r => r.jobs
    .filter(j => j.conclusion === "success" || j.reason === j.steps[0])
    .map(j => [JSON.stringify([r.options.sampleKey, j.id, j.matrix, j.attempt]), j])));
  const a = jobs(fifo), b = jobs(service);
  const common = [...a.keys()].filter(k => b.has(k));
  assert.ok(common.some(k => a.get(k).attempt > 1));
  for (const key of common) {
    assert.equal(a.get(key).conclusion, b.get(key).conclusion);
    assert.ok(Math.abs(a.get(key).usage - b.get(key).usage) < 1e-8);
  }
  const state = service.observe();
  assert.notEqual(state.eligibleWait, fifo.observe().eligibleWait);
  assert.ok(state.waiting > state.eligibleWait && state.retries > 0);
  assert.equal(state.accepted, state.merged + state.integrationQueue);
  const { runs: [trial] } = await resolveStudy("actions-capacity");
  const replay = await run({ ...trial, config: arms.service, trajectory: true });
  assert.deepEqual(replay.state, state);
});

test("the exercise measures equal grants, unequal service and an unseen admission gate", () => {
  const before = exerciseTrial(), after = exerciseTrial("service");
  const rows = Object.values(before.repositories);
  assert.equal(new Set(rows.map(r => r.grants)).size, 1);
  assert.ok(before.repositories["studio/agents"].occupied >= 10 * before.repositories["studio/docs"].occupied);
  assert.ok(after.fairness.jain > before.fairness.jain);
  assert.equal(after.resources.occupied, before.resources.occupied);
  for (const [gate, phase] of [["approval", "environment"], ["concurrency", "concurrency"]]) {
    const trial = exerciseTrial("baseline", gate);
    assert.ok(trial.resources.waits[phase] > 0);
    assert.equal(trial.resources.eligibleWait, 0);
    assert.equal(exerciseTrial("capacity", gate).totals.successful, trial.totals.successful);
  }
});

test("registered study IDs list and run the same ordered trials as local recipes", async () => {
  const cli = (...args) => execFileSync(process.execPath, ["scripts/study.mjs", ...args], { encoding: "utf8" });
  assert.deepEqual(cli("list").trim().split("\n").map(line => line.split("\t")[0]), [...catalog.keys()]);
  for (const id of catalog.keys()) {
    const { seeds } = JSON.parse(cli("show", id));
    const sample = await resolveStudy({ id: "sample", template: id, seeds: [seeds[0]] });
    const rows = await runTrials(sample.design, sample.url, 2);
    assert.equal(dashboard(sample, rows).length, Object.keys(sample.design.arms).length);
    assert.throws(() => dashboard(sample, rows.slice(1)), /Incomplete/);
  }
  assert.deepEqual(cli("run", "dummy", "--jobs", "2").trim().split("\n").map(line => JSON.parse(line)), await study(recipe, 1));
});

test("study distributions omit unavailable measurements only for templates using the sentinel", () => {
  const design = { arms: { A: {} }, seeds: [1, 2], steps: 1 };
  const rows = [-1, 3].map((value, i) => ({ arm: "A", seed: i + 1, position: { step: 1 }, state: { value } }));
  const samples = id => dashboard({ design, entry: { id, metrics: ["value"] } }, rows)[0];
  assert.deepEqual(samples("community-resilience").observations, [[3]]);
  assert.deepEqual(samples("dummy").observations, [[-1, 3]]);
  for (const metric of ["riskProbability", "brier", "logScore", "absoluteError", "squaredError"])
    assert.equal(studyValue({ id: "invisible-enterprise" }, -1, metric), null);
});

test("observability pairs passive workloads and preserves censored times and zero sampling on replay", async () => {
  const { observationTrial } = await import("../src/engine/observability-trial.js");
  const sample = await resolveStudy({ id: "incident", template: "observability", seeds: [101] });
  const rows = await runTrials(sample.design, sample.url, 2);
  const passive = rows.filter(row => row.config.mode === "passive");
  assert.equal(new Set(passive.map(({ state }) => `${state.requests}:${state.failed}`)).size, 1);
  const trial = sample.runs.find(r => r.arm === "targeted/closed");
  const overrides = { head: 0, tail: 0 };
  const { states } = await run({ ...trial, config: { ...trial.config, ...overrides }, trajectory: true, steps: 4 });
  for (const [i, state] of states.entries()) {
    const expected = observationTrial({ ...trial.config, seed: trial.seed, overrides, steps: i + 1 });
    for (const key of ["failed", "observedError", "recoveryHours", "spend"])
      assert.equal(state[key], expected[key] ?? -1);
    assert.equal(state.recovered, Number(expected.recoveryHours !== null));
  }
});

test("gameplay grading pairs the same demand, keeps missed deliveries and rejects broken panels", async () => {
  const { design, url } = await resolveStudy({ id: "handoff", template: "gameplay-balance", seeds: [101, 116] });
  const rows = await runTrials(design, url, 3);
  assert.deepEqual(await runTrials(design, url, 1), rows);
  const { Manual, Delegated, Automated } = analyze(rows, design);
  assert.ok(Manual.metrics.completed.distribution.min > 0);
  assert.ok(Delegated.metrics.operationsPerDelivery.difference.mean < 0);
  assert.ok(Automated.metrics.operationsPerDelivery.ci95[1] < 0);
  assert.ok(Automated.metrics.spent.distribution.min > 0);
  assert.ok(Automated.metrics.remaining.distribution.max > 0);
  assert.ok(Automated.metrics.mergedWithoutIntake.distribution.min > 0);
  assert.equal(Delegated.metrics.mergedWithoutIntake.distribution.max, 0);
  assert.equal(Automated.wins, 2);
  assert.ok(rows.every(({ state: s }) => s.measurementVersion === 2 && s.qualified <= s.completed));
  const corrupt = structuredClone(rows);
  corrupt[0].state.measurementVersion = 1;
  assert.throws(() => dashboard({ design, entry: catalog.get("gameplay-balance") }, corrupt), /version/);
  corrupt[0].state.measurementVersion = 2;
  corrupt.at(-1).state.completed = 0;
  corrupt.at(-1).state.remaining = corrupt.at(-1).state.arrived;
  assert.throws(() => analyze(corrupt, design), /Inconsistent/);
  assert.equal(Manual.metrics.automationReliability.distribution.count, 0);
  assert.throws(() => analyze(rows.slice(1), design), /Missing trial/);
  assert.throws(() => analyze([...rows, rows[0]], design), /Duplicate trial/);
  rows.at(-1).state.workload = "different";
  assert.throws(() => analyze(rows, design), /Unmatched demand/);
});

test("gameplay warnings flag stalling, unpaid automation, failed recovery and redundant intervention", () => {
  const base = { completed: 4, interventions: 8 };
  const idle = { completed: 0, interventions: 0 };
  assert.equal(grade(idle).operationsPerDelivery, null);
  assert.deepEqual(balanceWarnings(base, idle), ["no delivery", "delivery regression"]);
  assert.deepEqual(balanceWarnings(base, { ...base, runs: 5, spent: 0, failures: 2, recovered: 0 }),
    ["unpriced automation", "no player leverage", "no observed recovery"]);
});

test("organization trials replay serially, retain idle and insolvent arms, and require matched demand", async () => {
  const { url } = await resolveStudy("organizational-leverage");
  const design = panel("constrained");
  design.seeds = [101];
  design.arms = Object.fromEntries(["Manual", "Automated", "No action", "Random", "Expert"].map(id => [id, design.arms[id]]));
  const rows = await runTrials(design, url, 3);
  assert.deepEqual(await runTrials(design, url, 1), rows);
  const { arms, frontier } = analyzeOrganizations(rows, design);
  const corrupt = structuredClone(rows);
  corrupt[0].state.unresolved++;
  assert.throws(() => analyzeOrganizations(corrupt, design), /Inconsistent/);
  const handsOff = corrupt.find(r => r.state.automated);
  corrupt[0].state = rows[0].state;
  const roles = JSON.parse(handsOff.state.roles);
  roles.label.dispatched += roles.label.workflow;
  roles.label.workflow = 0;
  handsOff.state.roles = JSON.stringify(roles);
  assert.throws(() => analyzeOrganizations(corrupt, design), /evidence/);
  corrupt[0].state = { ...rows[0].state, measurementVersion: 1 };
  assert.throws(() => analyzeOrganizations(corrupt, design), /version/);
  assert.equal(gradeOrganization(rows[2].state, rows[0].state).operationsPerCompletion, null);
  assert.equal(arms["No action"].savings.n, 0);
  assert.equal(arms["No action"].missing.operationsPerCompletion, 1);
  assert.equal(arms.Automated.failures, rows[1].state.failures);
  assert.deepEqual(arms.Automated.failureSeeds.spiral, [101]);
  assert.equal(arms.Automated.breakEven.n, 0);
  assert.ok(!frontier.includes("No action") && !frontier.includes("Automated"));
  assert.throws(() => analyzeOrganizations(rows.slice(1), design), /Missing trial/);
  rows.at(-1).state.workload = "another town";
  assert.throws(() => analyzeOrganizations(rows, design), /Unmatched demand/);
});

test("payback requires sustained savings, priced runs, and delivery parity; tied profiles add no diversity", () => {
  const manual = { completed: 4, interventions: 12, qualified: 0 };
  const history = [1, 2, 3, 4].map(completed => ({ completed, automated: completed, remaining: 0,
    interventions: [3, 7, 8, 9][completed - 1], wallet: 20, stalledDays: 0 }));
  const trial = { arrived: 4, completed: 4, qualified: 4, interventions: 9, history, automated: 4, delegated: 4,
    runs: 4, spent: 8, capital: 2, wallet: 20, remaining: 0, failures: 1, recovered: 1, unresolved: 0, verifiedRepairs: 1, workflowCompleted: 4,
    incompleteIntake: 0, autonomousDays: 2, residentSeconds: 100 };
  const grade = gradeOrganization(trial, manual);
  assert.equal(grade.breakEven, 3);
  assert.equal(grade.savings, 3);
  assert.equal(gradeOrganization({ ...trial, automated: 0 }, manual).effectiveness, 1);
  assert.ok(grade.governance && grade.leverage && grade.backlogStable && grade.autonomy);
  const missing = gradeOrganization({ ...trial, recovered: 0, incompleteIntake: 1, missingReplies: 1 }, manual);
  assert.equal(missing.technicalRecovery, 1);
  assert.equal(missing.recoverability, 0);
  assert.equal(missing.governance, false);
  for (const changes of [{ spent: 2 }, { wallet: 0 }, { completed: 1 }, { stalledDays: 2 }]) {
    const failed = gradeOrganization({ ...trial, ...changes }, manual);
    assert.equal(failed.breakEven, null);
    assert.ok(!failed.leverage && !failed.sustainability);
  }
  const efficient = { ...trial, ...grade }, expensive = { ...efficient, spent: 14 };
  assert.equal(strategyGrades({ efficient, expensive }).dominant, "efficient");
  assert.equal(strategyGrades({ efficient, copy: efficient }).diversity, 1);
  assert.equal(strategyGrades({ efficient, cheaper: { ...efficient, spent: 2, interventions: 20 } }).diversity, 2);
});

test("portable entries select only bounded, matched trials of trusted models", async () => {
  const spec = { id: "short", template: "dummy", steps: 3, seeds: [0, 7], arms: ["Two reviews per day"] };
  const shared = JSON.parse(decodeURIComponent(new URL(shareLink(spec)).hash.slice(1)));
  assert.deepEqual(shared, spec);
  const sample = await resolveStudy(shared);
  assert.deepEqual(sample.runs.map(({ seed, steps, config }) => [seed, steps, config.capacity]), [[0, 3, 2], [7, 3, 2]]);
  for (const override of [{ id: "dummy" }, { model: "./other.js" }, { template: "../test" }, { steps: 11 },
    { seeds: [1, 1] }, { seeds: [-1] }, { arms: ["unknown"] }, { arms: [] }]) {
    await assert.rejects(resolveStudy({ ...spec, ...override }));
  }
});

test("the CLI persists portable studies in the working project without replacing existing entries", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "study-registry-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const script = fileURLToPath(new URL("../scripts/study.mjs", import.meta.url));
  const cli = (...args) => execFileSync(process.execPath, [script, ...args], { cwd, encoding: "utf8", stdio: "pipe" });
  const spec = { id: "capacity", template: "dummy", seeds: [7] };
  await writeFile(join(cwd, "entry.json"), JSON.stringify(spec));
  cli("register", "entry.json");
  assert.match(cli("list"), /^capacity\tReview capacity \(local\)$/m);
  assert.throws(() => cli("register", "entry.json"), /EEXIST/);
  assert.equal(cli("share", "capacity").trim(), shareLink(spec));
  assert.equal(cli("run", "capacity"), cli("run", "entry.json"));
});

test("each trial gets a fresh thread and the job limit includes worker teardown", async t => {
  const ids = new Set();
  let active = 0, peak = 0;
  function started(worker) {
    ids.add(worker.threadId);
    peak = Math.max(peak, ++active);
    worker.once("exit", () => active--);
  }
  process.on("worker", started);
  t.after(() => process.off("worker", started));
  const rows = await study(recipe, 2);
  assert.equal(ids.size, rows.length);
  assert.equal(peak, 2);
  assert.equal(active, 0);
});

test("parallel CLI preserves paired demand, observation horizon and serial ordering", async () => {
  const output = execFileSync(process.execPath, ["scripts/study.mjs", recipe, "--jobs", "2"], { encoding: "utf8" });
  const rows = output.trim().split("\n").map(line => JSON.parse(line));
  assert.deepEqual(rows, await study(recipe, 1));
  assert.deepEqual(rows.map(row => row.seed), [7, 19, 42, 7, 19, 42]);
  for (const [i, row] of rows.entries()) {
    assert.equal(row.position.step, 10);
    assert.equal(row.state.arrived, rows[i % 3].state.arrived);
    assert.equal(row.state.waiting, row.state.arrived - row.state.reviewed);
    assert.ok(row.state.reviewed <= row.config.capacity * 10);
  }
  assert.ok(rows[3].state.waiting < rows[0].state.waiting);
});

test("reject invalid study inputs and surface failures from the model with the trial identity", async t => {
  const dir = await mkdtemp(join(tmpdir(), "study-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, "study.json");
  const model = new URL("../public/cracktro/studies/dummy.js", import.meta.url).href;
  const input = { model, steps: 1, arms: { missing: {} }, seeds: [42] };
  await assert.rejects(study(path, 0), /--jobs/);
  await writeFile(path, JSON.stringify({ ...input, seeds: [-1] }));
  await assert.rejects(study(path), /seeds/);
  await writeFile(path, JSON.stringify(input));
  await assert.rejects(study(path), /missing \(seed 42\).*positive review capacity/);
});
