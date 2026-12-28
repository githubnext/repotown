import { fail, oneOf } from "./util.js";
import { fields, freeze, whole } from "./playbooks/manifest.js";
import { table } from "./query.js";
import { collectProvenance } from "./provenance.js";

const states = ["observed", "inferred", "disputed", "rejected", "unresolved"];
const positive = edge => ["observed", "inferred"].includes(edge.status);
const unique = values => [...new Set(values)];
const key = (a, b) => `${a}:${b}`;

// Work only on receipts, never provenance rows. A shared key is a lead,
// not a parent pointer. Competing matches require a human/policy decision.
export function correlate(evidence) {
  const providers = new Map(), edges = [];
  for (const e of evidence) {
    for (const token of e.outputs) {
      if (!providers.has(token)) providers.set(token, []);
      providers.get(token).push(e.id);
    }
  }
  for (const e of evidence) for (const token of e.inputs) {
    const matches = providers.get(token) ?? [];
    for (const from of matches) {
      if (from !== e.id) edges.push({ from, to: e.id, status: matches.length > 1 ? "disputed" : "observed",
        support: [from, e.id] });
    }
  }
  return edges;
}

// Synthetic likelihood ratios. Re-reading a report, including through another
// channel, replaces rather than multiplies the observation from that origin.
export function assess(evidence) {
  const hypotheses = new Map();
  for (const e of evidence) {
    if (!e.subject || !e.signal) continue;
    if (!hypotheses.has(e.subject)) hypotheses.set(e.subject, new Map());
    hypotheses.get(e.subject).set(e.origin, e);
  }
  return Array.from(hypotheses, ([subject, origins]) => {
    const support = [...origins.values()];
    const odds = support.reduce((value, e) => value * ({ alert: 20, concern: 4, clear: .2 })[e.signal], .25);
    return { subject, confidence: odds / (1 + odds), support: support.map(e => e.id) };
  }).sort((a, b) => b.confidence - a.confidence);
}

export function reconstruction(evidence, subject, edges) {
  if (!subject) return [];
  const nodes = new Set(evidence.filter(e => e.subject === subject && e.candidate).map(e => e.id));
  const children = new Map();
  for (const { from, to } of edges.filter(positive)) {
    if (!children.has(from)) children.set(from, []);
    children.get(from).push(to);
  }
  for (const id of nodes) for (const to of children.get(id) ?? []) nodes.add(to);
  return [...nodes];
}

