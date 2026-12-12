// The WebGL viewer: renders a world (see world.js) as an isometric city with a DOM HUD, keyboard-navigable building
// list, tooltips and camera controls. Building meshes come from render/buildings.js; NPCs are drawn from the world.
import { fail, clamp, hash } from "./util.js";
import { ENGINE_NAMES, AVATARS, AVATAR_FILES, HALL, KINDS, KIND_NAMES, BUILDINGS, SIGNS } from "./catalog.js";
import { OCTICONS, octiconSvg } from "./octicons.js";
import { summarize } from "./model.js";
import { PITCH, roadAt, keyOf, heightOf, spansOf, lotAt } from "./layout.js";
import { createWorld } from "./world.js";
import { track, untrack } from "./debug.js";
import { parseRef, resolveRef, refOf, linkOf, urlOf } from "./refs.js";
import { CSS, DARK, LIGHT, mix, hex } from "./render/style.js";
import { STRIDE, buffer, tri, box, flat, ring, dot } from "./render/mesh.js";
import { VERTEX, FRAGMENT, SPRITE_VERTEX, SPRITE_FRAGMENT, ATLAS_CELL, ATLAS_COLS, ATLAS_SLOTS, ATLAS_ROWS, signOf, signHeight, signShift } from "./render/atlas.js";
import { STRUCTURES, EFFECTS, releaseBoat, drawBoat, dependencyVoyage } from "./render/buildings.js";
import { drawFreeLot, drawRiver } from "./render/lots.js";
import { placed, seaColor, drawSea, drawSlots, drawShipping } from "./render/islands.js";
import { architectureOf } from "./architecture.js";
import { createEditor, AGENT } from "./editor.js";
import { createMinimap } from "./minimap.js";
import { createQueueTable } from "./queue-table.js";
import { createDrafts, liveProfile } from "./live-table.js";
import { ACTIONS } from "./actions-table.js";
import { createIssueForm } from "./issue-form.js";
import { taskDialog, simulatedTaskDialog } from "./task-dialog.js";
import { createSound, defineSound } from "./sound.js";
import { appleKeyboard, elements } from "./dom.js";
import { dictation } from "./dictation/control.js";
import { brands, icons } from "./render/brands.js";
import { sharedRoom, roomActive } from "./net/room.js";
import { hostPlayers } from "./net/play.js";
import { TRIGGERS, TOOLS, OUTPUTS, MEMORY_TOOLS, MAX_MEMORY } from "./catalog.js";
// Where a synthetic city's items would live if they were real.
const GITHUB = "https://github.com";
const STAR_COUNT = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const RELEASE_BOAT_HEIGHT = 0.8, RELEASE_BOAT_RX = 0.68, RELEASE_BOAT_RZ = 0.31;
const PREVIEW_PERMISSIONS = ["autoplay", "camera", "microphone", "geolocation", "payment", "usb", "fullscreen", "display-capture", "clipboard-read", "clipboard-write"]
  .map(feature => `${feature} 'none'`).join("; ");

const root = globalThis;

