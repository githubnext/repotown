import { random } from "./util.js";
import { otelId } from "./otel-id.js";
import { groupRows } from "./otel.js";

const quarter = .25, root = "airport";
const ingress = r => r.service === root && r.scope === "repotown.production";
const series = r => JSON.stringify([r.service, r.version, r.cohort]);
const enabled = (p, service, signal) => p.services[service]?.[signal] ?? p[signal];
const fresh = (at, row, ttl) => at - row.at < ttl * quarter;
const bounded = (target, rows, max) => {
  target.push(...rows);
  if (target.length > max) target.splice(0, target.length - max);
};

function aggregate(rows, start, end) {
  return [...groupRows(rows, series).values()].map(group => {
    const first = group[0], last = group.at(-1), durationMs = {};
    const sum = key => group.reduce((n, r) => n + (r[key] ?? 0), 0);
    for (const r of group) for (const [ms, n] of Object.entries(r.durationMs)) durationMs[ms] = (durationMs[ms] ?? 0) + n;
    const requests = sum("requests"), total = Object.entries(durationMs).reduce((s, [k, n]) => s + Number(k) * n, 0);
    return { ...last, id: otelId(`metric:${series(last)}:${end}`), start: first.start, at: last.at, durationMs,
      requests, failed: sum("failed"), matched: sum("matched"), matchedFailed: sum("matchedFailed"),
      latency: requests ? total / requests : null, active: sum("active") / group.length,
      complete: first.cohort === "workflow" || group.length === (end - start) * 4 };
  });
}

