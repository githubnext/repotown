import assert from "node:assert/strict";
import test from "node:test";
import { compressIntake, resolveTreatment } from "../src/engine/adoption-treatment.js";
import { createStudiesService } from "../src/studies/api.mjs";
import { checkPressure } from "../src/studies/adoption-structural-report.mjs";
import { structuralPanels } from "../src/studies/adoption-structural.mjs";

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
