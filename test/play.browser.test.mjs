import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { findChrome, launch } from "../src/runtime/browser.mjs";
import { startPreview } from "../src/runtime/serve.mjs";
import { cityTest } from "./city-browser.mjs";

const chrome = findChrome();
cityTest("repository islands accept drops, follow cargo and cycle occupied towns without losing edits", async ({ evaluate, navigate }) => {
  await navigate("?islands");
  assert.deepEqual(await evaluate(`(async () => {
    const home = town.viewer;
    const key = key => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    const slot = i => document.querySelector('[data-island="' + i + '"]');
    const dialog = document.querySelector(".ccity-island-form");
    const drop = async (i, text) => {
      await new Promise(requestAnimationFrame);
      const r = slot(i).getBoundingClientRect();
      const clientX = r.left + r.width / 2, clientY = r.top + r.height / 2;
      const dataTransfer = new DataTransfer();
      dataTransfer.setData("text/uri-list", text);
      document.elementFromPoint(clientX, clientY).dispatchEvent(new DragEvent("drop", { clientX, clientY, dataTransfer, bubbles: true, cancelable: true }));
    };
    const result = { empty: document.querySelectorAll(".ccity-empty-island").length };
    await drop(3, "https://example.org/not/a-repo");
    key("e");
    result.invalid = dialog.open && dialog.querySelector("[role=status]").textContent.includes("owner/name");
    dialog.close();
    window.fetch = async url => Response.json(url.endsWith("/org/lib") ? { full_name: "org/lib" } :
      url.includes("/releases?") ? [{ id: 9, tag_name: "v2" }] : []);
    await drop(3, "https://github.com/org/lib");
    for (let i = 0; i < 30 && dialog.open && dialog.querySelector("[role=status]").textContent.startsWith("Loading"); i++)
      await new Promise(requestAnimationFrame);
    if (dialog.open) throw new Error(dialog.querySelector("[role=status]").textContent);
    result.loaded = [town.viewer.model.name, town.viewer.live?.mode, slot(3).textContent];
    await drop(4, "ORG/LIB");
    result.duplicate = dialog.querySelector("[role=status]").textContent.includes("already");
    dialog.querySelector(":scope > button").click();
    result.added = [town.viewer.model.name, document.querySelectorAll(".ccity-empty-island").length];
    key("e");
    result.wrapped = town.viewer === home;
    key("i");
    const title = home.el.querySelector(".ccity-is-name");
    title.focus(); key("q");
    result.typing = town.viewer === home && home.filingIssue();
    title.value = "Keep my island"; title.dispatchEvent(new Event("input"));
    home.el.querySelector(".ccity-is-file").click();
    home.el.querySelector(".ccity-gl").focus();
    key("e"); result.forward = [town.viewer.model.name];
    key("e"); result.forward.push(town.viewer.model.name);
    key("g");
    document.querySelector('.ccity-cargo[title*="synthetic/island-4"]').click();
    result.delivery = [town.viewer === home, town.viewer.glowing(), home.model.entities.some(e => e.label === "Keep my island")];
    key("q"); result.backward = town.viewer.model.name;
    town.destroy();
    result.remaining = [RepoTown.diagnostics().cities.length, document.querySelectorAll(".ccity-gl").length];
    return result;
  })()`), {
    empty: 4, invalid: true, loaded: ["org/lib", "read", "org/lib"], duplicate: true,
    added: ["synthetic/island-4", 7], wrapped: true, typing: true, forward: ["org/lib", "synthetic/island-4"],
    delivery: [true, "release-stable", true], backward: "synthetic/island-4", remaining: [0, 0],
  });
});

