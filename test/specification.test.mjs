import { test } from "node:test";
import assert from "node:assert/strict";
import C from "../public/engine/city.js";
import { workflowCI } from "../src/engine/actions.js";
import { settings } from "../src/engine/playbooks/settings.js";
import { changeRequirement, checkSpecification, createSpecification, implementSpecification, publicSpecification,
  repairSpecification, specificationBlocked, specificationBlocker, specificationMetrics, specificationSettings,
  validateSpecification, workSpecification, runSpecificationActions, receiveSpecificationEvidence } from "../src/engine/playbooks/specification.js";

const behavior = (overrides = {}) => ({ id: "edge", expected: "inside", ...overrides });
const suite = (overrides = {}) => [{ id: "boundary", expected: "inside", reaches: true, stability: 100, ...overrides }];
const fixture = (...behaviors) => specificationSettings([{ issue: "feature", behaviors }]);
const state = (...behaviors) => createSpecification(fixture(...behaviors), { id: "feature", kind: "issue" });
const work = (s, action, actor = "mona", skill = 100) => workSpecification(s, action, actor, skill, "seed", s.head, 60, 60);
const openFindings = s => s.findings.filter(f => !f.resolved && !f.withdrawn);
const copy = value => JSON.parse(JSON.stringify(value));

test("specs, tests and code can agree while violating the intended behavior", () => {
  const s = state(behavior({ assumed: "outside" }));
  work(s, "specify");
  work(s, "writeTests");
  implementSpecification(s, 100, "seed", 60);
  assert.equal(checkSpecification(s, "ci", s.head, 60), false);
  assert.equal(specificationMetrics(s, "merged", "p").misleadingGreen, 1);
  assert.equal(specificationMetrics(s, "merged", "p").fulfilled, 0);
  assert.equal(specificationBlocked(s), false);
  const observation = publicSpecification(s);
  assert.equal("reference" in observation, false);
  assert.equal(JSON.stringify(observation).includes("inside"), false);
  work(s, "explore", "ducky");
  assert.deepEqual(openFindings(s).map(f => f.artifact), ["spec", "tests", "code"]);
  assert.equal(specificationBlocked(s), true);
  for (const artifact of ["spec", "tests", "code"]) repairSpecification(s, artifact, "ducky", 60);
  s.head = "h2";
  assert.equal(checkSpecification(s, "ci", s.head, 120), false);
  assert.equal(specificationMetrics(s, "merged", "p").fulfilled, 1);
  validateSpecification(copy(s));
});

test("test-first requires relevant red evidence and repairs do not rewrite historical results", () => {
  const s = state(behavior({ specified: "inside", tests: suite() }));
  assert.match(specificationBlocker(s, "code", "mona", "test-first"), /failing assertion/);
  work(s, "checkBehavior");
  assert.equal(specificationBlocker(s, "code", "mona", "test-first"), null);
  const red = copy(s.evidence[0]);
  implementSpecification(s, 100, "seed", 120);
  assert.deepEqual(s.evidence[0], red);
  assert.equal(publicSpecification(s).evidence[0].current, false);
  s.head = "h2";
  assert.equal(checkSpecification(s, "ci", s.head, 180), false);
  assert.equal(publicSpecification(s).evidence.at(-1).current, true);
  assert.equal(s.findings[0].resolved, true);
  validateSpecification(s);
});

test("missing assertions, unexercised tests and stale reds cannot satisfy test-first", () => {
  const s = state(behavior({ specified: "inside", tests: suite({ reaches: false }) }));
  work(s, "checkBehavior");
  assert.match(specificationBlocker(s, "code", "mona", "test-first"), /linked tests/);
  const t = state(behavior({ specified: "inside", tests: suite() }));
  work(t, "checkBehavior");
  changeRequirement(t, "edge", "centered");
  assert.match(specificationBlocker(t, "code", "mona", "test-first"), /open questions/);
  work(t, "clarify");
  assert.match(specificationBlocker(t, "code", "mona", "test-first"), /failing assertion/);
  assert.equal(t.evidence[0].results[0].pass, false);
});

test("duplicate tests create one finding, reruns do not repair, and advisory CI does not block", () => {
  const s = state(behavior({ tests: [...suite(), ...suite({ id: "another" })] }));
  s.head = "h";
  checkSpecification(s, "local", "h", 1);
  assert.equal(specificationBlocked(s), false, "local checks are not a required GitHub check");
  for (let i = 0; i < 40; i++) assert.equal(checkSpecification(s, "ci", "h", i + 2), true);
  assert.equal(s.evidence.length, 32);
  assert.equal(openFindings(s).length, 1);
  assert.equal(s.behaviors[0].implementation, null);
  assert.equal(specificationBlocked(s), true);
  assert.equal(specificationBlocked(s, false), false);
  validateSpecification(s);
});

test("spec review is independent, may miss errors, and clarification costs work without implementing", () => {
  const s = state(behavior({ assumed: "outside" }));
  work(s, "specify");
  assert.match(specificationBlocker(s, "reviewSpec", "mona"), /No reviewSpec/);
  work(s, "reviewSpec", "ducky", 0);
  assert.equal(s.behaviors[0].question, false);
  assert.equal(s.findings.length, 0);
  assert.match(specificationBlocker(s, "reviewSpec", "ducky"), /No reviewSpec/);
  work(s, "explore", "ducky");
  work(s, "clarify");
  assert.equal(s.behaviors[0].specified, "inside");
  assert.equal(s.behaviors[0].implementation, null);
  assert.equal(s.seconds.clarify, 60);
});

test("correcting a test oracle retracts its obsolete assertion finding, not the underlying behavior", () => {
  const s = state(behavior({ implementation: "inside", tests: suite({ expected: "outside" }) }));
  checkSpecification(s, "ci", "h", 1);
  const assertion = s.findings[0];
  // Requirement review supplies a known test defect without modifying code.
  work(s, "explore");
  repairSpecification(s, "tests", "ducky", 60);
  assert.equal(assertion.withdrawn, true);
  assert.equal(assertion.resolved, false);
  assert.equal(s.behaviors[0].implementation, "inside");
  assert.equal(checkSpecification(s, "ci", "new", 2), false);
  validateSpecification(s);
});

