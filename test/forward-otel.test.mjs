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

const batches = [];
cityTest("the private simulation link sends each retained interval once using server-side OTLP settings", async ({ navigate, evaluate }) => {
  await navigate("?demo&production&observability&cityTime");
  const expected = await evaluate(async ({ town, RepoTown, location, sessionStorage, requestAnimationFrame }) => {
    const v = town.viewer;
    await v.ui.ready;
    RepoTown.advanceTime(v.debugId, { wall: 8 });
    for (let i = 0; i < 200; i++) {
      const state = v.world.production;
      if (state?.at >= 4.75 && !v.world.productionPending) return {
        hash: location.hash, stored: sessionStorage.getItem("repotown-otel"),
        spans: state.otel.spans.map(s => s.spanId).sort(), logs: state.otel.logs.length, health: state.otel.healthHistory.length,
      };
      await new Promise(requestAnimationFrame);
    }
    throw new Error("Waiting for a simulated production interval");
  });
  assert.equal(expected.hash, "");
  assert.equal(expected.stored, null);
  assert.ok(expected.spans.length && expected.logs && expected.health);
  await evaluate(() => new Promise(resolve => setTimeout(resolve, 2300)));
  const spans = [], logs = [], health = [];
  for (const { url, body, headers } of batches) {
    assert.equal(headers["content-type"], "application/json");
    assert.equal(headers.authorization, url === "/custom" ? "Bearer log" : "Bearer shared");
    for (const resource of Object.values(body)[0])
      assert.ok(resource.resource.attributes.some(a => a.key === "repotown.simulated" && a.value.boolValue === true));
    if (url === "/base/v1/traces") spans.push(...body.resourceSpans.flatMap(r => r.scopeSpans[0].spans.map(s => s.spanId)));
    else if (url === "/custom") logs.push(...body.resourceLogs.flatMap(r => r.scopeLogs[0].logRecords));
    else {
      assert.equal(url, "/base/v1/metrics");
      health.push(...body.resourceMetrics.flatMap(r => r.scopeMetrics[0].metrics)
        .filter(m => m.name === "repotown.collector.queued").flatMap(m => m.gauge.dataPoints));
    }
  }
  assert.deepEqual(spans.sort(), expected.spans);
  assert.equal(logs.length, expected.logs);
  assert.equal(health.length, expected.health);
}, async t => {
  const endpoint = await receiver(t, batches);
  return { forwardOtel: true, env: { OTEL_EXPORTER_OTLP_ENDPOINT: `${endpoint}/base/`,
    OTEL_EXPORTER_OTLP_PROTOCOL: "http/json", OTEL_EXPORTER_OTLP_HEADERS: "Authorization=Bearer%20shared",
    OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: `${endpoint}/custom`, OTEL_EXPORTER_OTLP_LOGS_HEADERS: "Authorization=Bearer%20log" } };
});
