import { compare, draw, expected, isMeeting, minutes, PM_ACTIONS, quantile } from "./manifest.js";
import { HOUR, WEEK, STEERING, URGENCY, competency, developer, localChecks, protectedPull, sizeOf } from "./settings.js";
import { known } from "./quality.js";
import { quoteDebt } from "../debt.js";
import { isEpic, planningBlocker } from "./planning.js";
import { coding, inCoding, localMinutes } from "./coding.js";
import { checksAllowMerge } from "../actions.js";
import { observeDecision, compareUtility, QUANTUM, reviewerScores, reviewPaths } from "./decision.js";
import { requestFor, response, taskKey } from "./flow.js";

export const seat = (action, id) => `${action === "chat" ? "chat" : action === "investigate" ? "alert" : action === "review" || action === "repair" ? "pull" : "issue"}:${id}`;
export const cooldownKey = (rule, target) => JSON.stringify([rule, target]);
export const suspended = job => job.action === "delegate" && (job.phase === "ci" || inCoding(job));
export const sessions = (ctx, id) => [...ctx.jobs.values()].filter(j => j.owner === id && j.action === "delegate");
export const assigned = (ctx, id) => [...ctx.jobs.values()].find(j => j.owner === id && !j.parked && j.action !== "delegate");
export function awaitingCI(ctx, id) {
  for (const p of ctx.items.values()) if (p.ci?.owner === id) return p.id;
}
export function attention(ctx, id) {
  const service = sessions(ctx, id).filter(job => !suspended(job));
  return service.sort((a, b) => a.ready - b.ready || compare(a.target, b.target))[0] ?? assigned(ctx, id);
}

export function threshold(rule) {
  if (!rule.when) return null;
  const [n, d] = rule.counts.map(set => set.size);
  if (!d) return "No matching items";
  if (n * 100 <= rule.when.abovePercent * d)
    return `${Math.round(n * 1000 / d) / 10}% is not above ${rule.when.abovePercent}% (${n}/${d})`;
  return null;
}

// Refuse the entire decision round before ranking, so a cap cannot favor the first developers.
export function overflow(ctx) {
  let count = 0;
  for (const book of ctx.books.values()) if (book.enabled) for (const rule of book.rules) {
    count += rule.targets.size * book.developers.length;
    if (count > 32768) return "Playbook proposal limit exceeded (32768); narrow the queries";
  }
  return null;
}

// Any red required check needs a new push, including an unexplained flake nobody reran.
// Switched-off features and targets of the wrong shape (epics to implement, plain issues to close as epics) are never
// claimable; never let them hide a blocker on actual work.
const DISABLED = new Set(["Clover chat disabled", "Agent sessions disabled", "Implement the child issues", "Assign the child issues", "Not an epic"]);
export const needsRepair = (p, e) => known(p).some(b => b.found === "review" || e.requireCI !== false) ||
  (p.failedCheck || e.checks === "failure") && !checksAllowMerge(e) || e.review === "changes" || p.extra > 0 && p.votes.length >= (p.humanGoal ?? p.required);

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

export function eligible(ctx, d, p, action) {
  const e = ctx.model.byId.get(p.id);
  if (!e || e.kind !== "hall" && e.state !== "open") return "No longer open";
  if (action === "chat") return ctx.canChat ? null : "Clover chat disabled";
  const planning = planningBlocker(ctx, d, p, action);
  if (planning || PM_ACTIONS.includes(action)) return planning;
  // Generated skills always qualify; draw the actual skill only when its value matters.
  if (d.skills && d.skills[p.domain] == null) return `Not qualified for ${p.domain}`;
  if (action === "investigate") {
    if (e.checks !== "failure" || !p.alert) return "Checks not failing";
    return p.alert.outcome ? `${p.alert.outcome} - checks still failing` : null;
  }
  if (action === "code" || action === "delegate") {
    if (e.work?.unplaced) return "Waiting for placement";
    if (!ctx.canSubmit()) return "Town capacity reached";
    if (isEpic(e)) return "Implement the child issues";
    if (e.work?.assigneeId ? e.work.assigneeId !== d.id :
      e.assignee && e.assignee !== ctx.model.byId.get(d.id)?.avatar) return "Already assigned";
    if (ctx.linked.has(p.id)) return "Already has a pull request";
    if (action === "delegate" && !ctx.canDelegate) return "Agent sessions disabled";
    return null;
  }
  if (p.ci && (action === "repair" || e.requireCI !== false)) return "Waiting for CI";
  const blocked = needsRepair(p, e);
  if (action === "repair") {
    if (!blocked) return "No findings to repair";
    return ctx.integration && !protectedPull(ctx.model, e) ? "Repairs require the home repository's default branch" : null;
  }
  if (blocked) return "Changes requested";
  if (!checksAllowMerge(e)) return e.checks ? "Waiting for green checks" : "Required CI check is missing";
  if (p.contributors.includes(d.id)) return "Contributor cannot review";
  if (p.reviewers.includes(d.id)) return "Already reviewed this head";
  if (p.votes.length >= (p.humanGoal ?? p.required)) return "Approval requirement met";
  if (p.offerAt != null && (ctx.now < p.offerAt || p.botState === "pending")) return "Waiting for first review offer";
  if (ctx.model.byId.get(p.author)?.kind === "person" && developer(ctx.config, p.author).team !== d.team &&
      !ctx.reports.some(r => r.key === p.key && r.head === p.head && r.to.includes(d.id) && r.expires > ctx.now))
    return "Waiting for a team briefing";
  return null;
}

