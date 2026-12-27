import { fail } from "../util.js";
import { seat } from "./board.js";
import { known, MINUTE } from "./quality.js";
import { DAY, WEEK, HOUR } from "./settings.js";

export function scheduledSeconds(now) {
  const day = Math.floor(now % WEEK / DAY);
  return (Math.floor(now / WEEK) * 5 + Math.min(day, 5)) * 8 * HOUR +
    (day < 5 ? Math.min(8 * HOUR, Math.max(0, now % DAY - 9 * HOUR)) : 0);
}

// Switch clocks on lifecycle edges, not on every tick or inspector read.
export function waitFor(p, now, queue) {
  const r = p.repair;
  if (!r || r.queue === queue) return;
  if (r.queue) r[`${r.queue}WaitSeconds`] += now - r.since;
  r.queue = queue;
  r.since = now;
  if (queue === "repair") {
    r.firstRequest ??= now;
    r.requestedAt ??= now;
  }
}

export function assignFindings(job, p) {
  const findings = (job.artifact && job.artifact !== "code" ? [] : known(p)).sort((a, b) => Number(b.blocking) - Number(a.blocking));
  const selected = job.policy === "batched" ? findings : findings.slice(0, 1);
  job.findings = selected.map(b => b.id);
  // The exclusive PR seat keeps indexes stable until revision or cancellation.
  job.findingIndexes = selected.map(b => p.bugs.indexOf(b));
  for (const b of selected) b.assigned = true;
  job.cursor = 0;
  while (job.cursor < selected.length && !selected[job.cursor].units) job.cursor++;
  if (!selected.length) return; // A conflict, external change request or failed file check.
  job.effort = Math.ceil(selected.reduce((n, b) => n + b.units, 0) / 100);
  job.units = selected.reduce((n, b) => n + b.units, 0) + p.extra * 100;
}

export function workOnFinding(job, p, units) {
  while (units && job.cursor < job.findings.length) {
    const b = p.bugs[job.findingIndexes[job.cursor]];
    if (!b?.found || b.resolved) fail("Repair requires an unresolved finding");
    const done = Math.min(units, b.units);
    b.units -= done;
    units -= done;
    b.remainingMinutes = b.units / MINUTE;
    p.repair.completedUnits += done;
    if (!b.units) job.cursor++;
  }
}

export function consequences(p) {
  if (!p?.repair) return null;
  const charges = p.regions.map(() => 0);
  let functional = 0;
  for (const b of p.bugs) {
    if (b.architectureComponent || b.routed) continue; // Routed with the deployed graph, not a second, global hazard.
    if (b.category === "functional") functional += b.severity;
    else charges[p.regions.indexOf(b.components[0])] += Math.ceil(b.initialMinutes);
  }
  return { charges, reliability: Math.max(0, 100 - 8 * functional) };
}

const round = n => Math.round(n * 1000) / 1000;
const minutes = seconds => round(seconds / 60);
export function publicRepair(p, now) {
  const r = p.repair;
  const wait = name => minutes(r[`${name}WaitSeconds`] + (r.queue === name ? now - r.since : 0));
  return {
    initialObservedQuality: r.initialObservedQuality, observedQuality: r.observedQuality,
    remainingMinutes: round(known(p).reduce((n, b) => n + b.remainingMinutes, 0)),
    completedMinutes: round(r.completedUnits / MINUTE), activeMinutes: round(r.activeMinutes),
    reviews: r.reviews, revisions: p.revision, repairWaitMinutes: wait("repair"), reviewWaitMinutes: wait("review"),
  };
}

export function repairRow(ctx, p, state = "open", truth = false) {
  const r = p.repair, { now } = ctx, merged = state === "merged";
  const all = [...p.bugs, ...p.resolved];
  const regressions = all.filter(b => b.origin > 0).length;
  const escaped = merged ? p.bugs.length : 0;
  const end = r.requestedAt == null ? r.lastSubmission : now;
  const active = r.humanSeconds + r.agentSeconds;
  const queued = state === "open" && r.queue === "repair";
  const job = ctx.jobs.get(seat("repair", p.id));
  const ci = job?.assisted && job.phase === "ci" ? job.ci : p.ci;
  const outcome = merged ? consequences(p) : null;
  return {
    id: p.id, state, ...publicRepair(p, now), initialSize: r.initialSize, initialQuality: r.initialQuality,
    quality: round(p.quality), generated: all.length, detected: all.filter(b => b.found).length,
    repaired: p.resolved.length, intrinsicMinutes: round(all.reduce((n, b) => n + b.initialMinutes, 0)),
    assignedMinutes: round(all.reduce((n, b) => n + Math.round(b.initialMinutes * MINUTE) * (Number(b.assigned) + b.attempts), 0) / MINUTE),
    elapsedMinutes: r.firstRequest == null ? 0 : minutes(end - r.firstRequest),
    flowMinutes: minutes(r.flowSeconds), reviewMinutes: minutes(r.reviewSeconds),
    preparationMinutes: minutes(r.preparationSeconds), verificationMinutes: minutes(r.verificationSeconds),
    humanMinutes: minutes(r.humanSeconds), agentMinutes: minutes(r.agentSeconds),
    ciMinutes: minutes(r.ciSeconds + (ci ? now - ci.start : 0)),
    implementationMinutes: minutes(r.implementationSeconds), queued, queueAgeMinutes: queued ? minutes(now - r.since) : 0,
    escaped, regressions, abandoned: Number(state === "closed"), escalations: r.escalations,
    debtMinutes: merged && ctx.model.debt ? outcome.charges.reduce((n, v) => n + v, 0) : 0,
    reliability: outcome?.reliability ?? null,
    escapeRate: merged && all.length ? escaped / all.length : null,
    regressionsPerRevision: p.revision ? regressions / p.revision : null,
    repairFraction: active || r.implementationSeconds ? active / (active + r.implementationSeconds) : null,
    ...(truth && { defects: all }),
  };
}
