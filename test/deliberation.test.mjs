import assert from "node:assert/strict";
import { test } from "node:test";
import C from "../src/engine/index.js";
import { saveOf } from "../src/engine/picker.js";
import { advanceDiscussion, communicate, createDiscussion, decideDiscussion, discussionView, evaluateDecision,
  opinion, recommend, reconsider } from "../src/engine/playbooks/deliberation.js";
import { changeTown } from "../public/cracktro/studies/change-town.js";
import { interpret } from "../src/engine/playbooks/deliberation-town.js";
import { checkSpecification, createSpecification, implementSpecification, specificationMetrics,
  specificationSettings } from "../src/engine/playbooks/specification.js";

const wire = x => JSON.parse(JSON.stringify(x));
const actors = [
  { id: "ada", role: "maintainer", priors: { cli: .1 }, horizon: 0 },
  { id: "bea", role: "architect", priors: { cli: .9 }, horizon: 3 },
  { id: "cam", role: "developer" },
];
const scenario = { id: "rfc", target: "identity", objective: "String IDs", actors,
  authority: "ada", expert: "bea", leader: "cam", owners: ["bea"],
  claims: [{ id: "cli", text: "The CLI uses numeric IDs", kind: "dependency", truth: true }] };
const offer = (id, cost, maintenance) => ({ author: "ada", kind: "proposal",
  proposal: { id, action: id, cost, maintenance, benefit: 100, assumptions: ["cli"] } });
const evidence = { author: "bea", kind: "evidence", claim: "cli", position: 1,
  evidence: { id: "fixture", reliability: 1, source: "test" } };
const flush = d => advanceDiscussion(d, Math.max(d.now, ...d.pending.map(p => p.at)));
function vote(d, author, choice) {
  communicate(d, { author, kind: choice ? "commitment" : "abstention", choice });
}
function debate(config = {}) {
  const d = createDiscussion({ ...scenario, ...config }, 101);
  communicate(d, offer("direct", 5, 30));
  communicate(d, offer("adapter", 30, 2));
  flush(d);
  vote(d, "ada", "direct");
  vote(d, "bea", "adapter");
  vote(d, "cam", "adapter");
  flush(d);
  return d;
}

test("reading is causal, private and independent of the synthetic answer key", () => {
  const run = truth => {
    const d = createDiscussion({ ...scenario, claims: [{ ...scenario.claims[0], truth }] }, 101);
    const e = communicate(d, { ...evidence, channel: "direct", audience: ["ada"] });
    advanceDiscussion(d, e.delivery - 1);
    assert.equal(discussionView(d, "ada").events.length, 0);
    assert.equal(opinion(d, "ada", "cli").strength, .1);
    flush(d);
    assert(opinion(d, "ada", "cli").strength > .1);
    assert.throws(() => communicate(d, { author: "ada", kind: "summary", summary: [e.id] }), /reference/);
    const other = discussionView(d, "cam");
    assert.deepEqual([other.events.length, other.beliefs.length], [0, 0]);
    const view = discussionView(d, "ada");
    assert(!JSON.stringify(view).includes("truth"));
    view.beliefs[0].history.pop();
    return discussionView(d, "ada");
  };
  assert.deepEqual(run(true), run(false));
});

test("lineage, contradictory evidence, retractions and age change confidence without counting relays", () => {
  for (const update of ["mass", "odds"]) {
    const d = createDiscussion({ ...scenario, update, halfLife: 10000 }, 101);
    const e = communicate(d, evidence);
    communicate(d, { ...evidence, author: "cam", evidence: { ...evidence.evidence, id: "copy", lineage: "fixture" } });
    flush(d);
    const initial = opinion(d, "ada", "cli");
    assert.equal(d.metrics.independent, 1);
    assert.equal(discussionView(d, "ada").beliefs[0].observations.length, 1);
    communicate(d, { ...evidence, author: "cam", position: 0, evidence: { ...evidence.evidence, id: "counter" } });
    flush(d);
    assert(opinion(d, "ada", "cli").strength < initial.strength);
    communicate(d, { author: "bea", kind: "retraction", subject: e.id });
    flush(d);
    assert(opinion(d, "ada", "cli").strength < .1);
    advanceDiscussion(d, 1000000);
    assert(opinion(d, "ada", "cli").confidence < .01);
  }
});

