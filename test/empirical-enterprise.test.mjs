import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import recipe from "../public/cracktro/studies/calibrated-enterprise.json" with { type: "json" };
import { enterprise } from "../public/cracktro/studies/calibrated-enterprise-model.js";
import { forecastDesign } from "../public/forecast/design.js";
import { studyEvaluator } from "../public/forecast/study.js";
import { run } from "../scripts/study.mjs";
import { classifier, joint, survival, temporal } from "../scripts/empirical/discrepancies.mjs";
import { aggregate, calibrateCLI, calibrateEnterprise, forecastInput, historicalBenchmark, reference } from "../scripts/empirical/enterprise.mjs";
import { simulate, simulator } from "../scripts/empirical/enterprise-model.mjs";
import { averageOwnership, recoveryPanel, recoverySummary } from "../scripts/empirical/enterprise-recovery.mjs";
import { EVENT_IDENTITY_PROTOCOL, holdoutsForPlan, partitions, usedPartitionIds,
  usedProvenanceFingerprints, usedWholePartitionFingerprints } from "../scripts/empirical/enterprise-validation.mjs";
import { abc, historyMatch, objectives, parameterSpace, propose, shard, simulationCalibration } from "../scripts/empirical/inference.mjs";
import { compareEffects, estimate } from "../scripts/empirical/interventions.mjs";
import { freezePolicy, interveneCLI, policyPair, scorePolicy } from "../scripts/empirical/policy-rollout.mjs";
import { reviewCounts, reviewWorkload, scoreReviews } from "../scripts/empirical/review-rollout.mjs";
import { conformance, demand, fingerprint, mine, observe, replay } from "../scripts/empirical/telemetry.mjs";
import { compareWeeklyEffects, rolloutPair, scoreForecasts } from "../scripts/empirical/weekly-rollout.mjs";

const lens = { resolution: 1, sample: 1, identity: 1 };
const event = (id, at, type, issue) => ({ id, at, type, repo: "api", actor: "private",
  objects: [{ kind: "issue", id: issue }, { kind: "actor", id: "private" }], secret: "hidden" });
const raw = { version: 1, source: "fixture", coverage: ["arrive", "work", "complete", "maintain"], start: 0, end: 24, availability: [],
  events: [event("a", 2, "arrive", "one"), event("b", 6, "arrive", "two"), event("c", 3, "maintain", "one"),
    event("d", 12, "complete", "two")] };

test("a common lens preserves order, missing support and censoring but not privileged fields", () => {
  const log = observe(raw, { ...lens, identity: 0, resolution: 2 }, 1);
  assert.ok("events" in log);
  assert.deepEqual(log.events.map(e => [e.id, e.at]), [["a", 2], ["c", 2], ["b", 6], ["d", 12]]);
  assert.doesNotMatch(JSON.stringify(log), /private|hidden/);
  assert.deepEqual(fingerprint(log, ["throughput", "backlogAge", "retries"]), { throughput: [1], backlogAge: [22], retries: [] });
  assert.equal(replay(log)[0].rightCensored, true);
  const summary = { ...raw, events: undefined, fingerprint: { throughput: [4] }, lens };
  assert.deepEqual(fingerprint(observe(summary, lens, 1), ["throughput"]), { throughput: [4] });
  assert.throws(() => observe(summary, { ...lens, sample: .5 }, 1), /aggregate lens/);
  assert.throws(() => observe({ ...raw, events: [...raw.events, raw.events[0]] }, lens, 1), /duplicate/);
  const binned = observe({ ...raw, events: raw.events.toReversed() }, { ...lens, resolution: 6 }, 1);
  assert.ok("events" in binned);
  assert.deepEqual(binned.events.map(e => e.id), ["a", "c", "b", "d"]);
  assert.throws(() => observe(binned, lens, 1), /previously sampled/);
});

test("a continuous week admits daily demand, retains unfinished work and is blind to day eight", () => {
  const point = { base: 2, borrowed: 1, service: 2, upkeep: true };
  const week = simulate(point, 90210, 168);
  const changed = simulate({ ...point, base: 3, borrowed: 0, increaseTo: 5 }, 90210, 192);
  assert.deepEqual(changed.events.filter(e => e.at < 168), week.events);
  const arrivals = new Map(week.events.filter(e => e.type === "arrive").map(e => [e.objects[0].id, e.at]));
  const deliveries = week.events.filter(e => e.type === "complete");
  assert.ok(deliveries.some(e => arrivals.get(e.objects[0].id) < 24 && e.at >= 24));
  const counts = fingerprint(week, ["dailyThroughput"]).dailyThroughput;
  assert.equal(counts.length, 7);
  for (let i = 0; i < 7; i++) {
    const onDay = at => Math.floor(at / 24) === i;
    const ids = [...arrivals].filter(([, at]) => onDay(at)).map(([id]) => id);
    assert.ok(ids.some(id => id.includes("-task-")));
    assert.equal(ids.filter(id => id.startsWith("upkeep-")).length, 2);
    assert.equal(counts[i], deliveries.filter(e => onDay(e.at)).length);
  }
  assert.ok(changed.events.some(e => e.type === "arrive" && e.at >= 168));
  const rollout = enterprise(90210, { ...point, increaseTo: 5 });
  for (let i = 0; i < 168; i++) rollout.step();
  const before = rollout.world.report().pools[0].capacity;
  assert.equal(before, 168 * 3);
  rollout.step();
  assert.equal(rollout.world.report().pools[0].capacity - before, 6);
});

