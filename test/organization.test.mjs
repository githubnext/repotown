import assert from "node:assert/strict";
import test from "node:test";
import C from "../public/engine/city.js";
import { saveOf } from "../src/engine/picker.js";
import {
  accepted, advanceOrganization, changeRole, expertReviewer, initializeOrganization, organizationSnapshot, participate, register,
  preferenceFor, syncResidents,
} from "../src/engine/playbooks/organization.js";
import { expertise, knowledge, landKnowledge, practice, remember, retrieve } from "../src/engine/playbooks/knowledge.js";
import { DAY, settings } from "../src/engine/playbooks/settings.js";
import { connect, rapport } from "../src/engine/playbooks/relationships.js";
import { evidence, standingScore } from "../src/engine/playbooks/reputation.js";
import { reviewerScores } from "../src/engine/playbooks/decision.js";
import { defectLedger, revise, suites } from "../src/engine/playbooks/quality.js";
import { submitArchitecture } from "../src/engine/playbooks/architecture.js";
import { createArchitecture } from "../src/engine/software/graph.js";
import { actorFor } from "../src/engine/playbooks/actor-identity.js";

const item = { repo: "sample/career", domain: "ui", regions: ["menu"], author: "ada" };
function context(options = {}) {
  const ctx = { config: settings({ organization: options }), roster: () => ["ada", "bo"],
    now: 0, seed: 42, model: { name: item.repo } };
  initializeOrganization(ctx);
  return ctx;
}

test("practice improves effectiveness only on shared paths; decay and change erode that advantage", () => {
  const ctx = context({ halfLifeDays: 7, obsoletePercent: 50 });
  const bo = { id: "bo", skills: { ui: 45 } };
  practice(ctx, "bo", item, 1);
  const first = knowledge(ctx, "bo", item);
  assert.ok(expertise(ctx, bo, item) > 45);
  assert.equal(expertise(ctx, bo, { ...item, regions: ["bar"] }), 45);
  practice(ctx, "bo", item, 1);
  const second = knowledge(ctx, "bo", item);
  assert.ok(second > first && second < 2 * first);
  ctx.now += 7 * DAY;
  landKnowledge(ctx, item);
  assert.equal(knowledge(ctx, "bo", item), second / 4);
});

const run = (w, days) => {
  for (let i = 0; i < Math.round(days * C.economy.dayLength / w.game.step); i++) w.step();
  assert.deepEqual(w.errors, []);
};
function town(organization, community = {}, rows = {}, developers = {}, simulation = {}) {
  const data = { ...C.emptyCity("sample/career"), people: [{ id: "ada", avatar: "mona" }], pulls: [], issues: [], ...rows };
  const w = C.createWorld(data, { seed: 42, step: 1 / 30, simulation: { community, meetings: [], flakePercent: 0,
    developers, ...(organization && { organization }), ...simulation } });
  w.playbooks.enable(C.playbooks[1], ["ada"]);
  return w;
}
const actor = (w, id) => w.playbooks.organization().actors.find(a => a.id === id);
test("review arbitration uses confirmed findings, not popularity; aged evidence loses influence", () => {
  const ctx = { ...context({ evidenceDays: 1 }), jobs: new Map(), items: new Map([["pr", item]]) };
  const score = reviewerScores(ctx, "reputation");
  evidence(ctx, "ada", "delivery", "ui", true);
  assert.equal(score({ id: "ada" }, "pr").score, 0);
  evidence(ctx, "bo", "review", "ui", true);
  assert.ok(score({ id: "bo" }, "pr").score > 0);
  assert.ok(standingScore(ctx, "bo", "ui", "review", 1) < standingScore(ctx, "bo", "ui", "review", 0));
  ctx.now += 10 * DAY;
  assert.equal(score({ id: "bo" }, "pr").score, 0);
});
test("broken commitments reduce directed review preference; assistance repairs it and fades", () => {
  const ctx = context({ relationshipDays: 1 });
  const weight = () => rapport(ctx, "ada", "bo", "ui", 2);
  connect(ctx, "ada", "bo", "ui", "broken");
  assert.ok(weight() < 2);
  assert.equal(rapport(ctx, "bo", "ada", "ui", 2), 2);
  for (let i = 0; i < 4; i++) connect(ctx, "ada", "bo", "ui", "assist");
  assert.ok(weight() > 2);
  ctx.now += 10 * DAY;
  assert.equal(weight(), 2);
});
test("late resident addition separates an existing agent, survives removal and save/restore", () => {
  let roster = ["ada"];
  const ctx = { config: settings({ organization: { knowledge: true, social: true } }), roster: () => roster,
    now: 0, seed: 42, model: { name: item.repo, byId: new Map() } };
  initializeOrganization(ctx, undefined, []);
  const engine = register(ctx, "copilot", "agent");
  engine.learning = .8;
  connect(ctx, "ada", "copilot", "ui", "accepted");
  assert.equal(ctx.org.actors.get("ada").edges[0].toOrigin, undefined);

  roster = ["ada", "copilot"];
  syncResidents(ctx);
  const resident = ctx.org.actors.get("copilot");
  assert.equal(resident.origin, "resident");
  assert.equal(engine.origin, "agent");
  assert.equal(engine.learning, .8);
  assert.equal(ctx.org.actors.get("ada").edges[0].toOrigin, "agent");
  assert.notEqual(resident, engine);

  roster = ["ada"];
  syncResidents(ctx, [{ id: "copilot" }]);
  assert.equal(resident.employed, false);
  const saved = structuredClone({ ...ctx.org, actors: [...ctx.org.actors.values()],
    components: [...ctx.org.components.values()] });

  let resumedRoster = ["ada"];
  const resumed = { ...ctx, org: undefined, roster: () => resumedRoster };
  initializeOrganization(resumed, saved, []);
  const restoredHuman = resumed.org.actors.get("copilot");
  const restoredEngine = [...resumed.org.actors.values()].find(a => a.id === "copilot" && a.origin === "agent");
  assert.equal(restoredHuman.employed, false);
  assert.equal(restoredEngine.learning, .8);

  resumedRoster = ["ada", "copilot"];
  syncResidents(resumed);
  assert.equal(restoredHuman.employed, true);
  assert.equal(resumed.org.actors.get("copilot"), restoredHuman);
  assert.equal([...resumed.org.actors.values()].find(a => a.origin === "agent"), restoredEngine);
  assert.deepEqual(organizationSnapshot(resumed).actors.filter(a => a.id === "copilot")
    .map(a => a.identity).sort((a, b) => a.origin.localeCompare(b.origin)),
  [{ origin: "agent", id: "copilot" }, { origin: "resident", id: "copilot" }]);
});

