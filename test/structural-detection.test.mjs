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

test("first loss credits the furthest stage per introduced defect, not each rerun", () => {
  const { firstLoss, totals } = result.targeted;
  const trace = panels.targeted[0].testingFunnel.detectionTrace;
  const rows = trace.flatMap(d => d.evaluations);
  const distinct = key => new Set(rows.filter(e => e[key]).map(e => e.defect)).size;
  assert.ok(totals.affectedPairs > totals.affectedUniqueDefects);
  assert.ok(firstLoss.noEvaluation > 0);
  assert.equal(firstLoss.noEvaluation + firstLoss.noAffectedComponent, totals.introducedDefects - totals.affectedUniqueDefects);
  assert.equal(firstLoss.missedTrigger, totals.affectedUniqueDefects - distinct("triggered"));
  assert.equal(firstLoss.missedObservation, distinct("triggered") - distinct("observed"));
  assert.equal(firstLoss.missedRecognition, distinct("observed") - distinct("recognized"));
  assert.equal(firstLoss.unknown, totals.distinctDetections);
  assert.equal(firstLoss.independent, 0);
  assert.equal(Object.values(firstLoss).reduce((s, n) => s + n, 0), totals.introducedDefects);
});

test("coverage follows the executed asset revision, not blocked selections or the final suite", () => {
  const trace = panels.targeted[0].testingFunnel.detectionTrace.filter(d => d.ran);
  const { all, flaggedIncorrect, notFlagged } = result.targeted.coverage;
  assert.equal(all.executions, result.targeted.totals.executions);
  assert.equal(flaggedIncorrect.executions + notFlagged.executions, trace.length);
  assert.ok(all.codeCoverage > all.behavioralCoverage);
  assert.equal(all.behavioralCoverage, trace.reduce((s, d) => s + d.coverage.behavioralCoverage, 0) / trace.length);
  assert.equal(flaggedIncorrect.affected.pairs + notFlagged.affected.pairs, result.targeted.affected.pairs);
  assert.equal(flaggedIncorrect.affected.recognized + notFlagged.affected.recognized, result.targeted.affected.recognized);
});

test("fixed faults separate execution coverage, behavioral coverage and recognition", () => {
  const { shared, executionOnly, behavioralOnly, offTarget, zeroCoverage, lowObservability,
    zeroOracle, clean, brokenAssertion } = result.probes;
  assert.ok(shared.recognized > 0);
  assert.equal(clean.pairs, 0);
  assert.equal(clean.detectionRate, null);
  assert.equal(clean.failedChecks, 0);
  assert.equal(brokenAssertion.failedChecks, clean.checks);
  assert.equal(brokenAssertion.nonDefectFailures, brokenAssertion.failedChecks);
  assert.equal(brokenAssertion.recognized, 0);
  assert.equal(offTarget.triggered, 0);
  assert.equal(zeroCoverage.triggered, 0);
  for (const single of [executionOnly, behavioralOnly]) {
    assert.ok(single.recognized > 0);
    assert.ok(single.triggered < shared.triggered);
  }
  assert.ok(behavioralOnly.triggered > executionOnly.triggered);
  assert.equal(lowObservability.triggered, shared.triggered);
  assert.ok(lowObservability.observed < shared.observed);
  assert.equal(zeroOracle.observed, shared.observed);
  assert.equal(zeroOracle.recognized, 0);
});

test("recorded oracle independence neither implies correct assertions nor supplies missing sources", () => {
  const { shared, independentSpecifications, separateSources, separateExecutionOnly, executionOnly,
    sharedOracleOnly, missingOracle, incorrectOracle } = result.probes;
  assert.equal(independentSpecifications.observed, shared.observed);
  assert.ok(independentSpecifications.recognized > shared.recognized);
  assert.equal(independentSpecifications.confirmations.independent, 0);
  for (const name of ["differentSpecification", "differentModel", "differentOracle"]) {
    assert.equal(result.probes[name].observed, shared.observed);
    assert.equal(result.probes[name].confirmations.independent, 0);
  }
  for (const control of [separateSources, sharedOracleOnly, missingOracle, incorrectOracle]) {
    assert.equal(control.observed, shared.observed);
    assert.ok(control.recognized > 0);
  }
  assert.equal(sharedOracleOnly.confirmations.correlated, sharedOracleOnly.recognized);
  assert.equal(missingOracle.confirmations.unknown, missingOracle.recognized);
  assert.equal(separateSources.confirmations.independent, separateSources.recognized);
  assert.ok(incorrectOracle.recognized < separateSources.recognized);
  assert.equal(incorrectOracle.confirmations.independent, incorrectOracle.recognized);
  assert.equal(separateExecutionOnly.triggered, executionOnly.triggered);
  assert.ok(separateExecutionOnly.confirmations.independent > 0);
  assert.ok(separateExecutionOnly.confirmations.independent < separateSources.confirmations.independent);
});

test("reject missing, mismatched and contradictory detection evidence", () => {
  const invalid = mutate => {
    const copy = structuredClone(panels);
    mutate(copy.targeted[0].testingFunnel);
    assert.throws(() => detection(copy), /trace|evaluation|selection/);
  };
  invalid(f => f.detectionTrace.pop());
  invalid(f => f.detectionTrace.push(f.detectionTrace[0]));
  invalid(f => { delete f.detectionTrace[0].coverage; });
  invalid(f => { f.detectionTrace[0].coverage.behavioralCoverage = 2; });
  invalid(f => { f.detectionTrace.flatMap(d => d.evaluations).find(e => e.detected).observed = false; });
  invalid(f => { f.confirmations[0].classification = "independent"; });
  const incomplete = structuredClone(panels);
  incomplete.targeted[0].quality.lineage.defects.pop();
  assert.throws(() => detection(incomplete), /lineage/);
  assert.throws(() => detection({ ...panels, independent: panels.targeted }), /Unmatched/);
});
