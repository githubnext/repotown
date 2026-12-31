import { bootstrapMeanCi95, sortedQuantile } from "../../public/study-metrics.js";
import { aggregateDiagnostics, approximation } from "../engine/convergence-aggregate.js";
import { attentionProbes, reviewTreatments } from "../engine/convergence-service.js";
import { fingerprint, measureReviews, reviewKey, reviewPanel, specialistPanels, workingHours } from "../engine/convergence-workload.js";
import { group, mean, ratio, sum } from "../engine/experiment-statistics.js";
import { HOUR } from "../engine/playbooks/calendar.js";
import { reviewRequestKey } from "../engine/playbooks/review-ledger.js";
import { reconcileReviewerTime, reviewerTeams } from "../engine/playbooks/reviewer-occupation.js";
import { canonical } from "../engine/util.js";
import { compareConvergence, pairedDifference } from "./convergence.mjs";

const byKey = (keys, fn) => Object.fromEntries(keys.map(k => [k, fn(k)]));
const total = (rows, field) => sum(rows.map(r => r[field]));
const match = (a, b) => canonical(a) === canonical(b);
const close = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < 1e-7;
const count = (n, max) => Number.isSafeInteger(n) && n >= 0 && n <= max;
const id = r => canonical([r.repositoryId, r.requestKey, r.actorId]);

function auditService(service, membership, revisions, hours, inspection, completed) {
  const { organization, teams, actors, attempts, intervals } = service;
  const reviewers = Object.keys(membership);
  const people = Object.values(actors);
  if (!match(Object.keys(actors).sort(), [...reviewers].sort()) ||
      !close(organization.scheduledSeconds, hours * HOUR) || !close(organization.serviceInspectionSeconds, inspection * HOUR) ||
      attempts.filter(a => a.verdict != null).length !== completed ||
      !close(total(attempts, "serviceSeconds"), organization.serviceSeconds) ||
      !close(total(attempts, "inspectionSeconds"), organization.serviceInspectionSeconds))
    throw new Error("Unreconciled reviewer service");
  for (const [key, value] of Object.entries(organization)) {
    if (!close(value, total(people, key)) || people.some(p => !(p[key] >= 0)))
      throw new Error("Unreconciled reviewer rollup");
  }
  if (!match(teams, reviewerTeams(actors, membership))) throw new Error("Unreconciled reviewer teams");
  const seen = new Set();
  for (const a of attempts) {
    const key = canonical([id(a), a.attempt]);
    if (seen.has(key) || !reviewers.includes(a.actorId) || !revisions(a) ||
        a.requestKey !== reviewRequestKey(a.pull, a.revision, a.head, a.episode) ||
        !count(a.demandSeconds, Number.MAX_SAFE_INTEGER) || !count(a.attempt, 1024) || !a.attempt ||
        !(a.assignedAt >= 0 && a.serviceSeconds >= a.inspectionSeconds && a.inspectionSeconds >= 0) ||
        (a.verdictAt != null) !== (a.verdict != null) ||
        a.verdict != null && (!["approved", "changes"].includes(a.verdict) || a.verdictAt < a.assignedAt))
      throw new Error("Unmatched reviewer attempt");
    seen.add(key);
  }
  for (const actor of reviewers) {
    const t = actors[actor], runs = intervals.filter(r => r.actorId === actor);
    reconcileReviewerTime(t);
    for (const phase of ["inspection", "preparation", "travel", "context", "overhead"]) {
      if (!close(total(runs.filter(r => r.category === phase), "elapsedSeconds"), t[`${phase}Seconds`]))
        throw new Error("Unreconciled reviewer interval");
    }
    if (!close(total(runs, "serviceSeconds"), t.serviceSeconds) ||
        !close(total(runs.filter(r => r.cognitiveLimited), "elapsedSeconds"), t.cognitiveSeconds) ||
        !close(total(runs.filter(r => r.inspecting), "serviceSeconds"), t.serviceInspectionSeconds))
      throw new Error("Unreconciled reviewer clocks");
  }
  const last = new Map();
  for (const r of intervals) {
    if (!reviewers.includes(r.actorId) || !(r.end > r.start) ||
        r.matched && (!close((r.end - r.start) * r.allocatedFraction, r.elapsedSeconds) ||
          r.start < (last.get(r.actorId) ?? 0) ||
          !attempts.some(a => id(a) === id(r) && a.pull === r.pull && a.head === r.head &&
            a.assignedAt <= r.start && (a.verdictAt ?? a.cancelledAt ?? Infinity) >= r.end)))
      throw new Error("Unmatched reviewer interval identity");
    if (r.matched) last.set(r.actorId, r.end);
  }
}