test("only observed clarification changes implementation; green tests can encode the wrong assumption", () => {
  const d = createDiscussion({ ...scenario, claims: [{ ...scenario.claims[0], kind: "requirement",
    behavior: "parse", positive: "both", negative: "strings" }] }, 101);
  const rules = specificationSettings([{ issue: "identity", behaviors: [{ id: "parse", expected: "both",
    assumed: "strings", tests: [{ id: "client", reaches: true, stability: 100, expected: "strings" }] }] }]);
  const implement = () => {
    const s = createSpecification(rules, { id: "identity", kind: "issue" });
    const inputs = interpret({ discussion: d }, { owner: "ada", specification: s });
    implementSpecification(s, 100, "seed", 60, inputs);
    checkSpecification(s, "ci", s.head, 60);
    return specificationMetrics(s, "merged", "p");
  };
  communicate(d, { ...evidence, kind: "answer", confidence: 1 });
  assert.equal(implement().misleadingGreen, 1);
  flush(d);
  assert.equal(implement().fulfilled, 1);
  assert.equal(d.metrics.misunderstood, 1);
});

test("a private response cannot erase a veto or relay a proposal to an outsider", () => {
  const d = debate({ veto: ["bea"] });
  const veto = communicate(d, { author: "bea", kind: "objection", claim: "cli", disagreement: "facts" });
  communicate(d, { ...offer("rewrite", 100, 1), channel: "direct", audience: ["bea"] });
  flush(d);
  assert.throws(() => communicate(d, { author: "bea", kind: "recommendation", choice: "rewrite",
    channel: "direct", audience: ["cam"] }), /reference/);
  communicate(d, { ...evidence, author: "ada", channel: "direct", audience: ["bea"],
    relation: "resolves", subject: veto.id });
  flush(d);
  assert.equal(decideDiscussion(d).reason, "veto");
  assert(!discussionView(d, "cam").proposals.some(p => p.id === "rewrite"));
  for (let i = 0; i < 40; i++) communicate(d, { author: "cam", kind: "question", claim: "cli" });
  flush(d);
  assert.equal(decideDiscussion(d).reason, "veto");
});

test("retracting a relay does not delete another person's independent observation", () => {
  const d = createDiscussion(scenario, 101);
  communicate(d, evidence);
  flush(d);
  const relay = communicate(d, { ...evidence, author: "cam", evidence: { ...evidence.evidence, lineage: "fixture" } });
  flush(d);
  communicate(d, { author: "cam", kind: "retraction", subject: relay.id });
  flush(d);
  assert(opinion(d, "ada", "cli").strength > .1);
});

test("protocols separate formal authority, objections and preferences; experiments cannot resolve priorities", () => {
  const outcomes = { individual: "direct", maintainer: "direct", expert: "adapter", owner: "adapter", majority: "adapter",
    weighted: "direct", unanimity: null, rough: "adapter", consent: "adapter", deadline: "adapter", rfc: null,
    leadership: "adapter", experiment: null, commit: "direct" };
  for (const [protocol, choice] of Object.entries(outcomes)) {
    const d = debate({ protocol, weights: { ada: 5 } });
    assert.equal(recommend(d, "ada"), "direct");
    assert.equal(recommend(d, "bea"), "adapter");
    assert.equal(decideDiscussion(d).choice, choice, protocol);
    if (protocol === "rfc") {
      advanceDiscussion(d, d.deadline);
      assert.equal(decideDiscussion(d).choice, "adapter");
    }
  }
  const d = debate({ protocol: "experiment", veto: ["ada"] });
  const objection = communicate(d, { author: "ada", kind: "objection", claim: "cli", disagreement: "priorities" });
  communicate(d, { ...evidence, evidence: { ...evidence.evidence, source: "experiment" }, relation: "resolves", subject: objection.id });
  flush(d);
  assert.equal(decideDiscussion(d).reason, "veto");
  communicate(d, { author: "ada", kind: "retraction", subject: objection.id });
  flush(d);
  assert.equal(decideDiscussion(d).choice, "adapter");
  assert.deepEqual(d.records[0].dissent, ["ada"]);
});

