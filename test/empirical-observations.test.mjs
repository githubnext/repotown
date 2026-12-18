import assert from "node:assert/strict";
import { test } from "node:test";
import { observe } from "../scripts/empirical/observations.mjs";

const start = "2025-01-01", end = "2025-01-04";
const at = hours => new Date(Date.parse(start) + hours * 3600000).toISOString();
const user = { id: 812345, type: "User", login: "private" };
const bot = { id: 812346, type: "Bot", login: "private[bot]" };
const item = (hour, fields) => ({ created_at: at(hour), user, ...fields });
const review = (hour, actor = { id: bot.id }) => ({ user: actor, submitted_at: at(hour), state: "COMMENTED" });

test("creation cohort includes quiet days, bursts, midnight closures and right-censored stock", () => {
  const o = observe({ start, end, issues: [item(-1), item(0), item(0), item(72), {}], pulls: [
    item(-1, { merged_at: at(1) }), item(0, { merged_at: at(24) }),
    item(1, { closed_at: at(2), merged_at: null }), item(48, { merged_at: at(72) }),
    item(49, { state: "open" }), item(72),
  ] });
  assert.deepEqual(o.daily, [
    { issues: 2, pulls: 2, merges: 0, backlog: 1 },
    { issues: 0, pulls: 0, merges: 1, backlog: 0 },
    { issues: 0, pulls: 2, merges: 0, backlog: 2 },
  ]);
  assert.deepEqual(o.arrivals.issues, { dailyCounts: { 0: 2, 2: 1 }, gapsMinutes: [0], utcHours: { 0: 2 }, utcWeekdays: { 3: 2 } });
  assert.equal(o.coverage.issues.missingCreation, 1);
  assert.equal(o.mergeProbability, 0.5);
  assert.equal(o.resolved, 2);
  assert.deepEqual(o.pulls.map(p => p.ageHours), [24, 1, 24, 23]);
});

test("joint samples distinguish missing reviews, non-response and independent reviewers without identifying actors", () => {
  const o = observe({ start, end, issues: [item(0), item(1, { user: null })], pulls: [
    item(0, { title: "private", number: 912345, additions: 3, deletions: 2, commits: 4, merged_at: at(6),
      reviews: [review(5), review(0, user), review(1), review(3, { id: 812347 }), review(7, { id: 812348 })] }),
    item(0, { user: bot, additions: 10, deletions: 0, revisions: 1, closed_at: at(5), merged_at: null, reviews: [review(2, user)] }),
    item(3, { state: "open", reviews: [{ state: "PENDING" }, review(72)] }),
    item(4, { state: "open", additions: 2, deletions: 1, updated_at: at(74) }),
  ] });
  assert.deepEqual(o.latency, [1, 2]);
  assert.deepEqual(o.collaboration, [2, 1, 0]);
  assert.deepEqual(o.contributions, [4, 1]);
  assert.equal(o.contributors.topShare, 0.8);
  assert.equal(o.contributors.unattributed, 1);
  assert.equal(o.activity.bot.pulls, 1);
  assert.deepEqual(o.pulls.map(p => [p.review, p.lines, p.revisions, p.revisionProxy]), [
    ["observed", 5, 3, true], ["observed", 10, 1, false], ["censored", null, null, false], ["missing", null, null, false],
  ]);
  assert.deepEqual(o.correlations.linesReview, { n: 2, r: 1 });
  assert.deepEqual(o.correlations.linesMerged, { n: 2, r: -1 });
  assert.doesNotMatch(JSON.stringify(o), /private|81234|912345|2025-/);
});

test("CI keeps paired attempt measurements without counting cancellations or future results as successes", () => {
  const run = (hours, conclusion) => item(0, { run_started_at: at(1), updated_at: at(hours), run_attempt: 3, conclusion });
  const { ci } = observe({ start, end, runs: [run(2, "failure"), run(4, "cancelled"), run(72, "success"),
    item(1, { updated_at: at(3), conclusion: "success" }), item(0, { status: "in_progress" })] });
  assert.equal(ci.failureRate, 0.5);
  assert.equal(ci.decided, 2);
  assert.deepEqual(ci.runs.map(r => [r.status, r.durationMinutes, r.retries, r.failed]), [
    ["completed", 60, 2, 1], ["completed", 180, 2, null], ["censored", null, null, null],
    ["completed", null, null, 0], ["censored", null, null, null],
  ]);
});

test("missing sources and unknown dispositions are not zero rates or negative outcomes", () => {
  const o = observe({ start, end, pulls: [item(0, { state: "closed" })] });
  assert.equal(o.daily[0].issues, null);
  assert.equal(o.coverage.runs.available, false);
  assert.equal(o.ci.failureRate, null);
  assert.equal(o.pulls[0].outcome, "unknown");
  assert.equal(o.mergeProbability, null);
  assert.throws(() => observe({ start: "2025-02-30", end }), /UTC/);
  assert.throws(() => observe({ start: end, end }), /positive/);
});
