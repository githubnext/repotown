import { fail, oneOf, random } from "./util.js";
import { fields, freeze, whole } from "./playbooks/manifest.js";

const links = ["parents", "materials", "correlated", "inferred"];
const audiences = ["telemetry", "investigator", "npc", "public"];
const limit = 100000;
const name = value => typeof value === "string" && value.trim() && value.length <= 512;
const dimensions = ["source", "org", "entityType", "type", "sensitivity", "tier"];
const fractions = ["coverage", "sampling", "uncertainty", "correlation", "duplicate", "outage"];
const times = ["latency", "retention", "ingestion", "jitter", "window"];
const prices = ["ingestCost", "storageCost", "queryCost"];

function settings(policy, audience, nested = false) {
  fields(policy, [...fractions, ...times, ...prices, "skew", "group", "access", "instrumented",
    ...(nested ? ["match"] : ["rules"])], audience);
  for (const key of [...fractions, ...prices]) {
    if (!(key in policy)) continue;
    const value = policy[key];
    if (!Number.isFinite(value) || value < 0 || fractions.includes(key) && value > 1) fail(`Invalid ${audience} ${key}`);
  }
  for (const key of times) if (key in policy) whole(policy[key], key === "window" ? 1 : 0, 1e9, key);
  if ("skew" in policy) whole(policy.skew, -1e9, 1e9, "skew");
  if ("group" in policy && !name(policy.group)) fail("Invalid outage group");
  if ("instrumented" in policy && typeof policy.instrumented !== "boolean") fail("Invalid instrumentation");
  if ("access" in policy) oneOf(policy.access, ["open", "approval", "denied"], "access");
  if (nested) {
    fields(policy.match, dimensions, "observation match");
    if (!Object.values(policy.match).every(name)) fail("Invalid observation selector");
  } else if ("rules" in policy) {
    if (!Array.isArray(policy.rules) || policy.rules.length > 128) fail("Invalid observation rules");
    for (const rule of policy.rules) settings(rule, audience, true);
  }
}

export function observationSettings(input) {
  fields(input, audiences, "observation");
  for (const [audience, policy] of Object.entries(input)) settings(policy, audience);
}

// IDs are one-based logical clocks. A material input is causal, but a decision
// to investigate an artifact is not itself made from that artifact.
export function createProvenance(saved = []) {
  const rows = [];
  function append(input) {
    const id = rows.length + 1;
    const event = structuredClone({ ...input, id });
    for (const key of Object.keys(event)) if (event[key] === undefined) delete event[key];
    if (id > limit || !name(event.type) || !Number.isSafeInteger(event.at) || event.at < (rows.at(-1)?.at ?? 0))
      fail("Invalid provenance event, ordering or limit");
    for (const key of ["actor", "repo", "org", "subject", "right"]) {
      if (event[key] != null && !name(event[key])) fail(`Invalid provenance ${key}`);
    }
    for (const key of links) {
      const ids = event[key] ?? [];
      if (!Array.isArray(ids) || ids.length > 4096 || ids.some(p => !Number.isInteger(p) || p < 1 || p >= id))
        fail(`Invalid provenance ${key}`);
      event[key] = [...new Set(ids)];
    }
    event.parents = [...new Set([...event.parents, ...event.materials])];
    if (event.parents.length > 4096 || event.inferred.some(p => event.parents.includes(p)) ||
        event.correlated.some(p => event.parents.includes(p))) fail("Ambiguous provenance link");
    if ("public" in event && typeof event.public !== "boolean") fail("Invalid disclosure");
    if ("witnesses" in event && (!Array.isArray(event.witnesses) || !event.witnesses.every(name))) fail("Invalid witnesses");
    if ("temporal" in event) {
      const { start, end, category } = event.temporal ?? {};
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= end ||
          end > event.at || !name(category) || ["overlap", "unattributed"].includes(category))
        fail("Invalid temporal evidence");
    }
    rows.push(freeze(event));
    return id;
  }
  if (!Array.isArray(saved) || saved.length > limit) fail("Invalid provenance snapshot");
  for (const row of saved) if (append(row) !== row.id) fail("Invalid provenance sequence");
  return { append, events: () => rows.slice() };
}

