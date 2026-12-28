import { compatible, sampleService } from "./action-resources.js";
import { cronMatches } from "./action-language.js";
import { percentile } from "./experiment-statistics.js";
import { fail, oneOf } from "./util.js";

export function provisionConfig(config) {
  const c = config.provisioning;
  oneOf(c.policy, ["static", "reactive", "target-utilization", "scheduled", "predictive", "hybrid",
    "budget-constrained"], "provisioning policy");
  const nonnegative = x => Number.isFinite(x) && x >= 0;
  const count = x => Number.isSafeInteger(x) && x >= 0 && x <= 10000;
  c.interval ??= 30;
  c.up ??= 1;
  c.down ??= 1;
  c.low ??= .45;
  c.high ??= .8;
  c.bias ??= 1;
  c.spread ??= 1;
  c.cancelRate ??= 0;
  c.budgetHorizon ??= 3600;
  if (!count(c.interval) || !c.interval || !count(c.up) || !c.up || !count(c.down) || !c.down ||
      !(0 < c.low && c.low < c.high && c.high <= 1) || ![c.low, c.high, c.bias, c.spread, c.cancelRate].every(nonnegative) ||
      c.cancelRate > 1 || !Number.isFinite(c.budgetHorizon) || c.budgetHorizon <= 0 ||
      !Object.values(c.quotas ?? {}).every(count) ||
      (c.policy === "budget-constrained" || c.budget != null) && !nonnegative(c.budget) ||
      c.week && (!Array.isArray(c.week) || c.week.length !== 7 || !c.week.every(nonnegative)))
    fail("Invalid provisioning thresholds, calendar or limits");
  const initial = new Map();
  for (const [org, calendar] of Object.entries(c.calendars ?? {})) {
    for (const [date, factor] of Object.entries(calendar)) {
      if (!org || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || !nonnegative(factor))
        fail("Invalid organization demand calendar");
    }
  }
  for (const p of config.pools) {
    p.warm ??= 0;
    p.startupCost ??= 0;
    p.quantum ??= 60;
    p.idleExpiry ??= 60;
    p.pendingLimit ??= p.max;
    if (p.startup != null) sampleService(p.startup, "validate");
    const latency = p.startup == null ? p.provision ?? 0 : sampleService(p.startup, "validate", true);
    if (!count(p.warm) || p.warm > p.max || !count(p.pendingLimit) || !nonnegative(p.startupCost) ||
        !nonnegative(p.idleExpiry) || !count(p.quantum) || !p.quantum || latency + (p.prepare ?? 0) > 86400)
      fail(`Invalid provisioning parameters for ${p.id}`);
    initial.set(p.organization, (initial.get(p.organization) ?? 0) + p.capacity);
    if (initial.get(p.organization) > c.quotas?.[p.organization]) fail("Initial runner quota exceeded");
  }
}

// Demand is whole-runner seconds. Never inspect sampled durations, due times,
// quoted outcomes, future outages or the workload generator's arrival stream.
export function demandModel(config, labels) {
  const c = config.provisioning;
  return function demand(run, job) {
    if (job.uses) return;
    const request = job.labels ? job : { ...job, labels: labels(run, job) };
    const pool = config.pools.find(p => p.max && compatible(p, run, request));
    if (!pool) return;
    const service = config.service ?? {};
    let seconds = config.setupSeconds + (pool.ack ?? 0);
    for (const [i, step] of job.steps.entries()) {
      const model = job.stepOptions?.[i]?.seconds ?? service.workflows?.[run.workflow]?.[job.id] ??
        service.jobs?.[job.id] ?? service.steps?.[step] ?? config.stepSeconds;
      seconds += sampleService(model, "mean", true) / ((pool.speed ?? 1) * (pool.health ?? 1));
    }
    return { pool, seconds: seconds * (1 - c.cancelRate) * (1 + (job.retries ? config.failureRate ?? 0 : 0)) };
  };
}

export function forecast(history, scheduled, scale, spread) {
  const samples = (history.length ? history : [0]).map(x => x * scale).sort((a, b) => a - b);
  const center = percentile(samples, .5);
  const paths = samples.map(x => scheduled + Math.max(0, center + spread * (x - center)));
  return { paths, lower: percentile(paths, .1), median: percentile(paths, .5), upper: percentile(paths, .9) };
}

