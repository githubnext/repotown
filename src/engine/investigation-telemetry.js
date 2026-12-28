import { otelId } from "./otel-id.js";
import { groupRows } from "./otel.js";
import { correlate } from "./investigation.js";

// Only discovered evidence enters OTLP. Each asynchronous receipt starts
// its own trace; a joined observation is not necessarily a causal parent.
export function investigationTelemetry(evidence) {
  const spans = [], logs = [], links = [], metrics = [], resources = [];
  const scope = "repotown.investigation";
  const context = id => ({ traceId: otelId(`evidence:${id}`, 32), spanId: otelId(`receipt:${id}`) });
  for (const [service, group] of groupRows(evidence, e => e.source)) {
    const resource = { service, scope, version: "1" };
    resources.push(resource);
    for (const [at, rows] of groupRows(group, e => e.discoveredAt)) {
      metrics.push({ ...resource, at: at / 60, count: rows.reduce((n, e) => n + e.copies, 0) });
    }
    for (const e of group) {
      const attributes = { "repotown.evidence.id": e.id, "repotown.evidence.origin": e.origin,
        "repotown.ingested.minute": e.ingestedAt, "repotown.discovered.minute": e.discoveredAt,
        "repotown.event.minute": e.eventAt, "repotown.subject": e.subject, "vcs.repository.name": e.repo,
        "repotown.inputs": e.inputs.join(","), "repotown.outputs": e.outputs.join(",") };
      const common = { ...resource, ...context(e.id), attributes };
      logs.push({ ...common, at: Math.max(0, e.eventAt) / 60, observedAt: e.observedAt / 60,
        count: e.copies, severityText: e.signal === "alert" ? "WARN" : "INFO", body: e.type });
      spans.push({ ...common, name: e.type, kind: "CONSUMER", startMs: e.observedAt * 60000,
        durationMs: (e.ingestedAt - e.observedAt) * 60000, events: [] });
    }
  }
  for (const { from, to, status } of correlate(evidence)) {
    const ref = context(from);
    links.push({ spanId: context(to).spanId, linkedTraceId: ref.traceId, linkedSpanId: ref.spanId, reason: status });
  }
  return { resources, logs, spans, links, metrics, exemplars: [], healthHistory: [] };
}
