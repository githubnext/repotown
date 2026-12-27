import assert from "node:assert/strict";
import { availableParallelism } from "node:os";
import { parseArgs } from "node:util";
import { pareto, searchCandidates, searchSpace } from "../public/optimization-search.js";
import { bootstrap, group, mean, sum } from "../src/engine/experiment-statistics.js";
import { runTrials } from "./study.mjs";

const recipe = new URL("../public/cracktro/studies/cost-of-change.json", import.meta.url);
const analysis = { seed: "cost-of-change-v1", draws: 2000 };
const metrics = ["demand", "delivered", "open", "merges", "cost", "principal", "interest", "verification",
  "coordination", "comprehension", "maintenance", "added", "removed", "missed", "escaped", "failed",
  "requests", "reviews", "amplification", "propagationCost", "tokenCost", "implementation", "generated",
  "generatedMaintenance", "localEscapes", "dependencyGrowth", "cyclicCore", "violations", "unnecessary", "crossTeam", "duplicated"];
const map = (keys, fn) => Object.fromEntries(keys.map(key => [key, fn(key)]));

const factors = {
  topology: ["modular", "coupled"], boundary: ["stable", "leaky"], deployment: ["monolith", "distributed"],
  refactor: ["frequent", "deferred"], repayment: ["planned", "opportunistic"], reuse: ["shared", "duplicate"],
  governance: ["strong", "weak"], expertise: ["expert", "generalist"], alignment: ["aligned", "misaligned"],
  author: ["human", "agent"], ai: ["generation", "verification"], review: ["architectural", "unrestricted"],
  migration: ["incremental", "rewrite"], analysis: ["automated", "manual"], growth: ["simplify", "expand"],
  layout: ["mono", "multi"],
};
const crossed = ["topology", "layout", "deployment", "alignment"];
const anchor = {
  topology: "coupled", layout: "mono", deployment: "monolith", alignment: "aligned", boundary: "leaky",
  approach: "direct", refactor: "deferred", repayment: "opportunistic", reuse: "duplicate", governance: "weak",
  expertise: "generalist", author: "human", ai: "generation", review: "unrestricted", migration: "incremental",
  analysis: "manual", growth: "expand",
};

// Each cutoff has its own cache. Reusing a control never adds a replication.
function panel(steps, seeds, jobs, run) {
  const ids = new Map(), arms = {}, observations = {}, tapes = {};
  function arm(settings) {
    const config = { ...anchor, ...settings };
    const key = JSON.stringify(config, Object.keys(config).sort());
    if (!ids.has(key)) {
      const id = `a${ids.size}`;
      ids.set(key, id);
      arms[id] = config;
    }
    return ids.get(key);
  }
  async function collect() {
    const pending = Object.keys(arms).filter(id => !observations[id]);
    if (!pending.length) return;
    const design = { model: "./cost-of-change.js", steps, batchSteps: 1, seeds, arms: map(pending, id => arms[id]) };
    const rows = await run(design, recipe, jobs);
    const indexed = new Map();
    for (const { arm, seed, config, position, state } of rows) {
      const key = `${arm}:${seed}`;
      assert(Object.hasOwn(design.arms, arm) && seeds.includes(seed), `Unexpected trial ${key}`);
      assert(!indexed.has(key), `Duplicate trial ${key}`);
      assert.deepEqual(config, arms[arm], `Wrong config ${key}`);
      assert(position.step === steps && state.months === steps, `Wrong cutoff ${key}`);
      assert(typeof state.tape === "string" && state.tape.length && metrics.every(k => Number.isFinite(state[k])),
        `Invalid observation ${key}`);
      indexed.set(key, state);
    }
    for (const id of pending) observations[id] = seeds.map(seed => {
      const state = indexed.get(`${id}:${seed}`);
      assert(state, `Missing trial ${id}:${seed}`);
      const key = `${arms[id].regime}:${seed}`;
      const workload = { tape: state.tape, demand: state.demand };
      tapes[key] ??= workload;
      assert.deepEqual(workload, tapes[key], `Unmatched demand ${id}:${seed}`);
      return map(metrics, k => state[k]);
    });
  }
  return { arm, collect, observations, record: { steps, seeds, arms, tapes, observations } };
}

