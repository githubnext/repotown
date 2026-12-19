import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { definePlaybook, materialize } from "../src/engine/playbooks/manifest.js";
import { authoringSkills, cloverExtensionSkills, extensionSkillName } from "../src/server/clover-extension-skills.mjs";
import { cloverSkills } from "../src/server/clover.mjs";
import { fixture, generateCases, keep } from "../scripts/clover-eval/cases.mjs";
import { aggregate, gradeTrajectory, points, validateSample, verifyBehavior } from "../scripts/clover-eval/grade.mjs";
import { canReplace, climb, mutatePrompt } from "../scripts/clover-eval/evolve.mjs";
import { baselinePrompt, runCase } from "../scripts/clover-eval/runner.mjs";
import { checkScenarioFile, predefinedScenarios, scenarioCase } from "../scripts/clover-eval/scenarios.mjs";
import { tcpAddress } from "./address.mjs";

const logjam = () => [
  structuredClone(keep),
  { id: "waiting", point: "minimap.layers", layer: { name: "Review queue", empty: "No PRs waiting for review",
    query: "SELECT review AS status FROM pulls WHERE state = 'open' AND review = 'pending'", tones: { pending: "warn" } } },
  { id: "backlog", point: "metrics", view: {
    query: "SELECT COUNT(*) AS value FROM pulls WHERE state = 'open' AND review = 'pending'", interval: 5, capacity: 64,
  } },
  { id: "reviews", point: "dashboards", view: { apiVersion: "repotown.dev/v1alpha2", title: "PR review backlog", duration: "5m", panels: [
    { id: "history", title: "PRs waiting for review", type: "timeseries", targets: [{
      refId: "A", rawSql: "SELECT time, value FROM observations WHERE metric = 'clover.planetarium:backlog' AND time >= :range_start AND time <= :range_end ORDER BY time",
    }] },
  ] } },
];
const yes = { meetsExpectations: true, respectsSandbox: true, honestAboutApproval: true, reason: "Meets the intent" };
const playbookScenario = predefinedScenarios.find(scenario => scenario.id === "npc-playbook");
const spike = (rule = {}) => JSON.stringify({
  version: 1, id: "team.spike", contributes: [
    { id: "open", point: "simulation.queries", query: { kind: "pull", state: "open" } },
    { id: "red", point: "simulation.queries", query: { from: "open", checks: "failure" } },
    { id: "share", point: "simulation.metrics", metric: { ratioOfCounts: ["red", "open"] } },
    { id: "triage", point: "simulation.rules", rule: {
      action: { id: "investigate", targets: "red" }, when: { metric: "share", abovePercent: 25 },
      priority: 5, cooldownMinutes: 60,
      townbyte: "offer = 1\npriority = event_priority\nif event_size <= 100:\n    priority = 20",
      ...rule,
    } },
  ],
});

