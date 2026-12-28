import assert from "node:assert/strict";
import { test } from "node:test";
import C from "../src/engine/index.js";
import { createProduction, restoreProduction } from "../src/engine/production.js";
import { createCityDatabase } from "../src/engine/minimap.js";
import { portfolioMetrics } from "../src/engine/portfolio-metrics.js";
import { saveOf } from "../src/engine/picker.js";
import { suites } from "../src/engine/playbooks/quality.js";
import example from "../public/ecosystem-example.json" with { type: "json" };
import { advanceChange, changeTown, costMeasures, startChange } from "../public/cracktro/studies/change-town.js";
import { resolveStudy } from "../public/studies.js";
import { runTrials } from "../scripts/study.mjs";

const wire = x => JSON.parse(JSON.stringify(x));
const book = action => C.playbooks.find(b => b.id === `town.${action}`);
function step(world, n) {
  for (let i = 0; i < n; i++) world.step();
  assert.deepEqual(world.errors, []);
  assert.equal(world.playbooks.snapshot().error, null);
}

test("unconfigured towns retain their existing saves and work, and previews spend no attention", () => {
  const { data, game, playbooks } = changeTown(101);
  delete game.simulation.architecture;
  delete data.issues[0].work.operations;
  const worlds = [game, { ...game, simulation: { ...game.simulation, architecture: false } }].map(options => {
    const world = C.createWorld(data, options);
    for (const b of playbooks) world.playbooks.enable(b.manifest, b.developers);
    step(world, 200);
    assert.equal(world.playbooks.architecture("identity"), null);
    assert(!("architecture" in world.playbooks.save()));
    return world;
  });
  assert.deepEqual(worlds[0].playbooks.save(), worlds[1].playbooks.save());
  const enabled = startChange(C, 101, {}).world;
  const prior = enabled.playbooks.save();
  const view = enabled.playbooks.architecture("identity", "ada");
  assert(!view.impact.adapted.length && !view.impact.missed.length && !view.impact.escaped.length);
  view.components[0].capabilities.push("pretend");
  assert.deepEqual(enabled.playbooks.save(), prior);
});

test("a scripted decision can decline the actor forecast without reading hidden consequences", () => {
  const { data, game, playbooks: [work] } = changeTown(101);
  const world = C.createWorld(data, game);
  const rule = work.manifest.contributes.find(row => row.rule).rule;
  world.playbooks.enable(work.manifest, work.developers);
  const { architecture } = world.playbooks.status("ada").todo[0];
  assert(architecture.breadth < world.playbooks.architecture("identity").impact.required.length);
  assert(!["missed", "required", "causes", "escaped", "discovered", "operations"].some(k => k in architecture));
  rule.townbyte = "offer = event_impact_principal == 0\npriority = event_priority";
  world.playbooks.enable(work.manifest, work.developers);
  assert(!world.playbooks.status("ada").todo.length);
  step(world, 100);
  assert(!world.playbooks.snapshot().stats.submissions);
  rule.townbyte = "offer = event_impact_principal > 0\npriority = event_impact_breadth";
  world.playbooks.enable(work.manifest, work.developers);
  step(world, 200);
  assert.equal(world.playbooks.snapshot().stats.submissions, 1);
});

test("a cross-team review can change a later choice between local duplication and shared reuse", () => {
  const feature = component => ({ id: `use-${component}`, title: "Accept IDs",
    work: { assigneeId: "ada", domain: "api", regions: [component],
      operations: [{ type: "addCapability", component, capability: "identity", other: "serializer" }] } });
  for (const social of [false, true]) {
    const { data, game, playbooks: [code, review] } = changeTown(101);
    delete game.production;
    Object.assign(game.simulation, {
      organization: { ...game.simulation.organization, social }, repair: { defectDensity: 0 },
      architecture: { version: 1, components: [{ id: "serializer", team: "clients", capabilities: ["identity"] },
        { id: "web", team: "platform" }, { id: "cli", team: "platform" }] },
    });
    const w = C.createWorld({ ...data, issues: [feature("web")] }, game);
    const rule = code.manifest.contributes.find(c => c.rule).rule;
    rule.action.architecture = { approach: "local" };
    rule.townbyte = "offer = event_impact_contact_gaps > 0\npriority = event_priority";
    const reuse = structuredClone(rule);
    reuse.action.architecture.approach = "reuse";
    reuse.townbyte = "offer = event_impact_contact_gaps == 0\npriority = event_priority";
    code.manifest.contributes.push({ id: "reuse", point: "simulation.rules", rule: reuse });
    w.playbooks.enable(code.manifest, ["ada"]);
    w.playbooks.enable(review.manifest, ["bea"]);
    step(w, 320);
    const next = C.toState(w.model);
    next.issues.push(feature("cli"));
    w.update(next);
    step(w, 320);
    const report = w.playbooks.architectureReport();
    assert.deepEqual(report.history.map(h => h.approach), ["local", social ? "reuse" : "local"]);
    assert.equal(report.duplicated, social ? 1 : 2);
    assert.equal(report.crossTeamDependencies, Number(social));
  }
});

