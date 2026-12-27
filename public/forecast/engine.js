import { mean } from "../engine/modules/experiment-statistics.js";
import { whole } from "../engine/modules/playbooks/manifest.js";
import { forecastDesign } from "./design.js";
import { distribution, measure, observe, sensitivity } from "./statistics.js";
import { seedFor, streams } from "./sampling.js";

const json = JSON.stringify;

function bindings(spec, seeds) {
  return Object.fromEntries(Object.entries(spec.streamBindings ?? {}).map(([k, stream]) => [k, seeds[stream]]));
}

export function scenarios(design, index) {
  const { base, generator, arms, spec } = design;
  return generator.block(index).map(({ point, repeat, model, latent, seeds, inputs }) => ({
    point, repeat, stratum: model?.id ?? "default", latent, seeds,
    arms: arms.map(a => ({ config: { ...base, ...model?.config, ...bindings(spec, seeds), ...inputs(a), ...a.config } })),
  }));
}

async function evaluateBlock(design, index, evaluate, signal, saved = undefined) {
  const rows = scenarios(design, index);
  let trials = 0;
  for (const [i, row] of rows.entries()) {
    const cache = new Map();
    for (const [j, arm] of row.arms.entries()) {
      signal?.throwIfAborted();
      const key = json(arm.config);
      if (saved) {
        const old = saved.rows[i]?.arms[j];
        if (!old || json(old.config) !== key || json(row.seeds) !== json(saved.rows[i].seeds) ||
            Object.keys(design.spec.outcomes).some(k => old.path?.[k]?.length !== design.steps ||
              !old.path[k].every(Number.isFinite))) throw new Error("Invalid checkpoint trajectory");
        arm.path = old.path;
      } else if (cache.has(key)) arm.path = cache.get(key);
      else {
        const states = await evaluate({ config: arm.config, seeds: row.seeds, steps: design.steps });
        if (states.length !== design.steps) throw new Error("Incomplete forecast trajectory");
        arm.path = observe(states, design.spec.outcomes);
      }
      if (!cache.has(key)) trials++;
      cache.set(key, arm.path);
    }
  }
  const block = { index, rows, trials };
  if (saved && json(block) !== json(saved)) throw new Error("Invalid checkpoint block");
  return block;
}

// Equal-size randomized blocks are the sole independent units. The range
// is declared before sampling; Bonferroni covers all scheduled looks.
function convergence(design, looks) {
  const { outcomes, sampling, horizons } = design.spec;
  const target = sampling.precision, key = target?.outcome ?? Object.keys(outcomes)[0];
  let n = 0, estimate = 0, m2 = 0, trials = 0;
  function add(block) {
    const x = mean(block.rows.map(r => {
      const value = measure(r.arms[0].path[key], outcomes[key], horizons.at(-1));
      if (!Number.isFinite(value) || target && (value < target.range[0] || value > target.range[1]))
        throw new Error("Outcome outside declared precision bounds");
      return value;
    }));
    const d = x - estimate;
    estimate += d / ++n;
    m2 += d * (x - estimate);
    trials += block.trials;
  }
  function snapshot() {
    const se = Math.sqrt(m2 / (n - 1) / n);
    const stats = { n, estimate, se, outcome: key, trials };
    if (!target) return stats;
    // Split alpha between Hoeffding and two-sided empirical Bernstein.
    const span = target.range[1] - target.range[0], log = Math.log(160 * looks.length);
    const radius = Math.min(span * Math.sqrt(Math.log(80 * looks.length) / (2 * n)),
      se * Math.sqrt(2 * log) + 7 * span * log / (3 * (n - 1)));
    return { ...stats, simultaneous95: [estimate - radius, estimate + radius], met: radius <= target.halfWidth };
  }
  return { add, snapshot };
}

export async function forecast(input, evaluate, options) {
  const design = forecastDesign(input, evaluate.recipe?.steps), { spec, steps } = design;
  const { source, jobs = 1, signal, resume = [], checkpoint, progress, shard } = options;
  whole(jobs, 1, 64, "jobs");
  if (!source) throw new Error("Missing forecast revision");
  const identity = { version: 1, source, spec, ...(evaluate.recipe && { recipe: evaluate.recipe }) };
  const { sampling: { blocks: count, looks = [count] } } = spec;
  const monitor = convergence(design, looks);
  if (shard) {
    whole(shard.count, 1, count, "shard count");
    whole(shard.index, 0, shard.count - 1, "shard index");
    if (spec.sampling.precision) throw new Error("Adaptive forecasts require coordinated looks, not shards");
  }
  const selected = i => !shard || i % shard.count === shard.index;
  const cache = new Map();
  for (const archive of resume) {
    if (json(archive.identity) !== json(identity) || !Array.isArray(archive.blocks)) throw new Error("Incompatible forecast checkpoint");
    for (const block of archive.blocks) {
      whole(block.index, 0, count - 1, "checkpoint index");
      if (!selected(block.index) || cache.has(block.index)) throw new Error("Unexpected or duplicate block");
      cache.set(block.index, block);
    }
  }
  const blocks = [], history = [];
  let cursor = 0;
  for (const look of looks) {
    while (cursor < look) {
      signal?.throwIfAborted();
      const indices = [];
      while (indices.length < jobs && cursor < look) {
        if (selected(cursor)) indices.push(cursor);
        cursor++;
      }
      const batch = await Promise.all(indices.map(i => evaluateBlock(design, i, evaluate, signal, cache.get(i))));
      blocks.push(...batch);
      batch.forEach(monitor.add);
      if (checkpoint && indices.some(i => !cache.has(i))) {
        for (const b of batch) cache.set(b.index, b);
        await checkpoint({ identity, blocks: [...cache.values()] });
      }
      progress?.(blocks.length, count);
      signal?.throwIfAborted();
    }
    if (shard) continue;
    history.push(monitor.snapshot());
    if (history.at(-1).met) break;
  }
  if (shard) return { identity, blocks, shard };
  const stress = [];
  for (const { id, config, seed } of spec.stress ?? []) {
    signal?.throwIfAborted();
    const seeds = Object.fromEntries(streams.map(name => [name, seedFor(seed, name)]));
    const trial = { seeds, steps, config: { ...design.base, ...bindings(spec, seeds), ...config } };
    const states = await evaluate(trial);
    if (states.length !== steps) throw new Error("Incomplete stress trajectory");
    stress.push({ id, ...trial, path: observe(states, spec.outcomes) });
  }
  const greeks = sensitivity(design, blocks);
  return { identity, blocks, stress, ...distribution(design, blocks), greeks, history, reference: design.reference ?? null,
    trials: history.at(-1).trials + stress.length, stop: history.at(-1).met ? "precision" : "budget",
    interactions: greeks.filter(g => g.kind === "crossGamma"), correlations: greeks.filter(g => g.kind === "correlation") };
}
