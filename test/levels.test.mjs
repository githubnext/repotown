import assert from "node:assert/strict";
import { test } from "node:test";
import RepoTown from "../public/engine/city.js";
import { createLevels, levels, playLevel, readCampaign, registerChallenge, registerMetric, updateTutorialCopy } from "../public/levels.js";
import { openProfile } from "../public/mastery-profile.js";
import { observeOrganization } from "../public/organization.js";
import { startRound } from "../public/orchestrator.js";
import catalog from "../src/engine/levels.contributes.json" with { type: "json" };
import { enableStarters, randomWorld } from "../public/random-world.js";
import { issueName, pullName, safeSlug } from "../src/engine/safe-names.js";
import { createMachine } from "../src/engine/townbyte/runtime.js";
import { lotAt } from "../src/engine/layout.js";
import { DAY } from "../src/engine/economy.js";
import { createGauntlet, GAUNTLET_SOURCE, KNOBS, reviewBatch, scoreReviews, setKnob } from "../src/engine/review-gauntlet.js";
import { playsCleanly } from "../src/engine/scripts.js";

function assignTask(mission, world, tile = { x: 2.5, z: -0.5 }) {
  const draft = mission.choose(tile);
  assert.ok(draft);
  const lot = lotAt(world.plan, tile.x, tile.z);
  world.fileIssue({ ...draft, assignee: "copilot" }, "You", { lot });
  world.step();
  world.step();
}

test("synthetic names never echo seed text or accept arbitrary suffixes and topics", () => {
  const seed = "example@example.org/東京";
  const names = Array.from({ length: 100 }, (_, i) => safeSlug(seed, i + 1));
  assert.equal(new Set(names).size, names.length);
  assert.equal(safeSlug(seed, 1), names[0]);
  for (const name of names) assert.match(name, /^[a-z]+-[a-z]+-[1-9]\d*$/);
  assert.throws(() => safeSlug(seed, "1/private"), /positive integer/);
  for (const generate of [issueName, pullName]) assert.throws(() => generate(() => 0, seed), /domain/);
});

test("random repositories use readable names and keep work titles aligned with their regions", () => {
  const { data } = randomWorld({ seed: 42, size: 8, affinity: 50, experience: 50,
    profile: { issues: 12, pulls: 8, reviewers: 2 } });
  assert.match(data.name, /^synthetic-42\/[a-z]+-[a-z]+-1$/);
  for (const issue of data.issues) {
    assert.ok(issue.title.endsWith(` for ${issue.work.regions[0]}`));
    assert.match(issue.title, /^[A-Za-z ]+$/);
  }
  for (const pull of data.pulls) {
    assert.match(pull.title, /^[A-Za-z ]+ \(\d+\)$/);
    assert.match(pull.branch, /^review\/[a-z]+-[a-z]+-\d+$/);
  }
});

test("random town recipes reproduce a bounded synthetic workforce with the requested delegation mix", () => {
  const recipe = { seed: 42, size: 63, affinity: 25, experience: 50, workload: 2 };
  const town = randomWorld(recipe);
  assert.deepEqual(randomWorld(JSON.parse(JSON.stringify(recipe))), town);
  assert.notDeepEqual(randomWorld({ ...recipe, seed: 43 }).data.issues, town.data.issues);
  const worlds = [town, ...town.neighbors].map(t => RepoTown.createWorld(t.data, t.game));
  assert.deepEqual(worlds.map(w => w.model.people.length), [19, 19, 19, 18]);
  assert.equal(new Set(worlds.flatMap(w => w.model.people.map(p => p.id))).size, recipe.size + 12);
  const profiles = worlds.flatMap(w => Object.values(w.game.simulation.developers));
  assert.equal(profiles.filter(d => d.sessionLimit).length, 16);
  assert.equal(profiles.filter(d => d.proficiency === "experienced").length, 8);
  assert.throws(() => randomWorld({ ...recipe, affinity: 101 }), /affinity/);
  assert.throws(() => randomWorld({ ...recipe, size: 0 }), /size/);
  assert.throws(() => randomWorld({ ...recipe, repos: 3 }), /repos/);
  assert.deepEqual(randomWorld(recipe, 3).data, town.neighbors[1].data);
  const direct = randomWorld(recipe, 3);
  const checkpoint = worlds[2].step().checkpoint();
  const resumed = RepoTown.createWorld(null, direct.game, { checkpoint });
  assert.equal(resumed.game.maxRepos, direct.game.maxRepos);
  assert.deepEqual(resumed.step().checkpoint(), worlds[2].step().checkpoint());
  const large = randomWorld({ ...recipe, size: 1000001 });
  assert.equal(large.neighbors.length, 8);
  assert.equal(randomWorld(large.config, large.config.repos).data.people.filter(p => p.id.startsWith("dev-")).at(-1).id, "dev-1000001");
  assert.throws(() => randomWorld({ ...recipe, host: "https://github.com" }), /host/);
});

test("generated towns bind PM playbooks only to PMs and preserve the requested developer mix", () => {
  const town = randomWorld({ seed: 42, size: 13, repos: 2, affinity: 50, experience: 50, workload: 1 });
  for (const repo of [town, ...town.neighbors]) {
    const world = RepoTown.createWorld(repo.data, repo.game);
    enableStarters(world);
    const books = world.playbooks.entries();
    const managers = world.model.people.filter(p => world.game.simulation.developers[p.id].role === "pm");
    const developers = Object.values(world.game.simulation.developers).filter(p => p.role !== "pm");
    const teams = [...new Set(developers.map(p => p.team))];
    assert.deepEqual(managers.map(p => world.game.simulation.developers[p.id].team), teams);
    assert.ok(managers.every(p => p.avatar === "waypoint" && p.label.startsWith("Program manager")));
    for (const book of books) {
      const pm = ["town.createIssue", "town.createEpic", "town.place", "town.closeEpic"].includes(book.manifest.id);
      const assignedManagers = book.developers.filter(d => managers.some(p => p.id === d.id));
      assert.equal(assignedManagers.length, pm ? teams.length : 0);
      if (pm) assert.equal(book.developers.length, teams.length);
    }
    assert.ok(books.some(b => b.manifest.id === "town.place"));
    assert.ok(!books.some(b => ["town.assign", "town.ready", "town.codeDraft", "town.delegateDraft"].includes(b.manifest.id)));
    assert.ok(repo.data.issues.every(issue => issue.work.unplaced && !world.plan.lots.has(issue.id)));
    assert.equal(books.find(b => b.manifest.id === "town.delegate").developers.length, developers.filter(p => p.sessionLimit).length);
    assert.equal(books.find(b => b.manifest.id === "town.code").developers.length, developers.filter(p => !p.sessionLimit).length);
  }
});

test("generated starters assign specification work only when a scenario supplies it", () => {
  const town = randomWorld({ seed: 42, size: 2, affinity: 50, experience: 50, workload: 1 });
  for (const specifications of [[], [{ issue: town.data.issues[0].id, behaviors: [{ id: "result", expected: "ok" }] }]]) {
    const world = RepoTown.createWorld(town.data, {
      ...town.game, simulation: { ...town.game.simulation, specifications },
    });
    enableStarters(world);
    const books = world.playbooks.entries();
    assert.equal(books.some(b => b.manifest.id === "town.specify"), specifications.length > 0);
    assert.equal(books.some(b => b.manifest.id === "town.checkBehavior"), specifications.length > 0);
    assert.ok(books.some(b => b.manifest.id === "town.review"));
  }
});

test("tutorial text reload rejects invalid or structural edits before touching the active lesson", () => {
  const campaign = createLevels(levels, { localStorage: { getItem: () => null, setItem() {} } });
  const edited = structuredClone(catalog);
  edited.contributes[0].level.goal = "Another goal";
  edited.contributes[1].level.brief = "";
  assert.throws(() => updateTutorialCopy(campaign, edited), /Invalid lesson text/);
  assert.equal(campaign[0].goal, levels[0].goal);
  edited.contributes[1].level.brief = "Updated";
  edited.contributes[0].level.events.reverse();
  assert.throws(() => updateTutorialCopy(campaign, edited), /structure changed/);
  assert.equal(campaign[0].goal, levels[0].goal);
});

test("lesson halls follow the feature allowlist unless the designer picks a size", () => {
  const first = levels[0], { game } = first.config;
  const lessons = createLevels([
    first,
    { ...first, id: "tools", features: ["task", "merge", "editor"] },
    { ...first, id: "full", features: ["task", "merge", "editor", "minimap", "sessions"] },
    { ...first, id: "override", config: { ...first.config, game: { ...game, map: { ...game.map, townHall: "capital" } } } },
  ], { localStorage: { getItem: () => null, setItem() {} } });
  assert.deepEqual(lessons.map(({ config }) => {
    const world = RepoTown.createWorld(config.data, config.game);
    return world.plan.lots.get(RepoTown.HALL).hall.name;
  }), ["Village Hall", "City Hall", "Capital", "Capital"]);
});

test("lessons include Clover unless explicitly disabled", () => {
  const first = levels[0], { config } = first;
  const [normal, disabled] = createLevels([
    first,
    { ...first, id: "quiet", features: ["task", "merge", "clover"],
      config: { ...config, game: { ...config.game, features: { clover: false } } } },
  ], { localStorage: { getItem: () => null, setItem() {} } });
  assert.equal(RepoTown.defineGame(normal.config.game).features.clover, true);
  assert.equal(RepoTown.defineGame(disabled.config.game).features.clover, false);
});

test("campaign lessons seed the previous game and installed workflows without meeting spaces", () => {
  const campaign = createLevels(levels.filter(level => level.kind !== "challenge"),
    { localStorage: { getItem: () => null, setItem() {} } });
  for (const [index, level] of campaign.entries()) {
    const world = RepoTown.createWorld(level.config.data, level.config.game);
    assert.equal(world.model.name, campaign[0].config.data.name);
    assert.ok(!world.plan.lots.has(RepoTown.MEETING_ROOM));
    assert.ok(!world.plan.lots.has(RepoTown.CAFETERIA));
    assert.deepEqual(world.game.simulation.meetings, []);
    if (!index) continue;
    const previous = campaign[index - 1];
    assert.equal(world.model.branch.files[0].content, previous.townbyte.head);
    for (const kind of ["runs", "agents"]) {
      for (const entry of [...(previous.config.data[kind] ?? []), ...(previous.adds?.[kind] ?? [])]) {
        assert.ok(world.model.byId.has(entry.id), `${entry.id} is carried into ${level.id}`);
      }
    }
  }
});