cityTest("empty islands highlight across the tile and open on a direct click", async ({ evaluate, navigate, send }) => {
  await navigate("?islands");
  const point = await evaluate(`(async () => {
    await new Promise(requestAnimationFrame);
    const r = document.querySelector('.ccity-empty-island').getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const labels = town.viewer.el.querySelector('.ccity-labels'), box = labels.getBoundingClientRect();
    window.tileAlpha = () => labels.getContext('2d').getImageData(
      (x - box.left) * labels.width / box.width, (y - box.top) * labels.height / box.height, 1, 1).data[3];
    return { x: x + 45, y };
  })()`);
  assert.equal(await evaluate("tileAlpha()"), 0);
  await send("Input.dispatchMouseEvent", { ...point, type: "mouseMoved" });
  assert.ok(await evaluate("new Promise(resolve => requestAnimationFrame(() => resolve(tileAlpha() > 0)))"));
  for (const type of ["mousePressed", "mouseReleased"]) {
    await send("Input.dispatchMouseEvent", { ...point, type, button: "left", clickCount: 1 });
  }
  assert.equal(await evaluate("document.querySelector('.ccity-island-form').open"), true);
  await evaluate(`document.querySelector('.ccity-island-form').close(); town.viewer.rotate();
    document.querySelector('.ccity-empty-island').focus()`);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  assert.equal(await evaluate("document.querySelector('.ccity-island-form').open"), true);
});

cityTest("simulated towns open shared neighboring slots and grow beyond the starting islands", async ({ evaluate, navigate }) => {
  await navigate("?islands");
  assert.deepEqual(await evaluate(`(() => {
    const counts = [];
    for (const i of [1, 2, 3, 4, 5]) {
      document.querySelector('.ccity-empty-island[data-island="' + i + '"]').click();
      document.querySelector('.ccity-island-form > button').click();
      counts.push(document.querySelectorAll('.ccity-empty-island').length);
    }
    const last = town.viewer;
    const key = key => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    key("e");
    const home = town.viewer.model.name;
    key("q");
    return [counts, last.model.name, home, town.viewer === last];
  })()`), [[6, 7, 8, 8, 10], "synthetic/island-5", "octo-org/hello-city", true]);
});

cityTest("Level 1 counts a successful issue filing and remembers it in a fresh town", async ({ evaluate, navigate }) => {
  const goal = `document.querySelector(".ccity-bar .level")`;
  assert.equal(await evaluate(`${goal}.textContent`), "Create an issue · 0/1");
  assert.equal(await evaluate(`(() => {
    const v = town.viewer;
    v.editIssue(v.model.entities.find(e => e.kind === "issue").id);
    const title = document.querySelector(".ccity-is-name"), file = document.querySelector(".ccity-is-file");
    title.value = "Edited issue"; title.dispatchEvent(new Event("input")); file.click();
    ${goal}.click();
    file.click();
    return v.filingIssue() && ${goal}.textContent;
  })()`), "Create an issue · 0/1", "editing and submitting an empty title earn no progress");
  assert.equal(await evaluate(`(() => {
    const title = document.querySelector(".ccity-is-name");
    title.value = "Fix the station clock"; title.dispatchEvent(new Event("input"));
    document.querySelector(".ccity-is-file").click();
    return ${goal}.textContent;
  })()`), "Level 1 complete · 1/1");
  assert.deepEqual(await evaluate("window.errors"), []);
  await navigate();
  assert.deepEqual(await evaluate(`(() => {
    const menu = document.querySelector("#menu"), theme = menu.querySelector("select");
    theme.value = "daylight"; theme.dispatchEvent(new Event("change"));
    const link = menu.querySelector("#levels a");
    return [menu.open, document.querySelector("main").inert, town.viewer.isPaused(),
      link.querySelector("small").textContent, link.getAttribute("href")];
  })()`), [true, true, true, "Complete · 1/1", "?level=create-issue&theme=daylight"]);
  await navigate(await evaluate(`document.querySelector("#levels a").search`));
  assert.equal(await evaluate(`document.documentElement.dataset.scheme`), "light");
  assert.equal(await evaluate(`${goal}.textContent`), "Level 1 complete · 1/1");
  assert.equal(await evaluate(`${goal}.click(); document.querySelector('#menu[open] #levels [aria-current] small').textContent`), "Complete · 1/1");
  assert.equal(await evaluate(`town.viewer.model.entities.some(e => e.label === "Fix the station clock")`), false);
});

