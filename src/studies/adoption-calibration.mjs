import { arms, validateDesign } from "../engine/adoption-treatment.js";

export const hazards = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5];
export const minutes = [15, 30];
export const development = [830001, 830002, 830003, 830004];
export const holdout = [830101, 830102, 830103, 830104];

export function calibrationPanels() {
  const specs = {};
  function add(name, options, seeds = development, block = arms) {
    const configs = Object.fromEntries([...block].map(arm => [arm, {
      mask: arms.indexOf(arm), defectLineage: true, verificationDemand: true, laborAccounting: true,
      testingMode: "natural", ...options,
    }]));
    validateDesign(configs);
    specs[name] = { id: `adoption-g3-v1-${name}`, template: "agent-adoption-verification", seeds, arms: configs };
  }
  for (const verificationMinutes of minutes) for (const agentHazard of hazards) {
    const point = `${agentHazard * 100}-${verificationMinutes}`;
    const settings = { agentHazard, verificationMinutes };
    add(`grid-${point}`, settings, [...development, ...holdout]);
    add(`capacity-${point}`, { ...settings, extraSession: true }, holdout, "B");
  }
  add("native", {});
  add("specialist", { specialist: true });
  add("shared", { staffing: "shared" });
  add("cross-trained", { staffing: "cross-trained" });
  add("light", { staffing: "cross-trained", horizon: "seven-day-exploratory" });
  add("drain", { horizon: "seven-day-drain" });
  add("sustained", { horizon: "seven-day-exploratory" });
  add("implementation", { implementation: "matched" });
  for (const testingMode of ["natural", "scheduled", "failure", "change-targeted"])
    add(`testing-${testingMode}`, { strategy: "ai-generated", testingMode });
  specs.transfer = { id: "adoption-g3-v1-transfer", template: "cross-model-convergence", measurementVersion: 1,
    seeds: holdout, arms: Object.fromEntries([..."ABCD"].map((arm, mask) => [arm, { mask }])) };
  return { protocol: "adoption-calibration/v1", development, holdout, hazards, minutes, specs };
}
