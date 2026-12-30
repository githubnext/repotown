import { ENGINES } from "../catalog.js";
import { fail } from "../util.js";
import { compare, draw, sample } from "./manifest.js";
import { HOUR } from "./settings.js";
import { H, same } from "./runners.js";
import { humanGoal, isContributor } from "./review-requirements.js";

export const byHead = (p, q) => compare(p.key, q.key) || compare(p.head, q.head);
export const goal = p => humanGoal(p.required, p.route);
export const currentReviewPath = p => !!p.H && same(p.H, H(p));

function path(ctx, p, e) {
  if (ctx.history) return { route: "human", offerAt: null, bot: false };
  const plan = p.initial && !p.revision && e.work?.responsePlan;
  const route = e.work?.reviewRoute ?? (plan ? (plan.first === "bot" ? "mixed" : "human") :
    ENGINES.includes(e.author) ? ctx.config.agentReviewRoute : "human");
  const offerAt = plan ? p.opened + plan.seconds : null;
  return { route, offerAt, bot: route === "mixed" || route === "bot" };
}

function initialRoute(ctx, p, e) {
  const { route, offerAt, bot } = path(ctx, p, e);
  return { route, offerAt, humanGoal: humanGoal(p.required, route), botState: bot ? "pending" : "off" };
}

// An inspection may precede the first check batch. Do not enroll or start the bot clock.
export function projectedReview(ctx, p, e) {
  return p.H || p.humanGoal != null ? p : { ...p, ...initialRoute(ctx, p, e) };
}

export function enroll(ctx, p, e) {
  if (currentReviewPath(p)) return;
  const { route, offerAt, humanGoal, botState } = initialRoute(ctx, p, e);
  Object.assign(p, { H: H(p), route, offerAt, enrolledAt: ctx.now, firstHumanAt: null, firstBotAt: null,
    botState, botDue: botState === "pending" ? offerAt ?? ctx.now + ctx.config.botDelayMinutes * 60 : null, humanGoal });
}

export function validateRoute(ctx, p, e) {
  if (!p.H) {
    if (p.tested && (p.managed || !p.architecture) || p.votes.length || p.reviewers.length || p.route != null || p.botState != null ||
        p.humanGoal != null || p.enrolledAt != null || p.botDue != null || p.firstHumanAt != null ||
        p.firstBotAt != null || p.offerAt != null) fail("Missing saved review route");
    return;
  }
  const { route, offerAt, bot } = path(ctx, p, e);
  const time = t => Number.isSafeInteger(t) && t >= p.opened && t <= ctx.now;
  if (!p.managed || !currentReviewPath(p) || p.route !== route || !time(p.enrolledAt) || p.offerAt !== offerAt ||
      p.humanGoal !== goal(p) || p.botDue !== (bot ? offerAt ?? p.enrolledAt + ctx.config.botDelayMinutes * 60 : null) ||
      p.botState !== (!bot ? "off" : p.firstBotAt == null ? "pending" : "posted") ||
      (p.firstBotAt != null && (!bot || !time(p.firstBotAt) || p.firstBotAt < p.botDue)) ||
      (p.firstHumanAt == null ? p.reviewers.length : !time(p.firstHumanAt) || p.firstHumanAt < p.enrolledAt ||
        p.firstHumanAt < offerAt || !p.reviewers.length) ||
      p.botState === "pending" && p.botDue < ctx.now ||
      new Set(p.reviewers).size !== p.reviewers.length || p.reviewers.some(id => isContributor(p, id)))
    fail("Invalid saved review route");
}

export function identity(model, e) {
  if (ENGINES.includes(e.author)) return { engine: e.author };
  if (e.work?.authorId) return { human: e.work.authorId };
  const people = model.people.filter(d => d.avatar === e.author);
  return people.length === 1 ? { human: people[0].id } : {};
}

export function mergeFacts(model, pull, jobChecks = []) {
  if (pull.mergePlaceholder) return Object.freeze({ repo: pull.repo || model.name, author: null, checks: null, review: null });
  const author = pull.author === "You" ? "You" : identity(model, pull).human;
  return Object.freeze({ repo: pull.repo || model.name, author: author ?? null,
    checks: pull.checks || null, review: pull.review || null, head: pull.work?.head || pull.sourceMerge?.head || null,
    jobCount: jobChecks.length, jobChecks: Object.freeze(jobChecks) });
}

function pairing(a, b) {
  if (a.engine && b.engine) return a.engine === b.engine ? -1 : 1;
  if (a.human && b.human) return a.human === b.human ? -.5 : 0;
  return a.engine && b.human || b.engine && a.human ? .5 : 0;
}

// The dry-run batch boundary and the actual charge use the same symmetric ticket.
export function overlap(ctx, p, q) {
  const { conflictModel, conflictPercent, ageStrengthPercent, pairStrengthPercent } = ctx.config;
  if (p.domain !== q.domain || conflictModel === "pair" && p.repo !== q.repo) return null;
  const regions = q.regions.filter(r => p.regions.includes(r));
  if (!regions.length) return null;
  const pair = [JSON.stringify(H(p)), JSON.stringify(H(q))].sort();
  const kind = pairing(p.identity, q.identity);
  const age = Math.min(1, (ctx.now - Math.min(p.opened, q.opened)) / (48 * HOUR));
  const odds = regions.length * 2 ** ((ageStrengthPercent * age + pairStrengthPercent * kind) / 100);
  const tickets = Math.round(10000 * conflictPercent * odds / (100 - conflictPercent + conflictPercent * odds));
  const hit = conflictModel === "pair" ? draw(10000, ctx.seed, pair, "overlap-v1") < tickets :
    regions.some(r => draw(100, ctx.seed, pair, r, "collision") < conflictPercent);
  const seconds = hit ? HOUR * sample([[4, 50], [8, 35], [16, 15]], ctx.seed, pair, "rework") : 0;
  return { seconds, bucket: `${kind}:${regions.length}:${Math.floor(age * 2)}` };
}
