import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import "../public/cracktro/sim.js";
import recipe from "../public/cracktro/studies/monoculture.json" with { type: "json" };
import { scenarioGenerator } from "../public/forecast/sampling.js";
import { monoculture, monocultureConfig } from "../src/engine/ecosystem/monoculture.js";
import { commonCause, domains } from "../src/engine/technology.js";
import { binaryContrast, binaryDesign, bootstrap, frontier, mean, percentile, sum } from "../src/engine/experiment-statistics.js";
import { isMain } from "../src/is-main.mjs";
import { abc, historyMatch, posterior } from "./empirical/inference.mjs";
import { fingerprint, observe } from "./empirical/telemetry.mjs";

const { seeds, arms, steps, experiment: design, calibration: spec } = recipe;
const map = (keys, fn) => Object.fromEntries(keys.map(k => [k, fn(k)]));
const endpoints = ["loss", "peakLoss", "shortfall", "affected", "saturated", "delivered", "spent", "operating",
  "efficiency", "backlog", "open", "hhi", "evidenceHHI", "effective", "mistakes", "escaped"];
const average = (rows, keys = endpoints) => map(keys, k => mean(rows.map(r => r[k])));
const estimate = values => ({ n: values.length, mean: mean(values), ci95: bootstrap(values, design.bootstrap, design.draws) });

// The laboratory observes independently marked paired challenges, never a
// resource's latent draw. Separate organizations in the source-only probe.
export function audit(point, seed) {
  const miss = commonCause(seed, point.intensity, point.evidenceShare);
  const events = [], coverage = ["stack-audit", "source-audit"];
  const a = map(domains, () => "a"), b = { ...map(domains, () => "b"), dataset: "a", rubric: "a" };
  for (let i = 0; i < spec.pairs; i++) {
    const week = 1 + i * 13;
    const first = miss(a, "A", week, `first:${i}`);
    for (const type of coverage) {
      const same = type === "stack-audit", id = `${type}:${i}`;
      const second = miss(same ? a : b, same ? "A" : "B", week, id);
      events.push({ id, type, at: i, accepted: Number(first && second), objects: [{ kind: "review", id }] });
    }
  }
  const log = observe({ version: 1, source: recipe.id, start: 0, end: spec.pairs, events, coverage }, spec.lens, seed);
  const data = fingerprint(log, Object.keys(spec.observables));
  return map(Object.keys(data), k => [mean(data[k])]);
}

function fit(truth) {
  const windows = spec.windows.map(seed => audit(truth, seed));
  const observed = map(Object.keys(spec.observables), k => windows.flatMap(w => w[k]));
  const history = historyMatch(spec, observed, audit);
  const result = abc(spec, observed, history, audit);
  assert.equal(result.status, "complete", `Incomplete calibration after ${result.attempts} proposals`);
  const population = posterior(result.particles, spec.parameters);
  const recovery = map(Object.keys(truth), k => {
    const { interval, mean } = population.marginals[k];
    return { error: mean - truth[k], covered: interval[0] <= truth[k] && interval[2] >= truth[k] };
  });
  return { truth, observed, recovery, retained: history.nroy.length, attempts: result.attempts,
    generations: result.populations.map(({ ess, distinct, tolerance }) => ({ ess, distinct, tolerance })), ...population };
}

// Replay completed incidents only. Never feed pivotal roots back into the enterprise.
export function largestCorrelatedIncident(events, config, seed) {
  const { intensity, evidenceShare } = monocultureConfig(config);
  const miss = commonCause(seed, intensity, evidenceShare);
  const clusters = new Map();
  let largest = { week: null, repositories: 0, value: 0 };
  for (const event of events) {
    if (event.type !== "incident") continue;
    const delivery = events[event.parents[0] - 1];
    if (!delivery.automatic) continue;
    const pivotal = new Set();
    for (const id of delivery.materials) {
      const { materials, role, org, changed } = events[id - 1];
      const bill = events[materials[0] - 1].dependencies;
      assert.ok(miss(bill, org, event.at, `${event.subject}:${role}`, changed, pivotal));
    }
    for (const root of pivotal) {
      const key = `${event.at}:${root}`;
      if (!clusters.has(key)) clusters.set(key, { sites: new Set(), value: 0 });
      const cluster = clusters.get(key);
      cluster.sites.add(event.repo);
      cluster.value += event.value;
      if (cluster.sites.size > 1 && cluster.value > largest.value) {
        largest = { week: event.at, repositories: cluster.sites.size, value: cluster.value };
      }
    }
  }
  return largest;
}

