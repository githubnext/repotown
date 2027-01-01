import assert from "node:assert/strict";
import test from "node:test";
import evidence from "../spec/empirical/developer-behavior-evidence.json" with { type: "json" };

test("developer productivity references document source access and comparable estimands", () => {
  const ids = [
    "peng-2023-copilot-task",
    "cui-2026-three-field-experiments",
    "metr-2025-experienced-maintainers",
    "metr-2026-measurement-update",
  ];
  assert.equal(new Set(evidence.references.map(row => row.id)).size, evidence.references.length);
  for (const id of ids) {
    const reference = evidence.references.find(row => row.id === id);
    assert.ok(reference, id);
    for (const field of ["publicationVersion", "population", "treatment", "control", "tasks",
      "outcomeDefinition", "uncertainty", "bias", "applicability", "calibrationTarget", "validationStatus"]) {
      assert.ok(typeof reference[field] === "string" && reference[field].trim(), `${id}: ${field}`);
    }
    assert.ok(reference.transferAssumptions.length, id);
    assert.ok(reference.sourceVerification.method.trim(), id);
    assert.ok(reference.sourceVerification.sources.length, id);
    assert.ok(reference.sourceVerification.sources.every(source => new URL(source).protocol === "https:"), id);
    assert.ok(Array.isArray(reference.sourceVerification.unverified), id);
  }
});

test("developer model inputs and assessments remain synthetic rather than empirical fits", () => {
  for (const row of [...evidence.simulationEvidence.parameters, ...evidence.simulationEvidence.observables]) {
    assert.equal(row.evidenceClass, "synthetic");
  }
  assert.match(evidence.simulationEvidence.transferLimitations, /not independent empirical validation/);
});

test("incompletely verified productivity contrasts remain candidate targets", () => {
  for (const id of ["cui-2026-three-field-experiments", "metr-2025-experienced-maintainers"]) {
    const reference = evidence.references.find(row => row.id === id);
    assert.equal(reference.evidenceCategory, "empirically-supported", id);
    assert.match(reference.calibrationTarget, /Candidate empirical target only/, id);
    assert.match(reference.calibrationTarget, /No RepoTown parameter has been calibrated/, id);
    assert.ok(reference.sourceVerification.unverified.length, id);
  }
});

test("review and interruption studies retain provenance and noncausal boundaries", () => {
  for (const id of ["bacchelli-bird-2013-code-review", "sadowski-2018-google-code-review",
    "mcintosh-2014-review-quality", "parnin-rugaber-2011-resumption",
    "agentic-review-adoption-trajectories-2026"]) {
    const reference = evidence.references.find(row => row.id === id);
    assert.ok(reference, id);
    for (const field of ["population", "design", "treatment", "control", "outcomeDefinition",
      "uncertainty", "bias", "calibrationTarget"]) assert.ok(reference[field]?.trim(), `${id}: ${field}`);
    assert.equal(reference.evidenceCategory, "empirically-supported", id);
    assert.ok(reference.sourceVerification.sources.length, id);
    assert.ok(reference.sourceVerification.unverified.length, id);
    assert.ok(reference.limitations.length && reference.transferAssumptions.length, id);
  }
});
