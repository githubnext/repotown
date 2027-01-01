import { isDeepStrictEqual as same } from "node:util";
import { wasserstein } from "../../scripts/empirical/validation.mjs";
import { variance } from "../../scripts/policy/statistics.mjs";
import { arms, observationProtocol, resolveTreatment } from "../engine/adoption-treatment.js";
import { bootstrap, group, mean, ratio, sum } from "../engine/experiment-statistics.js";
import { minPairedSeeds } from "../engine/paired-difference.js";
import { DAY, HOUR } from "../engine/playbooks/calendar.js";
import { canonical } from "../engine/util.js";
import { queueMetrics } from "./adoption-queues.mjs";

// Public GitHub GraphQL, 2026-11-02 UTC onward. See spec/empirical/adoption-congestion.md.
// Only aggregate counts; the four-day windows are prefixes, not independent samples.
const latencyBounds = [1, 4, 8, 24, 48, 96, 168];
const historicalPercent = 81;
const benchmarks = [
  { repo: "cli/cli", daily: [5, 10, 0, 7], burstiness: .447162, latency: [2, 1, 0, 2, 0, 0, 0],
    participants: [17, 5, 0], extraHeads: [5, 0, 0], meanOutstanding: 4.603912, censored: 15,
    reviewers: 3, verdicts: 6, reviewerHHI: .333333 },
  { repo: "cli/cli", daily: [5, 10, 0, 7, 7, 1, 0], burstiness: .416163, latency: [3, 2, 0, 10, 0, 0, 0],
    participants: [15, 15, 0], extraHeads: [15, 0, 0], meanOutstanding: 7.505223, censored: 10,
    reviewers: 3, verdicts: 16, reviewerHHI: .59375 },
  { repo: "expressjs/express", daily: [5, 0, 0, 1], burstiness: .380431, latency: [0, 0, 0, 0, 0, 0, 0],
    participants: [6, 0, 0], extraHeads: [0, 0, 0], meanOutstanding: .012598, censored: 0,
    reviewers: 0, verdicts: 0, reviewerHHI: null },
  { repo: "expressjs/express", daily: [5, 0, 0, 1, 0, 0, 1], burstiness: .214445, latency: [0, 0, 0, 0, 0, 0, 0],
    participants: [7, 0, 0], extraHeads: [0, 0, 0], meanOutstanding: .012429, censored: 0,
    reviewers: 0, verdicts: 0, reviewerHHI: null },
  { repo: "nodejs/node", daily: [7, 16, 25, 12], burstiness: .069940, latency: [8, 6, 6, 8, 3, 0, 0],
    participants: [29, 16, 15], extraHeads: [30, 1, 0], meanOutstanding: 12.340891, censored: 19,
    reviewers: 22, verdicts: 55, reviewerHHI: .088926 },
  { repo: "nodejs/node", daily: [7, 16, 25, 12, 16, 10, 17], burstiness: .101521, latency: [11, 8, 10, 12, 3, 2, 1],
    participants: [56, 21, 26], extraHeads: [45, 2, 0], meanOutstanding: 20.891381, censored: 41,
    reviewers: 29, verdicts: 92, reviewerHHI: .077032 },
];

