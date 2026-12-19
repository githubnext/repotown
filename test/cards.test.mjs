import assert from "node:assert/strict";
import { test } from "node:test";
import { createCardSupply } from "../src/engine/cards/supply.js";
import { AVATARS, ENGINES } from "../src/engine/catalog.js";
import { validate } from "../src/engine/ui/manifest.js";
import schema from "../src/engine/ui/extension.schema.json" with { type: "json" };
import npcs from "../src/engine/cards/npcs.json" with { type: "json" };
import tiles from "../src/engine/cards/tiles.json" with { type: "json" };
import duel from "../src/engine/cards/resource-duel.json" with { type: "json" };
import { defineCardGame } from "../src/engine/cards/game.js";

function setup(random) {
  const hand = [], zones = new Map([["hand", hand], ["table", []]]);
  const supply = createCardSupply({ catalog: { a: {}, b: {} }, pools: { bag: ["a", "a", "b"] }, zones, random });
  return { hand, ...supply };
}

test("card delivery receipts survive moves and reject conflicting retries before sampling", () => {
  let rolls = 0;
  const { award, draw, remaining, hand } = setup(() => { rolls++; return 0; });
  const reward = { id: "file:1", definitionId: "a", zoneId: "hand", reason: "Filed" };
  const receipt = award(reward);
  assert.equal(hand.pop(), receipt.card);
  assert.equal(award({ ...reward }), receipt);
  assert.equal(hand.length, 0);
  const request = { id: "draw:1", poolId: "bag", zoneId: "hand" };
  const drawn = draw(request);
  assert.equal(draw({ ...request }), drawn);
  assert.equal(drawn.card.definitionId, receipt.card.definitionId);
  assert.notEqual(drawn.card.id, receipt.card.id);
  assert.throws(() => award({ ...reward, definitionId: "b" }), /Conflicting/);
  assert.throws(() => draw({ ...request, zoneId: "table" }), /Conflicting/);
  assert.throws(() => draw({ ...request, id: reward.id }), /Conflicting/);
  assert.throws(() => award({ ...reward, id: "bad", definitionId: "constructor" }), /Unknown card definition/);
  assert.throws(() => draw({ ...request, id: "bad", zoneId: "missing" }), /Unknown card zone/);
  assert.throws(() => draw({ ...request, id: "bad", poolId: "missing" }), /Unknown card pool/);
  assert.deepEqual([rolls, remaining("bag"), hand.length], [1, 2, 1]);
});

test("pool draws consume one selected entry, with neither rerolls nor implicit refills", () => {
  const samples = [NaN, -1, 1, 1 - Number.EPSILON, 0, 0];
  const { draw, remaining, hand } = setup(() => samples.shift());
  const take = id => draw({ id, zoneId: "hand", poolId: "bag" });
  for (let i = 0; i < 3; i++) assert.throws(() => take("first"), /random sample/);
  assert.equal(remaining("bag"), 3);
  assert.equal(take("first").card.definitionId, "b");
  assert.equal(take("second").card.definitionId, "a");
  assert.equal(take("third").card.definitionId, "a");
  const empty = take("fourth");
  assert.equal(empty.empty, true);
  assert.equal(take("fourth"), empty);
  assert.equal(hand.length, 3);
  assert.equal(remaining("bag"), 0);
});

test("built-in decks deal one card for every NPC and every tile kind, each tile drawn on its card", () => {
  const tileKinds = [...schema.definitions.buildingKind.enum, ...schema.definitions.tileKind.anyOf[1].enum];
  /** @type {[object, string[]][]} */
  const packs = [[npcs, [...AVATARS, ...ENGINES]], [tiles, tileKinds]];
  for (const [pack, expected] of packs) {
    const { cards, decks } = validate(pack, new Set());
    const dealt = [...decks.values()].flatMap(deck => deck.cards);
    assert.equal(new Set(dealt).size, dealt.length, `${pack.id} deals a card twice`);
    assert.deepEqual(new Set(dealt), new Set(cards.keys()), `${pack.id} has a card outside its decks`);
    for (const id of expected) assert.ok(cards.has(id), `${pack.id} lacks ${id}`);
  }
  for (const [id, face] of validate(tiles, new Set()).cards) assert.equal(face.tile, id, `${id} renders another tile`);
});

test("card-game contributions reuse card faces and decks and validate strategies", () => {
  const shuffled = { ...duel, contributes: [...duel.contributes].reverse() };
  const game = validate(shuffled, new Set()).cardGames.get("duel");
  assert.equal(game.definition.cards.spark.title, "Spark");
  assert.deepEqual(game.definition.zones[0].cards, ["spark", "surge", "spark", "surge"]);
  const compiled = defineCardGame(game.definition);
  for (const strategy of Object.values(game.strategies)) compiled.policy(strategy, 42);
  const invalid = structuredClone(duel);
  invalid.contributes.at(-1).view.zones[0].deck = "missing";
  assert.throws(() => validate(invalid, new Set()), /invalid deck/);
});
