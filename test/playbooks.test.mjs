import { test } from "node:test";
import assert from "node:assert/strict";
import C from "../public/engine/city.js";
import { reconcileEconomics } from "../src/engine/economic-accounting.js";
import { query, track, untrack } from "../src/engine/debug.js";
import { autosave, loadOf, saveOf } from "../src/engine/picker.js";
import { draw, materialize, quantile, REPLAY_BOOKS, ticket } from "../src/engine/playbooks/manifest.js";
import { createPlaybookTiles } from "../src/engine/playbooks/tiles.js";
import { EXAMPLES } from "../src/engine/playbooks/examples.js";
import { decideTarget, offerTrigger } from "../src/engine/playbooks/townbyte.js";
import { filtersFor, projectPlaybook, rename, sourcesFor, toManifest } from "../src/engine/playbooks/language.js";
import { agentCost, buildBand, onDuty } from "../src/engine/playbooks/attention.js";
import { reviewEligibility } from "../src/engine/playbooks/board.js";
import { localDecisions } from "../src/engine/net/cognition-providers.js";
import { DAY, HOUR, WEEK, settings } from "../src/engine/playbooks/settings.js";
import { burst, changeHistory, defectLedger, intensity, revise, suites } from "../src/engine/playbooks/quality.js";
import { workDetails } from "../src/engine/playbooks/table.js";
import defects from "../src/engine/playbooks/defects.json" with { type: "json" };

const [triage, review, repair, code, delegate, createIssue, createEpic, assign, place] = C.playbooks;
const both = ["mona", "ducky"];
const runs = [{ id: "ci", status: "success" }];
/** @template T @param {T} rows */
const data = rows => ({ ...C.emptyCity("sample/playbooks"), ...rows });
const five = () => data({ pulls: Array.from({ length: 5 }, (_, i) => ({ id: `p${i}`, number: i + 1, checks: i < 2 ? "failure" : "success" })) });
const green = id => ({ id, author: "copilot", checks: "success", health: 100 });
const coverage = (reach, assertion = 100) => Object.fromEntries(Object.keys(defects.profiles).map(k => [k, { reach, assertion }]));
const game = (simulation = {}, seed = "playbooks") => ({ step: 1 / 72, seed, simulation: {
  setupMinutes: 0, manualMinutes: 0, meetings: [], focusMinutes: 1, flakePercent: 0, ...simulation,
} });
const ticks = (w, n) => { for (let i = 0; i < n; i++) w.step(); };
const json = value => JSON.parse(JSON.stringify(value));
const claims = b => b.snapshot().trace.filter(e => e.type === "claimed");
const restore = (save, options) => C.createWorld(save.data, options, { lots: save.lots, playbookState: save.playbooks });
const corpus = [...C.playbooks, ...EXAMPLES.map(e => e.manifest)];

test("decision gallery strategies make distinct choices for unknown and supervised work", () => {
  const evaluate = (id, ruleId, assessments) => {
    const book = EXAMPLES.find(example => example.manifest.id === `example.decision-${id}`).manifest;
    const rule = book.contributes.find(row => row.id === ruleId).rule;
    return decideTarget(offerTrigger(rule.townbyte, book.id), rule, { state: "open" }, 1, 0, { assessments });
  };
  const answer = value => ({ status: "answered", answer: value, fresh: true });
  assert.equal(evaluate("conservative", "delegate", {}), null);
  assert.equal(evaluate("autonomous", "delegate", {}), 10);
  assert.equal(evaluate("autonomous", "delegate", { "issue.agent-suitability": answer("UNSUITABLE") }), null);
  assert.equal(evaluate("conservative", "delegate", { "issue.agent-suitability": answer("SUITABLE"),
    "issue.readiness": answer("YES") }), 10);
  assert.equal(evaluate("supervised", "clarify", { "delegation.clarification": answer("YES") }), 20);
  assert.equal(evaluate("supervised", "delegate", { "issue.agent-suitability": answer("REQUIRES_SUPERVISION") }), null);
});

test("TownByte projects referenced assessments and reports only the inputs actually read", () => {
  const run = offerTrigger(`offer = event_issue_agent_suitability_available and event_issue_agent_suitability == 2 and event_issue_ready_fresh
priority = event_open_count + event_size`, "projected-assessments");
  const assessment = { status: "answered", answer: "REQUIRES_SUPERVISION", fresh: true };
  const intelligence = { ready: 1, assessments: {
    "issue.agent-suitability": assessment,
    get "npc.delegate"() { throw new Error("Unreferenced assessment was read"); },
  } };
  const observed = [];
  const decide = () => decideTarget(run, { priority: 5 }, { state: "open", size: 7 }, 2, 0, intelligence,
    (...args) => observed.push(args));

  assert.equal(decide(), 9);
  assessment.fresh = false;
  assert.equal(decide(), null);
  const available = { decisionId: "issue.agent-suitability", input: "event_issue_agent_suitability_available", value: 1 };
  assert.deepEqual(observed, [
    [[available, { decisionId: "issue.agent-suitability", input: "event_issue_agent_suitability", value: 2 },
      { decisionId: "issue.readiness", input: "event_issue_ready_fresh", value: 1 }], true, 9],
    [[available, { decisionId: "issue.agent-suitability", input: "event_issue_agent_suitability", value: -1 }], false, 9],
  ]);
});

// These merge queue timing fixtures require one runner at a time per speculative build.
const suitesCI = [{ id: "ci", workflow: { on: ["pull_request", "merge_group", "push"], jobs: ["build", { id: "test", needs: ["build"] }] } }];
const readyPull = id => ({ ...green(id), review: "approved", work: { domain: "ui", regions: [id] } });
function queueTown(pulls, simulation = {}, rows = {}) {
  const world = C.createWorld(data({ pulls, runs: suitesCI, ...rows }), game({ mergeQueue: {}, ...simulation }));
  world.playbooks.enable(triage, ["ducky"]);
  for (const { id } of pulls) assert.equal(world.addToMergeQueue(id, world.queueStatus(id).H), true);
  return world;
}

test("only current explicit requests can enter the protected queue, even before assignment", () => {
  const options = game({ mergeQueue: {} }), input = data({ pulls: [readyPull("a")] });
  assert.throws(() => C.createWorld(input, options, { playbooks: false }), /authoritative/);
  assert.throws(() => C.createWorld(input, game({ mergeQueue: { minMerge: 2 } })), /minMerge/);
  assert.throws(() => C.createWorld(input, game({ runnerSlots: 0 })), /runnerSlots/);
  for (const mode of ["history", "live", "replay"]) {
    const world = C.createWorld(input, options, { [mode]: true });
    assert.equal(world.queueStatus("a"), null);
    assert.equal(world.pipeline, null);
  }
  const w = C.createWorld(input, options);
  assert.equal(w.queueStatus("a").reason, "Waiting for playbook assignment");
  assert.equal(w.merge("a"), false);
  w.playbooks.enable(triage, ["ducky"]);
  const { H } = w.queueStatus("a");
  assert.equal(w.merge("a"), false);
  assert.ok(w.addToMergeQueue("a", H) && w.addToMergeQueue("a", H));
  w.step();
  assert.equal(w.queueStatus("a").reason, "Missing merge_group checks");
  assert.equal(w.playbooks.snapshot().integration.stats.requested, 1);
  const replacement = C.toState(w.model);
  replacement.pulls[0].work = { ...replacement.pulls[0].work, sponsor: "mona" };
  w.update(replacement);
  assert.notDeepEqual(w.queueStatus("a").H, H);
  assert.equal(w.addToMergeQueue("a", H), false);
  assert.equal(w.removeFromMergeQueue("a", H), false);
  assert.equal(w.queueStatus("a").queued, false);
});

test("failed A invalidates A+B without charging a queued attempt or refunding a simultaneous finish", () => {
  for (const runnerSlots of [1, 2]) {
    const pulls = ["a", "b"].map(id => ({ ...readyPull(id), work: { domain: "ui", regions: ["x"],
      files: [{ path: "ui:x", build: true, test: id !== "a", use: true }] } }));
    const w = queueTown(pulls, { runnerSlots, explain: true });
    w.step();
    const snapshot = () => w.playbooks.snapshot();
    assert.deepEqual(snapshot().integration.groups.map(g => g.phase), ["running", runnerSlots === 1 ? "queued" : "running"]);
    const copy = restore(json(saveOf(w)), w.game);
    for (const town of [w, copy]) ticks(town, 4);
    assert.deepEqual(json(copy.playbooks.save()), json(w.playbooks.save()));
    const { integration, runners } = snapshot();
    assert.equal(integration.latches[0].reason, "failure");
    assert.deepEqual(integration.groups.map(g => [g.id[2], g.prefix, g.run.start]), [[3, [w.queueStatus("b").H], 9 * HOUR + 240]]);
    assert.partialDeepStrictEqual(runners.group, { requested: 3, completed: runnerSlots, failed: 1, cancelled: 2 - runnerSlots, running: 1 });
    const rows = w.pipeline.rows, removed = rows.find(r => r.outcome === "evicted");
    assert.equal(rows.find(r => r.outcome === "invalidated").cause, removed.seq);
    ticks(w, 5);
    assert.equal(w.resolve("a").state, "open");
    assert.equal(w.resolve("b").state, "merged");
    assert.equal(w.resolve("a").checks, "success");
    assert.equal(w.playbooks.snapshot().stats.groupTests, runnerSlots + 1);
    assert.deepEqual(w.errors, []);
  }
});

test("manual removal keeps a green front, cancels the running suffix and revalidates C without B", () => {
  const w = queueTown(["a", "b", "c"].map(readyPull), { runnerSlots: 1,
    mergeQueue: { buildConcurrency: 3, minMerge: 3, maxMerge: 3, fillMinutes: 10 } });
  ticks(w, 6);
  const before = w.playbooks.snapshot().integration;
  assert.ok(w.removeFromMergeQueue("b", w.queueStatus("b").H));
  w.step();
  const { integration, runners } = w.playbooks.snapshot();
  assert.deepEqual(integration.groups[0], before.groups[0]);
  assert.deepEqual(integration.fill, before.fill);
  assert.deepEqual(integration.groups[1].prefix, ["a", "c"].map(id => w.queueStatus(id).H));
  assert.equal(runners.group.cancelled, 2);
  assert.equal(runners.group.wasted, 120);
  const copy = restore(json(saveOf(w)), w.game);
  for (const town of [copy, w]) {
    ticks(town, 7);
    assert.equal(town.resolve("a").state, "open");
    town.step();
    assert.deepEqual(["a", "b", "c"].map(id => town.resolve(id).state), ["merged", "open", "merged"]);
    assert.equal(town.playbooks.snapshot().runners.push.requested, 1);
  }
  assert.deepEqual(json(copy.playbooks.save()), json(w.playbooks.save()));
});

test("a timed out missing suite latches until explicit retry; a due result wins the deadline tie", () => {
  const w = queueTown([readyPull("a")], { mergeQueue: { timeoutMinutes: 4, autoEnter: true }, requiredReviewers: 0 },
    { runs: [{ id: "ci", workflow: { on: ["pull_request"], jobs: ["build", "test"] } }] });
  w.step();
  assert.equal(w.playbooks.snapshot().runners.group.requested, 0);
  const copy = restore(json(saveOf(w)), w.game);
  ticks(copy, 4);
  assert.equal(copy.queueStatus("a").reason, "timeout");
  copy.update({ ...C.toState(copy.model), runs: suitesCI });
  ticks(copy, 5);
  assert.equal(copy.queueStatus("a").queued, false);
  assert.ok(copy.addToMergeQueue("a", copy.queueStatus("a").H));
  ticks(copy, 5);
  assert.equal(copy.resolve("a").state, "merged");
});

test("a stricter CI requirement invalidates a green prefix until the group workflow covers it", () => {
  const runs = [
    { id: "pr", workflow: { on: "pull_request", jobs: ["build", "test"] } },
    { id: "group", workflow: { on: "merge_group", jobs: ["build"] } },
  ];
  const pull = readyPull("a");
  const w = queueTown([{ ...pull, work: { ...pull.work, requireCI: false } }],
    { mergeQueue: { minMerge: 2, maxMerge: 2, fillMinutes: 5 } }, { runs });
  ticks(w, 5);
  const queue = () => w.playbooks.snapshot().integration;
  assert.equal(queue().groups[0].phase, "green");
  const [entry] = queue().queue;
  w.update({ ...C.toState(w.model), pulls: [{ ...pull, work: { ...pull.work, requireCI: true } }] });
  assert.equal(queue().fill, null);
  ticks(w, 6);
  assert.equal(w.queueStatus("a").reason, "Missing merge_group checks");
  assert.deepEqual(queue().queue, [entry]);
  assert.equal(w.playbooks.snapshot().runners.group.cancelled, 0);
  w.update({ ...C.toState(w.model), runs: suitesCI });
  const copy = restore(json(saveOf(w)), w.game);
  for (const town of [w, copy]) {
    ticks(town, 10);
    assert.equal(town.resolve("a").state, "merged");
    assert.equal(town.playbooks.snapshot().integration.stats.rebuilds, 2);
  }
  assert.deepEqual(json(copy.playbooks.save()), json(w.playbooks.save()));
});

test("fill collects more greens than build credits and lands once in request order", () => {
  const pulls = ["b", "a"].map(id => ({ ...readyPull(id), closes: `i-${id}` }));
  const w = queueTown(pulls, { mergeQueue: { buildConcurrency: 1, minMerge: 2, maxMerge: 2, fillMinutes: 10 } },
    { issues: pulls.map(p => ({ id: p.closes })) });
  const events = [];
  w.on("pull:merged", e => events.push([e.id, e.gate?.checks, e.gate?.review]));
  ticks(w, 10);
  assert.deepEqual(events, [["b", "success", "approved"], ["a", "success", "approved"]]);
  assert.deepEqual(pulls.map(p => w.resolve(p.closes).state), ["closed", "closed"]);
  const { integration, runners, stats, mainCI } = w.playbooks.snapshot();
  assert.equal(integration.stats.pushes, 1);
  assert.equal(runners.push.requested, 1);
  assert.deepEqual(mainCI.ref, ["a", 2]);
  assert.equal(stats.issuesDelivered, 2);
  assert.deepEqual(w.errors, []);
});

test("queue towns reject out-of-scope writes before reserving repair work or publishing source", () => {
  for (const scope of [{ base: "release" }, { repo: "other/repo" }]) {
    const pull = { ...readyPull("other"), ...scope, checks: "failure" };
    const options = game({ mergeQueue: {} });
    const w = C.createWorld(data({ pulls: [pull], runs: suitesCI }), options);
    const book = short(repair, 1);
    assert.match(w.playbooks.preview(book, ["ducky"]).choices[0].reason, /default branch/);
    w.playbooks.enable(book, ["ducky"]);
    ticks(w, 120);
    assert.deepEqual(claims(w.playbooks), []);
    assert.equal(w.resolve("other").checks, "failure");
    assert.throws(() => w.update(data({ pulls: [{ ...pull, files: [{ path: "main.tb", content: "print 1" }] }] })), /default branch/);
  }
});

test("merging another base neither starts nor rerolls the default branch's push check", () => {
  const input = data({ pulls: [readyPull("home"), { ...readyPull("other"), base: "release" }], runs: suitesCI });
  const options = game({ mergeQueue: {}, flakePercent: 50 });
  const w = C.createWorld(input, options);
  w.playbooks.enable(triage, ["ducky"]);
  const other = restore(json(saveOf(w)), options);
  const initial = other.model.branch.state;
  assert.ok(other.merge("other"));
  assert.equal(other.model.branch.state, initial);
  assert.equal(other.playbooks.snapshot().mainCI, null);

  assert.ok(w.addToMergeQueue("home", w.queueStatus("home").H));
  ticks(w, 5);
  const control = restore(json(saveOf(w)), options);
  assert.ok(w.merge("other"));
  const saved = json(saveOf(w)), copy = restore(saved, options);
  saved.playbooks.mainCI.ref[1] = 3;
  assert.throws(() => restore(saved, options), /saved push/);
  for (const town of [control, w, copy]) ticks(town, 6);
  assert.equal(control.model.branch.state, "failure");
  assert.equal(w.model.branch.state, control.model.branch.state);
  assert.deepEqual(json(copy.playbooks.save()), json(w.playbooks.save()));
});

test("a checkpoint retains the remaining lifetime of each closed issue and its lot", () => {
  const w = C.createWorld(data({ issues: [{ id: "old", state: "closed" }, { id: "new" }] }), { ...game(), step: .25 });
  w.playbooks.enable(triage, both);
  ticks(w, 40);
  w.editIssue("new", { state: "closed" });
  const saved = json(saveOf(w)), copy = restore(saved, w.game);
  saved.playbooks.work.closures.reverse();
  assert.throws(() => restore(saved, w.game), /saved issue deadline/);
  for (const town of [w, copy]) {
    ticks(town, 40);
    assert.equal(town.plan.lots.has("old"), false);
    assert.equal(town.plan.lots.has("new"), true);
    ticks(town, 40);
    assert.equal(town.plan.lots.has("new"), false);
  }
  assert.deepEqual(json(copy.playbooks.save()), json(w.playbooks.save()));
});

test("queue restores reject orphaned runs, stale prefixes, clocks, reservations and explanation deltas", () => {
  const w = queueTown(["a", "b"].map(readyPull), { runnerSlots: 1, explain: true });
  w.step();
  for (const corrupt of [
    b => b.integration.groups[0].run.ref[2]++,
    b => b.integration.groups[1].run.serial--,
    b => b.integration.groups[1].prefix.reverse(),
    b => b.integration.groups[0].run.due++,
    b => b.integration.groups[1].run.start = b.now,
    b => b.payroll.reserved++,
    b => b.explanation.rows[0].delta.open = 1,
  ]) {
    const saved = json(saveOf(w));
    corrupt(saved.playbooks);
    assert.throws(() => restore(saved, w.game), /saved/i);
  }
});

test("returning to draft or disappearing is not an observed unmerged closure", () => {
  const w = queueTown(["a", "b", "c"].map(readyPull), { explain: true });
  w.step();
  const next = C.toState(w.model);
  next.pulls[0].state = "draft";
  next.pulls.pop();
  w.update(next);
  assert.equal(w.pipeline.stock.agentDrafts, 1);
  assert.equal(w.pipeline.totals.closed, 0);
  assert.equal(w.pipeline.stock.entries, 1);
  const closed = C.toState(w.model);
  for (const pull of closed.pulls) pull.state = "closed";
  closed.pulls[0].work = { ...closed.pulls[0].work, closeReason: "scope" };
  w.update(closed);
  assert.equal(w.pipeline.totals.closed, 2);
  assert.deepEqual(w.playbooks.snapshot().trace.filter(e => e.type === "closed").map(e => [e.target, e.reason]),
    [["a", "scope"], ["b", "unknown"]]);
});

test("review routes add human demand but a bot comment never approves or pays for a review", () => {
  for (const route of ["none", "human", "mixed", "bot"]) for (const requiredReviewers of [0, 1, 2]) {
    const w = C.createWorld(data({ pulls: [green("p")] }), game({ requiredReviewers, agentReviewRoute: route,
      botDelayMinutes: 180, botReadSeconds: 0, explain: true }));
    const votes = Math.max(requiredReviewers, Number(["human", "mixed"].includes(route)));
    const posts = Number(["mixed", "bot"].includes(route)), events = [];
    for (const type of ["comment:added", "pull:reviewed", "pull:merged"]) w.on(type, e => events.push(e));
    w.playbooks.enable(short(review, 1), both);
    const before = json(w.playbooks.save());
    const inspection = w.playbooks.inspect("p");
    assert.equal(inspection.humanGoal, votes);
    assert.equal(!!inspection.reviewEligibility, votes > 0);
    assert.equal(w.playbooks.reviewEligibility("p", "mona").eligible, votes > 0);
    assert.deepEqual(json(w.playbooks.save()), before);
    ticks(w, 160);
    if (posts) {
      assert.equal(w.resolve("p").state, "open");
      assert.equal(w.resolve("p").review === "approved", !!votes);
      assert.equal(w.resolve("p").stack.ready, false);
      assert.equal(w.playbooks.inspect("p").votes.length, votes);
      const copy = restore(json(saveOf(w)), w.game);
      ticks(copy, 24);
      assert.equal(copy.resolve("p").state, "merged");
      assert.equal(copy.playbooks.snapshot().stats.botPosts, 1);
    }
    ticks(w, 24);
    assert.equal(w.resolve("p").state, "merged");
    assert.equal(w.resolve("p").review === "approved", !!votes);
    assert.equal(events.filter(e => e.type === "comment:added" && e.agent === "review-bot").length, posts);
    assert.equal(events.filter(e => e.type === "pull:reviewed").length, votes);
    assert.equal(events.find(e => e.type === "pull:merged").humanGoal, votes);
    assert.equal(w.playbooks.snapshot().payroll.paid, 2 * votes);
    assert.deepEqual(w.errors, []);
  }
});

test("a restored payroll claim settles once and cannot be added to its own paid balance", () => {
  const w = C.createWorld(data({ pulls: [green("p")] }), game({ requiredReviewers: 1, agentReviewRoute: "none" }));
  const events = [];
  w.on("playbook:claimed", e => events.push(e.transaction));
  w.playbooks.enable(short(review, 1), ["mona"]);
  w.step();
  const copy = restore(json(saveOf(w)), w.game);
  const open = copy.playbooks.transactions();
  assert.equal(reconcileEconomics([...open, ...events]).currencies.coin.reserved, 2);
  copy.on("playbook:completed", e => events.push(e.transaction));
  ticks(copy, 160);
  const paid = copy.playbooks.transactions();
  const journal = reconcileEconomics([...events, ...events]);
  assert.equal(journal.transactions, 1);
  assert.equal(journal.currencies.coin.expenditure, 2);
  assert.equal(reconcileEconomics(paid).currencies.coin.expenditure, 2);
  assert.throws(() => reconcileEconomics([...paid, ...events]), /Overlapping/);
  assert.throws(() => reconcileEconomics([...open, ...paid]), /Overlapping/);
});

test("a review exemption updates the feature's blocked floors without granting approval", () => {
  const w = C.createWorld(data({ features: [{ id: "f" }],
    pulls: [{ ...green("p"), feature: "f", work: { reviewRoute: "none" } }] }),
    game({ requiredReviewers: 0, mergeQueue: {} }));
  w.playbooks.enable(review, ["ducky"]);
  w.step();
  for (const town of [w, restore(json(saveOf(w)), w.game)]) {
    assert.equal(town.queueStatus("p").ready, true);
    assert.notEqual(town.resolve("p").review, "approved");
    assert.equal(town.resolve("f").stack.blocked, 0);
    assert.equal(town.resolve("f").state, "building");
    const next = C.toState(town.model);
    next.pulls[0].work = { ...next.pulls[0].work, requiredReviewers: 1 };
    town.update(next);
    assert.equal(town.queueStatus("p").ready, false);
    assert.equal(town.resolve("f").stack.blocked, 1);
    assert.equal(town.resolve("f").state, "blocked");
  }
});

test("a response plan gates offers on the initial head only, including across save", () => {
  const w = C.createWorld(data({ pulls: [{ ...green("p"), work: { responsePlan: { first: "bot", seconds: 600 } } }] }),
    game({ botDelayMinutes: 120, requiredReviewers: 0 }));
  w.playbooks.enable(short(review), both);
  assert.equal(w.playbooks.reviewEligibility("p", "mona").reason, "Waiting for first review offer");
  assert.ok(w.playbooks.inspect("p").reviewEligibility.reviewers.every(row => !row.offerAvailable));
  ticks(w, 10);
  assert.equal(claims(w.playbooks).length, 0);
  const copy = restore(json(saveOf(w)), w.game);
  copy.step();
  assert.equal(copy.playbooks.inspect("p").firstBotAt, 9 * HOUR + 600);
  assert.equal(claims(copy.playbooks)[0].time, 9 * HOUR + 600);
  const next = C.toState(w.model);
  next.pulls[0].work = { ...next.pulls[0].work, head: "next" };
  w.update(next);
  w.step();
  assert.equal(w.playbooks.inspect("p").route, "human");
  assert.equal(w.playbooks.inspect("p").offerAt, null);
  assert.equal(w.playbooks.snapshot().stats.botPosts, 0);
});

test("risk admission stops overtaking an aged request and preserves promoted check identities", () => {
  const pulls = [{ ...readyPull("costly"), size: 600 }, ...["a", "b", "c"].map(readyPull)];
  const w = queueTown(pulls, { mergeQueue: { order: "risk", agingMinutes: 3, buildConcurrency: 2 } });
  w.step();
  const queue = () => w.playbooks.snapshot().integration;
  assert.deepEqual(queue().queue.map(e => e.id), ["a", "b"]);
  const second = queue().groups[1].id;
  ticks(w, 4);
  assert.deepEqual(queue().queue.map(e => e.id), ["costly", "c"]);
  assert.equal(queue().nextGroup, 5);
  assert.deepEqual(second, [w.model.name, w.model.branch.label, 2]);
  assert.equal(queue().stats.rebuilds, 0);
  assert.equal(w.playbooks.snapshot().runners.push.cancelled, 1);
});

