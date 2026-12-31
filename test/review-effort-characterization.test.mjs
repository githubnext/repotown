import assert from "node:assert/strict";
import test from "node:test";
import { observeReviewerService } from "../src/engine/convergence-service.js";
import town from "../src/engine/index.js";
import { assignment } from "../src/engine/playbooks/attention.js";
import { decide } from "../src/engine/playbooks/board.js";
import { definePlaybook, materialize, sample, STARTERS } from "../src/engine/playbooks/manifest.js";
import { settings, WEEK } from "../src/engine/playbooks/settings.js";

function fixture(aiTrust, identity) {
  const entity = { id: "p", kind: "pull", state: "open", checks: "success", author: "copilot", repo: "", size: 500 };
  const model = { name: "sample/review", entities: [entity], byId: new Map([[entity.id, entity]]) };
  const item = { id: "p", kind: "pull", head: "base", key: "pull-key", episode: 1, priority: "ux", opened: WEEK,
    domain: "ui", regions: ["left"], contributors: [], reviewers: [], votes: [], required: 1, humanGoal: 1,
    offerAt: null, conflicts: 0, extra: 0, bugs: [], revision: 1, lastSize: 100, ...(identity && { identity }) };
  const developers = { a: { skills: { ui: 20 } } };
  const config = settings({ developers, bonusCoins: 0, ...(aiTrust && { aiTrust }) });
  const book = structuredClone(STARTERS.find(b => b.id === "town.review"));
  const active = { ...materialize(definePlaybook(book), model), enabled: true, developers: [{ id: "a" }] };
  active.rules[0].model = { ...active.rules[0].model, startDelayMinutes: [[1, 50], [3, 50]],
    workMinutes: [[10, 50], [30, 50]] };
  return { config, model, items: new Map([["p", item]]), roster: () => ["a"], seed: "synthetic", now: WEEK + 100,
    receipts: [], payroll: { available: 4, period: 1 }, books: new Map([[book.id, active]]), jobs: new Map(),
    cooldowns: new Map(), minds: new Map(), merges: [], stats: {} };
}

const offerFor = ctx => decide(ctx, ctx.roster(), () => null)[0].pick;

test("verification budget requires trust configuration and engine identity, including in M0", () => {
  /** @type {Array<[object | undefined, { engine: string } | undefined, number | undefined]>} */
  const cases = [
    [undefined, { engine: "copilot" }, undefined],
    [{ verificationMinutes: 7 }, undefined, undefined],
    [{ verificationMinutes: 7, model: "M0" }, { engine: "copilot" }, 7],
    [{ reviewEffort: "legacy", verificationMinutes: 7 }, undefined, undefined],
    [{ reviewEffort: "legacy", verificationMinutes: 7 }, { engine: "copilot" }, 7],
  ];
  for (const [trust, identity, verification] of cases) {
    const ctx = fixture(trust, identity), offer = offerFor(ctx), job = assignment(ctx, offer);
    const work = verification ?? sample(offer.model.workMinutes, ...offer.key, offer.rule, "work");
    assert.equal(offer.verificationMinutes, verification);
    assert.equal(offer.size, 2);
    assert.equal(offer.expectedMinutes100, (2 + 60 + ctx.config.setupMinutes + ctx.config.manualMinutes +
      (verification ?? 20) * 2) * 100);
    assert.equal(job.effort, work * 2 * 60);
    assert.equal(job.left, (sample(offer.model.startDelayMinutes, ...offer.key, offer.rule, "delay") +
      ctx.config.setupMinutes) * 60);
  }
});

test("assignment retains the quoted verification budget but reads current architecture and conflict work", () => {
  const ctx = fixture({ verificationMinutes: 7 }, { engine: "copilot" });
  const item = ctx.items.get("p");
  item.conflicts = 1;
  const offer = offerFor(ctx);
  assert.equal(offer.expectedMinutes100, (2 + 60 + ctx.config.setupMinutes + ctx.config.manualMinutes + 7 * 2 + 432) * 100);
  ctx.config = { ...ctx.config, aiTrust: { ...ctx.config.aiTrust, verificationMinutes: 90 } };
  item.identity = undefined;
  Object.assign(item, { architecture: { intended: ["a"], adapted: ["a"], teams: ["x"] } });
  item.extra = 17;
  const job = assignment(ctx, offer);
  assert.equal(job.effort, (7 * 2 + 5) * 60);
  assert.equal(job.units, (job.effort + 17) * 100);
  assert.equal(job.after, ctx.config.manualMinutes * 60);
});

