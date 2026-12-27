import assert from "node:assert/strict";
import { test } from "node:test";
import RepoTown from "../src/engine/index.js";
import { saveOf } from "../src/engine/picker.js";
import { objectiveSettings, paths, policies } from "../src/engine/playbooks/objective.js";
import { decompositionStudy, decompose, latentObjective } from "../scripts/extension-decomposition-study.mjs";
import { extensionDesign } from "../scripts/extension-design.mjs";
import { run, studyWorkload } from "../scripts/playbook-study.mjs";
import { checkCut } from "../scripts/extension-study.mjs";
import { caoObjective, githubObjective, uasObjective, validateObjectives } from "../scripts/empirical/decomposition.mjs";
import { swarm } from "../scripts/agent-swarm.mjs";

const { seeds, policies: arms } = extensionDesign("decomposition");
const book = name => RepoTown.playbooks.find(b => b.id === `town.${name}`);
const copy = x => JSON.parse(JSON.stringify(x));

test("lineage and latent effort survive every partition; cycles, duplicate IDs and dangling edges fail", () => {
  const latent = latentObjective(seeds[5]);
  for (const policy of policies) {
    const plan = decompose(latent, { policy });
    assert.deepEqual(plan, decompose(latentObjective(seeds[5]), { policy }));
    assert(Object.isFrozen(plan.children[0].outputs));
    for (const variant of ["coarse", "split"]) {
      const rows = plan.children.filter(c => !c.alternative && (!c.variant || c.variant === variant));
      assert.deepEqual(rows.flatMap(c => c.outputs), latent.atoms.map(a => a.id));
      assert.deepEqual(rows.flatMap(c => c.tickets), latent.atoms.map(a => a.ticket));
      assert.equal(rows.reduce((n, c) => n + c.effort, 0), latent.atoms.reduce((n, a) => n + a.effort, 0));
    }
  }
  const plan = decompose(latent, { policy: "tiny" });
  assert.throws(() => objectiveSettings({ ...plan, children: [...plan.children, plan.children[0]] }), /duplicate/);
  const edge = plan.edges[0];
  assert.throws(() => objectiveSettings({ ...plan, edges: [...plan.edges, { ...edge, from: edge.to, to: edge.from }] }), /cycle/);
  assert.throws(() => objectiveSettings({ ...plan, edges: [{ ...edge, from: "missing" }] }), /edge/);
  assert.deepEqual(paths([{ id: "a", effort: 3 }, { id: "b", effort: 2 }, { id: "c", effort: 4 }],
    [{ from: "a", to: "c" }]), { criticalPath: ["a", "c"], span: 7, depth: 2, width: 2, slack: { a: 0, b: 5, c: 0 } });
});

function fixture(speculate, boundary = "merge", join = "required", unavailable = false, architecture = false) {
  const latent = latentObjective("links", { size: 3 });
  latent.atoms.forEach((a, i) => Object.assign(a, { region: `r${i}`, effort: i ? 600 : 5400, ticket: 0 }));
  latent.edges = [{ from: "a0", to: "a1", kind: "interface", speculate, participants: ["api", "ui"], invalidate: "change" }];
  const plan = copy(decompose(latent, { policy: "tiny", boundary, concurrency: 2 }));
  plan.children[2].required = false;
  if (unavailable) plan.children[2].capabilities = ["db"];
  plan.join = join;
  const { input, game } = decompositionStudy("links", studyWorkload, { ...arms["deadline-tiny"], factors: { size: 3 } }, book);
  input.issues = plan.children.map(c => ({ id: c.id, work: { domain: "ui", regions: c.regions } }));
  if (architecture) {
    game.simulation.repair = { ...game.simulation.repair, thoroughness: 0 };
    game.simulation.architecture = { version: 1, components: plan.children.map((_, i) => ({ id: `r${i}` })),
      structural: [{ from: "r1", to: "r0", kind: "interface", range: "^1.0.0" }],
      changes: [{ target: plan.children[0].id, adapt: "none", operations: [{ type: "schema", component: "r0" }] }] };
  }
  if (boundary === "production") {
    input.deployments = [{ id: "site", environment: "production", status: "success" }];
    game.production = { baseline: 0, rollout: { stages: [.1], window: 4 } };
  }
  Object.assign(game.simulation, { objective: plan, flakePercent: 0, runnerSlots: 4, recovery: { policy: "adaptive" } });
  const world = RepoTown.createWorld(input, game);
  const board = world.playbooks;
  board.enable(book("delegate"), ["ada", "bea", "cam"]);
  board.enable(book("review"), ["dev", "eli", "fin", "gia"]);
  board.enable(book("repair"), ["ada", "bea", "cam"]);
  return { world, game };
}

