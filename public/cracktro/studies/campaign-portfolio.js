/* global CracktroSim */
import { State } from "./ownership-schema.js";

const metrics = ["month", "value", "clean", "credits", "runnerHours", "review", "backlog", "alerts", "worstDecile",
  "incidents", "adoptions", "observed", "hidden", "coverage", "duplicates", "reviewQueue", "runnerQueue", "debt",
  "proposals", "escaped", "freshness", "platformHours", "loss", "unused", "suspended", "recovery", "cost",
  "manualDeliveries", "superseded", "saturation", "concentration", "delayed", "securityHours", "deploymentHours",
  "planned", "audits", "optimizations", "savings", "runnerWait", "blast", "unselected", "repairEffort", "maintenance",
  "product", "workforce", "liability", "applications", "investment", "failed", "peakReview", "exposure", "serviceGap",
  "repairHours", "campaignRuns", "successfulRuns"];
const controls = ["budget", "review", "telemetry", "staff", "frequency", "capability", "hosted", "every", "reservedReview"];
CracktroSim.simulator({
  service: "repotown.study.v1.CampaignPortfolio", model: "fixed-step", dt: 1, capabilities: { deterministic: true },
  types: { State: State(metrics), Config: { mask: [1, "uint32"], policy: [2, "string", "optional"],
    oracle: [3, "uint32", "optional"], settings: [4, "string", "optional"], trace: [5, "bool", "optional"],
    ...Object.fromEntries(controls.map((k, i) => [k, [i + 6, "uint32", "optional"]])) } },
  config: "Config", state: "State",
  async init({ mask, policy = "independent", oracle = 0, settings, trace, ...inputs }, { seed }) {
    const { portfolioTrial } = await import("../../engine/modules/campaign-portfolio.js");
    return { model: portfolioTrial(seed, { mask, policy, oracle, ...JSON.parse(settings ?? "{}"), ...inputs, trace: Number(!!trace) }), trace };
  },
  step({ model }) { model.step(); },
  publicState({ model, trace }) {
    const state = model.read();
    return { ...Object.fromEntries(metrics.map(key => [key, state ? state[key] : 0])),
      ...(state && trace && { evidence: JSON.stringify(model.inspect()) }) };
  },
});
