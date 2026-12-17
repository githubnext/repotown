import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import { test } from "node:test";
import { findChrome, launch } from "../src/runtime/browser.mjs";
import { startPreview } from "../src/runtime/serve.mjs";
import { AUTH_PREFIX } from "../src/hosted.mjs";
import { tcpAddress } from "./address.mjs";
import { pageEvaluator } from "./city-browser.mjs";

const chrome = findChrome();
for (const auth of ["web", "device"]) test(`hosted ${auth} sign-in, protected WebGL play and sign-out work in a browser with CSP`, {
  skip: !chrome && "no Chrome/Chromium found (set CHROME_PATH)", timeout: 60000,
}, async t => {
  let backend;
  const proxy = createServer((req, res) => {
    const upstream = request(`http://127.0.0.1:${tcpAddress(backend).port}${req.url}`, {
      method: req.method, headers: req.headers,
    }, response => {
      res.writeHead(response.statusCode, response.headers);
      response.pipe(res);
    });
    upstream.on("error", () => res.writeHead(502).end());
    req.pipe(upstream);
  });
  await new Promise(resolve => proxy.listen(0, "127.0.0.1", () => resolve()));
  t.after(() => new Promise(resolve => { proxy.closeAllConnections(); proxy.close(resolve); }));
  const url = `http://127.0.0.1:${tcpAddress(proxy).port}/`;
  let deviceStarts = 0;
  const { server } = await startPreview({
    port: 0,
    env: { GITHUB_CLIENT_ID: "test-client", GITHUB_CLIENT_SECRET: "test-secret", REPOTOWN_ALLOWED_USER_IDS: "42" },
    hosted: {
      url, auth, host: "127.0.0.1", audit() {},
      fetch: async target => Response.json(target.endsWith("/device/code") ? {
        user_code: "ABCD-EFGH", device_code: "private-device-code", verification_uri: "https://github.com/login/device",
        expires_in: ++deviceStarts === 1 ? 4 : 900, interval: 1,
      } : target.endsWith("/access_token") && deviceStarts === 1 ? {
        error: "slow_down", interval: 30,
      } : target.endsWith("/access_token") ? { access_token: "test-token", token_type: "bearer" } : { id: 42, login: "octocat" }),
    },
  });
  backend = server;
  t.after(() => new Promise(resolve => server.close(resolve)));
  const browser = launch(chrome, []);
  t.after(() => browser.close());
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Log.enable");
  const violations = [], interceptionErrors = [];
  browser.on(e => {
    if (e.sessionId !== sessionId) return;
    if (e.method === "Log.entryAdded" && e.params.entry.source === "security") violations.push(e.params.entry.text);
    if (e.method === "Runtime.exceptionThrown") violations.push(e.params.exceptionDetails.text);
    if (e.method === "Fetch.requestPaused") {
      const state = new URL(e.params.request.url).searchParams.get("state");
      send("Fetch.fulfillRequest", {
        requestId: e.params.requestId, responseCode: 302, responseHeaders: [
          { name: "Location", value: `${url.slice(0, -1)}${AUTH_PREFIX}callback?code=browser-code&state=${state}` },
        ],
      }).catch(error => interceptionErrors.push(error.message));
    }
  });
  // Fulfill the authorization navigation locally; the browser never contacts GitHub.
  await send("Fetch.enable", { patterns: [{ urlPattern: "https://github.com/login/oauth/authorize*" }] });
  const loaded = () => new Promise(resolve => browser.on(e => {
    if (e.sessionId === sessionId && e.method === "Page.loadEventFired") resolve();
  }));
  const evaluate = pageEvaluator(send);
  let ready = loaded();
  await send("Page.navigate", { url });
  await ready;
  const selector = auth === "device" ? "#start" : "a";
  const signInLabel = () => evaluate(async ({ document }, sel) => {
    const actions = document.getElementById("actions");
    if (actions.hidden) await new Promise(resolve => new MutationObserver(resolve).observe(actions, { attributes: true }));
    return actions.querySelector(sel).textContent;
  }, selector);
  assert.equal(await signInLabel(), "Sign in with GitHub");
  if (auth === "device") {
    // The next permitted poll is later than this code's entire lifetime.
    const expired = await evaluate(async ({ document }) => {
      const start = document.querySelector("#start");
      const section = document.querySelector("section");
      start.click();
      await new Promise(resolve => {
        const observer = new MutationObserver(() => {
          if (section.hidden) { observer.disconnect(); resolve(); }
        });
        observer.observe(section, { attributes: true });
        setTimeout(resolve, 6000);
      });
      return [document.querySelector("code").textContent, !start.hidden && !start.disabled, document.querySelector("#status").textContent];
    });
    assert.deepEqual(expired, ["", true, "This code is no longer valid. Start again."]);
  }
  ready = loaded();
  await evaluate(({ document }, sel) => document.querySelector(sel).click(), selector);
  if (auth === "device") {
    const details = await evaluate(async ({ document, navigator }) => {
      const section = document.querySelector("section");
      if (section.hidden) await new Promise(resolve => new MutationObserver(resolve).observe(section, { attributes: true }));
      const copy = document.querySelector("#copy");
      const writes = [];
      Object.defineProperty(navigator, "clipboard", { value: { async writeText(text) {
        writes.push(text);
        if (writes.length === 1) throw new DOMException("Denied", "NotAllowedError");
      } } });
      copy.click();
      await Promise.resolve();
      const fallback = document.querySelector("#copy-error").textContent;
      copy.click();
      await Promise.resolve();
      return [document.querySelector("code").textContent, document.querySelector("a").href,
        document.cookie, document.body.innerText.includes("private-device-code"),
        writes, fallback, copy.textContent, document.querySelector("#copy-error").textContent];
    });
    assert.deepEqual(details, ["ABCD-EFGH", "https://github.com/login/device", "", false,
      ["ABCD-EFGH", "ABCD-EFGH"], "Couldn’t copy automatically. Select the code and copy it manually.", "Copied", ""]);
  }
  await ready;
  assert.equal(await evaluate(({ document }) => document.querySelector('aside form').textContent.includes('Signed in as @octocat')), true);
  assert.equal(await evaluate(({ document }) => document.querySelector('#menu[open] h2').textContent), "Choose a level");
  await evaluate(({ document }) => new Promise(resolve => {
    addEventListener("hashchange", () => resolve(), { once: true });
    document.querySelector("#levels a").click();
  }));
  assert.equal(await evaluate(({ document }) => !document.querySelector('main').inert && !!document.querySelector('.level')), true);
  assert.equal(await evaluate(({ document }) => !!document.querySelector('canvas.ccity-gl') && document.querySelector('canvas.ccity-gl').width > 0), true);
  assert.equal(await evaluate(({ fetch }, prefix) => fetch(`${prefix}session`).then(r => r.json()).then(s => s.user.id), AUTH_PREFIX), 42);
  assert.equal(await evaluate(({ document }) => document.cookie.includes('repotown-session')), false);
  assert.equal(await evaluate(({ document }) => document.querySelector('[role=alert]')?.textContent || ''), "");
  ready = loaded();
  await evaluate(({ document }, prefix) => document.querySelector(`form[action="${prefix}logout"] button`).click(), AUTH_PREFIX);
  await ready;
  assert.match(await evaluate(({ document }) => document.body.textContent), /Sign in with GitHub/);
  assert.equal(await signInLabel(), "Sign in with GitHub");
  assert.equal(await evaluate(({ fetch }, prefix) => fetch(`${prefix}session`).then(r => r.status), AUTH_PREFIX), 401);
  assert.deepEqual(interceptionErrors, []);
  assert.deepEqual(violations, []);
});
