import { availableSeconds, HOUR, WEEK } from "./playbooks/calendar.js";
import { draw, freeze, whole } from "./playbooks/manifest.js";
import { canonical, fail, hash } from "./util.js";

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
