import assert from "node:assert/strict";
import { test } from "node:test";
import { createActionRuntime } from "../src/engine/action-runtime.js";
import { calibration } from "../src/engine/action-resources.js";
import { defineActions } from "../src/engine/actions.js";
import { createWorld } from "../src/engine/world.js";
import { saveOf, emptyCity } from "../src/engine/picker.js";
import { random } from "../src/engine/util.js";
import { STARTERS } from "../src/engine/playbooks/manifest.js";
import { toState } from "../src/engine/workflow.js";

const event = { type: "push", repository: "org/a", organization: "org", actor: "dev", ref: "refs/heads/main" };
const spec = (extra = {}) => defineActions({ on: ["push"], jobs: [{ id: "test", steps: ["test"] }], ...extra });
const copy = state => JSON.parse(JSON.stringify(state));
function finish(runtime, until) {
  runtime.advance(until);
  runtime.check();
  const report = runtime.inspect();
  const terminals = report.events.filter(e => e.type === "job.settled");
  assert.equal(new Set(terminals.map(e => e.job)).size, terminals.length);
  assert.equal(terminals.length, report.totals.jobs);
  assert.equal(report.totals.runs, report.totals.completed);
  assert.ok(!report.runners.some(r => r.job));
  return report;
}

test("push bursts preserve old revisions and record filters, recursive suppression and approval", () => {
  const r = createActionRuntime({ capacity: 1 });
  r.register("org/a", "ci", spec({ on: { push: { paths: ["src/**", "!src/tmp/**"] }, pull_request: {} } }));
  const push = { ...event, changedFiles: ["src/a.js"] };
  for (let i = 0; i < 4; i++) {
    r.publish({ ...push, sha: `h${i}` });
    r.advance(i / 10);
  }
  r.publish({ ...push, token: "GITHUB_TOKEN" });
  r.publish({ ...push, changedFiles: ["src/tmp/cache"] });
  const [approval] = r.publish({ ...event, type: "pull_request", activity: "opened", token: "GITHUB_TOKEN" });
  r.advance(5);
  assert.equal(approval.phase, "approval");
  r.approve(approval.id);
  const { runs, events } = finish(r, 7);
  assert.deepEqual(runs.slice(0, 4).map(x => [x.revision, x.startedAt]), [["h0", 0], ["h1", 1], ["h2", 2], ["h3", 3]]);
  assert.ok(events.some(e => e.type === "suppressed"));
  assert.ok(events.some(e => e.type === "filtered" && e.reason === "paths"));
});

test("delayed events select the registered revision before applying activity and branch filters", () => {
  const r = createActionRuntime();
  const repo = event.repository;
  r.register(repo, "ci", spec({ on: ["push", "issues"] }), { revision: "old" });
  r.register(repo, "ci", spec({ on: ["workflow_dispatch"] }), { revision: "new" });
  const restored = createActionRuntime({}, copy(r.snapshot()));
  restored.publish({ ...event, sha: "old" });
  restored.publish({ ...event, type: "issues", sha: "new", defaultSha: "old" });
  restored.publish({ ...event, sha: "new" });
  restored.publish({ ...event, type: "workflow_dispatch", sha: "new" });
  assert.deepEqual(finish(restored, 3).runs.map(run => run.revision), ["old", "old", "new"]);
});

test("repository-scoped workflow and job locks share pending replacement and retain cleanup occupancy", () => {
  const r = createActionRuntime({ capacity: 3, stepSeconds: 10, cleanup: 2 });
  const first = r.submit(event, "linux", spec({ concurrency: "Ship" }));
  r.advance(1);
  const pending = r.submit(event, "other", spec({ jobs: [{ id: "test", concurrency: "ship" }] }));
  const second = r.submit(event, "deploy", spec({ concurrency: "SHIP", cancelInProgress: true }));
  const independent = r.submit({ ...event, repository: "org/b" }, "deploy", spec({ concurrency: "SHIP" }));
  r.advance(2);
  assert.equal(pending.conclusion, "cancelled");
  assert.equal(first.jobs[0].phase, "cleanup");
  assert.equal(second.phase, "concurrency");
  assert.equal(independent.startedAt, 1);
  const metrics = finish(r, 13);
  assert.equal(second.startedAt, 3);
  assert.equal(metrics.totals.wasted, 3);
  assert.equal(metrics.totals.service, 23);
  assert.deepEqual(r.snapshot().groups, []);
});

test("max queue admits 100 pending, rejects overflow and drains FIFO", () => {
  const r = createActionRuntime();
  const workflow = spec({ concurrency: { group: "serial", queue: "max" } });
  for (let i = 0; i < 102; i++) r.submit(event, "ci", workflow);
  const { runs } = finish(r, 101);
  assert.equal(runs.at(-1).reason, "concurrency queue full");
  assert.deepEqual(runs.slice(0, -1).map(x => x.startedAt), Array.from({ length: 101 }, (_, i) => i));
});

test("matrix limits, job outputs, conditional execution and approval do not consume waiting slots", () => {
  const r = createActionRuntime({ capacity: 2, protectedEnvironments: ["prod"] });
  const run = r.submit(event, "ci", spec({ jobs: [
    { id: "test", strategy: { matrix: { version: [1, 2, 3] }, maxParallel: 2 }, steps: ["test"], outputs: { passed: "yes" } },
    { id: "deploy", needs: ["test"], if: "needs.test.outputs.passed == 'yes'", environment: "prod", steps: ["deploy-pages"] },
  ] }));
  r.advance(2);
  assert.deepEqual(run.jobs.map(j => j.startedAt), [0, 0, 1, undefined]);
  assert.equal(run.jobs[3].phase, "environment");
  assert.equal(r.inspect().saturation, 0);
  r.approve(run.id, "prod");
  assert.equal(finish(r, 4).totals.service, 4);
  assert.equal(run.jobs[3].startedAt, 2);
});

