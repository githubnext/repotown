import assert from "node:assert/strict";
import { test } from "node:test";
import { player, verdict } from "./player-npcs.mjs";
import { goals, towns } from "./player-towns.mjs";

test("every project covers all goals with distinct targets and valid links", () => {
  assert.equal(new Set(towns.map(t => t.seed)).size, 100);
  assert.equal(new Set(towns.map(t => t.title)).size, 100);
  for (let i = 0; i < towns.length; i += 10) {
    assert.deepEqual(new Set(towns.slice(i, i + 10).map(t => t.goal)), new Set(goals));
  }
  for (const { number, title, goal, linked, config: { data } } of towns) {
    const target = data.issues.find(i => i.number === number);
    assert.equal(target.title, title);
    assert.equal(target.state, goal === "reopen" ? "closed" : "open");
    assert.equal(data.pulls.some(p => p.closes === target.id), linked);
  }
});

test("a stalled picker stops without mistaking a distractor for the goal", () => {
  const npc = player(towns[1], "extension-maniac");
  const controls = [{ name: "10 ISSUE RADAR", id: 1 }, { name: "Issue #120 Other", id: 2 }];
  assert.equal(npc.next(controls).id, 1);
  assert.equal(npc.next(controls).key, "Escape");
  assert.equal(npc.next(controls).key, "Escape");
  assert.equal(npc.next(controls).reason, "repeated state and action");
});

test("review evidence distinguishes a forbidden verdict, missing action and missing trace", () => {
  const observed = { issue: { labels: [] }, pull: { state: "draft" }, errors: [], gap: false,
    steps: ["proposal", "target"].map(id => ({ type: "inspect", id })) };
  assert.equal(verdict("approve-draft", observed, "disabled: Approve"), "impossible");
  assert.equal(verdict("approve-draft", observed, "missing action"), "blocked");
  assert.equal(verdict("approve-draft", { ...observed, gap: true }, "disabled: Approve"), "observer-gap");
  assert.equal(verdict("approve", { ...observed, pull: { review: "approved" }, steps: [] }, "returned"), "blocked");
});

test("a merged PR alone does not prove the issue was resolved", () => {
  const evidence = { issue: { labels: [], state: "open" }, pull: { state: "merged" }, errors: [], gap: false,
    steps: ["proposal", "target"].map(id => ({ type: "inspect", id })) };
  assert.equal(verdict("merge", evidence, "returned"), "blocked");
  evidence.issue.state = "closed";
  assert.equal(verdict("merge", evidence, "returned"), "solved");
  assert.equal(verdict("merge", { ...evidence, errors: ["exception"] }, "returned"), "error");
});
