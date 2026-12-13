import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import { test } from "node:test";
import { findChrome, launch } from "../src/runtime/browser.mjs";
import { startPreview } from "../src/runtime/serve.mjs";
import { AUTH_PREFIX } from "../src/hosted.mjs";
import { tcpAddress } from "./address.mjs";

const chrome = findChrome();
test("hosted sign-in, protected WebGL play and sign-out work in a browser with CSP", {
  skip: !chrome && "no Chrome/Chromium found (set CHROME_PATH)", timeout: 120000,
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
  const { server } = await startPreview({
    port: 0,
    env: { GITHUB_CLIENT_ID: "test-client", GITHUB_CLIENT_SECRET: "test-secret", REPOTOWN_ALLOWED_USER_IDS: "42" },
    hosted: {
      url, host: "127.0.0.1", audit() {},
      fetch: async target => new Response(JSON.stringify(target.endsWith("/access_token") ?
        { access_token: "test-token", token_type: "bearer" } : { id: 42, login: "octocat" })),
    },
  });
  backend = server;
  t.after(() => new Promise(resolve => server.close(resolve)));
  const browser = launch(chrome, process.getuid?.() === 0 ? ["--no-sandbox"] : []);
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
  const evaluate = async expression => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    assert.equal(exceptionDetails, undefined, exceptionDetails?.exception?.description);
    return result.value;
  };
  const isNavigationError = error => error.message === "Runtime.evaluate: Inspected target navigated or closed";
  const click = async expression => {
    try {
      await evaluate(expression);
    } catch (error) {
      if (!isNavigationError(error)) throw error;
    }
  };
  const waitFor = async (expression, timeout = 10000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      try {
        if (await evaluate(expression)) return;
      } catch (error) {
        if (!isNavigationError(error)) throw error;
      }
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.fail(`Timed out waiting for browser state: ${expression}`);
  };
  await send("Page.navigate", { url });
  await waitFor("document.querySelector('a')?.textContent === 'Sign in with GitHub'");
  assert.equal(await evaluate("document.querySelector('a').textContent"), "Sign in with GitHub");
  await click("document.querySelector('a').click()");
  await waitFor("document.querySelector('aside form')?.textContent.includes('Signed in as @octocat')");
  assert.equal(await evaluate("document.querySelector('aside form').textContent.includes('Signed in as @octocat')"), true);
  await waitFor("document.querySelector('#menu[open] h2')?.textContent === 'Choose a level'");
  assert.equal(await evaluate("document.querySelector('#menu[open] h2').textContent"), "Choose a level");
  await evaluate("document.querySelector('#levels a').click()");
  await waitFor("document.querySelector('main') && !document.querySelector('main').inert && !!document.querySelector('.level')");
  assert.equal(await evaluate("!document.querySelector('main').inert && !!document.querySelector('.level')"), true);
  assert.equal(await evaluate("!!document.querySelector('canvas.ccity-gl') && document.querySelector('canvas.ccity-gl').width > 0"), true);
  assert.equal(await evaluate(`fetch('${AUTH_PREFIX}session').then(r => r.json()).then(s => s.user.id)`), 42);
  assert.equal(await evaluate("document.cookie.includes('repotown-session')"), false);
  assert.equal(await evaluate("document.querySelector('[role=alert]')?.textContent || ''"), "");
  await click("document.querySelector('aside form button').click()");
  await waitFor("document.body.textContent.includes('Sign in with GitHub')");
  assert.match(await evaluate("document.body.textContent"), /Sign in with GitHub/);
  assert.equal(await evaluate("document.querySelector('a').textContent"), "Sign in with GitHub");
  assert.equal(await evaluate(`fetch('${AUTH_PREFIX}session').then(r => r.status)`), 401);
  assert.deepEqual(interceptionErrors, []);
  assert.deepEqual(violations, []);
});
