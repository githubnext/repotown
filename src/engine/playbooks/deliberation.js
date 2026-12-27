import { fail, isObject, oneOf } from "../util.js";
import { beliefsAt, indicators, observeClaim, priorBelief, understanding, withdraw } from "./deliberation-beliefs.js";
import { protocols, settled } from "./deliberation-governance.js";

export { opinion, recommend, sample } from "./deliberation-beliefs.js";
export { decideDiscussion, evaluateDecision, reconsider } from "./deliberation-governance.js";

const kinds = ["question", "answer", "clarification", "proposal", "counterproposal", "argument", "evidence",
  "objection", "recommendation", "agreement", "requestChanges", "commitment", "decision", "escalation",
  "retraction", "summary", "abstention"];
const relations = ["supports", "contradicts", "qualifies", "depends", "supersedes", "resolves", "requests"];
const disputes = ["facts", "requirements", "predictions", "priorities", "risk", "costs", "values", "authority"];
const sources = ["experience", "inspection", "test", "ci", "production", "documentation", "history", "expert",
  "architecture", "contributor", "ai", "experiment"];
const social = ["expertise", "seniority", "reciprocity", "familiarity", "confirmation", "anchoring", "conformity",
  "status", "reluctance", "overconfidence", "safety", "avoidance", "trustRecovery", "newcomer", "automationBias"];
const channel = (latency, bandwidth, error, interruption, permanent = true, discoverable = true, synchronous = false) =>
  ({ latency, bandwidth, error, interruption, permanent, discoverable, synchronous });
const thread = channel(300, 1, .04, 15), artifact = channel(900, 2, .02, 0);
const channels = {
  issue: thread, review: thread, inline: channel(120, 1.5, .02, 10), submission: thread, discussion: thread,
  mention: channel(60, .8, .06, 60), team: thread, linked: thread, rfc: artifact, adr: artifact, commit: artifact,
  workflow: channel(30, 1, .03, 5), standup: channel(0, 2, .05, 0, false, false, true),
  meeting: channel(0, 3, .02, 0, false, false, true), direct: channel(30, 1, .05, 30, false, false),
  incident: channel(10, .75, .1, 90), design: channel(0, 3, .01, 0, true, true, true), handoff: channel(1800, 1, .08, 0),
};
const bounded = (n, max, at, min = 0) => {
  if (!Number.isFinite(n) || n < min || n > max) fail(`Invalid deliberation ${at}`);
  return n;
};
const text = (s, max = 120) => {
  if (typeof s !== "string" || !s.trim() || s.length > max) fail("Invalid deliberation text");
  return s;
};
const id = value => {
  if (Object.hasOwn(Object.prototype, text(value))) fail("Invalid deliberation ID");
  return value;
};
function keys(row, names, at) {
  if (!isObject(row) || Object.keys(row).some(k => !names.includes(k))) fail(`Invalid deliberation ${at}`);
}
const list = (rows, limit, at) => {
  if (!Array.isArray(rows) || rows.length > limit) fail(`Invalid deliberation ${at}`);
  return rows;
};
function ids(rows, allowed, at) {
  list(rows, 32, at);
  if (new Set(rows).size !== rows.length || rows.some(key => !allowed.includes(key))) fail(`Invalid deliberation ${at}`);
  return rows;
}
function scales(row, keys, max = 1) {
  if (row === undefined) return;
  if (!isObject(row)) fail("Invalid deliberation weights");
  for (const [key, n] of Object.entries(row)) {
    oneOf(key, keys, "deliberation weight");
    bounded(n, max, key);
  }
}

