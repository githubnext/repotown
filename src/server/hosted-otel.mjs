import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createSecureContext } from "node:tls";
import { AUTH_PREFIX } from "../hosted.mjs";
import { bounds, exportBatch, metrics, traces } from "./otlp.mjs";

const routes = new Set(["login", "callback", "poll", "cancel", "session", "logout", "login.js", "login.json", "device-login.js"]
  .map(name => AUTH_PREFIX + name));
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
  const origin = BigInt(Date.now()) * 1000000n;
  const clock = process.hrtime.bigint();
  const now = () => origin + (process.hrtime.bigint() - clock);
  const spans = new WeakMap(), queue = [], durations = new Map(), events = new Map();
  let dropped = 0, active, timer, dirty = false;
  function start(req, res) {
    timer ??= setInterval(() => {
      if (!active) active = flush().finally(() => { active = undefined; });
    }, 5000).unref();
    const path = req.url?.split("?", 1)[0];
    const route = routes.has(path) ? path : "content";
    const method = ["GET", "HEAD", "POST"].includes(req.method) ? req.method : "_OTHER";
    const span = { traceId: randomBytes(16), spanId: randomBytes(8), name: `${method} ${route}`, start: now(), events: [] };
    spans.set(req, span);
    res.once("close", () => {
      spans.delete(req);
      const end = now(), status = res.writableFinished ? res.statusCode : 499;
      const key = `${span.name} ${status}`;
      let point = durations.get(key);
      if (!point) {
        const attributes = { "http.route": route, "http.request.method": method, "repotown.auth.flow": auth, "http.response.status_code": status };
        point = { attributes, count: 0, sum: 0, buckets: Array(bounds.length + 1).fill(0) };
        durations.set(key, point);
      }
      const seconds = Number(end - span.start) / 1e9;
      const bucket = bounds.findIndex(limit => seconds <= limit);
      point.buckets[bucket < 0 ? bounds.length : bucket]++;
      point.count++;
      point.sum += seconds;
      dirty = true;
      if (queue.length < 1024) queue.push({ ...span, end, attributes: point.attributes, error: status >= 500 || !res.writableFinished });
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
    if (!dirty) return;
    dirty = false;
    if (dropped) report("telemetry.spans_dropped", { count: dropped });
    dropped = 0;
    try {
      const batch = { metrics: metrics(origin, now(), durations, events) };
      if (queue.length) batch.traces = traces(queue.splice(0));
      for (const signal of await exportBatch(target, batch)) report("telemetry.export_failed", { signal });
    } catch {
      // Never log collector messages or TLS errors verbatim.
      report("telemetry.export_failed", { signal: "batch" });
    }
  }
  async function close() {
    clearInterval(timer);
    await active;
    await flush();
  }
  return { start, event, close };
}
