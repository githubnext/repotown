import { clamp, fail } from "../util.js";
import { PM_ACTIONS } from "./manifest.js";
import { availableSeconds, calendarFor, onDuty, scheduledSeconds } from "./calendar.js";
import { agentJob } from "./coding.js";
import { cognitive, sufficient } from "./flow.js";
import { availableActor } from "./organization.js";
import { normalizedReviewHead } from "./review-ledger.js";
import { responsible } from "./settings.js";
import { SPEC_ACTIONS } from "./specification.js";
import { suspended } from "./board.js";
import { humanPhase, travelLeft } from "./work-transition.js";

export const HUMAN_OCCUPATIONS = Object.freeze(["occupied", "blocked", "idle"]);

export const HUMAN_ACTIVITIES = Object.freeze([
  "implementation",
  "specification",
  "delegation",
  "supervision",
  "review-preparation",
  "inspection",
  "testing",
  "diagnosis",
  "repair",
  "production",
  "organizational-work",
  "meetings",
  "travel",
  "context-reconstruction",
  "coordination",
]);

const IDLE_REASONS = new Set([
  null,
  undefined,
  "No matching work",
  "No actionable offer",
  "Already has a pull request",
  "Already assigned",
  "Approval requirement met",
  "No findings to repair",
  "Checks not failing",
  "Not a draft",
  "Clover chat disabled",
  "Agent sessions disabled",
  "Implement the child issues",
  "Assign the child issues",
  "Not an epic",
]);

function emptyActivityMap(withTransitions) {
  return Object.fromEntries(HUMAN_ACTIVITIES.filter(key => withTransitions || key !== "coordination").map(key => [key, 0]));
}

function createActorTotals(id, withTransitions) {
  return {
    actorId: id,
    scheduledSeconds: 0,
    occupiedSeconds: 0,
    blockedSeconds: 0,
    idleSeconds: 0,
    idleWithActiveSessionsSeconds: 0,
    portfolioLeasedSeconds: 0,
    productiveSeconds: 0,
    learningSeconds: 0,
    cognitiveSeconds: 0,
    cancelledProductiveSeconds: 0,
    cancelledJobs: 0,
    byActivity: emptyActivityMap(withTransitions),
    blockedByReason: {},
  };
}

function transitionTotals() {
  return {
    count: 0, crossRepository: 0, interrupted: 0,
    physicalSeconds: 0, coordinationSeconds: 0, waitingSeconds: 0, occupiedSeconds: 0, serviceSeconds: 0,
    unattributedSeconds: 0,
  };
}

function transitionAccounting() {
  return { ...transitionTotals(), presentationSeconds: 0, byAction: {} };
}

function transitions(ctx) {
  if (!ctx.config?.workTransition || !ctx.humanAccounting) return null;
  return ctx.humanAccounting.transitions ??= transitionAccounting();
}

const transitionKey = job => JSON.stringify([job.owner, job.action, job.target]);

function addTransition(t, action, key, amount) {
  t[key] += amount;
  if (!Object.hasOwn(t.byAction, action) && action in t.byAction) fail("Invalid work transition action");
  const row = t.byAction[action] ??= transitionTotals();
  row[key] += amount;
}

// Decisions count starts, never time. Retain only live transitions so that
// repeated paused intervals and a save/restore cannot duplicate interruptions.
export function recordTransition(ctx, job, decision) {
  const t = transitions(ctx);
  if (!t || !decision.eligible) return;
  addTransition(t, job.action, "count", 1);
  if (decision.crossRepository) addTransition(t, job.action, "crossRepository", 1);
  if (decision.physicalSeconds || decision.coordinationSeconds || decision.waitingSeconds) {
    const pending = ctx.humanAccounting.pendingTransitions ??= {};
    pending[transitionKey(job)] = { interrupted: false };
  }
}

export function recordPresentation(ctx, seconds) {
  const t = transitions(ctx);
  if (t && seconds > 0) t.presentationSeconds += seconds;
}

function interruptTransition(ledger, job) {
  const pending = ledger.pendingTransitions?.[transitionKey(job)];
  if (pending && !pending.interrupted) {
    pending.interrupted = true;
    addTransition(ledger.transitions, job.action, "interrupted", 1);
  }
}

