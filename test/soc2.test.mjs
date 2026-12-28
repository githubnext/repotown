import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { toEvidence } from "../src/engine/soc2-evidence.js";
import { check, checkTown, evaluate } from "../src/engine/soc2.js";
import { createEcosystem } from "../src/engine/ecosystem/simulation.js";
import { fromRest } from "../src/engine/github.js";
import { emptyCity } from "../src/engine/picker.js";
import { STARTERS } from "../src/engine/playbooks/manifest.js";
import { groupEpisodes } from "../src/engine/related.js";
import { createTrace } from "../src/engine/trace.js";
import { soc2Monitor } from "../src/engine/ui/soc2.js";
import { toState } from "../src/engine/workflow.js";
import { createWorld } from "../src/engine/world.js";
import { compile } from "../src/server/history.mjs";
import { toCityData } from "../src/server/real.mjs";

const violations = a => check(a).findings.filter(f => f.outcome === "violation").map(f => f.rule);
const repo = "demo/city";
const fixture = data => createWorld({ name: repo, host: false, ...data }, { seed: 7, economy: false }, { playbooks: false });
const snapshot = (world, record) => { world.step(); record.stop(); return record.snapshot(); };
const ghec = { from: "2025-10", through: "2026-03", asOf: "2026-12-28" };
const review = { report: "ghec-soc2-2026-03", by: "risk-team", reviewedOn: "2026-06-10", authorized: true,
  scopeAccepted: true, opinionAccepted: true, exceptionsAddressed: true, customerControlsMapped: true, subservicesAssessed: true };
const requiredChecks = ["test", "review", "skipped", "empty"].map(job => ({ workflow: "ci", job }));

function checkedMerge(board = true) {
  const data = { ...emptyCity(repo), runs: [{ id: "ci", status: "success", workflow: {
    on: ["pull_request"], permissions: ["contents:read"], jobs: [
      { id: "test", steps: ["test"], strategy: { matrix: { node: ["22", "24"] } } },
      { id: "review", continueOnError: true, steps: [{ step: "test", outcome: "failure" }] },
      { id: "skipped", if: false, steps: ["test"] },
      { id: "empty", steps: [{ step: "test", if: false }] },
    ],
  } }] };
  const w = createWorld(data, { seed: 4, step: 1 / 72, simulation: { meetings: [], flakePercent: 0, actions: { capacity: 5, stepSeconds: 5 } } });
  if (board) w.playbooks.enable(STARTERS.find(b => b.id === "town.code"), ["ducky"]);
  const next = toState(w.model);
  next.pulls.push({ id: "p", author: "mona", work: { head: "new", regions: ["a"] } });
  w.update(next);
  for (let i = 0; i < 15; i++) w.step();
  assert.equal(w.resolve("p").checks, "success");
  // Start after the job events: the gate itself has to carry the frozen results.
  const t = createTrace(w);
  assert.ok(w.approve("p", "You") && w.merge("p", "You"));
  return snapshot(w, t);
}

test("required jobs at promotion use the exact workflow and head even under an aggregate green result", () => {
  const named = a => evaluate(a).filter(r => r.rule === "namedCheck").map(r => r.outcome);
  for (const board of [false, true]) {
    const recording = checkedMerge(board);
    assert.deepEqual(violations(toEvidence(recording)), []);
    const a = toEvidence(recording, { policy: { requiredChecks } });
    const m = a.merges[0];
    assert.equal(m.jobChecks.length, 5);
    assert.deepEqual(named(a), ["supported", "violation", "gap", "gap"]);
    assert.deepEqual(violations(a), ["namedCheck"]);
    assert.equal(check(a).findings[0].evidence.required.job, "review");
    const pin = m.pin;
    m.pin = null;
    assert.deepEqual(named(a), ["gap", "gap", "gap", "gap"]);
    m.pin = pin;
    m.jobChecks[1].conclusion = "neutral";
    m.jobChecks[2].head = "previous";
    assert.deepEqual(named(a), ["gap", "gap", "gap", "gap"]);
    m.jobChecks[1].conclusion = "failure";
    assert.equal(named(a)[0], "violation");
    m.jobChecks[2].head = "new";
    m.jobChecks[2].workflow = "other";
    assert.equal(named(a)[1], "gap");
    m.pin = ["opening", "other"];
    assert.equal(named(a)[0], "gap");
    m.jobChecks = [];
    assert.deepEqual(named(a), ["gap", "gap", "gap", "gap"]);
  }
  assert.throws(() => toEvidence({ name: repo }, { policy: { requiredChecks: requiredChecks.concat(requiredChecks) } }), /duplicate/);
});

