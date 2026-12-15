import { random } from "../../src/engine/util.js";
import { schema } from "../../src/engine/playbooks/decision.js";
import { bound, forward, parameterCount, transform, validateModel, validPreferences, widths } from "../../src/engine/playbooks/inference.js";
import { describe, mean, quantile, shuffled, sum, variance } from "./statistics.mjs";

export const defaults = {
  hidden: [8], learningRate: .025, batchSize: 8, decay: .0001, clip: 3, normalization: "standard",
  optimizer: "sgd", loss: "choice", authority: 1, maximum: 4, epochs: 10, patience: 3, personality: true, omit: [], preferences: {},
};
const norm = xs => Math.sqrt(xs.reduce((s, v) => s + v * v, 0));
const finite = (x, min, max) => Number.isFinite(x) && x >= min && x <= max;

export function configuration(input) {
  const c = { ...defaults, ...input };
  if (Object.keys(c).some(k => !Object.hasOwn(defaults, k)) ||
      !Array.isArray(c.hidden) || c.hidden.length > 3 || c.hidden.some(n => !Number.isInteger(n) || n < 1 || n > 128) ||
      ![c.batchSize, c.epochs, c.patience].every(n => Number.isInteger(n) && n > 0 && n <= 10000) ||
      !finite(c.learningRate, 1e-10, 10) || !finite(c.clip, 1e-10, 1e6) || !finite(c.decay, 0, 1) ||
      !finite(c.authority, .001, 1) || !finite(c.maximum, .001, 8) || !["sgd", "sarah"].includes(c.optimizer) ||
      !["standard", "robust", "none"].includes(c.normalization) || !["choice", "pairwise", "mse", "outcome"].includes(c.loss) ||
      !validPreferences(c.preferences) || typeof c.personality !== "boolean" || !Array.isArray(c.omit) || c.omit.some(g => !schema.features.some(f => f.group === g)))
    throw new TypeError("Invalid training configuration");
  return c;
}

export function fitTransform(training, config) {
  const { normalization, personality, omit } = config;
  const columns = schema.features.flatMap((f, i) => omit.includes(f.group) || !personality && f.group === "personality" ? [] : [i]);
  if (!columns.length) throw new Error("No features left");
  const rows = training.flatMap(d => d.offers), impute = [], center = [], scale = [];
  for (const column of columns) {
    const xs = rows.map(o => o.features[column]).filter(x => x !== null);
    const median = quantile(xs, .5) ?? 0;
    impute.push(median);
    center.push(normalization === "none" ? 0 : normalization === "robust" ? median : mean(xs) ?? 0);
    const spread = normalization === "robust" ? quantile(xs, .75) - quantile(xs, .25) : Math.sqrt(variance(xs));
    scale.push(normalization === "none" ? 1 : spread || 1);
  }
  return { columns, impute, center, scale, clip: normalization === "none" ? Number.MAX_SAFE_INTEGER : 8 };
}

function initialize(rows, config, seed) {
  const rng = random(seed);
  const { hidden, maximum, authority, loss } = config;
  const model = { version: 1, schema: schema.version, hidden, maximum, authority, loss, seed,
    ...(!config.omit.includes("action") && Object.keys(config.preferences).length && { preferences: config.preferences }),
    transform: fitTransform(rows, config), weights: [] };
  const dims = widths(model);
  for (const [l, n] of dims.slice(1).entries()) {
    const range = Math.sqrt(6 / dims[l]) * (l === hidden.length ? .1 : 1);
    for (let i = 0; i < n; i++) {
      model.weights.push(0);
      for (let j = 0; j < dims[l]; j++) model.weights.push(range * (rng() * 2 - 1));
    }
  }
  validateModel(model);
  return model;
}

function examples(rows, model) {
  const result = [];
  for (const d of rows) {
    if (model.loss === "outcome" ? d.outcome?.status !== "completed" :
      model.loss === "mse" ? !d.reference : d.offers.length < 2) continue;
    result.push({ inputs: d.offers.map(o => transform(model.transform, o.features)),
      utility: d.offers.map(o => o.numerator / o.expectedMinutes100), decision: d });
  }
  if (!result.length) throw new Error(`No usable ${model.loss} labels`);
  return result;
}

