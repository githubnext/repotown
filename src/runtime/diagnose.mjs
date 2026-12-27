import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { once } from "node:events";
import { parseArgs } from "node:util";
import { isMain } from "../is-main.mjs";
import { findChrome, launch } from "./browser.mjs";
import { createRecorder, parseCaptions } from "./record.mjs";

const HELP = `Usage: node src/runtime/diagnose.mjs <url> city [id [query [ref] [key=value...]]]
  actions | navigation       Discover destinations or inspect recent player steps
  chat [match=TEXT]          Read Clover chat status and recent messages
  levels [match=TEXT]        List campaign goals, prerequisites and progress
  level [ID]                 Inspect a lesson design or the active attempt
  repairs [ref] [state=STATE]   Inspect PR repair metrics; hidden=true opts into hidden defects
  fit ID...                  Frame entities and report the camera
  screenshot fit=ID,ID       Frame entities immediately before capture
  tile [ref | kind=KIND] [state=STATE]   Render one tile as a PNG
  --tile FILE                Preview a city.tiles view JSON file without installing it
  ui [ref] [action=ext:id]   Resolve prompt and tooltip rules without opening a draft
  offset=N                   Skip N matches in each list; ui also accepts customOnly=true
  --limit N                  Maximum list length (1-500, default 40)
  --game seconds | --wall seconds   Advance a local simulation (0-3600)
  --out FILE                 Save a screenshot or tile PNG (default: city.png or tile.png)

Usage: node src/runtime/diagnose.mjs <url> record [id] [--seconds N] [--speed N] [--fit ID,ID] [--out FILE]
  Record a WebM movie of a fresh local simulation, stepping ?cityTime one frame at a time
  --seconds N                Movie length (default 5, up to 300)
  --speed N                  Wall-clock seconds simulated per movie second (default 1, up to 1000)
  --fps N                    Frames per second (default 24, 1-60)
  --size WxH                 Viewport size (default 1280x720)
  --fit ID,ID                Frame entities before recording
  --sound                    Turn on town sound in the fresh recording tab
  --captions FILE            Embed closed captions from JSON [{start,end,text}] (movie seconds)
  --out FILE                 Save the movie (default: repotown.webm)

  node src/runtime/diagnose.mjs session --preview http://127.0.0.1:PORT/ --port 0 [--size 640x400]
  POST JSON to the printed session URL, one command at a time:
  nav        {"url":"?config=%7B%7D&cityTime"} (relative to --preview)
  press      {"key":"Alt+Enter"} (or a single key such as Escape; optional holdMs 0-2000)
  type       {"text":"search text"} or {"text":"x + 1","mode":"keys"} for expression keydowns
  focus      {"name":"Buildings","role":"button"} (exact accessible name; role optional)
  wait-game  {"game":2,"city":"town"} (simulation seconds, requires ?cityTime)
  query      {"args":["town","navigation","after=0"],"limit":10} (same args as city)
  shot       {} (640x400 PNG response; redirect to a file)
  controls   {} (accessible names and roles of focusable controls)
             {"mode":"snapshot"} or {"mode":"changes"} (active dialog or page)
             Add "controls":"changes" or "controls":"snapshot" to press, focus or type for inline results.
  trace-start {} (start a local town replay and player input log)
  trace-stop  {} (return replay, timed inputs and navigation as JSON)
  logs       {} (drain recent console warnings and errors)
  record-start {"fps":24} (record the tab in real time; add "playtest":true during a trace for 5x playback)
  broadcast    {"text":"Inspect station clock"} (playtest only; waits for 10 real seconds per goal before replacement)
  play       {"seconds":3,"speed":1,"city":"town"} (while recording, step ?cityTime one frame at a time;
             without ?cityTime, wait in real time)
  record-stop  {} (WebM response; optional "captions":[{"start":0,"end":2,"text":"Commentary"}])
  close      {} (close this browser and session server)`;

/** "1280x720" -> { width, height } */
export function parseSize(raw) {
  const match = /^(\d{2,4})x(\d{2,4})$/.exec(raw);
  const [width, height] = match ? [Number(match[1]), Number(match[2])] : [];
  if (!match || width < 64 || height < 64 || width > 3840 || height > 2160) throw new Error("Expected --size WxH between 64x64 and 3840x2160");
  return { width, height };
}

