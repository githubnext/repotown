/* global CracktroSim */
// Illustrative worker profiles; the boards, calendars and Actions jobs are native.
const inputs = ["teams", "reviewers", "runners", "trust", "backlog", "heterogeneity", "maintenance", "populationSeed",
  "start", "stop", "budget", "concurrency", "dispatches", "repositories", "every", "rollout", "threshold", "capability",
  "cooldown", "outstanding", "allocation", "pauseAt", "resumeAt", "pressure", "fix", "triage", "debtWeight"];
const metrics = ["hour", "teams", "budget", "credits", "reserved", "pending", "covered", "selected", "coverage", "repeat",
  "discovered", "eligible", "admitted", "dispatched", "deferred", "refused", "executed", "failed", "partial", "duplicates",
  "noop", "revised", "triaged", "bundles", "accepted", "peak", "recovery", "worstDecile", "cappedHours", "completionHours",
  "merges", "humanMerges", "unfinished", "demand", "proposals", "rejectedPRs", "openPRs", "reviews", "reviewQueue",
  "reviewHours", "repairHours", "firstReview", "unreviewed", "openHours", "collisions", "interruptions", "contextHours",
  "runnerHours", "ciSeconds", "campaignSeconds", "wastedSeconds", "ciWait", "escaped", "regressions", "defectiveMerges",
  "incidents", "censoredExposure", "principal", "repaid", "trust", "value", "reviewExposure", "fatigueHours", "changesRequested"];

CracktroSim.simulator({
  service: "repotown.study.v1.CostOfAutomation", model: "fixed-step", dt: 1,
  capabilities: { deterministic: true },
  types: {
    Config: { policy: [1, "string"], mode: [2, "string", "optional"], trace: [100, "bool", "optional"],
      ...Object.fromEntries(inputs.map((name, i) => [name, [i + 3, "uint32", "optional"]])) },
    State: { teamValues: [1, "double", "repeated"], trajectory: [2, "string"], evidence: [100, "string", "optional"],
      ...Object.fromEntries(metrics.map((name, i) => [name, [i + 3, "double"]])) },
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const { createAutomation } = await import("../../engine/modules/automation-study.js");
    return { sim: createAutomation(seed, config), trace: config.trace };
  },
  step({ sim }) { sim.step(); },
  publicState({ sim, trace }) { return { ...sim.read(), ...(trace && { evidence: JSON.stringify(sim.trace()) }) }; },
});