test("generated architecture practice resolves the agent actor on a resident ID collision", () => {
  const ctx = { config: settings({ organization: { knowledge: true } }), roster: () => ["copilot"],
    now: 0, seed: 42, model: { name: item.repo, byId: new Map() } };
  initializeOrganization(ctx, undefined, []);
  ctx.architecture = createArchitecture({ components: [{ id: "core", domain: "ui", region: "menu", repo: item.repo }] });
  submitArchitecture(ctx, {}, { generated: true, activities: ["implementation"], predicted: ["core"],
    discovered: [], detections: [], basedOn: 0 });
  assert.equal(ctx.org.actors.get("copilot").skills.length, 0);
  const engine = [...ctx.org.actors.values()].find(a => a.id === "copilot" && a.origin === "agent");
  assert.equal(engine.skills.length, 1);
});
test("new relationship edges address a colliding agent independently through save and restore", () => {
  let roster = ["ada", "bo"];
  const ctx = { config: settings({ organization: { social: true } }), roster: () => roster,
    now: 0, seed: 42, model: { name: item.repo, byId: new Map() } };
  initializeOrganization(ctx, undefined, []);
  const engine = register(ctx, "copilot", "agent");
  roster = [...roster, "copilot"];
  syncResidents(ctx);

  connect(ctx, "ada", "copilot", "ui", "accepted", "resident", "agent");
  for (let i = 0; i < 4; i++) connect(ctx, "ada", "copilot", "ui", "accepted", "resident", "agent");
  assert.equal(ctx.org.actors.get("ada").edges[0].toOrigin, "agent");
  assert.ok(rapport(ctx, "ada", "copilot", "ui", 2, "resident", "agent") > 2);
  assert.equal(rapport(ctx, "ada", "copilot", "ui", 2), 2);
  assert.equal(engine.origin, "agent");

  const saved = structuredClone({ ...ctx.org, actors: [...ctx.org.actors.values()],
    components: [...ctx.org.components.values()] });
  const resumed = { ...ctx, org: undefined };
  initializeOrganization(resumed, saved, []);
  assert.ok(rapport(resumed, "ada", "copilot", "ui", 2, "resident", "agent") > 2);
  assert.equal(rapport(resumed, "ada", "copilot", "ui", 2), 2);
});
test("agent and outside registrations remain distinct in either order and across saves", () => {
  for (const order of [["agent", "outside"], ["outside", "agent"]]) {
    const ctx = { config: settings({ organization: {} }), roster: () => [], now: 0, seed: 42,
      model: { name: item.repo, byId: new Map() } };
    initializeOrganization(ctx, undefined, []);
    const actors = Object.fromEntries(order.map(origin => [origin, register(ctx, "builder", origin)]));
    actors.agent.learning = .77;
    actors.outside.learning = .33;
    assert.equal(actors.agent.origin, "agent");
    assert.equal(actors.outside.origin, "outside");
    assert.notEqual(actors.agent, actors.outside);
    assert.equal(actorFor(ctx, "builder", "agent"), actors.agent);
    assert.equal(ctx.org.actors.get("builder"), actors.outside);

    const saved = structuredClone({ ...ctx.org, actors: [...ctx.org.actors.values()],
      components: [...ctx.org.components.values()] });
    const resumed = { ...ctx, org: undefined };
    initializeOrganization(resumed, saved, []);
    assert.equal(actorFor(resumed, "builder", "agent").learning, .77);
    assert.equal(resumed.org.actors.get("builder").learning, .33);
  }
});
test("arbitrary human IDs cannot collide with internal agent identity, including after restore", () => {
  const special = "\0agent:builder";
  for (const origin of ["resident", "outside"]) for (const specialFirst of [true, false]) {
    let roster = ["ada"];
    const ctx = { config: settings({ organization: { social: true } }), roster: () => roster,
      now: 0, seed: 42, model: { name: item.repo, byId: new Map() } };
    initializeOrganization(ctx, undefined, []);
    const addSpecial = () => {
      if (origin === "resident") {
        roster = [...roster, special];
        syncResidents(ctx);
        return actorFor(ctx, special);
      }
      return register(ctx, special, "outside");
    };
    const specialActor = specialFirst ? addSpecial() : null;
    const engine = register(ctx, "builder", "agent");
    const human = register(ctx, "builder", "outside");
    const other = specialActor ?? addSpecial();
    const specialEngine = register(ctx, special, "agent");
    assert.equal(other.id, special);
    assert.equal(other.origin, origin);
    assert.notEqual(engine, other);
    assert.notEqual(human, engine);
    engine.learning = .81;
    human.learning = .42;
    other.learning = .23;
    specialEngine.learning = .64;
    connect(ctx, "ada", "builder", "ui", "accepted", "resident", "agent");
    connect(ctx, "ada", special, "ui", "accepted");

    const save = () => JSON.parse(JSON.stringify({ ...ctx.org, actors: [...ctx.org.actors.values()],
      components: [...ctx.org.components.values()] }));
    const saved = save();
    assert.deepEqual(save(), saved);
    for (const rows of [saved.actors, [...saved.actors].reverse()]) {
      const resumed = { ...ctx, org: undefined };
      initializeOrganization(resumed, structuredClone({ ...saved, actors: rows }), []);
      assert.equal(actorFor(resumed, "builder", "agent").learning, .81);
      assert.equal(actorFor(resumed, "builder").learning, .42);
      assert.equal(actorFor(resumed, special).learning, .23);
      assert.equal(actorFor(resumed, special, "agent").learning, .64);
      assert.equal(resumed.org.actors.get("ada").edges.length, 2);
      assert.equal(resumed.org.actors.get("ada").edges.find(e => e.to === "builder").toOrigin, "agent");
      assert.equal(register(resumed, special, origin), actorFor(resumed, special));
      assert.equal(register(resumed, "builder", "agent"), actorFor(resumed, "builder", "agent"));
    }
  }
});
test("historical agent-only records restore alongside a resident with the former internal key", () => {
  const special = "\0agent:builder";
  let roster = ["ada", special];
  const ctx = { config: settings({ organization: { social: true } }), roster: () => roster,
    now: 0, seed: 42, model: { name: item.repo, byId: new Map() } };
  initializeOrganization(ctx, undefined, []);
  register(ctx, "builder", "agent").learning = .87;
  actorFor(ctx, special).learning = .21;
  connect(ctx, "ada", "builder", "ui", "accepted");
  const saved = JSON.parse(JSON.stringify({ ...ctx.org, actors: [...ctx.org.actors.values()],
    components: [...ctx.org.components.values()] }));
  delete saved.sharedSkills;
  roster = [...roster, "builder"];
  const restore = input => {
    const resumed = { ...ctx, org: undefined };
    initializeOrganization(resumed, structuredClone(input), []);
    assert.equal(actorFor(resumed, "builder", "agent").learning, .87);
    assert.equal(actorFor(resumed, special).learning, .21);
    assert.equal(actorFor(resumed, "builder").origin, "resident");
    assert.equal(actorFor(resumed, "ada").edges[0].toOrigin, "agent");
    return JSON.parse(JSON.stringify({ ...resumed.org, actors: [...resumed.org.actors.values()],
      components: [...resumed.org.components.values()] }));
  };
  const checkpoint = restore(saved);
  assert.deepEqual(restore(saved), checkpoint);
  assert.deepEqual(restore(checkpoint), checkpoint);
});
test("legacy unqualified relationship edges keep targeting an outside actor on save restore", () => {
  let roster = ["ada"];
  const ctx = { config: settings({ organization: { social: true } }), roster: () => roster,
    now: 0, seed: 42, model: { name: item.repo, byId: new Map() } };
  initializeOrganization(ctx, undefined, []);
  const outside = register(ctx, "copilot", "outside");
  outside.employed = true;
  connect(ctx, "ada", "copilot", "ui", "accepted", "resident", "outside");
  const edge = ctx.org.actors.get("ada").edges[0];
  assert.equal(edge.toOrigin, undefined);
  assert.ok(rapport(ctx, "ada", "copilot", "ui", 2) > 2);

  const saved = structuredClone({ ...ctx.org, actors: [...ctx.org.actors.values()],
    components: [...ctx.org.components.values()] });
  roster = ["ada", "copilot"];
  const resumed = { ...ctx, org: undefined };
  initializeOrganization(resumed, saved, []);
  const restoredEdge = resumed.org.actors.get("ada").edges[0];
  assert.equal(restoredEdge.toOrigin, undefined);
  assert.ok(rapport(resumed, "ada", "copilot", "ui", 2) > 2);
  assert.equal(rapport(resumed, "ada", "copilot", "ui", 2, "resident", "agent"), 2);
});
test("human authors and sponsors stay distinct from engine-only pull attribution", () => {
  for (const residentId of ["ada", "copilot"]) {
    const data = { ...C.emptyCity("sample/pull-attribution"),
      people: [{ id: residentId, avatar: "mona" }], pulls: [] };
    const world = C.createWorld(data, { step: 1 / 30,
      simulation: { organization: { knowledge: true, reputation: true }, meetings: [], flakePercent: 0 } });
    world.playbooks.enable(C.playbooks[1], [residentId]);
    world.playbooks.disable(C.playbooks[1].id);

    const opened = C.toState(world.model);
    opened.pulls = [
      { id: "human-authored", author: "mona", checks: "success",
        work: { authorId: residentId, regions: ["human-region"] } },
      { id: "engine-only", author: "copilot", checks: "success", work: { regions: ["engine-region"] } },
      { id: "engine-sponsored", author: "copilot", checks: "success",
        work: { sponsor: residentId, regions: ["sponsor-region"] } },
    ];
    world.update(opened);
    world.step();

    const actor = (id, origin) => world.playbooks.save().organization.actors
      .find(row => row.id === id && row.origin === origin);
    const regions = row => row.skills.map(skill => JSON.parse(skill.path)[2]).sort();
    const human = actor(residentId, "resident");
    const engine = actor("copilot", "agent");
    assert.equal(human.pulls, 2);
    assert.deepEqual(regions(human), ["human-region", "sponsor-region"]);
    assert.equal(engine.pulls, 0);
    assert.deepEqual(regions(engine), []);

    const merged = C.toState(world.model);
    for (const pull of merged.pulls) pull.state = "merged";
    world.update(merged);
    for (let i = 0; i < 5 && world.playbooks.snapshot().stats.merges < 3; i++) world.step();

    const humanAfterMerge = actor(residentId, "resident");
    const engineAfterMerge = actor("copilot", "agent");
    assert.equal(world.playbooks.snapshot().stats.merges, 3);
    assert.equal(humanAfterMerge.merges, 2);
    assert.deepEqual(regions(humanAfterMerge), ["human-region", "sponsor-region"]);
    assert.equal(engineAfterMerge.merges, 0);
    assert.deepEqual(regions(engineAfterMerge), ["engine-region", "sponsor-region"]);
    assert.ok(engineAfterMerge.evidence.some(row => row.kind === "delivery" && row.good === 2));
  }
});
test("a rostered outside contributor keeps the same actor and history across save/restore", () => {
  let roster = [];
  const ctx = { config: settings({ organization: {} }), roster: () => roster, now: 0, seed: 42,
    model: { name: item.repo, byId: new Map() } };
  initializeOrganization(ctx, undefined, []);
  const outside = register(ctx, "joiner", "outside");
  outside.learning = .73;
  outside.pulls = 2;
  outside.career.push({ at: 0, event: "participated" });

  roster = ["joiner"];
  syncResidents(ctx);
  assert.equal(ctx.org.actors.get("joiner"), outside);
  assert.equal(outside.origin, "outside");
  assert.equal(outside.employed, true);
  assert.equal(outside.stage, "observer");
  assert.equal(outside.access, "read");
  assert.equal(outside.learning, .73);
  assert.equal(outside.pulls, 2);

  const saved = structuredClone({ ...ctx.org, actors: [...ctx.org.actors.values()],
    components: [...ctx.org.components.values()] });
  const resumed = { ...ctx, org: undefined };
  initializeOrganization(resumed, saved, []);
  const restored = resumed.org.actors.get("joiner");
  assert.equal(restored.origin, "outside");
  assert.equal(restored.employed, true);
  assert.equal(restored.learning, .73);
  assert.equal(restored.pulls, 2);
  assert.deepEqual(restored.career, outside.career);
});
test("reputation preference ranks the recorded author while accepted delivery credits its engine", () => {
  const ctx = { config: settings({ organization: { reputation: true } }), roster: () => ["copilot", "sponsor"], now: 0, seed: 42,
    model: { name: item.repo, byId: new Map() } };
  initializeOrganization(ctx, undefined, []);
  const pull = { id: "agent-pull", kind: "pull", author: "copilot", sponsor: "sponsor",
    identity: { engine: "copilot" }, domain: "ui", bugs: [] };
  accepted(ctx, pull);
  for (let i = 0; i < 30; i++) {
    evidence(ctx, "copilot", "delivery", "ui", false);
    evidence(ctx, "sponsor", "delivery", "ui", true);
  }

  const resident = standingScore(ctx, "copilot", "ui", "delivery", 0, "resident");
  const engine = standingScore(ctx, "copilot", "ui", "delivery", 0, "agent");
  const sponsor = standingScore(ctx, "sponsor", "ui", "delivery", 0);
  assert.notEqual(resident, engine);
  assert.notEqual(engine, sponsor);
  assert.equal(preferenceFor(ctx, { riskAversion: 0 }, pull, "reputation"), resident);
  assert.equal(preferenceFor(ctx, { riskAversion: 0 }, { ...pull, author: undefined }, "reputation"), engine);
  assert.equal(ctx.org.actors.get("copilot").evidence.find(r => r.kind === "delivery").good, 0);
  assert.equal(actorFor(ctx, "copilot", "agent").evidence.find(r => r.kind === "delivery").good, 1);
});
test("documentation takes capacity, survives its writer and teaches a second resident", () => {
  const w = town({}, {}, { people: [{ id: "ada", avatar: "mona" }, { id: "bo", avatar: "ducky" }],
    issues: [{ id: "i", work: { domain: "ui", regions: ["menu"] } }] });
  const path = w.playbooks.organization().components[0].path;
  w.playbooks.intervene("document", "ada", { path });
  run(w, .04);
  assert.equal(w.playbooks.organization().components[0].sources.length, 0);
  assert.equal(w.playbooks.status("ada").reason, "Investing in community");
  run(w, .04);
  w.playbooks.intervene("depart", "ada");
  w.playbooks.intervene("read", "bo", { path });
  run(w, .05);
  assert.equal(w.playbooks.organization().invested, 150 * 60);
  assert.ok(actor(w, "bo").skills[0].value > 0);
});
test("roster removal cancels teaching and cannot supply off-roster work", () => {
  const w = town({}, {}, { people: [{ id: "ada", avatar: "mona" }, { id: "bo", avatar: "ducky" }],
    issues: [{ id: "menu" }] });
  const board = w.playbooks, path = board.organization().components[0].path;
  board.intervene("mentor", "ada", { path, recipient: "bo" });
  run(w, .01);
  const spent = board.organization().invested;
  assert.ok(spent > 0);
  const data = C.toState(w.model);
  data.people = data.people.filter(p => p.id !== "bo");
  w.update(data);
  run(w, .1);
  assert.equal(actor(w, "bo").employed, false);
  assert.equal(board.organization().invested, spent);
  assert.deepEqual(board.organization().projects, []);
  assert.throws(() => board.intervene("document", "bo", { path }), /Unavailable/);
  assert.throws(() => board.intervene("mentor", "ada", { path, recipient: "bo" }), /Unavailable/);
});

