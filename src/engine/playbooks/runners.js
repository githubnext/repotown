import { fail } from "../util.js";
import { createActionRuntime } from "../action-runtime.js";
import { TEST_STEPS } from "../actions.js";
import { commitTarget, groupTarget, pullTarget } from "../checks.js";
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
  for (const group of ctx.integration?.groups ?? []) if (group.run && !group.settled && group.phase !== "green") active.push(group.run);
  return active.sort((a, b) => (a.notBefore ?? a.queuedAt) - (b.notBefore ?? b.queuedAt) || a.serial - b.serial);
}

export function requestRun(ctx, quote, kind, ref) {
  const run = { ...quote, serial: ctx.pool.nextRun, kind, ref, queuedAt: ctx.now };
  delete run.start;
  delete run.due;
  delete run.incident;
  delete run.operationFailure;
  delete run.executions;
  delete run.executionFailure;
  delete run.ranTests;
  delete run.legacyElapsed;
  queueAttempt(ctx, run);
  ctx.pool.nextRun++;
  ctx.pool.counts[kind].requested++;
  if (ctx.preview) {
    run.start = ctx.now;
    run.due = ctx.now + run.seconds;
  } else if (!ctx.config.runnerSlots || run.external && !run.attempt) {
    // External heads arrive between board ticks, before factories react to the same update.
    submit(ctx, run, quote.executions);
    synchronize(ctx, [run]);
  } else if (quote.executions) {
    run.previous = quote.executions;
  }
  return run;
}

// The board owns findings and recovery decisions, not physical capacity.
// A check request fans out to distinct immutable workflow/job attempts.
function submit(ctx, run, previous = run.previous) {
  const runtime = ctx.actions ??= createActionRuntime({ start: ctx.now, capacity: ctx.config.runnerSlots });
  runtime.advance(ctx.now);
  const repository = ctx.model?.name ?? "local";
  const pull = run.kind === "pr" && [...ctx.items.values()].find(p => same(p.key, run.ref[0]));
  const branch = run.branch || (pull && ctx.model.byId.get(pull.id)?.base) || ctx.model?.branch.label || "main";
  const entity = pull && ctx.model.byId.get(pull.id);
  const target = entity ? pullTarget(repository, pull.head && pull.head !== (entity.work?.head ?? entity.branch) ?
    { ...entity, work: { ...entity.work, head: pull.head } } : entity) :
    run.kind === "group" ? groupTarget(run.ref) :
    run.kind === "push" || run.kind === "branch" ? commitTarget(repository, run.head ?? `push:${run.ref[1]}`) : null;
  if (target?.subject === "commit") ctx.checkService?.trigger(target, "push", run.changedFiles ?? []);
  // Legacy saves only identify a single occupied suite slot. Resume its
  // remainder, never invent completed jobs or replay the elapsed portion.
  if (run.start != null) run.legacyElapsed = ctx.now - run.start;
  const workflows = run.legacyElapsed != null ? [{ id: `legacy:${run.serial}`, jobs: [{ id: "ci", steps: ["ci"] }] }] :
    run.workflows ?? [{ id: run.kind, jobs: [{ id: "ci", steps: ["ci"] }] }];
  const event = { repository, organization: repository.split("/")[0], type: run.event ?? run.kind, branch, base: branch,
    ...(target && { checkTarget: target, checkRequestedAt: run.queuedAt, checkTrigger: run.trigger ?? run.event,
      unknownJobs: workflows.filter(w => ctx.model.byId.get(w.id)?.jobsUnknown).map(w => w.id) }),
    enterprise: ctx.config.actions?.enterprise,
    activity: run.activity ?? (run.kind === "group" ? "checks_requested" : undefined),
    actor: run.owner ?? pull?.author ?? "system", pull: pull?.id ?? null, defaultBranch: ctx.model?.branch.label,
    changedFiles: run.changedFiles ?? pull?.files?.map(f => f.path),
    ref: pull ? `refs/pull/${pull.id}/merge` : run.kind === "group" ? `refs/heads/gh-readonly-queue/${branch}/${run.ref[2]}` : `refs/heads/${branch}`,
    sha: entity?.mergeSha ?? run.head ?? (run.kind === "push" ? `push:${run.ref[1]}` : run.kind === "group" ?
      `group:${JSON.stringify(run.ref)}` : String(run.ref?.[1] || JSON.stringify(run.ref))) };
  run.executions = runtime.batch(event, workflows.map(({ id, jobs, spec }, i) => {
    const total = jobs.reduce((n, j) => n + Math.max(1, j.steps.length), 0);
    const seconds = Math.max(1, run.seconds - (run.legacyElapsed ?? 0));
    const durations = Object.fromEntries(jobs.map(j => [j.id, seconds * Math.max(1, j.steps.length) / total]));
    const parent = previous?.[i] ?? null;
    return { workflow: id, spec: spec ?? { jobs }, parent, options: {
      owner: "board", deferResult: true, notBefore: run.notBefore, attempt: run.attempt + 1,
      lineage: parent && runtime.get(parent)?.lineage, ...(ctx.config.actions ? {} : { durations }),
      ...(pull && { failSteps: [...(pull.files.some(f => !f.build) ? ["build"] : []),
        ...(pull.files.some(f => !f.test) ? TEST_STEPS : [])] }),
      history: { backoff: Math.max(0, (run.notBefore ?? run.queuedAt) - run.queuedAt) },
    } };
  })).map(r => r.id);
}

