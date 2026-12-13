import schema from "./extension.schema.json" with { type: "json" };
import { BRANCH_STATES, CHECKS, REVIEWS, STATES } from "../catalog.js";
import { OCTICONS } from "../octicons.js";
import { defineLayer } from "../minimap.js";
import { dependencies } from "./bindings.js";

export const points = Object.freeze(schema.properties.contributes.items.properties.point.enum);
export const MAX_LAYERS = 32;
export const MAX_BRANDS = 64;
const fields = new Set(schema.definitions.field.enum);
const inspectorFields = new Set(schema.definitions.inspectorField.enum);
export const isInspectorField = name => inspectorFields.has(name);
const camera = ["rotate-left", "rotate-right", "zoom-in", "zoom-out"];

// Only the keywords used by the bundled draft-07 schema. No external refs,
// extension-supplied schemas, generated code or user-supplied regexes.
function error(rule, value, path) {
  if (rule === false) return `${path}: not allowed`;
  if (rule.$ref) return error(schema.definitions[rule.$ref.slice("#/definitions/".length)], value, path);
  const type = Array.isArray(value) ? "array" : value === null ? "null" : typeof value;
  if (rule.type && ![rule.type].flat().includes(type)) return `${path}: expected ${rule.type}`;
  if ("const" in rule && value !== rule.const) return `${path}: expected ${rule.const}`;
  if (rule.enum && !rule.enum.includes(value)) return `${path}: expected one of ${rule.enum.join(", ")}`;
  if (rule.maxLength && value.length > rule.maxLength) return `${path}: exceeds ${rule.maxLength} characters`;
  if (rule.pattern && !new RegExp(rule.pattern).test(value)) return `${path}: invalid string`;
  if (rule.items) {
    if (rule.uniqueItems && new Set(value).size !== value.length) return `${path}: duplicate items`;
    if (value.length < rule.minItems || value.length > rule.maxItems) return `${path}: expected ${rule.minItems}-${rule.maxItems} items`;
    for (const [i, item] of value.entries()) {
      const issue = error(rule.items, item, `${path}[${i}]`);
      if (issue) return issue;
    }
  }
  for (const key of rule.required ?? []) if (!Object.hasOwn(value, key)) return `${path}: missing ${key}`;
  for (const [key, required] of Object.entries(rule.dependencies ?? {})) {
    if (Object.hasOwn(value, key) && required.some(k => !Object.hasOwn(value, k))) return `${path}: ${key} requires ${required}`;
  }
  if (rule.properties || rule.additionalProperties) for (const key of Object.keys(value)) {
    const property = Object.hasOwn(rule.properties ?? {}, key) ? rule.properties[key] : rule.additionalProperties;
    if (property === false) return `${path}: unknown property ${key}`;
    if (property) {
      const issue = error(property, value[key], `${path}.${key}`);
      if (issue) return issue;
    }
  }
  if (rule.oneOf && rule.oneOf.filter(r => !error(r, value, path)).length !== 1) return `${path}: expected exactly one valid variant`;
  if (rule.anyOf && !rule.anyOf.some(r => !error(r, value, path))) return `${path}: invalid value or binding`;
}

function check(ok, message) {
  if (!ok) throw new TypeError(message);
}

function checkPickerFilter(filter, path) {
  const { kind, state, review, checks } = filter;
  const states = kind === "hall" ? BRANCH_STATES : STATES[kind];
  if (state !== undefined) check([state].flat().every(s => states.includes(s)), `${path}.state: expected one of ${states.join(", ")} for ${kind}`);
  for (const field of ["blocked", "conflict", "ready"]) {
    if (field in filter) check(kind === "pull", `${path}.${field}: requires kind pull`);
  }
  for (const [field, value, allowed] of [["review", review, REVIEWS], ["checks", checks, CHECKS]]) {
    if (value === undefined) continue;
    check(kind === "pull", `${path}.${field}: requires kind pull; ${kind} allows only kind and state`);
    // Pulls without a review or checks use the empty string in the model.
    check(value === "" || allowed.includes(value), `${path}.${field}: expected one of ${allowed.join(", ")}, ""`);
  }
}

