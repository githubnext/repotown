import { bootstrap, group, mean, sum } from "./engine/modules/experiment-statistics.js";
import { fields, freeze, whole } from "./engine/modules/playbooks/manifest.js";
import { fail, hash, oneOf } from "./engine/modules/util.js";
import { pareto, searchCandidates, searchSpace } from "./optimization-search.js";
import { generalize, validateRobust } from "./optimization-robust.js";
import { learn, validateLearning } from "./optimization-online.js";

const splits = ["development", "validation", "heldOut"];
const named = value => typeof value === "string" && value.trim().length > 0;
const json = JSON.stringify;
const direction = o => o.direction === "min" ? -1 : 1;
const map = (keys, fn) => Object.fromEntries(keys.map(key => [key, fn(key)]));

export function design(spec) {
  fields(spec, ["version", "grader", "inputs", "parameters", "constraints", "objectives", "search",
    "panels", "seeds", "draws", "maxTrials", "robust", "learning"], "optimization");
  if (spec.version !== 1 || !named(spec.grader)) fail("Expected a v1 optimization with a grader");
  const space = searchSpace(spec);
  const { panels, seeds, objectives } = spec;
  if (spec.grader === "going-viral" && (!objectives?.some(o => o.metric === "gameAccepted") || spec.robust || spec.learning))
    fail("Gameplay optimization requires matched panels with the gameAccepted gate");
  whole(spec.maxTrials, 1, 1000000, "maxTrials");
  whole(spec.draws, 100, 100000, "draws");
  fields(seeds, ["search", "analysis", "population", "environment"], "seeds");
  for (const name of ["search", "analysis", "population", "environment"]) whole(seeds[name], 0, 0xffffffff, name);
  if (!Array.isArray(objectives) || !objectives.length || !objectives.some(o => o.weight > 0) ||
      new Set(objectives.map(o => o.metric)).size !== objectives.length) fail("Expected distinct weighted objectives");
  for (const o of objectives) {
    fields(o, ["metric", "direction", "weight", "maxRegression"], "objective");
    if ("maxRegression" in o && (!Number.isFinite(o.maxRegression) || o.maxRegression < 0)) fail("Invalid regression limit");
    if ("maxRegression" in o && (spec.robust || spec.learning)) fail("Regression limits require a fixed-panel search");
    oneOf(o.direction, ["min", "max"], "direction");
    if (!named(o.metric) || o.metric === "score" || !Number.isFinite(o.weight) || o.weight < 0) fail("Invalid objective");
  }
  fields(panels, splits, "panels");
  const ids = { populations: new Set(), scenarios: new Set() };
  let trials = 0;
  for (const split of splits) {
    const panel = panels[split];
    fields(panel, ["populations", "scenarios", "replications"], split);
    whole(panel.replications, 2, 10000, "replications");
    for (const [kind, seen] of Object.entries(ids)) {
      if (!Array.isArray(panel[kind]) || !panel[kind].length) fail(`Missing ${kind}`);
      for (const id of panel[kind]) {
        if (!named(id) || seen.has(id)) fail(`Duplicate or overlapping ${kind}: ${id}`);
        seen.add(id);
      }
    }
    const arms = spec.search.evaluations + 1;
    const count = spec.learning ? split === "development" ? 2 :
      4 + Number(spec.learning.reference !== spec.learning.global) :
      split === "development" ? arms : spec.robust ? Math.min(arms, 6) : 2;
    trials += panel.replications * panel.populations.length * panel.scenarios.length * count;
  }
  if (spec.robust !== undefined) validateRobust(spec);
  if (spec.learning !== undefined) validateLearning(spec);
  if (trials > spec.maxTrials) fail(`Design requires up to ${trials} trials, exceeding maxTrials`);
  const streams = new Set();
  const cells = map(splits, split => {
    const { populations, scenarios, replications } = panels[split];
    return Array.from({ length: replications }, (_, replicate) => {
      const seed = kind => {
        const value = hash(json([kind, seeds[kind], split, replicate])) * 2 ** 32;
        if (streams.has(value)) fail("Seed collision; change the stream roots");
        streams.add(value);
        return value;
      };
      const populationSeed = seed("population"), environmentSeed = seed("environment");
      return populations.flatMap(population => scenarios.map(scenario =>
        ({ split, replicate, population, scenario, populationSeed, environmentSeed })));
    }).flat();
  });
  return { space, cells, trials };
}

