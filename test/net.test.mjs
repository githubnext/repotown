import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import C from "../public/engine/city.js";
import { hostPlayers } from "../src/engine/net/play.js";
import { pipelineSample } from "./fixtures/pipeline.mjs";
import { choice, decisionModel } from "./fixtures/decisions.mjs";
import { createAssessmentTrace } from "../src/engine/net/assessment-trace.js";

const state = (extra = {}) => ({
  name: "octo-org/net",
  issues: [{ id: "i1", title: "one" }, { id: "i2" }, { id: "i3" }],
  pulls: [{ id: "p1", state: "open", size: 200 }],
  agents: [{ id: "a1", engine: "copilot" }],
  people: [{ id: "m", avatar: "mona", visits: ["p1", "i1"] }],
  ...extra,
});
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(ok, what = "condition") {
  for (const end = Date.now() + 2000; !ok();) {
    if (Date.now() > end) assert.fail(`timed out waiting for ${what}`);
    await wait(2);
  }
}
const frame = env => JSON.stringify({ cs: 1, ...env });
const ids = c => c.data().issues.map(i => i.id);

test("replicas receive current check receipts but cannot write receipts or requirements", () => {
  const server = C.createServer(state({ requiredChecks: [{ context: "integration", provider: "azure-pipelines" }],
    pulls: [{ id: "p1", review: "approved", work: { head: "rev" } }] }));
  try {
    const { checks } = server.world;
    assert.equal(C.normalize(server.data()).byId.get("p1").stack.ready, false);
    checks.publish({ ...checks.target("p1"), context: "integration", provider: "azure-pipelines", execution: "e",
      status: "completed", conclusion: "success", requestedAt: 1, startedAt: 2, completedAt: 3 });
    const replica = C.normalize(server.data()).byId.get("p1");
    assert.equal(replica.stack.ready, true);
    assert.deepEqual(replica.checkObservations, checks.observations("p1"));
    let seq = 0;
    for (const [key, value] of [["repo", { requiredChecks: [] }], ["pulls/p1", { checkObservations: [] }],
      ["pulls/p1", { state: "merged", work: { head: "other" } }]])
      assert.throws(() => server.transact({ clientId: "replica", seq: ++seq, ops: [{ op: "merge", key, value }] }),
        { status: "PERMISSION_DENIED" });
  } finally { server.close(); }
});

function benchmark(...args) {
  const runner = fileURLToPath(new URL("./random-town.bench.mjs", import.meta.url));
  return JSON.parse(execFileSync(process.execPath, [runner, ...args], { encoding: "utf8" }));
}

test("random-town probes include replicas beyond the first map and exclude warmup", () => {
  const report = benchmark("--rounds", "2");
  assert.equal(report.replicas, 20);
  assert.equal(report.transactions, 40);
  assert.equal(report.simulatedMs, 200);
  for (const key of ["roundMs", "serverStepMs", "serverFlushMs", "clientPredictMs", "clientReceiveMs", "clientAdvanceMs",
    "upstreamBytes", "downstreamBytes"]) {
    const { p50, p95, max } = report.probes[key];
    assert.ok(0 <= p50 && p50 <= p95 && p95 <= max && Number.isFinite(max), key);
  }
  // Each writer sends a transaction and credit, then receives a reply and a delta.
  assert.equal(report.probes.upstreamFrames.p50, 2 * report.replicas);
  assert.equal(report.probes.downstreamFrames.p50, 2 * report.replicas);
});

test("the random-town month runs every calendar tick with daily replication and no warmup", () => {
  const report = benchmark("--month", "--repos", "1");
  assert.equal(report.warmup, 0);
  assert.equal(report.rounds, C.economy.days);
  assert.equal(report.ticksPerRound, C.economy.dayLength * 30);
  assert.equal(report.simulatedMs, C.economy.days * C.economy.dayLength * 1000);
  assert.equal(report.transactions, report.replicas * C.economy.days);
});

test("one client observes a mixed playbook month with travel, reviews, flaky CI and manual work", () => {
  const report = benchmark("--playbooks", "mixed", "--repos", "4");
  assert.equal(report.replicas, 1);
  assert.equal(report.transactions, C.economy.days);
  const { standard, paired, manual, "slow-ci": slow } = report.policies;
  for (const group of [standard, paired, slow, manual]) {
    assert.equal(group.npcs, 6);
    assert.ok(group.issues >= 10);
    assert.ok(group.stats.travelSeconds > 0 && group.stats.merges > 0);
    assert.equal(group.stats.submissions, group.stats.merges + group.openPulls);
  }
  assert.ok(paired.stats.reviews >= 2 * paired.stats.merges);
  assert.ok(slow.stats.prFlakes > 0);
  // Flakes stay red without a rerun, so repairs come from review findings, which any one repo may lack.
  assert.ok([standard, paired, slow, manual].some(group => group.stats.repairs > 0));
  assert.equal(slow.stats.retries, 0);
  assert.ok(standard.stats.calls > 0);
  assert.equal(manual.stats.calls, 0);
  assert.ok(manual.stats.meetingSeconds > standard.stats.meetingSeconds);
});

test("large check matrices preserve the merge event and disclose omitted job receipts", () => {
  const server = C.createServer(state());
  try {
    const cuts = [];
    server.watch({ clientId: "observer" }, d => cuts.push(d));
    const jobChecks = Array.from({ length: 64 }, (_, i) => ({ workflow: "ci", job: "test", head: "rev1",
      execution: `run:1/job/${i}`, conclusion: "success" }));
    server.world.emit("pull:merged", { id: "p1", gate: { checks: "success", jobChecks, jobCount: jobChecks.length } });
    server.step().flush();
    const merge = cuts.at(-1).events.find(e => e.type === "pull:merged");
    assert.deepEqual(merge.gate, { checks: "success", jobCount: 64, jobChecks: [] });
  } finally {
    server.close();
  }
});

test("authoritative playbooks require both server opt-in and explicit assignments", () => {
  const ordinary = C.createServer(state()), opted = C.createServer(state(), {}, { playbooks: true });
  try {
    assert.equal(ordinary.world.playbooks, null);
    const cuts = [];
    opted.watch({ clientId: "observer" }, d => cuts.push(d));
    opted.step();
    const board = opted.world.playbooks;
    assert.equal(board.snapshot(), null);
    board.enable(C.playbooks[0], ["m"]);
    opted.step().flush();
    assert.ok(board.snapshot());
    assert(cuts[0].full && cuts.every(d => !("architecture" in d)));
  } finally {
    ordinary.close();
    opted.close();
  }
});

const codeIssues = C.playbooks.find(book => book.id === "town.code");
const issueTown = () => ({
  name: "test/test", host: false,
  issues: [{ id: "a" }, { id: "b", title: "Blocked checkout" }, { id: "c" }, { id: "closed", state: "closed" }],
  people: [{ id: "m", avatar: "mona", script: "idle" }, { id: "d", avatar: "ducky", script: "idle" }],
});
const issueClient = (ask, limits = {}) => ({ listModels: async () => [decisionModel(limits)], ask });
const answerIssues = request => {
  const index = request.context.value.find(row => row.title === "Blocked checkout")?.index;
  return { answers: request.questions.map(({ name }) =>
    choice(name, name.endsWith(`_${index}`) ? "YES" : "UNKNOWN")).reverse() };
};
const issueClaims = board => board.snapshot().trace.filter(event => event.type === "claimed");
const informedCode = structuredClone(codeIssues);
informedCode.id = "test.informed";
informedCode.contributes[1].rule.townbyte = `offer = event_issue_impact == 1
priority = event_priority`;

test("one watched city publishes facts that only opted-in TownByte rules consume", async t => {
  const requests = [];
  const server = C.createServer(issueTown(), { simulation: { meetings: [] } }, {
    playbooks: true, issueDecisions: issueClient(async request => { requests.push(request); return answerIssues(request); }),
  });
  t.after(() => server.close());
  const board = server.world.playbooks;
  server.watch({ clientId: "one" }, () => {});
  server.watch({ clientId: "two" }, () => {});
  board.enable(codeIssues, ["d"]);
  board.enable(informedCode, ["m"]);
  assert.equal(board.status("d").todo[0].target, "a");
  board.preview(informedCode, ["m"]);
  await wait(0);
  assert.equal(requests.length, 0);
  server.step();
  assert.deepEqual(issueClaims(board).map(e => [e.owner, e.target]), [["d", "a"]]);
  await wait(0);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].model, "test-decisions");
  assert.equal(requests[0].context.kind, "json");
  assert.deepEqual(requests[0].context.value.map(row => row.title), ["a", "Blocked checkout", "c"]);
  assert.deepEqual(requests[0].questions[0].options.map(o => o.value), ["YES", "NO", "UNKNOWN"]);
  assert.equal(requests[0].questions[0].kind, "choice");
  assert.equal(requests[0].questions.length, 6);
  server.step();
  const claims = issueClaims(board);
  assert.deepEqual(claims.map(e => [e.owner, e.target]), [["d", "a"], ["m", "b"]]);
  for (let i = 0; i < 3000 && !server.model.entities.some(e => e.closes === "b"); i++) server.step();
  assert.equal(server.data().pulls.find(p => p.closes === "b")?.author, "mona");
  assert.equal(requests.length, 1);
});

