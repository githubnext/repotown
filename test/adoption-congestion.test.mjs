import assert from "node:assert/strict";
import test from "node:test";
import { adoptionObservation } from "../public/cracktro/studies/adoption-trial.js";
import { adoptionCongestion } from "../src/studies/adoption-congestion.mjs";

const pair = (seed, config = {}) => [0, 1].map(mask => adoptionObservation(seed, {
  mask, testingMode: "natural", verificationDemand: true, laborAccounting: true, defectLineage: true, ...config,
}));
const native = pair(223);

test("the visible queue ends on first verdict, not assignment, approval, repair or cutoff for every PR", () => {
  const row = native[1];
  const { assisted: s } = adoptionCongestion(native).contrasts[0];
  const pulls = row.quality.production.pulls;
  const { sinceSeconds, cutoffSeconds } = row.labor.window;
  const exits = new Map(pulls.map(p => [p.pull, cutoffSeconds]));
  for (const a of row.attempts) {
    if (a.verdictAt !== null) exits.set(a.pull, Math.min(exits.get(a.pull), a.verdictAt));
  }
  const residence = pulls.reduce((n, p) => n + exits.get(p.pull) - p.initialRequestedAt, 0);
  assert.equal(s.metrics.meanOutstanding, residence / (cutoffSeconds - sinceSeconds));
  assert.notEqual(residence / 3600, s.metrics.reviewWaitingHours);
  assert.equal(s.metrics.reviewServiceHours, row.attempts.reduce((n, a) => n + a.serviceSeconds, 0) / 3600);
  assert.ok(s.metrics.reviewServiceHours > s.metrics.reviewInspectionHours);
  const seen = [...exits.values()].filter(t => t < cutoffSeconds).length;
  assert.ok(seen < row.values.verdicts && seen < pulls.length);
  assert.equal(s.latency.reduce((a, b) => a + b), seen);
  assert.equal(s.participants[0], pulls.length - seen);
  assert.equal(s.extraHeads.reduce((a, b) => a + b), seen);
  assert.ok(s.extraHeads[1] > 0 && s.metrics.repairRevisions > s.extraHeads[1]);
  const quiet = s.fit.find(f => f.repo === "expressjs/express");
  assert.equal(quiet.latencyTV, null);
  assert.equal(quiet.extraHeadsTV, null);
  assert.equal(quiet.reviewerHHIDelta, null);
  assert.equal(quiet.participantsTV, seen / pulls.length);
  assert.equal(s.fit.find(f => f.repo === "cli/cli").dailyW1, 3);
});

test("waiting compares arm means within controls, retaining seed pairs and unsupported arrival strata", () => {
  const pairs = [native, pair(7), pair(19), pair(41)];
  const rows = [...pairs.flat(), ...pair(223, { specialist: true })];
  const report = adoptionCongestion(rows);
  assert.deepEqual(adoptionCongestion(rows.toReversed()), report);
  assert.equal(report.contrasts.length, 2);
  const baseline = report.contrasts.find(c => !c.controls.specialist);
  const specialist = report.contrasts.find(c => c.controls.specialist);
  const totals = [0, 1].map(i => pairs.reduce((n, p) => n + p[i].values.reviewWaitingHours, 0));
  assert.ok(Math.abs(baseline.waiting.percentChange - 100 * (totals[1] / totals[0] - 1)) < 1e-9);
  assert.equal(baseline.waiting.ci95Percent.length, 2);
  assert.equal(specialist.waiting.nPairs, 1);
  assert.equal(specialist.waiting.ci95Hours, null);
  const high = baseline.arrivalOverlap.find(r => r.repo === "nodejs/node");
  assert.equal(high.burstinessAndVolume.nPairs, 0);
  assert.equal(high.burstinessAndVolume.percentChange, null);
});

test("congestion rejects incomplete, duplicate, unmatched or mistimed evidence", () => {
  const [a, b] = native;
  assert.throws(() => adoptionCongestion([a]), /Incomplete/);
  assert.throws(() => adoptionCongestion([a, b, b]), /Duplicate/);
  assert.throws(() => adoptionCongestion([a, { ...b, inputs: { ...b.inputs, flakePercent: 999 } }]), /unmatched/);
  const invalid = structuredClone(b);
  invalid.quality.production.pulls[0].initialRequestedAt = null;
  assert.throws(() => adoptionCongestion([a, invalid]), /timing/);
});
