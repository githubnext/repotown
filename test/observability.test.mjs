import assert from "node:assert/strict";
import { test } from "node:test";
import C from "../src/engine/index.js";
import { createProduction, restoreProduction } from "../src/engine/production.js";
import { observationTrial, startObservation } from "../src/engine/observability-trial.js";
import { otlp, summarizeMetrics } from "../src/engine/otel.js";
import { otelRows } from "../src/engine/minimap.js";
import { collectorFeeds, criticalPath, observedLinks } from "../src/engine/ui/observability.js";
import { changeTown } from "../public/cracktro/studies/change-town.js";

const initial = { id: "v1", size: 0, debt: 0, quality: 1 };
const production = (observability, config = {}) => createProduction({ seed: 10, initial, roster: ["ada"],
  config: { baseline: 0, observability, ...config } });
const policies = ["minimal", "comprehensive", "targeted"];
function advance(trial, n) {
  for (let i = 0; i < n; i++) trial.step();
  return trial.snapshot();
}

test("passive arms preserve each population histogram, routing draw, weather and fault transition", () => {
  const arms = policies.map(policy => startObservation({ policy, mode: "passive" }));
  for (let tick = 0; tick < 32; tick++) {
    const states = arms.map(t => t.step());
    for (const [i, arm] of arms.entries()) {
      assert.deepEqual(arm.truth(), arms[0].truth());
      assert.equal(states[i].weather, states[0].weather);
      assert.equal(states[i].otel.knowledge.length, 0);
    }
  }
  assert.equal(arms[0].grade().detectionHours, null);
  assert.ok(arms[1].grade().detectionHours > 0);
  const noisy = [0, 1].map(head => production({ head, tail: 0, capacity: 5000, queue: 10000, passive: true },
    { baseline: .4, recovery: 1, weatherSteps: 1 }));
  for (let i = 0; i < 96; i++) {
    for (const sim of noisy) sim.step();
    assert.deepEqual(noisy[0].truth().faults, noisy[1].truth().faults);
    assert.deepEqual(noisy[0].truth().population, noisy[1].truth().population);
  }
  assert.ok(noisy[0].truth().faults.length);
  assert.deepEqual(noisy[0].snapshot().otel.metrics, noisy[1].snapshot().otel.metrics);
});

test("matched closed-loop improvement follows cited decisions, not a sampling bonus", () => {
  const [minimal, full, targeted] = policies.map(policy => {
    const trial = startObservation({ policy });
    const s = advance(trial, 32);
    const grade = trial.grade();
    assert.deepEqual(grade, observationTrial({ policy, reduced: true }));
    if (grade.rollbacks) {
      const diagnosis = s.otel.knowledge.find(r => r.action === "diagnose");
      const rollback = s.otel.knowledge.find(r => r.action === "rollback");
      const deployment = s.history.find(r => r.kind === "rollback");
      assert.ok(diagnosis.evidence.length && diagnosis.at < rollback.at && rollback.at < deployment.at);
      assert.equal(grade.accuracy, 1);
      assert.equal(s.otel.knowledge.at(-1).action, "verify");
      assert.equal(s.incident, null);
    }
    return grade;
  });
  assert.equal(minimal.recoveryHours, null);
  assert.equal(minimal.decisions, 0);
  assert.equal(minimal.failed, observationTrial({ mode: "passive" }).failed);
  assert.ok(full.diagnosisHours < targeted.diagnosisHours && full.recoveryHours < targeted.recoveryHours);
  assert.ok(full.spend > 2 * targeted.spend && targeted.spend > minimal.spend);
  assert.ok(full.failed < targeted.failed && targeted.failed < minimal.failed);
});

test("missing, expired, disabled, partial and empty windows are not zero failures or recovery", () => {
  const model = { entities: [], byId: new Map() };
  for (const overrides of [{ offline: true }, { failureChance: 1 }, { metrics: false }, { metricTTL: 1 },
    { queue: 1 }, { cardinality: 1 }]) {
    const trial = startObservation({ mode: "manual", overrides });
    const s = advance(trial, 10);
    assert.ok(trial.truth().metrics.failed > 0);
    assert.equal(s.health, "unknown");
    assert.equal(s.telemetry.failed, null);
    assert.equal(trial.grade().observedError, null);
    assert.equal(otelRows(s, model).otelServices.find(row => row.service === "airport").failed, null);
    assert.equal(summarizeMetrics(s.otel.metrics, 0, s.at).rate, null);
    assert.equal(s.version.quality, undefined);
    assert.equal(s.history.at(-1).snapshot.debt, undefined);
    assert.equal(s.config.rollout.severity, undefined);
    assert.equal(s.seed, undefined);
  }
  const zero = advance(production(true, { traffic: 0 }), 3);
  assert.equal(zero.health, "unknown");
  assert.equal(zero.observation.rate, null);
  const outage = startObservation({ scenario: 4, mode: "manual" });
  const s = advance(outage, 10);
  assert.ok(s.otel.collector.offline && s.otel.collector.stale && s.incident);
  assert.ok(s.otel.metrics.length);
  assert.equal(otelRows(s, model).otelServices[0].failed, null);
  assert.ok(outage.observe({ action: "verify" }));
  const next = outage.step();
  assert.equal(next.otel.knowledge.at(-1).outcome, "missing evidence");
  assert.equal(next.incident.id, s.incident.id);
  assert.ok(next.alerts.some(a => a.page && !a.resolved));
  assert.ok(outage.observe({ action: "declare" }));
  const closed = outage.step();
  assert.ok(closed.incidents.at(-1).unverified);
  assert.equal(closed.health, "unknown");
  assert.ok(outage.grade().incorrectCost > 0);
  assert.ok(advance(outage, 16).incident.id > s.incident.id);
});