test("a source-bearing pull serializes admission and a new main revision revokes the old comparison", () => {
  const file = content => [{ path: "main.tb", content }];
  const w = queueTown([readyPull("a"), { ...readyPull("game"), files: file("print 2") }, readyPull("z")],
    { mergeQueue: { buildConcurrency: 3 } }, { branch: { files: file("print 1") } });
  w.step();
  assert.deepEqual(w.playbooks.snapshot().integration.queue.map(e => e.id), ["a"]);
  ticks(w, 4);
  const s = w.playbooks.snapshot().integration;
  assert.deepEqual(s.queue.map(e => e.id), ["game"]);
  assert.equal(s.queue[0].sourceRefs.main, w.model.branch.sourceRevision);
  const copy = restore(json(saveOf(w)), w.game);
  const change = C.toState(copy.model);
  change.branch.files = file("print 3");
  copy.update(change);
  assert.equal(copy.queueStatus("game").queued, false);
  assert.equal(copy.playbooks.snapshot().runners.group.cancelled, 1);
  ticks(copy, 6);
  assert.equal(copy.resolve("game").state, "open");
  assert.equal(copy.model.branch.files[0].content, "print 3");
  assert.equal(copy.resolve("z").state, "merged");
});

test("adoption authorizes only its current head, survives reload and pays once after landing", () => {
  const options = game({ mergeQueue: {} });
  const w = C.createWorld(data({ pulls: [readyPull("p")], runs: suitesCI, agents: [{ id: "factory", engine: "copilot" }] }), options);
  w.playbooks.enable(triage, ["ducky"]);
  const saved = json(saveOf(w));
  saved.playbooks.work.adoptions = [{ target: "p", agent: "factory", remaining: 0, adopted: true }];
  const copy = restore(saved, options);
  assert.equal(copy.queueStatus("p").ready, false);
  ticks(copy, 2);
  const head = copy.queueStatus("p").H;
  assert.deepEqual(copy.playbooks.save().work.adoptions[0].authorized, head);
  assert.equal(copy.economy().value, 0);
  const resumed = restore(json(saveOf(copy)), options);
  assert.ok(resumed.removeFromMergeQueue("p", head));
  ticks(resumed, 6);
  assert.equal(resumed.queueStatus("p").queued, false);
  const next = C.toState(resumed.model);
  next.pulls[0].work = { ...next.pulls[0].work, head: "new" };
  resumed.update(next);
  assert.equal(resumed.playbooks.save().work.adoptions[0].authorized, undefined);
  assert.equal(resumed.queueStatus("p").ready, false);
  ticks(resumed, 12);
  assert.equal(resumed.resolve("p").state, "merged");
  assert.equal(resumed.economy().value, 10);
  assert.equal(resumed.economy().pending, 0);
  assert.equal(resumed.playbooks.snapshot().stats.merges, 1);
});

test("a same-batch overlap stages only the safe prefix and charges the surviving head once", () => {
  const pulls = ["a", "b"].map(id => ({ ...green(id), work: { regions: ["shared"], reviewRoute: "none" } }));
  for (const conflictPercent of [0, 100]) {
    const w = C.createWorld(data({ pulls, runs: suitesCI }), game({ requiredReviewers: 0, conflictModel: "pair",
      conflictPercent, mergeQueue: { autoEnter: true, minMerge: 2, maxMerge: 2 } }));
    w.playbooks.enable(review, both);
    ticks(w, 8);
    const { stats, overlaps, integration } = w.playbooks.snapshot();
    assert.equal(stats.collisions, conflictPercent / 100);
    assert.equal(stats.merges, conflictPercent ? 1 : 2);
    assert.equal(Object.values(overlaps)[0].exposed, 1);
    if (conflictPercent) {
      assert.equal(w.queueStatus("b").reason, "conflict");
      assert.equal(w.playbooks.inspect("b").conflicts, 1);
      assert.equal(integration.queue.length, 0);
    }
    assert.deepEqual(w.errors, []);
  }
});

test("every starter, replay transition and gallery rule runs TownByte before offering work", () => {
  const model = C.normalize(data({ issues: [{ id: "open" }, { id: "done", state: "closed" }],
    pulls: [{ id: "red", checks: "failure" }, { id: "draft", state: "draft" }] }));
  for (const book of [...REPLAY_BOOKS, ...EXAMPLES.map(e => e.manifest)]) {
    for (const rule of materialize(book, model).rules) {
      assert.equal(rule.error, null, rule.id);
      assert.ok(rule.townbyte, rule.id);
    }
  }
  for (const input of corpus) {
    const book = structuredClone(input);
    for (const { rule } of book.contributes) if (rule) rule.townbyte = "offer = 0\npriority = 0";
    for (const rule of materialize(C.definePlaybook(book), model).rules)
      assert.equal(rule.targets.size, 0, rule.id);
  }
});

test("TownByte reconsiders unchanged targets, preserves zero priority and survives saves", () => {
  const rows = five();
  rows.pulls.pop();
  rows.pulls[1].checks = "success";
  const book = structuredClone(triage), rule = book.contributes.at(-1).rule;
  delete rule.when;
  rule.action.targets = "open";
  rule.townbyte = `offer = 0
priority = event_priority
if event_open_count > 0 and event_failed_count * 100 > 25 * event_open_count:
    offer = event_checks_failed
    priority = 0`;
  const options = game({ developers: { ducky: { minimumScore: -20 } } });
  const w = C.createWorld(rows, options), b = w.playbooks;
  b.enable(book, ["ducky"]);
  w.step();
  assert.equal(b.save().jobs.length, 0);
  rows.pulls.pop();
  w.update(rows);
  const pick = b.preview(book, ["ducky"]).choices[0].pick;
  assert.equal(pick.target, "p0");
  assert.equal(pick.parts.base, 0);
  assert.equal(b.preview(book, [{ id: "ducky", priority: -7 }]).choices[0].pick.parts.base, -7);
  const copy = restore(json(saveOf(w)), options);
  assert.equal(copy.playbooks.entries()[0].manifest.contributes.at(-1).rule.townbyte, rule.townbyte);
  copy.step();
  assert.equal(copy.playbooks.status("ducky").doing.target, pick.target);
});

test("faulty TownByte cannot install partial offers, claim a seat or bypass review eligibility", () => {
  const w = C.createWorld(data({ pulls: [{ ...green("pr"), author: "ducky" }] }), game());
  const book = structuredClone(review), rule = book.contributes.at(-1).rule;
  const invalid = /** @type {const} */ ([["flip()", /flip/], ["offer = 1", /set priority/],
    ["offer = 1\npriority = 101", /priority/], ["offer = 1\npriority = 0 / 0", /priority/], ["offer = 2\npriority = 0", /offer/],
    ["offer = 1\npriority = 0\nwhile 1:\n    priority = 0", /2048/]]);
  for (const [source, reason] of invalid) {
    rule.townbyte = source;
    assert.throws(() => w.playbooks.enable(book, ["ducky"]), reason);
    assert.deepEqual(w.playbooks.entries(), []);
  }
  rule.townbyte = "offer = 1\npriority = 100";
  const preview = w.playbooks.preview(book, ["ducky"]);
  assert.equal(preview.choices[0].pick, null);
  assert.ok(preview.choices[0].reasons.some(r => r.reason === "Contributor cannot review"));
});

test("team changes survive saves and remove only the departing resident's assignments", () => {
  const w = C.createWorld(data({ issues: [{ id: "ducky-1" }], flows: [{ from: "mona", to: "branch" }] }), game());
  const [id] = w.updateTeam([], ["ducky"]);
  assert.notEqual(id, "ducky-1");
  assert.equal(w.npc(id).script, "idle");
  w.playbooks.enable(triage, ["mona", { id, priority: 8 }]);
  w.playbooks.enable(review, ["mona"]);
  w.playbooks.enable(code, both);
  w.playbooks.disable(code.id);
  w.updateTeam(["mona"], []);
  const copy = restore(json(saveOf(w)), game());
  assert.ok(!copy.npc("mona"));
  assert.ok(copy.playbooks.roster().includes(id));
  assert.deepEqual(copy.model.flows, []);
  const entries = new Map(copy.playbooks.entries().map(book => [book.manifest.id, book]));
  assert.deepEqual(entries.get(triage.id).developers, [{ id, priority: 8 }]);
  assert.equal(entries.get(review.id).enabled, false);
  assert.equal(entries.get(code.id).enabled, false);
  assert.deepEqual(entries.get(code.id).developers, [{ id: "ducky" }]);
});

test("locked teams and residents with active claims cannot be changed", () => {
  const locked = C.createWorld(five(), { ...game(), features: { npcEditor: false } });
  assert.throws(() => locked.updateTeam([], ["ducky"]), /Team editing/);
  assert.throws(() => locked.updateTeam(["mona"], []), /Team editing/);
  const w = C.createWorld(five(), game());
  w.playbooks.enable(triage, ["ducky"]);
  w.step();
  const before = w.playbooks.save();
  assert.ok(before.jobs.length);
  assert.throws(() => w.updateTeam(["mona", "ducky"], ["ducky"]), /active work/);
  assert.ok(w.npc("mona"));
  assert.deepEqual(w.playbooks.save(), before);
});

test("the typed projection preserves all gallery programs, including explicit and omitted models", () => {
  assert.equal(new Set(corpus.map(book => book.id)).size, corpus.length);
  for (const input of corpus) {
    const result = toManifest(projectPlaybook(input));
    assert.deepEqual(result, input);
    assert.deepEqual(C.definePlaybook(result), C.definePlaybook(input));
  }
});

test("the projection rejects ill-typed, cyclic, out-of-range and unsupported syntax in both directions", () => {
  for (const [source, change, reason] of [
    [code, ([q]) => { q.query.checks = "failure"; }, /checks/],
    [review, ([q]) => { q.query.kind = "issue"; }, /pull targets/],
    [triage, ([q, r]) => { q.query.kind = "issue"; r.query = { kind: "pull" }; }, /same kind/],
    [triage, ([q]) => { q.query = { from: "red" }; }, /cycle/],
    [triage, ([, r]) => { r.query.from = "absent"; }, /reference/],
    [triage, ([,,, r]) => { r.rule.when.metric = "red"; }, /metric/],
    [code, ([, r]) => { r.rule.action.strategy = "fast"; }, /strategy/],
    [review, ([, r]) => { r.rule.action.strategy = "rapid"; }, /strategy/],
    [code, ([, r]) => { r.rule.priority = -101; }, /priority/],
    [code, ([q]) => { q.query.minDebt = 0; }, /minDebt/],
    [code, ([, r]) => { r.rule.cooldownMinutes = 10081; }, /cooldown/],
    [triage, ([,,, r]) => { r.rule.when.abovePercent = 25.5; }, /abovePercent/],
    [review, ([, r]) => { r.rule.model.workHours[0][1]++; }, /total 100/],
    [review, ([, r]) => { r.rule.model.workHours[0][0] = 169; }, /workHours/],
    [review, ([, r]) => { r.rule.action.cost = 2; }, /not supported/],
  ]) {
    const input = structuredClone(source), graph = projectPlaybook(input);
    change(input.contributes);
    change(graph.nodes.map(n => n.row));
    assert.throws(() => projectPlaybook(input), reason);
    assert.throws(() => toManifest(graph), reason);
  }
});

test("bounded graphs: every query source palette agrees with validation and renaming preserves all edges", () => {
  // Enumerate all ordered 3-query forests, then reverse each order to exercise forward references.
  const sources = (...names) => [{ kind: "issue" }, { kind: "pull" }, ...names.map(from => ({ from }))];
  for (const a of sources()) for (const b of sources("a")) for (const c of sources("a", "b")) {
    const rows = [a, b, c].map((query, i) => ({ id: "abc"[i], point: "simulation.queries", query }));
    const root = "from" in c ? c.from === "a" || "from" in b ? a : b : c;
    assert.ok("kind" in root);
    const rules = ["first", "second"].map((id, i) => ({ id, point: "simulation.rules", rule: {
      action: { id: root.kind === "issue" ? "delegate" : "repair", targets: "c" },
      when: { metric: "share", abovePercent: i * 100 }, priority: i * 200 - 100, cooldownMinutes: i * 10080,
    } }));
    const input = { version: 1, id: "generated", contributes: [...rows, ...rules,
      { id: "share", point: "simulation.metrics", metric: { ratioOfCounts: ["c", "c"] } }] };
    for (const contributes of [input.contributes, [...input.contributes].reverse()]) {
      const book = { ...input, contributes }, graph = projectPlaybook(book);
      assert.deepEqual(toManifest(graph), book);
      for (const { id } of rows) {
        const node = graph.byId.get(id), options = sourcesFor(graph, node).queries;
        assert.equal(filtersFor(node).some(t => t.id === "checks"), node.kind === "pull");
        for (const { id: from } of rows) {
          const proposed = structuredClone(book);
          const target = proposed.contributes.find(r => r.id === id);
          assert.ok("query" in target);
          target.query = { from };
          if (options.includes(graph.byId.get(from))) C.definePlaybook(proposed);
          else assert.throws(() => C.definePlaybook(proposed));
        }
      }
      rename(graph, graph.byId.get("c"), "target");
      const renamed = toManifest(graph);
      assert.deepEqual(renamed.contributes.find(r => r.metric).metric.ratioOfCounts, ["target", "target"]);
      assert.ok(renamed.contributes.filter(r => r.rule).every(r => r.rule.action.targets === "target"));
      rename(graph, graph.byId.get("target"), "c");
      assert.deepEqual(toManifest(graph), book);
    }
  }
});

test("original and projected playbooks produce identical seeded claims, jobs, payments, outcomes and towns", () => {
  const run = book => {
    const w = C.createWorld(data({
      pulls: [{ ...green("api"), work: { domain: "api" } }, { ...green("fix"), review: "changes" },
        ...["a", "b", "c", "d"].map(id => ({ id, checks: "failure" })),
        { ...green("base"), state: "merged", work: { strategy: "rapid", regions: ["form"] } }],
      issues: [{ id: "urgent", work: { priority: "security", regions: ["form"] } },
        { id: "polish", work: { priority: "ux" } }, { id: "release", work: { domain: "release" } }],
    }), game({}, "paired"));
    const board = w.playbooks;
    board.enable(book, both);
    w.step();
    const reservations = board.save();
    ticks(w, 3000);
    conserved(board);
    assert.deepEqual(w.errors, []);
    const { data: repository, lots, playbooks } = saveOf(w);
    return { reservations, snapshot: board.snapshot(), economy: w.economy(), repository, lots, playbooks };
  };
  const actions = new Set();
  for (const input of corpus) {
    const original = run(input);
    assert.deepEqual(run(toManifest(projectPlaybook(input))), original, input.id);
    for (const event of original.snapshot.trace) if (event.type === "completed") actions.add(event.action);
    if (input.id === "town.review") {
      assert.ok(original.reservations.payroll.reserved > 0);
      assert.ok(original.snapshot.payroll.paid > 0);
    }
  }
  assert.deepEqual(actions, new Set(["code", "delegate", "investigate", "review", "repair", "chat"]));
});
function short(book, minutes = 5) {
  const copy = structuredClone(book), rule = copy.contributes.at(-1).rule;
  rule.model = { version: 1, preferenceOffset: [[-1, 50], [1, 50]], startDelayMinutes: [[0, 50], [1, 50]],
    workMinutes: [[minutes, 50], [minutes + 1, 50]], ...(rule.model.outcome && { outcome: rule.model.outcome }) };
  return copy;
}

test("AI review effort can opt into the same sampled baseline as human review", () => {
  const book = short(review, 7);
  const run = (author, aiTrust, seed, size) => {
    const simulation = { agentReviewRoute: "none", ...(aiTrust && { aiTrust }) };
    const w = C.createWorld(data({ pulls: [{ ...green("p"), author, size }] }), game(simulation, seed));
    const pick = w.playbooks.preview(book, ["mona"]).choices[0].pick;
    assert.ok(pick);
    w.playbooks.enable(book, ["mona"]);
    w.step();
    const job = w.playbooks.save().jobs[0][1];
    return { effort: job.effort, expected: pick.expectedMinutes, key: job.key, rule: job.rule };
  };
  const observed = new Set();
  for (const size of [10, 100]) for (let seed = 1; seed <= 12; seed++) {
    const ai = { verificationMinutes: 15 };
    const human = run("You", ai, seed, size);
    const baseline = run("copilot", { ...ai, reviewEffort: "baseline" }, seed, size);
    const ordinary = run("copilot", null, seed, size);
    const original = run("copilot", ai, seed, size);
    const explicit = run("copilot", { ...ai, reviewEffort: "verification" }, seed, size);
    assert.deepEqual(baseline, human);
    assert.deepEqual(baseline, ordinary);
    assert.deepEqual(original, explicit);
    const scale = size === 100 ? 2 : 1;
    assert.equal(baseline.effort, quantile([[7, 50], [8, 50]], draw(100, ...baseline.key, baseline.rule, "work")) * 60 * scale);
    assert.equal(original.effort, 15 * 60 * scale);
    assert.equal(original.expected - baseline.expected, (15 - 7.5) * scale);
    observed.add(baseline.effort / scale);
  }
  assert.deepEqual([...observed].sort((a, b) => a - b), [7 * 60, 8 * 60]);
  assert.throws(() => C.createWorld(data({}), game({ aiTrust: { reviewEffort: "invalid" } })), /reviewEffort/);
});

test("personal and delegated submissions opt into drafts per playbook, including across saves", () => {
  for (const starter of ["town.code", "town.delegate", "town.codeDraft", "town.delegateDraft"]) {
    const draft = starter.endsWith("Draft"), options = game({}, "drafts");
    const w = C.createWorld(data({ issues: [{ id: "x" }] }), options);
    w.playbooks.enable(short(C.playbooks.find(b => b.id === starter), 1), ["ducky"]);
    w.step();
    const resumed = restore(json(saveOf(w)), options);
    ticks(resumed, 250);
    const pulls = resumed.model.entities.filter(e => e.kind === "pull");
    assert.equal(pulls.length, 1);
    const [pull] = pulls;
    assert.equal(pull.state, draft ? "draft" : "open", starter);
    assert.equal(pull.closes, "x");
    if (!draft) continue;
    resumed.playbooks.enable(short(review), ["mona"]);
    ticks(resumed, 100);
    assert.equal(resumed.resolve(pull.id).state, "draft");
    assert.equal(resumed.approve(pull.id), false);
    assert.equal(resumed.merge(pull.id), false);
    assert.equal(resumed.playbooks.snapshot().stats.reviews, 0);
    resumed.playbooks.enable(C.playbooks.find(b => b.id === "town.ready"), ["ducky"]);
    resumed.step();
    const ready = restore(json(saveOf(resumed)), options);
    const events = [];
    ready.on("pull:ready", e => events.push([e.id, e.by]));
    ticks(ready, 90);
    assert.deepEqual(events, [[pull.id, "ducky"]]);
    assert.equal(ready.resolve(pull.id).state, "open");
    assert.notEqual(ready.resolve(pull.id).review, "approved");
    ticks(ready, 120);
    assert.equal(ready.resolve(pull.id).state, "merged");
    assert.equal(ready.playbooks.snapshot().stats.reviews, 1);
    assert.deepEqual(ready.errors, []);
  }
});

test("draft filters and submission options are limited to their target types", () => {
  const issue = json(code), pull = json(review);
  issue.contributes[0].query.state = "draft";
  assert.throws(() => C.definePlaybook(issue), /state/);
  pull.contributes.at(-1).rule.action.draft = true;
  assert.throws(() => C.definePlaybook(pull), /draft/);
  const invalid = json(delegate);
  invalid.contributes.at(-1).rule.action.draft = "true";
  assert.throws(() => C.definePlaybook(invalid), /draft/);
});

test("opening and ready checks run independently on the same head across a save mid-build", () => {
  const options = game({ buildMinutes: 10 }, "drafts");
  const w = C.createWorld(data({ issues: [{ id: "x" }], runs: [
    { id: "ci", status: "success", workflow: { on: ["pull_request", "ready_for_review"], jobs: ["test"] } },
  ] }), options);
  w.playbooks.enable(short(C.playbooks.find(b => b.id === "town.codeDraft"), 1), ["ducky"]);
  for (let i = 0; i < 150 && !w.playbooks.status("ducky").awaitingCI; i++) w.step();
  const id = w.playbooks.status("ducky").awaitingCI;
  assert.equal(w.resolve(id).state, "draft");
  assert.equal(w.resolve(id).checks, "pending");
  assert.ok(w.markReady(id));
  const resumed = restore(json(saveOf(w)), options);
  ticks(resumed, 12);
  assert.equal(resumed.playbooks.snapshot().stats.prTests, 2);
  assert.equal(resumed.resolve(id).checks, "success");
  const finished = restore(json(saveOf(resumed)), options);
  ticks(finished, 15);
  assert.equal(finished.playbooks.snapshot().stats.prTests, 2);
  assert.equal(finished.resolve(id).checks, "success");
  assert.equal(finished.resolve(id).state, "open");
  assert.deepEqual(finished.errors, []);
});

test("a readiness playbook can trigger checks without taking over manual review", () => {
  const options = game();
  const w = C.createWorld(data({ pulls: [{ ...green("p"), state: "draft" }],
    runs: [{ id: "ci", status: "success", workflow: { on: "ready_for_review", jobs: ["test"] } }] }), options);
  w.playbooks.enable(C.playbooks.find(b => b.id === "town.ready"), ["ducky"]);
  for (let i = 0; i < 100 && w.resolve("p").state === "draft"; i++) w.step();
  assert.equal(w.resolve("p").checks, "pending");
  const resumed = restore(json(saveOf(w)), options);
  ticks(resumed, 10);
  assert.equal(resumed.resolve("p").checks, "success");
  assert.equal(resumed.playbooks.inspect("p").managed, false);
  assert.ok(resumed.approve("p"));
});

test("a manual merge cannot skip the queued ready check before the next board tick", () => {
  const w = C.createWorld(data({ pulls: [{ ...green("p"), state: "draft" }],
    runs: [{ id: "ci", status: "success", workflow: { on: "ready_for_review", jobs: ["test"] } }] }), game());
  w.playbooks.enable(code, ["ducky"]);
  assert.ok(w.markReady("p"));
  assert.ok(w.approve("p"));
  assert.equal(w.merge("p"), false);
  ticks(w, 10);
  assert.ok(w.merge("p"));
});

test("ready-only checks can fail a green draft but cannot clear an existing failure", () => {
  const w = C.createWorld(data({ pulls: [
    { id: "broken", state: "draft", checks: "success", work: { regions: ["form"],
      files: [{ path: "ui:form", build: true, test: false, use: true }] } },
    { id: "red", state: "draft", checks: "failure" },
  ], runs: [{ id: "ci", status: "success", workflow: { on: "ready_for_review", jobs: ["test"] } }] }), game());
  w.playbooks.enable(review, ["mona"]);
  ticks(w, 10);
  assert.equal(w.playbooks.snapshot().stats.prTests, 0);
  assert.ok(w.markReady("broken"));
  assert.ok(w.markReady("red"));
  w.step();
  assert.equal(w.resolve("broken").checks, "pending");
  assert.equal(w.resolve("red").checks, "failure");
  ticks(w, 10);
  assert.equal(w.resolve("broken").checks, "failure");
  assert.equal(w.playbooks.inspect("broken").failedCheck, "test");
  assert.equal(w.resolve("red").checks, "failure");
  assert.equal(w.playbooks.snapshot().stats.reviews, 0);
});

const manager = { id: "a-pm", avatar: "waypoint", script: "idle", label: "Program manager" };
const pmGame = (simulation = {}) => game({ ...simulation,
  developers: { "a-pm": { role: "pm" }, ...simulation.developers } });

test("chat preserves the claimed template across a save and counts open items at completion", () => {
  const book = json(C.playbooks.find(b => b.id === "town.chat"));
  const action = book.contributes.at(-1).rule.action;
  for (const template of [undefined, 4, "Write my own", "constructor"]) {
    action.template = template;
    assert.throws(() => C.definePlaybook(book), /Chat template/);
  }
  action.template = "issues";
  action.message = "Hello";
  assert.throws(() => C.definePlaybook(book), /message is not supported/);
  delete action.message;
  const town = data({ people: [manager] });
  const locked = C.createWorld(town, { ...pmGame(), features: { clover: false } });
  assert.equal(locked.playbooks.preview(book, [manager.id]).choices[0].reason, "Clover chat disabled");
  const w = C.createWorld(town, pmGame());
  w.playbooks.enable(book, [manager.id]);
  w.step();
  action.template = "greeting";
  w.playbooks.enable(book, [manager.id]);
  const copy = restore(json(saveOf(w)), pmGame());
  copy.update({ ...town, issues: [{ id: "new", number: 42 }, { id: "done", state: "closed" }, { id: "local" }] });
  const posts = [];
  copy.on("playbook:completed", e => posts.push([e.action, e.owner, e.result]));
  ticks(copy, 120);
  assert.deepEqual(posts, [["chat", manager.id, "Open issues: 2 (#42, #local)."]]);
  assert.equal(copy.npc(manager.id).speech.text, posts[0][2]);
});

test("chat omits empty references and limits long lists without changing the count", () => {
  const book = json(C.playbooks.find(b => b.id === "town.chat"));
  book.contributes.at(-1).rule.action.template = "pulls";
  for (const [town, text] of [[data({ pulls: [] }), "Open pull requests: 0."],
    [five(), "Open pull requests: 5 (#1, #2, #3, +2 more)."]]) {
    const w = C.createWorld(town, game());
    w.playbooks.enable(book, ["mona"]);
    ticks(w, 120);
    assert.equal(w.playbooks.snapshot().trace.find(e => e.type === "completed")?.result, text);
  }
});

test("PM planning works from an empty town, stays inert until enabled and replays mid-claim", () => {
  const options = pmGame(), w = C.createWorld(data({ people: [manager], issues: [], pulls: [] }), options);
  const book = short(createIssue, 1), b = w.playbooks;
  assert.equal(b.preview(book, [manager.id]).choices[0].pick.action, "createIssue");
  b.pin(book);
  ticks(w, 120);
  assert.equal(w.model.entities.filter(e => e.kind === "issue").length, 0);
  b.enable(book, [manager.id]);
  ticks(w, 10);
  const copy = restore(json(saveOf(w)), options);
  ticks(w, 110);
  ticks(copy, 110);
  assert.deepEqual(C.toState(copy.model), C.toState(w.model));
  assert.deepEqual(copy.playbooks.save(), b.save());
  const issues = w.model.entities.filter(e => e.kind === "issue");
  assert.equal(issues.length, 1);
  assert.ok(issues[0].work.domain);
  assert.equal(issues[0].work.unplaced, true);
  assert.equal(w.plan.lots.has(issues[0].id), false);
  assert.equal(issues[0].assignee, "");
  assert.equal(claims(b).length, 1);
  assert.match(b.status(manager.id).last.result, /^Created /);
  assert.deepEqual(w.errors, []);
});

