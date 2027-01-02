import { isDeepStrictEqual as same } from "node:util";
import { arms, observationProtocol, resolveTreatment } from "../engine/adoption-treatment.js";
import { twinReviewService } from "../engine/enterprise-twin.js";
import { mean, sum } from "../engine/experiment-statistics.js";
import { availableSeconds, DAY, HOUR, nextAvailabilityChange, onDuty, WORK_START } from "../engine/playbooks/calendar.js";
import { expected, minutes, STARTERS } from "../engine/playbooks/manifest.js";
import { reconcileReviewerTime } from "../engine/playbooks/reviewer-occupation.js";
import { calibrationPanels, development } from "./adoption-calibration.mjs";
import { productionMetrics } from "./adoption-production.mjs";
import { queueMetrics } from "./adoption-queues.mjs";

const panels = ["native", "specialist", "shared", "cross-trained", "drain", "sustained", "implementation"];
const review = STARTERS.find(p => p.id === "town.review").contributes.find(c => c.id === "review").rule.model;
const inspection = expected(minutes(review, "work")) / 100 / 60;
const preparation = expected(minutes(review, "startDelay")) / 100 / 60;
const by = (keys, fn) => Object.fromEntries(keys.map(k => [k, fn(k)]));
const difference = (a, b) => by(Object.keys(a), k => a[k] === null || b[k] === null ? null : a[k] - b[k]);
const average = rows => by(Object.keys(rows[0]), k => rows.some(r => r[k] === null) ? null : mean(rows.map(r => r[k])));

// Earliest free lane in shift time, as in convergence-aggregate's batch
// comparison, but accounting for staggered releases and eligibility.
function replay({ ready, cutoff, quote }, roster, { setup = 0, separate = false, heterogeneous = false,
  restricted = false, normalize = false, priority = null }) {
  const lanes = (separate ? roster : [null]).map(actor => ({ actor, free: 0, queue: [] }));
  const knownMean = mean(ready.flatMap(r => r.assignedQuote === null ? [] : [r.assignedQuote]));
  const jobs = ready.map(request => {
    const { at, domain, owner, assignedQuote } = request;
    const price = heterogeneous && assignedQuote !== null ? assignedQuote * (normalize ? quote / knownMean : 1) : quote;
    const job = { ready: at / HOUR, hours: price + setup, price, start: null };
    const release = availableSeconds(at, null) / HOUR;
    const eligible = restricted ? lanes.filter(l => l.actor.id !== owner && l.actor.domains.includes(domain)) : lanes;
    if (eligible.length) {
      const lane = eligible.reduce((a, b) => a.free <= b.free ? a : b);
      lane.free = Math.max(lane.free, release) + job.hours;
      if (priority) job.priority = priority(lane.actor, request, roster);
      lane.queue.push(job);
    }
    return job;
  });
  // Never spend the morning's fluid budget on an afternoon release.
  const times = new Set([WORK_START, cutoff, ...ready.map(r => r.at)]);
  for (let t = WORK_START; t < cutoff; t = nextAvailabilityChange(t, null)) times.add(t);
  let start = WORK_START;
  for (const end of [...times].sort((a, b) => a - b)) {
    if (onDuty(start, null)) for (const { queue } of lanes) {
      const active = queue.filter(j => j.hours && j.ready <= start / HOUR);
      // Rerank only waiting work in this lane. A release or shift change
      // must not displace a job already in setup or inspection.
      if (priority) active.sort((a, b) =>
        Number(a.start === null) - Number(b.start === null) || b.priority - a.priority);
      for (const slice of twinReviewService(active, start / HOUR, end / HOUR, separate ? 1 : roster.length))
        slice.item.start ??= slice.wallStart;
    }
    start = end;
  }
  const completed = jobs.filter(j => j.hours < 1e-9);
  const partialInspectionHours = sum(jobs.filter(j => j.hours >= 1e-9).map(j => Math.max(0, j.price - j.hours)));
  const metrics = {
    verdictRevisions: completed.length, partialInspectionHours,
    reviewInspectionHours: partialInspectionHours + sum(completed.map(j => j.price)),
    unstartedReadyRevisions: jobs.filter(j => j.start === null).length,
    firstAssignmentWaitHours: sum(jobs.map(j => (j.start ?? cutoff / HOUR) - j.ready)),
  };
  return { metrics, starts: jobs.map(j => j.start) };
}

