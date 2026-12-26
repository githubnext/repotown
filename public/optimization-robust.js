import { frontier, group, sum } from "./engine/modules/experiment-statistics.js";
import { fields, freeze, whole } from "./engine/modules/playbooks/manifest.js";
import { clamp, fail, oneOf, random } from "./engine/modules/util.js";
import { searchCandidates } from "./optimization-search.js";

const features = ["mastery", "capacity", "workload", "pressure", "evidence"];
const benefits = ["expected", "worst", "cvar"];
const objectives = [...benefits, "regret", "variance", "regression"];
const families = ["global", "cohort", "conditional"];
const splits = ["development", "validation", "heldOut"];
const range = n => Array.from({ length: n }, (_, i) => i);
const record = (keys, f) => Object.fromEntries(keys.map(k => [k, f(k)]));
const best = (rows, score) => rows.reduce((a, b) => score(b) > score(a) ? b : a);
const positive = v => Number.isFinite(v) && v > 0;

export function validateRobust({ robust: r, panels, search }) {
  fields(r, ["mass", "shifts", "context", "cohort", "rules", "folds", "repeats", "looks",
    "alpha", "clip", "tail", "tolerance", "weights", "reference"], "robust");
  fields(search, ["algorithm", "evaluations", "restarts"], "race search");
  if (search.algorithm !== "grid") fail("A race requires a fixed grid");
  whole(search.evaluations, 1, 16, "race evaluations");
  whole(r.reference, 1, search.evaluations, "reference");
  if (!positive(r.alpha) || r.alpha >= 1 || !positive(r.clip) || !Number.isFinite(r.clip ** 2) ||
      !positive(r.tail) || r.tail > 1 || !Number.isFinite(r.tolerance) || r.tolerance < 0 || r.tolerance >= r.clip)
    fail("Invalid risk settings");
  fields(r.weights, objectives, "risk weights");
  const weights = Object.values(r.weights);
  if (!weights.some(positive) || weights.some(w => !Number.isFinite(w) || w < 0)) fail("Invalid risk weights");
  if (!Array.isArray(r.looks) || r.looks.at(-1) !== panels.development.replications ||
      !r.looks.every((n, i) => Number.isInteger(n) && n > (r.looks[i - 1] ?? 1))) fail("Invalid replication looks");
  whole(r.folds, 2, r.looks[0], "folds");
  whole(r.repeats, 2, 100, "repeats");
  fields(r.mass, splits, "mass");
  const check = (mass, panel) => {
    const size = panel.populations.length * panel.scenarios.length;
    if (!Array.isArray(mass) || mass.length !== size || !mass.every(positive) || !Number.isFinite(sum(mass)))
      fail("Expected positive mass per crossed stratum");
  };
  for (const split of splits) check(r.mass[split], panels[split]);
  if (!Array.isArray(r.shifts) || !r.shifts.length) fail("Expected development shifts");
  for (const mass of r.shifts) check(mass, panels.development);
  if (!Array.isArray(r.rules) || !r.rules.length || r.rules.length > 16) fail("Expected threshold rules");
  fields(r.context, splits.flatMap(s => panels[s].scenarios), "context");
  for (const rule of [r.cohort, ...r.rules]) {
    fields(rule, ["feature", "threshold"], "rule");
    oneOf(rule.feature, features, "observable feature");
    if (!Number.isFinite(rule.threshold)) fail("Invalid threshold");
    for (const split of splits) for (const scenario of panels[split].scenarios) {
      const context = r.context[scenario];
      fields(context, features, "observable context");
      if (!Object.values(context).every(Number.isFinite) || !Object.hasOwn(context, rule.feature))
        fail("Missing observable context");
    }
    if (new Set(panels.development.scenarios.map(s => r.context[s][rule.feature] < rule.threshold)).size !== 2)
      fail("Threshold must partition development scenarios");
  }
}

// The only interface to a decision is the published intake snapshot, never a cell or grade.
export function action({ rule = undefined, below = undefined, otherwise }, context) {
  if (!rule) return otherwise;
  oneOf(rule.feature, features, "observable feature");
  const value = context[rule.feature];
  if (!Number.isFinite(value)) fail("Missing observation");
  return value < rule.threshold ? below : otherwise;
}