const number = (raw, name, ok) => {
  const n = Number(raw);
  if (!raw.trim() || !ok(n)) throw new Error(`Invalid ${name}: ${raw}`);
  return n;
};

function parseURL(raw) {
  const url = new URL(raw);
  if (!["http:", "https:", "file:"].includes(url.protocol)) throw new Error("Expected an HTTP, HTTPS or file URL");
  return url;
}

/** <url> record [id] [--seconds N] [--speed N] [--fps N] [--size WxH] [--fit ID,ID] [--sound] [--captions FILE] [--out FILE] */
export function parseRecordCLI(args) {
  const { values, positionals: [raw, command, ...rest] } = parseArgs({
    args, allowPositionals: true, options: {
      seconds: { type: "string" }, speed: { type: "string" }, fps: { type: "string" },
      size: { type: "string" }, fit: { type: "string" }, out: { type: "string" }, sound: { type: "boolean" },
      captions: { type: "string" },
    },
  });
  if (!raw || command !== "record") throw new Error(HELP);
  if (rest.length > 1) throw new Error(`record: unexpected argument "${rest[1]}".`);
  if (values.captions === "") throw new Error("--captions requires a JSON file");
  const url = parseURL(raw);
  url.searchParams.set("cityTime", "");
  return {
    url: url.href, city: rest[0] ?? null,
    seconds: number(values.seconds ?? "5", "--seconds", n => n > 0 && n <= 300),
    speed: number(values.speed ?? "1", "--speed", n => n > 0 && n <= 1000),
    fps: number(values.fps ?? "24", "--fps", n => Number.isInteger(n) && n >= 1 && n <= 60),
    size: parseSize(values.size ?? "1280x720"),
    fit: values.fit ? values.fit.split(",").map(ref => ref.trim()).filter(Boolean) : null,
    sound: values.sound ?? false,
    captionsFile: values.captions,
    out: values.out ?? "repotown.webm",
  };
}

export function parseCLI(args) {
  const { values, positionals: [raw, command, ...rest] } = parseArgs({
    args, allowPositionals: true, options: {
      help: { type: "boolean" }, limit: { type: "string", default: "40" },
      wall: { type: "string" }, game: { type: "string" }, out: { type: "string" },
      tile: { type: "string" },
    },
  });
  if (values.help) return { help: true };
  if (!raw || command !== "city") throw new Error(HELP);
  const url = parseURL(raw), limit = Number(values.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw new Error("Expected --limit between 1 and 500");
  let advance;
  if (values.wall != null || values.game != null) {
    if (!rest[1] || (values.wall != null && values.game != null)) throw new Error("Use either --wall or --game with a query");
    const raw = values.wall ?? values.game, seconds = Number(raw);
    if (!raw.trim() || !Number.isFinite(seconds) || seconds < 0 || seconds > 3600) throw new Error("Expected 0 to 3600 seconds");
    advance = values.wall != null ? { wall: seconds } : { game: seconds };
    url.searchParams.set("cityTime", "");
  }
  const tile = rest[1] === "tile";
  if (values.tile != null && (!tile || !values.tile)) throw new Error("--tile requires a tile query and a JSON file");
  return { url: url.href, args: rest, ...cityQuery(rest, limit), advance, tileFile: values.tile, out: values.out ?? (tile ? "tile.png" : "city.png") };
}

const CITY_KEYS = ["kind", "state", "script", "type", "match", "city", "ref"];
/** city [id] [what] [ref] [key=value...] -> a RepoTown.query() object, or null for a summary. */
export function cityQuery(args, limit) {
  const [target = null, what, ...rest] = args;
  if (what == null) return { target, query: null };
  if (what.includes("=")) throw new Error(`city: name the query (state, npcs, npc, entities, entity, events, errors, economy, production, repairs, ui, levels, level, actions, chat, navigation, fit, screenshot, tile) before ${what}.`);
  if (what === "fit") return { target, query: { what, fit: rest } };
  const query = { what, limit };
  for (const arg of rest) {
    const eq = arg.indexOf("=");
    if (eq < 0) { if (query.ref != null) throw new Error(`city: unexpected argument "${arg}".`); query.ref = arg; continue; }
    const key = arg.slice(0, eq), value = arg.slice(eq + 1);
    if (what === "screenshot" && key === "fit") {
      query.fit = value.split(",").map(ref => ref.trim());
    } else if (what === "ui" && key === "action") {
      if (!value) throw new Error("city: action requires an extension:action ID");
      query.action = value;
    } else if ((what === "ui" && key === "customOnly") || (["repairs", "specifications"].includes(what) && key === "hidden")) {
      if (value !== "true" && value !== "false") throw new Error(`city: ${key} must be true or false`);
      query[key] = value === "true";
    } else if (key === "offset" || key === "after") {
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) throw new Error(`city: ${key} must be a non-negative safe integer`);
      query[key] = Number(value);
    } else {
      if (!CITY_KEYS.includes(key)) throw new Error(`city: unknown filter ${key}= (expected ${CITY_KEYS.join(", ")}).`);
      query[key] = value;
    }
  }
  return { target, query };
}

