import assert from "node:assert/strict";
import test from "node:test";
import C from "../src/engine/index.js";
import { advanceProduction, createProduction, restoreProduction } from "../src/engine/production.js";
import { saveOf } from "../src/engine/picker.js";
import { createTestingLedger } from "../src/engine/testing-model.js";
import { observeHumanWorkIntervals, observeScheduledHumanWork } from "../src/engine/playbooks/attention.js";
import { measureReviewQueue } from "../src/engine/playbooks/review-queue-measurement.js";
import { explainTownResourceState, observeTownStudyCommon } from "../src/engine/playbooks/study-observations.js";
import { aiTrustTown } from "../public/cracktro/studies/ai-trust-town.js";

const cloneJson = value => JSON.parse(JSON.stringify(value));

function buildWorkloadTown(seed = "persistence-consolidation") {
  const scenario = aiTrustTown(77, {
    policy: "open",
    minutes: 20,
    failure: false,
    adopters: 2,
    developerModel: true,
    interactionStrategy: "delegator",
  });
  const game = {
    ...scenario.game,
    seed,
    simulation: { ...scenario.game.simulation, explain: true },
  };
  const world = C.createWorld(scenario.data, game);
  for (const { manifest, developers } of scenario.playbooks) {
    world.playbooks.enable(C.playbooks.find(b => b.id === manifest), developers);
  }
  return { scenario: { ...scenario, game }, world };
}

test("differential checkpoint save/restore preserves newly consolidated human, reservation and review accounting identically", () => {
  const { scenario: continuousScenario, world: continuous } = buildWorkloadTown("diff-checkpoint-seed");
  const { world: checkpointed } = buildWorkloadTown("diff-checkpoint-seed");

  // Advance both identically to an active mid-work / mid-review / mid-supervision checkpoint.
  for (let i = 0; i < 95; i++) {
    continuous.step();
    checkpointed.step();
  }

  const savedAtCheckpoint = cloneJson(saveOf(checkpointed));
  assert.ok(savedAtCheckpoint.playbooks.jobs.length > 0, "active assignments exist at checkpoint");
  assert.ok(savedAtCheckpoint.playbooks.payroll.reserved > 0, "active payroll reservations exist at checkpoint");
  assert.ok(savedAtCheckpoint.playbooks.humanAccounting.totals.scheduledSeconds > 0, "human accounting active");
  assert.ok(savedAtCheckpoint.playbooks.reviewLedger.requests.length > 0, "review requests active");

  const restored = C.createWorld(savedAtCheckpoint.data, continuousScenario.game, {
    lots: savedAtCheckpoint.lots,
    playbookState: savedAtCheckpoint.playbooks,
    actionState: savedAtCheckpoint.actions,
  });

  // Resume both continuous and restored worlds through completion/further arrivals.
  for (let i = 0; i < 145; i++) {
    continuous.step();
    restored.step();
  }

  const contSave = cloneJson(continuous.playbooks.save());
  const restSave = cloneJson(restored.playbooks.save());
  assert.deepEqual(restSave.humanAccounting, contSave.humanAccounting, "exact human interval accounting across restore");
  assert.deepEqual(restSave.reviewLedger, contSave.reviewLedger, "exact review ledger & blocker residence across restore");
  assert.deepEqual(restSave.payroll, contSave.payroll, "exact payroll reservation settlement across restore");
  assert.deepEqual(restSave.organization, contSave.organization, "exact developer profiles & supervision intervals across restore");
  assert.deepEqual(restSave.testing, contSave.testing, "exact testing ledger & charged entry IDs across restore");
  assert.deepEqual(C.toState(restored.model), C.toState(continuous.model), "exact repository entity trajectory across restore");

  const snap = restored.playbooks.snapshot();
  assert.equal(snap.humanAccounting.residualSeconds, 0);
  assert.equal(snap.reviewLedger.reconciliation.pulls.residual, 0);
  assert.equal(snap.reviewLedger.reconciliation.revisions.residual, 0);
  assert.equal(snap.reviewLedger.reconciliation.obligations.residual, 0);
  assert.equal(snap.reviewLedger.reconciliation.unattributedObligations, 0);
});

