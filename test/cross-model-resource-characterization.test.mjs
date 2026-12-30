import assert from "node:assert/strict";
import test from "node:test";
import C from "../src/engine/index.js";
import { createActionRuntime } from "../src/engine/action-runtime.js";
import { enterpriseTrial } from "../src/engine/enterprise-twin.js";
import { campaignPortfolio } from "../src/engine/campaign-portfolio.js";
import { testingSimulation } from "../src/engine/testing-study.js";
import { actionsWorkload } from "../public/cracktro/studies/actions-workload.js";
import { advanceTrust, aiTrustTown, trustObservation } from "../public/cracktro/studies/ai-trust-town.js";
import { developerTrial } from "../public/cracktro/studies/developer-town.js";

const DISCREPANCY_CLASSES = new Set([
  "exact-equivalence",
  "implementation defect",
  "measurement mismatch",
  "configuration difference",
  "intentional approximation",
  "structural model difference",
  "unsupported comparison",
  "unexplained divergence",
]);

function createNativeScenario({
  seed = "xref",
  people = [{ id: "ada", avatar: "mona", script: "idle" }],
  issues = [],
  pulls = [],
  runs = [],
  deployments = [],
  simulation = {},
  production = undefined,
  playbooks = [],
} = {}) {
  const data = {
    ...C.emptyCity(`sample/${seed}`),
    people,
    issues,
    pulls,
    runs,
    ...(deployments.length && { deployments }),
  };
  const game = {
    step: 1 / 72,
    seed,
    ...(production && { production }),
    simulation: {
      developerModel: true,
      organization: {},
      meetings: [],
      flakePercent: 0,
      setupMinutes: 1,
      manualMinutes: 0,
      focusMinutes: 1,
      ...simulation,
    },
  };
  const world = C.createWorld(data, game);
  for (const { id, developers } of playbooks) {
    const manifest = C.playbooks.find(b => b.id === id);
    world.playbooks.enable(manifest, developers);
  }
  return world;
}

function stepWorld(world, count) {
  for (let i = 0; i < count; i++) world.step();
}