function synchronize(ctx, active, granted = null, observing = false) {
  const runtime = ctx.actions;
  runtime.advance(ctx.now);
  for (const run of active) {
    if (!run.executions) continue;
    const attempts = run.executions.map(id => runtime.get(id));
    const settled = attempts.every(r => r.phase === "result" || r.conclusion);
    const starts = attempts.map(r => r.startedAt).filter(t => t != null);
    if (run.start == null && (starts.length || settled)) {
      run.start = starts.length ? Math.max(run.queuedAt, Math.floor(Math.min(...starts))) : ctx.now;
      if (run.kind === "group") granted(ctx, run);
      ctx.pool.counts[run.kind].wait += run.start - (run.notBefore ?? run.queuedAt);
      ctx.note?.("ci", "started", { ref: ["run", run.serial], cause: run.cause });
      ctx.dirty = true;
    }
    if (run.start == null) continue;
    if (settled) {
      // An immediate result submitted after the verdict pass needs a positive wake interval.
      run.due = observing ? ctx.now : ctx.now + 1;
      if (attempts.some(r => r.conclusion === "cancelled")) run.executionFailure = "cancelled";
      else if (attempts.some(r => r.conclusion === "failure" || r.jobs.some(j =>
        !j.retried && !j.tolerated && j.conclusion === "failure" && !r.options.failSteps?.includes(j.error))))
        run.executionFailure = "execution";
      ctx.dirty = true;
    } else run.due = Math.max(ctx.now + 1, run.start + run.seconds);
  }
}

export function grant(ctx, granted, observing = false) {
  const active = runs(ctx);
  for (const run of active) if (!run.executions && !(run.deadline <= ctx.now)) submit(ctx, run);
  if (active.length && ctx.actions) synchronize(ctx, active, granted, observing);
}

// Preserve the quoted suite for retries. Findings require a completed step, not just its declaration.
export function executedChecks(ctx, run) {
  if (!run.executions || !run.workflows || run.legacyElapsed != null) return run;
  const steps = new Set();
  const workflows = run.workflows.map((workflow, i) => {
    const attempt = ctx.actions.get(run.executions[i]);
    const jobs = workflow.jobs.map(job => {
      const actual = attempt.jobs.filter(j => j.id === job.id && !j.retried);
      const completed = job.steps.filter((step, index) => actual.some(j =>
        j.stepOutcomes?.[index] === "success" || j.stepOutcomes?.[index] === "failure" && !j.tolerated && j.error === step));
      for (const step of completed) steps.add(step);
      return { ...job, steps: completed };
    });
    return { ...workflow, jobs };
  });
  return { ...run, workflows, build: steps.has("build"), test: TEST_STEPS.some(s => steps.has(s)) };
}

