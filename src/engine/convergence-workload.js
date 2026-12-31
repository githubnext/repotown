import { availableSeconds, HOUR, WEEK } from "./playbooks/calendar.js";
import { draw, freeze, whole } from "./playbooks/manifest.js";
import { canonical, fail, hash } from "./util.js";
import { buildOccupancySeries, createLifecycleRecorder, reconstructItemLifecycles } from "./enterprise-measurement.js";

// A receipt is the exact tuple, never the (display-only) fingerprint.
export const fingerprint = data => `fnv32:${(hash(canonical(data)) * 2 ** 32).toString(16).padStart(8, "0")}`;
export const reviewKey = row => canonical([row.organization, row.repository, row.id, row.revision]);
export const MAX_REVIEWS = 64;

export function reviewCohort(seed, count = 8) {
  whole(seed, 0, 0xffffffff, "seed");
  whole(count, 1, MAX_REVIEWS, "review cohort");
  return freeze(Array.from({ length: count }, (_, index) => {
    const identity = { organization: "enterprise", team: "team-1", repository: "enterprise/r1",
      id: `pr-${index + 1}`, revision: "h1" };
    const cause = reviewKey(identity);
    const complexity = 1 + draw(2, seed, cause, "complexity");
    return { ...identity, cause, author: "author", category: "maintenance", domain: "api",
      campaign: index % 2 ? "dependencies" : "maintenance", complexity,
      arrival: 9, eligible: 9, verificationHours: complexity, implementationHours: null,
      automationHours: null, runnerHours: null, agent: null, dependencies: [], sharedCauses: [],
      quality: null, risk: null };
  }));
}

export function reviewPanel(seed, arm) {
  if (!["A", "B", "C", "D"].includes(arm)) fail("Expected convergence arm A-D");
  const cohort = reviewCohort(seed);
  const requested = { admissions: arm === "B" || arm === "D" ? 8 : 4,
    reviewers: arm === "C" || arm === "D" ? 2 : 1 };
  const calendar = { shifts: [{ day: 0, start: 540, end: 900 }] };
  const rows = cohort.slice(0, requested.admissions);
  return freeze({ mode: "fixed", seed, arm, requested, cohort, rows, calendar, cutoff: WEEK / HOUR,
    digest: fingerprint(cohort), workloadDigest: fingerprint(rows) });
}

export function workingHours(calendar, start, end) {
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start) fail("Invalid observation window");
  return (availableSeconds(end * HOUR, calendar) - availableSeconds(start * HOUR, calendar)) / HOUR;
}

// Disjoint teams: one native town per specialist, never grant a shared
// reviewer a second calendar. Keep the original cause and complexity draw.
export function specialistPanels(panel) {
  return Array.from({ length: panel.requested.reviewers }, (_, i) => {
    const repository = `enterprise/r${i + 1}`;
    const rows = panel.rows.filter((_, j) => j % panel.requested.reviewers === i)
      .map(row => ({ ...row, repository, team: `team-${i + 1}` }));
    return { ...panel, rows, requested: { admissions: rows.length, reviewers: 1 },
      calendar: { shifts: [{ day: 0, start: 540, end: 840 }] }, workloadDigest: fingerprint(rows) };
  });
}

export function verifyReviewInputs(expected, received) {
  if (expected.length > MAX_REVIEWS || received.length > MAX_REVIEWS) fail("Review receipt overflow");
  if (new Set(received.map(reviewKey)).size !== received.length) fail("Duplicate review identity");
  if (canonical(expected) !== canonical(received)) fail("Unmatched review input");
  return fingerprint(received);
}

export function completionCounts(native, twin, portfolio, admissions) {
  const counts = [native, twin, portfolio];
  if (!counts.every(n => Number.isSafeInteger(n) && n >= 0 && n <= admissions)) fail("Invalid review completion count");
  return { native, twin, portfolio, spread: Math.max(...counts) - Math.min(...counts) };
}

