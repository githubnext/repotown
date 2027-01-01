/* global CracktroSim */
import { State } from "./ownership-schema.js";
import { adoptionObservation } from "./adoption-trial.js";
import { options } from "../../engine/modules/adoption-treatment.js";

const metrics = ["cleanMerges", "implementationHours", "supervisionHours", "readyObligations",
  "requestedInspectionHours", "reviewInspectionHours", "reviewWaitingHours", "introducedDefects",
  "escapedDefects", "escapeProbability", "costPerCleanMergeUsd", "verdicts", "unfinishedDemand"];

CracktroSim.simulator({
  service: "repotown.study.v1.AgentAdoptionVerification", model: "fixed-step", dt: 1,
  capabilities: { deterministic: true },
  types: {
    Config: { mask: [1, "uint32"], reviewEffort: [2, "string", "optional"], verificationMinutes: [3, "uint32", "optional"],
      available: [4, "bool", "optional"], delegation: [5, "string", "optional"],
      ...Object.fromEntries(Object.keys(options).map((name, i) => [name, [6 + i, "string", "optional"]])),
      defectLineage: [6 + Object.keys(options).length, "bool", "optional"],
      verificationDemand: [7 + Object.keys(options).length, "bool", "optional"],
      laborAccounting: [8 + Object.keys(options).length, "bool", "optional"],
      testingMode: [9 + Object.keys(options).length, "string", "optional"],
      independentSpecifications: [10 + Object.keys(options).length, "bool", "optional"],
      noPreparation: [11 + Object.keys(options).length, "bool", "optional"],
      noInterruption: [12 + Object.keys(options).length, "bool", "optional"],
      agentHazard: [13 + Object.keys(options).length, "double", "optional"],
      specialist: [14 + Object.keys(options).length, "bool", "optional"],
      extraSession: [15 + Object.keys(options).length, "bool", "optional"],
      sessionTrace: [16 + Object.keys(options).length, "bool", "optional"],
      supervisionCapacity: [17 + Object.keys(options).length, "uint32", "optional"],
      structuralDetection: [18 + Object.keys(options).length, "bool", "optional"],
      compressedIntake: [19 + Object.keys(options).length, "bool", "optional"] },
    State: State(metrics),
  },
  config: "Config", state: "State",
  init(config, { seed }) {
    const evidence = adoptionObservation(seed, config);
    const values = Object.fromEntries(metrics.map(name => [name, evidence.values[name] ?? -1]));
    return { closed: false, state: { ...values, evidence: JSON.stringify(evidence) } };
  },
  step(trial) {
    if (trial.closed) throw new Error("Adoption has exactly one observation window");
    trial.closed = true;
  },
  publicState(trial) { return trial.state; },
});
