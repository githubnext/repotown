import { REVIEW_EFFORT, VERIFICATION_MINUTES } from "./playbooks/ai-trust.js";
import { whole } from "./playbooks/manifest.js";
import { spatialPolicy } from "./convergence-spatial.js";
import { canonical, oneOf } from "./util.js";

export const protocol = "agent-adoption-verification/v1";
export const horizonProtocol = "agent-adoption-verification/horizon-exploratory-v1";
export const mechanismProtocol = "agent-adoption-verification/mechanisms-v1";
export const calibrationProtocol = "agent-adoption-verification/calibration-v1";
export const testingModes = ["natural", "scheduled", "failure", "matched", "matched-regions", "change-targeted"];
export function observationProtocol(treatment) {
  if (treatment.agentHazard !== undefined || treatment.specialist || treatment.extraSession ||
      treatment.testingMode === "change-targeted") return calibrationProtocol;
  if (treatment.testingMode || treatment.drain) return mechanismProtocol;
  return treatment.panel === "matched" && treatment.horizonDays === 7 ? horizonProtocol : protocol;
}
export const arms = "ABCDEFGH";
// Move Wednesday's batch to Tuesday without redrawing task IDs, regions or owners.
export function compressIntake(days) {
  if (days.length !== 4) throw new Error("Expected four intake days");
  const [first, second, third, fourth] = days;
  return [first, second.concat(third), [], fourth];
}
export const delegationPolicies = ["manual", "delegator", "supervisor", "parallel-delegation", "hybrid"];
export const options = {
  panel: ["matched", "endogenous", "review-ready"],
  movement: ["remote", "legacy"],
  staffing: ["review-only", "existing", "shared", "reallocation", "cross-trained"],
  implementation: ["native", "matched"], defects: ["native", "matched"],
  strategy: ["traditional-ci", "ai-generated"],
  policy: ["guarded", "open"],
  horizon: ["four-day", "seven-day-exploratory", "seven-day-drain"],
};

