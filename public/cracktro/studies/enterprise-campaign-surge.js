/* global CracktroSim */
const metrics = [
  "day", "clean", "reviewQueue", "peak", "recoveryDays", "teamInequality", "credits",
  "cancellations", "attention", "hidden", "debt", "coverage", "saturation", "peakAfterSurge",
  "proposals", "accepted", "reviewed", "runnerHours", "maintenance", "recurrent",
  "reviewQueueTw", "reviewWipTw", "reviewWaitMean", "reviewWaitP50", "reviewWaitP75",
  "reviewWaitP90", "reviewWaitP99", "reviewServiceMean", "reviewServiceP90",
  "backlogAgeMean", "backlogAgeP90", "reviewUtilization", "reviewSaturationHours",
  "reviewInterruptions", "runnerWaitMean", "runnerWaitP90", "runnerWaitP99",
  "runnerServiceMean", "runnerLeaseUtilization", "runnerServiceUtilization",
  "runnerSaturationHours", "throughputPerDay", "crossTeamDisplacementHours",
  "displacedAdmissions", "strandedRejections", "postSurgeRecoveryHours",
  "unfinishedAtSurgeEnd", "budgetExhaustionDay", "rightCensoredItems",
  "reviewRmstHours", "littleLawRelError",
];
CracktroSim.simulator({
  service: "repotown.study.v1.EnterpriseCampaignSurge",
  model: "fixed-step",
  dt: 1,
  capabilities: { deterministic: true },
  types: {
    Config: { mask: [1, "uint32"] },
    State: Object.fromEntries(metrics.map((name, i) => [name, [i + 1, "double"]])),
  },
  config: "Config",
  state: "State",
  async init(config, { seed }) {
    const { campaignSurgeTrial } = await import("../../engine/modules/enterprise-twin.js");
    return campaignSurgeTrial(seed, config);
  },
  step(trial) { trial.step(); },
  publicState(trial) {
    const state = trial.read();
    return Object.fromEntries(metrics.map(name => [name, state[name] ?? 0]));
  },
});