// Weighted empirical lower tail, including exactly the needed fraction of the boundary atom.
export function risk(points, { tail, tolerance }) {
  const total = sum(points.map(p => p.weight));
  const average = rows => sum(rows.map(p => p.weight * p.delta)) / sum(rows.map(p => p.weight));
  const expected = average(points);
  const worst = Math.min(...Object.values(group(points, p => p.stratum, average)));
  let remaining = tail * total, loss = 0;
  for (const p of [...points].sort((a, b) => a.delta - b.delta)) {
    const take = Math.min(remaining, p.weight);
    loss += take * p.delta;
    remaining -= take;
    if (!remaining) break;
  }
  const integrate = f => sum(points.map(p => p.weight * f(p.delta))) / total;
  return { expected, worst, cvar: loss / (tail * total), regret: integrate(d => Math.max(0, -d)),
    variance: integrate(d => (d - expected) ** 2), regression: integrate(d => Number(d < -tolerance)) };
}

function utility(values, weights) {
  const score = sum(objectives.map(k => (benefits.includes(k) ? 1 : -1) * (weights[k] ?? 0) * values[k]));
  if (!Number.isFinite(score)) fail("Nonfinite risk score");
  return score;
}

// Simultaneous finite-look DKW bands on primitive arm × stratum CDFs also
// cover every fixed routing of those arms. See the ODD for the integration bounds.
function radius(r, arms, n) {
  const tests = arms * r.mass.development.length * r.looks.length;
  const e = Math.sqrt(Math.log(2 * tests / r.alpha) / (2 * n)), b = r.clip;
  const bounds = { expected: 2 * b, worst: 2 * b, cvar: 2 * b / r.tail, regret: b, variance: 6 * b ** 2, regression: 1 };
  return e * sum(objectives.map(k => bounds[k] * (r.weights[k] ?? 0)));
}

function catalog(ids, r) {
  const policies = ids.slice(1).map(otherwise => ({ family: "global", otherwise }));
  for (const rule of [r.cohort, ...r.rules]) {
    const family = rule === r.cohort ? "cohort" : "conditional";
    for (const below of ids) for (const otherwise of ids) {
      if (below !== otherwise) policies.push({ family, rule, below, otherwise });
    }
  }
  return policies.map((p, id) => ({ ...p, id }));
}

function points(rows, policy, mass) {
  return rows.map(({ stratum, context, values }) => ({
    stratum, weight: mass[stratum], delta: values[action(policy, context)].score - values[0].score,
  }));
}

function evaluate(rows, policies, r, mass = r.mass.development) {
  return policies.map(policy => {
    const data = points(rows, policy, mass);
    const raw = risk(data, r);
    const bounded = risk(data.map(p => ({ ...p, delta: clamp(p.delta, -r.clip, r.clip) })), r);
    return { policy, raw, bounded, score: utility(bounded, r.weights) };
  });
}

function winners(results) {
  return record(families, family => best(results.filter(p => p.policy.family === family), p => p.score));
}

function crossValidate(rows, policies, spec) {
  const { robust: r } = spec, folds = [];
  const run = (train, test, label) => {
    const choices = winners(evaluate(train, policies, r));
    const results = record(families, family => {
      const { policy, raw } = choices[family];
      const held = risk(points(test, policy, r.mass.development), r);
      return { id: policy.id, train: raw.expected, test: held.expected, gap: raw.expected - held.expected };
    });
    folds.push({ ...label, results });
  };
  // The pilot size is fixed before racing. Never let a test fold affect
  // candidate generation, elimination, sample size, or a training draw.
  for (let repeat = 0; repeat < r.repeats; repeat++) {
    const rng = random(JSON.stringify([spec.seeds.analysis, "cv", repeat]));
    const order = range(r.looks[0]);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (let fold = 0; fold < r.folds; fold++) {
      const blocks = order.filter((_, i) => i % r.folds === fold);
      const held = new Set(blocks);
      const train = rows.filter(p => !held.has(p.cell.replicate)), test = rows.filter(p => held.has(p.cell.replicate));
      run(train, test, { repeat, fold, blocks });
      if (!repeat) for (const stratum of range(r.mass.development.length)) {
        run(train.filter(p => p.stratum !== stratum), test.filter(p => p.stratum === stratum), { stratum, fold, blocks });
      }
    }
  }
  return folds;
}