test("an in-flight paid plan resumes identically and the merged Git record must match its writes", () => {
  const { data, game, playbooks } = changeTown(101);
  delete game.production;
  const world = C.createWorld(data, game);
  for (const b of playbooks) world.playbooks.enable(b.manifest, b.developers);
  step(world, 9);
  const save = wire(saveOf(world));
  assert(save.playbooks.jobs.some(([, j]) => j.phase === "edit" && j.architecture.adapted.length));
  const restore = s => C.createWorld(s.data, game, { lots: s.lots, playbookState: s.playbooks });
  const resumed = restore(save);
  for (const w of [world, resumed]) step(w, 300);
  assert.deepEqual(wire(resumed.playbooks.save()), wire(world.playbooks.save()));
  const bad = wire(saveOf(resumed));
  bad.playbooks.gitHistory.at(-1).software.adapted.pop();
  assert.throws(() => restore(bad), /architecture merge writes/);
});

test("replicas receive a frozen merge summary once per revision, never private architectural plans", async t => {
  const { data, game, playbooks } = changeTown(101);
  delete game.production;
  const server = C.createServer(data, game, { playbooks: true });
  const { port1, port2 } = new MessageChannel();
  server.serve(port2);
  const client = C.connect(port1, { id: "architect" });
  t.after(() => { client.close(); port1.close(); port2.close(); server.close(); });
  const rows = [];
  server.watch({ clientId: "audit" }, d => { if (d.architecture) rows.push(d.architecture); });
  await client.ready;
  assert.equal(client.architecture.revision, 0);
  for (const b of playbooks) server.world.playbooks.enable(b.manifest, b.developers);
  const merged = new Promise(resolve => client.on("architecture:merged", resolve));
  for (let i = 0; i < 240; i++) server.step();
  server.flush();
  await merged;
  server.step().flush();
  assert.deepEqual(rows.map(r => r.revision), [0, 1]);
  assert.deepEqual(client.architecture, rows[1]);
  assert.equal(client.architecture.adapted, 6);
  assert(Object.isFrozen(client.architecture));
  assert.doesNotMatch(JSON.stringify(rows), /serializer|faults|missed|required|assumptions/);
});

test("matched identity trials use real merges, paid consumers, reviews and tests in the shared worker", async () => {
  const { design, url } = await resolveStudy({ id: "paired", template: "cost-of-change", steps: 2, seeds: [101] });
  const rows = await runTrials(design, url, 2);
  assert.equal(new Set(rows.map(x => x.state.tape)).size, 1);
  const { Direct, Adapter, Encapsulate } = Object.fromEntries(rows.map(x => [x.arm, x.state]));
  assert(Direct.firstCost > Encapsulate.firstCost && Encapsulate.firstCost > Adapter.firstCost);
  assert(Direct.firstVerification > Adapter.firstVerification);
  assert(Direct.reviewMinutes > Adapter.reviewMinutes);
  const direct = JSON.parse(Direct.visibility), hidden = JSON.parse(Encapsulate.visibility);
  assert.deepEqual(new Set(direct.adapted), new Set(["web", "cli", "api", "users", "auth", "db"]));
  assert.deepEqual(direct.tests, ["suite"]);
  assert.deepEqual(hidden.adapted, ["cli"]);
  const native = startChange(C, 101, { approach: "direct" });
  advanceChange(native, 1);
  advanceChange(native, 2);
  assert.deepEqual(costMeasures(native), Direct);
  const history = native.world.playbooks.architectureReport().history;
  assert(history[0].effort === Direct.firstCost && history[1].revision > history[0].revision);
  assert(history.some(h => h.effort > 0 && h.head.startsWith("push:")));
});