test("levels unlock only after their prerequisites and restore partial progress by id", () => {
  const saved = new Map();
  const host = { localStorage: { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) } };
  const first = levels[0];
  const definitions = [
    first,
    { ...first, id: "two", requires: [first.id], metric: { ...first.metric, target: 2 } },
    { ...first, id: "three", requires: [first.id, "two"] },
  ];
  const [one, two, three] = createLevels(definitions, host);
  assert.equal(two.blockedBy, one);
  two.record("pullsMerged");
  three.record("pullsMerged");
  assert.equal(three.count, 1);
  assert.equal(three.complete, false, "early progress does not bypass prerequisites");
  one.record("issuesCreated");
  assert.equal(one.complete, false);
  one.record("pullsMerged");
  assert.equal(two.blockedBy, undefined);
  assert.equal(two.count, 1, "progress recorded before the prerequisite is kept");
  assert.equal(three.blockedBy, two);

  const [a, b, c] = createLevels(definitions, host);
  assert.equal(a.complete, true);
  assert.equal(b.count, 1);
  assert.equal(c.blockedBy, b);
  b.record("pullsMerged");
  b.record("pullsMerged");
  assert.equal(b.count, 2);
  assert.equal(c.blockedBy, undefined);
  assert.equal(c.complete, true);
});

test("challenges freeze event scores at the deadline and keep best and completion per seed", () => {
  registerMetric("testPoints", world => {
    let points = 0;
    world.on("test:points", event => { points += event.points; });
    return () => points;
  });

  registerMetric("testCondition", world => () => world.time >= 20 ? 1 : 0);
  registerChallenge("testReport", ({ world }) => {
    world.onStep(() => { if (world.time === 20) world.emit("test:points", { points: 2 }); });
    return { report: () => ({ stats: [{ label: "Tick", value: world.frame }] }) };
  });
  const saved = new Map();
  const host = { localStorage: { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) } };
  const definition = {
    ...levels[0], id: "score-test", kind: /** @type {const} */ ("challenge"), events: undefined,
    playerMerge: true, features: [],
    metric: { name: "testPoints", target: 4 },
    challenge: { days: 1, controller: "testReport", constraints: [{ name: "testCondition", target: 1 }] },
    config: {
      ...levels[0].config,
      data: { name: "octo/score", host: false },
      game: { ...levels[0].config.game, seed: "score", economy: { budget: 33 }, features: { economy: true, pulls: true }, step: 0.25 },
    },
  };
  const [level] = createLevels([definition], host);
  assert.equal(level.config.merge, true);
  assert.deepEqual(level.config.data.people, []);
  const world = RepoTown.createWorld(level.config.data, level.config.game);
  const mission = playLevel(level, world, () => {});
  assert.equal(world.economy().budget, 33);
  world.emit("test:points", { points: 3 });
  for (let i = 0; i < 79; i++) world.step();
  assert.equal(mission.result, undefined);
  assert.equal(level.complete, false);
  world.step();
  assert.equal(mission.result.score, 5);
  assert.equal(mission.result.met, true);
  assert.equal(mission.result.stats[0].value, 80);
  world.emit("test:points", { points: 50 });
  world.advance(1);
  assert.equal(world.time, 20);
  assert.equal(mission.snapshot().score, 5);
  const [replay] = createLevels([definition], host);
  assert.equal(replay.best, 5);
  assert.equal(replay.complete, true);
  const [other] = createLevels([{ ...definition, config: { ...definition.config, game: { ...definition.config.game, seed: "other" } } }], host);
  assert.equal(other.best, null);
  assert.equal(other.complete, false);
});

test("a JSON-only challenge counts real player events and only saves scores meeting constraints", () => {
  const draft = {
    id: "intake-sprint", point: "campaign.levels", level: {
      kind: "challenge", goal: "Issue intake sprint", icon: "issue-opened", features: ["issues"],
      brief: "File five issues and run a successful check.", changes: "File issues from empty lots.",
      config: { data: { name: "octo/intake-sprint", host: false }, game: { seed: "intake", step: 0.25, map: { grid: "aHi", ring: 0 }, features: { runs: true } } },
      metric: { name: "intake", target: 5 },
      challenge: {
        days: 1, constraints: [{ name: "green", target: 1 }],
        observations: {
          intake: { event: "issue:filed", where: { by: "You" } },
          green: { event: "actions:completed", where: { conclusion: "success" } },
        },
        results: [{ label: "Issues per successful check", metric: "intake", per: "green", decimals: 2 }],
      },
    },
  };
  const saved = new Map();
  const host = { localStorage: { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) } };
  const [definition] = readCampaign({ version: 1, contributes: [draft] });
  const run = (count, green) => {
    const [level] = createLevels([definition], host);
    const world = RepoTown.createWorld(level.config.data, level.config.game);
    const attempt = playLevel(level, world, () => {});
    for (let i = 0; i < count; i++) world.fileIssue({ title: `Issue ${i}` }, "You");
    world.fileIssue({ title: "Not filed by the player" }, "Octocat");
    world.emit("actions:completed", { conclusion: green ? "success" : "failure" });
    for (let i = 0; i < 80; i++) world.step();
    return attempt.result;
  };
  const failed = run(4, false);
  assert.deepEqual([failed.score, failed.qualifies, failed.best, saved.size], [4, false, null, 0]);
  assert.equal(failed.stats[0].value, "Not applicable");
  const partial = run(2, true);
  assert.deepEqual([partial.score, partial.qualifies, partial.met, partial.best], [2, true, false, 2]);
  assert.equal(partial.stats[0].value, "2.00");
  const later = run(4, false);
  assert.deepEqual([later.score, later.record, later.best], [4, false, 2]);
  assert.equal(run(5, true).met, true);
  const [replay] = createLevels([definition], host);
  assert.deepEqual([replay.best, replay.complete], [5, true]);
});

test("challenge draft errors identify invalid observations, results and world options", () => {
  const draft = catalog.contributes.find(entry => entry.id === "factory-tycoon");
  const host = { localStorage: { getItem: () => null, setItem() {} } };
  const check = edit => {
    const entry = structuredClone(draft);
    edit(entry.level);
    return createLevels(readCampaign({ version: 1, contributes: [entry] }), host);
  };
  assert.throws(() => check(level => { level.challenge.observations.valueEarned.event = "typo:value"; }),
    /factory-tycoon.*challenge\.observations\.valueEarned\.event.*economy:value/);
  assert.throws(() => check(level => { level.challenge.observations.valueEarned.field = "constructor"; }),
    /challenge\.observations\.valueEarned\.field/);
  assert.throws(() => check(level => { level.challenge.results[0].metric = "missing"; }),
    /challenge\.results\[0\]\.metric.*unknown metric "missing"/);
  assert.throws(() => check(level => { level.challenge.observations.valueEarned = { weighted: { valueEarned: 1 } }; }),
    /challenge\.observations\.valueEarned\.weighted\.valueEarned/);
  assert.throws(() => check(level => { level.config.game.features.economy = false; }), /requires the AI Credits economy/);
  assert.throws(() => check(level => { level.config.game.maxRepos = -1; }), /level\.config\.game\.maxRepos/);
  assert.throws(() => check(level => { level.gauntlet = {}; }), /level\.gauntlet is not supported/);

  const gauntlet = structuredClone(catalog.contributes.find(entry => entry.id === "review-gauntlet"));
  const validateGauntlet = mutate => {
    const entry = structuredClone(gauntlet);
    mutate(entry.level.challenge.config);
    return createLevels(readCampaign({ ...catalog, contributes: [entry] }), host);
  };
  assert.throws(() => validateGauntlet(config => { config.extra = true; }),
    /review-gauntlet.*challenge\.config.*supported timing fields/);
});

function orchestrator(saved = new Map(), change = null, onEvidence = undefined) {
  const draft = structuredClone(levels.find(l => l.id === "orchestrator"));
  change?.(draft.challenge.config);
  const [level] = createLevels([draft], { localStorage: {
    getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value),
  } });
  const world = RepoTown.createWorld(level.config.data, level.config.game);
  const attempt = playLevel(level, world, () => {}, { onEvidence });
  const until = frame => {
    for (let i = world.frame; i < frame; i++) world.step();
    assert.deepEqual(world.errors, []);
  };
  const handoff = () => {
    world.editIssue("welcome", { labels: ["documentation"] }, "You");
    assert.ok(world.approve("guide-fix", "You"));
    assert.ok(world.merge("guide-fix", "You"));
    world.step();
  };
  const assign = (id, people) => world.playbooks.enable(RepoTown.playbooks.find(b => b.id === `town.${id}`), people);
  return { world, attempt, until, handoff, assign };
}

function assertMeasurement({ metrics: m, organization: s }) {
  assert.equal(m.interventions, s.interventions);
  assert.equal(m.completed, s.completed);
  assert.equal(m.recovered, s.recovered);
  assert.ok(m.handsOff <= m.autonomous && m.autonomous <= s.automated);
  assert.ok(s.automated <= s.qualified && s.qualified <= s.completed);
  assert.ok(s.completed <= s.arrived - Math.max(s.missingLabels, s.missingReplies, s.open));
  assert.ok(s.verifiedRepairs <= s.failures - s.unresolved);
  assert.ok(s.recovered <= Math.min(s.failures - s.unresolved, s.qualified));
  assert.equal(Object.values(s.operations).reduce((a, b) => a + b, 0), s.interventions);
}

