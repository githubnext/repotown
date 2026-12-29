/* global CracktroSim */
import { State } from "./ownership-schema.js";

const metrics = ["month", "assessments", "authorized", "coverageGaps", "effectiveCoverage", "independentCoverage",
  "securityDebt", "undiscovered", "unverified", "findings", "duplicatesReported", "falseAssurance", "verified",
  "validationBacklog", "repairBacklog", "retestBacklog", "customerExposure", "damage", "transferred", "retained",
  "oversight", "authorizationDelay", "inference", "infrastructure", "maintenanceCost", "migrationCost",
  "recoveriesPerThousand", "credits", "cost", "product", "alerts", "maintenance", "runnerQueue", "reviewQueue",
  "securityIncidents", "arrivals", "pendingEvidence", "missedEvidence", "falseReports", "deployed", "pressure",
  "securityHours", "blocked", "competitorRuns", "maintenanceBacklog", "workforce", "available", "value",
  "validationGrowth", "repairGrowth"];
const controls = ["agents", "sources", "validators", "engineers", "verifiers", "interval", "authorization",
  "calendar", "reserve", "budget", "hosted", "overlap", "telemetry", "lag", "repositories", "insured"];
const strings = ["pressure", "ownership", "policy", "provider"];
CracktroSim.simulator({
  service: "repotown.study.v1.SecurityCampaigns", model: "fixed-step", dt: 1, capabilities: { deterministic: true },
  types: { State: State(metrics), Config: { trace: [1, "bool", "optional"],
    ...Object.fromEntries([...controls, ...strings].map((k, i) =>
      [k, [i + 2, strings.includes(k) ? "string" : "uint32", "optional"]])) } },
  config: "Config", state: "State",
  async init({ trace, ...inputs }, { seed }) {
    const { securityTrial } = await import("../../engine/modules/campaign-portfolio.js");
    return { model: securityTrial(seed, { ...inputs, trace: Number(!!trace) }), trace };
  },
  step(run) {
    const row = run.model.step();
    if (row.month === 6) run.midpoint = row;
  },
  publicState({ model, trace, midpoint }) {
    const state = model.read();
    return { ...Object.fromEntries(metrics.map(key => [key, state ? state[key] : 0])),
      validationGrowth: midpoint ? state.validationBacklog - midpoint.validationBacklog : 0,
      repairGrowth: midpoint ? state.repairBacklog - midpoint.repairBacklog : 0,
      ...(state && trace && { evidence: JSON.stringify(model.inspect()) }) };
  },
});
