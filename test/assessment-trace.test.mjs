import { test } from "node:test";
import assert from "node:assert/strict";
import { issueDecisionEvidence, projectDecisionEvidence, evidenceFingerprint } from "../src/engine/net/decision-evidence.js";
import { createAssessmentTrace, createAssessmentReplay, validateAssessmentTrace } from "../src/engine/net/assessment-trace.js";
import { replayEvidenceFingerprint } from "../src/engine/net/evidence-digest.js";
import { createRecordedIntelligence } from "../src/engine/net/assessment-replay.js";
import { decisionCatalog } from "../src/engine/net/decision-catalog.js";

test("synchronous replay fingerprints match Web Crypto at block and UTF-8 boundaries", async () => {
  for (const text of ["", "abc", "x".repeat(55), "x".repeat(56), "x".repeat(64), "x".repeat(1000), "Répo 🐈"]) {
    assert.equal(replayEvidenceFingerprint(text), await evidenceFingerprint(text));
  }
});

test("issue evidence excludes hidden state and fingerprint changes with visible evidence", async () => {
  const entity = { kind: "issue", state: "open", label: "Fix login", body: "Describe the expected behavior.",
    labels: ["bug"], hiddenDefects: ["secret"], futureOutcome: "failure" };
  const observation = issueDecisionEvidence(entity);
  assert.deepEqual(observation.text, { title: "Fix login", labels: ["bug"], body: entity.body });
  const fingerprint = await evidenceFingerprint(observation.key);
  assert.match(fingerprint, /^[0-9a-f]{64}$/);
  assert.equal(await evidenceFingerprint(issueDecisionEvidence({ ...entity, hiddenDefects: [] }).key), fingerprint);
  assert.notEqual(await evidenceFingerprint(issueDecisionEvidence({ ...entity, body: "New specification" }).key), fingerprint);
  assert.equal(issueDecisionEvidence({ ...entity, repo: "elsewhere" }), null);
});

test("recorded assessments replay only at their original simulation availability time", () => {
  const recorder = createAssessmentTrace();
  /** @type {import("../src/engine/net/assessment-trace.js").AssessmentRecord} */
  const row = { decisionId: "issue.impact", definitionVersion: 1, entityId: "issue-1",
    scope: "private", actorId: "alice", evidenceFingerprint: "a".repeat(64),
    provider: "recorded-provider", model: null, status: "answered", answer: "YES",
    requestedAt: 10, availableAt: 20, policy: null, action: null };
  const withRawEvidence = { ...row, rawEvidence: "secret value" };
  recorder.record(withRawEvidence);
  const trace = recorder.export();
  assert.doesNotMatch(JSON.stringify(trace), /rawEvidence|secret value/);
  const replay = createAssessmentReplay(trace);
  assert.equal(replay.read(row, 19).status, "pending");
  assert.deepEqual(replay.read(row, 20), trace.entries[0]);
  assert.equal(replay.read({ ...row, actorId: "bob" }, 20).status, "unavailable");
  assert.equal(replay.read({ ...row, evidenceFingerprint: "b".repeat(64) }, 20).status, "unavailable");
  trace.entries[0].answer = "NO";
  const replayed = replay.read(row, 20);
  assert.ok("answer" in replayed);
  assert.equal(replayed.answer, "YES");
  assert.throws(() => replay.read(row, 9), RangeError);
});