function exposure(receipt, expected) {
  if (!match(receipt.options, expected) || Object.entries(receipt.exposure).some(([key, n]) =>
    !Object.hasOwn(expected, key) || !Number.isSafeInteger(n) || n < 1))
    throw new Error("Unmatched reviewer treatment exposure");
}

function auditCandidate(input, result, native) {
  if (!count(native, input.rows.length) || !match(result, approximation(input, native)))
    throw new Error("Unmatched reviewer approximation");
}

function audit({ fixed: f, endogenous: e, seed, arm }) {
  const panel = reviewPanel(seed, arm);
  const { values: v, service, receipts } = f.models.native;
  auditService(service, byKey(["eli", "bea"].slice(0, panel.requested.reviewers), () => panel.rows[0].team),
    a => panel.rows.some(row => row.id === a.pull && row.revision === a.head && row.repository === a.repositoryId &&
      row.verificationHours * HOUR === a.demandSeconds && receipts[reviewKey(row)].complete === (a.verdict != null) &&
      close(receipts[reviewKey(row)].delivered * HOUR, a.inspectionSeconds)), v.eligibleHours, v.deliveredHours, v.completed);
  if (!close(service.organization.occupiedSeconds, v.occupiedHours * HOUR) ||
      !close(e.service.organization.serviceSeconds, e.values.reviewServiceOccupationHours * HOUR))
    throw new Error("Unreconciled reviewer occupation");
  auditService(e.service, e.effective.reviewerTeams, a => e.revisions.some(r => r.repo === a.repositoryId &&
    a.requestKey === r.key), e.values.scheduledReviewerHours, e.values.reviewInspectionHours, e.values.reviewEvents);
  for (const [key, { options, input }] of Object.entries(reviewTreatments(panel))) {
    const t = f.mechanisms[key];
    exposure(t, options);
    const observed = measureReviews(input, input.rows, new Map(Object.entries(t.work)), t.scheduledHours, t.occupiedHours).values;
    if (t.digest !== fingerprint(input.rows) || !match(t.calendar, input.calendar) ||
        t.scheduledHours !== workingHours(input.calendar, 0, input.cutoff) * panel.requested.reviewers ||
        t.receipts.length !== panel.requested.reviewers ||
        [t.scheduledHours, t.occupiedHours, t.inspectionHours, t.travelHours].some((n, i) =>
          !(n >= 0) || !close(n * HOUR, sum(t.receipts.map(row => row[i])))) ||
        t.inspectionHours + t.travelHours > t.occupiedHours + 1e-8 || t.occupiedHours > t.scheduledHours ||
        t.completed !== observed.completed || !close(observed.deliveredHours, t.inspectionHours) ||
        Object.keys(options).some(k => !t.exposure[k]) || options.transit && t.travelHours !== 0)
      throw new Error("Unmatched reviewer treatment receipts");
  }
  if (arm === "B") for (const [key, options] of Object.entries(attentionProbes)) {
    const t = e.attention[key];
    exposure(t, options);
    const seen = new Set();
    let seconds = 0, verdicts = 0;
    for (const [repo, request, actor, attempt, inspection, verdict, productive] of t.attempts) {
      const identity = canonical([repo, request, attempt]);
      if (seen.has(identity) || !e.intendedReviewers.includes(actor) || !repo || !request || !count(attempt, 1024) ||
          !attempt || !count(inspection, HOUR * e.values.scheduledReviewerHours) ||
          (verdict === null ? productive !== null : !["approved", "changes"].includes(verdict) ||
            productive !== inspection || !inspection)) throw new Error("Invalid attention attempt");
      seen.add(identity);
      seconds += inspection;
      if (verdict !== null) verdicts++;
    }
    if (t.completed !== verdicts || !close(seconds, t.inspectionHours * HOUR) || t.inspectionHours > e.values.scheduledReviewerHours)
      throw new Error("Invalid attention treatment");
  }
  if (!match(f.aggregate, aggregateDiagnostics(panel)) || f.dedicated.length !== panel.requested.reviewers)
    throw new Error("Unmatched aggregate service");
  auditCandidate(panel, f.approximation, v.completed);
  specialistPanels(panel).forEach((sub, i) => {
    const { work, occupiedHours, ...candidate } = f.dedicated[i];
    const observed = measureReviews(sub, sub.rows, new Map(Object.entries(work)), candidate.eligibleHours, occupiedHours);
    auditCandidate(sub, candidate, observed.values.completed);
  });
}

function distribution(values, key) {
  const observed = values.filter(Number.isFinite).sort((a, b) => a - b);
  const missing = values.length - observed.length;
  return { mean: mean(observed), missing, median: sortedQuantile(observed, .5), p95: sortedQuantile(observed, .95),
    ci95: !missing && observed.length >= 4 ? bootstrapMeanCi95(observed, key, 1000) : null };
}

