import { fail, hash } from "./util.js";
import { actionService } from "./economic-accounting.js";
import { automationAsset } from "./automation-lifecycle.js";
import { cronMatches, evaluate, expandMatrix, interpolate, matchEvent, workflowRevision } from "./action-language.js";
import { actionConfig, compatible, consume, rankJobs, resources, sampleService, stepDemand, usageRow } from "./action-resources.js";
import { demandModel, fleetController, provisionConfig } from "./action-provisioning.js";
import { actionMetrics } from "./action-metrics.js";
import { accrue, admits, applyCommand, billingRate, budgetGate, capGate, chargeRate, disabled, enterpriseConfig,
  enterpriseState, held, scopes, spent, unitOf } from "./action-enterprise.js";

const terminal = j => j.phase === "completed";
const WAITING = ["capacity", "provisioning", "quota", "budget", "policy"];
const bump = (map, key, n = 1) => map.set(key, (map.get(key) ?? 0) + n);
const asList = v => Array.isArray(v) ? v : [v];
const labels = (run, job) => asList(job.runsOn ?? (job.group ? [] : run.spec.runsOn ?? "ubuntu-latest"))
  .map(v => interpolate(v, context(run, job)));
const keyOf = (repo, name) => JSON.stringify([repo, name]);
const failed = j => j.conclusion === "failure" && !j.tolerated;
const complete = run => run.jobs.every(terminal);
// A paired study can pin draws to the offered work rather than the order retries were created.
const drawKey = (run, job) => run.options.sampleKey == null ? job.key :
  [run.options.sampleKey, run.attempt, job.id, job.matrix, job.attempt];
const result = jobs => jobs.some(failed) ? "failure" : jobs.some(j => j.conclusion === "cancelled") ?
  "cancelled" : jobs.some(j => j.conclusion === "skipped") ? "skipped" : "success";
