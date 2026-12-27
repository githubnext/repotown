import { fail, oneOf } from "../util.js";
import { DOMAINS, fields, whole } from "../playbooks/manifest.js";
import { validateRange, validateVersion } from "../ecosystem/resolver.js";

export const LIMIT = 100000;
export const EDGE_LIMIT = 1000000;
const kinds = ["module", "package", "service", "library", "api", "interface", "schema", "config", "build", "test", "documentation"];
const dependencies = ["import", "call", "interface", "data", "schema", "inherit", "compose", "build", "config", "deploy", "test", "documentation"];
const interactions = ["request", "flow", "state", "event", "failure", "performance"];
export const liabilities = ["bypass", "duplicate", "cycle", "shared", "unstable", "mixed", "deferred", "dependency", "obsolete", "dead"];
export const interventions = ["extract", "split", "merge", "replace", "stabilize", "encapsulate", "invert", "breakCycle",
  "removeDependency", "deduplicate", "simplify", "retire", "migrate", "tests", "document", "repay", "removeCapability"];
const operations = ["add", "implementation", "addCapability", "interface", "schema", "configuration", "dependency", "package",
  "behavior", "adapter", "deprecate", "duplicate", "relocate", "transfer", "adapt", ...interventions];
const constraints = ["directions", "layers", "owners", "forbid", "public", "depth", "cycles", "compatible", "isolate"];
const row = (value, at, max = 120) => {
  if (typeof value !== "string" || !value.trim() || value.length > max) fail(`Invalid architecture ${at}`);
  return value;
};
const list = (x, max, at) => {
  if (!Array.isArray(x) || x.length > max) fail(`Invalid architecture ${at} (maximum ${max})`);
  return x;
};
const unique = (values, at) => {
  if (new Set(values).size !== values.length) fail(`Duplicate architecture ${at}`);
};
function strings(values, at, n = 32, length = 120) {
  for (const v of list(values, n, at)) row(v, at, length);
  unique(values, at);
}
function proportions(input, names) {
  for (const k of names) if (k in input && (!Number.isFinite(input[k]) || input[k] < 0 || input[k] > 1))
    fail(`Architecture ${k} must be between 0 and 1`);
}
function flags(input, names) {
  for (const k of names) if (k in input && typeof input[k] !== "boolean") fail(`Invalid architecture ${k} flag`);
}
function labels(input, names) {
  for (const k of names) if (k in input) row(input[k], k);
}
const schemas = ["input", "output", "behavior"];
export function validateContract(c, evolved = false) {
  fields(c, ["version", ...schemas, "deprecated", "encapsulated", "representation"], "component contract");
  labels(c, schemas);
  if ("representation" in c) row(c.representation, "representation", 256);
  flags(c, ["encapsulated"]);
  if ("version" in c) validateVersion(c.version);
  if ("deprecated" in c) strings(c.deprecated, "deprecated", evolved ? Number.MAX_SAFE_INTEGER : 4096, 128);
}
function component(c, evolved = false) {
  fields(c, ["id", "kind", "domain", "region", "paths", "district", "repo", "unit", "team", "owners", "reviewers",
    "layer", "critical", "size", "complexity", "cohesion", "stability", "coverage", "documentation", "frequency",
    "generated", "responsibilities", "capabilities", "contract", "package"], "architecture component");
  row(c.id, "component");
  labels(c, ["region", "district", "repo", "unit", "team"]);
  if ("package" in c) row(c.package, "package", 214);
  oneOf(c.kind ?? "module", kinds, "component kind");
  oneOf(c.domain ?? "ui", DOMAINS, "component domain");
  flags(c, ["critical", "generated"]);
  if ("layer" in c) whole(c.layer, 0, 1e9, "layer");
  if ("size" in c) whole(c.size, 0, evolved ? Number.MAX_SAFE_INTEGER : 1e9, "size");
  for (const k of ["frequency", "complexity"]) if (k in c && !(Number.isFinite(c[k]) && c[k] >= 0 &&
      c[k] <= (evolved && k === "complexity" ? Number.MAX_SAFE_INTEGER : 1e9)))
    fail(`Invalid component ${k}`);
  proportions(c, ["coverage", "documentation", "cohesion", "stability"]);
  for (const k of ["owners", "reviewers"]) if (k in c) strings(c[k], k);
  for (const k of ["responsibilities", "capabilities"]) if (k in c) strings(c[k], k, evolved ? Number.MAX_SAFE_INTEGER : 4096, 128);
  if ("paths" in c) strings(c.paths, "paths", 512, 512);
  if ("contract" in c) validateContract(c.contract, evolved);
  return c.id;
}
export function node(c, revision = 0) {
  return {
    kind: "module", domain: "ui", region: c.id, district: c.domain ?? "ui", owners: [], reviewers: [], capabilities: [],
    responsibilities: [], size: 0, complexity: 1, cohesion: 1, stability: .5, coverage: 0, documentation: 0,
    ...structuredClone(c), contract: { version: "1.0.0", ...structuredClone(c.contract) },
    created: revision, modified: revision, touches: 0, effort: 0, added: 0, removed: 0, generatedLines: c.generated ? c.size ?? 0 : 0,
  };
}
const endpoints = ["from", "to", "source", "confidence"];
export function validateEdge(e, graph = "structural", evolved = false) {
  if (graph === "structural") {
    fields(e, [...endpoints, "kind", "requires", "range", ...schemas, "private", "shared", "propagate", "implicit"], graph);
    oneOf(e.kind ?? "import", dependencies, "dependency kind");
    flags(e, ["private", "shared", "propagate", "implicit"]);
    labels(e, schemas);
    if ("requires" in e) strings(e.requires, "required capabilities", evolved ? Number.MAX_SAFE_INTEGER : 64, 128);
    if ("range" in e) validateRange(e.range);
  } else if (graph === "behavioral") {
    fields(e, [...endpoints, "kind", "probability"], graph);
    oneOf(e.kind, interactions, "interaction kind");
    proportions(e, ["probability"]);
  } else {
    fields(e, [...endpoints, "count", "repairs", "migrations"], graph);
    whole(e.count, 1, Number.MAX_SAFE_INTEGER, "co-change count");
    for (const k of ["repairs", "migrations"]) if (k in e) whole(e[k], 0, e.count, k);
  }
  row(e.from, "edge source");
  row(e.to, "edge destination");
  labels(e, ["source"]);
  proportions(e, ["confidence"]);
}
export const edgeKey = e => JSON.stringify([e.from, e.to, e.kind ?? "import"]);