export function discussionSettings(c) {
  if (!isObject(c)) fail("Expected game.simulation.deliberation");
  keys(c, ["id", "target", "objective", "actors", "claims", "events", "rules", "protocol", "authority", "expert",
    "leader", "owners", "eligible", "quorum", "veto", "delegation", "weights", "deadline", "ttl", "review", "document",
    "requireDecision", "costScale", "aiSpeed", "social", "halfLife", "confidenceRadius", "experimentReliability", "update"], "settings");
  id(c.id); id(c.target); text(c.objective, 512);
  const actors = list(c.actors, 32, "actors").map(a => id(a.id));
  const claims = list(c.claims, 32, "claims").map(p => id(p.id));
  if (!actors.length || new Set(actors).size !== actors.length || new Set(claims).size !== claims.length)
    fail("Expected unique deliberation participants and claims");
  for (const a of c.actors) {
    keys(a, ["id", "role", "status", "expertise", "domains", "horizon", "riskWeight", "costWeight", "priors", "model",
      "trust", "newcomer"], "actor");
    if ("newcomer" in a && typeof a.newcomer !== "boolean") fail("Invalid newcomer flag");
    text(a.role);
    if (a.model != null) id(a.model);
    for (const key of ["status", "expertise"]) if (key in a) bounded(a[key], 1, key);
    for (const key of ["horizon", "costWeight", "riskWeight"]) if (key in a) bounded(a[key], 1000, key);
    scales(a.priors, claims); scales(a.trust, actors);
    scales(a.domains, ["ui", "api", "db", "ops", "ci", "test", "a11y", "release"]);
  }
  for (const p of c.claims) {
    keys(p, ["id", "text", "domain", "kind", "truth", "behavior", "positive", "negative"], "claim");
    text(p.text, 512);
    if (p.kind) oneOf(p.kind, ["requirement", "dependency", "fact", "constraint", "criterion"], "claim kind");
    if ("truth" in p && typeof p.truth !== "boolean") fail("Invalid synthetic reference");
    for (const key of ["domain", "behavior", "positive", "negative"]) if (key in p) text(p[key]);
    if (p.behavior && !(p.positive && p.negative)) fail("A behavior needs both interpretations");
  }
  oneOf(c.protocol ?? "maintainer", protocols, "decision protocol");
  for (const key of ["requireDecision", "document"]) if (key in c && typeof c[key] !== "boolean") fail(`Invalid ${key}`);
  if ("review" in c) text(c.review);
  oneOf(c.update ?? "mass", ["mass", "odds"], "belief update");
  for (const key of ["expert", "leader", "authority"]) if (key in c) oneOf(c[key], actors, key);
  for (const key of ["eligible", "veto", "owners"]) if (key in c) ids(c[key], actors, key);
  if (c.protocol === "expert" && !c.expert || c.protocol === "leadership" && !c.leader ||
      c.protocol === "owner" && !c.owners?.length || c.eligible?.length === 0) fail("Missing deliberation authority");
  if ("delegation" in c && !isObject(c.delegation)) fail("Invalid delegation");
  for (const [from, to] of Object.entries(c.delegation ?? {})) {
    oneOf(from, c.eligible ?? actors, "delegator"); oneOf(to, actors, "representative");
    if (c.delegation[to]) fail("Delegations must be direct");
  }
  scales(c.weights, actors, 1000); scales(c.social, social);
  if (c.quorum != null && (!Number.isInteger(c.quorum) || c.quorum < 1 || c.quorum > (c.eligible ?? actors).length))
    fail("Invalid deliberation quorum");
  for (const key of ["deadline", "halfLife", "ttl"]) if (key in c) {
    if (!Number.isSafeInteger(c[key])) fail(`Invalid ${key}`);
    bounded(c[key], 315360000, key, 1);
  }
  bounded(c.confidenceRadius ?? 1, 1, "confidence radius");
  bounded(c.experimentReliability ?? .95, 1, "experiment reliability");
  bounded(c.costScale ?? 1, 100, "cost scale", .01);
  bounded(c.aiSpeed ?? 1, 1000, "AI speed", .01);
  list(c.events ?? [], 96, "opening events");
  return structuredClone(c);
}

const counters = ["messages", "writing", "reading", "comprehension", "meeting", "gathering", "context", "documentation",
  "effort", "latency", "replies", "redundant", "independent", "saturated", "escalations", "decisions", "dissent",
  "decisionSeconds", "reversals", "sunk", "migration", "churn", "aiMessages", "humanVerification", "summarized", "omitted",
  "minorityLost", "misunderstood", "rework", "escaped", "realizedValue"];