test("dependency failure admits handlers without failing their first step condition", () => {
  const r = createActionRuntime({});
  const run = r.submit(event, "ci", spec({ jobs: [
    { id: "build", steps: [{ step: "build", outcome: "failure" }] },
    { id: "archive", needs: ["build"], if: "always()", steps: [
      { step: "upload-artifact", seconds: 5, outcome: "failure" }, "build", { step: "test", if: "failure()" },
    ] },
    { id: "report", needs: ["build"], if: "failure()", steps: ["test"] },
  ] }));
  finish(r, 10);
  assert.deepEqual(run.jobs.map(j => [j.conclusion, j.usage]), [["failure", 1], ["failure", 6], ["success", 1]]);
});

test("max-parallel holds a matrix slot for the lifetime of a reusable call", () => {
  const r = createActionRuntime({ capacity: 3 });
  r.register("org/a", "shared", spec({ on: ["workflow_call"] }));
  const parent = r.submit(event, "ci", spec({ jobs: [
    { id: "call", uses: "shared", strategy: { matrix: { version: [1, 2, 3] }, maxParallel: 1 } },
  ] }));
  finish(r, 4);
  assert.deepEqual(parent.jobs.map(j => r.get(j.child).startedAt), [0, 1, 2]);
});

test("a stranded GPU job never blocks Linux; disconnected assignment requeues without service", () => {
  const r = createActionRuntime({ queueTimeout: 75, pools: [
    { id: "old", kind: "persistent", labels: ["linux"], capacity: 1, ack: 65 },
    { id: "warm", kind: "persistent", labels: ["linux"], capacity: 1, ack: 2 },
  ] });
  const gpu = r.submit(event, "gpu", spec({ runsOn: ["self-hosted", "gpu"] }));
  const job = r.submit(event, "ci", spec({ runsOn: ["self-hosted", "linux"] })).jobs[0];
  r.advance(1);
  r.setOnline(job.runner, false);
  r.advance(4);
  assert.equal(job.startedAt, 3);
  assert.equal(job.pool, "warm");
  const report = r.inspect();
  assert.equal(report.stranded, 1);
  assert.equal(report.resources.grants, 2);
  assert.equal(report.pools.old.unacknowledged, 1);
  assert.equal(report.pools.warm.occupied, 3);
  assert.equal(report.resources.wasted, 1);
  assert.equal(finish(r, 80).totals.service, 1);
  assert.equal(gpu.jobs[0].reason, "queue expired");
});

test("unacknowledged assignments expire even during a drain and never consume compute", () => {
  const r = createActionRuntime({ queueTimeout: 70, pools: [
    { id: "workers", kind: "persistent", group: "prod", labels: ["macOS"], capacity: 1, ack: 75 },
  ] });
  const run = r.submit(event, "ci", spec({ jobs: [{ id: "test", runsOn: { group: "prod" } }] }));
  r.advance(62);
  assert.equal(run.jobs[0].phase, "assigned");
  assert.ok(r.inspect().events.some(e => e.reason === "acknowledgement expired"));
  r.resize("workers", 0);
  const resumed = createActionRuntime({}, copy(r.snapshot()));
  for (const runtime of [r, resumed]) {
    const report = finish(runtime, 71);
    assert.equal(report.runs[0].jobs[0].reason, "queue expired");
    assert.equal(report.totals.service, 0);
    assert.equal(report.runners.length, 0);
  }
  assert.deepEqual(copy(resumed.snapshot()), copy(r.snapshot()));
});

test("approval, dependencies, group handoff and cancellation cleanup survive a JSON checkpoint", () => {
  const r = createActionRuntime({ capacity: 1, protectedEnvironments: ["prod"], cleanup: 3, stepSeconds: 10 });
  const release = spec({ concurrency: "deploy", jobs: [
    { id: "build", environment: "prod", steps: ["build"] }, { id: "test", needs: ["build"], steps: ["test"] },
  ] });
  const first = r.submit(event, "one", release), next = r.submit(event, "two", release);
  r.advance(1);
  const waiting = copy(r.snapshot());
  assert.equal(first.jobs[0].phase, "environment");
  assert.equal(first.jobs[1].phase, "dependencies");
  assert.equal(next.phase, "concurrency");
  for (const runtime of [r, createActionRuntime({}, waiting)]) {
    runtime.approve(first.id, "prod");
    runtime.advance(4);
    runtime.cancel(first.id);
    runtime.advance(5);
    const resumed = createActionRuntime({}, copy(runtime.snapshot()));
    for (const branch of [runtime, resumed]) {
      branch.advance(7);
      branch.approve(next.id, "prod");
      const report = finish(branch, 30);
      assert.equal(report.totals.wasted, 6);
      assert.equal(report.totals.service, 26);
      assert.equal(report.runs[1].startedAt, 7);
    }
    assert.deepEqual(copy(resumed.snapshot()), copy(r.snapshot()));
  }
});

