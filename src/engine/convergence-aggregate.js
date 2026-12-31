import { campaignReviewPool } from "./campaign-portfolio.js";
import { centralization, serviceQuote } from "./centralization.js";
import { measureReviews, reviewKey, workingHours } from "./convergence-workload.js";
import { twinReviewService } from "./enterprise-twin.js";
import { HOUR, nextAvailabilityChange, onDuty } from "./playbooks/calendar.js";
import { fail } from "./util.js";

// For a simultaneous FIFO batch the next free seat is the least loaded.
// Both the pooled and the one-seat-per-job laws use the twin's actual slices.
function replayTwin(panel, seats, separate) {
  const { rows, calendar, cutoff } = panel;
  const hours = workingHours(calendar, 0, cutoff);
  const ready = rows[0].eligible;
  if (!Number.isSafeInteger(seats) || seats < 1 || rows.some(row => row.eligible !== ready))
    fail("Expected a simultaneous review batch and positive whole seats");
  const lanes = Array.from({ length: separate ? seats : 1 }, () => ({ load: 0, queue: [] }));
  const received = [], records = new Map();
  for (const row of rows) {
    const lane = lanes.reduce((a, b) => a.load <= b.load ? a : b);
    const item = { row, ready, hours: serviceQuote(row.verificationHours, 0) };
    lane.queue.push(item);
    lane.load += item.hours;
    received.push({ ...row, eligible: item.ready, verificationHours: item.hours });
    records.set(reviewKey(row), { delivered: 0, complete: false });
  }
  let used = 0;
  for (let at = ready * HOUR; at < cutoff * HOUR;) {
    const end = Math.min(cutoff * HOUR, nextAvailabilityChange(at, calendar));
    if (onDuty(at, calendar)) for (const lane of lanes) {
      const active = lane.queue.filter(item => item.hours > 0);
      for (const slice of twinReviewService(active, at / HOUR, end / HOUR, separate ? 1 : seats)) {
        const record = records.get(reviewKey(slice.item.row));
        used += slice.used;
        record.start ??= slice.wallStart;
        record.delivered += slice.used;
        record.complete = !slice.item.hours;
        record.end = record.complete ? slice.wallEnd : null;
      }
    }
    at = end;
  }
  return measureReviews(panel, received, records, hours * seats, used);
}

export function twin(panel, seats) {
  return replayTwin(panel, seats, false);
}

export function indivisible(panel, seats) {
  return replayTwin(panel, seats, true).values.completed;
}

// Frozen structural comparison, not an estimated service discount. A move
// between distinct lots takes one board hour and the fixed town sets up for
// one minute. Do not use realized order, inspection or verdicts as inputs.
export function approximation(panel, nativeCompleted) {
  const seats = panel.requested.reviewers;
  const onsite = { ...panel, rows: panel.rows.map(row =>
    ({ ...row, verificationHours: row.verificationHours + 1 + 1 / 60 })) };
  return {
    repository: panel.rows[0].repository, digest: panel.workloadDigest,
    eligibleHours: workingHours(panel.calendar, 0, panel.cutoff) * seats,
    nativeCompleted, fluid: twin(panel, seats).values.completed,
    indivisible: indivisible(panel, seats), onsite: indivisible(onsite, seats),
    laneComparisons: panel.rows.length * (seats - 1),
  };
}

