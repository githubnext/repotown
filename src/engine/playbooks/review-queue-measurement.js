import { checksAllowMerge } from "../actions.js";
import { ENGINES } from "../catalog.js";
import { agentJob } from "./coding.js";
import { cognitive } from "./flow.js";
import { evaluateHumanAvailability } from "./resource-claims.js";
import { reviewRequirements } from "./review-requirements.js";
import { developer } from "./settings.js";
import { evaluateReview, needsRepair, reviewReadiness } from "./board.js";

const isPull = entity => entity?.kind === "pull";
export const isOpenPull = entity => isPull(entity) && (entity.state === "open" || entity.state === "draft");
export const openPullCount = entities => (entities ?? []).filter(isOpenPull).length;

export function reviewerEligibility(ctx, item, reviewerId) {
  return evaluateReview(ctx, developer(ctx.config, reviewerId), item);
}

// A single live decision cut. Sets deduplicate repeated rules and arbitration rounds.
export function reviewDispatchCut(ctx) {
  const targets = new Map(), available = [];
  const row = id => {
    if (!targets.has(id)) {
      const item = ctx.items.get(id);
      targets.set(id, { id, head: item?.head ?? null, episode: item?.episode ?? null,
        eligible: new Set(), selected: new Set(), competing: new Set(), assigned: new Set(), rejected: new Set() });
    }
    return targets.get(id);
  };
  return {
    availability(id, blocked) { if (!blocked) available.push(id); },
    eligible(id, offer) { if (offer.action === "review") row(offer.target).eligible.add(id); },
    rejected(id, target, reason) { row(target).rejected.add(JSON.stringify([id, reason])); },
    selected(group) {
      const reviews = group.filter(bid => bid.offer.action === "review");
      for (const { person, offer } of reviews) {
        row(offer.target).selected.add(person.id);
        if (group.length > 1) row(offer.target).competing.add(person.id);
      }
    },
    assigned(id, target) { row(target).assigned.add(id); },
    result(participants) {
      return { at: ctx.now, participants: [...participants], available,
        noParticipantsAvailable: available.length === 0,
        targets: [...targets.values()].map(({ id, head, episode, eligible, selected, competing, assigned, rejected }) => ({
          id, head, episode, eligible: [...eligible].sort(), selected: [...selected].sort(),
          competing: [...competing].sort(), assigned: [...assigned].sort(),
          rejected: [...rejected].sort().map(entry => { const [reviewer, reason] = JSON.parse(entry); return { reviewer, reason }; }),
        })).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0) };
    },
  };
}

/**
 * Observe the review queue without collapsing distinct work states into one backlog.
 * `readyForRereview` retains the repair playbook's re-review-readiness definition, not
 * reviewer eligibility or merge readiness. Eligibility is reviewer-specific and does
 * not imply the board will dispatch that resident. This snapshot cannot reconstruct
 * dispatchability; the separate opt-in live decision cut records actual offers.
 * Active work counts cognitive review phases; it is not an elapsed-time
 * or service-clock measure.
 * The legacy AI backlog predicate is retained as an adapter for its historical metric.
 */
