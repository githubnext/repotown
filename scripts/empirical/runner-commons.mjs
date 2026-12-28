import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calibration } from "../../src/engine/action-resources.js";
import { timestamp } from "../policy/history.mjs";
import { counts, distance, group, mean, ratio } from "../policy/statistics.mjs";
import { correlation } from "./observations.mjs";
import { actionsAttempt, caoAttempt, chains, uasAttempt } from "./recovery.mjs";

const named = s => typeof s === "string" && s.trim() && s === s.trim();
const identity = id => named(id) || Number.isSafeInteger(id) && id > 0;
const terminal = new Set(["success", "failure", "neutral", "cancelled", "timed_out"]);

// Project only job timestamps. A workflow start is not a missing job start.
function jobAttempt(row, attempt, seen) {
  const key = JSON.stringify([attempt.repo, String(row.id)]);
  assert(identity(row.id) && !seen.has(key), "Missing or duplicate job identity");
  seen.add(key);
  assert(identity(row.run_id) && String(row.run_id) === attempt.run && row.run_attempt === attempt.number,
    "Mismatched job attempt");
  const times = [row.created_at, row.runner_eligible_at, row.started_at, row.completed_at]
    .filter(t => t != null).map(timestamp);
  assert(times.every((t, i) => t >= attempt.created && (attempt.finished == null || t <= attempt.finished) &&
    (!i || t >= times[i - 1])), "Invalid job chronology");
  const { created_at, started_at, completed_at, status, conclusion, runner_pool, runner_eligible_at } = row;
  const decided = status === "completed" && terminal.has(conclusion);
  const timing = calibration([{ created_at, started_at, completed_at, status: decided ? status : null, conclusion }]);
  return { pool: runner_pool, skipped: status === "completed" && conclusion === "skipped",
    cancelled: decided ? Number(conclusion === "cancelled") : null,
    duration: timing.samples[0] ?? null, censored: timing.censored,
    queue: timing.queue[0] ?? null, eligible: runner_eligible_at && started_at ?
      (timestamp(started_at) - timestamp(runner_eligible_at)) / 1000 : null };
}

function project({ run, workflowClass, changedFiles, jobs, total_count, uas, cao }, authorized, seen) {
  assert(named(workflowClass) && Array.isArray(jobs) && Number.isSafeInteger(total_count) &&
    total_count >= jobs.length, "Expected workflow class and paginated job count");
  assert(changedFiles == null || Number.isSafeInteger(changedFiles) && changedFiles >= 0, "Invalid workload");
  const created = timestamp(run.created_at);
  const attempt = { ...actionsAttempt(run), created };
  assert(named(attempt.repo) && identity(run.id), "Invalid run identity");
  attempt.repo = attempt.repo.toLowerCase();
  assert(created <= attempt.started, "Invalid workflow chronology");
  assert(authorized === true || uas == null && cao == null, "GH-AW lineage requires authorization");
  const evidence = [uas != null && uasAttempt(uas), cao != null && caoAttempt(cao)].filter(Boolean);
  for (const a of evidence) {
    assert(a.repo.toLowerCase() === attempt.repo && a.run === attempt.run && a.number === attempt.number,
      "Mismatched GH-AW attempt");
    assert(a.started >= created && (attempt.finished == null || (a.finished ?? a.started) <= attempt.finished),
      "GH-AW evidence outside run");
  }
  const roots = [uas?.find(e => e.type === "workflow.info")?.data.rootObjective, cao?.["root-objective"]]
    .filter(v => v != null);
  assert(roots.every(identity) && new Set(roots.map(String)).size <= 1, "Inconsistent GH-AW objective");
  return { ...attempt, workflowClass, changedFiles, truncated: total_count !== jobs.length,
    jobs: jobs.map(row => jobAttempt(row, attempt, seen)),
    uas: uas != null, cao: cao != null, root: roots.length ? String(roots[0]) : null,
    superseded: evidence.some(a => a.superseded) };
}

function fitClass(runs) {
  const attempts = runs.flatMap(r => r.attempts);
  const jobs = attempts.flatMap(a => a.jobs).filter(j => !j.skipped);
  const first = runs.map(r => {
    const a = r.attempts[0], active = a.jobs.filter(j => !j.skipped);
    return { changedFiles: a.changedFiles, fanOut: active.length, retries: r.attempts.length - 1,
      duration: mean(active.map(j => j.duration).filter(v => v != null)) };
  });
  const samples = jobs.map(j => j.duration).filter(v => v != null);
  const censored = jobs.filter(j => j.censored).length;
  const decided = jobs.filter(j => j.cancelled != null);
  return { runs: runs.length, attempts: attempts.length, jobs: jobs.length,
    lineage: { uas: attempts.filter(a => a.uas).length, cao: attempts.filter(a => a.cao).length,
      linked: attempts.filter(a => a.uas || a.cao).length, superseded: attempts.filter(a => a.superseded).length },
    durationSeconds: { samples, censored, missing: jobs.length - samples.length - censored },
    observedQueueSeconds: jobs.map(j => j.queue).filter(v => v != null),
    eligibleWaitSeconds: jobs.map(j => j.eligible).filter(v => v != null),
    fanOut: attempts.map(a => a.jobs.filter(j => !j.skipped).length),
    cancellation: { decided: decided.length, rate: mean(decided.map(j => j.cancelled)) },
    retries: first.map(r => r.retries), retryRate: ratio(first.filter(r => r.retries).length, runs.length),
    correlations: { fanOutDuration: correlation(first, "fanOut", "duration"),
      fanOutRetries: correlation(first, "fanOut", "retries"), filesFanOut: correlation(first, "changedFiles", "fanOut"),
      filesDuration: correlation(first, "changedFiles", "duration") } };
}