test("a speculative child refreshes its objective evidence and architecture input in the same paid revision", () => {
  const { world } = fixture(true, "merge", "all", false, true);
  for (let i = 0; i < 600; i++) world.step();
  const { objective, error } = world.playbooks.snapshot();
  assert.equal(error, null);
  const [provider, consumer] = objective.children;
  assert.equal(objective.value, 30);
  assert.equal(consumer.invalidated, 1);
  assert(consumer.rework > 0);
  assert.equal(consumer.consumed[0].head, provider.evidence.head);
  const graph = world.playbooks.save().architecture;
  const landed = graph.history.find(h => h.target === consumer.id);
  assert.deepEqual(landed.rebased, ["r1"]);
  assert.equal(graph.structural[0].range, "^2.0.0");
  assert.equal(graph.faults[0].fixed, landed.revision);
});

test("production objectives wait for the joined build's full exposure, not a green check or canary", () => {
  const { world } = fixture(false, "production");
  world.freezeDeploys(true);
  for (let i = 0; i < 480; i++) world.step();
  const read = () => world.playbooks.snapshot().objective;
  assert.ok(read().joined);
  assert.equal(read().value, 0);
  world.freezeDeploys(false);
  let partial = false;
  for (let i = 0; i < 100; i++) {
    world.step();
    if (world.production.stage) {
      partial = true;
      assert.equal(read().value, 0);
    }
  }
  assert.ok(partial);
  assert.equal(read().value, 30);
  assert.equal(world.production.delivery.ordinary, 1);
});

test("an unavailable optional child holds only the all join", () => {
  for (const join of ["required", "all"]) {
    const { world } = fixture(false, "merge", join, true);
    for (let i = 0; i < 480; i++) world.step();
    const { objective: s } = world.playbooks.snapshot();
    assert.equal(s.children[2].started, null);
    assert(s.children[1].evidence);
    assert.equal(s.value, join === "all" ? 0 : 30);
  }
});

test("dependent claims wait for landed evidence; value waits for green main and survives retirement exactly once", () => {
  const { world, game } = fixture(false, "green-main");
  const board = world.playbooks;
  let joined = false, delivered;
  for (let i = 0; i < 480; i++) {
    world.step();
    const { objective: s, delivery } = board.snapshot();
    const [a, b] = s.children;
    if (!a.evidence) assert.equal(b.started, null);
    if (b.started != null) assert.equal(b.consumed[0].head, a.evidence.head);
    if (s.joined && !s.delivered) joined = true;
    assert.equal(delivery.teamValue, s.delivered ? 30 : 0);
    if (s.delivered) {
      delivered ??= s.delivered;
      assert.equal(s.delivered, delivered);
      assert(s.delivered > s.joined);
    }
  }
  assert(joined && delivered);
  const checkpoint = copy(saveOf(world));
  const restored = RepoTown.createWorld(checkpoint.data, game, { lots: checkpoint.lots, playbookState: checkpoint.playbooks });
  assert.deepEqual(restored.playbooks.snapshot().objective, board.snapshot().objective);
  assert.deepEqual(restored.playbooks.snapshot().payroll, board.snapshot().payroll);
  checkpoint.playbooks.objective.joined = null;
  assert.throws(() => RepoTown.createWorld(checkpoint.data, game, { playbookState: checkpoint.playbooks }), /join/);
});

test("disjoint speculative work invalidates once, reuses unrelated evidence and replays the same claims", () => {
  const { world, game } = fixture(true, "merge", "all");
  world.step();
  const checkpoint = copy(saveOf(world));
  assert.equal(checkpoint.playbooks.jobs.length, 2);
  const restored = RepoTown.createWorld(checkpoint.data, game, { lots: checkpoint.lots, playbookState: checkpoint.playbooks });
  for (let i = 0; i < 480; i++) {
    world.step();
    restored.step();
    if (i % 40) continue;
    const saved = world.playbooks.save();
    checkCut(saved, world.playbooks.snapshot());
    assert(saved.jobs.filter(([, j]) => j.action === "delegate").length <= 2);
    const resumed = restored.playbooks.save();
    for (const k of ["objective", "jobs", "payroll", "stats", "pool", "integration", "trace"]) assert.deepEqual(copy(saved[k]), copy(resumed[k]));
  }
  const { objective: s, stats } = world.playbooks.snapshot();
  assert.deepEqual(world.errors, []);
  assert.equal(stats.collisions, 0);
  assert.deepEqual(s.children.map(c => c.invalidated), [0, 1, 0]);
  assert(s.children[1].rework > 0);
  assert.equal(s.value, 30);
  assert.equal(s.joined, Math.max(...s.children.map(c => c.evidence.at)));
});