// Build only a bounded representative of each stratum. Multiplicity drives the
// collector load; only population deltas, never these representatives, feed RED.
function productionSignals(seed, policy, t, split, builds, exposure, boost, scope, reduced) {
  const metrics = [], spans = [], logs = [], at = t.at, start = at - quarter;
  let weight = 0, sampled = 0, slots = policy.tail, eligible = split?.observed !== false;
  const rows = split?.rows ?? [{ ...t, cohort: "standard", reported: t.failed }];
  for (const r of rows) {
    const { version, cohort, requests, failed, latency } = r;
    const common = { version, cohort, at, scope: "repotown.production" };
    const draw = random(`${seed}:otel:head:${at}:${version}:${cohort}`);
    const head = Math.floor(requests * (boost ? 1 : policy.head) + draw());
    const errors = head ? Math.floor(head * failed / requests + draw()) : 0;
    const tail = Math.min(slots, failed - errors);
    slots -= tail;
    const build = builds.find(b => b?.id === version);
    const graph = build?.architecture;
    const hits = exposure?.find(e => e.version === version && e.cohort === cohort)?.hits;
    const nodes = [{ service: root, count: requests, failed, reported: r.reported, parent: null, kind: "SERVER" }];
    // A route fans out only over the artifact's behavioral edges. Collapse joins
    // and cycles to the first path; a failing dependency needs actual exposure.
    const visited = new Set([root]);
    function visit(service, count, parent, kind) {
      if (!count || visited.has(service) || nodes.length >= 16) return;
      visited.add(service);
      const faults = graph[cohort].reduce((n, path, i) =>
        n + (graph.sources?.[path.fault] === service ? hits?.[i] ?? 0 : 0), 0);
      const n = Math.min(count, faults);
      nodes.push({ service, count, failed: n, reported: n, parent, kind: kind === "event" ? "CONSUMER" : "SERVER" });
      for (const e of graph.edges ?? []) if (e.from === service) visit(e.to, count, service, e.kind);
    }
    for (const route of graph?.routes ?? []) if (route.cohort === "all" || route.cohort === cohort)
      visit(route.component, Math.round(requests * route.share), root, "request");
    const prefix = `${seed}:${scope.repository}:${at}:${version}:${cohort}`;
    const selected = [];
    if (head > errors) selected.push({ key: "head", error: false, count: head - errors });
    if (errors) selected.push({ key: "head-error", error: true, count: errors });
    if (tail) selected.push({ key: "tail", error: true, count: tail });
    const contexts = new Map();
    for (const node of nodes) {
      const { service, count, reported, parent, kind } = node;
      const dims = { ...common, service };
      const attributes = reduced ? {} : { "service.name": service, "service.version": version,
        "deployment.environment.name": "production", "repotown.cohort": cohort, "http.request.method": "GET",
        "vcs.repository.name": scope.repository, "repotown.deployment.id": version };
      if (enabled(policy, service, "metrics") && split?.observed !== false) {
        const durationMs = { [latency ?? 100]: count - reported };
        durationMs[3000] = (durationMs[3000] ?? 0) + reported;
        metrics.push({ ...dims, start, requests: count, failed: reported, durationMs, temporality: "delta",
          active: ((count - reported) * latency + reported * 3000) / 900000,
          backlog: service === root ? t.backlog : 0, capacity: scope.capacity,
          ...(service === root && { matched: r.matched, matchedFailed: r.matchedFailed }) });
      } else if (service === root) eligible = false;
      let correlate;
      for (const pick of selected) {
        const up = contexts.get(`${parent}:${pick.key}`);
        const broken = !!parent && (!up || random(`${prefix}:propagate:${service}:${pick.key}`)() >= policy.propagation);
        const async = kind === "CONSUMER", linked = !broken && up;
        const traceId = linked && !async ? up.traceId : otelId(`${prefix}:${service}:${pick.key}`, 32);
        const spanId = otelId(`${prefix}:${service}:${pick.key}:span`);
        const timeout = pick.error && !!node.failed;
        const startMs = start * 3600000 + (up ? up.startMs - start * 3600000 + 1 : 0);
        const durationMs = Math.max(1, Math.min(timeout ? 3000 : latency, up ? up.durationMs - 2 : 3000));
        if (!enabled(policy, service, "traces")) continue;
        const span = { ...dims, id: spanId, traceId, spanId, parentSpanId: linked && !async ? up.spanId : null,
          name: parent ? broken ? service : `${parent} → ${service}` : "GET", kind, startMs, durationMs, error: timeout,
          entity: parent ? service : scope.airport, pull: build?.pulls?.at(-1), broken,
          ...(parent && !broken && { peer: parent }), sampling: pick.key === "tail" ? "tail" : "head",
          traceparent: `00-${traceId}-${spanId}-01`,
          attributes: reduced ? {} : { ...attributes, "http.response.status_code": timeout ? 503 : 200,
            "repotown.sampler": pick.key === "tail" ? "tail" : "head", ...(parent && !broken && { "repotown.caller": parent }) },
          events: timeout && !reduced ? [{ name: "timeout", atMs: startMs + durationMs, attributes: {} }] : [],
          links: linked && async ? [{ traceId: up.traceId, spanId: up.spanId, reason: "event" }] : [] };
        contexts.set(`${service}:${pick.key}`, span);
        if (timeout || !node.failed) correlate = { traceId, spanId };
        spans.push(span);
        weight += pick.count;
        if (!parent) sampled += pick.count;
      }
      if (enabled(policy, service, "logs") && (node.failed || !policy.errorsOnly && count)) {
        logs.push({ ...dims, ...correlate, id: otelId(`${prefix}:${service}:log`), attributes,
          severityText: node.failed ? "ERROR" : "INFO", count: node.failed || count,
          body: node.failed ? "Request timeout" : "Request completed" });
        weight += node.failed || count;
      }
    }
  }
  // Private attribution travels with its batch, never with the exported signals.
  const sources = [];
  for (const row of exposure ?? []) {
    const model = builds.find(b => b?.id === row.version)?.architecture;
    if (model) for (const [i, path] of model[row.cohort].entries()) if (row.hits[i])
      sources.push({ service: model.sources?.[path.fault], fault: path.fault, version: row.version, cohort: row.cohort });
  }
  return { at, metrics, spans, logs, weight, sampled, eligible, slots, sources };
}

