// Observation time is in production hours; duration buckets are exact milliseconds,
// not cumulative upper bounds. A missing interval is not a zero-valued point.
export function summarizeMetrics(rows, start, end) {
  const previous = new Map(), durationMs = {}, intervals = [], capacityUntil = new Map();
  let requests = 0, failed = 0, capacity = 0, active = 0, backlog = 0, complete = true;
  for (const row of [...rows].sort((a, b) => a.at - b.at)) {
    const key = JSON.stringify([row.service, row.version, row.cohort]);
    const prior = previous.get(key);
    previous.set(key, row);
    if (row.at <= start || row.at > end) continue;
    if (row.partial) { complete = false; continue; }
    const cumulative = row.temporality === "cumulative";
    const same = cumulative && prior?.temporality === "cumulative" && prior.start === row.start;
    const reset = same && (row.requests < prior.requests || row.failed < prior.failed ||
      Object.keys(prior.durationMs).some(k => (row.durationMs[k] ?? 0) < prior.durationMs[k]));
    const from = same ? prior.at : row.start;
    if (reset || row.complete === false) complete = false;
    if (from < start || from >= row.at || prior && prior.at > from) { complete = false; continue; }
    const subtract = same && !reset ? prior : null;
    requests += row.requests - (subtract?.requests ?? 0);
    failed += row.failed - (subtract?.failed ?? 0);
    for (const [k, v] of Object.entries(row.durationMs))
      durationMs[k] = (durationMs[k] ?? 0) + v - (subtract?.durationMs[k] ?? 0);
    intervals.push([from, row.at]);
    // Concurrent cohorts and canary versions share their service's capacity.
    if (row.capacity != null) {
      capacity += row.capacity * (row.at - Math.max(from, capacityUntil.get(row.service) ?? from));
      capacityUntil.set(row.service, row.at);
    }
    active += (row.active ?? 0) * (row.at - from);
    backlog = Math.max(backlog, row.backlog ?? 0);
  }
  let until = start, hours = 0;
  for (const [from, to] of intervals.sort((a, b) => a[0] - b[0])) {
    if (from > until) complete = false;
    hours += Math.max(0, to - Math.max(until, from));
    until = Math.max(until, to);
  }
  function percentile(q) {
    let rank = Math.ceil(requests * q);
    if (!rank) return null;
    for (const k of Object.keys(durationMs).map(Number).sort((a, b) => a - b)) {
      rank -= durationMs[k];
      if (rank <= 0) return k;
    }
    return null;
  }
  return { requests: hours ? requests : null, failed: hours ? failed : null, durationMs,
    rate: requests ? failed / requests : null, complete: !!hours && complete && until === end,
    p50: percentile(.5), p95: percentile(.95), p99: percentile(.99),
    throughput: hours ? requests / (3600 * hours) : null, utilization: capacity ? active / capacity : null,
    saturation: hours ? backlog : null };
}

const nano = ms => String(BigInt(Math.round(ms * 1e6)));
const time = at => nano(at * 3600000);
const attrs = values => Object.entries(values).filter(([, v]) => v != null)
  .map(([key, value]) => ({ key, value: typeof value === "number" ? { doubleValue: value } :
    typeof value === "boolean" ? { boolValue: value } : { stringValue: String(value) } }));