function price(ctx, d, binding, rule, p, preference) {
  const action = rule.action.id, { config } = ctx;
  const review = action === "review", triage = action === "investigate", agent = action === "delegate";
  const group = seat(action, p.id), size = review ? sizeOf(ctx.model.byId.get(p.id)) : 1;
  const epoch = triage ? p.alert.episode : p.episode;
  const key = [ctx.seed, d.id, group, epoch, triage ? "" : p.head, ctx.model.byId.get(p.id).repo || ctx.model.name];
  const pay = review ? config.reviewCoins + (ctx.now - p.opened >= config.bonusAfterHours * HOUR ? config.bonusCoins : 0) :
    action === "repair" ? config.repairCoins : action === "code" ? config.codeCoins : 0;
  const model = rule.model;
  const delay = expected(minutes(model, "startDelay")), work = expected(minutes(model, "work"));
  const steering = STEERING[d.proficiency];
  const checks = agent ? "test" : coding(action) ? preference : null;
  const overhead = triage ? 0 : config.setupMinutes + (coding(action) ? localMinutes(checks) : 0) +
    (checks === "test" ? 0 : config.manualMinutes);
  const e = ctx.model.byId.get(p.id);
  const strategy = (agent || action === "code") && ctx.model.debt ?
    rule.action.strategy ?? e.work?.strategy ?? ctx.model.debt.config.strategy : null;
  const estimate = strategy && quoteDebt(ctx.model.debt, e, p.regions, Math.round(work / 100), strategy, competency(d, p.domain));
  const expectedMinutes100 = delay + (agent ? 100 * (steering.brief + steering.verify) + (60 + steering.answering) * steering.clarify :
    100 * (60 + overhead + (estimate?.extra ?? 0) + (review || action === "repair" ? 432 * p.conflicts : 0)) + work * size);
  const author = review && p.author ? developer(config, p.author) : null;
  // Authors and sponsors usually address feedback on their own pull requests.
  const owns = action === "repair" && (d.id === p.author || d.id === p.sponsor);
  const parts = {
    base: binding.priority ?? rule.priority,
    preference: quantile(model.preferenceOffset, draw(100, ...key, "preference")),
    affinity: d.affinity[p.domain] ?? 0,
    relationship: owns ? 4 : !author ? 0 : d.buddies.includes(author.id) ? 4 : d.team && author.team === d.team ? 2 : 0,
    urgency: triage ? 0 : URGENCY[p.priority],
    risk: review ? -d.riskAversion * (size - 1 + (p.conflicts ? 2 : 0)) : 0,
    switching: agent && assigned(ctx, d.id) ? -d.switchCost : 0,
    ...(review && e.reviewers?.includes(ctx.model.byId.get(d.id)?.avatar) && { requested: 5 }),
    ...(strategy === "refactor" && { maintenance: Math.max(-5, Math.min(10, Math.round(e.debtMetrics.benefit / 10))) }),
  };
  const numerator = Object.values(parts).reduce((sum, n) => sum + n, 0) * expectedMinutes100 + 60000 * pay;
  return { owner: d.id, action, strategy, localChecks: checks, target: p.id, rule: rule.id, seat: group, pay, parts, expectedMinutes100, numerator,
    focus: rule.action.focus, assignment: rule.action.assignment, request: null,
    ...(rule.action.reviewRoute && { reviewRoute: rule.action.reviewRoute }),
    ...(action === "chat" && { template: rule.action.template }),
    when: rule.when && { ...rule.when, counts: rule.counts.map(set => set.size) },
    score: numerator / expectedMinutes100, opened: triage ? p.alert.since : p.opened, key, model, size };
}

