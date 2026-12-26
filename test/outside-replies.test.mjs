import assert from "node:assert/strict";
import test from "node:test";
import C from "../public/engine/city.js";
import { saveOf } from "../src/engine/picker.js";
import defects from "../src/engine/playbooks/defects.json" with { type: "json" };

function town({ organization = {}, reach = 0, book = "town.review", flakePercent = 0, patienceHours = 336 } = {}) {
  const data = { ...C.emptyCity("sample/community"), issues: [], pulls: [],
    people: [{ id: "ada", avatar: "mona", script: "idle" }],
    runs: [{ id: "ci", workflow: { on: ["pull_request", "push"], jobs: ["build", "test"] } }] };
  const w = C.createWorld(data, { step: 1 / 72, seed: 42, simulation: {
    meetings: [], setupMinutes: 0, manualMinutes: 0, focusMinutes: 1, flakePercent,
    organization: { onboardingPercent: 100, replyPercent: 100, exitPerTenThousand: 0, ...organization },
    community: { pullsPerWeek: 24, newcomerPercent: 100, patienceHours },
    coverage: Object.fromEntries(Object.keys(defects.profiles).map(type => [type, { reach, assertion: 100 }])),
    repair: { sigma: 0, scopeFactor: 0, thoroughness: 300, defectDensity: 20, blockingPercent: 100, repairQuality: 100,
      categories: [{ kind: "logic", weight: 100, meanMinutes: 20, category: "functional" }] },
  } });
  w.playbooks.enable(C.playbooks.find(b => b.id === book), ["ada"]);
  until(w, () => w.model.entities.some(e => e.kind === "pull"));
  return w;
}

function until(w, condition) {
  for (let i = 0; i < 1500 && !condition(); i++) w.step();
  assert.deepEqual(w.errors, []);
  assert.ok(condition(), "expected the seeded town to reach this state");
}

const first = w => w.model.entities.find(e => e.kind === "pull");
const comments = (w, id, author) => (w.resolve(id).timeline ?? []).filter(r => r.text === `${author} commented`);
function resume(w) {
  const save = JSON.parse(JSON.stringify(saveOf(w)));
  return C.createWorld(save.data, w.game, { lots: save.lots, playbookState: save.playbooks });
}

test("an outside author answers a review, works on its finding, pushes and requests fresh checks and review", () => {
  const w = town(), { id, work: { authorId, head } } = first(w);
  until(w, () => w.resolve(id).review === "changes");
  assert.equal(comments(w, id, authorId).length, 0);
  until(w, () => comments(w, id, authorId).length === 1);
  assert.equal(w.resolve(id).work.head, head);
  assert.equal(w.playbooks.repairs().find(r => r.id === id).repaired, 0);
  const copy = resume(w);
  for (const world of [w, copy]) {
    const pushes = [];
    world.on("git:commit-push", e => pushes.push(e));
    until(world, () => world.resolve(id).work.head !== head);
    const pull = world.resolve(id);
    assert.equal(pull.review, "pending");
    assert.equal(pull.checks, "pending");
    assert.equal(pull.work.authorId, authorId);
    const repair = world.playbooks.repairs().find(r => r.id === id);
    assert.equal(repair.repaired, 1);
    assert.equal(repair.humanMinutes, repair.intrinsicMinutes);
    assert.ok(repair.elapsedMinutes > repair.humanMinutes);
    until(world, () => world.resolve(id).checks === "success");
    assert.partialDeepStrictEqual(pushes, [{ target: id, by: authorId, parent: head, head: pull.work.head }]);
    assert.equal(world.resolve(id).state, "open");
  }
  assert.deepEqual(copy.playbooks.repairs(), w.playbooks.repairs());
  assert.deepEqual(copy.resolve(id).timeline, w.resolve(id).timeline);
});

test("questions on an outside issue and PR get bounded, attributed replies, not extra revisions", () => {
  const w = town(), { id, closes, work: { authorId, head } } = first(w);
  for (const target of [closes, id]) {
    assert.ok(w.comment(target, "What is the status?", "You"));
    assert.ok(w.comment(target, "Any news?", "You"));
  }
  w.step();
  const copy = resume(w);
  for (const world of [w, copy]) {
    for (let i = 0; i < 65; i++) world.step();
    for (const target of [closes, id]) assert.equal(comments(world, target, authorId).length, 1);
    assert.equal(world.resolve(id).work.head, head);
    assert.deepEqual(world.errors, []);
  }
});