test("late compatibility discoveries require a second paid push; only an unresolved routed fault reaches users", () => {
  const run = startChange(C, 102, { analysis: "manual", awareness: .2 });
  advanceChange(run, 1);
  const { world } = run;
  const report = world.playbooks.architectureReport(), [change] = report.history;
  const [fault] = report.faults;
  assert.deepEqual(new Set(change.detections.map(d => d.source)), new Set(["implementation", "test", "production"]));
  assert(change.missed.length > change.escaped.length);
  assert.deepEqual(change.escaped, ["web"]);
  assert(fault.deployed >= fault.introduced && fault.activated >= fault.deployed && fault.detected >= fault.activated);
  assert.equal(fault.exposed, world.productionTruth().metrics.failed);
  assert(fault.exposed > 0 && fault.exposed < world.productionTruth().metrics.requests);
  assert(!JSON.stringify(world.production).includes('"architecture"'));
  assert(world.playbooks.repairs()[0].activeMinutes > 0);
  assert(world.playbooks.architecture("identity").impact.detections.some(d => d.source === "production"));
  const snapshot = wire(world.playbooks.save());
  const [first, repair, landed] = snapshot.gitHistory.filter(commit => commit.software);
  assert(first.software.adapted.length < repair.software.adapted.length);
  assert.deepEqual(repair.software.adapted, landed.software.adapted);
  assert(!JSON.stringify(landed.software).includes("missed"));
  const restored = C.createWorld(C.toState(world.model), world.game, { playbookState: snapshot });
  assert.deepEqual(wire(restored.playbooks.architectureReport()), wire(report));
  const db = createCityDatabase({ model: () => world.model, people: () => [],
    architecture: () => world.playbooks.architectureTelemetry() })([]);
  assert.equal(db.architecture({})[0].propagationCost, report.structural.propagationCost);
  assert.equal(db.architectureHistory({})[0].escaped, 1);
});

test("a linked specification test catches a hidden integration error, not an unrelated green assertion", () => {
  for (const linked of [true, false]) {
    const { data, game, playbooks } = changeTown(101);
    delete game.production;
    Object.assign(game.simulation, {
      architecture: { version: 1, components: [{ id: "serializer", contract: { output: "numeric-id" } }, { id: "web" }],
        structural: [{ from: "web", to: "serializer", kind: "schema", output: "numeric-id" }],
        changes: [{ target: "identity", adapt: "none", operations: [{ type: "schema", component: "serializer",
          output: "string-id", ...(linked && { assertion: "parse" }) }] }] },
      specifications: [{ issue: "identity", behaviors: [{ id: "parse", expected: "correct", specified: "correct",
        implementation: "correct", tests: [{ id: "id", expected: "correct", reaches: true, stability: 100 }] }] }],
      repair: { defectDensity: 0, thoroughness: 0 },
    });
    const world = C.createWorld(data, game);
    for (const b of playbooks.slice(0, 2)) world.playbooks.enable(b.manifest, b.developers);
    step(world, 180);
    assert.equal(world.model.byId.get("identity-pr-1").checks, linked ? "failure" : "success");
    assert.equal(world.playbooks.architectureReport().faults.length, Number(!linked));
    if (linked) assert.equal(world.playbooks.architecture("identity-pr-1").impact.detections[0].source, "test");
  }
});

test("ordinary local bugs follow component coverage and routing without a second global reliability penalty", () => {
  for (const coverage of [0, 1]) {
    const { data, game, playbooks } = changeTown(101);
    const graph = game.simulation.architecture;
    Object.assign(graph, { changes: [{ target: "identity", operations: [{ type: "implementation", component: "web" }] }] });
    graph.components.find(c => c.id === "web").coverage = coverage;
    Object.assign(game.simulation, { repair: { defectDensity: 25, thoroughness: 0,
      categories: [{ kind: "local", category: "functional", weight: 100, meanMinutes: 5 }] },
    coverage: Object.fromEntries(Object.keys(suites({ coverage: {} })).map(k => [k, { reach: 0, assertion: 100 }])) });
    const world = C.createWorld(data, game);
    for (const b of playbooks.slice(0, 2)) world.playbooks.enable(b.manifest, b.developers);
    step(world, 200);
    const report = world.playbooks.architectureReport();
    if (coverage) {
      assert.equal(world.model.byId.get("identity-pr-1").checks, "failure");
      assert.equal(report.revision, 0);
    } else {
      assert(report.localEscapes > 0 && report.faults.every(f => f.component === "web" && f.kind === "local"));
      assert.equal(world.playbooks.repairs()[0].reliability, 100);
      assert(world.production.metrics.failed > 0);
      assert.equal(report.affectedRequests, world.productionTruth().metrics.failed);
    }
  }
});