test("new assertions receive seeded 95-100% stability once, independently of author skill", () => {
  const config = fixture(behavior({ specified: "inside",
    tests: [{ id: "default", expected: "inside", reaches: true }] }));
  const values = new Set();
  for (let i = 0; i < 100; i++) {
    const s = createSpecification(config, { id: "feature", kind: "issue" }, `town-${i}`);
    const replay = createSpecification(config, { id: "feature", kind: "issue" }, `town-${i}`);
    const stability = s.behaviors[0].tests[0].stability;
    assert.ok(Number.isInteger(stability) && stability >= 95 && stability <= 100);
    values.add(stability);
    assert.deepEqual(replay, s);
    assert.deepEqual(copy(s), s);
    validateSpecification(copy(s));
    const written = state(behavior({ specified: "inside" }));
    workSpecification(written, "writeTests", "mona", i, `town-${i}`, "", 60, 60);
    assert.ok(written.behaviors[0].tests[0].stability >= 95 && written.behaviors[0].tests[0].stability <= 100);
    assert.equal(publicSpecification(s).behaviors[0].tests[0].stabilityDebt, 100 - stability);
  }
  assert.deepEqual([...values].sort((a, b) => a - b), [95, 96, 97, 98, 99, 100]);
});

test("stabilization has replayable capability-dependent outcomes and random bounded progress", () => {
  const deltas = new Set();
  for (let i = 0; i < 100; i++) {
    const s = state(behavior({ specified: "inside", implementation: "outside", tests: suite({ reaches: false, stability: 95 }) }));
    const replay = copy(s), original = copy(s.behaviors[0]);
    for (const target of [s, replay])
      workSpecification(target, "stabilizeTests", "mona", 50, ["stabilize", i], target.head, 60, 60);
    const delta = s.behaviors[0].tests[0].stability - 95;
    assert.ok(delta >= 0 && delta <= 5);
    deltas.add(delta);
    assert.deepEqual(replay, s);
    assert.equal(s.seconds.stabilizeTests, 60);
    assert.equal(s.testRevision, Number(delta > 0));
    assert.equal(s.dirty, delta > 0);
    const { stability: _stability, ...test } = s.behaviors[0].tests[0];
    const { stability: _original, ...before } = original.tests[0];
    assert.deepEqual(test, before);
    assert.equal(s.behaviors[0].implementation, original.implementation);
    assert.equal(publicSpecification(s).testing.behaviorCoverage, 0);
    validateSpecification(s);
  }
  assert.ok(deltas.has(0) && deltas.size > 2, "stabilization can fail or make different amounts of progress");
  const s = state(behavior({ tests: suite({ stability: 95 }) }));
  work(s, "stabilizeTests", "mona", 0);
  assert.equal(s.behaviors[0].tests[0].stability, 95);
  assert.equal(s.dirty, false);
  while (s.behaviors[0].tests[0].stability < 100) work(s, "stabilizeTests");
  assert.equal(publicSpecification(s).testing.stabilityDebt, 0);
  assert.match(specificationBlocker(s, "stabilizeTests", "mona"), /No stabilizeTests/);
});

test("per-test stability samples replayable failures independently of product correctness", () => {
  const s = state(behavior({ implementation: "inside", tests: suite({ stability: 80 }) })), replay = copy(s);
  let failures = 0;
  for (let i = 0; i < 1000; i++) {
    const failed = checkSpecification(s, "local", s.head, i, null, "stability");
    failures += Number(failed);
    assert.equal(checkSpecification(replay, "local", replay.head, i, null, "stability"), failed);
  }
  assert.ok(failures >= 160 && failures <= 240, `Expected about 20% flakes, got ${failures / 10}%`);
  assert.deepEqual(replay, s);
  assert.equal(openFindings(s).length, 0, "flakiness is not evidence that the implementation is wrong");
  assert.ok(s.evidence.every(e => e.results.every(r => r.pass !== r.flaky)));
  validateSpecification(s);
  for (const stability of [0, 100]) {
    const t = state(behavior({ implementation: "inside", tests: suite({ reaches: false, stability }) }));
    for (let i = 0; i < 20; i++)
      assert.equal(checkSpecification(t, "local", t.head, i), stability === 0);
    validateSpecification(t);
  }
});

test("behavior coverage counts unique real product behaviors, not assertion count or mock-only green tests", () => {
  const s = state(behavior({ implementation: "outside", tests: [
    ...suite({ id: "mock", reaches: false }), ...suite({ id: "another-mock", reaches: false }),
  ] }), behavior({ id: "cancel", expected: "unchanged", implementation: "changed" }));
  assert.equal(checkSpecification(s, "local", s.head, 1), false);
  assert.deepEqual(publicSpecification(s).testing, { tests: 2, coveredBehaviors: 0, behaviorCoverage: 0, stability: 100, stabilityDebt: 0 });
  assert.equal(publicSpecification(s).behaviors[0].tests[0].behaviorCoverage, 0);
  assert.equal(specificationMetrics(s, "open", "p").misleadingGreen, 1);
  const covered = state(behavior({ tests: [
    ...suite({ stability: 80 }), ...suite({ id: "duplicate", stability: 50 }),
  ] }), behavior({ id: "cancel", expected: "unchanged", tests: suite({ reaches: false }) }));
  assert.deepEqual(specificationMetrics(covered, "open", "p").testing,
    { tests: 3, coveredBehaviors: 1, behaviorCoverage: 50, stability: 40, stabilityDebt: 60 });
  assert.deepEqual(publicSpecification(covered).behaviors[0].tests.map(t => t.behaviorCoverage), [50, 50]);
  assert.deepEqual(publicSpecification(state(behavior())).testing,
    { tests: 0, coveredBehaviors: 0, behaviorCoverage: 0, stability: null, stabilityDebt: null });
});

