import assert from "node:assert/strict";
import { test } from "node:test";
import { defineCardGame } from "../src/engine/cards/game.js";
import { random, randomStream } from "../src/engine/util.js";
import { runCardExperiments } from "../src/engine/cards/experiments.js";
import { validate } from "../src/engine/ui/manifest.js";
import pack from "../src/engine/cards/resource-duel.json" with { type: "json" };
import combinations from "../src/engine/cards/card-combinations.json" with { type: "json" };
import intervention from "../src/engine/cards/town-intervention.json" with { type: "json" };
import { createSyntheticCardTown } from "../src/engine/cards/town.js";
import { childSessionCardController, replayCardController, runCardController } from "../src/engine/cards/controllers.js";
import { driveCopilotCardTurn, runCopilotCardTurn } from "../src/server/card-game-controller.mjs";
import { duel, targeting } from "./fixtures/card-game.js";

function command(game, player, action, cardId) {
  const revision = game.project(player).revision;
  return game.submit(player, { id: `c${revision}`, revision, action, ...(cardId && { cardId }) });
}

function conservation(state) {
  const locations = Object.entries(state.zones).flatMap(([zone, ids]) => ids.map(id => [zone, id]));
  assert.equal(locations.length, Object.keys(state.cards).length);
  assert.equal(new Set(locations.map(([, id]) => id)).size, locations.length);
  for (const [zone, id] of locations) assert.equal(state.cards[id].zone, zone);
}

test("card games shuffle reproducibly and expose only authorized cards", () => {
  const game = defineCardGame(duel).create(42, { replayIdentitySeed: "test" });
  const same = defineCardGame(duel).create(42, { replayIdentitySeed: "test" });
  assert.deepEqual(game.inspect(), same.inspect());
  command(game, 0, "draw");
  assert.deepEqual(game.project(1).zones["hand:0"], [{ hidden: true }]);
  assert.deepEqual(game.project(null).zones["deck:0"], [{ hidden: true }, { hidden: true }]);
  assert.equal(game.project(0).zones["hand:0"][0].definition.title.length > 0, true);
  const own = game.project(0);
  own.zones["hand:0"][0].definition.title = "changed";
  assert.notEqual(game.project(0).zones["hand:0"][0].definition.title, "changed");
  conservation(game.inspect());
});

test("live games assign independent opaque card identifiers", () => {
  const definition = defineCardGame(duel);
  const first = definition.create(42).inspect(), second = definition.create(42).inspect();
  assert.notDeepEqual(Object.keys(first.cards), Object.keys(second.cards));
  assert.ok(Object.keys(first.cards).every(id => /^card:[0-9a-f-]{36}$/.test(id)));
  assert.deepEqual(first.zones["deck:0"].map(id => first.cards[id].definitionId),
    second.zones["deck:0"].map(id => second.cards[id].definitionId));
});

test("unseeded games use the live shuffle and retain card invariants", () => {
  const game = defineCardGame(duel).create();
  const state = game.inspect();
  assert.equal(state.rng, null);
  conservation(state);
  assert.equal(state.zones["deck:0"].length, 3);
  assert.deepEqual(game.project(null).zones["deck:0"], [{ hidden: true }, { hidden: true }, { hidden: true }]);
});

test("commands are atomic, revisioned and idempotent and enforce turns", () => {
  const game = defineCardGame(duel).create(9);
  const draw = { id: "draw", revision: 0, action: "draw" };
  assert.deepEqual(game.submit(0, draw), { revision: 1 });
  assert.deepEqual(game.submit(0, draw), { revision: 1 });
  assert.throws(() => game.submit(0, { ...draw, action: "end" }), /Conflicting/);
  assert.throws(() => game.submit(0, { id: "stale", revision: 0, action: "end" }), /Stale/);
  assert.throws(() => game.submit(1, { id: "other", revision: 1, action: "end" }), /turn/);
  const card = game.project(0).zones["hand:0"][0];
  command(game, 0, "play", card.id);
  assert.equal(game.project(0).players[0].points, card.definition.properties.value);
  assert.equal(game.history(0).at(-1).cardId, card.id);
  assert.equal(Object.hasOwn(game.history(1).at(-1), "cardId"), false);
  assert.equal(Object.hasOwn(game.history(null).at(-1), "cardId"), false);
  conservation(game.inspect());
  if (game.project(0).status === "playing") {
    command(game, 0, "end");
    assert.equal(game.project(1).active, 1);
    assert.equal(game.project(1).turn, 2);
  }
});

test("seeded command sequences agree with an independent duel state model", () => {
  const compiled = defineCardGame(duel);
  for (let seed = 0; seed < 1000; seed++) {
    const game = compiled.create(seed, { replayIdentitySeed: `model:${seed}` });
    const initial = game.inspect(), rng = randomStream(`moves:${seed}`);
    const model = {
      active: 0, turn: 1, revision: 0, status: "playing", outcome: null,
      players: structuredClone(initial.players), zones: structuredClone(initial.zones),
    };
    while (model.status === "playing") {
      const seat = model.active, hand = model.zones[`hand:${seat}`], deck = model.zones[`deck:${seat}`];
      const moves = [{ action: "end" }];
      if (deck.length) moves.push({ action: "draw" });
      for (const id of hand) if (duel.cards[initial.cards[id].definitionId].properties.cost <= model.players[seat].energy)
        moves.push({ action: "play", cardId: id });
      const ordered = actions => actions.map(move => JSON.stringify(move)).sort();
      assert.deepEqual(ordered(game.legal(seat)), ordered(moves), `legal actions at seed ${seed}, revision ${model.revision}`);
      const move = moves[Math.floor(rng.next() * moves.length)];
      const request = { id: `step:${model.revision}`, revision: model.revision, ...move };
      if (move.action === "draw") hand.push(deck.pop());
      else if (move.action === "play") {
        const index = hand.indexOf(move.cardId), [id] = hand.splice(index, 1);
        const props = duel.cards[initial.cards[id].definitionId].properties;
        model.players[seat].energy -= props.cost;
        model.players[seat].points += props.value;
        model.zones[`discard:${seat}`].push(id);
        if (model.players[seat].points >= 4) { model.status = "finished"; model.outcome = seat; }
      } else {
        model.active = 1 - seat;
        model.turn++;
      }
      model.revision++;
      if (model.status === "playing" && model.revision >= duel.maxActions) {
        model.status = "limit";
        model.outcome = "draw";
      }
      assert.deepEqual(game.submit(seat, request), { revision: model.revision });
      assert.deepEqual(game.submit(seat, request), { revision: model.revision });
      const actual = game.inspect();
      for (const field of ["active", "turn", "revision", "status", "outcome", "players", "zones"])
        assert.deepEqual(actual[field], model[field], `${field} at seed ${seed}, revision ${model.revision}`);
      conservation(actual);
      assert.throws(() => game.submit(seat, { ...request, id: `stale:${model.revision}` }), /Stale/);
      assert.deepEqual(game.inspect(), actual);
    }
  }
});