function summarize(rows, key) {
  return byKey(Object.keys(rows[0]), name => distribution(rows.map(row => row[name]), `${key}:${name}`));
}

function productivity(service, v, revisions) {
  const { organization: t, intervals, attempts } = service;
  const completed = v.completed ?? v.reviewEvents;
  const verdicts = attempts.filter(a => a.verdict != null);
  const scheduled = t.scheduledSeconds / HOUR;
  const inspections = intervals.filter(r => r.category === "inspection");
  const inspected = new Set(inspections.map(id));
  const covered = revisions ? revisions.filter(r => r.readyAt != null &&
    inspections.some(i => i.repositoryId === r.repo && i.requestKey === r.key)).length :
    new Set(inspections.map(r => canonical([r.repositoryId, r.requestKey]))).size;
  const resumed = new Set(intervals.filter(r => r.category === "context").map(id));
  for (const a of attempts) if (a.interruptions.some(i => i.resumedAt != null)) resumed.add(id(a));
  return {
    utilization: ratio(t.occupiedSeconds, t.scheduledSeconds), inspectionFraction: ratio(t.inspectionSeconds, t.occupiedSeconds),
    overheadFraction: ratio(t.reviewSeconds - t.inspectionSeconds, t.reviewSeconds),
    inspectionSupply: ratio(t.inspectionSeconds, t.scheduledSeconds), throughput: ratio(completed, scheduled),
    verificationThroughput: v.repairVerificationOutcomes == null ? null : ratio(v.repairVerificationOutcomes, scheduled),
    readyRevisionCoverage: ratio(covered, v.readyRevisions ?? v.requested),
    latentUndetectedPerVerdict: revisions ? ratio(total(verdicts, "undetectedAtVerdict"), completed) : null,
    saturation: v.requestedHours == null ? null : ratio(v.requestedHours, scheduled), unfinishedHours: v.unfinishedHours ?? null,
    fragmentation: ratio(inspections.length, inspected.size), resumptionHours: ratio(t.contextSeconds / HOUR, resumed.size),
    assigned: attempts.length, meanAssignedHours: ratio(total(attempts, "demandSeconds"), attempts.length * HOUR),
    meanChangeSize: attempts.every(a => Number.isFinite(a.changeSize)) ? ratio(total(attempts, "changeSize"), attempts.length) : null,
    inspectionPerVerdict: ratio(total(verdicts, "inspectionSeconds"), completed * HOUR),
    changesRequested: attempts.filter(a => a.verdict === "changes").length,
  };
}

const hours = t => Object.fromEntries(Object.entries(t).map(([k, v]) =>
  k.endsWith("Seconds") ? [k.replace(/Seconds$/, "Hours"), v / HOUR] : [k, v]));

function describe(rows, source, key) {
  const observations = rows.map(source);
  const services = observations.map(o => o.service);
  const byReviewer = byKey(Object.keys(services[0].actors), actor =>
    summarize(services.map(s => hours(s.actors[actor])), `${key}:${actor}`));
  return {
    time: summarize(services.map(s => hours(s.organization)), key), byReviewer,
    byTeam: byKey(Object.keys(services[0].teams), name =>
      summarize(services.map(s => hours(s.teams[name])), `${key}:${name}`)),
    productivity: summarize(observations.map(o => productivity(o.service, o.values, o.revisions)), key),
  };
}

const outcomes = ["completed", "inspectionHours"];
function differences(rows, key, treatment, reference) {
  return byKey(outcomes, field => pairedDifference(rows.map(r => treatment(r)[field]),
    rows.map(r => reference(r)[field]), 0, `${key}:${field}`));
}

function interaction(rows, key, four) {
  return byKey(outcomes, field => distribution(rows.map(r => {
    const [both, first, second, neither] = four(r);
    return both[field] - first[field] - second[field] + neither[field];
  }), `${key}:${field}`));
}

const baseline = ({ fixed: { models: { native: { values: v } } } }) =>
  ({ completed: v.completed, inspectionHours: v.deliveredHours });
const adopted = ({ endogenous: { values: v } }) => ({ completed: v.reviewEvents, inspectionHours: v.reviewInspectionHours });

