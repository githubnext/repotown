import { compare, draw, expected, isMeeting, minutes, PM_ACTIONS, quantile } from "./manifest.js";
import { childGate, dispatchBlock } from "./objective.js";
import { knowledge } from "./knowledge.js";
import { rapport } from "./relationships.js";
import { preferenceFor } from "./organization.js";
import { DAY, HOUR, WEEK, STEERING, URGENCY, competency, developer, localChecks, protectedPull, sizeOf } from "./settings.js";
import { productScore } from "./product.js";
import { aiTerms } from "./ai-trust.js";
import { supervisionDemand } from "./supervision.js";
import { threshold } from "./townbyte.js";
import { known } from "./quality.js";
import { quoteDebt } from "../debt.js";
import { architectureEvidence, architectureGate } from "./architecture.js";
import { quoteReview } from "./review-quotation.js";
import { activities } from "../software/graph.js";
import { isEpic, planningBlocker } from "./planning.js";
import { agentJob, coding, inCoding, localMinutes } from "./coding.js";
import { blockingFailure, checksAllowMerge } from "../checks.js";
import { observeDecision, compareUtility, QUANTUM, reviewerScores, reviewPaths } from "./decision.js";
import { requestFor, response, sufficient, taskKey } from "./flow.js";
import { SPEC_ACTIONS, specificationBlocked, specificationBlocker, specificationFindings } from "./specification.js";
import { humanGoal, reviewRequirements, reviewerExclusion } from "./review-requirements.js";
import { projectedReview } from "./review-path.js";
import { recordReviewLifecycle } from "./review-ledger.js";
import { quoteTransitionMinutes, requiresRoute } from "./work-transition.js";

export const seat = (action, id) => `${action === "chat" ? "chat" : action === "investigate" ? "alert" :
  SPEC_ACTIONS.includes(action) ? "artifact" : ["review", "repair", "ready"].includes(action) ? "pull" : "issue"}:${id}`;
export const cooldownKey = (rule, target) => JSON.stringify([rule, target]);
export const suspended = job => !!agentJob(job) && (job.phase === "ci" || inCoding(job));
export const sessions = (ctx, id) => [...ctx.jobs.values()].filter(j => j.owner === id && agentJob(j));
export function assigned(ctx, id) {
  for (const job of ctx.jobs.values()) if (job.owner === id && !job.parked && !agentJob(job)) return job;
}
export function awaitingCI(ctx, id) {
  for (const p of ctx.items.values()) if (p.ci?.owner === id) return p.id;
}
export function attention(ctx, id) {
  let personal, service;
  for (const job of ctx.jobs.values()) {
    if (job.owner !== id || job.parked) continue;
    if (!agentJob(job)) personal = job;
    else if (!suspended(job) && (!service || job.ready < service.ready ||
      job.ready === service.ready && job.target < service.target)) service = job;
  }
  return personal?.action === "review" && ctx.reviewStudy?.noInterruption ? personal : service ?? personal;
}

export { threshold };

// Refuse the entire decision round before ranking, so a cap cannot favor the first developers.
export function overflow(ctx) {
  let count = 0;
  for (const book of ctx.books.values()) if (book.enabled) for (const rule of book.rules) {
    count += rule.candidates.size * book.developers.length;
    if (count > 32768) return "Playbook proposal limit exceeded (32768); narrow the queries";
    if (rule.error) return rule.error;
  }
  return null;
}

// Any red required check needs a new push, including an unexplained flake nobody reran.
// Switched-off features and targets of the wrong shape (epics to implement, plain issues to close as epics) are never
// claimable; never let them hide a blocker on actual work.
const DISABLED = new Set(["Clover chat disabled", "Agent sessions disabled", "Implement the child issues", "Assign the child issues", "Not an epic"]);
export function needsRepair(p, e, findings = known(p)) {
  const required = e.requiredChecks ? blockingFailure(e) : e.requireCI !== false;
  return !!p.staleContract || !!p.architecture?.stale || specificationBlocked(p.specification, required) ||
    findings.some(b => b.blocking && (b.found === "review" || required)) || blockingFailure(e) ||
    !!(!e.requiredChecks && p.failedCheck && !checksAllowMerge(e) || e.review === "changes" ||
      p.extra > 0 && reviewRequirements(p).met);
}

// This is the repair playbook's re-review predicate, not reviewer eligibility.
export function reviewReadiness(p, e, blocking = needsRepair(p, e)) {
  const reason = !(p.revision > 0) ? "No revision to re-review" :
    blocking ? "Changes requested" :
    p.ci ? "Waiting for CI" :
    !checksAllowMerge(e) ? (e.checks ? "Waiting for green checks" : "Required CI check is missing") :
    !reviewRequirements(p).needed ? "Approval requirement met" : null;
  return { ready: reason == null, reason };
}

export function pruneReceipts(ctx) {
  const { receipts } = ctx;
  let count = 0;
  while (count < receipts.length && receipts[count].at < ctx.now - WEEK) count++;
  if (count) receipts.splice(0, count);
}

export function recordVerdict(ctx, p, owner) {
  pruneReceipts(ctx);
  ctx.receipts.push({ at: ctx.now, owner, H: [p.key, p.head], paths: reviewPaths(ctx, p) });
}
const briefed = (ctx, d, p) => ctx.reports.some(r => r.key === p.key && r.head === p.head && r.to.includes(d.id) && r.expires > ctx.now);
// Use the expected cost of a reported collision, never its private duration draw.
const conflictMinutes = p => 432 * p.conflicts;