export function createHumanAccounting(now = 0, { traceLimit = 0, workTransition = null } = {}) {
  return {
    version: 1,
    since: now,
    ...(workTransition && { transitions: transitionAccounting() }),
    partialHistory: false,
    traceLimit: Math.max(0, Math.trunc(traceLimit) || 0),
    droppedIntervals: 0,
    intervals: [],
    lastBlockers: {},
    actors: {},
    totals: {
      scheduledSeconds: 0,
      occupiedSeconds: 0,
      blockedSeconds: 0,
      idleSeconds: 0,
      idleWithActiveSessionsSeconds: 0,
      portfolioLeasedSeconds: 0,
      productiveSeconds: 0,
      learningSeconds: 0,
      cognitiveSeconds: 0,
      cancelledProductiveSeconds: 0,
      cancelledJobs: 0,
      byActivity: emptyActivityMap(workTransition),
      blockedByReason: {},
    },
  };
}

function actorRow(ledger, id) {
  return ledger.actors[id] ??= createActorTotals(id, ledger.transitions);
}

export function classifyJobPrimaryActivity(ctx, job) {
  if (!job) return "implementation";
  if (job.waitingLeft > 0) return null;
  if (job.coordinationLeft > 0)
    return job.action === "review" && !ctx?.config?.workTransition ? "review-preparation" : "coordination";
  if (travelLeft(job)) return "travel";
  if (ctx && cognitive(job) && !sufficient(ctx, job)) {
    const state = ctx.minds?.get(job.owner)?.state;
    if (state === "recovering") return "context-reconstruction";
    if (job.action === "review") return "review-preparation";
    return job.action === "repair" ? "repair" : "implementation";
  }
  if (agentJob(job)) {
    if (suspended(job)) return null;
    return job.phase === "brief" ? "delegation" : "supervision";
  }
  if (job.phase === "validating" || job.phase === "test" ||
      ["writeTests", "stabilizeTests", "explore"].includes(job.action))
    return "testing";
  if (job.action === "review") return job.left ? "review-preparation" : "inspection";
  if (job.action === "investigate") return "diagnosis";
  if (job.action === "repair") return "repair";
  if (SPEC_ACTIONS.includes(job.action)) return "specification";
  if (PM_ACTIONS.includes(job.action) || job.action === "chat") return "organizational-work";
  return "implementation";
}

function scheduledOverlap(ctx, id, start, end) {
  if (end <= start) return 0;
  const profile = calendarFor(ctx?.config, id);
  if (profile) return availableSeconds(end, profile) - availableSeconds(start, profile);
  if (ctx?.books?.size) return scheduledSeconds(end) - scheduledSeconds(start);
  return onDuty(start, profile) ? end - start : 0;
}

function reviewIdentity(ctx, job) {
  const entity = ctx.model?.byId?.get(job.target);
  const revision = ctx.items?.get(job.target)?.revision;
  return {
    repositoryId: entity?.repo || ctx.model?.name,
    pull: job.target,
    head: normalizedReviewHead({ head: job.head, revision }, entity),
  };
}

function scheduledStaffIds(ctx) {
  // When running inside an authoritative simulation context (`capacitySeconds` is tracked),
  // match `simulation.js`'s `tick()` staff set: enabled playbook developers plus any held
  // resident finishing an existing job or attending an active meeting after playbook disablement.
  if (ctx?.books instanceof Map && Number.isFinite(ctx.capacitySeconds)) {
    const ids = new Set();
    for (const book of ctx.books.values()) {
      if (!book.enabled) continue;
      for (const dev of book.developers) ids.add(dev.id);
    }
    if (ctx.jobs?.size) {
      for (const job of ctx.jobs.values()) {
        if (job.owner && (!ctx.held || ctx.held.has(job.owner))) ids.add(job.owner);
      }
    }
    if (ctx.meeting?.people?.length) {
      for (const id of ctx.meeting.people) {
        if (!ctx.held || ctx.held.has(id)) ids.add(id);
      }
    }
    return [...ids].sort();
  }
  if (ctx?.books?.size) {
    const ids = new Set();
    for (const book of ctx.books.values()) {
      if (!book.enabled) continue;
      for (const dev of book.developers) ids.add(dev.id);
    }
    return [...ids].sort();
  }
  const ids = new Set();
  for (const id of ctx?.held ?? []) ids.add(id);
  for (const [key, actor] of ctx?.org?.actors ?? []) {
    if (actor?.origin !== "agent" && actor?.employed !== false) ids.add(actor.id ?? key);
  }
  for (const project of ctx?.org?.projects ?? []) {
    if (project.owner) ids.add(project.owner);
    if (project.recipient) ids.add(project.recipient);
  }
  for (const job of ctx?.jobs?.values() ?? []) if (job.owner) ids.add(job.owner);
  return [...ids].sort();
}

export const humanConservationTolerance = scheduled =>
  Math.max(1e-6, 1e-11 * Math.max(1, Math.abs(Number(scheduled) || 0)));