// Collapse the crossed cells *inside* each matched seed before resampling.
function compare(cells, split) {
  const first = cells[0].left;
  const effects = map(Object.keys(first[0]), k => {
    const series = side => first.map((_, i) => mean(cells.map(c => c[side][i][k])));
    const left = series("left"), right = series("right");
    const delta = right.map((value, i) => value - left[i]);
    return { left: mean(left), right: mean(right), delta: mean(delta),
      ci95: bootstrap(delta, `${analysis.seed}:${split}`, analysis.draws) };
  });
  return { n: first.length, effects };
}

function summarize(cells, split) {
  const pooled = compare(cells, split);
  const byRegime = group(cells, c => c.regime, rows => rows.length === cells.length ? pooled : compare(rows, split));
  return { ...pooled, byRegime };
}

async function contrasts(panel, regimes) {
  function plan(factor, fixed = {}) {
    const axes = crossed.includes(factor) ? crossed.filter(k => k !== factor) : [];
    const contexts = axes.reduce((rows, key) => rows.flatMap(row =>
      factors[key].map(level => ({ ...row, [key]: level }))), [{}]);
    const levels = factors[factor];
    const pairs = regimes.flatMap(regime => contexts.map(context => {
      const [left, right] = levels.map(value => panel.arm({ regime, ...context, ...fixed, [factor]: value }));
      return { regime, left, right };
    }));
    return { levels, pairs };
  }
  const plans = map(Object.keys(factors), k => plan(k, ["ai", "review"].includes(k) ? { author: "agent" } : {}));
  const sensitivity = [0.2, 0.8].map(awareness => ({ awareness, ...plan("analysis", { awareness }) }));
  await panel.collect();
  function report(plan) {
    const cells = plan.pairs.map(({ regime, left, right }) =>
      ({ regime, left: panel.observations[left], right: panel.observations[right] }));
    return { ...plan, ...summarize(cells, "development") };
  }
  return { contrasts: map(Object.keys(plans), k => report(plans[k])), sensitivity: sensitivity.map(report) };
}

const objectives = [
  { metric: "earlyDelivered", direction: "max", weight: 1 }, { metric: "delivered", direction: "max", weight: 1 },
  { metric: "escaped", direction: "min", weight: 2 }, { metric: "failed", direction: "min", weight: 2 },
  { metric: "maintenance", direction: "min", weight: 1 }, { metric: "principal", direction: "min", weight: 1 },
  { metric: "cost", direction: "min", weight: 1 }, { metric: "tokenCost", direction: "min", weight: 1 },
];
const spec = {
  parameters: {
    approach: { distribution: "choice", initial: "direct", values: ["direct", "adapter", "encapsulate"] },
    repayment: { distribution: "choice", initial: "opportunistic", values: ["opportunistic", "planned"] },
  },
  constraints: [], search: { algorithm: "grid", evaluations: 5, restarts: 1 }, seeds: { search: 173 }, objectives,
};

