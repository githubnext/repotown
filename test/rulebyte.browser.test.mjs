import assert from "node:assert/strict";
import { compileRule } from "../src/engine/cards/rulebyte.js";
import { cityTest } from "./city-browser.mjs";

cityTest("RuleByte produces the same result in the browser and Node", async ({ evaluate }) => {
  const source = "result = event_strength * 2 - event_cost";
  const inputs = { event_strength: "number", event_cost: "number" };
  const values = { event_strength: 5, event_cost: 3 };
  const browser = await evaluate(async (_window, rule) => {
    const modulePath = "/engine/modules/cards/rulebyte.js";
    const { compileRule } = await import(modulePath);
    return compileRule(rule.source, rule.inputs, "number")(rule.values);
  }, { source, inputs, values });
  assert.equal(browser, compileRule(source, inputs, "number")(values));
});