test("installing mid-window starts observation with only the new Center's evidence", () => {
  const sim = production(false, { delay: 0, aggregate: 4 });
  advance(sim, 2);
  sim.observe({ action: "install" });
  assert.equal(sim.snapshot().health, "unknown");
  const s = advance(sim, 1);
  assert.equal(s.observation.start, .5);
  assert.equal(s.observation.requests, 900);
  assert.deepEqual(s.observation.evidence, s.otel.metrics.map(row => row.id));
});

test("a clean interval ending at mitigation cannot verify the result of that action", () => {
  const trial = startObservation({ mode: "manual" });
  const s = advance(trial, 2);
  assert.ok(trial.observe({ action: "escalate", evidence: [s.otel.metrics[0].id] }));
  trial.step();
  assert.ok(trial.observe({ action: "mitigate" }));
  trial.step();
  assert.ok(trial.observe({ action: "verify" }));
  const next = trial.step();
  assert.equal(next.observation.seen.at, next.incident.mitigating);
  assert.equal(next.observation.seen.failed, 0);
  assert.equal(next.otel.knowledge.at(-1).outcome, "missing evidence");
});

test("the seven lab cases have observable mechanisms and permit changing the response", () => {
  const play = (scenario, overrides) => startObservation({ scenario, overrides, mode: "manual" });
  const hidden = advance(play(0), 8);
  assert.ok(hidden.observation.rate < .05 && hidden.incident.symptoms.includes("cohort"));
  const rare = play(1, { tail: 0 });
  const miss = advance(rare, 10);
  assert.ok(miss.otel.logs.some(l => l.count > 0) && !miss.incident && !miss.otel.spans.some(s => s.error));
  rare.observe({ action: "configure", policy: { tail: 2 } });
  assert.ok(advance(rare, 3).otel.spans.some(s => s.error && s.sampling === "tail"));
  const broken = advance(play(2), 8);
  assert.ok(broken.otel.spans.some(s => s.service === "index" && s.broken && s.error && !s.parentSpanId));
  const storm = play(3);
  assert.ok(advance(storm, 8).otel.collector.dropped);
  storm.observe({ action: "configure", policy: { dimensions: 1, replicas: 2 } });
  assert.ok(advance(storm, 3).otel.collector.queued > 0);
  assert.ok(advance(storm, 10).incident);
  assert.equal(advance(play(4), 10).health, "unknown");
  const busy = advance(startObservation({ scenario: 5 }), 12);
  assert.ok(busy.alerts.filter(a => a.page).length > busy.otel.knowledge.length);
  const canary = advance(play(6), 8);
  assert.ok(canary.stage && canary.otel.metrics.filter(m => m.failed).every(r => r.version === "v2" && r.cohort === "batch"));
  assert.ok(canary.otel.metrics.some(m => m.version === "v2" && m.failed && m.matched));
});

test("missing leading measurements invalidate the batch and a page keeps its triggering window", () => {
  const sim = createProduction({ seed: 15, initial, roster: ["ada"],
    config: { baseline: 0, delay: 0, rollout: { loss: .25 }, observability: { resolution: 4 } } });
  const first = advance(sim, 4);
  assert.equal(first.health, "unknown");
  assert.ok(first.otel.metrics.length && first.otel.metrics.every(m => m.partial));
  const next = advance(sim, 4);
  assert.equal(next.observation.seen.start, 1);
  assert.equal(next.observation.seen.requests, 3600);
  const trial = startObservation({ mode: "manual", overrides: { alertWindow: 3 } });
  assert.equal(advance(trial, 3).observation.evaluated, false);
  const page = advance(trial, 3).alerts.find(a => a.page);
  const later = advance(trial, 3);
  assert.equal(page.end - page.start, .75);
  assert.deepEqual(later.alerts.find(a => a.page).evidence, page.evidence);
  assert.ok(later.observation.start > page.start);
});

