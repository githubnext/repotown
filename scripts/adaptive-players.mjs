import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { isMain } from "../src/is-main.mjs";
import { catalog } from "../public/studies.js";
import town from "../public/engine/modules/index.js";
import { directorTown } from "../public/cracktro/studies/director-town.js";
import { startPopulationPolicy } from "../public/cracktro/studies/population-town.js";
import recipe from "../public/cracktro/studies/adaptive-players.json" with { type: "json" };
import { replayDirector } from "./adaptive-director.mjs";
import { runTrials } from "./study.mjs";
import { mean, bootstrap } from "./policy/statistics.mjs";

const url = new URL("../public/cracktro/studies/adaptive-players.json", import.meta.url);
const { metrics } = catalog.get("adaptive-players");
const analysisSeed = "player-environments-v1";
const draws = 2000;

export function replayPlayer({ state, seed, config, position }) {
  const trace = JSON.parse(gunzipSync(Buffer.from(state.traceGzip, "base64")).toString());
  assert.equal(trace.version, 1);
  assert.deepEqual(trace.config, config);
  assert.equal(trace.director.seed, seed);
  assert.equal(trace.director.mode, config.director);
  assert.equal(trace.director.decisions.length, config.director === "fixed" ? 0 : trace.director.day);
  assert.equal(state.measurementVersion, trace.director.measurement.measurementVersion);
  replayDirector(trace.director);
  assert(Number.isInteger(position.step) && position.step > 0 && position.step <= recipe.steps, "Invalid cutoff");
  const { data, game } = directorTown(seed);
  const world = town.createWorld(data, game);
  const trial = startPopulationPolicy(world, config);
  while (world.frame < position.step * 600) world.step();
  assert.deepEqual(world.errors, []);
  const grades = trial.state();
  assert.equal(state.workload, grades.workload, "Unmatched demand");
  assert.deepEqual(trace, JSON.parse(grades.trace), "Player replay diverged");
  assert.equal(trace.trajectory.length, position.step);
  assert.deepEqual(JSON.parse(state.trajectory), trace.trajectory);
  for (const key of metrics) {
    assert(Number.isFinite(grades[key]), `Invalid ${key}`);
    assert.equal(state[key], grades[key], `Mismatched ${key}`);
  }
  return trace;
}

/** @param {{steps: number, seeds: number[], arms: Record<string, typeof recipe.arms["Explorer static"]>}} [design] */
export function analyzePopulation(rows, design = recipe) {
  const panel = new Map(), tapes = new Map(), players = new Map();
  const key = ({ profile, playerSeed, learning, director }, seed) => JSON.stringify([profile, playerSeed, learning, director, seed]);
  for (const row of rows) {
    const { arm, config, position, seed, state } = row;
    assert(Object.hasOwn(design.arms, arm) && design.seeds.includes(seed), "Unexpected trial");
    assert.deepEqual(config, design.arms[arm], "Wrong treatment");
    assert.equal(position.step, design.steps, "Wrong cutoff");
    const id = key(config, seed);
    assert(!panel.has(id), `Duplicate trial ${id}`);
    assert(state.workload && (!tapes.has(seed) || tapes.get(seed) === state.workload), "Unmatched demand");
    tapes.set(seed, state.workload);
    replayPlayer(row);
    panel.set(id, state);
  }
  const objectives = {};
  for (const [arm, config] of Object.entries(design.arms)) {
    players.set(JSON.stringify([config.profile, config.playerSeed]), config);
    const samples = design.seeds.map(seed => {
      const state = panel.get(key(config, seed));
      assert(state, `Missing trial ${arm}:${seed}`);
      return state;
    });
    objectives[arm] = Object.fromEntries(metrics.map(metric =>
      [metric, mean(samples.map(s => s[metric]).filter(x => x !== -1))]));
  }
  function contrast(a, b) {
    return Object.fromEntries(metrics.map(metric => {
      let pairs = 0;
      const differences = design.seeds.map(seed => {
        const deltas = [];
        for (const config of players.values()) {
          const left = panel.get(key({ ...config, ...a }, seed))?.[metric];
          const right = panel.get(key({ ...config, ...b }, seed))?.[metric];
          if (left >= 0 && right >= 0) deltas.push(left - right);
        }
        pairs += deltas.length;
        return mean(deltas);
      }).filter(value => value !== null);
      return [metric, { pairs, environments: differences.length, delta: mean(differences),
        ci95: bootstrap(differences, analysisSeed, draws) }];
    }));
  }
  const contrasts = {};
  for (const director of ["fixed", "adaptive"])
    contrasts[`learning:${director}`] = contrast({ director, learning: true }, { director, learning: false });
  for (const learning of [false, true])
    contrasts[`director:${learning ? "learning" : "static"}`] =
      contrast({ director: "adaptive", learning }, { director: "fixed", learning });
  return { analysisSeed, draws, objectives, contrasts };
}

/** Evaluate a frozen panel. Keep unaggregated rows for alternate objectives and exact reruns. */
export async function evaluatePopulation({ playerSeeds = [53], seeds = recipe.seeds, jobs = 1 } = {}) {
  for (const axis of [playerSeeds, seeds])
    assert(axis.length && new Set(axis).size === axis.length && axis.every(n => n === (n >>> 0)), "Expected distinct uint32 seeds");
  const arms = Object.fromEntries(playerSeeds.flatMap(playerSeed =>
    Object.entries(recipe.arms).map(([name, config]) => [`${name}:${playerSeed}`, { ...config, playerSeed }])));
  const design = { ...recipe, seeds, arms };
  const rows = await runTrials(design, url, jobs);
  return { design, rows, ...analyzePopulation(rows, design) };
}

if (isMain(import.meta.url)) {
  if (process.argv.length !== 3) throw new Error("Usage: node scripts/adaptive-players.mjs trials.jsonl|results.json");
  const file = (await readFile(process.argv[2], "utf8")).trim();
  const { rows, design } = process.argv[2].endsWith(".json") ? JSON.parse(file) :
    { rows: file.split("\n").map(line => JSON.parse(line)), design: recipe };
  console.log(JSON.stringify(analyzePopulation(rows, design), null, 2));
}
