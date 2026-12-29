import { group, percentile, ratio, sum } from "./experiment-statistics.js";
import { compatible, consume, usageRow } from "./action-resources.js";
import { enterpriseLedger } from "./action-enterprise.js";

function distribution(xs) {
  xs.sort((a, b) => a - b);
  return { n: xs.length, p50: percentile(xs, .5), p95: percentile(xs, .95), p99: percentile(xs, .99) };
}

function criticalPath(run) {
  const lengths = new Map();
  function length(job) {
    if (!lengths.has(job.key)) {
      const dependencies = run.jobs.filter(j => job.needs.includes(j.id) || job.previous === j.key);
      lengths.set(job.key, job.usage + Math.max(0, ...dependencies.map(length)));
    }
    return lengths.get(job.key);
  }
  return Math.max(0, ...run.jobs.map(length));
}

function accounting(state, pools, attempts) {
  const { now, config } = state;
  const blank = () => ({ ...usageRow(), grants: 0, assigned: 0, execution: 0, cleanup: 0,
    cancelledExecution: 0, unacknowledged: 0, wasted: 0, retryOccupied: 0, failedOccupied: 0 });
  const byPool = new Map(state.online.map(([id, online]) => [id, { ...blank(), online }]));
  function add(row, grant, job) {
    const { assigned, execution, cleanup } = grant;
    const occupied = assigned + execution + cleanup;
    consume(row, pools.get(grant.pool), occupied);
    row.grants++;
    row.assigned += assigned;
    row.execution += execution;
    row.cleanup += cleanup;
    if (job.retry) row.retryOccupied += occupied;
    if (job.conclusion === "failure") row.failedOccupied += occupied;
    const lost = !grant.started && (job.conclusion || job.grants.at(-1) !== grant || job.phase !== "assigned");
    if (lost) row.unacknowledged += assigned;
    if (job.conclusion === "cancelled" || job.phase === "cleanup") {
      row.cancelledExecution += execution;
      row.wasted += occupied;
    } else if (lost) row.wasted += assigned;
  }
  function summarize(jobs) {
    const row = { ...blank(), jobs: jobs.length, eligible: 0, retries: 0, cancelled: 0, cost: 0, service: 0,
      waits: {}, waiting: 0, eligibleWait: 0, oldestWait: 0, misses: 0, starved: 0 };
    const latencies = [];
    for (const job of jobs) {
      for (const grant of job.grants ?? []) add(row, grant, job);
      row.cost += job.cost;
      row.service += job.usage;
      if (job.retry) row.retries++;
      if (job.conclusion === "cancelled") row.cancelled++;
      for (const [phase, seconds] of Object.entries(job.waits ?? {})) {
        row.waits[phase] = (row.waits[phase] ?? 0) + seconds;
        row.waiting += seconds;
      }
      if (job.startedAt == null && !job.conclusion)
        row.oldestWait = Math.max(row.oldestWait, now - (job.eligibleAt ?? job.since));
      if (job.eligibleAt == null) continue;
      row.eligible++;
      const delay = (job.startedAt ?? job.endedAt ?? now) - job.eligibleAt;
      if (job.startedAt != null) latencies.push(delay);
      row.eligibleWait += delay;
      if (delay > config.slo) row.misses++;
      if (delay >= (config.starvationSeconds ?? config.queueTimeout)) row.starved++;
    }
    return { ...row, startFraction: ratio(latencies.length, row.eligible), latency: distribution(latencies) };
  }
  for (const job of attempts) for (const grant of job.grants ?? []) add(byPool.get(grant.pool), grant, job);
  for (const row of byPool.values()) row.utilization = ratio(row.occupied, row.online);
  const repositories = group(attempts, j => j.repository, summarize);
  const classes = group(attempts, j => j.workflowClass, summarize);
  for (const [id, row] of Object.entries(repositories)) {
    row.entitlement = Object.hasOwn(config.weights ?? {}, id) ? config.weights[id] : 1;
    row.normalized = row.occupied / row.entitlement;
  }
  const shares = Object.values(repositories).map(row => row.normalized);
  const worst = (rows, value) => Object.keys(rows).filter(k => value(rows[k]) != null)
    .sort((a, b) => value(rows[a]) - value(rows[b]))[0] ?? null;
  return { resources: summarize(attempts), pools: Object.fromEntries(byPool), repositories, classes,
    actors: group(attempts, j => j.actor, summarize), workflows: group(attempts, j => j.workflow, summarize),
    fairness: { jain: ratio(sum(shares) ** 2, shares.length * sum(shares.map(s => s * s))),
      worstRepository: worst(repositories, row => row.normalized),
      worstClass: worst(classes, row => row.startFraction) } };
}

