import assert from "node:assert/strict";
import { isMain } from "../src/is-main.mjs";
import { createActionRuntime } from "../src/engine/action-runtime.js";
import { defineActions } from "../src/engine/actions.js";
import { group, mean, percentile } from "../src/engine/experiment-statistics.js";
import { random } from "../src/engine/util.js";
import { createWorld } from "../src/engine/world.js";
import { emptyCity } from "../src/engine/picker.js";
import { STARTERS } from "../src/engine/playbooks/manifest.js";
import { actionsWorkload } from "../public/cracktro/studies/actions-workload.js";
import { commonsArms, commonsFrontier } from "../public/cracktro/studies/runner-commons.js";
import { runTrials } from "./study.mjs";
import { inference } from "../public/forecast/statistics.js";

const exp = (rng, mean) => -mean * Math.log(1 - rng());
const event = { type: "push", organization: "studio", enterprise: "example", repository: "studio/api" };
const single = defineActions({ on: ["push"], jobs: [{ id: "test", steps: ["test"] }] });

// Independent arrival and service streams; no failures, admission throttles,
// setup time, expiration, or scale changes in this analytical control.
export function queueControl(c, load, n = 20000, seed = 173) {
  const lambda = c * load, arrivals = random(seed), service = random(seed + 1);
  const runtime = createActionRuntime({ capacity: c, traceLimit: 64, queueTimeout: 1e9 });
  let at = 0, area = 0, prior = 0, measured = false, origin = 0;
  const waits = [], warmup = Math.floor(n / 10);
  for (let i = 0; i < n; i++) {
    at += exp(arrivals, 1 / lambda);
    while (runtime.now < at) {
      const next = Math.min(at, runtime.nextTime());
      if (measured) area += runtime.pending * (next - runtime.now);
      runtime.advance(next);
    }
    if (i === warmup) { origin = at; measured = true; }
    runtime.submit(event, "ci", single, { durations: { test: exp(service, 1) } });
    runtime.advance(at);
    if (i === Math.floor(n / 2)) prior = runtime.pending;
  }
  const backlog = runtime.pending;
  runtime.check();
  for (let i = warmup + 1; i <= n; i++) {
    const run = runtime.get(`run:${i}`);
    if (run.conclusion) waits.push(run.endedAt - run.createdAt);
  }
  const W = mean(waits), L = area / (at - origin), throughput = waits.length / (at - origin);
  if (load >= 1) {
    assert.ok(backlog > prior && backlog > n * .05, "overload must accumulate unfinished jobs");
    return { c, load, n, prior, backlog, throughput };
  }
  let term = 1, sum = 1;
  for (let i = 1; i <= c; i++) {
    term *= lambda / i;
    if (i < c) sum += term;
  }
  const erlangC = term / (1 - load) / (sum + term / (1 - load));
  const expected = 1 + erlangC / (c - lambda);
  const error = Math.abs(W / expected - 1), little = Math.abs(L / (throughput * W) - 1);
  assert.ok(error < .1 && little < .025, `M/M/${c}: ${JSON.stringify({ expected, W, L, error, little })}`);
  return { c, load, n, expected, W, L, throughput, error, little };
}

export function mixedTown(capacity) {
  const pulls = ["a", "b", "c"].map(id => ({ id, checks: "success", review: "approved",
    work: { head: `head-${id}`, regions: [id] } }));
  const town = createWorld({ ...emptyCity("studio/app"), pulls,
    issues: [{ id: "ticket", title: "Update the documentation", work: { regions: ["docs"] } }],
    agents: [{ id: "triage", engine: "copilot", workflow: { outputs: [] } }],
    runs: [
      { id: "ci", status: "success", workflow: { on: ["pull_request", "push", "merge_group"], jobs: [
        { id: "build", steps: ["build"] }, { id: "test", needs: ["build"], steps: ["test"] }] } },
      { id: "release", status: "success", workflow: { on: ["workflow_dispatch"], concurrency: "release",
        cancelInProgress: true, jobs: [{ id: "build", steps: ["build"] }] } },
      { id: "scheduled", status: "success", workflow: { on: ["schedule"], cron: "5 * * * *", jobs: [
        { id: "lint", steps: ["lint"] }, { id: "test", runsOn: "gpu", steps: ["test"] }] } },
    ],
  }, { seed: 41, step: 1 / 72, simulation: { meetings: [], flakePercent: 0, mergeQueue: { timeoutMinutes: 180 },
    actions: { version: 1, stepSeconds: 900, cleanup: 30, pools: [
      { id: "linux", organization: "studio", labels: ["ubuntu-latest"], capacity, price: .002, idlePrice: .0005 },
      { id: "gpu", organization: "studio", labels: ["gpu"], kind: "persistent", capacity: 1, speed: 2, price: .01 },
    ] } } });
  const developer = structuredClone(STARTERS.find(b => b.id === "town.code"));
  developer.contributes.at(-1).rule.model = { version: 1, preferenceOffset: [[-1, 50], [1, 50]],
    startDelayMinutes: [[0, 50], [1, 50]], workMinutes: [[20, 50], [21, 50]] };
  town.playbooks.enable(developer, ["ducky"]);
  town.dispatchRun("release");
  town.dispatch("triage");
  for (const { id } of pulls) assert.ok(town.addToMergeQueue(id, town.queueStatus(id).H));
  const trajectory = [];
  for (let minute = 1; minute <= 360; minute++) {
    town.step();
    if (minute === 3) town.repositoryEvent({ type: "workflow_dispatch", actor: "You" });
    if (minute % 60 === 0) trajectory.push(town.model.entities.filter(e => e.kind === "pull" && e.state === "merged").length);
  }
  assert.deepEqual(town.errors, []);
  town.actions.check();
  const { totals, runs, queueLatency } = town.actions.inspect();
  const triggers = [...new Set(runs.map(r => r.event.type))];
  assert.ok(runs.some(r => r.options.owner === "agent") && triggers.includes("merge_group") && triggers.includes("schedule"));
  assert.ok(runs.some(r => r.event.actor === "ducky" && r.event.type === "pull_request"));
  return { capacity, trajectory, triggers, jobs: totals.jobs, cancelled: totals.cancelled, wasted: totals.wasted,
    p95: queueLatency.p95, cost: totals.cost + totals.infrastructure, inference: totals.inference };
}

