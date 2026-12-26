import assert from "node:assert/strict";
import { test } from "node:test";
import pack from "../src/engine/cards/games.json" with { type: "json" };
import { prepareGame } from "../src/engine/cards/match.js";
import { study, replayGame } from "../src/engine/cards/study.js";
import { validate } from "../src/engine/ui/manifest.js";
import { cardChildSession } from "../src/server/copilot-decisions.mjs";
import { chooseMove } from "../src/engine/cards/controllers.js";

const games = validate(pack, new Set()).cardGames;
const command = (match, move) => ({ ...move, id: `move:${match.revision}`, revision: match.revision, seat: match.active });
const next = match => command(match, match.project(match.active).legal[0]);
const town = { issues: 2, pulls: 3, time: 12 };

test("RuleByte rejects unknown, mistyped, invisible and unbounded inputs before installation", () => {
  const cases = /** @type {const} */ ([
    [v => v.cards.moon.props.night = 1, /boolean/],
    [v => v.actions[0].when = "card_missing > 0", /unknown input/],
    [v => v.actions[0].when = "card_night + 3", /numeric operands/],
    [v => v.actions[0].when = "1\nwhile 1:", /invalid expression/],
    [v => v.actions[0].when = "held(1)", /trigger/],
    [v => v.actions[0].from = "deck", /cannot select/],
    [v => v.actions[0].opponent = true, /cannot select/],
    [v => v.actions[0].effects.dispatch = "merge", /unexpected/],
    [v => v.strategies.matcher.utility = "1+".repeat(40) + "1", /levels|nodes/],
    [v => v.aggregates.moons.opponent = true, /cannot select/],
  ]);
  for (const [edit, reason] of cases) {
    const input = structuredClone(pack);
    edit(input.contributes.find(c => c.id === "pairs").view);
    assert.throws(() => validate(input, new Set()), reason);
  }
});

test("shuffles are independent, deterministic and private; invalid and duplicate turns are atomic", () => {
  const prepared = prepareGame(games.get("duel"));
  const match = prepared.start({ seed: 1 }), original = match.inspect();
  assert.deepEqual(prepared.start({ seed: 1 }).inspect(), original);
  assert.notDeepEqual(prepared.start({ seed: 2 }).players(), original.players);
  const view = match.project(0);
  assert.deepEqual(view.players[1].zones.hand, { count: 2 });
  assert.deepEqual(view.players[0].zones.deck, { count: 6 });
  assert.ok(!Object.hasOwn(view, "seed"));
  assert.ok(Array.isArray(view.players[0].zones.hand));
  view.players[0].zones.hand.length = 0;
  const draw = next(match);
  assert.throws(() => match.submit({ ...draw, seat: 1 }), /turn/);
  assert.throws(() => match.submit({ ...draw, action: "save" }), /Illegal/);
  assert.deepEqual(match.inspect(), original);
  assert.equal(match.submit(draw), 1);
  assert.equal(match.submit(draw), 1);
  assert.equal(match.inspect().phase, "build");
  assert.throws(() => match.submit({ ...draw, action: "save" }), /Conflicting/);
  assert.throws(() => match.submit({ ...draw, id: "late" }), /Stale/);
  const play = next(match);
  match.submit(play);
  const after = match.inspect();
  assert.equal(after.players[0].score, play.gain);
  assert.equal(after.players[0].resource, 3 - play.cost);
  assert.equal(after.turn, 2);
  assert.equal(after.active, 1);
  assert.equal(after.history.length, 2);
  assert.deepEqual(replayGame(games.get("duel"), after), after);
});

test("pair matching follows an independent ordered-pair model across seeds", () => {
  const definition = games.get("pairs"), prepared = prepareGame(definition);
  for (let seed = 0; seed < 64; seed++) {
    const match = prepared.start({ seed });
    const { players, legal } = match.project(0);
    const hand = players[0].zones.hand;
    assert.ok(Array.isArray(hand));
    const expected = hand.flatMap(a => hand.filter(b => a !== b && a.definitionId === b.definitionId).map(b => [a.id, b.id]));
    assert.deepEqual(legal.filter(a => a.action === "pair").map(a => [a.card, a.target]), expected);
    assert.throws(() => match.submit({ ...next(match), target: legal[0].card }), /Illegal/);
    match.submit(next(match));
    const { zones, score } = match.players()[0];
    assert.equal(score, 2);
    assert.deepEqual(zones.mat.map(card => card.id), expected[0]);
    assert.equal(zones.hand.length, 4);
  }
});

