/* global CracktroSim */
// Illustrative study worker. All populations, measurement models and costs are synthetic.
const controls = ["scenario", "estimator", "governance", "mechanism", "sampling", "prevalence", "detection",
  "reporting", "coverage", "correlation", "independence", "latency", "retention", "turnover", "automation",
  "concentration", "investment", "recurrence", "audit", "budget", "repairCapacity", "limit", "closedLoop", "horizon"];
const metrics = ["day", "delivered", "actualDebt", "compromised", "hidden", "backlog", "alerts", "observed",
  "capture", "loglinear", "bayes", "particles", "ess", "hierarchical", "estimate", "identified", "lower", "upper",
  "weightedAudit", "smoothedPast", "forecast", "coverage", "independentSources", "sharedAncestry", "concentration",
  "boundsFeasible",
  "audits", "measurementSpent",
  "repairSpent", "spent", "hours", "verified", "remediated", "introduced", "recurrences", "retired",
  "residualExposure", "falsePositives", "debtDays", "duplicates", "delayed", "censored",
  "escalations", "falseReassurance", "unnecessaryEscalations",
  "decisionLoss", "decisionRegret", "absoluteError", "squaredError", "intervalCovered", "intervalWidth",
  "riskProbability", "brier", "logScore",
  "informationGain", "informationPerCredit", "pointEstimateAvailable", "decision", "budgetExhausted",
  "prevalence", "reporting"];
const strings = new Set(["scenario", "estimator", "governance", "mechanism", "sampling"]);

CracktroSim.simulator({
  service: "repotown.study.v1.InvisibleEnterprise",
  model: "fixed-step",
  capabilities: { deterministic: true },
  dt: 1,
  types: {
    Config: Object.fromEntries(controls.map((key, index) => [key, [index + 1,
      strings.has(key) ? "string" : "uint32", "optional"]])),
    State: Object.fromEntries(metrics.map((key, index) => [key, [index + 1, "double"]])),
  },
  config: "Config",
  state: "State",
  async init(config, { seed }) {
    const { invisibleEnterprise } = await import("../../engine/modules/ecosystem/invisible-enterprise.js");
    return invisibleEnterprise(seed, config, config.horizon ?? 182);
  },
  step(model) { model.advance(); },
  publicState(model) { return model.measures(); },
});
