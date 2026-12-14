import { createHash } from "node:crypto";
import { actions, index, QUANTUM, rank, schema } from "../../src/engine/playbooks/decision.js";
import { seat } from "../../src/engine/playbooks/board.js";
import { freeze } from "../../src/engine/playbooks/manifest.js";
import { predict } from "./metrics.mjs";
import { counts, describe, distance, frequency, group, mean, pearson, shuffled, spearman, sum } from "./statistics.mjs";

export function canonical(value) {
  return JSON.stringify(value, (_, v) => {
    if (typeof v === "number" && !Number.isFinite(v) || v === undefined) throw new TypeError("Not finite JSON data");
    return v && typeof v === "object" && !Array.isArray(v) ?
      Object.fromEntries(Object.keys(v).sort().map(key => [key, v[key]])) : v;
  });
}
export const digest = value => createHash("sha256").update(canonical(value)).digest("hex");
export const miningSample = (source = "targeted") => ({ source, weight: source === "targeted" ? .5 : 1 });
const id = s => typeof s === "string" && s.trim().length > 0;
const hash = s => typeof s === "string" && /^[0-9a-f]{64}$/.test(s);
const integer = n => Number.isSafeInteger(n) && n >= 0;
const array = a => Array.isArray(a) && a.length > 0;
const validVector = features => Array.isArray(features) && features.length === schema.features.length &&
  schema.features.every(({ min, max, nullable }, i) => {
    const x = features[i];
    return x === null ? nullable : Number.isFinite(x) && x >= min && x <= max;
  });

export const decisions = runs => runs.flatMap(run => run.decisions.map(d => ({
  ...d, run: run.id, family: run.family, seed: run.seed, group: run.group, weight: run.sampling.weight, sampling: run.sampling.source,
  horizon: (run.end - d.time) / 3600,
  interventionStrategy: run.intervention, repositories: run.repositories, phase: (d.time - run.start) / (run.end - run.start) < .25 ?
    "early" : (d.time - run.start) / (run.end - run.start) < .75 ? "middle" : "late",
})));

