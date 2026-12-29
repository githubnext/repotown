import assert from "node:assert/strict";
import { test } from "node:test";
import { createProduction, restoreProduction } from "../src/engine/production.js";
import { defineProduction } from "../src/engine/playbooks/on-call.js";
import { canaryTrial } from "../src/engine/ui/canary.js";
import { pack, replay, show, simulate } from "../src/studies/legacy-archive.mjs";
import { releaseEvidence, rolloutRecipe, validateRollouts } from "../scripts/rollout-policy.mjs";
import recipe from "../spec/empirical/rollout-policy.json" with { type: "json" };

const initial = { id: "base", debt: 0, quality: 1, size: 0 };
const release = { ...initial, id: "v2", size: 100 };
function create(rollout, config = {}, seed = "seed") {
  const p = createProduction({ seed, roster: ["mona", "pip"], initial,
    config: { baseline: 0, delay: 0, ...config, rollout } });
  p.request(release);
  return p;
}
function run(p, n) {
  for (let i = 0; i < n; i++) p.step();
  return p.snapshot(false);
}

test("progressive stages partition traffic, preserve attribution, and ship exactly once", () => {
  const p = create({ stages: [.1, .4], window: 2, batchShare: .25, noise: .01, maxError: 1 },
    { delay: 2, traffic: 101, sample: 1 });
  assert.equal(p.request(release), false);
  for (let i = 0; i < 9; i++) {
    const s = run(p, 1), { rows, traces, durationMs } = s.telemetry;
    assert.equal(rows.reduce((n, r) => n + r.requests, 0), 101);
    assert.equal(Object.values(durationMs).reduce((a, b) => a + b), 101);
    assert.equal(rows.reduce((n, r) => n + r.failed, 0), s.telemetry.failed);
    assert.equal(traces[0].attributes["service.version"], rows[0].version);
    assert.ok(rows.some(row => row.version === release.id));
    if (i < 8) {
      assert.equal(s.version.id, initial.id);
      assert.equal(s.delivery.ordinary, 0);
      assert.equal(s.stage.fraction, i < 4 ? .1 : .4);
      assert.ok(rows.some(row => row.version === initial.id));
    } else assert.equal(s.version.id, release.id);
  }
  assert.equal(p.request(release), false);
  const s = run(p, 3);
  assert.equal(s.history.length, 1);
  assert.equal(s.delivery.ordinary, 1);
  assert.deepEqual(s.decisions.filter(d => d.decision === "advance").map(d => d.batches), [2, 2]);
  for (const stages of [[1], [.5, .2], [.1, .1], [0]]) assert.throws(() => defineProduction({ rollout: { stages } }));
  assert.throws(() => defineProduction({ rollout: { stages: [.1], gate: "human", adaptiveRisk: .5 } }));
});

test("adaptive gating uses the same accumulated change as activation, including at the threshold", () => {
  for (const size of [149, 150]) {
    const p = create({ stages: [.1], adaptiveRisk: .5, window: 1, maxError: 1 });
    p.request({ ...release, id: "latest", size });
    const s = run(p, 1);
    assert.equal(Boolean(s.stage), size === 150);
    const activated = run(p, 1);
    assert.equal(activated.version.id, "latest");
    assert.equal(activated.version.risk, (release.size + size) / 500);
    assert.equal(activated.history[0].risk, activated.version.risk);
  }
});

test("manual decisions bind the eligible owner, release and stage and consume available attention", () => {
  const p = create({ stages: [.1, .5], gate: "manual", window: 1, approvalSteps: 2 });
  run(p, 1);
  const vote = (id = "v2", index = 0, by = "mona") => p.decide("advance", id, index, by);
  assert.ok(!vote("wrong") && !vote("v2", 1) && !vote("v2", 0, "bot"));
  p.hold(true);
  assert.equal(vote(), false);
  run(p, 1);
  p.hold(false);
  run(p, 1);
  assert.equal(p.decide("hold", "v2", 0, "mona"), true);
  assert.equal(vote(), false);
  run(p, 1);
  assert.equal(vote(), true);
  assert.equal(run(p, 1).engineers[0].efficiency, 0);
  p.assign("pip");
  assert.equal(run(p, 2).stage.index, 0);
  assert.equal(vote("v2", 0, "pip"), true);
  assert.equal(run(p, 2).stage.index, 1);
  assert.equal(vote("v2", 0, "pip"), false);
  assert.equal(p.decide("abort", "v2", 1, "pip"), true);
  assert.equal(run(p, 2).version.id, "base");
  assert.equal(p.snapshot().rollout.approvalHours, .5);
});

test("incomplete evidence never promotes, even with a healthy current service", () => {
  for (const config of [{ traffic: 0 }, { traffic: 80 }]) {
    const p = create({ stages: [.1], loss: config.traffic ? 1 : 0, window: 1 }, config);
    const s = run(p, 15);
    assert.equal(s.stage.requests, 0);
    assert.equal(s.delivery.ordinary, 0);
    assert.equal(s.health, "healthy");
    assert.ok(!("actual" in s) && !("regressions" in s));
  }
});