test("hiring after reload does not recycle a departed resident's identity", () => {
  const w = town({});
  const [former] = w.updateTeam([], ["ducky"]);
  w.updateTeam([former], []);
  const save = JSON.parse(JSON.stringify(saveOf(w)));
  const copy = C.createWorld(save.data, w.game, { lots: save.lots, playbookState: save.playbooks });
  const [hire] = copy.updateTeam([], ["ducky"]);
  assert.notEqual(hire, former);
  assert.equal(actor(copy, former).employed, false);
  assert.equal(actor(copy, former).stage, "departed");
  assert.equal(actor(copy, hire).stage, "user");
});

test("reading uses access and source type, not expertise or public standing", () => {
  const ctx = context({ humanRetrieval: 100, aiRetrieval: 100, knowledge: false });
  const visitor = register(ctx, "visitor");
  const path = JSON.stringify([item.repo, item.domain, item.regions[0]]);
  remember(ctx, path, "decision", "ada", 1);
  evidence(ctx, visitor.id, "delivery", "ui", true);
  assert.equal(retrieve(ctx, visitor.id, item), 0);
  assert.equal(retrieve(ctx, "bo", item), .9);
  remember(ctx, path, "discussion", "ada", 1);
  assert.ok(retrieve(ctx, visitor.id, item) > 0);
  assert.equal(retrieve(ctx, "copilot", item), 0);
  remember(ctx, path, "documentation", "ada", 1);
  assert.equal(retrieve(ctx, "copilot", item), .9);
  assert.equal(knowledge(ctx, "bo", item), 0);
});
test("an assigned stewardship rule delays the winning code claim and survives a mid-project save", () => {
  const w = town({}, {}, { issues: [{ id: "menu", work: { domain: "ui", regions: ["menu"] } }] });
  const book = structuredClone(C.playbooks.find(b => b.id === "town.code"));
  book.contributes.find(row => row.rule).rule.stewardship = { action: "document", everyDays: 7 };
  w.playbooks.enable(book, ["ada"]);
  run(w, .03);
  const save = JSON.parse(JSON.stringify(saveOf(w)));
  assert.equal(save.playbooks.jobs.length, 0);
  assert.ok(save.playbooks.organization.projects[0].left > 0);
  const copy = C.createWorld(save.data, w.game, { lots: save.lots, playbookState: save.playbooks });
  for (const world of [w, copy]) run(world, .15);
  assert.deepEqual(w.playbooks.organization(), copy.playbooks.organization());
  assert.equal(w.playbooks.organization().components[0].sources[0].kind, "documentation");
  assert.ok(w.playbooks.snapshot().trace.some(r => r.type === "claimed" && r.time >= 10.5 * 3600));
});
test("unassisted work stays human even when the developer prefers tutor assistance", () => {
  const w = town({}, {}, { issues: [{ id: "task", work: { domain: "ui", regions: ["menu"] } }] },
    { ada: { interactionStrategy: "tutor" } }, { developerModel: true });
  w.playbooks.enable(C.playbooks.find(book => book.id === "town.code"), ["ada"]);
  run(w, 1);
  const history = actor(w, "ada").developerActivities.history;
  assert.ok(history.length > 0);
  assert.ok(history.every(row => row.strategy === "manual"));
  const implementation = history.find(row => row.activity === "implementation");
  assert.ok(implementation);
  assert.equal(implementation.actor, "human");
  assert.equal(implementation.humanParticipation, 1);
  assert.equal(implementation.contextAvailability.includes("components"), true);
  assert.equal(w.errors.length, 0);
});
test("per-developer learning assumptions are installed in canonical organization state", () => {
  const ctx = { config: settings({ developerModel: true, developers: {
    ada: { learningAlternative: "offloading", learningRate: 0.25, forgettingRateDaily: 0 },
  } }),
    roster: () => ["ada"], now: 0, seed: 42, model: { name: item.repo } };
  initializeOrganization(ctx);
  assert.deepEqual({
    alternative: ctx.org.actors.get("ada").developerProfile.learningAlternative,
    learningRate: ctx.org.actors.get("ada").developerProfile.learningRate,
    forgettingRateDaily: ctx.org.actors.get("ada").developerProfile.forgettingRateDaily,
  }, { alternative: "offloading", learningRate: 0.25, forgettingRateDaily: 0 });
});
test("personal confidence learns only from human delivery evidence and stays separate from capabilities", () => {
  const ctx = { config: settings({ organization: {}, developerModel: true }),
    roster: () => ["ada"], now: 100, seed: 42, model: { name: item.repo } };
  initializeOrganization(ctx);
  const profile = ctx.org.actors.get("ada").developerProfile;
  const before = profile.beliefs.personalConfidence;
  const capabilities = structuredClone(profile.capabilities);
  const pull = { id: "human-pr", revision: 1, author: "ada", domain: "ui", bugs: [], resolved: [] };

  accepted(ctx, pull);
  const after = profile.beliefs.personalConfidence;
  accepted(ctx, pull);
  assert.ok(after > before);
  assert.equal(profile.beliefs.personalConfidence, after);
  accepted(ctx, { ...pull, id: "agent-pr", identity: { engine: "copilot" } });
  assert.equal(profile.beliefs.personalConfidence, after);
  assert.deepEqual(profile.capabilities, capabilities);

  const snapshot = organizationSnapshot(ctx).actors.find(actor => actor.id === "ada");
  assert.equal(snapshot.developerBeliefs.personalConfidence, after);
  assert.equal("capabilities" in snapshot, false);
});
test("legacy organization runs do not learn developer activities unless the model is enabled", () => {
  const w = town({}, {}, { issues: [{ id: "task", work: { domain: "ui", regions: ["menu"] } }] });
  w.playbooks.enable(C.playbooks.find(book => book.id === "town.code"), ["ada"]);
  run(w, 1);
  assert.equal("developerActivities" in actor(w, "ada"), false);
  assert.ok(w.playbooks.save().organization.actors.every(a => !a.developerProfile));
  assert.equal("developerBeliefs" in actor(w, "ada"), false);
  assert.equal(w.errors.length, 0);
});
test("inactive residents stop bidding; a return preserves identity without changing permissions", () => {
  const w = town({ dormantDays: 1, exitPerTenThousand: 0, returnPercent: 0, maintainers: ["ada"] });
  run(w, 2);
  assert.equal(actor(w, "ada").stage, "dormant");
  assert.equal(w.playbooks.status("ada").reason, "Not participating");
  w.playbooks.intervene("reengage", "ada");
  assert.equal(actor(w, "ada").stage, "maintainer");
  w.playbooks.intervene("resign", "ada");
  assert.equal(actor(w, "ada").access, "write");
  w.playbooks.intervene("depart", "ada");
  assert.throws(() => w.playbooks.intervene("reengage", "ada"), /Unavailable/);
  assert.equal(w.playbooks.status("ada").reason, "Not participating");
});