// Reusing another capability extends the current binding, even if the base
// changed after the author prepared the patch.
export function dependencyEdge(op, outgoing) {
  const { edge, capability } = op;
  if (!capability || op.graph === "behavioral") return edge;
  const previous = outgoing?.find(e => edgeKey(e) === edgeKey(edge));
  const requires = new Set([...(previous?.requires ?? []), ...(edge.requires ?? []), capability]);
  return { ...previous, ...edge, requires: [...requires] };
}

export function validateOperations(ops) {
  if (!list(ops, 64, "operations").length) fail("Empty architecture change");
  for (const op of ops) {
    fields(op, ["type", "component", "other", "node", "edge", "graph", "capability", ...schemas, "version", "compatible",
      "added", "removed", "debt", "team", "repo", "unit", "owners", "responsibility", "assertion",
      "capabilities", "changed"], "architecture operation");
    oneOf(op.type, operations, "architecture operation");
    row(op.component, "change component");
    labels(op, ["other", ...schemas, "team", "repo", "unit", "assertion"]);
    for (const k of ["capability", "responsibility"]) if (k in op) row(op[k], k, 128);
    flags(op, ["compatible"]);
    for (const k of ["added", "removed"]) if (k in op) whole(op[k], 0, 1e7, k);
    if ("version" in op) validateVersion(op.version);
    if ("debt" in op) oneOf(op.debt, liabilities, "structural debt");
    if ("owners" in op) strings(op.owners, "new owners");
    if (op.type === "package") {
      if (!op.version) fail("Missing resolved package version");
      strings(op.capabilities, "package capabilities", 64, 128);
      strings(op.changed ?? [], "changed capabilities", 64, 128);
    } else if ("capabilities" in op || "changed" in op) fail("Only a package update replaces the capability set");
    if (["add", "split", "extract", "replace"].includes(op.type)) {
      const id = component(op.node);
      if ((op.type === "add") !== (op.component === id)) fail("Invalid new component identity");
    } else if ("node" in op) fail("Unexpected architecture component");
    if (["dependency", "removeDependency", "invert", "breakCycle"].includes(op.type)) {
      const graph = oneOf(op.graph ?? "structural", ["structural", "behavioral"], "graph");
      validateEdge(op.edge, graph);
      if (op.edge.from !== op.component) fail("A dependency operation must start at its component");
    } else if ("edge" in op || "graph" in op) fail("Unexpected architecture edge");
    if (["merge", "migrate", "duplicate", "deduplicate"].includes(op.type) && (!op.other || op.other === op.component))
      fail("Missing or invalid second component");
    if (["addCapability", "removeCapability", "deprecate"].includes(op.type)) row(op.capability, "capability", 128);
    if (op.type === "relocate") row(op.repo, "new repository");
    if (op.type === "transfer" && !op.team && !op.owners) fail("Missing new ownership");
  }
  return ops;
}

