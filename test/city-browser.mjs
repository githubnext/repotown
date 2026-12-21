import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { findChrome, launch, serve } from "../src/runtime/browser.mjs";
import { startPreview } from "../src/runtime/serve.mjs";

const chrome = findChrome();

function browserFunction(fn) {
  if (typeof fn !== "function") throw new TypeError("Expected a browser function");
  return Function.prototype.toString.call(fn);
}

// The callback receives the current page's window, then the arguments passed by value.
export function pageEvaluator(send, { userGesture = false } = {}) {
  return async (/** @type {Function} */ fn, ...args) => {
    const functionDeclaration = browserFunction(fn);
    // A callback can navigate away. Release the group, not a handle from a destroyed context.
    const objectGroup = crypto.randomUUID();
    const { result: { objectId } } = await send("Runtime.evaluate", { expression: "window", objectGroup });
    try {
      const { result, exceptionDetails } = await send("Runtime.callFunctionOn", {
        objectId, functionDeclaration, arguments: [{ objectId }, ...args.map(value => ({ value }))],
        awaitPromise: true, returnByValue: true, userGesture,
      });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
      return result.value;
    } finally {
      await send("Runtime.releaseObjectGroup", { objectGroup });
    }
  };
}

export function onNewDocument(send, /** @type {Function} */ fn) {
  return send("Page.addScriptToEvaluateOnNewDocument", { source: `(${browserFunction(fn)})(window)` });
}

export function trackErrors(window) {
  window.errors = [];
  window.addEventListener("error", e => window.errors.push(e.message));
  window.addEventListener("unhandledrejection", e => window.errors.push(String(e.reason)));
}

/**
 * @param {(browser: {
 *   evaluate: ReturnType<typeof pageEvaluator>,
 *   send: (method: string, params?: object) => Promise<any>,
 *   navigate: (search?: string) => Promise<void>,
 *   waitForNavigation: () => Promise<unknown>,
 *   phase: (name: string) => void
 * }) => Promise<void>} run
 */
export function cityTest(name, run, previewOptions = null, timeout = 60000) {
  if (typeof run !== "function") throw new TypeError("cityTest requires a test function");
  test(name, { skip: !chrome && "no Chrome/Chromium found (set CHROME_PATH)", timeout }, async t => {
    const trace = name.startsWith("interactive towns pause in reading view");
    const started = performance.now();
    const phase = name => {
      if (trace) t.diagnostic(`${Math.round(performance.now() - started)}ms: ${name}`);
    };
    phase("start server");
    const preview = previewOptions && await startPreview({ ...await previewOptions(t), port: 0 });
    const server = preview?.server ?? await serve(fileURLToPath(new URL("../public/", import.meta.url)));
    t.after(async () => {
      phase("close server");
      await new Promise(resolve => server.close(resolve));
      phase("server closed");
    });
    phase("launch Chrome and attach");
    const browser = launch(chrome, []);
    t.after(async () => {
      phase("close Chrome");
      await browser.close();
      phase("Chrome closed");
    });
    const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
    const send = (method, params) => browser.send(method, params, sessionId);
    const evaluate = pageEvaluator(send);
    if (trace) {
      const pending = new Map();
      browser.on(({ sessionId: owner, method, params }) => {
        if (owner !== sessionId) return;
        if (method === "Network.requestWillBeSent") pending.set(params.requestId, params.request.url);
        if (method === "Network.loadingFinished" || method === "Network.loadingFailed") pending.delete(params.requestId);
      });
      const timer = setTimeout(() => {
        phase(`watchdog; pending requests: ${JSON.stringify([...pending.values()].slice(0, 12))}`);
        void evaluate(({ document, location, errors }) => ({
          hash: location.hash, readyState: document.readyState, focus: document.activeElement?.className,
          errors: errors?.slice(-3),
          frames: [...document.querySelectorAll(".rt-frame iframe")].map(f => ({
            url: f.contentWindow?.location.href, readyState: f.contentDocument?.readyState,
            viewer: !!f.contentWindow?.town?.viewer, inert: f.inert, parentInert: f.parentElement.inert,
            focus: f.contentDocument?.activeElement?.className, errors: f.contentWindow?.errors?.slice(-3),
          })),
          disclosureOpen: document.querySelector(".slide.active .rt-side details")?.open,
        })).then(state => phase(`watchdog state: ${JSON.stringify(state)}`),
          error => phase(`watchdog snapshot failed: ${error.message}`));
      }, 45000);
      t.after(() => clearTimeout(timer));
    }
    await send("Page.enable");
    await send("Network.enable");
    await send("Network.setBlockedURLs", { urls: ["https://avatars.githubusercontent.com/*"] });
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await onNewDocument(send, trackErrors);
    await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 800, deviceScaleFactor: 2, mobile: false });
    const waitForNavigation = () => new Promise(done => browser.on(e => { if (e.sessionId === sessionId && e.method === "Page.loadEventFired") done(); }));
    async function navigate(search = "") {
      const url = new URL(preview?.cloverUrl ?? `http://127.0.0.1:${server.address().port}/`);
      url.search = search;
      const loaded = waitForNavigation();
      await send("Page.navigate", { url: url.href });
      await loaded;
      await send("Runtime.evaluate", {
        expression: "new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))",
        awaitPromise: true,
      });
    }
    // Use the manual clock for a deterministic sample town without the repository islands overlay.
    phase("navigate to demo");
    await navigate("?demo&cityTime");
    phase("wait for demo UI and images");
    await evaluate(async window => {
      window.frames2 = () => new Promise(r => window.requestAnimationFrame(() => window.requestAnimationFrame(r)));
      const { viewer } = window.town;
      await viewer.ui.ready;
      await Promise.all([...viewer.el.querySelectorAll("img.ccity-face")].map(i => i.decode().catch(() => {})));
      await window.frames2();
    });
    assert.ok(await evaluate(async ({ town, frames2 }) => {
      for (let i = 0; i < 60 && !town.viewer.el.querySelector(".clover-toggle"); i++) await frames2();
      return !!town.viewer.el.querySelector(".clover-toggle");
    }), "Clover did not finish loading");
    if (preview?.cloverUrl) assert.equal(await evaluate(({ location }) => location.hash), "");
    await run({ send, evaluate, navigate, waitForNavigation, phase });
    phase("check page errors");
    assert.deepEqual(await evaluate(window => window.errors), []);
  });
}
