import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { failureClasses } from "../../src/engine/playbooks/recovery.js";
import { counts, group, mean, ratio } from "../policy/statistics.mjs";

// Project onto a closed vocabulary before classification. Never retain log text,
// prompts, tool arguments, URLs, actors, or arbitrary error strings.
const codes = new Map([
  ["ETIMEDOUT", "timeout"], ["ECONNRESET", "environment"], ["EAI_AGAIN", "environment"],
  ["HTTP_429", "rate-limit"], ["HTTP_403", "authorization"], ["HTTP_401", "authorization"],
  ["DEPENDENCY_UNAVAILABLE", "dependency"], ["COMPILE_ERROR", "code"], ["FLAKY_TEST", "flake"],
  ["UNKNOWN_COMMIT", "ambiguous"],
]);
const time = value => {
  const t = typeof value === "number" ? value : typeof value === "string" ? Date.parse(value) : NaN;
  assert(Number.isSafeInteger(t) && t >= 0, "Missing or invalid attempt time");
  return t;
};
const conclusions = ["success", "failure", "cancelled", "timed_out", "startup_failure", "neutral", "skipped", "action_required"];
function attempt(repo, run, number, start, end, conclusion, code, human, superseded) {
  assert(typeof repo === "string" && repo && (typeof run === "string" && run || Number.isSafeInteger(run)), "Missing run identity");
  assert(Number.isSafeInteger(number) && number > 0, "Invalid attempt number");
  const started = time(start), finished = end == null ? null : time(end);
  assert(finished == null || finished >= started, "Negative attempt duration");
  const result = finished != null && conclusions.includes(conclusion) ? conclusion : null;
  const failureClass = result === "timed_out" ? "timeout" : result === "action_required" ? "authorization" :
    ["failure", "startup_failure"].includes(result) ? codes.get(code) ?? "unknown" : null;
  return { repo, run: String(run), number, started, finished, seconds: finished == null ? null : (finished - started) / 1000,
    conclusion: result, failureClass, human: human === true, cancelled: result === "cancelled", superseded: superseded === true };
}

export function actionsAttempt(row) {
  return attempt(row.repository?.full_name, row.id, row.run_attempt, row.run_started_at ?? row.created_at,
    row.status === "completed" ? row.updated_at : null, row.conclusion, row.error_code,
    row.human_intervention || row.run_attempt > 1 && row.triggering_actor?.type === "User", row.superseded);
}

export function caoAttempt(row) {
  return attempt(row["runtime-repository"], row.run, Number(row["run-attempt"]), row["started-at"], row["completed-at"],
    row.conclusion, row["error-code"], row["human-intervention"], row.superseded);
}

// One UAS recording per workflow attempt. A tool error, shutdown or successful
// sub-job alone cannot establish that the workflow succeeded.
export function uasAttempt(events) {
  const info = events.filter(e => e.type === "workflow.info");
  assert.equal(info.length, 1, "Expected one workflow identity per recording");
  const { repository, runId, runAttempt, startedAt, completedAt, conclusion, superseded } = info[0].data;
  const results = events.filter(e => e.type === "workflow.job_result");
  const red = results.find(e => ["failure", "timed_out", "cancelled"].includes(e.data.result));
  const first = events.find(e => e.type === "session.start");
  const last = events.findLast(e => e.type === "session.shutdown");
  return attempt(repository, runId, Number(runAttempt), startedAt ?? first?.timestamp ?? info[0].timestamp,
    completedAt ?? results.at(-1)?.timestamp ?? last?.timestamp, conclusion ?? red?.data.result,
    red?.data.errorCode, events.some(e => e.type === "user.message" && e.data?.intervention === true), superseded);
}

export function chains(attempts) {
  return Object.values(group(attempts, r => JSON.stringify([r.repo, r.run]), rows => {
    rows.sort((a, b) => a.number - b.number);
    const first = rows[0], last = rows.at(-1);
    assert.equal(new Set(rows.map(a => a.number)).size, rows.length, "Duplicate attempt");
    const complete = rows.every((r, i) => r.number === i + 1 && r.conclusion &&
      (!i || r.started >= rows[i - 1].finished));
    return { repo: first.repo, run: first.run, attempts: rows, complete, first: first.number === 1 ? first.conclusion : null,
      eventual: complete ? last.conclusion : null, started: first.started, finished: last.finished,
      masked: complete && !!first.failureClass && last.conclusion === "success" };
  }));
}