function compare(spec, cells, baseline, rows, mass = undefined) {
  const keys = [...spec.objectives.map(o => o.metric), "score"];
  const summarize = indices => map(keys, key => {
    const a = indices.map(i => baseline[i][key]), b = indices.map(i => rows[i][key]);
    const differences = indices.map((i, j) => ({ block: cells[i].replicate, delta: b[j] - a[j], weight: mass?.[i % mass.length] }));
    const average = xs => mass ? sum(xs.map((v, i) => v * differences[i].weight)) / sum(differences.map(d => d.weight)) : mean(xs);
    // Scenarios and cohorts share a draw. Never bootstrap them as independent players.
    const blocks = Object.values(group(differences, d => d.block, block => mass ?
      sum(block.map(d => d.weight * d.delta)) / sum(block.map(d => d.weight)) : mean(block.map(d => d.delta))));
    return { baseline: average(a), candidate: average(b), delta: mean(blocks),
      ci95: bootstrap(blocks, json([spec.seeds.analysis, cells[0].split]), spec.draws) };
  });
  const indices = cells.map((_, i) => i);
  const regressions = metrics => spec.objectives.filter(o => direction(o) * metrics[o.metric].delta < 0).map(o => o.metric);
  const metrics = summarize(indices);
  const cohorts = Object.values(group(indices, i => json([cells[i].population, cells[i].scenario]), members => {
    const { population, scenario } = cells[members[0]], metrics = summarize(members);
    return { population, scenario, metrics, regressions: regressions(metrics) };
  }));
  const failures = indices.flatMap(i => {
    const worse = spec.objectives.filter(o => direction(o) * (rows[i][o.metric] - baseline[i][o.metric]) < 0);
    return worse.length ? [{ ...cells[i], regressions: worse.map(o => o.metric) }] : [];
  });
  const { ci95, delta } = metrics.score;
  return { metrics, cohorts, failures, regressions: regressions(metrics),
    unstable: !ci95 || ci95[0] <= 0 && ci95[1] >= 0 || delta > 0 && rows.some((row, i) => row.score < baseline[i].score) };
}

/** A grader returns a finite metric record for ONE cell. No selection code sees a test cell. */
export async function optimize(input, grade, options) {
  const { source, jobs = 1, signal, resume, checkpoint, progress } = options;
  const spec = freeze(structuredClone(input));
  const { space, cells } = design(spec);
  whole(jobs, 1, 64, "jobs");
  if (!named(source)) fail("Missing optimizer and grader revision");
  const identity = { version: 1, source, spec };
  const keys = spec.objectives.map(o => o.metric);
  function score(metrics) {
    if (!keys.every(key => Number.isFinite(metrics?.[key]))) fail("Missing or nonfinite grade");
    const score = sum(spec.objectives.map(o => direction(o) * o.weight * metrics[o.metric]));
    if (!Number.isFinite(score)) fail("Nonfinite objective score");
    if (spec.learning && (!Array.isArray(metrics.policyTrace) || metrics.policyTrace.length !==
        (spec.grader === "adaptive-director" ? 13 : 12))) fail("Incomplete policy trace");
    return { ...map(keys, key => metrics[key]), score, ...(spec.learning && { policyTrace: metrics.policyTrace }) };
  }
  const { measure, trials } = campaignMeasurements(identity, cells, grade, score, { jobs, signal, resume, checkpoint, progress });
  return optimizePanels(identity, space, cells, measure, trials, options);
}

// Adaptive designs replay the same ordered observations, irrespective of worker completion order.
export function campaignMeasurements(identity, cells, grade, score, options) {
  const { spec } = identity;
  const { jobs = 1, signal, resume, checkpoint, progress } = options;
  whole(jobs, 1, 64, "jobs");
  if (resume && (json(resume.identity) !== json(identity) || !Array.isArray(resume.cache))) fail("Incompatible checkpoint");
  const cache = new Map(resume?.cache);
  if (resume && (cache.size !== resume.cache.length || cache.size > spec.maxTrials)) fail("Invalid checkpoint observations");
  const trials = [];
  async function measure(split, parameters, id, indices = undefined) {
    const panel = indices ? indices.map(i => cells[split][i]) : cells[split], rows = [];
    const key = i => json([split, spec.learning ? id : parameters, indices ? indices[i] : i]);
    for (let start = 0; start < panel.length; start += jobs) {
      signal?.throwIfAborted();
      const block = panel.slice(start, start + jobs);
      if (trials.length + block.length > spec.maxTrials) fail("Campaign trial budget exceeded");
      const batch = await Promise.all(block.map(async (cell, j) => {
        const k = key(start + j);
        if (cache.has(k)) return score(cache.get(k));
        try {
          return score(await grade(freeze(parameters), freeze(cell), spec));
        } catch (error) {
          throw new Error(`Candidate ${id} ${json(cell)}: ${error.message}`, { cause: error });
        }
      }));
      let changed = false;
      batch.forEach((row, j) => {
        const k = key(start + j);
        if (!cache.has(k)) changed = true;
        cache.set(k, row);
        rows.push(row);
        trials.push({ id, ...block[j], metrics: row });
      });
      if (changed && checkpoint) await checkpoint({ identity, cache: [...cache] });
      progress?.({ split, id, completed: trials.length });
      signal?.throwIfAborted();
    }
    return rows;
  }
  return { measure, trials };
}

