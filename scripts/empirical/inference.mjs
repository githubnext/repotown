import { seedFor, uniforms } from "../../public/forecast/sampling.js";
import { inference } from "../../public/forecast/statistics.js";
import { searchSpace } from "../../public/optimization-search.js";
import { canonical, random } from "../../src/engine/util.js";
import { group, mean, sum, variance, spearman } from "../policy/statistics.mjs";
import { wasserstein } from "./validation.mjs";
import { patterns } from "./telemetry.mjs";

const record = (keys, f) => Object.fromEntries(keys.map(k => [k, f(k)]));
const positive = x => Number.isFinite(x) && x > 0;
const search = { algorithm: "random", evaluations: 1, restarts: 1 };

// Work in independent prior quantiles. A discrete category occupies its full
// prior interval, even when several latent points map to the same simulator.
export function parameterSpace({ parameters, constraints = [], fixed = {} }) {
  const keys = Object.keys(parameters);
  const definitions = record(keys, k => {
    const { scope, parent, conditional, ...p } = parameters[k];
    if (!["enterprise", "organization", "team", "repository", "technology", "population", "maintenance"].includes(scope) ||
        Object.hasOwn(fixed, k))
      throw new Error(`Invalid scope or fixed parameter ${k}`);
    if (parent != null) {
      const prior = parameters[parent];
      if (!keys.slice(0, keys.indexOf(k)).includes(parent) || !prior.values || !p.values || !conditional || p.weights ||
          !prior.values.every(v => Object.hasOwn(conditional, v) && conditional[v].length === p.values.length &&
            conditional[v].every(positive) && positive(sum(conditional[v]))))
        throw new Error(`Invalid conditional prior for ${k}`);
    }
    return p;
  });
  const { axes, valid } = searchSpace({ parameters: definitions, constraints, search });
  function decode(u) {
    const point = { ...fixed }, intervals = [];
    for (const [i, axis] of axes.entries()) {
      const k = axis.name, p = parameters[k];
      if (!(u[i] >= 0 && u[i] < 1)) throw new Error("Invalid prior quantile");
      if (!p.values) {
        point[k] = axis.sample(() => u[i]);
        intervals.push(null);
        continue;
      }
      const weights = p.parent ? p.conditional[point[p.parent]] : p.weights ?? p.values.map(() => 1);
      const total = sum(weights);
      let lo = 0;
      for (const [j, weight] of weights.entries()) {
        const hi = j === weights.length - 1 ? 1 : lo + weight / total;
        if (u[i] < hi) {
          point[k] = p.values[j];
          intervals.push([lo, hi]);
          break;
        }
        lo = hi;
      }
    }
    return { u, point, intervals, valid: valid(point) };
  }
  return { keys, decode };
}

function choose(rows, u) {
  for (const row of rows) if ((u -= row.weight) < 0) return row;
  return rows.at(-1);
}

function normalize(rows) {
  const mass = sum(rows.map(r => r.weight));
  if (!positive(mass)) throw new Error("Invalid importance weights");
  return rows.map(r => ({ ...r, weight: r.weight / mass }));
}

// Defensive mixture with the full prior, not a truncated NROY target.
// Within a local proposal, refresh each categorical coordinate from its
// prior with probability 1/4. Score exactly this mixture in quantile space.
export function propose(space, parents, draws, radius) {
  const [mix, pick, ...u] = draws;
  if (!parents.length) return { ...space.decode(u), weight: 1 };
  const box = (p, i) => p.intervals[i] ?? [Math.max(0, p.u[i] - radius), Math.min(1, p.u[i] + radius)];
  const parent = choose(parents, pick);
  const z = mix < .25 ? u : u.map((v, i) => {
    const [lo, hi] = box(parent, i);
    if (parent.intervals[i]) {
      if (v < .25) return v / .25;
      v = (v - .25) / .75;
    }
    return Math.min(1 - Number.EPSILON, lo + v * (hi - lo));
  });
  const density = .25 + .75 * sum(parents.map(p => z.reduce((q, v, i) => {
    const [lo, hi] = box(p, i);
    const local = v >= lo && v < hi ? 1 / (hi - lo) : 0;
    return q * (p.intervals[i] ? .25 + .75 * local : local);
  }, p.weight)));
  return { ...space.decode(z), weight: 1 / density };
}

