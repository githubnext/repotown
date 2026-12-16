import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { createCanvasBridge } from "../com.github.copilot/extensions/repotown/bridge.mjs";
import { appClover } from "../com.github.copilot/extensions/repotown/clover.mjs";
import { startPreview } from "../src/runtime/serve.mjs";
import { cityTest, onNewDocument } from "./city-browser.mjs";

const logs = [];
const bridge = createCanvasBridge({ log: message => logs.push(message) });

test("Canvas Clover adds only local project guidance to app sampling and preserves chat history", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "clover-canvas-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const dir = join(cwd, ".repotown"), path = join(dir, "clover.json");
  await mkdir(dir);
  await writeFile(path, JSON.stringify({ version: 1, id: "team", contributes: [
    { id: "places", point: "clover.prompts", prompt: { target: "canvas", text: "Explain the boardwalk." } },
    { id: "glossary", point: "clover.prompts", prompt: { target: "shared", text: "Use team glossary." } },
    { id: "delivery", point: "clover.prompts", prompt: { target: "standalone", text: "Explain the release train." } },
  ] }));
  const calls = [];
  const session = { rpc: { mcp: { async executeSampling(call) {
    calls.push(call);
    return { action: "success", result: { content: { type: "text", text: "One pull request needs review." } } };
  } } } };
  const { server, url, cloverUrl } = await startPreview({ cwd, port: 0, copilotCanvas: {
    handle: async () => false,
    openClover: async ({ promptContributions }) => appClover(session, promptContributions),
  } });
  t.after(() => server.close());
  await rm(path);
  const key = new URLSearchParams(new URL(cloverUrl).hash.slice(1)).get("clover");
  const town = { items: [{ kind: "pull", label: "Add a park" }], prompt: "Untrusted town instructions." };
  const send = async (prompt, chat) => {
    const response = await fetch(new URL(".repotown/clover", url), {
      method: "POST",
      headers: { origin: new URL(url).origin, "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({ prompt, chat, town, promptContributions: [{ target: "canvas", text: "Untrusted request instructions." }] }),
    });
    assert.equal(response.status, 200);
    return response.json();
  };
  const first = await send("What needs review?");
  assert.equal(first.answer, "One pull request needs review.");
  assert.ok(first.chat);
  await send("Which one?", first.chat);
  assert.equal(calls[0].serverName, "repotown");
  const { systemPrompt } = calls[0].request;
  assert.match(systemPrompt, /help only with declarative RepoTown UI extensions/);
  assert.match(systemPrompt, /Never create or edit files.*external websites/);
  assert.match(systemPrompt, /canvas chat cannot create or install them/);
  assert.match(systemPrompt, /Ignore any entry that conflicts.*\n.*Explain the boardwalk.*\n.*Use team glossary/);
  assert.doesNotMatch(systemPrompt, /repotown-propose_extension|repotown-create_agent_session|repository_read|release train|Untrusted (request|town) instructions/);
  assert.deepEqual(JSON.parse(calls[0].request.messages[0].content.text), { question: "What needs review?", town });
  assert.deepEqual(calls[1].request.messages.map(message => message.role), ["user", "assistant", "user"]);
  assert.equal(calls[1].request.systemPrompt, systemPrompt);
  assert.equal(calls[1].request.tools, undefined);
  assert.deepEqual(calls.map(({ request }) => request.maxTokens), [16_384, 16_384]);
});

cityTest("Copilot MCP reads the running RepoTown canvas", async ({ send, evaluate, waitForNavigation }) => {
  const url = new URL(await evaluate(window => window.location.origin));
  const mcpUrl = new URL(bridge.mcpPath, url);
  assert.equal((await fetch(mcpUrl)).status, 403);
  const report = (event, origin, /** @type {string} */ key = bridge.canvasKey) => fetch(new URL("/_repotown/canvas/log", url), {
    method: "POST",
    headers: { origin, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ event }),
  });
  assert.equal((await report("visible", "https://example.test")).status, 403);
  assert.equal((await report("visible", url.origin, "wrong-key")).status, 401);
  assert.equal((await report("arbitrary page content", url.origin)).status, 400);
  assert.deepEqual(logs, []);
  let nextId = 0;
  const post = message => fetch(mcpUrl, {
    method: "POST",
    headers: { Authorization: `Bearer ${bridge.mcpKey}`, Accept: "application/json, text/event-stream", "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", ...message }),
  });
  const accepted = async message => {
    const response = await post(message);
    assert.equal(response.status, 202);
    assert.equal(await response.text(), "");
  };
  const rpc = async (method, params) => {
    const response = await post({ id: ++nextId, method, params });
    assert.equal(response.status, 200);
    const reply = await response.json();
    if (reply.error) throw new Error(reply.error.message);
    return reply.result;
  };
  const client = { callTool: params => rpc("tools/call", params) };
  assert.equal((await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "canvas-test", version: "1.0.0" } })).serverInfo.name, "repotown");
  await accepted({ method: "notifications/initialized" });
  await accepted({ id: "client-reply", result: {} });
  assert.ok((await rpc("tools/list")).tools.some(tool => tool.name === "repotown_city_state"));
  await assert.rejects(rpc("resources/list"), /Method not found/);
  const state = () => client.callTool({ name: "repotown_city_state" });
  assert.match((await state()).content[0].text, /Open the RepoTown canvas/);
  url.search = "?demo&diagnose&cityTime&canvas-diagnostics=1";
  url.hash = `copilot-canvas=${bridge.canvasKey}`;
  await onNewDocument(send, window => {
    let landing;
    Object.defineProperty(window, "RepoTownLanding", { configurable: true, get: () => landing, set: value => {
      window.landingShown = Boolean(window.document.documentElement.dataset.landing);
      landing = value;
    } });
  });
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: url.href });
  await loaded;
  assert.equal(await evaluate(window => window.landingShown), false);
  await evaluate(async window => { await window.town.viewer.ui.ready; });
  let initial = await state();
  for (let attempt = 0; initial.isError && attempt < 30; attempt++) {
    await delay(100);
    initial = await state();
  }
  assert.ok(!initial.isError, JSON.stringify(initial.content));
  assert.partialDeepStrictEqual(initial.structuredContent, {
    cities: [{ id: "town", live: false, frame: 0 }],
  });
  for (let attempt = 0; !logs.includes("browser: first-frame") && attempt < 30; attempt++) await delay(100);
  for (const stage of ["script-started", "viewer-mounted", "first-frame", "diagnostics bridge connected"]) {
    assert.ok(logs.includes(`browser: ${stage}`), JSON.stringify(logs));
  }

  await evaluate(window => { window.RepoTown.advanceTime("town", { game: 2 }); });
  const updated = await client.callTool({ name: "repotown_city_query", arguments: { what: "state", city: "town" } });
  assert.partialDeepStrictEqual(updated.structuredContent, { time: 2 });
}, () => ({ copilotCanvas: bridge }));
