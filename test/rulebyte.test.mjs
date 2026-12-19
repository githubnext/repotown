import assert from "node:assert/strict";
import { test } from "node:test";
import { compileRule } from "../src/engine/cards/rulebyte.js";

test("RuleByte checks typed card inputs and evaluates through TownByte", () => {
  const legal = compileRule("result = event_card_cost <= event_resource and event_owned",
    { event_card_cost: "number", event_resource: "number", event_owned: "boolean" }, "boolean");
  assert.equal(legal({ event_card_cost: 2, event_resource: 3, event_owned: true }), true);
  assert.equal(legal({ event_card_cost: 4, event_resource: 3, event_owned: true }), false);
  assert.throws(() => legal({ event_card_cost: 2, event_resource: 3, event_owned: 1 }), /boolean/);
  assert.throws(() => legal({ event_card_cost: NaN, event_resource: 3, event_owned: true }), /number/);
  const score = compileRule("result = event_strength * 2 - event_cost",
    { event_strength: "number", event_cost: "number" }, "number");
  assert.equal(score({ event_strength: 5, event_cost: 3 }), 7);
});

test("RuleByte rejects type errors and results not defined on every path", () => {
  const inputs = { event_flag: "boolean", event_cost: "number" };
  for (const source of [
    "result = event_flag + 1",
    "result = event_flag < event_cost",
    "if event_cost:\n    result = 1",
    "if event_flag:\n    result = 1",
    "while event_flag:\n    result = 1",
    "result = event_missing",
    "result = 1\nresult = event_flag",
  ]) assert.throws(() => compileRule(source, inputs, "number"), TypeError);
  assert.throws(() => compileRule("result = event_cost", { cost: "number" }, "number"), /input/);
  assert.throws(() => compileRule("event_cost = 1\nresult = event_cost", inputs, "number"), { code: "READ_ONLY" });
});

test("RuleByte preserves trigger execution limits and rejects non-finite results", () => {
  const loop = compileRule("result = 0\nwhile event_flag:\n    result = result + 1", { event_flag: "boolean" }, "number");
  assert.throws(() => loop({ event_flag: true }), { code: "LIMIT" });
  assert.equal(loop({ event_flag: false }), 0);
  const divide = compileRule("result = event_cost / 0", { event_cost: "number" }, "number");
  assert.throws(() => divide({ event_cost: 1 }), /finite/);
  const predicate = compileRule("result = event_cost / 0 > 0", { event_cost: "number" }, "boolean");
  assert.throws(() => predicate({ event_cost: 1 }), { code: "NUMBER" });
});

test("RuleByte compares typed string properties without treating them as numbers", () => {
  const inputs = { event_card_family: "string", event_card2_family: "string" };
  const match = compileRule("result = event_card_family == event_card2_family", inputs, "boolean");
  assert.equal(match({ event_card_family: "spark", event_card2_family: "spark" }), true);
  assert.equal(match({ event_card_family: "spark", event_card2_family: "launch" }), false);
  assert.throws(() => match({ event_card_family: "x", event_card2_family: 1 }), /string/);
  assert.throws(() => compileRule("result = event_card_family + 1", inputs, "number"), /requires numbers/);
});