test("daily deliveries preserve zero days and exclude a partial final day, not missing coverage", () => {
  const log = { ...raw, end: 169, events: [...raw.events, event("e", 24, "complete", "one"), event("f", 168, "complete", "three")] };
  const read = data => fingerprint(observe(data, lens, 1), ["dailyThroughput"]).dailyThroughput;
  assert.deepEqual(read(log), [1, 1, 0, 0, 0, 0, 0]);
  assert.deepEqual(read({ ...log, events: [], coverage: [] }), []);
  const summary = { ...log, events: undefined, lens, fingerprint: { dailyThroughput: [2] } };
  assert.throws(() => read(summary), /aggregate pattern/);
  assert.deepEqual(read({ ...summary, fingerprint: { dailyThroughput: read(log) } }), read(log));
});

test("conditional intake carries open work once and requires a week after initialization", () => {
  const boundary = { mode: "conditional", exogenous: ["arrive"], endogenous: ["work", "ci", "approve", "complete"], origin: 4 };
  const log = observe({ ...raw, end: 172 }, lens, 7);
  const design = { boundary, lens, observables: { throughput: {} } };
  assert.throws(() => simulator(design, { ...log, end: 171 }), /168 consecutive hours/);
  const model = simulator(design, log);
  const result = model({}, 7);
  assert.ok("events" in result);
  assert.deepEqual(result.events.filter(e => e.type === "arrive").map(e => e.objects[0].id), ["two"]);
  assert.deepEqual(new Set(result.events.map(e => e.objects[0].id)), new Set(["one", "two"]));
  assert.throws(() => demand(log, boundary, () => []), /Ambiguous/);
  assert.throws(() => demand(log, { ...boundary, endogenous: ["arrive"] }, null), /Ambiguous/);
});

test("conformance distinguishes finite missing paths from a structurally unsupported event", () => {
  const a = mine(raw), b = mine({ ...raw, events: raw.events.slice(0, 2) });
  const diff = conformance(a, b, ["arrive", "complete"]);
  assert.ok(diff.transitions.evidence.some(e => e.status === "impossible" && e.key.includes("maintain")));
  assert.ok(diff.transitions.evidence.some(e => e.status === "missing" && e.key.includes("complete")));
  assert.equal(conformance(a, a, raw.coverage).variants.js, 0);
  assert.equal(a.probabilities['["issue","arrive","maintain"]'], .5);
});

test("two-sample controls, temporal support and competing risks are distinct diagnostics", () => {
  const xs = [[1, 2], [1, 3]], ys = [[5, 1], [6, 1]];
  assert.equal(joint(xs, xs).mmd, 0);
  assert.ok(joint(xs, ys).energy > 0);
  const clusters = prefix => ({ real: xs.map((values, i) => ({ id: prefix + i, values })),
    simulated: ys.map((values, i) => ({ id: prefix + (i + 2), values })) });
  assert.equal(classifier(clusters("a"), clusters("b"), 42).accuracy, 1);
  assert.throws(() => classifier(clusters("a"), clusters("a"), 42), /Reused/);
  const x = [{ time: 2, cause: null }, { time: 2, cause: "merged" }];
  assert.deepEqual(survival(x, [x[0], { time: 2, cause: "closed" }]),
    { end: 2, survival: 0, incidence: { merged: .5, closed: .5 } });
  assert.equal(temporal([1, 2], [2, 1], 2).seasonal, null);
});

const spec = { seed: 7, parameters: {
  service: { scope: "team", initial: 1, distribution: "choice", values: [1, 2], weights: [1, 3] },
  delay: { scope: "repository", initial: .5, distribution: "uniform", min: 0, max: 1 },
}, observables: { execution: { scale: 1, observation: .001, structural: .001 } },
waves: [16, 8], cutoff: 3, trajectories: 2, particles: 12, generations: 2, budget: 100, tolerance: 2, replicates: 2 };
const evaluate = p => ({ execution: [p.service] });
const target = { execution: [1] };

test("history matching can fail without a fallback and never uses validation-only patterns", () => {
  const empty = historyMatch(spec, { execution: [10] }, evaluate);
  assert.equal(empty.status, "empty");
  assert.equal(empty.waves.length, 1);
  assert.deepEqual(empty.waves[0].results[0].evidence.execution.variances,
    { intrinsic: 0, observation: .001, structural: .001, emulator: 0 });
  assert.equal(abc(spec, target, empty, evaluate).particles.length, 0);
  assert.throws(() => objectives({ observables: { recovery: {} } }, {}), /Protected/);
  const missing = historyMatch(spec, target, () => ({ execution: [] }));
  assert.equal(missing.waves[0].results[0].evidence.execution.reason, "missing support");
});

test("defensive mixed proposals retain support and use the actual clipped mixture density", () => {
  const space = parameterSpace(spec);
  const parent = { ...space.decode([.1, .05]), weight: 1 };
  const outside = propose(space, [parent], [.1, .5, .99, .9], .2);
  assert.equal(outside.weight, 4);
  assert.equal(outside.point.service, 2);
  const local = propose(space, [parent], [.9, .5, .5, .5], .2);
  assert.equal(local.weight, 1 / (.25 + .75 * (.25 + .75 / .25) / .25));
  assert.deepEqual(local.point, { service: 1, delay: .125 });
  const all = shard(spec, [parent], 0, 0, 17);
  assert.deepEqual([0, 1, 2].flatMap(i => shard(spec, [parent], 0, 0, 17, i, 3)).sort((a, b) => a.index - b.index), all);
});

test("a surrogate must pass independent checks and cannot decide exclusions", () => {
  const surrogate = { fittedOn: [{ service: 1 }], predict: point => ({ execution: point.service }),
    independent: [1, 2].map(service => ({ point: { service, delay: .5 }, evidence: { execution: { predicted: service } } })),
    maxRmse: { execution: .1 } };
  const match = historyMatch(spec, target, evaluate, undefined, surrogate);
  assert.equal(match.waves[1].accuracy.execution.rmse, 0);
  assert.ok(match.nroy.every(p => p.point.service === 1));
  assert.throws(() => historyMatch(spec, target, evaluate, undefined,
    { ...surrogate, predict: () => ({ execution: 3 }) }), /Unreliable/);
  assert.throws(() => historyMatch(spec, target, evaluate, undefined,
    { ...surrogate, fittedOn: [surrogate.independent[0].point] }), /leakage/);
});

