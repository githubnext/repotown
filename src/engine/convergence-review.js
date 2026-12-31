import town from "./index.js";
import { campaignPortfolio, campaignReviewPool } from "./campaign-portfolio.js";
import { centralization } from "./centralization.js";
import { enterpriseTrial, twinReviewService } from "./enterprise-twin.js";
import { buildOccupancySeries, createLifecycleRecorder, reconstructItemLifecycles } from "./enterprise-measurement.js";
import { HOUR, simulationStep, TICKS_PER_SECOND } from "./playbooks/calendar.js";
import { sizeOf } from "./playbooks/settings.js";
import { reviewKey, reviewPanel, verifyReviewInputs, workingHours } from "./convergence-workload.js";
import { fail } from "./util.js";

const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0);

// First assignment is the queue exit, not the first verdict. An assigned
// request remains WIP over a shift boundary; only charged time is service.
function measure(panel, received, records, eligibleHours, occupiedHours, timed = true) {
  const digest = verifyReviewInputs(panel.rows, received);
  const log = createLifecycleRecorder({ defaultContext: { stage: "review" } });
  for (const row of received) {
    const itemId = reviewKey(row), record = records.get(itemId);
    if (!record || !(record.delivered >= 0 && record.delivered <= row.verificationHours) ||
        record.complete !== (record.delivered === row.verificationHours)) fail("Unbalanced review service");
    if (!timed) continue;
    const event = (type, at) => log.record({ itemId, type, at, repositoryId: row.repository,
      organizationId: row.organization, teamId: row.team, campaignId: row.campaign });
    event("queue_entered", row.eligible);
    if (record.start != null) {
      if (!(row.eligible <= record.start && record.start < panel.cutoff)) fail("Invalid service start");
      event("queue_exited", record.start);
      event("service_started", record.start);
    }
    if (record.complete) {
      if (!(record.start != null && record.start <= record.end && record.end <= panel.cutoff)) fail("Invalid verdict time");
      event("service_completed", record.end);
    }
  }
  const items = reconstructItemLifecycles(log.events(), panel.cutoff);
  const queue = timed ? buildOccupancySeries(items.flatMap(item => item.queueIntervals), panel.cutoff) : null;
  const services = [...records.values()];
  const deliveredHours = sum(services, "delivered"), requestedHours = sum(received, "verificationHours");
  const completed = services.filter(item => item.complete).length;
  const outstanding = received.length - completed;
  if (records.size !== received.length || !(deliveredHours <= occupiedHours + 1e-8 && occupiedHours <= eligibleHours + 1e-8) ||
      timed && items.filter(item => item.status === "right_censored").length !== outstanding)
    fail("Unreconciled review cohort or capacity");
  return { digest, effective: { admissions: received.length, eligibleHours, requestedHours },
    values: { requested: received.length, requestedHours, eligibleHours, occupiedHours, deliveredHours,
      started: services.filter(item => item.start != null || item.delivered > 0).length,
      completed, outstanding, unfinishedHours: requestedHours - deliveredHours,
      queueMean: queue?.timeWeightedMean ?? null, waitingHours: queue?.integral ?? null,
      peakQueue: queue?.peak ?? null },
    receipts: Object.fromEntries(records) };
}