test("dispatch and retry can complete intake but never qualify as hands-off", () => {
  const { world, attempt, handoff, until } = orchestrator();
  handoff();
  until(605);
  const id = world.addWorkflow({ outputs: ["add-labels", "add-comment"] });
  const deliveries = [];
  world.on("workflow:delivered", e => deliveries.push(e));
  world.dispatch(id, "request-1");
  world.dispatch(id, "request-1");
  world.approve("change-1", "You");
  world.merge("change-1", "You");
  until(1000);
  const s = attempt.snapshot();
  assert.equal(s.metrics.completed, 2);
  assert.equal(s.organization.roles.label.dispatched, 1);
  assert.equal(s.organization.workflowCompleted, 1);
  assert.equal(s.metrics.triaged, 0);
  assert.equal(s.metrics.interventions, 8);
  assertMeasurement(s);
  for (const e of deliveries) world.emit(e.type, e);
  world.step();
  assert.deepEqual(attempt.snapshot().metrics, s.metrics);
});

test("observing generated dispatch histories changes neither execution nor outcomes", () => {
  function replay(seed, observe) {
    const { config } = levels.find(l => l.id === "orchestrator");
    const world = RepoTown.createWorld(config.data, { ...config.game, seed });
    const tape = [{ day: 1, issue: "welcome", pull: "guide-fix", reply: true }];
    const org = observe && observeOrganization(world, tape);
    const trace = [];
    world.on("*", e => trace.push(e));
    const id = world.addWorkflow({ outputs: ["add-comment"] });
    world.editIssue("welcome", { labels: ["documentation"] }, "You");
    world.approve("guide-fix", "You");
    world.merge("guide-fix", "You");
    for (let i = 0; i < 1 + seed % 3; i++) {
      world.dispatch(id, "welcome");
      world.setWorkflow(id, { outputs: [i % 2 ? "add-comment" : "add-labels"] });
    }
    for (let i = 0; i < 500; i++) world.step();
    assert.deepEqual(world.errors, []);
    if (org) {
      const s = org.snapshot();
      assert.equal(s.completed, Number(trace.some(e => e.type === "workflow:delivered" && e.output === "add-comment")));
      assert.equal(s.automated, 0);
      assert.equal(s.roles.reply.dispatched, s.completed);
      org.end();
    }
    return [structuredClone(trace), RepoTown.toState(world.model), world.economy()];
  }
  for (let seed = 1; seed <= 12; seed++) assert.deepEqual(replay(seed, true), replay(seed, false));
});

test("overlapping automatic labels and dispatched replies keep their own credit and cost", () => {
  const { world, attempt, handoff, assign, until } = orchestrator(undefined, c => { c.replyDay = 2; });
  handoff();
  assign("review", ["pip", "patch"]);
  world.addActions(null, { by: "You" });
  const agent = world.addWorkflow({ on: "issues", outputs: ["add-labels"] });
  until(605);
  world.setWorkflow(agent, { on: "issues", outputs: ["add-comment"] });
  world.dispatch(agent, "request-1");
  world.setWorkflow(agent, { outputs: ["remove-labels"] });
  until(950);
  const s = attempt.snapshot(), org = s.organization;
  assertMeasurement(s);
  assert.equal(org.qualified, 1);
  assert.equal(org.workflowCompleted, 1);
  assert.equal(org.automated, 0);
  assert.equal(org.roles.label.workflow, 1);
  assert.equal(org.roles.reply.dispatched, 1);
  assert.equal(org.roles.reply.independent, 0);
  assert.equal(org.roles.reply.credits + org.roles.label.credits, org.spent - org.capital);
  assert.ok(!s.unlocked.includes("govern"));
  assert.ok(!s.evidence.some(e => e.activity === "adapt-policy"));
});

test("external label removal invalidates completion without erasing earned review evidence", () => {
  const { world, attempt, handoff } = orchestrator();
  handoff();
  const state = RepoTown.toState(world.model);
  state.issues[0].labels = ["bug"];
  world.update(state);
  world.step();
  const s = attempt.snapshot();
  assert.equal(s.organization.completed, 0);
  assert.equal(s.metrics.manual, 1);
  assert.equal(s.metrics.interventions, 3);
  assert.deepEqual(s.unlocked, ["intake", "review"]);
});

test("a replacement under the same PR id cannot inherit a merge or accept a late check for the old head", () => {
  const { world, attempt, handoff } = orchestrator();
  handoff();
  const state = RepoTown.toState(world.model);
  const pull = state.pulls[0];
  Object.assign(pull, { state: "open", review: "pending", checks: "pending", work: { head: "replacement" } });
  world.update(state);
  world.step();
  const s = attempt.snapshot();
  assert.partialDeepStrictEqual(s.metrics, { manual: 1, merged: 0, completed: 0 });
  assert.ok(s.unlocked.includes("review"));
  world.emit("playbook:checks", { target: pull.id, checks: "failure", head: "replacement" });
  world.emit("playbook:checks", { target: pull.id, checks: "success", testPassed: true, head: "obsolete" });
  world.step();
  assert.equal(attempt.snapshot().organization.unresolved, 1);
  assert.ok(!attempt.snapshot().unlocked.includes("tests"));
});

test("mutation roots count once across observers; reading and automatic consequences are free", () => {
  const { world, attempt, assign } = orchestrator();
  for (const mode of ["hint", "organization", "shadow", "history"]) attempt.mentor(mode);
  world.emit("workflow:changed", { by: "Bot", id: "bot" });
  world.emit("pull:repaired", { by: "Bot", id: "guide-fix" });
  world.step();
  assert.equal(attempt.snapshot().metrics.interventions, 0);
  world.fileIssue({ title: "Follow up" }, "You");
  world.comment("welcome", "Noted", "You");
  world.repair("guide-fix", "mona", "You");
  world.emit("pull:revised", { id: "guide-fix", by: "You" });
  const ci = world.addActions({ on: ["workflow_dispatch"], jobs: [{ id: "test", steps: ["checkout", "test"] }] });
  assert.ok(world.dispatchRun(ci));
  assign("review", ["pip"]);
  world.updateTeam(["pip"], ["mona"]);
  world.step();
  assert.deepEqual(world.errors, []);
  const s = attempt.snapshot();
  assert.equal(s.metrics.interventions, 8);
  assertMeasurement(s);
  assert.deepEqual(s.organization.operations, { direct: 2, configuration: 2, maintenance: 0,
    recovery: 2, delegation: 2, supervision: 0 });
});

test("starting and steering a session cost one operation apiece, not one per worker event", () => {
  const { world, attempt, until } = orchestrator();
  const id = world.startSession("Review the guide", { x: -3.5, z: -3.5 });
  world.replySession(id, "Include examples");
  until(150);
  const s = attempt.snapshot();
  assertMeasurement(s);
  assert.equal(s.organization.interventions, 2);
  assert.equal(s.organization.operations.delegation, 1);
  assert.equal(s.organization.operations.supervision, 1);
});

test("a revoked approval or missing label cannot prove manual mastery at merge", () => {
  for (const mutation of ["pull:revised", "playbook:replaced", "pull:repaired", "remove"]) {
    const { attempt, world } = orchestrator();
    world.editIssue("welcome", { labels: ["documentation"] }, "You");
    world.approve("guide-fix", "You");
    if (mutation === "remove") world.editIssue("welcome", { labels: [] }, "You");
    else world.emit(mutation, { id: "guide-fix", by: "Bot" });
    world.merge("guide-fix", "You");
    world.step();
    assert.equal(attempt.snapshot().metrics.manual, 0, mutation);
    if (mutation === "remove") assert.equal(attempt.snapshot().organization.completed, 0);
    else assert.equal(attempt.snapshot().organization.roles.review.served, 0, mutation);
    assert.ok(attempt.snapshot().unlocked.includes("intake"));
  }
});

test("a replacement approval in a repository refresh is not the player's approval", () => {
  const { attempt, world } = orchestrator();
  world.editIssue("welcome", { labels: ["documentation"] }, "You");
  world.approve("guide-fix", "You");
  world.step();
  const state = RepoTown.toState(world.model);
  state.pulls[0].review = "pending";
  world.update(state);
  world.step();
  state.pulls[0].review = "approved";
  world.update(state);
  assert.ok(world.merge("guide-fix", "You"));
  world.step();
  assert.equal(attempt.snapshot().metrics.manual, 0);
});

test("seeded delivery histories retain mastery, not revoked obligations; observation is passive", () => {
  function play(seed, monitor) {
    const level = levels.find(l => l.id === "orchestrator");
    const world = RepoTown.createWorld(level.config.data, { ...level.config.game, seed, closedIssueRetentionDays: 7 });
    const config = { ...level.challenge.config, replyDay: 2 };
    const round = startRound(world, config);
    world.editIssue("welcome", { labels: ["documentation"] }, "You");
    world.approve("guide-fix", "You");
    world.merge("guide-fix", "You");
    world.playbooks.enable(RepoTown.playbooks.find(b => b.id === "town.review"), ["pip", "patch"]);
    world.playbooks.enable(RepoTown.playbooks.find(b => b.id === "town.repair"), ["howl", "beacon"]);
    world.addActions(null, { by: "You" });
    const agent = world.addWorkflow({ on: "issues", outputs: ["add-labels", "add-comment"] });
    const until = n => {
      while (world.frame < n) {
        world.step();
        if (monitor && world.frame % 59 === 0) assertMeasurement(round.snapshot());
      }
      assert.deepEqual(world.errors, []);
    };
    const landed = () => world.model.entities.find(e => e.id.startsWith("request-") && e.labels.length &&
      world.model.byId.get(e.id.replace("request-", "change-")).state === "merged");
    until(4100);
    const before = round.snapshot();
    assert.ok(before.metrics.autonomous >= 2);
    const issue = landed();
    world.editIssue(issue.id, { labels: [] }, "You");
    world.setWorkflow(agent, { outputs: ["add-comment"] });
    world.dispatch(agent, issue.id);
    until(world.frame + 1);
    const after = round.snapshot();
    assert.ok(after.organization.missingLabels > before.organization.missingLabels);
    assert.ok(after.metrics.autonomous < before.metrics.autonomous);
    assert.ok(after.unlocked.includes("govern"));
    assertMeasurement(after);
    round.end();
    return [RepoTown.toState(world.model), world.economy(), after.metrics];
  }
  for (let seed = 101; seed <= 105; seed++) assert.deepEqual(play(seed, false), play(seed, true));
});