test("move explanations validate without committing and distinguish stale or duplicate commands", () => {
  const game = defineCardGame(duel).create(9), before = game.inspect();
  const draw = { id: "draw", revision: 0, action: "draw" };
  assert.deepEqual(game.explain(0, draw), { valid: true, requiresTownCommit: false });
  assert.match(game.explain(0, { id: "bad", revision: 0, action: "play" }).reason, /Select/);
  assert.match(game.explain(1, { id: "wrong", revision: 0, action: "draw" }).reason, /turn/);
  assert.deepEqual(game.inspect(), before);
  game.submit(0, draw);
  assert.deepEqual(game.explain(0, draw), { valid: true, duplicate: true, requiresTownCommit: false });
  assert.match(game.explain(0, { ...draw, action: "end" }).reason, /Conflicting/);
  assert.match(game.explain(0, { id: "stale", revision: 0, action: "draw" }).reason, /Stale/);
});

test("illegal effects leave cards, resources and revisions unchanged", () => {
  const broken = { ...duel, actions: [{ ...duel.actions[0], effects: [...duel.actions[0].effects,
    { type: "resource", seat: "player", resource: "energy", value: "result = -100" }] }, ...duel.actions.slice(1)] };
  const game = defineCardGame(broken).create(1), before = game.inspect();
  assert.throws(() => command(game, 0, "draw"), /Resource/);
  assert.deepEqual(game.inspect(), before);
  assert.equal(game.legal(0).some(action => action.action === "draw"), false);
  conservation(game.inspect());
});

test("extension-defined shared state is typed, transactional, projected and restored", () => {
  const gameProperties = { rounds: { type: "number", initial: 0 }, ready: { type: "boolean", initial: false } };
  const actions = [
    { id: "count", phases: ["play"], when: "result = event_game_rounds < 2", effects: [
      { type: "gameState", property: "rounds", value: "result = event_game_rounds + 1" },
      { type: "gameState", property: "ready", value: "result = event_game_rounds >= 1" },
    ] },
    { id: "fail", phases: ["play"], when: "result = 1 == 1", effects: [
      { type: "gameState", property: "rounds", value: "result = 99" },
      { type: "resource", seat: "player", resource: "energy", value: "result = -100" },
    ] },
  ];
  const strategies = { counter: { kind: "greedy", rules: { count: [{ rule: "result = event_game_rounds", weight: 1 }] } } };
  const extension = { ...pack, contributes: pack.contributes.map(item => item.id === "duel" ?
    { ...item, view: { ...item.view, gameProperties, actions, victory: [{ when: "result = event_game_ready", winner: "player" }], strategies } } :
    item) };
  const contribution = validate(extension, new Set()).cardGames.get("duel");
  const compiled = defineCardGame(contribution.definition), game = compiled.create(3);
  assert.deepEqual(game.project(null).gameState, { rounds: 0, ready: false });
  assert.throws(() => command(game, 0, "fail"), /Resource/);
  assert.deepEqual(game.project(0).gameState, { rounds: 0, ready: false });
  command(game, 0, "count");
  assert.deepEqual(game.project(1).gameState, { rounds: 1, ready: false });
  assert.equal(compiled.policy(strategies.counter, 1).decide(game, 0).candidates[0].score, 1);
  const checkpoint = game.checkpoint(), restored = compiled.create(3, { checkpoint });
  assert.deepEqual(restored.project(0), game.project(0));
  checkpoint.state.gameState.ready = 1;
  assert.throws(() => compiled.create(3, { checkpoint }), /checkpoint game state/);
  command(restored, 0, "count");
  assert.deepEqual(restored.project(null).gameState, { rounds: 2, ready: true });
  assert.equal(restored.project(null).outcome, 0);
  actions[0].effects[0].value = "result = event_game_ready";
  assert.throws(() => validate(extension, new Set()), /type/i);
});

test("string state effects copy typed inputs without exposing numeric encodings", () => {
  const definition = { ...duel, properties: { ...duel.properties, suit: "string" },
    cards: Object.fromEntries(Object.entries(duel.cards).map(([id, card]) =>
      [id, { ...card, properties: { ...card.properties, suit: "copper" } }])),
    zones: duel.zones.map(zone => zone.id === "hand" ? { ...zone, cards: ["small"] } : zone),
    stateProperties: { mark: { type: "string", initial: "none" } },
    gameProperties: { last: { type: "string", initial: "none" } }, victory: [],
    actions: [{ id: "mark", phases: ["play"], select: { zone: "hand", seat: "player" },
      when: "result = 1 == 1", effects: [
        { type: "cardState", property: "mark", value: "result = event_card_suit" },
        { type: "gameState", property: "last", value: "result = event_card_state_mark" },
      ] }] };
  const compiled = defineCardGame(definition), game = compiled.create(3);
  const cardId = game.legal(0)[0].cardId;
  game.submit(0, { id: "mark:1", revision: 0, action: "mark", cardId });
  assert.equal(game.project(0).zones["hand:0"][0].state.mark, "copper");
  assert.equal(game.project(0).gameState.last, "none");
  game.submit(0, { id: "mark:2", revision: 1, action: "mark", cardId });
  assert.equal(game.project(0).gameState.last, "copper");
  assert.deepEqual(compiled.create(3, { checkpoint: game.checkpoint() }).project(0), game.project(0));
  const invalid = game.checkpoint();
  invalid.state.cards[cardId].state.mark = "x".repeat(513);
  assert.throws(() => compiled.create(3, { checkpoint: invalid }), /checkpoint card state/);
  assert.throws(() => defineCardGame({ ...definition, actions: [{ ...definition.actions[0],
    effects: [{ type: "gameState", property: "last", value: "result = 1" }] }] }), /result must be string/);
});