test("opted-in assessments update TownByte after issue evidence changes", async t => {
  const data = { ...issueTown(), issues: [{ id: "b", title: "Blocked checkout", body: "Please fix it." }] };
  const requests = [], recorder = createAssessmentTrace();
  const server = C.createServer(data, { simulation: { meetings: [] } }, {
    playbooks: true,
    assessments: {
      decisionIds: ["issue.agent-suitability"], timeoutMs: 1000, budget: 4, concurrency: 1, recorder,
      provider: { id: "rules", async evaluate({ evidence }) {
        requests.push(evidence);
        return { status: "answered", answer: evidence.body.includes("acceptance") ? "SUITABLE" : "UNSUITABLE" };
      } },
    },
  });
  t.after(() => server.close());
  const updates = [];
  server.watch({ clientId: "player" }, update => updates.push(update));
  const book = structuredClone(codeIssues);
  book.id = "test.assessment";
  book.contributes[1].rule.townbyte = `offer = event_issue_agent_suitability_available == 1 and event_issue_agent_suitability_fresh == 1 and event_issue_agent_suitability == 1
priority = event_priority`;
  server.world.playbooks.enable(book, ["d"]);
  server.step();
  await until(() => requests.length === 1);
  await wait(0);
  server.step();
  assert.deepEqual(issueClaims(server.world.playbooks), []);
  server.transact({ clientId: "player", seq: 1, ops: [{ op: "merge", key: "issues/b",
    value: { body: "Add acceptance criteria: show the checkout error and test it." } }] });
  server.flush();
  assert.deepEqual(updates.at(-1).decisions.entities, []);
  assert.deepEqual(updates.at(-1).decisions.coverage, { eligible: 1, available: 0 });
  server.step();
  await until(() => requests.length === 2);
  await wait(0);
  server.step();
  assert.equal(issueClaims(server.world.playbooks)[0].target, "b");
  assert.equal(requests[1].body, "Add acceptance criteria: show the checkout error and test it.");
  const inspection = server.world.playbooks.inspect("b");
  assert.ok(inspection.assessments);
  const assessment = inspection.assessments["issue.agent-suitability"];
  assert.equal(assessment.answer, "SUITABLE");
  assert.equal(assessment.provider, "rules");
  assert.equal(assessment.definitionVersion, 1);
  assert.deepEqual(assessment.evidenceFields, ["title", "body", "labels"]);
  assert.doesNotMatch(JSON.stringify(assessment), /checkout error/);
  const evaluation = inspection.assessmentRules.find(row => row.rule.startsWith("test.assessment/"));
  assert.equal(evaluation.offered, true);
  assert.ok(evaluation.inputs.some(input => input.input === "event_issue_agent_suitability" && input.value === 1));
  const npcEvaluation = server.world.playbooks.status("d").assessmentRules.find(row => row.target === "b");
  assert.equal(npcEvaluation.previewSelected, false);
  const metrics = server.assessmentMetrics();
  assert.equal(metrics.calls, 2);
  assert.equal(metrics.statuses.answered, 2);
  server.flush();
  const published = updates.at(-1).decisions;
  assert.equal(published.entities[0].assessments[0].answer, "SUITABLE");
  assert.ok(published.entities[0].rules.some(row => row.rule === "test.assessment/code"));
  assert.doesNotMatch(JSON.stringify(published), /checkout error/);
  const { port1, port2 } = new MessageChannel();
  server.serve(port2);
  const client = C.connect(port1, { id: "observer" });
  t.after(() => { client.close(); port1.close(); port2.close(); });
  await client.ready;
  assert.equal(client.decisions.entities[0].assessments[0].answer, "SUITABLE");
  assert.ok(Object.isFrozen(client.decisions));
  const trace = recorder.export();
  assert.equal(trace.entries.length, 2);
  assert.equal(trace.consumptions.length, 1);
  assert.deepEqual({ actorId: trace.consumptions[0].actorId, entityId: trace.consumptions[0].entityId,
    policy: trace.consumptions[0].policy, action: trace.consumptions[0].action },
  { actorId: "d", entityId: "b", policy: "test.assessment/code", action: "code" });
  assert.equal(metrics.consumption.issue, 1);
  assert.notEqual(trace.entries[0].evidenceFingerprint, trace.entries[1].evidenceFingerprint);
  assert.ok(trace.entries.every(row => row.requestedAt <= row.availableAt));
  assert.doesNotMatch(JSON.stringify(trace), /checkout error/);

  const replay = C.createServer(data, { simulation: { meetings: [] } }, {
    playbooks: true, assessments: { mode: "recorded", decisionIds: ["issue.agent-suitability"], trace },
  });
  t.after(() => replay.close());
  const replayErrors = [];
  replay.world.on("playbook:triage-error", event => replayErrors.push(event.message));
  replay.watch({ clientId: "player" }, () => {});
  replay.world.playbooks.enable(book, ["d"]);
  replay.step();
  replay.step();
  assert.deepEqual(issueClaims(replay.world.playbooks), []);
  replay.transact({ clientId: "player", seq: 1, ops: [{ op: "merge", key: "issues/b",
    value: { body: "Add acceptance criteria: show the checkout error and test it." } }] });
  replay.step();
  replay.step();
  assert.equal(issueClaims(replay.world.playbooks)[0].target, "b");
  assert.deepEqual(replayErrors, []);
  const replayChannel = new MessageChannel();
  replay.serve(replayChannel.port2);
  const replayClient = C.connect(replayChannel.port1, { id: "replay-observer" });
  t.after(() => { replayClient.close(); replayChannel.port1.close(); replayChannel.port2.close(); });
  await replayClient.ready;
  assert.equal(replayClient.decisions.entities[0].assessments[0].answer, "SUITABLE");
  assert.equal(replayClient.decisions.metrics, null);
});

test("review playbooks consume only available pull request assessments", async t => {
  const observations = [];
  const data = { name: "test/review", host: false,
    branch: { files: [{ path: "login.js", content: "old" }] },
    issues: [{ id: "i", title: "Fix login", body: "Show an error on failure." }],
    pulls: [{ id: "p", title: "Fix login", body: "Add an error message.", closes: "i",
      checks: "success", files: [{ path: "login.js", content: "new" }] }],
    people: [{ id: "d", avatar: "ducky", script: "idle" }] };
  const server = C.createServer(data, { simulation: { meetings: [] } }, { playbooks: true,
    assessments: { decisionIds: ["review.intent-alignment"], timeoutMs: 1000, budget: 2, concurrency: 1,
      provider: { id: "rules", async evaluate({ evidence }) {
        observations.push(evidence);
        return { status: "answered", answer: "YES" };
      } } },
  });
  t.after(() => server.close());
  server.watch({ clientId: "player" }, () => {});
  const book = structuredClone(C.playbooks.find(item => item.id === "town.review"));
  book.id = "test.review-assessment";
  book.contributes.find(item => item.point === "simulation.rules").rule.townbyte =
    "offer = event_review_intent_alignment_available == 1 and event_review_intent_alignment == 1\npriority = event_priority";
  server.world.playbooks.enable(book, ["d"]);
  server.step();
  await until(() => observations.length === 1);
  await wait(0);
  server.step();
  assert.equal(issueClaims(server.world.playbooks)[0].target, "p");
  assert.deepEqual(observations[0].changedFiles, ["login.js"]);
});

test("triage drops changed evidence and does not re-query within the city cooldown", async t => {
  const requests = [];
  const server = C.createServer(issueTown(), {}, { playbooks: true,
    issueDecisions: issueClient(request => new Promise(resolve => requests.push({ request, resolve }))),
  });
  t.after(() => server.close());
  server.watch({ clientId: "player" }, () => {});
  const board = server.world.playbooks;
  board.enable(informedCode, ["d"]);
  server.step();
  await wait(0);
  server.transact({ clientId: "player", seq: 1, ops: [{ op: "merge", key: "issues/b", value: { title: "Resolved" } }] });
  requests[0].resolve(answerIssues(requests[0].request));
  await wait(0);
  server.step();
  await wait(0);
  assert.deepEqual(issueClaims(board), []);
  assert.equal(requests.length, 1);
});

test("a city caps intelligence at 400 questions and never pauses normal placement", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const requests = [], errors = [];
  const server = C.createServer({ ...issueTown(),
    issues: Array.from({ length: 201 }, (_, i) => ({ id: `backlog${i}`, work: { unplaced: true } })),
  }, { simulation: { developers: { m: { role: "pm" } }, meetings: [] } }, {
    playbooks: true, issueDecisions: issueClient((request, { signal }) => {
      requests.push({ request, signal });
      return new Promise(() => {});
    }),
  });
  t.after(() => server.close());
  server.world.on("playbook:triage-error", e => errors.push(e));
  server.watch({ clientId: "player" }, () => {});
  const board = server.world.playbooks;
  board.enable(C.playbooks.find(book => book.id === "town.place"), ["m"]);
  server.step();
  await new Promise(setImmediate);
  assert.equal(issueClaims(board)[0].action, "place");
  assert.equal(requests[0].request.questions.length, 400);
  t.mock.timers.tick(2000);
  await new Promise(setImmediate);
  assert.equal(requests[0].signal.aborted, true);
  server.step();
  assert.equal(issueClaims(board)[0].action, "place");
  assert.equal(errors.length, 1);
  assert.equal(requests.length, 1);
});

test("unwatched cities claim normally without inference and real repository data cannot opt in", async t => {
  const options = { playbooks: true, issueDecisions: issueClient(t.mock.fn(answerIssues)) };
  assert.throws(() => C.createServer(state(), {}, options), { status: "INVALID_ARGUMENT" });
  const server = C.createServer(issueTown(), {}, options);
  t.after(() => server.close());
  server.world.playbooks.enable(codeIssues, ["d"]);
  server.step();
  await wait(0);
  assert.equal(issueClaims(server.world.playbooks)[0].target, "a");
  assert.equal(options.issueDecisions.ask.mock.callCount(), 0);
});

test("an empty decision catalog reports the problem without pausing NPC work or calling a model", async t => {
  const ask = t.mock.fn(), errors = [];
  const server = C.createServer(issueTown(), {}, {
    playbooks: true, issueDecisions: { listModels: async () => [], ask },
  });
  t.after(() => server.close());
  server.world.on("playbook:triage-error", e => errors.push(e.message));
  server.watch({ clientId: "player" }, () => {});
  server.world.playbooks.enable(codeIssues, ["d"]);
  server.step();
  await wait(0);
  server.step();
  assert.match(errors[0], /no decision models/);
  assert.equal(ask.mock.callCount(), 0);
  assert.equal(issueClaims(server.world.playbooks)[0].target, "a");
});

test("a small decision model defers whole issues to the next refresh without extra calls", async t => {
  t.mock.timers.enable({ apis: ["Date"] });
  const requests = [];
  const server = C.createServer(issueTown(), {}, {
    playbooks: true, issueDecisions: issueClient(async request => {
      requests.push(request);
      return answerIssues(request);
    }, { maxQuestions: 3 }),
  });
  t.after(() => server.close());
  server.watch({ clientId: "player" }, () => {});
  server.step();
  await wait(0);
  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0].questions.map(q => q.name), ["impact_0", "ready_0"]);
  t.mock.timers.tick(15 * 60_000);
  server.step();
  await wait(0);
  assert.deepEqual(requests.map(r => r.context.value.map(row => row.title)), [["a"], ["Blocked checkout"]]);
});

// A server with clients on real MessageChannels; sync() flushes deltas and waits until every client has them.
/** @param {{data?: object, game?: string | object, replay?: boolean, clients?: string[], clock?: () => number, delay?: number}} [settings] */
async function setup({ data = state(), game, replay = false, clients = ["a", "b"], ...options } = {}) {
  const server = C.createServer(data, game, { replay }), ports = [];
  const list = clients.map(id => {
    const { port1, port2 } = new MessageChannel();
    server.serve(port2); ports.push(port1, port2);
    return C.connect(port1, { id, ...options });
  });
  await Promise.all(list.map(c => c.ready));
  const sync = async () => {
    await wait(5); server.flush();
    await until(() => list.every(c => c.revision === server.revision), "clients to reach the server revision");
    await wait(5);
  };
  const close = () => { for (const c of list) c.close(); server.close(); for (const p of ports) p.close(); };
  return { server, clients: list, sync, close };
}

test("card snapshots and deltas converge without leaking hands, and reconnect on the independent city clock", async t => {
  const { server, clients: [a, b], close } = await setup({ data: state({ host: false }) });
  t.after(close);
  const owner = a.cardGames, observer = b.cardGames, errors = [], signals = [];
  server.world.on("cards:signal", event => signals.push(event.value));
  const access = await owner.start({ game: "workshop:intervention" });
  const guest = { id: access.id }, failed = error => errors.push(error);
  const received = [], observed = [];
  const stop = owner.watch(access, next => received.push(next), failed);
  observer.watch(guest, next => observed.push(next), failed);
  await until(() => received.length && observed.length);
  let mine = received[0], theirs = observed[0];
  assert.equal(mine.players[0].zones.hand.length, 4);
  assert.deepEqual(theirs.players.map(p => p.zones.hand), [{ count: 4 }, { count: 4 }]);
  assert.deepEqual(theirs.legal, []);
  assert.equal(theirs.seed, undefined);
  const { time } = server.world;
  server.advance(1);
  assert.ok(server.world.time > time);
  assert.equal(mine.revision, 0);
  const cmd = { ...mine.legal[0], seat: 0, id: "intent", revision: 0 };
  await assert.rejects(observer.submit(guest, cmd), /Not your/);
  const before = server.world.time;
  const requests = await Promise.allSettled([cmd, cmd, { ...cmd, id: "concurrent" }].map(c => owner.submit(access, c)));
  assert.deepEqual(requests.map(r => r.status), ["fulfilled", "fulfilled", "rejected"]);
  assert.equal(server.world.time, before);
  await until(() => received.at(-1).revision === 2 && observed.at(-1).revision === 2);
  mine = received.at(-1);
  theirs = observed.at(-1);
  assert.deepEqual(theirs.history, mine.history);
  assert.equal(theirs.players[0].zones.hand.count, 3);
  assert.equal(theirs.players[0].score, 2);
  server.step();
  assert.deepEqual(signals, [3, 3]);
  stop();
  const recovered = await new Promise((resolve, reject) => owner.watch(access, resolve, reject));
  assert.deepEqual(recovered.players, mine.players);
  assert.deepEqual(recovered.history, mine.history);
  assert.deepEqual(errors, []);
  await owner.close(access);
});

