/* global CracktroSim */
// One step runs a complete production experiment; no privileged labels enter the gate.
CracktroSim.simulator({
  service: "repotown.study.v1.Rollout", model: "fixed-step", capabilities: { deterministic: true }, dt: 1,
  types: {
    Config: { inputs: [1, "string"], policy: [2, "string"], workloadSeed: [3, "uint32"], online: [4, "string", "optional"] },
    State: { metrics: [1, "string"] },
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const { runRollout, workload } = await import("../../engine/modules/rollout-trial.js");
    const { deploymentPolicy } = await import("../../online-benchmarks.js");
    const treatment = { inputs: JSON.parse(config.inputs), policy: JSON.parse(config.policy) };
    return { metrics: "", run() {
      const m = runRollout(seed, treatment, config.workloadSeed,
        config.online ? deploymentPolicy(JSON.parse(config.online)) : undefined);
      const jobs = workload(`rollout:${config.workloadSeed}`, treatment.inputs);
      const pending = jobs.slice(m.objectives).reduce((hours, job) => hours + (treatment.inputs.steps - job.tick) / 4, 0);
      const elapsed = m.objectives ? m.objectiveHours * m.objectives : 0;
      return { ...m, latencyHours: (pending + elapsed) / jobs.length };
    } };
  },
  step(run) { run.metrics = JSON.stringify(run.run()); },
  publicState: ({ metrics }) => ({ metrics }),
});
