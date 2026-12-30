/* global CracktroSim */
CracktroSim.simulator({
  service: "repotown.study.v1.DeveloperSupervisionSaturation",
  model: "fixed-step", capabilities: { deterministic: true }, dt: 1,
  types: {
    Config: { policy: [1, "string"], minutes: [2, "uint32"], failure: [3, "bool"],
      adopters: [4, "uint32", "optional"], reviewers: [5, "uint32", "optional"],
      productivity: [6, "uint32", "optional"], defectDensity: [7, "double", "optional"],
      developerModel: [8, "bool", "optional"], interactionStrategy: [9, "string", "optional"],
      supervisionCapacity: [10, "uint32", "optional"], coordinationTooling: [11, "double", "optional"] },
    State: { merges: [1, "uint32"], backlog: [2, "uint32"], delegations: [3, "uint32"],
      verified: [4, "uint32"], steeringHours: [5, "double"], supervisionLoad: [6, "double"],
      cognitiveParticipation: [7, "double"], metrics: [8, "string"] },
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
    return { town, world, seed, config, scenario };
  },
  step({ town, world, seed, config, scenario }, { time }) {
    scenario.advanceTrust(town, world, seed, config, time);
  },
  publicState({ world, scenario, config }) {
    const observed = scenario.trustObservation(world);
    const metrics = JSON.parse(observed.metrics);
    const activeSessions = metrics.delegations;
    const effectiveCapacity = (config.supervisionCapacity ?? 1) *
      (1 + (config.coordinationTooling ?? 0));
    const supervisionLoad = activeSessions / effectiveCapacity;
    const result = {
      ...metrics,
      supervisionLoad,
      saturated: supervisionLoad > 1,
    };
    return {
      merges: metrics.merges,
      backlog: metrics.backlog,
      delegations: metrics.delegations,
      verified: metrics.verified,
      steeringHours: metrics.steeringHours,
      supervisionLoad,
      cognitiveParticipation: metrics.cognitiveParticipation,
      metrics: JSON.stringify(result),
    };
  },
});
