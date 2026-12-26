/* global CracktroSim */
// Real campaign adapter; illustrative players. A worker step is one simulated day.
const metrics = ["arrived","qualified","remaining","spent","operations","offers","applied","won","competence",
  "fit","progression","learning","stability","recoveryDays","oscillation","frequency","novelty","diversity",
  "leverage","sustainable","irrecoverable"];
CracktroSim.simulator({
  service: "repotown.study.v1.AdaptiveDirector", model: "fixed-step", capabilities: { deterministic: true }, dt: 1,
  types: {
    Config: { policy: [1, "string"] },
    State: { ...Object.fromEntries(metrics.map((key,i) => [key, [i+1, "double"]])),
      player: [22, "string"], workload: [23, "string"], traceGzip: [24, "string"], measurementVersion: [25, "uint32"] },
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const { startDirectorPolicy } = await import("./director-town.js");
    const { start } = await import("./director-worker.js");
    return start(seed, config, startDirectorPolicy);
  },
  step: (run, { time }) => run.advance(time),
  publicState: ({ state }) => state,
});
