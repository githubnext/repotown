import assert from "node:assert/strict";
import test from "node:test";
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