test("card ownership and control can change through validated rules and survive recovery", () => {
  const definition = { ...targeting, aggregates: [{ id: "owned", zone: "mat", seat: "opponent",
    where: "result = event_card_meta_owner == event_player" }], actions: [{
    id: "take", phases: ["play"], select: { zone: "hand", seat: "player" }, target: { zone: "mat", seat: "opponent" },
    when: "result = event_target_meta_owner == event_opponent and event_card_meta_controller == event_player",
    effects: [{ type: "cardControl", card: "target", owner: "player", controller: "none" }],
  }, {
    id: "use", phases: ["play"], target: { zone: "mat", seat: "opponent" },
    when: "result = event_aggregate_owned == 1 and event_target_meta_controller == -1",
    effects: [{ type: "cardControl", card: "target", controller: "player" }],
  }] };
  const compiled = defineCardGame(definition), game = compiled.create(5);
  const take = game.legal(0).find(move => move.action === "take");
  game.submit(0, { id: "take", revision: 0, ...take });
  const target = game.project(0).zones["mat:1"][0];
  assert.equal(target.owner, 0);
  assert.equal(target.controller, null);
  assert.equal(game.legal(0).some(move => move.action === "take"), false);
  const policy = compiled.policy({ kind: "greedy", rules: { use: [
    { rule: "result = event_target_meta_owner + event_aggregate_owned", weight: 1 },
  ] } }, 1);
  assert.equal(policy.decide(game, 0).candidates[0].score, 1);
  const restored = compiled.create(5, { checkpoint: game.checkpoint() });
  assert.deepEqual(restored.project(0), game.project(0));
  const use = restored.legal(0).find(move => move.action === "use");
  restored.submit(0, { id: "use", revision: 1, ...use });
  assert.equal(restored.project(1).zones["mat:1"][0].controller, 0);
  const invalid = restored.checkpoint();
  invalid.state.cards[target.id].owner = 2;
  assert.throws(() => compiled.create(5, { checkpoint: invalid }), /checkpoint card/);
});

test("actions can target players and evaluate their resources", () => {
  const definition = { ...duel, victory: [], actions: [{
    id: "tax", phases: ["play"], target: { kind: "player", seat: "any" },
    when: "result = event_target_resource_energy > 0",
    effects: [{ type: "resource", seat: "target", resource: "energy", value: "result = -1" }],
  }] };
  const compiled = defineCardGame(definition), game = compiled.create(3);
  assert.deepEqual(game.legal(0).map(move => move.targetId), ["seat:0", "seat:1"]);
  const request = { id: "tax", revision: 0, action: "tax", targetId: "seat:1" };
  game.submit(0, request);
  assert.deepEqual(game.project(null).players.map(player => player.energy), [2, 1]);
  assert.equal(game.history(1).at(-1).targetId, "seat:1");
  assert.deepEqual(game.submit(0, request), { revision: 1 });
  assert.throws(() => game.submit(0, { ...request, targetId: "seat:0" }), /Conflicting/);
  const decision = compiled.policy({ kind: "greedy", rules: { tax: [
    { rule: "result = event_target_resource_energy", weight: 1 },
  ] } }, 1).decide(game, 0);
  assert.equal(decision.action.targetId, "seat:0");
  assert.deepEqual(compiled.create(3, { checkpoint: game.checkpoint() }).project(0), game.project(0));
  assert.match(game.explain(0, { id: "bad", revision: 1, action: "tax", targetId: "seat:2" }).reason, /target player/);
  assert.throws(() => defineCardGame({ ...definition, actions: [{ ...definition.actions[0],
    target: { kind: "player", seat: "any" }, effects: [{ type: "cardControl", card: "target", owner: "player" }] }] }), /card control/);
});

test("per-turn action limits reset when the turn changes", () => {
  const limited = { ...duel, actions: [{ ...duel.actions[0], limitPerTurn: 1 }, ...duel.actions.slice(1)] };
  const game = defineCardGame(limited).create(1);
  command(game, 0, "draw");
  assert.throws(() => command(game, 0, "draw"), /limit/);
  command(game, 0, "end");
  command(game, 1, "end");
  command(game, 0, "draw");
  assert.equal(game.project(0).zones["hand:0"].length, 2);
});

test("extensions define the starting seat and repeated-seat turn order", async () => {
  const extension = { ...pack, contributes: pack.contributes.map(item => item.id === "duel" ?
    { ...item, view: { ...item.view, turnOrder: [1, 0, 0] } } : item) };
  assert.deepEqual(validate(extension, new Set()).cardGames.get("duel").definition.turnOrder, [1, 0, 0]);
  const definition = { ...duel, victory: [], turnOrder: [1, 0, 0],
    actions: [{ ...duel.actions.find(action => action.id === "end"), limitPerTurn: 1 }] };
  const compiled = defineCardGame(definition), game = compiled.create(2);
  assert.equal(game.project(1).active, 1);
  command(game, 1, "end");
  assert.equal(game.project(0).active, 0);
  command(game, 0, "end");
  assert.equal(game.project(0).active, 0);
  assert.equal(game.legal(0)[0].action, "end");
  const restored = compiled.create(2, { checkpoint: game.checkpoint() });
  command(restored, 0, "end");
  assert.equal(restored.project(1).active, 1);
  assert.throws(() => defineCardGame({ ...definition, turnOrder: [0, 0] }), /turn order/);

  const winning = { ...definition, victory: [{ when: "result = event_resource_points >= 1", winner: "player" }],
    actions: [{ id: "win", phases: ["play"], when: "result = 1 == 1",
      effects: [{ type: "resource", seat: "player", resource: "points", value: "result = 1" }] }] };
  const report = await runCardExperiments(winning,
    [{ name: "a", policy: { kind: "random" } }, { name: "b", policy: { kind: "random" } }], { seeds: [1], swap: true });
  assert.equal(report.summary.firstPlayerWins, 2);
  assert.equal(report.summary.secondPlayerWins, 0);
  assert.ok(report.results.every(result => result.firstSeat === 1 && result.outcome === 1));
});