test("flaky red evidence cannot satisfy test-first or invent code findings when delivered from Actions", () => {
  const s = state(behavior({ specified: "inside", implementation: "inside", tests: suite({ stability: 0 }) }));
  work(s, "checkBehavior");
  assert.equal(s.evidence[0].results[0].flaky, true);
  assert.match(specificationBlocker(s, "code", "mona", "test-first"), /relevant failing assertion/);
  const model = C.normalize(data([], ci)), run = { ...workflowCI(model, "pull_request"), serial: 1, attempt: 0 };
  assert.equal(runSpecificationActions(s, run, s.head, 2), "flake");
  const recipient = state(behavior({ specified: "inside", implementation: "inside", tests: suite({ stability: 0 }) }));
  receiveSpecificationEvidence(recipient, s.evidence.filter(e => e.source === "ci"));
  assert.equal(openFindings(recipient).length, 0);
  work(s, "explore");
  assert.deepEqual(openFindings(s).map(f => f.artifact), ["tests"]);
  const history = copy(s.evidence);
  repairSpecification(s, "tests", "ducky", 60);
  assert.equal(s.behaviors[0].tests[0].stability, 100);
  assert.equal(checkSpecification(s, "local", s.head, 3), false);
  assert.deepEqual(s.evidence.slice(0, -1), history);
  validateSpecification(s);
  validateSpecification(recipient);
});

test("Actions flakes skip dependent tests, preserve independent jobs and do not resample imported successes", () => {
  const s = state(behavior({ implementation: "inside", tests: suite({ stability: 0 }) }));
  const model = C.normalize(data([], [
    { id: "dependent", workflow: { on: ["push"], jobs: [{ id: "test" }, { id: "e2e", needs: ["test"] }] } },
    { id: "independent", workflow: { on: ["push"], jobs: ["test"] } },
  ]));
  const run = { ...workflowCI(model, "push"), serial: 1, attempt: 0 };
  assert.equal(runSpecificationActions(s, run, s.head, 1), "flake");
  assert.deepEqual(s.evidence.map(e => [e.actions.workflow, e.actions.job]),
    [["dependent", "test"], ["independent", "test"]]);
  assert.equal(runSpecificationActions(s, workflowCI(model, "push"), s.head, 2), null);
  assert.ok(s.evidence.slice(2).every(e => e.actions.imported && e.results.every(r => r.pass && !r.flaky)));
  validateSpecification(s);
});

test("scenario and persisted artifact validators reject malformed or future evidence", () => {
  for (const b of [behavior({ expected: "" }), behavior({ question: 1 }), behavior({ tests: suite({ reaches: 1 }) })])
    assert.throws(() => fixture(b));
  assert.throws(() => fixture(behavior(), behavior()), /Duplicate/);
  const s = state(behavior({ tests: suite() }));
  checkSpecification(s, "ci", "h", 1);
  for (const corrupt of [
    v => { v.evidence[0].cut = "[0,0,9,0]"; },
    v => { v.reference[0].id = "other"; },
    v => { v.seconds.clarify = -1; },
    v => { v.findings[0].artifact = "all"; },
    v => { v.evidence[0].reference = "hidden"; },
    v => { delete v.behaviors[0].tests[0].stability; },
    v => { v.evidence[0].results[0].flaky = "yes"; },
    v => { v.evidence[0].results[0].flaky = true; v.evidence[0].results[0].pass = true; },
  ]) {
    const saved = copy(s);
    corrupt(saved);
    assert.throws(() => validateSpecification(saved));
  }
  for (const stability of [-1, 101, 0.5, null, "80"])
    assert.throws(() => fixture(behavior({ tests: suite({ stability }) })), /stability/);
  assert.deepEqual(settings().specifications, []);
});

const scenario = (behaviors, extra = {}) => ({ step: 1 / 72, seed: "spec-driven", simulation: {
  setupMinutes: 0, manualMinutes: 0, meetings: [], focusMinutes: 1, flakePercent: 0, conflictPercent: 0,
  requiredReviewers: 1, repair: { defectDensity: 0 },
  developers: { mona: { skills: { ui: 100 } }, ducky: { skills: { ui: 100 } } },
  specifications: fixture(...behaviors), ...extra,
} });
const data = (pulls = [], runs = []) => ({ ...C.emptyCity("sample/spec-driven"),
  people: [{ id: "mona", avatar: "mona", script: "idle" }, { id: "ducky", avatar: "ducky", script: "idle" }],
  issues: [{ id: "feature", number: 1, title: "Keep the paddle inside", work: { regions: ["edge"] } }], pulls, runs });
const ticks = (w, n = 1) => { for (let i = 0; i < n; i++) w.step(); };
const rule = (action, kind = "issue", options = {}, priority = 10) => ({ version: 1, id: `spec.${action}.${kind}.${options.artifact ?? "default"}`,
  contributes: [
    { id: "targets", point: "simulation.queries", query: { kind, state: "open" } },
    { id: "work", point: "simulation.rules", rule: {
      action: { id: action, targets: "targets", ...options }, priority, cooldownMinutes: 0,
      model: { version: 1, preferenceOffset: [[0, 50], [1, 50]], startDelayMinutes: [[0, 50], [1, 50]], workMinutes: [[1, 50], [2, 50]] },
    } },
  ] });
const enable = (w, action, kind = "issue", options = {}, owner = "mona", priority = 10) =>
  w.playbooks.enable(rule(action, kind, options, priority), [owner]);
function until(w, predicate, limit = 3000) {
  for (let i = 0; i < limit; i++) {
    if (predicate()) return;
    w.step();
  }
  assert.fail(`Timed out: ${JSON.stringify(w.playbooks.status("mona"))}`);
}
const ci = [{ id: "ci", workflow: { on: ["pull_request"], jobs: ["build", "test"] } }];