function backprop(model, layers, delta, gradients) {
  let derivatives = Float64Array.of(delta), end = gradients.length;
  for (let l = layers.length - 2; l >= 0; l--) {
    const x = layers[l], next = new Float64Array(x.length);
    end -= (x.length + 1) * derivatives.length;
    let offset = end;
    for (const g of derivatives) {
      gradients[offset++] += g;
      for (let i = 0; i < x.length; i++) {
        if (x[i] > 0) next[i] += g * model.weights[offset];
        gradients[offset++] += g * x[i];
      }
    }
    derivatives = next;
  }
}

function loss(model, example, gradients = null, stats = null) {
  const { inputs, utility, decision: d } = example, selected = d.selected;
  const predictions = inputs.map((x, i) => forward(model, x, d.offers[i].features)), n = predictions.length;
  const scores = predictions.map((p, i) => p.adjustment + utility[i]);
  const deriv = new Float64Array(n);
  let value = 0;
  if (model.loss === "choice") {
    const max = Math.max(...scores), exp = scores.map(s => Math.exp(s - max)), total = sum(exp);
    value = max + Math.log(total) - scores[selected];
    for (let i = 0; i < n; i++) deriv[i] = exp[i] / total - Number(i === selected);
  } else if (model.loss === "pairwise") {
    for (let i = 0; i < n; i++) if (i !== selected) {
      const diff = scores[i] - scores[selected];
      value += (Math.max(0, diff) + Math.log1p(Math.exp(-Math.abs(diff)))) / (n - 1);
      deriv[i] = 1 / ((1 + Math.exp(-diff)) * (n - 1));
      deriv[selected] -= deriv[i];
    }
  } else if (model.loss === "mse") {
    for (let i = 0; i < n; i++) {
      const diff = scores[i] - d.reference[i];
      value += diff ** 2 / n;
      deriv[i] = 2 * diff / n;
    }
  } else {
    // Only a completed, selected action has an observed duration. Rejected offers have no outcome label.
    const diff = predictions[selected].raw + Math.log1p((d.outcome.time - d.time) / 3600);
    value = diff * diff;
    deriv[selected] = 2 * diff;
  }
  if (!Number.isFinite(value)) throw new RangeError("Non-finite training loss");
  for (const [i, { layers, adjustment, raw }] of predictions.entries()) {
    if (gradients && deriv[i]) {
      const slope = model.loss === "outcome" ? 1 : bound(model) * (1 - Math.tanh(raw) ** 2);
      backprop(model, layers, d.weight * deriv[i] * slope, gradients);
    }
    if (stats) {
      stats.predictions.push(model.loss === "outcome" ? raw : scores[i]);
      stats.adjustments.push(adjustment);
      for (let l = 0; l < model.hidden.length; l++) layers[l + 1].forEach((v, j) => {
        stats.activations.push(v);
        if (v > 0) stats.alive[l].add(j);
      });
    }
  }
  return d.weight * value;
}

function gradient(model, batch, result, decay, meanWeight = null) {
  result.fill(0);
  let weight = 0;
  for (const example of batch) {
    loss(model, example, result);
    weight += example.decision.weight;
  }
  // Recursive differences estimate the same weighted objective even for a one-row batch.
  const divisor = meanWeight === null ? weight : batch.length * meanWeight;
  for (let j = 0; j < result.length; j++) result[j] = result[j] / divisor + decay * model.weights[j];
}