const allowed = (condition, context) => condition == null ? context.status === "success" :
  (context.status === "success" || /\b(always|failure|cancelled|success)\s*\(/.test(condition)) &&
    !!evaluate(condition, context);
const flag = (value, ctx) => typeof value === "string" ? !!evaluate(value, ctx) : !!value;
const permits = (permissions, permission) => permissions.includes(permission) ||
  permissions.includes(permission.replace(/:read$/, ":write"));

function jobResults(jobs) {
  return Object.fromEntries(jobs.filter(j => !j.retried).map(j =>
    [j.id, { result: j.tolerated ? "success" : j.conclusion, outputs: j.outputs }]));
}

function context(run, job = null) {
  const { event } = run;
  const deps = job ? run.jobs.filter(j => !j.retried && job.needs.includes(j.id)) : [];
  const needs = jobResults(deps);
  return { github: { event, event_name: event.type, repository: event.repository, actor: event.actor, ref: event.ref,
    sha: event.sha, workflow: run.workflow, run_id: run.lineage, run_attempt: run.attempt,
    head_ref: event.head, base_ref: event.base, ref_name: event.ref?.replace(/^refs\/(heads|tags)\//, "") },
  inputs: event.inputs ?? {}, vars: event.vars ?? {}, matrix: job?.matrix ?? {}, needs, steps: job?.results ?? {},
  status: run.cancelling ? "cancelled" : job?.error ? "failure" : job?.startedAt != null ? "success" : result(deps) };
}

function plan(spec, run) {
  const jobs = [];
  for (const def of spec.jobs) {
    for (const matrix of expandMatrix(def.strategy?.matrix)) {
      if (jobs.length >= 1024) fail("Actions job expansion limit");
      jobs.push({ ...def, needs: def.needs ?? [], steps: def.steps ?? [], matrix, attempt: 1,
        permissions: def.permissions ?? spec.permissions ?? [], key: `${run.id}/job/${jobs.length + 1}`,
        phase: "dependencies", since: run.createdAt, conclusion: null, cursor: 0, results: {}, usage: 0, cost: 0 });
    }
  }
  if (!jobs.length) fail("No Actions jobs");
  const done = new Set();
  for (let i = 0; i < spec.jobs.length; i++) {
    const job = spec.jobs.find(j => !done.has(j.id) && (j.needs ?? []).every(n => done.has(n)));
    if (!job) fail("Invalid Actions dependencies");
    done.add(job.id);
  }
  return jobs;
}

// All deadlines, including idle scale-down and cron, are on the caller's simulation clock.
export function createActionRuntime(input = {}, snapshot = null, hooks = null) {
  if (snapshot && snapshot.version !== 1) fail("Unsupported Actions checkpoint");
  const saved = snapshot && structuredClone(snapshot);
  const config = actionConfig(saved?.config ?? input);
  const control = config.provisioning;
  if (control) provisionConfig(config);
  const demand = control && demandModel(config, labels);
  const fleet = control && fleetController(config, saved?.fleet, demand, plan);
  const idle = control ? "ready" : "idle";
  const pools = new Map(config.pools.map(p => [p.id, p]));
  const runs = new Map(saved?.runs), active = new Set(saved?.active), groups = new Map(saved?.groups);
  const definitions = new Map(saved?.definitions), schedules = new Map(saved?.schedules);
  const subscriptions = new Map();
  function index({ repository, id, spec }) {
    if (!subscriptions.has(repository)) subscriptions.set(repository, new Map());
    const rows = subscriptions.get(repository);
    if (spec) rows.set(id, definitions.get(keyOf(repository, id)));
    else rows.delete(id);
  }
  for (const def of definitions.values()) {
    if (def.revisions) def.revisions = new Map(def.revisions);
    index(def);
  }
  const runners = new Map(saved?.runners), offline = new Set(saved?.offline);
  const usage = new Map(saved?.usage), allocation = new Map(saved?.allocation);
  const service = new Map(saved?.service), supply = saved?.supply ?? usageRow();
  const online = new Map(saved?.online ?? config.pools.map(p => [p.id, 0]));
  const cache = new Map(saved?.cache), artifacts = new Map(saved?.artifacts);
  const events = saved?.events ?? [], totals = saved?.totals ?? { events: 0, runs: 0, jobs: 0, completed: 0,
    successful: 0, cancelled: 0, retries: 0, service: 0, wasted: 0, cost: 0, infrastructure: 0,
    inference: 0, billable: 0, capacity: 0, offline: 0, hits: 0, misses: 0, slo: 0, merges: 0 };
  // Enterprise spend, contention and audit counters exist only when an enterprise is configured.
  const ent = config.enterprise ? enterpriseState(saved?.enterprise) : null;
  if (ent) { totals.billed ??= 0; totals.charged ??= 0; }
  let now = saved?.now ?? config.start, serial = saved?.serial ?? 0, sequence = saved?.sequence ?? 0;
  let replica = saved?.replica ?? 0, last = saved?.last ?? null, changed = true, version = 0;
  if (fleet && saved) changed = saved.changed;
  const live = () => Array.from(active, id => runs.get(id));
  const draw = (...parts) => hash(JSON.stringify([config.seed, ...parts]));
  function log(type, run, job = null, data = {}) {
    version++;
    const event = { at: now, type, ...(run && { run: run.id, event: run.event.id, repository: run.event.repository }),
      ...(job && { job: job.key }), ...data };
    events.push(event);
    if (events.length > (config.traceLimit ?? 50000)) events.splice(0, Math.ceil(events.length / 4));
    hooks?.event?.(event);
  }
  function transition(run, job, phase, reason = phase) {
    const item = job ?? run;
    if (item.phase === phase) return;
    Object.assign(item, { phase, reason, since: now });
    log(phase, run, job, { reason });
    changed = true;
  }
  function addRunner(pool, warm) {
    const id = `${pool.id}:${++replica}`;
    const row = { id, pool: pool.id, phase: warm ? idle : "provisioning", since: now,
      available: now + (warm ? 0 : (pool.provision ?? 0) + (pool.prepare ?? 0)), warm: false };
    runners.set(id, row);
    if (fleet && !warm) {
      const stats = fleet.stats.get(pool.id);
      const ticket = JSON.stringify([config.seed, pool.id, ++stats.requests, "startup"]);
      row.phase = "requested";
      row.request = stats.requests;
      row.requested = now;
      row.available = now + (pool.startup ? sampleService(pool.startup, ticket) : pool.provision ?? 0) + (pool.prepare ?? 0);
      totals.infrastructure += pool.startupCost;
      log("requested", null, null, { pool: pool.id, runner: id, cost: pool.startupCost });
      row.phase = "provisioning";
    }
    if (!warm) log("provisioning", null, null, { pool: pool.id, runner: id, due: row.available });
    return row;
  }
  function terminate(row, phase = "terminated") {
    runners.delete(row.id);
    if (!fleet) return;
    row.phase = phase;
    const stats = fleet.stats.get(row.pool);
    if (phase === "failed") stats.failed++;
    else if (row.requested != null && !row.used) stats.unused++;
    log(phase, null, null, { pool: row.pool, runner: row.id });
  }
  if (!saved) for (const pool of pools.values()) for (let i = 0; i < pool.capacity; i++) addRunner(pool, true);

  function register(repository, id, spec, metadata = {}) {
    if (fleet) changed = true;
    const key = keyOf(repository, id);
    if (!spec) { definitions.delete(key); schedules.delete(key); index({ repository, id, spec }); return; }
    const revisions = metadata.revision ? definitions.get(key)?.revisions ?? new Map() : null;
    const value = { ...structuredClone({ repository, id, spec, metadata }), ...(revisions && { revisions }) };
    if (revisions) revisions.set(metadata.revision, { spec: value.spec, metadata: value.metadata });
    definitions.set(key, value);
    index(value);
    if (spec.on?.includes("schedule")) {
      if (!schedules.has(key)) schedules.set(key, Math.floor(now / 60) * 60 + 60);
    } else schedules.delete(key);
  }
  function trigger(event) {
    if (!event.repository || !event.type) fail("Expected Actions event repository and type");
    const id = `event:${++sequence}`;
    const record = structuredClone({ ...event, actor: event.actor ?? "system", ref: event.ref ?? `refs/heads/${event.defaultBranch ?? "main"}`,
      sha: event.sha ?? event.defaultSha ?? id, id, at: now });
    totals.events++;
    log("trigger", null, null, { event: id, repository: record.repository, trigger: record.type, parent: record.parent });
    return record;
  }
  function refuse(event) {
    if (!ent || !disabled(config.enterprise, event)) return false;
    ent.rejected++;
    log("rejected", null, null, { event: event.id, repository: event.repository, reason: "Actions disabled by policy" });
    return true;
  }
  function publish(input, only = null) {
    const event = trigger(input), accepted = [];
    if (refuse(event)) return accepted;
    for (const definition of subscriptions.get(event.repository)?.values() ?? []) {
      const { repository, id } = definition;
      if (only && !asList(only).includes(id)) continue;
      const { spec, metadata } = definition.revisions?.get(workflowRevision({ ...definition.metadata, ...event })) ?? definition;
      const decision = matchEvent(spec, { ...metadata, ...event });
      log(decision.decision, null, null, { event: event.id, repository, workflow: id, reason: decision.reason });
      if (decision.decision !== "matched" && !decision.approval) continue;
      const selected = { ...metadata, ...event, inputs: decision.inputs ?? event.inputs, revision: metadata.revision ?? decision.revision,
        approval: !!decision.approval };
      const quote = hooks?.quote?.(selected, id, spec) ?? {};
      accepted.push(submit(selected, id, spec, quote, true));
    }
    if (typeof only === "string" && !definitions.has(keyOf(event.repository, only)))
      log("rejected", null, null, { event: event.id, workflow: only, reason: "not registered" });
    return accepted;
  }
  function downstream(run, activity) {
    if (run.event.type === "workflow_call" || activity === "requested" && run.attempt > 1) return;
    const { repository, organization, enterprise, defaultBranch, defaultSha, branch, depth = 0, actor } = run.event;
    const targets = [...subscriptions.get(repository)?.values() ?? []].filter(d =>
      (d.revisions?.get(defaultSha ?? d.metadata.defaultSha) ?? d).spec.on.includes("workflow_run"));
    if (!targets.length) return;
    publish({ repository, organization, enterprise, actor, defaultBranch, defaultSha, branch, type: "workflow_run",
      token: "system", activity, workflow: run.workflow, conclusion: run.conclusion, parent: run.id, depth: depth + 1,
      workflow_run: { id: run.lineage, run_attempt: run.attempt, head_sha: run.event.sha, conclusion: run.conclusion } },
    targets.map(d => d.id));
  }
  function batch(input, entries) {
    const event = trigger(input);
    if (refuse(event)) return [];
    return entries.map(({ workflow, spec, options, parent }) => {
      log("matched", null, null, { event: event.id, repository: event.repository, workflow, reason: "producer subscription" });
      return submit({ ...event, parent }, workflow, spec, options, true);
    });
  }
  function submit(input, workflow, definition, options = {}, recorded = false) {
    const event = recorded ? structuredClone(input) : trigger(input);
    const id = `run:${++serial}`, spec = structuredClone(definition);
    const run = { id, event, workflow, spec, revision: event.revision ?? event.sha, createdAt: now, since: now,
      phase: "planned", conclusion: null, options: structuredClone(options), lineage: options.lineage ?? id,
      attempt: options.attempt ?? 1, parent: event.parent ?? null, jobs: [] };
    run.jobs = plan(spec, run);
    if (ent) ent.units[event.repository] = event.organization;
    fleet?.offer(run);
    runs.set(id, run);
    active.add(id);
    totals.runs++;
    totals.jobs += run.jobs.length;
    log("planned", run, null, { workflow, revision: run.revision, jobs: run.jobs.length });
    hooks?.submitted?.(run);
    for (const job of run.jobs) hooks?.check?.(run, job);
    downstream(run, "requested");
    changed = true;
    return run;
  }
  function releaseGroup(item) {
    const group = groups.get(item.lock);
    if (!group) return;
    const key = item.key ?? item.id;
    if (group.owner === key) group.owner = group.pending.shift();
    else group.pending = group.pending.filter(id => id !== key);
    if (!group.owner) groups.delete(item.lock);
    delete item.lock;
    changed = true;
  }
  function stopKey(key, reason) {
    const run = runs.get(key.split("/")[0]);
    if (run.id === key) cancel(run.id, reason);
    else stopJob(run, run.jobs.find(j => j.key === key), reason);
  }
  function admit(run, job, def, ctx) {
    if (!def.concurrency) return true;
    const item = job ?? run, key = item.key ?? item.id;
    if (item.lock) return groups.get(item.lock)?.owner === key;
    const groupName = String(interpolate(def.concurrency, ctx)).toLowerCase();
    const lock = keyOf(run.event.repository, groupName);
    if (job && run.lock === lock) { stopJob(run, job, "self-conflicting concurrency"); return false; }
    const group = groups.get(lock);
    if (!group) {
      groups.set(lock, { owner: key, pending: [] });
      item.lock = lock;
      return true;
    }
    if (def.queue === "max" && group.pending.length >= 100) {
      stopKey(key, "concurrency queue full");
      return false;
    }
    if (def.queue !== "max") for (const previous of [...group.pending]) stopKey(previous, "pending replacement");
    item.lock = lock;
    group.pending.push(key);
    transition(run, job, "concurrency", groupName);
    if (flag(def.cancelInProgress, ctx)) stopKey(group.owner, "cancel-in-progress");
    return false;
  }
  function release(run, job) {
    const runner = runners.get(job.runner);
    if (!runner || runner.job !== job.key) return;
    const pool = pools.get(runner.pool);
    delete runner.job;
    delete runner.run;
    if (runner.phase === "draining" || pool.kind === "ephemeral") terminate(runner);
    else Object.assign(runner, { phase: idle, since: now, warm: true });
    log("released", run, job, { runner: runner.id });
  }
  function settleJob(run, job, conclusion, reason = conclusion) {
    if (terminal(job)) return;
    release(run, job);
    releaseGroup(job);
    const ctx = context(run, job);
    job.endedAt = now;
    job.conclusion = conclusion;
    if (job.stepOutcomes?.[job.cursor] === "running") job.stepOutcomes[job.cursor] = conclusion;
    if (conclusion === "success") for (const id of job.saveCache ?? []) {
      cache.delete(id);
      cache.set(id, now + (config.cacheTTL ?? 604800));
      if (cache.size > (config.cacheEntries ?? 128)) cache.delete(cache.keys().next().value);
    }
    job.tolerated = conclusion === "failure" && flag(job.continueOnError, ctx);
    if (job.startedAt != null) {
      const quantum = config.pricing.quantum ?? 1;
      job.billable = Math.ceil(job.usage / quantum) * quantum;
      totals.billable += job.billable;
      if (conclusion === "cancelled") totals.wasted += job.usage;
      if (ent) {
        // GitHub rounds each job up to whole billing units; only the final grant carries the remainder.
        const q = config.enterprise.billing.quantum, grant = job.grants.at(-1);
        grant.rounding = Math.max(0, Math.ceil(job.usage / q) * q - job.usage);
        const { billed } = accrue(config.enterprise, ent, pools.get(grant.pool), run.event, grant, grant.rounding, 0);
        totals.billed += billed;
      }
    }
    transition(run, job, "completed", reason);
    hooks?.lineage?.finish(run, job, now);
    if (!run.options.deferResult || failed(job) && job.attempt <= (job.retries ?? 0)) hooks?.check?.(run, job);
    log("job.settled", run, job, { conclusion, usage: job.usage, cost: job.cost });
    if (!failed(job) || run.cancelling) return;
    if (job.attempt <= (job.retries ?? 0)) {
      job.retried = true;
      const def = run.spec.jobs.find(d => d.id === job.id);
      const retry = { ...def, needs: job.needs, steps: job.steps, matrix: job.matrix, permissions: job.permissions,
        attempt: job.attempt + 1, previous: job.key, requestedAt: now, key: `${run.id}/job/${run.jobs.length + 1}`,
        phase: "retry", since: now, ready: now + (job.retryDelay ?? 0), conclusion: null, cursor: 0, results: {}, usage: 0, cost: 0 };
      run.jobs.push(retry);
      hooks?.check?.(run, retry);
      totals.jobs++;
      totals.retries++;
      log("retry", run, retry, { previous: job.key, ready: retry.ready });
    } else if (job.strategy?.matrix && job.strategy.failFast !== false)
      for (const other of run.jobs) if (other.id === job.id) stopJob(run, other, "matrix fail-fast");
  }
  function stopJob(run, job, reason) {
    if (terminal(job) || job.phase === "cleanup") return;
    if (job.child) cancel(job.child, reason);
    if (job.phase === "running" && config.cleanup) {
      job.due = now + config.cleanup;
      transition(run, job, "cleanup", reason);
    } else settleJob(run, job, "cancelled", reason);
  }
  function settle(run, conclusion, reason = conclusion) {
    if (!active.delete(run.id)) return;
    releaseGroup(run);
    run.conclusion = conclusion;
    run.endedAt = now;
    transition(run, null, "completed", reason);
    totals.completed++;
    if (conclusion === "success") totals.successful++;
    if (conclusion === "cancelled") totals.cancelled++;
    log("settled", run, null, { conclusion, reason });
    if (run.options.deferResult) for (const job of run.jobs) if (!job.retried) hooks?.check?.(run, job);
    hooks?.settled?.(run);
    downstream(run, "completed");
  }
  function cancel(id, reason = "cancelled") {
    const run = runs.get(id);
    if (!active.has(id) || run.cancelling) return false;
    run.cancelling = reason;
    log("cancellation", run, null, { reason });
    for (const job of run.jobs) stopJob(run, job, reason);
    if (complete(run)) settle(run, "cancelled", reason);
    return true;
  }
  function approve(id, environment = null, by = "You") {
    const run = runs.get(id);
    if (!active.has(id)) fail("Unknown pending run");
    if (!environment) run.approved = true;
    else (run.approvals ??= []).push(environment);
    log("approved", run, null, { by, environment });
    changed = true;
  }
  function rerun(id, delay = 0) {
    const run = runs.get(id);
    if (!run?.conclusion || !Number.isFinite(delay) || delay < 0) fail("Expected completed run and nonnegative retry delay");
    if (run.options.deferResult) fail("Request a rerun through the execution owner");
    totals.retries++;
    return submit({ ...run.event, parent: id }, run.workflow, run.spec, { ...run.options, lineage: run.lineage,
      attempt: run.attempt + 1, notBefore: now + delay });
  }
  function resolve(id, failure = null) {
    const run = runs.get(id);
    if (run?.phase !== "result") fail("Actions run is not awaiting an external result");
    if (failure) run.finding = failure;
    settle(run, failure || run.jobs.some(j => !j.retried && failed(j)) ? "failure" : "success", failure ?? "checks evaluated");
  }
  function ready(run, job) {
    if (job.phase === "retry" && now < job.ready) return;
    if (job.phase === "call") {
      const child = runs.get(job.child);
      if (child.conclusion) {
        job.childExecuted = child.jobs.some(j => !j.retried && (j.childExecuted || j.stepOutcomes?.some(Boolean)));
        const ctx = { ...context(child), jobs: jobResults(child.jobs) };
        job.outputs = Object.fromEntries(Object.entries(child.spec.outputs ?? {}).map(([name, output]) =>
          [name, interpolate(output?.value ?? output, ctx)]));
        settleJob(run, job, child.conclusion, "workflow_call");
      }
      return;
    }
    if (run.jobs.some(other => job.needs.includes(other.id) && !terminal(other))) return;
    const ctx = context(run, job);
    if (!allowed(job.if, ctx)) { settleJob(run, job, "skipped", "condition"); return; }
    if (job.strategy?.maxParallel && run.jobs.filter(j => j.id === job.id && !terminal(j) &&
        (j.eligibleAt != null || j.phase === "call")).length >= job.strategy.maxParallel) {
      transition(run, job, "parallelism", "max-parallel");
      return;
    }
    if (!admit(run, job, job, ctx)) return;
    const env = job.environment && interpolate(job.environment.name ?? job.environment, ctx);
    if (env && config.protectedEnvironments?.includes(env) && !run.approvals?.includes(env)) {
      transition(run, job, "environment", env);
      return;
    }
    if (job.uses) {
      const current = definitions.get(keyOf(run.event.repository, job.uses));
      const def = current?.revisions?.get(run.revision) ?? current;
      const depth = (run.event.callDepth ?? 0) + 1;
      if (!def?.spec.on.includes("workflow_call") || depth >= 10) {
        settleJob(run, job, "failure", "unavailable reusable workflow or nesting limit");
        return;
      }
      const inputs = Object.fromEntries(Object.entries(job.with ?? {}).map(([k, v]) => [k, interpolate(v, ctx)]));
      const event = { ...run.event, type: "workflow_call", callDepth: depth, inputs, parent: run.id,
        caller: JSON.stringify([run.event.caller, run.workflow, job.id, job.matrix]),
        revision: def.metadata.revision ?? run.revision };
      const match = matchEvent(def.spec, event);
      if (match.decision !== "matched") { settleJob(run, job, "failure", match.reason); return; }
      const child = submit({ ...event, inputs: match.inputs }, job.uses, def.spec);
      for (const nested of child.jobs) nested.permissions = nested.permissions.filter(p => permits(job.permissions, p));
      job.child = child.id;
      job.startedAt = now;
      hooks?.check?.(run, job);
      transition(run, job, "call", "workflow_call");
      return;
    }
    job.labels = labels(run, job);
    job.eligibleAt = now;
    job.expires = now + config.queueTimeout;
    if (ent && !config.pools.some(p => compatible(p, run, job)) && config.pools.some(p => compatible(p, run, job, false))) {
      ent.violations++;
      log("violation", run, job, { reason: "runner group access" });
    }
    transition(run, job, "capacity");
  }
  function progress(run) {
    if (!active.has(run.id) || run.phase === "result") return;
    if (run.phase !== "admitted") {
      if (run.options.notBefore > now) { transition(run, null, "deferred", run.options.delayReason ?? "retry eligibility"); return; }
      if (run.event.approval && !run.approved) { transition(run, null, "approval", "workflow approval"); return; }
      if (!admit(run, null, run.spec, context(run))) return;
      transition(run, null, "admitted");
    }
    for (const job of run.jobs) {
      if (terminal(job)) continue;
      if (job.phase === "cleanup") {
        if (job.due <= now) settleJob(run, job, "cancelled", job.reason);
      } else if (job.phase === "running") {
        if (job.due <= now) finishStep(run, job);
      } else if (job.phase === "assigned") {
        if (job.due <= now) {
          if (job.expires <= now) settleJob(run, job, "failure", "queue expired");
          else if (job.ack > now) requeue(run, job, "acknowledgement expired");
          else start(run, job, runners.get(job.runner));
        }
      } else if (job.eligibleAt != null) {
        if (job.expires <= now) settleJob(run, job, "failure", "queue expired");
      } else ready(run, job);
    }
    if (!complete(run)) return;
    const outcome = result(run.jobs.filter(j => !j.retried));
    if (run.cancelling) settle(run, "cancelled", run.cancelling);
    else if (run.options.deferResult && outcome !== "cancelled") {
      // A board can combine findings from workflows sharing this group.
      // Do not deadlock that barrier after all physical work is complete.
      releaseGroup(run);
      transition(run, null, "result", "checks pending");
    }
    else settle(run, outcome === "skipped" ? "success" : outcome);
  }

  function nextStep(run, job) {
    const pool = pools.get(job.pool);
    while (job.cursor < job.steps.length) {
      const step = job.steps[job.cursor], options = job.stepOptions?.[job.cursor] ?? {};
      const ctx = context(run, job);
      if (!allowed(options.if, ctx)) { job.cursor++; continue; }
      const ticket = JSON.stringify([config.seed, drawKey(run, job), job.cursor]);
      const duration = run.options.durations?.[job.id];
      const seconds = duration == null ? stepDemand(config, run, job, pool, step, options, ticket) :
        duration / job.steps.length / (pool.speed ?? 1);
      const end = now + seconds + (job.cursor === 0 && duration == null ? config.setupSeconds : 0);
      if (!Number.isFinite(end) || end <= now) fail("Invalid job duration");
      job.due = Math.min(end, job.deadline, now + (options.timeoutMinutes ?? Infinity) * 60);
      job.timedOut = end > job.due;
      (job.stepOutcomes ??= [])[job.cursor] = "running";
      hooks?.step?.(run, job, step);
      if (config.fidelity === "detailed") log("step", run, job, { step, cursor: job.cursor });
      return;
    }
    const ctx = context(run, job);
    job.outputs = Object.fromEntries(Object.entries(job.outputs ?? {}).map(([k, v]) => [k, interpolate(v, ctx)]));
    settleJob(run, job, job.error ? "failure" : "success", job.error ?? "steps completed");
  }
  function finishStep(run, job) {
    const index = job.cursor, step = job.steps[index], options = job.stepOptions?.[index] ?? {};
    const model = config.models?.[step] ?? {};
    let error = job.timedOut ? "timeout" : model.permission && !permits(job.permissions, model.permission) ?
      "permission denied" : run.options.failStep === step || run.options.failSteps?.includes(step) ||
      run.options.failJob === job.id && index + 1 === job.steps.length ||
      options.outcome === "failure" || draw(drawKey(run, job), index, "failure") <
        (options.failureRate ?? model.failureRate ?? config.failureRate ?? 0) ? step : null;
    const ctx = context(run, job);
    if (!error && config.fidelity === "detailed") {
      const name = interpolate(options.with?.name ?? options.artifact ?? "dist", ctx);
      const artifact = keyOf(run.lineage, name);
      if (step === "upload-artifact" || step === "upload-pages") artifacts.set(artifact,
        { job: job.key, available: now, expires: now + (options.retentionDays ? options.retentionDays * 86400 :
          config.retention ?? 90 * 86400), bytes: options.bytes ?? 0 });
      if (step === "download-artifact" && !(artifacts.get(artifact)?.expires > now)) error = "artifact unavailable";
      if (step === "cache") {
        const key = interpolate(options.with?.key ?? options.key ?? "default", ctx);
        const scope = ref => JSON.stringify([run.event.repository, ref, key]);
        const id = scope(run.event.ref);
        job.cacheHit = cache.get(id) > now || cache.get(scope(`refs/heads/${run.event.defaultBranch ?? "main"}`)) > now;
        if (job.cacheHit) totals.hits++;
        else totals.misses++;
        (job.saveCache ??= []).push(id);
      }
    }
    const tolerate = flag(options.continueOnError, ctx);
    (job.stepOutcomes ??= [])[index] = error ? "failure" : "success";
    if (options.id) job.results[options.id] = { outputs: options.outputs ?? model.outputs ?? {},
      outcome: error ? "failure" : "success", conclusion: error && !tolerate ? "failure" : "success" };
    if (error && !tolerate) job.error = error;
    job.cursor++;
    if (job.deadline <= now && (job.cursor < job.steps.length || job.timedOut)) settleJob(run, job, "failure", "job timeout");
    else nextStep(run, job);
  }
  function start(run, job, runner) {
    if (fleet) runner.used = true;
    if (runner.phase !== "draining") runner.phase = "busy";
    job.grants.at(-1).started = true;
    job.startedAt ??= now;
    job.warm = runner.warm;
    if (run.startedAt == null) {
      run.startedAt = now;
      downstream(run, "in_progress");
    }
    const pool = pools.get(job.pool);
    job.deadline = now + Math.min(pool.limit ?? (["persistent", "ephemeral"].includes(pool.kind) ? 5 * 86400 : 21600),
      (job.timeoutMinutes ?? run.spec.timeoutMinutes ?? 360) * 60);
    if (job.remaining == null && now - job.eligibleAt > config.slo) totals.slo++;
    transition(run, job, "running");
    hooks?.check?.(run, job);
    hooks?.lineage?.start(run, job, pool, now);
    if (job.remaining != null) {
      job.due = now + job.remaining;
      delete job.remaining;
    } else {
      totals.inference += run.options.inference ?? 0;
      nextStep(run, job);
    }
  }
  function requeue(run, job, reason) {
    release(run, job);
    job.previousRunner = job.runner;
    delete job.runner;
    delete job.pool;
    transition(run, job, "capacity", reason);
  }
  const down = o => o.start <= now && now < o.end;
  function unavailable(pool) {
    return offline.has(pool.id) || pool.outages?.some(down) || !!pool.dependencies?.some(id => offline.has(id) ||
      config.enterprise.infrastructure.find(d => d.id === id).outages?.some(down));
  }
  function maintain() {
    for (const row of runners.values()) {
      const pool = pools.get(row.pool);
      if (fleet && row.phase === "provisioning" && row.available <= now) {
        const stats = fleet.stats.get(row.pool);
        if (draw(row.pool, row.request, "failure") < (pool.startupFailure ?? 0)) {
          terminate(row, "failed");
          stats.retryAt = now + Math.max(1, pool.cooldown ?? control.interval);
          continue;
        }
        stats.latency += now - row.requested;
        stats.ready++;
        Object.assign(row, { phase: idle, since: now });
        log("ready", null, null, { pool: row.pool, runner: row.id });
        changed = true;
      }
      if (unavailable(pool) || offline.has(row.id)) {
        if (fleet && row.phase === "provisioning") continue;
        if (row.job) {
          const run = runs.get(row.run), job = run.jobs.find(j => j.key === row.job);
          if (job.phase === "assigned") requeue(run, job, "runner disappeared");
          else settleJob(run, job, job.phase === "cleanup" ? "cancelled" : "failure", "runner lost");
        }
        row.phase = "offline";
      } else if (row.phase === "offline") Object.assign(row, { phase: idle, since: now });
      else if (row.phase === "provisioning" && row.available <= now) {
        if (draw(row.id, now, "startup") < (pool.startupFailure ?? 0)) {
          row.available = now + Math.max(1, pool.cooldown ?? 60);
          log("startup failure", null, null, { runner: row.id });
        } else {
          Object.assign(row, { phase: "idle", since: now });
          log("online", null, null, { runner: row.id });
          changed = true;
        }
      }
    }
  }
  function allocate() {
    const waiting = [];
    const credits = new Map();
    for (const run of live()) for (const job of run.jobs) {
      const org = run.event.organization, quota = config.quotas?.[org];
      if (quota != null && !credits.has(org)) credits.set(org, quota - (usage.get(org) ?? 0));
      if (quota != null && job.phase === "assigned") credits.set(org, credits.get(org) - 1);
      if (quota != null && job.phase === "cleanup" && credits.get(org) <= 0) {
        settleJob(run, job, "cancelled", "cleanup budget exhausted");
      } else if (quota != null && job.phase === "running") {
        if (credits.get(org) <= 0) {
          job.remaining = job.due - now;
          release(run, job);
          transition(run, job, "quota", "organization service budget");
        } else credits.set(org, credits.get(org) - 1);
      } else if (quota != null && job.phase === "cleanup") credits.set(org, credits.get(org) - 1);
      if (WAITING.includes(job.phase)) waiting.push({ run, job });
    }
    // Enterprise gates: stop budgets, hypothetical hardware caps and reservations.
    const occupancy = new Map(), classes = new Map();
    if (ent) {
      audit();
      for (const r of runners.values()) if (r.job) {
        const org = runs.get(r.run).event.organization, p = pools.get(r.pool);
        bump(occupancy, `${p.id}|${org}`);
        bump(classes, `${p.hardwareClass}|${org}`);
      }
    }
    const gate = (pool, run) => {
      if (!ent) return null;
      const budget = budgetGate(config.enterprise, ent, pool, run.event);
      if (budget) return ["budget", budget];
      const cap = capGate(config.enterprise, classes, pool, run.event);
      return cap ? ["policy", cap] : null;
    };
    const available = [...runners.values()].filter(r => r.phase === idle);
    const opening = [...runners.values()].filter(r => r.phase === "provisioning");
    const count = new Map(), hosted = new Map();
    for (const r of runners.values()) {
      count.set(r.pool, (count.get(r.pool) ?? 0) + 1);
      if (r.job && ["hosted", "larger"].includes(pools.get(r.pool).kind)) {
        const org = runs.get(r.run).event.organization;
        hosted.set(org, (hosted.get(org) ?? 0) + 1);
      }
    }
    const score = r => {
      const p = pools.get(r.pool);
      return p.reserved ? -2 : p.emergency ? -1 : config.policy === "cost" ? (p.price ?? 0) / (p.speed ?? 1) : 0;
    };
    const reserved = r => pools.get(r.pool).reserve ?? 0;
    available.sort((a, b) => reserved(a) - reserved(b) || score(a) - score(b));
    let shares = allocation, used = service;
    const by = config.enterprise?.policies.shareBy;
    if (by && by !== "repository") {
      // Hypothetical fair share across organizations or teams, aggregated from per-repository service.
      shares = new Map();
      used = new Map();
      const unit = repo => unitOf(config, { repository: repo, organization: ent.units[repo] });
      for (const [repo, n] of allocation) bump(shares, unit(repo), n);
      for (const [repo, row] of service) {
        const total = used.get(unit(repo)) ?? usageRow();
        for (const key of Object.keys(total)) total[key] += row[key];
        used.set(unit(repo), total);
      }
    }
    const rank = (a, b) => rankJobs(config, shares, last, a, b, now, used, supply);
    waiting.sort(rank);
    const flexible = (pool, run, job) => config.pools.some(other =>
      other !== pool && other.max > 0 && !other.reserve && compatible(other, run, job));
    for (let k = 0; k < waiting.length; k++) {
      const { run, job } = waiting[k];
      const { organization: org, repository } = run.event;
      if (credits.get(org) <= 0) { transition(run, job, "quota", "organization service budget"); continue; }
      const matches = pool => compatible(pool, run, job) && !unavailable(pool) &&
        (!["hosted", "larger"].includes(pool.kind) || (hosted.get(org) ?? 0) < (config.hostedLimit ?? Infinity)) &&
        !gate(pool, run);
      const canGrant = r => {
        const pool = pools.get(r.pool);
        if (!matches(pool)) return false;
        const reserved = ent ? held(config.enterprise, occupancy, pool, org) : 0;
        if (reserved && available.filter(other => other.pool === pool.id).length <= reserved) return false;
        if (!pool.reserve || !flexible(pool, run, job) ||
            available.filter(other => other.pool === pool.id).length > pool.reserve) return true;
        // Only borrow protected slots under an enforced bound, never a predicted duration.
        const bound = (pool.ack ?? 0) + (job.timeoutMinutes ?? run.spec.timeoutMinutes ?? 360) * 60 + config.cleanup;
        return bound <= config.backfillSeconds && !waiting.some(other =>
          ["capacity", "provisioning"].includes(other.job.phase) && compatible(pool, other.run, other.job) &&
          !flexible(pool, other.run, other.job));
      };
      let i = available.findIndex(r => job.previousRunner !== r.id && canGrant(r));
      if (i === -1) i = available.findIndex(canGrant);
      if (i === -1) {
        const pending = opening.findIndex(r => matches(pools.get(r.pool)));
        const scale = !fleet && pending < 0 && config.fidelity !== "aggregate" &&
          config.pools.find(p => (count.get(p.id) ?? 0) < p.max && matches(p));
        if (pending >= 0) opening.splice(pending, 1);
        else if (scale) {
          addRunner(scale, false);
          count.set(scale.id, (count.get(scale.id) ?? 0) + 1);
          changed = true;
        }
        let blocked = null;
        if (ent && pending < 0 && !scale) {
          const gates = config.pools.filter(p => compatible(p, run, job) && !unavailable(p)).map(p => gate(p, run));
          if (gates.length && gates.every(Boolean)) blocked = gates[0];
        }
        if (pending >= 0 || scale) transition(run, job, "provisioning");
        else if (blocked) transition(run, job, ...blocked);
        else transition(run, job, "capacity");
        continue;
      }
      const [runner] = available.splice(i, 1), pool = pools.get(runner.pool);
      (job.grants ??= []).push({ pool: pool.id, assigned: 0, execution: 0, cleanup: 0 });
      if (credits.has(org)) credits.set(org, credits.get(org) - 1);
      if (["hosted", "larger"].includes(pool.kind)) hosted.set(org, (hosted.get(org) ?? 0) + 1);
      if (ent) {
        bump(occupancy, `${pool.id}|${org}`);
        bump(classes, `${pool.hardwareClass}|${org}`);
        if (shares !== allocation) bump(shares, unitOf(config, run.event));
      }
      Object.assign(runner, { phase: "assigned", job: job.key, run: run.id, since: now });
      Object.assign(job, { runner: runner.id, pool: pool.id, assignedAt: now, ack: now + (pool.ack ?? 0),
        due: Math.min(job.expires, now + Math.min(pool.ack ?? 0, config.acknowledgementTimeout)) });
      transition(run, job, "assigned", runner.id);
      last = repository;
      allocation.set(repository, (allocation.get(repository) ?? 0) + 1);
      if (["fair", "weighted", "service", "weighted-service", "dominant"].includes(config.policy)) {
        const rest = waiting.splice(k + 1);
        rest.sort(rank);
        waiting.push(...rest);
      }
      if (job.ack === now) start(run, job, runner);
    }
    if (fleet) {
      if (!changed) reconcile(waiting, hosted);
      return;
    }
    for (const pool of pools.values()) {
      if (unavailable(pool)) continue;
      for (let n = count.get(pool.id) ?? 0; n < pool.min; n++) { addRunner(pool, false); changed = true; }
      for (const r of available) if (r.pool === pool.id && count.get(pool.id) > pool.min &&
          r.since + (pool.cooldown ?? 60) <= now) {
        runners.delete(r.id);
        count.set(pool.id, count.get(pool.id) - 1);
        log("scale-down", null, null, { runner: r.id });
      }
    }
  }
  function reconcile(waiting, hosted) {
    const { state, stats } = fleet;
    if (state.next <= now) state.next = now + control.interval;
    const remaining = () => (control.budget ?? Infinity) - totals.infrastructure;
    const rent = pool => pool.quantum * (pool.idlePrice ?? 0);
    const queue = new Map(), load = new Map(), counts = new Map(), busy = new Map();
    for (const row of runners.values()) {
      const pool = pools.get(row.pool);
      if (row.phase === idle && !(row.paidUntil > now) && rent(pool)) {
        if (rent(pool) > remaining()) { terminate(row); continue; }
        totals.infrastructure += rent(pool);
        row.paidUntil = now + pool.quantum;
      }
      counts.set(pool.organization, (counts.get(pool.organization) ?? 0) + 1);
      if (row.job) busy.set(row.pool, (busy.get(row.pool) ?? 0) + 1);
    }
    const slots = new Map();
    for (const { run, job } of waiting) {
      if (!["capacity", "provisioning"].includes(job.phase)) continue;
      const org = run.event.organization;
      const pool = config.pools.find(p => (busy.get(p.id) ?? 0) + (queue.get(p.id) ?? 0) < p.max &&
        compatible(p, run, job) && !unavailable(p) &&
        (!["hosted", "larger"].includes(p.kind) || (slots.get(org) ?? hosted.get(org) ?? 0) < (config.hostedLimit ?? Infinity)));
      if (!pool) continue;
      if (["hosted", "larger"].includes(pool.kind)) slots.set(org, (slots.get(org) ?? hosted.get(org) ?? 0) + 1);
      queue.set(pool.id, (queue.get(pool.id) ?? 0) + 1);
    }
    for (const run of live()) if (run.phase === "admitted") for (const job of run.jobs) {
      if (terminal(job) || ["environment", "quota", "budget", "policy", "group", "call"].includes(job.phase)) continue;
      const estimate = demand(run, job);
      if (!estimate) continue;
      const id = job.runner ? job.pool : estimate.pool.id;
      const seconds = Math.min(stats.get(id).horizon, Math.max(1, estimate.seconds - job.usage));
      load.set(id, (load.get(id) ?? 0) + seconds);
    }
    const order = [...pools.values()];
    if (control.policy === "budget-constrained") {
      const benefit = p => ((queue.get(p.id) ?? 0) + 1) / (p.startupCost + rent(p) || 1e-9);
      order.sort((a, b) => benefit(b) - benefit(a));
    }
    for (const pool of order) {
      const { id, organization } = pool, s = stats.get(id);
      const rows = [...runners.values()].filter(r => r.pool === id);
      const d = fleet.decide(now, pool, rows, queue.get(id) ?? 0, load.get(id) ?? 0, definitions, schedules);
      const quota = (control.quotas?.[organization] ?? 10000) - (counts.get(organization) ?? 0);
      const limit = Math.min(quota, pool.pendingLimit - d.pending);
      // Pace discretionary starts; keep a reserve for later arrivals and idle leases.
      const allowance = control.policy === "budget-constrained" ?
        control.budget * Math.min(1, .2 + .8 * (now - config.start + d.horizon) / control.budgetHorizon) : control.budget;
      let applied = 0, reason = "hold";
      if (unavailable(pool)) reason = "offline";
      else if (d.change > 0) {
        reason = "request";
        while (applied < d.change) {
          if (s.retryAt > now) { reason = "failure backoff"; break; }
          if (applied >= limit) { reason = applied >= quota ? "quota" : "pending limit"; break; }
          if (totals.infrastructure + pool.startupCost + rent(pool) > allowance) { reason = "budget"; break; }
          addRunner(pool, false);
          applied++;
        }
      } else if (d.change < 0) {
        reason = "idle expiry";
        for (const row of rows) {
          if (applied <= d.change) break;
          if (row.phase !== idle || row.since + pool.idleExpiry > now) continue;
          terminate(row);
          applied--;
        }
      }
      if (applied) {
        if (s.direction && Math.sign(applied) !== s.direction) s.reversals++;
        s.direction = Math.sign(applied);
        s.coolUntil = now + (pool.cooldown ?? 60);
        counts.set(organization, (counts.get(organization) ?? 0) + applied);
        changed = true;
      }
      log("fleet decision", null, null, { ...d, quota, limit, applied, reason, spent: totals.infrastructure,
        allowance: allowance ?? null });
    }
  }
  function calendar() {
    for (const [key, at] of schedules) if (at <= now) {
      const { repository, id, spec, metadata } = definitions.get(key);
      schedules.set(key, at + 60);
      if (!cronMatches(spec.cron || "0 6 * * *", at + (config.epoch ?? 0))) continue;
      const jitter = Math.floor(draw(key, at) * (config.jitter ?? 0));
      const delay = jitter + (active.size >= config.overload ? config.overloadDelay ?? 0 : 0);
      const rows = publish({ ...metadata, repository, type: "schedule", scheduledAt: at }, id);
      for (const run of rows) if (delay) Object.assign(run.options, { notBefore: at + delay, delayReason: "schedule delivery" });
    }
  }
  function pump() {
    calendar();
    do {
      changed = false;
      maintain();
      for (const run of live()) progress(run);
      allocate();
    } while (changed);
  }
  function nextTime() {
    let next = fleet ? fleet.state.next : Infinity;
    const consuming = new Map();
    for (const at of schedules.values()) next = Math.min(next, at);
    for (const run of live()) {
      if (run.options.notBefore > now) next = Math.min(next, run.options.notBefore);
      for (const j of run.jobs) {
        if (terminal(j)) continue;
        if (j.phase === "retry" && j.ready > now) next = Math.min(next, j.ready);
        if (WAITING.includes(j.phase)) next = Math.min(next, j.expires);
        const org = run.event.organization;
        if ((j.phase === "running" || j.phase === "cleanup") && config.quotas?.[org] != null)
          consuming.set(org, (consuming.get(org) ?? 0) + 1);
        if (["running", "cleanup", "assigned"].includes(j.phase)) next = Math.min(next, j.due);
      }
    }
    for (const [org, count] of consuming) {
      const remaining = config.quotas[org] - (usage.get(org) ?? 0);
      next = Math.min(next, now + Math.min(1, remaining / count));
    }
    for (const { start, end } of [...config.pools, ...config.enterprise?.infrastructure ?? []].flatMap(p => p.outages ?? [])) {
      if (start > now) next = Math.min(next, start);
      if (end > now) next = Math.min(next, end);
    }
    for (const r of runners.values()) {
      if (r.phase === "provisioning") next = Math.min(next, r.available);
      const p = pools.get(r.pool), due = r.since + (p.cooldown ?? 60);
      if (fleet && r.phase === idle && r.paidUntil > now) next = Math.min(next, r.paidUntil);
      if (!fleet && r.phase === "idle" && p.max > p.min && due > now) next = Math.min(next, due);
    }
    return next;
  }
  // Interference: waiting while a runner this job may use serves another organization.
  // Opportunity: waiting while an idle runner exists that runner-group access withholds.
  function contend(dt) {
    const busy = new Map(), idlePools = new Set();
    for (const r of runners.values()) {
      if (r.job) {
        if (!busy.has(r.pool)) busy.set(r.pool, new Set());
        busy.get(r.pool).add(runs.get(r.run).event.organization);
      } else if (r.phase === idle) idlePools.add(r.pool);
    }
    const { interference, contention, opportunity } = ent;
    for (const run of live()) for (const job of run.jobs) {
      if (!["capacity", "provisioning", "budget", "policy"].includes(job.phase) || !job.labels) continue;
      const org = run.event.organization, culprits = new Set();
      let withheld = false;
      for (const pool of config.pools) {
        if (!compatible(pool, run, job, false)) continue;
        if (!pool.access || admits(pool.access, run.event, run.workflow)) {
          for (const other of busy.get(pool.id) ?? []) if (other !== org) culprits.add(other);
        } else if (idlePools.has(pool.id)) withheld = true;
      }
      if (withheld) opportunity[org] = (opportunity[org] ?? 0) + dt;
      if (!culprits.size) continue;
      interference[org] = (interference[org] ?? 0) + dt;
      const row = contention[org] ??= {};
      for (const other of culprits) row[other] = (row[other] ?? 0) + dt / culprits.size;
    }
  }
  function audit() {
    for (const b of config.enterprise.budgets) {
      const amount = spent(ent, b), fraction = b.limit ? amount / b.limit : amount > 0 || b.stop ? 1 : 0;
      const level = Math.max(0, ...b.alerts.filter(a => fraction >= a));
      if (level > (ent.alerts[b.id] ?? 0)) {
        ent.alerts[b.id] = level;
        log("budget alert", null, null, { budget: b.id, threshold: level, spent: amount, limit: b.limit });
      }
      if (b.stop && amount >= b.limit && ent.exhausted[b.id] == null) {
        ent.exhausted[b.id] = now;
        log("budget exhausted", null, null, { budget: b.id, spent: amount, limit: b.limit });
      }
    }
  }
  function charge(dt) {
    totals.capacity += runners.size * dt;
    if (ent) contend(dt);
    for (const run of live()) for (const job of run.jobs) {
      if (terminal(job) || job.phase === "running" || job.phase === "cleanup") continue;
      const phase = run.phase === "admitted" ? job.phase : run.phase;
      const waits = job.waits ??= {};
      waits[phase] = (waits[phase] ?? 0) + dt;
      if (fleet && ["capacity", "provisioning"].includes(phase)) {
        const pool = config.pools.find(p => p.max && compatible(p, run, job));
        if (pool) fleet.stats.get(pool.id).shortfall += dt;
      }
    }
    for (const runner of runners.values()) {
      const pool = pools.get(runner.pool);
      if (runner.phase === "offline" || runner.phase === "provisioning") totals.offline += dt;
      else {
        online.set(pool.id, online.get(pool.id) + dt);
        consume(supply, pool, dt);
      }
      if (!fleet) totals.infrastructure += dt * (pool.idlePrice ?? 0);
      if (!runner.job) continue;
      const run = runs.get(runner.run), job = run.jobs.find(j => j.key === runner.job);
      const repo = run.event.repository;
      if (!service.has(repo)) service.set(repo, usageRow());
      consume(service.get(repo), pool, dt);
      job.grants.at(-1)[job.phase === "running" ? "execution" : job.phase] += dt;
      if (job.phase === "assigned") continue;
      const cost = dt * (pool.price ?? config.pricing.perSecond ?? 0);
      totals.service += dt;
      totals.cost += cost;
      job.usage += dt;
      job.cost += cost;
      if (ent) {
        const { billed, charged } = accrue(config.enterprise, ent, pool, run.event, job.grants.at(-1), dt);
        totals.billed += billed;
        totals.charged += charged;
      }
      const org = run.event.organization;
      if (org != null) {
        const used = (usage.get(org) ?? 0) + dt, limit = config.quotas?.[org];
        usage.set(org, Math.abs(limit - used) <= Number.EPSILON * Math.max(1, now, limit) ? limit : used);
      }
    }
  }
  function advance(until) {
    if (!Number.isFinite(until) || until < now) fail(`Actions clock cannot move from ${now} to ${until}`);
    if (changed) pump();
    while (now < until) {
      const due = nextTime(), next = Math.min(until, due);
      if (!(next > now)) fail("Non-advancing Actions clock");
      charge(next - now);
      now = next;
      if (now === due) pump();
    }
  }
  function setOnline(id, online) {
    if (!pools.has(id) && !runners.has(id) && !config.enterprise?.infrastructure.some(d => d.id === id))
      fail("Unknown runner, pool or shared dependency");
    if (online) offline.delete(id);
    else offline.add(id);
    changed = true;
    log(online ? "online" : "offline", null, null, { id });
  }
  function resize(id, capacity) {
    const pool = pools.get(id);
    if (!pool || !Number.isSafeInteger(capacity) || capacity < 0 || capacity > 10000) fail("Invalid runner resize");
    if (fleet && (capacity > pool.max || capacity < pool.warm)) fail("Resize outside fleet limits");
    pool.min = pool.max = pool.capacity = capacity;
    const rows = [...runners.values()].filter(r => r.pool === id && r.phase !== "draining");
    for (const r of rows.slice(capacity)) {
      if (r.job) {
        r.phase = "draining";
        if (fleet) log("draining", null, null, { runner: r.id, pool: id });
      } else terminate(r);
    }
    changed = true;
    log("resized", null, null, { pool: id, capacity });
  }
  // Self-hosted fleet settings. Authorization belongs to the caller's control plane.
  function tune(id, settings) {
    const pool = pools.get(id), keys = ["min", "max", "warm", "idleExpiry", "cooldown"];
    const next = { ...pool, ...settings };
    if (!pool || Object.keys(settings).some(k => !keys.includes(k)) ||
        !keys.every(k => next[k] == null || Number.isSafeInteger(next[k]) && next[k] >= 0 && next[k] <= 10000) ||
        next.min > next.max || fleet && next.warm > next.max) fail("Invalid runner fleet settings");
    Object.assign(pool, settings);
    changed = true;
    log("tuned", null, null, { pool: id, ...settings });
  }
  // Runner groups, budgets and policies. Authorization belongs to the caller's control plane.
  function administer(command) {
    if (!ent) fail("No enterprise configuration");
    const candidate = structuredClone({ ...config, enterprise: applyCommand(structuredClone(config.enterprise), command) });
    if (command.type === "assign") {
      const pool = candidate.pools.find(p => p.id === command.pool) ?? fail("Unknown runner pool");
      if (command.group == null) delete pool.group;
      else pool.group = command.group;
    }
    enterpriseConfig(candidate);
    config.enterprise = candidate.enterprise;
    for (const pool of config.pools) {
      const group = candidate.pools.find(p => p.id === pool.id).group;
      if (group == null) delete pool.group;
      else pool.group = group;
    }
    enterpriseConfig(config);
    for (const id of Object.keys(ent.exhausted)) {
      const b = config.enterprise.budgets.find(x => x.id === id);
      if (!b || spent(ent, b) < b.limit) delete ent.exhausted[id];
    }
    for (const id of Object.keys(ent.alerts)) if (!config.enterprise.budgets.some(b => b.id === id)) delete ent.alerts[id];
    ent.commands++;
    changed = true;
    log("administration", null, null, { command: command.type, target: command.group ?? command.pool ?? command.id ?? command.target ?? null });
  }
  function checkpoint() {
    return structuredClone({ version: 1, config, now, serial, sequence, replica, last, totals, events,
      ...(fleet && { fleet: fleet.state, changed }), ...(ent && { enterprise: ent }),
      runs: [...runs], active: [...active], definitions: [...definitions].map(([key, def]) =>
        [key, def.revisions ? { ...def, revisions: [...def.revisions] } : def]), schedules: [...schedules], groups: [...groups],
      runners: [...runners], offline: [...offline], usage: [...usage], allocation: [...allocation],
      service: [...service], supply, online: [...online],
      cache: [...cache], artifacts: [...artifacts] });
  }
  function check() {
    if (fleet) {
      if (totals.infrastructure > control.budget) fail("Provisioning budget exceeded");
      const counts = new Map();
      for (const pool of pools.values()) {
        const rows = [...runners.values()].filter(r => r.pool === pool.id);
        const count = (counts.get(pool.organization) ?? 0) + rows.length;
        counts.set(pool.organization, count);
        if (count > control.quotas?.[pool.organization] || rows.filter(r => r.phase !== "draining").length > pool.max ||
            rows.filter(r => r.phase === "provisioning").length > pool.pendingLimit) fail("Runner fleet limit exceeded");
      }
    }
    const assigned = new Set();
    for (const run of live()) {
      if (!run || run.conclusion) fail("Invalid active Actions run");
      for (const job of run.jobs) {
        if (!["running", "cleanup", "assigned"].includes(job.phase)) continue;
        if (assigned.has(job.runner) || runners.get(job.runner)?.job !== job.key ||
            runners.get(job.runner).pool !== job.pool || !compatible(pools.get(job.pool), run, job, false) ||
            run.jobs.some(n => job.needs.includes(n.id) && !terminal(n))) fail("Invalid Actions assignment or dependency");
        assigned.add(job.runner);
      }
    }
    for (const r of runners.values()) if (!pools.has(r.pool) || r.job && !assigned.has(r.id)) fail("Leaked Actions runner");
    const rows = [...service.values()];
    const occupied = rows.reduce((sum, row) => sum + row.occupied, 0);
    const tolerance = Math.max(1, totals.capacity) * 1e-8;
    if (!Number.isFinite(occupied) || Math.abs(supply.occupied + totals.offline - totals.capacity) > tolerance ||
        occupied > supply.occupied + tolerance || totals.service > occupied + tolerance ||
        totals.wasted > totals.service + tolerance) fail("Actions runner capacity imbalance");
    for (const key of resources) {
      const used = rows.reduce((sum, row) => sum + row[key], 0);
      const capacity = config.pools.reduce((sum, pool) => sum + online.get(pool.id) * (pool[key] ?? 0), 0);
      if (!Number.isFinite(used) || !Number.isFinite(capacity) || used > capacity + Math.max(1, capacity) * 1e-8)
        fail(`Actions ${key} capacity imbalance`);
    }
    if (!Number.isFinite(now) || serial !== runs.size || totals.runs !== runs.size ||
        active.size + totals.completed !== totals.runs) fail("Lost Actions execution");
    if (ent) checkEnterprise();
    return true;
  }
  function checkEnterprise() {
    const e = config.enterprise, close = (a, b) => Math.abs(a - b) <= 1e-8 * Math.max(1, Math.abs(a), Math.abs(b));
    let billed = 0, charged = 0;
    for (const run of runs.values()) for (const job of run.jobs) for (const g of job.grants ?? []) {
      billed += g.billed ?? 0;
      charged += g.charged ?? 0;
    }
    if (!close(billed, totals.billed) || !close(charged, totals.charged)) fail("Enterprise billing is not conserved");
    for (const [rows, total] of [[ent.spend, totals.billed], [ent.charged, totals.charged]]) {
      for (const kind of ["enterprise", "organization", "team", "repository"]) {
        const amount = Object.entries(rows).reduce((n, [key, x]) => key.startsWith(`${kind}:`) ? n + x : n, 0);
        if (!close(amount, total)) fail(`Enterprise ${kind} spend is not conserved`);
      }
    }
    // A stop budget never admits a billable grant after it is exhausted.
    for (const run of live()) for (const job of run.jobs) {
      if (!["assigned", "running", "cleanup"].includes(job.phase)) continue;
      const pool = pools.get(job.pool), keys = scopes(e, run.event);
      for (const b of e.budgets) {
        const rate = b.basis === "chargeback" ? chargeRate(e, pool) : billingRate(e, pool);
        if (b.stop && rate > 0 && keys.includes(`${b.scope}:${b.target}`) && ent.exhausted[b.id] <= job.assignedAt)
          fail(`Budget ${b.id} admitted work after exhaustion`);
      }
    }
  }
  if (saved) check();
  return { submit, batch, publish, register, cancel, rerun, approve, advance, nextTime, resolve, resize, setOnline, check,
    tune, administer,
    merged() { totals.merges++; },
    get version() { return version; },
    // Read-only view for control planes; mutate only through administer, tune, resize and setOnline.
    get config() { return config; },
    get service() { return totals.service; },
    get waiting() {
      let count = 0;
      for (const id of active) for (const job of runs.get(id).jobs) if (WAITING.includes(job.phase)) count++;
      return count;
    },
    get: id => runs.get(id), get now() { return now; }, get pending() { return active.size; },
    snapshot: checkpoint, inspect: () => actionMetrics(checkpoint()),
    transactions: () => Array.from(runs.values()).flatMap(run =>
      run.jobs.filter(job => job.conclusion && job.usage).map(job => actionService(run, job))),
    assets: () => Array.from(definitions.values(), ({ id, repository, spec, metadata }) =>
      automationAsset({ id, repo: repository, kind: "actions", owner: metadata.owner,
        version: metadata.revision, installed: true, disabled: metadata.disabled,
        dependencies: spec.jobs.flatMap(job => job.uses ? [job.uses] : []) })),
    branch: () => createActionRuntime(config, checkpoint()) };
}
