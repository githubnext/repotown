import assert from "node:assert/strict";
import test from "node:test";
import C from "../public/engine/city.js";
import { saveOf } from "../src/engine/picker.js";
import { assignment } from "../src/engine/playbooks/attention.js";
import { decide, describe, eligible, evaluateReview, needsRepair, pruneReceipts, recordVerdict, repairFacts, reviewReadiness, threshold } from "../src/engine/playbooks/board.js";
import { reviewerScores } from "../src/engine/playbooks/decision.js";
import { filtersFor, projectPlaybook, sourcesFor, toManifest } from "../src/engine/playbooks/language.js";
import { definePlaybook, materialize, sample, STARTERS } from "../src/engine/playbooks/manifest.js";
import { measureReviewQueue, reviewDispatchCut } from "../src/engine/playbooks/review-queue-measurement.js";
import { developer, settings, WEEK } from "../src/engine/playbooks/settings.js";
import {
  accountReviewLedgerInterval,
  classifyReviewQueueBlockers,
  closeReviewRequests,
  createReviewLedger,
  recordReviewEvent,
  recordReviewLifecycle,
  recordReviewRequest,
  reconcileReviewQueue,
  restoreReviewLedger,
  reviewLedgerSnapshot,
  supersedeReviewRequests,
  syncReviewRequestRequirements,
} from "../src/engine/playbooks/review-ledger.js";
import { createArchitecture } from "../src/engine/software/graph.js";

const starter = id => structuredClone(STARTERS.find(book => book.id === `town.${id}`));
const person = skill => ({ skills: { ui: skill } });
/** @param {Record<string, ReturnType<typeof person>>} developers */
function fixture(reviewerPolicy, developers = { a: person(20), b: person(90) }) {
  /** @type {Array<{id: string, kind: string, state: string, checks: string, author: string, repo: string, review?: string}>} */
  const entities = ["one", "two"].map(id => ({ id, kind: "pull", state: "open", checks: "success", author: "copilot", repo: "" }));
  const model = { name: "sample/review", entities, byId: new Map(entities.map(e => [e.id, e])) };
  /** @type {Map<string, {id: string, kind: string, head: string, key: string, episode: number, priority: string,
   * opened: number, domain: string, regions: string[], contributors: string[], reviewers: string[], votes: string[],
   * required: number, humanGoal: number, offerAt: number, conflicts: number, extra: number, bugs: object[],
   * revision?: number, ci?: object, managed?: boolean, H?: unknown}>} */
  const items = new Map(entities.map((e, i) => [e.id, {
    id: e.id, kind: "pull", head: "base", key: JSON.stringify([model.name, e.id, 1, "base"]), episode: 1,
    priority: i ? "ux" : "security", opened: WEEK, domain: "ui", regions: ["left", "right"],
    contributors: [], reviewers: [], votes: [], required: 1, humanGoal: 1, offerAt: null, conflicts: 0, extra: 0, bugs: [],
  }]));
  const roster = () => Object.keys(developers);
  const config = settings({ reviewerPolicy, developers, bonusCoins: 0 });
  const book = starter("review");
  book.contributes[1].rule.model.preferenceOffset = [[0, 99], [1, 1]];
  const active = { ...materialize(definePlaybook(book), model), enabled: true, developers: roster().map(id => ({ id })) };
  return { config, model, items, roster, seed: "synthetic", now: WEEK + 100, receipts: [], payroll: { available: 4 },
    books: new Map([[book.id, active]]), jobs: new Map(), cooldowns: new Map(), minds: new Map(), merges: [], stats: {} };
}
const choices = ctx => decide(ctx, ctx.roster(), () => null);

test("operator review eligibility exposes claim blockers without mutating the board", () => {
  const world = C.createWorld({ ...C.emptyCity("sample/review"), pulls: [
    { id: "p", number: 1, author: "mona", checks: "success" },
  ] }, { seed: 1 });
  assert.throws(() => world.playbooks.reviewEligibility("p", "ducky"), /active playbook board/);
  world.playbooks.enable(starter("review"), ["ducky"]);
  const before = JSON.stringify(world.playbooks.save());
  assert.deepEqual(world.playbooks.reviewEligibility("p", "ducky"), { eligible: true, reason: null });
  assert.deepEqual(world.playbooks.reviewEligibility("p", "mona"), {
    eligible: false, reason: "Contributor cannot review",
  });
  assert.ok(world.playbooks.status("ducky").todo.some(row => row.action === "review" && row.target === "p"));
  assert.throws(() => world.playbooks.reviewEligibility("missing", "ducky"), /known pull request/);
  assert.throws(() => world.playbooks.reviewEligibility("p", "missing"), /active resident/);
  assert.equal(JSON.stringify(world.playbooks.save()), before);
  const saved = structuredClone(saveOf(world));
  const restored = C.createWorld(saved.data, world.game, { lots: saved.lots, playbookState: saved.playbooks });
  assert.deepEqual(restored.playbooks.reviewEligibility("p", "mona"), world.playbooks.reviewEligibility("p", "mona"));
  const draft = C.createWorld({ ...C.emptyCity("sample/draft"), pulls: [
    { id: "p", number: 1, author: "mona", checks: "success", state: "draft" },
  ] });
  draft.playbooks.enable(starter("review"), ["ducky"]);
  assert.deepEqual(draft.playbooks.reviewEligibility("p", "ducky"), {
    eligible: false, reason: "Draft not ready for review",
  });
});

test("review prices use expected work while assignments sample work and add the same architecture effort", () => {
  const ctx = fixture("board", { a: person(20) }), p = ctx.items.get("one");
  ctx.books.get("town.review").rules[0].targets.delete("two");
  ctx.config = settings({ architecture: true, developers: { a: person(20) }, bonusCoins: 0 });
  ctx.architecture = createArchitecture(ctx.config.architecture);
  ctx.payroll.period = 1;
  const rule = ctx.books.get("town.review").rules[0];
  rule.model = { ...rule.model, startDelayMinutes: [[1, 50], [3, 50]], workMinutes: [[10, 50], [30, 50]] };
  Object.assign(p, { revision: 1, lastSize: 100, extra: 17 });
  Object.assign(ctx.model.byId.get("one"), { size: 500 });
  const pick = () => choices(ctx)[0].pick;
  const withoutPlan = pick();
  const jobWithoutPlan = assignment(ctx, withoutPlan);
  Object.assign(p, { architecture: { intended: ["a", "b", "c"], adapted: ["a", "b"], teams: ["x", "y"],
    operations: [], outcomes: [], payments: [] } });
  const withPlan = pick();
  const jobWithPlan = assignment(ctx, withPlan);
  // Two adapted components, two additional intended components, and two teams cost 14 minutes.
  assert.equal(withPlan.expectedMinutes100 - withoutPlan.expectedMinutes100, 1400);
  assert.equal(jobWithPlan.effort - jobWithoutPlan.effort, 14 * 60);
  assert.equal(withPlan.size, 2); // Re-review prices the last revision, not the original size.
  assert.equal(jobWithPlan.effort, (sample(rule.model.workMinutes, ...withPlan.key, withPlan.rule, "work") * 2 + 14) * 60);
  assert.equal(jobWithPlan.left, (sample(rule.model.startDelayMinutes, ...withPlan.key, withPlan.rule, "delay") +
    ctx.config.setupMinutes) * 60);
  assert.equal(jobWithPlan.units, (jobWithPlan.effort + 17) * 100);
  assert.equal(withPlan.expectedMinutes100, (2 + 14 + 60 + ctx.config.setupMinutes + ctx.config.manualMinutes + 20 * 2) * 100);
  assert.deepEqual(pick(), withPlan);
});