test("reusable calls expose only mapped outputs and cannot elevate permissions", () => {
  const r = createActionRuntime({ models: { build: { permission: "contents:read" }, test: { permission: "contents:write" } } });
  r.register("org/a", "shared", spec({ on: ["workflow_call"], permissions: ["contents:write"],
    outputs: { exposed: { value: "${{ jobs.build.outputs.internal }}" } },
    jobs: [{ id: "build", steps: ["build"], permissions: ["contents:read"], outputs: { internal: "green" } }] }));
  const run = r.submit(event, "parent", spec({ permissions: ["contents:read"], jobs: [
    { id: "call", uses: "shared" },
    { id: "test", needs: ["call"], if: "needs.call.outputs.exposed == 'green'", steps: ["test"] },
  ] }));
  finish(r, 3);
  assert.deepEqual(run.jobs[0].outputs, { exposed: "green" });
  assert.equal(run.jobs[1].reason, "permission denied");
});

test("elastic burst, correlated outage and delayed retries replay across every phase", () => {
  const r = createActionRuntime({ seed: 5, fidelity: "detailed", stepSeconds: 6,
    pools: [{ id: "scale", min: 0, max: 2, provision: 2, prepare: 1, ack: 1, cooldown: 2,
      outages: [{ start: 5, end: 6 }], price: .25 }] });
  const jobs = [{ id: "test", steps: ["test"], retries: 1, retryDelay: 3 }];
  for (const repository of ["org/a", "org/b", "org/c"]) r.submit({ ...event, repository }, "ci", spec({ jobs }));
  const checkpoints = [];
  for (const t of [0, 2, 3, 4, 5, 6, 8, 11, 18]) {
    r.advance(t);
    r.check();
    checkpoints.push(copy(r.snapshot()));
  }
  const report = finish(r, 40);
  assert.equal(report.totals.retries, 2);
  assert.equal(report.totals.cost, 5);
  assert.equal(report.runners.length, 0);
  for (const saved of checkpoints) {
    const resumed = createActionRuntime({}, saved);
    finish(resumed, 40);
    assert.deepEqual(copy(resumed.snapshot()), copy(r.snapshot()), `restore at ${saved.now}`);
  }
});

test("outage retries and explicit reruns conserve grants across checkpoints", () => {
  const r = createActionRuntime({ cleanup: 2, stepSeconds: 4, pools: [
    { id: "worker", capacity: 1, ack: 1, price: .25, cpu: 2, outages: [{ start: 3, end: 4 }] },
  ] });
  const run = r.submit(event, "ci", spec({ jobs: [{ id: "test", steps: ["test"], retries: 1, retryDelay: 2 }] }));
  const checkpoints = [];
  for (const t of [.5, 2, 3.5, 5.5, 7]) {
    r.advance(t);
    r.check();
    checkpoints.push(copy(r.snapshot()));
  }
  function complete(runtime) {
    runtime.advance(10);
    const original = runtime.get(run.id);
    assert.deepEqual(original.jobs.map(j => [j.attempt, j.conclusion, j.usage]), [[1, "failure", 2], [2, "success", 4]]);
    const next = runtime.rerun(run.id);
    assert.equal(next.lineage, run.id);
    assert.equal(next.attempt, 2);
    const report = finish(runtime, 16);
    assert.equal(report.totals.retries, 2);
    assert.equal(report.totals.service, 10);
    assert.equal(report.totals.cost, 2.5);
    assert.equal(report.resources.assigned, 3);
    assert.equal(report.resources.occupied, 13);
    assert.equal(report.resources.occupied, report.resources.assigned + report.totals.service);
    assert.equal(report.pools.worker.cpu, 26);
    return copy(runtime.snapshot());
  }
  const expected = complete(r);
  for (const saved of checkpoints) {
    assert.deepEqual(complete(createActionRuntime({}, saved)), expected, `restore at ${saved.now}`);
  }
});

test("sample-keyed job attempts and reruns do not depend on unrelated submission order", () => {
  function trial(precede) {
    const r = createActionRuntime({ seed: 41, capacity: 1, failureRate: .5,
      stepSeconds: { samples: [2, 3, 5, 7, 11] } });
    if (precede) r.submit(event, "unrelated", spec(), { sampleKey: "other" });
    const run = r.submit(event, "ci", spec({ jobs: [{ id: "test", steps: ["test"], retries: 1 }] }),
      { sampleKey: "offered-work" });
    r.advance(100);
    const restored = createActionRuntime({}, copy(r.snapshot()));
    function replay(runtime) {
      const again = runtime.rerun(run.id);
      finish(runtime, 200);
      return [runtime.get(run.id), runtime.get(again.id)].map(attempt =>
        attempt.jobs.map(job => [job.attempt, job.conclusion, job.usage]));
    }
    const result = replay(r);
    assert.deepEqual(replay(restored), result);
    assert.deepEqual(copy(restored.snapshot()), copy(r.snapshot()));
    return result;
  }
  assert.deepEqual(trial(false), trial(true));
});

test("reusable workflow, scheduled jitter, workflow_run chain and detailed artifact/cache effects", () => {
  const r = createActionRuntime({ epoch: 0, jitter: 4, fidelity: "detailed", seed: 42 });
  r.register("org/a", "shared", spec({ on: ["workflow_call"], jobs: [
    { id: "build", steps: ["cache", "build", "upload-artifact"] },
    { id: "test", needs: ["build"], steps: ["download-artifact", "test"] },
  ] }));
  r.register("org/a", "nightly", spec({ on: ["schedule"], cron: "1 * * * *", jobs: [{ id: "ci", uses: "shared" }] }));
  r.register("org/a", "after", spec({ on: { workflow_run: { workflows: ["nightly"], types: ["completed"] } } }));
  r.advance(80);
  assert.deepEqual(r.inspect().runs.map(x => x.workflow), ["nightly", "shared", "after"]);
  r.rerun("run:1");
  const report = finish(r, 100);
  assert.equal(report.totals.hits, 1);
  assert.equal(report.totals.misses, 1);
  assert.ok(report.runs.every(x => x.conclusion === "success"));
  assert.equal(report.artifacts.length, 2);
  assert.ok(report.runs[0].createdAt === 60 && report.runs[1].createdAt < 64);
});

