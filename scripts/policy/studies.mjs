import { schema } from "../../src/engine/playbooks/decision.js";
import { bound, infer } from "../../src/engine/playbooks/inference.js";
import { frontier } from "../tune-playbooks.mjs";
import { digest } from "./data.mjs";
import { cohortExposure, inCohort, predict } from "./metrics.mjs";
import { distributions } from "./monitor.mjs";
import { replayLog, scenario, simulate, stressors } from "./simulator.mjs";
import { describe, holm, mean, paired, ratio } from "./statistics.mjs";

const label = p => p.family ? `${p.family}:${p.metric}` : p.metric;

function summarizeArms(arms, design, metrics = row => row.metrics) {
  const measures = [...design.primary, ...design.guardrails, ...design.secondary.map(metric => ({ metric }))];
  return Object.fromEntries(Object.entries(arms).map(([name, runs]) => [name, Object.fromEntries(measures.map(p => {
    const values = runs.filter(r => !p.family || r.family === p.family).map(r => metrics(r)[p.metric]);
    return [label(p), values.every(Number.isFinite) ? mean(values) : null];
  }))]));
}

export function scoreTrajectories(arms, design) {
  const { primary, guardrails, thresholds, comparisons } = design, results = [];
  const objectives = [...primary, ...guardrails];
  const directions = Object.fromEntries(objectives.map(p => [label(p), p.direction]));
  const scores = summarizeArms(arms, design);
  const pair = (rows, p) => rows.filter(row => !p.family || row.family === p.family);
  for (const name of design.baselines) for (const objective of objectives) {
    const { metric } = objective, required = comparisons.includes(name);
    const kind = primary.includes(objective) ? "primary" : "guardrail";
    const result = paired(pair(arms[name], objective), pair(arms.candidate, objective), metric, {
      ...objective, seed: `${design.seeds.search}:${name}:${metric}`, alpha: thresholds.alpha,
    });
    results.push({ ...objective, ...result, baselinePolicy: name, kind, required });
  }
  const tests = results.filter(r => r.required && r.kind === "primary");
  const adjusted = holm(tests.map(r => r.p));
  tests.forEach((r, i) => { r.adjustedP = adjusted[i]; });
  for (const r of results) {
    r.reasons = [];
    if (r.n < thresholds.minRuns) r.reasons.push("Too few independent seed blocks");
    if (r.missing) r.reasons.push("Missing paired observations");
    if (r.kind === "primary") {
      if (!r.practical) r.reasons.push("Practical improvement not established");
      if ((r.adjustedP ?? r.p ?? 1) > thresholds.alpha) r.reasons.push("Statistical significance not established");
    } else if (!r.nonInferior) r.reasons.push("Non-inferiority not established");
    r.pass = !r.reasons.length;
  }
  const failures = results.filter(r => r.required && !r.pass).map(r => `${r.baselinePolicy}:${label(r)}`);
  if (arms.candidate.some(r => r.exposure) && !arms.candidate.some(r => r.exposure?.alternatives))
    failures.push("No cohort decisions with alternatives");
  const violations = Object.entries(arms).flatMap(([name, runs]) => runs.flatMap(r =>
    r.violations.map(error => ({ policy: name, seed: r.seed, family: r.family, error }))));
  if (violations.length) failures.push("Mandatory runtime violation");
  return { scores, frontier: frontier(scores, directions), comparisons: results, failures, violations,
    passed: !failures.length };
}

// Runs every arm on one matched town before moving to the next, so live observers see pairs as they finish.
// Each arm keeps its workload, population and seed order, so the sealed result does not depend on observation.
export function trajectories(design, policies, candidate, authority = 1, reference = null, timings = [], championAuthority = 1, progress = null) {
  const entries = Object.entries({ ...policies, candidate });
  const arms = Object.fromEntries(entries.map(([name]) => [name, reference && name !== "candidate" ? reference.arms[name] : []]));
  const running = entries.filter(([name]) => !reference || name === "candidate");
  const observed = [], { horizons, warmup } = design.simulation;
  const total = running.length * design.workloads.length * design.populations.length * design.seeds.simulation.length;
  let completed = 0;
  progress?.({ type: "start", total, arms: running.map(([name]) => name) });
  for (const family of design.workloads) for (const population of design.populations) {
    for (const [i, seed] of design.seeds.simulation.entries()) {
      for (const [name, policy] of running) {
        const input = scenario(seed, family, population, i, design.conditions?.[family]);
        const start = performance.now();
        const level = name === "candidate" ? authority : name === "champion" ? championAuthority : 1;
        const cell = { arm: name, seed, index: i, family, population };
        const observe = progress && ((world, hour, hours) => progress({ type: "town", ...cell, hour, hours, world }));
        const result = simulate(input, { policy, authority: level, horizons, warmup, cohort: design.cohort, ...(observe && { observe }) });
        timings.push({ name, seed, family, population, authority: level, durationMs: performance.now() - start, latency: describe(result.timings) });
        const { windows, intervals, metrics, violations, state } = result;
        if (name === "candidate") observed.push(...result.run.decisions);
        arms[name].push({ seed, family, population, initial: input.meta.stateHash, schedule: digest(result.schedule), windows, intervals, metrics, violations, state,
          exposure: cohortExposure(result.run.decisions, design.cohort),
          ...(name === "candidate" && { applied: replayLog(result.run) }) });
        progress?.({ type: "run", completed: ++completed, total, ...cell, metrics });
      }
    }
  }
  const result = scoreTrajectories(arms, design);
  const windows = horizons.map((horizon, i) => ({ horizon, start: horizons[i - 1] ?? 0, phase: i === 0 ? "transient" : "later",
    scores: summarizeArms(arms, design, row => row.windows[i]), interval: summarizeArms(arms, design, row => row.intervals[i]) }));
  return { version: 1, authority, warmup, windows, arms, ...result, reference: distributions(observed, null, 1, design.cohort) };
}

