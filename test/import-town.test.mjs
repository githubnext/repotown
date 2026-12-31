import assert from "node:assert/strict";
import { test } from "node:test";
import RepoTown from "../src/engine/index.js";
import { importTown } from "../scripts/import-town.mjs";
import { classifyImport } from "../src/server/import-work.mjs";
import { choice, decisionModel } from "./fixtures/decisions.mjs";

const fakeGitHub = (visibility = "PUBLIC") => async ([kind]) => JSON.stringify({
  repo: { id: "R_stable", nameWithOwner: "cli/cli", visibility, defaultBranchRef: { name: "trunk" } },
  issue: [
    { number: 1, title: "Handle a failed login", labels: [{ name: "gh-auth" }, { name: "bug" }] },
    { number: 2, title: "Support custom shorthand", labels: [] },
    { number: 3, title: "Allow faster operations", labels: [] },
  ],
  pr: [{
    number: 4, title: "Refactor parser", labels: [], files: [{ path: ".github/workflows/test.yml" }],
    isDraft: true, additions: 3, deletions: 7,
    closingIssuesReferences: [
      { number: 1, repository: { owner: { login: "other" }, name: "cli" } },
      { number: 2, repository: { owner: { login: "cli" }, name: "cli" } },
    ],
  }],
}[kind]);

test("import saves local issue and PR classifications without inventing unknown metadata", async () => {
  const data = await importTown("cli/cli", { run: fakeGitHub() });
  assert.equal(data.repositoryId, "R_stable");
  assert.equal((await importTown("cli/cli", { run: fakeGitHub() })).repositoryId, data.repositoryId);
  assert.equal(data.host, false);
  assert.deepEqual(data.issues.map(i => i.work), [{ domain: "ops", priority: "maintenance" }, undefined, undefined]);
  assert.deepEqual(data.pulls[0].work, { domain: "ci" });
  assert.equal(data.pulls[0].closes, "issue-2");
  assert.equal(data.pulls[0].state, "draft");
  assert.equal(data.pulls[0].size, 10);
  const world = RepoTown.createWorld(JSON.parse(JSON.stringify(data)), {
    simulation: { meetings: [], developers: { ducky: { skills: { ops: 90 } } } },
  });
  assert.equal(world.model.repositoryId, data.repositoryId);
  world.playbooks.enable(RepoTown.playbooks.find(b => b.id === "town.code"), ["ducky"]);
  world.advance(0.5);
  assert.equal(world.playbooks.snapshot().trace.find(e => e.type === "claimed")?.target, "issue-1");
});

test("Decisions only fills unresolved fields using bounded public metadata, never on a private import", async () => {
  const ask = async request => {
    assert.equal(request.model, "test-decisions");
    assert.deepEqual(request.questions.map(q => q.name), ["domain_1", "priority_1", "domain_2", "priority_2", "priority_3"]);
    assert.equal(request.context.kind, "json");
    assert.deepEqual(request.context.value.map(row => Object.keys(row)), Array.from({ length: 3 }, () => ["i", "title", "labels"]));
    for (const question of request.questions) {
      assert.equal(question.kind, "choice");
      assert.ok(question.options.some(option => option.value === "UNKNOWN"));
    }
    return { answers: request.questions.map(({ name }) => {
      if (name === "domain_1") return choice(name, "ui", true);
      if (name === "priority_2") return { name, kind: "refused" };
      return choice(name, name === "domain_2" ? "api" : "UNKNOWN");
    }).reverse() };
  };
  const listModels = test.mock.fn(async () => [{ ...decisionModel(), id: "other", isDefault: false }, decisionModel()]);
  const decisions = { listModels, ask };
  const data = await importTown("cli/cli", { run: fakeGitHub(), decisions });
  assert.deepEqual(data.issues.map(i => i.work), [{ domain: "ops", priority: "maintenance" }, undefined, { domain: "api" }]);
  await assert.rejects(importTown("cli/cli", { run: fakeGitHub("PRIVATE"), decisions }), /public repositories/);
  await classifyImport([{ title: "Release", labels: ["maintenance"] }], decisions);
  assert.equal(listModels.mock.callCount(), 1);
});

