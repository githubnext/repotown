import { createActionRuntime } from "../../engine/modules/action-runtime.js";
import { defineActions } from "../../engine/modules/actions.js";
import { random } from "../../engine/modules/util.js";
import { frontier, sum } from "../../engine/modules/experiment-statistics.js";

const scope = { organization: "studio", enterprise: "example" };
const matrix = n => ({ shard: Array.from({ length: n }, (_, i) => i) });

export function commonsArms(scenario = {}) {
  const base = { commons: true, repos: 6, capacity: 2, demand: 36, amplification: 6, fidelity: "job" };
  const policies = {
    fifo: {}, priority: {}, fair: {}, weighted: {}, service: {}, "weighted-service": {}, dominant: {},
    protected: { policy: "fifo", reserve: 1 },
    aged: { policy: "service", ageSeconds: 600 },
    loans: { policy: "fifo", reserve: 1, backfillSeconds: 65 },
  };
  return Object.fromEntries(Object.entries(policies).map(([policy, options]) =>
    [policy, { ...base, ...scenario, policy, ...options }]));
}

export function commonsFrontier(rows) {
  return frontier(Object.keys(rows), arm => {
    const m = rows[arm];
    return [-m.jain, -m.utilization, -m.value, m.cost, m.inference];
  });
}

// A downstream observation model, not permission to merge in a town. A reviewer
// and an integrator each handle one change at a time, in order of readiness.
function delivery(runs, now) {
  let reviewer = 0, integrator = 0;
  const out = { accepted: 0, merged: 0, value: 0, reviewLoad: 0, reviewQueue: 0, integrationQueue: 0,
    rework: 0, debt: 0, incidents: 0 };
  const green = runs.filter(r => r.event.change && r.conclusion === "success").sort((a, b) => a.endedAt - b.endedAt);
  for (const { event: { change }, endedAt } of green) {
    const start = Math.max(reviewer, endedAt);
    reviewer = start + change.review;
    out.reviewLoad += Math.max(0, Math.min(now, reviewer) - start);
    if (reviewer > now) { out.reviewQueue++; continue; }
    if (change.finding) { out.rework++; continue; }
    out.accepted++;
    integrator = Math.max(integrator, reviewer) + change.integration;
    if (integrator > now) { out.integrationQueue++; continue; }
    out.merged++;
    out.value += change.value;
    out.debt += change.debt;
    if (change.incident) out.incidents++;
  }
  return { ...out, throughput: now ? out.merged * 3600 / now : 0 };
}