async function optimize(development, heldOut, regimes) {
  async function measure({ topologies, end, early }, parameters) {
    const cells = regimes.flatMap(regime => topologies.map(topology => {
      const config = { regime, topology, author: "agent", ...parameters };
      return { regime, topology, arm: end.arm(config), prefix: early.arm(config) };
    }));
    await end.collect();
    await early.collect();
    return cells.map(({ regime, topology, arm, prefix }) => ({
      regime, topology, arm, prefix, samples: end.observations[arm].map((s, i) =>
        ({ ...s, earlyDelivered: early.observations[prefix][i].delivered })),
    }));
  }
  let baseline, scales;
  const score = row => sum(objectives.map(({ metric, direction, weight }) =>
    (direction === "max" ? 1 : -1) * weight * (row[metric] - baseline[metric]) / scales[metric]));
  const samples = [];
  async function evaluate(parameters, { id }) {
    const cells = await measure(development, parameters);
    samples.push(cells);
    const meansOf = rows => map([...metrics, "earlyDelivered"], k => mean(rows.flatMap(c => c.samples.map(s => s[k]))));
    const means = meansOf(cells);
    baseline ??= means;
    scales ??= map(objectives.map(o => o.metric), k => Math.max(1, means[k]));
    return { id, parameters, means, score: score(means), byRegime: group(cells, c => c.regime, meansOf),
      arms: cells.map(({ samples: _samples, ...cell }) => cell) };
  }
  const space = searchSpace(spec);
  const reference = await evaluate(space.baseline, { id: 0 });
  const { history, stops } = await searchCandidates(spec, space, reference, evaluate);
  const front = rows => pareto(rows, objectives).map(r => r.id);
  const frontier = { pooled: front(history), byRegime: map(regimes, regime =>
    front(history.map(r => ({ id: r.id, means: r.byRegime[regime] })))) };
  // Freeze the best non-reference even on a loss. No test results enter the search.
  const finalist = history.slice(1).reduce((a, b) => b.score > a.score ? b : a);
  function comparison(left, right, split) {
    const scored = cell => cell.samples.map(s => ({ ...s, score: score(s) }));
    const cells = left.map((c, i) => ({ regime: c.regime, topology: c.topology, left: scored(c), right: scored(right[i]) }));
    return { ...summarize(cells, split), byTopology: group(cells, c => c.topology, rows => compare(rows, split)) };
  }
  const fit = comparison(samples[0], samples[finalist.id], "development");
  const control = await measure(heldOut, reference.parameters);
  const candidate = await measure(heldOut, finalist.parameters);
  return { spec, scales, history, stops, frontier, frozen: { id: finalist.id, parameters: finalist.parameters },
    development: fit, heldOut: comparison(control, candidate, "heldOut") };
}

export async function runCostStudy({ quick = false, months = quick ? 3 : 24, seeds = quick ? 1 : 8,
  jobs = Math.min(4, availableParallelism()) } = {}, run = runTrials) {
  const limits = { months: 24, seeds: 64, jobs: 64 };
  for (const [key, value] of Object.entries({ months, seeds, jobs }))
    assert(Number.isSafeInteger(value) && value >= 1 && value <= limits[key], `--${key} must be an integer in 1..${limits[key]}`);
  const regimes = quick ? ["churn"] : ["feature", "churn", "shocks", "repair"];
  const earlyMonths = Math.max(1, Math.floor(months / 4));
  function split(root, topologies) {
    const series = Array.from({ length: seeds }, (_, i) => root + i);
    const end = panel(months, series, jobs, run);
    const early = months === earlyMonths ? end : panel(earlyMonths, series, jobs, run);
    return { topologies, end, early };
  }
  const development = split(quick ? 11001 : 21001, ["modular", "coupled"]);
  const heldOut = split(quick ? 71001 : 81001, ["core", "plugin"]);
  const results = await contrasts(development.end, regimes);
  const optimization = await optimize(development, heldOut, regimes);
  const archive = ({ end, early, topologies }) => ({
    topologies, end: end.record, ...(early !== end && { early: early.record }),
  });
  return { quick, months, earlyMonths, regimes, analysis, ...results, optimization,
    trials: { development: archive(development), heldOut: archive(heldOut) } };
}

if (import.meta.main) {
  const { values } = parseArgs({ options: {
    quick: { type: "boolean" }, months: { type: "string" }, seeds: { type: "string" }, jobs: { type: "string" },
  } });
  const number = key => values[key] === undefined ? undefined : Number(values[key]);
  const { default: town } = await import("../public/engine/city.js");
  const result = await runCostStudy({ quick: values.quick, months: number("months"), seeds: number("seeds"), jobs: number("jobs") });
  console.log(JSON.stringify({ source: { commit: town.commit, node: process.version }, ...result }));
}