// Never read true quality or undiscovered defects here. A preview uses exactly the same facts as a claim.
export function repairFacts(ctx, d, p, busy = assigned(ctx, d.id), agents = sessions(ctx, d.id), ci = awaitingCI(ctx, d.id)) {
  const e = ctx.model.byId.get(p.id), config = ctx.config.repair;
  const findings = known(p), blocking = needsRepair(p, e, findings), pending = blocking || findings.length > 0;
  const behavioral = specificationFindings(p.specification);
  const workload = findings.reduce((sum, b) => sum + b.remainingMinutes, 0) + behavioral.length;
  const own = d.id === p.author || d.id === p.sponsor;
  const regions = busy && (busy.regions ?? ctx.items.get(busy.target)?.regions);
  const sameRepo = busy && (ctx.model.byId.get(busy.target)?.repo || ctx.model.name) === (e.repo || ctx.model.name);
  const related = !!busy && (p.id === busy.target || !!e.closes && e.closes === busy.target ||
    sameRepo && busy.domain === p.domain && !!regions?.some(r => p.regions.includes(r)));
  const focused = !!busy?.task && sufficient(ctx, busy);
  const currentCodingFlow = focused && coding(busy.action);
  const currentReviewFlow = focused && busy.action === "review";
  const familiarity = Math.max(d.familiarity, own ? 100 : briefed(ctx, d, p) ? 75 : 0);
  const active = p.repair?.activeMinutes ?? 0;
  const budgetExceeded = active >= config.budgetMinutes, iterationExceeded = p.revision >= config.iterationBudget;
  const estimateMinutes = Math.ceil(workload + conflictMinutes(p));
  const replacementMinutes = Math.ceil(p.repair?.implementationSeconds / 60) || 60 * sizeOf(e);
  const expensive = active + estimateMinutes >= config.budgetMinutes || iterationExceeded;
  const next = findings.find(b => b.blocking) ?? findings[0] ??
    (behavioral[0] && { id: `specification:${behavioral[0].id}`, remainingMinutes: 1 });
  return {
    pending, blocking, assigned: pending && own,
    codingFlow: related && currentCodingFlow, reviewFlow: related && currentReviewFlow, currentCodingFlow, currentReviewFlow,
    urgent: blocking && (p.priority === "security" || findings.some(b => b.blocking && (b.severity === 3 || b.type === "security"))),
    boundary: !busy && agents.every(suspended), related, budgetExceeded, iterationExceeded,
    escalationEligible: blocking && expensive && competency(d, p.domain) >= 80,
    agentEligible: blocking && !!ctx.canDelegate && !ci && !p.ci && agents.length < d.sessionLimit && next?.remainingMinutes > 0 &&
      draw(100, ctx.seed, p.key, next.id, "agentCoverage") < config.agentCoverage,
    readyForReview: reviewReadiness(p, e, blocking).ready,
    workload, findings: findings.length + behavioral.length, size: e.size ?? 0, observedQuality: p.repair?.observedQuality ?? null,
    iterations: p.revision, ageMinutes: Math.floor((ctx.now - (p.repair?.requestedAt ?? p.opened)) / 60),
    estimateMinutes, replacementMinutes, familiarity, expensive, nextMinutes: next?.remainingMinutes ?? (behavioral.length ? 1 : undefined),
  };
}

function repairPlan(ctx, p, facts, policy = "adaptive", interruptible) {
  if (!facts.blocking && policy !== "batched") return "Nonblocking findings deferred";
  if (policy === "senior" && facts.expensive && !facts.escalationEligible) return "Senior competency required";
  if (policy === "agent" && !facts.agentEligible) return "Not eligible for agent repair";
  const { familiarity, estimateMinutes, replacementMinutes } = facts;
  const issue = ctx.model.byId.get(ctx.model.byId.get(p.id).closes);
  return {
    policy, familiarity, estimateMinutes, replacementMinutes,
    workMinutes: policy === "batched" ? facts.workload : facts.nextMinutes,
    escalate: policy === "senior" && facts.escalationEligible,
    assisted: policy === "agent",
    abandon: policy === "rewrite" && issue?.kind === "issue" && issue.state === "open" && estimateMinutes > replacementMinutes,
    preempt: interruptible && (policy === "immediate" || policy === "adaptive" && (facts.urgent || facts.related)),
  };
}

// Evaluates the same blockers as a review claim, before board-level arbitration.
export function evaluateReview(ctx, d, p) {
  const reason = eligible(ctx, d, p, "review");
  return { eligible: reason == null, reason };
}