export function validateDataset(data, manifest = null, reference = null, planned = null) {
  const errors = [], warnings = [], ids = new Set(), runs = new Set(), trajectories = new Set(), byId = new Map();
  const report = { version: 1, valid: false, errors, warnings, decisions: 0, candidates: 0, unresolved: 0 };
  const bad = (code, at = "dataset") => errors.push({ code, at });
  if (data?.version !== 1 || !data.schema || !compatibleSchema(data.schema)) bad("schema");
  const logging = data?.provenance?.collection, knownLogger = ["utility", "random", "contextual"].includes(logging);
  if (!hash(data?.provenance?.experiment) || !hash(data?.provenance?.engine) || !knownLogger ||
      manifest && logging !== manifest.logging) bad("provenance");
  if (!array(data?.runs)) { bad("empty-dataset"); return report; }
  for (const run of data.runs) {
    if (!id(run?.id) || runs.has(run.id)) { bad("duplicate-or-missing-run", run?.id); continue; }
    runs.add(run.id);
    const key = JSON.stringify([run.seed, run.scenario, run.branch ?? null]);
    if (!id(run.group) || !id(run.seed) || !id(run.family) || !hash(run.scenario) || !hash(run.stateHash) || trajectories.has(key) ||
        !integer(run.population) || run.population > 64 || !integer(run.ordinal) || !integer(run.repositories) || !run.repositories ||
        !integer(run.start) || !integer(run.end) || run.start >= run.end || !id(run.intervention) ||
        !Array.isArray(run.people) || run.people.length !== run.population || new Set(run.people).size !== run.population ||
        !run.people.every(id) || !Array.isArray(run.decisions) || !Array.isArray(run.arrivals) || !run.arrivals.every(id))
      { bad("run-metadata", run.id); continue; }
    trajectories.add(key);
    if (planned) {
      const source = planned[run.ordinal];
      if (!source || ["id", "seed", "scenario", "stateHash", "repositories", "intervention"].some(k => source[k] !== run[k]) ||
          source.people.some((owner, i) => run.people[i] !== owner) || source.sampling.weight !== run.sampling?.weight)
        bad("scenario-integrity", run.id);
    }
    if (manifest) {
      const n = manifest.seeds.data.indexOf(run.seed), plan = manifest.mining?.find(p => p.seed === run.seed);
      const family = plan?.family ?? manifest.workloads[n % manifest.workloads.length];
      const population = plan?.population ?? manifest.populations[Math.floor(n / manifest.workloads.length) % manifest.populations.length];
      const expected = plan ? miningSample(plan.source) : { source: "natural", weight: 1 };
      if (n < 0 && !plan || run.family !== family || run.population !== population || run.group !== run.seed ||
          run.sampling?.source !== expected.source || run.sampling?.weight !== expected.weight || run.end - run.start !==
            (manifest.simulation.warmup + manifest.simulation.horizons.at(-1)) * 3600) bad("undeclared-scenario", run.id);
    }
    if (!["natural", "targeted", "uniform", "ood"].includes(run.sampling?.source) ||
        !Number.isFinite(run.sampling.weight) || run.sampling.weight <= 0) bad("sampling", run.id);
    let last = run.start;
    for (const [n, d] of run.decisions.entries()) {
      const at = `${run.id}:${n}`, before = errors.length;
      report.decisions++;
      if (!id(d?.id) || ids.has(d.id)) {
        bad(d && byId.has(d.id) && byId.get(d.id) !== d.selected ? "conflicting-label" : "duplicate-or-missing-decision", at);
        continue;
      }
      ids.add(d.id); byId.set(d.id, d.selected);
      if (d.id !== at || !id(d.town) || d.family !== run.family || d.slot !== run.people.indexOf(d.owner) ||
          !(run.people.includes(d.owner) || run.arrivals.includes(d.owner)) || d.population !== run.population || !["developer", "pm"].includes(d.role) ||
          !["focused", "balanced", "cautious"].includes(d.personality) || !["learning", "practiced", "experienced"].includes(d.proficiency) ||
          !integer(d.available) || !integer(d.occupied) || !integer(d.sessions) ||
          d.failureRate !== null && !(Number.isFinite(d.failureRate) && d.failureRate >= 0 && d.failureRate <= 1)) bad("decision-metadata", at);
      if (!integer(d.time) || d.time < last || d.time >= run.end) bad("timestamp-order", at);
      else last = d.time;
      if (!array(d.offers) || !integer(d.selected) || d.selected >= d.offers.length) { bad("candidate-group", at); continue; }
      const k = d.offers.length;
      if (!Array.isArray(d.probabilities) || d.probabilities.length !== k || d.probabilities.some(p => !Number.isFinite(p) || p < 0 || p > 1) ||
          Math.abs(sum(d.probabilities) - 1) > 1e-8 || !(d.probabilities[d.selected] > 0)) bad("propensities", at);
      const unique = new Set();
      for (const o of d.offers) {
        report.candidates++;
        if (!o || !id(o.rule) || !id(o.target) || !id(o.repository) || !actions.includes(o.action) || o.seat !== seat(o.action, o.target) ||
            !Number.isSafeInteger(o.numerator) || !integer(o.expectedMinutes100) || !o.expectedMinutes100) { bad("offer-metadata", at); continue; }
        const identity = JSON.stringify([o.target, o.rule]);
        if (unique.has(identity)) bad("duplicate-offer", at);
        unique.add(identity);
        if (!integer(o.opened) || !integer(o.observedAt) || o.opened > o.observedAt || o.observedAt !== d.time) bad("temporal-leakage", at);
        if (!validVector(o.features)) { bad("feature-vector", at); continue; }
        const f = o.features;
        if (actions.some((action, i) => f[i] !== Number(action === o.action))) bad("action-encoding", at);
        if (["population", "available", "sessions", "occupied"].some(key => f[index[key]] !== d[key]) ||
            ["learning", "practiced", "experienced"][f[index.proficiency]] !== d.proficiency ||
            (f[index.riskAversion] >= 2 ? "cautious" : f[index.switchCost] ? "focused" : "balanced") !== d.personality ||
            f[index.ageHours] !== (d.time - o.opened) / 3600 || f[index.minutes] !== o.expectedMinutes100 / 100 ||
            f[index.pay] > d.available || f[index.manager] !== Number(d.role === "pm")) bad("feature-attribution", at);
      }
      if (!Array.isArray(d.applied) || d.applied.length !== k || d.applied.some(x => !Number.isInteger(x) || Math.abs(x) > 8 * QUANTUM) ||
          d.action !== d.offers[d.selected]?.action || d.reference !== null && (!Array.isArray(d.reference) ||
          d.reference.length !== k || d.reference.some((x, i) => !Number.isFinite(x) ||
            x !== d.offers[i]?.numerator / d.offers[i]?.expectedMinutes100 + d.applied[i] / QUANTUM))) bad("label", at);
      const validInputs = errors.length === before;
      if (validInputs && d.reference && rank(d.offers, d.applied)[0] !== d.selected) bad("conflicting-label", at);
      const y = d.outcome;
      if (y === null) report.unresolved++;
      else if (!y || y.decision !== d.id || y.choice !== d.selected || y.owner !== d.owner || y.action !== d.action ||
          y.target !== d.offers[d.selected]?.target || !integer(y.time) || y.time < d.time || y.time > run.end ||
          !["completed", "cancelled"].includes(y.status)) bad("outcome-attribution", at);
      if (validInputs) {
        const { applied: _applied, reference: _reference, action: _action, selected: _selected, probabilities: _probabilities,
          intervention: _intervention, cut, ...observation } = d;
        if (!hash(cut) || digest({ ...observation, outcome: null }) !== cut) bad("changed-decision-cut", at);
        if (!knownLogger) continue;
        const random = logging === "random", logged = predict(logging, d);
        if (logged.selected !== d.selected || logged.applied.some((x, i) => x !== d.applied[i]) ||
            d.intervention !== (random ? d.selected : null) || random !== (d.reference === null) ||
            d.probabilities.some((p, i) => p !== (random ? 1 / k : Number(i === d.selected)))) bad("logging-policy-mismatch", at);
      }
    }
    if (run.totals?.claimed !== run.decisions.length || ["completed", "cancelled"].some(status =>
      run.totals[status] !== run.decisions.filter(d => d?.outcome?.status === status).length)) bad("incomplete-trajectory", run.id);
  }
  if (!report.decisions) bad("no-decisions");
  if (manifest && [...manifest.seeds.data, ...manifest.mining?.map(p => p.seed) ?? []].some(seed =>
    data.runs.filter(run => run?.seed === seed).length !== 1)) bad("missing-or-repeated-seed");
  if (errors.length) return report;
  // Validate every row, but never inspect the reserved groups to choose features or training scenarios.
  const training = manifest && new Set(splitDataset(data, { ...manifest.split, seed: manifest.seeds.split }).folds[0].training);
  const profiled = training ? data.runs.filter(r => training.has(r.id)) : data.runs;
  const rows = decisions(profiled), unresolved = rows.filter(d => !d.outcome).length;
  report.profile = { partition: training ? "training" : "all", decisions: rows.length, runs: profiled.length };
  if (unresolved) warnings.push({ code: "delayed-outcomes", count: unresolved });
  const offers = rows.flatMap(d => d.offers), prior = reference && decisions(reference.runs).flatMap(d => d.offers);
  const selected = counts(rows.map(d => d.action));
  for (const role of manifest?.roles ?? ["developer", "pm"]) if (rows.filter(d => d.role === role).length < 2)
    warnings.push({ code: "rare-role", role });
  for (const family of manifest?.workloads ?? new Set(data.runs.map(r => r.family))) if (rows.filter(d => d.family === family).length < 2)
    warnings.push({ code: "rare-scenario", family });
  for (const action of actions) if (!(selected[action] >= .01 * rows.length)) warnings.push({ code: "rare-action", action });
  const shares = frequency(rows.map(d => d.group));
  if (shares.largestShare > .5 || Object.keys(shares.frequencies).length < 3)
    warnings.push({ code: "clustered-observations", share: shares.largestShare });
  const patterns = new Set(rows.map(d => digest(d.offers.map(o => o.features))));
  if (patterns.size < .9 * rows.length) warnings.push({ code: "repeated-feature-patterns", count: rows.length - patterns.size });
  if (profiled.some(r => r.sampling.source !== "natural" || r.sampling.weight !== 1)) warnings.push({ code: "sampling-bias" });
  report.features = Object.fromEntries(schema.features.map(({ name }, i) => {
    const values = offers.map(o => o.features[i]), stats = describe(values), share = frequency(values).largestShare;
    if (share >= .99) warnings.push({ code: share === 1 ? "constant" : "near-constant", name });
    if (stats.missingRate > .2) warnings.push({ code: "missing", name, rate: stats.missingRate });
    if (stats.outliers) warnings.push({ code: "outliers", name, count: stats.outliers });
    if (prior) {
      const shift = distance(prior.map(o => o.features[i]), values);
      if (shift.js > .1 || "ks" in shift && shift.ks > .2) warnings.push({ code: "distribution-change", name, shift });
    }
    return [name, stats];
  }));
  report.valid = true;
  return report;
}

