import { checksAllowMerge } from "../checks.js";
import { fail } from "../util.js";
import { attention } from "./board.js";
import { agentJob } from "./coding.js";
import { cognitive, sufficient } from "./flow.js";
import { developer } from "./settings.js";
import { reviewerExclusion } from "./review-requirements.js";
import { reviewAssignment, reviewFindings } from "./reviewer-lifecycle.js";
import { evaluateHumanAvailability } from "./resource-claims.js";

export const REVIEW_BLOCKER_CATEGORIES = Object.freeze([
  "draft-state",
  "ci-prerequisites",
  "awaiting-revision",
  "awaiting-clarification",
  "pending-offer",
  "missing-qualification",
  "contributor-exclusion",
  "previous-review",
  "team-briefing",
  "payroll-limitation",
  "competing-assignment",
  "unavailable-reviewer",
  "declined-offer",
  "dispatch-delay",
]);

const DEFAULT_MAX_TERMINAL_REQUESTS = 512;
const DEFAULT_MAX_EVENTS = 1024;

// WeakMap-cached indexes keep ledger objects plain JSON / structuredClone-safe
// while turning request, pull, and obligation lookups into O(1) operations.
const ledgerIndexCache = new WeakMap();

function emptyFlowCounters() {
  return {
    start: 0,
    arrived: 0,
    completed: 0,
    withdrawn: 0,
    superseded: 0,
    reopened: 0,
    invalidated: 0,
  };
}

function text(value) {
  return typeof value === "string" && value ? value : null;
}

export function normalizedReviewHead(pull, entity = null) {
  const revision = Number.isInteger(pull?.revision) ? pull.revision : 0;
  return text(pull?.head) ?? text(entity?.head) ?? `r${revision}`;
}

const ACTOR_WIDE_BLOCKER_REASONS = new Set([
  "Not enough payroll",
  "Session limit reached",
  "Work in progress limit reached",
  "Cooling down",
  "Town capacity reached",
  "Below willingness threshold",
  "TownByte declined",
]);

function emptyLifecycle(requestedAt = null) {
  return {
    reviewRequiredAt: requestedAt,
    revisionReadyAt: null,
    firstEligibleCandidateAt: null,
    firstOfferAt: null,
    assignedAt: null,
    inspectionStartedAt: null,
    interruptedAt: null,
    resumedAt: null,
    firstVerdictAt: null,
    quorumReachedAt: null,
    withdrawnAt: null,
    supersededAt: null,
    closedAt: null,
  };
}

export function createReviewLedger(options = {}) {
  const ledger = {
    requests: [],
    events: [],
    obligations: [],
    pulls: {},
    reconciliation: {
      pulls: emptyFlowCounters(),
      revisions: emptyFlowCounters(),
      obligations: emptyFlowCounters(),
    },
    archived: {
      terminalPulls: 0,
      terminalRequests: 0,
      terminalObligations: 0,
      events: 0,
      residenceSeconds: 0,
      waitingSeconds: 0,
      obligationWaitingSeconds: 0,
      activeInspectionSeconds: 0,
      serviceOccupationSeconds: 0,
      effortSeconds: 0,
      blockerSeconds: {},
      onShiftBlockerSeconds: {},
      obligationBlockerSeconds: {},
    },
    limits: {
      maxTerminalRequests: options.maxTerminalRequests ?? DEFAULT_MAX_TERMINAL_REQUESTS,
      maxEvents: options.maxEvents ?? DEFAULT_MAX_EVENTS,
    },
  };
  ensureIndex(ledger);
  return ledger;
}

function buildIndex(ledger) {
  const byKey = new Map();
  const byPull = new Map();
  const obligationsByRequest = new Map();
  for (const req of ledger.requests) {
    byKey.set(req.key, req);
    let list = byPull.get(req.pull);
    if (!list) {
      list = [];
      byPull.set(req.pull, list);
    }
    list.push(req);
  }
  for (const ob of ledger.obligations ?? []) {
    let list = obligationsByRequest.get(ob.requestKey);
    if (!list) {
      list = [];
      obligationsByRequest.set(ob.requestKey, list);
    }
    list.push(ob);
  }
  const idx = {
    byKey,
    byPull,
    obligationsByRequest,
    requestCount: ledger.requests.length,
    obligationCount: ledger.obligations?.length ?? 0,
  };
  ledgerIndexCache.set(ledger, idx);
  return idx;
}

function ensureIndex(ledger) {
  if (!ledger) return null;
  ledger.obligations ??= [];
  ledger.pulls ??= {};
  ledger.reconciliation ??= {
    pulls: emptyFlowCounters(),
    revisions: emptyFlowCounters(),
    obligations: emptyFlowCounters(),
  };
  ledger.archived ??= {
    terminalPulls: 0,
    terminalRequests: 0,
    terminalObligations: 0,
    events: 0,
    residenceSeconds: 0,
    waitingSeconds: 0,
    obligationWaitingSeconds: 0,
    activeInspectionSeconds: 0,
    serviceOccupationSeconds: 0,
    effortSeconds: 0,
    blockerSeconds: {},
    onShiftBlockerSeconds: {},
    obligationBlockerSeconds: {},
  };
  ledger.archived.terminalPulls ??= 0;
  ledger.archived.obligationWaitingSeconds ??= 0;
  ledger.archived.onShiftBlockerSeconds ??= {};
  ledger.archived.obligationBlockerSeconds ??= {};
  ledger.limits ??= {
    maxTerminalRequests: DEFAULT_MAX_TERMINAL_REQUESTS,
    maxEvents: DEFAULT_MAX_EVENTS,
  };
  const cached = ledgerIndexCache.get(ledger);
  if (cached &&
      cached.requestCount === ledger.requests.length &&
      cached.obligationCount === ledger.obligations.length) {
    return cached;
  }
  return buildIndex(ledger);
}

