import assert from "node:assert/strict";
import { test } from "node:test";
import { createCardSupply } from "../src/engine/cards/supply.js";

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
