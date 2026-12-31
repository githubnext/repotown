import { authors } from "./ai-trust-town.js";
import { availableSeconds, WORK_START } from "../../engine/modules/playbooks/calendar.js";
import { secondsToHours } from "../../engine/modules/playbooks/study-observations.js";

const policies = ["existing", "review-only", "shared", "reallocation", "cross-trained"];
const sameRoster = (ids, expected) => ids.length === expected.length && expected.every(id => ids.includes(id));

export function prepareStaffing({ game, playbooks }, { reviewers, staffing = "review-only" }) {
  const { developers } = game.simulation;
  const review = playbooks.find(p => p.manifest === "town.review");
  const repair = playbooks.find(p => p.manifest === "town.repair");
  const peers = review.developers;
  const extra = peers.slice(2);
  if (!policies.includes(staffing) || ![2, 4].includes(reviewers) ||
      peers.length !== reviewers || !sameRoster(Object.keys(developers), [...authors, ...peers]))
    throw new Error("Invalid adoption staffing treatment");

  const reviewOnlyIds = staffing === "review-only" || staffing === "reallocation" ? extra : [];
  for (const id of reviewOnlyIds) developers[id].testingParticipation = false;
  repair.developers = staffing === "shared" ? peers : peers.slice(0, 2);
  if (staffing === "cross-trained") review.developers = [...peers, ...authors];
  if (staffing === "reallocation" && extra.length) {
    // Transfer four hours from each implementer to two full-time reviewers.
    for (const id of authors) developers[id].calendar = {
      shifts: Array.from({ length: 5 }, (_, day) => ({ day, start: 540, end: 780 })),
    };
  }

  return function observe(world) {
    const { books, config, humanAccounting, reviewLedger, testing, now } = world.playbooks.save();
    const assigned = manifest => books.find(b => b.enabled && b.manifest.id === manifest)?.developers.map(d => d.id) ?? [];
    const reviewerIds = assigned("town.review"), repairerIds = assigned("town.repair");
    const testingIds = Object.keys(config.developers).filter(id => config.developers[id].testingParticipation !== false);
    if (!sameRoster(reviewerIds, review.developers) || !sameRoster(repairerIds, repair.developers) ||
        !sameRoster(testingIds, [...authors, ...peers].filter(id => !reviewOnlyIds.includes(id))))
      throw new Error("Unmatched adoption staffing assignments");
    const { actors, totals } = humanAccounting;
    const { events, archived } = reviewLedger;
    const decisions = testing.decisionsLog;
    if (archived?.events || decisions.length !== Object.values(testing.decisionCounts).reduce((n, x) => n + x, 0))
      throw new Error("Incomplete adoption staffing evidence");
    const sessions = testing.evaluatedReviewSessions.map(row => JSON.parse(row)[3]);
    if (decisions.some(d => !testingIds.includes(d.actor)) || sessions.some(id => !testingIds.includes(id)) ||
        reviewOnlyIds.some(id => actors[id].byActivity.repair || actors[id].byActivity.testing))
      throw new Error("Unexpected review-only responsibility");
    const scheduledHoursByActor = Object.fromEntries(Object.entries(actors).map(([id, a]) => [id, secondsToHours(a.scheduledSeconds)]));
    if (staffing === "reallocation" && totals.scheduledSeconds !== (authors.length + 2) *
        (availableSeconds(now) - availableSeconds(WORK_START)))
      throw new Error("Reallocation changed total scheduled labor");
    for (const { pull, reviewer, revision } of events) {
      const work = world.model.byId.get(pull)?.work;
      if (!reviewerIds.includes(reviewer) || !(work?.authorId || work?.sponsor) ||
          reviewer === work.authorId || reviewer === work.sponsor ||
          testing.repairs.some(r => r.targetId === pull && r.resultingRevision === revision && r.actorId === reviewer))
        throw new Error("Missing or non-independent review evidence");
    }
    const hours = (ids, activity) => secondsToHours(ids.reduce((n, id) => n + actors[id].byActivity[activity], 0));
    const extraDecisions = decisions.filter(d => extra.includes(d.actor));
    return {
      staffing, reviewerIds, repairerIds, reviewOnlyIds, testingIds, scheduledHoursByActor,
      values: {
        extraPeerReviewEvents: events.filter(e => extra.includes(e.reviewer)).length,
        extraPeerInspectionHours: hours(extra, "inspection"),
        extraPeerRepairHours: hours(extra, "repair"),
        extraPeerTestingDecisions: extraDecisions.length,
        extraPeerAutomationDecisions: extraDecisions.filter(d =>
          ["invest-in-automation", "add-regression-protection"].includes(d.decision)).length,
        extraPeerTestingSessions: sessions.filter(id => extra.includes(id)).length,
        authorReviewEvents: events.filter(e => authors.includes(e.reviewer)).length,
        authorInspectionHours: hours(authors, "inspection"),
      },
    };
  };
}