function observe(row) {
  const q = queueMetrics(row);
  const { attempts, effective, resolved, values, quality, labor } = row;
  const { sinceSeconds: start, cutoffSeconds: end } = labor.window;
  const pulls = quality?.production?.pulls;
  const verdicts = attempts.filter(a => a.verdictAt !== null);
  const byPull = group(verdicts, a => a.pull, entries => entries);
  const domains = effective.reviewerDomains;
  if (!quality?.lineage || !pulls || pulls.length !== values.submissions || new Set(pulls.map(p => p.pull)).size !== pulls.length ||
      values.openPulls + values.merges !== pulls.length || q.withdrawnSeats ||
      quality.censoring.cutoffSeconds !== end || end - start !== resolved.horizonDays * DAY ||
      verdicts.length !== q.verdicts || attempts.some(a => !domains[a.actorId]?.includes(a.domain) ||
        (a.status === "verdict") !== (a.verdictAt !== null)) ||
      Boolean(resolved.specialist) !== same(domains.eli, ["api"]))
    throw new Error("Unreconciled adoption congestion receipts");

  const daily = Array(resolved.horizonDays).fill(0), times = [];
  const latency = latencyBounds.map(() => 0), participants = [0, 0, 0], extraHeads = [0, 0, 0];
  let outstanding = 0, censored = 0;
  for (const { pull, initialRequestedAt: at } of pulls) {
    const votes = Object.hasOwn(byPull, pull) ? byPull[pull] : [];
    if (!Number.isFinite(at) || at < start || at >= end ||
        votes.some(v => !v.head || !Number.isFinite(v.verdictAt) || v.verdictAt < at || v.verdictAt > end))
      throw new Error("Invalid adoption first-verdict timing");
    times.push(at);
    daily[Math.floor((at - start) / DAY)]++;
    participants[Math.min(2, new Set(votes.map(v => v.actorId)).size)]++;
    const elapsed = (votes.length ? Math.min(...votes.map(v => v.verdictAt)) : end) - at;
    outstanding += elapsed;
    if (!votes.length) {
      censored++;
      continue;
    }
    const bin = latencyBounds.findIndex(h => elapsed < h * HOUR);
    latency[bin < 0 ? latency.length - 1 : bin]++;
    extraHeads[Math.min(2, new Set(votes.map(v => v.head)).size - 1)]++;
  }
  if (sum(latency) !== Object.keys(byPull).length || censored > values.openPulls)
    throw new Error("Unmatched adoption verdicts");
  times.sort((a, b) => a - b);
  const gaps = times.slice(1).map((at, i) => at - times[i]);
  const average = mean(gaps), sd = gaps.length >= 2 ? Math.sqrt(variance(gaps)) : null;
  const reviews = Object.values(group(verdicts, v => v.actorId, entries => entries));
  return { daily, latency, participants, extraHeads, metrics: {
    submissions: pulls.length, burstiness: sd === null ? null : ratio(sd - average, sd + average),
    meanOutstanding: outstanding / (end - start), censored, reviewers: reviews.length, verdicts: verdicts.length,
    reviewerHHI: verdicts.length ? sum(reviews.map(v => (v.length / verdicts.length) ** 2)) : null,
    repairRevisions: quality.production.repairs, readyBurstiness: q.readyBurstiness, reviewRequests: values.reviewRequests,
    reviewWaitingHours: q.reviewWaitingHours, waitingHoursPerRequest: ratio(q.reviewWaitingHours, values.reviewRequests),
    reviewServiceHours: q.reviewServiceHours, reviewInspectionHours: q.reviewInspectionHours,
    reviewHoursPerDeveloper: row.organization.reviewSeconds / HOUR / Object.keys(row.population).length,
    reviewerSaturation: q.reviewerSaturation, reviewSaturation: q.reviewSaturation,
    qualifiedReviewerHours: q.qualifiedReviewerHours, unassignedSeats: q.unassignedSeats,
    cutoffCensoredSeats: q.cutoffCensoredSeats, cleanMerges: values.cleanMerges, unfinishedDemand: values.unfinishedDemand,
  } };
}

function totalVariation(x, y) {
  const a = sum(x), b = sum(y);
  return a && b ? sum(x.map((n, i) => Math.abs(n / a - y[i] / b))) / 2 : null;
}

function summarize(samples, references) {
  const pooled = key => samples[0][key].map((_, i) => sum(samples.map(s => s[key][i])));
  const latency = pooled("latency"), participants = pooled("participants"), extraHeads = pooled("extraHeads");
  const metrics = Object.fromEntries(Object.keys(samples[0].metrics).map(key => {
    const values = samples.map(s => s.metrics[key]);
    return [key, values.includes(null) ? null : mean(values)];
  }));
  const daily = samples.flatMap(s => s.daily);
  const fit = references.map(ref => ({
    repo: ref.repo, dailyW1: wasserstein(ref.daily, daily),
    burstinessDelta: metrics.burstiness === null ? null : metrics.burstiness - ref.burstiness,
    latencyTV: totalVariation(latency, ref.latency), participantsTV: totalVariation(participants, ref.participants),
    extraHeadsTV: totalVariation(extraHeads, ref.extraHeads),
    meanOutstandingDelta: metrics.meanOutstanding - ref.meanOutstanding,
    reviewerHHIDelta: metrics.reviewerHHI === null || ref.reviewerHHI === null ? null : metrics.reviewerHHI - ref.reviewerHHI,
  }));
  return { metrics, daily, latency, participants, extraHeads, fit };
}