export function resolveTreatment(config) {
  const { mask, verificationMinutes = 15 } = config;
  whole(mask, 0, 7, "adoption mask");
  whole(verificationMinutes, VERIFICATION_MINUTES.minimum, VERIFICATION_MINUTES.maximum, "verificationMinutes");
  const assisted = Boolean(mask & 1);
  const reviewers = mask & 4 ? 4 : 2;
  const reviewEffort = config.reviewEffort ?? (mask & 2 ? "fixed" : "baseline");
  oneOf(reviewEffort, REVIEW_EFFORT.choices, "reviewEffort");
  const factors = {};
  for (const [key, choices] of Object.entries(options)) {
    factors[key] = config[key] ?? choices[0];
    oneOf(factors[key], choices, key);
  }
  const { panel, movement, staffing, strategy, policy, implementation, defects, horizon } = factors;
  const available = config.available ?? assisted;
  const delegation = config.delegation ?? (assisted ? "delegator" : "manual");
  oneOf(delegation, delegationPolicies, "delegation");
  if (typeof available !== "boolean" || !available && delegation !== "manual")
    throw new Error("Delegation requires agent availability");
  if (panel === "review-ready" && (assisted || available || staffing !== "review-only" || strategy !== "traditional-ci" ||
      policy !== "guarded" || implementation !== "native" || defects !== "native"))
    throw new Error("Review-ready replay supports only A/C/E/G without upstream interventions");
  if (horizon !== "four-day" && panel !== "matched")
    throw new Error("Exploratory horizon supports only matched intake");
  const { testingMode, agentHazard } = config;
  if (config.supervisionCapacity !== undefined) {
    whole(config.supervisionCapacity, 1, 32, "supervisionCapacity");
    if (!config.sessionTrace || !available || delegation === "manual")
      throw new Error("supervisionCapacity requires an assisted session trace");
  }
  if (config.compressedIntake !== undefined && (typeof config.compressedIntake !== "boolean" ||
      panel !== "matched" || horizon !== "four-day" || testingMode !== "natural"))
    throw new Error("compressedIntake requires four-day matched natural intake");
  if (agentHazard !== undefined && (panel !== "matched" || defects !== "native" ||
      !Number.isFinite(agentHazard) || agentHazard < 0.5 || agentHazard > 2.5))
    throw new Error("agentHazard requires matched intake, native defects and a ratio in [0.5, 2.5]");
  if (testingMode !== undefined) {
    oneOf(testingMode, testingModes, "testingMode");
    if (panel !== "matched" || strategy !== "ai-generated" && testingMode !== "natural")
      throw new Error("Testing interventions require matched intake and AI generation");
  }
  const controls = {
    independentSpecifications: ["matched", "matched-regions", "change-targeted"],
    structuralDetection: ["change-targeted"],
    sessionTrace: ["natural"],
    noPreparation: ["natural"], noInterruption: ["natural"], specialist: ["natural"], extraSession: ["natural"],
  };
  for (const [key, modes] of Object.entries(controls)) {
    if (config[key] !== undefined && (typeof config[key] !== "boolean" ||
        !modes.includes(testingMode)))
      throw new Error(`Invalid mechanism control: ${key}`);
  }
  return {
    ...(config.compressedIntake && { compressedIntake: true }),
    ...(agentHazard !== undefined && { agentHazard }),
    ...(config.specialist && { specialist: true }),
    ...(config.extraSession && { extraSession: true }),
    ...(config.sessionTrace && { sessionTrace: true }),
    ...(config.supervisionCapacity && { supervisionCapacity: config.supervisionCapacity }),
    ...(config.structuralDetection && { structuralDetection: true }),
    ...(config.independentSpecifications && { independentSpecifications: true }),
    ...(config.noPreparation && { noPreparation: true }),
    ...(config.noInterruption && { noInterruption: true }),
    ...(testingMode && { testingMode }), ...(horizon === "seven-day-drain" && { drain: true }),
    arm: arms[mask], panel, available, policy, delegation, adopters: available && delegation !== "manual" ? 4 : 0,
    developerModel: true, interactionStrategy: delegation, implementation, defects,
    reviewEffort, minutes: verificationMinutes, reviewers, staffing, strategy, runnerSlots: 2,
    workTransition: spatialPolicy(movement), horizonDays: panel === "review-ready" ? 7 : horizon === "four-day" ? 4 : 7,
  };
}

// Full blocks can change common controls, but never silently relabel a cell.
export function validateDesign(configs) {
  const cells = Object.entries(configs).map(([name, config]) => {
    const cell = resolveTreatment(config);
    if (cell.arm !== name) throw new Error("Adoption arm does not match mask");
    return cell;
  });
  if (!cells.length || cells.some(c => c.panel !== cells[0].panel)) throw new Error("Mixed adoption panels");
  const expected = cells[0].panel === "review-ready" ? "ACEG" : arms;
  if (cells.length === 1) return;
  if (cells.map(c => c.arm).sort().join("") !== expected) throw new Error(`Expected a single arm or complete ${expected} block`);
  const common = ({ arm, reviewers, reviewEffort, delegation, adopters, available, interactionStrategy, ...controls }) =>
    canonical(controls);
  for (const c of cells) {
    const paired = cells.find(other => "ACEG".includes(other.arm) === "ACEG".includes(c.arm));
    const pricing = cells.find(other => "ABEF".includes(other.arm) === "ABEF".includes(c.arm));
    if (common(c) !== common(cells[0]) || paired.available !== c.available || paired.delegation !== c.delegation ||
        pricing.reviewEffort !== c.reviewEffort || "ACEG".includes(c.arm) && c.available ||
        "BDFH".includes(c.arm) && !c.adopters)
      throw new Error("Unmatched adoption controls or inactive delegation");
  }
  const policies = cells.filter(c => c.arm === "A" || c.arm === "C").map(c => c.reviewEffort);
  if (policies[0] === policies[1] || policies.some(p => ["legacy", "verification"].includes(p)) ||
      cells[0].panel === "review-ready" && policies.includes("fixed") && policies.includes("risk-based"))
    throw new Error("Inactive review effort contrast");
}