test("eligibility, delegation, deadlines, abstention, escalation and challenges survive rounds", () => {
  const d = debate({ protocol: "majority", eligible: ["ada", "bea"], delegation: { bea: "cam" }, quorum: 2 });
  assert.equal(decideDiscussion(d).reason, "no majority");
  vote(d, "cam", null);
  flush(d);
  assert.equal(decideDiscussion(d).choice, "direct");
  assert.deepEqual(d.records[0].abstentions, ["bea"]);
  evaluateDecision(d, { cost: 170, escaped: 1, value: 0 });
  reconsider(d, "production failure");
  assert.equal(decideDiscussion(d).reason, "quorum");
  vote(d, "ada", "adapter"); vote(d, "cam", "adapter"); flush(d);
  assert.equal(decideDiscussion(d).choice, "adapter");
  assert.equal(d.records[0].state, "reversed");
  assert.equal(d.metrics.sunk, 170);
  const late = debate({ protocol: "deadline", deadline: 10 });
  assert.equal(decideDiscussion(late).state, "deferred");
  const esc = debate();
  communicate(esc, { author: "bea", kind: "escalation" }); flush(esc);
  assert.equal(decideDiscussion(esc).choice, "adapter");
});

test("one meeting charges person-time once; a shared AI root is not independent confirmation", () => {
  const d = createDiscussion({ ...scenario, actors: [...actors, ...Array.from({ length: 5 }, (_, i) =>
    ({ id: `ai${i}`, role: "AI", model: "shared" }))] }, 5);
  communicate(d, { author: "cam", kind: "question", channel: "meeting", minutes: 60 });
  flush(d);
  assert.equal(d.metrics.effort, 8 * 3600);
  assert.equal(d.now, 3600);
  for (let i = 0; i < 5; i++) communicate(d, { ...evidence, author: `ai${i}`,
    evidence: { ...evidence.evidence, source: "ai", id: `assessment${i}` } });
  flush(d);
  assert.equal(d.metrics.independent, 1);
  assert.equal(d.metrics.redundant, 32);
  assert(d.metrics.humanVerification > 0);
});

test("seeded opinion updates are bounded under high volume and stable across time partitioning", () => {
  for (let seed = 0; seed < 12; seed++) {
    const d = createDiscussion(scenario, seed);
    for (let i = 0; i < 160; i++) {
      communicate(d, { ...evidence, position: i % 2, evidence: { ...evidence.evidence, id: `root-${i}` } });
      flush(d);
    }
    const view = discussionView(d);
    assert.equal(view.archive.count, 64);
    assert(view.beliefs.every(b => b.observations.length <= 32 && b.history.length <= 16 &&
      b.strength >= 0 && b.strength <= 1 && b.uncertainty + b.confidence === 1));
    assert(view.metrics.saturated > 0);
    const copy = wire(d);
    advanceDiscussion(copy, d.now + 1000);
    advanceDiscussion(d, d.now + 100);
    advanceDiscussion(d, d.now + 900);
    assert.deepEqual(wire(discussionView(d)), wire(discussionView(copy)));
  }
});

test("an optional board restores pending messages and uses the chosen strategy, without bypassing review", () => {
  const { data, game, playbooks } = changeTown(101);
  const disabled = C.createWorld(data, game);
  assert.equal(disabled.playbooks.discussion(), null);
  assert(!("discussion" in disabled.playbooks.save()));
  Object.assign(game.simulation, { deliberation: { ...scenario, requireDecision: true, events: [offer("adapter", 30, 2)] } });
  const w = C.createWorld(data, game);
  for (const b of playbooks) w.playbooks.enable(b.manifest, b.developers);
  w.playbooks.discuss("vote", { choice: "adapter" });
  const save = wire(saveOf(w));
  const restore = s => C.createWorld(s.data, game, { lots: s.lots, playbookState: s.playbooks });
  const resumed = restore(save);
  const corrupt = wire(save);
  corrupt.playbooks.discussion.events[0].readBy.push("stranger");
  assert.throws(() => restore(corrupt), /deliberation/);
  save.playbooks.discussion.pending[0].at = -1;
  assert.throws(() => restore(save), /deliberation/);
  for (const world of [w, resumed]) {
    world.step();
    assert.equal(world.playbooks.save().jobs.length, 0);
    assert.equal(world.playbooks.discuss("record").choice, "adapter");
    assert.equal(world.playbooks.snapshot().stats.merges, 0);
    for (let i = 0; i < 260; i++) world.step();
    assert.deepEqual(world.errors, []);
    assert.equal(world.playbooks.architectureReport().history[0].approach, "adapter");
    assert(world.playbooks.snapshot().stats.reviews > 0);
    const review = world.playbooks.discussion().events.find(e => e.channel === "submission");
    assert.equal(review.costs.writing, 0);
    assert(review.costs.reading > 0);
    assert.equal(world.playbooks.discussion().state, "evaluated");
  }
  assert.deepEqual(wire(w.playbooks.save()), wire(resumed.playbooks.save()));
});

