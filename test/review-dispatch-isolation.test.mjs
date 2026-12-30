import assert from "node:assert/strict";
import test from "node:test";
import SCRIPTS from "../src/engine/scripts.js";

// Scripts are built in: subscribe one before world.js copies its handlers, so keep other imports dynamic.
const heard = [];
SCRIPTS.greeter.on["review:dispatch"] = (_npc, event) => heard.push(event);
const { createWorld } = await import("../src/engine/world.js");
const { emptyCity, saveOf } = await import("../src/engine/picker.js");
const { STARTERS } = await import("../src/engine/playbooks/manifest.js");

test("observing dispatch reaches no NPC script and changes no event, outcome or random stream", () => {
  const run = observe => {
    const world = createWorld({ ...emptyCity("sample/review"),
      people: [{ id: "a", avatar: "ducky", script: "greeter" }, { id: "b", avatar: "mona" }],
      pulls: [{ id: "p", author: "copilot", checks: "success" }] },
    { step: 1 / 72, seed: "dispatch-probe", simulation: { setupMinutes: 0, manualMinutes: 0, meetings: [],
      developers: { a: { skills: { ui: 80 } }, b: { skills: { ui: 80 } } } } });
    const events = [];
    world.on("*", event => events.push(event));
    world.playbooks.enable(structuredClone(STARTERS.find(book => book.id === "town.review")), ["a", "b"]);
    if (observe) world.playbooks.observeReviewDispatch(true);
    for (let i = 0; i < 300; i++) world.step();
    return { world, events };
  };
  const observed = run(true), control = run(false);
  assert.ok(observed.world.playbooks.takeReviewDispatches().cuts.some(cut => cut.targets.some(t => t.assigned.length)));
  assert.deepEqual(heard, []);
  assert.deepEqual(observed.events, control.events);
  assert.deepEqual({ ...saveOf(observed.world), saved: null }, { ...saveOf(control.world), saved: null });
  observed.world.emit("review:dispatch");
  observed.world.step();
  assert.equal(heard.length, 1, "the probe was subscribed");
});
