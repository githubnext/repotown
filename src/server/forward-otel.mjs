import { randomUUID } from "node:crypto";
import { localAccessError } from "./local-access.mjs";
import { readBody } from "./real.mjs";

export const OTEL_PREFIX = "/.repotown/otel/";
const signals = { traces: "Spans", metrics: "Metrics", logs: "Logs" };

function exportHeaders(value) {
  const headers = new Headers({ "content-type": "application/json" });
  if (!value) return headers;
  try {
    for (const pair of value.split(",")) {
      const split = pair.indexOf("=");
      const name = pair.slice(0, split).trim().toLowerCase();
      if (split < 1 || ["host", "content-type", "content-encoding", "content-length", "transfer-encoding", "connection"].includes(name))
        throw new Error();
      const decoded = decodeURIComponent(pair.slice(split + 1).trim());
      if (/[\r\n]/.test(decoded)) throw new Error();
      headers.set(name, decoded);
    }
  } catch {
    throw new Error("Invalid OTLP headers; use comma-separated name=percent-encoded-value pairs");
  }
  return headers;
}

function destination(env, signal) {
  const prefix = `OTEL_EXPORTER_OTLP_${signal.toUpperCase()}_`;
  const exporters = env[`OTEL_${signal.toUpperCase()}_EXPORTER`]?.trim();
  if (exporters && !exporters.split(",").some(name => name.trim() === "otlp")) return null;
  const setting = name => env[prefix + name]?.trim() || env[`OTEL_EXPORTER_OTLP_${name}`]?.trim();
  const endpoint = setting("ENDPOINT");
  if (!endpoint) return null;
  const url = URL.parse(endpoint);
  if (!url || url.username || url.password || url.hash || url.port === "0" ||
      !(url.protocol === "https:" || url.protocol === "http:" && ["127.0.0.1", "[::1]", "localhost"].includes(url.hostname)))
    throw new Error("Invalid OTLP endpoint: use HTTPS without URL credentials or a fragment (HTTP only on loopback)");
  if (!env[prefix + "ENDPOINT"]?.trim()) url.pathname = `${url.pathname.replace(/\/$/, "")}/v1/${signal}`;
  if (setting("PROTOCOL") && setting("PROTOCOL") !== "http/json")
    throw new Error(`--forward-otel requires http/json for ${signal}`);
  const timeout = Number(setting("TIMEOUT") || 10000);
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 60000)
    throw new Error("OTLP timeout must be 1-60000 milliseconds");
  return { url, headers: exportHeaders(setting("HEADERS")), timeout, busy: false };
}

function simulated(body, type) {
  const resources = body?.[`resource${type}`];
  if (!Array.isArray(resources) || !resources.length || Object.keys(body).length !== 1) return false;
  return resources.every(group => {
    const attributes = group?.resource?.attributes, scopes = group?.[`scope${type}`];
    if (!Array.isArray(attributes) || !Array.isArray(scopes) || !scopes.length) return false;
    const markers = attributes.filter(a => a?.key === "repotown.simulated");
    return markers.length === 1 && markers[0].value?.boolValue === true &&
      scopes.every(s => ["repotown.production", "repotown.actions", "repotown.agents", "repotown.collector"].includes(s?.scope?.name));
  });
}

export function createOtelForwarder(env) {
  if (env.OTEL_SDK_DISABLED?.trim().toLowerCase() === "true") return null;
  const targets = new Map();
  for (const signal of Object.keys(signals)) {
    const target = destination(env, signal);
    if (target) targets.set(signal, target);
  }
  if (!targets.size) throw new Error("--forward-otel needs OTEL_EXPORTER_OTLP_ENDPOINT or an enabled signal-specific OTLP endpoint");
  const key = randomUUID();
  async function handle(req, res) {
    const signal = req.url.slice(OTEL_PREFIX.length), target = targets.get(signal);
    if (!target) return res.writeHead(404).end();
    if (req.method !== "POST") return res.writeHead(405, { Allow: "POST" }).end();
    const denied = localAccessError(req, key);
    if (denied) return res.writeHead(denied.status).end(denied.error);
    if (target.busy) return res.writeHead(429).end();
    target.busy = true;
    try {
      const body = await readBody(req, 2 * 1024 * 1024);
      if (!simulated(body, signals[signal])) return res.writeHead(400).end("Expected simulated OTLP JSON");
      const controller = new AbortController();
      res.once("close", () => controller.abort());
      try {
        const response = await fetch(target.url, {
          method: "POST", headers: target.headers, body: JSON.stringify(body), redirect: "error",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(target.timeout)]),
        });
        await response.body?.cancel();
        if (response.ok) return res.writeHead(204).end();
      } catch {
        // A collector error may contain its URL, headers or response. Never relay it.
      }
      console.error(`serve: simulated OTLP ${signal} export failed`);
      return res.writeHead(502).end("Simulated OTLP export failed");
    } finally {
      target.busy = false;
    }
  }
  return { key, signals: [...targets.keys()], handle };
}