test("only the host can opt into a child session; it cannot see the human hand", async t => {
  const seen = [];
  const server = C.createServer(state({ host: false }), {}, {
    cardChild: async view => { seen.push(view); return view.legal[0]; },
  });
  const { port1, port2 } = new MessageChannel();
  server.serve(port2);
  const client = C.connect(port1);
  t.after(() => { client.close(); server.close(); port1.close(); port2.close(); });
  await client.ready;
  const request = { game: "workshop:pairs", players: ["child", "human"] };
  await assert.rejects(client.cardGames.start(request), /controllers/);
  const access = server.cardGames.start(request);
  const updates = [];
  client.cardGames.watch(access, view => updates.push(view), assert.fail);
  await until(() => updates.at(-1)?.revision === 1);
  assert.equal(seen.length, 1);
  assert.deepEqual(seen[0].players[1].zones.hand, { count: 4 });
  assert.ok(!("token" in seen[0]));
  assert.equal(updates.at(-1).seat, 1);
  assert.equal(updates.at(-1).active, 1);
  await client.cardGames.close(access);
});

test("clients predict their own transactions and converge on the server state", async () => {
  const { server, clients: [a, b], sync, close } = await setup();
  try {
    assert.deepEqual(a.data(), server.data());
    assert.equal(a.model.byId.get("i1").label, "one");
    const done = a.transact([{ op: "put", key: "issues/i4", value: { title: "four" } }]);
    // Client-side prediction: visible at once, before the server answers.
    assert.deepEqual(ids(a), ["i1", "i2", "i3", "i4"]);
    assert.ok(a.model.byId.has("i4") && a.plan.lots.has("i4"));
    assert.equal(a.pending, 1);
    assert.deepEqual(ids(b), ["i1", "i2", "i3"]);
    assert.deepEqual(await done, { seq: 1, revision: 2 });
    await sync();
    assert.equal(a.pending, 0);
    assert.deepEqual(a.data(), server.data());
    assert.deepEqual(b.data(), server.data());
    // Confirmed buildings stand exactly on the server's lots.
    for (const c of [a, b]) for (const [id, lot] of server.world.plan.lots) {
      if (["issue", "pull", "run", "agent"].includes(lot.kind)) assert.deepEqual([c.plan.lots.get(id).bx, c.plan.lots.get(id).bz, c.plan.lots.get(id).slot], [lot.bx, lot.bz, lot.slot], id);
    }
  } finally { close(); }
});

test("repository stars survive snapshots and updates, including zero", async () => {
  const { server, clients: [a], sync, close } = await setup({ clients: ["a"], data: state({ stars: 7 }) });
  try {
    assert.equal(a.model.stars, 7);
    await a.transact([{ op: "merge", key: "repo", value: { stars: 0 } }]);
    await sync();
    assert.equal(C.toState(server.world.model).stars, 0);
    assert.equal(a.model.stars, 0);
    await assert.rejects(a.transact([{ op: "merge", key: "repo", value: { stars: -1 } }]), /stars/);
  } finally { close(); }
});

test("world feature switches reach replicas with matching models and riverless layouts", async () => {
  const { server, clients: [client], sync, close } = await setup({
    clients: ["a"], game: { features: { dependencies: false, releases: false, issues: false, editor: false } },
    data: state({ dependencies: [{ id: "dep" }], releases: [{ id: "rel", tag: "v1" }] }),
  });
  try {
    assert.deepEqual(client.plan.features, server.world.game.features);
    assert.equal(client.plan.river, null);
    assert.equal(client.model.byId.has("i1"), false);
    await client.transact([{ op: "put", key: "issues/new", value: { title: "Hidden" } }]);
    await sync();
    assert.equal(client.model.byId.has("new"), false);
    assert.equal(server.world.model.byId.has("new"), false);
    assert.equal(client.plan.river, null);
  } finally { close(); }
});

test("queue rows and server dispatches reach replicas", async () => {
  const data = state({ queues: [{ id: "q", items: [{ id: "work", target: "i1" }] }] });
  const { server, clients: [a], sync, close } = await setup({ clients: ["a"], data });
  try {
    assert.equal(a.model.byId.get("q").count, 1);
    assert.ok(server.world.dispatchWork("q", "work", "a1"));
    server.step();
    await sync();
    assert.equal(a.model.byId.get("q").state, "empty");
    assert.deepEqual(a.data().queues, server.data().queues);
  } finally { close(); }
});

test("town weather travels on Watch without client simulation", async () => {
  const { server, clients: [a], sync, close } = await setup({ game: { seed: 3 } });
  try {
    assert.equal(a.weather, server.world.weather);
    assert.ok(!("setWeather" in a));
    server.world.setWeather(server.world.weather === "storm" ? "rain" : "storm");
    server.step();
    await sync();
    assert.equal(a.weather, server.world.weather);
  } finally { close(); }
});

test("production travels on Watch independently of row revisions, without client simulation", async () => {
  const data = { people: [{ id: "m", avatar: "mona", script: "developer" }], deployments: [{ id: "site", status: "success" }] };
  const game = { seed: 3, production: { weather: "clear" } };
  const { server, clients: [a, b], sync, close } = await setup({ data, game });
  try {
    const sent = [];
    server.watch({ clientId: "observer" }, d => sent.push(d));
    assert.equal(a.production.weather, "clear");
    assert.deepEqual(a.production, server.world.production);
    assert.ok(!("productionTruth" in a) && !("setWeather" in a));
    const revision = a.revision;
    server.world.setWeather("storm");
    server.advance(0.25);
    assert.equal(server.world.production.weather, "storm");
    assert.equal(a.production.weather, "clear", "a replica waits for the server's next sample");
    server.flush();
    await until(() => a.production.weather === "storm" && b.production.weather === "storm", "same-revision production updates");
    assert.equal(a.revision, revision);
    assert.deepEqual(a.production, server.world.production);
    assert.deepEqual(b.production, a.production);
    assert.ok(!("faults" in a.production));
    await a.transact([{ op: "merge", key: "repo", value: { stars: 1 } }]);
    await sync();
    assert.deepEqual(sent[1].production, a.production);
    assert.ok(!("production" in sent[2]), "unrelated edits do not resend an unchanged sample");
    await a.transact([{ op: "delete", key: "deployments/site" }]);
    await sync();
    assert.equal(b.production, null, "deleting the airport clears the replica");
  } finally { close(); }
});

test("pipeline Watch coalesces by sent sample, without spending credit on unchanged cuts", () => {
  const server = C.createServer(state()), sent = [];
  let sample = pipelineSample();
  Object.defineProperty(server.world, "pipeline", { get: () => sample });
  const open = () => server.watch({ clientId: "slow" }, d => sent.push(d));
  try {
    const slow = open();
    for (let serial = 2; serial <= 7; serial++) {
      server.flush();
      sample = pipelineSample(serial, serial);
      server.flush();
    }
    assert.deepEqual(sent.map(d => d.pipeline.serial), [1, 2, 3, 4]);
    slow.ack();
    server.flush();
    assert.equal(sent.length, 5);
    assert.deepEqual(sent.at(-1).pipeline, sample);
    assert.ok(sent.every(d => d.revision === 1));
    slow.close();
    const reconnected = open();
    assert.equal(sent.at(-1).full, true);
    assert.deepEqual(sent.at(-1).pipeline, sample);
    sample = null;
    server.flush();
    assert.equal(sent.at(-1).pipeline, null);
    reconnected.close();
  } finally { server.close(); }
});

test("only the authoritative ecosystem resolves updates and replicates the resulting docks and PRs", async () => {
  const ecosystem = {
    repositories: [{ name: "octo-org/net", dependencies: [{ name: "parcel", range: "^1.0.0" }], policy: { mode: "automated" } }],
    packages: [{ name: "parcel", versions: [{ version: "1.0.0" }] }],
  };
  const server = C.createServer(state({ host: false }), { simulation: { ecosystem } });
  const { port1, port2 } = new MessageChannel();
  server.serve(port2);
  const client = C.connect(port1, { id: "island" });
  try {
    await client.ready;
    assert.equal(client.data().dependencies[0].version, "1.0.0");
    server.world.ecosystem.publish("parcel", { version: "1.1.0" }, "producer");
    server.step();
    server.flush();
    await until(() => client.data().pulls.length === 2, "dependency pull");
    assert.equal(client.data().dependencies[0].latest, "1.1.0");
    assert.equal(client.data().dependencies[0].version, "1.0.0");
    assert.equal(client.data().pulls[1].checks, "pending");
  } finally { client.close(); port2.close(); server.close(); }
});

test("only the authoritative town generates user demand and replicates its real lots", async () => {
  const adoption = { population: 20000, initialActive: 10000, reporting: 100, contribution: 100, quality: 20,
    cohorts: [{ id: "developer", need: "api", ability: 100, contribute: 100, report: 100 }] };
  const server = C.createServer(state({ host: false }), { seed: 17, step: .25, simulation: { adoption } }, { playbooks: true });
  const { port1, port2 } = new MessageChannel();
  server.serve(port2);
  const client = C.connect(port1, { id: "a" });
  try {
    await client.ready;
    server.world.playbooks.enable(C.playbooks[0], ["m"]);
    for (let i = 0; i < 80; i++) server.step();
    server.flush();
    const rows = server.world.playbooks.adoption().reports;
    assert.ok(rows.length > 0 && rows.some(r => r.pull));
    await until(() => rows.every(r => ids(client).includes(r.id)), "replicated reports");
    assert.deepEqual(ids(client), C.toState(server.world.model).issues.map(i => i.id));
    assert.deepEqual(client.data().pulls.map(p => p.id), C.toState(server.world.model).pulls.map(p => p.id));
    assert.equal("playbooks" in client, false);
  } finally { client.close(); port2.close(); server.close(); }
});

test("Watch exposes only the assigned board's public pipeline, not its private save", async () => {
  const server = C.createServer(state({ host: false }), { simulation: { explain: true, organization: {} } }, { playbooks: true });
  const { port1, port2 } = new MessageChannel();
  server.serve(port2);
  const client = C.connect(port1, { id: "a" });
  try {
    await client.ready;
    assert.equal(client.pipeline, null);
    const updates = [];
    client.on("pipeline:changed", () => updates.push(client.pipeline));
    server.world.playbooks.enable(C.playbooks[0], ["m"]);
    server.step().flush();
    await until(() => client.pipeline, "the first active pipeline");
    assert.deepEqual(client.pipeline, server.world.pipeline);
    assert.deepEqual(updates, [client.pipeline], "only the delivered replacement notifies");
    assert.equal(client.pipeline.stock.open, 1);
    assert.equal(client.pipeline.items[0].id, "p1");
    assert.ok(server.world.playbooks.organization().actors.some(a => a.id === "m"));
    assert.doesNotMatch(JSON.stringify(client.pipeline), /"(bugs|tickets|faults|explanation|prompt|quality|jobs|minds|motivation|commitments|edges)":/);
    assert.ok(Object.isFrozen(client.pipeline.stock));
    assert.equal("playbooks" in client, false);
  } finally { client.close(); port2.close(); server.close(); }
});

