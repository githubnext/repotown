/* global CracktroSim */
// Faithful RepoTown scheduling, illustrative synthetic population and interventions.
CracktroSim.simulator({
  service: "repotown.study.v1.CommunityResilience",
  model: "fixed-step", capabilities: { deterministic: true }, dt: 1,
  types: {
    Config: { policy: [1, "string"], departure: [2, "bool"], growth: [3, "bool"], load: [4, "uint32"], halfLifeDays: [5, "uint32"],
      exitPerTenThousand: [6, "uint32"] },
    State: { merges: [1, "uint32"], open: [2, "uint32"], defective: [3, "uint32"], active: [4, "uint32"],
      coverage: [5, "double"], redundancy: [6, "double"], invested: [7, "double"], trust: [8, "double"],
      retention: [9, "double"], documentation: [10, "double"], truckFactor: [11, "double"], early: [12, "uint32"],
      history: [13, "string"], measures: [14, "string"], demand: [15, "uint32"],
      abandoned: [16, "uint32"], unanswered: [17, "uint32"], responseHours: [18, "double"],
      outsideMerges: [19, "uint32"], mentored: [20, "uint32"], workload: [21, "string"] },
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const [{ default: town }, scenario] = await Promise.all([
      import("../../engine/modules/index.js"), import("./resilience-town.js"),
    ]);
    // The worker codec initializes omitted uint32 fields to zero.
    config = { ...config, load: config.load || 2, halfLifeDays: config.halfLifeDays || 90 };
    const { data, game, playbooks } = scenario.communityResilienceTown(seed, config);
    const world = town.createWorld(data, game);
    for (const { manifest, developers } of playbooks) world.playbooks.enable(manifest, developers);
    return { town, world, seed, config, scenario, days: [], workload: [] };
  },
  step({ town, world, seed, config, scenario, days, workload }, { time }) {
    workload.push(scenario.advanceResilience(town, world, seed, config, time));
    const { organization, stats, error } = world.playbooks.snapshot();
    if (error) throw new Error(error);
    const { coverage, redundancy, active, concentration, churn, mentoring, density, maintainers, returning } = organization.metrics;
    const residents = organization.actors.filter(a => a.employed && a.stage !== "departed");
    days.push({ merges: stats.merges, defective: stats.defectiveMerges, invested: organization.invested,
      coverage, redundancy, active, concentration, churn, mentoring, density, maintainers, returning,
      burnout: Math.max(0, ...residents.map(a => a.burnout)) });
  },
  publicState({ world, days, workload }) {
    const { organization: { metrics: m, invested, actors }, stats, community } = world.playbooks.snapshot();
    const residents = world.playbooks.aiTrust().residents;
    const trust = residents.reduce((n, a) => n + a.trust, 0) / residents.length;
    const open = world.model.entities.filter(e => ["pull", "issue"].includes(e.kind) && e.state === "open").length;
    return { merges: stats.merges, early: days[6]?.merges ?? stats.merges, open, defective: stats.defectiveMerges,
      active: m.active, coverage: m.coverage ?? -1, redundancy: m.redundancy ?? -1, invested, trust,
      retention: m.retention ?? -1, documentation: m.documentation ?? -1, truckFactor: m.truckFactor ?? -1,
      history: JSON.stringify(days), measures: JSON.stringify(m), demand: community.arrivals.pull,
      workload: JSON.stringify(workload), abandoned: community.outcomes.abandoned, unanswered: community.outcomes.unanswered,
      responseHours: community.firstResponseHours.median ?? -1, outsideMerges: community.outcomes.merged,
      mentored: new Set(actors.flatMap(a => a.edges.filter(e => e.mentorship > 0).map(e => e.to))).size };
  },
});