test("matched demand, onboarding friction and save-resume with recurring outside authors", () => {
  const demand = { pullsPerWeek: 21, newcomerPercent: 0, mergedReturnPercent: 100 };
  const base = town(null, demand), blocked = town({ onboardingPercent: 0 }, demand);
  const w = town({ onboardingPercent: 100, exitPerTenThousand: 0 }, demand);
  for (const world of [base, blocked, w]) run(world, 3);
  assert.equal(base.playbooks.organization(), null);
  assert.deepEqual(blocked.playbooks.community().arrivals, base.playbooks.community().arrivals);
  assert.equal(blocked.playbooks.community().contributors, 0);
  assert.ok(w.playbooks.organization().actors.some(a => a.pulls > 1 && a.firstMerge !== null));
  const save = JSON.parse(JSON.stringify(saveOf(w)));
  const copy = C.createWorld(save.data, w.game, { lots: save.lots, playbookState: save.playbooks });
  run(copy, 3);
  run(w, 3);
  assert.deepEqual(copy.playbooks.organization(), w.playbooks.organization());
});

test("all mechanisms disabled preserve community draws, work and public outcomes", () => {
  const arrivals = { issuesPerWeek: 9, pullsPerWeek: 14, patienceHours: 30 };
  const base = town(null, arrivals);
  const off = town({ lifecycle: false, knowledge: false, memory: false, social: false, reputation: false }, arrivals);
  for (const w of [base, off]) run(w, 9);
  const { organization, ...snapshot } = off.playbooks.snapshot();
  assert.deepEqual(snapshot, base.playbooks.snapshot());
  assert.deepEqual(C.toState(off.model), C.toState(base.model));
  assert.ok(organization.actors.every(a => !a.edges.length && !a.skills.length && !a.evidence.length));
});