test("pipeline replacement is immutable, independent of event loss, prediction and repository revision", async () => {
  const { server, clients: [client], sync, close } = await setup({ clients: ["a"] });
  let sample = pipelineSample();
  Object.defineProperty(server.world, "pipeline", { get: () => sample });
  const cuts = [];
  client.on("pipeline:changed", e => cuts.push([client.pipeline, e.gap]));
  try {
    assert.equal(client.pipeline, null);
    server.flush();
    await until(() => cuts.length === 1);
    const first = client.pipeline;
    assert.deepEqual(cuts, [[sample, 0]]);
    assert.equal(client.revision, 1);
    assert.throws(() => { first.rows[0].gate.reason = "changed"; }, TypeError);
    assert.throws(() => { first.items[0].waits.push("changed"); }, TypeError);
    const pending = client.transact([{ op: "merge", key: "pulls/p1", value: { state: "closed" } }]);
    assert.equal(client.pipeline, first);
    await pending;
    await sync();
    assert.equal(client.pipeline, first);
    assert.equal(cuts.length, 1);
    sample = pipelineSample(5, 300);
    for (let i = 0; i < 270; i++) server.world.emit("activity", { i });
    server.step().flush();
    await until(() => cuts.length === 2);
    assert.deepEqual(cuts[1], [sample, 267]);
    assert.equal(client.pipelineGap, 267);
    assert.ok(client.errors.some(e => /267 pipeline decisions missing/.test(e.message)));
    assert.ok(client.errors.some(e => /server events dropped/.test(e.message)));
    sample = pipelineSample(6, 301);
    await sync();
    assert.equal(client.pipelineGap, 0, "overlapping suffix has no new loss");
    sample = null;
    await sync();
    assert.deepEqual(cuts.at(-1), [null, 0]);
  } finally { close(); }
});

test("invalid pipeline bounds fail the Watch before installing or notifying any part of that cut", async () => {
  const malformed = [
    sample => { sample.items = Array(129).fill(sample.items[0]); },
    sample => { sample.rows[0].seq++; },
    sample => { sample.rows[0].gate.reason = "🚦".repeat(33000); },
    sample => { sample.items[0].bugs = []; },
    sample => { sample.limited = true; },
  ];
  for (const corrupt of malformed) {
    const server = C.createServer(state()), { port1, port2 } = new MessageChannel();
    const client = C.connect(port1, { id: "a" });
    try {
      const send = p => port2.postMessage(frame({ k: "msg", id: 1, p }));
      const original = pipelineSample();
      server.watch({ clientId: "a" }, d => send({ ...d, pipeline: original }));
      await client.ready;
      const bad = pipelineSample(2, 2);
      corrupt(bad);
      send({ revision: 2, ack: 0, pipeline: bad, removed: ["pulls/p1"] });
      await until(() => !client.connected);
      assert.match(client.errors.at(-1).message, /invalid pipeline/);
      assert.deepEqual(client.pipeline, original);
      assert.equal(client.revision, 1);
      assert.ok(client.model.byId.has("p1"));
    } finally { client.close(); port2.close(); server.close(); }
  }
});

test("invalid assessment snapshots cannot partially replace a client state", async () => {
  const server = C.createServer(state()), { port1, port2 } = new MessageChannel();
  const client = C.connect(port1, { id: "a" });
  try {
    const send = p => port2.postMessage(frame({ k: "msg", id: 1, p }));
    const initial = { version: 1, entities: [], people: [], coverage: null, metrics: null };
    server.watch({ clientId: "a" }, delta => send({ ...delta, decisions: initial }));
    await client.ready;
    let changes = 0;
    client.on("decisions:changed", () => { changes++; });
    send({ revision: 2, ack: 0, removed: ["pulls/p1"],
      decisions: { ...initial, entities: Array(201).fill({}) } });
    await until(() => !client.connected);
    assert.match(client.errors.at(-1).message, /invalid decision intelligence/);
    assert.deepEqual(client.decisions, initial);
    assert.equal(client.revision, 1);
    assert.equal(changes, 0);
    assert.ok(client.model.byId.has("p1"));
  } finally { client.close(); port2.close(); server.close(); }
});

test("a full replacement resets the previous pipeline even if the field is absent", async () => {
  const server = C.createServer(state()), { port1, port2 } = new MessageChannel();
  const client = C.connect(port1, { id: "a" });
  try {
    const send = p => port2.postMessage(frame({ k: "msg", id: 1, p }));
    const images = [];
    server.watch({ clientId: "a" }, d => images.push(d));
    const [full] = images;
    send({ ...full, pipeline: pipelineSample(4, 42) });
    await client.ready;
    assert.equal(client.pipelineGap, 10);
    delete full.pipeline;
    send(full);
    await until(() => client.pipeline === null);
    assert.equal(client.pipelineGap, 0);
  } finally { client.close(); port2.close(); server.close(); }
});

test("protected merges and scenario policy edits reject the entire transaction, including staged events", () => {
  const data = state({ branch: { requireCI: true }, pulls: [{ id: "p1", state: "open", work: { requiredReviewers: 2 } }] });
  const server = C.createServer(data, { simulation: { mergeQueue: {} } }, { playbooks: true });
  const sent = [], events = [];
  server.watch({ clientId: "a" }, d => sent.push(d));
  server.world.on("staged", e => events.push(e));
  const edits = [
    ...[{ state: "merged" }, { base: "other" }, { repo: "other/repo" }, { work: { requiredReviewers: 0 } },
      { work: { reviewRoute: "none" } }, { work: { requireCI: false } }, { work: { responsePlan: { first: "bot", seconds: 0 } } }]
      .map(value => ({ op: "merge", key: "pulls/p1", value })),
    { op: "put", key: "pulls/p1", value: { state: "open" } },
    { op: "put", key: "pulls/new", value: { state: "merged" } },
    { op: "merge", key: "branch", value: { requireCI: null } },
    { op: "merge", key: "branch", value: { name: "other" } },
  ];
  try {
    const before = server.data();
    for (const [i, edit] of edits.entries()) {
      const ops = [{ op: "delete", key: "issues/i2" }, { op: "emit", type: "staged" }, edit];
      assert.throws(() => server.transact({ clientId: "a", seq: i + 1, ops }), { status: "PERMISSION_DENIED" });
    }
    assert.deepEqual(server.data(), before);
    server.step().flush();
    assert.equal(sent.at(-1).ack, edits.length);
    assert.equal(server.revision, 1);
    assert.deepEqual(events, []);
    server.transact({ clientId: "a", seq: edits.length + 1, ops: [{ op: "emit", type: "pull:merged", detail: { id: "p1" } }] });
    server.step();
    assert.equal(server.model.byId.get("p1").state, "open");
    server.world.update({ ...before, pulls: [{ id: "p1", state: "merged" }] });
    assert.equal(server.data().pulls[0].state, "merged", "a trusted replacement is still an observation");
  } finally { server.close(); }
});

test("Watch delivers initial work episodes and graph-only changes from repository edits", async () => {
  const data = { issues: [{ id: "bug" }], pulls: [{ id: "patch", closes: "bug" }], runs: [{ id: "ci", for: "patch" }] };
  const { server, clients: [a, b], sync, close } = await setup({ data });
  try {
    const initial = a.episodes();
    assert.deepEqual(initial.episodes, [[{ from: "patch", to: "bug", trait: "closes" }, { from: "ci", to: "patch", trait: "for" }]]);
    await a.transact([{ op: "put", key: "pulls/patch", value: { title: "Unrelated" } }]);
    await sync();
    assert.equal(a.episodes(), initial);
    const revision = a.revision;
    const updates = [];
    b.on("episodes:changed", () => updates.push(b.episodes()));
    const model = b.model;
    for (let i = 0; i < 35; i++) server.step();
    server.flush();
    await until(() => a.episodes().traits.length === 1 && b.episodes().traits.length === 1, "work graph refresh");
    assert.equal(a.revision, revision);
    assert.equal(b.model, model);
    assert.deepEqual(updates, [b.episodes()]);
    assert.deepEqual(b.episodes().episodes, [[{ from: "ci", to: "patch", trait: "for" }]]);
    assert.deepEqual(a.episodes(), server.world.episodes());
  } finally { close(); }
});

test("Watch publishes cached episode traits at the same revision and coalesces samples for slow watchers", async () => {
  const data = { agents: [
    { id: "report", engine: "copilot", workflow: { outputs: ["create-issue"] } },
    { id: "triage", engine: "copilot", workflow: { on: "issues", outputs: ["noop"] } },
  ] };
  const { server, clients: [a, b], sync, close } = await setup({ data, game: { economy: false } });
  const step = n => { for (let i = 0; i < n; i++) server.step(); };
  try {
    const sent = [];
    const slow = server.watch({ clientId: "slow" }, d => sent.push(d));
    assert.deepEqual(sent[0].episodes, { runs: 0, traits: [], episodes: [] });
    server.world.dispatch("report");
    step(10);
    await sync();
    assert.ok(!("episodes" in sent[1]));
    const revision = a.revision;
    step(25);
    server.flush();
    await until(() => a.episodes().runs === 1 && b.episodes().runs === 1, "same-revision sample");
    assert.equal(a.revision, revision);
    await a.transact([{ op: "merge", key: "repo", value: { stars: 1 } }]);
    await sync();
    assert.equal(sent.length, 4);
    assert.ok(!("episodes" in sent[3]));
    step(300);
    await sync();
    const graph = a.episodes();
    assert.equal(graph.episodes[0][0].trait, "issues");
    assert.ok(Object.isFrozen(graph.episodes[0][0]));
    assert.deepEqual(b.episodes(), graph);
    server.world.dispatch("report");
    step(300);
    await sync();
    assert.equal(sent.length, 4);
    assert.equal(a.episodes().episodes.length, 3);
    assert.deepEqual(a.episodes().traits, [
      { from: "report", to: "triage", trait: "issues", count: 2 },
      { from: "triage", to: "report-issue-2", trait: "for", count: 1 },
    ]);
    slow.ack();
    server.flush();
    assert.deepEqual(sent[4].episodes, a.episodes());
    server.watch({ clientId: "late" }, d => sent.push(d));
    assert.deepEqual(sent[5].episodes, a.episodes());
  } finally { close(); }
});

