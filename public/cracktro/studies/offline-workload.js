// gh-cao's versioned offline contract. This module has no runtime or network dependencies.
export const workloadSchema = "gh-cao-offline-workload";
export const workloadGenerator = "github-history-simulator";
const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const integer = value => Number.isSafeInteger(value) && value >= 0;
const text = value => typeof value === "string" && value.length > 0;
const nullable = (value, check) => value === null || check(value);
const credit = value => typeof value === "number" && Number.isFinite(value) && value >= 0;
const requireField = (condition, message) => { if (!condition) throw new Error(message); };

export function workloadTime(value) {
  requireField(typeof value === "string" &&
    /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value) &&
    Number.isFinite(Date.parse(value)), `Invalid RFC3339 timestamp: ${value}`);
  requireField(new Date(`${value.slice(0, 10)}T00:00:00Z`).toISOString().slice(0, 10) === value.slice(0, 10),
    `Invalid calendar date: ${value}`);
  return Date.parse(value);
}

export function attemptIdentity(record) {
  return [record.repository, record.run_id, record.attempt];
}

export function validateWorkloadRecord(record) {
  requireField(object(record), "Expected an attempt object");
  requireField(record.schema === workloadSchema && record.schema_version === 1,
    `Unsupported workload schema: ${record.schema}/${record.schema_version}`);
  requireField(record.generator === workloadGenerator && record.generator_version === "2",
    `Unsupported workload generator: ${record.generator}/${record.generator_version}; expected history generator 2`);
  requireField(text(record.scenario) && integer(record.scenario_seed) && record.scenario_seed <= 0xffffffff,
    "Expected scenario name and uint32 scenario_seed");
  requireField(typeof record.repository === "string" && /^[^/\s]+\/[^/\s]+$/.test(record.repository) &&
    ["run_id", "attempt", "attempt_id"].every(key => integer(record[key]) && record[key] > 0),
  "Invalid attempt identity");
  for (const key of ["as_of", "created_at", "run_started_at", "run_completed_at"]) workloadTime(record[key]);
  requireField(workloadTime(record.run_completed_at) >= workloadTime(record.run_started_at) &&
    workloadTime(record.run_started_at) >= workloadTime(record.created_at), "Invalid attempt clock order");
  requireField(text(record.status) && nullable(record.conclusion, text) && text(record.agent_start_status) &&
    nullable(record.failure_stage, text), "Invalid attempt status");
  requireField(nullable(record.request_count, integer) && nullable(record.inference_time_ms, integer) &&
    nullable(record.ai_credits, credit), "Invalid nullable attempt costs");
  const usage = record.usage;
  requireField(object(usage) && typeof usage.present === "boolean" &&
    (usage.present ? integer(usage.github_api_calls) :
      usage.github_api_calls === null && text(usage.missing_reason)), "Invalid usage availability");
  if (record.agent_start_status === "cancelled_before_agent") {
    requireField(!usage.present && usage.missing_reason === "cancelled_before_agent" &&
      record.request_count === 0 && record.inference_time_ms === 0 && record.ai_credits === 0,
    "Cancelled-before-agent usage must be missing, with zero attempt costs");
  }
  requireField(Array.isArray(record.jobs) && record.jobs.length <= 256, "Invalid jobs array");
  const names = new Map(), ids = new Set();
  for (const job of record.jobs) {
    requireField(object(job) && text(job.name) && integer(job.id) && job.id > 0 &&
      !names.has(job.name) && !ids.has(job.id), "Invalid or duplicate job identity");
    names.set(job.name, job);
    ids.add(job.id);
    requireField(Array.isArray(job.dependencies) && job.dependencies.every(text) &&
      new Set(job.dependencies).size === job.dependencies.length &&
      Array.isArray(job.dependency_ids) && job.dependency_ids.every(integer) &&
      job.dependency_ids.length === job.dependencies.length, `Invalid dependencies: ${job.name}`);
    requireField(["queue_ms", "pickup_ms", "duration_ms"].every(key => integer(job[key])),
      `Invalid job clocks: ${job.name}`);
    for (const key of ["created_at", "started_at", "completed_at"]) workloadTime(job[key]);
    requireField(workloadTime(job.completed_at) >= workloadTime(job.started_at) &&
      workloadTime(job.started_at) >= workloadTime(job.created_at), `Invalid job clock order: ${job.name}`);
  }
  for (const job of record.jobs) for (const [index, name] of job.dependencies.entries()) {
    requireField(names.has(name) && names.get(name).id === job.dependency_ids[index],
      `Unknown or inconsistent dependency: ${job.name} needs ${name}`);
  }
  const visited = new Set(), visiting = new Set();
  function visit(job) {
    requireField(!visiting.has(job.name), "Cyclic workload dependencies");
    if (visited.has(job.name)) return;
    visiting.add(job.name);
    for (const name of job.dependencies) visit(names.get(name));
    visiting.delete(job.name);
    visited.add(job.name);
  }
  for (const job of record.jobs) visit(job);
  const conclusion = names.get("conclusion");
  if (conclusion) {
    requireField(conclusion.dependencies.includes("safe_outputs") &&
      (!names.has("push_evals_state") || conclusion.dependencies.includes("push_evals_state")),
    "Generator 2 conclusion must depend on both safe_outputs and push_evals_state when present");
  }
  // Retain contract fields only; optional future fields do not affect replay.
  return Object.fromEntries([
    ...["schema", "schema_version", "generator", "generator_version", "scenario", "scenario_seed", "as_of",
      "repository", "run_id", "attempt", "attempt_id", "created_at", "run_started_at", "run_completed_at",
      "status", "conclusion", "agent_start_status", "failure_stage", "request_count", "inference_time_ms", "ai_credits"]
      .map(key => [key, record[key]]),
    ["usage", { present: usage.present, github_api_calls: usage.github_api_calls,
      ...(!usage.present ? { missing_reason: usage.missing_reason } : {}) }],
    ["jobs", record.jobs.map(job => Object.fromEntries(["id", "name", "dependencies", "dependency_ids",
      "created_at", "started_at", "completed_at", "queue_ms", "pickup_ms", "duration_ms"].map(key => [key, job[key]])))],
  ]);
}