test("extensions can override starting resources for each seat", () => {
  const extension = { ...pack, contributes: pack.contributes.map(item => item.id === "duel" ?
    { ...item, view: { ...item.view, initialResources: [{ energy: 1 }, { points: 2 }] } } : item) };
  const definition = validate(extension, new Set()).cardGames.get("duel").definition;
  const game = defineCardGame(definition).create(3);
  assert.deepEqual(game.project(null).players, [{ energy: 1, points: 0 }, { energy: 3, points: 2 }]);
  assert.throws(() => defineCardGame({ ...definition, initialResources: [{ unknown: 1 }, {}] }), /initial resource/);
  assert.throws(() => defineCardGame({ ...definition, initialResources: [{ energy: -1 }, {}] }), /initial resource/);
});

test("automatic phases run at creation and turn changes through the same authority", () => {
  const definition = {
    ...duel,
    phases: ["draw", "play"],
    actions: [
      { ...duel.actions[0], id: "automaticDraw", phases: ["draw"], automatic: true, limitPerTurn: 1 },
      { id: "begin", phases: ["draw"], automatic: true, when: "result = 1 == 1", effects: [{ type: "advance" }] },
      { ...duel.actions[2], phases: ["play"] },
    ],
  };
  const game = defineCardGame(definition).create(5);
  assert.equal(game.project(0).phase, "play");
  assert.equal(game.project(0).zones["hand:0"].length, 1);
  assert.deepEqual(game.history(0).map(entry => [entry.action, entry.revision, entry.automatic]),
    [["automaticDraw", 0, true], ["begin", 0, true]]);
  assert.throws(() => command(game, 0, "automaticDraw"), /Automatic/);
  command(game, 0, "end");
  assert.equal(game.project(1).phase, "play");
  assert.equal(game.project(1).zones["hand:1"].length, 1);
  assert.deepEqual(game.history(1).slice(-3).map(entry => [entry.action, entry.revision]),
    [["end", 1], ["automaticDraw", 1], ["begin", 1]]);
  conservation(game.inspect());
});

test("automatic failures roll back commands and town effects and loops are bounded", async () => {
  const broken = {
    ...duel, phases: ["play", "resolve"],
    town: { inputs: { signals: "number" }, commands: ["signal"] },
    actions: [
      { ...duel.actions[2], phases: ["play"], effects: [{ type: "town", command: "signal" }, { type: "advance" }] },
      { id: "bad", phases: ["resolve"], automatic: true, when: "result = 1 == 1",
        effects: [{ type: "resource", seat: "player", resource: "energy", value: "result = -100" }] },
    ],
  };
  const town = createSyntheticCardTown({ values: { signals: 0 }, commands: { signal: { signals: 1 } } });
  const game = defineCardGame(broken).create(1, { town }), before = game.inspect();
  assert.equal(game.legal(0).length, 0);
  assert.throws(() => command(game, 0, "end"), /Resource/);
  assert.deepEqual(game.inspect(), before);
  assert.equal(town.read().values.signals, 0);
  const loop = { ...duel, phases: ["play"], victory: [], actions: [{
    id: "loop", phases: ["play"], automatic: true, when: "result = 1 == 1", effects: [{ type: "advance" }],
  }] };
  const limited = defineCardGame(loop).create(1);
  assert.equal(limited.project(null).status, "limit");
  assert.equal(limited.inspect().history.length, 100);
  assert.throws(() => defineCardGame({ ...loop, maxActions: 1000 }).create(1), /chain budget/);
  const report = await runCardExperiments(loop, [
    { name: "one", policy: { kind: "random" } }, { name: "two", policy: { kind: "random" } },
  ], { seeds: [1], maxActions: 4 });
  assert.equal(report.results[0].status, "limit");
  assert.equal(report.results[0].actions, 4);
});

test("card state is typed, instance-specific and evaluated by rules and policies", () => {
  const gameDefinition = {
    ...duel,
    stateProperties: { damage: { type: "number", initial: 0 }, marked: { type: "boolean", initial: false } },
    actions: [...duel.actions, {
      id: "mark", phases: [duel.phases[0]], select: { zone: "hand", seat: "player" },
      when: "result = event_card_state_damage < 2",
      effects: [
        { type: "cardState", property: "damage", value: "result = event_card_state_damage + 1" },
        { type: "cardState", property: "marked", value: "result = 1 == 1" },
      ],
    }],
  };
  const compiled = defineCardGame(gameDefinition), game = compiled.create(1);
  command(game, 0, "draw");
  command(game, 0, "draw");
  const [first, second] = game.project(0).zones["hand:0"];
  command(game, 0, "mark", first.id);
  assert.deepEqual(game.project(0).zones["hand:0"].map(card => card.state),
    [{ damage: 1, marked: true }, { damage: 0, marked: false }]);
  const policy = compiled.policy({ kind: "greedy", rules: {
    mark: [{ rule: "result = event_card_state_damage", weight: 1 }],
  } }, 1);
  assert.equal(policy.decide(game, 0).action.cardId, first.id);
  command(game, 0, "mark", first.id);
  assert.throws(() => command(game, 0, "mark", first.id), /predicate/);
  assert.deepEqual(game.project(1).zones["hand:0"], [{ hidden: true }, { hidden: true }]);
  assert.notEqual(first.id, second.id);
  assert.throws(() => defineCardGame({ ...gameDefinition, properties: { ...duel.properties, state_damage: "number" } }), /conflicts/);
});