test("import keeps the Decisions cap and rejects malformed answers", async () => {
  const rows = Array.from({ length: 201 }, (_, i) => ({ title: `Change ${i}` }));
  const lengths = [];
  const listModels = async () => [decisionModel()];
  const work = await classifyImport(rows, { listModels, ask: async ({ questions }) => {
    lengths.push(questions.length);
    return { answers: questions.map(({ name }) => choice(name, "UNKNOWN")) };
  } });
  assert.deepEqual(lengths, [400, 2]);
  assert.deepEqual(work, rows.map(() => ({})));
  await assert.rejects(classifyImport(rows.slice(0, 1), { listModels, ask: async ({ questions }) => ({
    answers: [questions[0], questions[0]].map(({ name }) => choice(name, "api")),
  }) }), /invalid answer/);
});

test("import respects the selected model's limits and keeps split answers attached to their record", async () => {
  const rows = Array.from({ length: 4 }, (_, i) => ({ title: `Change ${i}` }));
  const sent = [];
  const model = decisionModel({ maxQuestions: 3, maxRequestBytes: 1600 });
  const work = await classifyImport(rows, {
    listModels: async () => [model],
    ask: async request => {
      assert.ok(Buffer.byteLength(JSON.stringify(request)) <= model.limits.maxRequestBytes);
      assert.ok(request.questions.length <= model.limits.maxQuestions);
      sent.push(...request.questions.map(q => q.name));
      return { answers: request.questions.map(({ name }) => choice(name, name === "domain_3" ? "db" : "UNKNOWN")) };
    },
  });
  assert.deepEqual(sent, rows.flatMap((_, i) => [`domain_${i}`, `priority_${i}`]));
  assert.deepEqual(work, [{}, {}, {}, { domain: "db" }]);
});

test("unavailable or incompatible decision models never receive import data", async t => {
  const ask = t.mock.fn(async () => ({ answers: [] }));
  for (const { models, error } of [
    { models: [], error: /disabled or this account/ },
    { models: [decisionModel({ maxOptions: 3 })], error: /option counts/ },
    { models: [decisionModel({ maxRequestBytes: 64 })], error: /request limits/ },
    { models: [decisionModel({ contextPlusQuestionTokens: 32 })], error: /request limits/ },
  ]) {
    await assert.rejects(classifyImport([{ title: "Change" }], { listModels: async () => models, ask }), error);
  }
  assert.equal(ask.mock.callCount(), 0);
});

async function sdkFixture(t, decisionModels, ask) {
  const { CopilotClient } = await import("@github/copilot-sdk");
  const { copilotDecisions } = await import("../src/server/copilot-decisions.mjs");
  const client = new CopilotClient();
  t.mock.getter(client, "rpc", () => ({
    models: { list: async () => ({ models: [{ id: "gpt-6-luna" }], decisionModels }) },
    decisions: { ask },
  }));
  const send = t.mock.fn(async () => ({ data: { content: '{"priority_0":"ux"}' } }));
  const disconnect = t.mock.fn(async () => {});
  const create = t.mock.method(client, "createSession", async () => ({
    sessionId: "temporary", sendAndWait: send, disconnect,
  }));
  const remove = t.mock.method(client, "deleteSession", async () => {});
  const notice = t.mock.method(console, "error", () => {});
  return { decisions: copilotDecisions(client), create, send, disconnect, remove, notice };
}

