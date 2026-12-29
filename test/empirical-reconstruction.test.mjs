import assert from "node:assert/strict";
import test from "node:test";
import { continuation } from "../public/cracktro/studies/continuation-model.js";
import { forecastDesign } from "../public/forecast/design.js";
import { asOf, ingest } from "../scripts/empirical/receipts.mjs";
import { boundary, ensemble, partitions, population, reconstruct, residual } from "../scripts/empirical/reconstruction.mjs";
import { development, forecastSpec, freezeOrigin, report, scoreOrigin } from "../scripts/empirical/continuation.mjs";
import { components, measure, paired } from "../scripts/empirical/continuation-metrics.mjs";
import { publicPanel, referencePanel } from "../scripts/empirical/reconstruction-study.mjs";

const key = "private-study-key-test";
const repo = "new-co/opportunities";
const batch = events => ({ source: "enterprise", repo, events, observedAt: 1 });
const github = { source: "github", repo, observedAt: 4 };

test("overlapping receipts, late corrections and retractions invalidate only affected snapshot suffixes", () => {
  const event = { kind: "issue", object: 9, type: "arrive", at: 0, actor: "sensitive-user" };
  const priority = { ...event, type: "priority", eventId: "priority", at: 2, observedAt: 3, priority: 3 };
  const initial = ingest([batch([priority, event])], key);
  const bank = [];
  const early = reconstruct(asOf(initial, 5), bank, 1);
  assert.equal(early.open[0].priority, 3);
  const update = batch([event, { ...priority, observedAt: 6, priority: 4 },
    { ...priority, observedAt: 8, retracted: true }, { ...event, type: "work", at: 1, observedAt: 5 }]);
  const revised = ingest([update], key, initial);
  assert.deepEqual(ingest([update], key, revised), revised);
  assert.deepEqual(reconstruct(asOf(revised, 5), bank), early);
  const later = reconstruct(asOf(revised, 7), bank, 1);
  assert.deepEqual(later, reconstruct(asOf(revised, 7)));
  assert.equal(later.open[0].priority, 4);
  assert.equal(later.open[0].service, 1);
  assert.equal(reconstruct(asOf(revised, 9), bank).open[0].priority, null);
  const conflict = ingest([batch([{ ...priority, observedAt: 6, priority: 8 }])], key, revised);
  assert.equal(asOf(conflict, 7).conflicts.length, 1);
  assert.throws(() => ingest([], key + "other", initial), /Incompatible/);
  assert.doesNotMatch(JSON.stringify(revised), /sensitive-user|opportunities|private-study/);
});

test("GitHub snapshots retain dated review decisions, commits and dismissals, never current lists", () => {
  const pull = { number: 8, created_at: 0, user: { id: 7 }, requested_reviewers: [{ id: 99 }], assignees: [{ id: 8 }],
    merged_at: 20, closed_at: 20, updated_at: 21, priority: 91, title: "private title",
    commits: [{ sha: "hidden-sha", author: { id: 7 }, created_at: 1 }],
    reviews: [{ id: 10, submitted_at: 2, state: "APPROVED", user: { id: 1 } },
      { id: 11, submitted_at: 4, state: "CHANGES_REQUESTED", user: { id: 2 } }],
    timeline: [{ event: "review_requested", requested_reviewer: { id: 3 }, created_at: 2 },
      { event: "review_dismissed", created_at: 6, dismissed_review: { review_id: 10 } },
      { event: "merged", actor: { id: 7 }, created_at: 20 }, { event: "closed", created_at: 20 }] };
  const store = ingest([{ ...github, pulls: [pull] }], key);
  const { open: [item], people } = reconstruct(asOf(store, 5));
  assert.deepEqual([item.age, item.approvals.length, item.changes.length, item.requested.length,
    item.assignees.length, item.priority, Object.keys(people).length], [5, 1, 1, 1, 0, null, 4]);
  assert.ok(item.commit);
  assert.equal(reconstruct(asOf(store, 7)).open[0].approvals.length, 0);
  assert.deepEqual(asOf(store, 22).events.filter(e => e.at === 20).map(e => e.type), ["complete"]);
  assert.doesNotMatch(JSON.stringify(store), /private title|hidden-sha/);
  assert.deepEqual(asOf(ingest([{ ...github, pulls: [{ ...pull, observedAt: 22 }] }], key), 5).events, []);
});

