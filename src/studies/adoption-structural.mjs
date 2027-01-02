import { validateDesign } from "../engine/adoption-treatment.js";
import { calibrationPanels, holdout } from "./adoption-calibration.mjs";
import { controls } from "./structural-concurrency.mjs";

export const queues = ["native", "specialist", "shared", "cross-trained", "light", "drain", "sustained", "implementation"];
export const challengeSeeds = [831201, 831202, 831203, 831204, 831205, 831206, 831207, 831208];

export function structuralPanels() {
  const { specs: control } = calibrationPanels();
  const specs = {};
  function add(name, source, change = {}, seeds = source.seeds, block = Object.keys(source.arms)) {
    const arms = Object.fromEntries(block.map(a => [a, { ...source.arms[a], ...change }]));
    if (source.template === "agent-adoption-verification") validateDesign(arms);
    specs[name] = { ...source, id: `adoption-g3b-${name}`, seeds, arms };
  }
  for (const name of queues) add(name, control[name]);
  for (const [name, source] of Object.entries(control)) {
    if (!name.startsWith("grid-")) continue;
    add(name, source, {}, holdout);
    add(name.replace("grid-", "pressure-"), source, { compressedIntake: true }, holdout);
  }
  const targeted = control["testing-change-targeted"];
  add("targeted", targeted, { structuralDetection: true });
  add("independent", targeted, { structuralDetection: true, independentSpecifications: true });
  for (const [name, settings] of Object.entries(controls)) add(name, control.native, settings, control.native.seeds, ["B"]);
  add("transfer", control.transfer);
  add("challenge-regular", control["grid-100-15"], {}, challengeSeeds);
  add("challenge-compressed", control["grid-100-15"], { compressedIntake: true }, challengeSeeds);
  return { protocol: "adoption-structural/v2", specs };
}
