import assert from "node:assert/strict";
import { defineCardGame } from "../src/engine/cards/game.js";
import { cityTest } from "./city-browser.mjs";
import { duel } from "./fixtures/card-game.js";
import pack from "../src/engine/cards/resource-duel.json" with { type: "json" };
import combinations from "../src/engine/cards/card-combinations.json" with { type: "json" };
import intervention from "../src/engine/cards/town-intervention.json" with { type: "json" };
import { runCardExperiments } from "../src/engine/cards/experiments.js";
import { validate } from "../src/engine/ui/manifest.js";

cityTest("local card-game worker matches Node and synchronizes private projections", async ({ evaluate }) => {
  const result = await evaluate(async (_window, definition) => {
    const modulePath = "/engine/modules/cards/game-client.js";
    const { spawnCardGame } = await import(modulePath);
    const host = spawnCardGame(definition, 4);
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
  const game = defineCardGame(duel).create(4);
  game.submit(0, { id: "draw", revision: 0, action: "draw" });
  assert.deepEqual(result.own, game.project(0));
  assert.deepEqual(result.other, game.project(1));
  assert.deepEqual(result.watched, result.other);
  assert.deepEqual(result.other.zones["hand:0"], [{ hidden: true }]);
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
    await wait(() => document.querySelector(".card-messages")?.textContent.includes("Opponent won."));
    const status = document.querySelector(".card-messages").textContent;
    control("Close game").click();
    return { advanced: after > before, won: status.includes("Opponent won."), closed: !document.querySelector(".card-controls") };
  });
  assert.deepEqual(result, { advanced: true, won: true, closed: true });
});
