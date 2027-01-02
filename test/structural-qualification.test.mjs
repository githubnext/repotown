import assert from "node:assert/strict";
import { before, test } from "node:test";
import { prepareStaffing } from "../public/cracktro/studies/adoption-staffing.js";
import { adoptionObservation } from "../public/cracktro/studies/adoption-trial.js";
import { aiTrustTown } from "../public/cracktro/studies/ai-trust-town.js";
import { adoptionInputs } from "../public/cracktro/studies/convergence-verification.js";
import { compressIntake, observationProtocol, resolveTreatment } from "../src/engine/adoption-treatment.js";
import { fingerprint } from "../src/engine/convergence-workload.js";
import { structuralPanels } from "../src/studies/adoption-structural.mjs";
import { sha256Hex } from "../src/studies/provenance.mjs";
import { checkStructuralPanel, qualification } from "../src/studies/structural-qualification.mjs";

// Only the design inputs use declared development seeds. All outcomes are
// unrelated fixtures; no challenge or external observations are opened.
let native, grid;
before(() => {
  const { specs } = structuralPanels();
  const templates = Object.values(specs.native.arms).map(config => adoptionObservation(223, config));
  const panel = name => specs[name].seeds.flatMap(seed => templates.map(row => {
    const requested = specs[name].arms[row.arm];
    const resolved = resolveTreatment(requested);
    const scenario = aiTrustTown(seed, resolved);
    const inputs = adoptionInputs(seed, scenario);
    if (resolved.compressedIntake) inputs.demand = compressIntake(inputs.demand);
    prepareStaffing(scenario, resolved);
    const population = scenario.game.simulation.developers;
    return { ...row, seed, requested, resolved, protocol: observationProtocol(resolved), inputs,
      demand: inputs.demand, workloadDigest: fingerprint(inputs.demand), population, populationDigest: fingerprint(population),
      effective: { ...row.effective, verificationMinutes: resolved.minutes } };
  }));
  native = panel("native");
  grid = Object.fromEntries(["grid-100-15", "grid-50-15", "grid-50-30", "pressure-100-15"].map(name => [name, panel(name)]));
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
  assert.deepEqual(report.holdouts, changed.holdouts);
  assert.equal(changed.holdouts.manifestDigest, null);
  const { rules, sha256 } = changed.holdouts.preregistration;
  assert.equal(sha256Hex(rules), sha256);
  for (const name of ["organization", "time", "intervention"])
    assert.deepEqual(changed.holdouts[name], { status: "reserved", observations: 0 });
  assert.ok(changed.development.missingPanels.every(k => !k.startsWith("challenge-")));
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
  assert.throws(() => qualification({ native: [...native.slice(0, 8), ...reused, ...native.slice(16)] }), /inputs/);
});

test("screen every design before reading any outcomes, including a late substitution with valid digests", () => {
  const guarded = { ...native[0], get values() { return assert.fail("read outcomes before preflight"); } };
  const panels = { native: [guarded, ...native.slice(1)] };
  const { specs } = structuralPanels();
  checkStructuralPanel("native", panels.native, specs.native);
  assert.throws(() => checkStructuralPanel("native", panels.native, { ...specs.native, seeds: specs["grid-100-15"].seeds }),
    /Unexpected structural seed/);
  for (const name of ["challenge-regular", "challenge-compressed"])
    assert.throws(() => qualification({ ...panels, get [name]() { return assert.fail("opened challenge"); } }), /development/);
  const point = "pressure-100-15";
  const rows = grid[point];
  const last = rows.at(-1);
  const check = (replacement, error) =>
    assert.throws(() => qualification({ ...panels, [point]: [...rows.slice(0, -1), replacement] }), error);
  check({ ...last, seed: 831201, inputs: { ...last.inputs, seed: 831201 } }, /development/);
  check(rows[0], /Duplicate/);
  check({ ...last, effective: { ...last.effective, strategy: "ai-generated" } }, /treatment/);
  check({ ...last, effective: { ...last.effective, reviewerIds: ["eli", "fay"] } }, /assignment/);
  const population = structuredClone(last.population);
  population.gus.skills.api++;
  check({ ...last, population, populationDigest: fingerprint(population) }, /inputs/);
  const regular = grid["grid-100-15"];
  const substituted = rows.map((r, i) => ({ ...r, inputs: regular[i].inputs,
    demand: regular[i].demand, workloadDigest: regular[i].workloadDigest }));
  assert.throws(() => qualification({ ...panels, [point]: substituted }), /inputs/);
});

test("cross-trained board order is valid, but substituting eligibility is not", () => {
  const name = "cross-trained";
  const { arms, seeds, template } = structuralPanels().specs[name];
  const row = adoptionObservation(seeds[0], arms.A);
  const spec = { template, seeds: [seeds[0]], arms: { A: arms.A } };
  checkStructuralPanel(name, [row], spec);
  row.effective.reviewerDomains.ada = ["api"];
  assert.throws(() => checkStructuralPanel(name, [row], spec), /assignment/);
});

test("strict stress tests retain missing pairs and contradictions separately by intake", () => {
  const rows = grid["pressure-100-15"].map(r => ({ ...r, values: { ...r.values, reviewWaitingHours: 0 } }));
  rows[1].values.reviewWaitingHours = null;
  const { stressTests, predictions } = qualification({ native, ...grid, "pressure-100-15": rows });
  const wait = contrast => predictions.findIndex(p => p.metric === "reviewWaitingHours" && p.contrast === contrast);
  const pressure = stressTests.panels["pressure-100-15"];
  assert.equal(pressure.deltas[wait("B-A")], null);
  assert.deepEqual(pressure.missingSeeds, { [wait("B-A")]: [830101] });
  assert.equal(pressure.deltas[wait("D-C")], 0);
  assert.ok(pressure.counterexamples.includes(wait("D-C")));
  assert.ok(!pressure.counterexamples.includes(wait("B-A")));
  assert.equal(stressTests.inconclusive, 1);
  assert.equal(stressTests.panels["grid-100-15"].deltas[wait("B-A")], predictions[wait("B-A")].delta);
  assert.ok(stressTests.counterexamples >= 3);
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
