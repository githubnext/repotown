// Debugging: a registry of the live city viewers on the page, with a recent-event log each, and read-only queries
// over their game state (world, NPCs, buildings, events, errors, economy). RepoTown.diagnostics() and
// RepoTown.query() return plain JSON data (await asynchronous queries such as gitLog). Queries are
// data only: they read state, never change it, and never run code from their input.
import { summarize } from "./model.js";
import campaign from "./levels.contributes.json" with { type: "json" };

const MAX_EVENTS = 200, MAX_LIMIT = 500, DEFAULT_LIMIT = 50, MAX_DEPTH = 4, MAX_TEXT = 200;
const QUERIES = Object.freeze(["state", "npcs", "npc", "entities", "entity", "events", "errors", "economy", "production", "repairs", "recovery", "specifications", "git", "gitLog", "ui", "navigation", "actions", "chat", "screenshot", "tile",
  "levels", "level", "dashboards", "dashboard", "dashboardPanel", "dashboardSnapshot", "dashboardMetrics", "dashboardHistory", "dashboardPerformance", "policyReport", "mosaic", "cardGames", "quality"]);
const NPC_STATES = Object.freeze({ walking: n => n.walking, seated: n => !!n.seated, idle: n => !n.walking && !n.error, error: n => !!n.error });
const cities = new Map();
const registrations = new WeakMap();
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
  const base = String(source.id || `city-${++serial}`);
  let id = base;
  while (cities.has(id)) id = `${base}#${++serial}`;
  const events = [];
  const world = source.world;
  const off = world.on("*", event => {
    events.push({ t: r3(world.time), frame: world.frame, event });
    if (events.length > MAX_EVENTS) events.shift();
  });
  const entry = { ...source, id, events, off };
  cities.set(id, entry);
  if (source.webMcp) entry.unregister = expose(entry);
  return id;
}
export function trackClover(viewer, snapshot) {
  const entry = cities.get(viewer.debugId);
  if (entry?.el === viewer.el && entry.world === viewer.world) entry.clover = snapshot;
}
export function trackWorkshop(viewer, snapshot) {
  const entry = cities.get(viewer.debugId);
  if (entry?.el !== viewer.el || entry.world !== viewer.world) bad("Unknown workshop viewer");
  entry.workshop = snapshot;
  return entry.navigate;
}
function untrack(id) {
  const entry = cities.get(id);
  if (!entry) return;
  entry.off?.();
  cities.delete(id);
  entry.unregister?.();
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
  const { world } = entry, model = entry.viewer?.model ?? world.model;
  return {
    id: entry.id,
    repo: model?.name ?? null,
    game: gameId(world),
    seed: typeof world.game === "object" ? world.game?.seed ?? null : null,
    replica: typeof world.revision === "number",
    live: !!(world.live || entry.live?.()),
    ...(world.replay && { replay: true }),
    ...clockInfo(entry),
    time: r3(world.time),
    frame: world.frame,
    version: world.version ?? world.revision ?? null,
    active: !!entry.active?.(),
    selected: entry.selected?.() ?? null,
    ...(entry.director && { zen: entry.director.state().shot }),
    ...entry.navigation?.(),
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

function entityDetail(world, e, plan) {
  const model = world.model, out = {};
  for (const [k, v] of Object.entries(e)) out[k] = plain(v);
  out.lot = lotOf(plan, e.id);
  out.npcs = world.npcs.filter(n => n.lot === e.id || n.target === e.id || n.seated === e.id).map(n => n.id);
  out.flows = model.flows.filter(f => f.from === e.id || f.to === e.id).map(f => ({ from: f.from, to: f.to, label: f.label, active: f.active }));
  if (e.kind === "feature") out.floors = model.entities.filter(p => p.kind === "pull" && p.feature === e.id).map(p => entityRow(p, plan));
  if (e.kind === "agent" && typeof world.workflowStatus === "function") out.workflowStatus = plain(world.workflowStatus(e.id));
  if (e.kind === "run" && typeof world.runStatus === "function") out.runStatus = plain(world.runStatus(e.id));
  const work = world.playbooks?.inspect(e.id);
  if (work) out.playbook = plain(work);
  return out;
}

function cityOf(id, registry = cities) {
  if (id == null || id === "") {
    if (registry.size === 1) return [...registry.values()][0];
    if (!registry.size) bad("no city is live on this page; mount a city first");
    bad(`${registry.size} cities are live; name one of ${[...registry.keys()].join(", ")}`);
  }
  const entry = registry.get(String(id)) || registry.get(String(id).replace(/^#/, ""));
  return entry || bad(`unknown city ${id}; live cities: ${[...registry.keys()].join(", ") || "none"}`);
}

function fitEntities(id, refs) {
  return cityOf(id).fitEntities(refs);
}

// Separate from query(): WebMCP's read-only tools must never drive the clock.
function advanceTime(id, delta) {
  const entry = cityOf(id);
  if (entry.wallTime?.() == null) bad("time travel requires ?cityTime on a local simulation without a room, live source, external world, picker or playlist");
  const keys = delta && typeof delta === "object" ? Object.keys(delta) : [];
  const [unit] = keys;
  if (keys.length !== 1 || !["wall", "game"].includes(unit)) bad("pass exactly one of { wall: seconds } or { game: seconds }");
  const seconds = delta[unit];
  if (!Number.isFinite(seconds) || seconds < 0 || seconds > 3600) bad("seconds must be finite and between 0 and 3600");
  entry.advanceTime(seconds, unit);
  return summary(entry);
}

/**
 * Read-only game queries. query(city, { what, ref, kind, state, script, type, match, limit, customOnly, offset }): what is one of QUERIES;
 * ref names an NPC or building (an id or GitHub reference); kind, state, script, type and match (case-insensitive
 * text) filter lists; limit caps them (default 50). city is an id, or omitted when one city is live.
 * @param {string | {what?: string, limit?: number, customOnly?: boolean, hidden?: boolean, offset?: number, after?: number, state?: string, kind?: string, script?: string, type?: string, match?: string, ref?: string, panel?: string, action?: string, tile?: object, compare?: boolean}} [q]
 */
function query(id, q = {}) {
  return read(cityOf(id), q);
}

function read(entry, q) {
  if (typeof q === "string") q = { what: q };
  if (!q || typeof q !== "object" || Array.isArray(q)) bad("pass a query object such as { what: \"npcs\" }");
  const what = q.what ?? "state";
  if (!QUERIES.includes(what)) bad(`what must be one of ${QUERIES.join(", ")}`);
  if (what === "npcs" && q.state != null && !Object.hasOwn(NPC_STATES, q.state)) bad(`npcs state must be one of ${Object.keys(NPC_STATES).join(", ")}`);
  const { world, viewer } = entry, model = viewer?.model ?? world.model, plan = viewer?.layout ?? world.plan, limit = limitOf(q.limit);
  const { customOnly = false, offset = 0 } = q;
  if (what !== "ui" && q.customOnly !== undefined) bad("customOnly requires ui");
  if (q.hidden !== undefined && (!["repairs", "specifications"].includes(what) || typeof q.hidden !== "boolean")) bad("hidden requires a repairs or specifications query and a boolean");
  if (what !== "tile" && q.tile !== undefined) bad("tile requires a tile query");
  if (q.compare !== undefined && (what !== "tile" || typeof q.compare !== "boolean")) bad("compare requires a tile query and a boolean");
  if (q.action !== undefined && (what !== "ui" || typeof q.action !== "string" || !q.action)) bad("action requires ui and an extension:action ID");
  if (q.offset !== undefined && !["ui", "actions", "chat", "navigation", "levels", "entities", "npcs", "repairs", "recovery", "specifications", "git", "gitLog", "events", "errors", "dashboardSnapshot", "mosaic"].includes(what)) bad("offset requires a list query");
  if (typeof customOnly !== "boolean") bad("customOnly must be a boolean");
  if (!Number.isSafeInteger(offset) || offset < 0) bad("offset must be a non-negative safe integer");
  if (q.after !== undefined && (what !== "navigation" || !Number.isSafeInteger(q.after) || q.after < 0)) bad("after requires navigation and a non-negative safe integer");
  if (q.panel !== undefined && (what !== "dashboardPanel" || typeof q.panel !== "string" || !q.panel)) bad("panel requires dashboardPanel and a panel identifier");
  const end = offset + limit;
  const page = list => ({ total: list.length, ...(list.length > end && { more: list.length - end }), items: list.slice(offset, end) });
  switch (what) {
    case "levels":
    case "level": {
      const { attempt = null, progress = [], catalog = campaign } = entry.campaign?.() ?? {};
      const rows = catalog.contributes.map(({ id, level }, index) => ({
        id, number: index + 1, goal: level.goal, requires: level.requires ?? [], metric: level.metric,
        progress: progress.find(row => row.id === id) ?? null,
      }));
      if (what === "levels") return structuredClone({ city: entry.id, attempt,
        ...page(rows.filter(row => matches(q.match, row.id, row.goal))) });
      const ref = q.ref ?? attempt?.id;
      if (!ref) bad("level needs ref when no lesson is active");
      const row = rows.find(item => item.id === ref);
      if (!row) bad(`unknown level ${ref}`);
      const { level } = catalog.contributes[row.number - 1];
      const refs = level.townbyte;
      const sources = refs && { base: catalog.sources[refs.base].join("\n"), head: catalog.sources[refs.head].join("\n") };
      return structuredClone({ city: entry.id, ...row, level, sources, attempt: attempt?.id === ref ? attempt : null });
    }
    case "policyReport":
    case "dashboards":
    case "dashboard":
    case "dashboardPanel":
    case "dashboardSnapshot":
    case "dashboardMetrics":
    case "dashboardHistory":
    case "dashboardPerformance": {
      if (!entry.analytics) bad(`Dashboard analytics unavailable for city ${entry.id}`);
      if (["dashboard", "dashboardPanel", "dashboardSnapshot", "dashboardHistory"].includes(what) &&
          (typeof q.ref !== "string" || !q.ref)) bad(`${what} needs ref`);
      if (what === "dashboardPanel" && !q.panel) bad("dashboardPanel needs panel");
      const message = {
        policyReport: { op: "policyReport", ref: q.ref },
        dashboards: { op: "listDashboards" },
        dashboard: { op: "getDashboard", dashboard: q.ref },
        dashboardPanel: { op: "getPanel", dashboard: q.ref, panel: q.panel },
        dashboardSnapshot: { op: "dashboardSnapshot", dashboard: q.ref, ...(q.offset !== undefined && { offset, limit }) },
        dashboardMetrics: { op: "listMetrics" },
        dashboardHistory: { op: "history", metric: q.ref, limit: Math.min(limit, 256) },
        dashboardPerformance: { op: "diagnostics" },
      }[what];
      return entry.analytics(message).then(result => ({ city: entry.id, ...result }));
    }
    case "chat": {
      const chat = entry.clover?.();
      const items = chat?.items.filter(row => matches(q.match, row.who, row.text)) ?? [];
      return { city: entry.id, available: !!chat, open: !!chat?.open, busy: !!chat?.busy,
        proposal: chat?.proposal ?? null, ...page(items.reverse()) };
    }
    case "actions":
      if (!entry.guideActions) bad(`Actions unavailable for city ${entry.id}`);
      return { city: entry.id, ...page(entry.guideActions().filter(a => matches(q.match, a.id, a.label, a.keywords))) };
    case "navigation": {
      if (!entry.navigation) bad(`Navigation unavailable for city ${entry.id}`);
      const steps = entry.history.filter(row => row.seq > (q.after ?? 0) && (!q.type || row.type === q.type) && matches(q.match, row.type, row.id));
      return { city: entry.id, time: r3(world.time), frame: world.frame, selected: entry.selected(), editing: entry.editing(),
        ...entry.navigation(), ...entry.interaction(offset, limit), oldest: entry.history[0]?.seq ?? null,
        ...(entry.workshop && { workshop: entry.workshop() }),
        ...page(steps.reverse().map(row => ({ ...row }))) };
    }
    case "mosaic": {
      const edit = entry.mosaic?.();
      return { city: entry.id, active: !!edit, graphics: edit?.graphics ?? [],
        timeline: structuredClone(page(edit?.timeline ?? [])) };
    }
    case "cardGames": return { city: entry.id, ...entry.cardGames() };
    case "ui": {
      if (!entry.ui) bad(`UI unavailable for city ${entry.id}`);
      const { builtins, extensions, contributions, pickers, diagnostics, minimap } = entry.ui();
      const include = id => !customOnly || (id != null && !builtins.includes(id));
      const item = q.ref == null ? model.byId.get(entry.selected()) : world.resolve?.(q.ref);
      if (!item && q.ref != null) bad(`no building or person ${q.ref}`);
      if (!item && q.action !== undefined) bad("action needs a selected item or ref");
      const resolved = item && entry.uiResolution(item, q.action);
      if (item && !resolved) bad("unavailable session action; omit action to list eligible IDs");
      const resolution = resolved ? { ...resolved, actions: page(resolved.actions), overridden: page(resolved.overridden) } : null;
      return { city: entry.id, minimap, resolution,
        extensions: page(extensions.filter(id => include(id) && matches(q.match, id))),
        contributions: page(contributions.filter(c => include(c.extension) && matches(q.match, c.extension, c.id, c.point))),
        pickers: page(pickers.filter(p => include(p.extension) && matches(q.match, p.extension, p.id))),
        // Rejected installs can have invalid IDs or collide with a built-in ID.
        diagnostics: page(diagnostics.filter(d => (d.reason !== "runtime" || include(d.id)) && matches(q.match, d.id, d.contribution, d.reason, d.path))) };
    }
    case "tile": {
      if (!entry.tile) bad(`Tile preview unavailable for city ${entry.id}`);
      return { city: entry.id, ...entry.tile(q) };
    }
    case "screenshot": {
      const dataUrl = entry.snapshot?.();
      if (!dataUrl?.startsWith("data:image/png;base64,")) bad(`screenshot unavailable for city ${entry.id}`);
      return { city: entry.id, time: r3(world.time), frame: world.frame, ...clockInfo(entry), dataUrl };
    }
    case "state": {
      const board = world.playbooks?.snapshot(), production = world.production;
      return { ...summary(entry), flows: model?.flows.length ?? 0, recentEvents: entry.events.length, economy: plain(world.economy?.() ?? null),
        weather: world.weather ?? null,
        ...(production && { production: plain({ health: production.health, weather: production.weather, version: production.version.id,
          owner: production.owner, incident: production.incident, budget: production.budget, freeze: production.freeze }) }),
        ...(board && { playbooks: plain({ ...board, trace: board.trace.slice(-10) }) }) };
    }
    case "npcs":
      return { city: entry.id, time: r3(world.time), ...page(world.npcs.map(npcRow).filter(n =>
        (!q.script || n.script === q.script) && (!q.state || NPC_STATES[q.state]?.(n)) && matches(q.match, n.id, n.script, n.label, n.speech, n.lot))) };
    case "npc": {
      if (q.ref == null) bad("npc needs ref: a person id");
      const n = world.npc(q.ref) ?? world.npc(world.resolve?.(q.ref)?.id);
      if (!n) bad(`no NPC ${q.ref}; people: ${world.npcs.map(x => x.id).slice(0, 20).join(", ") || "none"}`);
      const work = world.playbooks?.status(n.id);
      return { city: entry.id, time: r3(world.time), ...npcRow(n), visits: plain(n.person?.visits ?? []), memory: plain(n.memory ?? null),
        ...(work && { playbook: plain(work) }) };
    }
    case "entities":
      return { city: entry.id, ...page(model.entities.filter(e => (!q.kind || e.kind === q.kind) && (!q.state || e.state === q.state)
        && matches(q.match, e.id, e.ref, e.label)).map(e => entityRow(e, plan))) };
    case "entity": {
      if (q.ref == null) bad("entity needs ref: an id or GitHub reference such as #12");
      const e = viewer?.model.byId.get(String(q.ref)) ?? world.resolve?.(q.ref);
      if (!e) bad(`no building or person ${q.ref}`);
      return { city: entry.id, ...entityDetail(world, e, plan) };
    }
    case "events":
      return { city: entry.id, time: r3(world.time), ...page(entry.events.filter(({ event }) => (!q.type || event.type === q.type || (q.type.endsWith(":") && event.type.startsWith(q.type)))
        && matches(q.match, event.type, event.id, event.lot, event.message, event.text)).slice().reverse().map(({ t, frame, event }) => ({ t, frame, ...plain(event) }))) };
    case "errors":
      return { city: entry.id, ...page(world.errors.map(error => plain(error)).filter(e => matches(q.match, e.id, e.script, e.message, e.event))) };
    case "economy":
      return { city: entry.id, economy: plain(world.economy?.() ?? null) };
    case "production":
      return { city: entry.id, production: structuredClone(world.production ?? null) };
    case "quality": {
      const pb = world.playbooks;
      const kind = q.kind ?? "summary";
      if (kind !== "summary" && !q.ref) bad("quality detail requires ref");
      if (kind === "evidence" && !q.match) bad("quality evidence requires match (exact evidence ID)");
      const read = {
        summary: () => pb?.qualitySummary?.(false),
        defect: () => pb?.inspectDefect?.(q.ref, false),
        incident: () => pb?.inspectTestingIncident?.(q.ref),
        evidence: () => pb?.inspectTestingEvidence?.(q.ref, q.match),
        check: () => pb?.inspectTestingCheck?.(q.ref, false),
        trust: () => pb?.inspectQualityBeliefs?.(q.ref),
      };
      if (!Object.hasOwn(read, kind)) bad("Unknown quality inspection kind");
      return { city: entry.id, kind, quality: structuredClone(read[kind]() ?? null) };
    }
    case "recovery": {
      const recovery = world.playbooks?.snapshot()?.recovery;
      const rows = recovery?.episodes ?? [];
      return { city: entry.id, metrics: recovery?.metrics ?? null, remaining: recovery?.remaining ?? null,
        ...page(rows.filter(e => (q.ref == null || e.id === q.ref || e.correlationId === q.ref) &&
          (!q.state || e.action === q.state) && matches(q.match, e.id, e.correlationId, e.failureClass, e.target))) };
    }
    case "git": {
      const id = q.ref == null ? null : world.resolve?.(q.ref)?.id ?? q.ref;
      return { city: entry.id, ...page((world.playbooks?.git() ?? []).filter(row =>
        (id == null || row.target === id || row.branch === id) && matches(q.match, row.branch, row.head, row.target))) };
    }
    case "gitLog":
      if (!world.gitRepository) bad("gitLog requires a local world, not a client replica");
      return world.gitRepository(q.kind).then(async repo => {
        const rows = await repo.log(q.ref ?? "HEAD");
        return { city: entry.id, ref: q.ref ?? repo.branch, head: rows[0].oid,
          ...page(rows.filter(row => matches(q.match, row.id, row.oid, row.by, row.message))) };
      });
    case "repairs":
    case "specifications": {
      const hidden = q.hidden === true;
      const id = q.ref == null ? null : world.resolve?.(q.ref)?.id ?? q.ref;
      const rows = (what === "repairs" ? world.playbooks?.repairs(hidden) : world.playbooks?.specifications(hidden)) ?? [];
      const result = page(rows.filter(row => (id == null || row.id === id) && (!q.state || row.state === q.state) &&
        matches(q.match, row.id, model.byId.get(row.id)?.label)));
      return { city: entry.id, time: r3(world.time), hidden, ...structuredClone(result) };
    }
  }
}

/** @param {{ within?: Pick<Node, "contains"> }} [options] */
function diagnostics({ within } = {}) {
  return describe([...cities.values()].filter(c => !within || within.contains(c.el)));
}

function describe(entries) {
  return { version: 1, cities: Array.from(entries, summary), queries: QUERIES };
}

// Share tools per document, without exposing other viewers in the host page.
function expose(entry) {
  const context = entry.el.ownerDocument.modelContext;
  if (typeof context?.registerTool !== "function") return;
  let registration = registrations.get(context);
  if (!registration) {
    registration = { viewers: new Map(), controller: new AbortController() };
    registrations.set(context, registration);
  }
  const { viewers, controller } = registration;
  viewers.set(entry.id, entry);
  if (viewers.size === 1) {
    registerTools(context, viewers, controller.signal)
      .catch(error => console.warn("RepoTown: WebMCP discovery unavailable", error));
  }
  return () => {
    viewers.delete(entry.id);
    if (viewers.size) return;
    registrations.delete(context);
    controller.abort();
  };
}

// Browsers can pass arguments through without validating the advertised schema.
function checkInput(input, { properties, required }) {
  if (!input || typeof input !== "object" || Array.isArray(input)) bad("expected an input object");
  for (const key of required) if (!Object.hasOwn(input, key)) bad(`missing ${key}`);
  for (const [key, value] of Object.entries(input)) {
    if (!Object.hasOwn(properties, key)) bad(`unknown argument ${key}`);
    const { type, minimum, maximum } = properties[key];
    if (type === "integer") {
      if (!Number.isInteger(value) || value < minimum || value > maximum) bad(`${key} must be an integer from ${minimum} to ${maximum}`);
    } else if (type === "array") {
      if (!Array.isArray(value)) bad(`${key} must be an array`);
    } else if (typeof value !== type) bad(`${key} must be a ${type}`);
  }
}

/**
 * @param {NonNullable<Document["modelContext"]>} context
 * @param {AbortSignal} signal
 */
async function registerTools(context, viewers, signal) {
  const ready = Promise.all(diagnosticTools(viewers).map(async tool => {
    try {
      await context.registerTool({
        ...tool,
        execute(input, request) {
          signal.throwIfAborted();
          return tool.execute(input, request);
        },
      }, { signal });
    } catch (error) {
      if (!signal.aborted) console.warn(`RepoTown: could not register WebMCP tool "${tool.name}"`, error);
    }
  }));
  context.waitForToolsUntil?.(ready);
}

export function diagnosticTools(viewers = cities) {
  const cityId = { type: "string", description: "Viewer id from repotown_city_state. Omit when only one game is listed." };
  const schema = (properties = {}, required = []) => ({ type: "object", properties, required, additionalProperties: false });
  const tools = [
    {
      name: "repotown_city_state",
      description: "List mounted RepoTown games, viewer ids, clocks, NPC, building and error counts, selections, vital signs and available queries.",
      inputSchema: schema(),
      run: () => describe(viewers.values()),
    },
    {
      name: "repotown_city_query",
      description: "Inspect a running RepoTown game without advancing it. Render a city.tiles JSON view as a PNG image with what=tile. Read state, levels (campaign progress), level (design, TownByte sources and active attempt), navigation (current selection, panels and recent player steps), actions (searchable viewer.guide IDs), chat (Clover status and messages, newest first), NPCs, buildings, repairs (simulated PR effort and outcomes), recent events (newest first), script errors, economy, production (telemetry, incidents and on-call duty), ui (extensions, visibility, picker counts, map and diagnostics) or a screenshot (map and labels as a PNG dataUrl).",
      inputSchema: schema({
        what: { type: "string", enum: QUERIES },
        city: cityId,
        tile: { type: "object", description: "For what=tile: a city.tiles view with kind and draws (TRIANGLES or LINES, vertices as interleaved XYZ, normal XYZ, RGBA, glow, optional indices). Returns a 512x512 PNG image without installation. Omit to sample by kind or building ref." },
        compare: { type: "boolean", description: "With a tile draft, return two PNG images at the same scale: current first, proposed second." },
        ref: { type: "string", description: "Required for npc (person id) and entity (id or GitHub reference such as #12). For level, use a level ID or omit for the active lesson. For ui, resolve session prompts and tooltip fields for this item instead of the selection." },
        action: { type: "string", description: "UI only: extension:action ID from resolution.actions.items. Omit for the generic draft. resolution.winner is null for the built-in prompt. No draft is opened." },
        panel: { type: "string", description: "Panel ID for dashboardPanel." },
        kind: { type: "string", description: "Entity kind, e.g. issue, pull, agent, run, feature or queue. For gitLog: simulation or source; ref selects a branch, revision or commit OID. For quality: summary, defect, incident, check, trust or evidence; supply ref and for evidence the exact receipt ID in match. Confirmed observations only." },
        state: { type: "string", description: "Entity state such as open or merged; for npcs: walking, seated, idle or error." },
        script: { type: "string", description: "NPC script name for npcs." },
        type: { type: "string", description: "Navigation step type or event type such as npc:arrived. Events also accept a prefix ending in a colon, e.g. npc:." },
        match: { type: "string", description: "Case-insensitive substring of a list item's id, label or message." },
        customOnly: { type: "boolean", description: "UI only: exclude built-in extensions, contributions, pickers and runtime diagnostics." },
        hidden: { type: "boolean", description: "Explicit study diagnostics: include hidden repair defects, or aggregate specification truth metrics. Off by default." },
        offset: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER, description: "Skip this many matches in each list (default 0)." },
        after: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER, description: "Navigation only: return steps newer than this viewer's previous navigationStep." },
        limit: { type: "integer", minimum: 1, maximum: MAX_LIMIT, description: `Maximum listed items (default ${DEFAULT_LIMIT}).` },
      }, ["what"]),
      run: async ({ city = null, ...input }) => {
        const result = await read(cityOf(city, viewers), input);
        if (input.what !== "tile") return result;
        const { dataUrl, currentDataUrl, ...metadata } = result;
        const image = url => ({ type: "image", mimeType: "image/png", data: url.slice("data:image/png;base64,".length) });
        return { structuredContent: metadata, content: [
          { type: "text", text: JSON.stringify(metadata) },
          ...(currentDataUrl ? [image(currentDataUrl)] : []), image(dataUrl),
        ] };
      },
    },
    {
      name: "repotown_city_fit",
      description: "Pan and zoom this viewer immediately to frame buildings and people together. Then query screenshot. Does not select items or advance time.",
      inputSchema: schema({
        city: cityId,
        refs: { type: "array", items: { type: "string", minLength: 1 }, minItems: 1, maxItems: MAX_LIMIT,
          description: "Entity IDs or GitHub references such as #12." },
      }, ["refs"]),
      run: input => cityOf(input.city, viewers).fitEntities(input.refs),
    },
    {
      name: "repotown_city_inspect",
      description: "In a simulated town, open a pull request inspector or its closing issue with Back to PR. Does not change selection, edit or merge.",
      inputSchema: schema({
        city: cityId,
        ref: { type: "string", description: "Pull request ID or reference such as #2." },
        relatedIssue: { type: "boolean", description: "Show the local issue this pull request closes instead." },
      }, ["ref"]),
      run: input => {
        const entry = cityOf(input.city, viewers);
        if (entry.live?.() || entry.world.live || entry.world.replay) bad("Inspection is only available in simulated towns");
        const result = entry.inspectPull(input.ref, input.relatedIssue);
        if (!result) bad("Unknown pull request or unavailable related issue");
        return { city: entry.id, ...result };
      },
    },
  ];
  return tools.map(({ run, ...tool }) => ({
    ...tool, annotations: { readOnlyHint: ["repotown_city_state", "repotown_city_query"].includes(tool.name), untrustedContentHint: true },
    async execute(input = {}, request) {
      request?.signal?.throwIfAborted();
      checkInput(input, tool.inputSchema);
      return run(input);
    },
  }));
}

export { track, untrack, query, diagnostics, advanceTime, fitEntities, QUERIES };
