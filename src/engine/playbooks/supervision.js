import { effectiveSupervisionCapacity } from "../developer-model.js";
import { agentJob, inCoding } from "./coding.js";
import { developer } from "./settings.js";

// CI holds a physical slot but needs no human intervention. A clarification
// or verification waiting for its owner still contributes to demand.
function demandFor(ctx, id, sessions) {
  const person = developer(ctx.config, id);
  const waiting = sessions.filter(job => job.phase === "ci").length;
  const activeAgentSessions = sessions.length - waiting;
  const capacity = effectiveSupervisionCapacity(activeAgentSessions, person.supervisionCapacity, person.coordinationTooling);
  return { ...capacity, sessions, waiting, activeAgentSessions };
}

export function supervisionDemand(ctx, id) {
  const sessions = [...(ctx.jobs?.values() ?? [])].filter(job => job.owner === id && agentJob(job));
  return demandFor(ctx, id, sessions);
}

// Observe only the intervals represented by supervision counters. This is not
// a general human-occupancy or productivity ledger.
export function observeSupervisionIntervals(ctx, active, dt) {
  const byOwner = new Map();
  for (const job of ctx.jobs.values()) if (agentJob(job)) {
    if (!byOwner.has(job.owner)) byOwner.set(job.owner, []);
    byOwner.get(job.owner).push(job);
  }
  const activeJobs = new Set(active);
  return [...byOwner].map(([id, sessions]) => {
    const { supervisionLoad, saturated } = demandFor(ctx, id, sessions);
    return {
      id, sessions: sessions.map(job => ({
        job,
        unattended: job.phase !== "ci" && !activeJobs.has(job),
        agentExecution: job.phase !== "ci" && activeJobs.has(job) && inCoding(job),
      })),
      supervisionLoad,
      loadSeconds: supervisionLoad * dt,
      overloadSeconds: saturated ? dt : 0,
    };
  });
}

export function accountSupervision(ctx, active, dt) {
  for (const { id, sessions, supervisionLoad, loadSeconds, overloadSeconds } of observeSupervisionIntervals(ctx, active, dt)) {
    ctx.implementationStudy?.sessionInterval?.(id, dt, sessions.length,
      sessions.filter(s => s.agentExecution).length, overloadSeconds);
    const state = ctx.org.actors.get(id).developerProfile.supervision;
    state.loadSeconds += loadSeconds;
    state.peakLoad = Math.max(state.peakLoad, supervisionLoad);
    state.overloadSeconds += overloadSeconds;
    for (const { job, unattended, agentExecution } of sessions) {
      if (job.phase === "ci") continue;
      if (unattended) {
        state.unattendedSeconds += dt;
        continue;
      }
      if (agentExecution) {
        state.agentSeconds += dt;
        continue;
      }
      if (job.steeringRequestedAt != null) {
        state.steeringDelays.push(ctx.now - job.steeringRequestedAt);
        if (state.steeringDelays.length > 256) state.steeringDelays.shift();
        delete job.steeringRequestedAt;
      }
    }
  }
}

export function supervisionMetrics(ctx, id, state) {
  const { sessions, waiting, activeAgentSessions, supervisionLoad, effectiveCapacity } = supervisionDemand(ctx, id);
  const elapsed = ctx.now - state.since;
  const delays = [...state.steeringDelays].sort((a, b) => a - b);
  return {
    activeAgentSessions, waitingSessions: waiting,
    blockedSessions: sessions.filter(job => job.steeringRequestedAt != null).length,
    completedSessions: state.completed, abandonedSessions: state.abandoned,
    effectiveCapacity, instantaneousLoad: supervisionLoad,
    timeWeightedMeanLoad: elapsed ? state.loadSeconds / elapsed : 0, peakLoad: state.peakLoad,
    overloadSeconds: state.overloadSeconds, overloadFraction: elapsed ? state.overloadSeconds / elapsed : 0,
    supervisionHours: state.steeringSeconds / 3600, reconstructionHours: state.reconstructionSeconds / 3600,
    humanEngineeringHours: state.humanSeconds / 3600, reworkHours: state.reworkSeconds / 3600,
    unattendedSessionHours: state.unattendedSeconds / 3600, agentExecutionHours: state.agentSeconds / 3600,
    steeringLatencyP95: delays[Math.ceil(delays.length * .95) - 1] ?? null,
    verificationBacklog: sessions.filter(job => job.phase === "verify").length,
  };
}