export const activities = { dependencies: 4, usages: 7, contracts: 5, documentation: 4, history: 6, expert: 12,
  tests: 10, analysis: 15, review: 18 };
export const approaches = ["direct", "local", "reuse", "adapter", "encapsulate", "shortcut", "repay", "migrate",
  "extract", "consolidate", "delete", "abstract", "analyze", "expert"];
export function validateApproach(input, change = false) {
  fields(input, ["approach", "activities", "adapt", "horizon", ...(change ? ["target", "operations"] : [])], "architecture plan");
  if ("approach" in input) oneOf(input.approach, approaches, "approach");
  if ("adapt" in input) oneOf(input.adapt, ["known", "none", "predicted"], "adaptation policy");
  if ("horizon" in input) whole(input.horizon, 0, 1000, "horizon");
  if ("activities" in input) {
    strings(input.activities, "activities", Object.keys(activities).length);
    for (const activity of input.activities) oneOf(activity, Object.keys(activities), "discovery activity");
  }
  if (change) {
    row(input.target, "change target");
    validateOperations(input.operations);
  }
}
// Size, public surface and the debt ledger can grow beyond their intake
// limits. Restoring an evolved graph still checks every entry and identity.
export function architectureSettings(input, evolved = false) {
  if (input === true) input = { version: 1, components: [] };
  fields(input, ["version", "components", "structural", "behavioral", "evolution", "debt", "changes", "rules", "waivers",
    "profiles", "routes", "limit", "depth", "uncertainty", "communication"], "game.simulation.architecture");
  if (input.version !== 1) fail("Unsupported architecture snapshot version");
  const ids = new Set(list(input.components, LIMIT, "components").map(c => component(c, evolved)));
  if (ids.size !== input.components.length) fail("Duplicate architecture component");
  function known(id) {
    if (!ids.has(id)) fail(`Unknown architecture component: ${id}`);
  }
  for (const name of ["structural", "behavioral", "evolution"]) {
    const seen = new Set();
    for (const e of list(input[name] ?? [], EDGE_LIMIT, name)) {
      validateEdge(e, name, evolved);
      known(e.from);
      known(e.to);
      const key = edgeKey(e);
      if (seen.has(key)) fail(`Duplicate ${name} dependency`);
      seen.add(key);
    }
  }
  for (const d of list(input.debt ?? [], evolved ? Number.MAX_SAFE_INTEGER : LIMIT, "debt")) {
    fields(d, ["kind", "components", "principal"], "architecture debt");
    oneOf(d.kind, liabilities, "structural debt");
    whole(d.principal, 1, 10080, "principal");
    strings(d.components, "affected components");
    if (!d.components.length) fail("Missing debt component");
    d.components.forEach(known);
  }
  const changes = list(input.changes ?? [], 10000, "changes");
  for (const change of changes) validateApproach(change, true);
  unique(changes.map(c => c.target), "target");
  // Future work can refer to a component introduced by an earlier merge.
  for (const change of changes) for (const op of change.operations) if (op.node) ids.add(op.node.id);
  for (const change of changes) for (const op of change.operations) {
    known(op.component);
    if (op.edge) known(op.edge.to);
    if (op.other) known(op.other);
  }
  const rules = list(input.rules ?? [], 128, "rules");
  for (const rule of rules) {
    fields(rule, ["id", "kind", "mode", "from", "to", "except", "max", "workflow"], "architecture rule");
    row(rule.id, "rule id");
    oneOf(rule.kind, constraints, "architecture rule");
    oneOf(rule.mode, ["advisory", "required"], "architecture enforcement");
    labels(rule, ["from", "to", "workflow"]);
    if (rule.kind === "depth") whole(rule.max, 0, LIMIT, "maximum depth");
    if (["forbid", "directions"].includes(rule.kind) && (!rule.from || !rule.to)) fail("Missing dependency direction");
    if (rule.except) strings(rule.except, "exceptions");
  }
  unique(rules.map(r => r.id), "rule");
  for (const w of list(input.waivers ?? [], 256, "waivers")) {
    fields(w, ["rule", "component", "until", "reason"], "architecture waiver");
    oneOf(w.rule, rules.map(r => r.id), "waiver rule");
    known(w.component);
    row(w.reason, "waiver reason");
    whole(w.until, 1, Number.MAX_SAFE_INTEGER, "waiver expiration");
  }
  fields(input.profiles ?? {}, ["human", "agent"], "architecture profiles");
  for (const profile of Object.values(input.profiles ?? {})) {
    const rates = ["awareness", "context", "reuse", "consistency", "dependencies", "testGeneration", "refactoring", "discovery"];
    fields(profile, [...rates, "speed", "maintenance", "verification", "reviewers"], "architecture profile");
    proportions(profile, rates);
    for (const k of ["speed", "maintenance", "verification"]) if (k in profile &&
      !(Number.isFinite(profile[k]) && profile[k] >= .05 && profile[k] <= 20)) fail(`Invalid architecture profile ${k}`);
    if ("reviewers" in profile) whole(profile.reviewers, 0, 64, "architecture reviewers");
  }
  const routes = list(input.routes ?? [], 256, "routes");
  for (const r of routes) {
    fields(r, ["component", "cohort", "share"], "architecture route");
    known(r.component);
    oneOf(r.cohort, ["standard", "batch", "all"], "route cohort");
    proportions(r, ["share"]);
  }
  for (const group of ["standard", "batch"]) if (routes.reduce((n, r) =>
    n + (r.cohort === group || r.cohort === "all" ? r.share ?? 1 : 0), 0) > 1 + 1e-9) fail("Overlapping architecture routes");
  for (const pair of list(input.communication ?? [], 10000, "communication")) {
    strings(pair, "communication pair", 2);
    if (pair.length !== 2) fail("Communication requires two teams");
  }
  whole(input.limit ?? 512, 1, LIMIT, "impact limit");
  whole(input.depth ?? 32, 1, LIMIT, "impact depth");
  proportions(input, ["uncertainty"]);
  return input;
}

