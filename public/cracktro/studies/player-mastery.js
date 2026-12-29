/* global CracktroSim */
// Illustrative decision policies, actual campaign events and mastery reducer.
CracktroSim.simulator({
  service: "repotown.study.v1.PlayerMastery",
  model: "fixed-step",
  capabilities: { deterministic: true },
  dt: 1,
  types: {
    Config: { learner: [1, "string"] },
    State: {
      estimate: [1, "int32"], confidence: [2, "uint32"], independent: [3, "uint32"],
      assisted: [4, "uint32"], transfer: [5, "uint32"], system: [6, "uint32"],
      recovery: [7, "uint32"], observations: [8, "uint32"], interventions: [9, "uint32"],
      completed: [10, "uint32"], remaining: [11, "uint32"], spent: [12, "double"],
      workload: [13, "string"], difficultyDelta: [14, "double"], governance: [15, "uint32"],
      earlyEstimate: [16, "int32"], delegation: [17, "uint32"], automation: [18, "uint32"],
      measurementVersion: [19, "uint32"], qualified: [20, "uint32"], incompleteIntake: [21, "uint32"],
    },
  },
  config: "Config",
  state: "State",
  async init(config, { seed }) {
    const [{ default: town }, { balanceTown, startLearner }, { weightedUpdate }] = await Promise.all([
      import("../../engine/modules/index.js"), import("./balance-town.js"), import("../../mastery.js"),
    ]);
    const { data, game } = balanceTown(seed);
    const world = town.createWorld(data, game);
    return { world, round: startLearner(world, config), weightedUpdate };
  },
  step({ world }, { time }) {
    for (let i = 0; i < 600; i++) world.step();
    if (world.frame !== (time + 1) * 600 || world.errors.length)
      throw new Error(world.errors[0]?.message ?? "Missed mastery cutoff");
  },
  publicState({ world, round, weightedUpdate }) {
    const { estimates, evidence, metrics } = round.snapshot();
    const intake = estimates["community-management"];
    const rows = evidence.filter(e => e.activity === "intake");
    const percent = score => score === null ? -1 : Math.round(score * 100);
    const early = rows.filter(e => e.tick < 600).reduce(weightedUpdate, null);
    const easy = rows.reduce((value, e) => weightedUpdate(value, { ...e, difficulty: 1 }), null);
    return {
      estimate: percent(intake.estimate), earlyEstimate: percent(early), confidence: percent(intake.confidence),
      independent: intake.independentSuccesses, assisted: intake.assistedSuccesses, transfer: intake.transfer,
      recovery: intake.recovery, observations: intake.observations, system: evidence.filter(e => e.actor !== "player").length,
      governance: estimates["agent-governance"].dimensions.supervision.successes,
      delegation: estimates.delegation.dimensions.delegation.successes,
      automation: estimates.automation.dimensions.automation.successes,
      difficultyDelta: easy === null ? 0 : (intake.estimate - easy) * 100,
      measurementVersion: metrics.measurementVersion, interventions: metrics.interventions,
      completed: metrics.completed, remaining: metrics.arrived - metrics.completed,
      qualified: metrics.qualified, incompleteIntake: metrics.incompleteIntake,
      spent: world.economy().spent, workload: round.workload,
    };
  },
});