test("fixed review quotes apply to both origins and are observable without changing saved state", () => {
  function run(author, quotation) {
    const world = town.createWorld({ ...town.emptyCity("sample/review"), people: [{ id: "eli", avatar: "mona", script: "idle" }],
      pulls: [{ id: "p", author, checks: "success", size: 100, work: { domain: "api" } }] },
    { seed: "17", step: .25, simulation: { agentReviewRoute: "human", requiredReviewers: 1, meetings: [],
      developers: { eli: { skills: { api: 100 } } }, aiTrust: { reviewEffort: "fixed", verificationMinutes: 7 } } },
    { scientific: true });
    world.playbooks.enable(town.playbooks.find(b => b.id === "town.review"), ["eli"]);
    const finish = observeReviewerService(world, ["eli"], { eli: "North" }, { quotation });
    world.step();
    const { humanAccounting, reviewLedger } = world.playbooks.snapshot();
    const [attempt] = finish(humanAccounting, reviewLedger).attempts;
    return { attempt, saved: world.playbooks.save() };
  }
  for (const author of ["You", "copilot"]) {
    const { attempt, saved } = run(author, true), control = run(author, false);
    assert.deepEqual(saved, control.saved);
    const { quotation, ...rest } = attempt;
    assert.deepEqual(rest, control.attempt);
    assert.ok([120, 180, 420].includes(quotation.baseMinutes));
    assert.deepEqual(quotation, { policy: "fixed", baseMinutes: quotation.baseMinutes, size: 2,
      architectureMinutes: 0, overrideMinutes: 7, minutes: 14 });
    assert.equal(attempt.demandSeconds, 14 * 60);
  }
});

test("matched review draws follow issue and revision rather than origin, head or reviewer", () => {
  function effort(seed, agent, revision, issue = "day0-1") {
    const ctx = fixture({ reviewEffort: "matched" }, agent ? { engine: "copilot" } : { human: "b" });
    ctx.seed = seed;
    const item = ctx.items.get("p");
    Object.assign(ctx.model.byId.get("p"), { closes: issue });
    Object.assign(item, { head: agent ? "git:1" : "git:7", revision });
    if (agent) {
      ctx.books.get("town.review").developers = [{ id: "c" }];
      ctx.roster = () => ["c"];
    }
    const offer = offerFor(ctx);
    assert.equal(offer.expectedMinutes100, (2 + 60 + ctx.config.setupMinutes + ctx.config.manualMinutes + 20 * 2) * 100);
    return assignment(ctx, offer).effort;
  }
  const seeds = Array.from({ length: 16 }, (_, i) => String(i));
  const draws = seeds.map(seed => effort(seed, false, 1));
  assert.deepEqual(draws, seeds.map(seed => effort(seed, true, 1)));
  assert.notDeepEqual(draws, seeds.map(seed => effort(seed, false, 2)));
  assert.notDeepEqual(draws, seeds.map(seed => effort(seed, false, 1, "day0-2")));
  assert.deepEqual(new Set(draws), new Set([10 * 2 * 60, 30 * 2 * 60]));
});

test("risk-based review uses visible signals, not origin or latent defects, for price and assignment", () => {
  for (const identity of [{ human: "b" }, { engine: "copilot" }]) {
    const ctx = fixture({ reviewEffort: "risk-based", verificationMinutes: 7 }, identity);
    const item = ctx.items.get("p");
    for (const signal of [{}, { priority: "security" }, { conflicts: 1 }, { revision: 1 }]) {
      Object.assign(item, { priority: "ux", conflicts: 0, revision: 0, quality: 100, bugs: [] }, signal);
      const offer = offerFor(ctx);
      Object.assign(item, { quality: 0, bugs: [{ blocking: true }] });
      const latent = offerFor(ctx);
      const work = (Object.keys(signal).length ? 14 : 7) * (item.revision ? 2 : 4);
      assert.equal(offer.expectedMinutes100, (2 + 60 + ctx.config.setupMinutes + ctx.config.manualMinutes +
        432 * item.conflicts + work) * 100);
      assert.equal(latent.expectedMinutes100, offer.expectedMinutes100);
      assert.equal(assignment(ctx, latent).effort, work * 60);
    }
  }
});