export async function inspectCity(send, { target, query, advance = undefined }) {
  const { result, exceptionDetails } = await send("Runtime.evaluate", {
    expression: `(async ({ target, query, advance }) => {
      await window.town?.loading;
      if (window.town?.error) throw window.town.error;
      const id = query?.city ?? target;
      if (advance) RepoTown.advanceTime(id, advance);
      if (query?.fit) {
        const framed = RepoTown.fitEntities(id, query.fit);
        if (query.what === "fit") return framed;
        delete query.fit;
      }
      if (query) return RepoTown.query(id, query);
      const state = RepoTown.diagnostics();
      if (id) state.cities = state.cities.filter(c => c.id === id);
      if (!state.cities.length) throw new Error("No live city: " + (id ?? "page"));
      return state;
    })(${JSON.stringify({ target, query, advance })})`,
    awaitPromise: true, returnByValue: true,
  });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
  return result.value;
}

function previewURL(raw) {
  const url = new URL(raw);
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || url.username || url.password)
    throw new Error("Expected an HTTP preview URL on 127.0.0.1");
  return url;
}

const KEYS = {
  Enter: 13, Escape: 27, Tab: 9, Backspace: 8, Delete: 46, Home: 36, End: 35,
  PageUp: 33, PageDown: 34, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Space: 32,
  "=": 187, "-": 189, "[": 219, "]": 221, ".": 190, "/": 191, ",": 188,
};
const KEY_CODES = { "=": "Equal", "-": "Minus", "[": "BracketLeft", "]": "BracketRight", ".": "Period", "/": "Slash", ",": "Comma" };
const SHIFTED = { "+": "=", "_": "-", "*": "8", "%": "5", "(": "9", ")": "0", "!": "1", "<": ",", ">": "." };
const MODIFIERS = { Alt: 1, Control: 2, Meta: 4, Shift: 8 };

class KeyError extends Error {}

function keyEvent(shortcut, holdMs = 0) {
  if (typeof shortcut !== "string") throw new KeyError("press requires a key");
  if (!Number.isInteger(holdMs) || holdMs < 0 || holdMs > 2000) throw new KeyError("Expected holdMs from 0 to 2000");
  const parts = shortcut.split("+");
  let name = parts.pop();
  if (!name && parts.at(-1) === "") { parts.pop(); name = "+"; }
  const modifiers = parts.reduce((mask, part) => {
    if (!Object.hasOwn(MODIFIERS, part)) throw new KeyError("Unknown modifier");
    return mask | MODIFIERS[part];
  }, Object.hasOwn(SHIFTED, name) || /^[A-Z]$/.test(name) ? 8 : 0);
  const base = Object.hasOwn(SHIFTED, name) ? SHIFTED[name] : name;
  const char = /^[a-z0-9]$/i.test(base);
  if (!char && !Object.hasOwn(KEYS, base)) throw new KeyError("Unknown key");
  const upper = base.toUpperCase();
  const key = name === "Space" ? " " : modifiers & 8 ? name.toUpperCase() : name;
  const code = char ? (/^\d$/.test(base) ? `Digit${base}` : `Key${upper}`) : KEY_CODES[base] ?? base;
  const windowsVirtualKeyCode = char ? upper.charCodeAt(0) : KEYS[base];
  const text = modifiers & 7 ? "" : name === "Enter" ? "\r" : key.length === 1 ? key : "";
  return { key, code, windowsVirtualKeyCode, modifiers, text };
}

async function pressKey(send, { text, ...event }, holdMs = 0) {
  await send("Input.dispatchKeyEvent", { ...event, type: text ? "keyDown" : "rawKeyDown", text });
  if (holdMs) await new Promise(resolve => setTimeout(resolve, holdMs));
  await send("Input.dispatchKeyEvent", { ...event, type: "keyUp" });
  return { key: event.key };
}