test("PM epics atomically create an issue with two linked children, never an implementation of the parent", () => {
  const options = pmGame(), w = C.createWorld(data({ people: [manager, { id: "dev", avatar: "ducky", script: "idle" }] }), options);
  w.playbooks.enable(short(createEpic, 1), [manager.id]);
  ticks(w, 90);
  const issues = w.model.entities.filter(e => e.kind === "issue"), epic = issues.find(e => e.labels.includes("epic"));
  assert.equal(issues.length, 3);
  const children = epic.related.filter(link => link.relation === "subIssue");
  assert.equal(children.length, 2);
  for (const child of children) assert.ok(w.resolve(child.id).related.some(link => link.relation === "parent" && link.id === epic.id));
  assert.ok(issues.every(issue => issue.work.unplaced && !w.plan.lots.has(issue.id)));
  w.playbooks.enable(short(place, 1), [manager.id]);
  ticks(w, 300);
  assert.ok(issues.every(issue => w.plan.lots.has(issue.id)));
  const preview = w.playbooks.preview(code, ["dev"]).choices.find(choice => choice.id === "dev");
  assert.ok(children.some(child => preview.pick.target === child.id));
  assert.ok(preview.reasons.some(reason => reason.target === epic.id && reason.reason === "Implement the child issues"));
  const copy = restore(json(saveOf(w)), options);
  assert.deepEqual(copy.resolve(epic.id).related, epic.related);
  w.playbooks.disable(createEpic.id);
  w.playbooks.disable(place.id);
  for (const child of children) w.editIssue(child.id, { state: "closed" });
  ticks(w, 1441);
  assert.ok(children.every(child => !w.model.byId.has(child.id)));
  const afterExpiry = w.playbooks.preview(code, ["dev"]).choices.find(choice => choice.id === "dev");
  assert.equal(afterExpiry.pick, null);
  assert.ok(afterExpiry.reasons.some(reason => reason.target === epic.id && reason.reason === "Implement the child issues"));
  assert.deepEqual(w.errors, []);
});

test("PMs close epics only after their child issues are closed, freeing the planning backlog", () => {
  const options = pmGame({ planningLimit: 3 }), w = C.createWorld(data({ people: [manager] }), options);
  const closeEpic = C.playbooks.find(book => book.id === "town.closeEpic");
  w.playbooks.enable(short(createEpic, 1), [manager.id]);
  w.playbooks.enable(short(place, 1), [manager.id]);
  ticks(w, 400);
  w.playbooks.disable(createEpic.id);
  const epic = w.model.entities.find(e => e.kind === "issue" && e.labels.includes("epic"));
  const children = epic.related.filter(link => link.relation === "subIssue").map(link => link.id);
  assert.ok(w.plan.lots.has(epic.id));
  const pending = w.playbooks.preview(closeEpic, [manager.id]).choices[0];
  assert.equal(pending.pick, null);
  assert.ok(pending.reasons.some(r => r.target === epic.id && r.reason === "Child issues still open"));
  for (const id of children) w.editIssue(id, { state: "closed" });
  ticks(w, 1441);
  assert.ok(children.every(id => !w.model.byId.has(id)));
  assert.equal(w.resolve(epic.id).state, "open");
  const plan = () => w.playbooks.preview(createEpic, [manager.id]).choices[0].reasons.map(r => r.reason);
  assert.ok(plan().includes("Planning backlog limit reached"));
  w.playbooks.enable(short(closeEpic, 1), [manager.id]);
  ticks(w, 300);
  assert.equal(w.resolve(epic.id).state, "closed");
  assert.equal(w.resolve(epic.id).closeReason, "completed");
  assert.match(w.playbooks.status(manager.id).last.result, new RegExp(`Closed ${epic.id}`));
  assert.ok(!plan().includes("Planning backlog limit reached"));
  assert.deepEqual(w.errors, []);
});

test("PM assignment selects a qualified resident, not every developer sharing their avatar", () => {
  const people = [manager, ...["b-dev", "c-dev"].map(id => ({ id, avatar: "ducky", script: "idle" }))];
  const w = C.createWorld(data({ people, issues: [{ id: "task", work: { domain: "api" } }] }), pmGame({
    developers: { "b-dev": { skills: { ui: 100 } }, "c-dev": { skills: { api: 100 } } },
  }));
  const b = w.playbooks;
  b.enable(short(assign, 1), [manager.id]);
  b.enable(short(code, 120), ["b-dev", "c-dev"]);
  ticks(w, 90);
  assert.equal(w.resolve("task").assignee, "ducky");
  assert.equal(w.resolve("task").work.assigneeId, "c-dev");
  assert.match(w.resolve("task").timeline.at(-1).text, /assigned Ducky/);
  assert.match(b.status(manager.id).last.result, /Assigned to c-dev/);
  assert.equal(b.status("c-dev").doing.target, "task");
  const copy = restore(json(saveOf(w)), pmGame());
  assert.equal(copy.resolve("task").work.assigneeId, "c-dev");
  assert.equal(copy.playbooks.status("c-dev").doing.target, "task");
  assert.deepEqual(w.errors, []);

  const same = C.createWorld(data({ people, issues: [{ id: "task", assignee: "ducky",
    work: { assigneeId: "c-dev" } }] }), pmGame());
  assert.equal(same.playbooks.preview(code, ["b-dev"]).choices[0].pick, null);
  assert.equal(same.playbooks.preview(code, ["c-dev"]).choices[0].pick.target, "task");
  same.editIssue("task", { assignee: "" }, "You");
  assert.equal(same.resolve("task").work.assigneeId, undefined);
  assert.equal(same.playbooks.preview(code, ["b-dev"]).choices[0].pick.target, "task");
});

test("availability breaks an assignment tie without needing an active meeting", () => {
  const people = [manager, { id: "b-dev", avatar: "mona", script: "idle" }, { id: "c-dev", avatar: "ducky", script: "idle" }];
  for (const assignment of ["available", "load"]) {
    const w = C.createWorld(data({ people, issues: [{ id: "i" }] }), pmGame());
    const b = w.playbooks, plan = short(assign, 1);
    plan.contributes.at(-1).rule.action.assignment = assignment;
    b.enable(short(code, 200), ["b-dev", "c-dev"]);
    ticks(w, 110);
    assert.equal(b.flow("b-dev").cognitiveState, "inFlow");
    const next = w.fileIssue({ title: "Next task" });
    b.enable(plan, [manager.id]);
    ticks(w, 90);
    assert.equal(w.resolve(next).work.assigneeId, assignment === "available" ? "c-dev" : "b-dev");
    assert.deepEqual(w.errors, []);
  }
});

test("PMs choose unplaced backlog issues and expose their lots for developers to claim without assignment", () => {
  const second = { ...manager, id: "b-pm" }, options = pmGame({ developers: { [second.id]: { role: "pm" } } });
  const w = C.createWorld(data({
    people: [manager, second, { id: "dev", avatar: "ducky", script: "idle" }],
    issues: [{ id: "queued", work: { domain: "api", regions: ["search"], requireCI: false, unplaced: true } }],
  }), options);
  const b = w.playbooks;
  b.enable(short(code, 120), ["dev"]);
  const issue = () => w.resolve("queued");
  assert.equal(w.plan.lots.has("queued"), false);
  assert.equal(b.status("dev").reason, "Waiting for placement");
  assert.equal(b.preview(assign, [manager.id]).choices[0].reason, "Waiting for placement");
  assert.equal(b.preview(delegate, ["dev"]).choices[0].reason, "Waiting for placement");
  const quiet = C.createWorld(data({
    people: [{ id: "dev", avatar: "ducky", script: "idle" }],
    issues: [{ id: "queued", work: { domain: "api", regions: ["search"], requireCI: false, unplaced: true } }],
  }), { ...options, features: { clover: false } });
  quiet.playbooks.enable(json(C.playbooks.find(p => p.id === "town.chat")), ["dev"]);
  quiet.playbooks.enable(short(code, 120), ["dev"]);
  assert.equal(quiet.playbooks.status("dev").reason, "Waiting for placement");
  assert.equal(w.code("queued", "ducky"), "");
  const events = [];
  w.on("issue:placed", event => events.push(event));
  b.enable(short(place, 30), [{ id: manager.id, priority: 40 }, second.id]);
  ticks(w, 10);
  assert.equal(b.status(manager.id).doing.target, "queued");
  assert.equal(claims(b).filter(claim => claim.target === "queued").length, 1);
  assert.equal(w.plan.lots.has("queued"), false);
  const copy = restore(json(saveOf(w)), options);
  assert.equal(copy.plan.lots.has("queued"), false);
  ticks(w, 90);
  ticks(copy, 90);
  assert.deepEqual(C.toState(copy.model), C.toState(w.model));
  assert.deepEqual(copy.playbooks.save(), b.save());
  assert.equal(w.plan.lots.has("queued"), true);
  assert.deepEqual(issue().work, { domain: "api", regions: ["search"], requireCI: false });
  assert.equal(issue().assignee, "");
  assert.deepEqual(events, [{ type: "issue:placed", id: "queued", by: manager.id }]);
  assert.deepEqual(b.currentWork("dev"), { action: "code", target: "queued", phase: "edit", cognitiveState: "inFlow" });
  ticks(w, 300);
  ticks(copy, 300);
  assert.deepEqual(C.toState(copy.model), C.toState(w.model));
  const pull = w.model.entities.find(e => e.kind === "pull" && e.closes === "queued");
  assert.equal(pull.work.requireCI, false);
  assert.deepEqual(pull.work.files.map(file => file.path), ["api:search"]);
  assert.deepEqual(w.errors, []);
});

test("PM planning respects backlog and issue feature limits without partial epics or fallback workers", () => {
  const input = data({ people: [manager], issues: [], pulls: [] });
  const w = C.createWorld(input, pmGame({ planningLimit: 2 }));
  const b = w.playbooks;
  b.enable(short(createEpic, 1), [manager.id]);
  ticks(w, 120);
  assert.equal(w.model.entities.filter(e => e.kind === "issue").length, 0);
  assert.equal(b.status(manager.id).reason, "Planning backlog limit reached");
  b.enable(short(createIssue, 1), [manager.id]);
  ticks(w, 2 * 1440);
  assert.equal(w.model.entities.filter(e => e.kind === "issue").length, 2);
  assert.equal(b.status(manager.id).reason, "Planning backlog limit reached");
  const off = C.createWorld(input, { ...pmGame(), features: { issues: false } });
  assert.equal(off.playbooks.preview(createIssue, [manager.id]).choices[0].pick, null);
  const nobody = C.createWorld(data({ people: [manager], issues: [{ id: "task" }] }), pmGame());
  assert.match(nobody.playbooks.preview(assign, [manager.id]).choices[0].reason, /No qualified developer/);
  assert.equal(nobody.playbooks.preview(code, [manager.id]).choices[0].pick, null);
  const ordinary = C.createWorld(data({ issues: [] }), game());
  assert.equal(ordinary.playbooks.preview(createIssue, ["ducky"]).choices[0].reason, "Requires a planning responsibility");
});

test("hybrid responsibility permits a PM to delegate and an engineer to plan on the same board", () => {
  const responsibilities = ["planning", "engineering"];
  const w = C.createWorld(data({ people: [manager, { id: "a-dev", avatar: "ducky", script: "idle" }],
    issues: [{ id: "task" }], pulls: [] }), game({ developers: {
    "a-pm": { role: "pm", responsibilities }, "a-dev": { responsibilities },
  } }));
  assert.equal(w.playbooks.preview(delegate, [manager.id]).choices[0].pick.action, "delegate");
  assert.equal(w.playbooks.preview(createIssue, ["a-dev"]).choices[0].pick.action, "createIssue");
  w.playbooks.enable(code, [manager.id]);
  assert.equal(w.playbooks.preview(assign, ["a-dev"]).choices.find(c => c.id === "a-dev").pick.action, "assign");
});

test("a filed or edited issue carries the player's debt strategy into its work", () => {
  const w = C.createWorld(data({ issues: [] }), game());
  const id = w.fileIssue({ title: "Ship search", strategy: "rapid" }, "You");
  assert.equal(w.model.byId.get(id).work.strategy, "rapid");
  assert.deepEqual(w.editIssue(id, { strategy: "refactor" }, "You"), ["strategy"]);
  assert.equal(w.model.byId.get(id).work.strategy, "refactor");
  assert.match(w.model.byId.get(id).timeline.at(-1).text, /debt strategy/);
  w.editIssue(id, { strategy: "" }, "You");
  assert.equal(w.model.byId.get(id).work.strategy, undefined);
  assert.throws(() => w.fileIssue({ title: "Bad", strategy: "yolo" }, "You"), /strategy/);
});

test("debt settles once on merge, stays local and caps concurrent repayments at the remaining balance", () => {
  const pull = (id, strategy, region = "form", domain = "ui") => ({
    ...green(id), state: "open", feature: "", review: "approved", work: { domain, regions: [region], strategy },
  });
  const initial = { ...pull("fast", "rapid"), feature: "shop" };
  const input = data({ features: [{ id: "shop" }], pulls: [initial] });
  const w = C.createWorld(input, game());
  const totals = () => {
    const { debt, debtBorrowed, debtRepaid, debtInterest } = C.summarize(w.model);
    assert.equal(debt, debtBorrowed - debtRepaid);
    return [debt, debtBorrowed, debtRepaid, debtInterest];
  };
  assert.equal(w.model.byId.get("fast").debtDelta, 30);
  assert.deepEqual(totals(), [0, 0, 0, 0]);
  assert.ok(w.merge("fast"));
  assert.equal(w.merge("fast"), false);
  initial.state = "merged";
  w.update(input);
  ticks(w, 1000);
  assert.deepEqual(totals(), [30, 30, 0, 0]);
  assert.equal(w.model.byId.get("shop").debt, 30);
  input.pulls.push(pull("other", "refactor", "list"), pull("api", "refactor", "form", "api"),
    { ...pull("closed", "rapid"), state: "closed" }, pull("one", "refactor"), pull("two", "refactor"));
  w.update(input);
  assert.deepEqual(totals(), [30, 30, 0, 18]);
  for (const id of ["other", "api"]) {
    assert.equal(w.model.byId.get(id).debtDelta, 0);
    assert.equal(w.model.byId.get(id).interest, 0);
  }
  assert.equal(w.model.byId.get("closed").interest, 6);
  assert.equal(w.model.byId.get("one").debtDelta, -30);
  assert.ok(w.merge("two"));
  assert.ok(w.merge("one"));
  assert.equal(w.model.byId.get("shop").debt, 0);
  assert.equal(w.model.byId.get("one").debtDelta, 0);
  assert.deepEqual(totals(), [0, 30, 30, 18]);
  const copy = restore(json(saveOf(w)), game());
  assert.deepEqual(copy.model.debt, w.model.debt);
  assert.equal(copy.model.byId.get("two").debtDelta, -30);
  assert.equal(C.createWorld(input, game(), { live: true }).model.debt, undefined);
  assert.equal(C.createWorld(input, { debt: false }).model.byId.get("fast").debtDelta, undefined);
});

test("debt queries follow merges, rank forecast savings and allow borrowing on urgent issues", () => {
  const work = region => ({ regions: [region], strategy: "rapid" });
  const w = C.createWorld(data({
    pulls: ["hot", "cold"].map(id => ({ ...green(id), review: "approved", work: work(id) })).concat(
      Array.from({ length: 6 }, (_, i) => ({ ...green(`touch${i}`), review: "approved", work: work("hot"), state: "closed" }))),
    issues: [{ id: "a", work: work("cold") }, { id: "b", work: work("hot") },
      { id: "c", work: { priority: "security", regions: ["other"] } }],
  }), game());
  const book = short(code, 60), [query, rule] = book.contributes;
  Object.assign(query.query, { minDebt: 10, minForecast: 1 });
  rule.rule.action.strategy = "refactor";
  w.playbooks.enable(book, ["mona"]);
  assert.equal(w.playbooks.status("mona").todo.length, 0);
  assert.ok(w.merge("hot") && w.merge("cold"));
  const choices = w.playbooks.status("mona").todo;
  assert.deepEqual(choices.map(o => o.target), ["b", "a"]);
  assert.ok(choices[0].parts.maintenance > 0);
  const urgent = short(code, 60);
  urgent.contributes[0].query.priority = "security";
  urgent.contributes[1].rule.action.strategy = "rapid";
  assert.equal(w.playbooks.preview(urgent, ["mona"]).choices[0].pick.target, "c");
  assert.throws(() => C.defineGame({ debt: { interestPercent: 101 } }), /interestPercent/);
});

test("same-seed rapid delivery wins the first deadline, continuous refactoring wins sustained work", () => {
  function run(policy, reload = false) {
    const input = data({ pulls: [{ id: "old", state: "merged", work: { strategy: "rapid", regions: ["r"] } }], issues: [] });
    const options = { ...game({ repair: { defectDensity: 0 }, developers: { mona: { skills: { ui: 100 } } } }), seed: 42 };
    let w = C.createWorld(input, options);
    for (const book of [code, review, repair]) w.playbooks.enable(short(book, book === code ? 60 : 2), [book === review ? "ducky" : "mona"]);
    const times = [];
    for (let i = 0; i < 12; i++) {
      const strategy = policy === "deferred" ? i < 2 ? "rapid" : "refactor" : policy;
      input.issues.push({ id: `i${i}`, work: { regions: ["r"], strategy } });
      w.update(input);
      if (reload && i === 2) {
        ticks(w, 80);
        w = restore(json(saveOf(w)), options);
      }
      for (let j = 0; j < 6000 && w.model.debt.entries.filter(e => e.order).length < i + 2; j++) w.step();
      const { now, stats } = w.playbooks.snapshot();
      assert.equal(stats.merges, i + 1);
      times.push(now / 60 - 540);
    }
    assert.deepEqual(w.errors, []);
    return { times, debt: w.model.debt, trace: json(w.playbooks.snapshot().trace) };
  }
  const rapid = run("rapid"), continuous = run("refactor"), deferred = run("deferred");
  assert.deepEqual(run("deferred", true), deferred);
  assert.ok(rapid.times[0] < continuous.times[0]);
  assert.deepEqual(deferred.times.slice(0, 2), rapid.times.slice(0, 2));
  assert.ok(continuous.times.at(-1) < rapid.times.at(-1) && continuous.times.at(-1) < deferred.times.at(-1));
  assert.ok(continuous.debt.interest < deferred.debt.interest && deferred.debt.interest < rapid.debt.interest);
  assert.equal(deferred.debt.principal, 0);
  assert.equal(rapid.debt.interest, 300);
});

test("generated file paths follow the pull's owner/repo, including cross-repository work", () => {
  function paths(name, repo = undefined) {
    const w = C.createWorld(data({ name, pulls: [{ id: "p", size: 500, repo }] }), game());
    w.playbooks.enable(review, ["ducky"]);
    return w.playbooks.inspect("p").files.map(f => f.path);
  }
  const local = paths("one/shared");
  assert.notDeepEqual(paths("two/shared"), local);
  assert.deepEqual(paths("two/shared", "one/shared"), local);
});

test("factory quotes price the same footprint into duration and AIC before applying caps", () => {
  function run(strategy, maxAic = 100) {
    const input = data({ issues: [{ id: "i", work: { regions: ["r"], strategy } }],
      agents: [{ id: "f", engine: "copilot", workflow: { outputs: ["create-pull-request"], maxAic } }],
      pulls: [{ id: "base", state: "merged", work: { regions: ["r"], strategy: "rapid" } }] });
    const w = C.createWorld(input, { seed: 1 });
    w.dispatch("f", "i");
    w.step();
    const until = w.workflowStatus("f").until;
    ticks(w, 2400);
    return { until, spent: w.economy().spent, pull: w.model.entities.find(e => e.closes === "i") };
  }
  const fast = run("rapid"), regular = run("standard"), clean = run("refactor");
  assert.ok(fast.until < regular.until && regular.until < clean.until);
  assert.ok(fast.spent < regular.spent && regular.spent < clean.spent);
  assert.equal(clean.pull.debtDelta, -30);
  assert.equal(clean.pull.interest, 6);
  assert.equal(run("refactor", 5).pull, undefined);
});
function conserved(board) {
  const { payroll, ledger } = board.snapshot();
  const { items, jobs } = board.save();
  const { issued, reserved, available, paid, expired } = payroll;
  assert.equal(issued, reserved + available + paid + expired);
  assert.equal(reserved, jobs.reduce((sum, [, j]) => sum + j.pay, 0));
  for (const [type, r] of Object.entries(ledger)) {
    const active = items.flatMap(([, p]) => p.bugs.filter(b => b.type === type));
    assert.equal(r.initial + r.regressions, r.removed + r.escaped + r.pending);
    assert.equal(r.test + r.review, r.removed + r.knownPending + r.knownEscaped);
    assert.equal(r.pending - r.withdrawn, active.length);
    assert.equal(r.knownPending - r.knownWithdrawn, active.filter(b => b.found).length);
  }
}

test("portable contributions resolve forward references, reject invalid graphs and never run data as code", () => {
  const copy = json(triage);
  copy.contributes.reverse();
  const book = C.definePlaybook(copy);
  copy.contributes[0].rule.priority++;
  assert.equal(book.contributes[0].rule.priority, 10);
  assert.ok(Object.isFrozen(book.contributes[0].rule.model.preferenceOffset));
  const invalid = (change, reason) => {
    const book = json(triage);
    change(book.contributes, book.contributes.at(-1).rule);
    assert.throws(() => C.definePlaybook(book), reason);
  };
  invalid(([q]) => { q.query = { from: "red" }; }, /cycle/);
  invalid(([, q]) => { q.id = "open"; }, /duplicate/);
  invalid(([, q]) => { q.query.compute = "fetch()"; }, /compute is not supported/);
  invalid((_, r) => { r.when.metric = "other.risk"; }, /reference/);
  invalid((_, r) => { r.action.id = "merge"; }, /action.id/);
  invalid((_, r) => { r.model.workHours[0][1]--; }, /total 100/);
  invalid((_, r) => { r.model.workMinutes = [[1, 80], [2, 20]]; }, /exactly one/);
  assert.throws(() => C.defineGame({ simulation: { meetings: [{ start: 1019, minutes: 2 }] } }), /meeting minutes/);
  assert.throws(() => C.normalize(data({ issues: [{ id: "i", work: { regions: ["a"], alternatives: [["a", "b"]] } }] })), /same number/);
});

test("exact starter tickets: unbiased tail rejection, 44% ties and 72/28 stable order; frequencies are a separate check", () => {
  const words = [4294967295, 4294967200, 4294967199];
  assert.equal(ticket(100, () => words.shift() / 2 ** 32), 99);
  assert.equal(words.length, 0);
  const model = triage.contributes.at(-1).rule.model;
  const enumerate = rows => Array.from({ length: 100 }, (_, i) => quantile(rows, i));
  const prefs = enumerate(model.preferenceOffset);
  let ties = 0, first = 0;
  for (const x of prefs) for (const y of prefs) { ties += +(x === y); first += +(x >= y); }
  assert.deepEqual([ties, first, 10000 - first], [4400, 7200, 2800]);
  const hours = [...enumerate(model.startDelayHours), ...enumerate(model.workHours)];
  assert.equal(hours.reduce((a, b) => a + b), 820);
  let successes = 0;
  for (let i = 0; i < 10000; i++) if (quantile(model.outcome, draw(100, i, "outcome")) === "investigated") successes++;
  assert.ok(Math.abs(successes - 8000) < 200, `observed ${successes}/10000`);
});

test("materialized sets follow equal-count swaps, successful recovery and removal like full recomputation", () => {
  const rows = five(), b = materialize(triage, C.normalize(rows));
  const edits = /** @type {const} */ ([[0, "success"], [2, "failure"], [2, "success"], [2, "failure"], [2, "pending"], [4, null]]);
  for (const [i, checks] of edits) {
    const row = rows.pulls[i];
    if (checks) row.checks = checks; else rows.pulls.splice(i, 1);
    const next = C.normalize(rows);
    b.update(row.id, next.byId.get(row.id));
    const expected = materialize(triage, next);
    assert.deepEqual(b.rules[0].targets, expected.rules[0].targets);
    assert.deepEqual(b.rules[0].counts, expected.rules[0].counts);
  }
});

test("simultaneous test findings use the same threshold snapshot in preview and play; withdrawn heads are not fixes", () => {
  const input = data({ runs, pulls: ["a", "b"].map(id => ({ ...green(id), size: 180, health: 0, work: { head: "start", regions: ["x", "y", "z"] } })) });
  const w = C.createWorld(input, game({ coverage: coverage(100) }, "ratio")), b = w.playbooks;
  const book = json(triage);
  book.contributes[1].query.checks = "success";
  book.contributes.at(-1).rule = { ...review.contributes.at(-1).rule, when: { metric: "risk", abovePercent: 75 } };
  const preview = b.preview(book, both);
  assert.deepEqual(preview.rules[0].counts, [0, 2]);
  b.enable(book, both);
  w.step();
  assert.deepEqual(b.preview(book, both).rules, preview.rules);
  assert.ok(input.pulls.every(p => b.inspect(p.id).findings.length > 0));
  input.pulls[0].work.head = "external";
  input.pulls.pop();
  w.update(input);
  conserved(b);
  assert.ok(Object.values(b.snapshot().ledger).some(r => r.withdrawn && !r.removed));
});

