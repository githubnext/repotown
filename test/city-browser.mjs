import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { findChrome, launch, serve } from "../src/runtime/browser.mjs";
import { startPreview } from "../src/runtime/serve.mjs";

const chrome = findChrome();
export function cityTest(name, run, previewOptions = null, timeout = 60000) {
  test(name, { skip: !chrome && "no Chrome/Chromium found (set CHROME_PATH)", timeout }, async t => {
    const preview = previewOptions && await startPreview({ ...await previewOptions(t), port: 0 });
    const server = preview?.server ?? await serve(fileURLToPath(new URL("../public/", import.meta.url)));
    t.after(() => new Promise(resolve => server.close(resolve)));
    const browser = launch(chrome, []);
    t.after(() => browser.close());
    const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
    const send = (method, params) => browser.send(method, params, sessionId);
    const evaluate = async expression => {
      const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      assert.equal(exceptionDetails, undefined, exceptionDetails?.exception?.description || exceptionDetails?.text);
      return result.value;
    };
    await send("Page.enable");
    await send("Network.enable");
    await send("Network.setBlockedURLs", { urls: ["https://avatars.githubusercontent.com/*"] });
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.errors=[];addEventListener("error",e=>errors.push(e.message));addEventListener("unhandledrejection",e=>errors.push(String(e.reason)));` });
    await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 800, deviceScaleFactor: 2, mobile: false });
    const waitForNavigation = () => new Promise(done => browser.on(e => { if (e.sessionId === sessionId && e.method === "Page.loadEventFired") done(); }));
    async function navigate(search = "") {
      const url = new URL(preview?.cloverUrl ?? `http://127.0.0.1:${server.address().port}/`);
      url.search = search;
      const loaded = waitForNavigation();
      await send("Page.navigate", { url: url.href });
      await loaded;
    }
    // Use the manual clock for a deterministic sample town without the repository islands overlay.
    await navigate("?demo&cityTime");
    await evaluate(`window.frames2 = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      town.viewer.ui.ready.then(() => Promise.all([...town.viewer.el.querySelectorAll("img.ccity-face")].map(i => i.decode().catch(() => {})))).then(frames2)`);
    assert.ok(await evaluate(`(async () => {
      for (let i = 0; i < 60 && !town.viewer.el.querySelector(".clover-toggle"); i++) await frames2();
      return !!town.viewer.el.querySelector(".clover-toggle");
    })()`), "Clover did not finish loading");
    if (preview?.cloverUrl) assert.equal(await evaluate("location.hash"), "");
    await run({ send, evaluate, navigate, waitForNavigation });
    assert.deepEqual(await evaluate(`window.errors`), []);
  });
}