test("model-based seeded interleaving conserves attempts, jobs, runner time and cost", () => {
  const trial = () => {
    const r = createActionRuntime({ capacity: 3, stepSeconds: 4, cleanup: 1, pricing: { version: "test", perSecond: .5 } });
    const rng = random(106);
    const runs = [];
    for (let i = 0; i < 90; i++) {
      const repository = `org/${Math.floor(rng() * 3)}`;
      runs.push(r.submit({ ...event, repository }, "ci", spec({ jobs: [
        { id: "build", steps: ["build"] }, { id: "test", needs: ["build"], steps: ["test"] },
      ], concurrency: rng() < .5 ? "group" : "", cancelInProgress: rng() < .25 })));
      if (rng() < .4) r.cancel(runs[Math.floor(rng() * runs.length)].id);
      r.advance(i);
      r.check();
    }
    const report = finish(r, 1000);
    const service = runs.flatMap(x => x.jobs).reduce((n, j) => n + (j.startedAt == null ? 0 : j.endedAt - j.startedAt), 0);
    assert.equal(service, report.totals.service);
    assert.equal(service / 2, report.totals.cost);
    return report;
  };
  assert.deepEqual(trial(), trial());
});

test("calibration distinguishes missing timestamps and right-censored executions from samples", () => {
  assert.deepEqual(calibration([
    { status: "completed", created_at: 0, started_at: 2, completed_at: 7 },
    { status: "in_progress", started_at: 2 },
    { status: "completed", conclusion: "cancelled", started_at: 1, completed_at: 3 },
    { status: "completed" },
  ]), { samples: [5], queue: [2], censored: 2, missing: 1 });
});

test("a new PR revision cannot inherit success, even when a slower old build finishes last", () => {
  const w = createWorld({ ...emptyCity("org/app"), runs: [{ id: "ci", status: "success",
    workflow: spec({ on: ["pull_request"], jobs: [{ id: "test", steps: [{ step: "test", seconds: 360 }] }] }) }] },
  { step: 1 / 72, simulation: { actions: { capacity: 2 } } }, { playbooks: false });
  const revision = (head, test) => {
    const next = toState(w.model);
    next.pulls = [{ id: "p", review: "approved", checks: "success", work: { head, regions: ["form"],
      files: [{ path: "ui:form", use: true, build: true, test }] } }];
    w.update(next);
    assert.equal(w.resolve("p").checks, "pending");
    assert.equal(w.merge("p"), false);
  };
  revision("first", true);
  w.step();
  w.setActions("ci", spec({ on: ["pull_request"] }));
  revision("next", false);
  w.step();
  assert.equal(w.resolve("p").checks, "failure");
  for (let i = 0; i < 8; i++) w.step();
  assert.deepEqual(w.errors, []);
  assert.equal(w.resolve("p").checks, "failure");
  assert.deepEqual(w.workflowRuns.map(r => [r.execution.sha, r.conclusion]), [["next", "failure"], ["first", "success"]]);
});

test("organization budgets pause in-flight service and fair share re-ranks simultaneous grants", () => {
  const r = createActionRuntime({ policy: "fair", capacity: 2, stepSeconds: 3, quotas: { org: 3 } });
  const runs = ["org/a", "org/a", "org/b"].map(repository => r.submit({ ...event, repository }, "ci", spec()));
  r.advance(1);
  assert.deepEqual(runs.map(run => run.startedAt), [0, undefined, 0]);
  r.advance(6);
  assert.equal(r.service, 3);
  assert.ok(runs.every(run => run.jobs[0].phase === "quota"));
  const state = copy(r.snapshot());
  state.config.quotas.org = 9;
  const resumed = createActionRuntime({}, state);
  assert.equal(finish(resumed, 16).totals.service, 9);
});

test("partial seconds count against quota, including cleanup", () => {
  const r = createActionRuntime({ quotas: { org: 1 }, stepSeconds: 2, cleanup: 2 });
  const run = r.submit(event, "ci", spec());
  r.advance(.25);
  r.cancel(run.id);
  const { totals } = finish(r, 3);
  assert.equal(totals.service, 1);
  assert.equal(totals.wasted, 1);
  assert.equal(run.endedAt, 1);
});

test("unfinished phase seconds, reassignments, failed attempts and cleanup conserve runner time", () => {
  const r = createActionRuntime({ traceLimit: 2, cleanup: 2, protectedEnvironments: ["prod"], pools: [
    { id: "scale", min: 0, max: 1, provision: 3, ack: 1, cpu: 4, memory: 8, gpu: 1 },
  ] });
  const gated = r.submit({ ...event, approval: true }, "ship", spec({ concurrency: "ship", jobs: [
    { id: "build", environment: "prod", steps: ["build"], retries: 1, retryDelay: 2 },
    { id: "test", needs: ["build"], steps: ["test"] },
  ] }), { failJob: "build" });
  r.advance(2);
  r.approve(gated.id);
  r.advance(3);
  r.submit(event, "other", spec({ concurrency: "ship" }));
  r.advance(4);
  r.approve(gated.id, "prod");
  r.advance(11.5);
  const before = r.inspect();
  assert.deepEqual(before.resources.waits, { approval: 4, environment: 2, provisioning: 3, assigned: 1.5,
    dependencies: 9.5, retry: 2, concurrency: 8.5 });
  assert.equal(before.resources.waiting, 30.5);
  assert.equal(before.resources.failedOccupied, 2);
  assert.equal(before.resources.retryOccupied, .5);
  assert.equal(before.resources.grants, 2);
  assert.equal(before.pools.scale.occupied, 2.5);
  assert.equal(before.pools.scale.cpu, 10);
  assert.equal(before.pools.scale.online, 4.5);
  assert.equal(before.actors.dev.occupied, before.workflows.ship.occupied);
  assert.equal(before.repositories["org/a"].service, 1);
  r.advance(12.5);
  r.cancel(gated.id);
  r.advance(14.5);
  const after = r.inspect();
  assert.equal(after.resources.cancelledExecution, .5);
  assert.equal(after.resources.cleanup, 2);
  assert.equal(after.resources.wasted, 3.5);
  assert.equal(after.totals.wasted, 2.5);
  assert.equal(after.resources.occupied, after.resources.assigned + after.totals.service);
});