// Private collector. The investigation boundary below the collector must never
// hand these records (including their original IDs) to a decision policy.
export function collectProvenance(rows, policies, seed, audience, actor = null) {
  observationSettings(policies);
  oneOf(audience, audiences, "observation audience");
  if (audience === "npc" && !name(actor)) fail("NPC observation requires an identity");
  const base = policies[audience] ?? {}, records = [];
  for (const row of rows) {
    if (audience === "public" && !row.public ||
        audience === "npc" && !row.public && row.actor !== actor && !row.witnesses?.includes(actor)) continue;
    const policy = { ...base };
    for (const rule of base.rules ?? []) {
      if (Object.entries(rule.match).every(([k, v]) => row[k] === v)) Object.assign(policy, rule);
    }
    const { coverage = 1, latency = 0, retention = Infinity, uncertainty = 0, ingestion = 0,
      sampling = 1, correlation = 1, duplicate = 0, outage = 0, group = row.source, window = 60,
      jitter = 0, skew = 0, instrumented = true, access = "open", ingestCost = 0,
      storageCost = 0, queryCost = 0 } = policy;
    if (!instrumented || outage && random(JSON.stringify([seed, audience, group, Math.floor(row.at / window)]))() < outage) continue;
    const draw = random(JSON.stringify([seed, audience, audience === "npc" ? actor : null, row.id]));
    if (draw() >= coverage) continue;
    const uncertain = draw() < uncertainty;
    if (draw() >= sampling) continue;
    const observedAt = row.at + latency, ingestedAt = observedAt + ingestion + Math.floor(draw() * (jitter + 1));
    records.push({ row, eventAt: row.at + skew, observedAt, ingestedAt, expires: row.at + retention,
      access, uncertain, correlated: draw() < correlation, copies: draw() < duplicate ? 2 : 1,
      ingestCost, storageCost, queryCost });
  }
  return records;
}

// Legacy graph readers need topological order, not delivery order; duplicate
// receipts refer to one node. Resolve links only after cutoff and authorization.
export function observeProvenance(rows, policies, seed, audience, at, actor = null) {
  whole(at, 0, Number.MAX_SAFE_INTEGER, "observation time");
  const visible = new Set();
  return collectProvenance(rows, policies, seed, audience, actor)
    .filter(r => r.access === "open" && r.ingestedAt <= at && at < r.expires)
    .map(({ row, eventAt, observedAt, ingestedAt, uncertain, correlated, copies }) => {
      const { witnesses: _witnesses, sequence: _sequence, susceptibility: _susceptibility, ...event } = row;
      if (uncertain) {
        delete event.actor;
        event.uncertain = true;
      }
      for (const key of links) event[key] = correlated ? row[key].filter(id => visible.has(id)) : [];
      if (correlated) visible.add(event.id);
      return { ...event, eventAt, observedAt, ingestedAt, copies };
    });
}

export function traceProvenance(rows, id, direction = "backward", field = "parents") {
  oneOf(direction, ["forward", "backward"], "trace direction");
  oneOf(field, links, "trace relationship");
  const seen = new Set([id]);
  if (direction === "forward") {
    for (const row of rows) if (row[field].some(p => seen.has(p))) seen.add(row.id);
  } else {
    for (let i = rows.length - 1; i >= 0; i--)
      if (seen.has(rows[i].id)) for (const parent of rows[i][field]) seen.add(parent);
  }
  return rows.filter(row => seen.has(row.id));
}