export function eligible(ctx, d, p, action, options = {}) {
  if (ctx.portfolioLease && !ctx.portfolioLease.permits(d.id, action)) return "Outside portfolio assignment";
  const e = ctx.model.byId.get(p.id);
  if (!e || e.kind !== "hall" && e.state !== "open" && e.state !== "draft") return "No longer open";
  if (action === "chat") return ctx.canChat ? null : "Clover chat disabled";
  const planning = planningBlocker(ctx, d, p, action);
  if (planning || PM_ACTIONS.includes(action)) return planning;
  // Generated skills always qualify; draw the actual skill only when its value matters.
  if (d.skills && d.skills[p.domain] == null) return `Not qualified for ${p.domain}`;
  if (SPEC_ACTIONS.includes(action)) {
    if (p.kind === "issue" && ctx.linked.has(p.id)) return "Continue specification work on the pull request";
    return specificationBlocker(p.workingSpecification ?? p.specification, action, d.id);
  }
  if (action === "ready") {
    if (e.state !== "draft") return "Not a draft";
    return ctx.editing(p.id) ? "Draft still being edited" : null;
  }
  if (e.state === "draft" && action !== "investigate") return "Draft not ready for review";
  if (action === "investigate") {
    if (e.checks !== "failure" || !p.alert) return "Checks not failing";
    if (ctx.config.recovery && ctx.jobs.has(seat("repair", p.id))) return "Repair underway";
    return p.alert.outcome ? `${p.alert.outcome} - checks still failing` : null;
  }
  if (action === "code" || action === "delegate") {
    if (ctx.discussion?.target === p.id && ctx.discussion.config.requireDecision &&
        !["accepted", "implementing"].includes(ctx.discussion.state)) return "Awaiting organizational decision";
    if (e.work?.unplaced) return "Waiting for placement";
    if (!ctx.canSubmit()) return "Town capacity reached";
    if (isEpic(e)) return "Implement the child issues";
    if (e.work?.assigneeId ? e.work.assigneeId !== d.id :
      e.assignee && e.assignee !== ctx.model.byId.get(d.id)?.avatar) return "Already assigned";
    if (ctx.linked.has(p.id)) return "Already has a pull request";
    if (action === "delegate" && !ctx.canDelegate) return "Agent sessions disabled";
    return specificationBlocker(p.workingSpecification ?? p.specification, action, d.id, options.development);
  }
  if ((p.ci || p.readyRun) && (action === "repair" || !checksAllowMerge(e))) return "Waiting for CI";
  if (p.architecture && !p.architecture.stale) {
    const gate = architectureGate(ctx, p);
    if (gate && (action !== "repair" || p.architecture.check?.head === p.head && !known(p).length)) return gate;
  }
  if (ctx.objective && action === "review" && !childGate(ctx, p)) return "Waiting for validated contract";
  const findings = known(p), blocked = needsRepair(p, e, findings);
  if (action === "repair") {
    if (ctx.config.recovery && ctx.jobs.has(seat("investigate", p.id))) return "Investigation underway";
    if (p.workingSpecification?.dirty) return "Commit & push local artifact edits before repairing";
    if (!blocked && !findings.length && !specificationFindings(p.specification).length) return "No findings to repair";
    const artifact = options.artifact ?? "code";
    const behaviorFindings = specificationFindings(p.specification);
    if (artifact !== "code" || behaviorFindings.length && !findings.length && !p.failedCheck) {
      if (!behaviorFindings.some(f => f.artifact === artifact)) return `No observed ${artifact} findings`;
    }
    return ctx.integration && !protectedPull(ctx.model, e) ? "Repairs require the home repository's default branch" : null;
  }
  if (blocked) return "Changes requested";
  if (!checksAllowMerge(e)) return e.checks ? "Waiting for green checks" : "Required CI check is missing";
  const exclusion = reviewerExclusion(p, d.id);
  if (exclusion) return exclusion;
  const head = projectedReview(ctx, p, e);
  if (reviewRequirements(head).met) return "Approval requirement met";
  if (head.offerAt != null && (ctx.now < head.offerAt || head.botState === "pending")) return "Waiting for first review offer";
  if (ctx.model.byId.get(p.author)?.kind === "person" && developer(ctx.config, p.author).team !== d.team &&
      !briefed(ctx, d, p))
    return "Waiting for a team briefing";
  return null;
}