const components = [{ id: "lib" }, { id: "cli" }];
const bypass = { type: "dependency", component: "cli", edge: { from: "cli", to: "lib", private: true } };

function factory(adapt, { seed = 1, maxAic = 100, forbidden = false, coverage = 0, reviewers = 0, speed = 1, strategy = "standard" } = {}) {
  const data = { name: "test", host: false, people: [{ id: "ada", avatar: "ducky", script: "idle" },
    { id: "bea", avatar: "mona", script: "idle" }],
    issues: [{ id: "i", work: { domain: "api", regions: ["lib"] } }],
    agents: [{ id: "f", engine: "copilot", workflow: { outputs: ["create-pull-request"], maxAic } }],
    runs: [{ id: "ci", workflow: { on: ["pull_request"], jobs: ["test"] } }] };
  const operations = forbidden ? [bypass] : [{ component: "lib", type: "schema", added: 7 }];
  const architecture = { version: 1, components: [{ id: "lib" }, { id: "cli", coverage }], profiles: { agent: { reviewers, speed } },
    structural: [{ from: "cli", to: "lib", kind: "interface", range: "^1.0.0" }],
    changes: [{ target: "i", operations, adapt, activities: ["analysis"] }],
    rules: [{ id: "boundary", kind: "public", mode: "required", workflow: "ci" }] };
  const w = C.createWorld(data, { seed, debt: { strategy, savingPercent: 50 },
    simulation: { architecture, repair: { defectDensity: 0 }, flakePercent: 0, meetings: [] } });
  w.dispatch("f", "i");
  w.step();
  const { until } = w.workflowStatus("f");
  const pull = () => w.model.entities.find(e => e.kind === "pull");
  for (let i = 0; i < 700 && !["success", "failure"].includes(pull()?.checks); i++) w.step();
  assert.deepEqual(w.errors, []);
  assert.equal(w.playbooks.snapshot().error, null);
  assert.equal(w.playbooks.architectureReport().revision, 0);
  return { w, until, spent: w.economy().spent, pull: pull() };
}

test("agentic workflow outputs pay for adaptations before applying the credit cap", () => {
  function land(adapt) {
    const { w, until, spent, pull } = factory(adapt);
    assert.equal(pull.checks, "success");
    assert.doesNotMatch(JSON.stringify(pull.work), /missed|causes|adapted/);
    assert(w.approve(pull.id));
    assert(w.merge(pull.id));
    return { until, spent, report: w.playbooks.architectureReport() };
  }
  const skipped = land("none"), paid = land("known");
  assert(paid.until > skipped.until && paid.spent > skipped.spent);
  assert.equal(skipped.report.missed, 1);
  assert.equal(paid.report.adapted, 1);
  assert(paid.report.generation > skipped.report.generation);
  const capped = factory("known", { maxAic: 5 });
  assert.equal(capped.pull, undefined);
  assert.equal(capped.spent, 5);
});

test("a regional shortcut discounts fast generation without erasing the paid impact analysis", () => {
  const fast = factory("none", { speed: 20 });
  const rapid = factory("none", { speed: 20, strategy: "rapid" });
  assert(rapid.until > 2 * 15 / 60 && rapid.until < fast.until);
  assert(rapid.spent > 0 && rapid.spent < fast.spent);
});

test("factory CI finds architecture problems without a review playbook and the checked head resumes", () => {
  for (const options of [{ coverage: 1 }, { forbidden: true }]) {
    const { w, pull } = factory("none", options);
    assert.equal(pull.checks, "failure");
    const save = wire(saveOf(w));
    const copy = C.createWorld(save.data, w.game, { lots: save.lots, playbookState: save.playbooks });
    assert.equal(copy.playbooks.inspect(pull.id).managed, false);
    if (options.coverage) assert.equal(copy.playbooks.architecture(pull.id).impact.detections[0].source, "test");
    else assert.equal(copy.playbooks.inspect(pull.id).architectureChecks[0].reason, "public");
    assert(copy.approve(pull.id));
    assert(!copy.merge(pull.id));
    assert.equal(copy.playbooks.architectureReport().revision, 0);
  }
});

