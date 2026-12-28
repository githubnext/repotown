import assert from "node:assert/strict";
import { test } from "node:test";
import { calibrateRunnerCommons } from "../scripts/empirical/runner-commons.mjs";

const at = seconds => new Date(seconds * 1000).toISOString();
const design = { provenance: "synthetic", cutoff: at(1000), pools: ["gpu"], repositories: ["org/held"] };

function attempt(id, options = {}) {
  const { repo = "org/train", start = 0, number = 1, pool = "linux", jobs = [{}], ...extra } = options;
  return { workflowClass: "build", run: { id, repository: { full_name: repo }, run_attempt: number,
    created_at: at(start), run_started_at: at(start), updated_at: at(start + 100),
    status: "completed", conclusion: "success" }, total_count: jobs.length,
    jobs: jobs.map((job, i) => ({ id: `${id}-${number}-${i}`, run_id: id, run_attempt: number, runner_pool: pool,
      created_at: at(start), started_at: at(start + 10), completed_at: at(start + 30),
      status: "completed", conclusion: "success", ...job })), ...extra };
}
const panel = (...rows) => ({ design, attempts: [...rows,
  attempt(100, { pool: "gpu" }), attempt(101, { repo: "Org/Held" }), attempt(102, { start: 1000 })] });

test("fits job demand separately from observed and explicit eligibility waits by workflow class", () => {
  const a = attempt(1, { changedFiles: 2, jobs: [{ runner_eligible_at: at(7) }, { conclusion: "skipped" }] });
  const b = attempt(2, { changedFiles: 5, jobs: [{ completed_at: at(40) },
    { conclusion: "cancelled", started_at: null, run_started_at: at(1) },
    { conclusion: "timed_out" }, { completed_at: null }] });
  const retry = attempt(2, { number: 2, start: 100 });
  const { fit, validation } = calibrateRunnerCommons(panel(a, retry, b,
    attempt(3, { workflowClass: "release", jobs: [{ completed_at: at(90) }] })));
  assert.deepEqual(fit.release.durationSeconds.samples, [80]);
  assert.deepEqual(fit.build.durationSeconds, { samples: [20, 30, 20], censored: 2, missing: 1 });
  assert.deepEqual(fit.build.observedQueueSeconds, [10, 10, 10, 10, 10]);
  assert.deepEqual(fit.build.eligibleWaitSeconds, [3]);
  assert.deepEqual(fit.build.fanOut, [1, 4, 1]);
  assert.deepEqual(fit.build.retries, [0, 1]);
  assert.equal(fit.build.retryRate, .5);
  assert.deepEqual(fit.build.cancellation, { decided: 6, rate: 1 / 6 });
  assert.deepEqual(fit.build.correlations.filesDuration, { n: 2, r: 1 });
  assert.deepEqual(fit.build.correlations.fanOutRetries, { n: 2, r: 1 });
  assert.equal(validation.later.build.wasserstein.eligibleWaitSeconds, null);
  assert.equal(validation.later.build.retryRateError, .5);
});

test("withholds entire mixed-pool chains, repositories and later runs before fitting", () => {
  const train = attempt(1);
  const expected = calibrateRunnerCommons(panel(train)).fit;
  const input = panel(train, attempt(2), attempt(2, { number: 2, start: 100, pool: "gpu" }),
    attempt(3, { repo: "ORG/HELD", start: 1200, workflowClass: "unseen" }),
    attempt(4, { start: 900 }), attempt(5, { number: 2 }), attempt(6, { total_count: 2 }),
    attempt(7, { pool: null }), attempt(8), attempt(8, { number: 2, start: 1000 }));
  const { fit, validation, excluded } = calibrateRunnerCommons(input);
  assert.deepEqual(fit, expected);
  assert.deepEqual(excluded, { crossingCutoff: 2, incomplete: 1, truncated: 1, unknownPool: 1 });
  assert.equal(validation.pools.build.attempts, 3);
  assert.equal(validation.pools.build.wasserstein.retries, .5);
  assert.equal(validation.repositories.build.runs, 1);
  assert.equal(validation.repositories.unseen.abstain, "unseen workflow class");
  assert.equal(validation.later.unseen.runs, 1);
  assert.throws(() => calibrateRunnerCommons({ ...input, design: { ...design, pools: ["absent"] } }), /whole-pool/);
});

test("joins authorized GH-AW attempts once and keeps linked objectives out of training", () => {
  const uas = id => [{ type: "workflow.info", timestamp: at(1), data: { repository: "org/train",
    runId: id, runAttempt: 1, rootObjective: "private-root", superseded: true } },
  { type: "user.message", data: { text: "private" } }];
  const cao = id => ({ "runtime-repository": "org/train", run: String(id), "run-attempt": 1,
    "started-at": at(1), "completed-at": at(95), "root-objective": "private-root" });
  const a = attempt(1, { uas: uas(1), cao: cao(1) });
  assert.throws(() => calibrateRunnerCommons(panel(a)), /authorization/);
  const authorized = (...rows) => calibrateRunnerCommons({ ...panel(...rows), design: { ...design, authorizedLineage: true } });
  const report = authorized(a);
  assert.deepEqual(report.fit.build.lineage, { uas: 1, cao: 1, linked: 1, superseded: 1 });
  assert.deepEqual(report.fit.build.durationSeconds.samples, [20]);
  assert(!/private|org\/train/.test(JSON.stringify(report)));
  const linked = authorized(a, attempt(2, { cao: cao(2) }));
  assert.equal(linked.fit.build.uncertainty.duration.blocks, 1);
  assert.equal(linked.fit.build.uncertainty.duration.interval95, null);
  assert.equal(linked.sources.cao.records, 2);
  const held = authorized(a, attempt(2, { cao: cao(2), pool: "gpu" }), attempt(3));
  assert.equal(held.fit.build.lineage.linked, 0);
  assert.equal(held.validation.pools.build.runs, 3);
  assert.throws(() => authorized({ ...a, cao: cao(2) }), /Mismatched GH-AW/);
});

