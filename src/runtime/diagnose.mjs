import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { isMain } from "../is-main.mjs";
import { findChrome, launch } from "./browser.mjs";

const HELP = `Usage: node src/runtime/diagnose.mjs <url> city [id [query [ref] [key=value...]]]
  actions | navigation       Discover destinations or inspect recent player steps
  chat [match=TEXT]          Read Clover chat status and recent messages
  levels [match=TEXT]        List campaign goals, prerequisites and progress
  level [ID]                 Inspect a lesson design or the active attempt
  fit ID...                  Frame entities and report the camera
  screenshot fit=ID,ID       Frame entities immediately before capture
  tile [ref | kind=KIND] [state=STATE]   Render one tile as a PNG
  --tile FILE                Preview a city.tiles view JSON file without installing it
  ui [ref] [action=ext:id]   Resolve prompt and tooltip rules without opening a draft
  offset=N                   Skip N matches in each list; ui also accepts customOnly=true
  --limit N                  Maximum list length (1-500, default 40)
  --game seconds | --wall seconds   Advance a local simulation (0-3600)
  --out FILE                 Save a screenshot or tile PNG (default: city.png or tile.png)`;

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
  const url = new URL(raw), limit = Number(values.limit);
  if (!["http:", "https:", "file:"].includes(url.protocol)) throw new Error("Expected an HTTP, HTTPS or file URL");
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
  if (what.includes("=")) throw new Error(`city: name the query (state, npcs, npc, entities, entity, events, errors, economy, production, ui, levels, level, actions, chat, navigation, fit, screenshot, tile) before ${what}.`);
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
    } else if (what === "ui" && key === "customOnly") {
      if (value !== "true" && value !== "false") throw new Error("city: customOnly must be true or false");
      query.customOnly = value === "true";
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

export async function inspectCity(send, { target, query, advance }) {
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

if (isMain(import.meta.url)) {
  const options = parseCLI(process.argv.slice(2));
  if (options.help) console.log(HELP);
  else await run(options);
}