test("grant fairness and occupied-time fairness differ; weighted and dominant shares use actual resources", () => {
  function race(policy, weight = 1) {
    const r = createActionRuntime({ policy, weights: { "org/a": weight }, pools: [
      { id: "linux", capacity: 1, labels: ["ubuntu-latest"], cpu: 1 },
      { id: "gpu", capacity: 1, labels: ["gpu"], gpu: 1, cpu: 1 },
    ] });
    const b = { ...event, repository: "org/b" };
    r.submit(event, "long", spec(), { durations: { test: 6 } });
    r.submit(b, "short", spec({ runsOn: "gpu" }), { durations: { test: 4 } });
    r.advance(1);
    const a = r.submit(event, "next", spec());
    r.advance(2);
    r.submit(b, "next", spec());
    r.advance(5);
    const resumed = createActionRuntime({}, copy(r.snapshot()));
    for (const sim of [r, resumed]) finish(sim, 10);
    assert.deepEqual(copy(resumed.snapshot()), copy(r.snapshot()));
    return a.startedAt;
  }
  assert.equal(race("fair"), 6);
  assert.equal(race("service"), 7);
  assert.equal(race("weighted-service", 3), 6);
  assert.equal(race("dominant"), 6);
});

test("reservations never bypass access; bounded loans cannot displace a waiting specialist", () => {
  const pools = [{ id: "linux", capacity: 1, labels: ["ubuntu-latest"] },
    { id: "gpu", capacity: 1, labels: ["ubuntu-latest", "gpu"], reserve: 1, gpu: 1, repositories: ["org/a"] }];
  const r = createActionRuntime({ pools, backfillSeconds: 60, stepSeconds: 90 });
  const short = spec({ jobs: [{ id: "test", timeoutMinutes: 1, steps: ["test"] }] });
  const special = spec({ jobs: [{ id: "test", hardware: { gpu: 1 }, steps: ["test"] }] });
  r.submit(event, "busy", spec());
  const long = r.submit(event, "long", spec());
  const denied = r.submit({ ...event, repository: "org/b" }, "restricted", special);
  const loan = r.submit(event, "loan", short);
  r.advance(1);
  assert.equal(loan.jobs[0].pool, "gpu");
  const next = r.submit(event, "short", short);
  const gpu = r.submit(event, "special", special);
  r.advance(60);
  assert.equal(loan.conclusion, "failure");
  assert.equal(gpu.startedAt, 60);
  assert.ok([long, denied, next].every(run => run.startedAt == null));
  assert.equal(r.check(), true);
});

test("aging puts an old eligible job ahead of newer incidents without interrupting running work", () => {
  const r = createActionRuntime({ policy: "priority", ageSeconds: 4, capacity: 1, stepSeconds: 3, starvationSeconds: 4 });
  r.submit(event, "busy", spec());
  const old = r.submit(event, "old", spec());
  for (let t = 1; t <= 6; t++) {
    r.advance(t);
    r.submit({ ...event, incident: true }, "urgent", spec());
  }
  assert.equal(old.startedAt, 6);
  assert.equal(r.inspect().workflows.old.starved, 1);
});

test("an unrelated dispatch cannot publish the result for the default branch push", () => {
  const w = createWorld(emptyCity("org/app"), { step: 1 / 72, simulation: { actions: { capacity: 2 } } }, { playbooks: false });
  const on = ["push", "workflow_dispatch"];
  const id = w.addActions(spec({ on, jobs: [{ id: "test", steps: [{ step: "test", seconds: 300, outcome: "failure" }] }] }));
  w.setActions(id, spec({ on }));
  w.repositoryEvent({ type: "workflow_dispatch", ref: "refs/heads/other", sha: "other" });
  for (let i = 0; i < 2; i++) w.step();
  assert.equal(w.model.branch.state, "running");
  for (let i = 0; i < 5; i++) w.step();
  assert.equal(w.model.branch.state, "failure");
  assert.equal(w.model.byId.get(id).state, "success");
  w.repositoryEvent({ type: "workflow_dispatch", ref: "refs/heads/main", sha: "other" });
  for (let i = 0; i < 3; i++) w.step();
  assert.equal(w.model.branch.state, "failure");
  assert.ok(w.dispatchRun(id));
  for (let i = 0; i < 3; i++) w.step();
  assert.equal(w.model.branch.state, "success");
  assert.equal(w.actions.inspect().runs.at(-1).event.sha, w.actions.get("run:1").event.sha);
  assert.deepEqual(w.errors, []);
});