export function normalizeReviewBlockerReason(reason) {
  if (!reason || typeof reason !== "string") return null;
  if (reason === "Draft not ready for review" || reason === "Draft still being edited" || reason === "Not a draft")
    return "draft-state";
  if (reason === "Waiting for CI" || reason.startsWith("Waiting for CI on ") ||
      reason === "Waiting for green checks" || reason === "Required CI check is missing")
    return "ci-prerequisites";
  if (reason === "Changes requested" || reason.startsWith("Repair needed"))
    return "awaiting-revision";
  if (reason === "Awaiting organizational decision" || reason === "Waiting for validated contract")
    return "awaiting-clarification";
  if (reason === "Waiting for first review offer" || reason === "Waiting for bot comment")
    return "pending-offer";
  if (reason.startsWith("Not qualified for "))
    return "missing-qualification";
  if (reason === "Contributor cannot review")
    return "contributor-exclusion";
  if (reason === "Already reviewed this head")
    return "previous-review";
  if (reason === "Waiting for a team briefing")
    return "team-briefing";
  if (reason === "Not enough payroll")
    return "payroll-limitation";
  if (reason === "Work slot occupied" || reason.startsWith("Claimed by ") ||
      reason === "Busy" || reason === "Steering an agent" ||
      reason === "Session limit reached" || reason === "Work in progress limit reached")
    return "competing-assignment";
  if (reason === "Off shift" || reason === "In a meeting" || reason === "Handling an interruption" ||
      reason === "Waiting for a safe stop" || reason === "On-call recovery" ||
      reason === "Investing in community" || reason === "Not participating" ||
      reason === "Outside portfolio assignment")
    return "unavailable-reviewer";
  if (reason === "Below willingness threshold" || reason === "TownByte declined")
    return "declined-offer";
  if (reason === "Cooling down" || reason === "Deferred" || reason === "Waiting for review")
    return "dispatch-delay";
  return "dispatch-delay";
}

export function selectPrimaryReviewBlocker(categories) {
  if (!categories?.length) return "dispatch-delay";
  const present = new Set(categories);
  for (const code of REVIEW_BLOCKER_CATEGORIES) {
    if (present.has(code)) return code;
  }
  return categories[0];
}

function compactLedgerIfNeeded(ledger) {
  const maxTerm = ledger.limits?.maxTerminalRequests ?? DEFAULT_MAX_TERMINAL_REQUESTS;
  if (maxTerm > 0 && ledger.requests.length > maxTerm * 2) {
    let terminalCount = 0;
    for (const r of ledger.requests) if (r.status !== "open") terminalCount++;
    if (terminalCount > maxTerm) {
      let toDrop = terminalCount - maxTerm;
      const droppedKeys = new Set();
      const keptRequests = [];
      for (const req of ledger.requests) {
        if (toDrop > 0 && req.status !== "open") {
          toDrop--;
          droppedKeys.add(req.key);
          ledger.archived.terminalRequests++;
          ledger.archived.residenceSeconds += req.residenceSeconds ?? 0;
          ledger.archived.waitingSeconds += req.waitingSeconds ?? 0;
          ledger.archived.obligationWaitingSeconds += req.obligationWaitingSeconds ?? 0;
          ledger.archived.activeInspectionSeconds += req.activeInspectionSeconds ?? 0;
          ledger.archived.serviceOccupationSeconds += req.serviceOccupationSeconds ?? 0;
          for (const [code, sec] of Object.entries(req.blockerSeconds ?? {}))
            ledger.archived.blockerSeconds[code] = (ledger.archived.blockerSeconds[code] ?? 0) + sec;
          for (const [code, sec] of Object.entries(req.onShiftBlockerSeconds ?? {}))
            ledger.archived.onShiftBlockerSeconds[code] = (ledger.archived.onShiftBlockerSeconds[code] ?? 0) + sec;
          for (const [code, sec] of Object.entries(req.obligationBlockerSeconds ?? {}))
            ledger.archived.obligationBlockerSeconds[code] = (ledger.archived.obligationBlockerSeconds[code] ?? 0) + sec;
        } else {
          keptRequests.push(req);
        }
      }
      if (droppedKeys.size > 0) {
        ledger.requests = keptRequests;
        const keptObligations = [];
        for (const ob of ledger.obligations) {
          if (droppedKeys.has(ob.requestKey) && ob.status !== "open") {
            ledger.archived.terminalObligations++;
          } else {
            keptObligations.push(ob);
          }
        }
        ledger.obligations = keptObligations;
        const idx = buildIndex(ledger);
        const pullEntries = Object.entries(ledger.pulls);
        if (pullEntries.length > maxTerm * 2) {
          let terminalPullCount = 0;
          for (const [pId, pRow] of pullEntries) {
            if (pRow.status !== "open" && !idx.byPull.has(pId)) terminalPullCount++;
          }
          if (terminalPullCount > maxTerm) {
            let dropPulls = terminalPullCount - maxTerm;
            for (const [pId, pRow] of pullEntries) {
              if (dropPulls <= 0) break;
              if (pRow.status !== "open" && !idx.byPull.has(pId)) {
                delete ledger.pulls[pId];
                ledger.archived.terminalPulls++;
                dropPulls--;
              }
            }
          }
        }
      }
    }
  }
  const maxEvents = ledger.limits?.maxEvents ?? DEFAULT_MAX_EVENTS;
  if (maxEvents > 0 && ledger.events.length > maxEvents) {
    const excess = ledger.events.length - maxEvents;
    const evicted = ledger.events.splice(0, excess);
    ledger.archived.events += evicted.length;
    for (const ev of evicted) ledger.archived.effortSeconds += ev.effortSeconds ?? 0;
  }
}

export function reviewRequestKey(pullId, revision, head, episode = 0) {
  return Number.isInteger(episode) && episode > 1
    ? JSON.stringify([pullId, revision, head, episode])
    : JSON.stringify([pullId, revision, head]);
}

export function findReviewRequest(ledger, pullId, revision, head, episode = 0) {
  if (!ledger || !pullId) return null;
  const idx = ensureIndex(ledger);
  if (revision !== undefined && head !== undefined) {
    return idx.byKey.get(reviewRequestKey(pullId, revision, head, episode)) ??
      idx.byKey.get(reviewRequestKey(pullId, revision, head, 0)) ??
      null;
  }
  const list = idx.byPull.get(pullId);
  return list?.at(-1) ?? null;
}

