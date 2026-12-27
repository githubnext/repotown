import { fail, oneOf } from "../util.js";
import { decisionCatalog } from "../net/decision-catalog.js";
import { communicate, discussionView, recommend, sample } from "./deliberation.js";
import { fields } from "./manifest.js";
import { availableActor } from "./organization.js";

const kinds = ["clarification", "question", "answer", "argument", "objection", "recommendation", "agreement",
  "requestChanges", "commitment", "abstention", "escalation", "summary"];
const states = ["proposed", "discussion", "gathering", "blocked", "accepted", "rejected", "deferred",
  "implementing", "evaluated", "challenged"];
const disagreements = ["facts", "priorities", "risk", "requirements", "costs", "values", "authority", "predictions"];
const decisions = decisionCatalog.filter(d => d.entity === "discussion").map(d => d.id);
const thresholds = ["minConfidence", "maxConfidence", "minStrength", "maxStrength"];

function id(value, at) {
  if (typeof value !== "string" || !value.trim() || value.length > 120) fail(`${at} needs a bounded identifier`);
}

function fraction(value, at) {
  if (!Number.isFinite(value) || value < 0 || value > 1) fail(`${at} must be between 0 and 1`);
}

export function validateDiscussionRules(rules) {
  if (!Array.isArray(rules) || rules.length > 64) fail("deliberation.rules needs up to 64 rules");
  for (const [index, row] of rules.entries()) {
    const at = `deliberation.rules[${index}]`;
    fields(row, ["book", "actor", "when", "kind", "claim", "position", "confidence", "choice", "disagreement"], at);
    id(row.book, `${at}.book`);
    id(row.actor, `${at}.actor`);
    oneOf(row.kind, kinds, `${at}.kind`);
    if ("claim" in row) id(row.claim, `${at}.claim`);
    if ("choice" in row || ["recommendation", "commitment"].includes(row.kind)) id(row.choice, `${at}.choice`);
    if ("disagreement" in row) oneOf(row.disagreement, disagreements, `${at}.disagreement`);
    if (["question", "clarification"].includes(row.kind) && "position" in row) fail(`${at} requests cannot assert a position`);
    for (const key of ["position", "confidence"]) if (key in row) fraction(row[key], `${at}.${key}`);
    const { when = {} } = row;
    fields(when, ["open", "state", "decision", "answer", ...thresholds], `${at}.when`);
    if ("state" in when) oneOf(when.state, states, `${at}.when.state`);
    if ("open" in when || row.kind === "answer") oneOf(when.open, row.kind === "answer" ?
      ["question", "clarification"] : ["question", "clarification", "objection", "requestChanges"], `${at}.when.open`);
    if ("decision" in when || "answer" in when) oneOf(when.decision, decisions, `${at}.when.decision`);
    if ("answer" in when) oneOf(when.answer, ["YES", "NO"], `${at}.when.answer`);
    if (("position" in row || thresholds.some(key => key in when)) && !row.claim) fail(`${at} needs a claim`);
    for (const key of thresholds) if (key in when) fraction(when[key], `${at}.when.${key}`);
    if (when.minConfidence > when.maxConfidence || when.minStrength > when.maxStrength) fail(`${at} has an empty range`);
  }
}

function participant(ctx, actor) {
  if (ctx.model.host || ctx.discussion.absent.includes(actor) || !ctx.roster().includes(actor) || !availableActor(ctx, actor))
    return null;
  return ctx.discussion.actors.find(a => a.id === actor);
}

function canReference(view, choice, recipient) {
  const p = view.proposals.find(p => p.id === choice);
  if (!p || p.withdrawn || p.superseded) return false;
  if (p.visibility === "repository") return true;
  return recipient && view.events.some(e => e.id === p.event && (e.author === recipient || e.audience.includes(recipient)));
}

