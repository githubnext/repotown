import assert from "node:assert/strict";
import test from "node:test";
import {
  MEASUREMENT_CONTRACT_VERSION,
  checkLogConformance,
  createLifecycleRecorder,
  fromWorkLedgerEvents,
  kaplanMeier,
  projectTemporalResolution,
  reduceEnterpriseFlow,
  validateConservationAndLittlesLaw,
  reconstructItemLifecycles,
} from "../src/engine/enterprise-measurement.js";
import { campaignSurgeTrial } from "../src/engine/enterprise-twin.js";
import {
  applyMultipleTestingAdjustments,
  buildMetricsMetadata,
  reduceStudyResults,
  studentTTwoSidedP,
} from "../src/studies/semantics.mjs";
import { createStudiesService } from "../src/studies/api.mjs";

test("lifecycle recorder preserves causal IDs, detects conformance defects and supports cutoff snapshots", () => {
  const rec = createLifecycleRecorder({ defaultContext: { campaignId: "camp-1" } });
  rec.record({ at: 1, type: "arrived", stage: "admission", itemId: "item-1", repo: "r1", team: "t1", workflowId: "wf-1", runId: "run-1" });
  rec.record({ at: 1, type: "admitted", stage: "admission", itemId: "item-1", repo: "r1", team: "t1", workflowId: "wf-1", runId: "run-1" });
  rec.record({ at: 2, type: "queue_entered", stage: "review", itemId: "item-1", repo: "r1", team: "t1", resource: "reviewer" });
  rec.record({ at: 5, type: "queue_exited", stage: "review", itemId: "item-1", repo: "r1", team: "t1", resource: "reviewer" });
  rec.record({ at: 5, type: "service_started", stage: "review", itemId: "item-1", repo: "r1", team: "t1", resource: "reviewer", resourceId: "rev-0" });

  // Non-mutating snapshot marks active item right-censored at t=6 without mutating live log
  const snap = rec.snapshotEvents(6);
  assert.equal(rec.events().length, 5);
  assert.equal(snap.filter(e => e.type === "cutoff_observed").length, 1);
  assert.equal(checkLogConformance(snap).conformant, true);

  // Subsequent completion still works cleanly
  rec.record({ at: 7, type: "service_completed", stage: "review", itemId: "item-1", repo: "r1", team: "t1", durationHours: 2, effortHours: 2, resource: "reviewer", resourceId: "rev-0" });
  assert.equal(checkLogConformance(rec.events()).conformant, true);

  // Non-monotonic timestamp and missing causal ID trigger conformance violations
  const bad = [
    { seq: 1, at: 5, type: "queue_entered", stage: "review", itemId: "bad-1", teamId: "t1" },
    { seq: 2, at: 4, type: "service_started", stage: "review", itemId: "bad-1", teamId: "t1" },
    { seq: 3, at: 6, type: "service_completed", stage: "review", itemId: "" },
  ];
  const conf = checkLogConformance(bad);
  assert.equal(conf.conformant, false);
  assert.ok(conf.violations.some(v => v.rule === "monotonic-timestamp"));
  assert.ok(conf.violations.some(v => v.rule === "required-fields"));
});