function isBlockingBoardReason(reason) {
  return Boolean(reason) && !IDLE_REASONS.has(reason);
}

/**
 * Pure observation of canonical `HumanWorkInterval` records across `[ctx.now, ctx.now + dt]`.
 * Never mutates simulation state, reserves resources, or consumes random draws.
 */
export function observeHumanWorkIntervals(ctx, active = [], projects = [], dt = 0, host = null) {
  if (!ctx || !(dt > 0)) return [];
  const start = ctx.now ?? 0;
  const end = start + dt;
  const repoId = ctx.model?.name ?? null;
  const capacityOf = host?.capacity ?? ctx.capacity ?? (() => 1);
  const projectByActor = new Map();
  for (const project of projects) {
    if (project.owner && !projectByActor.has(project.owner))
      projectByActor.set(project.owner, { project, role: "owner" });
    if (project.recipient && !projectByActor.has(project.recipient))
      projectByActor.set(project.recipient, { project, role: "recipient" });
  }
  const activeJobByActor = new Map();
  for (const job of active) {
    if (!suspended(job) && job.owner && !activeJobByActor.has(job.owner))
      activeJobByActor.set(job.owner, job);
  }
  let parkedOwners = null;
  let sessionCounts = null;
  if (ctx.jobs?.size) {
    parkedOwners = new Set();
    sessionCounts = new Map();
    for (const job of ctx.jobs.values()) {
      if (job.parked && job.owner) parkedOwners.add(job.owner);
      if (job.owner && agentJob(job)) sessionCounts.set(job.owner, (sessionCounts.get(job.owner) ?? 0) + 1);
    }
  }

  const intervals = [];
  for (const id of scheduledStaffIds(ctx)) {
    const devConfig = ctx.config?.developers?.[id];
    if (devConfig && !responsible(devConfig, "engineering")) continue;
    if (!availableActor(ctx, id)) continue;

    const rawCap = Number(capacityOf(id));
    const cap = Number.isFinite(rawCap) ? clamp(rawCap, 0, 1) : 1;
    const sched = scheduledOverlap(ctx, id, start, end);
    if (!(sched > 0)) continue;

    if (host?.portfolioLease && !(cap > 0)) {
      intervals.push({
        actorId: id,
        start,
        end,
        occupation: "portfolio-leased",
        allocatedFraction: 0,
        elapsedSeconds: sched,
        productiveSeconds: 0,
        repositoryId: repoId,
        blockedReasons: ["Outside portfolio assignment"],
      });
      continue;
    }

    const scale = sched / dt;
    const productionFraction = !host?.portfolioLease && cap < 1 ? (1 - cap) : 0;
    if (productionFraction > 0) {
      const prodSeconds = sched * productionFraction;
      intervals.push({
        actorId: id,
        start,
        end,
        occupation: "occupied",
        activity: "production",
        ...(ctx.config?.workTransition && ctx.minds?.get(id)?.incident != null && { action: "incident" }),
        repositoryId: repoId,
        allocatedFraction: productionFraction * scale,
        elapsedSeconds: prodSeconds,
        productiveSeconds: prodSeconds,
        learning: false,
        cognitiveEngagement: "routine",
      });
    }

    const remFraction = 1 - productionFraction;
    if (!(remFraction > 0)) continue;
    const remSeconds = sched * remFraction;
    const allocFrac = remFraction * scale;

    if (ctx.meeting?.people?.includes(id) && ctx.meeting.action !== "dinner") {
      intervals.push({
        actorId: id,
        start,
        end,
        occupation: "occupied",
        activity: "meetings",
        workItemId: ctx.meeting.id ?? null,
        repositoryId: repoId,
        allocatedFraction: allocFrac,
        elapsedSeconds: remSeconds,
        productiveSeconds: 0,
        learning: true,
        cognitiveEngagement: "routine",
      });
      continue;
    }

    const mind = ctx.minds?.get(id);
    if (mind?.until > start) {
      if (mind.securityWork != null) {
        intervals.push({
          actorId: id,
          start,
          end,
          occupation: "occupied",
          activity: "inspection",
          ...(ctx.config?.workTransition && { action: "security-review" }),
          reviewId: String(mind.securityWork),
          repositoryId: repoId,
          allocatedFraction: allocFrac,
          elapsedSeconds: remSeconds,
          productiveSeconds: remSeconds,
          learning: true,
          cognitiveEngagement: "routine",
          interruptionReason: "security-review",
        });
      } else if (mind.incidentResponse?.coordinationLeft) {
        intervals.push({
          actorId: id, start, end, occupation: "occupied", activity: "coordination", action: "incident",
          transition: "coordination", workItemId: mind.incidentResponse.target, repositoryId: repoId,
          allocatedFraction: allocFrac, elapsedSeconds: remSeconds, productiveSeconds: 0,
          learning: false, cognitiveEngagement: "routine",
        });
      } else if (mind.incidentResponse || mind.last?.source === "incident") {
        intervals.push({
          actorId: id,
          start,
          end,
          occupation: "occupied",
          activity: "production",
          ...(ctx.config?.workTransition && { action: "incident" }),
          workItemId: mind.incidentResponse?.target ?? mind.last?.target ?? null,
          repositoryId: repoId,
          allocatedFraction: allocFrac,
          elapsedSeconds: remSeconds,
          productiveSeconds: remSeconds,
          learning: true,
          cognitiveEngagement: "routine",
          interruptionReason: "incident",
        });
      } else {
        const reason = mind.last?.activity ?? mind.last?.source ?? "Handling an interruption";
        intervals.push({
          actorId: id,
          start,
          end,
          occupation: "blocked",
          repositoryId: repoId,
          allocatedFraction: allocFrac,
          elapsedSeconds: remSeconds,
          productiveSeconds: 0,
          interruptionReason: reason,
          blockedReasons: [reason],
        });
      }
      continue;
    }

    const projEntry = projectByActor.get(id);
    if (projEntry) {
      intervals.push({
        actorId: id,
        start,
        end,
        occupation: "occupied",
        activity: "organizational-work",
        ...(ctx.config?.workTransition && projEntry.project.action && { action: projEntry.project.action }),
        workItemId: projEntry.project.path ?? projEntry.project.action ?? "organization-project",
        repositoryId: repoId,
        allocatedFraction: allocFrac,
        elapsedSeconds: remSeconds,
        productiveSeconds: remSeconds,
        learning: projEntry.role === "recipient" || projEntry.project.action === "mentor",
        cognitiveEngagement: "routine",
      });
      continue;
    }

    const job = activeJobByActor.get(id);
    if (job) {
      const travel = travelLeft(job);
      const isAgent = agentJob(job);
      const sessionId = isAgent ? `${job.seat ?? job.target}` : undefined;
      const reviewId = job.action === "review" ? `${job.target}@${job.head ?? "head"}` : undefined;
      const coordinating = job.coordinationLeft > 0;
      const transition = ctx.config?.workTransition && (job.waitingLeft > 0 ? "waiting" :
        coordinating ? "coordination" : travel ? "physical" : null);
      const baseFields = {
        actorId: id,
        workItemId: job.target ?? undefined,
        ...(sessionId && { sessionId }),
        ...(reviewId && { reviewId }),
        ...(ctx.config?.workTransition && { action: job.action }),
        ...(transition && { transition }),
        repositoryId: repoId,
      };

      if (job.waitingLeft > 0) {
        intervals.push({
          ...baseFields, start, end, occupation: "blocked", allocatedFraction: allocFrac,
          elapsedSeconds: remSeconds, productiveSeconds: 0, blockedReasons: ["Waiting for work transition"],
        });
        continue;
      }

      const studyCoordination = coordinating && reviewId && !ctx.config?.workTransition;
      if (!travel && !coordinating && !(cognitive(job) && !sufficient(ctx, job)) && job.left && isAgent) {
        const reconstructRaw = ctx.config?.developerModel && ctx.org ? Math.min(job.reconstruct ?? 0, dt) : 0;
        const steerRaw = dt - reconstructRaw;
        if (reconstructRaw > 0) {
          const share = reconstructRaw / dt;
          intervals.push({
            ...baseFields,
            start,
            end: start + reconstructRaw,
            occupation: "occupied",
            activity: "context-reconstruction",
            allocatedFraction: allocFrac,
            elapsedSeconds: remSeconds * share,
            productiveSeconds: 0,
            learning: false,
            cognitiveEngagement: "recovering",
            interruptionReason: "supervision-switch",
          });
        }
        if (steerRaw > 0) {
          const share = steerRaw / dt;
          const steerActivity = job.phase === "brief" ? "delegation" : "supervision";
          intervals.push({
            ...baseFields,
            start: start + reconstructRaw,
            end,
            occupation: "occupied",
            activity: steerActivity,
            ...(ctx.reviewStudy?.quotation && { steeringPhase: job.phase }),
            allocatedFraction: allocFrac,
            elapsedSeconds: remSeconds * share,
            productiveSeconds: job.action === "delegate" && job.phase === "edit" ? remSeconds * share : 0,
            learning: true,
            cognitiveEngagement: "steering",
          });
        }
        continue;
      }

      const activity = classifyJobPrimaryActivity(ctx, job);
      const inCogFlow = cognitive(job) && sufficient(ctx, job);
      const cogState = ctx.minds?.get(id)?.state;
      const isProductive = !travel && !coordinating && !(cognitive(job) && !sufficient(ctx, job)) && (
        !job.left || (job.action === "delegate" && job.phase === "edit")
      );
      intervals.push({
        ...baseFields,
        ...(ctx.config?.workTransition && job.phase === "test" && activity === "testing" && { action: "testing" }),
        ...(reviewId && ctx.reviewStudy?.human && {
          ...reviewIdentity(ctx, job),
          cognitiveLimited: !coordinating && cognitive(job) && !inCogFlow,
          offShiftSeconds: dt - sched,
          reviewCoordination: !!studyCoordination,
        }),
        start,
        end,
        occupation: "occupied",
        activity,
        phase: studyCoordination ? "preparing" : humanPhase(job),
        allocatedFraction: allocFrac,
        elapsedSeconds: remSeconds,
        productiveSeconds: isProductive ? remSeconds : 0,
        learning: !travel && activity !== "coordination" && activity !== "context-reconstruction",
        cognitiveEngagement: travel || activity === "coordination" ? "routine" : inCogFlow ? "inFlow" : (cogState ?? "routine"),
      });
      continue;
    }

    const lastBlocker = ctx.humanAccounting?.lastBlockers?.[id] ?? null;
    const blockedReasons = [];
    if (ctx.waiting?.has(id)) {
      blockedReasons.push(lastBlocker && isBlockingBoardReason(lastBlocker) ? lastBlocker : "Waiting on prerequisite or deferred work");
    } else if (isBlockingBoardReason(lastBlocker)) {
      blockedReasons.push(lastBlocker);
    }
    if (!blockedReasons.length && parkedOwners?.has(id))
      blockedReasons.push("Suspended task awaiting resumption");

    if (blockedReasons.length) {
      intervals.push({
        actorId: id,
        start,
        end,
        occupation: "blocked",
        repositoryId: repoId,
        allocatedFraction: allocFrac,
        elapsedSeconds: remSeconds,
        productiveSeconds: 0,
        blockedReasons,
      });
    } else {
      intervals.push({
        actorId: id,
        start,
        end,
        occupation: "idle",
        repositoryId: repoId,
        allocatedFraction: allocFrac,
        elapsedSeconds: remSeconds,
        productiveSeconds: 0,
        activeBackgroundSessions: sessionCounts?.get(id) ?? 0,
      });
    }
  }

  return intervals;
}

