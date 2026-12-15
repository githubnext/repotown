import { actions, QUANTUM, schema } from "./decision.js";

export const widths = model => [model.transform.columns.length, ...model.hidden, 1];
export const parameterCount = dims => dims.slice(1).reduce((n, width, i) => n + (dims[i] + 1) * width, 0);
export const bound = model => model.maximum * model.authority;
export const validPreferences = values => values && typeof values === "object" && !Array.isArray(values) &&
  Object.entries(values).every(([action, level]) => actions.includes(action) && Number.isInteger(level) && Math.abs(level) <= 4);

// Discrete preferences and the learned residual share one bounded output.
export function preference(model, features) {
  if (!model.preferences) return 0;
  for (let i = 0; i < actions.length; i++) if (features[i] === 1) return (model.preferences[actions[i]] ?? 0) / 4;
  return 0;
}
export const quantize = (value, limit) => {
  if (!Number.isFinite(value) || !Number.isFinite(limit) || limit < 0 || limit > 8 || Math.abs(value) > limit + 1e-6)
    throw new RangeError("Non-finite or unbounded adjustment");
  const ticks = Math.floor(limit * QUANTUM);
  return Math.max(-ticks, Math.min(ticks, Math.round(value * QUANTUM)));
};
// Two backends whose results differ by at most `guard` can only quantize differently inside this band.
export const nearBoundary = (value, guard) => Math.abs(Math.abs(value * QUANTUM % 1) - .5) <= guard * QUANTUM;

export function validateModel(model) {
  const t = model?.transform, columns = t?.columns;
  if (model?.version !== 1 || model.schema !== schema.version || !Array.isArray(columns) || !columns.length ||
      !Array.isArray(model.hidden) || model.hidden.length > 3 || model.hidden.some(n => !Number.isInteger(n) || n < 1 || n > 128) ||
      new Set(columns).size !== columns.length || columns.some(i => !Number.isInteger(i) || !schema.features[i]) ||
      !["impute", "center", "scale"].every(key => Array.isArray(t[key]) && t[key].length === columns.length && t[key].every(Number.isFinite)) ||
      t.scale.some(n => n <= 0) || !Number.isFinite(t.clip) || t.clip <= 0 ||
      !Array.isArray(model.weights) || model.weights.length !== parameterCount(widths(model)) || !model.weights.every(Number.isFinite) ||
      model.preferences !== undefined && !validPreferences(model.preferences) ||
      !Number.isFinite(model.authority) || model.authority < 0 || model.authority > 1 ||
      !Number.isFinite(model.maximum) || model.maximum <= 0 || model.maximum > 8) throw new TypeError("Invalid policy model");
}

export function transform(t, features) {
  return Float64Array.from(t.columns, (j, i) => {
    const value = features[j], spec = schema.features[j];
    if (!(value === null ? spec.nullable : Number.isFinite(value) && value >= spec.min && value <= spec.max))
      throw new TypeError(`Invalid inference feature ${spec.name}`);
    const x = ((value ?? t.impute[i]) - t.center[i]) / t.scale[i];
    return Math.min(t.clip, Math.max(-t.clip, x));
  });
}

// Each row is a bias followed by its input weights; hidden layers are ReLUs.
export function forward(model, input, features) {
  const layers = [input];
  let offset = 0;
  for (let l = 0; l <= model.hidden.length; l++) {
    const out = new Float64Array(model.hidden[l] ?? 1), previous = layers[l];
    for (let j = 0; j < out.length; j++) {
      let value = model.weights[offset++];
      for (const x of previous) value += x * model.weights[offset++];
      if (!Number.isFinite(value)) throw new RangeError("Non-finite policy activation");
      out[j] = l === model.hidden.length ? value : Math.max(0, value);
    }
    layers.push(out);
  }
  const raw = layers.at(-1)[0] + preference(model, features), adjustment = bound(model) * Math.tanh(raw);
  return { layers, raw, adjustment };
}

export function infer(model, features) {
  return forward(model, transform(model.transform, features), features).adjustment;
}
