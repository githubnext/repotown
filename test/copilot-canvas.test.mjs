import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { createCanvasBridge } from "../com.github.copilot/extensions/repotown/bridge.mjs";
import { appClover } from "../com.github.copilot/extensions/repotown/clover.mjs";
import { fitCheckout } from "../com.github.copilot/extensions/repotown/fit.mjs";
import { startPreview } from "../src/runtime/serve.mjs";
import workshop from "../src/engine/cards/games.json" with { type: "json" };
import { cityTest, onNewDocument } from "./city-browser.mjs";

const logs = [];
const bridge = createCanvasBridge({ log: (message, view) => {
  if (view) logs.push(message);
} });

test("Canvas fitting skips concurrent opens, retries sparse history and never follows a linked .repotown", async t => {
  const root = await mkdtemp(join(tmpdir(), "canvas-fit-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const checkout = { root, repo: "octo/current" };
  const dir = join(root, ".repotown");
  await symlink(root, dir, "dir");
  const run = async args => args[0] !== "api" ? "[]" : args[1] === "rate_limit" ? "500" :
    "HTTP/2 200 OK\r\nX-RateLimit-Remaining: 500\r\n\r\n[]";
  await assert.rejects(fitCheckout(checkout, { run }), /regular directory/);
  await rm(dir);
  const fitting = assert.rejects(fitCheckout(checkout, { run }), /Not enough recent/);
  assert.match(await fitCheckout(checkout, { run: assert.fail }), /already running/);
  await fitting;
  const archive = join(dir, "playbooks", ".fit");
  assert.deepEqual(await readdir(archive), []);
  await assert.rejects(fitCheckout(checkout, { run: async () => { throw new Error("Offline"); } }), /GitHub API request failed/);
  assert.deepEqual(await readdir(archive), []);
});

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
    return answerUi(response, url, key, { points: ["hud.widgets"], approved: null });
  };
  const first = await send("What needs review?");
  assert.equal(first.answer, "One pull request needs review.");
  assert.ok(first.chat);
  await send("Which one?", first.chat);
  assert.equal(calls[0].serverName, "repotown");
  const { systemPrompt } = calls[0].request;
  assert.match(systemPrompt, /help only with declarative RepoTown UI extensions/);
  assert.match(systemPrompt, /Never create or edit files.*external websites/);
  assert.match(systemPrompt, /fenced code block tagged repotown-extension/);
  assert.match(systemPrompt, /hud\.widgets: Use a live binding/);
  assert.match(systemPrompt, /Ignore any entry that conflicts.*\n.*Explain the boardwalk.*\n.*Use team glossary/);
  assert.doesNotMatch(systemPrompt, /repotown-propose_extension|repotown-create_agent_session|repository_read|release train|Untrusted (request|town) instructions/);
  assert.deepEqual(JSON.parse(calls[0].request.messages[0].content.text),
    { question: "What needs review?", town, ui: { points: ["hud.widgets"], approved: null } });
  assert.deepEqual(calls[1].request.messages.map(message => message.role), ["user", "assistant", "user"]);
  assert.equal(calls[1].request.systemPrompt, systemPrompt);
  assert.equal(calls[1].request.tools, undefined);
  assert.deepEqual(calls.map(({ request }) => request.maxTokens), [16_384, 16_384]);
});

