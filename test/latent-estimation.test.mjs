import assert from "node:assert/strict";
import test from "node:test";
import {
  estimateCaptureRecapture, estimateLogLinear, estimateObservedCount, filterLatentCounts,
  estimateWeightedCount, hierarchicalEstimate, measure, normalCdf, partialIdentificationBounds, particleFilter,
} from "../src/engine/latent-estimation.js";
import { invisibleChallenge, invisibleEnterprise } from "../src/engine/ecosystem/invisible-enterprise.js";
import { random } from "../src/engine/util.js";

test("capture estimators use only source membership, not record order or unrelated metadata", () => {
  const records = [];
  for (let mask = 1; mask < 8; mask++) {
    for (let n = 0; n < 10; n++) {
      const key = `${mask}-${n}`;
      for (let source = 0; source < 3; source++) {
        if (mask & (1 << source)) records.push({ key, source: ["a", "b", "c"][source] });
      }
    }
  }
  const sources = ["a", "b", "c"];
  const baseline = estimateLogLinear(records, sources);
  const withMetadata = estimateLogLinear(records.toReversed().map((row, i) =>
    ({ ...row, at: 1000 - i, privateLabel: "must-not-affect-fit" })), sources);
  assert.equal(estimateObservedCount(records, sources).estimate, 70);
  assert.equal(estimateWeightedCount(["a", "b", "c"].map(key =>
    ({ key, source: "audit", inclusion: .5 })), "audit", { population: 10 }).estimate, 6);
  assert.equal(baseline.converged, true);
  assert.ok(Math.abs(baseline.unseen - 10) < 1e-6);
  assert.deepEqual(withMetadata, baseline);

  const overlap = estimateCaptureRecapture(new Set(["1", "2", "3"]), new Set(["2", "3", "4"]));
  assert.equal(overlap.overlap, 2);
  assert.ok(Math.abs(overlap.estimate - 13 / 3) < 1e-10);
  assert.equal(estimateCaptureRecapture(new Set(["a"]), new Set(["b"])).estimate, null);
});

test("filtering stays causal while smoothing and forecasting report their own uncertainty", () => {
  const short = filterLatentCounts([4], { sensitivity: .5, forecastSteps: 2 });
  const longer = filterLatentCounts([4, 100], { sensitivity: .5, forecastSteps: 2 });
  assert.equal(short.filtered[0].mean, longer.filtered[0].mean);
  assert.notEqual(longer.smoothed[0].mean, longer.filtered[0].mean);
  assert.equal(short.forecast.length, 2);
  assert.ok(short.filtered[0].lower <= short.filtered[0].mean);
  assert.ok(short.filtered[0].mean <= short.filtered[0].upper);
  assert.equal(filterLatentCounts([null]).filtered[0].observed, null);
  assert.ok(Math.abs(normalCdf(0) - .5) < 1e-6);
  assert.ok(normalCdf(2) > .97);
});

test("particle and hierarchical estimates are reproducible and retain sampling diagnostics", () => {
  const options = { particles: 64, sensitivity: .6, arrivals: 1, random: random("latent-test") };
  const first = particleFilter([3, 5, null, 2], options);
  const second = particleFilter([3, 5, null, 2], { ...options, random: random("latent-test") });
  assert.deepEqual(first, second);
  assert.equal(first.history.length, 4);
  assert.ok(first.history.every(row => row.ess > 0 && row.ess <= first.particles));

  const hierarchy = hierarchicalEstimate([
    { group: "small", count: 1, exposure: 2 },
    { group: "large", count: 16, exposure: 100 },
  ]);
  assert.equal(hierarchy.length, 2);
  assert.ok(hierarchy[0].rate > .01);
  assert.ok(hierarchy[0].rate < .5);
});

test("partial-identification envelopes preserve uncertainty and measurement missingness is explicit", () => {
  const bounds = partialIdentificationBounds({ observed: 8, population: 128,
    sensitivity: [.2, .8], specificity: [.95, .995], reporting: [.5, .9] });
  assert.equal(bounds.pointEstimate, null);
  assert.equal(bounds.feasible, true);
  assert.ok(bounds.lower <= bounds.upper);
  assert.ok(bounds.upper <= 128);
  const incompatible = partialIdentificationBounds({ observed: 100, population: 100,
    sensitivity: [.1, .5], specificity: [1, 1], reporting: [.5, .5] });
  assert.equal(incompatible.feasible, false);
  assert.equal(incompatible.lower, 0);
  assert.equal(incompatible.upper, 100);

  const complete = measure({ truth: true, sensitivity: 1, specificity: 1, coverage: 1,
    reporting: 1, random: () => 0 });
  const suppressed = measure({ truth: true, sensitivity: 1, specificity: 1, coverage: 1,
    reporting: 1, missingness: "mnar", suppression: 1, random: () => 0 });
  assert.deepEqual(complete, { observed: true, finding: true });
  assert.deepEqual(suppressed, { observed: false, finding: null });
  assert.equal(Object.hasOwn(complete, "truth"), false);
});

test("enterprise trajectories replay and expose aggregate estimates, not latent identifiers", () => {
  const config = { audit: 2, governance: "upper", estimator: "bayes", closedLoop: 1, budget: 120 };
  const run = () => {
    const model = invisibleEnterprise(19, config, 35);
    for (let day = 0; day < 35; day++) model.advance();
    return model;
  };
  const first = run(), second = run();
  assert.deepEqual(first.history(), second.history());
  const state = first.measures();
  assert.ok(state.actualDebt >= state.hidden);
  assert.ok(state.upper >= state.lower);
  assert.ok(state.audits > 0);
  assert.ok(state.spent <= config.budget);
  assert.ok(state.riskProbability >= 0 && state.riskProbability <= 1);
  assert.ok(state.brier >= 0 && state.brier <= 1);
  assert.ok(state.logScore >= 0);
  assert.equal(Object.hasOwn(state, "condition"), false);
  assert.equal(Object.hasOwn(state, "component"), false);
});

test("challenge withholds ground truth until a diagnosis is committed", () => {
  const challenge = invisibleChallenge(7);
  const initial = challenge.current();
  assert.equal(initial.alertsA, initial.alertsB);
  assert.equal(initial.truthA, -1);
  assert.equal(initial.truthB, -1);
  assert.ok(initial.upperA - initial.lowerA > 50);
  const after = challenge.purchase("audit");
  assert.equal(after.samples, 1);
  assert.ok(after.remainingCredits < initial.remainingCredits);
  assert.equal(after.truthA, -1);
  const revealed = challenge.commit(after.estimateA > after.estimateB ? "A" : "B");
  assert.ok(revealed.truthA > 0);
  assert.ok(revealed.truthB > revealed.truthA);
  assert.ok([0, 1].includes(revealed.correct));
  assert.throws(() => challenge.purchase("provider"), /already committed/);
});