test("ABC resumes exactly, distinguishes cancellation and budget exhaustion, and checks the original target", () => {
  const history = historyMatch(spec, target, evaluate);
  const snapshots = [];
  const fit = abc(spec, target, history, evaluate, { checkpoint: state => snapshots.push(state) });
  assert.equal(fit.status, "complete");
  assert.ok(Math.abs(fit.particles.reduce((n, p) => n + p.weight, 0) - 1) < 1e-10);
  assert.ok(fit.populations[1].tolerance < fit.populations[0].tolerance);
  const resume = JSON.parse(JSON.stringify(snapshots[0]));
  assert.deepEqual(abc(spec, target, history, evaluate, { resume }), fit);
  const reuse = [1, 0].map(index => abc(spec, target, history, evaluate, { resume, shard: { index, count: 2 } }));
  assert.deepEqual(abc(spec, target, history, evaluate, { resume, reuse }), fit);
  assert.throws(() => abc(spec, target, history, evaluate, { reuse }), /Incompatible ABC shard/);
  assert.throws(() => abc(spec, target, history, evaluate, { resume, reuse: [reuse[0], reuse[0]] }), /duplicate/);
  assert.throws(() => abc(spec, { execution: [2] }, history, evaluate, { resume }), /Checkpoint/);
  assert.throws(() => abc(spec, target, history, evaluate, { signal: AbortSignal.abort() }), /abort/i);
  assert.equal(abc({ ...spec, budget: 1 }, target, history, evaluate).status, "budget exhausted");
  assert.ok(simulationCalibration(spec, evaluate, 3).every(row =>
    row.status === "complete" && row.ranks && row.ranks.service >= 0 && row.ranks.service <= 12));
});

test("weekly recovery is independent of worker count, retains failures and excludes confirmation data", async () => {
  const design = { ...recipe.calibration, seed: 90210, excludeTeam: "team-mobile",
    waves: [6], particles: 2, budget: 4, generations: 1 };
  const run = await recoveryPanel(design, 2);
  assert.deepEqual(await recoveryPanel(design, 2, false, 2), run);
  assert.equal(run.trainingHours, 168);
  assert.deepEqual(Object.keys(run), ["version", "study", "source", "protocol", "design", "windows", "trainingHours",
    "summary", "rows", "limitations"]);
  assert.equal(new Set(run.rows.flatMap(r => r.seeds)).size, 8);
  assert.equal(run.summary.completed, 2);
  const summary = recoverySummary([...run.rows, { status: "empty", truth: { base: 1, borrowed: 1 } }], design);
  assert.equal(summary.status, "conditional on completion");
  assert.equal(summary.byCapacity[2].empty, 1);
  assert.ok("measures" in summary);
  assert.equal(summary.measures.total.ranks.histogram.reduce((a, b) => a + b), 2);
  assert.ok(!Object.hasOwn(run, "identifiability"));
  const control = await recoveryPanel(design, 2, false, 2, { misspecified: true });
  assert.equal(control.identifiability.status, "unsupported");
  assert.deepEqual(control.identifiability.parameters, ["base", "borrowed"]);
  assert.equal(control.misspecifiedControl.mechanism,
    "Daily upkeep tasks enabled in generated observations and omitted from the fitted model");
  assert.equal(control.misspecifiedControl.summary.trials, 2);
  assert.equal(control.misspecifiedControl.paired.trials, 2);
  for (const [i, row] of control.rows.entries()) {
    assert.deepEqual(row.truth, control.misspecifiedControl.rows[i].truth);
    assert.equal(row.seed, control.misspecifiedControl.rows[i].seed);
  }
  const failed = await recoveryPanel({ ...design, budget: 1 }, 1, true);
  assert.equal(failed.summary.completed, 0);
  assert.equal(failed.summary.outcomes["budget exhausted"], 1);
  assert.ok(!("rows" in failed) && !("intervention" in failed));
  await assert.rejects(calibrateCLI(["calibrated-enterprise", "--sbc", "1", "--used", "protected.json"]), /SBC requires/);
  await assert.rejects(calibrateCLI(["calibrated-enterprise", "--sbc", "0"]), /trial count/);
  await assert.rejects(calibrateCLI(["calibrated-enterprise", "--sbc", "0", "--misspecified"]), /trial count/);
  await assert.rejects(calibrateCLI(["calibrated-enterprise", "--misspecified"]), /requires --sbc/);
});

test("averaging ownership preserves fitted total and service mass with nonuniform prior splits", () => {
  const row = (base, borrowed, service, weight) => ({ point: { base, borrowed, service }, weight });
  const prior = [row(2, 1, 1, .1), row(3, 0, 1, .3), row(3, 0, 2, .4), row(1, 1, 1, .2)];
  const averaged = averageOwnership([row(3, 0, 1, .8), row(3, 0, 2, .2)], prior);
  assert.deepEqual(averaged.map(r => r.point), prior.slice(0, 3).map(r => r.point));
  assert.ok(averaged.every((r, i) => Math.abs(r.weight - [.2, .6, .2][i]) < 1e-12));
});