const prepared = { separate: true, heterogeneous: true, restricted: true, setup: preparation };
const laws = {
  fluid: {},
  indivisible: { separate: true },
  heterogeneous: { separate: true, heterogeneous: true, normalize: true },
  realizedPrices: { separate: true, heterogeneous: true },
  qualified: { separate: true, heterogeneous: true, restricted: true },
  withPreparation: prepared,
  newestReady: { ...prepared, priority: (_, { at }) => at },
  pooledExpertiseFirst: { ...prepared, priority: (_, { domain }, roster) =>
    mean(roster.filter(a => a.domains.includes(domain)).map(a => a.skills[domain])) },
  expertiseFirst: { ...prepared, priority: (actor, { domain }) => actor.skills[domain] },
};
const queueReferences = { newestReady: "withPreparation", pooledExpertiseFirst: "withPreparation",
  expertiseFirst: "pooledExpertiseFirst" };

function readiness(row) {
  const tasks = new Map(row.demand.flat().map(([id, owner, domain]) => [id, { domain, owner }]));
  const pulls = new Map(row.tasks.assessments.map(a => [a.pull, tasks.get(a.target)]));
  const attempts = new Map(row.attempts.map(a => [`${a.requestKey}/${a.attempt}`, a]));
  const revisions = new Map(row.revisions.map(r => [r.key, r]));
  const cutoff = row.labor.window.cutoffSeconds;
  return row.verificationDemand.requests.filter(r => r.readyAt !== null).map(r => {
    const revision = revisions.get(r.requestKey);
    const [pull] = JSON.parse(r.requestKey);
    const task = pulls.get(pull);
    const at = r.readyAt;
    const first = r.attempts.toSorted((a, b) => a.assignedAt - b.assignedAt)[0];
    const receipt = attempts.get(`${r.requestKey}/${first?.attempt}`);
    const end = first?.assignedAt ?? (r.status === "open" ? cutoff : revision?.obligations[0].terminatedAt);
    if (!task || revision?.readyAt !== at || !Number.isFinite(at) || !Number.isFinite(end) ||
        at < WORK_START || at > end || end > cutoff ||
        first?.demandSeconds !== receipt?.demandSeconds || first?.assignedAt !== receipt?.assignedAt ||
        first?.status !== receipt?.status || first && !(Number.isFinite(first.demandSeconds) && first.demandSeconds > 0))
      throw new Error("Unmatched review-ready staffing evidence");
    return { ...task, at, end, reviewer: first?.actorId, assignedQuote: first ? first.demandSeconds / HOUR : null,
      verdict: r.attempts.some(a => a.status === "verdict"), removed: !first && r.status !== "open" };
  }).sort((a, b) => a.at - b.at);
}