test("typed effects can change control without changing ownership or another match", () => {
  const def = structuredClone(games.get("duel"));
  def.game.mutable = { durability: 3 };
  def.game.seats[0].shuffle = false;
  def.game.zones.reserve = "owner";
  Object.assign(def.game.actions[1].effects, { move: "opponent.reserve", cardState: { durability: "card_state_durability - 1" } });
  const runtime = prepareGame(def), match = runtime.start(), other = runtime.start();
  match.submit(next(match));
  const decision = match.decision("builder");
  assert.equal(chooseMove(decision).selected.gain, 5);
  match.submit(next(match));
  const card = match.players()[1].zones.reserve[0];
  assert.equal(card.definitionId, "spark");
  assert.deepEqual([card.owner, card.controller, card.state.durability], [0, 1, 2]);
  assert.deepEqual(match.project(0).players[1].zones.reserve, { count: 1 });
  assert.equal(other.revision, 0);
  assert.equal(other.players()[0].zones.hand[0].state.durability, 3);
});

test("fresh town facts gate the entire effect including expenditure; no replayed emission", () => {
  const def = structuredClone(games.get("intervention"));
  def.game.actions[0].when = "issues > 0";
  const match = prepareGame(def).start({ town });
  const action = next(match), before = match.inspect(), signals = [];
  const emit = value => { signals.push(value); return true; };
  assert.throws(() => match.submit(action, { ...town, issues: 0 }, emit), /predicate/);
  assert.throws(() => match.submit(action, town, () => false), /rejected/);
  assert.deepEqual(match.inspect(), before);
  match.submit(action, { ...town, issues: 6 }, emit);
  match.submit(action, town, emit);
  assert.deepEqual(signals, [6]);
  assert.equal(match.inspect().state.sent, 1);
  assert.deepEqual(replayGame(def, match.inspect()), match.inspect());
});

test("per-turn, candidate and absolute budgets terminate forced loops and stalls", async () => {
  const def = structuredClone(games.get("duel"));
  def.game.actions[0].when = 0;
  const start = () => prepareGame(def).start();
  assert.equal(start().inspect().outcome.reason, "stalled");
  Object.assign(def.game.actions[0], { when: 1, effects: {}, next: "draw", limit: 128 });
  const match = start();
  while (!match.finished) match.submit(next(match));
  assert.equal(match.revision, 128);
  assert.equal(match.inspect().outcome.reason, "limit");
  const pair = structuredClone(games.get("pairs"));
  pair.pools.sky = Array(32).fill("moon");
  pair.game.seats[0].hand = 32;
  assert.equal(prepareGame(pair).start().inspect().outcome.reason, "limit");
  const report = await study(def, { seeds: [1], players: ["random", "builder"], maxActions: 2 });
  assert.equal(report.limits, 2);
  assert.equal(report.actions, 4);
  const abort = new AbortController();
  setTimeout(() => abort.abort(), 0);
  await assert.rejects(study(def, { seeds: Array(100).fill(1), players: ["random", "builder"] }, abort.signal), /abort/i);
});

test("paired studies conserve cards, finish and replay with controlled town inputs", async () => {
  for (const definition of games.values()) {
    const players = Object.keys(definition.game.strategies).slice(0, 2);
    const options = { players, town: [town, { ...town, issues: 0, time: 50 }], seeds: [3, 17, 31], trace: true };
    const report = await study(definition, options);
    assert.deepEqual(await study(definition, options), report);
    assert.deepEqual([report.limits, report.invalid, report.violations], [0, 0, 0]);
    assert.equal(report.wins[0] + report.wins[1] + report.draws, 6);
    for (const result of report.results) {
      const state = replayGame(definition, result);
      assert.deepEqual(state.outcome, result.outcome);
      assert.deepEqual(state.players.map(p => p.score), result.scores);
      assert.ok(result.decisions.some(d => d.candidates.length));
    }
  }
});

test("GitHub workflow games are registered with distinct declarative rules", () => {
  for (const id of ["merge-queue", "conflict-garden", "incident-runbook"]) {
    const definition = games.get(id);
    assert.ok(definition, `missing ${id}`);
    assert.equal(definition.game.seats.length, 2);
    assert.equal(definition.game.seats.filter(seat => seat.controller === "human").length, 1);
  }
  assert.equal(games.get("merge-queue").game.cards["merge-hotfix"].props.risk, 2);
  assert.equal(games.get("conflict-garden").game.actions.find(action => action.id === "reconcile").target, "hand");
  assert.equal(games.get("incident-runbook").game.cards.rollback.props.value, 5);
});

test("optional child returns only a legal choice and disposes its tool-free session", async () => {
  const calls = [];
  const choose = cardChildSession({
    async createSession(config) {
      assert.deepEqual(config.availableTools, []);
      return { sessionId: "game", disconnect: () => calls.push("disconnect"), async sendAndWait({ prompt }) {
        assert.deepEqual(JSON.parse(prompt).players[1].zones.hand, { count: 4 });
        return { data: { content: '{"index":1}' } };
      } };
    },
    deleteSession: id => calls.push(id),
  });
  const view = prepareGame(games.get("pairs")).start().project(0);
  assert.deepEqual(await choose(view, new AbortController().signal), view.legal[1]);
  assert.deepEqual(calls, ["disconnect", "game"]);
});