function compatibleSchema(candidate) {
  if (candidate.version !== schema.version || candidate.missing !== null || !Array.isArray(candidate.features) ||
      candidate.features.length !== schema.features.length || Object.keys(candidate).length !== 3) return false;
  return schema.features.every((f, i) => {
    const other = candidate.features[i];
    return other && Object.keys(other).length === Object.keys(f).length && Object.keys(f).every(key => other[key] === f[key]);
  });
}

function dimensions(d) {
  const f = d.offers[d.selected].features, n = f[index.open];
  return {
    action: d.action, role: d.role, personality: d.personality, proficiency: d.proficiency,
    skill: f[index.skill] == null ? "missing" : f[index.skill] < 60 ? "low" : f[index.skill] < 85 ? "medium" : "high",
    repository: d.offers[d.selected].repository, family: d.family, population: d.population, repositories: d.repositories,
    workload: n > d.population * 6 ? "high" : n > d.population * 2 ? "medium" : "low",
    maturity: n > d.population * 6 ? "overloaded" : d.phase === "early" ? "early" : "mature",
    payroll: !d.available ? "empty" : d.available < 20 ? "low" : "funded",
    debt: f[index.principal] == null ? "unknown" : f[index.principal] >= 30 ? "high" : "low",
    ci: d.failureRate == null ? "unobserved" : d.failureRate >= .5 ? "high" : "low",
    delegation: !f[index.sessionLimit] ? "disabled" : d.sessions >= f[index.sessionLimit] ? "saturated" : d.sessions ? "in-use" : "available",
    collaboration: f[index.relationship] ? "team" : d.occupied ? "concurrent" : "solo",
    intervention: d.interventionStrategy, phase: d.phase,
  };
}

