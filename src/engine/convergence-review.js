import town from "./index.js";
import { campaignPortfolio } from "./campaign-portfolio.js";
import { enterpriseTrial } from "./enterprise-twin.js";
import { aggregateDiagnostics, approximation, portfolio, twin } from "./convergence-aggregate.js";
import { observeReviewerService, reviewTreatments } from "./convergence-service.js";
import { spatialDiagnostics } from "./convergence-spatial.js";
import { HOUR, simulationStep, TICKS_PER_SECOND } from "./playbooks/calendar.js";
import { sizeOf } from "./playbooks/settings.js";
import { completionCounts, measureReviews, reviewKey, reviewPanel, specialistPanels, workingHours } from "./convergence-workload.js";
import { fail } from "./util.js";
import { reconcileEconomics } from "./economic-accounting.js";

const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0);

export function nativeRun(panel, fixedDemand = true, study = null, variant = null) {
  const { seed, rows, calendar, cutoff, requested } = panel;
  const reviewers = variant?.reviewers ?? ["eli", "bea"].slice(0, requested.reviewers);
  const people = ["author", ...reviewers].map(id => ({ id, avatar: "mona", script: "idle" }));
  const pulls = rows.map(row => ({ id: row.id, checks: "success", author: "mona", health: 100,
    ...(row.repository !== rows[0].repository && { repo: row.repository }),
    size: row.complexity === 1 ? 1 : 100, work: { domain: row.domain, authorId: row.author,
      regions: [row.id], head: row.revision } }));
  const step = .25;
  const world = town.createWorld({ ...town.emptyCity(rows[0].repository), people, pulls }, {
    step, seed: String(seed), ...(variant?.map && { map: variant.map }),
    simulation: { ...(calendar && { calendar }), meetings: [], setupMinutes: 1, manualMinutes: 0,
      focusMinutes: 1, requiredReviewers: 1, reviewStart: 540, reviewMinutes: 480,
      developers: Object.fromEntries(reviewers.map(id => [id, { skills: { api: 100 } }])),
      ...variant?.simulation },
  }, { scientific: true, lots: variant?.lots });
  const book = structuredClone(town.playbooks.find(b => b.id === "town.review"));
  const model = book.contributes.find(c => c.id === "review").rule.model;
  if (fixedDemand) {
    model.workHours = [[1, 100]];
    model.startDelayHours = [[0, 100]];
  }
  world.playbooks.enable(book, [...reviewers, "author"]);
  const observe = study && observeReviewerService(world, reviewers,
    Object.fromEntries(reviewers.map(id => [id, rows[0].team])), study);
  const steps = (cutoff - rows[0].arrival) * HOUR * TICKS_PER_SECOND / simulationStep(step);
  if (!Number.isSafeInteger(steps)) fail("Cutoff must be an exact native tick");
  for (let i = 0; i < steps; i++) world.step();
  const snapshot = world.playbooks.snapshot();
  const { reviewLedger, humanAccounting, error, now } = snapshot;
  if (error || world.errors.length || now !== cutoff * HOUR || humanAccounting.residualSeconds ||
      reviewLedger.reconciliation.obligations.residual || reviewLedger.requests.length !== rows.length)
    fail(error || `Unreconciled native replay: ${JSON.stringify(world.errors)}`);
  const requests = new Map(reviewLedger.requests.map(r => [r.pull, r]));
  const actors = reviewers.map(id => humanAccounting.actors[id]);
  const eligible = sum(actors, "scheduledSeconds") / HOUR;
  const completed = reviewLedger.requests.filter(r => r.firstReviewAt != null).length;
  return { world, snapshot, humanAccounting, reviewLedger, requests, actors, model,
    service: observe?.(humanAccounting, reviewLedger), values: { completed, eligibleHours: eligible } };
}

function native(panel, study = null) {
  return nativeObservation(panel, nativeRun(panel, true, study));
}

function nativeObservation(panel, run) {
  const { rows } = panel;
  const { world, humanAccounting, reviewLedger, requests, actors, model, values, service } = run;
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
  const observation = measureReviews(panel, received, records, values.eligibleHours, sum(actors, "occupiedSeconds") / HOUR);
  const author = humanAccounting.actors.author;
  if (author.occupiedSeconds !== author.byActivity.meetings || reviewLedger.events.some(e => e.reviewer === "author"))
    fail("Contributor performed independent review");
  return { ...observation, service, authorIdleHours: author.idleSeconds / HOUR,
    authorBlockedHours: author.blockedSeconds / HOUR };
}

export function spatialTrial(seed, arm) {
  return spatialDiagnostics(reviewPanel(seed, arm), (panel, variant) => {
    const run = nativeRun(panel, true, null, variant);
    return { ...run, observation: nativeObservation(panel, run) };
  });
}

function mechanismPanel(panel) {
  return Object.fromEntries(Object.entries(reviewTreatments(panel)).map(([key, { input, options }]) => {
    const { digest, values, service, receipts } = native(input, options);
    return [key, { digest, calendar: input.calendar, options, exposure: service.exposure,
      receipts: Object.values(service.actors).map(actor => [actor.scheduledSeconds, actor.occupiedSeconds,
        actor.inspectionSeconds, actor.travelSeconds]),
      work: receipts,
      completed: values.completed, inspectionHours: values.deliveredHours, occupiedHours: values.occupiedHours,
      scheduledHours: values.eligibleHours, travelHours: service.organization.travelSeconds / HOUR }];
  }));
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
  const counts = (town, enterprise, campaign) =>
    completionCounts(town.values.completed, enterprise.values.completed, campaign.values.completed, rows.length);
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

export function fixedReviewTrial(seed, arm, measurementVersion = 1) {
  const panel = reviewPanel(seed, arm);
  const { requested, digest, workloadDigest, rows, cutoff, calendar } = panel;
  const seats = requested.reviewers;
  const baseline = nativeRun(panel, true, {});
  const models = {
    native: { ...nativeObservation(panel, baseline),
      ...measurementVersion === 2 && arm === "A" && { accounting: reconcileEconomics(baseline.world.playbooks.transactions()) } },
    twin: twin(panel, seats), portfolio: portfolio(panel, seats),
  };
  const supply = workingHours(calendar, 0, cutoff) * seats;
  for (const result of Object.values(models)) {
    if (result.digest !== workloadDigest || result.effective.eligibleHours !== supply)
      fail("Reviewer calendar or input mismatch");
  }
  return { mode: panel.mode, digest, workloadDigest, requested, rows, calendar, cutoff, models,
    mechanisms: mechanismPanel(panel), aggregate: aggregateDiagnostics(panel),
    approximation: approximation(panel, models.native.values.completed),
    dedicated: specialistPanels(panel).map(sub => {
      const result = native(sub);
      return { ...approximation(sub, result.values.completed), work: result.receipts,
        occupiedHours: result.values.occupiedHours };
    }),
    alignment: alignment(panel, models), ...(arm === "A" && { controls: controls(seed) }),
    ...(seats === 2 && { partitioned: partitioned(panel) }) };
}