export function validate(input, picks) {
  let size = 0, nodes = 0, subscriptions = 0, legend = false;
  function bound(value, depth, svgPath = false) {
    check(depth <= 16 && ++size <= 24000, "manifest too large or deeply nested");
    if (typeof value === "string") {
      const max = svgPath ? schema.definitions.brandPath.maxLength : 512;
      check(value.length <= max, `string exceeds ${max} characters`);
    } else if (value && typeof value === "object") {
      check(Array.isArray(value) || Object.getPrototypeOf(value) === Object.prototype, "expected JSON objects");
      if (Array.isArray(value)) check(value.length <= 1024, "array exceeds 1024 items");
      for (const key of Object.keys(value)) {
        check(key.length <= 64, "property name too long");
        const inBrandPath = depth === 2 ? key === "brand" && value.point === "brands" :
          svgPath && (depth === 3 ? key === "paths" : depth === 4 && Array.isArray(value));
        bound(value[key], depth + 1, inBrandPath);
      }
    } else check(value === null || Number.isFinite(value) || typeof value === "boolean", "expected JSON data");
  }
  bound(input, 0);
  const manifest = structuredClone(input);
  const issue = error(schema, manifest, "extension");
  if (issue) throw new TypeError(issue);
  const ids = new Set(), layers = new Map(), brands = new Map(), views = new Map();
  const pickerCommands = new Set(picks);
  let minimap = false;
  for (const [index, { id, point, brand, view }] of manifest.contributes.entries()) {
    check(!ids.has(id), `duplicate contribution ${id}`);
    ids.add(id);
    if (point === "picker.views") {
      check(!picks.has(`pick.${id}`), `duplicate picker ${id}`);
      checkPickerFilter(view.filter, `extension.contributes[${index}].view.filter`);
      if (view.secondary) {
        const kind = view.secondary === "severity" ? "dependency" : "pull";
        check(view.filter.kind === kind, `picker ${id}: ${view.secondary} requires kind ${kind}`);
      }
      views.set(id, view);
      pickerCommands.add(`pick.${id}`);
      nodes++;
      continue;
    }
    if (point !== "brands") continue;
    if (brands.size >= MAX_BRANDS) throw new RangeError(`UI exceeds ${MAX_BRANDS} brands`);
    check(!Object.hasOwn(OCTICONS, id) && id !== "people" && !camera.includes(id), `reserved brand ${id}`);
    brands.set(id, brand);
    nodes++;
  }
  function checkPicker(key) {
    check(pickerCommands.has(`pick.${key}`), `unknown picker ${key}`);
  }
  function node(w, point, nested = false) {
    const inspector = point === "inspector.sections" || point === "session.context";
    nodes++;
    if (w.type === "legend") {
      check(!inspector && !nested && !legend, "the legend must be a single top-level HUD widget");
      check(Object.keys(w).every(key => ["type", "label", "visible"].includes(key)), "unsupported legend property");
      legend = true;
    }
    const layout = w.type === "row" || w.type === "column";
    if (w.picker) {
      check(point === "alerts" || point === "legend.items" || point === "hud.widgets" && w.type === "counter",
        "picker requires a HUD counter, alert badge or legend item");
      checkPicker(w.picker);
    }
    check(!w.children || layout, "only layouts can contain children");
    check(!w.series || w.type === "chart", "series requires a chart");
    check(w.max == null || w.type === "progress", "max requires progress");
    if (w.icon != null) check(brands.has(w.icon) || Object.hasOwn(OCTICONS, w.icon) || w.icon === "people" || camera.includes(w.icon), `unknown icon ${w.icon}`);
    for (const { icon } of w.markers ?? []) {
      if (icon != null) check(brands.has(icon) || Object.hasOwn(OCTICONS, icon) || icon === "people" || icon === "copilot", `unknown legend icon ${icon}`);
    }
    if (w.type === "field" || w.type === "section") check(inspector && !nested, `${w.type} requires an inspector section`);
    if (w.relation) {
      const field = { closes: "itemCloses", feature: "itemFeature", blockingPR: "itemBlockingPR" }[w.relation];
      check(w.type === "field" && w.value?.field === field && Object.keys(w.value).length === 1,
        `${w.relation} requires a direct ${field} field`);
    }
    if (inspector && w.command) {
      check(!nested && w.type === "button" && w.command === "session.create", `invalid inspector command ${w.command}`);
      check(w.label == null && w.title == null && w.icon == null, "Session labels belong to the host");
    } else if (w.type === "minimap") {
      check(!nested && !minimap, "expected one top-level minimap");
      minimap = true;
    } else if (w.type === "button") check(!nested && !w.command.startsWith("pick.") && w.command !== "session.create", `invalid toolbar command ${w.command}`);
    else if (w.command) check(w.type === "counter" && pickerCommands.has(w.command), `unknown counter command ${w.command}`);
    if (w.command?.startsWith("github.")) check(w.label == null && w.title == null && w.icon == null, "GitHub write labels belong to the host");
    for (const b of [w.value, w.label, w.title, w.max, w.visible, w.highlight?.when, ...(w.series ?? [])]) {
      if (typeof b !== "object") continue;
      subscriptions++;
      check(!("equals" in b && "above" in b), "ambiguous predicate");
      check(!b.format || b.field || b.aggregate || b.pickerCount, "format requires a field, picker count or aggregate");
      check(!b.when || !("equals" in b.when && "above" in b.when), "ambiguous conditional");
      for (const text of [b.template, b.then, b.else]) {
        if (text != null) check(!/[{}]/.test(text.replace(/\{[a-zA-Z]+\}/g, "")), "invalid template");
      }
      for (const field of dependencies(b)) {
        if (field.startsWith("pick.") && point !== "session.context") checkPicker(field.slice(5));
        else if (field.startsWith("member.") && point === "inspector.sections") checkPicker(field.slice(7));
        else {
          const world = point !== "session.context" && (field === "entities" && b.aggregate || fields.has(field));
          check(world || inspector && isInspectorField(field), `unknown field ${field}`);
        }
      }
    }
    for (const child of w.children ?? []) node(child, point, true);
  }
  for (const { id, point, widget, item, layer } of manifest.contributes) {
    if (point === "brands" || point === "picker.views") continue;
    if (point === "minimap.layers") {
      if (layers.size >= MAX_LAYERS) throw new RangeError(`UI exceeds ${MAX_LAYERS} minimap layers`);
      try { layers.set(id, defineLayer(layer, `minimap.layers.${id}`, checkPicker)); }
      catch (err) { throw new TypeError(err.message); }
      nodes++;
      continue;
    }
    if (point === "alerts") check(widget.type === "badge", `unsupported contribution at ${point}`);
    node(item ?? widget, point);
  }
  return { manifest, count: nodes, subscriptions, layers, brands, views, minimap, legend };
}