export function createDiscussion(input, seed, now = 0) {
  const { actors, claims, events = [], ...config } = discussionSettings(input);
  const d = {
    config, id: config.id, target: config.target, objective: config.objective, seed, now, started: now,
    deadline: now + (config.deadline ?? 86400), round: 1, revision: 0, state: "proposed", choice: null,
    authority: config.authority ?? actors[0].id, expert: config.expert, serial: 0, experiments: 0,
    actors: actors.map(a => ({ ...a, influence: 0, sent: 0, busy: now, contacts: [] })), claims,
    absent: [], events: [], pending: [], open: [], proposals: [], records: [], ballots: [], roots: [],
    archive: { count: 0, roots: [], authors: [], dissent: 0 }, metrics: Object.fromEntries(counters.map(k => [k, 0])),
    beliefs: actors.flatMap(a => Object.entries(a.priors ?? {}).map(([key, n]) => priorBelief(a.id, key, n))),
  };
  for (const event of events) communicate(d, event);
  return d;
}

function validateProposal(d, proposal) {
  keys(proposal, ["id", "action", "objective", "cost", "maintenance", "benefit", "risk", "migration", "assumptions",
    "dependencies", "alternatives", "evidence", "stakeholders", "uncertainty"], "proposal");
  id(proposal.id); text(proposal.action);
  if ("objective" in proposal) text(proposal.objective, 512);
  if ("uncertainty" in proposal) bounded(proposal.uncertainty, 1, "proposal uncertainty");
  if (d.proposals.length >= 16 || d.proposals.some(p => p.id === proposal.id)) fail("Too many or duplicate proposals");
  for (const key of ["benefit", "cost", "maintenance", "risk", "migration"]) bounded(proposal[key] ?? 0, 1e9, key);
  ids(proposal.assumptions ?? [], d.claims.map(c => c.id), "assumptions");
  ids(proposal.stakeholders ?? [], d.actors.map(a => a.id), "stakeholders");
  for (const key of ["dependencies", "alternatives", "evidence"]) for (const ref of list(proposal[key] ?? [], 16, key)) id(ref);
}

function compact(d) {
  if (d.events.length < 96) return;
  const index = d.events.findIndex(e => e.delivered && !d.open.includes(e) && !channels[e.channel].permanent);
  const victim = index < 0 ? d.events.findIndex(e => e.delivered && !d.open.includes(e)) : index;
  if (victim < 0) fail("Discussion delivery queue is full");
  const [e] = d.events.splice(victim, 1);
  const a = d.archive;
  a.count++;
  if (e.kind === "objection") a.dissent++;
  if (!a.authors.includes(e.author)) a.authors.push(e.author);
  if (!a.roots.includes(e.provenance.root)) a.roots.push(e.provenance.root);
  if (a.roots.length > 96) a.roots.shift();
}

function schedule(d, input, source, audience, medium, accounted) {
  const ai = source.model, scale = d.config.costScale ?? 1;
  const units = (input.verbosity ?? 1) / medium.bandwidth;
  const readers = audience.filter(a => a !== source.id && !d.absent.includes(a));
  const meeting = medium.synchronous ? Math.ceil((input.minutes ?? 30) * 60 * scale) : 0;
  const writing = meeting || accounted ? 0 : Math.ceil(90 * units * scale / (ai ? d.config.aiSpeed ?? 1 : 1));
  const reading = meeting ? 0 : Math.ceil(30 * units * scale);
  const comprehension = meeting ? 0 : Math.ceil(45 * units * scale);
  const gathering = input.evidence ? Math.ceil(scale * (input.evidence.source === "experiment" ? 1800 : 120)) : 0;
  const context = meeting ? 0 : Math.ceil(medium.interruption * scale);
  const start = Math.max(d.now, source.busy, ...meeting ? d.actors.filter(a => readers.includes(a.id)).map(a => a.busy) : []);
  source.busy = start + writing + gathering + meeting;
  const at = source.busy + medium.latency;
  const costs = { writing, gathering, reading: reading * readers.length, comprehension: comprehension * readers.length,
    context: context * readers.length, meeting: meeting * (1 + readers.length) };
  const work = [{ actor: source.id, seconds: writing + gathering + meeting }];
  for (const actor of readers) {
    const person = d.actors.find(a => a.id === actor);
    const seconds = meeting + reading + comprehension + context;
    if (meeting) person.busy = at;
    if (ai && !person.model) d.metrics.humanVerification += seconds;
    work.push({ actor, seconds });
  }
  for (const [key, seconds] of Object.entries(costs)) {
    d.metrics[key] += seconds;
    d.metrics.effort += seconds;
  }
  return { at, costs, work };
}

