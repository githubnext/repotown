import { clamp, fail } from "../util.js";
import { CAFETERIA } from "../catalog.js";
import { calendarFor, onDuty } from "./calendar.js";
import { agentJob } from "./coding.js";
import { availableActor, investing } from "./organization.js";
import { attention } from "./board.js";

export const CLAIM_STAGES = Object.freeze([
  "eligibility",
  "availability",
  "willingness",
  "reservation",
  "consumption",
  "release",
]);

const activePayrollClaims = new WeakSet();
const releasedPayrollClaims = new WeakSet();

const inActiveMeeting = (ctx, id) => Boolean(ctx?.meeting?.people?.includes(id));
const onShift = (ctx, id) => onDuty(ctx.now, calendarFor(ctx.config, id));

/**
 * Pure human execution-interval gate shared across org projects, active jobs,
 * and pending interruption service. Never mutates state or spends capacity credit.
 */
export function canAdvanceHumanInterval(ctx, id, capacityOf = ctx?.capacity, {
  allowInvesting = false,
  allowInterruption = false,
  requireEmployed = false,
} = {}) {
  if (!id) return true;
  if (requireEmployed && ctx?.org?.actors?.get(id) && !ctx.org.actors.get(id).employed) return false;
  if (!availableActor(ctx, id)) return false;
  if (!onShift(ctx, id)) return false;
  const cap = Number(capacityOf ? capacityOf(id) : 1);
  if (!(cap > 0)) return false;
  if (inActiveMeeting(ctx, id)) return false;
  if (!allowInterruption && ctx?.minds?.get(id)?.until > ctx.now) return false;
  if (!allowInvesting && investing(ctx, id)) return false;
  return true;
}

/**
 * Pure human availability evaluation used by both board arbitration (`unavailable`)
 * and operator inspection (`paused` / `status`) so inspection queries evaluate the
 * exact same underlying resource state without side effects.
 */
export function evaluateHumanAvailability(ctx, id, {
  ready = null,
  capacityOf = ctx?.capacity,
  mode = "claim",
  arrivedCafeteria = false,
} = {}) {
  const rawCapacity = Number(capacityOf ? capacityOf(id) : 1);
  const capacityFraction = Number.isFinite(rawCapacity) ? clamp(rawCapacity, 0, 1) : 1;

  if (mode === "status") {
    if (ctx?.meeting?.action === "dinner" && ctx.meeting.diners?.includes(id)) {
      const reason = arrivedCafeteria && ctx.now < ctx.meeting.room.leave
        ? "Eating dinner"
        : "Walking to or from dinner";
      return { available: false, capacityFraction, reasonCode: "dinner", reason };
    }
    if (!onShift(ctx, id))
      return { available: false, capacityFraction, reasonCode: "off-shift", reason: "Off shift" };
    if (!(capacityFraction > 0))
      return { available: false, capacityFraction: 0, reasonCode: "unavailable-capacity", reason: "On-call recovery" };
    if (inActiveMeeting(ctx, id))
      return { available: false, capacityFraction, reasonCode: "in-meeting", reason: "In a meeting" };
    if (ctx?.minds?.get(id)?.until > ctx.now)
      return { available: false, capacityFraction, reasonCode: "interrupted", reason: "Handling an interruption" };
    return { available: true, capacityFraction, reasonCode: null, reason: null };
  }

  if (!availableActor(ctx, id))
    return { available: false, capacityFraction, reasonCode: "not-participating", reason: "Not participating" };
  if (investing(ctx, id))
    return { available: false, capacityFraction, reasonCode: "investing", reason: "Investing in community" };
  const isReady = ready ? ready(id) : capacityFraction > 0;
  if (!isReady)
    return { available: false, capacityFraction, reasonCode: "unavailable-capacity", reason: "Waiting for a safe stop" };
  if (!onShift(ctx, id))
    return { available: false, capacityFraction, reasonCode: "off-shift", reason: "Off shift" };
  if (ctx?.minds?.get(id)?.until > ctx.now)
    return { available: false, capacityFraction, reasonCode: "interrupted", reason: "Handling an interruption" };
  if (inActiveMeeting(ctx, id))
    return { available: false, capacityFraction, reasonCode: "in-meeting", reason: "In a meeting" };
  const doing = attention(ctx, id);
  if (doing && agentJob(doing))
    return { available: false, capacityFraction, reasonCode: "steering-agent", reason: "Steering an agent" };
  return { available: true, capacityFraction, reasonCode: null, reason: null };
}

export function pausedHumanReason(ctx, id, host) {
  const arrivedCafeteria = Boolean(
    ctx?.meeting?.action === "dinner" &&
    ctx.meeting.diners?.includes(id) &&
    host?.arrived?.(id, CAFETERIA),
  );
  return evaluateHumanAvailability(ctx, id, {
    capacityOf: host?.capacity ?? ctx?.capacity,
    mode: "status",
    arrivedCafeteria,
  }).reason;
}