test("swapping identities exposes simultaneous ID bias without overriding personal preferences", () => {
  for (const [first, last] of [["mona", "ducky"], ["ducky", "mona"]]) {
    const people = [{ id: "a", avatar: first }, { id: "z", avatar: last }];
    const issues = [{ id: "one", work: { domain: "ui" } }];
    const w = C.createWorld(data({ people, issues }), game({ developers: { a: { affinity: { api: 10 } } } }));
    const b = w.playbooks;
    const choices = () => b.preview(code, ["z", "a"]).choices;
    const [winner, other] = choices();
    assert.equal(w.resolve(winner.pick.owner).avatar, first);
    assert.equal(other.pick, null);
    issues.push({ id: "two", work: { domain: "api" } });
    w.update(data({ people, issues }));
    assert.equal(choices()[0].pick.target, "two");
    issues[0].work.domain = "api"; issues[1].work.domain = "ui";
    w.update(data({ people, issues }));
    assert.equal(choices()[0].pick.target, "one");
  }
});

test("a nearby PR claim blocks other playbooks in the same round until its simulated deadline, even after reload", () => {
  const options = game({ claimTtlMinutes: 5, developers: { ducky: { communicationPercent: 100 } } });
  const w = C.createWorld(data({ pulls: [{ id: "red", checks: "failure" }] }), options), b = w.playbooks;
  b.enable(triage, ["ducky"]);
  const before = b.save();
  const preview = b.preview(repair, ["mona"]).choices.find(c => c.id === "mona");
  assert.equal(preview.pick, null);
  assert.equal(preview.reason, "Claimed by ducky");
  assert.deepEqual(b.save(), before);
  b.enable(repair, ["mona"]);
  w.step();
  const expires = 9 * HOUR + 5 * 60;
  assert.deepEqual(b.inspect("red").owners, ["ducky"]);
  assert.deepEqual(b.status("mona").rememberedClaims, [{ owner: "ducky", action: "investigate", target: "red", expires }]);
  const save = json(saveOf(w)), copy = restore(save, options);
  save.playbooks.jobs[0][1].broadcast.to.push("ducky");
  assert.throws(() => restore(save, options), /Invalid saved claim broadcast/);
  for (const city of [w, copy]) {
    const board = city.playbooks;
    ticks(city, 3);
    assert.equal(board.status("mona").reason, "Claimed by ducky");
    city.step();
    assert.equal(board.snapshot().now, expires);
    assert.deepEqual(board.status("mona").rememberedClaims, []);
    assert.equal(board.status("mona").todo[0].target, "red");
    city.step();
    assert.equal(claims(board)[1].time, expires);
    assert.deepEqual(board.inspect("red").owners, ["ducky", "mona"]);
    conserved(board);
  }
  assert.deepEqual(json(copy.playbooks.save()), json(b.save()));
});

test("only neighbors in range at broadcast time hear a claim, and replacing the head clears it", () => {
  const input = data({ pulls: [{ id: "red", checks: "failure", work: { head: "h1" } }] });
  for (const [distance, communicationPercent, heard] of [[3, 100, true], [3.1, 100, false], [0, 0, false]]) {
    const w = C.createWorld(input, game({ claimRadius: 3, developers: { ducky: { communicationPercent } } }));
    const b = w.playbooks;
    w.npc("mona").z = w.npc("ducky").z + distance;
    b.enable(triage, ["ducky"]);
    b.enable(repair, ["mona"]);
    w.step();
    assert.equal(b.status("mona").rememberedClaims.length, Number(heard));
    assert.equal(b.inspect("red").owners.length, heard ? 1 : 2);
    w.npc("mona").z = w.npc("ducky").z + (heard ? 10 : 0);
    assert.equal(b.preview(repair, ["mona"]).choices[1].reason, heard ? "Claimed by ducky" : "Claimed by mona");
    w.update(data({ pulls: [{ id: "red", checks: "failure", work: { head: "h2" } }] }));
    assert.deepEqual(b.status("mona").rememberedClaims, []);
    assert.equal(b.status("mona").todo[0].action, "repair");
    conserved(b);
  }
});

test("a perfect communicator can still be missed; disabled Clover and foreign targets never broadcast", () => {
  for (const { clover = true, repo, seed } of [{ seed: "57" }, { clover: false }, { repo: "other/repo" }]) {
    const input = data({ pulls: [{ id: "red", number: 3, checks: "failure", repo }] });
    const options = game({ developers: { ducky: { communicationPercent: 100 } } }, seed);
    const w = C.createWorld(input, { ...options, features: { clover } }), b = w.playbooks;
    b.enable(triage, ["ducky"]);
    b.enable(repair, ["mona"]);
    w.step();
    assert.deepEqual(b.inspect("red").owners, ["ducky", "mona"]);
    assert.deepEqual(b.status("mona").rememberedClaims, []);
    assert.deepEqual(["ducky", "mona"].map(id => w.npc(id).speech?.text), clover && !repo ?
      ["I'll investigate PR #3.", "I'll repair PR #3."] : [undefined, undefined]);
  }
});

test("issue broadcasts use seeded per-listener delivery without giving away or duplicating a missed seat", () => {
  const people = ["a", "b", "c", "d"].map(id => ({ id, script: "idle", avatar: "mona" }));
  const input = data({ people, issues: [{ id: "issue" }] });
  for (const order of [people, people.toReversed()]) {
    const w = C.createWorld({ ...input, people: order }, { ...game({ developers: { a: { communicationPercent: 40 } } }), seed: 1 });
    const b = w.playbooks;
    b.enable(code, order.map(p => p.id));
    w.step();
    assert.deepEqual(b.inspect("issue").owners, ["a"]);
    assert.deepEqual(b.status("a").rememberedClaims, []);
    assert.deepEqual(b.status("b").rememberedClaims, []);
    assert.equal(b.status("b").reason, "Work slot occupied");
    for (const id of ["c", "d"]) {
      assert.equal(b.status(id).reason, "Claimed by a");
      assert.equal(b.status(id).rememberedClaims[0].target, "issue");
    }
    w.updateTeam(["c"], []);
    const copy = restore(json(saveOf(w)), game());
    assert.equal(copy.playbooks.status("d").reason, "Claimed by a");
    conserved(b);
  }
  for (const simulation of [{ claimRadius: -1 }, { claimTtlMinutes: 0 }, { developers: { a: { communicationPercent: 101 } } }])
    assert.throws(() => C.createWorld(input, game(simulation)), /must be an integer/);
});

test("a portal cannot move a developer away from an active playbook claim", () => {
  const w = C.createWorld(five(), game()), other = C.createWorld(data({ people: [] }), game());
  w.enablePortal(true);
  other.enablePortal(false);
  w.playbooks.enable(triage, both);
  w.step();
  const [{ owner }] = claims(w.playbooks);
  const jobs = w.playbooks.save().jobs;
  assert.match(w.teleport(owner, other), /unavailable/);
  assert.deepEqual(w.playbooks.save().jobs, jobs);
  assert.ok(w.npc(owner));
  assert.equal(other.npc(owner), null);
});

test("preview is inert, strict at 40%, and duplicate playbooks share tickets and exclusive resident claims", () => {
  const w = C.createWorld(five(), game()), b = w.playbooks;
  const baseline = C.createWorld(five(), game(), { playbooks: false });
  const equal = json(triage);
  equal.contributes.at(-1).rule.when.abovePercent = 40;
  assert.match(b.preview(equal, both).rules[0].reason, /40% is not above 40%/);
  const preview = b.preview(triage, both);
  assert.deepEqual(preview.choices.map(c => c.id), ["ducky", "mona"]);
  assert.deepEqual(preview.rules[0].counts, [2, 5]);
  assert.deepEqual(new Set(preview.choices.map(c => c.pick.target)), new Set(["p0", "p1"]));
  assert.equal(b.save(), null);
  assert.deepEqual(w.snapshot(), baseline.snapshot());
  assert.equal(w.random(), baseline.random());
  assert.throws(() => b.enable(triage, ["bot"]), /resident/);
  b.enable(triage, both);
  const before = b.save();
  assert.deepEqual(b.preview(triage, both.toReversed()), preview);
  assert.deepEqual(b.save(), before);
  b.enable({ ...triage, id: "team.duplicate" }, both);
  assert.equal(b.status("ducky").todo.length, 2);
  assert.equal(b.status("mona").todo.length, 2);
  w.step();
  assert.deepEqual(claims(b).map(e => [e.owner, e.target, e.score]), preview.choices.map(c => [c.id, c.pick.target, c.pick.score]));
  assert.equal(w.npcs.length, 2);
  const jobs = b.save().jobs;
  b.disable("team.duplicate"); b.disable(triage.id);
  assert.deepEqual(b.save().jobs, jobs);
  ticks(w, 6 * 1440);
  assert.equal(claims(b).length, 2);
  assert.ok(b.status("ducky").last && b.status("mona").last);
  assert.equal(w.resolve("p0").checks, "failure");
  assert.equal(w.resolve("p0").review, "");
});

test("unassigned designs survive a save without running the board or changing a later first decision", () => {
  const options = game(), w = C.createWorld(five(), options), b = w.playbooks;
  const control = C.createWorld(five(), options);
  const book = { ...triage, id: "my.triage" };
  b.pin(book);
  b.pin(code);
  const preview = b.preview(book, []);
  assert.deepEqual(preview.rules[0].counts, [2, 5]);
  assert.deepEqual(preview.choices, []);
  b.setAssignments("ducky", []);
  ticks(w, 10); ticks(control, 10);
  assert.equal(b.snapshot(), null);
  assert.deepEqual(w.snapshot(), control.snapshot());
  assert.equal(w.random(), control.random());
  const save = json(saveOf(w)), copy = restore(save, options);
  assert.deepEqual(copy.playbooks.entries(), [book, code].map(manifest => ({ manifest, developers: [], enabled: false })));
  assert.equal(copy.playbooks.snapshot(), null);
  const assignment = [{ manifest: book }];
  const choice = copy.playbooks.previewAssignments("ducky", assignment);
  assert.deepEqual(choice, copy.playbooks.preview(book, ["ducky"]).choices[0]);
  assert.deepEqual(copy.playbooks.save(), save.playbooks);
  copy.playbooks.setAssignments("ducky", assignment);
  copy.step();
  assert.equal(claims(copy.playbooks)[0].target, choice.pick.target);
  assert.deepEqual(restore(json(saveOf(copy)), options).playbooks.entries(), copy.playbooks.entries());
  assert.equal(copy.playbooks.entries().find(e => e.manifest.id === code.id).enabled, false);
  assert.throws(() => copy.playbooks.pin(book), /Disable/);
  save.playbooks.unassigned.push(book);
  assert.throws(() => restore(save, options), /Duplicate/);
  save.playbooks.unassigned = [{ ...book, id: "+" }];
  assert.throws(() => restore(save, options), /identifier/);
});

test("a personal grid changes only that resident's priorities and future work, even across a reload", () => {
  const options = game(), w = C.createWorld(five(), options), b = w.playbooks;
  const mona = { id: "mona", priority: 15 };
  b.enable(triage, [mona]);
  const draft = [{ manifest: review, priority: 0 }, { manifest: triage, priority: 90 }];
  const before = b.save(), { pick } = b.previewAssignments("ducky", draft);
  assert.deepEqual(b.save(), before);
  assert.equal(pick.parts.base, 90);
  b.setAssignments("ducky", draft);
  const entry = book => b.entries().find(e => e.manifest.id === book.id);
  assert.deepEqual(entry(triage).developers, [{ id: "ducky", priority: 90 }, mona]);
  assert.deepEqual(entry(review).developers, [{ id: "ducky", priority: 0 }]);
  w.step();
  const [claim] = claims(b);
  assert.deepEqual([claim.owner, claim.rule, claim.target, claim.score], ["ducky", pick.rule, pick.target, pick.score]);
  const jobs = b.save().jobs;
  b.setAssignments("ducky", [{ manifest: triage }]);
  assert.deepEqual(entry(triage).developers, [{ id: "ducky" }, mona]);
  assert.deepEqual(entry(review), { manifest: review, developers: [], enabled: false });
  b.setAssignments("ducky", []);
  assert.deepEqual(entry(triage).developers, [mona]);
  b.setAssignments("mona", []);
  assert.deepEqual(b.save().jobs, jobs);
  const copy = restore(json(saveOf(w)), options);
  ticks(copy, 300); ticks(w, 300);
  assert.deepEqual(json(copy.playbooks.save()), json(b.save()));
  b.enable(triage, both);
  b.disable(triage.id);
  b.setAssignments("ducky", [{ manifest: triage }]);
  assert.deepEqual(entry(triage).developers, [{ id: "ducky" }]);
});

test("invalid or over-cap personal grids cannot partially bind residents or replace shared rules", () => {
  const b = C.createWorld(five(), game()).playbooks;
  b.enable(triage, both);
  b.pin(review);
  const before = b.save();
  for (const edit of [b.previewAssignments, b.setAssignments]) {
    assert.throws(() => edit("stranger", []), /resident/);
    assert.throws(() => edit("ducky", [{ manifest: code }, { manifest: code }]), /Duplicate/);
    assert.throws(() => edit("ducky", [{ manifest: code }, { manifest: review, priority: 101 }]), /priority/);
    assert.throws(() => edit("ducky", [{ manifest: short(triage) }]), /shared rules/);
    assert.throws(() => edit("ducky", Array.from({ length: 31 }, (_, i) => ({ manifest: { ...code, id: `book${i}` } }))), /32 playbooks/);
    assert.deepEqual(b.save(), before);
  }
});

test("locking behavior rejects all edits but preserves a selected resident's travel, future claims and replay", () => {
  const original = C.createWorld(five(), game());
  original.playbooks.enable(short(triage), ["ducky"]);
  ticks(original, 3);
  const saved = json(saveOf(original));
  let selected;
  const locked = C.createWorld(saved.data, { ...game(), features: { npcEditor: false } }, {
    lots: saved.lots, playbookState: saved.playbooks, get heldWalker() { return selected; },
  });
  selected = locked.npc("ducky");
  const board = locked.playbooks;
  assert.equal(board.status("ducky").doing.phase, "traveling");
  for (const edit of [
    () => board.pin(review), () => board.enable(review, both),
    () => board.setAssignments("ducky", []), () => board.disable(triage.id),
  ]) assert.throws(edit, /NPC behavior editing is locked/);
  assert.deepEqual(json(board.save()), saved.playbooks);
  ticks(locked, 190); ticks(original, 190);
  assert.equal(board.snapshot().trace.filter(e => e.type === "completed").length, 2);
  assert.equal(board.snapshot().stats.travelSeconds, 2 * HOUR);
  assert.deepEqual(json(board.save()), json(original.playbooks.save()));
});

test("an idle board wakes on roster and work changes before its next scheduled meeting", () => {
  const world = C.createWorld(data({ issues: [] }), game({ meetings: [{ start: 540 + 15, minutes: 10 }] }));
  const board = world.playbooks, book = short(code);
  board.enable(book, ["mona"]);
  ticks(world, 5);
  board.enable(book, ["ducky"]);
  world.step();
  world.update(data({ issues: [{ id: "new" }] }));
  world.step();
  assert.deepEqual(claims(board).map(c => [c.owner, c.target]), [["ducky", "new"]]);
  ticks(world, 10);
  assert.equal(board.snapshot().stats.meetingSeconds, 2 * 2 * 60);
  assert.equal(board.snapshot().now, 9 * HOUR + 17 * 60);
});

test("playbook lots respect terrain, zoning, pins and repository lots without occupying the simulation", () => {
  const map = { grid: ".H.\n*Xi\n...\n...", pins: { X: "future" } };
  const w = C.createWorld(data({ issues: [{ id: "playbook:+" }] }), { ...game(), map });
  const catalog = createPlaybookTiles(w, null, () => {});
  const first = catalog.project(null), tables = [...catalog.tiles.values()];
  assert.equal(first.model.byId.get("playbook:+").kind, "issue");
  assert.equal(first.model.byId.get(catalog.tiles.get(null).id).state, "empty");
  const lots = tables.map(e => first.plan.lots.get(e.id));
  assert.ok(lots.every(lot => lot.bz > 1));
  assert.deepEqual(C.lotsOf(first.plan), C.lotsOf(w.plan));
  assert.deepEqual(C.toState(first.model), C.toState(w.model));
  const furnished = { ...first.model, entities: first.model.entities.concat({ id: C.CAFETERIA, kind: "meeting" }) };
  assert.deepEqual(C.layout(furnished, first.plan).lots, first.plan.lots);
  const target = w.fileIssue({ title: "New lot" }, "You", { lot: lots[0] });
  const next = catalog.project(first.plan);
  assert.equal(next.plan.lots.get(target).x, lots[0].x);
  assert.equal(next.plan.lots.get(target).z, lots[0].z);
  const positions = [...next.plan.lots.values()].map(l => `${l.x},${l.z}`);
  assert.equal(new Set(positions).size, positions.length);
  assert.deepEqual(next.plan.lots.get(tables.at(-1).id), lots.at(-1));
  assert.ok(tables.every(tile => !w.model.byId.has(tile.id) && !w.plan.lots.has(tile.id)));
});

test("red persists through unknown checks, reload and edits; only observed recovery rearms it, even within one tick", () => {
  const options = game(), input = five();
  const w = C.createWorld(input, options), book = short(triage);
  book.contributes.at(-1).rule.cooldownMinutes = 0;
  w.playbooks.enable(book, ["ducky"]);
  w.step();
  w.playbooks.enable(book, both);
  ticks(w, 100);
  const b = w.playbooks;
  assert.equal(claims(b).length, 2);
  assert.ok(b.inspect("p0").alert.outcome);
  delete input.pulls[0].checks;
  w.update(input);
  input.pulls[0].checks = "failure";
  w.update(input);
  b.disable(book.id);
  const again = restore(json(saveOf(w)), options);
  again.playbooks.enable(book, both);
  ticks(again, 2);
  assert.equal(claims(again.playbooks).length, 2);
  input.pulls[0].checks = "success"; again.update(input);
  input.pulls[0].checks = "failure"; again.update(input);
  input.pulls[1].checks = "success"; input.pulls[2].checks = "failure"; again.update(input);
  again.step();
  const next = claims(again.playbooks).slice(2);
  assert.deepEqual(new Set(next.map(c => c.target)), new Set(["p0", "p2"]));
  assert.ok(next.find(c => c.target === "p0").episode > claims(b).find(c => c.target === "p0").episode);
});

test("availability gates never appropriate active scripts, real repositories, replicas or bot avatars", () => {
  const input = five();
  Object.assign(input.people[0], { script: "reviewer" });
  input.people.push({ id: "robot", avatar: "copilot", label: "AI" });
  const w = C.createWorld(input, game()), b = w.playbooks;
  assert.deepEqual(b.roster(), ["ducky", "mona"]);
  assert.equal(b.preview(triage, ["mona"]).choices[0].reason, "Waiting for a safe stop");
  b.enable(triage, ["mona"]); w.step();
  assert.equal(claims(b).length, 0);
  for (let i = 0; i < 4000 && !claims(b).length; i++) w.step();
  assert.equal(claims(b)[0].owner, "mona");
  input.people.shift(); w.update(input);
  assert.equal(b.save().jobs.length, 0);
  assert.equal(b.snapshot().trace.at(-1).type, "cancelled");
  assert.equal(C.createWorld(input, game(), { live: true }).playbooks, null);
  assert.equal(C.createWorld(input, game(), { replicated: true }).playbooks, null);
});

test("rate, risk, urgency, skill and relationships can change or eliminate a preferred offer", () => {
  const rows = data({ issues: [{ id: "own" }], pulls: [
    { ...green("friend"), work: { authorId: "mona", priority: "ux" } },
    { ...green("team"), work: { authorId: "peer", priority: "maintenance" } },
    { ...green("risky"), size: 600, work: { priority: "security" } },
    { ...green("backend"), work: { domain: "api", priority: "security" } },
    { ...green("my-agent"), work: { sponsor: "ducky" } },
  ] });
  const offers = (coins, minimumScore = 0) => {
    const w = C.createWorld(rows, game({ reviewCoins: coins, developers: {
      ducky: { team: "web", buddies: ["mona"], skills: { ui: 85 }, affinity: { ui: 1 }, minimumScore, riskAversion: 10 },
      mona: { team: "web" }, peer: { team: "web" },
    } }));
    w.playbooks.enable(code, ["ducky"]); w.playbooks.enable(review, ["ducky"]);
    return w.playbooks.status("ducky");
  };
  const low = offers(0), high = offers(30);
  assert.equal(low.todo[0].target, "own");
  assert.equal(high.todo[0].action, "review");
  assert.equal(low.todo.find(t => t.target === "friend").parts.relationship, 4);
  assert.equal(low.todo.find(t => t.target === "team").parts.relationship, 2);
  for (const [target, reason] of Object.entries({ backend: /qualified/, "my-agent": /Contributor/, risky: /willingness/ }))
    assert.match(low.rejected.find(r => r.target === target).reason, reason);
  assert.equal(offers(0, 100).todo.length, 0);
});

test("qualified distinct humans are paid once per verdict; new heads cancel stale seats, not previously earned pay", () => {
  const input = data({ pulls: [{ ...green("p"), work: { requiredReviewers: 2, head: "H" } }] });
  const w = C.createWorld(input, game()), b = w.playbooks;
  b.enable(short(review), both);
  assert.equal(w.approve("p"), false);
  ticks(w, 72);
  assert.deepEqual(b.inspect("p").votes, ["ducky"]);
  assert.equal(w.resolve("p").review, "pending");
  assert.equal(w.merge("p"), false);
  assert.equal(b.snapshot().payroll.reserved, 2);
  input.pulls[0].work.head = "H2";
  w.update(input);
  assert.deepEqual(b.inspect("p").votes, []);
  assert.equal(b.snapshot().payroll.paid, 2);
  assert.equal(b.snapshot().payroll.reserved, 0);
  ticks(w, 160);
  assert.equal(w.resolve("p").state, "merged");
  assert.equal(b.snapshot().payroll.paid, 6);
  assert.equal(b.snapshot().stats.merges, 1);
  conserved(b);
  const shortage = C.createWorld(input, game());
  shortage.playbooks.enable(short(review), ["ducky"]);
  ticks(shortage, 100);
  assert.equal(shortage.playbooks.inspect("p").reason, "Not enough qualified reviewers");
});

test("PR inspection explains pending review offers with read-only board eligibility reasons", () => {
  const w = C.createWorld(data({ pulls: [
    { ...green("external"), work: { domain: "api" } },
    { ...green("author"), work: { domain: "api", authorId: "mona" } },
  ] }), game({ developers: { mona: { skills: { api: 90 } }, ducky: { skills: { ui: 90 } } } }));
  const board = w.playbooks;
  board.enable(short(review), both);
  board.enable(C.playbooks.find(book => book.id === "town.standup"), ["mona"]);
  const saved = json(board.save());

  const external = board.inspect("external").reviewEligibility.reviewers;
  assert.equal(external.find(row => row.id === "mona").offerAvailable, true);
  assert.equal(external.find(row => row.id === "ducky").offerAvailable, false);
  assert.ok(external.find(row => row.id === "ducky").blockers.some(row => row.reason === "Not qualified for api"));
  assert.ok(external.every(row => row.blockers.every(blocker => !blocker.reason.startsWith("Scheduled "))));

  const authored = board.inspect("author").reviewEligibility.reviewers;
  assert.ok(authored.find(row => row.id === "mona").blockers.some(row => row.reason === "Contributor cannot review"));
  assert.deepEqual(board.save(), saved);
  for (const row of [...external, ...authored]) {
    assert.equal(Object.hasOwn(row, "quality"), false);
    assert.equal(Object.hasOwn(row, "bugs"), false);
  }
});

test("review eligibility explains a halted board without evaluating offers", () => {
  const halted = "Playbook proposal limit exceeded";
  const result = reviewEligibility({
    error: halted,
    items: new Map([["p", { kind: "pull" }]]),
    books: new Map(),
  }, "p", () => assert.fail("halted board must not evaluate availability"));
  assert.deepEqual(result, { halted, reviewers: [] });
});

test("review inspection and scheduling agree on actor-specific offers and refusals", async () => {
  const input = data({ pulls: [{ ...green("p"), work: { domain: "api" } }] });
  const options = game({ developers: { mona: { skills: { api: 90 } } } }, "review-cognition");
  const gated = short(review);
  gated.contributes.at(-1).rule.townbyte = "offer = event_npc_verify == 1\npriority = event_priority";
  for (const answer of ["YES", "NO"]) {
    const w = C.createWorld(input, options, {
      cognition: { provider: localDecisions("test-review", () => answer), decisionIds: ["npc.verify"] },
    });
    w.playbooks.enable(gated, ["mona"]);
    await w.cognition.idle();
    assert.equal(w.playbooks.inspect("p").managed, answer === "YES");
    if (answer === "NO") {
      w.playbooks.enable(short(repair), ["ducky"]);
      await w.cognition.idle();
    }
    const before = w.cognition.metrics();
    const inspected = w.playbooks.inspect("p");
    assert.equal(inspected.managed, true);
    assert.equal(w.playbooks.reviewEligibility("p", "mona").eligible, true);
    assert.equal(inspected.reviewEligibility.reviewers[0].offerAvailable, answer === "YES");
    assert.equal(inspected.reason, answer === "YES" ? "Waiting for review" : "TownByte declined");
    assert.equal(w.cognition.metrics().consumed, before.consumed);
    w.step();
    assert.equal(w.playbooks.status("mona").doing?.action === "review", answer === "YES");
    ticks(w, 100);
    assert.equal(w.playbooks.snapshot().stats.reviews, Number(answer === "YES"));
    assert.deepEqual(w.errors, []);
  }
});

