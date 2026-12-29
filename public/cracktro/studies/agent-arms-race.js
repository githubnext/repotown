/* global CracktroSim */
const controls = ["development", "defense", "autonomy", "delay", "diverse", "reserve", "reviewers",
  "budget", "allocation", "price", "adaptive", "benign", "size", "topology", "pressure", "policy",
  "runners", "gpu", "investigators", "devAutonomy", "externalAutonomy", "externalAdoption",
  ...["dev", "def", "external"].flatMap(role =>
    ["Capability", "Reliability", "Hours", "Concurrency", "Cost"].map(key => role + key)), "commonShare"];
const metrics = ["day", "delivered", "value", "introduced", "eliminated", "verified", "stock", "unseen",
  "perceived", "exposure", "queue", "scans", "repairs", "repairWait", "shared", "correlated",
  "falsePositive", "unnecessary", "incomplete", "repeated", "precision", "recall", "human", "oversight",
  "compute", "inference", "spent", "securitySpend", "costPerRecovery", "saturation", "blocked", "young",
  "middle", "old", "incoming", "capacity", "balance", "pressure", "defense", "developmentQueue",
  "deploymentQueue", "reviewers", "runners", "interventions", "correct", "checks", "repairReviews",
  "repairDeployments", "repairCompute", "sharedPool", "inferenceUnits", "securityInference", "conditionDays", "development"];
CracktroSim.simulator({
  service: "repotown.study.v1.AgentArmsRace", model: "fixed-step", capabilities: { deterministic: true }, dt: 1,
  types: {
    Config: Object.fromEntries(controls.map((key, i) => [key, [i + 1,
      ["topology", "pressure", "policy"].includes(key) ? "string" : "uint32", "optional"]])),
    State: Object.fromEntries(metrics.map((key, i) => [key, [i + 1, "double"]])),
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const { agentArmsRace } = await import("../../engine/modules/ecosystem/agent-arms-race.js");
    return agentArmsRace(seed, config);
  },
  step(model) { model.advance(); },
  publicState(model) { return model.measures(); },
});