// In a live city you are Mona: the permit assigns you (@me), Copilot or nobody; Ducky stands for everyone else.
const LIVE_ASSIGNEES = [["", "Nobody"], ["mona", "You (Mona)"], ["copilot", "Copilot"]];
// Why Run workflow is off for an Actions run, by runStatus() reason.
const RUN_BLOCKED = { trigger: "This workflow has no workflow_dispatch trigger, so GitHub cannot run it by hand" };
let tooltipId = 0;
function view(container, input, options = {}) {
  const doc = container.ownerDocument, win = doc.defaultView || root, h = elements(doc);
  const room = sharedRoom(options.room), inRoom = () => roomActive(room);
  // macOS reserves Control-click for the context menu.
  const MOD = appleKeyboard(win) ? "\u2318" : "Ctrl";
  const inspecting = e => e.ctrlKey || (MOD === "\u2318" && e.metaKey);
  if (options.game != null && options.map != null) fail("pass the map inside options.game, not both options.game and options.map");
  // options.world draws an existing world or a connected client replica (see net/client.js) instead of a new world.
  if (options.world != null && (input != null || options.game != null || options.map != null)) fail("pass either options.world or the data and game, not both");
  // options.live: a for-real client (see real.js) whose repository state the city follows; writes go to GitHub.
  const live = options.live ?? null;
  if (live && (options.world != null || typeof live.act !== "function" || typeof live.on !== "function" || !live.data)) fail("options.live must be a connected for-real client with data (await client.ready) and no options.world");
  const world = options.world ?? createWorld(live ? live.data : input, options.game ?? (options.map != null ? { map: options.map } : undefined), {
    live: !!live, lots: live?.lots ?? options.lots, get rateLimits() { return live?.rateLimits; },
  });
  if (!world.model?.byId || typeof world.advance !== "function" || typeof world.on !== "function") fail("options.world must be a world or a connected client; await client.ready first");
  const features = world.plan.features || {};
  const visibleNpcs = () => features.people === false ? [] : world.npcs;
  options = { ...options };
  for (const key of ["issues", "editor", "sessions", "minimap", "links", "sound", "motion", "players"]) {
    if (features[key] === false || key === "sessions" && features.agents === false || key === "players" && features.people === false) options[key] = false;
  }
  let model = world.model, plan = world.plan, islands = null;
  const sound = options.sound === false ? null : createSound(defineSound(options.sound ?? true), {
    audio: options.audio, timer: win,
    // Cues about a building pan towards where it stands on screen.
    pan: d => { const at = plan.lots.get(d?.id) || plan.lots.get(d?.agent) || plan.lots.get(d?.target); return at ? project(basis(), at.x, 0, at.z).x / Math.max(1, width) * 2 - 1 : 0; },
  });
  if (!doc.getElementById("repotown-city-css")) doc.head.appendChild(h("style", { id: "repotown-city-css", textContent: CSS }));
  const label = options.label || `${model.name} repository city`;
  const canvas = h("canvas", { class: "ccity-gl", tabIndex: 0, role: "img", "aria-label": `${label}. Drag to pan, wheel to zoom, R to rotate, [ and ] to step through buildings, O to open the selected link, N to show or hide the minimap. Use the building list to navigate with a keyboard.` });
  // Keep native Shift-click, middle-click and context menus; plain clicks select and Ctrl/Cmd-click inspects.
  const cover = h("a", { class: "ccity-cover", target: "_blank", rel: "noopener noreferrer", draggable: false, tabIndex: -1 }, canvas);
  const labels = h("canvas", { class: "ccity-labels", "aria-hidden": "true" });
  const stats = h("div", { class: "ccity-stats", role: "list", "aria-label": "Repository vital signs" });
  const bar = h("div", { class: "ccity-bar", role: "toolbar", "aria-label": "City camera" });
  // Links back to GitHub: the selected building's issue, pull request or run, else the repository.
  const ghLink = h("a", { class: "ccity-gh", target: "_blank", rel: "noopener noreferrer", hidden: true });
  const links = options.links !== false;
  // An automatic preview must never fall back to a request with the user's cookies.
  const previewSites = links && win.isSecureContext && "credentialless" in win.HTMLIFrameElement.prototype;
  const legend = h("details", { class: "ccity-legend" });
  const ticker = h("div", { class: "ccity-ticker", hidden: true });
  const tooltipContent = h("div");
  const tooltip = h("div", { class: "ccity-tip", role: "tooltip", id: `repotown-city-tip-${++tooltipId}`, hidden: true }, tooltipContent);
  const details = h("dialog", { class: "ccity-details", "aria-labelledby": `${tooltip.id}-title`, closedby: "any" });
  const list = h("div", { class: "ccity-sr", role: "group", "aria-label": "Buildings" });
  const info = h("div", { class: "ccity-info", role: "status", "aria-live": "polite" });
  const SVG = "http://www.w3.org/2000/svg";
  // Inline Octicons and engine marks are decorative; the label carries the meaning.
  const octicon = (name, color) => {
    const mark = icons[name];
    const svg = octiconSvg(doc, mark ?? OCTICONS[name], color);
    if (mark) svg.setAttribute("fill-rule", "evenodd");
    return svg;
  };
  // Clicking an agent factory opens its workflow editor (WHEN trigger, DO tools, THEN safe outputs); clicking an Actions run
  // opens its GitHub Actions crafting table (jobs, steps, needs, on, runs-on, permissions) whose result slot dispatches it.
  // A live city edits the real workflow files when it can write (see live-table.js): the tables change drafts, and
  // Propose opens a pull request with them. A read-only live city opens both read only: its workflows change on GitHub,
  // so the tables show the city's view of each workflow and link to the real one.
  const writing = live?.mode === "write" && !inRoom();
  const drafts = live && writing && options.editor !== false && typeof live.source === "function" ? createDrafts() : null;
  const editing = options.editor !== false && typeof world.setWorkflow === "function";
  const simulateTasks = options.sessions !== false && !live && !world.live && typeof world.startSession === "function";
  const liveTasks = options.sessions !== false && live?.tasks;
  const lotAction = !live && !world.live ? options.lotAction : null;
  const specOf = e => (drafts ? drafts.spec(e.id) : e.workflow);
  const tableEnv = {
    h, world, octicon, readOnly: !!live && !drafts, tone: name => `var(--city-${name}, ${hex(theme?.[name] || [0.5, 0.5, 0.5])})`,
    branch: () => model.branch.label,
    models: options.modelsKey ? async () => {
      const res = await win.fetch("/.repotown/models", { mode: "same-origin", redirect: "error", cache: "no-store",
        headers: { Authorization: `Bearer ${options.modelsKey}` } });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || `Model discovery failed: HTTP ${res.status}`);
      if (!Array.isArray(body.models) || !body.models.every(m => typeof m === "string")) throw new Error("The server sent an invalid model list");
      return body.models;
    } : null,
    tableHeader,
    onEditWithAgent: liveTasks || simulateTasks ? editWithAgent : null,
    // A draft edit leaves the world as it is, so only the table itself shows it.
    onChange: e => { sync(); if (drafts) editor?.refresh(); if (e?.kind === "agent") options.onWorkflow?.(e, specOf(e)); else if (e?.kind === "run") options.onActions?.(e, specOf(e)); },
    // Leave only the crafting table and city visible.
    onOpen: () => { sound?.ui("editor"); host.classList.add("ccity-crafting"); options.onEditor?.(true); },
    onDispatch: ok => sound?.ui("dispatch", { ok }),
    onClose: () => { host.classList.remove("ccity-crafting"); options.onEditor?.(false); schedule(); },
  };
  const table = profile => createEditor(tableEnv, drafts ? liveProfile(profile, drafts, { run: e => runLive(e), save: e => proposeLive(e) }) : profile);
  const agentTable = editing && features.agents !== false ? table(AGENT) : null;
  const actionsTable = editing && features.runs !== false && (drafts || typeof world.setActions === "function") ? table(ACTIONS) : null;
  const queueTable = options.editor !== false && features.queues !== false ? createQueueTable({ ...tableEnv, readOnly: world.live || typeof world.dispatchWork !== "function" }) : null;
  const tables = [agentTable, actionsTable, queueTable].filter(Boolean);
  // A live table opens once its workflow file arrived from GitHub; a draft with changes opens at once.
  let loading = null;
  function loadDraft(id, t) {
    const e = world.model.byId.get(id);
    loading = id;
    announceText(`Reading ${e?.label || id} from GitHub\u2026`);
    live.source(id).then(file => {
      if (loading !== id) return;
      loading = null;
      drafts.load(id, file, { name: e?.label, branch: model.branch.label });
      if (world.model.byId.get(id)) t.open(id);
    }).catch(err => { if (loading === id) loading = null; announceText(`GitHub said no: ${err?.message || err}`); });
    return true;
  }
  // One facade over the crafting tables: at most one is open, and open() picks the table for the entity's kind.
  const editor = tables.length ? {
    els: tables.map(t => t.el),
    get el() { return (tables.find(t => t.id) || tables[0]).el; },
    get id() { return tables.find(t => t.id)?.id ?? null; },
    open(id) {
      id = String(id);
      const entity = world.model.byId.get(id);
      if (entity?.lab) return false;
      const t = tables.find(x => x.kind === entity?.kind);
      if (!t) return false;
      for (const other of tables) if (other !== t) other.close();
      if (drafts && t !== queueTable && !drafts.dirty(id)) return loadDraft(id, t);
      loading = null;
      return t.open(id);
    },
    cancel: () => tables.some(t => t.cancel()),
    close() { loading = null; for (const t of tables) t.close(); },
    refresh() { for (const t of tables) t.refresh(); },
  } : null;
  // Hovering a free lot highlights it and clicking it opens the build menu. An issue opens the permit (I opens it
  // about the selection), filled in and a plot is zoned on that lot.
  // Clicking an issue's plot reopens the permit to edit it.
  const filing = options.issues !== false && (live ? writing : typeof world.fileIssue === "function");
  const editingIssues = filing && (writing || typeof world.editIssue === "function");
  let hoverLot = null, menuLot = null, menuReturn = null, pickKey = null;
  const permit = filing ? createIssueForm({
    h, octicon, world, links: options.links, tableHeader,
    ...(live ? { assignees: LIVE_ASSIGNEES, labels: () => live.labels || [], submit: submitLive } : {}),
    ...(typeof live?.issue === "function" ? { loadIssue: id => live.issue(id) } : {}),
    postComment(id, body) {
      if (live) return writeLive(`comment on ${model.byId.get(id)?.ref || id}`, { type: "issue.comment", id, body });
      if (!world.comment(id, body, "You")) fail("could not post the comment");
      sync();
      return true;
    },
    onOpen: () => sound?.ui("editor"),
    onFile: (id, issue) => {
      sync(); if (issue) select(id, true); sound?.ui("issue", { id });
      announceText(live ? `Filed ${issue?.ref || id} on GitHub.` : `Filed ${issue.label}: a new zoned plot in the issues district.`);
      if (issue) options.onIssue?.(issue);
    },
    onEdit: (id, issue, changed) => {
      sync(); sound?.ui("issue", { id });
      announceText(`Saved ${issue?.ref || issue?.label || id}${live ? " on GitHub" : ""}.`);
      if (issue) options.onIssueEdit?.(issue, changed);
    },
    onClose: () => schedule(),
  }) : null;
  // ----- for real: writes change the real repository, so the first one in a tab asks for confirmation -----
  const liveChip = live ? h("span", { class: "ccity-pill ccity-live", role: "listitem" }) : null;
  const budgetAlert = live ? h("span", { class: "ccity-pill ccity-budget", role: "alert" }) : null;
  const realHead = h("h2", { id: `repotown-city-real-${tooltipId}` }, "It's for real!");
  const realText = h("p", {});
  const realYes = h("button", { type: "button", class: "ccity-real-yes" }, "Do it for real");
  const realNo = h("button", { type: "button" }, "Cancel");
  const realBox = h("div", { class: "ccity-real", role: "alertdialog", "aria-modal": "true", "aria-labelledby": realHead.id, "aria-describedby": `${realHead.id}-text`, hidden: true },
    h("div", { class: "ccity-real-box" }, realHead, Object.assign(realText, { id: `${realHead.id}-text` }), h("div", { class: "ccity-real-actions" }, realNo, realYes)));
  let realAnswer = null, realReturn = null;
  function answerReal(ok) {
    if (realBox.hidden) return;
    realBox.hidden = true;
    if (ok) live.confirm();
    const done = realAnswer; realAnswer = null;
    if (realReturn?.isConnected) realReturn.focus({ preventScroll: true });
    realReturn = null; done?.(ok);
  }
  /** Resolves whether the player goes ahead with what (such as "merge #12"); asks only before the tab's first write. */
  async function confirmReal(what) {
    if (!live || live.confirmed) return true;
    answerReal(false);
    // The map's first-write confirmation would be inert behind Town Hall.
    const fromHall = details.open && details.contains(starButton);
    if (fromHall) details.close();
    realText.textContent = `This will ${what} in ${live.repo} on GitHub. It is not a simulation: the change is real and everyone watching the repository sees it.`;
    realReturn = doc.activeElement; realBox.hidden = false;
    realNo.focus({ preventScroll: true });
    const confirmed = await new Promise(resolve => { realAnswer = resolve; });
    if (fromHall && active && !destroyed) {
      showDetails(model.branch);
      starButton.focus({ preventScroll: true });
    }
    return confirmed;
  }
  /** Confirms, then sends a write action; resolves the server's result, or null when the player called it off. */
  async function writeLive(what, action) {
    // Only a client that can write right now asks; otherwise act() rejects with the reason (read only, or a room runs).
    if (live.mode === "write" && !(await confirmReal(what))) return null;
    if (inRoom()) fail("GitHub writes are not allowed in a room");
    return live.act(action);
  }
  function submitLive(kind, id, issue) {
    const before = id && model.byId.get(id);
    const { about, ...fields } = issue;
    const target = about && model.byId.get(about);
    if (kind === "edit" && !Object.keys(fields).length) return Promise.resolve({ id, changed: [] });
    const action = kind === "file"
      ? { type: "issue.create", title: issue.title, labels: issue.labels, assignee: issue.assignee || "", body: target ? `About ${target.ref || target.label}${target.url ? `: ${target.url}` : ""}` : "" }
      : { type: "issue.edit", id, ...fields };
    const what = kind === "file" ? `open a new issue, "${short(issue.title.trim(), 60)}",`
      : issue.state === "closed" ? `close ${before?.ref || id} as ${issue.closeReason}` : `edit ${before?.ref || id}`;
    return writeLive(what, action).then(result => {
      if (!result) return null;
      if (kind === "file") return { id: result.id };
      const after = model.byId.get(id);
      const same = (a, b) => JSON.stringify(a ?? "") === JSON.stringify(b ?? "");
      const changed = after && before ? [["title", "label"], ["labels", "labels"], ["assignee", "assignee"], ["state", "state"]]
        .filter(([name, key]) => Object.hasOwn(fields, name) && !same(before[key], after[key])).map(([name]) => name) : [];
      if (result.changed && issue.body !== undefined) changed.push("body");
      return { id, changed };
    });
  }
  const buildHead = h("p", { class: "ccity-build-head" });
  const buildMenu = h("div", { class: "ccity-build", role: "menu", "aria-label": "Build on this empty lot", hidden: true }, buildHead);
  // Clicking a vital sign (open issues, PRs, ...) opens a picker of those buildings; choosing one centres the view on it.
  const pickHead = h("p", { class: "ccity-build-head", id: `repotown-city-pick-${tooltipId}` });
  const pickFilter = h("input", { type: "search", class: "ccity-pick-filter", placeholder: "Filter", "aria-label": "Filter the list", autocomplete: "off" });
  const pickItems = h("div", { class: "ccity-pick-items" });
  const pickMenu = h("div", { class: "ccity-build ccity-pick", role: "dialog", "aria-labelledby": pickHead.id, hidden: true }, pickHead, pickFilter, pickItems);
  const foot = h("div", { class: "ccity-foot" }, legend, ticker);
  const map = h("div", { class: "ccity-map" }, cover, labels, buildMenu, pickMenu,
    h("div", { class: "ccity-hud" }, h("div", { class: "ccity-head" }, stats, ...(budgetAlert ? [budgetAlert] : [])), bar),
    foot, tooltip, list, ...(editor ? editor.els : []), ...(permit ? [permit.el] : []), ...(live ? [realBox] : []));
  const chat = liveTasks ? taskDialog(h, octicon, live, (id, source) => {
    if (["issue", "pull"].includes(model.byId.get(source)?.kind) && active && !paused && !reducedMotion() && gl && world.deliverSession(source, id)) {
      sync();
      select(source, true);
    } else if (model.byId.has(id)) select(id, true);
  }) : null;
  function sessionStarted(id) { sync(); select(id, true); sound?.ui("build", { id }); }
  const simChat = simulateTasks ? simulatedTaskDialog({ h, octicon, world, sync, selected: sessionStarted }) : null;
  const host = h("div", { class: "ccity", role: "region", "aria-label": label }, map, info, details, ...[chat, simChat].filter(Boolean).map(dialog => dialog.el));
  // Keep inherited theme tokens available after moving to full screen.
  const themeProbe = h("span", { class: "ccity", "aria-hidden": "true", style: "display:none" });
  container.append(host, themeProbe);

  const listeners = [dictation(host)];
  const on = (el, event, fn, opts) => { el.addEventListener(event, fn, opts); listeners.push(() => el.removeEventListener(event, fn, opts)); };
  if (options.minimap != null && typeof options.minimap !== "boolean" && (typeof options.minimap !== "object" || Array.isArray(options.minimap))) fail("options.minimap must be a boolean or { layer, open, layers }");
  // The HUD minimap (minimap.js): the whole city with a data layer; clicks and drags move the camera.
  const minimap = options.minimap === false ? null : createMinimap(h, on, {
    theme: () => theme || readTheme(), plan: () => plan, model: () => model,
    viewport: () => { const b = basis(); return [[0, 0], [width, 0], [width, height], [0, height]].map(([x, y]) => ground(b, x, y)); },
    at: e => lotOf(e.id) ?? null,
    people: () => visibleNpcs().flatMap(n => { const at = npcAt.get(n.id); return at ? [{ id: n.id, x: at.x, z: at.z, avatar: n.person.avatar, busy: !!n.carrying || !!n.seated, error: !!n.error }] : []; }),
    selected: () => selected, tone: e => toneOf(e), failing: e => failing(e), health: e => healthOf(e),
    district: kind => plan.map.districts[kind] || KIND_NAMES[kind] || kind, describe: e => describe(e),
    center(x, z, animate) {
      hideTooltip();
      if (animate) moveTo({ x, z }); else { camera.x = x; camera.z = z; motion = null; schedule(); }
    },
    choose: id => { select(id, true); },
    hover(id, point) { if (id) showTooltip(id, point, minimap.canvas); else if (tooltipTarget === minimap.canvas) hideTooltip(); },
    zoom: f => zoom(f), changed: () => schedule(),
  }, { layer: options.minimap?.layer, open: options.minimap?.open, layers: options.minimap?.layers });
  if (minimap) foot.append(minimap.el);
  const reducedMotion = () => options.motion === false || win.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const params = new URLSearchParams(win.location?.search);
  let manual = params.has("cityTime")
    && !inRoom() && !params.has("room") && !/(?:^#|&)room=/.test(win.location?.hash)
    && !live && !options.world && options.playlist == null && !options.picker;
  let start = win.performance.now(), wall = 0;
  const clock = () => manual ? wall : (win.performance.now() - start) / 1000;
  let destroyed = false, active = options.active !== false, paused = !!options.paused, frame = 0, simTime = 0, lastTick = 0;
  let selected = null, hovered = null, hoverPoint = null, overlay = null, marker = null, returnFocus = null, tooltipTarget = null, tooltipPoint = null;
  let tooltipPreview = null;
  let width = 1, height = 1, ratio = 1, theme = null, bars = [], born = new Map(), flash = new Map(), npcAt = new Map(), districts = [];
  let yawStep = 0;
  let boat = null, launchAt = 0, firstDock = 0;
  const voyages = new Map();
  // A short glow over the item the view just centred on, so the eye finds it: { id, at } while it plays.
  let beacon = null;
  const BEACON = 1.8;
  const beaconState = () => {
    if (!beacon) return null;
    const p = (clock() - beacon.at) / BEACON, e = model.byId.get(beacon.id);
    const at = !e || p >= 1 ? null : e.kind === "person" ? npcAt.get(e.id) : lotOf(e.id);
    if (!at) { beacon = null; return null; }
    return { id: e.id, x: at.x, z: at.z, p: clamp(p, 0, 1) };
  };
  const camera = { x: 0, z: 0, k: 40, yaw: Math.PI / 4, pitch: Math.PI / 6 };
  let motion = null, tickerIndex = 0, tickerAt = 0, seenVersion = -1;
  world.on("workflow:memory", ({ target }) => {
    if (!reducedMotion() && world.model.byId.has(target)) flash.set(target, clock());
  });

  // ----- theme -----
  const paint = doc.createElement("canvas"); paint.width = paint.height = 1;
  const paintCtx = paint.getContext("2d", { willReadFrequently: true });
  const colorCache = new Map();
  const rgb = (value, fallback) => {
    value = String(value || "").trim();
    if (!value) return rgb(fallback);
    if (colorCache.has(value)) return colorCache.get(value);
    let out = null;
    if (paintCtx) {
      paintCtx.clearRect(0, 0, 1, 1); paintCtx.fillStyle = "#000"; paintCtx.fillStyle = value;
      if (paintCtx.fillStyle !== "#000000" || /^#0{3,6}$|^black$/i.test(value) || /rgb\(\s*0\s*,\s*0\s*,\s*0/.test(value)) {
        paintCtx.fillRect(0, 0, 1, 1); const [r, g, b] = paintCtx.getImageData(0, 0, 1, 1).data; out = [r / 255, g / 255, b / 255];
      }
    }
    if (!out) return fallback ? rgb(fallback) : [0.5, 0.5, 0.5];
    if (colorCache.size > 256) colorCache.clear();
    colorCache.set(value, out); return out;
  };
  function readTheme() {
    const cs = win.getComputedStyle(overlay ? themeProbe : host), token = name => cs.getPropertyValue(name).trim();
    const bg = rgb(token("--city-bg") || token("--ui-bg"), "#0d1117");
    const light = 0.2126 * bg[0] + 0.7152 * bg[1] + 0.0722 * bg[2] > 0.5;
    const semantic = light ? LIGHT : DARK;
    const fg = rgb(token("--city-fg") || token("--ui-hi"), light ? "#1f2328" : "#f0f6fc");
    const t = { light, bg, fg, muted: rgb(token("--ui-fg"), light ? "#59636e" : "#9198a1"), line: rgb(token("--city-line") || token("--ui-line"), light ? "#d1d9e0" : "#3d444d"),
      accent: rgb(token("--city-accent") || token("--ui-accent"), semantic.ok) };
    for (const name of Object.keys(DARK)) t[name] = rgb(token(`--city-${name}`), semantic[name]);
    t.ground = rgb(token("--city-ground"), hex(mix(bg, fg, light ? 0.05 : 0.045)));
    t.road = rgb(token("--city-road"), hex(mix(bg, fg, light ? 0.16 : 0.12)));
    t.building = rgb(token("--city-building"), hex(mix(bg, fg, light ? 0.3 : 0.22)));
    t.roof = rgb(token("--city-roof"), hex(mix(t.building, light ? [0, 0, 0] : fg, 0.18)));
    t.park = rgb(token("--city-park"), hex(mix(t.ground, t.ok, light ? 0.1 : 0.075)));
    t.mono = token("--mono") || "ui-monospace, SFMono-Regular, Menlo, monospace";
    t.sans = token("--sans") || "system-ui, sans-serif";
    return t;
  }
  // The tone (a theme colour's name) a building's state is drawn in.
  const toneOf = (e) => {
    const s = e.kind === "pull" && e.checks && (e.state === "open" || e.state === "draft") ? e.checks : e.state;
    if (e.kind === "issue" || e.kind === "deployment" || e.kind === "release") return SIGNS[signOf(e)][1];
    if (s === "closed") return "fail";
    if (e.kind === "feature") return { planned: "idle", building: "run", blocked: "warn", shipped: "done" }[s];
    if (e.kind === "dependency") return { healthy: "ok", outdated: "warn", alert: "fail" }[s];
    if (e.kind === "memory") return { empty: "idle", stored: "info", writing: "run" }[s];
    return { success: "ok", merged: "done", failure: "fail", running: "run", queued: "idle", pending: "idle", cancelled: "idle", idle: "idle", open: "open", draft: "idle" }[s] || "idle";
  };
  const stateColor = e => theme[toneOf(e)];
  const failing = e => e.state === "failure" || (e.kind === "pull" && e.checks === "failure" && e.state !== "merged" && e.state !== "closed");

  // ----- WebGL -----
  let gl = null, prog = null, sprite = null, atlasTexture = null, glBuffers = null;
  const atlas = doc.createElement("canvas"); atlas.width = ATLAS_CELL * ATLAS_COLS; atlas.height = ATLAS_CELL * ATLAS_ROWS;
  const images = {};
  const assetBase = options.assets ? new URL(options.assets, doc.baseURI).href : new URL("../", import.meta.url).href;
  const staticSolid = buffer(), staticAlpha = buffer(), staticLines = buffer(), dynSolid = buffer(), dynAlpha = buffer();
  let spriteData = new Float32Array(6 * 6 * 64), spriteCount = 0;
  function compile(type, source) {
    const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) fail(`shader: ${gl.getShaderInfoLog(s)}`);
    return s;
  }
  function program(vs, fs, attributes, uniforms) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) fail(`program: ${gl.getProgramInfoLog(p)}`);
    return { p, a: Object.fromEntries(attributes.map(n => [n, gl.getAttribLocation(p, n)])), u: Object.fromEntries(uniforms.map(n => [n, gl.getUniformLocation(p, n)])) };
  }
  function initGL() {
    try { gl = canvas.getContext("webgl", { antialias: true, alpha: false, premultipliedAlpha: false, preserveDrawingBuffer: false }) || canvas.getContext("experimental-webgl"); }
    catch { gl = null; }
    if (!gl || options.renderer === "none") { gl = null; return false; }
    prog = program(VERTEX, FRAGMENT, ["aPos", "aNor", "aCol", "aGlow", "aBorn"], ["uMVP", "uLight", "uTime"]);
    sprite = program(SPRITE_VERTEX, SPRITE_FRAGMENT, ["aPos", "aUV", "aAlpha"], ["uMVP", "uTex"]);
    glBuffers = { staticSolid: gl.createBuffer(), staticAlpha: gl.createBuffer(), staticLines: gl.createBuffer(), dyn: gl.createBuffer(), sprites: gl.createBuffer() };
    atlasTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, atlasTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    return true;
  }
  function drawAtlas(useImages) {
    const ctx = atlas.getContext("2d"), C = ATLAS_CELL, r = C / 2 - 6;
    ctx.clearRect(0, 0, atlas.width, atlas.height);
    ATLAS_SLOTS.forEach((slot, i) => {
      const cx = (i % ATLAS_COLS) * C + C / 2, cy = Math.floor(i / ATLAS_COLS) * C + C / 2;
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
      if (SIGNS[slot]) {
        // A GitHub state badge: white Octicon on the state's emphasis colour, ringed in the city background.
        const [icon, tone] = SIGNS[slot];
        ctx.fillStyle = hex(mix(theme[tone], [0, 0, 0], theme.light ? 0 : 0.2)); ctx.fill();
        ctx.lineWidth = 7; ctx.strokeStyle = hex(theme.bg); ctx.stroke();
        const s = r * 1.12 / 24; ctx.translate(cx - r * 0.56, cy - r * 0.56); ctx.scale(s, s); ctx.fillStyle = "#ffffff";
        for (const d of OCTICONS[icon]) ctx.fill(new root.Path2D(d));
        ctx.restore();
      } else if (AVATARS.includes(slot)) {
        const ring = slot === "mona" ? theme.info : theme.ok, img = images[slot];
        ctx.fillStyle = hex(theme.building); ctx.fill(); ctx.clip();
        if (useImages && img?.complete && img.naturalWidth) {
          const s = Math.min(img.naturalWidth, img.naturalHeight);
          ctx.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, cx - r, cy - r, r * 2, r * 2);
        } else {
          ctx.translate(cx - r * 0.6, cy - r * 0.6); ctx.scale(r * 1.2 / 24, r * 1.2 / 24); ctx.fillStyle = hex(theme.fg);
          for (const d of icons.person) ctx.fill(new root.Path2D(d));
        }
        ctx.restore(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.lineWidth = 8; ctx.strokeStyle = hex(ring); ctx.stroke();
      } else {
        const brand = brands[slot] || { bg: "#8957e5", fg: "#ffffff" };
        ctx.fillStyle = brand.bg; ctx.fill();
        if (brand.ring) { ctx.lineWidth = 5; ctx.strokeStyle = brand.ring; ctx.stroke(); }
        if (icons[slot]) {
          const s = r * 1.15 / 24; ctx.translate(cx - r * 0.575, cy - r * 0.575); ctx.scale(s, s); ctx.fillStyle = brand.fg;
          for (const d of icons[slot]) ctx.fill(new root.Path2D(d), "evenodd");
        }
        ctx.restore();
      }
    });
  }
  function uploadAtlas() {
    if (!gl) return;
    gl.bindTexture(gl.TEXTURE_2D, atlasTexture);
    try { drawAtlas(true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas); }
    catch {
      // file:// pages taint the canvas with the mascot photos; fall back to drawn person marks.
      drawAtlas(false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
    }
  }
  for (const name of AVATARS) {
    const img = h("img", { alt: "", decoding: "async" });
    if (!/^file:/i.test(assetBase)) img.crossOrigin = "anonymous";
    img.onload = () => { if (!destroyed) { uploadAtlas(); schedule(); } };
    img.src = new URL(AVATAR_FILES[name], assetBase).href;
    images[name] = img;
  }

  // ----- camera -----
  function basis() {
    const { yaw, pitch } = camera, cp = Math.cos(pitch), sp = Math.sin(pitch);
    const back = [Math.sin(yaw) * cp, sp, Math.cos(yaw) * cp];
    const forward = back.map(v => -v);
    const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const up = [right[1] * forward[2] - right[2] * forward[1], right[2] * forward[0] - right[0] * forward[2], right[0] * forward[1] - right[1] * forward[0]];
    const eye = [camera.x + back[0] * 100, back[1] * 100, camera.z + back[2] * 100];
    return { forward, right, up, eye };
  }
  function matrix(b) {
    const { right: r, up: u, forward: f, eye } = b, hw = width / 2 / camera.k, hh = height / 2 / camera.k, n = 1, far = 260;
    const v = [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, eye), -dot(u, eye), dot(f, eye), 1];
    const p = [1 / hw, 0, 0, 0, 0, 1 / hh, 0, 0, 0, 0, -2 / (far - n), 0, 0, 0, -(far + n) / (far - n), 1];
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++) { let s = 0; for (let k = 0; k < 4; k++) s += p[k * 4 + row] * v[c * 4 + k]; out[c * 4 + row] = s; }
    return out;
  }
  const project = (b, x, y, z) => {
    const d = [x - b.eye[0], y - b.eye[1], z - b.eye[2]];
    return { x: width / 2 + dot(d, b.right) * camera.k, y: height / 2 - dot(d, b.up) * camera.k, depth: dot(d, b.forward) };
  };
  const ground = (b, sx, sy) => {
    const xv = (sx - width / 2) / camera.k, yv = (height / 2 - sy) / camera.k;
    const o = [b.eye[0] + b.right[0] * xv + b.up[0] * yv, b.eye[1] + b.up[1] * yv, b.eye[2] + b.right[2] * xv + b.up[2] * yv];
    const t = -o[1] / b.forward[1];
    return { x: o[0] + b.forward[0] * t, z: o[2] + b.forward[2] * t };
  };
  function extent(layout = plan) {
    const { minBx, maxBx, minBz, maxBz } = layout.bounds;
    return { x0: PITCH * minBx - 1.5, x1: PITCH * maxBx + 1.5, z0: PITCH * minBz - 1.5, z1: PITCH * maxBz + 1.5 };
  }
  function insets() {
    if (overlay) return { top: 0, bottom: 0 };
    const raw = typeof options.inset === "function" ? options.inset(canvas.getBoundingClientRect()) : options.inset;
    const px = v => Math.max(0, Number(v) || 0), out = { top: px(raw?.top), bottom: px(raw?.bottom) };
    // Never let the bands leave less than a third of the view.
    const spare = Math.max(0, out.top + out.bottom - height * 2 / 3);
    return spare ? { top: out.top * (1 - spare / (out.top + out.bottom)), bottom: out.bottom * (1 - spare / (out.top + out.bottom)) } : out;
  }
  function fitCamera(yaw = camera.yaw) {
    // Frame the built-up lots (plus a street of margin), not the parkland around them.
    let e = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
    for (const lot of plan.lots.values()) e = { x0: Math.min(e.x0, lot.x - 1.6), x1: Math.max(e.x1, lot.x + 1.6), z0: Math.min(e.z0, lot.z - 1.6), z1: Math.max(e.z1, lot.z + 1.6) };
    if (!Number.isFinite(e.x0)) e = extent();
    if (plan.river) e.z0 = Math.min(e.z0, plan.river.z0);
    const saved = { ...camera };
    Object.assign(camera, { yaw, x: 0, z: 0, k: 1 });
    const b = basis(); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const overview = islands?.overview;
    const roof = overview ? 0 : model.entities.reduce((top, item) => Math.max(top, heightOf(item, plan.lots.get(item.id)) + 0.9), 2.5);
    const areas = overview ? islands.tiles.map(t => ({ x0: t.x - t.w, x1: t.x + t.w, z0: t.z - t.h, z1: t.z + t.h })) : [e];
    for (const area of areas) for (const x of [area.x0, area.x1]) for (const z of [area.z0, area.z1]) for (const y of [0, roof]) {
      const p = project(b, x, y, z); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
    }
    // inset: screen bands (CSS px) covered by host controls.
    const inset = insets(), top = inset.top + (overview ? 54 : 0);
    const room = Math.max(1, height - top - inset.bottom - (overview ? 16 : 0));
    const k = clamp(Math.min((width * 0.9) / (x1 - x0 || 1), (room * (overview ? 0.92 : 0.78)) / (y1 - y0 || 1)), islands ? 1 : 6, 160);
    camera.k = k; const g = ground(basis(), width / 2 + ((x0 + x1) / 2 - width / 2) * k, height / 2 + ((y0 + y1) / 2 - height / 2) * k + height / 2 - (top + room * (overview ? 0.5 : 0.53)));
    const target = { x: g.x, z: g.z, k, yaw };
    Object.assign(camera, saved);
    return target;
  }
  function moveTo(target, duration = 420) {
    if (reducedMotion() || duration <= 0) { Object.assign(camera, target); motion = null; schedule(); return; }
    motion = { from: { ...camera }, to: { ...camera, ...target }, at: clock(), duration: duration / 1000 }; schedule();
  }
  function fit() { sound?.ui("fit"); moveTo(fitCamera(camera.yaw + (motion ? motion.to.yaw - camera.yaw : 0))); }
  function rotate(steps = 1) {
    yawStep = ((yawStep + steps) % 4 + 4) % 4;
    const from = motion?.to || camera, yaw = from.yaw + steps * Math.PI / 2;
    // Rotate about the point at the centre of the screen.
    const b = basis(), c = ground(b, width / 2, height / 2);
    moveTo({ yaw, x: c.x, z: c.z, k: from.k }); sound?.ui("rotate", { steps });
    announceText(`Rotated to view ${["south-east", "north-east", "north-west", "south-west"][yawStep]}.`);
  }
  function zoom(factor, sx = width / 2, sy = height / 2) {
    const b = basis(), before = ground(b, sx, sy);
    camera.k = clamp(camera.k * factor, islands ? 1 : 6, 220); sound?.ui("zoom", { factor });
    const after = ground(basis(), sx, sy);
    camera.x += before.x - after.x; camera.z += before.z - after.z; motion = null; schedule();
  }
  function pan(dx, dy) {
    const b = basis(), a = ground(b, width / 2, height / 2), c = ground(b, width / 2 - dx, height / 2 - dy);
    camera.x += c.x - a.x; camera.z += c.z - a.z; motion = null; schedule();
  }

  // ----- scene -----
  const lotOf = id => voyages.get(id)?.at ?? plan.lots.get(id), entityOf = id => model.byId.get(id);
  const hallName = () => plan.lots.get(HALL).hall.name;
  function rebuildDistricts() {
    const groups = {};
    for (const b of plan.blocks.values()) if (KINDS.includes(b.kind)) (groups[b.kind] ||= []).push(b);
    districts = Object.entries(groups).map(([kind, bs]) => {
      // Label the district at its block nearest the zone's diagonal, on the road in front of it.
      const d = plan.map.zones[kind]; let best = bs[0];
      for (const b of bs) if (b.bx * d[0] + b.bz * d[1] > best.bx * d[0] + best.bz * d[1]) best = b;
      return { kind, x: PITCH * best.bx, z: PITCH * best.bz };
    });
  }
  function buildStatic() {
    staticSolid.reset(); staticAlpha.reset(); staticLines.reset();
    const c = (rgbv, a = 1, glow = 0) => [rgbv[0], rgbv[1], rgbv[2], a, glow];
    if (islands) {
      drawSea({ T: theme, solid: staticSolid, c, born: -1000 }, islands);
      for (const t of islands.tiles) {
        if (!t.viewer || t.slot === islands.current) continue;
        const offset = g => placed(g, t.x - t.cx, t.z - t.cz);
        buildTown(t.viewer.model, t.viewer.layout, offset(staticSolid), offset(staticAlpha), offset(staticLines), c, false);
      }
    }
    buildTown(model, plan, staticSolid, staticAlpha, staticLines, c, true);
  }
  function buildTown(model, plan, staticSolid, staticAlpha, staticLines, c, local) {
    const T = theme, e = extent(plan), ALWAYS = -1000;
    flat(staticSolid, e.x0 - 1, islands && plan.river ? plan.river.bank : e.z0 - 1, e.x1 + 1, e.z1 + 1, -0.02, c(T.ground), ALWAYS);
    const { minBx, maxBx, minBz, maxBz } = plan.bounds;
    for (let k = minBx; k <= maxBx + 1; k++) flat(staticSolid, roadAt(k) - 0.5, e.z0, roadAt(k) + 0.5, e.z1, 0, c(T.road), ALWAYS);
    for (let k = minBz; k <= maxBz + 1; k++) flat(staticSolid, e.x0, roadAt(k) - 0.5, e.x1, roadAt(k) + 0.5, 0.001, c(T.road), ALWAYS);
    const dash = c(mix(T.road, T.fg, 0.2));
    for (let k = minBx; k <= maxBx + 1; k++) for (let z = e.z0; z < e.z1; z += 0.5) if (Math.abs(((z - roadAt(0)) % PITCH + PITCH) % PITCH) > 0.6) flat(staticSolid, roadAt(k) - 0.025, z, roadAt(k) + 0.025, z + 0.22, 0.004, dash, ALWAYS);
    for (let k = minBz; k <= maxBz + 1; k++) for (let x = e.x0; x < e.x1; x += 0.5) if (Math.abs(((x - roadAt(0)) % PITCH + PITCH) % PITCH) > 0.6) flat(staticSolid, x, roadAt(k) - 0.025, x + 0.22, roadAt(k) + 0.025, 0.004, dash, ALWAYS);
    // Parks: every free lot in the map gets a lawn, trees, a meadow, a garden or a parking lot, so the city reads as a
    // planned grid. Map terrain blocks are never built on: water and plazas fill the whole block, while park blocks
    // are always wooded.
    const lotCtx = { T, solid: staticSolid, c, born: ALWAYS };
    if (plan.river) drawRiver(lotCtx, plan.river, !!islands);
    // Continue the shore road under routes to berths that extend past the town grid.
    if (plan.river && plan.river.x0 < e.x0 - 1) flat(staticSolid, plan.river.x0, plan.river.bank, e.x0, e.z0 + 0.5, 0, c(T.road), ALWAYS);
    if (plan.river && plan.river.x1 > e.x1 + 1 && !plan.river.docks.length) flat(staticSolid, e.x1, plan.river.bank, plan.river.x1, e.z0 + 0.5, 0, c(T.road), ALWAYS);
    const ground = { water: c(mix(T.road, T.info, 0.18)), plaza: c(mix(T.road, T.fg, 0.065)) };
    for (let bz = minBz; bz <= maxBz; bz++) for (let bx = minBx; bx <= maxBx; bx++) {
      const block = plan.blocks.get(keyOf(bx, bz)), terrain = plan.terrain.get(keyOf(bx, bz));
      if (block?.kind === "hall") {
        flat(staticSolid, -1, -1, 1, 1, 0.003, ground.plaza, ALWAYS);
        if (islands && local) {
          ring(staticSolid, 0, 0, 1.3, 1.46, 0.01, 0.02, c(T.accent, 1, 1), ALWAYS, 48);
          ring(staticAlpha, 0, 0, 0.9, 1.3, 0.01, 0.015, c(T.accent, 0.18, 1), ALWAYS, 48);
        }
        continue;
      }
      if (ground[terrain]) { flat(staticSolid, PITCH * bx - 1, PITCH * bz - 1, PITCH * bx + 1, PITCH * bz + 1, 0.003, ground[terrain], ALWAYS); continue; }
      for (let slot = 0; slot < 4; slot++) {
        if (block?.slots[slot]) continue;
        const x = PITCH * bx + (slot % 2) - 0.5, z = PITCH * bz + (slot >> 1) - 0.5;
        if (terrain === "park") drawFreeLot(lotCtx, x, z, 0.5, "trees");
        // The slot leads the key: the hash mixes early characters further, so a block's lots differ.
        else drawFreeLot(lotCtx, x, z, hash(`${slot}:${bx},${bz}`));
      }
    }
    const still = !local || reducedMotion();
    for (const entity of model.entities) {
      const lot = plan.lots.get(entity.id), t0 = still ? ALWAYS : (born.get(entity.id) ?? ALWAYS);
      STRUCTURES[entity.kind]?.({ T, solid: staticSolid, lines: staticLines, c, stateColor, sailing: local && voyages.has(entity.id) }, entity, lot, t0);
      if (entity.kind === "dependency") continue;
      // A feature casts its whole building's shadow; its floors cast none of their own.
      if (entity.kind === "pull" && entity.stack?.feature) continue;
      const hgt = heightOf(entity, lot), sx = hgt * 0.32, sz = hgt * 0.2;
      const rx = lot.hall ? lot.hall.width * 0.41 : 0.4, rz = lot.hall ? lot.hall.depth * 0.41 : 0.4;
      const x0 = lot.x - rx, x1 = lot.x + rx, z0 = lot.z - rz, z1 = lot.z + rz, sh = c([0, 0, 0], T.light ? 0.12 : 0.28), y = 0.008;
      const hexagon = [[x0, z0], [x1, z0], [x1 + sx, z0 + sz], [x1 + sx, z1 + sz], [x0 + sx, z1 + sz], [x0, z1]];
      for (let i = 1; i < 5; i++) tri(staticAlpha, [hexagon[0][0], y, hexagon[0][1]], [hexagon[i][0], y, hexagon[i][1]], [hexagon[i + 1][0], y, hexagon[i + 1][1]], sh, ALWAYS);
    }
  }
  function buildDynamic(time, still) {
    dynSolid.reset(); dynAlpha.reset(); spriteCount = 0;
    boatMarkers.length = 0;
    const T = theme, ALWAYS = -1000, b = basis();
    const c = (v, a = 1, glow = 0) => [v[0], v[1], v[2], a, glow];
    const pulse = still ? 1 : 0.55 + 0.45 * Math.sin(time * 4);
    const fx = { T, solid: dynSolid, alpha: dynAlpha, c, stateColor, sprite: (cell, x, y, z, s, t0) => addSprite(b, cell, x, y, z, s, t0), basis: b, time, still, pulse };
    if (islands) drawShipping(fx, islands.lanes, camera.k);
    boat = plan.river && releaseBoat(plan.river, still ? 0 : time - launchAt, firstDock);
    if (boat) drawBoat(fx, entityOf(boat.id), boat);
    for (const e of model.entities) {
      const lot = lotOf(e.id), t0 = still ? ALWAYS : (born.get(e.id) ?? ALWAYS), x = lot.x, z = lot.z, seed = hash(e.id);
      const sign = signOf(e);
      if (!islands?.overview && sign && e.kind !== "agent") {
        const y = signHeight(e, lot) + (still ? 0 : Math.sin(time * 1.5 + seed * 6) * 0.025);
        const img = ownerPhotos.get(e.ownerAvatar);
        if (img?.naturalWidth) {
          boatMarkers.push({ e, img, p: project(b, x, y, z), r: ownerRadius(), alpha: growthAlpha(t0) });
        } else addSprite(b, ATLAS_SLOTS.indexOf(sign), x + signShift(e), y, z, Math.max(0.2, 9 / camera.k), t0);
      }
      EFFECTS[e.kind]?.(fx, e, lot, t0);
      const f = flash.get(e.id);
      if (f && !still) {
        const p = clamp((clock() - f) / 1.4, 0, 1);
        if (p < 1) { const r = 0.5 + p * 0.5; box(dynAlpha, x - r, 0, z - r, x + r, 0.02 + (1 - p) * 0.6, z + r, c(stateColor(e), 0.25 * (1 - p), 1), ALWAYS); }
        else flash.delete(e.id);
      }
    }
    const glow = !still && beaconState();
    if (glow) {
      // A column of light that rises and fades over the centred item.
      const fade = 1 - glow.p, r = 0.3 + 0.25 * glow.p;
      box(dynAlpha, glow.x - r, 0, glow.z - r, glow.x + r, 0.2 + 2.6 * Math.sin(Math.min(1, glow.p * 2) * Math.PI / 2) * fade, glow.z + r, c(T.accent, 0.4 * fade, 1), ALWAYS);
    }
    for (const [id, strength] of [[hovered, 0.35], [selected, 1]]) {
      if (!id || !plan.lots.has(id)) continue;
      const lot = lotOf(id), r = lot.kind === "release" || lot.kind === "dependency" ? 0.71 : 0.5, w = 0.05, y = 0.025;
      const offset = id === selected && !still ? 0.03 * Math.sin(time * 5) : 0;
      const rx = (lot.hall ? lot.hall.width / 2 : r) + offset, rz = (lot.hall ? lot.hall.depth / 2 : r) + offset;
      const col = c(T.accent, strength, 1);
      flat(dynSolid, lot.x - rx, lot.z - rz, lot.x + rx, lot.z - rz + w, y, col, ALWAYS);
      flat(dynSolid, lot.x - rx, lot.z + rz - w, lot.x + rx, lot.z + rz, y, col, ALWAYS);
      flat(dynSolid, lot.x - rx, lot.z - rz, lot.x - rx + w, lot.z + rz, y, col, ALWAYS);
      flat(dynSolid, lot.x + rx - w, lot.z - rz, lot.x + rx, lot.z + rz, y, col, ALWAYS);
    }
    for (const [lot, strength] of [[hoverLot, 0.45], [menuLot, 0.8]]) {
      if (!lot) continue;
      const r = 0.48, w = 0.05, y = 0.03, glow = still ? 1 : 0.75 + 0.25 * Math.sin(time * 5);
      flat(dynAlpha, lot.x - r, lot.z - r, lot.x + r, lot.z + r, 0.02, c(T.accent, 0.3 * strength * glow, 1), ALWAYS);
      const col = c(T.accent, strength, 1);
      flat(dynSolid, lot.x - r, lot.z - r, lot.x + r, lot.z - r + w, y, col, ALWAYS);
      flat(dynSolid, lot.x - r, lot.z + r - w, lot.x + r, lot.z + r, y, col, ALWAYS);
      flat(dynSolid, lot.x - r, lot.z - r, lot.x - r + w, lot.z + r, y, col, ALWAYS);
      flat(dynSolid, lot.x + r - w, lot.z - r, lot.x + r, lot.z + r, y, col, ALWAYS);
    }
    // NPCs: interpolate between the last two fixed simulation steps so motion stays smooth at any frame rate.
    npcAt.clear();
    if (islands?.overview) return;
    const t = still ? 1 : world.alpha;
    for (const n of visibleNpcs()) {
      // Walkers keep to their side of the road; a seated NPC (a coding agent on its issue's plot) sits in the middle
      // of the tile, lower, on a cushion in the agent colour.
      const seed = hash(n.id), side = n.seated ? 0 : 0.18, ox = n.dz ? side : 0, oz = n.dx ? side : 0;
      const x = n.px + (n.x - n.px) * t + ox, z = n.pz + (n.z - n.pz) * t + oz;
      const hop = still || !n.walking ? 0 : Math.abs(Math.sin(time * 7 + seed * 9)) * 0.03;
      if (n.seated && !n.error) flat(dynAlpha, x - 0.16, z - 0.16, x + 0.16, z + 0.16, 0.035, c(T.agent, 0.55), ALWAYS);
      else flat(dynAlpha, x - 0.1, z - 0.1, x + 0.1, z + 0.1, 0.03, c(n.error ? T.fail : [0, 0, 0], 0.3), ALWAYS);
      const y = (n.seated ? 0.24 : 0.3) + hop;
      if (!n.person.photo) addSprite(b, ATLAS_SLOTS.indexOf(n.person.avatar), x, y, z, Math.max(0.26, 11 / camera.k), ALWAYS);
      if (n.carrying) {
        const { output } = n.carrying, h = y + Math.max(0.41, 17 / camera.k);
        const memory = MEMORY_TOOLS.includes(output);
        if (memory) {
          box(dynSolid, x - 0.13, h - 0.08, z - 0.1, x + 0.13, h + 0.08, z + 0.1, c(mix(T.info, T.idle, 0.45), 1, 0.25), ALWAYS);
          flat(dynSolid, x - 0.09, z + 0.06, x + 0.09, z + 0.1, h + 0.082, c(T.info, 1, 1), ALWAYS);
        } else box(dynSolid, x - 0.13, h - 0.13, z - 0.13, x + 0.13, h + 0.13, z + 0.13, c(output === "session" ? T.agent : T[OUTPUTS[output][2]], 1, 1), ALWAYS);
        const badge = output === "session" ? "copilot" : `${memory ? "do" : "out"}:${output}`;
        addSprite(b, ATLAS_SLOTS.indexOf(badge), x, h + Math.max(0.29, 12 / camera.k), z, Math.max(0.22, 10 / camera.k), ALWAYS);
      }
      npcAt.set(n.id, { x, y, z });
    }
  }
  const growthAlpha = t0 => t0 < -100 ? 1 : clamp((clock() - t0 - 0.6) / 0.3, 0, 1);
  function addSprite(b, cell, x, y, z, s, t0) {
    if (spriteCount + 6 > spriteData.length / 6) { const d = new Float32Array(spriteData.length * 2); d.set(spriteData); spriteData = d; }
    // Sprites appear once their building has grown in.
    const alpha = growthAlpha(t0);
    if (alpha <= 0) return;
    const u0 = (cell % ATLAS_COLS) / ATLAS_COLS, u1 = u0 + 1 / ATLAS_COLS;
    const v0 = Math.floor(cell / ATLAS_COLS) / ATLAS_ROWS, v1 = v0 + 1 / ATLAS_ROWS;
    const corner = (sx, sy) => [x + (b.right[0] * sx + b.up[0] * sy) * s, y + b.up[1] * sy * s, z + (b.right[2] * sx + b.up[2] * sy) * s];
    const verts = [[-1, -1, u0, v1], [1, -1, u1, v1], [1, 1, u1, v0], [-1, -1, u0, v1], [1, 1, u1, v0], [-1, 1, u0, v0]];
    for (const [sx, sy, u, v] of verts) {
      const p = corner(sx, sy), o = spriteCount * 6;
      spriteData[o] = p[0]; spriteData[o + 1] = p[1]; spriteData[o + 2] = p[2]; spriteData[o + 3] = u; spriteData[o + 4] = v; spriteData[o + 5] = alpha;
      spriteCount++;
    }
  }

  // ----- drawing -----
  let triangles = 0;
  function bindMesh() {
    const F = 4, a = prog.a;
    gl.enableVertexAttribArray(a.aPos); gl.vertexAttribPointer(a.aPos, 3, gl.FLOAT, false, STRIDE * F, 0);
    gl.enableVertexAttribArray(a.aNor); gl.vertexAttribPointer(a.aNor, 3, gl.FLOAT, false, STRIDE * F, 3 * F);
    gl.enableVertexAttribArray(a.aCol); gl.vertexAttribPointer(a.aCol, 4, gl.FLOAT, false, STRIDE * F, 6 * F);
    gl.enableVertexAttribArray(a.aGlow); gl.vertexAttribPointer(a.aGlow, 1, gl.FLOAT, false, STRIDE * F, 10 * F);
    gl.enableVertexAttribArray(a.aBorn); gl.vertexAttribPointer(a.aBorn, 1, gl.FLOAT, false, STRIDE * F, 11 * F);
  }
  let staticDirty = true;
  function uploadStatic() {
    for (const [name, buf] of Object.entries({ staticSolid, staticAlpha, staticLines })) {
      gl.bindBuffer(gl.ARRAY_BUFFER, glBuffers[name]); gl.bufferData(gl.ARRAY_BUFFER, buf.view(), gl.STATIC_DRAW);
    }
    staticDirty = false;
  }
  function render() {
    frame = 0;
    if (destroyed) return;
    const now = clock(), still = reducedMotion();
    if (motion) {
      const p = clamp((now - motion.at) / motion.duration, 0, 1), s = p * p * (3 - 2 * p);
      for (const key of ["x", "z", "k", "yaw"]) camera[key] = motion.from[key] + (motion.to[key] - motion.from[key]) * s;
      if (p >= 1) motion = null;
    }
    if (!manual && !paused && active && !still) { const dt = Math.min(0.1, now - (lastTick || now)); simTime += dt; world.advance(dt); }
    lastTick = now;
    draw(now, still);
    tickTicker(now, still);
    if (world.version !== seenVersion) sync();
    const growing = !still && [...born.values()].some(t => now - t < 1.6);
    if (!manual && !destroyed && (motion || growing || (active && !paused && !still) || flash.size || (beacon && !still))) schedule();
  }
  function advanceTime(unit, seconds) {
    if (!active) fail("time travel requires an active city");
    const end = wall + seconds;
    if (unit === "game" || (!paused && !reducedMotion())) {
      // Feed at most one tick at a time: advance() drops long frames, and events stamp their effects with clock().
      const step = world.game.step, from = wall, fraction = world.alpha;
      let elapsed = 0;
      for (let i = 1; elapsed < seconds; i++) {
        const next = Math.min(seconds, (i - fraction) * step);
        wall = from + next;
        world.advance(next - elapsed);
        elapsed = next;
      }
      simTime += seconds;
    }
    wall = end;
    win.cancelAnimationFrame(frame);
    render();
  }
  // Snapshots redraw the WebGL buffer without advancing the world or scheduling another frame.
  function draw(now, still) {
    if (!theme) theme = readTheme();
    for (const [id, trip] of voyages) {
      trip.at = still ? null : dependencyVoyage(plan.lots.get(id), simTime - trip.start);
      if (!trip.at) { voyages.delete(id); staticDirty = true; }
    }
    if (staticDirty) { buildStatic(); if (gl) uploadStatic(); else staticDirty = false; }
    buildDynamic(simTime, still);
    const b = basis();
    if (gl) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      const background = islands ? seaColor(theme) : theme.bg;
      gl.clearColor(background[0], background[1], background[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const mvp = matrix(b);
      gl.useProgram(prog.p);
      gl.uniformMatrix4fv(prog.u.uMVP, false, mvp);
      const L = [-0.42, 0.82, 0.38], ll = Math.hypot(...L); gl.uniform3f(prog.u.uLight, L[0] / ll, L[1] / ll, L[2] / ll);
      gl.uniform1f(prog.u.uTime, now);
      gl.disable(gl.BLEND); gl.depthMask(true);
      gl.bindBuffer(gl.ARRAY_BUFFER, glBuffers.staticSolid); bindMesh(); gl.drawArrays(gl.TRIANGLES, 0, staticSolid.count);
      gl.bindBuffer(gl.ARRAY_BUFFER, glBuffers.staticLines); bindMesh(); gl.drawArrays(gl.LINES, 0, staticLines.count);
      gl.bindBuffer(gl.ARRAY_BUFFER, glBuffers.dyn); gl.bufferData(gl.ARRAY_BUFFER, dynSolid.view(), gl.DYNAMIC_DRAW); bindMesh(); gl.drawArrays(gl.TRIANGLES, 0, dynSolid.count);
      if (spriteCount) {
        gl.enable(gl.BLEND);
        gl.useProgram(sprite.p); gl.uniformMatrix4fv(sprite.u.uMVP, false, mvp);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, atlasTexture); gl.uniform1i(sprite.u.uTex, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, glBuffers.sprites); gl.bufferData(gl.ARRAY_BUFFER, spriteData.subarray(0, spriteCount * 6), gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(sprite.a.aPos); gl.vertexAttribPointer(sprite.a.aPos, 3, gl.FLOAT, false, 24, 0);
        gl.enableVertexAttribArray(sprite.a.aUV); gl.vertexAttribPointer(sprite.a.aUV, 2, gl.FLOAT, false, 24, 12);
        gl.enableVertexAttribArray(sprite.a.aAlpha); gl.vertexAttribPointer(sprite.a.aAlpha, 1, gl.FLOAT, false, 24, 20);
        gl.drawArrays(gl.TRIANGLES, 0, spriteCount);
        for (const n of Object.values(sprite.a)) gl.disableVertexAttribArray(n);
        gl.useProgram(prog.p);
      }
      gl.enable(gl.BLEND); gl.depthMask(false);
      gl.bindBuffer(gl.ARRAY_BUFFER, glBuffers.staticAlpha); bindMesh(); gl.drawArrays(gl.TRIANGLES, 0, staticAlpha.count);
      gl.bindBuffer(gl.ARRAY_BUFFER, glBuffers.dyn); gl.bufferData(gl.ARRAY_BUFFER, dynAlpha.view(), gl.DYNAMIC_DRAW); bindMesh(); gl.drawArrays(gl.TRIANGLES, 0, dynAlpha.count);
      gl.depthMask(true);
      triangles = (staticSolid.count + staticAlpha.count + dynSolid.count + dynAlpha.count + spriteCount) / 3;
    }
    drawLabels(b, still);
    islands?.draw((x, z) => project(b, x, 0, z), width, height, camera.k);
    minimap?.draw();
  }
  function schedule() { if (!frame && !destroyed) frame = win.requestAnimationFrame(render); }
  // Keep remote images out of the fixed atlas and preserve origin-clean snapshot exports.
  const portraits = new WeakMap(), ownerPhotos = new Map(), boatMarkers = [];
  const ownerRadius = () => clamp(camera.k * 0.24, 11, 23);
  function loadPhoto(url) {
    const img = h("img", { alt: "", decoding: "async", referrerpolicy: "no-referrer" });
    img.crossOrigin = "anonymous";
    img.onload = schedule;
    img.src = url;
    return img;
  }
  function syncOwnerPhotos() {
    if (!gl) return;
    const urls = new Set();
    for (const { ownerAvatar } of model.entities) if (ownerAvatar) {
      urls.add(ownerAvatar);
      if (!ownerPhotos.has(ownerAvatar)) ownerPhotos.set(ownerAvatar, loadPhoto(ownerAvatar));
    }
    for (const url of ownerPhotos.keys()) if (!urls.has(url)) ownerPhotos.delete(url);
  }
  function portrait(ctx, img, p, color, r, initial = "") {
    ctx.save();
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.stroke(); ctx.clip();
    if (img.naturalWidth) {
      // Transparent organization logos often have dark lettering, even in dark mode.
      ctx.fillStyle = "#ffffff"; ctx.fill();
      ctx.drawImage(img, p.x - r, p.y - r, 2 * r, 2 * r);
    } else {
      ctx.fillStyle = hex(theme.bg); ctx.fill();
      ctx.fillStyle = color; ctx.font = `bold ${r}px ${theme.sans}`;
      ctx.fillText(initial, p.x, p.y);
    }
    ctx.restore();
  }
  function drawLabels(b, still) {
    const ctx = labels.getContext("2d");
    bars = [];
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.clearRect(0, 0, width, height);
    if (islands) {
      const tile = islandPointer && islandAt(islandPointer);
      canvas.classList.toggle("ccity-island-hit", !!tile);
      drawSlots(ctx, (x, z) => project(b, x, 0, z), theme, islands.tiles, islands.focused() || tile);
    }
    if (islands?.overview) return;
    const T = theme, fg = hex(T.fg), bg = hex(T.bg);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = `600 ${clamp(camera.k * 0.2, 9, 12)}px ${T.mono}`;
    if (camera.k >= 20) for (const d of districts) {
      const p = project(b, d.x, 0, d.z);
      ctx.save(); ctx.globalAlpha = 0.55; ctx.fillStyle = hex(T.muted);
      ctx.fillText(plan.map.districts[d.kind].toUpperCase().split("").join("\u2009"), p.x, p.y); ctx.restore();
    }
    const tag = (text, x, y, color, strong, icon) => {
      ctx.font = `${strong ? 700 : 600} ${strong ? 13 : 11}px ${strong ? T.sans : T.mono}`;
      const g = icon ? 18 : 0, w = ctx.measureText(text).width + 14 + g;
      ctx.fillStyle = bg; ctx.globalAlpha = 0.88; roundRect(ctx, x - w / 2, y - 11, w, 22, 11); ctx.fill(); ctx.globalAlpha = 1;
      ctx.strokeStyle = color; ctx.lineWidth = 1.2; ctx.stroke(); ctx.fillStyle = strong ? fg : color; ctx.fillText(text, x + g / 2, y + 0.5);
      if (icon) {
        ctx.save(); ctx.translate(x - w / 2 + 7, y - 7); ctx.scale(14 / 24, 14 / 24); ctx.fillStyle = color;
        for (const d of OCTICONS[icon]) ctx.fill(new root.Path2D(d));
        ctx.restore();
      }
    };
    const signSize = clamp(camera.k * 0.2, 9, 16);
    for (const { e, img, p, r, alpha } of boatMarkers) {
      ctx.save(); ctx.globalAlpha = alpha;
      portrait(ctx, img, p, hex(stateColor(e)), r);
      if (e.state !== "healthy") {
        const cell = ATLAS_SLOTS.indexOf(signOf(e)), size = Math.max(16, r * 1.2);
        ctx.drawImage(atlas, cell % ATLAS_COLS * ATLAS_CELL, Math.floor(cell / ATLAS_COLS) * ATLAS_CELL,
          ATLAS_CELL, ATLAS_CELL, p.x + r * 0.8 - size / 2, p.y + r * 0.65 - size / 2, size, size);
      }
      ctx.restore();
    }
    for (const e of model.entities) {
      if (e.kind === "hall") continue;
      const lot = plan.lots.get(e.id);
      if (failing(e) && e.state !== "failure") {
        // Failing checks on a PR add a "!" beside its sign, so colour is never the only cue (failed runs already show x-circle).
        const r = clamp(camera.k * 0.12, 6, 10), top = project(b, lot.x + signShift(e), signHeight(e), lot.z), x = top.x + signSize;
        ctx.beginPath(); ctx.arc(x, top.y - r * 0.6, r, 0, Math.PI * 2); ctx.fillStyle = hex(T.fail); ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = bg; ctx.stroke();
        ctx.font = `800 ${Math.round(r * 1.5)}px ${T.sans}`; ctx.fillStyle = "#ffffff"; ctx.fillText("!", x, top.y - r * 0.6 + 0.5);
      }
      const health = healthOf(e), t0 = still ? -1000 : (born.get(e.id) ?? -1000);
      const alpha = growthAlpha(t0);
      if (health != null && alpha > 0) {
        // Building health as a HUD progress bar above its sign, coloured like the walls: sound, worn, then shoddy.
        const top = project(b, lot.x + signShift(e), signHeight(e), lot.z), w = clamp(camera.k * 0.8, 22, 40), hh = 5;
        const x = top.x - w / 2, y = top.y - signSize - 4 - hh, fill = health >= 75 ? T.ok : health >= 50 ? T.warn : T.fail;
        ctx.save(); ctx.globalAlpha = alpha * 0.88; ctx.fillStyle = bg; roundRect(ctx, x - 1.5, y - 1.5, w + 3, hh + 3, 3.5); ctx.fill();
        ctx.globalAlpha = alpha; ctx.strokeStyle = hex(T.muted); ctx.lineWidth = 1; ctx.stroke();
        if (health > 0) { ctx.fillStyle = hex(fill); roundRect(ctx, x, y, Math.max(hh, w * health / 100), hh, hh / 2); ctx.fill(); }
        ctx.restore();
        bars.push({ id: e.id, health, x: top.x, y: y + hh / 2, width: w });
      }
    }
    const glow = beaconState();
    if (glow) {
      // Glowing rings ripple out on the ground around the centred item; one steady ring under reduced motion.
      const g = project(b, glow.x, 0, glow.z), base = clamp(camera.k * 0.8, 24, 80), tilt = Math.max(0.3, Math.sin(camera.pitch));
      const col = hex(T.accent), core = hex(mix(T.accent, T.light ? T.fg : [1, 1, 1], 0.35));
      ctx.save();
      // Light adds up on dark themes, so the glow reads over any building or park.
      if (!T.light) ctx.globalCompositeOperation = "lighter";
      // A soft halo under the rings.
      const halo = ctx.createRadialGradient(g.x, g.y / tilt, 0, g.x, g.y / tilt, base * 1.4);
      halo.addColorStop(0, col); halo.addColorStop(1, "transparent");
      ctx.globalAlpha = still ? 0.35 : 0.55 * (1 - glow.p); ctx.fillStyle = halo;
      ctx.setTransform(ratio, 0, 0, ratio * tilt, 0, 0); ctx.beginPath(); ctx.arc(g.x, g.y / tilt, base * 1.4, 0, Math.PI * 2); ctx.fill();
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.strokeStyle = core; ctx.shadowColor = col; ctx.shadowBlur = 24; ctx.lineWidth = 4;
      for (const q of still ? [0.4] : [0, 1, 2].map(i => glow.p * 1.6 - i * 0.3)) {
        if (q <= 0 || q >= 1) continue;
        const rx = base * (0.4 + q * 1.6);
        ctx.globalAlpha = still ? 0.9 : (1 - q) * 0.95;
        ctx.beginPath(); ctx.ellipse(g.x, g.y, rx, rx * tilt, 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }
    // Speech bubbles from NPC scripts (api.say), above the walker.
    for (const n of visibleNpcs()) {
      const at = npcAt.get(n.id);
      if (!at) continue;
      if (n.person.photo) {
        if (!portraits.has(n)) portraits.set(n, loadPhoto(n.person.photo));
        portrait(ctx, portraits.get(n), project(b, at.x, at.y, at.z), hex(T.accent), Math.max(11, camera.k * 0.26), n.person.label.slice(1, 2).toUpperCase());
      }
      if (n.speech) { const p = project(b, at.x, 0.5, at.z); tag(short(n.speech.text, 40), p.x, p.y - 34, fg); }
    }
    // The dock and the moving boat share an id, so check the pointer against the boat itself.
    if (overReleaseBoat(b, hoverPoint)) {
      const e = entityOf(boat.id), top = project(b, boat.x, RELEASE_BOAT_HEIGHT, boat.z);
      tag(short(e.label, 34), top.x, top.y - 14, hex(e.id === selected ? T.accent : T.muted), false, SIGNS[signOf(e)]?.[0]);
    }
    const tagged = chat ? new Set([...live.tasks.map(t => t.id), hovered, selected]) : [hovered, selected];
    for (const id of tagged) {
      const e = id && model.byId.get(id);
      if (!e || e.kind === "hall" || e.kind === "release") continue;
      if (e.kind === "person") { const at = npcAt.get(e.id); if (at) { const p = project(b, at.x, 0.5, at.z); tag(e.label, p.x, p.y - 10, hex(T.accent)); } continue; }
      const lot = lotOf(id), top = project(b, lot.x + signShift(e), signHeight(e), lot.z);
      const radius = ownerPhotos.get(e.ownerAvatar)?.naturalWidth ? ownerRadius() : signSize;
      tag(short(e.label, 34), top.x, top.y - radius - 14 - (healthOf(e) != null ? 10 : 0), hex(id === selected ? T.accent : T.muted), false, SIGNS[signOf(e)]?.[0]);
    }
  }
  // A building's health: a feature's (the mean of its merged floors) or a standalone pull request's; floors of a feature
  // show theirs through their walls.
  const healthOf = e => e.kind === "feature" ? e.stack?.health ?? null : e.kind === "pull" && !e.stack?.feature ? e.health ?? null : null;
  const roundRect = (ctx, x, y, w, hh, r) => { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + hh, r); ctx.arcTo(x + w, y + hh, x, y + hh, r); ctx.arcTo(x, y + hh, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); };
  const short = (s, n) => s.length > n ? `${s.slice(0, n - 1)}\u2026` : s;

  // ----- picking -----
  function hull(points) {
    points.sort((a, b) => a.x - b.x || a.y - b.y);
    const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x), lower = [], upper = [];
    for (const p of points) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
    for (const p of points.slice().reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
    return lower.slice(0, -1).concat(upper.slice(0, -1));
  }
  function inside(poly, x, y) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      if ((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) < 0) return false;
    }
    return poly.length > 2;
  }
  function hitSpan(b, x, y, lot, [y0, y1], rx, rz) {
    const corners = [];
    for (const cx of [lot.x - rx, lot.x + rx]) for (const cz of [lot.z - rz, lot.z + rz]) for (const cy of [y0, y1]) corners.push(project(b, cx, cy, cz));
    return inside(hull(corners), x, y);
  }
  const overReleaseBoat = (b, p) => !!(boat && p && hitSpan(b, p.x, p.y, boat, [0, RELEASE_BOAT_HEIGHT], RELEASE_BOAT_RX, RELEASE_BOAT_RZ));
  function pick(x, y, b = basis()) {
    for (const { e, p, r, alpha } of boatMarkers) {
      if (alpha && model.byId.has(e.id) && Math.hypot(p.x - x, p.y - y) <= r) return e.id;
    }
    for (const [id, at] of npcAt) {
      if (!model.byId.has(id)) continue;
      const p = project(b, at.x, 0.3, at.z);
      if (Math.hypot(p.x - x, p.y - y) < Math.max(11, camera.k * 0.28)) return id;
    }
    let best = null, depth = Infinity;
    function consider(lot, spans, rx, rz) {
      // A feature's floors share its lot: each is picked by its own storey.
      const hit = spans.find(span => hitSpan(b, x, y, lot, span, rx, rz));
      if (!hit) return;
      const d = project(b, lot.x, (hit[0] + hit[1]) / 2, lot.z).depth;
      if (d < depth) { depth = d; best = lot.id; }
    }
    if (boat && model.byId.has(boat.id)) consider(boat, [[0, RELEASE_BOAT_HEIGHT]], RELEASE_BOAT_RX, RELEASE_BOAT_RZ);
    for (const e of model.entities) {
      const lot = lotOf(e.id);
      if (e.kind === "hall") {
        const { width, depth, eaves, height, tower } = lot.hall;
        const sign = project(b, lot.x, signHeight(e, lot), lot.z);
        if (Math.hypot(sign.x - x, sign.y - y) <= Math.max(10, camera.k * 0.23)) return e.id;
        consider(lot, [[0, eaves]], width * 0.41, depth * 0.41);
        consider(lot, [[eaves, height]], tower, tower);
        continue;
      }
      const spans = spansOf(e);
      if (e.kind === "agent") spans[0][1] += 0.35;
      if (e.kind === "dependency") {
        const cross = Math.abs(Math.cos(lot.angle ?? Math.PI / 2)), along = Math.abs(Math.sin(lot.angle ?? Math.PI / 2));
        consider(lot, spans, 0.68 * cross + 0.31 * along, 0.68 * along + 0.31 * cross);
      } else consider(lot, spans, e.kind === "release" ? 0.68 : 0.42, 0.42);
    }
    return best;
  }

  // ----- HUD -----
  const swatch = color => h("span", { class: "ccity-dot", style: `background:${color}` });
  // The mascot photo in a ring of its role colour (Mona maintainer blue, Ducky contributor green), as in the aw kit.
  const face = name => h("img", { class: "ccity-face", alt: "", src: new URL(AVATAR_FILES[name], assetBase).href, style: `border-color:${hex(name === "mona" ? theme.info : theme.ok)}` });
  // A mascot (Mona, Ducky) or a coding agent's engine (Copilot, Claude, ...) by name.
  const who = name => ENGINE_NAMES[name] || (name === "mona" ? "Mona" : "Ducky");
  const STATE_TEXT = { success: "passing", failure: "failing", running: "running", pending: "pending" };
  const stateText = e => e.kind === "hall" ? STATE_TEXT[e.state] : e.closeReason ? `closed as ${e.closeReason}` : e.state;
  function describe(e) {
    const ref = e.ref && e.ref !== e.label ? ` ${e.ref}` : "";
    if (e.kind === "person") return `${who(e.avatar)} (${e.label})${e.visits.length ? `, working on ${e.visits.length} lot${e.visits.length === 1 ? "" : "s"}` : ""}`;
    if (e.kind === "hall") return `${model.name}: CI ${stateText(e)} on ${e.label}`;
    if (e.sessionPrompt) return `Simulated Copilot session: ${e.label}, ${e.state === "success" ? "completed" : e.state}`;
    if (e.lab) return `Copilot cloud ${e.label}`;
    let s = `${KIND_NAMES[e.kind]}${ref} ${e.label}: ${stateText(e)}`;
    if (e.kind === "pull" && e.checks) s += `, checks ${e.checks}`;
    if (e.kind === "pull") s += `, ${architectureOf(e).label}`;
    if (e.kind === "pull" && e.stack?.conflict) s += ", merge conflict: merge the constructions below first";
    else if (e.kind === "pull" && e.stack?.blocked) s += ", awaiting approval";
    if (e.kind === "pull" && e.health != null) s += `, health ${e.health}`;
    if (e.kind === "feature") s += `, ${e.stack.merged} of ${e.stack.floors.length} floors occupied${e.stack.blocked ? `, ${e.stack.blocked} blocked` : ""}`;
    if (e.kind === "feature" && e.stack.health != null) s += `, health ${e.stack.health}`;
    if (e.kind === "agent") s += `, ${ENGINE_NAMES[e.engine]}${e.farm ? ", farm" : ""}`;
    if (e.kind === "agent" && e.workflow.tools.some(t => MEMORY_TOOLS.includes(t))) s += `, memory ${e.memory} of ${MAX_MEMORY}`;
    if (e.kind === "memory") s += `, ${e.files.length} file${e.files.length === 1 ? "" : "s"}${e.agents.length ? `, written by ${e.agents.length} workflow${e.agents.length === 1 ? "" : "s"}` : ""}`;
    if (e.kind === "queue") s += `, ${e.count} items`;
    if (e.kind === "deployment") s += ", stadium";
    if (e.kind === "dependency") s += `${e.version ? ` ${e.version}` : ""}${e.state === "outdated" && e.latest ? `, update to ${e.latest}` : ""}${e.severity ? `, ${e.severity} severity` : ""}`;
    return s;
  }
  // Vital signs that list buildings: clicking one opens a picker of them (openPick).
  const VITALS = {
    issues: { heading: "Open issues", items: () => model.entities.filter(e => e.kind === "issue" && e.state === "open") },
    pulls: { heading: "Open pull requests", items: () => model.entities.filter(e => e.kind === "pull" && (e.state === "open" || e.state === "draft")) },
    merged: { heading: "Merged pull requests", items: () => model.entities.filter(e => e.kind === "pull" && e.state === "merged") },
    features: { heading: "Features", items: () => model.entities.filter(e => e.kind === "feature") },
    blocked: { heading: "Blocked pull requests", items: () => model.entities.filter(e => e.kind === "pull" && e.stack?.blocked) },
    running: { heading: "Builds running", items: () => model.entities.filter(e => e.kind === "run" && e.state === "running") },
    failing: { heading: "Failing builds", items: () => model.entities.filter(e => e.kind === "run" && e.state === "failure") },
    deployments: { heading: "Deployments", items: () => model.entities.filter(e => e.kind === "deployment") },
    releases: { heading: "Shipyard releases", items: () => model.entities.filter(e => e.kind === "release") },
    agents: { get heading() { return model.entities.some(e => e.lab) ? "Agents" : "Agentic workflows"; },
      items: () => model.entities.filter(e => e.kind === "agent").sort((a, b) => Number(b.state === "running") - Number(a.state === "running")) },
    dependencies: { heading: "Dependencies", items: () => model.entities.filter(e => e.kind === "dependency") },
    memories: { heading: "Repo memory", items: () => model.entities.filter(e => e.kind === "memory") },
    queues: { heading: "Work queues", items: () => model.entities.filter(e => e.kind === "queue") },
    alerts: { heading: "Dependabot alerts", items: () => model.entities.filter(e => e.kind === "dependency" && e.state === "alert") },
    people: { heading: "People", items: () => model.people.filter(p => model.byId.has(p.id)) },
    // Operational searches without a chip, for Clover's /clover skill.
    checksFailing: { heading: "Pull requests with failing checks", items: () => openPulls().filter(e => e.checks === "failure") },
    checksRunning: { heading: "Pull requests with checks in progress", items: () => openPulls().filter(e => e.checks === "running" || e.checks === "pending") },
    changesRequested: { heading: "Pull requests with changes requested", items: () => openPulls().filter(e => e.review === "changes") },
    awaitingReview: { heading: "Pull requests awaiting review", items: () => openPulls().filter(e => e.state === "open" && e.review === "pending") },
    drafts: { heading: "Draft pull requests", items: () => model.entities.filter(e => e.kind === "pull" && e.state === "draft") },
    conflicts: { heading: "Pull requests with merge conflicts", items: () => openPulls().filter(e => e.stack?.conflict) },
    agentsRunning: { heading: "Running agentic workflows", items: () => model.entities.filter(e => e.kind === "agent" && e.state === "running") },
    agentsFailing: { heading: "Failing agentic workflows", items: () => model.entities.filter(e => e.kind === "agent" && e.state === "failure") },
    outdated: { heading: "Outdated dependencies", items: () => model.entities.filter(e => e.kind === "dependency" && e.state === "outdated") },
    closedIssues: { heading: "Closed issues", items: () => model.entities.filter(e => e.kind === "issue" && e.state !== "open") },
  };
  function openPulls() { return model.entities.filter(e => e.kind === "pull" && (e.state === "open" || e.state === "draft")); }
  // Chips are keyed and only redrawn when their content changes: economy ticks refresh the stats often, and replacing a
  // vital sign's button between press and release would swallow the click.
  const chips = new Map();
  const chip = (icon, color, value, text, title, pick, key = pick || icon) => {
    const pickable = !!pick && VITALS[pick].items().length > 0;
    let c = chips.get(key);
    if (!c || c.pickable !== pickable) {
      const el = pickable ? h("button", { type: "button", class: "ccity-chip", "data-pick": pick, "aria-haspopup": "dialog" }) : h("span", { class: "ccity-chip", role: "listitem" });
      if (pickable) el.addEventListener("click", () => { if (pickKey === pick) closePick(); else openPick(pick); });
      c = { pickable, el, item: pickable ? h("span", { class: "ccity-chip-item", role: "listitem" }, el) : el, sig: null };
      chips.set(key, c);
    }
    const sig = `${typeof icon === "string" ? icon : key}|${color}|${value}|${text}|${theme?.info}|${theme?.ok}`;
    if (c.sig !== sig) {
      c.sig = sig;
      c.el.replaceChildren(typeof icon === "string" ? octicon(icon, color) : icon, h("b", {}, String(value)), h("span", { class: "ccity-chip-label" }, text));
    }
    c.el.title = [text, title, pickable && "Choose one to centre the view on it"].filter(Boolean).join(". ");
    if (pickable) c.el.setAttribute("aria-expanded", String(pickKey === pick));
    return c.item;
  };
  // The AI Credits economy: this month's budget left, the game calendar and the Value adopted outputs earned.
  // In a live city GitHub API budgets replace simulated credits.
  function economyChips(T) {
    if (live) return Object.entries(world.rateLimits ?? {}).map(([key, b]) => {
      const name = key === "rest" ? "REST" : "GraphQL";
      return chip("zap", hex(b.low ? T.fail : T.accent), `${b.remaining}/${b.limit}`, name,
        `GitHub ${name} ${key === "rest" ? "requests" : "points"} left; resets at ${new Date(b.reset * 1000).toLocaleTimeString()}`, null, key);
    });
    const e = world.economy?.();
    if (!e) return [];
    const low = e.broken || e.wallet < e.budget * 0.1, stalled = Object.values(e.factories).filter(f => f.stalled).length;
    return [
      chip("credit-card", hex(low ? T.fail : T.accent), `${e.broken ? "! " : ""}${Math.floor(e.wallet)}/${e.budget}`, e.broken ? "AIC: broken" : `AIC${stalled ? ` (${stalled} stalled)` : ""}`,
        `AI Credits left this month (1 AIC = $0.01)${e.broken ? ": the budget ran out, every agent factory is broken until next month" : ""}`),
      chip("calendar", hex(T.idle), `${e.day}/${e.days}`, `month ${e.month}`, `Game day ${e.day} of ${e.days} (a day is ${e.dayLength} s); the budget refills each month`),
      chip("trophy", hex(T.done), e.value, "value", "Value: coins earned by adopted agent outputs"),
    ];
  }
  function refreshStats(T = theme || readTheme(), s = summarize(model)) {
    const focused = stats.contains(doc.activeElement) ? doc.activeElement.dataset.pick : null;
    const pools = VITALS.queues.items();
    const items = [
      ...(liveChip ? [liveChip] : []),
      chip("issue-opened", hex(T.open), s.openIssues, "open issues", "", "issues"),
      chip("git-pull-request", hex(T.open), s.openPulls + s.drafts, `PRs${s.drafts ? ` (${s.drafts} draft)` : ""}`, "", "pulls"),
      chip("git-merge", hex(T.done), s.merged, "merged", "", "merged"),
      ...(s.features ? [chip("stack", hex(T.info), s.features, "features", "", "features")] : []),
      ...(s.blocked ? [chip("circle-slash", hex(T.warn), s.blocked, "blocked PRs", "Open pull requests awaiting approval or earlier constructions to merge", "blocked")] : []),
      chip("sync", hex(T.run), s.running, "builds running", "", "running"),
      chip("x-circle", hex(T.fail), s.failing, `${s.failing ? "! " : ""}failing`, "", "failing"),
      ...(s.deployments ? [chip("rocket", hex(T.info), s.deployments, "deployments", "Stadiums: deployment environments", "deployments")] : []),
      ...(s.releases ? [chip("tag", hex(T.ok), s.releases, "releases", "Shipyard: GitHub releases", "releases")] : []),
      chip("agent", hex(T.agent), `${s.activeAgents}/${s.agents}`, "agents active", "", "agents"),
      ...(pools.length ? [chip("stack", hex(T.warn), pools.reduce((n, q) => n + q.count, 0), "waiting", "Work queues", "queues")] : []),
      ...(s.dependencies ? [chip("package", hex(s.outdated ? T.warn : T.ok), s.dependencies, `dependencies${s.outdated ? ` (${s.outdated} outdated)` : ""}`, "Docked boats: the repository's dependencies", "dependencies")] : []),
      ...(s.memories ? [chip("database", hex(T.info), s.memories, "repo memory", "Data centers: the branches agentic workflows keep repo memory on", "memories")] : []),
      ...(s.alerts ? [chip("zap", hex(T.fail), s.alerts, "! Dependabot alerts", "Sinking boats: dependencies with a Dependabot alert", "alerts")] : []),
      chip(h("span", { class: "ccity-icons" }, face("mona"), face("ducky")), "", s.people, "people", "", "people"),
      ...economyChips(T)];
    if (items.length === stats.children.length && items.every((el, i) => el === stats.children[i])) return;
    stats.replaceChildren(...items);
    if (focused) stats.querySelector(`[data-pick="${focused}"]`)?.focus({ preventScroll: true });
  }
  const starButton = h("button", { class: "ccity-chip ccity-stars", type: "button" });
  let simulatedStar = null, starring = false, refreshHallDetails = null;
  const starCount = () => model.stars + (!live && simulatedStar === model.name ? 1 : 0);
  function refreshStars() {
    starButton.hidden = model.stars == null;
    if (model.stars == null) return;
    const starred = live ? live.starred : simulatedStar === model.name;
    const count = starCount();
    const label = count === 1 ? "Star" : "Stars";
    const total = `${count.toLocaleString()} ${label.toLowerCase()}`;
    const action = starred ? "Unstar" : "Star";
    starButton.disabled = live ? live.mode !== "write" || inRoom() || typeof starred !== "boolean" : !!(options.playlist || world.live);
    starButton.setAttribute("aria-pressed", String(!!starred));
    starButton.setAttribute("aria-disabled", String(starButton.disabled || starring));
    starButton.title = starButton.disabled ? `${total} (read only)` : `${action} ${model.name}${live ? " on GitHub" : " in this simulation"}: ${total}`;
    starButton.setAttribute("aria-label", starButton.title);
    starButton.replaceChildren(octicon("star-fill", "currentColor"), h("b", {}, STAR_COUNT.format(count).replace("K", "k")), starred ? " Starred" : ` ${label}`);
  }
  on(starButton, "click", async () => {
    if (starring || starButton.disabled || model.stars == null) return;
    if (!live) {
      simulatedStar = simulatedStar === model.name ? null : model.name;
      refreshStars();
      return;
    }
    const starred = !live.starred;
    starring = true; refreshStars();
    try {
      const result = await writeLive(starred ? "add your star" : "remove your star", { type: "repo.star", starred });
      if (result) announceText(`${starred ? "Starred" : "Unstarred"} ${live.repo} on GitHub.`);
    } catch (err) {
      announceText(`GitHub said no: ${err.message}`);
      if (details.contains(starButton)) details.querySelector("[role=status]").textContent = info.textContent;
    } finally { starring = false; refreshStars(); }
  });
  function refreshHud() {
    const T = theme || readTheme(), s = summarize(model);
    refreshStars();
    if (details.open) refreshHallDetails?.();
    if (tooltipTarget === canvas && (hovered === HALL || tooltipPreview || model.byId.get(hovered)?.kind === "deployment")) showTooltip(hovered, tooltipPoint);
    refreshStats(T, s);
    if (pickKey && !renderPick()) closePick(false);
    const row = (icons, text, feature) => features[feature] === false ? null : h("li", {}, h("span", { class: "ccity-icons" }, ...icons.map(([name, color]) => name ? octicon(name, hex(color)) : swatch(hex(color)))), text);
    legend.replaceChildren(h("summary", {}, "Legend"), h("ul", {},
      row([["clock", T.idle], ["sync", T.run], ["check-circle", T.ok], ["x-circle", T.fail]], `${hallName()}: default-branch CI (click for repository stars and details)`),
      row([["issue-opened", T.open], ["issue-closed", T.done], ["circle-slash", T.idle]], `Issue plot: open, completed or not planned${editingIssues ? " (click to edit)" : ""}`, "issues"),
      row([["stack", T.idle], ["tools", T.run], ["circle-slash", T.warn], ["package", T.done]], "Feature: architectural constructions stacked on supporting platforms in dependency order", "features"),
      row([["git-pull-request-draft", T.idle], ["git-pull-request", T.open], ["git-merge", T.done], ["git-pull-request-closed", T.fail]], "PR: a basic structure or famous landmark (beams = draft, crane = open, lit = merged, rubble = closed); select one to see its model", "pulls"),
      row([["circle-slash", T.warn]], "Barrier tape: an open pull request awaiting a developer's approval blocks its building", "pulls"),
      row([["x-circle", T.fail]], "Red cross: merge conflict; merge the constructions below first", "pulls"),
      row([[null, T.ok], [null, T.warn], [null, T.fail]], "Health: a bar over each building fills with its health; a shoddy floor's walls redden, its windows go dark and it cracks", "pulls"),
      row([["clock", T.idle], ["sync", T.run], ["check-circle", T.ok], ["x-circle", T.fail]], `Factory: Actions run (smoke = in progress)${actionsTable ? (drafts ? " (click to edit its workflow file)" : live ? " (click to view its workflow)" : " (click to craft and dispatch its workflow)") : ""}`, "runs"),
      row([["sync", T.run], ["rocket", T.ok], ["x-circle", T.fail]], "Stadium: deployment environment (running, deployed or failed)", "deployments"),
      row([["tag", T.ok], ["hourglass", T.run]], "Shipyard: release or prerelease, one crate per asset up to four", "releases"),
      row([["agent", T.agent]], `Agent factory: agentic workflow with its engine mark; the intake shows the trigger, roof units the tools and docks the safe outputs${agentTable ? (drafts ? " (click to edit its workflow file)" : live ? " (click to view its workflow)" : " (click to edit)") : ""}`, "agents"),
      row([["clock", T.run], ["agent", T.agent]], "Farm: a daily agentic workflow that creates issues or pull requests", "agents"),
      row([["package", T.ok], ["hourglass", T.warn], ["zap", T.fail]], "Docked boat: dependency (hourglass = outdated, sinking and leaking oil = Dependabot alert). Updated boats sail out and back.", "dependencies"),
      row([["database", T.info]], "Data center: repo memory stored on a workflow's memory branch", "memories"),
      row([["stack", T.warn]], "Crate stack: work queue, one crate per waiting item up to six", "queues"),
      ...(!live && (permit || agentTable || simChat) ? [row([[null, T.accent]], "Empty lot: hover to highlight it, click (or B) to open the build menu")] : []),
      ...(simChat ? [row([["copilot", T.agent]], "R&D lab: start a simulated agent session on any empty lot. Click the lab to chat.")] : []),
      ...(chat ? [row([[null, T.agent]], "Empty lot: click or press B to start a Copilot cloud session. Click R&D to chat.")] : []),
      ...(features.people === false ? [] : [h("li", {}, h("span", { class: "ccity-icons" }, face("mona"), face("ducky")), "Mona and Ducky: people (mascots, not real users)") ])));
    const groups = [["hall", hallName()], ["feature", "Features"], ["issue", "Issues"], ["pull", "Pull requests"], ["run", "Actions runs"], ["deployment", "Deployments"], ["release", VITALS.releases.heading], ["agent", VITALS.agents.heading], ["queue", "Work queues"], ["dependency", "Dependencies"], ["person", "People"]];
    list.replaceChildren(...groups.flatMap(([kind, heading]) => {
      const items = kind === "person" ? model.people : model.entities.filter(e => e.kind === kind);
      if (!items.length) return [];
      return [h("h3", {}, heading), ...items.map(e => {
        const b = h("button", { type: "button", "aria-pressed": String(e.id === selected), "data-id": e.id }, describe(e));
        b.addEventListener("click", event => { if (inspecting(event)) showDetails(e); else { select(e.id, true); edit(e); } });
        b.addEventListener("focus", () => { const r = b.getBoundingClientRect(); showTooltip(e.id, { x: r.right, y: r.top }, b); });
        b.addEventListener("blur", () => { if (tooltipTarget === b) hideTooltip(); });
        return b;
      })];
    }));
    tickerIndex = Math.max(0, model.events.length - 1); tickerAt = 0; tickTicker(clock(), true); refreshLink();
  }
  function tickTicker(now, still) {
    const events = model.events;
    ticker.hidden = !events.length;
    if (!events.length) return;
    if (!still && active && !paused && now - tickerAt > 6) { tickerIndex = (tickerIndex + 1) % events.length; tickerAt = now; }
    else if (tickerAt && now - tickerAt <= 6 && ticker.dataset.index === String(tickerIndex)) return;
    if (!tickerAt) tickerAt = now;
    const e = events[tickerIndex];
    ticker.dataset.index = String(tickerIndex);
    ticker.replaceChildren(h("b", {}, "Advisor"), e.time ? `${e.time} \u00B7 ${e.text}` : e.text);
  }
  function announceText(text) { info.textContent = text; }
  function hideTooltip() {
    tooltip.hidden = true; tooltipTarget?.removeAttribute("aria-describedby"); tooltipTarget = null;
    tooltipPreview?.remove(); tooltipPreview = null;
  }
  function itemFields(e) {
    const fields = [];
    if (e.kind === "person") { fields.push([ENGINE_NAMES[e.avatar] ? "Coding agent" : "Mascot", who(e.avatar)]); fields.push(["Visits", e.visits.map(v => model.byId.get(v)?.label || v).join(", ") || "Central plaza"]); }
    else if (e.kind === "hall") fields.push(["Default branch", e.label], ["CI", stateText(e)]);
    else fields.push([e.kind === "run" || e.kind === "deployment" || e.kind === "agent" ? "Status" : "State", stateText(e)]);
    if (e.kind === "deployment") {
      fields.push(["Environment", e.environment]);
      if (links && e.url) fields.push(["Site", new URL(e.url).host]);
    }
    if (e.kind === "release") {
      if (e.publishedAt) fields.push(["Published", e.publishedAt]);
      fields.push(["Assets", String(e.assets)]);
    }
    const npc = e.kind === "person" && world.npc(e.id);
    if (npc) {
      fields.push(["Script", npc.script]);
      if (npc.seated) fields.push(["Sitting on", model.byId.get(npc.seated)?.label || npc.seated]);
      if (npc.error) fields.push(["Error", short(npc.error, 80)]);
    }
    if (e.kind === "issue") {
      if (e.labels.length) fields.push(["Labels", e.labels.join(", ")]);
      if (e.assignee) fields.push(["Assignee", who(e.assignee)]);
      const seated = world.npcs.filter(n => n.seated === e.id);
      if (seated.length) fields.push(["Agent", seated.map(n => n.person.label).join(", ")]);
    }
    if (e.kind === "pull") {
      if (e.checks) fields.push(["Checks", e.checks]);
      if (e.review) fields.push(["Review", e.review]);
      if (e.health != null) fields.push(["Health", `${e.health}/100`]);
      if (e.stack?.feature) fields.push(["Feature", `${model.byId.get(e.stack.feature).label}${e.stack.floor >= 0 ? `, floor ${e.stack.floor + 1}` : ", broke out"}`]);
      if (e.stack?.conflict) fields.push(["Merge conflict", "merge the constructions below first"]);
      else if (e.stack?.blocked) fields.push(["Blocked", "awaiting a developer's approval"]);
      else if (e.stack?.ready) fields.push(["Ready", "approved, can merge"]);
      fields.push(["Size", `${e.size.toLocaleString()} lines`]);
      if (e.author) fields.push(["Author", who(e.author)]);
      if (e.closes) fields.push(["Closes", model.byId.get(e.closes).label]);
    }
    if (e.kind === "feature") {
      const st = e.stack;
      fields.push(["Floors", `${st.merged} occupied, ${st.open} open, ${st.draft} draft${st.closed ? `, ${st.closed} broke out` : ""}`]);
      if (st.blocked) fields.push(["Blocked", `${st.blocked} PR${st.blocked === 1 ? "" : "s"} awaiting approval or earlier merges`]);
      if (st.health != null) fields.push(["Health", `${st.health}/100`]);
    }
    if (e.lab) fields.push(["Facility", e.sessionPrompt ? "Simulated Copilot R&D" : "Copilot cloud R&D"]);
    else if (e.kind === "agent") {
      fields.push(["Engine", ENGINE_NAMES[e.engine]], ["Trigger", TRIGGERS[e.workflow.on][0]]);
      if (e.workflow.tools.length) fields.push(["Tools", e.workflow.tools.map(t => TOOLS[t][0]).join(", ")]);
      const kept = e.workflow.tools.filter(t => MEMORY_TOOLS.includes(t));
      if (kept.length) fields.push(["Memory", `${e.memory} of ${MAX_MEMORY} entries in ${kept.map(t => TOOLS[t][0].toLowerCase()).join(" and ")}`]);
      fields.push(["Outputs", e.workflow.outputs.map(o => OUTPUTS[o][0]).join(", ") || "none"]);
    }
    if (e.kind === "memory") {
      fields.push(["Branch", e.branch], ["Files", String(e.files.length)]);
      fields.push(["Written by", e.agents.map(id => model.byId.get(id)?.label || id).join(", ") || "no workflow in this city"]);
    }
    if (e.kind === "queue") fields.push(["Waiting", String(e.count)]);
    if (e.kind === "dependency") {
      if (e.upstream) fields.push(["Upstream", e.upstream]);
      if (e.ecosystem) fields.push(["Ecosystem", e.ecosystem]);
      if (e.version) fields.push(["Version", e.version]);
      if (e.latest && e.latest !== e.version) fields.push(["Latest", e.latest]);
      if (e.state === "alert") fields.push(["Dependabot", `${e.severity || "alert"}${e.severity ? " severity" : ""}: update it`]);
      else if (e.state === "outdated") fields.push(["Update", "Newer version available"]);
    }
    // A live run's jobs are GitHub's, not the simulation's, so it shows only its real workflow's triggers.
    if (e.kind === "run" && e.workflow) {
      fields.push(...(live ? [] : [["Jobs", e.workflow.jobs.map(j => j.id).join(", ")]]), ["On", e.workflow.on.join(", ")]);
    }
    if ((e.kind === "run" || e.kind === "agent") && e.for) fields.push(["For", model.byId.get(e.for).label]);
    const inflows = model.flows.filter(f => f.to === e.id).length, outflows = model.flows.filter(f => f.from === e.id).length;
    if (inflows + outflows) fields.push(["Flows", `${inflows} in / ${outflows} out`]);
    return fields;
  }
  const fieldList = fields => h("dl", {}, ...fields.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]));
  const canStartSession = e => chat && ["issue", "pull", "dependency"].includes(e?.kind);
  // A repo-memory branch's content pane: each file, the first open, its text as written (never parsed or run).
  function memoryFiles(e) {
    if (!e.files.length) return h("p", { class: "ccity-memory-empty" }, "No files yet: a successful run of a workflow using this branch commits one.");
    return h("div", { class: "ccity-memory-files", role: "list", "aria-label": `Files on ${e.branch}` },
      ...e.files.map((f, i) => h("details", { role: "listitem", open: i === 0 }, h("summary", {}, octicon("file-code", "currentColor"), f.path), h("pre", {}, f.content || "(empty)"))));
  }
  function itemRef(e) {
    if (e.kind === "hall") return e.label;
    if (e.kind === "memory") return e.branch;
    if (e.ref) return e.ref;
    // A workflow may have its latest run's URL but no run number in the feed.
    const parsed = e.url && parseRef(e.url);
    if (parsed?.kinds?.includes(e.kind) && Number.isSafeInteger(parsed.number) && parsed.number > 0) {
      return refOf({ kind: e.kind, number: parsed.number, repo: parsed.repo }, model.repo.toLowerCase());
    }
    return e.id;
  }
  function itemTitle(id) {
    const heading = h("h2", id ? { id } : {}), status = h("span", { role: "status" });
    let previous;
    function render(e, label = e.label) {
      const gh = e && itemLink(e), ref = gh?.site ? gh.text : e && itemRef(e);
      status.textContent = "";
      // Preserve keyboard focus when the model refreshes under an open editor.
      if (previous && previous.label === label && previous.ref === ref && previous.url === gh?.url) return;
      previous = { label, ref, url: gh?.url };
      if (!e) { heading.textContent = label; return; }
      const link = gh ? h("a", { href: gh.url, target: "_blank", rel: "noopener noreferrer", title: gh.fictional || gh.site ? `Open ${gh.title}` : `Open ${gh.title} on GitHub`, "--_cc-item-link": hex((theme || readTheme()).info) }, ref) : h("span", {}, ref);
      const action = gh ? (gh.fictional || gh.site ? "Copy link" : "Copy GitHub link") : "Copy item ID";
      const copy = h("button", { type: "button", title: action, "aria-label": action }, octicon("copy", "currentColor"));
      copy.addEventListener("click", () => {
        const done = ok => { if (copy.isConnected) status.textContent = ok ? "Copied!" : "Could not copy"; };
        if (win.navigator.clipboard?.writeText) win.navigator.clipboard.writeText(gh ? gh.url : ref).then(() => done(true), () => done(false));
        else done(false);
      });
      heading.replaceChildren(label === ref ? "" : `${label} `, h("span", { class: gh?.site ? "ccity-item-ref ccity-site" : "ccity-item-ref" }, link, copy));
    }
    return { heading, status, render };
  }
  function tableHeader(id, controls, ...meta) {
    const { heading, status, render } = itemTitle(id);
    const el = h("div", { class: "ccity-wf-head" }, h("div", {}, heading, meta), h("div", { class: "ccity-wf-head-end" }, status, controls));
    return { el, id, render };
  }
  function showDetails(e) {
    hideTooltip();
    refreshHallDetails = null;
    const title = itemTitle(`${tooltip.id}-title`);
    title.render(e, e.kind === "hall" ? model.name : e.label);
    const close = h("button", { type: "button", title: "Close", "aria-label": "Close" }, octicon("x", "currentColor"));
    close.addEventListener("click", () => details.close());
    details.replaceChildren(
      h("div", { class: "ccity-details-bar" }, pickIcon(e), e.kind === "hall" ? hallName() : e.lab ? "Agent session" : KIND_NAMES[e.kind], title.status, close),
      title.heading,
      ...(e.workflow?.prompt ? [h("p", {}, e.workflow.prompt)] : []),
      fieldList(itemFields(e)),
      ...(e.kind === "release" && e.notes ? [h("h3", {}, "Release notes"), h("p", {}, e.notes)] : []),
      ...(e.commentMemory ? [h("h3", {}, "Comment memory"), h("pre", {}, e.commentMemory)] : []),
      ...(e.kind === "memory" ? [memoryFiles(e)] : []));
    if (e.kind === "hall") {
      details.append(starButton);
      refreshHallDetails = () => {
        title.render(model.branch, model.name);
        details.querySelector(".ccity-details-bar .ccity-oct").replaceWith(pickIcon(model.branch));
        details.querySelector("dl").replaceWith(fieldList(itemFields(model.branch)));
      };
    }
    if (islands) details.append(...islands.links(e, () => details.close()));
    if (canStartSession(e)) {
      const start = h("button", { type: "button", class: "ccity-session" }, "New session");
      start.addEventListener("click", () => {
        const lot = nearestLot(plan.lots.get(e.id));
        if (!lot) { title.status.textContent = "No empty lot available."; return; }
        details.close();
        closePick(false);
        chat.open(lot, null, e);
      });
      details.append(start);
    }
    details.showModal();
    details.scrollTop = 0;
  }
  function showTooltip(id, point, target = canvas) {
    const e = id && model.byId.get(id);
    if (!e) { hideTooltip(); return; }
    if (tooltipTarget !== target) tooltipTarget?.removeAttribute("aria-describedby");
    tooltipTarget = target; tooltipPoint = point; target.setAttribute("aria-describedby", tooltip.id);
    const fields = itemFields(e);
    if (e.kind === "hall" && model.stars != null) fields.push(["Stars", starCount().toLocaleString()]);
    const gh = itemLink(e);
    if (gh?.fictional) fields.push(["GitHub", "fictional"]);
    else if (e.kind !== "hall" && (e.ref || (gh && !gh.site))) fields.push(["GitHub", e.ref || (gh.exact ? "linked" : gh.text)]);
    // The tooltip ignores the pointer, so it names where the item leads and how to get there: select it, then O or the toolbar link.
    const where = gh && (gh.fictional ? "fictional page" : gh.url.replace(/^https?:\/\//i, "").replace(/[?#].*$/, ""));
    const building = e.kind === "pull" ? architectureOf(e).label : e.farm ? "farm" : BUILDINGS[e.kind];
    const kind = e.kind === "hall" ? hallName() : e.sessionPrompt ? "Simulated Copilot session" : e.lab ? "Copilot cloud \u00B7 R&D facility" : `${KIND_NAMES[e.kind]} \u00B7 ${building}`;
    const hint = e.kind === "hall" ? "Click" : `${MOD}-click`;
    tooltipContent.replaceChildren(h("p", {}, kind), h("strong", {}, e.kind === "hall" ? model.name : e.kind === "person" ? who(e.avatar) : e.label),
      fieldList(fields),
      h("small", { class: "ccity-tip-gh" }, `${hint} for details${gh ? ` \u00B7 ${selected === e.id ? "O" : "Select then O"} \u2197 ${short(where, 48)}` : ""}`));
    const site = previewSites && target === canvas && gh?.site ? URL.parse(gh.url) : null;
    const previewUrl = site?.protocol === "https:" ? site.href : "";
    // Keep the live frame attached while the pointer moves over the same site.
    if ((tooltipPreview?.getAttribute("src") || "") !== previewUrl) {
      tooltipPreview?.remove();
      tooltipPreview = previewUrl ? h("iframe", { class: "ccity-tip-preview", title: `${e.label} site preview`,
        tabIndex: -1, inert: true, "aria-hidden": "true", credentialless: true, referrerPolicy: "no-referrer", allow: PREVIEW_PERMISSIONS }) : null;
      if (tooltipPreview) {
        tooltipPreview.setAttribute("sandbox", "");
        tooltipPreview.src = previewUrl;
        tooltip.append(tooltipPreview);
      }
    } else if (tooltipPreview) tooltipPreview.title = `${e.label} site preview`;
    tooltip.hidden = false;
    const rect = map.getBoundingClientRect(), sx = map.clientWidth / (rect.width || 1), sy = map.clientHeight / (rect.height || 1);
    const x = (point.x - rect.left) * sx, y = (point.y - rect.top) * sy;
    tooltip.style.left = `${clamp(x + 16, 10, Math.max(10, map.clientWidth - tooltip.offsetWidth - 10))}px`;
    tooltip.style.top = `${clamp(y + 16, 10, Math.max(10, map.clientHeight - tooltip.offsetHeight - 10))}px`;
  }
  // Items lead to their deployed site or the closest GitHub page (see linkOf). A synthetic city (host: false)
  // has no GitHub pages, so each item leads to a page that says it is fictional and where a real one would go.
  function itemLink(e) {
    if (!links || !e || e.sessionPrompt) return null;
    const t = linkOf(model, e);
    if (t && e.kind === "deployment" && t.exact) return { ...t, site: true, hint: `Open ${t.title} (O)` };
    if (t) return { ...t, site: false, hint: t.exact ? `Open ${e.ref || describe(e)} on GitHub (O)` : `Open ${t.title} on GitHub (O)` };
    if (model.host) return null;
    const name = e.ref || (e.kind === "person" ? who(e.avatar) : e.label), kind = KIND_NAMES[e.kind], repo = e.repo || model.repo;
    const url = new URL("fictional.html", assetBase);
    url.searchParams.set("kind", kind);
    url.searchParams.set("name", name);
    if (repo) {
      url.searchParams.set("repo", repo);
      const real = urlOf(e, GITHUB, repo) || linkOf({ ...model, host: GITHUB }, e)?.url;
      if (real) url.searchParams.set("real", real);
    }
    const title = `the fictional ${kind.toLowerCase()} ${name}`;
    return { url: url.href, text: name, title, exact: true, fictional: true, site: false, hint: `Open ${title} (O)` };
  }
  function linkTarget() {
    const e = selected && model.byId.get(selected);
    if (!links) return null;
    return itemLink(e) || (model.url ? { url: model.url, text: model.repo, hint: `Open ${model.repo} on GitHub` } : null);
  }
  function refreshLink() {
    const e = selected && model.byId.get(selected);
    if (mergeButton) { mergeButton.hidden = e?.kind !== "pull" || e.state !== "open"; if (!mergeButton.hidden) mergeButton.textContent = `Merge ${e.ref}`; }
    if (runButton) {
      runButton.hidden = e?.kind !== "agent" && e?.kind !== "run";
      // An Actions run dispatches only when its real workflow has the workflow_dispatch trigger.
      const why = e?.kind === "run" ? RUN_BLOCKED[world.runStatus?.(e.id)?.reason] : "";
      runButton.disabled = !!why;
      const hint = why || "Run the selected workflow on GitHub";
      runButton.title = hint; runButton.setAttribute("aria-label", hint);
    }
    const t = linkTarget();
    ghLink.hidden = !t;
    if (!t) { ghLink.removeAttribute("href"); return; }
    ghLink.href = t.url; ghLink.textContent = `${t.text} \u2197`; ghLink.title = t.hint; ghLink.setAttribute("aria-label", t.hint);
  }
  function coverOn(id) {
    const e = id && model.byId.get(id), t = e && itemLink(e);
    if (t) cover.href = t.url; else cover.removeAttribute("href");
  }
  function openSelected() {
    const t = selected && itemLink(model.byId.get(selected));
    if (!t) return false;
    win.open(t.url, "_blank", "noopener,noreferrer");
    return true;
  }
  function select(id, center = false) {
    if (id != null) {
      const e = resolveRef(model, id);
      if (!e) fail(`select: unknown id ${id}`);
      id = e.id;
    }
    selected = id;
    refreshLink();
    for (const b of list.querySelectorAll("button[data-id]")) b.setAttribute("aria-pressed", String(b.dataset.id === id));
    const e = id && model.byId.get(id);
    if (e?.kind === "release") {
      firstDock = plan.river?.docks.indexOf(id) ?? -1;
      launchAt = simTime;
    }
    announceText(e ? describe(e) : `${model.name}: ${model.entities.length - 1} buildings.`);
    if (e) sound?.ui("select", { id: e.id, kind: e.kind });
    if (e && center) focus(id);
    schedule(); options.onSelect?.(e || null);
    return e || null;
  }
  function focus(id) {
    const e = resolveRef(model, id);
    if (!e) fail(`focus: unknown id ${id}`);
    const at = e.kind === "person" ? (npcAt.get(e.id) || world.npc(e.id) || { x: 0, z: 0 }) : lotOf(e.id);
    // Land the item where it shows: the view's centre, or beside an open crafting table or permit.
    const saved = { ...camera }, spot = clearSpot();
    Object.assign(camera, { x: at.x, z: at.z, k: Math.max(camera.k, 60) });
    const g = ground(basis(), width - spot.x, height - spot.y), target = { x: g.x, z: g.z, k: camera.k };
    Object.assign(camera, saved);
    moveTo(target);
    beacon = { id: e.id, at: clock() };
    // Reduced motion draws no frames on its own, so repaint once the steady ring is due to go.
    if (reducedMotion()) win.setTimeout(schedule, BEACON * 1000 + 50);
    schedule();
  }
  // The middle of the widest part of the view that the open crafting table or permit leaves free, in canvas pixels.
  function clearSpot() {
    const centre = { x: width / 2, y: height / 2 }, panels = [...(editor?.id ? [editor.el] : []), ...(permit?.isOpen ? [permit.el] : [])];
    const c = canvas.getBoundingClientRect(), scale = c.width / (canvas.clientWidth || c.width) || 1;
    let box = null;
    for (const r of panels.map(el => el.getBoundingClientRect()).filter(r => r.width && r.height)) {
      const x0 = (r.left - c.left) / scale, x1 = (r.right - c.left) / scale, y0 = (r.top - c.top) / scale, y1 = (r.bottom - c.top) / scale;
      box = box ? { x0: Math.min(box.x0, x0), x1: Math.max(box.x1, x1), y0: Math.min(box.y0, y0), y1: Math.max(box.y1, y1) } : { x0, x1, y0, y1 };
    }
    if (!box || box.x1 <= 0 || box.x0 >= width || box.y1 <= 0 || box.y0 >= height) return centre;
    const bands = [
      { w: clamp(box.x0, 0, width), h: height, x: clamp(box.x0, 0, width) / 2, y: height / 2 },
      { w: width - clamp(box.x1, 0, width), h: height, x: (clamp(box.x1, 0, width) + width) / 2, y: height / 2 },
      { w: width, h: clamp(box.y0, 0, height), x: width / 2, y: clamp(box.y0, 0, height) / 2 },
      { w: width, h: height - clamp(box.y1, 0, height), x: width / 2, y: (clamp(box.y1, 0, height) + height) / 2 },
    ].sort((a, b) => b.w * b.h - a.w * a.h);
    return bands[0].w >= 48 && bands[0].h >= 48 ? bands[0] : centre;
  }
  function step(delta) {
    const order = [...model.entities.map(e => e.id), ...model.people.map(p => p.id)];
    if (!order.length) return;
    const i = selected ? order.indexOf(selected) : -1;
    select(order[((i + delta) % order.length + order.length) % order.length], true);
  }

  // ----- input -----
  const pointers = new Map();
  let gesture = null, moved = false;
  const position = e => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * (width / (r.width || 1)), y: (e.clientY - r.top) * (height / (r.height || 1)) }; };
  const islandAt = p => islands?.at(ground(basis(), p.x, p.y));
  let islandPointer = null;
  function pointIsland(p) {
    if (!islands || islandPointer === p) return;
    islandPointer = p;
    schedule();
  }
  on(host, "focusin", e => { if (e.target.matches(".ccity-empty-island")) schedule(); });
  on(host, "focusout", e => { if (e.target.matches(".ccity-empty-island")) schedule(); });
  on(canvas, "dragover", e => { if (islands) { e.preventDefault(); pointIsland(position(e)); } });
  on(canvas, "dragleave", () => pointIsland(null));
  on(canvas, "drop", e => { pointIsland(null); islands?.drop(islandAt(position(e)), e); });
  const rebase = () => {
    const ps = [...pointers.values()];
    gesture = ps.length ? { camera: { ...camera }, center: ps.length > 1 ? { x: (ps[0].x + ps[1].x) / 2, y: (ps[0].y + ps[1].y) / 2 } : ps[0], distance: ps.length > 1 ? Math.hypot(ps[1].x - ps[0].x, ps[1].y - ps[0].y) : 0 } : null;
  };
  on(canvas, "pointerdown", e => {
    pointIsland(null);
    canvas.focus({ preventScroll: true });
    const p = position(e);
    canvas.setPointerCapture?.(e.pointerId); pointers.set(e.pointerId, p); moved = false; rebase();
    coverOn(e.pointerType === "touch" || islands?.overview ? null : pick(p.x, p.y));
  });
  on(canvas, "pointermove", e => {
    const p = position(e);
    if (!pointers.has(e.pointerId)) {
      const b = basis(), id = islands?.overview ? null : pick(p.x, p.y, b);
      const nextHoverPoint = e.pointerType === "touch" ? null : p;
      if (nextHoverPoint) { showTooltip(id, { x: e.clientX, y: e.clientY }); coverOn(id); }
      if (hovered !== id || overReleaseBoat(b, hoverPoint) !== overReleaseBoat(b, nextHoverPoint)) {
        hovered = id; schedule();
      }
      hoverPoint = nextHoverPoint;
      hoverOn(id || islands?.overview ? null : freeLot(p.x, p.y));
      pointIsland(nextHoverPoint);
      return;
    }
    pointers.set(e.pointerId, p);
    const ps = [...pointers.values()], center = ps.length > 1 ? { x: (ps[0].x + ps[1].x) / 2, y: (ps[0].y + ps[1].y) / 2 } : p;
    if (!moved && Math.hypot(center.x - gesture.center.x, center.y - gesture.center.y) < 4 && ps.length < 2) return;
    moved = true; hoverPoint = null; hideTooltip(); canvas.classList.add("ccity-drag");
    Object.assign(camera, gesture.camera); motion = null;
    if (ps.length > 1 && gesture.distance > 0) zoom(Math.hypot(ps[1].x - ps[0].x, ps[1].y - ps[0].y) / gesture.distance, gesture.center.x, gesture.center.y);
    pan(center.x - gesture.center.x, center.y - gesture.center.y);
  });
  const endPointer = (e, activate) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId); rebase(); canvas.classList.remove("ccity-drag");
    if (canvas.hasPointerCapture?.(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    if (activate && !moved && islands && e.button === 0) {
      const tile = islandAt(position(e));
      if (tile) { moved = true; islands.choose(tile); return; }
      if (islands.overview) { moved = true; return; }
    }
    if (activate && !moved && e.button === 0 && inspecting(e) && e.pointerType !== "touch") return;
    if (activate && !moved && cover.hasAttribute("href") && (e.button === 1 || (e.button === 0 && (e.metaKey || e.shiftKey)))) return;
    if (activate && !moved) { const p = position(e), lot = pick(p.x, p.y) ? null : freeLot(p.x, p.y); if (lot) { hideTooltip(); openBuild(lot, { x: e.clientX, y: e.clientY }); return; } }
    if (activate && !moved) {
      const p = position(e), hit = select(pick(p.x, p.y));
      // Open details on click: the click following pointerup would light-dismiss the dialog.
      if (!opensDetails(hit) && edit(hit)) hideTooltip(); else editor?.close();
      if (hit) focus(hit.id);
    }
  };
  on(canvas, "pointerup", e => endPointer(e, true));
  on(canvas, "pointercancel", e => endPointer(e, false));
  on(cover, "click", e => {
    if (!moved && !inspecting(e) && (e.metaKey || e.shiftKey)) return;
    e.preventDefault();
    if (moved) return;
    if (!inspecting(e)) {
      const hit = model.byId.get(selected);
      if (opensDetails(hit)) edit(hit);
      return;
    }
    if (e.pointerType === "touch") return;
    const p = position(e), item = model.byId.get(pick(p.x, p.y));
    if (item) showDetails(item);
  });
  on(cover, "auxclick", e => { if (moved || e.button !== 1) e.preventDefault(); });
  on(canvas, "pointerleave", e => {
    pointIsland(null);
    if (e.pointerType !== "touch") { hideTooltip(); coverOn(null); }
    if (hovered || hoverPoint) { hovered = hoverPoint = null; schedule(); }
    hoverOn(null);
  });
  on(canvas, "dblclick", e => { const p = position(e); zoom(1.6, p.x, p.y); });
  on(canvas, "wheel", e => { e.preventDefault(); const p = position(e); zoom(Math.exp(-clamp(e.deltaY, -120, 120) * 0.0025), p.x, p.y); }, { passive: false });
  const button = (content, hint, action) => { const b = h("button", { type: "button", title: hint, "aria-label": hint }, content); on(b, "click", action); bar.appendChild(b); return b; };
  const iconButton = (d, hint, action, mirror = false) => {
    const svg = doc.createElementNS(SVG, "svg"), path = doc.createElementNS(SVG, "path");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    path.setAttribute("d", d);
    if (mirror) path.setAttribute("transform", "translate(24 0) scale(-1 1)");
    svg.appendChild(path);
    button(svg, hint, action).classList.add("ccity-camera-icon");
  };
  const arrow = "M3 10a9 9 0 1 1 2 8M3 4v6h6";
  iconButton(arrow, "Rotate left (Shift+R)", () => rotate(-1));
  iconButton(arrow, "Rotate right (R)", () => rotate(1), true);
  iconButton("M3 12h18", "Zoom out (-)", () => zoom(1 / 1.4));
  iconButton("M3 12h18M12 3v18", "Zoom in (+)", () => zoom(1.4));
  button("Fit", "Fit the city (0)", () => fit());
  const pauseButton = button("Pause", "Pause the simulation (P)", () => pause(!paused));
  // ----- building on empty lots -----
  // A live city files issues in the issues district (I), since GitHub has no lots.
  const kindsHere = lot => chat ? ["task"] : live ? [] : [
    ...lot.kinds.filter(k => (k === "issue" ? !!permit : !!agentTable)), ...(simChat ? ["task"] : []),
  ];
  const buildable = lot => lot && (lotAction?.(lot) || kindsHere(lot).length);
  /** The free lot under the screen point that something can be built on, or null. */
  function freeLot(x, y) {
    if (!permit && !agentTable && !chat && !simChat && !lotAction) return null;
    const g = ground(basis(), x, y), lot = lotAt(plan, g.x, g.z);
    return buildable(lot) ? lot : null;
  }
  const sameLot = (a, b) => a === b || (!!a && !!b && a.bx === b.bx && a.bz === b.bz && a.slot === b.slot);
  function hoverOn(lot) {
    canvas.classList.toggle("ccity-lot", !!lot);
    if (sameLot(lot, hoverLot)) return;
    hoverLot = lot; schedule();
  }
  /** Build near the source item, or the centre of the view for keyboard building. */
  function nearestLot(origin = camera) {
    let best = null;
    const { minBx, maxBx, minBz, maxBz } = plan.bounds;
    for (let bz = minBz; bz <= maxBz; bz++) for (let bx = minBx; bx <= maxBx; bx++) for (let slot = 0; slot < 4; slot++) {
      const x = PITCH * bx + (slot % 2) - 0.5, z = PITCH * bz + (slot >> 1) - 0.5, d = Math.hypot(x - origin.x, z - origin.z);
      if (best && d >= best.d) continue;
      const lot = lotAt(plan, x, z);
      if (buildable(lot)) best = { d, lot };
    }
    return best?.lot || null;
  }
  function editWithAgent(e) {
    const lot = nearestLot(plan.lots.get(e.id));
    if (!lot) { announceText("No empty lot available."); return; }
    editor.close();
    (chat || simChat).open(lot, null, { ...e, repo: e.repo || model.name });
  }
  /** Opens the build menu on a free lot (from lotAt) at a client point (default: over the lot); returns whether it opened. */
  function openBuild(lot, point) {
    const action = lot && lotAction?.(lot);
    if (action) return action(lot);
    const kinds = lot ? kindsHere(lot) : [];
    if (!kinds.length) return false;
    editor?.close(); permit?.close(false); closePick(false);
    if (buildMenu.hidden) menuReturn = doc.activeElement;
    menuLot = lot;
    const about = selected && model.byId.get(selected);
    const items = kinds.map(kind => {
      const text = kind === "task" ? "Agent session" : kind === "issue" ? (about && about.kind !== "hall" ? `Issue about ${about.label}` : "Issue") : "Agentic workflow";
      const hint = kind === "task" ? (chat ? "Start a Copilot cloud session without opening a PR" : "Start a simulated Copilot session") : kind === "issue" ? "Stake out a zoned plot and file an issue" : "Build an agent factory and open its crafting table";
      const b = h("button", { type: "button", role: "menuitem", class: "ccity-build-item", "data-kind": kind, title: hint },
        octicon(kind === "task" ? "copilot" : kind === "issue" ? "issue-opened" : "workflow", "currentColor"), h("span", {}, text));
      on(b, "click", () => build(kind));
      return b;
    });
    const district = lot.district && plan.map?.districts?.[lot.district];
    buildHead.textContent = district ? `Empty lot \u00B7 ${district} district` : "Empty lot";
    buildMenu.replaceChildren(buildHead, ...items);
    buildMenu.hidden = false;
    let at = point;
    if (!at) { const p = project(basis(), lot.x, 0, lot.z), r = canvas.getBoundingClientRect(); at = { x: r.left + p.x * (r.width / (width || 1)), y: r.top + p.y * (r.height / (height || 1)) }; }
    const rect = map.getBoundingClientRect(), sx = map.clientWidth / (rect.width || 1), sy = map.clientHeight / (rect.height || 1);
    const x = (at.x - rect.left) * sx, y = (at.y - rect.top) * sy;
    buildMenu.style.left = `${clamp(x + 12, 10, Math.max(10, map.clientWidth - buildMenu.offsetWidth - 10))}px`;
    buildMenu.style.top = `${clamp(y + 12, 10, Math.max(10, map.clientHeight - buildMenu.offsetHeight - 10))}px`;
    items[0].focus({ preventScroll: true });
    sound?.ui("select", { id: "" });
    schedule(); return true;
  }
  function closeBuild(restore = true) {
    if (buildMenu.hidden) return;
    buildMenu.hidden = true; menuLot = null;
    if (restore && menuReturn?.isConnected) menuReturn.focus({ preventScroll: true });
    menuReturn = null; schedule();
  }
  function build(kind) {
    const lot = menuLot;
    if (!lot) return false;
    const about = selected && model.byId.get(selected);
    closeBuild(kind === "task");
    if (kind === "task") return (chat || simChat)?.open(lot) ?? false;
    if (kind === "issue") { if (!permit) return false; editor?.close(); return permit.open(about && about.kind !== "hall" ? about : null, lot); }
    if (kind !== "agent" || !agentTable) return false;
    let id;
    try { id = world.addWorkflow({}, { lot }); } catch (err) { announceText(String(err.message).replace(/^RepoTown: (addWorkflow: )?/, "")); canvas.focus({ preventScroll: true }); return false; }
    sync(); select(id, true); editor.open(id); sound?.ui("build", { id });
    options.onWorkflow?.(model.byId.get(id), model.byId.get(id).workflow);
    return true;
  }
  on(doc, "pointerdown", e => { if (!buildMenu.hidden && !buildMenu.contains(e.target)) closeBuild(false); }, true);
  // ----- vital sign pickers -----
  const pickChip = () => pickKey && stats.querySelector(`[data-pick="${pickKey}"]`);
  const pickText = e => e.kind === "person" ? `${who(e.avatar)} (${e.label})` : `${e.ref && e.ref !== e.label ? `${e.ref} ` : ""}${e.label}`;
  function pickIcon(e) {
    const T = theme || readTheme();
    if (e.kind === "person") return AVATAR_FILES[e.avatar] ? face(e.avatar) : octicon("agent", hex(T.agent));
    const [name, tone] = SIGNS[signOf(e)] || SIGNS[`${e.kind}:${e.state}`] || [];
    return OCTICONS[name] ? octicon(name, hex(T[tone] || T.idle)) : swatch(hex(T.idle));
  }
  function renderPick() {
    const items = VITALS[pickKey].items(), q = pickFilter.value.trim().toLowerCase();
    const focused = pickItems.contains(doc.activeElement) ? doc.activeElement.dataset.id : null;
    pickFilter.hidden = items.length <= 8;
    const shown = q && !pickFilter.hidden ? items.filter(e => `${pickText(e)} ${describe(e)}`.toLowerCase().includes(q)) : items;
    pickItems.replaceChildren(...shown.map(e => {
      const b = h("button", { type: "button", class: "ccity-build-item", "data-id": e.id, "aria-pressed": String(e.id === selected), title: describe(e) },
        pickIcon(e), h("span", {}, pickText(e)), ...(e.kind === "person" ? [] : [h("small", {}, e.kind === "queue" ? `${e.count} waiting` : e.state)]));
      b.addEventListener("click", event => inspecting(event) ? showDetails(e) : choosePick(e.id));
      return b;
    }), ...(shown.length ? [] : [h("p", { class: "ccity-pick-empty" }, "No matches")]));
    if (focused) [...pickItems.querySelectorAll("button")].find(b => b.dataset.id === focused)?.focus({ preventScroll: true });
    return items.length;
  }
  /** Opens the picker for a vital sign (a VITALS key) under its chip; returns whether it opened (false with nothing to list). */
  function openPick(key) {
    if (!VITALS[key]) fail(`pickVital: unknown vital sign ${JSON.stringify(key)}; expected one of ${Object.keys(VITALS).join(", ")}`);
    if (!VITALS[key].items().length) return false;
    closeBuild(false); permit?.close(false); hideTooltip();
    if (pickKey !== key) pickFilter.value = "";
    pickKey = key;
    pickHead.textContent = VITALS[key].heading;
    renderPick();
    pickMenu.hidden = false;
    for (const b of stats.querySelectorAll("[data-pick]")) b.setAttribute("aria-expanded", String(b.dataset.pick === key));
    const anchor = pickChip(), rect = map.getBoundingClientRect(), sx = map.clientWidth / (rect.width || 1), sy = map.clientHeight / (rect.height || 1);
    const r = anchor ? anchor.getBoundingClientRect() : { left: rect.left + 10, bottom: rect.top + 50 };
    const x = (r.left - rect.left) * sx, y = (r.bottom - rect.top) * sy + 6;
    pickMenu.style.maxHeight = `${Math.max(120, map.clientHeight - y - 10)}px`;
    pickMenu.style.left = `${clamp(x, 10, Math.max(10, map.clientWidth - pickMenu.offsetWidth - 10))}px`;
    pickMenu.style.top = `${clamp(y, 10, Math.max(10, map.clientHeight - pickMenu.offsetHeight - 10))}px`;
    (pickFilter.hidden ? pickItems.querySelector("button") : pickFilter)?.focus({ preventScroll: true });
    sound?.ui("select", { id: "" });
    schedule(); return true;
  }
  function closePick(restore = true) {
    if (pickMenu.hidden) return;
    const chipEl = pickChip();
    pickMenu.hidden = true; pickKey = null;
    for (const b of stats.querySelectorAll("[data-pick]")) b.setAttribute("aria-expanded", "false");
    if (restore) chipEl?.focus({ preventScroll: true });
    schedule();
  }
  // Clover's /clover skill: the fixed searches and places valid right now. Searches and islands come first so a capped model prompt keeps them.
  function guideActions() {
    const actions = [];
    if (islands) {
      actions.push({ id: "map", label: islands.overview ? "Return to town from the repository map" : "Show the repository map of all islands" });
      for (const t of islands.tiles) {
        if (t.viewer && t.slot !== islands.current) actions.push({ id: `island:${t.slot}`, label: `Visit ${t.viewer.model.name} (repository island)` });
      }
    }
    for (const [key, vital] of Object.entries(VITALS)) {
      if (vital.items().length) actions.push({ id: `list:${key}`, label: `Search ${vital.heading.toLowerCase()}` });
    }
    for (const e of [...model.entities, ...model.people.filter(p => model.byId.has(p.id))]) {
      actions.push({ id: `entity:${e.id}`, label: describe(e), keywords: `${BUILDINGS[e.kind] || ""} ${e.ref || ""}` });
    }
    return actions;
  }
  // Performs a Clover command action by id; only ids from guideActions() are accepted. Returns the action or null.
  function guide(id) {
    const action = guideActions().find(a => a.id === id);
    if (!action) return null;
    const [kind, value] = [id.split(":")[0], id.slice(id.indexOf(":") + 1)];
    if (kind === "map") islands.key("g");
    else if (kind === "island") islands.choose(islands.tiles.find(t => String(t.slot) === value));
    else {
      if (islands?.overview) islands.key("Escape");
      if (kind === "list") openPick(value);
      else { choosePick(value); }
    }
    return action;
  }
  // Selects a listed building or person and centres the view on it.
  function choosePick(id) {
    closePick(false);
    const e = select(id, true);
    canvas.focus({ preventScroll: true });
    return e;
  }
  on(pickFilter, "input", () => renderPick());
  on(doc, "pointerdown", e => { if (!pickMenu.hidden && !pickMenu.contains(e.target) && !e.target.closest?.("[data-pick]")) closePick(false); }, true);
  const opensDetails = e => e?.kind === "hall" || e?.kind === "deployment" || e?.kind === "release" || (e?.kind === "dependency" && !chat);
  // Opens an entity's editor: the crafting table for an agent factory or an Actions run, the permit for an issue, the
  // content pane for a repo-memory data center. Returns whether one opened.
  function edit(e) {
    if (e?.kind === "memory" || opensDetails(e)) { closePick(false); showDetails(e); return true; }
    if (chat && e?.lab) { closePick(false); editor?.close(); return chat.open(null, e.id); }
    if (simChat && e?.sessionPrompt) {
      closeBuild(false); closePick(false); editor?.close(); permit?.close(false);
      return simChat.open(null, e.id);
    }
    if (e?.kind === "dependency") {
      closePick(false); editor?.close();
      const lot = nearestLot(plan.lots.get(e.id));
      if (!lot) { announceText("No empty lot available."); return true; }
      return chat.open(lot, null, e);
    }
    if (canStartSession(e)) { closePick(false); editor?.close(); showDetails(e); return true; }
    const crafted = e?.kind === "agent" && agentTable || e?.kind === "run" && actionsTable || e?.kind === "queue" && queueTable;
    if (crafted || e?.kind === "issue" && editingIssues) closePick(false);
    if (crafted) { permit?.close(false); return editor.open(e.id); }
    if (e?.kind === "issue" && editingIssues) { closeBuild(false); editor?.close(); return permit.edit(e.id); }
    return false;
  }
  // Opens the permit about an entity or person id (null: a general issue) in the issues district.
  function fileAbout(id) {
    if (!permit) return false;
    closeBuild(false); closePick(false);
    const target = id == null ? null : resolveRef(model, id) || model.people.find(p => p.id === id) || null;
    if (target && target.kind !== "person") select(target.id);
    editor?.close();
    return permit.open(target);
  }
  function toggleSound(value = sound?.muted) {
    if (!sound) return false;
    if (!!value === sound.muted) sound.mute(!value);
    soundButton.setAttribute("aria-pressed", String(!sound.muted));
    return !sound.muted;
  }
  const soundButton = sound && button("\u266A", "Sound (M)", () => toggleSound());
  if (sound) {
    sound.attach(world).hold(paused).active(active);
    soundButton.setAttribute("aria-pressed", String(!sound.muted));
  }
  const native = options.nativeFullscreen && doc.fullscreenEnabled;
  const isFullscreen = () => native ? !!doc.fullscreenElement : !!overlay;
  const fullButton = button("\u26F6", "Full screen (F)", () => fullscreen(!isFullscreen()));
  fullButton.classList.add("ccity-full"); fullButton.setAttribute("aria-pressed", "false");
  if (native) on(doc, "fullscreenchange", updateFullscreen);
  // Write mode: merge the selected open pull request, or run the selected agent factory's or Actions run's workflow.
  const liveButton = (text, hint, run) => {
    const b = button(text, hint, async () => {
      const e = selected && model.byId.get(selected);
      if (!e || b.disabled) return;
      b.disabled = true;
      try { const r = await run(e); if (r) announceText(r); }
      catch (err) { announceText(`GitHub said no: ${err.message}`); sound?.ui("dispatch", { ok: false }); }
      finally { b.disabled = false; refreshLink(); }
    });
    b.hidden = true; b.classList.add("ccity-act");
    return b;
  };
  const mergeButton = writing ? liveButton("Merge", "Merge the selected pull request on GitHub", async e => {
    const r = await writeLive(`merge pull request ${e.ref} (${short(e.label, 60)})`, { type: "pull.merge", id: e.id });
    return r && `Merged ${e.ref} on GitHub.`;
  }) : null;
  async function dispatchLive(e) {
    const r = await writeLive(`run the ${short(e.label, 60)} workflow`, { type: "workflow.dispatch", id: e.id });
    if (r) sound?.ui("dispatch", { ok: true });
    return r && `Started ${e.label} on GitHub; its run shows up within a poll or two.`;
  }
  const runButton = writing ? liveButton("Run workflow", "Run the selected workflow on GitHub", dispatchLive) : null;
  // The crafting table's result slot runs the workflow on GitHub, as the default branch has it.
  function runLive(e) {
    dispatchLive(e).then(r => { if (r) announceText(r); }, err => { announceText(`GitHub said no: ${err.message}`); sound?.ui("dispatch", { ok: false }); });
  }
  // Propose: commits the draft to a new city/ branch and opens a pull request; the draft then starts over from it.
  async function proposeLive(e) {
    const d = drafts.get(e.id);
    const r = await writeLive(`open a pull request that changes ${d.path}`, { type: "workflow.edit", id: e.id, sha: d.sha, head: d.head, content: drafts.text(e.id) });
    if (!r) return "";
    drafts.saved(e.id);
    sound?.ui("dispatch", { ok: true });
    const line = `Opened ${model.byId.get(r.id)?.ref || "a pull request"} with your changes to ${d.path}${r.compiled ? ` and its compiled ${r.compiled.split("/").pop()}` : ""}.`;
    announceText(line);
    return line;
  }
  bar.appendChild(ghLink);
  function pause(value = true) {
    const changed = paused !== !!value;
    paused = !!value;
    pauseButton.textContent = paused ? "Play" : "Pause";
    pauseButton.setAttribute("aria-pressed", String(paused));
    const hint = paused ? "Resume the simulation (P)" : "Pause the simulation (P)";
    pauseButton.title = hint; pauseButton.setAttribute("aria-label", hint);
    sound?.hold(paused); sound?.ui("pause", { paused });
    if (changed) options.onPause?.(paused);
    lastTick = 0; schedule(); return paused;
  }
  function fullscreen(value) {
    if (destroyed || !!value === isFullscreen()) return isFullscreen();
    if (native) {
      const change = value ? doc.documentElement.requestFullscreen() : doc.exitFullscreen();
      change.catch(error => announceText(`Full screen unavailable: ${error.message}`));
      return !!value;
    }
    if (value) {
      returnFocus = doc.activeElement;
      const cs = win.getComputedStyle(host);
      overlay = h("div", { class: "ccity-fs", role: "dialog", "aria-modal": "true", "aria-label": `${label}, full screen` });
      for (const token of ["--ui-bg", "--ui-fg", "--ui-hi", "--ui-line", "--ui-accent", "--sans", "--mono", "--city-bg", "--city-fg", "--city-line", "--city-accent", "--city-ground", "--city-road", "--city-building", "--city-roof", "--city-park", ...Object.keys(DARK).map(k => `--city-${k}`)]) {
        const value = cs.getPropertyValue(token); if (value) overlay.style.setProperty(token, value);
      }
      marker = doc.createComment("repotown-city"); host.before(marker);
      overlay.appendChild(host); doc.body.appendChild(overlay); canvas.focus();
    } else {
      marker.replaceWith(host); marker = null; overlay.remove(); overlay = null;
      if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
      returnFocus = null;
    }
    updateFullscreen();
    return !!overlay;
  }
  function updateFullscreen() {
    const hint = isFullscreen() ? "Exit full screen (F or Escape)" : "Full screen (F)";
    fullButton.title = hint; fullButton.setAttribute("aria-label", hint);
    fullButton.setAttribute("aria-pressed", String(isFullscreen())); sound?.ui("fullscreen", { on: isFullscreen() }); resize();
  }
  on(realYes, "click", () => answerReal(true));
  on(realNo, "click", () => answerReal(false));
  on(host, "keydown", e => {
    e.stopPropagation();
    if (details.open || chat?.el.open || simChat?.el.open) return;
    if (!realBox.hidden) {
      // "It's for real!" stays until answered: Escape cancels, Tab moves between its two buttons, nothing else runs.
      if (e.key === "Escape") { e.preventDefault(); answerReal(false); }
      else if (e.key === "Tab") { e.preventDefault(); (doc.activeElement === realNo ? realYes : realNo).focus(); }
      else if (!realBox.contains(e.target)) e.preventDefault();
      return;
    }
    if (editor && editor.id && editor.el.contains(e.target)) {
      // Inside the editor only Escape and Tab are handled here, so typing a prompt never drives the camera.
      // Escape first drops a block held on the cursor, then closes the dialog.
      if (e.key === "Escape") { e.preventDefault(); if (!editor.cancel()) editor.close(); }
      else if (e.key === "Tab") {
        const all = [...editor.el.querySelectorAll("button,textarea,input,select,summary,a[href]")].filter(el => !el.disabled && el.offsetParent !== null && el.tabIndex >= 0);
        const first = all[0], last = all[all.length - 1];
        if (e.shiftKey && doc.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && doc.activeElement === last) { e.preventDefault(); first.focus(); }
      }
      return;
    }
    if (!buildMenu.hidden && buildMenu.contains(e.target)) {
      // The build menu: arrows move between its items, Escape closes it and Tab leaves it.
      const all = [...buildMenu.querySelectorAll("button")], i = all.indexOf(doc.activeElement);
      if (e.key === "Escape") { e.preventDefault(); closeBuild(); }
      else if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); all[(i + 1) % all.length].focus(); }
      else if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); all[(i - 1 + all.length) % all.length].focus(); }
      else if (e.key === "Home" || e.key === "End") { e.preventDefault(); all[e.key === "Home" ? 0 : all.length - 1].focus(); }
      else if (e.key === "Tab") closeBuild(false);
      return;
    }
    if (!pickMenu.hidden && pickMenu.contains(e.target)) {
      // The vital sign picker: arrows move between the filter and its items, Escape closes it, Enter in the filter
      // chooses the first match and Tab stays in the dialog.
      const all = [pickFilter, ...pickItems.querySelectorAll("button")].filter(el => !el.hidden), i = all.indexOf(doc.activeElement);
      if (e.key === "Escape") { e.preventDefault(); closePick(); }
      else if (e.key === "ArrowDown") { e.preventDefault(); all[(i + 1) % all.length].focus(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); all[(i - 1 + all.length) % all.length].focus(); }
      else if ((e.key === "Home" || e.key === "End") && e.target !== pickFilter) { e.preventDefault(); all[e.key === "Home" ? 0 : all.length - 1].focus(); }
      else if (e.key === "Enter" && e.target === pickFilter) { e.preventDefault(); const first = pickItems.querySelector("button"); if (first) choosePick(first.dataset.id); }
      else if (e.key === "Tab") { e.preventDefault(); all[((i + (e.shiftKey ? -1 : 1)) % all.length + all.length) % all.length].focus(); }
      return;
    }
    if (permit?.isOpen && permit.el.contains(e.target)) {
      // Inside the permit, keys type into the form; Escape cancels and Tab stays in the dialog.
      if (e.key === "Escape") { e.preventDefault(); permit.close(); }
      else if (e.key === "Tab") {
        const all = [...permit.el.querySelectorAll("a[href],button,input,textarea,[tabindex]")].filter(el => el.offsetParent !== null && el.tabIndex >= 0 && !el.disabled);
        const first = all[0], last = all[all.length - 1];
        if (e.shiftKey && doc.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && doc.activeElement === last) { e.preventDefault(); first.focus(); }
      }
      return;
    }
    if (islands && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !e.isComposing && (e.key !== "Enter" || e.target === canvas) &&
        !editor?.id && !permit?.isOpen && pickMenu.hidden && buildMenu.hidden &&
        !e.target.closest("input,textarea,select,[contenteditable]")) {
      const key = e.key === "Escape" ? e.key : e.key.toLowerCase();
      if (!e.repeat && islands.key(key)) { e.preventDefault(); hideTooltip(); return; }
    }
    if (e.key === "Escape") { e.preventDefault(); if (!pickMenu.hidden) closePick(); else if (!buildMenu.hidden) closeBuild(); else if (permit?.isOpen) permit.close(); else if (editor?.id) editor.close(); else if (!tooltip.hidden) hideTooltip(); else if (selected) select(null); else fullscreen(false); return; }
    if (overlay && e.key === "Tab") {
      const all = [...host.querySelectorAll("a[href],button,summary,canvas[tabindex]")].filter(el => el.offsetParent !== null || el === canvas);
      const first = all[0], last = all[all.length - 1];
      if (e.shiftKey && doc.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && doc.activeElement === last) { e.preventDefault(); first.focus(); }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target !== canvas && (e.key === " " || e.key === "Enter")) return;
    let handled = true;
    if (e.key === "+" || e.key === "=") zoom(1.4);
    else if (e.key === "-" || e.key === "_") zoom(1 / 1.4);
    else if (e.key === "0") fit();
    else if (e.key === "r") rotate(1);
    else if (e.key === "R") rotate(-1);
    else if (e.key.toLowerCase() === "p") pause(!paused);
    else if (e.key.toLowerCase() === "f") fullscreen(!isFullscreen());
    else if (e.key.toLowerCase() === "m" && sound) toggleSound();
    else if (e.key === "]") step(1);
    else if (e.key === "[") step(-1);
    else if (e.key.toLowerCase() === "i" && permit) fileAbout(selected);
    else if (e.key.toLowerCase() === "b" && (permit || agentTable || chat || simChat || lotAction)) handled = openBuild(nearestLot());
    else if (e.key === "Enter" && selected) { edit(model.byId.get(selected)); focus(selected); }
    else if (e.key.toLowerCase() === "o") handled = openSelected();
    else if (e.key.toLowerCase() === "n" && minimap) { minimap.open = !minimap.open; announceText(minimap.open ? "Minimap shown." : "Minimap hidden."); }
    else if (e.key.startsWith("Arrow") && (e.target === canvas || e.target === minimap?.canvas)) pan(e.key === "ArrowLeft" ? 60 : e.key === "ArrowRight" ? -60 : 0, e.key === "ArrowUp" ? 60 : e.key === "ArrowDown" ? -60 : 0);
    else handled = false;
    if (handled) { hideTooltip(); e.preventDefault(); }
  });
  // Keep wheel and pointer input local to the game.
  for (const event of ["wheel", "pointerdown", "pointerup", "touchstart", "touchmove", "touchend"]) on(host, event, e => e.stopPropagation());
  on(canvas, "webglcontextlost", e => { e.preventDefault(); win.cancelAnimationFrame(frame); frame = 0; });
  on(canvas, "webglcontextrestored", () => { initGL(); uploadAtlas(); staticDirty = true; schedule(); });

  function resize() {
    const r = canvas.getBoundingClientRect();
    width = Math.max(1, canvas.clientWidth || r.width); height = Math.max(1, canvas.clientHeight || r.height);
    ratio = Math.min(2, win.devicePixelRatio || 1);
    for (const c of [canvas, labels]) { c.width = Math.round(width * ratio); c.height = Math.round(height * ratio); }
    // A small viewer (an embed, a phone) has no room for the minimap; it would cover the city.
    if (minimap) minimap.el.hidden = width < 560 || height < 420;
    schedule();
  }
  const observer = new win.ResizeObserver(() => {
    if (host.hidden) return;
    const fresh = !width || width === 1;
    resize();
    if ((fresh || islands?.overview) && width > 1) Object.assign(camera, fitCamera());
  });
  observer.observe(canvas);
  // Ignore no-op mutations: refreshing the HUD can move focus and trigger more mutations.
  const themeObserver = new win.MutationObserver(records => {
    if (!records.some(r => r.oldValue !== r.target.getAttribute(r.attributeName))) return;
    const next = readTheme();
    if (JSON.stringify(next) === JSON.stringify(theme)) return;
    theme = next; host.classList.toggle("ccity-light", theme.light); editor?.refresh(); staticDirty = true; uploadAtlas(); refreshHud(); schedule();
  });
  for (let ancestor = container; ancestor; ancestor = ancestor.parentElement) themeObserver.observe(ancestor, { attributes: true, attributeOldValue: true, attributeFilter: ["style", "class", "data-skin", "data-scheme"] });

  // ----- start -----
  theme = readTheme();
  host.classList.toggle("ccity-light", theme.light);
  const hasGL = initGL();
  if (!hasGL) {
    host.classList.add("ccity-nogl"); canvas.setAttribute("aria-label", `${label}. WebGL is unavailable; use the building list.`);
    map.appendChild(h("p", { class: "ccity-nogl-msg" }, "WebGL is unavailable, so the city is shown as a list."));
  } else uploadAtlas();
  function seedBirths(previous) {
    const now = clock();
    for (const e of model.entities) if (!previous || !previous.has(e.id)) {
      const lot = plan.lots.get(e.id);
      born.set(e.id, previous ? now : now + 0.15 + Math.min(1.4, Math.hypot(lot.x, lot.z) * 0.06));
    }
  }
  seenVersion = world.version; seedBirths(null); syncOwnerPhotos(); rebuildDistricts(); refreshHud(); announceText(`${model.name}: ${model.entities.length - 1} buildings, ${model.people.length} people.`);
  resize(); Object.assign(camera, fitCamera()); pause(paused);

  function update(state) {
    world.update(state, live?.lots);
    return sync();
  }
  // Redraws after the world's model changed: on update(), or when a client replica merges server state.
  function sync() {
    if (destroyed || (world.model === model && seenVersion === world.version)) return api;
    seenVersion = world.version;
    const before = model.byId;
    model = world.model; plan = world.plan;
    islands?.refresh();
    const addedDock = plan.river?.docks.findIndex(id => before.get(id)?.kind !== "release") ?? -1;
    if (addedDock >= 0) { firstDock = addedDock; launchAt = simTime; }
    if (chat) {
      const pending = new Set(world.npcs.filter(n => n.carrying?.output === "session").map(n => n.target));
      if (pending.size) {
        const byId = new Map(model.byId);
        for (const id of pending) byId.delete(id);
        model = { ...model, byId, entities: model.entities.filter(e => !pending.has(e.id)) };
      }
    }
    for (const id of [...born.keys()]) if (!model.byId.has(id)) born.delete(id);
    for (const id of voyages.keys()) if (model.byId.get(id)?.kind !== "dependency") voyages.delete(id);
    const still = reducedMotion();
    for (const e of model.entities) {
      const old = before.get(e.id);
      if (still || !old) continue;
      if (e.kind === "dependency" && old.kind === "dependency") {
        if (old.version !== e.version || (old.state !== "healthy" && e.state === "healthy")) voyages.set(e.id, { start: simTime });
      } else if (old.state !== e.state || old.checks !== e.checks || old.review !== e.review) flash.set(e.id, clock());
    }
    seedBirths(before);
    syncOwnerPhotos();
    if (selected && !model.byId.has(selected)) selected = null;
    if (hovered && !model.byId.has(hovered)) hovered = null;
    // A lot something was just built on is no longer free.
    if (hoverLot && !lotAt(plan, hoverLot.x, hoverLot.z)) hoverOn(null);
    if (menuLot && !lotAt(plan, menuLot.x, menuLot.z)) closeBuild(false);
    rebuildDistricts(); staticDirty = true; refreshHud(); editor?.refresh(); permit?.refresh(); simChat?.refresh(); schedule();
    return api;
  }
  const unsync = ["model:changed", "dependency:upgraded"].map(type => world.on(type, sync));
  // Following the real repository: every new poll updates the city and the live chip.
  function refreshLive() {
    if (!liveChip) return;
    const at = live.updated ? new Date(live.updated) : null;
    const time = at && !Number.isNaN(at.getTime()) ? at.toLocaleTimeString() : "";
    const canWrite = live.mode === "write" && !inRoom();
    liveChip.textContent = `${live.error ? "! " : "\u25CF "}Live \u00B7 ${chat ? "R&D (presenter)" : canWrite ? "read & write" : live.room ? "read only (room)" : live.anonymous ? "public \u00B7 read only" : "read only"}${time ? ` \u00B7 ${time}` : ""}`;
    liveChip.title = live.error ? `GitHub: ${live.error}` : `Polling ${live.repo} on GitHub${live.anonymous ? " anonymously, read only" : ""}${chat ? "; click an empty lot to start a cloud task" : canWrite ? "; Star, Merge, Run workflow, the permit and Propose act on it for real" : live.room ? "; writes are off while a room runs" : ""}`;
    const low = Object.entries(world.rateLimits ?? {}).filter(([, b]) => b.low);
    const names = low.map(([key]) => key === "rest" ? "REST" : "GraphQL").join(" & ");
    const warning = low.length ? `! ${names} low: polling ${low.some(([, b]) => !b.remaining) ? "paused" : "slowed"}` : "";
    if (budgetAlert.textContent !== warning) budgetAlert.textContent = warning;
    liveChip.classList.toggle("ccity-live-error", !!live.error);
  }
  let liveVersion = live?.version;
  const unlive = live?.on(() => {
    if (destroyed) return;
    try { if (live.data && live.version !== liveVersion) { liveVersion = live.version; update(live.data); } } catch (err) { announceText(`GitHub data rejected: ${err.message}`); }
    refreshLive();
    refreshStats();
  });
  refreshLive();
  if (active) live?.start();
  // Charges, refills and adoptions change the AI Credits chips without always changing the model.
  const unecon = ["economy:charged", "economy:value", "economy:day", "economy:month", "economy:stalled", "economy:broken"]
    .map(type => world.on(type, () => { if (!destroyed) refreshStats(); }));
  const api = {
    el: host,
    get debugId() { return debugId; },
    setIslands(scene, frame = false, origin = null) {
      islands = scene;
      host.classList.toggle("ccity-overview", !!scene?.overview);
      staticDirty = true;
      if (frame) {
        hideTooltip(); hoverOn(null); closeBuild(false); closePick(false);
        resize();
        if (origin) {
          // Carry the previous town's camera into the destination's local coordinates.
          const t = scene.tiles.find(tile => tile.slot === origin.slot), from = origin.camera;
          Object.assign(camera, { x: from.x + t.x - t.cx, z: from.z + t.z - t.cz, k: from.zoom });
        }
        moveTo(fitCamera(), origin || scene?.overview ? 420 : 0);
      }
      schedule();
    },
    get model() { return model; },
    get layout() { return plan; },
    /** The simulation world driving the NPCs: on/emit events, npc(id), snapshot(), errors. */
    get world() { return world; },
    update, sync, select: id => select(id), focus, rotate, zoom: f => zoom(f), fit, pause, fullscreen, pick: (x, y) => pick(x, y),
    isFullscreen, isPaused: () => paused,
    get timeTravel() { return manual && !inRoom(); },
    /** The sound player (see sound.js), or null with options.sound false. */
    get sound() { return sound; },
    /** Toggle sound from a user gesture so browsers allow audio. */
    setSound: value => toggleSound(!!value),
    /** Opens the workflow editor for an agent factory; returns false for other buildings or when options.editor is false. */
    editWorkflow: id => { const e = resolveRef(model, id); return !!(e?.kind === "agent" && editor?.open(e.id)); },
    /** Opens the GitHub Actions crafting table for an Actions run; returns false for other buildings or without the table. */
    editActions: id => { const e = resolveRef(model, id); return !!(e?.kind === "run" && actionsTable && editor.open(e.id)); },
    editQueue: id => { const e = resolveRef(model, id); return !!(e?.kind === "queue" && queueTable && editor.open(e.id)); },
    closeEditor: () => editor?.close(),
    /**
     * Opens the issue permit about ref (a building or person id or GitHub reference; omit for a general issue). Returns
     * false when filing is unavailable.
     */
    newIssue: ref => fileAbout(ref ?? null),
    /** Opens the issue permit to edit an issue (an id or GitHub reference); returns false for other buildings or replicas. */
    editIssue: ref => { const e = resolveRef(model, ref); return editingIssues && e?.kind === "issue" && edit(e); },
    /** The id of the issue the permit is editing, or null. */
    editingIssue: () => permit?.editing ?? null,
    /** Closes the build menu and the issue permit. */
    closeIssue: () => { closeBuild(false); permit?.close(); },
    /** The free lot under a canvas point ({ bx, bz, slot, x, z, kinds }), or null: what a click there would build on. */
    lotAt: (x, y) => freeLot(x, y),
    /** Opens the build menu on a free lot (default: the one nearest the centre of the view); returns whether it opened. */
    buildMenu: lot => openBuild(lot === undefined ? nearestLot() : lot && lotAt(plan, lot.x, lot.z)),
    /** Place a simulated lab near the camera, or let the presenter review a cloud task before submitting. */
    createSession: simChat || chat ? prompt => {
      const lot = nearestLot();
      if (!lot) fail("No empty lot available.");
      if (chat) chat.open(lot, null, null, prompt);
      else sessionStarted(world.startSession(prompt, lot));
    } : null,
    /**
     * Opens the picker for a vital sign ("issues", "pulls", "merged", "features", "blocked", "running", "failing",
     * "deployments", "releases", "agents" or "people"); choosing an item selects it and centres the view on it. Returns false when it lists nothing.
     */
    pickVital: key => openPick(key),
    /** Clover command navigation actions valid now: [{ id, label, keywords? }] for buildings, people, lists and islands. */
    guideActions,
    /** Performs a Clover command action by id (selects, lists, visits an island or toggles the map); returns it or null. */
    guide,
    /** Closes the vital sign picker. */
    closeVital: () => closePick(false),
    /** The vital sign whose picker is open, or null. */
    pickingVital: () => pickKey,
    /** Shows or hides the minimap (omit open to read it); returns whether it is open, or false with options.minimap false. */
    minimap(open) { if (!minimap) return false; if (open !== undefined) minimap.open = open; return minimap.open; },
    /** Reads or switches the minimap's data layer by id ("status", "activity", "attention" or a custom one); null with options.minimap false. */
    minimapLayer(layer) { if (!minimap) return null; if (layer !== undefined) { minimap.setLayer(layer); schedule(); } return minimap.layer; },
    /**
     * Adds, replaces or (with false) removes minimap layers by id ({ id: { name, hint, query, tones, empty } | false }),
     * then lists every layer as { id, name, hint, query, ghql }; [] with options.minimap false.
     */
    minimapLayers: defs => minimap?.layers(defs) ?? [],
    /** Runs a query in the minimap's SQL dialect on the city's database and returns its rows; [] with options.minimap false. */
    minimapQuery: sql => minimap?.query(sql) ?? [],
    /** Where an item is drawn on the minimap, in CSS pixels from its top-left corner, or null when it is not drawn. */
    minimapLocate: id => { const e = resolveRef(model, id); return (e && minimap?.locate(e.id)) ?? null; },
    /** The id of the item glowing after the view centred on it, or null once the glow has faded. */
    glowing: () => beaconState()?.id ?? null,
    /** Whether the issue permit is open. */
    filingIssue: () => !!permit?.isOpen,
    /** The id of the agent, Actions run or work queue whose crafting table is open, or null. */
    editing: () => editor?.id ?? null,
    /** The for-real client (options.live) or null. */
    get live() { return live; },
    /** Merges a pull request (id or reference) on GitHub in a live write city, after "It's for real!"; resolves whether it did. */
    merge: async ref => { const e = resolveRef(model, ref); if (!writing || e?.kind !== "pull") return false; return !!(await writeLive(`merge pull request ${e.ref}`, { type: "pull.merge", id: e.id })); },
    /** Runs an agent factory's or Actions run's workflow on GitHub in a live write city, after "It's for real!"; resolves whether it did. */
    runWorkflow: async ref => { const e = resolveRef(model, ref); if (!writing || (e?.kind !== "agent" && e?.kind !== "run")) return false; return !!(await writeLive(`run the ${e.label} workflow`, { type: "workflow.dispatch", id: e.id })); },
    /** Opens the selected building's GitHub page or deployed site in a new tab; returns false without a link. */
    open: () => openSelected(),
    locate(id) {
      const e = resolveRef(model, id);
      if (!e) return null;
      const at = e.kind === "person" ? (npcAt.get(e.id) || world.npc(e.id)) : lotOf(e.id);
      if (!at) return null;
      const p = project(basis(), at.x, e.kind === "person" ? 0.3 : heightOf(e, at) / 2, at.z);
      return { x: p.x, y: p.y };
    },
    /** The health bars drawn in the last frame: `{ id, health, x, y, width }` in unscaled canvas pixels. */
    healthBars: () => bars.map(o => ({ ...o })),
    camera: () => ({ x: camera.x, z: camera.z, zoom: camera.k, yaw: Math.round(camera.yaw * 180 / Math.PI), pitch: Math.round(camera.pitch * 180 / Math.PI) }),
    stats: () => ({ entities: model.entities.length, people: model.people.length, flows: model.flows.length, blocks: plan.blocks.size, triangles: Math.round(triangles), renderer: gl ? "webgl" : "none" }),
    /** Renders now and returns a PNG data URL of the map, labels included. */
    snapshot() {
      if (!destroyed) draw(clock(), reducedMotion());
      const out = doc.createElement("canvas"); out.width = canvas.width; out.height = canvas.height;
      const ctx = out.getContext("2d"); if (gl) ctx.drawImage(canvas, 0, 0); ctx.drawImage(labels, 0, 0);
      return out.toDataURL("image/png");
    },
    resume() { active = true; syncPlayers(); lastTick = 0; sound?.active(true); live?.start(); schedule(); },
    cancel() { active = false; syncPlayers(); chat?.el.close(); simChat?.el.close(); answerReal(false); live?.stop(); sound?.active(false); hideTooltip(); win.cancelAnimationFrame(frame); frame = 0; motion = null; render(); win.cancelAnimationFrame(frame); frame = 0; },
    destroy() {
      if (destroyed) return;
      active = false;
      syncPlayers();
      chat?.el.close(); simChat?.el.close(); answerReal(false); live?.stop(); unlive?.();
      editor?.close(); permit?.close(); fullscreen(false); destroyed = true; untrack(debugId); sound?.destroy(); for (const off of [...unsync, ...unecon]) off?.(); observer.disconnect(); themeObserver.disconnect();
      win.cancelAnimationFrame(frame); for (const remove of listeners) remove();
      pointers.clear(); gl?.getExtension("WEBGL_lose_context")?.loseContext(); host.remove(); themeProbe.remove();
      options.onDestroy?.();
    },
  };
  if (options.select != null) select(options.select);
  if (options.focus != null) focus(options.focus);
  if (options.screen) fullscreen(true);
  // RepoTown.diagnostics() and query() (debug.js) read this viewer's game state; destroy() drops it. Tracked
  // last, so a viewer whose options throw never registers.
  const debugId = track({ id: options.id, el: host, world, live: () => !!live, webMcp: options.webMcp !== false,
    active: () => active, paused: () => paused, selected: () => selected, editing: () => editor?.id ?? null, camera: api.camera,
    wallTime: () => api.timeTravel ? wall : null, advanceTime, snapshot: api.snapshot });
  let players = null;
  function syncPlayers() {
    if (typeof room?.pipe !== "function" || typeof room.state !== "function" || live || options.playlist || options.players === false || !world.createPlayer || world.live) return;
    if (active && !destroyed && ["live", "offline", "connecting"].includes(room.status?.() ?? "live")) {
      players ??= hostPlayers(world, room);
    } else {
      players?.close();
      players = null;
    }
  }
  try {
    syncPlayers();
    if (room?.on) listeners.push(room.on(() => {
      syncPlayers();
      if (!manual || !inRoom()) return;
      manual = false;
      start = win.performance.now() - wall * 1000;
      lastTick = 0;
      schedule();
    }));
  } catch (error) {
    api.destroy();
    throw error;
  }
  schedule();
  return api;
}

export { view };