test("an entire test-first town preserves artifacts through delegation, CI, repair and merge", async () => {
  const options = scenario([behavior({ question: true }), behavior({ id: "cancel", expected: "unchanged" })]);
  const w = C.createWorld(data([], ci), options);
  enable(w, "delegate", "issue", { development: "test-first" }, "mona", 50);
  w.step();
  assert.match(w.playbooks.status("mona").reason, /Specification/);
  for (const action of ["specify", "clarify", "writeTests", "checkBehavior"]) enable(w, action);
  enable(w, "repair", "pull");
  enable(w, "review", "pull", {}, "ducky");
  until(w, () => w.model.entities.some(e => e.kind === "pull" && e.state === "merged"));
  const rows = w.playbooks.specifications(true).filter(r => r.state === "merged");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].fulfilled, 2);
  assert.ok(rows[0].specify > 0 && rows[0].checkBehavior > 0 && rows[0].clarify > 0 && rows[0].code > 0);
  const result = w.playbooks.specifications().find(r => r.state === "merged").specification;
  assert.ok(result.evidence.some(e => e.source === "local" && e.results.some(r => !r.pass)));
  assert.ok(result.evidence.some(e => e.source === "ci" && e.results.every(r => r.pass)));
  assert.equal("reference" in result, false);
  assert.equal(w.playbooks.snapshot().error, null);
  const repository = await w.gitRepository();
  const [merge] = await repository.log();
  assert.deepEqual(merge.parents, [repository.revisions.base, repository.branches["work/feature"]]);
  const snapshot = JSON.parse(await repository.read("specifications/feature.json"));
  assert.deepEqual(snapshot.behaviors, result.behaviors.map(b => ({ ...b,
    tests: b.tests.map(({ behaviorCoverage, stabilityDebt, ...test }) => test) })));
  assert.equal("reference" in snapshot || "evidence" in snapshot, false);
  const restored = C.createWorld(C.toState(w.model), options, { playbookState: copy(w.playbooks.save()) });
  assert.deepEqual((await restored.gitRepository()).revisions, repository.revisions);
});

test("Git keeps successive publications distinct, excluding local work and unpublished intent", async () => {
  const options = scenario([behavior({ expected: "private-study-intent", assumed: "inside", specified: "inside" })]);
  const w = C.createWorld(data(), options);
  enable(w, "writeTests");
  until(w, () => w.playbooks.inspect("feature").specification.dirty);
  const before = w.gitRepository();
  enable(w, "commitPush");
  until(w, () => w.playbooks.git().length === 1);
  const first = w.playbooks.git()[0];
  const pushed = w.gitRepository();
  enable(w, "code");
  until(w, () => w.playbooks.git()[0].head !== first.head);
  const latest = await w.gitRepository();
  assert.deepEqual(await (await before).files(), []);
  assert.equal((await pushed).branches[first.branch], latest.revisions[first.head]);
  const [second, previous] = await latest.log(first.branch);
  assert.deepEqual(second.parents, [previous.oid]);
  assert.equal(previous.oid, latest.revisions[first.head]);
  const path = "specifications/feature.json";
  const old = await latest.read(path, previous.oid);
  assert.doesNotMatch(old, /private-study-intent/);
  assert.equal(JSON.parse(old).behaviors[0].implementation, null);
  assert.equal(JSON.parse(await latest.read(path, second.id)).behaviors[0].implementation, "inside");
  const saved = copy(w.playbooks.save());
  saved.gitHistory.at(-1).parents = [second.id];
  assert.throws(() => C.createWorld(C.toState(w.model), options, { playbookState: saved }), /Invalid saved Git push/);
});

test("misleading green CI requires explicit exploration and separate spec/test/code repairs", () => {
  const options = scenario([behavior({ assumed: "outside", specified: "outside", implementation: "outside",
    tests: suite({ expected: "outside" }) })]);
  const pull = { id: "p", closes: "feature", checks: "success", author: "copilot", work: { head: "h", regions: ["edge"] } };
  const w = C.createWorld(data([pull], ci), options);
  enable(w, "explore", "pull", {}, "mona");
  until(w, () => w.playbooks.inspect("p").specification.findings.length === 3);
  assert.equal(w.model.byId.get("p").checks, "success", "exploration is not a test failure");
  assert.equal(w.model.byId.get("p").review, "changes");
  for (const artifact of ["spec", "tests", "code"]) {
    const book = rule("repair", "pull", { artifact });
    w.playbooks.enable(book, ["mona"]);
    until(w, () => !w.playbooks.inspect("p").specification.findings.some(f => f.artifact === artifact && !f.resolved && !f.withdrawn));
    w.playbooks.disable(book.id);
  }
  enable(w, "review", "pull", {}, "ducky");
  until(w, () => w.model.byId.get("p").state === "merged");
  assert.equal(w.playbooks.specifications(true).find(r => r.id === "p").fulfilled, 1);
});

test("artifact evidence, costs, claims and sampled behavior survive mid-task save and reload", () => {
  const options = scenario([behavior({ specified: "inside", tests: suite() })]);
  let w = C.createWorld(data([], ci), options);
  enable(w, "checkBehavior");
  enable(w, "code", "issue", { development: "test-first" });
  until(w, () => w.playbooks.currentWork("mona")?.phase === "edit");
  const saved = copy(w.playbooks.save());
  const resumed = C.createWorld(C.toState(w.model), options, { lots: C.lotsOf(w.plan), playbookState: saved });
  for (let i = 0; i < 250; i++) { w.step(); resumed.step(); }
  assert.deepEqual(resumed.playbooks.save(), w.playbooks.save());
  assert.deepEqual(resumed.playbooks.specifications(true), w.playbooks.specifications(true));
  const bad = copy(saved);
  bad.jobs[0][1].specification.codeRevision = -1;
  assert.throws(() => C.createWorld(C.toState(C.createWorld(data([], ci), options).model), options, { playbookState: bad }));
});

test("requirement changes invalidate relevance without changing GitHub checks or granting repairs", () => {
  const options = scenario([behavior({ specified: "inside", implementation: "inside", tests: suite() })]);
  const w = C.createWorld(data([{ id: "p", closes: "feature", checks: "success", author: "copilot", work: { head: "h" } }], ci), options);
  enable(w, "review", "pull", {}, "ducky");
  w.step();
  assert.ok(w.playbooks.inspect("p").specification.evidence.some(e => e.current));
  assert.equal(w.playbooks.changeRequirement("p", "edge", "centered"), true);
  assert.equal(w.model.byId.get("p").checks, "success");
  const s = w.playbooks.inspect("p").specification;
  assert.equal(s.behaviors[0].specified, "inside");
  assert.equal(s.behaviors[0].implementation, "inside");
  assert.ok(s.evidence.every(e => !e.current));
  assert.equal(s.behaviors[0].question, true);
  assert.equal(s.findings.length, 0);
  assert.equal(w.playbooks.changeRequirement("p", "edge", "centered"), false);
});