test("restart replays delayed observations, held work and a rollback in flight exactly", () => {
  const p = create({ regressionChance: 1, severity: 1, rollbackRate: .2, rollbackSteps: 4 },
    { delay: 2, intervention: false });
  const first = run(p, 1);
  assert.equal(first.observation, null);
  assert.equal(first.health, "unavailable");
  assert.equal(p.decide("rollback", "v2", 0, "mona"), false);
  p.setWeather("rain");
  p.assign("pip");
  p.hold(true);
  p.request({ ...release, id: "v3" });
  assert.equal(run(p, 2).rollbackAt, 1.75);
  const copy = restoreProduction(JSON.parse(JSON.stringify(p.save())));
  for (let i = 0; i < 12; i++) {
    if (i === 8) { p.hold(false); copy.hold(false); }
    const s = run(p, 1);
    assert.deepEqual(run(copy, 1), s);
    assert.deepEqual(copy.truth(), p.truth());
    if (i === 3) {
      assert.equal(s.metrics.rollbacks, 1);
      assert.equal(s.version.id, "base");
      assert.equal(s.pending.ordinary, 1);
    }
  }
  for (const compatible of [true, false]) {
    const blocked = create({ compatible, regressionChance: 1, severity: 1, rollbackRate: .2 },
      { rollback: !compatible, allowFix: false });
    assert.equal(run(blocked, 8).metrics.rollbacks, 0);
    assert.equal(blocked.decide("rollback", "v2", 0, "mona"), false);
  }
});

test("a quiet canary conceals a regression; a common outage can revert a healthy release", () => {
  const trial = (index, cohort) => canaryTrial(index, ["mona"], { stages: [.1], window: 2, cohort, rollbackRate: .05 });
  const quiet = trial(0, "standard"), targeted = trial(0, "batch"), outage = trial(1, "all");
  assert.equal(run(quiet, 24).delivery.ordinary, 1);
  assert.equal(run(targeted, 24).delivery.ordinary, 0);
  assert.ok(quiet.truth().affectedRequests > targeted.truth().affectedRequests);
  assert.equal(run(outage, 24).metrics.rollbacks, 1);
  assert.deepEqual(outage.truth().regressions, []);
  assert.ok(outage.truth().sharedSteps > 0);
  assert.equal(run(trial(2, "standard"), 24).rollout.aborted, 1);
});

test("sequential sign bets control false alarms under clustered shocks and detect persistent excess", () => {
  const trials = 1000;
  function alarms(regressionChance) {
    let alarms = 0;
    for (let i = 0; i < trials; i++) {
      const p = create({ stages: [.2, .5], gate: "sequential", window: 16, alpha: .05,
        sharedChance: .25, sharedSteps: 5, sharedSeverity: .35, noise: .03, regressionChance, severity: .5 },
      { traffic: 80, intervention: false }, `alarm-${i}`);
      if (run(p, 33).rollout.aborted) alarms++;
    }
    return alarms / trials;
  }
  assert.ok(alarms(0) <= .05);
  assert.ok(alarms(1) >= .95);
});

test("matched experiment replays, enforces common inputs and retains null conditional endpoints", () => {
  const design = { ...recipe.design, services: { quiet: { traffic: 10, regressionChance: 0 } },
    arms: { immediate: {}, fixed: recipe.design.arms.fixed } };
  const meta = rolloutRecipe({ ...recipe, design, reference: "quiet-immediate", seeds: recipe.seeds.slice(0, 3) });
  const record = pack({ ...meta, commit: "a".repeat(40), node: process.version }, simulate(meta));
  replay(record);
  const { comparisons, pareto } = show(record);
  assert.equal(comparisons["quiet-fixed"].detection.n, 0);
  assert.equal(comparisons["quiet-fixed"].requests.delta, 0);
  assert.ok(pareto.length);
  record.policies["quiet-fixed"].inputs = { ...record.policies["quiet-fixed"].inputs, traffic: 50 };
  assert.throws(() => show(record), /Unmatched/);
});

test("service and forward-time holdouts do not mix or impute censored observations", () => {
  const row = (service, time) => ({ service, release: String(time), time, measured: { affected: time },
    predicted: { affected: 0, detectionHours: 2 } });
  const rows = [row("a", 1), row("a", 2), row("b", 1), row("b", 2)];
  const { service, future } = validateRollouts(rows, ["b"], 2);
  assert.deepEqual(service.affected, { n: 2, missing: 0, mae: 1.5 });
  assert.deepEqual(future.affected, { n: 1, missing: 0, mae: 2 });
  assert.equal(future.detectionHours.mae, null);
  assert.throws(() => validateRollouts([...rows, rows[0]], ["b"], 2), /duplicate/);
});

test("workflow success, applied changes and environment reviews are not production traffic", () => {
  const proposal = { repo: "org/app", run: 12, attempt: 1, id: "output" };
  const source = { provenance: "synthetic:fixture", proposal,
    cao: { "runtime-repository": proposal.repo, run: 12, "run-attempt": 1, "started-at": 1, "completed-at": 2, conclusion: "success" },
    uas: [{ type: "workflow.info", data: { repository: proposal.repo, runId: 12, runAttempt: 1, startedAt: 1 } }] };
  assert.equal(releaseEvidence(source).applied, null);
  const applied = { ...source, receipt: { proposal: "output", repo: proposal.repo, sha: "abc" },
    deployment: { id: "d", repo: proposal.repo, sha: "abc", environment: "prod", service: "search", version: "2" },
    reviews: [{ ...proposal, environment: "prod", reviewer: "pip", state: "approved", at: 3 }] };
  assert.equal(releaseEvidence(applied).activation, null);
  const bucket = { "service.name": "search", "service.version": "2", environment: "prod", requests: 30 };
  const evidence = releaseEvidence({ ...applied, telemetry: [{ ...bucket, at: 3, requests: 0 },
    { ...bucket, at: 4, allocation: .1 }, { ...bucket, at: 5, allocation: 1 }] });
  assert.equal(evidence.firstExposure, 4);
  assert.equal(evidence.activation, 5);
  assert.equal(evidence.approvals[0].reviewer, "pip");
  assert.throws(() => releaseEvidence({ ...source, proposal: { ...proposal, attempt: 2 } }), /identity/);
});
