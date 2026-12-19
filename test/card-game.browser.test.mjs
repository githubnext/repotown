import assert from "node:assert/strict";
import { defineCardGame } from "../src/engine/cards/game.js";
import { cityTest } from "./city-browser.mjs";
import { duel, targeting } from "./fixtures/card-game.js";
import pack from "../src/engine/cards/resource-duel.json" with { type: "json" };
import combinations from "../src/engine/cards/card-combinations.json" with { type: "json" };
import intervention from "../src/engine/cards/town-intervention.json" with { type: "json" };
import { runCardExperiments } from "../src/engine/cards/experiments.js";
import { validate } from "../src/engine/ui/manifest.js";

cityTest("local card-game worker matches Node and synchronizes private projections", async ({ evaluate }) => {
  const result = await evaluate(async (_window, definition) => {
    const modulePath = "/engine/modules/cards/game-client.js";
    const { spawnCardGame } = await import(modulePath);
    const host = spawnCardGame(definition, 4, [null, null], null, { replayIdentitySeed: "parity" });
    await host.ready;
    const first = host.connect(0), second = host.connect(1), updates = [];
    const watch = second.watch(frame => updates.push(frame));
    watch.catch(() => {});
    try {
      const wait = async predicate => {
        for (let i = 0; i < 100; i++) {
          if (predicate()) return;
          await new Promise(resolve => setTimeout(resolve, 10));
        }
        throw new Error("Timed out waiting for card-game worker.");
      };
      await wait(() => updates.length);
      await first.submit({ id: "draw", revision: 0, action: "draw" });
      await wait(() => updates.at(-1).revision === 1);
      return { own: await first.snapshot(), other: await second.snapshot(), watched: updates.at(-1) };
    } finally {
      watch.cancel();
      first.close();
      second.close();
      host.close();
    }
  }, duel);
  const game = defineCardGame(duel).create(4, { replayIdentitySeed: "parity" });
  game.submit(0, { id: "draw", revision: 0, action: "draw" });
  assert.deepEqual(result.own, game.project(0));
  assert.deepEqual(result.other, game.project(1));
  assert.deepEqual(result.watched, result.other);
  assert.deepEqual(result.other.zones["hand:0"], [{ hidden: true }]);
});

cityTest("unseeded games shuffle in the standalone browser worker", async ({ evaluate }) => {
  const result = await evaluate(async (_window, definition) => {
    const modulePath = "/engine/modules/cards/game-client.js";
    const { spawnCardGame } = await import(modulePath);
    const host = spawnCardGame(definition);
    await host.ready;
    const player = host.connect(0);
    try {
      await player.submit({ id: "draw", revision: 0, action: "draw" });
      const snapshot = await player.snapshot();
      return { hand: snapshot.zones["hand:0"].length, deck: snapshot.zones["deck:0"], revision: snapshot.revision };
    } finally { player.close(); host.close(); }
  }, duel);
  assert.deepEqual(result, { hand: 1, deck: [{ hidden: true }, { hidden: true }], revision: 1 });
});

cityTest("standalone browser games restore private checkpoints", async ({ evaluate }) => {
  const result = await evaluate(async (_window, definition) => {
    const modulePath = "/engine/modules/cards/game-client.js";
    const { spawnCardGame, restoreCardGame } = await import(modulePath);
    const first = spawnCardGame(definition);
    await first.ready;
    const player = first.connect(0), command = { id: "draw", revision: 0, action: "draw" };
    await player.submit(command);
    const snapshot = await player.snapshot(), checkpoint = await first.checkpoint();
    player.close();
    first.close();
    const restored = restoreCardGame(checkpoint);
    try {
      await restored.ready;
      const next = restored.connect(0);
      try { return { snapshot, restored: await next.snapshot(), duplicate: await next.submit(command) }; }
      finally { next.close(); }
    } finally { restored.close(); }
  }, duel);
  assert.deepEqual(result.restored, result.snapshot);
  assert.deepEqual(result.duplicate, { revision: 1 });
});

cityTest("zone aggregate rules agree between the worker and server", async ({ evaluate }) => {
  const definition = { ...duel, aggregates: [{
    id: "expensive", zone: "hand", seat: "player", where: "result = event_card_cost >= event_resource_energy",
    value: "result = event_card_value",
  }], actions: duel.actions.map(action => action.id === "end" ? {
    ...action, when: "result = event_aggregate_expensive == 4 and event_zone_opponent_hand_count == 0",
  } : action) };
  const actual = await evaluate(async (_window, data) => {
    const modulePath = "/engine/modules/cards/game-client.js";
    const { spawnCardGame } = await import(modulePath);
    const host = spawnCardGame(data, 2, [null, null], null, { replayIdentitySeed: "parity" });
    await host.ready;
    const player = host.connect(0);
    try {
      for (let revision = 0; revision < 3; revision++)
        await player.submit({ id: `draw:${revision}`, revision, action: "draw" });
      return { snapshot: await player.snapshot(), legal: await player.legal() };
    } finally { player.close(); host.close(); }
  }, definition);
  const game = defineCardGame(definition).create(2, { replayIdentitySeed: "parity" });
  for (let revision = 0; revision < 3; revision++)
    game.submit(0, { id: `draw:${revision}`, revision, action: "draw" });
  assert.deepEqual(actual, { snapshot: game.project(0), legal: { actions: game.legal(0) } });
  assert.ok(actual.legal.actions.some(move => move.action === "end"));
});