test("a player can request a revision and still review the new head after CI", () => {
  const w = town({ book: "town.triage" }), { id, work: { authorId, head } } = first(w);
  assert.ok(w.requestChanges(id, "You", "Please revise this."));
  until(w, () => w.resolve(id).work.head !== head);
  assert.equal(comments(w, id, authorId).length, 1);
  assert.equal(w.resolve(id).checks, "pending");
  const copy = resume(w);
  until(copy, () => copy.resolve(id).checks === "success");
  assert.ok(copy.approve(id, "You"));
});

test("only an active outside author can abandon their own PR at the patience deadline", () => {
  for (const mode of ["active", "departed", "replaced"]) {
    const w = town({ book: "town.triage", patienceHours: 3 });
    const { id, work: { authorId } } = first(w);
    if (mode === "departed") w.playbooks.intervene("depart", authorId);
    if (mode === "replaced") {
      const data = structuredClone(C.toState(w.model));
      const pull = data.pulls.find(p => p.id === id);
      pull.work.authorId = "ada";
      pull.work.head = "replacement";
      w.update(data);
    }
    for (let i = 0; i < 300; i++) w.step();
    assert.deepEqual(w.errors, []);
    assert.equal(w.resolve(id).state, mode === "active" ? "closed" : "open");
    assert.equal(w.playbooks.snapshot().trace.some(e => e.type === "abandoned" && e.target === id), mode === "active");
    if (mode === "departed") {
      const copy = resume(w);
      assert.ok(copy.closePull(id, "You"));
      copy.step();
      assert.equal(copy.playbooks.community().outcomes.closed, 1);
    }
  }
});

test("a dormant author can reconsider an overdue PR only after returning", () => {
  const w = town({ book: "town.triage", patienceHours: 96, organization: { dormantDays: 1, returnPercent: 0 } });
  const { id, work: { authorId } } = first(w);
  for (let i = 0; i < 7 * 1440; i++) w.step();
  assert.deepEqual(w.errors, []);
  assert.equal(w.playbooks.organization().actors.find(a => a.id === authorId).stage, "dormant");
  assert.equal(w.resolve(id).state, "open");
  w.playbooks.intervene("reengage", authorId);
  w.step();
  assert.equal(w.resolve(id).state, "closed");
});

test("an unexplained red check is not a finding or a request for a revision", () => {
  const w = town({ flakePercent: 99 }), { id, work: { authorId, head } } = first(w);
  until(w, () => w.resolve(id).checks === "failure");
  assert.equal(w.playbooks.snapshot().stats.prFlakes, 1);
  for (let i = 0; i < 100; i++) w.step();
  assert.equal(w.resolve(id).checks, "failure");
  assert.equal(w.resolve(id).work.head, head);
  assert.equal(comments(w, id, authorId).length, 0);
});

test("a resident claim, a departed author, disabled lifecycle and zero reply chance prevent outside repair", () => {
  for (const mode of ["resident", "depart", "disabled", "decline"]) {
    const w = town({ reach: 100, organization: { lifecycle: mode !== "disabled", replyPercent: mode === "decline" ? 0 : 100 } });
    const { id, work: { authorId, head } } = first(w);
    until(w, () => w.resolve(id).checks === "failure");
    if (mode === "resident") w.playbooks.enable(C.playbooks.find(b => b.id === "town.repair"), ["ada"]);
    if (mode === "depart") {
      until(w, () => comments(w, id, authorId).length === 1);
      w.playbooks.intervene("depart", authorId);
    }
    for (let i = 0; i < 90; i++) w.step();
    if (mode === "resident") assert.ok(w.playbooks.snapshot().trace.some(e =>
      e.type === "claimed" && e.target === id && e.owner === "ada" && e.action === "repair"));
    if (mode !== "depart") assert.equal(comments(w, id, authorId).length, 0);
    assert.equal(w.resolve(id).work.head, head);
    assert.deepEqual(w.errors, []);
  }
});
