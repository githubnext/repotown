import { reviewerOccupation } from "./playbooks/reviewer-occupation.js";
import { reviewerLifecycle } from "./playbooks/reviewer-lifecycle.js";
import { measureVerificationDemand } from "./playbooks/review-demand.js";

// Study-local observers share the board's interval boundaries. Neither
// observations nor the counterfactual switches are saved in the town.
export function observeReviewerService(world, reviewers, membership, options = {}) {
  const occupation = reviewerOccupation(reviewers, membership);
  const lifecycle = reviewerLifecycle();
  const exposure = {};
  let comprehensionSeconds = 0;
  const { verificationDemand, ...studyOptions } = options;
  world.playbooks.observeReviewerStudy({
    ...studyOptions, service: occupation.service,
    human(row) {
      if (row.steeringPhase === "verify") comprehensionSeconds += row.elapsedSeconds;
      occupation.human(row);
    },
    ...(options.quotation && { quotations: new WeakMap() }),
    reviewStage: lifecycle.reviewStage, reviewWork: lifecycle.reviewWork, reviewCancelled: lifecycle.reviewCancelled,
    exposure(key) { exposure[key] = (exposure[key] ?? 0) + 1; },
  });
  return (human, ledger) => {
    const attempts = lifecycle.finish(ledger);
    return {
      ...occupation.finish(human, ledger), attempts, exposure,
      ...(options.quotation && { comprehensionSeconds }),
      ...(verificationDemand && { verificationDemand: measureVerificationDemand(ledger, attempts) }),
    };
  };
}

export const attentionProbes = {
  noInterruption: { noInterruption: true },
  noCognitive: { noCognitive: true },
  both: { noCognitive: true, noInterruption: true },
  noContext: { noContext: true },
};

export function reviewTreatments(panel) {
  const run = (options, input = panel) => ({ options, input });
  const split = { ...panel, calendar: { shifts: [
    { day: 0, start: 540, end: 720 }, { day: 0, start: 780, end: 960 },
  ] } };
  const size = complexity => ({ ...panel, rows: panel.rows.map(row =>
    ({ ...row, complexity, verificationHours: complexity })) });
  return {
    noPreparation: run({ noPreparation: true }),
    noTransit: run({ transit: "zero" }),
    remote: run({ transit: "remote" }),
    coordination: run({ transit: "coordination" }),
    noCognitive: run({ noCognitive: true }),
    split: run({}, split),
    splitNoTransit: run({ transit: "zero" }, split),
    small: run({}, size(1)),
    large: run({}, size(2)),
    smallNoPreparation: run({ noPreparation: true }, size(1)),
    largeNoPreparation: run({ noPreparation: true }, size(2)),
  };
}