export function communicate(d, input, accounted = false) {
  keys(input, ["author", "kind", "channel", "claim", "choice", "position", "confidence", "audience", "visibility",
    "proposal", "disagreement", "relation", "subject", "replyTo", "summary", "evidence", "minutes", "verbosity"], "message");
  const { author, kind, claim, position, evidence, proposal, choice, relation, disagreement, channel: name = "issue" } = input;
  const source = d.actors.find(a => a.id === author);
  if (!source || d.absent.includes(author)) fail("Unavailable discussion author");
  oneOf(kind, kinds, "communication");
  oneOf(name, Object.keys(channels), "channel");
  if (claim != null) oneOf(claim, d.claims.map(c => c.id), "claim");
  if (position != null) { if (!claim) fail("Position requires a claim"); bounded(position, 1, "position"); }
  if (disagreement) oneOf(disagreement, disputes, "disagreement");
  if (relation) oneOf(relation, relations, "argument relation");
  const confidence = bounded(input.confidence ?? .75, 1, "confidence");
  bounded(input.verbosity ?? 1, 20, "verbosity", .1);
  bounded(input.minutes ?? 30, 480, "minutes", 1);
  const medium = channels[name];
  const members = d.actors.map(a => a.id);
  const audience = ids(input.audience ?? members.filter(a => a !== author), members, "audience").slice();
  const visibility = input.visibility ?? (name === "direct" || input.audience ? "private" : "repository");
  oneOf(visibility, ["private", "repository"], "visibility");
  if (name === "direct" && (!input.audience || audience.length !== 1 || visibility !== "private")) fail("Expected direct recipient");
  const reference = key => {
    const e = d.events.find(e => e.id === key);
    if (!e || e.visibility === "private" && (![...audience, author].every(a => a === e.author || e.audience.includes(a)) ||
        visibility !== "private")) fail("Unavailable discussion reference");
    return e;
  };
  if (input.replyTo) reference(input.replyTo);
  const subject = input.subject ? reference(input.subject) : null;
  if (relation && !subject || kind === "retraction" && subject?.author !== author) fail("Invalid argument target");
  if (proposal) {
    oneOf(kind, ["proposal", "counterproposal"], "proposal event");
    validateProposal(d, proposal);
  }
  if (choice != null) {
    const p = d.proposals.find(row => row.id === choice && !row.withdrawn && !row.superseded);
    if (!p) fail("Unavailable proposal");
    if (p.visibility === "private") reference(p.event);
  }
  if (visibility === "private" && subject?.visibility === "repository" &&
      (kind === "retraction" || relation === "supersedes")) fail("Cannot privately withdraw a public claim");
  if (kind === "commitment" && !choice) fail("Commitment requires a proposal");
  if (evidence) {
    keys(evidence, ["id", "lineage", "source", "reliability", "observed"], "evidence");
    id(evidence.id);
    if (evidence.lineage) id(evidence.lineage);
    oneOf(evidence.source, sources, "evidence source");
    bounded(evidence.reliability, 1, "reliability");
    if (evidence.observed != null) bounded(evidence.observed, d.now, "observation");
  }
  const summary = list(input.summary ?? [], 32, "summary").map(key => {
    const row = reference(key);
    if (kind !== "summary" || !row.readBy.includes(author)) fail("Unread summary reference");
    return row.id;
  });
  const root = evidence?.lineage ?? (source.model && (!evidence || evidence.source === "ai") ?
    `model:${source.model}:${claim}` : evidence?.id ?? (relation === "supports" ? subject?.provenance.root : null) ??
      `opinion:${author}:${claim}`);
  compact(d);
  // A submitted GitHub review has already spent its author's work time.
  const scheduled = schedule(d, input, source, audience, medium, accounted);
  const { costs, work } = scheduled;
  const at = Math.max(scheduled.at, subject?.delivery ?? 0, d.events.find(row => row.id === input.replyTo)?.delivery ?? 0);
  const event = { id: `m${++d.serial}`, discussion: d.id, target: d.target, author, kind, channel: name, audience, visibility,
    claim, position, confidence, uncertainty: 1 - confidence, choice, disagreement, relation, subject: subject?.id,
    replyTo: input.replyTo, evidence: evidence && structuredClone(evidence), summary, created: d.now, delivery: at,
    costs, provenance: { model: source.model, root }, readBy: [author], round: d.round, delivered: false };
  if (proposal) {
    const p = { objective: d.objective, cost: 0, maintenance: 0, benefit: 0, risk: 0, assumptions: [], ...structuredClone(proposal),
      author, event: event.id, readBy: [author], visibility };
    d.proposals.push(p);
    Object.assign(event, { proposal: p.id });
  }
  d.events.push(event);
  d.pending.push({ at, id: event.id, work });
  d.pending.sort((a, b) => a.at - b.at);
  d.metrics.messages++; source.sent++;
  if (source.model) d.metrics.aiMessages++;
  if (visibility === "repository" && !settled.includes(d.state)) d.state = "discussion";
  return structuredClone(event);
}