test("a wrong diagnosis can be revised; a healthy control or deployment alone does not support it", () => {
  const trial = startObservation({ mode: "manual" });
  const s = advance(trial, 6);
  const control = s.otel.metrics.find(m => m.version === "v2" && !m.failed).id;
  const failed = s.otel.metrics.find(m => m.failed).id;
  assert.equal(trial.observe({ action: "inspect", evidence: ["not collected"] }), false);
  for (const [hypothesis, evidence, grade] of [["dependency", [failed], 0],
    ["regression", [control, "deployment:v2"], 0], ["regression", [failed], 1]]) {
    assert.ok(trial.observe({ action: "diagnose", hypothesis, evidence }));
    trial.step();
    assert.equal(trial.grade().accuracy, grade);
  }
  assert.deepEqual(trial.snapshot().otel.knowledge.map(r => r.hypothesis), ["dependency", "regression", "regression"]);
});

test("replay reconstructs the in-flight queue, sample boost and per-signal retention after installation", () => {
  const sim = production(false);
  sim.step();
  sim.observe({ action: "install" });
  sim.observe({ action: "configure", policy: { offline: true, traceTTL: 4, logTTL: 6, errorsOnly: false,
    capacity: 5000, queue: 20000 } });
  sim.observe({ action: "sample" });
  assert.ok(advance(sim, 4).otel.collector.queued);
  const replay = restoreProduction(JSON.parse(JSON.stringify(sim.save())));
  for (const run of [sim, replay]) {
    run.observe({ action: "configure", policy: { offline: false } });
    advance(run, 12);
  }
  assert.deepEqual(replay.snapshot(), sim.snapshot());
  const { otel, at } = sim.snapshot();
  assert.ok(otel.collector.expired && otel.logs.length && otel.spans.length);
  assert.ok(otel.spans.every(r => at - r.at < 1) && otel.logs.every(r => at - r.at < 1.5));
});

test("weighted cumulative deltas merge buckets, flag resets, gaps and overlap", () => {
  const point = (at, good, failed) => ({ service: "search", start: 0, at, temporality: "cumulative",
    requests: good + failed, failed, durationMs: { 10: good, 500: failed } });
  const rows = [point(1, 70, 10), point(2, 170, 10), point(3, 170, 12)];
  const result = summarizeMetrics(rows, 1, 3);
  assert.equal(result.rate, 2 / 102);
  assert.equal(result.p95, 10);
  assert.equal(result.p99, 500);
  assert.equal(result.complete, true);
  const reset = summarizeMetrics([...rows, point(4, 5, 1)], 2, 4);
  assert.equal(reset.failed, 3);
  assert.equal(reset.complete, false);
  assert.equal(summarizeMetrics(rows, 1, 4).complete, false);
  const delta = { ...point(1, 10, 0), temporality: "delta" };
  assert.equal(summarizeMetrics([delta, delta], 0, 1).requests, 10);
  const cohorts = ["standard", "batch"].map(cohort => ({ ...delta, cohort, capacity: 1, active: .25 }));
  assert.equal(summarizeMetrics(cohorts, 0, 1).utilization, .5);
});

test("local OTLP JSON identifies the simulation and joins exemplars, events, spans and logs", () => {
  const { otel } = advance(startObservation({ mode: "manual", policy: "comprehensive" }), 8);
  const trace = otlp(otel, "traces").resourceSpans.find(r => r.scopeSpans[0].spans.some(s => s.status.code === 2));
  assert.ok(trace.resource.attributes.some(a => a.key === "repotown.simulated" && a.value.boolValue));
  const span = trace.scopeSpans[0].spans.find(s => s.status.code === 2);
  assert.match(span.traceId, /^[0-9a-f]{32}$/);
  assert.match(span.spanId, /^[0-9a-f]{16}$/);
  assert.equal(span.events[0].timeUnixNano, span.endTimeUnixNano);
  const metrics = otlp(otel, "metrics").resourceMetrics.flatMap(r => r.scopeMetrics[0].metrics);
  const replicas = metrics.find(m => m.name === "repotown.collector.replicas").gauge.dataPoints;
  assert.equal(replicas.at(-1).asInt, String(otel.policy.replicas));
  const histogram = metrics
    .flatMap(m => m.histogram?.dataPoints ?? []).find(p => p.exemplars.some(e => e.spanId === span.spanId));
  assert.equal(histogram.bucketCounts.length, histogram.explicitBounds.length + 1);
  assert.equal(histogram.bucketCounts.reduce((s, n) => s + Number(n), 0), Number(histogram.count));
  assert.ok(otlp(otel, "logs").resourceLogs.some(r => r.scopeLogs[0].logRecords.some(l => l.traceId === span.traceId)));
});