export function commonsWorkload(config, seed) {
  const { repos, capacity, demand, amplification, policy = "fifo", fidelity = "job", parallel = 2, service = 35, sigma = .7,
    mix = 1, weight = 1, scheduled = 2, agentLimit = 4, gpu = 1, shared = true, burst = 0,
    retries = 1, failureRate = .06, cancelRate = .08, reserve = 0, ageSeconds, backfillSeconds } = config;
  if (![mix, cancelRate].every(x => x >= 0 && x <= 1) || !Number.isInteger(scheduled) || scheduled < 0 ||
      scheduled > 32 || !(service > 0) || !(sigma >= 0 && sigma <= 10)) throw new Error("Invalid Runner Commons profile");
  const repositories = Array.from({ length: repos }, (_, i) => `studio/r${i}`);
  const origin = repositories[0];
  const outage = random(`${seed}:outage`);
  const start = 1200 + Math.floor(outage() * 1800);
  const outages = config.outages ? [{ start, end: start + 480 }] : [];
  const runtime = createActionRuntime({ seed, policy, fidelity, failureRate, cleanup: 5, traceLimit: 128,
    slo: 300, starvationSeconds: 900, weights: { [origin]: weight }, ageSeconds, backfillSeconds,
    pools: [
      { id: "linux", organization: "studio", capacity, burst, provision: 60, cooldown: 90,
        cpu: 4, memory: 16, price: .003, idlePrice: .0001, labels: ["ubuntu-latest"], outages },
      { id: "accelerated", enterprise: "example", kind: "persistent", capacity: gpu, reserve,
        labels: shared ? ["ubuntu-latest", "gpu"] : ["gpu"], cpu: 8, gpu: 1, memory: 32, price: .01, idlePrice: .001 },
    ] }, null, {
    quote(e, workflow) {
      return { sampleKey: [e.repository, workflow, e.scheduledAt ?? e.sha], inference: workflow === "agent" ? 3 : 0 };
    },
  });
  const job = (id, step, factor, fields = {}) => ({ id, retries, retryDelay: 15, ...fields,
    steps: [{ step, seconds: { distribution: "lognormal", mean: service * (1 + mix * (factor - 1)), sigma } }] });
  const definitions = {
    maintenance: { on: ["pull_request"], jobs: [job("lint", "lint", .25, { timeoutMinutes: 1 })] },
    cpu: { on: ["pull_request"], jobs: [job("build", "build", 2, { hardware: { cpu: 4 } }),
      job("test", "test", 1, { needs: ["build"], strategy: { matrix: matrix(parallel) } })] },
    gpu: { on: ["pull_request"], jobs: [job("verify", "test", 4, { hardware: { gpu: 1 }, runsOn: "gpu" })] },
    interactive: { on: ["workflow_dispatch"], concurrency: "preview", cancelInProgress: true,
      jobs: [job("preview", "build", .5, { timeoutMinutes: 1 })] },
  };
  if (amplification) definitions.agent = { on: ["issues"], jobs: [job("session", "test", 9,
    { strategy: { matrix: matrix(amplification), maxParallel: agentLimit, failFast: false } })] };
  if (scheduled) definitions.scheduled = { on: ["schedule"], cron: "15 * * * *",
    jobs: [job("sweep", "lint", .4, { timeoutMinutes: 1, strategy: { matrix: matrix(scheduled) } })] };
  for (const [name, definition] of Object.entries(definitions)) {
    const spec = defineActions(definition);
    for (const repository of repositories)
      runtime.register(repository, name, spec, { ...scope, workflowClass: name });
  }

  // Never consume this stream in a scheduler callback. Work, cancellation clocks,
  // quality and incidents are indexed by offer, not completed or retried jobs.
  const arrivals = random(`${seed}:arrivals`);
  const interval = () => -1800 * Math.log1p(-arrivals()) / demand;
  const cancellations = [], offers = [];
  let next = interval();
  function offer() {
    const id = offers.length + 1, rng = random(`${seed}:offer:${id}`);
    const index = Math.floor(rng() * repos), repository = repositories[index];
    const kind = id % 5 === 0 ? "interactive" : ["cpu", "maintenance", "gpu", "maintenance"][index % 4];
    const interactive = kind === "interactive";
    const sha = `change:${id}`, change = interactive ? null : {
      review: 45 + Math.floor(75 * rng()), integration: 60 + Math.floor(90 * rng()),
      finding: rng() < .15, value: 1 + Math.floor(9 * rng()), debt: rng() < .25 ? 30 : 0, incident: rng() < .06,
    };
    const input = { ...scope, repository, sha, change, priority: interactive ? 2 : 0,
      type: interactive ? "workflow_dispatch" : "pull_request", actor: interactive ? "human" : "developer" };
    const [parent] = runtime.publish(input, kind);
    const cancelAt = rng() < cancelRate ? next + 10 + Math.floor(rng() * 120) : null;
    const children = repository === origin && !interactive ? amplification : 0;
    if (children) runtime.publish({ ...scope, repository, sha, actor: "bot", type: "issues", activity: "opened",
      parent: parent.id }, "agent");
    offers.push({ at: next, input, kind, children, cancelAt });
    if (cancelAt != null) {
      cancellations.push({ at: cancelAt, id: parent.id });
      cancellations.sort((a, b) => a.at - b.at);
    }
    next += interval();
  }
  function advance(until) {
    while (Math.min(next, cancellations[0]?.at ?? Infinity) <= until) {
      if (cancellations[0]?.at <= next) {
        const stop = cancellations.shift();
        runtime.advance(stop.at);
        runtime.cancel(stop.id, "withdrawn");
      } else {
        runtime.advance(next);
        offer();
      }
    }
    runtime.advance(until);
    runtime.check();
  }
  function observe() {
    const { now, runs, resources, totals, classes, repositories: rows, pools, fairness } = runtime.inspect();
    const grants = Object.values(rows).map(row => row.grants / row.entitlement);
    const neighbors = Object.entries(rows).filter(([id]) => id !== origin);
    return { backlog: runtime.pending, success: totals.successful, cancellations: totals.cancelled,
      p95: resources.latency.p95 ?? 0, cost: totals.cost + totals.infrastructure, inference: totals.inference,
      utilization: resources.occupied / (totals.capacity - totals.offline || 1), occupied: resources.occupied,
      wasted: resources.wasted, cancelledExecution: resources.cancelledExecution, retries: resources.retries,
      waiting: resources.waiting, eligibleWait: resources.eligibleWait, violations: resources.misses,
      starvation: resources.starved, gpuStarved: classes.gpu?.starved ?? 0,
      shortWait: classes.maintenance?.eligibleWait ?? 0, neighborWait: sum(neighbors.map(([, r]) => r.eligibleWait)),
      jain: fairness.jain ?? 0, grantJain: grants.some(Boolean) ? sum(grants) ** 2 / (grants.length * sum(grants.map(x => x * x))) : 0,
      worst: rows[fairness.worstRepository]?.normalized ?? 0,
      allocation: JSON.stringify({ repositories: rows, classes, pools, fairness }), ...delivery(runs, now) };
  }
  return { advance, observe, runtime, offers, outages };
}