test("reusing deleted issue and pull IDs does not replay factory handoffs", () => {
  const server = C.createServer({ agents: [
    { id: "report", engine: "copilot", workflow: { outputs: ["create-issue", "create-pull-request"] } },
    { id: "triage", engine: "copilot", workflow: { on: "issues", outputs: ["noop"] } },
    { id: "review", engine: "copilot", workflow: { on: "pull_request", outputs: ["noop"] } },
  ] }, { economy: false });
  try {
    const step = () => { for (let i = 0; i < 300; i++) server.step(); };
    const handoffs = () => server.world.episodes().episodes.filter(([edge]) => edge.source != null);
    server.world.dispatch("report");
    step();
    const initial = handoffs();
    assert.equal(initial.flat().length, 2);
    const { issues, pulls } = server.data();
    const keys = [`issues/${issues[0].id}`, `pulls/${pulls[0].id}`];
    server.transact({ clientId: "a", seq: 1, ops: [
      ...["triage", "review"].map(id => ({ op: "merge", key: `agents/${id}`, value: { for: "" } })),
      ...keys.map(key => ({ op: "delete", key })),
    ] });
    server.transact({ clientId: "a", seq: 2, ops: keys.map(key => ({ op: "put", key, value: { title: "Manual" } })) });
    step();
    assert.equal(server.world.episodes().runs, 5);
    assert.deepEqual(handoffs(), initial);
  } finally { server.close(); }
});

test("external queue replacement and removal invalidate handoffs before the next tick", () => {
  const server = C.createServer({ queues: [{ id: "q", agent: "worker" }], agents: [
    { id: "producer", engine: "copilot", workflow: { outputs: ["enqueue"] } },
    { id: "worker", engine: "copilot", workflow: { outputs: ["noop"] } },
  ] }, { economy: false });
  try {
    const step = () => { for (let i = 0; i < 160; i++) server.step(); };
    let seq = 0;
    const replace = items => server.transact({ clientId: "a", seq: ++seq, ops: [{ op: "merge", key: "queues/q", value: { items } }] });
    for (const remove of [false, true]) {
      server.world.dispatch("producer", "q");
      step();
      const [item] = server.data().queues[0].items;
      if (remove) replace([]);
      replace([remove ? item : { ...item, title: "New work" }]);
      assert.ok(server.world.dispatchWork("q", item.id));
      step();
      assert.deepEqual(server.world.episodes().episodes, []);
    }
    assert.equal(server.world.episodes().runs, 4);
  } finally { server.close(); }
});

test("clients mirror the server's AI Credits economy", async () => {
  const data = state({ agents: [{ id: "a1", engine: "copilot", workflow: { on: "workflow_dispatch", outputs: ["create-issue"] } }] });
  const { server, clients: [a], sync, close } = await setup({ clients: ["a"], data });
  try {
    assert.deepEqual(a.economy(), server.world.economy());
    server.world.dispatch("a1");
    for (let i = 0; i < 80; i++) server.step();
    await sync();
    const courier = a.snapshot().npcs.find(n => n.carrying);
    assert.equal(courier.carrying.output, "create-issue");
    assert.equal(a.model.byId.has(courier.target), false);
    assert.equal(a.economy().pending, 0);
    assert.equal(a.economy().factories.a1.lastAic, server.world.workflowStatus("a1").lastAic);
    for (let i = 80; i < 200; i++) server.step();
    await sync();
    assert.equal(a.npc(courier.id), null);
    assert.equal(a.model.byId.get(courier.target).kind, "issue");
    assert.ok(server.world.economy().wallet < server.world.economy().budget, "the run cost AIC");
    assert.deepEqual(a.economy(), server.world.economy());
    assert.equal(a.data().issues.length, 4, "the workflow output reaches the client alongside the economy");
    assert.deepEqual(a.data(), server.data());
  } finally { close(); }
});

test("the snapshot clock does not drift when the simulation step does not divide the interval", t => {
  let ms = 0;
  t.mock.timers.enable({ apis: ["setInterval"] });
  t.mock.method(performance, "now", () => ms);
  const server = C.createServer(state(), { step: 0.03 }, { rate: 20 });
  const times = [];
  const watcher = server.watch({ clientId: "w" }, d => {
    if (!d.full) { times.push(ms); watcher.ack(); }
  });
  try {
    server.start();
    for (ms = 30; ms <= 300; ms += 30) {
      // Keep every broadcast observable even when no simulation tick is due.
      server.world.npc("m").x += 0.01;
      t.mock.timers.tick(30);
    }
    assert.deepEqual(times, [60, 120, 150, 210, 270, 300]);
    assert.equal(server.world.frame, 5);
  } finally { server.close(); }
});

test("simulation edits participate in revisions and survive concurrent client writes", async () => {
  const { server, clients: [a, b], sync, close } = await setup();
  try {
    const rev = a.revision;
    server.world.editIssue("i1", { title: "edited in town" });
    const id = server.world.fileIssue({ title: "new in town", about: "i2" });
    await assert.rejects(a.transact([{ op: "merge", key: "issues/i1", value: { title: "stale" }, rev }]), { status: "ABORTED" });
    await b.transact([{ op: "merge", key: "issues/i3", value: { title: "three" }, rev }]);
    await sync();
    assert.equal(server.model.byId.get("i1").label, "edited in town");
    assert.equal(a.model.byId.get(id).label, "new in town");
    assert.ok(b.data().flows.some(f => f.from === id && f.to === "i2"));
    assert.deepEqual(a.data(), server.data());
    assert.deepEqual(b.data(), server.data());
    await a.transact([{ op: "delete", key: `flows/${id}>i2` }, { op: "delete", key: `issues/${id}` }]);
    await sync();
    assert.equal(server.model.byId.has(id), false);
    assert.equal(b.model.byId.has(id), false);
  } finally { close(); }
});

test("release rows sync with derived Shipyard docks on the riverbank", async () => {
  const { server, clients: [a, b], sync, close } = await setup({ data: state({ releases: [{ id: "ship", tag: "v1", state: "prerelease" }] }) });
  try {
    await a.transact([{ op: "merge", key: "releases/ship", value: { state: "published", assets: 2 } }]);
    await sync();
    assert.equal(b.model.byId.get("ship").state, "published");
    assert.equal(b.model.byId.get("ship").assets, 2);
    assert.deepEqual(b.plan.lots.get("ship"), server.world.plan.lots.get("ship"));
  } finally { close(); }
});

test("deployment rows sync airport lots and updated site links", async () => {
  const { server, clients: [a, b], sync, close } = await setup({ data: state({ deployments: [{ id: "site", environment: "github-pages", status: "running" }] }) });
  try {
    const lot = server.world.plan.lots.get("site");
    assert.deepEqual(a.plan.lots.get("site"), lot);
    await a.transact([{ op: "merge", key: "deployments/site", value: { status: "success", url: "https://docs.example.org/" } }]);
    await sync();
    assert.equal(b.model.byId.get("site").state, "success");
    assert.equal(b.model.byId.get("site").url, "https://docs.example.org/");
    assert.deepEqual(b.plan.lots.get("site"), lot);
  } finally { close(); }
});

test("ordinary multiplayer omits advisories and rejects advisory writes before prediction and on the server", async () => {
  const { server, clients: [a], close } = await setup({ data: state({ advisories: [{ id: "notice" }] }) });
  try {
    assert.equal(a.model.byId.has("notice"), false);
    const ops = [{ op: "put", key: "advisories/notice", value: { state: "draft" } }];
    const pending = a.transact(ops);
    assert.equal(a.pending, 0);
    await assert.rejects(pending, { status: "PERMISSION_DENIED" });
    assert.throws(() => server.transact({ clientId: "direct", seq: 1, ops }), { status: "PERMISSION_DENIED" });
  } finally { close(); }
});

test("only the replay driver can replicate advisory state and lots", async () => {
  const { server, clients: [a, b], sync, close } = await setup({ replay: true, data: state({ advisories: [{ id: "notice", state: "draft" }] }) });
  try {
    assert.equal(a.model.byId.get("notice").state, "draft");
    const ops = [{ op: "merge", key: "advisories/notice", value: { state: "published" } }];
    await assert.rejects(a.transact(ops), { status: "PERMISSION_DENIED" });
    server.transact({ clientId: "replay", seq: 1, ops });
    await sync();
    assert.equal(b.model.byId.get("notice").state, "published");
    assert.deepEqual(b.plan.lots.get("notice"), server.world.plan.lots.get("notice"));
  } finally { close(); }
});

test("dependencies sync with derived river berths between server and clients", async () => {
  const { server, clients: [a], sync, close } = await setup({ data: state({ dependencies: [{ id: "lodash", version: "4.17.20", latest: "4.17.21", ecosystem: "npm" }] }) });
  try {
    assert.deepEqual(a.data().dependencies, server.data().dependencies);
    assert.equal(a.model.byId.get("lodash").state, "outdated");
    assert.equal(a.plan.lots.get("lodash").kind, "dependency");
    assert.ok(a.plan.lots.get("lodash").z < a.plan.river.z1);
    await a.transact([{ op: "put", key: "dependencies/lodash", value: { version: "4.17.21", latest: "4.17.21", ecosystem: "npm" } }]);
    await sync();
    assert.equal(a.model.byId.get("lodash").state, "healthy");
    assert.deepEqual(a.plan.lots.get("lodash"), server.world.plan.lots.get("lodash"));
    assert.deepEqual(a.data(), server.data());
  } finally { close(); }
});

test("concurrent merges both survive, and the server wins conflicts", async () => {
  const { server, clients: [a, b], sync, close } = await setup();
  try {
    await Promise.all([
      a.transact([{ op: "merge", key: "issues/i1", value: { title: "uno" } }]),
      b.transact([{ op: "merge", key: "issues/i1", value: { state: "closed" } }]),
    ]);
    await sync();
    for (const c of [a, b, server]) assert.deepEqual(c.data().issues[0], { id: "i1", title: "uno", state: "closed" });
    // Two puts on one row: the server's arrival order decides, and both replicas take its answer.
    const first = a.transact([{ op: "put", key: "issues/i2", value: { title: "from a" } }]);
    const second = b.transact([{ op: "put", key: "issues/i2", value: { title: "from b" } }]);
    assert.equal(a.data().issues[1].title, "from a");
    await Promise.all([first, second]); await sync();
    for (const c of [a, b, server]) assert.equal(c.data().issues[1].title, "from b");
  } finally { close(); }
});

test("a transaction the server rejects is rolled back on the client", async () => {
  const { server, clients: [a, b], sync, close } = await setup();
  try {
    const rejected = [];
    a.on("tx:rejected", e => rejected.push(e.status));
    await b.transact([{ op: "delete", key: "issues/i3" }]);
    // a has not seen the delete yet, so it predicts a merge on a row that no longer exists.
    const merge = a.transact([{ op: "merge", key: "issues/i3", value: { title: "late" } }]);
    assert.equal(a.data().issues[2].title, "late");
    await assert.rejects(merge, e => e instanceof C.CityError && e.status === "ABORTED" && /no such row/.test(e.message));
    assert.equal(a.pending, 0);
    assert.deepEqual(rejected, ["ABORTED"]);
    await sync();
    assert.deepEqual(ids(a), ["i1", "i2"]);
    assert.deepEqual(a.data(), server.data());
    // Valid alone, invalid against the server state: the flow's endpoint is gone.
    await b.transact([{ op: "delete", key: "agents/a1" }]);
    await assert.rejects(a.transact([{ op: "put", key: "flows/i1>a1", value: {} }]), { status: "INVALID_ARGUMENT", message: /unknown id a1/ });
    // Invalid states never leave the client.
    await assert.rejects(a.transact([{ op: "put", key: "people/x", value: { avatar: "mona", script: "nope" } }]), /script "nope" is not defined/);
    await assert.rejects(a.transact([{ op: "delete", key: "repo" }]), { status: "INVALID_ARGUMENT" });
    await assert.rejects(a.transact([{ op: "emit", type: "disconnected" }]), /reserved for client events/);
    assert.throws(() => server.transact({ clientId: "z", seq: 1, ops: [{ op: "emit", type: "tx:rejected" }] }), /reserved for client events/);
    await sync();
    assert.deepEqual(a.data(), server.data());
    assert.equal(server.revision, 3);
  } finally { close(); }
});