export function coverage(runs, targets = {}, minimum = 2) {
  const rows = decisions(runs).map(d => ({ ...dimensions(d), source: d.sampling, weight: d.weight }));
  const axes = Object.keys(rows[0] ?? {}).filter(key => !["source", "weight"].includes(key));
  const joints = [["debt", "payroll"], ["personality", "action"], ["population", "workload"], ["ci", "delegation"]];
  const gaps = [], matrix = {};
  for (const keys of [...axes.map(key => [key]), ...joints]) {
    const name = keys.join("+"), observed = group(rows, r => keys.map(k => r[k]).join("|"), a =>
      ({ count: a.length, weighted: sum(a.map(r => r.weight)), sources: counts(a.map(r => r.source)) }));
    matrix[name] = observed;
    const levels = keys.map(k => targets[k] ?? (k === "action" ? actions : [...new Set(rows.map(r => r[k]))]));
    for (const a of levels[0]) for (const b of levels[1] ?? [null]) {
      const key = b == null ? String(a) : `${a}|${b}`;
      const count = observed[key]?.count ?? 0;
      if (count < minimum) gaps.push({ axis: name, value: key, count });
    }
  }
  return { version: 1, minimum, matrix, gaps, sources: counts(rows.map(r => r.source)), weights: counts(rows.map(r => r.weight)) };
}

