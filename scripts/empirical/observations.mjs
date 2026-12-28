import { CLASSES } from "../../src/engine/random-recipe.js";
import { classify } from "../scan-town.mjs";
import { counts, mean, pearson, ratio, sum } from "../policy/statistics.mjs";

const hour = 3600000, day = 24 * hour;
const count = n => Number.isSafeInteger(n) && n >= 0;
const time = value => typeof value === "string" ? Date.parse(value) : NaN;

function midnight(value) {
  const ms = time(value);
  if (!Number.isFinite(ms) || ms % day || !/^\d{4}-\d\d-\d\d(?:T00:00:00(?:\.000)?Z)?$/.test(value) ||
      new Date(ms).toISOString().slice(0, 10) !== value.slice(0, 10)) throw Error("Expected a UTC calendar day");
  return ms;
}

export function correlation(rows, x, y) {
  const pairs = rows.filter(row => row[x] != null && row[y] != null);
  return { n: pairs.length, r: pearson(pairs.map(row => row[x]), pairs.map(row => row[y])) };
}

function reviewSample(pull, created, stop, end, outcome) {
  const missing = { review: "missing", reviewHours: null, reviewers: null };
  if (!Array.isArray(pull.reviews)) return missing;
  const reviewers = new Set();
  let first = Infinity;
  for (const row of pull.reviews) {
    if (row.state === "PENDING") continue;
    const at = time(row.submitted_at);
    if (at < created || at > stop || at >= end) continue;
    if (!Number.isFinite(at) || !row.user?.id || !pull.user?.id) return missing;
    if (row.user.id === pull.user.id) continue;
    reviewers.add(row.user.id);
    first = Math.min(first, at);
  }
  if (first < Infinity) return { review: "observed", reviewHours: (first - created) / hour, reviewers: reviewers.size };
  const review = outcome === "unknown" ? "missing" : outcome === "censored" ? "censored" : "none";
  return { review, reviewHours: null, reviewers: 0 };
}

function pullSample(pull, created, end) {
  const merged = time(pull.merged_at), closed = time(pull.closed_at);
  const missing = (pull.closed_at != null && !Number.isFinite(closed)) ||
    (pull.merged_at != null && !Number.isFinite(merged)) || closed < created || merged < created;
  let outcome = "unknown", stop = end;
  if (!missing && merged < end) {
    outcome = "merged";
    stop = merged;
  } else if (!missing && closed < end) {
    outcome = pull.merged_at === null || pull.merged === false ? "closed" : "unknown";
    stop = closed;
  } else if (!missing && (pull.state === "open" || closed >= end || merged >= end ||
      (pull.closed_at === null && pull.state !== "closed"))) outcome = "censored";
  const { additions, deletions, commits } = pull;
  // Current REST snapshots can contain edits from beyond the observation window.
  const snapshot = !(time(pull.updated_at) >= end);
  const lines = snapshot && count(additions) && count(deletions) ? additions + deletions : null;
  const actual = snapshot && count(pull.revisions);
  const revisions = actual ? pull.revisions : snapshot && count(commits) && commits > 0 ? commits - 1 : null;
  return { lines, revisions, revisionProxy: !actual && revisions !== null, outcome,
    merged: outcome === "merged" ? 1 : outcome === "closed" ? 0 : null,
    ageHours: outcome === "unknown" ? null : (stop - created) / hour,
    ...reviewSample(pull, created, stop, end, outcome), stop };
}

function runSample(run, created, end) {
  const started = time(run.run_started_at), finished = time(run.updated_at);
  const censored = finished >= end || started >= end || (run.status && run.status !== "completed");
  const complete = !censored && finished >= created && !!run.conclusion;
  const failed = !complete ? null : run.conclusion === "success" ? 0 :
    ["failure", "timed_out", "startup_failure"].includes(run.conclusion) ? 1 : null;
  return { status: censored ? "censored" : complete ? "completed" : "missing", failed,
    durationMinutes: complete && started >= created && started <= finished ? (finished - started) / 60000 : null,
    retries: !censored && count(run.run_attempt) && run.run_attempt > 0 ? run.run_attempt - 1 : null };
}