export function recordHumanBoardBlocker(ledger, actorId, reason) {
  if (!ledger || !actorId) return;
  if (reason) ledger.lastBlockers[actorId] = reason;
  else delete ledger.lastBlockers[actorId];
}

export function cancelTransition(ledger, job) {
  if (ledger.pendingTransitions) {
    interruptTransition(ledger, job);
    delete ledger.pendingTransitions[transitionKey(job)];
    if (!Object.keys(ledger.pendingTransitions).length) delete ledger.pendingTransitions;
  }
}

export function recordCancelledHumanWork(ledger, job) {
  if (!ledger || !job?.owner) return;
  cancelTransition(ledger, job);
  const cancelledSeconds = Math.max(0, Number(job.productiveSeconds) || 0);
  const actor = actorRow(ledger, job.owner);
  actor.cancelledJobs++;
  actor.cancelledProductiveSeconds += cancelledSeconds;
  ledger.totals.cancelledJobs++;
  ledger.totals.cancelledProductiveSeconds += cancelledSeconds;
}

function accountTransitions(ctx, active, intervals, dt) {
  const t = transitions(ctx);
  if (!t) return;
  const pending = ctx.humanAccounting.pendingTransitions;
  for (const { transition, action, activity, occupation, actorId, workItemId, elapsedSeconds, productiveSeconds } of intervals) {
    // Exposure includes nonproductive phases such as local validation. The
    // service clock is a projection of the existing productive allocation.
    if (occupation === "occupied") {
      addTransition(t, action ?? activity, "occupiedSeconds", elapsedSeconds);
      addTransition(t, action ?? activity, "serviceSeconds", productiveSeconds);
    }
    if (!transition) continue;
    addTransition(t, action, `${transition}Seconds`, elapsedSeconds);
    if (!pending?.[transitionKey({ owner: actorId, action, target: workItemId })])
      addTransition(t, action, "unattributedSeconds", elapsedSeconds);
  }
  if (pending) {
    const advancing = new Set(active);
    for (const m of ctx.minds.values()) if (m.incidentResponse?.coordinationLeft) {
      const job = m.incidentResponse;
      if (!intervals.some(row => row.actorId === job.owner && row.action === "incident" && row.transition))
        interruptTransition(ctx.humanAccounting, job);
      else if (job.coordinationLeft <= dt) delete pending[transitionKey(job)];
    }
    for (const job of ctx.jobs?.values() ?? []) {
      if (!advancing.has(job)) interruptTransition(ctx.humanAccounting, job);
    }
    for (const job of active) {
      const remaining = (job.waitingLeft ?? 0) + (job.coordinationLeft ?? 0) + travelLeft(job);
      if (remaining > 0 && remaining <= dt) delete pending[transitionKey(job)];
    }
    if (!Object.keys(pending).length) delete ctx.humanAccounting.pendingTransitions;
  }
}

