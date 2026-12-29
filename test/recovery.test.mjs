import assert from "node:assert/strict";
import { test } from "node:test";
import { classify, environment, recoveryDecision, recoverySettings, recoverySnapshot } from "../src/engine/playbooks/recovery.js";
import { cancelRun, completeRun, grant, requestRun, runnerPool, runs } from "../src/engine/playbooks/runners.js";
import { actionsAttempt, calibrate, caoAttempt, chains, uasAttempt } from "../scripts/empirical/recovery.mjs";
import { extensionDesign } from "../scripts/extension-design.mjs";
import { run } from "../scripts/playbook-study.mjs";
import { runTrials } from "../scripts/study.mjs";
import { resolveStudy } from "../public/studies.js";

test("Green Storm shares a configurable runner pool across the same PR burst", async () => {
  const { design, url } = await resolveStudy("green-storm");
  const stop = design.arms["Rush stop"];
  const arms = { stop, constrained: { ...stop, runnerSlots: 1 } };
  const [base, constrained] = await runTrials({ ...design, seeds: [16], arms }, url, 1);
  assert.equal(constrained.state.completed, base.state.completed);
  assert.equal(constrained.state.execution, base.state.execution);
  assert.ok(constrained.state.runnerWait > base.state.runnerWait);
});

test("shared incidents depend on seed and service window, not policy, consumers or arrival order", () => {
  const config = recoverySettings({ policy: "adaptive", incidentPercent: 100, windowSeconds: 100, durationSeconds: 50 });
  const times = Array.from({ length: 100 }, (_, i) => i);
  const windows = times.map(t => environment(9, t, config)).filter(Boolean);
  assert.equal(windows.length, 50);
  const [first] = windows;
  assert(windows.every(w => w.id === first.id));
  assert.equal(environment(9, first.start - 1, config)?.id === first.id, false);
  assert.deepEqual(environment(9, first.end - 1, { ...config, policy: "backoff" }), first);
  assert.notEqual(environment(9, first.end, config)?.id, first.id);
  assert.equal(classify("flake", first, 100, 99).scope, first.scope);
  assert.equal(classify("flake", null, 0, 0).failureClass, "unknown");
  assert.equal(classify("build", null, 100, 0).retryable, false);
  assert.throws(() => recoverySettings({ policy: "adaptive", durationSeconds: 4000 }), /duration/);
});

test("decisions use classification, overload, authority-independent jitter and an exclusive deadline", () => {
  const e = { ...classify("flake", null, 100, 0), attempts: [{}], deadline: 2000, correlationId: "pr", idempotent: true };
  const decide = (policy, changes = {}, queued = 0, budget = 2, seed = 42) =>
    recoveryDecision(recoverySettings({ policy }), { ...e, ...changes }, 100, queued, budget, seed);
  assert.equal(decide("classified", { retryable: false, failureClass: "unknown" }).action, "fail-final");
  assert.equal(decide("classified", { failureClass: "code" }).action, "repair");
  assert.equal(decide("adaptive", {}, 2).action, "quarantine");
  assert.equal(decide("adaptive", { idempotent: false }).action, "escalate");
  assert.equal(decide("adaptive", { failureClass: "ambiguous" }).action, "escalate");
  assert.equal(decide("budgeted", {}, 0, 0).action, "fail-final");
  const { earliest } = decide("backoff");
  assert(earliest >= 325 && earliest <= 475);
  assert.equal(decide("backoff").earliest, earliest);
  assert.notEqual(decide("backoff", {}, 0, 2, 43).earliest, earliest);
  assert.equal(decide("backoff", { deadline: earliest }).action, "cancel");
  assert.equal(decide("backoff", { attempts: [{}, {}] }).earliest > 475, true);
});

