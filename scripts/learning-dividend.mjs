import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { centralization } from "../src/engine/centralization.js";
import { learningPolicies } from "../src/engine/automation-learning.js";
import { binaryContrast, binaryDesign, mean } from "../src/engine/experiment-statistics.js";
import { matchedEstimate } from "../src/engine/ownership-analysis.js";
import baseline from "../public/cracktro/studies/ownership-surface.json" with { type: "json" };
import confirmation from "../spec/empirical/centralization-confirmation.json" with { type: "json" };

const strategies = ["Local", "Templates", "Reusable", "CAO", "Hybrid"];
const horizons = [12, 24, 36, 60];
const screen = [701, 702, 703, 704];
const factors = ["shared", "execution", "targeting", "specialists", "sharing", "automate", "memory", "improvement"];
const inputs = {
  recurrence: [0, 25, 50, 75, 100], transfer: [0, 25, 50, 75, 100], halfLife: [0, 4, 13, 52, -1],
  diversity: [1, 10], turnover: [0, 40], evolution: [0, 60], quality: [25, 100], heterogeneity: [0, 95],
  frequency: [1, 24], sharedFailure: [0, 30, 100], misleading: [0, 50, 100],
};
const optimistic = { recurrence: 100, diversity: 1, quality: 100, transfer: 100, halfLife: -1,
  trust: 100, misleading: 0, turnover: 0, evolution: 0, canary: 0 };
const output = new URL("../spec/empirical/learning-results.json", import.meta.url);
const surface = new URL("../public/cracktro/studies/learning-surface.json", import.meta.url);
const thresholds = new URL("../spec/empirical/learning-thresholds.json", import.meta.url);
const risk = new URL("../spec/empirical/learning-risk.json", import.meta.url);
const axes = ["recurrence", "transfer", "halfLife"];
const map = (keys, f) => Object.fromEntries(keys.map(key => [key, f(key)]));
const average = (rows, key) => mean(rows.map(r => r[key]));
const round = (_, x) => typeof x === "number" ? Number(x.toFixed(4)) : x;

function design() {
  const tasks = [];
  for (const start of ["greenfield", "migration"]) for (const estimand of ["equivalent", "native"])
    tasks.push({ name: "main", settings: { repositories: 100, start, estimand }, seeds: baseline.seeds,
      policies: learningPolicies, strategies, horizons });
  for (const repositories of [10, 1000, 10000])
    tasks.push({ name: "scale", settings: { repositories, staff: Math.max(1, repositories / 100),
      start: "greenfield", estimand: "equivalent" }, seeds: baseline.seeds.slice(0, 2),
    policies: ["none", "enterprise"], strategies: ["Local", "CAO"], horizons });
  for (const [axis, levels] of Object.entries(inputs)) for (const value of levels) {
    const external = ["heterogeneity", "frequency", "sharedFailure"].includes(axis);
    tasks.push({ name: "screen", axis, value, settings: { repositories: 100, ...(external && { [axis]: value }) },
      learning: external ? {} : { [axis]: value }, seeds: screen, policies: ["none", "enterprise"],
      strategies: ["Local", "CAO", "Hybrid"], horizons: [36] });
  }
  for (const repositories of [50, 100, 200, 400]) for (const staff of [1, 2, 4])
    tasks.push({ name: "staff", settings: { repositories, staff, estimand: "native" },
      seeds: baseline.screenSeeds, policies: ["none", "enterprise", "platform"], strategies: ["CAO", "Hybrid"], horizons: [12] });
  for (const start of ["migration", "greenfield"])
    tasks.push({ name: "optimistic", settings: { repositories: 100, start, frequency: 35, heterogeneity: 0 },
      learning: optimistic, seeds: [1101, 1102, 1103, 1104], policies: ["none", "personal", "enterprise", "continuous"],
      strategies: ["Local", "Reusable", "CAO", "Hybrid"], horizons: [36] });
  tasks.push({ name: "factorial", seeds: [1201, 1202, 1203, 1204], settings: { repositories: 20,
    frequency: 20, estimand: "native" }, horizons: [24] });
  return tasks;
}

function run(seed, settings, months) {
  const model = centralization(seed, settings), path = [];
  for (let month = 1; month <= months.at(-1); month++) {
    const r = model.step();
    if (months.includes(month)) {
      assert(Object.values(r).every(Number.isFinite));
      path.push(r);
    }
  }
  return path;
}