cityTest("targeted card rules and policy scores agree between browser and server", async ({ evaluate }) => {
  const policy = { kind: "greedy", rules: { strike: [{ rule: "result = event_target_value - event_card_value", weight: 1 }] } };
  const result = await evaluate(async (_window, data) => {
    const modulePath = "/engine/modules/cards/game-client.js";
    const { spawnCardGame } = await import(modulePath);
    const host = spawnCardGame(data.definition, 5, [data.policy, null], null, { replayIdentitySeed: "target-parity" });
    await host.ready;
    const player = host.connect(0);
    try {
      const legal = await player.legal(), decision = await player.decide();
      const explanation = await player.explain({ id: "move", revision: 0, ...decision.action });
      await player.submit({ id: "move", revision: 0, ...decision.action });
      return { legal, decision, explanation, snapshot: await player.snapshot() };
    } finally { player.close(); host.close(); }
  }, { definition: targeting, policy });
  const compiled = defineCardGame(targeting), game = compiled.create(5, { replayIdentitySeed: "target-parity" });
  const legal = { actions: game.legal(0) }, decision = { ...compiled.policy(policy, "5:policy:0").decide(game, 0), revision: 0 };
  const explanation = game.explain(0, { id: "move", revision: 0, ...decision.action });
  game.submit(0, { id: "move", revision: 0, ...decision.action });
  assert.deepEqual(result, { legal, decision, explanation, snapshot: game.project(0) });
});

cityTest("shared game state and policy evaluation agree between browser and server", async ({ evaluate }) => {
  const definition = { ...duel, gameProperties: { count: { type: "number", initial: 0 } }, victory: [],
    actions: [{ id: "increment", phases: ["play"], when: "result = event_game_count < 2",
      effects: [{ type: "gameState", property: "count", value: "result = event_game_count + 1" }] }] };
  const policy = { kind: "greedy", rules: { increment: [{ rule: "result = event_game_count", weight: 1 }] } };
  const actual = await evaluate(async (_window, data) => {
    const modulePath = "/engine/modules/cards/game-client.js";
    const { spawnCardGame } = await import(modulePath);
    const host = spawnCardGame(data.definition, 5, [data.policy, null], null, { replayIdentitySeed: "state-parity" });
    await host.ready;
    const player = host.connect(0);
    try {
      await player.submit({ id: "increment", revision: 0, action: "increment" });
      return { snapshot: await player.snapshot(), decision: await player.decide() };
    } finally { player.close(); host.close(); }
  }, { definition, policy });
  const compiled = defineCardGame(definition), game = compiled.create(5, { replayIdentitySeed: "state-parity" });
  game.submit(0, { id: "increment", revision: 0, action: "increment" });
  assert.deepEqual(actual, { snapshot: game.project(0), decision: { ...compiled.policy(policy, "5:policy:0").decide(game, 0), revision: 1 } });
});

cityTest("string game state effects agree between browser and server", async ({ evaluate }) => {
  const definition = { ...duel, properties: { ...duel.properties, suit: "string" },
    cards: Object.fromEntries(Object.entries(duel.cards).map(([id, card]) =>
      [id, { ...card, properties: { ...card.properties, suit: "copper" } }])),
    zones: duel.zones.map(zone => zone.id === "hand" ? { ...zone, cards: ["small"] } : zone),
    gameProperties: { last: { type: "string", initial: "none" } }, victory: [],
    actions: [{ id: "mark", phases: ["play"], select: { zone: "hand", seat: "player" },
      when: "result = 1 == 1", effects: [{ type: "gameState", property: "last", value: "result = event_card_suit" }] }] };
  const actual = await evaluate(async (_window, data) => {
    const modulePath = "/engine/modules/cards/game-client.js";
    const { spawnCardGame } = await import(modulePath);
    const host = spawnCardGame(data, 5, [null, null], null, { replayIdentitySeed: "string-parity" });
    await host.ready;
    const player = host.connect(0);
    try {
      const { actions } = await player.legal();
      await player.submit({ id: "mark", revision: 0, ...actions[0] });
      return await player.snapshot();
    } finally { player.close(); host.close(); }
  }, definition);
  const game = defineCardGame(definition).create(5, { replayIdentitySeed: "string-parity" });
  game.submit(0, { id: "mark", revision: 0, ...game.legal(0)[0] });
  assert.deepEqual(actual, game.project(0));
  assert.equal(actual.gameState.last, "copper");
});