function sensitivity(rows, vectors, results, spec) {
  const { robust: r } = spec;
  const baseline = vectors[0].parameters;
  const key = JSON.stringify;
  const scores = [0, ...results.filter(p => p.policy.family === "global").map(p => p.raw.expected)];
  const interactions = vectors.flatMap(({ id, parameters }) => {
    const names = Object.keys(baseline).filter(k => key(parameters[k]) !== key(baseline[k]));
    if (names.length !== 2) return [];
    const singles = names.map(k => vectors.findIndex(v => key(v.parameters) === key({ ...baseline, [k]: parameters[k] })));
    return singles.includes(-1) ? [] : [{ id, names, singles, effect: scores[id] - sum(singles.map(i => scores[i])) }];
  });
  const tradeoffs = record(objectives, k => best(results, p => p.bounded[k] * (benefits.includes(k) ? 1 : -1)).policy.id);
  const shifts = r.shifts.map(mass => {
    const shifted = evaluate(rows, results.map(p => p.policy), r, mass);
    return { winners: winners(shifted), scores: shifted.map(p => p.score) };
  });
  const pareto = frontier(results, p => [-p.raw.expected, -p.raw.cvar]).map(p => p.policy.id);
  const nominal = winners(results);
  return { interactions, tradeoffs, shifts, pareto, winners: record(families, f => nominal[f].policy.id) };
}

export async function generalize(identity, space, cells, measure, trials, compare) {
  const { spec } = identity, r = spec.robust;
  const { history: vectors } = await searchCandidates(spec, space, { id: 0, parameters: space.baseline, score: 0 },
    (parameters, { id }) => ({ id, parameters, score: 0 }));
  if (!vectors[r.reference]) fail("Reference vector not in feasible grid");
  const policies = catalog(range(vectors.length), r);
  const makeRows = split => cells[split].map((cell, index) => ({ cell, index, context: r.context[cell.scenario],
    stratum: index % r.mass[split].length, values: [] }));
  async function collect(split, rows, active) {
    const needed = rows.map(row => new Set([0, ...active.map(p => action(p, row.context))]));
    for (const { id, parameters } of vectors) {
      const users = rows.filter((_, i) => needed[i].has(id));
      if (!users.length) continue;
      const grades = await measure(split, parameters, id, users.map(p => p.index));
      users.forEach((row, i) => { row.values[id] = grades[i]; });
    }
  }
  const rows = makeRows("development"), race = [];
  let active = policies, pilot, folds, analysis, selected, stop = "budget", n = 0;
  for (const look of r.looks) {
    const width = r.mass.development.length;
    await collect("development", rows.slice(n * width, look * width), active);
    n = look;
    const sample = rows.slice(0, n * width);
    const results = evaluate(sample, active, r);
    if (!pilot) {
      pilot = results;
      folds = crossValidate(sample, policies, spec);
      analysis = sensitivity(sample, vectors, results, spec);
    }
    selected = winners(results);
    const halfWidth = radius(r, vectors.length - 1, n);
    const eliminated = results.filter(p => p.score + halfWidth < selected[p.policy.family].score - halfWidth);
    const removed = new Set(eliminated.map(p => p.policy.id));
    active = active.filter(p => !removed.has(p.id));
    race.push({ n, halfWidth, eliminated: [...removed], remaining: active.length,
      scores: results.map(({ policy, score }) => ({ id: policy.id, score })) });
    if (active.length === families.length) { stop = "separated"; break; }
  }
  const global = pilot.filter(p => p.policy.family === "global");
  const frozen = freeze({
    reference: global.find(p => p.policy.otherwise === r.reference).policy,
    expected: best(global, p => p.raw.expected).policy,
    ...record(families, f => selected[f].policy),
  });
  const panels = {};
  for (const split of splits) {
    const mass = r.mass[split];
    const panel = split === "development" ? rows.slice(0, r.looks[0] * mass.length) : makeRows(split);
    if (split !== "development") await collect(split, panel, Object.values(frozen));
    panels[split] = record(Object.keys(frozen), name => {
      const policy = frozen[name], data = points(panel, policy, mass);
      const ids = panel.map(p => action(policy, p.context));
      const comparison = compare(spec, panel.map(p => p.cell), panel.map(p => p.values[0]),
        panel.map((p, i) => p.values[ids[i]]), mass);
      const distribution = risk(data, r);
      const gap = split === "development" ? 0 : panels.development[name].distribution.expected - distribution.expected;
      return { ...comparison, distribution, gap, deltas: data.map(p => p.delta), ids };
    });
  }
  return { ...identity, vectors: vectors.map(({ id, parameters }) => ({ id, parameters })), pilot, folds, analysis, race, stop,
    trials, proposal: { status: "review only", frozen, panels } };
}