function profile({ utilization, composition, dependencies }) {
  assert(typeof dependencies === "string" && dependencies.trim(), "Missing dependency profile");
  assert(Object.keys(composition).every(key => failureClasses.includes(key)), "Unknown failure class");
  const mix = failureClasses.map(key => composition[key] ?? 0);
  assert([utilization, ...mix].every(n => Number.isFinite(n) && n >= 0 && n <= 1) &&
    Math.abs(mix.reduce((a, b) => a + b) - 1) < 1e-9, "Invalid utilization or failure composition");
  return [utilization, ...mix];
}

// Profiles are measured before each observation period, not inferred from its
// outcomes. Split whole chains first; drop those crossing the time boundary.
export function calibrate(windows, { cutoff, holdout, provenance }) {
  const at = time(cutoff), train = [], later = [], external = [], seen = new Set();
  assert(typeof provenance === "string" && provenance.trim() && Array.isArray(holdout) && holdout.length, "Missing calibration design");
  let excluded = 0;
  for (const w of windows) {
    const x = profile(w);
    const start = time(w.start), end = time(w.end);
    assert(start < end, "Invalid observation period");
    const rows = w.chains.filter(c => {
      const id = JSON.stringify([c.repo, c.run]);
      assert(c.repo === w.repo && !seen.has(id), "Cross-repository or repeated chain");
      seen.add(id);
      return c.complete && c.started >= start && c.finished < end;
    });
    excluded += w.chains.length - rows.length;
    if (!rows.length || start < at && end > at) { excluded += rows.length; continue; }
    const red = rows.filter(c => c.attempts[0].failureClass);
    const rerun = red.filter(c => c.attempts.length > 1);
    const sample = { repo: w.repo, dependencies: w.dependencies, x, n: rows.length,
      green: mean(rows.map(c => Number(c.eventual === "success"))),
      first: mean(rows.map(c => Number(c.first === "success"))),
      retryGivenRed: ratio(rerun.length, red.length),
      greenGivenRetry: ratio(rerun.filter(c => c.masked).length, rerun.length),
      attempts: mean(rows.map(c => c.attempts.length)),
      seconds: mean(rows.flatMap(c => c.attempts.map(a => a.seconds))),
      failures: counts(red.map(c => c.attempts[0].failureClass)) };
    (holdout.includes(w.repo) ? external : end <= at ? train : later).push(sample);
  }
  assert(train.length && later.length && external.length, "Need training, later and whole-repository holdouts");
  assert(later.every(w => train.some(t => t.repo === w.repo)), "Unseen repositories belong in holdout");
  const fit = rows => {
    const average = key => mean(rows.map(r => r[key]).filter(v => v != null));
    return { first: average("first"), green: average("green"), attempts: average("attempts"), seconds: average("seconds"),
      retryGivenRed: average("retryGivenRed"), greenGivenRetry: average("greenGivenRetry") };
  };
  const score = target => {
    const peers = train.filter(r => r.dependencies === target.dependencies);
    const reasons = [];
    if (!peers.length) reasons.push("dependencies");
    else target.x.forEach((v, i) => {
      const values = peers.map(r => r.x[i]);
      if (v < Math.min(...values) || v > Math.max(...values)) reasons.push(i ? failureClasses[i - 1] : "utilization");
    });
    const observed = fit([target]);
    if (reasons.length) return { observed, abstain: reasons };
    const distance = r => r.x.reduce((sum, v, i) => sum + Math.abs(v - target.x[i]), 0);
    const nearest = Math.min(...peers.map(distance));
    const prediction = fit(peers.filter(r => distance(r) === nearest));
    return { observed, prediction, absoluteError: Math.abs(prediction.green - observed.green) };
  };
  return { provenance, excluded, descriptive: { ...fit(train), windows: train.length, failures: train.map(r => r.failures) },
    later: later.map(score), heldOutRepositories: external.map(score), transferableCausalEffect: null };
}

if (import.meta.main) {
  const { windows, design } = JSON.parse(readFileSync(process.argv[2], "utf8"));
  const inputs = windows.map(({ actions = [], cao = [], uas = [], ...window }) => ({ ...window,
    chains: chains([...actions.map(actionsAttempt), ...cao.map(caoAttempt), ...uas.map(uasAttempt)]) }));
  console.log(JSON.stringify(calibrate(inputs, design), null, 2));
}