function nativeRun(panel, fixedDemand = true) {
  const { seed, rows, calendar, cutoff, requested } = panel;
  const reviewers = ["eli", "bea"].slice(0, requested.reviewers);
  const people = ["author", ...reviewers].map(id => ({ id, avatar: "mona", script: "idle" }));
  const pulls = rows.map(row => ({ id: row.id, checks: "success", author: "mona", health: 100,
    size: row.complexity === 1 ? 1 : 100, work: { domain: row.domain, authorId: row.author,
      regions: [row.id], head: row.revision } }));
  const step = .25;
  const world = town.createWorld({ ...town.emptyCity(rows[0].repository), people, pulls }, {
    step, seed: String(seed), simulation: { ...(calendar && { calendar }), meetings: [], setupMinutes: 1, manualMinutes: 0,
      focusMinutes: 1, requiredReviewers: 1, reviewStart: 540, reviewMinutes: 480,
      developers: Object.fromEntries(reviewers.map(id => [id, { skills: { api: 100 } }])) },
  });
  const book = structuredClone(town.playbooks.find(b => b.id === "town.review"));
  const model = book.contributes.find(c => c.id === "review").rule.model;
  if (fixedDemand) {
    model.workHours = [[1, 100]];
    model.startDelayHours = [[0, 100]];
  }
  world.playbooks.enable(book, [...reviewers, "author"]);
  const steps = (cutoff - rows[0].arrival) * HOUR * TICKS_PER_SECOND / simulationStep(step);
  if (!Number.isSafeInteger(steps)) fail("Cutoff must be an exact native tick");
  for (let i = 0; i < steps; i++) world.step();
  const { reviewLedger, humanAccounting, error, now } = world.playbooks.snapshot();
  if (error || world.errors.length || now !== cutoff * HOUR || humanAccounting.residualSeconds ||
      reviewLedger.reconciliation.obligations.residual || reviewLedger.requests.length !== rows.length)
    fail(error || `Unreconciled native replay: ${JSON.stringify(world.errors)}`);
  const requests = new Map(reviewLedger.requests.map(r => [r.pull, r]));
  const actors = reviewers.map(id => humanAccounting.actors[id]);
  const eligible = sum(actors, "scheduledSeconds") / HOUR;
  const completed = reviewLedger.requests.filter(r => r.firstReviewAt != null).length;
  return { world, humanAccounting, reviewLedger, requests, actors, model, values: { completed, eligibleHours: eligible } };
}

function native(panel) {
  const { rows } = panel;
  const { world, humanAccounting, reviewLedger, requests, actors, model, values } = nativeRun(panel);
  const records = new Map();
  const received = rows.map(row => {
    const r = requests.get(row.id);
    records.set(reviewKey(row), { start: r.lifecycle.assignedAt == null ? null : r.lifecycle.assignedAt / HOUR,
      end: r.firstReviewAt == null ? null : r.firstReviewAt / HOUR,
      delivered: r.activeInspectionSeconds / HOUR, complete: r.firstReviewAt != null });
    return { ...row, repository: r.repo, revision: r.head, author: r.author,
      arrival: r.requestedAt / HOUR, eligible: r.lifecycle.revisionReadyAt / HOUR,
      verificationHours: sizeOf(world.model.byId.get(r.pull)) * model.workHours[0][0] };
  });
  const observation = measure(panel, received, records, values.eligibleHours, sum(actors, "occupiedSeconds") / HOUR);
  const author = humanAccounting.actors.author;
  if (author.occupiedSeconds || reviewLedger.events.some(e => e.reviewer === "author"))
    fail("Contributor performed independent review");
  return { ...observation, authorIdleHours: author.idleSeconds / HOUR,
    authorBlockedHours: author.blockedSeconds / HOUR };
}

function twin(panel, seats) {
  const { rows, calendar, cutoff } = panel;
  const hours = workingHours(calendar, 0, cutoff);
  const queue = rows.map(row => ({ row, ready: row.eligible, hours: row.verificationHours }));
  const received = queue.map(item => ({ ...item.row, eligible: item.ready, verificationHours: item.hours }));
  const records = new Map(rows.map(row => [reviewKey(row), { delivered: 0, complete: false }]));
  let used = 0;
  for (const { item, wallStart, wallEnd, used: effort } of twinReviewService(queue, 9, 9 + hours, seats)) {
    used += effort;
    records.set(reviewKey(item.row), { start: wallStart, end: item.hours ? null : wallEnd,
      delivered: effort, complete: !item.hours });
  }
  return measure(panel, received, records, hours * seats, used);
}

