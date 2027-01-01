import assert from "node:assert/strict";
import test from "node:test";
import { measureVerificationDemand } from "../src/engine/playbooks/review-demand.js";
import { accountReviewLedgerInterval, closeReviewRequests, createReviewLedger, recordReviewEvent,
  recordReviewLifecycle, recordReviewRequest, reviewLedgerSnapshot, supersedeReviewRequests } from "../src/engine/playbooks/review-ledger.js";
import { reviewerLifecycle } from "../src/engine/playbooks/reviewer-lifecycle.js";
import { nativeRun } from "../src/engine/convergence-review.js";
import { reviewPanel } from "../src/engine/convergence-workload.js";

function fixture(repo = "example/repo") {
  const entity = { id: "p", kind: "pull", state: "open", checks: "success", size: 100, repo };
  const pull = { id: "p", revision: 0, head: "a", domain: "api", required: 2, bugs: [] };
  const ledger = createReviewLedger(), study = reviewerLifecycle();
  const ctx = { now: 10, reviewLedger: ledger, items: new Map([[pull.id, pull]]),
    model: { byId: new Map([[pull.id, entity]]) }, jobs: new Map(), minds: new Map(),
    config: { reviewThreshold: 50, developers: { eli: { skills: { api: 80 } } } }, reviewStudy: study };
  recordReviewRequest(ledger, ctx, pull);
  function assign(units = 2500) {
    const job = { action: "review", owner: "eli", target: pull.id, head: pull.head, phase: "working",
      task: "review", parked: false, units, left: 0 };
    ctx.minds.set(job.owner, { state: "inFlow", task: job.task, level: 1 });
    ctx.jobs.set(job.target, job);
    recordReviewLifecycle(ledger, ctx, pull, "assigned", { job, size: 1 });
    return job;
  }
  function work(job, dt) {
    accountReviewLedgerInterval(ctx, [job], dt);
    ctx.now += dt;
  }
  function read() {
    const snapshot = reviewLedgerSnapshot(ledger, ctx.now);
    return measureVerificationDemand(snapshot, study.finish(snapshot));
  }
  return { ctx, ledger, pull, entity, assign, work, read, study };
}

test("assigned quotes and partial inspection remain distinct from unassigned censored seats", () => {
  const f = fixture();
  const job = f.assign();
  f.work(job, 5);
  const { totals, requests } = f.read();
  assert.deepEqual(totals, {
    cutoffCensoredSeats: 2, assignedSeats: 1, unassignedSeats: 1,
    everReadyUnassignedSeats: 1, neverReadyUnassignedSeats: 0, completedSeats: 0,
    withdrawnSeats: 0, supersededSeats: 0, assignedQuoteSeconds: 25,
    knownAssignedQuoteSeconds: 25, unknownAssignedQuotes: 0, unassignedEffortSeconds: null,
    abandonedSeats: null, inspectionSeconds: 5, serviceSeconds: 5,
  });
  assert.equal(requests[0].attempts[0].partial, true);
  assert.equal(requests[0].attempts[0].status, "right_censored");
});

test("cancellation, withdrawal and supersession preserve service without inventing abandonment", () => {
  const f = fixture();
  const first = f.assign();
  f.work(first, 5);
  f.study.reviewCancelled({ actorId: first.owner, pull: first.target, head: first.head, at: f.ctx.now });
  const next = f.assign();
  f.work(next, 2);
  recordReviewEvent(f.ledger, f.ctx, f.pull, "eli", "approved", 2, { job: next });
  supersedeReviewRequests(f.ledger, f.ctx, f.pull.id);
  f.pull.head = "b";
  f.pull.revision++;
  f.pull.ci = {};
  recordReviewRequest(f.ledger, f.ctx, f.pull);
  const before = f.read();
  assert.equal(before.totals.cutoffCensoredSeats, 2);
  assert.equal(before.totals.neverReadyUnassignedSeats, 2);
  assert.equal(before.totals.assignedSeats, 0);
  assert.equal(before.totals.completedSeats, 1);
  assert.equal(before.totals.supersededSeats, 1);
  assert.equal(before.totals.assignedQuoteSeconds, 50);
  assert.equal(before.totals.knownAssignedQuoteSeconds, 50);
  assert.equal(before.totals.inspectionSeconds, 7);
  assert.deepEqual(before.requests[0].attempts.map(a => [a.status, a.inspectionSeconds]), [["cancelled", 5], ["verdict", 2]]);
  closeReviewRequests(f.ledger, f.ctx, f.pull.id, { withdrawn: true });
  const after = f.read().totals;
  assert.equal(after.cutoffCensoredSeats, 0);
  assert.equal(after.withdrawnSeats, 2);
  assert.equal(after.abandonedSeats, null);
  const snapshot = reviewLedgerSnapshot(f.ledger, f.ctx.now);
  const attempts = f.study.finish(snapshot);
  attempts[0].demandSeconds = null;
  const incomplete = measureVerificationDemand(snapshot, attempts).totals;
  assert.equal(incomplete.assignedQuoteSeconds, null);
  assert.equal(incomplete.knownAssignedQuoteSeconds, 25);
  assert.equal(incomplete.unknownAssignedQuotes, 1);
});

