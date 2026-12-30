import { checksAllowMerge } from "../checks.js";
import { fail } from "../util.js";
import { cognitive, sufficient } from "./flow.js";
import { developer } from "./settings.js";
import { reviewerExclusion } from "./review-requirements.js";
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
      terminalRequests: 0,
      terminalObligations: 0,
      events: 0,
      residenceSeconds: 0,
      waitingSeconds: 0,
      activeInspectionSeconds: 0,
      serviceOccupationSeconds: 0,
      effortSeconds: 0,
      blockerSeconds: {},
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
    terminalRequests: 0,
    terminalObligations: 0,
    events: 0,
    residenceSeconds: 0,
    waitingSeconds: 0,
    activeInspectionSeconds: 0,
    serviceOccupationSeconds: 0,
    effortSeconds: 0,
    blockerSeconds: {},
  };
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
          ledger.archived.activeInspectionSeconds += req.activeInspectionSeconds ?? 0;
          ledger.archived.serviceOccupationSeconds += req.serviceOccupationSeconds ?? 0;
          for (const [code, sec] of Object.entries(req.blockerSeconds ?? {}))
            ledger.archived.blockerSeconds[code] = (ledger.archived.blockerSeconds[code] ?? 0) + sec;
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
        buildIndex(ledger);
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

export function reviewRequestKey(pullId, revision, head) {
  return JSON.stringify([pullId, revision, head]);
}

export function findReviewRequest(ledger, pullId, revision, head) {
  if (!ledger || !pullId) return null;
  const idx = ensureIndex(ledger);
  if (revision !== undefined && head !== undefined) {
    return idx.byKey.get(reviewRequestKey(pullId, revision, head)) ?? null;
  }
  const list = idx.byPull.get(pullId);
  return list?.at(-1) ?? null;
}

