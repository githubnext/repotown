import { fields, freeze } from "../../src/engine/playbooks/manifest.js";
import { isObject } from "../../src/engine/util.js";
import builtins from "./catalog.contributes.json" with { type: "json" };
import { digest } from "./data.mjs";
import { configuration } from "./train.mjs";

const points = {
  "policy.workloads": "workload", "policy.cohorts": "cohort", "policy.architectures": "architecture",
  "policy.objectives": "objective", "policy.guardrails": "guardrail", "policy.ladders": "ladder", "policy.alerts": "alert",
};
export const measures = ["cappedHours", "reviewHours", "issueAge", "debtGrowth", "escapesPer100", "ciRecovery", "delegation",
  "paid", "attention", "concentration", "collisions", "cancelled", "diversity", "oscillations", "recoveryHours", "playerControl",
  "unreviewed", "pending", "open", "openIssues", "outstanding", "unresolved", "merges", "throughput", "reviews", "ciUnresolved"];
const identifier = id => typeof id === "string" && /^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/.test(id) && !Object.hasOwn(Object.prototype, id);
const positive = x => Number.isFinite(x) && x > 0;

export function conditions(settings) {
  if (!isObject(settings)) return false;
  const ranges = { issues: [0, 1000], reviewers: [1, 64], coins: [0, 100000], flake: [0, 99], build: [1, 1440],
    sessions: [0, 8], repositories: [1, 8], skill: [0, 100] };
  return Object.entries(settings).every(([key, value]) => {
    if (Object.hasOwn(ranges, key)) return Number.isInteger(value) && value >= ranges[key][0] && value <= ranges[key][1];
    if (key === "personality") return ["balanced", "cautious", "focused"].includes(value);
    if (key === "proficiency") return ["learning", "practiced", "experienced"].includes(value);
    if (key === "intervention") return ["none", "prioritize-review"].includes(value);
    return ["agents", "triage", "manager", "meetings", "debt", "fixed"].includes(key) && typeof value === "boolean";
  });
}

function validate(key, value, at) {
  if (key === "workload") return conditions(value);
  if (key === "cohort") {
    fields(value, ["personalities", "roles", "owners", "repositories", "towns"], at);
    return Object.values(value).every(xs => Array.isArray(xs) && xs.length && new Set(xs).size === xs.length &&
      xs.every(x => typeof x === "string" && x.trim())) &&
      (value.roles ?? []).every(role => ["developer", "pm"].includes(role)) &&
      (value.personalities ?? []).every(p => ["balanced", "cautious", "focused"].includes(p));
  }
  if (key === "architecture") {
    fields(value, ["hidden"], at);
    configuration(value);
    return Array.isArray(value.hidden) && value.hidden.length > 0;
  }
  if (key === "objective" || key === "guardrail") {
    fields(value, ["metric", "direction", "family", ...key === "objective" ? ["minimum", "expectedSD"] : ["margin"]], at);
    return measures.includes(value.metric) && ["min", "max"].includes(value.direction) &&
      (value.family === undefined || identifier(value.family)) && (key === "objective" ?
        positive(value.minimum) && positive(value.expectedSD) : Number.isFinite(value.margin) && value.margin >= 0);
  }
  if (key === "ladder") {
    fields(value, ["levels"], at);
    const xs = value.levels;
    return Array.isArray(xs) && xs.length >= 2 && xs[0] === 0 && xs.every((x, i) => Number.isFinite(x) && x <= 1 && (!i || x > xs[i - 1]));
  }
  fields(value, ["minimum", "persistence", "smoothing", "js", "psi", "ks"], at);
  return [value.minimum, value.persistence].every(x => Number.isInteger(x) && x > 0) &&
    [value.smoothing, value.js, value.psi, value.ks].every(positive);
}