// Use the campaign host's real weekly ownership queues, service rounding,
// budget and charge receipts. No deploy callback: this ends at review.
export function portfolio(panel, seats, reviewQuantum = .25) {
  const { rows, seed, calendar, cutoff } = panel;
  const budget = workingHours(calendar, 0, cutoff) * seats;
  const pool = campaignReviewPool(), received = [], records = new Map();
  const count = new Set(rows.map(row => row.repository)).size;
  const model = centralization(seed, { repositories: count, staff: 0 }, charge => {
    if (charge.kind !== "review") return;
    if (charge.week !== 0 || !records.has(charge.implementation)) fail("Unmatched portfolio charge");
    const record = records.get(charge.implementation);
    record.delivered += charge.hours;
    record.complete = record.delivered === record.quote;
  }, {
    workflows: [], reviewQuantum, start() {},
    intake({ repositories, week, enqueue }) {
      // A portfolio step closes four weeks. Seal service beyond the observation week.
      pool.allocateTeams(repositories, week ? 0 : budget);
      if (week) return;
      if (new Set(repositories.map(repo => repo.team)).size !== 1) fail("Expected one shared review team");
      for (const row of rows) {
        const repo = repositories.find(r => r.name === row.repository);
        if (!repo) fail("Unmatched portfolio repository");
        const id = reviewKey(row);
        const job = enqueue({ repo, workflow: row.campaign, id, version: row.revision }, repo.team, "review", row.verificationHours);
        received.push({ ...row, repository: repo.name, team: repo.team.id, campaign: job.a.workflow,
          revision: job.version, verificationHours: job.work });
        records.set(id, { quote: job.work, delivered: 0, complete: false });
      }
    },
    available: team => pool.available(team),
    consume: (team, _kind, hours) => pool.consume(team, hours),
  });
  const charged = model.step().review;
  const expected = rows.map(row => ({ ...row, verificationHours: serviceQuote(row.verificationHours, reviewQuantum) }));
  return measureReviews({ ...panel, rows: expected }, received, records, budget, charged, false);
}

// Independently intersect each FIFO quote's cumulative interval with the
// budget. Excess quoted demand is not a charge or an allocation discrepancy.
function allocationError(panel, result) {
  let prefix = 0, error = 0;
  const budget = result.values.eligibleHours;
  for (const row of panel.rows) {
    const { quote, delivered } = result.receipts[reviewKey(row)];
    const expected = Math.min(budget, prefix + quote) - Math.min(budget, prefix);
    error += Math.abs(delivered - expected);
    prefix += quote;
  }
  return error;
}

export function aggregateDiagnostics(panel) {
  const { rows, requested: { reviewers } } = panel;
  const shift = (start, end) => ({ ...panel, calendar: { shifts: [{ day: 0, start, end }] } });
  const fluid = twin(panel, reviewers).values;
  const late = twin(shift(720, 900), reviewers).values;
  const translated = twin(shift(720, 1080), reviewers).values;
  const noon = rows.map(row => ({ ready: 12, hours: row.verificationHours }));
  const daily = [...twinReviewService(noon, 9, 15, reviewers)].reduce((n, slice) => n + slice.used, 0);
  const sharedRows = rows.map((row, i) => ({
    ...row, repository: `enterprise/r${1 + i % 2}`, verificationHours: 2,
  }));
  const shared = portfolio({ ...shift(720, 900), rows: sharedRows }, 1);
  const served = sharedRows.filter(row => shared.receipts[reviewKey(row)].delivered > 0);
  /** @type {Record<string, number>} */
  const values = {
    fluidCompleted: fluid.completed, indivisibleCompleted: indivisible(panel, reviewers),
    longCompleted: twin(shift(540, 1020), reviewers).values.completed,
    lateCompleted: late.completed, lateEligibleHours: late.eligibleHours, lateDeliveredHours: late.deliveredHours,
    translatedCompleted: translated.completed, openingWaitDeltaHours: translated.waitingHours - fluid.waitingHours,
    lateArrivalDailyHours: daily, lateArrivalOvercreditHours: daily - late.deliveredHours,
    sharedTeamHours: shared.values.deliveredHours, sharedTeamCompleted: shared.values.completed,
    sharedTeamRepositories: new Set(served.map(row => row.repository)).size,
  };
  // Exact binary eighths put both size classes halfway between quanta.
  for (const [size, scale] of Object.entries({ small: .25, large: 1 })) {
    const variant = { ...panel, rows: rows.map(row => ({ ...row, verificationHours: row.complexity * scale + .125 })) };
    const exact = portfolio(variant, reviewers, 0), rounded = portfolio(variant, reviewers);
    values[`${size}ExactHours`] = exact.values.deliveredHours;
    values[`${size}RoundedHours`] = rounded.values.deliveredHours;
    values[`${size}ExactCompleted`] = exact.values.completed;
    values[`${size}RoundedCompleted`] = rounded.values.completed;
    values[`${size}RoundingHours`] = rounded.values.requestedHours - exact.values.requestedHours;
    values[`${size}AllocationErrorHours`] = allocationError(variant, exact) + allocationError(variant, rounded);
  }
  return values;
}
