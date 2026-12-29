import assert from "node:assert/strict";
import test from "node:test";
import { forecastDesign } from "../public/forecast/design.js";
import { studyEvaluator } from "../public/forecast/study.js";
import { run } from "../scripts/study.mjs";
import { classifier, joint, survival, temporal } from "../scripts/empirical/discrepancies.mjs";
import { aggregate, calibrateEnterprise, forecastInput, historicalBenchmark, reference } from "../scripts/empirical/enterprise.mjs";
import { simulator } from "../scripts/empirical/enterprise-model.mjs";
import { partitions } from "../scripts/empirical/enterprise-validation.mjs";
import { abc, historyMatch, objectives, parameterSpace, propose, shard, simulationCalibration } from "../scripts/empirical/inference.mjs";
import { compareEffects, estimate } from "../scripts/empirical/interventions.mjs";
import { conformance, demand, fingerprint, mine, observe, replay } from "../scripts/empirical/telemetry.mjs";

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

test("conditional intake carries open work once and does not inject observed outcomes or generate new tasks", () => {
  const boundary = { mode: "conditional", exogenous: ["arrive"], endogenous: ["work", "ci", "approve", "complete"], origin: 4 };
  const log = observe(raw, lens, 7);
  const model = simulator({ boundary, lens, observables: { throughput: {} } }, log);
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
  assert.ok(simulationCalibration(spec, evaluate, 3).every(row => row.ranks.service >= 0 && row.ranks.service <= 12));
});

test("immutable partitions fail closed on reused data, pre-period overlap and protected populations", () => {
  const input = { version: 1, calibration: [raw] };
  const plan = partitions(input);
  assert.ok(Object.isFrozen(plan.training));
  assert.throws(() => partitions(input, plan.training), /Repeated/);
  assert.throws(() => partitions({ ...input, calibration: [{ ...raw, events: raw.events.toReversed() }] }, plan.training), /Repeated/);
  for (const role of ["team", "future", "repository", "regime", "enterprise"])
    assert.throws(() => partitions({ ...input, holdouts: [{ role, log: raw }] }), /Overlapping/);
});

test("aggregate-only studies distinguish empty support, rejected designs and budget exhaustion", async () => {
  const design = { ...spec, version: 1, lens, parameters: { service: spec.parameters.service },
    boundary: { mode: "generative", exogenous: ["arrive"], endogenous: ["work", "ci", "approve", "complete"] } };
  const input = execution => ({ version: 1, design, calibration: [{ version: 1, source: "private", coverage: ["finish"],
    start: 0, end: 24, lens, fingerprint: { execution } }] });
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

test("The Calibrated Enterprise recovers service but retains alternatives and separates held-out evidence", async () => {
  const result = await calibrateEnterprise(reference(), { synthetic: true, revision: "test" });
  assert.ok("recovery" in result);
  assert.equal(result.status, "complete");
  assert.ok(result.recovery.service.posteriorMass > .9);
  assert.ok(result.equivalence.some(w => w.availableHourDifference !== 0 && w.deliveryDifferences.some(Boolean)));
  assert.ok(result.ablation.netUpkeepError < 0);
  assert.ok(result.inventory.mechanisms.some(m => m.transition.includes("maintain")));
  assert.doesNotMatch(JSON.stringify(result.inventory), /intervention|withheld|team-mobile/);
  assert.ok("rows" in result.validation);
  assert.equal(result.validation.rows.length, 20);
  assert.ok(result.intervention.observed.interval[0] <= 0 && result.intervention.observed.interval[1] >= 0);
  assert.ok(result.policy.history.length > 1);
  const report = aggregate(result);
  assert.doesNotMatch(JSON.stringify(report), /platform-0|upkeep-api|team-mobile|"events"|"particles"/);
  assert.ok(report.process.transitions.some(e => e.status === "impossible"));
  const forecast = forecastInput(result);
  const draw = forecastDesign(forecast).generator.block(0)[0];
  assert.equal(draw.model.config.service, 2);
  const worker = await studyEvaluator(forecast, run);
  const trajectory = await worker({ config: draw.model.config, seeds: draw.seeds, steps: 48 });
  assert.equal(trajectory.length, 48);
  assert.ok(trajectory.at(-1).completed > 0);
  assert.ok(historicalBenchmark().validation.every(row => row.pairedChange95[0] <= 0 && row.pairedChange95[1] >= 0));
});
