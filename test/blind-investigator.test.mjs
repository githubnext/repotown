import assert from "node:assert/strict";
import { test } from "node:test";
import { createProvenance, observeProvenance } from "../src/engine/provenance.js";
import { createInvestigation } from "../src/engine/investigation.js";
import { investigationTelemetry } from "../src/engine/investigation-telemetry.js";
import { otlp } from "../src/engine/otel.js";
import { blindDesk, blindHistory, blindPair } from "../src/engine/ecosystem/blind-investigator.js";
import { economics } from "../scripts/blind-investigator.mjs";
import { run } from "../scripts/study.mjs";
import { resolveStudy } from "../public/studies.js";

test("late parents are absent until ingested, skew is not availability and retention is exclusive", () => {
  const log = createProvenance();
  const id = log.append({ at: 0, type: "start", entityType: "workflow", source: "audit", org: "one", sensitivity: "private", tier: "cold" });
  log.append({ at: 2, type: "end", parents: [id] });
  const match = { type: "start", entityType: "workflow", source: "audit", org: "one", sensitivity: "private", tier: "cold" };
  const rules = [{ match, latency: 1, ingestion: 3, skew: -10, retention: 5, duplicate: 1 }];
  const read = (at, config = {}) => observeProvenance(log.events(), { investigator: { rules, ...config } }, 7, "investigator", at);
  assert.deepEqual(read(3).map(e => e.parents), [[]]);
  const [a, b] = read(4);
  assert.deepEqual([a.eventAt, a.observedAt, a.ingestedAt, a.copies, b.parents], [-10, 1, 4, 2, [1]]);
  assert.deepEqual(read(5).map(e => e.parents), [[]]);
  assert.deepEqual(read(4, { correlation: 0 })[1].parents, []);
  assert.deepEqual(read(4, { sampling: 0 }), []);
  assert.deepEqual(read(4, { instrumented: false }), []);
  for (let seed = 0; seed < 20; seed++) {
    const rows = observeProvenance(log.events(), { investigator: { group: "shared", outage: .5 } }, seed, "investigator", 5);
    assert.notEqual(rows.length, 1);
  }
  assert.throws(() => read(4, { rules: [{ match: { label: "secret" } }] }), /not supported/);
  assert.throws(() => read(4, { sampling: 2 }), /sampling/);
});

function harness(policy, options = {}) {
  const log = createProvenance();
  for (const at of [0, 2, 400]) log.append({ at, source: "a", type: "report", actor: "private", subject: "answer",
    label: "bad", origin: "shared", parents: at ? [1] : [] });
  return createInvestigation({ policy, events: log.events(), seed: 0, receipt: row => ({
    type: row.type, origin: row.origin, subject: row.subject, actor: row.actor, signal: "concern", candidate: true,
    inputs: row.at ? ["receipt"] : [], outputs: row.at ? [] : ["receipt"],
  }), grade: () => "offline", ...options });
}

test("authorization expires, requests cannot override denial and repeated origins do not corroborate", async () => {
  const { desk, billing } = harness({ access: "approval", duplicate: 1, ingestCost: 2, storageCost: 1, queryCost: .5 });
  const query = { action: "query" };
  desk.act(query);
  assert.equal(desk.view().evidence.length, 0);
  desk.act({ action: "access", source: "a" });
  desk.act(query);
  const before = desk.view();
  assert.equal(before.evidence.length, 1);
  assert.equal(before.queryDollars, 3);
  desk.advance(4);
  desk.act(query);
  const state = desk.view();
  assert.equal(state.hypotheses[0].confidence, before.hypotheses[0].confidence);
  assert.equal(state.edges[0].status, "observed");
  assert.equal(billing().ingestion, 8);
  const data = investigationTelemetry(state.evidence);
  const spans = otlp(data, "traces").resourceSpans[0].scopeSpans[0].spans;
  assert.equal(spans[1].links[0].spanId, spans[0].spanId);
  assert.notEqual(spans[0].traceId, spans[1].traceId);
  const log = otlp(data, "logs").resourceLogs[0].scopeLogs[0].logRecords[1];
  assert.equal(log.observedTimeUnixNano, "120000000000");
  assert.equal(otlp(data, "metrics").resourceMetrics[0].scopeMetrics[0].metrics[0].gauge.dataPoints[0].asInt, "2");
  desk.advance(400);
  desk.act(query);
  assert.equal(desk.view().evidence.length, 2);
  desk.act({ action: "request", source: "a" });
  assert.equal(desk.view().evidence.length, 3);
  assert.throws(() => desk.act({ action: "access", source: "a" }), /budget/);
  const denied = harness({ access: "denied" }).desk;
  denied.act({ action: "request", source: "a" });
  assert.deepEqual(denied.view().evidence, []);
  await desk.consult(async snapshot => {
    assert.doesNotMatch(JSON.stringify(snapshot), /answer|private|parents|label|materials|offline/);
    assert.throws(() => snapshot.evidence.pop(), TypeError);
    return { action: "link", from: 1, to: 2, status: "rejected" };
  });
  assert.equal(desk.view().edges[0].status, "rejected");
  assert.throws(desk.reveal, /Commit/);
  desk.commit();
  assert.equal(desk.reveal(), "offline");
  assert.throws(() => desk.act(query), /committed/);
});