test("ready-for-review checks use the latest automatic attempt, not a superseded success", () => {
  const policy = { requiredChecks: [requiredChecks[0]] };
  for (const board of [false, true]) {
    const w = createWorld({ ...emptyCity(repo), runs: [{ id: "ci", workflow: {
      on: ["ready_for_review"], permissions: ["contents:read"], jobs: ["test"],
    } }] }, { seed: 4, step: 1 / 72, simulation: { meetings: [], flakePercent: 0, actions: { stepSeconds: 5 } } });
    if (board) w.playbooks.enable(STARTERS.find(b => b.id === "town.code"), ["ducky"]);
    const next = toState(w.model);
    next.pulls.push({ id: "p", state: "draft", author: "mona", work: { head: "new", regions: ["a"] } });
    w.update(next);
    w.step();
    next.pulls[0].state = "open";
    w.update(next);
    for (let i = 0; i < 15; i++) w.step();
    assert.equal(w.resolve("p").checks, "success");
    if (!board) w.actions.rerun("run:1");
    const trace = createTrace(w);
    assert.ok(w.approve("p", "You") && w.merge("p", "You"));
    const a = toEvidence(snapshot(w, trace), { policy });
    assert.equal(evaluate(a).find(r => r.rule === "namedCheck").outcome, board ? "supported" : "gap");
  }
});

test("partial job lists cannot substantiate an entire matrix or hide a retained failure", () => {
  const trace = checkedMerge();
  const gate = trace.frames.flatMap(f => f.events).find(e => e.type === "pull:merged").gate;
  gate.jobChecks.splice(1, 1);
  const a = toEvidence(trace, { policy: { requiredChecks } });
  assert.match(a.gaps[0], /partial-job-list/);
  assert.deepEqual(evaluate(a).filter(r => r.rule === "namedCheck").map(r => r.outcome), ["gap", "violation", "gap", "gap"]);
});

test("monitor rollover drops old promotions without treating their snapshots as gate evidence", () => {
  const w = fixture({ pulls: [{ id: "p", checks: "success", author: "mona", work: { head: "new" } }] });
  const monitor = soc2Monitor(w, w.episodes);
  monitor.scan();
  w.on("*", monitor.observe);
  assert.ok(w.approve("p", "You") && w.merge("p", "You"));
  w.step();
  assert.equal(monitor.scan().coverage.observedChanges, 1);
  for (let i = 0; i < 201; i++) w.emit("git:commit-push", { branch: "topic", head: `rev${i}` });
  w.step();
  const report = monitor.scan();
  assert.deepEqual(report.coverage.limitations, ["monitor:bounded-history"]);
  assert.equal(report.coverage.observedChanges, 0);
  assert.deepEqual(report.timeline, []);
  assert.deepEqual(report.population, ["snapshot"]);
});

