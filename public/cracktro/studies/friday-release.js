/* global CracktroSim */
CracktroSim.simulator({
  service: "repotown.study.v1.FridayRelease", model: "fixed-step", dt: 1,
  capabilities: { deterministic: true },
  types: {
    Config: { policy: [1, "string"] },
    Incident: {
      id: [1, "string"], kind: [2, "string"], severity: [3, "uint32"], scheduled: [4, "double"],
      onset: [5, "double"], detection: [6, "double"], acknowledgement: [7, "double"],
      containment: [8, "double"], recovery: [9, "double"],
    },
    State: {
      detected: [1, "double"], detectionMinutes: [2, "double"], acknowledged: [3, "double"],
      acknowledgementMinutes: [4, "double"], contained: [5, "double"], containmentMinutes: [6, "double"],
      recovered: [7, "double"], recoveryMinutes: [8, "double"], falseHolds: [9, "double"],
      customerMinutes: [10, "double"], unattended: [11, "double"], followExposure: [12, "double"],
      pending: [13, "double"], unreleased: [14, "double"], deferredFixes: [15, "double"],
      backlogGrowth: [16, "double"], monday: [17, "double"], mondayDrift: [18, "double"],
      humanHours: [19, "double"], overtime: [20, "double"], interruptions: [21, "double"],
      recovery: [22, "double"], recoveryDebt: [23, "double"], switches: [24, "double"],
      fatigue: [25, "double"], deskMinutes: [26, "double"], deployments: [27, "double"],
      batchSize: [28, "double"], activeIncidents: [29, "double"], followPending: [30, "double"],
      triggered: [31, "double"], cleanHumanHours: [32, "double"], cleanPending: [33, "double"],
      cleanDeskMinutes: [34, "double"], authorizationMinutes: [35, "double"],
      uncontained: [36, "double"], unrecovered: [37, "double"], reopened: [38, "double"],
      incidents: [39, "Incident", "repeated"],
      operatorHours: [40, "double"], operatorWaitHours: [41, "double"],
      defensiveHours: [42, "double"], ordinaryDeployments: [43, "double"],
      displacedDeployments: [44, "double"], defensiveMinutes: [45, "double"],
    },
  },
  config: "Config", state: "State",
  async init({ policy }, { seed }) {
    const { fridayPair, fridayPolicies } = await import("./friday-release-model.js");
    const { scenario } = await import("./monday-morning-model.js");
    if (!Object.hasOwn(fridayPolicies, policy)) throw new Error(`Unknown Friday policy: ${policy}`);
    const root = typeof process === "undefined" ? "../../engine/modules/" : "../../../src/engine/";
    const { createPortfolio } = await import(root + "portfolio.js");
    const { portfolioObserver } = await import(root + "portfolio-provenance.js");
    const { createProvenance, authorityAt, temporalBetween } = await import(root + "provenance.js");
    const { responseDesk } = await import(root + "ecosystem/response.js");
    const { securityReview } = await import(root + "ecosystem/policy.js");
    const { weekendPortfolio } = await import(root + "enterprise-example.js");
    const { random } = await import(root + "util.js");
    const { portfolioCalendars, slotAvailable } = await import(root + "portfolio-calendars.js");
    const calendar = await import(root + "playbooks/calendar.js");
    return fridayPair(seed, fridayPolicies[policy], { scenario, createPortfolio, portfolioObserver, createProvenance,
      authorityAt, temporalBetween, responseDesk, securityReview, weekendPortfolio, random, portfolioCalendars, slotAvailable, ...calendar });
  },
  step(run) { run.step(); },
  publicState: run => run.read(),
});