async function optimizePanels(identity, space, cells, measure, trials, options) {
  const { spec } = identity;
  const keys = spec.objectives.map(o => o.metric);
  if (spec.learning) return learn(identity, space, cells, measure, trials, compare);
  if (spec.robust) return generalize(identity, space, cells, measure, trials, compare);
  const development = [];
  async function evaluate(parameters, metadata) {
    const rows = await measure("development", parameters, metadata.id);
    development.push(rows);
    const means = map(keys, key => mean(rows.map(row => row[key])));
    const deltas = rows.map((row, i) => row.score - development[0][i].score);
    const score = mean(Object.values(group(deltas, (_, i) => cells.development[i].replicate, mean)));
    return { ...metadata, parameters, means, score };
  }
  const reference = await evaluate(space.baseline, { id: 0, move: "baseline" });
  const { history, paths, stops } = await searchCandidates(spec, space, reference, evaluate);
  if (history.length < 2) fail("No feasible challenger within the search budget");
  // Freeze the strongest non-default even on a loss: a null or negative result is reviewable.
  const requireGates = spec.grader === "going-viral" && keys.includes("gameAccepted");
  const eligible = history.slice(1).filter(row =>
    (!requireGates || development[row.id].every(r => r.gameAccepted === 1)) &&
    (!options.feasible || options.feasible(development[row.id], cells.development)));
  const finalist = (eligible.length ? eligible : history.slice(1)).reduce((a, b) => b.score > a.score ? b : a);
  const comparisons = { development: compare(spec, cells.development, development[0], development[finalist.id]) };
  for (const split of splits.slice(1)) {
    const base = await measure(split, reference.parameters, 0);
    const candidate = await measure(split, finalist.parameters, finalist.id);
    comparisons[split] = compare(spec, cells[split], base, candidate);
  }
  const diff = point => Object.keys(point).filter(k => json(point[k]) !== json(space.baseline[k]))
    .map(parameter => ({ parameter, before: space.baseline[parameter], after: point[parameter] }));
  const sensitivity = history.flatMap(row => {
    const changes = diff(row.parameters);
    return changes.length === 1 ? [{ id: row.id, ...changes[0], delta: row.score }] : [];
  });
  const warnings = [];
  if (!eligible.length) warnings.push("No feasible challenger on development blocks");
  for (const [split, comparison] of Object.entries(comparisons)) {
    const { delta, ci95 } = comparison.metrics.score;
    if (delta <= 0) warnings.push(`${split}: no improvement`);
    if (comparison.unstable) warnings.push(`${split}: unstable`);
    if (split !== "development" && finalist.score > 0 && (delta <= 0 || ci95 && ci95[1] < finalist.score))
      warnings.push(`${split}: possible overfitting`);
    for (const c of comparison.cohorts) if (c.regressions.length)
      warnings.push(`${split} ${c.population}/${c.scenario}: regression in ${c.regressions.join(", ")}`);
  }
  let status = "review only";
  if (requireGates && trials.some(t => t.id === finalist.id && t.metrics.gameAccepted !== 1)) {
    status = "rejected";
    warnings.push("A required gameplay gate failed or was unobserved. Inspect individual attempts before playtesting.");
  }
  const limits = spec.objectives.filter(o => o.maxRegression != null);
  if (limits.length) for (const split of ["validation", "heldOut"]) {
    const { metrics, cohorts } = comparisons[split];
    const failed = limits.filter(o => cohorts.some(c => {
      const interval = c.metrics[o.metric].ci95;
      return !interval || interval.some(delta => direction(o) * delta < -o.maxRegression);
    }));
    if (failed.length || !(metrics.score.ci95?.[0] > 0)) {
      status = "rejected";
      warnings.push(`${split}: failed paired bounds on ${failed.map(o => o.metric).concat(
        metrics.score.ci95?.[0] > 0 ? [] : ["improvement"]).join(", ")}`);
    }
  }
  return { ...identity, history, paths, stops, trials, sensitivity, pareto: pareto(history, spec.objectives).map(r => r.id),
    proposal: { status, id: finalist.id, diff: diff(finalist.parameters), comparisons, warnings } };
}