export function syncReviewRequestRequirements(ledger, ctx, pull) {
  if (!ledger || !ctx || !pull) return null;
  const entity = ctx.model?.byId?.get(pull.id);
  if (!entity || entity.kind !== "pull" || (entity.state !== "open" && entity.state !== "draft"))
    return null;
  const idx = ensureIndex(ledger);
  const revision = Number.isInteger(pull.revision) ? pull.revision : 0;
  const episode = Number.isInteger(pull.episode) ? pull.episode : 0;
  const head = normalizedReviewHead(pull, entity);
  const key = reviewRequestKey(pull.id, revision, head, episode);
  const existing = idx.byKey.get(key);
  const desiredRaw = Number(pull.humanGoal ?? pull.required ?? 0);
  const desiredSeats = Number.isFinite(desiredRaw) ? Math.max(0, Math.trunc(desiredRaw)) : 0;

  if (!existing) {
    return desiredSeats >= 1 ? recordReviewRequest(ledger, ctx, pull) : null;
  }
  if (existing.status === "superseded") return existing;
  if (existing.status === "withdrawn" && desiredSeats === 0) return existing;
  if (existing.status !== "withdrawn" && desiredSeats === existing.approvalSeats) return existing;

  const obligations = idx.obligationsByRequest.get(key) ?? [];
  const pullState = ledger.pulls[pull.id];
  const completedCount = obligations.filter(o => o.status === "completed").length;
  const openCount = obligations.filter(o => o.status === "open").length;
  const activeSeatTotal = completedCount + openCount;

  if (desiredSeats > activeSeatTotal) {
    const delta = desiredSeats - activeSeatTotal;
    const nextBase = obligations.length;
    for (let i = 1; i <= delta; i++) {
      const ob = {
        id: `${key}#${nextBase + i}`,
        requestKey: key,
        pull: pull.id,
        revision,
        head,
        seatIndex: nextBase + i,
        status: "open",
        createdAt: ctx.now,
        reviewer: null,
        satisfiedAt: null,
        terminatedAt: null,
      };
      ledger.obligations.push(ob);
      obligations.push(ob);
    }
    idx.obligationsByRequest.set(key, obligations);
    idx.obligationCount = ledger.obligations.length;
    ledger.reconciliation.obligations.arrived += delta;
  } else if (desiredSeats < activeSeatTotal) {
    let toWithdraw = activeSeatTotal - desiredSeats;
    for (let i = obligations.length - 1; i >= 0 && toWithdraw > 0; i--) {
      if (obligations[i].status === "open") {
        obligations[i].status = "withdrawn";
        obligations[i].terminatedAt = ctx.now;
        ledger.reconciliation.obligations.withdrawn++;
        toWithdraw--;
      }
    }
  }

  existing.approvalSeats = desiredSeats;
  existing.required = desiredSeats;

  if (desiredSeats === 0) {
    if (existing.status === "open") {
      existing.status = "withdrawn";
      if (existing.lifecycle) existing.lifecycle.withdrawnAt ??= ctx.now;
      freezeResidenceIfUnreviewed(existing, ctx.now);
      ledger.reconciliation.revisions.withdrawn++;
      if (pullState && pullState.status === "open") {
        pullState.status = "withdrawn";
        pullState.terminatedAt = ctx.now;
        ledger.reconciliation.pulls.withdrawn++;
      }
    }
    return existing;
  }

  if (completedCount >= desiredSeats) {
    if (existing.status === "open") {
      existing.status = "completed";
      existing.terminalAt ??= ctx.now;
      if (existing.lifecycle) existing.lifecycle.quorumReachedAt ??= ctx.now;
      ledger.reconciliation.revisions.completed++;
      if (pullState && pullState.status === "open") {
        pullState.status = "completed";
        pullState.completedAt = ctx.now;
        ledger.reconciliation.pulls.completed++;
      }
    } else if (existing.status === "withdrawn") {
      existing.status = "completed";
      existing.terminalAt = ctx.now;
      if (existing.lifecycle) existing.lifecycle.quorumReachedAt ??= ctx.now;
      ledger.reconciliation.revisions.reopened++;
      ledger.reconciliation.revisions.arrived++;
      ledger.reconciliation.revisions.completed++;
      if (pullState && pullState.status !== "completed") {
        if (pullState.status !== "open") {
          pullState.reopenedCount++;
          ledger.reconciliation.pulls.reopened++;
          ledger.reconciliation.pulls.arrived++;
        }
        pullState.status = "completed";
        pullState.completedAt = ctx.now;
        ledger.reconciliation.pulls.completed++;
      }
    }
    return existing;
  }

  // completedCount < desiredSeats -> request must be open!
  if (existing.status === "completed" || existing.status === "withdrawn") {
    existing.status = "open";
    existing.terminalAt = null;
    if (existing.lifecycle) existing.lifecycle.quorumReachedAt = null;
    ledger.reconciliation.revisions.reopened++;
    ledger.reconciliation.revisions.arrived++;
    if (pullState && pullState.status !== "open") {
      pullState.status = "open";
      pullState.reopenedCount++;
      pullState.completedAt = null;
      pullState.terminatedAt = null;
      ledger.reconciliation.pulls.reopened++;
      ledger.reconciliation.pulls.arrived++;
    }
  }
  return existing;
}

export function recordReviewRequest(ledger, ctx, pull, reason = null) {
  if (!ledger || !ctx || !pull) return null;
  const entity = ctx.model?.byId?.get(pull.id);
  if (!entity || entity.kind !== "pull") return null;
  const idx = ensureIndex(ledger);
  const revision = Number.isInteger(pull.revision) ? pull.revision : 0;
  const episode = Number.isInteger(pull.episode) ? pull.episode : 0;
  const head = normalizedReviewHead(pull, entity);
  const key = reviewRequestKey(pull.id, revision, head, episode);
  const existing = idx.byKey.get(key);
  if (existing) {
    syncReviewRequestRequirements(ledger, ctx, pull);
    if (reason && !existing.reasons.includes(reason)) existing.reasons.push(reason);
    const code = normalizeReviewBlockerReason(reason);
    if (code && !existing.observedBlockers.includes(code)) existing.observedBlockers.push(code);
    return existing;
  }
  const approvalSeats = Number(pull.humanGoal ?? pull.required ?? 0);
  if (!Number.isFinite(approvalSeats) || approvalSeats < 1) return null;

  const code = normalizeReviewBlockerReason(reason);
  const initialBlockers = code ? [code] : (ctx.config ? classifyReviewQueueBlockers(ctx, pull) : []);
  const lifecycle = emptyLifecycle(ctx.now);
  if (entity.state === "open" && !pull.ci && !pull.readyRun && checksAllowMerge(entity))
    lifecycle.revisionReadyAt = ctx.now;

  const row = {
    key,
    pull: pull.id,
    episode,
    revision,
    head,
    status: "open",
    requestedAt: ctx.now,
    author: text(pull.author) ?? text(entity.author),
    repo: text(entity.repo) ?? text(ctx.model?.name),
    required: approvalSeats,
    approvalSeats,
    satisfiedSeats: 0,
    reasons: reason ? [reason] : [],
    observedBlockers: initialBlockers,
    currentBlockers: [...initialBlockers],
    primaryBlocker: initialBlockers[0] ?? null,
    blockerSeconds: {},
    onShiftBlockerSeconds: {},
    obligationBlockerSeconds: {},
    waitingSeconds: 0,
    obligationWaitingSeconds: 0,
    activeInspectionSeconds: 0,
    serviceOccupationSeconds: 0,
    effortSeconds: 0,
    residenceSeconds: 0,
    firstReviewAt: null,
    terminalAt: null,
    lifecycle,
  };
  ledger.requests.push(row);
  idx.byKey.set(key, row);
  let pullRequests = idx.byPull.get(pull.id);
  if (!pullRequests) {
    pullRequests = [];
    idx.byPull.set(pull.id, pullRequests);
  }
  pullRequests.push(row);
  idx.requestCount = ledger.requests.length;

  ledger.reconciliation.revisions.arrived++;
  const obList = [];
  for (let seatIndex = 1; seatIndex <= approvalSeats; seatIndex++) {
    const ob = {
      id: `${key}#${seatIndex}`,
      requestKey: key,
      pull: pull.id,
      revision,
      head,
      seatIndex,
      status: "open",
      createdAt: ctx.now,
      reviewer: null,
      satisfiedAt: null,
      terminatedAt: null,
    };
    ledger.obligations.push(ob);
    obList.push(ob);
  }
  idx.obligationsByRequest.set(key, obList);
  idx.obligationCount = ledger.obligations.length;
  ledger.reconciliation.obligations.arrived += approvalSeats;

  const pullState = ledger.pulls[pull.id];
  if (!pullState) {
    ledger.pulls[pull.id] = {
      pull: pull.id,
      status: "open",
      firstRequestedAt: ctx.now,
      latestKey: key,
      latestRevision: revision,
      latestEpisode: episode,
      reopenedCount: 0,
      completedAt: null,
      terminatedAt: null,
    };
    ledger.reconciliation.pulls.arrived++;
  } else {
    pullState.latestKey = key;
    pullState.latestRevision = Math.max(pullState.latestRevision ?? 0, revision);
    pullState.latestEpisode = Math.max(pullState.latestEpisode ?? 0, episode);
    if (pullState.status !== "open") {
      pullState.status = "open";
      pullState.reopenedCount++;
      pullState.completedAt = null;
      pullState.terminatedAt = null;
      ledger.reconciliation.pulls.reopened++;
      ledger.reconciliation.pulls.arrived++;
    }
  }

  compactLedgerIfNeeded(ledger);
  return row;
}

