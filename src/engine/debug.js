// Debugging: a registry of the live city viewers on the page, with a recent-event log each, and read-only queries
// over their game state (world, NPCs, buildings, events, errors, economy). RepoTown.diagnostics() and
// RepoTown.query() return plain JSON data. Queries are
// data only: they read state, never change it, and never run code from their input.
"use strict";

const { summarize } = require("./model.js");

const MAX_EVENTS = 200, MAX_LIMIT = 500, DEFAULT_LIMIT = 50, MAX_DEPTH = 4, MAX_TEXT = 200;
const QUERIES = Object.freeze(["state", "npcs", "npc", "entities", "entity", "events", "errors", "economy", "screenshot"]);
const NPC_STATES = Object.freeze({ walking: n => n.walking, seated: n => !!n.seated, idle: n => !n.walking && !n.error, error: n => !!n.error });
const cities = new Map();
let serial = 0;

const r3 = n => (typeof n === "number" && Number.isFinite(n) ? Math.round(n * 1000) / 1000 : n ?? null);
const lower = v => String(v ?? "").toLowerCase();
const matches = (needle, ...hay) => !needle || hay.some(v => lower(v).includes(lower(needle)));
const limitOf = v => (v == null ? DEFAULT_LIMIT : Number.isSafeInteger(v) && v > 0 ? Math.min(v, MAX_LIMIT) : bad("limit must be a positive integer"));
/** @returns {never} */
function bad(message) { throw new Error(`RepoTown query: ${message}`); }