test("fromWorkLedgerEvents adapts shared work-ledger traces into canonical reducers losslessly", () => {
  const workEvents = [
    { at: 0, workId: "w-1", parentWorkId: null, campaignId: "c-1", repo: "repo-a", team: "team-a", stage: "admission", transition: "offered", resource: null },
    { at: 0, workId: "w-1", parentWorkId: null, campaignId: "c-1", repo: "repo-a", team: "team-a", stage: "admission", transition: "entered", resource: null },
    { at: 0, workId: "w-1", parentWorkId: null, campaignId: "c-1", repo: "repo-a", team: "team-a", stage: "ci", transition: "waiting", resource: "runner", workflowId: "ci", runId: "r-10" },
    { at: 2, workId: "w-1", parentWorkId: null, campaignId: "c-1", repo: "repo-a", team: "team-a", stage: "ci", transition: "serviced", resource: "runner", resourceId: "runner-3", waitHours: 2 },
    { at: 5, workId: "w-1", parentWorkId: null, campaignId: "c-1", repo: "repo-a", team: "team-a", stage: "ci", transition: "exited", disposition: "completed", resource: "runner", waitHours: 2, serviceHours: 3, occupiedHours: 5 },
    { at: 5, workId: "w-1", parentWorkId: null, campaignId: "c-1", repo: "repo-a", team: "team-a", stage: "review", transition: "waiting", resource: "reviewer" },
    { at: 9, workId: "w-1", parentWorkId: null, campaignId: "c-1", repo: "repo-a", team: "team-a", stage: "review", transition: "serviced", resource: "reviewer", resourceId: "rev-1" },
    { at: 10, workId: "w-1", parentWorkId: null, campaignId: "c-1", repo: "repo-a", team: "team-a", stage: "review", transition: "interrupted", resource: "reviewer", serviceHours: 1, reason: "shift_end" },
    { at: 12, workId: "w-1", parentWorkId: null, campaignId: "c-1", repo: "repo-a", team: "team-a", stage: "review", transition: "serviced", resource: "reviewer", resourceId: "rev-1" },
    { at: 13, workId: "w-1", parentWorkId: null, campaignId: "c-1", repo: "repo-a", team: "team-a", stage: "review", transition: "exited", disposition: "completed", resource: "reviewer", serviceHours: 1 },
    { at: 14, workId: "w-2", parentWorkId: "w-1", campaignId: "c-1", repo: "repo-a", team: "team-a", stage: "review", transition: "waiting", resource: "reviewer" },
    { at: 20, workId: "w-2", parentWorkId: "w-1", campaignId: "c-1", repo: "repo-a", team: "team-a", stage: "review", transition: "censored", disposition: "censored", resource: "reviewer" },
  ];

  const canonical = fromWorkLedgerEvents(workEvents);
  const conf = checkLogConformance(canonical);
  assert.equal(conf.conformant, true);

  const flow = reduceEnterpriseFlow(canonical, { horizonHours: 20, runnerCapacity: 4, reviewerCapacity: 2 });
  assert.equal(flow.contract, MEASUREMENT_CONTRACT_VERSION);
  assert.equal(flow.conservation.conserved, true);
  assert.equal(flow.conservation.littlesLaw.samplePathQueue.verified, true);
  assert.equal(flow.utilization.reviewInterruptions, 1);
  assert.equal(flow.survival.counts.completed, 1);
  assert.equal(flow.survival.counts.rightCensoredReview, 1);
  assert.equal(flow.waitingTimes.runner.mean, 2);
  assert.equal(flow.serviceTimes.runner.mean, 3);
  assert.equal(flow.waitingTimes.review.mean, 6); // 4h before first service + 2h between interruption and resume
  assert.equal(flow.serviceTimes.review.mean, 2); // 1h before interruption + 1h after resume
});

test("stationary deterministic queue satisfies both exact sample-path and stationary-window Little's Law", () => {
  // Periodic deterministic arrival every 2h, wait=3h, service=1h over [0, 100] -> steady state L_q = 0.5 * 3 = 1.5
  const rec = createLifecycleRecorder();
  for (let i = 0; i < 48; i++) {
    const arrive = i * 2;
    const itemId = `q-${i}`;
    rec.record({ at: arrive, type: "queue_entered", stage: "review", itemId, team: "t1" });
    rec.record({ at: arrive + 3, type: "queue_exited", stage: "review", itemId, team: "t1" });
    rec.record({ at: arrive + 3, type: "service_started", stage: "review", itemId, team: "t1" });
    rec.record({ at: arrive + 4, type: "service_completed", stage: "review", itemId, team: "t1", durationHours: 1 });
  }
  const events = rec.snapshotEvents(100);
  const items = reconstructItemLifecycles(events, 100);
  const cons = validateConservationAndLittlesLaw(events, items, {
    horizonHours: 100,
    stationaryWindow: [10, 90],
  });
  assert.equal(cons.conserved, true);
  assert.equal(cons.littlesLaw.samplePathQueue.verified, true);
  assert.equal(cons.littlesLaw.samplePathWip.verified, true);
  assert.ok(cons.littlesLaw.stationaryWindow.withinTolerance);
  assert.ok(Math.abs(cons.littlesLaw.stationaryWindow.observedLq - 1.5) < 1e-9);
  assert.ok(cons.littlesLaw.stationaryWindow.relativeError < 1e-9);
});

test("Kaplan-Meier product-limit survival and RMST match analytical calculation under right-censoring", () => {
  // 4 items: events at t=2, t=6; right-censored at t=4, t=8 ->
  // S(2) = 3/4 = 0.75; at t=4 censored (n=3->2); S(6) = 0.75 * (1/2) = 0.375; at t=8 censored
  // RMST(0..8) = 2*1.0 + 4*0.75 + 2*0.375 = 2 + 3 + 0.75 = 5.75
  const km = kaplanMeier([
    { duration: 2, event: true },
    { duration: 4, event: false },
    { duration: 6, event: true },
    { duration: 8, event: false },
  ], 8);
  assert.equal(km.n, 4);
  assert.equal(km.events, 2);
  assert.equal(km.censored, 2);
  assert.equal(km.medianHours, 6);
  assert.ok(Math.abs(km.rmstHours - 5.75) < 1e-12);
  assert.ok(Math.abs(km.curve[km.curve.length - 1].survival - 0.375) < 1e-12);
});

