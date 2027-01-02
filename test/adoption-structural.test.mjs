import assert from "node:assert/strict";
import test from "node:test";
import { compressIntake, resolveTreatment } from "../src/engine/adoption-treatment.js";
import { createStudiesService } from "../src/studies/api.mjs";
import { checkPressure, waitingEffect } from "../src/studies/adoption-structural-report.mjs";
import { challengeSeeds, structuralPanels } from "../src/studies/adoption-structural.mjs";
import { scoreBlocks } from "../src/studies/structural-challenge.mjs";
import receipt from "../spec/empirical/fixtures/agent-adoption-structural-v1.json" with { type: "json" };
import current from "../spec/empirical/fixtures/agent-adoption-structural-v2.json" with { type: "json" };
import historical from "../spec/empirical/fixtures/agent-adoption-calibration-v1.json" with { type: "json" };
import { sha256Hex } from "../src/studies/provenance.mjs";

test("marginal request waiting separates on-shift blockers from calendar residence", () => {
  const row = (reviewWaitingHours, onShiftBlockerSeconds) => ({
    values: { reviewWaitingHours }, verificationDemand: { onShiftBlockerSeconds },
  });
  const base = row(10, { "competing-assignment": 7200 });
  const change = waitingEffect(base, row(4, { "ci-prerequisites": 3600 }));
  assert.equal(change.offShift, -5);
  assert.equal(change["competing-assignment"], -2);
  assert.equal(change["ci-prerequisites"], 1);
  assert.equal(Object.values(change).reduce((a, b) => a + b), -6);
  assert.throws(() => waitingEffect(base, row(0, { "dispatch-delay": 1 })), /exceeds/);
  assert.throws(() => waitingEffect(base, row(1, { unclassified: 60 })), /Invalid/);
});

test("joint staffing coverage retains offsetting misses and scores block errors before averaging", () => {
  const forecast = { predicted: 1, interval: [0, 2] };
  const scored = scoreBlocks([-1, 3, 0, 2, 0, 0, 2, 2], forecast);
  assert.deepEqual(scored.misses, [challengeSeeds.slice(0, 2)]);
  assert.deepEqual(scored.residuals, [0, 0, -1, 1]);
  assert.equal(scored.mae, .5);
  assert.throws(() => scoreBlocks([1, 2], forecast), /Incomplete/);
  assert.throws(() => scoreBlocks([null, 3, 0, 2, 0, 0, 2, 2], forecast), /Incomplete/);
});

test("published structural replay retains the original control and all failed predictions", () => {
  const { scorecard, runs, audit } = receipt;
  assert.equal(scorecard.historical.canonicalSha256, sha256Hex(historical));
  const { specs } = structuralPanels();
  assert.deepEqual(Object.keys(runs), Object.keys(specs).filter(k => !k.startsWith("challenge-")));
  const spent = new Set(Object.keys(runs).flatMap(k => specs[k].seeds));
  assert.ok(challengeSeeds.every(seed => !spent.has(seed)));
  for (const [schedule, source] of [["regular", "grid"], ["compressed", "pressure"]]) {
    const challenge = specs[`challenge-${schedule}`];
    assert.deepEqual(challenge.seeds, challengeSeeds);
    assert.deepEqual(challenge.arms, specs[`${source}-100-15`].arms);
  }
  assert.deepEqual(scorecard.replay.changedControlTrials, []);
  assert.deepEqual(scorecard.replay.predictions.regular.misses, historical.scorecard.synthetic.holdoutMisses);
  for (const [i, point] of historical.scorecard.D2.entries()) {
    for (const [key, brackets] of Object.entries(point.reversals))
      assert.deepEqual(scorecard.maps.regular[i].reversals[key], brackets);
  }
  assert.deepEqual(audit.development.missingPanels, []);
  assert.deepEqual(scorecard.diagnostics.arrivals.survivors, []);
  assert.equal(scorecard.calibration.historyMatching, null);
  assert.equal(scorecard.calibration.abcSmc, null);
});

test("v2 preserves historical trials and maps and scores the same new outcomes under both forecasts", () => {
  const { scorecard, runs, audit } = current;
  assert.deepEqual(Object.keys(runs), Object.keys(structuralPanels().specs));
  for (const [key, previous] of Object.entries(receipt.runs)) {
    if (key === "targeted" || key === "independent")
      assert.deepEqual(scorecard.diagnostics.detection[key], receipt.scorecard.diagnostics.detection[key]);
    else assert.equal(runs[key].trialDigest, previous.trialDigest, key);
  }
  assert.deepEqual(scorecard.maps, receipt.scorecard.maps);
  assert.deepEqual(scorecard.replay.predictions, receipt.scorecard.replay.predictions);
  const { challenge } = scorecard;
  assert.equal(challenge.source, sha256Hex(receipt));
  assert.deepEqual(challenge.blocks.flat(), challengeSeeds);
  assert.ok(challengeSeeds.every(seed => !audit.development.seeds.includes(seed)));
  const targets = { replication: "regular", blind: "compressed", conditioned: "compressed" };
  for (const [name, target] of Object.entries(targets)) {
    const score = challenge[name];
    const { checks } = receipt.scorecard.replay.predictions[score.schedule];
    let failed = 0;
    for (const [contrast, metrics] of Object.entries(challenge.observed[target])) {
      for (const [metric, observed] of Object.entries(metrics)) {
        const result = scoreBlocks(observed, checks[contrast[0]][metric]);
        assert.deepEqual(score.effects[contrast][metric], result);
        failed += result.misses.length;
      }
    }
    assert.equal(score.failed, failed);
  }
});

test("structural panels are separate from calibration, reject incomplete reductions and validate as Studies", async () => {
  const service = createStudiesService();
  const { specs } = await service.adoptionPanels(undefined, undefined, false, true);
  assert.deepEqual(specs, structuralPanels().specs);
  await assert.rejects(service.adoptionPanels(undefined, undefined, true, true), /either/);
  await assert.rejects(service.adoptionPanels(["partial"], undefined, false, true), /distinct completed/);
  for (const spec of Object.values(specs)) {
    const result = await service.validate(spec);
    assert.ok(result.valid, JSON.stringify(result.errors));
    assert.deepEqual(result.normalized.arms, spec.arms);
  }
});

test("pressure changes timing only; task, context and population substitutions are not valid pairs", () => {
  const demand = Array.from({ length: 4 }, (_, i) => [[`task-${i}`, "ada", "api"]]);
  const row = tape => ({ seed: 7, inputs: { seed: 7, demand: tape, profiles: { ada: 1 } } });
  const compressed = compressIntake(demand);
  assert.deepEqual(compressed.map(d => d.length), [1, 2, 0, 1]);
  assert.deepEqual(compressed.flat(), demand.flat());
  checkPressure([row(demand)], [row(compressed)]);
  for (const change of [r => r.inputs.demand[1].reverse(), r => { r.inputs.profiles.ada++; },
    r => { r.inputs.demand[1][1][2] = "db"; }]) {
    const altered = structuredClone(row(compressed));
    change(altered);
    assert.throws(() => checkPressure([row(demand)], [altered]), /Unmatched/);
  }
  assert.throws(() => compressIntake(demand.slice(1)), /four/);
  assert.throws(() => resolveTreatment({ mask: 1, compressedIntake: true, horizon: "seven-day-drain",
    testingMode: "natural" }), /four-day/);
});