cityTest("card control transfers agree between browser and server", async ({ evaluate }) => {
  const definition = { ...targeting, actions: [{ id: "take", phases: ["play"],
    target: { zone: "mat", seat: "opponent" }, when: "result = event_target_meta_owner == event_opponent",
    effects: [{ type: "cardControl", card: "target", owner: "player", controller: "none" }] }] };
  const actual = await evaluate(async (_window, data) => {
    const modulePath = "/engine/modules/cards/game-client.js";
    const { spawnCardGame } = await import(modulePath);
    const host = spawnCardGame(data, 5, [null, null], null, { replayIdentitySeed: "control-parity" });
    await host.ready;
    const player = host.connect(0);
    try {
      const { actions } = await player.legal();
      await player.submit({ id: "take", revision: 0, ...actions[0] });
      return { snapshot: await player.snapshot(), legal: await player.legal() };
    } finally { player.close(); host.close(); }
  }, definition);
  const game = defineCardGame(definition).create(5, { replayIdentitySeed: "control-parity" });
  game.submit(0, { id: "take", revision: 0, ...game.legal(0)[0] });
  assert.deepEqual(actual, { snapshot: game.project(0), legal: { actions: game.legal(0) } });
  assert.equal(actual.snapshot.zones["mat:1"][0].controller, null);
});

cityTest("player targets agree between browser and server", async ({ evaluate }) => {
  const definition = { ...duel, victory: [], actions: [{
    id: "tax", phases: ["play"], target: { kind: "player", seat: "any" },
    when: "result = event_target_resource_energy > 0",
    effects: [{ type: "resource", seat: "target", resource: "energy", value: "result = -1" }],
  }] };
  const policy = { kind: "greedy", rules: { tax: [{ rule: "result = event_target_resource_energy", weight: 1 }] } };
  const actual = await evaluate(async (_window, data) => {
    const modulePath = "/engine/modules/cards/game-client.js";
    const { spawnCardGame } = await import(modulePath);
    const host = spawnCardGame(data.definition, 5, [data.policy, null], null, { replayIdentitySeed: "seat-parity" });
    await host.ready;
    const player = host.connect(0);
    try {
      await player.submit({ id: "tax", revision: 0, action: "tax", targetId: "seat:1" });
      return { snapshot: await player.snapshot(), decision: await player.decide() };
    } finally { player.close(); host.close(); }
  }, { definition, policy });
  const compiled = defineCardGame(definition), game = compiled.create(5, { replayIdentitySeed: "seat-parity" });
  game.submit(0, { id: "tax", revision: 0, action: "tax", targetId: "seat:1" });
  assert.deepEqual(actual, { snapshot: game.project(0), decision: { ...compiled.policy(policy, "5:policy:0").decide(game, 0), revision: 1 } });
});

cityTest("stalled browser experiments can be cancelled", async ({ evaluate }) => {
  const definition = { ...duel, victory: [], actions: [{
    id: "blocked", phases: ["play"], when: "result = 1 == 0", effects: [{ type: "advance" }],
  }] };
  const result = await evaluate(async (_window, data) => {
    const modulePath = "/engine/modules/cards/experiment-client.js";
    const { startCardExperiments } = await import(modulePath);
    const players = [{ name: "a", policy: { kind: "random" } }, { name: "b", policy: { kind: "random" } }];
    const job = startCardExperiments(data, players, { seeds: Array.from({ length: 1000 }, (_, i) => i) });
    job.cancel();
    try { await job.result; return "completed"; } catch (error) { return error.name; }
  }, definition);
  assert.equal(result, "AbortError");
});

cityTest("automatic turn budgets agree between browser and server experiments", async ({ evaluate }) => {
  const definition = { ...duel, victory: [], phases: ["begin", "end"], actions: [
    { id: "begin", phases: ["begin"], automatic: true, when: "result = 1 == 1",
      effects: [{ type: "resource", seat: "player", resource: "points", value: "result = 1" }, { type: "advance" }] },
    { id: "end", phases: ["end"], automatic: true, when: "result = 1 == 1", effects: [{ type: "advance" }] },
  ] };
  const players = [{ name: "a", policy: { kind: "random" } }, { name: "b", policy: { kind: "random" } }];
  const options = { seeds: [1], maxTurns: 1 };
  const actual = await evaluate(async (_window, data) => {
    const modulePath = "/engine/modules/cards/experiment-client.js";
    const { startCardExperiments } = await import(modulePath);
    return await startCardExperiments(data.definition, data.players, data.options).result;
  }, { definition, players, options });
  assert.deepEqual(actual, await runCardExperiments(definition, players, options));
  assert.equal(actual.results[0].turns, 1);
});