test("assignment reads the current review plan rather than a frozen board quote", () => {
  const ctx = fixture("board", { a: person(20) }), p = ctx.items.get("one");
  ctx.books.get("town.review").rules[0].targets.delete("two");
  ctx.payroll.period = 1;
  const withoutPlan = choices(ctx)[0].pick;
  const baseline = assignment(ctx, withoutPlan);
  Object.assign(p, { architecture: { intended: [], adapted: ["a"], teams: ["x"] } });
  const job = assignment(ctx, withoutPlan);
  assert.equal(job.effort - baseline.effort, 5 * 60);
});

test("agent verification overrides sampled review work but retains architecture effort", () => {
  const ctx = fixture("board", { a: person(20) }), p = ctx.items.get("one");
  ctx.books.get("town.review").rules[0].targets.delete("two");
  ctx.config = settings({ architecture: true, aiTrust: { verificationMinutes: 7 }, developers: { a: person(20) }, bonusCoins: 0 });
  ctx.architecture = createArchitecture(ctx.config.architecture);
  ctx.payroll.period = 1;
  const rule = ctx.books.get("town.review").rules[0];
  rule.model = { ...rule.model, startDelayMinutes: [[1, 50], [3, 50]], workMinutes: [[10, 50], [30, 50]] };
  Object.assign(p, { identity: { engine: "copilot" }, architecture: {
    intended: ["a"], adapted: ["a"], teams: ["x"], operations: [], outcomes: [], payments: [],
  } });
  Object.assign(ctx.model.byId.get("one"), { size: 100 });
  const offer = choices(ctx)[0].pick;
  const job = assignment(ctx, offer);
  assert.equal(offer.verificationMinutes, 7);
  assert.equal(offer.expectedMinutes100, (2 + 5 + 60 + ctx.config.setupMinutes + ctx.config.manualMinutes + 7 * 2) * 100);
  assert.equal(job.effort, (7 * 2 + 5) * 60);
  assert.equal(job.left, (sample(rule.model.startDelayMinutes, ...offer.key, offer.rule, "delay") + ctx.config.setupMinutes) * 60);
});

test("review arbitration changes the winner, not pay or utility; losers can bid again", () => {
  const control = fixture("board"), ctx = fixture("expert");
  assert.deepEqual(choices(control).map(c => c.pick.target), ["one", "two"]);
  const picks = choices(ctx).map(c => describe(c.pick));
  assert.deepEqual(picks.map(p => [p.owner, p.target, p.pay]), [["a", "two", 2], ["b", "one", 2]]);
  assert.equal(picks[1].arbitration.E, 45);
  assert.equal(picks[1].arbitration.runnerUp.owner, "a");
  assert.equal(picks[1].arbitration.runnerUp.score, 10);
  assert.equal(picks[0].arbitration.runnerUp, null);
  assert.deepEqual(choices(ctx).map(c => describe(c.pick)), picks);
  ctx.payroll.available = 2;
  const [lost, won] = choices(ctx);
  assert.equal(won.pick.target, "one");
  assert.equal(won.pick.score, picks[1].score);
  assert.equal(lost.pick, null);
  assert.equal(lost.reason, "Not enough payroll");
  assert.deepEqual(lost.todo, []);
  assert.equal(ctx.payroll.available, 2);
  assert.equal(ctx.jobs.size + ctx.cooldowns.size + ctx.minds.size, 0);
});

test("live review cuts deduplicate bids and distinguish eligibility, competition and availability", () => {
  const ctx = fixture("expert"), control = fixture("expert");
  const original = ctx.books.get("town.review");
  ctx.books.set("duplicate", { ...original, rules: [...original.rules, ...original.rules] });
  const cut = reviewDispatchCut(ctx);
  const selected = decide(ctx, ctx.roster(), () => null, { claimsOnly: true, reviewCut: cut });
  const reference = decide(control, control.roster(), () => null, { claimsOnly: true });
  assert.deepEqual(selected.map(c => describe(c.pick)), reference.map(c => describe(c.pick)));
  const rows = cut.result(ctx.roster()).targets;
  assert.deepEqual(rows.map(({ id, eligible, selected, competing, assigned }) =>
    ({ id, eligible, selected, competing, assigned })), [
    { id: "one", eligible: ["a", "b"], selected: ["a", "b"], competing: ["a", "b"], assigned: [] },
    { id: "two", eligible: ["a", "b"], selected: ["a"], competing: [], assigned: [] },
  ]);
  const unavailable = reviewDispatchCut(ctx);
  decide(ctx, ctx.roster(), () => "Off shift", { claimsOnly: true, reviewCut: unavailable });
  assert.deepEqual(unavailable.result(ctx.roster()), { at: ctx.now, participants: ["a", "b"],
    available: [], noParticipantsAvailable: true, targets: [] });
  ctx.payroll.available = 0;
  const blocked = reviewDispatchCut(ctx);
  decide(ctx, ctx.roster(), () => null, { claimsOnly: true, reviewCut: blocked });
  assert.equal(blocked.result(ctx.roster()).noParticipantsAvailable, false);
  for (const row of blocked.result(ctx.roster()).targets) {
    assert.deepEqual(row.eligible, []);
    assert.deepEqual(row.rejected, [{ reviewer: "a", reason: "Not enough payroll" },
      { reviewer: "b", reason: "Not enough payroll" }]);
  }
  const sequential = fixture("board"), boardCut = reviewDispatchCut(sequential);
  decide(sequential, sequential.roster(), () => null, { claimsOnly: true, reviewCut: boardCut });
  assert.deepEqual(boardCut.result(sequential.roster()).targets.map(row => [row.id, row.selected, row.competing]),
    [["one", ["a"], []], ["two", ["b"], []]]);
});