/**
 * Pure three-stage pre-reservation evaluation:
 * 1. Eligibility -> 2. Availability -> 3. Willingness.
 * Never mutates resource state or consumes random draws.
 */
export function evaluateClaimStages({ eligibility, availability, willingness }) {
  const elig = typeof eligibility === "function" ? eligibility() : eligibility;
  if (elig && elig.ok === false) {
    return {
      claimable: false,
      stage: "eligibility",
      reasonCode: elig.reasonCode ?? "ineligible",
      reason: elig.reason ?? "Ineligible",
    };
  }
  const avail = typeof availability === "function" ? availability() : availability;
  if (avail && avail.ok === false) {
    return {
      claimable: false,
      stage: "availability",
      reasonCode: avail.reasonCode ?? "unavailable",
      reason: avail.reason ?? "Unavailable",
    };
  }
  const will = typeof willingness === "function" ? willingness() : willingness;
  if (will && will.ok === false) {
    return {
      claimable: false,
      stage: "willingness",
      reasonCode: will.reasonCode ?? "unwilling",
      reason: will.reason ?? "Below willingness threshold",
    };
  }
  return { claimable: true, stage: "claimable", reasonCode: null, reason: null };
}

export function reservePayrollClaim(payroll, job) {
  if (!payroll || !job) fail("Missing payroll claim");
  if (releasedPayrollClaims.has(job)) fail("Cannot re-reserve a released claim");
  if (activePayrollClaims.has(job)) return false;
  const pay = Number(job.pay ?? 0);
  if (!Number.isSafeInteger(pay) || pay < 0) fail("Invalid claim payroll amount");
  if (payroll.available < pay) fail("Insufficient available payroll for reservation");
  payroll.available -= pay;
  payroll.reserved += pay;
  activePayrollClaims.add(job);
  return true;
}

export function releasePayrollClaim(payroll, job, valid) {
  if (!payroll || !job) fail("Missing payroll claim");
  if (releasedPayrollClaims.has(job)) {
    if (valid) fail("Cannot charge an already released reservation");
    return false;
  }
  const pay = Number(job.pay ?? 0);
  if (!Number.isSafeInteger(pay) || pay < 0 || payroll.reserved < pay)
    fail("Invalid reserved payroll release");
  payroll.reserved -= pay;
  if (valid) payroll.paid += pay;
  else if (payroll.period === job.period) payroll.available += pay;
  else payroll.expired += pay;
  activePayrollClaims.delete(job);
  releasedPayrollClaims.add(job);
  return true;
}

/**
 * Owner-agnostic bounded capacity claim ledger enforcing Section 5.2 invariants:
 * - Exclusive / capacity-bounded simultaneous claims
 * - Reserve reduces available capacity exactly once
 * - Interruption preserves completed effort
 * - Cancellation releases the exact reservation once
 * - Completion cannot charge an already-released reservation
 * - Pure side-effect-free availability queries
 * - Serializable reservation identities across save/restore
 */
export function createResourceClaimLedger(totalCapacity = 1, { exclusive = false } = {}) {
  if (!Number.isFinite(totalCapacity) || totalCapacity < 0)
    fail("Invalid resource capacity");
  return {
    version: 1,
    totalCapacity,
    exclusive: Boolean(exclusive),
    reservedCapacity: 0,
    active: {},
    settled: {},
  };
}

export function queryResourceAvailability(ledger, amount = 1, { excludeClaimId = null } = {}) {
  if (!ledger || !Number.isFinite(amount) || amount < 0)
    return { available: false, remaining: 0, reasonCode: "invalid-request", reason: "Invalid capacity request" };
  const remaining = Math.max(0, ledger.totalCapacity - ledger.reservedCapacity);
  const hasActiveHolder = Object.values(ledger.active)
    .some(claim => !claim.capacitySuspended && claim.id !== excludeClaimId);
  if (ledger.exclusive && hasActiveHolder && amount > 0)
    return { available: false, remaining, reasonCode: "exclusive-occupied", reason: "Work slot occupied" };
  if (amount > remaining + 1e-12)
    return { available: false, remaining, reasonCode: "insufficient-capacity", reason: "Insufficient capacity" };
  return { available: true, remaining, reasonCode: null, reason: null };
}

export function reserveResourceClaim(ledger, { id, owner = null, target = null, amount = 1, at = 0 }) {
  if (!ledger || typeof id !== "string" || !id) fail("Invalid reservation id");
  if (!Number.isFinite(amount) || amount < 0) fail("Invalid reservation amount");
  if (Object.hasOwn(ledger.settled, id))
    return { ok: false, reasonCode: "already-released", reason: "Reservation already released" };
  if (Object.hasOwn(ledger.active, id))
    return { ok: true, idempotent: true, claim: structuredClone(ledger.active[id]) };
  const check = queryResourceAvailability(ledger, amount);
  if (!check.available)
    return { ok: false, reasonCode: check.reasonCode, reason: check.reason };
  const claim = {
    id,
    owner,
    target,
    amount,
    reservedAt: at,
    consumedEffort: 0,
    status: "active",
    interruptedAt: null,
  };
  ledger.active[id] = claim;
  ledger.reservedCapacity = Math.min(ledger.totalCapacity, ledger.reservedCapacity + amount);
  return { ok: true, idempotent: false, claim: structuredClone(claim) };
}