/** JSON-safe copy: drops functions, caps depth and long strings, and turns Maps and Sets into plain data. */
function plain(value, depth = 0) {
  if (value == null || typeof value === "boolean") return value ?? null;
  if (typeof value === "number") return Number.isFinite(value) ? r3(value) : null;
  if (typeof value === "string") return value.length > MAX_TEXT ? `${value.slice(0, MAX_TEXT - 1)}\u2026` : value;
  if (typeof value !== "object") return null;
  if (depth >= MAX_DEPTH) return Array.isArray(value) ? `[${value.length} items]` : "{\u2026}";
  if (value instanceof Map) value = Object.fromEntries(value);
  else if (value instanceof Set) value = [...value];
  if (Array.isArray(value)) return value.slice(0, 50).map(v => plain(v, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) if (typeof v !== "function" && v !== undefined) out[k] = plain(v, depth + 1);
  return out;
}

/**
 * Registers a viewer's world so diagnostics can find it; returns the city's debug id. view.js calls it once per viewer
 * with live getters, and calls untrack(id) on destroy. The id is options.id or city-<n>.
 */
function track(source) {
  let id = String(source.id || `city-${++serial}`);
  if (cities.has(id)) id = `${id}#${++serial}`;
  const events = [];
  const world = source.world;
  const off = world.on("*", event => {
    events.push({ t: r3(world.time), frame: world.frame, event });
    if (events.length > MAX_EVENTS) events.shift();
  });
  cities.set(id, { ...source, id, events, off });
  return id;
}
function untrack(id) {
  const entry = cities.get(id);
  if (!entry) return;
  entry.off?.();
  cities.delete(id);
}

const gameId = world => (typeof world.game === "string" ? world.game : world.game?.id ?? null);
const clockInfo = entry => {
  const wall = entry.wallTime?.();
  return wall == null ? {} : { wallTime: r3(wall) };
};
const lotOf = (plan, id) => {
  const l = plan?.lots?.get(id);
  return l ? { bx: l.bx, bz: l.bz, slot: l.slot, x: r3(l.x), z: r3(l.z) } : null;
};

/** The one-line state of a tracked city. */
function summary(entry) {
  const { world } = entry, model = world.model;
  return {
    id: entry.id,
    repo: model?.name ?? null,
    game: gameId(world),
    seed: typeof world.game === "object" ? world.game?.seed ?? null : null,
    replica: typeof world.revision === "number",
    live: !!(world.live || entry.live?.()),
    ...clockInfo(entry),
    time: r3(world.time),
    frame: world.frame,
    version: world.version ?? world.revision ?? null,
    active: !!entry.active?.(),
    paused: !!entry.paused?.(),
    selected: entry.selected?.() ?? null,
    editing: entry.editing?.() ?? null,
    entities: model?.entities.length ?? 0,
    npcs: world.npcs.length,
    errors: world.errors.length,
    vitals: model ? summarize(model) : null,
    ...(entry.camera && { camera: entry.camera() }),
  };
}

const npcRow = n => ({
  id: n.id, script: n.script ?? null, avatar: n.person?.avatar ?? n.avatar ?? null, label: n.person?.label ?? n.label ?? null,
  x: r3(n.x), z: r3(n.z), lot: n.lot ?? null, seated: n.seated ?? null, target: n.target ?? null, walking: !!n.walking,
  speech: n.speech?.text ?? null, error: n.error ?? null,
});
const entityRow = (e, plan) => ({ id: e.id, kind: e.kind, ref: e.ref || null, label: e.label, state: e.state ?? null, lot: lotOf(plan, e.id) });

function entityDetail(world, e) {
  const model = world.model, out = {};
  for (const [k, v] of Object.entries(e)) out[k] = plain(v);
  out.lot = lotOf(world.plan, e.id);
  out.npcs = world.npcs.filter(n => n.lot === e.id || n.target === e.id || n.seated === e.id).map(n => n.id);
  out.flows = model.flows.filter(f => f.from === e.id || f.to === e.id).map(f => ({ from: f.from, to: f.to, label: f.label, active: f.active }));
  if (e.kind === "feature") out.floors = model.entities.filter(p => p.kind === "pull" && p.feature === e.id).map(p => entityRow(p, world.plan));
  if (e.kind === "agent" && typeof world.workflowStatus === "function") out.workflowStatus = plain(world.workflowStatus(e.id));
  if (e.kind === "run" && typeof world.runStatus === "function") out.runStatus = plain(world.runStatus(e.id));
  return out;
}

function cityOf(id) {
  if (id == null || id === "") {
    if (cities.size === 1) return [...cities.values()][0];
    if (!cities.size) bad("no city is live on this page; mount a city first");
    bad(`${cities.size} cities are live; name one of ${[...cities.keys()].join(", ")}`);
  }
  const entry = cities.get(String(id)) || cities.get(String(id).replace(/^#/, ""));
  return entry || bad(`unknown city ${id}; live cities: ${[...cities.keys()].join(", ") || "none"}`);
}

// Separate from query(): WebMCP's read-only tools must never drive the clock.
function advanceTime(id, delta) {
  const entry = cityOf(id);
  if (entry.wallTime?.() == null) bad("time travel requires ?diagnose&cityTime or ?debug&cityTime on a local simulation without a room, live source, external world or playlist");
  const keys = delta && typeof delta === "object" ? Object.keys(delta) : [];
  const [unit] = keys;
  if (keys.length !== 1 || !["wall", "game"].includes(unit)) bad("pass exactly one of { wall: seconds } or { game: seconds }");
  const seconds = delta[unit];
  if (!Number.isFinite(seconds) || seconds < 0 || seconds > 3600) bad("seconds must be finite and between 0 and 3600");
  entry.advanceTime(unit, seconds);
  return summary(entry);
}

/**
 * Read-only game queries. query(city, { what, ref, kind, state, script, type, match, limit }): what is one of QUERIES;
 * ref names an NPC or building (an id or GitHub reference); kind, state, script, type and match (case-insensitive
 * text) filter lists; limit caps them (default 50). city is an id, or omitted when one city is live.
 * @param {string | {what?: string, limit?: number, state?: string, kind?: string, script?: string, type?: string, match?: string, ref?: string}} [q]
 */
function query(id, q = {}) {
  if (typeof q === "string") q = { what: q };
  if (!q || typeof q !== "object" || Array.isArray(q)) bad("pass a query object such as { what: \"npcs\" }");
  const what = q.what ?? "state";
  if (!QUERIES.includes(what)) bad(`what must be one of ${QUERIES.join(", ")}`);
  if (what === "npcs" && q.state != null && !Object.hasOwn(NPC_STATES, q.state)) bad(`npcs state must be one of ${Object.keys(NPC_STATES).join(", ")}`);
  const entry = cityOf(id), { world } = entry, model = world.model, limit = limitOf(q.limit);
  const page = list => ({ total: list.length, ...(list.length > limit && { more: list.length - limit }), items: list.slice(0, limit) });
  switch (what) {
    case "screenshot": {
      const dataUrl = entry.snapshot?.();
      if (!dataUrl?.startsWith("data:image/png;base64,")) bad(`screenshot unavailable for city ${entry.id}`);
      return { city: entry.id, time: r3(world.time), frame: world.frame, ...clockInfo(entry), dataUrl };
    }
    case "state":
      return { ...summary(entry), flows: model?.flows.length ?? 0, recentEvents: entry.events.length, economy: plain(world.economy?.() ?? null) };
    case "npcs":
      return { city: entry.id, time: r3(world.time), ...page(world.npcs.map(npcRow).filter(n =>
        (!q.script || n.script === q.script) && (!q.state || NPC_STATES[q.state]?.(n)) && matches(q.match, n.id, n.script, n.label, n.speech, n.lot))) };
    case "npc": {
      if (q.ref == null) bad("npc needs ref: a person id");
      const n = world.npc(q.ref) ?? world.npc(world.resolve?.(q.ref)?.id);
      if (!n) bad(`no NPC ${q.ref}; people: ${world.npcs.map(x => x.id).slice(0, 20).join(", ") || "none"}`);
      return { city: entry.id, time: r3(world.time), ...npcRow(n), visits: plain(n.person?.visits ?? []), memory: plain(n.memory ?? null) };
    }
    case "entities":
      return { city: entry.id, ...page(model.entities.filter(e => (!q.kind || e.kind === q.kind) && (!q.state || e.state === q.state)
        && matches(q.match, e.id, e.ref, e.label)).map(e => entityRow(e, world.plan))) };
    case "entity": {
      if (q.ref == null) bad("entity needs ref: an id or GitHub reference such as #12");
      const e = world.resolve?.(q.ref);
      if (!e) bad(`no building or person ${q.ref}`);
      return { city: entry.id, ...entityDetail(world, e) };
    }
    case "events":
      return { city: entry.id, time: r3(world.time), ...page(entry.events.filter(({ event }) => (!q.type || event.type === q.type || (q.type.endsWith(":") && event.type.startsWith(q.type)))
        && matches(q.match, event.type, event.id, event.lot, event.message, event.text)).slice().reverse().map(({ t, frame, event }) => ({ t, frame, ...plain(event) }))) };
    case "errors":
      return { city: entry.id, ...page(world.errors.map(plain).filter(e => matches(q.match, e.id, e.script, e.message, e.event))) };
    case "economy":
      return { city: entry.id, economy: plain(world.economy?.() ?? null) };
  }
}

/** @param {{ within?: Node }} [options] */
function diagnostics({ within } = {}) {
  const list = [...cities.values()].filter(c => !within || within.contains(c.el));
  return { version: 1, cities: list.map(summary), queries: QUERIES };
}

// Diagnostic pages only. Tools can inspect the simulation but cannot drive the clock.
const context = globalThis.document?.modelContext;
if (typeof context?.registerTool === "function" && new URLSearchParams(globalThis.location?.search).has("diagnose")) {
  const annotations = { readOnlyHint: true, untrustedContentHint: true };
  const string = { type: "string" };
  const tools = [
    {
      name: "repotown_city_state", description: "List mounted RepoTown games, clocks, counts, selections and vital signs.",
      inputSchema: { type: "object", properties: {} }, annotations,
      execute: async () => diagnostics(),
    },
    {
      name: "repotown_city_query", description: "Inspect a RepoTown simulation, its entities, NPCs, events, errors, economy or map screenshot.",
      inputSchema: { type: "object", required: ["what"], properties: {
        what: { type: "string", enum: QUERIES },
        city: { type: "string", description: "Viewer id; optional if there is only one viewer." },
        ref: { type: "string", description: "Entity or NPC id, or a GitHub reference such as #12." },
        kind: string, state: string, script: string, type: string, match: string,
        limit: { type: "integer", minimum: 1, maximum: MAX_LIMIT },
      } }, annotations,
      execute: async ({ city, ...input }) => query(city, input),
    },
  ];
  const registration = Promise.all(tools.map(async tool => context.registerTool(tool)))
    .catch(error => console.error("RepoTown diagnostic tools unavailable:", error));
  context.waitForToolsUntil?.(registration);
}

module.exports = { track, untrack, query, diagnostics, advanceTime, QUERIES };
