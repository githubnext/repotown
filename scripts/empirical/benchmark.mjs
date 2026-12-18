import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { run } from "../playbook-study.mjs";
import { bootstrap, mean } from "../policy/statistics.mjs";
import { calibrate } from "./calibration.mjs";
import { validate, wasserstein } from "./validation.mjs";

const metrics = ["issues", "pulls", "merges", "backlog"];
const bounds = { issuesPerWeek: [0, 50], pullsPerWeek: [0, 40], reviewers: [1, 10] };
const columns = fn => Object.fromEntries(metrics.map(key => [key, fn(key)]));
const values = (daily, key) => daily.map(row => row[key]);

export function simulate(seed, policy) {
  const daily = Array.from({ length: 5 }, () => columns(() => 0));
  const pulls = new Map(), authors = new Map(), latency = [];
  run(seed, policy, null, ({ type, id, by, producer }, hour) => {
    const row = daily[Math.floor(hour / 24)];
    if (type === "issue:filed" || type === "pull:built") {
      const author = producer === "copilot" ? producer : by;
      authors.set(author, (authors.get(author) ?? 0) + 1);
      if (type === "issue:filed") row.issues++;
      else {
        pulls.set(id, { author, hour, reviewers: new Set() });
        row.pulls++;
        row.backlog++;
      }
    }
    const pull = pulls.get(id);
    if (!pull) return;
    if (type === "pull:reviewed" && by !== pull.author) {
      if (!pull.reviewers.size) latency.push(hour - pull.hour);
      pull.reviewers.add(by);
    }
    if (type === "pull:merged" || type === "pull:closed") {
      row.backlog--;
      if (type === "pull:merged") row.merges++;
    }
  });
  for (let i = 1; i < daily.length; i++) daily[i].backlog += daily[i - 1].backlog;
  return { daily, latency, contributions: [...authors.values()], collaboration: [...pulls.values()].map(p => p.reviewers.size) };
}

function policyFor({ issuesPerWeek, pullsPerWeek, reviewers }) {
  return { community: { issuesPerWeek, pullsPerWeek }, reviewers };
}

export function partition({ version, windows }) {
  assert.equal(version, 1);
  const training = windows.filter(w => w.split === "training");
  const validation = windows.filter(w => w.split === "validation");
  assert(training.length && validation.length && training.length + validation.length === windows.length, "Invalid split");
  for (const w of windows) {
    assert(w.repo && w.daily.length === 5 && Date.parse(w.end) - Date.parse(w.start) === 5 * 86400000 &&
      new Date(w.start).getUTCDay() === 1, "Expected five weekdays");
    assert(w.daily.every(row => metrics.every(key => Number.isSafeInteger(row[key]) && row[key] >= 0)), "Missing daily counts");
  }
  for (const a of training) for (const b of validation) {
    assert(a.repo.toLowerCase() !== b.repo.toLowerCase() && Date.parse(a.end) <= Date.parse(b.start),
      "Validation requires separate repositories and later windows");
  }
  return { training, validation };
}

export function benchmark(cohort, trials = 16, full = false) {
  const { training, validation } = partition(cohort);
  const target = training.flatMap(w => w.daily);
  const means = columns(key => mean(values(target, key)));
  const design = { bounds, seed: "town-v1", trials, fitSeeds: ["fit-a", "fit-b"], testSeeds: ["test-a", "test-b", "test-c"] };
  function gaps(observed, predicted) {
    return columns(key => wasserstein(values(observed, key), values(predicted, key)) / (1 + means[key]));
  }
  const calibration = calibrate({ bounds, seed: design.seed, trials, evaluate(point) {
    return gaps(target, design.fitSeeds.flatMap(seed => simulate(seed, policyFor(point)).daily));
  } });
  const { parameters } = calibration;
  const recipe = { version: 1, runner: "playbook-study", parameters, policy: policyFor(parameters) };
  const forecasts = design.testSeeds.flatMap(seed => [
    { arm: "default", seed, sample: simulate(seed, {}) },
    { arm: "calibrated", seed, sample: simulate(seed, recipe.policy) },
  ]);
  const empty = { latency: [], contributions: [], collaboration: [] };
  forecasts.push({ arm: "constant", seed: null, sample: { ...empty, daily: Array(5).fill(means) } },
    { arm: "weekday", seed: null, sample: { ...empty, daily: meansByDay(training) } });
  const results = { version: 1, design, calibration, validation: validation.map(window => {
    const scores = forecasts.map(({ arm, seed, sample }) => {
      const objectives = gaps(window.daily, sample.daily);
      const { failures, unavailable, diagnostics } = validate(window, sample);
      return { arm, seed, loss: mean(Object.values(objectives)), objectives, failures, unavailable, ...(full && { diagnostics }) };
    });
    const losses = arm => scores.filter(s => s.arm === arm).map(s => s.loss);
    const defaults = losses("default");
    const changes = losses("calibrated").map((loss, i) => loss - defaults[i]);
    const meanLoss = Object.fromEntries(["default", "calibrated", "constant", "weekday"].map(arm => [arm, mean(losses(arm))]));
    return { repo: window.repo, start: window.start, meanLoss, pairedChange95: bootstrap(changes, 42), scores };
  }) };
  return { recipe, results };
}

function meansByDay(training) {
  return training[0].daily.map((_, i) => columns(key => mean(training.map(w => w.daily[i][key]))));
}

if (import.meta.main) {
  const [path, directory, budget] = process.argv.slice(2);
  const cohort = JSON.parse(readFileSync(path, "utf8"));
  const output = benchmark(cohort, Number(budget ?? 16), process.argv.includes("--full"));
  for (const [name, data] of Object.entries(output)) {
    writeFileSync(`${directory}/${name}.json`, `${JSON.stringify(data, null, 2)}\n`);
  }
}