test("operator observes only real claims without changing the saved trajectory", () => {
  const data = { ...C.emptyCity("sample/review"), people: [{ id: "a", avatar: "ducky" }, { id: "b", avatar: "mona" }],
    pulls: [{ id: "p", author: "copilot", health: 100, checks: "success", work: { regions: ["left", "right"] } }] };
  const game = { step: 1 / 72, seed: "dispatch-cut", simulation: { reviewerPolicy: "expert", setupMinutes: 0,
    manualMinutes: 0, meetings: [], focusMinutes: 1, developers: { a: person(15), b: person(95) } } };
  const observed = C.createWorld(data, game), control = C.createWorld(data, game), book = starter("review");
  for (const w of [observed, control]) w.playbooks.enable(book, ["a", "b"]);
  observed.playbooks.observeReviewDispatch(true);
  assert.equal(observed.playbooks.reviewDispatch(), null);
  observed.playbooks.preview(book, ["a", "b"]);
  assert.equal(observed.playbooks.reviewDispatch(), null);
  let captured;
  for (let i = 0; i < 300 && !captured; i++) {
    observed.step(); control.step();
    captured = observed.playbooks.takeReviewDispatches().cuts.find(cut => cut.targets.some(row => row.assigned.length));
  }
  assert.ok(captured);
  const row = captured.targets.find(target => target.id === "p");
  assert.deepEqual(row.eligible, ["a", "b"]);
  assert.deepEqual(row.selected, ["a", "b"]);
  assert.deepEqual(row.competing, ["a", "b"]);
  assert.deepEqual(row.assigned, ["b"]);
  const before = observed.playbooks.reviewDispatch();
  observed.playbooks.status("a");
  observed.playbooks.preview(book, ["a", "b"]);
  assert.deepEqual(observed.playbooks.reviewDispatch(), before);
  for (let i = 0; i < 144; i++) { observed.step(); control.step(); }
  assert.deepEqual({ ...saveOf(observed), saved: null }, { ...saveOf(control), saved: null });
  const saved = structuredClone(saveOf(observed));
  const restored = C.createWorld(saved.data, game, { lots: saved.lots, playbookState: saved.playbooks });
  restored.playbooks.observeReviewDispatch(true);
  assert.equal(restored.playbooks.reviewDispatch(), null);
  observed.playbooks.observeReviewDispatch(false);
  assert.equal(observed.playbooks.reviewDispatch(), null);
});

function observedRound({ pulls = [{ id: "p" }], participants = ["a"], simulation = {} } = {}) {
  const data = { ...C.emptyCity("sample/review"),
    people: [{ id: "a", avatar: "ducky" }, { id: "b", avatar: "mona" }],
    pulls: pulls.map(p => ({ author: "copilot", checks: "success", ...p })) };
  const world = C.createWorld(data, { step: 1 / 72, seed: "dispatch-round", simulation: { setupMinutes: 0,
    manualMinutes: 0, meetings: [], developers: { a: person(80), b: person(80) }, ...simulation } });
  world.playbooks.enable(starter("review"), participants);
  world.playbooks.observeReviewDispatch(true);
  let cuts = [];
  for (let i = 0; i < 300 && !cuts.length; i++) {
    world.step();
    ({ cuts } = world.playbooks.takeReviewDispatches());
  }
  return { world, cuts, cut: cuts[0] };
}
const jobs = world => world.playbooks.save().jobs;

test("a completed round without assignments still reports its cut", () => {
  const { world, cut } = observedRound({ pulls: [{ id: "p", checks: "failure" }] });
  assert.ok(cut);
  assert.deepEqual(cut.available, ["a"]);
  assert.equal(cut.noParticipantsAvailable, false);
  assert.ok(cut.targets.every(t => !t.eligible.length && !t.selected.length && !t.assigned.length));
  assert.equal(jobs(world).length, 0);
});

test("a round whose offers are all rejected reports each rejection", () => {
  const { world, cut } = observedRound({ participants: ["a", "b"], simulation: { weeklyCoins: 0 } });
  assert.ok(cut);
  assert.deepEqual(cut.targets.map(({ id, eligible, assigned, rejected }) => ({ id, eligible, assigned, rejected })), [
    { id: "p", eligible: [], assigned: [], rejected: [{ reviewer: "a", reason: "Not enough payroll" },
      { reviewer: "b", reason: "Not enough payroll" }] },
  ]);
  assert.equal(jobs(world).length, 0);
});

test("a round with multiple choices keeps its assignments after a later no-pick round replaces the latest", () => {
  const { world, cuts, cut } = observedRound({ pulls: [{ id: "p" }, { id: "q" }], participants: ["a", "b"] });
  assert.ok(cut);
  assert.deepEqual(cut.targets.flatMap(t => t.assigned).sort(), ["a", "b"]);
  assert.equal(jobs(world).length, 2);
  assert.equal(cuts.filter(c => c.at === cut.at).length, 1);
  const latest = world.playbooks.reviewDispatch();
  assert.deepEqual(latest, cuts.at(-1));
  assert.ok(latest.at > cut.at);
  assert.ok(latest.targets.every(t => !t.assigned.length));
});

test("the dispatch collector keeps the newest rounds and counts the ones it drops", () => {
  const run = capacity => {
    const world = C.createWorld({ ...C.emptyCity("sample/review"), people: [{ id: "a", avatar: "ducky" }],
      pulls: [{ id: "p", author: "copilot", checks: "success" }] },
    { step: 1 / 72, seed: "dispatch-drop", simulation: { setupMinutes: 0, manualMinutes: 0, meetings: [],
      developers: { a: person(80) } } });
    world.playbooks.enable(starter("review"), ["a"]);
    world.playbooks.observeReviewDispatch(true, { capacity });
    for (let i = 0; i < 300; i++) world.step();
    return world;
  };
  const all = run(1024).playbooks.takeReviewDispatches(), world = run(1);
  assert.equal(all.dropped, 0);
  assert.ok(all.cuts.length > 1);
  assert.deepEqual(world.playbooks.takeReviewDispatches(),
    { capacity: 1, dropped: all.cuts.length - 1, cuts: all.cuts.slice(-1) });
  assert.deepEqual(world.playbooks.takeReviewDispatches(), { capacity: 1, dropped: 0, cuts: [] });
  world.playbooks.observeReviewDispatch(false);
  assert.equal(world.playbooks.takeReviewDispatches(), null);
  assert.throws(() => world.playbooks.observeReviewDispatch(true, { capacity: 0 }), /capacity/);
});

test("a round with no available participants reports that, not a lack of qualified reviewers", () => {
  const away = { skills: { ui: 80 },
    calendar: { absences: [{ start: "1970-01-05T00:00:00Z", end: "2100-01-01T00:00:00Z" }] } };
  const { world, cut } = observedRound({ participants: ["a", "b"], simulation: { developers: { a: away, b: away } } });
  assert.ok(cut);
  assert.deepEqual(cut.participants, ["a", "b"]);
  assert.deepEqual(cut.available, []);
  assert.equal(cut.noParticipantsAvailable, true);
  assert.deepEqual(cut.targets, []);
  assert.deepEqual(world.playbooks.reviewEligibility("p", "a"), { eligible: true, reason: null });
});

test("only the human who finishes earns a receipt, preserved across save and preview", () => {
  const data = { ...C.emptyCity("sample/review"), people: [{ id: "a", avatar: "ducky" }, { id: "b", avatar: "mona" }],
    pulls: [{ id: "p", author: "copilot", health: 100, checks: "success", work: { regions: ["left", "right"] } }] };
  const game = { step: 1 / 72, seed: "receipt-demo", simulation: { reviewerPolicy: "expert", setupMinutes: 0,
    manualMinutes: 0, meetings: [], focusMinutes: 1, developers: { a: person(15), b: person(95) } } };
  const w = C.createWorld(data, game), book = starter("review");
  w.playbooks.enable(book, ["a", "b"]);
  w.step();
  const before = w.playbooks.save();
  w.playbooks.preview(book, ["a", "b"]);
  assert.deepEqual(w.playbooks.save(), before);
  assert.deepEqual(before.receipts, []);
  for (let i = 0; i < 1440; i++) w.step();
  const save = JSON.parse(JSON.stringify(saveOf(w)));
  assert.deepEqual(save.playbooks.receipts.map(r => r.owner), ["b"]);
  const copy = C.createWorld(save.data, game, { lots: save.lots, playbookState: save.playbooks });
  assert.deepEqual(copy.playbooks.save().receipts, save.playbooks.receipts);
});

