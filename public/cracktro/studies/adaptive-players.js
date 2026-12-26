/* global CracktroSim */
// Illustrative players in a real Growing Organization campaign; one step per day.
const metrics = ["arrived","qualified","remaining","spent","operations","automated","learning","calibrationError",
  "observed","switches","trust","adopted","recoveries","dependence","offers","suitability","sustainable"];
CracktroSim.simulator({
  service: "repotown.study.v1.AdaptivePlayers", model: "fixed-step", capabilities: { deterministic: true }, dt: 1,
  types: {
    Config: { profile: [1, "string"], playerSeed: [2, "uint32"], learning: [3, "bool"], director: [4, "string"],
      experiment: [5, "string", "optional"] },
    State: { ...Object.fromEntries(metrics.map((key,i) => [key, [i+1, "double"]])),
      workload: [18, "string"], trajectory: [19, "string"], traceGzip: [20, "string"], measurementVersion: [21, "uint32"],
      policyTrace: [22, "string", "optional"] },
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const { startPopulationPolicy } = await import("./population-town.js");
    const { start } = await import("./director-worker.js");
    return start(seed, config, startPopulationPolicy);
  },
  step: (run, { time }) => run.advance(time),
  publicState: ({ state }) => state,
});
