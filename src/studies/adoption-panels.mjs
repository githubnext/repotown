import { arms, validateDesign } from "../engine/adoption-treatment.js";
import { adoptionMorrisDesign } from "./adoption-morris.mjs";

export const protocols = {
  availability: "adoption-policy-availability/v1",
  controlled: "adoption-controlled-mechanisms/v1",
  organization: "adoption-organization/v1",
  targeting: "adoption-component-overlap/posthoc-v1",
};

// Declare the feasible edges before inspecting responses. Shared nodes are run once.
export const edges = {
  controlled: [
    ["implementation", "native", "implementation"],
    ["implementation", "defects", "both"],
    ["defects", "native", "defects"],
    ["defects", "implementation", "both"],
    ["specifications", "matched", "independent"],
    ["preparation", "native", "preparation"],
    ["interruption", "native", "interruption"],
  ],
  organization: [
    ["testing", "native", "natural"],
    ["schedule", "natural", "scheduled"],
    ["failure", "natural", "failure"],
    ["horizon", "native", "sustained"],
    ["arrivals", "drain", "sustained"],
    ["staffing", "native", "reallocated"],
    ["minutes", "native", "minutes"],
  ],
  targeting: [
    ["regions", "matched", "regions"],
    ["regions", "independent", "regions-independent"],
    ["specifications", "regions", "regions-independent"],
  ],
};

export function adoptionPanels(repoRoot) {
  const { points, replication: { seeds } } = adoptionMorrisDesign(repoRoot);
  const ai = { strategy: "ai-generated" };
  const diagnostic = {
    native: {},
    implementation: { implementation: "matched" },
    defects: { defects: "matched" },
    both: { implementation: "matched", defects: "matched" },
    natural: ai,
    scheduled: { ...ai, testingMode: "scheduled" },
    failure: { ...ai, testingMode: "failure" },
    matched: { ...ai, testingMode: "matched" },
    independent: { ...ai, testingMode: "matched", independentSpecifications: true },
    regions: { ...ai, testingMode: "matched-regions" },
    "regions-independent": { ...ai, testingMode: "matched-regions", independentSpecifications: true },
    preparation: { noPreparation: true },
    interruption: { noInterruption: true },
    sustained: { horizon: "seven-day-exploratory" },
    drain: { horizon: "seven-day-drain" },
    reallocated: { staffing: "reallocation" },
    minutes: { verificationMinutes: 30 },
  };
  const specs = {};
  function add(name, configs) {
    validateDesign(configs);
    specs[name] = { id: `adoption-g2-v1-${name}`, template: "agent-adoption-verification", seeds, arms: configs };
  }
  for (const [name, options] of Object.entries(diagnostic)) {
    add(name, Object.fromEntries([...arms].map((arm, mask) => [arm, {
      mask, defectLineage: true, verificationDemand: true, laborAccounting: true, testingMode: "natural", ...options,
    }])));
  }
  for (const { index, spec } of points) {
    add(`policy-${index}`, Object.fromEntries(Object.entries(spec.arms).map(([arm, config]) =>
      [arm, { ...config, testingMode: "natural" }])));
  }
  specs.transfer = { id: "adoption-g2-v1-transfer", template: "cross-model-convergence", measurementVersion: 1, seeds,
    arms: Object.fromEntries([..."ABCD"].map((arm, mask) => [arm, { mask }])) };
  // Recover the original A/B denominators, not a new version of the nine-contrast family.
  for (const arm of ["A", "B"]) for (const offset of [0, 40]) {
    const name = `anchor-${arm.toLowerCase()}-${offset}`;
    specs[name] = { id: `adoption-g2-v1-${name}`, template: "agent-adoption-verification",
      seeds: Array.from({ length: 40 }, (_, i) => 810001 + offset + i), arms: { [arm]: specs.native.arms[arm] } };
  }
  return { protocols, edges, specs };
}