test("oversized card selections are rejected before processing", () => {
  const game = defineCardGame(duel).create(1);
  assert.throws(() => game.submit(0, { id: "bad", revision: 0, action: "draw", cardIds: Array(5).fill("card:1") }),
    /Invalid card-game command/);
  assert.equal(game.project(0).revision, 0);
});

test("zone aggregates follow visible cards and never expose hidden property sums", () => {
  const definition = {
    ...duel,
    actions: duel.actions.map(action => action.id === "end" ? {
      ...action, when: "result = event_zone_player_hand_sum_value >= 4 and event_zone_opponent_hand_count == 0",
    } : action),
  };
  const compiled = defineCardGame(definition), game = compiled.create(2);
  assert.equal(game.legal(0).some(move => move.action === "end"), false);
  for (let i = 0; i < 3; i++) command(game, 0, "draw");
  assert.equal(game.legal(0).some(move => move.action === "end"), true);
  const policy = compiled.policy({ kind: "greedy", rules: {
    end: [{ rule: "result = event_zone_player_hand_sum_value", weight: 1 }],
  } }, 0);
  assert.equal(policy.decide(game, 0).action.action, "end");
  const hidden = { ...definition, actions: definition.actions.map(action => action.id === "end" ?
    { ...action, when: "result = event_zone_opponent_hand_sum_value > 0" } : action) };
  assert.throws(() => defineCardGame(hidden), /not defined/);
  const deck = { ...definition, actions: definition.actions.map(action => action.id === "end" ?
    { ...action, when: "result = event_zone_player_deck_sum_value > 0" } : action) };
  assert.throws(() => defineCardGame(deck), /not defined/);
});

test("filtered aggregates support typed card predicates and NPC utility without revealing hidden cards", () => {
  const definition = {
    ...duel,
    aggregates: [
      { id: "expensive", zone: "hand", seat: "player", where: "result = event_card_cost >= event_resource_energy" },
      { id: "value", zone: "hand", seat: "player", where: "result = event_card_cost >= event_resource_energy",
        value: "result = event_card_value" },
    ],
    actions: duel.actions.map(action => action.id === "end" ? {
      ...action, when: "result = event_aggregate_expensive == 1 and event_aggregate_value == 4",
    } : action),
  };
  const compiled = defineCardGame(definition), game = compiled.create(2);
  assert.equal(game.legal(0).some(move => move.action === "end"), false);
  for (let i = 0; i < 3; i++) command(game, 0, "draw");
  assert.equal(game.legal(0).some(move => move.action === "end"), true);
  const policy = compiled.policy({ kind: "greedy", rules: {
    end: [{ rule: "result = event_aggregate_value", weight: 1 }],
  } }, 0);
  assert.equal(policy.decide(game, 0).action.action, "end");
  assert.throws(() => defineCardGame({ ...definition, aggregates: [
    { ...definition.aggregates[0], seat: "opponent" },
  ] }), /not visible/);
  assert.throws(() => defineCardGame({ ...definition, aggregates: [
    { ...definition.aggregates[0], zone: "deck" },
  ] }), /not visible/);
  const extension = { ...pack, contributes: pack.contributes.map(item => {
    if (item.point !== "city.cardGames" || !item.view.actions) return item;
    return { ...item, view: { ...item.view, aggregates: [{ id: "affordable", zone: "hand", seat: "player",
      where: "result = event_card_cost <= event_resource_energy" }],
    actions: item.view.actions.map(action => action.id === "end" ?
      { ...action, when: "result = event_aggregate_affordable > 0" } : action) } };
  }) };
  const contributed = validate(extension, new Set()).cardGames.get("duel");
  assert.equal(defineCardGame(contributed.definition).create(2).legal(0).some(move => move.action === "end"), false);
});

test("legal actions and victory depend on the contributed rules", () => {
  const game = defineCardGame(duel).create(2);
  assert.deepEqual(game.legal(1), []);
  for (let i = 0; i < 3; i++) command(game, 0, "draw");
  const card = game.project(0).zones["hand:0"].find(item => item.definition.properties.value === 4);
  assert.ok(game.legal(0).some(item => item.action === "play" && item.cardId === card.id));
  command(game, 0, "play", card.id);
  assert.equal(game.project(0).status, "finished");
  assert.equal(game.project(0).outcome, 0);
  assert.deepEqual(game.legal(0), []);
  conservation(game.inspect());
});

test("the shared simulation random stream can be resumed without changing its sequence", () => {
  const stream = randomStream(7), original = random(7);
  assert.equal(stream.next(), original());
  const resumed = randomStream(stream.state());
  assert.deepEqual([resumed.next(), resumed.next()], [original(), original()]);
});

test("algorithmic policies use legal actions and projected card properties", () => {
  const definition = defineCardGame(duel), game = definition.create(10);
  for (let i = 0; i < 3; i++) command(game, 0, "draw");
  const greedy = definition.policy({ kind: "multi", rules: {
    play: [{ rule: "result = event_card_value", weight: 2 }, { rule: "result = event_card_cost", weight: -1 }],
    end: [{ rule: "result = -1", weight: 1 }],
  } }, 7);
  const decision = greedy.decide(game, 0);
  const card = game.project(0).zones["hand:0"].find(item => item.id === decision.action.cardId);
  assert.equal(card.definition.properties.value, 4);
  assert.equal(decision.candidates.find(item => item.cardId === card.id).score, 6);
  const a = definition.policy({ kind: "random" }, 17), b = definition.policy({ kind: "random" }, 17);
  assert.deepEqual(Array.from({ length: 10 }, () => a.decide(game, 0).action),
    Array.from({ length: 10 }, () => b.decide(game, 0).action));
});

