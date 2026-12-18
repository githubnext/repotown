// The browser side of the city's "for real" mode (see city.md, For real mode, and src/server/real.mjs). serve.mjs
// --city-read or --city-write prints a preview URL with #city=<token>; this reads the token once when the module loads
// and keeps it in sessionStorage, removing it from the address bar. live() then
// polls the serve process for the repository's real state and sends write actions to it; the serve process runs gh.
// Writes are single player: while a room runs in this window (RepoTownRoom), the client reports read mode and act()
// refuses before anything is sent. The separate task() endpoint requires --room --city-tasks and a presenter token.
// ?debug=repotown:city:real logs polls, writes and refusals (never the token).
import { roomActive } from "./net/room.js";
import { applyOps, dataOf, overlay, splitRows } from "./net/store.js";
import { issueTimeline } from "./issues.js";
import { freeze } from "./playbooks/manifest.js";

const PREFIX = "/.repotown/city/api/";
const TOKEN = /^[A-Za-z0-9_-]{16,128}$/;
const KEY = "repotown.city.real", OK = "repotown.city.real.ok";
const ACTIONS = ["repo.star", "issue.create", "issue.edit", "issue.comment", "workflow.dispatch", "workflow.edit", "workflow.create", "pull.merge"];
const root = globalThis;
// Logging is optional for pages that load the engine without debug.js.
let logger = null;
const log = (...args) => {
  if (!logger) { const make = root.RepoTownDebug; if (typeof make !== "function") return; logger = make("repotown:city:real"); }
  logger(...args);
};
/** Throws when a condition every write relies on does not hold; the write is never sent. */
function invariant(condition, message) {
  if (condition) return;
  const error = new Error(`invariant failed: ${message}`);
  log("%s", error.message);
  root.console?.error?.(`city: ${error.message}`);
  throw error;
}
const ROOM_REFUSAL = "Write is not allowed in room mode: the for-real city is single player.";

const storage = () => { try { return root.sessionStorage || null; } catch { return null; } };
/**
 * Reads #city=<token> from the address, stores it for this tab and removes it from the address bar and history.
 * @param {Pick<Location, "hash" | "pathname" | "search">} [loc]
 * @param {Pick<History, "replaceState"> & {state?: unknown}} [hist]
 * @param {Pick<Storage, "getItem" | "setItem">} [store]
 */
function readToken(loc = root.location, hist = root.history, store = storage()) {
  // room.js consumes and removes #room even when City is lazy-loaded. Never
  // duplicate the presenter credential in a second fragment or storage key.
  const tasks = /** @type {HTMLMetaElement} */ (root.document?.querySelector?.('meta[name="repotown-city-tasks"]'));
  if (tasks?.content === "presenter") {
    try { return store?.getItem("repotown.room.host") || null; } catch { return null; }
  }
  if (loc?.hash) {
    const parts = loc.hash.slice(1).split("&"), i = parts.findIndex(p => p.startsWith("city="));
    if (i >= 0) {
      log("found a #city= token in the address; removing it");
      let value = "";
      try { value = decodeURIComponent(parts[i].slice(5)); } catch {}
      parts.splice(i, 1);
      try { if (TOKEN.test(value)) store?.setItem(KEY, value); else log("ignored a malformed city token"); } catch { log("sessionStorage refused the city token"); }
      const rest = parts.filter(Boolean).join("&");
      hist?.replaceState?.(hist.state, "", loc.pathname + loc.search + (rest ? `#${rest}` : ""));
    }
  }
  try { const saved = store?.getItem(KEY); return saved && TOKEN.test(saved) ? saved : null; } catch { return null; }
}
let token = root.document && root.location ? readToken() : null;

/**
 * Connects to the serve process's for-real city. options: { token (default: the page's #city= token), fetch,
 * interval (ms between retries, default 5000), timer (setTimeout and clearTimeout), base (default: this page's origin) }.
 * Returns null without a token. The client: { mode ("read" or "write"), repo, url, data, updated, error, version, rateLimits,
 * ready (a promise of the client once the first state or error arrived), labels, on(fn) (fn(client) on every new state; returns an unsubscribe), start(), stop(),
 * refresh(), polling, setPolling(enabled, interval), episodes(), source(id), issue(id), act(action), confirmed, confirm() }.
 * Polling settings apply to the running preview; interval is in milliseconds. episodes() reads the cached
 * graph of recent gh-aw runs. issue(id) reads a GitHub issue's description
 * and activity. source(id) reads the workflow file behind an agent factory
 * or an Actions run ({ id, kind, path, sha, head, branch, content }) for the crafting tables. act() posts a write action
 * ({ type: repo.star, issue.create, issue.edit, issue.comment, workflow.dispatch, workflow.edit, workflow.create or pull.merge, ... }) and resolves
 * { id, url, changed } once the city shows the result (workflow.edit and workflow.create { path, content }: the id of the pull request it opened); it
 * rejects in read mode and while a room runs (options.room, default: RepoTownRoom says one runs in this window; mode
 * then reads "read"). confirmed says whether the player already accepted, in this tab, that writes change GitHub.
 */
