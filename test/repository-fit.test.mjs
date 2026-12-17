import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { cli } from "../scripts/policy.mjs";
import { serveRepositoryFit } from "../scripts/policy/live-study.mjs";
import { fitRepository } from "../scripts/policy/repository-fit.mjs";
import { replaceBundle, starters } from "../scripts/policy/repository-books.mjs";
import { measures, normalizeHistory, observations, personaInputs, profileRoster, splitPersona, windowOf } from "../scripts/policy/repository-history.mjs";
import { scorePanel } from "../scripts/policy/repository-panel.mjs";

const at = h => new Date(Date.UTC(2026, 0, 1, 9) + h * 3600000).toISOString();
const options = { budget: 2, steps: 1, rounds: 1, developmentSeeds: 2, holdoutSeeds: 2 };
function fixture() {
  const events = [];
  function emit(h, verb, item, extra = {}) {
    events.push({ id: `event-${events.length}`, at: at(h), verb, item, ...extra });
  }
  for (let day = 0; day < 24; day++) {
    const h = day * 24, issue = `issue-${day}`, pull = `pull-${day}`;
    emit(h, "issue", issue);
    emit(h + 1, "pull", pull, { issue, actor: `private-author-${day % 2}`, actorKind: "human" });
    emit(h + 2, "pull", `external-${day}`, { external: true });
    emit(h + 6, "review", pull, { state: "APPROVED", actor: `private-reviewer-${day % 2}`, actorKind: "human" });
    emit(h + 7, "merge", pull);
    emit(h + 7, "close", issue);
  }
  return { start: at(0), development: at(336), split: at(456), asOf: at(576),
    streams: ["issue", "pull", "review", "close", "merge"], events };
}

