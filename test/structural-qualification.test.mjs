import assert from "node:assert/strict";
import { before, test } from "node:test";
import { adoptionObservation } from "../public/cracktro/studies/adoption-trial.js";
import { observationProtocol, resolveTreatment } from "../src/engine/adoption-treatment.js";
import { fingerprint } from "../src/engine/convergence-workload.js";
import { structuralPanels } from "../src/studies/adoption-structural.mjs";
import { qualification } from "../src/studies/structural-qualification.mjs";

// Only unrelated fixture towns. Never open protected outcomes in a test.
let native, grid;
before(() => {
  const { specs } = structuralPanels();
  const { arms, seeds } = specs.native;
  const templates = Object.values(arms).map(config => adoptionObservation(223, config));
  native = seeds.flatMap(seed => templates.map(row => {
    const demand = structuredClone(row.demand);
    demand[0][0].push(`fixture-${seed}`);
    return { ...row, seed, demand, workloadDigest: fingerprint(demand), inputs: { ...row.inputs, seed, demand } };
  }));
  grid = Object.fromEntries(["grid-100-15", "grid-50-15", "grid-50-30"].map(name => [name, native.map(row => {
    const seed = row.seed + 100;
    const requested = specs[name].arms[row.arm];
    const resolved = resolveTreatment(requested);
    return { ...row, seed, requested, resolved, protocol: observationProtocol(resolved),
      inputs: { ...row.inputs, seed, verificationMinutes: resolved.minutes },
      effective: { ...row.effective, verificationMinutes: resolved.minutes } };
  })]));
});

test("spent control and intervention seeds cannot qualify a fresh holdout or alter native predictions", () => {
  const report = qualification({ native });
  const changed = qualification({ ...grid, native: native.toReversed() });
  assert.deepEqual(changed, qualification({ native, ...grid }));
  assert.equal(changed.negativeControls.agentHazard.comparisons, 16);
  assert.equal(changed.negativeControls.verificationMinutes.comparisons, 8);
  assert.deepEqual(changed.predictions, report.predictions);
  assert.notEqual(changed.development.sha256, report.development.sha256);
  assert.ok(changed.development.seeds.includes(830101));
  assert.equal(changed.status, "abstain");
  for (const name of ["organization", "time", "intervention"])
    assert.deepEqual(changed.holdouts[name], { status: "reserved", observations: 0 });
  for (const name of ["reproducibility", "statisticalSupport", "empiricalValidity", "interventionValidity"])
    assert.equal(changed.dimensions[name].status, "unqualified");
  const [first, ...rest] = grid["grid-50-15"];
  const altered = { ...first, values: { ...first.values, reviewWaitingHours: first.values.reviewWaitingHours + 1 } };
  const broken = qualification({ native, ...grid, "grid-50-15": [altered, ...rest] });
  assert.deepEqual(broken.negativeControls.agentHazard.mismatches, ["grid-50-15/830101/A"]);
  assert.deepEqual(broken.negativeControls.verificationMinutes.mismatches, ["grid-50-30/830101/A"]);
  assert.equal(broken.dimensions.internalValidity.status, "contradicted");
});

test("reject off-split rows before reading outcomes, and reject incomplete or relabelled panels", () => {
  const [first, ...rest] = native;
  const protectedRow = { seed: 831001, inputs: { seed: 831001 }, get values() { return assert.fail("opened holdout"); } };
  assert.throws(() => qualification({ native, hidden: [protectedRow] }), /development seeds/);
  assert.throws(() => qualification({ native: rest }), /Incomplete/);
  assert.throws(() => qualification({ native: [rest[0], ...rest] }), /Duplicate/);
  assert.throws(() => qualification({ native: [{ ...first, seed: 830101 }, ...rest] }), /development seeds/);
  assert.throws(() => qualification({ native: [{ ...first, requested: rest[0].requested }, ...rest] }), /treatment/);
  const reused = native.slice(0, 8).map(row => ({ ...row, seed: 830002, inputs: { ...row.inputs, seed: 830002 } }));
  assert.throws(() => qualification({ native: [...native.slice(0, 8), ...reused, ...native.slice(16)] }), /Repeated/);
});

test("a placebo failure contradicts isolation without dropping its cell; a tie refutes a strict direction", () => {
  const rows = native.map(row => ({ ...row, values: { ...row.values,
    cleanMerges: 0, merges: row.values.defectiveMerges } }));
  const report = qualification({ native: rows });
  assert.equal(report.dimensions.internalValidity.status, "unqualified");
  assert.ok(report.predictions.some(p => p.metric === "cleanMerges" && p.status === "counterexample"));
  rows[0].values.delegations++;
  const changed = qualification({ native: rows });
  assert.equal(changed.dimensions.internalValidity.status, "contradicted");
  assert.deepEqual(changed.negativeControls.manualDelegation.mismatches, ["native/830001/A"]);
  assert.deepEqual(changed.predictions, report.predictions);
});
