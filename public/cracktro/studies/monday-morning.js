/* global CracktroSim */
CracktroSim.simulator({
  service: "repotown.study.v1.MondayMorning", model: "fixed-step", dt: 1,
  capabilities: { deterministic: true },
  types: {
    Config: { policy: [1, "string"] },
    State: {
      merges: [1, "uint32"], escaped: [2, "uint32"], failed: [3, "uint32"], credits: [4, "double"],
      humanHours: [5, "uint32"], overtime: [6, "uint32"], recovery: [7, "uint32"], switches: [8, "uint32"],
      reviews: [9, "uint32"], elapsed: [10, "uint32"], working: [11, "double"], pending: [12, "uint32"],
      growth: [13, "double"], monday: [14, "double"], mondays: [15, "uint32", "repeated"],
      review: [16, "uint32"], queued: [17, "uint32"], due: [18, "uint32"],
    },
  },
  config: "Config", state: "State",
  async init({ policy }, { seed }) {
    const { scenario, trial } = await import("./monday-morning-model.js");
    const root = typeof process === "undefined" ? "../../engine/modules/" : "../../../src/engine/";
    const { createPortfolio } = await import(root + "portfolio.js");
    const { weekendPortfolio } = await import(root + "enterprise-example.js");
    const { random } = await import(root + "util.js");
    const calendar = await import(root + "playbooks/calendar.js");
    return trial(createPortfolio(scenario(seed, policy, { weekendPortfolio, random })), calendar);
  },
  step(run) { run.step(); },
  publicState: run => run.read(),
});