export function recordReviewRequest(ledger, ctx, pull, reason = null) {
  if (!ledger || !ctx || !pull) return null;
  const entity = ctx.model?.byId?.get(pull.id);
  if (!entity || entity.kind !== "pull") return null;
  const idx = ensureIndex(ledger);
  const revision = Number.isInteger(pull.revision) ? pull.revision : 0;
  const head = text(pull.head) ?? text(entity.head) ?? `r${revision}`;
  const key = reviewRequestKey(pull.id, revision, head);
  const existing = idx.byKey.get(key);
  if (existing) {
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
    waitingSeconds: 0,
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
      reopenedCount: 0,
      completedAt: null,
      terminatedAt: null,
    };
    ledger.reconciliation.pulls.arrived++;
  } else {
    pullState.latestKey = key;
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

export function recordReviewLifecycle(ledger, ctx, pull, stage, { reason = null } = {}) {
  if (!ledger || !ctx || !pull) return null;
  const revision = Number.isInteger(pull.revision) ? pull.revision : 0;
  const entity = ctx.model?.byId?.get(pull.id);
  const head = text(pull.head) ?? text(entity?.head) ?? `r${revision}`;
  const req = findReviewRequest(ledger, pull.id, revision, head);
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
  if (reason && !req.reasons.includes(reason)) req.reasons.push(reason);
  return req;
}

function freezeResidenceIfUnreviewed(req, now) {
  if (req.firstReviewAt == null && req.terminalAt == null) {
    req.residenceSeconds = Math.max(0, now - req.requestedAt);
  }
  req.terminalAt ??= now;
}

export function recordReviewEvent(ledger, ctx, pull, owner, verdict, effortSeconds = 0) {
  if (!ledger || !ctx || !pull) return null;
  const request = recordReviewRequest(ledger, ctx, pull);
  const normalizedVerdict = text(verdict);
  const reviewer = text(owner);
  const effort = Math.max(0, Number(effortSeconds) || 0);
  const event = {
    at: ctx.now,
    pull: pull.id,
    revision: Number.isInteger(pull.revision) ? pull.revision : 0,
    head: text(pull.head) ?? text(ctx.model?.byId?.get(pull.id)?.head),
    reviewer,
    verdict: normalizedVerdict,
    effortSeconds: effort,
  };
  ledger.events.push(event);

  if (request) {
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
          if (obligations.every(ob => ob.status === "completed")) {
            request.status = "completed";
            request.terminalAt ??= ctx.now;
            lf.quorumReachedAt ??= ctx.now;
            ledger.reconciliation.revisions.completed++;
            const pullState = ledger.pulls[pull.id];
            if (pullState && pullState.status === "open") {
              pullState.status = "completed";
              pullState.completedAt = ctx.now;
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
export function classifyReviewQueueBlockers(ctx, item, host = null) {
  if (!ctx || !item) return ["dispatch-delay"];
  const entity = ctx.model?.byId?.get(item.id);
  if (!entity) return ["dispatch-delay"];
  const codes = new Set();

  if (entity.state === "draft") codes.add("draft-state");
  if (item.ci || item.readyRun || !checksAllowMerge(entity)) codes.add("ci-prerequisites");
  if (entity.review === "changes" || item.failedCheck || item.staleContract ||
      item.architecture?.stale || (item.bugs ?? []).some(b => b.blocking && b.found))
    codes.add("awaiting-revision");
  if (ctx.discussion?.target === item.id && !["accepted", "implementing"].includes(ctx.discussion.state))
    codes.add("awaiting-clarification");
  for (const job of ctx.jobs?.values() ?? []) {
    if (job.target === item.id && job.phase === "ask") codes.add("awaiting-clarification");
  }
  if (item.offerAt != null && (ctx.now < item.offerAt || item.botState === "pending"))
    codes.add("pending-offer");

  // If no global PR gate blocks review, inspect reviewer candidates.
  const reviewRoster = new Set();
  for (const book of ctx.books?.values() ?? []) {
    if (!book.enabled) continue;
    if (book.rules?.some(r => r.action?.id === "review")) {
      for (const d of book.developers) reviewRoster.add(d.id);
    }
  }
  if (!reviewRoster.size) for (const id of ctx.roster?.() ?? []) reviewRoster.add(id);

  let qualifiedEligibleCount = 0;
  let availableEligibleCount = 0;
  const capacityOf = host?.capacity ?? ctx.capacity ?? (() => 1);
  const briefed = (rId) => (ctx.reports ?? []).some(
    r => r.key === item.key && r.head === item.head && r.to?.includes(rId) && r.expires > ctx.now,
  );
  const authorEntity = item.author ? ctx.model?.byId?.get(item.author) : null;
  const authorTeam = authorEntity?.kind === "person" ? developer(ctx.config, item.author)?.team : null;

  for (const rId of reviewRoster) {
    const dev = developer(ctx.config, rId);
    const exclusion = reviewerExclusion(item, rId);
    if (exclusion) {
      codes.add(normalizeReviewBlockerReason(exclusion));
      continue;
    }
    if (dev.skills && dev.skills[item.domain] == null) {
      codes.add("missing-qualification");
      continue;
    }
    if (authorTeam && authorTeam !== dev.team && !briefed(rId)) {
      codes.add("team-briefing");
      continue;
    }
    qualifiedEligibleCount++;

    const avail = evaluateHumanAvailability(ctx, rId, { capacityOf });
    if (!avail.available) {
      codes.add(avail.reasonCode === "steering-agent" ? "competing-assignment" : "unavailable-reviewer");
      continue;
    }
    const hasActivePersonal = [...(ctx.jobs?.values() ?? [])].some(j => j.owner === rId && !j.parked && j.action !== "delegate");
    if (hasActivePersonal) {
      codes.add("competing-assignment");
      continue;
    }
    availableEligibleCount++;

    const lastBlocker = ctx.humanAccounting?.lastBlockers?.[rId];
    const mapped = normalizeReviewBlockerReason(lastBlocker);
    if (mapped) codes.add(mapped);
  }

  if (qualifiedEligibleCount > 0) {
    // Structural exclusions on some reviewers did not prevent all reviewers; keep structural
    // exclusions as secondary only if no reviewer was available, or retain all observed blockers.
    const reviewPay = ctx.config?.reviewCoins ?? 0;
    if (ctx.payroll && reviewPay > ctx.payroll.available) codes.add("payroll-limitation");
    if (availableEligibleCount > 0 && codes.size === 0) codes.add("dispatch-delay");
  } else if (codes.size === 0) {
    codes.add("missing-qualification");
  }

  if (codes.size === 0) codes.add("dispatch-delay");

  // Order deterministically by REVIEW_BLOCKER_CATEGORIES; if qualifiedEligibleCount > 0,
  // prioritize operational/capacity blockers ahead of individual peer exclusions so a single
  // excluded author does not mask why eligible reviewers waited.
  const ordered = REVIEW_BLOCKER_CATEGORIES.filter(c => codes.has(c));
  if (qualifiedEligibleCount > 0) {
    const nonExclusion = ordered.filter(c => c !== "contributor-exclusion" && c !== "previous-review" && c !== "missing-qualification");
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

  const activeSet = new Set(activeJobs);
  const reviewJobByTarget = new Map();
  for (const job of ctx.jobs?.values() ?? []) {
    if (job.action === "review") reviewJobByTarget.set(job.target, job);
  }

  for (const req of ledger.requests) {
    if (req.status !== "open") continue;
    const item = ctx.items?.get(req.pull);
    const entity = ctx.model?.byId?.get(req.pull);
    if (!item || !entity || (entity.state !== "open" && entity.state !== "draft")) continue;
    if (item.head && req.head && item.head !== req.head) continue;

    const lf = req.lifecycle ??= emptyLifecycle(req.requestedAt);
    if (entity.state === "open" && !item.ci && !item.readyRun && checksAllowMerge(entity) && entity.review !== "changes") {
      lf.revisionReadyAt ??= ctx.now;
    }

    const job = reviewJobByTarget.get(req.pull);
    if (job && job.head === req.head && activeSet.has(job) && !job.parked) {
      const traveling = Boolean(job.returning || ((job.response?.phase ?? job.phase) === "traveling" && job.left));
      const inspecting = !traveling && !(cognitive(job) && !sufficient(ctx, job)) && !job.left;
      req.serviceOccupationSeconds += dt;
      if (inspecting) {
        lf.inspectionStartedAt ??= ctx.now;
        req.activeInspectionSeconds += dt;
      }
      req.currentBlockers = [];
      req.primaryBlocker = null;
      continue;
    }

    req.waitingSeconds += dt;
    let blockers;
    if (job && job.head === req.head) {
      blockers = job.parked ? ["competing-assignment"] : ["unavailable-reviewer"];
    } else {
      blockers = classifyReviewQueueBlockers(ctx, item, host);
    }
    const primary = blockers[0] ?? selectPrimaryReviewBlocker(blockers);
    req.currentBlockers = blockers;
    req.primaryBlocker = primary;
    req.blockerSeconds[primary] = (req.blockerSeconds[primary] ?? 0) + dt;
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
  const requests = ledger.requests.map(request => {
    const openAndUnreviewed = request.firstReviewAt == null && request.status === "open" && request.terminalAt == null;
    const residenceSeconds = openAndUnreviewed
      ? Math.max(0, now - request.requestedAt)
      : request.residenceSeconds;
    for (const [code, sec] of Object.entries(request.blockerSeconds ?? {}))
      blockerSeconds[code] = (blockerSeconds[code] ?? 0) + sec;
    return {
      ...request,
      reasons: [...(request.reasons ?? [])],
      observedBlockers: [...(request.observedBlockers ?? [])],
      currentBlockers: [...(request.currentBlockers ?? [])],
      blockerSeconds: { ...(request.blockerSeconds ?? {}) },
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
    archived: structuredClone(ledger.archived),
  };
}

export function restoreReviewLedger(saved) {
  if (!saved) return createReviewLedger();
  if (!Array.isArray(saved.requests) || !Array.isArray(saved.events))
    fail("Invalid review ledger");
  const cloned = structuredClone(saved);
  // Historical #604 saves have requests + events without obligations or reconciliation.
  // Reconstruct exact state without inferring unobserved lifecycle timestamps.
  if (!Array.isArray(cloned.obligations) || !cloned.reconciliation) {
    const migrated = createReviewLedger(cloned.limits);
    migrated.events = cloned.events;
    for (const raw of cloned.requests) {
      const seats = Math.max(1, Number(raw.approvalSeats ?? raw.required ?? 1));
      const matchingApprovals = cloned.events.filter(
        ev => ev.pull === raw.pull && ev.revision === raw.revision && ev.head === raw.head && ev.verdict === "approved",
      );
      const uniqueApprovers = [...new Set(matchingApprovals.map(ev => ev.reviewer).filter(Boolean))].slice(0, seats);
      const completed = uniqueApprovers.length >= seats;
      const req = {
        ...raw,
        status: raw.status ?? (completed ? "completed" : "open"),
        satisfiedSeats: raw.satisfiedSeats ?? uniqueApprovers.length,
        observedBlockers: Array.isArray(raw.observedBlockers) ? raw.observedBlockers :
          (raw.reasons ?? []).map(normalizeReviewBlockerReason).filter(Boolean),
        currentBlockers: Array.isArray(raw.currentBlockers) ? raw.currentBlockers : [],
        primaryBlocker: raw.primaryBlocker ?? null,
        blockerSeconds: raw.blockerSeconds ? { ...raw.blockerSeconds } : {},
        waitingSeconds: Number(raw.waitingSeconds ?? 0),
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
      if (req.status === "completed") migrated.reconciliation.revisions.completed++;
      else if (req.status === "withdrawn") migrated.reconciliation.revisions.withdrawn++;
      else if (req.status === "superseded") migrated.reconciliation.revisions.superseded++;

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
        });
        migrated.reconciliation.obligations.arrived++;
        if (obStatus === "completed") migrated.reconciliation.obligations.completed++;
        else if (obStatus === "withdrawn") migrated.reconciliation.obligations.withdrawn++;
        else if (obStatus === "superseded") migrated.reconciliation.obligations.superseded++;
      }

      if (!migrated.pulls[req.pull]) {
        migrated.pulls[req.pull] = {
          pull: req.pull,
          status: req.status,
          firstRequestedAt: req.requestedAt ?? 0,
          latestKey: req.key,
          reopenedCount: 0,
          completedAt: req.status === "completed" ? (raw.firstReviewAt ?? null) : null,
          terminatedAt: req.status !== "open" && req.status !== "completed" ? (raw.terminalAt ?? null) : null,
        };
        migrated.reconciliation.pulls.arrived++;
        if (req.status === "completed") migrated.reconciliation.pulls.completed++;
        else if (req.status === "withdrawn") migrated.reconciliation.pulls.withdrawn++;
        else if (req.status === "superseded") migrated.reconciliation.pulls.superseded++;
      }
    }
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

