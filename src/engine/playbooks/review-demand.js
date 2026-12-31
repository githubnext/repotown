import { fail } from "../util.js";

const identity = (repo, key) => JSON.stringify([repo, key]);
const statuses = ["open", "completed", "withdrawn", "superseded"];

// Pass the complete attempt list from reviewerLifecycle.finish at the same
// cutoff as the ledger. Assignment is to a request, not an identified seat.
// Quotes are initial assigned-attempt scheduler work, not remaining work:
// inspection is a wall clock and need not be in the same service units.
// readyAt is first readiness, not proof the request is still dispatchable.
// Native seat receipts lack a repository, so concatenated snapshots with
// matching keys must preserve each seat's repositoryId or repo explicitly.
export function measureVerificationDemand(ledger, attempts) {
  if (!ledger || !Array.isArray(ledger.requests) || !Array.isArray(ledger.obligations) || !Array.isArray(ledger.events) ||
      !Array.isArray(attempts)) fail("Missing verification demand receipts");
  if (ledger.archived?.terminalRequests || ledger.archived?.terminalObligations || ledger.archived?.events)
    fail("Incomplete verification demand history");

  const requests = new Map(), byKey = new Map(), seenSeats = new Set(), seenAttempts = new Set();
  for (const request of ledger.requests) {
    const id = identity(request.repo, request.key);
    if (!request.repo || !request.key || requests.has(id) ||
        !statuses.includes(request.status)) fail("Invalid verification demand request");
    const row = { repositoryId: request.repo, requestKey: request.key, status: request.status,
      readyAt: request.lifecycle?.revisionReadyAt ?? null, seats: { open: 0, completed: 0, withdrawn: 0, superseded: 0 },
      attempts: [], assignedSeats: 0, unassignedSeats: 0 };
    requests.set(id, { row, source: request });
    const matches = byKey.get(request.key) ?? [];
    matches.push(row);
    byKey.set(request.key, matches);
  }
  for (const seat of ledger.obligations) {
    const matches = byKey.get(seat.requestKey) ?? [];
    const repo = seat.repositoryId ?? seat.repo;
    if (seat.repositoryId != null && seat.repo != null && seat.repositoryId !== seat.repo)
      fail("Conflicting verification demand seat repository");
    const row = repo == null ? matches.length === 1 ? matches[0] : null :
      matches.find(request => request.repositoryId === repo);
    if (!row && repo == null && matches.length > 1) fail("Ambiguous verification demand seat repository");
    const id = JSON.stringify([row?.repositoryId, seat.requestKey, seat.seatIndex]);
    if (!row || !Number.isInteger(seat.seatIndex) || seat.seatIndex < 1 ||
        seenSeats.has(id) || !statuses.includes(seat.status)) fail("Invalid verification demand seat");
    seenSeats.add(id);
    row.seats[seat.status]++;
  }
  for (const attempt of attempts) {
    const row = requests.get(identity(attempt.repositoryId, attempt.requestKey))?.row;
    const id = JSON.stringify([attempt.repositoryId, attempt.requestKey, attempt.attempt]);
    if (!row || !attempt.actorId || !Number.isFinite(attempt.assignedAt) || attempt.assignedAt < 0 ||
        !Number.isInteger(attempt.attempt) || attempt.attempt < 1 || seenAttempts.has(id) ||
        !["right_censored", "verdict", "cancelled", "completed", "withdrawn", "superseded"].includes(attempt.status) ||
        !(attempt.demandSeconds === null || Number.isFinite(attempt.demandSeconds) && attempt.demandSeconds >= 0) ||
        !Number.isFinite(attempt.inspectionSeconds) || attempt.inspectionSeconds < 0 ||
        !Number.isFinite(attempt.serviceSeconds) || attempt.serviceSeconds < attempt.inspectionSeconds)
      fail("Invalid verification demand attempt");
    seenAttempts.add(id);
    row.attempts.push({ actorId: attempt.actorId, attempt: attempt.attempt, status: attempt.status,
      assignedAt: attempt.assignedAt, verdict: attempt.verdict, demandSeconds: attempt.demandSeconds,
      inspectionSeconds: attempt.inspectionSeconds, serviceSeconds: attempt.serviceSeconds,
      partial: attempt.verdict == null && attempt.inspectionSeconds > 0 });
    if (attempt.status === "right_censored") row.assignedSeats++;
  }

  const totals = { cutoffCensoredSeats: 0, assignedSeats: 0, unassignedSeats: 0,
    everReadyUnassignedSeats: 0, neverReadyUnassignedSeats: 0, completedSeats: 0, withdrawnSeats: 0,
    supersededSeats: 0, assignedQuoteSeconds: 0, knownAssignedQuoteSeconds: 0, unknownAssignedQuotes: 0,
    unassignedEffortSeconds: null, abandonedSeats: null, inspectionSeconds: 0, serviceSeconds: 0 };
  let verdicts = 0;
  for (const { row, source } of requests.values()) {
    if (row.assignedSeats > 1 || row.assignedSeats > row.seats.open ||
        row.status !== "open" && row.seats.open) fail("Unreconciled verification demand seats");
    if ((source.lifecycle?.assignedAt != null) !== (row.attempts.length > 0))
      fail("Incomplete verification demand assignments");
    row.unassignedSeats = row.seats.open - row.assignedSeats;
    const inspection = row.attempts.reduce((sum, attempt) => sum + attempt.inspectionSeconds, 0);
    const service = row.attempts.reduce((sum, attempt) => sum + attempt.serviceSeconds, 0);
    if (!Number.isFinite(source.activeInspectionSeconds) || !Number.isFinite(source.serviceOccupationSeconds) ||
        Math.abs(inspection - source.activeInspectionSeconds) > 1e-7 ||
        Math.abs(service - source.serviceOccupationSeconds) > 1e-7)
      fail("Unreconciled verification demand service");
    totals.cutoffCensoredSeats += row.seats.open;
    totals.assignedSeats += row.assignedSeats;
    totals.unassignedSeats += row.unassignedSeats;
    totals[row.readyAt === null ? "neverReadyUnassignedSeats" : "everReadyUnassignedSeats"] += row.unassignedSeats;
    totals.completedSeats += row.seats.completed;
    totals.withdrawnSeats += row.seats.withdrawn;
    totals.supersededSeats += row.seats.superseded;
    for (const attempt of row.attempts) {
      totals.inspectionSeconds += attempt.inspectionSeconds;
      totals.serviceSeconds += attempt.serviceSeconds;
      if (attempt.status === "verdict") verdicts++;
      if (attempt.status === "right_censored") {
        if (attempt.demandSeconds === null) totals.unknownAssignedQuotes++;
        else totals.knownAssignedQuoteSeconds += attempt.demandSeconds;
      }
    }
  }
  if (verdicts !== ledger.events.length) fail("Unreconciled verification demand verdicts");
  totals.assignedQuoteSeconds = totals.unknownAssignedQuotes ? null : totals.knownAssignedQuoteSeconds;
  return { totals, requests: [...requests.values()].map(({ row }) => row) };
}