export function createCollector(seed, config, initial, scope) {
  let policy = initial, boostUntil = 0, pending = [], batchStart = null, batchComplete = true;
  const queue = [], keys = new Map(), deployments = new Map();
  const collector = { queued: 0, dropped: 0, ingested: 0, series: 0, sampled: 0, offered: 0,
    offline: false, lastAt: null, stale: true, rejectedSeries: 0, expired: 0 };
  const cost = { ingestion: 0, storage: 0, processing: 0, engineering: 0, runtime: 0, inference: 0, total: 0, hours: 0 };
  const state = { resources: [], metrics: [], spans: [], logs: [], links: [], exemplars: [],
    knowledge: [], healthHistory: [], collector, cost, policy, boostUntil };
  function configure(next) {
    if (policy.resolution !== next.resolution || policy.metrics !== next.metrics ||
        JSON.stringify(policy.services) !== JSON.stringify(next.services)) {
      collector.dropped += pending.length;
      pending = [];
      batchStart = null;
    }
    if (next.dimensions !== policy.dimensions || next.cardinality < policy.cardinality) keys.clear();
    policy = state.policy = next;
  }
  function bill(hours = 0, inference = 0) {
    cost.hours += hours;
    cost.engineering += hours * 60;
    cost.inference += inference;
    cost.total = cost.ingestion + cost.storage + cost.processing + cost.engineering + cost.runtime + cost.inference;
  }
  function collect(t, split, builds, exposure, executions, capacity, detections) {
    const p = policy, { at, version } = t;
    const frame = productionSignals(seed, p, t, split, builds, exposure, at <= boostUntil, { ...scope, capacity }, p.reduced);
    for (const batch of executions) {
      const first = batch.spans[0];
      const error = batch.spans.some(s => s.error);
      if (first && enabled(p, first.service, "metrics")) {
        const { scope, service, cohort, version, durationMs } = first;
        const ms = Math.max(1, Math.ceil(durationMs));
        frame.metrics.push({ scope, service, cohort, version, at, start: at - quarter, requests: 1,
          failed: Number(error), temporality: "delta", durationMs: { [ms]: 1 }, active: durationMs / 900000,
          capacity: null, matched: 0, matchedFailed: 0,
          backlog: first.attributes["repotown.queue_ms"] > 0 ? 1 : 0 });
      }
      const head = first && random(`${seed}:otel:job:${first.traceId}`)() < (at <= boostUntil ? 1 : p.head);
      if (first && (head || error && frame.slots)) {
        if (!head) frame.slots--;
        for (const s of batch.spans) if (enabled(p, s.service, "traces")) {
          frame.spans.push(s);
          frame.weight++;
          if (s.attributes["repotown.deployment.id"]) {
            deployments.set(s.version, { traceId: s.traceId, spanId: s.spanId, reason: "deployment" });
            if (deployments.size > 128) deployments.delete(deployments.keys().next().value);
          }
        }
      }
      for (const l of batch.logs) if (enabled(p, l.service, "logs") && (!p.errorsOnly || l.severityText === "ERROR")) {
        frame.logs.push(l);
        frame.weight++;
      }
    }
    // A lost first tick still belongs to the window, even with no pending rows.
    if (batchStart === null) { batchStart = at - quarter; batchComplete = true; }
    pending.push(...frame.metrics);
    batchComplete &&= frame.eligible;
    frame.metrics = [];
    if ((at - batchStart) * 4 >= p.resolution) {
      frame.metrics = aggregate(pending, batchStart, at);
      pending = [];
      batchStart = null;
    }
    for (const span of frame.spans) if (ingress(span) && deployments.has(span.version))
      span.links.push(deployments.get(span.version));
    for (const [key, time] of keys) if (at - time >= p.metricTTL * quarter) keys.delete(key);
    const weight = frame.weight + frame.metrics.length * p.dimensions;
    collector.sampled += frame.sampled;
    collector.offered += weight;
    const replicas = Array.from({ length: p.replicas }, (_, i) =>
      !p.offline && random(`${seed}:otel:collector:${at}:${i}`)() >= p.failureChance).filter(Boolean).length;
    collector.offline = !replicas;
    // Batches are atomic. Full queues reject new arrivals, never substitute
    // later successful requests for a lost batch.
    if (weight && (collector.queued + weight > p.queue || queue.length >= 64)) collector.dropped += weight;
    else if (weight) {
      queue.push({ ...frame, weight, remaining: weight, due: at + config.delay * quarter, version,
        candidate: split?.candidate ?? null, eligible: batchComplete, dimensions: p.dimensions });
      collector.queued += weight;
    }
    let delivered = null, budget = replicas * p.capacity;
    while (queue.length && queue[0].due <= at && budget) {
      const item = queue[0], units = Math.min(item.remaining, budget);
      budget -= units;
      collector.queued -= units;
      item.remaining -= units;
      if (item.remaining) break;
      queue.shift();
      collector.ingested += item.weight;
      const accepted = [];
      for (const row of item.metrics) {
        const key = series(row);
        if (!fresh(at, row, p.metricTTL)) { collector.expired++; continue; }
        if (!keys.has(key) && (keys.size + 1) * Math.max(item.dimensions, p.dimensions) > p.cardinality) {
          collector.rejectedSeries += item.dimensions;
          continue;
        }
        keys.set(key, row.at);
        accepted.push(row);
      }
      const spans = item.spans.filter(s => fresh(at, s, p.traceTTL));
      const logs = item.logs.filter(l => fresh(at, l, p.logTTL));
      for (const source of item.sources) {
        const matches = r => r.service === source.service && r.version === source.version && r.cohort === source.cohort;
        if (spans.some(s => matches(s) && s.error) || logs.some(l => matches(l) && l.severityText === "ERROR"))
          detections.push(source);
      }
      collector.expired += item.spans.length + item.logs.length - spans.length - logs.length;
      bounded(state.spans, spans, 512);
      bounded(state.logs, logs, 256);
      // Never retain just the successful half of a multi-cohort interval.
      let evict = state.metrics.length + accepted.length - 512;
      if (evict > 0) {
        while (evict < state.metrics.length && state.metrics[evict].at === state.metrics[evict - 1].at) evict++;
        state.metrics.splice(0, evict);
      }
      bounded(state.metrics, accepted, 512);
      for (const s of spans) {
        if (s.links?.length) bounded(state.links, s.links.map(l => ({ at: s.at, traceId: s.traceId, spanId: s.spanId,
          linkedTraceId: l.traceId, linkedSpanId: l.spanId, reason: l.reason })), 256);
        const metric = accepted.find(m => series(m) === series(s) && m.durationMs[s.durationMs]);
        if (metric) bounded(state.exemplars, [{ at: s.at, service: s.service, version: s.version,
          cohort: s.cohort, traceId: s.traceId, spanId: s.spanId, value: s.durationMs, metricId: metric.id }], 256);
      }
      for (const r of [...accepted, ...logs, ...spans]) {
        if (state.resources.some(v => v.service === r.service && v.version === r.version)) continue;
        bounded(state.resources, [{ service: r.service, version: r.version, scope: r.scope ?? "repotown.production",
          entity: ingress(r) ? scope.airport : r.service, attributes: { "vcs.repository.name": scope.repository,
            "service.name": r.service, "service.version": r.version, "repotown.simulated": true } }], 128);
      }
      const rows = accepted.filter(ingress);
      if (!item.eligible || rows.length !== item.metrics.filter(ingress).length) {
        for (const row of rows) { row.complete = false; row.partial = true; }
      } else if (rows.length) {
        collector.lastAt = item.at;
        if (at - item.at >= quarter * (config.delay + p.resolution)) continue;
        const requests = rows.reduce((n, r) => n + r.requests, 0);
        const failed = rows.reduce((n, r) => n + r.failed, 0);
        const start = Math.min(...rows.map(r => r.start));
        delivered = { at: item.at, version: item.version, candidate: item.candidate, rows, requests, failed, start,
          delay: (at - item.at) * 4, throughput: (requests - failed) / (3600 * (item.at - start)),
          backlog: rows[0].backlog, latency: requests ? rows.reduce((n, r) => n + r.requests * r.latency, 0) / requests : null };
        break;
      }
    }
    for (const [key, ttl] of [["spans", p.traceTTL], ["logs", p.logTTL], ["metrics", p.metricTTL],
      ["links", p.traceTTL], ["exemplars", Math.min(p.metricTTL, p.traceTTL)]]) {
      const rows = state[key];
      const retained = rows.filter(r => fresh(at, r, ttl));
      collector.expired += rows.length - retained.length;
      state[key] = retained;
    }
    collector.series = keys.size * p.dimensions;
    collector.stale = collector.lastAt === null || !fresh(at, { at: collector.lastAt }, p.metricTTL) ||
      at - collector.lastAt >= quarter * (config.delay + p.resolution);
    cost.ingestion += weight * .0001;
    cost.storage += (state.metrics.length * p.dimensions + state.spans.length + state.logs.length) * .00002;
    cost.processing += p.replicas * p.capacity * .0002 + (replicas * p.capacity - budget) * .00004;
    cost.runtime += weight * .00002;
    bill();
    bounded(state.healthHistory, [{ at, queued: collector.queued, dropped: collector.dropped, ingested: collector.ingested,
      series: collector.series, replicas, cost: cost.total }], 128);
    return collector.stale ? null : delivered;
  }
  return { state, collect, configure, bill, boost(at) { state.boostUntil = boostUntil = at + 1; } };
}
