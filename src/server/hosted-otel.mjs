import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { createSecureContext } from "node:tls";
import { AUTH_PREFIX } from "../hosted.mjs";
import { bounds, exportBatch, metrics, resource, traces } from "./otlp.mjs";

const routes = new Set(["login", "callback", "poll", "cancel", "session", "logout", "login.js", "login.json", "device-login.js"]
  .map(name => AUTH_PREFIX + name));
const methods = new Set(["CONNECT", "DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT", "QUERY", "TRACE"]);
const report = (event, details) => console.error(`hosted: ${JSON.stringify({ time: new Date().toISOString(), event, ...details })}`);

function collector(env) {
  const url = env.OTEL_EXPORTER_OTLP_ENDPOINT;
  const invalid = new Error("OTEL_EXPORTER_OTLP_ENDPOINT must be an HTTPS gRPC origin (HTTP only on IP loopback)");
  if (!/^https?:\/\/[a-z0-9._:[\]-]+\/?$/i.test(url) || !URL.canParse(url)) throw invalid;
  const endpoint = new URL(url);
  const local = endpoint.protocol === "http:" && ["127.0.0.1", "[::1]"].includes(endpoint.hostname);
  if ((!local && endpoint.protocol !== "https:") || endpoint.port === "0") throw invalid;
  if (env.OTEL_EXPORTER_OTLP_PROTOCOL && env.OTEL_EXPORTER_OTLP_PROTOCOL !== "grpc")
    throw new Error("Hosted OpenTelemetry requires OTEL_EXPORTER_OTLP_PROTOCOL=grpc");
  if (env.OTEL_EXPORTER_OTLP_HEADERS || env.OTEL_EXPORTER_OTLP_TRACES_HEADERS || env.OTEL_EXPORTER_OTLP_METRICS_HEADERS)
    throw new Error("Hosted OTLP/gRPC uses mTLS, not custom headers");
  const ca = env.OTEL_EXPORTER_OTLP_CERTIFICATE;
  const cert = env.OTEL_EXPORTER_OTLP_CLIENT_CERTIFICATE, key = env.OTEL_EXPORTER_OTLP_CLIENT_KEY;
  if (Boolean(cert) !== Boolean(key) || local && (ca || cert))
    throw new Error("Use a matching OTLP client certificate and key with HTTPS");
  const secureContext = local ? undefined : createSecureContext({
    minVersion: "TLSv1.2", ca: ca && readFileSync(ca), cert: cert && readFileSync(cert), key: key && readFileSync(key),
  });
  return { endpoint, secureContext };
}

export function createTelemetry(env, auth) {
  const target = collector(env);
  const service = resource({ "service.name": env.OTEL_SERVICE_NAME?.trim() || "repotown-hosted", "service.instance.id": randomUUID() });
  const origin = BigInt(Date.now()) * 1000000n;
  const processStart = BigInt(Math.round(performance.timeOrigin * 1e6));
  const clock = process.hrtime.bigint();
  const now = () => origin + (process.hrtime.bigint() - clock);
  const spans = new WeakMap(), queue = [], durations = new Map(), events = new Map(), requests = new Map();
  let dropped = 0, exporting, timer, scheme, dirty = false;
  let previous = performance.eventLoopUtilization();
  function listen(publicOrigin) {
    scheme = new URL(publicOrigin).protocol.slice(0, -1);
    timer = setInterval(() => {
      if (!exporting) exporting = flush().finally(() => { exporting = undefined; });
    }, 5000).unref();
  }
  function start(req, res) {
    const path = req.url?.split("?", 1)[0];
    const route = routes.has(path) ? path : "content";
    const method = methods.has(req.method) ? req.method : "_OTHER";
    if (!requests.has(method)) requests.set(method, { attributes: { "http.request.method": method, "url.scheme": scheme }, count: 0 });
    const active = requests.get(method);
    active.count++;
    const name = `${method === "_OTHER" ? "HTTP" : method} ${route}`;
    const span = { traceId: randomBytes(16), spanId: randomBytes(8), name, start: now(), events: [] };
    spans.set(req, span);
    res.once("close", () => {
      active.count--;
      spans.delete(req);
      const end = now(), status = res.headersSent ? res.statusCode : undefined;
      const error = !res.writableFinished ? "connection_aborted" : status >= 500 ? String(status) : undefined;
      const key = `${name} ${status} ${error}`;
      let point = durations.get(key);
      if (!point) {
        const attributes = { ...active.attributes, "http.route": route, "repotown.auth.flow": auth };
        if (status !== undefined) attributes["http.response.status_code"] = status;
        if (error) attributes["error.type"] = error;
        point = { attributes, count: 0, sum: 0, buckets: Array(bounds.length + 1).fill(0) };
        durations.set(key, point);
      }
      const seconds = Number(end - span.start) / 1e9;
      const bucket = bounds.findIndex(limit => seconds <= limit);
      point.buckets[bucket < 0 ? bounds.length : bucket]++;
      point.count++;
      point.sum += seconds;
      dirty = true;
      if (queue.length < 1024) queue.push({ ...span, end, attributes: point.attributes, error });
      else dropped++;
    });
  }
  function event(req, name) {
    const span = spans.get(req);
    span?.events.push({ name, time: now() });
    if (!events.has(name)) events.set(name, { attributes: { "repotown.auth.event": name, "repotown.auth.flow": auth }, count: 0 });
    events.get(name).count++;
    dirty = true;
    return span?.traceId.toString("hex");
  }
  async function flush() {
    dirty = false;
    if (dropped) report("telemetry.spans_dropped", { count: dropped });
    dropped = 0;
    try {
      const current = performance.eventLoopUtilization();
      const { utilization } = performance.eventLoopUtilization(current, previous);
      previous = current;
      const health = { processStart, uptime: process.uptime(), cpu: process.cpuUsage(), rss: process.memoryUsage.rss(), utilization };
      const batch = { metrics: metrics(service, origin, now(), { durations, events, requests, health }) };
      if (queue.length) batch.traces = traces(service, queue.splice(0));
      for (const signal of await exportBatch(target, batch)) report("telemetry.export_failed", { signal });
    } catch {
      // Never log collector messages or TLS errors verbatim.
      report("telemetry.export_failed", { signal: "batch" });
    }
  }
  async function close() {
    clearInterval(timer);
    await exporting;
    if (dirty) await flush();
  }
  return { listen, start, event, close };
}