test("campaignSurgeTrial stage-level instrumentation distinguishes concealed mechanisms with exact conservation", () => {
  function runMask(mask) {
    const trial = campaignSurgeTrial(7, { mask });
    for (let d = 0; d < 42; d++) trial.step();
    return { state: trial.read(), inspected: trial.inspect({ includeTemporal: true }) };
  }

  const base = runMask(0); // endogenous, pooled, generated, persistent, shared, fixed
  const sampled = runMask(1); // sampled queue delay
  const calendar = runMask(2); // calendar reviewers
  const cancel = runMask(8); // weekly-cancel
  const isolated = runMask(16); // isolated infrastructure

  for (const run of [base, sampled, calendar, cancel, isolated]) {
    assert.equal(run.state.reviewQueue, 0);
    assert.equal(run.inspected.flow.conformance.conformant, true);
    assert.equal(run.inspected.flow.conservation.conserved, true);
    assert.equal(run.inspected.flow.conservation.littlesLaw.samplePathQueue.verified, true);
    assert.ok(run.state.littleLawRelError < 1e-12);
    assert.ok(run.state.reviewQueueTw > 4);
  }

  // Sampled delay reveals runner wait & inflated lease utilization while service utilization stays unchanged
  assert.equal(base.state.runnerWaitMean, 0);
  assert.ok(sampled.state.runnerWaitMean > 1);
  assert.ok(sampled.state.runnerLeaseUtilization > base.state.runnerLeaseUtilization * 1.5);
  assert.ok(Math.abs(sampled.state.runnerServiceUtilization - base.state.runnerServiceUtilization) < 1e-9);
  assert.ok(sampled.state.crossTeamDisplacementHours > base.state.crossTeamDisplacementHours);

  // Calendar reviewers increase shift-boundary interruptions & reviewQueueTw
  assert.ok(calendar.state.reviewInterruptions > base.state.reviewInterruptions);
  assert.ok(calendar.state.reviewQueueTw > base.state.reviewQueueTw);

  // Weekly-cancel exposes informative censoring: postSurgeRecoveryHours=-1 while unfinishedAtSurgeEnd>0
  assert.ok(base.state.postSurgeRecoveryHours > 0);
  assert.equal(cancel.state.postSurgeRecoveryHours, -1);
  assert.ok(cancel.state.unfinishedAtSurgeEnd > 0);
  assert.ok(cancel.state.reviewRmstHours > cancel.state.reviewWaitP90); // KM corrects downward censoring bias

  // Isolation eliminates cross-team displacement at the cost of stranded capacity rejections
  assert.ok(base.state.crossTeamDisplacementHours > 0);
  assert.equal(isolated.state.crossTeamDisplacementHours, 0);
  assert.equal(base.state.strandedRejections, 0);
  assert.ok(isolated.state.strandedRejections > 0);

  // Temporal resolution sensitivity on identical underlying trajectories
  const pTemp = projectTemporalResolution(base.inspected.events, { horizonHours: 42 * 24 });
  const cTemp = projectTemporalResolution(cancel.inspected.events, { horizonHours: 42 * 24 });
  assert.equal(pTemp.event.reviewQueueBias, 0);
  assert.equal(pTemp.event.reviewQueueTrue, pTemp.weekly.reviewQueueTrue);
  assert.ok(pTemp.daily.reviewQueueBias < -2);
  assert.ok(pTemp.weekly.reviewQueueBias > 2); // positive phase-locking bias under persistent
  assert.equal(cTemp.weekly.reviewQueueMean, 0); // 100% blind under weekly-cancel
  assert.equal(cTemp.weekly.reviewTransientMissRate, 1);
  assert.equal(pTemp.daily.runnerTransientMissRate, 1);
  assert.equal(pTemp.weekly.envelopeRetention, 0);
});

