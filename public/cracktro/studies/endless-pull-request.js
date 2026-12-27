/* global CracktroSim */
const metrics = ["months", "demand", "delivered", "open", "merges", "cost", "totalCost", "maintenance",
  "firstCost", "subsequentCost", "principal", "remediation", "escaped", "failed", "requests", "reviewMinutes",
  "verification", "tokenCost", "effort", "writing", "reading", "comprehension", "meeting", "gathering",
  "messages", "redundant", "escalations", "independent", "dissent", "objections", "experiments",
  "decisionMinutes", "unresolved", "leadMinutes", "similarity", "beliefError", "interpretationAccuracy",
  "direct", "adapter", "encapsulate", "calibration", "aiMessages", "humanVerification", "minorityLost",
  "omitted", "context", "documentation", "networkDensity", "outstanding", "participants"];
CracktroSim.simulator({
  service: "repotown.study.v1.EndlessPullRequest", model: "fixed-step", capabilities: { deterministic: true }, dt: 1,
  types: {
    Config: {
      protocol: [1, "string"], intervention: [2, "string"], probe: [3, "bool"],
      topology: [4, "string"], boundary: [5, "string"], regime: [6, "string"],
      costScale: [7, "double", "optional"], expertise: [8, "double", "optional"], trust: [9, "double", "optional"],
      conformity: [10, "double", "optional"], generationSpeed: [11, "double", "optional"],
      deadline: [12, "uint32", "optional"], advice: [13, "uint32"], automationBias: [14, "double", "optional"],
      summary: [15, "bool"],
      estimates: [16, "bool"], humanOnly: [17, "bool"], independentAI: [18, "bool"], alternative: [19, "bool"],
      teamSize: [20, "uint32", "optional"], ambiguity: [21, "double", "optional"], quality: [22, "double", "optional"],
      horizon: [23, "double", "optional"],
    },
    State: { ...Object.fromEntries(metrics.map((name, i) => [name, [i + 1, "double"]])),
      choice: [80, "string"], state: [81, "string"], discussion: [82, "string"], tape: [83, "string"], history: [84, "string"] },
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const [{ default: town }, scenario] = await Promise.all([
      import("../../engine/modules/index.js"), import("./endless-town.js"),
    ]);
    return { scenario, run: scenario.startEndless(town, seed, config) };
  },
  step({ scenario, run }, { time }) { scenario.advanceEndless(run, time + 1); },
  publicState({ scenario, run }) {
    const state = scenario.endlessMeasures(run);
    return Object.fromEntries([...metrics, "choice", "state", "discussion", "tape", "history"].map(k => [k, state[k]]));
  },
});