test("technical recovery needs a fresh test, not a contributor reply", () => {
  const { world } = orchestrator();
  const state = RepoTown.toState(world.model);
  state.pulls[0].work = { head: "first" };
  world.update(state);
  const org = observeOrganization(world, [{ issue: "welcome", pull: "guide-fix", reply: true, day: 1 }]);
  const check = (checks, head) => world.emit("playbook:checks", { target: "guide-fix", checks, head, testPassed: checks === "success" });
  world.editIssue("welcome", { labels: ["documentation"] }, "You");
  check("failure", "first");
  check("success", "first");
  world.step();
  assert.partialDeepStrictEqual(org.counts(), { failures: 1, unresolved: 0, verifiedRepairs: 0 });
  check("failure", "first");
  world.step();
  const revision = RepoTown.toState(world.model);
  revision.pulls[0].work = { head: "next" };
  world.update(revision);
  world.emit("pull:repaired", { id: "guide-fix", by: "pip" });
  world.step();
  assert.equal(org.counts().unresolved, 1);
  check("success", "next");
  world.step();
  assert.partialDeepStrictEqual(org.counts(), { failures: 1, unresolved: 0, verifiedRepairs: 1, incompleteIntake: 1, recovered: 0 });
  world.emit("playbook:replaced", { target: "guide-fix" });
  world.step();
  assert.equal(org.counts().unresolved, 1);
  org.end();
});

test("orchestrator rejects impossible intake and cycles; optional help is not independent mastery", () => {
  assert.throws(() => orchestrator(undefined, config => config.arrivals.fill(0)), /arrivals/);
  assert.throws(() => orchestrator(undefined, config => config.responsibilities[0].requires.push("review")), /prerequisite/);
  const { world, attempt, handoff, until } = orchestrator();
  assert.match(attempt.mentor("install"), /Win this challenge/);
  assert.match(attempt.mentor("hint"), /Label/);
  world.editIssue("welcome", { labels: ["bug"] }, "You");
  world.step();
  handoff();
  world.editIssue("welcome", { labels: ["documentation", "bug"] }, "You");
  world.step();
  const { evidence, estimates, unlocked } = attempt.snapshot();
  assert.deepEqual(unlocked, ["intake", "review"]);
  assert.deepEqual(evidence.map(e => [e.mode, e.success]), [["assisted", false], ["assisted", true], ["independent", true]]);
  assert.equal(estimates["community-management"].observations, 2);
  assert.equal(estimates.programming.estimate, null);
  const { roles } = attempt.snapshot().organization;
  assert.equal(roles.label.assisted, 1);
  assert.equal(roles.label.corrections, 1);
  assert.equal(roles.label.recovered, 1);
  assert.equal(estimates["code-review"].independent, 1);
  until(8400);
  assert.equal(attempt.result.met, false);
  assert.deepEqual(attempt.snapshot().decisions, []);
});

function dividend({ hire = false, expand = false, shadow = false, recover = true, budget = 240, replies = true,
  onEvidence = undefined, adapt = false } = {}) {
  const [level] = createLevels(levels.filter(l => l.id === "automation-dividend"),
    { localStorage: { getItem: () => null, setItem() {} } });
  const world = RepoTown.createWorld(level.config.data, { ...level.config.game, economy: { budget } });
  const attempt = playLevel(level, world, () => {}, { onEvidence });
  const before = attempt.snapshot().organization;
  assert.ok(before.roles.label.installed && before.roles.review.installed);
  assert.equal(before.roles.label.stage, "unobserved");
  assert.equal(before.roles.label.coverage, null);
  if (shadow) attempt.mentor("shadow");
  if (expand) attempt.mentor("runner");
  world.addActions(null, { by: "You" });
  const addReplies = () => world.setWorkflow("intake", { on: "issues", outputs: ["add-labels", "add-comment"] });
  if (!adapt && replies) addReplies();
  const assign = (id, people) => world.playbooks.enable(RepoTown.playbooks.find(b => b.id === `town.${id}`), people);
  assign("repair", ["beacon", "howl"]);
  assign("review", ["pip", "patch", ...hire ? world.updateTeam([], ["mona"]) : []]);
  const failures = [];
  world.on("workflow:completed", e => { if (e.failed) failures.push(e.target); });
  for (let i = 0; i < 8400; i++) {
    world.step();
    if (adapt && world.frame === 3001) {
      attempt.mentor("hint");
      addReplies();
    }
    if (recover && failures.length) {
      const issue = failures.shift();
      world.editIssue(issue, { labels: ["enhancement"] }, "You");
      if (world.model.byId.get(issue).body.includes("reply")) world.comment(issue, "Thanks!", "You");
    }
  }
  assert.deepEqual(world.errors, []);
  assert.equal(attempt.mentor("runner"), "The attempt is over.");
  return attempt.snapshot();
}

test("Dividend adds only demonstrated policy changes to the existing Orchestrator mastery profile", () => {
  const saved = new Map();
  const storage = { getItem: k => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v) };
  orchestrator(saved, null, openProfile(storage).beginAttempt()).handoff();
  const { estimates } = dividend({ onEvidence: openProfile(storage).beginAttempt(), adapt: true });
  assert.equal(estimates["code-review"].observations, 0);
  const profile = openProfile(storage).snapshot();
  assert.equal(profile.estimates["code-review"].independentSuccesses, 1);
  assert.ok(profile.estimates.automation.system.successes);
  assert.equal(profile.estimates.automation.dimensions.automation.observations, 0);
  const changes = profile.evidence.filter(e => e.activity === "adapt-policy");
  assert.equal(changes.length, 1);
  assert.partialDeepStrictEqual(changes[0], { attempt: 2, mode: "assisted", target: "intake",
    domain: "policy", difficulty: 3, transfer: false });
});

test("Dividend audits require subsequent service and lose governed status on a missed output", () => {
  const [level] = createLevels(levels.filter(l => l.id === "automation-dividend"),
    { localStorage: { getItem: () => null, setItem() {} } });
  const world = RepoTown.createWorld(level.config.data, level.config.game);
  const attempt = playLevel(level, world, () => {});
  const label = () => attempt.snapshot().organization.roles.label;
  while (world.frame < 1150) world.step();
  assert.equal(label().stage, "automated");
  assert.equal(attempt.snapshot().organization.interventions, 0);
  attempt.mentor("audit");
  assert.equal(label().stage, "supervised");
  while (world.frame < 2800) world.step();
  assert.equal(label().stage, "governed");
  attempt.mentor("audit");
  assert.equal(label().stage, "governed");
  while (world.frame < 3599) world.step();
  assert.ok(label().exceptions && label().coverage < 1);
  assert.equal(label().stage, "supervised");
  assert.equal(attempt.snapshot().organization.interventions, 2);
  assert.deepEqual(world.errors, []);
});

test("Dividend separates proven handoffs from personal skill; shadow advice never changes delivery", () => {
  const { organization, result, estimates, decisions } = dividend({ shadow: true });
  assert.ok(result.met && organization.wallet >= 10 && organization.qualified >= 14);
  assert.ok(organization.roles.label.corrections && organization.roles.test.recovered && organization.recoveryCredits > 0);
  assert.ok(organization.automated < organization.delegated);
  assert.equal(estimates["code-review"].observations, 0);
  assert.ok(estimates.delegation.dimensions.delegation.independentSuccesses);
  assert.ok(estimates["ci-cd"].system.observations);
  assert.equal(estimates["agent-governance"].dimensions.supervision.observations, 0);
  assert.ok(estimates["agent-governance"].system.successes);
  assert.equal(decisions.length, 14);
  assert.ok(decisions.some(d => d.kind === "recovery" && d.signals.independent.includes("delegation")));
  assert.deepEqual(dividend().organization, organization);
  const hired = dividend({ hire: true }), expanded = dividend({ expand: true });
  assert.ok(hired.result.met && hired.organization.qualified > organization.qualified);
  assert.ok(expanded.result.met && expanded.organization.runnerWait < organization.runnerWait);
});

test("Dividend does not charge a verified fix again for missing intake", () => {
  const { organization: s, score } = dividend({ replies: false, recover: false });
  assert.ok(s.verifiedRepairs > s.recovered && s.incompleteIntake);
  assert.equal(score, Math.max(0, 3 * s.qualified - s.interventions - s.unresolved));
});

test("Dividend rejects a high score without tested throughput or a reserve", () => {
  for (const attempt of [dividend({ recover: false }), dividend({ budget: 210 })]) {
    assert.ok(attempt.score >= 34);
    assert.equal(attempt.result.met, false);
    assert.equal(attempt.result.qualifies, false);
  }
});

test("an intake hint does not mark later requests as assisted", () => {
  const { world, attempt, handoff, until } = orchestrator();
  attempt.mentor("hint");
  handoff();
  until(605);
  world.editIssue("request-1", { labels: ["enhancement"] }, "You");
  world.step();
  const rows = attempt.snapshot().evidence.filter(e => e.activity === "intake");
  assert.deepEqual(rows.map(e => [e.target, e.assistance, e.transfer]), [["welcome", "hint", false], ["request-1", null, false]]);
  const { manual, assisted } = attempt.snapshot().organization.roles.label;
  assert.deepEqual([manual, assisted], [1, 1]);
});

test("a green build cannot earn verification by editing in a test after dispatch", () => {
  const { world, attempt, handoff, until, assign } = orchestrator();
  handoff();
  assign("review", ["pip", "patch"]);
  const ci = world.addActions({ on: ["pull_request"], jobs: [{ id: "build", steps: ["checkout", "build"] }] });
  world.on("playbook:checks", e => {
    if (e.target === "change-1" && e.checks === "pending")
      world.setActions(ci, { on: ["pull_request"], jobs: [{ id: "test", steps: ["checkout", "test"] }] });
  });
  until(1199);
  assert.equal(world.model.byId.get("change-1").checks, "success");
  assert.equal(attempt.snapshot().metrics.merged, 2);
  assert.equal(attempt.snapshot().metrics.verified, 0);
  until(3000);
  assert.ok(attempt.snapshot().metrics.verified > 0);
});