test("seeded policy games terminate using the production command interface", () => {
  const definition = defineCardGame({ ...duel, victory: [{ when: "result = event_resource_points >= 2", winner: "player" }] });
  for (let seed = 0; seed < 300; seed++) {
    const game = definition.create(seed);
    const policies = [0, 1].map(player => definition.policy({ kind: "priority", priority: { play: 3, draw: 2, end: 1 } }, seed + player));
    while (game.project(null).status === "playing") {
      const { active, revision } = game.project(null);
      const decision = policies[active].decide(game, active);
      assert.ok(decision.action);
      game.submit(active, { id: `c${revision}`, revision, ...decision.action });
    }
    assert.equal(game.project(null).status, "finished");
    conservation(game.inspect());
  }
});

test("repeated swapped experiments report deterministic complete games", async () => {
  const game = validate(pack, new Set()).cardGames.get("duel");
  const players = ["quick", "greedy"].map(name => ({ name, policy: game.strategies[name] }));
  const options = { seeds: Array.from({ length: 500 }, (_, seed) => seed), swap: true };
  const report = await runCardExperiments(game.definition, players, options);
  assert.equal(report.summary.games, 1000);
  assert.equal(report.summary.truncated, false);
  assert.equal(report.summary.firstPlayerWins + report.summary.secondPlayerWins, 1000);
  assert.equal(report.summary.limits, 0);
  assert.equal(report.summary.invariantViolations, 0);
  assert.equal(report.summary.firstPlayerAdvantage, report.summary.firstPlayerWins - report.summary.secondPlayerWins);
  for (const name of ["quick", "greedy"]) {
    const stats = report.summary.strategies[name];
    assert.equal(stats.games, 1000);
    assert.equal(stats.wins + stats.losses + stats.draws, 1000);
  }
  assert.equal(report.summary.totalActions, report.results.reduce((sum, result) => sum + result.actions, 0));
  const replay = await runCardExperiments(game.definition, players, { seeds: [0], swap: true });
  assert.deepEqual(replay.results, report.results.slice(0, 2));
});

test("experiments count gross resource spending, including automatic actions", async () => {
  const definition = { ...duel, victory: [], maxActions: 4, actions: [
    { id: "automatic", phases: ["play"], automatic: true, limitPerTurn: 1, when: "result = 1 == 1",
      effects: [
        { type: "resource", seat: "player", resource: "energy", value: "result = -1" },
        { type: "resource", seat: "player", resource: "energy", value: "result = 1" },
      ] },
    duel.actions.find(action => action.id === "end"),
  ] };
  const report = await runCardExperiments(definition,
    [{ name: "a", policy: { kind: "random" } }, { name: "b", policy: { kind: "random" } }], { seeds: [1] });
  assert.deepEqual(report.results[0].resourcesConsumed, { energy: 2 });
  assert.equal(report.results[0].finalResources[0].energy, 2);
  assert.equal(report.results[0].finalResources[1].energy, 2);
});

test("experiments report rejected town actions without counting them as card usage", async () => {
  const game = validate(intervention, new Set()).cardGames.get("intervention");
  const players = ["first", "aware"].map(name => ({ name, policy: game.strategies[name] }));
  const report = await runCardExperiments(game.definition, players,
    { seeds: [1, 2], environment: { values: { openIssues: 1, signals: 0 }, commands: {} } });
  assert.equal(report.summary.invalidActions, 2);
  assert.equal(report.summary.strategies.first.invalidActions, 2);
  assert.equal(report.summary.strategies.aware.invalidActions, 0);
  for (const result of report.results) {
    assert.equal(result.status, "invalid");
    assert.equal(result.invalidActions, 1);
    assert.match(result.failure, /not authorized/);
    assert.equal(result.actions, 0);
    assert.deepEqual(result.cardUsage, {});
    assert.equal(result.finalResources[0].points, 0);
  }
});

test("experiments can be cancelled and reject unknown definition fields", async () => {
  const game = validate(pack, new Set()).cardGames.get("duel");
  const players = ["quick", "greedy"].map(name => ({ name, policy: game.strategies[name] }));
  const abort = new AbortController();
  const pending = runCardExperiments(game.definition, players, { seeds: Array.from({ length: 1000 }, (_, i) => i), signal: abort.signal });
  setTimeout(() => abort.abort(), 0);
  await assert.rejects(pending, { name: "AbortError" });
  const bad = structuredClone(game.definition);
  bad.zones[0].shuffel = true;
  assert.throws(() => defineCardGame(bad), /unknown zone field/);
});

test("experiments with no legal actions remain cancellable between matches", async () => {
  const definition = { ...duel, victory: [], actions: [{
    id: "blocked", phases: ["play"], when: "result = 1 == 0", effects: [{ type: "advance" }],
  }] };
  const players = [{ name: "a", policy: { kind: "random" } }, { name: "b", policy: { kind: "random" } }];
  const abort = new AbortController();
  const pending = runCardExperiments(definition, players, { seeds: Array.from({ length: 1000 }, (_, i) => i), signal: abort.signal });
  setTimeout(() => abort.abort(), 0);
  await assert.rejects(pending, { name: "AbortError" });
});

test("experiment turn budgets stop automatic chains at the last permitted turn", async () => {
  const definition = { ...duel, victory: [], phases: ["begin", "end"], actions: [
    { id: "begin", phases: ["begin"], automatic: true, when: "result = 1 == 1",
      effects: [{ type: "resource", seat: "player", resource: "points", value: "result = 1" }, { type: "advance" }] },
    { id: "end", phases: ["end"], automatic: true, when: "result = 1 == 1", effects: [{ type: "advance" }] },
  ] };
  const players = [{ name: "a", policy: { kind: "random" } }, { name: "b", policy: { kind: "random" } }];
  const report = await runCardExperiments(definition, players, { seeds: [1], maxTurns: 1 });
  assert.equal(report.results[0].status, "limit");
  assert.equal(report.results[0].turns, 1);
  assert.equal(report.results[0].actions, 2);
  assert.deepEqual(report.results[0].finalResources.map(player => player.points), [1, 0]);
  assert.equal(report.summary.limits, 1);
});