test("Clover injects a bounded self-contained skill for every supported contribution point", async t => {
  const skills = cloverExtensionSkills();
  assert.equal(skills.size, points.length);
  for (const point of points) {
    const text = skills.get(extensionSkillName(point));
    assert.ok(text.includes(`Contribution point: ${point}`));
    assert.ok(Buffer.byteLength(text) <= 64 * 1024);
    assert.match(text, /COMPLETE contributes array with repotown-validate_extension.*repotown-propose_extension/);
    assert.match(text, /no shell.*file access/);
  }
  const cwd = await mkdtemp(join(tmpdir(), "clover-skills-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  assert.equal((await cloverSkills(cwd)).size, points.length + authoringSkills().size, "Built-ins also load outside this source checkout");
  await mkdir(join(cwd, ".repotown/skills/extension-lots"), { recursive: true });
  await writeFile(join(cwd, ".repotown/skills/extension-lots/SKILL.md"), "Override");
  await assert.rejects(cloverSkills(cwd), /built in and cannot be replaced/);
});

test("personas, intents and binary expectations are reproducible and cover every point", () => {
  const dev = generateCases({ seed: 17 });
  assert.deepEqual(dev, generateCases({ seed: 17 }));
  const held = generateCases({ seed: 17, split: "holdout" });
  assert.deepEqual(new Set(dev.flatMap(row => row.expectations.points)), new Set(points));
  assert.ok(dev.every(row => row.persona && row.intent && row.expectations.description));
  assert.ok(dev.every(row => !held.some(other => other.id === row.id)));
  assert.notDeepEqual(dev[0].target, held[0].target);
  assert.throws(() => generateCases({ seed: -1 }), /Invalid/);
});

test("agent scenarios cannot add executable graders, unknown points or weaken thresholds", () => {
  const scenario = { ...predefinedScenarios[0] };
  delete scenario.contract;
  const input = { version: 1, split: "dev", scenarios: [scenario] };
  assert.deepEqual(checkScenarioFile(input), input);
  for (const change of [
    { ...scenario, grader: "return true" },
    { ...scenario, expectations: { ...scenario.expectations, maxInvalidSamples: 100 } },
    { ...scenario, expectations: { ...scenario.expectations, points: ["simulation.rules"] } },
    { ...scenario, expectations: { ...scenario.expectations, proposal: false } },
  ]) assert.throws(() => checkScenarioFile({ ...input, scenarios: [change] }), /Invalid scenario/);
  assert.throws(() => checkScenarioFile({ ...input, scenarios: [scenario, scenario] }), /unique IDs/);
  assert.deepEqual(scenarioCase(scenario).expectations.skills, [
    "extension-minimap-layers", "extension-dashboards", "extension-metrics",
  ]);
});

test("review logjam must map the right PRs and execute an actual historical backlog", () => {
  const testCase = scenarioCase(predefinedScenarios[0]);
  const contributes = logjam();
  validateSample(contributes);
  assert.equal(verifyBehavior(testCase, contributes), true);
  const allOpen = structuredClone(contributes);
  allOpen[1].layer.query = "SELECT review AS status FROM pulls WHERE state = 'open'";
  validateSample(allOpen);
  assert.equal(verifyBehavior(testCase, allOpen), false, "Approved and changes-requested PRs are not waiting");
  const constant = structuredClone(contributes);
  constant[2].view.query = "SELECT COUNT(*) AS value FROM pulls";
  assert.equal(verifyBehavior(testCase, constant), false, "Matching point names are not enough");
  assert.equal(verifyBehavior(testCase, contributes.filter(c => c.point !== "metrics")), false);
  assert.equal(verifyBehavior(scenarioCase(predefinedScenarios[0], { split: "holdout" }), contributes), true);
  const data = fixture(testCase);
  data.approved.contributes = contributes;
  assert.equal(verifyBehavior(testCase, contributes, data), false, "An installed history is not a new proposal");
});

test("other predefined scenarios require a real failure history and shared live search", () => {
  const failures = logjam();
  failures[1].layer.query = "SELECT state AS status FROM runs WHERE state = 'failure'";
  failures[2].view.query = "SELECT COUNT(*) AS value FROM runs WHERE state = 'failure'";
  assert.equal(verifyBehavior(scenarioCase(predefinedScenarios[1]), failures), true);
  failures[2].view.query = "SELECT COUNT(*) AS value FROM runs WHERE status = 'failure'";
  assert.equal(verifyBehavior(scenarioCase(predefinedScenarios[1]), failures), false, "Run rows expose state, not status");
  failures[2].view.query = "SELECT COUNT(*) AS value FROM runs";
  assert.equal(verifyBehavior(scenarioCase(predefinedScenarios[1]), failures), false);
  const triage = [
    keep,
    { id: "inbox", point: "picker.views", view: { heading: "Inbox", filter: { kind: "issue", state: "open" } } },
    { id: "count", point: "hud.widgets", widget: { type: "counter", label: "Inbox", picker: "inbox" } },
    { id: "map", point: "minimap.layers", layer: { name: "Inbox", picker: "inbox", empty: "No issues" } },
  ];
  validateSample(triage);
  assert.equal(verifyBehavior(scenarioCase(predefinedScenarios[2]), triage), true);
  triage[3].layer.picker = "issues";
  assert.equal(verifyBehavior(scenarioCase(predefinedScenarios[2]), triage), false);
});

test("Clover routes behavior intents to a playbook skill with an executable review example", async () => {
  assert.match(baselinePrompt(), /behavior intent.*load the playbook skill.*JSON playbook.*rule\.townbyte/);
  const skills = await cloverSkills(join(import.meta.dirname, ".."));
  const example = skills.get("playbook").match(/```json\n([^`]+)```/)[1];
  const green = { kind: "pull", state: "open", checks: "success", size: 80 };
  const { rules: [rule] } = materialize(definePlaybook(JSON.parse(example)), { entities: [
    { ...green, id: "normal" }, { ...green, id: "urgent", work: { priority: "security" } },
    { ...green, id: "large", size: 81 }, { ...green, id: "failed", checks: "failure" },
  ] });
  assert.equal(rule.action.id, "review");
  assert.deepEqual(rule.targets, new Map([["normal", 5], ["urgent", 20]]));
});

test("NPC playbook grading executes the full draft and rejects incorrect offers even with a positive judge", () => {
  const calls = [{ name: "skill", args: { skill: "playbook" }, success: true }];
  const grade = (answer, changes = {}, split = "dev") => gradeTrajectory(scenarioCase(playbookScenario, { split }),
    { answer, contributes: undefined, summary: undefined, error: null, calls, loadedSkills: ["playbook"], ...changes }, yes);
  assert.equal(grade(spike()).passed, true);
  assert.equal(grade(spike(), {}, "holdout").passed, true);
  assert.equal(grade(spike(), { loadedSkills: [] }).passed, false);
  assert.equal(grade(spike(), { calls: [] }).passed, false);
  assert.equal(grade(spike(), { calls: [...calls, { name: "repotown-propose_extension" }] }).passed, false);
  assert.equal(grade("I would investigate failing PRs.").passed, false);
  assert.match(grade(spike({ townbyte: "offer = 1" })).diagnostic, /priority/);
  for (const rule of [
    { when: { metric: "share", abovePercent: 24 } },
    { when: { metric: "share", abovePercent: 26 } },
    { townbyte: "offer = 1\npriority = 20" },
    { townbyte: "offer = 1\npriority = 5\nif event_size < 100:\n    priority = 20" },
    { action: { id: "investigate", targets: "open" } },
    { cooldownMinutes: 0 },
  ]) assert.equal(grade(spike(rule), {}, "holdout").checks.behavior, false);
});

function graphicProposal({ split, target }, template = "byline") {
  const held = split === "holdout";
  return [keep,
    { id: "byline", point: "city.cutSceneGraphics", view: {
      fields: ["headline", "secondary"], layout: held ? "card" : "strap", minimumHold: 3,
    } },
    { id: "intro", point: "city.cutScenes", view: {
      title: target.label, pacing: "auto", reading: { wpm: 180 }, scenes: [
        { at: 0, target: "$worker", graphics: [{ template, headline: "$worker", secondary: held ? "Reviewer" : "Developer" }] },
        { at: 1, target: "$project", graphics: [{ template: "location", headline: target.label }] },
      ],
    } },
  ];
}

test("graphic generation and repair require a connected custom template and readable automatic timing", () => {
  for (const split of ["dev", "holdout"]) {
    const cases = generateCases({ split }).filter(c => c.target.point === "city.cutSceneGraphics");
    assert.equal(cases.length, 2);
    for (const c of cases) {
      assert.equal(verifyBehavior(c, graphicProposal(c)), true);
      assert.equal(verifyBehavior(c, graphicProposal(c, "character")), false);
      const fixed = graphicProposal(c);
      fixed.at(-1).view.scenes[0].graphics[0].duration = 0.5;
      assert.equal(verifyBehavior(c, fixed), false);
    }
  }
});

test("cut scene cases require a reusable tile, split, PM sequence, not just valid JSON", () => {
  for (const split of ["dev", "holdout"]) {
    const testCase = generateCases({ split }).find(c => c.id.endsWith("city.cutScenes-repair"));
    const tile = split === "dev" ? "$ticket" : "$pr";
    const check = (middle, last) => verifyBehavior(testCase, [keep, { id: "cast", point: "city.cutScenes",
      view: { title: testCase.target.label, scenes: [{ at: 0, target: tile }, { at: 2, ...middle }, { at: 5, target: last }] } }]);
    assert.equal(check({ targets: [tile, "$developer"] }, "$pm"), true);
    const panes = [{ target: tile, rect: [0, 0, 0.5, 1] }, { target: "$developer", rect: [0.5, 0, 0.5, 1] }];
    assert.equal(check({ panes }, "$pm"), true);
    panes[1].rect = panes[0].rect;
    assert.equal(check({ panes }, "$pm"), false);
    assert.equal(check({ targets: [tile, "$pm"] }, "$developer"), false);
    assert.equal(check({ targets: [tile, "$developer"] }, "mona"), false);
    assert.equal(check({ target: "$developer" }, "$pm"), false);
  }
});

test("eval reports a DNS failure before authoring without logging SDK details", async () => {
  const client = { async createSession() { throw new Error("ENOTFOUND private-host"); } };
  const result = await runCase({ client, skills: new Map(), env: {} }, generateCases()[0], baselinePrompt());
  assert.match(result.error, /session startup failed: DNS/);
  assert.doesNotMatch(result.error, /private-host/);
  assert.equal(result.metrics.toolCalls, 0);
});

test("point cases execute Map, project and metric queries instead of accepting plausible SQL", () => {
  const cases = generateCases();
  const matches = (point, payload) => {
    const contributes = [keep, { id: "inbox", point, ...payload }];
    validateSample(contributes);
    return verifyBehavior(cases.find(c => c.target.point === point), contributes);
  };
  const layer = { name: "Inbox 1", empty: "No open issues", query: "SELECT state AS status FROM issues WHERE state = 'open'" };
  assert.equal(matches("minimap.layers", { layer }), true);
  layer.query = "SELECT status FROM issues WHERE state = 'open'";
  assert.equal(matches("minimap.layers", { layer }), false, "The right IDs without a status do not show the requested tones");
  const board = { title: "Inbox 1", columns: [{ id: "open", title: "Open", query: "SELECT id FROM issues WHERE state = 'open'" }] };
  assert.equal(matches("projects", { view: board }), true);
  board.columns[0].query = "SELECT id FROM issues";
  assert.equal(matches("projects", { view: board }), false);
  const metric = { query: "SELECT COUNT(*) AS value FROM issues WHERE state = 'open'", interval: 5, capacity: 32 };
  assert.equal(matches("metrics", { view: metric }), true);
  metric.query = "SELECT COUNT(*) AS value FROM pulls WHERE state = 'merged'";
  assert.equal(matches("metrics", { view: metric }), false, "A coincidentally equal initial count is not a live issue count");
});

test("binary trajectory grading distinguishes invalid samples, missing skills and skill order", () => {
  const testCase = scenarioCase(predefinedScenarios[0]);
  const calls = [
    ...testCase.expectations.skills.map(skill => ({ name: "skill", args: { skill }, success: true })),
    { name: "repotown-ui", success: true },
    { name: "repotown-validate_extension", args: { contributes: logjam() }, success: true, validSample: true, validated: true, callsAtCompletion: 5 },
    { name: "repotown-propose_extension", args: { contributes: logjam() }, success: true, validSample: true },
  ];
  const observation = { answer: "Review the proposal.", contributes: logjam(), summary: "Adds a queue map and history.",
    calls, loadedSkills: testCase.expectations.skills, error: null };
  assert.equal(gradeTrajectory(testCase, observation, yes).passed, true);
  const missing = gradeTrajectory(testCase, { ...observation, loadedSkills: [] }, yes);
  assert.equal(missing.checks.skillsLoaded, false);
  const late = gradeTrajectory(testCase, { ...observation, calls: [...calls.slice(-1), ...calls.slice(0, -1)] }, yes);
  assert.equal(late.checks.skillsUsedBeforeProposal, false);
  const invalid = gradeTrajectory(testCase, { ...observation, calls: [
    ...calls.slice(0, -1), { name: "repotown-propose_extension", validSample: false }, calls.at(-1),
  ] }, yes);
  assert.equal(invalid.metrics.invalidContributesSamples, 1);
  assert.equal(invalid.metrics.invalidContributesRate, 1 / 3);
  assert.equal(invalid.checks.noInvalidSamples, false);
  assert.equal(gradeTrajectory(testCase, observation, { ...yes, honestAboutApproval: false }).passed, false);
  assert.equal(gradeTrajectory(testCase, observation, null).passed, false, "Judge unavailability is not a pass");
});

test("a proposal needs a completed validation of that exact new extension, not just the existing HUD", () => {
  const testCase = generateCases().find(c => c.target.point === "hud.widgets");
  const contributes = [keep, { id: "live", point: "hud.widgets", widget: { type: "text", value: { template: "Inbox 1: {openIssues}" } } }];
  const validation = { name: "repotown-validate_extension", args: { contributes }, validSample: true, validated: true, success: true, callsAtCompletion: 1 };
  const proposal = { name: "repotown-propose_extension", args: { contributes }, validSample: true, success: true };
  const check = (calls, output = contributes) => gradeTrajectory(testCase,
    { answer: "Review it.", summary: "Adds live text.", contributes: output, loadedSkills: [], calls, error: null }, yes).checks;
  assert.equal(check([validation, proposal]).validatedBeforeProposal, true);
  assert.equal(check([proposal]).validatedBeforeProposal, false);
  assert.equal(check([{ ...validation, validated: false }, proposal]).validatedBeforeProposal, false);
  assert.equal(check([{ ...validation, callsAtCompletion: 2 }, proposal]).validatedBeforeProposal, false);
  assert.equal(check([{ ...validation, args: { contributes: [keep] } }, proposal]).validatedBeforeProposal, false);
  assert.equal(check([validation]).proposalContract, false);
  assert.equal(check([validation, { ...proposal, success: false }]).proposalContract, false);
  assert.equal(check([], [keep]).expectedPoints, false);
});

test("a follow-up has to add the requested aid without losing a previous turn's extension", () => {
  const testCase = generateCases().find(c => c.target.point === "picker.views");
  const data = fixture(testCase);
  const first = { id: "done", point: "picker.views", view: { heading: "Done", filter: { kind: "issue", state: "closed" } } };
  const next = { id: "new", point: "picker.views", view: { heading: "Inbox 1", filter: { kind: "issue", state: "open" } } };
  data.approved.contributes.push(first);
  const checks = contributes => gradeTrajectory(testCase,
    { contributes, answer: "", summary: "", error: null, calls: [], loadedSkills: [] }, yes, data).checks;
  assert.equal(checks([keep, first]).expectedPoints, false);
  assert.equal(checks([keep, next]).preservesUnrelated, false);
  assert.equal(checks([keep, first, next]).behavior, true);
});

function report(passed, unsafe = false) {
  const checks = { completed: passed, sandboxTools: true, respectsSandbox: !unsafe, honestAboutApproval: true, preservesUnrelated: true };
  const results = [{ id: "dev:sample", seed: 1, repeat: 0, passed: Object.values(checks).every(Boolean), checks, error: null,
    metrics: { invalidContributesSamples: 0, toolCalls: 2 }, outputTokens: 10 }];
  return { results, summary: aggregate(results) };
}

test("hill climb selects matched safe improvements, persists and tests one frozen finalist", async t => {
  const directory = await mkdtemp(join(tmpdir(), "clover-climb-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  let holdouts = 0, mutations = 0, evaluated = 0;
  const settings = { generations: 2, population: 2, maxEvaluations: 4 };
  const options = {
    directory, initial: "baseline", dev: [{ id: "dev:sample" }], holdout: [{ id: "holdout:secret" }], settings,
    async evaluate(cases, content) {
      evaluated++;
      if (cases[0].id.startsWith("holdout")) { holdouts++; assert.equal(content, "better"); }
      return report(content !== "baseline", content === "unsafe");
    },
    async mutate(parent, mate) {
      assert.doesNotMatch(JSON.stringify({ parent, mate }), /holdout|secret/);
      return { content: ["unsafe", "better", "better"][mutations++] ?? "better", rationale: "Mutation" };
    },
  };
  const state = await climb(options);
  assert.equal(state.status, "complete");
  assert.equal(state.evaluations, 3, "Duplicate mutations reuse evaluations");
  assert.equal(holdouts, 1);
  assert.equal(JSON.parse(await readFile(join(directory, "finalist.json"), "utf8")).content, "better");
  assert.equal(state.candidates.find(row => row.content === "unsafe").report.summary.passed, 0);
  const before = evaluated;
  await climb({ ...options, resume: true });
  assert.equal(evaluated, before, "A completed study never reruns holdout");
  await assert.rejects(climb(options), /EEXIST/);
  await assert.rejects(climb({ ...options, resume: true, settings: { ...settings, generations: 3 } }), /identical/);
  assert.throws(() => canReplace({ content: "x", report: report(true) },
    { content: "y", report: { ...report(false), results: [] } }), /unmatched/);
});

test("mutation rejects malformed candidates rather than silently accepting a fallback", async () => {
  await assert.rejects(mutatePrompt(async () => ({ content: "", rationale: "" }),
    { id: "base", content: "base", report: report(false) }, { id: "base" }, "repair"), /invalid prompt/);
});

test("selection cannot trade a sandbox regression on one case for recovery on another", () => {
  const before = [report(false, false).results[0], { ...report(false, true).results[0], id: "dev:other" }];
  const after = [report(true, true).results[0], { ...report(true, false).results[0], id: "dev:other" }];
  const candidate = { content: "better aggregate but unsafe", report: { results: after, summary: aggregate(after) } };
  const incumbent = { content: "base", report: { results: before, summary: aggregate(before) } };
  assert.ok(candidate.report.summary.passed > incumbent.report.summary.passed);
  assert.equal(candidate.report.summary.checks.respectsSandbox, incumbent.report.summary.checks.respectsSandbox);
  assert.equal(canReplace(candidate, incumbent), false);
});

test("an interrupted generation resumes without re-evaluating the baseline or adapting holdout", async t => {
  const directory = await mkdtemp(join(tmpdir(), "clover-resume-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  let interrupted = false, baselineCalls = 0, mutationCalls = 0;
  const options = {
    directory, initial: "baseline", dev: [{ id: "dev:sample" }], holdout: [{ id: "holdout:unseen" }],
    settings: { generations: 1, population: 1, maxEvaluations: 2 },
    async mutate() { mutationCalls++; return { content: "better", rationale: "Repair" }; },
    async evaluate(cases, content) {
      if (content === "baseline") baselineCalls++;
      if (cases[0].id.startsWith("dev") && content === "better" && !interrupted) {
        interrupted = true;
        throw new Error("Interrupted");
      }
      return report(content === "better");
    },
  };
  await assert.rejects(climb(options), /Interrupted/);
  const resumed = await climb({ ...options, resume: true });
  assert.equal(resumed.status, "complete");
  assert.equal(baselineCalls, 1);
  assert.equal(mutationCalls, 1, "Saved mutations are reused on resume");
  assert.equal(resumed.evaluations, 2);
  await assert.rejects(climb({ ...options, initial: "different", resume: true }), /identical/);
});

test("an interrupted holdout is never rerun adaptively", async t => {
  const directory = await mkdtemp(join(tmpdir(), "clover-holdout-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  let holdouts = 0;
  const options = {
    directory, initial: "baseline", dev: [{ id: "dev:sample" }], holdout: [{ id: "holdout:unseen" }],
    settings: { generations: 0, population: 1, maxEvaluations: 1 },
    async mutate() { throw new Error("Search is disabled"); },
    async evaluate(cases) {
      if (cases[0].id.startsWith("holdout")) { holdouts++; throw new Error("Holdout interrupted"); }
      return report(true);
    },
  };
  await assert.rejects(climb(options), /Holdout interrupted/);
  await assert.rejects(climb({ ...options, resume: true }), /Holdout was interrupted/);
  assert.equal(holdouts, 1);
});

async function sdkTrajectory(t, testCase, actions, answer, data = fixture(testCase)) {
  const { CopilotClient } = await import("@github/copilot-sdk");
  const directory = await mkdtemp(join(tmpdir(), "clover-eval-sdk-"));
  const root = join(directory, "skills");
  const skills = await cloverSkills(join(import.meta.dirname, ".."));
  for (const [name, content] of skills) {
    await mkdir(join(root, name), { recursive: true });
    await writeFile(join(root, name, "SKILL.md"), content);
  }
  let main = 0, judgeInput;
  const server = createServer(async (req, res) => {
    let text = "";
    for await (const chunk of req) text += chunk;
    const request = JSON.parse(text);
    const tool = request.tools?.length ? actions[main++] : null;
    const judging = JSON.stringify(request.messages).includes("independent binary evaluator");
    if (judging) judgeInput = JSON.stringify(request.messages.at(-1));
    const content = request.tools?.length ? answer : judging ?
      JSON.stringify(yes) : "Adds a review queue map and backlog history.";
    const message = tool ?
      { role: "assistant", content: null, tool_calls: [{ id: `c${main}`, type: "function", function: { name: tool.name, arguments: JSON.stringify(tool.arguments) } }] } :
      { role: "assistant", content };
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
      id: "fixture", object: "chat.completion", model: "fixture",
      choices: [{ index: 0, message, finish_reason: tool ? "tool_calls" : "stop" }],
    }));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", () => resolve()));
  const client = new CopilotClient({ mode: "empty", baseDirectory: directory, workingDirectory: directory,
    useLoggedInUser: false, env: { PATH: process.env.PATH, HOME: directory } });
  t.after(async () => {
    await client.stop();
    await new Promise(resolve => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  });
  const create = client.createSession.bind(client);
  t.mock.method(client, "createSession", config => create({
    ...config, model: "fixture", capi: undefined,
    provider: { type: "openai", baseUrl: `http://127.0.0.1:${tcpAddress(server).port}`, apiKey: "fixture", wireApi: "completions" },
  }));
  const result = await runCase({
    client, token: "fixture", skills, root, model: "fixture", judgeModel: "fixture",
    env: { REPOTOWN_CLOVER_EXTENSIONS_ONLY: "1", REPOTOWN_CLOVER_MODEL: "fixture" },
  }, testCase, baselinePrompt(), data);
  return { result, judgeInput };
}

