// The replicated document: a repository state stored as keyed rows, and the transaction ops both the server (to
// commit) and clients (to predict) apply. A row is one issue, pull request, run, agent, person or flow, plus three
// singletons: "repo" ({ name, host, stars }), "branch" and "events". Keys are "features/<id>", "issues/<id>", "pulls/<id>", "runs/<id>",
// "deployments/<id>", "releases/<id>", "agents/<id>", "dependencies/<id>", "codeScanning/<id>", "advisories/<id>", "memories/<branch>", "secrets/<name>", "variables/<name>", "queues/<id>", "people/<id>" and "flows/<from>><to>". Ops:
//   { op: "put", key, value, rev? }     create or replace a row
//   { op: "merge", key, value, rev? }   JSON Merge Patch (RFC 7386) an existing row; null removes a field
//   { op: "delete", key, rev? }         remove a row (idempotent)
//   { op: "emit", type, detail? }       queue a world event on the server once the transaction commits
// rev is an optional compare-and-set precondition on the row's committed revision (0: the row must not exist).
import { fail, isObject } from "../util.js";
import { normalize } from "../model.js";
import { Code, CityError } from "./rpc.js";

const COLLECTIONS = ["features", "issues", "pulls", "runs", "deployments", "releases", "agents", "dependencies", "codeScanning", "advisories", "memories", "secrets", "variables", "queues", "people", "flows"];
const SINGLETONS = ["repo", "branch", "events"];
const COLLECTION = { feature: "features", issue: "issues", pull: "pulls", run: "runs", deployment: "deployments", release: "releases", agent: "agents", dependency: "dependencies", scan: "codeScanning", advisory: "advisories", memory: "memories", queue: "queues", person: "people" };
const MAX_OPS = 4096, MAX_ID = 120;
// Events each client raises itself; a world event with one of these names would reach other replicas as if local.
const LOCAL_EVENTS = ["model:changed", "pipeline:changed", "tx:rejected", "disconnected"];
const KEY = /^(features|issues|pulls|runs|deployments|releases|agents|dependencies|codeScanning|advisories|memories|secrets|variables|queues|people|flows)\/(.+)$/s;

const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const reject = (code, message) => { throw new CityError(code, `RepoTown: ${message}`); };
const idText = (id, where) => {
  const s = String(id ?? "").trim().slice(0, MAX_ID);
  return s || fail(`${where} needs an id`);
};

/** Row key of an item in a collection: "issues/42" or "flows/a>b". */
function keyOf(collection, item) {
  if (collection === "flows") return `flows/${String(item.from ?? "").trim()}>${String(item.to ?? "").trim()}`;
  // Actions secrets and variables are keyed by name, as on GitHub.
  if (collection === "secrets" || collection === "variables") return `${collection}/${idText(item.name, collection)}`;
  return `${collection}/${idText(item.id, collection)}`;
}

function parseKey(key) {
  if (typeof key !== "string") reject(Code.INVALID_ARGUMENT, "op key must be a string");
  if (SINGLETONS.includes(key)) return { singleton: key };
  const m = KEY.exec(key);
  if (!m) reject(Code.INVALID_ARGUMENT, `op key ${JSON.stringify(key.slice(0, 80))} must be repo, branch, events or <collection>/<id>`);
  const [, collection, id] = m;
  if (collection === "flows") {
    const at = id.indexOf(">"), from = id.slice(0, at).trim(), to = id.slice(at + 1).trim();
    if (at < 1 || !from || !to || `${from}>${to}` !== id) reject(Code.INVALID_ARGUMENT, `flow key ${JSON.stringify(key.slice(0, 80))} must be flows/<from>><to>`);
    return { collection, from, to };
  }
  if (id !== id.trim() || id.length > MAX_ID) reject(Code.INVALID_ARGUMENT, `key ${JSON.stringify(key.slice(0, 80))} needs a trimmed id of at most ${MAX_ID} characters`);
  return { collection, id };
}

/** Splits a repository state into rows: a Map of key -> JSON value in document order. Validates it first. */
function rowsOf(data, options = {}) {
  normalize(data);
  const rows = splitRows(data, options);
  for (const [key, value] of rows) rows.set(key, clone(value));
  return rows;
}

function repoFields(value) {
  const repo = {};
  for (const key of ["name", "host", "stars", "requiredChecks"]) if (value[key] !== undefined) repo[key] = value[key];
  return repo;
}

/** Also used for states exported from an already validated simulation model. */
function splitRows(data, { replay = false } = {}) {
  const rows = new Map();
  rows.set("repo", repoFields(data));
  rows.set("branch", data.branch ?? {});
  rows.set("events", data.events ?? []);
  for (const c of COLLECTIONS) {
    if (c === "advisories" && !replay) continue;
    for (const item of data[c] || []) rows.set(keyOf(c, item), item);
  }
  return rows;
}

/** Joins rows (an iterable of [key, value] in document order) back into a repository state. */
function dataOf(entries) {
  const data = { features: [], issues: [], pulls: [], runs: [], deployments: [], releases: [], agents: [], dependencies: [], codeScanning: [], advisories: [], memories: [], secrets: [], variables: [], queues: [], people: [], flows: [] };
  for (const [key, value] of entries) {
    if (key === "repo") Object.assign(data, repoFields(value));
    else if (key === "branch") data.branch = value;
    else if (key === "events") data.events = value;
    else data[key.slice(0, key.indexOf("/"))].push(value);
  }
  return data;
}

