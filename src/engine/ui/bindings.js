const formats = {
  number: new Intl.NumberFormat(),
  percent: new Intl.NumberFormat(undefined, { style: "percent" }),
  compact: new Intl.NumberFormat(undefined, { notation: "compact" }),
};
const token = /\{([a-zA-Z]+)\}/g;

function source(binding) {
  if (binding.pickerCount) return `pick.${binding.pickerCount}`;
  if (binding.itemInPicker) return `member.${binding.itemInPicker}`;
  return binding.field;
}

export function dependencies(binding) {
  if (binding.aggregate) return ["entities"];
  const field = source(binding);
  if (field) return [field];
  const fields = new Set(binding.when ? [source(binding.when)] : []);
  for (const text of [binding.template, binding.then, binding.else]) {
    for (const [, name] of text?.matchAll(token) ?? []) fields.add(name);
  }
  return [...fields];
}

export function renderTemplate(text, facts) {
  return text.replace(token, (_, field) => String(facts[field] ?? "\u2014").slice(0, 512)).slice(0, 512);
}

/** @param {import("./state.js").Patch} state */
export function evaluate(binding, state, missing = "\u2014") {
  const test = p => {
    const value = state[source(p)];
    if (value == null) return false;
    return "equals" in p ? value === p.equals : "above" in p ? value > p.above : !!value;
  };
  if (binding.predicate) return test(binding);
  if (binding.when || binding.template != null) {
    const text = binding.template ?? (test(binding.when) ? binding.then : binding.else);
    return renderTemplate(text, state);
  }
  let value = state[source(binding)];
  if (binding.aggregate) {
    if (!state.entities) return "\u2014";
    const { kind, state: status } = binding.filter ?? {};
    value = 0;
    for (const row of state.entities) {
      if ((kind === undefined || row.kind === kind) && (status === undefined || row.state === status)) value += binding.aggregate === "sum" ? row.count : 1;
    }
  }
  if (value == null) return missing;
  return formatValue(value, binding.format);
}

export function formatValue(value, format) {
  if (!format || typeof value !== "number") return value;
  return format === "floor" ? Math.floor(value) : formats[format].format(value);
}

// One plan per viewer. A field delta invalidates only the bindings that read it.
export function plan(bindings) {
  const inputs = new Map(), previous = new Map(), state = Object.create(null);
  bindings.forEach((binding, index) => {
    for (const field of dependencies(binding)) {
      if (!inputs.has(field)) inputs.set(field, []);
      inputs.get(field).push(index);
    }
  });
  return patch => {
    const dirty = new Set(previous.size ? [] : bindings.keys());
    for (const [key, value] of Object.entries(patch)) {
      state[key] = value;
      for (const i of inputs.get(key) ?? []) dirty.add(i);
    }
    const changes = [];
    for (const i of dirty) {
      const value = evaluate(bindings[i], state);
      if (value !== previous.get(i)) changes.push([i, value]);
      previous.set(i, value);
    }
    return changes;
  };
}