// A seat withdrawn before readiness was enrolled, but never ready for service.
export function reviewReadiness(revisions) {
  if (!Array.isArray(revisions)) fail("Missing Study H revision receipts");
  if (revisions.length > MAX_REVIEWS) fail("Study H revision receipt overflow");
  const seen = new Set();
  let readyRevisions = 0, readyObligations = 0, unreadySuperseded = 0, unreadyWithdrawn = 0, unreadyCensored = 0;
  const seats = { open: 0, completed: 0, superseded: 0, withdrawn: 0 };
  for (const { repo, key, readyAt, status, obligations } of revisions) {
    const identity = canonical([repo, key]);
    if (typeof repo !== "string" || !repo || typeof key !== "string" || !key || seen.has(identity) ||
        !Object.hasOwn(seats, status) || !Array.isArray(obligations) || !obligations.length ||
        !(readyAt === null || Number.isFinite(readyAt) && readyAt >= 0)) fail("Invalid Study H revision receipt");
    if (obligations.length > MAX_REVIEWS) fail("Study H obligation receipt overflow");
    seen.add(identity);
    if (readyAt !== null) readyRevisions++;
    else if (status === "superseded") unreadySuperseded++;
    else if (status === "withdrawn") unreadyWithdrawn++;
    else if (status === "open") unreadyCensored++;
    else fail("Completed Study H revision without readiness");
    const indices = new Set();
    for (const seat of obligations) {
      const terminated = seat.status === "withdrawn" || seat.status === "superseded";
      if (!Number.isInteger(seat.seatIndex) || seat.seatIndex < 1 || seat.seatIndex > obligations.length ||
          indices.has(seat.seatIndex) || !Object.hasOwn(seats, seat.status) ||
          (terminated ? !Number.isFinite(seat.terminatedAt) || seat.terminatedAt < 0 : seat.terminatedAt !== null))
        fail("Invalid Study H obligation receipt");
      indices.add(seat.seatIndex);
      seats[seat.status]++;
      if (readyAt !== null && (seat.terminatedAt === null || seat.terminatedAt >= readyAt)) readyObligations++;
      else if (seat.status === "completed") fail("Completed Study H obligation without readiness");
    }
  }
  return { reviewRequests: seen.size, readyRevisions, readyObligations, unreadySuperseded, unreadyWithdrawn, unreadyCensored,
    obligationArrived: seats.open + seats.completed + seats.superseded + seats.withdrawn,
    obligationCompleted: seats.completed, obligationEnd: seats.open, obligationSuperseded: seats.superseded,
    obligationWithdrawn: seats.withdrawn };
}

// Reconstruct the same totals at collection and reduction. First assignment
// ends queue residence; only charged inspection consumes the quote.
export function measureReviews(panel, received, records, eligibleHours, occupiedHours, timed = true) {
  const digest = verifyReviewInputs(panel.rows, received);
  const log = createLifecycleRecorder({ defaultContext: { stage: "review" } });
  let deliveredHours = 0, requestedHours = 0, completed = 0, started = 0, residence = 0;
  for (const row of received) {
    const itemId = reviewKey(row), record = records.get(itemId);
    if (!record || !Number.isFinite(record.delivered) || record.delivered < 0 || record.delivered > row.verificationHours ||
        record.complete !== (record.delivered === row.verificationHours) ||
        !timed && (record.quote !== row.verificationHours || record.start != null || record.end != null))
      fail("Unbalanced review service");
    deliveredHours += record.delivered;
    requestedHours += row.verificationHours;
    if (record.complete) completed++;
    if (record.start != null || record.delivered > 0) started++;
    if (!timed) continue;
    residence += (record.start ?? panel.cutoff) - row.eligible;
    const event = (type, at) => log.record({ itemId, type, at, repositoryId: row.repository,
      organizationId: row.organization, teamId: row.team, campaignId: row.campaign });
    event("queue_entered", row.eligible);
    if (record.start != null) {
      if (!Number.isFinite(record.start) || record.start < row.eligible || record.start >= panel.cutoff)
        fail("Invalid service start");
      event("queue_exited", record.start);
      event("service_started", record.start);
    } else if (record.delivered > 0) fail("Missing service start");
    if (record.complete) {
      if (!Number.isFinite(record.end) || record.end < record.start || record.end > panel.cutoff) fail("Invalid verdict time");
      event("service_completed", record.end);
    } else if (record.end != null) fail("Unfinished review with verdict");
  }
  const items = reconstructItemLifecycles(log.events(), panel.cutoff);
  const queue = timed ? buildOccupancySeries(items.flatMap(item => item.queueIntervals), panel.cutoff) : null;
  if (queue && Math.abs(queue.integral - residence) > 1e-8) fail("Unreconciled queue residence");
  const outstanding = received.length - completed;
  if (records.size !== received.length || !Number.isFinite(occupiedHours) || occupiedHours < 0 ||
      deliveredHours > occupiedHours + 1e-8 || occupiedHours > eligibleHours + 1e-8 ||
      timed && items.filter(item => item.status === "right_censored").length !== outstanding)
    fail("Unreconciled review cohort or capacity");
  return { digest, effective: { admissions: received.length, eligibleHours, requestedHours },
    values: { requested: received.length, requestedHours, eligibleHours, occupiedHours, deliveredHours,
      started, completed, outstanding, unfinishedHours: requestedHours - deliveredHours,
      queueMean: queue?.timeWeightedMean ?? null, waitingHours: queue?.integral ?? null,
      peakQueue: queue?.peak ?? null },
    receipts: Object.fromEntries(records) };
}