export function recordReviewLifecycle(ledger, ctx, pull, stage, { reason = null, job = null, size = null } = {}) {
  if (!ledger || !ctx || !pull) return null;
  const revision = Number.isInteger(pull.revision) ? pull.revision : 0;
  const episode = Number.isInteger(pull.episode) ? pull.episode : 0;
  const entity = ctx.model?.byId?.get(pull.id);
  const head = normalizedReviewHead(pull, entity);
  const req = findReviewRequest(ledger, pull.id, revision, head, episode);
  if (!req) return null;
  const lf = req.lifecycle ??= emptyLifecycle(req.requestedAt);
  const now = ctx.now;
  switch (stage) {
    case "revisionReady":
      lf.revisionReadyAt ??= now;
      break;
    case "eligibleCandidate":
      lf.firstEligibleCandidateAt ??= now;
      break;
    case "offer":
      lf.firstOfferAt ??= now;
      break;
    case "assigned":
      lf.assignedAt ??= now;
      break;
    case "inspectionStart":
      lf.inspectionStartedAt ??= now;
      break;
    case "interrupted":
      lf.interruptedAt ??= now;
      break;
    case "resumed":
      lf.resumedAt = now;
      break;
  }
  if (job && ctx.reviewStudy?.reviewStage) {
    ctx.reviewStudy.reviewStage({
      stage, at: now, actorId: job.owner, repositoryId: req.repo, requestKey: req.key,
      ...(stage === "assigned" && { pull: req.pull, head: req.head, revision: req.revision, episode: req.episode,
        ...reviewAssignment(ctx, pull, entity, job, size) }),
    });
  }
  if (reason && !req.reasons.includes(reason)) req.reasons.push(reason);
  return req;
}

function freezeResidenceIfUnreviewed(req, now) {
  if (req.firstReviewAt == null && req.terminalAt == null) {
    req.residenceSeconds = Math.max(0, now - req.requestedAt);
  }
  req.terminalAt ??= now;
}

export function recordReviewEvent(ledger, ctx, pull, owner, verdict, effortSeconds = 0,
  { job = null, effectiveEffortSeconds = null } = {}) {
  if (!ledger || !ctx || !pull) return null;
  ensureIndex(ledger);
  const revision = Number.isInteger(pull.revision) ? pull.revision : 0;
  const episode = Number.isInteger(pull.episode) ? pull.episode : 0;
  const entity = ctx.model?.byId?.get(pull.id);
  const head = normalizedReviewHead(pull, entity);
  const pullState = ledger.pulls[pull.id];
  const candidateKey = reviewRequestKey(pull.id, revision, head, episode);
  // Stale historical verdicts for an older revision/episode must not recreate evicted open demand.
  const isStaleHistorical = Boolean(
    pullState && (
      (pullState.latestEpisode ?? 0) > episode ||
      ((pullState.latestEpisode ?? 0) === episode && (pullState.latestRevision ?? 0) > revision) ||
      ((pullState.latestEpisode ?? 0) === episode && (pullState.latestRevision ?? 0) === revision &&
        pullState.latestKey && pullState.latestKey !== candidateKey)
    ),
  );
  const request = isStaleHistorical
    ? findReviewRequest(ledger, pull.id, revision, head, episode)
    : recordReviewRequest(ledger, ctx, pull);
  const normalizedVerdict = text(verdict);
  const reviewer = text(owner);
  const effort = Math.max(0, Number(effortSeconds) || 0);
  const event = {
    at: ctx.now,
    pull: pull.id,
    revision,
    head,
    reviewer,
    verdict: normalizedVerdict,
    effortSeconds: effort,
  };
  ledger.events.push(event);

  if (request) {
    ctx.reviewStudy?.reviewStage?.({
      stage: "verdict", at: ctx.now, actorId: reviewer, repositoryId: request.repo, requestKey: request.key,
      verdict: normalizedVerdict, productiveSeconds: job?.productiveSeconds ?? effort, effectiveEffortSeconds,
      ...reviewFindings(pull, reviewer, ctx.now),
    });
    request.effortSeconds = (request.effortSeconds ?? 0) + effort;
    const lf = request.lifecycle ??= emptyLifecycle(request.requestedAt);
    lf.firstVerdictAt ??= ctx.now;
    if (request.firstReviewAt == null) {
      request.firstReviewAt = ctx.now;
      request.residenceSeconds = Math.max(0, ctx.now - request.requestedAt);
    }
    if (normalizedVerdict === "approved" && request.status === "open") {
      const idx = ensureIndex(ledger);
      const obligations = idx.obligationsByRequest.get(request.key) ?? [];
      const alreadyApproved = reviewer && obligations.some(ob => ob.status === "completed" && ob.reviewer === reviewer);
      if (!alreadyApproved) {
        const openSeat = obligations.find(ob => ob.status === "open");
        if (openSeat) {
          openSeat.status = "completed";
          openSeat.reviewer = reviewer;
          openSeat.satisfiedAt = ctx.now;
          request.satisfiedSeats = (request.satisfiedSeats ?? 0) + 1;
          ledger.reconciliation.obligations.completed++;
          const completedCount = obligations.filter(ob => ob.status === "completed").length;
          if (completedCount >= request.approvalSeats) {
            for (const ob of obligations) {
              if (ob.status === "open") {
                ob.status = "withdrawn";
                ob.terminatedAt = ctx.now;
                ledger.reconciliation.obligations.withdrawn++;
              }
            }
            request.status = "completed";
            request.terminalAt ??= ctx.now;
            lf.quorumReachedAt ??= ctx.now;
            ledger.reconciliation.revisions.completed++;
            const curPullState = ledger.pulls[pull.id];
            if (curPullState && curPullState.status === "open") {
              curPullState.status = "completed";
              curPullState.completedAt = ctx.now;
              ledger.reconciliation.pulls.completed++;
            }
          }
        }
      }
    } else if (normalizedVerdict === "changes" && request.status === "open") {
      if (!request.observedBlockers.includes("awaiting-revision"))
        request.observedBlockers.push("awaiting-revision");
      request.currentBlockers = ["awaiting-revision"];
      request.primaryBlocker = "awaiting-revision";
    }
  }

  compactLedgerIfNeeded(ledger);
  return event;
}