function design(seed, n, dimensions) {
  const columns = Array.from({ length: dimensions }, (_, i) => uniforms("lhs", n, i, seedFor(seed, i)));
  return Array.from({ length: n }, (_, j) => columns.map(column => column[j]));
}

// Derived from paired stock/flow traces, never added to the Phase 1 telemetry
// registry (in particular its protected maintenance and failure patterns).
export const continuationObjectives = ["upkeepArrivals", "upkeepPairs", "upkeepStock", "upkeepDone", "repairHours",
  "workflowFaults", "upkeepEffort", "productEffort", "activeAssets", "jointStockFlow", "runnerLoad", "reviewStock",
  "weeklyThroughput", "monthlyThroughput"];

export const twinObjectives = ["executions", "credits", "runnerHours", "proposals", "accepted", "maintenance",
  "recurrent", "attention", "rejected", "concentration", "service", "interarrival", "overlap", "sequence"];

export function objectives(spec, observed) {
  const keys = Object.keys(spec.observables);
  if (!keys.length) throw new Error("No observables");
  for (const k of keys) {
    const { observation, structural, scale } = spec.observables[k];
    if (patterns[k]?.role !== "calibration" && !(spec.study === "adequacy" && continuationObjectives.includes(k)) &&
        !(spec.study === "twin" && twinObjectives.includes(k)))
      throw new Error(`Protected or unknown pattern: ${k}`);
    if (!observed[k]?.length || !observed[k].every(Number.isFinite)) throw new Error(`Missing observed support: ${k}`);
    if (![observation, structural].every(x => Number.isFinite(x) && x >= 0) ||
        observation + structural === 0 || !positive(scale)) throw new Error(`Invalid uncertainty or scale: ${k}`);
  }
  return samples => {
    const evidence = record(keys, k => {
      const { observation, structural, scale } = spec.observables[k];
      const series = samples.map(s => s[k]);
      if (series.some(xs => !Array.isArray(xs) || !xs.every(Number.isFinite))) throw new Error(`Invalid simulation sample: ${k}`);
      if (series.some(xs => !xs.length)) return { reason: "missing support" };
      const means = series.map(mean), predicted = mean(means), actual = mean(observed[k]);
      const intrinsic = variance(means);
      const w1 = wasserstein(observed[k], series.flat());
      return { actual, predicted, replicates: means, w1, normalized: w1 / scale,
        variances: { observation, intrinsic, structural, emulator: 0 },
        implausibility: Math.abs(predicted - actual) / Math.sqrt(observation + intrinsic + structural) };
    });
    const unsupported = keys.filter(k => evidence[k].reason);
    const reasons = keys.filter(k => evidence[k].reason || evidence[k].implausibility > spec.cutoff);
    const distance = unsupported.length ? null : Math.max(...keys.map(k => evidence[k].normalized));
    return { evidence, reasons, distance, retained: !unsupported.length && reasons.length <= (spec.allow ?? 0) };
  };
}

