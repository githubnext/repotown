import assert from "node:assert/strict";
import test from "node:test";
import town from "../src/engine/index.js";
import { transition } from "../src/engine/playbooks/attention.js";

function fixture(options = null) {
  const world = town.createWorld({
    ...town.emptyCity("sample/mechanisms"),
    people: [{ id: "eli", avatar: "mona", script: "idle" }],
    pulls: [{ id: "p", checks: "success", author: "copilot", health: 100, size: 1,
      work: { domain: "api", regions: ["one"] } }],
  }, { step: 1 / 72, seed: "mechanisms", simulation: {
    meetings: [], setupMinutes: 5, manualMinutes: 3, focusMinutes: 2,
    developers: { eli: { skills: { api: 100 } } },
  } }, { scientific: !!options });
  const book = structuredClone(town.playbooks.find(b => b.id === "town.review"));
  const model = book.contributes.find(c => c.id === "review").rule.model;
  model.workHours = [[1, 100]];
  model.startDelayHours = [[1, 100]];
  world.playbooks.enable(book, ["eli"]);
  const applied = [], stages = [];
  if (options) world.playbooks.observeReviewerStudy({
    ...options, exposure: key => applied.push(key), reviewStage: row => stages.push(row),
  });
  const advance = minutes => {
    for (let i = 0; i < minutes; i++) world.step();
    assert.deepEqual(world.errors, []);
  };
  return { world, applied, stages, advance };
}

test("an observer alone leaves native decisions, clock, saves and movement unchanged", () => {
  const control = fixture(), observed = fixture({});
  control.advance(210);
  observed.advance(210);
  assert.deepEqual(observed.world.playbooks.save(), control.world.playbooks.save());
  assert.deepEqual(observed.applied, []);
  assert.deepEqual(observed.stages.map(s => s.stage), ["assigned", "verdict"]);
});

test("review treatments reject replicas and invalid modes before enabling playbooks", () => {
  const input = town.emptyCity("sample/opt-in");
  const replica = town.createWorld(input, {}, { replicated: true, playbooks: true });
  assert.throws(() => replica.playbooks.observeReviewerStudy({ noPreparation: true }), /local synthetic/);
  const local = town.createWorld(input, {}, { scientific: true });
  assert.throws(() => local.playbooks.observeReviewerStudy({ transit: "teleport" }), /transit/);
  assert.throws(() => local.playbooks.observeReviewerStudy({ noContext: 1 }), /noContext/);
  assert.equal(local.playbooks.save(), null);
});

test("review execution treatments preserve the quote, inspection and validation", () => {
  const run = options => {
    const f = fixture(options);
    f.advance(210);
    const state = f.world.playbooks.save();
    const review = state.reviewLedger.requests[0];
    assert.equal(review.activeInspectionSeconds, 3600);
    assert.equal(f.world.playbooks.snapshot().humanAccounting.residualSeconds, 0);
    assert.equal(f.stages[1].productiveSeconds, 3600);
    assert.equal(f.stages[1].effectiveEffortSeconds, 3600);
    return { ...f, state, elapsed: review.firstReviewAt - review.lifecycle.assignedAt,
      quote: state.trace.find(event => event.type === "claimed") };
  };
  const native = run({}), prepared = run({ noPreparation: true });
  assert.equal(native.elapsed - prepared.elapsed, 65 * 60);
  const skip = { noPreparation: true, noCognitive: true };
  const zero = run({ ...skip, transit: "zero" }), remote = run({ ...skip, transit: "remote" });
  const coordinated = run({ ...skip, transit: "coordination" });
  for (const f of [zero, remote, coordinated]) {
    assert.deepEqual(f.quote, native.quote);
    assert.deepEqual(f.applied, ["noPreparation", "transit", "noCognitive"]);
    assert.equal(f.state.stats.travelSeconds, 0);
    assert.equal(f.state.stats.reviewSeconds, 63 * 60);
  }
  assert.equal(native.state.stats.travelSeconds, 3600);
  assert.equal(zero.elapsed, 63 * 60);
  assert.equal(remote.elapsed, zero.elapsed);
  assert.equal(coordinated.elapsed - remote.elapsed, 15 * 60);
  assert.equal(zero.world.npc("eli").lot, "p");
  assert.notEqual(remote.world.npc("eli").lot, "p");
});

test("zero transit cannot turn a missing route into inspection", () => {
  const job = { action: "review", owner: "eli", target: "p", phase: "preparing", left: 0 };
  const ctx = { reviewStudy: { transit: "zero" }, now: 9 * 3600, config: { developers: {} },
    minds: new Map(), jobs: new Map([["pull:p", job]]) };
  assert.equal(transition(ctx, job, { capacity: () => 1, travel: () => false }), "route unavailable");
  assert.equal(job.phase, "preparing");
});

test("recovery removal preserves interruption, protection defers rather than drops competing work", () => {
  const run = options => {
    const f = fixture({ noPreparation: true, transit: "remote", ...options });
    f.advance(10);
    f.world.playbooks.request("eli", { source: "ci", target: "other", activity: "read failure", urgency: "urgent", seconds: 120 });
    f.advance(10);
    const during = f.world.playbooks.snapshot().flow[0];
    f.advance(70);
    const after = f.world.playbooks.snapshot().flow[0];
    return { ...f, during, after };
  };
  const native = run({}), recovered = run({ noContext: true }), protectedReview = run({ noInterruption: true });
  assert.ok(native.during.recoverySeconds > 0);
  assert.ok(recovered.applied.includes("noContext"));
  assert.equal(recovered.during.recoverySeconds, 0);
  assert.equal(recovered.during.concentratingSeconds, native.during.concentratingSeconds);
  assert.equal(recovered.during.interruptions, 1);
  assert.equal(recovered.during.blockedSeconds, 120);
  assert.ok(protectedReview.applied.includes("noInterruption"));
  assert.equal(protectedReview.during.interruptions, 0);
  assert.equal(protectedReview.during.pendingRequests, 1);
  assert.equal(protectedReview.after.pendingRequests, 0);
  assert.equal(protectedReview.after.blockedSeconds, 120);
});

test("review protection never grants time during an emergency", () => {
  const f = fixture({ noCognitive: true, noPreparation: true, transit: "remote", noInterruption: true });
  f.advance(10);
  f.world.playbooks.request("eli", { source: "incident", target: "other", activity: "respond", urgency: "emergency", seconds: 120 });
  f.advance(10);
  const { flow, reviewLedger } = f.world.playbooks.snapshot();
  assert.equal(flow[0].emergencies, 1);
  assert.equal(reviewLedger.requests[0].activeInspectionSeconds, 18 * 60);
  assert.ok(!f.applied.includes("noInterruption"));
});