cityTest("HUD labels keep their content width on compact screens", async ({ send, evaluate }) => {
  for (const [width, height] of [[320, 844], [390, 844], [800, 844], [1200, 500], [1200, 800]]) {
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    const layout = await evaluate(`(async () => {
      await frames2();
      const stats = document.querySelector(".ccity-stats");
      const chips = [...stats.querySelectorAll(".ccity-chip")];
      const clipped = chips.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent);
      const overlapping = chips.slice(1).some((el, i) => {
        const a = chips[i].getBoundingClientRect(), b = el.getBoundingClientRect();
        return Math.abs(a.top - b.top) < 1 && a.right > b.left;
      });
      stats.scrollLeft = stats.scrollWidth;
      const last = chips.at(-1).getBoundingClientRect(), row = stats.getBoundingClientRect();
      return { clipped, overlapping, lastVisible: last.right <= row.right + 1,
        contained: row.left >= 0 && row.right <= innerWidth,
        buttons: chips.filter(el => el.tagName === "BUTTON").length };
    })()`);
    assert.deepEqual(layout.clipped, [], `${width}x${height}: labels fit their chips`);
    assert.equal(layout.overlapping, false, `${width}x${height}: chips do not overlap`);
    assert.equal(layout.lastVisible, true, `${width}x${height}: the last chip is reachable`);
    assert.equal(layout.contained, true, `${width}x${height}: the stats row fits the viewport`);
    assert.ok(layout.buttons > 0, "pickable chips are covered");
  }
});

test("the full-screen story advances from filing to merge and resets on a narrow screen", {
  skip: !chrome && "no Chrome/Chromium found (set CHROME_PATH)", timeout: 30000,
}, async t => {
  const { server, url } = await startPreview({ port: 0 });
  t.after(() => server.close());
  const browser = launch(chrome, []);
  t.after(() => browser.close());
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  const loaded = new Promise(done => browser.on(e => { if (e.sessionId === sessionId && e.method === "Page.loadEventFired") done(); }));
  await send("Page.navigate", { url: `${url}?story` });
  await loaded;
  const { result, exceptionDetails } = await send("Runtime.evaluate", {
    returnByValue: true, expression: `(() => {
      const buttons = [...document.querySelectorAll(".ccity-bar button")];
      const next = buttons.find(b => b.textContent === "Next step");
      const { width, height } = document.querySelector(".ccity-gl").getBoundingClientRect();
      const compact = document.querySelector(".ccity-hud").getBoundingClientRect().bottom < height / 4;
      const link = document.querySelector("main footer a");
      const version = link && [link.textContent, link.href, link.target, document.elementFromPoint(width - 20, height - 16) === link];
      const states = Array.from({ length: 5 }, () => {
        next.click();
        const entities = town.viewer.model.byId;
        return [entities.get("issue-34")?.state, entities.get("pull-35")?.state];
      });
      buttons.find(b => b.textContent === "RepoTown").click();
      const menu = document.querySelector("#menu");
      const open = menu.open;
      menu.querySelector("button").click();
      return { width, height, compact, version, states, open, resumed: !menu.open };
    })()`,
  });
  assert.equal(exceptionDetails, undefined, exceptionDetails?.exception?.description);
  const root = new URL("../", import.meta.url);
  const sha = existsSync(new URL(".git", root)) ? execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim() : null;
  assert.deepEqual(result.value, { width: 390, height: 844, compact: true, open: true, resumed: true,
    version: sha && [`RepoTown ${sha.slice(0, 7)}`, `https://github.com/githubnext/repotown/commit/${sha}`, "_blank", true],
    states: [["open", null], ["open", "draft"], ["open", "open"], ["closed", "merged"], [null, null]] });
});

