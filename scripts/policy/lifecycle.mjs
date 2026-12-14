import { validateModel } from "../../src/engine/playbooks/inference.js";
import { schema } from "../../src/engine/playbooks/decision.js";
import { analyze, coverage, decisions, digest, partition, splitDataset, validateDataset } from "./data.mjs";
import { phases, samplePlan, validateDesign } from "./design.mjs";
import { revision } from "./registry.mjs";
import { acquire, acquisitionInputs, counterfactual, scenario } from "./simulator.mjs";
import { evaluate } from "./metrics.mjs";
import { ablate, baselinePolicies, crossValidate, firstFit, learningCurve, search, selectionScore } from "./selection.mjs";
import { generalization, replayStudy, stress, trajectories } from "./studies.mjs";
import { benchmark } from "./benchmark.mjs";
import { distributions, mine, monitor, shadowStudy } from "./monitor.mjs";
import { datasetCard, modelCard } from "./cards.mjs";

const requires = {
  acquire: "design", validate: "acquire", analyze: "validate", split: "analyze", coverage: "split", baselines: "coverage",
  train: "baselines", tune: "train", evaluate: "tune", simulate: "evaluate", "stress-test": "simulate", benchmark: "stress-test",
  qualify: "benchmark", shadow: "qualify", "cross-validate": "split", nested: "split", "learning-curve": "tune",
  counterfactual: "tune", ablate: "tune", mine: "tune", retrain: "mine", "dataset-card": "coverage", "model-card": "train",
};

function current(study) {
  const source = revision();
  if (source.engine !== study.engine.engine || source.node !== study.engine.node) throw new Error("Engine or Node revision changed; register a fresh experiment");
}

function selected(study) {
  const winner = study.load("tune").winner;
  if (!winner) throw new Error("No eligible validation checkpoint");
  validateModel(winner.best.checkpoint.model);
  if (digest(winner.best.checkpoint.model) !== study.model) throw new Error("Revision is not the selected model");
  return winner.best.checkpoint;
}

function production(store, study) {
  if (!study.design.production) return null;
  const prior = store.open(study.design.production);
  if (!["Qualified", "Shadow", "Active"].includes(prior.state) && !(study.reproducing && prior.last("qualify")?.state === "Qualified"))
    throw new Error("Production baseline is no longer qualified");
  if (digest(prior.load("acquire").schema) !== digest(schema)) throw new Error("Incompatible production feature schema");
  return selected(prior).model;
}

function qualify(study) {
  const design = study.design, failures = [], evidence = {}, details = {};
  for (const phase of phases.slice(0, 12)) {
    const entry = study.last(phase);
    if (!entry) { failures.push(phase); continue; }
    evidence[phase] = entry.artifact;
    const value = study.load(phase);
    if (value.passed === false || entry.model && entry.model !== study.model) {
      failures.push(phase);
      details[phase] = value.failures ?? value.errors ?? value.violations ?? [value.failure ?? "Model revision mismatch"];
    }
  }
  if (design.kind !== "confirmatory") failures.push("Exploratory results cannot qualify a model");
  if (!study.model || !study.load("benchmark").replay?.passed) failures.push("No deterministic replay");
  if (study.load("evaluate").selection !== study.last("tune").artifact || study.load("tune").partition !== study.last("split").artifact ||
      study.load("split").dataset !== study.last("acquire").artifact) failures.push("Evidence does not match the frozen data, split and checkpoint");
  if (study.load("simulate").violations?.length || study.load("stress-test").violations?.length) failures.push("Mandatory runtime violation");
  return { version: 1, model: study.model, evidence, failures, details, passed: !failures.length, plan: samplePlan(design),
    rationale: design.behavior, population: design.cohort };
}

function plannedSplit(data, design) {
  return splitDataset(data, { ...design.split, seed: design.seeds.split });
}

function childDesign(study) {
  const input = structuredClone(study.design), mining = study.load("mine");
  if (mining.violations.length) throw new Error("Invalid targeted mining evidence");
  const prefix = digest([study.id, study.model, study.last("mine").artifact]).slice(0, 16);
  input.parent = { experiment: study.id, model: study.model, mining: study.last("mine").artifact };
  input.seeds = Object.fromEntries(Object.entries(input.seeds).map(([key, values]) =>
    [key, Array.isArray(values) ? values.map((_, i) => `${prefix}-${key}-${i}`) : `${prefix}-${key}`]));
  input.mining = mining.plans.map((p, i) => ({ seed: `${prefix}-target-${i}`, family: p.family, population: p.population, conditions: p.conditions }));
  return validateDesign(input);
}