// Use the campaign host's real weekly ownership queues, service rounding,
// budget and charge receipts. No deploy callback: this ends at review.
function portfolio(panel, seats) {
  const { rows, seed, calendar, cutoff } = panel;
  const budget = workingHours(calendar, 0, cutoff) * seats;
  const pool = campaignReviewPool(), received = [], records = new Map();
  const model = centralization(seed, { repositories: 1, staff: 0 }, charge => {
    if (charge.kind !== "review") return;
    if (charge.week !== 0 || !records.has(charge.implementation)) fail("Unmatched portfolio charge");
    const record = records.get(charge.implementation);
    record.delivered += charge.hours;
    record.complete = record.delivered === record.quote;
  }, {
    workflows: [], start() {},
    intake({ repositories: [repo], week, enqueue }) {
      // A portfolio step closes four weeks. Seal service beyond the observation week.
      pool.allocate(repo.team, week ? 0 : budget);
      if (week) return;
      for (const row of rows) {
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
  return measure(panel, received, records, budget, charged, false);
}

// Unmatched starting points have different denominators and clocks. Never
// pass their counts to the paired reducer.
function controls(seed) {
  const panel = reviewPanel(seed, "B");
  const town = nativeRun({ ...panel, calendar: undefined, cutoff: 15 }, false);
  const repo = panel.rows[0].repository;
  const enterprise = enterpriseTrial(seed, { inventory: [{ id: 1, name: repo, repo, team: "team-1", organization: "enterprise" }],
    policy: { campaigns: [], budget: 1000, concurrency: 2, reviewers: 1 },
    initial: { reviewQueue: 8, hidden: 0, debt: 0, busy: [] }, arrivals: [{ [repo]: 0 }] });
  enterprise.step();
  const campaign = campaignPortfolio(seed, { version: 1, campaigns: ["repo-assist"], review: 8 });
  const month = campaign.step();
  return { nativeSixHourVerdicts: town.values.completed, twinDailyReviewed: 8 - enterprise.read().reviewQueue,
    portfolioMonthlyReviewHours: month.review, portfolioMonthlyPending: month.reviewQueue };
}

function alignment(panel, models) {
  const { rows, requested: { reviewers } } = panel;
  const longer = { ...panel, calendar: { shifts: [{ day: 0, start: 540, end: 1020 }] } };
  const uniform = (p, verificationHours) => ({ ...p, rows: p.rows.map(r => ({ ...r, verificationHours })) });
  const counts = (town, enterprise, campaign) => {
    const [native, twin, portfolio] = [town, enterprise, campaign].map(m => m.values.completed);
    return { native, twin, portfolio, spread: Math.max(native, twin, portfolio) - Math.min(native, twin, portfolio) };
  };
  const defaults = nativeRun(longer, false), calendar = nativeRun(panel, false);
  const raw = (p, n) => counts(p === panel ? calendar : defaults, twin(uniform(panel, 1), n), portfolio(uniform(p, 2), n));
  const matched = counts(models.native, models.twin, models.portfolio);
  // Conditional replay, not a dispatch intervention: hold the native
  // assignment order fixed, preserving the original tail for unseen work.
  const at = row => models.native.receipts[reviewKey(row)].start ?? Infinity;
  const ordered = { ...panel, rows: rows.toSorted((a, b) => at(a) - at(b)) };
  const order = counts(models.native, twin(ordered, reviewers), portfolio(ordered, reviewers));
  const hours = counts(native(longer), models.twin, portfolio(longer, reviewers));
  const eligibility = raw(panel, reviewers);
  const unaligned = raw(longer, reviewers);
  return {
    workload: raw(longer, reviewers + 1), calendars: raw(panel, reviewers + 1),
    eligibility, demand: matched, order,
    // Calendar by service-law factorial under qualified staffing.
    calendarDemand: { neither: unaligned, calendar: eligibility, demand: hours, both: matched },
  };
}

function partitioned(panel) {
  const pools = ["dependencies", "maintenance"].map(campaign => {
    const sub = { ...panel, rows: panel.rows.filter(r => r.campaign === campaign) };
    return { campaign, twin: twin(sub, 1).values, portfolio: portfolio(sub, 1).values };
  });
  return pools;
}

export function fixedReviewTrial(seed, arm) {
  const panel = reviewPanel(seed, arm);
  const { requested, digest, workloadDigest, rows, cutoff, calendar } = panel;
  const seats = requested.reviewers;
  const models = { native: native(panel), twin: twin(panel, seats), portfolio: portfolio(panel, seats) };
  const supply = workingHours(calendar, 0, cutoff) * seats;
  for (const result of Object.values(models)) {
    if (result.digest !== workloadDigest || result.effective.eligibleHours !== supply)
      fail("Reviewer calendar or input mismatch");
  }
  return { mode: panel.mode, digest, workloadDigest, requested, rows, calendar, cutoff, models,
    alignment: alignment(panel, models), ...(arm === "A" && { controls: controls(seed) }),
    ...(seats === 2 && { partitioned: partitioned(panel) }) };
}
