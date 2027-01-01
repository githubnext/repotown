import assert from "node:assert/strict";
import test from "node:test";
import { adoptionObservation } from "../public/cracktro/studies/adoption-trial.js";
import { calibrationPanels } from "../src/studies/adoption-calibration.mjs";
import { arrivals, forecastOpenings, openingMetrics } from "../src/studies/structural-arrivals.mjs";

const { arms, seeds } = calibrationPanels().specs.native;
const rows = seeds.flatMap(seed => Object.values(arms).map(config => adoptionObservation(seed, config)));

test("fixed-origin forecasts retain zero days and do not extrapolate native beyond four days", () => {
  const report = arrivals(rows);
  assert.deepEqual(arrivals(rows.toReversed()), report);
  assert.equal(report.correlations.length, 3);
  assert.ok(report.correlations.every(c => Number.isFinite(c.observed)));
  assert.deepEqual(report.survivors, []);
  assert.deepEqual(report.folds.find(f => f.repo === "cli/cli").windows[0].target.daily, [5, 10, 0, 7]);
  for (const { training, windows: [four, seven] } of report.folds) {
    assert.equal(seven.native, null);
    assert.ok(four.native.every(c => !c.joint));
    assert.equal(seven.models.replay.volume.mean, (training[0].volume + training[1].volume) / 2);
    for (const [name, model] of Object.entries(seven.models))
      assert.deepEqual(model.daily.slice(0, 4), four.models[name].daily);
  }
});

test("the models generate integer hourly openings, preserving replay and renewal batches", () => {
  const training = [Array.from({ length: 168 }, (_, i) => i % 12 ? 0 : 2)];
  const paths = forecastOpenings(training, 1);
  assert.deepEqual(paths.replay, training);
  for (const batch of Object.values(paths))
    assert.ok(batch.every(p => p.length === 168 && p.every(n => Number.isInteger(n) && n >= 0)));
  assert.ok(paths.renewal.every(path => path.filter(Boolean).every(n => n === 2)));
  assert.ok(paths.nhpp.every(path => path.every((n, i) => i % 12 === 0 || !n)));
  assert.ok(paths.selfExciting.some(path => path.some((n, i) => i % 12 && n)));
  assert.equal(openingMetrics(Array(24).fill(0)).burstiness, null);
  assert.equal(openingMetrics(Array(24).fill(0)).lag1, null);
  const periodic = openingMetrics(training[0]);
  assert.equal(periodic.tiedGapShare, 14 / 27);
  assert.equal(periodic.lag24, 1);
  assert.equal(openingMetrics(Array(24).fill(0).with(0, 5)).burstiness, null);
});

test("arrival panel rejects spent protected seeds, missing and repeated cells", () => {
  assert.throws(() => arrivals(rows.slice(1)), /complete/);
  assert.throws(() => arrivals(rows.with(0, rows[1])), /Incomplete/);
  assert.throws(() => arrivals(rows.with(0, { ...rows[0], seed: 830101 })), /development/);
});
