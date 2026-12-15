import { index, QUANTUM, rank, schema } from "../../src/engine/playbooks/decision.js";
import { bound, forward, transform } from "../../src/engine/playbooks/inference.js";
import { components, coverage, decisions, digest, miningSample } from "./data.mjs";
import { cohortExposure, evaluate, inCohort, predict, utility } from "./metrics.mjs";
import { counterfactual, replayFailure, scenario, simulate, uniformChoice } from "./simulator.mjs";
import { observedScore } from "./selection.mjs";
import { train } from "./train.mjs";
import { counts, describe, distance, group, mean, paired, ratio } from "./statistics.mjs";

export function distributions(rows, model = null, authority = 1, cohort = {}) {
  const columns = Object.fromEntries(schema.features.map(f => [`feature:${f.name}`, []]));
  const series = { adjustment: [], selected: [], ranking: [], pattern: [] };
  const observed = !model && !rows.some(d => d.shadow);
  const completionHours = [], settlement = [];
  for (const d of rows) {
    if (!inCohort(d, cohort)) continue;
    const result = model ? predict(model, d, authority, cohort) : d.shadow ?? d;
    const order = result.ranking ?? rank(d.offers, result.applied);
    for (const [i, o] of d.offers.entries()) {
      o.features.forEach((x, j) => columns[`feature:${schema.features[j].name}`].push(x));
      series.adjustment.push(result.applied[i] / QUANTUM);
    }
    const action = d.offers[result.selected].action;
    series.selected.push(action);
    series.ranking.push(order.slice(0, 3).map(i => d.offers[i].action).join(">"));
    series.pattern.push(`${d.personality}:${action}`);
    // Outcomes always belong to the executed decision, never to a hypothetical rank.
    if (observed) {
      completionHours.push(d.outcome?.status === "completed" ? (d.outcome.time - d.time) / 3600 : null);
      settlement.push(d.outcome?.status ?? "unresolved");
    }
  }
  return { ...columns, ...series, ...(observed && { completionHours, settlement }) };
}

export function drift(reference, windows, settings, previous = null) {
  const hash = digest(reference);
  if (previous && (previous.reference !== hash || digest(previous.settings) !== digest(settings)))
    throw new Error("Monitoring reference or alert rules changed");
  const history = previous?.results ?? [], streak = new Map(), alerts = [...previous?.alerts ?? []];
  for (const [key, change] of Object.entries(history.at(-1)?.changes ?? {})) streak.set(key, change.consecutive);
  const results = windows.map(({ series, intervention }, i) => {
    const changes = {};
    for (const [key, prior] of Object.entries(reference)) {
      const current = series[key], categorical = ["selected", "ranking", "pattern", "settlement"].includes(key);
      if (!current) throw new Error(`Missing monitoring field: ${key}`);
      const sufficient = Math.min(prior.length, current.length) >= settings.minimum;
      const stats = distance(prior, current, categorical, settings.smoothing);
      const exceeds = sufficient && (stats.js > settings.js || stats.psi > settings.psi ||
        "ks" in stats && Math.min(prior.length - stats.reference.missing, current.length - stats.current.missing) >= settings.minimum && stats.ks > settings.ks);
      const expected = intervention !== "none" && ["selected", "ranking", "pattern", "feature:base", "feature:is_review"].includes(key);
      const consecutive = exceeds && !expected ? (streak.get(key) ?? 0) + 1 : 0;
      streak.set(key, consecutive);
      if (consecutive === settings.persistence) alerts.push({ window: history.length + i, key, reason: "Persistent distribution shift" });
      changes[key] = { ...stats, samples: current.length, sufficient, exceeds, interventionAssociated: expected && exceeds, consecutive };
    }
    return { intervention, changes };
  });
  return { version: 1, reference: hash, settings, bins: "Reference deciles, right-closed, unbounded tails, separate missing bin",
    results: [...history, ...results], alerts, interpretation: "A distribution shift is a prompt to investigate, not evidence of degradation or of a causal player effect." };
}

