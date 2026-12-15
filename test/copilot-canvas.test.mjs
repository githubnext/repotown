import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createCanvasBridge } from "../.github/extensions/repotown/bridge.mjs";
import { appClover } from "../.github/extensions/repotown/clover.mjs";
import { cityTest } from "./city-browser.mjs";

const logs = [];
const bridge = createCanvasBridge({ log: message => logs.push(message) });

test("Clover uses the app's sampling connection with town context and chat history", async () => {
  const calls = [];
  const session = { rpc: { mcp: { async executeSampling(call) {
    calls.push(call);
    return { action: "success", result: { content: { type: "text", text: "One pull request needs review." } } };
  } } } };
  const clover = appClover(session);
  const town = { items: [{ kind: "pull", label: "Add a park" }] };
  assert.deepEqual(await clover.send("What needs review?", town), { answer: "One pull request needs review." });
  await clover.send("Which one?", town);
  assert.equal(calls[0].serverName, "repotown");
  assert.deepEqual(JSON.parse(calls[0].request.messages[0].content.text), { question: "What needs review?", town });
  assert.deepEqual(calls[1].request.messages.map(message => message.role), ["user", "assistant", "user"]);
  assert.equal(calls[1].request.tools, undefined);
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
  const client = new Client({ name: "canvas-test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(mcpUrl, {
    requestInit: { headers: { Authorization: `Bearer ${bridge.mcpKey}` } },
  }));
  try {
    const state = () => client.callTool({ name: "repotown_city_state" });
    assert.match((await state()).content[0].text, /Open the RepoTown canvas/);
    url.search = "?demo&diagnose&cityTime&canvas-diagnostics=1";
    url.hash = `copilot-canvas=${bridge.canvasKey}`;
    const loaded = waitForNavigation();
    await send("Page.navigate", { url: url.href });
    await loaded;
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
  } finally {
    await client.close();
  }
}, () => ({ copilotCanvas: bridge }));