export function supersedeReviewRequests(ledger, ctx, pullId) {
  if (!ledger || !ctx || !pullId) return 0;
  const idx = ensureIndex(ledger);
  const list = idx.byPull.get(pullId);
  if (!list?.length) return 0;
  let supersededCount = 0;
  for (const req of list) {
    const lf = req.lifecycle ??= emptyLifecycle(req.requestedAt);
    const obligations = idx.obligationsByRequest.get(req.key) ?? [];
    for (const ob of obligations) {
      if (ob.status === "open") {
        ob.status = "superseded";
        ob.terminatedAt = ctx.now;
        ledger.reconciliation.obligations.superseded++;
      } else if (ob.status === "completed" && !ob.invalidatedAt) {
        ob.invalidatedAt = ctx.now;
        ledger.reconciliation.obligations.invalidated++;
      }
    }
    if (req.status === "open") {
      req.status = "superseded";
      lf.supersededAt ??= ctx.now;
      freezeResidenceIfUnreviewed(req, ctx.now);
      ledger.reconciliation.revisions.superseded++;
      supersededCount++;
    } else if (req.status === "completed" && !lf.supersededAt) {
      lf.supersededAt = ctx.now;
      ledger.reconciliation.revisions.invalidated++;
    }
  }
  return supersededCount;
}

export function closeReviewRequests(ledger, ctx, pullId, { replaced = false, withdrawn = false } = {}) {
  if (!ledger || !ctx || !pullId) return 0;
  const idx = ensureIndex(ledger);
  const list = idx.byPull.get(pullId);
  if (!list?.length) return 0;
  let closedCount = 0;
  const nextStatus = replaced ? "superseded" : "withdrawn";
  const counterKey = replaced ? "superseded" : "withdrawn";
  for (const req of list) {
    const lf = req.lifecycle ??= emptyLifecycle(req.requestedAt);
    if (withdrawn) lf.withdrawnAt ??= ctx.now;
    else if (replaced) lf.supersededAt ??= ctx.now;
    else lf.closedAt ??= ctx.now;

    const obligations = idx.obligationsByRequest.get(req.key) ?? [];
    for (const ob of obligations) {
      if (ob.status === "open") {
        ob.status = nextStatus;
        ob.terminatedAt = ctx.now;
        ledger.reconciliation.obligations[counterKey]++;
      }
    }
    if (req.status === "open") {
      req.status = nextStatus;
      if (withdrawn || !replaced) lf.withdrawnAt ??= ctx.now;
      freezeResidenceIfUnreviewed(req, ctx.now);
      ledger.reconciliation.revisions[counterKey]++;
      closedCount++;
    }
  }
  const pullState = ledger.pulls[pullId];
  if (pullState && pullState.status === "open") {
    pullState.status = nextStatus;
    pullState.terminatedAt = ctx.now;
    ledger.reconciliation.pulls[counterKey]++;
  }
  return closedCount;
}

/**
 * Pure, side-effect-free classification of all simultaneous blocker categories
 * explaining why an enrolled open review request is waiting at `ctx.now`.
 */
function buildReviewerSnapshot(ctx, host = null) {
  const reviewRoster = new Set();
  for (const book of ctx.books?.values() ?? []) {
    if (!book.enabled) continue;
    if (book.rules?.some(r => r.action?.id === "review")) {
      for (const d of book.developers) reviewRoster.add(d.id);
    }
  }
  const hasReviewBooks = reviewRoster.size > 0;
  if (!hasReviewBooks) for (const id of ctx.roster?.() ?? []) reviewRoster.add(id);

  const personalJobOwners = new Set();
  const askTargets = new Set();
  for (const job of ctx.jobs?.values() ?? []) {
    if (!job.parked && !agentJob(job) && job.owner) personalJobOwners.add(job.owner);
    if (job.phase === "ask" && job.target) askTargets.add(job.target);
  }

  const capacityOf = host?.capacity ?? ctx.capacity ?? (() => 1);
  let anyReviewerOnShift = false;
  const reviewers = [];
  for (const rId of reviewRoster) {
    const dev = developer(ctx.config, rId);
    const avail = evaluateHumanAvailability(ctx, rId, { capacityOf });
    if (hasReviewBooks) {
      const statusAvail = evaluateHumanAvailability(ctx, rId, { mode: "status", capacityOf });
      if (statusAvail.reasonCode !== "off-shift") anyReviewerOnShift = true;
    }
    const rawLast = ctx.humanAccounting?.lastBlockers?.[rId];
    const actorWideBlocker = ACTOR_WIDE_BLOCKER_REASONS.has(rawLast)
      ? normalizeReviewBlockerReason(rawLast)
      : null;
    reviewers.push({
      id: rId,
      dev,
      avail,
      hasActivePersonal: personalJobOwners.has(rId),
      actorWideBlocker,
    });
  }
  if (!hasReviewBooks) {
    const tod = (ctx.now ?? 0) % 86400;
    anyReviewerOnShift = tod >= 9 * 3600 && tod < 17 * 3600;
  }
  return { reviewers, askTargets, anyReviewerOnShift };
}

