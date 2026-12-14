import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { index, QUANTUM } from "../src/engine/playbooks/decision.js";
import { infer } from "../src/engine/playbooks/inference.js";
import { createAnalytics } from "../src/engine/ui/analytics.js";
import { validate } from "../src/engine/ui/manifest.js";
import { policyDashboards } from "../src/engine/ui/policy.js";
import { template, validateDesign } from "../scripts/policy/design.mjs";
import { acquire, counterfactual, scenario, simulate } from "../scripts/policy/simulator.mjs";
import { coverage, decisions, digest, partition, splitDataset, validateDataset } from "../scripts/policy/data.mjs";
import { bootstrap, describe, distance, holm, paired, planSamples, spearman } from "../scripts/policy/statistics.mjs";
import { calibration, evaluate, loggedValue, predict, rankingMetrics } from "../scripts/policy/metrics.mjs";
import { baselinePolicies, crossValidate, firstFit, search } from "../scripts/policy/selection.mjs";
import { train } from "../scripts/policy/train.mjs";
import { distributions, drift, monitor, shadowStudy, targetConditions } from "../scripts/policy/monitor.mjs";
import { replayLog, scoreTrajectories, trajectories } from "../scripts/policy/studies.mjs";
import { equivalence } from "../scripts/policy/benchmark.mjs";
import { registry, transition } from "../scripts/policy/registry.mjs";
import { deploy, reproduce, run } from "../scripts/policy/lifecycle.mjs";
import { dashboardReport } from "../scripts/policy/dashboard.mjs";
import { cli } from "../scripts/policy.mjs";

function pilot(prefix = "policy-test") {
  const d = template(prefix);
  d.seeds.data.length = 6;
  d.seeds.simulation.length = 2;
  d.populations = [6];
  d.workloads = ["standard"];
  d.simulation.horizons = [2, 6];
  d.training.epochs = 3;
  d.training.configurations = 2;
  return d;
}

const design = validateDesign(pilot());
const data = acquire(design, { engine: digest("test"), experiment: digest(design) });
const split = splitDataset(data, design.split), sets = partition(data, split);
const training = decisions(sets.training), validation = decisions(sets.validation);

test("quality distinguishes censored observations from invalid, leaked or conflicting labels", () => {
  const initial = digest(data), quality = validateDataset(data, design);
  assert.equal(quality.valid, true);
  assert.ok(quality.unresolved && quality.warnings.some(w => w.code === "delayed-outcomes"));
  assert.equal(digest(data), initial);
  function corrupt(change, code) {
    const copy = structuredClone(data), rows = copy.runs[0].decisions;
    change(rows[0], rows, copy);
    const report = validateDataset(copy, design);
    assert.equal(report.valid, false);
    assert.ok(report.errors.some(e => e.code === code), JSON.stringify(report.errors.slice(0, 3)));
  }
  corrupt(d => d.offers[0].observedAt++, "temporal-leakage");
  corrupt(d => d.offers[0].features[index.skill] = NaN, "feature-vector");
  corrupt(d => d.offers[0].features[index.available] = null, "feature-vector");
  corrupt(d => d.offers[0].features[index.riskAversion] = 11, "feature-vector");
  corrupt(d => d.offers[0].features[0] = 1 - d.offers[0].features[0], "action-encoding");
  corrupt(d => d.offers.push(d.offers[0]), "duplicate-offer");
  corrupt((d, rows) => rows.push({ ...d, selected: d.selected + 1 }), "conflicting-label");
  corrupt((_d, rows) => rows.pop(), "incomplete-trajectory");
  corrupt(d => d.probabilities.fill(0), "propensities");
  corrupt(d => d.outcome = { decision: "wrong" }, "outcome-attribution");
  corrupt(d => d.offers[0].features[index.base]++, "changed-decision-cut");
  corrupt((_d, _rows, copy) => copy.schema.features[1].name = "eventualResult", "schema");
  corrupt((_d, _rows, copy) => copy.runs[0].seed = "unknown", "undeclared-scenario");
  assert.throws(() => loggedValue(training, "utility", () => 1), /exploration support/);
});