test("collector routes require retained evidence and prefer a retained trace, not an unsampled log's trace ID", () => {
  const o = { links: [], resources: [{ service: "airport", entity: "site" }, { service: "idle" }, { service: "api", entity: "server" }],
    metrics: [{ service: "airport", at: 4 }, { service: "ci", at: 3 }, { service: "api", at: 2 }],
    logs: [{ service: "api", at: 2, traceId: "old" }, { service: "ci", at: 2, traceId: "unsampled" }],
    spans: [{ service: "api", at: 2, traceId: "old" }, { service: "api", at: 2, traceId: "old" }] };
  assert.deepEqual(collectorFeeds(o, "station").map(f => [f.from, f.to, f.signal, f.trace]),
    [["site", "station", "Metrics", null], ["ci", "station", "Metrics", null], ["server", "station", "Traces", "old"]]);
  assert.deepEqual(observedLinks(o), []);
  assert.ok(!collectorFeeds(o, "site").some(f => f.from === "site"));
  o.logs.push({ service: "api", at: 3, traceId: "unsampled" });
  assert.equal(collectorFeeds(o, "station").find(f => f.from === "server").signal, "Logs");
  assert.deepEqual(collectorFeeds(o, "station", "old").map(f => f.from), ["server"]);
  assert.deepEqual(collectorFeeds(o, "station", "unsampled"), []);
  assert.deepEqual(collectorFeeds({ ...o, metrics: [], logs: [], spans: [] }, "station"), []);
});

test("the Center draws from the town budget, and Pages provenance links rather than parents runtime spans", () => {
  const w = C.createWorld({ ...C.emptyCity("sample/airport"), deployments: [{ id: "site", environment: "github-pages" }],
    runs: [{ id: "docs", status: "success", workflow: { on: ["workflow_dispatch"],
      jobs: [{ id: "docs" }, { id: "deploy", needs: ["docs"] }] } }] },
  { production: { baseline: 0 }, economy: { budget: 25, build: 10 }, seed: 0 });
  w.observe({ action: "install" });
  w.observe({ action: "configure", policy: { replicas: 2, head: 1, capacity: 2000, queue: 5000, traceTTL: 96 } });
  assert.equal(w.economy().wallet, 5);
  assert.throws(() => w.observe({ action: "configure", policy: { replicas: 3 } }), /only 5 AIC/);
  w.dispatchRun("docs");
  for (let i = 0; i < 210; i++) w.step();
  const o = w.production.otel;
  assert.equal(o.metrics.filter(m => m.cohort === "workflow").reduce((n, m) => n + m.requests, 0), 1);
  const links = o.links.filter(l => l.reason === "deployment");
  assert.ok(links.length > 1);
  const source = o.spans.find(s => s.spanId === links[0].linkedSpanId);
  assert.equal(source.attributes["cicd.pipeline.task.name"], "deploy");
  assert.ok(links.every(l => l.traceId !== l.linkedTraceId && !o.spans.find(s => s.spanId === l.spanId).parentSpanId));
  const path = criticalPath(o.spans.filter(s => s.traceId === source.traceId), o.links);
  assert.ok(path.has(source.spanId) && path.has(o.links.find(l => l.reason === "needs").linkedSpanId));
  const routes = observedLinks(o, null, "station");
  assert.ok(routes.some(([from, to, trace]) => from === "docs" && to === "station" && trace === source.traceId));
  assert.ok(routes.some(([from, to]) => from === "site" && to === "station"));
});

test("uncollected routed faults stay out of the architecture inspector and public SQL projection", () => {
  const { data, game, playbooks } = changeTown(102, { analysis: "manual", awareness: .2 });
  game.production.observability = { offline: true, automation: false, queue: 20000, capacity: 5000 };
  const world = C.createWorld(data, game);
  for (const b of playbooks) world.playbooks.enable(b.manifest, b.developers);
  for (let i = 0; i < 300; i++) world.step();
  const report = world.playbooks.architectureReport();
  assert.ok(report.affectedRequests && !report.faults[0].detected);
  assert.equal(world.playbooks.architectureTelemetry().summary.affectedRequests, undefined);
  assert.equal(world.playbooks.architectureTelemetry().history[0].escaped, undefined);
  assert.deepEqual(world.playbooks.architecture("identity").impact.escaped, []);
  world.observe({ action: "configure", policy: { offline: false } });
  for (let i = 0; i < 10; i++) world.step();
  assert.ok(world.playbooks.architectureReport().faults[0].detected);
});