test("rev preconditions compare and set rows", async () => {
  const { server, clients: [a], sync, close } = await setup({ clients: ["a"] });
  try {
    const rev = server.revision;
    await a.transact([{ op: "merge", key: "issues/i1", value: { title: "v2" }, rev }]);
    await assert.rejects(a.transact([{ op: "merge", key: "issues/i1", value: { title: "v3" }, rev }]), { status: "ABORTED", message: /at revision 2, not 1/ });
    await assert.rejects(a.transact([{ op: "put", key: "issues/i1", value: {}, rev: 0 }]), { status: "ABORTED" });
    await a.transact([{ op: "put", key: "issues/i9", value: {}, rev: 0 }]);
    await sync();
    assert.equal(a.data().issues[0].title, "v2");
    assert.deepEqual(ids(a), ["i1", "i2", "i3", "i9"]);
  } finally { close(); }
});

test("update sends only the difference, so concurrent additions survive", async () => {
  const { server, clients: [a, b], sync, close } = await setup();
  try {
    const before = a.data();
    await b.transact([{ op: "put", key: "issues/b1", value: {} }]);
    a.update({ ...before, issues: before.issues.filter(i => i.id !== "i2"), pulls: [{ id: "p1", state: "merged", size: 200 }] });
    assert.deepEqual(ids(a), ["i1", "i3"]);
    assert.throws(() => a.update({ ...before, issues: [{ id: "branch" }] }), /reserved/);
    await until(() => server.model.byId.get("p1").state === "merged", "the update to commit");
    await sync();
    assert.equal(a.pending, 0);
    assert.deepEqual(ids(a), ["i1", "i3", "b1"]);
    assert.equal(server.model.byId.get("p1").state, "merged");
    assert.deepEqual(b.data(), server.data());
    a.update(a.data());
    assert.equal(a.pending, 0, "no change, no transaction");
  } finally { close(); }
});

test("watch deltas carry only changed rows, tombstones and acks", t => {
  const server = C.createServer(state(), null), sent = [];
  const handle = server.watch({ clientId: "w" }, d => sent.push(d));
  assert.equal(sent[0].full, true);
  assert.equal(sent[0].rows.length, 9);
  assert.deepEqual(sent[0].rows.map(r => r.key).slice(0, 4), ["repo", "branch", "events", "issues/i1"]);
  assert.ok(sent[0].rows.find(r => r.key === "issues/i1").lot.length === 3);
  server.flush();
  assert.equal(sent.length, 1, "nothing changed, nothing sent");
  assert.deepEqual(server.transact({ clientId: "w", seq: 1, ops: [{ op: "merge", key: "issues/i2", value: { title: "two" } }, { op: "delete", key: "issues/i3" }] }), { seq: 1, revision: 2 });
  assert.deepEqual(server.transact({ clientId: "w", seq: 1, ops: [] }), { seq: 1, revision: 2, duplicate: true });
  server.flush();
  const d = sent[1];
  assert.deepEqual(d.rows.map(r => r.key), ["issues/i2"]);
  assert.deepEqual(d.removed, ["issues/i3"]);
  assert.equal(d.ack, 1);
  assert.equal(d.full, undefined);
  // Without credit, changes coalesce into the next delta instead of queueing.
  server.transact({ clientId: "x", seq: 1, ops: [{ op: "put", key: "issues/i4", value: {} }] });
  server.flush();
  server.transact({ clientId: "x", seq: 2, ops: [{ op: "put", key: "issues/i5", value: {} }] });
  server.flush();
  server.transact({ clientId: "x", seq: 3, ops: [{ op: "put", key: "issues/i6", value: {} }] });
  server.transact({ clientId: "x", seq: 4, ops: [{ op: "merge", key: "issues/i6", value: { title: "six" } }] });
  const economy = t.mock.method(server.world, "economy");
  server.flush();
  assert.equal(economy.mock.callCount(), 0, "do not sample a world nobody has credit to receive");
  assert.equal(sent.length, 4, "a window of 4 unacknowledged deltas");
  handle.ack(4);
  server.flush();
  assert.deepEqual(sent[4].rows.map(r => [r.key, r.value.title]), [["issues/i6", "six"]]);
  // One replica per client id: a second would have its transactions dropped as duplicates of the first's.
  assert.throws(() => server.watch({ clientId: "w" }, () => {}), { name: "CityError", status: "ALREADY_EXISTS" });
  handle.close();
  server.watch({ clientId: "w" }, () => {}).close();
  server.close();
});

test("a stalled Watch retains deletions but receives only the newest incarnation of a recreated row", () => {
  const server = C.createServer(state()), slow = [], fast = [];
  try {
    const blocked = server.watch({ clientId: "slow" }, d => slow.push(d));
    server.watch({ clientId: "fast" }, d => fast.push(d));
    const original = slow[0].rows.find(r => r.key === "issues/i2");
    // The full image and three decision-only deltas consume the whole window.
    for (let seq = 1; seq <= 3; seq++) {
      server.transact({ clientId: "slow", seq, ops: [] });
      server.flush();
    }
    server.transact({ clientId: "fast", seq: 1, ops: [
      { op: "delete", key: "issues/i2" }, { op: "delete", key: "issues/i3" },
    ] });
    server.flush();
    assert.deepEqual(fast[1].removed, ["issues/i2", "issues/i3"]);
    server.transact({ clientId: "fast", seq: 2, ops: [{ op: "put", key: "issues/i2", value: { title: "back" }, rev: 0 }] });
    server.flush();
    assert.equal(slow.length, 4);
    blocked.ack();
    server.flush();
    assert.deepEqual(slow[4].removed, ["issues/i3"]);
    assert.deepEqual(slow[4].rows, fast[2].rows);
    const recreated = slow[4].rows.find(r => r.key === "issues/i2");
    assert.ok(recreated.ord > original.ord);
    assert.equal(recreated.value.title, "back");

    blocked.close();
    server.watch({ clientId: "slow" }, d => slow.push(d));
    assert.equal(slow[5].full, true);
    assert.equal(slow[5].ack, 3, "a new subscription retains decided command identities");
    assert.equal(slow[5].removed, undefined);
    assert.deepEqual(slow[5].rows.filter(r => r.key.startsWith("issues/")).map(r => r.key), ["issues/i1", "issues/i2"]);
  } finally { server.close(); }
});

test("a rejected batch advances only its sender's ack and cannot be replayed", () => {
  const server = C.createServer(state()), a = [], b = [];
  try {
    server.watch({ clientId: "a" }, d => a.push(d));
    server.watch({ clientId: "b" }, d => b.push(d));
    const request = { clientId: "a", seq: 1, ops: [{ op: "delete", key: "issues/i2" }] };
    assert.throws(() => server.transact({ ...request, ops: [...request.ops, { op: "emit", type: "disconnected" }] }),
      { status: "INVALID_ARGUMENT" });
    assert.deepEqual(server.transact(request), { seq: 1, revision: 1, duplicate: true });
    server.flush();
    assert.deepEqual(a.map(d => d.ack), [0, 1]);
    assert.deepEqual(b.map(d => d.ack), [0]);
    assert.ok(ids(server).includes("i2"));
    assert.deepEqual(server.transact({ ...request, clientId: "b" }), { seq: 1, revision: 2 });
  } finally { server.close(); }
});

test("a failed watcher releases its id and cannot interrupt delivery to other watchers", () => {
  const server = C.createServer(state()), sent = [];
  const fail = () => { throw new Error("offline"); };
  try {
    assert.throws(() => server.watch({ clientId: "w" }, fail), /offline/);
    server.watch({ clientId: "w" }, d => { if (!d.full) fail(); });
    server.watch({ clientId: "b" }, d => sent.push(d));
    server.transact({ clientId: "w", seq: 1, ops: [{ op: "delete", key: "issues/i3" }] });
    assert.throws(() => server.flush(), /offline/);
    assert.deepEqual(sent[1].removed, ["issues/i3"]);
    server.watch({ clientId: "w" }, d => assert.equal(d.ack, 1));
  } finally { server.close(); }
});

test("a failed RPC send releases the stream as well as the watcher", () => {
  const server = C.createServer(state());
  /** @type {(frame: string) => void} */
  let receive;
  let offline = false, cancel = false;
  const sent = [];
  server.serve({
    listen(fn) { receive = fn; return () => {}; },
    post(raw) {
      if (offline) throw new Error("offline");
      sent.push(JSON.parse(raw));
      if (cancel) receive(frame({ k: "cancel", id: 1 }));
    },
  });
  const watch = frame({ k: "call", id: 1, m: "/cracktro.city.v1.City/Watch", p: { clientId: "w" } });
  try {
    receive(watch);
    offline = true;
    server.world.editIssue("i1", { title: "updated" });
    assert.throws(() => server.flush(), /offline/);
    assert.equal(server.watchers, 0);
    offline = false;
    cancel = true;
    receive(watch);
    assert.equal(server.watchers, 0, "synchronous cancellation during the initial snapshot releases the watcher");
    assert.equal(sent.length, 2);
    assert.equal(sent[1].p.full, true);
    assert.equal(sent[1].p.rows.find(r => r.key === "issues/i1").value.title, "updated");
  } finally { server.close(); }
});

test("a flush uses one snapshot even when a watcher edits the city during delivery", () => {
  const server = C.createServer(state()), sent = [];
  try {
    server.watch({ clientId: "a" }, d => {
      if (d.revision !== 2) return;
      d.rows[0].value.title = "local";
      server.transact({ clientId: "a", seq: 2, ops: [{ op: "delete", key: "issues/i3" }] });
      server.flush();
    });
    server.watch({ clientId: "b" }, d => sent.push(d));
    server.transact({ clientId: "a", seq: 1, ops: [{ op: "merge", key: "issues/i1", value: { title: "changed" } }] });
    server.flush();
    assert.deepEqual(sent.map(d => d.revision), [1, 2, 3]);
    assert.equal(sent[1].rows[0].value.title, "changed");
    assert.equal(server.data().issues[0].title, "changed");
    assert.deepEqual(sent[2].removed, ["issues/i3"]);
  } finally { server.close(); }
});

test("a second client with a connected client's id is refused", async () => {
  const { server, clients: [a], close } = await setup({ clients: ["a"] });
  const { port1, port2 } = new MessageChannel();
  server.serve(port2);
  const twin = C.connect(port1, { id: "a" });
  try {
    await assert.rejects(twin.ready, { status: "ALREADY_EXISTS" });
    await assert.rejects(twin.transact([{ op: "put", key: "issues/i9", value: {} }]), { status: "UNAVAILABLE" });
    assert.deepEqual(await a.transact([{ op: "put", key: "issues/i9", value: {} }]), { seq: 1, revision: 2 });
  } finally { twin.close(); port1.close(); port2.close(); close(); }
});

test("a fresh NPC sample can correct a position at the same interpolation time", async () => {
  const { server, clients: [client], sync, close } = await setup({ clients: ["a"], clock: () => 0, delay: 0 });
  try {
    client.advance();
    const x = client.npc("m").x + 1;
    server.world.npc("m").x = x;
    await client.transact([{ op: "merge", key: "issues/i1", value: { title: "updated" } }]);
    await sync();
    client.advance();
    assert.equal(client.npc("m").x, x);
  } finally { close(); }
});