function trial(config, seed, trace = false) {
  const model = monoculture(seed, config, trace);
  let prefix;
  for (let week = 1; week <= steps; week++) {
    model.advance();
    if (week === steps / 2) prefix = model.measures();
  }
  const row = model.measures(), { path, conditional, layers, pairs, events } = model.report();
  assert.equal(row.week, steps);
  assert.equal(row.offered, row.delivered + row.backlog);
  assert.equal(row.mistakes, row.caught + row.escaped);
  assert.equal(row.escaped, row.closed + row.open);
  assert.ok(row.spent <= row.offered * (config.budget ?? 16));
  assert.ok(Object.values(row).every(Number.isFinite));
  const next = mean(path.slice(steps / 2).map(w => Number(w.affected.length > 1)));
  return { seed, ...row, ...(seed === seeds[0] && { layers, conditional, pairs }),
    ...(trace && { largestCorrelated: largestCorrelatedIncident(events, config, seed) }),
    prefix: { hhi: prefix.hhi, evidenceHHI: prefix.evidenceHHI, overlap: prefix.overlap,
    next }, quarters: path.filter(w => !(w.week % 13)).map(w => [w.delivered, w.spent, w.total, w.open]) };
}

export function paired(rows, base, expected = seeds) {
  assert.equal(new Set(expected).size, expected.length);
  for (const sample of [rows, base]) assert.deepEqual(sample.map(r => r.seed), expected);
  rows.forEach((r, i) => assert.equal(r.offered, base[i].offered));
  const effects = map(endpoints, k => estimate(rows.map((r, i) => r[k] - base[i][k])));
  return Object.assign(effects, {
    resiliencePerCredit: effects.spent.mean > 0 ? -effects.shortfall.mean / effects.spent.mean : null });
}

function prediction(rows) {
  const train = rows.filter(r => design.crossSeeds.includes(r.seed)).map(r => r.prefix);
  const test = rows.filter(r => !design.crossSeeds.includes(r.seed)).map(r => r.prefix);
  const baseline = mean(train.map(r => r.next));
  return map(["constant", "hhi", "evidenceHHI", "overlap"], k => {
    const x = r => k === "constant" ? 0 : r[k];
    const center = mean(train.map(x));
    const slope = k === "constant" ? 0 : sum(train.map(r => (x(r) - center) * (r.next - baseline))) /
      sum(train.map(r => (x(r) - center) ** 2));
    const error = test.map(r => (baseline + slope * (x(r) - center) - r.next) ** 2);
    return { slope, rmse: Math.sqrt(mean(error)), n: test.length };
  });
}

