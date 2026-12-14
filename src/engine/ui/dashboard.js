import schema from "./dashboard.schema.json" with { type: "json" };
import { compile } from "../query.js";
import { TABLES } from "../minimap.js";

export const DASHBOARD_API_VERSION = schema.properties.apiVersion.const;
export const DASHBOARD_VISUALIZATIONS = Object.freeze([...schema.definitions.panel.properties.spec.properties.plugin.properties.kind.enum]);

function check(rule, value, path) {
  if (rule.$ref) return check(schema.definitions[rule.$ref.slice("#/definitions/".length)], value, path);
  const type = Array.isArray(value) ? "array" : value === null ? "null" : typeof value;
  if (rule.type && type !== rule.type && !(rule.type === "integer" && Number.isInteger(value))) throw new TypeError(`${path}: expected ${rule.type}`);
  if ("const" in rule && value !== rule.const) throw new TypeError(`${path}: expected ${rule.const}`);
  if (rule.enum && !rule.enum.includes(value)) throw new TypeError(`${path}: expected one of ${rule.enum.join(", ")}`);
  if (type === "string") {
    if (value.length < (rule.minLength ?? 0) || value.length > (rule.maxLength ?? Infinity)) throw new RangeError(`${path}: invalid length`);
    if (rule.pattern && !new RegExp(rule.pattern).test(value)) throw new TypeError(`${path}: invalid format`);
  }
  if (type === "number" && (!Number.isFinite(value) || value < (rule.minimum ?? -Infinity) || value > (rule.maximum ?? Infinity))) throw new RangeError(`${path}: out of range`);
  if (type === "array") {
    if (value.length < (rule.minItems ?? 0) || value.length > (rule.maxItems ?? Infinity)) throw new RangeError(`${path}: invalid number of items`);
    for (let index = 0; index < value.length; index++) {
      if (!Object.hasOwn(value, index)) throw new TypeError(`${path}[${index}]: missing array item`);
      check(rule.items, value[index], `${path}[${index}]`);
    }
  }
  if (type === "object") {
    if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) throw new TypeError(`${path}: expected a JSON object`);
    const keys = Object.keys(value);
    if (keys.length < (rule.minProperties ?? 0) || keys.length > (rule.maxProperties ?? Infinity)) throw new RangeError(`${path}: invalid number of properties`);
    for (const key of rule.required ?? []) if (!Object.hasOwn(value, key)) throw new TypeError(`${path}: missing ${key}`);
    for (const key of keys) {
      const property = Object.hasOwn(rule.properties ?? {}, key) ? rule.properties[key] : rule.additionalProperties;
      if (property === false || property === undefined) throw new TypeError(`${path}: unknown property ${key}`);
      check(property, value[key], `${path}.${key}`);
    }
  }
}

/**
 * Validate a JSON dashboard and compile all SQL before returning a candidate.
 * @param {any} input
 * @param {Record<string, string>} [overrides]
 * @param {{ start: number, end: number } | ((duration: number) => { start: number, end: number })} [range]
 */