test("the presenter can build R&D and reopen its cloud conversation without running an agent locally", {
  skip: !chrome && "no Chrome/Chromium found (set CHROME_PATH)", timeout: 30000,
}, async t => {
  const tasks = [];
  const run = async (args, input) => {
    if (args[0] === "repo") return '{"nameWithOwner":"octo/city"}';
    if (args[1] === "user") return "octocat";
    if (args[0] === "agent-task") return "Checking the parser.\n\nBash: Run tests\n$ npm test\n<b>Passed</b>\n\nCloud output <b>literal</b>";
    if (input) {
      tasks.push(JSON.parse(input));
      return JSON.stringify({ id: `sample-${tasks.length}`, state: "queued" });
    }
    if (args[0] === "api") return JSON.stringify({ id: `sample-${tasks.length}`, state: "idle",
      sessions: [{ id: `session-${tasks.length}`, head_ref: "copilot/test", base_ref: "main" }] });
    return "[]";
  };
  const { server, presenter } = await startPreview({ port: 0, cwd: fileURLToPath(new URL("..", import.meta.url)), room: { host: "127.0.0.1", port: 0 }, city: { mode: "read", tasks: true, repo: "octo/city", run } });
  t.after(() => server.close());
  const browser = launch(chrome, []);
  t.after(() => browser.close());
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  await send("Page.enable");
  const loaded = new Promise(done => browser.on(e => { if (e.sessionId === sessionId && e.method === "Page.loadEventFired") done(); }));
  await send("Page.navigate", { url: presenter });
  await loaded;
  const { root } = await send("DOM.getDocument");
  async function find(selector) {
    for (let i = 0; i < 100; i++) {
      const { nodeId } = await send("DOM.querySelector", { nodeId: root.nodeId, selector });
      if (nodeId) return nodeId;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.fail(`Missing ${selector}`);
  }
  async function key(selector, key) {
    await send("DOM.focus", { nodeId: await find(selector) });
    const code = key === "Enter" ? "Enter" : "KeyB", windowsVirtualKeyCode = key === "Enter" ? 13 : 66;
    await send("Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode, text: key === "Enter" ? "\r" : key });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode });
  }
  await key("canvas.ccity-gl", "b");
  await key(".ccity-build:not([hidden]) [data-kind=task]", "Enter");
  await find(".ccity-chat[open] textarea");
  await send("Input.insertText", { text: "Check the parser" });
  await key(".ccity-chat button[type=submit]", "Enter");
  const output = ".ccity-chat[open] .ccity-chat-log > div:nth-child(2) > div";
  const { node } = await send("DOM.describeNode", { nodeId: await find(output), depth: 1 });
  assert.equal(node.children[0].nodeValue, "Cloud output <b>literal</b>");
  await find(".ccity-chat-reasoning:not([open])");
  await key(".ccity-chat-tools:not([open]) summary", "Enter");
  const tool = await send("DOM.describeNode", { nodeId: await find(".ccity-chat-tools[open] pre"), depth: 1 });
  assert.equal(tool.node.children[0].nodeValue, "Bash: Run tests\n$ npm test\n<b>Passed</b>");
  await key(".ccity-chat button[aria-label]", "Enter");
  await key(".ccity button[data-id=lab-sample-1]", "Enter");
  await find(output);
  await find(".ccity-chat button[type=button]:not([hidden]):not(:disabled):not([aria-label])");
  await send("Input.insertText", { text: "Add a parser test" });
  await key(".ccity-chat textarea", "Enter");
  await find(".ccity-chat[open] .ccity-chat-log > div:nth-child(4)");
  assert.deepEqual(tasks[1], { prompt: "Add a parser test", head_ref: "copilot/test", base_ref: "main", create_pull_request: false });
});

test("standalone City traces the configured game and reports invalid games", {
  skip: !chrome && "no Chrome/Chromium found (set CHROME_PATH)", timeout: 30000,
}, async t => {
  const { server, url } = await startPreview({ port: 0 });
  t.after(() => server.close());
  const browser = launch(chrome, []);
  t.after(() => browser.close());
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  await send("Page.enable");
  async function play(config) {
    const loaded = new Promise(done => browser.on(e => {
      if (e.sessionId === sessionId && e.method === "Page.loadEventFired") done();
    }));
    await send("Page.navigate", { url: config ? `${url}?config=${encodeURIComponent(JSON.stringify(config))}` : url });
    await loaded;
    const { root } = await send("DOM.getDocument", { depth: -1 });
    const select = async selector => (await send("DOM.querySelector", { nodeId: root.nodeId, selector })).nodeId;
    if (!await select("footer button:disabled")) {
      const { model: { content } } = await send("DOM.getBoxModel", { nodeId: await select("footer button") });
      for (const type of ["mousePressed", "mouseReleased"]) {
        await send("Input.dispatchMouseEvent", { type, x: content[0] + 3, y: content[1] + 3, button: "left", clickCount: 1 });
      }
    }
    const { node } = await send("DOM.describeNode", { nodeId: await select("footer pre"), depth: 1 });
    return node.children[0]?.nodeValue;
  }
  const sample = JSON.parse(await play({}));
  assert.equal(sample.state.live, false);
  assert.ok(sample.state.npcs > 0);
  const trace = JSON.parse(await play({ game: { game: "stroll", seed: "custom" }, data: { name: "example/custom" } }));
  assert.equal(trace.state.repo, "example/custom");
  assert.equal(trace.state.game, "stroll");
  assert.equal(trace.state.seed, "custom");
  assert.match(await play({ game: { game: "missing" } }), /not a defined game/);
  assert.match(await play({ game: null }), /Expected a game id/);
  assert.match(await play({ data: null }), /mount requires data/);
});

test("two browsers play one shared city without a room", {
  skip: !chrome && "no Chrome/Chromium found (set CHROME_PATH)", timeout: 30000,
}, async t => {
  const { server, play, multiplayer } = await startPreview({ port: 0, multiplayer: { host: "127.0.0.1", port: 0 } });
  t.after(() => server.close());
  const browser = launch(chrome, []);
  t.after(() => browser.close());
  async function open(url) {
    const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
    const send = (method, params) => browser.send(method, params, sessionId);
    await send("Page.enable");
    const loaded = new Promise(done => browser.on(e => { if (e.sessionId === sessionId && e.method === "Page.loadEventFired") done(); }));
    await send("Page.navigate", { url });
    await loaded;
    return async expression => {
      const { result, exceptionDetails } = await send("Runtime.evaluate", { returnByValue: true, awaitPromise: true, expression });
      assert.equal(exceptionDetails, undefined, exceptionDetails?.exception?.description);
      return result.value;
    };
  }
  const ready = `new Promise((done, fail) => {
    const end = Date.now() + 10000;
    (function poll() {
      const roster = [...document.querySelectorAll(".ccity-bar button")].find(b => / players?$/.test(b.textContent));
      if (window.town?.viewer && roster?.textContent === "2 players") return done({ hash: location.hash, stored: !!sessionStorage.getItem("repotown-join"),
        nav: document.querySelector("#menu nav").hidden, name: town.viewer.model.name });
      if (Date.now() > end) return fail(new Error("not joined: " + document.querySelector("footer pre").textContent));
      setTimeout(poll, 50);
    })();
  })`;
  const a = await open(play), b = await open(multiplayer.join);
  const joined = { hash: "", stored: true, nav: true, name: "repotown/shared" };
  assert.deepEqual(await a(ready), joined);
  assert.deepEqual(await b(ready), joined);
  await a(`(() => {
    const data = town.viewer.world.data();
    town.viewer.update({ ...data, issues: [...data.issues, { id: "from-a", title: "Filed in browser A" }] });
  })()`);
  assert.equal(await b(`new Promise((done, fail) => {
    const end = Date.now() + 5000;
    (function poll() {
      const issue = town.viewer.model.byId.get("from-a");
      if (issue) return done(issue.label);
      if (Date.now() > end) return fail(new Error("B never saw A's issue"));
      setTimeout(poll, 50);
    })();
  })`), "Filed in browser A");
});