test("grouping joins transitive branches, isolates OOD and oversampling, and freezes the independent set", () => {
  const runs = Array.from({ length: 15 }, (_, i) => ({ id: String(i), ordinal: i, group: String(i), seed: `s${i}`,
    family: i % 2 ? "maintenance" : "lean", population: i, decisions: [{ personality: i % 2 ? "focused" : "balanced" }],
    sampling: { source: i === 14 ? "ood" : i === 13 ? "targeted" : "natural", weight: 1 } }));
  runs[1].seed = runs[0].seed;
  Object.assign(runs[2], { parent: "1" });
  const input = { runs }, grouped = splitDataset(input, { method: "kfold", folds: 3 });
  assert.ok(Object.isFrozen(grouped.folds[0].training));
  assert.deepEqual(grouped.ood, ["14"]);
  assert.deepEqual(grouped, splitDataset(input, { method: "kfold", folds: 3 }));
  for (let i = 0; i < 3; i++) {
    const parts = partition(input, grouped, i);
    assert.ok(parts.training.some(r => r.id === "13"));
    assert.ok(Object.values(parts).some(part => ["0", "1", "2"].every(id => part.some(r => r.id === id))));
    assert.deepEqual(parts.test.map(r => r.id).sort(), [...grouped.test].sort());
  }
  const changed = structuredClone(grouped);
  changed.folds[0].training.push(changed.test[0]);
  assert.throws(() => partition(input, changed), /leakage/);
  assert.throws(() => partition({ runs: runs.slice(1) }, grouped), /Stale/);
  const natural = { runs: runs.slice(0, 13) };
  for (const method of ["chronological", "forward"]) {
    const plan = splitDataset(natural, { method, folds: 3 });
    plan.folds.forEach((_, i) => {
      const parts = partition(natural, plan, i);
      assert.ok(parts.training.at(-1).ordinal < parts.validation[0].ordinal);
      assert.ok(parts.validation.at(-1).ordinal < parts.test[0].ordinal);
    });
  }
  for (const [method, holdout] of [["personality", "focused"], ["family", "maintenance"], ["population", [4, 8]]]) {
    const parts = partition(natural, splitDataset(natural, { method, holdout }));
    assert.ok(parts.training.every(r => method === "population" ? r.population < 4 || r.population > 8 : r.population % 2 === 0));
  }
});

test("coverage finds gaps between well represented marginals and proposes targeted runs", () => {
  const run = structuredClone(sets.training[0]);
  run.decisions.forEach((row, i) => {
    row.available = i % 2 ? 140 : 10;
    row.offers[row.selected].features[index.principal] = i % 2 ? 100 : 0;
  });
  const report = coverage([run]), gap = report.gaps.find(g => g.axis === "debt+payroll" && g.value === "high|low");
  assert.ok(report.matrix.payroll.low.count > 2 && report.matrix.debt.high.count > 2);
  assert.equal(gap.count, 0);
  assert.deepEqual(targetConditions(gap), { debt: true, coins: 10 });
});