test("NPCs and predefined game scripts run on the server and stream to clients", async () => {
  const game = { game: "greet", seed: 3 };
  const data = state({ people: [{ id: "m", avatar: "mona", visits: ["p1", "i1"] }, { id: "d", avatar: "ducky" }] });
  let ms = 0;
  const { server, clients: [a, b], sync, close } = await setup({ data, game, clock: () => ms, delay: 0.05 });
  try {
    const events = [];
    b.on("*", e => events.push(e.type));
    a.emit("wave", { hand: "left" });
    await until(() => server.step().world.npc("d").speech, "the script to react");
    server.step(); // queued events dispatch on the next step
    await sync();
    assert.equal(a.game, "greet");
    assert.equal(b.npc("d").speech.text, "hi a");
    assert.ok(events.includes("wave") && events.includes("npc:said"), JSON.stringify(events));
    // The 50 ms wall delay spans 25 ms of simulation.
    const m = server.world.npc("m");
    const moveOn = () => { const x = m.x; for (let i = 0; i < 3 || (m.x === x && i < 900); i++) server.step(); };
    moveOn();
    const x0 = Math.round(m.x * 1000) / 1000, t0 = server.world.time;
    server.flush(); await until(() => a.time === t0, "snapshot 1");
    moveOn();
    const x1 = Math.round(m.x * 1000) / 1000, t1 = server.world.time;
    server.flush(); await until(() => a.time === t1, "snapshot 2");
    const client = a.npc("m");
    ms = 0; a.advance();
    const expected = x0 + (x1 - x0) * (t1 - 0.025 - t0) / (t1 - t0);
    assert.ok(Math.abs(client.x - expected) < 1e-6, `interpolated x ${client.x}, expected ${expected}`);
    ms = 100; a.advance();
    assert.ok(Math.abs(client.x - x1) < 1e-6, "caught up after the interpolation delay");
    assert.equal(client.px, client.x);
    // People leaving the data leave the replicas.
    await b.transact([{ op: "delete", key: "people/d" }]);
    await sync();
    assert.equal(a.npc("d"), null);
    assert.deepEqual(a.npcs.map(n => n.id), ["m"]);
  } finally { close(); }
});

test("a client assigning an issue to Copilot summons a coding agent that replicas draw as Copilot", async () => {
  const { server, clients: [a, b], sync, close } = await setup({ data: state({ people: [] }), game: { seed: 1, economy: false } });
  try {
    await a.transact([{ op: "put", key: "issues/i2", value: { assignee: "copilot" } }]);
    server.step(); server.step();
    await sync();
    const agent = server.world.model.people.find(p => p.avatar === "copilot");
    assert.ok(agent, "the server summoned the agent");
    await until(() => b.npc(agent.id), "the agent to reach the replica");
    assert.deepEqual([b.npc(agent.id).person.avatar, b.npc(agent.id).person.label, b.npc(agent.id).script], ["copilot", "Copilot coding agent", "coder"]);
    for (let i = 0; i < 30 * 20 && !server.world.npc(agent.id).seated; i++) server.step();
    assert.equal(server.world.npc(agent.id).seated, "i2", "the agent sits on the issue's plot");
    await sync();
    assert.equal(b.npc(agent.id).seated, "i2", "replicas see it seated");
    assert.equal(b.snapshot().npcs.find(n => n.id === agent.id).seated, "i2");
  } finally { close(); }
});

test("the worker bootstrap serves clients over transferred ports", async () => {
  const ctl = new MessageChannel(), got = [];
  ctl.port1.addEventListener("message", e => got.push(JSON.parse(e.data).k));
  ctl.port1.start();
  const host = C.worker(ctl.port2);
  // A client may connect before the server exists; its port waits.
  const { port1, port2 } = new MessageChannel();
  ctl.port1.postMessage(frame({ k: "port" }), [port2]);
  const client = C.connect(port1, { id: "a" });
  ctl.port1.postMessage(frame({ k: "init", p: { data: state(), game: { cast: { m: "idle" } }, rate: 30 } }));
  await client.ready;
  assert.deepEqual(got, ["ready"]);
  assert.equal(client.npc("m").script, "idle");
  assert.equal(host.server.interval, 1 / 30);
  await client.transact([{ op: "put", key: "issues/w1", value: {} }]);
  await until(() => ids(client).includes("w1") && client.pending === 0, "the worker loop to flush");
  client.close();
  ctl.port1.postMessage(frame({ k: "close" }));
  await until(() => host.server.watchers === 0, "the server to close");
  ctl.port1.close();

  // A server that cannot start fails every client.
  const bad = new MessageChannel(), errs = [];
  bad.port1.addEventListener("message", e => errs.push(JSON.parse(e.data)));
  bad.port1.start();
  C.worker(bad.port2);
  bad.port1.postMessage(frame({ k: "init", p: { data: { issues: [{ id: "branch" }] } } }));
  const late = new MessageChannel();
  await until(() => errs.length, "the fatal frame");
  assert.equal(errs[0].k, "fatal");
  bad.port1.postMessage(frame({ k: "port" }), [late.port2]);
  const refused = C.connect(late.port1, { id: "z" });
  await assert.rejects(refused.ready, /reserved/);
  assert.equal(refused.connected, false);
  await assert.rejects(refused.transact([]), { status: "UNAVAILABLE" });
  refused.close(); bad.port1.close(); bad.port2.close();

  // Ports served for a relay are bound to a client id, and drop frees that id in order with later ports.
  const relay = new MessageChannel();
  const bound = C.worker(relay.port2);
  relay.port1.postMessage(frame({ k: "init", p: { data: state() } }));
  const port = (clientId, n) => { const ch = new MessageChannel(); relay.port1.postMessage(frame({ k: "port", p: { clientId, n } }), [ch.port2]); return ch.port1; };
  const spoof = C.connect(port("b", 1), { id: "a" });
  await assert.rejects(spoof.ready, { status: "PERMISSION_DENIED" });
  const first = C.connect(port("b", 2), { id: "b" });
  await first.ready;
  relay.port1.postMessage(frame({ k: "drop", p: { n: 2 } }));
  const second = C.connect(port("b", 3), { id: "b" });
  await second.ready;
  assert.equal(bound.server.watchers, 1);
  for (const c of [spoof, first, second]) c.close();
  relay.port1.postMessage(frame({ k: "close" }));
  await until(() => bound.server.watchers === 0, "the relay server to close");
  relay.port1.close();
});

test("TownByte Watch needs a worker and a confirmed head, and carries no city revisions", async () => {
  const files = [{ path: "main.tb", content: "while 1:\n    flip()" }];
  const data = state({ branch: { files } });
  const request = { subscription: 1, id: "branch", repo: data.name, revision: "tb000001" };
  const { port1, port2 } = new MessageChannel(), replies = [];
  port1.onmessage = event => replies.push(JSON.parse(event.data));
  async function watch(id, p) {
    port1.postMessage(frame({ k: "call", id, m: "/cracktro.city.v1.TownByte/Watch", p }));
    await until(() => replies.length, "TownByte response");
    return replies.shift();
  }
  const local = C.createServer(data), served = local.serve(port2);
  const ctl = new MessageChannel(), host = C.worker(ctl.port2);
  try {
    assert.equal((await watch(1, request)).s.code, C.Code.UNIMPLEMENTED);
    served.close();
    ctl.port1.postMessage(frame({ k: "init", p: { data } }));
    ctl.port1.postMessage(frame({ k: "port", p: { clientId: "viewer", n: 1 } }), [port2]);
    assert.equal((await watch(2, { ...request, clientId: "other" })).s.code, C.Code.PERMISSION_DENIED);
    assert.equal((await watch(3, { ...request, revision: "old" })).s.code, C.Code.INVALID_ARGUMENT);
    const { p } = await watch(4, request);
    assert.equal(p.revision, request.revision);
    assert.equal(Buffer.from(p.pixels, "base64").length, 9600);
    assert.equal(p.control, true);
    assert.equal(host.server.revision, 1);
  } finally {
    local.close();
    ctl.port1.postMessage(frame({ k: "close" }));
    port1.close(); ctl.port1.close();
  }
});

test("servers and workers take only built-in game ids or data and reject game files", async () => {
  for (const game of ["../evil.js", { scripts: { *x() {} } }, { systems: [() => {}] }, { game: "nope" }]) {
    assert.throws(() => C.createServer(state(), game), { status: "INVALID_ARGUMENT" }, JSON.stringify(game));
  }
  assert.equal(C.createServer(state(), "stroll").world.game.id, "stroll");
  // A worker refuses an unknown game in its init frame and fails its clients.
  const ctl = new MessageChannel(), got = [];
  ctl.port1.addEventListener("message", e => got.push(JSON.parse(e.data)));
  ctl.port1.start();
  C.worker(ctl.port2);
  ctl.port1.postMessage(frame({ k: "init", p: { data: state(), game: "https://example.com/game.js" } }));
  await until(() => got.length, "the fatal frame");
  assert.equal(got[0].k, "fatal");
  assert.match(got[0].s.message, /not a defined game/);
  ctl.port1.close(); ctl.port2.close();
  const scope = new MessageChannel(), frames = [];
  scope.port1.addEventListener("message", e => frames.push(JSON.parse(e.data)));
  scope.port1.start();
  C.worker(scope.port2);
  scope.port1.postMessage(frame({ k: "init", p: { data: state(), game: "town", file: "./game.js" } }));
  await until(() => frames.length, "the fatal frame");
  assert.equal(frames[0].k, "fatal");
  assert.match(frames[0].s.message, /custom game files are not supported/);
  scope.port1.close(); scope.port2.close();
});

