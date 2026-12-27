import { compare, PM_ACTIONS } from "./manifest.js";
import { competency, developer, responsible } from "./settings.js";
import { HALL } from "../catalog.js";
import { availableActor } from "./organization.js";
import { standingScore } from "./reputation.js";
import { reviewPaths } from "./decision.js";

export const isEpic = entity => entity.labels?.includes("epic") || entity.related?.some(link => link.relation === "subIssue");
export const destination = job => job.action === "place" || job.action === "closeEpic" ? HALL : job.target;

export function assigneeFor(ctx, issue, assignment = "load") {
  const load = new Map();
  for (const entity of ctx.model.entities) if (entity.kind === "issue" && entity.state === "open" && entity.work?.assigneeId) {
    const id = entity.work.assigneeId;
    load.set(id, (load.get(id) ?? 0) + 1);
  }
  const busy = id => Number(assignment === "available" && (!ctx.capacity(id) || !!ctx.minds.get(id)?.task ||
    ctx.minds.get(id)?.until > ctx.now || !!ctx.meeting?.people.includes(id)));
  const paths = assignment === "apprentice" ? new Set(reviewPaths(ctx, issue)) : null;
  const priority = id => paths ? -ctx.receipts.filter(r => r.owner === id && r.paths.some(path => paths.has(path))).length :
    assignment === "reputation" ? standingScore(ctx, id, issue.domain, "delivery", .5) : 0;
  return ctx.roster().map(id => developer(ctx.config, id)).filter(person =>
    availableActor(ctx, person.id) &&
    (load.get(person.id) ?? 0) < ctx.config.wipLimit &&
    responsible(person, "engineering") && competency(person, issue.domain) != null &&
    [...ctx.books.values()].some(book => book.enabled && book.developers.some(d => d.id === person.id) &&
      book.rules.some(rule => ["code", "delegate"].includes(rule.action.id) && rule.targets.has(issue.id) &&
        (rule.action.id !== "delegate" || ctx.canDelegate && person.sessionLimit > 0))))
    .sort((a, b) => priority(b.id) - priority(a.id) || busy(a.id) - busy(b.id) ||
      (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0) || compare(a.id, b.id))[0]?.id;
}

export function planningBlocker(ctx, person, item, action) {
  if (!PM_ACTIONS.includes(action)) return responsible(person, "engineering") ? null : "No engineering responsibility";
  if (!responsible(person, "planning")) return "Requires a planning responsibility";
  const entity = ctx.model.byId.get(item.id);
  if (action === "place") return entity.work?.unplaced ? null : "Already placed";
  if (action === "assign") {
    if (entity.work?.unplaced) return "Waiting for placement";
    if (isEpic(entity)) return "Assign the child issues";
    if (entity.assignee || entity.work?.assigneeId) return "Already assigned";
    if (ctx.linked.has(item.id)) return "Already has a pull request";
    return assigneeFor(ctx, item) ? null : "No qualified developer with an implementation playbook";
  }
  if (action === "closeEpic") {
    if (!isEpic(entity)) return "Not an epic";
    // Like GitHub, parents stay open until someone closes them; closed children may already have expired.
    return entity.related?.some(link => link.relation === "subIssue" && ctx.model.byId.get(link.id)?.state === "open") ?
      "Child issues still open" : null;
  }
  const count = action === "createEpic" ? 3 : 1;
  if (!ctx.canPlan(count)) return "Town capacity reached";
  const open = [...ctx.items.values()].filter(item => item.kind === "issue").length;
  return open + count > ctx.config.planningLimit ? "Planning backlog limit reached" : null;
}