test("changing private IDs, parent links, fault labels and inaccessible records cannot change decisions", () => {
  const history = blindHistory(6);
  const view = input => {
    const { desk } = blindDesk(input, { policy: "audit" });
    desk.advance(1400);
    desk.decide(() => ({ action: "query" }));
    return desk.view();
  };
  const changed = { ...history, roots: ["private"], events: history.events.filter(e => e.source === "audit")
    .map(e => ({ ...e, id: e.id + 80, parents: [900], materials: [], label: "private" })) };
  assert.deepEqual(view(history), view(changed));
  assert.ok(Object.isFrozen(history.events[0]));
  const { desk } = harness({}, { attention: 1, calls: 1 });
  desk.advance(10);
  desk.decide(() => ({ action: "query" }));
  assert.equal(desk.view().evidence.length, 1);
  assert.throws(() => desk.decide(() => null), /limit/);
  assert.throws(() => desk.act({ action: "query" }), /budget/);
  assert.throws(() => desk.advance(9), /time/);
});

test("audit alone can identify the item without explaining propagation; only decisions change exposure", async () => {
  const { runs } = await resolveStudy("blind-investigator");
  const results = [];
  for (const policy of ["complete", "audit", "infrastructure"]) {
    const pair = blindPair(6, { policy });
    for (let i = 0; i < 14; i++) pair.advance();
    const metrics = pair.measures();
    const trial = runs.find(r => r.config.policy === policy && r.seed === 6);
    assert.deepEqual((await run(trial)).state, metrics);
    results.push(metrics);
  }
  const [complete, audit, blind] = results;
  assert.equal(complete.attribution, audit.attribution);
  assert.ok(complete.edgeRecall > audit.edgeRecall);
  assert.equal(complete.passiveMinutes, blind.passiveMinutes);
  assert.equal(complete.customerMinutes, audit.customerMinutes);
  assert.ok(complete.customerMinutes < blind.customerMinutes);
  assert.equal(blind.customerMinutes, blind.passiveMinutes);
  assert.equal(blind.uncertainty, 1);
  assert.equal(blind.containmentMinutes, -1);
});

test("a hold applies prospectively to the nominated item, not all traffic or the upstream tape", () => {
  const history = blindHistory(6);
  function replay(correct) {
    const { desk } = blindDesk(history, { policy: "complete" });
    desk.advance(1400);
    desk.act({ action: "query" });
    desk.act({ action: "query" });
    const { evidence } = desk.view();
    const { id } = evidence.find(e => e.type === (correct ? "disclosed" : "repository"));
    desk.act({ action: "contain", id });
    desk.act({ action: "remediate", id });
    desk.advance(history.horizon);
    desk.commit();
    return desk.reveal();
  }
  const right = replay(true), wrong = replay(false);
  assert.deepEqual(right.truth, wrong.truth);
  assert.ok(right.downstream.customerMinutes > 0 && right.downstream.customerMinutes < wrong.downstream.customerMinutes);
  assert.equal(wrong.metrics.unnecessary, 1);
  assert.equal(right.downstream.repaired, 0, "the workweek has not reopened");
});

test("adaptive collection cannot backfill a gap and unsupported inferences remain revisable", () => {
  const { desk } = harness({ sampling: 0, rules: [{ match: { source: "a" }, sampling: 0 }] });
  desk.advance(4);
  desk.act({ action: "query" });
  assert.throws(() => desk.act({ action: "instrument", id: 1 }), /correlated evidence/);
  const history = blindHistory(6);
  const { desk: adaptive } = blindDesk(history, { policy: "adaptive" });
  adaptive.advance(1400);
  adaptive.act({ action: "query" });
  const before = adaptive.view().evidence;
  adaptive.act({ action: "instrument", id: before.find(e => e.signal).id });
  adaptive.act({ action: "query" });
  assert.deepEqual(adaptive.view().evidence, before);
  for (const status of ["inferred", "disputed", "unresolved", "rejected"]) {
    adaptive.act({ action: "link", from: 2, to: 1, status });
    const link = adaptive.view().edges.find(e => e.manual);
    assert.equal(link.status, status);
    assert.deepEqual(link.support, []);
  }
});

test("forecast portfolio selection respects both objectives and rejects incomplete blocks", async () => {
  const { default: report } = await import("../spec/empirical/forecast/v1/blind.json", { with: { type: "json" } });
  const result = economics(report);
  assert.ok(result.minimum.recall >= .4 && result.minimum.contained >= .6);
  assert.equal(economics(report, 1, 1).minimum, null);
  assert.throws(() => economics({ ...report, blocks: report.blocks.slice(1) }));
});