// With pairedReplicates, arrays are in the same seed order at every point.
// A null point denotes an unsupported treatment, not an observed zero.
export function screen(spec, evaluate, { pairedReplicates = 0 } = {}) {
  if (!Number.isSafeInteger(pairedReplicates) || pairedReplicates < 0)
    throw new Error("Invalid Morris replicate count");
  const space = parameterSpace(spec), keys = Object.keys(spec.observables);
  const rows = record(space.keys, () => record(keys, () => []));
  const transitions = pairedReplicates && record(space.keys, () => record(keys, () => []));
  const panel = design(seedFor(spec.seed, "screen"), spec.trajectories, space.keys.length);
  for (const [index, u] of panel.entries()) {
    const seed = seedFor(spec.seed, "morris", index);
    const read = p => p.valid ? evaluate(p.point, seed) : null;
    let before = read(space.decode(u));
    for (const [i, name] of space.keys.entries()) {
      const step = u[i] < .5 ? .5 : -.5;
      u[i] += step;
      const after = read(space.decode(u));
      for (const k of keys) {
        const a = before?.[k], b = after?.[k];
        const supported = !pairedReplicates || (a?.length === pairedReplicates && b?.length === pairedReplicates &&
          a.every(Number.isFinite) && b.every(Number.isFinite));
        const effect = supported && a?.length && b?.length ? (mean(b) - mean(a)) / step : null;
        if (effect !== null) rows[name][k].push(effect);
        if (pairedReplicates) transitions[name][k].push({ trajectory: index, step, effect,
          status: effect !== null ? "complete" : before && after ? "missing" : "unsupported" });
      }
      before = after;
    }
  }
  return record(space.keys, name => record(keys, k => {
    const effects = rows[name][k];
    const spread = pairedReplicates && variance(effects);
    return { n: effects.length, muStar: mean(effects.map(Math.abs)),
      ...(pairedReplicates && { transitions: transitions[name][k], completePairs: effects.length * pairedReplicates,
        sd: spread === null ? null : Math.sqrt(spread) }),
      signed: effects.length >= 2 ? inference(effects) : null, insensitive: effects.length ? effects.every(x => x === 0) : null };
  }));
}

export function historyMatch(spec, observed, evaluate, signal = undefined, surrogate = undefined) {
  validateDesign(spec);
  const space = parameterSpace(spec), score = objectives(spec, observed);
  const waves = [];
  const accuracy = surrogate && record(Object.keys(spec.observables), key => {
    const { fittedOn, independent, predict, maxRmse } = surrogate;
    const quality = validateSurrogate(fittedOn, independent, predict, key);
    if (!positive(maxRmse[key]) || quality.rmse > maxRmse[key]) throw new Error(`Unreliable surrogate for ${key}`);
    return quality;
  });
  let nroy = [];
  for (const [wave, n] of spec.waves.entries()) {
    const panel = design(seedFor(spec.seed, "wave", wave), n, space.keys.length + 2);
    // An independently checked emulator may bias *proposals* toward good
    // neighborhoods. Only replicated, actual evaluations decide exclusion.
    const centers = surrogate && nroy.length ? normalize(nroy.map(r => {
      const predicted = surrogate.predict(r.point);
      const discrepancy = Math.max(...Object.keys(spec.observables).map(k =>
        Math.abs(predicted[k] - mean(observed[k])) / spec.observables[k].scale));
      if (!Number.isFinite(discrepancy)) throw new Error("Invalid surrogate response");
      return { ...r, weight: r.weight / (1 + discrepancy) };
    })) : nroy;
    const results = panel.map(draws => {
      signal?.throwIfAborted();
      const p = propose(space, centers, draws, .25 / (wave + 1));
      if (!p.valid) return { ...p, retained: false, reasons: ["constraint"] };
      const samples = Array.from({ length: spec.replicates }, (_, j) => evaluate(p.point, seedFor(spec.seed, "hm", wave, j)));
      return { ...p, ...score(samples) };
    });
    const kept = results.filter(r => r.retained);
    const mass = xs => sum(xs.map(r => r.weight));
    const validMass = mass(results.filter(r => r.valid));
    waves.push({ wave, results, retained: kept.length, priorVolume: validMass ? mass(kept) / validMass : null,
      ...(accuracy && { accuracy }) });
    if (!kept.length) return { status: "empty", waves, nroy: [], reasons: results.map(r => r.reasons) };
    nroy = normalize(kept);
  }
  return { status: "plausible", waves, nroy };
}