export function recordHumanWorkIntervals(ctx, active = [], projects = [], dt = 0, host = null) {
  const ledger = ctx?.humanAccounting;
  if (!ledger || !(dt > 0)) return [];
  const intervals = observeHumanWorkIntervals(ctx, active, projects, dt, host);
  if (ctx.config?.workTransition) accountTransitions(ctx, active, intervals, dt);
  // Fully off-shift service has no scheduled human row. Send evidence of
  // that calendar gap to the observer only, never to the capacity ledger.
  if (ctx.reviewStudy?.human) for (const job of active) {
    if (job.action !== "review" || job.waitingLeft > 0 || scheduledOverlap(ctx, job.owner, ctx.now, ctx.now + dt) > 0) continue;
    ctx.reviewStudy.human({
      ...reviewIdentity(ctx, job), actorId: job.owner, start: ctx.now, end: ctx.now + dt,
      occupation: "off-shift", phase: humanPhase(job), offShiftSeconds: dt,
    });
  }
  for (const row of intervals) {
    ctx.reviewStudy?.human?.(row);
    const actor = actorRow(ledger, row.actorId);
    const sec = row.elapsedSeconds;
    if (row.occupation === "portfolio-leased") {
      actor.portfolioLeasedSeconds += sec;
      ledger.totals.portfolioLeasedSeconds += sec;
      continue;
    }
    actor.scheduledSeconds += sec;
    ledger.totals.scheduledSeconds += sec;
    if (row.occupation === "occupied") {
      actor.occupiedSeconds += sec;
      ledger.totals.occupiedSeconds += sec;
      actor.byActivity[row.activity] = (actor.byActivity[row.activity] ?? 0) + sec;
      ledger.totals.byActivity[row.activity] = (ledger.totals.byActivity[row.activity] ?? 0) + sec;
      actor.productiveSeconds += row.productiveSeconds;
      ledger.totals.productiveSeconds += row.productiveSeconds;
      if (row.learning) {
        actor.learningSeconds += sec;
        ledger.totals.learningSeconds += sec;
      }
      if (row.cognitiveEngagement === "inFlow" || row.cognitiveEngagement === "steering") {
        actor.cognitiveSeconds += sec;
        ledger.totals.cognitiveSeconds += sec;
      }
    } else if (row.occupation === "blocked") {
      actor.blockedSeconds += sec;
      ledger.totals.blockedSeconds += sec;
      const primary = row.blockedReasons?.[0] ?? "Blocked";
      actor.blockedByReason[primary] = (actor.blockedByReason[primary] ?? 0) + sec;
      ledger.totals.blockedByReason[primary] = (ledger.totals.blockedByReason[primary] ?? 0) + sec;
    } else {
      actor.idleSeconds += sec;
      ledger.totals.idleSeconds += sec;
      if (row.activeBackgroundSessions > 0) {
        actor.idleWithActiveSessionsSeconds += sec;
        ledger.totals.idleWithActiveSessionsSeconds += sec;
      }
    }
    if (ledger.traceLimit > 0) {
      ledger.intervals.push(row);
      if (ledger.intervals.length > ledger.traceLimit) {
        ledger.intervals.shift();
        ledger.droppedIntervals++;
      }
    }
  }
  return intervals;
}