test("trace validation rejects invalid results, timestamps and duplicate requests", () => {
  /** @type {import("../src/engine/net/assessment-trace.js").AssessmentRecord} */
  const row = { decisionId: "issue.readiness", definitionVersion: 1, entityId: "issue-1",
    scope: "public", actorId: null, evidenceFingerprint: "b".repeat(64),
    provider: "rules", model: null, status: "unknown", answer: null,
    requestedAt: 1, availableAt: 2, policy: null, action: null };
  const recorder = createAssessmentTrace();
  recorder.record(row);
  assert.throws(() => recorder.record(row), TypeError);
  assert.throws(() => recorder.record({ ...row, availableAt: 0 }), TypeError);
  assert.throws(() => recorder.record({ ...row, status: "answered", answer: "UNKNOWN" }), TypeError);
  assert.throws(() => recorder.record({ ...row, reason: "secret provider message" }), TypeError);
  assert.throws(() => recorder.record({ ...row, scope: "public", actorId: "alice" }), TypeError);
  assert.throws(() => validateAssessmentTrace({ version: 1, entries: [row, row] }), TypeError);
  const consumption = { decisionId: row.decisionId, definitionVersion: row.definitionVersion, entityId: row.entityId,
    evidenceFingerprint: row.evidenceFingerprint, actorId: "alice", policy: "team/triage", action: "code",
    requestedAt: row.requestedAt, at: row.availableAt };
  assert.throws(() => recorder.consume({ ...consumption, at: 1 }), TypeError);
  assert.throws(() => recorder.consume({ ...consumption, evidenceFingerprint: "c".repeat(64) }), TypeError);
  const withRawEvidence = { ...consumption, rawEvidence: "private" };
  recorder.consume(withRawEvidence);
  const exported = recorder.export();
  assert.doesNotMatch(JSON.stringify(exported), /private/);
  validateAssessmentTrace(exported);
  exported.consumptions[0].actorId = "";
  assert.throws(() => validateAssessmentTrace(exported), TypeError);
});

test("city replay publishes at the recorded time and reports missing observations", () => {
  const entity = { id: "i", kind: "issue", state: "open", label: "Fix login", body: "Show an error.", labels: [] };
  const city = { host: false, entities: [entity], byId: new Map([["i", entity]]) };
  const observation = projectDecisionEvidence(decisionCatalog[0], entity, city), recorder = createAssessmentTrace();
  recorder.record({ decisionId: "issue.impact", definitionVersion: 1, entityId: "i",
    scope: "public", actorId: null, evidenceFingerprint: replayEvidenceFingerprint(observation.key),
    provider: "rules", model: null, status: "answered", answer: "YES", requestedAt: 0, availableAt: 100,
    policy: null, action: null });
  let time = 0;
  const errors = [];
  const replay = createRecordedIntelligence({ decisionIds: ["issue.impact", "issue.readiness"],
    trace: recorder.export(), simulationNow: () => time, report: error => errors.push(error) }, () => city, () => true);
  replay.refresh();
  assert.equal(replay.read(entity).impact, undefined);
  assert.equal(replay.read(entity).ready, -1);
  assert.equal(errors.length, 1);
  time = 99;
  replay.refresh();
  assert.equal(replay.read(entity).impact, undefined);
  time = 100;
  replay.refresh();
  assert.equal(replay.read(entity).impact, 1);
  replay.close();
});

test("city replay preserves unavailable results and later recorded retries", () => {
  const entity = { id: "i", kind: "issue", state: "open", label: "Fix login", body: "Show an error.", labels: [] };
  const city = { host: false, entities: [entity], byId: new Map([["i", entity]]) };
  const observation = projectDecisionEvidence(decisionCatalog[0], entity, city), recorder = createAssessmentTrace();
  /** @type {import("../src/engine/net/assessment-trace.js").AssessmentRecord} */
  const row = { decisionId: "issue.impact", definitionVersion: 1, entityId: "i",
    scope: "public", actorId: null, evidenceFingerprint: replayEvidenceFingerprint(observation.key),
    provider: "rules", model: null, status: "unavailable", answer: null, reason: "timeout", requestedAt: 0, availableAt: 10,
    policy: null, action: null };
  recorder.record(row);
  recorder.record({ ...row, status: "answered", answer: "YES", reason: null, requestedAt: 100, availableAt: 110 });
  let time = 0;
  const replay = createRecordedIntelligence({ decisionIds: ["issue.impact"],
    trace: recorder.export(), simulationNow: () => time, report: assert.fail }, () => city, () => true);
  replay.refresh();
  time = 10;
  replay.refresh();
  assert.equal(replay.read(entity).assessments["issue.impact"].status, "unavailable");
  assert.equal(replay.read(entity).assessments["issue.impact"].reason, "timeout");
  time = 99;
  replay.refresh();
  assert.equal(replay.read(entity).assessments["issue.impact"].status, "unavailable");
  time = 100;
  replay.refresh();
  assert.equal(replay.read(entity).impact, undefined);
  time = 110;
  replay.refresh();
  assert.equal(replay.read(entity).impact, 1);
  replay.close();
});
