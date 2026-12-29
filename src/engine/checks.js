import { fail, isObject } from "./util.js";

const statuses = ["queued", "in_progress", "completed"];
const conclusions = ["success", "failure", "neutral", "skipped", "cancelled", "timed_out", "action_required", "stale"];
const text = value => typeof value === "string" && value.trim() && value.length <= 512;
const time = value => Number.isFinite(value) && value >= 0;
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const encode = JSON.stringify;
const scope = r => encode([r.repository, r.subject, r.target]);
const revision = r => encode([scope(r), r.head, r.mergeSha]);
const logical = r => encode([r.provider, r.app, r.context, r.workflow, r.job, r.matrix, r.trigger]);
const order = (a, b) => a.requestedAt - b.requestedAt || a.sequence - b.sequence ||
  a.attempt - b.attempt || a.jobAttempt - b.jobAttempt || (a.evidence?.index ?? 0) - (b.evidence?.index ?? 0) || compare(a.id, b.id);

function metadata(value) {
  const json = encode(value);
  if (!json || json.length > 16384) fail("Invalid check metadata");
  return JSON.parse(json, (_, item) => item && typeof item === "object" ? Object.freeze(item) : item);
}

export function requiredChecks(input) {
  if (!Array.isArray(input) || input.length > 128) fail("Expected up to 128 required checks");
  return input.map(rule => {
    if (!isObject(rule) || !text(rule.context) || Object.keys(rule).some(k =>
      !["context", "provider", "app"].includes(k) || !text(rule[k]))) fail("Invalid required check");
    return Object.freeze({ ...rule });
  });
}

export function pullTarget(repository, pull) {
  return { repository: pull.repo || repository, subject: "pull_request", target: pull.id,
    head: pull.work?.head || pull.sourceMerge?.head || encode([pull.branch, pull.base, pull.size, pull.health, pull.work?.files]),
    ...(pull.mergeSha && { mergeSha: pull.mergeSha }) };
}

export function groupTarget(id) {
  return { repository: id[0], subject: "merge_group", target: encode(id), head: `group:${encode(id)}` };
}

export function commitTarget(repository, head) {
  return { repository, subject: "commit", target: head, head };
}

// A notification is a complete snapshot of one attempt, not a patch to another receipt.
export function observation(input) {
  const { repository, subject, target, head, mergeSha, provider, app = provider, context,
    workflow = context, job = context, matrix = "", execution, attempt = 1, jobAttempt = 1, sequence = 0,
    trigger = subject, status, conclusion = null, requestedAt, startedAt = null, completedAt = null,
    tolerated = false, cost = 0, evidence, cause } = input;
  if (![repository, target, provider, app, context, workflow, job, execution, trigger].every(text) ||
      !["pull_request", "commit", "merge_group"].includes(subject) || typeof head !== "string" || !head ||
      mergeSha != null && !text(mergeSha) || typeof matrix !== "string" || matrix.length > 16384 ||
      evidence?.index != null && !Number.isSafeInteger(evidence.index) ||
      evidence?.reportedAt != null && (!time(evidence.reportedAt) || completedAt == null || evidence.reportedAt < completedAt) ||
      ![attempt, jobAttempt, sequence].every(Number.isSafeInteger) || attempt < 1 || jobAttempt < 1 || sequence < 0 ||
      !statuses.includes(status) || !time(requestedAt) || !time(cost) || typeof tolerated !== "boolean" ||
      startedAt != null && (!time(startedAt) || startedAt < requestedAt) ||
      status === "queued" && startedAt != null || status === "in_progress" && startedAt == null ||
      (status === "completed" ? !conclusions.includes(conclusion) || !time(completedAt) || completedAt < (startedAt ?? requestedAt)
        : conclusion != null || completedAt != null)) fail("Invalid check observation");
  const row = { repository, subject, target, head, ...(mergeSha && { mergeSha }), provider, app, context, workflow, job,
    matrix, execution, attempt, jobAttempt, sequence, trigger, status, conclusion, requestedAt, startedAt, completedAt,
    tolerated, cost, ...(evidence != null && { evidence: metadata(evidence) }), ...(cause != null && { cause: metadata(cause) }) };
  return Object.freeze({ ...row, id: encode([repository, subject, target, head, mergeSha, provider, app, execution,
    workflow, job, matrix, context, trigger, attempt, jobAttempt]) });
}

function passes(row, strict) {
  if (strict) return row.conclusion === "success" && row.startedAt != null && row.evidence?.executed !== false;
  return ["success", "neutral", "skipped"].includes(row.conclusion) || row.tolerated && row.conclusion === "failure";
}

export function checkHealth(rows) {
  if (rows.some(r => r.status !== "completed")) return "pending";
  return rows.some(r => !passes(r, false)) ? "failure" : rows.length ? "success" : "";
}

// Legacy standalone reruns replace named evidence immediately, but keep
// an implicit green gate until the replacement reports.
function advisoryRerun(policy, current, health) {
  return !policy.requiredChecks && policy.requireCI == null && policy.checks === "success" &&
    health === "pending" && current.every(r => r.status === "completed" ||
      r.provider === "github-actions" && r.attempt > 1 && !r.evidence?.board);
}

