import assert from "node:assert/strict";
import test from "node:test";
import { continuation } from "../public/cracktro/studies/continuation-model.js";
import { asOf, classes, ingest } from "../scripts/empirical/receipts.mjs";
import { boundary, partitions } from "../scripts/empirical/reconstruction.mjs";
import { coverage, freezeWindow } from "../scripts/empirical/predictive.mjs";
import { poolHazards } from "../scripts/empirical/predictive-fit.mjs";
import { applicability, learn } from "../scripts/empirical/predictive-report.mjs";
import { predictiveScore, projection, uncertainty } from "../scripts/empirical/predictive-metrics.mjs";
import { baselineRegistry, competitors } from "../scripts/empirical/predictive-baselines.mjs";
import protocol from "../spec/empirical/predictive-protocol.json" with { type: "json" };
import confirmation from "../public/calibration-predictive.json" with { type: "json" };

const secret = "synthetic-forecast-receipts";

test("typed GitHub upkeep never crosses the intake boundary; incomplete collection stays unsupported", () => {
  const batch = { source: "github", repo: "org/a", observedAt: 1, issues: [
    { number: 1, created_at: 31, observedAt: 33, workKind: "maintenance", category: "dependency", workflow_id: 2 },
    { number: 2, created_at: 34, observedAt: 34 },
  ], coverage: [{ start: 0, end: 48, types: Object.values(classes).flat(), status: "partial" }] };
  const store = ingest([batch], secret);
  const plan = partitions(store, 24, 48, boundary());
  assert.deepEqual(plan.incoming.map(i => i.kind), ["issue"]);
  assert.equal(asOf(store, 33).events.length, 0);
  const view = asOf(store, 48);
  assert.equal(view.events[0].category, "dependency");
  assert.ok(coverage(view, 0, { classified: true }, [view.events[0].repo]).includes("arrive"));
  assert.throws(() => ingest([{ ...batch, issues: [{ ...batch.issues[0], category: "free text" }] }], secret));
});

test("protected mutations, including late receipts, cannot change the fitted predictive panel", () => {
  const origin = 672;
  const events = [{ kind: "issue", type: "arrive", object: "task", at: 1 },
    { kind: "issue", type: "complete", object: "task", at: 5 },
    { kind: "issue", type: "arrive", object: "offered", at: 673, observedAt: 673 }];
  const forecast = extras => {
    const store = ingest([{ source: "enterprise", repo: "x", observedAt: 0, events: [...events, ...extras],
      coverage: [{ start: 0, end: 696, types: Object.values(classes).flat(), status: "complete" }] }], secret);
    return freezeWindow({ store, start: 0, end: 696, source: "synthetic", plan: boundary(), enterprise: 1,
      scope: "enterprise", archetype: "test" }, origin, { peers: [], means: { product: 1, arrivals: 0, effort: 0, resolved: 0 } });
  };
  const before = forecast([]);
  assert.ok("forecasts" in before && before.forecasts.length);
  assert.deepEqual(before, forecast([
    { type: "arrive", kind: "maintenance", object: "secret", at: 684, observedAt: 684 },
    { type: "complete", kind: "issue", object: "offered", at: 690, observedAt: 690 },
    { type: "install", kind: "automation", object: "late", at: 4, observedAt: origin },
  ]));
});

test("one shared dependency release creates real work in both portfolios, not product credit", () => {
  const repos = ["a", "b"];
  const initial = { version: 1, origin: 0, items: [], repos, actors: [], automation: repos, policies: {}, capacity: 1,
    assets: repos.map((repo, i) => ({ repo, id: `build-${i}`, owner: "default-0", dependencies: { runtime: "1.0.0" },
      kind: "actions", created: -1, configuration: 1, implementation: 2, documentation: true, debt: 0, backlog: [] })),
    predictive: { shared: { pin: "runtime", major: 1, probability: 1 } } };
  const sim = continuation(initial, [], { maintenance: true, environmentRates: { churn: 0, evolution: 0 } }, 51);
  for (let i = 0; i < 168; i++) sim.step();
  const events = sim.evidence(), measured = projection(initial, events, 168).path.at(-1);
  assert.deepEqual([measured.arrivals, measured["arrivals:dependency"], measured.resolved], [2, 2, 2]);
  assert.ok(measured.throughput > measured.resolved);
  assert.equal(measured.value, 0);
  assert.equal(measured.effort, measured["effort:dependency"]);
  assert.ok(measured.effort > 0 && sim.world.humanLabor().spent >= measured.effort);
  assert.ok(sim.lifecycles.every(l => l.assets[0].dependencies.runtime === "2.0.0"));
});