test("coverage separates sampled time, excluded events, unique changes, expected activity and evaluation counts", () => {
  const w = fixture({ pulls: [{ id: "old", state: "merged" }, { id: "open" }] });
  const record = createTrace(w, { trigger: { type: "git:commit-push" }, interval: 60 });
  for (let i = 0; i < 5; i++) w.step();
  w.emit("git:commit-push", { branch: "feature", head: "not-main", text: "never export this" });
  w.emit("git:commit-push", { branch: "main", head: "new" });
  w.emit("workflow:delivered", { output: "session" });
  w.step();
  for (let i = 0; i < 50; i++) w.step();
  const replay = snapshot(w, record);
  const policy = { expectedChanges: [{ repo, kind: "merge", id: "old" }, { repo, kind: "push", id: "new" },
    { repo: "other/city", kind: "push", id: "new" }] };
  const a = toEvidence({ complete: true, replay }, { policy });
  assert.doesNotMatch(JSON.stringify(a), /never export this/);
  assert.deepEqual(a.gaps, []);
  assert.deepEqual(check(a).coverage, {
    recording: { firstTime: replay.frames[0].time, lastTime: w.time, frames: 3, trigger: "git:commit-push", reason: "stopped", diagnoseComplete: true },
    excluded: { unmergedPulls: 1, nonDefaultPushes: 1, unclassifiedPushes: 0, sessionDeliveries: 1 }, limitations: [],
    records: 2, distinctChanges: 2, observedChanges: 1, expectedChanges: 3, missingChanges: 2, evaluations: 10,
  });
  assert.deepEqual(check(a).findings.filter(f => f.rule === "coverage").map(f => f.evidence.expected),
    [policy.expectedChanges[0], policy.expectedChanges[2]]);
  assert.equal(check(a).status, "inconclusive");
  assert.deepEqual(toEvidence({ complete: false, replay }).gaps, ["trace:incomplete"]);
  replay.reason = "limit";
  assert.deepEqual(toEvidence(replay).gaps, ["trace:incomplete"]);
  assert.throws(() => check({ ...a, recording: { ...a.recording, lastTime: 0 } }), /recording/);
});

test("GHEC listings, dated reliance decisions and customer observations are independent", () => {
  const report = (scope, reviews = []) => check(toEvidence({ name: repo }, { policy: { ghec: scope }, reviews }));
  const listed = report(ghec);
  assert.equal(listed.provider.period, "supported");
  assert.equal(listed.provider.reports[0].outcome, "gap");
  assert.equal(report(ghec, [review]).status, "inconclusive");
  assert.deepEqual(report(ghec, [review]).findings.map(f => f.evidence.ref), ["no-observations"]);
  assert.equal(report(ghec, [{ ...review, authorized: false, exceptionsAddressed: null }]).status, "violations");
  assert.equal(report(ghec, [{ ...review, scopeAccepted: null }]).provider.reports[0].outcome, "gap");
  assert.equal(report(ghec, [{ report: review.report, by: review.by, reviewedOn: review.reviewedOn }]).provider.reports[0].outcome, "gap");
  assert.equal(report({ ...ghec, asOf: "2026-06-09" }, [review]).provider.reports[0].outcome, "gap");
  const bridge = report({ ...ghec, through: "2026-09" }, [review]);
  assert.equal(bridge.provider.period, "gap");
  assert.deepEqual(bridge.provider.uncovered, [{ from: "2026-04", through: "2026-09" }]);
  assert.deepEqual(report({ ...ghec, from: "2024-09", through: "2026-04" }).provider.uncovered,
    [{ from: "2024-09", through: "2024-09" }, { from: "2026-04", through: "2026-04" }]);
  assert.equal(bridge.findings.at(-1).rule, "providerPeriod");
  assert.equal(report({ ...ghec, from: "2024-10" }, [review]).provider.reports.length, 3);
  assert.throws(() => report({ ...ghec, asOf: "2026-06-31" }), /period/);
  assert.throws(() => report(ghec, [{ ...review, report: "soc3" }]), /unmatched/);
  assert.throws(() => report(ghec, [review, review]), /duplicate/);
  const a = toEvidence(checkedMerge(), { policy: { ghec, requiredChecks: [requiredChecks[0]] }, reviews: [review] });
  assert.equal(check(a).status, "no-exceptions-observed");
  a.providerReports[0].review.report = "ghec-soc2-2025-09";
  assert.throws(() => check(a), /provider review/);
  a.providerReports[0].review.report = review.report;
  a.providerReports[0].through = "2026-09";
  assert.throws(() => check(a), /listing/);
});

