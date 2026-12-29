import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import recipe from "../public/cracktro/studies/price-of-success.json" with { type: "json" };
import { catalog } from "../public/studies.js";
import { isMain } from "../src/is-main.mjs";
import { mean, paired } from "./policy/statistics.mjs";
import { runTrials } from "./study.mjs";

const url = new URL("../public/cracktro/studies/price-of-success.json", import.meta.url);
const metrics = [...catalog.get("price-of-success").metrics, "recoveryHours", "unresolved"];
const analysisSeed = "price-of-success-v1";

function trajectory(days) {
  const last = days.at(-1);
  const change = days.slice(1).map((row, i) => row.active - days[i].active);
  const arrivals = days.map((row, i) => row.reports - (days[i - 1]?.reports ?? 0));
  return {
    peakReports: Math.max(...arrivals), peakActive: Math.max(...days.map(d => d.active)),
    peakPressure: Math.max(...days.map(d => d.pressure)),
    shrinkingWithStars: change.filter((v, i) => v < 0 && days[i + 1].stars > days[i].stars).length,
    shrinkingWithMerges: change.filter((v, i) => v < 0 && days[i + 1].merges > days[i].merges).length,
    ...(days.length >= 7 && { sinceWeekOne: last.active - days[6].active }),
    ...(days.length >= 8 && { finalWeekChange: last.active - days.at(-8).active }),
  };
}

/** @param {{steps: number, seeds: number[], arms: Record<string, object>, comparisons?: string[][]}} [design] */
export function analyzeSuccess(rows, design = recipe) {
  const samples = new Map(), schedules = new Map();
  for (const { seed, arm, config, position, state } of rows) {
    const key = `${arm}:${seed}`;
    assert(!samples.has(key), `Duplicate trial ${key}`);
    assert(design.seeds.includes(seed) && Object.hasOwn(design.arms, arm), `Unexpected trial ${key}`);
    assert.deepEqual(config, design.arms[arm], `Wrong config ${key}`);
    const days = JSON.parse(state.history);
    assert(position.step === design.steps && days.length === design.steps && JSON.parse(state.roadmap).length === design.steps,
      `Wrong cutoff ${key}`);
    assert(metrics.every(m => Number.isFinite(state[m])) && days.every(day => Object.values(day).every(Number.isFinite)) &&
      Object.entries(days.at(-1)).every(([k, value]) => state[k] === value), `Invalid outcome ${key}`);
    if (schedules.has(seed)) assert.equal(state.roadmap, schedules.get(seed), `Unmatched roadmap ${key}`);
    schedules.set(seed, state.roadmap);
    samples.set(key, { seed: String(seed), family: config.mature ? "mature" : "launch", schedule: state.roadmap,
      metrics: { ...Object.fromEntries(metrics.map(k => [k, state[k]])), ...trajectory(days) }, days });
  }
  const groups = Object.fromEntries(Object.keys(design.arms).map(arm => [arm, design.seeds.map(seed => {
    const row = samples.get(`${arm}:${seed}`);
    assert(row, `Missing trial ${arm}:${seed}`);
    return row;
  })]));
  const keys = Object.keys(samples.values().next().value.metrics);
  const means = Object.fromEntries(Object.entries(groups).map(([arm, group]) => [arm, {
    ...Object.fromEntries(keys.map(k => [k, mean(group.map(row => row.metrics[k]))])),
    daily: group[0].days.map((day, i) => Object.fromEntries(Object.keys(day).map(k => [k, mean(group.map(r => r.days[i][k]))]))),
  }]));
  const contrasts = [];
  for (const [arm, control] of design.comparisons ?? recipe.comparisons) {
    if (!groups[arm] || !groups[control]) continue;
    const differences = Object.fromEntries(keys.map(k => {
      const { n, delta, interval } = paired(groups[control], groups[arm], k, { seed: analysisSeed });
      return [k, { n, delta, ci95: interval }];
    }));
    contrasts.push({ arm, control, differences });
  }
  return { seeds: design.seeds, steps: design.steps, arms: design.arms, means, contrasts };
}

export function pagingPanel() {
  const storm = recipe.arms["Early storm"];
  return { ...recipe, arms: {
    Paged: { ...storm, nightPaging: true },
    Deferred: { ...storm, nightPaging: false },
  }, comparisons: [["Deferred", "Paged"]] };
}

async function study(jobs) {
  const panel = async (seeds, options, selected = Object.keys(recipe.arms)) => {
    const arms = Object.fromEntries(selected.map(name => [name, { ...recipe.arms[name], ...options }]));
    const design = { ...recipe, seeds, arms };
    return analyzeSuccess(await runTrials(design, url, jobs), design);
  };
  const primary = await panel(recipe.seeds, {});
  const sensitivity = [];
  for (const options of [{ reporting: 5 }, { reporting: 20 }, { capacity: 5000 }, { capacity: 20000 }])
    sensitivity.push(await panel(recipe.seeds, options, ["Growth", "Viral"]));
  const heldOut = await panel([901, 902, 903, 904], { competition: 40, capacity: 6500 });
  const design = pagingPanel();
  const paging = analyzeSuccess(await runTrials(design, url, jobs), design);
  return { analysisSeed, primary, sensitivity, heldOut, paging };
}

if (isMain(import.meta.url)) {
  const { values } = parseArgs({ options: { jobs: { type: "string", default: "2" } } });
  console.log(JSON.stringify(await study(Number(values.jobs))));
}
