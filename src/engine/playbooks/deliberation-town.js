import { fail, oneOf } from "../util.js";
import { advanceDiscussion, communicate, createDiscussion, decideDiscussion, discussionView, evaluateDecision,
  opinion, reconsider, researchMetrics, sample } from "./deliberation.js";
import { beliefsAt, understanding } from "./deliberation-beliefs.js";
import { settled } from "./deliberation-governance.js";
import { runDiscussionRules, validateDiscussionRules } from "./deliberation-policy.js";
import { availableActor } from "./organization.js";
import { connect, relationship } from "./relationships.js";
import { standingScore } from "./reputation.js";
import { remember } from "./knowledge.js";
import { reviewPaths } from "./decision.js";
import { notify } from "./flow.js";
import { specificationMetrics } from "./specification.js";
import { DAY } from "./settings.js";
import { total } from "../software/planning.js";

export function initializeDiscussion(ctx, saved = undefined) {
  const config = ctx.config.deliberation;
  if (!config && !saved) return;
  if (!config || ctx.history || ctx.model.host || ctx.model.byId.get(config.target)?.repo)
    fail("Deliberation requires a local synthetic repository");
  if (config.rules) validateDiscussionRules(config.rules);
  if (!saved) {
    ctx.discussion = createDiscussion(config, ctx.seed, ctx.now);
    for (const a of ctx.discussion.actors) a.resident = ctx.roster().includes(a.id);
    return;
  }
  const d = saved;
  const members = new Set(config.actors.map(a => a.id));
  const claims = new Set(config.claims.map(c => c.id));
  const people = list => Array.isArray(list) && list.length <= members.size &&
    new Set(list).size === list.length && list.every(id => members.has(id));
  const bounded = (rows, n) => Array.isArray(rows) && rows.length <= n;
  const receipts = d.ruleReceipts ?? [];
  if (!Array.isArray(receipts) || new Set(receipts).size !== receipts.length ||
      receipts.some(i => !Number.isSafeInteger(i) || i < 0 || i >= (config.rules?.length ?? 0))) fail("Invalid discussion receipts");
  if (d.id !== config.id || d.target !== config.target || d.seed !== ctx.seed ||
      !Number.isSafeInteger(d.now) || d.now > ctx.now || !Number.isSafeInteger(d.deadline) ||
      !bounded(d.events, 96) || !bounded(d.pending, 96) ||
      new Set(d.events.map(e => e.id)).size !== d.events.length ||
      d.events.some(e => !members.has(e.author) || !people(e.audience) || !people(e.readBy) ||
        !["private", "repository"].includes(e.visibility) || e.claim != null && !claims.has(e.claim) ||
        !Number.isSafeInteger(e.delivery) || e.delivered && e.delivery > d.now ||
        !e.delivered && !d.pending.some(p => p.id === e.id)) ||
      new Set(d.pending.map(p => p.id)).size !== d.pending.length ||
      d.pending.some((p, i) => !Number.isSafeInteger(p.at) || p.at < d.now || p.at < d.pending[i - 1]?.at ||
        !d.events.some(e => e.id === p.id && !e.delivered && e.delivery === p.at) ||
        !bounded(p.work, 33) || p.work.some(w => !members.has(w.actor) || !Number.isSafeInteger(w.seconds) || w.seconds < 0)) ||
      !Array.isArray(d.actors) || d.actors.length !== config.actors.length ||
      d.actors.some((a, i) => a.id !== config.actors[i].id || !Number.isSafeInteger(a.busy)) ||
      !bounded(d.claims, claims.size) || d.claims.length !== claims.size || d.claims.some((c, i) => c.id !== config.claims[i].id) ||
      !bounded(d.proposals, 16) || !bounded(d.open, 32) || !bounded(d.records, 16) || !bounded(d.roots, 256) ||
      !bounded(d.archive?.roots, 96) || !people(d.archive.authors) || !people(d.absent) ||
      !bounded(d.ballots, members.size) || !people(d.ballots.map(b => b.author)) ||
      d.proposals.some(p => !members.has(p.author) || !people(p.readBy)) ||
      d.choice != null && !d.proposals.some(p => p.id === d.choice && p.visibility === "repository" && p.delivered) ||
      !Array.isArray(d.beliefs) || d.beliefs.length > config.actors.length * config.claims.length ||
      d.beliefs.some(b => !members.has(b.actor) || !claims.has(b.claim) ||
        !bounded(b.observations, 32) || !bounded(b.history, 16)) ||
      Object.values(d.metrics).some(n => !Number.isFinite(n) || n < 0)) fail("Invalid saved deliberation");
  const { actors: _actors, claims: _claims, events: _events, ...settings } = config;
  d.config = settings;
  d.authority = config.authority ?? config.actors[0].id;
  d.expert = config.expert;
  // Reconnect graph references after a JSON round trip.
  d.open = d.open.map(row => d.events.find(e => e.id === row.id) ?? fail("Missing saved question"));
  ctx.discussion = d;
}