function matrix() {
  const rows = [];
  for (const [repos, capacity, demand] of [[1, 1, 7], [10, 4, 35], [100, 16, 150]]) {
    for (const fidelity of ["job", "aggregate", "detailed"]) {
      const config = { repos, capacity, demand, fidelity, amplification: 1 };
      const trials = [41, 42, 43].map(exogenous => {
        const start = performance.now();
        const workload = actionsWorkload(config, exogenous);
        let result;
        for (let i = 1; i <= 4; i++) {
          workload.advance(1800 * i);
          result = workload.observe();
        }
        return { ...result, ms: performance.now() - start };
      });
      const metric = key => mean(trials.map(t => t[key]));
      const timing = trials.map(t => t.ms).sort((a, b) => a - b);
      const p95 = metric("p95"), baseline = rows.find(r => r.repos === repos);
      rows.push({ ...config, ms: percentile(timing, .5), minMs: timing[0], maxMs: timing[2],
        p95, errorSeconds: baseline ? p95 - baseline.p95 : 0, backlog: metric("backlog"),
        cost: metric("cost"), success: metric("success"), wasted: metric("wasted") });
    }
  }
  return rows;
}

const scenarios = {
  shared: {}, uniform: { mix: 0, sigma: 0 }, tail: { sigma: 1.4, repos: 12 },
  dedicated: { shared: false, gpu: 2 }, elastic: { outages: true, burst: 3 },
  burst: { scheduled: 8, parallel: 5, agentLimit: 2 }, entitlement: { weight: 4 },
  churn: { cancelRate: .3, failureRate: .2, retries: 2 },
  limited: { amplification: 1 }, expanded: { capacity: 5 },
};

export async function commonsPanel(seeds = [41, 42, 43, 44, 45, 46]) {
  const recipe = new URL("../public/cracktro/studies/actions-capacity.json", import.meta.url);
  const panels = {};
  for (const [name, scenario] of Object.entries(scenarios)) {
    const arms = commonsArms(scenario);
    const rows = await runTrials({ model: "./actions-capacity.js", steps: 4, arms, seeds }, recipe, 4);
    const byArm = group(rows, r => r.arm, samples => samples.map(({ state: { allocation, ...metrics } }) =>
      ({ ...metrics, allocation: JSON.parse(allocation) })));
    const metrics = Object.keys(byArm.fifo[0]).filter(k => k !== "allocation");
    const means = group(rows, r => r.arm, samples => Object.fromEntries(metrics.map(key =>
      [key, mean(samples.map(s => s.state[key]))])));
    panels[name] = { arms, byArm, means, pareto: commonsFrontier(means) };
  }
  const contrast = (a, b, keys) => Object.fromEntries(keys.map(k =>
    [k, inference(a.map((s, i) => s[k] - b[i][k]))]));
  const { fifo, fair, service, protected: protectedPool, loans } = panels.shared.byArm;
  const hypotheses = {
    grantMinusTime: inference(fair.map(s => s.grantJain - s.jain)),
    serviceMinusFair: contrast(service, fair, ["shortWait", "jain", "worst", "throughput"]),
    protectedMinusFifo: contrast(protectedPool, fifo, ["gpuStarved", "utilization"]),
    fanOutMinusLimited: contrast(fifo, panels.limited.byArm.fifo, ["neighborWait", "inference"]),
    expandedMinusShared: contrast(panels.expanded.byArm.fifo, fifo, ["reviewQueue", "integrationQueue", "throughput"]),
    fairMinusFifo: contrast(fair, fifo, ["worst", "throughput", "value"]),
    loansMinusProtected: contrast(loans, protectedPool, ["utilization", "starvation", "gpuStarved"]),
  };
  return { seeds, hypotheses, panels };
}

if (isMain(import.meta.url) && process.argv.includes("--commons")) {
  console.log(JSON.stringify(await commonsPanel()));
} else if (isMain(import.meta.url)) {
  const controls = [queueControl(1, .65), queueControl(3, .65), queueControl(1, 1.25, 1500)];
  console.log(JSON.stringify({ version: 1, node: process.version, controls, seeds: [41, 42, 43],
    mixed: [mixedTown(1), mixedTown(4)], matrix: matrix() }, null, 2));
}