test("lean, split and reactive teams can win; only a cleared replay can buy the intake recipe", () => {
  const saved = new Map();
  for (const plan of ["lean", "split", "reactive"]) {
    const { world, attempt, until, handoff, assign } = orchestrator(saved);
    handoff();
    assign("review", plan === "lean" ? ["pip"] : ["pip", "patch"]);
    assign("repair", plan === "lean" ? ["howl"] : ["beacon", "howl"]);
    world.addActions(null, { by: "You" });
    const outputs = ["add-labels", "add-comment"];
    const id = world.addWorkflow({ on: "issues", outputs: plan === "lean" ? outputs : ["add-labels"] });
    if (plan === "split") world.addWorkflow({ on: "issues", outputs: ["add-comment"] });
    if (plan === "reactive") {
      until(3200);
      assert.equal(attempt.snapshot().metrics.autonomous, 0);
      world.setWorkflow(id, { on: "issues", outputs });
    }
    until(8400);
    assert.ok(attempt.result.met, plan);
    const snapshot = attempt.snapshot();
    assert.ok(snapshot.unlocked.includes("govern"));
    assert.equal(snapshot.maturity.organization, "autonomous");
    assert.equal(snapshot.estimates.automation.estimate, null);
    assert.equal(snapshot.estimates.automation.dimensions.automation.observations, 1);
    assert.ok(snapshot.estimates.automation.system.observations > 1);
    if (plan === "reactive") assert.ok(snapshot.metrics.recovered > 0);
  }
  const { attempt, world, handoff } = orchestrator(saved);
  assert.match(attempt.mentor("install"), /manual handoff/);
  handoff();
  const wallet = world.economy().wallet;
  assert.match(attempt.mentor("install"), /Installed/);
  assert.ok(world.economy().wallet < wallet);
  assert.match(attempt.mentor("install"), /already exists/);
  assert.equal(attempt.snapshot().metrics.triaged, 0);
});

test("shadow advice is reproducible and cannot intervene, change demand or force recovery", () => {
  const play = mode => {
    const { attempt, until, world } = orchestrator();
    attempt.mentor(mode);
    until(4200);
    const snapshot = attempt.snapshot();
    assert.equal(snapshot.metrics.merged, 0);
    assert.equal(snapshot.metrics.interventions, 0);
    assert.equal(snapshot.metrics.failures, 0);
    assert.ok(!attempt.mentor("").includes("Compare the PR queue"));
    return { decisions: snapshot.decisions, state: world.model.entities.map(e => [e.id, e.label, e.state]) };
  };
  const shadow = play("shadow");
  assert.deepEqual(play("shadow"), shadow);
  assert.deepEqual(play("off"), { decisions: [], state: shadow.state });
  assert.equal(shadow.decisions.at(-1).phase, "recovery");
  const { attempt, until } = orchestrator();
  attempt.mentor("lighter");
  until(601);
  assert.match(attempt.action().text, /Choose documentation/);
  attempt.mentor("off");
  until(1800);
  assert.equal(attempt.snapshot().decisions.length, 1);
  assert.doesNotMatch(attempt.action().text, /Choose documentation/);
});

test("Crew Chief replays its intake and scores real playbook work at the day-ten deadline", () => {
  const saved = new Map();
  const host = { localStorage: { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) } };
  const definitions = levels.filter(level => level.id === "crew-chief");
  const play = (assignments, input = definitions) => {
    const [level] = createLevels(input, host);
    const world = RepoTown.createWorld(level.config.data, level.config.game);
    const intake = [];
    world.on("issue:filed", ({ id, by }) => {
      if (by === "Backlog") intake.push([Math.floor((world.time + 1e-8) / DAY) + 1, world.model.byId.get(id).label]);
    });
    const attempt = playLevel(level, world, () => {});
    assert.equal(world.canManageTeam, false);
    for (const [name, people] of assignments) {
      world.playbooks.enable(RepoTown.playbooks.find(book => book.id === `town.${name}`), people);
    }
    for (let i = 0; i < 5999; i++) world.step();
    assert.equal(attempt.result, undefined);
    world.step().step();
    assert.equal(world.frame, 6000);
    assert.deepEqual(world.errors, []);
    return { intake, result: attempt.result };
  };
  const win = play([["code", ["pip", "patch"]], ["review", ["howl"]], ["repair", ["beacon"]]]);
  const loss = play([]);
  assert.deepEqual(win.intake, loss.intake);
  assert.deepEqual(loss.intake.map(([day]) => day), [1, 1, 2, 3, 3, 4, 5, 8, 8, 9, 10]);
  assert.ok(win.result.met);
  const [green, red, tiles, loops, stalls] = win.result.stats.map(row => row.value);
  assert.equal(tiles, 3);
  assert.equal(red, 1);
  assert.equal(green, win.result.goals[1].value);
  assert.equal(win.result.score, 20 * win.result.goals[1].value + 5 * green - 3 * red - 2 * (tiles + loops) - stalls);
  assert.deepEqual([loss.result.met, loss.result.score, loss.result.best], [false, -32, win.result.score]);
  const chatVariant = structuredClone(definitions);
  chatVariant[0].config.game.features.clover = true;
  const loop = play([["chat", ["pip"]]], chatVariant);
  assert.ok(loop.result.stats.find(row => row.label === "Repeated actions").value > 0);
  assert.ok(!loop.result.met);
});

test("Factory Tycoon awards adopted Value and keeps exhausted factories broken after day 30", () => {
  const host = { localStorage: { getItem: () => null, setItem() {} } };
  const [level] = createLevels([levels.find(level => level.id === "factory-tycoon")], host);
  const world = RepoTown.createWorld(level.config.data, level.config.game);
  const mission = playLevel(level, world, () => {});
  assert.equal(world.economy().budget, 2000);
  assert.equal(world.model.entities.filter(item => item.kind === "agent").length, 0);
  const id = world.addWorkflow({ on: "issues", engine: "copilot", outputs: ["add-comment"], maxAic: 100, maxDailyAic: 0.01 });
  world.fileIssue({ title: "Provide feedback" }, "You");
  world.fileIssue({ title: "More workshop feedback" }, "You");
  world.advance(0.25);
  for (let i = 0; i < 700; i++) world.step();
  assert.ok(world.economy().value > 0);
  assert.ok(world.economy().spent > 10);
  assert.ok(world.economy().factories[id].runs >= 2);
  const heavy = Array.from({ length: 6 }, () =>
    world.addWorkflow({ on: "schedule", schedule: "1h", engine: "claude", outputs: ["noop"], maxDailyAic: 200 }));
  for (let i = world.frame; i < 18100; i++) world.step();
  const ledger = world.economy();
  assert.equal(ledger.month, 1);
  assert.equal(ledger.day, 30);
  assert.equal(ledger.spent, 2000);
  assert.equal(ledger.broken, true);
  assert.deepEqual(heavy.map(id => world.model.byId.get(id).state), heavy.map(() => "failure"));
  assert.equal(mission.result.score, ledger.value);
  const stats = Object.fromEntries(mission.result.stats.map(({ label, value }) => [label, value]));
  assert.equal(stats["Value per credit"], (ledger.value / 2000).toFixed(2));
  assert.equal(stats["Failed runs"], ledger.failures);
  assert.ok(stats["Stalled days"] > 0);
  assert.match(String(stats["Budget exhausted"]), /^Day [1-9]/);
});

test("keyboard hints appear in tutorial instructions only while the mode is on", () => {
  const [first] = createLevels([{ ...levels[0], events: ["tile", "task", "guide-merge"] }],
    { localStorage: { getItem: () => null, setItem() {} } });
  const world = RepoTown.createWorld(first.config.data, first.config.game);
  let keys = true;
  const mission = playLevel(first, world, () => {}, { keyboardHints: () => keys });
  for (let i = 0; i < 63; i++) world.step();
  assert.match(mission.action().hint, /press B/);
  keys = false;
  assert.doesNotMatch(mission.action().hint, /\bpress\b/i);
  mission.choose({ x: 2.5, z: -0.5 });
  const id = world.fileIssue({ title: first.goal }, "You", { lot: lotAt(world.plan, 2.5, -0.5) });
  world.step();
  assert.equal(mission.snapshot().issue, id);
  assert.equal(mission.action().hint, "Open the issue plot.");
  keys = true;
  assert.match(mission.action().hint, /^Select the issue plot and press /);
});

test("Professor Tusk briefs the player, then merges only the Copilot task on the chosen tile", () => {
  const saved = new Map();
  const [first, second] = createLevels([
    { ...levels[0], events: ["tile", "task", "guide-merge"] }, levels[1],
  ], { localStorage: { getItem: () => null, setItem: (key, value) => saved.set(key, value) } });
  const world = RepoTown.createWorld(first.config.data, first.config.game);
  const mission = playLevel(first, world, () => {});
  const guide = world.npc("tusk"), hall = world.plan.lots.get(RepoTown.HALL);
  const tile = { x: 2.5, z: -0.5 };
  assert.equal(guide.x, hall.x);
  assert.equal(mission.choose(tile), false);
  world.step();
  assert.ok(guide.walking && guide.x > hall.x);
  for (let i = 0; i < 62; i++) world.step();
  assert.equal(guide.speech, null);
  assert.equal(mission.choose(hall), false);
  assert.equal(mission.choose({ x: -2.5, z: 0.5 }), false);
  assert.match(mission.action().hint, /outlined tile/);
  assert.doesNotMatch(mission.action().hint, /\bpress\b/i);
  const draft = mission.choose(tile);
  assert.ok(draft);
  assert.equal(mission.snapshot().issue, null);
  const id = world.fileIssue(draft, "You", { lot: lotAt(world.plan, tile.x, tile.z) });
  world.step();
  assert.equal(mission.snapshot().issue, id);
  assert.equal(mission.snapshot().step, "task");
  assert.match(mission.action().directions, /Save issue/);
  world.editIssue(id, { assignee: "copilot" }, "You");
  world.step();
  world.step();
  const issue = world.model.entities.find(e => e.kind === "issue");
  const lot = world.plan.lots.get(issue.id);
  assert.deepEqual([lot.x, lot.z, issue.assignee], [tile.x, tile.z, "copilot"]);
  assert.equal(mission.choose({ x: 3.5, z: 0.5 }), false);
  const other = world.code(world.fileIssue({ title: "Unrelated" }));
  world.markReady(other);
  world.approve(other, "Professor Tusk");
  world.merge(other, "Professor Tusk");
  const merges = [];
  world.on("pull:merged", ({ id, by }) => merges.push([id, by]));
  for (let i = 0; i < 600 && !world.model.entities.some(e => e.kind === "pull" && e.review === "approved" && e.state === "open"); i++) world.step();
  const pr = world.model.entities.find(e => e.closes === issue.id);
  assert.equal(guide.lot, pr.id);
  assert.equal(mission.busy, true);
  assert.equal(mission.snapshot().step, "guide-merge");
  assert.equal(second.blockedBy, first);
  assert.equal(saved.size, 0);
  for (let i = 0; i < 60; i++) world.step();
  assert.deepEqual(merges, [[other, "Professor Tusk"], [pr.id, "Professor Tusk"]]);
  assert.equal(world.model.byId.get(issue.id).state, "closed");
  assert.equal(mission.action(), null);
  assert.equal(second.blockedBy, undefined);
  assert.equal(saved.get(`repotown-level:${first.id}`), "1");
  assert.deepEqual(world.errors, []);

  const replay = RepoTown.createWorld(first.config.data, first.config.game);
  const again = playLevel(first, replay, () => {});
  for (let i = 0; i < 62; i++) replay.step();
  assignTask(again, replay, tile);
  for (let i = 0; i < 600; i++) replay.step();
  assert.equal(again.action(), null);
  assert.equal(first.count, 1);
});

