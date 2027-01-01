import assert from "node:assert/strict";
import test from "node:test";
import { prepareTesting } from "../public/cracktro/studies/adoption-testing.js";
import { adoptionObservation } from "../public/cracktro/studies/adoption-trial.js";
import { evaluateTestingOnPRCheck, initializeTesting, observeTestingStudy, saveTesting, testingSettings }
  from "../src/engine/playbooks/testing.js";
import { createLatentDefect, recordTestingEvidence } from "../src/engine/testing-model.js";
import { adoptionInvestment } from "../src/studies/adoption-investment.mjs";

test("target the actual checked revision, not previews, reruns, missing regions or future intake", () => {
  const ctx = { seed: 3, now: 10, items: new Map(), roster: () => ["ada"],
    config: { testing: testingSettings({ defaultStrategy: "ai-generated" }), developers: { ada: {} } } };
  initializeTesting(ctx);
  const observer = prepareTesting(ctx.seed, { game: { seed: ctx.seed, simulation: ctx.config } },
    { testingMode: "change-targeted", horizonDays: 0 }, [[["future", "ada", "api", "maintenance", "tomorrow"]]]);
  const world = { playbooks: {
    observeTestingStudy: options => observeTestingStudy(ctx, options),
    save: () => ({ testing: saveTesting(ctx.testing), config: ctx.config }),
  } };
  observer.attach(world);
  const p = { kind: "pull", id: "p", key: "p", revision: 0, regions: ["api", "db"], bugs: [], resolved: [] };
  evaluateTestingOnPRCheck(ctx, p, { serial: 1 }, true);
  evaluateTestingOnPRCheck(ctx, p, { serial: 1 }, false, "flake");
  evaluateTestingOnPRCheck(ctx, p, { serial: 1 });
  evaluateTestingOnPRCheck(ctx, p, { serial: 2, attempt: 1 });
  p.revision++;
  p.regions = ["new"];
  evaluateTestingOnPRCheck(ctx, p, { serial: 3 });
  ctx.config.developers.ada.testingParticipation = false;
  p.revision++;
  evaluateTestingOnPRCheck(ctx, p, { serial: 4 });
  p.revision++;
  p.regions = [];
  evaluateTestingOnPRCheck(ctx, p, { serial: 5 });
  const f = observer.observe(world);
  assert.equal(f.investment.checks, 5);
  assert.equal(f.triggers, 3);
  assert.equal(f.noParticipant, 1);
  assert.equal(f.policyAttempts, 2);
  assert.deepEqual(f.investment.targets.map(a => a.componentIds), [["api", "db"], ["new"]]);
});

test("first findings do not imply independent provenance and reruns do not add detectors", () => {
  const observer = prepareTesting(1, { game: { seed: 1, simulation: { testing: true } } },
    { testingMode: "scheduled", horizonDays: 1 });
  const defects = ["sole", "tie", "prior"].map(id => createLatentDefect({ id,
    implementationProvenance: { oracleId: "shared" } }));
  const observers = [];
  const world = { playbooks: {
    observeTestingStudy(options) {
      observers.push(options);
      return { eligible: true, selected: true, firstAutomated: "ai-generated" };
    },
    save: () => ({ config: { testing: { agentIndependence: {} } }, testing: {
      decisionCounts: {}, decisionsLog: [], agenticLog: [{ accepted: true }], stats: {}, ledger: { categories: {} },
      assets: [], defects: [["p", defects]], resolvedDefects: [], retiredDefects: [],
    } }),
  } };
  observer.attach(world);
  const [record] = observers;
  record.day({ actors: 1, trigger: true, participant: "ada" });
  record.candidate({ source: "scheduled", id: "ada", candidateId: "c", tick: 0, assetId: "generated",
    componentIds: ["api"], useful: true });
  for (const tick of [1, 2]) {
    const evidence = [];
    for (const defect of defects) {
      for (const assetId of defect.id === "tie" ? ["generated", "suite:seed"] : ["generated"]) {
        recordTestingEvidence(defect, { strategy: "ai-generated", actor: "CI", assetId, checkId: `c${tick}`,
          observedAt: tick, confirmedAt: tick, provenance: defect.id === "sole" ? { oracleId: "shared" } : {} });
        evidence.push({ assetId, defect: defect.id, detected: true, known: tick > 1 || defect.id === "prior" });
      }
    }
    record.check({ regions: ["api"], assets: ["generated", "suite:seed"], executed: true, failed: true, evidence });
  }
  const { detections, investment: m } = observer.observe(world);
  assert.equal(detections, 6);
  assert.equal(m.usefulExecutions, 2);
  assert.equal(m.distinctDetections, 3);
  assert.equal(m.exclusiveFirstDetections, 1);
  assert.equal(m.correlatedDetections, 1);
  assert.equal(m.unknownDetections, 2);
  assert.equal(m.independentDetections, 0);
});

test("pair all four policy assignments by seed, keeping zero uptake and separating runs from useful overlap", () => {
  const rows = ["change-targeted", "scheduled", "failure", "natural"].flatMap(testingMode => [0, 1].map(mask =>
    adoptionObservation(950101, { mask, strategy: "ai-generated", testingMode,
      defectLineage: true, laborAccounting: true, verificationDemand: true })));
  const result = adoptionInvestment(rows);
  assert.deepEqual(result, adoptionInvestment(JSON.parse(JSON.stringify(rows.toReversed()))));
  const { natural, scheduled, "change-targeted": targeted } = result.modes;
  assert.equal(natural.exits.noRequest, 2);
  assert.equal(natural.rates.usefulPerExecution, null);
  assert.ok(scheduled.totals.executions > 0);
  assert.equal(scheduled.rates.usefulPerExecution, 0);
  assert.ok(targeted.totals.usefulExecutions > 0 && targeted.totals.usefulExecutions < targeted.totals.executions);
  assert.ok(targeted.totals.maintenanceHours > 0 && targeted.totals.maintenanceBacklogUsd > 0);
  const comparison = result.contrasts["change-targeted"];
  assert.equal(comparison.netValueUsd.nPairs, 1);
  assert.equal(comparison.netValueUsd.ci95, null);
  assert.equal(comparison.netValueUsd.delta, (targeted.totals.netValueUsd - natural.totals.netValueUsd) / 2);
  assert.equal(result.returns["change-targeted"].netPerAdditionalDollar,
    comparison.netValueUsd.delta / comparison.modeledCostUsd.delta);
  assert.throws(() => adoptionInvestment(rows.slice(1)), /Incomplete/);
  assert.throws(() => adoptionInvestment([...rows, rows[0]]), /duplicate/);
  const bad = structuredClone(rows[0]);
  bad.testingFunnel.investment.targets[0].componentIds = ["core-1"];
  assert.throws(() => adoptionInvestment([bad, ...rows.slice(1)]), /targets/);
  rows[0].effective.assumptions.runnerSlots++;
  assert.throws(() => adoptionInvestment(rows), /Unmatched/);
});