function observe(row) {
  const q = queueMetrics(row), p = productionMetrics(row);
  const { values: v, organization: o, effective, resolved, verificationDemand, labor } = row;
  reconcileReviewerTime(o);
  const cutoff = labor.window.cutoffSeconds;
  const ready = readiness(row);
  const roster = effective.reviewerIds.map(id => ({ id, domains: effective.reviewerDomains[id],
    skills: row.population[id].skills }));
  const seats = roster.length;
  if (labor.window.sinceSeconds !== WORK_START || cutoff !== WORK_START + resolved.horizonDays * DAY ||
      seats !== resolved.reviewers + (resolved.staffing === "cross-trained" ? effective.authors.length : 0) ||
      q.qualifiedReviewerHours !== seats * availableSeconds(cutoff, null) / HOUR ||
      roster.some(a => a.domains.some(domain => !Number.isFinite(a.skills[domain]))) ||
      row.attempts.some(a => !effective.reviewerDomains[a.actorId]?.includes(a.domain)) ||
      v.merges !== p.cleanMerges + v.defectiveMerges || q.onShiftWaitHours > q.reviewWaitingHours + 1e-8)
    throw new Error("Unreconciled native staffing exposure");
  const firstAssignmentWaitHours = sum(ready.map(r => r.end - r.at)) / HOUR;
  const verdictRevisions = ready.filter(r => r.verdict).length;
  const bypasses = ready.filter(r => r.reviewer && ready.some(older =>
    older.at < r.at && older.end > r.end && older.owner !== r.reviewer &&
    effective.reviewerDomains[r.reviewer].includes(older.domain)));
  const partialInspectionHours = sum(row.attempts.filter(a => a.partial).map(a => a.inspectionSeconds)) / HOUR;
  const inspections = roster.map(({ id }) => sum(row.attempts.filter(a => a.actorId === id).map(a => a.inspectionSeconds)));
  if (partialInspectionHours !== v.partialInspectionHours || sum(inspections) / HOUR !== q.reviewInspectionHours)
    throw new Error("Unmatched partial inspection evidence");
  const quote = resolved.reviewEffort === "fixed" ? resolved.minutes / 60 : inspection;
  const metrics = {
    submissions: p.submissions, repairRevisions: p.repairRevisions, readyRevisions: ready.length,
    laterReadyAssignedFirst: bypasses.length,
    inspectionFragments: verificationDemand.inspectionRuns - verificationDemand.inspectedPairs,
    eligibleRevisions: q.eligibleRevisions, offeredRevisions: q.offeredRevisions, assignedRevisions: q.assignedRevisions,
    unassignedSeats: q.unassignedSeats, cutoffCensoredSeats: q.cutoffCensoredSeats,
    unstartedReadyRevisions: q.unstartedReadyRevisions, removedBeforeAssignment: ready.filter(r => r.removed).length,
    unknownReadyQuotes: ready.filter(r => r.assignedQuote === null).length, unassignedEffortHours: null,
    partialAttempts: q.partialAttempts, assignedQuoteHours: q.assignedQuoteHours,
    partialInspectionHours, verdictOnlyInspectionHours: q.reviewInspectionHours - partialInspectionHours,
    inspectingReviewers: inspections.filter(t => t > 0).length,
    inspectionHHI: sum(inspections) ? sum(inspections.map(t => (t / sum(inspections)) ** 2)) : null,
    reviewWaitingHours: q.reviewWaitingHours, firstAssignmentWaitHours,
    offShiftWaitHours: q.reviewWaitingHours - q.onShiftWaitHours, competingAssignmentHours: q.competingAssignmentHours,
    ciPrerequisiteHours: q.ciPrerequisiteHours, contributorExclusionHours: q.contributorExclusionHours,
    missingQualificationHours: (verificationDemand.onShiftBlockerSeconds["missing-qualification"] ?? 0) / HOUR,
    qualifiedReviewerHours: q.qualifiedReviewerHours, reviewerOtherHours: q.reviewerOtherHours,
    reviewerIdleHours: q.reviewerIdleHours, reviewerBlockedHours: q.reviewerBlockedHours,
    reviewPreparationHours: q.reviewPreparationHours, reviewContextHours: q.reviewContextHours,
    reviewTravelAndOverheadHours: (o.travelSeconds + o.overheadSeconds) / HOUR,
    allocatedInspectionHours: q.reviewAllocatedInspectionHours, reviewInspectionHours: q.reviewInspectionHours,
    reviewInterruptions: q.reviewInterruptions, reviewerSaturation: q.reviewerSaturation,
    extraPeerInspectionHours: v.extraPeerInspectionHours, extraPeerRepairHours: v.extraPeerRepairHours,
    authorInspectionHours: v.authorInspectionHours, reinspectionHours: v.reinspectionHours,
    verdictRevisions, merges: v.merges, introducedDefects: p.introducedDefects,
    defectiveMerges: v.defectiveMerges, cleanMerges: p.cleanMerges, unfinishedDemand: p.unfinishedDemand,
    dayFourSeats: q.dayFourSeats, dayFourSeatsCompleted: q.dayFourSeatsCompleted,
    dayFourSeatsRemaining: q.dayFourSeatsRemaining, additionalSeats: q.additionalSeats,
  };
  if (Object.values(metrics).some(v => v !== null && !Number.isFinite(v))) throw new Error("Missing staffing metrics");
  return { metrics, ready, roster, cutoff, quote };
}