test("artifact work and implementation cannot reserve the same target in one decision round", () => {
  const w = C.createWorld(data(), scenario([behavior()]));
  enable(w, "specify");
  enable(w, "code", "issue", {}, "ducky");
  ticks(w);
  const jobs = w.playbooks.save().jobs.map(([, j]) => j).filter(j => j.target === "feature");
  assert.equal(jobs.length, 1);
});

test("Actions evidence follows event and branch filters and skips dependent jobs, not independent workflows", () => {
  const model = C.normalize(data([], [
    { id: "pr", workflow: { on: ["pull_request"], jobs: ["test"] } },
    { id: "dependent", workflow: { on: ["push"], branches: { push: ["work/**"] },
      jobs: [{ id: "build" }, { id: "test", needs: ["build"] }] } },
    { id: "independent", workflow: { on: ["push"], jobs: [{ id: "test" }, { id: "e2e", needs: ["test"] }] } },
    { id: "main", workflow: { on: ["push"], branches: { push: ["main"] }, jobs: ["test"] } },
  ]));
  const s = state(behavior({ implementation: "outside", tests: suite() }));
  assert.equal(runSpecificationActions(s, workflowCI(model, "push", "work/feature"), s.head, 1, "opened",
    [{ path: "ui:edge", build: false, test: true, use: true }]), "test");
  assert.deepEqual(s.evidence.map(e => [e.actions.event, e.actions.workflow, e.actions.job, e.actions.step]),
    [["push", "independent", "test", "test"]]);
  assert.equal(s.evidence[0].actions.imported, true);
  validateSpecification(s);
  assert.deepEqual(workflowCI(model, "push", "main").workflows.map(w => w.id), ["independent", "main"]);
  const yaml = C.toYaml(model.byId.get("dependent"));
  assert.match(yaml, /branches: \["work\/\*\*"\]/);
  assert.throws(() => C.defineActions({ on: ["push"], branches: { push: ["!main"] } }), /branches/);
});

test("local artifact edits and local tests never trigger Actions until commit & push", () => {
  const w = C.createWorld(data([], [{ id: "ci", workflow: { on: ["push"], jobs: ["test"] } }]),
    scenario([behavior({ specified: "inside", implementation: "inside" })]));
  enable(w, "writeTests");
  enable(w, "checkBehavior");
  until(w, () => w.playbooks.inspect("feature").specification.evidence.length > 0);
  const local = w.playbooks.inspect("feature").specification;
  assert.equal(local.dirty, true);
  assert.deepEqual(local.evidence.map(e => e.source), ["local"]);
  assert.deepEqual(w.playbooks.git(), []);
  enable(w, "commitPush");
  until(w, () => w.playbooks.git()[0]?.checks === "success");
  const branch = w.playbooks.git()[0];
  assert.equal(branch.branch, "work/feature");
  assert.equal(branch.dirty, false);
  assert.equal(w.model.entities.some(e => e.kind === "pull"), false);
  const evidence = w.playbooks.inspect("feature").specification.evidence;
  assert.equal(evidence[0].current, false);
  assert.equal(evidence.at(-1).actions.event, "push");
  assert.ok(evidence.at(-1).actions.run > 0);
  assert.equal(evidence.at(-1).actions.imported, false);
  const count = w.playbooks.snapshot().runners.branch.requested;
  ticks(w, 200);
  assert.equal(w.playbooks.snapshot().runners.branch.requested, count, "a clean tree is not pushed repeatedly");
});

test("coding publishes one atomic commit & push before opening a PR and runs both subscribed events", () => {
  const w = C.createWorld(data([], [{ id: "ci", workflow: { on: ["push", "pull_request"], jobs: ["test"] } }]),
    scenario([behavior({ specified: "inside", tests: suite() })], { requiredReviewers: 2 }));
  const commits = [];
  w.on("git:commit-push", e => commits.push(e));
  enable(w, "code");
  until(w, () => w.playbooks.currentWork("mona")?.phase === "commitPush");
  assert.deepEqual(w.playbooks.git(), []);
  assert.equal(w.model.entities.some(e => e.kind === "pull"), false);
  until(w, () => w.model.entities.some(e => e.kind === "pull"));
  ticks(w);
  const pull = w.model.entities.find(e => e.kind === "pull");
  assert.equal(commits.length, 1);
  assert.equal(pull.work.head, commits[0].head);
  assert.equal(pull.branch, commits[0].branch);
  until(w, () => w.playbooks.inspect(pull.id).specification.evidence.some(e => e.actions?.event === "push") &&
    w.playbooks.inspect(pull.id).specification.evidence.some(e => e.actions?.event === "pull_request"));
  const evidence = w.playbooks.inspect(pull.id).specification.evidence.filter(e => e.source === "ci");
  assert.deepEqual(new Set(evidence.map(e => e.actions.event)), new Set(["push", "pull_request"]));
  assert.ok(evidence.every(e => e.head === pull.work.head && e.actions.workflow === "ci"));
  assert.equal(evidence.find(e => e.actions.event === "pull_request").actions.activity, "opened");
});

test("PR artifact edits stay local until pushed, then invalidate approvals and trigger synchronize", () => {
  const w = C.createWorld(data([{ id: "p", closes: "feature", checks: "success",
    work: { head: "h" } }], [{ id: "ci", workflow: { on: ["push", "pull_request"], jobs: ["test"] } }]),
  scenario([behavior({ implementation: "inside" })], { requiredReviewers: 2 }));
  enable(w, "specify", "pull");
  until(w, () => w.playbooks.inspect("p").workingSpecification?.dirty);
  const before = w.playbooks.inspect("p");
  assert.equal(before.head, "h");
  assert.equal(before.specification.behaviors[0].specified, null);
  assert.equal(before.workingSpecification.behaviors[0].specified, "inside");
  assert.deepEqual(w.playbooks.git(), []);
  enable(w, "writeTests", "pull");
  until(w, () => w.playbooks.inspect("p").workingSpecification.behaviors[0].tests.length === 1);
  enable(w, "commitPush", "pull");
  until(w, () => w.playbooks.inspect("p").head !== "h");
  const pushed = w.playbooks.inspect("p");
  assert.equal(pushed.workingSpecification, null);
  assert.equal(pushed.specification.dirty, false);
  assert.deepEqual(pushed.votes, []);
  until(w, () => w.playbooks.inspect("p").specification.evidence.some(e => e.actions?.activity === "synchronize"));
  assert.equal(w.playbooks.snapshot().error, null);
});

