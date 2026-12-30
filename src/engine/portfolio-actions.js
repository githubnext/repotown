import { createActionRuntime } from "./action-runtime.js";
import { defineActions, failedStep, TEST_STEPS } from "./actions.js";
import { matchEvent } from "./action-language.js";

function configuration(seed, { orgs, repos, reservations }) {
  const pools = [], quotas = [];
  for (const r of repos.values()) {
    // A native board has its own clock and spends its reservation there.
    if (r.reserved && !r.town) pools.push({ id: `reserved:${r.id}`, organization: r.org ?? r.id,
      reserved: r.id, capacity: r.reserved });
  }
  for (const p of [...orgs.values(), ...repos.values()]) {
    if (p.org) continue;
    const organization = p.id, emergency = p.emergency ?? 0;
    const capacity = (p.runners ?? 1) - (reservations.get(organization) ?? 0) - emergency;
    if (emergency) pools.push({ id: `emergency:${organization}`, organization, emergency: true, capacity: emergency });
    if (p.runnerPools) {
      for (const lane of p.runnerPools) pools.push({ id: `shared:${organization}:${lane.id}`, organization,
        capacity: lane.capacity, labels: lane.labels });
    } else pools.push({ id: `shared:${organization}`, organization, capacity });
    if (p.burst) pools.push({ id: `burst:${organization}`, organization, capacity: p.burst });
    if (p.quota != null) quotas.push([organization, p.quota]);
  }
  if (!pools.length) pools.push({ id: "empty", capacity: 0 });
  return { version: 1, seed, fidelity: "detailed", policy: "portfolio", pools, quotas: Object.fromEntries(quotas),
    stepSeconds: 1, setupSeconds: 0, queueTimeout: 1e12 };
}

const pull = w => ({ type: "pull_request", activity: w.revision ? "synchronize" : "opened",
  ref: `refs/pull/${w.id}/merge`, base: w.branch ?? "main",
  changedFiles: (w.files ?? []).map(f => f.path).filter(Boolean) });

export function portfolioWorkflow(w) {
  const workflow = defineActions(w.actions);
  return matchEvent(workflow, pull(w)).decision === "matched" ? workflow : null;
}

const estimate = id => ({ runsOn: "ubuntu-latest", jobs: [{ id, steps: [id], needs: [] }] });
const mainCheck = defineActions({ on: ["push"], permissions: ["contents:read"], jobs: [{ id: "test", steps: ["test"] }] });