test("a factory change requiring two reviewers waits for both instead of accepting one manual approval", () => {
  const { w, pull } = factory("known", { seed: 2, reviewers: 2 });
  assert.equal(pull.checks, "success");
  assert.equal(w.playbooks.inspect(pull.id).required, 2);
  assert(!w.approve(pull.id));
  assert(!w.merge(pull.id));
  w.playbooks.enable(book("review"), ["ada", "bea"]);
  step(w, 3500);
  assert.equal(w.playbooks.snapshot().stats.reviews, 2);
  assert.equal(w.resolve(pull.id).state, "merged");
  assert.equal(w.playbooks.architectureReport().adapted, 1);
});

function board(architecture, operations = undefined) {
  const { data, game } = changeTown(101);
  delete game.production;
  delete game.simulation.organization;
  game.simulation.architecture = { version: 1, components, ...architecture };
  data.issues = [];
  data.pulls = (operations ?? [bypass]).map(op => ({ id: `edit-${op.component}`, title: op.component, work: { operations: [op] },
    state: "open", author: "ducky" }));
  return C.createWorld(data, game);
}

test("CI governance binds the checked head, workflow and expiration; non-required warnings can land", () => {
  const rule = { id: "boundary", kind: "public", mode: "required", workflow: "ci" };
  const waivers = [{ rule: rule.id, component: "cli", until: 70000, reason: "staged migration" }];
  for (const { overrides, waived, green, lands } of [
    { overrides: {}, green: false, lands: false },
    { overrides: { workflow: "absent" }, green: true, lands: false },
    { overrides: { mode: "advisory" }, green: true, lands: true },
    { overrides: { except: ["cli"] }, green: true, lands: true },
    { overrides: {}, waived: true, green: true, lands: true },
  ]) {
    const w = board({ rules: [{ ...rule, ...overrides }], ...(waived && { waivers }) });
    step(w, 20);
    assert.equal(w.model.byId.get("edit-cli").checks, green ? "success" : "failure");
    if (overrides.mode === "advisory") assert.equal(w.playbooks.inspect("edit-cli").architectureChecks[0].reason, "public");
    assert(w.approve("edit-cli"));
    assert.equal(w.merge("edit-cli"), lands);
    assert.equal(w.playbooks.architectureReport().revision, Number(lands));
  }
  const expired = board({ rules: [rule], waivers });
  step(expired, 50);
  assert(expired.approve("edit-cli"));
  assert.equal(expired.merge("edit-cli"), false);
  assert.match(expired.playbooks.inspect("edit-cli").reason, /boundary/);
});

test("two separately green heads cannot form a forbidden cycle on the new base", () => {
  const world = board({ rules: [{ id: "dag", kind: "cycles", mode: "required" }] }, [
    bypass, { type: "dependency", component: "lib", edge: { from: "lib", to: "cli" } }]);
  step(world, 25);
  for (const id of ["edit-cli", "edit-lib"]) {
    assert.equal(world.model.byId.get(id).checks, "success");
    assert(world.approve(id));
  }
  assert(world.merge("edit-cli"));
  assert(!world.merge("edit-lib"));
  assert.match(world.playbooks.inspect("edit-lib").reason, /cycle after base change/);
});

test("an architecture-aware reviewer can request changes for a nonblocking advisory warning", () => {
  const world = board({ rules: [{ id: "warn", kind: "public", mode: "advisory", workflow: "ci" }] });
  const review = structuredClone(book("review"));
  review.contributes.find(c => c.rule).rule.action.architecture = { rejectViolations: true };
  world.playbooks.enable(review, ["bea"]);
  step(world, 220);
  assert.equal(world.model.byId.get("edit-cli").review, "changes");
  assert.equal(world.playbooks.architectureReport().revision, 0);
});