test("multiplicity adjustments and censoring tracking work accurately in factorial semantics", () => {
  // Exact Student-t reference values: t=2.13145 (df=15) -> p ≈ 0.05; t=0 -> p=1
  assert.equal(studentTTwoSidedP(0, 15), 1);
  assert.ok(Math.abs(studentTTwoSidedP(2.1314495, 15) - 0.05) < 1e-4);
  assert.ok(Math.abs(studentTTwoSidedP(4.3026527, 2) - 0.05) < 1e-4);

  const effects = [
    { id: "a", pValue: 0.001, ci95: [2, 5] },
    { id: "b", pValue: 0.02, ci95: [0.5, 3] },
    { id: "c", pValue: 0.04, ci95: [0.1, 2] },
    { id: "d", pValue: 0.5, ci95: [-1, 1.5] },
  ];
  applyMultipleTestingAdjustments(effects);
  assert.ok(effects[0].bhQValue <= effects[1].bhQValue);
  assert.ok(effects[1].bhQValue <= effects[2].bhQValue);
  assert.ok(effects[0].holmPValue >= effects[0].bhQValue);
  assert.equal(effects[0].fwerSupported, true);
  assert.equal(effects[3].statisticallySupported, false);

  // Synthetic 2^2 factorial with 16 seeds and censoring sentinel -1 on postSurgeRecoveryHours
  const seeds = Array.from({ length: 16 }, (_, i) => i + 1);
  const factors = [
    { id: "f0", field: "f0", name: "F0", low: "L", high: "H" },
    { id: "f1", field: "f1", name: "F1", low: "L", high: "H" },
  ];
  const armNames = ["00", "01", "10", "11"];
  const trials = [];
  for (const seed of seeds) {
    for (let mask = 0; mask < 4; mask++) {
      const f0 = mask & 1;
      const f1 = (mask >> 1) & 1;
      trials.push({
        arm: mask.toString(2).padStart(2, "0"),
        seed,
        config: {
          f0: f0 ? "H" : "L",
          f1: f1 ? "H" : "L",
        },
        state: {
          score: 10 + 5 * f0 + 0.1 * (seed % 3) + 3 * f0 * f1,
          postSurgeRecoveryHours: f1 ? -1 : 20 + f0 * 2 + (seed % 2),
        },
      });
    }
  }
  const reduced = reduceStudyResults({
    studyId: "enterprise-campaign-surge",
    templateId: "enterprise-campaign-surge",
    title: "Multiplicity and censoring test",
    question: "Test multiplicity and censoring",
    executionStatus: "completed",
    armNames,
    referenceArm: "00",
    seeds,
    metricsMeta: buildMetricsMetadata({ id: "enterprise-campaign-surge", metrics: ["score", "postSurgeRecoveryHours"] }),
    factorial: { factors, metrics: ["score", "postSurgeRecoveryHours"] },
    trials,
  });
  const fe = reduced.factorialEffects;
  assert.deepEqual(JSON.parse(JSON.stringify(fe)), fe);
  assert.equal(fe.status, "partially-censored");
  assert.equal(fe.multiplicity.mainFamilySize, 4);
  const f0Score = fe.mainEffects.find(e => e.metric === "score" && e.factorId === "f0");
  assert.equal(f0Score.fwerSupported, true);
  assert.ok(f0Score.simultaneousCi95[0] <= f0Score.ci95[0] + 1e-12);
  assert.ok(f0Score.simultaneousCi95[1] >= f0Score.ci95[1] - 1e-12);

  // f1 censors every high arm on postSurgeRecoveryHours -> 0 complete blocks, 100% censored
  const f1Rec = fe.mainEffects.find(e => e.metric === "postSurgeRecoveryHours" && e.factorId === "f1");
  assert.equal(f1Rec.estimate, null);
  assert.equal(f1Rec.completeBlocks, 0);
  assert.equal(f1Rec.censoredBlocks, 32);
  assert.equal(f1Rec.censoringShare, 1);

  // f0 has half its blocks censored (those where f1=1)
  const f0Rec = fe.mainEffects.find(e => e.metric === "postSurgeRecoveryHours" && e.factorId === "f0");
  assert.equal(f0Rec.censoredBlocks, 16);
  assert.equal(f0Rec.censoringShare, 0.5);
});

test("enterprise-temporal-resolution is registered in createStudiesService with valid ODD and metadata", async () => {
  const service = createStudiesService();
  const desc = await service.describe("enterprise-temporal-resolution");
  assert.equal(desc.id, "enterprise-temporal-resolution");
  assert.equal(desc.arms.names.length, 8);
  assert.ok(desc.metrics.items.some(m => m.name === "reviewQueueAbsBias"));
  assert.ok(desc.metrics.items.some(m => m.name === "envelopeRetention"));
  assert.ok(desc.odd.sections.purpose);
  assert.ok(desc.odd.sections.decisionsAndEmergence);
  assert.ok(desc.odd.sections.submodels);
  const est = await service.estimate("enterprise-temporal-resolution");
  assert.equal(est.totalTrials, 128);
});