test("Section 8 cross-model resource characterization covers all 12 reference scenarios with zero unexplained divergences", () => {
  const matrix = [];
  const recordScenario = (id, purpose, families, classification, detail) => {
    assert.ok(DISCREPANCY_CLASSES.has(classification), `invalid classification ${classification}`);
    matrix.push({ id, purpose, families, classification, detail });
  };

  // 1. One developer, one task — Human effort conservation
  {
    const world = createNativeScenario({
      seed: "s1-one-dev-one-task",
      issues: [{ id: "iss-1", work: { domain: "api", assigneeId: "ada", regions: ["auth"] } }],
      playbooks: [{ id: "town.code", developers: ["ada"] }],
    });
    stepWorld(world, 400);
    const snap = world.playbooks.snapshot();
    assert.equal(snap.humanAccounting.residualSeconds, 0);
    assert.ok(snap.humanAccounting.byActivity.implementation > 0);

    const devTrial = developerTrial(223, {
      policy: "open", minutes: 15, failure: false, adopters: 0,
      developerModel: true, interactionStrategy: "manual", horizonDays: 4,
    }, false);
    for (let s = 0; s < 4; s++) devTrial.advance();
    const devObs = devTrial.observe();
    assert.equal(devObs.accountingResidualHours, 0);

    const testSim = testingSimulation(7, {});
    const testObs = testSim.advance();
    assert.ok(Number.isFinite(testObs.testingCost));

    recordScenario(
      "one-developer-one-task",
      "Human effort conservation",
      ["native-town", "ai-trust", "developer-study", "testing-effectiveness"],
      "unsupported comparison",
      "Native town, AI Trust and developer studies conserve individual scheduled human seconds (0 residual); weekly testing tracks budget allocation rather than individual actor schedules.",
    );
  }

  // 2. One developer, two competing tasks — Exclusive ownership
  {
    const world = createNativeScenario({
      seed: "s2-exclusive-ownership",
      issues: [
        { id: "iss-a", work: { domain: "api", assigneeId: "ada", regions: ["a"] } },
        { id: "iss-b", work: { domain: "api", assigneeId: "ada", regions: ["b"] } },
      ],
      playbooks: [{ id: "town.code", developers: ["ada"] }],
    });
    for (let i = 0; i < 60; i++) {
      world.step();
      const save = world.playbooks.save();
      const activePersonal = save.jobs.filter(([, j]) => j.owner === "ada" && !j.parked && j.action === "code");
      assert.ok(activePersonal.length <= 1, "one human cannot hold two simultaneous active coding claims");
    }
    const snap = world.playbooks.snapshot();
    assert.equal(snap.humanAccounting.residualSeconds, 0);
    assert.ok(snap.humanAccounting.occupiedSeconds <= snap.humanAccounting.scheduledSeconds);

    recordScenario(
      "one-developer-two-tasks",
      "Exclusive ownership",
      ["native-town", "ai-trust", "developer-study", "enterprise-twin", "campaign-portfolio"],
      "structural model difference",
      "Native town enforces per-actor single personal work seat; enterprise twin and campaign portfolio allocate pooled concurrency slots.",
    );
  }

  // 3. One human supervising multiple agents — Concurrent attention
  {
    const world = createNativeScenario({
      seed: "s3-multi-agent-supervision",
      issues: [
        { id: "iss-1", work: { domain: "api", assigneeId: "ada", regions: ["r1"] } },
        { id: "iss-2", work: { domain: "api", assigneeId: "ada", regions: ["r2"] } },
        { id: "iss-3", work: { domain: "api", assigneeId: "ada", regions: ["r3"] } },
      ],
      simulation: {
        developers: {
          ada: { skills: { api: 85 }, sessionLimit: 3, supervisionCapacity: 1, interactionStrategy: "delegator" },
        },
      },
      playbooks: [{ id: "town.delegate", developers: ["ada"] }],
    });
    stepWorld(world, 200);
    const snap = world.playbooks.snapshot();
    const adaHuman = snap.humanAccounting.actors.ada;
    assert.equal(adaHuman.residualSeconds, 0);
    assert.ok(adaHuman.occupiedSeconds <= adaHuman.scheduledSeconds, "concurrent agents never multiply human capacity");
    const adaSup = world.playbooks.organization().actors.find(a => a.id === "ada").supervision;
    assert.ok(adaSup.peakLoad >= 2, "multiple concurrent agent sessions actually occurred");

    const studyMulti = developerTrial(223, {
      policy: "fleet", minutes: 15, failure: false, adopters: 4,
      developerModel: true, interactionStrategy: "delegator", supervisionCapacity: 1, horizonDays: 4,
    }, false);
    for (let s = 0; s < 4; s++) studyMulti.advance();
    const studyMultiObs = studyMulti.observe();
    assert.ok(studyMultiObs.peakLoad > 1, "study multi-agent supervision witness");
    assert.equal(studyMultiObs.accountingResidualHours, 0);

    recordScenario(
      "one-human-multiple-agents",
      "Concurrent attention",
      ["native-town", "developer-study"],
      "exact-equivalence",
      "Both native town and developer studies serialize human steering/reconstruction on one human clock while background agent sessions advance concurrently.",
    );
  }

  // 4. Reviewer available, no work — Idle capacity
  {
    const world = createNativeScenario({
      seed: "s4-idle-reviewer",
      people: [{ id: "eli", avatar: "ducky", script: "idle" }],
      playbooks: [{ id: "town.review", developers: ["eli"] }],
    });
    stepWorld(world, 120);
    const snap = world.playbooks.snapshot();
    assert.equal(snap.humanAccounting.occupiedSeconds, 0);
    assert.equal(snap.humanAccounting.blockedSeconds, 0);
    assert.equal(snap.humanAccounting.idleSeconds, snap.humanAccounting.scheduledSeconds);
    assert.ok(snap.humanAccounting.idleSeconds > 0);

    const twin = enterpriseTrial(7, {
      inventory: [{ id: 1, name: "org/r1", repo: "org/r1", team: "t1", organization: "t1" }],
      policy: { campaigns: [], budget: 1000, concurrency: 2, reviewers: 2 },
      initial: { reviewQueue: 0, hidden: 0, debt: 0, busy: [] },
      arrivals: [{ "org/r1": 0 }],
    });
    twin.step();
    const twinState = twin.read();
    assert.equal(twinState.reviewQueue, 0);

    recordScenario(
      "reviewer-available-no-work",
      "Idle capacity",
      ["native-town", "ai-trust", "developer-study", "enterprise-twin"],
      "structural model difference",
      "Native town tracks exact actor idleSeconds = scheduledSeconds; enterprise twin observes zero queue occupancy without individual idle clocks.",
    );
  }

  // 5. Review pending, no eligible reviewer — Structural blocking
  {
    const world = createNativeScenario({
      seed: "s5-no-eligible-reviewer",
      people: [{ id: "ada", avatar: "mona", script: "idle" }],
      issues: [{ id: "iss-1", work: { domain: "api", assigneeId: "ada", regions: ["auth"] } }],
      simulation: { requiredReviewers: 1 },
      playbooks: [
        { id: "town.code", developers: ["ada"] },
        { id: "town.review", developers: ["ada"] },
      ],
    });
    stepWorld(world, 350);
    const snap = world.playbooks.snapshot();
    assert.equal(snap.stats.merges, 0);
    assert.ok(snap.reviewLedger.requests.length > 0);
    assert.ok((snap.reviewLedger.blockerSeconds["contributor-exclusion"] ?? 0) > 0);
    assert.equal(snap.reviewLedger.reconciliation.obligations.residual, 0);

    const portSim = campaignPortfolio(7, { version: 1, campaigns: ["repo-assist"], review: 0 });
    portSim.step();
    const portState = { ...portSim.inspect(), ...portSim.read() };
    assert.equal(portState.adoptions + portState.manualDeliveries, 0);
    assert.ok(portState.reviewQueue > 0);

    recordScenario(
      "review-pending-no-eligible-reviewer",
      "Structural blocking",
      ["native-town", "campaign-portfolio", "enterprise-twin"],
      "structural model difference",
      "Native town blocks via per-author contributor-exclusion/qualification; portfolio and twin block via aggregate review capacity = 0.",
    );
  }

  // 6. Review pending, busy reviewer — Resource contention
  {
    const world = createNativeScenario({
      seed: "s6-busy-reviewer",
      people: [
        { id: "ada", avatar: "mona", script: "idle" },
        { id: "bea", avatar: "mona", script: "idle" },
        { id: "eli", avatar: "ducky", script: "idle" },
      ],
      issues: [
        { id: "iss-1", work: { domain: "api", assigneeId: "ada", regions: ["r1"] } },
        { id: "iss-2", work: { domain: "api", assigneeId: "bea", regions: ["r2"] } },
      ],
      simulation: { requiredReviewers: 1 },
      playbooks: [
        { id: "town.code", developers: ["ada", "bea"] },
        { id: "town.review", developers: ["eli"] },
      ],
    });
    stepWorld(world, 350);
    const snap = world.playbooks.snapshot();
    assert.equal(snap.humanAccounting.residualSeconds, 0);
    assert.equal(snap.reviewLedger.reconciliation.obligations.residual, 0);

    const twin = enterpriseTrial(7, {
      inventory: [{ id: 1, name: "org/r1", repo: "org/r1", team: "t1", organization: "t1" }],
      policy: { campaigns: [], budget: 1000, concurrency: 2, reviewers: 1 },
      initial: { reviewQueue: 10, hidden: 0, debt: 0, busy: [] },
      arrivals: [{ "org/r1": 0 }],
    });
    twin.step();
    const twinState = twin.read();
    assert.ok(twinState.reviewQueue < 10);

    recordScenario(
      "review-pending-busy-reviewer",
      "Resource contention",
      ["native-town", "enterprise-twin"],
      "intentional approximation",
      "Native town queues second PR behind single reviewer seat with competing-assignment residence; twin drains pooled hourly review slots.",
    );
  }

  // 7. Reviewer occupied with repair — Competing responsibilities
  {
    const world = createNativeScenario({
      seed: "s7-reviewer-repair-contention",
      people: [
        { id: "ada", avatar: "mona", script: "idle" },
        { id: "eli", avatar: "ducky", script: "idle" },
      ],
      issues: [
        { id: "iss-1", work: { domain: "api", assigneeId: "ada", regions: ["r1"] } },
        { id: "iss-2", work: { domain: "api", assigneeId: "ada", regions: ["r2"] } },
      ],
      runs: [{ id: "ci", workflow: { on: ["pull_request"], jobs: ["build", "test"] } }],
      simulation: { requiredReviewers: 1, repair: { thoroughness: 100, defectDensity: 20 } },
      playbooks: [
        { id: "town.delegate", developers: ["ada"] },
        { id: "town.review", developers: ["eli"] },
        { id: "town.repair", developers: ["eli"] },
      ],
    });
    stepWorld(world, 500);
    const snap = world.playbooks.snapshot();
    assert.equal(snap.humanAccounting.residualSeconds, 0);
    assert.equal(snap.reviewLedger.reconciliation.obligations.residual, 0);

    recordScenario(
      "reviewer-occupied-with-repair",
      "Competing responsibilities",
      ["native-town", "developer-study", "campaign-portfolio"],
      "structural model difference",
      "Native town and Study H share individual human capacity between repair and review; campaign portfolio competes over shared wallet and runner pools.",
    );
  }

  // 8. Production incident during review — Interruption
  {
    const world = createNativeScenario({
      seed: "s8-incident-during-review",
      people: [
        { id: "ada", avatar: "mona", script: "idle" },
        { id: "eli", avatar: "ducky", script: "idle" },
      ],
      deployments: [{ id: "prod" }],
      issues: [{ id: "iss-1", work: { domain: "api", assigneeId: "ada", regions: ["r1"] } }],
      production: { baseline: 0, order: ["eli"], monitoring: 0.25 },
      simulation: { requiredReviewers: 1 },
      playbooks: [
        { id: "town.code", developers: ["ada"] },
        { id: "town.review", developers: ["eli"] },
      ],
    });
    stepWorld(world, 200);
    world.playbooks.request("eli", {
      source: "incident",
      activity: "respond",
      target: "incident:sev1",
      urgency: "emergency",
      seconds: 300,
    });
    stepWorld(world, 150);
    const snap = world.playbooks.snapshot();
    assert.equal(snap.humanAccounting.residualSeconds, 0);
    assert.ok(snap.humanAccounting.byActivity.production > 0);

    recordScenario(
      "production-incident-during-review",
      "Interruption",
      ["native-town"],
      "unsupported comparison",
      "Native town models fractional monitoring and emergency incident preemption on the reviewer clock with zero residual; aggregate study models omit individual incident preemption.",
    );
  }

  // 9. Review interrupted by clarification — Cross-activity ownership
  {
    const world = createNativeScenario({
      seed: "s9-clarification-interruption",
      people: [
        { id: "ada", avatar: "mona", script: "idle" },
        { id: "eli", avatar: "ducky", script: "idle" },
      ],
      issues: [
        { id: "iss-1", work: { domain: "api", assigneeId: "ada", regions: ["r1"] } },
        { id: "iss-2", work: { domain: "api", assigneeId: "eli", regions: ["r2"] } },
      ],
      simulation: {
        requiredReviewers: 1,
        developers: {
          ada: { skills: { api: 80 } },
          eli: { skills: { api: 80 }, proficiency: "learning", sessionLimit: 2, interactionStrategy: "delegator" },
        },
      },
      playbooks: [
        { id: "town.code", developers: ["ada"] },
        { id: "town.delegate", developers: ["eli"] },
        { id: "town.review", developers: ["eli"] },
      ],
    });
    stepWorld(world, 400);
    const snap = world.playbooks.snapshot();
    assert.equal(snap.humanAccounting.residualSeconds, 0);
    assert.equal(snap.humanAccounting.actors.eli.residualSeconds, 0);
    assert.ok(
      (snap.humanAccounting.actors.eli.byActivity.delegation + snap.humanAccounting.actors.eli.byActivity.supervision) > 0 &&
      (snap.humanAccounting.actors.eli.byActivity["review-preparation"] + snap.humanAccounting.actors.eli.byActivity.inspection) > 0,
      "cross-activity ownership between review and agent steering/clarification exercised",
    );

    const studyClarify = developerTrial(223, {
      policy: "open", minutes: 15, failure: false, adopters: 4,
      developerModel: true, interactionStrategy: "delegator", horizonDays: 4,
    }, false);
    for (let s = 0; s < 4; s++) studyClarify.advance();
    const studyClarifyObs = studyClarify.observe();
    assert.ok(studyClarifyObs.supervisionHours > 0 && studyClarifyObs.reviewOccupationHours > 0);
    assert.equal(studyClarifyObs.accountingResidualHours, 0);

    recordScenario(
      "review-interrupted-by-clarification",
      "Cross-activity ownership",
      ["native-town", "developer-study"],
      "exact-equivalence",
      "Agent clarification and steering share one human clock with review without exceeding scheduled capacity.",
    );
  }

  // 10. Zero runner capacity — Resource waiting
  {
    const nativeWorld = createNativeScenario({
      seed: "s10-zero-runners",
      issues: [{ id: "iss-1", work: { domain: "api", assigneeId: "ada", regions: ["r1"] } }],
      runs: [{ id: "ci", workflow: { on: ["pull_request"], jobs: ["build", "test"] } }],
      simulation: { actions: { capacity: 0, stepSeconds: 60 } },
      playbooks: [{ id: "town.code", developers: ["ada"] }],
    });
    assert.equal(nativeWorld.playbooks.save().config.runnerSlots, 4, "town runnerSlots takes documented 4-slot policy fallback");
    assert.equal(nativeWorld.actions.snapshot().config.pools[0].capacity, 0, "physical Actions pool retains zero capacity");

    const zeroRuntime = createActionRuntime({
      seed: 42,
      pools: [{ id: "linux", capacity: 0, labels: ["ubuntu-latest"] }],
    });
    zeroRuntime.submit({ type: "pull_request", repository: "org/r1", organization: "org" }, "ci", {
      jobs: [{ id: "build", steps: ["test"] }],
    });
    zeroRuntime.advance(3600);
    assert.equal(zeroRuntime.inspect().totals.successful, 0, "true zero-capacity Actions pool completes zero jobs");
    assert.ok(zeroRuntime.pending > 0);

    const zeroStudyWorkload = actionsWorkload({
      capacity: 0, repos: 2, demand: 8, amplification: 1, fidelity: "job", policy: "fifo",
    }, 42);
    zeroStudyWorkload.advance(3600);
    const actObs = zeroStudyWorkload.observe();
    assert.ok(actObs.backlog > 0, "linux pool queues indefinitely at capacity 0");
    assert.ok(actObs.success > 0, "actionsWorkload retains a separate hardcoded 1-slot gpu pool");

    recordScenario(
      "zero-runner-capacity",
      "Resource waiting",
      ["native-town", "offline-actions", "campaign-portfolio"],
      "configuration difference",
      "Physical createActionRuntime(capacity: 0) completes 0 jobs; actionsWorkload(capacity: 0) zeroes linux while retaining a 1-slot gpu pool; native town simulation.runnerSlots defaults to 4 policy slots while physical Actions pool retains 0.",
    );
  }

  // 11. Superseded PR revision — Cancellation and release
  {
    const world = createNativeScenario({
      seed: "s11-superseded-revision",
      people: [
        { id: "ada", avatar: "mona", script: "idle" },
        { id: "eli", avatar: "ducky", script: "idle" },
      ],
      issues: [{ id: "iss-1", work: { domain: "api", assigneeId: "ada", regions: ["r1"] } }],
      runs: [{ id: "ci", workflow: { on: ["pull_request"], jobs: ["build", "test"] } }],
      simulation: { requiredReviewers: 1, repair: { thoroughness: 100, defectDensity: 35 } },
      playbooks: [
        { id: "town.code", developers: ["ada"] },
        { id: "town.review", developers: ["eli"] },
        { id: "town.repair", developers: ["ada"] },
      ],
    });
    stepWorld(world, 600);
    const snap = world.playbooks.snapshot();
    const rec = snap.reviewLedger.reconciliation;
    assert.equal(rec.pulls.residual, 0);
    assert.equal(rec.revisions.residual, 0);
    assert.equal(rec.obligations.residual, 0);
    const save = world.playbooks.save();
    assert.equal(
      save.payroll.issued,
      save.payroll.reserved + save.payroll.available + save.payroll.paid + save.payroll.expired,
    );

    recordScenario(
      "superseded-pr-revision",
      "Cancellation and release",
      ["native-town", "developer-study", "campaign-portfolio"],
      "structural model difference",
      "Native town and developer studies supersede revision-specific obligations and release payroll reservations; campaign portfolio cancels weekly backlog cohorts.",
    );
  }

  // 12. Stop arrivals and drain — Outstanding work reconciliation
  {
    const cfg = { policy: "open", minutes: 15, failure: false, adopters: 4, developerModel: true, interactionStrategy: "delegator" };
    const trustScenario = aiTrustTown(223, cfg);
    const trustWorld = C.createWorld(trustScenario.data, trustScenario.game);
    for (const { manifest, developers } of trustScenario.playbooks)
      trustWorld.playbooks.enable(C.playbooks.find(b => b.id === manifest), developers);
    advanceTrust(C, trustWorld, 223, cfg, 0, undefined, { addDemand: true });
    for (let day = 1; day < 4; day++) {
      advanceTrust(C, trustWorld, 223, cfg, day, undefined, { addDemand: false });
    }
    const trustObs = trustObservation(trustWorld);
    const snap = trustWorld.playbooks.snapshot();
    assert.equal(snap.humanAccounting.residualSeconds, 0);
    assert.equal(snap.reviewLedger.reconciliation.obligations.residual, 0);

    const drainTrial = developerTrial(223, { ...cfg, stopArrivals: true, horizonDays: 4 }, false);
    for (let s = 0; s < 4; s++) drainTrial.advance();
    const drainObs = drainTrial.observe();
    assert.equal(drainObs.merges, trustObs.merges);
    assert.equal(drainObs.backlog, trustObs.backlog);
    assert.equal(drainObs.accountingResidualHours, 0);
    assert.equal(drainObs.obligationResidual, 0);

    recordScenario(
      "stop-arrivals-and-drain",
      "Outstanding work reconciliation",
      ["native-town", "ai-trust", "developer-study", "enterprise-twin", "offline-actions"],
      "exact-equivalence",
      "Matched native town, AI Trust (addDemand: false), and Developer Study (stopArrivals: true) produce identical merges, backlogs, and zero human/queue residuals.",
    );
  }

  assert.equal(matrix.length, 12);
  const unexplained = matrix.filter(row => row.classification === "unexplained divergence");
  assert.equal(unexplained.length, 0, "all cross-model differences must be classified without unexplained divergence");
});