test("town exposure uses job overrides, not a blanket workflow ban or open PRs", () => {
  const a = toEvidence({ data: {
    name: repo, pulls: [{ id: "open", checks: "failure" }, { id: "merged", state: "merged", review: "changes" }],
    runs: [
      { id: "ci", workflow: { on: ["pull_request"], permissions: ["contents:write"],
        jobs: ["build", { id: "test", permissions: ["contents:read"] }] } },
      { id: "release", workflow: { on: ["push"], permissions: ["contents:write"] } },
    ],
    flows: [{ from: "ci", to: "release", label: "dispatch-workflow", active: false },
      { from: "release", to: "ci", label: "about" }],
  } });
  assert.deepEqual(violations(a), ["privilege"]);
  assert.deepEqual(a.jobs.map(j => j.permissions), [["contents:write"], ["contents:read"]]);
  assert.equal(a.merges[0].ref, "/data/pulls/1");
  assert.equal(a.graphs[0].length, 1);
  assert.equal(a.graphs[0][0].source, null);
  assert.deepEqual(check(a).findings.filter(f => f.outcome === "gap").map(f => f.rule), ["checks", "approval", "separation"]);
  assert.deepEqual(check(a).population, ["configuration", "snapshot"]);
  assert.equal(check(toEvidence({ name: repo })).status, "inconclusive");
  const named = toEvidence({ runs: [{ id: "ci", workflow: { on: ["pull_request_target"], jobs: { test: {} } } }] });
  assert.equal(named.jobs[0].ref, "/runs/0/workflow/jobs/test");
  assert.equal(check(named).status, "inconclusive");
  assert.throws(() => check({ ...a, routes: [["ci"]] }), /routes/);
  assert.throws(() => toEvidence({ unrelated: true }), /expected a repository/);
});

test("saved synthetic runs retain the default jobs; imported GitHub runs do not attest to their placeholders", () => {
  const w = fixture({ runs: [{ id: "ci" }] });
  const saved = toEvidence({ data: toState(w.model) });
  assert.deepEqual(saved.jobs.map(j => [j.ref, j.job, j.permissions]),
    [["/data/runs/0", "build", ["contents:read"]], ["/data/runs/0", "test", ["contents:read"]]]);
  assert.deepEqual(check(saved).counts, check(toEvidence(w.model)).counts);
  assert.throws(() => check({ ...saved, jobs: [...saved.jobs, saved.jobs[0]] }), /duplicate/);
  const publicData = fromRest({ repo: { full_name: repo }, pulls: [{ number: 1, merged_at: "2026-01-01" }],
    runs: [{ id: 4, workflow_id: 2 }] });
  const authenticated = toCityData({ repo: { nameWithOwner: repo, url: `https://github.com/${repo}` },
    pulls: [{ number: 1, state: "MERGED", reviewDecision: "CHANGES_REQUESTED" }],
    runs: [{ databaseId: 4, workflowDatabaseId: 2 }], triggers: { 2: ["pull_request"] } }).data;
  for (const data of [publicData, authenticated]) {
    const world = createWorld(data, { seed: 7 }, { live: true });
    for (const input of [data, world.model, toState(world.model), snapshot(world, createTrace(world))]) {
      const a = toEvidence(input);
      assert.deepEqual(check(a).counts, { supported: 0, violation: 0, gap: 4 });
      assert.equal(a.jobs[0].job, null);
      assert.partialDeepStrictEqual(a.merges[0], { checks: null, review: null, author: null });
    }
  }
  const simulation = fixture(publicData);
  simulation.setActions("run-4", { on: ["pull_request"], permissions: ["contents:write"] });
  assert.deepEqual(violations(toEvidence(simulation.model)), ["privilege"]);
});

test("history playback's green floor and author mascot are not collected merge evidence", () => {
  const { start } = compile([{ kind: "pull", action: "merged", number: 1, by: "ducky", time: "2026-01-01" }],
    { repo, since: "2026-01-02" });
  assert.partialDeepStrictEqual(toEvidence(start).merges[0], { id: "pull-1", checks: null, review: null, author: null });
});

