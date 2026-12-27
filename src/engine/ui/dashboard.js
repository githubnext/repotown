import schema from "./dashboard.schema.json" with { type: "json" };
import { compile } from "../query.js";
import { TABLES } from "../minimap.js";
import { jsonPropertyPath } from "../util.js";
import { expectedKeys } from "./expected-keys.js";
import { calendarOrigin } from "./activity.js";

export const DASHBOARD_LANGUAGE = schema.title;
export const DASHBOARD_API_VERSION = schema.properties.apiVersion.const;
export const DASHBOARD_VISUALIZATIONS = Object.freeze([...schema.definitions.panel.properties.type.enum]);
// Only the docked dashboard runs its queries, so the budget applies per dashboard.
export const MAX_DASHBOARD_QUERIES = 32;
export const DASHBOARD_TABLES = Object.freeze([...TABLES, "workflow_runs", "observations", "policy", "study"]);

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
    if (Object.keys(value).length > (rule.maxProperties ?? Infinity)) throw new RangeError(`${path}: too many properties`);
    for (const key of rule.required ?? []) {
      if (!Object.hasOwn(value, key)) throw new TypeError(`${jsonPropertyPath(path, key)}: missing required property${expectedKeys(rule)}`);
    }
    for (const key of Object.keys(value)) {
      const at = jsonPropertyPath(path, key);
      const property = Object.hasOwn(rule.properties ?? {}, key) ? rule.properties[key] : rule.additionalProperties;
      if (property === false || property === undefined) throw new TypeError(`${at}: unknown property${expectedKeys(rule)}`);
      check(property, value[key], at);
    }
  }
}

/**
 * Validate a JSON dashboard and compile all SQL before returning a candidate.
 * @param {any} input
 * @param {Record<string, string>} [overrides]
 * @param {{ start: number, end: number } | ((duration: number) => { start: number, end: number })} [range]
 * @param {string} [path] JSON path of the dashboard definition in its source document.
 * @param {string | null} [selectionId]
 */
