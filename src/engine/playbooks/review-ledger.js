import { fail } from "../util.js";

export function createReviewLedger() {
  return {
    requests: [],
    events: [],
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
  const approvalSeats = Number(pull.humanGoal ?? pull.required ?? 0);
  if (!Number.isFinite(approvalSeats) || approvalSeats < 1) return null;
  const row = {
    key,
    pull: pull.id,
    revision,
    head,
    requestedAt: ctx.now,
    author: text(pull.author) ?? text(entity.author),
    repo: text(entity.repo) ?? text(ctx.model.name),
    required: approvalSeats,
    approvalSeats,
    reasons: reason ? [reason] : [],
    residenceSeconds: 0,
    firstReviewAt: null,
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
  if (request && request.firstReviewAt == null) {
    request.firstReviewAt = ctx.now;
    request.residenceSeconds = Math.max(0, ctx.now - request.requestedAt);
  }
  return event;
}

export function reviewLedgerSnapshot(ledger, now) {
  if (!ledger) return { requests: [], events: [] };
  return {
    requests: ledger.requests.map(request => ({
      ...structuredClone(request),
      residenceSeconds: request.firstReviewAt == null
        ? Math.max(0, now - request.requestedAt)
        : request.residenceSeconds,
      rightCensored: request.firstReviewAt == null,
    })),
    events: structuredClone(ledger.events),
  };
}

export function restoreReviewLedger(saved) {
  if (!saved) return createReviewLedger();
  if (!Array.isArray(saved.requests) || !Array.isArray(saved.events))
    fail("Invalid review ledger");
  return {
    requests: structuredClone(saved.requests),
    events: structuredClone(saved.events),
  };
}
