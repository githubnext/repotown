/* global CracktroSim */
// Illustrative production incident. Share the evaluator, not its privileged evidence, with the worker hosts.
const metrics = [
  "detectionHours", "diagnosisHours", "recoveryHours", "accuracy", "coverage", "freshnessHours",
  "precision", "recall", "pages", "completeness", "rareCapture", "actualError", "observedError",
  "impactBeforeDetection", "failed", "requests", "spend", "engineeringHours", "incorrectCost", "value",
  "rollbacks", "decisions", "detected", "diagnosed", "recovered",
];
CracktroSim.simulator({
  service: "repotown.study.v1.Observability",
  model: "fixed-step",
  capabilities: { deterministic: true },
  dt: .25,
  types: {
    Config: {
      policy: [1, "string"], mode: [2, "string"], scenario: [3, "uint32"],
      head: [4, "double", "optional"], tail: [5, "uint32", "optional"], capacity: [6, "uint32", "optional"],
      traceTTL: [7, "uint32", "optional"], logTTL: [8, "uint32", "optional"], metricTTL: [9, "uint32", "optional"],
      replicas: [10, "uint32", "optional"], cardinality: [11, "uint32", "optional"],
      metrics: [12, "bool", "optional"], traces: [13, "bool", "optional"], logs: [14, "bool", "optional"],
      propagation: [15, "double", "optional"], queue: [16, "uint32", "optional"], failureChance: [17, "double", "optional"],
      dimensions: [18, "uint32", "optional"], resolution: [19, "uint32", "optional"], errorsOnly: [20, "bool", "optional"],
      alerting: [21, "bool", "optional"], alertWindow: [22, "uint32", "optional"], agent: [23, "bool", "optional"],
      agentBudget: [24, "uint32", "optional"],
    },
    State: Object.fromEntries(metrics.map((name, i) => [name, [i + 1, "double"]])),
  },
  config: "Config",
  state: "State",
  async init({ policy, mode, scenario, ...overrides }, { seed }) {
    const { startObservation } = await import("../../engine/modules/observability-trial.js");
    return startObservation({ seed, policy, mode, scenario, overrides, reduced: true });
  },
  step(run) { run.step(); },
  publicState(run, { step }) {
    if (!step) return {};
    const result = run.grade();
    const values = { ...result, detected: Number(result.detectionHours !== null),
      diagnosed: Number(result.diagnosisHours !== null), recovered: Number(result.recoveryHours !== null) };
    return Object.fromEntries(metrics.map(key => {
      if (values[key] === null) return [key, -1];
      if (!Number.isFinite(values[key])) throw new Error(`Invalid observation: ${key}`);
      return [key, values[key]];
    }));
  },
});
