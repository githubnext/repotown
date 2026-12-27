import assert from "node:assert/strict";
import { test } from "node:test";
import town from "../src/engine/index.js";
import { cognitionBudget } from "../src/engine/net/cognition-budget.js";
import { copilotCognition, localDecisions } from "../src/engine/net/cognition-providers.js";
import { choice, decisionModel } from "./fixtures/decisions.mjs";

const price = { request: 0, question: .01, inputPerMillion: 0, outputPerMillion: 0 };
const yes = () => "YES";
const question = ["npc.prioritize"];
const data = {
  name: "demo/cognition", host: false,
  people: ["ada", "bea"].map(id => ({ id, avatar: "mona", script: "idle" })),
  issues: [{ id: "work", title: "A blocker", body: "Display an error and test retry." }],
};
const game = { game: "town", step: .25, simulation: { meetings: [],
  developers: { ada: { riskAversion: 3 }, bea: { riskAversion: 1 } } } };
const book = town.playbooks.find(b => b.id === "town.code");
function start(cognition, people = ["ada"], rule = book, state = data) {
  const world = town.createWorld(state, game, { cognition });
  world.playbooks.enable(rule, people);
  return world;
}
function gated() {
  const manifest = structuredClone(book);
  manifest.contributes.find(c => c.rule).rule.townbyte = `offer = event_npc_prioritize == 1
priority = event_priority`;
  return manifest;
}

test("reservations enforce both rolling hours, session, request, question, token and concurrency caps", () => {
  let wall = 0;
  const b = cognitionBudget({ session: .03, simulationHour: .02, wallHour: .02,
    requests: 2, questions: 3, tokens: 30, concurrency: 1 }, () => wall);
  const done = b.reserve(0, 2, 18, 2, price);
  assert.ok(done);
  assert.equal(b.reserve(0, 1, 1, 1, { ...price, question: 0 }), null);
  done({ inputTokens: 9, outputTokens: 1 });
  assert.equal(b.reserve(3600, 1, 1, 1, price), null);
  wall = 3600000;
  assert.equal(b.reserve(3599, 1, 1, 1, price), null);
  assert.equal(b.reserve(3600, 1, 20, 1, price), null);
  assert.equal(b.reserve(3600, 2, 1, 1, price), null);
  b.reserve(3600, 1, 19, 1, price)();
  assert.deepEqual(b.snapshot(3600).used, { requests: 2, questions: 3, concurrency: 0,
    tokens: 30, wallHour: .01, simulationHour: .01, session: .03 });
  assert.equal(b.reserve(7200, 1, 1, 1, price), null);
  const overrun = cognitionBudget();
  assert.throws(() => overrun.reserve(0, 1, 1, 1, price)({ inputTokens: 2, outputTokens: 1 }), /exceeded/);
  assert.equal(overrun.reserve(0, 1, 1, 1, price), null);
  assert.equal(cognitionBudget({ session: .0099999999 }).reserve(0, 1, 1, 1, price), null);
  assert.throws(() => cognitionBudget({ session: NaN }), /session/);
});

test("Copilot batches one actor's observable record, shares public evidence and never asks from previews", async () => {
  const batches = [];
  const provider = await copilotCognition({
    listModels: async () => [decisionModel({ maxQuestions: 2 })],
    async ask(request) {
      batches.push({ record: JSON.parse(request.context.text), names: request.questions.map(q => q.name) });
      return { model: request.model, usage: { inputTokens: 20, outputTokens: 2 },
        answers: request.questions.map(q => choice(q.name, "YES")) };
    },
  }, "test-decisions", price, 4);
  const world = start({ provider, budget: { concurrency: 1 } }, ["ada", "bea"]);
  await world.cognition.idle();
  const metrics = world.cognition.metrics();
  assert.equal(metrics.budget.used.questions, 7);
  assert.equal(metrics.budget.used.tokens, 110);
  assert.equal(metrics.deduplicated, 1);
  assert.deepEqual(batches.filter(b => b.record.goals).map(b => b.record.riskAversion), [3, 1, 3, 1]);
  assert.deepEqual(batches.find(b => !b.record.goals).names, ["impact"]);
  assert.ok(batches.every(b => b.names.length <= 2));
  assert.doesNotMatch(JSON.stringify(batches), /ada|bea|bugs|initialQuality|seed|future|salary/);
  assert.doesNotMatch(JSON.stringify(world.cognition.trace()), /Display an error|riskAversion/);
  world.playbooks.status("ada");
  world.playbooks.preview(book, ["bea"]);
  world.playbooks.inspect("work");
  await world.cognition.idle();
  assert.equal(batches.length, 5);
  await assert.rejects(copilotCognition({ fallbackTimeoutMs: 1 }, "chat", price, 1), /without chat/);
});