test("statistics use independent seed blocks, handle ties and missing exposure and control comparisons", () => {
  const summary = describe([1, 3, null, 5, 7]);
  assert.equal(summary.median, 4);
  assert.equal(summary.iqr, 3);
  assert.equal(summary.missingRate, .2);
  assert.equal(spearman([1, 1, 2], [3, 3, 1]), -1);
  assert.equal(spearman([1, 1], [3, 1]), null);
  assert.deepEqual(bootstrap([4, 4, 4], "a"), [4, 4]);
  assert.deepEqual(holm([.04, .01, .03]), [.06, .03, .06]);
  const dist = distance([0, 1], [1, 2]);
  assert.ok("ks" in dist && dist.ks === .5 && dist.wasserstein === 1);
  const baseline = ["a", "b", "c"].flatMap(seed => ["x", "y"].map(family => ({ seed, family, metrics: { paid: 3 } })));
  const candidate = baseline.map(r => ({ ...r, metrics: { paid: 2 } }));
  const comparison = paired(baseline, candidate, "paid", { direction: "min", minimum: 1 });
  assert.equal(comparison.n, 3);
  assert.equal(comparison.families, 2);
  assert.equal(comparison.p, .25);
  assert.equal(comparison.practical, true);
  assert.equal(paired(baseline, candidate, "missing").interval, null);
  assert.throws(() => paired(baseline, candidate.map(r => ({ ...r, schedule: "other" })), "paid"), /Mismatched/);
  assert.throws(() => paired(baseline, candidate.reverse(), "paid"), /Mismatched/);
  assert.ok(planSamples(2, .5, 2).required > planSamples(1, .5, 2).required);
  assert.equal(calibration([{ probability: .75, actual: 1 }]).brier, .0625);
  assert.throws(() => calibration([{ adjustment: .75, actual: 1 }]), /probabilities/);
  const reversed = rankingMetrics([3, 2, 1], [1, 2, 3], [2, 1, 0]);
  assert.equal(reversed.kendall, -1);
  assert.equal(reversed.regret, 2);
});

test("selection uses only development groups, restores a reproducible checkpoint and reports every attempt", () => {
  const fit = train(training, validation, { epochs: 8, learningRate: .2, patience: 2 }, "fit");
  assert.equal(fit.bestLoss, Math.min(...fit.history.map(h => h.validationLoss)));
  assert.deepEqual(fit.model, train(training, validation, { ...fit.config, epochs: fit.bestEpoch }, "fit").model);
  assert.throws(() => train(training, training, {}, "fit"), /leakage/);
  const shifted = structuredClone(validation);
  for (const row of shifted) for (const o of row.offers) o.features[index.skill] = 100;
  assert.deepEqual(train(training, shifted, { epochs: 1 }, "fit").model.transform, fit.model.transform);
  for (const method of ["grid", "random", "halving"]) {
    const config = structuredClone(design);
    config.training.search = method;
    const first = search(training, validation, config);
    assert.equal(first.cost.fits, method === "halving" ? 6 : 4);
    assert.equal(first.winner.best.score, evaluate(validation, first.winner.best.checkpoint.model).alternatives.top1);
    assert.ok(first.cost.steps > first.winner.best.steps);
  }
  const nested = crossValidate([...sets.training, ...sets.validation], design, true);
  assert.ok(nested.outer.every(f => f.heldOut.every(id => !split.test.includes(id))));
  assert.equal(nested.scores.count, 2);
});

test("an unusable first loss is recorded, not substituted for a successful fit or repeated in selection", () => {
  const d = pilot(), timings = [];
  d.training.search = "halving";
  d.training.grid = { learningRate: [.01], loss: ["mse", "choice"] };
  const unranked = training.map(row => ({ ...row, reference: null }));
  const initial = firstFit(unranked, validation, d, timings);
  assert.ok(initial.passed && "history" in initial);
  assert.equal(initial.history.length, 1);
  const selection = search(unranked, validation, d, timings, initial);
  assert.equal(selection.winner.config.loss, "choice");
  assert.equal(selection.attempts.filter(a => a.error === "No usable mse labels").length, 2);
  assert.equal(selection.cost.epochs, timings.length);
  assert.equal(selection.cost.steps, timings.reduce((sum, t) => sum + t.steps, 0));
});