test("an actor declining the only matching rule cannot enroll or merge an exempt pull", async () => {
  const gated = short(review);
  gated.contributes.at(-1).rule.townbyte = "offer = event_npc_verify == 1\npriority = event_priority";
  for (const agentReviewRoute of ["none", "bot"]) {
    const w = C.createWorld(data({ pulls: [green("p")] }), game({ requiredReviewers: 0, agentReviewRoute, botDelayMinutes: 1 }), {
      cognition: { provider: localDecisions("decline", () => "NO"), decisionIds: ["npc.verify"] },
    });
    w.playbooks.enable(gated, ["mona"]);
    await w.cognition.idle();
    ticks(w, 100);
    assert.equal(w.resolve("p").state, "open");
    assert.equal(w.playbooks.inspect("p").managed, false);
    assert.equal(w.playbooks.snapshot().stats.botPosts, 0);
  }
});

test("playbook CI and reload retain requested reviewers and explicit links, not stale inferred edges", () => {
  const input = data({
    runs,
    issues: [{ id: "task", number: 1, body: "See #2" }],
    pulls: [{ id: "p", number: 2, health: 100, reviewers: ["team"], related: [{ relation: "blocks", ref: "#1" }] }],
  });
  const w = C.createWorld(input, game());
  w.playbooks.enable(short(review), ["ducky"]);
  w.step();
  assert.equal(w.resolve("p").checks, "pending");
  const copy = restore(json(saveOf(w)), game());
  assert.deepEqual(copy.resolve("p").reviewers, ["team"]);
  assert.deepEqual(copy.resolve("p").related.map(e => e.relation), ["mentionedBy", "blocks"]);
  copy.editIssue("task", { body: "Updated" });
  assert.deepEqual(copy.resolve("p").related.map(e => e.relation), ["blocks"]);
  assert.deepEqual(copy.resolve("task").related.map(e => e.relation), ["blockedBy"]);
  const filtered = C.createWorld(input, { ...game(), features: { issues: false } });
  filtered.playbooks.enable(short(review), ["ducky"]);
  filtered.step();
  assert.deepEqual(filtered.resolve("p").related, []);
});

test("a changes request still blocks a quorate head when the floor below it merges", () => {
  const base = { id: "base", state: "draft", feature: "stack" }, top = { ...green("top"), feature: "stack" };
  const input = data({ features: [{ id: "stack" }], pulls: [base, top] });
  const w = C.createWorld(input, game()), b = w.playbooks;
  b.enable(short(review), ["mona"]);
  ticks(w, 72);
  assert.equal(b.inspect("top").reason, "Waiting for base");
  w.update({ ...input, pulls: [{ ...base, state: "merged" }, { ...top, review: "changes" }] });
  w.step();
  assert.equal(w.resolve("top").state, "open");
  assert.equal(w.resolve("top").review, "changes");
  assert.match(b.inspect("top").reason, /Repair needed/);
  assert.equal(b.snapshot().stats.reviews, 1);
});

test("weekly payroll holds survive weekends, prevent overcommit and expire rather than replenish a later period", () => {
  const input = data({ pulls: [green("p"), green("q")] });
  const w = C.createWorld(input, { ...game({ weeklyCoins: 2, bonusCoins: 0 }), step: 0.25 }), b = w.playbooks;
  b.enable(short(review, 4000), both);
  ticks(w, 10);
  const [claim] = claims(b);
  assert.equal(claims(b).length, 1);
  assert.equal(b.inspect(claim.target === "p" ? "q" : "p").reason, "Not enough payroll");
  while (b.snapshot().now < 5 * DAY) w.step();
  const remaining = b.save().jobs[0][1].units;
  while (b.snapshot().now <= WEEK) w.step();
  assert.equal(b.save().jobs[0][1].units, remaining);
  assert.equal(b.snapshot().payroll.reserved, 2);
  input.pulls = input.pulls.filter(p => p.id !== claim.target);
  w.update(input);
  assert.deepEqual(b.snapshot().payroll, { period: 1, issued: 4, available: 2, reserved: 0, paid: 0, expired: 2 });
  conserved(b);
  assert.equal(onDuty(4 * DAY + 17 * HOUR), false);
  assert.equal(onDuty(WEEK + 9 * HOUR), true);
});

test("individual shifts suspend and resume unfinished work across a saved absence", () => {
  const calendar = { shifts: [{ day: 0, start: 540, end: 600 }, { day: 0, start: 720, end: 1020 }] };
  const options = game({ developers: { ducky: { calendar } } });
  const w = C.createWorld(data({ issues: [{ id: "i" }], runs }), options);
  w.playbooks.enable(short(code, 800), ["ducky"]);
  ticks(w, 60);
  assert.equal(w.playbooks.snapshot().now, 10 * HOUR);
  const remaining = w.playbooks.save().jobs[0][1].units;
  assert.ok(remaining > 0);
  ticks(w, 60);
  assert.equal(w.playbooks.status("ducky").paused, "Off shift");
  assert.equal(w.playbooks.save().jobs[0][1].units, remaining);
  const copy = restore(json(saveOf(w)), options);
  ticks(w, 90);
  ticks(copy, 90);
  assert.ok(w.playbooks.save().jobs[0][1].units < remaining);
  assert.deepEqual(json(copy.playbooks.save()), json(w.playbooks.save()));
});

test("a custom evening shift starts work and suspends it for an individual absence", () => {
  const calendar = { shifts: [{ day: 0, start: 1020, end: 1080 }],
    absences: [{ start: 1050 * 60, end: 1060 * 60 }] };
  const w = C.createWorld(data({ issues: [{ id: "i" }], runs }), game({ developers: { ducky: { calendar } } }));
  w.playbooks.enable(short(code, 800), ["ducky"]);
  ticks(w, 480);
  assert.equal(claims(w.playbooks).length, 0);
  ticks(w, 30);
  assert.equal(claims(w.playbooks).length, 1);
  const remaining = w.playbooks.save().jobs[0][1].left;
  ticks(w, 10);
  assert.equal(w.playbooks.save().jobs[0][1].left, remaining);
  ticks(w, 10);
  assert.ok(w.playbooks.save().jobs[0][1].left < remaining);
  ticks(w, 9);
  assert.equal(w.playbooks.status("ducky").paused, null);
});

test("offset transitions suspend and resume work at the new local time", () => {
  const calendar = { shifts: [{ day: 0, start: 540, end: 660 }], transitions: [
    { at: 10 * HOUR, offsetMinutes: 60 }, { at: 10 * HOUR + 30 * 60, offsetMinutes: -60 },
  ] };
  const w = C.createWorld(data({ issues: [{ id: "i" }], runs }), game({ developers: { ducky: { calendar } } }));
  w.playbooks.enable(short(code, 800), ["ducky"]);
  ticks(w, 60);
  const remaining = w.playbooks.save().jobs[0][1].units;
  ticks(w, 30);
  assert.equal(w.playbooks.save().jobs[0][1].units, remaining);
  ticks(w, 30);
  assert.ok(w.playbooks.save().jobs[0][1].units < remaining);
});

test("a Friday start carries unfinished work through the weekend", () => {
  const options = game({ startSecond: 4 * DAY + 16 * HOUR });
  const w = C.createWorld(data({ issues: [{ id: "i" }], runs }), options);
  w.playbooks.enable(short(code, 800), ["ducky"]);
  assert.equal(w.playbooks.snapshot().now, 4 * DAY + 16 * HOUR);
  ticks(w, 60);
  const remaining = w.playbooks.save().jobs[0][1].units;
  assert.ok(remaining > 0);
  ticks(w, 64 * 60);
  assert.equal(w.playbooks.snapshot().now, WEEK + 9 * HOUR);
  assert.equal(w.playbooks.save().jobs[0][1].units, remaining);
  ticks(w, 20);
  assert.ok(w.playbooks.save().jobs[0][1].units < remaining);
});

test("UTC scenario start retains its date across weekend and save/restore", () => {
  const options = game({ startDate: "2026-12-25T16:00:00Z" });
  const w = C.createWorld(data({ issues: [{ id: "i" }], runs }), options);
  w.playbooks.enable(short(code, 800), ["ducky"]);
  assert.equal(w.playbooks.snapshot().utc, "2026-12-25T16:00:00Z");
  ticks(w, 60);
  const copy = restore(json(saveOf(w)), options);
  ticks(w, 64 * 60);
  ticks(copy, 64 * 60);
  assert.equal(w.playbooks.snapshot().utc, "2026-12-28T09:00:00Z");
  assert.deepEqual(json(copy.playbooks.save()), json(w.playbooks.save()));
});

test("a configured UTC holiday postpones routine work until the next workday", () => {
  const options = game({ startDate: "2026-12-25T16:00:00Z",
    calendar: { absences: [{ start: "2026-12-25T00:00:00Z", end: "2026-12-26T00:00:00Z" }] } });
  const w = C.createWorld(data({ issues: [{ id: "i" }], runs }), options);
  w.playbooks.enable(short(code, 800), ["ducky"]);
  ticks(w, 65 * 60);
  assert.equal(w.playbooks.snapshot().utc, "2026-12-28T09:00:00Z");
  assert.equal(claims(w.playbooks).length, 0);
  ticks(w, 1);
  assert.equal(claims(w.playbooks).length, 1);
});

test("review latency separates elapsed time from the reviewer's available time", () => {
  const options = game({ startDate: "2026-12-25T16:59:00Z" });
  const w = C.createWorld(data({ pulls: [green("p")] }), options);
  w.playbooks.enable(short(review, 5), ["ducky"]);
  ticks(w, 60 * 66);
  const flow = w.playbooks.status("ducky").cognition;
  assert.equal(flow.reviews, 1);
  assert.ok(flow.meanReviewLatency > 64 * HOUR);
  assert.ok(flow.meanReviewWorkingLatency > 0 && flow.meanReviewWorkingLatency < 2 * HOUR);
  const copy = restore(json(saveOf(w)), options);
  assert.equal(copy.playbooks.status("ducky").cognition.meanReviewWorkingLatency, flow.meanReviewWorkingLatency);
});

test("a factory adoption waits for the remaining human, including across a save, and does not pay for the merge", () => {
  const work = { domain: "ui", regions: ["form"] };
  const input = data({ issues: [{ id: "i", work }], agents: [{ id: "f", engine: "copilot", workflow: { outputs: ["create-pull-request"] } }] });
  const options = { seed: 1, simulation: { requiredReviewers: 2, meetings: [], flakePercent: 0 } };
  const w = C.createWorld(input, options);
  w.playbooks.enable(short(review), ["ducky"]);
  w.dispatch("f", "i");
  ticks(w, 3000);
  const pull = w.model.entities.find(e => e.kind === "pull");
  assert.deepEqual(pull.work, work);
  assert.deepEqual(w.playbooks.inspect(pull.id).votes, ["ducky"]);
  assert.equal(w.economy().value, 0);
  const copy = restore(json(saveOf(w)), options);
  assert.equal(copy.economy().pending, 1);
  assert.partialDeepStrictEqual(copy.economy().adoption, { delivered: 1, pending: 1, adopted: 0, rate: null });
  // The adoption still has to settle even if there are no factories left to run.
  copy.update({ ...C.toState(copy.model), agents: [] });
  ticks(copy, 2);
  assert.equal(copy.economy().pending, 1);
  copy.playbooks.enable(short(review), both);
  ticks(copy, 1800);
  assert.equal(copy.resolve(pull.id).state, "merged");
  assert.partialDeepStrictEqual(copy.economy().adoption, { delivered: 1, pending: 0, acceptedHuman: 1, rate: 1 });
  assert.equal(copy.economy().value, 10);
  assert.equal(copy.playbooks.snapshot().stats.reviews, 2);
  conserved(copy.playbooks);
});

test("a conflicting adoption cannot overwrite a merged build break or earn Value", () => {
  const broken = { path: "ui:x", build: false, test: true, use: true };
  const fixed = { ...broken, build: true };
  const input = data({ agents: [{ id: "factory", engine: "copilot" }],
    pulls: ["a", "b"].map(id => ({ ...green(id), work: { head: "start", regions: ["x"], files: [id === "a" ? broken : fixed] } })) });
  function adopt(conflictPercent) {
    const options = { ...game({ conflictPercent }), seed: 18, step: 0.25 };
    const w = C.createWorld(input, options);
    w.playbooks.enable(short(review, 2), both);
    const save = saveOf(w);
    save.playbooks.work.adoptions = input.pulls.map(p => ({ target: p.id, agent: "factory", remaining: 3, adopted: true }));
    const world = restore(save, options);
    ticks(world, 14);
    return world;
  }
  const copy = adopt(100);
  assert.equal(copy.playbooks.snapshot().stats.merges, 1);
  assert.equal(copy.model.byId.get("a").state, "merged");
  assert.equal(copy.model.byId.get("b").state, "open");
  assert.equal(copy.model.byId.get("b").stack.conflict, false, "the collision is not a stack dependency");
  assert.equal(copy.playbooks.inspect("b").conflicts, 1);
  assert.deepEqual(copy.playbooks.snapshot().main, [broken]);
  assert.equal(copy.economy().pending, 1);
  assert.equal(copy.economy().value, 10);
  const resumed = restore(json(saveOf(copy)), copy.game);
  assert.equal(resumed.playbooks.inspect("b").conflicts, 1);
  resumed.update({ ...C.toState(resumed.model), issues: [{ id: "later", work: { regions: ["x"] } }] });
  resumed.playbooks.enable(short(code), ["ducky"]);
  resumed.step();
  assert.deepEqual(resumed.playbooks.inspect("later").files, [broken]);
  assert.deepEqual(resumed.playbooks.snapshot().main, [broken]);

  const clean = adopt(0);
  assert.equal(clean.model.byId.get("b").state, "merged");
  assert.deepEqual(clean.playbooks.snapshot().main, [fixed]);
  assert.equal(clean.economy().value, 20);
});

test("personal edits debug one build break, replay the retry and carry the remaining break through review to main", () => {
  const options = game({ manualMinutes: 2, coverage: coverage(0), developers: { mona: { skills: { ui: 0 } } } });
  const w = C.createWorld(data({ issues: [{ id: "x", work: { regions: ["7", "14"] } }] }), options);
  const b = w.playbooks;
  b.enable(short(code, 2), ["ducky"]);
  for (let i = 0; i < 90 && b.currentWork("ducky")?.phase !== "build"; i++) w.step();
  assert.equal(b.currentWork("ducky").phase, "build");
  assert.deepEqual(b.inspect("x").files.map(f => f.build), [false, false]);
  w.step();
  assert.equal(b.currentWork("ducky").phase, "debug");
  assert.deepEqual(b.status("ducky").doing.failure, { check: "build", path: "ui:7" });
  const saved = json(saveOf(w)), copy = restore(saved, options);
  saved.playbooks.jobs[0][1].fault.index = 2;
  assert.throws(() => restore(saved, options), /coding state/);
  for (const world of [w, copy]) {
    const board = world.playbooks;
    for (const phase of ["think", "edit", "build", "commitPush", undefined]) {
      world.step();
      assert.equal(board.currentWork("ducky")?.phase, phase);
    }
    assert.equal(board.status("ducky").awaitingCI, undefined);
    const id = world.model.entities.find(e => e.closes === "x").id;
    assert.equal(world.model.byId.get(id).checks, "");
    assert.equal(world.model.byId.get(id).branch, board.git()[0].branch);
    assert.equal(world.model.byId.get(id).base, "main");
    assert.equal(world.model.byId.get(id).size, 181, "the retry adds one line to the two-region edit, including after restore");
    assert.deepEqual(board.snapshot().main, []);
    const files = board.inspect(id).files;
    assert.deepEqual(files.map(f => f.build), [true, false]);
    board.enable(short(review, 2), ["mona"]);
    ticks(world, 100);
    assert.equal(world.model.byId.get(id).state, "merged");
    assert.deepEqual(board.snapshot().main, files);
  }
  assert.deepEqual(copy.playbooks.snapshot(), b.snapshot());
});

test("a failed automated test returns through edit and build before manual use", () => {
  const w = C.createWorld(data({ issues: [{ id: "x", work: { regions: [..."abcdefgh"] } }] }), game({ manualMinutes: 2 }));
  w.playbooks.enable(short(code, 2), ["ducky"]);
  const phases = [];
  for (let i = 0; i < 100; i++) {
    w.step();
    const phase = w.playbooks.currentWork("ducky")?.phase;
    if (phase && phase !== phases.at(-1)) phases.push(phase);
  }
  assert.deepEqual(phases, ["preparing", "traveling", "concentrating", "think", "edit", "build", "test", "debug", "think", "edit", "build", "test", "use", "commitPush"]);
});

test("a delegated agent writes and runs automated tests independently of a manual-only supervisor", () => {
  const options = game({ manualMinutes: 2, developers: { ducky: { localChecks: "use" } } });
  let w = C.createWorld(data({ issues: [{ id: "x", work: { regions: [..."abcdefgh"] } }] }), options);
  w.playbooks.enable(short(delegate, 2), ["ducky"]);
  const phases = [];
  for (let i = 0; i < 60; i++) {
    w.step();
    const { doing, sessions } = w.playbooks.status("ducky");
    const phase = sessions[0]?.phase;
    if (!phase) break;
    if (phase === phases.at(-1)) continue;
    phases.push(phase);
    if (phase !== "brief" && phase !== "verify") assert.equal(doing, null);
    if (phase === "think" || phase === "writeTests") w = restore(json(saveOf(w)), options);
  }
  const loop = ["think", "edit", "writeTests", "build", "test"];
  assert.deepEqual(phases, ["brief", ...loop, "debug", ...loop, "commitPush", "verify"]);
  const pull = w.model.entities.find(e => e.closes === "x");
  assert.ok(pull.work.files.every(f => f.test));
  assert.ok(pull.work.files.some(f => !f.use));
});

test("Copilot waits for its supervisor to arrive and answer before retry, CI and human verification", () => {
  const options = { ...game({ developers: { ducky: { proficiency: "learning" } }, flakePercent: 99, coverage: coverage(0) }), seed: 8 };
  let w = C.createWorld(data({ runs, issues: [{ id: "x", work: { regions: ["a", "b"] } }] }), options);
  w.playbooks.enable(short(delegate, 2), ["ducky"]);
  const phases = [], response = [];
  for (let i = 0; i < 160; i++) {
    w.step();
    const { doing, sessions } = w.playbooks.status("ducky"), phase = sessions[0]?.phase;
    if (!phase) break;
    if (phase === "ask") {
      assert.equal(w.playbooks.currentWork("ducky").phase, doing.phase);
      assert.equal(doing.target, "x");
      assert.ok(w.playbooks.inspect("x").files.every(f => f.test));
      assert.equal(w.playbooks.snapshot().stats.calls, 0);
      if (response.at(-1) !== doing.phase) {
        response.push(doing.phase);
        if (doing.phase === "traveling") assert.equal(w.npc("ducky").target, "x");
        else assert.equal(w.npc("ducky").lot, "x");
        w = restore(json(saveOf(w)), options);
      }
    } else assert.equal(doing?.phase, ["brief", "verify"].includes(phase) ? phase : undefined);
    if (phase === phases.at(-1)) continue;
    phases.push(phase);
    assert.ok(!w.model.entities.some(e => e.closes === "x"));
    if (["brief", "ci", "verify"].includes(phase)) w = restore(json(saveOf(w)), options);
  }
  const loop = ["think", "edit", "writeTests", "build", "test"];
  assert.deepEqual(response, ["traveling", "answering"]);
  assert.deepEqual(phases, ["brief", "think", "edit", "ask", ...loop, "debug", ...loop, "commitPush", "ci", "verify"]);
  const pull = w.model.entities.find(e => e.closes === "x");
  assert.ok(pull.work.files.every(f => f.test));
  assert.equal(pull.checks, "pending", "opening the PR requests its own checks, not the branch push result");
  ticks(w, 10);
  assert.equal(w.model.byId.get(pull.id).checks, "failure");
  const { calls, prFlakes, retries } = w.playbooks.snapshot().stats;
  assert.deepEqual([calls, prFlakes, retries], [2, 1, 0]);
});

test("off-shift questions wait for their supervisor and get answered one at a time, oldest first", () => {
  const options = { ...game({ developers: { ducky: { proficiency: "learning" } } }), seed: 2 };
  let w = C.createWorld(data({ issues: [{ id: "x" }, { id: "y" }] }), options);
  w.playbooks.enable(short(delegate, 480), ["ducky"]);
  ticks(w, 550);
  const waiting = () => w.playbooks.status("ducky").sessions.filter(j => j.phase === "ask").map(j => j.target);
  assert.deepEqual(waiting(), ["x", "y"]);
  assert.equal(w.playbooks.currentWork("ducky"), null);
  w = restore(json(saveOf(w)), options);
  ticks(w, 890);
  assert.deepEqual(waiting(), ["x", "y"]);
  assert.equal(w.playbooks.snapshot().stats.travelSeconds, 0);
  const answers = [];
  for (let i = 0; i < 140; i++) {
    w.step();
    const work = w.playbooks.currentWork("ducky");
    if (work?.phase === "answering") {
      assert.equal(w.npc("ducky").lot, work.target);
      assert.equal(waiting()[0], work.target);
      answers.push(work.target);
    }
  }
  assert.deepEqual(answers, [...Array(9).fill("x"), ...Array(9).fill("y")]);
  assert.deepEqual(waiting(), []);
});

test("a question waits through a meeting and the supervisor resumes the same interrupted review", () => {
  const options = { ...game({ developers: { ducky: { proficiency: "learning" } }, meetings: [{ start: 570, minutes: 10 }] }), seed: 8 };
  const input = data({ issues: [{ id: "x" }], pulls: [green("p")] });
  for (const work of [2, 80]) {
    let w = C.createWorld(input, options);
    w.playbooks.enable(short(review, 210), [{ id: "ducky", priority: 80 }]);
    w.playbooks.enable(short(delegate, work), ["ducky"]);
    ticks(w, 35);
    assert.equal(w.npc("ducky").lot, C.MEETING_ROOM);
    if (work === 2) {
      assert.equal(w.playbooks.status("ducky").sessions[0].phase, "ask");
      assert.equal(w.playbooks.currentWork("ducky"), null);
    }
    w = restore(json(saveOf(w)), options);
    for (let i = 0; i < 140 && w.playbooks.currentWork("ducky")?.phase !== "answering"; i++) w.step();
    const { doing, interrupted } = w.playbooks.status("ducky");
    assert.equal(doing.phase, "answering");
    assert.equal(interrupted.target, "p");
    assert.equal(w.npc("ducky").lot, "x");
    ticks(w, 10);
    assert.equal(w.npc("ducky").target, "p");
    w = restore(json(saveOf(w)), options);
    ticks(w, 90);
    assert.equal(w.npc("ducky").lot, "p");
    assert.equal(w.playbooks.currentWork("ducky").phase, "working");
    assert.equal(claims(w.playbooks).filter(c => c.target === "p").length, 1);
  }
});

test("manual-only developers skip automated failures across a retry and reload", () => {
  const file = { path: "ui:form", build: true, test: false, use: false };
  const input = data({ pulls: [{ ...green("p"), review: "changes", work: { regions: ["form"], files: [file] } }] });
  const options = game({ manualMinutes: 2, developers: { ducky: { localChecks: "use" } } });
  let w = C.createWorld(input, options);
  w.playbooks.enable(short(repair, 2), ["ducky"]);
  const phases = [];
  for (let i = 0; i < 80 && !w.playbooks.snapshot().stats.repairs; i++) {
    w.step();
    const phase = w.playbooks.currentWork("ducky")?.phase;
    if (!phase || phase === phases.at(-1)) continue;
    phases.push(phase);
    if (phase === "use") {
      const saved = json(saveOf(w));
      w = restore(saved, options);
      for (const invalid of ["test", "select", "coding", "complete"]) {
        saved.playbooks.jobs[0][1].phase = invalid;
        assert.throws(() => restore(saved, options), /Invalid saved/);
      }
    }
  }
  assert.deepEqual(phases.slice(phases.indexOf("think")), ["think", "edit", "build", "use", "debug", "think", "edit", "build", "use", "commitPush"]);
  assert.deepEqual(w.model.byId.get("p").work.files, [{ ...file, use: true }]);
  assert.throws(() => C.createWorld(input, game({ developers: { ducky: { localChecks: "use" } } })), /manualMinutes/);
});

test("manual use can diagnose a repair without mutating the published head until submission", () => {
  const file = { path: "ui:form", build: true, test: true, use: false };
  const w = C.createWorld(data({ pulls: [{ ...green("p"), review: "changes", size: 19,
    work: { regions: ["form"], files: [file] } }] }), game({ manualMinutes: 2 }));
  const draftHeight = w.resolve("p").stack.top;
  const board = w.playbooks;
  board.enable(short(repair, 2), ["ducky"]);
  for (let i = 0; i < 80 && board.currentWork("ducky")?.phase !== "debug"; i++) w.step();
  assert.deepEqual(board.status("ducky").doing.failure, { check: "use", path: "ui:form" });
  ticks(w, 3);
  assert.equal(board.inspect("p").files[0].use, true);
  assert.equal(w.model.byId.get("p").work.files[0].use, false);
  assert.equal(w.resolve("p").size, 19);
  for (let i = 0; i < 10 && !board.snapshot().stats.repairs; i++) w.step();
  assert.equal(w.model.byId.get("p").work.files[0].use, true);
  assert.equal(w.resolve("p").size, 21);
  assert.ok(w.resolve("p").stack.top > draftHeight);
  assert.equal(board.snapshot().stats.repairs, 1);
  assert.deepEqual(board.snapshot().main, []);
});