test("a later green check in the same tick does not repair a red, self-approved merge", () => {
  const w = fixture({ branch: { requireCI: false }, people: [{ id: "dev", avatar: "mona", script: "idle" }],
    pulls: [{ id: "p", author: "mona", checks: "failure", body: "not exported" }] });
  const t = createTrace(w);
  assert.ok(w.approve("p", "dev", "not exported") && w.merge("p", "dev"));
  const next = toState(w.model);
  next.pulls[0].checks = "success";
  w.update(next);
  const replay = snapshot(w, t);
  const a = toEvidence({ complete: true, replay });
  assert.deepEqual(violations(a), ["checks", "separation"]);
  assert.deepEqual(check(a).findings.map(f => [f.rule, f.outcome]),
    [["checks", "violation"], ["approval", "gap"], ["separation", "violation"]]);
  assert.equal(a.merges.length, 1);
  assert.equal(a.merges[0].checks, "failure");
  assert.match(a.merges[0].reviewRef, /^\/replay\/frames\/1\/events\//);
  assert.doesNotMatch(JSON.stringify(a), /not exported/);
  assert.equal(w.model.byId.get("p").checks, "success");
  assert.deepEqual(check(toEvidence(w.model)).counts, { supported: 0, violation: 0, gap: 3 });
  const events = replay.frames[1].events;
  events.find(e => e.type === "pull:reviewed").H = ["first", ""];
  events.find(e => e.type === "pull:merged").H = ["second", ""];
  assert.ok(violations(toEvidence(replay)).includes("approval"));
  replay.frames[1].time = -1;
  assert.throws(() => toEvidence(replay), /frames\/1/);
});

test("a merge gate survives a listener changing the PR on the last recorded tick", () => {
  const w = fixture({ branch: { requireCI: false }, pulls: [{ id: "p", checks: "failure", review: "approved" }] });
  const t = createTrace(w);
  w.on("pull:merged", () => {
    const next = toState(w.model);
    Object.assign(next.pulls[0], { checks: "success", review: "changes" });
    w.update(next);
  });
  assert.ok(w.merge("p", "dev"));
  const trace = snapshot(w, t);
  const items = trace.frames.at(-1).events.toReversed();
  assert.equal(w.resolve("p").checks, "success");
  for (const input of [trace, { state: { repo, id: "town" }, events: { city: "town", items } }]) {
    const a = toEvidence(input);
    assert.deepEqual(violations(a), ["checks"]);
    assert.equal(a.merges[0].review, "approved");
  }
  delete items.find(e => e.type === "pull:merged").gate;
  assert.deepEqual(check(toEvidence(trace)).counts, { supported: 0, violation: 0, gap: 3 });
});

test("buffered playbook events substantiate the exact revision once, before a listener changes the checks", () => {
  const w = createWorld({ ...emptyCity(repo), pulls: [{ id: "p", author: "mona", checks: "success", health: 100 }] },
    { step: 1 / 72, seed: "playbooks", simulation: { setupMinutes: 0, manualMinutes: 0, meetings: [], focusMinutes: 1, flakePercent: 0 } });
  const t = createTrace(w, { interval: 0.01 });
  w.playbooks.enable(STARTERS.find(b => b.id === "town.review"), ["ducky"]);
  w.on("pull:merged", () => {
    const next = toState(w.model);
    next.pulls[0].checks = "failure";
    w.update(next);
  });
  for (let i = 0; i < 550 && w.resolve("p").checks !== "failure"; i++) w.step();
  const trace = snapshot(w, t);
  assert.equal(w.resolve("p").checks, "failure");
  const retained = checkTown(w.model, w.episodes());
  assert.deepEqual(retained.counts, { supported: 0, violation: 0, gap: 3 });
  assert.equal(retained.findings[0].evidence.checks, "failure");
  assert.equal(retained.findings[0].evidence.atMerge, false);
  const evidence = toEvidence(trace);
  assert.deepEqual(check(evidence).counts, { supported: 3, violation: 0, gap: 0 });
  assert.equal(evidence.merges[0].reviewer, "ducky");
  assert.deepEqual(evidence.merges[0].pin, evidence.merges[0].reviewedPin);
  delete trace.frames.flatMap(f => f.events).find(e => e.type === "pull:reviewed").H;
  assert.deepEqual(check(toEvidence(trace)).findings.map(f => [f.rule, f.outcome]), [["approval", "gap"]]);
});

test("a direct push has its own controls; receipts cannot cross revisions, actors or repositories", () => {
  const w = fixture({ branch: { name: "trunk" } }), t = createTrace(w);
  const push = { by: "dev", head: "git:1" };
  w.emit("git:commit-push", { ...push, branch: "feature" });
  w.emit("git:commit-push", { ...push, branch: "trunk" });
  const trace = snapshot(w, t);
  const receipt = { repo, ...push, checks: "success", authorized: true, verified: true, approved: true, linked: true };
  const project = r => toEvidence(trace, { receipts: [r] });
  assert.equal(check(toEvidence(trace)).counts.gap, 5);
  assert.equal(check(project(receipt)).status, "no-exceptions-observed");
  const job = { ...requiredChecks[0], head: push.head, execution: "run1/test", conclusion: "failure" };
  const named = jobChecks => toEvidence(trace, { policy: { requiredChecks: [requiredChecks[0]] }, receipts: [{ ...receipt, jobChecks }] });
  assert.deepEqual(violations(named([job])), ["namedCheck"]);
  assert.equal(check(named([{ ...job, head: "stale" }])).status, "inconclusive");
  assert.equal(check(named([{ ...job, conclusion: "success" }])).status, "no-exceptions-observed");
  assert.deepEqual(violations(project({ ...receipt, authorized: false, approved: false })), ["access", "gate"]);
  assert.equal(check(project({ ...receipt, verified: false })).findings[0].relatedCriterion, null);
  for (const key of ["repo", "by", "head"]) assert.throws(() => project({ ...receipt, [key]: "other" }), /does not match/);
  assert.throws(() => toEvidence(trace, { receipts: [receipt, receipt] }), /duplicate/);
});

test("actual deliveries use the trigger's frozen scope and an earlier completion for that run and destination", () => {
  const w = fixture({ agents: [{ id: "writer", engine: "copilot", workflow: { outputs: ["create-issue"] } }] });
  const t = createTrace(w);
  w.dispatch("writer");
  w.step();
  w.setWorkflow("writer", { outputs: ["add-comment"] });
  for (let i = 0; i < 300; i++) w.step();
  const trace = snapshot(w, t), events = trace.frames.flatMap(f => f.events);
  assert.deepEqual(check(toEvidence(trace)).counts, { supported: 2, gap: 0, violation: 0 });
  const start = events.find(e => e.type === "workflow:triggered");
  const end = events.find(e => e.type === "workflow:completed");
  const delivery = events.find(e => e.type === "workflow:delivered");
  const diagnostic = items => toEvidence({ state: { repo, id: "town" }, events: { city: "town", items } });
  assert.deepEqual(violations(diagnostic([delivery, end, start])), []);
  assert.deepEqual(violations(diagnostic([delivery, { ...end, failed: true }, { ...start, configured: [] }])),
    ["output", "completion"]);
  assert.deepEqual(violations(diagnostic([{ ...delivery, target: "another" }, end, start])), ["completion"]);
  assert.equal(check(diagnostic([{ ...delivery, target: "another" }, end, start])).findings[0].relatedCriterion, null);
  assert.throws(() => toEvidence({ state: { repo, id: "one" }, events: { city: "two", items: [delivery] } }), /same city/);
  assert.throws(() => toEvidence({ state: { repo }, events: { items: [delivery] } }), /same city/);
  assert.equal(diagnostic([end, delivery, start]).deliveries[0].completionRef, null);
  assert.equal(diagnostic([delivery, { ...end, runId: 2 }, start]).deliveries[0].completionRef, null);
  assert.equal(diagnostic([{ ...delivery, type: "workflow:cancelled" }, end, start]).deliveries.length, 0);
});

const chain = (source = 2) => groupEpisodes(4, [
  { episode: 1, from: "report", to: "triage", source: 1, target: 2, trait: "issues" },
  { episode: 1, from: "triage", to: "report", source, target: 4, trait: "issue_comment" },
]);
test("the town check combines observed calls with declared routes once and marks unavailable history", () => {
  const world = fixture({ agents: [{ id: "report", engine: "copilot" }, { id: "triage", engine: "copilot" }],
    flows: [{ from: "report", to: "triage", label: "dispatch-workflow" }] });
  const episodes = groupEpisodes(4, chain().episodes[0], world.model);
  const report = checkTown(world.model, episodes);
  assert.deepEqual(report.counts, { supported: 2, violation: 1, gap: 0 });
  assert.deepEqual(report.population, ["configuration", "observed activity"]);
  assert.deepEqual(checkTown(world.model, world.episodes()).population, ["configuration"]);
  assert.deepEqual(report.findings[0].path.map(edge => edge.from), ["report", "triage"]);
  assert.equal(checkTown(world.model, null).findings[0].evidence.ref, "episodes:unavailable");
  assert.equal(checkTown(world.model, { ...episodes, limited: true }).counts.gap, 1);
});

test("episode witnesses require a contiguous run path and respect directional route policy", () => {
  const a = toEvidence(chain(), { routes: [["report", "triage"]] });
  assert.deepEqual(violations(a), ["reentry", "route"]);
  assert.deepEqual(check(a).findings[0].path.map(e => e.target), [2, 4]);
  assert.deepEqual(violations(toEvidence(chain(3))), []);
  const edges = chain().episodes[0];
  assert.deepEqual(violations(toEvidence({ ...chain(), episodes: edges.map(e => [e]) })), []);
  assert.equal(check(toEvidence({ ...chain(3), limited: true })).status, "inconclusive");
  assert.throws(() => toEvidence({ ...chain(), episodes: [[{ ...edges[0], target: null }]] }), /run identity/);
});

function history() {
  const g = createEcosystem({ provenance: { enforceAuthority: false },
    repositories: [{ name: repo, maintainers: ["Ada"] }],
    packages: [{ name: "app", repo, versions: [{ version: "1.0.0" }] }] });
  const permission = (type, subject, by) => g.investigation.permission(type, repo, subject, "publish", by);
  permission("delegated", "release", "Ada");
  g.publish("app", { version: "1.1.0" }, "release");
  permission("revoked", "Ada", "organization");
  permission("granted", "Ada", "organization");
  g.publish("app", { version: "1.2.0" }, "release");
  permission("delegated", "release", "Ada");
  g.publish("app", { version: "1.3.0" }, "release");
  return g.investigation.observe();
}

test("effective authority follows event order, exact delegation and visible history, not current roles", () => {
  const events = history();
  const a = toEvidence(events);
  assert.deepEqual(evaluate(a).map(r => r.outcome), ["supported", "violation", "supported"]);
  assert.equal(check(a).findings[0].evidence.subject, "app@1.2.0");
  assert.equal(check(toEvidence(events.slice(1))).status, "inconclusive");
  assert.throws(() => toEvidence(events.toReversed()), /provenance event/);
});

test("CLI exports replayable JSON and distinguishes gaps, violations and malformed inputs", t => {
  const dir = mkdtempSync(join(tmpdir(), "repotown-soc2-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "input.json");
  const run = (...args) => spawnSync(process.execPath, ["scripts/soc2.mjs", ...args, file], { encoding: "utf8" });
  writeFileSync(file, JSON.stringify(chain(3)));
  assert.equal(run().status, 0);
  writeFileSync(file, JSON.stringify({ ...chain(3), error: true }));
  assert.equal(run().status, 3);
  writeFileSync(file, JSON.stringify(history()));
  const exported = run("--export");
  assert.equal(exported.status, 0, exported.stderr);
  const artifact = JSON.parse(exported.stdout);
  writeFileSync(file, exported.stdout);
  const report = run();
  assert.equal(report.status, 1);
  assert.deepEqual(JSON.parse(report.stdout), check(artifact));
  const routes = join(dir, "routes.json");
  writeFileSync(routes, "[]");
  assert.equal(run("--routes", routes).status, 2);
  assert.equal(run("--receipts", routes).status, 2);
  writeFileSync(file, JSON.stringify({ ...artifact, schema: "unknown" }));
  assert.equal(run().status, 2);
  writeFileSync(file, JSON.stringify(chain(3)));
  assert.equal(run("--routes", routes).status, 1);
  writeFileSync(routes, "null");
  assert.equal(run("--routes", routes).status, 2);
  const policy = join(dir, "policy.json"), reviews = join(dir, "reviews.json");
  writeFileSync(policy, JSON.stringify({ ghec, requiredChecks: [requiredChecks[0]] }));
  writeFileSync(reviews, JSON.stringify([review]));
  writeFileSync(file, JSON.stringify(checkedMerge()));
  assert.equal(run("--policy", policy).status, 3);
  const reviewed = run("--export", "--policy", policy, "--reviews", reviews);
  assert.equal(reviewed.status, 0, reviewed.stderr);
  writeFileSync(file, reviewed.stdout);
  assert.equal(run().status, 0);
  assert.equal(run("--policy", policy).status, 2);
  assert.equal(run("--reviews", reviews).status, 2);
});

test("Lean independently evaluates the exported decisions in order", t => {
  const { error } = spawnSync("lean", ["--version"]);
  if (error && "code" in error && error.code === "ENOENT") return t.skip("Lean not installed");
  const dir = mkdtempSync(join(tmpdir(), "repotown-soc2-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "evidence.json");
  const w = fixture({ branch: { requireCI: false }, pulls: [
    { id: "unbound", state: "merged", checks: "pending", review: "approved" },
    { id: "observed", checks: "failure", review: "approved" },
  ],
    runs: [{ id: "ci", workflow: { on: ["pull_request"], permissions: ["packages:write"] } }] });
  const trace = createTrace(w);
  assert.ok(w.merge("observed", "dev"));
  const receipt = { repo, by: "dev", head: "git:1", authorized: true, verified: false, checks: "success", approved: null, linked: true };
  w.emit("git:commit-push", { branch: "main", by: receipt.by, head: receipt.head });
  w.emit("workflow:triggered", { id: "agent", runId: 1, configured: ["create-issue"] });
  w.emit("workflow:completed", { id: "agent", runId: 1, outputs: [], failed: true });
  w.emit("workflow:delivered", { agent: "agent", runId: 1, output: "create-issue", target: "issue" });
  receipt.jobChecks = [{ ...requiredChecks[0], head: receipt.head, execution: "run:1/job/1", conclusion: "success" }];
  const combined = toEvidence(snapshot(w, trace), { receipts: [receipt], policy: { requiredChecks: [requiredChecks[0]] } });
  assert.deepEqual(violations(combined), ["checks", "signature", "completion", "privilege"]);
  const policy = { requiredChecks, ghec: { ...ghec, from: "2025-09", through: "2026-04" },
    expectedChanges: [{ repo, kind: "merge", id: "p" }, { repo, kind: "push", id: "missing" }] };
  const jobs = toEvidence(checkedMerge(), { policy, reviews: [review] });
  const unpinned = structuredClone(jobs);
  unpinned.merges[0].pin = null;
  const denied = toEvidence({ name: repo }, { policy: { ghec }, reviews: [{ ...review, customerControlsMapped: false }] });
  for (const sample of [combined, jobs, unpinned, denied, toEvidence(history()), toEvidence(chain(), { routes: [] }), toEvidence(chain(3))]) {
    writeFileSync(file, JSON.stringify(sample));
    const lean = spawnSync("lean", ["--run", "spec/Soc2.lean", file], { encoding: "utf8" });
    assert.equal(lean.status, 0, lean.stderr || lean.stdout);
    assert.deepEqual(JSON.parse(lean.stdout), evaluate(sample).map(({ row, rule, outcome }) => [row.ref, rule, outcome]));
  }
});