export function humanAccountingSnapshot(ledger, capacitySeconds = null) {
  if (!ledger) return null;
  const { totals } = ledger;
  const accounted = totals.occupiedSeconds + totals.blockedSeconds + totals.idleSeconds;
  const referenceScheduled = totals.scheduledSeconds;
  const residualSeconds = referenceScheduled - accounted;
  const tol = humanConservationTolerance(referenceScheduled);
  return {
    version: ledger.version,
    since: ledger.since,
    partialHistory: ledger.partialHistory,
    scheduledSeconds: referenceScheduled,
    ...(Number.isFinite(capacitySeconds) && { tickCapacitySeconds: capacitySeconds }),
    intervalScheduledSeconds: totals.scheduledSeconds,
    occupiedSeconds: totals.occupiedSeconds,
    blockedSeconds: totals.blockedSeconds,
    idleSeconds: totals.idleSeconds,
    idleWithActiveSessionsSeconds: totals.idleWithActiveSessionsSeconds,
    reusableIdleSeconds: Math.max(0, totals.idleSeconds - totals.idleWithActiveSessionsSeconds),
    portfolioLeasedSeconds: totals.portfolioLeasedSeconds,
    productiveSeconds: totals.productiveSeconds,
    learningSeconds: totals.learningSeconds,
    cognitiveSeconds: totals.cognitiveSeconds,
    cancelledProductiveSeconds: totals.cancelledProductiveSeconds,
    cancelledJobs: totals.cancelledJobs,
    ...(ledger.transitions && { transitions: structuredClone(ledger.transitions) }),
    residualSeconds: Math.abs(residualSeconds) <= tol ? 0 : residualSeconds,
    byActivity: { ...totals.byActivity },
    blockedByReason: { ...totals.blockedByReason },
    actors: Object.fromEntries(Object.entries(ledger.actors).map(([id, a]) => {
      const actorAccounted = a.occupiedSeconds + a.blockedSeconds + a.idleSeconds;
      const actorResidual = a.scheduledSeconds - actorAccounted;
      const actorTol = humanConservationTolerance(a.scheduledSeconds);
      return [id, {
        ...a,
        reusableIdleSeconds: Math.max(0, a.idleSeconds - a.idleWithActiveSessionsSeconds),
        residualSeconds: Math.abs(actorResidual) <= actorTol ? 0 : actorResidual,
        byActivity: { ...a.byActivity },
        blockedByReason: { ...a.blockedByReason },
      }];
    })),
    ...(ledger.traceLimit > 0 && {
      intervals: structuredClone(ledger.intervals),
      droppedIntervals: ledger.droppedIntervals,
    }),
  };
}

