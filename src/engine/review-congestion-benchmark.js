import { nativeRun } from "./convergence-review.js";
import { portfolio, twin } from "./convergence-aggregate.js";
import { measureReviews, reviewKey, reviewPanel } from "./convergence-workload.js";
import { twinReviewService } from "./enterprise-twin.js";
import { HOUR } from "./playbooks/calendar.js";
import { whole } from "./playbooks/manifest.js";
import { fail, random } from "./util.js";

export const reviewBenchmarkSeeds = Object.freeze([7, 19, 41, 73, 101, 137, 163, 223]);

export function fixedReviewQueueBenchmark(seed, regime) {
  if (!["under-capacity", "saturated"].includes(regime)) fail("Unknown review batch regime");
  const base = reviewPanel(seed, regime === "under-capacity" ? "A" : "B");
  const panel = { ...base, rows: base.rows.map(row => ({ ...row, complexity: 1, verificationHours: 1 })) };
  const run = nativeRun(panel, true, { verificationDemand: true });
  const records = new Map(), received = panel.rows.map(row => {
    const r = run.requests.get(row.id);
    records.set(reviewKey(row), { start: r.lifecycle.assignedAt == null ? null : r.lifecycle.assignedAt / HOUR,
      end: r.firstReviewAt == null ? null : r.firstReviewAt / HOUR,
      delivered: r.activeInspectionSeconds / HOUR, complete: r.firstReviewAt != null });
    return { ...row, repository: r.repo, revision: r.head, author: r.author,
      arrival: r.requestedAt / HOUR, eligible: r.lifecycle.revisionReadyAt / HOUR };
  });
  const occupation = run.service.organization;
  const native = measureReviews(panel, received, records, run.values.eligibleHours, occupation.occupiedSeconds / HOUR);
  const pooled = twin(panel, 1).values, charged = portfolio(panel, 1).values;
  const n = panel.rows.length, completed = Math.min(n, 6), unstarted = n - completed;
  const waitingHours = completed * (completed - 1) / 2 + unstarted * (panel.cutoff - 9);
  return {
    seed, regime, requests: n, cutoffHours: panel.cutoff,
    reference: { completed, unstarted, inspectionHours: completed, waitingHours,
      queueMean: waitingHours / panel.cutoff, unfinishedHours: n - completed },
    native: { ...native.values, unstarted: n - native.values.started,
      assignedAtCutoff: run.service.verificationDemand.totals.assignedSeats,
      inspectionHours: occupation.serviceInspectionSeconds / HOUR,
      reviewOccupationHours: occupation.reviewSeconds / HOUR, residualHours: occupation.residualSeconds / HOUR,
      clockDisagreementHours: occupation.disagreementSeconds / HOUR },
    twin: { ...pooled, unstarted: n - pooled.started },
    portfolio: { completed: charged.completed, uncharged: n - charged.started,
      chargedHours: charged.deliveredHours, unfinishedHours: charged.unfinishedHours,
      inspectionHours: null, waitingHours: null, queueMean: null },
  };
}

function randomStream(seed, stream) {
  const next = random(JSON.stringify(["review-queue-benchmark", seed, stream]));
  return () => (next() * 4294967296 + 1) / 4294967297;
}

// FIFO one-seat twin service between arrival/completion events. No drain.
export function stationaryReviewQueueBenchmark(seed, regime) {
  whole(seed, 1, 0xffffffff, "queue benchmark seed");
  if (!["stable", "overloaded"].includes(regime)) fail("Unknown stationary queue regime");
  const stable = regime === "stable", count = stable ? 10000 : 2000, warmup = stable ? 1000 : 0;
  const rate = stable ? .5 : 1.25;
  const arrivalRandom = randomStream(seed, "arrival");
  const serviceRandom = randomStream(seed, "service");
  const items = [];
  let arrival = 0;
  for (let i = 0; i < count; i++) {
    arrival += -Math.log(arrivalRandom()) / rate;
    items.push({ ready: arrival, hours: -Math.log(serviceRandom()), start: null, end: null });
  }
  const start = warmup ? items[warmup].ready : 0, cutoff = items.at(-1).ready;
  const queue = [];
  let head = 0, active = null, now = 0, area = 0, midpointStock = 0;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    while (active && now < item.ready) {
      const end = Math.min(item.ready, now + active.hours);
      area += (queue.length - head) * Math.max(0, end - Math.max(now, start));
      const slice = twinReviewService([active], now, end, 1).next().value;
      if (!slice) fail("Missing queue benchmark service slice");
      now = end;
      if (active.hours <= 1e-10) {
        active.end = now;
        active = head < queue.length ? queue[head++] : null;
        if (active) active.start = now;
      }
    }
    now = item.ready;
    if (active) queue.push(item);
    else { active = item; item.start = now; }
    if (i === count / 2 - 1) midpointStock = queue.length - head + Number(Boolean(active));
  }
  const residence = items.reduce((sum, item) =>
    sum + Math.max(0, Math.min(item.start ?? cutoff, cutoff) - Math.max(item.ready, start)), 0);
  if (Math.abs(area - residence) > 1e-7 * Math.max(1, area)) fail("Unreconciled queue benchmark residence");
  const measured = items.slice(warmup), complete = measured.filter(item => item.end != null);
  const mean = f => complete.length ? complete.reduce((sum, item) => sum + f(item), 0) / complete.length : null;
  return {
    seed, regime, rate, count, warmup, start, cutoff, midpointStock,
    terminalStock: items.filter(item => item.end == null).length,
    completed: complete.length, censored: measured.length - complete.length,
    unstarted: measured.filter(item => item.start == null).length,
    meanWait: mean(item => item.start - item.ready), meanSystem: mean(item => item.end - item.ready),
    queueArea: area, clippedResidence: residence,
  };
}
