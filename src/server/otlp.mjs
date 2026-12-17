// The OTLP v1 subset used by the hosted server. Only lengths, enums and
// HTTP status codes use varints; timestamps and counters are fixed64.
import { connect } from "node:http2";

function varint(n) {
  const bytes = [];
  while (n >= 128) {
    bytes.push((n & 127) | 128);
    n >>>= 7;
  }
  return Buffer.from([...bytes, n]);
}
const integer = (field, value) => Buffer.concat([varint(field * 8), varint(value)]);
function bytes(field, value) {
  const data = typeof value === "string" ? Buffer.from(value) : value;
  return Buffer.concat([varint(field * 8 + 2), varint(data.length), data]);
}
const message = (field, ...parts) => bytes(field, Buffer.concat(parts));
function fixed(field, value) {
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64LE(BigInt(value));
  return Buffer.concat([varint(field * 8 + 1), buffer]);
}
function double(value) {
  const buffer = Buffer.alloc(8);
  buffer.writeDoubleLE(value);
  return buffer;
}
function attributes(field, values) {
  return Object.entries(values).map(([key, value]) =>
    message(field, bytes(1, key), message(2, typeof value === "number" ? integer(3, value) : bytes(1, value))));
}

// Export{Trace,Metrics}ServiceRequest share the resource and scope envelope.
const resource = message(1, ...attributes(1, { "service.name": "repotown-hosted" }));
const scope = message(1, bytes(1, "repotown.hosted"));
const envelope = entries => message(1, resource, message(2, scope, ...entries));

export function traces(spans) {
  return envelope(spans.map(span => message(2,
    bytes(1, span.traceId), bytes(2, span.spanId), bytes(5, span.name), integer(6, 2), // SERVER
    fixed(7, span.start), fixed(8, span.end), ...attributes(9, span.attributes),
    ...span.events.map(event => message(11, fixed(1, event.time), bytes(2, event.name))),
    ...(span.error ? [message(15, integer(3, 2))] : []))));
}

export const bounds = [0.005, 0.01, 0.025, 0.05, 0.075, 0.1, 0.25, 0.5, 0.75, 1, 2.5, 5, 7.5, 10];
const explicitBounds = bytes(7, Buffer.concat(bounds.map(double)));
export function metrics(start, end, durations, events) {
  const times = [fixed(2, start), fixed(3, end)];
  const cumulative = integer(2, 2);
  const entries = [];
  if (durations.size) {
    const points = Array.from(durations.values(), point => message(1,
      ...times, fixed(4, point.count), Buffer.concat([varint(5 * 8 + 1), double(point.sum)]),
      ...point.buckets.map(count => fixed(6, count)), explicitBounds, ...attributes(9, point.attributes)));
    entries.push(message(2, bytes(1, "http.server.request.duration"), bytes(3, "s"), message(9, ...points, cumulative)));
  }
  if (events.size) {
    const points = Array.from(events.values(), point => message(1,
      ...times, fixed(6, point.count), ...attributes(7, point.attributes)));
    entries.push(message(2, bytes(1, "repotown.auth.events"), message(7, ...points, cumulative, integer(3, 1))));
  }
  return envelope(entries);
}

const paths = {
  traces: "/opentelemetry.proto.collector.trace.v1.TraceService/Export",
  metrics: "/opentelemetry.proto.collector.metrics.v1.MetricsService/Export",
};
const empty = Buffer.alloc(5), emptyPartial = Buffer.from([0, 0, 0, 0, 2, 10, 0]);

// Only an empty ExportResponse (including an empty partial_success) is
// unconditional success. Never retain or log collector diagnostics.
function send(client, signal, body) {
  return new Promise((resolve, reject) => {
    const stream = client.request({
      ":method": "POST", ":path": paths[signal], "content-type": "application/grpc",
      te: "trailers", "grpc-timeout": "3S",
    });
    let valid = false, status, response = Buffer.alloc(0);
    stream.on("response", headers => {
      valid = headers[":status"] === 200 && /^application\/grpc(?:\+proto)?$/.test(headers["content-type"]);
      status = headers["grpc-status"];
    });
    stream.on("trailers", headers => { status = headers["grpc-status"]; });
    stream.on("data", chunk => {
      if (response.length + chunk.length > emptyPartial.length) {
        valid = false;
        stream.close();
      } else response = Buffer.concat([response, chunk]);
    });
    stream.on("error", reject);
    stream.on("end", () => resolve(valid && status === "0" && (response.equals(empty) || response.equals(emptyPartial))));
    stream.on("close", () => resolve(false));
    const header = Buffer.alloc(5);
    header.writeUInt32BE(body.length, 1);
    stream.end(Buffer.concat([header, body]));
  });
}

export async function exportBatch({ endpoint, secureContext }, batch) {
  const client = connect(endpoint, { secureContext, rejectUnauthorized: true, settings: { enablePush: false } });
  client.on("error", () => client.destroy());
  const timeout = setTimeout(() => client.destroy(), 3000);
  try {
    const signals = Object.keys(batch);
    const results = await Promise.allSettled(signals.map(signal => send(client, signal, batch[signal])));
    return signals.filter((_, i) => results[i].status !== "fulfilled" || !results[i].value);
  } finally {
    clearTimeout(timeout);
    client.destroy();
  }
}