test("NPC stability work repays test risk locally, survives reload and requires push for Actions", () => {
  const input = data([{ id: "p", closes: "feature", checks: "success", work: { head: "h" } }],
    [{ id: "ci", workflow: { on: ["push", "pull_request"], jobs: ["test"] } }]);
  const options = scenario([
    behavior({ specified: "inside", implementation: "outside", tests: suite({ stability: 99 }) }),
    behavior({ id: "mock", specified: "inside", implementation: "outside", tests: suite({ reaches: false }) }),
  ], { requiredReviewers: 2 });
  const w = C.createWorld(input, options);
  enable(w, "stabilizeTests", "pull");
  until(w, () => w.playbooks.inspect("p").workingSpecification?.testing.stability === 100);
  const local = w.playbooks.inspect("p");
  assert.equal(local.head, "h");
  assert.equal(local.specification.testing.stability, 99);
  assert.equal(local.workingSpecification.testing.stabilityDebt, 0);
  assert.equal(local.workingSpecification.testing.behaviorCoverage, 50);
  assert.ok(local.workingSpecification.seconds.stabilizeTests > 0);
  assert.equal(w.playbooks.snapshot().runners.pr.requested, 0);
  const resumed = C.createWorld(C.toState(w.model), options,
    { lots: C.lotsOf(w.plan), playbookState: copy(w.playbooks.save()) });
  assert.deepEqual(resumed.playbooks.inspect("p").workingSpecification, local.workingSpecification);
  for (const world of [w, resumed]) {
    enable(world, "commitPush", "pull");
    until(world, () => world.playbooks.inspect("p").head !== "h" &&
      world.playbooks.inspect("p").specification.evidence.some(e => e.actions?.activity === "synchronize"));
    const pushed = world.playbooks.inspect("p");
    assert.equal(pushed.workingSpecification, null);
    assert.equal(pushed.specification.testing.stability, 100);
    assert.equal(pushed.specification.behaviors[0].implementation, "outside");
    assert.equal(pushed.specification.behaviors[1].tests[0].reaches, false);
    assert.ok(pushed.specification.evidence.some(e => e.actions?.activity === "synchronize" &&
      e.results.some(r => !r.pass && !r.flaky)), "stabilization must not fix or hide the product defect");
  }
});

test("unsuccessful NPC stabilization costs work without creating unpublished edits or Actions", () => {
  const w = C.createWorld(data([{ id: "p", closes: "feature", checks: "success", work: { head: "h" } }]),
    scenario([behavior({ specified: "inside", implementation: "inside", tests: suite({ stability: 95 }) })],
      { developers: { mona: { skills: { ui: 0 } } } }));
  enable(w, "stabilizeTests", "pull");
  until(w, () => w.playbooks.inspect("p").specification.seconds.stabilizeTests > 0);
  const p = w.playbooks.inspect("p");
  assert.equal(p.head, "h");
  assert.equal(p.workingSpecification, null);
  assert.equal(p.specification.dirty, false);
  assert.equal(p.specification.testing.stability, 95);
  assert.equal(w.playbooks.snapshot().runners.pr.requested, 0);
  assert.deepEqual(w.playbooks.git(), []);
});

test("ready_for_review runs only on the explicit draft-to-ready transition, not on edit or push", () => {
  const w = C.createWorld(data([{ id: "p", state: "draft", closes: "feature", work: { head: "h" } }],
    [{ id: "ready", workflow: { on: ["ready_for_review"], jobs: ["test"] } }]),
  scenario([behavior({ specified: "inside", implementation: "inside", tests: suite() })]));
  const ready = rule("ready", "pull");
  ready.contributes[0].query.state = "draft";
  w.playbooks.enable(ready, ["mona"]);
  assert.equal(w.playbooks.inspect("p").specification.evidence.length, 0);
  until(w, () => w.model.byId.get("p").state === "open");
  until(w, () => w.playbooks.inspect("p").specification.evidence.some(e => e.actions?.activity === "ready_for_review"));
  const evidence = w.playbooks.inspect("p").specification.evidence;
  assert.equal(evidence.length, 1);
  assert.equal(evidence[0].actions.event, "pull_request");
  assert.equal(evidence[0].actions.workflow, "ready");
  const count = w.playbooks.snapshot().runners.pr.requested;
  ticks(w, 100);
  assert.equal(w.playbooks.snapshot().runners.pr.requested, count);
});

test("post-merge push checks the merged tree independently, persists and never repairs a red result", () => {
  const input = data([{ id: "p", closes: "feature", checks: "success", requireCI: false, work: { head: "pr-head" } }],
    [{ id: "main", workflow: { on: ["push"], branches: { push: ["main"] }, jobs: ["test"] } }]);
  const options = scenario([behavior({ specified: "inside", implementation: "outside", tests: suite() })]);
  const w = C.createWorld(input, options);
  enable(w, "review", "pull", {}, "ducky");
  until(w, () => w.model.byId.get("p").state === "merged");
  const saved = copy(w.playbooks.save());
  const resumed = C.createWorld(C.toState(w.model), options, { lots: C.lotsOf(w.plan), playbookState: saved });
  assert.equal(JSON.stringify(w.playbooks.snapshot().mainCI).includes('"reference"'), false);
  for (const world of [w, resumed]) {
    until(world, () => world.playbooks.snapshot().mainCI === null);
    const main = world.playbooks.specifications().find(r => r.state === "main").specification;
    assert.notEqual(main.head, "pr-head");
    assert.equal(main.evidence.at(-1).actions.event, "push");
    assert.equal(main.evidence.at(-1).current, true);
    assert.equal(main.evidence.at(-1).results[0].pass, false);
    assert.equal(world.model.byId.get(C.HALL).state, "failure");
    ticks(world, 100);
    assert.equal(world.model.byId.get(C.HALL).state, "failure");
    assert.equal(world.playbooks.snapshot().stats.mainFindingRuns, 1);
  }
  assert.deepEqual(resumed.playbooks.specifications(), w.playbooks.specifications());
  assert.deepEqual(resumed.playbooks.snapshot().stats, w.playbooks.snapshot().stats);
});