test("one budget spans two heads; queued cancellation cannot duplicate settlement or debit", () => {
  const config = { runnerSlots: 1, recovery: recoverySettings({ policy: "budgeted", budget: 1 }) };
  const ctx = { config, seed: 2, now: 0, pool: runnerPool(), items: new Map(), jobs: new Map(), stats: {}, ledger: {} };
  const failed = ["a", "b"].map(id => {
    const ci = requestRun(ctx, { attempt: 0, seconds: 10 }, "pr", [id, "head"]);
    ctx.items.set(id, { ci });
    grant(ctx);
    ctx.now += 10;
    completeRun(ctx, ci, "flake");
    ctx.items.delete(id);
    return ci;
  });
  const ledger = ctx.pool.recovery;
  const [a, b] = Object.values(ledger.episodes);
  Object.assign(a, recoveryDecision(config.recovery, a, ctx.now, 0, ledger.remaining, ctx.seed), { authorizedBy: "dev" });
  const retry = requestRun(ctx, { ...failed[0], attempt: 1 }, "pr", failed[0].ref);
  ctx.items.set("a", { ci: retry });
  assert.throws(() => requestRun(ctx, { ...failed[0], attempt: 1 }, "pr", failed[0].ref), /admission/);
  assert.equal(ctx.pool.nextRun, 4);
  assert.equal(ledger.remaining, 0);
  assert.equal(recoveryDecision(config.recovery, b, ctx.now, 0, ledger.remaining, ctx.seed).action, "fail-final");
  ctx.now = retry.deadline;
  grant(ctx);
  assert.equal(retry.start, undefined);
  cancelRun(ctx, retry, false);
  ctx.items.delete("a");
  assert.throws(() => completeRun(ctx, retry, null), /Duplicate/);
  assert.throws(() => cancelRun(ctx, retry), /Duplicate/);
  assert.equal(ctx.pool.counts.pr.cancelled, 1);
  assert.equal(ctx.pool.counts.pr.completed, 2);
  assert.equal(recoverySnapshot(ctx, runs(ctx)).metrics.retryQueue, 0);
});

test("paired recovery assignments are replayable and changing arm order cannot change the population", () => {
  const { seeds, policies } = extensionDesign("recovery-policy");
  const off = policies["storm-1-fail-fast"], on = policies["storm-1-backoff"];
  assert.deepEqual({ ...off, recovery: { ...off.recovery, policy: "backoff" } }, on);
  const first = run(seeds[0], on);
  const baseline = run(seeds[0], off);
  assert.equal(first.metrics.startingPulls, baseline.metrics.startingPulls);
  assert.equal(baseline.metrics.retries, 0);
  assert.deepEqual(run(seeds[0], on), first);
});

test("Actions, CAO and UAS project attempt metadata only, retaining gaps and explicit supersession", () => {
  const a = actionsAttempt({ repository: { full_name: "a/b" }, id: 1, run_attempt: 1, run_started_at: 1000, updated_at: 2000,
    status: "completed", conclusion: "failure", error_code: "ECONNRESET", error: "sensitive payload" });
  const b = caoAttempt({ "runtime-repository": "a/b", run: "1", "run-attempt": 2, "started-at": 3000, "completed-at": 4000,
    conclusion: "success", "human-intervention": true });
  const c = uasAttempt([{ type: "workflow.info", timestamp: 5000,
    data: { runId: 2, runAttempt: 1, repository: "a/b", superseded: true } },
  { type: "workflow.job_result", timestamp: 6000, data: { result: "cancelled", errorCode: "sensitive payload" } }]);
  const results = chains([b, a, c]);
  assert(!JSON.stringify(results).includes("sensitive"));
  assert.equal(results[0].masked, true);
  assert.equal(a.failureClass, "environment");
  assert.equal(b.human, true);
  assert.equal(c.cancelled && c.superseded, true);
  assert.equal(c.seconds, 1);
  assert.equal(chains([b])[0].first, null);
  assert.equal(chains([b])[0].complete, false);
  assert.throws(() => chains([a, a]), /Duplicate/);
});

test("calibration excludes later windows and complete repositories and refuses out-of-profile targets", () => {
  const sample = (repo, start, conclusion, extra = {}) => ({ repo, start, end: start + 100,
    utilization: .5, composition: { flake: 1 }, dependencies: "single", ...extra,
    chains: chains([actionsAttempt({ repository: { full_name: repo }, id: start, run_attempt: 1, run_started_at: start + 1,
      status: "completed", conclusion, updated_at: start + 50 })]) });
  const result = calibrate([sample("a", 0, "success"), sample("a", 100, "failure"),
    sample("b", 0, "failure", { utilization: .9 }), sample("b", 100, "failure", { composition: { code: 1 } }),
    sample("c", 0, "failure", { dependencies: "cluster" })],
  { cutoff: 100, holdout: ["b", "c"], provenance: "synthetic:test" });
  assert.equal(result.descriptive.green, 1);
  assert.equal(result.later[0].absoluteError, 1);
  assert.deepEqual(result.heldOutRepositories.map(r => r.abstain), [["utilization"], ["code", "flake"], ["dependencies"]]);
  assert.equal(result.transferableCausalEffect, null);
});