export function classifyReviewQueueBlockers(ctx, item, host = null, precomputed = null) {
  if (!ctx || !item) return ["dispatch-delay"];
  const entity = ctx.model?.byId?.get(item.id);
  if (!entity) return ["dispatch-delay"];
  const snapshot = precomputed ?? buildReviewerSnapshot(ctx, host);
  const globalCodes = new Set();
  const exclusionCodes = new Set();
  const operationalCodes = new Set();

  if (entity.state === "draft") globalCodes.add("draft-state");
  if (item.ci || item.readyRun || !checksAllowMerge(entity)) globalCodes.add("ci-prerequisites");
  if (entity.review === "changes" || item.failedCheck || item.staleContract ||
      item.architecture?.stale || (item.bugs ?? []).some(b => b.blocking && b.found))
    globalCodes.add("awaiting-revision");
  if (ctx.discussion?.target === item.id && !["accepted", "implementing"].includes(ctx.discussion.state))
    globalCodes.add("awaiting-clarification");
  if (snapshot.askTargets.has(item.id)) globalCodes.add("awaiting-clarification");
  if (item.offerAt != null && (ctx.now < item.offerAt || item.botState === "pending"))
    globalCodes.add("pending-offer");

  let qualifiedEligibleCount = 0;
  let availableEligibleCount = 0;
  const outstandingSeats = Math.max(
    1,
    Number(item.humanGoal ?? item.required ?? 1) - (Array.isArray(item.votes) ? item.votes.length : 0),
  );
  const itemHead = normalizedReviewHead(item, entity);
  const briefed = (rId) => (ctx.reports ?? []).some(
    r => r.key === item.key && (r.head === item.head || r.head === itemHead) && r.to?.includes(rId) && r.expires > ctx.now,
  );
  const authorEntity = item.author ? ctx.model?.byId?.get(item.author) : null;
  const authorTeam = authorEntity?.kind === "person" ? developer(ctx.config, item.author)?.team : null;
  const exclusionItem = Array.isArray(item.contributors) && Array.isArray(item.reviewers)
    ? item
    : { contributors: [], reviewers: [], ...item };

  for (const { id: rId, dev, avail, hasActivePersonal, actorWideBlocker } of snapshot.reviewers) {
    const exclusion = reviewerExclusion(exclusionItem, rId);
    if (exclusion) {
      exclusionCodes.add(normalizeReviewBlockerReason(exclusion));
      continue;
    }
    if (dev.skills && dev.skills[item.domain] == null) {
      exclusionCodes.add("missing-qualification");
      continue;
    }
    if (authorTeam && authorTeam !== dev.team && !briefed(rId)) {
      exclusionCodes.add("team-briefing");
      continue;
    }
    qualifiedEligibleCount++;

    if (!avail.available) {
      operationalCodes.add(avail.reasonCode === "steering-agent" ? "competing-assignment" : "unavailable-reviewer");
      continue;
    }
    if (hasActivePersonal) {
      operationalCodes.add("competing-assignment");
      continue;
    }
    availableEligibleCount++;

    if (actorWideBlocker) operationalCodes.add(actorWideBlocker);
  }

  const codes = new Set(globalCodes);
  if (qualifiedEligibleCount > 0) {
    const reviewPay = ctx.config?.reviewCoins ?? 0;
    if (ctx.payroll && reviewPay > ctx.payroll.available) operationalCodes.add("payroll-limitation");
    for (const c of operationalCodes) codes.add(c);
    if (qualifiedEligibleCount < outstandingSeats) {
      for (const c of exclusionCodes) codes.add(c);
    }
    if (availableEligibleCount > 0 && globalCodes.size === 0 && operationalCodes.size === 0) {
      codes.add("dispatch-delay");
    }
  } else {
    for (const c of exclusionCodes) codes.add(c);
    if (codes.size === 0) codes.add("missing-qualification");
  }

  if (codes.size === 0) codes.add("dispatch-delay");

  const ordered = REVIEW_BLOCKER_CATEGORIES.filter(c => codes.has(c));
  if (qualifiedEligibleCount >= outstandingSeats) {
    return ordered;
  }
  if (qualifiedEligibleCount > 0 && operationalCodes.size > 0 && globalCodes.size === 0) {
    const nonExclusion = ordered.filter(
      c => c !== "contributor-exclusion" && c !== "previous-review" && c !== "missing-qualification" && c !== "team-briefing",
    );
    if (nonExclusion.length) {
      return [...nonExclusion, ...ordered.filter(c => !nonExclusion.includes(c))];
    }
  }
  return ordered;
}

export function accountReviewLedgerInterval(ctx, activeJobs = [], dt = 0, host = null) {
  const ledger = ctx?.reviewLedger;
  if (!ledger || !(dt > 0)) return;
  ensureIndex(ledger);
  if (!ledger.requests.length) return;
  let hasOpen = false;
  for (const r of ledger.requests) {
    if (r.status === "open") { hasOpen = true; break; }
  }
  if (!hasOpen) return;

  const activeSet = new Set(activeJobs);
  const reviewJobByTarget = new Map();
  for (const job of ctx.jobs?.values() ?? []) {
    if (job.action === "review") reviewJobByTarget.set(job.target, job);
  }
  const reviewerSnapshot = buildReviewerSnapshot(ctx, host);

  for (const req of ledger.requests) {
    if (req.status !== "open") continue;
    const item = ctx.items?.get(req.pull);
    const entity = ctx.model?.byId?.get(req.pull);
    if (!item || !entity || (entity.state !== "open" && entity.state !== "draft")) continue;
    const currentHead = normalizedReviewHead(item, entity);
    if (req.head && currentHead !== req.head) continue;

    const lf = req.lifecycle ??= emptyLifecycle(req.requestedAt);
    if (entity.state === "open" && !item.ci && !item.readyRun && checksAllowMerge(entity) && entity.review !== "changes") {
      lf.revisionReadyAt ??= ctx.now;
    }

    const job = reviewJobByTarget.get(req.pull);
    const jobHead = job ? normalizedReviewHead({ head: job.head, revision: item.revision }, entity) : null;
    const active = job && jobHead === req.head && activeSet.has(job) && !job.parked;
    const waiting = active && job.waitingLeft > 0;
    if (active && !waiting) {
      const traveling = Boolean(job.returning || ((job.response?.phase ?? job.phase) === "traveling" && job.left));
      const inspecting = !traveling && !job.coordinationLeft && !(cognitive(job) && !sufficient(ctx, job)) && !job.left;
      req.serviceOccupationSeconds += dt;
      if (inspecting) {
        lf.inspectionStartedAt ??= ctx.now;
        req.activeInspectionSeconds += dt;
      }
      if (ctx.reviewStudy) {
        const service = { actorId: job.owner, repositoryId: req.repo, pull: req.pull, head: req.head,
          requestKey: req.key, start: ctx.now, end: ctx.now + dt, inspecting };
        ctx.reviewStudy.service?.(service);
        ctx.reviewStudy.reviewWork?.(service);
      }
      req.currentBlockers = [];
      req.primaryBlocker = null;
      continue;
    }

    const openSeats = Math.max(1, (req.approvalSeats ?? 1) - (req.satisfiedSeats ?? 0));
    req.waitingSeconds += dt;
    req.obligationWaitingSeconds = (req.obligationWaitingSeconds ?? 0) + openSeats * dt;
    let blockers;
    if (waiting) {
      blockers = ["dispatch-delay"];
    } else if (job && jobHead === req.head) {
      const currentFocus = attention(ctx, job.owner);
      blockers = (job.parked || (currentFocus && currentFocus !== job && agentJob(currentFocus)))
        ? ["competing-assignment"]
        : ["unavailable-reviewer"];
    } else {
      blockers = classifyReviewQueueBlockers(ctx, item, host, reviewerSnapshot);
    }
    const primary = blockers[0] ?? selectPrimaryReviewBlocker(blockers);
    req.currentBlockers = blockers;
    req.primaryBlocker = primary;
    req.blockerSeconds[primary] = (req.blockerSeconds[primary] ?? 0) + dt;
    req.obligationBlockerSeconds ??= {};
    req.obligationBlockerSeconds[primary] = (req.obligationBlockerSeconds[primary] ?? 0) + openSeats * dt;
    if (reviewerSnapshot.anyReviewerOnShift) {
      req.onShiftBlockerSeconds ??= {};
      req.onShiftBlockerSeconds[primary] = (req.onShiftBlockerSeconds[primary] ?? 0) + dt;
    }
    for (const code of blockers) {
      if (!req.observedBlockers.includes(code)) req.observedBlockers.push(code);
    }
    if (!req.reasons.length) req.reasons.push(primary);
  }
}