const coding = STARTERS.find(b => b.id === "town.code");
function checkTown(actions, jobs, simulation = {}) {
  const game = { seed: 4, step: 1 / 72, simulation: { meetings: [], flakePercent: 0, actions, ...simulation } };
  const data = { ...emptyCity("org/app"), runs: jobs.map((job, i) => ({ id: `ci${i}`, status: "success",
    workflow: spec({ on: ["pull_request"], jobs: [job] }) })) };
  const w = createWorld(data, game);
  w.playbooks.enable(coding, ["ducky"]);
  const next = toState(w.model);
  next.pulls.push({ id: "p", work: { head: "new", regions: ["a"] } });
  w.update(next);
  return { w, game };
}

test("immediately skipped board jobs and steps settle without a zero-length clock interval", () => {
  for (const job of [{ id: "test", if: false, steps: ["test"] }, { id: "test", steps: [{ step: "test", if: false }] }]) {
    const { w } = checkTown({ capacity: 1 }, [job]);
    const evidence = [];
    w.on("playbook:checks", e => { if (e.testPassed) evidence.push(e); });
    w.step();
    assert.equal(w.resolve("p").checks, "success");
    assert.equal(w.playbooks.snapshot().stats.prTests, 0);
    assert.deepEqual(evidence, []);
    assert.equal(w.actions.service, 0);
    assert.equal(w.actions.pending, 0);
    assert.deepEqual(w.errors, []);
  }
});

test("a board check can outlive its quote across a tick-boundary save", () => {
  const { w, game } = checkTown({ capacity: 1, stepSeconds: 800 }, [{ id: "test", steps: ["test"] }], { buildMinutes: 1 });
  w.step(); w.step();
  const restored = createWorld(toState(w.model), game, { playbookState: copy(w.playbooks.save()) });
  for (const world of [w, restored]) {
    assert.equal(world.resolve("p").checks, "pending");
    for (let i = 0; i < 13; i++) world.step();
    assert.equal(world.resolve("p").checks, "success");
    assert.equal(world.actions.service, 800);
  }
  assert.deepEqual(copy(restored.actions.snapshot()), copy(w.actions.snapshot()));
});

test("approval wakes an idle board at the same time with and without restoration", () => {
  const { w, game } = checkTown({ protectedEnvironments: ["prod"], stepSeconds: 5 },
    [{ id: "test", environment: "prod", steps: ["test"] }]);
  w.step();
  assert.equal(w.playbooks.snapshot().runners.pr.capacityWait, 0);
  w.actions.approve("run:1", "prod");
  const restored = createWorld(toState(w.model), game, { playbookState: copy(w.playbooks.save()) });
  for (const world of [w, restored]) {
    world.step();
    assert.equal(world.resolve("p").checks, "success");
    assert.equal(world.actions.get("run:1").endedAt, 32465);
  }
  assert.deepEqual(copy(restored.actions.snapshot()), copy(w.actions.snapshot()));
});

test("campaign runner pressure counts positive capacity waits, not fresh arrivals", () => {
  const { w } = checkTown({ capacity: 1, stepSeconds: 180 }, [{ id: "test", steps: ["test"] }]);
  const next = toState(w.model);
  next.pulls.push({ id: "second", work: { head: "second", regions: ["b"] } });
  w.update(next);
  assert.equal(w.actions.get("run:1").startedAt, 32400);
  assert.equal(w.playbooks.snapshot().runners.pr.capacityWait, 0);
  w.step();
  assert.equal(w.playbooks.snapshot().runners.pr.capacityWait, 1);
  w.step(); w.step();
  assert.equal(w.playbooks.snapshot().runners.pr.capacityWait, 0);
});

test("zero Actions capacity queues board checks without falling back to runnerSlots", () => {
  const { w, game } = checkTown({ capacity: 0, stepSeconds: 60 }, [{ id: "test", steps: ["test"] }]);
  w.step();
  assert.equal(w.playbooks.save().config.runnerSlots, 4);
  assert.equal(w.actions.snapshot().config.pools[0].capacity, 0);

  const restored = createWorld(toState(w.model), game, { playbookState: copy(w.playbooks.save()) });
  for (const world of [w, restored]) {
    for (let i = 0; i < 3; i++) world.step();
    const runs = world.actions.inspect().runs;
    assert.equal(runs.length, 1);
    const [run] = runs;
    assert.equal(run.startedAt, undefined);
    assert.equal(run.jobs[0].phase, "capacity");
    assert.equal(world.actions.service, 0);
    assert.equal(world.resolve("p").checks, "pending");
    assert.equal(world.playbooks.snapshot().runners.pr.capacityWait, 1);
    assert.deepEqual(world.errors, []);
  }
});

test("superseding parallel checks charges both runners once, not just elapsed time", () => {
  const { w } = checkTown({ capacity: 2, stepSeconds: 180 }, [
    { id: "lint", steps: ["lint"] }, { id: "test", steps: ["test"] },
  ]);
  w.step();
  assert.equal(w.playbooks.snapshot().runners.pr.seconds, 120);
  const next = copy(toState(w.model));
  next.pulls[0].work.head = "replacement";
  w.update(next);
  assert.partialDeepStrictEqual(w.playbooks.snapshot().runners.pr, { seconds: 120, wasted: 120, cancelled: 1 });
  assert.equal(w.actions.inspect().totals.wasted, 120);
});

test("a failed physical job blocks its PR without failing a separate workflow or inventing a flake", () => {
  const { w } = checkTown({ capacity: 2 }, [
    { id: "lint", steps: [{ step: "lint", outcome: "failure" }] }, { id: "test", steps: ["test"] },
  ]);
  w.step();
  assert.equal(w.resolve("p").checks, "failure");
  assert.deepEqual(w.actions.inspect().runs.map(r => r.conclusion), ["failure", "success"]);
  assert.equal(w.playbooks.save().stats.prFlakes, 0);
  assert.equal(w.playbooks.save().stats.prTestBreaks, 0);
  assert.throws(() => w.actions.rerun("run:1"), /owner/);
  assert.equal(w.actions.pending, 0);
});