test("invitations require repeat accepted participation and do not grant employment or write access", () => {
  const ctx = context();
  const outside = register(ctx, "visitor");
  participate(ctx, outside.id, "issue");
  participate(ctx, outside.id, "pull");
  assert.equal(outside.stage, "first-time");
  participate(ctx, outside.id, "merged");
  assert.equal(changeRole(ctx, outside.id, "invite"), false);
  participate(ctx, outside.id, "pull");
  assert.equal(outside.stage, "recurring");
  assert.ok(changeRole(ctx, outside.id, "invite"));
  assert.ok(changeRole(ctx, outside.id, "promote"));
  assert.equal(outside.stage, "maintainer");
  assert.equal(outside.access, "read");
  assert.equal(outside.employed, false);
  assert.ok(changeRole(ctx, outside.id, "resign"));
  assert.equal(outside.stage, "recurring");
});

test("a late merge updates an absent author's public history without teaching or reactivating them", () => {
  const ctx = context();
  participate(ctx, "ada", "pull");
  changeRole(ctx, "ada", "depart");
  ctx.now = DAY;
  participate(ctx, "ada", "merged");
  landKnowledge(ctx, item);
  const a = ctx.org.actors.get("ada");
  assert.equal(a.firstMerge, DAY);
  assert.equal(a.last, 0);
  assert.equal(a.stage, "departed");
  assert.deepEqual(a.skills, []);
});

