/* global CracktroSim */
// Synthetic migration in the real portfolio scheduler. No calibrated staffing rates.
CracktroSim.simulator({
  service: "repotown.study.v1.CoordinationTax", model: "fixed-step", dt: 1,
  capabilities: { deterministic: true },
  types: {
    Config: { staff: [1, "string"], review: [2, "string", "optional"], strategy: [3, "string", "optional"],
      switchCost: [4, "uint32", "optional"], runners: [5, "uint32", "optional"],
      approvals: [6, "uint32", "optional"], structure: [7, "string", "optional"],
      focus: [8, "uint32", "optional"], reserve: [9, "uint32", "optional"],
      automate: [10, "bool", "optional"], credits: [11, "uint32", "optional"] },
    Repository: { id: [1, "string"], completed: [2, "uint32"], unfinished: [3, "uint32"],
      blocked: [4, "uint32"], reviewWait: [5, "uint32"], queue: [6, "uint32"] },
    State: { completed: [1, "uint32"], unfinished: [2, "uint32"], value: [3, "uint32"],
      delivered: [4, "uint32"], switches: [5, "uint32"], lost: [6, "uint32"], spent: [7, "uint32"],
      credits: [8, "double"], wait: [9, "uint32"], repositories: [10, "Repository", "repeated"],
      runnerSlots: [11, "uint32"], blocked: [12, "uint32"], reviewWait: [13, "uint32"],
      waiting: [14, "uint32"], outage: [15, "uint32"], restored: [16, "uint32"],
      appSlots: [17, "uint32"], failed: [18, "uint32"] },
  },
  config: "Config", state: "State",
  async init(options, { seed }) {
    const { population, assign, observe } = await import("./coordination-tax-model.js");
    const root = typeof process === "undefined" ? "../../engine/modules/" : "../../../src/engine/";
    const { createPortfolio } = await import(root + "portfolio.js");
    const { random } = await import(root + "util.js");
    const config = assign(population(seed, random, options.structure), options);
    const world = createPortfolio(config);
    return { world, read: () => observe(world.snapshot(), config.objectives) };
  },
  step({ world }) { world.step(); },
  publicState: run => run.read(),
});