function charge(ctx, actor, seconds, activity) {
  if (!seconds || !ctx.roster().includes(actor) || !availableActor(ctx, actor)) return;
  const source = activity === "design review" ? "meeting" : "question";
  notify(ctx, actor, { target: ctx.discussion.target, source, seconds: Math.min(DAY, seconds), activity });
}

function dispatch(ctx) {
  const d = ctx.discussion;
  for (const next of d.pending) if (!next.started) {
    const event = d.events.find(e => e.id === next.id);
    for (const w of next.work) if (event.costs.meeting || w.actor === event.author)
      charge(ctx, w.actor, w.seconds, event.costs.meeting ? "design review" : "write discussion");
    next.started = true;
  }
}

function recordDecision(ctx, record) {
  const d = ctx.discussion;
  const before = d.metrics.decisions;
  const result = decideDiscussion(d);
  if (before !== d.metrics.decisions) {
    const r = d.records.at(-1), author = r.authority ?? d.authority;
    if (r.documented) {
      charge(ctx, author, Math.ceil(180 * (d.config.costScale ?? 1)), "document decision");
      const item = ctx.items.get(d.target);
      if (item) for (const path of reviewPaths(ctx, item)) remember(ctx, path, "decision", author, .75);
    }
  }
  record("decision", { target: d.target, ...result });
  return result;
}

export function reviewRelationship(ctx, from, to, domain) {
  const a = ctx.org?.actors.get(from), edge = a?.edges.find(e => e.to === to);
  const tie = edge && relationship(ctx, a, edge);
  return { trust: tie?.trust[domain], familiarity: tie?.familiarity, reciprocity: tie?.reciprocity,
    reputation: standingScore(ctx, to, domain, "review", .25) };
}

export function stepDiscussion(ctx, advisor, record) {
  const d = ctx.discussion, target = d.target;
  if (ctx.model.byId.get(target)?.repo) return;
  const roster = new Set(ctx.roster());
  d.absent = d.actors.filter(a => !availableActor(ctx, a.id) || a.resident && !roster.has(a.id)).map(a => a.id);
  const domain = ctx.items.get(target)?.domain ?? "api";
  dispatch(ctx);
  advanceDiscussion(d, ctx.now, {
    relationship: (from, to) => reviewRelationship(ctx, from, to, domain),
    contact: (from, to) => connect(ctx, from, to, domain, "discussion"),
    delivered(e, work) {
      if (!e.costs.meeting) for (const w of work) if (!w.notified && w.actor !== e.author && e.readBy.includes(w.actor))
        charge(ctx, w.actor, w.seconds, "read discussion");
      if (e.visibility === "repository") record("discussion", { target, author: e.author, kind: e.kind, message: e.id });
    },
  });
  if (!settled.includes(d.state) && ctx.now >= d.deadline) recordDecision(ctx, record);
  if ((advisor || d.config.rules?.length) && runDiscussionRules(ctx, advisor)) dispatch(ctx);
}