test("maintenance credit and component fixes survive a later push by someone else", () => {
  const ctx = context();
  ctx.model.byId = new Map();
  ctx.ledger = defectLedger();
  ctx.suites = suites(ctx.config);
  const bugs = ["one", "two"].map(id => ({ id, type: "correctness", components: ["menu"], origin: 0,
    assigned: true, found: "test", severity: 1, units: 0 }));
  const p = { ...item, regions: ["menu", "editor"], key: "pr", episode: 1, revision: 0,
    repair: { initialQuality: 80 }, history: [], bugs, resolved: [] };
  revise(ctx, p, { id: "bo", skills: { ui: 100 } }, { findings: ["one", "two"], changedLines: 0 });
  revise(ctx, p, { id: "ada", skills: { ui: 100 } }, { findings: [], changedLines: 0 });
  landKnowledge(ctx, p);
  accepted(ctx, p);
  const credit = id => ctx.org.actors.get(id).evidence.find(r => r.kind === "maintenance" && r.domain === "ui");
  assert.equal(credit("bo").good, 1);
  assert.equal(credit("ada"), undefined);
  const fixes = [...ctx.org.components.values()].flatMap(c => c.sources.filter(s => s.kind === "fix"));
  assert.deepEqual(fixes.map(s => [JSON.parse(s.path)[2], s.author]), [["menu", "bo"]]);
});