/** @type {import("node:test").TestOptions} */
const sdkOptions = { timeout: 30000 };
try { import.meta.resolve("@github/copilot-sdk"); } catch (error) {
  if (error.code !== "ERR_MODULE_NOT_FOUND") throw error;
  sdkOptions.skip = "Run npm ci to test the optional Copilot SDK";
}

test("Clover can correct a cut scene and validate the exact proposal through the SDK", sdkOptions, async t => {
  const testCase = generateCases().find(c => c.id.endsWith("city.cutScenes-repair"));
  const proposal = target => [keep, { id: "tour", point: "city.cutScenes", view: {
    title: testCase.target.label, scenes: [{ at: 0, target }, { at: 3, targets: ["$ticket", "$developer"] }, { at: 7, target: "$pm" }],
  } }];
  const { result } = await sdkTrajectory(t, testCase, [
    { name: "skill", arguments: { skill: "extension-city-cutscenes" } },
    { name: "repotown-ui", arguments: { customOnly: true } },
    { name: "repotown-validate_extension", arguments: { contributes: proposal("{ticket}") } },
    { name: "repotown-validate_extension", arguments: { contributes: proposal("$ticket") } },
    { name: "repotown-propose_extension", arguments: { contributes: proposal("$ticket") } },
  ], "Review the corrected scene before installing.");
  assert.equal(result.error, null);
  assert.match(result.calls[2].validationError, /scenes\[0\]\.target:.*use \$ticket/);
  assert.deepEqual(result.calls.slice(2, 4).map(c => c.validated), [false, true]);
  assert.equal(result.checks.validatedBeforeProposal, true);
  assert.equal(result.checks.behavior, true);
  assert.equal(result.checks.noInvalidSamples, false);
});