test("proposal-specific operations select a validated migration without modifying the shared request", () => {
  const { data, game, playbooks } = changeTown(101);
  const changes = game.simulation.architecture.changes;
  changes.push({ ...changes[0], target: "identity:bridge", approach: "adapter" });
  Object.assign(game.simulation, { deliberation: { ...scenario, requireDecision: true, events: [offer("bridge", 30, 2)] } });
  const w = C.createWorld(data, game);
  for (const b of playbooks) w.playbooks.enable(b.manifest, b.developers);
  w.playbooks.discuss("vote", { choice: "bridge" });
  w.step();
  w.playbooks.discuss("record");
  for (let i = 0; i < 260; i++) w.step();
  assert.deepEqual(w.errors, []);
  assert.equal(w.playbooks.architectureReport().history[0].approach, "adapter");
  assert.equal(changes[0].approach, "direct");
});

test("idle clock advances do no participant work even for a full roster", () => {
  const d = createDiscussion({ ...scenario, actors: [...actors, ...Array.from({ length: 29 }, (_, i) =>
    ({ id: `dev-${i}`, role: "developer" }))] }, 101);
  let reads = 0;
  d.actors = new Proxy(d.actors, { get(target, key) { reads++; return target[key]; } });
  for (let i = 1; i <= 100000; i++) advanceDiscussion(d, i);
  assert.equal(reads, 0);
});

test("authoritative multiplayer runs never put private evidence or belief state in replica frames", t => {
  const { data, game } = changeTown(101);
  delete game.production;
  Object.assign(game.simulation, { deliberation: { ...scenario, events: [
    { ...evidence, channel: "direct", audience: ["ada"], evidence: { ...evidence.evidence, id: "private-fixture" } },
  ] } });
  const server = C.createServer(data, game, { playbooks: true });
  t.after(() => server.close());
  const frames = [];
  server.watch({ clientId: "research" }, row => frames.push(row));
  for (let i = 0; i < 4; i++) server.step().flush();
  assert.equal(server.world.playbooks.discussion("ada").events[0].evidence.id, "private-fixture");
  assert(frames.length > 0);
  assert.doesNotMatch(JSON.stringify(frames), /private-fixture|priors|beliefs|The CLI uses numeric IDs/);
});

test("a portfolio keeps local learning and decisions confined to the participating town across reload", () => {
  const members = actors.map(a => a.id);
  const deliberation = { ...scenario, target: "task-build-1", deadline: 1200, requireDecision: true,
    events: [offer("adapter", 30, 2), { author: "ada", kind: "commitment", choice: "adapter" }] };
  const sim = C.createPortfolio({
    seed: 42, organizations: [{ id: "studio", members, owners: ["ada"], runners: 1, baseRole: "write" }],
    repositories: [{ id: "lib", org: "studio", fidelity: "detailed", reserved: 1, approvals: 1,
      town: { residents: members, simulation: { deliberation, flakePercent: 0, conflictPercent: 0, meetings: [] } } },
    { id: "consumer", org: "studio" }],
    actors: members.map(id => ({ id, focus: 4 })),
    work: [{ id: "build", repo: "lib", actor: "ada", reviewers: ["bea"], effort: 1 }],
  });
  sim.run(2);
  const resumed = C.restorePortfolio(wire(sim.snapshot()));
  for (const run of [sim, resumed]) {
    run.run(120);
    const [lib, consumer] = run.report().repositories;
    assert.equal(lib.deliberation.choice, "adapter");
    assert.equal(lib.done, 1);
    assert(!("deliberation" in consumer));
  }
  assert.deepEqual(wire(resumed.report()), wire(sim.report()));
});