test("matching rules validate and move multiple selected cards atomically", async () => {
  const gameDefinition = validate(combinations, new Set()).cardGames.get("match");
  const compiled = defineCardGame(gameDefinition.definition), game = compiled.create(5);
  const hand = game.project(0).zones["hand:0"];
  const spark = hand.find(card => card.definitionId === "spark");
  const launch = hand.find(card => card.definitionId === "launch");
  const invalid = { id: "bad", revision: 0, action: "pair", cardIds: [spark.id, launch.id] };
  assert.throws(() => game.submit(0, invalid), /predicate/);
  assert.equal(game.project(0).revision, 0);
  const pair = game.legal(0).find(move => move.action === "pair");
  assert.equal(pair.cardIds.length, 2);
  game.submit(0, { id: "good", revision: 0, ...pair });
  assert.equal(game.project(0).zones["mat:0"].length, 2);
  conservation(game.inspect());
  const players = ["first", "valuable"].map(name => ({ name, policy: gameDefinition.strategies[name] }));
  const report = await runCardExperiments(gameDefinition.definition, players, { seeds: [1, 2, 3], swap: true });
  assert.equal(report.summary.firstPlayerWins, 6);
  assert.equal(report.summary.invariantViolations, 0);
});

test("actions target a visible card in another zone and policies evaluate its typed properties", () => {
  const definition = targeting;
  const compiled = defineCardGame(definition), game = compiled.create(5);
  const snapshot = game.project(0), selected = snapshot.zones["hand:0"][0].id, target = snapshot.zones["mat:1"][0].id;
  const move = { action: "strike", cardId: selected, targetId: target };
  assert.deepEqual(game.legal(0), [move]);
  const policy = compiled.policy({ kind: "greedy", rules: { strike: [
    { rule: "result = event_target_value - event_card_value", weight: 1 },
  ] } }, 1);
  const decision = policy.decide(game, 0);
  assert.deepEqual(decision.action, move);
  assert.equal(decision.candidates[0].score, 2);
  const before = game.inspect();
  assert.throws(() => game.submit(0, { id: "bad", revision: 0, ...move, targetId: selected }), /target/);
  assert.deepEqual(game.inspect(), before);
  assert.equal(game.explain(0, { id: "valid", revision: 0, ...move }).valid, true);
  const command = { id: "valid", revision: 0, ...move };
  game.submit(0, command);
  assert.throws(() => game.submit(0, { ...command, targetId: selected }), /Conflicting/);
  assert.equal(game.project(0).zones["discard:1"][0].state.durability, 1);
  assert.equal(game.history(0)[0].targetId, target);
  assert.equal(Object.hasOwn(game.history(1)[0], "targetId"), false);
  const restored = compiled.create(5, { checkpoint: JSON.parse(JSON.stringify(game.checkpoint())) });
  assert.deepEqual(restored.submit(0, command), { revision: 1 });
  const hidden = { ...definition, zones: definition.zones.map(zone => zone.id === "mat" ? { ...zone, visibility: "hidden" } : zone) };
  assert.throws(() => defineCardGame(hidden), /not visible/);
});

test("target enumeration is bounded and skips empty target zones", () => {
  const definition = { ...duel, victory: [], zones: duel.zones.map(zone => zone.id === "hand" ?
    { ...zone, cards: Array(70).fill("small") } : zone).concat([
    { id: "mat", scope: "player", visibility: "public", cards: [] },
  ]), actions: [{ id: "target", phases: ["play"], select: { zone: "hand", seat: "player", count: 4 },
    target: { zone: "mat", seat: "opponent" }, when: "result = 1 == 1", effects: [{ type: "advance" }] }] };
  assert.deepEqual(defineCardGame(definition).create(1).legal(0), []);
  const busy = { ...definition, zones: definition.zones.map(zone => zone.id === "mat" ?
    { ...zone, cards: ["large"] } : zone) };
  assert.throws(() => defineCardGame(busy).create(1).legal(0), /legal action budget/);
});

test("town inputs are revalidated and denied town effects do not spend cards", async () => {
  const definition = validate(intervention, new Set()).cardGames.get("intervention");
  const town = createSyntheticCardTown(definition.environment);
  const compiled = defineCardGame(definition.definition), game = compiled.create(3, { town });
  const action = game.legal(0).find(move => move.action === "signal");
  assert.ok(action);
  town.update({ openIssues: 0 });
  assert.throws(() => game.submit(0, { id: "denied", revision: 0, ...action }), /predicate/);
  assert.equal(game.project(0).zones["hand:0"].length, 1);
  town.update({ openIssues: 1 });
  const rejecting = compiled.create(3, { town: { read: town.read, commit() { throw new Error("Not authorized"); } } });
  const rejectedAction = rejecting.legal(0).find(move => move.action === "signal");
  assert.throws(() => rejecting.submit(0, { id: "rejected", revision: 0, ...rejectedAction }), /Not authorized/);
  assert.equal(rejecting.project(0).zones["hand:0"].length, 1);
  assert.equal(town.read().values.signals, 0);
  game.submit(0, { id: "accepted", revision: 0, ...action });
  assert.equal(town.read().values.signals, 1);
  assert.equal(game.inspect().history[0].town.values.openIssues, 1);
  assert.equal(game.project(0).zones["discard:0"].length, 1);
  const players = ["first", "aware"].map(name => ({ name, policy: definition.strategies[name] }));
  const report = await runCardExperiments(definition.definition, players, { seeds: [1, 2], swap: true, environment: definition.environment });
  assert.equal(report.summary.firstPlayerWins, 4);
});