test("phone players control only their room actor and use their joined avatar for City actions", () => {
  const world = C.createWorld(state({ pulls: [{ id: "p1", state: "draft", checks: "success" }] }));
  const replies = new Map(), events = [];
  world.on("*", e => events.push(e));
  /** @type {{message(from: string, frame: string): void, leave(from: string): void, reset(): void}} */
  let handlers;
  const participants = [
    { id: "a", login: "Ada", avatar: "https://avatars.githubusercontent.com/Ada?s=96", anonymous: false },
    { id: "b", login: "ducky", anonymous: true },
    { id: "c", login: "ducky", anonymous: true },
    { id: "d", login: "mona", anonymous: true },
  ];
  const room = { state: () => ({ participants }), pipe(ch, h) {
    assert.equal(ch, "city-play");
    handlers = h;
    return { send(id, frame) { replies.set(id, JSON.parse(frame)); }, close() {} };
  } };
  const host = hostPlayers(world, room);
  const send = (from, op, extra) => {
    handlers.message(from, JSON.stringify({ op, actor: replies.get(from)?.actor, target: "p1", ...extra }));
    return replies.get(from);
  };
  const run = seconds => { for (let i = 0; i < seconds * 4; i++) world.advance(0.25); };
  try {
    const npc = world.npc("m");
    assert.equal(send("missing", "join", { from: "a" }).actor, "");
    const a = send("a", "join", { actor: "m", avatar: "ducky", login: "Other" }).actor;
    const n = world.npc(a);
    assert.equal(n.person.photo, participants[0].avatar);
    assert.equal(n.person.label, "@Ada");
    const b = send("b", "join", { actor: a, from: "a" }).actor;
    const c = send("c", "join").actor;
    assert.notEqual(b, c);
    for (const id of [b, c]) assert.equal(world.npc(id).person.avatar, "ducky");
    assert.equal(world.npc(send("d", "join").actor).person.avatar, "mona");
    assert.equal(send("b", "select", { actor: "m" }).actor, b);
    send("b", "walk", { actor: a, x: 1, z: 1 });
    assert.equal(n.walking, false);
    send("b", "leave", { actor: a });
    assert.equal(world.npc(a), n);
    send("b", "ready", { from: "a", actor: a });
    assert.equal(world.resolve("p1").state, "draft");
    assert.match(send("a", "walk", { x: 1e7, z: 1 }).message, /Outside/);
    send("a", "walk", { x: 0.25, z: -0.75 });
    send("a", "comment", { body: "Check this" });
    run(12);
    assert.equal(world.npc(a), n, "simulation edits keep the room actor");
    assert.equal(world.npc("m"), npc);
    assert.deepEqual(C.toState(world.model).people.map(p => p.id), ["m"]);
    assert.ok(Math.hypot(n.x - 0.25, n.z + 0.75) < 1e-9);
    assert.equal(n.walking, false);
    assert.ok(events.some(e => e.type === "comment:added" && e.target === "p1" && e.text === "Check this" && e.by === n.person.label));
    assert.ok(world.model.events.some(e => e.text.includes("Check this")));
    send("a", "ready");
    assert.equal(world.resolve("p1").state, "open");
    assert.match(send("a", "merge").message, /blocked/);
    world.approve("p1");
    send("a", "merge");
    assert.equal(world.resolve("p1").state, "merged");
    const issue = world.fileIssue({ title: "Fix CI", assignee: "copilot" });
    run(0.25);
    const task = world.npcs.find(n => n.script === "coder");
    assert.equal(send("b", "select", { actor: task.id }).actor, b);
    send("a", "steer", { target: task.id, body: "Add tests" });
    run(40);
    const pull = world.model.entities.find(e => e.closes === issue);
    assert.ok(events.some(e => e.type === "agent:steered" && e.text === "Add tests" && e.id === task.id));
    assert.ok(events.some(e => e.type === "pull:repaired" && e.id === pull.id));
    assert.match(send("a", "steer", { target: task.id, body: "Too late" }).message, /unavailable/);
    handlers.leave("a");
    assert.equal(world.npc(a), null);
    assert.equal(send("b", "select", { actor: a }).actor, b);
    send("c", "leave");
    assert.equal(world.npc(c), null);
    handlers.reset();
    assert.deepEqual(world.npcs, [npc]);
    assert.deepEqual(world.errors, []);
    assert.throws(() => hostPlayers(C.createWorld(state(), {}, { live: true }), room), /local simulation/);
  } finally { host.close(); }
});

// A stand-in for RepoTownRoom (engine/room.js): the pipe hands frames between hostRoom and per-participant endpoints.
// endpoint(id) is that participant's newest stream; frames reach only it, as after a phone reconnects.
function fakeRoom() {
  let handlers = null;
  const inbox = new Map(), later = fn => setTimeout(fn, 0);
  return {
    pipe(ch, h) {
      assert.equal(ch, "city"); handlers = h;
      return { send: (to, f) => later(() => inbox.get(to)?.(f)), close() { handlers = null; } };
    },
    endpoint(from) {
      let fn = null;
      inbox.set(from, d => fn?.(d));
      return { post: d => later(() => handlers?.message(from, d)), listen(f) { fn = f; return () => { fn = null; }; } };
    },
    leave(from) { inbox.delete(from); handlers?.leave(from); },
  };
}

test("hostRoom binds each room participant to its id, frees it on leave and lets a reconnect take over", async () => {
  const server = C.createServer(state()), room = fakeRoom(), hosted = C.hostRoom(server, { room });
  const open = [];
  const join = (from, id = from) => { const c = C.connect(room.endpoint(from), { id }); open.push(c); return c; };
  try {
    const ada = join("p1");
    await ada.ready;
    assert.deepEqual(await ada.transact([{ op: "put", key: "issues/r1", value: {} }]), { seq: 1, revision: 2 });
    assert.ok(ids(server).includes("r1"));
    await assert.rejects(join("p2", "p1").ready, { status: "PERMISSION_DENIED" }, "a participant cannot act as another");
    assert.equal(server.watchers, 1);

    room.leave("p1");
    assert.equal(server.watchers, 0, "leaving the channel frees the participant's watcher");
    const back = join("p1");
    await back.ready;
    // A new Watch from the same participant (a reconnect whose old stream has not closed yet) replaces the old replica.
    const again = join("p1");
    await again.ready;
    assert.equal(server.watchers, 1);
    assert.deepEqual(await again.transact([{ op: "put", key: "issues/r2", value: {} }]), { seq: 2, revision: 3 });
    hosted.close();
    assert.equal(server.watchers, 0);
    assert.throws(() => C.hostRoom(server, { room: {} }), { status: "FAILED_PRECONDITION" });
  } finally { for (const c of open) c.close(); hosted.close(); server.close(); }
});

test("room responses reassemble escaped Unicode once and fail closed on a missing fragment", async () => {
  const { LIMITS } = await import("../src/room/server.mjs");
  const parts = [], frames = [];
  /** @type {(from: string, data: string) => void} */
  let message;
  /** @type {(data: string[]) => void} */
  let receive;
  const room = {
    pipe(ch, handlers) {
      message = handlers.message;
      return { send(to, data) {
        const body = JSON.stringify({ ch, messages: [[to, data]] });
        assert.ok(Buffer.byteLength(body) <= LIMITS.pipeBody);
        parts.push(JSON.parse(body).messages[0][1]);
      }, close() {} };
    },
  };
  const response = frame({ k: "msg", id: 1, p: '城"🌆'.repeat(180000) });
  const hosted = C.hostRoom({ serve(link) { link.post(response); } }, { room });
  const endpoint = C.roomEndpoint({ connection: {
    subscribe(ch, listener) { receive = data => listener({ ch, data }); },
    post() { assert.fail("no participant requests expected"); },
  } });
  try {
    endpoint.listen(d => frames.push(d));
    message("ada", "request");
    assert.ok(parts.length >= 3);
    receive(parts.slice(0, -1));
    assert.equal(frames.length, 0);
    receive(parts.slice(-1));
    assert.deepEqual(frames, [response]);
    receive([parts[0], parts[2]]);
    assert.equal(JSON.parse(frames[1]).s.code, C.Code.UNAVAILABLE);
  } finally { endpoint.close(); hosted.close(); }
});

test("a borrowed participant stream filters channels and detaches without closing the room", async () => {
  const sent = [], frames = [];
  /** @type {(event: {ch: string, data?: string[], closed?: boolean}) => void} */
  let receive;
  /** @type {AbortSignal} */
  let signal;
  const connection = {
    subscribe(ch, listener, lifetime) { assert.equal(ch, "city"); receive = listener; signal = lifetime; },
    async post(op, body) { sent.push([op, JSON.parse(body)]); return new Response("{}"); },
    close() { assert.fail("only the host may close this connection"); },
  };
  const endpoint = C.roomEndpoint({ connection });
  endpoint.listen(d => frames.push(d));
  endpoint.post("one");
  endpoint.post("two");
  await until(() => sent.length === 2);
  assert.deepEqual(sent, [["send", { ch: "city", data: ["one"] }], ["send", { ch: "city", data: ["two"] }]]);
  receive({ ch: "city-play", data: ["ignore"] });
  receive({ ch: "city", data: ["hello"] });
  assert.deepEqual(frames, ["hello"]);
  assert.equal(signal.aborted, false);
  receive({ ch: "city", closed: true });
  assert.equal(signal.aborted, true);
  assert.equal(JSON.parse(frames[1]).s.code, C.Code.UNAVAILABLE);
  endpoint.close();
  receive({ ch: "city", data: ["late"] });
  assert.equal(frames.length, 2);
});

test("roomEndpoint fails with UNAVAILABLE when no presenter window hosts the channel", async () => {
  const { startPreview } = await import("../src/runtime/serve.mjs");
  const root = new URL("..", import.meta.url).pathname;
  const preview = await startPreview({ cwd: root, port: 0, room: { host: "127.0.0.1", port: 0 } });
  try {
    const ada = await preview.room.room.join({ key: preview.room.room.joinKey(), login: "Ada", resolved: true }, null);
    const client = C.connect(C.roomEndpoint({ url: preview.room.join, token: ada.token }), { id: ada.id });
    await assert.rejects(client.ready, { status: "UNAVAILABLE", message: /409/ });
    client.close();
    const denied = C.connect(C.roomEndpoint({ url: preview.room.join, token: "x".repeat(32) }), { id: "p9" });
    await assert.rejects(denied.ready, { status: "UNAVAILABLE", message: /401/ });
    denied.close();
  } finally { preview.server.close(); }
});

test("roomEndpoint keeps each send under the room's byte limit for non-ASCII frames", async () => {
  const { LIMITS } = await import("../src/room/server.mjs");
  const bodies = [];
  const fetch = async (/** @type {string} */ url, /** @type {any} */ init) => {
    if (url.endsWith("/api/send")) {
      bodies.push(init.body);
      return new Response("{}", { status: 200 });
    }
    return new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode("data: {}\n\n")); } }), { status: 200 });
  };
  const endpoint = C.roomEndpoint({ url: "http://room", token: "t".repeat(32), fetch });
  const frames = Array.from({ length: 30 }, (_, i) => `${i}:${"城".repeat(1000)}`);
  for (const f of frames) endpoint.post(f);
  for (let i = 0; i < 100 && bodies.flatMap(b => JSON.parse(b).data).length < frames.length; i++) await new Promise(r => setTimeout(r, 10));
  endpoint.close();
  assert.deepEqual(bodies.flatMap(b => JSON.parse(b).data), frames);
  for (const b of bodies) assert.ok(Buffer.byteLength(b) <= LIMITS.pipeSend, `${Buffer.byteLength(b)} bytes`);
});

test("maps round-trip through the wire format and city.proto matches the service", () => {
  const map = C.defineMap({ grid: "~~~\n1Hi\n.pp", pins: { 1: "#13" }, districts: { issue: "Bugs" } });
  const again = C.defineMap(JSON.parse(JSON.stringify(C.mapInput(map))));
  assert.deepEqual([...again.terrain], [...map.terrain]);
  assert.deepEqual(again.districts, map.districts);
  assert.deepEqual(C.layout(state({ issues: [{ id: "13" }, { id: "i2" }], people: [] }), null, again).lots.get("13"), C.layout(state({ issues: [{ id: "13" }, { id: "i2" }], people: [] }), null, map).lots.get("13"));
  const proto = readFileSync(new URL("../spec/city.proto", import.meta.url), "utf8");
  assert.match(proto, /bool replay = 20;[^\n]*\n\s+google\.protobuf\.Value pipeline = 21;/);
  assert.match(proto, /google\.protobuf\.Struct architecture = 24;/);
  const [, pkg] = /^package ([\w.]+);/m.exec(proto), [, service] = /^service (\w+) \{/m.exec(proto);
  assert.equal(`${pkg}.${service}`, C.protocol.service);
  const methods = name => [...proto.match(new RegExp(`service ${name} \\{([^}]+)\\}`))[1].matchAll(/\brpc (\w+)\(/g)].map(m => m[1]);
  assert.deepEqual(methods(service), [...C.protocol.methods]);
  assert.deepEqual(methods("TownByte"), ["Watch", "Command"]);
  assert.deepEqual(methods("CardGames"), ["Start", "Watch", "Command", "Close"]);
});
