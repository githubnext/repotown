import { createActionRuntime } from "../../engine/modules/action-runtime.js";
import { defineActions } from "../../engine/modules/actions.js";
import { random } from "../../engine/modules/util.js";
import { commonsWorkload } from "./runner-commons.js";

const event = { organization: "studio", enterprise: "example" };

export function actionsWorkload(config, seed) {
  const { capacity, repos, demand, amplification, parallel = 2, service = 35,
    failureRate = .01, burst = 0, policy = "fifo", fidelity = "job" } = config;
  const rng = random(seed), interval = () => -1800 * Math.log(1 - rng()) / demand;
  if (![repos, parallel, amplification].every(Number.isSafeInteger) || repos < 1 || repos > 1000 ||
      parallel < 1 || parallel > 256 || amplification < 0 || amplification > 100 ||
      !Number.isFinite(demand) || demand <= 0 || demand > 25000)
    throw new Error("Invalid capacity forecast workload");
  if (config.commons) return commonsWorkload(config, seed);
  const runtime = createActionRuntime({ seed, policy, fidelity, failureRate, traceLimit: 1000,
    stepSeconds: { distribution: "lognormal", mean: service, sigma: .5 }, slo: 300,
    pools: [{ id: "linux", organization: "studio", capacity, burst, provision: 60, cooldown: 90,
      price: .003, idlePrice: .0001, labels: ["ubuntu-latest"] },
    { id: "gpu", enterprise: "example", kind: "persistent", capacity: 1, labels: ["gpu"], speed: 2, price: .01 }] });
  const ci = defineActions({ on: ["push", "pull_request", "merge_group"], jobs: [
    { id: "build", steps: ["cache", "build", "upload-artifact"] },
    { id: "test", needs: ["build"], steps: ["download-artifact", "test"],
      strategy: { matrix: { shard: Array.from({ length: parallel }, (_, i) => i) } } },
  ] });
  const nightly = defineActions({ on: ["schedule"], cron: "15 * * * *", jobs: [{ id: "lint", steps: ["lint"] }] });
  const verify = defineActions({ on: ["push"], concurrency: "latest", cancelInProgress: true,
    jobs: [{ id: "test", runsOn: "gpu", steps: ["test"] }] });
  const repositories = Array.from({ length: repos }, (_, i) => `studio/r${i}`);
  for (const repo of repositories) {
    runtime.register(repo, "ci", ci);
    runtime.register(repo, "nightly", nightly, event);
    runtime.register(repo, "gpu", verify);
  }
  let at = interval(), id = 0;
  function advance(until) {
    while (at < until) {
      runtime.advance(at);
      const repository = repositories[Math.floor(rng() * repos)], sha = `head:${++id}`;
      const [type, activity, actor] = [["push", "", "developer"], ["pull_request", "synchronize", "npc"],
        ["merge_group", "checks_requested", "queue"], ["push", "", "developer"]][id % 4];
      const [parent] = runtime.publish({ ...event, repository, type, activity, actor, sha });
      if (id % 3 === 0) for (let i = 0; i < amplification; i++)
        runtime.submit({ ...event, repository, type: "issues", activity: "opened", actor: "bot", sha, parent: parent.id },
          `automation:${i}`, { jobs: [{ id: "agent", steps: ["inference"] }] }, { inference: 3 });
      at += interval();
    }
    runtime.advance(until);
    runtime.check();
  }
  function observe() {
    const { totals, queueLatency, utilization } = runtime.inspect();
    return { backlog: runtime.pending, success: totals.successful, cancellations: totals.cancelled,
      p95: queueLatency.p95 ?? 0, cost: totals.cost + totals.infrastructure, inference: totals.inference,
      utilization: utilization ?? 0, wasted: totals.wasted, violations: totals.slo };
  }
  return { advance, observe };
}