// Portfolio slots are kernel time units. Actor, approval and release gates
// belong to the coordinator; only the Actions runtime can grant a runner.
export function portfolioActions(seed, index, saved, { pools, poolId, emit }) {
  const offers = new Map();
  const pool = w => pools.get(poolId(w));
  const counts = (w, kind) => pool(w).runs.counts[kind];
  const hooks = {
    event(e) {
      if (!["job.settled", "retry"].includes(e.type)) return;
      const { organization, kind } = runtime.get(e.run).event;
      const runs = pools.get(organization).runs, row = runs.counts[kind];
      if (e.type === "retry") { runs.nextRun++; row.requested++; }
      else if (["cancelled", "skipped"].includes(e.conclusion)) {
        row.cancelled++;
        row.wasted += e.usage;
      } else {
        row.completed++;
        if (e.conclusion === "failure") row.failed++;
      }
    },
  };
  let runtime = createActionRuntime(configuration(seed, index), saved, hooks);
  function submit(w, kind, actor, spec, options) {
    const event = { repository: w.repo, organization: poolId(w), actor, kind, work: w.id,
      parent: kind === "deploy" ? w.pushRun ?? w.ciRun ?? null : kind === "push" ? w.ciRun ?? null : w.previousRun ?? null,
      priority: w.priority ?? 0, incident: !!w.incident,
      sha: `portfolio:${w.id}:${w.revision ?? 1}`, ...(kind === "pr" ? pull(w) : kind === "push" ?
        { type: "push", ref: `refs/heads/${w.branch}`, branch: w.branch, onDefaultBranch: true } :
        { type: kind === "agent" ? "issues" : "deployment", ref: w.branch ?? "main" }) };
    const run = runtime.submit(event, kind === "agent" ? w.workflow ?? kind : kind === "pr" ? w.id : kind, spec, options);
    counts(w, kind).requested += run.jobs.length;
    pool(w).runs.nextRun += run.jobs.length;
    return run;
  }
  function enqueue(w) {
    const jobs = w.suite?.jobs;
    const durations = jobs ? Object.fromEntries(jobs.map(j => [j.id, j.steps.length])) : { ci: w.ci };
    const failSteps = jobs?.flatMap(j => j.steps).filter(step =>
      failedStep({ build: step === "build", test: TEST_STEPS.includes(step) }, w.files ?? []));
    const spec = w.suite ?? estimate("ci");
    if (w.checkOnly && w.admissionLabels?.length) spec.runsOn = w.admissionLabels;
    const run = submit(w, "pr", w.actor, spec, { durations, notBefore: w.queued,
      ...(failSteps?.length && { failStep: failSteps[0], failSteps }) });
    w.ciRun = run.id;
    if (jobs) w.build = run.jobs.reduce((n, job) => n + job.steps.length, 0);
    project(w, run);
  }
  function project(w, run) {
    if (!w.suite) return;
    w.jobs = run.jobs.map(({ id, key, needs, steps, phase, cursor, conclusion }) =>
      ({ id, key, needs, steps, cursor, phase: conclusion ?? (phase === "running" ? phase : "queued") }));
  }
  function cancel(w, reason) {
    for (const [kind, id] of [["pr", w.ciRun], [w.lease?.kind, w.lease?.id]]) {
      if (!id) continue;
      const run = runtime.get(id);
      if (run.conclusion) continue;
      runtime.cancel(id, reason);
      if (kind === "pr") project(w, run);
    }
    delete w.lease;
  }

  // An agent, main integration test or deployment hour needs a runner lease. A
  // pending request retains its place only while that lease remains valid.
  function offer(w, kind, actor, settle) {
    if (w.lease && (w.lease.actor !== actor || w.lease.kind !== kind)) cancel(w, "lease changed");
    if (!w.lease) {
      const push = kind === "push", step = push ? "test" : kind;
      const failure = push ? !w.mainTest : kind === "agent" && w.remaining === 1 && (w.failed || w.execution?.failed);
      const run = submit(w, kind, actor, push ? mainCheck : estimate(kind),
        { durations: { [step]: 1 }, ...(failure && { failStep: step }) });
      if (push) w.pushRun = run.id;
      w.lease = { id: run.id, kind, actor };
    }
    offers.set(w, settle);
  }

  function observe(w, kind, run, serving) {
    const p = pool(w), row = counts(w, kind);
    for (const job of run.jobs) {
      if (job.conclusion) continue;
      if (job.phase === "capacity" || job.phase === "quota") { w.queue++; p.wait++; row.wait++; }
      if (job.phase === "running") serving.push({ w, kind, run, job, usage: job.usage, step: job.steps[job.cursor] });
    }
  }

  function settleCheck(w, failed) {
    const run = runtime.get(w.ciRun);
    for (const [i, job] of run.jobs.entries()) {
      if (job.conclusion !== "failure" || w.jobs?.[i]?.phase === "failure") continue;
      const step = job.error ?? job.reason;
      emit("failed", w, { failure: TEST_STEPS.includes(step) ? "test" : step, job: job.id });
    }
    project(w, run);
    if (!run.conclusion) return;
    if (run.conclusion !== "success") {
      w.phase = "failed";
      if (run.conclusion === "cancelled") emit("failed", w, { failure: run.conclusion });
      failed(w);
      return;
    }
    const successful = run.jobs.filter(j => j.conclusion === "success");
    w.passedChecks = successful.length ? [...new Set(["ci", ...(w.suite ? successful.map(j => j.id) : w.checks ?? [])])] : [];
    w.phase = "review";
  }

  function advance(time, checks, leases, failed) {
    for (const w of leases) if (!offers.has(w)) cancel(w, "lease withdrawn");
    runtime.advance(time);
    const serving = [];
    for (const w of checks) observe(w, "pr", runtime.get(w.ciRun), serving);
    for (const w of offers.keys()) observe(w, w.lease.kind, runtime.get(w.lease.id), serving);
    runtime.advance(time + 1);
    for (const { w, kind, run, job, usage, step } of serving) {
      const p = pool(w), row = counts(w, kind);
      if (job.usage === usage) { w.queue++; p.wait++; row.wait++; continue; }
      p.busy++; p.service++; row.service++;
      if (kind === "pr") { w.build = Math.max(0, w.build - 1); w.phase = "running"; }
      emit("ci", w, { pool: p.id, kind, run: run.id, job: job.id, attempt: job.key,
        lane: job.pool, runner: job.runner, step });
    }
    for (const w of checks) settleCheck(w, failed);
    for (const [w, settle] of offers) {
      const { id, kind } = w.lease, run = runtime.get(id);
      if (run.conclusion) delete w.lease;
      settle(run.conclusion === "success" || kind === "agent" && run.conclusion === "failure", run.conclusion);
    }
    offers.clear();
  }
  return { advance, offer, cancel, request: enqueue, idle: end => runtime.advance(end),
    configure(next) {
      const state = runtime.snapshot(), config = configuration(seed, next);
      const before = new Map(state.config.pools.map(p => [p.id, p.capacity]));
      const after = new Map(config.pools.map(p => [p.id, p.capacity]));
      for (const id of after.keys()) if (!before.has(id)) state.online.push([id, 0]);
      // Retired lanes drain their current attempt; no new jobs can claim them.
      config.pools.push(...state.config.pools.filter(p => !after.has(p.id)));
      state.config = config;
      runtime = createActionRuntime(config, state, hooks);
      for (const { id } of config.pools) if (before.get(id) !== after.get(id)) runtime.resize(id, after.get(id) ?? 0);
    },
    snapshot: () => runtime.snapshot() };
}
