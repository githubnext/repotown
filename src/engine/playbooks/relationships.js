import { fail } from "../util.js";
import { belief } from "./ai-trust.js";
import { DOMAINS } from "./manifest.js";
import { DAY } from "./settings.js";
import { actorFor } from "./actor-identity.js";

const weights = ["familiarity", "collaboration", "reliability", "reciprocity", "mentorship", "affinity", "conflict"];
const valid = n => Number.isFinite(n) && n >= 0 && n <= 1;
export function validateRelationships(org, now) {
  for (const a of org.actors.values()) {
    if (!Array.isArray(a.edges) || a.edges.length > 32 || a.edges.some(e =>
      typeof e?.to !== "string" || e.toOrigin != null && e.toOrigin !== "agent" ||
      actorFor({ org }, e?.to, e?.toOrigin ?? "resident") == null ||
      actorFor({ org }, e.to, e.toOrigin ?? "resident") === a ||
      !Number.isSafeInteger(e.at) || e.at > now || e.at < 0 ||
      !weights.every(k => valid(e[k])) || !e.trust || Object.entries(e.trust).some(([d, n]) => !DOMAINS.includes(d) || !valid(n))))
      fail("Invalid contributor relationships");
  }
}

export function relationship(ctx, a, edge) {
  const decay = 2 ** ((edge.at - ctx.now) / (DAY * ctx.config.organization.relationshipDays));
  const view = { ...edge, trust: {} };
  for (const k of weights) view[k] = edge[k] * decay;
  const observer = ctx.ai?.people.get(a.id);
  const ai = actorFor(ctx, edge.to, edge.toOrigin ?? "resident")?.origin === "agent";
  for (const [d, value] of Object.entries(edge.trust)) view.trust[d] = ai ?
    observer ? belief(observer, ctx.config.aiTrust, edge.to, d, ctx.now).trust : .5 :
    .5 + (value - .5) * decay;
  return view;
}

export function connect(ctx, from, to, domain, event, fromOrigin = "resident", toOrigin = "resident") {
  const a = actorFor(ctx, from, fromOrigin), b = actorFor(ctx, to, toOrigin);
  if (!a || !b || a === b || !ctx.config.organization.social) return;
  const matches = e => e.to === to && actorFor(ctx, e.to, e.toOrigin ?? "resident") === b;
  const index = a.edges.findIndex(matches);
  const distinctAgent = toOrigin === "agent" && actorFor(ctx, to) !== b;
  const edge = index < 0 ? { to, ...(distinctAgent && { toOrigin: "agent" }), at: ctx.now, since: ctx.now,
    trust: {}, familiarity: 0, collaboration: 0, reliability: 0, reciprocity: 0, mentorship: 0, affinity: 0, conflict: 0 } :
    relationship(ctx, a, a.edges.splice(index, 1)[0]);
  const positive = ["accepted", "mentor", "recovery", "assist"].includes(event);
  const negative = event === "broken" || event === "incident";
  const reinforce = (k, amount) => { edge[k] += amount * (1 - edge[k]); };
  reinforce("familiarity", .25);
  if (positive) {
    for (const k of ["reliability", "collaboration", "affinity"]) reinforce(k, .2);
    edge.conflict *= .5;
    if (b.edges.some(e => actorFor(ctx, e.to, e.toOrigin ?? "resident") === a)) reinforce("reciprocity", .25);
    if (event === "mentor") reinforce("mentorship", .5);
  } else if (negative) {
    reinforce("conflict", .45);
    edge.reliability *= .6;
    edge.affinity *= .5;
  }
  const prior = edge.trust[domain] ?? .5;
  // AI trust is read from the existing observer's belief, never learned a second time here.
  edge.trust[domain] = b.origin === "agent" ? .5 : positive ? prior + .25 * (1 - prior) : negative ? prior * .6 : prior;
  edge.at = ctx.now;
  a.edges.push(edge);
  if (a.edges.length > 32) a.edges.shift();
}

export function rapport(ctx, id, other, domain, initial, fromOrigin = "resident", otherOrigin = "resident") {
  const a = actorFor(ctx, id, fromOrigin), target = actorFor(ctx, other, otherOrigin);
  const edge = a?.edges.find(e => e.to === other && actorFor(ctx, e.to, e.toOrigin ?? "resident") === target);
  if (!edge) return initial;
  const e = relationship(ctx, a, edge);
  const delta = 2 * e.affinity + e.reciprocity + 2 * ((e.trust[domain] ?? .5) - .5) - 4 * e.conflict;
  return Math.max(0, Math.min(4, Math.round(initial + delta)));
}
