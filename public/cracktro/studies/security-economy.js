/* global CracktroSim */
// Illustrative quarterly market. All observations and prices are synthetic.
const strings = ["insurance", "liability", "funding", "book", "assurance"];
const controls = [...strings, "quality", "roots", "scale", "automation", "severity", "shock", "quiet",
  "growth", "delay", "merge", "transparent", "mandatory", "deductible", "limit", "cap", "discount",
  "subsidy", "capital", "exclude", "service", "warranty", "supplier", "prevention"];
const metrics = ["quarter", "offered", "delivered", "loss", "annualLoss", "retained", "transferred", "pending",
  "investment", "profit", "riskProfit", "welfare", "uncompensated", "uninsured", "premiums", "lossRatio",
  "combinedRatio", "volatility", "exhausted", "withdrawn", "defaults", "supplierHHI", "insurerHHI", "bookHHI", "selection",
  "gap", "tailDependence", "shortfall", "small", "medium", "large", "incidents", "externality", "compensation",
  "recourse", "excluded", "insured", "proposals", "eligibleRisk", "insuredRisk", "certified", "falseAssurance",
  "switches", "entries", "exits", "bankruptcies", "opportunity", "shared", "benchmark", "disclosures",
  "maintenance", "claimsFiled", "reinsured", "expenses", "prevention", "detection", "investigation", "remediation",
  "recovery", "assurance", "compliance", "residual", "learning", "verification", "development", "diversification", "contingent"];

CracktroSim.simulator({
  service: "repotown.study.v1.SecurityEconomy",
  model: "fixed-step",
  dt: 1,
  capabilities: { deterministic: true },
  types: {
    Config: Object.fromEntries(controls.map((key, i) => [key, [i + 1, strings.includes(key) ? "string" : "uint32", "optional"]])),
    State: Object.fromEntries(metrics.map((key, i) => [key, [i + 1, "double"]])),
  },
  config: "Config",
  state: "State",
  async init(config, { seed }) {
    const { securityEconomy } = await import("../../engine/modules/ecosystem/security-economy.js");
    return securityEconomy(seed, config);
  },
  step(model) { model.advance(); },
  publicState(model) { return model.measures(); },
});
