/* global CracktroSim */
import { State } from "./ownership-schema.js";
import { adoptionTrial, verificationTrial } from "./convergence-verification.js";
import { fixedReviewTrial, spatialTrial } from "../../engine/modules/convergence-review.js";
import { activityTrial } from "../../engine/modules/convergence-activity.js";
import { economicPanel } from "../../engine/modules/convergence-economics.js";

const metrics = ["nativeCompleted", "twinCompleted", "portfolioCompleted", "completionSpread",
  "requestedHours", "eligibleHours", "nativeUnfinishedHours", "twinUnfinishedHours", "portfolioUnfinishedHours",
  "authorIdleHours", "competingAssignmentHours", "cleanMerges", "escapedDefects"];

CracktroSim.simulator({
  service: "repotown.study.v1.CrossModelConvergence", model: "fixed-step", dt: 1,
  capabilities: { deterministic: true },
  types: { Config: { mask: [1, "uint32"], measurementVersion: [2, "uint32", "optional"] },
    State: { ...State(metrics), measurementVersion: [101, "uint32", "optional"] } },
  config: "Config", state: "State",
  init({ mask, measurementVersion = 1 }, { seed }) {
    if (![1, 2].includes(measurementVersion)) throw new Error("Unknown convergence protocol");
    const arm = "ABCD"[mask];
    const fixed = fixedReviewTrial(seed, arm, measurementVersion);
    const endogenous = { mode: "endogenous", ...verificationTrial(seed, arm) };
    const extensions = measurementVersion === 2 ? {
      spatial: spatialTrial(seed, arm), adoption: adoptionTrial(seed, arm, endogenous),
      ...(arm === "A" && { activity: activityTrial(seed), economics: economicPanel(seed) }),
    } : {};
    const { native, twin, portfolio } = fixed.models;
    const { authorIdleHours, competingAssignmentHours, cleanMerges, escapedDefects } = endogenous.values;
    return { closed: false, state: {
      nativeCompleted: native.values.completed, twinCompleted: twin.values.completed,
      portfolioCompleted: portfolio.values.completed, completionSpread: fixed.alignment.demand.spread,
      requestedHours: native.values.requestedHours, eligibleHours: native.values.eligibleHours,
      nativeUnfinishedHours: native.values.unfinishedHours, twinUnfinishedHours: twin.values.unfinishedHours,
      portfolioUnfinishedHours: portfolio.values.unfinishedHours,
      authorIdleHours, competingAssignmentHours, cleanMerges, escapedDefects,
      ...(measurementVersion === 2 && { measurementVersion }),
      evidence: JSON.stringify({ arm, seed, fixed, endogenous, ...extensions }),
    } };
  },
  step(trial) {
    if (trial.closed) throw new Error("Convergence has exactly one paired observation window");
    trial.closed = true;
  },
  publicState(trial) { return trial.state; },
});