test("a restored standalone clock transfers its elapsed frames and fractional time on first assignment", () => {
  const game = { seed: 4, step: 1 / 73, simulation: { actions: { stepSeconds: 800 } } };
  for (const dispatchAt of [0, 5]) {
    const w = createWorld({ ...emptyCity("org/app"), runs: [{ id: "ci", status: "success",
      workflow: spec({ on: ["workflow_dispatch"] }) }] }, game);
    while (w.frame < dispatchAt) w.step();
    assert.ok(w.dispatchRun("ci"));
    while (w.frame < 5) w.step();
    const saved = copy(saveOf(w));
    const restored = createWorld(saved.data, game, { actionState: saved.actions });
    for (const world of [w, restored]) {
      world.playbooks.enable(coding, ["ducky"]);
      world.step();
      assert.deepEqual(world.errors, []);
    }
    assert.equal(restored.playbooks.save().fraction, w.playbooks.save().fraction);
    assert.deepEqual(copy(restored.actions.snapshot()), copy(w.actions.snapshot()));
  }
});

test("a standalone completion cannot supersede a new board-owned PR head", () => {
  const w = createWorld({ ...emptyCity("org/app"), runs: [{ id: "ci", status: "success",
    workflow: spec({ on: ["pull_request"] }) }] }, { step: 1 / 72, simulation: { flakePercent: 0,
    actions: { capacity: 1, stepSeconds: 300 } } });
  const revise = (head, test) => {
    const next = toState(w.model);
    next.pulls = [{ id: "p", checks: "pending", review: "approved", work: { head, regions: ["form"],
      files: [{ path: "ui:form", use: true, build: true, test }] } }];
    w.update(next);
  };
  revise("first", true);
  w.step();
  w.playbooks.enable(coding, ["ducky"]);
  revise("second", false);
  for (let i = 0; i < 6; i++) w.step();
  assert.equal(w.resolve("p").checks, "pending");
  assert.equal(w.merge("p"), false);
  for (let i = 0; i < 6; i++) w.step();
  assert.equal(w.resolve("p").checks, "failure");
  assert.equal(w.merge("p"), false);
  assert.deepEqual(w.actions.inspect().runs.map(r => r.conclusion), ["success", "failure"]);
});

test("a filtered replacement head has no pending owner, but still needs explicitly required CI", () => {
  for (const required of [false, true]) {
    const w = createWorld({ ...emptyCity("org/app"), runs: [{ id: "ci", status: "success",
      workflow: spec({ on: ["pull_request"], paths: { pull_request: ["ui:form"] } }) }] },
    { step: 1 / 72, simulation: { actions: { stepSeconds: 180 } } });
    const next = toState(w.model);
    next.pulls = [{ id: "p", review: "approved", work: { head: "a", regions: ["form"], ...(required && { requireCI: true }),
      files: [{ path: "ui:form", use: true, build: true, test: true }] } }];
    w.update(next);
    w.step();
    assert.equal(w.resolve("p").checks, "pending");
    const replacement = copy(toState(w.model));
    replacement.pulls[0].work.head = "b";
    replacement.pulls[0].work.regions = ["other"];
    replacement.pulls[0].work.files[0].path = "ui:other";
    w.update(replacement);
    for (let i = 0; i < 5; i++) w.step();
    assert.equal(w.actions.pending, 0);
    assert.equal(w.resolve("p").checks, "");
    assert.equal(w.merge("p"), !required);
  }
});

test("a cancelled result cannot publish factory outputs or be rerun outside the wallet", () => {
  const w = createWorld({ ...emptyCity("org/app"), agents: [{ id: "bot", engine: "copilot",
    workflow: { outputs: ["create-issue"] } }] }, { seed: 42, step: 1 / 72, simulation: { actions: { service: { jobs: { agent: 60 } } } } });
  w.dispatch("bot");
  w.step();
  w.actions.advance(w.actions.now + 60);
  assert.equal(w.actions.get("run:1").phase, "result");
  w.actions.cancel("run:1");
  w.step();
  assert.equal(w.workflowRuns.at(-1).conclusion, "cancelled");
  assert.deepEqual(w.workflowRuns.at(-1).execution.outputs, []);
  assert.ok(!w.model.entities.some(e => e.kind === "issue"));
  assert.throws(() => w.actions.rerun("run:1"), /owner/);
  assert.equal(w.actions.pending, 0);
  assert.equal(w.actions.inspect().totals.inference, w.economy().spent);
});

test("cancelling the last active speculative execution evicts the group rather than merging", () => {
  const w = createWorld({ ...emptyCity("org/app"), pulls: [{ id: "p", checks: "success", review: "approved",
    work: { regions: ["a"] } }], runs: [{ id: "ci", status: "success", workflow: spec({ on: ["merge_group"] }) }] },
  { seed: 4, step: 1 / 72, simulation: { mergeQueue: {}, flakePercent: 0, actions: { stepSeconds: 800 } } });
  w.playbooks.enable(coding, ["ducky"]);
  assert.ok(w.addToMergeQueue("p", w.queueStatus("p").H));
  w.step();
  assert.ok(w.actions.cancel("run:1"));
  assert.equal(w.actions.pending, 0);
  for (let i = 0; i < 16; i++) w.step();
  assert.equal(w.resolve("p").state, "open");
  assert.equal(w.queueStatus("p").reason, "cancelled");
  assert.equal(w.playbooks.save().pool.counts.group.cancelled, 1);
  assert.equal(w.playbooks.save().stats.groupTestBreaks, 0);
  assert.deepEqual(w.errors, []);
});