function receive(d, e, context) {
  const source = d.actors.find(a => a.id === e.author), m = d.metrics;
  e.delivered = true;
  const medium = channels[e.channel];
  e.readBy = [...new Set([e.author, ...e.audience.filter(a => !d.absent.includes(a))])];
  const proposal = d.proposals.find(p => p.event === e.id);
  if (proposal) { proposal.readBy = e.readBy; proposal.delivered = true; }
  const visible = e.visibility === "repository";
  const subject = d.events.find(row => row.id === e.subject);
  const parent = d.events.find(row => row.id === e.replyTo);
  if (parent) { m.replies++; m.latency += e.delivery - parent.created; }
  if (e.kind === "retraction" && subject) {
    subject.withdrawn = true;
    withdraw(d, subject);
    const p = d.proposals.find(p => p.event === subject.id);
    if (p) p.withdrawn = true;
    d.ballots = d.ballots.filter(b => b.id !== subject.id);
  }
  if (e.relation === "supersedes" && subject?.author === e.author) {
    const p = d.proposals.find(p => p.event === subject.id);
    if (p) p.superseded = true;
  }
  if (e.kind === "summary") {
    const candidates = d.events.filter(row => row !== e && row.delivered && row.readBy.includes(e.author) &&
      row.visibility === "repository" && !row.withdrawn);
    m.summarized += candidates.filter(row => e.summary.includes(row.id)).length;
    const missed = candidates.filter(row => !e.summary.includes(row.id));
    m.omitted += missed.length;
    m.minorityLost += missed.filter(row => row.kind === "objection").length;
    // A digest can convey a missed observation, never a second independent vote.
    for (const row of candidates) {
      if (!e.summary.includes(row.id) || !row.evidence || !channels[row.channel].discoverable) continue;
      for (const a of d.actors) if (e.readBy.includes(a.id) && !row.readBy.includes(a.id))
        observeClaim(d, { ...row, delivery: e.delivery }, a, medium, context);
    }
  }
  if (e.evidence && !d.roots.includes(e.provenance.root) && d.roots.length < 256) {
    d.roots.push(e.provenance.root);
    m.independent++;
  }
  if (e.evidence?.source === "experiment" && visible && e.round === d.round) d.experiments++;
  for (const a of d.actors) if (e.readBy.includes(a.id)) {
    if (a !== source && !source.contacts.includes(a.id)) source.contacts.push(a.id);
    observeClaim(d, e, a, medium, context);
    if (a !== source) context?.contact?.(a.id, source.id);
  }
  if (["objection", "question", "requestChanges", "clarification"].includes(e.kind)) {
    d.open.push(e);
    if (d.open.length > 32) {
      // A flood of questions must not silently remove a participant's veto.
      const disposable = d.open.findIndex(row => row.visibility === "private" ||
        !["objection", "requestChanges"].includes(row.kind));
      if (disposable < 0) d.objectionOverflow = true;
      d.open.splice(Math.max(0, disposable), 1);
    }
  }
  const resolved = e.relation === "resolves" || e.kind === "retraction" ? subject : e.kind === "answer" ? parent : null;
  if (resolved && (visible || resolved.visibility === "private" && e.readBy.includes(resolved.author)) &&
      (resolved.author === e.author || ["question", "clarification"].includes(resolved.kind) ||
      e.evidence && e.claim === resolved.claim && ["facts", "predictions"].includes(resolved.disagreement)))
    d.open = d.open.filter(row => row.id !== resolved.id);
  if (!visible || e.round !== d.round) return;
  if (e.kind === "escalation") { m.escalations++; d.escalated = true; }
  if (["commitment", "abstention"].includes(e.kind) &&
      (!["deadline", "rfc"].includes(d.config.protocol) || e.delivery <= d.deadline)) {
    d.ballots = d.ballots.filter(b => b.author !== e.author);
    d.ballots.push({ id: e.id, author: e.author, choice: e.kind === "abstention" ? null : e.choice });
  }
}