export function shadowStudy(design, model, reference, incumbent = "utility", timings = [], incumbentAuthority = 1) {
  const thresholds = design.thresholds, runs = [], violations = [], observations = [], latency = [];
  const rows = [];
  let peakBytes = 0;
  for (const [i, seed] of design.seeds.shadow.entries()) {
    const family = design.workloads[i % design.workloads.length], pop = design.populations[i % design.populations.length];
    const input = scenario(seed, family, pop, i, design.conditions?.[family]);
    const options = { horizons: design.simulation.horizons, warmup: design.simulation.warmup, cohort: design.cohort };
    const baseline = simulate(input, { ...options, policy: incumbent, authority: incumbentAuthority });
    const before = process.memoryUsage();
    const trial = simulate(input, { ...options, policy: model, shadow: true, incumbent, incumbentAuthority });
    timings.push({ seed, processBytes: { before, after: process.memoryUsage() } });
    latency.push(...trial.timings);
    if (baseline.state !== trial.state || digest(baseline.windows) !== digest(trial.windows))
      violations.push({ seed, reason: "Shadow changed the town" });
    violations.push(...trial.violations, ...baseline.violations);
    runs.push({ seed, state: trial.state, baseline: baseline.state });
    rows.push(...trial.run.decisions);
    for (const d of trial.run.decisions) if (d.shadow) {
      const { ranking, selected, applied, eligible } = d.shadow;
      const alternative = d.offers[selected], actual = d.offers[d.selected];
      peakBytes = Math.max(peakBytes, Buffer.byteLength(JSON.stringify({ ranking, applied, offers: d.offers })));
      observations.push({ id: d.id, baseline: d.baselineRanking, candidate: ranking, applied, eligible, changed: d.selected !== selected,
        action: actual.action, preference: alternative.action, contention: alternative.seat !== actual.seat && d.occupied > 0 });
    }
  }
  const exposed = observations.filter(o => o.eligible), adjustments = exposed.flatMap(o => o.applied);
  const saturation = mean(adjustments.map(x => Number(Math.abs(x / QUANTUM) >= .99 * bound(model))));
  const bytes = peakBytes + Buffer.byteLength(JSON.stringify(model)), timing = describe(latency);
  timings.push({ inferenceMs: timing, estimatedPeakBytes: bytes });
  const current = distributions(rows, null, 1, design.cohort);
  const shift = drift(reference, [{ series: current, intervention: "none" }], thresholds.drift);
  const overheadPassed = bytes <= thresholds.bytes && timing.p95 !== null && timing.p95 <= thresholds.latencyMs;
  const failures = [];
  if (exposed.length < thresholds.shadowDecisions) failures.push("Insufficient cohort exposure");
  if (saturation == null || saturation > thresholds.saturation) failures.push("Missing or excessive adjustment saturation");
  if (!overheadPassed) failures.push("Shadow latency or memory budget not met");
  if (violations.length) failures.push("Shadow invariant violation");
  return { version: 1, authority: 0, runs, observations, count: exposed.length, saturation, bytes, overheadPassed,
    disagreement: mean(exposed.map(o => Number(o.changed))), contentionChanges: exposed.filter(o => o.contention).length,
    preferences: counts(exposed.map(o => o.preference)), baseline: counts(exposed.map(o => o.action)),
    unexpected: [...new Set(current.selected.filter(a => !reference.selected.includes(a)))],
    featureShift: Object.fromEntries(Object.entries(shift.results[0].changes).filter(([key]) => key.startsWith("feature:"))),
    violations, failures, passed: !failures.length, interpretation: "Potential decision changes only; downstream effects are not observed in shadow." };
}

export function monitor(design, model, authority, reference, incumbent, timings = [], previous = null, single = false, incumbentAuthority = 1) {
  const windows = [], violations = [];
  const offset = previous?.results.length ?? 0;
  let replay = null, lastSafe = previous?.lastSafe ?? null;
  for (let i = offset; i < design.seeds.monitor.length; i++) {
    const seed = design.seeds.monitor[i];
    const family = design.workloads[i % design.workloads.length], pop = design.populations[i % design.populations.length];
    const input = scenario(seed, family, pop, i, design.conditions?.[family]);
    const trial = simulate(input, { policy: model, incumbent, incumbentAuthority, authority, cohort: design.cohort,
      horizons: design.simulation.horizons, warmup: design.simulation.warmup });
    timings.push({ seed, latency: describe(trial.timings) });
    violations.push(...trial.violations);
    windows.push({ series: distributions(trial.run.decisions, null, 1, design.cohort), intervention: input.meta.intervention, metrics: trial.metrics });
    if (violations.length) {
      replay = replayFailure(input, trial, design);
      lastSafe = replay.lastSafe ?? lastSafe;
      break;
    }
    const last = trial.run.decisions.findLast(d => inCohort(d, design.cohort));
    if (last) lastSafe = { id: last.id, cut: last.cut, selected: last.selected };
    if (single || (i + 1) % design.simulation.auditEvery === 0) break;
  }
  const count = offset + windows.length;
  return { ...drift(reference, windows, design.thresholds.drift, previous),
    outcomes: [...previous?.outcomes ?? [], ...windows.map(w => w.metrics)], seeds: design.seeds.monitor.slice(0, count),
    complete: count === design.seeds.monitor.length, single, violations, authority, quarantined: !!violations.length, replay, lastSafe };
}