export function evaluateChecks(target, observations, policy = {}, { strict = false } = {}) {
  const latest = new Map(), superseded = [], key = revision(target);
  for (const row of observations) {
    if (revision(row) !== key || row.trigger === "workflow_dispatch") { superseded.push(row); continue; }
    const id = logical(row), previous = latest.get(id);
    if (previous && order(previous, row) >= 0) superseded.push(row);
    else {
      if (previous) superseded.push(previous);
      latest.set(id, row);
    }
  }
  const current = [...latest.values()].sort(order), health = checkHealth(current);
  const result = { current, health, satisfied: [], missing: [], pending: [], failed: [], superseded: superseded.sort(order),
    optionalFailures: [], reasons: [], eligible: true };
  const required = new Set();
  for (const rule of policy.requiredChecks ?? []) {
    const matches = current.filter(r => r.context === rule.context && (!rule.provider || r.provider === rule.provider) &&
      (!rule.app || r.app === rule.app));
    for (const r of matches) required.add(r);
    const state = !matches.length ? "missing" : matches.some(r => r.status === "completed" && !passes(r, strict)) ? "failed" :
      matches.some(r => r.status !== "completed") ? "pending" : "satisfied";
    result[state].push({ ...rule, observations: matches });
    if (state !== "satisfied") result.reasons.push(`${[rule.provider, rule.app, rule.context].filter(Boolean).join(" / ")}: ${state}`);
  }
  if (!policy.requiredChecks && policy.requireCI !== false) {
    for (const r of current) required.add(r);
    const checks = !strict && advisoryRerun(policy, current, health) ? policy.checks : health || policy.checks;
    if (checks !== "success" && (policy.requireCI || checks)) result.reasons.push(`CI: ${checks || "missing"}`);
    else if (strict && (!current.length || current.some(r => !passes(r, true)))) result.reasons.push("CI: missing execution evidence");
  }
  result.optionalFailures = current.filter(r => !required.has(r) && r.status === "completed" && !passes(r, false));
  result.eligible = !result.reasons.length;
  return result;
}

export function pullDecision(pull) {
  return evaluateChecks(pull.checkTarget, pull.checkObservations ?? [], pull);
}

export function projectPull(pull, target, rows) {
  const decision = evaluateChecks(target, rows, pull);
  pull.checkTarget = target;
  pull.checkObservations = decision.current;
  if ((pull.requiredChecks || rows.length) && (decision.current.length || pull.checks !== "pending") &&
      !advisoryRerun(pull, decision.current, decision.health)) pull.checks = decision.health;
  return decision;
}

export function checksAllowMerge(pull) {
  if (pull.requiredChecks) return pullDecision(pull).eligible;
  return pull.requireCI === false || pull.checks === "success" || (!pull.requireCI && !pull.checks);
}

export function blockingFailure(pull) {
  return pull.requiredChecks ? pullDecision(pull).failed.length > 0 : pull.requireCI !== false && pull.checks === "failure";
}

export function policyStatus(pull) {
  if (!pull.requiredChecks) return pull.checks;
  const decision = pullDecision(pull);
  return decision.failed.length ? "failure" : decision.eligible ? "success" : "pending";
}

// Active legs are never evicted to make room for history. An old notification
// competes by request order, never by delivery or completion time.
export function createCheckStore(saved = [], historyLimit = 64) {
  if (!Number.isSafeInteger(historyLimit) || historyLimit < 0) fail("Invalid check retention");
  const buckets = new Map();
  function publish(input) {
    const row = observation(input), key = scope(row);
    if (!buckets.has(key)) buckets.set(key, new Map());
    const rows = buckets.get(key), old = rows.get(row.id);
    if (old) {
      if (old.requestedAt !== row.requestedAt || old.sequence !== row.sequence) fail("Conflicting check identity");
      if (statuses.indexOf(old.status) >= statuses.indexOf(row.status)) {
        if (old.status === row.status && encode(old) !== encode(row)) fail("Conflicting check notification");
        return null;
      }
      if (old.startedAt != null && old.startedAt !== row.startedAt) fail("Conflicting check start");
    }
    if (!old && rows.size >= 4096 + historyLimit) fail("Check observation limit exceeded");
    rows.set(row.id, row);
    return row;
  }
  for (const row of saved) publish(row);
  function rows(target) {
    return [...(buckets.get(scope(target))?.values() ?? [])].sort(order);
  }
  function retain(target) {
    const bucket = buckets.get(scope(target));
    if (!bucket || bucket.size <= historyLimit) return;
    const { superseded } = evaluateChecks(target, rows(target));
    for (const r of superseded.slice(0, Math.max(0, superseded.length - historyLimit))) bucket.delete(r.id);
  }
  return { publish, rows, retain, clear: target => buckets.delete(scope(target)),
    snapshot: () => [...buckets.values()].flatMap(bucket => [...bucket.values()]).sort(order) };
}