test("replay and optional child-session controllers submit only projected legal moves", async () => {
  const game = defineCardGame(duel).create(4);
  const client = {
    snapshot: async () => game.project(0),
    legal: async () => ({ actions: game.legal(0) }),
    submit: async command => game.submit(0, command),
  };
  const replay = replayCardController([{ action: "draw" }]);
  await runCardController(client, replay, "recorded");
  assert.equal(replay.remaining, 0);
  const observations = [];
  const child = childSessionCardController({
    async sendAndWait({ prompt }) {
      const observed = JSON.parse(prompt.slice(prompt.indexOf("\n") + 1));
      observations.push(observed);
      const choice = observed.actions.findIndex(action => action.action === "end");
      return { data: { content: JSON.stringify({ choice }) } };
    },
    async abort() {},
  });
  await runCardController(client, child, "child");
  assert.deepEqual(observations[0].snapshot.zones["deck:0"], [{ hidden: true }, { hidden: true }]);
  assert.equal(game.project(0).active, 1);
});

test("an explicitly created Copilot card session is restricted and disposed after its decision", async () => {
  const game = defineCardGame(duel).create(4);
  const client = { snapshot: async () => game.project(0), legal: async () => ({ actions: game.legal(0) }),
    submit: async command => game.submit(0, command) };
  const calls = [], session = {
    sessionId: "card-session",
    async sendAndWait({ prompt }) {
      const observation = JSON.parse(prompt.slice(prompt.indexOf("\n") + 1));
      assert.deepEqual(observation.snapshot.zones["deck:0"], [{ hidden: true }, { hidden: true }, { hidden: true }]);
      return { data: { content: JSON.stringify({ choice: observation.actions.findIndex(action => action.action === "draw") }) } };
    },
    async abort() { calls.push("abort"); },
    async disconnect() { calls.push("disconnect"); },
  };
  const sdk = {
    async createSession(config) {
      assert.deepEqual(config.availableTools, []);
      assert.deepEqual(config.onPermissionRequest(), { kind: "reject" });
      assert.equal(config.enableConfigDiscovery, false);
      return session;
    },
    async deleteSession(id) { calls.push(`delete:${id}`); },
  };
  assert.deepEqual(await runCopilotCardTurn(sdk, client, { id: "copilot" }), { revision: 1 });
  assert.deepEqual(calls, ["disconnect", "delete:card-session"]);
  assert.equal(game.project(0).zones["hand:0"].length, 1);
});

test("a failed Copilot card choice disposes the session without changing the game", async () => {
  const game = defineCardGame(duel).create(4), calls = [];
  const client = { snapshot: async () => game.project(0), legal: async () => ({ actions: game.legal(0) }),
    submit: async command => game.submit(0, command) };
  const sdk = {
    async createSession() { return { sessionId: "bad", async sendAndWait() { return { data: { content: '{"choice":999}' } }; },
      async abort() { calls.push("abort"); }, async disconnect() { calls.push("disconnect"); } }; },
    async deleteSession(id) { calls.push(`delete:${id}`); },
  };
  await assert.rejects(runCopilotCardTurn(sdk, client, { id: "bad" }), /invalid card-game choice/);
  assert.equal(game.inspect().revision, 0);
  assert.deepEqual(calls, ["abort", "disconnect", "delete:bad"]);
});

test("the opt-in Copilot driver completes a turn or reports its action budget", async () => {
  const game = defineCardGame(duel).create(4), sessions = [], disconnected = [], deleted = [];
  const client = { snapshot: async () => game.project(0), legal: async () => ({ actions: game.legal(0) }),
    submit: async command => game.submit(0, command) };
  const sdk = {
    async createSession() {
      const sessionId = `session:${sessions.length}`;
      sessions.push(sessionId);
      return { sessionId, async sendAndWait({ prompt }) {
        const observation = JSON.parse(prompt.slice(prompt.indexOf("\n") + 1));
        const action = observation.snapshot.revision === 0 ? "draw" : "end";
        return { data: { content: JSON.stringify({ choice: observation.actions.findIndex(move => move.action === action) }) } };
      }, async abort() {}, async disconnect() { disconnected.push(sessionId); } };
    },
    async deleteSession(id) { deleted.push(id); },
  };
  await assert.rejects(driveCopilotCardTurn(sdk, client, { id: "limited", maxActions: 1 }), /action budget/);
  assert.equal(game.project(0).revision, 1);
  assert.deepEqual(await driveCopilotCardTurn(sdk, client, { id: "finish" }),
    { actions: 1, revision: 2, status: "playing", active: 1 });
  const otherGame = defineCardGame(duel).create(4);
  const otherClient = { snapshot: async () => otherGame.project(0), legal: async () => ({ actions: otherGame.legal(0) }),
    submit: async command => otherGame.submit(0, command) };
  assert.deepEqual(await driveCopilotCardTurn(sdk, otherClient, { id: "complete" }),
    { actions: 2, revision: 2, status: "playing", active: 1 });
  assert.equal(sessions.length, 4);
  assert.deepEqual(disconnected, sessions);
  assert.deepEqual(deleted, sessions);
  await assert.rejects(driveCopilotCardTurn(sdk, otherClient, { id: "inactive" }), /not active/);
  const aborted = AbortSignal.abort();
  await assert.rejects(driveCopilotCardTurn(sdk, otherClient, { id: "cancelled", signal: aborted }), { name: "AbortError" });
  assert.equal(sessions.length, 4);
});

test("stale controller decisions are rejected without advancing replay", async () => {
  const game = defineCardGame(duel).create(4);
  const client = { snapshot: async () => game.project(0), legal: async () => ({ actions: game.legal(0) }),
    submit: async command => game.submit(0, command) };
  const replay = replayCardController([{ action: "draw" }]);
  const slowClient = { ...client, async submit(command) {
    game.submit(0, { id: "intervening", revision: 0, action: "end" });
    return client.submit(command);
  } };
  await assert.rejects(runCardController(slowClient, replay, "stale"), /Stale/);
  assert.equal(replay.remaining, 1);
  assert.equal(game.project(0).revision, 1);
});