export function train(training, validation, input, seed, timings = [], onEpoch = null) {
  const config = configuration(input), { epochs, patience, learningRate, batchSize, clip, decay } = config;
  if (typeof seed !== "string" || !seed.length) throw new Error("Training seed required");
  const seen = new Set(training.map(d => d.seed));
  const groups = new Set(training.map(d => d.group).filter(Boolean));
  if (validation?.some(d => seen.has(d.seed) || groups.has(d.group) || d.sampling && d.sampling !== "natural"))
    throw new Error("Training and validation leakage");
  const model = initialize(training, config, seed), trainSet = examples(training, model), validSet = validation ? examples(validation, model) : [];
  const history = [], initialNorm = norm(model.weights), alerts = new Set();
  const gradients = new Float64Array(parameterCount(widths(model)));
  const recursive = config.optimizer === "sarah";
  const previous = recursive && { ...model, weights: new Float64Array(gradients.length) };
  const current = recursive && new Float64Array(gradients.length), prior = recursive && new Float64Array(gradients.length);
  const meanWeight = mean(trainSet.map(row => row.decision.weight));
  let best, bestLoss = Infinity, bestEpoch = 0, steps = 0;
  const average = (rows, stats = null) => sum(rows.map(row => loss(model, row, null, stats))) / sum(rows.map(row => row.decision.weight));
  for (let epoch = 1; epoch <= epochs; epoch++) {
    const start = performance.now(), order = shuffled(trainSet, `${seed}:${epoch}`), norms = [];
    let clipped = 0, gradientExamples = 0;
    for (let i = 0; i < order.length; i += batchSize) {
      const batch = recursive && !i ? trainSet : order.slice(i, i + batchSize);
      if (recursive && i) {
        // SARAH: refresh on the full training set each epoch, then update the
        // unclipped estimate with the same batch at consecutive iterates.
        gradient(model, batch, current, decay, meanWeight);
        gradient(previous, batch, prior, decay, meanWeight);
        for (let j = 0; j < gradients.length; j++) gradients[j] += current[j] - prior[j];
        gradientExamples += 2 * batch.length;
      } else {
        gradient(model, batch, gradients, decay);
        gradientExamples += batch.length;
      }
      if (recursive) previous.weights.set(model.weights);
      const size = norm(gradients);
      if (!Number.isFinite(size)) throw new RangeError("Non-finite gradient norm");
      norms.push(size);
      if (size > clip) clipped++;
      const rate = learningRate * (size > clip ? clip / size : 1);
      for (let j = 0; j < gradients.length; j++) model.weights[j] -= rate * gradients[j];
      steps++;
    }
    const stats = { predictions: [], adjustments: [], activations: [], alive: model.hidden.map(() => new Set()) };
    const trainingLoss = average(trainSet, stats), split = performance.now(), validationLoss = validation ? average(validSet) : null, end = performance.now();
    timings.push({ seed, epoch, steps: norms.length, gradientExamples, durationMs: end - start, trainingPerSecond: 1000 * trainSet.length / Math.max(.001, split - start),
      validationPerSecond: 1000 * validSet.length / Math.max(.001, end - split) });
    const parameterNorm = norm(model.weights);
    const saturation = stats.adjustments.filter(a => Math.abs(a) >= .99 * bound(model)).length / stats.adjustments.length;
    history.push({ epoch, trainingLoss, validationLoss, gap: validation ? validationLoss - trainingLoss : null, learningRate, parameterNorm, gradientExamples,
      gradients: describe(norms), clipping: clipped / norms.length, nonFinite: 0, saturation,
      predictions: describe(stats.predictions), adjustments: describe(stats.adjustments), activations: describe(stats.activations),
      deadReLU: model.hidden.map((n, i) => n - stats.alive[i].size) });
    if (history.at(-1).gradients.max > clip * 10) alerts.add("exploding-gradients");
    if (mean(norms) < 1e-8) alerts.add("vanishing-gradients");
    if (saturation > .2) alerts.add("saturation");
    if (parameterNorm > initialNorm * 5) alerts.add("weight-growth");
    if (validationLoss > bestLoss * 3 + .01) alerts.add("divergence");
    if (validationLoss > bestLoss && trainingLoss < history[0].trainingLoss) alerts.add("overfitting");
    if (!validation || validationLoss < bestLoss) {
      validateModel(model);
      bestLoss = validationLoss; bestEpoch = epoch; best = structuredClone(model);
    }
    onEpoch?.(model, history, bestEpoch, steps);
    if (epoch - bestEpoch >= patience) {
      if (epoch < epochs / 2) alerts.add("premature-convergence");
      break;
    }
  }
  if (history.length > 1 && history.at(-1).trainingLoss >= .99 * history[0].trainingLoss && bestLoss > .1) alerts.add("underfitting");
  return { version: 1, config, seed, model: best, bestEpoch, bestLoss, history, alerts: [...alerts], steps,
    gradientExamples: sum(history.map(h => h.gradientExamples)), trainingExamples: trainSet.length, validationExamples: validSet.length };
}
