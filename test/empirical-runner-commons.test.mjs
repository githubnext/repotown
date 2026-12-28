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
