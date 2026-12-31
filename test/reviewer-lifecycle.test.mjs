import assert from "node:assert/strict";
import test from "node:test";
import { accountReviewLedgerInterval, createReviewLedger, recordReviewEvent, recordReviewLifecycle,
  recordReviewRequest, reviewLedgerSnapshot, supersedeReviewRequests } from "../src/engine/playbooks/review-ledger.js";
import { reviewerLifecycle } from "../src/engine/playbooks/reviewer-lifecycle.js";

function fixture(observe = true) {
  const entity = { id: "p", kind: "pull", state: "open", checks: "success", size: 100, repo: "sample/repo" };
  const pull = { id: entity.id, revision: 0, head: "a", domain: "api", required: 1, bugs: [], lastSize: 3 };
  const ledger = createReviewLedger(), study = reviewerLifecycle(), intervals = [];
  const ctx = {
    now: 10, reviewLedger: ledger, items: new Map([[pull.id, pull]]), model: { byId: new Map([[pull.id, entity]]) },
    jobs: new Map(), minds: new Map(), config: { reviewThreshold: 50, developers: { eli: { skills: { api: 80 } } } },
    reviewStudy: observe ? { ...study, service: event => intervals.push(event) } : null,
  };
  function assign() {
    recordReviewRequest(ledger, ctx, pull);
    const job = { action: "review", owner: "eli", target: pull.id, head: pull.head, phase: "working",
      task: "review", parked: false, units: 2500, left: 0 };
    ctx.minds.set(job.owner, { state: "inFlow", task: job.task, level: 1 });
    ctx.jobs.set(job.target, job);
    recordReviewLifecycle(ledger, ctx, pull, "assigned", { job, size: pull.revision ? 1 : 2 });
    return job;
  }
  function work(job, dt) {
    accountReviewLedgerInterval(ctx, [job], dt);
    ctx.now += dt;
  }
  const snapshot = () => reviewLedgerSnapshot(ledger, ctx.now);
  return { ledger, ctx, pull, assign, work, snapshot, intervals, finish: () => study.finish(snapshot()) };
}

test("reviewer attempts retain partial inspection and distinct interrupted intervals without changing the ledger", () => {
  function exercise(observe) {
    const f = fixture(observe);
    const { ctx, ledger, pull, assign, work } = f;
    const job = assign();
    job.left = 5;
    work(job, 5);
    job.left = 0;
    work(job, 10);
    for (const pause of [3, 6]) {
      job.parked = true;
      recordReviewLifecycle(ledger, ctx, pull, "interrupted", { job });
      work(job, pause);
      job.parked = false;
      recordReviewLifecycle(ledger, ctx, pull, "resumed", { job });
      work(job, 2);
    }
    return f;
  }
  const f = exercise(true);
  assert.deepEqual(f.snapshot(), exercise(false).snapshot());
  const [row] = f.finish();
  assert.equal(row.status, "right_censored");
  assert.equal(row.partial, true);
  assert.deepEqual(row.interruptions, [{ at: 25, resumedAt: 28 }, { at: 30, resumedAt: 36 }]);
  assert.equal(row.inspectionStartedAt, 15);
  assert.equal(row.serviceSeconds, 19);
  assert.equal(row.inspectionSeconds, 14);
  assert.equal(row.demandSeconds, 25);
  assert.equal(row.expertise, 80);
  assert.equal(row.verdict, null);
  assert.equal(row.effectiveEffortSeconds, null);
  assert.equal(row.discoveries, null);
  assert.deepEqual(f.intervals.map(i => [i.start, i.end, i.inspecting]),
    [[10, 15, false], [15, 25, true], [28, 30, true], [36, 38, true]]);
  assert.ok(f.intervals.every(i => i.requestKey === row.requestKey && i.repositoryId === row.repositoryId));
});

test("a changes verdict and new head separate detector effort, discoveries and subsequent approval", () => {
  const { ctx, ledger, pull, assign, work, finish } = fixture();
  const job = assign();
  work(job, 25);
  const evidence = { revision: 0, actorId: "eli", confirmedAt: ctx.now, channel: "review" };
  pull.bugs.push({ found: "review", detectedBy: "eli", detectedRevision: 0, detectedAt: ctx.now,
    evidence: [evidence, { ...evidence, channel: "manual" }] });
  recordReviewEvent(ledger, ctx, pull, "eli", "changes", 25, { job, effectiveEffortSeconds: 12 });
  supersedeReviewRequests(ledger, ctx, pull.id);
  pull.head = "b";
  pull.revision++;
  const next = assign();
  work(next, 25);
  recordReviewEvent(ledger, ctx, pull, "eli", "approved", 25, { job: next, effectiveEffortSeconds: 25 });
  const [first, second] = finish();
  assert.notEqual(first.requestKey, second.requestKey);
  assert.deepEqual([first.verdict, first.requestStatus, first.changeSize], ["changes", "superseded", 100]);
  assert.deepEqual([first.productiveSeconds, first.effectiveEffortSeconds, first.coverage], [25, 12, null]);
  assert.deepEqual([first.discoveries, first.confirmations], [1, 1]);
  assert.deepEqual([second.verdict, second.requestStatus, second.changeSize], ["approved", "completed", 3]);
  assert.deepEqual([second.discoveries, second.confirmations], [0, 0]);
});

test("cancelled service is not credited to a second attempt on the same revision", () => {
  const { ctx, assign, work, finish } = fixture();
  const first = assign();
  work(first, 5);
  ctx.reviewStudy.reviewCancelled({ actorId: first.owner, pull: first.target, head: first.head, at: ctx.now });
  const next = assign();
  work(next, 2);
  assert.deepEqual(finish().map(row => [row.attempt, row.status, row.inspectionSeconds]),
    [[1, "cancelled", 5], [2, "right_censored", 2]]);
});
