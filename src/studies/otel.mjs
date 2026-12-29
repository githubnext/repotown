// Optional OpenTelemetry HTTP JSON exporter for host study execution events.
// Strictly separated from RepoTown's simulated in-game city telemetry (`repotown.otel:*`).
import { createHash } from "node:crypto";

/**
 * Deterministically derive a hex trace/span identifier from a string key.
 * @param {string} key
 * @param {number} bytes
 */
function hexId(key, bytes) {
  return createHash("sha256").update(key).digest("hex").slice(0, bytes * 2);
}

/**
 * Convert scalar/JSON value to an OTLP AnyValue object.
 * @param {unknown} value
 * @returns {Record<string, any>}
 */
function toOtlpValue(value) {
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "boolean") return { boolValue: value };
  if (typeof value === "number") {
    return Number.isInteger(value) ? { intValue: String(value) } : { doubleValue: value };
  }
  return { stringValue: JSON.stringify(value ?? null) };
}

/**
 * Format structured study lifecycle events as an OTLP/HTTP JSON Logs payload,
 * explicitly stamped as host-side study execution telemetry (never simulated city telemetry).
 * @param {Array<import("./events.mjs").StudyEvent>} events
 * @param {{ serviceName?: string, version?: string }} [options]
 */
export function formatStudyOtlpPayload(events, options = {}) {
  const serviceName = options.serviceName || "repotown-studies-runner";
  const version = options.version || "0.6.0";

  const logRecords = events.map(ev => {
    const timeMs = Date.parse(ev.timestamp) || Date.now();
    const timeUnixNano = `${BigInt(timeMs) * 1000000n}`;
    const traceId = hexId(`trace:${ev.correlationId || ev.runId}`, 16);
    const spanId = hexId(`span:${ev.runId}:${ev.seq}`, 8);

    /** @type {Array<{ key: string, value: Record<string, any> }>} */
    const attributes = [
      { key: "repotown.study.run_id", value: { stringValue: ev.runId } },
      { key: "repotown.study.id", value: { stringValue: ev.studyId } },
      { key: "repotown.study.correlation_id", value: { stringValue: ev.correlationId } },
      { key: "repotown.study.event_type", value: { stringValue: ev.type } },
      { key: "repotown.study.event_seq", value: { intValue: String(ev.seq) } },
      { key: "repotown.study.phase", value: { stringValue: ev.phase } },
      { key: "repotown.telemetry.plane", value: { stringValue: "host-study-execution" } },
      { key: "repotown.simulated_city_telemetry", value: { boolValue: false } },
    ];
    if (ev.arm !== undefined) attributes.push({ key: "repotown.study.arm", value: { stringValue: ev.arm } });
    if (ev.seed !== undefined) attributes.push({ key: "repotown.study.seed", value: { intValue: String(ev.seed) } });
    if (ev.trialId !== undefined) attributes.push({ key: "repotown.study.trial_id", value: { stringValue: ev.trialId } });
    for (const [k, v] of Object.entries(ev.data ?? {})) {
      attributes.push({ key: `repotown.study.data.${k}`, value: toOtlpValue(v) });
    }

    const isError = ev.type.endsWith(".failed");
    return {
      timeUnixNano,
      observedTimeUnixNano: timeUnixNano,
      severityNumber: isError ? 17 : 9,
      severityText: isError ? "ERROR" : "INFO",
      body: { stringValue: `${ev.type} (${ev.studyId} / ${ev.runId})` },
      traceId,
      spanId,
      attributes,
    };
  });

  return {
    resourceLogs: [
      {
        resource: {
          attributes: [
            { key: "service.name", value: { stringValue: serviceName } },
            { key: "service.version", value: { stringValue: version } },
            { key: "repotown.telemetry.plane", value: { stringValue: "host-study-execution" } },
            { key: "repotown.simulated_city_telemetry", value: { boolValue: false } },
          ],
        },
        scopeLogs: [
          {
            scope: { name: "repotown.studies.lifecycle", version },
            logRecords,
          },
        ],
      },
    ],
  };
}

/**
 * Create an optional OTel exporter activated only when `REPOTOWN_STUDY_OTEL_ENDPOINT` is set.
 * @param {{
 *   env?: Record<string, string | undefined>,
 *   fetchImpl?: typeof fetch,
 *   timeoutMs?: number
 * }} [options]
 */
export function createStudyOtelExporter(options = {}) {
  const env = options.env ?? process.env;
  const rawEndpoint = env.REPOTOWN_STUDY_OTEL_ENDPOINT?.trim() ?? "";
  if (!rawEndpoint) {
    return {
      enabled: false,
      endpoint: null,
      /** @param {import("./events.mjs").StudyEvent} _event */
      async exportEvent(_event) {
        return false;
      },
      async flush() {},
    };
  }

  const serviceName = env.REPOTOWN_STUDY_OTEL_SERVICE_NAME?.trim() || "repotown-studies-runner";
  const headersRaw = env.REPOTOWN_STUDY_OTEL_HEADERS?.trim() || "";
  /** @type {Record<string, string>} */
  const extraHeaders = {};
  if (headersRaw) {
    for (const pair of headersRaw.split(",")) {
      const idx = pair.indexOf("=");
      if (idx > 0) {
        extraHeaders[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim();
      }
    }
  }

  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 2500;
  /** @type {Set<Promise<unknown>>} */
  const inFlight = new Set();

  /**
   * @param {import("./events.mjs").StudyEvent} event
   */
  async function exportEvent(event) {
    if (typeof fetchFn !== "function") return false;
    const payload = formatStudyOtlpPayload([event], { serviceName });
    const task = (async () => {
      const res = await fetchFn(rawEndpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...extraHeaders,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });
      return res.ok;
    })();
    inFlight.add(task);
    try {
      return await task;
    } finally {
      inFlight.delete(task);
    }
  }

  async function flush() {
    if (inFlight.size === 0) return;
    await Promise.allSettled([...inFlight]);
  }

  return {
    enabled: true,
    endpoint: rawEndpoint,
    serviceName,
    exportEvent,
    flush,
  };
}