test("receipt coverage counts paths once across a half-open week, not same-named regions or departed residents", () => {
  const ctx = fixture("balanced"), p = ctx.items.get("one"), now = ctx.now;
  function verdict(at, owner, regions, repo = "", domain = "ui") {
    ctx.now = at;
    ctx.model.byId.get(p.id).repo = repo;
    recordVerdict(ctx, { ...p, head: `revision:${at}`, regions, domain }, owner);
  }
  verdict(now - WEEK - 1, "b", ["right"]);
  verdict(now - WEEK, "a", ["left"]);
  verdict(now - 5, "a", ["left"]);
  verdict(now - 4, "departed", ["left", "right"]);
  verdict(now - 3, "a", ["right"], "sample/other");
  verdict(now - 2, "a", ["right"], "", "api");
  verdict(now, "b", ["right"]);
  assert.equal(ctx.receipts.length, 6);
  assert.deepEqual(ctx.receipts[0].H, [p.key, "revision:100"]);
  assert.deepEqual(ctx.receipts[0].paths, ['["sample/review","ui","left"]']);
  const { arbitration: a } = choices(ctx)[1].pick;
  assert.deepEqual([a.E, a.L, a.B, a.f, a.score], [45, 0, 50, 0, 140]);
  const r = a.runnerUp;
  assert.deepEqual([r.E, r.L, r.B, r.f, r.score], [35, 40, 0, .5, -10]);
  ctx.now++;
  pruneReceipts(ctx);
  assert.equal(ctx.receipts.length, 5);
  assert.equal(choices(ctx)[1].pick.arbitration.f, .5);
});

test("load includes parked work and sessions; equal scores use utility then resident ID", () => {
  const ctx = fixture("load", { b: person(70), a: person(70) });
  assert.equal(choices(ctx).find(c => c.id === "a").pick.target, "one");
  Object.assign(ctx.books.get("town.review").developers[0], { priority: 20 });
  assert.equal(choices(ctx)[0].pick.target, "one");
  ctx.jobs.set("issue:parked", { action: "code", owner: "b", parked: true });
  ctx.jobs.set("issue:delegated", { action: "delegate", owner: "b" });
  const { pick } = choices(ctx)[1];
  assert.equal(pick.target, "one");
  assert.equal(pick.arbitration.runnerUp, null);
  const load = reviewerScores(ctx, "load")(developer(ctx.config, "b"), "one");
  assert.equal(load.j, 2);
  assert.equal(load.score, -40);
  const study = observation => ({ applied: observation.offers.map(() => 0), intervention: 0 });
  assert.throws(() => decide(ctx, ["a"], () => null, { claimsOnly: true, study }), /board reviewer policy/);
});

test("a local broadcast can displace the leading bid but leaves its seat for an unheard bidder", () => {
  const ctx = fixture("expert", { a: { ...person(60), communicationPercent: 100 }, b: person(90), c: person(70) });
  Object.assign(ctx, { canChat: true, actor: id => ({ x: id === "c" ? 10 : 0, z: 0 }) });
  Object.assign(ctx.model.byId.get("one"), { checks: "failure", requireCI: false });
  Object.assign(ctx.items.get("one"), { alert: { episode: 1, since: WEEK } });
  ctx.books.get("town.review").developers.shift();
  ctx.books.set("town.triage", { ...materialize(starter("triage"), ctx.model), enabled: true, developers: [{ id: "a" }] });
  const [alert, nearby, distant] = choices(ctx);
  assert.equal(alert.pick.action, "investigate");
  assert.deepEqual(alert.pick.broadcast.to, ["b"]);
  assert.equal(nearby.pick.target, "two");
  assert.ok(nearby.reasons.some(r => r.target === "one" && r.reason === "Claimed by a"));
  assert.equal(distant.pick.target, "one");
});

test("explanations sample real counts without changing arbitration or clipping rejection totals", () => {
  const ctx = fixture("expert");
  ctx.payroll.available = 2;
  const book = starter("triage");
  book.contributes[1].query = { from: "open", authorKind: "human" };
  const { rules: [blocked] } = materialize(definePlaybook(book), ctx.model);
  const { rules } = ctx.books.get("town.review");
  rules[0].when = { metric: "share", abovePercent: 25 };
  rules[0].counts = [new Set(["one"]), new Set(["one", "two"])];
  for (let i = 0; i < 30; i++) rules.push({ ...blocked, id: `town.triage/check${i}` });
  const before = choices(ctx);
  ctx.config = { ...ctx.config, explain: true };
  const after = choices(ctx);
  assert.deepEqual(after.map(c => c.pick), before.map(c => c.pick));
  assert.ok(before.every(c => c.reasons.every(r => !r.gate)));
  assert.deepEqual(after.map(c => c.rejectedCount), [32, 30]);
  assert.deepEqual(after.map(c => c.reasons.length), [24, 24]);
  assert.deepEqual(after[1].reasons[0].gate, { metric: "risk", numerator: 0, denominator: 2, abovePercent: 25,
    reason: "0% is not above 25% (0/2)" });
  rules.splice(1);
  assert.deepEqual(choices(ctx)[0].reasons[0].gate, { metric: "share", numerator: 1, denominator: 2, abovePercent: 25,
    reason: "Work slot occupied" });
});

test("protection and first-offer deadlines gate reviews without bypassing eligibility or focus", () => {
  const ctx = fixture("expert"), p = ctx.items.get("one"), e = ctx.model.byId.get(p.id), a = developer(ctx.config, "a");
  p.required = 0;
  p.humanGoal = 1;
  p.offerAt = ctx.now + 1;
  assert.match(eligible(ctx, a, p, "review"), /first review offer/);
  ctx.now++;
  assert.equal(eligible(ctx, a, p, "review"), null);
  p.extra = 1;
  assert.equal(needsRepair(p, e), false);
  p.humanGoal = 0;
  assert.equal(needsRepair(p, e), true);
  p.extra = 0;
  assert.equal(eligible(ctx, a, p, "review"), "Approval requirement met");
  p.humanGoal = 1;
  p.contributors.push("b");
  assert.equal(choices(ctx)[0].pick.target, "one");
  ctx.books.get("town.review").rules[0].action = { id: "review", focus: [{ when: "always", do: "defer" }] };
  const [deferred] = choices(ctx);
  assert.equal(deferred.pick, null);
  assert.deepEqual(deferred.deferred.map(r => r.target), ["one", "two"]);
});