// Shards partition proposal indices, not accepted particles. A coordinator
// reduces in index order and changes the tolerance only at a generation barrier.
export function shard(spec, parents, generation, start, end, index = 0, count = 1) {
  if (![start, end, index, count, generation].every(Number.isSafeInteger) || generation < 0 || start < 0 || start > end ||
      end > spec.budget || index < 0 || index >= count) throw new Error("Invalid proposal shard");
  const space = parameterSpace(spec), proposals = [];
  for (let i = start + index; i < end; i += count) {
    const rng = random(seedFor(spec.seed, "proposal", generation, i));
    const draws = Array.from({ length: space.keys.length + 2 }, () => rng());
    proposals.push({ index: i, ...propose(space, parents, draws, .25 / (generation + 1)),
      seeds: Array.from({ length: spec.replicates }, (_, j) => seedFor(spec.seed, "abc", generation, i, j)) });
  }
  return proposals;
}

export function validateDesign(spec) {
  parameterSpace(spec);
  if (!spec.waves?.length || ![...spec.waves, spec.budget, spec.particles, spec.generations, spec.trajectories,
    spec.replicates].every(n => Number.isSafeInteger(n) && n > 0 && n <= 100000) ||
    spec.replicates < 2 || spec.particles < 2 || !positive(spec.cutoff) || !positive(spec.tolerance) ||
    !Number.isSafeInteger(spec.seed) || !Number.isSafeInteger(spec.allow ?? 0) || (spec.allow ?? 0) < 0 ||
    (spec.allow ?? 0) >= Object.keys(spec.observables).length) throw new Error("Invalid calibration design");
}

export function abc(spec, observed, history, evaluate, options = {}) {
  validateDesign(spec);
  const score = objectives(spec, observed);
  if (history.status === "empty") return { status: "empty", populations: [], attempts: 0, particles: [] };
  const identity = canonical([spec, observed, options.revision ?? null, history.nroy.map(r => [r.u, r.weight])]);
  const state = structuredClone(options.resume ?? { identity, populations: [], attempts: 0, accepted: [], cursor: 0 });
  if (state.identity !== identity) throw new Error("Checkpoint does not match calibration inputs");
  const { populations } = state;
  const cached = new Map();
  const batch = () => {
    const generation = populations.length, parents = populations.at(-1)?.particles ?? history.nroy;
    const start = state.cursor;
    const end = start + Math.min(spec.budget - state.attempts, spec.particles - state.accepted.length);
    const key = canonical([identity, generation, start, end, parents.map(p => [p.u, p.weight])]);
    return { generation, parents, start, end, key };
  };
  if (options.shard) {
    if (options.reuse?.length) throw new Error("Cannot reuse results while producing a shard");
    const { generation, parents, start, end, key } = batch();
    const { index, count } = options.shard;
    if (count > end - start || generation >= spec.generations || populations.at(-1)?.tolerance === 0)
      throw new Error("Insufficient pending proposals for these shards");
    const rows = shard(spec, parents, generation, start, end, index, count).map(p => {
      options.signal?.throwIfAborted();
      return { index: p.index, samples: p.valid ? p.seeds.map(seed => evaluate(p.point, seed)) : null };
    });
    return { status: "shard", key, rows, generation, start, end };
  }
  if (options.reuse?.length) {
    const { start, end, key } = batch();
    for (const part of options.reuse) {
      if (part.status !== "shard" || part.key !== key || !Array.isArray(part.rows)) throw new Error("Incompatible ABC shard");
      for (const { index, samples } of part.rows) {
        if (!Number.isSafeInteger(index) || index < start || index >= end || cached.has(index) ||
            samples !== null && (!Array.isArray(samples) || samples.length !== spec.replicates))
          throw new Error("Invalid or duplicate ABC shard proposal");
        cached.set(index, samples);
      }
    }
  }
  let status = "complete";
  while (populations.length < spec.generations) {
    const generation = populations.length, previous = populations.at(-1);
    const parents = previous?.particles ?? history.nroy;
    const tolerance = previous ? Math.min(previous.tolerance * .95,
      choose(parents.toSorted((a, b) => a.distance - b.distance), .5).distance) : spec.tolerance;
    if (previous?.tolerance === 0) break;
    while (state.accepted.length < spec.particles && state.attempts < spec.budget) {
      if (options.signal?.aborted) {
        options.checkpoint?.(structuredClone(state));
        options.signal.throwIfAborted();
      }
      const [p] = shard(spec, parents, generation, state.cursor, state.cursor + 1);
      const samples = cached.get(p.index);
      cached.delete(p.index);
      if (p.valid) {
        const result = score(samples ?? p.seeds.map(seed => evaluate(p.point, seed)));
        if (result.distance !== null && result.distance <= tolerance) state.accepted.push({ ...p, ...result });
      }
      state.cursor++;
      state.attempts++;
      if (state.attempts % 32 === 0 && state.accepted.length < spec.particles) options.checkpoint?.(structuredClone(state));
    }
    if (state.accepted.length < spec.particles) { status = "budget exhausted"; break; }
    const particles = normalize(state.accepted);
    const ess = 1 / sum(particles.map(p => p.weight ** 2));
    const distinct = new Set(particles.map(p => canonical(p.point))).size;
    const shifts = previous ? record(Object.keys(spec.parameters), k => {
      const marginal = xs => group(xs, p => canonical(p.point[k]), ps => sum(ps.map(p => p.weight)));
      const a = marginal(parents), b = marginal(particles);
      if (!spec.parameters[k].values) {
        const average = xs => sum(xs.map(p => p.point[k] * p.weight));
        return { meanChange: average(particles) - average(parents) };
      }
      const values = [...new Set([...Object.keys(a), ...Object.keys(b)])];
      return { totalVariation: .5 * sum(values.map(v => Math.abs((a[v] ?? 0) - (b[v] ?? 0)))) };
    }) : null;
    populations.push({ tolerance, particles, attempts: state.cursor, acceptance: particles.length / state.cursor,
      ess, distinct, shifts, lowEffectiveSize: ess < particles.length / 2 });
    state.accepted = [];
    state.cursor = 0;
    options.checkpoint?.(structuredClone(state));
  }
  return { status, populations, attempts: state.attempts, particles: populations.at(-1)?.particles ?? [],
    incomplete: state.accepted.length };
}

