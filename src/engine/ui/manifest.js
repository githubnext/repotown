import schema from "./extension.schema.json" with { type: "json" };
import { CHECKS, REVIEWS, SCAN_SEVERITIES, SEVERITIES, STATES } from "../catalog.js";
import { pullStatus } from "../model.js";
import { OCTICONS } from "../octicons.js";
import { defineLayer, TABLES } from "../minimap.js";
import { defineCutScene } from "../mosaic.js";
import { compile } from "../query.js";
import { defineActions } from "../actions.js";
import { defineWorkflow } from "../workflow.js";
import { dependencies } from "./bindings.js";
import { canonicalLocale, messages } from "./locales.js";
import { MAX_BODY } from "../issues.js";
import { contrast, rgbHex } from "../render/palette.js";
import { buildingStates, compileTile } from "../render/tiles.js";
import { jsonPropertyPath } from "../util.js";
import { expectedKeys } from "./expected-keys.js";

export const points = Object.freeze(schema.properties.contributes.items.properties.point.enum);
export const MAX_LAYERS = 32;
export const MAX_BRANDS = 64;
const PROJECT_TABLES = ["issues", "pulls", "agents", "entities"];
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
  const types = [rule.type].flat();
  if (rule.type && !types.includes(type) && !(types.includes("integer") && typeof value === "number" && Number.isInteger(value))) {
    return `${path}: expected ${rule.type}`;
  }
  if ("const" in rule && value !== rule.const) return `${path}: expected ${rule.const}`;
  if (typeof value === "number" && (value < rule.minimum || value > rule.maximum)) return `${path}: expected ${rule.minimum} through ${rule.maximum}`;
  if (rule.not && !error(rule.not, value, path)) return `${path}: cannot combine ${rule.not.required.join(" and ")}`;
  if (!rule.items && rule.maxItems && Array.isArray(value) && value.length > rule.maxItems) return `${path}: expected at most ${rule.maxItems} items`;
  if (rule.enum && !rule.enum.includes(value)) return `${path}: expected one of ${rule.enum.join(", ")}`;
  if (rule.maxLength && value.length > rule.maxLength) return `${path}: exceeds ${rule.maxLength} characters`;
  if (rule.minProperties && Object.keys(value).length < rule.minProperties) return `${path}: expected at least ${rule.minProperties} properties`;
  if (rule.pattern && !new RegExp(rule.pattern).test(value)) return `${path}: invalid string`;
  if (rule.items) {
    if (rule.uniqueItems && new Set(value).size !== value.length) return `${path}: duplicate items`;
    if (value.length < rule.minItems || value.length > rule.maxItems) return `${path}: expected ${rule.minItems}-${rule.maxItems} items`;
    for (const [i, item] of value.entries()) {
      const issue = error(rule.items, item, `${path}[${i}]`);
      if (issue) return issue;
    }
  }
  for (const key of rule.required ?? []) {
    if (!Object.hasOwn(value, key)) return `${jsonPropertyPath(path, key)}: missing required property${expectedKeys(rule)}`;
  }
  for (const [key, required] of Object.entries(rule.dependencies ?? {})) {
    if (!Object.hasOwn(value, key)) continue;
    if (Array.isArray(required)) {
      if (required.some(k => !Object.hasOwn(value, k))) return `${path}: ${key} requires ${required}`;
    } else {
      const issue = error(required, value, path);
      if (issue) return issue;
    }
  }
  if (rule.properties || rule.additionalProperties) for (const key of Object.keys(value)) {
    const known = Object.hasOwn(rule.properties ?? {}, key);
    const property = known ? rule.properties[key] : rule.additionalProperties;
    const at = jsonPropertyPath(path, key);
    if (!known && property === false) return `${at}: unknown property${expectedKeys(rule)}`;
    if (property !== undefined) {
      const issue = error(property, value[key], at);
      if (issue) return issue;
    }
  }
  if (rule.oneOf) {
    const issues = rule.oneOf.map(r => error(r, value, path));
    if (issues.filter(issue => !issue).length !== 1) {
      // Contributions and widgets have tags; other variants use mutually exclusive keys.
      const tag = rule.properties.point ? "point" : rule.properties.type ? "type" : rule.properties.target ? "target" : null;
      if (!tag) {
        const keys = rule.oneOf.map(r => r.required[0]);
        const present = keys.filter(key => Object.hasOwn(value, key));
        if (present.length === 1) return issues[keys.indexOf(present[0])];
        return `${path}: expected exactly one of ${keys.join(", ")}`;
      }
      const index = rule.oneOf.findIndex(r => !error(r.properties[tag], value[tag], path) &&
        !(value.picker && r.properties.picker === false));
      return issues[index] ?? `${path}: expected exactly one valid variant`;
    }
  }
  if (rule.anyOf && !rule.anyOf.some(r => !error(r, value, path))) {
    if (rule === schema.definitions.alternatives) return `${path}: expected a string or a nonempty array of distinct strings`;
    if (rule === schema.definitions.accessibleValue) return `${path}: expected a nonempty accessible label, number or binding`;
    if (rule === schema.definitions.value && type === "object") return error(schema.definitions.binding, value, path);
    if (rule === schema.definitions.source) return `${path}: unknown field`;
    if (rule === schema.definitions.widget) return `${path}.picker: requires a counter or badge`;
    return `${path}: invalid value or binding`;
  }
}

