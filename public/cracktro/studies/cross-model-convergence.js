/* global CracktroSim */
import { State } from "./ownership-schema.js";
import { verificationTrial } from "./convergence-verification.js";
import { fixedReviewTrial } from "../../engine/modules/convergence-review.js";
import { economicPanel } from "../../engine/modules/convergence-economics.js";

const metrics = ["nativeCompleted", "twinCompleted", "portfolioCompleted", "completionSpread",
  "requestedHours", "eligibleHours", "nativeUnfinishedHours", "twinUnfinishedHours", "portfolioUnfinishedHours",
  "authorIdleHours", "competingAssignmentHours", "cleanMerges", "escapedDefects"];

CracktroSim.simulator({
  service: "repotown.study.v1.CrossModelConvergence", model: "fixed-step", dt: 1,
  capabilities: { deterministic: true },
  types: { Config: { mask: [1, "uint32"] }, State: State(metrics) },
  config: "Config", state: "State",
  init({ mask }, { seed }) {
    const arm = "ABCD"[mask];
    const fixed = fixedReviewTrial(seed, arm);
    const endogenous = { mode: "endogenous", ...verificationTrial(seed, arm) };
    const { native, twin, portfolio } = fixed.models;
    const { authorIdleHours, competingAssignmentHours, cleanMerges, escapedDefects } = endogenous.values;
    return { closed: false, state: {
      nativeCompleted: native.values.completed, twinCompleted: twin.values.completed,
      portfolioCompleted: portfolio.values.completed, completionSpread: fixed.alignment.demand.spread,
      requestedHours: native.values.requestedHours, eligibleHours: native.values.eligibleHours,
      nativeUnfinishedHours: native.values.unfinishedHours, twinUnfinishedHours: twin.values.unfinishedHours,
      portfolioUnfinishedHours: portfolio.values.unfinishedHours,
      authorIdleHours, competingAssignmentHours, cleanMerges, escapedDefects,
      evidence: JSON.stringify({ arm, seed, fixed, endogenous, ...arm === "A" && { economics: economicPanel(seed) } }),
    } };
  },
  step(trial) {
    if (trial.closed) throw new Error("Convergence has exactly one paired observation window");
    trial.closed = true;
  },
  publicState(trial) { return trial.state; },
});
