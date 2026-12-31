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

export function verifyReviewInputs(expected, received) {
  if (expected.length > MAX_REVIEWS || received.length > MAX_REVIEWS) fail("Review receipt overflow");
  if (new Set(received.map(reviewKey)).size !== received.length) fail("Duplicate review identity");
  if (canonical(expected) !== canonical(received)) fail("Unmatched review input");
  return fingerprint(received);
}

// Reconstruct the same totals at collection and reduction. First assignment
// ends queue residence; only charged inspection consumes the quote.
export function measureReviews(panel, received, records, eligibleHours, occupiedHours, timed = true) {
  const digest = verifyReviewInputs(panel.rows, received);
  const log = createLifecycleRecorder({ defaultContext: { stage: "review" } });
  let deliveredHours = 0, requestedHours = 0, completed = 0, started = 0;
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