function checkTemplate(template, path, checkField) {
  check(!/[{}]/.test(template.replace(/\{[a-zA-Z]+\}/g, "")), `${path}: invalid template`);
  for (const field of dependencies({ template })) checkField(field, path);
}

function checkItemTemplate(template, path, point) {
  checkTemplate(template, path, (field, at) => {
    check(isInspectorField(field), `${at}: unknown field ${field} in ${point}`);
  });
}

function check(ok, message) {
  if (!ok) throw new TypeError(message);
}

const allStates = [...new Set(Object.values(buildingStates).flat())];

function checkFilterState({ kind, state }, path) {
  if (state === undefined) return;
  const states = kind === undefined ? allStates : buildingStates[kind];
  check([state].flat().every(s => states.includes(s)), `${path}.state: expected one of ${states.join(", ")} for ${kind ?? "any building"}`);
}

// Enumerate the model's possible PRs, not the current town's search results.
const possiblePulls = [];
for (const state of STATES.pull) for (const review of [...REVIEWS, ""]) for (const checks of [...CHECKS, ""]) {
  for (const requireCI of [false, true]) {
    const pull = { state, review, checks, requireCI };
    for (const blocker of [false, true]) possiblePulls.push({ ...pull, ...pullStatus(pull, blocker) });
  }
}

function checkPickerFilter(filter, path) {
  const { kind, review, checks, severity } = filter;
  if (kind === "person") {
    check(Object.keys(filter).length === 1, `${path}: person allows only kind`);
    return;
  }
  checkFilterState(filter, path);
  if (severity !== undefined) {
    check(kind === "dependency" || kind === "scan" || kind === "advisory", `${path}.severity: requires kind dependency, scan or advisory`);
    const allowed = kind === "scan" ? SCAN_SEVERITIES : SEVERITIES;
    check([severity].flat().every(s => allowed.includes(s)), `${path}.severity: expected one of ${allowed.join(", ")}`);
  }
  for (const field of ["blocked", "conflict", "ready"]) {
    if (field in filter) check(kind === "pull", `${path}.${field}: requires kind pull`);
  }
  for (const [field, value, allowed] of [["review", review, REVIEWS], ["checks", checks, CHECKS]]) {
    if (value === undefined) continue;
    check(kind === "pull", `${path}.${field}: requires kind pull; ${kind} allows only ${kind === "dependency" || kind === "scan" || kind === "advisory" ? "kind, state and severity" : "kind and state"}`);
    // Pulls without a review or checks use the empty string in the model.
    check([value].flat().every(v => v === "" || allowed.includes(v)), `${path}.${field}: expected one of ${allowed.join(", ")}, ""`);
  }
  if (kind !== "pull" || (filter.ready === undefined && filter.blocked === undefined && filter.conflict === undefined)) return;
  let candidates = possiblePulls;
  for (const field of ["ready", "blocked", "conflict", "state", "review", "checks"]) {
    if (!(field in filter)) continue;
    const values = [filter[field]].flat();
    const matches = candidates.filter(pull => values.includes(pull[field]));
    if (!matches.length) {
      const allowed = new Set(candidates.map(pull => JSON.stringify(pull[field])));
      throw new TypeError(`${path}.${field}: incompatible with other PR filters; expected one of ${[...allowed].join(", ")}`);
    }
    candidates = matches;
  }
}