test("changing a checked upstream contract requires paid reconciliation, re-check and re-review", () => {
  const world = board({ structural: [{ from: "cli", to: "lib", kind: "interface", range: "^1.0.0" }] },
    [{ type: "schema", component: "lib" }, { type: "implementation", component: "cli" }]);
  step(world, 25);
  for (const id of ["edit-cli", "edit-lib"]) assert(world.approve(id));
  assert(world.merge("edit-lib"));
  assert.equal(world.merge("edit-cli"), false);
  assert.match(world.playbooks.inspect("edit-cli").reason, /input changed/);
  world.playbooks.enable(book("repair"), ["ada"]);
  world.playbooks.enable(book("review"), ["bea", "cam"]);
  step(world, 1);
  const save = wire(saveOf(world));
  const restore = s => C.createWorld(s.data, world.game, { lots: s.lots, playbookState: s.playbooks });
  const resumed = restore(save);
  const job = save.playbooks.jobs.find(([, j]) => j.rebaseArchitecture)[1];
  assert.deepEqual(job.rebaseTargets, ["cli"]);
  job.rebaseArchitecture++;
  assert.throws(() => restore(save), /architecture repair assignment/);
  job.rebaseArchitecture--;
  job.rebaseTargets = ["lib"];
  assert.throws(() => restore(save), /architecture repair assignment/);
  for (const w of [world, resumed]) step(w, 999);
  assert.deepEqual(wire(resumed.playbooks.save()), wire(world.playbooks.save()));
  assert.equal(world.model.byId.get("edit-cli").state, "merged");
  const g = world.playbooks.save().architecture;
  assert.equal(g.history[1].refreshed, 1);
  assert.equal(g.faults[0].fixed, 2);
  assert.equal(g.structural[0].range, "^2.0.0");
  assert(world.playbooks.repairs().some(r => r.id === "edit-cli" && r.activeMinutes > 0 && r.reviews > 0));
});

test("canary attribution follows cohort routing and the original release even when a candidate is aborted", () => {
  const initial = { id: "one", quality: 1, debt: 0, size: 0 };
  const production = createProduction({ initial, seed: 1, roster: ["ada"], config: { delay: 0, baseline: 0, traffic: 40,
    rollout: { gate: "manual", stages: [.25], batchShare: .5, cohort: "batch", window: 4, regressionChance: 0, sharedChance: 0 } } });
  const build = { ...initial, id: "two", architecture: { revision: 1, standard: [], batch: [{ fault: 0, share: 1 }] } };
  assert(production.request(build));
  build.architecture.batch[0].share = 0;
  const sample = production.step();
  assert.deepEqual(sample.exposure[0].hits, [5]);
  assert.equal(sample.telemetry.failed, 5);
  assert(!JSON.stringify(production.snapshot()).includes('"architecture"'));
  const resumed = restoreProduction(wire(production.save()));
  assert.deepEqual(resumed.step(), production.step());
  assert(production.decide("abort", "two", 0, "ada"));
  production.step();
  assert.equal(production.snapshot().telemetry.failed, 0);
  assert.equal(production.snapshot().version.id, "one");
});

test("the same escaped incompatibility reduces adoption value only on a route that serves it", () => {
  const [exposed, isolated] = ["web", "batch"].map(component => {
    const { data, game, playbooks } = changeTown(101);
    game.production.delay = 0;
    Object.assign(game.simulation, {
      architecture: { version: 1, components: [{ id: "serializer", contract: { output: "number" } }, { id: "web" }, { id: "batch" }],
        structural: [{ from: "web", to: "serializer", kind: "schema", output: "number" }],
        routes: [{ component, cohort: "all" }],
        changes: [{ target: "identity", adapt: "none", operations: [{ type: "schema", component: "serializer", output: "string" }] }] },
      adoption: { population: 1000, initialActive: 1000, quality: 100, reporting: 0,
        cohorts: [{ id: "team", need: "export", intensity: 100, churn: 0 }],
        changes: [{ target: "identity", capability: "export", effect: "feature" }] },
      repair: { defectDensity: 0, thoroughness: 0 },
    });
    const w = C.createWorld(data, game);
    for (const b of playbooks.slice(0, 2)) w.playbooks.enable(b.manifest, b.developers);
    step(w, 400);
    const report = w.playbooks.architectureReport(), { metrics } = w.playbooks.adoption();
    assert.deepEqual(report.history[0].escaped, ["web"]);
    assert.equal(report.affectedRequests, w.productionTruth().metrics.failed);
    assert.equal(report.userValue, metrics.realizedValue);
    return { ...metrics, failures: report.affectedRequests };
  });
  assert(exposed.failures > 0);
  assert.equal(isolated.failures, 0);
  assert.equal(exposed.deliveredValue, isolated.deliveredValue);
  assert(exposed.realizedValue < isolated.realizedValue);
});