function definitions(manifests) {
  const entries = new Map(), resolved = new Map(), visiting = new Set();
  for (const manifest of manifests) {
    fields(manifest, ["version", "contributes"], "Policy catalog");
    if (manifest.version !== 1 || !Array.isArray(manifest.contributes)) throw new TypeError("Expected a version 1 policy catalog");
    for (const row of manifest.contributes) {
      if (!identifier(row?.id) || entries.has(row.id)) throw new TypeError(`Invalid or duplicate policy contribution: ${row?.id}`);
      if (!Object.hasOwn(points, row.point)) throw new TypeError(`Unsupported policy contribution: ${row.point}`);
      const key = points[row.point];
      fields(row, ["id", "point", "extends", key], row.id);
      if (!isObject(row[key])) throw new TypeError(`Missing ${key} payload for ${row.id}`);
      entries.set(row.id, row);
    }
  }
  function visit(id, point) {
    const entry = entries.get(id);
    if (!entry || entry.point !== point) throw new TypeError(`Missing or incompatible ${point} reference: ${id}`);
    if (visiting.has(id)) throw new TypeError(`Policy contribution cycle at ${id}`);
    if (resolved.has(id)) return resolved.get(id);
    visiting.add(id);
    const key = points[point], parent = entry.extends === undefined ? {} : visit(entry.extends, point)[key];
    const value = { ...parent, ...entry[key] };
    if (!validate(key, value, id)) throw new TypeError(`Invalid policy ${key}: ${id}`);
    const row = { id, point, [key]: value };
    resolved.set(id, row);
    visiting.delete(id);
    return row;
  }
  return [...entries.keys()].sort().map(id => visit(id, entries.get(id).point));
}

export function policyCatalog(extension = null) {
  const manifests = extension === null ? [builtins] : [builtins, extension];
  return freeze({ version: 1, contributes: definitions(structuredClone(manifests)) });
}

// Resolve only at registration. A replay reads the selected definitions, not a mutable file.
export function resolveContributions(input, extension = null) {
  const d = structuredClone(input), snapshot = d.catalog;
  if (extension !== null) {
    if (snapshot || d.contributes !== undefined) throw new TypeError("Supply policy contributions only once");
    fields(extension, ["version", "contributes"], "Policy catalog");
    if (extension.version !== 1 || !Array.isArray(extension.contributes)) throw new TypeError("Expected a version 1 policy catalog");
    d.contributes = structuredClone(extension.contributes);
  }
  const rows = snapshot ? definitions([{ version: snapshot.version, contributes: snapshot.contributes }]) :
    policyCatalog(d.contributes === undefined ? null : { version: 1, contributes: d.contributes }).contributes;
  if (snapshot && digest(rows) !== snapshot.digest) throw new TypeError("Policy contribution snapshot mismatch");
  const used = new Set();
  function lookup(point, ref) {
    const row = rows.find(r => r.id === ref && r.point === point);
    if (!row) throw new TypeError(`Missing or incompatible ${point} reference: ${ref}`);
    used.add(ref);
    return structuredClone(row[points[point]]);
  }
  function part(point, value, field = null) {
    const key = points[point];
    const payload = typeof value === "string" ? lookup(point, value) : field ? { [field]: value } : value;
    if (!validate(key, payload, `Experiment ${key}`)) throw new TypeError(`Invalid policy ${key}`);
    return field ? payload[field] : payload;
  }
  if (!Array.isArray(d.workloads) || d.conditions !== undefined && (!isObject(d.conditions) ||
      Object.entries(d.conditions).some(([f, v]) => !d.workloads.includes(f) || !conditions(v))))
    throw new TypeError("Invalid development conditions");
  d.conditions = Object.fromEntries(d.workloads.map(id => [id, { ...lookup("policy.workloads", id), ...d.conditions?.[id] }]));
  d.cohort = part("policy.cohorts", d.cohort);
  d.architectures = d.architectures.map(a => part("policy.architectures", a, "hidden"));
  d.primary = d.primary.map(p => part("policy.objectives", p));
  d.guardrails = d.guardrails.map(p => part("policy.guardrails", p));
  d.authority = part("policy.ladders", d.authority, "levels");
  d.thresholds.drift = part("policy.alerts", d.thresholds.drift);
  const contributes = snapshot ? rows : rows.filter(r => used.has(r.id));
  d.catalog = { version: 1, contributes, digest: digest(contributes) };
  return d;
}

export function currentCatalogDigest(design, extension = null) {
  const catalog = policyCatalog(extension ?? (design.contributes === undefined ? null : { version: 1, contributes: design.contributes }));
  return digest(design.catalog.contributes.map(({ id }) => catalog.contributes.find(row => row.id === id) ?? null));
}
