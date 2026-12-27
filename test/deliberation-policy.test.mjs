import assert from "node:assert/strict";
import { test } from "node:test";
import { localDecisions } from "../src/engine/net/cognition-providers.js";
import { createCognition } from "../src/engine/playbooks/cognition.js";
import { advanceDiscussion, communicate, createDiscussion, discussionView } from "../src/engine/playbooks/deliberation.js";
import { runDiscussionRules, validateDiscussionRules } from "../src/engine/playbooks/deliberation-policy.js";

const base = { book: "town.code", actor: "ada", claim: "compatible" };
const question = { ...base, kind: "clarification", when: { maxConfidence: .3 } };
const gated = { ...question, when: { ...question.when, decision: "npc.clarify" } };
const decisionIds = ["npc.clarify"];

function context(rules) {
  validateDiscussionRules(rules);
  const deliberation = {
    id: "migration", target: "work", objective: "Keep clients working",
    actors: [{ id: "ada", role: "Developer", priors: { compatible: .8 } },
      { id: "bea", role: "Reviewer", priors: { compatible: .17 } }, { id: "cam", role: "Manager" }],
    claims: [{ id: "compatible", text: "Old clients work", kind: "fact", truth: false }], rules,
  };
  const book = { enabled: true, developers: [{ id: "ada" }], rules: [] };
  return { now: 0, model: { host: false, byId: new Map() }, items: new Map(), books: new Map([["town.code", book]]),
    config: { deliberation }, discussion: createDiscussion(deliberation, 23), roster: () => ["ada", "bea", "cam"] };
}

test("discussion gates are opt-in, require an active assignee and send one paid request without asserting a belief", () => {
  for (const row of [{ ...base, kind: "commitment" }, { ...question, position: .3 },
    { ...question, when: { truth: false } }, { ...question, when: { decision: "npc.verify" } },
    { ...question, when: { minStrength: .7, maxStrength: .2 } }])
    assert.throws(() => validateDiscussionRules([row]), /deliberation/);
  const ctx = context([Object.freeze(question)]);
  const book = ctx.books.get(base.book);
  book.enabled = false;
  assert.equal(runDiscussionRules(ctx, null), false);
  book.enabled = true;
  book.developers[0].id = "bea";
  assert.equal(runDiscussionRules(ctx, null), false);
  book.developers[0].id = "ada";
  ctx.discussion.absent.push("ada");
  assert.equal(runDiscussionRules(ctx, null), false);
  ctx.discussion.absent.pop();
  assert.equal(runDiscussionRules(ctx, null), true);
  const d = ctx.discussion;
  assert.equal(d.events[0].position, undefined);
  assert.ok(d.metrics.writing > 0);
  advanceDiscussion(d, 2000);
  assert.equal(runDiscussionRules(ctx, null), false);
  assert.equal(d.metrics.messages, 1);
});

test("answers wait for receipt and stay private; a withdrawn proposal cannot be recommended or committed", () => {
  const ctx = context([{ ...base, kind: "answer", when: { open: "question" } },
    { ...base, kind: "recommendation", choice: "$preferred" }, { ...base, kind: "commitment", choice: "adapter" }]);
  const d = ctx.discussion;
  const ask = communicate(d, { author: "bea", kind: "question", channel: "direct", audience: ["ada"], claim: base.claim });
  assert.equal(runDiscussionRules(ctx, null), false);
  advanceDiscussion(d, 500);
  assert.equal(runDiscussionRules(ctx, null), true);
  const answer = d.events.at(-1);
  assert.equal(answer.replyTo, ask.id);
  assert.equal(answer.position, .8);
  assert.equal(answer.visibility, "private");
  const offer = communicate(d, { author: "bea", kind: "proposal", proposal: { id: "adapter", action: "adapt" } });
  communicate(d, { author: "bea", kind: "retraction", subject: offer.id });
  advanceDiscussion(d, 2000);
  assert.equal(discussionView(d, "cam").events.some(e => e.id === answer.id), false);
  assert.equal(runDiscussionRules(ctx, null), false);
  communicate(d, { author: "bea", kind: "proposal", proposal: { id: "direct", action: "replace" } });
  advanceDiscussion(d, 3000);
  assert.equal(runDiscussionRules(ctx, null), true);
  assert.equal(d.events.at(-1).choice, "direct");
});

test("discussion decisions meter private evidence, consume only after sending and replay without a provider", async () => {
  const observed = [];
  const provider = localDecisions("local-v1", (name, e) => {
    observed.push(e);
    return name === "npc_clarify" && e.beliefs[0].uncertainty > .5 ? "YES" : "NO";
  });
  async function run(options) {
    const ctx = context([gated]);
    const advisor = createCognition({ ...options, decisionIds }, () => ctx);
    assert.equal(runDiscussionRules(ctx, advisor), false);
    await advisor.api.idle();
    assert.equal(advisor.api.metrics().consumed, 0);
    const sent = runDiscussionRules(ctx, advisor);
    await advisor.api.idle();
    const trace = advisor.api.trace(), used = advisor.api.metrics().budget.used;
    advisor.api.close();
    return { sent, trace, used };
  }
  const live = await run({ provider });
  assert.ok(live.sent);
  assert.equal(live.used.questions, 1);
  assert.equal(live.trace.consumptions[0].action, "clarification");
  assert.equal(observed.length, 1);
  assert.deepEqual(observed[0].beliefs, [{ claim: "compatible", strength: .8, confidence: 0, uncertainty: 1 }]);
  assert.doesNotMatch(JSON.stringify(observed), /truth|priors|bea|observations|history|seed/);
  assert.doesNotMatch(JSON.stringify(live.trace), /Old clients|uncertainty/);
  const replay = await run({ trace: live.trace });
  assert.equal(replay.used.requests, 0);
  assert.deepEqual(replay.trace, live.trace);
  assert.equal((await run({ budget: { requests: 0 } })).sent, false);
  assert.equal((await run({ hybrid: true, budget: { requests: 0 } })).sent, true);
  assert.equal((await run({ provider: localDecisions("unsure", () => "UNKNOWN") })).sent, false);
});
