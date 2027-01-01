import { HUMAN_ACTIVITIES, humanConservationTolerance } from "../../engine/modules/playbooks/human-accounting.js";
import { HOUR } from "../../engine/modules/playbooks/calendar.js";

// Activity buckets are occupied human capacity, not elapsed task time or disjoint phases.
export function adoptionLabor(human, service, values, cutoffSeconds) {
  if (!human || typeof human.byActivity !== "object" || human.byActivity == null ||
      typeof human.partialHistory !== "boolean" ||
      ![human.since, cutoffSeconds, human.scheduledSeconds, human.occupiedSeconds,
        human.blockedSeconds, human.idleSeconds, service.comprehensionSeconds, values.agentHours,
        values.reviewWaitingHours].every(n => Number.isFinite(n) && n >= 0) || cutoffSeconds < human.since) {
    throw new Error("Incomplete adoption labor accounting");
  }
  const activities = HUMAN_ACTIVITIES.filter(name => name !== "coordination" || human.transitions);
  if (activities.some(name => !Number.isFinite(human.byActivity[name]) || human.byActivity[name] < 0))
    throw new Error("Incomplete adoption labor activities");
  const seconds = activities.reduce((total, name) => total + human.byActivity[name], 0);
  const tolerance = humanConservationTolerance(human.scheduledSeconds);
  if (Math.abs(seconds - human.occupiedSeconds) > tolerance ||
      Math.abs(human.scheduledSeconds - human.occupiedSeconds - human.blockedSeconds - human.idleSeconds) > tolerance ||
      service.comprehensionSeconds - human.byActivity.supervision > tolerance)
    throw new Error("Unreconciled adoption labor accounting");

  const humanHoursByActivity = Object.fromEntries(activities.map(name => [name, human.byActivity[name] / HOUR]));
  return {
    protocol: "repotown.adoption-labor/v1",
    window: { sinceSeconds: human.since, cutoffSeconds, partialHistory: human.partialHistory },
    humanCapacityHours: {
      scheduled: human.scheduledSeconds / HOUR, occupied: human.occupiedSeconds / HOUR,
      blocked: human.blockedSeconds / HOUR, idle: human.idleSeconds / HOUR,
      byActivity: humanHoursByActivity,
    },
    components: {
      taskUnderstanding: { hours: null, status: "unobserved" },
      specification: { hours: humanHoursByActivity.specification, status: "activity-bucket" },
      implementation: { hours: humanHoursByActivity.implementation, status: "activity-bucket" },
      delegation: { hours: humanHoursByActivity.delegation, status: "activity-bucket" },
      supervision: { hours: humanHoursByActivity.supervision, status: "activity-bucket" },
      outputComprehension: { hours: service.comprehensionSeconds / HOUR, status: "observed-subset",
        overlaps: "supervision" },
      integration: { hours: null, status: "unobserved" },
      testing: { hours: humanHoursByActivity.testing, status: "activity-bucket" },
      review: { hours: humanHoursByActivity["review-preparation"] + humanHoursByActivity.inspection,
        status: "activity-buckets", includes: ["review-preparation", "inspection"] },
      repair: { hours: humanHoursByActivity.repair, status: "activity-bucket" },
      rework: { hours: null, status: "unobserved" },
      remediation: { hours: null, status: "unobserved" },
    },
    otherClocks: {
      authorSelectedAgentCodingPhaseSessionHours: values.agentHours,
      reviewWaitingRequestHours: values.reviewWaitingHours,
    },
    interpretation: {
      human: "Activity buckets partition occupied scheduled human capacity, including nonproductive occupied time.",
      boundaries: "Specification also includes actions such as commitPush; implementation is a catch-all. Inspection can include security review. Repair is not exclusively incident remediation or all rework.",
      overlap: "Output comprehension is a subset of supervision; the other component views overlap activity buckets and must not be added to them.",
      clocks: "The author agent counter sums selected active jobs in coding phases, excluding CI and unattended sessions; it can include travel, coordination and cognitive delay, so it is not productive agent time. Review waiting is summed request time. Neither is human labor or necessarily wall-clock time.",
      missing: "No aggregate receipts separately identify task understanding, integration, total rework, or incident remediation labor. Absence of a receipt is not evidence of zero labor.",
    },
  };
}
