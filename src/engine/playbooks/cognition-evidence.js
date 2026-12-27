import { decisionCatalog } from "../net/decision-catalog.js";
import { issueDecisionEvidence } from "../net/decision-evidence.js";
import { competency, developer, domainOf, headOf } from "./settings.js";
import { knowledge } from "./knowledge.js";
import { rapport } from "./relationships.js";
import { standingScore } from "./reputation.js";
import { availableActor } from "./organization.js";
import { architectureEvidence } from "./architecture.js";
import { discussionObservation } from "./deliberation-policy.js";
import { calendarFor, calendarObservation } from "./calendar.js";

export const preferences = {
  "issue.impact": ["code", "delegate", "assign"],
  "npc.prioritize": ["code", "delegate", "assign"],
  "npc.delegate": ["delegate"],
  "npc.collaborate": ["assign"],
  "npc.architecture": ["code", "specify"],
  "npc.postpone": ["code", "delegate"],
  "npc.verify": ["review", "writeTests", "checkBehavior"],
  "npc.mentor": ["review"],
  "npc.risk": ["review", "investigate"],
  "npc.interrupt": ["repair", "investigate", "review"],
  "npc.abandon": ["repair"],
};
export const questions = decisionCatalog.filter(d => Object.hasOwn(preferences, d.id) || d.entity === "discussion");

function goalsFor(ctx, actor, target, inputs) {
  const goals = new Set();
  for (const book of ctx.books.values()) {
    if (!book.enabled || !book.developers.some(d => d.id === actor)) continue;
    for (const rule of book.rules) if (rule.candidates.has(target)) {
      goals.add(rule.action.id);
      if (inputs) for (const input of rule.inputs) inputs.add(input);
    }
  }
  return [...goals].sort();
}

// Select fields, never spread an entity, simulation item, profile or job.
export function observation(ctx, target, actor, inputs = null) {
  const e = ctx.model.byId.get(target), item = ctx.items.get(target);
  if (ctx.model.host || !item || !e || e.repo || !["issue", "pull"].includes(e.kind) ||
      !["open", "draft"].includes(e.state)) return null;
  const labels = e.labels?.slice(0, 8).map(label => label.slice(0, 48)) ?? [];
  if (actor === null) {
    const issue = issueDecisionEvidence(e);
    if (!issue?.text.body.trim()) return null;
    return { ...issue.text, labels };
  }
  if (!ctx.roster().includes(actor) || !availableActor(ctx, actor)) return null;
  const goals = goalsFor(ctx, actor, target, inputs);
  if (!goals.length) return null;
  const d = developer(ctx.config, actor), domain = domainOf(e);
  const author = e.work?.authorId ?? e.author;
  const evidence = {
    title: e.label.slice(0, 160), body: (e.body ?? "").slice(0, 400), labels,
    domain, priority: e.work?.priority ?? "maintenance", checks: e.checks ?? "", head: headOf(e).slice(0, 120),
    review: e.review ?? "", debt: e.debtMetrics?.principal ?? 0,
    role: d.role, goals, skill: competency(d, domain) ?? null, riskAversion: d.riskAversion, switchCost: d.switchCost,
    rapport: rapport(ctx, actor, author, domain, d.buddies.includes(author) ? 4 : 2),
    reputation: standingScore(ctx, author, domain, "delivery", .25),
    knowledge: Math.round(knowledge(ctx, actor, item) * 10) * 10,
    workload: [...ctx.jobs.values()].filter(job => job.owner === actor).length,
    incident: !!ctx.minds.get(actor)?.incident, teamSize: ctx.roster().filter(id => availableActor(ctx, id)).length,
  };
  if (ctx.architecture) evidence.architecture = architectureEvidence(ctx, item, d);
  if (calendarFor(ctx.config, actor) || ctx.config.startDate || ctx.config.startSecond != null)
    evidence.calendar = calendarObservation(ctx.config, actor, ctx.now);
  return evidence;
}

export function* collect(ctx, targets, selected) {
  const actors = new Set();
  for (const book of ctx.books.values()) if (book.enabled) for (const d of book.developers) actors.add(d.id);
  for (const target of targets) {
    const entity = ctx.model.byId.get(target);
    const discussion = ctx.discussion?.target === target && selected.some(d => d.entity === "discussion");
    if (!discussion && (!entity || !["issue", "pull"].includes(entity.kind))) continue;
    const shared = observation(ctx, target, null);
    for (const actor of actors) {
      const inputs = new Set();
      const own = observation(ctx, target, actor, inputs);
      if (discussion) {
        const requested = new Set();
        const evidence = discussionObservation(ctx, target, actor, requested);
        if (evidence) for (const definition of selected) {
          if (definition.entity === "discussion" && (requested.has(definition.id) || inputs.has(definition.townbyte)))
            yield { definition, target, actor, evidence };
        }
      }
      if (!own || !("goals" in own)) continue;
      for (const definition of selected) {
        const evidence = definition.visibility === "public" ? shared : own;
        if (definition.entity !== entity.kind || !evidence ||
            !preferences[definition.id].some(action => own.goals.includes(action)) && !inputs.has(definition.townbyte)) continue;
        yield { definition, target, actor: evidence === shared ? null : actor, evidence };
      }
    }
  }
}
