/* global CracktroSim */
// Illustrative enterprise; the ownership engine closes one fiscal month per step.
import { Config, Installation, State, metrics } from "./ownership-schema.js";

const controls = ["recurrence", "transfer", "quality", "turnover", "misleading", "evolution", "trust", "human",
  "memory", "improvement", "specialists", "automate", "validation", "documentAfter", "automateAfter", "refresh",
  "trainAfter", "competing", "retireAfter", "halfLife", "diversity", "feedback", "interference", "compatibility",
  "restructure", "exponent", "canary"];
const observations = [...metrics, "investigations", "investigationHours", "duplicateHours", "lessons", "retained",
  "applications", "validatedApplications", "transfers", "incorrect", "expertQueue", "concentration", "survival",
  "reuseRate", "subsequentDiagnosis", "firstDiagnosis", "investment", "workerVersions", "knowledgeDowntime", "duplicates",
  "firstEncounters", "novel", "exact", "related", "variants", "departed", "creation", "upkeep", "retrieval", "consultation",
  "training", "improvementHours", "incorrectHours", "peakQueue", "discovered", "rejected", "revoked", "prevented", "escalations",
  "recognition", "diagnosis", "implementation", "validation", "rollout", "prevention", "transferRate", "costPerLesson",
  "applicationsPerLesson", "duplicateRatio", "expertSaturation", "halfLife", "exponent"];
CracktroSim.simulator({
  service: "repotown.study.v1.LearningDividend", model: "fixed-step", dt: 1,
  capabilities: { deterministic: true },
  types: {
    Installation, State: State(observations, 200),
    Config: { ...Config, policy: [101, "string"], intervention: [102, "string", "optional"], month: [103, "uint32", "optional"],
      ...Object.fromEntries(controls.map((k, i) => [k, [104 + i, k === "halfLife" ? "int32" : "uint32", "optional"]])),
      curve: [140, "string", "optional"], evidenceMonth: [141, "uint32", "optional"], ownershipCanary: [142, "uint32", "optional"] },
  },
  config: "Config", state: "State",
  async init({ policy, trace, intervention, month, evidenceMonth, ownershipCanary, ...config }, { seed }) {
    const { centralization } = await import("../../engine/modules/centralization.js");
    const learning = { policy, trace: trace ? 1 : 0 };
    for (const key of [...controls, "curve"]) if (Object.hasOwn(config, key)) {
      learning[key] = config[key];
      delete config[key];
    }
    if (ownershipCanary !== undefined) config.canary = ownershipCanary;
    const model = centralization(seed, { ...config, learning });
    return { model, trace, intervention, month, evidenceMonth };
  },
  step({ model, intervention, month }) {
    if (intervention && (model.read()?.month ?? 0) + 1 === month) model.intervene(intervention);
    model.step();
  },
  publicState({ model, trace, evidenceMonth }) {
    const state = model.read() ?? Object.fromEntries(observations.map(k => [k, 0]));
    return { ...state, ...(trace && (!evidenceMonth || state.month === evidenceMonth) &&
      { evidence: JSON.stringify(model.inspect().knowledge) }) };
  },
});