function live(options = {}) {
  const secret = options.token ?? (token ??= root.document && root.location ? readToken() : null);
  if (!secret || !TOKEN.test(secret)) { log("no city token: the city is not live"); return null; }
  const get = options.fetch ?? (typeof root.fetch === "function" ? root.fetch.bind(root) : null);
  if (!get) { log("no fetch: the city is not live"); return null; }
  const inRoom = typeof options.room === "function" ? options.room : () => roomActive(options.room);
  const timer = options.timer ?? root, interval = Math.max(1000, Number(options.interval) || 5000);
  const base = options.base ?? root.location?.origin ?? "";
  const listeners = new Set();
  let state = { mode: "read", repo: "", url: "", version: -1, updated: "", error: "", labels: [], data: null }, handle = 0, running = false, pending = null, accepted = false;
  try { accepted = storage()?.getItem(OK) === "1"; } catch {}

  let calls = 0;
  const call = async (path, init = {}) => {
    const n = ++calls, t0 = Date.now(), method = init.method || "GET";
    log("#%d %s %s", n, method, path);
    let res;
    try {
      res = await get(`${base}${PREFIX}${path}`, { ...init, cache: "no-store", mode: "same-origin", redirect: "error",
        headers: { ...(init.headers || {}), ...(!root.location && method === "POST" ? { Origin: base } : {}), Authorization: `Bearer ${secret}` } });
    } catch (e) { log("#%d %s %s failed in %d ms: %s", n, method, path, Date.now() - t0, e?.message); throw e; }
    let body = null;
    try { body = await res.json(); } catch {}
    log("#%d %s %s: %d in %d ms%s", n, method, path, res.status, Date.now() - t0, res.ok ? "" : ` (${body?.error || "no message"})`);
    if (!res.ok) throw new Error(body?.error || `HTTP ${res.status}`);
    return body;
  };
  const emit = () => { for (const fn of [...listeners]) { try { fn(client); } catch (e) { root.console?.error?.(e); } } };
  const apply = next => {
    if (!next || typeof next !== "object") return;
    if (next.revision < state.revision || next.version < state.version) return;
    if (next.delta) {
      // An action response may have already delivered this document, but not its latest metadata.
      if (next.version !== state.version) {
        if (next.delta.base !== state.version) throw new Error("Live repository version mismatch");
        const rows = splitRows(state.data);
        const { writes } = applyOps(key => ({ value: rows.get(key) }), next.delta.ops);
        next.data = dataOf(overlay(rows, writes));
      }
      delete next.delta;
    }
    const sameGraph = JSON.stringify(next.episodes) === JSON.stringify(state.episodes);
    const changed = !sameGraph || next.version !== state.version || next.error !== state.error || next.updated !== state.updated ||
      JSON.stringify(next.polling) !== JSON.stringify(state.polling) ||
      JSON.stringify(next.rateLimits) !== JSON.stringify(state.rateLimits) ||
      JSON.stringify(next.notifications) !== JSON.stringify(state.notifications);
    if (next.mode !== state.mode) log("server mode %s for %s", next.mode, next.repo);
    if (next.version !== state.version) log("version %d -> %d (updated %s)", state.version, next.version, next.updated);
    if (next.error && next.error !== state.error) log("GitHub error: %s", next.error);
    state = { ...state, ...next, episodes: sameGraph ? state.episodes : freeze(next.episodes),
      notifications: next.notifications, data: next.data ?? state.data };
    if (changed) emit();
  };
  function refresh() {
    return (pending ||= call("state").then(apply, e => { state = { ...state, error: e.message }; emit(); }).then(() => client).finally(() => { pending = null; }));
  }
  let watch;
  async function follow() {
    if (!running || watch) return;
    const controller = watch = new AbortController();
    let delay = 0;
    try {
      if (state.revision == null) {
        await refresh();
        if (state.revision == null) delay = interval;
      } else {
        const next = await call(`state?since=${state.revision}&version=${state.version}`, { signal: controller.signal });
        if (!controller.signal.aborted) apply(next);
      }
    } catch (e) {
      if (controller.signal.aborted) return;
      state = { ...state, revision: undefined, error: e.message };
      emit();
      delay = interval;
    } finally {
      if (watch === controller) {
        watch = null;
        if (running) handle = timer.setTimeout(follow, delay);
      }
    }
  }
  let resolveReady;
  const ready = new Promise(resolve => { resolveReady = resolve; });
  const unreadyOn = fn => { listeners.add(fn); return () => listeners.delete(fn); };
  const off = unreadyOn(() => { off(); resolveReady(client); });

  const client = {
    /** "write" only when the server allows writes and no room runs in this window; otherwise "read". */
    get mode() { return state.mode === "write" && !inRoom() ? "write" : "read"; },
    /** Whether a room runs in this window, which turns writes off. */
    get room() { return inRoom(); },
    get repo() { return state.repo; },
    get url() { return state.url; },
    get data() { return state.data; },
    get notifications() { return inRoom() ? undefined : state.notifications; },
    get starred() { return state.starred; },
    get rateLimits() { return state.rateLimits ?? null; },
    get polling() { return state.polling; },
    async setPolling(enabled, interval) {
      apply(await call("polling", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled, interval }) }));
    },
    get tasks() { return state.tasks; },
    get lots() { return state.lots; },
    async task(action) {
      if (!state.tasks) throw new Error("Cloud tasks require the room presenter and --city-tasks");
      const out = await call("task", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(action) });
      apply(out.state);
      return out;
    },
    get updated() { return state.updated; },
    get error() { return state.error; },
    /** The repository's labels, [{ name, color }], which the permit offers. */
    get labels() { return state.labels || []; },
    get version() { return state.version; },
    get interval() { return state.polling?.interval ?? interval; },
    ready,
    on: unreadyOn,
    start() { if (!running) { running = true; follow(); } return client; },
    stop() { running = false; watch?.abort(); watch = null; timer.clearTimeout(handle); handle = 0; return client; },
    refresh,
    browse: path => call(`contents?path=${encodeURIComponent(path)}`),
    episodes: () => inRoom() ? undefined : state.episodes,
    description: id => call(`description?id=${encodeURIComponent(id)}`),
    /** The workflow file behind an agent factory or an Actions run, read from the default branch. */
    async source(id) {
      if (typeof id !== "string" || !id) throw new Error("source needs an agent factory or Actions run id");
      const out = await call(`workflow?id=${encodeURIComponent(id)}`);
      if (!out || typeof out.content !== "string" || typeof out.path !== "string") throw new Error("the server sent no workflow file");
      return out;
    },
    async issue(id) {
      if (client.mode !== "write") throw new Error("Issue details are only loaded in the single-player GitHub editor");
      const out = await call(`issue?id=${encodeURIComponent(id)}`);
      if (typeof out?.body !== "string") throw new Error("the server sent no issue description");
      return { body: out.body, timeline: issueTimeline(out.timeline, "issue timeline") };
    },
    /** Whether the player accepted, in this tab, that write actions change the real repository. */
    get confirmed() { return accepted; },
    confirm() { log("the player confirmed writes for this tab"); accepted = true; try { storage()?.setItem(OK, "1"); } catch {} return client; },
    async act(action) {
      const what = `${action?.type ?? "?"} ${action?.id ?? action?.number ?? ""}`.trim();
      if (inRoom()) { log("refused %s: a room runs in this window", what); throw new Error(ROOM_REFUSAL); }
      if (state.mode !== "write") { log("refused %s: read mode", what); throw new Error("This city is read-only: restart serve with --city-write to change GitHub."); }
      if (!action || !ACTIONS.includes(action.type)) throw new Error(`action type must be one of ${ACTIONS.join(", ")}`);
      invariant(TOKEN.test(secret), "the city token is malformed");
      invariant(state.data !== null && state.version >= 0, "write attempted before the city loaded GitHub");
      const body = JSON.stringify(action);
      // Checked again right before the request: the room may have started while the confirmation dialog was open.
      invariant(!inRoom(), "write attempted while a room runs in this window");
      log("send %s (%d bytes)", what, body.length);
      const out = await call("action", { method: "POST", headers: { "Content-Type": "application/json" }, body });
      invariant(out && out.ok === true, "the server answered a write without ok");
      apply(out.state);
      log("%s %s: id %s url %s", what, out.changed ? "changed GitHub" : "changed nothing", out.id || "-", out.url || "-");
      return { id: out.id || "", url: out.url || "", changed: !!out.changed, ...(typeof out.compiled === "string" && out.compiled ? { compiled: out.compiled } : {}) };
    },
  };
  return client;
}

export { live, readToken, PREFIX, ACTIONS };