test("unknown assigned quotes stay unknown and incomplete receipts fail explicitly", () => {
  const f = fixture();
  const job = f.assign();
  f.work(job, 1);
  const snapshot = reviewLedgerSnapshot(f.ledger, f.ctx.now);
  const attempts = f.study.finish(snapshot);
  attempts[0].demandSeconds = null;
  const result = measureVerificationDemand(snapshot, attempts);
  assert.equal(result.totals.assignedQuoteSeconds, null);
  assert.equal(result.totals.unknownAssignedQuotes, 1);
  assert.equal(result.totals.unassignedEffortSeconds, null);
  assert.throws(() => measureVerificationDemand(snapshot, []), /Incomplete verification demand assignments/);
  assert.throws(() => measureVerificationDemand({ ...snapshot, archived: { terminalRequests: 1 } }, attempts),
    /Incomplete verification demand history/);
});

test("native replay opts in without changing historical observation or service", () => {
  const panel = reviewPanel(7, "B");
  const original = nativeRun(panel, true, {});
  const observed = nativeRun(panel, true, { verificationDemand: true });
  assert.equal(original.service.verificationDemand, undefined);
  assert.deepEqual(observed.values, original.values);
  assert.deepEqual(observed.reviewLedger, original.reviewLedger);
  const totals = observed.service.verificationDemand.totals;
  assert.equal(totals.cutoffCensoredSeats, totals.assignedSeats + totals.unassignedSeats);
  assert.equal(totals.inspectionSeconds, observed.service.organization.serviceInspectionSeconds);
  assert.equal(totals.unassignedEffortSeconds, null);
});

test("native independent approvals share one review job per revision", () => {
  const panel = reviewPanel(7, "D");
  const input = { ...panel, rows: [{ ...panel.rows[0], complexity: 1, verificationHours: 1 }] };
  const run = nativeRun(input, true, { verificationDemand: true }, { simulation: { requiredReviewers: 2 } });
  const attempts = run.service.attempts;
  assert.equal(run.reviewLedger.requests[0].required, 2);
  assert.equal(run.reviewLedger.obligations.filter(seat => seat.status === "completed").length, 2);
  assert.equal(attempts.length, 2);
  assert.notEqual(attempts[0].actorId, attempts[1].actorId);
  assert.ok(attempts[0].verdictAt <= attempts[1].assignedAt);
});

test("repository-qualified seats disambiguate matching revision keys", () => {
  const first = fixture("example/one"), second = fixture("example/two");
  first.work(first.assign(), 3);
  const snapshots = [first, second].map(f => reviewLedgerSnapshot(f.ledger, f.ctx.now));
  const attempts = [first, second].flatMap((f, i) => f.study.finish(snapshots[i]));
  assert.equal(snapshots[0].requests[0].key, snapshots[1].requests[0].key);
  const ledger = {
    requests: snapshots.flatMap(s => s.requests),
    obligations: snapshots.flatMap(s => s.obligations.map(ob => ({ ...ob, repositoryId: s.requests[0].repo }))),
    events: snapshots.flatMap(s => s.events),
  };
  const result = measureVerificationDemand(ledger, attempts);
  assert.deepEqual(result.requests.map(r => [r.repositoryId, r.assignedSeats, r.unassignedSeats]),
    [["example/one", 1, 1], ["example/two", 0, 2]]);
  assert.equal(result.totals.inspectionSeconds, 3);
  assert.throws(() => measureVerificationDemand({ ...ledger,
    obligations: ledger.obligations.map(({ repositoryId, ...ob }) => ob) }, attempts),
  /Ambiguous verification demand seat repository/);
});