export function compileDashboard(input, overrides = {}, range = { start: 0, end: 0 }, path = "dashboard", selectionId = null) {
  check(schema, input, path);
  const definition = structuredClone(input), queries = [], variables = Object.create(null);
  const durationText = definition.duration ?? "1h";
  const duration = Number(durationText.slice(0, -1)) * { s: 1, m: 60, h: 3600, d: 86400 }[durationText.at(-1)];
  if (duration > 1e9) throw new RangeError(`${path}.duration: exceeds 1e9 simulation seconds`);
  const bounds = typeof range === "function" ? range(duration) : range;
  for (const [index, variable] of (definition.variables ?? []).entries()) {
    const { name, value, constant = false } = variable;
    if (Object.hasOwn(variables, name)) throw new TypeError(`${path}.variables[${index}].name: duplicate variable ${name}`);
    if (name === "range_start" || name === "range_end") throw new TypeError(`${path}.variables[${index}].name: ${name} is reserved for the time range`);
    if (name === "selection_id") throw new TypeError(`${path}.variables[${index}].name: ${name} is reserved for the selected item`);
    const override = overrides[name];
    variables[name] = !constant && typeof override === "string" && override.length <= 512 ? override : value;
  }
  const queryParameters = { ...variables, range_start: bounds.start, range_end: bounds.end,
    ...(definition.context && { selection_id: selectionId }) };
  const panelIds = new Set();
  for (const [position, panel] of definition.panels.entries()) {
    const { id, type, options = {}, targets } = panel;
    const panelPath = `${path}.panels[${position}]`;
    if (panelIds.has(id)) throw new TypeError(`${panelPath}.id: duplicate panel ${id}`);
    panelIds.add(id);
    const xy = ["line", "logline", "scatter"].includes(type);
    if (options.seriesField && !xy && type !== "timeseries" && type !== "stat" && type !== "boxplot")
      throw new TypeError(`${panelPath}.options.seriesField: requires timeseries, line, logline, scatter, stat or boxplot`);
    if ("meanInterval" in options && type !== "boxplot" && type !== "bar") throw new TypeError(`${panelPath}.options.meanInterval: requires boxplot or bar`);
    if (options.xField && !xy && type !== "bar")
      throw new TypeError(`${panelPath}.options.xField: requires line, logline, scatter or bar`);
    if (options.xUnit && !xy && type !== "timeseries")
      throw new TypeError(`${panelPath}.options.xUnit: requires timeseries, line, logline or scatter`);
    if (options.transform && type !== "timeseries") throw new TypeError(`${panelPath}.options.transform: requires timeseries`);
    if ("bins" in options && type !== "histogram") throw new TypeError(`${panelPath}.options.bins: requires histogram`);
    if ("timeField" in options && type !== "timeseries" && type !== "activity") {
      throw new TypeError(`${panelPath}.options.timeField: requires timeseries or activity`);
    }
    for (const key of ["bucket", "rows", "aggregate", "tone", "layout", "calendar"]) if (key in options && type !== "activity") {
      throw new TypeError(`${panelPath}.options.${key}: requires activity`);
    }
    if (options.layout === "calendar") {
      if (!options.calendar || calendarOrigin(options.calendar.startDate) === null)
        throw new TypeError(`${panelPath}.options.calendar: requires a valid UTC startDate and dayLength`);
      if ("bucket" in options || "rows" in options) throw new TypeError(`${panelPath}.options: calendar uses daily cells and seven weekday columns`);
    } else if ("calendar" in options) throw new TypeError(`${panelPath}.options.calendar: requires calendar layout`);
    if (options.bucket && Number(options.bucket.slice(0, -1)) * { s: 1, m: 60, h: 3600, d: 86400 }[options.bucket.at(-1)] > 1e9) {
      throw new RangeError(`${panelPath}.options.bucket: exceeds 1e9 simulation seconds`);
    }
    if (options.xUnit && options.transform) throw new TypeError(`${panelPath}.options.transform: rate requires simulation time`);
    if ("progress" in options) {
      if (type !== "stat") throw new TypeError(`${panelPath}.options.progress: requires stat`);
      if (("max" in options.progress) === ("maxField" in options.progress)) throw new TypeError(`${panelPath}.options.progress: set exactly one of max or maxField`);
    }
    if ("columns" in options && type !== "table") throw new TypeError(`${panelPath}.options.columns: requires table`);
    if ("valueField" in options && type === "table") throw new TypeError(`${panelPath}.options.valueField: not supported for table`);
    const columns = new Set();
    for (const [index, { name }] of (options.columns ?? []).entries()) {
      if (columns.has(name)) throw new TypeError(`${panelPath}.options.columns[${index}].name: duplicate column ${name}`);
      columns.add(name);
    }
    // Activity counts rows unless a value is configured or needed by the aggregate.
    const required = type === "table" ? [...columns] :
      type === "activity" ? [options.timeField ?? "time",
        ...(options.valueField || options.aggregate === "max" || options.aggregate === "increase" ? [options.valueField ?? "value"] : [])] :
      [options.valueField ?? "value"];
    if (options.progress?.maxField) required.push(options.progress.maxField);
    if (type === "timeseries") required.push(options.timeField ?? "time");
    if (xy || type === "bar") required.push(options.xField ?? (type === "bar" ? "label" : "x"));
    if (options.seriesField) required.push(options.seriesField);
    const ids = new Set();
    for (const [index, { refId, rawSql }] of targets.entries()) {
      const targetPath = `${panelPath}.targets[${index}]`;
      if (ids.has(refId)) throw new TypeError(`${targetPath}.refId: duplicate target ${refId}`);
      ids.add(refId);
      let compiled;
      try { compiled = compile(rawSql, { tables: DASHBOARD_TABLES, parameters: queryParameters }); }
      catch (error) { throw new TypeError(`${targetPath}.rawSql: ${error.message}`); }
      for (const name of required) if (compiled.selects.some(select => !select.columns.includes(name))) {
        throw new TypeError(`${targetPath}.rawSql: ${type} requires column ${name} in every SELECT; use AS ${name} or change the panel field`);
      }
      queries.push({ panel: id, id: refId, sql: rawSql, ghql: compiled.ghql, unit: options.unit ?? null,
        dependencies: [...new Set(compiled.selects.map(select => select.table))],
        parameters: compiled.parameters ?? [],
        columns: [...new Set(compiled.selects.flatMap(select => select.columns))] });
    }
  }
  if (queries.length > MAX_DASHBOARD_QUERIES) throw new RangeError(`${path}: a dashboard may contain at most ${MAX_DASHBOARD_QUERIES} queries`);
  return { definition, variables, duration, queries };
}