// Retained attempt distributions are computed on inspection, never in the scheduler loop.
export function actionMetrics(state) {
  const { now, config, totals, events } = state;
  const runs = state.runs.map(([, r]) => r), runners = state.runners.map(([, r]) => r);
  const pools = new Map(config.pools.map(p => [p.id, p]));
  const attempts = [], waits = [], queue = [];
  for (const run of runs) {
    const elapsed = (run.endedAt ?? now) - run.createdAt;
    run.criticalPath = criticalPath(run);
    run.parallelism = ratio(sum(run.jobs.map(j => j.usage)), elapsed);
    if (!run.conclusion && run.phase !== "admitted") waits.push(run);
    for (const job of run.jobs) {
      attempts.push({ ...job, repository: run.event.repository, organization: run.event.organization,
        team: run.event.team, session: run.event.session, actor: run.event.actor, workflow: run.workflow,
        workflowClass: run.event.workflowClass ?? run.workflow, retry: run.attempt > 1 || job.attempt > 1 });
      if (run.phase === "admitted" && !job.conclusion && !["running", "cleanup"].includes(job.phase)) waits.push(job);
      if (["capacity", "provisioning"].includes(job.phase)) queue.push({ run, job });
    }
  }
  const started = attempts.filter(j => j.startedAt != null);
  const idle = runners.filter(r => r.phase === "idle" || r.phase === "ready");
  const stranded = idle.filter(r => !queue.some(({ run, job }) => compatible(pools.get(r.pool), run, job)));
  const online = totals.capacity - totals.offline;
  const cost = totals.cost + totals.infrastructure;
  return { version: 1, now, fidelity: config.fidelity, pricing: config.pricing.version, policy: config.policy, totals,
    runs, events, runners, cache: state.cache, artifacts: state.artifacts,
    ...(state.fleet && { fleet: state.fleet }),
    ...(config.enterprise && { ledger: enterpriseLedger(state, pools, attempts) }),
    queue: group(waits, w => w.phase, rows => ({ depth: rows.length, age: distribution(rows.map(w => now - w.since)) })),
    queueLatency: distribution(started.map(j => j.startedAt - j.eligibleAt)),
    executionLatency: distribution(started.filter(j => j.conclusion).map(j => j.usage)),
    ...accounting(state, pools, attempts),
    fanOut: ratio(totals.runs, totals.events), retryAmplification: ratio(totals.retries, totals.runs),
    utilization: ratio(totals.service, online), availability: ratio(online, totals.capacity),
    saturation: ratio(runners.filter(r => r.job).length, runners.length), stranded: queue.length ? stranded.length : 0,
    compatibleIdle: idle.length - stranded.length, hitRate: ratio(totals.hits, totals.hits + totals.misses),
    costPerSuccess: ratio(cost, totals.successful), costPerMerge: ratio(cost, totals.merges) };
}

export function executionRow(run, origin, scale, extra = {}) {
  const time = at => (at - origin) / scale;
  const started = run.startedAt ?? run.endedAt;
  const jobs = run.jobs.filter(j => j.startedAt != null);
  const used = sum(jobs.map(j => j.usage));
  const cost = sum(jobs.map(j => j.cost));
  const names = new Map(run.jobs.map(j => [j.key, run.jobs.some(k => k !== j && k.id === j.id) ? `${j.id}:${j.key}` : j.id]));
  return Object.freeze({ workflow: run.workflow, kind: "run", conclusion: run.conclusion,
    successRate: jobs.length ? 100 * jobs.filter(j => j.conclusion === "success").length / jobs.length : 0,
    minutes: used / scale / 60, aic: null, runnerCost: cost, queueSeconds: started - run.createdAt,
    execution: Object.freeze({ key: run.id, trigger: run.event.type, pull: run.event.pull ?? null,
      queued: time(run.createdAt), started: time(started), ended: time(run.endedAt), attempt: run.attempt,
      event: run.event.id, sha: run.event.sha, revision: run.revision, upstream: run.parent, ...extra,
      skipped: run.jobs.filter(j => j.conclusion === "skipped").length,
      jobs: Object.freeze(jobs.map(j => Object.freeze({ id: names.get(j.key), runner: j.runner, pool: j.pool,
        needs: jobs.filter(k => j.needs.includes(k.id)).map(k => names.get(k.key)),
        start: (j.startedAt - started) / scale, end: (j.endedAt - started) / scale,
        failed: j.conclusion === "failure", deploy: j.steps.some((step, i) => step === "deploy-pages" && j.stepOutcomes?.[i]) }))) }) });
}
