/* global CracktroSim */
CracktroSim.simulator({
  service: "repotown.study.v1.DeveloperSkillFormation",
  model: "fixed-step", capabilities: { deterministic: true }, dt: 1,
  types: {
    Config: { policy: [1, "string"], minutes: [2, "uint32"], failure: [3, "bool"],
      adopters: [4, "uint32", "optional"], reviewers: [5, "uint32", "optional"],
      productivity: [6, "uint32", "optional"], defectDensity: [7, "double", "optional"],
      populationSeed: [8, "uint32", "optional"], workloadSeed: [9, "uint32", "optional"],
      developerModel: [10, "bool", "optional"], interactionStrategy: [11, "string", "optional"] },
    State: { metrics: [1, "string"], heldOutSubmittedPullRequests: [2, "uint32"],
      heldOutMergedPulls: [3, "uint32"], heldOutOpenIssues: [4, "uint32"],
      heldOutHumanActivityHours: [5, "double"], heldOutCognitiveParticipation: [6, "double"] },
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const [{ default: town }, scenario] = await Promise.all([
      import("../../engine/modules/index.js"), import("./ai-trust-town.js"),
    ]);
    const { data, game, playbooks } = scenario.aiTrustTown(seed, config);
    const world = town.createWorld(data, game);
    for (const { manifest, developers } of playbooks)
      world.playbooks.enable(town.playbooks.find(book => book.id === manifest), developers);
    return { town, world, game, seed, config, scenario };
  },
  step(context, { time }) {
    if (time === 3) context.world = context.scenario.startUnassistedAssessment(
      context.town, context.world, context.game);
    context.scenario.advanceTrust(context.town, context.world, context.seed, context.config, time, undefined,
      { addDemand: time < 4 });
  },
  publicState({ world, scenario }) {
    const observation = scenario.trustObservation(world);
    const issues = world.model.entities.filter(entity => entity.kind === "issue" && entity.id.startsWith("day3-"));
    const pulls = world.model.entities.filter(entity => entity.kind === "pull" && entity.closes?.startsWith("day3-"));
    const activityRows = world.playbooks.organization().actors
      .flatMap(actor => actor.developerActivities?.history ?? [])
      .filter(row => row.context?.target?.startsWith("day3-"));
    const activityHours = activityRows.reduce((total, row) => total + row.effortHours, 0);
    const humanActivityHours = activityRows.reduce((total, row) =>
      total + row.effortHours * row.humanParticipation, 0);
    const heldOutCognitiveParticipation = activityHours
      ? activityRows.reduce((total, row) =>
        total + row.effortHours * row.humanParticipation * row.cognitiveEngagement, 0) / activityHours
      : 0;
    const metrics = {
      ...JSON.parse(observation.metrics),
      heldOutSubmittedPullRequests: pulls.length,
      heldOutMergedPulls: pulls.filter(pull => pull.state === "merged").length,
      heldOutOpenIssues: issues.filter(issue => issue.state === "open").length,
      heldOutHumanActivityHours: humanActivityHours,
      heldOutCognitiveParticipation,
    };
    return {
      metrics: JSON.stringify(metrics),
      heldOutSubmittedPullRequests: metrics.heldOutSubmittedPullRequests,
      heldOutMergedPulls: metrics.heldOutMergedPulls,
      heldOutOpenIssues: metrics.heldOutOpenIssues,
      heldOutHumanActivityHours: metrics.heldOutHumanActivityHours,
      heldOutCognitiveParticipation,
    };
  },
});
