import assert from "node:assert/strict";
import test from "node:test";
import { recordDeveloperActivity } from "../src/engine/developer-model.js";
import { emptyCity } from "../src/engine/picker.js";
import { createWorld } from "../src/engine/world.js";
import { index, observeDecision, reviewerScores, reviewPaths } from "../src/engine/playbooks/decision.js";
import { expertise, knowledge, landKnowledge, practice, remember, retrieve, studyPath } from "../src/engine/playbooks/knowledge.js";
import { draw, STARTERS } from "../src/engine/playbooks/manifest.js";
import { initializeOrganization } from "../src/engine/playbooks/organization.js";
import { DAY, WEEK, developer, settings } from "../src/engine/playbooks/settings.js";

function fixture(options = {}) {
  const item = { id: "p", key: "key", head: "head", repo: "example/repo", domain: "ui", regions: ["left", "right"],
    author: "ada", votes: [], conflicts: 0 };
  const entity = { id: "p", repo: item.repo };
  const ctx = { config: settings({ organization: { halfLifeDays: 2, obsoletePercent: 50, humanRetrieval: 100,
    aiRetrieval: 100, ...options.organization }, developerModel: options.developerModel ?? false,
  developers: { ada: { skills: { ui: 40 } }, bo: { skills: { ui: 80 } } } }),
  now: 10 * DAY, seed: "characterization", model: { name: item.repo, byId: new Map([["p", entity]]) },
  items: new Map([["p", item]]), roster: () => ["ada", "bo"], receipts: [], jobs: new Map(), merges: [], stats: {} };
  initializeOrganization(ctx);
  ctx.org.actors.get("ada").learning = .5;
  return { ctx, item, ada: developer(ctx.config, "ada"), paths: reviewPaths(ctx, item) };
}

function observation(ctx, person) {
  const [offer] = observeDecision(ctx, person, [{ action: "review", target: "p", seat: 0, rule: "r", opened: ctx.now,
    numerator: 1, expectedMinutes100: 100, pay: 1, parts: { base: 1, urgency: 0, affinity: 0, preference: 0,
      relationship: 0 } }], 1, 0, 0, true).offers;
  return offer;
}

test("component knowledge, retrieval, reviewer coverage and observation use distinct formulas", () => {
  const { ctx, item, ada, paths } = fixture();
  studyPath(ctx, ctx.org.actors.get("ada"), paths[0], 1);
  remember(ctx, paths[1], "documentation", "bo", 1);
  ctx.receipts.push({ at: ctx.now - WEEK, owner: "ada", paths: [paths[1]] });
  const k = (1 - Math.exp(-.5 * ctx.config.organization.learningPercent / 100)) / 2;
  assert.equal(knowledge(ctx, "ada", item), k);
  assert.equal(retrieve(ctx, "ada", item), .9 / 2);
  assert.equal(expertise(ctx, ada, item), 40 + Math.round(60 * (k + (1 - k) * .45 * .5)));
  const score = reviewerScores(ctx, "expert")(ada, "p");
  assert.deepEqual([score.f, score.E, score.score], [.5, 45, 45]);
  const offer = observation(ctx, ada);
  assert.equal(offer.signals.familiarity, k);
  assert.equal(offer.features[index.skill], 40);
  const random = reviewerScores(ctx, "random")(ada, "p");
  assert.equal(random.score, draw(10000, ctx.seed, item.key, item.head, ada.id, "review-seat"));

  ctx.now += 2 * DAY;
  ctx.org.components.get(paths[0]).version++;
  assert.equal(knowledge(ctx, "ada", item), k / 4);
  assert.equal(retrieve(ctx, "ada", item), (1 - (1 - .9 * .5)) / 2);
  assert.equal(observation(ctx, ada).signals.familiarity, k / 4);
  assert.equal(reviewerScores(ctx, "random")(ada, "p").score, random.score);
});

test("landing attributes learning to active author and engine, with separately attributed sources", () => {
  const { ctx, item, paths } = fixture();
  Object.assign(item, { author: "ada", sponsor: "bo", identity: { engine: "copilot" },
    resolved: [{ components: ["left"], resolvedBy: "bo" }], specification: { seconds: { writeTests: 1 } } });
  ctx.org.actors.get("ada").stage = "dormant";
  landKnowledge(ctx, item);
  assert.equal(knowledge(ctx, "ada", item), 0);
  assert.equal(knowledge(ctx, "bo", item), 0);
  assert.ok(knowledge(ctx, "copilot", item) > 0);
  assert.deepEqual(ctx.org.components.get(paths[0]).sources.map(s => [s.kind, s.author, s.at, s.version]),
    [["fix", "bo", ctx.now, 1], ["tests", "ada", ctx.now, 1]]);
  assert.deepEqual(ctx.org.components.get(paths[1]).sources.map(s => [s.kind, s.author]), [["tests", "ada"]]);
});

