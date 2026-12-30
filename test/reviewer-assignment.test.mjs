import assert from "node:assert/strict";
import test from "node:test";
import C from "../public/engine/city.js";
import { saveOf } from "../src/engine/picker.js";
import { decide, describe, eligible, needsRepair, pruneReceipts, recordVerdict, threshold } from "../src/engine/playbooks/board.js";
import { reviewerScores } from "../src/engine/playbooks/decision.js";
import { filtersFor, projectPlaybook, sourcesFor, toManifest } from "../src/engine/playbooks/language.js";
import { definePlaybook, materialize, STARTERS } from "../src/engine/playbooks/manifest.js";
import { developer, settings, WEEK } from "../src/engine/playbooks/settings.js";
import { createReviewLedger, recordReviewEvent, recordReviewRequest, reviewLedgerSnapshot } from "../src/engine/playbooks/review-ledger.js";

const starter = id => structuredClone(STARTERS.find(book => book.id === `town.${id}`));
const person = skill => ({ skills: { ui: skill } });
function fixture(reviewerPolicy, developers = { a: person(20), b: person(90) }) {
  const entities = ["one", "two"].map(id => ({ id, kind: "pull", state: "open", checks: "success", author: "copilot", repo: "" }));
  const model = { name: "sample/review", entities, byId: new Map(entities.map(e => [e.id, e])) };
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