export function reconcileReviewQueue(ledger) {
  if (!ledger) return null;
  ensureIndex(ledger);
  const openPullObligations = Object.values(ledger.pulls).filter(p => p.status === "open").length;
  const openRevisions = ledger.requests.filter(r => r.status === "open").length;
  const openObligations = ledger.obligations.filter(o => o.status === "open").length;
  const unattributedObligations = ledger.requests
    .filter(r => r.status === "open" && !r.observedBlockers?.length && !r.reasons?.length && !(r.serviceOccupationSeconds > 0))
    .reduce((sum, r) => sum + Math.max(0, r.approvalSeats - (r.satisfiedSeats ?? 0)), 0);

  const buildStock = (counters, actualEnd) => {
    const expectedEnd = counters.start + counters.arrived - counters.completed - counters.withdrawn - counters.superseded;
    return {
      ...counters,
      end: actualEnd,
      expectedEnd,
      residual: actualEnd - expectedEnd,
    };
  };

  return {
    pulls: buildStock(ledger.reconciliation.pulls, openPullObligations),
    revisions: buildStock(ledger.reconciliation.revisions, openRevisions),
    obligations: buildStock(ledger.reconciliation.obligations, openObligations),
    unattributedObligations,
  };
}

export function reviewLedgerSnapshot(ledger, now) {
  if (!ledger) {
    return {
      requests: [],
      events: [],
      obligations: [],
      reconciliation: null,
      blockerSeconds: {},
      archived: null,
    };
  }
  ensureIndex(ledger);
  const blockerSeconds = { ...(ledger.archived?.blockerSeconds ?? {}) };
  const onShiftBlockerSeconds = { ...(ledger.archived?.onShiftBlockerSeconds ?? {}) };
  const obligationBlockerSeconds = { ...(ledger.archived?.obligationBlockerSeconds ?? {}) };
  const requests = ledger.requests.map(request => {
    const openAndUnreviewed = request.firstReviewAt == null && request.status === "open" && request.terminalAt == null;
    const residenceSeconds = openAndUnreviewed
      ? Math.max(0, now - request.requestedAt)
      : request.residenceSeconds;
    for (const [code, sec] of Object.entries(request.blockerSeconds ?? {}))
      blockerSeconds[code] = (blockerSeconds[code] ?? 0) + sec;
    for (const [code, sec] of Object.entries(request.onShiftBlockerSeconds ?? {}))
      onShiftBlockerSeconds[code] = (onShiftBlockerSeconds[code] ?? 0) + sec;
    for (const [code, sec] of Object.entries(request.obligationBlockerSeconds ?? {}))
      obligationBlockerSeconds[code] = (obligationBlockerSeconds[code] ?? 0) + sec;
    return {
      ...request,
      reasons: [...(request.reasons ?? [])],
      observedBlockers: [...(request.observedBlockers ?? [])],
      currentBlockers: [...(request.currentBlockers ?? [])],
      blockerSeconds: { ...(request.blockerSeconds ?? {}) },
      onShiftBlockerSeconds: { ...(request.onShiftBlockerSeconds ?? {}) },
      obligationBlockerSeconds: { ...(request.obligationBlockerSeconds ?? {}) },
      lifecycle: request.lifecycle ? { ...request.lifecycle } : emptyLifecycle(request.requestedAt),
      residenceSeconds,
      rightCensored: openAndUnreviewed,
    };
  });
  return {
    requests,
    events: ledger.events.map(ev => ({ ...ev })),
    obligations: ledger.obligations.map(ob => ({ ...ob })),
    reconciliation: reconcileReviewQueue(ledger),
    blockerSeconds,
    onShiftBlockerSeconds,
    obligationBlockerSeconds,
    archived: structuredClone(ledger.archived),
  };
}