export function analyze(runs) {
  const rows = decisions(runs), offers = rows.flatMap(d => d.offers);
  if (!rows.length) throw new Error("No observations to analyze");
  const cols = schema.features.map((_, i) => offers.map(o => o.features[i]));
  const features = Object.fromEntries(schema.features.map(({ name }, i) => [name, describe(cols[i])]));
  const correlations = [];
  schema.features.forEach(({ name }, i) => {
    for (let j = 0; j < i; j++) {
      const r = pearson(cols[i], cols[j]), rho = spearman(cols[i], cols[j]);
      correlations.push({ x: name, y: schema.features[j].name, r, rho, suspicious: Math.max(Math.abs(r), Math.abs(rho)) >= .95 });
    }
  });
  const observations = rows.map(d => ({ d, group: dimensions(d) }));
  const conditional = Object.fromEntries(Object.keys(observations[0].group).map(key => [key, group(observations, r => r.group[key], items => ({
    actions: frequency(items.map(r => r.d.action)), alternatives: mean(items.map(r => r.d.offers.length)),
    completionHours: describe(items.map(({ d }) => d.outcome?.status === "completed" ? (d.outcome.time - d.time) / 3600 : null)),
    unresolved: items.filter(({ d }) => !d.outcome).length,
  }))]));
  return { version: 1, count: rows.length, actions: frequency(rows.map(d => d.action)), features, correlations, conditional };
}

// Connected components, not a concatenated key: a shared seed OR shared ancestral state binds two runs.
export function components(runs) {
  const parent = runs.map((_, i) => i), keys = new Map();
  function root(i) {
    while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; }
    return i;
  }
  runs.forEach((r, i) => {
    for (const key of [`seed:${r.seed}`, `group:${r.group}`, `run:${r.id}`, ...(r.parent ? [`run:${r.parent}`] : []),
      ...(r.stateHash ? [`state:${r.stateHash}`] : [])]) {
      if (keys.has(key)) parent[root(i)] = root(keys.get(key));
      keys.set(key, i);
    }
  });
  return Object.values(group(runs, (_, i) => root(i), rows => rows));
}

const first = block => Math.min(...block.map(r => r.ordinal));
const last = block => Math.max(...block.map(r => r.ordinal));
const trainingOnly = block => block.some(r => r.sampling.source !== "natural" || r.sampling.weight !== 1);

function grouped(rows, seed, chronological) {
  if (!rows.length || new Set(rows.map(r => r.id)).size !== rows.length ||
      rows.some(r => !id(r.id) || !id(r.seed) || !id(r.group) || chronological && !integer(r.ordinal)))
    throw new Error("Missing or duplicate grouping metadata");
  const groups = components(rows), ood = [], training = [], ordinary = [];
  for (const block of groups) {
    const sources = new Set(block.map(r => r.sampling.source));
    if (sources.has("ood") && sources.size > 1) throw new Error("OOD leakage into development");
    if (sources.has("ood")) ood.push(block);
    else if (trainingOnly(block)) training.push(block);
    else ordinary.push(block);
  }
  const sequence = chronological ? ordinary.sort((a, b) => first(a) - first(b)) : shuffled(ordinary, seed);
  return { groups, ood, training, sequence };
}

function fold(train, validation, extra, chronological, label) {
  if (!train.length || !validation.length) throw new Error(`Empty partition for ${label}`);
  const cutoff = chronological ? first(validation.flat()) : Infinity;
  if (chronological && last(train.flat()) >= cutoff) throw new Error("Chronological leakage");
  const eligible = block => !chronological || last(block) < cutoff;
  return { label, training: [...train, ...extra.filter(eligible)].flat(), validation: validation.flat(),
    excluded: extra.filter(block => !eligible(block)).flat() };
}

function groupedFolds(pool, extra, k, chronological, nested = false) {
  if (!Number.isInteger(k) || k < 2 || k > pool.length - Number(chronological)) throw new Error("Invalid grouped fold count");
  // Reserve room for the first inner prefix when possible, never borrow later runs for it.
  const initial = Math.min(pool.length - k, nested ? k + 1 : 1);
  const boundary = i => Math.max(initial + i, Math.floor((i + 1) * pool.length / (k + 1)));
  return Array.from({ length: k }, (_, i) => chronological ?
    fold(pool.slice(0, boundary(i)), pool.slice(boundary(i), boundary(i + 1)), extra, true, `forward-${i}`) :
    fold(pool.filter((_, j) => j % k !== i), pool.filter((_, j) => j % k === i), extra, false, `fold-${i}`));
}

export function developmentFolds(runs, design, seed, nested = false) {
  const chronological = design.split.method === "chronological", k = design.training.folds;
  const { ood, training, sequence } = grouped(runs, seed, chronological);
  if (ood.length) throw new Error("OOD leakage in development folds");
  if (sequence.length < k + Number(chronological)) return [];
  return groupedFolds(sequence, training, k, chronological, nested);
}