test("provider fixtures project only supported fields; sessions do not assert workflow success", () => {
  const cao = { source: "cao", authorized: true, observedAt: 4, attempts: [{ "runtime-repository": repo,
    run: 77, "run-attempt": 1, "started-at": 0, "completed-at": 3600000, conclusion: "failure" }] };
  const uas = { source: "uas", authorized: true, observedAt: 4, recordings: [[
    { type: "workflow.info", data: { repository: repo, runId: 78, runAttempt: 1, startedAt: 0 } },
    { type: "session.start", timestamp: "1970-01-01T00:00:00Z", data: { sessionId: "private-session" } },
    { type: "user.message", data: { content: "private prompt" } },
    { type: "session.shutdown", timestamp: 3600000, data: { sessionId: "private-session" } },
    { type: "workflow.job_result", timestamp: 7200000, observedAt: 6, data: { jobId: 90, result: "success" } },
  ]] };
  assert.throws(() => ingest([{ ...cao, authorized: false }], key), /authorization/);
  const store = ingest([cao, uas,
    { ...github, source: "linear", items: [{ id: "x", createdAt: 0 }] },
    { ...github, source: "jira", items: [{ key: "x", fields: { created: 1, resolutiondate: 3 } }] },
    { ...github, source: "azure", items: [{ id: "x", fields: { "System.CreatedDate": 2 } }],
      pipelines: [{ id: 1, queueTime: 0, startTime: 1, finishTime: 3, result: "succeeded" }] }], key);
  assert.doesNotMatch(JSON.stringify(store), /private prompt|private-session/);
  const state = reconstruct(asOf(store, 5));
  assert.equal(state.open.filter(i => i.kind === "external").length, 2);
  assert.equal(state.executions.filter(e => e.result === "success").length, 1);
  assert.equal(state.executions.filter(e => e.type === "shutdown").length, 1);
  assert.equal(state.executions.find(e => e.type === "shutdown").at, 1);
  assert.equal(state.open.filter(i => i.kind === "workflow" && i.phase === "running").length, 1);
  assert.equal(reconstruct(asOf(store, 7)).executions.filter(e => e.result === "success").length, 2);
  assert.equal(state.executions.filter(e => e.result === "failure").length, 1);
  const overlap = ingest([{ ...github, runs: [{ id: 77, run_started_at: 0, completed_at: 1, conclusion: "failure" }] }], key, store);
  const combined = asOf(overlap, 5).events.filter(e => e.result === "failure");
  assert.equal(combined.length, 1);
  assert.equal(combined[0].provenance.length, 2);
  assert.throws(() => ingest([{ ...github, source: "linear", pipelines: [] }], key), /Unsupported/);
});

test("a restored lease blocks only compatible jobs; the approved pull waits for both children, without fresh intake", () => {
  const store = ingest([{ ...github, runners: [{ id: 1, capacity: 1, at: 0, labels: ["linux"] },
    { id: 2, capacity: 1, at: 0, labels: ["other"] }, { id: 3, capacity: 0, at: 0, labels: ["linux"] }],
  pulls: [{ number: 4, created_at: 0, user: { id: 71 },
    reviews: [{ id: 8, user: { id: 2 }, submitted_at: 4, state: "APPROVED" }] }],
  runs: [{ id: 21, created_at: 3, run_started_at: 4, pull_requests: [{ number: 4 }],
    jobs: [{ id: 7, created_at: 3, started_at: 4, runner_id: 1, labels: ["linux"] }, { id: 8, created_at: 5, labels: ["linux"] }] }] }], key);
  const state = reconstruct(asOf(store, 9));
  const lane = Object.values(state.resources).find(r => r.occupancy);
  assert.equal(lane.contenders, 1);
  assert.deepEqual(state.open.find(i => i.phase === "queued").eligible, [lane.id]);
  const initial = ensemble(state, 1, 71).draws[0], run = continuation(initial, [], {}, 2);
  for (let i = 0; i < 15; i++) run.step();
  const events = run.evidence();
  assert.equal(events.some(e => ["arrive", "open", "approve", "submit"].includes(e.type)), false);
  const finishes = events.filter(e => e.type === "finish" && e.objects[0].kind === "job");
  assert.equal(finishes.length, 2);
  assert.equal(events.find(e => e.type === "start").at, finishes[0].at);
  assert.ok(events.find(e => e.type === "complete").at >= finishes[1].at);
  const observed = measure(initial, events, 15, "actions", ["submit", "start", "finish", "capacity"]);
  assert.equal(observed.observations.throughput, 1);
  assert.equal(observed.observations.backlog, 0);
  assert.ok(observed.observations.utilization <= .5);
});

test("competing outcomes use delayed risk sets and retain the censored residual tail", () => {
  const samples = [{ entry: 0, exit: 1, cause: "success" }, { entry: 0, exit: 3, cause: "failure" },
    { entry: 2, exit: 3, cause: "success" }, { entry: 0, exit: 5, cause: null }, { entry: 4, exit: 6, cause: null }];
  const r = residual(samples, 2);
  assert.deepEqual(r.distribution, [{ remaining: 1, cause: "failure", mass: 1 / 3 }, { remaining: 1, cause: "success", mass: 1 / 3 }]);
  assert.ok(Math.abs(r.tail - 1 / 3) < 1e-12);
  assert.equal(residual(samples, 6).tail, 1);
  const job = { kind: "job", object: 1 };
  const state = reconstruct(asOf(ingest([batch([{ ...job, at: 0, type: "submit" },
    { ...job, at: 8, type: "start", elapsed: 2 }])], key), 10));
  const law = ensemble(state, 1, 71).lifetime[state.open[0].id];
  assert.deepEqual([law.truncated, law.censored, law.elapsed], [1, 1, 4]);
});

