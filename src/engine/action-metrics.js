import { group, percentile, ratio, sum } from "./experiment-statistics.js";
import { compatible } from "./action-resources.js";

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
      attempts.push({ ...job, repository: run.event.repository });
      if (run.phase === "admitted" && !job.conclusion && !["running", "cleanup"].includes(job.phase)) waits.push(job);
      if (["capacity", "provisioning"].includes(job.phase)) queue.push({ run, job });
    }
  }
  const started = attempts.filter(j => j.startedAt != null);
  const idle = runners.filter(r => r.phase === "idle");
  const stranded = idle.filter(r => !queue.some(({ run, job }) => compatible(pools.get(r.pool), run, job)));
  const online = totals.capacity - totals.offline;
  const cost = totals.cost + totals.infrastructure;
  return { version: 1, now, fidelity: config.fidelity, pricing: config.pricing.version, policy: config.policy, totals,
    runs, events, runners, cache: state.cache, artifacts: state.artifacts,
    queue: group(waits, w => w.phase, rows => ({ depth: rows.length, age: distribution(rows.map(w => now - w.since)) })),
    queueLatency: distribution(started.map(j => j.startedAt - j.eligibleAt)),
    executionLatency: distribution(started.filter(j => j.conclusion).map(j => j.usage)),
    repositories: group(attempts, a => a.repository, rows => ({ jobs: rows.length, service: sum(rows.map(j => j.usage)),
      cost: sum(rows.map(j => j.cost)), oldestWait: Math.max(0, ...rows.filter(j => !j.conclusion && j.startedAt == null)
        .map(j => now - (j.eligibleAt ?? j.since))) })),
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