// The rule index is stable within one discussion. A paid send, not an
// observation or a failed condition, spends its single receipt.
function candidate(ctx, row, index, view) {
  const { book, actor, kind, claim, position, confidence, disagreement, when = {} } = row;
  const assigned = ctx.books.get(book);
  if (!assigned?.enabled || !assigned.developers.some(d => d.id === actor) ||
      ctx.discussion.ruleReceipts?.includes(index) || when.state && when.state !== view.state ||
      claim && !view.claims.some(c => c.id === claim)) return null;
  const reply = when.open && view.open.find(e => !e.withdrawn && e.kind === when.open && e.author !== actor && (!claim || claim === e.claim));
  if (when.open && !reply) return null;
  const direct = reply?.visibility === "private" && reply.author;
  const belief = claim && view.beliefs.find(b => b.actor === actor && b.claim === claim);
  if (thresholds.some(key => key in when) && (!belief || belief.confidence < when.minConfidence ||
      belief.confidence > when.maxConfidence || belief.strength < when.minStrength || belief.strength > when.maxStrength)) return null;
  const choice = row.choice === "$preferred" ? recommend(ctx.discussion, actor) :
    row.choice === "$chosen" ? view.choice : row.choice;
  if (row.choice && !canReference(view, choice, direct)) return null;
  const express = ["argument", "objection", "answer"].includes(kind);
  const stance = position ?? (express ? belief?.strength : undefined);
  const certainty = confidence ?? (stance != null ? belief?.confidence : undefined);
  const summary = kind === "summary" && view.events.filter(e => e.visibility === "repository" && !e.withdrawn && e.delivered)
    .slice(-12).map(e => e.id);
  if (summary && !summary.length) return null;
  return { author: actor, kind, ...(claim && { claim }), ...(choice && { choice }), ...(reply && { replyTo: reply.id }),
    ...(direct && { channel: "direct", audience: [direct] }),
    ...(stance != null && { position: stance }), ...(certainty != null && { confidence: certainty }),
    ...(disagreement && { disagreement }), ...(summary && { summary }) };
}

// Project a single resident's read history. Do not serialize the discussion,
// foreign beliefs, private priors, truth labels, or provider instructions.
export function discussionObservation(ctx, target, actor, inputs = null) {
  if (ctx.discussion?.target !== target || !participant(ctx, actor)) return null;
  const view = discussionView(ctx.discussion, actor);
  if (inputs) for (const [i, row] of (ctx.config.deliberation.rules ?? []).entries()) {
    if (row.actor === actor && row.when?.decision && candidate(ctx, row, i, view)) inputs.add(row.when.decision);
  }
  const self = view.actors.find(a => a.id === actor);
  const event = e => ({ kind: e.kind, own: e.author === actor, claim: e.claim, position: e.position,
    confidence: e.confidence, choice: e.choice, disagreement: e.disagreement,
    ...(e.evidence && { source: e.evidence.source, reliability: e.evidence.reliability }) });
  // Ageing evidence changes continuously; do not enqueue on every clock tick.
  const bucket = n => Math.round(n * 20) / 20;
  return {
    objective: view.objective.slice(0, 240), state: view.state, role: self.role, expertise: self.expertise,
    claims: view.claims.slice(0, 12).map(c => ({ id: c.id, kind: c.kind, text: c.text.slice(0, 160) })),
    beliefs: view.beliefs.filter(b => b.actor === actor).slice(0, 12).map(b => ({
      claim: b.claim, strength: bucket(b.strength), confidence: bucket(b.confidence), uncertainty: bucket(b.uncertainty),
    })),
    events: view.events.filter(e => !e.withdrawn).slice(-12).map(event), open: view.open.slice(-8).map(event),
    proposals: view.proposals.filter(p => !p.withdrawn && !p.superseded).slice(-8).map(p => ({
      id: p.id, action: p.action, cost: p.cost, maintenance: p.maintenance,
      risk: p.risk, benefit: p.benefit, assumptions: p.assumptions.slice(0, 8) })),
    preferred: recommend(ctx.discussion, actor), choice: view.choice,
  };
}

export function runDiscussionRules(ctx, advisor) {
  const { discussion } = ctx;
  if (!discussion || ctx.model.host) return false;
  advisor?.notify("discussion", discussion.target);
  if (discussion.events.length >= 96 && !discussion.events.some(e => e.delivered && !discussion.open.includes(e))) return false;
  const views = new Map();
  for (const [index, row] of (ctx.config.deliberation.rules ?? []).entries()) {
    const { actor, when = {} } = row;
    if (discussion.ruleReceipts?.includes(index)) continue;
    const author = participant(ctx, actor);
    if (!author || author.busy > discussion.now) continue;
    const social = discussion.config.social;
    if (author.newcomer && sample(discussion.seed, actor, index, "participation") >= (social?.newcomer ?? 1)) continue;
    if (!views.has(actor)) views.set(actor, discussionView(discussion, actor));
    const message = candidate(ctx, row, index, views.get(actor));
    if (!message) continue;
    const result = when.decision && advisor?.read(actor, discussion.target)[when.decision];
    if (when.decision && (result?.status !== "answered" || result.answer !== (when.answer ?? "YES"))) continue;
    communicate(discussion, message);
    (discussion.ruleReceipts ??= []).push(index);
    if (result) advisor.consume({ owner: actor, target: discussion.target, rule: `${row.book}/discussion-${index}`,
      action: row.kind, decisions: [result] }, null);
    return true;
  }
  return false;
}