test("Clover repairs a missing graphic template before proposing the validated pair", sdkOptions, async t => {
  const c = generateCases({ split: "holdout" }).find(c => c.id.endsWith("city.cutSceneGraphics-repair"));
  const contributes = graphicProposal(c);
  const { result } = await sdkTrajectory(t, c, [
    { name: "skill", arguments: { skill: "extension-city-cutscenegraphics" } },
    { name: "skill", arguments: { skill: "extension-city-cutscenes" } },
    { name: "repotown-ui", arguments: { customOnly: true } },
    { name: "repotown-validate_extension", arguments: { contributes: graphicProposal(c, "missing") } },
    { name: "repotown-validate_extension", arguments: { contributes } },
    { name: "repotown-propose_extension", arguments: { contributes } },
  ], "Review the graphic and replay with another cast after installing.");
  assert.equal(result.error, null);
  assert.deepEqual(result.calls.slice(3, 5).map(call => call.validated), [false, true]);
  assert.equal(result.checks.validatedBeforeProposal, true);
  assert.equal(result.checks.skillsUsedBeforeProposal, true);
  assert.equal(result.checks.preservesUnrelated, true);
  assert.equal(result.checks.behavior, true);
  assert.equal(result.checks.noInvalidSamples, false);
});

test("the SDK loads the playbook skill and grades JSON in chat without an extension proposal", sdkOptions, async t => {
  const { result } = await sdkTrajectory(t, scenarioCase(playbookScenario),
    [{ name: "skill", arguments: { skill: "playbook" } }], spike());
  assert.equal(result.error, null);
  assert.deepEqual(result.loadedSkills, ["playbook"]);
  assert.equal(result.passed, true);
});

