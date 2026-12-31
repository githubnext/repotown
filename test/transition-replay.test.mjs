import assert from "node:assert/strict";
import test from "node:test";
import town from "../src/engine/index.js";
import { saveOf } from "../src/engine/picker.js";

const json = value => JSON.parse(JSON.stringify(value));
const data = { ...town.emptyCity("sample/transition"),
  people: ["eli", "bea"].map(id => ({ id, avatar: "mona", script: "idle" })),
  pulls: [{ id: "p", author: "copilot", checks: "success", health: 100, size: 1 }] };
const book = structuredClone(town.playbooks.find(b => b.id === "town.review"));
const model = book.contributes.find(c => c.id === "review").rule.model;
model.startDelayHours = [[0, 100]];
model.workHours = [[1, 100]];
const setup = (mode, extra = {}, simulation = {}) => {
  const game = { step: 1 / 72, seed: "transition", simulation: {
    setupMinutes: 0, manualMinutes: 0, focusMinutes: 1, meetings: [],
    ...(mode && { workTransition: { version: 1, mode, ...extra } }), ...simulation,
  } };
  const w = town.createWorld(data, game, { scientific: !!mode });
  w.playbooks.enable(book, ["eli"]);
  return w;
};
function step(w, minutes) {
  for (let i = 0; i < minutes; i++) w.step();
  assert.deepEqual(w.errors, []);
  const snapshot = w.playbooks.snapshot();
  assert.equal(snapshot.humanAccounting.residualSeconds, 0);
  if (w.game.simulation.workTransition) assert.equal(snapshot.humanAccounting.transitions.unattributedSeconds, 0);
  return snapshot;
}
const resume = (save, game) => town.createWorld(save.data, game, { scientific: true, lots: save.lots, playbookState: save.playbooks });

test("gameplay requires travel and cannot opt into scientific mode through a game, observer or save", () => {
  const w = setup(null);
  assert.throws(() => w.playbooks.observeReviewerStudy({ transit: "remote" }), /scientific mode/);
  const during = step(w, 20);
  assert.equal(during.stats.travelSeconds, 1200);
  assert.equal(during.stats.reviewSeconds, 0);
  assert.ok(w.npc("eli").walking);
  const saved = json(saveOf(w));
  const copy = town.createWorld(saved.data, w.game, { lots: saved.lots, playbookState: saved.playbooks });
  const end = step(copy, 110);
  assert.equal(end.stats.travelSeconds, 3600);
  assert.equal(end.stats.reviews, 1);
  assert.equal(end.humanAccounting.transitions, undefined);

  const remote = setup("remote");
  step(remote, 20);
  const { game } = remote;
  assert.throws(() => town.createWorld(data, game), /scientific mode/);
  assert.throws(() => town.createWorld(data, {}, { playbookState: json(saveOf(remote)).playbooks }), /scientific mode/);
  for (const options of [{ history: true }, { replicated: true, playbooks: true }, { live: true }, { replay: true }])
    assert.throws(() => town.createWorld(data, game, { scientific: true, ...options }), /local synthetic/);
  assert.throws(() => remote.update({ ...data, host: "https://github.com" }), /local synthetic/);
});

test("explicit legacy preserves emergency preemption during a timed interruption", () => {
  function replay(mode) {
    const w = setup(mode);
    step(w, 2);
    w.playbooks.request("eli", { source: "ci", activity: "diagnose", target: "p", urgency: "emergency", seconds: 300 });
    step(w, 1);
    w.playbooks.request("eli", { source: "incident", activity: "respond", target: "airport", urgency: "emergency", seconds: 600 });
    step(w, 1);
    const minds = w.playbooks.save().minds;
    const { trace, stats, humanAccounting } = step(w, 150);
    assert.equal(stats.reviews, 1);
    return { minds, trace, stats, occupied: humanAccounting.occupiedSeconds };
  }
  assert.deepEqual(replay("legacy"), replay(null));
});