function price(ctx, d, binding, rule, p, preference, plan, forecast) {
  const action = rule.action.id, { config } = ctx;
  const review = action === "review", triage = action === "investigate", agent = agentJob({ action, assisted: plan?.assisted });
  const e = ctx.model.byId.get(p.id);
  const group = seat(action, p.id);
  const epoch = triage ? p.alert.episode : p.episode;
  const key = [ctx.seed, d.id, group, epoch, triage ? "" : p.head, e.repo || ctx.model.name];
  const pay = review ? config.reviewCoins + (ctx.now - p.opened >= config.bonusAfterHours * HOUR ? config.bonusCoins : 0) :
    action === "repair" && !plan.abandon ? config.repairCoins : action === "code" ? config.codeCoins : 0;
  const model = rule.model;
  const design = rule.action.architecture;
  const architecture = forecast ?? (ctx.architecture && ["code", "delegate", "review"].includes(action) &&
    architectureEvidence(ctx, p, d, action, design));
  const reviewQuote = review && quoteReview(ctx, p, e, model, architecture);
  const size = review ? reviewQuote.size : 1;
  const delay = expected(minutes(model, "startDelay"));
  const work = review ? reviewQuote.expectedMinutes100 : expected(minutes(model, "work"));
  const steering = STEERING[d.proficiency];
  const checks = agent ? "test" : coding(action) ? preference : null;
  const overhead = triage ? 0 : config.setupMinutes + (coding(action) ? localMinutes(checks) : 0) +
    (checks === "test" ? 0 : config.manualMinutes);
  const strategy = (action === "delegate" || action === "code") && ctx.model.debt ?
    rule.action.strategy ?? e.work?.strategy ?? ctx.model.debt.config.strategy : null;
  const estimate = strategy && quoteDebt(ctx.model.debt, e, p.regions, Math.round(work / 100), { strategy, skill: competency(d, p.domain) });
  const exploration = design?.activities?.reduce((n, step) => n + activities[step], 0) ?? 0;
  const architectureMinutes = architecture && !review ? exploration + (design?.adapt === "none" ? 0 : architecture.minutes) : 0;
  const effort = plan?.workMinutes > 0 ? Math.round(plan.workMinutes * 100) : work;
  const conflict = review || plan ? conflictMinutes(p) : 0;
  const transfer = plan?.escalate ? config.repair.transferMinutes : 0;
  const job = { owner: d.id, action, target: p.id, ...plan };
  const quote = cause => quoteTransitionMinutes(ctx, job, cause);
  const expectedMinutes100 = Math.max(1, delay + architectureMinutes * 100 + (agent ?
    100 * (quote("brief") + steering.brief + quote("verify") + steering.verify) +
      (plan?.assisted ? 0 : (quote("response") + steering.answering) * steering.clarify) :
    Math.round(100 * (quote("assignment") + overhead + (estimate?.extra ?? 0) + conflict + transfer)) + effort));
  const author = review && p.author ? developer(config, p.author) : null;
  // Authors and sponsors usually address feedback on their own pull requests.
  const owns = action === "repair" && (d.id === p.author || d.id === p.sponsor);
  const experience = ctx.org && (review || coding(action)) ? Math.round(6 * knowledge(ctx, d.id, p)) : 0;
  const stewardship = preferenceFor(ctx, d, p, rule.stewardship?.prefer);
  const product = productScore(ctx, e);
  const parts = {
    ...(architecture && { architecture: Math.min(10, Math.floor((design?.horizon ?? 0) *
      (architecture.approach === "repay" ? architecture.principal : 0) / 60)) -
      Math.min(10, Math.floor(architecture.predicted.length * d.riskAversion / 2)) }),
    ...(product && { product }),
    ...(stewardship && { stewardship }),
    ...(experience && { experience }),
    base: binding.priority ?? rule.targets.get(p.id),
    preference: quantile(model.preferenceOffset, draw(100, ...key, "preference")),
    affinity: d.affinity[p.domain] ?? 0,
    relationship: owns ? 4 : rapport(ctx, d.id, p.identity?.engine ?? author?.id, p.domain,
      !author ? 0 : d.buddies.includes(author.id) ? 4 : d.team && author.team === d.team ? 2 : 0,
      "resident", p.identity?.engine ? "agent" : "resident"),
    urgency: triage ? 0 : URGENCY[p.priority],
    // Keep a zero penalty identical before and after JSON transport.
    risk: review ? 0 - d.riskAversion * (size - 1 + (p.conflicts ? 2 : 0)) : 0,
    switching: plan?.preempt || agent && assigned(ctx, d.id) ? -d.switchCost : 0,
    ...(review && e.reviewers?.includes(ctx.model.byId.get(d.id)?.avatar) && { requested: 5 }),
    ...(strategy === "refactor" && { maintenance: Math.max(-5, Math.min(10, Math.round(e.debtMetrics.benefit / 10))) }),
  };
  const numerator = Object.values(parts).reduce((sum, n) => sum + n, 0) * expectedMinutes100 + 60000 * pay;
  return { owner: d.id, action, strategy, localChecks: checks, target: p.id, rule: rule.id, seat: group, pay, parts, expectedMinutes100, numerator,
    ...(architecture && { architecture, ...(design && { design }) }),
    ...(reviewQuote && { reviewQuote }),
    ...(reviewQuote && reviewQuote.overrideMinutes != null && { verificationMinutes: reviewQuote.overrideMinutes }),
    ...(rule.stewardship && { stewardship: rule.stewardship }),
    ...plan,
    focus: rule.action.focus, assignment: rule.action.assignment, request: null,
    ...(rule.action.development && { development: rule.action.development }),
    ...(rule.action.artifact && { artifact: rule.action.artifact }),
    ...(rule.action.reviewRoute && { reviewRoute: rule.action.reviewRoute }),
    ...(rule.action.draft && { draft: true }),
    ...(action === "chat" && { template: rule.action.template }),
    when: rule.when && { ...rule.when, counts: rule.counts.map(set => set.size) },
    score: numerator / expectedMinutes100, opened: triage ? p.alert.since : p.opened, key, model, size };
}

function delegationOffers(ctx, person, item, offer) {
  const config = ctx.config.aiTrust, resident = ctx.ai.people.get(person.id);
  if (!resident || config.model === "M0") return [offer];
  const route = offer.reviewRoute ?? ctx.config.agentReviewRoute;
  const minimum = humanGoal(ctx.config.requiredReviewers, route);
  const options = [minimum];
  if (config.additionalReview) {
    const reviewers = ctx.roster().filter(id => id !== person.id && competency(developer(ctx.config, id), item.domain) != null &&
      [...ctx.books.values()].some(b => b.enabled && b.developers.some(d => d.id === id) && b.rules.some(r => r.action.id === "review")));
    for (let n = minimum + 1; n <= Math.min(2, reviewers.length); n++) options.push(n);
  }
  return options.map(reviews => {
    const developerSettings = ctx.config.developerModel ? developer(ctx.config, person.id) : null;
    const personalConfidence = developerSettings
      ? ctx.org?.actors.get(person.id)?.developerProfile?.beliefs?.personalConfidence
      : undefined;
    const supervisionLoad = developerSettings ? supervisionDemand(ctx, person.id).supervisionLoad : undefined;
    const terms = aiTerms(resident, config, item.domain, ctx.now, person.riskAversion, reviews, offer.draft,
      item.priority === "security", personalConfidence, supervisionLoad);
    const bonus = Object.values(terms).reduce((n, x) => n + x, 0);
    return { ...offer, parts: { ...offer.parts, ...terms }, score: offer.score + bonus,
      numerator: offer.numerator + bonus * offer.expectedMinutes100, reviews,
      ...(reviews > minimum && { requiredReviewers: reviews, reviewRoute: route === "bot" || route === "mixed" ? "mixed" : "human" }) };
  });
}

function order(a, b) {
  return compareUtility(a, b, a.adjustment, b.adjustment) ||
    a.opened - b.opened || compare(a.seat, b.seat) || compare(a.rule, b.rule);
}
export function describe({ action, target, rule, owner, pay, parts, score, expectedMinutes100, when, reviewRoute, reviews, arbitration, draft, architecture,
  policy, preempt, assisted, escalate, abandon, familiarity, estimateMinutes, replacementMinutes, development, artifact }) {
  return { action, target, rule, owner, pay, ...(when && { when }),
    ...(architecture && { architecture }),
    ...(reviewRoute && { reviewRoute }), ...(arbitration && { arbitration }),
    ...(reviews != null && { reviews }),
    ...(policy && { policy, preempt, assisted, escalate, abandon, familiarity, estimateMinutes, replacementMinutes }),
    ...(draft && { draft }),
    ...(development && { development }), ...(artifact && { artifact }),
    parts: { ...parts, rewardRate: 60000 * pay / expectedMinutes100 },
    score, expectedMinutes: expectedMinutes100 / 100 };
}