// Attribute only intervals actually present in the selected causal graph.
// Simultaneous explanations remain an overlap, never additive elapsed time.
export function temporalEvidence(rows, id, window = undefined) {
  const points = [];
  if (window !== undefined) {
    const target = rows.find(row => row.id === id);
    if (!window || !Number.isSafeInteger(window.start) || !Number.isSafeInteger(window.end) ||
        window.start < 0 || window.start >= window.end || !target || window.end > target.at)
      fail("Invalid temporal window");
    points.push({ at: window.start }, { at: window.end });
  }
  for (const row of traceProvenance(rows, id)) {
    if (!row.temporal) continue;
    const start = Math.max(row.temporal.start, window?.start ?? 0);
    const end = Math.min(row.temporal.end, window?.end ?? Infinity);
    if (start >= end) continue;
    points.push({ at: start, id: row.id, category: row.temporal.category, add: true },
      { at: end, id: row.id, category: row.temporal.category, add: false });
  }
  points.sort((a, b) => a.at - b.at);
  const active = new Map(), intervals = [], totals = new Map();
  for (let i = 0; i < points.length;) {
    const at = points[i].at;
    while (i < points.length && points[i].at === at) {
      const point = points[i++];
      if (point.add === true) active.set(point.id, point.category);
      else if (point.add === false) active.delete(point.id);
    }
    if (i === points.length) break;
    const end = points[i].at, categories = [...new Set(active.values())].sort();
    const key = categories.length === 0 ? "unattributed" : categories.length === 1 ? categories[0] : "overlap";
    totals.set(key, (totals.get(key) ?? 0) + end - at);
    intervals.push({ start: at, end, categories, events: [...active.keys()].sort((a, b) => a - b) });
  }
  return { intervals, totals: Object.fromEntries(totals) };
}

// Describe an observed causal segment without guessing a critical path or
// assigning uncovered time to an unobserved cause.
export function temporalBetween(rows, from, to) {
  const chain = traceProvenance(rows, to);
  const start = chain.find(row => row.id === from), end = chain.find(row => row.id === to);
  if (!start || !end || start.at > end.at) fail("Invalid temporal causal segment");
  return { start: start.at, end: end.at, elapsed: end.at - start.at,
    ...(start.at === end.at ? { intervals: [], totals: {} } :
      temporalEvidence(rows, to, { start: start.at, end: end.at })) };
}

// Required parents are AND joins. Only the last prerequisite to finish
// controls a join. A span can be flushed later than its actual end.
export function temporalCriticalPath(rows, from, to) {
  const nodes = new Map();
  for (const row of traceProvenance(rows, to)) {
    const at = row.temporal?.end ?? row.at;
    if (row.id === from) nodes.set(from, { row, at, depth: 0, ties: [] });
    else {
      const parents = row.parents.map(id => nodes.get(id)).filter(Boolean);
      if (!parents.length) continue;
      parents.sort((a, b) => b.at - a.at || Number(!!a.row.temporal) - Number(!!b.row.temporal) ||
        b.depth - a.depth || a.row.id - b.row.id);
      const previous = parents[0];
      if (at < previous.at) fail("Inconsistent temporal precedence");
      nodes.set(row.id, { row, at, previous, depth: previous.depth + 1,
        ties: parents.slice(1).filter(p => p.at === previous.at).map(p => p.row.id) });
    }
    if (row.id === to) break;
  }
  const end = nodes.get(to);
  if (!end) fail("Invalid temporal causal segment");
  const chain = [];
  for (let node = end; node; node = node.previous) {
    const { row, previous, at, ties } = node;
    chain.push({ event: row.id, type: row.type, subject: row.subject, actor: row.actor, stage: row.stage,
      temporal: row.temporal,
      start: previous?.at ?? at, end: at, ties });
  }
  return chain.reverse();
}

// Identity events bind a stable subject to a display name. Grants are scoped
// and replace earlier grants; delegation depends on the exact original grant.
export function authorityAt(rows, subject, repo, right, at) {
  whole(at, 0, Number.MAX_SAFE_INTEGER, "authority time");
  const grants = new Map(), identities = new Map();
  for (const row of rows) {
    if (row.at > at) break;
    if (row.observedAt > at) continue;
    if (row.type === "identity") identities.set(row.subject, row.actor);
    if (row.repo !== repo || row.right !== right) continue;
    if (row.type === "revoked") grants.delete(row.subject);
    if (row.type === "granted" || row.type === "delegated") grants.set(row.subject, row);
  }
  const chain = [];
  let grant = grants.get(subject);
  while (grant) {
    chain.push(grant.id);
    if (grant.type === "granted") return { identity: identities.get(subject), allowed: true, chain };
    const parent = grants.get(grant.actor);
    if (!parent || !grant.parents.includes(parent.id)) break;
    grant = parent;
  }
  return { identity: identities.get(subject), allowed: false, chain: [] };
}
