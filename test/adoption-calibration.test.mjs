import assert from "node:assert/strict";
import test from "node:test";
import { createStudiesService } from "../src/studies/api.mjs";
import { resolveTreatment, validateDesign } from "../src/engine/adoption-treatment.js";

test("calibration panels round-trip through Studies without changing the historical control", async () => {
  const service = createStudiesService();
  const { specs } = await service.adoptionPanels(undefined, undefined, true);
  const historical = await service.adoptionPanels(undefined, "native");
  assert.deepEqual(specs.native.arms, historical.arms);
  for (const spec of Object.values(specs)) {
    const validation = await service.validate(spec);
    assert.ok(validation.valid, JSON.stringify(validation.errors));
    assert.deepEqual(validation.normalized.arms, spec.arms);
  }
  const mixed = structuredClone(specs["grid-100-15"].arms);
  mixed.B.agentHazard = 0.5;
  assert.throws(() => validateDesign(mixed), /Unmatched/);
});

test("hazard overrides cannot silently bind to the wrong population", () => {
  for (const agentHazard of [0, 2.51, NaN, "1", null])
    assert.throws(() => resolveTreatment({ mask: 1, agentHazard }), /agentHazard/);
  for (const options of [{ defects: "matched" }, { panel: "review-ready" }, { panel: "endogenous" }])
    assert.throws(() => resolveTreatment({ mask: 0, agentHazard: 1, ...options }), /agentHazard/);
});