function waiting(pairs) {
  const changes = pairs.map(({ manual, assisted }) => ({
    base: manual.metrics.reviewWaitingHours, delta: assisted.metrics.reviewWaitingHours - manual.metrics.reviewWaitingHours,
  }));
  const difference = xs => mean(xs.map(x => x.delta));
  const percent = xs => ratio(100 * sum(xs.map(x => x.delta)), sum(xs.map(x => x.base)));
  const percentChange = percent(changes);
  const interval = statistic => changes.length < minPairedSeeds ? null :
    bootstrap(changes, "adoption-congestion/v1", 1000, .05, statistic);
  return { nPairs: changes.length, increasing: changes.filter(x => x.delta > 0).length,
    deltaHours: difference(changes), ci95Hours: interval(difference),
    percentChange, ci95Percent: percentChange === null ? null : interval(percent),
    minusHistoricalPercentagePoints: percentChange === null ? null : percentChange - historicalPercent };
}

/** Pair by exact native controls and seed. Never pair by observed reviewer activity or verdict availability. */
export function adoptionCongestion(rows) {
  if (!rows.length) throw new Error("Missing adoption congestion rows");
  const groups = new Map();
  for (const row of rows) {
    const { arm, available, delegation, adopters, interactionStrategy, ...controls } = row.resolved;
    const index = arms.indexOf(arm), assisted = index % 2 === 1;
    if (index < 0 || arm !== row.arm || !same(row.resolved, resolveTreatment(row.requested)) ||
        row.protocol !== observationProtocol(row.resolved) || controls.panel !== "matched" ||
        !controls.testingMode || available !== assisted || !Number.isInteger(row.seed) ||
        delegation !== (assisted ? "delegator" : "manual") || row.inputs.seed !== row.seed ||
        !same(row.inputs.demand, row.demand))
      throw new Error("Invalid matched adoption congestion cell");
    const contrast = `${arms[index | 1]}-${arms[index & ~1]}`;
    const key = canonical({ contrast, controls });
    if (!groups.has(key)) groups.set(key, { contrast, controls, cells: new Map() });
    const { cells } = groups.get(key);
    if (!cells.has(row.seed)) cells.set(row.seed, { inputs: row.inputs });
    const pair = cells.get(row.seed), side = assisted ? "assisted" : "manual";
    if (pair[side] || !same(pair.inputs, row.inputs)) throw new Error("Duplicate or unmatched adoption congestion cell");
    pair[side] = observe(row);
  }
  const contrasts = [...groups.keys()].sort().map(key => {
    const { contrast, controls, cells } = groups.get(key);
    const seeds = [...cells.keys()].sort((a, b) => a - b);
    const pairs = seeds.map(seed => cells.get(seed));
    if (pairs.some(p => !p.manual || !p.assisted)) throw new Error("Incomplete adoption congestion pair");
    const refs = benchmarks.filter(b => b.daily.length === controls.horizonDays);
    // Descriptive baseline overlap only. Keep the unconditional sample even if no seed overlaps.
    const arrivalOverlap = refs.map(ref => {
      const similar = pairs.filter(({ manual: { metrics: m } }) =>
        m.burstiness !== null && Math.abs(m.burstiness - ref.burstiness) <= .2);
      const joint = similar.filter(({ manual }) => wasserstein(ref.daily, manual.daily) <= .25 * Math.max(1, mean(ref.daily)));
      return { repo: ref.repo, burstiness: waiting(similar), burstinessAndVolume: waiting(joint) };
    });
    return { contrast, controls, seeds, manual: summarize(pairs.map(p => p.manual), refs),
      assisted: summarize(pairs.map(p => p.assisted), refs), waiting: waiting(pairs), arrivalOverlap };
  });
  return { protocol: "adoption-congestion/v1", historicalPercent, benchmarks: structuredClone(benchmarks), contrasts };
}