export function measureReviewQueue(ctx, { reviewerIds = [], includeLegacyAIBacklog = false } = {}) {
  const rows = [];
  let open = 0, agentDrafts = 0, agentUnreviewed = 0, reviewRequired = 0, humanSeats = 0, readyForRereview = 0;
  let reviewReadyPulls = 0, dispatchableReviews = 0;
  const eligibleReviewerSet = new Set(), availableReviewerSet = new Set();
  const entities = ctx.model.entities ?? [...ctx.model.byId.values()];
  const reviewJobs = [...ctx.jobs.values()].filter(job => job.action === "review");
  const jobByTarget = new Map();
  for (const [key, job] of ctx.jobs) if (job.action === "review")
    jobByTarget.set(job.target ?? key.replace(/^pull:/, ""), job);
  const candidateReviewerIds = reviewerIds.length ? reviewerIds : [...new Set(
    [...(ctx.books?.values() ?? [])]
      .filter(b => b.enabled && b.rules?.some(r => r.action?.id === "review"))
      .flatMap(b => b.developers.map(d => d.id)),
  )];
  for (const entity of entities) {
    if (!isOpenPull(entity)) continue;
    const agent = ENGINES.includes(entity.author);
    if (entity.state === "draft") {
      if (agent) agentDrafts++;
      rows.push({ id: entity.id, state: entity.state, managed: false, reviewReady: false, readyForRereview: false, reviewers: {} });
      continue;
    }

    open++;
    const item = ctx.items.get(entity.id);
    const managed = !!item?.managed;
    const requirements = managed ? reviewRequirements(item) : null;
    const readiness = managed ? reviewReadiness(item, entity) : null;
    const job = jobByTarget.get(entity.id);
    const reviewReady = Boolean(
      managed &&
      item.H &&
      requirements?.needed &&
      !item.ci &&
      !item.readyRun &&
      checksAllowMerge(entity) &&
      !needsRepair(item, entity),
    );
    if (managed) {
      humanSeats += requirements.outstanding;
      if (requirements.needed) reviewRequired++;
      if (readiness.ready) readyForRereview++;
      if (reviewReady) reviewReadyPulls++;
    }
    if (agent && item?.managed && item.firstHumanAt == null) agentUnreviewed++;

    const reviewers = {};
    if (managed) for (const id of reviewerIds)
      reviewers[id] = reviewerEligibility(ctx, item, id);

    if (reviewReady && !job && candidateReviewerIds.length) {
      let hasDispatchable = false;
      const reviewPay = ctx.config?.reviewCoins ?? 0;
      const payrollOk = !ctx.payroll || ctx.payroll.available >= reviewPay;
      for (const rId of candidateReviewerIds) {
        const elig = reviewers[rId] ?? reviewerEligibility(ctx, item, rId);
        if (!elig.eligible) continue;
        eligibleReviewerSet.add(rId);
        const avail = evaluateHumanAvailability(ctx, rId, { capacityOf: ctx.capacity });
        const hasOtherPersonal = [...ctx.jobs.values()].some(j => j.owner === rId && !j.parked && !agentJob(j));
        if (avail.available && !hasOtherPersonal) {
          availableReviewerSet.add(rId);
          if (payrollOk) hasDispatchable = true;
        }
      }
      if (hasDispatchable) dispatchableReviews++;
    }

    rows.push({ id: entity.id, state: entity.state, managed, required: requirements?.required ?? null,
      approvals: requirements?.approvals ?? null, outstanding: requirements?.outstanding ?? 0,
      reviewRequired: !!requirements?.needed, reviewReady, readyForRereview: !!readiness?.ready,
      assigned: !!job, owner: job?.owner ?? null, active: !!job && cognitive(job), reviewers });
  }

  const productiveReviewSeconds = ctx.humanAccounting?.totals?.byActivity?.inspection ?? ctx.stats?.reviewSeconds ?? 0;
  const completedReviews = (ctx.reviewLedger?.events?.length ?? 0) + (ctx.reviewLedger?.archived?.events ?? 0) || (ctx.stats?.reviews ?? 0);
  const result = { open, openPulls: open + agentDrafts, agentDrafts, agentUnreviewed, reviewRequired, humanSeats,
    approvalObligations: humanSeats, reviewReadyPulls, eligibleReviewers: eligibleReviewerSet.size,
    availableReviewers: availableReviewerSet.size, dispatchableReviews, readyForRereview,
    assignedReviewWork: reviewJobs.length, activeReviewWork: reviewJobs.filter(cognitive).length,
    productiveReviewSeconds, completedReviews, rows };
  if (includeLegacyAIBacklog) result.legacyAIBacklog = [...ctx.items.values()].filter(item => {
    if (item.kind !== "pull" || !item.H || !reviewRequirements(item).needed || item.ci ||
        ctx.jobs.has(`pull:${item.id}`)) return false;
    const entity = ctx.model.byId.get(item.id);
    return entity.state === "open" && checksAllowMerge(entity) && !needsRepair(item, entity);
  }).length;
  return result;
}