export function workloadExclusion(record, filters) {
  const at = workloadTime(record.created_at);
  if (filters.from && at < workloadTime(filters.from) || filters.until && at >= workloadTime(filters.until))
    return "outside_window";
  if (record.agent_start_status === "cancelled_before_agent") return "cancelled_before_agent";
  if (record.failure_stage === "setup" || record.agent_start_status === "setup_failure") return "setup_failure";
  if (record.failure_stage === "agent") return "agent_failure";
  if (record.conclusion === null) return "no_conclusion";
  if (record.conclusion !== "success") return record.conclusion === "skipped" ? "skipped" : "unsupported_conclusion";
  if (record.status !== "completed") return "incomplete";
  if (record.agent_start_status !== "started" || record.failure_stage !== null) return "unsupported_agent_status";
  if (record.jobs.length === 0 || !record.jobs.some(job => job.name === "agent")) return "missing_agent_job";
  if (filters.multiJobOnly && record.jobs.length === 1) return "single_job";
  // The Actions runtime requires positive service; do not silently round or invent work.
  if (record.jobs.some(job => job.duration_ms === 0)) return "unsupported_zero_service";
  return null;
}

export function selectWorkload(records, filters) {
  const selected = [], exclusions = [], counts = {};
  for (const record of records) {
    const reason = workloadExclusion(record, filters);
    if (!reason) selected.push(record);
    else {
      counts[reason] = (counts[reason] ?? 0) + 1;
      exclusions.push({ identity: attemptIdentity(record), reason, status: record.status,
        conclusion: record.conclusion, agent_start_status: record.agent_start_status,
        failure_stage: record.failure_stage, usage: record.usage, request_count: record.request_count,
        inference_time_ms: record.inference_time_ms, ai_credits: record.ai_credits });
    }
  }
  selected.sort((a, b) => workloadTime(a.created_at) - workloadTime(b.created_at) ||
    a.run_id - b.run_id || a.repository.localeCompare(b.repository, "en") || a.attempt - b.attempt);
  return { selected, exclusions, counts };
}