export const chatRef = e => e.ref || (e.id.startsWith("#") ? e.id : `#${e.id}`);
const claimText = {
  investigate: "investigate PR", review: "review PR", repair: "repair PR",
  code: "work on issue", delegate: "delegate issue", assign: "assign issue", place: "place issue", closeEpic: "close epic",
  specify: "specify", clarify: "clarify", reviewSpec: "review the specification for", writeTests: "write tests for",
  checkBehavior: "check behavior on", explore: "explore", commitPush: "commit & push",
  stabilizeTests: "stabilize tests on",
};

function prepareBroadcast(ctx, person, pick) {
  const item = ctx.model.byId.get(pick.target);
  // A nonempty item.repo identifies work belonging to another repository.
  if (!ctx.canChat || item.repo || item.kind === "hall") return;
  pick.announcement = pick.action === "ready" ? `I'll mark PR ${chatRef(item)} ready for review.` : `I'll ${claimText[pick.action]} ${chatRef(item)}.`;
  const local = requiresRoute({ config: ctx.config }, pick);
  const from = local && ctx.actor(person.id);
  const chance = Math.min(99, person.communicationPercent);
  const to = ctx.roster().filter(id => {
    if (id === person.id) return false;
    if (from) {
      const { x, z } = ctx.actor(id);
      if (Math.hypot(x - from.x, z - from.z) > ctx.config.claimRadius) return false;
    }
    return draw(100, ...pick.key, "claim", ctx.now, id) < chance;
  });
  if (to.length) pick.broadcast = { to, expires: ctx.now + 60 * ctx.config.claimTtlMinutes };
}

// A delivery belongs to the accepted job, so release also invalidates every copy.
export function rememberedClaims(ctx, id, jobs = ctx.jobs) {
  const claims = [];
  for (const { owner, target, action, broadcast } of jobs.values()) {
    if (broadcast?.expires > ctx.now && broadcast.to.includes(id))
      claims.push({ owner, target, action, expires: broadcast.expires });
  }
  return claims;
}

function compareBids({ offer: a }, { offer: b }) {
  if (a.action === "review" && b.action === "review") {
    const difference = b.arbitration.score - a.arbitration.score || compareUtility(a, b);
    if (difference) return difference;
  }
  return compare(a.owner, b.owner) || compare(a.rule, b.rule);
}

function arbitrate(pending, grade, blocker, reserve, reviewCut) {
  // A cursor advances only on rejection. If a winner cannot reserve, the other
  // bidders can still try the same seat (e.g. after a local announcement).
  while (pending.length) {
    const groups = new Map();
    for (const bid of pending) {
      const offer = bid.offer = bid.offers[bid.next];
      if (offer.action === "review") offer.arbitration ??= grade(bid.person, offer.target);
      if (!groups.has(offer.seat)) groups.set(offer.seat, []);
      groups.get(offer.seat).push(bid);
    }
    const winners = [...groups.values()].map(group => group.sort(compareBids))
      .sort(([a], [b]) => compare(a.person.id, b.person.id));
    if (reviewCut) for (const group of winners) reviewCut.selected(group);
    for (const [winner, second] of winners) {
      const { choice, person, offer } = winner;
      if (blocker(person, offer)) continue;
      reserve(person, offer);
      if (offer.arbitration) {
        const other = second?.offer;
        offer.arbitration.runnerUp = other ? { owner: other.owner, rule: other.rule, utility: other.score, ...other.arbitration } : null;
      }
      choice.pick = offer;
      choice.reason = null;
    }
    pending = pending.filter(bid => {
      const { person, choice, offers } = bid;
      while (!choice.pick && bid.next < offers.length) {
        const offer = offers[bid.next], reason = blocker(person, offer);
        if (!reason) return true;
        bid.reject(offer, reason, offer.target, reason === "Not enough payroll" ? 3 : 0);
        bid.next++;
      }
      if (bid.next) {
        const rejected = new Set(offers.slice(0, bid.next));
        choice.todo = choice.todo.filter(offer => !rejected.has(offer));
      }
      return false;
    });
  }
}

function ruleScope(ctx, rule, cognition) {
  const impact = ctx.architecture && [...rule.inputs].some(input => input.startsWith("event_impact_"));
  const personal = impact || cognition && [...rule.inputs].some(input => input.startsWith("event_npc_") || input === "event_issue_impact");
  return { impact, personal, pool: personal ? rule.candidates : rule.targets };
}

function personalOffer(ctx, rule, p, person, impact, assessments) {
  const forecast = impact ? architectureEvidence(ctx, p, person, rule.action.id, rule.action.architecture) : null;
  let inputs = [];
  try {
    const priority = rule.actorPriority(p.id, assessments, reads => { inputs = reads; }, forecast);
    return { priority, inputs, forecast };
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return { error: `TownByte: ${error.message}` };
  }
}

// A query match alone must not enroll (and potentially merge) a pull.
export function targetsHead(ctx, book, rule, p) {
  const { pool, personal, impact } = ruleScope(ctx, rule, ctx.advisor);
  if (!pool.has(p.id) || threshold(rule)) return false;
  return !personal || book.developers.some(({ id }) =>
    personalOffer(ctx, rule, p, developer(ctx.config, id), impact, ctx.advisor?.read(id, p.id)).priority != null);
}