test("bounded component churn preserves an active writing project and limits expertise and ties", () => {
  const ctx = context();
  practice(ctx, "ada", item, 1);
  const path = ctx.org.actors.get("ada").skills[0].path;
  ctx.org.projects.push({ path, owner: "ada", action: "document", left: 60 });
  for (let i = 0; i < 1024; i++) {
    ctx.now++;
    const outsider = register(ctx, `outside-${i}`);
    connect(ctx, "bo", outsider.id, "ui", "assist");
    practice(ctx, "bo", { ...item, regions: [`menu-${i}`] }, 1);
  }
  assert.equal(ctx.org.components.size, 512);
  assert.ok(knowledge(ctx, "ada", item) > 0);
  assert.equal(ctx.org.actors.get("bo").skills.length, 64);
  assert.equal(ctx.org.actors.get("bo").edges.length, 32);
});

test("expert requests use public review receipts, not latent expertise or the author's own work", () => {
  const ctx = context(), pull = { ...item, contributors: ["ada"] };
  practice(ctx, "bo", item, 20);
  ctx.receipts = [];
  assert.equal(expertReviewer(ctx, pull), null);
  const paths = [JSON.stringify([item.repo, item.domain, item.regions[0]])];
  ctx.receipts.push({ owner: "ada", paths }, { owner: "bo", paths });
  assert.equal(expertReviewer(ctx, pull), "bo");
  changeRole(ctx, "bo", "depart");
  assert.equal(expertReviewer(ctx, pull), null);
});