test("hierarchical exposure shrinks sparse categories without creating a second incident", () => {
  const asset = { enterprise: "a", organization: "o", repository: "r", technology: "action", population: "owners",
    weeks: 1, counts: { evolution: 1, preventive: 0, security: 0, dependency: 0, deferred: 0, corrective: 0 } };
  const peer = { ...asset, enterprise: "b", weeks: 50, counts: { ...asset.counts, evolution: 5 } };
  const rates = poolHazards(asset, [asset, peer]);
  assert.ok(rates.evolution > .1 && rates.evolution < 1);
  assert.equal(rates.security, 0);
});

test("proper scores, correlated factors and backlog constraints have distinct units", () => {
  const s = predictiveScore([1, 1], 4, 3);
  assert.deepEqual([s.crps, s.wis, s.error, s.brier, s.sharpness], [3, 3, -3, 1, 0]);
  const variance = uncertainty([0, 1].flatMap(stream => [0, 1].map(demand => ({
    stream, demand, parameter: 0, initial: 0, family: "a", product: stream + 2 * demand }))), "product");
  assert.deepEqual([variance.stream, variance.demand, variance.interactions], [.25, 1, 0]);
  const row = { product: 8, resolved: 1, arrivals: 0, effort: 1 };
  const sample = baselineRegistry(Array(14).fill(row), { origin: 0, productStock: 1, maintenanceStock: 0 }, row);
  assert.equal(sample([], 168, 5).queueing.product, 1);
  assert.equal(sample([{ at: 23, kind: "issue" }], 168, 5).queueing.product, 2);
  assert.equal(sample([], 168, 5).queueing.resolved, 0);
});

test("development locks the reference per cell; forecast support cannot authorize an intervention", () => {
  const inputs = protocol.horizons.flatMap(h => protocol.modes.flatMap(mode => Array.from({ length: 6 }, (_, enterprise) => {
    const actual = Object.fromEntries(protocol.targets.map(k => [k, 1]));
    const models = Object.fromEntries([...competitors, "lifecycle"].map(k => [k, [k === "block" ? actual : { ...actual, product: 0 }]]));
    return { h, mode, enterprise, actual, thresholds: actual, models };
  })));
  assert.equal(learn(inputs)["generated:2016:product"].baseline, "block");
  const context = { h: 24, target: "product", archetype: "small", coverage: "complete", category: "forecast", regime: "steady" };
  const evidence = { synthetic: true, empirical: 10, failures: [] };
  assert.equal(applicability(context, evidence).status, "Supported");
  assert.equal(applicability({ ...context, category: "capacity" }, evidence).status, "Abstain");
  assert.equal(applicability({ ...context, regime: "outside" }, evidence).status, "Out of distribution");
  assert.equal(applicability({ ...context, coverage: "partial" }, evidence).status, "Unsupported");
  assert.equal(applicability(context, { ...evidence, empirical: 0 }).status, "Exploratory");
});

test("independent confirmation retains stress failures and flags poor recovery despite better upkeep", () => {
  const cases = confirmation.diagnostics;
  assert.deepEqual(cases.map(d => d.scenario), protocol.scenarios);
  assert.deepEqual(cases.filter(d => d.shared).map(d => d.scenario), ["dependencies"]);
  assert.ok(cases.every(d => d.repairError < 0));
  const aging = cases.find(d => d.scenario === "aging");
  assert.ok(aging.losses.aging < aging.losses.hazard);
  for (const mode of protocol.modes) {
    const summaries = confirmation.summaries.filter(s => s.mode === mode);
    assert.deepEqual(summaries.map(s => s.h), protocol.horizons);
    for (const s of summaries) {
      assert.equal(s.enterprises, cases.length);
      assert.equal(s.regimes.find(r => r.regime === "outside").metrics.product.assessment.status, "Out of distribution");
      assert.notEqual(s.metrics.product.assessment.status, "Supported");
    }
    const { product, arrivals, effort } = summaries.at(-1).metrics;
    for (const m of [arrivals, effort]) assert.ok(m.scores.lifecycle.crps < m.scores.combined.crps);
    assert.ok(product.scores.lifecycle.crps > product.scores[product.baseline].crps);
    assert.ok(product.scores.lifecycle.coverage < protocol.minCoverage90);
    assert.equal(product.assessment.status, "Abstain");
  }
});