test("actor cognition sees its own configured calendar without another actor's schedule", async () => {
  const records = [];
  const provider = localDecisions("calendar", (_, evidence) => { records.push(evidence); return "YES"; });
  const world = town.createWorld(data, { ...game, simulation: { ...game.simulation,
    startDate: "2026-12-25T16:00:00Z", developers: {
      ada: { calendar: { shifts: [{ day: 4, start: 960, end: 1020 }] } },
      bea: { calendar: { shifts: [] } },
    } } }, { cognition: { provider, decisionIds: ["npc.prioritize"] } });
  world.playbooks.enable(book, ["ada"]);
  await world.cognition.idle();
  assert.deepEqual(records[0].calendar, { weekday: 4, minute: 960, available: true, nextAvailableMinutes: 0, availableMinutes: 60 });
  assert.doesNotMatch(JSON.stringify(records), /bea|shifts|absences/);
  world.cognition.close();
});

test("the first scarce question goes to the highest-priority eligible decision", async () => {
  const world = start({ budget: { questions: 1 }, decisionIds: ["issue.impact", "npc.prioritize"] });
  await world.cognition.idle();
  assert.deepEqual(world.cognition.metrics().categories, { "npc.prioritize": 1 });
});

test("a cheaper configured small model is metered before hybrid rules; more expensive fallback is rejected", async () => {
  const primary = localDecisions("large", yes, price);
  const smallModel = localDecisions("small", yes, { ...price, question: .001 });
  const world = start({ provider: primary, smallModel, hybrid: true, budget: { session: .001 },
    decisionIds: ["npc.prioritize", "npc.postpone"] });
  await world.cognition.idle();
  const { budget, downgrades, fallbacks } = world.cognition.metrics();
  assert.equal(downgrades, 1);
  assert.equal(fallbacks, 1);
  assert.equal(budget.used.session, .001);
  assert.deepEqual(world.cognition.trace().entries.map(e => e.model), ["playbook-rules", "small"]);
  assert.throws(() => start({ provider: smallModel, smallModel: primary }), /downgrade/);
});

test("same-time assignments reuse evidence; edits invalidate immediately and coalesce until cooldown", async () => {
  const provider = localDecisions("conditional", (_, e) => e.body.includes("delay") ? "NO" : "YES");
  const world = start({ provider, decisionIds: question, cooldown: 600 }, ["ada"], gated());
  await world.cognition.idle();
  world.playbooks.disable(book.id);
  await world.cognition.idle();
  world.playbooks.enable(gated(), ["ada"]);
  await world.cognition.idle();
  assert.equal(world.cognition.metrics().budget.used.requests, 1);
  assert.equal(world.playbooks.status("ada").todo[0].target, "work");
  for (const body of ["First edit", "Please delay"]) {
    const state = town.toState(world.model);
    state.issues[0].body = body;
    world.update(state);
  }
  assert.equal(world.playbooks.status("ada").todo.length, 0);
  await world.cognition.idle();
  assert.equal(world.cognition.metrics().cooldowns, 1);
  world.step();
  await world.cognition.idle();
  assert.deepEqual(world.cognition.trace().entries.map(r => r.answer), ["YES", "NO"]);
  for (let i = 0; i < 5; i++) world.step();
  await world.cognition.idle();
  assert.equal(world.cognition.metrics().budget.used.requests, 2);
  assert.equal(world.playbooks.status("ada").doing, null);
});

test("provider limits and invalid batch responses fail closed without a chat retry", async () => {
  const errors = [];
  const provider = await copilotCognition({
    listModels: async () => [decisionModel({ maxQuestions: 1 })],
    async ask(request) { return { model: request.model, answers: [choice("unexpected", "YES")] }; },
  }, "test-decisions", price, 2);
  const world = start({ provider, decisionIds: question, report: err => errors.push(err) }, ["ada"], gated());
  await world.cognition.idle();
  assert.equal(world.cognition.metrics().budget.used.session, .01);
  assert.equal(world.cognition.trace().entries[0].reason, "provider-error");
  assert.match(errors[0].message, /invalid answer/);
  world.step();
  assert.equal(world.playbooks.status("ada").doing, null);
  const tiny = start({ provider: { ...provider, limits: { ...provider.limits, maxRequestBytes: 20 } }, decisionIds: question });
  await tiny.cognition.idle();
  assert.equal(tiny.cognition.metrics().budget.used.requests, 0);
  assert.equal(tiny.cognition.trace().entries[0].reason, "incompatible-provider");
});