// An OTLP/HTTP JSON Export*ServiceRequest. No exporter, URL or wall clock.
export function otlp(otel, signal) {
  const type = { metrics: "Metrics", traces: "Spans", logs: "Logs" }[signal];
  if (!type) throw new Error("Expected metrics, traces or logs");
  const links = groupRows(otel.links, l => l.spanId);
  const exemplars = groupRows(otel.exemplars, e => e.metricId);
  const rows = signal === "traces" ? otel.spans : otel[signal];
  const groups = groupRows(rows, r => JSON.stringify([r.service, r.version, r.scope]));
  const resources = [...groups.values()].map(group => {
    const first = group[0];
    const resource = otel.resources.find(r => r.service === first.service && r.version === first.version);
    const scope = { name: first.scope ?? resource?.scope ?? "repotown.production" };
    const attributes = attrs({ ...resource?.attributes, "service.name": first.service,
      "service.version": first.version, "repotown.simulated": true });
    const data = signal === "traces" ? { spans: group.map(s => ({
      traceId: s.traceId, spanId: s.spanId, parentSpanId: s.parentSpanId ?? "", name: s.name,
      kind: ["", "INTERNAL", "SERVER", "CLIENT", "PRODUCER", "CONSUMER"].indexOf(s.kind),
      startTimeUnixNano: nano(s.startMs), endTimeUnixNano: nano(s.startMs + s.durationMs),
      attributes: attrs(s.attributes), status: { code: s.error ? 2 : 0 },
      links: (links.get(s.spanId) ?? []).map(l => ({ traceId: l.linkedTraceId, spanId: l.linkedSpanId,
        attributes: attrs({ "repotown.link.reason": l.reason }) })),
      events: s.events.map(e => ({ name: e.name, timeUnixNano: nano(e.atMs), attributes: attrs(e.attributes) })),
    })) } : signal === "logs" ? { logRecords: group.map(l => ({
      timeUnixNano: time(l.at), severityText: l.severityText, body: { stringValue: l.body },
      ...(l.observedAt != null && { observedTimeUnixNano: time(l.observedAt) }),
      traceId: l.traceId, spanId: l.spanId, attributes: attrs({ ...l.attributes, "repotown.count": l.count }),
    })) } : scope.name === "repotown.investigation" ? { metrics: [{
      name: "repotown.evidence.receipts", unit: "{receipt}",
      gauge: { dataPoints: group.map(r => ({ timeUnixNano: time(r.at), asInt: String(r.count) })) },
    }] } : { metrics: ["requests", "failed", "duration"].map(name => {
      const duration = name === "duration";
      const dataPoints = group.map(r => {
        const point = { attributes: attrs({ "repotown.cohort": r.cohort, "repotown.complete": r.complete }),
          startTimeUnixNano: time(r.start), timeUnixNano: time(r.at) };
        if (!duration) return { ...point, asInt: String(r[name]) };
        const bounds = Object.keys(r.durationMs).map(Number).sort((a, b) => a - b);
        return { ...point, count: String(r.requests), explicitBounds: bounds,
          bucketCounts: [...bounds.map(b => String(r.durationMs[b])), "0"],
          sum: bounds.reduce((sum, b) => sum + r.durationMs[b] * b, 0),
          exemplars: (exemplars.get(r.id) ?? []).map(e => ({ timeUnixNano: time(e.at),
            traceId: e.traceId, spanId: e.spanId, asDouble: e.value })) };
      });
      const workflow = first.cohort === "workflow";
      const metric = workflow ? `repotown.workflow.${name === "requests" ? "runs" : name}` :
        duration ? "repotown.request.duration" : `repotown.${name}`;
      return { name: metric, unit: duration ? "ms" : workflow ? "{run}" : "{request}",
        [duration ? "histogram" : "sum"]: { dataPoints, aggregationTemporality: 1, ...(!duration && { isMonotonic: true }) } };
    }) };
    return { resource: { attributes }, [`scope${type}`]: [{ scope, ...data }] };
  });
  if (signal === "metrics" && otel.healthHistory.length) {
    const attributes = attrs({ "service.name": "repotown.collector", "repotown.simulated": true });
    const metrics = ["queued", "series", "replicas"].map(key => ({
      name: `repotown.collector.${key}`, unit: "1",
      gauge: { dataPoints: otel.healthHistory.map(row => ({ timeUnixNano: time(row.at), asInt: String(row[key]) })) },
    }));
    return { resourceMetrics: [...resources, { resource: { attributes }, scopeMetrics: [{ scope: { name: "repotown.collector" }, metrics }] }] };
  }
  return { [`resource${type}`]: resources };
}
export function groupRows(rows, key) {
  const groups = new Map();
  for (const row of rows) {
    const id = key(row);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(row);
  }
  return groups;
}
