/* global CracktroSim */
// Illustrative research host. The enterprise player uses the restricted desk projection instead.
const metrics = ["day", "participants", "effort", "entries", "exits", "retention", "concentration",
  "reports", "duplicates", "invalid", "disputes", "validations", "pending", "duplicateRate", "invalidRate",
  "verified", "incomplete", "backlog", "spent", "cost", "displaced", "validationCost", "costPerRecovery",
  "committed", "paid", "reputation", "responseRate", "triageLoad", "repairLoad", "coverage", "overlaps",
  "upstreamEffort", "applicationEffort", "quality", "undiscoveredDays", "validationDays", "repairDays",
  "deploymentDays", "adoptionDays", "exposure", "customerDays", "total", "unseen", "regressions", "upstreamUnseen",
  "discoveryRate", "remediationRate", "estimatedTotal", "privateBenefit", "ecosystemBenefit", "externality",
  "sponsorBenefit", "freeRiderBenefit", "privateReturn", "socialReturn", "peakPending"];
const controls = ["program", "scope", "disclosure", "budget", "reward", "eligibility", "commitment", "delay",
  "sponsors", "turnover", "changes", "researchers", "engineers", "agents", "maintainers"];
CracktroSim.simulator({
  service: "repotown.study.v1.SecurityMarketplace", model: "fixed-step", capabilities: { deterministic: true }, dt: 1,
  types: {
    Config: Object.fromEntries(controls.map((key, i) => [key, [i + 1, i < 3 ? "string" : "uint32", "optional"]])),
    State: Object.fromEntries(metrics.map((key, i) => [key, [i + 1, "double"]])),
  },
  config: "Config", state: "State",
  async init(config, { seed }) {
    const { securityMarketplace } = await import("../../engine/modules/ecosystem/security-marketplace.js");
    return securityMarketplace(seed, config);
  },
  step(market) { market.advance(); },
  publicState(market) { return market.measures(); },
});
