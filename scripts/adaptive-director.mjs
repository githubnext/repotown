import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { isMain } from "../src/is-main.mjs";
import { assertMeasurement } from "./measurement.mjs";
import { bootstrap, mean } from "./policy/statistics.mjs";
import { catalog } from "../public/studies.js";
import { challenges } from "../public/difficulty.js";
import { decide, unsafe } from "../public/gameplay-director.js";
import { contractBatch } from "../public/growing.js";
import recipe from "../public/cracktro/studies/adaptive-director.json" with { type: "json" };

const { metrics } = catalog.get("adaptive-director");

export function replayDirector(trace) {
  assert.equal(trace.version, 1, "Unsupported director trace");
  assertMeasurement(trace.measurement, `director:${trace.seed}`);
  let publications = 0;
  for (const { receipt, ...decision } of trace.decisions) {
    assert.equal(decision.input.seed, trace.seed);
    assert.deepEqual(decide(decision.input, decision.config), decision, `Decision changed at tick ${decision.tick}`);
    if (["published", "withheld"].includes(receipt?.status)) {
      assert.equal(decision.input.mode, "adaptive");
      assert(trace.events.some(e => e.kind === "accept" && e.id === decision.selected &&
        e.tick >= decision.tick && e.tick < receipt.tick), "Publication without consent");
      const c = challenges.find(c => c.id === decision.selected);
      const reason = unsafe(receipt.input, c, decision.config);
      if (receipt.status === "withheld") {
        assert(reason && reason === receipt.reason, "Wrong safety rejection");
        continue;
      }
      assert.equal(reason, null);
      const day = decision.input.day + 1;
      assert.deepEqual(receipt.rows, contractBatch(trace.seed, day, c, receipt.input));
      assert.deepEqual(receipt.issues, receipt.rows.map(row => row.issue));
      const contract = trace.contracts[publications++];
      assert(contract?.id === c.id && contract.day === day, "Unmatched publication");
      assert.deepEqual(contract.issues, receipt.issues);
    }
  }
  assert.equal(publications, trace.contracts.length, "Missing publication receipt");
}

/** @param {{steps: number, seeds: number[], arms: Record<string, {policy: string}>}} [design] */
export function analyzeDirector(rows, design = recipe) {
  const panel = new Map();
  for (const { arm, seed, position, config, state } of rows) {
    const key = `${arm}:${seed}`;
    assert(!panel.has(key), `Duplicate trial ${key}`);
    assert.equal(position.step, design.steps, `Wrong cutoff ${key}`);
    assert.deepEqual(config, design.arms[arm], `Wrong treatment ${key}`);
    assert(design.seeds.includes(seed) && Object.hasOwn(design.arms, arm), `Unexpected trial ${key}`);
    assert(state.workload && state.player && state.won <= state.applied && state.applied <= state.offers &&
      state.qualified + state.remaining <= state.arrived, `Invalid delivery ${key}`);
    const trace = JSON.parse(gunzipSync(Buffer.from(state.traceGzip, "base64")).toString());
    for (const key of ["measurementVersion", "arrived", "qualified", "remaining", "spent"])
      assert.equal(state[key], trace.measurement[key], `Mismatched ${key} for ${arm}:${seed}`);
    assert.equal(state.operations, trace.measurement.interventions);
    assert.equal(trace.seed, seed);
    assert.equal(trace.mode, config.policy === "fixed" ? "fixed" : "adaptive");
    assert.equal(trace.decisions.length, trace.mode === "fixed" ? 0 : trace.day);
    assert.equal(trace.decisions.filter(d => d.selected).length, state.offers);
    assert.equal(trace.contracts.length, state.applied);
    assert.equal(trace.contracts.filter(c => c.status === "won").length, state.won);
    replayDirector(trace);
    for (const metric of metrics) assert(Number.isFinite(state[metric]) && (state[metric] >= 0 ||
      state[metric] === -1 && ["fit", "novelty", "leverage"].includes(metric)), `Invalid ${metric} ${key}`);
    const topics = trace.decisions.filter(d => d.selected).map(d => d.selected);
    const unobserved = trace.decisions.filter(d => {
      if (!d.selected) return false;
      const { skill } = challenges.find(c => c.id === d.selected);
      return d.input.skills[skill].confidence === 0;
    }).length;
    panel.set(key, { ...state, topics, unobserved, decisions: trace.decisions.length,
      stallSamples: trace.decisions.filter(d => d.input.bottlenecks.stalled !== undefined).length,
      stalled: trace.decisions.filter(d => d.input.bottlenecks.stalled).length });
  }
  const ordered = Object.fromEntries(Object.keys(design.arms).map(arm => [arm, design.seeds.map(seed => {
    const state = panel.get(`${arm}:${seed}`);
    assert(state, `Missing trial ${arm}:${seed}`);
    return state;
  })]));
  return Object.fromEntries(Object.entries(ordered).map(([arm, samples]) => {
    const reference = arm !== "Fixed" && arm !== "Adaptive" && ordered.Adaptive ? "Adaptive" :
      ordered.Fixed ? "Fixed" : null;
    const paired = reference && ordered[reference];
    samples.forEach((s,i) => {
      const baseline = Object.values(ordered)[0][i];
      assert(s.workload === baseline.workload && s.player === baseline.player, `Unmatched baseline ${arm}:${design.seeds[i]}`);
    });
    const results = Object.fromEntries(metrics.map(metric => {
      const values = samples.map(s => s[metric]);
      const differences = values.flatMap((v,i) => !paired || v < 0 || paired[i][metric] < 0 ? [] : [v - paired[i][metric]]);
      return [metric, { mean: mean(values.filter(v => v >= 0)), pairs: differences.length,
        delta: mean(differences), ci95: bootstrap(differences, "director-pairs-v1", 2000) }];
    }));
    const total = key => samples.reduce((sum, s) => sum + s[key], 0);
    const topics = samples.flatMap(s => s.topics);
    const evidence = { decisions: total("decisions"), stallSamples: total("stallSamples"), stalled: total("stalled"),
      offers: topics.length, unobserved: total("unobserved"), applied: total("applied"), won: total("won"),
      topics: Object.fromEntries(challenges.map(c => [c.id, topics.filter(id => id === c.id).length])) };
    return [arm, { reference, results, evidence }];
  }));
}

if (isMain(import.meta.url)) {
  if (process.argv.length !== 3) throw new Error("Usage: node scripts/adaptive-director.mjs trials.jsonl|repotown-director.json");
  const file = (await readFile(process.argv[2], "utf8")).trim();
  if (process.argv[2].endsWith(".json")) {
    const data = JSON.parse(file);
    if (data.rows) console.log(JSON.stringify(analyzeDirector(data.rows, data.design), null, 2));
    else {
      replayDirector(data);
      console.log(`Replayed ${data.decisions.length} decisions on seed ${data.seed}.`);
    }
  } else console.log(JSON.stringify(analyzeDirector(file.split("\n").map(line => JSON.parse(line))), null, 2));
}