test("active boards require the current save format and a Git journal even before the first push", () => {
  const options = game();
  const w = C.createWorld(data({}), options);
  w.playbooks.enable(triage, ["mona"]);
  const saved = json(saveOf(w));
  delete saved.playbooks.gitHistory;
  assert.throws(() => restore(saved, options), /Invalid saved Git history/);
  for (const version of [4, 5, 6, 7, 9]) {
    saved.playbooks.version = version;
    assert.throws(() => restore(saved, options), /Incompatible playbook save/);
  }
});

test("a town rename preserves published merge history across save and restore", async () => {
  const options = game();
  const w = C.createWorld(data({ pulls: [readyPull("first"), readyPull("second")] }), options);
  w.playbooks.enable(triage, ["mona"]);
  assert.ok(w.merge("first"));
  const first = await w.gitRepository();
  w.update({ ...C.toState(w.model), name: "sample/renamed" });
  const copy = restore(json(saveOf(w)), options);
  assert.equal((await copy.gitRepository()).head, first.head);
  assert.ok(copy.merge("second"));
  const repo = await restore(json(saveOf(copy)), options).gitRepository();
  assert.deepEqual((await repo.log())[0].parents, [first.head]);
});

test("concurrent branches overwrite shared files in merge order, preserve unrelated files and seed later edits", async () => {
  const file = (name, build, test) => ({ path: `ui:${name}`, build, test, use: true });
  const a = file("a", false, true), b = file("b", true, false), fixed = file("b", true, true);
  const pull = (id, regions, files) => ({ ...green(id), review: "approved", work: { regions, files } });
  const input = data({ pulls: [pull("first", ["a", "b"], [a, b]), pull("second", ["b"], [fixed])],
    issues: [{ id: "later", work: { regions: ["a"] } }] });
  const w = C.createWorld(input, game());
  w.playbooks.enable(triage, ["mona"]);
  assert.ok(w.merge("first"));
  assert.deepEqual(w.playbooks.snapshot().main, [a, b]);
  assert.deepEqual(w.playbooks.inspect("second").files, [fixed]);
  const copy = restore(json(saveOf(w)), game());
  assert.ok(copy.merge("second"));
  assert.deepEqual(copy.playbooks.snapshot().main, [a, fixed]);
  const repo = await copy.gitRepository();
  const [second, first] = await repo.log();
  assert.deepEqual(second.parents, [first.oid]);
  assert.deepEqual(JSON.parse(await repo.read("files/ui%3Ab.json", first.oid)), b);
  assert.deepEqual(JSON.parse(await repo.read("files/ui%3Ab.json")), fixed);
  assert.deepEqual((await repo.diff(first.oid)).map(row => row.path), ["files/ui%3Ab.json"]);
  copy.playbooks.enable(short(code), ["ducky"]);
  copy.step();
  assert.deepEqual(copy.playbooks.inspect("later").files, [a]);
  assert.throws(() => C.createWorld(data({ pulls: [pull("bad", ["a"], [b])] }), game()), /file/);
});

test("simulated pull requests are bounded while open, not over the town's lifetime, across saves", () => {
  const options = game(), w = C.createWorld(data({ issues: [{ id: "x" }] }), options);
  w.playbooks.enable(code, ["ducky"]);
  for (let i = 0; i < 220; i++) {
    const id = w.code("x");
    assert.ok(id, `pull ${i}`);
    const state = C.toState(w.model);
    state.pulls.find(p => p.id === id).state = "closed";
    w.update(state);
  }
  const copy = restore(json(saveOf(w)), options);
  const open = [];
  for (let id; (id = copy.code("x"));) open.push(id);
  assert.equal(open.length, 200);
  const state = C.toState(copy.model);
  state.pulls.find(p => p.id === open[0]).state = "closed";
  copy.update(state);
  assert.ok(copy.code("x"));
  assert.deepEqual([...w.errors, ...copy.errors], []);
});

test("PR Actions catch the same submitted break independently of whether the merge rule requires CI", () => {
  const run = (workflow, requireCI) => {
    const work = { regions: ["7", "14"], ...(requireCI != null && { requireCI }) };
    const options = game({ coverage: coverage(0), developers: { mona: { skills: { ui: 0 } } } });
    const w = C.createWorld(data({ branch: { requireCI: true }, issues: [{ id: "x", work }],
      runs: workflow ? [{ id: "ci", workflow }] : [] }), options);
    w.playbooks.enable(short(code, 2), ["ducky"]);
    w.playbooks.enable(short(review, 2), ["mona"]);
    ticks(w, 69);
    const copy = restore(json(saveOf(w)), options);
    ticks(copy, 100);
    const p = copy.model.entities.find(e => e.closes === "x");
    assert.equal(p.work.files[1].build, false);
    return [p.checks, p.state, copy.playbooks.snapshot().main[1]?.build, copy.playbooks.inspect(p.id)?.failedCheck];
  };
  const build = { on: "pull_request", jobs: ["build"] };
  assert.deepEqual(run(build, undefined), ["failure", "open", undefined, "build"]);
  assert.deepEqual(run(build, false), ["failure", "merged", false, undefined]);
  assert.deepEqual(run(null, true), ["", "open", undefined, undefined]);
  assert.deepEqual(run({ on: "push", jobs: ["build"] }, false), ["", "merged", false, undefined]);
  assert.deepEqual(run({ on: "pull_request", jobs: ["lint"] }, true), ["success", "merged", false, undefined]);
});

test("manual merge respects required, advisory and absent checks without bypassing approval", () => {
  const file = { path: "ui:form", build: false, test: true, use: true };
  const work = { regions: ["form"], files: [file] };
  const w = C.createWorld(data({ branch: { requireCI: true }, runs, pulls: [
    { id: "required", review: "approved", work },
    { id: "optional", review: "approved", work: { ...work, requireCI: false } },
    { id: "missing", review: "approved" },
    { id: "pending", checks: "pending", review: "approved" },
    { id: "running", checks: "running", review: "approved" },
    { id: "passing", checks: "success", review: "approved" },
    { id: "unapproved", checks: "failure", work: { requireCI: false } },
  ] }), game());
  assert.equal(w.resolve("required").checks, "failure");
  for (const id of ["required", "missing", "pending", "running"]) {
    assert.equal(w.resolve(id).stack.ciBlocked, true);
    assert.equal(w.merge(id), false);
  }
  for (const id of ["passing", "optional", "unapproved"]) assert.equal(w.resolve(id).stack.ciBlocked, false);
  assert.equal(w.merge("unapproved"), false);
  assert.ok(w.merge("passing"));
  assert.ok(w.merge("optional"));
  assert.equal(w.resolve("optional").checks, "failure");
  assert.equal(w.model.branch.requireCI, true);
  assert.throws(() => C.normalize(data({ branch: { requireCI: "false" } })), /requireCI/);
  assert.throws(() => C.normalize(data({ pulls: [{ id: "p", work: { requireCI: 0 } }] })), /requireCI/);
});

test("merged files and debt slow local checks and CI; repayment speeds up future runs only", () => {
  const regions = ["a", "b", "c"];
  const input = data({ runs, issues: [{ id: "x", work: { regions: ["form"] } }], pulls: [
    { id: "old", state: "merged", work: { regions, strategy: "rapid" } },
  ] });
  function submit(options) {
    const w = C.createWorld(input, options);
    w.playbooks.enable(short(code, 2), ["ducky"]);
    for (let i = 0; i < 100 && !w.playbooks.status("ducky").awaitingCI; i++) w.step();
    const id = w.playbooks.status("ducky").awaitingCI;
    const { ci } = w.playbooks.save().items.find(([key]) => key === id)[1];
    return { w, ci };
  }
  const options = game();
  const { w, ci } = submit(options);
  const clean = submit({ ...options, debt: false });
  assert.equal(clean.ci.due - clean.ci.start, 246, "three files scanned by both checks");
  assert.equal(ci.start - clean.ci.start, 60, "90 minutes owed add 30 seconds each to local build and test");
  assert.equal(ci.due - ci.start, 306);
  assert.equal(w.playbooks.snapshot().build, "standard");

  const state = C.toState(w.model);
  state.pulls.push({ ...green("pay"), size: 180, review: "approved", work: { regions, strategy: "refactor" } });
  w.update(state);
  assert.ok(w.merge("pay"));
  assert.equal(w.model.debt.principal, 0);
  const copy = restore(json(saveOf(w)), options);
  assert.equal(copy.playbooks.snapshot().ciSeconds, 246);
  assert.equal(copy.playbooks.snapshot().build, "fast");
  ticks(copy, 6);
  const { trace, stats } = copy.playbooks.snapshot();
  assert.equal(trace.find(e => e.type === "checks").time, ci.due);
  assert.equal(stats.ciDebtSeconds, 66 + 66 + 6, "branch push, PR opening and the refactor's default-branch push each consume CI time");
});

test("a manual-only repair cannot retry a broken automated test as a flake", () => {
  const options = { ...game({ flakePercent: 99, manualMinutes: 15, developers: {
    ducky: { localChecks: "use", skills: { ui: 90 } },
  } }), seed: 0 };
  const file = { path: "ui:form", build: true, test: false, use: true };
  const w = C.createWorld(data({ runs, pulls: [{ id: "p", review: "changes",
    work: { regions: ["form"], files: [file] } }] }), options);
  w.playbooks.enable(repair, ["ducky"]);
  for (let i = 0; i < 400 && !w.playbooks.snapshot().stats.repairs; i++) w.step();
  assert.equal(w.resolve("p").checks, "pending");
  const copy = restore(json(saveOf(w)), options);
  for (const world of [w, copy]) {
    ticks(world, 5);
    const { stats } = world.playbooks.snapshot();
    assert.equal(world.resolve("p").checks, "failure");
    assert.equal(world.playbooks.inspect("p").failedCheck, "test");
    assert.equal(stats.retries, 0);
    assert.equal(stats.prTests, 1);
    assert.equal(stats.prTestBreaks, 1);
  }
  const saved = json(saveOf(w));
  saved.playbooks.stats.retries++;
  assert.throws(() => restore(saved, options), /test counts/);
});

test("an unresolved review finding blocks approval without turning passing tests red", () => {
  const w = C.createWorld(data({ runs, pulls: [{ ...green("p"), size: 100, health: 5, work: { regions: ["a", "b", "c", "d"] } }] }),
    { ...game({ coverage: coverage(0), manualMinutes: 15, developers: {
      ducky: { skills: { ui: 0 } }, mona: { skills: { ui: 100 } },
    } }), seed: 0, step: 0.25 });
  w.playbooks.enable(review, ["mona"]);
  w.playbooks.enable(repair, ["ducky"]);
  for (let i = 0; i < 240 && !w.playbooks.snapshot().stats.prTests; i++) w.step();
  assert.equal(w.playbooks.snapshot().stats.repairs, 1);
  assert.ok(w.playbooks.inspect("p").findings.some(f => f.source === "review"));
  assert.equal(w.resolve("p").checks, "success");
  assert.equal(w.resolve("p").state, "open");
  assert.equal(w.merge("p"), false);
  conserved(w.playbooks);
});

test("debt can turn a passing required PR into a flaky red main, reproducibly after reload", () => {
  function merge(seed, debt) {
    const options = { ...game({ flakePercent: 15 }, seed), debt };
    const w = C.createWorld(data({ branch: { requireCI: true }, runs, pulls: [
      { id: "old", state: "merged", work: { regions: ["a", "b", "c"], strategy: "rapid" } },
      { id: "p", author: "copilot", health: 100, work: { regions: ["x"], strategy: "refactor" } },
    ] }), options);
    w.playbooks.enable(short(review, 2), ["ducky"]);
    for (let i = 0; i < 150 && w.resolve("p").state === "open"; i++) w.step();
    assert.equal(w.resolve("p").checks, "success");
    assert.equal(w.resolve("p").state, "merged");
    assert.equal(w.model.branch.state, "running");
    const copy = restore(json(saveOf(w)), options);
    for (const world of [w, copy]) ticks(world, 8);
    assert.equal(copy.model.branch.state, w.model.branch.state);
    assert.deepEqual(json(copy.playbooks.snapshot()), json(w.playbooks.snapshot()));
    return w;
  }
  const clean = merge(87, false), indebted = merge(87, true);
  assert.equal(clean.model.branch.state, "success");
  assert.equal(indebted.model.branch.state, "failure");
  const { trace, stats, main } = indebted.playbooks.snapshot();
  assert.ok(main.every(f => f.test && f.build));
  const result = trace.find(e => e.type === "main-checks");
  assert.equal(result.flakePercent, 21);
  assert.equal(result.flake, true);
  assert.equal(stats.mainFlakes, 1);
  assert.equal(stats.mainTests, 1);
  assert.equal(stats.mainTestBreaks, 0);
  assert.equal(merge(3, true).model.branch.state, "success");
});

test("a failed PR stays red until an assigned investigator requests a single same-head rerun", () => {
  const book = short(triage, 1);
  book.contributes.at(-1).rule.model.outcome = [["rerun", 99], ["blocked", 1]];
  assert.deepEqual(toManifest(projectPlaybook(book)), book);
  for (const seed of [1, 2]) {
    const options = { ...game({ flakePercent: 50 }), seed };
    const w = C.createWorld(data({ runs, pulls: [{ id: "p", author: "copilot", health: 100, work: { regions: ["x"] } }] }), options);
    w.playbooks.enable(review, ["mona"]);
    w.playbooks.pin(book);
    ticks(w, 30);
    assert.equal(w.resolve("p").checks, "failure");
    assert.equal(w.playbooks.snapshot().stats.prTests, 1);
    assert.equal(w.playbooks.snapshot().stats.retries, 0);
    const head = w.playbooks.inspect("p").head;
    const copy = restore(json(saveOf(w)), options);
    copy.playbooks.enable(book, ["ducky"]);
    for (let i = 0; i < 100 && !copy.playbooks.snapshot().stats.retries; i++) copy.step();
    assert.equal(copy.resolve("p").checks, "pending");
    const replay = restore(json(saveOf(copy)), options);
    for (const world of [copy, replay]) {
      ticks(world, 100);
      assert.equal(world.resolve("p").checks, seed === 1 ? "success" : "failure");
      assert.equal(world.playbooks.inspect("p").head, head);
      const { stats } = world.playbooks.snapshot();
      assert.equal(stats.prTests, 2);
      assert.equal(stats.retries, 1);
      assert.equal(stats.ciDebtSeconds, 240);
      assert.equal(stats.prFlakes, seed);
    }
    assert.deepEqual(json(copy.playbooks.snapshot()), json(replay.playbooks.snapshot()));
  }
});

test("an investigator's delayed rerun restores without a second reservation or a free green", () => {
  const options = { ...game({ flakePercent: 50, runnerSlots: 1,
    recovery: { policy: "backoff", unsafePercent: 100, duplicatePercent: 100 } }), seed: 2 };
  const w = C.createWorld(data({ runs, pulls: [{ id: "p", author: "copilot", health: 100, work: { regions: ["x"] } }] }), options);
  const book = short(triage, 1);
  book.contributes.at(-1).rule.model.outcome = [["rerun", 99], ["blocked", 1]];
  w.playbooks.enable(review, ["mona"]);
  w.playbooks.enable(book, ["ducky"]);
  for (let i = 0; i < 120 && !w.playbooks.snapshot().stats.retries; i++) w.step();
  const pending = w.playbooks.snapshot();
  assert.equal(pending.recovery.metrics.retryQueue, 1);
  assert.equal(pending.runners.pr.running, 0);
  assert.equal(w.resolve("p").checks, "pending");
  const save = json(saveOf(w)), copy = restore(save, options);
  save.playbooks.pool.recovery.episodes["run:1"].attempts[1].by = "other";
  assert.throws(() => restore(save, options), /recovery episode/);
  for (const world of [w, copy]) {
    ticks(world, 180);
    const { recovery, runners, stats } = world.playbooks.snapshot();
    const [episode] = recovery.episodes;
    assert.deepEqual(episode.attempts.map(a => a.outcome), ["failure", "failure", "success"]);
    assert(episode.attempts.slice(1).every(a => a.start === a.earliest && a.start > a.queuedAt && a.start < episode.deadline));
    assert.equal(episode.first, "failure");
    assert.equal(episode.eventual, "success");
    assert.equal(episode.masked, true);
    assert.equal(recovery.metrics.duplicateEffects, 2);
    assert.equal(recovery.metrics.recoveryCI, 480);
    assert.equal(recovery.metrics.investigation > 0, true);
    assert.equal(stats.retries, 2);
    assert.equal(runners.pr.requested, runners.pr.completed);
    assert.equal(runners.pr.wait, 0);
  }
  assert.deepEqual(json(w.playbooks.snapshot()), json(copy.playbooks.snapshot()));
});

test("opt-in one-immediate keeps the old investigation result; adaptive quarantines repeated flakes", () => {
  const book = short(triage, 1);
  book.contributes.at(-1).rule.model.outcome = [["rerun", 99], ["blocked", 1]];
  const simulate = (policy, seed) => {
    const options = game({ runnerSlots: 1, flakePercent: 50, ...(policy && { recovery: { policy } }) }, seed);
    const w = C.createWorld(data({ runs, pulls: [{ id: "p", author: "copilot", health: 100, work: { regions: ["x"] } }] }), options);
    w.playbooks.enable(review, ["mona"]);
    w.playbooks.enable(book, ["ducky"]);
    ticks(w, 200);
    return { checks: w.resolve("p").checks, ...w.playbooks.snapshot() };
  };
  for (const seed of [1, 2]) {
    const legacy = simulate(null, seed), immediate = simulate("one-immediate", seed);
    assert(!("recovery" in legacy));
    assert.deepEqual(immediate.stats, legacy.stats);
    assert.deepEqual(immediate.runners, legacy.runners);
    assert.equal(immediate.checks, legacy.checks);
  }
  const adaptive = simulate("adaptive", 2);
  assert.equal(adaptive.checks, "failure");
  assert.equal(adaptive.recovery.metrics.quarantined, 1);
  assert.equal(adaptive.recovery.metrics.unresolved, 1);
  assert.equal(simulate("fail-fast", 1).stats.retries, 0);
});

test("ambiguous workflow operations escalate through attention; diagnostics retain the decision and never retry", () => {
  const options = game({ recovery: { policy: "adaptive", operationClass: "ambiguous", operationPercent: 100, escalationSeconds: 180 } });
  const w = C.createWorld(data({ runs, pulls: [{ id: "p", author: "copilot", health: 100 }] }), options);
  const book = short(triage, 1);
  book.contributes.at(-1).rule.model.outcome = [["rerun", 99], ["blocked", 1]];
  w.playbooks.enable(review, ["mona"]);
  w.playbooks.enable(book, ["ducky"]);
  ticks(w, 300);
  const id = track({ world: w });
  try {
    const { items: [episode], metrics } = query(id, { what: "recovery", state: "escalate", limit: 1 });
    assert.equal(episode.attempts[0].decision.by, "ducky");
    assert.equal(episode.failureClass, "ambiguous");
    assert.equal(metrics.escalation, 180);
    assert.equal(metrics.attempts, 1);
    assert.equal(w.resolve("p").checks, "failure");
    episode.attempts.length = 0;
    assert.equal(query(id, { what: "recovery", ref: episode.id }).items[0].attempts.length, 1);
  } finally { untrack(id); }
});

test("a blocked retry expires without service, a refund or clearing its required check", () => {
  const options = { ...game({ runnerSlots: 1, buildMinutes: 15, flakePercent: 99,
    recovery: { policy: "budgeted", deadlineSeconds: 4200 } }), seed: 2 };
  const pulls = Array.from({ length: 10 }, (_, i) => ({ id: `p${i}`, author: "copilot", health: 100, work: { regions: ["x"] } }));
  const w = C.createWorld(data({ runs, pulls }), options);
  const book = short(triage, 1), rule = book.contributes.at(-1).rule;
  delete rule.when;
  rule.model.outcome = [["rerun", 99], ["blocked", 1]];
  w.playbooks.enable(review, ["mona"]);
  w.playbooks.enable(book, ["ducky"]);
  ticks(w, 200);
  const { recovery, runners } = w.playbooks.snapshot();
  const [episode] = recovery.episodes, retry = episode.attempts[1];
  assert.equal(retry.outcome, "cancelled");
  assert.equal(retry.end, episode.deadline);
  assert.equal(retry.start, null);
  assert.equal(w.resolve("p0").checks, "failure");
  assert.equal(recovery.remaining, 9);
  assert.equal(runners.pr.requested, runners.pr.completed + runners.pr.cancelled);
  assert.deepEqual(json(restore(json(saveOf(w)), options).playbooks.snapshot().recovery), json(recovery));
});

test("an assigned repairer pushes a new head to a PR left red by an unexplained flake", () => {
  const options = { ...game({ flakePercent: 50 }), seed: 2 };
  const w = C.createWorld(data({ runs, pulls: [{ id: "p", author: "copilot", health: 100, work: { regions: ["x"] } }] }), options);
  w.playbooks.enable(review, ["mona"]);
  ticks(w, 30);
  assert.equal(w.resolve("p").checks, "failure");
  assert.equal(w.playbooks.inspect("p").failedCheck, undefined);
  const head = w.playbooks.inspect("p").head;
  w.playbooks.enable(short(repair, 2), ["ducky"]);
  for (let i = 0; i < 400 && !w.playbooks.snapshot().stats.repairs; i++) w.step();
  assert.equal(w.playbooks.snapshot().stats.repairs, 1);
  assert.notEqual(w.playbooks.inspect("p").head, head);
  assert.equal(w.resolve("p").checks, "pending");
  assert.equal(w.playbooks.snapshot().stats.retries, 0);
  conserved(w.playbooks);
});

test("only the most recent fixer, the author and the sponsor are excluded from review", () => {
  const ctx = { seed: 1, ledger: defectLedger(), suites: suites({ coverage: {} }), config: settings(), model: { byId: new Map() } };
  const job = { findings: [], changedLines: 0 };
  const p = { key: "k", revision: 0, bugs: [], resolved: [], repair: { initialQuality: 80 }, history: [], quality: 80, domain: "ui", author: "mona", sponsor: "cat",
    contributors: ["mona", "cat"], votes: ["eve"], reviewers: ["eve"] };
  revise(ctx, p, { id: "ducky", skills: { ui: 90 } }, job);
  assert.deepEqual(p.contributors, ["mona", "cat", "ducky"]);
  revise(ctx, p, { id: "eve", skills: { ui: 90 } }, job);
  assert.deepEqual(p.contributors, ["mona", "cat", "eve"]);
  assert.deepEqual([p.votes, p.reviewers], [[], []]);
});

test("a disabled feature or an epic never hides an actionable blocker in a resident's status", () => {
  const chat = C.playbooks.find(b => b.id === "town.chat");
  const w = C.createWorld(data({ issues: [{ id: "i", assignee: "mona" }] }), { ...game(), features: { clover: false } });
  w.playbooks.enable(chat, ["ducky"]);
  w.playbooks.enable(code, ["ducky"]);
  w.step();
  assert.equal(w.playbooks.status("ducky").reason, "Already assigned");
  const epic = C.createWorld(data({ issues: [{ id: "a", labels: ["epic"] }, { id: "b", assignee: "mona" }] }), game());
  epic.playbooks.enable(code, ["ducky"]);
  epic.step();
  assert.equal(epic.playbooks.status("ducky").reason, "Already assigned");
});

test("push checks use the latest merged tree, not PR checks or an earlier push", () => {
  const pull = (id, build) => ({ ...green(id), review: "approved", work: { regions: ["form"],
    files: [{ path: "ui:form", build, test: true, use: true }] } });
  const w = C.createWorld(data({ runs: [{ id: "ci", workflow: { on: "push", jobs: ["build"] } }],
    pulls: [pull("bad", false), pull("fix", true), pull("again", false)] }), game({ flakePercent: 99 }));
  w.playbooks.enable(triage, ["ducky"]);
  assert.ok(w.merge("bad"));
  ticks(w, 2);
  assert.ok(w.merge("fix"));
  ticks(w, 3);
  assert.equal(w.model.branch.state, "running");
  ticks(w, 2);
  assert.equal(w.model.branch.state, "success");
  assert.ok(w.merge("again"));
  ticks(w, 5);
  assert.equal(w.model.branch.state, "failure");
  const results = w.playbooks.snapshot().trace.filter(e => e.type === "main-checks");
  assert.deepEqual(results.map(e => [e.target, e.failedCheck, e.flakePercent]), [["fix", null, 0], ["again", "build", 0]]);
  assert.equal(w.playbooks.snapshot().stats.mainTests, 0);
});

test("only completed push tests count, with build failures and superseded pushes excluded", () => {
  const pulls = ["superseded", "build", "test"].map(id => ({ ...green(id), review: "approved",
    work: { regions: ["form"], files: [{ path: "ui:form", build: id !== "build", test: false, use: true }] } }));
  const w = C.createWorld(data({ runs: [{ id: "ci", workflow: { on: "push", jobs: ["build", "test"] } }], pulls }),
    game({ flakePercent: 99 }));
  w.playbooks.enable(triage, ["ducky"]);
  assert.ok(w.merge("superseded"));
  assert.ok(w.merge("build"));
  ticks(w, 6);
  assert.ok(w.merge("test"));
  ticks(w, 6);
  const { stats, trace } = w.playbooks.snapshot();
  assert.deepEqual(trace.filter(e => e.type === "main-checks").map(e => e.failedCheck), ["build", "test"]);
  assert.equal(stats.mainTests, 1);
  assert.equal(stats.mainTestBreaks, 1);
  assert.equal(stats.mainFlakes, 0);
});