function priorities(runs, model, cohort) {
  const rows = decisions(runs).filter(d => inCohort(d, cohort)), actionCount = counts(rows.map(d => d.action));
  const disagreements = rows.map(d => predict(model, d, 1, cohort).selected !== d.selected);
  const performance = group(rows.map((d, i) => ({ ...d, mismatch: disagreements[i] })), d => d.personality,
    ds => mean(ds.map(d => Number(d.mismatch))));
  const points = [];
  for (const [i, d] of rows.entries()) {
    const reasons = [], offer = d.offers[d.selected], x = transform(model.transform, offer.features);
    if (disagreements[i]) reasons.push("disagreement");
    if (d.offers.length > 1 && utility(d.offers[0]) - utility(d.offers[1]) < .5) reasons.push("near-tie");
    if (actionCount[d.action] / rows.length < .05) reasons.push("rare-action");
    if (performance[d.personality] > .25) reasons.push("weak-personality");
    if (d.outcome?.status === "cancelled" || offer.features[index.conflicts]) reasons.push("coordination");
    if (x.some(v => Math.abs(v) > 3)) reasons.push("out-of-distribution");
    if (d.outcome && d.outcome.time - d.time > 24 * 3600 || offer.features[index.forecast] > 100) reasons.push("high-consequence");
    if (model.loss === "outcome" && d.outcome?.status === "completed" &&
        Math.abs(forward(model, x, offer.features).raw + Math.log1p((d.outcome.time - d.time) / 3600)) > .5) reasons.push("prediction-error");
    if (reasons.length) points.push({ id: d.id, family: d.family, personality: d.personality, action: d.action, reasons, branchable: d.offers.length > 1 });
  }
  return points.sort((a, b) => b.reasons.length - a.reasons.length);
}

export function targetConditions(gap, point) {
  const options = {};
  const conditions = gap ? Object.fromEntries(gap.axis.split("+").map((key, i) => [key, gap.value.split("|")[i]])) : {};
  if (conditions.debt === "high") options.debt = true;
  if (conditions.payroll) options.coins = conditions.payroll === "empty" ? 0 : conditions.payroll === "low" ? 10 : 140;
  if (conditions.workload === "high" || conditions.maturity === "overloaded") options.issues = 72;
  if (conditions.ci === "high") options.flake = 80;
  if (conditions.delegation === "saturated") Object.assign(options, { sessions: 1, agents: true, issues: 60 });
  if (conditions.action === "investigate" || point?.action === "investigate") Object.assign(options, { flake: 80, triage: true });
  if (["assign", "place", "createIssue", "createEpic"].includes(conditions.action ?? point?.action)) options.manager = true;
  if (conditions.action === "review") options.reviewers = 1;
  if (conditions.proficiency) options.proficiency = conditions.proficiency;
  if (conditions.skill && conditions.skill !== "missing") options.skill = { low: 40, medium: 70, high: 95 }[conditions.skill];
  if (conditions.personality || point) options.personality = conditions.personality ?? point.personality;
  if (conditions.repositories) options.repositories = Number(conditions.repositories);
  return options;
}

