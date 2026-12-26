/* global CracktroSim */
// Illustrative policies over the actual campaign world. One step = one simulated day.
CracktroSim.simulator({
  service: "repotown.study.v1.GameplayBalance",
  model: "fixed-step",
  capabilities: { deterministic: true },
  dt: 1,
  types: {
    Config: { policy: [1, "string"], delay: [2, "uint32"] },
    State: {
      arrived: [1, "uint32"], merged: [2, "uint32"], interventions: [3, "uint32"],
      completed: [4, "uint32"], verified: [5, "uint32"], autonomous: [6, "uint32"],
      spent: [7, "double"], triaged: [8, "uint32"], failures: [9, "uint32"],
      recovered: [10, "uint32"], handsOff: [11, "uint32"], manual: [12, "uint32"],
      responsibilities: [13, "uint32"], reviewSeconds: [14, "uint32"], workload: [15, "string"],
      runs: [16, "uint32"], runFailures: [17, "uint32"], remaining: [18, "uint32"],
      measurementVersion: [19, "uint32"], qualified: [20, "uint32"], unresolved: [21, "uint32"],
      verifiedRepairs: [22, "uint32"], incompleteIntake: [23, "uint32"],
    },
  },
  config: "Config",
  state: "State",
  async init(config, { seed }) {
    const [{ default: town }, { balanceTown, startPolicy }] = await Promise.all([
      import("../../engine/modules/index.js"), import("./balance-town.js"),
    ]);
    const { data, game } = balanceTown(seed);
    const world = town.createWorld(data, game);
    return { world, round: startPolicy(world, config) };
  },
  step({ world }, { time }) {
    for (let i = 0; i < 600; i++) world.step();
    if (world.frame !== (time + 1) * 600) throw new Error("Missed gameplay cutoff");
    if (world.errors.length) throw new Error(world.errors[0].message);
  },
  publicState({ world, round }) {
    const { spent, runs, failures: runFailures } = world.economy();
    const metrics = round.metrics();
    return { ...metrics, remaining: metrics.arrived - metrics.completed, spent, runs, runFailures,
      reviewSeconds: world.playbooks.snapshot()?.stats?.reviewSeconds ?? 0, workload: round.workload };
  },
});
