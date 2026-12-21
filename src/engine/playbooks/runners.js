import { fail } from "../util.js";
import { whole } from "./manifest.js";
import { queueAttempt, settleAttempt } from "./recovery.js";

export const H = p => [p.key, p.head];
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const kinds = ["pr", "agent", "push", "group", "branch"];
export function runnerPool() {
  return { nextRun: 1, counts: Object.fromEntries(kinds.map(kind => [kind, {
    requested: 0, completed: 0, failed: 0, cancelled: 0, service: 0, wasted: 0, wait: 0,
  }])) };
}

// Owners are the only source of runnable attempts. Completed evidence never holds a slot.
export function runs(ctx) {
  const active = [];
  if (ctx.mainCI) active.push(ctx.mainCI);
  active.push(...ctx.branchRuns?.values() ?? []);
  for (const p of ctx.items.values()) if (p.ci) active.push(p.ci);
  for (const p of ctx.items.values()) if (p.readyRun) active.push(p.readyRun);
  for (const job of ctx.jobs.values()) if (job.phase === "ci" && !job.pushRun) active.push(job.ci);
  for (const group of ctx.integration?.groups ?? []) if (group.run && group.phase !== "green") active.push(group.run);
  return active.sort((a, b) => (a.notBefore ?? a.queuedAt) - (b.notBefore ?? b.queuedAt) || a.serial - b.serial);
}

export function requestRun(ctx, quote, kind, ref) {
  const run = { ...quote, serial: ctx.pool.nextRun, kind, ref, queuedAt: ctx.now };
  delete run.start;
  delete run.due;
  delete run.incident;
  delete run.operationFailure;
  queueAttempt(ctx, run);
  ctx.pool.nextRun++;
  ctx.pool.counts[kind].requested++;
  if (!ctx.config.runnerSlots) {
    run.start = ctx.now;
    run.due = ctx.now + run.seconds;
  }
  return run;
}

export function grant(ctx, granted) {
  if (!ctx.config.runnerSlots) return;
  const active = runs(ctx);
  let free = ctx.config.runnerSlots - active.filter(r => r.start != null).length;
  for (const run of active) {
    if (!free) break;
    if (run.start != null || run.notBefore > ctx.now || run.deadline <= ctx.now) continue;
    run.start = ctx.now;
    run.due = ctx.now + run.seconds;
    free--;
    if (run.kind === "group") granted(ctx, run);
    ctx.pool.counts[run.kind].wait += run.start - (run.notBefore ?? run.queuedAt);
    ctx.note?.("ci", "started", { ref: ["run", run.serial], cause: run.cause });
  }
}

export function cancelRun(ctx, run, superseded = true) {
  if (!run?.serial) return;
  settleAttempt(ctx, run, null, true);
  if (ctx.config.recovery && superseded) ctx.pool.recovery.episodes[run.episodeId].superseded = true;
  const counts = ctx.pool.counts[run.kind];
  counts.cancelled++;
  if (run.start != null) counts.wasted += ctx.now - run.start;
  ctx.dirty = true;
}

export function completeRun(ctx, run, failure) {
  if (!run.serial) return;
  settleAttempt(ctx, run, failure);
  const counts = ctx.pool.counts[run.kind];
  counts.completed++;
  counts.service += run.seconds;
  if (failure) counts.failed++;
}

export function runnerTotals(ctx, active = runs(ctx)) {
  const totals = structuredClone(ctx.pool.counts);
  for (const kind of kinds) {
    const count = totals[kind], live = active.filter(r => r.kind === kind);
    count.queued = live.filter(r => r.start == null).length;
    count.running = live.length - count.queued;
    count.seconds = count.service + count.wasted + live.reduce((t, r) => t + (r.start == null ? 0 : ctx.now - r.start), 0);
  }
  return totals;
}

export function validatePool(ctx) {
  const serials = new Set(), { pool } = ctx;
  whole(pool?.nextRun, 1, Number.MAX_SAFE_INTEGER, "saved run serial");
  function check(r, kind, ref, finished = false) {
    if (!r) return;
    whole(r.serial, 1, pool.nextRun - 1, "saved run");
    whole(r.queuedAt, 0, ctx.now, "saved request time");
    if (serials.has(r.serial) || r.kind !== kind || !same(r.ref, ref) ||
        (r.start == null ? finished || !ctx.config.runnerSlots || "due" in r || "start" in r :
          r.start < r.queuedAt || r.start > ctx.now || r.due !== r.start + r.seconds ||
          (finished ? r.due > ctx.now : r.due < ctx.now))) fail("Invalid saved run owner or clock");
    serials.add(r.serial);
  }
  if (ctx.mainCI) {
    // Other bases can merge without superseding the default branch's push.
    const count = ctx.integration ? whole(ctx.mainCI.ref?.[1], 1, ctx.stats.merges, "saved push merge count") : ctx.stats.merges;
    check(ctx.mainCI, "push", [ctx.mainCI.target, count]);
  }
  for (const run of ctx.branchRuns.values()) check(run, "branch", [run.branch, run.head]);
  for (const p of ctx.items.values()) {
    check(p.ci, "pr", H(p));
    check(p.readyRun, "pr", H(p));
    if (p.ci?.owner != null && !p.contributors.includes(p.ci.owner)) fail("Invalid saved PR run owner");
    for (const r of [p.failedRun, p.failedReadyRun, p.agentCI]) if (r) {
      if (r.kind === "agent" && Array.isArray(r.ref) && r.ref[1] === p.sponsor) check(r, "agent", r.ref, true);
      else if (r === p.failedRun || r === p.failedReadyRun) check(r, "pr", H(p), true);
      else fail("Invalid saved agent run");
    }
  }
  for (const job of ctx.jobs.values()) if (job.ci && !job.pushRun) check(job.ci, "agent", job.key, job.phase === "verify");
  for (const group of ctx.integration?.groups ?? []) check(group.run, "group", group.id, group.phase === "green");
  const active = runs(ctx);
  if (ctx.config.runnerSlots && active.filter(r => r.start != null).length > ctx.config.runnerSlots) fail("Invalid runner capacity");
  let requested = 0;
  for (const [kind, template] of Object.entries(runnerPool().counts)) {
    const row = pool.counts?.[kind];
    for (const key of Object.keys(template)) whole(row?.[key], 0, Number.MAX_SAFE_INTEGER, `saved ${kind} ${key}`);
    if (row.requested !== row.completed + row.cancelled + active.filter(r => r.kind === kind).length ||
        row.failed > row.completed) fail("Invalid saved runner totals");
    requested += row.requested;
  }
  if (requested !== pool.nextRun - 1) fail("Invalid saved run count");
}