// RFC 7386: objects merge recursively, null deletes a member, anything else (arrays included) replaces.
function mergePatch(target, patch) {
  if (!isObject(patch)) return clone(patch);
  const out = isObject(target) ? { ...target } : {};
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) delete out[k];
    else out[k] = mergePatch(out[k], v);
  }
  return out;
}

function shape(where, value) {
  if (where.singleton === "events") return Array.isArray(value) ? value : reject(Code.INVALID_ARGUMENT, "events must be an array");
  if (!isObject(value)) reject(Code.INVALID_ARGUMENT, `${where.singleton || where.collection} value must be an object`);
  if (where.singleton === "repo") return repoFields(value);
  if (where.singleton) return value;
  if (where.collection === "flows") return { ...value, from: where.from, to: where.to };
  return where.collection === "secrets" || where.collection === "variables" ? { ...value, name: where.id } : { ...value, id: where.id };
}

/**
 * Applies a transaction's ops to a read view. get(key) returns { value, rev } or undefined. Returns
 * { writes: Map key -> value (null deletes), emits } without mutating anything; throws a CityError (all or nothing).
 */
function applyOps(get, ops, { replay = false } = {}) {
  if (!Array.isArray(ops)) reject(Code.INVALID_ARGUMENT, "ops must be an array");
  if (ops.length > MAX_OPS) reject(Code.INVALID_ARGUMENT, `a transaction holds at most ${MAX_OPS} ops`);
  const writes = new Map(), emits = [];
  const read = key => (writes.has(key) ? writes.get(key) : get(key)?.value ?? null);
  ops.forEach((op, i) => {
    if (!isObject(op)) reject(Code.INVALID_ARGUMENT, `ops[${i}] must be an object`);
    if (op.op === "emit") {
      if (typeof op.type !== "string" || !op.type || op.type.length > 60) reject(Code.INVALID_ARGUMENT, `ops[${i}] emit needs a type of 1 to 60 characters`);
      if (LOCAL_EVENTS.includes(op.type) || op.type === "*") reject(Code.INVALID_ARGUMENT, `ops[${i}] emit type ${op.type} is reserved for client events`);
      if (op.detail != null && !isObject(op.detail)) reject(Code.INVALID_ARGUMENT, `ops[${i}] emit detail must be an object`);
      emits.push({ type: op.type, detail: clone(op.detail ?? {}) });
      return;
    }
    const where = parseKey(op.key);
    if (where.collection === "advisories" && !replay) reject(Code.PERMISSION_DENIED, "advisory rows are replay-only");
    if (op.rev != null) {
      if (!Number.isSafeInteger(op.rev) || op.rev < 0) reject(Code.INVALID_ARGUMENT, `ops[${i}] rev must be a non-negative integer`);
      const rev = get(op.key)?.rev ?? 0;
      if (rev !== op.rev) reject(Code.ABORTED, `${op.key} is at revision ${rev}, not ${op.rev}`);
    }
    if (op.op === "put") writes.set(op.key, shape(where, clone(op.value)));
    else if (op.op === "merge") {
      const current = read(op.key);
      if (current == null) reject(Code.ABORTED, `merge ${op.key}: no such row`);
      if (where.singleton === "events" || !isObject(op.value)) reject(Code.INVALID_ARGUMENT, `ops[${i}] merge needs an object patch on an object row`);
      writes.set(op.key, shape(where, mergePatch(current, op.value)));
    } else if (op.op === "delete") {
      if (where.singleton) reject(Code.INVALID_ARGUMENT, `${op.key} cannot be deleted; put a new value instead`);
      writes.set(op.key, null);
    } else reject(Code.INVALID_ARGUMENT, `ops[${i}].op must be put, merge, delete or emit`);
  });
  return { writes, emits };
}

/** The rows view after writes, in document order: kept rows in place, new rows appended. */
function overlay(entries, writes) {
  /** @type {Array<[string, object]>} */
  const out = [];
  const seen = new Set();
  for (const [key, value] of entries) {
    seen.add(key);
    if (!writes.has(key)) out.push([key, value]);
    else if (writes.get(key) !== null) out.push([key, writes.get(key)]);
  }
  for (const [key, value] of writes) if (value !== null && !seen.has(key)) out.push([key, value]);
  return out;
}

/** The ops that turn rows (Map key -> value) into a new repository state: puts for changes, deletes for removals. */
function diffOps(rows, data) {
  const next = rowsOf(data), ops = [];
  for (const [key, value] of next) if (!rows.has(key) || !same(rows.get(key), value)) ops.push({ op: "put", key, value });
  for (const key of rows.keys()) if (!next.has(key) && !SINGLETONS.includes(key)) ops.push({ op: "delete", key });
  return ops;
}

export { COLLECTION, SINGLETONS, keyOf, parseKey, rowsOf, splitRows, dataOf, applyOps, overlay, diffOps, mergePatch, same, clone };