test("immutable partitions fail closed on reused data, pre-period overlap and protected populations", () => {
  const input = { version: 1, calibration: [raw] };
  const plan = partitions(input);
  assert.ok(Object.isFrozen(plan.training));
  assert.deepEqual(Object.keys(plan), ["start", "end", "training", "validation", "intervention", "protectedPatterns"]);
  assert.ok(!Object.hasOwn(plan, "contamination"));
  assert.throws(() => partitions(input, plan.training), /Repeated/);
  assert.throws(() => partitions({ ...input, calibration: [{ ...raw, events: raw.events.toReversed() }] }, plan.training), /Repeated/);
  for (const role of ["team", "repository", "regime", "enterprise"])
    assert.throws(() => partitions({ ...input, holdouts: [{ role, log: { ...raw,
      events: [event(`holdout-${role}`, 4, "arrive", "three")] } }] }), /Overlapping/);
  const duplicated = partitions({ ...input, holdouts: [{ role: "future", log: raw }] });
  assert.deepEqual(duplicated.validation, []);
  assert.equal(duplicated.contamination[0].reason, "Previously registered calibration or confirmation data");
  const temporalOverlap = { ...raw, events: [event("other", 4, "arrive", "three")] };
  assert.throws(() => partitions({ ...input, holdouts: [{ role: "future", log: temporalOverlap }] }), /Overlapping/);
});

test("reused and duplicate confirmation partitions are recorded and excluded from scoring inputs", () => {
  const futureEvent = { ...event("future", 30, "arrive", "three"), exposure: null };
  const future = { ...raw, start: 24, end: 48, events: [futureEvent] };
  const input = { version: 1, calibration: [raw], holdouts: [{ role: "future", log: future }] };
  const clean = partitions(input);
  assert.deepEqual(holdoutsForPlan(input, clean), input.holdouts);

  const reused = partitions(input, [clean.validation[0].id]);
  assert.deepEqual(reused.validation, []);
  assert.deepEqual(reused.contamination, [{ role: "future", id: clean.validation[0].id,
    reason: "Previously registered calibration or confirmation data", copies: 1 }]);
  assert.deepEqual(holdoutsForPlan(input, reused), []);
  const used = usedPartitionIds(reused);
  assert.deepEqual(used, [...reused.training, clean.validation[0].id]);
  assert.throws(() => partitions({ version: 1, calibration: [future] }, used), /Repeated/);
  const report = result => aggregate({ version: 1, study: "fixture", status: "unsupported", source: "synthetic",
    dataset: "fixture", revision: "fixture", limitations: [], sensitivity: null, predictive: null, evidence: null,
    recovery: null, partitions: result, design: { boundary: { mode: "generative" } } });
  assert.deepEqual(report(reused).contamination, reused.contamination);
  assert.ok(!Object.hasOwn(report(clean), "contamination"));

  const duplicateInput = { ...input, holdouts: [...input.holdouts, structuredClone(input.holdouts[0])] };
  const duplicate = partitions(duplicateInput);
  assert.deepEqual(duplicate.validation, []);
  assert.equal(duplicate.contamination.length, 2);
  assert.ok(duplicate.contamination.every(row => row.reason === "Duplicate holdout fingerprints"));
  assert.deepEqual(holdoutsForPlan(duplicateInput, duplicate), []);

  const interventionInput = { ...input, intervention: { origin: 0, period: 1, units: future.events } };
  const interventionPlan = partitions(interventionInput);
  assert.deepEqual(interventionPlan.validation, []);
  assert.ok(interventionPlan.contamination.some(row =>
    row.reason === "Fingerprint also assigned to the intervention"));
  assert.ok(interventionPlan.intervention);

  const previouslyUsedIntervention = partitions({ ...input, intervention: interventionInput.intervention },
    [interventionPlan.intervention]);
  assert.equal(previouslyUsedIntervention.intervention, null);
  assert.ok(previouslyUsedIntervention.contamination.some(row =>
    row.role === "intervention" && row.reason === "Previously registered calibration or confirmation data"));

  const priorTraining = partitions({ version: 1, calibration: [raw] });
  const trainingIds = usedPartitionIds(priorTraining);
  assert.deepEqual(trainingIds, priorTraining.training);
  const nextTraining = { ...raw, events: [event("next-training", 5, "arrive", "three")] };
  const priorTrainingAsHoldout = partitions({ version: 1, calibration: [nextTraining],
    holdouts: [{ role: "future", log: { ...raw, start: 24, end: 48 } }] }, trainingIds);
  assert.deepEqual(priorTrainingAsHoldout.validation, []);
  assert.ok(priorTrainingAsHoldout.contamination.some(row =>
    row.reason === "Previously registered calibration or confirmation data"));
  const priorTrainingAsIntervention = partitions({ version: 1, calibration: [nextTraining],
    intervention: { origin: 0, period: 1, units: raw.events } }, trainingIds);
  assert.equal(priorTrainingAsIntervention.intervention, null);
  assert.ok(priorTrainingAsIntervention.contamination.some(row =>
    row.role === "intervention" && row.reason === "Previously registered calibration or confirmation data"));
});