function byArm(rows) {
  const key = rows[0].arm;
  const mechanisms = byKey(Object.keys(rows[0].fixed.mechanisms), name =>
    differences(rows, `${key}:${name}`, r => r.fixed.mechanisms[name], baseline));
  const paired = rows.map(({ fixed: { aggregate: a } }) => ({
    indivisibleMinusFluid: a.indivisibleCompleted - a.fluidCompleted,
    quantizationBySize: (a.largeRoundedCompleted - a.largeExactCompleted) - (a.smallRoundedCompleted - a.smallExactCompleted),
  }));
  return {
    fixed: describe(rows, r => r.fixed.models.native, `${key}:fixed`),
    adoption: describe(rows, r => r.endogenous, `${key}:adoption`),
    byComplexity: byKey([1, 2], size => summarize(rows.map(({ fixed }) => {
      const batch = fixed.rows.filter(r => r.complexity === size);
      const attempts = fixed.models.native.service.attempts.filter(a => a.size === size);
      return { offered: batch.length, assigned: attempts.length, completed: attempts.filter(a => a.verdict).length,
        inspectionHoursPerAdmission: ratio(total(attempts, "inspectionSeconds"), HOUR * batch.length) };
    }), `${key}:size:${size}`)),
    byRepository: byKey(rows[0].fixed.dedicated.map(c => c.repository), repo => summarize(rows.map(({ fixed }) => {
      const { nativeCompleted, fluid, onsite, eligibleHours } = fixed.dedicated.find(c => c.repository === repo);
      return { nativeCompleted, fluid, onsite, eligibleHours };
    }), `${key}:${repo}`)),
    pools: byKey(["twin", "portfolio"], model => summarize(rows.map(({ fixed }) => {
      const v = fixed.models[model].values;
      return { chargedHours: v.deliveredHours, throughput: ratio(v.completed, v.eligibleHours),
        saturation: ratio(v.requestedHours, v.eligibleHours), unfinishedHours: v.unfinishedHours,
        inspectionSupply: null, utilization: null, verificationThroughput: null };
    }), `${key}:${model}`)),
    mechanisms, aggregate: summarize(rows.map(r => r.fixed.aggregate), `${key}:aggregate`),
    interactions: {
      ...summarize(paired, key),
      preparationByComplexity: interaction(rows, `${key}:preparation`, ({ fixed: { mechanisms: m } }) =>
        [m.largeNoPreparation, m.smallNoPreparation, m.large, m.small]),
      transitBySchedule: interaction(rows, `${key}:schedule`, r => {
        const m = r.fixed.mechanisms;
        return [m.splitNoTransit, m.split, m.noTransit, baseline(r)];
      }),
    },
    approximation: byKey(["shared", "dedicated"], policy => {
      const cells = rows.map(r => policy === "shared" ? [r.fixed.approximation] : r.fixed.dedicated);
      return { laneComparisons: cells[0].reduce((n, c) => n + c.laneComparisons, 0),
        error: byKey(["fluid", "indivisible", "onsite"], model => pairedDifference(
          cells.map(c => total(c, model)), cells.map(c => total(c, "nativeCompleted")), .25, `${key}:${policy}`)) };
    }),
  };
}

export function reviewerServiceReport(rows) {
  for (const row of rows) audit(row);
  const access = rows.filter(r => r.arm === "B");
  const arms = group(rows, r => r.arm, byArm);
  const attention = byKey(Object.keys(attentionProbes), name => ({
    ...differences(access, name, r => r.endogenous.attention[name], adopted),
    exposedSeeds: access.filter(r => Object.keys(attentionProbes[name]).every(k => r.endogenous.attention[name].exposure[k])).length,
  }));
  const policies = compareConvergence(rows.flatMap(r => {
    const { aggregate: a, mechanisms: m, approximation: p } = r.fixed;
    const cells = { fluid: a.fluidCompleted, indivisible: a.indivisibleCompleted, onsite: p.onsite,
      native: p.nativeCompleted, noTransit: m.noTransit.completed };
    return Object.entries(cells).map(([model, completed]) => ({ seed: r.seed, arm: r.arm,
      model, mode: "fixed", digest: r.fixed.digest, values: { completed } }));
  }), { completed: { tolerance: .25, direction: "higher" } });
  const { byModel, comparisons } = policies.metrics.completed;
  const divisibility = comparisons.find(c => c.reference === "fluid" && c.candidate === "indivisible");
  return { arms, attention,
    cognitionByInterruption: interaction(access, "attention", r => {
      const a = r.endogenous.attention;
      return [a.both, a.noCognitive, a.noInterruption, adopted(r)];
    }),
    divisibilityByStaffing: { low: divisibility.effects["C-A"], high: divisibility.effects["D-B"] },
    rankings: byKey(Object.keys(byModel), m => byModel[m].ranking), reversals: policies.reversals,
    interpretation: "Cognitive limits overlap preparation or recovery. Aggregate charges are not measured inspection. Verification throughput counts uncensored repair verification outcomes, not approvals. Missing exposures do not identify a mechanism." };
}