test("shadow, event-sourced counterfactual forks, authority bounds and applied-adjustment replay use actual offers", () => {
  const input = scenario("branch", "standard", 6, 0), horizons = [2, 6];
  const model = train(training, validation, { epochs: 2 }, "model").model;
  const ordinary = simulate(input, { horizons }), shadow = simulate(input, { horizons, policy: model, shadow: true });
  assert.equal(ordinary.state, shadow.state);
  assert.ok(shadow.run.decisions.every(d => d.shadow && d.baselineRanking[0] === d.selected));
  const active = simulate(input, { policy: model, authority: .1, horizons });
  assert.ok(active.run.decisions.every(d => d.applied.every(a => Math.abs(a) <= .1 * model.maximum * QUANTUM)));
  assert.equal(simulate(input, { horizons, replay: replayLog(active.run) }).state, active.state);
  const wrong = replayLog(active.run);
  wrong[0].cut = "different";
  assert.throws(() => simulate(input, { horizons, replay: wrong }), /replay diverged/);
  const branch = counterfactual(input, { horizons });
  assert.notDeepEqual(branch.immediate[0].offer, branch.immediate[1].offer);
  assert.equal(branch.effects.length, 2);
  assert.deepEqual(branch.violations, []);
  assert.throws(() => counterfactual(input, { horizons, cohort: { roles: ["pm"] } }), /No branchable decision/);
  const masked = predict(model, training[0], 1, { owners: ["not-in-town"] });
  assert.ok(masked.applied.every(n => n === 0));
  const d = training.find(row => row.offers.length > 1);
  const restricted = predict("random", { ...d, offers: d.offers.with(1, { ...d.offers[1], repository: `${d.town}-1` }) },
    1, { repositories: ["neighbor-1"] });
  assert.equal(restricted.selected, 1);
  assert.equal(restricted.probabilities[1], 1);
  const invalid = structuredClone(model);
  invalid.weights[0] = NaN;
  const failed = simulate(input, { policy: invalid, horizons });
  assert.ok(failed.quarantined && failed.violations.length);
  assert.equal(failed.state, ordinary.state);
  assert.ok(Number.isFinite(infer(model, training[0].offers[0].features)));
  assert.equal(ordinary.metrics.exposure, 0);
  assert.equal(ordinary.metrics.escapesPer100, null);
  const empty = simulate(scenario("empty", "empty", 0, 0), { horizons, policy: model });
  assert.equal(empty.metrics.escapesPer100, null);
  assert.equal(empty.run.decisions.length, 0);
});

test("GPU outputs near a rounding boundary fall back to float64; raw disagreement stays visible", () => {
  const group = [{ numerator: 0, expectedMinutes100: 10000 }, { numerator: -1, expectedMinutes100: 10000 }];
  const edge = .5 / QUANTUM, model = { authority: 1, maximum: 1 }, far = Array.from({ length: 18 }, (_, i) => (i + .25) / QUANTUM);
  const test = { offers: [{ group, start: 0, source: "boundary" }], mined: 20 };
  const guarded = equivalence(model, test, [0, edge - 1e-9, ...far], [0, edge + 1e-9, ...far], design.thresholds);
  assert.equal(guarded.raw.arbitrationRate, 1);
  assert.equal(guarded.raw.bySource.boundary.arbitrationChanges, 1);
  assert.equal(guarded.arbitrationRate, 0);
  assert.equal(guarded.fallbacks, 1);
  assert.equal(guarded.fallbackRate, .05);
  assert.ok(guarded.passed);
  // Errors beyond the declared band are neither caught by the guard nor tolerated.
  const wide = 2 * design.thresholds.absoluteError;
  const unguarded = equivalence(model, test, [0, edge - wide, ...far], [0, edge + wide, ...far], design.thresholds);
  assert.equal(unguarded.fallbacks, 0);
  assert.deepEqual(unguarded.failures, ["absolute error", "quantization disagreement", "ranking disagreement", "arbitration disagreement"]);
  const busy = equivalence(model, { ...test, mined: 2 }, [0, edge - 1e-9, ...far], [0, edge + 1e-9, ...far], design.thresholds);
  assert.deepEqual(busy.failures, ["CPU fallback frequency"]);
});

