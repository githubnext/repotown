import { createActionRuntime } from "../../engine/modules/action-runtime.js";
import { attemptIdentity, selectWorkload, validateWorkloadRecord, workloadTime } from "./offline-workload.js";

const p95 = values => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(.95 * sorted.length) - 1];
};

export function offlineActionsWorkload(config, seed) {
  const payload = JSON.parse(config.workload);
  if (payload.version !== 1 || !Array.isArray(payload.sources) ||
    !Number.isFinite(payload.horizonSeconds) || payload.horizonSeconds <= 0 || payload.horizonSeconds > 604800)
    throw new Error("Invalid offline Actions workload");
  const source = payload.sources.find(item => item.provenance.seed === seed);
  if (!source?.records?.length) throw new Error(`No offline workload for paired seed ${seed}`);
  if (source.records.length > 20000 || source.records.reduce((sum, record) => sum + (record.jobs?.length ?? 0), 0) > 100000)
    throw new Error("Offline Actions workload exceeds replay limits");
  const { selected: records, exclusions } = selectWorkload(source.records.map(validateWorkloadRecord), source.provenance.filters);
  if (exclusions.length || records.some(record => record.scenario_seed !== seed) ||
    new Set(records.map(record => JSON.stringify(attemptIdentity(record)))).size !== records.length)
    throw new Error("Unsupported or duplicate attempt in offline replay");
  const origin = workloadTime(source.provenance.filters.from ?? records[0].created_at);
  const runtime = createActionRuntime({ capacity: config.capacity, policy: config.policy, seed,
    queueTimeout: 604800 });
  const submitted = [], horizon = payload.horizonSeconds;
  let cursor = 0, result;
  function arrivals(until) {
    while (cursor < records.length) {
      const at = (workloadTime(records[cursor].created_at) - origin) / 1000;
      if (at > until) break;
      runtime.advance(at);
      // All ties are offered before the scheduler grants a runner.
      do {
        const record = records[cursor++];
        const jobs = config.agentOnly ? record.jobs.filter(job => job.name === "agent") : record.jobs;
        const run = runtime.submit({ repository: record.repository, type: "workflow_dispatch" },
          JSON.stringify(attemptIdentity(record)),
          { jobs: jobs.map(job => ({ id: job.name, needs: config.agentOnly ? [] : job.dependencies,
            steps: ["work"], timeoutMinutes: Math.ceil(job.duration_ms / 60000) + 1 })) },
          { attempt: record.attempt, durations: Object.fromEntries(jobs.map(job => [job.name, job.duration_ms / 1000])) });
        submitted.push({ record, run });
      } while (cursor < records.length && (workloadTime(records[cursor].created_at) - origin) / 1000 === at);
    }
    runtime.advance(until);
  }
  function advance() {
    if (result) return;
    arrivals(horizon);
    const backlog = runtime.pending;
    if (cursor < records.length) arrivals((workloadTime(records.at(-1).created_at) - origin) / 1000);
    while (runtime.pending) {
      const next = runtime.nextTime();
      if (!Number.isFinite(next) || next <= runtime.now) throw new Error("Offline Actions replay cannot drain");
      runtime.advance(next);
    }
    runtime.check();
    const waits = [], elapsed = [], agentStarts = [], attempts = [];
    let expectedService = 0, credits = 0, missingCredits = 0;
    for (const { record, run } of submitted) {
      if (run.conclusion !== "success") throw new Error(`Unsupported runtime outcome for ${run.workflow}: ${run.conclusion}`);
      const jobs = run.jobs;
      for (const job of jobs) {
        if (job.startedAt == null || job.eligibleAt == null || job.endedAt == null)
          throw new Error("Incomplete job in drained replay");
        for (const dependency of job.needs) {
          if (jobs.find(other => other.id === dependency)?.endedAt > job.startedAt)
            throw new Error("Offline dependency order violation");
        }
        waits.push(job.startedAt - job.eligibleAt);
      }
      const agentStartedAt = jobs.find(job => job.id === "agent").startedAt;
      agentStarts.push(agentStartedAt - run.createdAt);
      elapsed.push(run.endedAt - run.createdAt);
      expectedService += record.jobs.filter(job => !config.agentOnly || job.name === "agent")
        .reduce((sum, job) => sum + job.duration_ms / 1000, 0);
      if (record.ai_credits === null) missingCredits++;
      else credits += record.ai_credits;
      attempts.push({ identity: attemptIdentity(record), attemptId: record.attempt_id,
        createdAt: run.createdAt, workflowStartedAt: Math.min(...jobs.map(job => job.startedAt)),
        agentStartedAt, endedAt: run.endedAt, aiCredits: record.ai_credits,
        requestCount: record.request_count, inferenceTimeMs: record.inference_time_ms, usage: record.usage,
        jobs: jobs.map(job => ({ id: job.id, needs: job.needs, eligibleAt: job.eligibleAt,
          startedAt: job.startedAt, endedAt: job.endedAt })) });
    }
    if (Math.abs(runtime.service - expectedService) > 1e-7 * Math.max(1, expectedService))
      throw new Error("Offline runner service was not conserved");
    result = { backlog, success: submitted.length, p95: p95(waits),
      workflowElapsed: p95(elapsed), agentStartDelay: p95(agentStarts), runnerSeconds: runtime.service,
      ...(missingCredits ? {} : { inference: credits }),
      knownCredits: credits, missingCreditAttempts: missingCredits,
      replay: JSON.stringify({ provenance: source.provenance, horizonSeconds: horizon,
        topology: config.agentOnly ? "agent-only" : "imported", percentile: "nearest-rank",
        population: "all selected arrivals, including after the cutoff; all jobs and workflows after drain, including zero waits",
        expectedService, attempts }) };
  }
  return { advance, observe: () => result ?? {} };
}
