import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { findChrome, launch, serve } from "../src/runtime/browser.mjs";
import { pageEvaluator } from "../test/city-browser.mjs";
import { towns } from "../test/player-towns.mjs";
import { player, players, verdict } from "../test/player-npcs.mjs";

const viewport = { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false };
const keys = { Enter: [13, "\r"], Space: [32, " "], Escape: [27, ""], n: [78, "n"] };

async function play(send, scenario, persona, errors) {
  const evaluate = pageEvaluator(send);
  let city;
  for (let i = 0; i < 100; i++) {
    city = await evaluate(({ RepoTown }) => RepoTown?.diagnostics().cities[0]);
    if (city?.active) break;
    await delay(50);
  }
  if (!city?.active || city.live !== false || city.seed !== scenario.seed) throw new Error("Expected isolated synthetic town");
  const npc = player(scenario, persona);
  let reason, controls;
  while (!reason) {
    const { nodes } = await send("Accessibility.getFullAXTree");
    controls = nodes.filter(n => !n.ignored && ["button", "heading", "option", "radio", "menuitem"].includes(n.role.value))
      .map(n => {
        const prop = name => n.properties?.find(p => p.name === name)?.value.value;
        return { id: n.backendDOMNodeId, role: n.role.value, name: n.name.value, disabled: !!prop("disabled"), checked: prop("checked") === "true" };
      });
    const action = npc.next(controls);
    reason = action.reason;
    if (reason) break;
    if (action.id) await send("DOM.focus", { backendNodeId: action.id });
    const alt = action.key === "Alt+Enter";
    const key = alt ? "Enter" : action.key;
    const [code, text] = keys[key];
    for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", {
      type, key: key === "Space" ? " " : key, code: key === "n" ? "KeyN" : key,
      windowsVirtualKeyCode: code, modifiers: alt ? 1 : 0, text: type === "keyDown" ? text : "",
    });
    await delay(35);
  }
  const observation = await evaluate(({ RepoTown }, { id, navigationStep, frame }, linked) => {
    const query = (what, args = {}) => RepoTown.query(id, { what, ...args });
    const nav = query("navigation", { after: navigationStep, limit: 100 });
    const steps = nav.items.sort((a, b) => a.seq - b.seq);
    const gap = nav.frame < frame || nav.navigationStep !== navigationStep + steps.length ||
      steps.some((s, i) => s.seq !== navigationStep + i + 1 || s.frame < (steps[i - 1]?.frame ?? frame));
    const { state, labels, assignee } = query("entity", { ref: "target" });
    const pr = linked && query("entity", { ref: "proposal" });
    return { steps, gap, issue: { state, labels, assignee }, pull: pr && { state: pr.state, review: pr.review, checks: pr.checks },
      errors: query("errors").items.map(e => e.message), focused: nav.focused?.id, inspected: nav.inspected, selected: nav.selected,
      picker: nav.picker, controlCount: nav.controlCount };
  }, city, scenario.linked);
  observation.errors.push(...errors);
  const status = verdict(scenario.goal, observation, reason);
  return { status, reason, viewer: city.id, frame: city.frame, navigationStep: city.navigationStep, actions: npc.actions,
    ...observation, ...(status !== "solved" && { available: controls.map(c => c.name) }) };
}

const [seed, profile] = process.argv.slice(2);
const matrix = towns.filter(t => !seed || seed === "all" || seed === t.seed)
  .flatMap(town => Object.keys(players).filter(p => !profile || p === profile).map(persona => ({ town, persona })));
if (!matrix.length) throw new Error("Unknown seed or player");
const chrome = findChrome();
if (!chrome) throw new Error("Set CHROME_PATH to Chrome or Chromium");
const server = await serve(fileURLToPath(new URL("../public/", import.meta.url)));
const origin = `http://127.0.0.1:${server.address().port}`;
const counts = {};
let browser;
try {
  if (!(await fetch(origin)).ok) throw new Error("Preview unavailable");
  browser = launch(chrome, [], 15000);
  let active, errors, crashed;
  browser.on(e => {
    if (!active || e.sessionId !== active) return;
    if (e.method === "Inspector.targetCrashed") crashed = true;
    if (e.method === "Runtime.exceptionThrown") {
      const d = e.params.exceptionDetails;
      errors.push(d.exception?.description ?? d.text);
    }
  });
  for (const { town, persona } of matrix) {
    const { seed, goal, title, config } = town;
    const run = { seed, goal, title, persona, viewport, status: "harness-error" };
    let context;
    errors = [];
    crashed = false;
    try {
      context = await browser.send("Target.createBrowserContext");
      const { targetId } = await browser.send("Target.createTarget", { ...context, url: "about:blank" });
      active = (await browser.send("Target.attachToTarget", { targetId, flatten: true })).sessionId;
      const send = (method, params = {}) => browser.send(method, params, active);
      await send("Runtime.enable");
      await send("Inspector.enable");
      await send("Network.enable");
      await send("Network.setBlockedURLs", { urls: ["https://*", "ws://*", "wss://*"] });
      await send("Emulation.setDeviceMetricsOverride", viewport);
      await send("Page.navigate", { url: `${origin}/?config=${encodeURIComponent(JSON.stringify(config))}` });
      Object.assign(run, await play(send, town, persona, errors));
    } catch (error) {
      Object.assign(run, { status: crashed ? "crash" : "harness-error", reason: error.message, errors });
    } finally {
      active = null;
      if (context) await browser.send("Target.disposeBrowserContext", context);
    }
    console.log(JSON.stringify(run));
    counts[run.status] = (counts[run.status] ?? 0) + 1;
    if (!["solved", "impossible"].includes(run.status)) process.exitCode = 1;
  }
  console.error(counts);
} finally {
  server.close();
  await browser?.close();
}