test("the first lesson unlocks Pages only after viewing main following Professor Tusk's merge", () => {
  const [first, second] = createLevels(levels, { localStorage: { getItem: () => null, setItem() {} } });
  assert.deepEqual(first.events, ["tile", "task", "review", "play-main"]);
  assert.equal(first.reviewCriteria.length, 2);

  const data = structuredClone(first.config.data);
  const notes = { path: "README", content: "unchanged\n" };
  data.branch.files.push(notes);
  const world = RepoTown.createWorld(data, first.config.game);
  const mission = playLevel(first, world, () => {});
  const tile = { x: 2.5, z: -0.5 };
  for (let i = 0; i < 62; i++) world.step();
  const drafts = [];
  for (const event of ["pull:built", "pull:edited"]) world.on(event, ({ id }) => drafts.push(world.resolve(id)));
  assignTask(mission, world, tile);

  for (let i = 0; i < 600 && mission.action().label !== "Review pull request"; i++) world.step();
  const action = mission.action();
  const before = world.model.branch;
  const pr = world.model.byId.get(mission.snapshot().pull);
  const source = item => item.files.find(file => file.path === "main.tb").content;
  assert.deepEqual(drafts.map(source), [source(before), first.townbyte.head]);
  assert.deepEqual(pr.files.find(file => file.path === notes.path), notes, "the edit leaves unrelated files in the draft");
  assert.equal(drafts[0].size, 0);
  assert.ok(drafts[1].size > 0 && drafts[1].stack.top > drafts[0].stack.top);
  assert.equal(pr.size, drafts[1].size);
  assert.notEqual(source(pr), source(before));
  mission.played(before);
  mission.played(pr);
  const merges = [];
  world.on("pull:merged", ({ by }) => merges.push(by));
  assert.equal(action.label, "Review pull request");
  assert.deepEqual(action.criteria, first.reviewCriteria);
  assert.match(action.directions, /Review changes.*Approve.*Submit review/);
  assert.equal(world.model.entities.find(entity => entity.kind === "pull").state, "open");
  world.approve(pr.id, "You");
  assert.equal(world.model.entities.find(entity => entity.kind === "pull").state, "open");
  for (let i = 0; i < 300 && !first.complete; i++) world.step();
  assert.equal(world.model.entities.find(entity => entity.kind === "pull").state, "merged");
  assert.deepEqual(merges, ["Professor Tusk"]);
  assert.match(mission.action().hint, /Village Hall/);
  assert.equal(source(world.model.branch), source(pr));
  mission.played(pr);
  mission.played(before);
  assert.equal(second.blockedBy, first);
  mission.played(world.model.branch);
  assert.equal(first.complete, true);
  assert.equal(second.blockedBy, undefined);
  assert.deepEqual(world.errors, []);
});

test("interrupting a lesson task returns to the issue without assigning it again", () => {
  const [first] = createLevels(levels, { localStorage: { getItem: () => null, setItem() {} } });
  const world = RepoTown.createWorld(first.config.data, first.config.game);
  const mission = playLevel(first, world, () => {});
  for (let i = 0; i < 62; i++) world.step();
  assignTask(mission, world);
  const { issue } = mission.snapshot();
  world.editIssue(issue, { assignee: "ducky" }, "You");
  for (let i = 0; i < 300; i++) world.step();
  assert.equal(mission.snapshot().step, "task");
  assert.equal(world.resolve(issue).assignee, "ducky");
  assert.match(mission.action().directions, /Save issue/);
  world.editIssue(issue, { assignee: "copilot" }, "You");
  for (let i = 0; i < 600 && !mission.snapshot().pull; i++) world.step();
  const pr = world.resolve(mission.snapshot().pull);
  assert.equal(pr.closes, issue);
  assert.equal(pr.files[0].content, first.townbyte.head);
});

test("Professor Tusk's Pages merge runs the configured push workflow before the player can play the site", () => {
  const [first, level] = createLevels(levels, { localStorage: { getItem: () => null, setItem() {} } });
  first.record("pullsMerged");
  const world = RepoTown.createWorld(level.config.data, level.config.game);
  const mission = playLevel(level, world, () => {});
  for (let i = 0; i < 62; i++) world.step();
  assignTask(mission, world);
  for (let i = 0; i < 900 && mission.action().label !== "Play on GitHub Pages"; i++) world.step();
  assert.match(mission.action().hint, /Actions factory/);
  const site = world.model.entities.find(e => e.kind === "deployment");
  assert.equal(site.sourceRevision, world.model.branch.sourceRevision);
  assert.equal(site.files[0].content, level.townbyte.head);
  mission.played(world.model.branch);
  assert.equal(level.complete, false);
  mission.played(site);
  assert.equal(level.complete, true);
  assert.deepEqual(world.errors, []);
});

test("agent lessons unlock in order and require the player to review each matching pull request", () => {
  const saved = new Map();
  const host = { localStorage: { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) } };
  const campaign = createLevels(levels.filter(level => level.kind !== "challenge"), host);
  const lessons = campaign.slice(3);
  assert.equal(lessons.length, 5);
  for (const level of campaign.slice(0, 3)) level.record("pullsMerged");

  for (const [index, level] of lessons.entries()) {
    assert.equal(level.blockedBy, undefined);
    if (lessons[index + 1]) assert.equal(lessons[index + 1].blockedBy, level);
    assert.deepEqual(level.events, ["tile", "task", "review"]);
    assert.ok(level.reviewCriteria.length >= 2);
    const world = RepoTown.createWorld(level.config.data, level.config.game);
    const main = world.model.branch.files.find(file => file.path === "main.tb").content;
    const mission = playLevel(level, world, () => {});
    for (let i = 0; i < 62; i++) world.step();
    assignTask(mission, world);
    for (let i = 0; i < 600 && mission.action().label !== "Review pull request"; i++) world.step();
    const action = mission.action();
    assert.equal(action.label, "Review pull request");
    assert.deepEqual(action.criteria, level.reviewCriteria);
    assert.equal(level.complete, false);
    const installedBefore = world.model.entities.filter(entity => entity.kind === "agent").length;
    const pr = world.model.byId.get(mission.snapshot().pull);
    const head = pr.files.find(file => file.path === "main.tb").content;
    assert.equal(head, level.townbyte.head);
    assert.equal(world.model.branch.files.find(file => file.path === "main.tb").content, main);
    const game = createMachine(head);
    game.tick();
    assert.equal(game.frame, 1);
    assert.equal(game.pixels[108 * 80 + 38], 0x77);
    assert.equal(game.pixels[80 + 39], 0x33);
    if (index >= 1) {
      game.input(2);
      for (let frame = 0; frame < 80; frame++) game.tick();
      assert.equal(game.inspect().variables.x, 152);
      game.input(1);
      for (let frame = 0; frame < 100; frame++) game.tick();
      assert.equal(game.inspect().variables.x, 0);
    }
    world.approve(pr.id, "You");
    assert.equal(world.model.byId.get(pr.id).state, "open");
    for (let i = 0; i < 300 && !level.complete; i++) world.step();
    assert.equal(level.complete, true);
    assert.equal(world.model.branch.files.find(file => file.path === "main.tb").content, head);
    const agent = level.adds?.agents?.[0];
    if (agent) {
      const installed = world.model.byId.get(agent.id);
      assert.equal(world.model.entities.filter(entity => entity.kind === "agent").length, installedBefore + 1);
      assert.equal(installed.workflow.on, agent.workflow.on);
      assert.deepEqual(installed.workflow.outputs, agent.workflow.outputs);
    }
    assert.deepEqual(world.errors, []);
  }
  assert.ok(createLevels(levels.filter(level => level.kind !== "challenge"), host).every(level => level.complete));
});

test("the TownByte game rewards three consecutive catches and resets after a miss or restart", () => {
  const game = createMachine(levels.find(level => level.id === "agent-review").townbyte.head);
  function advance(frames, buttons = 0) {
    game.input(buttons);
    for (let i = 0; i < frames; i++) game.tick();
    assert.equal(game.error, null);
    return game.inspect().variables;
  }
  assert.equal(advance(105).streak, 1);
  assert.equal(advance(105).streak, 0);
  for (let n = 1; n <= 3; n++) {
    const { x, dx } = game.inspect().variables;
    const moves = Math.floor(Math.abs(dx - x) / 2);
    advance(moves, dx > x ? 2 : 1);
    assert.equal(advance(105 - moves).streak, n);
  }
  advance(2);
  assert.equal(game.pixels[50 * 80 + 36], 0x55);
  const { x, dx, y, streak } = advance(1, 16);
  assert.deepEqual([x, dx, y, streak], [76, 78, 0, 0]);
});