test("a resident and engine with the same ID currently share an actor and receive duplicate landing practice", () => {
  const world = createWorld({ ...emptyCity("sample/collision"),
    people: [{ id: "copilot", avatar: "mona", label: "Resident" }],
    pulls: [{ id: "p", author: "copilot", checks: "success", work: { authorId: "copilot" } }],
  }, { simulation: { organization: { knowledge: true } } });
  world.playbooks.enable(STARTERS.find(book => book.id === "town.review"), ["copilot"]);
  const saved = world.playbooks.save();
  assert.equal(saved.organization.actors.find(actor => actor.id === "copilot").origin, "resident");
  assert.equal(saved.items.find(([id]) => id === "p")[1].identity.engine, "copilot");

  const { ctx, item } = fixture();
  ctx.roster = () => ["copilot"];
  delete ctx.org;
  initializeOrganization(ctx);
  Object.assign(item, { author: "copilot", identity: { engine: "copilot" } });
  const actor = ctx.org.actors.get("copilot");
  assert.equal(actor.origin, "resident");
  landKnowledge(ctx, item);
  const rate = actor.learning * ctx.config.organization.learningPercent / 100;
  assert.equal(knowledge(ctx, "copilot", item), 1 - Math.exp(-rate));
  assert.ok(knowledge(ctx, "copilot", item) > 1 - Math.exp(-rate / 2));
});

test("profile activity and component learning remain independent and opt-in", () => {
  const { ctx, item, ada } = fixture({ developerModel: true });
  const profile = ctx.org.actors.get("ada").developerProfile;
  const before = expertise(ctx, ada, item);
  recordDeveloperActivity(profile, { activity: "implementation", at: ctx.now, effortHours: 2,
    engagement: 1, feedback: 1, challenge: 1, humanParticipation: 1 });
  assert.notEqual(profile.capabilities.implementation, profile.baseline.implementation);
  assert.equal(knowledge(ctx, "ada", item), 0);
  assert.equal(expertise(ctx, ada, item), before);
  const capabilities = structuredClone(profile.capabilities), confidence = profile.beliefs.personalConfidence;
  practice(ctx, "ada", item, 1);
  assert.ok(knowledge(ctx, "ada", item) > 0);
  assert.deepEqual(profile.capabilities, capabilities);
  assert.equal(profile.beliefs.personalConfidence, confidence);

  const disabled = fixture({ organization: { knowledge: false, memory: false } });
  practice(disabled.ctx, "ada", disabled.item, 1);
  remember(disabled.ctx, disabled.paths[0], "documentation", "ada", 1);
  assert.equal(disabled.ctx.org.actors.get("ada").developerProfile, undefined);
  assert.equal(knowledge(disabled.ctx, "ada", disabled.item), 0);
  assert.equal(retrieve(disabled.ctx, "ada", disabled.item), 0);
  assert.equal(expertise(disabled.ctx, disabled.ada, disabled.item), 40);
  assert.equal(observation(disabled.ctx, disabled.ada).signals.familiarity, 0);
  assert.deepEqual(disabled.ctx.org.actors.get("ada").skills, []);
  assert.ok([...disabled.ctx.org.components.values()].every(c => c.sources.length === 0));
});

test("knowledge and memory can be enabled independently", () => {
  const memoryOnly = fixture({ organization: { knowledge: false, memory: true } });
  remember(memoryOnly.ctx, memoryOnly.paths[0], "documentation", "ada", 1);
  practice(memoryOnly.ctx, "ada", memoryOnly.item, 1);
  assert.equal(knowledge(memoryOnly.ctx, "ada", memoryOnly.item), 0);
  assert.equal(retrieve(memoryOnly.ctx, "ada", memoryOnly.item), .9 / 2);
  assert.equal(expertise(memoryOnly.ctx, memoryOnly.ada, memoryOnly.item), 40 + Math.round(60 * .45 * .5));

  const knowledgeOnly = fixture({ organization: { knowledge: true, memory: false } });
  remember(knowledgeOnly.ctx, knowledgeOnly.paths[0], "documentation", "ada", 1);
  practice(knowledgeOnly.ctx, "ada", knowledgeOnly.item, 1);
  assert.ok(knowledge(knowledgeOnly.ctx, "ada", knowledgeOnly.item) > 0);
  assert.equal(retrieve(knowledgeOnly.ctx, "ada", knowledgeOnly.item), 0);
  assert.equal(expertise(knowledgeOnly.ctx, knowledgeOnly.ada, knowledgeOnly.item),
    40 + Math.round(60 * knowledge(knowledgeOnly.ctx, "ada", knowledgeOnly.item)));
});

test("practice uses each actor's access and each path's memory, retaining prior learning at the current clock", () => {
  const { ctx, item, paths } = fixture();
  const ada = ctx.org.actors.get("ada");
  remember(ctx, paths[0], "discussion", "bo", 1);
  studyPath(ctx, ada, paths[0], 1);
  const first = ada.skills[0].value;
  ctx.now += 2 * DAY;
  practice(ctx, "ada", item, 1);
  const rate = ada.learning * ctx.config.organization.learningPercent / 100;
  const access = 1 - (1 - .35 * .5);
  const left = ada.skills.find(s => s.path === paths[0]);
  const right = ada.skills.find(s => s.path === paths[1]);
  assert.deepEqual(left, { path: paths[0], value: 1 - (1 - first * .5) * Math.exp(-(1 + access) * rate),
    version: 0, at: ctx.now });
  assert.deepEqual(right, { path: paths[1], value: 1 - Math.exp(-rate), version: 0, at: ctx.now });
  assert.deepEqual(ctx.org.actors.get("bo").skills, []);
});

test("absent organization and missing domain skill preserve their existing fallbacks", () => {
  const { ctx, item, ada } = fixture();
  delete ctx.org;
  assert.equal(knowledge(ctx, "ada", item), 0);
  assert.equal(retrieve(ctx, "ada", item), 0);
  assert.equal(expertise(ctx, ada, item), 40);
  assert.equal(expertise(ctx, ada, { ...item, domain: "api" }), undefined);
  assert.equal(reviewerScores(ctx, "expert")(ada, "p").score, 20);
});