test("ready_for_review executes on an already-red draft and cannot erase the prior failure", () => {
  const options = scenario([behavior({ specified: "inside", implementation: "inside", tests: suite() })]);
  const w = C.createWorld(data([{ id: "p", state: "draft", closes: "feature", checks: "failure", work: { head: "h" } }],
    [{ id: "ready", workflow: { on: ["ready_for_review"], jobs: ["test"] } }]), options);
  const book = rule("ready", "pull");
  book.contributes[0].query.state = "draft";
  w.playbooks.enable(book, ["mona"]);
  until(w, () => w.model.byId.get("p").state === "open");
  ticks(w);
  const saved = copy(w.playbooks.save());
  const resumed = C.createWorld(C.toState(w.model), options, { lots: C.lotsOf(w.plan), playbookState: saved });
  for (const world of [w, resumed]) {
    until(world, () => world.playbooks.inspect("p").specification.evidence.some(e => e.actions?.activity === "ready_for_review"));
    assert.equal(world.model.byId.get("p").checks, "failure");
    assert.equal(world.playbooks.inspect("p").specification.evidence.at(-1).results[0].pass, true);
    assert.equal(world.playbooks.snapshot().runners.pr.completed, 1);
  }
});

test("merge_group test assertions gate the candidate tree without leaking intended outcomes", () => {
  const w = C.createWorld(data([{ id: "p", closes: "feature", checks: "success", requireCI: false, work: { head: "h" } }],
    [{ id: "queue", workflow: { on: ["merge_group"], jobs: ["test"] } }]),
  scenario([behavior({ specified: "inside", implementation: "outside", tests: suite() })],
    { mergeQueue: { autoEnter: true }, explain: true }));
  enable(w, "review", "pull", {}, "ducky");
  until(w, () => w.playbooks.snapshot().integration.groups.length > 0);
  assert.equal(JSON.stringify(w.playbooks.snapshot().integration).includes('"reference"'), false);
  until(w, () => w.playbooks.snapshot().stats.groupFindingRuns === 1);
  assert.equal(w.model.byId.get("p").state, "open");
  assert.equal(w.playbooks.snapshot().integration.stats.evictions.failure, 1);
});

test("queued branch and PR Actions retain independent heads and runner ownership across reload", () => {
  const options = scenario([behavior({ specified: "inside", tests: suite() })], { runnerSlots: 1, buildMinutes: 10 });
  const w = C.createWorld(data([], [{ id: "ci", workflow: { on: ["push", "pull_request"], jobs: ["test"] } }]), options);
  enable(w, "code");
  until(w, () => w.model.entities.some(e => e.kind === "pull"));
  const saved = copy(w.playbooks.save());
  assert.equal(saved.branchRuns.length, 1);
  assert.equal(saved.items.some(([, p]) => p.ci?.start == null && p.ci), true);
  const resumed = C.createWorld(C.toState(w.model), options, { lots: C.lotsOf(w.plan), playbookState: saved });
  const pull = w.model.entities.find(e => e.kind === "pull").id;
  for (let i = 0; i < 80; i++) { w.step(); resumed.step(); }
  assert.deepEqual(resumed.playbooks.inspect(pull).specification, w.playbooks.inspect(pull).specification);
  assert.deepEqual(resumed.playbooks.snapshot().runners, w.playbooks.snapshot().runners);
  const invalid = copy(saved);
  invalid.branchRuns[0][1].workflows[0].jobs[0].steps = ["lint"];
  assert.throws(() => C.createWorld(C.toState(w.model), options, { playbookState: invalid }), /Actions coverage/);
});

test("a flaky readiness run survives reload and an explicit investigation can rerun it", () => {
  const options = scenario([behavior({ specified: "inside", implementation: "inside", tests: suite({ stability: 50 }) })]);
  options.seed = "test-stability-ready-9";
  const w = C.createWorld(data([{ id: "p", state: "draft", closes: "feature", checks: "success", work: { head: "h" } }],
    [{ id: "ready", workflow: { on: ["ready_for_review"], jobs: ["test"] } }]), options);
  const ready = rule("ready", "pull");
  ready.contributes[0].query.state = "draft";
  w.playbooks.enable(ready, ["mona"]);
  until(w, () => w.playbooks.snapshot().runners.pr.completed === 1);
  assert.equal(w.model.byId.get("p").checks, "failure");
  const saved = copy(w.playbooks.save());
  const resumed = C.createWorld(C.toState(w.model), options, { lots: C.lotsOf(w.plan), playbookState: saved });
  const investigate = rule("investigate", "pull");
  investigate.contributes.at(-1).rule.model.outcome = [["rerun", 99], ["blocked", 1]];
  resumed.playbooks.enable(investigate, ["ducky"]);
  until(resumed, () => resumed.playbooks.snapshot().runners.pr.requested === 2);
  const during = copy(resumed.playbooks.save());
  const rerun = during.items.find(([id]) => id === "p")[1];
  assert.equal(rerun.readyRun.attempt, 1);
  assert.equal(rerun.ci, undefined);
  const restored = C.createWorld(C.toState(resumed.model), options,
    { lots: C.lotsOf(resumed.plan), playbookState: during });
  until(restored, () => restored.playbooks.snapshot().runners.pr.completed === 2);
  assert.equal(restored.model.byId.get("p").checks, "success");
});

