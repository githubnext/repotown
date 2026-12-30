import { fail } from "../util.js";

export function createReviewLedger() {
  return {
    requests: [],
    events: [],
    time: Object.create(null),
  };
}

function text(value) {
  return typeof value === "string" && value ? value : null;
}

export function recordReviewRequest(ledger, ctx, pull, reason = null) {
  if (!ledger || !ctx || !pull) return null;
  const entity = ctx.model.byId.get(pull.id);
  if (!entity || entity.kind !== "pull") return null;
  const revision = Number.isInteger(pull.revision) ? pull.revision : 0;
  const head = text(pull.head) ?? text(entity.head) ?? `r${revision}`;
  const key = JSON.stringify([pull.id, revision, head]);
  const existing = ledger.requests.find(row => row.key === key);
  if (existing) {
    if (reason && !existing.reasons.includes(reason)) existing.reasons.push(reason);
    return existing;
  }
  const row = {
    key,
    pull: pull.id,
    revision,
    head,
    requestedAt: ctx.now,
    author: text(pull.author) ?? text(entity.author),
    repo: text(entity.repo) ?? text(ctx.model.name),
    required: Number(pull.humanGoal ?? pull.required ?? 0),
    approvalSeats: Number(pull.humanGoal ?? pull.required ?? 0),
    reasons: reason ? [reason] : [],
    residenceSeconds: 0,
  };
  ledger.requests.push(row);
  return row;
}

export function recordReviewEvent(ledger, ctx, pull, owner, verdict, effortSeconds = 0) {
  if (!ledger || !ctx || !pull) return null;
  const request = recordReviewRequest(ledger, ctx, pull);
  const event = {
    at: ctx.now,
    pull: pull.id,
    revision: Number.isInteger(pull.revision) ? pull.revision : 0,
    head: text(pull.head) ?? text(ctx.model.byId.get(pull.id)?.head),
    reviewer: text(owner),
    verdict: text(verdict),
    effortSeconds: Math.max(0, Number(effortSeconds) || 0),
  };
  ledger.events.push(event);
  if (request) request.residenceSeconds = Math.max(0, ctx.now - request.requestedAt);
  if (owner) {
    const row = ledger.time[owner] ?? { scheduledSeconds: 0, activeSeconds: 0, idleSeconds: 0, blockedSeconds: 0, overlapSeconds: 0 };
    row.activeSeconds += event.effortSeconds;
    ledger.time[owner] = row;
  }
  return event;
}

export function recordScheduledTime(ledger, owner, durationSeconds, state, overlapSeconds = 0) {
  if (!ledger || !text(owner) || !Number.isFinite(durationSeconds) || durationSeconds < 0) return;
  const row = ledger.time[owner] ?? { scheduledSeconds: 0, activeSeconds: 0, idleSeconds: 0, blockedSeconds: 0, overlapSeconds: 0 };
  row.scheduledSeconds += durationSeconds;
  if (state === "idle") row.idleSeconds += durationSeconds;
  else if (state === "blocked") row.blockedSeconds += durationSeconds;
  else row.activeSeconds += durationSeconds;
  row.overlapSeconds += Math.max(0, Number(overlapSeconds) || 0);
  ledger.time[owner] = row;
}

export function reviewLedgerSnapshot(ledger, now) {
  if (!ledger) return { requests: [], events: [], time: [] };
  for (const request of ledger.requests) {
    if (!request.completedAt) request.residenceSeconds = Math.max(0, now - request.requestedAt);
  }
  return {
    requests: structuredClone(ledger.requests),
    events: structuredClone(ledger.events),
    time: Object.entries(ledger.time).map(([person, row]) => ({ person, ...structuredClone(row) }))
      .sort((a, b) => a.person.localeCompare(b.person)),
  };
}

export function restoreReviewLedger(saved) {
  if (!saved) return createReviewLedger();
  if (!Array.isArray(saved.requests) || !Array.isArray(saved.events) || typeof saved.time !== "object")
    fail("Invalid review ledger");
  return {
    requests: structuredClone(saved.requests),
    events: structuredClone(saved.events),
    time: structuredClone(saved.time),
  };
}