test("review evaluation explains the same exclusions as board offers", () => {
  const ctx = fixture("board", { a: person(70) }), p = ctx.items.get("one"), e = ctx.model.byId.get(p.id);
  const a = developer(ctx.config, "a");
  const verify = reason => {
    assert.deepEqual(evaluateReview(ctx, a, p), { eligible: reason == null, reason });
    assert.equal(eligible(ctx, a, p, "review"), reason);
    const [choice] = decide(ctx, ["a"], () => null, { onlyTarget: "one", onlyAction: "review" });
    if (reason) {
      assert.ok(!choice.pick);
      assert.ok(choice.reasons.some(r => r.target === "one" && r.reason === reason));
    } else assert.equal(choice.pick?.target, "one");
  };
  verify(null);
  p.contributors.push("a", "a");
  p.reviewers.push("a", "a");
  verify("Contributor cannot review");
  p.contributors.length = 0;
  verify("Already reviewed this head");
  p.reviewers.length = 0;
  e.state = "draft";
  verify("Draft not ready for review");
  e.state = "open";
  e.review = "changes";
  verify("Changes requested");
  e.review = null;
  p.offerAt = ctx.now + 1;
  verify("Waiting for first review offer");
  ctx.now++;
  verify(null);
});

test("shared queue observations retain reviewer-specific eligibility", () => {
  const ctx = fixture("board"), p = ctx.items.get("one");
  p.managed = true;
  p.H = ["one", 1];
  p.contributors.push("a");
  const row = measureReviewQueue(ctx, { reviewerIds: ["a", "b"] }).rows.find(item => item.id === "one");
  assert.equal(row.assigned, false);
  assert.deepEqual(row.reviewers.a, { eligible: false, reason: "Contributor cannot review" });
  assert.deepEqual(row.reviewers.b, { eligible: true, reason: null });
});

test("review observations distinguish eligibility, occupied work and blocked review without implying dispatchability", () => {
  const ctx = fixture("expert");
  const assigned = ctx.items.get("one");
  assigned.managed = true;
  assigned.H = ["one", 1];
  ctx.jobs.set("pull:one", { action: "review", owner: "b", target: "one", phase: "working" });
  Object.assign(ctx.items.get("two"), { managed: true, H: ["two", 1] });
  ctx.model.byId.get("two").checks = "pending";

  const before = JSON.stringify({ jobs: [...ctx.jobs], payroll: ctx.payroll, receipts: ctx.receipts });
  const observation = measureReviewQueue(ctx, { reviewerIds: ["a", "b"] });
  const claimed = observation.rows.find(row => row.id === "one");
  const blocked = observation.rows.find(row => row.id === "two");

  assert.equal(claimed.reviewRequired, true);
  assert.equal(claimed.assigned, true);
  assert.equal(claimed.active, true);
  assert.equal(claimed.owner, "b");
  assert.deepEqual(claimed.reviewers.a, { eligible: true, reason: null });
  assert.deepEqual(claimed.reviewers.b, { eligible: true, reason: null });
  assert.equal(decide(ctx, ["a"], () => null, { onlyTarget: "one", onlyAction: "review" })[0].pick, null);

  assert.equal(blocked.reviewRequired, true);
  assert.equal(blocked.assigned, false);
  assert.deepEqual(blocked.reviewers.a, { eligible: false, reason: "Waiting for green checks" });
  assert.equal(observation.humanSeats, 2);
  assert.equal(observation.assignedReviewWork, 1);
  assert.equal(observation.activeReviewWork, 1);
  assert.equal(JSON.stringify({ jobs: [...ctx.jobs], payroll: ctx.payroll, receipts: ctx.receipts }), before);
});

test("re-review readiness remains distinct from individual review eligibility", () => {
  const ctx = fixture("board", { a: person(70) }), p = ctx.items.get("one"), e = ctx.model.byId.get(p.id);
  ctx.reports = [];
  const a = developer(ctx.config, "a");
  const verify = (reason, ready) => {
    assert.deepEqual(reviewReadiness(p, e), { ready, reason });
    assert.equal(repairFacts(ctx, a, p).readyForReview, ready);
  };
  p.revision = 0;
  verify("No revision to re-review", false);
  assert.equal(evaluateReview(ctx, a, p).eligible, true);
  p.revision = 1;
  p.contributors.push("a");
  verify(null, true);
  assert.equal(evaluateReview(ctx, a, p).reason, "Contributor cannot review");
  p.ci = {};
  verify("Waiting for CI", false);
  p.ci = null;
  e.review = "changes";
  verify("Changes requested", false);
  e.review = null;
  e.checks = "pending";
  verify("Waiting for green checks", false);
  e.checks = "success";
  p.votes.push("b");
  verify("Approval requirement met", false);
  // Human review may require more or fewer votes than the repository minimum.
  p.humanGoal = 2;
  p.contributors.length = 0;
  verify(null, true);
  assert.equal(evaluateReview(ctx, a, p).eligible, true);
  p.humanGoal = 0;
  verify("Approval requirement met", false);
  p.humanGoal = undefined;
  verify("Approval requirement met", false);
  p.votes.length = 0;
  verify(null, true);
});

test("pull author queries compose through forward references and guard offers with a strict ratio", () => {
  const book = starter("triage"), [open, red, , rule] = book.contributes;
  red.query = { from: "open", authorKind: "agent" };
  rule.rule.when.abovePercent = 50;
  book.contributes.reverse();
  const graph = projectPlaybook(book);
  assert.deepEqual(toManifest(graph), book);
  assert.deepEqual(sourcesFor(graph, graph.byId.get("open")).roots, ["pull"]);
  assert.ok(filtersFor(graph.byId.get("open")).some(t => t.id === "authorKind"));
  const { rules: [offer], update } = materialize(definePlaybook(book), { entities: [] });
  assert.equal(threshold(offer), "No matching items");
  const set = (id, author) => update(id, { id, kind: "pull", author, state: "open" });
  set("p", "mona"); set("q", "copilot");
  assert.match(threshold(offer), /50% is not above/);
  set("p", "claude");
  assert.equal(threshold(offer), null);
  set("q", "");
  assert.deepEqual([...offer.targets.keys()], ["p"]);
  open.query.kind = "issue";
  assert.throws(() => definePlaybook(book), /authorKind/);
});

test("revision-aware review ledger retains per-person events and queue residence", () => {
  const ledger = createReviewLedger();
  const entity = { id: "pr-1", kind: "pull", state: "open", head: "base", repo: "demo/repo", author: "ada" };
  const second = { id: "pr-2", kind: "pull", state: "open", head: "base-2", repo: "demo/repo", author: "bea" };
  const ctx = { now: 100, model: { name: "demo/repo", byId: new Map([[entity.id, entity], [second.id, second]]) } };
  const pull = { id: "pr-1", revision: 2, head: "head-2", author: "ada", required: 2, humanGoal: 2 };
  const request = recordReviewRequest(ledger, ctx, pull, "Waiting for review");
  ctx.now = 160;
  recordReviewEvent(ledger, ctx, pull, "eli", "approved", 900);
  ctx.now = 220;
  recordReviewRequest(ledger, ctx, { id: "pr-2", revision: 0, required: 1, humanGoal: 1 }, "Waiting for review");
  const snapshot = reviewLedgerSnapshot(ledger, ctx.now);
  assert.equal(snapshot.requests.length, 2);
  assert.equal(snapshot.requests[0].revision, 2);
  assert.equal(snapshot.requests[0].head, "head-2");
  assert.equal(snapshot.requests[0].reasons[0], "Waiting for review");
  assert.equal(snapshot.requests[0].firstReviewAt, 160);
  assert.equal(snapshot.requests[0].residenceSeconds, 60);
  assert.equal(snapshot.requests[1].firstReviewAt, null);
  assert.equal(snapshot.requests[1].residenceSeconds, 0);
  assert.equal(snapshot.requests[0].rightCensored, false);
  assert.equal(snapshot.requests[1].rightCensored, true);
  assert.deepEqual(snapshot.events[0], {
    at: 160, pull: "pr-1", revision: 2, head: "head-2", reviewer: "eli", verdict: "approved", effortSeconds: 900,
  });
  assert.equal(snapshot.events[0].reviewer, "eli");
  assert.equal(request.residenceSeconds, 60);
  assert.equal(request.pull, "pr-1");
});