export function posterior(particles, parameters) {
  const keys = Object.keys(parameters);
  const expectation = f => sum(particles.map(p => p.weight * f(p.point)));
  const marginals = record(keys, k => {
    const xs = Object.values(group(particles, p => canonical(p.point[k]), ps =>
      ({ value: ps[0].point[k], weight: sum(ps.map(p => p.weight)) })));
    if (!xs.every(x => Number.isFinite(x.value))) return { mass: xs };
    xs.sort((a, b) => a.value - b.value);
    const p = parameters[k], lo = p.min ?? Math.min(...p.values), hi = p.max ?? Math.max(...p.values);
    const interval = [.025, .5, .975].map(q => choose(xs, q).value);
    return { mass: xs, mean: expectation(x => x[k]), interval,
      boundaryMass: sum(xs.filter(x => [lo, hi].includes(x.value)).map(x => x.weight)),
      modes: p.values ? xs.filter((x, i) => x.weight > (xs[i - 1]?.weight ?? 0) && x.weight > (xs[i + 1]?.weight ?? 0)) : null };
  });
  const numeric = keys.filter(k => marginals[k].interval);
  const cov = (a, b) => marginals[a].mass.length < 2 || marginals[b].mass.length < 2 ? 0 :
    expectation(x => (x[a] - marginals[a].mean) * (x[b] - marginals[b].mean));
  const correlations = numeric.flatMap((a, i) => numeric.slice(i + 1).map(b => {
    const denominator = Math.sqrt(cov(a, a) * cov(b, b));
    return { a, b, rho: denominator ? cov(a, b) / denominator : null };
  }));
  return { marginals, correlations, mixture: particles.map(({ point, weight }, i) => ({ id: `particle-${i}`, config: point, weight })) };
}