test("an active coding-only board runs an external pull once and restores its in-flight head", () => {
  const game = { seed: 4, step: 1 / 72, simulation: { flakePercent: 0, actions: { capacity: 1, stepSeconds: 300 } } };
  const w = createWorld({ ...emptyCity("org/app"), runs: [{ id: "ci", status: "success",
    workflow: spec({ on: ["pull_request"] }) }] }, game);
  w.playbooks.enable(STARTERS.find(b => b.id === "town.code"), ["ducky"]);
  const next = toState(w.model);
  next.pulls.push({ id: "external", work: { head: "new", regions: ["a"] } });
  w.update(next);
  w.step();
  assert.equal(w.resolve("external").checks, "pending");
  const restored = createWorld(toState(w.model), game, { playbookState: copy(w.playbooks.save()) });
  for (const world of [w, restored]) {
    for (let i = 0; i < 8; i++) world.step();
    assert.deepEqual(world.errors, []);
    assert.equal(world.resolve("external").checks, "success");
    assert.deepEqual(world.actions.inspect().runs.map(r => [r.event.sha, r.event.type]), [["new", "pull_request"]]);
  }
});

test("a factory burst shares one lane with a scheduled build and restores inference and wallet state", () => {
  const game = { seed: 42, step: 1 / 72, simulation: { actions: { capacity: 1, stepSeconds: 60 } } };
  const world = createWorld({ ...emptyCity("org/app"), agents: ["a", "b", "c"].map(id =>
    ({ id, engine: "copilot", workflow: { outputs: [] } })), runs: [{ id: "nightly", status: "success",
    workflow: spec({ on: ["schedule"], cron: "5 9 * * *" }) }] }, game, { playbooks: false });
  for (const id of ["a", "b", "c"]) { world.dispatch(id); world.dispatch(id); }
  for (let i = 0; i < 150; i++) world.step();
  const saved = copy(saveOf(world));
  const restored = createWorld(saved.data, game, { actionState: saved.actions, playbooks: false });
  for (const w of [world, restored]) {
    for (let i = 0; i < 800; i++) w.step();
    assert.deepEqual(w.errors, []);
    assert.equal(w.actions.pending, 0);
    const report = w.actions.inspect();
    assert.equal(report.runs.length, 7);
    assert.ok(report.runs.find(r => r.workflow === "nightly").startedAt > 32700);
    assert.ok(Math.abs(report.totals.inference - w.economy().spent) < 1e-8);
  }
  assert.deepEqual(restored.economy(), world.economy());
  assert.deepEqual(copy(restored.actions.snapshot()), copy(world.actions.snapshot()));
});

test("restoring a pre-runtime board charges only the unfinished part of an occupied slot", () => {
  const game = { seed: 19, step: 1 / 72, simulation: { runnerSlots: 1, buildMinutes: 10, flakePercent: 0, meetings: [] } };
  const world = createWorld({ ...emptyCity("org/app"), pulls: [{ id: "p", work: { head: "H1", regions: ["a"] } }],
    runs: [{ id: "ci", status: "success", workflow: spec({ on: ["pull_request"] }) }] }, game);
  world.playbooks.enable(STARTERS.find(b => b.id === "town.review"), ["ducky"]);
  for (let i = 0; i < 4; i++) world.step();
  const saved = copy(saveOf(world));
  const ci = saved.playbooks.items.find(([, p]) => p.id === "p")[1].ci;
  delete ci.executions;
  delete ci.workflows[0].spec;
  delete saved.playbooks.work.actions;
  const resumed = createWorld(saved.data, game, { playbookState: saved.playbooks });
  for (let i = 0; i < 8; i++) resumed.step();
  assert.deepEqual(resumed.errors, []);
  assert.equal(resumed.actions.service, ci.due - saved.playbooks.now);
  assert.notEqual(resumed.resolve("p").checks, "pending");
});

test("town factories, push and merge groups compete for the same physical runner and survive restore", () => {
  const game = { seed: 1, step: 1 / 72, simulation: { runnerSlots: 1, mergeQueue: { timeoutMinutes: 360 }, meetings: [], flakePercent: 0 } };
  const w = createWorld({ ...emptyCity("org/app"), agents: [{ id: "bot", engine: "copilot", workflow: { outputs: [] } }],
    pulls: [{ id: "p", checks: "success", review: "approved", work: { regions: ["a"] } }],
    runs: [{ id: "ci", status: "success", workflow: { on: ["workflow_dispatch", "merge_group", "push"], jobs: ["test"] } }] }, game);
  w.playbooks.enable(STARTERS[0], ["ducky"]);
  w.dispatch("bot");
  w.dispatchRun("ci");
  assert.ok(w.addToMergeQueue("p", w.queueStatus("p").H));
  w.step();
  const saved = copy(saveOf(w));
  const restored = createWorld(saved.data, game, { playbookState: saved.playbooks, lots: saved.lots });
  for (const world of [w, restored]) {
    for (let i = 0; i < 400; i++) world.step();
    assert.deepEqual(world.errors, []);
    world.actions.check();
  }
  const report = w.actions.inspect();
  assert.ok(report.runs.some(x => x.event.type === "merge_group" && x.startedAt > x.createdAt));
  assert.ok(report.runs.some(x => x.event.type === "push"));
  assert.ok(report.utilization <= 1);
  assert.deepEqual(copy(w.actions.snapshot()), copy(restored.actions.snapshot()));
});
