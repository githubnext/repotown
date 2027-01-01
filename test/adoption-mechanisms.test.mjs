import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import historical from "../spec/empirical/fixtures/agent-adoption-qualification-v1.json" with { type: "json" };
import { adoptionPanels } from "../src/studies/adoption-panels.mjs";
import { analyzeMechanisms, rankSwitches, testingSummary } from "../src/studies/adoption-mechanisms.mjs";
import { createStudiesService } from "../src/studies/api.mjs";
import { adoptionObservation } from "../public/cracktro/studies/adoption-trial.js";

test("published mechanisms cover the declared design without replacing or dropping historical exclusions", () => {
  const report = JSON.parse(readFileSync(new URL("../spec/empirical/fixtures/agent-adoption-mechanisms-v1.json", import.meta.url), "utf8"));
  const { specs, protocols } = adoptionPanels(process.cwd());
  assert.deepEqual(report.protocols, protocols);
  assert.deepEqual(Object.keys(report.runs), Object.keys(specs));
  for (const [name, spec] of Object.entries(specs)) {
    assert.equal(report.runs[name].cells, spec.seeds.length * Object.keys(spec.arms).length);
  }
  for (const row of historical.morris.points) {
    const inactive = report.runs[`policy-${row.index}`].historicalGateInactive;
    assert.deepEqual(inactive.map(r => `${r.arm}:${r.seed}`).sort(), row.inactive.toSorted());
  }
  assert.equal(report.availability.matchingHistoricalScreen, true);
  assert.deepEqual(report.availability.nonGenerationMismatchPoints, []);
  assert.equal(report.availability.testing.exits.noRequest,
    historical.morris.points.reduce((total, row) => total + row.noGeneratedCandidate.length, 0));
  assert.equal(report.anchor.cleanMerges.delta, historical.cohort.phase2g.family["B-A"].delta);
});

test("all predeclared variants resolve through Studies without silently changing arms", async () => {
  const service = createStudiesService();
  const design = adoptionPanels(process.cwd());
  for (const spec of Object.values(design.specs)) {
    const validation = await service.validate(spec);
    assert.ok(validation.valid, JSON.stringify(validation.errors));
    assert.deepEqual(validation.normalized.arms, spec.arms);
  }
  const invalid = { ...design.specs.native, arms: { A: { mask: 0, testingMode: "matched" } } };
  assert.equal((await service.validate(invalid)).valid, false);
  await assert.rejects(service.adoptionPanels(undefined, "constructor"), /Unknown adoption/);
  assert.throws(() => analyzeMechanisms(design, [], () => assert.fail()), /distinct completed runs/);
});

test("switches retain zero effects and ties, omit incomplete pairs and recompute ranks by seed", () => {
  const point = balanced => ({ cleanMerges: { balanced } });
  const x = point([1, 1, 1, 1]);
  const result = rankSwitches(["y", "z", "missing", "zero"].map(k => [k, "x", k]),
    { x, y: point([1, 1, 1, 5]), z: point([0, 0, 0, 0]), missing: point([1, null, 0, 0]), zero: x },
    "cleanMerges", "balanced");
  assert.equal(result.supported, 3);
  assert.deepEqual(result.transitions[2].missingSeeds, [950102]);
  assert.equal(result.statistics.missing.rank, null);
  assert.equal(result.statistics.zero.rank, 3);
  assert.equal(result.statistics.y.rank, result.statistics.z.rank);
  assert.deepEqual(result.statistics.y.leaveOneOutRanks, [1, 1, 1, 2]);
  const excluded = rankSwitches([["staffing", "x", "x"]], { x }, "cleanMerges", "balanced",
    [{ status: "inapplicable" }]);
  assert.equal(excluded.statistics.staffing.rank, null);
  assert.equal(excluded.allAssigned.staffing.rank, 1);
});

test("observed zero generation stays in the policy funnel, not the realized subgroup", () => {
  const { specs } = adoptionPanels(process.cwd());
  const zero = adoptionObservation(950101, specs.natural.arms.A);
  const generated = adoptionObservation(950101, specs.scheduled.arms.A);
  const summary = testingSummary([zero, generated]);
  assert.deepEqual(summary.exits, { noRequest: 1, generated: 1 });
  assert.equal(summary.realized.qualification.status, "descriptive");
  assert.deepEqual(summary.realized.groups, { noGeneration: 1, generation: 1 });
  assert.equal(testingSummary([zero, { ...generated, values: {} }]).realized.qualification.status, "unsupported");
  generated.testingFunnel.accepted++;
  assert.throws(() => testingSummary([generated]), /invalid testing funnel/);
});

test("a broad component target changes neither attempt addresses nor the matched intake", () => {
  const { specs } = adoptionPanels(process.cwd());
  const original = adoptionObservation(950101, specs.matched.arms.A);
  const targeted = adoptionObservation(950101, specs.regions.arms.A);
  assert.deepEqual(targeted.demand, original.demand);
  assert.deepEqual(targeted.testingFunnel.opportunities, original.testingFunnel.opportunities);
  assert.deepEqual(targeted.testingFunnel.componentIds, original.demand.flat().map(task => task[0]));
  assert.ok(!targeted.testingFunnel.componentIds.includes("core-1"));
  assert.equal(original.testingFunnel.observations, 0);
});