export function compileDashboard(input, overrides = {}, range = { start: 0, end: 0 }) {
  check(schema, input, "dashboard");
  const definition = structuredClone(input), queries = [], variables = Object.create(null);
  const durationText = definition.spec.duration ?? "1h";
  const duration = Number(durationText.slice(0, -1)) * { s: 1, m: 60, h: 3600, d: 86400 }[durationText.at(-1)];
  if (duration > 1e9) throw new RangeError("dashboard.spec.duration: exceeds 1e9 simulation seconds");
  const bounds = typeof range === "function" ? range(duration) : range;
  for (const [index, variable] of (definition.spec.variables ?? []).entries()) {
    const { name, value, constant = false } = variable.spec;
    if (Object.hasOwn(variables, name)) throw new TypeError(`dashboard.spec.variables[${index}].spec.name: duplicate variable ${name}`);
    if (name === "range_start" || name === "range_end") throw new TypeError(`dashboard.spec.variables[${index}].spec.name: ${name} is reserved for the time range`);
    const override = overrides[name];
    variables[name] = !constant && typeof override === "string" && override.length <= 512 ? override : value;
  }
  const queryParameters = { ...variables, range_start: bounds.start, range_end: bounds.end };
  for (const [id, panel] of Object.entries(definition.spec.panels)) {
    if (!/^[a-z][a-z0-9-]{0,63}$/.test(id)) throw new TypeError(`dashboard.spec.panels.${id}: invalid panel id`);
    const plugin = panel.spec.plugin;
    for (const key of ["timeField", "xUnit", "seriesField", "transform"]) if (key in plugin.spec && plugin.kind !== "TimeSeriesChart") {
      throw new TypeError(`dashboard.spec.panels.${id}.spec.plugin.spec.${key}: requires TimeSeriesChart`);
    }
    if (plugin.spec.xUnit && plugin.spec.transform) throw new TypeError(`dashboard.spec.panels.${id}: rate requires simulation time`);
    if ("columns" in plugin.spec && plugin.kind !== "Table") throw new TypeError(`dashboard.spec.panels.${id}.spec.plugin.spec.columns: requires Table`);
    if ("valueField" in plugin.spec && plugin.kind === "Table") throw new TypeError(`dashboard.spec.panels.${id}.spec.plugin.spec.valueField: not supported for Table`);
    if (plugin.spec.columns && new Set(plugin.spec.columns.map(column => column.name)).size !== plugin.spec.columns.length) {
      throw new TypeError(`dashboard.spec.panels.${id}.spec.plugin.spec.columns: duplicate column`);
    }
    const required = plugin.kind === "Table" ? (plugin.spec.columns ?? []).map(column => column.name) :
      [plugin.spec.valueField ?? "value"];
    if (plugin.kind === "TimeSeriesChart") {
      required.push(plugin.spec.timeField ?? "time");
      if (plugin.spec.seriesField) required.push(plugin.spec.seriesField);
    }
    const ids = new Set();
    for (const [index, query] of panel.spec.queries.entries()) {
      const spec = query.spec.plugin.spec;
      const path = `dashboard.spec.panels.${id}.spec.queries[${index}].spec.plugin.spec`;
      if (ids.has(spec.id)) throw new TypeError(`${path}.id: duplicate query ${spec.id}`);
      ids.add(spec.id);
      let compiled;
      try { compiled = compile(spec.query, { tables: [...TABLES, "observations", "policy"], parameters: queryParameters }); }
      catch (error) { throw new TypeError(`${path}.query: ${error.message}`); }
      for (const name of required) if (compiled.selects.some(select => !select.columns.includes(name))) {
        throw new TypeError(`${path}.query: ${plugin.kind} requires column ${name} in every SELECT; use AS ${name} or change the panel field`);
      }
      queries.push({ panel: id, id: spec.id, sql: spec.query, ghql: compiled.ghql,
        dependencies: [...new Set(compiled.selects.map(select => select.table))],
        parameters: compiled.parameters ?? [],
        columns: [...new Set(compiled.selects.flatMap(select => select.columns))] });
    }
  }
  const laidOut = new Set();
  for (const [index, layout] of definition.spec.layouts.entries()) {
    const placed = [];
    for (const [itemIndex, item] of layout.spec.items.entries()) {
      const path = `dashboard.spec.layouts[${index}].spec.items[${itemIndex}]`;
      const id = item.content.$ref.slice("#/spec/panels/".length);
      if (!Object.hasOwn(definition.spec.panels, id)) throw new TypeError(`${path}.content.$ref: unknown panel ${id}`);
      if (laidOut.has(id)) throw new TypeError(`${path}.content.$ref: duplicate panel ${id}`);
      if (item.x + item.width > 12) throw new RangeError(`${path}: item exceeds the 12-column grid`);
      if (placed.some(other => item.x < other.x + other.width && other.x < item.x + item.width &&
          item.y < other.y + other.height && other.y < item.y + item.height)) throw new RangeError(`${path}: grid items overlap`);
      laidOut.add(id);
      placed.push(item);
    }
  }
  for (const id of Object.keys(definition.spec.panels)) if (!laidOut.has(id)) throw new TypeError(`dashboard.spec.panels.${id}: panel has no layout item`);
  return { definition, variables, duration, queries };
}