test("paired objective runs respect compute limits, redundancy and unchanged default boards", () => {
  const seed = seeds[21];
  const trial = () => run(seed, arms["compute-redundant"]);
  const { metrics } = trial();
  assert.deepEqual(trial().metrics, metrics);
  assert(metrics.compute <= decompose(latentObjective(seed), arms["compute-redundant"]).budget);
  assert(metrics.value <= metrics.size * 10);
  const race = run(seeds[0], arms["deadline-redundant"]).metrics;
  assert.equal(race.submissions, race.children);
  assert.equal(race.merges, race.children - 1);
  assert.equal(race.value, race.size * 10);
  const normal = RepoTown.createWorld({ name: "a/b", host: false, people: studyWorkload().people }, { seed });
  normal.playbooks.enable(book("review"), ["ada"]);
  normal.step();
  assert(!("objective" in normal.playbooks.save()));
  assert(!("objective" in normal.playbooks.snapshot()));
});

test("dynamic keeps its pilot and activates exactly one remainder using observed capacity", () => {
  const trial = runners => run(seeds[3], { ...arms["deadline-dynamic"],
    factors: { size: 8, reviewers: 4, runners, credits: 3, density: 0, parallel: 100 } }).metrics;
  const spare = trial(4), constrained = trial(1);
  assert.equal(spare.split, 1);
  assert.equal(spare.completed, 6);
  assert.equal(spare.value, 80);
  assert.equal(constrained.split, 0);
  assert.equal(constrained.children, 2);
});

test("Agent Swarm scores a new objective rather than rewarding the training WIP rule", async () => {
  const play = n => {
    const answers = ["", "a0 a1 a2", "module", "expert", "2", n];
    return swarm(() => answers.shift(), () => {});
  };
  assert.equal(await play("1"), false);
  assert.equal(await play("4"), true);
});

test("calibration retains unknowns, excludes entire holdouts and abstains out of support", () => {
  const gh = githubObjective({ repository: { full_name: "a/b" }, number: 1, sub_issues: [{ number: 2 }] });
  assert(!gh.complete && gh.missing.includes("dependencies"));
  const cao = caoObjective({ "runtime-repository": "a/b", "root-objective": "root", aic: 0 });
  assert.equal(cao.aic, 0);
  const uas = uasObjective([{ type: "workflow.info", data: { repository: "a/b", rootObjective: "root" } },
    { type: "session.start", data: { sessionId: "child", parentSessionId: "parent", model: "m" } }]);
  assert.equal(uas.sessions[0].parent, "parent");
  assert.equal(uas.sessions[0].tokens, null);
  const factors = { density: 20, size: 5, observable: 30, handoff: 60 };
  const metrics = { duration: 2, joinWait: 2, submissions: 2, ci: 2, reviews: 2, invalidated: 2, cappedLead: 2 };
  const row = { ...cao, factors, complete: true, period: 1, arm: "deadline-module", metrics };
  const rows = [row, { ...row, root: "hold" }, { ...row, repo: "x/y" }, { ...row, root: "future", period: 2 },
    { ...row, root: "future", arm: "deadline-tiny" }, { ...row, root: "unknown", period: 2, factors: { ...factors, density: 99 } }];
  const calls = [];
  const result = validateObjectives(rows, { repositories: ["x/y"], roots: ["hold"], cutoff: 2,
    bounds: { handoff: [59, 61], density: [20, 20] }, trials: 3 }, (r, p) => {
    calls.push(r);
    return { ...metrics, duration: p.handoff - 58 };
  });
  assert.deepEqual(calls.slice(0, 3), [row, row, row]);
  assert.equal(result.fit.parameters.handoff, 60);
  assert.equal(result.abstained.length, 1);
  assert("wasserstein" in result.distributions.duration);
  assert.equal(result.distributions.duration.wasserstein, 0);
});