test("personal CI releases attention but not the coding slot until its actual completion", () => {
  const input = data({ runs, issues: [{ id: "x" }, { id: "y" }] });
  const options = game({ buildMinutes: 14 });
  const w = C.createWorld(input, options);
  w.playbooks.enable(short(code, 2), ["ducky"]);
  for (let i = 0; i < 90 && !w.playbooks.status("ducky").awaitingCI; i++) w.step();
  const status = w.playbooks.status("ducky");
  assert.ok(!status.doing && status.awaitingCI);
  assert.match(status.reason, /Waiting for CI/);
  assert.equal(claims(w.playbooks).length, 1);
  const save = json(saveOf(w)), copy = restore(save, options);
  save.playbooks.items.find(([id]) => id === status.awaitingCI)[1].ci.due = save.playbooks.now - 1;
  assert.throws(() => restore(save, options), /Stale saved playbook item/);
  ticks(copy, 15);
  const trace = copy.playbooks.snapshot().trace;
  assert.equal(claims(copy.playbooks)[1].time, trace.find(e => e.type === "checks" && e.checks === "success").time);
});

test("one personal coding identity survives exclusive attention for parallel agent sessions and off-shift CI", () => {
  const input = data({ runs, issues: Array.from({ length: 5 }, (_, i) => ({ id: `i${i}` })) });
  const start = sessionLimit => {
    const w = C.createWorld(input, game({ developers: { ducky: { sessionLimit, proficiency: "experienced" } } }));
    w.playbooks.enable(short(code, 800), [{ id: "ducky", priority: 80 }]);
    w.playbooks.enable(short(delegate, 500), ["ducky"]);
    ticks(w, 20);
    return w;
  };
  const none = start(0);
  assert.equal(claims(none.playbooks).length, 1);
  const busy = none.playbooks.status("ducky");
  assert.equal(busy.reason, "Busy");
  assert.equal(busy.todo.length, 4, "diagnostics still rank unclaimed personal work");
  assert.ok(busy.rejected.some(r => r.reason === "Session limit reached"));
  const w = start(2), b = w.playbooks;
  assert.equal(b.status("ducky").sessions.length, 2);
  assert.equal(b.status("ducky").doing.action, "code");
  assert.equal(claims(b).filter(j => j.action === "code").length, 1);
  assert.ok(b.snapshot().stats.steeringSeconds <= 10 * 60);
  ticks(w, 600);
  assert.equal(b.status("ducky").paused, "Off shift");
  assert.ok(b.status("ducky").sessions.every(j => ["verify", "ask"].includes(j.phase)));
  const paused = b.save().jobs.find(([, j]) => j.action === "code")[1];
  ticks(w, 500);
  assert.deepEqual(b.save().jobs.find(([, j]) => j.action === "code")[1], paused);
  ticks(w, 420);
  const delegated = w.model.entities.find(p => p.kind === "pull" && p.author === "copilot" && p.work.sponsor === "ducky");
  assert.ok(delegated);
  assert.equal(delegated.body, "**I'm working on this issue.**");
  assert.equal(b.snapshot().stats.calls, 4);
  assert.equal(b.snapshot().stats.hits, 2);
  conserved(b);
});

test("the five-minute prefix TTL uses elapsed time and a failed agent check does not retry itself", () => {
  assert.deepEqual([4, 5, 10, 11].map(buildBand), ["fast", "standard", "standard", "slow"]);
  assert.equal(agentCost(299).warm, true);
  assert.equal(agentCost(300).warm, false);
  const run = (buildMinutes, flakePercent = 0) => {
    const w = C.createWorld(data({ runs, issues: [{ id: "i" }] }), { ...game({ buildMinutes, flakePercent }), step: 0.25 });
    w.playbooks.enable(short(delegate, 3), ["ducky"]);
    ticks(w, 25);
    if (flakePercent) assert.equal(w.model.entities.find(e => e.kind === "pull").checks, "failure");
    return w.playbooks.snapshot().stats;
  };
  const warm = run(4), cold = run(5);
  assert.equal(warm.hits, 1);
  assert.equal(cold.hits, 0);
  assert.equal(75 * warm.tokenCost + 25 * cold.tokenCost, 100 * 20100);
  assert.equal(cold.tokenCost, 27000);
  const failed = run(4, 80);
  assert.equal(failed.prFlakes, 1);
  assert.equal(failed.retries, 0);
  assert.equal(failed.ciDebtSeconds, 0);
  assert.equal(failed.calls, 2);
  assert.equal(failed.tokenCost, warm.tokenCost);
});

test("mandatory zero-value meeting playbooks interrupt work, stay inert until enabled and replay", () => {
  const options = game(), input = data({ issues: [{ id: "i" }], pulls: [{ ...green("p"), work: { authorId: "mona" } }] });
  const book = json(C.playbooks.find(b => b.id === "town.meeting"));
  book.contributes.find(c => c.rule).rule.action.meeting = { start: 615, minutes: 10, mandatory: true, sharingPercent: 0 };
  const w = C.createWorld(input, options), b = w.playbooks;
  b.pin(book);
  b.preview(book, both);
  assert.equal(w.plan.lots.has(C.MEETING_ROOM), false);
  b.enable(short(code, 180), ["ducky"]);
  ticks(w, 76);
  assert.equal(b.room().session, null);
  b.enable(book, both);
  assert.equal(w.plan.lots.has(C.MEETING_ROOM), true);
  ticks(w, 1);
  const before = b.save().jobs[0][1].units;
  assert.equal(b.status("ducky").paused, "In a meeting");
  assert.deepEqual(b.room().session.people, both.slice().sort());
  assert.deepEqual(b.room().session.knowledge.map(r => r.sharingPercent), [0]);
  const copy = restore(json(saveOf(w)), options);
  ticks(w, 3);
  ticks(copy, 3);
  assert.equal(b.save().jobs[0][1].units, before);
  assert.deepEqual(copy.playbooks.save(), b.save());
  ticks(w, 8);
  assert.equal(b.room().session, null);
  assert.equal(b.save().reports.length, 0);
  assert.equal(b.snapshot().stats.meetingSeconds, 2 * 9 * 60);
  assert.ok(b.save().jobs[0][1].units < before);
});

test("optional meetings leave busy residents working and disabled meeting playbooks stop future sessions", () => {
  const book = json(C.playbooks.find(b => b.id === "town.meeting"));
  book.contributes.find(c => c.rule).rule.action.meeting = { start: 545, minutes: 5, mandatory: false, sharingPercent: 100 };
  const w = C.createWorld(data({ issues: [{ id: "i" }] }), game()), b = w.playbooks;
  b.enable(short(code, 180), ["ducky"]);
  b.enable(book, both);
  ticks(w, 6);
  assert.deepEqual(b.room().session.people, ["mona"]);
  assert.equal(b.status("ducky").paused, null);
  b.disable(book.id);
  ticks(w, 5);
  assert.equal(b.room().session, null);
  assert.equal(b.room().meetings.length, 0);
  assert.equal(b.snapshot().stats.meetingSeconds, 5 * 60);
});

test("standup knowledge falls with the full reporting team size, not just assigned attendees", () => {
  const standup = C.playbooks.find(b => b.id === "town.standup");
  for (const [size, percent] of [[1, 100], [2, 50], [4, 25]]) {
    const people = Array.from({ length: size }, (_, i) => ({ id: `dev${i}`, avatar: "ducky", script: "idle" }));
    const developers = Object.fromEntries(people.map(p => [p.id, { team: "app" }]));
    people.push({ id: "other", avatar: "mona", script: "idle" });
    developers.other = { team: "other" };
    const options = game({ developers });
    const w = C.createWorld(data({ people, pulls: [{ ...green("p"), work: { authorId: "dev0" } }] }), options), b = w.playbooks;
    b.enable(standup, ["dev0", "other"]);
    ticks(w, 1);
    assert.equal(b.room().session.mandatory, true);
    assert.deepEqual(b.room().session.knowledge.map(r => r.sharingPercent), [percent]);
    assert.equal(claims(b).length, 0);
    const copy = restore(json(saveOf(w)), options);
    ticks(w, 30);
    ticks(copy, 30);
    assert.deepEqual(copy.playbooks.save(), b.save());
    assert.equal(b.snapshot().stats.meetingSeconds, 2 * 30 * 60);
    assert.equal(b.snapshot().payroll.paid, 0);
    if (size === 1) assert.equal(b.save().reports.length, 1);
  }
});

test("recurring briefings can reuse a room on disjoint weekdays without admitting unavailable residents", () => {
  const meetings = [{ days: [0], start: 540, minutes: 10 }, { days: [4], start: 540, minutes: 20 }];
  for (const [day, minutes] of [[0, 10], [1, 0], [4, 20]]) {
    const w = C.createWorld(data({}), game({ meetings, startSecond: day * DAY + 9 * HOUR,
      developers: { ducky: { calendar: { offsetMinutes: -60 } } } }));
    w.playbooks.enable(short(code), both);
    ticks(w, 25);
    assert.equal(w.playbooks.snapshot().stats.meetingSeconds, minutes * 60);
  }
  assert.throws(() => settings({ meetings: [...meetings, { start: 545, days: [0], minutes: 5 }] }), /overlap/);
  for (const days of [[], [0, 0], [5], ["Mon"]]) assert.throws(() => settings({ meetings: [{ ...meetings[0], days }] }), /days/);
});

test("meeting schedules reject invalid fields and overlapping activations atomically", () => {
  const book = json(C.playbooks.find(b => b.id === "town.standup"));
  for (const changes of [{ start: 539 }, { minutes: 29 }, { minutes: 481 }, { mandatory: "yes" }, { mandatory: false },
    { sharingPercent: -1 }, { sharingPercent: 101 }]) {
    const invalid = json(book);
    Object.assign(invalid.contributes.find(c => c.rule).rule.action.meeting, changes);
    assert.throws(() => C.definePlaybook(invalid), /meeting/);
  }
  const w = C.createWorld(data({}), game({ meetings: [{ start: 540, minutes: 20 }] }));
  const before = w.playbooks.save();
  assert.throws(() => w.playbooks.enable(book, both), /Meetings overlap/);
  assert.deepEqual(w.playbooks.save(), before);
});

test("only a communicated, unexpired report changes planning; fixed-scope work cannot benefit", () => {
  function run(sharingPercent, alternatives, briefPercent = 100, action = code) {
    const input = data({ pulls: [{ ...green("p"), work: { authorId: "mona", regions: ["busy"] } }],
      issues: [{ id: "i", work: { regions: ["busy"], alternatives } }] });
    const options = game({ meetings: [{ start: 540, minutes: 5 }], sharingPercent, briefPercent, retentionHours: 1,
      developers: { ducky: { team: "A" }, mona: { team: "B" } } });
    const w = C.createWorld(input, options);
    w.playbooks.enable(short(action), ["ducky"]);
    ticks(w, 3);
    const copy = restore(json(saveOf(w)), options);
    ticks(copy, 20);
    const b = copy.playbooks;
    const result = b.save().jobs[0]?.[1].regions ?? copy.model.entities.find(p => p.closes === "i").work.regions;
    assert.equal(b.snapshot().stats.meetingSeconds, 600);
    assert.equal(!!b.preview(review, ["ducky"]).choices[0].reasons.find(r => r.reason.includes("briefing")), !sharingPercent);
    ticks(copy, 60);
    assert.equal(b.save().reports.length, 0);
    return result;
  }
  assert.deepEqual(run(100, [["clear"]]), ["clear"]);
  assert.deepEqual(run(0, [["clear"]]), ["busy"]);
  assert.deepEqual(run(100, []), ["busy"]);
  assert.deepEqual(run(100, [["clear"]], 0, delegate), ["busy"]);
  assert.deepEqual(run(100, [["clear"]], 100, delegate), ["clear"]);
});

test("a meeting suspends task-specific flow; acquisition spends time without a speed bonus", () => {
  const start = meetings => {
    const w = C.createWorld(data({ issues: [{ id: "i" }] }), game({ meetings, focusMinutes: 12 }));
    w.playbooks.enable(short(code, 180), ["ducky"]);
    ticks(w, 100);
    assert.equal(w.playbooks.status("ducky").doing.flow, true);
    assert.ok(w.playbooks.status("ducky").doing.uninterruptedSeconds >= 30 * 60);
    return w;
  };
  const uninterrupted = start([]), w = start([{ start: 640, minutes: 15 }]), b = w.playbooks;
  const units = b.save().jobs[0][1].units;
  ticks(w, 16);
  assert.equal(b.status("ducky").doing.phase, "recovering");
  assert.equal(b.snapshot().stats.flowBreaks, 1);
  assert.equal(b.save().jobs[0][1].units, units);
  ticks(w, 12);
  assert.ok(b.save().jobs[0][1].units < units);
  ticks(uninterrupted, 25);
  assert.equal(units - uninterrupted.playbooks.save().jobs[0][1].units, 25 * 60 * 100);
});

test("custom implementation and review rules cannot spend effort below their own thresholds", () => {
  for (const book of [code, review]) {
    const options = game({ focusMinutes: 30, codingThreshold: 80, reviewThreshold: 40 });
    const input = book === code ? { issues: [{ id: "i" }] } : { pulls: [green("p")] };
    const w = C.createWorld(data(input), options), b = w.playbooks;
    const custom = short(book, 90);
    delete custom.contributes.at(-1).rule.action.focus;
    b.enable(custom, ["ducky"]);
    ticks(w, 70);
    const job = () => b.save().jobs[0][1];
    const m = b.flow("ducky");
    assert.equal(m.cognitiveState, "concentrating");
    assert.equal(m.flowThreshold, book === code ? .8 : .4);
    assert.equal(job().units, job().effort * 100);
    const save = json(saveOf(w));
    save.playbooks.minds[0][1].level = 1.01;
    assert.throws(() => restore(save, options), /saved cognition/);
    ticks(w, 55);
    assert.equal(b.flow("ducky").cognitiveState, "inFlow");
    assert.ok(job().units < job().effort * 100);
  }
});

test("related help preserves focus, routine requests wait and incidents override protection", () => {
  const options = game({ focusMinutes: 12 });
  const w = C.createWorld(data({ issues: [{ id: "i" }] }), options), b = w.playbooks;
  b.enable(short(code, 160), ["ducky"]);
  ticks(w, 100);
  const mind = () => b.status("ducky").cognition;
  const level = mind().flowLevel;
  b.request("ducky", { source: "question", activity: "debug", target: "i", seconds: 60 });
  b.request("ducky", { source: "agent", activity: "triage", target: "other", seconds: 60 });
  assert.equal(mind().interruptions, 0);
  ticks(w, 3);
  assert.equal(mind().related, 1);
  assert.equal(mind().flowLost, 0);
  assert.ok(mind().flowLevel >= level);
  assert.equal(mind().pendingRequests, 1);
  assert.equal(mind().oldestDeferred, 180);
  const before = b.save().jobs[0][1].units;
  b.request("ducky", { source: "incident", activity: "respond", target: "airport", urgency: "emergency", seconds: 300 });
  w.step();
  assert.equal(mind().cognitiveState, "interrupted");
  assert.equal(mind().last.checkpoint, false);
  assert.equal(mind().emergencies, 1);
  const copy = restore(json(saveOf(w)), options);
  const retained = mind().retained[0].level;
  ticks(w, 3);
  assert.ok(mind().retained[0].level < retained);
  ticks(w, 4);
  assert.equal(mind().cognitiveState, "recovering");
  assert.equal(b.save().jobs[0][1].units, before);
  ticks(copy, 7);
  assert.deepEqual(json(copy.playbooks.save()), json(b.save()));
  ticks(w, 180);
  assert.equal(mind().pendingRequests, 0);
  assert.equal(mind().coded, 1);
  assert.equal(mind().retained.length, 0);
});

test("issue questions and workflow comments reach the implementer, not every developer", () => {
  const w = C.createWorld(data({ issues: [{ id: "i" }] }), game()), b = w.playbooks;
  b.enable(short(code, 200), both);
  ticks(w, 100);
  const owner = claims(b)[0].owner;
  w.comment("i", "Can you explain this?", "You");
  w.comment("i", "Thanks", "You");
  w.emit("comment:added", { agent: "bot", target: "i" });
  ticks(w, 3);
  const m = b.flow(owner);
  assert.equal(m.questionInterruptions, 1);
  assert.equal(m.agentInterruptions, 1);
  assert.equal(m.flowLost, 0);
  assert.equal(b.flow(both.find(id => id !== owner)).interruptions, 0);
});

test("requested avatars prioritize eligible reviewers without duplicating a claim", () => {
  const people = ["one", "two"].map(id => ({ id, avatar: "ducky", script: "idle" }));
  const w = C.createWorld(data({ people, pulls: [{ ...green("p"), reviewers: ["ducky"] }] }), game());
  const b = w.playbooks;
  for (const { id } of people) assert.ok(b.preview(review, [id]).choices[0].pick.parts.requested > 0);
  b.enable(short(review), ["one", "two"]);
  ticks(w, 100);
  assert.equal(claims(b).length, 1);
  assert.equal(b.snapshot().stats.reviews, 1);
  assert.equal(b.delivery().cleanMerges, 1);
  assert.ok(b.delivery().teamValue > 0);
});

test("weekend messages are delivered before observation and distinguish meeting delay from calendar wait", () => {
  const options = game({ startSecond: 6 * DAY + 23 * HOUR, meetings: [{ start: 540, minutes: 15 }] });
  const w = C.createWorld(data({ issues: [{ id: "i" }] }), options);
  w.playbooks.enable(short(code, 200), ["ducky"]);
  w.playbooks.request("ducky", { source: "question", activity: "clarify", target: "i", seconds: 60 });
  ticks(w, 600);
  const [pending] = w.playbooks.status("ducky").cognition.pending;
  assert.equal(pending.delivered, 6 * DAY + 23 * HOUR);
  assert.equal(pending.observed, undefined);
  const copy = restore(json(saveOf(w)), options);
  for (const world of [w, copy]) {
    ticks(world, 20);
    const row = world.playbooks.status("ducky").cognition.history.find(e => e.status === "accepted" && e.source === "question");
    assert.equal(row.firstAvailable, WEEK + 9 * HOUR);
    assert.equal(row.calendarWait, 10 * HOUR);
    assert.equal(row.discovery, 15 * 60);
    assert.equal(row.acknowledged, row.observed);
    assert.equal(row.deferred, 0);
  }
});

test("batched review wakes at the reviewer's local weekly preference, not the UTC default", () => {
  const batch = short(C.definePlaybook(EXAMPLES.find(e => e.manifest.id === "example.batched").manifest));
  for (const [day, expected] of [[0, 1], [1, 0]]) {
    const calendar = { offsetMinutes: 60, reviewWindows: [{ day: 0, start: 720, end: 750 }] };
    const w = C.createWorld(data({ issues: [{ id: "i" }], pulls: [green("p")] }),
      game({ startSecond: day * DAY + 9 * HOUR, developers: { ducky: { calendar } } }));
    w.playbooks.enable(short(code, 200), ["ducky"]);
    w.playbooks.enable(batch, ["ducky"]);
    ticks(w, 119);
    assert.equal(w.playbooks.flow("ducky").pendingRequests, 1);
    ticks(w, 2);
    assert.equal(claims(w.playbooks).filter(c => c.target === "p").length, expected);
    if (expected) {
      const row = w.playbooks.status("ducky").cognition.history.find(e => e.status === "accepted" && e.source === "review");
      assert.equal(row.acknowledged, 11 * HOUR);
      assert.ok(row.deferred > 0);
      assert.equal(row.discovery + row.deferred + row.calendarWait, row.acknowledged - row.created);
    }
    ticks(w, 100);
    assert.equal(w.playbooks.flow("ducky").reviews, expected);
    if (expected) {
      const result = w.playbooks.snapshot().trace.find(e => e.type === "completed" && e.target === "p");
      assert.equal(result.reviewTiming.responded, result.time);
      assert.equal(result.reviewTiming.acknowledged, 11 * HOUR);
      assert.ok(result.reviewSeconds > 0 && result.reviewSeconds <= result.time - result.reviewTiming.acknowledged);
    }
  }
});

test("batched review parks the implementation, acquires a fresh PR context, then resumes on replay", () => {
  const options = game({ focusMinutes: 12, reviewStart: 660, reviewMinutes: 30 });
  const w = C.createWorld(data({ issues: [{ id: "i" }], pulls: [green("p")] }), options);
  const batch = short(C.definePlaybook(EXAMPLES.find(e => e.manifest.id === "example.batched").manifest));
  w.playbooks.enable(short(code, 200), ["ducky"]);
  w.playbooks.enable(batch, ["ducky"]);
  ticks(w, 110);
  const b = w.playbooks;
  assert.equal(b.flow("ducky").cognitiveTask, "i");
  assert.equal(b.flow("ducky").pendingRequests, 1);
  ticks(w, 73);
  const m = b.status("ducky").cognition;
  assert.equal(m.cognitiveTask, "p");
  assert.equal(m.cognitiveState, "concentrating");
  assert.equal(m.retained[0].checkpoint, true);
  assert.equal(m.retained[0].target, "i");
  assert.equal(b.status("ducky").interrupted.target, "i");
  const copy = restore(json(saveOf(w)), options);
  ticks(w, 78);
  ticks(copy, 78);
  assert.deepEqual(json(copy.playbooks.save()), json(b.save()));
  assert.equal(b.flow("ducky").reviews, 1);
  assert.equal(b.flow("ducky").cognitiveTask, "i");
  assert.ok(b.flow("ducky").recoverySeconds > 0);
});

test("overlap adds one reconciliation per revision pair, not one per region or repeated poll", () => {
  function run(conflictPercent, region) {
    const w = C.createWorld(data({ pulls: ["a", "b"].map(id => ({ ...green(id),
      work: { regions: id === "a" ? ["x", "y"] : region } })) }), game({ conflictPercent }, "overlap"));
    w.playbooks.enable(short(review), both);
    ticks(w, 90);
    return w;
  }
  const overlap = run(100, ["x", "y"]);
  assert.equal(overlap.playbooks.snapshot().stats.collisions, 1);
  assert.equal(overlap.playbooks.snapshot().stats.merges, 1);
  const [, job] = overlap.playbooks.save().jobs[0];
  assert.ok(job.units > 3 * HOUR * 100);
  assert.equal(overlap.playbooks.inspect(job.target).conflicts, 1);
  assert.equal(run(100, ["z"]).playbooks.snapshot().stats.merges, 2);
  assert.equal(run(0, ["x"]).playbooks.snapshot().stats.merges, 2);
});

test("a supplied green status needs an Actions test step on pull requests to detect defects", () => {
  for (const workflows of [[], [{ id: "lint", workflow: { on: "pull_request", jobs: ["lint"] } }],
    [{ id: "push", workflow: { on: "push", jobs: ["test"] } }], runs]) {
    const w = C.createWorld(data({ runs: workflows, pulls: [{ ...green("p"), size: 40, health: 5,
      work: { regions: ["a", "b", "c", "d", "e", "f", "g", "h"] } }] }), game({ coverage: coverage(100) }, "fault"));
    w.playbooks.enable(review, both);
    w.step();
    assert.ok(Object.values(w.playbooks.snapshot().ledger).some(r => r.initial));
    assert.equal(w.playbooks.inspect("p").findings.length > 0, workflows === runs);
    assert.equal(w.resolve("p").checks, workflows === runs ? "failure" : "success");
  }
});

test("test reach requires an assertion; reviewer findings pay the same as approvals, require a new head and exclude fixers", () => {
  function run(reach, assertion, requireCI) {
    const work = { regions: ["a", "b", "c", "d", "e", "f", "g", "h"], ...(requireCI != null && { requireCI }) };
    const input = data({ runs, pulls: [{ ...green("p"), size: 40, health: 5, work }] });
    const w = C.createWorld(input, game({ coverage: coverage(reach, assertion), repair: { thoroughness: 300, toolingPercent: 100 },
      developers: { ducky: { skills: { ui: 100 } }, mona: { skills: { ui: 100 } } } }, "fault"));
    const b = w.playbooks;
    b.enable(short(review, 2), both); b.enable(short(repair, 2), ["ducky"]);
    const before = b.save(), predicted = b.preview(short(review, 2), both);
    assert.deepEqual(b.save(), before);
    w.step();
    assert.equal(predicted.choices.find(c => c.pick)?.pick.action, claims(b)[0].action);
    assert.equal(Object.hasOwn(b.inspect("p"), "quality"), false);
    assert.equal(Object.hasOwn(b.inspect("p"), "bugs"), false);
    return w;
  }
  const advisory = run(100, 100, false);
  ticks(advisory, 100);
  assert.equal(advisory.resolve("p").state, "merged");
  assert.ok(Object.values(advisory.playbooks.snapshot().ledger).some(r => r.knownEscaped > 0));
  assert.equal(advisory.playbooks.snapshot().stats.managedMerges, 1);
  assert.equal(advisory.playbooks.snapshot().stats.defectiveMerges, 1);
  const full = run(100, 100), b = full.playbooks;
  assert.ok(b.inspect("p").findings.length);
  assert.ok(b.inspect("p").findings.every(f => f.source === "test"));
  const original = b.save().items.find(([id]) => id === "p")[1];
  ticks(full, 75);
  const revision = b.save().items.find(([id]) => id === "p")[1];
  assert.notEqual(revision.head, original.head);
  assert.ok(revision.quality > original.quality);
  assert.deepEqual(revision.votes, []);
  assert.deepEqual(b.inspect("p").owners, ["mona"]);
  ticks(full, 120);
  assert.equal(full.resolve("p").state, "merged");
  assert.equal(b.snapshot().payroll.paid, 6);
  assert.ok(Object.values(b.snapshot().ledger).every(r => r.escaped === 0));
  conserved(b);
  const none = run(0, 100), empty = run(100, 0);
  none.playbooks.disable(repair.id); empty.playbooks.disable(repair.id);
  ticks(none, 70); ticks(empty, 70);
  assert.deepEqual(none.playbooks.snapshot(), empty.playbooks.snapshot());
  const changes = none.playbooks.snapshot().trace.find(t => t.result === "Changes requested");
  assert.equal(changes.pay, 2);
  assert.ok(none.playbooks.inspect("p").findings.some(f => f.source === "review"));
  conserved(none.playbooks);
});