test("rejects duplicated jobs, mismatched retries and impossible eligibility rather than fabricating waits", () => {
  const check = job => calibrateRunnerCommons(panel(attempt(1, { jobs: [{}, job] })));
  assert.throws(() => check({ id: "1-1-0" }), /duplicate job/);
  assert.throws(() => check({ run_attempt: 2 }), /Mismatched job/);
  assert.throws(() => check({ runner_eligible_at: at(11) }), /chronology/);
});

test("preserves ARC gauge gaps and lifecycle boundaries without leaking held pools or future evidence", () => {
  const arc = (pool, t, busy) => ({ runner_pool: pool, timestamp: at(t), gha_busy_runners: busy });
  const event = (id, phase, t, pool = "linux") =>
    ({ lifecycle_id: id, event: phase, timestamp: at(t), runner_pool: pool });
  const input = { ...panel(attempt(1)), design: { ...design, sources: { arcMetrics: "scrapes-v2" } },
    arcMetrics: [arc("linux", 1, 0), arc("linux", 2, null), arc("mac", 2, 2), arc("gpu", 1, 8),
      arc("linux", 1000, 10), arc(null, 4, 1)],
    runnerEvents: [event("private", "ready", 12), event("private", "requested", 2),
      event("private", "termination_requested", 20), event("private", "terminated", 24),
      event(2, "requested", 30), event(3, "requested", 900), event(3, "terminated", 1000),
      event(4, "requested", 1, "gpu"), event(4, "ready", 50, "gpu")] };
  const { evidence: { arcMetrics, runnerEvents }, sources } = calibrateRunnerCommons(input);
  assert.deepEqual(sources.arcMetrics, { provenance: "scrapes-v2", records: 6 });
  assert.equal(sources.durations.records, null);
  assert.deepEqual(arcMetrics.fit.fleet.gha_busy_runners, {
    samples: [0, 2], missing: 1, blocks: 2, mean: 1, interval95: [0, 2]
  });
  assert.equal(arcMetrics.fit.fleet.gha_registered_runners.mean, null);
  assert.equal(arcMetrics.excluded.unknownPool, 1);
  assert.equal(arcMetrics.validation.pools.fleet.gha_busy_runners.wasserstein, 7);
  assert.equal(arcMetrics.validation.later.fleet.gha_busy_runners.mean, 10);
  assert.equal(runnerEvents.excluded.crossingCutoff, 1);
  assert.deepEqual(runnerEvents.fit.fleet.provisioningSeconds.samples, [10]);
  assert.equal(runnerEvents.fit.fleet.provisioningSeconds.missing, 1);
  assert.equal(runnerEvents.fit.fleet.terminationSeconds.mean, 4);
  assert.equal(runnerEvents.fit.fleet.lifetimeSeconds.mean, 22);
  assert.equal(runnerEvents.validation.pools.fleet.provisioningSeconds.mean, 49);
  assert(!JSON.stringify(runnerEvents).includes("private"));
  assert.throws(() => calibrateRunnerCommons({ ...input, runnerEvents: [event(1, "ready", 4),
    event(1, "requested", 9)] }), /chronology/);
  assert.throws(() => calibrateRunnerCommons({ ...input, arcMetrics: [arc("linux", 2, -1)] }), /gauge/);
});

test("keeps historical schedules and duration summaries separate from attempts and validation", () => {
  const history = { repository: "org/train", workflowClass: "build", runner_pool: "linux" };
  const duration = (id, start, extra = {}) => ({ ...history, id, started_at: at(start),
    duration_seconds: 45, conclusion: "success", ...extra });
  const report = calibrateRunnerCommons({ ...panel(attempt(1), attempt(2, { jobs: [{}, {}] })),
    schedules: [{ ...history, id: 1, scheduled_at: at(0), created_at: at(5) },
      { ...history, id: 2, scheduled_at: at(15) }, { ...history, id: 3, scheduled_at: at(1000) }],
    durations: [duration(1, 1), duration(2, 45, { conclusion: "cancelled" }), duration(3, 90, { duration_seconds: null }),
      duration(4, 990), duration(5, 1000), duration(6, 1, { repository: "ORG/HELD" }),
      duration(7, 1, { runner_pool: "gpu" })] });
  assert.equal(report.fit.build.uncertainty.duration.blocks, 2);
  assert.deepEqual(report.fit.build.durationSeconds.samples, [20, 20, 20]);
  const { schedules, durations } = report.evidence;
  assert.deepEqual(schedules.fit.build.dispatchDelaySeconds.samples, [5]);
  assert.equal(schedules.fit.build.dispatchDelaySeconds.missing, 1);
  assert.equal(schedules.validation.later.build.dispatchDelaySeconds.wasserstein, null);
  assert.deepEqual(durations.fit.build.durationSeconds.samples, [45]);
  assert.equal(durations.fit.build.durationSeconds.interval95, null);
  assert.equal(durations.fit.build.censored.mean, 1 / 3);
  assert.equal(durations.excluded.crossingCutoff, 1);
  for (const cohort of Object.values(durations.validation)) assert.equal(cohort.build.durationSeconds.observed, 1);
});