// Recheck crossings on the original populations, not just the screen:
// the sign of the 100-repository control differs between the two panels.
function boundaries() {
  const tasks = [];
  for (const axis of axes) for (const value of inputs[axis]) {
    const learning = { [axis]: value };
    for (const start of ["greenfield", "migration"])
      tasks.push({ name: "threshold", settings: { repositories: 100, start }, learning,
        seeds: baseline.seeds, policies: ["enterprise"], strategies, horizons: [36] });
    for (const repositories of [100, 200])
      tasks.push({ name: "capacity", settings: { repositories, estimand: "native", staff: 1 }, learning,
        seeds: baseline.screenSeeds, policies: ["enterprise"], strategies: ["CAO", "Hybrid"], horizons: [12] });
  }
  for (const repositories of [1000, 10000]) for (const level of ["low", "high"]) {
    const learning = level === "low" ? { recurrence: 0, transfer: 0, halfLife: 0 } :
      { recurrence: 100, transfer: 100, halfLife: -1 };
    tasks.push({ name: "corner", settings: { repositories, staff: repositories / 100 }, learning,
      seeds: baseline.seeds.slice(0, 2), policies: ["enterprise"], strategies: ["Local", "CAO"], horizons: [36] });
  }
  return tasks;
}

// Re-open the original high-upkeep migration panel as a sensitivity study,
// not a fresh holdout. At the first losing risk level for Hybrid, vary one
// learning mechanism at a time on the same 32 enterprises.
function releaseRisk() {
  const tasks = [], controls = new Map();
  for (const [index, { settings, month }] of confirmation.results.entries()) {
    // Local never uses a shared release. Hold its original cost fixed even
    // when the policy being studied makes documentation very expensive.
    const { sharedFailure, ...local } = settings;
    const key = JSON.stringify([local, month]);
    if (!controls.has(key)) controls.set(key, confirmation.population.map(seed => run(seed, local, [month])[0].benefit));
    const task = { name: "risk", index, settings, seeds: confirmation.population, horizons: [month],
      control: controls.get(key), policies: ["enterprise"], strategies: ["Local", "Reusable", "CAO", "Hybrid"] };
    tasks.push(task);
    if (settings.frequency === 24 && sharedFailure === 30)
      for (const axis of axes) for (const value of inputs[axis])
        tasks.push({ ...task, learning: { [axis]: value }, strategies: ["Local", "Hybrid"] });
  }
  return tasks;
}

function threshold(task) {
  const { settings, learning, seeds, horizons, strategies } = task;
  const rows = map(strategies, strategy => seeds.map(seed => run(seed, { ...settings, strategy,
    learning: { ...learning, policy: "enterprise" } }, horizons)[0]));
  return map(strategies, strategy => {
    const sample = rows[strategy];
    const deltas = sample.map((r, i) => {
      const ref = rows[strategies[0]][i];
      assert.equal(r.demand, ref.demand);
      if (settings.estimand !== "native") assert.equal(r.potential, ref.potential);
      return r.benefit - ref.benefit;
    });
    const pass = average(sample, "saturation") >= 0 && average(sample, "saturation") <= .9 &&
      average(sample, "uninstalled") + average(sample, "unsupported") <= settings.repositories * .1 &&
      average(sample, "backlog") < (settings.staff ?? 1) * 40;
    const previous = task.name === "risk" && confirmation.results[task.index].results[strategy].deltas;
    return { ...matchedEstimate(deltas), deltas, pass, net: average(sample, "benefit"),
      ...(previous && { change: matchedEstimate(deltas.map((x, i) => x - previous[i])),
        vsOriginalLocal: matchedEstimate(sample.map((r, i) => r.benefit - task.control[i])) }) };
  });
}

function factorial({ seeds, settings, horizons }) {
  const cells = binaryDesign(factors);
  const paths = seeds.map(seed => cells.map(c => {
    const strategy = c.shared ? "Reusable" : "Local";
    return run(seed, { ...settings, strategy, execution: c.execution ? "platform" : "local",
      targeting: c.targeting ? "platform" : "local", learning: { policy: c.sharing ? "enterprise" : "repository",
        ...map(["specialists", "automate", "memory", "improvement"], k => Number(c[k])) } }, horizons)[0].benefit;
  }));
  const estimate = f => matchedEstimate(paths.map(f));
  const weights = [1, 7, 21, 35, 35, 21, 7, 1];
  const shapley = map(factors, name => {
    const mask = 1 << factors.indexOf(name);
    return estimate(path => path.reduce((sum, x, i) => {
      if (i & mask) return sum;
      const n = Object.values(cells[i]).filter(Boolean).length;
      return sum + (path[i + mask] - x) / (8 * weights[n]);
    }, 0));
  });
  const total = estimate(path => path.at(-1) - path[0]);
  assert(Math.abs(Object.values(shapley).reduce((s, r) => s + r.mean, 0) - total.mean) < 1e-6);
  return { factors, paths, shapley, total, contrasts: map(factors, a =>
    map(factors.slice(factors.indexOf(a)), b => estimate(path => binaryContrast(path, factors, a, b, x => x)))) };
}