cityTest("the card table displays and submits the selected target", async ({ evaluate }) => {
  const result = await evaluate(async ({ document }, definition) => {
    const modulePath = "/engine/modules/cards/match.js";
    const { createCardMatch } = await import(modulePath);
    const box = document.createElement("div");
    box.style.cssText = "width:800px;height:600px";
    document.body.append(box);
    const match = createCardMatch({ id: "target", map: box,
      game: { definition, strategies: { random: { kind: "random" } } }, strategy: "random", seed: 5,
      changed() {}, onClose() {} });
    const wait = async predicate => {
      for (let i = 0; i < 200; i++) {
        const value = await predicate();
        if (value) return value;
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      throw new Error("Targeted card action did not become ready.");
    };
    try {
      await match.ready;
      const button = await wait(() => [...box.querySelectorAll(".card-controls button")]
        .find(item => item.textContent.startsWith("Strike")));
      const label = button.textContent;
      button.click();
      const inspected = await wait(async () => {
        try {
          const value = await match.inspect();
          return value.snapshot?.revision === 1 && value;
        } catch (error) {
          if (!error.message.includes("changed during inspection")) throw error;
          return false;
        }
      });
      return { label, durability: inspected.snapshot.zones["discard:1"][0].state.durability };
    } finally { match.close(); box.remove(); }
  }, targeting);
  assert.deepEqual(result, { label: "Strike · Small → Large", durability: 1 });
});

cityTest("the card table labels and submits player targets", async ({ evaluate }) => {
  const definition = { ...duel, victory: [], actions: [{
    id: "tax", phases: ["play"], target: { kind: "player", seat: "any" },
    when: "result = event_target_resource_energy > 0",
    effects: [{ type: "resource", seat: "target", resource: "energy", value: "result = -1" }],
  }] };
  const result = await evaluate(async ({ document }, data) => {
    const modulePath = "/engine/modules/cards/match.js";
    const { createCardMatch } = await import(modulePath);
    const box = document.createElement("div");
    box.style.cssText = "width:800px;height:600px";
    document.body.append(box);
    const match = createCardMatch({ id: "target-seat", map: box,
      game: { definition: data, strategies: { random: { kind: "random" } } }, strategy: "random", seed: 5,
      changed() {}, onClose() {} });
    const wait = async predicate => {
      for (let i = 0; i < 200; i++) {
        const value = await predicate();
        if (value) return value;
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      throw new Error("Player-targeted card action did not become ready.");
    };
    try {
      await match.ready;
      const button = await wait(() => [...box.querySelectorAll(".card-controls button")]
        .find(item => item.textContent === "Tax → Opponent"));
      button.click();
      const inspected = await wait(async () => {
        try {
          const value = await match.inspect();
          return value.snapshot?.revision === 1 && value;
        } catch (error) {
          if (!error.message.includes("changed during inspection")) throw error;
          return false;
        }
      });
      return inspected.snapshot.players.map(player => player.energy);
    } finally { match.close(); box.remove(); }
  }, definition);
  assert.deepEqual(result, [2, 1]);
});

cityTest("Clover diagnostics explain contributed card targets", async ({ evaluate }) => {
  const extension = { version: 1, id: "test.targets", contributes: [
    { id: "small", point: "city.cards", view: { title: "Small" } },
    { id: "large", point: "city.cards", view: { title: "Large" } },
    { id: "game", point: "city.cardGames", view: {
      title: "Target demo", properties: targeting.properties, stateProperties: targeting.stateProperties,
      cardProperties: { small: targeting.cards.small.properties, large: targeting.cards.large.properties },
      zones: targeting.zones, resources: targeting.resources, phases: targeting.phases, actions: targeting.actions,
      victory: targeting.victory, strategies: { random: { kind: "random" } },
    } },
  ] };
  validate(extension, new Set());
  const result = await evaluate(async ({ RepoTown, town }, extension) => {
    const viewer = town.viewer, handle = viewer.ui.install(extension);
    await handle.ready;
    try {
      await viewer.cards.playGame("test.targets:game", "random", 5);
      for (let i = 0; i < 200; i++) {
        const info = await RepoTown.query(viewer.debugId, { what: "cardGame", ref: "test.targets:game" });
        const move = info.match?.legal?.[0];
        if (move) {
          const valid = await RepoTown.query(viewer.debugId, { what: "cardGameExplain", action: move.action,
            cards: [move.cardId], target: move.targetId });
          const invalid = await RepoTown.query(viewer.debugId, { what: "cardGameExplain", action: move.action,
            cards: [move.cardId], target: move.cardId });
          return { valid: valid.valid, invalid: invalid.valid, reason: invalid.reason };
        }
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      throw new Error("Targeted card-game diagnostics did not become ready.");
    } finally { viewer.cards.stopGame(); await handle.dispose(); }
  }, extension);
  assert.equal(result.valid, true);
  assert.equal(result.invalid, false);
  assert.match(result.reason, /target/);
});

cityTest("configured turn orders agree between browser and server", async ({ evaluate }) => {
  const definition = { ...duel, victory: [], turnOrder: [1, 0, 0], initialResources: [{ energy: 1 }, { points: 2 }],
    actions: [duel.actions.find(action => action.id === "end")] };
  const actual = await evaluate(async (_window, data) => {
    const modulePath = "/engine/modules/cards/game-client.js";
    const { spawnCardGame } = await import(modulePath);
    const host = spawnCardGame(data, 7, [null, null], null, { replayIdentitySeed: "order-parity" });
    await host.ready;
    const first = host.connect(0), second = host.connect(1);
    try {
      await second.submit({ id: "end:0", revision: 0, action: "end" });
      await first.submit({ id: "end:1", revision: 1, action: "end" });
      return await first.snapshot();
    } finally { first.close(); second.close(); host.close(); }
  }, definition);
  const game = defineCardGame(definition).create(7, { replayIdentitySeed: "order-parity" });
  game.submit(1, { id: "end:0", revision: 0, action: "end" });
  game.submit(0, { id: "end:1", revision: 1, action: "end" });
  assert.deepEqual(actual, game.project(0));
  assert.equal(actual.active, 0);
});

cityTest("the local NPC completes consecutive configured turns", async ({ evaluate }) => {
  const definition = { ...duel, victory: [], turnOrder: [1, 1, 0],
    actions: [duel.actions.find(action => action.id === "end")] };
  const result = await evaluate(async ({ document }, data) => {
    const modulePath = "/engine/modules/cards/match.js";
    const { createCardMatch } = await import(modulePath);
    const box = document.createElement("div");
    box.style.cssText = "width:800px;height:600px";
    document.body.append(box);
    const match = createCardMatch({ id: "order", map: box,
      game: { definition: data, strategies: { random: { kind: "random" } } }, strategy: "random", seed: 5,
      changed() {}, onClose() {} });
    try {
      await match.ready;
      for (let i = 0; i < 200; i++) {
        try {
          const value = await match.inspect();
          if (value.snapshot?.active === 0) return { turn: value.snapshot.turn, revision: value.snapshot.revision };
        } catch (error) {
          if (!error.message.includes("changed during inspection")) throw error;
        }
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      throw new Error("Consecutive NPC turns did not finish.");
    } finally { match.close(); box.remove(); }
  }, definition);
  assert.deepEqual(result, { turn: 3, revision: 2 });
});

cityTest("automatic turn transitions agree between browser and server", async ({ evaluate }) => {
  const definition = { ...duel, phases: ["draw", "play"], actions: [
    { ...duel.actions[0], id: "automaticDraw", phases: ["draw"], automatic: true, limitPerTurn: 1 },
    { id: "begin", phases: ["draw"], automatic: true, when: "result = 1 == 1", effects: [{ type: "advance" }] },
    { ...duel.actions[2], phases: ["play"] },
  ] };
  const actual = await evaluate(async (_window, data) => {
    const modulePath = "/engine/modules/cards/game-client.js";
    const { spawnCardGame } = await import(modulePath);
    const host = spawnCardGame(data, 7, [null, null], null, { replayIdentitySeed: "auto-parity" });
    await host.ready;
    const player = host.connect(0);
    try {
      await player.submit({ id: "end", revision: 0, action: "end" });
      return { snapshot: await player.snapshot(), history: await player.history() };
    } finally { player.close(); host.close(); }
  }, definition);
  const game = defineCardGame(definition).create(7, { replayIdentitySeed: "auto-parity" });
  game.submit(0, { id: "end", revision: 0, action: "end" });
  assert.deepEqual(actual, { snapshot: game.project(0), history: { entries: game.history(0) } });
});

cityTest("the city worker serves authoritative card games to assigned seats", async ({ evaluate }) => {
  const result = await evaluate(async ({ RepoTown }, definition) => {
    const host = RepoTown.spawn({ data: { name: "sample/cards", issues: [], pulls: [], people: [] },
      cardGames: [{ id: "duel", definition, seed: 8, replayIdentitySeed: "city-parity" }] });
    await host.ready;
    const first = host.connect({ id: "first", cardSeats: { duel: 0 } });
    const second = host.connect({ id: "second", cardSeats: { duel: 1 } });
    try {
      await Promise.all([first.ready, second.ready]);
      await first.cardGame("duel").submit({ id: "draw", revision: 0, action: "draw" });
      return { own: await first.cardGame("duel").snapshot(), other: await second.cardGame("duel").snapshot() };
    } finally { first.close(); second.close(); host.terminate(); }
  }, duel);
  const game = defineCardGame(duel).create(8, { replayIdentitySeed: "city-parity" });
  game.submit(0, { id: "draw", revision: 0, action: "draw" });
  assert.deepEqual(result, { own: game.project(0), other: game.project(1) });
});

cityTest("trusted hosts register independent games without restarting the City worker", async ({ evaluate }) => {
  const result = await evaluate(async ({ RepoTown }, definition) => {
    const host = RepoTown.spawn({ data: { name: "sample/cards", issues: [], pulls: [], people: [] } });
    await host.ready;
    const client = host.connect({ id: "player", cardSeats: { first: 0, second: 0 } });
    try {
      await client.ready;
      await host.registerCardGame({ id: "first", definition, seed: 1 });
      await client.cardGame("first").submit({ id: "draw", revision: 0, action: "draw" });
      await host.registerCardGame({ id: "second", definition, seed: 2 });
      let duplicateRejected = false;
      try { await host.registerCardGame({ id: "first", definition, seed: 3 }); } catch { duplicateRejected = true; }
      return { duplicateRejected, first: (await client.cardGame("first").snapshot()).revision,
        second: (await client.cardGame("second").snapshot()).revision };
    } finally { client.close(); host.terminate(); }
  }, duel);
  assert.deepEqual(result, { duplicateRejected: true, first: 1, second: 0 });
});

cityTest("a private host checkpoint restores a City-worker game after restart", async ({ evaluate }) => {
  const result = await evaluate(async ({ RepoTown }, definition) => {
    const data = { name: "sample/cards", issues: [], pulls: [], people: [] };
    const command = { id: "draw", revision: 0, action: "draw" };
    const first = RepoTown.spawn({ data, cardGames: [{ id: "duel", definition }] });
    await first.ready;
    const before = first.connect({ id: "player", cardSeats: { duel: 0 } });
    await before.ready;
    const game = before.cardGame("duel");
    await game.submit(command);
    const snapshot = await game.snapshot(), checkpoint = await first.cardGameCheckpoint("duel");
    before.close();
    first.terminate();
    const second = RepoTown.spawn({ data, cardGames: [{ id: "duel", checkpoint }] });
    try {
      await second.ready;
      const after = second.connect({ id: "player", cardSeats: { duel: 0 } });
      try {
        await after.ready;
        const recovered = after.cardGame("duel");
        return { snapshot, restored: await recovered.snapshot(), duplicate: await recovered.submit(command) };
      } finally { after.close(); }
    } finally { second.terminate(); }
  }, duel);
  assert.deepEqual(result.restored, result.snapshot);
  assert.deepEqual(result.duplicate, { revision: 1 });
});

cityTest("the browser City worker applies host-authorized live-town card effects", async ({ evaluate }) => {
  const definition = validate(intervention, new Set()).cardGames.get("intervention").definition;
  const result = await evaluate(async ({ RepoTown }, definition) => {
    const host = RepoTown.spawn({ data: { name: "sample/cards", issues: [{ id: "i1", state: "open" }], pulls: [], people: [] },
      cardGames: [{ id: "town", definition, seed: 4, cityTown: {
        inputs: { openIssues: { kind: "issue", state: "open" }, signals: { value: 0 } },
        events: { signal: "cardgame:signal" },
      } }] });
    await host.ready;
    const client = host.connect({ id: "player", cardSeats: { town: 0 } });
    try {
      await client.ready;
      const events = [];
      client.on("cardgame:signal", event => events.push(event));
      const game = client.cardGame("town"), move = (await game.legal()).actions.find(action => action.action === "signal");
      await client.transact([{ op: "merge", key: "issues/i1", value: { state: "closed" } }]);
      let rejected = false;
      try { await game.submit({ id: "closed", revision: 0, ...move }); } catch { rejected = true; }
      const afterRejection = await game.snapshot();
      await client.transact([{ op: "merge", key: "issues/i1", value: { state: "open" } }]);
      await game.submit({ id: "open", revision: 0, ...move });
      for (let i = 0; i < 200 && !events.length; i++) await new Promise(resolve => setTimeout(resolve, 10));
      return { rejected, revision: afterRejection.revision, event: events[0]?.cardCommand, outcome: (await game.snapshot()).outcome };
    } finally { client.close(); host.terminate(); }
  }, definition);
  assert.deepEqual(result, { rejected: true, revision: 0, event: "signal", outcome: 0 });
});

cityTest("a connected card table submits to the city authority and advances its configured NPC", async ({ evaluate }) => {
  const game = validate(pack, new Set()).cardGames.get("duel");
  const result = await evaluate(async ({ RepoTown, document }, data) => {
    const id = "sample.resource-duel:duel";
    const host = RepoTown.spawn({ data: { name: "sample/cards", issues: [], pulls: [], people: [] },
      cardGames: [{ id, definition: data.definition, seed: 4, controllers: [null, data.strategy] }] });
    await host.ready;
    const first = host.connect({ id: "first", cardSeats: { [id]: 0 } });
    const second = host.connect({ id: "second", cardSeats: { [id]: 1 } });
    await Promise.all([first.ready, second.ready]);
    const box = document.createElement("div");
    box.style.cssText = "width:800px;height:600px";
    document.body.append(box);
    const viewer = RepoTown.view(box, null, { world: first, renderer: "none" });
    const extension = viewer.ui.install(data.pack);
    await extension.ready;
    const wait = async predicate => {
      for (let i = 0; i < 300; i++) {
        if (await predicate()) return;
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      throw new Error("Timed out waiting for connected card table.");
    };
    const button = label => [...box.querySelectorAll(".card-controls button")].find(item => item.textContent === label);
    try {
      await viewer.cards.playGame(id, null);
      await wait(() => button("Draw"));
      button("Draw").click();
      await wait(async () => (await first.cardGame(id).snapshot()).revision === 1);
      await wait(async () => (await RepoTown.query(viewer.debugId, { what: "cardGame", ref: id })).match?.snapshot?.revision === 1);
      const catalog = RepoTown.query(viewer.debugId, { what: "cardGames" });
      const diagnostic = await RepoTown.query(viewer.debugId, { what: "cardGame", ref: id });
      const explanation = await RepoTown.query(viewer.debugId, { what: "cardGameExplain", action: "play" });
      const hidden = (await second.cardGame(id).snapshot()).zones["hand:0"];
      viewer.cards.stopGame();
      await viewer.cards.playGame(id, null);
      await wait(() => button("Draw") && !button("Draw").disabled);
      button("Draw").click();
      await wait(async () => (await first.cardGame(id).snapshot()).revision === 2);
      await wait(() => button("End") && !button("End").disabled);
      button("End").click();
      await wait(async () => {
        const snapshot = await first.cardGame(id).snapshot();
        return snapshot.revision > 3 && (snapshot.active === 0 || snapshot.status !== "playing");
      });
      return { hidden, revision: (await second.cardGame(id).snapshot()).revision, catalog,
        ownHand: diagnostic.match.snapshot.zones["hand:0"], legal: diagnostic.match.legal, history: diagnostic.match.history, explanation };
    } finally { viewer.destroy(); box.remove(); first.close(); second.close(); host.terminate(); }
  }, { pack, definition: game.definition, strategy: game.strategies.quick });
  assert.deepEqual(result.hidden, [{ hidden: true }]);
  assert.ok(result.revision > 3);
  assert.equal(result.catalog.active, "sample.resource-duel:duel");
  assert.equal(result.catalog.items[0].title, "Resource duel");
  assert.equal(result.ownHand.length, 1);
  assert.ok(result.legal.some(move => move.action === "end"));
  assert.equal(result.history[0].action, "draw");
  assert.equal(result.explanation.valid, false);
  assert.match(result.explanation.reason, /Select/);
});

cityTest("card policy diagnostics inspect only the viewer's active policy", async ({ evaluate }) => {
  const game = validate(pack, new Set()).cardGames.get("duel");
  const result = await evaluate(async ({ RepoTown, document }, data) => {
    const id = "sample.resource-duel:duel";
    const host = RepoTown.spawn({ data: { name: "sample/cards", issues: [], pulls: [], people: [] },
      cardGames: [{ id, definition: data.definition, seed: 4, controllers: [data.strategy, null] }] });
    await host.ready;
    const client = host.connect({ id: "policy", cardSeats: { [id]: 0 } });
    await client.ready;
    const box = document.createElement("div");
    box.style.cssText = "width:800px;height:600px";
    document.body.append(box);
    const viewer = RepoTown.view(box, null, { world: client, renderer: "none" });
    const extension = viewer.ui.install(data.pack);
    await extension.ready;
    try {
      await viewer.cards.playGame(id, null);
      let decision;
      for (let i = 0; i < 200; i++) {
        const info = await RepoTown.query(viewer.debugId, { what: "cardGame", ref: id });
        if (info.match?.ready) {
          decision = await RepoTown.query(viewer.debugId, { what: "cardGameDecision" });
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      if (!decision) throw new Error("Policy diagnostic did not become ready.");
      const repeated = await RepoTown.query(viewer.debugId, { what: "cardGameDecision" });
      const acted = await client.cardGame(id).act({ id: "step", revision: 0 });
      return { decision, repeated, acted };
    } finally { viewer.destroy(); box.remove(); client.close(); host.terminate(); }
  }, { pack, definition: game.definition, strategy: game.strategies.quick });
  assert.deepEqual(result.decision, result.repeated);
  assert.deepEqual(result.decision.action, result.acted.action);
  assert.deepEqual(result.decision.candidates, result.acted.candidates);
});

cityTest("browser-worker NPC experiments match Node on the same seeds", async ({ evaluate }) => {
  const options = { seeds: [1, 2, 3, 4], swap: true };
  const result = await evaluate(async ({ town }, data) => {
    const handle = town.viewer.ui.install(data.pack);
    await handle.ready;
    try {
      return await town.viewer.cards.experiment("sample.resource-duel:duel", ["quick", "greedy"], data.options).result;
    } finally { await handle.dispose(); }
  }, { pack, options });
  const game = validate(pack, new Set()).cardGames.get("duel");
  const players = ["quick", "greedy"].map(name => ({ name, policy: game.strategies[name] }));
  assert.deepEqual(result, await runCardExperiments(game.definition, players, options));
});

cityTest("combination and town intervention experiments run offline in a worker", async ({ evaluate }) => {
  const results = await evaluate(async ({ town }, packs) => {
    const handles = packs.map(pack => town.viewer.ui.install(pack));
    await Promise.all(handles.map(handle => handle.ready));
    try {
      return await Promise.all([
        town.viewer.cards.experiment("sample.combinations:match", ["first", "valuable"], { seeds: [1, 2], swap: true }).result,
        town.viewer.cards.experiment("sample.town-intervention:intervention", ["first", "aware"], { seeds: [1, 2], swap: true }).result,
      ]);
    } finally { await Promise.all(handles.map(handle => handle.dispose())); }
  }, [combinations, intervention]);
  assert.deepEqual(results.map(result => result.summary.firstPlayerWins), [4, 4]);
  assert.deepEqual(results.map(result => result.summary.invariantViolations), [0, 0]);
  const definitions = [
    { pack: combinations, id: "match", strategies: ["first", "valuable"] },
    { pack: intervention, id: "intervention", strategies: ["first", "aware"] },
  ];
  for (const [index, entry] of definitions.entries()) {
    const game = validate(entry.pack, new Set()).cardGames.get(entry.id);
    const players = entry.strategies.map(name => ({ name, policy: game.strategies[name] }));
    assert.deepEqual(results[index], await runCardExperiments(game.definition, players,
      { seeds: [1, 2], swap: true, environment: game.environment }));
  }
});

cityTest("a card-game extension can be installed, started and reloaded", async ({ evaluate }) => {
  const result = await evaluate(async ({ town }, extension) => {
    const { ui, cards } = town.viewer, handle = ui.install(extension);
    await handle.ready;
    const id = "sample.resource-duel:duel";
    const initial = cards.games().find(game => game.id === id);
    const session = cards.startGame(id, 4);
    await session.ready;
    const client = session.connect(0);
    await client.submit({ id: "draw", revision: 0, action: "draw" });
    const before = await client.snapshot();
    const edited = structuredClone(extension);
    edited.contributes.find(item => item.id === "spark").view.title = "Revised spark";
    await handle.reload(edited);
    const current = cards.games().find(game => game.id === id);
    const stillPinned = await client.snapshot();
    client.close();
    session.close();
    await handle.dispose();
    return { title: initial.title, strategies: Object.keys(initial.strategies), edited: current.definition.cards.spark.title,
      same: JSON.stringify(before) === JSON.stringify(stillPinned), removed: !cards.games().some(game => game.id === id) };
  }, pack);
  assert.deepEqual(result, { title: "Resource duel", strategies: ["quick", "greedy"], edited: "Revised spark", same: true, removed: true });
});

cityTest("a player can start a contributed game and play a local NPC while the town advances", async ({ evaluate, navigate }) => {
  const config = { data: { name: "sample/card-table", planetariums: [{ id: "cardtable", name: "Card table", contributes: pack.contributes }] } };
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify(config))}`);
  const result = await evaluate(async window => {
    const { town, document, RepoTown } = window, viewer = town.viewer;
    await viewer.planetariums.ready;
    viewer.inspect("cardtable");
    const wait = async predicate => {
      for (let i = 0; i < 250; i++) {
        if (predicate()) return;
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      throw new Error(`Timed out: ${document.body.innerText}`);
    };
    const play = document.querySelector('[data-card-game="cardtable:duel"]');
    play.click();
    const control = label => [...document.querySelectorAll(".card-controls button")].find(button => button.textContent === label);
    await wait(() => control("Draw"));
    control("Draw").click();
    await wait(() => document.querySelector(".card-bottom .card-face"));
    const before = viewer.world.time;
    RepoTown.advanceTime("town", { wall: 1 });
    await new Promise(resolve => window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)));
    const after = viewer.world.time;
    await wait(() => control("End") && !control("End").disabled);
    control("End").click();
    await wait(() => {
      const text = document.querySelector(".card-messages")?.textContent ?? "";
      return text.includes("Opponent won.") ||
        text.includes("Your turn") && !text.includes("Opponent: Energy 3, Points 0");
    });
    const status = document.querySelector(".card-messages").textContent;
    control("Close game").click();
    return { advanced: after > before, opponentPlayed: !status.includes("Opponent: Energy 3, Points 0"),
      closed: !document.querySelector(".card-controls") };
  });
  assert.deepEqual(result, { advanced: true, opponentPlayed: true, closed: true });
});