function childResult(study, child) {
  const entry = child.last("tune") ?? child.last("train");
  const { passed, failures } = child.load(entry.operation);
  return { version: 1, prior: study.model, experiment: child.id, candidate: entry.model, state: entry.state,
    evidence: entry.artifact, passed, failures: failures ?? [], automaticActivation: false };
}

async function compute(store, study, operation, timings, { authority = null, single = false } = {}) {
  const d = study.design, { load, last } = study, version = 1, provenance = { experiment: study.id, engine: study.engine.engine };
  if (operation === "acquire") return acquire(d, provenance);
  if (operation === "qualify") return qualify(study);
  if (operation === "dataset-card") return datasetCard(study);
  if (operation === "model-card") return modelCard(study, study.model ? selected(study) : load("train"), study.state, !!study.model);
  if (["quarantine", "retire", "deprecate"].includes(operation)) return { version, operation, model: study.model };
  if (operation === "retrain") {
    const child = store.create(childDesign(study));
    const fit = await run(store, child, "train");
    if (fit.passed) await run(store, child, "tune");
    return childResult(study, child);
  }
  const data = load("acquire");
  if (operation === "validate") {
    const result = validateDataset(data, d, null, acquisitionInputs(d).map(input => input.meta));
    if (data.provenance.experiment !== study.id || data.provenance.engine !== study.engine.engine) throw new Error("Wrong data provenance");
    return { ...result, dataset: last("acquire").artifact, passed: result.valid };
  }
  if (!load("validate").passed) throw new Error("Invalid data: validation is mandatory");
  const split = last("split") ? load("split") : plannedSplit(data, d);
  const sets = partition(data, split);
  if (operation === "analyze") return analyze(sets.training);
  if (operation === "split") return plannedSplit(data, d);
  if (operation === "coverage") return coverage(sets.training, { population: d.populations, family: d.workloads,
    personality: ["balanced", "cautious", "focused"], payroll: ["low", "funded"], debt: ["low", "high"] });
  if (operation === "cross-validate" || operation === "nested")
    return crossValidate([...sets.training, ...sets.validation], d, operation === "nested", timings);
  const training = decisions(sets.training), validation = decisions(sets.validation);
  if (operation === "baselines") {
    const policies = baselinePolicies(training, validation, d, production(store, study), timings);
    const metrics = Object.fromEntries(Object.entries(policies).map(([key, policy]) => [key, evaluate(validation, policy, d.cohort)]));
    const failures = d.baselines.filter(name => !metrics[name]?.n).map(name => `${name}: no applicable validation decisions`);
    return { version, policies, metrics, failures, passed: !failures.length };
  }
  if (operation === "train") return firstFit(training, validation, d, timings);
  if (operation === "tune") {
    const result = search(training, validation, d, timings, load("train"));
    const best = result.winner?.best;
    const failures = [];
    if (!best) failures.push("No eligible checkpoint");
    else {
      if (result.winner.unstable) failures.push("Initialization seed variance exceeded its threshold");
      if (Math.min(result.winner.score, best.score) < d.thresholds.validationScore) failures.push("Validation score below threshold");
      if (best.checkpoint.alerts.includes("divergence")) failures.push("Divergent optimization");
    }
    return { ...result, passed: !failures.length, failures, objective: d.training.objective, partition: last("split").artifact };
  }
  const checkpoint = selected(study), { model } = checkpoint, policies = load("baselines").policies;
  if (operation === "learning-curve") return learningCurve(sets.training, sets.validation, d, checkpoint.config, timings);
  if (operation === "ablate") return ablate(training, validation, d, checkpoint, timings);
  if (operation === "mine") return mine(d, sets.training, validation, checkpoint, timings);
  if (operation === "counterfactual") {
    if (last("simulate") && load("simulate").branch) return load("simulate").branch;
    const family = d.workloads.find(f => d.cohort.towns?.includes(f)) ?? d.workloads[0];
    const input = scenario(d.seeds.counterfactual, family, d.populations[0], 0, d.conditions?.[family]);
    return counterfactual(input, { horizons: d.simulation.horizons, warmup: d.simulation.warmup,
      candidate: model, cohort: d.cohort, policy: production(store, study) ?? "utility" });
  }
  if (operation === "evaluate") {
    const test = decisions(sets.test), metrics = evaluate(test, model, d.cohort), score = selectionScore(metrics, d.training.objective);
    const unseen = generalization([...training, ...validation], test, model, d.cohort);
    const baselines = Object.fromEntries(Object.entries(policies).map(([key, policy]) => [key, evaluate(test, policy, d.cohort)]));
    const failures = [];
    if (score < d.thresholds.testScore) failures.push("Independent score below threshold");
    if (unseen.share !== 1) failures.push("NPC or repository identity overlap");
    return { version, model: study.model, selection: last("tune").artifact, independent: split.test, metrics, score, baselines, unseen,
      passed: !failures.length, failures };
  }
  if (operation === "simulate") {
    const paired = trajectories(d, policies, model, d.authority.at(-1), null, timings);
    const branch = last("counterfactual") ? load("counterfactual") : await compute(store, study, "counterfactual", []);
    if (branch.violations.length || !branch.effects.length) paired.failures.push("Invalid or incomplete counterfactual");
    return { ...paired, branch, passed: paired.passed && !paired.failures.length };
  }
  if (operation === "stress-test") return stress(d, model, timings);
  if (operation === "benchmark") {
    const result = await benchmark({ linear: policies.linear, tiny: policies.tiny, candidate: model }, validation, d, timings);
    const replay = replayStudy(d, load("simulate"));
    if (!replay.passed) result.failures.push("Candidate adjustment replay failed");
    return { ...result, replay, passed: result.passed && replay.passed };
  }
  if (operation === "shadow") {
    const reference = distributions(validation, model, 1, d.cohort);
    return shadowStudy(d, model, reference, production(store, study) ?? "utility", timings);
  }
  if (operation === "activate") {
    const result = authority === d.authority.at(-1) ? load("simulate") : trajectories(d, policies, model, authority, load("simulate"), timings);
    return { ...result, model: study.model, shadow: last("shadow").artifact, cohort: d.cohort };
  }
  if (operation === "drift") {
    const active = load("activate"), previous = last("drift")?.sequence > last("activate").sequence ? load("drift") : null;
    const report = monitor(d, model, active.authority, active.reference, production(store, study) ?? "utility", timings, previous, single);
    return { ...report, passed: !report.quarantined, deployment: last("activate").artifact };
  }
  throw new Error(`Unknown policy operation: ${operation}`);
}