function order(a, b) {
  return compareUtility(a, b, a.adjustment, b.adjustment) ||
    a.opened - b.opened || compare(a.seat, b.seat) || compare(a.rule, b.rule);
}
export function describe({ action, target, rule, owner, pay, parts, score, expectedMinutes100, when, reviewRoute, arbitration }) {
  return { action, target, rule, owner, pay, ...(when && { when }), parts: { ...parts, rewardRate: 60000 * pay / expectedMinutes100 },
    ...(reviewRoute && { reviewRoute }), ...(arbitration && { arbitration }),
    score, expectedMinutes: expectedMinutes100 / 100 };
}

export const chatRef = e => e.ref || (e.id.startsWith("#") ? e.id : `#${e.id}`);
const claimText = {
  investigate: "investigate PR", review: "review PR", repair: "repair PR",
  code: "work on issue", delegate: "delegate issue", assign: "assign issue", place: "place issue", closeEpic: "close epic",
};

function prepareBroadcast(ctx, person, pick) {
  const item = ctx.model.byId.get(pick.target);
  // A nonempty item.repo identifies work belonging to another repository.
  if (!ctx.canChat || item.repo || item.kind === "hall") return;
  pick.announcement = `I'll ${claimText[pick.action]} ${chatRef(item)}.`;
  const from = ctx.actor(person.id);
  const chance = Math.min(99, person.communicationPercent);
  const to = ctx.roster().filter(id => {
    if (id === person.id) return false;
    const { x, z } = ctx.actor(id);
    return Math.hypot(x - from.x, z - from.z) <= ctx.config.claimRadius &&
      draw(100, ...pick.key, "claim", ctx.now, id) < chance;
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

function arbitrate(pending, grade, blocker, reserve) {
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

// No reservation or sampling side effects. Preview and commit arbitrate over the same cut of the board.
export function decide(ctx, ids, canAct, { onlyTarget = null, onlyAction = null, claimsOnly = false, study = null } = {}) {
  const occupied = new Map(ctx.jobs);
  const targets = new Map(), pending = [], announced = new Map();
  const policy = ctx.config.reviewerPolicy ?? "board";
  let available = ctx.payroll.available;
  let scores;
  const grade = (person, target) => (scores ??= reviewerScores(ctx, policy))(person, target);
  function blocker(person, offer) {
    const heard = announced.get(person.id)?.get(offer.target);
    if (heard) return `Claimed by ${heard}`;
    if (occupied.has(offer.seat)) return "Work slot occupied";
    if (offer.pay > available) return "Not enough payroll";
    return null;
  }
  function reserve(person, offer) {
    prepareBroadcast(ctx, person, offer);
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
    const blocked = canAct(person), busy = assigned(ctx, id), count = sessions(ctx, id).length;
    // Only diagnostics need the losing offers of a resident who cannot claim anything.
    const canSwitch = busy && coding(busy.action) && inCoding(busy) && !busy.returning && ctx.minds.get(id)?.task === busy.task;
    if (claimsOnly && (blocked || busy && !canSwitch && (!ctx.canDelegate || count >= person.sessionLimit)))
      return { ...choice, reason: blocked || "Busy" };
    const deferred = new Map();
    const ci = awaitingCI(ctx, id);
    const load = count + Number(!!busy) + Number(!!ci) + Number([...ctx.jobs.values()].some(j => j.owner === id && j.parked));
    const heard = new Map(rememberedClaims(ctx, id, occupied).map(c => [c.target, c.owner]));
    const preference = localChecks(ctx.config, person);
    let waitPriority = -1;
    function reject(rule, reason, target = null, priority = 0) {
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
        if (isMeeting(rule.action.id)) {
          reject(rule, `Scheduled ${rule.action.meeting.mandatory !== false ? "mandatory" : "optional"} ${rule.action.id}`);
          continue;
        }
        if (onlyAction && rule.action.id !== onlyAction || onlyTarget && !rule.targets.has(onlyTarget)) continue;
        const gate = threshold(rule);
        if (gate || !rule.targets.size) { reject(rule, gate ?? "No matching work"); continue; }
        const action = rule.action.id;
        if (claimsOnly && busy && action !== "delegate" && !(canSwitch && action === "review")) continue;
        // Incremental insertions need not have the same order as a rebuild from a save.
        if (!targets.has(rule)) targets.set(rule, onlyTarget == null ? [...rule.targets].sort() : [onlyTarget]);
        for (const target of targets.get(rule)) {
          const p = ctx.items.get(target);
          if (!p) continue;
          // Neighbors avoid the entire target. Even a missed broadcast cannot double-book a seat.
          const owner = occupied.get(seat(action, target))?.owner;
          const claimant = heard.get(target) ?? (owner === id || p.kind === "hall" ? owner : null);
          let reason = claimant ? `Claimed by ${claimant}` : owner ? "Work slot occupied" : eligible(ctx, person, p, action);
          if (!reason && ci && (action === "code" || action === "repair")) {
            reject(rule, `Waiting for CI on ${ci}`, target, 1);
            continue;
          }
          if (!reason && ctx.cooldowns.size && ctx.cooldowns.get(cooldownKey(rule.id, target)) > ctx.now) reason = "Cooling down";
          if (!reason && action === "delegate" && count >= person.sessionLimit) reason = "Session limit reached";
          if (!reason && load >= ctx.config.wipLimit) reason = "Work in progress limit reached";
          if (reason) { reject(rule, reason, target, DISABLED.has(reason) ? -0.5 : 0); continue; }
          const offer = price(ctx, person, binding, rule, p, preference);
          if (offer.pay > available) reject(rule, "Not enough payroll", target, 3);
          else if (offer.numerator < person.minimumScore * offer.expectedMinutes100) reject(rule, "Below willingness threshold", target, 2);
          else {
            if (action === "review" && (!busy || canSwitch)) {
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
            candidates.push({ ...offer, cooldown: rule.cooldownMinutes });
          }
        }
      }
    }
    let forced;
    if (study && claimsOnly) {
      const offers = candidates.filter(o => !busy || o.action === "delegate" || o.request).sort(order);
      if (offers.length) {
        const observation = observeDecision(ctx, person, offers, available, count, occupied.size);
        const { applied, intervention } = study(observation);
        if (applied.length !== offers.length || applied.some(n => !Number.isInteger(n) || Math.abs(n) > 8 * QUANTUM))
          throw new Error("Invalid policy adjustments");
        for (const [i, offer] of offers.entries()) if (applied[i]) {
          const residual = applied[i] / QUANTUM;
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
      // When coding is occupied, prefer an actionable delegation over coding the same issue later.
      const wins = forced && (offer === forced || prior === forced) ? offer === forced :
        busy && offer.action !== prior.action ? offer.action === "delegate" : order(offer, prior) < 0;
      if (wins) unique.set(offer.seat, offer);
      reject(wins ? prior : offer, `Outranked by ${wins ? offer.rule : prior.rule}`, offer.target);
    }
    const todo = [...unique.values()].sort(order);
    const requests = !blocked && (!busy || canSwitch) ? [...deferred.values()].sort((a, b) => a.created - b.created) : null;
    const actionable = o => !busy || o.action === "delegate" || o.request;
    const pick = forced ?? (!blocked && policy === "board" ? todo.find(actionable) : null);
    Object.assign(choice, { todo, pick, deferred: requests,
      reason: pick ? null : blocked || (busy && todo.length ? "Busy" : choice.reason ?? "No matching work") });
    if (pick) {
      if (pick.action === "review") pick.arbitration = { ...grade(person, pick.target), runnerUp: null };
      reserve(person, pick);
    } else if (!blocked && policy !== "board") {
      const offers = todo.filter(actionable);
      if (offers.length) pending.push({ person, choice, offers, reject, next: 0 });
    }
    return choice;
  });
  if (pending.length) {
    arbitrate(pending, grade, blocker, reserve);
    for (const choice of choices) if (choice.deferred)
      choice.deferred = choice.deferred.filter(r => !occupied.has(seat("review", r.target)));
  }
  return choices;
}