export function replayStudy(design, result) {
  const runs = result.arms.candidate.map(({ family, population, seed, state, applied, windows }) => {
    const input = scenario(seed, family, population, design.seeds.simulation.indexOf(seed), design.conditions?.[family]);
    const replay = simulate(input, { replay: applied, horizons: design.simulation.horizons, warmup: design.simulation.warmup });
    return { family, population, seed, state, actual: replay.state, decisions: applied.length,
      passed: state === replay.state && digest(windows) === digest(replay.windows) && !replay.violations.length };
  });
  return { runs, passed: runs.some(r => r.decisions) && runs.every(r => r.passed) };
}

export function sensitivity(model, offers) {
  const changes = [], flips = [];
  let maximum = 0;
  for (const offer of offers) {
    const f = offer.features, base = infer(model, f);
    maximum = Math.max(maximum, Math.abs(base));
    for (let i = 0; i < f.length; i++) {
      const { group, min, max } = schema.features[i];
      if (group === "action" || f[i] === null || max === 1) continue;
      const step = .01 * Math.max(1, Math.abs(f[i]));
      for (const delta of [-step, step]) {
        const next = Math.min(max, Math.max(min, f[i] + delta));
        if (next === f[i]) continue;
        const y = infer(model, f.with(i, next)), change = Math.abs(y - base);
        maximum = Math.max(maximum, Math.abs(y));
        changes.push(change);
        if (change > .5) flips.push(schema.features[i].name);
      }
    }
  }
  return { change: describe(changes), sensitive: [...new Set(flips)], maximum, bounded: maximum <= bound(model) };
}

export function stress(design, model, timings = []) {
  const cases = [], violations = [];
  for (const [family, settings] of Object.entries(stressors)) for (const [i, seed] of design.seeds.stress.entries()) {
    const input = scenario(seed, family, design.populations.at(-1), i);
    const horizons = [...new Set([...design.simulation.horizons, ...settings.duration ? [settings.duration] : []])].sort((a, b) => a - b);
    const baseline = simulate(input, { horizons }), result = simulate(input, { policy: model, cohort: design.cohort, horizons });
    const exposed = result.run.decisions.filter(d => inCohort(d, design.cohort));
    const offers = exposed.flatMap(d => d.offers.slice(0, 2));
    const perturbations = sensitivity(model, offers);
    timings.push({ seed, family, latency: describe(result.timings) });
    for (const error of [...result.violations, ...baseline.violations]) violations.push({ seed, family, error });
    if (!perturbations.bounded || perturbations.change.max > design.thresholds.sensitivity)
      violations.push({ seed, family, error: "Excessive input sensitivity" });
    cases.push({ family, seed, settings, horizons, exposed: exposed.length, baseline: baseline.metrics, metrics: result.metrics, perturbations,
      windows: result.windows, recoveryHours: result.metrics["recoveryHours"] ?? null });
  }
  const summaries = Object.fromEntries([...design.primary, ...design.guardrails].map(({ metric, direction }) => {
    const values = cases.map(row => row.metrics[metric] ?? null), stats = describe(values);
    return [metric, { ...stats, worst: direction === "max" ? stats.min : stats.max }];
  }));
  const failures = violations.map(v => `${v.family}: ${v.error.reason ?? v.error}`);
  if (!cases.some(c => c.perturbations.change.count > 0)) failures.push("No stress exposure in this cohort");
  return { version: 1, cases, summaries, violations, suite: digest(stressors), failures, passed: !failures.length };
}

export function generalization(training, heldOut, policy, cohort = {}) {
  const people = new Set(training.map(d => d.owner)), repos = new Set(training.flatMap(d => d.offers.map(o => o.repository)));
  const tested = heldOut.filter(d => !people.has(d.owner) && d.offers.every(o => !repos.has(o.repository)));
  const hits = tested.flatMap(d => {
    const result = predict(policy, d, 1, cohort);
    return result.eligible ? [Number(result.selected === d.selected)] : [];
  });
  return { unseen: tested.length, total: heldOut.length, applicable: hits.length, agreement: mean(hits), share: ratio(tested.length, heldOut.length) };
}
