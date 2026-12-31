import { DAY } from "./economy.js";
import { otelId } from "./otel-id.js";

const HOUR_MS = 3600000;
const townMs = seconds => seconds * 24 / DAY * HOUR_MS;
// A multi-provider harness alone doesn't identify the inference provider.
const providers = { copilot: "github", claude: "anthropic", codex: "openai", agy: "gcp.gen_ai", "deepseek-harness": "deepseek" };

// Read the world's bounded completion journal, not current workflow definitions:
// a workflow may have been edited, deleted or dispatched again before sampling.
export function executionObserver(seed, cursor = 0) {
  const trace = key => otelId(`${seed}:execution:${key}`, 32);
  const rootId = traceId => otelId(`${traceId}:root`);
  function batch(row, at, startHours) {
    const { workflow: service, execution: run, conclusion } = row;
    const agent = row.kind === "agent", error = conclusion === "failure";
    const traceId = trace(run.key), scope = agent ? "repotown.agents" : "repotown.actions";
    const common = { service, version: run.version ?? "unversioned", cohort: "workflow", scope, at, traceId };
    const clock = seconds => Math.max(0, Math.round(townMs(seconds) - startHours * HOUR_MS));
    const queued = clock(run.queued), started = clock(run.started), ended = clock(run.ended);
    const spans = [], logs = [];
    function span(key, name, kind, startMs, endMs, attributes, failed = false) {
      const spanId = key === "root" ? rootId(traceId) : otelId(`${traceId}:${key}`);
      const value = { ...common, id: spanId, spanId, parentSpanId: spans[0]?.spanId ?? null,
        name, kind, startMs, durationMs: endMs - startMs, error: failed, attributes, traceparent: `00-${traceId}-${spanId}-01`,
        events: [], links: [], entity: service, ...(run.pull && { pull: run.pull }) };
      spans.push(value);
      return value;
    }
    const root = span("root", agent ? "agent.workflow" : "actions.workflow", "CONSUMER", queued, ended, {
      "cicd.pipeline.run.id": run.key, "cicd.pipeline.result": conclusion,
      "github.event_name": run.trigger, "github.run_attempt": run.attempt ?? 1,
      "repotown.queue_ms": started - queued,
      ...(row.aic != null && { "repotown.aic": row.aic }),
      ...(run.runtime && { "repotown.runtime.id": run.runtime }),
      ...(run.runner && { "repotown.runner.id": run.runner, "repotown.runner.pool": run.pool }),
      ...(run.event && { "repotown.event.id": run.event, "vcs.ref.head.revision": run.sha,
        "repotown.workflow.revision": run.revision, "repotown.runner.cost": row.runnerCost }),
      ...(run.skipped && { "repotown.jobs.skipped": run.skipped }),
    }, error);
    if (run.upstream) {
      const upstream = trace(run.upstream);
      root.links.push({ traceId: upstream, spanId: rootId(upstream), reason: run.attempt > 1 ? "retry" : run.trigger });
    }
    root.events.push({ name: run.attempt > 1 ? "retry.queued" : "workflow.queued", atMs: queued, attributes: {} },
      { name: "workflow.started", atMs: started, attributes: {} },
      { name: "workflow.completed", atMs: ended, attributes: { conclusion } });
    span("queue", "runner.queue", "INTERNAL", queued, started,
      { "repotown.retry.backoff_ms": (run.backoff ?? 0) * 1000 });
    let invocation;
    if (agent) {
      const provider = providers[run.engine];
      invocation = span("agent", `invoke_agent ${service}`, "INTERNAL", started, ended, {
        "gen_ai.operation.name": "invoke_agent", "gen_ai.agent.invocation.root": true,
        "gen_ai.agent.id": service, "gen_ai.agent.name": service, "gh-aw.engine": run.engine,
        ...(provider && { "gen_ai.provider.name": provider }),
        ...(run.model && { "gen_ai.request.model": run.model }),
        ...(run.errorType && { "error.type": run.errorType }),
      }, error);
      for (const output of run.outputs) {
        const parcel = span(`output:${output}`, "safe_output.dispatch", "PRODUCER", ended, ended,
          { "repotown.output": output, "gen_ai.agent.name": service, "gen_ai.tool.name": output });
        parcel.parentSpanId = invocation.spanId;
      }
    } else {
      for (const job of run.jobs) {
        const task = span(`job:${job.id}`, "actions.job", "INTERNAL",
          clock(run.started + job.start), clock(run.started + job.end),
          { "cicd.pipeline.task.name": job.id, ...(job.runner && { "repotown.runner.id": job.runner,
            "repotown.runner.pool": job.pool }) }, job.failed);
        for (const need of job.needs) task.links.push({ traceId, spanId: otelId(`${traceId}:job:${need}`), reason: "needs" });
        if (job.deploy && run.version) {
          task.attributes["repotown.deployment.id"] = run.version;
        }
      }
    }
    const operation = invocation ?? spans.find(s => s !== root && s.error) ?? root;
    logs.push({ ...common, id: otelId(`${traceId}:log`), spanId: operation.spanId,
      body: `${agent ? "Agentic workflow" : "Actions workflow"} ${conclusion}`,
      severityText: error ? "ERROR" : "INFO", count: 1, attributes: { ...root.attributes, ...operation.attributes } });
    return { spans, logs };
  }
  function observe(history, at, startHours = 0) {
    if (!history?.length || history.at(-1).id <= cursor) return [];
    const batches = [];
    for (const row of history) {
      if (row.id <= cursor) continue;
      cursor = row.id;
      if (row.execution && row.time * 24 / DAY >= startHours) batches.push(batch(row, at, startHours));
      if (batches.length === 32) break;
    }
    return batches;
  }
  observe.cursor = () => cursor;
  return observe;
}
