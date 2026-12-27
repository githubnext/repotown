/* global CracktroSim */
const factors = ["approach", "topology", "boundary", "deployment", "refactor", "repayment", "reuse", "governance",
  "expertise", "alignment", "author", "ai", "review", "migration", "analysis", "growth", "layout", "regime"];
const measures = ["months", "demand", "delivered", "open", "merges", "cost", "principal", "interest", "verification",
  "coordination", "comprehension", "maintenance", "added", "removed", "missed", "escaped", "failed", "requests",
  "reviews", "reviewMinutes", "amplification", "propagationCost", "tokenCost", "firstCost", "firstRequired",
  "firstAdapted", "firstVerification", "subsequentCost", "generated", "remediation", "precision", "recall", "congruence",
  "firstReview", "implementation", "generatedMaintenance", "lifetimeGeneratedCost", "localEscapes", "dependencyGrowth",
  "cyclicCore", "violations", "unnecessary", "crossTeam", "duplicated"];
CracktroSim.simulator({
  service: "repotown.study.v1.CostOfChange", model: "fixed-step", capabilities: { deterministic: true }, dt: 1,
  types: {
    Config: { ...Object.fromEntries(factors.map((name, i) => [name, [i + 1, "string"]])), awareness: [19, "double", "optional"] },
    State: { ...Object.fromEntries(measures.map((name, i) => [name, [i + 1, "double"]])),
      tape: [45, "string"], visibility: [46, "string"], history: [47, "string"] },
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const [{ default: town }, scenario] = await Promise.all([
      import("../../engine/modules/index.js"), import("./change-town.js"),
    ]);
    return { scenario, run: scenario.startChange(town, seed, config) };
  },
  step({ scenario, run }, { time }) { scenario.advanceChange(run, time + 1); },
  publicState({ scenario, run }) { return scenario.costMeasures(run); },
});
