import { checksAllowMerge } from "../actions.js";
import { ENGINES } from "../catalog.js";
import { cognitive } from "./flow.js";
import { reviewRequirements } from "./review-requirements.js";
import { developer } from "./settings.js";
import { evaluateReview, needsRepair, reviewReadiness } from "./board.js";

const isPull = entity => entity.kind === "pull";
const isOpenPull = entity => isPull(entity) && (entity.state === "open" || entity.state === "draft");

export function reviewerEligibility(ctx, item, reviewerId) {
  return evaluateReview(ctx, developer(ctx.config, reviewerId), item);
}

/**
 * Observe the review queue without collapsing distinct work states into one backlog.
 * `readyForRereview` retains the repair playbook's re-review-readiness definition, not
 * reviewer eligibility or merge readiness. Eligibility is reviewer-specific and does
 * not imply the board will dispatch that resident. This observer cannot truthfully
 * report dispatchability: the board's `decide` arbitration needs the exact participating
 * residents and live availability callback at its choice boundary. Reconstructing either
 * here would measure a counterfactual, while running arbitration here would duplicate the
 * decision round. Active work counts cognitive review phases; it is not an elapsed-time
 * or service-clock measure.
 * The legacy AI backlog predicate is retained as an adapter for its historical metric.
 */
export function measureReviewQueue(ctx, { reviewerIds = [], includeLegacyAIBacklog = false } = {}) {
  const rows = [];
  let open = 0, agentDrafts = 0, agentUnreviewed = 0, reviewRequired = 0, humanSeats = 0, readyForRereview = 0;
  const entities = ctx.model.entities ?? [...ctx.model.byId.values()];
  const reviewJobs = [...ctx.jobs.values()].filter(job => job.action === "review");
  const jobByTarget = new Map();
  for (const [key, job] of ctx.jobs) if (job.action === "review")
    jobByTarget.set(job.target ?? key.replace(/^pull:/, ""), job);
  for (const entity of entities) {
    if (!isOpenPull(entity)) continue;
    const agent = ENGINES.includes(entity.author);
    if (entity.state === "draft") {
      if (agent) agentDrafts++;
      rows.push({ id: entity.id, state: entity.state, managed: false, readyForRereview: false, reviewers: {} });
      continue;
    }

    open++;
    const item = ctx.items.get(entity.id);
    const managed = !!item?.managed;
    const requirements = managed ? reviewRequirements(item) : null;
    const readiness = managed ? reviewReadiness(item, entity) : null;
    if (managed) {
      humanSeats += requirements.outstanding;
      if (requirements.needed) reviewRequired++;
      if (readiness.ready) readyForRereview++;
    }
    if (agent && item?.managed && item.firstHumanAt == null) agentUnreviewed++;

    const reviewers = {};
    if (managed) for (const id of reviewerIds)
      reviewers[id] = reviewerEligibility(ctx, item, id);
    const job = jobByTarget.get(entity.id);
    rows.push({ id: entity.id, state: entity.state, managed, required: requirements?.required ?? null,
      approvals: requirements?.approvals ?? null, outstanding: requirements?.outstanding ?? 0,
      reviewRequired: !!requirements?.needed, readyForRereview: !!readiness?.ready,
      assigned: !!job, owner: job?.owner ?? null, active: !!job && cognitive(job), reviewers });
  }

  const result = { open, agentDrafts, agentUnreviewed, reviewRequired, humanSeats, readyForRereview,
    assignedReviewWork: reviewJobs.length, activeReviewWork: reviewJobs.filter(cognitive).length, rows };
  if (includeLegacyAIBacklog) result.legacyAIBacklog = [...ctx.items.values()].filter(item => {
    if (item.kind !== "pull" || !item.H || !reviewRequirements(item).needed || item.ci ||
        ctx.jobs.has(`pull:${item.id}`)) return false;
    const entity = ctx.model.byId.get(item.id);
    return entity.state === "open" && checksAllowMerge(entity) && !needsRepair(item, entity);
  }).length;
  return result;
}