function cards(study, op, result) {
  if (op === "train" && result.model) return [modelCard(study, result)];
  if (op === "tune") return result.attempts.filter(a => a.checkpoint).map(a => modelCard(study, a.checkpoint));
  if (op === "coverage") return [datasetCard(study)];
  return [];
}

export async function run(store, study, operation, options = {}) {
  current(study);
  async function execute(op) {
    const previous = study.last(op);
    if (op === "model-card" && study.last("train") && study.load("train").model) return compute(store, study, op, []);
    if (previous && op !== "activate" && !(op === "drift" && (previous.sequence < study.last("activate")?.sequence ||
        !study.load("drift").complete && study.state === "Active"))) {
      const result = study.load(op);
      if (result.failure) throw new Error(result.failure);
      return result;
    }
    if (!Object.hasOwn(requires, op) && !["activate", "drift", "retire", "quarantine", "deprecate", "design"].includes(op))
      throw new Error(`Unknown policy operation: ${op}`);
    if (op === "activate") {
      const levels = study.design.authority, i = study.entries.filter(e => e.operation === "activate").length;
      if (!["Shadow", "Active"].includes(study.state) || !study.load("qualify").passed || !study.load("shadow").passed)
        throw new Error("Activation requires a qualified revision and passed shadow deployment");
      const fresh = store.open(study.id);
      if (fresh.entries.length !== study.entries.length || !qualify(fresh).passed) throw new Error("Missing or stale qualification evidence");
      if (!Number.isFinite(options.authority) || options.authority !== levels[i + 1])
        throw new Error("Explicit next registered authority level required");
    }
    if (op === "drift" && (study.state !== "Active" || !qualify(study).passed || !study.load("qualify").passed ||
        !study.load("shadow").passed || !study.load("activate").passed)) throw new Error("Monitoring requires an active, qualified policy");
    if (op === "shadow" && study.state !== "Qualified") throw new Error("Shadow deployment requires explicit qualification");
    if (["Retired", "Deprecated", "Quarantined"].includes(study.state) && phases.includes(op) && op !== "retrain")
      throw new Error("Inactive revision: register a new candidate");
    if (requires[op]) await execute(requires[op]);
    if (op === "train" && !study.load("baselines").passed) throw new Error("Missing comparable baseline evidence");
    if (["tune", "model-card"].includes(op) && !study.load("train").model) throw new Error("No valid training checkpoint");
    if (op === "model-card") return compute(store, study, op, []);
    if (op === "evaluate" && (!study.model || study.design.kind === "confirmatory" && !study.load("tune").passed))
      throw new Error("Independent test requires frozen, eligible selection");
    const timings = [];
    let result;
    try {
      result = await compute(store, study, op, timings, options);
    } catch (error) {
      if (["activate", "shadow", "drift"].includes(op)) {
        study.record("quarantine", { version: 1, failedOperation: op, reason: error.message, model: study.model });
      } else if (phases.includes(op)) {
        study.record(op, { version: 1, passed: false, failure: error.message, nonFinite: /non-finite/i.test(error.message) }, timings);
      }
      throw error;
    }
    const value = study.record(op, result, timings, cards(study, op, result));
    if (["tune", "evaluate", "simulate", "stress-test", "benchmark", "qualify", "shadow", "activate", "drift",
      "retire", "quarantine", "deprecate"].includes(op) && study.model) {
      const card = modelCard(study, selected(study), study.state, true);
      study.record("model-card", card);
    }
    return value;
  }
  return execute(operation);
}