test("review eligibility, activity, affiliation and working hours are distinct, including after silence", () => {
  const person = { actor: 2, object: 2, kind: "actor" };
  const store = ingest([batch([{ ...person, at: 0, type: "join", team: 5 }, { ...person, at: 1, type: "responsible" },
    { ...person, at: 2, type: "calendar", calendar: [false, false] },
    { ...person, at: 3, type: "leave", team: 5, observedAt: 72 }])], key);
  const state = reconstruct(asOf(store, 71));
  const profile = population(state).contributors[0];
  assert.equal(profile.active, true);
  assert.deepEqual(profile.eligible, state.repositories);
  assert.equal(profile.lastSeen, null);
  assert.deepEqual(ensemble(state, 2, 41, true).draws[0].actors[0].calendar, [false, false]);
  assert.equal(ensemble(reconstruct(asOf(store, 73)), 2, 41).draws[0].actors.length, 0);
});

test("only announced environmental changes and projected submissions cross an Actions boundary", () => {
  const store = ingest([{ ...github, runs: [{ id: 1, created_at: 10, run_started_at: 11, completed_at: 18,
    conclusion: "failure", jobs: [{ id: 31, created_at: 10 }] }] }, batch([
    { type: "capacity", at: 12, kind: "runner", object: 1, capacity: 1 },
    { type: "policy", at: 14, kind: "policy", object: 2, approvals: 2, observedAt: 13 }])], key);
  const plan = boundary("actions");
  const p = partitions(store, 9, 24, plan, ["retries"]);
  assert.deepEqual(p.feedback, ["retries"]);
  assert.deepEqual(p.schedule.map(e => e.type), ["capacity"]);
  assert.deepEqual(p.incoming.map(i => [i.type, i.at, i.kind]), [["submit", 10, "workflow"]]);
  assert.doesNotMatch(JSON.stringify(p), /failure/);
  assert.throws(() => partitions(store, 9, 24, { ...plan, injected: ["submit", "finish"] }), /unsafe/);
});

test("an announced reviewer joins, acquires responsibility and becomes available in separate slots", () => {
  const author = { actor: 1, object: 1, kind: "actor", actorType: "person" };
  const reviewer = { ...author, actor: 2, object: 2 };
  const store = ingest([batch([
    { ...author, type: "join", team: 5, at: 0 },
    { kind: "pull", object: 8, actor: 1, type: "open", at: 1 },
    { ...reviewer, type: "join", team: 7, at: 5 },
    { ...reviewer, type: "calendar", calendar: [false], at: 5 },
    { ...reviewer, type: "responsible", at: 6 },
    { ...reviewer, type: "calendar", calendar: [true], at: 7 },
    { ...reviewer, type: "join", team: 5, at: 9 },
  ])], key);
  const { prefix, schedule } = partitions(store, 4, 12, boundary("review"));
  const initial = ensemble(reconstruct(prefix), 1, 45, true).draws[0];
  assert.equal(initial.actors.length, 1);
  const run = continuation(initial, [], { schedule }, 44);
  for (let h = 4; h < 12; h++) run.step();
  assert.equal(run.evidence().find(e => e.type === "approve").at, 7);
  const measured = measure(initial, run.evidence(), 8, "review", ["open", "approve", "complete"], schedule);
  assert.equal(measured.observations.crossTeam, 1);
  assert.equal(measured.observations.throughput, 1);
});

test("zero capacity keeps an exogenous workflow queued across a day until the announced expansion", () => {
  const store = ingest([{ ...github, runners: [{ id: 1, capacity: 0, at: 0 }, { id: 1, capacity: 1, at: 25 }],
    runs: [{ id: 8, created_at: 23, completed_at: 50, conclusion: "failure" }] }], key);
  const { prefix, incoming, schedule } = partitions(store, 22, 32, boundary("actions"));
  const initial = ensemble(reconstruct(prefix), 1, 42).draws[0];
  const run = continuation(initial, incoming, { schedule, service: 2, question: "actions" }, 15);
  for (let i = 0; i < 10; i++) run.step();
  assert.deepEqual(run.evidence().map(e => [e.type, e.at]), [["submit", 23], ["start", 25], ["finish", 27]]);
  assert.equal(run.read().workflows, 1);
  assert.equal(run.read().reviews, 0);
});

