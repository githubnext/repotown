import { fingerprint, reviewPanel, verifyReviewInputs } from "../../engine/modules/convergence-workload.js";
import { nativeRun } from "../../engine/modules/convergence-review.js";
import { whole } from "../../engine/modules/playbooks/manifest.js";
import { observationProtocol, resolveTreatment } from "../../engine/modules/adoption-treatment.js";
import { availableSeconds, HOUR, WORK_START, DAY } from "../../engine/modules/playbooks/calendar.js";
import { exerciseAdoption, reinspectionHours, reviewExposure } from "../../engine/modules/adoption-exposure.js";
import { run } from "./convergence-verification.js";
import { prepareWorkload } from "./adoption-workload.js";
import { prepareStaffing } from "./adoption-staffing.js";
import { adoptionQuality } from "./adoption-quality.js";
import { adoptionEconomics } from "./adoption-economics.js";
import { adoptionLabor } from "./adoption-labor.js";
import { prepareTesting } from "./adoption-testing.js";

const sum = (rows, read) => rows.reduce((total, row) => total + read(row), 0);
const ratio = (n, d) => d > 0 ? n / d : null;

function prepare(seed, scenario, treatment, diagnostics = {}) {
  const workload = prepareWorkload(seed, scenario, treatment);
  const staffing = prepareStaffing(scenario, treatment);
  const testing = treatment.testingMode && prepareTesting(seed, scenario, treatment, workload.demand);
  if (!treatment.available) scenario.game.simulation.aiTrust.domains = [];
  const population = structuredClone(scenario.game.simulation.developers);
  return {
    ...workload,
    advance(town, world, day) {
      if (!day && testing) testing.attach(world);
      workload.advance(town, world, day);
    },
    finish(world, inputs, observation, service) {
      const { movement, revisions, effective } = observation;
      const { attempts, organization } = service;
      const { humanAccounting, reviewLedger } = world.playbooks.snapshot();
      const { config, now } = world.playbooks.save();
      const staff = staffing(world);
      const supervisors = world.playbooks.organization().actors.filter(a => effective.authors.includes(a.id));
      const values = {
        ...observation.values, ...movement.outcomes, ...workload.observe(world), ...staff.values,
        ...reviewExposure(attempts, organization, observation.values.readyObligations),
        implementationDemandPerClaim: ratio(sum(workload.receipts.claims, a => a.base) / 3600, workload.receipts.claims.length),
        specificationHours: humanAccounting.byActivity.specification / 3600,
        outputComprehensionHours: service.comprehensionSeconds / 3600,
        unattendedSessionHours: sum(supervisors, a => a.supervision.unattendedSessionHours),
        overloadHours: sum(supervisors, a => a.supervision.overloadSeconds) / 3600,
        submissionsPerDay: observation.values.submissions / treatment.horizonDays,
        revisionsPerSubmission: ratio(revisions.length, observation.values.submissions),
        lostAuthorCapacityHours: 4 * (availableSeconds(WORK_START + DAY * treatment.horizonDays, null) -
          availableSeconds(WORK_START, null)) / HOUR - observation.values.scheduledAuthorHours,
        reinspectionHours: reinspectionHours(attempts),
        cleanUpperBound: observation.values.cleanMerges + observation.values.unfinishedDemand,
      };
      const quality = diagnostics.defectLineage
        ? adoptionQuality(world, values, service, { includeLineage: true, includeProduction: Boolean(testing),
          taskReceipts: workload.receipts })
        : adoptionQuality(world, values, service);
      const economics = adoptionEconomics(world, values, service);
      const agentRequests = reviewLedger.requests.filter(r => r.author === "copilot").map(r => r.key);
      const assumptions = { requiredReviewers: config.requiredReviewers, additionalReview: config.aiTrust.additionalReview,
        testing: config.testing, repair: config.repair, runnerSlots: config.runnerSlots };
      return {
        inputs, population, demand: workload.demand, tasks: workload.receipts, revisions, staff, quality, economics,
        effective: { ...effective, movement: movement.policy, agentDomains: config.aiTrust.domains, assumptions },
        attempts, organization, agentRequests,
        ...((treatment.noPreparation || treatment.noInterruption) && { reviewBypasses: service.exposure }),
        ...(testing && { testingFunnel: testing.observe(world) }),
        ...(service.verificationDemand && { verificationDemand: testing ? {
          ...service.verificationDemand, ...workload.queueObservation(reviewLedger, service.intervals),
        } : service.verificationDemand }),
        ...(diagnostics.laborAccounting && { labor: adoptionLabor(humanAccounting, service, values, now) }),
        values: { ...values, ...quality.values, ...economics.values },
      };
    },
  };
}