export function mine(design, training, validationRuns, checkpoint, baselines, timings = []) {
  const { model, config, seed: initialization } = checkpoint;
  const validation = decisions(validationRuns), { cohort, training: { objective } } = design;
  const targets = { action: ["review", "code", "delegate", "repair", "investigate"], personality: ["cautious", "balanced", "focused"],
    debt: ["low", "high"], payroll: ["low", "funded"], delegation: ["saturated", "available"], ci: ["high", "low"] };
  const matrix = coverage(training, targets), points = priorities(training, model, cohort), arms = { targeted: [], uniform: [] };
  const gaps = matrix.gaps.sort((a, b) => Number(b.axis.includes("+")) - Number(a.axis.includes("+")));
  const plans = [], violations = [];
  let fork = null;
  for (const [i, seed] of design.seeds.mining.slice(0, design.simulation.miningPairs).entries()) {
    const point = points[i % points.length], gap = gaps[i % gaps.length], overrides = targetConditions(gap, point);
    const pop = uniformChoice(design.populations, seed, "population"), family = uniformChoice(design.workloads, seed, "family");
    plans.push({ seed, family, population: pop, conditions: overrides, gap: gap ?? null, target: point ?? null });
    for (const source of ["uniform", "targeted"]) {
      const input = scenario(seed, family, pop, i, { ...design.conditions?.[family], ...source === "targeted" ? overrides : {} });
      input.meta.id = `${input.meta.id}/${source}`;
      input.meta.sampling = miningSample(source);
      const options = { policy: design.logging, horizons: design.simulation.horizons, warmup: design.simulation.warmup };
      const result = simulate(input, options);
      violations.push(...result.violations);
      arms[source].push(result.run);
      if (source === "targeted" && !fork) {
        const top = priorities([result.run], model, cohort).find(p => p.branchable);
        if (top) fork = counterfactual(input, { ...options, candidate: model, candidateCohort: cohort,
          index: result.run.decisions.findIndex(d => d.id === top.id) });
      }
    }
  }
  const blocks = components(validationRuns).map(runs => ({ seed: runs[0].seed, family: runs[0].family,
    runs: runs.map(r => r.id), rows: decisions(runs) }));
  function scorecard(policy) {
    const scores = blocks.map(({ seed, family, runs, rows }) => ({ seed, family, runs,
      metrics: { [objective]: rows.length ? observedScore(evaluate(rows, policy, cohort), objective) : null } }));
    const values = scores.map(row => row.metrics[objective]);
    return { scores, validationScore: values.every(Number.isFinite) ? mean(values) : null };
  }
  const references = Object.fromEntries(Object.entries({ ...baselines, original: model }).map(([name, policy]) => [name, scorecard(policy)]));
  const comparison = Object.fromEntries(Object.entries(arms).map(([name, runs]) => {
    const augmented = [...training, ...runs], expanded = coverage(augmented, targets);
    const closed = matrix.gaps.filter(g => expanded.matrix[g.axis]?.[g.value]?.count >= matrix.minimum);
    const fit = train(decisions(augmented), validation, config, initialization, timings);
    return [name, { ...scorecard(fit.model), simulations: runs.length, gapsClosed: closed.length, model: digest(fit.model),
      exposure: cohortExposure(decisions(runs), cohort), steps: fit.steps,
      valuableDecisionsPerRun: ratio(priorities(runs, model, cohort).length, runs.length) }];
  }));
  const comparisons = [];
  for (const [arm, result] of Object.entries(comparison)) {
    const against = arm === "targeted" ? { ...references, uniform: comparison.uniform } : references;
    for (const [name, ref] of Object.entries(against)) {
      const stats = paired(ref.scores, result.scores, objective, { seed: `${design.seeds.search}:${arm}:${name}`, alpha: design.thresholds.alpha });
      const reason = stats.missing ? "Missing validation scores" : !stats.interval ? "Too few validation groups" :
        stats.interval[0] <= 0 ? "Improvement not established" : null;
      comparisons.push({ arm, baselinePolicy: name, ...stats, reason });
    }
  }
  violations.push(...fork?.violations ?? []);
  const { targeted, uniform } = comparison;
  const winner = violations.length || targeted.validationScore === null || uniform.validationScore === null ? null :
    targeted.validationScore > uniform.validationScore ? "targeted" : "uniform";
  return { version: 1, plans, comparison, comparisons, references, points, objective, winner, cohort,
    validation: cohortExposure(validation, cohort), before: references.original.validationScore, ...arms, fork, violations,
    interpretation: "Development only. Mean validation group scores choose the mining plan; ties favor uniform. Intervals are exploratory, not qualification." };
}