export function interruptResourceClaim(ledger, id, { at = 0, reason = "interrupted", releaseCapacity = false } = {}) {
  const claim = ledger?.active?.[id];
  if (!claim) return { ok: false, reasonCode: "unknown-claim", reason: "Unknown active reservation" };
  claim.status = "interrupted";
  claim.interruptedAt = at;
  claim.interruptionReason = reason;
  if (releaseCapacity && !claim.capacitySuspended) {
    ledger.reservedCapacity = Math.max(0, ledger.reservedCapacity - claim.amount);
    claim.capacitySuspended = true;
  }
  return { ok: true, claim: structuredClone(claim) };
}

export function resumeResourceClaim(ledger, id, { at = 0 } = {}) {
  const claim = ledger?.active?.[id];
  if (!claim) return { ok: false, reasonCode: "unknown-claim", reason: "Unknown active reservation" };
  if (claim.capacitySuspended) {
    const check = queryResourceAvailability(ledger, claim.amount, { excludeClaimId: id });
    if (!check.available) return { ok: false, reasonCode: check.reasonCode, reason: check.reason };
    ledger.reservedCapacity = Math.min(ledger.totalCapacity, ledger.reservedCapacity + claim.amount);
    delete claim.capacitySuspended;
  }
  claim.status = "active";
  claim.resumedAt = at;
  return { ok: true, claim: structuredClone(claim) };
}

export function consumeResourceClaim(ledger, id, effort = 0) {
  if (ledger?.settled && Object.hasOwn(ledger.settled, id))
    fail("Cannot consume or complete an already released reservation");
  const claim = ledger?.active?.[id];
  if (!claim) fail("Unknown active reservation");
  if (!Number.isFinite(effort) || effort < 0) fail("Invalid consumed effort");
  claim.consumedEffort += effort;
  return structuredClone(claim);
}

export function releaseResourceClaim(ledger, id, { valid = false, reason = valid ? "completed" : "cancelled", at = 0 } = {}) {
  if (!ledger || typeof id !== "string" || !id) fail("Invalid reservation id");
  if (Object.hasOwn(ledger.settled, id)) {
    if (valid && ledger.settled[id].status !== "completed")
      fail("Cannot charge an already released reservation");
    return { ok: false, idempotent: true, settled: structuredClone(ledger.settled[id]) };
  }
  const claim = ledger.active[id];
  if (!claim) return { ok: false, reasonCode: "unknown-claim", reason: "Unknown active reservation" };
  if (!claim.capacitySuspended)
    ledger.reservedCapacity = Math.max(0, ledger.reservedCapacity - claim.amount);
  delete ledger.active[id];
  const record = {
    id: claim.id,
    owner: claim.owner,
    target: claim.target,
    amount: claim.amount,
    reservedAt: claim.reservedAt,
    releasedAt: at,
    consumedEffort: claim.consumedEffort,
    status: valid ? "completed" : "cancelled",
    reason,
  };
  ledger.settled[id] = record;
  const keys = Object.keys(ledger.settled);
  if (keys.length > 512) delete ledger.settled[keys[0]];
  return { ok: true, idempotent: false, settled: structuredClone(record) };
}

export function restoreResourceClaimLedger(saved) {
  if (!saved) return createResourceClaimLedger(1);
  if (saved.version !== 1 || !Number.isFinite(saved.totalCapacity) || saved.totalCapacity < 0 ||
      !Number.isFinite(saved.reservedCapacity) || saved.reservedCapacity < 0 ||
      saved.reservedCapacity > saved.totalCapacity + 1e-9 ||
      typeof saved.active !== "object" || saved.active === null || Array.isArray(saved.active) ||
      typeof saved.settled !== "object" || saved.settled === null || Array.isArray(saved.settled))
    fail("Invalid saved resource claim ledger");
  let sum = 0;
  for (const [id, claim] of Object.entries(saved.active)) {
    if (claim?.id !== id || !Number.isFinite(claim.amount) || claim.amount < 0 ||
        !Number.isFinite(claim.consumedEffort) || claim.consumedEffort < 0)
      fail("Invalid saved active resource claim");
    if (!claim.capacitySuspended) sum += claim.amount;
  }
  if (Math.abs(sum - saved.reservedCapacity) > 1e-9)
    fail("Saved resource claim capacity mismatch");
  return structuredClone(saved);
}