export async function reproduce(store, study) {
  current(study);
  const matched = [];
  for (const entry of study.entries.slice(1)) {
    if (["model-card", "dataset-card", "retire", "deprecate", "quarantine"].includes(entry.operation)) continue;
    const value = store.get(entry.artifact);
    const previous = study.entries.slice(0, entry.sequence);
    const last = op => previous.findLast(e => e.operation === op);
    const atPhase = { ...study, entries: previous, last, load: op => store.get(last(op).artifact), reproducing: true };
    let result;
    try {
      if (entry.operation === "retrain") {
        const design = childDesign(atPhase), child = store.open(value.experiment);
        if (digest(child.design) !== digest(design)) throw new Error("Retraining design changed");
        const selection = child.last("tune") ?? child.last("train");
        await reproduce(store, { ...child, entries: child.entries.slice(0, selection.sequence + 1) });
        result = childResult(atPhase, child);
      } else result = await compute(store, atPhase, entry.operation, [], value);
    } catch (error) {
      if (!value.failure || value.failure !== error.message) throw error;
      result = { version: 1, passed: false, failure: error.message, nonFinite: /non-finite/i.test(error.message) };
    }
    if (digest(result) !== entry.artifact) throw new Error(`Different result for ${entry.operation}: ${entry.artifact}`);
    matched.push({ phase: entry.phase, artifact: entry.artifact });
  }
  return { version: 1, experiment: study.id, revision: study.engine, matched, excluded: ["wall-clock telemetry"] };
}

export function compare(a, b) {
  const summary = study => ({ id: study.id, state: study.state, model: study.model,
    hypothesis: study.design.hypothesis, validation: study.last("tune") ? study.load("tune").winner?.score ?? null : null,
    test: study.last("evaluate") ? study.load("evaluate").score ?? null : null,
    objectives: study.last("simulate") ? study.load("simulate").scores ?? null : null });
  return { version: 1, left: summary(a), right: summary(b), sameEngine: a.engine.engine === b.engine.engine,
    sameDesign: digest(a.design) === digest(b.design), paired: false };
}

// Consume one predeclared synthetic deployment window, never a caller-supplied checkpoint or town.
export function deploy(store, id) {
  const study = store.open(id);
  if (study.state !== "Active") throw new Error("An active, qualified revision is required");
  if (study.last("drift")?.sequence > study.last("activate").sequence && study.load("drift").complete)
    throw new Error("Registered deployment budget exhausted");
  return run(store, study, "drift", { single: true });
}
