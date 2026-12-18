import schema from "./extension.schema.json" with { type: "json" };
import { jsonPropertyPath } from "../util.js";
import { expectedKeys } from "./expected-keys.js";

// Only the keywords used by the bundled draft-07 schema. No external refs,
// extension-supplied schemas, generated code or user-supplied regexes.
export function error(rule, value, path) {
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