export function restoreReviewLedger(saved, modelById = null) {
  if (!saved) return createReviewLedger();
  if (!Array.isArray(saved.requests) || !Array.isArray(saved.events))
    fail("Invalid review ledger");
  const cloned = structuredClone(saved);
  // Historical #604 saves have requests + events without obligations or reconciliation.
  // Reconstruct chronological per-pull revision state without inferring unobserved timestamps.
  if (!Array.isArray(cloned.obligations) || !cloned.reconciliation) {
    const migrated = createReviewLedger(cloned.limits);
    migrated.events = cloned.events;
    const lastIndexByPull = new Map();
    cloned.requests.forEach((raw, idx) => lastIndexByPull.set(raw.pull, idx));

    cloned.requests.forEach((raw, idx) => {
      const isLatestForPull = lastIndexByPull.get(raw.pull) === idx;
      const entity = modelById?.get?.(raw.pull) ?? null;
      const pullClosed = Boolean(entity && entity.state !== "open" && entity.state !== "draft");
      const reqHead = normalizedReviewHead(raw, entity);
      const seats = Math.max(1, Number(raw.approvalSeats ?? raw.required ?? 1));
      const matchingApprovals = cloned.events.filter(ev => {
        if (ev.pull !== raw.pull || ev.revision !== raw.revision || ev.verdict !== "approved") return false;
        const evHead = normalizedReviewHead(ev, entity);
        return evHead === reqHead;
      });
      const uniqueApprovers = [...new Set(matchingApprovals.map(ev => ev.reviewer).filter(Boolean))].slice(0, seats);
      const completed = uniqueApprovers.length >= seats;
      const inferredStatus = raw.status ?? (
        completed ? "completed" : !isLatestForPull ? "superseded" : pullClosed ? "withdrawn" : "open"
      );
      const req = {
        ...raw,
        episode: Number.isInteger(raw.episode) ? raw.episode : 0,
        status: inferredStatus,
        satisfiedSeats: raw.satisfiedSeats ?? uniqueApprovers.length,
        observedBlockers: Array.isArray(raw.observedBlockers) ? raw.observedBlockers :
          (raw.reasons ?? []).map(normalizeReviewBlockerReason).filter(Boolean),
        currentBlockers: Array.isArray(raw.currentBlockers) ? raw.currentBlockers : [],
        primaryBlocker: raw.primaryBlocker ?? null,
        blockerSeconds: raw.blockerSeconds ? { ...raw.blockerSeconds } : {},
        onShiftBlockerSeconds: raw.onShiftBlockerSeconds ? { ...raw.onShiftBlockerSeconds } : {},
        obligationBlockerSeconds: raw.obligationBlockerSeconds ? { ...raw.obligationBlockerSeconds } : {},
        waitingSeconds: Number(raw.waitingSeconds ?? 0),
        obligationWaitingSeconds: Number(raw.obligationWaitingSeconds ?? 0),
        activeInspectionSeconds: Number(raw.activeInspectionSeconds ?? 0),
        serviceOccupationSeconds: Number(raw.serviceOccupationSeconds ?? 0),
        effortSeconds: Number(raw.effortSeconds ?? 0),
        terminalAt: raw.terminalAt ?? null,
        lifecycle: raw.lifecycle ? { ...emptyLifecycle(raw.requestedAt ?? null), ...raw.lifecycle } : {
          ...emptyLifecycle(raw.requestedAt ?? null),
          firstVerdictAt: raw.firstReviewAt ?? null,
        },
      };
      migrated.requests.push(req);
      migrated.reconciliation.revisions.arrived++;
      if (req.status === "completed") {
        migrated.reconciliation.revisions.completed++;
        if (!isLatestForPull) migrated.reconciliation.revisions.invalidated++;
      } else if (req.status === "withdrawn") {
        migrated.reconciliation.revisions.withdrawn++;
      } else if (req.status === "superseded") {
        migrated.reconciliation.revisions.superseded++;
      }

      for (let i = 1; i <= seats; i++) {
        const approver = uniqueApprovers[i - 1] ?? null;
        const obStatus = approver ? "completed" : req.status === "open" ? "open" : req.status;
        migrated.obligations.push({
          id: `${req.key}#${i}`,
          requestKey: req.key,
          pull: req.pull,
          revision: req.revision,
          head: req.head,
          seatIndex: i,
          status: obStatus,
          createdAt: req.requestedAt ?? 0,
          reviewer: approver,
          satisfiedAt: approver ? (raw.firstReviewAt ?? null) : null,
          terminatedAt: !approver && obStatus !== "open" ? (raw.terminalAt ?? null) : null,
          ...(!isLatestForPull && approver ? { invalidatedAt: raw.terminalAt ?? null } : {}),
        });
        migrated.reconciliation.obligations.arrived++;
        if (obStatus === "completed") {
          migrated.reconciliation.obligations.completed++;
          if (!isLatestForPull) migrated.reconciliation.obligations.invalidated++;
        } else if (obStatus === "withdrawn") {
          migrated.reconciliation.obligations.withdrawn++;
        } else if (obStatus === "superseded") {
          migrated.reconciliation.obligations.superseded++;
        }
      }

      const prevPull = migrated.pulls[req.pull];
      if (!prevPull) {
        migrated.pulls[req.pull] = {
          pull: req.pull,
          status: req.status === "completed" ? "completed" : req.status === "open" ? "open" : (isLatestForPull ? req.status : "open"),
          firstRequestedAt: req.requestedAt ?? 0,
          latestKey: req.key,
          latestRevision: req.revision ?? 0,
          latestEpisode: req.episode ?? 0,
          reopenedCount: 0,
          completedAt: req.status === "completed" ? (raw.firstReviewAt ?? null) : null,
          terminatedAt: req.status !== "open" && req.status !== "completed" && isLatestForPull ? (raw.terminalAt ?? null) : null,
        };
        migrated.reconciliation.pulls.arrived++;
        if (migrated.pulls[req.pull].status === "completed") migrated.reconciliation.pulls.completed++;
        else if (migrated.pulls[req.pull].status === "withdrawn") migrated.reconciliation.pulls.withdrawn++;
        else if (migrated.pulls[req.pull].status === "superseded") migrated.reconciliation.pulls.superseded++;
      } else {
        prevPull.latestKey = req.key;
        prevPull.latestRevision = Math.max(prevPull.latestRevision ?? 0, req.revision ?? 0);
        prevPull.latestEpisode = Math.max(prevPull.latestEpisode ?? 0, req.episode ?? 0);
        if (prevPull.status !== "open") {
          prevPull.status = "open";
          prevPull.reopenedCount++;
          prevPull.completedAt = null;
          prevPull.terminatedAt = null;
          migrated.reconciliation.pulls.reopened++;
          migrated.reconciliation.pulls.arrived++;
        }
        if (req.status === "completed") {
          prevPull.status = "completed";
          prevPull.completedAt = raw.firstReviewAt ?? null;
          migrated.reconciliation.pulls.completed++;
        } else if (isLatestForPull && (req.status === "withdrawn" || req.status === "superseded")) {
          prevPull.status = req.status;
          prevPull.terminatedAt = raw.terminalAt ?? null;
          migrated.reconciliation.pulls[req.status]++;
        }
      }
    });
    buildIndex(migrated);
    return migrated;
  }

  // Validate conservation of restored extended ledger.
  const rec = reconcileReviewQueue(cloned);
  if (rec.pulls.residual !== 0 || rec.revisions.residual !== 0 || rec.obligations.residual !== 0)
    fail("Invalid review ledger conservation");
  buildIndex(cloned);
  return cloned;
}