export function fleetController(config, saved, demand, plan) {
  const c = config.provisioning;
  const state = saved ?? { next: config.start, pools: config.pools.map(p => {
    const startup = (p.startup ? sampleService(p.startup, "mean", true) : p.provision ?? 0) + (p.prepare ?? 0);
    return { id: p.id, horizon: Math.max(c.interval, Math.ceil(startup / c.interval + 1) * c.interval),
      history: [], offered: 0, scheduled: 0, requests: 0, failed: 0, ready: 0, latency: 0, unused: 0,
      reversals: 0, shortfall: 0, errors: 0, covered: 0, windows: 0, direction: 0, coolUntil: config.start };
  }) };
  const stats = new Map(state.pools.map(s => [s.id, s]));
  function offer(run) {
    for (const job of run.jobs) {
      const estimate = demand(run, job);
      if (estimate) stats.get(estimate.pool.id)[run.event.type === "schedule" ? "scheduled" : "offered"] += estimate.seconds;
    }
  }
  function calendar(now, horizon, definitions, schedules, pool) {
    let seconds = 0;
    for (const [key, next] of schedules) {
      const { repository, id, spec, metadata } = definitions.get(key);
      for (let at = next; at <= now + horizon; at += 60) {
        if (!cronMatches(spec.cron || "0 6 * * *", at + (config.epoch ?? 0))) continue;
        const run = { event: { ...metadata, repository, type: "schedule" }, workflow: id, spec, jobs: [] };
        run.jobs = plan(spec, run);
        for (const job of run.jobs) {
          const estimate = demand(run, job);
          if (estimate?.pool === pool) seconds += estimate.seconds;
        }
      }
    }
    return seconds;
  }
  function decide(now, pool, rows, pressure, anticipated, definitions, schedules) {
    const s = stats.get(pool.id), { horizon } = s;
    if (s.windowEnd <= now) {
      const actual = s.offered + s.scheduled;
      s.errors += Math.abs(actual - s.prediction.median);
      s.covered += Number(actual >= s.prediction.lower && actual <= s.prediction.upper);
      s.windows++;
      s.history.push(s.offered);
      if (s.history.length > 64) s.history.shift();
      s.offered = s.scheduled = 0;
    }
    const scheduled = calendar(now, horizon, definitions, schedules, pool);
    const date = new Date((now + horizon + (config.epoch ?? 0)) * 1000);
    const factor = c.calendars?.[pool.organization]?.[date.toISOString().slice(0, 10)] ?? c.week?.[date.getUTCDay()] ?? 1;
    const prediction = forecast(s.history, scheduled, c.bias * factor, c.spread);
    if (s.windowEnd == null || s.windowEnd <= now) {
      s.windowEnd = now + horizon;
      s.prediction = prediction;
    }
    const busy = rows.filter(r => r.job).length;
    const pending = rows.filter(r => r.phase === "provisioning").length;
    const current = rows.length;
    const reactive = busy + pressure;
    const baseline = Math.ceil((anticipated + prediction.upper) / horizon);
    let target;
    switch (c.policy) {
      case "static": target = pool.capacity; break;
      case "reactive": target = reactive; break;
      case "target-utilization":
        target = reactive > current * c.high ? Math.ceil(reactive / c.high) :
          reactive < current * c.low ? Math.ceil(reactive / c.low) : current;
        break;
      case "scheduled": target = reactive + Math.ceil(scheduled / horizon); break;
      case "predictive": target = baseline; break;
      default: target = Math.max(reactive, baseline);
    }
    if (c.policy !== "static") target = Math.max(pool.min, busy + pool.warm, target);
    const desired = Math.min(pool.max, target);
    const delta = desired - current;
    const change = delta >= c.up || current < pool.min || current < busy + pool.warm ||
      !current && pressure || c.policy === "static" ? delta :
      -delta >= c.down && now >= s.coolUntil ? delta : 0;
    return { policy: c.policy, pool: pool.id, busy, pending, current, pressure, anticipated, horizon,
      scheduled, prediction, target, desired, change, coolUntil: s.coolUntil };
  }
  return { state, stats, offer, decide };
}
