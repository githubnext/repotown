import assert from "node:assert/strict";
import test from "node:test";
import { testingSimulation } from "../src/engine/testing-study.js";
import { pairedVerificationEffects, testingTreatmentAudit, verificationControl } from "../src/engine/testing-contrasts.js";

test("audit recognizes legacy BOM coupling, infeasible generation, inactive interactions and fixed starting stock", () => {
  const { comparisons } = testingTreatmentAudit({
    control: verificationControl,
    identity: { ...verificationControl, sameAgentForTests: 0 },
    unfunded: { ...verificationControl, testingBudgetHours: 1 },
  }, "control");
  assert.equal(comparisons[0].confounded, true);
  assert.equal(comparisons[1].agentGenerationEnabled, false);
  const { factorial, exposure } = pairedVerificationEffects({
    seeds: [11], steps: 2, levels: { humanAssertionReviewPct: [15, 0], testingBudgetHours: [24, 0] },
  });
  assert.equal(factorial[1].interaction.decision, "inactive");
  assert.equal(exposure.testingBudgetHours.existingAssets, exposure.control.existingAssets);
  assert.equal(exposure.testingBudgetHours.openingBacklogUsd, exposure.control.openingBacklogUsd);
});

function run(config, controls, seed = 11, weeks = 8) {
  const model = testingSimulation(seed, config, controls);
  for (let week = 0; week < weeks; week++) model.advance();
  return model;
}

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} ≠ ${expected}`);
}

test("scripted and exploratory corroboration share one human share of weekly avoided value", () => {
  const workload = { strategy: "traditional-ci", interfaceVolatilityPct: 10, maintenanceSharePct: 16, releasePerWeek: 4 };
  const model = run(workload, { workload }, 71, 13);
  const confirmed = model.inspect(true).defects.filter(d => d.confirmedAt != null);
  let expected = 0, triple = 0;
  for (const d of confirmed) {
    const strategies = new Set(d.evidence.filter(e => e.confirmedAt != null).map(e => e.strategy));
    if (!strategies.has("traditional-ci")) continue;
    if (strategies.has("exploratory") && strategies.has("scripted-manual")) triple++;
    const human = strategies.has("exploratory") || strategies.has("scripted-manual");
    expected += model.calendar.profile.incidentUnitCostUsd * (d.severity >= 0.42
      ? 0.45 + d.severity : 0.18 * d.severity) * (human ? 0.5 : 1);
  }
  assert.ok(triple > 0);
  near(model.exposure().automatedBenefitUsd, expected);
  const m = model.measures();
  assert.equal(m.uniqueConfirmedDefects, m.uniqueManualDiscoveries + m.uniqueAutomatedDiscoveries + m.overlappingDiscoveries);
});

test("interface-only interventions preserve every other revision input and the consumed workload digest", () => {
  const workload = { interfaceVolatilityPct: 10, maintenanceSharePct: 16 };
  const controls = { workload, interfaceOnly: true };
  const stable = run(workload, controls);
  const volatile = run({ ...workload, interfaceVolatilityPct: 70 }, controls);
  const legacy = run(workload, undefined);
  assert.equal(Object.hasOwn(legacy, "exposure"), false);
  assert.deepEqual(stable.measures(), legacy.measures());
  assert.deepEqual(stable.inspect(true), legacy.inspect(true));
  const withoutInterface = model => model.calendar.weeks.flatMap(w =>
    w.revisions.map(({ interfaceDelta, ...inputs }) => inputs));
  assert.deepEqual(withoutInterface(stable), withoutInterface(volatile));
  const before = stable.exposure(), after = volatile.exposure();
  assert.equal(before.workloadDigest, after.workloadDigest);
  assert.ok(after.interfaceChurn > before.interfaceChurn);
  assert.equal(after.dependencyChurn, before.dependencyChurn);
  assert.equal(after.behaviorChurn, before.behaviorChurn);
  assert.notEqual(run(workload, controls, 29).exposure().workloadDigest, before.workloadDigest);
  stable.calendar.getWeek(15);
  assert.deepEqual(stable.exposure(), before);
  assert.deepEqual(run(workload, controls).exposure(), before);
});

test("implementation share overlays actual authorship without redrawing latent intake", () => {
  const workload = { strategy: "ai-generated", agentSharePct: 50 };
  const human = run({ ...workload, agentSharePct: 0 }, { workload });
  const agent = run({ ...workload, agentSharePct: 100 }, { workload });
  const humanRows = human.calendar.weeks.flatMap(w => w.revisions);
  const agentRows = agent.calendar.weeks.flatMap(w => w.revisions);
  const intake = rows => rows.flatMap(r => r.defects.map(({ authorBom, authorAssumptionFault, ...d }) => d));
  assert.deepEqual(intake(humanRows), intake(agentRows));
  assert.ok(humanRows.every(r => !r.authoredByAgent && r.defects.every(d => !d.authorBom && !d.authorAssumptionFault)));
  assert.ok(agentRows.every(r => r.authoredByAgent && r.defects.every(d => d.authorBom)));
  const h = human.exposure(), a = agent.exposure();
  assert.equal(h.workloadDigest, a.workloadDigest);
  assert.equal(h.agentAuthorCandidates, 0);
  assert.equal(h.sharedAssumptionErrors, 0);
  assert.ok(a.agentAuthorCandidates > 0);
  assert.equal(a.agentAuthoredRevisions, a.revisions);
  assert.equal(a.agentAuthoredDefects, a.introducedDefects);
  assert.equal(a.agentSharePct, 100);
});

test("agent, family and specification treatments isolate BOM dimensions and count only reached gates", () => {
  const workload = { strategy: "ai-generated", agentSharePct: 85, sameAgentForTests: 1 };
  const arm = patch => run({ ...workload, ...patch }, { workload });
  const same = arm({});
  const separate = arm({ sameAgentForTests: 0 });
  const crossFamily = arm({ sameAgentForTests: 0, differentModelFamily: 1 });
  const independent = arm({ independentSpec: 1, propertyValidation: 1, historicalDefectReplay: 1 });
  const bill = model => model.inspect(true).assets.find(a => a.agentBom)?.agentBom;
  const original = bill(same);
  assert.ok(original);
  for (const model of [separate, crossFamily, independent]) {
    const asset = model.inspect(true).assets.find(a => a.agentBom);
    assert.ok(asset);
    const expected = { ...original, instructions: `spec:${asset.componentIds[0]}` };
    if (model === crossFamily) expected.family = "verifier-family-b";
    if (model === independent) expected.instructions = "independent-spec-oracle";
    assert.deepEqual(asset.agentBom, expected);
  }
  const e = independent.exposure();
  assert.ok(e.candidatesGenerated > e.reviews && e.reviews >= e.candidatesAccepted && e.candidatesAccepted > 0);
  assert.ok(e.reviewHours > 0 && e.agentAssetExecutions > 0 && e.exploratorySessions > 0);
  assert.equal(e.propertyChecks, e.reviews);
  assert.equal(e.historicalReplays, e.reviews);
  assert.equal(same.exposure().propertyChecks, 0);
  assert.equal(arm({ strategy: "hybrid", propertyValidation: 1 }).exposure().propertyChecks, 0);
  assert.throws(() => arm({ differentModelFamily: 1 }), /sameAgentForTests.*differentModelFamily/);
  assert.throws(() => run({}, { workload, fixedCreation: 1 }), /fixedCreation/);
});

test("maintenance-only plans preserve absolute hours and reconcile realized labor, debt and runner spend", () => {
  const workload = {
    maintenanceSharePct: 38, automationSharePct: 50, exploratorySharePct: 12,
    interfaceVolatilityPct: 48, releasePerWeek: 5, convertExploratoryToRegression: 0,
  };
  const starved = { ...workload, maintenanceSharePct: 3, automationSharePct: 85 };
  const fixed = { workload, fixedCreation: true };
  const maintained = run(workload, fixed).exposure();
  const model = run(starved, fixed);
  const e = model.exposure();
  const reallocating = run(starved, { workload }).exposure();
  for (const key of ["workloadDigest", "plannedCreationHours", "creationHours", "assetsCreated",
    "manualHours", "exploratoryHours", "investigationCapacityHours", "existingAssets"]) {
    assert.equal(maintained[key], e[key], key);
  }
  assert.ok(reallocating.assetsCreated > e.assetsCreated && reallocating.manualHours < e.manualHours);
  assert.ok(e.maintenanceHours < maintained.maintenanceHours);
  const state = model.inspect(true);
  const opening = state.assets.filter(a => a.createdAt === 0);
  near(e.existingAssetQuality, opening.filter(a => a.status === "active")
    .reduce((sum, a) => sum + a.relevance * a.oracleQuality, 0) / opening.length);
  near(e.maintenanceBacklogUsd, e.openingBacklogUsd + e.maintenanceDemandUsd - e.maintenanceClearedUsd - e.retiredBacklogUsd);
  near(e.humanWorkloadHours, e.creationHours + e.manualHours + e.exploratoryHours + e.maintenanceHours + e.triageHours);
  assert.equal(e.maintenanceSpendUsd, state.accounting[0].costs.maintenance);
  assert.equal(e.runnerRuns, state.checks.length);
  near(e.runnerSpendUsd, state.accounting[0].runnerCost);
  assert.equal(state.accounting[2].runs, 0);
  assert.ok(Object.values(e).every(Number.isFinite));
});