export function qualifiedStaff(ctx, item, action, cognition) {
  const staff = new Set();
  for (const book of ctx.books.values()) if (book.enabled && book.rules.some(rule =>
    rule.action.id === action && ruleScope(ctx, rule, cognition).pool.has(item.id))) {
    for (const d of book.developers) staff.add(d.id);
  }
  return ctx.roster().filter(id => staff.has(id) && competency(developer(ctx.config, id), item.domain) != null &&
    (action !== "review" || !reviewerExclusion(item, id)));
}

// No reservation or sampling side effects. Preview and commit arbitrate over the same cut of the board.
export function decide(ctx, ids, canAct, { onlyTarget = null, onlyAction = null, claimsOnly = false, recordLifecycle = false, study = null, cognition = null, skills = null, reviewCut = null } = {}) {
  const occupied = new Map(ctx.jobs);
  const targets = new Map(), pending = [], announced = new Map();
  const policy = ctx.config.reviewerPolicy ?? "board";
  let available = ctx.payroll.available;
  let scores;
  const grade = (person, target) => (scores ??= reviewerScores(ctx, policy))(person, target);
  function blocker(person, offer) {
    if (ctx.objective && ["code", "delegate"].includes(offer.action)) {
      const blocked = dispatchBlock(ctx, offer.target, person, occupied);
      if (blocked) return blocked;
    }
    const heard = announced.get(person.id)?.get(offer.target);
    if (heard) return `Claimed by ${heard}`;
    if (occupied.has(offer.seat)) return "Work slot occupied";
    const item = ctx.items.get(offer.target);
    const other = SPEC_ACTIONS.includes(offer.action) ? `${item.kind === "pull" ? "pull" : "issue"}:${offer.target}` : `artifact:${offer.target}`;
    if (occupied.has(other)) return "Work slot occupied";
    if (offer.pay > available) return "Not enough payroll";
    return null;
  }
  function reserve(person, offer) {
    if (!offer.abandon) prepareBroadcast(ctx, person, offer);
    if (policy !== "board" && offer.broadcast) for (const id of offer.broadcast.to) {
      if (!announced.has(id)) announced.set(id, new Map());
      announced.get(id).set(offer.target, person.id);
    }
    occupied.set(offer.seat, offer);
    available -= offer.pay;
  }
  const choices = ids.map(id => {
    const person = developer(ctx.config, id), candidates = [];
    const choice = { id, todo: [], pick: null, reasons: [], rejectedCount: 0, reason: null, deferred: null };
    const agents = sessions(ctx, id), busy = assigned(ctx, id), count = agents.length;
    const blocked = canAct(person) || (agents.some(job => !suspended(job)) ? "Steering an agent" : null);
    const trace = recordLifecycle && !ctx.preview && count === 1 && ctx.implementationStudy?.sessionDecision;
    const rejected = trace && new Map();
    function observeSession(pick = null) {
      if (!trace) return;
      const tasks = [];
      for (const e of ctx.model.entities) {
        if (e.kind !== "issue" || e.state !== "open" || e.work?.assigneeId !== id ||
            ctx.linked.has(e.id) || occupied.has(seat("delegate", e.id))) continue;
        tasks.push({ target: e.id, reason: blocked || rejected.get(e.id) ||
          (candidates.some(c => c.target === e.id && c.action === "delegate") ? null : "No matching offer") });
      }
      trace({ at: ctx.now, owner: id, active: agents[0].target, phase: agents[0].phase,
        limit: person.sessionLimit, tasks, pick: pick && { action: pick.action, target: pick.target } });
    }
    reviewCut?.availability(id, blocked);
    const parked = [...ctx.jobs.values()].some(j => j.owner === id && j.parked);
    const transitioning = busy && (busy.returning || busy.coordinationLeft || busy.waitingLeft);
    const interruptible = (busy?.action === "code" || busy?.action === "review") && !transitioning &&
      busy.phase !== "traveling" && !blocked && !parked;
    const actionable = offer => !busy || agentJob(offer) || offer.request;
    // Only diagnostics need the losing offers of a resident who cannot claim anything.
    const canSwitch = busy && coding(busy.action) && inCoding(busy) && !parked && !transitioning && ctx.minds.get(id)?.task === busy.task;
    if (claimsOnly && (blocked || busy && !canSwitch && !interruptible && (!ctx.canDelegate || count >= person.sessionLimit))) {
      observeSession();
      return { ...choice, reason: blocked || "Busy" };
    }
    const deferred = new Map();
    const ci = awaitingCI(ctx, id) ?? null;
    const load = count + Number(!!busy) + Number(!!ci) + Number(parked);
    const heard = new Map(rememberedClaims(ctx, id, occupied).map(c => [c.target, c.owner]));
    const preference = localChecks(ctx.config, person);
    const ai = ctx.config.aiTrust;
    if (ai && claimsOnly && !blocked) choice.comparison = [];
    let waitPriority = -1;
    const observations = new Map();
    function reject(rule, reason, target = null, priority = 0) {
      if (rejected && target && (rule.action?.id ?? rule.action) === "delegate") rejected.set(target, reason);
      if (reviewCut && target != null && (rule.action?.id ?? rule.action) === "review")
        reviewCut.rejected(id, target, reason);
      // Keep the most actionable blocker even when the diagnostic sample fills up.
      if (priority > waitPriority) {
        choice.reason = reason;
        waitPriority = priority;
      }
      if (++choice.rejectedCount > 24) return;
      const sample = { rule: rule.id ?? rule.rule, target, reason };
      if (ctx.config.explain && rule.when) {
        const { metric, abovePercent } = rule.when;
        const [numerator, denominator] = rule.when.counts ?? rule.counts.map(set => set.size);
        sample.gate = { metric, numerator, denominator, abovePercent, reason };
      }
      choice.reasons.push(sample);
    }
    for (const book of ctx.books.values()) {
      const binding = book.enabled && book.developers.find(d => d.id === id);
      if (!binding) continue;
      for (const rule of book.rules) {
        const action = rule.action.id;
        if (onlyAction && action !== onlyAction) continue;
        // A busy developer can start a session or interrupt for a review or repair.
        // Don't price the entire issue backlog on every focus transition.
        if (claimsOnly && busy) {
          const session = action === "delegate" || rule.action.policy === "agent";
          const interrupt = action === "repair" && interruptible &&
            (!rule.action.policy || rule.action.policy === "adaptive" || rule.action.policy === "immediate");
          if (!interrupt && !(canSwitch && action === "review") && !(session && ctx.canDelegate && count < person.sessionLimit)) continue;
        }
        if (isMeeting(action)) {
          reject(rule, `Scheduled ${rule.action.meeting.mandatory !== false ? "mandatory" : "optional"} ${rule.action.id}`);
          continue;
        }
        const { impact, personal, pool } = ruleScope(ctx, rule, cognition);
        if (onlyTarget && !pool.has(onlyTarget)) continue;
        const gate = threshold(rule);
        if (gate || !pool.size) { reject(rule, gate ?? "No matching work"); continue; }
        // Incremental insertions need not have the same order as a rebuild from a save.
        if (!targets.has(rule)) targets.set(rule, onlyTarget == null ? [...pool.keys()].sort() : [onlyTarget]);
        for (const target of targets.get(rule)) {
          const p = ctx.items.get(target);
          if (!p) continue;
          // Neighbors avoid the entire target. Even a missed broadcast cannot double-book a seat.
          const owner = occupied.get(seat(action, target))?.owner;
          const claimant = heard.get(target) ?? (owner === id || p.kind === "hall" ? owner : null);
          const artifactWork = SPEC_ACTIONS.includes(action);
          const otherSeat = artifactWork ? (p.kind === "pull" ? "pull" : "issue") + `:${target}` : `artifact:${target}`;
          const baseEligibleReason = eligible(ctx, person, p, action, rule.action);
          if (!baseEligibleReason && action === "review" && recordLifecycle && !ctx.preview && ctx.reviewLedger)
            recordReviewLifecycle(ctx.reviewLedger, ctx, p, "eligibleCandidate");
          let reason = claimant ? `Claimed by ${claimant}` : owner || occupied.has(otherSeat) ? "Work slot occupied" : baseEligibleReason;
          if (!reason && ctx.objective && (action === "delegate" || action === "code"))
            reason = dispatchBlock(ctx, target, person, occupied);
          if (!reason && ci && (action === "code" || action === "repair")) {
            reject(rule, `Waiting for CI on ${ci}`, target, 1);
            continue;
          }
          if (!reason && ctx.cooldowns.size && ctx.cooldowns.get(cooldownKey(rule.id, target)) > ctx.now) reason = "Cooling down";
          if (!reason && (action === "delegate" || rule.action.policy === "agent") && count >= person.sessionLimit) reason = "Session limit reached";
          if (!reason && load >= ctx.config.wipLimit) reason = "Work in progress limit reached";
          if (!reason && ai && action === "delegate") {
            if (!ai.domains.includes(p.domain)) reason = "Agent not permitted in this domain";
            else if (ai.draftOnly && !rule.action.draft) reason = "Agent must submit a draft";
          }
          if (!reason && ai && action === "code" && ai.domains.includes(p.domain) &&
              ctx.now - ctx.observingSince < ai.mandatoryDays * DAY) reason = "Delegation required by policy";
          let plan;
          if (!reason && (action === "repair" || rule.repair)) {
            if (!observations.has(p)) observations.set(p, repairFacts(ctx, person, p, busy, agents, ci));
            const facts = observations.get(p);
            if (rule.repair) reason = rule.checkRepair(facts);
            if (!reason && action === "repair") {
              plan = repairPlan(ctx, p, facts, rule.action.policy, interruptible);
              if (typeof plan === "string") reason = plan;
            }
          }
          if (reason) { reject(rule, reason, target, DISABLED.has(reason) ? -0.5 : 0); continue; }
          const assessments = cognition?.read(id, target);
          let inputs = [], terms = binding, forecast = null;
          if (personal) {
            const result = personalOffer(ctx, rule, p, person, impact, assessments);
            if (result.error) { reject(rule, result.error, target, 3); continue; }
            if (result.priority == null) { reject(rule, "TownByte declined", target); continue; }
            ({ inputs, forecast } = result);
            terms = { ...binding, priority: binding.priority ?? result.priority };
          }
          let offer = price(ctx, person, terms, rule, p, preference, plan, forecast);
          if (ai && action === "delegate") {
            const alternatives = delegationOffers(ctx, person, p, offer).sort(order);
            choice.comparison?.push(...alternatives);
            offer = alternatives[0];
          } else if (ai && action === "code" && !busy && offer.pay <= available) choice.comparison?.push(offer);
          if (offer.pay > available) reject(rule, "Not enough payroll", target, 3);
          else if (offer.numerator < person.minimumScore * offer.expectedMinutes100) reject(rule, "Below willingness threshold", target, 2);
          else if (busy?.action === "review" && ctx.reviewStudy?.noInterruption && (offer.preempt || agentJob(offer))) {
            if (recordLifecycle && !ctx.preview) ctx.reviewStudy.exposure?.("noInterruption");
            reject(rule, "Review protected from interruption", target);
          } else {
            if (action === "review" && recordLifecycle && !ctx.preview && ctx.reviewLedger)
              recordReviewLifecycle(ctx.reviewLedger, ctx, p, "offer");
            if (offer.preempt) {
              const facts = observations.get(p);
              offer.request = requestFor(ctx, id, "assignment", "repair", target, facts.urgent ? "urgent" : "routine",
                Math.round(offer.expectedMinutes100 * .6));
              if (facts.related) offer.request.relationship = "related";
              offer.request.created = p.repair.requestedAt ?? p.opened;
            } else if (action === "review" && (!busy || canSwitch)) {
              const request = requestFor(ctx, id, "review", action, target, p.priority === "security" ? "urgent" : "routine",
                Math.round(offer.expectedMinutes100 * .6));
              request.created = p.opened;
              const decision = response(ctx, offer.focus, request, taskKey(p, action));
              if (decision === "defer") {
                deferred.set(target, request);
                reject(rule, "Review deferred by focus policy", target, 2);
                continue;
              }
              offer.request = request;
            }
            if (personal) {
              offer.decisions = [...new Set(inputs.map(input => assessments[input.decisionId]).filter(Boolean))];
            } else if (cognition) {
              const { score, decisions } = cognition.preference(action, assessments, offer);
              offer.decisions = decisions;
              if (score) {
                offer.adjustment = score * QUANTUM;
                offer.score += score;
                offer.parts.cognition = score;
              }
            }
            candidates.push({ ...offer, cooldown: rule.cooldownMinutes });
          }
        }
      }
    }
    let forced;
    if ((study || skills) && claimsOnly) {
      const offers = candidates.filter(actionable).sort(order);
      if (offers.length) {
        const observation = observeDecision(ctx, person, offers, available, count, occupied.size, !!skills || study?.skillSignals);
        const proposal = skills?.rank(observation);
        const { applied, intervention } = study ? study(observation, proposal) :
          proposal ?? { applied: offers.map(o => o.adjustment ?? 0) };
        if (applied.length !== offers.length || applied.some(n => !Number.isInteger(n) || Math.abs(n) > 8 * QUANTUM))
          throw new Error("Invalid policy adjustments");
        for (const [i, offer] of offers.entries()) {
          if (proposal) offer.skill = { proposal, index: i };
          const residual = (applied[i] - (offer.adjustment ?? 0)) / QUANTUM;
          if (!residual) continue;
          Object.assign(offer, { adjustment: applied[i], score: offer.score + residual });
          Object.assign(offer.parts, { residual });
        }
        // A randomized logging arm or a one-decision counterfactual, never a model output.
        if (intervention != null) {
          if (policy !== "board") throw new Error("Study interventions require the board reviewer policy");
          if (!Number.isInteger(intervention) || !offers[intervention]) throw new Error("Ineligible study intervention");
          forced = offers[intervention];
        }
      }
    }
    const unique = new Map();
    for (const offer of candidates) {
      const prior = unique.get(offer.seat);
      if (!prior) { unique.set(offer.seat, offer); continue; }
      // Never let a deferred same-seat offer hide an actionable interruption or session.
      const wins = forced && (offer === forced || prior === forced) ? offer === forced :
        !!actionable(offer) !== !!actionable(prior) ? actionable(offer) : order(offer, prior) < 0;
      if (wins) unique.set(offer.seat, offer);
      reject(wins ? prior : offer, `Outranked by ${wins ? offer.rule : prior.rule}`, offer.target);
    }
    const todo = [...unique.values()].sort(order);
    if (reviewCut && !blocked) for (const offer of todo) if (actionable(offer)) reviewCut.eligible(id, offer);
    const requests = !blocked && (!busy || canSwitch) ? [...deferred.values()].sort((a, b) => a.created - b.created) : null;
    const pick = forced ?? (!blocked && policy === "board" ? todo.find(actionable) : null);
    observeSession(pick);
    Object.assign(choice, { todo, pick, deferred: requests,
      reason: pick ? null : blocked || (busy && todo.length ? "Busy" : choice.reason ?? "No matching work") });
    if (pick) {
      reviewCut?.selected([{ person, offer: pick }]);
      if (pick.action === "review" && policy !== "board") pick.arbitration = { ...grade(person, pick.target), runnerUp: null };
      reserve(person, pick);
    } else if (!blocked && policy !== "board") {
      const offers = todo.filter(actionable);
      if (offers.length) pending.push({ person, choice, offers, reject, next: 0 });
    }
    return choice;
  });
  if (pending.length) {
    arbitrate(pending, grade, blocker, reserve, reviewCut);
    for (const choice of choices) if (choice.deferred)
      choice.deferred = choice.deferred.filter(r => !occupied.has(seat("review", r.target)));
  }
  return choices;
}

export function reviewEligibility(ctx, target, canAct, cognition = null) {
  const item = ctx?.items.get(target);
  if (!item || item.kind !== "pull") return null;
  const assigned = new Set(), reviewRules = new Set();
  for (const book of ctx.books.values()) if (book.enabled) {
    for (const rule of book.rules) if (rule.action.id === "review" &&
        (rule.targets.has(target) || rule.candidates.has(target))) {
      reviewRules.add(rule.id);
      for (const person of book.developers) assigned.add(person.id);
    }
  }
  const halted = ctx.error ?? null;
  const reviewers = [...assigned].sort().map(id => {
    if (halted) return { id, offerAvailable: false, reason: halted, blockers: [] };
    const [choice] = decide(ctx, [id], canAct, { onlyTarget: target, onlyAction: "review", cognition });
    const blockers = choice?.reasons.filter(row => reviewRules.has(row.rule))
      .map(({ rule, reason }) => ({ rule, reason })) ?? [];
    return {
      id,
      offerAvailable: !!choice?.pick,
      ...(choice?.reason && { reason: choice.reason }),
      blockers,
      ...(choice?.rejectedCount > (choice?.reasons.length ?? 0) && { blockersTruncated: true }),
    };
  });
  return { halted, reviewers };
}
