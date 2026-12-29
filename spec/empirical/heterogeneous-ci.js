/* global CracktroSim */
import { createWorld } from "../../src/engine/world.js";
import { toState } from "../../src/engine/workflow.js";
import { azurePipelines } from "../../src/engine/check-providers.js";

function push(world, head) {
  const data = toState(world.model);
  data.pulls = [{ id: "p", title: "Update a dependency", author: "ducky", review: "approved", work: { head } }];
  world.update(data);
}

CracktroSim.simulator({
  service: "repotown.study.v1.HeterogeneousCI", model: "fixed-step", capabilities: { deterministic: true }, dt: 60,
  types: {
    Config: { reliability: [1, "double"] },
    State: { head: [1, "string"], build: [2, "string"], unit: [3, "string"], integration: [4, "string"],
      quality: [5, "string"], health: [6, "string"], mergeable: [7, "bool"], blockedBy: [8, "string"],
      stale: [9, "uint32"], wait: [10, "double"], cost: [11, "double", "optional"] },
  },
  config: "Config", state: "State",
  init({ reliability }, { seed }) {
    const world = createWorld({ name: "studio/app", host: false,
      requiredChecks: [{ context: "build", provider: "github-actions" }, { context: "unit", provider: "github-actions" }],
      branch: { requiredChecks: [{ context: "integration-tests", provider: "azure-pipelines" }] },
      runs: [{ id: "ci", workflow: { on: ["pull_request"], jobs: ["build", { id: "unit", steps: ["test"] }] } }],
    }, { seed, step: 1 / 72, simulation: { actions: { stepSeconds: 5 } } }, { playbooks: false });
    world.checks.register({ ...azurePipelines, queue: 120, duration: 60, reliability, capacity: "hosted", cost: 2 });
    world.checks.register({ provider: "external", context: "quality", duration: 100, reliability: 0 });
    push(world, "first");
    return { world, tick: 0, first: world.checks.target("p") };
  },
  step(trial) {
    const { world, first } = trial;
    trial.tick++;
    world.step();
    if (trial.tick === 5) push(world, "next");
    if (trial.tick === 6) {
      // A delayed, successful rerun on the previous head, not a correction
      // of the failed provider receipt.
      const now = world.actions.now;
      world.checks.publish({ ...first, provider: azurePipelines.provider, context: azurePipelines.context,
        workflow: azurePipelines.workflow, execution: "late", attempt: 2, requestedAt: now - 120,
        startedAt: now - 90, completedAt: now - 60, status: "completed", conclusion: "success" });
    }
    if (world.errors.length) throw new Error(world.errors[0].message);
  },
  publicState({ world }) {
    const pull = world.resolve("p"), d = world.checks.decision("p"), metrics = world.checks.metrics("p");
    const results = Object.fromEntries(d.current.map(r => [r.context, r.conclusion ?? r.status]));
    return { head: pull.work.head, build: results.build, unit: results.unit, integration: results["integration-tests"],
      quality: results.quality, health: pull.checks, mergeable: pull.stack.ready, blockedBy: d.reasons.join(", "),
      stale: metrics.stale, wait: metrics.waitingSeconds, ...(metrics.costPerValidatedRevision != null && { cost: metrics.costPerValidatedRevision }) };
  },
});