test("authored TownByte heads are attached only to the assigned lesson PR", () => {
  const [level] = createLevels([{ ...levels[3], requires: [], inherits: undefined }], { localStorage: { getItem: () => null, setItem() {} } });
  const world = RepoTown.createWorld(level.config.data, level.config.game);
  const mission = playLevel(level, world, () => {});
  const other = world.code(world.fileIssue({ title: "Unrelated" }), "copilot");
  assert.equal(world.model.byId.get(other).files, undefined);
  for (let i = 0; i < 62; i++) world.step();
  let tile;
  for (let x = -5; x <= 5 && !tile; x++) {
    for (let z = -5; z <= 5 && !tile; z++) {
      const candidate = lotAt(world.plan, x + 0.5, z + 0.5);
      if (mission.canBuild(candidate)) tile = candidate;
    }
  }
  assert.ok(tile);
  assignTask(mission, world, tile);
  for (let i = 0; i < 600 && mission.action().label !== "Review pull request"; i++) world.step();
  assert.equal(world.model.byId.get(mission.snapshot().pull).files[0].content, level.townbyte.head);
  assert.equal(world.model.byId.get(other).files, undefined);
});

test("a PR inspector review hands the lesson to Professor Tusk only while the player approves", () => {
  const [first] = createLevels([{ ...levels[0], events: ["task", "review"] }], { localStorage: { getItem: () => null, setItem() {} } });
  const world = RepoTown.createWorld(first.config.data, first.config.game);
  const mission = playLevel(first, world, () => {});
  for (let i = 0; i < 62; i++) world.step();
  assignTask(mission, world);
  for (let i = 0; i < 600 && !mission.snapshot().pull; i++) world.step();
  const id = mission.snapshot().pull;
  world.approve(id, "You");
  for (let i = 0; i < 5; i++) world.step();
  assert.equal(mission.busy, true);
  world.requestChanges(id, "You", "Please check the edges.");
  world.comment(id, "Both sides.", "You");
  for (let i = 0; i < 300; i++) world.step();
  assert.equal(world.resolve(id).review, "changes");
  assert.equal(mission.snapshot().pull, id);
  assert.equal(first.complete, false);
  world.approve(id, "You");
  for (let i = 0; i < 300 && !first.complete; i++) world.step();
  assert.equal(first.complete, true);
  assert.equal(world.resolve(id).state, "merged");
});

test("a player merge cannot substitute for Professor Tusk's review and merge", () => {
  const [first] = createLevels([{ ...levels[0], events: ["task", "guide-merge"] }], { localStorage: { getItem: () => null, setItem() {} } });
  const world = RepoTown.createWorld(first.config.data, first.config.game);
  const mission = playLevel(first, world, () => {});
  for (let i = 0; i < 62; i++) world.step();
  assignTask(mission, world);
  world.on("pull:ready", ({ id }) => {
    world.approve(id, "You");
    world.merge(id, "You");
  });
  for (let i = 0; i < 600; i++) world.step();
  assert.equal(world.model.entities.find(e => e.kind === "pull").state, "merged");
  assert.equal(world.model.entities.find(e => e.kind === "issue").state, "closed");
  assert.equal(first.complete, false);
  assert.deepEqual(world.errors, []);
});

test("levels without a sequence still offer manual review only for the assigned task", () => {
  const [first, second] = createLevels([{ ...levels[0], events: undefined }, levels[1]], { localStorage: { getItem: () => null, setItem() {} } });
  const world = RepoTown.createWorld(first.config.data, first.config.game);
  const mission = playLevel(first, world, () => {});
  for (let i = 0; i < 62; i++) world.step();
  assignTask(mission, world);
  const other = world.code(world.fileIssue({ title: "Unrelated" }));
  world.markReady(other);
  world.approve(other);
  world.merge(other);
  world.step();
  assert.equal(mission.busy, true);
  for (let i = 0; i < 600; i++) world.step();
  assert.equal(mission.busy, false);
  assert.equal(second.blockedBy, first);
  const pull = world.model.entities.find(e => e.kind === "pull" && e.state === "open");
  assert.equal(mission.snapshot().pull, pull.id);
  world.approve(pull.id, "You");
  for (let i = 0; i < 300 && !first.complete; i++) world.step();
  assert.equal(world.model.byId.get(pull.id).state, "merged");
  assert.equal(world.model.byId.get(pull.closes).state, "closed");
  assert.equal(second.blockedBy, undefined);
  assert.deepEqual(world.errors, []);
});

test("additional tools are enabled only in the level that opts into them", () => {
  const [first, second] = createLevels([
    { ...levels[0], features: ["task", "merge", "issues", "minimap"] }, levels[1],
  ], { localStorage: { getItem: () => null, setItem() {} } });
  assert.ok(first.config.issues && first.config.minimap);
  assert.ok(!first.config.sessions && !first.config.editor);
  assert.ok(!second.config.issues && !second.config.minimap);
  assert.equal(RepoTown.defineGame(first.config.game).features.dependencies, false);
  assert.equal(RepoTown.defineGame(first.config.game).features.releases, false);
  assert.equal(RepoTown.createWorld(first.config.data, first.config.game).plan.river, null);
});

test("misconfigured levels cannot silently share progress or lock themselves", () => {
  const first = levels[0];
  const host = { localStorage: { getItem: () => null, setItem() {} } };
  assert.throws(() => createLevels([first, first], host), /duplicate level/);
  assert.throws(() => createLevels([{ ...first, requires: [first.id] }], host), /earlier level/);
  assert.throws(() => createLevels([{ ...first, metric: { ...first.metric, target: 0 } }], host), /Invalid target/);
  assert.throws(() => createLevels([{ ...first, features: ["task"] }], host), /requires task and merge/);
  assert.throws(() => createLevels([{ ...first, events: ["task", "tile", "guide-merge"] }], host), /Invalid event sequence/);
});

test("Storm Season scores shipped features and uptime from production, with the player's freeze and on-call choices", () => {
  const definition = levels.find(level => level.id === "storm-season");
  const short = { ...definition, challenge: { ...definition.challenge, days: 4 } };
  const [level] = createLevels([short], { localStorage: { getItem: () => null, setItem() {} } });
  const world = RepoTown.createWorld(level.config.data, level.config.game);
  const mission = playLevel(level, world, () => {});
  assert.ok(world.playbooks.roster().length >= 6);
  assert.match(mission.action().title, /Storm|No storm/);
  world.freezeDeploys(true);
  world.setOnCall("howl");
  assert.equal(mission.snapshot().owner, "howl");
  for (let i = 0; i < 600 && !mission.result; i++) world.step();
  assert.ok(world.production.history.every(release => release.kind !== "normal"));
  assert.equal(mission.score, 0);
  world.freezeDeploys(false);
  while (!mission.result) world.step();
  const [features, uptime] = mission.result.goals;
  assert.ok(features.value > 0 && features.value === mission.result.score);
  assert.ok(uptime.value > 90 && uptime.value <= 100);
  assert.ok(mission.result.stats.some(row => row.label === "Deployments" && row.value > 0));
  assert.ok(mission.result.stats.some(row => row.label === "Hours frozen" && row.value > 0));
  assert.ok(mission.result.stats.some(row => row.label === "Incidents that began in a storm"));
  assert.ok(mission.result.explanations.some(text => text.includes("froze deploys")));
  assert.deepEqual(world.errors, []);
});

test("refactoring Storm Season work can meet the feature and uptime goals by day 30", () => {
  const [level] = createLevels([levels.find(level => level.id === "storm-season")],
    { localStorage: { getItem: () => null, setItem() {} } });
  const world = RepoTown.createWorld(level.config.data, level.config.game);
  const mission = playLevel(level, world, () => {});
  for (const issue of world.model.entities.filter(entity => entity.kind === "issue")) {
    world.editIssue(issue.id, { strategy: "refactor" }, "You");
  }
  for (let i = 0; i < 18000 && !mission.result; i++) world.step();
  assert.equal(mission.day, 30);
  assert.equal(mission.result.met, true);
  assert.equal(mission.result.goals[0].value, 32);
  assert.ok(mission.result.goals[1].value >= 97.5);
  assert.equal(level.best, mission.result.score);
  assert.deepEqual(world.errors, []);
});

test("Review Gauntlet batches are seeded, keep quality hidden and author playable or visibly broken games", () => {
  const batch = reviewBatch({ seed: "gauntlet", count: 7, shoddy: 101 });
  assert.deepEqual(reviewBatch({ seed: "gauntlet", count: 7, shoddy: 101 }), batch);
  assert.notDeepEqual(reviewBatch({ seed: "other", count: 7, shoddy: 101 }).map(p => p.author), batch.map(p => p.author));
  assert.ok(batch.every(p => p.defect));
  assert.ok(reviewBatch({ seed: "gauntlet", count: 7, shoddy: 0 }).every(p => !p.defect));
  const run = source => {
    const game = createMachine(source);
    game.input(2);
    for (let i = 0; i < 240 && !game.error; i++) game.tick();
    return game;
  };
  for (const knob of KNOBS) {
    for (const value of knob.good) assert.equal(run(setKnob(GAUNTLET_SOURCE, knob.name, value)).error, null, `${knob.name} = ${value}`);
    for (const [type, { value }] of Object.entries(knob.defects)) {
      const game = run(setKnob(GAUNTLET_SOURCE, knob.name, value));
      const vars = game.inspect().variables;
      assert.ok(game.error || vars.pc === vars.bg || vars.dc === vars.bg || vars.pw === 0 || vars.ps <= 0 || vars.ds === 0 ||
        vars.ds > 20 || vars.goal <= 0 || vars.pw > 100, `${knob.name} ${type} defect is observable`);
    }
  }
  const [level] = createLevels([levels.find(l => l.id === "review-gauntlet")],
    { localStorage: { getItem: () => null, setItem() {} } });
  const world = RepoTown.createWorld(level.config.data, level.config.game);
  let refreshes = 0;
  playLevel(level, world, () => refreshes++);
  while (!world.model.entities.some(e => e.kind === "pull")) world.step();
  assert.ok(refreshes > 0, "the first arrival refreshes challenge guidance");
  const firstArrivalRefreshes = refreshes;
  while (world.model.entities.filter(e => e.kind === "pull").length < 2) world.step();
  assert.ok(refreshes > firstArrivalRefreshes, "later arrivals refresh challenge guidance");
  const pull = world.model.entities.find(e => e.kind === "pull");
  assert.equal(pull.health, null);
  assert.equal(level.config.merge, true);
});