function validate(reference, observed) {
  const { runs, attempts, jobs, correlations } = observed;
  if (!reference) return { runs, attempts, jobs, abstain: "unseen workflow class" };
  const error = (a, b) => a == null || b == null ? null : Math.abs(a - b);
  const shift = (a, b) => {
    const d = distance(a, b);
    assert("wasserstein" in d);
    return d.wasserstein;
  };
  return { runs, attempts, jobs, wasserstein: {
    durationSeconds: shift(reference.durationSeconds.samples, observed.durationSeconds.samples),
    observedQueueSeconds: shift(reference.observedQueueSeconds, observed.observedQueueSeconds),
    eligibleWaitSeconds: shift(reference.eligibleWaitSeconds, observed.eligibleWaitSeconds),
    fanOut: shift(reference.fanOut, observed.fanOut), retries: shift(reference.retries, observed.retries) },
    cancellationError: error(reference.cancellation.rate, observed.cancellation.rate),
    retryRateError: error(reference.retryRate, observed.retryRate),
    correlationErrors: Object.fromEntries(Object.entries(correlations).map(([k, v]) =>
      [k, error(reference.correlations[k].r, v.r)])) };
}

export function calibrateRunnerCommons({ attempts, design }) {
  const { provenance, pools, repositories, cutoff, authorizedLineage } = design;
  assert(named(provenance) && [pools, repositories].every(a => Array.isArray(a) && a.length && a.every(named)),
    "Expected provenance, runner pool and repository holdouts");
  const at = timestamp(cutoff), external = new Set(repositories.map(repo => repo.toLowerCase()));
  const seen = new Set(), excluded = [], train = [], held = { pools: [], repositories: [], later: [] };
  const runs = chains(attempts.map(row => project(row, authorizedLineage, seen)));
  // Keep retries and, where explicitly linked, sibling runs on the same side of every split.
  const objectives = group(runs, r => {
    const roots = new Set(r.attempts.map(a => a.root).filter(Boolean));
    assert(roots.size <= 1, "Inconsistent GH-AW objective across retries");
    return JSON.stringify(roots.size ? [r.repo, "objective", ...roots] : [r.repo, "run", r.run]);
  }, rows => rows);
  for (const rows of Object.values(objectives)) {
    const all = rows.flatMap(r => r.attempts);
    for (const r of rows) {
      r.workflowClass = r.attempts[0].workflowClass;
      assert(r.attempts.every(a => a.workflowClass === r.workflowClass), "Workflow class changed across retries");
    }
    const jobs = all.flatMap(a => a.jobs);
    const later = all.every(a => a.created >= at);
    const reason = rows.some(r => !r.complete) ? "incomplete" : all.some(a => a.truncated) ? "truncated" :
      jobs.some(j => !j.skipped && !named(j.pool)) ? "unknownPool" :
      !later && all.some(a => a.finished >= at) ? "crossingCutoff" : null;
    if (reason) { excluded.push(...rows.map(() => reason)); continue; }
    const pool = jobs.some(j => pools.includes(j.pool)), repository = external.has(rows[0].repo);
    if (pool) held.pools.push(...rows);
    if (repository) held.repositories.push(...rows);
    if (later) held.later.push(...rows);
    if (!pool && !repository && !later) train.push(...rows);
  }
  assert(train.length && Object.values(held).every(rows => rows.length),
    "Need training, whole-pool, whole-repository and later observations");
  const fit = group(train, r => r.workflowClass, fitClass);
  const validation = Object.fromEntries(Object.entries(held).map(([key, rows]) => [key,
    group(rows, r => r.workflowClass, sample => {
      const name = sample[0].workflowClass;
      return validate(Object.hasOwn(fit, name) ? fit[name] : null, fitClass(sample));
    })]));
  return { provenance, cutoff, excluded: counts(excluded), fit, validation };
}

if (import.meta.main) {
  const panel = JSON.parse(readFileSync(process.argv[2], "utf8"));
  console.log(JSON.stringify(calibrateRunnerCommons(panel), null, 2));
}