test("drift needs repeated, sufficiently sampled, unexpected shifts; shadow cannot claim downstream effects", () => {
  const reference = { selected: ["code", "review", "review"] };
  const shifted = { series: { selected: ["delegate", "delegate", "delegate"] }, intervention: "none" };
  const report = drift(reference, [shifted, { ...shifted, intervention: "redirect" }, shifted, shifted, shifted],
    { ...design.thresholds.drift, minimum: 3 });
  assert.deepEqual(report.alerts.map(a => a.window), [3]);
  assert.ok(report.results[1].changes.selected.interventionAssociated);
  const candidate = train(training, validation, { epochs: 1 }, "shadow").model;
  const shadow = shadowStudy(design, candidate, reference);
  assert.ok(shadow.runs.every(r => r.baseline === r.state));
  assert.equal(shadow.authority, 0);
  assert.equal(Object.hasOwn(shadow, "merges"), false);
  assert.ok(!("settlement" in distributions(validation, candidate, .1)));
  const scoped = { ...design, cohort: { owners: ["slot-0"] } };
  const policies = baselinePolicies(training, validation, design, null);
  const { reference: ref } = trajectories(scoped, policies, candidate, .1);
  const observed = scoped.seeds.simulation.flatMap((seed, i) => simulate(scenario(seed, "standard", 6, i), {
    policy: candidate, cohort: scoped.cohort, authority: .1, horizons: scoped.simulation.horizons,
  }).run.decisions.filter(d => d.slot === 0));
  assert.ok(observed.length);
  assert.deepEqual(ref.selected, observed.map(d => d.action));
  assert.deepEqual(ref.settlement, observed.map(d => d.outcome?.status ?? "unresolved"));
  const first = monitor(scoped, candidate, .1, ref, "utility", [], null, true);
  const continued = monitor(scoped, candidate, .1, ref, "utility", [], first);
  assert.equal(first.complete, false);
  assert.equal(continued.complete, true);
  assert.deepEqual(continued, monitor(scoped, candidate, .1, ref, "utility"));
  assert.throws(() => drift({ selected: [] }, [], design.thresholds.drift, first), /reference/);
});

test("qualification needs practical paired benefits over simpler policies and complete guardrail exposure", () => {
  const d = pilot(), rows = Array.from({ length: 12 }, (_, i) => ({ seed: `seed-${i}`, family: "standard", violations: [],
    metrics: { cappedHours: 10, diversity: 1, concentration: .1, escapesPer100: 0, merges: 5 } }));
  const arms = Object.fromEntries(d.baselines.map(name => [name, rows]));
  const candidate = rows.map(r => ({ ...r, metrics: { ...r.metrics, merges: 50 } }));
  assert.equal(scoreTrajectories({ ...arms, candidate }, d).passed, false);
  for (const row of candidate) row.metrics.cappedHours = 8;
  assert.equal(scoreTrajectories({ ...arms, candidate }, d).passed, true);
  assert.equal(scoreTrajectories({ ...arms, candidate, linear: candidate }, d).passed, false);
  candidate[0].metrics.escapesPer100 = null;
  assert.equal(scoreTrajectories({ ...arms, candidate }, d).passed, false);
  assert.throws(() => validateDesign({ ...d, primary: [{ ...d.primary[0], metric: "merges" }] }), /non-productivity/);
  assert.throws(() => validateDesign({ ...d, seeds: { ...d.seeds, simulation: d.seeds.data } }), /seed reuse/);
  assert.throws(() => validateDesign({ ...d, kind: "confirmatory", prior: digest("prior") }), /underpowered/);
  assert.throws(() => transition("Trained", "qualify", true, "confirmatory"), /Cannot/);
  assert.equal(transition("Numerical qualification passed", "qualify", true, "exploratory"), "Rejected");
  const rejected = transition("Simulation passed", "stress-test", false, "confirmatory");
  assert.equal(transition(rejected, "activate", true, "confirmatory"), "Rejected");
  assert.equal(transition("Active", "drift", false, "confirmatory"), "Quarantined");
  const events = ["validate", "train", "tune", "evaluate", "simulate", "stress-test", "benchmark", "qualify", "shadow", "activate"];
  const advance = (state, op) => transition(state, op, true, "confirmatory");
  const active = events.reduce(advance, "Draft");
  assert.equal(active, "Active");
  assert.equal(transition(active, "retrain", false, "confirmatory"), active);
  assert.equal(advance(advance(active, "deprecate"), "retire"), "Retired");
  for (const op of events) {
    const attempt = events.reduce((state, step) => transition(state, step, step !== op, "confirmatory"), "Draft");
    assert.ok(["Rejected", "Quarantined"].includes(attempt), op);
  }
});

