import assert from "node:assert/strict";
import { clamp, isObject, random } from "../../src/engine/util.js";
import { group } from "../policy/statistics.mjs";

function names(record, label) {
  assert(isObject(record) && Object.keys(record).length && Object.keys(record).every(key => key.trim()),
    `Expected named ${label}`);
  return Object.keys(record).sort();
}

// Compare adjacent sampled values with every other parameter held fixed.
function sensitivity(samples, keys, key) {
  const others = keys.filter(other => other !== key);
  const groups = group(samples, sample => JSON.stringify(others.map(other => sample.parameters[other])), rows => rows);
  let pairs = 0, meanAbsoluteSlope = 0;
  for (const rows of Object.values(groups)) {
    rows.sort((a, b) => a.parameters[key] - b.parameters[key]);
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1], b = rows[i];
      const slope = Math.abs(b.loss - a.loss) / (b.parameters[key] - a.parameters[key]);
      meanAbsoluteSlope += (slope - meanAbsoluteSlope) / ++pairs;
    }
  }
  return { pairs, meanAbsoluteSlope: pairs ? meanAbsoluteSlope : null };
}

// These are empirical near-optimal ranges, not statistical confidence intervals.
function diagnose(samples, keys, bounds, best) {
  const worst = samples.reduce((max, sample) => Math.max(max, sample.loss), best.loss);
  const cutoff = best.loss + (worst - best.loss) * 0.05;
  const near = samples.filter(sample => sample.loss <= cutoff);
  const ranges = Object.fromEntries(keys.map(key => {
    let min = best.parameters[key], max = min;
    for (const { parameters } of near) {
      min = Math.min(min, parameters[key]);
      max = Math.max(max, parameters[key]);
    }
    return [key, [min, max]];
  }));
  const slopes = Object.fromEntries(keys.map(key => [key, sensitivity(samples, keys, key)]));
  const identifiability = Object.fromEntries(keys.map(key => {
    const [lo, hi] = bounds[key], [min, max] = ranges[key];
    let score = null;
    if (hi > lo && slopes[key].pairs && near.length > 1) {
      score = slopes[key].meanAbsoluteSlope === 0 ? 0 : 1 - (max - min) / (hi - lo);
    }
    return [key, score];
  }));
  return { sensitivity: slopes, identifiability, uncertainty: { cutoff, count: near.length, ranges } };
}

export function calibrate({ bounds, seed, trials, evaluate }) {
  const keys = names(bounds, "bounds");
  assert(typeof seed === "string" && seed.trim(), "Expected a nonempty seed");
  assert(Number.isSafeInteger(trials) && trials > 0, "Expected positive integer trials");
  assert(typeof evaluate === "function", "Expected an evaluate function");
  let budget = 1;
  for (const key of keys) {
    const pair = bounds[key];
    assert(Array.isArray(pair) && pair.length === 2 && Number.isSafeInteger(pair[0]) &&
      Number.isSafeInteger(pair[1]) && pair[0] <= pair[1] && Number.isSafeInteger(pair[1] - pair[0] + 1),
      `Invalid integer bounds for ${key}`);
    budget = Math.min(trials, budget * (pair[1] - pair[0] + 1));
  }

  const rng = random(seed), seen = new Set(), samples = [];
  let bestIndex = 0, objectiveKeys, randomTrials = 0;
  function probe(parameters) {
    const id = JSON.stringify(parameters);
    if (seen.has(id)) return false;
    seen.add(id);
    const result = evaluate({ ...parameters });
    const metrics = names(result, "objectives");
    objectiveKeys ??= metrics;
    assert.deepEqual(metrics, objectiveKeys, "Inconsistent calibration objectives");
    let loss = 0;
    for (const [i, metric] of metrics.entries()) {
      const value = result[metric];
      assert(Number.isFinite(value) && value >= 0, `Invalid loss for ${metric}`);
      loss += (value - loss) / (i + 1);
    }
    const sample = { parameters, loss, objectives: { ...result } };
    samples.push(sample);
    if (loss < samples[bestIndex].loss) bestIndex = samples.length - 1;
    return true;
  }

  function explore() {
    const point = Object.fromEntries(keys.map(key => {
      const [lo, hi] = bounds[key];
      return [key, lo + Math.floor(rng() * (hi - lo + 1))];
    }));
    // Resolve collisions by walking the finite grid, even when nearly exhausted.
    while (!probe(point)) {
      for (const key of keys) {
        const [lo, hi] = bounds[key];
        if (point[key] < hi) { point[key]++; break; }
        point[key] = lo;
      }
    }
    randomTrials++;
  }

  while (samples.length < Math.ceil(budget / 2)) explore();
  // Refine around the incumbent, halving each coordinate's step down to one.
  for (let divisor = 4; samples.length < budget; divisor *= 2) {
    const start = bestIndex;
    let unitSteps = true;
    for (const key of keys) {
      const [lo, hi] = bounds[key];
      const step = Math.max(1, Math.round((hi - lo) / divisor));
      if (step > 1) unitSteps = false;
      const center = samples[bestIndex].parameters;
      for (const delta of [-step, step]) {
        if (samples.length === budget) break;
        probe({ ...center, [key]: clamp(center[key] + delta, lo, hi) });
      }
    }
    if (unitSteps && bestIndex === start && samples.length < budget) explore();
  }
  const best = samples[bestIndex];
  return { ...best, evaluations: samples.length, randomTrials, ...diagnose(samples, keys, bounds, best) };
}