export function staffingPair(base, staffed) {
  if (base.seed !== staffed.seed || arms.indexOf(staffed.arm) !== arms.indexOf(base.arm) + 4 ||
      !same(base.inputs, staffed.inputs)) throw new Error("Unmatched staffing pair");
  const low = observe(base), high = observe(staffed);
  const delta = difference(high.metrics, low.metrics);
  const onTape = roster => by(Object.keys(laws), k => replay(low, roster, laws[k]));
  const baseTape = onTape(low.roster), staffedTape = onTape(high.roster);
  const fixed = by(Object.keys(laws), k => difference(staffedTape[k].metrics, baseTape[k].metrics));
  const changedStarts = tape => by(Object.keys(queueReferences), law => {
    const before = tape[queueReferences[law]].starts;
    return tape[law].starts.filter((at, i) => at === null || before[i] === null ?
      at !== before[i] : Math.abs(at - before[i]) > 1e-9).length;
  });
  const changedIntake = difference(replay(high, high.roster, laws.withPreparation).metrics,
    staffedTape.withPreparation.metrics);
  const observed = by(Object.keys(fixed.fluid), k => delta[k]);
  const fixedIntakeResidual = difference(observed, fixed.withPreparation);
  const inspectionResidual = by(Object.keys(fixed), k => delta.reviewInspectionHours - fixed[k].reviewInspectionHours);
  const excludingPartialResidual = by(Object.keys(fixed), k =>
    delta.verdictOnlyInspectionHours - (fixed[k].reviewInspectionHours - fixed[k].partialInspectionHours));
  return Object.assign({ base: low.metrics, staffed: high.metrics, delta,
    baseStartsChanged: changedStarts(baseTape), staffedStartsChanged: changedStarts(staffedTape),
    changedIntake, fixedIntakeResidual, residual: difference(fixedIntakeResidual, changedIntake),
    inspectionResidual, excludingPartialResidual }, fixed);
}

/** Development-only structural checks. Never estimate a price from completed service. */
export function staffing(input) {
  const { specs } = calibrationPanels();
  const common = new Map();
  const cells = by(panels, name => {
    const rows = input[name], map = new Map();
    if (!Array.isArray(rows) || rows.length !== arms.length * development.length)
      throw new Error(`Incomplete staffing panel: ${name}`);
    for (const row of rows) {
      const { arm, seed, requested, resolved, inputs, demand } = row;
      const key = `${seed}/${arm}`;
      if (!development.includes(seed) || ![...arms].includes(arm) || map.has(key) ||
          !same(requested, specs[name].arms[arm]) || !same(resolveTreatment(requested), resolved) ||
          row.protocol !== observationProtocol(resolved) || inputs.seed !== seed || !same(inputs.demand, demand) ||
          !same(demand.slice(4).map(d => d.length), name === "drain" ? [0, 0, 0] : name === "sustained" ? [4, 0, 0] : []))
        throw new Error(`Unmatched or duplicate staffing cell: ${name}/${key}`);
      const prefix = { ...inputs, demand: demand.slice(0, 4) };
      if (common.has(seed) && !same(prefix, common.get(seed))) throw new Error(`Unmatched staffing intake: ${name}/${key}`);
      common.set(seed, prefix);
      map.set(key, row);
    }
    return map;
  });
  const effects = by(panels, name => {
    const read = (seed, arm) => cells[name].get(`${seed}/${arm}`);
    const paired = by(["E-A", "F-B", "G-C", "H-D"], contrast => {
      const samples = development.map(seed => staffingPair(read(seed, contrast[2]), read(seed, contrast[0])));
      const errors = by(Object.keys(laws), law => samples.map(s => difference(
        by(Object.keys(s[law]), k => s.delta[k]), s[law])));
      const means = by(Object.keys(samples[0]), k => average(samples.map(s => s[k])));
      const fixedIntakeMAE = by(Object.keys(laws), law => by(Object.keys(errors[law][0]), k =>
        mean(errors[law].map(e => Math.abs(e[k])))));
      const queueAblations = by(Object.keys(queueReferences), law => {
        const reference = queueReferences[law];
        return { reference, baseStartsChanged: means.baseStartsChanged[law],
          staffedStartsChanged: means.staffedStartsChanged[law], effectChange: difference(means[law], means[reference]),
          nativeMinusReplay: average(errors[law]), maeChange: difference(fixedIntakeMAE[law], fixedIntakeMAE[reference]) };
      });
      return { ...means, fixedIntakeMAE, queueAblations,
        residualsBySeed: samples.map(s => s.residual) };
    });
    return { paired,
      sampledInteraction: difference(paired["F-B"].delta, paired["E-A"].delta),
      fixedInteraction: difference(paired["H-D"].delta, paired["G-C"].delta) };
  });
  const ablations = by(panels.slice(1), name => {
    const reference = name === "sustained" ? "drain" : "native";
    return { reference, staffingEffectChange: by(Object.keys(effects.native.paired), k =>
      difference(effects[name].paired[k].delta, effects[reference].paired[k].delta)) };
  });
  return { protocol: "structural-staffing/v1", status: "development-only", seeds: [...development],
    twin: { sampledUnitHours: inspection, setupHours: preparation, residual: "native minus prepared lane staffing change",
      unassignedPrice: "unit scenario only; actual unassigned effort unknown" },
    effects, ablations };
}