function analyze(task) {
  if (task.name === "factorial") return factorial(task);
  if (["threshold", "capacity", "corner", "risk"].includes(task.name)) return threshold(task);
  const { settings, policies, strategies, seeds, horizons } = task;
  assert.equal(new Set(seeds).size, seeds.length);
  const arms = policies.flatMap(policy => strategies.map(strategy => `${strategy} ${policy}`));
  const runs = map(arms, arm => {
    const [strategy, policy] = arm.split(" ");
    return seeds.map(seed => run(seed, { ...settings, strategy, learning: { ...task.learning, policy } }, horizons));
  });
  return horizons.map((month, t) => {
    const archived = ["main", "scale"].includes(task.name) && baseline.scale.find(r => r.month === month &&
      r.settings.start === settings.start && r.settings.estimand === settings.estimand &&
      r.settings.repositories === settings.repositories);
    const rows = map(arms, arm => runs[arm].map(path => path[t]));
    const base = rows[arms[0]];
    const results = map(arms, arm => {
      const [strategy, policy] = arm.split(" ");
      const sameOwner = rows[`${strategy} none`], samePolicy = rows[`${strategies[0]} ${policy}`];
      const paired = rows[arm].map((r, i) => {
        assert.equal(r.month, month);
        for (const key of ["workforce", "demand", ...(settings.estimand === "native" ? [] : ["attempts", "potential"])])
          assert.equal(r[key], base[i][key]);
        const learning = r.benefit - sameOwner[i].benefit, ownership = r.benefit - samePolicy[i].benefit;
        if (archived && policy === "none")
          assert(Math.abs(ownership - archived.results[strategy].deltas[i]) <= .000051, `Baseline drift: ${arm} ${month}`);
        return { learning, ownership, net: r.benefit, product: r.product - sameOwner[i].product,
          avoided: sameOwner[i].investigationHours - r.investigationHours, investment: r.investment,
          uncovered: r.uninstalled + r.unsupported, backlog: r.backlog, liability: r.liability, saturation: r.saturation,
          recovered: Number(r.planned > 0 && r.migrated === r.planned && ownership > 0),
          incorrect: r.incorrect, applications: r.applications, transfers: r.transfers, downtime: r.knowledgeDowntime,
          exposure: r.repoHours, duplicateHours: r.duplicateHours, useful: r.useful, improvements: r.workerVersions };
      });
      const means = map(Object.keys(paired[0]), k => average(paired, k));
      return { ...means, learningCI: matchedEstimate(paired.map(x => x.learning)).ci95,
        ownershipCI: matchedEstimate(paired.map(x => x.ownership)).ci95, netBySeed: paired.map(x => x.net),
        marginalReturn: means.investment ? means.learning / (60 * means.investment) : null,
        sustainable: means.saturation >= 0 && means.saturation <= .9 && means.uncovered <= .1 * settings.repositories &&
          means.backlog < 40 * (settings.staff ?? 1) };
    });
    return { month, results };
  });
}

async function collect(jobs, tasks) {
  const results = [];
  let next = 0;
  const workers = Array.from({ length: jobs }, () => new Worker(new URL(import.meta.url), { workerData: true }));
  try {
    await Promise.all(workers.map(async worker => {
      while (next < tasks.length) {
        const index = next++, task = tasks[index];
        const result = await new Promise((resolve, reject) => {
          const fail = error => reject(error);
          worker.once("error", fail);
          worker.once("message", value => { worker.off("error", fail); resolve(value); });
          worker.postMessage(task);
        });
        results[index] = { ...task, result };
        console.error(index + 1, tasks.length, task.name);
      }
    }));
  } finally {
    await Promise.all(workers.map(w => w.terminate()));
  }
  return JSON.stringify(results, round) + "\n";
}

function publish(data, check) {
  const panels = JSON.parse(data);
  const compact = panels.filter(t => t.name === "main").map(({ settings, seeds, result }) => ({
    ...settings, seeds, months: result.map(({ month, results }) => ({ month,
      changes: map(Object.keys(results), arm => [results[arm].learning, results[arm].ownership]) })),
  }));
  for (const [url, text] of [[output, data], [surface, JSON.stringify(compact) + "\n"]]) {
    if (check) assert(text === readFileSync(url, "utf8"), `Archive drift: ${url}`);
    else writeFileSync(url, text);
  }
}

if (!isMainThread && workerData) parentPort.on("message", task => parentPort.postMessage(analyze(task)));
else if (import.meta.main) {
  if (process.argv[2] === "--surface") publish(readFileSync(output, "utf8"), false);
  else {
    const jobs = Number(process.argv[2] ?? 2);
    assert(Number.isInteger(jobs) && jobs > 0 && jobs <= 8);
    const check = process.argv.includes("--check");
    const followup = process.argv.includes("--risk") ? risk : process.argv.includes("--thresholds") ? thresholds : null;
    const data = await collect(jobs, followup === risk ? releaseRisk() : followup ? boundaries() : design());
    if (!followup) publish(data, check);
    else if (check) assert(data === readFileSync(followup, "utf8"), `Archive drift: ${followup}`);
    else writeFileSync(followup, data);
  }
}