/**
 * Produces the Section 7 human accounting reconciliation report in hours
 * for a given author/reviewer partition without mutating simulation state.
 */
export function reconcileHumanAccounting(snapshot, { authorIds = [], reviewerIds = [] } = {}) {
  if (!snapshot) return null;
  const hours = sec => (Number(sec) || 0) / 3600;
  const authorSet = new Set(authorIds);
  const reviewerSet = new Set(reviewerIds);
  let scheduledAuthorSeconds = 0;
  let scheduledReviewerSeconds = 0;
  let scheduledOtherSeconds = 0;
  for (const [id, actor] of Object.entries(snapshot.actors ?? {})) {
    if (authorSet.has(id)) scheduledAuthorSeconds += actor.scheduledSeconds;
    else if (reviewerSet.has(id)) scheduledReviewerSeconds += actor.scheduledSeconds;
    else scheduledOtherSeconds += actor.scheduledSeconds;
  }
  const byAct = snapshot.byActivity ?? {};
  const reviewOccupationSeconds = (byAct["review-preparation"] ?? 0) + (byAct.inspection ?? 0);
  const productiveReviewSeconds = byAct.inspection ?? 0;
  const otherOccupiedSeconds =
    (byAct.specification ?? 0) +
    (byAct.testing ?? 0) +
    (byAct.diagnosis ?? 0) +
    (byAct["organizational-work"] ?? 0) +
    (byAct.meetings ?? 0) +
    (byAct.coordination ?? 0) +
    (byAct.travel ?? 0);

  const totalScheduled = snapshot.scheduledSeconds;
  const accounted =
    (byAct.implementation ?? 0) +
    (byAct.delegation ?? 0) +
    (byAct.supervision ?? 0) +
    reviewOccupationSeconds +
    (byAct.repair ?? 0) +
    (byAct.production ?? 0) +
    (byAct["context-reconstruction"] ?? 0) +
    otherOccupiedSeconds +
    snapshot.blockedSeconds +
    snapshot.idleSeconds;
  const residual = totalScheduled - accounted;
  const tol = humanConservationTolerance(totalScheduled);

  return {
    scheduledHours: hours(totalScheduled),
    scheduledAuthorHours: hours(scheduledAuthorSeconds),
    scheduledReviewerHours: hours(scheduledReviewerSeconds),
    scheduledOtherHours: hours(scheduledOtherSeconds),
    implementationHours: hours(byAct.implementation),
    delegationHours: hours(byAct.delegation),
    supervisionHours: hours(byAct.supervision),
    reviewOccupationHours: hours(reviewOccupationSeconds),
    productiveReviewHours: hours(productiveReviewSeconds),
    repairHours: hours(byAct.repair),
    productionHours: hours(byAct.production),
    contextReconstructionHours: hours(byAct["context-reconstruction"]),
    otherOccupiedHours: hours(otherOccupiedSeconds),
    blockedHours: hours(snapshot.blockedSeconds),
    idleHours: hours(snapshot.idleSeconds),
    idleWithActiveSessionsHours: hours(snapshot.idleWithActiveSessionsSeconds),
    reusableCapacityHours: hours(snapshot.reusableIdleSeconds),
    cancelledProductiveHours: hours(snapshot.cancelledProductiveSeconds),
    accountingResidualHours: Math.abs(residual) <= tol ? 0 : hours(residual),
    accountingResidualSeconds: Math.abs(residual) <= tol ? 0 : residual,
  };
}