export function resolveChecks(ctx, run, failure) {
  if (ctx.preview) return;
  for (const id of run.executions ?? []) {
    const attempt = ctx.actions.get(id);
    if (attempt.phase !== "result") continue;
    // The kernel already owns physical failures. Only add applicable board findings.
    const relevant = failure && !run.executionFailure && (!run.workflows || run.legacyElapsed != null ||
      attempt.jobs.some(j => !j.retried && j.steps.some((s, i) => j.stepOutcomes?.[i] &&
        (failure === "build" ? s === "build" : TEST_STEPS.includes(s)))));
    ctx.actions.resolve(id, relevant ? failure : null);
    if (run.kind === "pr") ctx.emit?.("actions:checked", { id: attempt.workflow, target: attempt.event.pull,
      run: run.serial, execution: id, conclusion: attempt.conclusion });
  }
}

function serviceSeconds(ctx, run) {
  if (!run.executions || ctx.preview) return run.start == null ? 0 : ctx.now - run.start;
  return Math.round(run.executions.reduce((s, id) =>
    s + ctx.actions.get(id).jobs.reduce((n, j) => n + j.usage, 0), run.legacyElapsed ?? 0));
}

export function cancelRun(ctx, run, superseded = true) {
  if (!run?.serial) return;
  settleAttempt(ctx, run, null, true);
  if (!ctx.preview) for (const id of run.executions ?? []) ctx.actions.cancel(id, superseded ? "superseded" : "deadline");
  if (ctx.config.recovery && superseded) ctx.pool.recovery.episodes[run.episodeId].superseded = true;
  const counts = ctx.pool.counts[run.kind];
  counts.cancelled++;
  counts.wasted += serviceSeconds(ctx, run);
  ctx.dirty = true;
}

export function completeRun(ctx, run, failure) {
  if (!run.serial) return;
  const cancelled = failure === "cancelled";
  settleAttempt(ctx, run, cancelled ? null : failure, cancelled);
  if (!ctx.preview && (run.kind !== "pr" || !ctx.model)) {
    ctx.actions?.advance(ctx.now);
    resolveChecks(ctx, run, failure);
  }
  const counts = ctx.pool.counts[run.kind];
  const service = serviceSeconds(ctx, run);
  if (cancelled) {
    counts.cancelled++;
    counts.wasted += service;
    return;
  }
  counts.completed++;
  counts.service += service;
  if (failure) counts.failed++;
}

export function runnerTotals(ctx, active = runs(ctx)) {
  const totals = structuredClone(ctx.pool.counts);
  for (const kind of kinds) {
    const count = totals[kind], live = active.filter(r => r.kind === kind);
    count.queued = live.filter(r => r.start == null).length;
    count.running = live.length - count.queued;
    count.capacityWait = live.filter(r => r.executions?.some(id => ctx.actions.get(id).jobs.some(j =>
      (j.phase === "capacity" || j.phase === "provisioning") && j.since < ctx.now))).length;
    count.seconds = count.service + count.wasted + live.reduce((t, r) => t + serviceSeconds(ctx, r), 0);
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
        (r.start == null ? finished || "due" in r || "start" in r :
          r.start < r.queuedAt || r.start > ctx.now || (!r.executions && r.due !== r.start + r.seconds) ||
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
  for (const group of ctx.integration?.groups ?? []) check(group.run, "group", group.id, group.phase === "green" || group.settled);
  const active = runs(ctx);
  for (const run of active) if (run.executions) {
    const attempts = run.executions.map(id => ctx.actions.get(id));
    if (!attempts.length || attempts.some(r => !r || r.options.owner !== "board")) fail("Invalid saved run owner or clock");
    if (run.start == null) continue;
    const start = Math.floor(Math.min(...attempts.map(r => r.startedAt ?? Infinity)));
    const settled = attempts.every(r => r.phase === "result" || r.conclusion);
    const quote = run.start + run.seconds;
    // The kernel advances to the tick boundary before the board observes that instant.
    if ((start === Infinity ? !settled : start !== run.start + (run.legacyElapsed ?? 0)) ||
        run.due !== quote && !((settled || quote <= ctx.now) && (run.due === ctx.now || run.due === ctx.now + 1)))
      fail("Invalid saved run owner or clock");
  }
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