test("only a landed lockfile changes a declared package component, never a source file in the package", () => {
  for (const release of [{ capabilities: ["tie"] }, { capabilities: [], changed: [] },
    { capabilities: ["tie"], changed: ["tie"] }]) {
    const architecture = { version: 1, components: [{ id: "driver", kind: "package", package: "anchor" },
      { id: "app", package: "anchor" }], structural: [{ from: "app", to: "driver", requires: ["tie"] }] };
    const game = { ...example.game, simulation: { ...example.game.simulation, architecture } };
    const w = C.createWorld(example.neighbors[0].data, game);
    assert.deepEqual(w.playbooks.save().architecture.components[0].capabilities, ["tie"]);
    w.ecosystem.publish("anchor", { version: "1.0.1", ...release }, "owner");
    while (w.ecosystem.now < 100) w.step();
    const [{ id, checks }] = C.toState(w.model).pulls, compatible = !release.changed;
    assert.equal(checks, compatible ? "success" : "failure");
    assert.deepEqual(w.playbooks.architecture(id).impact.required, compatible ? [] : ["app"]);
    assert.equal(w.playbooks.architectureReport().revision, 0);
    const save = wire(saveOf(w));
    const copy = C.createWorld(save.data, game, { playbookState: save.playbooks, ecosystemState: save.ecosystem });
    assert(copy.approve(id));
    assert.equal(copy.merge(id), compatible);
    const [driver, app] = copy.playbooks.save().architecture.components;
    assert.equal(driver.contract.version, compatible ? "1.0.1" : "1.0.0");
    assert.equal(app.contract.version, "1.0.0");
    assert.equal(copy.ecosystem.view().repositories[1].installed[0].version, driver.contract.version);
  }
});

function portfolio(options, work) {
  return C.createPortfolio({ seed: 71, organizations: [{ id: "studio", members: ["ada", "bea"], owners: ["ada"], baseRole: "write" }],
    repositories: ["core", "ui"].map(id => ({ id, org: "studio" })), actors: [{ id: "ada" }, { id: "bea" }],
    architecture: { version: 1, components: [{ id: "lib", repo: "core", team: "platform", size: 200 },
      { id: "web", repo: "ui", team: "clients", size: 200 }], structural: [{ from: "web", to: "lib", kind: "interface", output: "old" }],
    ...options }, work });
}

test("cross-repository changes need separate authorized capacity; checkpoint and replay preserve adaptations", () => {
  const sim = portfolio({ changes: [{ target: "format", activities: ["analysis"],
    operations: [{ type: "schema", component: "lib", output: "new" }] }] }, [
    { id: "format", repo: "core", actor: "ada", effort: 1 },
    { id: "client", repo: "ui", actor: "bea", needs: ["format"], effort: 1,
      operations: [{ type: "adapt", component: "web", other: "lib" }] },
  ]);
  sim.step();
  const save = wire(sim.snapshot()), copy = C.restorePortfolio(save);
  assert.deepEqual(save.work[0].software.predicted, ["web"]);
  assert.deepEqual(save.work[0].software.adapted, []);
  assert.equal(save.architecture.revision, 0);
  assert(!("software" in sim.management("ada", "studio").tasks[0]));
  sim.run(12);
  copy.run(12);
  const result = sim.snapshot();
  assert.deepEqual(wire(copy.snapshot()), wire(result));
  assert.deepEqual(C.replayPortfolio(result).snapshot(), result);
  assert.equal(result.architecture.faults[0].fixed, 2);
  assert.equal(result.architecture.structural[0].output, "new");
  assert(result.actors.every(a => a.spent > 1));
  assert.equal(portfolioMetrics(result).architecture.revision, 2);
  const wrong = portfolio({}, [{ id: "wrong", repo: "ui", component: "lib", actor: "bea", effort: 1 }]);
  assert.throws(() => wrong.step(), /outside its authorized placement/);
  assert.equal(wrong.snapshot().architecture.revision, 0);
  const invert = portfolio({}, [{ id: "invert", repo: "ui", actor: "bea", effort: 1, operations: [
    { type: "invert", component: "web", edge: { from: "web", to: "lib", kind: "interface" } }] }]);
  assert.throws(() => invert.step(), /outside its authorized placement/);
  assert.equal(invert.snapshot().architecture.revision, 0);
});