test("burst windows exclude simultaneous, unrelated and expired merges; steady traffic is neutral", () => {
  const now = 2 * WEEK;
  const touch = (age, repo = "town", domain = "ui") => ({ time: now - age, repo, domain, regions: ["x"] });
  const ctx = { now, observingSince: now - WEEK, merges: [
    touch(0), touch(1), touch(DAY), touch(DAY + 1), touch(WEEK), touch(WEEK + 1), touch(1, "other"), touch(1, "town", "api"),
  ] };
  assert.deepEqual(changeHistory(ctx, "town", "ui", ["x"]), [{ region: "x", recent: 2, prior: 2 }]);
  ctx.observingSince++;
  assert.deepEqual(changeHistory(ctx, "town", "ui", ["x"]), []);
  assert.equal(burst({ recent: 2, prior: 12 }), 0);
  assert.equal(burst({ recent: 1, prior: 0 }), 0);
  assert.equal(burst({ recent: 2, prior: 0 }), 1);
  const hot = [{ recent: 2, prior: 0 }];
  const neutral = settings({ burstStrengthPercent: 0 }), strong = settings({ burstStrengthPercent: 100 });
  for (let q = 0; q <= 100; q++) {
    const base = intensity(strong, 100, q, []);
    assert.equal(intensity(neutral, 100, q, hot), base);
    assert.equal(intensity(strong, 100, q, hot), 2 * base);
  }
});

test("merge bursts freeze before enrollment, survive reload and expire for replacement heads", () => {
  const options = { ...game({ coverage: coverage(0) }), seed: 5, step: 0.25 };
  const pull = id => ({ ...green(id), size: 200, health: 80, state: "open", work: { regions: ["shared"], head: "first" } });
  const input = data({ pulls: [pull("a"), pull("b")] });
  const w = C.createWorld(input, options);
  w.playbooks.enable(triage, both);
  ticks(w, 7 * 80 - 1);
  for (const p of input.pulls) p.state = "merged";
  w.update(input);
  w.step();
  const copy = restore(json(saveOf(w)), options);
  input.pulls.push(pull("target"));
  for (const world of [w, copy]) {
    world.update(input);
    assert.deepEqual(world.playbooks.inspect("target").history, [{ region: "shared", recent: 2, prior: 0 }]);
    assert.ok(workDetails(world, world.model.byId.get("target")).some(([name]) => name === "Merges at opening: shared"));
    ticks(world, 7 * 80);
    assert.deepEqual(world.playbooks.save().merges, []);
    assert.equal(world.playbooks.inspect("target").history[0].recent, 2);
  }
  const saved = json(saveOf(copy));
  const reloaded = restore(saved, options);
  // The first seeded arrival falls between quiet and burst intensities.
  const control = json(saved);
  control.playbooks.config.burstStrengthPercent = 0;
  for (const [world, expected] of /** @type {const} */ ([[copy, 1], [restore(saved, options), 1], [restore(control, options), 0]])) {
    world.playbooks.enable(review, both);
    world.step();
    assert.equal(world.playbooks.save().items.find(([id]) => id === "target")[1].bugs.length, expected);
    conserved(world.playbooks);
  }
  saved.playbooks.items.find(([id]) => id === "target")[1].history[0].recent = -1;
  assert.throws(() => restore(saved, options), /pull history/);
  input.pulls.at(-1).work.head = "replacement";
  reloaded.update(input);
  assert.equal(reloaded.playbooks.inspect("target").history[0].recent, 0);
  assert.equal(reloaded.playbooks.snapshot().stats.managedMerges, 0);
});

const reworkPull = { ...green("p"), size: 200, health: 20, work: { regions: ["x"] } };
const repairConfig = (category = "maintainability") => ({
  sigma: 0, scopeFactor: 0, blockingPercent: 100, categories: [{ category, kind: "testing", weight: 100, meanMinutes: 180 }],
});

test("a finding pauses in a meeting, recovers focus, and settles just once without dropping other work", () => {
  const options = game({ repair: repairConfig(), coverage: coverage(100), focusMinutes: 30,
    meetings: [{ start: 660, minutes: 10 }], developers: { ducky: { skills: { ui: 100 } } } }, "replay");
  const w = C.createWorld(data({ runs, pulls: [reworkPull] }), options);
  w.playbooks.enable(repair, ["ducky"]);
  const row = world => world.playbooks.repairs(true)[0];
  ticks(w, 85);
  assert.equal(w.playbooks.currentWork("ducky").phase, "concentrating");
  assert.equal(row(w).completedMinutes, 0);
  ticks(w, 36);
  const paused = row(w);
  assert.ok(paused.completedMinutes > 0 && paused.completedMinutes < paused.assignedMinutes);
  assert.equal(w.playbooks.inspect("p").repair.paused, "In a meeting");
  const saved = json(saveOf(w));
  const copy = restore(saved, options);
  for (const world of [w, copy]) {
    ticks(world, 12);
    assert.equal(row(world).completedMinutes, paused.completedMinutes);
    assert.ok(row(world).flowMinutes > paused.flowMinutes);
    for (let i = 0; i < 300 && !row(world).revisions; i++) world.step();
    const revised = row(world);
    assert.equal(revised.completedMinutes, 180);
    assert.equal(revised.repaired, 1);
    assert.equal(revised.generated, paused.generated);
    assert.ok(revised.quality > paused.quality && revised.quality < 100);
    assert.deepEqual(revised.defects.filter(b => !b.resolved), paused.defects.slice(1));
    assert.equal(revised.defects.find(b => b.resolved).resolvingRevision, 1);
  }
  assert.deepEqual(row(w), row(copy));
  const p = saved.playbooks.items.find(([id]) => id === "p")[1];
  p.bugs[0].units = -1;
  assert.throws(() => restore(saved, options), /repair finding/);
});

test("a replacement repairer verifies a completed edit without charging the finding twice", () => {
  const options = game({ repair: { ...repairConfig(), repairQuality: 100 }, coverage: coverage(100) }, "replay");
  const w = C.createWorld(data({ runs, pulls: [reworkPull] }), options);
  const b = w.playbooks;
  b.enable(repair, ["ducky"]);
  for (let i = 0; i < 400 && b.currentWork("ducky")?.phase !== "build"; i++) w.step();
  const [before] = b.repairs();
  assert.equal(before.completedMinutes, 180);
  assert.equal(before.revisions, 0);
  const input = C.toState(w.model);
  input.people = input.people.filter(person => person.id !== "ducky");
  w.update(input);
  b.enable(short(repair), ["mona"]);
  for (let i = 0; i < 150 && !b.repairs()[0].revisions; i++) w.step();
  const [after] = b.repairs();
  assert.equal(after.revisions, 1);
  assert.equal(after.completedMinutes, before.completedMinutes);
  assert.equal(after.activeMinutes, before.activeMinutes);
  assert.ok(after.verificationMinutes > before.verificationMinutes);
});

test("an immediate repair checkpoints coding, then restores the same unfinished issue across a save", () => {
  const options = game({ focusMinutes: 12 });
  const w = C.createWorld(data({ issues: [{ id: "i" }], pulls: [{ ...green("p"), review: "changes" }] }), options);
  const fix = short(repair);
  fix.contributes.at(-1).rule.action.policy = "immediate";
  w.playbooks.enable(short(code, 200), ["ducky"]);
  ticks(w, 100);
  const before = w.playbooks.save().jobs[0][1].units;
  w.playbooks.enable(fix, ["ducky"]);
  ticks(w, 65);
  const { cognition, interrupted } = w.playbooks.status("ducky");
  assert.equal(interrupted.target, "i");
  assert.equal(cognition.retained[0].checkpoint, true);
  assert.equal(cognition.cognitiveTask, "p");
  assert.equal(cognition.cognitiveState, "concentrating");
  const copy = restore(json(saveOf(w)), options);
  for (const world of [w, copy]) {
    ticks(world, 100);
    assert.equal(world.playbooks.snapshot().stats.repairs, 1);
    assert.equal(world.playbooks.flow("ducky").cognitiveTask, "i");
    assert.ok(world.playbooks.flow("ducky").recoverySeconds > 0);
    assert.ok(world.playbooks.save().jobs[0][1].units < before);
  }
  assert.deepEqual(json(copy.playbooks.save()), json(w.playbooks.save()));
});

test("review discovery waits for a focused, completed pass and never edits the patch", () => {
  const w = C.createWorld(data({ pulls: [reworkPull] }), game({
    focusMinutes: 30, repair: { ...repairConfig(), thoroughness: 300, toolingPercent: 100 },
    developers: { ducky: { skills: { ui: 100 } } },
  }, "replay"));
  const board = w.playbooks;
  board.enable(short(review, 60), ["ducky"]);
  ticks(w, 80);
  assert.equal(board.currentWork("ducky").phase, "concentrating");
  assert.equal(board.repairs()[0].reviewMinutes, 0);
  ticks(w, 30);
  assert.ok(board.repairs()[0].reviewMinutes > 0);
  assert.deepEqual(board.inspect("p").findings, []);
  for (let i = 0; i < 150 && !board.repairs()[0].reviews; i++) w.step();
  const [row] = board.repairs();
  assert.ok(row.detected > 0 && row.reviews === 1);
  assert.equal(row.initialQuality, row.quality);
  assert.ok(row.observedQuality < row.initialObservedQuality);
  assert.equal(w.merge("p"), false);
});

test("assisted repairs replay through CI and verification; failed attempts consume their full allocation", () => {
  const config = repairConfig("functional");
  config.categories[0].meanMinutes = 20;
  const options = { ...game({ coverage: coverage(100), repair: { ...config, agentQuality: 0 } }, "replay"),
    features: { agents: true, sessions: true } };
  const w = C.createWorld(data({ runs, pulls: [reworkPull] }), options);
  const book = short(repair, 1);
  book.contributes.at(-1).rule.action.policy = "agent";
  w.playbooks.enable(book, ["ducky"]);
  for (let i = 0; i < 90 && !w.playbooks.repairs()[0]?.ciMinutes; i++) w.step();
  const [pending] = w.playbooks.repairs();
  assert.ok(pending.ciMinutes > 0 && pending.ciMinutes < 4);
  assert.equal(pending.completedMinutes, 20);
  assert.equal(pending.revisions, 0);
  assert.equal(pending.repaired, 0);
  const copy = restore(json(saveOf(w)), options);
  for (const world of [w, copy]) {
    world.playbooks.disable(book.id);
    ticks(world, 20);
    const [row] = world.playbooks.repairs(true);
    assert.equal(row.revisions, 1);
    assert.equal(row.humanMinutes, 0);
    assert.equal(row.agentMinutes, 20);
    assert.equal(row.ciMinutes, 8, "branch push and pull-request synchronization are separate runs");
    assert.ok(row.verificationMinutes > 0 && world.playbooks.snapshot().stats.tokenCost > 0);
    assert.equal(row.assignedMinutes, row.completedMinutes);
    assert.equal(row.repaired, 0);
    assert.equal(row.defects[0].attempts, 1);
    assert.equal(row.defects[0].remainingMinutes, 20);
  }
  assert.deepEqual(copy.playbooks.repairs(true), w.playbooks.repairs(true));
});

test("saved repair claims retain known findings and reject hidden assignments", () => {
  const options = game({ coverage: coverage(100), repair: repairConfig() }, "replay");
  const w = C.createWorld(data({ runs, pulls: [reworkPull] }), options);
  w.playbooks.enable(repair, ["ducky"]);
  for (let i = 0; i < 70 && !w.playbooks.repairs()[0]?.assignedMinutes; i++) w.step();
  const saved = json(saveOf(w));
  const copy = restore(saved, options);
  assert.deepEqual(copy.playbooks.inspect("p").findings, w.playbooks.inspect("p").findings);
  assert.ok(copy.playbooks.repairs()[0].assignedMinutes > 0);
  ticks(copy, 80);
  assert.ok(copy.playbooks.repairs()[0].activeMinutes > 0);
  const hidden = saved.playbooks.items.find(([id]) => id === "p")[1].bugs[0];
  hidden.found = null;
  hidden.assigned = false;
  assert.throws(() => restore(saved, options), /repair assignment/);
});

test("blind review lets latent defects escape, charging maintenance once or reducing production reliability", () => {
  for (const category of ["maintainability", "functional"]) {
    const options = game({ repair: { ...repairConfig(category), thoroughness: 0 } }, "replay");
    const w = C.createWorld(data({ pulls: [reworkPull] }), options);
    w.playbooks.enable(short(review), ["ducky"]);
    ticks(w, 150);
    const [row] = w.playbooks.repairs();
    assert.equal(row.state, "merged");
    assert.ok(row.escaped > 0 && row.escaped === row.generated);
    assert.equal(row.detected + row.assignedMinutes + row.completedMinutes, 0);
    assert.equal(row.debtMinutes, category === "functional" ? 0 : row.generated * 180);
    assert.equal(row.reliability < 100, category === "functional");
    assert.equal(w.model.debt.principal, row.debtMinutes);
    assert.equal(restore(json(saveOf(w)), options).model.debt.principal, row.debtMinutes);
  }
});

test("zero exposure never creates work; overdispersed contributions respect the lifetime cap", () => {
  const options = game({ repair: { dispersion: 3, defectDensity: 100 } });
  const pulls = [{ ...reworkPull, size: 10000 }, { ...reworkPull, id: "ideal", health: 100 }, { ...reworkPull, id: "empty", size: 0 }];
  const w = C.createWorld(data({ pulls }), options);
  w.playbooks.enable(review, both);
  ticks(w, 5);
  const counts = () => Object.fromEntries(w.playbooks.repairs().map(p => [p.id, p.generated]));
  assert.deepEqual(counts(), { p: 64, ideal: 0, empty: 0 });
  ticks(w, 40);
  assert.deepEqual(counts(), { p: 64, ideal: 0, empty: 0 });
  assert.throws(() => settings({ repair: { sigma: -1 } }), /sigma/);
});

test("frame size and a reload after incremental reordering do not change the decision trace", () => {
  const run = (step, reload) => {
    const options = { ...game({ meetings: [{ start: 615, minutes: 20 }], focusMinutes: 12 }, "ticks"), step };
    const input = data({ pulls: ["a", "b", "c", "d"].map(id => ({ id, checks: "failure" })),
      issues: Array.from({ length: 8 }, (_, i) => ({ id: `i${i}`, work: { regions: ["shared"] } })) });
    const w = C.createWorld(input, options);
    for (const book of C.playbooks) w.playbooks.enable(book, both);
    input.pulls[0].checks = "success"; w.update(input);
    input.pulls[0].checks = "failure"; w.update(input);
    const city = reload ? restore(json(saveOf(w)), options) : w;
    ticks(city, 100 / step);
    assert.deepEqual(city.errors, []);
    conserved(city.playbooks);
    return city.playbooks.snapshot();
  };
  const normal = run(1 / 60, false);
  assert.ok(normal.stats.calls && normal.stats.reviews);
  assert.deepEqual(run(0.25, true), normal);
});

test("dinner takes a full hour at the cafeteria, shares reports and survives a mid-meal save", () => {
  const options = game(), w = C.createWorld(data({ pulls: [green("p")] }), options);
  w.playbooks.enable(triage, both);
  ticks(w, 540);
  assert.ok(both.every(id => w.npc(id).lot === C.CAFETERIA));
  assert.equal(w.playbooks.status("ducky").paused, "Eating dinner");
  ticks(w, 30);
  const copy = restore(json(saveOf(w)), options);
  for (const town of [w, copy]) {
    ticks(town, 29);
    const board = town.playbooks;
    assert.equal(board.status("mona").morale, 50);
    assert.deepEqual(board.save().reports, []);
    town.step();
    assert.deepEqual(board.snapshot().morale, { ducky: 55, mona: 55 });
    assert.deepEqual(board.save().reports.map(r => r.to), [["ducky", "mona"]]);
    assert.equal(board.snapshot().stats.meetingSeconds, 0);
    ticks(town, 6);
    assert.ok(both.every(id => town.npc(id).lot === C.HALL));
  }
  assert.deepEqual(copy.playbooks.save(), w.playbooks.save());
});

test("losing a dinner companion halfway through the hour prevents a shared meal", () => {
  const w = C.createWorld(data({ pulls: [green("p")] }), game());
  w.playbooks.enable(triage, ["mona"]);
  ticks(w, 570);
  assert.deepEqual(w.playbooks.room().session.present, ["ducky", "mona"]);
  w.update(data({ people: [{ id: "mona", avatar: "mona" }], pulls: [green("p")] }));
  ticks(w, 30);
  assert.equal(w.playbooks.status("mona").morale, 45);
  assert.deepEqual(w.playbooks.save().reports, []);
});

test("eating alone costs morale every day including weekends and creates no knowledge", () => {
  const w = C.createWorld(data({ people: [{ id: "mona", avatar: "mona" }], pulls: [green("p")] }), game());
  w.playbooks.enable(triage, ["mona"]);
  ticks(w, 600 + 6 * 1440);
  assert.equal(w.playbooks.status("mona").morale, 15);
  assert.deepEqual(w.playbooks.save().reports, []);
});

test("briefed residents walk to the meeting room and back within the meeting, resuming interrupted trips", () => {
  assert.equal(C.createWorld(data({ issues: [{ id: "i" }] }), game()).plan.lots.has(C.MEETING_ROOM), false);
  const run = (start, until, reload, close) => {
    const options = game({ meetings: [{ start, minutes: 20 }] }, "meeting");
    let w = C.createWorld(data({ issues: [{ id: "i" }] }), options);
    assert.equal(w.plan.lots.get(C.MEETING_ROOM).kind, "meeting");
    w.playbooks.enable(code, ["ducky"]);
    const lots = [];
    for (let i = 0; i < until; i++) {
      if (reload && i === start - 540 + 8) w = restore(json(saveOf(w)), options);
      if (close && i === start - 540 + 8) w.update(data({ issues: [{ id: "i", state: "closed" }] }));
      w.step();
      lots.push(w.npcs.find(n => n.id === "ducky").lot);
      if (i === start - 540 + 10) assert.deepEqual(w.playbooks.room().session.present, ["ducky"]);
    }
    assert.equal(w.playbooks.room().session, null);
    return { lots, save: json(w.playbooks.save()) };
  };
  const working = run(600, 90, false);
  assert.equal(working.lots[59], "i");
  assert.equal(working.lots[70], C.MEETING_ROOM);
  assert.deepEqual(working.lots.slice(79), Array(11).fill("i"));
  assert.deepEqual(run(600, 90, true), working);
  const trip = run(560, 100, false);
  assert.equal(trip.lots[30], C.MEETING_ROOM);
  assert.equal(trip.lots.indexOf("i"), 79);
  assert.equal(trip.save.jobs[0][1].phase, "edit");
  const cancelled = run(560, 60, false, true);
  assert.equal(cancelled.lots[30], C.MEETING_ROOM);
  assert.equal(cancelled.lots.at(-1), C.HALL);
});

test("current-format autosaves pin playbooks without copying personal lists, and replay mid-walk and autonomous work", async () => {
  const options = { ...game({ meetings: [{ start: 600, minutes: 20 }], sharingPercent: 100 }, "replay"), step: 0.10234 };
  const input = { ...five(), issues: Array.from({ length: 8 }, (_, i) => ({ id: `i${i}` })) };
  const w = C.createWorld(input, options), b = w.playbooks;
  const saves = [];
  const writer = autosave(w, { put(_key, value) { saves.push(json(value)); } }, { timer: { setTimeout: () => 1, clearTimeout() {} } });
  b.enable(short(triage), ["ducky"]); b.enable(delegate, ["mona"]); b.enable(review, both);
  b.enable(repair, both); b.disable(repair.id);
  ticks(w, 2); await writer.flush(); writer.stop();
  const [save] = saves;
  assert.equal(loadOf({ ...save, format: "repotown-city-save/1" }), null);
  assert.equal(w.version, 0);
  assert.ok(save.playbooks.jobs.some(([, j]) => j.phase === "traveling"));
  assert.ok(save.playbooks.jobs.some(([, j]) => j.action === "delegate"));
  assert.ok(!JSON.stringify(save.playbooks).includes('"todo":'));
  const copy = restore(save, options);
  assert.deepEqual(copy.playbooks.entries(), b.entries());
  for (let i = 0; i < 250; i++) { w.advance(options.step * 2); copy.step().step(); }
  assert.deepEqual(json(copy.playbooks.save()), json(b.save()));
  assert.deepEqual(C.toState(copy.model), C.toState(w.model));
  conserved(b);
  const invalid = json(save);
  delete invalid.playbooks.trace.find(event => event.type === "enabled").developers;
  assert.throws(() => restore(invalid, options), /Invalid saved playbook activity/);
  save.playbooks.payroll.reserved++;
  assert.throws(() => restore(save, options), /ledger/);
});

const outside = (simulation = {}) => game({ ...simulation, community: { issuesPerWeek: 20, pullsPerWeek: 20, patienceHours: 24, ...simulation.community } });
const reviewer = { id: "a-rev", avatar: "mona", script: "idle", label: "Reviewer" };
const days = (w, n) => ticks(w, Math.round(n * C.economy.dayLength / w.game.step));

test("resident schedule overlap is exposed without requiring an active playbook", () => {
  const people = [reviewer, { id: "east", avatar: "ducky", script: "idle", label: "East" }];
  const w = C.createWorld(data({ people, issues: [], pulls: [], runs }), game({
    developers: { east: { calendar: { offsetMinutes: 120 } } },
  }));
  assert.equal(w.playbooks.scheduleOverlap(["a-rev", "east"], 0, 86400), 6 * 3600);
  assert.throws(() => w.playbooks.scheduleOverlap(["a-rev", "missing"], 0, 86400), /distinct residents/);
  assert.throws(() => w.playbooks.scheduleOverlap(["a-rev", "a-rev"], 0, 86400), /distinct residents/);
});

test("an outside community files work at all hours and abandons pull requests nobody reviews", () => {
  const w = C.createWorld(data({ people: [reviewer], issues: [], pulls: [], runs }), outside());
  w.playbooks.enable(short(code), [reviewer.id]);
  days(w, 4);
  const c = w.playbooks.community(), pulls = w.model.entities.filter(e => e.kind === "pull" && e.work?.authorId?.startsWith("contributor-"));
  assert.ok(c.arrivals.issue > 0 && c.arrivals.pull > 0);
  assert.ok(pulls.length > 0);
  assert.ok(pulls.every(p => p.state !== "merged"), "only residents' playbooks can merge outside work");
  assert.ok(c.outcomes.abandoned > 0 && c.outcomes.abandoned === c.outcomes.unanswered);
  assert.ok(pulls.filter(p => p.state === "closed").length >= c.outcomes.abandoned);
  const trace = w.playbooks.snapshot().trace;
  assert.ok(trace.some(e => e.type === "abandoned"));
  assert.ok(trace.some(e => e.type === "community" && !onDuty(e.time)), "outside work also arrives off shift");
  assert.equal(c.contributors, c.oneTime + c.returning);
  assert.deepEqual(w.errors, []);
});

test("reviewed outside pull requests merge, and the community replays identically across a save", () => {
  const options = outside({ community: { patienceHours: 336 } });
  const w = C.createWorld(data({ people: [reviewer], issues: [], pulls: [], runs }), options);
  w.playbooks.enable(short(review), [reviewer.id]);
  days(w, 2);
  const copy = restore(json(saveOf(w)), options);
  days(w, 3);
  days(copy, 3);
  const work = w => ({ issues: C.toState(w.model).issues, pulls: C.toState(w.model).pulls });
  assert.deepEqual(work(copy), work(w));
  assert.deepEqual(copy.playbooks.community(), w.playbooks.community());
  const c = w.playbooks.community();
  assert.ok(c.outcomes.merged > 0 && c.firstResponseHours.responded > 0);
  assert.ok(w.model.entities.some(e => e.kind === "pull" && e.state === "merged" && e.work?.authorId?.startsWith("contributor-")));
  assert.deepEqual(w.errors, []);
});

test("configured outside issue intensity follows the UTC week and replays across saves", () => {
  const hours = Array.from({ length: 168 }, (_, hour) => hour % 24 >= 9 && hour % 24 < 17 && hour < 120 ? 1000 : 0);
  const options = outside({ startSecond: 4 * 86400 + 16 * 3600,
    community: { issuesPerWeek: 100, pullsPerWeek: 0, issueHourlyPercent: hours } });
  const w = C.createWorld(data({ people: [reviewer], issues: [], pulls: [], runs }), options);
  w.playbooks.enable(short(code), [reviewer.id]);
  days(w, 2);
  const copy = restore(json(saveOf(w)), options);
  days(w, 3);
  days(copy, 3);
  assert.deepEqual(copy.playbooks.community(), w.playbooks.community());
  const arrivals = w.playbooks.snapshot().trace.filter(e => e.type === "community");
  assert.ok(arrivals.length > 0);
  assert.ok(arrivals.every(e => onDuty(e.time)));
  assert.deepEqual(w.errors, []);
});

test("a town without a community configuration has no outside arrivals", () => {
  const w = C.createWorld(data({ people: [reviewer], issues: [], pulls: [], runs }), game());
  w.playbooks.enable(short(review), [reviewer.id]);
  days(w, 2);
  assert.equal(w.playbooks.community(), null);
  assert.equal(w.model.entities.filter(e => e.kind === "issue" || e.kind === "pull").length, 0);
  assert.throws(() => settings({ community: { pullsPerWeek: -1 } }), /pullsPerWeek/);
});