test("mutating embedded conclusions, eventual merge times and assignments leaves the fitted forecast byte-identical", () => {
  const scenario = changed => {
    const coverage = [{ start: 0, end: 72, status: "complete", types: ["open", "complete", "approve", "start", "finish"] }];
    const pulls = Array.from({ length: 6 }, (_, number) => ({ number, created_at: 2 + number * 10,
      merged_at: number < 4 ? number * 10 + 6 : changed ? 70 : 56,
      updated_at: 57, priority: changed ? 5 : 1, requested_reviewers: [{ id: changed ? 211 : 222 }],
      timeline: [{ event: "review_requested", requested_reviewer: { id: changed ? 13 : 14 }, created_at: 59 }] }));
    const runs = [{ id: 10, created_at: 32, run_started_at: 45, completed_at: changed ? 58 : 62,
      conclusion: changed ? "failure" : "success" }];
    return { start: 0, end: 72, horizons: [24], plan: boundary("review"),
      store: ingest([{ ...github, coverage, pulls, runs }], key) };
  };
  const frozen = freezeOrigin(scenario(false), 48);
  assert.equal(frozen.status, "complete");
  assert.deepEqual(freezeOrigin(scenario(true), 48), frozen);
  assert.notDeepEqual(scoreOrigin(frozen, scenario(true)), scoreOrigin(frozen, scenario(false)));
});

test("protected mutations cannot change training, state, posterior or predictions, but do change independent scoring", () => {
  const panel = { ...publicPanel(), horizons: [24] }, origin = 72;
  const before = freezeOrigin(panel, origin);
  const future = { ...github, observedAt: 80, pulls: [{ number: 999, created_at: 1, requested_reviewers: [{ id: 812 }],
    priority: 999, updated_at: 65, timeline: [{ event: "assigned", created_at: 55, assignee: { id: 123 } }] }],
  runs: [{ id: 666, created_at: 55, completed_at: 88, conclusion: "failure" }] };
  const extra = ingest([future, batch([
    { type: "join", kind: "team", team: 1, actor: 10, object: 1, at: 3, observedAt: 73 },
    { type: "capacity", kind: "runner", capacity: 8, object: 1, at: 73, observedAt: 73 },
    { type: "policy", kind: "policy", approvals: 3, object: 1, at: 73, observedAt: 73 },
  ])], key);
  const altered = { ...panel, store: { ...panel.store, events: [...extra.events, ...panel.store.events.filter(e =>
    e.at < origin || e.type !== "complete")] } };
  assert.equal(before.status, "complete");
  assert.ok(forecastDesign(forecastSpec(before)));
  assert.deepEqual(freezeOrigin(altered, origin), before);
  const scored = scoreOrigin(before, panel);
  assert.notEqual(scoreOrigin(before, altered).rows[0].actual, scored.rows[0].actual);
  assert.equal(scored.rows[0].details.reviews.actual, null);
  const aggregate = report([scored], panel.source);
  assert.doesNotMatch(JSON.stringify(aggregate), /[a-f0-9]{32}|protectedDigest|posteriors|objects|eventId/);
  const removed = { ...panel, store: { ...panel.store, events: panel.store.events.filter(e => e.at < origin) } };
  assert.throws(() => scoreOrigin(before, removed), /Changed frozen partition: demand/);
  const gap = { ...panel, store: { ...panel.store, coverage: panel.store.coverage.map(c => ({ ...c, end: 83 })) } };
  assert.deepEqual(scoreOrigin(before, gap).unsupported, [24]);
});

test("rolling origins reconstruct privileged partial work, withhold the capacity change and isolate discovery", () => {
  const panel = referencePanel(), bank = [];
  for (const origin of panel.origins) {
    const { prefix, schedule } = partitions(panel.store, origin, origin + 672, panel.plan);
    const state = reconstruct(prefix, bank);
    assert.deepEqual(state, reconstruct(prefix));
    assert.equal(state.open.filter(i => i.kind !== "job").length, panel.truth[origin].backlog);
    assert.equal(state.open.filter(i => i.phase === "running").length, panel.truth[origin].running.length);
    assert.deepEqual(schedule, []);
  }
  const dev = development(panel);
  assert.deepEqual(development({ ...panel, truth: null, store: { ...panel.store,
    events: panel.store.events.filter(e => e.at < panel.origins[0]) } }), dev);
  assert.ok(dev.observed > 0 && dev.simulated.every(n => n === 0));
  const wide = paired(panel.origins.map((origin, value) => ({ origin, value })), 672, 1);
  assert.equal(wide.interval, null);
  const crossed = Array.from({ length: 8 }, (_, i) => ({ initial: i & 1, parameter: i >> 1 & 1, random: i >> 2, throughput: i }));
  assert.deepEqual(components(crossed), { initialization: .25, parameter: 1, simulation: 4, interactions: 0 });
});
