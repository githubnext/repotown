/* global CracktroSim */
// Illustrative inputs; all demand, work and delivery run in the RepoTown engine.
const measures = ["active", "acquired", "activated", "churned", "retention", "satisfaction", "saturation", "reports",
  "duplicates", "contributions", "realizedValue", "deliveredValue", "unmet", "pressure", "stars", "failures",
  "workload", "cost", "dau", "wau", "mau", "invested", "releases", "silentChurn", "reactivated"];
CracktroSim.simulator({
  service: "repotown.study.v1.PriceOfSuccess",
  model: "fixed-step", capabilities: { deterministic: true }, dt: 1,
  types: {
    Config: { external: [1, "bool"], priority: [2, "string"], docs: [3, "bool"], cadence: [4, "uint32"],
      quality: [5, "uint32"], production: [6, "bool"], stormDay: [7, "uint32"], delegate: [8, "bool"],
      contribution: [9, "uint32"], mature: [10, "bool"], recover: [11, "bool"], imitation: [12, "uint32"],
      competition: [13, "uint32"], reporting: [14, "uint32"], capacity: [15, "uint32"],
      pressure: [16, "uint32", "optional"], hazard: [17, "double", "optional"], nightPaging: [18, "bool", "optional"] },
    State: { ...Object.fromEntries(measures.map((key, i) => [key, [i + 1, "double"]])),
      merges: [26, "uint32"], open: [27, "uint32"], debt: [28, "double"], spent: [29, "double"], incidents: [30, "uint32"],
      reviewHours: [31, "double"], history: [32, "string"], roadmap: [33, "string"], cohorts: [34, "string"],
      incomingIssues: [35, "uint32"], incomingPulls: [36, "uint32"], tokenCost: [37, "double"], calls: [38, "uint32"],
      recoveryHours: [39, "double"], errorBudget: [40, "double"], unresolved: [41, "uint32"] },
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const [{ default: town }, scenario] = await Promise.all([
      import("../../engine/modules/index.js"), import("./success-town.js"),
    ]);
    const { data, game, playbooks } = scenario.successTown(seed, config);
    const world = town.createWorld(data, game);
    for (const { manifest, developers } of playbooks)
      world.playbooks.enable(town.playbooks.find(b => b.id === manifest), developers);
    return { town, world, seed, config, scenario, days: [], roadmap: [], recoveryHours: 0 };
  },
  step(state, { time }) {
    const { town, world, seed, config, scenario, days, roadmap } = state;
    roadmap.push(scenario.startSuccessDay(town, world, seed, config, time));
    for (let i = 0; i < 80; i++) world.step();
    scenario.checkSuccessDay(world, time + 1);
    const { adoption, stats, error } = world.playbooks.snapshot();
    if (error) throw new Error(error);
    const { active, acquired, churned, reports, stars, failures, pressure } = adoption.metrics;
    // The incident journal is bounded. Accumulate only the overlap with this day.
    const service = world.production;
    for (const i of service?.incidents ?? [])
      state.recoveryHours += Math.max(0, (i.resolved ?? service.at) - Math.max(time * 24, i.detected));
    days.push({ active, acquired, churned, reports, stars, failures, pressure, merges: stats.merges,
      debt: world.model.debt.principal, incidents: service?.incidents.at(-1)?.id ?? 0 });
  },
  publicState({ world, days, roadmap, recoveryHours }) {
    const { adoption: { metrics, cohorts }, stats, community } = world.playbooks.snapshot();
    const open = world.model.entities.filter(e => ["issue", "pull"].includes(e.kind) && ["open", "draft"].includes(e.state)).length;
    const values = Object.fromEntries(measures.map(key => {
      if (!Number.isFinite(metrics[key])) throw new Error(`Invalid adoption measure: ${key}`);
      return [key, metrics[key]];
    }));
    const service = world.production;
    return { ...values, open, merges: stats.merges, reviewHours: stats.reviewSeconds / 3600,
      recoveryHours, unresolved: Number(!!service?.incident), errorBudget: service?.budget ?? 0,
      incomingIssues: community.arrivals.issue, incomingPulls: community.arrivals.pull,
      tokenCost: stats.tokenCost, calls: stats.calls,
      spent: world.economy().spent, debt: world.model.debt.principal, incidents: days.at(-1)?.incidents ?? 0,
      history: JSON.stringify(days), roadmap: JSON.stringify(roadmap), cohorts: JSON.stringify(cohorts) };
  },
});
