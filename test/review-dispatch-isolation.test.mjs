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

test("a mid-review save restores work, not the volatile dispatch history", () => {
  const game = { step: 1 / 72, seed: "dispatch-save", simulation: { setupMinutes: 0, manualMinutes: 0,
    meetings: [], focusMinutes: 1, developers: { a: { skills: { ui: 80 } } } } };
  const world = createWorld({ ...emptyCity("sample/review"),
    people: [{ id: "a", avatar: "ducky" }],
    pulls: [{ id: "p", author: "copilot", checks: "success" }] }, game);
  world.playbooks.enable(structuredClone(STARTERS.find(book => book.id === "town.review")), ["a"]);
  world.playbooks.observeReviewDispatch(true);
  let job;
  for (let i = 0; i < 300 && !(job?.productiveSeconds > 0); i++) {
    world.step();
    job = world.playbooks.save().jobs.find(([, row]) => row.action === "review")?.[1];
  }
  assert.ok(job?.productiveSeconds > 0, "save during productive review");
  const saved = structuredClone(saveOf(world));
  const originalCuts = world.playbooks.takeReviewDispatches();
  assert.ok(originalCuts.cuts.some(cut => cut.targets.some(target => target.assigned.includes("a"))));
  assert.ok(!JSON.stringify(saved).includes("noParticipantsAvailable"));
  assert.ok(!JSON.stringify(world.playbooks.snapshot()).includes("noParticipantsAvailable"));

  const restore = () => createWorld(saved.data, game, { lots: saved.lots, playbookState: saved.playbooks });
  const observed = restore(), control = restore();
  assert.deepEqual(observed.playbooks.save(), saved.playbooks);
  assert.equal(observed.playbooks.takeReviewDispatches(), null);
  observed.playbooks.observeReviewDispatch(true);
  assert.deepEqual(observed.playbooks.takeReviewDispatches(), { capacity: 256, dropped: 0, cuts: [] });
  assert.equal(observed.playbooks.reviewDispatch(), null);
  const observedEvents = [], controlEvents = [];
  observed.on("*", event => observedEvents.push(event));
  control.on("*", event => controlEvents.push(event));
  for (let i = 0; i < 100; i++) { observed.step(); control.step(); world.step(); }
  assert.deepEqual(observedEvents, controlEvents);
  assert.deepEqual(observed.playbooks.save(), control.playbooks.save());
  assert.deepEqual(observed.playbooks.save(), world.playbooks.save());
  assert.deepEqual(observed.model.entities, control.model.entities);
  assert.ok(observed.playbooks.takeReviewDispatches().cuts.every(cut =>
    cut.at >= saved.playbooks.now && cut.targets.every(target => !target.assigned.includes("a"))));
  assert.deepEqual(observed.errors, []);
  assert.deepEqual(control.errors, []);
});