export function restoreHumanAccounting(saved, now = 0, observingSince = now) {
  if (!saved) {
    const fresh = createHumanAccounting(observingSince);
    if (now > observingSince) fresh.partialHistory = true;
    return fresh;
  }
  if (saved.version !== 1 || !Number.isSafeInteger(saved.since) || saved.since < 0 || saved.since > now ||
      typeof saved.partialHistory !== "boolean" ||
      typeof saved.actors !== "object" || saved.actors === null || Array.isArray(saved.actors) ||
      typeof saved.totals !== "object" || saved.totals === null || Array.isArray(saved.totals) ||
      typeof saved.lastBlockers !== "object" || saved.lastBlockers === null || Array.isArray(saved.lastBlockers))
    fail("Invalid saved human accounting");
  const validNonNeg = n => Number.isFinite(n) && n >= 0;
  const checkRow = row =>
    validNonNeg(row.scheduledSeconds) &&
    validNonNeg(row.occupiedSeconds) &&
    validNonNeg(row.blockedSeconds) &&
    validNonNeg(row.idleSeconds) &&
    validNonNeg(row.productiveSeconds) &&
    typeof row.byActivity === "object" && row.byActivity !== null &&
    HUMAN_ACTIVITIES.every(k => validNonNeg(row.byActivity[k] ?? 0)) &&
    Math.abs(row.scheduledSeconds - (row.occupiedSeconds + row.blockedSeconds + row.idleSeconds)) <=
      humanConservationTolerance(row.scheduledSeconds);
  if (!checkRow(saved.totals)) fail("Invalid saved human accounting totals");
  for (const [id, row] of Object.entries(saved.actors)) {
    if (row?.actorId !== id || !checkRow(row))
      fail("Invalid saved actor human accounting");
  }
  const t = saved.transitions;
  if (t !== undefined) {
    const keys = Object.keys(transitionTotals());
    const equal = (a, b) => Math.abs(a - b) <= humanConservationTolerance(b);
    const valid = row => keys.every(k => validNonNeg(row?.[k])) &&
      [row.count, row.interrupted, row.crossRepository].every(Number.isSafeInteger) &&
      row.interrupted <= row.count && row.crossRepository <= row.count &&
      row.serviceSeconds <= row.occupiedSeconds + humanConservationTolerance(row.occupiedSeconds);
    if (!valid(t) || !validNonNeg(t.presentationSeconds) || !t.byAction ||
        typeof t.byAction !== "object" || Array.isArray(t.byAction) ||
        !Object.values(t.byAction).every(valid) ||
        !keys.every(k => equal(Object.values(t.byAction).reduce((sum, row) => sum + row[k], 0), t[k])) ||
        !equal(t.occupiedSeconds, saved.totals.occupiedSeconds) ||
        !equal(t.serviceSeconds, saved.totals.productiveSeconds) ||
        !equal(t.physicalSeconds, saved.totals.byActivity.travel ?? 0) ||
        !equal(t.coordinationSeconds, saved.totals.byActivity.coordination ?? 0))
      fail("Invalid saved work transition accounting");
  }
  if (saved.pendingTransitions !== undefined && (!t || !saved.pendingTransitions ||
      typeof saved.pendingTransitions !== "object" || Array.isArray(saved.pendingTransitions) ||
      !Object.values(saved.pendingTransitions).every(row => typeof row?.interrupted === "boolean")))
    fail("Invalid saved pending work transitions");
  return structuredClone(saved);
}