test("opt-in source identities detect partial overlap and require provenance across --used fits", async () => {
  const taggedEvent = (id, at, enterprise) => ({ ...event(id, at, "arrive", id), enterprise, exposure: null });
  const sourceLog = (provenanceNamespace, events) => ({ ...raw, provenanceNamespace, events });
  const training = sourceLog("archive-training", [taggedEvent("shared", 2, "calibration")]);
  const changedCopy = taggedEvent("shared", 2, "holdout");
  const holdout = sourceLog("archive-training", [changedCopy, taggedEvent("holdout-only", 4, "holdout")]);
  const design = { version: 1, eventIdentity: EVENT_IDENTITY_PROTOCOL, boundary: {}, lens };
  const input = { version: 1, design, calibration: [training],
    holdouts: [{ role: "enterprise", log: holdout }] };
  const plan = partitions(input);
  assert.deepEqual(plan.validation, []);
  assert.deepEqual(plan.contamination.map(({ reason, sharedRecords }) => [reason, sharedRecords]),
    [["Shared provenance IDs with calibration data", 1]]);
  assert.ok(!JSON.stringify(plan).includes("archive-training"));

  const independentInput = { ...input,
    holdouts: [{ role: "enterprise", log: sourceLog("independent-seed", holdout.events) }] };
  const independent = partitions(independentInput);
  assert.equal(independent.validation.length, 1);
  assert.deepEqual(holdoutsForPlan(independentInput, independent), independentInput.holdouts);
  const repeatedBaselineRow = taggedEvent("shared-baseline", 6, "same");
  const seededBaseline = partitions({ version: 1, design, calibration: [
    sourceLog("seed-one", [repeatedBaselineRow]), sourceLog("seed-two", [repeatedBaselineRow]),
  ] });
  assert.equal(seededBaseline.training.length, 2);
  assert.notEqual(seededBaseline.training[0], seededBaseline.training[1]);
  const defaultPlan = partitions({ version: 1, calibration: [training], holdouts: input.holdouts });
  assert.equal(defaultPlan.validation.length, 1);
  assert.ok(!Object.hasOwn(defaultPlan, "eventIdentity"));
  assert.ok(!Object.hasOwn(defaultPlan, "provenanceFingerprints"));
  assert.ok(!Object.hasOwn(defaultPlan, "lineageIntegrity"));
  assert.throws(() => partitions({ version: 1, design, calibration: [raw] }), /provenanceNamespace/);

  const common = taggedEvent("common-holdout", 30, "three");
  const holdoutA = sourceLog("holdout-source", [common, taggedEvent("holdout-a", 31, "three")]);
  const holdoutB = sourceLog("holdout-source", [common, taggedEvent("holdout-b", 32, "three")]);
  const pairPlan = partitions({ version: 1, design, calibration: [training], holdouts: [
    { role: "future", log: { ...holdoutA, start: 24, end: 48 } },
    { role: "future", log: { ...holdoutB, start: 24, end: 48 } },
  ] });
  assert.deepEqual(pairPlan.validation, []);
  assert.ok(pairPlan.contamination.every(row =>
    row.reason === "Shared provenance IDs with another holdout" && row.sharedRecords === 1));

  const interventionPlan = partitions({ version: 1, design, calibration: [training],
    intervention: { provenanceNamespace: "archive-training", origin: 0, period: 1,
      units: [{ id: "shared", exposure: null }, { id: "treatment-only", exposure: null }] } });
  assert.equal(interventionPlan.intervention, null);
  assert.ok(interventionPlan.contamination.some(row => row.role === "intervention" &&
    row.reason === "Shared provenance IDs with calibration data" && row.sharedRecords === 1));

  const priorPlan = partitions({ version: 1, design, calibration: [
    sourceLog("archive-prior", [taggedEvent("prior-a", 2, "prior"), taggedEvent("prior-b", 4, "prior")]),
  ] });
  const priorProvenance = { identity: EVENT_IDENTITY_PROTOCOL,
    fingerprints: usedProvenanceFingerprints(priorPlan, EVENT_IDENTITY_PROTOCOL),
    partitionFingerprints: priorPlan.partitionFingerprints, integrity: priorPlan.lineageIntegrity };
  assert.throws(() => partitions({ version: 1, calibration: [
    sourceLog("archive-prior", [taggedEvent("prior-a", 2, "prior"), taggedEvent("prior-b", 4, "prior")]),
  ] }, usedPartitionIds(priorPlan)), /Repeated/);
  const nextTraining = sourceLog("next-fit", [taggedEvent("next-training", 2, "current")]);
  const reusedHoldout = sourceLog("archive-prior",
    [taggedEvent("prior-a", 2, "held"), taggedEvent("next-holdout", 4, "held")]);
  const priorHoldoutOverlap = partitions({ version: 1, design, calibration: [nextTraining],
    holdouts: [{ role: "enterprise", log: reusedHoldout }] },
  usedPartitionIds(priorPlan, EVENT_IDENTITY_PROTOCOL), priorProvenance);
  assert.deepEqual(priorHoldoutOverlap.validation, []);
  assert.ok(priorHoldoutOverlap.contamination.some(row =>
    row.reason === "Shared provenance IDs with previously registered data" && row.sharedRecords === 1));

  const directory = mkdtempSync(join(tmpdir(), "repotown-provenance-"));
  try {
    const priorPath = join(directory, "prior.json");
    const inputPath = join(directory, "input.json");
    writeFileSync(priorPath, JSON.stringify({ partitions: priorPlan }));
    writeFileSync(inputPath, JSON.stringify({ version: 1, design: { version: 1, ...design, boundary: {} },
      calibration: [sourceLog("archive-prior",
        [taggedEvent("prior-a", 2, "current"), taggedEvent("cli-training", 4, "current")])] }));
    await assert.rejects(calibrateCLI([inputPath, "--used", priorPath]),
      /Overlapping calibration or previously registered provenance IDs/);
    writeFileSync(priorPath, JSON.stringify({ partitions: partitions({ version: 1, calibration: [raw] }) }));
    await assert.rejects(calibrateCLI([inputPath, "--used", priorPath]), /compatible event identity provenance/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("prior lineage rejects missing, empty and truncated history before admitting reused holdouts", async () => {
  const sourceLog = (provenanceNamespace, events) => ({ ...raw, provenanceNamespace, events });
  const design = { version: 1, eventIdentity: EVENT_IDENTITY_PROTOCOL, boundary: { mode: "historical",
    exogenous: ["arrive"], endogenous: ["work", "ci", "approve", "complete"], origin: 0 }, lens, seed: 7 };
  const prior = partitions({ version: 1, design, calibration: [sourceLog("prior",
    [event("prior-a", 2, "arrive", "one"), event("prior-b", 4, "arrive", "two")])],
  holdouts: [{ role: "future", log: { ...sourceLog("prior-future", [event("future", 30, "arrive", "three")]),
    start: 24, end: 48 } }] });
  const input = { version: 1, design, calibration: [sourceLog("next", [event("next", 2, "arrive", "four")])],
    holdouts: [{ role: "future", log: { ...sourceLog("prior",
      [event("prior-a", 30, "arrive", "one"), event("new", 32, "arrive", "five")]), start: 24, end: 48 } }] };
  const directory = mkdtempSync(join(tmpdir(), "repotown-lineage-"));
  try {
    const priorPath = join(directory, "prior.json");
    const inputPath = join(directory, "input.json");
    const outputPath = join(directory, "output.json");
    writeFileSync(inputPath, JSON.stringify(input));
    writeFileSync(priorPath, JSON.stringify({ partitions: prior }));
    await calibrateCLI([inputPath, "--used", priorPath, "--out", outputPath]);
    const intact = JSON.parse(readFileSync(outputPath, "utf8"));
    assert.deepEqual(intact.partitions.validation, []);
    assert.equal(intact.partitions.contamination[0].sharedRecords, 1);
    for (const field of ["provenanceFingerprints", "partitionFingerprints"]) {
      for (const value of [undefined, null, [], ["invalid"], [prior[field][0], prior[field][0]],
        prior[field].slice(1)]) {
        const damaged = { ...prior, [field]: value };
        const malformed = /complete event identity provenance|lineage integrity/;
        assert.throws(() => usedPartitionIds(damaged, EVENT_IDENTITY_PROTOCOL), malformed);
        assert.throws(() => usedPartitionIds(damaged), malformed);
        assert.throws(() => usedProvenanceFingerprints(damaged, EVENT_IDENTITY_PROTOCOL), malformed);
        assert.throws(() => usedWholePartitionFingerprints(damaged), malformed);
        writeFileSync(priorPath, JSON.stringify({ partitions: damaged }));
        await assert.rejects(calibrateCLI([inputPath, "--used", priorPath]), malformed);
      }
    }
    for (const integrity of [undefined, {}, { ...prior.lineageIntegrity, records: 1 }]) {
      writeFileSync(priorPath, JSON.stringify({ partitions: { ...prior, lineageIntegrity: integrity } }));
      await assert.rejects(calibrateCLI([inputPath, "--used", priorPath]), /lineage integrity/);
    }
    const truncated = { ...prior, provenanceFingerprints: prior.provenanceFingerprints.slice(1),
      lineageIntegrity: { ...prior.lineageIntegrity, records: prior.lineageIntegrity.records - 1 } };
    writeFileSync(priorPath, JSON.stringify({ partitions: truncated }));
    await assert.rejects(calibrateCLI([inputPath, "--used", priorPath]), /lineage integrity/);
    const substituted = { ...prior,
      provenanceFingerprints: ["0".repeat(64), ...prior.provenanceFingerprints.slice(1)] };
    writeFileSync(priorPath, JSON.stringify({ partitions: substituted }));
    await assert.rejects(calibrateCLI([inputPath, "--used", priorPath]), /lineage integrity/);
    assert.throws(() => partitions(input, [], { identity: EVENT_IDENTITY_PROTOCOL, fingerprints: [],
      partitionFingerprints: [], integrity: prior.lineageIntegrity }), /complete event identity provenance/);
    const next = partitions(input, usedPartitionIds(prior, EVENT_IDENTITY_PROTOCOL), {
      identity: EVENT_IDENTITY_PROTOCOL, fingerprints: prior.provenanceFingerprints,
      partitionFingerprints: prior.partitionFingerprints, integrity: prior.lineageIntegrity });
    assert.ok(prior.provenanceFingerprints.every(value => next.provenanceFingerprints.includes(value)));
    assert.ok(prior.partitionFingerprints.every(value => next.partitionFingerprints.includes(value)));
    assert.doesNotThrow(() => usedPartitionIds(next, EVENT_IDENTITY_PROTOCOL));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("aggregate-only studies distinguish empty support, rejected designs and budget exhaustion", async () => {
  const design = { ...spec, version: 1, lens, parameters: { service: spec.parameters.service },
    boundary: { mode: "generative", exogenous: ["arrive"], endogenous: ["work", "ci", "approve", "complete"] } };
  const input = execution => ({ version: 1, design, calibration: [{ version: 1, source: "private", coverage: ["finish"],
    start: 0, end: 168, lens, fingerprint: { execution } }] });
  const short = input([1]);
  short.calibration[0].end = 167;
  await assert.rejects(calibrateEnterprise(short), /168 consecutive hours/);
  const longer = input([]);
  longer.calibration[0].end = 336;
  assert.equal((await calibrateEnterprise(longer)).status, "unsupported");
  assert.equal((await calibrateEnterprise(input([]))).status, "unsupported");
  const result = await calibrateEnterprise(input([10]));
  assert.ok("failure" in result);
  assert.equal(result.status, "empty");
  assert.equal(result.failure.exclusions.execution, 16);
  assert.equal(result.posterior, null);
  assert.equal(result.process, null);
  assert.throws(() => forecastInput(result), /complete generative fit/);
  assert.doesNotMatch(JSON.stringify(aggregate(result)), /private/);
  assert.equal((await calibrateEnterprise({ ...input([1]), design: { ...design, budget: 1 } })).status, "budget exhausted");
});

test("intervention estimators recover a known shift and flag spillovers and unsupported controls", () => {
  const study = { version: 1, kind: "runners", outcome: "deliveries", origin: 0, period: 1,
    risks: { sharedInfrastructure: [], spillovers: [], anticipation: [], concurrentChanges: [], confounders: [] },
    units: [1, 2].flatMap(block => [
      { id: `a${block}`, block, exposure: 3, adoption: 1, values: [0, 1, 2, 5, 6] },
      { id: `b${block}`, block, exposure: null, adoption: 0, weight: 1, values: [0, 1, 2, 3, 4] },
    ]) };
  for (const design of ["randomized", "event", "interrupted", "synthetic", "staggered"]) {
    const result = compareEffects({ ...study, design }, [{ without: 3, with: 5 }], 3, 7);
    assert.equal(result.error, 0);
    assert.deepEqual(result.observed.interval, [2, 2]);
  }
  const did = { ...study, design: "staggered" };
  assert.throws(() => compareEffects(did, [], 4, 7), /leaked/);
  assert.equal(estimate({ ...did, units: [study.units[0]] }, 7).status, "unsupported");
  assert.equal(estimate({ ...did, risks: { ...study.risks, spillovers: ["shared pool"] } }, 7).status, "inconclusive");
});

test("portfolio policies preserve history and route future work without changing its intake", () => {
  const point = { base: 1, service: 3, automate: false };
  const pair = (study, config = point) => policyPair(config, 42, lens, 168, { postDays: 1, ...study });
  const agents = pair({ kind: "agents" });
  const review = pair({ kind: "merge", requireReviews: 2 });
  const runners = pair({ kind: "runners", increaseTo: 5 });
  assert.deepEqual(agents.without, runners.without);
  assert.equal(agents.prefix, review.prefix);
  assert.equal(agents.demand, review.demand);
  assert.ok(agents.with.automated[0] > agents.without.automated[0]);
  assert.ok(review.with.deliveries[0] < review.without.deliveries[0]);
  assert.ok(runners.with.runnerHours[0] > runners.without.runnerHours[0]);
  const maintenance = pair({ kind: "dependencies", updates: [{ repo: "web", hour: 3, effort: 2 }] });
  assert.equal(maintenance.prefix, agents.prefix);
  assert.notEqual(maintenance.demand, agents.demand);
  assert.deepEqual(maintenance.without.automated, [0]);
  assert.deepEqual(maintenance.with.automated, [1]);
  const local = pair({ kind: "centralization" }, { ...point, automate: true });
  assert.deepEqual(local.with.automated, local.without.automated);
  assert.notDeepEqual(local.with, local.without);
  assert.throws(() => pair({ kind: "centralization" }), /shared automation/);
  assert.throws(() => pair({ kind: "agents" }, { ...point, automate: true }), /manual/);
  assert.throws(() => pair({ kind: "dependencies", updates: [{ repo: "api", hour: 24, effort: 2 }] }), /demand/);
});

test("intervention forecasts freeze before disclosure, then match by ID and weight blocks, not units", () => {
  const fit = { status: "complete", node: process.version, revision: "fixture",
    design: { seed: 42, boundary: { mode: "generative" }, lens: { ...lens, omit: ["failed"] } },
    partitions: { start: 0, end: 168, training: ["train"], validation: [], intervention: null },
    posterior: { mixture: [{ id: "one", config: { base: 1, service: 3, automate: false }, weight: 1 }] } };
  const study = { version: 1, kind: "runners", increaseTo: 5, outcome: "deliveries", design: "randomized",
    origin: 0, period: 24, postDays: 2,
    risks: { sharedInfrastructure: [], spillovers: [], anticipation: [], concurrentChanges: [], confounders: [] },
    units: ["a", "b", "c", "d", "e"].map((id, i) => ({ id, block: i < 3 ? 1 : 2,
      exposure: i % 3 ? 7 : null, adoption: i % 3 ? 1 : 0, values: Array(7).fill(5) })) };
  const frozen = freezePolicy(fit, study);
  assert.ok(Object.isFrozen(frozen.plan.predictions[0].with.deliveries));
  const observations = { version: 1, fingerprint: frozen.fingerprint,
    rows: study.units.map(({ id }, i) => ({ id, values: [[5, 6], [6, 7], [8, 9], [4, 6], [10, 16]][i] })).reverse() };
  const result = scorePolicy(JSON.parse(JSON.stringify(frozen)), observations);
  assert.equal(result.observed.effect, 5);
  assert.deepEqual(result.dynamics.map(d => d.observed), [4, 6]);
  assert.deepEqual(result.observedLevels, { without: 5.25, with: 10.25 });
  assert.equal(result.predictedChanges.failures, null);
  assert.equal(result.predictedChanges.deliveries, result.predicted);
  assert.equal(result.observed.status, "estimated");
  const altered = structuredClone(frozen);
  altered.plan.study.increaseTo = 3;
  assert.throws(() => scorePolicy(altered, observations), /Mismatched/);
  assert.throws(() => scorePolicy(frozen, { ...observations, fingerprint: "other" }), /Mismatched/);
  assert.throws(() => scorePolicy(frozen, { ...observations, rows: observations.rows.slice(1) }), /outcome series/);
  assert.throws(() => scorePolicy(frozen, { ...observations, rows: [...observations.rows, observations.rows[0]] }), /outcome series/);
  assert.throws(() => freezePolicy(fit, { ...study, outcome: "failures" }), /training-only/);
  assert.throws(() => freezePolicy({ ...fit, partitions: { ...fit.partitions, intervention: "seen" } }, study), /training-only/);
  study.units[0].values.push(8);
  assert.throws(() => freezePolicy(fit, study), /pre-period/);
  assert.equal(frozen.plan.study.units[0].values.length, 7);
});

test("a stricter PR gate preserves prior votes, rejects self-approval and includes unmerged PRs", () => {
  const row = (at, type, id, actor = null) => ({ at, type, actor, objects: [{ kind: "issue", id }] });
  const events = [row(161, "finish", "a"), row(162, "finish", "b"), row(164, "approve", "a", "peer-1"),
    row(167, "approve", "b", "peer-1"), row(168, "approve", "a", "peer-2"), row(192, "complete", "a", "author")];
  const change = { requireReviews: 2 };
  assert.deepEqual(reviewCounts({ events }, change), { required: 2, merges: 1, daily: [0, 1, 0, 0, 0, 0, 0],
    approvals: 1, waiting: 1 });
  assert.throws(() => reviewCounts({ events }, { requireReviews: 3 }), /non-author/);
  assert.throws(() => reviewCounts({ events: [...events, row(193, "approve", "b", "peer-1")] }, change), /duplicate/);
  assert.throws(() => reviewCounts({ events: [...events.slice(0, -1), row(192, "complete", "a", "peer-2")] }, change), /non-author/);
});

test("three approvals block a local three-person team but not a shared roster", async () => {
  const run = staff => reviewWorkload({ base: 5, staff, service: 3, shift: 8, automate: false }, 123456);
  const local = run("local"), shared = run("pair");
  assert.equal(local.demand, shared.demand);
  assert.ok(local.arms[1].merges > 0);
  assert.equal(local.arms[2].merges, 0);
  assert.ok(local.arms[2].waiting > local.arms[1].waiting);
  assert.ok(shared.arms[2].merges > 0);
  assert.throws(() => scoreReviews({ plan: { version: 1 }, fingerprint: "wrong" }), /incompatible/);
  await assert.rejects(interveneCLI(["reviews", "--aggregate", "--out", "invalid.json"]), /--score/);
});

test("weekly rollout changes owned capacity only after two continuous weeks and scores the third", () => {
  const config = { base: 1, borrowed: 0, service: 4, automate: false };
  const seed = 90210;
  const pair = rolloutPair(config, seed);
  function deliveries(point) {
    const log = observe(simulate(point, seed, 504), recipe.calibration.lens, seed);
    assert.ok("events" in log);
    return [0, 168, 336].map(from => log.events.filter(e =>
      e.type === "complete" && e.at >= from && e.at < from + 168).length);
  }
  assert.deepEqual([...pair.before, pair.without], deliveries(config));
  assert.deepEqual([...pair.before, pair.with], deliveries({ ...config, changeAt: 336, increaseTo: 5 }));
});

test("weekly losses pair on rollout blocks, retain stalls and never substitute an unavailable fit", async () => {
  const row = (without, treated) => ({ without, with: treated });
  const observed = [row(0, 0), row(2, 4)];
  const result = compareWeeklyEffects({ one: [row(1, 1)], two: observed }, observed, 7);
  assert.equal(result.methods["one"].crps, 1);
  assert.equal(result.methods["two"].crps, .5);
  assert.equal(result.methods["two"].brier, .25);
  assert.equal(result.methods["two"].bothZero, 1);
  assert.deepEqual(result.comparisons["one-two"], { reduction: .5, interval95: [-.5, 1.5] });
  assert.deepEqual(result.comparisons["two-twoUpkeep"], { status: "unsupported" });
  assert.throws(() => scoreForecasts({ plan: { version: 1 }, fingerprint: "changed" }, "test"), /incompatible/);
  await assert.rejects(calibrateCLI(["weekly-rollout", "--aggregate"]), /--score/);
  await assert.rejects(calibrateCLI(["weekly-rollout", "--score", "frozen.json", "--out", "./frozen.json"]), /--score/);
  await assert.rejects(calibrateCLI(["calibrated-enterprise", "--score", "frozen.json"]), /requires weekly-rollout/);
});

test("The Calibrated Enterprise recovers service but retains alternatives and separates held-out evidence", async () => {
  const data = reference();
  assert.ok(data.calibration.every(log => log.end === 168 && log.events.every(e => e.at < 168 && e.team !== "team-mobile")));
  assert.ok(data.intervention.units.every(u => u.values.length === 8 && (u.exposure == null || u.exposure === 7)));
  const result = await calibrateEnterprise(data, { synthetic: true, revision: "test" });
  assert.ok("recovery" in result);
  assert.equal(result.status, "complete");
  assert.ok(result.recovery.service.posteriorMass > .9);
  assert.ok(result.equivalence.length);
  for (const pair of result.equivalence) {
    assert.equal(pair.a.base + pair.a.borrowed, pair.b.base + pair.b.borrowed);
    assert.notEqual(pair.a.borrowed, pair.b.borrowed);
    assert.equal(pair.availableHourDifference, 24 * (pair.a.borrowed - pair.b.borrowed));
    assert.equal(pair.deliveryDifferences.length, pair.panel.length);
    const after = config => simulate({ ...config, increaseTo: 5 }, pair.panel[0], 192)
      .events.filter(e => e.at >= 168 && e.type === "complete").length;
    assert.equal(pair.deliveryDifferences[0], after(pair.a) - after(pair.b));
  }
  assert.ok(result.ablation.netUpkeepError < 0);
  assert.ok(result.inventory.mechanisms.some(m => m.transition.includes("maintain")));
  assert.doesNotMatch(JSON.stringify(result.inventory), /intervention|withheld|team-mobile/);
  assert.ok("rows" in result.validation);
  assert.equal(result.validation.rows.length, 44);
  assert.equal(result.validation.rows.filter(row => row.role === "future" && row.origin >= 168 && row.stop <= 192).length, 16);
  assert.equal(result.intervention.observed.exposureAt, 168);
  assert.ok(result.intervention.observed.diagnostics.every(d => d.prePeriods === 7 && d.preRms === 0));
  assert.ok(result.policy.history.length > 1);
  const report = aggregate(result);
  assert.equal(report.trainingHours, 168);
  assert.doesNotMatch(JSON.stringify(report), /platform-0|upkeep-api|team-mobile|"events"|"particles"/);
  assert.ok(report.process.transitions.some(e => e.status === "impossible"));
  const forecast = forecastInput(result);
  const draw = forecastDesign(forecast).generator.block(0)[0];
  assert.equal(draw.model.config.service, 2);
  const worker = await studyEvaluator(forecast, run);
  const trajectory = await worker({ config: draw.model.config, seeds: draw.seeds, steps: forecast.horizons.at(-1) });
  assert.equal(trajectory.length, 192);
  assert.ok(trajectory.at(-1).completed > trajectory[167].completed);
  assert.ok(historicalBenchmark().validation.every(row => row.pairedChange95[0] <= 0 && row.pairedChange95[1] >= 0));
});
