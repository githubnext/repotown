import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { findChrome, launch } from "../src/runtime/browser.mjs";
import { startPreview } from "../src/runtime/serve.mjs";
import City from "../public/engine/city.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const chrome = findChrome();

const grouped = (/** @type {string} */ code) => `${code.slice(0, 3)} ${code.slice(3)}`;
async function join(base, key, login, field = "key") {
  const res = await fetch(new URL("/api/join", base), {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ [field]: key, login, resolved: true }),
  });
  return { status: res.status, body: await res.json() };
}

test("presence pill opens the join dialog and tracks who joined", { skip: !chrome && "no Chrome/Chromium found (set CHROME_PATH)", timeout: 120000 }, async t => {
  const preview = await startPreview({ cwd: ROOT, port: 0, room: { host: "127.0.0.1", port: 0 } });
  const browser = launch(/** @type {string} */ (chrome), []);
  try {
    const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
    const send = (/** @type {string} */ m, /** @type {any} */ p) => browser.send(m, p, sessionId);
    await send("Page.enable");
    await send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.errors = []; addEventListener("error", e => errors.push(e.message)); addEventListener("unhandledrejection", e => errors.push(String(e.reason)));` });
    const loaded = new Promise(done => browser.on((/** @type {any} */ e) => { if (e.sessionId === sessionId && e.method === "Page.loadEventFired") done(undefined); }));
    await send("Page.navigate", { url: preview.presenter });
    await loaded;
    const evaluate = async (/** @type {string} */ expression) => {
      const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
      return result.value;
    };
    const until = async (/** @type {string} */ expression, label) => {
      for (const end = Date.now() + 10000; Date.now() < end; await new Promise(r => setTimeout(r, 50))) if (await evaluate(expression)) return;
      assert.fail(`timed out waiting for ${label}: ${await evaluate(`document.querySelector(".crr-pill")?.textContent`)}`);
    };
    const key = async (/** @type {string} */ k, code) => {
      await send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, windowsVirtualKeyCode: { Escape: 27, ArrowRight: 39 }[k] });
      await send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: { Escape: 27, ArrowRight: 39 }[k] });
    };
    assert.equal(await evaluate(`location.href.includes("room=")`), false);
    assert.equal(await evaluate(`sessionStorage.getItem("repotown.room.host")`), preview.room.room.hostToken);
    await until(`document.querySelector(".crr-pill")?.textContent === "0 joined"`, "the pill to go live");
    assert.equal(await evaluate(`RepoTownRoom.status()`), "live");

    const base = preview.room.join, firstKey = preview.room.room.joinKey(), firstCode = preview.room.room.joinCode();
    assert.equal((await join(base, firstKey, "Ada")).status, 200);
    assert.equal((await join(base, firstCode.toLowerCase(), "<img src=x onerror=x>", "code")).status, 400, "only GitHub usernames join");
    assert.equal((await join(base, firstCode.toLowerCase(), "grace-h", "code")).status, 200);
    assert.equal((await join(base, firstKey, "ADA")).status, 409, "a username joins once");
    assert.equal((await join(base, firstKey, "ducky")).status, 200);
    assert.equal((await join(base, firstKey, "Ducky")).status, 200, "anonymous names join any number of times");
    await until(`document.querySelector(".crr-pill").textContent === "4 joined"`, "four participants");
    assert.match(await evaluate(`document.querySelector(".crr-pill").getAttribute("aria-label")`), /4 people joined\. Open the join dialog/);

    await evaluate(`document.querySelector(".crr-pill").click()`);
    assert.equal(await evaluate(`document.querySelector("dialog.crr-join").open`), true);
    const dialog = await evaluate(`(() => { const d = document.querySelector("dialog.crr-join"); return {
      title: d.querySelector("h2").textContent, url: d.querySelector(".crr-url").textContent, code: d.querySelector(".crr-code").textContent,
      count: d.querySelector(".crr-count").textContent, nicks: [...d.querySelectorAll(".crr-nicks li")].map(li => li.textContent),
      images: [...d.querySelectorAll(".crr-nicks img")].map(img => img.getAttribute("src")), path: d.querySelector(".crr-qr path").getAttribute("d").length,
      focus: document.activeElement.textContent }; })()`);
    assert.deepEqual(dialog, {
      title: "Join the room", url: base.replace(/\/$/, ""), code: grouped(firstCode), count: "4people joined (room for 500)",
      nicks: ["Ducky", "Ducky", "@grace-h", "@Ada"],
      images: [...Array(2).fill(new URL("/engine/assets/avatars/ducky.jpg", preview.url).href),
        "https://avatars.githubusercontent.com/grace-h?s=96", "https://avatars.githubusercontent.com/Ada?s=96"], path: dialog.path, focus: "Close",
    });
    assert.ok(dialog.path > 100, "QR path drawn");

    // The QR code decodes to the join URL where the browser ships a barcode detector.
    const decoded = await evaluate(`(async () => {
      if (typeof BarcodeDetector !== "function" || !(await BarcodeDetector.getSupportedFormats()).includes("qr_code")) return null;
      const svg = document.querySelector(".crr-qr"), xml = new XMLSerializer().serializeToString(svg.cloneNode(true));
      const img = new Image(); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml.replace("<svg", '<svg width="400" height="400"').replace(/<rect /, '<rect fill="#fff" ').replace(/<path /, '<path fill="#000" '));
      await img.decode();
      const c = Object.assign(document.createElement("canvas"), { width: 400, height: 400 }); c.getContext("2d").drawImage(img, 0, 0);
      return (await new BarcodeDetector({ formats: ["qr_code"] }).detect(c))[0]?.rawValue ?? "";
    })()`);
    if (decoded === null) t.diagnostic("BarcodeDetector has no QR support here; QR decoding not checked");
    else assert.equal(decoded, preview.room.room.joinURL());

    await evaluate(`document.querySelector("dialog.crr-join").addEventListener("close", () => window.joinClosed = true, { once: true })`);
    await key("Escape", "Escape");
    await until("window.joinClosed", "the native dialog close event");
    assert.equal(await evaluate(`document.querySelector("dialog.crr-join").open`), false);
    // a linked window (same game path) opens and closes the same dialog, and hears local closes without echoes
    await evaluate(`{
      window.joinPeer = new BroadcastChannel("repotown-room:" + location.pathname);
      window.joinMessages = [];
      window.joinSent = [];
      window.originalPostMessage = BroadcastChannel.prototype.postMessage;
      BroadcastChannel.prototype.postMessage = function (message) {
        if (this !== joinPeer && this.name === joinPeer.name && message.t === "join") joinSent.push(message.open);
        return originalPostMessage.call(this, message);
      };
      joinPeer.onmessage = e => joinMessages.push(e.data.open);
      joinPeer.postMessage({ t: "join", open: true });
    }`);
    const isOpen = `document.querySelector("dialog.crr-join").open`;
    await until(isOpen, "the peer to open the dialog");
    await evaluate(`document.querySelector(".crr-close").click()`);
    await until("joinMessages.includes(false)", "the peer to hear the local close");
    await evaluate(`joinPeer.postMessage({ t: "join", open: true })`);
    await until(isOpen, "the peer to reopen the dialog");
    await evaluate(`{
      window.joinClosed = false;
      document.querySelector("dialog.crr-join").addEventListener("close", () => window.joinClosed = true, { once: true });
      joinPeer.postMessage({ t: "join", open: false });
    }`);
    await until("window.joinClosed", "the peer to close the dialog");
    assert.equal(await evaluate(isOpen), false);
    // Inspect sends directly so an echo still queued for delivery cannot escape the assertion.
    assert.deepEqual(await evaluate("joinSent"), [false]);
    await evaluate(`{
      BroadcastChannel.prototype.postMessage = originalPostMessage;
      joinPeer.close();
    }`);

    // New join code rotates the key and code: the dialog shows the new code and the old ones stop working
    await evaluate(`RepoTownRoom.openJoin()`);
    await evaluate(`[...document.querySelectorAll(".crr-actions button")].find(b => b.textContent === "New join code").click()`);
    await until(`document.querySelector(".crr-code").textContent !== ${JSON.stringify(grouped(firstCode))}`, "the rotated code");
    assert.equal(await evaluate(`document.querySelector(".crr-code").textContent`), grouped(preview.room.room.joinCode()));
    assert.equal((await join(base, firstKey, "Late")).status, 403);
    assert.equal((await join(base, firstCode, "Late", "code")).status, 403);
    await evaluate(`RepoTownRoom.closeJoin()`);

    assert.deepEqual(await evaluate(`errors`), []);

    // a window opened without the presenter token (no sessionStorage) shows the count but no join code
    const other = await browser.send("Target.createTarget", { url: "about:blank", newWindow: true });
    const { sessionId: s2 } = await browser.send("Target.attachToTarget", { targetId: other.targetId, flatten: true });
    await browser.send("Page.enable", {}, s2);
    const loaded2 = new Promise(done => browser.on((/** @type {any} */ e) => { if (e.sessionId === s2 && e.method === "Page.loadEventFired") done(undefined); }));
    await browser.send("Page.navigate", { url: preview.url }, s2);
    await loaded2;
    const evaluate2 = async (/** @type {string} */ expression) => (await browser.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, s2)).result.value;
    let locked;
    for (const end = Date.now() + 10000; Date.now() < end; await new Promise(r => setTimeout(r, 50))) {
      locked = await evaluate2(`(() => { const p = document.querySelector(".crr-pill"); return p && { text: p.textContent, status: RepoTownRoom.status(),
        token: sessionStorage.getItem("repotown.room.host") }; })()`);
      if (locked) break;
    }
    assert.deepEqual(locked, { text: "4 joined", status: "locked", token: null });
    assert.deepEqual(await evaluate2(`(() => { RepoTownRoom.openJoin(); const d = document.querySelector("dialog.crr-join");
      return { open: d.open, locked: d.classList.contains("crr-locked"), code: d.querySelector(".crr-code").textContent,
        hint: getComputedStyle(d.querySelector(".crr-hint")).display !== "none", qr: getComputedStyle(d.querySelector(".crr-qr")).display }; })()`),
      { open: true, locked: true, code: "", hint: true, qr: "none" });
    await browser.send("Target.closeTarget", { targetId: other.targetId });
  } finally {
    await browser.close();
    preview.server.close();
  }
});

test("the built-in phone joins and discovers City over WebSocket", { skip: !chrome, timeout: 20000 }, async () => {
  const preview = await startPreview({ cwd: ROOT, port: 0, room: { host: "127.0.0.1", port: 0 } });
  const browser = launch(chrome, []);
  const abort = new AbortController();
  try {
    const room = preview.room.room;
    const owner = await fetch(new URL("/.repotown/room/api/events?pipe=city-play", preview.url), {
      headers: { authorization: `Bearer ${room.hostToken}` }, signal: abort.signal,
    });
    assert.equal(owner.status, 200);
    const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
    const send = (method, params) => browser.send(method, params, sessionId);
    await send("Page.enable");
    await send("Network.enable");
    const loaded = new Promise(resolve => browser.on(e => {
      if (e.sessionId === sessionId && e.method === "Page.loadEventFired") resolve();
    }));
    let discovered = false;
    browser.on(e => {
      if (e.sessionId === sessionId && e.method === "Network.webSocketFrameReceived" &&
          e.params.response.payloadData.includes('data: {"ch":"city-play","open":true}')) discovered = true;
    });
    await send("Page.navigate", { url: room.joinURL() });
    await loaded;
    await send("Input.insertText", { text: "mona" });
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", text: "\r", windowsVirtualKeyCode: 13 });
    for (let i = 0; !discovered && i < 100; i++) await new Promise(r => setTimeout(r, 50));
    assert.ok(discovered, "phone received the city-play announcement on the socket");
  } finally {
    abort.abort();
    await browser.close();
    preview.server.close();
  }
});

test("a city server in the presenter's Web Worker serves participants over the room pipe", { skip: !chrome && "no Chrome/Chromium found (set CHROME_PATH)", timeout: 120000 }, async () => {
  const preview = await startPreview({ cwd: ROOT, port: 0, room: { host: "127.0.0.1", port: 0 } });
  const browser = launch(/** @type {string} */ (chrome), []);
  const clients = [];
  try {
    const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
    const send = (/** @type {string} */ m, /** @type {any} */ p) => browser.send(m, p, sessionId);
    await send("Page.enable");
    await send("Network.enable");
    const citySockets = new Set();
    let cityPipeReady = false;
    browser.on(e => {
      if (e.sessionId !== sessionId) return;
      if (e.method === "Network.webSocketCreated" && new URL(e.params.url).searchParams.get("pipe")?.split(",").includes("city")) {
        citySockets.add(e.params.requestId);
      }
      if (e.method === "Network.webSocketFrameReceived" && citySockets.has(e.params.requestId) &&
          e.params.response.payloadData.startsWith("retry:")) cityPipeReady = true;
    });
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.errors = []; addEventListener("error", e => errors.push(e.message)); addEventListener("unhandledrejection", e => errors.push(String(e.reason)));` });
    const loaded = new Promise(done => browser.on((/** @type {any} */ e) => { if (e.sessionId === sessionId && e.method === "Page.loadEventFired") done(undefined); }));
    await send("Page.navigate", { url: preview.presenter });
    await loaded;
    const evaluate = async (/** @type {string} */ expression) => {
      const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
      return result.value;
    };
    const until = async (/** @type {() => any} */ ok, /** @type {string} */ label) => {
      for (const end = Date.now() + 10000; Date.now() < end; await new Promise(r => setTimeout(r, 25))) if (await ok()) return;
      assert.fail(`timed out waiting for ${label}`);
    };
    await until(() => evaluate(`RepoTownRoom.status() === "live"`), "the room to go live");
    // The presenter page hosts the server in a Web Worker and serves room participants over the "city" pipe.
    await evaluate(`(async () => {
      // The rows fit one room request, but the episode graph pushes the Watch image over 1 MiB.
      const linked = Array.from({ length: 242 }, (_, i) => ({ id: "work-" + i, body: "x".repeat(3900),
        related: [1, 2].map(offset => ({ relation: "mentions", ref: "work-" + ((i + offset) % 242) })) }));
      window.server = RepoTown.spawn({ data: { name: "octo-org/room", issues: [{ id: "i1" }, ...linked] } });
      window.me = server.connect({ id: "presenter" });
      await Promise.all([server.ready, me.ready]);
      window.hosted = RepoTown.hostRoom(server);
    })()`);
    // hostRoom queues the channel claim; the first roster frame confirms the new stream owns it.
    await until(() => cityPipeReady, "the presenter to claim the city pipe");

    const room = preview.room.room, key = room.joinKey();
    const [ada, bob, eve] = await Promise.all(["Ada", "Bob", "Eve"].map(login => room.join({ key, login, resolved: true }, null)));
    const connect = (/** @type {any} */ who, id = who.id) => {
      const c = City.connect(City.roomEndpoint({ url: preview.room.join, token: who.token }), { id });
      clients.push(c);
      return c;
    };
    const a = connect(ada), b = connect(bob);
    await Promise.all([a.ready, b.ready]);
    assert.equal(a.model.byId.get("work-241").body.length, 3900);
    assert.equal(a.episodes().traits.length, 400);
    assert.deepEqual(a.episodes(), b.episodes());
    assert.deepEqual(await a.transact([{ op: "put", key: "issues/i2", value: { title: "from Ada" } }]), { seq: 1, revision: 2 });
    await until(() => b.model?.byId.has("i2"), "Bob to see Ada's issue");
    await until(() => evaluate(`me.model.byId.has("i2")`), "the presenter replica to see it");
    // The server wins: the presenter's write and Bob's concurrent write to one row converge on the server's order.
    await Promise.all([evaluate(`me.transact([{ op: "put", key: "issues/i1", value: { title: "presenter" } }])`),
      b.transact([{ op: "put", key: "issues/i1", value: { title: "Bob" } }])]);
    await until(async () => a.pending === 0 && b.pending === 0 && a.revision === b.revision && a.revision === await evaluate(`me.revision`), "replicas to converge");
    const title = (/** @type {any} */ c) => c.data().issues.find((/** @type {any} */ i) => i.id === "i1").title;
    assert.equal(title(a), title(b));
    assert.equal(await evaluate(`me.data().issues.find(i => i.id === "i1").title`), title(a));

    await assert.rejects(connect(eve, ada.id).ready, { status: "PERMISSION_DENIED" }, "Eve cannot act as Ada");
    // When Ada's stream closes the server frees her id, so she can reconnect.
    a.close();
    await until(async () => {
      const again = connect(ada);
      return again.ready.then(() => true, () => { again.close(); return false; });
    }, "Ada to reconnect");

    // Pipe batches stay under the server's 1 MiB body limit once JSON escapes the frames (each '"' doubles).
    const statuses = [];
    browser.on(e => {
      if (e.sessionId !== sessionId || e.method !== "Network.webSocketFrameReceived") return;
      const text = e.params.response.payloadData;
      if (text.startsWith("{")) statuses.push(JSON.parse(text).status);
    });
    await evaluate(`new Promise(resolve => {
      let replies = 0;
      const link = RepoTownRoom.pipe("bulk", { leave: () => setTimeout(() => {
        if (++replies < 8) return;
        link.close(); resolve();
      }, 50) });
      for (let i = 0; i < 8; i++) link.send("p404" + i, '"'.repeat(100000));
    })`);
    assert.ok(statuses.length >= 2, `split into batches: ${statuses}`);
    assert.deepEqual(statuses.filter(s => s !== 200), [], "no batch is rejected as too large");
    assert.deepEqual(await evaluate(`errors`), []);
  } finally {
    for (const c of clients) c.close();
    await browser.close();
    preview.server.close();
  }
});