// Non-serialized adjacency indexes. Edge edits update their incident lists;
// component lifecycle and location edits invalidate the identity maps.
const indexes = new WeakMap();
export function indexOfGraph(g) {
  if (indexes.has(g)) return indexes.get(g);
  const components = new Map(), regions = new Map(), paths = new Map(), incoming = new Map(), outgoing = new Map();
  const runtime = new Map(), calls = new Map(), history = new Map(), pairs = new Map(), liabilities = new Map(), packages = new Map();
  const debts = new Map();
  const append = (map, key, value) => {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(value);
  };
  for (const c of g.components) {
    components.set(c.id, c);
    if (c.retired) continue;
    if (c.package) append(packages, c.package, c.id);
    append(regions, JSON.stringify([c.repo ?? "", c.domain, c.region]), c.id);
    for (const path of c.paths ?? []) append(paths, path, c.id);
  }
  for (const e of g.structural) {
    append(incoming, e.to, e);
    append(outgoing, e.from, e);
  }
  for (const e of g.behavioral) {
    append(runtime, e.to, e);
    append(calls, e.from, e);
  }
  for (const e of g.evolution) {
    append(history, e.from, e);
    pairs.set(edgeKey(e), e);
  }
  for (const [i, d] of g.debt.entries()) if (!d.paid) {
    debts.set(d, i);
    for (const id of d.revision ? d.components : d.outstanding) append(liabilities, id, d);
  }
  const index = { components, regions, paths, incoming, outgoing, runtime, calls, history, pairs, liabilities, debts, packages, append };
  indexes.set(g, index);
  return index;
}
export const reindex = g => indexes.delete(g);

export function createArchitecture(config) {
  return {
    version: 1, revision: 0, components: config.components.map(c => node(c)),
    structural: structuredClone(config.structural ?? []).map(e => ({ kind: "import", ...e })),
    behavioral: structuredClone(config.behavioral ?? []), evolution: structuredClone(config.evolution ?? []),
    debt: (config.debt ?? []).map(d => ({ ...structuredClone(d), origin: "initial", decision: d.kind, saved: 0,
      interest: 0, exposure: 0, outstanding: [...d.components], revision: 0 })),
    history: [], faults: [], investments: [], diagnostics: [], totals: {
      intended: 0, required: 0, predicted: 0, correct: 0, unnecessary: 0, adapted: 0, missed: 0, localEscapes: 0,
      discoverySeconds: 0, discoveries: 0, estimationError: 0, componentsTouched: 0, capabilities: 0,
      implementation: 0, comprehension: 0, coordination: 0, verification: 0, remediation: 0, intendedCost: 0,
      generation: 0, generatedMaintenance: 0, userValue: 0, added: 0, removed: 0, duplicated: 0,
      maintenance: 0, interest: 0, principal: (config.debt ?? []).reduce((s, d) => s + d.principal, 0),
      crossTeam: 0, handoffs: 0, violations: 0, waivers: 0, deployments: 0, affectedRequests: 0,
      initialDependencies: config.structural?.length ?? 0, truncated: 0,
    },
  };
}
