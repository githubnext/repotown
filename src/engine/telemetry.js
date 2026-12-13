// One batch represents 900 simulated seconds. Requests time out in their
// arrival interval; backlog is retry demand, not a second count of failures.
export function observeTraffic(c, sample) {
  const delay = [], window = [], aggregate = [];
  let requests = 0, failed = 0, backlog = 0;
  function measure(at, version, health) {
    const n = c.traffic;
    const errors = health === "healthy" ? 0 : health === "degraded" ? Math.ceil(.3 * n) : n;
    const success = n - errors, latency = health === "healthy" ? 100 : success ? 800 : 3000;
    backlog = Math.min(n * 4, Math.max(0, backlog + errors - success / 4));
    const attributes = { "service.name": "airport", "service.version": version, "http.request.method": "GET" };
    const sampled = sample() < c.sample && n > 0;
    const sequence = Math.round(at * 4).toString(16);
    const context = { traceId: sequence.padStart(32, "0"), spanId: sequence.padStart(16, "0") };
    const telemetry = {
      at, version, requests: n, failed: errors, success, throughput: success / 900,
      availability: n ? success / n : null, latency: n ? latency : null,
      durationMs: { 100: latency === 100 ? success : 0, 800: latency === 800 ? success : 0, 3000: errors },
      active: Math.ceil((success * latency + errors * 3000) / 900000), backlog,
      traces: sampled ? [{ ...context, name: "GET", kind: "SERVER", durationMs: success ? latency : 3000,
        attributes: { ...attributes, "http.response.status_code": success ? 200 : 503 }, at }] : [],
      logs: errors ? [{ ...(!success && sampled ? context : {}), attributes, severityText: "ERROR",
        body: "Request timeout", count: errors, at }] : [],
    };
    delay.push(telemetry);
    const seen = delay.length > c.delay ? delay.shift() : null;
    if (!seen) return { telemetry, observation: null };
    window.push(seen);
    requests += seen.requests;
    failed += seen.failed;
    if (window.length > c.window) {
      const old = window.shift();
      requests -= old.requests;
      failed -= old.failed;
    }
    aggregate.push(seen);
    if (aggregate.length > c.aggregate) aggregate.shift();
    const budget = requests ? failed / requests / (1 - c.slo) : null;
    const symptoms = [], notices = [];
    const rate = seen.requests ? aggregate.reduce((sum, t) => sum + t.failed, 0) / (aggregate.length * seen.requests) : null;
    if (rate !== null) {
      if (rate === 1) symptoms.push("unavailable");
      if (rate >= c.errors) symptoms.push("errors");
      if (aggregate.some(t => t.latency > c.latency)) symptoms.push("latency");
      if (1 - rate < c.throughput) symptoms.push("throughput");
      if (rate / (1 - c.slo) >= c.burn) notices.push("burn");
      if (budget >= 1) notices.push("budget");
    }
    const severity = rate >= c.critical ? "critical" : rate >= c.major ? "major" : "minor";
    return { telemetry, observation: { seen, symptoms, notices, severity, budget, rate, requests, failed } };
  }
  return measure;
}