test("a named portfolio architecture check cannot borrow test steps from another job", () => {
  for (const workflow of ["build", "test", "ci"]) {
    const sim = C.createPortfolio({ seed: 71, actors: [{ id: "ada" }],
      repositories: [{ id: "core", grants: { ada: "write" }, runners: 2, fidelity: "detailed" }],
      architecture: { version: 1, components: [{ id: "lib", repo: "core" }],
        rules: [{ id: "dag", kind: "cycles", mode: "required", workflow }] },
      work: [{ id: "change", repo: "core", component: "lib", effort: 1, actor: "ada", actions: {
        on: ["pull_request"], jobs: [{ id: "build", steps: ["build"] }, { id: "test", steps: ["test"] }],
      } }] });
    sim.run(12);
    const { work, architecture } = sim.snapshot();
    assert.equal(work[0].phase, workflow === "build" ? "failed" : "done");
    assert.equal(architecture.revision, workflow === "build" ? 0 : 1);
  }
});

test("a relocation must retain its source grant and migration cost when a manager retries it", () => {
  const sim = portfolio({}, [{ id: "move", repo: "core", component: "lib", actor: "bea", effort: 1,
    ci: 2, placements: ["ui"], moveCost: 2, needs: ["ready"] }, { id: "ready", repo: "ui", actor: "ada", effort: 1 }]);
  const change = patch => sim.command({ org: "studio", by: "ada", ...patch });
  sim.step();
  change({ kind: "place", id: "move", repo: "ui" });
  sim.run(3);
  change({ kind: "repository", id: "ui", patch: { grants: { bea: "write" } } });
  change({ kind: "organization", id: "studio", patch: { baseRole: "read" } });
  sim.run(8);
  assert.equal(sim.snapshot().work[0].phase, "failed");
  assert.equal(sim.snapshot().architecture.revision, 0);
  change({ kind: "organization", id: "studio", patch: { baseRole: "write" } });
  change({ kind: "retry", id: "move" });
  assert.equal(sim.snapshot().work[0].remaining, 3);
  sim.run(12);
  assert.equal(sim.snapshot().architecture.components[0].repo, "ui");
  assert.deepEqual(C.replayPortfolio(sim.snapshot()).snapshot(), sim.snapshot());
});

test("a manager can move a component only through scheduled and checked work", () => {
  const sim = portfolio({}, [{ id: "move", repo: "core", component: "lib", actor: "ada", effort: 1, at: 0,
    ci: 2, placements: ["ui"], moveCost: 2, needs: ["ready"] }, { id: "ready", repo: "ui", actor: "bea", effort: 1 }]);
  sim.step();
  sim.command({ kind: "place", id: "move", org: "studio", by: "ada", repo: "ui" });
  sim.run(4);
  assert.equal(sim.snapshot().architecture.components[0].repo, "core");
  sim.run(9);
  const result = sim.snapshot();
  assert.equal(result.architecture.components[0].repo, "ui");
  assert(result.actors[0].spent >= 3);
  assert.deepEqual(C.replayPortfolio(result).snapshot(), result);
});

test("a detailed portfolio leases the existing board without a second architecture charge", () => {
  const members = ["ada", "bea"];
  const sim = C.createPortfolio({ seed: 42, organizations: [{ id: "studio", members, owners: ["ada"], runners: 1, baseRole: "write" }],
    actors: members.map(id => ({ id })), repositories: [{ id: "core", org: "studio", fidelity: "detailed", reserved: 1,
      town: { residents: members, simulation: { flakePercent: 0, conflictPercent: 0, meetings: [],
        architecture: { version: 1, components } } } }], work: [
      { id: "libchange", repo: "core", component: "lib", actor: "ada", reviewers: ["bea"], effort: 1,
        operations: [{ type: "addCapability", component: "lib", capability: "parse" }] }] });
  sim.run(120);
  const result = sim.snapshot();
  assert.equal(result.work[0].phase, "done");
  assert.equal(sim.report().repositories[0].architecture.revision, 1);
  assert(!result.events.some(e => e.type === "architecture-plan"));
  assert.deepEqual(result.towns[0].playbooks.architecture.components[0].capabilities, ["parse"]);
});
