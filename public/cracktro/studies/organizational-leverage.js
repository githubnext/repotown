/* global CracktroSim */
// Illustrative player profiles, real RepoTown operations. One step is one simulated day.
const counters = ["arrived", "completed", "qualified", "remaining", "manual", "delegated", "automated",
  "interventions", "setup", "maintenance", "recoveryOps", "residentSeconds", "repairSeconds", "autonomousDays",
  "failures", "recovered", "obligations", "runs", "runFailures", "stalledDays", "missingLabels", "missingReplies",
  "open", "red", "runnerWait", "reviewWaitTicks", "unverified", "corrections"];
CracktroSim.simulator({
  service: "repotown.study.v1.OrganizationalLeverage",
  model: "fixed-step", capabilities: { deterministic: true }, dt: 1,
  types: {
    Config: {
      policy: [1, "string"], attention: [2, "uint32"], competence: [3, "uint32", "optional"],
      risk: [4, "uint32", "optional"], cost: [5, "uint32", "optional"], horizon: [6, "uint32", "optional"],
      automation: [7, "uint32", "optional"], load: [8, "uint32", "optional"], team: [9, "uint32", "optional"],
      supervise: [10, "bool", "optional"], weeks: [11, "uint32", "optional"], budget: [12, "uint32", "optional"],
    },
    State: {
      ...Object.fromEntries(counters.map((name, i) => [name, [i + 1, "uint32"]])),
      spent: [31, "double"], capital: [32, "double"], recoveryCredits: [33, "double"], wallet: [34, "double"],
      workload: [35, "string"], history: [36, "string"], roles: [37, "string"], bottleneck: [38, "string"],
      backlogGrowth: [39, "int32"], measurementVersion: [40, "uint32"], unresolved: [41, "uint32"],
      verifiedRepairs: [42, "uint32"], incompleteIntake: [43, "uint32"], workflowCompleted: [44, "uint32"],
      operations: [45, "string"],
    },
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const [{ default: town }, { organizationTown, startOrganizationPolicy }] = await Promise.all([
      import("../../engine/modules/index.js"), import("./organization-town.js"),
    ]);
    const { data, game } = organizationTown(seed, config);
    const world = town.createWorld(data, game);
    return { world, round: startOrganizationPolicy(world, config) };
  },
  step({ world }, { time }) {
    for (let i = 0; i < 600; i++) world.step();
    if (world.frame !== (time + 1) * 600) throw new Error("Missed organization cutoff");
    if (world.errors.length) throw new Error(world.errors[0].message);
  },
  publicState({ world, round }) {
    const s = round.organization.snapshot(), board = world.playbooks.snapshot();
    if (board?.error) throw new Error(board.error);
    const state = { ...s,
      unverified: s.completed - s.qualified, corrections: Object.values(s.roles).reduce((n, r) => n + r.corrections, 0) };
    return { ...Object.fromEntries(counters.map(k => [k, state[k]])), spent: s.spent, wallet: s.wallet,
      measurementVersion: s.measurementVersion, unresolved: s.unresolved, verifiedRepairs: s.verifiedRepairs,
      incompleteIntake: s.incompleteIntake, workflowCompleted: s.workflowCompleted, operations: JSON.stringify(s.operations),
      capital: s.capital, recoveryCredits: s.recoveryCredits, backlogGrowth: s.backlogGrowth,
      workload: round.workload, history: JSON.stringify(s.history), roles: JSON.stringify(s.roles), bottleneck: s.bottleneck };
  },
});
