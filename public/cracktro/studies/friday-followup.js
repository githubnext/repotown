/* global CracktroSim */
// Illustrative hourly queues; see friday-followup.md for assumptions.
CracktroSim.simulator({
  service: "repotown.study.v1.FridayFollowup", model: "fixed-step", dt: 1,
  capabilities: { deterministic: true },
  types: {
    Config: { policy: [1, "string"] },
    State: {
      week: [1, "uint32"], exposure: [2, "double"], observed: [3, "double"], outstanding: [4, "double"],
      unresolved: [5, "double"], unreleased: [6, "double"], deferred: [7, "double"], debt: [8, "double"],
      fatigue: [9, "double"], delivered: [10, "double"], cost: [11, "double"], severe: [12, "double"],
      fixedExposure: [13, "double"], cohortExposure: [14, "double"], cohortPending: [15, "double"],
      cohortWeek: [16, "uint32"], dormant: [17, "double"], saturated: [18, "double"],
    },
  },
  config: "Config", state: "State",
  async init({ policy }, { seed }) {
    const { fridayTrial, policies } = await import("./friday-followup-model.js");
    if (!Object.hasOwn(policies, policy)) throw new Error(`Unknown Friday extension policy: ${policy}`);
    return fridayTrial(seed, policies[policy]);
  },
  step(trial) { trial.step(); },
  publicState: trial => trial.read(),
});