export function advanceDiscussion(d, now, context = undefined) {
  bounded(now, Number.MAX_SAFE_INTEGER, "time", d.now);
  while (d.pending[0]?.at <= now) {
    const next = d.pending.shift();
    d.now = next.at;
    const event = d.events.find(e => e.id === next.id);
    receive(d, event, context);
    context?.delivered?.(event, next.work);
  }
  d.now = now;
}

export function researchMetrics(d, beliefs = beliefsAt(d, undefined)) {
  const n = d.actors.length;
  return { ...d.metrics, ...indicators(d, beliefs), alternatives: d.proposals.length, outstanding: d.open.length,
    networkDensity: d.actors.reduce((sum, a) => sum + a.contacts.length, 0) / Math.max(1, n * (n - 1)),
    responseSeconds: d.metrics.replies ? d.metrics.latency / d.metrics.replies : null,
    messagesPerDecision: d.metrics.decisions ? d.metrics.messages / d.metrics.decisions : null };
}

export function discussionView(d, actor = undefined) {
  if (actor != null && !d.actors.some(a => a.id === actor)) fail("Unknown discussion participant");
  const own = actor != null, beliefs = beliefsAt(d, actor);
  if (own) for (const b of beliefs) b.observations = b.observations.map(({ inverted: _error, ...seen }) => seen);
  const visible = e => !own || e.readBy.includes(actor);
  const records = own ? d.records.filter(r => r.documented && (!r.expires || r.expires > d.now) ||
    r.ballots.some(b => b.id === actor)).map(({ actual: _actual, evidenceCount: _total, ...record }) => record) : d.records;
  const actors = d.actors.map(({ id, role, expertise, model, influence, sent }) =>
    ({ id, role, expertise, model, ...!own && { influence, sent } }));
  const events = d.events.filter(visible).map(({ readBy: _read, ...e }) => e);
  const open = d.open.filter(visible).map(({ readBy: _read, ...e }) => e);
  const proposals = d.proposals.filter(visible).map(({ readBy: _read, ...p }) => p);
  const metrics = own ? { messages: events.length, effort: events.reduce((n, e) => n + e.costs.writing, 0) } :
    researchMetrics(d, beliefs);
  return structuredClone({ id: d.id, target: d.target, objective: d.objective, authority: d.authority, expert: d.expert,
    now: d.now, deadline: d.deadline, state: d.state, reason: d.reason, choice: d.choice, actors, events, open, proposals,
    claims: d.claims.map(({ id, kind, domain, text }) => ({ id, kind, domain, text })), beliefs, metrics, records,
    ...!own && { archive: d.archive, understanding: understanding(d, beliefs) } });
}
