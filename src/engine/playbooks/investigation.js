// Both the deterministic operator and the player cite retained evidence. The
// operator sees a deployment timeline, not the fault table or rollout recipe.
export function evidenceFor(otel, at, version) {
  const recent = row => row.version === version && row.cohort !== "workflow" && row.at >= at - 1;
  const metrics = otel.metrics.filter(recent).slice(-8);
  const logs = otel.logs.filter(r => recent(r) && r.severityText === "ERROR").slice(-3);
  const spans = otel.spans.filter(r => recent(r) && r.error).slice(-3);
  return { metrics, logs, spans, evidence: [...metrics, ...logs, ...spans].map(r => r.id) };
}

export function investigationPlan(otel, incident, history, at, agent) {
  const { metrics, logs, spans, evidence } = evidenceFor(otel, at, incident.version);
  const previous = otel.knowledge.filter(r => r.incident === incident.id);
  const diagnosis = previous.findLast(r => r.action === "diagnose");
  const deploy = history.findLast(r => r.status === "success" && r.version === incident.version);
  const canary = metrics.some(r => r.matched && r.failed) &&
    otel.metrics.some(r => r.version !== incident.version && r.matched && !r.failed && r.at >= at - 1);
  if (deploy) evidence.push(`deployment:${deploy.version}`);
  const signal = [...logs, ...spans];
  const dependency = signal.some(r => r.service !== "airport" && r.cohort !== "workflow");
  const failed = metrics.some(r => r.failed);
  const hypothesis = dependency ? "dependency" : !failed ? "unknown" :
    (deploy || canary) && (signal.length || previous.some(r => r.action === "escalate")) ? "regression" :
    metrics.some(r => r.backlog > r.requests * 2) ? "overload" : "unknown";
  const confidence = !failed || hypothesis === "unknown" ? .2 : signal.length ? .85 : .55;
  const plan = action => ({ action, hypothesis, evidence, confidence });
  if (incident.stage === "detected" && !agent) return plan("inspect");
  if (!incident.symptoms.length) return plan("verify");
  if (!diagnosis || diagnosis.hypothesis !== hypothesis) return plan("diagnose");
  if (incident.stage === "mitigating") return null;
  if (hypothesis === "unknown" && failed && !signal.length) {
    const enabled = otel.policy.services.airport?.traces ?? otel.policy.traces;
    if (!enabled && !previous.some(r => r.action === "instrument") &&
        (otel.policy.services.airport || Object.keys(otel.policy.services).length < 128)) return plan("instrument");
    if (enabled && !previous.some(r => r.action === "sample")) return plan("sample");
  }
  if (hypothesis === "unknown" && !previous.some(r => r.action === "escalate")) return plan("escalate");
  return plan(hypothesis === "regression" || dependency && deploy ? "rollback" : "mitigate");
}

export function alertEvidence(o, otel, c) {
  const { policy, metrics } = otel;
  const width = Math.ceil(policy.alertWindow / policy.resolution) * policy.resolution / 4;
  const start = o.seen.at - width;
  const rows = metrics.filter(m => m.service === "airport" && m.cohort !== "workflow" && m.at > start && m.at <= o.seen.at);
  const windows = new Map();
  for (const row of rows) windows.set(row.at, Math.min(row.start, windows.get(row.at) ?? row.start));
  const period = policy.resolution / 4;
  if (rows.some(r => r.partial) || windows.size !== width / period ||
      [...windows].some(([at, from]) => at - from !== period || (at - start) % period))
    return { ...o, evaluated: false, rate: null, symptoms: [], notices: [] };
  const failed = rows.reduce((n, r) => n + r.failed, 0), requests = rows.reduce((n, r) => n + r.requests, 0);
  const rate = requests ? failed / requests : null;
  const slices = rows.filter(r => r.requests && r.failed / r.requests >= c.errors);
  const symptoms = [];
  const evidence = rows.slice(-15).map(r => r.id);
  if (policy.alerting && rate !== null) {
    if (rate >= c.errors) symptoms.push("errors");
    if (rate === 1) symptoms.push("unavailable");
    if (o.seen.latency > c.latency) symptoms.push("latency");
    if (1 - rate < c.throughput) symptoms.push("throughput");
    if (slices.length && policy.resolution === 1) symptoms.push("cohort");
    const timeout = otel.spans.find(s => s.at === o.seen.at && s.service === "airport" && s.cohort !== "workflow" && s.error);
    if (!symptoms.length && failed && timeout) { symptoms.push("timeout"); evidence.push(timeout.id); }
  }
  return { ...o, start, rate, requests, failed, symptoms, evidence,
    notices: policy.alerting ? o.notices : [], severity: rate >= c.critical ? "critical" : rate >= c.major ? "major" : "minor" };
}