test("paired one-day survival draws respond to workload, not roster order", () => {
  function cohort(hours, reverse) {
    const ctx = context({ exitPerTenThousand: 1000 });
    const ids = Array.from({ length: 1000 }, (_, i) => `outsider-${i}`);
    for (const id of reverse ? ids.toReversed() : ids) {
      register(ctx, id);
      participate(ctx, id, "repair", hours * 3600);
    }
    ctx.now = DAY;
    advanceOrganization(ctx);
    return ids.filter(id => ctx.org.actors.get(id).stage === "departed");
  }
  const rested = cohort(1, false), pressured = cohort(8, true);
  assert.deepEqual(cohort(1, true), rested);
  assert.ok(pressured.length > rested.length + 15);
  assert.ok(rested.every(id => pressured.includes(id)));
});

test("only resolved production incidents teach the responder and create response evidence", () => {
  const w = C.createWorld({ ...C.emptyCity("sample/airport"),
    deployments: [{ id: "site", environment: "github-pages", status: "success" }] },
  { seed: 3, production: { order: ["mona"], baseline: 1, weather: "storm", delay: 0 }, simulation: { organization: {} } });
  w.playbooks.enable(C.playbooks[0], ["mona"]);
  run(w, 1);
  const responder = actor(w, "mona"), resolved = w.production.incidents.filter(i => i.resolved);
  assert.ok(resolved.length > 0);
  const operations = responder.skills.map(s => JSON.parse(s.path)).filter(([, domain]) => domain === "ops");
  assert.deepEqual(operations.map(([, , region]) => region), ["incident-response"]);
  const count = responder.evidence.find(r => r.kind === "response" && r.domain === "ops").good;
  assert.equal(Math.ceil(count), resolved.length);
  assert.ok(actor(w, "ducky").edges.some(e => e.to === "mona" && e.reliability > 0));
});