async function answerUi(response, url, key, result) {
  for (;;) {
    const body = await response.json();
    if (!body.queryId) return body;
    assert.equal(body.ui.customOnly, true);
    response = await fetch(new URL(".repotown/clover", url), {
      method: "POST",
      headers: { origin: new URL(url).origin, "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({ chat: body.chat, queryId: body.queryId, result }),
    });
  }
}

test("Canvas Clover validates proposed extensions and summarizes them independently", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "clover-canvas-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const installed = { id: "old", point: "hud.widgets", widget: { type: "text", value: { template: "Old" } } };
  const proposed = [installed, { id: "inbox", point: "hud.widgets", widget: { type: "text", value: { template: "Inbox: {openIssues}" } } }];
  const block = contributes => `Check the HUD.\n\`\`\`repotown-extension\n${JSON.stringify({ contributes })}\n\`\`\``;
  const replies = [block([{ id: "bad", point: "hud.widgets" }]), block(proposed), "Adds an Inbox counter."];
  const calls = [];
  const session = { rpc: { mcp: { async executeSampling(call) {
    calls.push(call);
    return { action: "success", result: { content: { type: "text", text: replies.shift() } } };
  } } } };
  const { server, url, cloverUrl } = await startPreview({ cwd, port: 0, copilotCanvas: {
    handle: async () => false,
    openClover: async ({ promptContributions }) => appClover(session, promptContributions),
  } });
  t.after(() => server.close());
  const key = new URLSearchParams(new URL(cloverUrl).hash.slice(1)).get("clover");
  const post = body => fetch(new URL(".repotown/clover", url), {
    method: "POST",
    headers: { origin: new URL(url).origin, "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
  });
  assert.deepEqual(await (await post({ extensions: "load", scope: "town" })).json(), { tiles: [], browser: true });
  const approved = { version: 1, id: "clover.planetarium", contributes: [installed] };
  const reply = await answerUi(await post({ prompt: "Add an inbox counter", town: { items: [] } }), url, key,
    { points: ["hud.widgets"], approved, projection: { audience: "developer" } });
  assert.equal(reply.answer, "Check the HUD.");
  assert.deepEqual(reply.contributes, proposed);
  assert.equal(reply.summary, "Adds an Inbox counter.");
  assert.ok(reply.proposal);
  assert.equal(calls.length, 3);
  const repair = calls[1].request.messages.at(-1).content.text;
  assert.match(repair, /failed validation: .*extension\.contributes\[0\]\.widget: missing required property \(required: widget/);
  assert.match(repair, /Contribution point: hud\.widgets/);
  assert.match(calls[2].request.systemPrompt, /untrusted data.*\n.*contribution IDs/s);
  assert.deepEqual(JSON.parse(calls[2].request.messages[0].content.text), { installed: [installed], proposed });
});

test("Canvas Clover /cards repairs missing faces and proposes a deck without dropping installed entries", async () => {
  const keep = { id: "old", point: "hud.widgets", widget: { type: "text", value: "Keep me" } };
  const deck = { id: "sky", point: "city.decks", view: { title: "Sky", cards: ["comet", "comet"] } };
  const face = { id: "comet", point: "city.cards", view: { title: "Comet" } };
  const block = contributes => `\`\`\`repotown-extension\n${JSON.stringify({ contributes })}\n\`\`\``;
  const replies = [block([keep, deck]), block([keep, deck, face]), "Adds a deck of two comets."];
  const calls = [];
  const clover = appClover({ rpc: { mcp: { async executeSampling({ request }) {
    calls.push(request);
    return { action: "success", result: { content: { type: "text", text: replies.shift() } } };
  } } } });
  const result = await clover.send("/cards Create a comet deck", {}, async () => ({ approved: { contributes: [keep] } }));
  assert.match(calls[0].systemPrompt, /name: cards[\s\S]*city\.cards[\s\S]*city\.decks/);
  assert.match(calls[1].messages.at(-1).content.text, /unknown card comet/);
  assert.deepEqual(result.contributes, [keep, deck, face]);
  assert.equal(result.summary, "Adds a deck of two comets.");
});

cityTest("Canvas Clover repairs a stall, revises a pending game and installs only the player's choice", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, town, frames2 }) => {
    const chat = document.querySelector(".clover-console"), card = chat.querySelector(".clover-plan");
    const viewer = town.viewer;
    const game = () => viewer.planetariums.manifest("clover.planetarium")?.contributes.at(-1).view.win ?? null;
    async function ask(text, expected) {
      if (chat.querySelector("form").hidden) document.querySelector(".clover-toggle").click();
      chat.querySelector("input").value = text;
      chat.querySelector("form").requestSubmit();
      for (let i = 0; i < 120; i++) {
        await frames2();
        if (chat.textContent.includes(expected)) return game();
      }
      throw new Error(chat.textContent);
    }
    const initial = await ask("/cards Create a duel", "Original goal");
    const revision = await ask("Make it shorter", "Shorter goal");
    card.querySelector("button").click();
    for (let i = 0; i < 120 && !card.hidden; i++) await frames2();
    const installed = await ask("What changed?", "Confirmed revision");
    return [initial, revision, installed];
  });
  assert.deepEqual(result, [null, null, "score >= 2"]);
}, async t => {
  const cwd = await mkdtemp(join(tmpdir(), "clover-game-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const original = workshop.contributes.slice(0, 4);
  const stalled = structuredClone(original), shorter = structuredClone(original);
  stalled[3].view.actions[0].phase = "build";
  shorter[3].view.win = "score >= 2";
  const block = contributes => `\`\`\`repotown-extension\n${JSON.stringify({ contributes })}\n\`\`\``;
  const replies = [
    () => block(stalled),
    text => { assert.match(text, /"stalled":4/); return block(original); },
    text => { assert.deepEqual(JSON.parse(text), { installed: [], proposed: original }); return "Original goal"; },
    text => {
      const { ui } = JSON.parse(text);
      assert.equal(ui.approved, null);
      assert.deepEqual(ui.draft.contributes, original);
      assert.ok(ui.playtest[0].matches.every(row => row.turns > 1));
      return block(shorter);
    },
    text => { assert.deepEqual(JSON.parse(text), { installed: [], proposed: shorter }); return "Shorter goal"; },
    text => {
      const { ui } = JSON.parse(text);
      assert.equal(ui.draft, undefined);
      assert.deepEqual(ui.approved.contributes, shorter);
      assert.ok(ui.cardGames.games.some(game => game.id === "clover.planetarium:duel"));
      assert.ok(ui.playtest[0].matches.every(row => row.turns === 1));
      return "Confirmed revision";
    },
  ];
  return { cwd, copilotCanvas: { ...createCanvasBridge(),
    openClover: async () => appClover({ rpc: { mcp: { async executeSampling({ request }) {
      const text = replies.shift()(request.messages.at(-1).content.text);
      return { action: "success", result: { content: { type: "text", text } } };
    } } } }),
  } };
});

cityTest("Canvas Clover sees installed cut scenes outside the selected Planetarium", async ({ navigate, evaluate }) => {
  const extensions = ["cinema", "studio"].map(id => ({ version: 1, id, contributes: [
    { id: "tour", point: "city.cutScenes", view: { title: `${id} tour`, scenes: [{ at: 0, target: "$pr" }] } },
  ] }));
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify({ extensions }))}`);
  const answer = await evaluate(async ({ document, town, requestAnimationFrame }) => {
    await town.viewer.planetariums.ready;
    for (let i = 0; i < 120 && !document.querySelector(".clover-toggle"); i++) await new Promise(requestAnimationFrame);
    document.querySelector(".clover-toggle").click();
    const chat = document.querySelector(".clover-console");
    const input = chat.querySelector("input");
    input.value = "/cards";
    input.dispatchEvent(new Event("input"));
    const cards = [...chat.querySelectorAll(".clover-commands strong")].map(el => el.textContent);
    input.value = "/scene-";
    input.dispatchEvent(new Event("input"));
    const skills = [...chat.querySelectorAll(".clover-commands strong")].map(el => el.textContent);
    input.value = "/scene-design List installed cut scenes to use as starting points";
    chat.querySelector("form").requestSubmit();
    for (let i = 0; i < 120 && !chat.textContent.includes("Scenes:"); i++) await new Promise(requestAnimationFrame);
    return { cards, skills, reply: chat.textContent };
  });
  assert.ok(answer.cards.includes("/cards"));
  assert.deepEqual(answer.skills.sort(), ["/scene-design", "/scene-graphics", "/scene-layout", "/scene-repair"]);
  assert.match(answer.reply, /Scenes: cinema:tour \(cinema tour: pr\), studio:tour \(studio tour: pr\)/);
}, async () => ({ copilotCanvas: {
  ...createCanvasBridge(),
  openClover: async () => appClover({ rpc: { mcp: { async executeSampling({ request }) {
    assert.match(request.systemPrompt, /Selected authoring skill:\n---\nname: scene-design/);
    const { ui } = JSON.parse(request.messages.at(-1).content.text);
    const scenes = ui.cutScenes.map(s => `${s.id} (${s.title}: ${s.parameters.join(", ")})`);
    return { action: "success", result: { content: { type: "text", text: `Scenes: ${scenes.join(", ")}` } } };
  } } } }),
} }));

cityTest("Canvas opens and reloads a writable live town without exposing the city key", async ({ send, evaluate, waitForNavigation }) => {
  const writes = [];
  let stars = 5;
  const run = async args => {
    if (args[0] === "repo") return JSON.stringify({ nameWithOwner: args[2], stargazerCount: stars, viewerHasStarred: !!writes.length });
    if (args[1] === "user") return "octocat";
    if (args[1] === "--method=PUT") writes.push(args);
    return "[]";
  };
  const canvas = createCanvasBridge();
  const { server, city, cityUrl } = await startPreview({ port: 0, copilotCanvas: canvas, city: { mode: "write", repo: "octo/current", run } });
  try {
    const url = canvas.launchUrl(cityUrl, "live");
    assert.ok(!url.href.includes(city.token));
    for (const method of ["Page.navigate", "Page.reload"]) {
      const loaded = waitForNavigation();
      await send(method, method === "Page.navigate" ? { url: url.href } : {});
      await loaded;
      assert.deepEqual(await evaluate(async window => {
        for (let i = 0; !window.town?.viewer && i < 100; i++) await new Promise(r => window.setTimeout(r, 50));
        const viewer = window.town.viewer;
        await viewer.ui.ready;
        return [viewer.world.live, viewer.model.name, viewer.live.mode, window.location.href];
      }), [true, "octo/current", "write", url.href]);
    }
    const changePolling = value => evaluate(async ({ document }, value) => {
      document.querySelector("button.settings").click();
      const select = document.querySelector("#settings #polling");
      select.value = value;
      select.dispatchEvent(new Event("change"));
      while (select.disabled) await new Promise(resolve => setTimeout(resolve, 20));
      document.querySelector("#settings .close").click();
    }, value);
    await changePolling("0");
    assert.equal(city.state().polling.enabled, false);
    stars++;
    await changePolling("5000");
    assert.equal(city.interval, 5000);
    assert.equal(await evaluate(async ({ town }) => {
      for (let i = 0; i < 140 && town.viewer.model.stars !== 6; i++) await new Promise(resolve => setTimeout(resolve, 50));
      return town.viewer.model.stars;
    }), 6);
    assert.equal(await evaluate(({ town }) => {
      const el = town.viewer.el;
      el.querySelector('.ccity-sr [data-id="branch"]').click();
      el.querySelector('.ccity-details[open] [role=tab]:last-child').click();
      el.querySelector(".ccity-stars").click();
      return el.querySelector(".ccity-real:not([hidden])")?.textContent.includes("octo/current");
    }), true);
    assert.deepEqual(writes, []);
    await evaluate(({ town }) => town.viewer.el.querySelector(".ccity-real-yes").click());
    for (let i = 0; !writes.length && i < 30; i++) await delay(50);
    assert.deepEqual(writes, [["api", "--method=PUT", "user/starred/octo/current"]]);
  } finally {
    server.close();
  }
});

cityTest("Copilot MCP reads the running RepoTown canvas", async ({ send, evaluate, waitForNavigation }) => {
  const origin = await evaluate(window => window.location.origin);
  const launch = view => bridge.launchUrl(`${origin}/?demo&cityTime&canvas-diagnostics=1#clover=private-clover&models=private-models`, view);
  const url = launch("test-view");
  assert.equal(url.hash, "");
  assert.ok(url.searchParams.has("canvas-launch"));
  assert.ok(!url.href.includes(bridge.canvasKey) && !url.href.includes("private-"));
  const redeem = (link, view = "test-view", site = origin) => fetch(new URL("/_repotown/canvas/launch", url), {
    method: "POST", headers: { origin: site, "X-RepoTown-View": view, Authorization: `Bearer ${link.searchParams.get("canvas-launch")}` },
  });
  assert.equal((await redeem(url, "test-view", "https://example.test")).status, 403);
  assert.equal((await redeem(url, "another-view")).status, 401);
  const closed = launch("closed-view");
  bridge.closeView("closed-view");
  assert.equal((await redeem(closed, "closed-view")).status, 401);
  const mcpUrl = new URL(bridge.mcpPath, url);
  assert.equal((await fetch(mcpUrl)).status, 403);
  const report = (event, origin, /** @type {string} */ key = bridge.canvasKey, view = "test-view", elapsed = 0) => fetch(new URL("/_repotown/canvas/log", url), {
    method: "POST",
    headers: { origin, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ event, view, elapsed }),
  });
  assert.equal((await report("visible", "https://example.test")).status, 403);
  assert.equal((await report("visible", url.origin, "wrong-key")).status, 401);
  assert.equal((await report("arbitrary page content", url.origin)).status, 400);
  assert.equal((await report("visible", url.origin, bridge.canvasKey, "test\nview")).status, 400);
  assert.equal((await report("visible", url.origin, bridge.canvasKey, "test-view", -1)).status, 400);
  assert.deepEqual(logs, ["launch [test-view]: 403"]);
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
  const validate = async contributes => (await client.callTool({ name: "repotown_validate_extension", arguments: { contributes } })).structuredContent;
  assert.deepEqual(await validate([{ id: "triage", point: "picker.views", view: { heading: "Triage", filter: { kind: "issue", state: "open" } } }]),
    { valid: true, warnings: [] });
  assert.equal((await validate([{ id: "bad", point: "not-a-point" }])).valid, false);
  await assert.rejects(rpc("resources/list"), /Method not found/);
  const state = () => client.callTool({ name: "repotown_city_state" });
  assert.match((await state()).content[0].text, /Open the RepoTown canvas/);
  await onNewDocument(send, window => {
    let landing;
    Object.defineProperty(window, "RepoTownLanding", { configurable: true, get: () => landing, set: value => {
      window.landingShown = Boolean(window.document.documentElement.dataset.landing);
      landing = value;
    } });
  });
  const navigateCanvas = async (method, params = {}) => {
    // Rendering and the diagnostics stream start independently on each navigation.
    const start = logs.length;
    const loaded = waitForNavigation();
    await send(method, params);
    await loaded;
    const connected = () => logs.includes("browser: diagnostics bridge connected", start);
    for (let attempt = 0; !connected() && attempt < 100; attempt++) await delay(100);
    assert.ok(connected(), JSON.stringify(logs.slice(start)));
  };
  await navigateCanvas("Page.navigate", { url: url.href });
  assert.equal(await evaluate(window => window.landingShown), false);
  await evaluate(async window => { await window.town.viewer.ui.ready; });
  const initial = await state();
  assert.ok(!initial.isError, JSON.stringify(initial.content));
  assert.partialDeepStrictEqual(initial.structuredContent, {
    cities: [{ id: "town", live: false, frame: 0 }],
  });
  const findStage = (stage, view = "test-view") => logs.map(line => new RegExp(`^browser \\[${view} \\+(\\d+)ms\\]: ${stage}$`).exec(line)).find(Boolean);
  const waitForStage = async (stage, view) => {
    for (let attempt = 0; !findStage(stage, view) && attempt < 30; attempt++) await delay(100);
    assert.ok(findStage(stage, view), JSON.stringify(logs));
    return Number(findStage(stage, view)[1]);
  };
  const stages = ["bootstrap", "script-started", "mount-started", "viewer-mounted", "first-frame"];
  const elapsed = await Promise.all(stages.map(stage => waitForStage(stage)));
  assert.deepEqual(elapsed, elapsed.toSorted((a, b) => a - b));
  await waitForStage("page-loaded");
  assert.equal((await redeem(url)).status, 401);
  assert.equal(await evaluate(window => window.location.href), url.href);
  assert.ok(!logs.some(line => line.includes("history.")));
  assert.deepEqual(await evaluate(window => ["clover", "models"].map(name => window.sessionStorage.getItem(`repotown-${name}`))),
    ["private-clover", "private-models"]);
  assert.equal(await evaluate(window => {
    window.history.pushState({ value: "private-state" }, "", "#private-field=private-value");
    try {
      window.history.replaceState(null, "", "https://example.test/");
    } catch (error) {
      return error.name === "SecurityError" && window.history.state.value === "private-state";
    }
    return false;
  }), true);
  await waitForStage("history\\.pushState #1 returned; fragment \\[\\] -> \\[other\\]; path unchanged, query unchanged");
  await waitForStage("history\\.replaceState #2 threw; fragment \\[other\\] -> \\[other\\]; path unchanged, query unchanged");
  assert.ok(logs.every(line => !line.includes(bridge.canvasKey) && !line.includes("private-") && !line.includes(url.searchParams.get("canvas-launch"))));

  await evaluate(window => { window.RepoTown.advanceTime("town", { game: 2 }); });
  const updated = await client.callTool({ name: "repotown_city_query", arguments: { what: "state", city: "town" } });
  assert.partialDeepStrictEqual(updated.structuredContent, { time: 2 });

  await navigateCanvas("Page.reload");
  await evaluate(async window => { await window.town.viewer.ui.ready; });
  assert.partialDeepStrictEqual((await state()).structuredContent, { cities: [{ id: "town", time: 0 }] });
  assert.equal(logs.filter(line => line === "launch [test-view]: 200").length, 1);

  const wrapper = new URL("/_repotown/test.html", url);
  assert.doesNotMatch(await (await fetch(wrapper)).text(), /<script|<iframe/i);
  wrapper.search = launch("iframe-view").search;
  await navigateCanvas("Page.navigate", { url: wrapper.href });
  await waitForStage("first-frame", "iframe-view");
  assert.equal(await evaluate(window => window.document.querySelector("iframe")?.contentWindow.town.viewer != null), true);
  assert.partialDeepStrictEqual((await state()).structuredContent, { cities: [{ id: "town", time: 0 }] });

  // Same-origin canvas frames share tab storage. A second view must not invalidate the first.
  await navigateCanvas("Page.navigate", { url: url.href });
  assert.equal(await evaluate(window => window.town.viewer != null), true);
  assert.equal(logs.filter(line => line === "launch [test-view]: 200").length, 1);

  await send("Network.setBlockedURLs", { urls: ["https://avatars.githubusercontent.com/*", `${url.origin}/engine/city.js`] });
  const blocked = waitForNavigation();
  await send("Page.navigate", { url: launch("broken-view").href });
  await blocked;
  await waitForStage("bootstrap", "broken-view");
  await waitForStage("script-load-error", "broken-view");
  assert.equal(findStage("script-started", "broken-view"), undefined);
}, () => ({ copilotCanvas: bridge }));