test("overlapping opening and readiness flakes survive reload and can both be explicitly rerun", () => {
  const options = scenario([behavior({ specified: "inside", implementation: "inside", tests: suite({ stability: 50 }) })],
    { buildMinutes: 120 });
  options.seed = "test-stability-overlap-7";
  const w = C.createWorld(data([{ id: "p", state: "draft", closes: "feature", work: { head: "h" } }],
    [{ id: "ci", workflow: { on: ["pull_request", "ready_for_review"], jobs: ["test"] } }]), options);
  const ready = rule("ready", "pull");
  ready.contributes[0].query.state = "draft";
  w.playbooks.enable(ready, ["mona"]);
  until(w, () => {
    const p = w.playbooks.save().items.find(([id]) => id === "p")[1];
    return p.failedRun && p.readyRun;
  });
  const resumed = C.createWorld(C.toState(w.model), options,
    { lots: C.lotsOf(w.plan), playbookState: copy(w.playbooks.save()) });
  until(resumed, () => resumed.playbooks.snapshot().runners.pr.completed === 2);
  assert.equal(resumed.model.byId.get("p").checks, "failure");
  const failed = C.createWorld(C.toState(resumed.model), options,
    { lots: C.lotsOf(resumed.plan), playbookState: copy(resumed.playbooks.save()) });
  const investigate = rule("investigate", "pull");
  investigate.contributes.at(-1).rule.model.outcome = [["rerun", 99], ["blocked", 1]];
  failed.playbooks.enable(investigate, ["ducky"]);
  until(failed, () => failed.playbooks.snapshot().runners.pr.completed === 4);
  assert.equal(failed.model.byId.get("p").checks, "success");
  assert.equal(failed.playbooks.snapshot().stats.retries, 2);
});

test("artifact publication and repairs select synchronize workflows using the PR base branch", () => {
  for (const action of ["commitPush", "repair"]) for (const base of ["main", "release"]) {
    const w = C.createWorld(data([{ id: "p", base: "release", closes: "feature", checks: "success",
      work: { head: "h" } }], [{ id: "ci", workflow: {
      on: ["pull_request"], branches: { pull_request: [base] }, jobs: ["test"],
    } }]), scenario([behavior({ specified: "inside", implementation: action === "repair" ? "outside" : "inside",
      ...(action === "repair" && { tests: suite() }) })], { requiredReviewers: 2 }));
    if (action === "commitPush") {
      enable(w, "writeTests", "pull");
      until(w, () => w.playbooks.inspect("p").workingSpecification?.dirty);
    } else {
      enable(w, "explore", "pull");
      until(w, () => w.playbooks.inspect("p").specification.findings.some(f => f.artifact === "code"));
      w.playbooks.disable(rule("explore", "pull").id);
    }
    enable(w, action, "pull");
    until(w, () => w.playbooks.inspect("p").head !== "h");
    const saved = w.playbooks.save().items.find(([id]) => id === "p")[1];
    assert.equal(!!saved.ci, base === "release", `${action}: ${base} workflow on a release-targeted PR`);
    if (saved.ci) assert.equal(saved.ci.activity, "synchronize");
  }
});

test("stable assertions stay deterministic across push, opening, readiness, merge-group and main checks", () => {
  const w = C.createWorld(data([], [{ id: "ci", workflow: {
    on: ["push", "pull_request", "ready_for_review", "merge_group"], jobs: ["test"],
  } }]), scenario([behavior({ specified: "inside", tests: suite({ stability: 100 }) })],
    { flakePercent: 99, mergeQueue: { autoEnter: true } }));
  enable(w, "code", "issue", { draft: true });
  until(w, () => w.model.entities.some(e => e.kind === "pull"));
  const pull = w.model.entities.find(e => e.kind === "pull").id;
  const ready = rule("ready", "pull");
  ready.contributes[0].query.state = "draft";
  w.playbooks.enable(ready, ["mona"]);
  until(w, () => w.playbooks.snapshot().runners.pr.completed === 2);
  enable(w, "review", "pull", {}, "ducky");
  until(w, () => w.model.byId.get(pull).state === "merged" && w.playbooks.snapshot().stats.mainTests === 1);
  const snapshot = w.playbooks.snapshot();
  for (const kind of ["branch", "pr", "group", "main"]) assert.equal(snapshot.stats[`${kind}Flakes`], 0);
  assert.equal(snapshot.runners.branch.completed, 1);
  assert.equal(snapshot.runners.pr.completed, 2);
  assert.equal(snapshot.runners.group.completed, 1);
  assert.equal(w.playbooks.specifications().find(row => row.state === "main").specification.testing.stability, 100);
});

test("per-test flakes fail branch, merge-group and main Actions without claiming product defects", () => {
  for (const event of ["push", "merge_group", "main"]) {
    const options = scenario([behavior({ specified: "inside", implementation: "inside", tests: suite({ stability: 0 }) })],
      { ...(event === "merge_group" && { mergeQueue: { autoEnter: true } }) });
    const input = event === "push" ? data([], [{ id: "ci", workflow: { on: ["push"], jobs: ["test"] } }]) :
      data([{ id: "p", closes: "feature", checks: "success", requireCI: false, work: { head: "h" } }],
        [{ id: "ci", workflow: { on: [event === "main" ? "push" : event],
          ...(event === "main" && { branches: { push: ["main"] } }), jobs: ["test"] } }]);
    const w = C.createWorld(input, options);
    enable(w, event === "push" ? "code" : "review", event === "push" ? "issue" : "pull",
      {}, event === "push" ? "mona" : "ducky");
    const kind = event === "push" ? "branch" : event === "merge_group" ? "group" : "main";
    until(w, () => w.playbooks.snapshot().stats[`${kind}Flakes`] === 1);
    assert.equal(w.playbooks.snapshot().stats[`${kind}FindingRuns`], 0);
    assert.ok(w.playbooks.specifications().every(row => row.specification.findings.length === 0));
    assert.equal(w.playbooks.snapshot().runners[kind === "main" ? "push" : kind].failed, 1);
    if (event === "main") assert.equal(w.model.byId.get(C.HALL).state, "failure");
    const saved = copy(w.playbooks.save());
    const resumed = C.createWorld(C.toState(w.model), options, { lots: C.lotsOf(w.plan), playbookState: saved });
    assert.deepEqual(resumed.playbooks.snapshot().stats, w.playbooks.snapshot().stats);
  }
});