test("Review Gauntlet guidance follows available reviews, including returning revisions", () => {
  const [level] = createLevels([levels.find(l => l.id === "review-gauntlet")],
    { localStorage: { getItem: () => null, setItem() {} } });
  const world = RepoTown.createWorld(level.config.data, level.config.game);
  let hint = "";
  const mission = playLevel(level, world, () => { hint = mission.action().hint; });
  assert.match(mission.action().hint, /Waiting for the first pull request/);
  while (world.time < 11) world.step();
  const first = world.model.byId.get("gauntlet-1");
  assert.ok(hint.includes(first.label));
  assert.ok(world.requestChanges(first.id, "You", "Check the win condition."));
  world.step();
  assert.match(hint, /Waiting for revisions/);
  while (world.model.byId.get(first.id).review === "changes" && world.time < 35) world.step();
  assert.ok(hint.includes(first.label));
  assert.ok(world.closePull(first.id, "You"));
  world.step();
  assert.match(hint, /Caught up/);
});

test("the Review Gauntlet withholds its score, explains every problem and rewards well-judged reviews", () => {
  const saved = new Map();
  const host = { localStorage: { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) } };
  const definition = levels.find(l => l.id === "review-gauntlet");
  const [level] = createLevels([definition], host);
  const world = RepoTown.createWorld(level.config.data, level.config.game);
  const observed = [];
  const mission = playLevel(level, world, () => {}, { onEvidence: row => observed.push(row) });
  const truth = reviewBatch({ ...definition.challenge.config, seed: String(definition.config.game.seed) });
  const defective = truth.filter(p => p.defect);
  assert.ok(defective.length >= 1 && defective.length < truth.length);
  const [sound, broken] = [truth.find(p => !p.defect), defective[0]];
  let closed = false, merges = 0;
  for (let i = 0; i < 20000 && !mission.result; i++) {
    world.step();
    if (!mission.result) {
      assert.equal(mission.snapshot().score, 0);
      assert.equal(observed.length, 0);
      const decided = world.model.entities.filter(e => e.kind === "pull" && e.state !== "open").length;
      const action = mission.action();
      assert.equal("progress" in action && action.progress, `${decided} of ${truth.length} PRs decided · score hidden`);
    }
    for (const pull of world.model.entities.filter(e => e.kind === "pull" && e.state === "open")) {
      if (pull.id === sound.id && !closed) closed = world.closePull(pull.id, "You");
      else if (pull.id === broken.id && pull.review !== "changes" && !pull.timeline.some(t => /requested changes/.test(t.text))) {
        assert.ok(world.requestChanges(pull.id, "You", "The game looks wrong."));
      } else if (pull.review !== "changes" && world.approve(pull.id, "You") && world.merge(pull.id, "You")) merges++;
    }
  }
  const { result } = mission;
  assert.ok(result && closed && merges);
  assert.ok(observed.some(row => row.activity === "judge-change" && row.consequence === "close:needless" && !row.success));
  assert.equal(result.stats.find(s => s.label === "Needless rejections").value, 1);
  const note = result.explanations.find(text => text.startsWith(`${sound.title} by ${sound.author} was sound but closed`));
  assert.ok(note && note.includes(`${sound.knob} = ${sound.value}`));
  assert.match(note, /consecutive catches/);
  const escaped = result.stats.find(s => s.label === "Defects that escaped").value;
  assert.equal(result.explanations.filter(text => text.includes("merged a defect")).length, escaped);
  assert.equal(world.model.entities.filter(e => e.kind === "issue").length <= escaped, true);
  assert.equal(result.score, result.goals[0].value);
  assert.equal(level.best, result.score);
});

test("merging an escaped Gauntlet defect causes a later issue and identifies its pull request", () => {
  const definition = levels.find(l => l.id === "review-gauntlet");
  const world = RepoTown.createWorld(definition.config.data, definition.config.game);
  const round = createGauntlet(world, {
    ...definition.challenge.config, seed: String(definition.config.game.seed), count: 1,
    shoddy: 101, start: 1, notice: 1,
  });
  const [hidden] = round.batch;
  assert.ok(hidden.defect);
  for (let i = 0; i < 200 && !world.model.byId.has(hidden.id); i++) world.step();
  const pull = world.model.byId.get(hidden.id);
  assert.equal(pull.health, null, "the town does not expose hidden quality");
  assert.ok(world.approve(pull.id, "You"));
  assert.ok(world.merge(pull.id, "You"));
  for (let i = 0; i < 200 && !world.model.entities.some(e => e.kind === "issue"); i++) world.step();
  const issue = world.model.entities.find(e => e.kind === "issue");
  assert.ok(issue);
  const result = round.end();
  assert.equal(result.escaped, 1);
  assert.equal(result.problems.length, 1);
  assert.equal(result.problems[0].issue, issue.ref || null);
  assert.ok(result.explanations.some(text => text.includes(pull.label) && text.includes(issue.label)));
  assert.ok(result.explanations[0].includes(`main.tb: ${hidden.knob} = ${hidden.value}`));
  round.dispose();

  const scored = scoreReviews([
    { pull: "good-1", action: "changes", defect: "ux" },
    { pull: "good-1", action: "merge", defect: null },
    { pull: "good-2", action: "close", defect: "ux" },
    { pull: "bad-1", action: "merge", defect: "correctness" },
    { pull: "good-3", action: "close", defect: null },
  ]);
  assert.deepEqual([scored.score, scored.correct, scored.escaped, scored.needless, scored.bestStreak], [150, 3, 1, 1, 3]);
});

test("Greenfield grows an empty repository through player actions, never scripted rewards", () => {
  const store = new Map();
  const level = createLevels(levels, { localStorage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) } })
    .find(level => level.id === "greenfield");
  assert.equal(level.config.merge, true);
  const world = RepoTown.createWorld(level.config.data, level.config.game);
  const mission = playLevel(level, world, () => {});
  const until = (test, limit = 5000) => { for (let i = 0; i < limit && !test(); i++) world.step(); return test(); };
  const run = id => world.model.byId.get(id);
  assert.deepEqual([world.model.branch.files, world.model.branch.state, world.plan.river], [[], "pending", null]);
  assert.equal(world.plan.lots.get(RepoTown.HALL).hall.name, "Village Hall");
  assert.throws(() => world.release({ tag: "v0.1" }), /no commits/);
  assert.equal(mission.action().label, "File issue #1");

  world.fileIssue({ title: "Scaffold the game", body: "Start a TownByte game.", assignee: "copilot" }, "You",
    { lot: lotAt(world.plan, 2.5, -0.5) });
  assert.ok(until(() => world.model.entities.some(e => e.kind === "pull" && e.state === "open")));
  const pull = world.model.entities.find(e => e.kind === "pull");
  assert.equal(mission.snapshot().milestones.firstMerge, undefined);
  world.approve(pull.id, "You");
  assert.ok(world.merge(pull.id, "You"));
  world.step();
  assert.equal(world.model.branch.files.find(file => file.path === "main.tb").content, catalog.sources.paddle.join("\n"));
  assert.equal(world.plan.lots.get(RepoTown.HALL).hall.name, "City Hall");
  assert.equal(mission.snapshot().milestones.firstMerge, 1);

  // Committing a CI workflow is a push: main follows its checks, and a red check stays red until a later run passes.
  const ci = world.addActions(null, { by: "You" });
  assert.equal(world.model.branch.state, "running");
  for (let attempt = 0; attempt < 8 && run(ci).state !== "success"; attempt++) {
    assert.ok(until(() => ["success", "failure"].includes(run(ci).state)));
    world.step();
    assert.equal(world.model.branch.state, run(ci).state);
    if (run(ci).state === "failure") {
      for (let i = 0; i < 50; i++) world.step();
      assert.equal(world.model.branch.state, "failure");
      assert.ok(world.dispatchRun(ci));
    }
  }
  assert.equal(world.model.branch.state, "success");
  assert.equal(mission.snapshot().milestones.ciGreen, 1);

  const pages = world.addActions({ on: ["push", "workflow_dispatch"], jobs: ["build", { id: "deploy", needs: ["build"] }] }, { by: "You" });
  for (let attempt = 0; attempt < 8 && !mission.snapshot().milestones.deployed; attempt++) {
    assert.ok(until(() => ["success", "failure"].includes(run(pages).state)));
    world.step();
    if (run(pages).state === "failure") world.dispatchRun(pages);
  }
  assert.ok(world.model.entities.some(e => e.kind === "deployment" && e.state === "success" && e.files));
  world.addWorkflow({}, {});
  world.step();
  assert.equal(mission.action().label, "Cut a release");
  assert.ok(until(() => world.model.branch.state === "success"));
  world.release({ tag: "v1.0" }, "You");
  world.step();
  assert.ok(world.plan.river.docks.length === 1);
  assert.equal(world.plan.lots.get(RepoTown.HALL).hall.name, "Capital");
  assert.throws(() => world.release({ tag: "v1.0" }), /already exists/);

  assert.ok(until(() => mission.result, 20000));
  const { result } = mission;
  assert.equal(result.met, true);
  assert.equal(result.score, world.model.stars);
  assert.ok(result.score >= 3, "visitors star a deployed game that plays without errors");
  assert.deepEqual(result.goals.map(goal => goal.value), [result.score, 1, 1, 1, 1, 1]);
  assert.deepEqual(result.stats.map(stat => stat.label), ["Days to release", "Credits per merged PR", "Skyline", "Uptime", "Visitor stars"]);
  assert.ok(Number(result.stats.find(stat => stat.label === "Uptime").value) <= 100);
  assert.equal(level.best, result.score);
  assert.deepEqual(world.errors, []);
});

test("Greenfield visitors star once, and only a game that runs without errors", () => {
  assert.equal(playsCleanly(catalog.sources.score.join("\n")), true);
  assert.equal(playsCleanly("while 1:\n    x = y\n    flip()\n"), false);
});