test("review ledger tracks multi-approval obligations, supersession, withdrawal, lifecycle timestamps, bounded compaction and legacy restore", () => {
  const ledger = createReviewLedger({ maxTerminalRequests: 2, maxEvents: 3 });
  const entities = new Map([
    ["pr-1", { id: "pr-1", kind: "pull", state: "open", head: "h0", repo: "demo/repo", author: "ada", checks: "success" }],
    ["pr-2", { id: "pr-2", kind: "pull", state: "open", head: "h0", repo: "demo/repo", author: "bea", checks: "success" }],
    ["pr-3", { id: "pr-3", kind: "pull", state: "open", head: "h0", repo: "demo/repo", author: "cam", checks: "success" }],
    ["pr-4", { id: "pr-4", kind: "pull", state: "open", head: "h0", repo: "demo/repo", author: "dev", checks: "pending", requireCI: true }],
  ]);
  const ctx = {
    now: 100,
    reviewLedger: ledger,
    config: { reviewThreshold: 50, developers: { eli: { skills: { api: 80 } }, fay: { skills: { api: 80 } } }, reviewCoins: 10 },
    payroll: { available: 100 },
    roster: () => ["eli", "fay"],
    jobs: new Map(),
    minds: new Map(),
    model: { name: "demo/repo", byId: entities },
  };

  // Multi-approval request (2 seats): distinct lifecycle timestamps, interruption, resumption, and revision supersession.
  const pr1r0 = { id: "pr-1", revision: 0, head: "h0", author: "ada", domain: "api", contributors: ["ada"], reviewers: [], votes: [], required: 2, humanGoal: 2 };
  ctx.items = new Map([["pr-1", pr1r0]]);
  recordReviewRequest(ledger, ctx, pr1r0);
  ctx.now = 110;
  recordReviewLifecycle(ledger, ctx, pr1r0, "eligibleCandidate");
  ctx.now = 115;
  recordReviewLifecycle(ledger, ctx, pr1r0, "offer");
  ctx.now = 120;
  const revJob = { action: "review", owner: "eli", target: "pr-1", head: "h0", phase: "preparing", left: 10, parked: false };
  ctx.jobs.set("pull:pr-1", revJob);
  recordReviewLifecycle(ledger, ctx, pr1r0, "assigned");
  accountReviewLedgerInterval(ctx, [revJob], 10);
  ctx.now = 130;
  revJob.phase = "working";
  revJob.left = 0;
  revJob.task = "t1";
  ctx.minds.set("eli", { state: "inFlow", task: "t1", level: 1, threshold: 0.5 });
  accountReviewLedgerInterval(ctx, [revJob], 20);
  ctx.now = 150;
  revJob.parked = true;
  recordReviewLifecycle(ledger, ctx, pr1r0, "interrupted");
  accountReviewLedgerInterval(ctx, [], 15);
  ctx.now = 165;
  revJob.parked = false;
  recordReviewLifecycle(ledger, ctx, pr1r0, "resumed");
  accountReviewLedgerInterval(ctx, [revJob], 25);
  ctx.now = 190;
  ctx.jobs.delete("pull:pr-1");

  // First approval satisfies seat 1; duplicate approval by same reviewer does not satisfy seat 2.
  recordReviewEvent(ledger, ctx, pr1r0, "eli", "approved", 45);
  recordReviewEvent(ledger, ctx, pr1r0, "eli", "approved", 10);
  let snap = reviewLedgerSnapshot(ledger, ctx.now);
  assert.equal(snap.requests[0].satisfiedSeats, 1);
  assert.equal(snap.requests[0].status, "open");
  assert.equal(snap.requests[0].lifecycle.assignedAt, 120);
  assert.equal(snap.requests[0].lifecycle.inspectionStartedAt, 130);
  assert.equal(snap.requests[0].lifecycle.interruptedAt, 150);
  assert.equal(snap.requests[0].lifecycle.resumedAt, 165);
  assert.equal(snap.requests[0].lifecycle.firstVerdictAt, 190);
  assert.equal(snap.requests[0].lifecycle.quorumReachedAt, null);
  assert.equal(snap.requests[0].activeInspectionSeconds, 45);
  assert.equal(snap.requests[0].serviceOccupationSeconds, 55);
  assert.equal(snap.requests[0].waitingSeconds, 15);

  // Supersede r0 before quorum: seat 1 is invalidated, seat 2 is superseded, residence stops growing.
  ctx.now = 210;
  supersedeReviewRequests(ledger, ctx, "pr-1");
  const pr1r1 = { ...pr1r0, revision: 1, head: "h1" };
  entities.get("pr-1").head = "h1";
  ctx.items.set("pr-1", pr1r1);
  recordReviewRequest(ledger, ctx, pr1r1);

  // Historical verdict on r0 cannot satisfy r1; two distinct reviewers complete r1 quorum.
  ctx.now = 240;
  recordReviewEvent(ledger, ctx, pr1r0, "fay", "approved", 30);
  assert.equal(reviewLedgerSnapshot(ledger, ctx.now).requests.find(r => r.head === "h1").satisfiedSeats, 0);
  recordReviewEvent(ledger, ctx, pr1r1, "eli", "approved", 60);
  ctx.now = 260;
  recordReviewEvent(ledger, ctx, pr1r1, "fay", "approved", 75);

  // Withdraw pr-2 before verdict; complete pr-3 to trigger bounded terminal request & event compaction; leave pr-4 right-censored.
  const pr2 = { id: "pr-2", revision: 0, head: "h0", author: "bea", domain: "api", contributors: ["bea"], reviewers: [], votes: [], required: 1, humanGoal: 1 };
  ctx.items.set("pr-2", pr2);
  recordReviewRequest(ledger, ctx, pr2);
  ctx.now = 280;
  closeReviewRequests(ledger, ctx, "pr-2", { withdrawn: true });

  const pr3 = { id: "pr-3", revision: 0, head: "h0", author: "cam", domain: "api", contributors: ["cam"], reviewers: [], votes: [], required: 1, humanGoal: 1 };
  ctx.items.set("pr-3", pr3);
  recordReviewRequest(ledger, ctx, pr3);
  ctx.now = 300;
  recordReviewEvent(ledger, ctx, pr3, "eli", "approved", 50);

  const pr4 = { id: "pr-4", revision: 0, head: "h0", author: "dev", domain: "ui", contributors: ["dev"], reviewers: [], votes: [], ci: { due: 400 }, required: 1, humanGoal: 1 };
  ctx.items.set("pr-4", pr4);
  const blockers = classifyReviewQueueBlockers(ctx, pr4);
  assert.ok(blockers.includes("ci-prerequisites"));
  recordReviewRequest(ledger, ctx, pr4);
  ctx.now = 350;
  accountReviewLedgerInterval(ctx, [], 50);

  const rec = reconcileReviewQueue(ledger);
  assert.equal(rec.pulls.residual, 0);
  assert.equal(rec.revisions.residual, 0);
  assert.equal(rec.obligations.residual, 0);
  assert.equal(rec.unattributedObligations, 0);
  assert.equal(rec.obligations.invalidated, 1);
  assert.equal(rec.obligations.superseded, 1);
  assert.equal(rec.obligations.withdrawn, 1);
  assert.equal(rec.obligations.end, 1);

  snap = reviewLedgerSnapshot(ledger, 350);
  assert.ok(snap.events.length <= 3, "bounded event retention");
  assert.ok(snap.archived.events > 0);
  const censored = snap.requests.find(r => r.pull === "pr-4");
  assert.equal(censored.rightCensored, true);
  assert.equal(censored.residenceSeconds, 50);
  assert.equal(censored.blockerSeconds["ci-prerequisites"], 50);

  // Round-trip save/restore of extended ledger preserves exact reconciliation.
  const restored = restoreReviewLedger(JSON.parse(JSON.stringify(ledger)));
  assert.deepEqual(reconcileReviewQueue(restored), rec);

  // Historical #604 save without obligations/lifecycle loads without inferring unobserved timestamps.
  const legacySave = {
    requests: [{
      key: JSON.stringify(["pr-legacy", 0, "h0"]),
      pull: "pr-legacy",
      revision: 0,
      head: "h0",
      requestedAt: 10,
      author: "ada",
      repo: "demo/repo",
      required: 1,
      approvalSeats: 1,
      reasons: ["Waiting for CI"],
      residenceSeconds: 0,
      firstReviewAt: null,
    }],
    events: [],
  };
  const fromLegacy = restoreReviewLedger(legacySave);
  const legacySnap = reviewLedgerSnapshot(fromLegacy, 70);
  assert.equal(legacySnap.requests[0].lifecycle.assignedAt, null);
  assert.equal(legacySnap.requests[0].lifecycle.inspectionStartedAt, null);
  assert.equal(legacySnap.requests[0].residenceSeconds, 60);
  assert.equal(legacySnap.reconciliation.obligations.residual, 0);

  // Multi-revision #604 save migration: r0 approved + r1 open keeps pull open on r1;
  // r0 unapproved + r1 open supersedes r0 rather than leaving two open revisions.
  const multiRevLegacy = restoreReviewLedger({
    requests: [
      { key: '["pr-a",0,"h0"]', pull: "pr-a", revision: 0, head: "h0", requestedAt: 10, approvalSeats: 1, reasons: [], residenceSeconds: 5, firstReviewAt: 15 },
      { key: '["pr-a",1,"h1"]', pull: "pr-a", revision: 1, head: "h1", requestedAt: 20, approvalSeats: 1, reasons: [], residenceSeconds: 0, firstReviewAt: null },
      { key: '["pr-b",0,"h0"]', pull: "pr-b", revision: 0, head: "h0", requestedAt: 10, approvalSeats: 1, reasons: [], residenceSeconds: 0, firstReviewAt: null },
      { key: '["pr-b",1,"h1"]', pull: "pr-b", revision: 1, head: "h1", requestedAt: 25, approvalSeats: 1, reasons: [], residenceSeconds: 0, firstReviewAt: null },
    ],
    events: [
      { at: 15, pull: "pr-a", revision: 0, head: "h0", reviewer: "eli", verdict: "approved", effortSeconds: 60 },
    ],
  });
  const multiRec = reconcileReviewQueue(multiRevLegacy);
  assert.equal(multiRec.pulls.end, 2, "both pr-a and pr-b remain open on r1");
  assert.equal(multiRec.revisions.end, 2, "only r1 of each PR is open");
  assert.equal(multiRec.obligations.end, 2);
  assert.equal(multiRec.pulls.residual, 0);
  assert.equal(multiRec.revisions.residual, 0);
  assert.equal(multiRec.obligations.residual, 0);
  assert.equal(multiRec.obligations.invalidated, 1);
  assert.equal(multiRec.obligations.superseded, 1);

  // Reopen with incremented episode, dynamic humanGoal sync (1 -> 2 -> 0), excluded-candidate non-blocking,
  // stale historical verdict after compaction, and bounded pulls map.
  const dynLedger = createReviewLedger({ maxTerminalRequests: 2, maxEvents: 4 });
  const dynEntities = new Map([["pr-x", { id: "pr-x", kind: "pull", state: "open", head: "h0", author: "ada", checks: "success" }]]);
  const dynCtx = {
    now: 36000,
    reviewLedger: dynLedger,
    config: { reviewThreshold: 50, developers: { ada: { skills: { api: 80 } }, eli: { skills: { api: 80 } }, fay: { skills: { api: 80 } } }, reviewCoins: 10 },
    payroll: { available: 100 },
    roster: () => ["ada", "eli", "fay"],
    jobs: new Map(),
    minds: new Map(),
    items: new Map(),
    model: { name: "demo/repo", byId: dynEntities },
  };
  const prX = { id: "pr-x", episode: 1, revision: 0, head: "h0", author: "ada", domain: "api", contributors: ["ada"], reviewers: [], votes: [], required: 1, humanGoal: 1 };
  dynCtx.items.set("pr-x", prX);
  // Ada is excluded, but Eli and Fay are eligible & available -> primary blocker is dispatch-delay, NOT contributor-exclusion!
  assert.deepEqual(classifyReviewQueueBlockers(dynCtx, prX), ["dispatch-delay"]);

  recordReviewRequest(dynLedger, dynCtx, prX);
  // Increase humanGoal 1 -> 2, then satisfy 1 seat, then reduce 2 -> 1 (completing quorum!), then close & reopen at episode 2!
  prX.humanGoal = 2;
  syncReviewRequestRequirements(dynLedger, dynCtx, prX);
  assert.equal(reconcileReviewQueue(dynLedger).obligations.end, 2);
  recordReviewEvent(dynLedger, dynCtx, prX, "eli", "approved", 60);
  assert.equal(reconcileReviewQueue(dynLedger).obligations.end, 1);
  prX.humanGoal = 1;
  syncReviewRequestRequirements(dynLedger, dynCtx, prX);
  assert.equal(reconcileReviewQueue(dynLedger).obligations.end, 0);
  assert.equal(reconcileReviewQueue(dynLedger).pulls.end, 0);

  closeReviewRequests(dynLedger, dynCtx, "pr-x", { withdrawn: true });
  const prXReopened = { ...prX, episode: 2, votes: [], humanGoal: 2 };
  dynCtx.items.set("pr-x", prXReopened);
  recordReviewRequest(dynLedger, dynCtx, prXReopened);
  assert.equal(reconcileReviewQueue(dynLedger).obligations.end, 2, "reopened episode creates fresh obligations");

  // Complete 15 distinct PRs to verify bounded `ledger.pulls` compaction and stale historical event safety.
  for (let i = 0; i < 15; i++) {
    const id = `pr-bulk-${i}`;
    dynEntities.set(id, { id, kind: "pull", state: "open", head: "h0", author: "ada", checks: "success" });
    const item = { id, episode: 1, revision: 0, head: "h0", author: "ada", domain: "api", contributors: ["ada"], reviewers: [], votes: [], required: 1, humanGoal: 1 };
    recordReviewRequest(dynLedger, dynCtx, item);
    recordReviewEvent(dynLedger, dynCtx, item, "eli", "approved", 30);
  }
  assert.ok(Object.keys(dynLedger.pulls).length <= 8, "terminal pull records are bounded by compaction");
  // Recording a stale historical verdict on episode 1 of pr-x must NOT complete episode 2!
  recordReviewEvent(dynLedger, dynCtx, { ...prX, episode: 1 }, "fay", "approved", 20);
  assert.equal(reconcileReviewQueue(dynLedger).obligations.end, 2, "stale historical verdict cannot complete current episode");
  assert.equal(reconcileReviewQueue(dynLedger).obligations.residual, 0);

  // Counterfactual baseline `decide(..., { claimsOnly: true })` without `recordLifecycle: true`
  // must never write `firstEligibleCandidateAt` or `firstOfferAt` on open requests.
  const cfWorld = C.createWorld({
    ...C.emptyCity("sample/cf-baseline-purity"),
    people: [
      { id: "ada", avatar: "mona", script: "idle" },
      { id: "eli", avatar: "ducky", script: "idle" },
    ],
    pulls: [{ id: "pr-cf", author: "mona", checks: "success", work: { domain: "api", authorId: "ada", head: "h0", regions: ["r1"] } }],
  }, { step: 1 / 72, seed: "cf-purity", simulation: { requiredReviewers: 1, meetings: [] } });
  const declineBook = structuredClone(C.playbooks.find(b => b.id === "town.review"));
  // Set minimumScore impossibly high so enrollment occurs on step, then inspect/reviewEligibility run decide without offering.
  cfWorld.playbooks.enable(declineBook, [{ id: "eli", priority: 1 }]);
  cfWorld.playbooks.inspect("pr-cf");
  cfWorld.playbooks.reviewEligibility("pr-cf", "eli");
  assert.equal(cfWorld.playbooks.snapshot().reviewLedger.requests.length, 0);

  // Dynamic quorum transitions: 3 -> 2 (completes despite withdrawn seat), 3 -> 1 -> 2 (no phantom seat),
  // 1 -> 0 -> 1 (reopens withdrawn request), and cross-PR lastBlockers isolation.
  const qLedger = createReviewLedger();
  const qEntities = new Map([
    ["pr-q1", { id: "pr-q1", kind: "pull", state: "open", head: "h0", author: "ada", checks: "success" }],
    ["pr-q2", { id: "pr-q2", kind: "pull", state: "open", head: "h0", author: "ada", checks: "success" }],
  ]);
  const qCtx = {
    now: 40000,
    reviewLedger: qLedger,
    humanAccounting: { lastBlockers: { eli: "Waiting for green checks" } },
    config: { reviewThreshold: 50, developers: { eli: { skills: { api: 80 } }, fay: { skills: { api: 80 } }, gus: { skills: { api: 80 } } }, reviewCoins: 10 },
    payroll: { available: 100 },
    roster: () => ["eli", "fay", "gus"],
    jobs: new Map(),
    minds: new Map(),
    items: new Map(),
    model: { name: "demo/repo", byId: qEntities },
  };
  const prQ1 = { id: "pr-q1", episode: 1, revision: 0, head: "h0", author: "ada", domain: "api", contributors: ["ada"], reviewers: [], votes: [], required: 3, humanGoal: 3 };
  qCtx.items.set("pr-q1", prQ1);
  // Unrelated target-specific lastBlocker ("Waiting for green checks") on eli must NOT leak onto green pr-q1!
  assert.equal(classifyReviewQueueBlockers(qCtx, prQ1).includes("ci-prerequisites"), false);

  recordReviewRequest(qLedger, qCtx, prQ1);
  recordReviewEvent(qLedger, qCtx, prQ1, "eli", "approved", 30);
  // Lower 3 -> 2, then second approval must complete request & pull!
  prQ1.humanGoal = 2;
  syncReviewRequestRequirements(qLedger, qCtx, prQ1);
  recordReviewEvent(qLedger, qCtx, prQ1, "fay", "approved", 30);
  assert.equal(reconcileReviewQueue(qLedger).revisions.end, 0);
  assert.equal(reconcileReviewQueue(qLedger).pulls.end, 0);
  // Lower 2 -> 1 -> 2 after 2 approvals: must stay completed with 0 open obligations!
  prQ1.humanGoal = 1;
  syncReviewRequestRequirements(qLedger, qCtx, prQ1);
  prQ1.humanGoal = 2;
  syncReviewRequestRequirements(qLedger, qCtx, prQ1);
  assert.equal(reconcileReviewQueue(qLedger).obligations.end, 0);
  assert.equal(reconcileReviewQueue(qLedger).pulls.end, 0);

  // 1 -> 0 -> 1 reopens withdrawn request cleanly.
  const prQ2 = { id: "pr-q2", episode: 1, revision: 0, head: "h0", author: "ada", domain: "api", contributors: ["ada"], reviewers: [], votes: [], required: 1, humanGoal: 1 };
  qCtx.items.set("pr-q2", prQ2);
  recordReviewRequest(qLedger, qCtx, prQ2);
  prQ2.humanGoal = 0;
  syncReviewRequestRequirements(qLedger, qCtx, prQ2);
  assert.equal(reconcileReviewQueue(qLedger).obligations.end, 0);
  prQ2.humanGoal = 1;
  syncReviewRequestRequirements(qLedger, qCtx, prQ2);
  assert.equal(reconcileReviewQueue(qLedger).obligations.end, 1);
  assert.equal(reconcileReviewQueue(qLedger).pulls.residual, 0);
  assert.equal(reconcileReviewQueue(qLedger).revisions.residual, 0);
  assert.equal(reconcileReviewQueue(qLedger).obligations.residual, 0);
});

test("only code and delegate can request a review route, never change quorum", () => {
  for (const action of ["code", "delegate"]) {
    const book = starter(action), offer = book.contributes[1].rule.action;
    for (const route of ["human", "bot", "mixed", "none"]) {
      offer.reviewRoute = route;
      assert.deepEqual(toManifest(projectPlaybook(book)), book);
    }
    offer.reviewRoute = "approve";
    assert.throws(() => definePlaybook(book), /reviewRoute/);
    offer.reviewRoute = "bot";
    offer.requiredReviewers = 0;
    assert.throws(() => definePlaybook(book), /requiredReviewers/);
  }
  const review = starter("review");
  review.contributes[1].rule.action.reviewRoute = "human";
  assert.throws(() => definePlaybook(review), /reviewRoute/);
});