function readyTrial(seed, treatment, verificationDemand) {
  const panel = reviewPanel(seed, "D");
  const reviewerIds = ["eli", "fay", "gus", "hal"].slice(0, treatment.reviewers);
  const simulation = { workTransition: treatment.workTransition,
    aiTrust: { reviewEffort: treatment.reviewEffort, verificationMinutes: treatment.minutes } };
  const { reviewLedger, service, world, requests } = nativeRun(panel, false, { quotation: true, verificationDemand },
    { reviewers: reviewerIds, simulation });
  const { attempts, organization } = service;
  const { config } = world.playbooks.save();
  const demand = panel.rows.map(row => {
    const r = requests.get(row.id);
    return { ...row, author: r.author, repository: r.repo, revision: r.head,
      arrival: r.requestedAt / 3600, eligible: r.lifecycle.revisionReadyAt / 3600 };
  });
  verifyReviewInputs(panel.rows, demand);
  const { reviewEffort, verificationMinutes } = config.aiTrust;
  return {
    inputs: { demand, calendar: panel.calendar, cutoff: panel.cutoff }, population: config.developers, demand,
    effective: { movement: config.workTransition, reviewerIds, reviewEffort, verificationMinutes },
    attempts, organization, agentRequests: [],
    ...(service.verificationDemand && { verificationDemand: service.verificationDemand }),
    values: { ...reviewExposure(attempts, organization, demand.length), readyObligations: demand.length,
      reviewWaitingHours: sum(reviewLedger.requests, r => r.waitingSeconds) / 3600,
      pendingReviews: reviewLedger.requests.filter(r => r.firstReviewAt == null).length },
  };
}

export function adoptionObservation(seed, config) {
  whole(seed, 0, 0xffffffff, "seed");
  for (const name of ["defectLineage", "verificationDemand", "laborAccounting"]) {
    if (config?.[name] !== undefined && typeof config[name] !== "boolean")
      throw new Error(`${name} must be a boolean`);
  }
  const resolved = resolveTreatment(config);
  const includeDefectLineage = config?.defectLineage === true;
  const verificationDemand = config?.verificationDemand === true;
  const laborAccounting = config?.laborAccounting === true;
  if (includeDefectLineage && resolved.panel === "review-ready") {
    throw new Error("Defect lineage is available only for native adoption trials");
  }
  if (laborAccounting && resolved.panel === "review-ready") {
    throw new Error("Labor accounting is available only for native adoption trials");
  }
  const row = resolved.panel === "review-ready" ? readyTrial(seed, resolved, verificationDemand) :
    run(seed, resolved, { quotation: true, verificationDemand,
      ...(resolved.noPreparation && { noPreparation: true }),
      ...(resolved.noInterruption && { noInterruption: true }) }, resolved.workTransition,
      includeDefectLineage || laborAccounting
        ? (s, scenario, treatment) => prepare(s, scenario, treatment, { defectLineage: includeDefectLineage, laborAccounting })
        : prepare);
  return { protocol: observationProtocol(resolved),
    seed, arm: resolved.arm, requested: config, resolved, exercised: exerciseAdoption(row),
    workloadDigest: fingerprint(row.demand), populationDigest: fingerprint(row.population), ...row };
}