// The host supplies a trusted instrument adapter (public receipts without IDs,
// labels or parent links), a private grader and optional inspection service.
// Only detached, frozen views cross into NPC, model or player code.
export function createInvestigation({ events, policy, seed, receipt, inspect = null, grade, respond = null,
  start = 0, end = Number.MAX_SAFE_INTEGER, onAdvance = null,
  minutes = 240, attention = 240, queries = 12, access = 2, calls = 32, budget = 40 }) {
  for (const [k, n] of Object.entries({ start, minutes, attention, queries, access, calls, budget })) whole(n, 0, 1e9, k);
  let records = collectProvenance(events, { investigator: policy }, seed, "investigator")
    .sort((a, b) => a.ingestedAt - b.ingestedAt);
  const book = new Map(), aliases = new Map(), grants = new Map(), seen = new Set();
  const evidence = [], timeline = [], edges = new Map(), hypotheses = new Map(), actions = [];
  const remaining = { minutes, attention, queries, access, calls, budget };
  let at = start, spent = 0, collectedCost = 0, root = null, committed = false;
  function alias(kind, value) {
    if (value == null) return null;
    if (!aliases.has(kind)) aliases.set(kind, new Map());
    const map = aliases.get(kind);
    if (!map.has(value)) map.set(value, `${kind}-${map.size + 1}`);
    return map.get(value);
  }
  function add(record, reading, copies) {
    const { row, uncertain, correlated, eventAt, observedAt, ingestedAt } = record;
    const id = evidence.length + 1;
    const token = value => alias("ref", value);
    const subject = correlated ? alias("item", reading.subject) : null;
    const e = freeze({ id, eventAt, observedAt, ingestedAt, discoveredAt: at, copies,
      source: row.source, type: reading.type, entityType: row.entityType,
      actor: uncertain ? null : alias("actor", reading.actor), org: alias("org", row.org),
      repo: alias("repo", row.repo), subject, signal: reading.signal ?? null,
      candidate: !!reading.candidate, origin: alias("origin", reading.origin ?? row.id),
      inputs: correlated ? unique(reading.inputs.map(token)) : [],
      outputs: correlated ? unique(reading.outputs.map(token)) : [] });
    book.set(id, { row, subject: reading.subject });
    evidence.push(e);
  }
  function read(source, team = false) {
    const available = records.filter(r => !seen.has(r) && r.ingestedAt <= at && at < r.expires &&
      (r.access === "open" || r.access === "approval" && (team || grants.get(r.row.source) > at)));
    const selected = table(available.map(r => ({ source: r.row.source, r })), {
      ...(source && { where: { source: { _eq: source } } }), limit: Math.min(team ? 6 : 48, remaining.attention),
    });
    for (const { r } of selected) {
      const cost = r.copies * r.queryCost;
      if (cost > remaining.budget || remaining.attention < r.copies) break;
      remaining.budget -= cost;
      spent += cost;
      collectedCost += r.copies * (r.ingestCost + r.storageCost * (at - r.ingestedAt) / 1440);
      remaining.attention -= r.copies;
      seen.add(r);
      add(r, receipt(r.row), r.copies);
    }
  }
  function revise() {
    for (const edge of correlate(evidence)) {
      const k = key(edge.from, edge.to);
      if (!edges.get(k)?.manual) edges.set(k, edge);
    }
    for (const h of assess(evidence)) {
      const previous = hypotheses.get(h.subject);
      if (previous?.confidence !== h.confidence) timeline.push({ at, action: "hypothesis", ...h });
      hypotheses.set(h.subject, h);
    }
  }
  function view() {
    const graph = [...edges.values()];
    const ranked = [...hypotheses.values()].sort((a, b) => b.confidence - a.confidence);
    const nodes = reconstruction(evidence, root, graph);
    const outputs = new Set(evidence.flatMap(e => e.outputs));
    const unknown = unique(evidence.flatMap(e => e.inputs)).filter(t => !outputs.has(t));
    const gaps = graph.filter(e => ["disputed", "unresolved"].includes(e.status)).length + unknown.length;
    const uncertainty = 1 - (hypotheses.get(root)?.confidence ?? 0) * (1 - gaps / (1 + graph.length + unknown.length));
    return freeze(structuredClone({ at, committed, remaining, evidence, timeline, hypotheses: ranked, root,
      nodes, edges: graph, unknown, uncertainty, queryDollars: spent, collectedCost, actions }));
  }
  function advance(now) {
    if (committed) fail("Investigation already committed");
    at = whole(now, at, end, "investigation time");
    onAdvance?.(at);
  }
  function act(input) {
    if (committed) fail("Investigation already committed");
    input = structuredClone(input);
    fields(input, ["action", "source", "id", "from", "to", "status", "confidence"], "decision");
    const { action, source, id, from, to, status, confidence } = input;
    const costs = { query: 10, request: 20, access: 15, inspect: 30, instrument: 15, link: 5, attribute: 5, escalate: 5, contain: 10, remediate: 15 };
    oneOf(action, Object.keys(costs), "decision");
    if (source != null && (typeof source !== "string" || !source || source.length > 64)) fail("Invalid source");
    const query = ["query", "request", "inspect"].includes(action);
    const approval = ["access", "request"].includes(action);
    const cost = action === "inspect" ? 5 : action === "instrument" ? 3 : action === "request" ? 2 : query ? 1 : 0;
    if (remaining.minutes < costs[action] || remaining.budget < cost || query && (!remaining.queries || !remaining.attention) ||
        approval && (!remaining.access || !source)) fail("Insufficient investigation budget or missing source");
    const e = evidence[id - 1];
    if (["inspect", "instrument", "attribute", "escalate", "contain", "remediate"].includes(action) &&
        (!book.has(id) || !e.subject)) fail("Choose correlated evidence");
    if (action === "inspect" && !inspect) fail("Inspection unavailable");
    if (action === "link" && (!book.has(from) || !book.has(to) || from === to || !states.includes(status)))
      fail("Invalid evidence relationship");
    if (action === "attribute" && (!Number.isFinite(confidence) || confidence < 0 || confidence > 1)) fail("Invalid confidence");
    if (action === "remediate" && !actions.some(a => a.action === "contain" && a.subject === e.subject)) fail("Contain before repair");
    remaining.minutes -= costs[action];
    remaining.budget -= cost;
    spent += cost;
    if (query) remaining.queries--;
    if (approval) remaining.access--;
    timeline.push({ at, ...input });
    if (action === "access") grants.set(source, at + 360);
    if (action === "query" || action === "request") read(source, approval);
    if (action === "instrument") {
      // Increasing the sample rate is prospective only. It cannot restore
      // missing instrumentation, expired records or a failed collector.
      const org = book.get(id).row.org;
      const targeted = row => row.org === org && row.at > at;
      const extra = collectProvenance(events.filter(targeted), { investigator: { ...policy, sampling: 1 } }, seed, "investigator");
      records = records.filter(r => !targeted(r.row)).concat(extra).sort((a, b) => a.ingestedAt - b.ingestedAt);
    }
    if (action === "inspect") {
      const item = book.get(id);
      const signal = inspect(item.subject, at);
      remaining.attention--;
      add({ row: { source: "inspection", entityType: "finding" }, eventAt: at, observedAt: at,
        ingestedAt: at, correlated: true }, { type: "inspection", signal, subject: item.subject,
        origin: `inspection:${item.subject}`, inputs: [], outputs: [] }, 1);
    }
    if (query) revise();
    if (action === "link") {
      const support = correlate(evidence).find(edge => edge.from === from && edge.to === to)?.support ?? [];
      edges.set(key(from, to), { from, to, status, support, manual: true });
    }
    if (action === "attribute") {
      root = e.subject;
      hypotheses.set(root, { subject: root, confidence, support: [id] });
    }
    if (["contain", "remediate", "escalate"].includes(action)) {
      actions.push({ at, action, subject: e.subject, id });
      respond?.(action, book.get(id).subject, at);
    }
  }
  function decide(policy) {
    if (committed || !remaining.calls) fail("Decision limit reached");
    remaining.calls--;
    const input = policy(view());
    if (input != null) act(input);
  }
  async function consult(model, timeout = 1000) {
    whole(timeout, 1, 10000, "model timeout");
    if (committed || !remaining.calls) fail("Decision limit reached");
    remaining.calls--;
    const signal = AbortSignal.timeout(timeout);
    const snapshot = view();
    const answer = await Promise.race([model(snapshot, signal), new Promise((_, reject) =>
      signal.addEventListener("abort", () => reject(signal.reason), { once: true }))]);
    signal.throwIfAborted();
    if (snapshot.at !== at || snapshot.timeline.length !== timeline.length) fail("Stale decision");
    if (answer != null) act(answer);
  }
  function evaluate() {
    return grade(view(), book);
  }
  function reveal() {
    if (!committed) fail("Commit before reveal");
    return evaluate();
  }
  // Billing and scoring are host-only: even a total for a restricted
  // organization would be an oracle for otherwise invisible activity.
  function billing() {
    let ingestion = 0, storage = 0;
    for (const r of records) {
      if (r.ingestedAt > at) break;
      ingestion += r.copies * r.ingestCost;
      storage += r.copies * r.storageCost * Math.max(0, Math.min(at, r.expires) - r.ingestedAt) / 1440;
    }
    return { ingestion, storage, queries: spent, hours: (minutes - remaining.minutes) / 60 };
  }
  const desk = { act, decide, consult, advance, view, commit() { committed = true; }, reveal };
  return { desk, billing, evaluate };
}