test("a missing decision catalog uses a disposable tool-free Luna session for missing fields only", async t => {
  const fixture = await sdkFixture(t, undefined, t.mock.fn(assert.fail));
  const rows = [{ title: "Improve prompt", body: "private body", files: [{ path: "private path" }] }];
  assert.deepEqual(await classifyImport(rows, fixture.decisions), [{ domain: "ui", priority: "ux" }]);
  const [config] = fixture.create.mock.calls[0].arguments;
  assert.equal(config.model, "gpt-6-luna");
  assert.deepEqual(config.availableTools, []);
  assert.equal(config.enableConfigDiscovery, false);
  const [input] = fixture.send.mock.calls[0].arguments;
  assert.deepEqual(input.responseSchema.required, ["priority_0"]);
  assert.doesNotMatch(input.prompt, /private/);
  assert.match(fixture.notice.mock.calls[0].arguments[0], /chat rates/);
  assert.equal(fixture.disconnect.mock.callCount(), 1);
  assert.deepEqual(fixture.remove.mock.calls[0].arguments, ["temporary"]);
});

test("a disabled Decisions call falls back but rate limits, sign-in failures and bad answers do not", async t => {
  const { ResponseError } = await import("vscode-jsonrpc/node");
  let failure;
  const fixture = await sdkFixture(t, [decisionModel()], async () => {
    if (failure) throw new ResponseError(-32603, failure, { kind: failure });
    return { answers: [choice("priority_0", "maintenance")] };
  });
  const run = () => classifyImport([{ title: "Improve prompt" }], fixture.decisions);
  assert.deepEqual(await run(), [{ domain: "ui", priority: "maintenance" }]);
  for (failure of ["rateLimited", "unauthenticated", "invalidRequest", "noModel"])
    await assert.rejects(run(), { message: failure });
  assert.equal(fixture.create.mock.callCount(), 0);
  failure = "notEnabled";
  assert.deepEqual(await run(), [{ domain: "ui", priority: "ux" }]);
  fixture.send.mock.mockImplementation(async () => ({ data: { content: '{"priority_0":"invented"}' } }));
  await assert.rejects(run(), /invalid answer/);
  assert.equal(fixture.create.mock.callCount(), 2);
  assert.equal(fixture.remove.mock.callCount(), 2);
});

test("chat fallback keeps heterogeneous assessment choices distinct and reports the actual model", async t => {
  const { ResponseError } = await import("vscode-jsonrpc/node");
  const { copilotAssessmentProvider } = await import("../src/server/assessment-provider.mjs");
  const { decisionCatalog } = await import("../src/engine/net/decision-catalog.js");
  const fixture = await sdkFixture(t, [decisionModel()], async () => {
    throw new ResponseError(-32603, "notEnabled", { kind: "notEnabled" });
  });
  fixture.send.mock.mockImplementation(async () => ({
    data: { content: '{"assessment_0":"YES","assessment_1":"SUITABLE"}' },
  }));
  const provider = copilotAssessmentProvider(fixture.decisions, 1000), signal = new AbortController().signal;
  const definitions = ["issue.impact", "issue.agent-suitability"].map(id => decisionCatalog.find(row => row.id === id));
  const answers = await Promise.all(definitions.map(definition => provider.evaluate({
    definition, evidence: { title: "Checkout", body: "Show an error.", labels: [] },
  }, { signal })));
  assert.deepEqual(answers.map(answer => [answer.answer, answer.model]), [["YES", "gpt-6-luna"], ["SUITABLE", "gpt-6-luna"]]);
  const schema = fixture.send.mock.calls[0].arguments[0].responseSchema;
  assert.deepEqual(schema.$defs.options_0.enum, ["YES", "NO", "UNKNOWN"]);
  assert.deepEqual(schema.$defs.options_1.enum, ["SUITABLE", "REQUIRES_SUPERVISION", "UNSUITABLE", "UNKNOWN"]);
  assert.equal(schema.properties.assessment_0.$ref, "#/$defs/options_0");
  assert.equal(schema.properties.assessment_1.$ref, "#/$defs/options_1");
});
