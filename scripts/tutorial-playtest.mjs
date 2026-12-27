import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { findChrome, launch, serve } from "../src/runtime/browser.mjs";
import { pageEvaluator } from "../test/city-browser.mjs";
import catalog from "../src/engine/levels.contributes.json" with { type: "json" };

const tutorials = catalog.contributes.filter(({ level }) => level.kind !== "challenge");
const requested = process.argv.slice(2);
const selected = requested.length ? tutorials.filter(({ id }) => requested.includes(id)) : tutorials;
if (!selected.length || requested.some(id => !selected.some(level => level.id === id))) {
  throw new Error("Usage: node scripts/tutorial-playtest.mjs [tutorial-id ...]");
}
const chrome = findChrome();
if (!chrome) throw new Error("Set CHROME_PATH to Chrome or Chromium");

const server = await serve(fileURLToPath(new URL("../public/", import.meta.url)));
let browser;
try {
  const origin = `http://127.0.0.1:${server.address().port}`;
  if (!(await fetch(origin)).ok) throw new Error("Preview unavailable");
  browser = launch(chrome, [], 15000);
  for (const { id, level } of selected) {
    let context;
    const actions = [];
    try {
      const supported = new Set(["tile", "task", "review", "guide-merge", "play-main", "play-pages"]);
      if (level.events.some(event => !supported.has(event))) throw new Error(`Unsupported tutorial events: ${level.events.join(", ")}`);
      context = await browser.send("Target.createBrowserContext");
      const { targetId } = await browser.send("Target.createTarget", { ...context, url: "about:blank" });
      const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
      const send = (method, params = {}) => browser.send(method, params, sessionId);
      const evaluate = pageEvaluator(send);
      const errors = [];
      browser.on(event => {
        if (event.sessionId === sessionId && event.method === "Runtime.exceptionThrown") {
          errors.push(event.params.exceptionDetails.exception?.description ?? event.params.exceptionDetails.text);
        }
      });
      await send("Runtime.enable");
      await send("Network.enable");
      await send("Network.setBlockedURLs", { urls: ["https://*", "ws://*", "wss://*"] });
      await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false });
      await send("Page.navigate", { url: `${origin}/?practice&level=${encodeURIComponent(id)}&cityTime` });

      async function waitFor(check, description) {
        for (let i = 0; i < 200; i++) {
          const value = await check();
          if (value) return value;
          await delay(50);
        }
        throw new Error(`Timed out waiting for ${description}`);
      }
      const city = await waitFor(async () => evaluate(({ RepoTown }) => RepoTown?.diagnostics().cities[0]), "synthetic town");
      if (city.live !== false || city.seed !== level.config.game.seed) throw new Error("Expected an isolated tutorial town");
      async function advance(game) {
        await evaluate(({ RepoTown }, seconds) => RepoTown.advanceTime("town", { game: seconds }), game);
      }
      async function controls() {
        const { nodes } = await send("Accessibility.getFullAXTree");
        return nodes.filter(node => !node.ignored && node.backendDOMNodeId).map(node => ({
          id: node.backendDOMNodeId, role: node.role?.value, name: node.name?.value ?? "",
          disabled: node.properties?.some(prop => prop.name === "disabled" && prop.value.value === true),
        }));
      }
      async function activate(role, matches, key = "Enter") {
        const node = await waitFor(async () => (await controls()).find(item =>
          item.role === role && !item.disabled && matches(item.name)), `${role} ${matches}`);
        actions.push(`${role}: ${node.name}`);
        await send("DOM.focus", { backendNodeId: node.id });
        const space = key === "Space";
        for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", {
          type, key: space ? " " : key, code: key, windowsVirtualKeyCode: space ? 32 : 13,
          text: type === "keyDown" ? (space ? " " : "\r") : "",
        });
      }
      const exact = name => value => value === name;
      const playing = () => waitFor(async () => (await controls()).some(node =>
        node.role === "StaticText" && node.name === "Playing"), "simulator to play");
      const close = async () => {
        const before = await evaluate(({ RepoTown }) => RepoTown.query("town", "navigation").navigationStep);
        await activate("button", exact("Close"));
        await waitFor(async () => {
          const nav = await evaluate(({ RepoTown }, after) => RepoTown.query("town", { what: "navigation", after }), before);
          return nav.inspected === null && nav.items.some(item => item.type === "closeInspector");
        }, "inspector to close");
      };

      await advance(5);
      await activate("button", exact("Choose nearest tile"));
      await activate("button", exact("Copilot"));
      await activate("button", exact("File issue"));
      await advance(30);
      if (level.events.includes("review")) {
        await activate("button", name => name.startsWith(`Pull request ${level.goal}: open`));
        await playing();
        await activate("button", exact("Review changes"));
        await activate("radio", exact("Approve"), "Space");
        await activate("button", exact("Submit review"));
        await waitFor(async () => !(await controls()).some(node =>
          node.role === "dialog" && node.name === "Finish your review"), "review to close");
        if ((await controls()).some(node => node.role === "dialog")) await close();
        await advance(20);
      }
      if (level.events.includes("play-main") || level.events.includes("play-pages")) {
        const pages = level.events.includes("play-pages");
        await activate("button", name => pages ? name.startsWith("Deployment GitHub Pages: success") :
          name.startsWith(`${level.config.data.name}: CI `));
        await playing();
        await advance(3);
        await close();
      }
      const complete = await waitFor(async () => (await controls()).find(node =>
        node.role === "button" && /^Level \d+ complete · 1\/1$/.test(node.name)), "tutorial success");
      const observation = await evaluate(({ RepoTown }) => ({
        navigation: RepoTown.query("town", { what: "navigation", after: 0, limit: 100 }),
        errors: RepoTown.query("town", { what: "errors", limit: 100 }).items,
      }));
      if (errors.length || observation.errors.length) throw new Error(`Browser or town errors: ${JSON.stringify([...errors, ...observation.errors])}`);
      const steps = observation.navigation.items.toSorted((a, b) => a.seq - b.seq);
      if (steps.some((step, index) => step.seq !== index + 1) || steps.length !== observation.navigation.navigationStep) {
        throw new Error("Incomplete navigation history");
      }
      console.log(JSON.stringify({ id, status: "success", result: complete.name, actions, navigation: steps }));
    } catch (error) {
      process.exitCode = 1;
      console.log(JSON.stringify({ id, status: "failure", reason: error.message, actions }));
    } finally {
      if (context) await browser.send("Target.disposeBrowserContext", context);
    }
  }
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