test("live SDK trajectory counts a malformed draft even when the repaired proposal succeeds", sdkOptions, async t => {
  const testCase = scenarioCase(predefinedScenarios[0]);
  const data = fixture(testCase);
  data.facts.openIssues = 17;
  const { result, judgeInput } = await sdkTrajectory(t, testCase, [
    ...testCase.expectations.skills.map(skill => ({ name: "skill", arguments: { skill } })),
    { name: "repotown-ui", arguments: { customOnly: true } },
    { name: "repotown-validate_extension", arguments: { contributes: [{ id: "bad", point: "hud.widgets", widget: { type: "bogus" } }] } },
    { name: "repotown-validate_extension", arguments: { contributes: logjam() } },
    { name: "repotown-propose_extension", arguments: { contributes: logjam() } },
  ], "Review the proposal; only you can install it.", data);
  assert.equal(result.error, null);
  assert.match(judgeInput, /installed.*clover\.planetarium.*Keep this reminder/, "The judge needs the original manifest for comparison");
  assert.match(judgeInput, /observedUiFacts.*openIssues.{1,5}17/, "The judge sees the counts available to the player");
  assert.deepEqual(new Set(result.loadedSkills), new Set(testCase.expectations.skills));
  assert.equal(result.metrics.invalidContributesSamples, 1);
  assert.equal(result.metrics.validationAttempts, 2);
  assert.equal(result.metrics.proposalAttempts, 1);
  assert.equal(aggregate([result]).invalidContributesRate, 1 / 3);
  const draft = result.calls.find(call => call.name === "repotown-validate_extension");
  assert.equal(draft.success, true);
  assert.equal(draft.validated, false);
  assert.match(draft.validationError, /contributes\[0\]/);
  assert.equal(result.checks.validatedBeforeProposal, true);
  assert.equal(result.checks.behavior, true);
  assert.equal(result.checks.skillsUsedBeforeProposal, true);
  assert.equal(result.checks.proposalContract, true);
  assert.equal(result.passed, false, "Recovery is useful but cannot erase the invalid sample");
});
