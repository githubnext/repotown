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

const payrollStateByLedger = new WeakMap();

function payrollClaimState(payroll, jobs = null) {
  let state = payrollStateByLedger.get(payroll);
  if (!state) {
    state = { activeSeats: new Set(), settledJobs: new WeakSet() };
    if (jobs instanceof Map) {
      for (const seatKey of jobs.keys()) state.activeSeats.add(seatKey);
    }
    payrollStateByLedger.set(payroll, state);
  }
  return state;
}

export function reservePayrollClaim(payroll, job, jobs = null) {
  if (!payroll || !job) fail("Missing payroll claim");
  const state = payrollClaimState(payroll, jobs);
  if (state.settledJobs.has(job)) fail("Cannot re-reserve a released claim");
  const seatKey = job.seat ?? null;
  if (seatKey && state.activeSeats.has(seatKey)) return false;
  const pay = Number(job.pay ?? 0);
  if (!Number.isSafeInteger(pay) || pay < 0) fail("Invalid claim payroll amount");
  if (payroll.available < pay) fail("Insufficient available payroll for reservation");
  payroll.available -= pay;
  payroll.reserved += pay;
  if (seatKey) state.activeSeats.add(seatKey);
  return true;
}

export function releasePayrollClaim(payroll, job, valid, jobs = null) {
  if (!payroll || !job) fail("Missing payroll claim");
  const state = payrollClaimState(payroll, jobs);
  if (state.settledJobs.has(job)) {
    if (valid) fail("Cannot charge an already released reservation");
    return false;
  }
  const seatKey = job.seat ?? null;
  const pay = Number(job.pay ?? 0);
  if (!Number.isSafeInteger(pay) || pay < 0 || payroll.reserved < pay)
    fail("Invalid reserved payroll release");
  payroll.reserved -= pay;
  if (valid) payroll.paid += pay;
  else if (payroll.period === job.period) payroll.available += pay;
  else payroll.expired += pay;
  if (seatKey) state.activeSeats.delete(seatKey);
  state.settledJobs.add(job);
  return true;
}