export function interveneDiscussion(ctx, action, options, record) {
  const d = ctx.discussion;
  const { author = d.authority, claim = d.claims[0]?.id, choice, minutes = 30 } = options;
  if (!d.actors.some(a => a.id === author) || !availableActor(ctx, author)) fail("Select a participating contributor");
  const send = fields => communicate(d, { author, ...fields });
  const p = d.claims.find(c => c.id === claim);
  if (action === "record") return recordDecision(ctx, record);
  if (action === "reopen") reconsider(d, options.reason ?? "Player requested review");
  else if (action === "deadline") {
    if (!Number.isSafeInteger(minutes) || minutes < 1 || minutes > 43200) fail("Invalid review period");
    d.deadline = d.now + minutes * 60;
    send({ kind: "decision", channel: "rfc" });
  } else if (action === "vote") send({ kind: "commitment", choice });
  else if (action === "escalate") send({ kind: "escalation", channel: "team" });
  else if (action === "review") send({ kind: "question", claim, channel: "design", minutes });
  else if (action === "facilitate") {
    const view = discussionView(d, author);
    const summary = view.events.filter(e => e.visibility === "repository" && !e.withdrawn).slice(-32).map(e => e.id);
    send({ kind: "summary", summary, channel: "discussion" });
  } else if (action === "consult") {
    const expert = d.expert ?? d.actors.filter(a => !d.absent.includes(a.id)).sort((a, b) => b.expertise - a.expertise)[0]?.id;
    if (!expert || d.absent.includes(expert)) fail("No expert available");
    send({ kind: "question", channel: "mention", claim, audience: [expert], visibility: "repository" });
  } else if (action === "experiment") {
    if (typeof p?.truth !== "boolean") fail("No experiment defined for that claim");
    const reliability = d.config.experimentReliability ?? .95;
    const probe = `probe-${d.serial + 1}`;
    const observed = sample(d.seed, d.id, probe, p.id) < reliability ? p.truth : !p.truth;
    const question = d.open.find(e => e.visibility === "repository" && e.claim === claim && e.disagreement === "facts");
    send({ kind: "evidence", claim, position: Number(observed), confidence: reliability,
      evidence: { id: probe, source: "experiment", reliability },
      ...question && { subject: question.id, relation: "resolves" } });
  } else {
    oneOf(action, ["clarify", "evidence"], "discussion action");
    send({ kind: action === "clarify" ? "clarification" : "question", claim,
      disagreement: action === "clarify" ? "requirements" : "facts" });
  }
  dispatch(ctx);
  record("deliberated", { target: d.target, action, author });
  return { state: d.state, choice: d.choice };
}

// Preserve the observed verdict, not a guessed claim or an organizational vote.
export function discussionComment(ctx, target, by, kind, channel, accounted = false) {
  const d = ctx.discussion;
  if (!d || ctx.model.byId.get(target)?.repo || target !== d.target && ctx.model.byId.get(target)?.closes !== d.target ||
      !d.actors.some(a => a.id === by) || d.absent.includes(by) || d.pending.length >= 64) return;
  const e = communicate(d, { author: by, kind, channel }, accounted);
  ctx.dirty = true;
  return d.pending.find(p => p.id === e.id);
}

export function interpret(ctx, job) {
  const d = ctx.discussion;
  if (!d || d.target !== job.specification.issue || !d.actors.some(a => a.id === job.owner)) return;
  const interpretations = new Map();
  for (const c of d.claims) if (c.behavior) {
    const belief = opinion(d, job.owner, c.id);
    if (belief.strength === .5) continue;
    const intended = belief.strength > .5 ? c.positive : c.negative;
    interpretations.set(c.behavior, intended);
    const reference = job.specification.reference.find(r => r.id === c.behavior);
    if (reference && intended !== reference.expected) d.metrics.misunderstood++;
  }
  return interpretations;
}

export function outcome(ctx, item, entity) {
  const d = ctx.discussion;
  if (!d || ![entity.id, entity.closes].includes(d.target) || !["accepted", "implementing"].includes(d.state)) return;
  const spec = item.specification && specificationMetrics(item.specification, "merged", item.id);
  const escaped = (spec?.violations ?? 0) + (item.architecture?.escaped?.length ?? 0);
  const value = spec ? spec.fulfilled / spec.behaviors : Number(!escaped);
  d.metrics.escaped += escaped;
  d.metrics.realizedValue += value;
  if (spec && d.metrics.misunderstood) d.metrics.rework += item.specification.seconds.repair;
  evaluateDecision(d, { escaped, value, cost: item.architecture ? total(item.architecture.cost) :
    (item.specification?.seconds.code ?? 0) / 60 });
}

export function discussionMetrics(d) {
  if (!d) return null;
  const beliefs = beliefsAt(d, undefined);
  const { claims: _claims, ...scores } = understanding(d, beliefs);
  return { ...researchMetrics(d, beliefs), ...scores, state: d.state, choice: d.choice };
}