// One repository, creation cohort [start, end). Keep paired samples, never REST records or actor keys.
export function observe({ start, end, issues = null, pulls = null, runs = null }) {
  const from = midnight(start), until = midnight(end);
  if (until <= from) throw Error("Expected a positive observation window");
  const index = ms => Math.floor((ms - from) / day);
  const daily = Array.from({ length: index(until) }, () => ({ issues: 0, pulls: 0, merges: 0, backlog: 0 }));
  const activity = Object.fromEntries(CLASSES.map(kind => [kind, { issues: 0, pulls: 0 }]));
  const people = new Map(), samples = [], workflows = [], arrivals = {}, coverage = {};
  for (const [source, rows] of Object.entries({ issues, pulls, runs })) {
    if (rows != null && !Array.isArray(rows)) throw Error(`Expected a list of ${source}`);
    const stats = coverage[source] = { available: rows != null, missingCreation: 0, outside: 0, included: 0 };
    const times = [];
    for (const row of rows ?? []) {
      const created = time(row.created_at);
      if (!Number.isFinite(created)) { stats.missingCreation++; continue; }
      if (created < from || created >= until) { stats.outside++; continue; }
      stats.included++;
      const d = index(created);
      if (source === "runs") {
        workflows.push({ day: d, ...runSample(row, created, until) });
        continue;
      }
      times.push(created);
      daily[d][source]++;
      const kind = classify(row.user), id = row.user?.id;
      activity[kind][source]++;
      if (count(id) && id > 0) {
        if (!people.has(id)) people.set(id, { kind, issues: 0, pulls: 0, total: 0 });
        const actor = people.get(id);
        actor[source]++;
        actor.total++;
      }
      if (source === "issues") continue;
      const { stop, ...sample } = pullSample(row, created, until);
      samples.push({ day: d, kind, ...sample });
      // Accumulate deltas so a PR closed on its creation day never enters the end-of-day stock.
      if (stop < until || sample.outcome === "censored") daily[d].backlog++;
      if (stop < until) daily[index(stop)].backlog--;
      if (sample.merged) daily[index(stop)].merges++;
    }
    if (source !== "runs") {
      times.sort((a, b) => a - b);
      arrivals[source] = { dailyCounts: rows == null ? null : counts(daily.map(row => row[source])),
        gapsMinutes: times.slice(1).map((at, i) => (at - times[i]) / 60000),
        utcHours: counts(times.map(at => new Date(at).getUTCHours())),
        utcWeekdays: counts(times.map(at => new Date(at).getUTCDay())) };
    }
  }
  for (let i = 1; i < daily.length; i++) daily[i].backlog += daily[i - 1].backlog;
  for (const row of daily) {
    if (issues == null) row.issues = null;
    if (pulls == null) row.pulls = row.merges = row.backlog = null;
  }
  const authors = [...people.values()].sort((a, b) => b.total - a.total);
  const total = sum(authors.map(a => a.total));
  const resolved = samples.map(p => p.merged).filter(value => value !== null);
  const decided = workflows.map(run => run.failed).filter(value => value !== null);
  Object.assign(coverage.pulls, {
    outcomes: counts(samples.map(p => p.outcome)), reviews: counts(samples.map(p => p.review)),
    missingLines: samples.filter(p => p.lines === null).length,
    missingRevisions: samples.filter(p => p.revisions === null).length,
    revisionProxies: samples.filter(p => p.revisionProxy).length,
  });
  Object.assign(coverage.runs, {
    statuses: counts(workflows.map(run => run.status)),
    missingDurations: workflows.filter(run => run.durationMinutes === null).length,
    missingRetries: workflows.filter(run => run.retries === null).length,
  });
  return { daily, arrivals, coverage, activity,
    latency: samples.map(p => p.reviewHours).filter(value => value !== null),
    collaboration: samples.map(p => p.reviewers).filter(value => value !== null),
    contributions: authors.map(a => a.total),
    contributors: { authors, unattributed: samples.length + coverage.issues.included - total,
      topShare: ratio(authors[0]?.total, total), hhi: total ? sum(authors.map(a => (a.total / total) ** 2)) : null },
    pulls: samples, mergeProbability: mean(resolved), resolved: resolved.length,
    ci: { runs: workflows, failureRate: mean(decided), decided: decided.length },
    correlations: { issuesPulls: correlation(daily, "issues", "pulls"),
      linesReview: correlation(samples, "lines", "reviewHours"), linesMerged: correlation(samples, "lines", "merged"),
      revisionsReview: correlation(samples, "revisions", "reviewHours"),
      durationRetries: correlation(workflows, "durationMinutes", "retries") },
    limitations: [
      "Creation cohort only; backlog excludes carry-in and unknown close times. Reopen intervals are not reconstructed.",
      "Visible records only; retention, pagination and detail sampling can bias distributions. Correlations use complete pairs.",
      "Merge probability conditions on resolved pulls, favoring fast decisions. Review is first submitted non-author review.",
      "Snapshot sizes and commits omit known post-window updates. Revision proxies count commits beyond the first, not pushes.",
      "CI uses latest attempt start to last update; failures exclude cancellations and neutral results from the denominator.",
      "Actor type is a heuristic. Concentration covers identifiable authors of issues and pulls only.",
    ] };
}
