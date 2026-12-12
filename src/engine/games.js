// Add to the built-in games with a reviewed JavaScript file that calls RepoTown.registerGame(id, definition)
// when it loads. Registration only accepts a file: a page <script src>, a Node require, or the same file loaded
// by the city worker. Repository
// data, clients and room participants only pick a game id and script names; RepoTown never runs code from strings,
// data or messages (no eval, no Function, no Blob or data: scripts).
"use strict";

const BUILT_IN = Object.freeze({
  // Everyone patrols the lots they visit; the default.
  town: Object.freeze({ defaultScript: "patrol" }),
  // Everyone strolls between random buildings.
  stroll: Object.freeze({ defaultScript: "wander" }),
  // Everyone patrols and says hi to the client that emits a "wave" event.
  greet: Object.freeze({ defaultScript: "greeter" }),
  // Everyone is a developer: approves, merges and builds pull request floors on the features' buildings.
  build: Object.freeze({ defaultScript: "developer" }),
});
const DEFAULT_GAME = "town";
const registered = new Map();
const root = globalThis;
// The game file the city worker is loading (worker.js sets it around importScripts), else null.
let loading = null;

/** The definition and file URL of a game id, or undefined. */
function gameOf(id) {
  if (typeof id !== "string") return undefined;
  if (Object.hasOwn(BUILT_IN, id)) return { def: BUILT_IN[id], file: null };
  return registered.get(id);
}

const gameIds = () => [...Object.keys(BUILT_IN), ...registered.keys()];

/**
 * The URL of the game file calling registerGame right now: the page's current <script src>, or the file the worker is
 * loading. Node (require) has no URL and returns "". Anything else, such as an inline script, the console, a timer or
 * a blob: or data: script, returns null.
 */
function callerFile() {
  if (root.document) {
    let src;
    try { src = /** @type {HTMLScriptElement} */ (root.document.currentScript)?.src || ""; } catch { return null; }
    return /^(https?|file):/i.test(src) ? src : null;
  }
  if (typeof root.importScripts === "function") return loading;
  return typeof root.process === "object" && root.process.versions?.node ? "" : null;
}

function add(id, def, file) { registered.set(id, Object.freeze({ def, file })); }

function withLoading(file, fn) {
  const before = loading;
  loading = file;
  try { return fn(); } finally { loading = before; }
}

module.exports = { BUILT_IN, DEFAULT_GAME, gameOf, gameIds, callerFile, add, withLoading };