export function splitDataset(data, options = {}) {
  const { seed = "split", method = "random", fractions = [.6, .2, .2], folds = 5, holdout } = options;
  if (!id(seed) || !["random", "chronological", "kfold", "forward", "family", "personality", "population"].includes(method) ||
      !Array.isArray(fractions) || fractions.length !== 3 || fractions.some(p => !(p > 0 && p < 1)) ||
      Math.abs(sum(fractions) - 1) > 1e-8) throw new Error("Invalid grouped split");
  const chronological = method === "chronological" || method === "forward";
  const { groups, ood, training, sequence } = grouped(data.runs, seed, chronological);
  if (sequence.length < 3) throw new Error("At least three independent natural groups required");
  const members = runs => runs.map(r => r.id);
  const testCount = Math.min(sequence.length - 2, Math.max(1, Math.round(sequence.length * fractions[2])));
  const test = sequence.slice(-testCount), pool = sequence.slice(0, -testCount);
  const valCount = Math.min(pool.length - 1, Math.max(1, Math.round(sequence.length * fractions[1])));
  if (chronological && last(pool.flat()) >= first(test.flat())) throw new Error("Chronological leakage");
  let definitions;
  if (method === "kfold" || method === "forward") {
    definitions = groupedFolds(pool, training, folds, chronological);
  } else if (["family", "personality", "population"].includes(method)) {
    if (method === "population" ? !Array.isArray(holdout) || holdout.length !== 2 || !holdout.every(integer) || holdout[0] > holdout[1] : !id(holdout))
      throw new Error("Specify the held-out family or population range");
    const held = block => block.some(r => method === "family" ? r.family === holdout : method === "personality" ?
      r.decisions.some(d => d.personality === holdout) : r.population >= holdout[0] && r.population <= holdout[1]);
    if (training.some(held)) throw new Error("Targeted examples overlap held-out family");
    definitions = [fold(pool.filter(b => !held(b)), pool.filter(held), training, false, `${method}:${holdout}`)];
  } else definitions = [fold(pool.slice(0, -valCount), pool.slice(-valCount), training, chronological, method)];
  return freeze({ version: 1, dataset: digest(data), seed, method, fractions, grouping: ["seed", "group", "parent", "stateHash"],
    groups: groups.map(members), test: members(test.flat()), ood: members(ood.flat()),
    folds: definitions.map(f => ({ label: f.label, training: members(f.training), validation: members(f.validation), excluded: members(f.excluded) })) });
}

export function partition(data, split, fold = 0) {
  if (split.dataset !== digest(data)) throw new Error("Stale split manifest");
  const { training, validation, excluded } = split.folds[fold];
  const result = {}, seen = new Map();
  for (const [part, ids] of Object.entries({ training, validation, test: split.test, ood: split.ood })) {
    const set = new Set(ids), rows = data.runs.filter(r => set.has(r.id));
    if (rows.length !== ids.length || part !== "ood" && !rows.length) throw new Error(`Invalid ${part} membership`);
    for (const r of rows) {
      if (seen.has(r.id) || (r.sampling.source === "ood") !== (part === "ood") ||
          ["validation", "test"].includes(part) && (r.sampling.source !== "natural" || r.sampling.weight !== 1)) throw new Error("Sampling or split leakage");
      seen.set(r.id, part);
    }
    result[part] = rows;
  }
  const chronological = ["chronological", "forward"].includes(split.method);
  const delayed = new Set(excluded);
  if (delayed.size !== excluded.length) throw new Error("Duplicate excluded membership");
  for (const block of components(data.runs)) {
    if (new Set(block.map(r => seen.get(r.id))).size > 1) throw new Error("Trajectory leakage");
    if (chronological && block[0].sampling.source !== "ood" && trainingOnly(block) && last(block) >= first(result.validation)) {
      for (const r of block) if (seen.has(r.id) || !delayed.delete(r.id)) throw new Error("Invalid excluded membership");
    }
  }
  if (chronological && (last(result.training) >= first(result.validation) || last(result.validation) >= first(result.test)))
    throw new Error("Chronological leakage");
  if (delayed.size || split.method !== "forward" && seen.size + excluded.length !== data.runs.length) throw new Error("Incomplete split membership");
  return result;
}