test("the local registry seals selection before test, reproduces immutable evidence, and refuses checkpoint deployment", async t => {
  const root = mkdtempSync(join(tmpdir(), "policy-registry-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, "experiment.json");
  writeFileSync(file, JSON.stringify(design));
  const command = (...words) => cli([...words, "--registry", root, "--json"]);
  const registration = await command("experiment", "create", file);
  const store = registry(root), study = store.open(registration.experiment);
  assert.equal(store.create(design).id, study.id);
  assert.throws(() => store.create({ ...design, behavior: "Changed after registration" }), /Reserved seed/);
  assert.throws(() => study.record("validate", { version: 1, passed: true }), /evidence/);
  assert.equal(store.open(study.id).state, "Draft");
  await run(store, study, "train");
  assert.equal(study.state, "Trained");
  const exposed = await command("dataset", "acquire", study.id, "--full");
  assert.equal(exposed.partition, "training");
  assert.deepEqual(exposed.runs.map(r => r.id).sort(), [...study.load("split").folds[0].training].sort());
  assert.equal(study.load("validate").profile.decisions, decisions(exposed.runs).length);
  assert.throws(() => deploy(store, study.id), /qualified/);
  await assert.rejects(run(store, study, "activate", { authority: 1 }), /requires a qualified/);
  await run(store, study, "evaluate");
  assert.equal(study.load("evaluate").selection, study.last("tune").artifact);
  assert.ok(study.load("evaluate").unseen.share === 1);
  const before = study.entries.length;
  await run(store, study, "evaluate");
  assert.equal(study.entries.length, before);
  const verification = await reproduce(store, store.open(study.id));
  assert.ok(verification.matched.some(m => m.phase === "V8"));
  const report = dashboardReport(store, study);
  assert.ok(report.artifacts.model.markdown.includes(study.model));
  const worker = createAnalytics(), dashboards = validate(policyDashboards(), new Set()).dashboards;
  worker.dispatch({ op: "loadPolicyReport", report });
  worker.dispatch({ op: "replaceExtension", extension: "policy.lab", dashboards });
  worker.dispatch({ op: "state", simulation: "demo", revision: 1, time: 0, tables: {} });
  const snapshot = worker.dispatch({ op: "dashboardSnapshot", dashboard: "policy.lab:learning" });
  assert.deepEqual(snapshot["panelsById"].trend.series.map(s => s.label), ["Training", "Validation"]);
  assert.equal(worker.dispatch({ op: "policyReport", ref: "model" })["artifact"].revision, study.model);
  assert.throws(() => worker.dispatch({ op: "loadPolicyReport", report: { ...report, artifacts: { ...report.artifacts,
    model: { ...report.artifacts.model, weights: [1, 2] } } } }), /model card/);
  assert.throws(() => worker.dispatch({ op: "policyReport", ref: "weights" }), /Unknown policy artifact/);
  const artifact = study.last("tune").artifact, changed = structuredClone(store.get(artifact));
  changed.winner.best.checkpoint.model.transform.center[0]++;
  writeFileSync(join(root, "objects", `${artifact}.json`), JSON.stringify(changed));
  assert.throws(() => store.open(study.id), /hash mismatch/);
});