test("a late answer cannot offer edited work; closing the world cancels pending requests", async () => {
  const provider = localDecisions("slow", yes);
  const requests = [], ask = provider.ask;
  const world = start({ provider: { ...provider, ask(request, options) {
    return new Promise(resolve => requests.push({ signal: options.signal, resolve: () => resolve(ask(request, options)) }));
  } }, decisionIds: question }, ["ada"], gated());
  await Promise.resolve();
  world.step();
  assert.equal(world.frame, 1);
  assert.equal(world.playbooks.status("ada").doing, null);
  const next = town.toState(world.model);
  next.issues[0].body = "Changed";
  world.update(next);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests[0].signal.aborted, true);
  assert.equal(requests.length, 2);
  world.step();
  assert.equal(world.playbooks.status("ada").doing, null);
  world.cognition.close();
  await world.cognition.idle();
  assert.ok(requests[1].signal.aborted);
  assert.equal(world.cognition.trace().entries.length, 0);
  assert.ok(world.cognition.metrics().stale >= 1);
});

test("TownByte consumes only fresh actor answers and replay waits for the exact simulation boundary", async () => {
  /** @type {() => void} */
  let release = () => assert.fail("Expected a pending request");
  const provider = localDecisions("late", yes), ask = provider.ask;
  const live = start({ provider: { ...provider, ask(request, options) {
    return new Promise(resolve => { release = () => resolve(ask(request, options)); });
  } }, decisionIds: question }, ["ada"], gated());
  await Promise.resolve();
  live.step();
  assert.equal(live.playbooks.status("ada").doing, null);
  release();
  await live.cognition.idle();
  const trace = live.cognition.trace();
  assert.ok(trace.entries[0].availableAt > trace.entries[0].requestedAt);
  const replay = start({ trace, decisionIds: question }, ["ada"], gated());
  await replay.cognition.idle();
  assert.equal(replay.playbooks.status("ada").todo.length, 0);
  replay.step();
  assert.equal(replay.playbooks.status("ada").todo[0].target, "work");
  for (const world of [live, replay]) {
    world.step();
    assert.equal(world.playbooks.status("ada").doing.target, "work");
    assert.equal(world.playbooks.status("ada").decision.model, "late");
    world.cognition.close();
  }
  assert.equal(replay.cognition.metrics().budget.used.requests, 0);
  assert.equal(live.cognition.trace().consumptions[0].policy, "town.code/code");
});

test("budget exhaustion, disabled cognition and unaffordable work leave authority with playbooks", async () => {
  const plain = start(undefined);
  const exhausted = start({ budget: { requests: 0 } });
  await exhausted.cognition.idle();
  assert.equal(plain.cognition, null);
  plain.step();
  exhausted.step();
  assert.deepEqual(exhausted.playbooks.snapshot().trace, plain.playbooks.snapshot().trace);
  assert.ok(exhausted.cognition.metrics().fallbacks);
  const blocked = town.createWorld(data, { ...game, simulation: { ...game.simulation, weeklyCoins: 0 } },
    { cognition: { provider: localDecisions("positive", yes) } });
  blocked.playbooks.enable(gated(), ["ada"]);
  await blocked.cognition.idle();
  blocked.step();
  assert.equal(blocked.playbooks.status("ada").doing, null);
  assert.equal(blocked.cognition.metrics().consumed, 0);
});

test("discussion inputs gate only explicitly configured TownByte offers on the discussion target", async () => {
  const deliberation = { id: "migration", target: "work", objective: "Keep old clients working",
    actors: [{ id: "ada", role: "Author" }], claims: [{ id: "compatible", text: "Old clients work" }] };
  const world = town.createWorld({ ...data, issues: [...data.issues, { id: "other", title: "Routine", body: "Cleanup" }] },
    { ...game, simulation: { ...game.simulation, deliberation } }, { cognition: { decisionIds: ["npc.clarify"] } });
  world.playbooks.enable(book, ["ada"]);
  await world.cognition.idle();
  assert.equal(world.cognition.metrics().budget.used.questions, 0);
  const rule = structuredClone(book);
  rule.contributes.find(c => c.rule).rule.townbyte = "offer = event_npc_clarify == 1\npriority = event_priority";
  world.playbooks.enable(rule, ["ada"]);
  await world.cognition.idle();
  assert.deepEqual(world.playbooks.status("ada").todo.map(row => row.target), ["work"]);
  world.step();
  assert.equal(world.cognition.trace().consumptions[0].decisionId, "npc.clarify");
  assert.equal(world.playbooks.discussion().events.length, 0);
  world.cognition.close();
});