function focusedNode(nodes) {
  return nodes.findLast(node => !node.ignored && node.properties?.some(p => p.name === "focused" && p.value.value));
}

// Accessible names can contain draft expressions, including on buttons and swap targets.
function traceControl(node) {
  if (!node) return null;
  const name = node.name?.value ?? "";
  const slot = /(?:, slot |^Empty rule slot )(\d+)(?=:|$)/.exec(name);
  const safe = /^(?:Game screen\. Arrow keys to move, Z for A and X for B\.|Apply rule|Done|Paddle example|Undo|Redo|\d+ OPEN ISSUES)$/;
  return { role: node.role.value, id: node.backendDOMNodeId,
    name: safe.test(name) ? name : slot ? `Slot ${slot[1]}` : "[redacted]" };
}

function accessibleSnapshot(nodes) {
  const byId = new Map(nodes.map(node => [node.nodeId, node]));
  const focused = focusedNode(nodes);
  let root = focused;
  while (root && (root.ignored || !["dialog", "alertdialog"].includes(root.role?.value))) root = byId.get(root.parentId);
  root ??= nodes[0];
  const rows = [];
  for (const node of nodes) {
    if (node.ignored || node === root) continue;
    const role = node.role?.value, name = node.name?.value;
    const props = Object.fromEntries((node.properties ?? []).map(p => [p.name, p.value.value]));
    if (!props.focusable && !props.disabled && role !== "StaticText") continue;
    const groups = [];
    let parent = byId.get(node.parentId), live;
    while (parent && parent !== root) {
      const kind = parent.role?.value;
      if (!parent.ignored && kind === "group" && parent.name?.value) groups.unshift(parent.name.value);
      if (!parent.ignored && ["alert", "status", "log"].includes(kind)) live = kind;
      parent = byId.get(parent.parentId);
    }
    if (!parent || (role === "StaticText" && (!live || !name))) continue;
    const row = { role: role === "StaticText" ? live : role, name };
    if (groups.length) row.groups = groups;
    for (const key of ["focused", "disabled", "pressed", "selected", "checked", "expanded"]) {
      const value = props[key];
      if (value === undefined || (!value && ["focused", "disabled"].includes(key))) continue;
      row[key] = value === "true" ? true : value === "false" ? false : value;
    }
    rows.push(row);
  }
  return { scope: { role: root.role.value, name: root.name?.value }, rows };
}