function temporary(t) {
  const root = mkdtempSync(join(tmpdir(), "repository-fit-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test("profile support and dated links separate work inputs from observed completions", () => {
  const data = fixture();
  data.events.push(data.events[0],
    { id: "a", at: at(12), verb: "review", item: "external-0", actor: "sparse", actorKind: "human", state: "APPROVED" },
    { id: "b", at: at(40), verb: "review", item: "external-1", actor: "app", actorKind: "bot", state: "APPROVED" });
  const history = normalizeHistory(data), roster = profileRoster(history, 4);
  assert.equal(history.duplicates, 1);
  assert.deepEqual(roster.groups, { author: 2, reviewer: 2, unknown: 1 });
  assert.equal(roster.slots.length, 4);
  assert.ok(roster.pooled);
  const { inputs, hours, observed } = windowOf(history, history.development, history.split);
  assert.equal(inputs.filter(i => i.at >= 0).length, 10);
  assert.ok(inputs.every(i => ["issue", "pull"].includes(i.verb) && !i.issue));
  const { cells, support } = measures(observed, hours, history.actions, actor => roster.profiles.get(actor).persona, false);
  assert.equal(cells["response.review.8"], 50);
  assert.equal(cells["participation.code.author"], 100);
  assert.equal(support.review.censored, 4);
  assert.throws(() => normalizeHistory({ ...data, streams: ["pull"] }), /complete/);
  assert.throws(() => normalizeHistory({ ...data, events: [...data.events, { ...data.events[0], item: "other" }] }), /Conflicting/);
  delete data.events[1].issue;
  assert.throws(() => normalizeHistory(data), /dated issue link/);
});

test("starting queues keep prior responses even when the original linked PR is closed", () => {
  const data = fixture();
  data.events = data.events.filter(e => !(e.item === "issue-0" && e.verb === "close"));
  data.events.push({ id: "prior", at: at(-24), item: "old", verb: "pull", external: true, priorReview: "changes" });
  const history = normalizeHistory(data);
  const { inputs, hours } = windowOf(history, history.development, history.split);
  const issue = inputs.find(e => e.verb === "issue" && e.at < 0);
  const result = observations([...inputs, { verb: "pull", at: 110, item: "retry", issue: issue.item }], hours);
  assert.equal(result.responses.length, 0);
  assert.equal(result.queue["queue.waiting.1"], 15);
  data.events.push({ id: "retry", at: at(350), item: "retry", verb: "pull", issue: "issue-1" });
  assert.throws(() => normalizeHistory(data), /dated issue link/);
});

test("queue misses and missing simulated cohorts cannot hide behind matched response rates", () => {
  const target = { cells: { "queue.waiting.1": 10, "response.review.8": 20 } };
  const sample = (queue, rate) => ({ cells: { "queue.waiting.1": queue, "response.review.8": rate } });
  const tolerance = { queue: 4, response: 5 };
  const score = scorePanel(target, [sample(16, 10), sample(20, 30)], tolerance);
  assert.equal(score.global, 2);
  assert.equal(score.families.response, 0);
  assert.equal(score.converged, false);
  assert.equal(scorePanel(target, [sample(10, null)], tolerance).global, 20);
});

test("staffing counts distinct first responders across actions and skips counts with missing attribution", () => {
  const responses = [
    { action: "code", event: { at: 1, actor: 0 } },
    { action: "review", event: { at: 2, actor: 0 } },
    { action: "review", event: { at: 3, actor: 0 } },
    { action: "review", event: { at: 4, actor: null, actorKind: "bot" } },
    { action: "review", event: { at: 170, actor: null } },
    { action: "code", event: { at: 171, actor: 0 } },
  ];
  const { cells } = measures({ responses, items: [], merges: [], queue: {} }, 192, ["code", "review"], () => "mixed", false);
  assert.equal(cells["staffing.active.1"], 1);
  assert.equal(cells["staffing.review.mixed.1"], 1);
  assert.equal(cells["staffing.code.mixed.2"], 1);
  assert.ok(!Object.hasOwn(cells, "staffing.active.2"));
  assert.ok(!Object.hasOwn(cells, "staffing.review.mixed.2"));
  assert.equal(cells["flow.review.2"], 1);
});

test("development can replace the profile roster with a smaller, differently balanced roster", async t => {
  const root = temporary(t), data = fixture();
  for (const e of data.events) if (e.verb === "review" && e.at >= data.development) e.actor = "private-reviewer-0";
  const result = await fitRepository(data, { ...options, budget: 1, steps: 0, rounds: 2,
    tolerances: { staffing: .5, queue: 100, response: 100, participation: 100, flow: 100 } }, root);
  const { profile, assignments, development, holdout } = result;
  assert.deepEqual(profile.slots, ["author", "author", "reviewer", "reviewer"]);
  assert.deepEqual(assignments.map(a => a.persona), ["author", "reviewer", "reviewer"]);
  assert.ok(development.trials.some(t => t.method === "roster" && t.accepted));
  assert.ok(development.best.families.staffing < development.trials[0].families.staffing);
  assert.deepEqual(development.best.slots, assignments.map(a => a.persona));
  assert.equal(holdout.target.cells["staffing.review.reviewer.1"], 1);
});

test("Copilot splits a review-only cohort before fitting, with private assignment and separate timing", async t => {
  const root = temporary(t), data = fixture();
  data.streams = data.streams.filter(v => v !== "issue");
  data.events = data.events.filter(e => !["issue", "close"].includes(e.verb) && !e.external);
  for (const e of data.events) delete e.issue;
  data.events = data.events.filter(e => e.at >= data.development);
  for (let person = 0; person < 6; person++) {
    for (let k = 0; k < (person === 5 ? 1 : 6); k++) {
      const item = `private-${person}-${k}`, h = 48 * k;
      data.events.push({ id: item, item, at: at(h), verb: "pull" },
        { id: `r-${item}`, item, at: at(h + (person < 2 ? 10 : 2)), verb: "review", state: "APPROVED",
          actorKind: "human", actor: `private-reviewer-${person}` },
        { id: `m-${item}`, item, at: at(h + 12), verb: "merge" });
    }
  }
  const history = normalizeHistory(data), roster = profileRoster(history, 6);
  assert.deepEqual(personaInputs(roster, history.actions, 6), []);
  const [prompt] = personaInputs(roster, history.actions, 5);
  assert.deepEqual(prompt.thresholds, { firstWithin8hPct: 60 });
  const split = { metric: "firstWithin8hPct", lower: "later-replies", upper: "early-replies" };
  assert.throws(() => splitPersona(roster, prompt, { ...split, lower: "unknown" }, 6), /distinct/);
  assert.throws(() => splitPersona(roster, prompt, { ...split, metric: "login" }, 6), /Unsupported/);
  assert.throws(() => splitPersona(roster, prompt, split, 1), /slots/);
  assert.deepEqual(roster.groups, { unknown: 6 });
  const calls = [], config = { ...options, model: "fixture", budget: 5 };
  const result = await fitRepository(data, config, root, { propose: async request => {
    calls.push(request);
    return JSON.stringify(split);
  } });
  assert.deepEqual(calls.map(c => c.kind), ["personas"]);
  assert.doesNotMatch(JSON.stringify(calls), /private-|2026-|weeks|actor|gaps|bindings/);
  assert.deepEqual(result.profile.groups, { "later-replies": 2, "early-replies": 3, unknown: 1 });
  assert.equal(result.development.proposals[0].status, "Created personas");
  assert.equal(result.assignments.filter(a => a.persona === "later-replies").length, 2);
  assert.equal(result.development.target.cells["participation.review.later-replies"], 100);
  assert.ok(result.development.trials.some(({ settings }) =>
    settings["later-replies.review.timing"] !== settings["early-replies.review.timing"]));
  assert.equal(result.holdout.target.cells["participation.review.later-replies"], 100);
  const repeat = await fitRepository(data, config, root, { replay: true, propose: async () => assert.fail("reopened profile") });
  assert.deepEqual(repeat, result);
});

test("catalog replacements validate the whole board and cannot rewrite the objective or incumbent", () => {
  const roster = { slots: ["author", "reviewer"] };
  const arm = starters(["code", "review"], roster);
  const prompt = { generate: true, bindings: arm.bindings };
  const change = { persona: "reviewer", select: ["fit.green"], replace: "town.review",
    generate: { version: 1, id: "fit.green", contributes: [
      { id: "open", point: "simulation.queries", query: { kind: "pull", state: "open", checks: "success" } },
      { id: "review", point: "simulation.rules", rule: { action: { id: "review", targets: "open" }, priority: 5, cooldownMinutes: 0 } },
    ] } };
  const next = replaceBundle(arm, change, prompt);
  assert.equal(next.bindings.author[1].id, change.generate.id);
  assert.throws(() => replaceBundle(arm, { ...change, select: ["missing"] }, prompt), /Unknown selected/);
  Object.assign(change.generate.contributes[1].rule, { fit: { horizons: [1] } });
  assert.throws(() => replaceBundle(arm, change, prompt), /not supported/);
  assert.equal(arm.bindings.author[1].id, "town.review");
});

test("matched search seals the test, redacts LLM evidence and replays cached proposals offline", async t => {
  const root = temporary(t), data = fixture(), prompts = [];
  const config = { ...options, model: "fixture", disclosure: 2, proposals: 2 };
  const propose = async request => {
    prompts.push(request);
    assert.doesNotMatch(JSON.stringify(request), /private-|external-|event-|issue-|pull-|2026-/);
    return prompts.length % 2 ? "not JSON" : JSON.stringify({ persona: "reviewer", select: ["town.review"] });
  };
  const first = await fitRepository(data, config, root, { propose });
  assert.equal(prompts.length, 2);
  assert.match(first.development.proposals[0].status, /Rejected/);
  assert.equal(first.development.proposals[1].status, "Selected");
  const { server, url } = await serveRepositoryFit(root);
  t.after(() => server.close());
  const read = async () => (await (await fetch(new URL("status", url))).json()).repositoryFit;
  const expected = first.development.proposals.map(({ round, request, status, text }) =>
    ({ round, kind: request.kind, number: request.proposal, status, text }));
  const view = await read();
  assert.deepEqual(view.proposals, expected);
  const statusPath = join(root, "repository-fit.json");
  writeFileSync(statusPath, JSON.stringify({ ...view, proposals: expected.map(({ round, status }) => ({ round, status })) }));
  const restored = await read();
  assert.deepEqual(restored.proposals, expected);
  assert.doesNotMatch(JSON.stringify(restored), /private-|weights|instruction|catalog/);
  assert.ok(first.development.trials.some(row => row.method === "spsa"));
  assert.ok(first.development.trials.every(row => row.global >= row.best));
  assert.doesNotMatch(JSON.stringify(first), /private-/);
  const repeated = await fitRepository(data, config, root, { replay: true, propose: async () => assert.fail("contacted provider") });
  assert.deepEqual(repeated, first);
  const resumed = await fitRepository(data, config, root, { propose: async () => assert.fail("missed proposal cache") });
  assert.deepEqual(resumed, first);
  data.events.find(e => e.verb === "review" && e.at > data.split).state = "COMMENTED";
  const second = await fitRepository(data, config, root, { propose });
  assert.deepEqual(second.development, first.development);
  assert.deepEqual(second.assignments, first.assignments);
  assert.notDeepEqual(second.holdout.target, first.holdout.target);
  assert.equal(prompts.length, 2, "later history must not trigger new proposals");
  const appended = { ...data, through: [at(696)], events: [...data.events,
    ...data.events.filter(e => e.at >= data.split).map(e => ({ ...e, id: `later-${e.id}`, item: `later-${e.item}`,
      ...e.issue && { issue: `later-${e.issue}` }, at: new Date(Date.parse(e.at) + 120 * 3600000).toISOString() }))] };
  const monitored = await fitRepository(appended, config, root, { propose: async () => assert.fail("reopened search") });
  assert.deepEqual(monitored.development, first.development);
  assert.deepEqual(monitored.holdout, second.holdout);
  assert.equal(monitored.drift[0].start, data.asOf);
});

test("uncached proposals use isolated Copilot sessions and a failed turn stops the fit", async t => {
  try { import.meta.resolve("@github/copilot-sdk"); } catch (error) {
    if (error.code !== "ERR_MODULE_NOT_FOUND") throw error;
    return t.skip("Run npm ci to test the optional Copilot SDK");
  }
  const { CopilotClient } = await import("@github/copilot-sdk");
  const root = temporary(t), data = fixture(), original = process.env.COPILOT_GITHUB_TOKEN;
  process.env.COPILOT_GITHUB_TOKEN = "fixture";
  t.after(() => {
    if (original === undefined) delete process.env.COPILOT_GITHUB_TOKEN;
    else process.env.COPILOT_GITHUB_TOKEN = original;
  });
  const config = { ...options, model: "fusion", disclosure: 2, proposals: 2, budget: 1, steps: 0 };
  const sessions = [], prompts = [], cleanup = [];
  t.mock.method(CopilotClient.prototype, "createSession", async settings => {
    const sessionId = sessions.push(settings);
    return {
      sessionId,
      async sendAndWait({ prompt }) {
        prompts.push(prompt);
        if (sessionId === 3) throw new Error("private-provider-diagnostic");
        return { data: { content: JSON.stringify({ persona: "reviewer", select: ["town.review"] }) } };
      },
      async abort() { cleanup.push(`abort-${sessionId}`); },
      async disconnect() { cleanup.push(`disconnect-${sessionId}`); },
    };
  });
  t.mock.method(CopilotClient.prototype, "deleteSession", async id => cleanup.push(`delete-${id}`));
  t.mock.method(CopilotClient.prototype, "stop", async () => cleanup.push("stop"));
  const first = await fitRepository(data, config, root);
  assert.equal(first.development.proposals[0].status, "Selected");
  const history = join(root, "history.json"), settings = join(root, "settings.json");
  writeFileSync(history, JSON.stringify(data));
  writeFileSync(settings, JSON.stringify(config));
  const human = await cli(["repository-fit", "--file", history, "--options", settings, "--registry", root, "--human"]);
  assert.match(human, /Round 1 · Proposal 1 .*town\.review.*\nRound 1 · Proposal 2 .*town\.review/);
  assert.deepEqual(prompts.map(p => JSON.parse(p).proposal), [1, 2]);
  assert.doesNotMatch(JSON.stringify([prompts, sessions]), /private-|external-|event-|issue-|pull-|2026-/);
  for (const session of sessions) {
    assert.equal(session.model, config.model);
    assert.deepEqual(session.availableTools, []);
    assert.equal(session.enableConfigDiscovery, false);
    assert.equal(session.onPermissionRequest().kind, "reject");
  }
  assert.deepEqual(cleanup, ["disconnect-1", "delete-1", "disconnect-2", "delete-2", "stop"]);
  await fitRepository(data, config, root, { replay: true });
  assert.equal(cleanup.length, 5);
  await assert.rejects(fitRepository(data, { ...config, model: "fixture" }, root), /Copilot inference failed/);
  assert.deepEqual(cleanup.slice(5), ["abort-3", "disconnect-3", "delete-3", "stop"]);
  const status = JSON.parse(readFileSync(join(root, "repository-fit.json"), "utf8"));
  assert.equal(status.phase, "Failed");
  assert.doesNotMatch(status.error, /private-provider-diagnostic/);
});

test("the read-only dashboard follows a numerical-only CLI fit without exposing profiles or model weights", async t => {
  const root = temporary(t), { server, url } = await serveRepositoryFit(root);
  t.after(() => server.close());
  const read = async () => (await (await fetch(new URL("status", url))).json()).repositoryFit;
  assert.equal((await read()).phase, "Waiting");
  const path = join(root, "history.json"), settings = join(root, "options.json");
  writeFileSync(path, JSON.stringify(fixture()));
  writeFileSync(settings, JSON.stringify({ ...options, budget: 1, steps: 0, rounds: 5 }));
  const result = await cli(["repository-fit", "--registry", root, "--file", path, "--options", settings]);
  const view = await read();
  assert.equal(view.phase, "Complete");
  assert.equal(view.stop, "plateau");
  assert.equal(view.evaluation.finalist, result.holdout.evaluation.finalist.score.global);
  assert.deepEqual(view.best.slots, result.assignments.map(a => a.persona));
  assert.deepEqual(view.proposals, []);
  assert.doesNotMatch(JSON.stringify(view), /private-|weights/);
  assert.equal((await fetch(new URL("profiles.json", url))).status, 404);
  const badInput = ["repository-fit", "--registry", root, "--file", path];
  for (const invalid of ["private-alias", '{"private-alias":true}']) {
    writeFileSync(path, invalid);
    await assert.rejects(cli(badInput));
    const failed = await read();
    assert.equal(failed.phase, "Failed");
    assert.equal(failed.best, undefined);
    assert.doesNotMatch(JSON.stringify(failed), /private-alias/);
  }
});
