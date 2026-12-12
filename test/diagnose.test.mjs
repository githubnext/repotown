import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { findChrome, launch, serve } from "../scripts/browser.mjs";
import { cityQuery, parseCLI, inspectCity } from "../scripts/diagnose.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const chrome = findChrome();

test("diagnose CLI parses commands, arity and options without a browser", () => {
  assert.deepEqual(parseCLI(["--help"]), { help: true });
  assert.deepEqual(parseCLI(["http://x/", "city"]).args, []);
  const timed = parseCLI(["http://x/", "city", "town", "screenshot", "--game", "1.25"]);
  assert.deepEqual(timed.advance, { game: 1.25 });
  assert.ok(new URL(timed.url).searchParams.has("cityTime"));
  assert.deepEqual(parseCLI(["http://x/", "city", "town", "state", "--wall", "0"]).advance, { wall: 0 });
  assert.throws(() => parseCLI(["http://x/", "city", "town", "state", "--wall", "1", "--game", "1"]), /either/);
  assert.throws(() => parseCLI(["http://x/", "city", "town", "state", "--game", "Infinity"]), /seconds/);
  assert.deepEqual(cityQuery(["town"], 40), { target: "town", query: null });
  assert.deepEqual(cityQuery(["town", "npc", "mona"], 40), { target: "town", query: { what: "npc", limit: 40, ref: "mona" } });
  assert.deepEqual(cityQuery(["town", "entities", "kind=pull", "state=open", "match=flaky test"], 5),
    { target: "town", query: { what: "entities", limit: 5, kind: "pull", state: "open", match: "flaky test" } });
  assert.throws(() => parseCLI(["http://x/", "city", "town", "npcs", "colour=red"]), /unknown filter colour=/);
  assert.throws(() => parseCLI(["http://x/", "city", "town", "kind=pull"]), /name the query/);
  assert.throws(() => parseCLI(["http://x/", "city", "town", "npc", "a", "b"]), /unexpected argument "b"/);
});
test("diagnose city and the city WebMCP tools read a standalone city game's state", {
  skip: !chrome && "Chrome/Chromium is not installed",
  timeout: 120000,
}, async t => {
  const server = await serve(ROOT);
  t.after(() => new Promise(resolve => server.close(resolve)));
  const browser = launch(chrome, ["--force-prefers-no-reduced-motion"]);
  t.after(() => browser.close());
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  const js = async expression => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  };
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  // A stand-in for the browser's WebMCP API: records registered tools so the test can call them.
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.webMcpTools = new Map();
    Object.defineProperty(document, "modelContext", { value: { async registerTool(tool) { webMcpTools.set(tool.name, tool); } } });` });
  const loaded = new Promise(done => browser.on(e => { if (e.sessionId === sessionId && e.method === "Page.loadEventFired") done(); }));
  await send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/test/fixtures/diagnose.html?diagnose&cityTime` });
  await loaded;
  const d = (_, target, query, advance) => inspectCity(send, { target, query, advance });
  const tool = (name, input = {}) => js(`webMcpTools.get(${JSON.stringify(name)}).execute(${JSON.stringify(input)}, { signal: new AbortController().signal })`);
  const tools = () => js("[...webMcpTools.keys()].filter(n => n.startsWith('repotown_city_'))");
  const shot = await d("city", "town", { what: "screenshot" }, { wall: 0 });
  assert.deepEqual([shot.wallTime, shot.time, shot.frame], [0, 0, 0]);
  assert.equal(shot.city, "town");
  assert.match(shot.dataUrl, /^data:image\/png;base64,iVBORw0KGgo/);
  assert.ok(await js("webMcpTools.get('repotown_city_query').inputSchema.properties.what.enum.includes('screenshot')"));
  const live = await tool("repotown_city_query", { what: "screenshot", city: "town" });
  assert.equal(live.frame, 0);
  assert.match(live.dataUrl, /^data:image\/png;base64,iVBORw0KGgo/);
  const town = await d("city", "town");
  assert.deepEqual(town.cities.map(c => [c.id, c.repo, c.game, c.npcs, c.entities]), [["town", "octo-org/fixture-city", "fixture", 2, 3]]);
  assert.equal(town.cities[0].vitals.openPulls, 1);
  assert.deepEqual(await tools(), ["repotown_city_state", "repotown_city_query"]);
  assert.ok(await js("[...webMcpTools.values()].filter(t => t.name.startsWith('repotown_city_')).every(t => t.annotations.readOnlyHint && t.annotations.untrustedContentHint)"));
  await js("document.querySelector('button').click()");
  const merged = await d("city", "town", { what: "entity", ref: "#2" });
  assert.deepEqual([merged.city, merged.id, merged.kind, merged.state, merged.closes, merged.stack.feature], ["town", "pull-2", "pull", "merged", "issue-1", ""]);
  assert.deepEqual((await d("city", "town", { what: "entities", kind: "issue" })).items.map(e => [e.id, e.ref, e.state]), [["issue-1", "#1", "closed"]]);

  // The planted script error reaches errors, the NPC and the event log, through WebMCP as well.
  assert.equal((await tool("repotown_city_query", { what: "errors" })).total, 0);
  await assert.rejects(d("city", null, null, { wall: 1, game: 2 }), /exactly one/);
  await assert.rejects(d("city", null, null, { game: -1 }), /seconds/);
  const partial = await d("city", null, { what: "state" }, { wall: 0.01 });
  assert.deepEqual([partial.wallTime, partial.frame], [0.01, 0]);
  const early = await d("city", null, { what: "state" }, { wall: 0.09 });
  assert.deepEqual([early.wallTime, early.frame, early.errors], [0.1, 3, 0]);
  const later = await d("city", null, { what: "screenshot" }, { game: 2 });
  assert.deepEqual([later.wallTime, later.time, later.frame], [2.1, 2.1, 63]);
  assert.ok(await js(`(() => {
    const shot = () => RepoTown.query("town", "screenshot").dataUrl;
    const first = shot();
    return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(first === shot()))));
  })()`));
  const errors = await tool("repotown_city_query", { what: "errors" });
  assert.deepEqual(errors.items.map(e => [e.id, e.script, e.message]), [["ducky", "clumsy", "dropped the build"]]);
  const ducky = await tool("repotown_city_query", { what: "npc", ref: "ducky", city: "town" });
  assert.deepEqual([ducky.script, ducky.avatar, ducky.error, ducky.visits], ["clumsy", "ducky", "dropped the build", ["issue-1"]]);
  assert.deepEqual((await tool("repotown_city_query", { what: "npcs", state: "error" })).items.map(n => n.id), ["ducky"]);
  const events = await tool("repotown_city_query", { what: "events", type: "npc:" });
  assert.ok(events.items.some(e => e.type === "npc:error" && e.id === "ducky" && e.message === "dropped the build"), JSON.stringify(events.items));
  const state = await tool("repotown_city_state");
  assert.deepEqual(state.cities.map(c => [c.id, c.errors]), [["town", 1]]);
  assert.ok(state.queries.includes("events"));
  await assert.rejects(tool("repotown_city_query", { what: "nothing" }), /what must be one of/);
  await assert.rejects(tool("repotown_city_query", { what: "entity", ref: "#99" }), /no building or person #99/);
  assert.deepEqual(await js(`(() => {
    const C = RepoTown, box = document.createElement("div"), url = location.href;
    document.body.append(box);
    const check = (search, options = {}) => {
      history.replaceState(null, "", search);
      const v = C.view(box, { name: "test" }, { id: "probe", paused: true, ...options });
      try {
        const wall = C.advanceTime("probe", { wall: 2 });
        const game = C.advanceTime("probe", { game: 1 });
        return [wall.wallTime, wall.frame, game.frame];
      } catch (e) {
        if (!e.message.includes("time travel requires")) throw e;
        return false;
      } finally { v.destroy(); }
    };
    const results = [check("?cityTime"), check("?diagnose"), check("?debug&cityTime"),
      check("?diagnose&cityTime&room"), check("?diagnose&cityTime", { playlist: {} })];
    const room = window.RepoTownRoom;
    window.RepoTownRoom = { status: () => "connecting" };
    results.push(check("?diagnose&cityTime"));
    window.RepoTownRoom = room;
    history.replaceState(null, "", url);
    box.remove();
    return results;
  })()`), [false, false, [2, 0, 30], false, false, false]);
  await assert.rejects(d("city", "missing", { what: "npcs" }), /missing/);
});
