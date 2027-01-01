import assert from "node:assert/strict";
import test from "node:test";
import { adoptionObservation } from "../public/cracktro/studies/adoption-trial.js";
import { calibrationPanels } from "../src/studies/adoption-calibration.mjs";
import { detection } from "../src/studies/structural-detection.mjs";

const config = calibrationPanels().specs["testing-change-targeted"].arms.A;
const run = options => adoptionObservation(830001, { ...config, ...options });
const panels = {
  targeted: [run({ structuralDetection: true })],
  independent: [run({ structuralDetection: true, independentSpecifications: true })],
};
const result = detection(panels);

test("trace is passive, reconciles native misses and does not promote an unknown detector", () => {
  const baseline = run({});
  const { confirmations, detectionTrace, ...funnel } = panels.targeted[0].testingFunnel;
  assert.deepEqual(funnel, baseline.testingFunnel);
  assert.deepEqual(panels.targeted[0].values, baseline.values);
  const { totals, affected } = result.targeted;
  assert.equal(totals.executions + totals.blockedExecutions, detectionTrace.length);
  assert.equal(totals.executions, totals.noLiveDefect + totals.noAffectedComponent + totals.executionsWithAffectedDefect);
  assert.ok(affected.missedTrigger > 0);
  assert.equal(affected.pairs, affected.missedTrigger + affected.missedObservation + affected.missedRecognition + affected.recognized);
  assert.equal(affected.recognized, totals.detections);
  assert.ok(confirmations.some(c => c.classification === "unknown"));
  assert.equal(totals.independentDetections, 0);
  assert.equal(result.contrast.detections.ci95, null);
  assert.deepEqual(result, JSON.parse(JSON.stringify(result)));
});

test("fixed faults distinguish reach, observation, oracle and source independence", () => {
  const { shared, independentSpecifications, separateSources, offTarget, zeroCoverage, lowObservability,
    zeroOracle, clean } = result.probes;
  assert.ok(shared.recognized > 0);
  assert.equal(clean.pairs, 0);
  assert.equal(clean.detectionRate, null);
  assert.equal(offTarget.triggered, 0);
  assert.equal(zeroCoverage.triggered, 0);
  assert.equal(lowObservability.triggered, shared.triggered);
  assert.ok(lowObservability.observed < shared.observed);
  assert.equal(zeroOracle.observed, shared.observed);
  assert.equal(zeroOracle.recognized, 0);
  assert.equal(independentSpecifications.observed, shared.observed);
  assert.ok(independentSpecifications.recognized > shared.recognized);
  assert.equal(independentSpecifications.confirmations.independent, 0);
  for (const name of ["differentSpecification", "differentModel", "differentOracle"]) {
    assert.equal(result.probes[name].observed, shared.observed);
    assert.equal(result.probes[name].confirmations.independent, 0);
  }
  assert.ok(result.probes.executionOnly.triggered < shared.triggered);
  assert.ok(separateSources.confirmations.independent > 0);
});

test("reject missing, mismatched and contradictory detection evidence", () => {
  const invalid = mutate => {
    const copy = structuredClone(panels);
    mutate(copy.targeted[0].testingFunnel);
    assert.throws(() => detection(copy), /trace|evaluation|selection/);
  };
  invalid(f => f.detectionTrace.pop());
  invalid(f => f.detectionTrace.push(f.detectionTrace[0]));
  invalid(f => { f.detectionTrace.flatMap(d => d.evaluations).find(e => e.detected).observed = false; });
  invalid(f => { f.confirmations[0].classification = "independent"; });
  assert.throws(() => detection({ ...panels, independent: panels.targeted }), /Unmatched/);
});