test("paused coordination, waiting and physical travel survive an emergency and a split shift", () => {
  const w = setup("hybrid", { minutes: { handoff: 15, waiting: 5, incidentEscalation: 2 }, physicalActions: ["review"] },
    { calendar: { shifts: [{ day: 0, start: 540, end: 555 }, { day: 0, start: 570, end: 900 }] } });
  step(w, 9);
  w.playbooks.request("eli", { source: "incident", activity: "respond", target: "airport", urgency: "emergency", seconds: 180 });
  step(w, 1);
  const save = json(saveOf(w)), copy = resume(save, w.game);
  assert.throws(() => resume(save, { step: w.game.step, simulation: {} }), /transition policy/);
  const corrupt = json(save);
  corrupt.playbooks.jobs[0][1].coordinationLeft = 901;
  assert.throws(() => resume(corrupt, w.game), /coordinationLeft/);
  delete save.playbooks.humanAccounting.transitions;
  assert.throws(() => resume(save, w.game), /transition/i);
  for (const world of [w, copy]) {
    const { humanAccounting: h } = step(world, 20);
    assert.equal(h.transitions.waitingSeconds, 300);
    assert.equal(h.transitions.byAction.review.coordinationSeconds, 300);
    assert.equal(h.transitions.byAction.incident.coordinationSeconds, 120);
    assert.equal(h.transitions.byAction.incident.serviceSeconds, 180);
    assert.equal(h.transitions.interrupted, 1);
    const end = step(world, 180);
    assert.equal(end.stats.reviews, 1);
    assert.equal(end.humanAccounting.transitions.physicalSeconds, 3600);
    assert.equal(end.humanAccounting.transitions.coordinationSeconds, 1020);
  }
  assert.deepEqual(json(copy.playbooks.save()), json(w.playbooks.save()));
});

test("remote work ignores an unavailable visual destination; instant and physical work require the route", () => {
  for (const mode of [null, "instant", "physical", "remote", "coordination"]) {
    const w = setup(mode, mode === "coordination" ? { minutes: { handoff: 5 } } : {});
    const lot = w.plan.lots.get("p");
    w.plan.lots.delete("p");
    const during = step(w, 10);
    w.plan.lots.set("p", lot);
    if (!mode || mode === "physical" || mode === "instant") {
      assert.ok(during.trace.some(r => r.type === "cancelled" && r.result === "route unavailable"));
      assert.equal(during.stats.reviewSeconds, 0);
    } else {
      assert.ok(during.stats.reviewSeconds > 0);
      assert.equal(step(w, 70).stats.reviews, 1);
    }
  }
});

test("removing a target cancels its remaining cost, and new claims use their own actor and clock", () => {
  const w = setup("coordination", { minutes: { handoff: 15 } });
  step(w, 4);
  w.update({ ...data, pulls: [] });
  w.playbooks.enable(book, ["bea"]);
  w.update({ ...data, pulls: [{ ...data.pulls[0], id: "replacement" }] });
  const { trace, humanAccounting: h } = step(w, 90);
  assert.equal(h.transitions.coordinationSeconds, 19 * 60);
  assert.equal(h.transitions.interrupted, 1);
  assert.ok(trace.some(e => e.type === "completed" && e.owner === "bea" && e.target === "replacement"));
});

test("a departing responder releases pending incident coordination", () => {
  const w = setup("coordination", { minutes: { incidentEscalation: 10 } });
  step(w, 2);
  w.playbooks.request("eli", { source: "incident", activity: "respond", target: "airport", urgency: "emergency", seconds: 180 });
  step(w, 1);
  w.update({ ...data, people: data.people.slice(1) });
  const { humanAccounting } = w.playbooks.save();
  assert.equal(humanAccounting.transitions.byAction.incident.interrupted, 1);
  assert.equal(humanAccounting.pendingTransitions, undefined);
});

test("a presentation walk reloads without changing service or random draws", () => {
  const w = setup("remote");
  step(w, 25);
  const copy = resume(json(saveOf(w)), w.game);
  assert.ok(copy.npc("eli").walking);
  const a = step(w, 65), b = step(copy, 65);
  assert.equal(a.humanAccounting.transitions.physicalSeconds, 0);
  assert.ok(a.humanAccounting.transitions.presentationSeconds > 0);
  assert.deepEqual(json(b), json(a));
  assert.equal(copy.random(), w.random());
});

test("ambient walking speed cannot advance the scenario random stream", () => {
  const run = speed => {
    const w = town.createWorld({ ...data, people: [{ ...data.people[0], script: "wander" }] },
      { speed, seed: "ambient", simulation: { workTransition: { version: 1, mode: "remote" } } }, { scientific: true });
    for (let i = 0; i < 600; i++) w.step();
    assert.deepEqual(w.errors, []);
    return w.random();
  };
  assert.equal(run(.1), run(20));
});