export function validate(input, picks) {
  try { return validateManifest(input, picks); }
  catch (err) {
    const index = /^extension\.contributes\[(\d+)\]/.exec(err.message)?.[1];
    const id = input?.contributes?.[index]?.id;
    if (index && /\b(?:palette|tones?|brand|theme|color|icon|contrast|markers|accessible)\b|\.series:/.test(err.message) &&
        typeof id === "string" && typeof input.id === "string" &&
        [input.id, id].every(key => /^[a-z][a-zA-Z0-9.-]{0,63}$/.test(key))) err.message += ` (${input.id} / ${id})`;
    throw err;
  }
}

function validateManifest(input, picks) {
  let size = 0, nodes = 0, subscriptions = 0, legend = false;
  function bound(value, path, depth, svgPath = false, issueBody = false) {
    check(depth <= 16 && ++size <= 24000, `${path}: manifest too large or deeply nested`);
    if (typeof value === "string") {
      const max = svgPath ? schema.definitions.brandPath.maxLength : issueBody ? MAX_BODY : 512;
      check(value.length <= max, `${path}: string exceeds ${max} characters`);
    } else if (value && typeof value === "object") {
      const array = Array.isArray(value);
      check(array || Object.getPrototypeOf(value) === Object.prototype, `${path}: expected JSON objects`);
      if (array) check(value.length <= 1024, `${path}: array exceeds 1024 items`);
      for (const key of Object.keys(value)) {
        check(key.length <= 64, `${path}: property name too long`);
        const at = array && /^(0|[1-9]\d*)$/.test(key) ? `${path}[${key}]` : jsonPropertyPath(path, key);
        const inBrandPath = depth === 2 ? key === "brand" && value.point === "brands" :
          svgPath && (depth === 3 ? key === "paths" : depth === 4 && array);
        const inIssueBody = depth === 2 ? key === "view" && value.point === "issue.templates" :
          issueBody && depth === 3 && key === "body";
        bound(value[key], at, depth + 1, inBrandPath, inIssueBody);
      }
    } else check(value === null || Number.isFinite(value) || typeof value === "boolean", `${path}: expected JSON data`);
  }
  bound(input, "extension", 0);
  const manifest = structuredClone(input);
  const issue = error(schema, manifest, "extension");
  if (issue) throw new TypeError(issue);
  const ids = new Set(), layers = new Map(), brands = new Map(), views = new Map(), actions = [];
  const pickerCommands = new Set(picks);
  let minimap = false;
  const dialogs = new Map(), lots = new Map(), recipes = [], tabs = new Map();
  const groups = new Map(), lotActions = new Map(), templates = [], prompts = [];
  const bars = [], cityLayers = [], tiles = [], locales = new Map(), settings = new Map();
  const dashboards = [], metrics = [], projects = [], cutScenes = [];
  let attention, queueCards, projection;
  const interactions = {};
  for (const [index, { id, point, brand, view, action, interaction, lot }] of manifest.contributes.entries()) {
    const path = `extension.contributes[${index}]`;
    check(!ids.has(id), `${path}.id: duplicate contribution ${id}`);
    ids.add(id);
    if (point === "dashboards" || point === "metrics") {
      check(/^[a-z][a-z0-9.-]{0,63}$/.test(manifest.id), `${path}: analytics extension id must be lowercase`);
      const entries = point === "dashboards" ? dashboards : metrics;
      check(entries.length < 16, `${path}: at most 16 ${point} per extension`);
      if (point === "dashboards") dashboards.push({ id, definition: view, path: `${path}.view` });
      else metrics.push({ id, sql: view.query, interval: view.interval, capacity: view.capacity });
      continue;
    }
    if (point === "navigation.groups" || point === "lots.actions") {
      const entries = point === "navigation.groups" ? groups : lotActions;
      check(!entries.has(view.kind), `${path}.view: duplicate ${point} kind ${view.kind}`);
      if (point === "lots.actions") {
        check(!view.aboutLabel || view.kind === "issue", `${path}.view.aboutLabel: requires issue`);
        check(!view.cloudHint || view.kind === "task", `${path}.view.cloudHint: requires task`);
        check(view.icon == null || view.icon === "copilot" || Object.hasOwn(OCTICONS, view.icon), `${path}.view.icon: unknown icon`);
      } else if (view.row) {
        checkItemTemplate(view.row, `${path}.view.row`, point);
      }
      entries.set(view.kind, view);
      nodes++;
    }
    if (point === "issue.templates") {
      check(view.kind !== "person" || view.state == null, `${path}.view.state: requires a building`);
      checkFilterState(view, `${path}.view`);
      check(view.healthBelow == null || view.kind === "pull" && view.healthBelow > 0 && view.healthBelow <= 100, `${path}.view.healthBelow: expected a pull threshold in (0, 100]`);
      check(view.assignee !== "avatar" || view.kind === "person", `${path}.view.assignee: avatar requires person`);
      check(view.assignee !== "engine" || view.kind === "agent", `${path}.view.assignee: engine requires agent`);
      templates.push(view);
      nodes++;
    }
    if (lot) {
      check(!lots.has(lot.district), `${path}: duplicate lot district ${lot.district}`);
      lots.set(lot.district, lot);
      nodes++;
    }
    if (interaction) {
      for (const [key, value] of Object.entries(interaction)) {
        check(!Object.hasOwn(interactions, key), `${path}: duplicate interaction ${key}`);
        interactions[key] = value;
      }
      nodes++;
    }
    if (action) actions.push({ ...action, extension: manifest.id, id });
    if (point === "picker.views") {
      check(!picks.has(`pick.${id}`), `${path}.id: duplicate picker ${id}`);
      checkPickerFilter(view.filter, `${path}.view.filter`);
      for (const field of ["headingWithLab", "order"]) {
        if (field in view) check(view.filter.kind === "agent", `${path}.view.${field}: requires kind agent`);
      }
      if (view.secondary?.template) {
        checkItemTemplate(view.secondary.template, `${path}.view.secondary.template`, point);
      } else if (view.secondary) {
        const kinds = view.secondary === "severity" ? ["dependency", "scan", "advisory"] : ["pull"];
        check(kinds.includes(view.filter.kind), `${path}.view.secondary: ${view.secondary} requires kind ${kinds.join(" or ")}`);
      }
      views.set(id, view);
      pickerCommands.add(`pick.${id}`);
      nodes++;
      continue;
    }
    if (point !== "brands") continue;
    if (brand.fg) check(contrast(rgbHex(brand.fg), rgbHex(brand.bg)) >= 3,
      `${path}.brand.fg: logo needs at least 3:1 contrast against brand.bg`);
    if (brands.size >= MAX_BRANDS) throw new RangeError(`UI exceeds ${MAX_BRANDS} brands`);
    check(!Object.hasOwn(OCTICONS, id) && id !== "people" && !camera.includes(id), `${path}.id: reserved brand ${id}`);
    brands.set(id, brand);
    nodes++;
  }
  function checkPicker(key, path) {
    check(pickerCommands.has(`pick.${key}`), `${path}: unknown picker ${key}`);
  }
  function sessionAction(id) {
    return actions.some(a => a.id === id && a.command === "session.create");
  }
  function node(w, point, path, nested = false) {
    const session = point === "session.context" || point === "session.review";
    const itemOnly = session || point === "tooltip.fields";
    const crate = point === "queue.review" || point === "queue.cards";
    const setting = point === "settings.controls";
    const inspector = point === "inspector.sections" || point === "dialog.views" || itemOnly || crate;
    if (w.target) check(point === "tooltip.fields", `${path}.target: requires tooltip.fields`);
    if (w.forAction) check(session && sessionAction(w.forAction),
      `${path}.forAction: expected a local session.create action on a session row`);
    nodes++;
    if (w.type === "legend") {
      check(!inspector && !nested && !legend, `${path}.type: the legend must be a single top-level HUD widget`);
      for (const key of Object.keys(w)) check(["type", "label", "visible"].includes(key), `${path}.${key}: unsupported legend property`);
      legend = true;
    }
    const layout = w.type === "row" || w.type === "column";
    if (w.type === "ticker" || w.type === "goal") check(point === "hud.widgets" && !nested, `${path}.type: ${w.type} requires a top-level HUD widget`);
    if (w.avatar || w.command === "goal") check(w.type === "goal", `${path}: goal commands and avatars require a goal widget`);
    if (w.picker) {
      check(point === "alerts" || point === "legend.items" || point === "hud.widgets" && w.type === "counter",
        `${path}.picker: picker requires a HUD counter, alert badge or legend item`);
      checkPicker(w.picker, `${path}.picker`);
    }
    check(!w.children || layout, `${path}.children: only layouts can contain children`);
    check(!w.series || w.type === "chart", `${path}.series: series requires a chart`);
    check(w.max == null || w.type === "progress", `${path}.max: max requires progress`);
    if (w.trend) check(w.type === "counter" && point === "hud.widgets" && !nested,
      `${path}.trend: requires a top-level HUD counter`);
    if (w.trend?.samples != null) check(Number.isInteger(w.trend.samples) && w.trend.samples >= 2 && w.trend.samples <= 32,
      `${path}.trend.samples: expected an integer from 2 through 32`);
    if (w.icon != null) check(brands.has(w.icon) || Object.hasOwn(OCTICONS, w.icon) || w.icon === "people" || w.icon === "copilot" || camera.includes(w.icon), `${path}.icon: unknown icon`);
    for (const [i, { icon }] of (w.markers ?? []).entries()) {
      if (icon != null) check(brands.has(icon) || Object.hasOwn(OCTICONS, icon) || icon === "people" || icon === "copilot", `${path}.markers[${i}].icon: unknown legend icon`);
    }
    if (w.type === "field" || w.type === "section") check(inspector && !nested, `${path}.type: ${w.type} requires an inspector section`);
    if (w.type === "sourceBrowser") {
      check(point === "inspector.sections" && !nested, `${path}.type: sourceBrowser requires inspector.sections`);
      subscriptions++;
    }
    if (w.relation) {
      const field = { closes: "itemCloses", feature: "itemFeature", blockingPR: "itemBlockingPR" }[w.relation];
      check(w.type === "field" && w.value?.field === field && Object.keys(w.value).length === 1,
        `${path}.relation: ${w.relation} requires a direct ${field} field`);
    }
    if (inspector && w.command) {
      check(!nested && w.type === "button" && w.command === "session.create", `${path}.command: invalid inspector command ${w.command}`);
      for (const key of ["label", "title"]) check(w[key] == null || !error(schema.definitions.caption, w[key], path), `${path}.${key}: expected static session text`);
    } else if (w.type === "minimap") {
      check(!nested && !minimap, `${path}.type: expected one top-level minimap`);
      minimap = true;
    } else if (w.type === "button") check(!nested && !w.command.startsWith("pick.") && w.command !== "session.create", `${path}.command: invalid toolbar command ${w.command}`);
    else if (w.command && w.type !== "goal") check(w.type === "counter" && pickerCommands.has(w.command), `${path}.command: unknown counter command ${w.command}`);
    if (w.command?.startsWith("github.")) check(w.label == null && w.title == null && w.icon == null, `${path}: GitHub write labels belong to the host`);
    function binding(b, at) {
      if (typeof b !== "object") return;
      subscriptions++;
      check(!("equals" in b && "above" in b), `${at}: ambiguous predicate`);
      check(!b.format || b.field || b.aggregate || b.pickerCount, `${at}.format: format requires a field, picker count or aggregate`);
      check(!b.when || !("equals" in b.when && "above" in b.when), `${at}.when: ambiguous conditional`);
      const source = b.when ?? b, from = b.when ? `${at}.when` : at;
      if (source.itemInPicker) {
        check(point === "inspector.sections", `${from}.itemInPicker: requires inspector.sections`);
        checkPicker(source.itemInPicker, `${from}.itemInPicker`);
      } else if (source.pickerCount) {
        check(!itemOnly && !crate && !setting, `${from}.pickerCount: not allowed in ${point}`);
        checkPicker(source.pickerCount, `${from}.pickerCount`);
      }
      function checkField(field, location) {
        const allowed = setting ? schema.definitions.settingField.enum.includes(field)
          : crate ? schema.definitions.crateField.enum.includes(field)
          : itemOnly ? isInspectorField(field) || point === "session.review" && field === "initialState"
          : fields.has(field) || inspector && isInspectorField(field);
        check(allowed, `${location}: unknown field${field.length <= 64 ? ` ${field}` : ""} in ${point}`);
      }
      if (source.field) checkField(source.field, `${from}.field`);
      if (b.aggregate) {
        check(!itemOnly && !crate && !setting, `${at}.aggregate: not allowed in ${point}`);
        if (b.filter) checkFilterState(b.filter, `${at}.filter`);
      }
      for (const key of ["template", "then", "else"]) {
        const template = b[key];
        if (template == null) continue;
        checkTemplate(template, `${at}.${key}`, checkField);
      }
    }
    if (setting) return binding(w.hint, `${path}.hint`);
    if (point === "queue.cards") return binding(w.subtitle, `${path}.subtitle`);
    for (const key of ["value", "label", "title", "max", "visible"]) binding(w[key], `${path}.${key}`);
    binding(w.highlight?.when, `${path}.highlight.when`);
    w.series?.forEach((b, i) => binding(b, `${path}.series[${i}]`));
    w.children?.forEach((child, i) => node(child, point, `${path}.children[${i}]`, true));
  }
  for (const [index, { id, point, widget, item, layer, action, dialog, view, recipe }] of manifest.contributes.entries()) {
    if (point === "dashboards" || point === "metrics" || point === "brands" || point === "picker.views" || point === "interactions" || point === "lots" ||
        point === "navigation.groups" || point === "lots.actions" || point === "issue.templates") continue;
    const path = `extension.contributes[${index}]`;
    if (point === "projects") {
      check(projects.length < 16, `${path}: at most 16 projects per extension`);
      const keys = new Set(), labels = new Set();
      const columns = view.columns.map((column, i) => {
        const at = `${path}.view.columns[${i}]`;
        check(!keys.has(column.id), `${at}.id: duplicate column ${column.id}`);
        keys.add(column.id);
        if ("label" in column) {
          const label = column.label?.toLowerCase() ?? null;
          check(!labels.has(label), `${at}.label: duplicate project label`);
          labels.add(label);
        }
        const field = column.query ? "query" : "accept";
        if (!column[field]) return column;
        const tables = field === "accept" ? ["issues"] : PROJECT_TABLES;
        try { return { ...column, compiled: compile(column[field], { tables, idsOnly: true }) }; }
        catch (error) { throw new TypeError(`${at}.${field}: ${error.message}`); }
      });
      let when = null;
      if (view.when) {
        try { when = compile(view.when, { tables: PROJECT_TABLES, idsOnly: true }); }
        catch (error) { throw new TypeError(`${path}.view.when: ${error.message}`); }
      }
      projects.push({ ...view, id: `${manifest.id}:${id}`, columns, labels, ...(when && { whenCompiled: when }) });
      continue;
    }
    if (point === "city.cutScenes") {
      try { cutScenes.push({ id: `${manifest.id}:${id}`, ...defineCutScene(view) }); }
      catch (error) {
        const message = error.message.replace(/^RepoTown: /, "");
        throw new TypeError(`${path}.view${message.startsWith("mosaic.") ? message.slice(6) : `: ${message}`}`);
      }
      nodes++;
      continue;
    }
    if (point === "city.tiles") {
      check(!tiles.some(t => t.kind === view.kind && t.state === view.state && t.ref === view.ref), `${path}.view: duplicate tile selector`);
      tiles.push({ ...compileTile(view, `${path}.view`), extension: manifest.id, id });
      nodes++;
      continue;
    }
    if (point === "session.prompts") {
      check(view.kind !== "person" || view.state == null, `${path}.view.state: requires a building`);
      checkFilterState(view, `${path}.view`);
      if (view.forAction) check(sessionAction(view.forAction), `${path}.view.forAction: expected a local session.create action`);
      check(!prompts.some(p => p.kind === view.kind && p.state === view.state && p.forAction === view.forAction),
        `${path}.view: duplicate session.prompts kind, state and action`);
      checkTemplate(view.template, `${path}.view.template`, (field, at) => {
        check(["label", "repo", "number", "state"].includes(field), `${at}: unknown field ${field} in session.prompts`);
      });
      prompts.push({ ...view, extension: manifest.id, id });
      nodes++;
      continue;
    }
    if (recipe) {
      const { title, icon = "book", tone = "info", agent, actions } = recipe;
      check(Object.hasOwn(OCTICONS, icon), `${path}.recipe.icon: unknown icon`);
      let spec;
      try { spec = agent ? defineWorkflow(agent) : defineActions(actions); }
      catch (err) { throw new TypeError(`${path}.recipe: ${err.message}`); }
      check(spec.permissions.length <= 9, `${path}.recipe: too many permissions for the grid`);
      check(!agent || spec.tools.length + spec.outputs.length <= 7, `${path}.recipe.agent: too many tools and outputs for the grid`);
      recipes.push({ extension: manifest.id, id, kind: agent ? "agent" : "run", title, icon, tone, spec });
      nodes++;
      continue;
    }
    if (point === "clover.projections") {
      check(!projection, `${path}: duplicate Clover projection`);
      projection = Object.freeze(view);
      continue;
    }
    if (point === "settings.controls") {
      check(!settings.has(view.control), `${path}.view.control: duplicate setting ${view.control}`);
      settings.set(view.control, view);
      node(view, point, `${path}.view`);
      continue;
    }
    if (point === "ui.locales") {
      let tag;
      try { tag = canonicalLocale(view.locale); }
      catch { throw new TypeError(`${path}.view.locale: invalid locale`); }
      check(!locales.has(tag), `${path}.view.locale: duplicate locale ${tag}`);
      const tokens = text => (text.match(/\{[a-zA-Z]+\}/g) ?? []).sort().join("");
      for (const [key, text] of Object.entries(view.messages)) {
        const at = `${path}.view.messages.${key}`;
        check(Object.hasOwn(messages, key), `${at}: unknown message`);
        check(!/[{}]/.test(text.replace(/\{[a-zA-Z]+\}/g, "")) && tokens(text) === tokens(messages[key]), `${at}: preserve message placeholders`);
        nodes++;
      }
      locales.set(tag, view.messages);
      continue;
    }
    if (point === "notifications.filters") {
      nodes++;
      continue;
    }
    if (point === "queue.cards") {
      check(!queueCards, `${path}: duplicate queue cards`);
      queueCards = view;
      node(view, point, `${path}.view`);
      continue;
    }
    if (point === "crafting.tabs") {
      const key = `${view.target}.${view.station}`;
      check(!tabs.has(key), `${path}: duplicate crafting tab ${key}`);
      check(view.icon == null || Object.hasOwn(OCTICONS, view.icon), `${path}.view.icon: unknown Octicon`);
      tabs.set(key, view);
      nodes++;
      continue;
    }
    if (point === "city.bars") {
      const { query, max = 100, bands } = view;
      check(Number.isFinite(max) && max > 0, `${path}.view.max: expected a positive number`);
      let compiled;
      try { compiled = compile(query, { tables: TABLES }); }
      catch (error) { throw new TypeError(`${path}.view.query: ${error.message}`); }
      for (const { columns, aggregate } of compiled.selects) {
        check(!aggregate, `${path}.view.query: aggregate queries cannot identify city items`);
        check(columns.every(c => c === "id" || c === "value"), `${path}.view.query: select id or a field AS value`);
      }
      bands.forEach(({ min }, i) => {
        check(Number.isInteger(min) && min <= 100 && (i ? min > bands[i - 1].min : min === 0),
          `${path}.view.bands[${i}].min: expected increasing integers from 0 to 100 starting at 0`);
      });
      bars.push({ id, compiled, max, bands });
      nodes += 1 + bands.length;
      continue;
    }
    if (point === "minimap.attention") {
      check(!attention, `${path}: duplicate attention rules`);
      attention = view.rules;
      for (const rule of attention) {
        const token = { poorHealth: "{health}", lowHealth: "{health}", blocked: "{blocked}", blocker: "{blocker}" }[rule.when];
        check(!/[{}]/.test(token ? rule.reason.replaceAll(token, "") : rule.reason), `${path}: invalid attention reason`);
      }
      nodes += attention.length;
      continue;
    }
    if (point === "dialog.views") {
      view.rows.forEach((row, i) => {
        const at = `${path}.view.rows[${i}]`;
        check(!row.relation || view.target === "pull", `${at}.relation: requires a pull request view`);
        node(row, point, at);
      });
      subscriptions += view.rows.length;
      continue;
    }
    if (dialog) {
      const key = `${dialog.target}.${dialog.control}`;
      check(!dialogs.has(key), `${path}.dialog: duplicate dialog control ${key}`);
      dialogs.set(key, dialog);
      nodes++;
      continue;
    }
    if (point === "actions") {
      for (const key of ["when", "enablement"]) {
        const test = action[key];
        check(!test || !("equals" in test && "above" in test), `${path}.action.${key}: ambiguous predicate`);
      }
      nodes++;
      continue;
    }
    if (point === "city.layers") {
      for (const { from, to } of layer.connections ?? []) check(from !== to, `${path}.layer: connection loops on ${from}`);
      cityLayers.push({ key: `${manifest.id}:${id}`, layer });
      nodes++;
      continue;
    }
    if (point === "minimap.layers") {
      if (layers.size >= MAX_LAYERS) throw new RangeError(`UI exceeds ${MAX_LAYERS} minimap layers`);
      try { layers.set(id, defineLayer(layer, `${path}.layer`, key => checkPicker(key, `${path}.layer.picker`))); }
      catch (err) {
        const message = err.message.replace(/^RepoTown: /, "");
        throw new TypeError(layer.palette && message.startsWith(`${path}.layer.query:`) ? `${message} (${manifest.id} / ${id})` : message);
      }
      nodes++;
      continue;
    }
    if (point === "alerts") check(widget.type === "badge", `${path}.widget.type: unsupported contribution at ${point}`);
    node(item ?? widget, point, `${path}.${item ? "item" : "widget"}`);
  }
  return { manifest, count: nodes, subscriptions, layers, cityLayers, tiles, brands, views, actions, minimap, legend, dialogs, interactions, lots, recipes, groups, lotActions, templates, prompts, tabs, attention, bars, queueCards, locales, settings, projection, dashboards, metrics, projects, cutScenes };
}