// Compare by accessible content, not Chrome IDs: crafting can rebuild the entire grid.
function difference(rows, previous) {
  const counts = new Map();
  for (const row of previous) {
    const key = JSON.stringify(row);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return rows.filter(row => {
    const key = JSON.stringify(row), count = counts.get(key);
    if (!count) return true;
    counts.set(key, count - 1);
    return false;
  });
}

export async function startSession({ preview, port = 0, size = { width: 640, height: 400 } }) {
  const base = previewURL(preview);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("Expected --port between 0 and 65535");
  const chrome = findChrome();
  if (!chrome) throw new Error("Chrome/Chromium not found; set CHROME_PATH");
  const browser = launch(chrome, ["--autoplay-policy=no-user-gesture-required"]);
  const server = createServer();
  let closed;
  const close = () => closed ??= (async () => {
    if (server.listening) await new Promise(resolve => server.close(() => resolve(undefined)));
    await browser.close();
  })();
  try {
    const { targetInfos } = await browser.send("Target.getTargets");
    const target = targetInfos.find(info => info.type === "page" && info.url === "about:blank");
    if (!target) throw new Error("Chrome did not open its blank tab");
    const { sessionId } = await browser.send("Target.attachToTarget", { targetId: target.targetId, flatten: true });
    const send = (method, params) => browser.send(method, params, sessionId);
    const logs = [];
    let onLoad, interceptionError;
    browser.on(({ sessionId: id, method, params }) => {
      if (id !== sessionId) return;
      if (method === "Fetch.requestPaused") {
        const { requestId, request } = params;
        const allowed = new URL(request.url).origin === base.origin;
        const command = allowed ? send("Fetch.continueRequest", { requestId })
          : send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
        void command.catch(error => { interceptionError = error; });
      } else if (method === "Page.lifecycleEvent" && params.name === "load") {
        onLoad?.(params.loaderId);
      } else if (method === "Runtime.exceptionThrown") {
        appendLog("exception", params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
      } else if (method === "Runtime.consoleAPICalled" && ["warning", "error"].includes(params.type)) {
        appendLog(params.type, params.args.map(arg => arg.value ?? arg.description ?? "").join(" "));
      }
    });
    function appendLog(level, message) {
      logs.push({ level, message: message.slice(0, 400) });
      if (logs.length > 40) logs.shift();
    }
    await send("Page.enable");
    await send("Page.setLifecycleEventsEnabled", { enabled: true });
    await send("Runtime.enable");
    await send("Network.enable");
    await send("Network.setBlockedURLs", { urls: ["ws://*", "wss://*"] });
    await send("Fetch.enable");
    await send("Emulation.setDeviceMetricsOverride", { ...size, deviceScaleFactor: 1, mobile: false });
    let recorder = null, trace = null, previousControls;
    async function controls(mode) {
      const { nodes } = await send("Accessibility.getFullAXTree");
      if (!mode) return nodes.filter(node => !node.ignored && node.properties?.some(p => p.name === "focusable" && p.value.value))
        .map(node => ({
          role: node.role?.value, name: node.name?.value,
          focused: node.properties.some(p => p.name === "focused" && p.value.value),
          disabled: node.properties.some(p => p.name === "disabled" && p.value.value),
        }));
      const previous = previousControls;
      const current = previousControls = accessibleSnapshot(nodes);
      if (mode === "snapshot" || !previous || JSON.stringify(previous.scope) !== JSON.stringify(current.scope)) return current;
      return { added: difference(current.rows, previous.rows), removed: difference(previous.rows, current.rows) };
    }
    const recording = () => {
      if (!recorder?.recording) throw new Error("Not recording; send record-start first");
      return recorder;
    };
    async function finishGoal() {
      const last = trace?.movie?.broadcasts.at(-1);
      if (!last || !recorder?.recording) return;
      const remaining = trace.start + last.ms + 10000 - performance.now();
      if (remaining > 0) await new Promise(resolve => setTimeout(resolve, Math.ceil(remaining)));
    }

    /** @type {Map<string, (args: object) => unknown>} */
    const handlers = new Map(Object.entries({
      async nav({ url = "" }) {
        if (trace) throw new Error("Stop the trace before navigating");
        if (typeof url !== "string") throw new Error("nav requires a URL string");
        const page = previewURL(new URL(url, base).href);
        if (page.origin !== base.origin) throw new Error("Navigation must stay on the preview origin");
        let timer, loaderId;
        const loadedIds = new Set();
        const loaded = new Promise(resolve => {
          onLoad = id => {
            loadedIds.add(id);
            if (id === loaderId) resolve(true);
          };
          timer = setTimeout(() => resolve(false), 30000);
        });
        try {
          previousControls = undefined;
          const result = await send("Page.navigate", { url: page.href });
          if (result.errorText) throw new Error(result.errorText);
          loaderId = result.loaderId;
          if (loaderId && !loadedIds.has(loaderId) && !await loaded) throw new Error("Preview did not finish loading");
          return await inspectCity(send, { target: null, query: null });
        } finally {
          clearTimeout(timer);
          onLoad = undefined;
        }
      },
      press: ({ key, holdMs }) => pressKey(send, keyEvent(key, holdMs), holdMs),
      async type({ text, mode }) {
        if (typeof text !== "string") throw new Error("type requires text");
        if (mode === "keys") {
          if (!/^[\w .+*/%()!<>=-]{1,256}$/.test(text)) throw new KeyError("Expected 1-256 expression characters");
          for (const char of text) await pressKey(send, keyEvent(char === " " ? "Space" : char));
        } else if (mode === undefined) await send("Input.insertText", { text });
        else throw new Error("Expected keys mode or no mode");
        return { typed: true };
      },
      async focus({ name, role }) {
        if (typeof name !== "string" || !name || (role !== undefined && typeof role !== "string"))
          throw new Error("focus requires an accessible name and optional role");
        const { nodes } = await send("Accessibility.getFullAXTree");
        const matches = nodes.filter(node => !node.ignored && node.backendDOMNodeId && node.name?.value === name &&
          (role === undefined || node.role?.value === role) &&
          node.properties?.some(prop => prop.name === "focusable" && prop.value.value) &&
          !node.properties?.some(prop => prop.name === "disabled" && prop.value.value));
        if (matches.length !== 1) throw new Error(`Expected one focusable match, found ${matches.length}`);
        const { backendDOMNodeId } = matches[0];
        await send("DOM.focus", { backendNodeId: backendDOMNodeId });
        const result = await send("Accessibility.getPartialAXTree", { backendNodeId: backendDOMNodeId, fetchRelatives: false });
        if (!result.nodes[0]?.properties?.some(prop => prop.name === "focused" && prop.value.value))
          throw new Error("Control did not receive focus");
        return { focused: name, control: traceControl(matches[0]) };
      },
      "wait-game": ({ game, city = null }) => {
        if (!Number.isFinite(game) || game < 0 || game > 3600 || (city !== null && typeof city !== "string"))
          throw new Error("Expected 0 to 3600 game seconds and an optional city ID");
        return inspectCity(send, { target: city, query: { what: "state" }, advance: { game } });
      },
      query: ({ args = [], limit = 10 }) => {
        if (!Array.isArray(args) || args.some(arg => typeof arg !== "string") || !Number.isInteger(limit) || limit < 1 || limit > 100)
          throw new Error("Expected city arguments and a limit between 1 and 100");
        const options = cityQuery(args, limit);
        if (["fit", "screenshot", "tile"].includes(options.query?.what)) throw new Error("Use shot for a session screenshot");
        return inspectCity(send, options);
      },
      async shot() {
        const { data } = await send("Page.captureScreenshot", { format: "png" });
        return { contentType: "image/png", body: Buffer.from(data, "base64") };
      },
      controls: ({ mode }) => controls(mode),
      async "trace-start"() {
        if (trace) throw new Error("Already tracing");
        // Keep the recorder in a remote closure, not on the game's window.
        const { result, exceptionDetails } = await send("Runtime.evaluate", {
          expression: `(() => {
            const viewer = window.town.viewer;
            const state = RepoTown.query(viewer.debugId, "state");
            if (state.live !== false || state.replica || state.replay) throw new Error("Tracing requires a simulated town");
            const world = viewer.world;
            const replay = RepoTown.createTrace(world);
            return () => {
              replay.stop();
              if (window.town.viewer !== viewer || viewer.world !== world) throw new Error("Town changed during trace");
              const navigation = RepoTown.query(viewer.debugId, { what: "navigation", after: state.navigationStep, limit: 100 });
              // CDP's by-value transport would otherwise turn the model and lot indexes into {}.
              return JSON.stringify({ state, navigation, replay: replay.snapshot() }, (_, value) =>
                value instanceof Map ? { $map: [...value] } : value instanceof Set ? { $set: [...value] } : value);
            };
          })()`,
        });
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
        trace = { objectId: result.objectId, start: performance.now(), inputs: [], rejected: [] };
        return { tracing: true };
      },
      async "trace-stop"() {
        if (!trace) throw new Error("Not tracing");
        const { objectId, inputs, rejected, movie } = trace;
        await finishGoal();
        if (movie) movie.elapsedMs = Math.round(performance.now() - trace.start - movie.offsetMs);
        trace = null;
        try {
          const { result, exceptionDetails } = await send("Runtime.callFunctionOn", {
            objectId, functionDeclaration: "function () { return this(); }", returnByValue: true,
          });
          if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
          const { state, navigation, replay } = JSON.parse(result.value);
          const complete = replay.reason === "stopped" && navigation.navigationStep - state.navigationStep === navigation.items.length;
          return { complete, inputs, rejected, state, navigation, replay, movie };
        } finally {
          await send("Runtime.releaseObject", { objectId });
        }
      },
      async "record-start"({ fps = 24, playtest = false }) {
        if (recorder?.recording) throw new Error("Already recording");
        if (typeof playtest !== "boolean") throw new Error("Expected a boolean playtest flag");
        if (trace?.movie) throw new Error("Stop the playtest trace before another recording");
        if (playtest && !trace) throw new Error("Start a fresh trace before a playtest recording");
        if (playtest && (await inspectCity(send, { target: null, query: { what: "state" } })).wallTime != null)
          throw new Error("Playtest recordings require a real-time town without ?cityTime");
        recorder = createRecorder({ send, on: browser.on, sessionId, browser, fps });
        const rate = playtest ? 5 : 1;
        const result = await recorder.start(rate);
        if (playtest) trace.movie = { rate, offsetMs: Math.round(recorder.startedAt - trace.start), broadcasts: [] };
        return result;
      },
      async broadcast({ text }) {
        if (!trace?.movie) throw new Error("Start a playtest recording first");
        if (typeof text !== "string" || !text.trim() || text.length > 48 || /[\r\n]/.test(text))
          throw new Error("Expected a one-line goal of 1 to 48 characters");
        const { offsetMs, broadcasts } = trace.movie;
        if (broadcasts.length >= 25) throw new Error("Playtest exceeds 25 broadcasts");
        await finishGoal();
        const ms = offsetMs + await recording().broadcast(text);
        broadcasts.push({ ms, text });
        return { ms };
      },
      play: ({ seconds, speed, city = null }) => recording().play({ seconds, speed, city }),
      async "record-stop"({ captions = [] }) {
        const body = await recording().stop(parseCaptions(captions));
        return { contentType: "video/webm", body };
      },
      logs: () => logs.splice(0),
      close: () => ({ closed: true }),
    }));

    let busy = false;
    server.requestTimeout = 10000;
    server.on("request", async (req, res) => {
      const json = (status, data) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(data));
      const handler = handlers.get(req.url?.slice(1));
      // Only local CLI clients, not browser requests or rebinding hosts.
      if (req.headers.host !== new URL(sessionURL).host || req.headers.origin || req.headers["sec-fetch-site"])
        return json(403, { error: "Local CLI requests only" });
      if (req.method !== "POST" || req.headers["content-type"] !== "application/json")
        return json(415, { error: "Expected POST application/json" });
      if (!handler) return json(404, { error: "Unknown session command" });
      if (busy || closed) return json(409, { error: "Session is busy or closing" });
      busy = true;
      try {
        let body = "";
        req.setEncoding("utf8");
        for await (const chunk of req.iterator({ destroyOnReturn: false })) {
          body += chunk;
          if (body.length > 16384) {
            res.setHeader("Connection", "close");
            return json(413, { error: "Command exceeds 16 KiB" });
          }
        }
        const args = JSON.parse(body);
        if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error("Expected a JSON object");
        if (interceptionError && req.url !== "/close") throw interceptionError;
        const isInput = ["/focus", "/press", "/type"].includes(req.url);
        const mode = req.url === "/controls" ? args.mode : isInput ? args.controls : undefined;
        if (mode !== undefined && mode !== "snapshot" && mode !== "changes") throw new Error("Expected snapshot or changes");
        const captureInput = trace && isInput;
        // Sample before dispatch so the previous camera move has time to settle.
        const before = captureInput && await inspectCity(send, { target: null, query: { what: "state" } });
        const keyboard = req.url === "/press" || (req.url === "/type" && args.mode === "keys");
        const focus = captureInput && keyboard ? traceControl(focusedNode((await send("Accessibility.getFullAXTree")).nodes)) : undefined;
        const ms = captureInput && Math.round(performance.now() - trace.start);
        let result;
        try {
          result = /** @type {any} */ (await handler(args));
        } catch (error) {
          if (captureInput && error instanceof KeyError) trace.rejected.push({ ms, focus, reason: error.message });
          throw error;
        }
        if (captureInput) {
          const input = req.url === "/press" ? { key: result.key.length === 1 && result.key !== " " ? "[printable]" : args.key, holdMs: args.holdMs }
            : req.url === "/focus" ? { focused: result.control } : { typed: true };
          trace.inputs.push({ ms, ...input,
            before: { selected: before.selected, camera: before.camera, focus } });
        }
        if (req.url === "/focus") delete result.control;
        if (isInput && mode) result.controls = await controls(mode);
        if (trace && (isInput || req.url === "/controls" || req.url === "/broadcast")) {
          res.setHeader("X-Trace-Inputs", trace.inputs.length);
          res.setHeader("X-Trace-Ms", Math.round(performance.now() - trace.start));
        }
        if (Buffer.isBuffer(result?.body)) res.writeHead(200, { "content-type": result.contentType }).end(result.body);
        else json(200, result);
        if (req.url === "/close") void close();
      } catch (error) {
        const message = error.message.startsWith("Chrome exited") ? "Chrome exited unexpectedly" : error.message;
        json(400, { error: message });
      } finally {
        busy = false;
      }
    });
    const listening = once(server, "listening");
    server.listen(port, "127.0.0.1");
    await listening;
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Session did not bind a TCP port");
    const sessionURL = `http://127.0.0.1:${address.port}`;
    return { url: sessionURL, close, finished: once(server, "close").then(() => close()) };
  } catch (error) {
    await close();
    if (error.message.startsWith("Chrome exited")) throw new Error("Chrome exited during session startup");
    throw error;
  }
}

async function run(options) {
  if (options.tileFile) options.query.tile = JSON.parse(await readFile(options.tileFile, "utf8"));
  const chrome = findChrome();
  if (!chrome) throw new Error("Chrome/Chromium not found; set CHROME_PATH");
  const browser = launch(chrome, []);
  try {
    const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
    const send = (method, params) => browser.send(method, params, sessionId);
    await send("Page.enable");
    const loaded = new Promise(done => browser.on(e => { if (e.sessionId === sessionId && e.method === "Page.loadEventFired") done(); }));
    const { errorText } = await send("Page.navigate", { url: options.url });
    if (errorText) throw new Error(errorText);
    await loaded;
    const output = await inspectCity(send, options);
    if (options.query?.what === "screenshot" || options.query?.what === "tile") {
      const prefix = "data:image/png;base64,";
      if (!output.dataUrl?.startsWith(prefix)) throw new Error("Screenshot unavailable");
      await writeFile(options.out, Buffer.from(output.dataUrl.slice(prefix.length), "base64"));
      delete output.dataUrl;
      output.file = options.out;
    }
    console.log(JSON.stringify(output));
    if (output.cities?.some(c => c.errors)) process.exitCode = 1;
  } finally { await browser.close(); }
}

async function record({ url, city, seconds, speed, fps, size, fit, sound, captionsFile, out }) {
  const captions = captionsFile ? parseCaptions(JSON.parse(await readFile(captionsFile, "utf8")), seconds) : [];
  const chrome = findChrome();
  if (!chrome) throw new Error("Chrome/Chromium not found; set CHROME_PATH");
  const browser = launch(chrome, ["--autoplay-policy=no-user-gesture-required"]);
  try {
    const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
    const send = (method, params) => browser.send(method, params, sessionId);
    await send("Page.enable");
    await send("Emulation.setDeviceMetricsOverride", { ...size, deviceScaleFactor: 1, mobile: false });
    const loaded = new Promise(done => browser.on(e => { if (e.sessionId === sessionId && e.method === "Page.loadEventFired") done(); }));
    const { errorText } = await send("Page.navigate", { url });
    if (errorText) throw new Error(errorText);
    await loaded;
    const state = await inspectCity(send, { target: city, query: fit ? { what: "fit", fit } : { what: "state" } });
    if (sound) {
      const { result, exceptionDetails } = await send("Runtime.evaluate", {
        expression: "window.town?.viewer?.setSound(true)", returnByValue: true,
      });
      if (exceptionDetails || result.value !== true) throw new Error("This town does not support sound");
    }
    const recorder = createRecorder({ send, on: browser.on, sessionId, browser, fps });
    await recorder.start();
    const { frames } = await recorder.play({ seconds, speed, city });
    await writeFile(out, await recorder.stop(captions));
    const summary = await inspectCity(send, { target: city, query: { what: "state" } });
    console.log(JSON.stringify({ file: out, frames, seconds, speed, fps, ...size, ...(fit && { framed: state }), city: summary }));
    if (summary.errors) process.exitCode = 1;
  } finally { await browser.close(); }
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === "session") {
    const { values } = parseArgs({ args: args.slice(1), options: {
      help: { type: "boolean" }, preview: { type: "string" }, port: { type: "string", default: "0" },
      size: { type: "string", default: "640x400" },
    } });
    if (values.help) console.log(HELP);
    else {
      if (!values.preview || !/^\d+$/.test(values.port)) throw new Error("Expected --preview URL and numeric --port");
      const session = await startSession({ preview: values.preview, port: Number(values.port), size: parseSize(values.size) });
      const stop = () => void session.close();
      process.once("SIGINT", stop);
      process.once("SIGTERM", stop);
      console.log(`session: ${session.url}`);
      try { await session.finished; } finally {
        process.off("SIGINT", stop);
        process.off("SIGTERM", stop);
      }
    }
  } else if (args[1] === "record" && !args.includes("--help")) {
    await record(parseRecordCLI(args));
  } else {
    const options = parseCLI(args);
    if (options.help) console.log(HELP);
    else await run(options);
  }
}