test("historical restart boundaries (NPC script stream and city production host) are explicitly distinguished from exact subsystem saves", () => {
  // 1. Testing charge IDs prevent duplicate charges across restore; v1 legacy saves without IDs load totals cleanly.
  const testingLedger = createTestingLedger();
  testingLedger.charge("chg-1", "implementation", 50, 1);
  assert.throws(() => testingLedger.charge("chg-1", "implementation", 50, 1), /Duplicate testing cost charge/);
  assert.equal(testingLedger.snapshot().categories.implementation, 50);
  assert.equal(testingLedger.snapshot().entriesCharged, 1);

  const savedLedger = cloneJson(testingLedger.snapshot());
  const restoredLedger = createTestingLedger({}, savedLedger);
  assert.throws(() => restoredLedger.charge("chg-1", "implementation", 50, 1), /Duplicate testing cost charge/);
  assert.equal(restoredLedger.snapshot().categories.implementation, 50, "restored testing ledger does not double-charge known ID");
  assert.equal(restoredLedger.snapshot().entriesCharged, 1);

  const legacyV1Ledger = createTestingLedger({ measurementVersion: 1 }, {
    categories: savedLedger.categories,
    entriesCharged: 1,
    timeline: savedLedger.timeline,
  });
  assert.equal(legacyV1Ledger.snapshot().categories.implementation, 50, "legacy snapshot without chargedEntryIds preserves totals");

  // 2. Direct production runtime supports exact command-replay save/restore, whereas city host restarts at 0.
  const prodInit = {
    seed: "prod-boundary",
    config: { rollout: {}, baseline: 0, order: ["ada"], monitoring: 0.4 },
    roster: ["ada"],
    startHours: 0,
    airport: "site",
    repository: "demo/repo",
    journal: true,
    initial: { id: "initial", quality: 0.9, debt: 0, size: 0 },
  };
  const prodContinuous = createProduction(prodInit);
  advanceProduction(prodContinuous, 4, true);
  const prodSaved = cloneJson(prodContinuous.save());
  const prodRestored = restoreProduction(prodSaved);
  advanceProduction(prodContinuous, 4, true);
  advanceProduction(prodRestored, 4, true);
  assert.deepEqual(prodRestored.snapshot(true, true), prodContinuous.snapshot(true, true));
});

test("observational purity: repeated inspection, eligibility, snapshot and study observers have zero side effects or RNG draws", () => {
  const { world: unobserved } = buildWorkloadTown("purity-twin-seed");
  const { world: observed } = buildWorkloadTown("purity-twin-seed");

  for (let step = 0; step < 120; step++) {
    unobserved.step();
    observed.step();

    // Hammer every read/inspection surface between simulation steps on `observed` only.
    if (step % 10 === 0) {
      observed.playbooks.snapshot();
      for (const entity of observed.model.entities) {
        if (entity.kind === "pull" || entity.kind === "issue") {
          observed.playbooks.inspect(entity.id);
        }
        if (entity.kind === "pull" && (entity.state === "open" || entity.state === "draft")) {
          for (const rId of ["eli", "fay", "ada"]) {
            observed.playbooks.reviewEligibility(entity.id, rId);
          }
        }
      }
      for (const actorId of ["ada", "bea", "eli", "fay"]) {
        observed.playbooks.status(actorId);
        observed.playbooks.flow(actorId);
      }
      observeTownStudyCommon(observed, { authorIds: ["ada", "bea", "cam", "dev"], reviewerIds: ["eli", "fay"] });
      const explainer = explainTownResourceState(observed, {
        authorIds: ["ada", "bea", "cam", "dev"],
        reviewerIds: ["eli", "fay"],
      });
      explainer.developerDay("ada");
      explainer.reviewerAvailability("eli");
      explainer.dispatchableReviewObligations();
      explainer.reviewerRepairShare();
      explainer.engineeringHoursReconciliation();
      explainer.deliveryBottleneck();
      explainer.conservesHumanTime();

      // Exercise direct pure module observers as well.
      observeScheduledHumanWork([{ owner: "ada", action: "code", phase: "edit", left: 0 }], [], 60);
      const mockCtx = {
        config: { developers: { ada: { skills: { api: 80 } } } },
        now: 36000,
        held: new Set(["ada"]),
        books: new Map(),
        jobs: new Map(),
        minds: new Map(),
        items: new Map(),
        model: { name: "demo/purity", entities: [], byId: new Map() },
      };
      observeHumanWorkIntervals(mockCtx, [], [], 60);
      measureReviewQueue(mockCtx, { reviewerIds: ["ada"], includeLegacyAIBacklog: true });
    }
  }

  assert.deepEqual(cloneJson(observed.playbooks.save()), cloneJson(unobserved.playbooks.save()));
  assert.deepEqual(C.toState(observed.model), C.toState(unobserved.model));
  assert.deepEqual(
    Array.from({ length: 5 }, () => observed.random()),
    Array.from({ length: 5 }, () => unobserved.random()),
  );
});
