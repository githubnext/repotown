import assert from "node:assert/strict";
import test from "node:test";
import { adoptionObservation } from "../public/cracktro/studies/adoption-trial.js";
import { calibrationPanels } from "../src/studies/adoption-calibration.mjs";
import { arrivals, forecastOpenings, openingMetrics, openingTape } from "../src/studies/structural-arrivals.mjs";

const { arms, seeds } = calibrationPanels().specs.native;
const rows = seeds.flatMap(seed => Object.values(arms).map(config => adoptionObservation(seed, config)));
const report = arrivals(rows);

test("opening tape separates carry-over, censoring and repairs and rejects pre-release work", () => {
  const row = { demand: [[["a"]], [["b"], ["c"]]], labor: { window: { sinceSeconds: 3600 } },
    tasks: { assessments: [{ pull: 1, target: "a" }, { pull: 2, target: "b" }] },
    quality: { production: { repairs: 3, ciRetries: 2, pulls: [
      { pull: 2, initialRequestedAt: 90001 }, { pull: 1, initialRequestedAt: 90000 },
    ] } } };
  const { workload, hours } = openingTape(row);
  assert.deepEqual(workload.submissions, [0, 2]);
  assert.equal(hours[24], 2);
  assert.equal(workload.carried, 1);
  assert.equal(workload.sameDay, 1);
  assert.equal(workload.unsubmitted, 1);
  row.quality.production.pulls.reverse();
  assert.deepEqual(openingTape(row).workload, workload);
  row.quality.production.pulls[1].initialRequestedAt = 89999;
  assert.throws(() => openingTape(row), /submission origin/);
});

test("fixed-origin forecasts retain zero days and do not extrapolate native beyond four days", () => {
  assert.deepEqual(arrivals(rows.toReversed()), report);
  assert.equal(report.correlations.length, 3);
  assert.ok(report.correlations.every(c => Number.isFinite(c.observed)));
  assert.deepEqual(report.folds.find(f => f.repo === "cli/cli").windows[0].target.daily, [5, 10, 0, 7]);
  for (const { training, windows: [four, seven] } of report.folds) {
    assert.equal(seven.native, null);
    assert.ok(four.native.every(c => !c.joint));
    assert.equal(seven.models.replay.volume.mean, (training[0].volume + training[1].volume) / 2);
    for (const [name, model] of Object.entries(seven.models))
      assert.deepEqual(model.daily.slice(0, 4), four.models[name].daily);
  }
});

test("the joint screen cannot combine different paths or accept a tied replay vote", () => {
  const cli = report.folds.find(f => f.repo === "cli/cli").windows[1].models.renewal;
  assert.ok(cli.joint < Math.min(cli.volumePass, cli.burstinessPass));
  const node = report.folds.find(f => f.repo === "nodejs/node").windows[1].models;
  assert.equal(node.replay.joint, node.replay.paths / 2);
  assert.ok(report.decision.failedWeeks.replay.includes("nodejs/node"));
  assert.ok(Object.values(node).every(m => m.falsifiers.outsideBand.lag1));
  assert.deepEqual(report.survivors, []);
  assert.equal(report.decision.simplestSurvivor, null);
});

test("empirical prediction bands retain replay endpoints and distinguish misses from impossible hours", () => {
  for (const { training, windows: [four, seven] } of report.folds) {
    const { replay } = seven.models;
    for (const [i, { p05, p95 }] of replay.daily.entries())
      assert.deepEqual([p05, p95], training.map(w => w.daily[i]).sort((a, b) => a - b));
    assert.equal(four.models.replay.falsifiers.outsideBand.weekendShare, null);
    assert.ok(replay.gapW1Hours.mean > 0 && replay.clockTV.mean > 0 && replay.weekdayTV.mean > 0);
  }
  const cli = report.folds.find(f => f.repo === "cli/cli").windows[1].models;
  assert.equal(cli.nhpp.falsifiers.impossible.hour, 4);
  assert.equal(cli.selfExciting.falsifiers.impossible.hour, 4);
  const express = report.folds.find(f => f.repo === "expressjs/express").windows[1].models;
  assert.equal(express.renewal.falsifiers.impossible.count, 5);
  assert.equal(express.nhpp.falsifiers.impossible, null);
  assert.equal(express.nhpp.falsifiers.outsideBand.tiedGapShare, true);
  assert.ok(report.correlations.every(c => c.predicted.replay.outsideBand && !c.predicted.nhpp.outsideBand));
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
  assert.throws(() => openingMetrics(Array(25).fill(1)), /complete days/);
  assert.throws(() => openingMetrics(Array(24)), /integer opening counts/);
  assert.throws(() => forecastOpenings([training[0].slice(24)], 1), /complete training weeks/);
});

test("arrival panel rejects spent protected seeds, missing and repeated cells", () => {
  assert.throws(() => arrivals(rows.slice(1)), /complete/);
  assert.throws(() => arrivals(rows.with(0, rows[1])), /Incomplete/);
  assert.throws(() => arrivals(rows.with(0, { ...rows[0], seed: 830101 })), /development/);
  const duplicate = structuredClone(rows);
  const { assessments } = duplicate.find(r => r.arm === "A").tasks;
  assessments.push(assessments[0]);
  assert.throws(() => arrivals(duplicate), /Opening identity/);
});