function experiments() {
  const panel = map(Object.keys(arms), name => seeds.map(seed => trial(arms[name], seed, true)));
  const summary = map(Object.keys(panel), name => ({ means: average(panel[name]),
    vsStandard: paired(panel[name], panel.Standard) }));
  const breadth = design.breadth.map(stacks => seeds.map(seed => trial({ stacks, budget: design.throughputBudget }, seed)));
  const ladder = breadth.map((rows, i) => {
    assert.ok(rows.every(r => !r.backlog));
    return { stacks: design.breadth[i], means: average(rows), vsOne: paired(rows, breadth[0]),
      marginal: i ? paired(rows, breadth[i - 1]) : null };
  });
  const names = design.factorial;
  const cells = binaryDesign(names, map(names, () => [0, 1]));
  const blocks = design.crossSeeds.map(seed => cells.map(c => trial(c, seed)));
  const effects = names.flatMap((a, i) => names.slice(i).map(b => ({ a, b,
    ...map(["shortfall", "spent"], k => estimate(blocks.map(block => binaryContrast(block, names, a, b, r => r[k])))) })));
  const environment = binaryDesign(Object.keys(design.environment), design.environment).map(config => {
    const sample = arm => design.crossSeeds.map(seed => trial({ ...arms[arm], ...config }, seed));
    const a = sample("Independent"), b = sample("Standard");
    const contrast = paired(a, b, design.crossSeeds);
    return { config, independent: average(a), standard: average(b), shortfall: contrast.shortfall,
      resiliencePerCredit: contrast.resiliencePerCredit };
  });
  const insurance = paired(panel.Reserve, panel.Rebuild);
  return { panel, summary, primary: paired(panel.Independent, panel[recipe.reference]),
    ladder, minimum: ladder.find(r => r.vsOne.shortfall.ci95[1] < 0)?.stacks ?? null,
    insurance, forecastCheck: prediction(Object.values(panel).flat()), effects, environment };
}

function scenarios(mixture, seed, heldOut) {
  const factor = values => ({ kind: "empirical", values, uncertainty: "aleatory" });
  const generator = scenarioGenerator({ mixture, sampling: { seed, method: "monteCarlo", points: design.points },
    factors: { size: factor([4, 8, 12]), adoption: factor([60, 80, 100]), turnover: factor([8, 13, 26]) } });
  return generator.block(0).map(({ model, seeds, inputs }) => ({ seed: seeds.exogenous, particle: model.id,
    config: { ...model.config, ...inputs({}), heldOut: Number(heldOut),
      intensity: Math.min(100, model.config.intensity + (heldOut ? 20 : 0)) } }));
}

function forecast(mixture) {
  const candidates = { ...arms, Guarded: { strategy: "guarded" }, Dual: { stacks: 2 }, Triple: { stacks: 3 } };
  function evaluate(name, cases) {
    const rows = cases.map(({ config, seed }) => trial({ ...candidates[name], ...config }, seed));
    const delivery = mean(rows.map(r => r.delivered / r.offered));
    const metrics = average(rows);
    const feasible = delivery >= design.minimumDelivery && metrics.hhi <= design.maximumHHI &&
      metrics.effective >= design.minimumEffective;
    const sorted = rows.map(r => r.shortfall).sort((a, b) => a - b);
    return { name, feasible, delivery, ...metrics, prediction90: [.05, .95].map(q => percentile(sorted, q)) };
  }
  const training = scenarios(mixture, design.train, false);
  const scores = design.candidates.map(name => evaluate(name, training));
  const efficient = frontier(scores.filter(r => r.feasible), r => [-r.efficiency, r.shortfall, r.spent]);
  const selected = efficient.slice().sort((a, b) => a.shortfall - b.shortfall || a.spent - b.spent)[0]?.name ?? null;
  const test = scenarios(mixture, design.test, true);
  assert.ok(test.every(row => !training.some(r => row.seed === r.seed)));
  const heldOut = [...new Set([selected, "Standard", recipe.reference, "Independent", "Rebuild", "Reserve"])]
    .filter(Boolean).map(name => evaluate(name, test));
  return { training, scores, frontier: efficient.map(r => r.name), selected, test, heldOut };
}

if (isMain(import.meta.url)) {
  const calibration = [15, 75].map(intensity => fit({ intensity, evidenceShare: 40 }));
  const results = { id: recipe.id, calibration, ...experiments(), forecast: forecast(calibration[1].mixture) };
  const json = JSON.stringify(results, (_, v) => {
    if (typeof v !== "number") return v;
    assert.ok(Number.isFinite(v));
    return Number(v.toFixed(6));
  });
  await writeFile(new URL("../spec/empirical/monoculture-results.json", import.meta.url), json + "\n");
  console.log(results.primary.peakLoss, results.minimum, results.forecast.selected);
}