// The original space-filling wave, never the selected survivors.
export function globalSensitivity(spec, history) {
  return record(Object.keys(spec.parameters), name => record(Object.keys(spec.observables), key => {
    const rows = history.waves[0].results.filter(r => r.valid && Number.isFinite(r.point[name]) &&
      Number.isFinite(r.evidence[key].predicted));
    return { n: rows.length, rank: rows.length < 3 ? null :
      spearman(rows.map(r => r.point[name]), rows.map(r => r.evidence[key].predicted)) };
  }));
}

// A surrogate can prioritize future work, never substitute for an actual
// rejection. Measure it on untouched simulator evaluations, not its training set.
export function validateSurrogate(fittedOn, independent, predict, key) {
  const seen = new Set(fittedOn.map(p => canonical(p)));
  const errors = independent.map(({ point, evidence }) => {
    if (seen.has(canonical(point))) throw new Error("Surrogate validation leakage");
    const error = predict(point)[key] - evidence[key].predicted;
    if (!Number.isFinite(error)) throw new Error("Missing surrogate validation support");
    return error;
  });
  if (errors.length < 2) throw new Error("Insufficient surrogate validation");
  return { n: errors.length, bias: mean(errors), rmse: Math.sqrt(mean(errors.map(x => x ** 2))) };
}

export function randomizedRanks(particles, truth, parameters, draws, seed) {
  const rng = random(seed);
  const sample = Array.from({ length: draws }, () => choose(particles, rng()).point);
  return record(Object.keys(parameters), k => {
    const order = parameters[k].values;
    const value = x => order ? order.indexOf(x) : x;
    const below = sample.filter(p => value(p[k]) < value(truth[k])).length;
    const tied = sample.filter(p => p[k] === truth[k]).length;
    return below + Math.floor(rng() * (tied + 1));
  });
}

export function simulationCalibration(spec, simulate, trials, windows = 1, offset = 0, generate = simulate) {
  validateDesign(spec);
  const space = parameterSpace(spec), keys = Object.keys(spec.observables);
  if (!Number.isSafeInteger(trials) || trials < 1 || !Number.isSafeInteger(offset) || offset < 0 || offset + trials > 1000)
    throw new Error("Invalid recovery trial count");
  if (!Number.isSafeInteger(windows) || windows < 1 || windows > 1000) throw new Error("Invalid recovery window count");
  if (typeof generate !== "function") throw new Error("Invalid recovery generator");
  return Array.from({ length: trials }, (_, i) => {
    const seed = seedFor(spec.seed, "sbc-panel-v1", offset + i), rng = random(seed);
    let truth;
    for (let n = 0; n < spec.budget && !truth; n++) {
      const candidate = space.decode(space.keys.map(() => rng()));
      if (candidate.valid) truth = candidate.point;
    }
    if (!truth) return { seed, status: "no feasible prior draw", ranks: null };
    const seeds = Array.from({ length: windows }, (_, j) => seedFor(seed, "observation", j));
    const logs = seeds.map(s => generate(truth, s));
    const observed = record(keys, k => logs.flatMap(log => log[k]));
    const missing = keys.filter(k => !observed[k].length);
    if (missing.length) return { seed, seeds, truth, status: "unsupported", missing, ranks: null };
    const design = { ...spec, seed };
    const fit = abc(design, observed, historyMatch(design, observed, simulate), simulate);
    const trial = { seed, seeds, truth, status: fit.status, attempts: fit.attempts };
    if (fit.status !== "complete") return { ...trial, ranks: null };
    const particles = fit.particles.map(({ point, weight }) => ({ point, weight }));
    return { ...trial, particles, ess: fit.populations.at(-1).ess,
      ranks: randomizedRanks(particles, truth, spec.parameters, spec.particles, seedFor(seed, "rank")) };
  });
}
