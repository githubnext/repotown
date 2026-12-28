import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { parseCLI, startPreview } from "../src/runtime/serve.mjs";
import { startObservation } from "../src/engine/observability-trial.js";
import { otlp } from "../src/engine/otel.js";
import { tcpAddress } from "./address.mjs";
import { cityTest } from "./city-browser.mjs";

async function receiver(t, requests) {
  const server = createServer(async (req, res) => {
    let json = "";
    for await (const chunk of req) json += chunk;
    requests.push({ url: req.url, headers: req.headers, body: JSON.parse(json) });
    if (req.url === "/redirect") return res.writeHead(307, { Location: "/another-collector" }).end("private response");
    res.end("{}");
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", () => resolve()));
  t.after(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${tcpAddress(server).port}`;
}

async function preview(t, env, args = ["--forward-otel"]) {
  const result = await startPreview({ ...parseCLI(args), env, port: 0 });
  t.after(() => new Promise(resolve => result.server.close(resolve)));
  return result;
}

test("simulated export needs both opt-ins and never enables a hosted, live or shared relay", async t => {
  const requests = [], endpoint = await receiver(t, requests);
  const env = { OTEL_EXPORTER_OTLP_ENDPOINT: endpoint };
  for (const server of [await preview(t, env, []), await preview(t, { ...env, OTEL_SDK_DISABLED: "TRUE" })]) {
    assert.equal(server.otelUrl, undefined);
    assert.doesNotMatch(await (await fetch(`${server.url}preview.json`)).text(), /repotown-otel/);
    assert.equal((await fetch(`${server.url}.repotown/otel/logs`)).status, 404);
  }
  await assert.rejects(preview(t, {}), /OTEL_EXPORTER_OTLP_ENDPOINT/);
  for (const args of [["--city-read"], ["--room"], ["--multiplayer"], ["--hosted", "--hosted-url", endpoint]])
    await assert.rejects(preview(t, env, ["--forward-otel", ...args]), /single-player simulation/);
  await assert.rejects(preview(t, { ...env, OTEL_EXPORTER_OTLP_PROTOCOL: "grpc" }), /http\/json/);
  await assert.rejects(preview(t, { OTEL_EXPORTER_OTLP_ENDPOINT: "http://collector.example" }), /HTTPS/);
  await assert.rejects(preview(t, { ...env, OTEL_EXPORTER_OTLP_HEADERS: "Authorization=hidden%0a" }),
    error => !String(error).includes("hidden") && /Invalid OTLP headers/.test(String(error)));
  assert.deepEqual(requests, []);
});

test("only private same-origin simulated requests reach a fixed signal endpoint; redirects stay private", async t => {
  const requests = [], endpoint = await receiver(t, requests);
  const { url, otelUrl } = await preview(t, { OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: `${endpoint}/redirect`,
    OTEL_EXPORTER_OTLP_METRICS_ENDPOINT: endpoint, OTEL_METRICS_EXPORTER: "none",
    OTEL_EXPORTER_OTLP_HEADERS: "Authorization=Bearer%20private" });
  const key = new URLSearchParams(new URL(otelUrl).hash.slice(1)).get("otel");
  const settings = await (await fetch(`${url}preview.json`)).text();
  assert.equal(JSON.parse(settings).meta["repotown-otel"], "logs");
  for (const value of [key, "private", endpoint]) assert.ok(!settings.includes(value));
  assert.ok(!otelUrl.includes("private") && !otelUrl.includes(endpoint));
  assert.doesNotMatch(await (await fetch(`${url}preview.json`, { headers: { forwarded: "for=localhost" } })).text(), /repotown-otel/);
  const trial = startObservation({ mode: "manual", policy: "comprehensive" });
  for (let i = 0; i < 8; i++) trial.step();
  const body = otlp(trial.snapshot().otel, "logs");
  const post = (data, headers = {}, signal = "logs") => fetch(`${url}.repotown/otel/${signal}`, {
    method: "POST", body: JSON.stringify(data), headers: { "Content-Type": "application/json",
      Origin: new URL(url).origin, Authorization: `Bearer ${key}`, ...headers },
  });
  assert.equal((await post(body, { Authorization: "" })).status, 401);
  assert.equal((await post(body, { Origin: endpoint })).status, 403);
  assert.equal((await post(body, { "X-Forwarded-For": "127.0.0.1" })).status, 403);
  assert.equal((await post(body, {}, "metrics")).status, 404);
  assert.equal((await post({ resourceLogs: [...body.resourceLogs, {}] })).status, 400);
  assert.equal((await post({ ...body, endpoint })).status, 400);
  assert.deepEqual(requests, []);
  const response = await post(body);
  assert.equal(response.status, 502);
  assert.doesNotMatch(await response.text(), /private|redirect/);
  assert.deepEqual(requests.map(r => r.url), ["/redirect"]);
  assert.equal(requests[0].headers.authorization, "Bearer private");
  assert.deepEqual(requests[0].body, body);
});

function signalRows(body, signal) {
  const type = { traces: "Spans", logs: "Logs", metrics: "Metrics" }[signal];
  return body[`resource${type}`].flatMap(group => {
    const scopes = Object.entries(group).find(([key]) => key === `scope${type}`)?.[1];
    assert.ok(Array.isArray(scopes), `Missing OTLP ${type} scopes`);
    return scopes.flatMap(({ scope, spans, logRecords, metrics }) => {
      // A histogram can outlive its trace exemplars; compare metric point identities.
      const rows = spans?.map(s => s.spanId) ?? logRecords ?? metrics.flatMap(({ name, sum, histogram, gauge }) =>
        (sum ?? histogram ?? gauge).dataPoints.map(({ timeUnixNano, attributes }) => ({ name, timeUnixNano, attributes })));
      return rows.map(row => JSON.stringify([group.resource.attributes, scope, row]));
    });
  });
}

const batches = [];
cityTest("the private simulation link sends each retained interval once using server-side OTLP settings", async ({ t, navigate, evaluate }) => {
  await navigate("?demo&production&observability&cityTime");
  const advance = () => evaluate(async ({ town, RepoTown, location, sessionStorage }) => {
    const v = town.viewer;
    await v.ui.ready;
    const settled = new Promise(resolve => {
      const off = v.world.onProductionSettled(() => { off(); resolve(v.world.production); });
    });
    RepoTown.advanceTime(v.debugId, { wall: 4 });
    const { at, otel } = await settled;
    return { at, otel, hash: location.hash, stored: sessionStorage.getItem("repotown-otel") };
  });
  const routes = { "/base/v1/traces": "traces", "/custom": "logs", "/base/v1/metrics": "metrics" };
  const signals = Object.values(routes);
  const expected = { traces: new Set(), logs: new Set(), metrics: new Set() };
  const first = await advance();
  assert.equal(first.hash, "");
  assert.equal(first.stored, null);
  assert.equal(first.at, 2.25);
  assert.ok(first.otel.spans.length && first.otel.logs.length && first.otel.metrics.length && first.otel.healthHistory.length);
  async function expectExport({ otel }) {
    // The receiver is cumulative even after the local collector expires exported spans.
    for (const signal of signals) {
      const rows = signalRows(otlp(otel, signal), signal);
      assert.equal(new Set(rows).size, rows.length, `Ambiguous ${signal} fixture`);
      for (const row of rows) expected[signal].add(row);
    }
    await t.waitFor(() => {
      const received = { traces: [], logs: [], metrics: [] };
      for (const { url, body, headers } of batches) {
        assert.ok(Object.hasOwn(routes, url), `Unexpected collector route: ${url}`);
        assert.equal(headers["content-type"], "application/json");
        assert.equal(headers.authorization, url === "/custom" ? "Bearer log" : "Bearer shared");
        for (const resource of Object.values(body)[0])
          assert.ok(resource.resource.attributes.some(a => a.key === "repotown.simulated" && a.value.boolValue === true));
        received[routes[url]].push(...signalRows(body, routes[url]));
      }
      for (const signal of signals) assert.deepEqual(received[signal].sort(), [...expected[signal]].sort(), signal);
    }, { timeout: 10000 });
  }
  await expectExport(first);
  const last = await advance();
  assert.equal(last.at, 4.75);
  assert.ok(first.otel.spans.some(s => !last.otel.spans.some(row => row.spanId === s.spanId)), "Expected traces to expire");
  await expectExport(last);
}, async t => {
  const endpoint = await receiver(t, batches);
  return { forwardOtel: true, env: { OTEL_EXPORTER_OTLP_ENDPOINT: `${endpoint}/base/`,
    OTEL_EXPORTER_OTLP_PROTOCOL: "http/json", OTEL_EXPORTER_OTLP_HEADERS: "Authorization=Bearer%20shared",
    OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: `${endpoint}/custom`, OTEL_EXPORTER_OTLP_LOGS_HEADERS: "Authorization=Bearer%20log" } };
});
