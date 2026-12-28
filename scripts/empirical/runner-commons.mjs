import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calibration } from "../../src/engine/action-resources.js";
import { timestamp } from "../policy/history.mjs";
import { bootstrap, counts, distance, group, mean, ratio, sum } from "../policy/statistics.mjs";
import { correlation } from "./observations.mjs";
import { actionsAttempt, caoAttempt, chains, uasAttempt } from "./recovery.mjs";

const named = s => typeof s === "string" && s.trim() && s === s.trim();
const identity = id => named(id) || Number.isSafeInteger(id) && id > 0;
const terminal = new Set(["success", "failure", "neutral", "cancelled", "timed_out"]);

function measurement(rows, read, block) {
  const observed = rows.map(row => ({ key: block(row), value: read(row) })).filter(r => r.value != null);
  const samples = observed.map(r => r.value);
  const blocks = Object.values(group(observed, r => r.key, values => ({
    total: sum(values.map(r => r.value)), n: values.length
  })));
  const interval95 = bootstrap(blocks, "runner-commons", 1000, .05,
    draw => sum(draw.map(r => r.total)) / sum(draw.map(r => r.n)));
  return { samples, missing: rows.length - samples.length, blocks: blocks.length, mean: mean(samples), interval95 };
}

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
  const jobs = runs.flatMap(r => r.attempts.flatMap(a => a.jobs.filter(j => !j.skipped)
    .map(j => ({ ...j, block: r.block }))));
  const first = runs.map(r => {
    const a = r.attempts[0], active = a.jobs.filter(j => !j.skipped);
    return { changedFiles: a.changedFiles, fanOut: active.length, retries: r.attempts.length - 1,
      duration: mean(active.map(j => j.duration).filter(v => v != null)) };
  });
  const samples = jobs.map(j => j.duration).filter(v => v != null);
  const censored = jobs.filter(j => j.censored).length;
  const decided = jobs.filter(j => j.cancelled != null);
  const uncertainty = Object.fromEntries(["duration", "queue", "eligible", "cancelled"].map(field => {
    const { samples, ...summary } = measurement(jobs, j => j[field], j => j.block);
    return [field, { ...summary, observed: samples.length }];
  }));
  return { runs: runs.length, attempts: attempts.length, jobs: jobs.length,
    uncertainty,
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

function shift(a, b) {
  const d = distance(a, b);
  assert("wasserstein" in d);
  return d.wasserstein;
}

function validate(reference, observed) {
  const { runs, attempts, jobs, correlations } = observed;
  const support = { runs, attempts, jobs, uncertainty: observed.uncertainty, lineage: observed.lineage };
  if (!reference) return { ...support, abstain: "unseen workflow class" };
  const error = (a, b) => a == null || b == null ? null : Math.abs(a - b);
  return { ...support, wasserstein: {
    durationSeconds: shift(reference.durationSeconds.samples, observed.durationSeconds.samples),
    observedQueueSeconds: shift(reference.observedQueueSeconds, observed.observedQueueSeconds),
    eligibleWaitSeconds: shift(reference.eligibleWaitSeconds, observed.eligibleWaitSeconds),
    fanOut: shift(reference.fanOut, observed.fanOut), retries: shift(reference.retries, observed.retries) },
    cancellationError: error(reference.cancellation.rate, observed.cancellation.rate),
    retryRateError: error(reference.retryRate, observed.retryRate),
    correlationErrors: Object.fromEntries(Object.entries(correlations).map(([k, v]) =>
      [k, error(reference.correlations[k].r, v.r)])) };
}

const gauges = ["gha_desired_runners", "gha_registered_runners", "gha_busy_runners",
  "gha_min_runners", "gha_max_runners", "gha_assigned_jobs", "gha_running_jobs"];
const phases = ["requested", "ready", "termination_requested", "terminated"];
const seconds = (from, to) => from == null || to == null ? null : (to - from) / 1000;

function observation(row, times, values) {
  const present = times.filter(t => t != null);
  assert(present.length && present.every((t, i) => !i || t >= present[i - 1]), "Invalid observation chronology");
  return { pool: row.runner_pool, start: present[0], end: present.at(-1), values };
}

function arcMetrics(rows) {
  const seen = new Set();
  return rows.map(row => {
    const at = timestamp(row.timestamp), key = JSON.stringify([row.runner_pool, at]);
    assert(!seen.has(key), "Duplicate ARC snapshot");
    seen.add(key);
    assert(gauges.some(k => Object.hasOwn(row, k)), "Expected ARC gauges");
    const values = Object.fromEntries(gauges.map(k => {
      const n = row[k];
      assert(n == null || Number.isSafeInteger(n) && n >= 0, "Invalid ARC gauge");
      return [k, n ?? null];
    }));
    return observation(row, [at], values);
  });
}

function runnerEvents(rows) {
  // A lifecycle ID identifies a single provision, not a reusable runner name.
  return Object.values(group(rows, row => {
    assert(identity(row.lifecycle_id) && phases.includes(row.event), "Invalid runner event");
    return String(row.lifecycle_id);
  }, events => {
    const times = new Map();
    for (const row of events) {
      assert(row.runner_pool === events[0].runner_pool && !times.has(row.event), "Conflicting lifecycle events");
      times.set(row.event, timestamp(row.timestamp));
    }
    const ordered = phases.map(k => times.get(k));
    const [request, ready, stop, end] = ordered;
    return observation(events[0], ordered, {
      provisioningSeconds: seconds(request, ready), terminationSeconds: seconds(stop, end),
      lifetimeSeconds: seconds(request, end)
    });
  }));
}

function historical(rows, projectHistory) {
  const seen = new Set();
  return rows.map(row => {
    assert(named(row.repository) && named(row.workflowClass) && identity(row.id), "Invalid historical identity");
    const repo = row.repository.toLowerCase(), key = JSON.stringify([repo, String(row.id)]);
    assert(!seen.has(key), "Duplicate historical record");
    seen.add(key);
    return { ...projectHistory(row), repo, stratum: row.workflowClass };
  });
}

const adapters = {
  arcMetrics, runnerEvents,
  schedules: rows => historical(rows, row => {
    const scheduled = timestamp(row.scheduled_at), created = row.created_at == null ? null : timestamp(row.created_at);
    const date = new Date(scheduled);
    return observation(row, [scheduled, created], {
      utcSecondOfWeek: (date.getUTCDay() * 24 + date.getUTCHours()) * 3600 +
        date.getUTCMinutes() * 60 + date.getUTCSeconds() + date.getUTCMilliseconds() / 1000,
      dispatchDelaySeconds: seconds(scheduled, created)
    });
  }),
  durations: rows => historical(rows, row => {
    const start = timestamp(row.started_at), duration = row.duration_seconds;
    assert(duration == null || Number.isFinite(duration) && duration >= 0, "Invalid historical duration");
    const end = duration == null ? null : start + duration * 1000;
    assert(end == null || Number.isFinite(end), "Invalid historical end");
    const censored = !terminal.has(row.conclusion) || ["cancelled", "timed_out"].includes(row.conclusion);
    return observation(row, [start, end], {
      durationSeconds: !censored && duration > 0 ? duration : null, censored: Number(censored)
    });
  })
};

function calibrateSource(rows, adapter, at, pools, external) {
  assert(Array.isArray(rows), "Expected observation array");
  const train = [], held = { pools: [], repositories: [], later: [] }, excluded = [];
  for (const row of adapter(rows)) {
    if (!named(row.pool)) { excluded.push("unknownPool"); continue; }
    if (row.start < at && row.end >= at) { excluded.push("crossingCutoff"); continue; }
    const pool = pools.includes(row.pool), repo = external.has(row.repo), later = row.start >= at;
    if (pool) held.pools.push(row);
    if (repo) held.repositories.push(row);
    if (later) held.later.push(row);
    if (!pool && !repo && !later) train.push(row);
  }
  const summarize = (sample, reference = null) => group(sample, row => row.stratum ?? "fleet", observations => {
    const stratum = observations[0].stratum ?? "fleet";
    return Object.fromEntries(Object.keys(observations[0].values).map(key => {
      const metric = measurement(observations, row => row.values[key], row => row.pool);
      if (!reference) return [key, metric];
      const { samples, ...summary } = metric;
      const baseline = Object.hasOwn(reference, stratum) ? reference[stratum][key].samples : [];
      return [key, { ...summary, observed: samples.length, wasserstein: shift(baseline, samples) }];
    }));
  });
  const fit = summarize(train);
  const validation = Object.fromEntries(Object.entries(held).map(([name, sample]) => [name, summarize(sample, fit)]));
  return { excluded: counts(excluded), fit, validation };
}

export function calibrateRunnerCommons(panel) {
  const { attempts, design } = panel;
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
  for (const [block, rows] of Object.entries(objectives)) {
    const all = rows.flatMap(r => r.attempts);
    for (const r of rows) {
      r.block = block;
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
  const sources = Object.fromEntries(["attempts", "uas", "cao", ...Object.keys(adapters)].map(source => {
    const label = design.sources?.[source] ?? provenance;
    assert(named(label), "Expected source provenance");
    const count = source === "uas" || source === "cao" ?
      attempts.filter(a => a[source] != null).length : panel[source]?.length ?? null;
    return [source, { provenance: label, records: count }];
  }));
  const evidence = Object.fromEntries(Object.entries(adapters).filter(([name]) => panel[name] != null)
    .map(([name, adapter]) => [name, calibrateSource(panel[name], adapter, at, pools, external)]));
  return { provenance, sources, cutoff, excluded: counts(excluded), fit, validation, evidence };
}

if (import.meta.main) {
  const panel = JSON.parse(readFileSync(process.argv[2], "utf8"));
  console.log(JSON.stringify(calibrateRunnerCommons(panel), null, 2));
}
