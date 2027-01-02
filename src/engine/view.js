// The WebGL viewer: renders a world (see world.js) as an isometric city with a DOM HUD, keyboard-navigable building
// list, tooltips and camera controls. Building meshes come from city.tiles; NPCs are drawn from the world.
import { fail, clamp, hash } from "./util.js";
import { ENGINE_NAMES, AVATARS, AVATAR_FILES, AVATAR_NAMES, HALL, MEETING_ROOM, CAFETERIA, KINDS, KIND_NAMES, BUILDINGS, SIGNS, PLAYBOOK_ICONS } from "./catalog.js";
import { OCTICONS, octiconSvg } from "./octicons.js";
import { createUI, tooltipAdditions, tooltipFields } from "./ui/registry.js";
import { createPlanetariums, tileManifest } from "./ui/planetariums.js";
import { createCardHost, margin as cardMargin } from "./cards/host.js";
import { gameBoard } from "./cards/board.js";
import { canonicalLocale } from "./ui/locales.js";
import { evaluate, renderTemplate } from "./ui/bindings.js";
import { actionBrowser } from "./ui/action-browser.js";
import { tileExplorer } from "./ui/tile-explorer.js";
import { architectureInspector } from "./ui/architecture.js";
import { discussionInspector } from "./ui/discussion.js";
import { openCanary } from "./ui/canary.js";
import { openDrill } from "./observability-drill.js";
import observabilityManifest from "./ui/observability.json" with { type: "json" };
import { OBSERVABILITY, feedControls, observedLinks } from "./ui/observability.js";
import { soc2Monitor, soc2Panel } from "./ui/soc2.js";
import { notificationCenter } from "./ui/notifications.js";
import { canvasControls, shortcutHint } from "./ui/shortcuts.js";
import { PHONE, backBar, bindTabs, phoneLayout, pullReview, replayDetails, slideClose, workDetails } from "./ui/dialog.js";
import { createCityLayers } from "./ui/layers.js";
import { extensionPreview } from "./ui/preview.js";
import { town, repository, economy, polling, entities, minimapState, eventState } from "./ui/state.js";
import { PITCH, roadAt, keyOf, heightOf, baseOf, spansOf, lotAt, withPlaybookLots } from "./layout.js";
import { createWorld, GAME_SECONDS_PER_SECOND } from "./world.js";
import { DAY } from "./economy.js";
import { flightAt } from "./production.js";
import { track, untrack } from "./debug.js";
import { dashboardOverlay } from "./ui/dashboard-overlay.js";
import { deliveryManifest, observeDelivery } from "./ui/delivery.js";
import aiTrustManifest from "./ui/ai-trust.json" with { type: "json" };
import communityManifest from "./ui/community.json" with { type: "json" };
import cognitionManifest from "./ui/cognition.json" with { type: "json" };
import adoptionManifest from "./ui/adoption.json" with { type: "json" };
import ecosystemManifest from "./ui/ecosystem.json" with { type: "json" };
import provenanceManifest from "./ui/provenance.json" with { type: "json" };
import { careerDetails, communityView } from "./ui/community.js";
import { traceControls } from "./trace-view.js";
import { createDirector } from "./director.js";
import { GUIDES, createRig, measure, minimumJerk, smoothDamp } from "./cinematography.js";
import { compileMosaic, unfoldMosaic } from "./mosaic.js";
import { gamepadInput, padMotion } from "./gamepads.js";
import { broadcastRenderer, titleArea } from "./render/broadcast.js";
import { panelDrag } from "./ui/panel-drag.js";
import { parseRef, resolveRef, refOf, linkOf, urlOf, viewerOnly } from "./refs.js";
import { relationLabels } from "./related.js";
import { CSS, mix, hex } from "./render/style.js";
import { categorical, INK, readable, semanticColors, tones } from "./render/palette.js";
import { buffer, box, flat, ring, dot, beam, placed, packColor, grayscale, pyramid } from "./render/mesh.js";
import { SPRITE_VERTEX, SPRITE_FRAGMENT, ATLAS_CELL, ATLAS_COLS, ATLAS_SLOTS, ATLAS_ROWS, signOf, signHeight, signShift } from "./render/atlas.js";
import { program, meshProgram } from "./render/webgl.js";
import { releaseBoat, drawBoat, dependencyVoyage, drawBuildingShadow, drawRain, lightning } from "./render/buildings.js";
import { terrainContext, tileResolver } from "./render/tiles.js";
import { sampleEntity, tileSample } from "./render/tile-sample.js";
import { tileModel } from "./ui/game-models.js";
import { physicalGame } from "./ui/physical-game.js";
import { drawFreeLot, drawDistrictLot, drawRiver } from "./render/lots.js";
import { FACTIONS, factionHues, factionOfDistrict, factionTheme } from "./render/factions.js";
import { buildDescendantLinks, drawSignals } from "./render/layers.js";
import { seaColor, drawSea, drawSlots, drawShipping, visibleTowns } from "./render/islands.js";
import { architectureOf } from "./architecture.js";
import { createEditor, AGENT } from "./editor.js";
import { createCityDatabase, createMinimap, drawNetwork, failing, buildingTone as toneOf, pipelineRows, aiTrustRows, adoptionRows,
  architectureRows, provenanceRows, otelRows } from "./minimap.js";
import { rows } from "./query.js";
import { stackBlockerReason } from "./model.js";
import { createQueueTable } from "./queue-table.js";
import { createPlaybookTable, createResidentTable, DEV_STATE, decisionDetails, workDetails as playbookDetails } from "./playbooks/table.js";
import { inspectorTabs } from "./ui/team.js";
import { createSimulator } from "./townbyte/simulator.js";
import { openPromptByte } from "./townbyte/editor.js";
import { gameSource } from "./townbyte/history.js";
import { fileContents } from "./townbyte/highlight.js";
import { isPages } from "./deployments.js";
import { deploysPages } from "./actions.js";
import { runDetails } from "./run-log.js";
import { createPlaybookTiles } from "./playbooks/tiles.js";
import { renderPlaybook } from "./playbooks/render.js";
import { createDrafts, liveProfile, STARTERS } from "./live-table.js";
import { ACTIONS } from "./actions-table.js";
import { createIssueForm } from "./issue-form.js";
import { taskDialog, simulatedTaskDialog, sessionStatus } from "./task-dialog.js";
import { createSound, defineSound } from "./sound.js";
import { appleKeyboard, elements, keyLabel } from "./dom.js";
import { dictation } from "./dictation/control.js";
import { brands as nativeColors, icons as nativeIcons } from "./render/brands.js";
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
const LIVE_ASSIGNEES = [["copilot", "Copilot"], ["mona", "You (Mona)"]];
// Why Run workflow is off for an Actions run, by runStatus() reason.
const RUN_BLOCKED = { trigger: "This workflow has no workflow_dispatch trigger, so GitHub cannot run it by hand" };
const WORK_ACTION = { review: "Reviewing", investigate: "Investigating", repair: "Fixing", code: "Coding", delegate: "Delegating",
  assign: "Assigning", place: "Placing", closeEpic: "Closing",
  specify: "Specifying", clarify: "Clarifying", reviewSpec: "Reviewing specification", writeTests: "Writing tests",
  checkBehavior: "Checking behavior", explore: "Exploring", stabilizeTests: "Stabilizing tests" };
const PLANNING_ACTIVITY = { createIssue: "Planning an issue", createEpic: "Planning an epic" };
const WORK_PHASE = { preparing: "Preparing", concentrating: "Focusing on", interrupted: "Interrupted on", recovering: "Refocusing on", validating: "Validating",
  think: "Thinking about", writeTests: "Writing tests for",
  edit: "Editing", build: "Building", test: "Running tests for", debug: "Debugging", use: "Manually testing",
  brief: "Briefing agent on", answering: "Answering Copilot about", verify: "Verifying" };
const BADGE_RADIUS = 9;
const DISPATCH_HEIGHT = 0.96;
const SETTLED_SIGNS = new Set(["pull:merged", "issue:closed"]), SETTLED_SIGN_ZOOM = 60;
const BADGE_OFFSETS = [[0.8, 0.8], [-0.8, 0.8], [0, 1.15], [1.15, 0], [-1.15, 0]];

// Prefer the lower corners, keeping the space above the avatar free for speech and names.
function badgePosition(p, radius, obstacles, width, height) {
  let best, lowest = Infinity;
  for (const [dx, dy] of BADGE_OFFSETS) {
    const x = p.x + dx * radius, y = p.y + dy * radius;
    let cost = Math.max(0, BADGE_RADIUS - Math.min(x, width - x, y, height - y)) * 4;
    for (const o of obstacles) {
      if (o === p) continue;
      const overlap = Math.min(o.r + BADGE_RADIUS - Math.abs(x - o.x),
        y - o.top + BADGE_RADIUS, o.bottom - y + BADGE_RADIUS);
      if (overlap > 0) cost += overlap * o.weight;
      if (cost >= lowest) break;
    }
    if (cost < lowest) { best = { x, y }; lowest = cost; }
    if (!cost) break;
  }
  return best;
}

let tooltipId = 0;
function view(container, input, options = {}, surface = {}) {
  const doc = container.ownerDocument, win = doc.defaultView || root, h = elements(doc);
  // Zen mode: a read-only town without controls, filmed by the story director.
  const cue = options.mosaic?.cutScene !== undefined ? options.mosaic : null;
  if (cue && Object.keys(cue).some(key => !["cutScene", "args"].includes(key))) fail("mosaic: expected only cutScene and args");
  let mosaic = options.mosaic === undefined || cue ? null : compileMosaic(options.mosaic);
  const zen = !!options.zen || !!mosaic || !!cue;
  // Read only: players watch and inspect, but no control files, edits, crafts, runs or reviews anything.
  // Scripts holding the world (an embedding slide, a test) can still drive it.
  const readOnly = zen || !!options.readOnly;
  if (zen) options = { ...options, issues: false, editor: false, sessions: false, minimap: false, links: false, players: false, navigationButtons: false, lotAction: null };
  const locale = canonicalLocale(options.locale ?? win.navigator?.language ?? "en");
  const room = sharedRoom(options.room), inRoom = () => roomActive(room);
  // macOS reserves Control-click for the context menu.
  const MOD = appleKeyboard(win) ? "\u2318" : "Ctrl";
  const alt = keyLabel("Alt", win), detailsKey = keyLabel("Alt+Enter", win);
  if (options.game != null && options.map != null) fail("pass the map inside options.game, not both options.game and options.map");
  if (options.extensions !== undefined && (!Array.isArray(options.extensions) || options.extensions.length > 63)) fail("extensions must be an array of up to 63 UI manifests");
  // options.world draws an existing world or a connected client replica (see net/client.js) instead of a new world.
  if (options.world != null && (input != null || options.game != null || options.map != null)) fail("pass either options.world or the data and game, not both");
  // options.live: a for-real client (see real.js) whose repository state the city follows; writes go to GitHub.
  const live = options.live ?? null;
  const playbooks = !room && !options.playlist && options.playbooks !== false;
  let greeting = null;
  if (live && (options.world != null || typeof live.act !== "function" || typeof live.on !== "function" || !live.data)) fail("options.live must be a connected for-real client with data (await client.ready) and no options.world");
  const world = options.world ?? createWorld(live ? live.data : input, options.game ?? (options.map != null ? { map: options.map } : undefined), {
    live: !!live, history: !!options.playlist, lots: live?.lots ?? options.lots, get rateLimits() { return live?.rateLimits; },
    get heldWalker() { return greeting?.npc; },
    playbooks, checkpoint: options.checkpoint, playbookState: options.playbookState, actionState: options.actionState, cognition: options.cognition,
    ecosystem: options.ecosystem, ecosystemState: options.ecosystemState,
  });
  if (!world.model?.byId || typeof world.advance !== "function" || typeof world.on !== "function") fail("options.world must be a world or a connected client; await client.ready first");
  const observed = !!(live || world.live || world.replay);
  const features = world.plan.features || {};
  const board = playbooks ? world.playbooks : null;
  // An embed can hide every crafting table; a game controls the two editors independently.
  const npcEditor = options.editor !== false && features.npcEditor !== false;
  const visibleNpcs = () => features.people === false ? [] : world.npcs;
  options = { ...options };
  for (const key of ["issues", "editor", "sessions", "minimap", "links", "sound", "motion", "players"]) {
    if (features[key] === false || key === "sessions" && features.agents === false || key === "players" && features.people === false) options[key] = false;
  }
  let source = world.model, model = source, plan = world.plan, islands = null;
  const pads = new Map();
  const readPads = gamepadInput(win);
  function cameraPosition(e) {
    return e?.kind === "person" ? features.people !== false && world.npc(e.id) : e && plan.lots.get(e.id);
  }
  function locateTargets(edit) {
    const targets = new Map();
    for (const ref of edit?.targets ?? []) {
      const pad = pads.get(ref);
      const e = pad ?? resolveRef(model, ref), person = e?.kind === "person";
      const at = pad?.point ?? cameraPosition(e);
      if (!at) fail(`mosaic: no positioned tile or NPC for ${ref}`);
      targets.set(ref, { id: e.id, person, x: at.x, z: at.z, vx: 0, vz: 0, time: null });
    }
    return targets;
  }
  let mosaicTargets = locateTargets(mosaic);
  const sound = options.sound === false ? null : createSound(defineSound(options.sound ?? true), {
    audio: options.audio, timer: win,
    // Cues about a building pan towards where it stands on screen.
    pan: d => { const at = plan.lots.get(d?.id) || plan.lots.get(d?.agent) || plan.lots.get(d?.target); return at ? project(basis(), at.x, 0, at.z).x / Math.max(1, width) * 2 - 1 : 0; },
  });
  if (!doc.getElementById("repotown-city-css")) doc.head.appendChild(h("style", { id: "repotown-city-css", textContent: CSS }));
  const label = options.label || `${model.name} repository city`;
  const canvasLabel = `${label}. Drag to pan, wheel to zoom, ${canvasControls}. Use the building list to navigate with a keyboard.`;
  let canvas = surface.canvas ??= h("canvas", { class: "ccity-gl", tabIndex: 0, role: "img", "aria-label": canvasLabel });
  // Let the browser handle modified clicks and context menus on the underlying item link.
  const cover = h("a", { class: "ccity-cover", target: "_blank", rel: "noopener noreferrer", draggable: false, tabIndex: -1 });
  if (!surface.release) cover.append(canvas);
  const labels = h("canvas", { class: "ccity-labels", "aria-hidden": "true" });
  const cursor = h("div", { class: "ccity-cursor", hidden: true, "aria-hidden": "true" });
  let keyboardCursor = false, cursorX = 0.5, cursorY = 0.5, cursorMotion = null;
  function updateCanvasLabel() {
    canvas.setAttribute("aria-label", keyboardCursor
      ? `${canvasLabel} Arrow keys move the cursor, Enter or Space clicks, Shift plus arrows pans.`
      : canvasLabel);
  }
  const stats = h("div", { class: "ccity-stats", role: "list" });
  const bar = h("div", { class: "ccity-bar", role: "toolbar" });
  const head = h("div", { class: "ccity-head" }, stats);
  const links = options.links !== false;
  // An automatic preview must never fall back to a request with the user's cookies.
  const previewSites = links && win.isSecureContext && "credentialless" in win.HTMLIFrameElement.prototype;
  const tooltipContent = h("div");
  const tooltip = h("div", { class: "ccity-tip", role: "tooltip", id: `repotown-city-tip-${++tooltipId}`, hidden: true }, tooltipContent);
  const details = h("dialog", { class: "ccity-details", "aria-labelledby": `${tooltip.id}-title`, closedby: "any" });
  // Keep viewer-local navigation separate from high-volume simulation events and room traffic.
  const history = [];
  let navigationStep = 0, inspected = null;
  function navigate(type, id) {
    history.push({ seq: ++navigationStep, frame: world.frame, t: Math.round(world.time * 1000) / 1000, type, id });
    if (history.length > 100) history.shift();
  }
  const detailFields = h("dl"), sections = h("div", { class: "ccity-inspector" }), actions = h("div");
  const list = h("div", { class: "ccity-sr", role: "group" });
  const info = h("div", { class: "ccity-info", role: "status", "aria-live": "polite" });
  const brands = new Map(Object.entries(nativeIcons).map(([id, paths]) => [id, { paths, ...nativeColors[id] }]));
  // Inline Octicons and brand marks are decorative; the label carries the meaning.
  const octicon = (name, color) => {
    const mark = brands.get(name);
    const svg = octiconSvg(doc, mark?.paths ?? OCTICONS[name] ?? [], color);
    if (mark) svg.setAttribute("fill-rule", "evenodd");
    return svg;
  };
  const readEconomy = () => observed ? null : world.economy?.();
  let ledger = readEconomy();
  function tileMetrics(item, compact = false) {
    if (!ledger || !item) return [];
    if (item.sessionPrompt) return [["session", item.sessionAic]];
    const factory = item.kind === "agent" && !item.lab && ledger.factories[item.id];
    if (factory) {
      const metrics = [];
      if (factory.lastAic != null) metrics.push(["last", factory.lastAic]);
      if (factory.spent && factory.spent !== factory.lastAic && (!compact || factory.lastAic == null)) metrics.push(["month", factory.spent]);
      if (factory.runs || factory.value) metrics.push(["value", factory.value]);
      return metrics;
    }
    const value = ledger.targetValue[item.id];
    return value > 0 ? [["value", value]] : [];
  }
  const metricText = (key, value) => message(`economy.${key}`).replace("{value}", numbers.format(value));
  function metric(key, value, compact = false) {
    const earned = key === "value", text = metricText(key, value);
    const title = `${message(earned ? "economy.adopted" : "economy.credits")}: ${text}`;
    return h("span", { class: "ccity-metric", title, "aria-label": title, role: "img" },
      octicon(earned ? "operational-value" : "aic", "currentColor"), compact ? numbers.format(value) : text);
  }
  function economyMetrics(item, compact = false) {
    const metrics = tileMetrics(item, compact).map(([key, value]) => metric(key, value, compact));
    const stats = item?.kind === "hall" ? ledger?.adoption : ledger?.factories[item?.id]?.adoption;
    if (!compact && stats?.delivered) metrics.push(h("small", {}, renderTemplate(message("economy.delivery"), stats)));
    return metrics;
  }
  // Clicking an agent factory opens its workflow editor (WHEN trigger, DO tools, THEN safe outputs); clicking an Actions run
  // opens its GitHub Actions crafting table (jobs, steps, needs, on, runs-on, permissions) whose result slot dispatches it.
  // A live city edits the real workflow files when it can write (see live-table.js): the tables change drafts, and
  // Propose opens a pull request with them. A read-only live city opens both read only: its workflows change on GitHub,
  // so the tables show the city's view of each workflow and link to the real one.
  const writing = live?.mode === "write" && !inRoom();
  const playerActions = world.game.playerActions;
  const localActions = () => playerActions && !readOnly && !observed && !world.replicated && !inRoom() && !options.playlist;
  const drafts = live && writing && options.editor !== false && typeof live.source === "function" ? createDrafts() : null;
  const editing = playerActions && !world.replay && options.editor !== false && typeof world.setWorkflow === "function";
  const simulateTasks = playerActions && options.sessions !== false && !observed && !readOnly && typeof world.startSession === "function";
  const liveTasks = options.sessions !== false && live?.tasks;
  const lotAction = localActions() && features.issues !== false && typeof world.fileIssue === "function" ? options.lotAction : null;
  const specOf = e => (drafts ? drafts.spec(e.id) : e.workflow);
  // New workflow files a live city crafts on an empty lot, by id, until Propose adds them in a pull request.
  const created = new Map();
  const tableEnv = {
    h, world, octicon, readOnly: readOnly || !!live && !drafts, locked: readOnly,
    ...(readOnly && { lockNote: "Read only: you can inspect this town but not change it" }), entity: id => created.get(id) ?? world.model.byId.get(id), tone: name => `var(--city-${name}, ${hex(theme?.[name] || [0.5, 0.5, 0.5])})`,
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
    onOpen: e => {
      navigate("editor", e.id); sound?.ui("editor");
      host.classList.add("ccity-crafting");
      options.onEditor?.(true);
    },
    onDispatch: ok => sound?.ui("dispatch", { ok }),
    onClose: () => {
      navigate("closeEditor", null); host.classList.remove("ccity-crafting"); options.onEditor?.(false);
      if (doc.activeElement === doc.body || doc.activeElement?.closest(".ccity-wf[hidden]")) canvas.focus({ preventScroll: true });
      schedule();
    },
  };
  const table = profile => createEditor(tableEnv, drafts ? liveProfile(profile, drafts, { run: e => runLive(e), save: e => proposeLive(e) }) : profile);
  const agentTable = editing && features.agents !== false ? table(AGENT) : null;
  const actionsTable = editing && features.runs !== false && (drafts || typeof world.setActions === "function") ? table(ACTIONS) : null;
  const queueTable = options.editor !== false && features.queues !== false ? createQueueTable({ ...tableEnv, readOnly: !playerActions || readOnly || observed || typeof world.dispatchWork !== "function" }) : null;
  const catalog = board && npcEditor ? createPlaybookTiles(world, options.playbookLibrary, () => sync()) : null;
  if (catalog) ({ model, plan } = catalog.project(null));
  // The board's meeting room is a local lot like the playbook tables; its state follows the current briefing.
  const meetingState = () => {
    const session = board?.room().session;
    return session?.action === "dinner" ? (session.present.length ? CAFETERIA : "idle") : session ? MEETING_ROOM : "idle";
  };
  const readEpisodes = options.playlist || live && inRoom() ? null : (live ?? world).episodes;
  const newMonitor = () => soc2Monitor(world, readEpisodes, options.soc2Policy, options.soc2Reviews);
  let monitor = options.goal === "soc2" ? newMonitor() : null;
  let meetingNow = null, centerId = null, soc2Id = null;
  function soc2(enabled) {
    if (enabled === undefined && !monitor) return newMonitor().scan();
    if (enabled === false) {
      if (!monitor) return null;
      monitor = null;
    } else {
      monitor ??= newMonitor();
      monitor.scan();
    }
    seenVersion = NaN;
    sync();
    return monitor && { ...monitor.report, tileId: soc2Id };
  }
  function furnish(previous = null) {
    // Local stations never change repository topology or simulation pathfinding.
    function station(id, kind, state, neighborhood) {
      while (model.byId.has(id) || plan.lots.has(id)) id += ":";
      const tile = { id, kind, state, label: KIND_NAMES[kind], neighborhood };
      model = { ...model, byId: new Map(model.byId).set(id, tile), entities: model.entities.concat(tile) };
      plan = withPlaybookLots(plan, [tile], previous);
      return id;
    }
    centerId = world.production?.otel ? station("otel:center", "observatory", "installed", "Telemetry") : null;
    if (monitor?.due()) monitor.scan();
    soc2Id = monitor ? station("soc2:center", "soc2", monitor.report.state, "Compliance") : null;
    const portal = world.portal;
    if (portal) {
      const byId = new Map(model.byId).set(portal.id, portal);
      for (const p of model.people) if (world.isAway(p.id)) byId.delete(p.id);
      model = { ...model, byId, people: model.people.filter(p => byId.has(p.id)), entities: model.entities.concat(portal) };
    }
    if (!plan.lots.has(MEETING_ROOM) && !plan.lots.has(CAFETERIA)) return;
    meetingNow = meetingState();
    for (const [id, label] of [[MEETING_ROOM, "Meeting room"], [CAFETERIA, "Cafeteria"]]) {
      if (!plan.lots.has(id) || model.byId.has(id)) continue;
      const room = { id, kind: "meeting", label, state: meetingNow === id ? "active" : "idle" };
      model = { ...model, byId: new Map(model.byId).set(id, room), entities: model.entities.concat(room) };
    }
  }
  furnish();
  const bookEnv = { ...tableEnv, catalog, face: avatar => face(avatar), entity: id => model.byId.get(id),
    selectTile(id) {
      select(id, true);
      if (list.contains(doc.activeElement)) [...list.querySelectorAll("button")].find(b => b.dataset.id === id)?.focus({ preventScroll: true });
    },
  };
  const playbookTable = catalog ? createPlaybookTable(bookEnv) : null;
  const residentTable = catalog ? createResidentTable(bookEnv) : null;
  const tables = [agentTable, actionsTable, queueTable, residentTable, playbookTable].filter(Boolean);
  // A live city that can write builds by crafting a new workflow file; a draft left unproposed reopens on the next build.
  const liveBuild = !!drafts && !!(agentTable || actionsTable);
  function craftNew(kind) {
    const t = kind === "agent" ? agentTable : kind === "run" ? actionsTable : null;
    if (!t) return false;
    const id = `new-${kind}`;
    if (!created.has(id)) {
      const known = new Set(world.model.entities.map(e => drafts.has(e.id) && drafts.get(e.id).path).filter(Boolean));
      drafts.create(id, kind, STARTERS[kind], { branch: model.branch.label, name: kind === "agent" ? "agent" : "ci", taken: path => known.has(path) });
      const e = kind === "agent" ? { id, kind, label: "New agentic workflow", engine: "copilot", state: "new", farm: false }
        : { id, kind, label: "New Actions workflow", state: "new", workflow: { runsOn: "ubuntu-latest" } };
      // The header names the file the draft will add, which follows its prompt heading or name:.
      created.set(id, Object.defineProperty(e, "ref", { enumerable: true, get: () => drafts.get(id)?.path.split("/").pop() }));
    }
    for (const other of tables) if (other !== t) other.close();
    return t.open(id);
  }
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
    get el() { return (tables.find(t => t.id) || tables[0]).el; },
    get id() { return tables.find(t => t.id)?.id ?? null; },
    open(id) {
      id = String(id);
      const entity = model.byId.get(id);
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
  const filing = playerActions && !world.replay && !readOnly && options.issues !== false && (live ? writing : typeof world.fileIssue === "function");
  const editingIssues = (filing || !!lotAction) && (writing || typeof world.editIssue === "function");
  const discussion = board && world.game.simulation?.deliberation && !observed && !world.model.host && !world.replicated ?
    discussionInspector(h, octicon, world, localActions) : null;
  const serviceInspector = (item, selected = null) => architectureInspector(h, octicon, board, item, world.production?.otel ? {
    selected,
    open(service) {
      signalContext.focusService = service;
      dashboardView.show(OBSERVABILITY);
    },
  } : null);
  const inspectors = item => [serviceInspector(item), discussion?.entry(item)].filter(Boolean);
  let hoverLot = null, menuLot = null, menuReturn = null, pickKey = null, pickAnchor = null;
  let issueTemplates, navigationGroups, lotActions;
  const permit = filing || lotAction ? createIssueForm({
    templates: () => issueTemplates,
    h, octicon, world, links: options.links, tableHeader,
    inspectors,
    fields: options.issueFields,
    ...(options.issueAssignees && { assignees: options.issueAssignees }),
    avatar: id => AVATAR_FILES[id] ? face(id) : id === "copilot" ? octicon("copilot", "currentColor") : null,
    ...(live ? { assignees: LIVE_ASSIGNEES, labels: () => live.labels || [], submit: submitLive } : {}),
    ...(typeof live?.issue === "function" ? { loadIssue: id => live.issue(id) } : {}),
    postComment(id, body) {
      if (live) return writeLive(`comment on ${model.byId.get(id)?.ref || id}`, { type: "issue.comment", id, body });
      if (!world.comment(id, body, "You")) fail("could not post the comment");
      sync();
      return true;
    },
    onOpen: () => { navigate("issue", permit.editing); sound?.ui("editor"); },
    ...(!live && {
      inspectPull(id) {
        const pull = model.byId.get(id);
        if (pull?.kind !== "pull") return;
        permit.close(false);
        showDetails(pull);
      },
    }),
    onFile: (id, issue, lot) => {
      sync(); if (issue) select(id, true); sound?.ui("issue", { id });
      // The form just closed behind its opener (a lot menu item or a hidden dialog): keep keyboard players in the town.
      const here = doc.activeElement;
      if (!here || here === doc.body || !here.checkVisibility?.()) canvas.focus({ preventScroll: true });
      const district = plan.map.districts[lot?.district || "issue"];
      announceText(live ? `Filed ${issue?.ref || id} on GitHub.` : `Filed ${issue.label}: a new zoned plot in the ${district} district.`);
      if (issue) options.onIssue?.(issue);
    },
    onEdit: issueEdited,
    onDiscard: options.onIssueDiscard,
    onClose: id => { navigate("closeIssue", id); schedule(); },
  }) : null;
  function issueEdited(id, issue, changed) {
    sync(); sound?.ui("issue", { id });
    const state = changed?.includes("state") && issue?.state;
    announceText(`${state === "closed" ? "Closed" : state === "open" ? "Reopened" : "Saved"} ${issue?.ref || issue?.label || id}${live ? " on GitHub" : ""}.`);
    if (issue) options.onIssueEdit?.(issue, changed);
  }
  // ----- for real: writes change the real repository, so the first one in a tab asks for confirmation -----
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
      showDetails(model.branch)?.showCode();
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
    const { about: _about, ...fields } = issue;
    if (kind === "edit" && !Object.keys(fields).length) return Promise.resolve({ id, changed: [] });
    const action = kind === "file"
      ? { type: "issue.create", ...fields }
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
  const pickFilter = h("input", { type: "search", "data-control": "picker.filter", class: "ccity-pick-filter", autocomplete: "off" });
  const pickItems = h("div", { class: "ccity-pick-items" });
  const pickMenu = h("div", { class: "ccity-build ccity-pick", role: "dialog", "aria-labelledby": pickHead.id, hidden: true }, pickHead, pickFilter, pickItems);
  const daylight = h("span", { class: "ccity-chip ccity-daylight" });
  const dayCount = h("b");
  const foot = h("div", { class: "ccity-foot" }, daylight);
  const dashboardDock = h("div", { class: "ccity-dashboard-dock", role: "group", "aria-label": "Dashboards and projects" });
  foot.append(dashboardDock);
  const zenCaption = zen ? (() => {
    const title = h("span", { class: "ccity-zen-title" }), line = h("span", { class: "ccity-zen-line" });
    return { el: h("div", { class: "ccity-zen-caption", role: "status", "aria-live": "polite", hidden: true }, title, line), title, line };
  })() : null;
  const controls = h("div", { class: "ccity-hud" }, head, bar);
  const map = h("div", { class: "ccity-map" }, cover, labels, cursor, buildMenu, pickMenu, controls,
    foot, tooltip, list, tables.map(t => t.el), permit?.el, live ? realBox : null, zenCaption?.el);
  // Card art reuses the tile previewer, so a face shows the installed design in the current theme.
  const cardArt = new Map();
  function tileArt(kind) {
    if (!cardArt.has(kind) && localTiles.tileFor) {
      try {
        const url = tileSample({ doc, model, plan, tileFor: localTiles.tileFor, openStyle: localTiles.lotStyles.get("open"),
          T: theme ?? readTheme(), basis: basis(), traffic: null }, { kind }).dataUrl;
        if (url) cardArt.set(kind, url);
      } catch (error) {
        console.warn(`RepoTown card art: ${error.message}`);
        cardArt.set(kind, null);
      }
    }
    return cardArt.get(kind) ?? null;
  }
  function refreshCardArt() {
    cardArt.clear();
    cards.refresh();
  }
  const cards = createCardHost(map, world.seed, () => { refitTown(); schedule(); }, tileArt);
  let cardGameOpen = false;
  const cardGames = gameBoard(map, world, active => {
    if (active && !cardGameOpen && details.open) details.close();
    cardGameOpen = active;
    cards.suspend(active);
    refitTown();
    schedule();
  }, tileArt, readOnly || observed);
  const hasCards = () => cards.active || cardGames.active;
  const resolveFacts = id => model.byId.has(id) ? itemFacts(model.byId.get(id)) : null;
  const chat = liveTasks ? taskDialog(h, octicon, live, (id, source) => {
    if (["issue", "pull"].includes(model.byId.get(source)?.kind) && active && gl && world.deliverSession(source, id)) {
      sync();
      select(source, true);
    } else if (model.byId.has(id)) select(id, true);
  }, resolveFacts) : null;
  function sessionStarted(id) {
    sync(); select(id, true); sound?.ui("build", { id });
    // The dialog's opener may be gone (an inspector closed behind it): keep keyboard players in the town.
    if (!doc.activeElement || doc.activeElement === doc.body || doc.activeElement.closest("dialog:not([open])")) canvas.focus({ preventScroll: true });
  }
  const simChat = simulateTasks ? simulatedTaskDialog({ h, octicon, world, sync, selected: sessionStarted, resolveFacts, economyMetrics }) : null;
  // Cancelling leaves no session to select: keep keyboard players in the town when the opener is gone.
  for (const dialog of [chat, simChat]) dialog?.el.addEventListener("close", () => {
    const here = doc.activeElement;
    if (active && (!here || here === doc.body || !here.checkVisibility?.())) canvas.focus({ preventScroll: true });
  });
  const host = h("div", { class: zen ? "ccity ccity-zen" : "ccity", role: "region", "aria-label": label }, map, info, details, ...[chat, simChat].filter(Boolean).map(dialog => dialog.el));
  // Keep inherited theme tokens available after moving to full screen.
  const themeProbe = h("span", { class: "ccity", "aria-hidden": "true", style: "display:none" });
  container.append(host, themeProbe);

  const listeners = [dictation(host)], canvasListeners = [];
  const on = (el, event, fn, opts) => {
    if (el === canvas) canvasListeners.push({ event, fn, opts });
    else {
      el.addEventListener(event, fn, opts);
      listeners.push(() => el.removeEventListener(event, fn, opts));
    }
  };
  if (options.minimap != null && typeof options.minimap !== "boolean" && (typeof options.minimap !== "object" || Array.isArray(options.minimap))) fail("options.minimap must be a boolean or { layer, open, layers }");
  // Islands share the canvas, but each viewer owns its contributions.
  const tileSets = surface.tileSets ??= new WeakMap();
  const localTiles = { lotStyles: new Map(), tileFor: null, kinds: [], readEpisodes };
  tileSets.set(host, localTiles);
  // The HUD minimap (minimap.js): the whole city with a data layer; clicks and drags move the camera.
  const community = board && world.game.simulation?.organization && !observed && !world.model.host ?
    communityView(world, () => npcEditor && localActions()) : null;
  const signalContext = { connections: [] };
  const cityData = {
    ecosystem: world.ecosystem,
    economy: () => ledger,
    production: () => world.production,
    pipeline: () => world.pipeline,
    aiTrust: board && world.game?.simulation?.aiTrust ? () => board.aiTrust?.() : null,
    adoption: community && world.game.simulation.adoption ? () => board.adoption() : null,
    architecture: board && world.game?.simulation?.architecture ? () => board.architectureTelemetry?.() : null,
    network: layer => layer === "observability" ? observedLinks(world.production?.otel, signalContext.mapTrace, centerId) :
      community?.network(layer),
    repairs: () => board?.repairs() ?? [],
    flow: id => {
      const focus = world.npc(id)?.memory?.focus;
      const flow = focus ? { cognitiveState: focus.state, cognitiveTask: focus.target, flowLevel: focus.level, flowThreshold: focus.threshold } :
        world.playbooks?.flow(id);
      return community ? { ...flow, ...community.sample()?.rows.get(id) } : flow;
    },
    delivery: () => world.playbooks?.delivery(),
    model: () => model, tone: toneOf,
    people: () => visibleNpcs().flatMap(n => { const at = npcAt.get(n.id); return at ? [{ id: n.id, x: at.x, z: at.z, avatar: n.person.avatar, busy: !!n.carrying || !!n.seated, error: !!n.error }] : []; }),
  };
  const database = createCityDatabase(cityData);
  const minimap = options.minimap === false ? null : createMinimap(h, on, {
    ...cityData, database, message: key => message(key),
    redraw: () => schedule(),
    visit: name => islands?.choose(islands.towns.find(t => t.viewer.model.name === name)),
    mounted: name => islands?.towns.some(t => t.viewer.model.name === name),
    lotStyle: district => localTiles.lotStyles.get(district),
    theme: () => theme || readTheme(), plan: () => plan,
    picker: key => VITALS[key].items(),
    viewport: () => { const b = basis(); return [[0, 0], [width, 0], [width, height], [0, height]].map(([x, y]) => ground(b, x, y)); },
    at: e => lotOf(e.id) ?? null,
    selected: () => selected,
    district: kind => plan.map.districts[kind] || KIND_NAMES[kind] || kind, describe: e => describe(e),
    center(x, z, animate) {
      cityLayers.graphView?.back();
      stopFollowing();
      hideTooltip();
      if (animate) moveTo({ x, z }); else { camera.x = x; camera.z = z; motion = null; schedule(); }
    },
    choose: (id, event) => {
      const item = model.byId.get(id);
      if (item && !modifiedClick(event, item)) clickItem(item);
    },
    hover(id, point) { if (id) showTooltip(id, point, minimap.canvas); else if (tooltipTarget === minimap.canvas) hideTooltip(); },
    zoom: f => zoom(f), changed: refreshMinimap, listChanged: refreshQueryList,
  }, { layer: options.minimap?.layer, open: options.minimap?.open, layers: options.minimap?.layers });
  if (minimap) on(minimap.listButton, "click", () => {
    const { picker, queryList, listButton } = minimap;
    if (picker) commands.get(`pick.${picker}`).run(listButton);
    else if (queryList) {
      if (pickKey === queryList.key) closePick();
      else openPick(queryList.key, listButton);
    }
  });
  function refreshMapList() {
    if (!minimap) return;
    const { listButton, picker, queryList } = minimap;
    const key = queryList?.key ?? picker;
    const list = queryList ?? (picker && VITALS[picker]);
    if (!list && listButton.hidden) return;
    const enabled = queryList ? queryList.items().length > 0 : picker && commands.get(`pick.${picker}`)?.enabled;
    const focused = doc.activeElement === listButton || pickAnchor === listButton && pickMenu.contains(doc.activeElement);
    if (pickAnchor === listButton && (key !== pickKey || !minimap.open || !enabled)) closePick(false);
    listButton.hidden = !list;
    if (list) {
      listButton.dataset.pick = key;
      listButton.disabled = !enabled;
      listButton.setAttribute("aria-expanded", String(pickKey === key));
      const empty = message(queryList && minimap.hasRows ? "map.emptyIds" : "picker.empty");
      const name = message("map.listLabel").replaceAll("{heading}", () => list.heading);
      listButton.setAttribute("aria-label", enabled ? name : `${name}: ${empty}`);
      listButton.title = enabled ? list.heading : empty;
    } else delete listButton.dataset.pick;
    if (focused && pickAnchor !== listButton) {
      const target = !minimap.open ? minimap.el.querySelector("summary") :
        enabled ? listButton : minimap.el.querySelector("[aria-pressed=true]");
      target?.focus({ preventScroll: true });
    }
  }
  function refreshQueryList() {
    refreshMapList();
    if (minimap?.queryList && pickAnchor === minimap.listButton) {
      renderPick();
      positionPick();
    }
  }
  let lastMap = minimapState(minimap);
  function refreshMinimap() {
    const next = minimapState(minimap);
    const toggled = next.minimapOpen !== lastMap.minimapOpen;
    if (toggled) navigate(next.minimapOpen ? "openMap" : "closeMap", next.minimapLayer);
    if (next.minimapLayer !== lastMap.minimapLayer) navigate("mapLayer", next.minimapLayer);
    lastMap = next;
    refreshQueryList();
    hud.update(next);
    if (minimap && toggleMap.pressed !== minimap.open) {
      toggleMap.pressed = minimap.open;
      hud.command("minimap.toggle", toggleMap);
    }
    // Only follow toggles in a map-first presentation. Opening Map during ordinary play keeps the camera still.
    if (toggled && options.minimap?.open && !minimap.el.hidden) refitTown();
    if (toggled) cityLayers.graphView?.reframe();
    schedule();
  }
  const systemReduced = win.matchMedia?.("(prefers-reduced-motion: reduce)");
  if (options.motion === false || options.staticScene) host.classList.add("ccity-no-motion");
  const reduceCameraMotion = () => options.motion === false || systemReduced?.matches;
  const reducedMotion = () => options.staticScene || reduceCameraMotion();
  const gameRate = options.simulationRate ?? (options.realTime === true ? 1 : GAME_SECONDS_PER_SECOND);
  const params = new URLSearchParams(win.location?.search);
  let manual = params.has("cityTime")
    && !inRoom() && !params.has("room") && !/(?:^#|&)room=/.test(win.location?.hash)
    && !live && !options.world && options.playlist == null && !options.picker;
  let start = win.performance.now(), wall = 0;
  const clock = () => manual ? wall : (win.performance.now() - start) / 1000;
  let destroyed = false, active = options.active !== false, frame = 0, simTime = 0, lastTick = 0;
  let lighting = "solar";
  let selected = null, hovered = null, hoverPoint = null, overlay = null, marker = null, returnFocus = null, tooltipTarget = null, tooltipPoint = null;
  let tooltipPreview = null, tooltipItem = null, tooltipWidgets = [], tooltipDevState;
  let width = 1, height = 1, ratio = 1, theme = null, bars = [], born = new Map(), flash = new Map(), npcAt = new Map(), districts = [];
  let yawStep = 0;
  let boat = null, launchAt = 0, firstDock = 0;
  const voyages = new Map();
  let arrival = null;
  // A short glow over the item the view just centred on, so the eye finds it: { id, at } while it plays.
  let beacon = null;
  const BEACON = 1.8;
  const beaconState = () => {
    if (!beacon) return null;
    const p = (clock() - beacon.at) / BEACON, e = model.byId.get(beacon.id);
    const at = !e || p >= 1 ? null : e.kind === "person" ? npcAt.get(e.id) : lotOf(e.id);
    if (!at) { beacon = null; return null; }
    if (spotlight && e.id === selected) return null;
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
  const forcedColors = win.matchMedia?.("(forced-colors: active)");
  function readTheme() {
    const cs = win.getComputedStyle(overlay ? themeProbe : host), token = name => cs.getPropertyValue(name).trim();
    const bg = rgb(forcedColors?.matches ? cs.backgroundColor : token("--city-bg") || token("--ui-bg"), "#0d1117");
    const light = 0.2126 * bg[0] + 0.7152 * bg[1] + 0.0722 * bg[2] > 0.5;
    const fg = readable(rgb(forcedColors?.matches ? cs.color : token("--city-fg") || token("--ui-hi"), light ? "#1f2328" : "#f0f6fc"), bg);
    const t = { light, bg, fg, muted: readable(rgb(token("--ui-fg"), light ? "#59636e" : "#9198a1"), bg),
      line: rgb(token("--city-line") || token("--ui-line"), light ? "#d1d9e0" : "#3d444d"),
      categories: categorical(bg) };
    const colors = semanticColors(token, light, bg, rgb);
    for (const name of tones) t[name] = colors[name];
    t.ground = rgb(token("--city-ground"), hex(mix(bg, fg, light ? 0.05 : 0.045)));
    t.road = rgb(token("--city-road"), hex(mix(bg, fg, light ? 0.16 : 0.12)));
    t.building = rgb(token("--city-building"), hex(mix(bg, fg, light ? 0.3 : 0.22)));
    t.roof = rgb(token("--city-roof"), hex(mix(t.building, light ? [0, 0, 0] : fg, 0.18)));
    t.park = rgb(token("--city-park"), hex(mix(t.ground, colors.ok, light ? 0.06 : 0.045)));
    t.factions = factionHues(token, rgb, forcedColors?.matches);
    t.mono = token("--mono") || "ui-monospace, SFMono-Regular, Menlo, monospace";
    t.sans = token("--sans") || "system-ui, sans-serif";
    return t;
  }
  const stateColor = e => theme[toneOf(e)];

  // ----- WebGL -----
  let gl = null, prog = null, sprite = null, atlasTexture = null, glBuffers = null;
  const atlas = surface.atlas ??= h("canvas", { width: ATLAS_CELL * ATLAS_COLS, height: ATLAS_CELL * ATLAS_ROWS });
  const images = {};
  const assetBase = options.assets ? new URL(options.assets, doc.baseURI).href : new URL("../", import.meta.url).href;
  const { staticSolid, staticAlpha, staticLines, dynSolid, dynAlpha } = surface.meshes ??= {
    staticSolid: buffer(), staticAlpha: buffer(), staticLines: buffer(), dynSolid: buffer(), dynAlpha: buffer(),
  };
  const buildingRanges = new Map();
  let spriteData = new Float32Array(6 * 6 * 64), spriteCount = 0;
  function initGL() {
    try { gl = canvas.getContext("webgl", { antialias: !surface.lowPower, alpha: false, premultipliedAlpha: false, preserveDrawingBuffer: false }) || canvas.getContext("experimental-webgl"); }
    catch { gl = null; }
    if (!gl || gl.isContextLost() || options.renderer === "none") { gl = null; return false; }
    prog = meshProgram(gl);
    sprite = program(gl, SPRITE_VERTEX, SPRITE_FRAGMENT, ["aPos", "aUV", "aAlpha"], ["uMVP", "uTex", "uGhost"]);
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
        const fill = mix(theme[tone], [0, 0, 0], theme.light ? 0 : 0.2);
        ctx.fillStyle = hex(layered() ? mix(fill, grayscale(fill), 0.8) : fill); ctx.fill();
        ctx.lineWidth = 7; ctx.strokeStyle = hex(theme.bg); ctx.stroke();
        const size = r * (slot === "playbook:empty" ? 1.75 : 1.12);
        ctx.translate(cx - size / 2, cy - size / 2); ctx.scale(size / 24, size / 24); ctx.fillStyle = "#ffffff";
        for (const d of OCTICONS[icon]) ctx.fill(new root.Path2D(d));
        ctx.restore();
      } else if (AVATARS.includes(slot)) {
        const ring = slot === "mona" || slot === "tusk" ? theme.info : theme.ok, img = images[slot];
        ctx.fillStyle = hex(theme.building); ctx.fill(); ctx.clip();
        if (useImages && img?.complete && img.naturalWidth) {
          const s = Math.min(img.naturalWidth, img.naturalHeight);
          ctx.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, cx - r, cy - r, r * 2, r * 2);
        } else {
          ctx.translate(cx - r * 0.6, cy - r * 0.6); ctx.scale(r * 1.2 / 24, r * 1.2 / 24); ctx.fillStyle = hex(theme.fg);
          for (const d of nativeIcons.person) ctx.fill(new root.Path2D(d));
        }
        ctx.restore(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.lineWidth = 8; ctx.strokeStyle = hex(ring); ctx.stroke();
      } else {
        const brand = brands.get(slot);
        ctx.fillStyle = brand?.bg ?? "#8957e5"; ctx.fill();
        if (brand?.ring) { ctx.lineWidth = 5; ctx.strokeStyle = brand.ring; ctx.stroke(); }
        if (brand) {
          const s = r * 1.15 / 24; ctx.translate(cx - r * 0.575, cy - r * 0.575); ctx.scale(s, s); ctx.fillStyle = brand.fg ?? "#ffffff";
          for (const d of brand.paths) ctx.fill(new root.Path2D(d), "evenodd");
        }
        ctx.restore();
      }
    });
  }
  function uploadAtlas() {
    if (!gl || gl.isContextLost()) return;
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
  function basis(yaw = camera.yaw, pitch = camera.pitch) {
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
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
  const ground = (b, sx, sy, scale = camera.k) => {
    const xv = (sx - width / 2) / scale, yv = (height / 2 - sy) / scale;
    const o = [b.eye[0] + b.right[0] * xv + b.up[0] * yv, b.eye[1] + b.up[1] * yv, b.eye[2] + b.right[2] * xv + b.up[2] * yv];
    const t = -o[1] / b.forward[1];
    return { x: o[0] + b.forward[0] * t, z: o[2] + b.forward[2] * t };
  };
  function extent(layout = plan) {
    const { minBx, maxBx, minBz, maxBz } = layout.bounds;
    return { x0: PITCH * minBx - 1.5, x1: PITCH * maxBx + 1.5, z0: PITCH * minBz - 1.5, z1: PITCH * maxBz + 1.5 };
  }
  function townGround(layout, { x0, x1, z0, z1 } = extent(layout)) {
    return { x0: x0 - 1, x1: x1 + 1, z0: islands && layout.river ? layout.river.bank : z0 - 1, z1: z1 + 1 };
  }
  function insets() {
    if (overlay) return { top: 0, bottom: 0 };
    const raw = typeof options.inset === "function" ? options.inset(canvas.getBoundingClientRect()) : options.inset;
    const px = v => Math.max(0, Number(v) || 0), out = { top: px(raw?.top), bottom: px(raw?.bottom) };
    if (hasCards()) out.bottom = Math.max(out.bottom, width < height ? height * 0.06 : 100);
    // Never let the bands leave less than a third of the view.
    const spare = Math.max(0, out.top + out.bottom - height * 2 / 3);
    return spare ? { top: out.top * (1 - spare / (out.top + out.bottom)), bottom: out.bottom * (1 - spare / (out.top + out.bottom)) } : out;
  }
  function townSpace() {
    if (!minimap?.open || !minimap.el.checkVisibility({ visibilityProperty: true })) return { available: width, center: width / 2 };
    // A tutorial can scale its whole viewer. Convert the panel edge back to canvas pixels.
    const rect = canvas.getBoundingClientRect(), panel = minimap.el.getBoundingClientRect();
    const scale = width / (rect.width || 1);
    const left = (panel.left - rect.left) * scale, right = (rect.right - panel.right) * scale;
    return left >= right ? { available: left, center: left / 2 } : { available: right, center: width - right / 2 };
  }
  let lastFit;
  const sameView = (a, b) => ["x", "z", "k", "yaw"].every(key => Math.abs(a[key] - b[key]) < 1e-6);
  function refitTown(duration = 420) {
    if (following || zen) return;
    // Follow the available space and a growing town only while the player is still looking at the fitted town.
    const target = motion?.to ?? camera;
    if (!lastFit || !sameView(target, lastFit)) return;
    const previous = lastFit, next = fitCamera(target.yaw);
    // Ignore sub-pixel drift so a busy town doesn't keep the camera in motion.
    if (Math.abs(next.k / previous.k - 1) < 0.01 && Math.hypot(next.x - previous.x, next.z - previous.z) * next.k < 2) lastFit = previous;
    else moveTo(next, duration);
  }
  function fitCamera(yaw = camera.yaw) {
    const saved = { ...camera };
    Object.assign(camera, { yaw, x: 0, z: 0, k: 1 });
    const b = basis(); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const overview = islands?.overview;
    function include(area, y) {
      for (const x of [area.x0, area.x1]) for (const z of [area.z0, area.z1]) {
        const p = project(b, x, y, z); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
      }
    }
    if (overview) {
      for (const { x, z, w, h } of islands.tiles) include({ x0: x - w, x1: x + w, z0: z - h, z1: z + h }, 0);
    } else {
      const ground = townGround(plan);
      if (hasCards()) ground.x1 += cardMargin;
      if (cardGames.active) ground.x0 -= cardMargin;
      include(ground, -0.02);
      const river = plan.river;
      if (river) include({ x0: river.x0, x1: river.x1, z0: islands ? river.z1 : river.z0 - 0.32, z1: river.bank }, 0);
      // Fit roofs above the built-up area, not above the surrounding parkland.
      const lots = lotAction ? [...plan.lots.values(), ...actionLots.filter(lotAction)] : plan.lots.values();
      for (const { id, x, z } of lots) {
        const item = model.byId.get(id), roof = item ? heightOf(item, plan.lots.get(id)) + 0.9 : 0;
        const area = { x0: x - 1.6, x1: x + 1.6, z0: z - 1.6, z1: z + 1.6 };
        include(area, 0);
        if (roof > 0) include(area, roof);
      }
    }
    // inset: screen bands (CSS px) covered by host controls.
    const inset = insets(), top = inset.top + (overview ? 54 : 0);
    const room = Math.max(1, height - top - inset.bottom - (overview ? 16 : 0));
    const { available, center } = townSpace();
    const k = clamp(Math.min((available * 0.9) / (x1 - x0 || 1), (room * (overview ? 0.92 : 0.78)) / (y1 - y0 || 1)), islands || hasCards() ? 1 : 6, 160);
    camera.k = k;
    const g = ground(basis(), width - center + ((x0 + x1) / 2 - width / 2) * k,
      height - (top + room * (overview ? 0.5 : 0.53)) + ((y0 + y1) / 2 - height / 2) * k);
    lastFit = { x: g.x, z: g.z, k, yaw };
    Object.assign(camera, saved);
    return lastFit;
  }
  function moveTo(target, duration = 420) {
    stopFollowing();
    if (reducedMotion() || duration <= 0) { Object.assign(camera, target); motion = null; schedule(); return; }
    motion = { from: { ...camera }, to: { ...camera, ...target }, at: clock(), duration: duration / 1000 }; schedule();
  }
  function fit() {
    sound?.ui("fit");
    if (cityLayers.graphView) return cityLayers.graphView.fit();
    moveTo(fitCamera(camera.yaw + (motion ? motion.to.yaw - camera.yaw : 0)));
  }
  function fitEntities(refs) {
    if (!Array.isArray(refs) || !refs.length || refs.length > 500 || refs.some(ref => typeof ref !== "string" || !ref.trim())) {
      throw new TypeError("fitEntities requires 1-500 non-empty string refs");
    }
    if (islands?.overview || width <= 1 || height <= 1) throw new Error("fitEntities requires a visible town");
    const targets = new Map();
    for (const ref of refs) {
      const e = resolveRef(model, ref), at = e && focusPosition(e);
      if (!at) throw new Error(`fitEntities: no position for ${ref}`);
      targets.set(e.id, { e, at });
    }
    moveTo(groupFrame(targets, basis(), 180), 0);
    return { city: debugId, ids: [...targets.keys()], camera: api.camera() };
  }
  function groupFrame(targets, b, maxZoom) {
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    function include(p, radius = 0) {
      left = Math.min(left, p.x - radius); right = Math.max(right, p.x + radius);
      top = Math.min(top, p.y - radius); bottom = Math.max(bottom, p.y + radius);
    }
    // Union projected spans, not the world-space box (which includes empty corners).
    for (const { e, at } of targets.values()) {
      if (e.kind === "person") {
        include(project(b, at.x, at.y ?? 0.3, at.z), 0.28 * camera.k);
      } else {
        buildingSpans(e, at, (lot, spans, rx, rz) => {
          for (const span of spans) for (const p of spanCorners(b, lot, span, rx, rz)) include(p);
        });
        if (signOf(e)) include(project(b, at.x + signShift(e), signHeight(e, at), at.z), 0.23 * camera.k);
      }
    }
    const inset = insets(), room = height - inset.top - inset.bottom, space = townSpace();
    // Leave room around the group for labels and nearby streets, even on large displays.
    const scale = Math.min(0.8 * Math.max(1, space.available) / (right - left), 0.8 * room / (bottom - top), maxZoom / camera.k);
    const center = ground(b, (left + right) / 2 + (width / 2 - space.center) / scale, (top + bottom) / 2 + (inset.bottom - inset.top) / (2 * scale));
    return { ...center, k: camera.k * scale };
  }
  let following = null;
  function stopFollowing() {
    const previous = following;
    following = null;
    previous?.onStop?.();
  }
  function follow(ids, onStop = undefined) {
    if (!Array.isArray(ids) && typeof ids !== "function") fail("follow requires an array of IDs or a target provider");
    motion = null;
    following = { ids, onStop, yaw: following?.yaw ?? camera.yaw, at: clock() };
    schedule();
  }
  function trackGroup(now) {
    const shot = following, dt = Math.max(0, now - shot.at);
    shot.at = now;
    const targets = new Map();
    for (const id of typeof shot.ids === "function" ? shot.ids() : shot.ids) {
      const e = model.byId.get(id), at = e && focusPosition(e);
      if (at) targets.set(id, { e, at });
    }
    if (!targets.size) return;
    const still = reduceCameraMotion();
    // Steer toward a broadside view using the group's horizontal/depth covariance.
    // A fixed reference and bounded arc avoid flipping as walkers cross paths.
    const c = Math.cos(shot.yaw), s = Math.sin(shot.yaw);
    let x = 0, z = 0, cross = 0, spread = 0;
    for (const { at } of targets.values()) { x += at.x; z += at.z; }
    x /= targets.size; z /= targets.size;
    for (const { at } of targets.values()) {
      const dx = at.x - x, dz = at.z - z;
      cross += (dx * c - dz * s) * (dx * s + dz * c);
      spread += dx * dx + dz * dz;
    }
    const yaw = shot.yaw - Math.PI / 4 * cross / (spread + targets.size);
    if (!still && Math.abs(yaw - camera.yaw) > 0.005) camera.yaw += (yaw - camera.yaw) * (1 - Math.exp(-dt * 2));
    const target = groupFrame(targets, basis(), Math.min(115, height / 4));
    // Exponential damping in real time, with faster pullback and a small dead zone.
    const pan = Math.hypot(target.x - camera.x, target.z - camera.z) * camera.k;
    if (still || pan > 2) {
      const amount = still ? 1 : 1 - Math.exp(-dt * 9);
      camera.x += (target.x - camera.x) * amount;
      camera.z += (target.z - camera.z) * amount;
    }
    const zoom = Math.log(target.k / camera.k);
    if (still || Math.abs(zoom) > 0.015) camera.k *= Math.exp(zoom * (still ? 1 : 1 - Math.exp(-dt * (zoom < 0 ? 12 : 5))));
  }
  // ----- idle cameras, cut scenes and Zen mode -----
  const director = zen && !mosaic && !cue ? createDirector(world) : null, rig = createRig(), footage = [];
  let mosaicStart = 0, heldTime = null, cutScenes = [], playingScene = null;
  const broadcast = broadcastRenderer();
  const cameraIds = new Set(), maxCameras = 4;
  const openDuration = 0.9, closeDuration = 0.6;
  let idleAt = Infinity, closingUntil = null;
  // Input returns to the town immediately; only the renderer finishes the flight.
  const currentMosaic = () => closingUntil === null ? mosaic : null;
  const liveMosaic = () => !!currentMosaic() && !zen && !playingScene;
  const cameraDelay = h("select", {},
    [5, 10, 30, 60].map(value => h("option", { value, selected: value === 10 }, `${value} seconds`)));
  const delayLabel = h("label", { class: "ccity-camera-delay", hidden: true }, "Show mosaic after ", cameraDelay, " idle");
  pickHead.after(delayLabel);
  on(cameraDelay, "change", updateCameras);
  const cameraViews = h("div", { class: "ccity-camera-views", role: "group", "aria-label": "Select a camera view" });
  labels.after(cameraViews);
  const stopScene = h("button", { type: "button", class: "ccity-stop-scene", hidden: true, onclick: stopMosaic }, "Stop cut scene");
  const cameras = h("button", { type: "button", class: "ccity-cameras", hidden: true, "data-pick": "cameras",
    "aria-expanded": "false", onclick: () => pickAnchor === cameras ? closePick() : openPick("cameras", cameras) });
  const exitMosaic = h("button", { type: "button", class: "ccity-exit-mosaic", hidden: true, onclick: cameraActivity }, "Exit mosaic");
  bar.append(cameras, exitMosaic);
  map.append(h("div", { class: "ccity-mosaic-controls" }, stopScene));
  function updateCameras() {
    cameras.hidden = !cameraIds.size && !pads.size;
    cameras.textContent = `Cameras (${cameraIds.size})`;
    cameras.title = `Manage cameras · Mosaic after ${cameraDelay.value} seconds idle`;
    if (details.open) updateCameraButton(details.querySelector('[data-control="inspector.camera"]'), inspected);
    cameraActivity();
  }
  function updateCameraButton(button, id) {
    if (!button) return;
    const attached = cameraIds.has(id);
    button.disabled = !attached && cameraIds.size >= maxCameras;
    button.title = attached ? "Detach camera" : button.disabled ? `Detach a camera first (maximum ${maxCameras})` : "Attach camera";
    button.setAttribute("aria-label", button.title);
    button.setAttribute("aria-pressed", String(attached));
  }
  function toggleCamera(id) {
    if (!cameraIds.delete(id) && cameraIds.size < maxCameras) cameraIds.add(id);
    updateCameras();
  }
  function cameraActivity() {
    const now = clock();
    idleAt = cameraIds.size ? now + Number(cameraDelay.value) : Infinity;
    if (!liveMosaic()) return;
    if (cameraViews.contains(doc.activeElement) || doc.activeElement === exitMosaic) canvas.focus({ preventScroll: true });
    cameraViews.replaceChildren();
    const progress = clamp((now - mosaicStart) / openDuration, 0, 1);
    if (reducedMotion() || !progress) finishCameraReturn();
    else {
      closingUntil = now + progress * closeDuration;
      cameraControls(false, minimumJerk(1 - progress));
    }
    heldTime = null;
    schedule();
  }
  function finishCameraReturn() {
    for (const pad of pads.values()) {
      if (!mosaicTargets.has(pad.id)) continue;
      const p = project(basis(), pad.point.x, 0, pad.point.z);
      pad.x = clamp(p.x / width, 0, 1);
      pad.y = clamp(p.y / height, 0, 1);
    }
    cameraControls(false, 1);
    closingUntil = null;
    mosaic = null;
    mosaicTargets.clear();
  }
  function cameraControls(compact, opacity) {
    if (exitMosaic.hidden === compact) {
      cameraViews.classList.toggle("ccity-camera-wall", compact);
      exitMosaic.hidden = !compact;
    }
    cameraViews.style.opacity = compact ? String(opacity) : "0";
    controls.style.opacity = foot.style.opacity = opacity >= 1 ? "" : String(opacity);
  }
  function showIdleCameras(now) {
    if (!active || !gl || gl.isContextLost() || islands?.overview || cityLayers.graphView || pointers.size || editor?.id || permit?.isOpen ||
        !pickMenu.hidden || !buildMenu.hidden || !realBox.hidden || host.querySelector("dialog[open]")) return;
    const targets = [...cameraIds];
    mosaic = compileMosaic({ scenes: [{ at: 0, targets }] });
    mosaicTargets = locateTargets(mosaic);
    mosaicStart = now;
    hideTooltip();
    coverOn(null);
    if (head.contains(doc.activeElement) || bar.contains(doc.activeElement) || foot.contains(doc.activeElement)) canvas.focus({ preventScroll: true });
    const panes = mosaicFrame(now, true, true);
    for (const [i, id] of targets.entries()) {
      const pad = pads.get(id);
      const label = `View ${pad?.label ?? pickText(model.byId.get(id))}`;
      const button = h("button", { type: "button", "data-id": id, title: label, "aria-label": label, onclick: () => pad ? viewPad(pad) : choosePick(id) });
      if (targets.length === 2) button.className = "ccity-camera-half";
      else {
        const [x, y, w, h] = panes[i].rect;
        Object.assign(button.style, { left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` });
      }
      cameraViews.append(button);
    }
  }
  // A pair shares a rotating seam. When the shots reunite, divide the shared shot
  // between the projected subjects so either can still be picked.
  function alignCameraPair(split) {
    let angle = split?.angle;
    if (!split) {
      const view = basis(), [a, b] = [...mosaicTargets.values()].map(at => project(view, at.x, at.y, at.z));
      angle = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
    }
    cameraViews.firstChild.style.transform = `rotate(${angle + 180}deg)`;
    cameraViews.lastChild.style.transform = `rotate(${angle}deg)`;
  }
  if (!zen) {
    on(win, "gamepadconnected", schedule);
    on(win, "gamepaddisconnected", schedule);
    // Let the player move to a pane and finish the click before changing the layout.
    for (const type of ["pointermove", "pointerdown", "pointerup", "input", "keydown"]) {
      on(host, type, () => { if (cameraIds.size && !currentMosaic()) cameraActivity(); }, true);
    }
    on(host, "click", e => {
      if (cameraIds.size && !cameraViews.contains(e.target) && e.target !== exitMosaic) cameraActivity();
    }, true);
    on(host, "wheel", cameraActivity, { capture: true, passive: true });
  }
  function playCutScene(id, args, reading = {}) {
    const scene = cutScenes.find(entry => entry.id === id);
    if (!scene) fail(`Unknown cut scene: ${id}`);
    const edit = scene.bind(args, reading);
    const targets = locateTargets(edit);
    if (cityLayers.graphView) cityLayers.destroy();
    cameraActivity();
    if (closingUntil !== null) finishCameraReturn();
    mosaicTargets = targets;
    closePick(false);
    broadcast.reset();
    playingScene = scene;
    mosaic = edit;
    cover.inert = true;
    mosaicStart = clock();
    heldTime = null;
    host.classList.add("ccity-zen");
    if (zenCaption) zenCaption.el.hidden = true;
    if (!zen) {
      stopScene.hidden = false;
      stopScene.focus();
    }
    schedule();
  }
  function stopMosaic() {
    if (!playingScene) { cameraActivity(); return; }
    closePick(false);
    playingScene = null;
    cover.inert = false;
    mosaic = null;
    mosaicTargets.clear();
    broadcast.reset();
    heldTime = null;
    host.classList.toggle("ccity-zen", zen);
    stopScene.hidden = true;
    cameraActivity();
    if (!zen) canvas.focus({ preventScroll: true });
    if (zenCaption) zenCaption.el.hidden = !take;
    schedule();
  }
  const mosaicTime = now => heldTime ?? Math.max(0, now - mosaicStart);
  function mosaicFrame(now, still, preview = false) {
    const aspect = canvas.height / canvas.width;
    const panes = mosaic(mosaicTime(now), still, aspect, ref => trackTarget(ref, now, still, preview));
    if (still || zen || playingScene) return panes;
    const progress = closingUntil === null ? (now - mosaicStart) / openDuration : (closingUntil - now) / closeDuration;
    if (progress >= 1) return panes;
    const town = { x: camera.x, z: camera.z, w: width / camera.k, yaw: camera.yaw * 180 / Math.PI, pitch: camera.pitch * 180 / Math.PI };
    return unfoldMosaic(town, panes)(minimumJerk(progress), aspect);
  }
  function trackTarget(ref, now, still, preview) {
    const anchor = mosaicTargets.get(ref);
    const tracked = preview ? { ...anchor } : anchor;
    const pad = pads.get(ref);
    if (pad) return Object.assign(tracked, pad.point, { y: 0 });
    if (tracked.time === now) return tracked;
    const at = tracked.person ? world.npc(tracked.id) : lotOf(tracked.id);
    // Hold the last framing while an actor is offstage, rather than jumping to the origin.
    if (!at) return tracked;
    const dt = tracked.time == null ? 0 : now - tracked.time;
    tracked.time = now;
    const pos = tracked.person ? walkerPosition(at, still ? 1 : world.alpha) : at;
    if (still || dt <= 0) {
      tracked.x = pos.x; tracked.z = pos.z; tracked.vx = tracked.vz = 0;
    } else {
      [tracked.x, tracked.vx] = smoothDamp(tracked.x, pos.x, tracked.vx, 0.25, dt);
      [tracked.z, tracked.vz] = smoothDamp(tracked.z, pos.z, tracked.vz, 0.25, dt);
    }
    const e = model.byId.get(tracked.id);
    tracked.y = tracked.person ? 0.3 : e ? heightOf(e, at) / 2 : 0;
    return tracked;
  }
  let take = null, filmedAt = 0, baseYaw = null, overview = null, solo = false;
  function filmStory(now) {
    const dt = filmedAt ? Math.min(0.1, now - filmedAt) : 0;
    filmedAt = now;
    baseYaw ??= camera.yaw;
    const shot = director.update(now), cut = (shot?.id ?? 0) !== (take?.id ?? 0);
    take = shot;
    motion = null;
    if (cut || !overview) {
      zenCaption.el.hidden = !shot;
      zenCaption.title.textContent = shot?.title ?? "";
      zenCaption.line.textContent = shot?.line ?? "";
      overview = null;
      solo = false;
    }
    const targets = new Map(), walkers = [];
    for (const id of shot?.subjects ?? []) {
      const e = model.byId.get(id), at = e && focusPosition(e);
      if (!at) continue;
      targets.set(id, { e, at });
      // Walks take the same time however far they go. Frame where a walker is heading so they cross a steady shot.
      const n = e.kind === "person" && world.npc(id), to = n?.walking && n.target && lotOf(n.target);
      if (to) { targets.set(`${id}:to`, { e, at: to }); walkers.push(`${id}:to`); }
    }
    // Each story keeps its own angle within a bounded arc of the town's heading, so cuts between stories read as new shots.
    const yaw = baseYaw + GUIDES.maxYaw * (shot?.angle ?? 0), saved = { ...camera };
    camera.yaw = yaw;
    let frame = targets.size ? groupFrame(targets, basis(), Math.min(115, height / 4)) : null;
    overview = overview?.width === width && overview.height === height ? overview : { ...fitCamera(yaw), width, height };
    // When the actor and the item are too far apart for one shot, stay with the actor for the rest of the shot.
    const actor = [...targets].filter(([id]) => id === shot?.actor || id === `${shot?.actor}:to`);
    if (frame && actor.length && actor.length < targets.size && (solo ||= frame.k < overview.k * 1.6)) {
      frame = groupFrame(new Map(actor), basis(), Math.min(115, height / 4));
    }
    Object.assign(camera, saved);
    frame ??= overview;
    const goal = { x: frame.x, z: frame.z, w: width / frame.k, yaw };
    const view = { x: camera.x, z: camera.z, w: width / camera.k, yaw: camera.yaw };
    rig.step(view, goal, dt, { cut, still: reduceCameraMotion() });
    Object.assign(camera, { x: view.x, z: view.z, k: width / view.w, yaw: view.yaw });
    const b = basis(), subjects = [];
    for (const [id, { at }] of targets) {
      if (walkers.includes(id)) continue;
      const p = project(b, at.x, 0.3, at.z);
      subjects.push({ x: p.x / width, y: p.y / height });
    }
    footage.push({ t: now, ...view, shot: shot?.id ?? 0, flying: rig.flying, subjects });
    if (footage.length > 3600) footage.splice(0, footage.length - 3600);
  }
  function rotate(steps = 1) {
    yawStep = ((yawStep + steps) % 4 + 4) % 4;
    const from = motion?.to || camera, yaw = from.yaw + steps * Math.PI / 2;
    // Rotate about the point at the centre of the screen.
    const b = basis(), c = ground(b, width / 2, height / 2);
    moveTo({ yaw, x: c.x, z: c.z, k: from.k }); sound?.ui("rotate", { steps });
    cityLayers.updateGraph();
    announceText(`Rotated to view ${["south-east", "north-east", "north-west", "south-west"][yawStep]}.`);
  }
  function zoom(factor, sx = width / 2, sy = height / 2) {
    if (cityLayers.graphView) {
      sound?.ui("zoom", { factor });
      return cityLayers.graphView.zoom(factor, sx, sy);
    }
    stopFollowing();
    const b = basis(), before = ground(b, sx, sy);
    camera.k = clamp(camera.k * factor, islands || hasCards() ? 1 : 6, 220); sound?.ui("zoom", { factor });
    const after = ground(basis(), sx, sy);
    camera.x += before.x - after.x; camera.z += before.z - after.z; motion = null; schedule();
  }
  function pan(dx, dy) {
    stopFollowing();
    const b = basis(), a = ground(b, width / 2, height / 2), c = ground(b, width / 2 - dx, height / 2 - dy);
    camera.x += c.x - a.x; camera.z += c.z - a.z; motion = null; schedule();
  }

  // ----- scene -----
  const lotOf = id => voyages.get(id)?.at ?? plan.lots.get(id), entityOf = id => model.byId.get(id);
  const hallName = () => plan.lots.get(HALL).hall.name;
  const airportId = (town = world) => town.model.entities.find(e => e.kind === "deployment")?.id;
  let actionLots = [];
  function rebuildDistricts() {
    if (lotAction) actionLots = [...vacantLots()];
    const groups = {};
    for (const b of plan.blocks.values()) if (KINDS.includes(b.kind) && (b.kind !== "deployment" || b.airport)) (groups[b.kind] ||= []).push(b);
    districts = Object.entries(groups).map(([kind, bs]) => {
      // Label the district at its block nearest the zone's diagonal, on the road in front of it.
      const d = plan.map.zones[kind]; let best = bs[0];
      for (const b of bs) if (b.bx * d[0] + b.bz * d[1] > best.bx * d[0] + best.bz * d[1]) best = b;
      return { kind, neighborhood: best.neighborhood, x: PITCH * best.bx, z: PITCH * best.bz + (best.airport ? 1.5 : 0) };
    });
    const labeled = new Set();
    for (const b of plan.blocks.values()) {
      if (b.kind !== "playbook" || labeled.has(b.neighborhood) || !b.slots.some(id => id && id !== world.portal?.id)) continue;
      labeled.add(b.neighborhood);
      districts.push({ kind: "playbook", neighborhood: b.neighborhood, x: PITCH * b.bx, z: PITCH * b.bz + 1.4 });
    }
  }
  // Presentation fades use real time even when a lesson steps the simulation by hand.
  let spotlight = false, animateSpotlight = true, subject = null, fadeStart = 0, fading = false;
  const highlightedSelection = () => spotlight ? null : selected;
  const weights = new Map(), fromWeights = new Map();
  let strength = 0;
  function updateSpotlight() {
    const target = spotlight && !islands?.overview ? selected ?? null : null;
    if (!fading && target === subject) return;
    const now = win.performance.now();
    if (target !== subject) {
      subject = target;
      fadeStart = now;
      fading = true;
      fromWeights.clear();
      for (const [id, weight] of weights) fromWeights.set(id, weight);
      if (target && !weights.has(target)) weights.set(target, 0);
    }
    const p = animateSpotlight && !systemReduced?.matches
      ? Math.min(1, (now - fadeStart) / 360) : 1;
    const t = p * p * (3 - 2 * p);
    strength = 0;
    for (const id of weights.keys()) {
      const weight = (fromWeights.get(id) ?? 0) * (1 - t) + Number(id === subject) * t;
      if (p === 1 && !weight) weights.delete(id);
      else weights.set(id, weight);
      strength += weight;
    }
    fading = p < 1;
  }
  const ghost = id => strength - (weights.get(id) ?? 0);
  // Track ownership at geometry boundaries, not screen rectangles: overlapping
  // buildings keep their depth order and static meshes survive selection changes.
  const sprites = { get count() { return spriteCount; } };
  const ranges = new Map([staticSolid, staticLines, staticAlpha, dynSolid, dynAlpha, sprites].map(buf => [buf, []]));
  function mark(buf, id) {
    const list = ranges.get(buf), start = buf.count;
    if (list.at(-1)?.start === start) list.pop();
    if ((list.at(-1)?.id ?? null) !== id) list.push({ start, id });
  }
  function markDynamic(id) {
    if (!strength) return;
    if (!weights.has(id)) id = null;
    mark(dynSolid, id); mark(dynAlpha, id); mark(sprites, id);
  }
  function drawBuffer(buf, mode = gl.TRIANGLES, highlight = null, opacity = 1, end = buf.count) {
    const uniform = buf === sprites ? sprite.u.uGhost : prog.u.uGhost;
    let start = 0, amount = strength;
    function flush(end) {
      if (end > start) {
        gl.uniform2f(uniform, amount, dot(theme.bg, [0.2126, 0.7152, 0.0722]));
        // Spotlight boundaries surround whole buildings. Split only the batch containing the selection.
        if (highlight && start <= highlight.start && highlight.end <= end) {
          gl.drawArrays(mode, start, highlight.start - start);
          gl.uniform4f(prog.u.uHighlight, ...theme.ok, opacity * (1 - amount));
          gl.drawArrays(mode, highlight.start, highlight.end - highlight.start);
          gl.uniform4f(prog.u.uHighlight, 0, 0, 0, 0);
          gl.drawArrays(mode, highlight.end, end - highlight.end);
        } else gl.drawArrays(mode, start, end - start);
        start = end;
      }
    }
    if (strength) for (const range of ranges.get(buf)) {
      const next = ghost(range.id);
      if (next !== amount) { flush(range.start); amount = next; }
    }
    flush(end);
  }
  let townLayer = null, baseColor = packColor;
  const layered = () => baseColor !== packColor;
  const signals = [];
  let inView = [], localVisible = true;
  function cullTowns() {
    if (!islands) return;
    const next = visibleTowns(islands.towns, camera, width, height);
    if (next.length !== inView.length || next.some((t, i) => t !== inView[i])) staticDirty = true;
    inView = next;
    localVisible = inView[0]?.slot === islands.current;
  }
  function buildStatic() {
    buildingRanges.clear();
    for (const buf of [staticSolid, staticLines, staticAlpha]) ranges.get(buf).length = 0;
    staticSolid.reset(); staticAlpha.reset(); staticLines.reset();
    const wasLayered = layered();
    baseColor = townLayer?.background ?? (!islands?.overview && cityLayers.active ? grayscale : packColor);
    if (wasLayered !== layered()) uploadAtlas();
    const c = baseColor;
    if (islands) {
      drawSea({ T: theme, solid: staticSolid, c, born: -1000 }, islands);
      for (const [rank, t] of inView.entries()) {
        if (t.slot === islands.current) continue;
        if (rank >= islands.budget.limit) {
          flat(staticSolid, t.x - t.w, t.z - t.h, t.x + t.w, t.z + t.h, -0.02, c(theme.ground), -1000);
          for (const lot of t.viewer.layout.lots.values()) {
            const x = lot.x + t.x - t.cx, z = lot.z + t.z - t.cz;
            const r = lot.hall ? 1 : 0.4;
            box(staticSolid, x - r, 0, z - r, x + r, r, z + r, c(theme.road), -1000, c(theme.roof));
          }
          continue;
        }
        const offset = g => placed(g, t.x - t.cx, t.z - t.cz);
        buildTown(t.viewer.model, t.viewer.layout, offset(staticSolid), offset(staticAlpha), offset(staticLines), c, tileSets.get(t.viewer.el));
      }
    }
    signals.length = 0;
    if (!localVisible) return;
    buildTown(model, plan, staticSolid, staticAlpha, staticLines, c, localTiles);
    mark(staticSolid, null);
    if (!islands?.overview) {
      const ctx = { solid: staticSolid, T: theme, c: packColor };
      if (!layered()) buildDescendantLinks(ctx, model, plan);
      cityLayers.build(ctx, model, plan, selected, signals);
    }
  }
  function streetLamp(g, lamp, x, z, bulb, banner, post) {
    const ALWAYS = -1000;
    // A pennant in the faction's hue hangs from the post toward the street.
    box(g, x - 0.012, 0.2, z + 0.025, x + 0.012, 0.34, z + 0.13, banner, ALWAYS);
    if (lamp === "beacon") {
      box(g, x - 0.06, 0.38, z - 0.06, x + 0.06, 0.48, z + 0.06, bulb, ALWAYS);
      pyramid(g, x, z, 0.075, 0.48, 0.58, post, ALWAYS);
    } else if (lamp === "shade") {
      box(g, x - 0.04, 0.38, z - 0.04, x + 0.04, 0.44, z + 0.04, bulb, ALWAYS);
      box(g, x - 0.1, 0.44, z - 0.1, x + 0.1, 0.47, z + 0.1, post, ALWAYS);
    } else if (lamp === "spire") {
      box(g, x - 0.05, 0.38, z - 0.05, x + 0.05, 0.5, z + 0.05, bulb, ALWAYS);
      pyramid(g, x, z, 0.04, 0.5, 0.66, bulb, ALWAYS);
    } else {
      box(g, x - 0.07, 0.38, z - 0.07, x + 0.07, 0.52, z + 0.07, bulb, ALWAYS);
      box(g, x - 0.08, 0.52, z - 0.08, x + 0.08, 0.55, z + 0.08, post, ALWAYS);
    }
  }
  function buildTown(model, plan, staticSolid, staticAlpha, staticLines, c, tiles) {
    const local = tiles === localTiles, { tileFor, lotStyles } = tiles;
    const T = theme, e = extent(plan), ALWAYS = -1000;
    const track = local && (spotlight || fading);
    const ground = townGround(plan, e);
    flat(staticSolid, ground.x0, ground.z0, ground.x1, ground.z1, -0.02, c(T.ground), ALWAYS);
    const { minBx, maxBx, minBz, maxBz } = plan.bounds;
    for (let k = minBx; k <= maxBx + 1; k++) flat(staticSolid, roadAt(k) - 0.5, e.z0, roadAt(k) + 0.5, e.z1, 0, c(T.road), ALWAYS);
    for (let k = minBz; k <= maxBz + 1; k++) flat(staticSolid, e.x0, roadAt(k) - 0.5, e.x1, roadAt(k) + 0.5, 0.001, c(T.road), ALWAYS);
    const dash = c(mix(T.road, T.fg, 0.2));
    for (let k = minBx; k <= maxBx + 1; k++) for (let z = e.z0; z < e.z1; z += 0.5) if (Math.abs(((z - roadAt(0)) % PITCH + PITCH) % PITCH) > 0.6) flat(staticSolid, roadAt(k) - 0.025, z, roadAt(k) + 0.025, z + 0.22, 0.004, dash, ALWAYS);
    for (let k = minBz; k <= maxBz + 1; k++) for (let x = e.x0; x < e.x1; x += 0.5) if (Math.abs(((x - roadAt(0)) % PITCH + PITCH) % PITCH) > 0.6) flat(staticSolid, x, roadAt(k) - 0.025, x + 0.22, roadAt(k) + 0.025, 0.004, dash, ALWAYS);
    // Water and plazas fill a block. Parks and unzoned land draw one tile per lot.
    const lotCtx = terrainContext({ T, solid: staticSolid, alpha: staticAlpha, lines: staticLines, c, stateColor,
      born: ALWAYS, openStyle: lotStyles.get("open") }, tileFor);
    if (plan.river) drawRiver(lotCtx, plan.river, !!islands);
    // Continue the shore road under routes to berths that extend past the town grid.
    if (plan.river && plan.river.x0 < e.x0 - 1) flat(staticSolid, plan.river.x0, plan.river.bank, e.x0, e.z0 + 0.5, 0, c(T.road), ALWAYS);
    if (plan.river && plan.river.x1 > e.x1 + 1 && !plan.river.docks.length) flat(staticSolid, e.x1, plan.river.bank, plan.river.x1, e.z0 + 0.5, 0, c(T.road), ALWAYS);
    const post = c(T.roof), edge = c(T.road);
    for (let bz = minBz; bz <= maxBz; bz++) for (let bx = minBx; bx <= maxBx; bx++) {
      const block = plan.blocks.get(keyOf(bx, bz)), terrain = plan.terrain.get(keyOf(bx, bz));
      if (block ? !block.slots.some(id => plan.lots.get(id)?.airport) : (bx + bz) % 2 === 0) {
        const x = roadAt(bx) + 0.32, z = roadAt(bz) + 0.32;
        // Each faction lights its streets in its own hue, with its own lamp head and banner.
        const faction = factionOfDistrict(block?.kind), hue = faction && T.factions?.[faction];
        const bulb = c(hue ? mix(hue, T.building, 0.25) : T.building, 1, -1), pool = c(hue ? mix(T.road, hue, 0.16) : T.road, 1, -0.32);
        box(staticSolid, x - 0.025, 0, z - 0.025, x + 0.025, 0.38, z + 0.025, post, ALWAYS);
        if (hue) streetLamp(staticSolid, FACTIONS[faction].lamp, x, z, bulb, c(hue), post);
        else box(staticSolid, x - 0.07, 0.38, z - 0.07, x + 0.07, 0.52, z + 0.07, bulb, ALWAYS);
        // Fade the light to the road color at the edge of each intersection.
        for (let i = 0; i < 12; i++) {
          staticSolid.v(x, 0.002, z, 0, 1, 0, pool, ALWAYS);
          for (const a of [i, i + 1]) {
            const angle = a * Math.PI / 6;
            staticSolid.v(x - 0.2 + 0.52 * Math.cos(angle), 0.002, z - 0.2 + 0.52 * Math.sin(angle), 0, 1, 0, edge, ALWAYS);
          }
        }
      }
      lotCtx.c = c;
      if (block?.kind === "hall") {
        if (track) { mark(staticSolid, HALL); mark(staticAlpha, HALL); mark(staticLines, HALL); }
        lotCtx.tile("plaza", 0, 0);
        if (islands && local) {
          ring(staticSolid, 0, 0, 1.3, 1.46, 0.01, 0.02, c(T.accent, 1, 1), ALWAYS, 48);
          ring(staticAlpha, 0, 0, 0.9, 1.3, 0.01, 0.015, c(T.accent, 0.18, 1), ALWAYS, 48);
        }
        if (track) { mark(staticSolid, null); mark(staticAlpha, null); mark(staticLines, null); }
        continue;
      }
      if (terrain === "water" || terrain === "plaza") { lotCtx.tile(terrain, PITCH * bx, PITCH * bz); continue; }
      const style = lotStyles.get(block?.kind);
      for (let slot = 0; slot < 4; slot++) {
        if (plan.lots.get(block?.slots[slot])?.airport) continue;
        const x = PITCH * bx + (slot % 2) - 0.5, z = PITCH * bz + (slot >> 1) - 0.5;
        // The slot leads the key: the hash mixes early characters further, so a block's lots differ.
        const r = hash(`${slot}:${bx},${bz}`);
        if (local && townLayer) lotCtx.c = townLayer.color(block?.slots[slot], T);
        const owner = track && block?.slots[slot];
        if (owner) mark(staticSolid, owner);
        if (!block) lotCtx.tile(terrain ?? "open", x, z, r);
        else if (style) drawDistrictLot(lotCtx, style, x, z, r, !!block?.slots[slot], block.kind);
        else drawFreeLot(lotCtx, x, z, r);
        if (owner) mark(staticSolid, null);
      }
    }
    const still = !local || reducedMotion();
    for (const entity of model.entities) {
      const lot = plan.lots.get(entity.id), t0 = still ? ALWAYS : (born.get(entity.id) ?? ALWAYS);
      if (!lot) continue;
      const color = local && townLayer ? townLayer.color(entity.id, T) :
        local && entity.id === centerId && cityLayers.feedPaths ? packColor : c;
      const start = staticSolid.count;
      if (track) { mark(staticSolid, entity.id); mark(staticLines, entity.id); mark(staticAlpha, entity.id); }
      tileFor(entity).draw({ T: factionTheme(T, entity.kind), solid: staticSolid, lines: staticLines, alpha: staticAlpha, c: color, stateColor, sailing: local && voyages.has(entity.id) }, entity, lot, t0);
      if (track) mark(staticAlpha, null);
      if (local && staticSolid.count > start) buildingRanges.set(entity.id, { start, end: staticSolid.count });
      // A fully lit, opaque key above the roof stays legible even at zero tint
      // or when the layer and the underlying building have the same color.
      const marker = local && townLayer?.marker(entity.id, T);
      if (marker) {
        const { x, z } = lot, y = heightOf(entity, lot) + 0.12;
        flat(staticSolid, x - 0.29, z - 0.29, x + 0.29, z + 0.29, y, packColor(INK, 1, 1), ALWAYS);
        flat(staticSolid, x - 0.21, z - 0.21, x + 0.21, z + 0.21, y + 0.005, packColor(readable(marker, INK, 3), 1, 1), ALWAYS);
      }
      if (entity.kind === "dependency") continue;
      // A feature casts its whole building's shadow; its floors cast none of their own.
      if (entity.kind === "pull" && entity.stack?.feature) continue;
      const rx = lot.airport ? lot.airport.width / 2 : lot.hall ? lot.hall.width * 0.41 : lot.wide ? 0.9 : 0.4;
      const rz = lot.airport ? lot.airport.depth / 2 : lot.hall ? lot.hall.depth * 0.41 : 0.4;
      drawBuildingShadow(staticAlpha, lot.x, lot.z, rx, rz, heightOf(entity, lot), c([0, 0, 0], T.light ? 0.12 : 0.28));
    }
  }
  function airportTraffic(town) {
    const production = town.production;
    return { production, airport: production && airportId(town),
      flight: production && flightAt(production, (town.time + town.alpha * town.game.step) * 24 / DAY) };
  }
  function buildDynamic(time, still) {
    for (const buf of [dynSolid, dynAlpha, sprites]) ranges.get(buf).length = 0;
    dynSolid.reset(); dynAlpha.reset(); spriteCount = 0;
    boatMarkers.length = 0;
    mapSpeakers.length = 0;
    npcAt.clear();
    const T = theme, ALWAYS = -1000, b = basis();
    const c = packColor;
    const pulse = still ? 1 : 0.55 + 0.45 * Math.sin(time * 4);
    if (arrival && (still || islands?.overview || !active || !world.npc(arrival.id) || time - arrival.start >= 1.8)) arrival = null;
    const progress = arrival ? clamp((time - arrival.start - 0.4) / 1.4, 0, 1) : 0;
    const sky = islands?.overview ? "clear" : world.weather, raining = sky === "rain" || sky === "storm";
    const fx = { T, solid: dynSolid, alpha: dynAlpha, c: baseColor, stateColor, ...airportTraffic(world), arrival: progress,
      sprite: (cell, x, y, z, s, t0) => addSprite(b, cell, x, y, z, s, t0), basis: b, time, still, pulse, raining };
    if (!still && signals.length) drawSignals(fx, signals);
    if (islands) {
      drawShipping(fx, islands.lanes, camera.k);
      for (const [rank, tile] of inView.entries()) {
        if (rank >= islands.budget.limit) break;
        if (tile.slot === islands.current) continue;
        const { viewer } = tile, dx = tile.x - tile.cx, dz = tile.z - tile.cz;
        const { tileFor } = tileSets.get(viewer.el);
        const neighbor = { ...fx, solid: placed(dynSolid, dx, dz), alpha: placed(dynAlpha, dx, dz),
          ...airportTraffic(viewer.world), arrival: 0, raining: false,
          sprite: (cell, x, y, z, s, t0) => addSprite(b, cell, x + dx, y, z + dz, s, t0) };
        for (const e of viewer.model.entities) {
          const lot = viewer.layout.lots.get(e.id);
          if (!lot) continue;
          const sign = signOf(e);
          if (!islands.overview && sign && e.kind !== "agent" && !quietSign(e, sign)) {
            neighbor.sprite(ATLAS_SLOTS.indexOf(sign), lot.x + signShift(e), signHeight(e, lot), lot.z, Math.max(0.2, 9 / camera.k), ALWAYS);
          }
          tileFor(e).effect?.(neighbor, e, lot, ALWAYS);
        }
        neighbor.c = c;
        drawResidents(neighbor, viewer.world, viewer.model, false);
      }
      if (!localVisible) { boat = null; return; }
    }
    boat = plan.river && releaseBoat(plan.river, still ? 0 : time - launchAt, firstDock);
    if (boat) {
      markDynamic(boat.id);
      if (townLayer) fx.c = townLayer.color(boat.id, T);
      drawBoat(fx, entityOf(boat.id), boat);
    }
    for (const e of model.entities) {
      const lot = lotOf(e.id);
      if (!lot) continue;
      markDynamic(e.id);
      const t0 = still ? ALWAYS : (born.get(e.id) ?? ALWAYS), x = lot.x, z = lot.z, seed = hash(e.id);
      const sign = signOf(e);
      if (!islands?.overview && e.id === fx.airport && camera.k >= 45) {
        const avatar = ATLAS_SLOTS.indexOf(world.model.byId.get(fx.production.owner)?.avatar);
        if (avatar >= 0) addSprite(b, avatar, x + lot.airport.towerX, lot.airport.height + 0.24, z + lot.airport.towerZ, 0.2, t0);
      }
      if (!islands?.overview && sign && e.kind !== "agent" && !(arrival && e.kind === "portal") && !quietSign(e, sign)) {
        const y = signHeight(e, lot) + (still ? 0 : Math.sin(time * 1.5 + seed * 6) * 0.025);
        const img = ownerPhotos.get(e.ownerAvatar);
        if (img?.naturalWidth) {
          boatMarkers.push({ e, img, p: project(b, x, y, z), r: ownerRadius(), alpha: growthAlpha(t0) });
        } else addSprite(b, ATLAS_SLOTS.indexOf(sign), x + signShift(e), y, z, Math.max(0.2, 9 / camera.k), t0);
      }
      fx.c = townLayer ? townLayer.color(e.id, T) : baseColor;
      localTiles.tileFor(e).effect?.(fx, e, lot, t0);
      const f = flash.get(e.id);
      if (f && !still) {
        const p = clamp((clock() - f) / 1.4, 0, 1);
        if (p < 1) { const r = 0.5 + p * 0.5; box(dynAlpha, x - r, 0, z - r, x + r, 0.02 + (1 - p) * 0.6, z + r, c(stateColor(e), 0.25 * (1 - p), 1), ALWAYS); }
        else flash.delete(e.id);
      }
    }
    fx.c = c;
    markDynamic(null);
    // Show only the selected factory's dispatch links, with an arrow toward each receiver.
    for (const { a, d } of dispatchLinks()) {
      const dx = d.x - a.x, dz = d.z - a.z, scale = 0.12 / Math.hypot(dx, dz);
      const point = t => [a.x + dx * t, DISPATCH_HEIGHT, a.z + dz * t + 0.11];
      const col = c(T.accent, 1, 1), tip = point(0.65), [x, y, z] = point(0.65 - scale);
      beam(dynSolid, point(0), point(1), 0.025, col, ALWAYS);
      for (const side of [-0.6, 0.6]) beam(dynSolid, [x + side * dz * scale, y, z - side * dx * scale], tip, 0.035, col, ALWAYS);
    }
    const highlighted = highlightedSelection();
    for (const [id, strength] of [[hovered, 0.35], [highlighted, 1]]) {
      if (!id || !plan.lots.has(id)) continue;
      markDynamic(id);
      const lot = lotOf(id), r = lot.kind === "release" || lot.kind === "dependency" ? 0.71 : 0.5, w = 0.05, y = lot.airport ? 0.045 : 0.025;
      const offset = id === highlighted && !still ? 0.03 * Math.sin(time * 5) : 0;
      const footprint = lot.hall ?? lot.airport;
      const rx = (footprint ? footprint.width / 2 : lot.wide ? 1 : r) + offset, rz = (footprint ? footprint.depth / 2 : r) + offset;
      const col = c(T.accent, strength, 1);
      flat(dynSolid, lot.x - rx, lot.z - rz, lot.x + rx, lot.z - rz + w, y, col, ALWAYS);
      flat(dynSolid, lot.x - rx, lot.z + rz - w, lot.x + rx, lot.z + rz, y, col, ALWAYS);
      flat(dynSolid, lot.x - rx, lot.z - rz, lot.x - rx + w, lot.z + rz, y, col, ALWAYS);
      flat(dynSolid, lot.x + rx - w, lot.z - rz, lot.x + rx, lot.z + rz, y, col, ALWAYS);
    }
    markDynamic(null);
    const highlights = [[hoverLot, 0.45], [menuLot, 0.8]];
    for (const lot of actionLots) if (lotAction(lot)) highlights.push([lot, 0.65]);
    for (const [lot, strength] of highlights) {
      if (!lot) continue;
      const r = 0.48, w = 0.05, y = 0.03, glow = still ? 1 : 0.75 + 0.25 * Math.sin(time * 5);
      flat(dynAlpha, lot.x - r, lot.z - r, lot.x + r, lot.z + r, 0.02, c(T.accent, 0.3 * strength * glow, 1), ALWAYS);
      const col = c(T.accent, strength, 1);
      flat(dynSolid, lot.x - r, lot.z - r, lot.x + r, lot.z - r + w, y, col, ALWAYS);
      flat(dynSolid, lot.x - r, lot.z + r - w, lot.x + r, lot.z + r, y, col, ALWAYS);
      flat(dynSolid, lot.x - r, lot.z - r, lot.x - r + w, lot.z + r, y, col, ALWAYS);
      flat(dynSolid, lot.x + r - w, lot.z - r, lot.x + r, lot.z + r, y, col, ALWAYS);
    }
    if (raining) drawRain(fx, extent(), sky, !still && sky === "storm" && lightning(time));
    // NPCs: interpolate between the last two fixed simulation steps so motion stays smooth at any frame rate.
    drawResidents(fx, world, model, true);
    if (islands?.overview) { beacon = null; return; }
    const glow = beaconState();
    if (glow && !buildingRanges.has(glow.id)) {
      markDynamic(glow.id);
      ring(dynAlpha, glow.x, glow.z, 0.36, 0.44, 0.023, 0.023, c(T.accent, still ? 1 : 1 - glow.p, 1), ALWAYS, 48);
    }
    return glow;
  }
  const mapSpeakers = [];
  function walkerPosition(n, t) {
    const side = n.seated || n.lot === MEETING_ROOM || n.lot === CAFETERIA ? 0 : 0.18;
    return { x: n.px + (n.x - n.px) * t + (n.dz ? side : 0), z: n.pz + (n.z - n.pz) * t + (n.dx ? side : 0) };
  }
  function drawResidents(fx, world, model, local) {
    if (world.plan.features?.people === false) return;
    const interactive = local && !islands?.overview;
    const { still, time, basis: b, T, c, solid: dynSolid, alpha: dynAlpha, sprite, arrival: progress } = fx;
    const ALWAYS = -1000, t = still ? 1 : world.alpha, walkers = world.npcs;
    const radius = islands?.overview ? Math.min(7, camera.k * 0.52) : 11;
    // Residents can wait at the same door. Spread their sprites, never their simulated positions.
    const doors = new Map();
    if (world.playbooks) for (const n of walkers) if (n.lot && n.lot !== MEETING_ROOM && n.lot !== CAFETERIA && !n.seated && model.byId.has(n.id)) {
      if (!doors.has(n.lot)) doors.set(n.lot, []);
      doors.get(n.lot).push(n);
    }
    for (const n of walkers) {
      if (interactive) markDynamic(n.id);
      // Walkers keep to their side of the road; a seated NPC (a coding agent on its issue's plot) sits in the middle
      // of the tile, lower, on a cushion in the agent colour.
      const seed = hash(n.id), position = walkerPosition(n, t);
      const group = doors.get(n.lot), index = group?.indexOf(n) ?? -1;
      const offset = index >= 0 && group.length > 1 ?
        (index - (group.length - 1) / 2) * Math.min(1.5 / (group.length - 1), Math.max(0.54, 2 * radius / camera.k)) : 0;
      // Keep the exact click position, even when a shared world's walkers keep moving.
      const spot = interactive && n === greeting?.npc ? greeting.spot : null;
      let x = spot?.x ?? (position.x + offset * b.right[0]);
      let z = spot?.z ?? (position.z + offset * b.right[2]);
      const hop = still || n === greeting?.npc || !n.walking ? 0 : Math.abs(Math.sin(time * 7 + seed * 9)) * 0.03;
      let y = (n.seated ? 0.24 : 0.3) + hop, size = Math.max(0.26, radius / camera.k);
      if (interactive && arrival?.id === n.id) {
        // Catch up to the actual walker without ever holding back simulation time.
        const gate = lotOf(world.portal.id), p = clamp((progress - 0.3) / 0.7, 0, 1);
        const arc = Math.sin(Math.PI * p), weight = 1 - p * p * (3 - 2 * p);
        x += (gate.x - b.forward[0] * 0.14 - x) * weight;
        z += (gate.z - b.forward[2] * 0.14 - z) * weight;
        y += (0.72 - b.forward[1] * 0.14 - y) * weight + 0.68 * arc;
        size *= Math.min(1, progress * 4) * (1 + 0.32 * arc);
      }
      if (n.seated && !n.error) flat(dynAlpha, x - 0.16, z - 0.16, x + 0.16, z + 0.16, 0.035, c(T.agent, 0.55), ALWAYS);
      else flat(dynAlpha, x - 0.1, z - 0.1, x + 0.1, z + 0.1, 0.03, c(n.error ? T.fail : [0, 0, 0], 0.3), ALWAYS);
      if (!n.person.photo || !interactive) sprite(ATLAS_SLOTS.indexOf(n.person.avatar), x, y, z, size, ALWAYS);
      if (n.carrying && !islands?.overview) {
        const { output } = n.carrying, h = y + Math.max(0.41, 17 / camera.k);
        const memory = MEMORY_TOOLS.includes(output);
        if (memory) {
          box(dynSolid, x - 0.13, h - 0.08, z - 0.1, x + 0.13, h + 0.08, z + 0.1, c(mix(T.info, T.idle, 0.45), 1, 0.25), ALWAYS);
          flat(dynSolid, x - 0.09, z + 0.06, x + 0.09, z + 0.1, h + 0.082, c(T.info, 1, 1), ALWAYS);
        } else box(dynSolid, x - 0.13, h - 0.13, z - 0.13, x + 0.13, h + 0.13, z + 0.13, c(output === "session" ? T.agent : T[OUTPUTS[output][2]], 1, 1), ALWAYS);
        const badge = output === "session" ? "copilot" : `${memory ? "do" : "out"}:${output}`;
        sprite(ATLAS_SLOTS.indexOf(badge), x, h + Math.max(0.29, 12 / camera.k), z, Math.max(0.22, 10 / camera.k), ALWAYS);
      }
      if (interactive) npcAt.set(n.id, { x, y, z });
      else if (local && n.speech) mapSpeakers.push({ n, x, z });
    }
  }
  // Finished work reads from its lit windows or tidy plot; at street level, or when singled out, it shows its sign again.
  // This keeps the skyline's signs for work that still needs someone.
  const quietSign = (e, sign) => SETTLED_SIGNS.has(sign) && camera.k < SETTLED_SIGN_ZOOM && e.id !== selected && e.id !== hovered;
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
  let staticDirty = true;
  function uploadStatic() {
    for (const [name, buf] of Object.entries({ staticSolid, staticAlpha, staticLines })) {
      gl.bindBuffer(gl.ARRAY_BUFFER, glBuffers[name]); gl.bufferData(gl.ARRAY_BUFFER, buf.view(), gl.STATIC_DRAW);
    }
    staticDirty = false;
  }
  let previewFrame = -1, boardAt = 0;
  function advanceTowns(dt) {
    const shared = islands?.ecosystem;
    if (!shared || world.ecosystem !== shared) world.advance(dt);
    if (!islands) return;
    let changed = false;
    if (shared) {
      const { participants, current } = islands;
      // Keep advance()'s frame cap, but stop at each town's next tick so a
      // report cannot observe the end of a later tick in the same frame.
      let remaining = Math.min(dt, 0.25);
      do {
        let slice = remaining;
        if (participants.length > 1) for (const { viewer } of participants) {
          const town = viewer.world;
          slice = Math.min(slice, (1 - town.alpha) * town.game.step);
        }
        // Slot order breaks ties independently of the camera and render budget.
        for (const { slot, viewer } of participants) {
          if (slot === current) world.advance(slice);
          else if (viewer.advanceNeighbor(slice)) changed = true;
        }
        remaining -= slice;
      } while (remaining > 0);
    }
    for (const [rank, tile] of inView.entries()) {
      if (rank >= islands.budget.limit) break;
      if (shared && tile.viewer.world.ecosystem === shared) continue;
      if (tile.slot === islands.current || tile.viewer.world.live) continue;
      if (tile.viewer.advanceNeighbor(dt)) changed = true;
    }
    if (changed) islands.refresh();
  }
  function render() {
    frame = 0;
    if (destroyed || canvas.parentNode !== cover || (!active && host.hidden)) return;
    const now = clock(), still = reducedMotion();
    if (motion) {
      const p = still ? 1 : clamp((now - motion.at) / motion.duration, 0, 1), s = p * p * (3 - 2 * p);
      for (const key of ["x", "z", "k", "yaw"]) camera[key] = motion.from[key] + (motion.to[key] - motion.from[key]) * s;
      if (p >= 1) motion = null;
    }
    cullTowns();
    if (!manual && active) {
      if (islands?.budget.sample(lastTick && !doc.hidden ? now - lastTick : 0, inView.length)) staticDirty = true;
      const dt = Math.min(0.1, now - (lastTick || now)) * gameRate;
      if (playerActions || !(playbookTable?.id || residentTable?.id)) {
        simTime += dt;
        advanceTowns(dt);
      }
    }
    lastTick = now;
    refreshPipeline();
    if (active && !zen && gl && !gl.isContextLost()) pollPads();
    if (!mosaic && now >= idleAt) showIdleCameras(now);
    draw(now, still);
    tickTicker(now, still);
    if (needsSync()) sync();
    else if (meetingNow && meetingNow !== meetingState()) { seenVersion = NaN; sync(); }
    if (tooltipTarget && model.byId.get(tooltipItem)?.kind === "person" && developerState(tooltipItem) !== tooltipDevState)
      showTooltip(tooltipItem, tooltipPoint, tooltipTarget);
    if (analyticsEnabled || dashboardView?.contextActive) feedAnalytics().catch(error => console.warn("RepoTown analytics:", error.message));
    // A draft's projected shift changes with world time even before the board is activated.
    if ((playbookTable?.id || residentTable?.id || details.open && refreshWork || discussion?.open) && previewFrame !== world.frame && (manual || now >= boardAt)) {
      previewFrame = world.frame;
      boardAt = now + 0.25;
      playbookTable?.refreshPreview();
      residentTable?.refreshPreview();
      if (details.open) refreshWork?.();
      if (discussion?.open) discussion.refresh();
    }
    const growing = !still && [...born.values()].some(t => now - t < 1.6);
    if (fading || active && pads.size || !manual && (motion || cursorMotion || growing || active || flash.size || (beacon && !still))) schedule();
  }
  function advanceTime(amount, unit) {
    if (!active) fail("time travel requires an active city");
    cullTowns();
    const seconds = unit === "wall" ? amount * gameRate : amount;
    // Feed at most one tick at a time: advance() drops long frames, and events stamp their effects with clock().
    const step = world.game.step, from = wall, fraction = world.alpha;
    let elapsed = 0;
    for (let i = 1; elapsed < seconds; i++) {
      const next = Math.min(seconds, (i - fraction) * step);
      wall = from + next / gameRate;
      simTime += next - elapsed;
      advanceTowns(next - elapsed);
      elapsed = next;
      // Stamp births and flashes when they happen, not when the jump ends with a frozen clock.
      if (world.version !== seenVersion || monitor?.due()) sync();
    }
    win.cancelAnimationFrame(frame);
    render();
  }
  const flights = new Map();
  function updateNumberLabel(node, value) {
    const next = String(value ?? "");
    if (node.textContent === next) return;
    const flight = flights.get(node.parentElement);
    const previous = flight?.previous ?? node.textContent;
    if (flight) {
      for (const cycle of flight.cycles) cycle.cancel();
      flight.cycles.length = 0;
    }
    node.textContent = next;
    if (!previous || !active || doc.hidden || reducedMotion() || !node.isConnected) return;
    const before = previous.match(/\d+/g), after = [...next.matchAll(/\d+/g)];
    if (!before || before.length !== after.length) return;
    // Reserve the final width and expose only the real reading to assistive technology.
    const parts = [], cycles = [];
    let offset = 0;
    for (const [i, match] of after.entries()) {
      const start = Number(before[i]), end = Number(match[0]);
      if (start === end || !Number.isSafeInteger(start) || !Number.isSafeInteger(end)) continue;
      const steps = Math.min(10, Math.abs(end - start));
      const frames = Array.from({ length: steps + 1 }, (_, n) => {
        const reading = String(Math.round(start + (end - start) * n / steps));
        return { content: `"${match[0].startsWith("0") ? reading.padStart(match[0].length, "0") : reading}"` };
      });
      const reel = h("span", { class: "ccity-reel", "aria-hidden": "true", "data-final": match[0] });
      const slot = h("span", { class: "ccity-number" }, h("span", {}, match[0]), reel);
      parts.push(next.slice(offset, match.index), slot);
      offset = match.index + match[0].length;
      cycles.push({ reel, slot, frames, steps });
    }
    if (!parts.length) return;
    node.replaceChildren(...parts, next.slice(offset));
    for (const { reel, slot, frames, steps } of cycles) {
      const cycle = reel.animate(frames, { pseudoElement: "::before", duration: 100 + steps * 28 });
      cycle.onfinish = cycle.oncancel = () => slot.replaceWith(slot.textContent);
      if (flight) {
        cycle.pause();
        flight.cycles.push(cycle);
      }
    }
  }
  // The day/night chip doubles as the game calendar: an icon for the period and the day of the month.
  function renderDaylight() {
    const period = daylight.dataset.period;
    if (!period) return;
    const sky = daylight.dataset.weather, wet = sky === "rain" || sky === "storm";
    const name = [message(`settings.lighting.${period}`), ...(wet ? [message(`weather.${sky}`)] : [])].join(" · ");
    const calendar = ledger ? renderTemplate(message("economy.calendar"), ledger) : "";
    daylight.title = calendar ? `${name}. ${calendar}` : name;
    updateNumberLabel(dayCount, ledger ? `${ledger.day}/${ledger.days}` : "");
    daylight.replaceChildren(octicon(period === "day" ? "sun" : "moon", "currentColor"),
      ...(wet ? [octicon(sky === "storm" ? "zap" : "cloud", "currentColor")] : []),
      h("span", { class: "ccity-daylight-name" }, name), ...(ledger ? [dayCount] : []));
  }
  function updateLighting() {
    const phase = ((world.time + world.alpha * world.game.step) / DAY + 1e-9) % 1;
    const period = lighting === "solar" ? (phase >= 0.25 && phase < 0.75 ? "day" : "night") : lighting;
    const sky = world.weather ?? "clear";
    if (daylight.dataset.period !== period || daylight.dataset.weather !== sky) {
      daylight.dataset.period = period;
      daylight.dataset.weather = sky;
      renderDaylight();
    }
    return lighting === "solar" ? (1 + Math.cos(2 * Math.PI * phase)) / 2 : Number(period === "night");
  }
  // Clouds dim the town and light the lamps a little; a storm's lightning briefly clears the shade.
  function overcast(time, still) {
    const sky = islands?.overview ? "clear" : world.weather;
    if (sky !== "rain" && sky !== "storm") return 0;
    return sky === "storm" && !still && lightning(time) ? 0 : sky === "storm" ? 0.45 : 0.2;
  }
  // Snapshots redraw the WebGL buffer without advancing the world or scheduling another frame.
  function draw(now, still) {
    updateSpotlight();
    if (cityLayers.syncEpisodes()) staticDirty = true;
    if (cityLayers.syncFeeds(model, plan)) staticDirty = true;
    if (!theme) theme = readTheme();
    const layer = minimap?.townLayer() ?? null;
    if (layer !== townLayer) { townLayer = layer; staticDirty = true; }
    for (const [id, trip] of voyages) {
      trip.at = still ? null : dependencyVoyage(plan.lots.get(id), simTime - trip.start);
      if (!trip.at) { voyages.delete(id); staticDirty = true; }
    }
    if (staticDirty) {
      buildStatic();
      cityLayers.updateGraph();
      if (gl && !gl.isContextLost()) uploadStatic(); else staticDirty = false;
    }
    const night = Math.max(updateLighting(), overcast(simTime, still));
    if (closingUntil !== null) {
      if (still || now >= closingUntil || !active || islands?.overview) finishCameraReturn();
      else cameraControls(false, minimumJerk(1 - (closingUntil - now) / closeDuration));
    } else if (liveMosaic() && (exitMosaic.hidden || controls.style.opacity)) {
      // Swap the two toolbar layouts while transparent, before the panes separate.
      const phase = still ? 1 : (now - mosaicStart) / 0.16 - 1;
      cameraControls(phase >= 0, minimumJerk(Math.abs(phase)));
    }
    if (mosaic) { hideCursor(); return drawMosaic(now, still, night); }
    drawPane(now, still, night);
  }
  function drawMosaic(now, still, night) {
    const saved = { ...camera }, fullWidth = width, fullHeight = height;
    const time = mosaicTime(now), shotInfo = mosaic.analysis.findLast(s => s.at <= time);
    const active = shotInfo.graphics.length && shotInfo.graphics.filter(g => time >= g.start && time < g.end);
    const filming = active && active.length > 0;
    const panes = filming && [], subjects = filming && [];
    const refs = filming && new Set([...shotInfo.subjects, ...active.map(g => g.item.subject)]);
    const ctx = labels.getContext("2d"), gpu = gl && !gl.isContextLost() ? gl : null;
    // Split odd device pixels consistently and leave at least one pixel for tiny panes.
    function inset(start, end, size, gap) {
      const half = Math.min(gap, end - start - 1) / 2;
      return [start === 0 ? start : start + Math.ceil(half), end === size ? end : end - Math.floor(half)];
    }
    const allBars = [];
    let total = 0;
    ctx?.resetTransform();
    ctx?.clearRect(0, 0, labels.width, labels.height);
    if (gpu) {
      gpu.clearColor(theme.bg[0], theme.bg[1], theme.bg[2], 1);
      gpu.clear(gpu.COLOR_BUFFER_BIT);
      gpu.enable(gpu.SCISSOR_TEST);
    }
    try {
      const views = mosaicFrame(now, still);
      for (const { id, target, rect, camera: shot, split, gutterScale = 1, left = 0, right = 1 } of views) {
        const gap = Math.round(mosaic.gutter * ratio * gutterScale);
        // Round shared edges, not widths, so adjacent panes meet even at fractional display scales.
        const [x, y, w, h] = rect;
        const x0 = Math.round(x * canvas.width), y0 = Math.round(y * canvas.height);
        const x1 = Math.round((x + w) * canvas.width), y1 = Math.round((y + h) * canvas.height);
        const maskLeft = Math.max(x0, Math.round(left * canvas.width)), maskRight = Math.min(x1, Math.round(right * canvas.width));
        if (maskRight <= maskLeft || y1 <= y0) continue;
        const [px, end] = inset(x0, x1, canvas.width, gap), [py, bottom] = inset(y0, y1, canvas.height, gap);
        const lo = Math.max(px, maskLeft), hi = Math.min(end, maskRight);
        // Paint beneath the labels so an inset also separates from an overlapping shot.
        if (ctx && gap && !split) {
          ctx.fillStyle = hex(theme.line);
          ctx.fillRect(maskLeft, y0, maskRight - maskLeft, y1 - y0);
        }
        if (hi <= lo) continue;
        width = (end - px) / ratio; height = (bottom - py) / ratio;
        Object.assign(camera, { x: shot.x, z: shot.z, k: width / shot.w, yaw: shot.yaw * Math.PI / 180, pitch: shot.pitch * Math.PI / 180 });
        const angle = (split?.angle ?? 0) * Math.PI / 180, nx = Math.cos(angle), ny = Math.sin(angle);
        if (liveMosaic() && cameraIds.size === 2 && split?.side !== 1) alignCameraPair(split);
        if (split) {
          const offset = split.side * split.amount / (4 * Math.hypot(nx / width, ny / height));
          Object.assign(camera, ground(basis(), width / 2 - nx * offset, height / 2 - ny * offset));
        }
        for (const pad of pads.values()) {
          if (!mosaicTargets.has(pad.id) || views.length > 1 && target !== pad.id) continue;
          const b = basis(), p = project(b, pad.point.x, 0, pad.point.z);
          pad.view = b;
          placePad(pad, (px / ratio + p.x) / fullWidth, (py / ratio + p.y) / fullHeight);
        }
        if (filming) {
          panes.push(titleArea(id, px / ratio, py / ratio, width, height, split, gap / ratio));
          const b = basis();
          for (const ref of refs) {
            if (!ref) continue;
            const at = trackTarget(ref, now, still, false);
            const p = project(b, at.x, at.y, at.z);
            if (p.x < 0 || p.x > width || p.y < 0 || p.y > height ||
                split && split.side * ((p.x - width / 2) * nx + (p.y - height / 2) * ny) < 0) continue;
            const rx = Math.max(14, camera.k * (at.person ? 0.28 : 0.72));
            const ry = Math.max(18, camera.k * (at.y + 0.25));
            subjects.push({ x: px / ratio + p.x - rx, y: py / ratio + p.y - ry, w: 2 * rx, h: 2 * ry });
          }
        }
        gpu?.viewport(px, canvas.height - bottom, end - px, bottom - py);
        gpu?.scissor(lo, canvas.height - bottom, hi - lo, bottom - py);
        ctx?.save();
        try {
          ctx?.beginPath(); ctx?.rect(lo, py, hi - lo, bottom - py); ctx?.clip();
          if (ctx && split) {
            const span = canvas.width + canvas.height;
            ctx.save();
            ctx.translate(canvas.width / 2, canvas.height / 2);
            ctx.rotate(angle);
            ctx.beginPath(); ctx.rect(0, -span, split.side * span, 2 * span); ctx.clip();
            try { drawPane(now, still, night, px, py, split.side === -1); }
            finally { ctx.restore(); }
            if (split.side === 1 && gap && split.amount > 0) {
              ctx.translate(canvas.width / 2, canvas.height / 2);
              ctx.rotate(angle);
              ctx.fillStyle = hex(theme.line);
              ctx.fillRect(-gap * split.amount / 2, -span, gap * split.amount, 2 * span);
            }
          } else {
            ctx?.clearRect(lo, py, hi - lo, bottom - py);
            drawPane(now, still, night, px, py);
          }
          total += triangles;
          for (const bar of bars) {
            const bx = px + bar.x * ratio, by = py + bar.y * ratio;
            if (split && split.side * ((bx - canvas.width / 2) * nx + (by - canvas.height / 2) * ny) < gap * split.amount / 2) continue;
            if (bx >= lo && bx < hi && by >= py && by < bottom) allBars.push({ ...bar, x: bx / ratio, y: by / ratio });
          }
        } finally { ctx?.restore(); }
      }
    } finally {
      if (gpu) gpu.disable(gpu.SCISSOR_TEST);
      width = fullWidth; height = fullHeight; Object.assign(camera, saved);
      bars = allBars; triangles = total;
    }
    if (!filming) broadcast.reset();
    else if (ctx) {
      ctx.save();
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      broadcast.draw(ctx, time, still, { x: 0, y: 0, w: width, h: height, inset: Math.max(12, Math.min(width, height) * 0.05) },
        panes, subjects, active);
      ctx.restore();
    }
  }
  function drawPane(now, still, night, px = 0, py = 0, preserve = false) {
    // Billboards and resident spacing depend on this pane's camera.
    const glow = buildDynamic(simTime, still);
    if (!mosaic && director && !islands?.overview && width > 1 && height > 1) filmStory(now);
    else if (!mosaic && following && !islands?.overview && width > 1 && height > 1) trackGroup(now);
    const b = basis();
    const haloStart = dynAlpha.count;
    const cursorRange = !cursor.hidden && drawCursor(now, still, b);
    if (gl && !gl.isContextLost()) {
      if (!mosaic) gl.viewport(0, 0, canvas.width, canvas.height);
      const waterLight = 1 - 0.3 * night;
      const background = islands ? baseColor(seaColor(theme)).slice(0, 3).map(channel => channel * waterLight) : theme.bg;
      const sky = strength ? mix(background, Array(3).fill(dot(background, [0.2126, 0.7152, 0.0722])), strength) : background;
      gl.clearColor(sky[0], sky[1], sky[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const mvp = matrix(b);
      prog.use(mvp, now, night, layered(), baseColor(mix(theme.run, [1, 1, 1], 0.35)).slice(0, 3));
      gl.disable(gl.BLEND); gl.depthMask(true);
      gl.bindBuffer(gl.ARRAY_BUFFER, glBuffers.staticSolid); prog.bind();
      const range = !islands?.overview && buildingRanges.get(glow?.id ?? highlightedSelection());
      drawBuffer(staticSolid, gl.TRIANGLES, range, glow && glow.id !== selected && !still ? 1 - glow.p : 1);
      // Reuse the surface stripes without replacing the player's selection or painting occluders.
      if (cursorRange) {
        gl.uniform2f(prog.u.uGhost, 0, 0);
        gl.uniform4f(prog.u.uHighlight, ...theme.accent, 1);
        gl.drawArrays(gl.TRIANGLES, cursorRange.start, cursorRange.end - cursorRange.start);
        gl.uniform4f(prog.u.uHighlight, 0, 0, 0, 0);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, glBuffers.staticLines); prog.bind(); drawBuffer(staticLines, gl.LINES);
      gl.bindBuffer(gl.ARRAY_BUFFER, glBuffers.dyn); gl.bufferData(gl.ARRAY_BUFFER, dynSolid.view(), gl.DYNAMIC_DRAW); prog.bind(); drawBuffer(dynSolid);
      if (spriteCount) {
        gl.enable(gl.BLEND);
        gl.useProgram(sprite.p); gl.uniformMatrix4fv(sprite.u.uMVP, false, mvp);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, atlasTexture); gl.uniform1i(sprite.u.uTex, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, glBuffers.sprites); gl.bufferData(gl.ARRAY_BUFFER, spriteData.subarray(0, spriteCount * 6), gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(sprite.a.aPos); gl.vertexAttribPointer(sprite.a.aPos, 3, gl.FLOAT, false, 24, 0);
        gl.enableVertexAttribArray(sprite.a.aUV); gl.vertexAttribPointer(sprite.a.aUV, 2, gl.FLOAT, false, 24, 12);
        gl.enableVertexAttribArray(sprite.a.aAlpha); gl.vertexAttribPointer(sprite.a.aAlpha, 1, gl.FLOAT, false, 24, 20);
        drawBuffer(sprites);
        for (const n of Object.values(sprite.a)) gl.disableVertexAttribArray(n);
        gl.useProgram(prog.p);
      }
      gl.enable(gl.BLEND); gl.depthMask(false);
      gl.bindBuffer(gl.ARRAY_BUFFER, glBuffers.staticAlpha); prog.bind(); drawBuffer(staticAlpha);
      gl.bindBuffer(gl.ARRAY_BUFFER, glBuffers.dyn); gl.bufferData(gl.ARRAY_BUFFER, dynAlpha.view(), gl.DYNAMIC_DRAW); prog.bind();
      drawBuffer(dynAlpha, gl.TRIANGLES, null, 1, haloStart);
      // Keep the ground-level cursor visible even when a taller building blocks the lot.
      if (dynAlpha.count > haloStart) {
        gl.disable(gl.DEPTH_TEST);
        gl.uniform2f(prog.u.uGhost, 0, 0);
        gl.drawArrays(gl.TRIANGLES, haloStart, dynAlpha.count - haloStart);
        gl.enable(gl.DEPTH_TEST);
      }
      gl.depthMask(true);
      triangles = (staticSolid.count + staticAlpha.count + dynSolid.count + dynAlpha.count + spriteCount) / 3;
      // Keep the first half beneath its labels before the second camera reuses the WebGL buffer.
      if (preserve) {
        const ctx = labels.getContext("2d");
        ctx.resetTransform();
        ctx.drawImage(canvas, 0, 0);
      }
    }
    drawLabels(b, still, px, py);
    minimap?.draw();
    islands?.draw((x, z) => project(b, x, 0, z), width, height, camera.k,
      minimap?.open && !minimap.el.hidden ? minimap.ecosystem?.route : null);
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
  function dispatchLinks() {
    if (islands?.overview || !entityOf(selected)?.dispatchRole) return [];
    const links = [];
    for (const { from, to, label } of model.flows) {
      if (label !== "dispatch-workflow" || (from !== selected && to !== selected)) continue;
      const a = lotOf(from), d = lotOf(to);
      if (a?.kind === "agent" && d?.kind === "agent") links.push({ from, to, a, d });
    }
    return links;
  }
  function drawLabels(b, still, px, py) {
    const ctx = labels.getContext("2d");
    bars = [];
    signalContext.connections.length = 0;
    signalContext.center = null;
    if (!ctx) return;
    const filter = id => {
      if (!strength) return;
      const amount = ghost(id);
      ctx.filter = amount ? `grayscale(${amount})` : "none";
    };
    ctx.filter = "none";
    filter(null);
    ctx.setTransform(ratio, 0, 0, ratio, px, py);
    if (!mosaic) ctx.clearRect(0, 0, width, height);
    if (hasCards() && !mosaic && !islands?.overview) {
      ctx.save();
      (cardGames.active ? cardGames : cards).draw({ ctx, bounds: townGround(plan), project: (x, z) => project(b, x, 0, z), theme, schedule, updateNumberLabel });
      ctx.restore();
    }
    if (islands) {
      const tile = islandPointer && islandAt(islandPointer);
      canvas.classList.toggle("ccity-island-hit", !!tile);
      drawSlots(ctx, (x, z) => project(b, x, 0, z), theme, islands.tiles, islands.focused() || tile);
    }
    if (!localVisible || islands?.overview && !mapSpeakers.length) return;
    const T = theme, fg = hex(T.fg), bg = hex(T.bg);
    const radius = Math.max(11, camera.k * 0.26), obstacles = [];
    for (const at of npcAt.values()) {
      const p = project(b, at.x, at.y, at.z);
      at.screen = { ...p, top: p.y - radius, bottom: p.y + radius, r: radius, weight: 3 };
      obstacles.push(at.screen);
    }
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = `600 ${clamp(camera.k * 0.2, 9, 12)}px ${T.mono}`;
    if (!islands?.overview && camera.k >= 20 && camera.k < 100) for (const d of districts) {
      const p = project(b, d.x, 0, d.z);
      const name = d.kind === "playbook" ? d.neighborhood ?? "Playbooks" : plan.map.districts[d.kind];
      const text = name.toUpperCase().split("").join("\u2009");
      const reach = radius * 1.15 + BADGE_RADIUS, half = ctx.measureText(text).width / 2;
      if (obstacles.some(o => Math.abs(o.x - p.x) < half + reach && Math.abs(o.y - p.y) < reach + 6)) continue;
      // The district's name in its faction's hue, with the faction's name beneath it.
      const faction = factionOfDistrict(d.kind), hue = faction && T.factions?.[faction];
      ctx.save(); ctx.fillStyle = hex(hue ? readable(hue, T.bg) : T.muted);
      ctx.strokeStyle = bg; ctx.lineWidth = 3; ctx.strokeText(text, p.x, p.y);
      ctx.fillText(text, p.x, p.y);
      if (hue && !d.neighborhood && camera.k >= 32) {
        const size = clamp(camera.k * 0.16, 8, 10), guild = FACTIONS[faction].name.toUpperCase();
        ctx.font = `500 ${size}px ${T.mono}`; ctx.fillStyle = hex(T.muted);
        ctx.strokeText(guild, p.x, p.y + size + 3); ctx.fillText(guild, p.x, p.y + size + 3);
      }
      ctx.restore();
    }
    const drawIcon = (icon, x, y, size, color) => {
      ctx.save(); ctx.translate(x, y); ctx.scale(size / 24, size / 24); ctx.fillStyle = color;
      for (const d of OCTICONS[icon]) ctx.fill(new root.Path2D(d));
      ctx.restore();
    };
    const drawCell = (slot, x, y, size) => {
      const cell = ATLAS_SLOTS.indexOf(slot);
      ctx.drawImage(atlas, cell % ATLAS_COLS * ATLAS_CELL, Math.floor(cell / ATLAS_COLS) * ATLAS_CELL,
        ATLAS_CELL, ATLAS_CELL, x - size / 2, y - size / 2, size, size);
    };
    const bubbles = [];
    const tag = (text, x, y, color, strong, icon, avatar, beside = null) => {
      ctx.font = `${strong ? 700 : 600} ${strong ? 13 : 11}px ${strong ? T.sans : T.mono}`;
      const g = icon || avatar ? 18 : 0, w = ctx.measureText(text).width + 14 + g;
      if (beside && x >= 0 && x <= width) {
        const gap = camera.k * 0.6 + 6;
        const direction = x < width / 2 ? -1 : 1;
        if (Math.min(x, width - x) >= w + gap + 8) {
          x += direction * (w / 2 + gap);
          y = beside.y;
        } else x = clamp(x, w / 2 + 8, width - w / 2 - 8);
      }
      if (avatar) {
        // Residents often announce together at the same door.
        while (bubbles.some(b => Math.abs(x - b.x) < (w + b.w) / 2 && Math.abs(y - b.y) < 25)) y -= 26;
        bubbles.push({ x, y, w });
      }
      ctx.fillStyle = bg; roundRect(ctx, x - w / 2, y - 11, w, 22, 11); ctx.fill();
      ctx.strokeStyle = color; ctx.lineWidth = 1.2; ctx.stroke(); ctx.fillStyle = strong ? fg : color; ctx.fillText(text, x + g / 2, y + 0.5);
      if (icon) drawIcon(icon, x - w / 2 + 7, y - 7, 14, color);
      if (avatar) drawCell(avatar, x - w / 2 + 14, y, 16);
      return { x, y, w };
    };
    function speech(n, at, line, hasBar = false) {
      const p = project(b, at.x, 0.5, at.z);
      const avatar = n !== greeting?.npc && AVATARS.includes(n.person.avatar) && n.person.avatar;
      tag(short(line, 40), p.x, p.y - 34 - (hasBar ? 24 : 0), fg, false, null, avatar);
    }
    if (islands?.overview) {
      for (const at of mapSpeakers) speech(at.n, at, at.n.speech.text);
      return;
    }
    const signSize = clamp(camera.k * 0.2, 9, 16);
    const values = hud.cityBars(model);
    if (values !== describedBars) describeBars(values);
    function drawBar(id, top, radius) {
      const { percent, tone } = values.get(id);
      const w = clamp(camera.k * 0.8, 22, 40), hh = 5;
      const x = top.x - w / 2, y = top.y - radius - 4 - hh;
      ctx.save(); ctx.fillStyle = bg; roundRect(ctx, x - 1.5, y - 1.5, w + 3, hh + 3, 3.5); ctx.fill();
      ctx.strokeStyle = hex(T.muted); ctx.lineWidth = 1; ctx.stroke();
      if (percent > 0) { ctx.fillStyle = hex(T[tone]); roundRect(ctx, x, y, Math.max(hh, w * percent / 100), hh, hh / 2); ctx.fill(); }
      ctx.restore();
      bars.push({ id, health: percent, x: top.x, y: y + hh / 2, width: w });
    }
    for (const { e, img, p, r, alpha } of boatMarkers) {
      filter(e.id);
      ctx.save(); ctx.globalAlpha = alpha;
      portrait(ctx, img, p, hex(stateColor(e)), r);
      if (e.state !== "healthy") drawCell(signOf(e), p.x + r * 0.8, p.y + r * 0.65, Math.max(16, r * 1.2));
      ctx.restore();
    }
    for (const e of model.entities) {
      const lot = lotOf(e.id);
      if (!lot) continue;
      if (npcAt.size) {
        const base = project(b, lot.x, 0, lot.z);
        const r = camera.k * (lot.hall ? lot.hall.width * 0.5 : 0.48);
        const top = base.y - heightOf(e, lot) * b.up[1] * camera.k;
        if (base.x + r >= 0 && base.x - r <= width && base.y + r >= 0 && top - r <= height) {
          obstacles.push({ x: base.x, top, bottom: base.y - r * b.forward[1], r, weight: 1 });
          const sign = project(b, lot.x + signShift(e), signHeight(e, lot), lot.z);
          obstacles.push({ x: sign.x, top: sign.y - signSize, bottom: sign.y + signSize, r: signSize, weight: 2 });
        }
      }
      if (e.kind !== "hall" && failing(e) && e.state !== "failure") {
        filter(e.id);
        // Failing checks on a PR add a "!" beside its sign, so colour is never the only cue (failed runs already show x-circle).
        const r = clamp(camera.k * 0.12, 6, 10), top = project(b, lot.x + signShift(e), signHeight(e), lot.z), x = top.x + signSize;
        ctx.beginPath(); ctx.arc(x, top.y - r * 0.6, r, 0, Math.PI * 2); ctx.fillStyle = hex(T.fail); ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = bg; ctx.stroke();
        ctx.font = `800 ${Math.round(r * 1.5)}px ${T.sans}`; ctx.fillStyle = bg; ctx.fillText("!", x, top.y - r * 0.6 + 0.5);
      }
      if (!values.has(e.id)) continue;
      filter(e.id);
      const alpha = growthAlpha(still ? -1000 : (born.get(e.id) ?? -1000));
      const radius = ownerPhotos.get(e.ownerAvatar)?.naturalWidth ? ownerRadius() : signSize;
      if (alpha > 0) drawBar(e.id, project(b, lot.x + signShift(e), signHeight(e, lot), lot.z), radius);
    }
    if (townLayer?.data.layer === "observability") {
      ctx.save();
      const position = id => {
        const lot = lotOf(id), e = model.byId.get(id);
        return lot && e && project(b, lot.x + signShift(e), signHeight(e, lot), lot.z);
      };
      const links = (townLayer.data.links ?? []).slice(0, camera.k < 35 ? 8 : camera.k < 70 ? 24 : 64);
      for (const [from, to, trace, feed] of links) {
        const a = position(from), target = position(to);
        if (a && target && Math.hypot(target.x - a.x, target.y - a.y) > 2 * signSize)
          signalContext.connections.push({ a, target, from, trace, feed });
      }
      drawNetwork(ctx, links, position, id => {
        const tone = townLayer.marker(id, T);
        return tone && hex(readable(tone, INK, 3));
      }, signSize, true);
      ctx.restore();
    }
    if (community && townLayer && communityManifest.contributes.some(c => c.point === "minimap.layers" && c.id === townLayer.data.layer)) {
      const color = id => {
        const tone = townLayer.marker(id, T);
        return tone && hex(readable(tone, INK, 3));
      };
      ctx.save();
      drawNetwork(ctx, townLayer.data.links ?? [], id => npcAt.get(id)?.screen, color, radius);
      for (const [id, { screen }] of npcAt) {
        const tone = color(id);
        if (!tone) continue;
        ctx.beginPath(); ctx.arc(screen.x, screen.y, radius + 2, 0, Math.PI * 2);
        ctx.strokeStyle = hex(INK); ctx.lineWidth = 5; ctx.stroke();
        ctx.strokeStyle = tone; ctx.lineWidth = 3; ctx.stroke();
      }
      ctx.restore();
    }
    for (const n of visibleNpcs()) {
      filter(n.id);
      const at = npcAt.get(n.id);
      if (!at) continue;
      const p = at.screen;
      if (n.person.photo && arrival?.id !== n.id) {
        if (!portraits.has(n)) portraits.set(n, loadPhoto(n.person.photo));
        portrait(ctx, portraits.get(n), p, hex(T.accent), radius, n.person.label.slice(1, 2).toUpperCase());
      }
      const hasBar = values.has(n.id);
      if (hasBar && arrival?.id !== n.id) drawBar(n.id, p, radius + (n.carrying ? 32 : 0));
      const work = board?.currentWork(n.id) ?? agentWork(n);
      const stationary = !n.carrying && !n.walking && work?.phase !== "traveling";
      if (stationary || n.error) {
        const icon = n.error ? "x-circle" : work ? DEV_STATE[work.phase]?.icon ?? PLAYBOOK_ICONS[work.action] : "clock";
        const { x, y } = badgePosition(p, radius, obstacles, width, height);
        obstacles.push({ x, top: y - BADGE_RADIUS, bottom: y + BADGE_RADIUS, r: BADGE_RADIUS, weight: 3 });
        ctx.beginPath(); ctx.arc(x, y, BADGE_RADIUS, 0, Math.PI * 2); ctx.fillStyle = bg; ctx.fill();
        if (work?.cognitiveState === "inFlow" && !n.error) {
          ctx.beginPath(); ctx.arc(x + 9, y - 6, 6, 0, Math.PI * 2); ctx.fill();
          drawIcon("zap", x + 5, y - 10, 8, hex(T.ok));
        }
        drawIcon(icon, x - 6, y - 6, 12, hex(n.error ? T.fail : work ? T.run : T.muted));
      }
      if (arrival?.id === n.id) continue;
      let line = n.speech?.text;
      if (n === greeting?.npc) line = n.person.avatar === "ducky" ? "Quack! What's up?" : n.person.avatar === "tusk" ? "Harrumph! What's up?" : "Hi! What's up?";
      if (line) speech(n, at, line, hasBar);
      else if (stationary && work && !n.error && (hovered === n.id || selected === n.id)) {
        const target = model.byId.get(work.target);
        const verb = WORK_PHASE[work.phase] ?? WORK_ACTION[work.action];
        const text = target?.kind === "hall" ? PLANNING_ACTIVITY[work.action] :
          (target?.kind === "pull" || target?.kind === "issue") && verb ?
            `${verb} ${target.kind === "pull" ? "PR" : "issue"} ${target.ref || target.label}` : "";
        if (!text) continue;
        tag(short(work.cognitiveState === "inFlow" ? `In flow: ${text}` : text, 32), p.x, p.y - radius - 40 - (hasBar ? 12 : 0), hex(T.run), true);
      }
    }
    // The dock and the moving boat share an id, so check the pointer against the boat itself.
    if (overReleaseBoat(b, hoverPoint)) {
      filter(boat.id);
      const e = entityOf(boat.id), top = project(b, boat.x, RELEASE_BOAT_HEIGHT, boat.z);
      tag(short(e.label, 34), top.x, top.y - 14, hex(e.id === highlightedSelection() ? T.accent : T.muted), false, SIGNS[signOf(e)]?.[0]);
    }
    const production = world.production, airport = production && airportId();
    const feedPaths = production?.otel && cityLayers.feedPaths;
    // Name the factory at the other end of each configured dispatch link, so the line reads as a capability, not a run.
    for (const { from, to } of dispatchLinks()) {
      const outgoing = from === selected, id = outgoing ? to : from, e = model.byId.get(id), lot = lotOf(id);
      const top = project(b, lot.x + signShift(e), signHeight(e), lot.z);
      const radius = ownerPhotos.get(e.ownerAvatar)?.naturalWidth ? ownerRadius() : signSize;
      filter(id);
      tag(short(`${outgoing ? "Dispatch target" : "Dispatcher"}: ${e.label}`, 44), top.x, top.y - radius - 14 - (values.has(id) ? 10 : 0), hex(T.accent), false, "workflow");
    }
    const tagged = new Set(chat ? [...live.tasks.map(t => t.id), hovered, selected] : [hovered, selected]);
    if (airport && (camera.k >= 100 || production.incident || production.freeze)) tagged.add(airport);
    if (feedPaths && centerId) tagged.add(centerId);
    for (const id of tagged) {
      filter(id);
      const e = id && model.byId.get(id);
      if (!e || e.kind === "hall" || e.kind === "release" || arrival?.id === id) continue;
      if (e.kind === "person") {
        const at = npcAt.get(e.id);
        if (at) {
          const p = project(b, at.x, 0.5, at.z);
          const name = production?.owner === id ? `${e.label} · ${message("airport.owner")}` : e.label;
          tag(name, p.x, p.y - (values.has(id) ? 34 : 10), hex(T.accent));
        }
        continue;
      }
      const lot = lotOf(id);
      if (!lot) continue;
      const top = project(b, lot.x + signShift(e), signHeight(e), lot.z);
      if (id === centerId && feedPaths) {
        const { collector, policy } = production.otel;
        const congested = collector.queued > policy.capacity * policy.replicas;
        const status = collector.offline ? "Offline" : congested ? "Congested" :
          feedPaths.length ? `${feedPaths.length} ${feedPaths.length === 1 ? "feed" : "feeds"}` : "No inbound feeds";
        signalContext.center = tag(`${e.label} · ${status}`, top.x, top.y - 12,
          hex(collector.offline ? T.fail : congested ? T.warn : T.info), true, "database", null,
          project(b, lot.x, heightOf(e) / 2, lot.z));
        continue;
      }
      if (id === airport) {
        const state = production.freeze ? message("airport.freeze") : production.incident?.stage ?? production.weather;
        const health = airportHealth(production);
        const label = `${short(e.label, 18)} · ${health} · ${state}`;
        const tone = health === "unavailable" ? T.fail : health === "degraded" || production.freeze ? T.warn : T.info;
        tag(label, top.x, top.y - Math.max(9, camera.k * 0.2) - 16 - (values.has(id) ? 10 : 0), hex(tone), true);
        continue;
      }
      const radius = ownerPhotos.get(e.ownerAvatar)?.naturalWidth ? ownerRadius() : signSize;
      const label = e.queuePosition ? `#${e.queuePosition} in queue: ${e.label}` : e.label;
      tag(short(label, 34), top.x, top.y - radius - 14 - (values.has(id) ? 10 : 0), hex(id === highlightedSelection() ? T.accent : T.muted), false, SIGNS[signOf(e)]?.[0]);
    }
  }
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
  function spanCorners(b, lot, [y0, y1], rx, rz) {
    const corners = [];
    for (const cx of [lot.x - rx, lot.x + rx]) for (const cz of [lot.z - rz, lot.z + rz]) for (const cy of [y0, y1]) corners.push(project(b, cx, cy, cz));
    return corners;
  }
  function hitSpan(b, x, y, lot, span, rx, rz) {
    return inside(hull(spanCorners(b, lot, span, rx, rz)), x, y);
  }
  const overReleaseBoat = (b, p) => !!(boat && p && hitSpan(b, p.x, p.y, boat, [0, RELEASE_BOAT_HEIGHT], RELEASE_BOAT_RX, RELEASE_BOAT_RZ));
  function pick(x, y, b = basis()) {
    for (const { e, p, r, alpha } of boatMarkers) {
      if (alpha && model.byId.has(e.id) && Math.hypot(p.x - x, p.y - y) <= r) return e.id;
    }
    let person = null, closest = Math.max(11, camera.k * 0.28);
    for (const [id, at] of npcAt) {
      if (!model.byId.has(id)) continue;
      const p = project(b, at.x, arrival?.id === id ? at.y : 0.3, at.z);
      const distance = Math.hypot(p.x - x, p.y - y);
      if (distance < closest) { closest = distance; person = id; }
    }
    if (person) return person;
    let best = null, depth = Infinity, marker = null, nearest = Math.max(10, camera.k * 0.23);
    // At low zoom a floating sign can overlap the next tabletop, even across the plaza.
    function considerMarker(lot, height) {
      const p = project(b, lot.x, height, lot.z), distance = Math.hypot(p.x - x, p.y - y);
      if (distance < nearest) { nearest = distance; marker = lot.id; }
    }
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
      if (!lot) continue;
      if (e.kind === "hall" || e.kind === "playbook" || e.kind === "portal") considerMarker(lot, signHeight(e, lot));
      if (e.kind === "playbook") considerMarker(lot, heightOf(e));
      if (lot.airport) considerMarker(lot, signHeight(e, lot));
      buildingSpans(e, lot, consider);
    }
    return marker ?? best;
  }
  function buildingSpans(e, lot, consider) {
    if (lot.airport) {
      const { width, depth, towerX, towerZ, height } = lot.airport;
      consider(lot, [[0, 0.43]], width / 2, depth / 2);
      consider({ ...lot, x: lot.x + towerX, z: lot.z + towerZ }, [[0, height]], 0.32, 0.32);
      return;
    }
    if (e.kind === "hall") {
      const { width, depth, eaves, height, tower } = lot.hall;
      consider(lot, [[0, eaves]], width * 0.41, depth * 0.41);
      consider(lot, [[eaves, height]], tower, tower);
      return;
    }
    const spans = spansOf(e);
    if (e.kind === "agent" && e.lab) spans[0][1] += 0.35;
    if (e.kind === "dependency") {
      const cross = Math.abs(Math.cos(lot.angle ?? Math.PI / 2)), along = Math.abs(Math.sin(lot.angle ?? Math.PI / 2));
      consider(lot, spans, 0.68 * cross + 0.31 * along, 0.68 * along + 0.31 * cross);
    } else consider(lot, spans, e.kind === "release" ? 0.68 : lot.wide ? 0.92 : 0.42, 0.42);
  }

  // ----- HUD -----
  const swatch = color => h("span", { class: "ccity-dot", style: `background:${color}` });
  // The mascot photo in a ring of its role colour (Mona and the guide Professor Tusk blue, Ducky contributor green), as in the aw kit.
  const face = name => h("img", { class: "ccity-face", alt: "", src: new URL(AVATAR_FILES[name], assetBase).href, style: `border-color:${hex(name === "mona" || name === "tusk" ? theme.info : theme.ok)}` });
  // A mascot or a coding agent's engine by name.
  const who = name => name === "You" ? name : ENGINE_NAMES[name] || AVATAR_NAMES[name];
  const STATE_TEXT = { success: "passing", failure: "failing", running: "running", pending: "pending" };
  const stateText = e => e.kind === "hall" ? STATE_TEXT[e.state] : e.closeReason ? `closed as ${e.closeReason}` : e.state;
  function describe(e) {
    return [describeItem(e), ...tileMetrics(e).map(([key, value]) => metricText(key, value))].join(", ");
  }
  function describeItem(e) {
    const ref = e.ref && e.ref !== e.label ? ` ${e.ref}` : "";
    if (e.kind === "person") return `${who(e.avatar)} (${e.label})${e.visits.length ? `, working on ${e.visits.length} lot${e.visits.length === 1 ? "" : "s"}` : ""}`;
    if (e.kind === "hall") return `${model.name}: CI ${stateText(e)} on ${e.label}`;
    if (e.id === CAFETERIA) return `Cafeteria: ${e.state === "active" ? "dinner in progress" : "dinner daily at 18:00"}`;
    if (e.kind === "observatory") return `${e.label}: inspect the OpenTelemetry collector`;
    if (e.kind === "soc2") return `${e.label}: ${monitor.report.summary}`;
    if (e.neighborhood) return `${e.neighborhood}: ${e.label}`;
    if (e.kind === "meeting") return `Meeting room: ${e.state === "active" ? "briefing in session" : "free"}`;
    if (e.kind === "portal") return "Repository portal: teleport a developer between simulated towns";
    if (e.sessionPrompt) return `Simulated Copilot session: ${e.label}${/[.!?\u2026]$/.test(e.label) ? "" : ","} ${sessionStatus(e)}`;
    if (e.lab) return `Copilot cloud ${e.label}`;
    let s = `${KIND_NAMES[e.kind]}${ref} ${e.label}: ${stateText(e)}`;
    if (e.kind === "issue" && e.assignee && who(e.assignee)) s += `, assigned to ${who(e.assignee)}`;
    if (e.kind === "pull" && e.checks) s += `, checks ${e.checks}`;
    if (e.kind === "pull") s += `, ${architectureOf(e).label}`;
    if (e.kind === "pull" && e.stack?.conflict) s += `, merge conflict: ${e.sourceMerge?.problem || "merge the constructions below first"}`;
    else if (e.kind === "pull" && e.stack?.blocked) s += `, ${e.sourceMerge?.problem || "awaiting approval"}`;
    if (e.kind === "pull" && e.health != null) s += `, health ${e.health}`;
    if (e.kind === "feature") s += `, ${e.stack.merged} of ${e.stack.floors.length} floors occupied${e.stack.blocked ? `, ${e.stack.blocked} blocked` : ""}`;
    if (e.kind === "feature" && e.stack.health != null) s += `, health ${e.stack.health}`;
    if (e.kind === "agent") s += `, ${ENGINE_NAMES[e.engine]}${e.farm ? ", farm" : ""}`;
    if (e.dispatchRole) s += `, ${e.dispatchRole}`;
    if (e.threat) s += ", safe outputs blocked by threat detection";
    if (e.kind === "agent" && e.workflow.tools.some(t => MEMORY_TOOLS.includes(t))) s += `, memory ${e.memory} of ${MAX_MEMORY}`;
    if (e.kind === "memory") s += `, ${e.files.length} file${e.files.length === 1 ? "" : "s"}${e.agents.length ? `, written by ${e.agents.length} workflow${e.agents.length === 1 ? "" : "s"}` : ""}`;
    if (e.kind === "bank") s += `, ${e.secrets.length} secret${e.secrets.length === 1 ? "" : "s"}, ${e.variables.length} variable${e.variables.length === 1 ? "" : "s"}`;
    if (e.kind === "queue") s += `, ${e.count} item${e.count === 1 ? "" : "s"}`;
    if (e.kind === "deployment") s += `, ${message("airport.name")}`;
    if (e.kind === "scan") s += `${e.severity ? `, ${e.severity} severity` : ""}${e.rule ? `, ${e.tool} rule ${e.rule}` : ""}${e.path ? ` in ${e.path}${e.line ? `:${e.line}` : ""}` : ""}`;
    if (e.kind === "advisory") s += `${e.ghsa ? `, ${e.ghsa}` : ""}${e.severity ? `, ${e.severity} severity` : ""}${e.cve ? `, ${e.cve}` : e.cveState === "requested" ? ", CVE requested" : ""}`;
    if (e.kind === "dependency") s += `${e.version ? ` ${e.version}` : ""}${e.state === "outdated" && e.latest ? `, update to ${e.latest}` : ""}${e.severity ? `, ${e.severity} severity` : ""}`;
    return s;
  }
  // Vital signs that list buildings: clicking one opens a picker of them (openPick).
  const VITALS = Object.create(null);
  const starButton = h("button", { class: "ccity-chip ccity-stars", type: "button" });
  let simulatedStar = null, starring = false, refreshDetails = null, refreshWork = null;
  const starCount = () => model.stars + (!live && simulatedStar === model.name ? 1 : 0);
  function refreshStars() {
    starButton.hidden = model.stars == null;
    if (model.stars == null) return;
    const starred = live ? live.starred : simulatedStar === model.name;
    const count = starCount();
    const label = count === 1 ? "Star" : "Stars";
    const total = `${count.toLocaleString()} ${label.toLowerCase()}`;
    const action = starred ? "Unstar" : "Star";
    starButton.disabled = !playerActions || (live ? live.mode !== "write" || inRoom() || typeof starred !== "boolean" : !!(options.playlist || observed || readOnly));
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
    refreshEconomy();
    refreshStars();
    if (details.open) refreshDetails?.();
    if (tooltipTarget && (tooltipWidgets.length || ledger)) showTooltip(tooltipItem, tooltipPoint, tooltipTarget);
    else if (tooltipTarget === canvas && (hovered === HALL || tooltipPreview || model.byId.get(hovered)?.kind === "deployment")) showTooltip(hovered, tooltipPoint);
    hud.update(repository(model));
    hud.update(town(hallName(), plan.features ?? {}, {
      live: !!live, drafts: !!drafts, actions: !!actionsTable, agents: !!agentTable, editIssues: !!editingIssues,
      build: live ? liveBuild : !!(filing || agentTable || simChat), simulatedSessions: !!simChat, cloudSessions: !!chat,
    }));
    hud.rows();
    for (const [key, vital] of Object.entries(VITALS)) {
      const name = `pick.${key}`, action = commands.get(name), count = vital.items().length;
      if (action.count !== count) {
        hud.command(name, { ...action, count, enabled: count > 0 });
      }
    }
    browser.refresh();
    if (minimap?.queryList || minimap?.picker) refreshMapList();
    if (pickKey) {
      const focused = pickMenu.contains(doc.activeElement);
      if (!renderPick()) {
        closePick(false);
        if (focused) canvas.focus({ preventScroll: true });
      }
    }
    refreshBuildings();
    followSelectedSession();
    tickerIndex = Math.max(0, model.events.length - 1); tickerAt = 0; tickTicker(clock(), true); refreshLink();
  }
  let describedBars;
  function describeBars(values) {
    describedBars = values;
    const details = message("navigation.details").replace("{shortcut}", detailsKey);
    for (const button of list.querySelectorAll("button[data-id]")) {
      const bar = values.get(button.dataset.id);
      const reading = bar ? message("navigation.bar").replace("{percent}", String(Math.round(bar.percent))) + ". " : "";
      button.setAttribute("aria-description", reading + details);
    }
  }
  function refreshBuildings() {
    const focused = list.contains(doc.activeElement) && doc.activeElement.dataset.id;
    list.replaceChildren(...navigationGroups.flatMap(({ kind, heading, row }) => {
      const items = kind === "person" ? model.people : model.entities.filter(e => e.kind === kind);
      if (!items.length) return [];
      heading ??= kind === "hall" ? hallName() : kind === "agent" ? VITALS.agents.heading : VITALS.releases.heading;
      return [h("h3", {}, heading), ...items.map(e => {
        const description = describeItem(e);
        const text = row ? renderTemplate(row, itemFacts(e)) : description;
        const b = h("button", { type: "button", "aria-pressed": String(e.id === selected), "data-id": e.id,
          "aria-keyshortcuts": "Alt+Enter" }, text, economyMetrics(e, true));
        if (text !== description) b.setAttribute("aria-label", `${text} — ${describe(e)}`);
        b.addEventListener("keydown", event => {
          if (event.key === "Enter" && event.altKey && !event.ctrlKey && !event.metaKey) {
            event.preventDefault();
            showDetails(e);
          }
        });
        b.addEventListener("click", event => {
          if (modifiedClick(event, e)) return;
          if (event.detail && gl) clickItem(e);
          else { select(e.id, true); openDialog(e); }
        });
        b.addEventListener("focus", () => { const r = b.getBoundingClientRect(); showTooltip(e.id, { x: r.right, y: r.top }, b); });
        b.addEventListener("blur", () => { if (tooltipTarget === b) hideTooltip(); });
        return b;
      })];
    }));
    describeBars(hud.cityBars(model));
    if (focused) [...list.querySelectorAll("button")].find(b => b.dataset.id === focused)?.focus({ preventScroll: true });
  }
  function tickTicker(now, still) {
    const events = model.events;
    if (!events.length) {
      hud.update(eventState());
      return;
    }
    if (!still && active && now - tickerAt > 6) { tickerIndex = (tickerIndex + 1) % events.length; tickerAt = now; }
    if (!tickerAt) tickerAt = now;
    hud.update(eventState(events[tickerIndex]));
  }
  function announceText(text) { info.textContent = text; followed = null; }
  /** Announces an item's description and remembers it, so a later state change can update the status. */
  function announceItem(e) {
    announceText(describe(e));
    if (e.kind !== "person") followed = { id: e.id, text: info.textContent, item: describeItem(e) };
  }
  // A selected item's live status follows its state, but only while the status still shows that item's last description.
  // Sessions follow every change; other items follow state changes only, so ticking metrics don't chatter.
  let followed = null;
  function followSelectedSession() {
    const e = selected && model.byId.get(selected);
    if (!e || e.kind === "person") { followed = null; return; }
    const text = describe(e), item = describeItem(e), last = followed?.id === e.id ? followed : null, prev = last ? last.text : info.textContent;
    if (prev !== text && info.textContent === prev && (e.sessionPrompt ? prev.startsWith("Simulated Copilot session: ") : last && last.item !== item)) announceText(text);
    followed = { id: e.id, text, item };
  }
  const townSummary = () => `${model.name}: ${plan.lots.size === 1 ? "1 building" : `${plan.lots.size} buildings`}, ${model.people.length === 1 ? "1 person" : `${model.people.length} people`}.`;
  function hideTooltip() {
    tooltip.hidden = true; tooltipTarget?.removeAttribute("aria-describedby"); tooltipTarget = null;
    tooltipPreview?.remove(); tooltipPreview = null;
  }
  function itemFacts(e) {
    const facts = {
      itemKind: e.kind, itemId: e.id, itemLabel: e.label, itemRef: itemRef(e), itemRepo: e.repo || model.name,
      itemState: e.state, itemNumber: e.number || null, itemPrompt: e.workflow?.prompt || null, itemCommentMemory: e.commentMemory || null,
    };
    if (e.kind === "person") {
      if (ENGINE_NAMES[e.avatar]) facts.itemCoder = who(e.avatar);
      else facts.itemMascot = who(e.avatar);
      facts.itemVisits = e.visits.map(v => model.byId.get(v)?.label || v).join(", ") || "Central plaza";
    } else if (e.kind === "hall") {
      facts.itemBranch = e.label;
      facts.itemCI = Array.isArray(e.files) && !e.files.length && !e.townbyte ? "no commits yet" : stateText(e);
    } else if (["run", "deployment", "agent"].includes(e.kind)) facts.itemStatus = e.sessionPrompt ? sessionStatus(e) : stateText(e);
    else facts.itemCondition = stateText(e);
    if (e.debtDelta != null) {
      const effect = e.state === "merged" ? "merged" : e.state === "closed" ? "not applied" : "on merge";
      facts.itemDebtDelta = `${e.debtDelta > 0 ? "+" : ""}${e.debtDelta} min (${effect})`;
    }
    if (e.debt != null) {
      facts.itemDebt = `${e.debt} min`;
      facts.itemInterest = `${e.interest} min`;
    }
    if (e.kind === "deployment") {
      facts.itemEnvironment = e.environment;
      if (links && e.url) facts.itemSite = new URL(e.url).host;
    }
    if (e.kind === "release") {
      if (e.publishedAt) facts.itemPublished = e.publishedAt;
      facts.itemAssets = e.assets;
      if (e.notes) facts.itemNotes = e.notes;
    }
    const npc = e.kind === "person" && world.npc(e.id);
    if (npc) {
      facts.itemScript = npc.script;
      if (npc.seated) facts.itemSeat = model.byId.get(npc.seated)?.label || npc.seated;
      if (npc.error) facts.itemError = short(npc.error, 80);
    }
    if (e.kind === "issue") {
      if (e.body) facts.itemBody = e.body;
      const pulls = e.related.filter(link => link.relation === "closedBy");
      if (pulls.length) facts.itemRelatedPRs = pulls.map(link => link.ref).join(", ");
      if (e.labels.length) facts.itemLabels = e.labels.filter(Boolean).join(", ");
      if (e.assignee) facts.itemAssignee = who(e.assignee);
      const seated = world.npcs.filter(n => n.seated === e.id);
      if (seated.length) facts.itemAgent = seated.map(n => n.person.label).join(", ");
    }
    if (e.kind === "pull") {
      if (e.branch) facts.itemBranch = e.branch;
      if (e.checks) facts.itemChecks = e.checks;
      if (e.review) facts.itemReview = e.review;
      if (e.health != null) facts.itemHealth = `${e.health}/100`;
      const feature = relatedItem(e, "feature"), blocker = relatedItem(e, "blockingPR");
      if (feature) facts.itemFeature = `${feature.label}${e.stack.floor >= 0 ? `, floor ${e.stack.floor + 1}` : ", broke out"}`;
      if (blocker) facts.itemBlockingPR = pickText(blocker);
      if (e.stack?.conflict) facts.itemConflict = e.sourceMerge?.problem || "merge the constructions below first";
      else if (e.stack?.blocked) facts.itemBlocked = e.sourceMerge?.problem || "awaiting a developer's approval";
      else if (e.stack?.ready) facts.itemReady = "approved, can merge";
      facts.itemSize = `${e.size.toLocaleString()} lines`;
      if (e.author) facts.itemAuthor = who(e.author);
      const issue = relatedItem(e, "closes");
      if (issue) facts.itemCloses = issue.label;
    }
    if (e.kind === "feature") {
      const st = e.stack;
      if (e.body) facts.itemBody = e.body;
      facts.itemFloors = `${st.merged} occupied, ${st.open} open, ${st.draft} draft${st.closed ? `, ${st.closed} broke out` : ""}`;
      if (st.blocked) facts.itemBlocked = `${st.blocked} PR${st.blocked === 1 ? "" : "s"} awaiting approval or earlier merges`;
      if (st.health != null) facts.itemHealth = `${st.health}/100`;
    }
    if (e.lab) facts.itemFacility = e.sessionPrompt ? "Simulated Copilot R&D" : "Copilot cloud R&D";
    else if (e.kind === "agent") {
      if (e.dispatchRole) facts.itemFacility = e.dispatchRole === "orchestrator" ? "Orchestrator" : "Worker";
      facts.itemEngine = ENGINE_NAMES[e.engine];
      facts.itemTrigger = TRIGGERS[e.workflow.on][0];
      if (e.workflow.tools.length) facts.itemTools = e.workflow.tools.map(t => TOOLS[t][0]).join(", ");
      const kept = e.workflow.tools.filter(t => MEMORY_TOOLS.includes(t));
      if (kept.length) facts.itemMemory = `${e.memory} of ${MAX_MEMORY} entries in ${kept.map(t => TOOLS[t][0].toLowerCase()).join(" and ")}`;
      const outputs = e.workflow.outputs.map(o => OUTPUTS[o][0]);
      if (e.dispatchRole === "orchestrator") outputs.push("Dispatch workflow");
      facts.itemOutputs = outputs.join(", ") || "none";
      if (e.threat) facts.itemThreat = "Safe outputs flagged and quarantined; none were applied";
    }
    if (e.kind === "memory") {
      facts.itemBranch = e.branch;
      facts.itemFiles = e.files.length;
      facts.itemWriters = e.agents.map(id => model.byId.get(id)?.label || id).join(", ") || "no workflow in this city";
    }
    if (e.kind === "queue") facts.itemWaiting = e.count;
    if (e.kind === "dependency") {
      if (e.upstream) facts.itemUpstream = e.upstream;
      if (e.ecosystem) facts.itemEcosystem = e.ecosystem;
      if (e.version) facts.itemVersion = e.version;
      if (e.latest && e.latest !== e.version) facts.itemLatest = e.latest;
      if (e.severity) facts.itemSeverity = e.severity;
    }
    if (e.kind === "scan") {
      if (e.tool) facts.itemTool = e.tool;
      if (e.rule) facts.itemRule = e.rule;
      if (e.severity) facts.itemSeverity = e.severity;
      if (e.path) facts.itemLocation = `${e.path}${e.line ? `:${e.line}` : ""}`;
      if (e.message) facts.itemMessage = e.message;
    }
    if (e.kind === "advisory") {
      if (e.ghsa) facts.itemGhsa = e.ghsa;
      facts.itemCve = e.cve ? `${e.cve} (${e.cveState})` : e.cveState === "requested" ? "Requested, GitHub reviews within 72 hours" : "None";
      if (e.severity) facts.itemSeverity = e.severity;
      if (e.ecosystem) facts.itemEcosystem = e.ecosystem;
      if (e.package) facts.itemPackage = e.package;
      if (e.reporter) facts.itemReporter = `@${e.reporter}`;
      if (e.description) facts.itemMessage = e.description;
    }
    // A live run's jobs are GitHub's, not the simulation's, so it shows only its real workflow's triggers.
    if (e.kind === "run" && e.workflow) {
      if (!live) facts.itemJobs = e.workflow.jobs.map(j => j.id).join(", ");
      facts.itemOn = e.workflow.on.join(", ");
    }
    if ((e.kind === "run" || e.kind === "agent") && e.for) facts.itemFor = model.byId.get(e.for).label;
    const inflows = model.flows.filter(f => f.to === e.id).length, outflows = model.flows.filter(f => f.from === e.id).length;
    if (inflows + outflows) facts.itemFlows = `${inflows} in / ${outflows} out`;
    if (e.dispatchRole) {
      const links = model.flows.filter(f => f.label === "dispatch-workflow");
      const destinations = links.filter(f => f.from === e.id).map(f => model.byId.get(f.to).label);
      const sources = links.filter(f => f.to === e.id).map(f => model.byId.get(f.from).label);
      if (destinations.length || sources.length) facts.itemFlows = [destinations.length && `Dispatches: ${destinations.join(", ")}`,
        sources.length && `Dispatched by: ${sources.join(", ")}`].filter(Boolean).join("; ");
    }
    return facts;
  }
  const fieldList = fields => h("dl", {}, ...fields.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]));
  function fileList(e) {
    if (!e.files.length) return h("p", { class: "ccity-memory-empty" }, e.kind === "memory"
      ? "No files yet: a successful run of a workflow using this branch commits one." : "No files in this revision.");
    const entry = e.kind === "pull" && (e.files.find(f => f.path === "main.rb") ?? e.files.find(f => f.path === "main.tb"));
    const first = entry || e.files[0];
    return h("div", { class: "ccity-memory-files", role: "list", "aria-label": `Files on ${e.branch || e.ref || e.id}` },
      ...e.files.map(f => h("details", { role: "listitem", open: f === first },
        h("summary", {}, octicon("file-code", "currentColor"), f.path),
        h("pre", { tabIndex: 0 }, f.content ? fileContents(h, f.path, f.content) : "(empty)"))));
  }
  // GitHub's Settings > Secrets and variables > Actions page: one tab per store, listing names. Secret values are
  // write-only on GitHub, so only variables show a value.
  let bankTabsId = 0;
  function bankTabs(e) {
    const prefix = `ccity-bank-${++bankTabsId}`;
    const tabs = h("div", { class: "ccity-wf-tabs", role: "tablist", "aria-label": "Secrets and variables" }), panels = [];
    const updated = x => x.updatedAt ? h("span", { class: "ccity-bank-updated" }, `Updated ${x.updatedAt.slice(0, 10)}`) : null;
    const tab = (id, icon, label, items, empty, row) => {
      tabs.append(h("button", { type: "button", id: `${prefix}-${id}`, role: "tab", "data-control": `bank.${id}` },
        octicon(icon, "currentColor"), label, h("span", { class: "ccity-bank-count" }, String(items.length))));
      panels.push(h("div", { id: `${prefix}-${id}-panel`, role: "tabpanel", tabIndex: 0, class: "ccity-bank-panel" },
        items.length ? h("ul", { class: "ccity-bank-list", "aria-label": label }, ...items.map(row)) : h("p", { class: "ccity-memory-empty" }, empty)));
    };
    tab("secrets", "lock", "Secrets", e.secrets, "This repository has no secrets.",
      x => h("li", {}, h("code", {}, x.name), h("span", { class: "ccity-bank-value", "aria-label": "Value hidden" }, "\u2022\u2022\u2022\u2022\u2022\u2022"), updated(x)));
    tab("variables", "code", "Variables", e.variables, "This repository has no variables.",
      x => h("li", {}, h("code", {}, x.name), h("code", { class: "ccity-bank-value" }, x.value || "(empty)"), updated(x)));
    bindTabs(tabs, panels)(0);
    return h("section", { class: "ccity-bank" }, tabs, ...panels,
      h("p", { class: "ccity-bank-note" }, "Secret values are encrypted and never shown. Workflows read them as ",
        h("code", {}, "${{ secrets.NAME }}"), " and variables as ", h("code", {}, "${{ vars.NAME }}"), "."));
  }
  function itemRef(e) {
    if (e.kind === "soc2") return "";
    if (e.kind === "hall") return e.label;
    if (e.kind === "bank") return "Settings";
    if (e.kind === "memory") return e.branch;
    if (e.kind === "playbook" && e.playbookId) return e.playbookId;
    if (e.ref) return e.ref;
    // A workflow may have its latest run's URL but no run number in the feed.
    const parsed = e.url && parseRef(e.url);
    if (parsed?.kinds?.includes(e.kind) && Number.isSafeInteger(parsed.number) && parsed.number > 0) {
      return refOf({ kind: e.kind, number: parsed.number, repo: parsed.repo }, model.repo.toLowerCase());
    }
    return e.id;
  }
  function itemTitle(id, inspector = false) {
    const heading = h("h2", id ? { id } : {}), status = h("span", { role: "status" });
    const metrics = h("div", { class: "ccity-economy" });
    let previous;
    function render(e, label = e.label) {
      metrics.replaceChildren(...economyMetrics(e));
      const gh = e && itemLink(e), ref = gh?.site ? gh.text : e?.kind === "playbook" ? e.playbookId : e && itemRef(e);
      // Preserve keyboard focus when the model refreshes under an open editor.
      if (previous && previous.label === label && previous.ref === ref && previous.url === gh?.url) return;
      status.textContent = "";
      previous = { label, ref, url: gh?.url };
      if (!e || e.kind === "portal") { heading.removeAttribute("aria-label"); heading.textContent = label; return; }
      const kindName = e.sessionPrompt ? "Simulated Copilot session" : e.lab ? "Copilot cloud task" : KIND_NAMES[e.kind];
      const purpose = inspector ? `${kindName} details: ` : e.kind === "issue" || e.kind === "playbook" ? `Edit ${e.kind}: ` : "";
      const copyButton = () => {
        const action = gh ? (gh.fictional || gh.site ? "Copy link" : "Copy GitHub link") : "Copy item ID";
        const copy = h("button", { type: "button", "data-control": "item.copy", title: action, "aria-label": action }, octicon("copy", "currentColor"));
        copy.addEventListener("click", () => {
          const done = ok => { if (copy.isConnected) status.textContent = ok ? "Copied!" : "Could not copy"; };
          if (win.navigator.clipboard?.writeText) win.navigator.clipboard.writeText(gh ? gh.url : ref).then(() => done(true), () => done(false));
          else done(false);
        });
        return copy;
      };
      if (e.kind === "person" && label !== e.label) {
        heading.setAttribute("aria-label", `${purpose}${label}`);
        heading.replaceChildren(label, copyButton());
        return;
      }
      heading.setAttribute("aria-label", `${purpose}${label}${!ref || label === ref ? "" : ` ${ref}`}`);
      if (!ref) { heading.textContent = label; return; }
      const link = gh ? h("a", { href: gh.url, target: "_blank", rel: "noopener noreferrer", title: gh.fictional || gh.site ? `Open ${gh.title}` : `Open ${gh.title} on GitHub`, "--_cc-item-link": hex((theme || readTheme()).info) }, ref) : h("span", {}, ref);
      const copy = copyButton();
      heading.replaceChildren(label === ref ? "" : `${label} `, h("span", { class: gh?.site ? "ccity-item-ref ccity-site" : "ccity-item-ref" }, link, copy));
    }
    return { heading, status, metrics, render };
  }
  function tableHeader(id, controls, ...meta) {
    const { heading, status, metrics, render } = itemTitle(id);
    const el = h("div", { class: "ccity-wf-head" }, h("div", {}, heading, meta, metrics), h("div", { class: "ccity-wf-head-end" }, status, controls));
    return { el, id, render };
  }
  function relatedItem(pull, relation) {
    if (pull?.kind !== "pull") return null;
    const id = relation === "closes" ? pull.closes : pull.stack?.[relation];
    const target = id && model.byId.get(id);
    return target?.kind === { closes: "issue", feature: "feature", blockingPR: "pull" }[relation] ? target : null;
  }
  function inspectPull(ref, relatedIssue = false) {
    const pull = resolveRef(model, ref);
    if (pull?.kind !== "pull") return null;
    const target = relatedIssue ? relatedItem(pull, "closes") : pull;
    if (!target) return null;
    closePick(false);
    showDetails(target, relatedIssue ? { id: pull.id, edge: "closes" } : null);
    return { inspected, navigationStep };
  }
  let inspectedPull = null;
  let definitions = [];
  const inspectorActions = h("div", { class: "ccity-context-actions" });
  const matches = (test, context) => !test || evaluate({ ...test, predicate: true }, context);
  function promptSelection(item = model.byId.get(selected)) {
    const facts = item && itemFacts(item);
    const actions = facts && (chat || simChat) ? definitions.filter(action =>
      action.command === "session.create" && matches(action.when, facts) && matches(action.enablement, facts)) : [];
    return { item, actions, facts };
  }
  function uiResolution(item, action) {
    const { actions, facts } = promptSelection(item);
    const keys = actions.map(a => `${a.extension}:${a.id}`);
    const intent = actions[keys.indexOf(action)];
    if (action !== undefined && !intent) return null;
    const [winner = null, ...overridden] = hud.promptMatches(item, intent);
    return { item: item.id, actions: keys, action: action ?? null, winner, overridden,
      tooltipFields: tooltipAdditions(facts, tooltipWidgets).map(({ extension, id }) => ({ extension, id })) };
  }
  function actionButtons(place, item, beforeRun = () => {}, query = "") {
    if (!item || !definitions.some(action => action.placements.includes(place))) return [];
    const facts = itemFacts(item);
    return definitions.flatMap(action => {
      if (!action.placements.includes(place) || !matches(action.when, facts)) return [];
      const session = action.command === "session.create";
      const relation = action.command.slice("inspect.".length);
      const target = session ? null : relatedItem(item, relation);
      const available = session ? !!(chat || simChat) : !!target;
      const enabled = available && matches(action.enablement, facts);
      const label = session ? `Draft session: ${action.title}` : action.title;
      const duplicate = definitions.some(other => other !== action && other.title === action.title && other.placements.includes(place));
      const button = h("button", {
        type: "button", class: "ccity-context-action", disabled: !enabled,
        "data-action": `${action.extension}:${action.id}`, "data-id": item.id,
        title: `${action.extension} · ${action.command}${enabled ? "" : " (unavailable)"}`,
      }, duplicate ? `${label} (${action.extension}:${action.id})` : label);
      if (query && !button.textContent.toLowerCase().includes(query) &&
          !action.aliases?.some(alias => alias.toLowerCase().includes(query))) return [];
      button.onclick = () => {
        const current = model.byId.get(item.id);
        if (!enabled || !button.isConnected || !button.closest("dialog[open], .ccity-pick:not([hidden])") ||
            !definitions.includes(action) || current?.kind !== item.kind ||
            (place === "clover" && selected !== item.id)) return;
        const now = itemFacts(current);
        if (!matches(action.when, now) || !matches(action.enablement, now)) return;
        if (session) {
          beforeRun();
          editWithAgent(current, details.open ? details.querySelector("[role=status]") : info,
            { title: action.title, extension: action.extension, id: action.id });
        } else {
          const destination = relatedItem(current, relation);
          if (!destination || destination.id !== target.id) return;
          beforeRun();
          showDetails(destination, { id: current.id, previous: place === "inspector" ? inspectedPull?.previous : null, relation, button });
        }
      };
      return [button];
    });
  }
  function replaceActions(next) {
    definitions = next;
    if (details.open) refreshDetails?.();
    if (pickKey) renderPick();
    browser.refresh();
  }
  const sampleTile = q => tileSample({ doc, model, plan, tileFor: localTiles.tileFor, openStyle: localTiles.lotStyles.get("open"),
    T: theme ?? readTheme(), basis: basis(), traffic: airportTraffic(world) }, q);
  const printTile = ({ kind, state }) => tileModel({ tileFor: localTiles.tileFor, theme: theme ?? readTheme() }, sampleEntity(kind, state));
  const explorer = tileExplorer(h, host, () => localTiles.kinds, sampleTile, printTile, navigate);
  const browser = actionBrowser(h, host, () => model.byId.get(selected),
    (item, close, query) => actionButtons("clover", item, close, query), () => hud.ui.savedSearches,
    key => openPick(key, host.querySelector(".clover-toggle") ?? canvas), navigate, explorer.open);
  on(detailFields, "click", event => {
    const button = event.target.closest("button.ccity-relation");
    if (!button || !details.open) return;
    const relation = button.dataset.relation;
    const target = relatedItem(model.byId.get(inspectedPull?.id), relation);
    if (target) showDetails(target, { ...inspectedPull, relation, button });
  });
  // The next two days of seeded weather, merging consecutive periods: "Clear 5 h → Storm 6 h → Rain 12 h".
  function forecastText(periods = 8) {
    const now = world.time, spans = [];
    for (const { start, end, weather } of world.forecast?.(periods) ?? []) {
      const hours = (end - Math.max(start, now)) * 24 / DAY;
      if (hours <= 0) continue;
      if (spans.at(-1)?.weather === weather) spans.at(-1).hours += hours;
      else spans.push({ weather, hours });
    }
    return spans.map(({ weather, hours }) => message("airport.forecastSpan")
      .replace("{weather}", message(`weather.${weather}`)).replace("{hours}", numbers.format(Math.round(hours)))).join(" → ") || "—";
  }
  // The tech lead's production decisions: hold ordinary deploys at the airport, or page a developer onto on-call.
  function productionButtons(item, status) {
    const p = world.production;
    if (!p) return [];
    const resource = p.otel?.resources.find(r => r.entity === item.id || r.service === item.id);
    const release = p.otel && item.kind === "pull" && p.history.findLast(r => r.pulls?.includes(item.id));
    const airport = item.kind === "deployment" && item.id === airportId();
    const signals = ((airport || resource || release) && p.otel || airport && localActions() && world.observe) ?
      [h("button", { type: "button", class: "ccity-context-action", "data-control": "airport.observe", onclick() {
        if (!world.production?.otel && !signalContext.installing) {
          if (!localActions()) return;
          try {
            if (!world.observe({ action: "install" })) {
              status.textContent = "Production is busy. Try again after the next step.";
              return;
            }
          } catch (error) { status.textContent = error.message; return; }
          signalContext.installing = true;
          sync();
        }
        details.close();
        if (resource && !airport) signalContext.focusService = resource.service;
        if (release) signalContext.focusVersion = release.version;
        dashboardView.show(OBSERVABILITY);
      } }, p.otel ? "Open Observability Center" : "Build Observability Center")] : [];
    if (!localActions() || typeof world.freezeDeploys !== "function") return signals;
    if (item.kind === "deployment" && item.id === airportId()) {
      const buttons = [h("button", { type: "button", "data-control": "airport.hold", class: "ccity-context-action", onclick() {
        const now = world.production;
        if (!now || !localActions()) return;
        world.freezeDeploys(!now.held);
        sync();
        refreshDetails?.();
      } }, octicon(p.held ? "rocket" : "lock", "currentColor"), message(p.held ? "airport.release" : "airport.hold"))];
      buttons.push(h("button", { type: "button", class: "ccity-context-action", "data-control": "airport.canary",
        onclick: () => { if (localActions()) openCanary(h, host, p.config.order?.length ? p.config.order :
          p.engineers.map(e => e.id)); } }, message("airport.canary")));
      if (p.config?.rollout) {
        const stage = p.stage;
        const choices = stage ? p.config.rollout.gate === "manual" ? ["advance", "observe", "abort"] : ["abort"] :
          p.incident && p.version.previous && p.config.rollback && p.config.rollout.compatible ? ["rollback"] : [];
        for (const choice of choices) buttons.push(h("button", { type: "button", class: "ccity-context-action",
          disabled: !!p.pending.emergency || choice === "advance" && (!stage.ready || !!p.freeze || p.held),
          onclick() {
            if (localActions()) world.decideRollout(choice === "observe" ? "hold" : choice,
              stage?.job.candidate.id ?? p.version.id, stage?.index, p.owner);
          } }, message(`airport.${choice}`)));
      }
      return [...signals, ...buttons];
    }
    if (item.kind === "person" && p.owner !== item.id && p.engineers.some(e => e.id === item.id)) {
      return [h("button", { type: "button", "data-control": "airport.page", class: "ccity-context-action", onclick() {
        if (!world.production || !localActions()) return;
        world.setOnCall(item.id);
        sync();
        refreshDetails?.();
      } }, octicon("bell", "currentColor"), message("airport.page"))];
    }
    return signals;
  }
  function airportHealth(p) {
    if (p.otel || !p.config?.rollout) return p.health ?? "unknown";
    const seen = p.observation?.seen;
    return !seen?.requests ? "—" : !seen.failed ? "healthy" : seen.failed === seen.requests ? "unavailable" : "degraded";
  }
  function productionDetails(item) {
    const p = world.production;
    if (!p || item.kind !== "person" && item.id !== airportId()) return [];
    const airport = item.kind === "deployment", engineer = p.engineers.find(row => row.id === (airport ? p.owner : item.id));
    if (!airport && !engineer) return [];
    const rows = [], add = (key, value) => rows.push([message(`airport.${key}`), value]);
    const percent = n => n == null ? "—" : `${numbers.format(Math.round(n * 100))}%`;
    const hours = n => `${numbers.format(n)} h`;
    if (airport) {
      const seen = p.observation?.seen;
      add("health", `${airportHealth(p)} · ${p.config?.rollout && !p.otel ? seen?.version ?? "—" : p.version.id}`);
      if (p.stage) {
        add("candidate", `${p.stage.job.candidate.id} · ${percent(p.stage.fraction)} · ${p.stage.reason}`);
        if (!p.otel) add("observed", `${p.stage.failed} / ${p.stage.requests}`);
      }
      add("weather", message("airport.stress").replace("{weather}", message(`weather.${p.weather}`)).replace("{stress}", percent(p.stress)));
      if (p.otel) {
        const { offline, stale, queued, dropped } = p.otel.collector;
        rows.push(["Observability Center", `${offline ? "Offline" : stale ? "Stale" : "Collecting"} · ${queued} queued · ${dropped} dropped`]);
      } else if (p.config?.rollout) {
        add("traffic", seen ? `${numbers.format((seen.requests - seen.failed) / 900)}/s · ${hours(seen.at)}` : "—");
        for (const row of seen?.rows ?? [])
          rows.push([`${row.version} · ${row.cohort}`, `${row.failed} / ${row.requests} · ${numbers.format(row.latency)} ms`]);
      } else {
        add("traffic", p.telemetry?.throughput == null ? "—" : `${numbers.format(p.telemetry.throughput)}/s`);
        add("backlog", p.telemetry?.backlog == null ? "—" : numbers.format(p.telemetry.backlog));
      }
      add("budget", p.budget == null ? "—" : percent(p.budget));
      add("incident", p.incident ? `#${p.incident.id} · ${p.incident.severity} · ${p.incident.stage}` : "—");
      add("freeze", p.freeze ? p.freeze.reasons.join(", ") : "—");
      add("pending", `${p.pending.ordinary} · ${p.pending.emergency} ${message("airport.emergency")}`);
      add("forecast", forecastText());
    }
    const owner = world.model.byId.get(p.owner)?.label;
    add("owner", `${owner && owner !== p.owner ? `${owner} (${p.owner})` : p.owner} · ${hours(p.remainingHours)}`);
    if (engineer) {
      add("activity", engineer.activity);
      if (engineer.interrupted) add("interrupted", engineer.interrupted);
      add("fatigue", percent(engineer.fatigue));
      add("rest", hours(engineer.restHours));
      add("pages", numbers.format(engineer.nightPages));
      add("efficiency", percent(engineer.efficiency));
    }
    return rows;
  }
  let simulator, gameEditor;
  const gameDrafts = new Map();
  function simulatorTarget(e) {
    if (observed) return null;
    if ((e?.kind === "hall" || e?.kind === "pull") && model.branch.townbyte) return e;
    if (e?.kind === "deployment" && isPages(e.environment) && e.files && e.sourceRevision) return e;
    return null;
  }
  // The Pages site an Actions run published, or the repository's Pages site when the run deploys Pages.
  function pagesDeployment(run) {
    const sites = model.entities.filter(item => item.kind === "deployment" && isPages(item.environment));
    return sites.find(item => item.run === run.id) ?? (deploysPages(run.workflow) && sites[0] || null);
  }
  // A run that published a Pages site opens its details, where its build and deployment are, instead of its editor.
  const publishedPages = e => e?.kind === "run" && !observed && model.entities.some(item => item.kind === "deployment" &&
    isPages(item.environment) && item.run === e.id && item.files && item.sourceRevision);
  // A maintainer's repository security advisory transitions. Draft advisories are private, so a shared (room or
  // multiplayer) or live city never offers them.
  /** @type {[string, string, string, (a: any) => boolean][]} */
  const ADVISORY_STEPS = [
    ["accept", "Accept and open as draft", "shield-lock", a => a.state === "triage"],
    ["publish", "Publish advisory", "megaphone", a => a.state === "draft"],
    ["requestCve", "Request CVE", "shield", a => (a.state === "draft" || a.state === "published") && !a.cve && !a.cveState],
    ["close", "Close advisory", "shield-x", a => a.state === "triage" || a.state === "draft"],
    ["reopen", "Reopen advisory", "shield", a => a.state === "closed"],
  ];
  const canAdvise = () => localActions() && typeof world.advisory === "function";
  const review = localActions() && typeof world.approve === "function" ? pullReview(h, octicon, tooltip.id, (id, action, body) => {
    if (!localActions() || inspected !== id || world.model.byId.get(id)?.kind !== "pull") return false;
    const ok = action === "comment" ? world.comment(id, body, "You") :
      action === "approve" ? world.approve(id, "You", body) : world.requestChanges(id, "You", body);
    sync();
    if (ok) {
      const spoken = () => {
        const pull = model.byId.get(id);
        announceText(`${{ comment: "Commented on", approve: "Approved", requestChanges: "Requested changes on" }[action]} ${pull?.ref || pull?.label || id}.`);
      };
      // A full-screen pull request returns to the town so the player can watch what happens next.
      if (details.open && phoneLayout(details)) queueMicrotask(() => {
        details.close();
        canvas.focus({ preventScroll: true });
        spoken();
      });
      else spoken();
    }
    return ok;
  }, options.merge !== false && typeof world.merge === "function" ? (id, queue) => {
    if (!localActions() || inspected !== id || world.model.byId.get(id)?.kind !== "pull") return false;
    if (queue) {
      const ok = queue.queued ? world.removeFromMergeQueue(id, queue.H) : world.addToMergeQueue(id, queue.H);
      if (ok) refreshDetails?.();
      return ok;
    }
    const ok = world.merge(id, "You");
    sync();
    const pull = model.byId.get(id), issue = relatedItem(pull, "closes");
    if (ok) announceText(`Merged ${pull.ref || pull.label}${issue?.state === "closed" ? ` and closed ${issue.ref || issue.label}` : ""}.`);
    return ok;
  } : null, world.queueStatus, options.merge !== false && typeof world.closePull === "function" ? id => {
    if (!localActions() || inspected !== id || world.model.byId.get(id)?.kind !== "pull") return false;
    const ok = world.closePull(id, "You");
    sync();
    const pull = model.byId.get(id);
    if (ok) announceText(`Closed ${pull?.ref || pull?.label || id}.`);
    return ok;
  } : null) : null;
  function advisoryButtons(item, status) {
    if (item.kind !== "advisory" || !canAdvise()) return [];
    return ADVISORY_STEPS.filter(([, , , when]) => when(item)).map(([action, label, icon]) => {
      const button = h("button", { type: "button", class: "ccity-context-action", "data-advisory": action }, octicon(icon, "currentColor"), label);
      button.onclick = () => {
        const current = model.byId.get(item.id);
        if (current?.kind !== "advisory" || !canAdvise()) return;
        try {
          status.textContent = world.advisory(item.id, action, "You") ? `${label}: ${current.ghsa || current.label}` : `${label} is not available`;
        } catch (err) { status.textContent = err.message; }
      };
      return button;
    });
  }
  let detailsReturn = null, detailsOpener = null;
  function captureDetailsOpener() {
    const opener = doc.activeElement;
    if (!opener?.dataset?.id) return null;
    if (!pickMenu.hidden && pickItems.contains(opener)) {
      return { picker: pickKey, anchor: pickAnchor, id: opener.dataset.id, action: opener.dataset.action };
    }
    if (list.contains(opener)) return { list: true, id: opener.dataset.id };
    return null;
  }
  function findDetailsOpener(opener) {
    if (opener?.picker && !pickMenu.hidden && pickKey === opener.picker && pickAnchor === opener.anchor) {
      return [...pickItems.querySelectorAll("button")].find(b => b.dataset.id === opener.id && b.dataset.action === opener.action && !b.disabled && b.checkVisibility?.() !== false) ?? null;
    }
    if (opener?.list) {
      return [...list.querySelectorAll("button")].find(b => b.dataset.id === opener.id && !b.disabled && b.checkVisibility?.() !== false) ?? null;
    }
    return null;
  }
  const detailsBack = backBar(h, octicon, () => {
    if (detailsReturn?.isConnected && !detailsReturn.hidden) detailsReturn.click();
    else slideClose(details, () => details.close());
  });
  const phone = win.matchMedia?.(PHONE);
  function placeInspectorCamera() {
    const button = details.querySelector('[data-control="inspector.camera"]');
    if (!button) return;
    if (phone?.matches) detailsBack.el.append(button);
    else details.querySelector('[data-control="inspector.close"]').before(button);
  }
  if (phone) on(phone, "change", placeInspectorCamera);
  function showDetails(e, origin = null) {
    cameraActivity();
    hideTooltip();
    if (e.kind === "observatory") {
      if (details.open) details.close();
      inspectFeed({ signal: "Collector" });
      return null;
    }
    gameEditor?.close();
    simulator?.destroy();
    const target = simulatorTarget(e);
    simulator = target ? createSimulator(h, octicon, { world, id: target.id, active: () => active, sync, onReady: options.onSimulatorReady }) : null;
    const promptByte = e.kind === "deployment" && (() => {
      const environment = h("strong"), status = h("strong");
      const panel = h("section", { class: "ccity-promptbyte", "aria-label": "PromptByte deployment screen" },
        h("div", { class: "ccity-promptbyte-bezel" },
          h("div", { class: "ccity-promptbyte-brand" }, "PROMPTBYTE", h("span", {}, "DEPLOYMENT")),
          h("div", { class: "ccity-promptbyte-screen" },
            h("div", {}, h("span", { "aria-hidden": "true" }, "> "), "environment ", environment),
            h("div", {}, h("span", { "aria-hidden": "true" }, "> "), "status ", status))));
      return {
        panel,
        render(item) {
          environment.textContent = item.environment || "—";
          status.textContent = String(item.state || "unknown").replaceAll("_", " ");
          panel.dataset.state = item.state || "unknown";
          panel.setAttribute("aria-label", `PromptByte deployment screen: ${item.environment || "unknown"} environment, ${status.textContent}`);
        },
      };
    })();
    inspectedPull = e.kind === "pull" ? { id: e.id, previous: origin } : null;
    const title = itemTitle(`${tooltip.id}-title`, true);
    const close = h("button", { type: "button", "data-control": "inspector.close", title: "Close", "aria-label": "Close" }, octicon("x", "currentColor"));
    close.addEventListener("click", () => details.close());
    const attach = !zen && !playingScene && cameraPosition(e) ? h("button", {
      type: "button", "data-control": "inspector.camera", onclick() {
        details.close();
        toggleCamera(e.id);
        canvas.focus({ preventScroll: true });
      },
    }, octicon("camera", "currentColor")) : null;
    updateCameraButton(attach, e.id);
    const work = e.kind === "pull" || e.kind === "issue";
    const viewPages = e.kind === "deployment" && isPages(e.environment) && options.onViewPages && h("button", {
      type: "button", "data-control": "pages.view", class: "ccity-context-action", onclick() {
        details.close();
        options.onViewPages();
      },
    }, octicon("browser", "currentColor"), "View site");
    const retry = e.kind === "run" && deploysPages(e.workflow) && !actionsTable && localActions() && h("button", {
      type: "button", "data-control": "run.dispatch", class: "ccity-context-action", onclick() {
        if (!localActions() || !world.dispatchRun(e.id)) { title.status.textContent = "The workflow cannot run right now."; return; }
        sync();
      },
    }, octicon("play", "currentColor"), "Run workflow");
    details.classList.toggle("ccity-work", work);
    const summary = work && workDetails(h, octicon, author => [
      AVATAR_FILES[author] ? face(author) : octicon("agent", "currentColor"), who(author),
    ], live?.description && e.number ? () => live.description(e.id) : null);
    const bar = h("div", { class: "ccity-details-bar" }, work || e.kind === "portal" ? null : e.kind === "hall" ? hallName() : e.lab ? "Agent session" : e.neighborhood ?? KIND_NAMES[e.kind], title.status, attach, close);
    const related = h("section", { class: "ccity-work-card ccity-related", "aria-label": "Related work" });
    const back = origin && h("button", { type: "button", "data-control": "inspector.back", class: "ccity-relation" },
      origin.soc2 ? "Back to SOC 2" : model.byId.get(origin.id)?.kind === "issue" ? "Back to issue" : "Back to PR");
    detailsReturn = back;
    const dismiss = () => phoneLayout(details) ? detailsBack.button : close;
    const source = () => {
      const pull = model.byId.get(origin.id);
      if (origin.soc2) return pull?.kind === "soc2" ? pull : null;
      if (origin.edge) return pull?.related?.some(link => link.id === e.id && link.relation === origin.edge) ? pull : null;
      return relatedItem(pull, origin.relation)?.id === e.id ? pull : null;
    };
    function renderRelated(item) {
      related.hidden = !item.related.length && !item.reviewers?.length;
      if (related.hidden) { related.replaceChildren(); return; }
      const rows = [];
      if (item.reviewers?.length) rows.push(h("li", {}, h("strong", {}, "Review requested"),
        item.reviewers.map(r => r === "team" ? "Team" : who(r)).join(", ")));
      for (const { relation, id, ref, url } of item.related) {
        const target = model.byId.get(id);
        let control;
        if (target) {
          const label = `${target.kind === "pull" ? "PR" : "Issue"} ${ref} · ${target.label} (${target.state})`;
          control = h("button", { type: "button", class: "ccity-relation", "data-edge": relation, "data-id": id }, label);
          control.onclick = () => {
            if (details.open && control.isConnected) showDetails(target, { id: item.id, previous: origin, edge: relation });
          };
        } else {
          control = links && url ? h("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, `${ref} on GitHub`) : h("span", {}, ref);
        }
        rows.push(h("li", {}, h("strong", {}, relationLabels[relation]), control));
      }
      related.replaceChildren(h("header", {}, "Related work"), h("ul", {}, rows));
    }
    const edgeButton = (relation, id) => [...details.querySelectorAll("[data-edge]")].find(b => b.dataset.edge === relation && b.dataset.id === id);
    if (back) {
      bar.insertBefore(back, title.status);
      back.addEventListener("click", () => {
        const pull = source();
        if (!pull || !details.open || !back.isConnected) return;
        if (origin.soc2) select(pull.id, true);
        showDetails(pull, origin.previous);
        if (origin.soc2) {
          [...details.querySelectorAll(".ccity-relation")].find(b => b.dataset.id === e.id)?.focus();
          return;
        }
        if (origin.edge) edgeButton(origin.edge, e.id)?.focus();
        else if (origin.button.dataset.action) {
          const original = [...inspectorActions.children].find(b => b.dataset.action === origin.button.dataset.action);
          (original ?? detailFields.querySelector(`[data-relation="${origin.relation}"]`))?.focus();
        } else if (origin.button.isConnected) origin.button.focus();
      });
    }
    const extension = e.kind === "planetarium" && { summary: h("p"), json: h("pre") };
    const compliance = e.kind === "soc2" && soc2Panel(h, monitor, () => world.model, id => {
      if (!model.byId.has(id)) { title.status.textContent = "Item no longer available."; return; }
      showDetails(select(id, true), { id: e.id, soc2: true });
    }, () => soc2());
    const latestRun = e.kind === "run" && runDetails(h, octicon, { links, openDeployment(site) {
      const item = model.byId.get(site.id);
      if (details.open && item?.kind === "deployment") showDetails(item);
    } });
    const hasPlaybook = board && ["person", "issue", "pull", "meeting"].includes(e.kind);
    const activity = (hasPlaybook || ["deployment", "person", "issue", "pull"].includes(e.kind)) && h("dl", { class: "ccity-pb-activity" });
    const renderRun = latestRun ? () => {
      const item = model.byId.get(e.id);
      if (item?.kind === "run") latestRun.render(item, world.runStatus?.(item.id), pagesDeployment(item));
    } : null;
    refreshWork = !activity ? renderRun : () => {
      const item = e.kind === "meeting" ? e : world.model.byId.get(e.id);
      // Admission and check timeouts can change the command without changing a repository row.
      if (item?.kind === "pull" && localActions() && world.queueStatus?.(item.id)) review?.render(item);
      const rows = item && hasPlaybook ? playbookDetails(world, item) : [];
      if (community && item?.kind === "person") rows.unshift(...careerDetails(community.sample()?.people.get(item.id)));
      if (item) rows.push(...decisionDetails(world, item));
      if (item && (item.kind === "person" || item.kind === "deployment")) rows.push(...productionDetails(item));
      activity.hidden = !rows.length;
      activity.replaceChildren(...rows.map(([label, value]) => h("div", {}, h("dt", {}, label), h("dd", {}, value))));
    };
    const files = (e.kind === "pull" && e.files) || target?.kind === "deployment" ? h("section") : null;
    let icon, hall, previousFiles;
    refreshDetails = () => {
      const item = model.byId.get(e.id);
      if (item?.kind !== e.kind) { details.close(); return; }
      const currentTarget = simulatorTarget(item);
      if ((target?.id ?? null) !== (currentTarget?.id ?? null) ||
          (item.kind === "pull" && !!item.files !== !!files)) { showDetails(item, origin); return; }
      const revision = currentTarget ?? item;
      if (files && previousFiles !== revision.files) {
        if (!previousFiles || previousFiles.length !== revision.files.length ||
            revision.files.some((f, i) => f.path !== previousFiles[i].path || f.content !== previousFiles[i].content)) {
          files.replaceChildren(fileList(revision));
        }
        previousFiles = revision.files;
      }
      title.render(item, item.kind === "hall" ? model.name : item.kind === "person" && who(item.avatar) ? `${who(item.avatar)} (${item.label})` : item.label);
      if (extension) {
        extension.summary.textContent = item.summary;
        extension.json.textContent = JSON.stringify(tileManifest(item), null, 2);
      }
      if (summary) summary.render(item, model.branch.label);
      else {
        icon?.remove();
        icon = pickIcon(item);
        bar.prepend(icon);
      }
      if (promptByte) promptByte.render(item);
      renderRun?.();
      if (compliance) compliance.render();
      const focused = doc.activeElement;
      if (back) back.hidden = !source();
      detailsBack.button.setAttribute("aria-label", back && !back.hidden ? back.textContent : "Close");
      if (work) renderRelated(item);
      review?.render(item.kind === "pull" && localActions() ? item : null);
      hud.inspect(itemFacts(item));
      hall?.refresh();
      refreshWork?.();
      const controls = [];
      if (viewPages && item.state === "success") controls.push(viewPages);
      if (retry && item.state === "failure" && world.runStatus?.(item.id)?.dispatchable) controls.push(retry);
      inspectorActions.replaceChildren(...controls, ...productionButtons(item, title.status), ...advisoryButtons(item, title.status), ...actionButtons("inspector", item));
      if (focused?.dataset.control === "airport.observe")
        (inspectorActions.querySelector('[data-control="airport.observe"]') ?? dismiss()).focus({ preventScroll: true });
      if (focused === retry) (focused.isConnected ? focused : dismiss()).focus({ preventScroll: true });
      if (focused?.dataset.advisory) {
        const next = [...inspectorActions.children].find(b => b.dataset.advisory);
        (next ?? dismiss()).focus({ preventScroll: true });
      }
      if (focused?.dataset.action) {
        const next = [...inspectorActions.children].find(b => b.dataset.action === focused.dataset.action && !b.disabled);
        (next ?? dismiss()).focus({ preventScroll: true });
      }
      if (focused?.dataset.edge) (edgeButton(focused.dataset.edge, focused.dataset.id) ?? dismiss()).focus({ preventScroll: true });
      else if (focused?.classList.contains("ccity-relation") && (focused.hidden || !focused.isConnected)) dismiss().focus();
    };
    const content = simulator || files || (e.kind === "hall" && features.people !== false) ? h("section") : details;
    if (summary) {
      details.replaceChildren(h("div", { class: "ccity-work-head" }, title.heading, bar));
      content.append(summary.meta, title.metrics, ...inspectors(e), summary.card, summary.checks);
    } else details.replaceChildren(bar, title.heading, title.metrics);
    const conversation = e.kind === "person" && discussion?.entry(e);
    if (conversation) content.append(conversation);
    content.append(detailFields, ...(work ? [related] : []), ...(promptByte ? [promptByte.panel] : []), ...(latestRun ? [latestRun.panel] : []), sections);
    if (playerActions && !observed && !readOnly && (simulator || options.editor !== false && (promptByte || e.kind === "hall"))) {
      const draftFor = original => {
        const saved = gameDrafts.get(e.id);
        return saved?.repo === model.name && saved.original === original ? saved.text : null;
      };
      const label = h("span", {}, gameSource(e) != null ? "PromptByte crafting table" :
        draftFor(gameSource(e)) != null ? "Resume TownByte draft" : "Create TownByte game");
      const edit = h("button", { type: "button", class: "ccity-pb-launch", "data-control": "promptbyte.edit",
        onclick() {
          const item = model.byId.get(e.id), original = gameSource(item), repo = model.name;
          const editor = openPromptByte(tableEnv, host, original, draftFor(original), {
            remember(text, changed) {
              if (text === original) gameDrafts.delete(e.id);
              else gameDrafts.set(e.id, { repo, original, text });
              if (original == null) label.textContent = "Resume TownByte draft";
              if (changed) navigate("updatePromptByte", e.id);
            },
            propose: e.kind === "hall" && localActions() && features.pulls !== false && typeof world.proposeTownByte === "function" ?
              text => world.proposeTownByte(original, text) : null,
            onClose(pull) {
              if (gameEditor === editor) gameEditor = null;
              navigate("closePromptByte", e.id);
              if (pull) {
                gameDrafts.delete(e.id);
                label.textContent = original == null ? "Create TownByte game" : "PromptByte crafting table";
                sync();
                select(pull, true);
                showDetails(model.byId.get(pull));
              }
            },
          });
          gameEditor = editor;
          navigate("openPromptByte", e.id);
        } }, octicon("workflow", "currentColor"), label);
      (simulator?.panel ?? content).append(edit);
    }
    if (world.replay && options.resolveReplayItem && (work || e.kind === "release" || e.kind === "feature"))
      content.append(replayDetails(h, details, () => options.resolveReplayItem(e.id)));
    if (e.kind === "memory") details.append(fileList(e));
    if (e.kind === "bank") details.append(bankTabs(e));
    if (compliance) content.append(compliance.panel);
    if (activity) content.append(activity);
    if (e.kind === "hall") content.append(starButton);
    if (e.kind === "hall" && !live && localActions() && features.releases !== false && typeof world.release === "function") content.append(releaseForm());
    if (extension) {
      const games = !readOnly && !observed && cardGames.api.list().filter(game => game.id.startsWith(`${e.id}:`)).map(game => {
        const error = h("span", { role: "alert" });
        const play = h("button", { type: "button", class: "ccity-ext-play", "aria-label": `Play ${game.title}`, "data-game": game.id, async onclick() {
          try { await cardGames.api.start(game.id); details.close(); }
          catch (err) { error.textContent = err.message; }
        } }, octicon("stack", "currentColor"), h("span", {}, game.title), octicon("arrow-right", "currentColor"));
        return h("li", {}, play, error);
      });
      const decks = cards.api.decks().filter(deck => deck.id.startsWith(`${e.id}:`)).map(deck =>
        h("li", {}, h("button", { type: "button", class: "ccity-ext-play", "aria-label": `Draw from ${deck.title} · ${deck.remaining} left`, disabled: !deck.remaining, "data-deck": deck.id, onclick() {
          cards.api.draw(deck.id);
          details.close();
        } }, octicon("stack", "currentColor"), h("span", {}, deck.title), h("small", {}, `${deck.remaining} left`))));
      const scenes = cutScenes.filter(scene => scene.id.startsWith(`${e.id}:`)).map(scene => {
        const inputs = scene.parameters.map(name => h("input", { type: "text", name,
          value: Object.hasOwn(scene.defaults, name) ? scene.defaults[name] : "", placeholder: "Reference or caption text" }));
        const speed = scene.analysis.some(shot => shot.graphics.length) && h("input", {
          type: "number", min: 30, max: 400, value: scene.wpm, step: "any",
        });
        const error = h("span", { role: "alert" });
        const play = h("button", { type: "button", class: "ccity-ext-play", "aria-label": `Play ${scene.title}`, onclick() {
          try {
            playCutScene(scene.id, Object.fromEntries(inputs.map(input => [input.name, input.value.trim()])),
              speed ? { wpm: speed.valueAsNumber } : {});
            details.close();
            stopScene.focus();
          } catch (err) { error.textContent = err.message; }
        } }, octicon("play", "currentColor"), h("span", {}, scene.title), octicon("arrow-right", "currentColor"));
        return h("li", { class: "ccity-ext-scene" }, inputs.map(input => h("label", {}, input.name, " ", input)),
          speed && h("label", {}, "Reading speed (words/min) ", speed), play, error);
      });
      const button = !readOnly && planetariums.edit && h("button", { class: "ccity-session", type: "button",
        onclick() { details.close(); planetariums.edit(e.id); } }, octicon("clover", "currentColor"), "Edit with Clover");
      const group = (label, items) => items.length ? h("section", { class: "ccity-ext-group", "aria-label": label },
        h("h3", {}, label), h("ul", {}, items)) : null;
      details.append(h("div", { class: "ccity-extension" }, extension.summary,
        group("Card games", games || []), group("Decks", decks), group("Cut scenes", scenes),
        h("details", {}, h("summary", {}, "Extension JSON"), extension.json), button));
    }
    if (canEditPlaybooks(e)) {
      if (e.playbookId) details.append(renderPlaybook(h, catalog.entries.get(e.playbookId).manifest));
      const open = h("button", { type: "button", "data-control": "playbooks" }, octicon("book", "currentColor"),
        readOnly ? (e.kind === "person" ? "View playbooks" : "View playbook") :
        e.kind === "person" ? "Edit playbooks" : e.playbookId ? "Edit playbook" : "New playbook");
      open.addEventListener("click", () => editPlaybooks(e.id));
      details.append(open);
    }
    if (minimap?.ecosystem && !minimap.el.hidden && e.kind === "dependency") {
      content.append(h("button", { type: "button", class: "ccity-session", onclick() {
        details.close();
        minimap.tracePackage(e.label);
      } }, `Trace ${e.label} in the ecosystem`));
    }
    if (islands) content.append(...islands.links(e, () => details.close()));
    if (review?.merge && e.kind === "pull" && content === details) content.append(review.merge);
    content.append(inspectorActions, actions);
    if (content !== details) {
      hall = inspectorTabs({ ...tableEnv, prefix: tooltip.id, inspectorLabel: KIND_NAMES[e.kind], editable: !!residentTable && !readOnly, editPlaybooks, sync, pickIcon, who },
        content, e.kind === "hall", features.people !== false, simulator, files);
      details.append(hall.tabs, ...hall.panels);
    }
    // Tabbed inspectors (Simulator, Files) keep the review and merge controls outside the tab panels so every tab shows them.
    if (review && e.kind === "pull") details.append(review.form, ...(content !== details && review.merge ? [review.merge] : []));
    detailsBack.el.replaceChildren(detailsBack.button);
    details.prepend(detailsBack.el);
    placeInspectorCamera();
    refreshDetails();
    if (chat || simChat) hud.command("session.create", e.kind === "hall" || e.kind === "soc2" ? null : {
      run() {
        const item = model.byId.get(e.id);
        if (details.open && item?.kind === e.kind) editWithAgent(item, title.status);
      },
    });
    if (!details.open) {
      detailsOpener = captureDetailsOpener();
      details.showModal();
    }
    inspected = e.id;
    navigate("inspect", inspected);
    (simulator ? hall.tabs.firstChild : phoneLayout(details) ? detailsBack.button : back && !back.hidden ? back : close).focus();
    details.scrollTop = 0;
    return hall;
  }
  function canEditPlaybooks(e) {
    return !!playbookTable && (e?.kind === "playbook" && (!readOnly || !!e.playbookId) || e?.kind === "person" && residentTable.canEdit(e.id));
  }
  function editPlaybooks(ref) {
    if (!catalog) return false;
    if (catalog.dirty) sync();
    if (ref === undefined) ref = canEditPlaybooks(model.byId.get(selected)) ? selected : null;
    const e = resolveRef(model, ref) ?? catalog.tiles.get(ref);
    if (!canEditPlaybooks(e)) return false;
    if (details.open) { details.close(); canvas.focus({ preventScroll: true }); }
    hideTooltip(); closeBuild(false); closePick(false); permit?.close(false);
    return editor.open(e.id);
  }
  on(details, "close", () => {
    if (details.open) return;
    gameEditor?.close();
    details.querySelector(".ccity-replay-details")?.remove();
    details.querySelector(".ccity-arch")?.remove();
    simulator?.destroy();
    simulator = null;
    navigate("closeInspector", inspected);
    inspected = null;
    refreshDetails = null;
    refreshWork = null;
    inspectedPull = null;
    review?.render(null);
    hud.inspect(null);
    hud.command("session.create", null);
    const opener = detailsOpener;
    detailsOpener = null;
    // The opener may have been replaced by a live picker/list re-render, or closed behind the inspector.
    const here = doc.activeElement;
    if (active && (!here || here === doc.body || !here.checkVisibility?.())) {
      (findDetailsOpener(opener) ?? canvas).focus({ preventScroll: true });
    }
  });
  function agentWork(n) {
    if (!n?.lot || n.lot === HALL) return null;
    const focus = n.memory?.focus;
    if (focus) return { action: focus.action, phase: focus.state === "inFlow" ? n.memory.phase ?? "working" : focus.state,
      target: focus.target, cognitiveState: focus.state };
    const phase = n.memory?.phase;
    if (!phase && n.script !== "agent" && !(n.script === "coder" && n.memory.coding)) return null;
    return { action: "code", phase: phase ?? "working", target: n.lot };
  }
  function developerState(id) {
    return DEV_STATE[(board?.currentWork(id) ?? agentWork(world.npc(id)))?.phase];
  }
  function showTooltip(id, point, target = canvas) {
    const e = id && model.byId.get(id);
    if (!e || !target.isConnected) { hideTooltip(); return; }
    if (tooltipTarget !== target) tooltipTarget?.removeAttribute("aria-describedby");
    tooltipTarget = target; tooltipPoint = point; target.setAttribute("aria-describedby", tooltip.id);
    tooltipItem = id;
    const fields = tooltipFields(itemFacts(e), tooltipWidgets);
    if (e.kind === "soc2") fields.push(["Last check", monitor.report.summary]);
    tooltipDevState = e.kind === "person" ? developerState(id) : undefined;
    if (tooltipDevState) fields.push(["Developer state", tooltipDevState.label]);
    if (e.playbookId) fields.push(["Playbook ID", e.playbookId]);
    if (e.kind === "hall" && model.stars != null) fields.push(["Stars", starCount().toLocaleString()]);
    const gh = itemLink(e);
    if (gh?.fictional) fields.push(["GitHub", "fictional"]);
    else if (e.kind !== "hall" && (e.ref || (gh && !gh.site))) fields.push(["GitHub", e.ref || (gh.exact ? "linked" : gh.text)]);
    // The tooltip ignores the pointer, so name the destination and the shortcut.
    const where = gh && (gh.fictional ? "fictional page" : gh.url.replace(/^https?:\/\//i, "").replace(/[?#].*$/, ""));
    const building = e.kind === "pull" ? architectureOf(e).label : e.farm ? "farm" : BUILDINGS[e.kind];
    const kind = e.kind === "hall" ? hallName() : e.kind === "portal" ? "Developer travel" : e.sessionPrompt ? "Simulated Copilot session" : e.lab ? "Copilot cloud \u00B7 R&D facility" : e.neighborhood ?? `${KIND_NAMES[e.kind]} \u00B7 ${building}`;
    const inspect = hud.interactions.ctrlClick === "inspect";
    const hint = inspect ? MOD : alt;
    const openHint = inspect ? (selected === e.id ? "O" : "Select then O") : `${MOD}-click`;
    tooltipContent.replaceChildren(h("p", {}, kind), h("strong", {}, e.kind === "hall" ? model.name : e.kind === "person" ? who(e.avatar) : e.label),
      h("div", { class: "ccity-economy" }, economyMetrics(e)), fieldList(fields),
      h("small", { class: "ccity-tip-gh" }, point.hint ?? `${hint}-click${list.contains(target) ? ` or ${detailsKey}` : ""} for details${gh ? ` \u00B7 ${openHint} \u2197 ${short(where, 48)}` : ""}`));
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
    tooltip.classList.toggle("ccity-tip-float", !!point.above);
    const rect = map.getBoundingClientRect(), sx = map.clientWidth / (rect.width || 1), sy = map.clientHeight / (rect.height || 1);
    const x = (point.x - rect.left) * sx, y = (point.y - rect.top) * sy;
    // Overlays such as the chat log sit at the bottom of the map, so their tooltips open above the target.
    tooltip.style.left = `${clamp(point.above ? x : x + 16, 10, Math.max(10, map.clientWidth - tooltip.offsetWidth - 10))}px`;
    tooltip.style.top = `${clamp(point.above ? y - tooltip.offsetHeight - 8 : y + 16, 10, Math.max(10, map.clientHeight - tooltip.offsetHeight - 10))}px`;
  }
  // Items lead to their deployed site or the closest GitHub page (see linkOf). A synthetic city (host: false)
  // has no GitHub pages, so each item leads to a page that says it is fictional and where a real one would go.
  function itemLink(e) {
    if (!links || !e || e.sessionPrompt || viewerOnly(e)) return null;
    const t = linkOf(model, e);
    if (t && e.kind === "deployment" && t.exact) return { ...t, site: true, hint: shortcutHint("selection.open", `Open ${t.title}`) };
    if (t) return { ...t, site: false, hint: shortcutHint("selection.open", `Open ${t.exact ? e.ref || describe(e) : t.title} on GitHub`) };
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
    return { url: url.href, text: name, title, exact: true, fictional: true, site: false, hint: shortcutHint("selection.open", `Open ${title}`) };
  }
  function linkTarget() {
    const e = selected && model.byId.get(selected);
    if (!links || viewerOnly(e)) return null;
    return itemLink(e) || (model.url ? { url: model.url, text: model.repo, hint: `Open ${model.repo} on GitHub` } : null);
  }
  function refreshLink() {
    const t = linkTarget();
    hud.command("selection.open", { href: t?.url, label: t ? `${t.text} \u2197` : "", title: t?.hint });
    if (!writing) return;
    const e = selected && model.byId.get(selected);
    const why = e?.kind === "run" ? RUN_BLOCKED[world.runStatus?.(e.id)?.reason] : "";
    hud.command("github.merge", e?.kind === "pull" && e.state === "open" && !inRoom() ? {
      label: `Merge ${e.ref}`, title: "Merge the selected pull request on GitHub", disabled: pendingWrite, run: () => liveAction(e, mergeLive),
    } : null);
    hud.command("github.run", (e?.kind === "agent" || e?.kind === "run") && !inRoom() ? {
      label: "Run workflow", title: why || "Run the selected workflow on GitHub", disabled: !!why || pendingWrite, run: () => liveAction(e, dispatchLive),
    } : null);
  }
  function coverOn(id) {
    const e = id && model.byId.get(id), t = e && itemLink(e);
    if (t) cover.href = t.url; else cover.removeAttribute("href");
  }
  function openSelected() { return openItem(model.byId.get(selected)); }
  function openItem(item) {
    const t = itemLink(item);
    if (!t) return false;
    win.open(t.url, "_blank", "noopener,noreferrer");
    return true;
  }
  function modifiedClick(event, item) {
    const modified = event.ctrlKey || event.metaKey;
    if (!modified && !event.altKey) return false;
    if (modified && hud.interactions.ctrlClick === "openLink") {
      if (event.currentTarget !== cover) openItem(item);
      return true;
    }
    event.preventDefault();
    if (item) showDetails(item);
    return true;
  }
  function focusPosition(e) {
    return e.kind === "person" ? (npcAt.get(e.id) || world.npc(e.id)) : lotOf(e.id);
  }
  function clickItem(item) {
    const at = focusPosition(item), spot = clearSpot();
    const p = cityLayers.graphView ? cityLayers.graphView.position(item.id) : at && project(basis(), at.x, 0, at.z);
    // Allow a walking person or sailing boat to move a little between clicks.
    const tolerance = item.kind === "person" || voyages.has(item.id) ? Math.max(4, camera.k * 0.4) : 4;
    const centered = p && Math.hypot(p.x - spot.x, p.y - spot.y) <= tolerance;
    select(item.id);
    hideTooltip();
    if ((centered || item.kind === "portal" || item.kind === "observatory" || item.kind === "soc2" || canEditPlaybooks(item) || simulatorTarget(item) || publishedPages(item)) && hud.interactions.itemClick === "centerThenOpen") openDialog(item);
    else editor?.close();
    focus(item.id);
  }
  function select(id, center = false) {
    cameraActivity();
    if (id != null) {
      const e = resolveRef(model, id);
      if (!e) fail(`select: unknown id ${id}`);
      id = e.id;
    }
    if (selected !== id) {
      if (beacon?.id === selected) beacon = null;
      navigate("select", id);
      if (cityLayers.active) staticDirty = true;
    }
    selected = id;
    dashboardView?.refreshDelivery(true);
    browser.refresh();
    refreshLink();
    for (const b of list.querySelectorAll("button[data-id]")) b.setAttribute("aria-pressed", String(b.dataset.id === id));
    const e = id && model.byId.get(id);
    selectDashboardItem(e);
    greeting = e?.kind === "person" && AVATARS.includes(e.avatar) && !canEditPlaybooks(e) ?
      { npc: world.npc(id), spot: npcAt.get(id) } : null;
    if (e?.kind === "release") {
      firstDock = plan.river?.docks.indexOf(id) ?? -1;
      launchAt = simTime;
    }
    if (e) announceItem(e); else announceText(townSummary());
    if (e) sound?.ui("select", { id: e.id, kind: e.kind });
    if (e && center) focus(id);
    schedule(); options.onSelect?.(e || null);
    return e || null;
  }
  function focus(id) {
    cameraActivity();
    const e = resolveRef(model, id);
    if (!e) fail(`focus: unknown id ${id}`);
    if (e.work?.unplaced) return;
    if (cityLayers.graphView?.locate(e.id)) return;
    cityLayers.graphView?.back();
    const at = focusPosition(e) ?? { x: 0, z: 0 };
    // Land the item where it shows, clear of open panels.
    const saved = { ...camera }, spot = clearSpot();
    const zoom = e.houseType ? clamp(height / 5, 60, 88) : 60;
    Object.assign(camera, { x: at.x, z: at.z, k: Math.max(camera.k, zoom) });
    const g = ground(basis(), width - spot.x, height - spot.y), target = { x: g.x, z: g.z, k: camera.k };
    Object.assign(camera, saved);
    moveTo(target);
    beacon = { id: e.id, at: clock() };
    schedule();
  }
  // The middle of the widest part of the view that the open panels leave free, in canvas pixels.
  function clearSpot() {
    const centre = { x: townSpace().center, y: height / 2 }, panels = [...(editor?.id ? [editor.el] : []), ...(permit?.isOpen ? [permit.el] : [])];
    if (dashboardView?.deliveryDock) panels.push(dashboardView.deliveryDock);
    if (!panels.length) return centre;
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
  function placePad(pad, x, y) {
    pad.ring.hidden = false;
    pad.ring.style.left = `${x * 100}%`;
    pad.ring.style.top = `${y * 100}%`;
    pad.ring.classList.toggle("ccity-pad-left", x > 0.85);
    pad.ring.classList.toggle("ccity-pad-above", y > 0.85);
  }
  function viewPad(pad) {
    cameraActivity();
    moveTo(pad.point);
    pad.x = pad.y = 0.5;
    canvas.focus({ preventScroll: true });
  }
  function pressPad(pad) {
    if (liveMosaic()) { viewPad(pad); return; }
    const rect = canvas.getBoundingClientRect();
    const x = rect.left + pad.x * rect.width, y = rect.top + pad.y * rect.height;
    const target = doc.elementFromPoint(x, y);
    if (!host.contains(target) || host.querySelector("dialog[open]")) return;
    if (target !== canvas) {
      target.closest("button,summary,input,a[href]")?.click();
      return;
    }
    if (!realBox.hidden) return;
    closePick(false); closeBuild(false);
    const p = { x: pad.x * width, y: pad.y * height };
    const tile = islandAt(p);
    if (tile) islands.choose(tile);
    else if (!islands?.overview) activatePoint(p, model.byId.get(pick(p.x, p.y)), { x, y });
  }
  function pollPads() {
    const devices = readPads();
    if (!devices.length && !pads.size) return;
    const now = win.performance.now() / 1000;
    const owner = doc.activeElement?.closest(".ccity");
    const focused = doc.hasFocus() && !doc.hidden && !playingScene && (!owner || owner === host);
    let changed = false;
    for (const [id, pad] of pads) {
      if (devices[pad.index]?.connected) continue;
      pad.ring.remove();
      pads.delete(id);
      cameraIds.delete(id);
      changed = true;
    }
    for (const device of devices) {
      if (!device?.connected) continue;
      const { index, buttons } = device, id = `gamepad:${index}`;
      const a = !!buttons[0]?.pressed, b = !!buttons[1]?.pressed;
      let pad = pads.get(id);
      if (!pad) {
        const ring = h("div", { class: "ccity-cursor ccity-gamepad", "aria-hidden": "true", "data-pad": index },
          h("span", {}, `P${index + 1}`));
        map.append(ring);
        pad = { id, index, ring, label: `Gamepad ${index + 1}`, x: 0.5 + (index % 4) * 0.08,
          y: 0.5 + (Math.floor(index / 4) % 4) * 0.08, at: now, a, b };
        pads.set(id, pad);
        if (cameraIds.size < maxCameras) cameraIds.add(id);
        changed = true;
      }
      const { dx, dy } = padMotion(device, now - pad.at);
      const click = a && !pad.a, back = b && !pad.b;
      Object.assign(pad, { at: now, a, b });
      pad.ring.hidden = !!mosaic && !mosaicTargets.has(id);
      if (focused && liveMosaic() && mosaicTargets.has(id) && pad.view && (dx || dy)) {
        // Use the pane's orientation but keep the same town speed across pane sizes.
        const { x0, x1, z0, z1 } = extent();
        const from = ground(pad.view, width / 2, height / 2);
        const to = ground(pad.view, width / 2 + dx, height / 2 + dy, 75);
        pad.point.x = clamp(pad.point.x + to.x - from.x, x0, x1);
        pad.point.z = clamp(pad.point.z + to.z - from.z, z0, z1);
      } else if (!mosaic || !pad.point) {
        if (focused && (dx || dy)) {
          cameraActivity();
          pad.x = clamp(pad.x + dx / width, 0, 1 - 1 / width);
          pad.y = clamp(pad.y + dy / height, 0, 1 - 1 / height);
        }
        pad.point = ground(basis(), pad.x * width, pad.y * height);
        if (!playingScene) placePad(pad, pad.x, pad.y);
      }
      if (!focused) continue;
      if (back) {
        const dialog = host.querySelector("dialog[open]");
        if (dialog) dialog.requestClose ? dialog.requestClose() : dialog.close();
        else canvas.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      } else if (click) {
        if (!liveMosaic()) cameraActivity();
        pressPad(pad);
      }
    }
    if (changed) {
      updateCameras();
      if (pickAnchor === cameras) {
        if (cameras.hidden) closePick();
        else renderPick();
      }
    }
  }
  function cursorAvailable() {
    return keyboardCursor && gl && !gl.isContextLost() && !islands?.overview && !zen && !mosaic && !playingScene;
  }
  function cursorTarget(x, y, b = basis()) {
    const item = model.byId.get(pick(x, y, b));
    const point = ground(b, x, y);
    const lot = item ? focusPosition(item) : lotAt(plan, point.x, point.z);
    return { item, lot, point };
  }
  function cursorInfo() {
    if (!cursorAvailable()) return { enabled: keyboardCursor, available: false };
    const x = cursorX * width, y = cursorY * height;
    const { item, lot, point } = cursorTarget(x, y);
    return { enabled: true, available: true, x, y, width, height,
      tile: { x: lot?.x ?? point.x, z: lot?.z ?? point.z, id: item?.id,
        kind: item?.kind ?? (lot ? "free" : "ground"),
        description: item ? describe(item) : lot ? "Free lot" : "Empty space",
        actions: !item && lot ? kindsHere(lot) : [] } };
  }
  const cursorDuration = 0.14;
  function cursorPosition(now) {
    if (!cursorMotion) return { x: cursorX, y: cursorY };
    const p = minimumJerk((now - cursorMotion.at) / cursorDuration);
    return { x: cursorMotion.x + (cursorX - cursorMotion.x) * p, y: cursorMotion.y + (cursorY - cursorMotion.y) * p };
  }
  function positionCursor({ x, y }) {
    cursor.style.left = `${x * 100}%`;
    cursor.style.top = `${y * 100}%`;
  }
  function drawCursor(now, still, b) {
    if (cursorMotion && (still || now - cursorMotion.at >= cursorDuration)) {
      cursorMotion = null;
      positionCursor({ x: cursorX, y: cursorY });
    }
    const p = cursorPosition(now);
    if (cursorMotion) positionCursor(p);
    const { item, lot, point } = cursorTarget(p.x * width, p.y * height, b);
    const { x, z } = lot ?? point;
    const footprint = lot?.hall ?? lot?.airport;
    const radius = footprint ? Math.max(footprint.width, footprint.depth) / 2 : lot?.wide ? 1 : 0.58;
    const r = radius + (still ? 0 : 0.035 * Math.sin(now * 5));
    if (lot) {
      const rx = footprint ? footprint.width / 2 : lot.wide ? 1 : 0.5;
      const rz = footprint ? footprint.depth / 2 : 0.5;
      const hatch = packColor(theme.accent, 0.32, 1);
      for (let u = -rx + 0.1; u < rx; u += 0.2)
        flat(dynAlpha, x + u - 0.035, z - rz, x + u + 0.035, z + rz, 0.05, hatch, -1000);
    }
    ring(dynAlpha, x, z, r - 0.14, r + 0.12, 0.055, 0.055, packColor(theme.accent, 0.28, 1), -1000, 48);
    ring(dynAlpha, x, z, r - 0.045, r + 0.035, 0.06, 0.06, packColor(theme.accent, 1, 1), -1000, 48);
    return buildingRanges.get(item?.id);
  }
  function moveCursor(dx, dy) {
    if (!cursorAvailable()) return cursorInfo();
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) fail("Cursor movement requires finite steps.");
    if (hovered || hoverPoint) { hovered = hoverPoint = null; schedule(); }
    hoverOn(null);
    const now = clock();
    cursorMotion = (dx || dy) && !reducedMotion() ? { ...cursorPosition(now), at: now } : null;
    cursorX = clamp(cursorX + dx * 12 / width, 0, 1);
    cursorY = clamp(cursorY + dy * 12 / height, 0, 1);
    positionCursor(cursorPosition(now));
    cursor.hidden = false;
    const info = cursorInfo();
    announceText(info.tile.description);
    schedule();
    return info;
  }
  function hideCursor() {
    if (cursor.hidden) return;
    cursor.hidden = true;
    cursorMotion = null;
    schedule();
  }
  on(canvas, "focus", () => {
    if (cursorAvailable() && !pointers.size && canvas.matches(":focus-visible")) moveCursor(0, 0);
  });
  on(host, "focusout", e => {
    if (e.relatedTarget !== canvas && !e.relatedTarget?.closest?.(".clover-console")) hideCursor();
  });
  on(canvas, "pointerdown", e => {
    pointIsland(null);
    canvas.focus({ preventScroll: true });
    hideCursor();
    const p = position(e);
    canvas.setPointerCapture?.(e.pointerId); pointers.set(e.pointerId, p); moved = false; rebase();
    coverOn(e.pointerType === "touch" || islands?.overview ? null : pick(p.x, p.y));
  });
  on(canvas, "pointermove", e => {
    hideCursor();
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
  };
  on(canvas, "pointerup", e => endPointer(e, true));
  on(canvas, "pointercancel", e => endPointer(e, false));
  on(cover, "click", e => {
    if (moved) { e.preventDefault(); return; }
    if (e.shiftKey && cover.hasAttribute("href")) return;
    const p = position(e), item = model.byId.get(pick(p.x, p.y));
    if (modifiedClick(e, item)) return;
    e.preventDefault();
    activatePoint(p, item, { x: e.clientX, y: e.clientY });
  });
  function inspectFeed(feed) {
    cityLayers.panel.close();
    signalContext.focusFeed = feed;
    dashboardView.show(OBSERVABILITY);
  }
  function activatePoint(p, item, anchor = null) {
    const center = signalContext.center;
    if (center && Math.abs(p.x - center.x) <= center.w / 2 && Math.abs(p.y - center.y) <= 11)
      return inspectFeed({ signal: "Collector" });
    if (townLayer?.data.layer === "observability") for (const { a, target, from, trace, feed } of signalContext.connections) {
      const dx = target.x - a.x, dy = target.y - a.y;
      const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy);
      if (t < .1 || t > .9 || Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy) > 5) continue;
      if (feed) return inspectFeed(feed);
      signalContext.focusService = from === airportId() ? "airport" : from;
      signalContext.focusTrace = trace;
      dashboardView.show(OBSERVABILITY);
      return;
    }
    if (!item && cityLayers.feedPaths?.length) {
      const { x, z } = ground(basis(), p.x, p.y);
      const tolerance = Math.max(.1, 5 / camera.k);
      const sources = [];
      for (const { from, path } of cityLayers.feedPaths) {
        for (let i = 1; i < path.length; i++) {
          const a = path[i - 1], b = path[i];
          const px = clamp(x, Math.min(a.x, b.x), Math.max(a.x, b.x));
          const pz = clamp(z, Math.min(a.z, b.z), Math.max(a.z, b.z));
          if (Math.hypot(x - px, z - pz) <= tolerance) { sources.push(from); break; }
        }
      }
      if (sources.length === 1) return inspectFeed(feeds.get(sources[0]));
      if (sources.length) { cityLayers.open(); feeds.choose(sources); return; }
    }
    if (item) { clickItem(item); return; }
    const lot = freeLot(p.x, p.y);
    if (lot) { hideTooltip(); openBuild(lot, anchor); return; }
    select(null); editor?.close();
  }
  on(cover, "auxclick", e => { if (moved || e.button !== 1) e.preventDefault(); });
  on(canvas, "pointerleave", e => {
    pointIsland(null);
    if (e.pointerType !== "touch") { hideTooltip(); coverOn(null); }
    if (hovered || hoverPoint) { hovered = hoverPoint = null; schedule(); }
    hoverOn(null);
  });
  on(canvas, "dblclick", e => {
    const p = position(e);
    if (!selected && !pick(p.x, p.y) && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) zoom(1.6, p.x, p.y);
  });
  on(canvas, "wheel", e => { e.preventDefault(); const p = position(e); zoom(Math.exp(-clamp(e.deltaY, -120, 120) * 0.0025), p.x, p.y); }, { passive: false });
  // ----- building on empty lots -----
  // A live city in write mode lets the player file an issue or propose a new workflow from any empty lot; GitHub has no
  // lots, so the poll places what GitHub creates. The presenter of a cloud room starts tasks instead.
  const liveKinds = lot => [...(lot.kinds.includes("issue") ? ["issue"] : []), ...(agentTable ? ["agent"] : []), ...(actionsTable ? ["run"] : [])];
  const kindsHere = lot => readOnly ? [] : chat ? ["task"] : live ? (liveBuild ? liveKinds(lot) : []) : [
    ...lot.kinds.filter(k => (k === "issue" ? filing : !!agentTable)), ...(actionsTable && typeof world.addActions === "function" ? ["run"] : []),
    ...(simChat ? ["task"] : []),
  ];
  const buildable = lot => lot && (lotAction?.(lot) || kindsHere(lot).length);
  /** The free lot under the screen point that something can be built on, or null. */
  function freeLot(x, y) {
    if (!permit && !agentTable && !chat && !simChat && !lotAction && !liveBuild) return null;
    const g = ground(basis(), x, y), lot = lotAt(plan, g.x, g.z);
    return buildable(lot) ? lot : null;
  }
  const sameLot = (a, b) => a === b || (!!a && !!b && a.bx === b.bx && a.bz === b.bz && a.slot === b.slot);
  function hoverOn(lot) {
    canvas.classList.toggle("ccity-lot", !!lot);
    if (sameLot(lot, hoverLot)) return;
    hoverLot = lot; schedule();
  }
  function* vacantLots() {
    const { minBx, maxBx, minBz, maxBz } = plan.bounds;
    for (let bz = minBz; bz <= maxBz; bz++) for (let bx = minBx; bx <= maxBx; bx++) for (let slot = 0; slot < 4; slot++) {
      const lot = lotAt(plan, PITCH * bx + (slot % 2) - 0.5, PITCH * bz + (slot >> 1) - 0.5);
      if (lot) yield lot;
    }
  }
  /** Build near the source item, or the centre of the view for keyboard building. */
  function nearestLot(origin = camera) {
    let best = null, distance = Infinity;
    for (const lot of vacantLots()) {
      const d = Math.hypot(lot.x - origin.x, lot.z - origin.z);
      if (d < distance && buildable(lot)) { best = lot; distance = d; }
    }
    return best;
  }
  /** Tags the default branch and publishes a release, which docks at the Shipyard. */
  function releaseForm() {
    const count = model.entities.filter(x => x.kind === "release").length;
    const tag = h("input", { type: "text", name: "tag", value: `v${count + 1}.0`, "aria-label": "Release tag", spellcheck: "false", maxlength: 64 });
    const error = h("span", { role: "alert" });
    const publish = h("button", { type: "button", class: "ccity-release", "data-control": "release.create", onclick() {
      try {
        const id = world.release({ tag: tag.value }, "You");
        sync(); select(id, true); sound?.ui("build", { id });
        details.close();
      } catch (err) { error.textContent = String(err.message).replace(/^RepoTown: (release: )?/, ""); }
    } }, octicon("rocket", "currentColor"), "Create release");
    return h("div", { class: "ccity-memory-files" }, h("label", {}, "Tag ", tag), publish, error);
  }
  function editWithAgent(e, status = info, intent = null) {
    const lot = nearestLot(plan.lots.get(e.id));
    if (!lot) { status.textContent = "No empty lot available."; return; }
    details.close();
    closePick(false);
    editor?.close();
    const item = { ...e, repo: e.repo || live?.repo || model.name };
    (chat || simChat).open(lot, null, { item, facts: itemFacts(item), intent });
  }
  /** Opens the build menu on a free lot (from lotAt) at a client point (default: over the lot); returns whether it opened. */
  function openBuild(lot, point) {
    const action = lot && lotAction?.(lot);
    if (action) {
      const draft = action(lot);
      if (!draft) return false;
      editor?.close(); closeBuild(false); closePick(false);
      return permit.open(null, lot, draft);
    }
    const kinds = lot ? kindsHere(lot) : [];
    if (!kinds.length) return false;
    editor?.close(); permit?.close(false); closePick(false);
    if (buildMenu.hidden) menuReturn = doc.activeElement;
    menuLot = lot;
    const items = renderBuildItems(kinds);
    const district = lot.district && plan.map?.districts?.[lot.district];
    buildHead.textContent = district ? `Empty lot \u00B7 ${district} district` : "Empty lot";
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
  function renderBuildItems(kinds) {
    const about = selected && world.model.byId.get(selected);
    const items = lotActions.filter(item => kinds.includes(item.kind)).map(({ kind, label, aboutLabel, hint, liveHint, cloudHint, icon }) => {
      const text = aboutLabel && about && about.kind !== "hall" ? aboutLabel.replaceAll("{label}", () => about.label) : label;
      const b = h("button", { type: "button", role: "menuitem", class: "ccity-build-item", "data-kind": kind, title: chat && cloudHint || live && liveHint || hint },
        octicon(icon, "currentColor"), h("span", {}, text),
        kind === "agent" && ledger && world.game?.economy?.build ? [" ", metric("build", world.game.economy.build)] : null);
      on(b, "click", () => build(kind));
      return b;
    });
    buildMenu.replaceChildren(buildHead, ...items);
    return items;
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
    const about = selected && world.model.byId.get(selected), back = menuReturn;
    closeBuild(kind === "task");
    if (kind === "task") return (chat || simChat)?.open(lot) ?? false;
    if (kind === "issue") {
      if (!permit) return false;
      editor?.close();
      const opened = permit.open(about && about.kind !== "hall" ? about : null, lot);
      // The menu item that opened the form is hidden now: hand the permit the control that opened the menu.
      if (opened !== false) permit.returnTo(back);
      return opened;
    }
    if (live) { if (!liveBuild) return false; permit?.close(false); return craftNew(kind); }
    if (kind === "run" && actionsTable) {
      let id;
      try { id = world.addActions(null, { lot, by: "You" }); } catch (err) { announceText(String(err.message).replace(/^RepoTown: (addActions: )?/, "")); canvas.focus({ preventScroll: true }); return false; }
      sync(); select(id, true); editor.open(id); sound?.ui("build", { id });
      return true;
    }
    if (kind !== "agent" || !agentTable) return false;
    let id;
    try { id = world.addWorkflow({}, { lot }); } catch (err) { announceText(String(err.message).replace(/^RepoTown: (addWorkflow: )?/, "")); canvas.focus({ preventScroll: true }); return false; }
    sync(); select(id, true); editor.open(id); sound?.ui("build", { id });
    options.onWorkflow?.(model.byId.get(id), model.byId.get(id).workflow);
    return true;
  }
  on(doc, "pointerdown", e => { if (!buildMenu.hidden && !buildMenu.contains(e.target)) closeBuild(false); }, true);
  // ----- vital sign pickers -----
  const pickChip = () => pickAnchor?.isConnected && pickAnchor.dataset.pick ? pickAnchor : pickKey && stats.querySelector(`[data-pick="${pickKey}"]`);
  const pickText = e => e.kind === "person" ? `${who(e.avatar)} (${e.label})` : `${e.ref && e.ref !== e.label ? `${e.ref} ` : ""}${e.label}`;
  function pickIcon(e) {
    const T = theme || readTheme();
    if (e.kind === "person") return AVATAR_FILES[e.avatar] ? face(e.avatar) : octicon("agent", hex(T.agent));
    const [name, tone] = SIGNS[signOf(e)] || SIGNS[`${e.kind}:${e.state}`] || [];
    return OCTICONS[name] ? octicon(name, hex(T[tone] || T.idle)) : swatch(hex(T.idle));
  }
  function pickerFor(key, source) {
    if (source === cameras) return {
      heading: pads.size ? "Toggle a cursor camera or inspect a tile or NPC" : "Inspect a tile or NPC to attach or detach a camera",
      items: () => [...pads.values(), ...[...model.entities, ...model.people].filter(cameraPosition)]
        .sort((a, b) => Number(cameraIds.has(b.id)) - Number(cameraIds.has(a.id))),
    };
    if (minimap && source === minimap.listButton && minimap.queryList?.key === key) return minimap.queryList;
    return Object.hasOwn(VITALS, key) && VITALS[key];
  }
  function renderPick(switching = false) {
    const picker = pickerFor(pickKey, pickAnchor), items = picker.items(), q = pickFilter.value.trim().toLowerCase();
    pickHead.textContent = picker.heading;
    const focused = pickItems.contains(doc.activeElement) ? doc.activeElement.dataset : null;
    pickFilter.hidden = items.length <= 8 && !pickFilter.value && (switching || doc.activeElement !== pickFilter);
    const { secondary, reasons } = picker;
    const shown = items.flatMap(e => {
      if (pickAnchor === cameras && pads.has(e.id)) {
        const attached = cameraIds.has(e.id), full = !attached && cameraIds.size >= maxCameras;
        if (!e.label.toLowerCase().includes(q)) return [];
        return h("button", { type: "button", class: "ccity-build-item", "data-id": e.id,
          "aria-pressed": String(attached), disabled: full, onclick() {
            closePick();
            toggleCamera(e.id);
          } }, octicon("camera", "currentColor"), h("span", { class: "ccity-pick-label" }, e.label),
        h("small", {}, attached ? "Detach camera" : full ? "Camera limit reached" : "Attach camera"));
      }
      const label = pickText(e), title = describe(e);
      const detail = pickKey === "blocked" && e.stack.conflict ? stackBlockerReason(model, e) :
        secondary?.template ? renderTemplate(secondary.template, itemFacts(e)) :
        e.queuePosition ? sessionStatus(e) :
        reasons?.get(e.id) ?? (secondary ? e[secondary] : "");
      if (q && !`${label} ${title} ${detail}`.toLowerCase().includes(q)) return [];
      const text = !secondary?.template && e.kind === "queue" ? `${e.count} waiting` : detail || e.state;
      const b = h("button", { type: "button", class: "ccity-build-item", "data-id": e.id, "aria-pressed": String(e.id === selected), title },
        pickIcon(e), h("span", { class: "ccity-pick-label" }, label), economyMetrics(e, true));
      if (pickAnchor === cameras) {
        b.removeAttribute("aria-pressed");
        if (cameraIds.has(e.id)) b.append(h("small", {}, "Tracking"));
        b.addEventListener("click", () => { closePick(); showDetails(e); });
        return b;
      }
      if (secondary?.template || e.kind !== "person") b.append(h("small", {}, text));
      b.setAttribute("aria-keyshortcuts", "Alt+Enter");
      b.addEventListener("keydown", event => {
        if (event.key === "Enter" && event.altKey && !event.ctrlKey && !event.metaKey) {
          event.preventDefault();
          showDetails(e);
        }
      });
      b.addEventListener("click", event => {
        if (modifiedClick(event, e)) return;
        if (canEditPlaybooks(e) && hud.interactions.itemClick === "centerThenOpen") {
          choosePick(e.id);
          editPlaybooks(e.id);
          return;
        }
        if (!event.detail || !gl) { choosePick(e.id); return; }
        closePick(false);
        canvas.focus({ preventScroll: true });
        clickItem(e);
      });
      const extra = actionButtons("picker", e);
      return extra.length ? h("div", { class: "ccity-pick-row-actions" }, b, h("div", { class: "ccity-context-actions" }, extra)) : b;
    });
    pickItems.replaceChildren(...(shown.length ? shown : [h("p", { class: "ccity-pick-empty" }, message("picker.empty"))]));
    if (items.length && focused && !switching) {
      const buttons = [...pickItems.querySelectorAll("button")];
      (buttons.find(b => b.dataset.id === focused.id && b.dataset.action === focused.action && !b.disabled) ??
        buttons.find(b => b.dataset.id === focused.id) ?? buttons[0] ?? pickFilter).focus({ preventScroll: true });
    }
    return items.length;
  }
  /** Opens a vital sign or map list; returns false with nothing to list. */
  function openPick(key, source = null) {
    cameraActivity();
    const picker = pickerFor(key, source);
    if (!picker) fail(`pickVital: unknown vital sign ${JSON.stringify(key)}; expected one of ${Object.keys(VITALS).join(", ")}`);
    if (!picker.items().length) return false;
    closeBuild(false); permit?.close(false); hideTooltip();
    const switching = pickKey !== key;
    if (switching) pickFilter.value = "";
    pickKey = key; pickAnchor = source;
    delayLabel.hidden = source !== cameras;
    renderPick(switching);
    pickMenu.hidden = false;
    if (switching) navigate("picker", key);
    for (const b of map.querySelectorAll("[data-pick]")) b.setAttribute("aria-expanded", String(b.dataset.pick === key));
    positionPick();
    (pickFilter.hidden ? pickItems.querySelector("button") : pickFilter)?.focus({ preventScroll: true });
    sound?.ui("select", { id: "" });
    schedule(); return true;
  }
  function positionPick() {
    const anchor = pickChip(), rect = map.getBoundingClientRect(), sx = map.clientWidth / (rect.width || 1), sy = map.clientHeight / (rect.height || 1);
    const r = anchor ? anchor.getBoundingClientRect() : { left: rect.left + 10, top: rect.top, bottom: rect.top + 50 };
    const panel = minimap && anchor === minimap.listButton && !minimap.el.hidden ? minimap.el.getBoundingClientRect() : null;
    const left = panel ? (panel.left - rect.left) * sx : 0, right = panel ? (rect.right - panel.right) * sx : 0;
    pickMenu.style.maxWidth = panel ? `${Math.max(left, right) - 18}px` : "";
    const x = !panel ? (r.left - rect.left) * sx : left >= right ? left - 8 - pickMenu.offsetWidth : map.clientWidth - right + 8;
    const y = (r.bottom - rect.top) * sy + 6;
    const top = (r.top - rect.top) * sy - 6;
    const above = top > map.clientHeight - y;
    pickMenu.style.maxHeight = `${Math.max(120, (above ? top : map.clientHeight - y) - 10)}px`;
    pickMenu.style.left = `${clamp(x, 10, Math.max(10, map.clientWidth - pickMenu.offsetWidth - 10))}px`;
    pickMenu.style.top = `${clamp(above ? top - pickMenu.offsetHeight : y, 10, Math.max(10, map.clientHeight - pickMenu.offsetHeight - 10))}px`;
  }
  function closePick(restore = true) {
    if (pickMenu.hidden) return;
    const chipEl = pickAnchor ?? pickChip();
    navigate("closePicker", pickKey);
    pickMenu.hidden = true; pickKey = null; pickAnchor = null;
    for (const b of map.querySelectorAll("[data-pick]")) b.setAttribute("aria-expanded", "false");
    if (restore) {
      const target = minimap?.el.hidden && chipEl === minimap.listButton ? canvas : chipEl;
      target?.focus({ preventScroll: true });
      if (!target || doc.activeElement !== target) canvas.focus({ preventScroll: true });
    }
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
    for (const { id, heading, aliases } of hud.ui.searches) {
      actions.push({ id: `list:${id}`, label: `Search ${heading.toLowerCase()}`, ...(aliases && { keywords: aliases.join(" ") }) });
    }
    for (const e of [...model.entities, ...VITALS.people.items()]) {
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
      if (kind === "list") openPick(value, host.querySelector(".clover-toggle") ?? canvas);
      else { choosePick(value); }
    }
    return action;
  }
  // Selects a listed building or person and centres the view on it.
  function choosePick(id) {
    closePick(false);
    const e = select(id, true);
    (cityLayers.graphView?.stage ?? canvas).focus({ preventScroll: true });
    return e;
  }
  on(pickFilter, "input", () => renderPick());
  on(doc, "pointerdown", e => { if (!pickMenu.hidden && !pickMenu.contains(e.target) && !e.target.closest?.("[data-pick]")) closePick(false); }, true);
  const opensDetails = e => e?.kind === "hall" || e?.kind === "meeting" || e?.kind === "portal" || e?.kind === "observatory" || e?.kind === "soc2" || e?.kind === "deployment" || e?.kind === "release" || e?.kind === "scan" || e?.kind === "advisory" || (e?.kind === "dependency" && !chat);
  function openDialog(item) {
    if (options.onItemOpen?.(item)) return;
    if (!edit(item)) showDetails(item);
  }
  // Opens an entity's editor: the crafting table for an agent factory or an Actions run, the permit for an issue, the
  // content pane for a repo-memory data center. Returns whether one opened.
  function edit(e) {
    if (canEditPlaybooks(e)) return editPlaybooks(e.id);
    if (e?.kind === "memory" || e?.kind === "bank" || e?.kind === "planetarium" || opensDetails(e) || simulatorTarget(e) || publishedPages(e)) { closePick(false); showDetails(e); return true; }
    if (chat && e?.lab) { closePick(false); editor?.close(); return chat.open(null, e.id); }
    if (simChat && e?.sessionPrompt) {
      closeBuild(false); closePick(false); editor?.close(); permit?.close(false);
      return simChat.open(null, e.id);
    }
    if (e?.kind === "dependency") {
      editWithAgent(e);
      return true;
    }
    if (chat && ["issue", "pull"].includes(e?.kind)) { closePick(false); editor?.close(); showDetails(e); return true; }
    const crafted = e?.kind === "agent" && agentTable || e?.kind === "run" && actionsTable || e?.kind === "queue" && queueTable;
    if (crafted || e?.kind === "issue" && editingIssues) closePick(false);
    if (crafted) { permit?.close(false); return editor.open(e.id); }
    if (e?.kind === "issue" && editingIssues) { closeBuild(false); editor?.close(); return permit.edit(e.id); }
    return false;
  }
  // Opens the permit about an entity or person id (null: a general issue) in the issues district.
  function fileAbout(id) {
    if (!filing) return false;
    closeBuild(false); closePick(false);
    const target = id == null ? null : resolveRef(world.model, id);
    if (target && target.kind !== "person") select(target.id);
    editor?.close();
    return permit.open(target);
  }
  const native = options.nativeFullscreen && doc.fullscreenEnabled;
  const isFullscreen = () => native ? !!doc.fullscreenElement : !!overlay;
  if (native) on(doc, "fullscreenchange", updateFullscreen);
  function soundCommand() {
    hud.command("sound", { icon: sound.muted ? "mute" : "unmute", pressed: !sound.muted, run: () => toggleSound() });
  }
  function toggleSound(value = sound?.muted) {
    if (!sound) return false;
    if (!!value === sound.muted) sound.mute(!value);
    soundCommand();
    return !sound.muted;
  }
  let pendingWrite = false;
  async function liveAction(e, run) {
    if (pendingWrite || !writing || inRoom() || e !== model.byId.get(selected)) return;
    pendingWrite = true; refreshLink();
    try { const r = await run(e); if (r) announceText(r); }
    catch (err) { announceText(`GitHub said no: ${err.message}`); sound?.ui("dispatch", { ok: false }); }
    finally { pendingWrite = false; if (!destroyed) refreshLink(); }
  }
  async function mergeLive(e) {
    const r = await writeLive(`merge pull request ${e.ref} (${short(e.label, 60)})`, { type: "pull.merge", id: e.id });
    return r && `Merged ${e.ref} on GitHub.`;
  }
  async function dispatchLive(e) {
    const r = await writeLive(`run the ${short(e.label, 60)} workflow`, { type: "workflow.dispatch", id: e.id });
    if (r) sound?.ui("dispatch", { ok: true });
    return r && `Started ${e.label} on GitHub; its run shows up within a poll or two.`;
  }
  // The crafting table's result slot runs the workflow on GitHub, as the default branch has it.
  function runLive(e) {
    dispatchLive(e).then(r => { if (r) announceText(r); }, err => { announceText(`GitHub said no: ${err.message}`); sound?.ui("dispatch", { ok: false }); });
  }
  // Propose: commits the draft to a new city/ branch and opens a pull request; the draft then starts over from it.
  async function proposeLive(e) {
    const d = drafts.get(e.id);
    if (d.created) return proposeNew(e, d);
    const r = await writeLive(`open a pull request that changes ${d.path}`, { type: "workflow.edit", id: e.id, sha: d.sha, head: d.head, content: drafts.text(e.id) });
    if (!r) return "";
    drafts.saved(e.id);
    sound?.ui("dispatch", { ok: true });
    const line = `Opened ${model.byId.get(r.id)?.ref || "a pull request"} with your changes to ${d.path}${r.compiled ? ` and its compiled ${r.compiled.split("/").pop()}` : ""}.`;
    announceText(line);
    return line;
  }
  // Propose on a new file adds it on a new city/ branch; the pull request replaces the table on the lot.
  async function proposeNew(e, d) {
    const r = await writeLive(`open a pull request adding ${d.path}`, { type: "workflow.create", path: d.path, content: drafts.text(e.id) });
    if (!r) return "";
    drafts.saved(e.id); created.delete(e.id);
    editor?.close();
    sound?.ui("build", { id: r.id });
    sync();
    if (model.byId.has(r.id)) select(r.id, true);
    const line = `Opened ${model.byId.get(r.id)?.ref || "a pull request"} adding ${d.path}${r.compiled ? ` and its compiled ${r.compiled.split("/").pop()}` : ""}.`;
    announceText(line);
    return line;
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
      for (const token of ["--ui-bg", "--ui-fg", "--ui-hi", "--ui-line", "--ui-accent", "--sans", "--mono", "--city-bg", "--city-fg", "--city-line", "--city-ground", "--city-road", "--city-building", "--city-roof", "--city-park", ...tones.map(k => `--city-${k}`), ...Object.keys(FACTIONS).map(k => `--city-faction-${k}`)]) {
        const value = cs.getPropertyValue(token); if (value) overlay.style.setProperty(token, value);
      }
      marker = doc.createComment("repotown-city"); host.before(marker);
      overlay.appendChild(host); doc.body.appendChild(overlay); (cityLayers.graphView?.stage ?? canvas).focus();
    } else {
      marker.replaceWith(host); marker = null; overlay.remove(); overlay = null;
      if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
      returnFocus = null;
    }
    updateFullscreen();
    return !!overlay;
  }
  function updateFullscreen() {
    hud.command("fullscreen", { ...fullCommand, pressed: isFullscreen(), title: isFullscreen() ? "Exit full screen (F or Escape)" : "" });
    sound?.ui("fullscreen", { on: isFullscreen() }); resize();
  }
  on(realYes, "click", () => answerReal(true));
  on(realNo, "click", () => answerReal(false));
  on(host, "keydown", e => {
    e.stopPropagation();
    if (details.open || cityLayers.panel.open || chat?.el.open || simChat?.el.open || dashboardView?.contains(e.target)) return;
    if (!realBox.hidden) {
      // "It's for real!" stays until answered: Escape cancels, Tab moves between its two buttons, nothing else runs.
      if (e.key === "Escape") { e.preventDefault(); answerReal(false); }
      else if (e.key === "Tab") { e.preventDefault(); (doc.activeElement === realNo ? realYes : realNo).focus(); }
      else if (!realBox.contains(e.target)) e.preventDefault();
      return;
    }
    if (liveMosaic() && !["Tab", "Shift", "Enter", " "].includes(e.key)) {
      cameraActivity();
      if (e.key === "Escape") { e.preventDefault(); return; }
    }
    if (playingScene && !zen && e.key === "Escape") {
      e.preventDefault();
      stopMosaic();
      return;
    }
    // Zen mode is read only: only full screen remains.
    if (zen || playingScene) {
      if (e.key.toLowerCase() === "f" && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); fullscreen(!isFullscreen()); }
      else if (e.key === "Escape" && isFullscreen()) { e.preventDefault(); fullscreen(false); }
      return;
    }
    // Dismiss the top layer even when focus has moved back to the table or map.
    if (e.key === "Escape" && notifications?.escape()) { e.preventDefault(); return; }
    if (e.key === "Escape" && (!pickMenu.hidden || !buildMenu.hidden || permit?.isOpen || editor?.id)) {
      e.preventDefault();
      if (!pickMenu.hidden) closePick();
      else if (!buildMenu.hidden) closeBuild();
      else if (permit?.isOpen) permit.close();
      else if (!editor.cancel()) editor.close();
      return;
    }
    if (e.key === "Escape" && hud.dismissCounterTooltip()) { e.preventDefault(); return; }
    if (editor && editor.id && editor.el.contains(e.target)) {
      if (e.key === "Tab") {
        const all = [...editor.el.querySelectorAll("button,textarea,input,select,summary,a[href],[tabindex]")].filter(el => !el.disabled && el.offsetParent !== null && el.tabIndex >= 0);
        const first = all[0], last = all[all.length - 1];
        if (e.shiftKey && doc.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && doc.activeElement === last) { e.preventDefault(); first.focus(); }
      }
      return;
    }
    if (!buildMenu.hidden && buildMenu.contains(e.target)) {
      // The build menu: arrows move between its items, Escape closes it and Tab leaves it.
      const all = [...buildMenu.querySelectorAll("button")], i = all.indexOf(doc.activeElement);
      if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); all[(i + 1) % all.length].focus(); }
      else if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); all[(i - 1 + all.length) % all.length].focus(); }
      else if (e.key === "Home" || e.key === "End") { e.preventDefault(); all[e.key === "Home" ? 0 : all.length - 1].focus(); }
      else if (e.key === "Tab") closeBuild(false);
      return;
    }
    if (!pickMenu.hidden && pickMenu.contains(e.target)) {
      // The vital sign picker: arrows move between the filter and its items, Escape closes it, Enter in the filter
      // chooses the first match and Tab stays in the dialog.
      if (e.target === cameraDelay && e.key !== "Tab") return;
      const all = [...(delayLabel.hidden ? [] : [cameraDelay]), pickFilter, ...pickItems.querySelectorAll("button:enabled")].filter(el => !el.hidden), i = all.indexOf(doc.activeElement);
      if (e.key === "ArrowDown") { e.preventDefault(); all[(i + 1) % all.length].focus(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); all[(i - 1 + all.length) % all.length].focus(); }
      else if ((e.key === "Home" || e.key === "End") && e.target !== pickFilter) { e.preventDefault(); all[e.key === "Home" ? 0 : all.length - 1].focus(); }
      else if (e.key === "Enter" && e.target === pickFilter) { e.preventDefault(); pickItems.querySelector("button")?.click(); }
      else if (e.key === "Tab") { e.preventDefault(); all[((i + (e.shiftKey ? -1 : 1)) % all.length + all.length) % all.length].focus(); }
      return;
    }
    if (permit?.isOpen && permit.el.contains(e.target)) {
      // Inside the permit, keys type into the form; Escape cancels and Tab stays in the dialog.
      if (e.key === "Tab") {
        const all = [...permit.el.querySelectorAll("a[href],button,input,textarea,[tabindex]")].filter(el => el.offsetParent !== null && el.tabIndex >= 0 && !el.disabled);
        const first = all[0], last = all[all.length - 1];
        if (e.shiftKey && doc.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && doc.activeElement === last) { e.preventDefault(); first.focus(); }
      }
      return;
    }
    // Any other open modal dialog (the Lab, for example) owns Escape: let it close natively.
    const inDialog = !!e.target.closest?.("dialog[open]");
    if (e.key === "Escape" && cityLayers.graphView) { e.preventDefault(); cityLayers.graphView.back(); return; }
    if (islands && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !e.isComposing && (e.key !== "Enter" || e.target === canvas) &&
        !editor?.id && !permit?.isOpen && pickMenu.hidden && buildMenu.hidden && !(inDialog && e.key === "Escape") &&
        !e.target.closest("input,textarea,select,[contenteditable]")) {
      const key = e.key === "Escape" ? e.key : e.key.toLowerCase();
      if (!e.repeat && islands.key(key)) { e.preventDefault(); hideTooltip(); return; }
    }
    if (e.key === "Escape" && !inDialog) { e.preventDefault(); if (!tooltip.hidden) hideTooltip(); else if (selected) select(null); else fullscreen(false); return; }
    if (overlay && e.key === "Tab") {
      const all = [...host.querySelectorAll("a[href],button,summary,canvas[tabindex],.ccity-graph-stage")]
        .filter(el => !el.closest("[inert]") && (el.offsetParent !== null || el === canvas));
      const first = all[0], last = all[all.length - 1];
      if (e.shiftKey && doc.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && doc.activeElement === last) { e.preventDefault(); first.focus(); }
      return;
    }
    const mapFocused = e.target === canvas || e.target === cityLayers.graphView?.stage;
    if (e.key === "Enter" && e.altKey && !e.ctrlKey && !e.metaKey && mapFocused && selected && model.byId.get(selected)) {
      // The same Alt+Enter the building list and pickers use for details works on the city itself.
      e.preventDefault(); showDetails(model.byId.get(selected)); return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!mapFocused && (e.key === " " || e.key === "Enter")) return;
    let handled = true;
    if (e.key === "+" || e.key === "=") zoom(1.4);
    else if (e.key === "-" || e.key === "_") zoom(1 / 1.4);
    else if (e.key === "0") fit();
    else if (e.key === "r") rotate(1);
    else if (e.key === "R") rotate(-1);
    else if (e.key.toLowerCase() === "f") fullscreen(!isFullscreen());
    else if (e.key.toLowerCase() === "m" && sound) toggleSound();
    else if (e.key === "]" || e.key === "[") { hideCursor(); step(e.key === "]" ? 1 : -1); }
    else if (e.key.toLowerCase() === "i" && filing) fileAbout(selected);
    else if (e.key.toLowerCase() === "b" && (permit || agentTable || chat || simChat || lotAction || liveBuild)) handled = openBuild(nearestLot());
    else if (e.target === canvas && !cursor.hidden && !islands?.overview && (e.key === "Enter" || e.key === " ")) {
      if (!e.repeat) {
        const p = { x: cursorX * width, y: cursorY * height };
        hideCursor();
        activatePoint(p, model.byId.get(pick(p.x, p.y)));
      }
    }
    else if (e.key === "Enter" && selected) { openDialog(model.byId.get(selected)); focus(selected); }
    else if (e.key.toLowerCase() === "o") handled = openSelected();
    else if (e.key.toLowerCase() === "n" && minimap && !islands?.overview) toggleMap.run();
    else if (e.key.startsWith("Arrow") && (e.target === canvas || e.target === minimap?.canvas)) {
      const dx = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
      const dy = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
      if (e.target === canvas && cursorAvailable() && !e.shiftKey) moveCursor(dx, dy);
      else {
        pan(-dx * 60, -dy * 60);
        if (!cursor.hidden) moveCursor(0, 0);
      }
    }
    else handled = false;
    if (handled) { hideTooltip(); e.preventDefault(); }
  });
  // Keep wheel and pointer input local to the game.
  for (const event of ["wheel", "pointerdown", "pointerup", "touchstart", "touchmove", "touchend"]) on(host, event, e => e.stopPropagation());
  on(canvas, "webglcontextlost", e => { e.preventDefault(); rendererStatus(); });
  on(canvas, "webglcontextrestored", () => { initGL(); rendererStatus(); schedule(); });

  function resize() {
    if (canvas.parentNode !== cover) return;
    const previousWidth = width, previousHeight = height;
    const r = canvas.getBoundingClientRect();
    width = Math.max(1, canvas.clientWidth || r.width); height = Math.max(1, canvas.clientHeight || r.height);
    ratio = Math.min(surface.lowPower ? 1 : 2, win.devicePixelRatio || 1);
    for (const c of [canvas, labels]) {
      if (c.width !== Math.round(width * ratio)) c.width = Math.round(width * ratio);
      if (c.height !== Math.round(height * ratio)) c.height = Math.round(height * ratio);
    }
    // A small viewer (an embed, a phone) has no room for the minimap; it would cover the city.
    if (minimap) minimap.el.hidden = width < 560 || height < 420;
    if (!pickMenu.hidden && pickAnchor === minimap?.listButton) positionPick();
    if (lastFit && width > 1 && (width !== previousWidth || height !== previousHeight)) {
      if (previousWidth === 1 || islands?.overview) Object.assign(camera, fitCamera());
      else refitTown(0);
    }
    schedule();
  }
  const observer = new win.ResizeObserver(() => {
    if (!host.hidden) resize();
  });
  observer.observe(labels);
  function applyTheme(next) {
    theme = next;
    host.classList.toggle("ccity-light", theme.light);
    for (const name of ["bg", "fg", "muted", ...tones]) host.style.setProperty(`--_cc-${name}`, hex(theme[name]));
  }
  function refreshTheme() {
    const next = readTheme();
    if (JSON.stringify(next) === JSON.stringify(theme)) return;
    applyTheme(next); editor?.refresh(); staticDirty = true; uploadAtlas(); hud.refresh(); refreshHud(); refreshCardArt(); schedule();
  }
  if (forcedColors) on(forcedColors, "change", refreshTheme);
  // Ignore no-op mutations: refreshing the HUD can move focus and trigger more mutations.
  const themeObserver = new win.MutationObserver(records => {
    if (records.some(r => r.oldValue !== r.target.getAttribute(r.attributeName))) refreshTheme();
  });
  for (let ancestor = container; ancestor; ancestor = ancestor.parentElement) themeObserver.observe(ancestor, { attributes: true, attributeOldValue: true, attributeFilter: ["style", "class", "data-skin", "data-scheme"] });

  // ----- start -----
  applyTheme(readTheme());
  const fullCommand = { run: () => fullscreen(!isFullscreen()), pressed: false };
  const commands = new Map();
  const feeds = (world.game?.production || world.production) && feedControls(h, cityData.production, inspectFeed);
  const cityLayers = createCityLayers(h, host, () => { staticDirty = true; schedule(); }, readEpisodes, world.ecosystem, feeds, {
    reducedMotion, announce: announceText, selected: () => selected, clearSpot,
    viewChanged() { if (!destroyed) hud.command("camera.view", cycleView); },
    select(id) { if (selected !== id) select(id); },
    activate(id, event) {
      const item = model.byId.get(id);
      if (item && !modifiedClick(event, item)) clickItem(item);
    },
    inspect(id) {
      const item = model.byId.get(id);
      if (item) showDetails(item);
    },
    space() {
      const inset = insets();
      return { ...townSpace(), top: Math.max(inset.top, Math.min(height / 4, controls.offsetTop + controls.offsetHeight)),
        bottom: Math.max(inset.bottom, daylight.offsetHeight + 10) };
    },
    mount(stage) {
      hideTooltip(); hideCursor();
      cover.inert = true;
      labels.after(stage);
      return () => {
        stage.remove();
        cover.inert = false;
        if (destroyed) return;
        const e = model.byId.get(selected);
        announceText(e ? describe(e) : townSummary());
        if (!bar.contains(doc.activeElement)) canvas.focus({ preventScroll: true });
      };
    },
    towns() {
      const towns = islands?.towns ?? [{ slot: 0, viewer: api, x: 0, z: 0, cx: 0, cz: 0 }];
      return towns.map(({ slot, viewer, x, z, cx, cz }) => {
        const tiles = tileSets.get(viewer.el);
        return { slot, local: viewer === api, model: viewer.model, plan: viewer.layout, dx: x - cx, dz: z - cz,
          tileFor: tiles.tileFor, lotStyles: tiles.lotStyles, openStyle: tiles.lotStyles.get("open"), readEpisodes: tiles.readEpisodes,
          T: theme, rotation: yawStep, basis: basis(Math.PI / 4 + yawStep * Math.PI / 2, Math.PI / 6), traffic: airportTraffic(viewer.world) };
      });
    },
    projectLots() {
      const b = basis();
      return ({ town, e }) => {
        const lot = town.plan.lots.get(e.id);
        const p = project(b, lot.x + town.dx, baseOf(e), lot.z + town.dz);
        return { x: p.x, y: p.y, size: camera.k * Math.SQRT2 };
      };
    },
    show({ town, e }) {
      const target = islands?.towns.find(t => t.slot === town.slot);
      const viewer = target?.viewer ?? api;
      if (!viewer.model.byId.has(e.id)) return;
      if (target && (!town.local || islands.overview)) islands.choose(target);
      viewer.select(e.id);
      viewer.focus(e.id);
    },
  });
  const cycleView = {
    get icon() { return { graph: "workflow", towngraph: "git-branch", iso: "package" }[cityLayers.nextView]; },
    get title() { return message(`camera.view.${cityLayers.nextView}`); },
    run: cityLayers.cycle,
  };
  commands.set("camera.view", cycleView);
  commands.set("layers", { run: cityLayers.open });
  function replaceViews(previous, next) {
    if (previous?.has(pickKey)) {
      const target = pickAnchor === minimap?.listButton ? pickAnchor : canvas;
      closePick(false);
      target.focus({ preventScroll: true });
    }
    for (const key of previous?.keys() ?? []) {
      delete VITALS[key];
      commands.delete(`pick.${key}`);
    }
    for (const [key, view] of next) {
      const { order, filter, secondary } = view;
      const { kind, state, review, checks, severity, ...stack } = filter;
      const terms = Object.entries({ state, review, checks, severity }).filter(([, value]) => value !== undefined)
        .map(([field, value]) => ({ field, values: [value].flat() }));
      const facts = Object.entries(stack);
      const title = () => view.headingWithLab && model.entities.some(e => e.lab) ? view.headingWithLab : view.heading;
      const items = () => {
        if (kind === "person") return model.people.filter(p => model.byId.has(p.id));
        const matches = model.entities.filter(e =>
          e.kind === kind && terms.every(({ field, values }) => values.includes(e[field])) &&
          facts.every(([field, value]) => e.stack[field] === value));
        if (order === "runningFirst") matches.sort((a, b) => Number(b.state === "running") - Number(a.state === "running"));
        return matches;
      };
      VITALS[key] = { get heading() { return title(); }, secondary, items };
      const count = items().length;
      commands.set(`pick.${key}`, {
        count, enabled: count > 0, heading: title,
        expanded: () => pickKey === key,
        run: source => pickKey === key ? closePick() : openPick(key, source),
      });
    }
    refreshMapList();
  }
  commands.set("camera.left", { run: () => rotate(-1) });
  commands.set("camera.right", { run: () => rotate(1) });
  commands.set("camera.out", { run: () => zoom(1 / 1.4) });
  commands.set("camera.in", { run: () => zoom(1.4) });
  commands.set("camera.fit", { run: fit });
  commands.set("fullscreen", fullCommand);
  const toggleMap = {
    pressed: !!minimap?.open,
    run() { minimap.open = !minimap.open; announceText(message(minimap.open ? "map.shown" : "map.hidden")); },
  };
  if (minimap) commands.set("minimap.toggle", toggleMap);
  const notifications = live && "notifications" in live ? notificationCenter({
    h, host, bar, on, octicon, reducedMotion, model: () => model, links,
    setBell: action => hud.command("github.notifications", action),
    inspect(id) { select(id, true); showDetails(model.byId.get(id)); },
  }) : null;
  let message, numbers, deliveryExtension, deliveryHistory, lastPipeline = null;
  function refreshPipeline() {
    const sample = world.pipeline ?? null;
    if (sample === lastPipeline) return;
    lastPipeline = sample;
    deliveryHistory = observeDelivery(deliveryHistory, sample);
    if (sample && !deliveryExtension) deliveryExtension = hud.ui.install(deliveryManifest(message));
    hud.rows();
    dashboardView.refreshDelivery();
  }
  function localeChanged(translate, language) {
    message = translate;
    review?.localize(translate);
    numbers = new Intl.NumberFormat(language);
    host.lang = language;
    delete daylight.dataset.period;
    updateLighting();
    stats.setAttribute("aria-label", message("navigation.stats"));
    bar.setAttribute("aria-label", message("navigation.camera"));
    list.setAttribute("aria-label", message("navigation.buildings"));
    pickFilter.placeholder = message("picker.filter");
    pickFilter.setAttribute("aria-label", message("picker.filterLabel"));
    if (minimap) {
      minimap.listButton.textContent = message("map.list");
    }
    deliveryExtension?.ready.then(() => {
      if (!destroyed && message === translate) return deliveryExtension.reload(deliveryManifest(translate));
    }).catch(error => console.warn("RepoTown delivery:", error.message));
    refreshMapList();
  }
  let analyticsPipeline = null, trustSample = null;
  let analyticsEnabled = false, analyticsMetrics = false, analyticsRunning = null, analyticsQueued = null, analyticsRevision = 0, analyticsTime = -1, analyticsVersion = -1, analyticsLatestTime = -1, dashboardView;
  // Projects with a when query show their toggle only while it matches an item in this town, after the
  // unconditional boards so they never displace them.
  let allProjects = [], shownProjects = null;
  function showProjects(force = false) {
    if (!dashboardView) return;
    let db;
    const visible = allProjects.filter(project => {
      if (!project.whenCompiled) return true;
      try { return rows(project.whenCompiled, db ??= database(hud.attentionRules)).length > 0; }
      catch (error) { console.warn("RepoTown project:", error.message); return false; }
    }).sort((a, b) => Number(!!a.whenCompiled) - Number(!!b.whenCompiled));
    const key = visible.map(project => project.id).join("\n");
    if (!force && key === shownProjects) return;
    shownProjects = key;
    dashboardView.setProjects(visible);
  }
  let analyticsWorkflowRuns, analyticsProduction;
  function selectDashboardItem(item) {
    dashboardView.selectItem(item ? { id: item.id, label: item.label,
      kind: item.kind === "agent" ? item.sessionPrompt ? "session" : item.lab ? "lab" : "agent" : item.kind } : null);
  }
  function feedAnalytics(force = false) {
    if (destroyed || (!force && !analyticsEnabled && !dashboardView?.contextActive)) return Promise.resolve();
    const version = world.version ?? world.revision ?? 0;
    const pipeline = world.pipeline ?? null;
    const production = cityData.production();
    if (!force && pipeline === analyticsPipeline && production === analyticsProduction && version === analyticsVersion && world.time >= analyticsTime && world.time - analyticsTime < 1) return Promise.resolve();
    if (analyticsRunning) {
      if (!force && pipeline === analyticsPipeline && production === analyticsProduction) return analyticsRunning;
      analyticsQueued ??= analyticsRunning.finally(() => { analyticsQueued = null; }).then(() => feedAnalytics(true));
      return analyticsQueued;
    }
    const time = world.time, previousTime = analyticsLatestTime;
    analyticsPipeline = pipeline;
    analyticsProduction = production;
    analyticsLatestTime = time;
    if (time < previousTime) { analyticsTime = -1; analyticsVersion = -1; }
    if (!force) { analyticsTime = time; analyticsVersion = version; }
    const reset = previousTime >= 0 && time < previousTime;
    const workflowRuns = world.workflowRuns;
    const trust = cityData.aiTrust?.();
    const adoption = cityData.adoption?.();
    const architecture = cityData.architecture?.();
    const state = { op: "worldState", simulation: debugId, revision: ++analyticsRevision, time,
      frame: world.frame, worldVersion: version, pipeline: pipelineRows(pipeline),
      ...(trust && { aiTrust: aiTrustRows(trust) }),
      ...(adoption && { adoption: adoptionRows(adoption, world.model) }),
      ...(production?.otel && { otel: otelRows(production, model) }),
      ...(architecture && { architecture: architectureRows(architecture) }),
      ...(world.ecosystem && { ecosystem: [{ id: HALL, ...world.ecosystem.metrics() }] }),
      ...(world.ecosystem?.investigation && { provenance: provenanceRows(world.ecosystem) }),
      entities: world.model.entities.map(e => e.kind === "hall" ? { ...e, ...cityData.delivery() } : e),
      people: world.model.people.map(p => ({ ...p, ...cityData.flow(p.id) })), npcs: world.npcs,
      repairs: cityData.repairs(), attentionRules: hud.attentionRules, sample: !force,
      ...(workflowRuns !== undefined && (reset || workflowRuns !== analyticsWorkflowRuns) && { workflowRuns }) };
    const captured = reset ? structuredClone(state) : state;
    analyticsRunning = (reset ? hud.analytics({ op: "reset" }).then(() => hud.analytics(captured)) : hud.analytics(captured))
      .then(result => { analyticsWorkflowRuns = workflowRuns; trustSample = trust; dashboardView?.refresh(); return result; })
      .finally(() => { analyticsRunning = null; });
    return analyticsRunning;
  }
  const hud = createUI({ doc, h, stats, head, bar, foot, minimap, notifications, details, fields: detailFields, sections, actions, dialogs: { issue: permit?.dialog, pull: review }, session: chat || simChat, face, octicon, swatch, color: tone => hex(theme[tone]), category: index => hex(theme.categories[index]), commands, replaceViews, localeChanged, locale, rows: () => entities(model),
    counters: options.counters, navigationButtons: options.navigationButtons, updateNumberLabel,
    analyticsChanged(enabled, metrics) {
      // A dashboard-only installation does not need a second forced state when analytics are already active.
      const refresh = enabled && (!analyticsEnabled || metrics && !analyticsMetrics);
      analyticsEnabled = enabled;
      analyticsMetrics = metrics;
      if (refresh) feedAnalytics(true).catch(error => console.warn("RepoTown analytics:", error.message));
      dashboardView?.changed();
    },
    showDashboard: id => dashboardView.show(id),
    defaultBranch: () => model.branch, browse: live?.browse, queueTable, agentTable, actionsTable,
    actionStatus(key) {
      const buttons = [...host.querySelectorAll(`dialog[open] [data-action="${key}"], .ccity-pick:not([hidden]) [data-action="${key}"]`)];
      return { mounted: !!buttons.length, visible: !!buttons.length, open: null,
        enabled: buttons.length ? buttons.some(b => !b.disabled) : null };
    },
    replaceActions, inPicker: (key, id) => VITALS[key].items().some(item => item.id === id),
    replaceRecipes(recipes) {
      agentTable?.setRecipes(recipes);
      actionsTable?.setRecipes(recipes);
    },
    templatesChanged(templates) { issueTemplates = templates; },
    projectsChanged(projects) { allProjects = projects; showProjects(true); },
    projectStatus: id => dashboardView.projectStatus(id),
    tooltipsChanged(widgets) {
      tooltipWidgets = widgets;
      if (tooltipTarget) showTooltip(tooltipItem, tooltipPoint, tooltipTarget);
    },
    database, barsChanged: schedule, cityLayers,
    lotActionsChanged(actions) {
      lotActions = actions;
      if (!buildMenu.hidden) {
        const focus = buildMenu.contains(doc.activeElement) && doc.activeElement.dataset.kind;
        const items = renderBuildItems(kindsHere(menuLot));
        if (focus) items.find(b => b.dataset.kind === focus)?.focus({ preventScroll: true });
      }
    },
    navigationChanged(groups) {
      navigationGroups = groups;
      if (list.childElementCount) refreshBuildings();
    },
    lotsChanged(styles) { localTiles.lotStyles = styles; surface.invalidateTiles?.(); refreshCardArt(); },
    tilesChanged(tiles) {
      localTiles.tileFor = tileResolver(tiles);
      localTiles.kinds = [...new Set(tiles.filter(tile => tile.ref == null).map(tile => tile.kind))].sort();
      surface.invalidateTiles?.(); refreshCardArt(); explorer.refresh();
    },
    cardsChanged: cards.replace,
    gamesChanged: cardGames.replace,
    cutScenesChanged(scenes) {
      cutScenes = scenes;
      if (playingScene && !scenes.includes(playingScene)) stopMosaic();
    },
    brands, brandsChanged() { editor?.refresh(); uploadAtlas(); schedule(); } });
  dashboardView = dashboardOverlay({ h, doc, map, buttonDock: dashboardDock,
    community,
    observability: (world.game?.production || world.production) && {
      sample: cityData.production, context: signalContext, canEdit: () => localActions() && !!world.observe,
      components: () => board?.architecture?.()?.components.map(c => c.id) ?? [],
      architecture: service => {
        const entry = serviceInspector(model.byId.get(airportId()), service);
        if (!entry) return false;
        host.append(entry);
        entry.firstElementChild.hidden = true;
        entry.firstElementChild.click();
        entry.querySelector("dialog").addEventListener("close", () => entry.remove(), { once: true });
        return true;
      },
      inspect: id => showDetails(select(id, true)), model: () => world.model,
      map: minimap && (trace => { signalContext.mapTrace = trace; minimap.applyToTown("observability"); }),
      observe(input) {
        if (!localActions()) throw new Error("Observability is read only.");
        const result = world.observe(input);
        sync();
        return result;
      },
      drill() {
        const p = world.production;
        if (!destroyed && p && localActions()) openDrill(h, host, p.config.order?.length ? p.config.order : p.engineers.map(e => e.id));
      },
    },
    cognition: world.cognition && { cognition: world.cognition, inspect: id => showDetails(select(id, true)) },
    adoption: cityData.adoption && {
      sample: cityData.adoption, model: () => world.model, community, production: !!world.game.production,
      inspect: id => showDetails(select(id, true)),
      product(action, id) {
        if (!community.canEdit()) throw new Error("Product decisions are read only.");
        board.product(action, id);
        sync();
      },
    },
    aiTrustSample: cityData.aiTrust && (() => trustSample),
    deliveryHost: { world, model: () => model, message: key => message(key), selected: () => selected,
      focus: id => select(id, true), history: () => deliveryHistory },
    projectHost: {
      model: () => model, database: () => database(hud.attentionRules), sync, icon: pickIcon, octicon,
      running: item => observed || !world.workflowStatus ? item.state === "running" : world.workflowStatus(item.id).running,
      adoption: id => ledger?.factories[id]?.adoption,
      inspect: id => openDialog(select(id, true)),
      canEdit: () => editingIssues && localActions(),
      editLabels(id, labels) {
        const changed = world.editIssue(id, { labels }, "You");
        if (changed.length) issueEdited(id, world.model.byId.get(id), changed);
      },
    },
    dialogId: `repotown-city-dashboard-${tooltipId}`, request: hud.analytics, beforeSnapshot: feedAnalytics });
  showProjects(true);
  listeners.push(panelDrag(host, map, foot, on));
  hud.update(minimapState(minimap));
  if (sound) { sound.attach(world).active(active); soundCommand(); }
  function refreshEconomy() {
    ledger = readEconomy();
    hud.update(economy(ledger, !!agentTable || model.entities.some(e => e.kind === "agent")));
    renderDaylight();
  }
  // All islands draw into one context. Move its canvas and GPU resources together
  // so visiting a town never evicts another context or retains a second map mesh.
  let recovery;
  function detachCanvas() {
    win.clearTimeout(recovery);
    for (const { event, fn, opts } of canvasListeners) canvas.removeEventListener(event, fn, opts);
    pointers.clear();
  }
  listeners.push(detachCanvas);
  function attachCanvas() {
    canvas = surface.canvas;
    cover.append(canvas);
    canvas.className = "ccity-gl";
    for (const { event, fn, opts } of canvasListeners) canvas.addEventListener(event, fn, opts);
  }
  function claimSurface() {
    if (surface.release) {
      ({ gl, prog, sprite, atlasTexture, glBuffers } = surface.release());
    } else initGL();
    attachCanvas();
    surface.invalidateTiles = () => { staticDirty = true; schedule(); };
    surface.release = () => {
      detachCanvas();
      const resources = { gl, prog, sprite, atlasTexture, glBuffers };
      gl = prog = sprite = atlasTexture = glBuffers = null;
      labels.width = labels.height = 1;
      return resources;
    };
    rendererStatus();
  }
  // Some browsers never restore an evicted context. Retry once without MSAA
  // or Retina scaling, retaining the camera and all simulation state.
  function recoverCanvas() {
    if (!gl?.isContextLost() || canvas.parentNode !== cover) return;
    const focused = doc.activeElement === canvas;
    detachCanvas();
    surface.lowPower = true;
    surface.canvas = canvas.cloneNode(false);
    canvas.remove();
    attachCanvas();
    resize();
    initGL();
    rendererStatus();
    if (focused) canvas.focus({ preventScroll: true });
  }
  function rendererStatus() {
    win.clearTimeout(recovery);
    if (gl && !gl.isContextLost()) {
      host.classList.remove("ccity-nogl");
      map.querySelector(".ccity-nogl-msg")?.remove();
      updateCanvasLabel();
      uploadAtlas();
      syncOwnerPhotos();
    } else {
      if (gl && !surface.lowPower) recovery = win.setTimeout(recoverCanvas, 1000);
      canvas.setAttribute("aria-label", `${label}. WebGL is unavailable; use the building list.`);
      if (!host.classList.contains("ccity-nogl")) {
        host.classList.add("ccity-nogl");
        map.appendChild(h("p", { class: "ccity-nogl-msg" }, "WebGL is unavailable, so the city is shown as a list."));
      }
    }
    staticDirty = true;
  }
  if (!surface.release) claimSurface();
  function seedBirths(previous) {
    const now = clock();
    for (const e of model.entities) if (!previous || !previous.has(e.id) || previous.get(e.id).work?.unplaced) {
      const lot = plan.lots.get(e.id);
      if (!lot) continue;
      born.set(e.id, previous ? now : now + 0.15 + Math.min(1.4, Math.hypot(lot.x, lot.z) * 0.06));
    }
  }
  seenVersion = world.version; seedBirths(null); syncOwnerPhotos(); rebuildDistricts(); refreshHud();
  announceText(townSummary());
  resize(); Object.assign(camera, fitCamera());

  function update(state) {
    world.update(state, live?.lots);
    return sync();
  }
  const planetariums = createPlanetariums(world, hud.ui, sync, options.savedPlanetariums, options.extensionFiles);
  // Redraws after the world's model changed: on update(), or when a client replica merges server state.
  function needsSync() {
    return world.version !== seenVersion || catalog?.dirty || !!world.production?.otel !== !!centerId || monitor?.due();
  }
  function sync() {
    if (destroyed || (world.model === source && !needsSync())) return api;
    seenVersion = world.version;
    const before = model.byId, previous = plan, bounds = plan.bounds;
    source = world.model;
    if (catalog) ({ model, plan } = catalog.project(plan));
    else { model = source; plan = world.plan; }
    furnish(previous);
    planetariums.sync();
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
    for (const id of cameraIds) {
      if (!pads.has(id) && !cameraPosition(model.byId.get(id))) {
        cameraIds.delete(id);
        updateCameras();
      }
    }
    syncOwnerPhotos();
    if (selected && !model.byId.has(selected)) { selected = null; greeting = null; navigate("select", null); }
    if (world.pipeline && world.pipeline === lastPipeline) dashboardView.refreshDelivery();
    selectDashboardItem(model.byId.get(selected));
    if (hovered && !model.byId.has(hovered)) hovered = null;
    // A lot something was just built on is no longer free.
    if (hoverLot && !lotAt(plan, hoverLot.x, hoverLot.z)) hoverOn(null);
    if (menuLot && !lotAt(plan, menuLot.x, menuLot.z)) closeBuild(false);
    // A town that grows past its frame stays in view until the player moves the camera; the map follows its towns.
    if (!islands?.overview && ["minBx", "maxBx", "minBz", "maxBz"].some(key => plan.bounds[key] !== bounds[key])) refitTown();
    rebuildDistricts(); staticDirty = true; refreshHud(); showProjects(); dashboardView.refreshProject(); editor?.refresh(); permit?.refresh(); simChat?.refresh(); chat?.refresh(); schedule();
    return api;
  }
  const unsync = ["model:changed", "dependency:upgraded"].map(type => world.on(type, sync));
  if (!observed && !options.playlist) unsync.push(world.on("*", event => monitor?.observe(event)));
  function refreshEpisodes() {
    if (!destroyed && monitor?.due()) sync();
    if (!destroyed && cityLayers.syncEpisodes()) { staticDirty = true; schedule(); }
  }
  unsync.push(world.on("episodes:changed", refreshEpisodes));
  unsync.push(world.on("pipeline:changed", schedule));
  if (manual && world.onProductionSettled) unsync.push(world.onProductionSettled(schedule));
  unsync.push(world.on("decisions:changed", () => { if (details.open) refreshWork?.(); schedule(); }));
  // Following the real repository: every new poll updates the city and the live chip.
  function refreshLive(townChanged = false) {
    notifications?.update(inRoom() ? null : live.notifications, townChanged);
    hud.update(polling(live, live && world.rateLimits, !!chat, inRoom()));
  }
  let liveVersion = live?.version;
  const unlive = live?.on(() => {
    if (destroyed) return;
    const townChanged = live.data && live.version !== liveVersion;
    try { if (townChanged) { liveVersion = live.version; update(live.data); } } catch (err) { announceText(`GitHub data rejected: ${err.message}`); }
    refreshEpisodes();
    refreshLive(townChanged);
    refreshLink();
  });
  refreshLive();
  if (active) live?.start();
  let economyCoins = false;
  function clearCoins() {
    for (const { animation, cycles } of flights.values()) {
      animation.cancel();
      for (const cycle of cycles) cycle.finish();
    }
    flights.clear();
  }
  if (systemReduced) on(systemReduced, "change", clearCoins);
  listeners.push(clearCoins);
  function flyCoin(id, icon) {
    if (!economyCoins || !active || reducedMotion() || doc.hidden || islands?.overview) return;
    const from = api.locate(id);
    if (!from || from.x < 0 || from.x > width || from.y < 0 || from.y > height) return;
    const counter = head.querySelector(`[data-counter-icon="${icon}"]`);
    if (!counter || flights.has(counter)) return;
    const target = counter.querySelector("svg");
    if (!target?.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return;
    const end = target.getBoundingClientRect(), bounds = map.getBoundingClientRect();
    if (!end.width || !bounds.width || !bounds.height) return;
    const x = (end.left + end.width / 2 - bounds.left) * width / bounds.width;
    const y = (end.top + end.height / 2 - bounds.top) * height / bounds.height;
    const coin = target.cloneNode(true);
    coin.setAttribute("class", "ccity-economy-coin");
    map.append(coin);
    const pose = (x, y, scale) => `translate(${x}px,${y}px) scale(${scale})`;
    const animation = coin.animate([
      { transform: pose(from.x, from.y, 0.6), opacity: 0 },
      { offset: 0.12, opacity: 0.9 },
      { transform: pose((from.x + x) / 2, (from.y + y) / 2 - 32, 1) },
      { offset: 0.88, opacity: 0.9 },
      { transform: pose(x, y, 0.8), opacity: 0 },
    ], { duration: 680, easing: "ease-in-out" });
    const flight = { animation, previous: counter.querySelector("b").textContent, cycles: [] };
    flights.set(counter, flight);
    animation.onfinish = animation.oncancel = () => {
      coin.remove();
      if (flights.get(counter) !== flight) return;
      flights.delete(counter);
      for (const cycle of flight.cycles) cycle.play();
    };
  }
  // Charges, refills and adoptions change the AI Credits chips without always changing the model.
  const unecon = ["economy:charged", "economy:value", "economy:day", "economy:month", "economy:stalled", "economy:broken", "workflow:delivered"]
    .map(type => world.on(type, event => {
      if (destroyed) return;
      refreshEconomy();
      if (type === "economy:charged" && event.aic > 0) flyCoin(event.id, "aic");
      if (type === "economy:value" && event.value > 0) flyCoin(event.id, "operational-value");
      if (type === "workflow:delivered" || type === "economy:value") dashboardView.refreshProject();
      const affected = id => id && (id === event.id || id === event.agent || id === event.target || type === "economy:month" || id === HALL);
      if (tooltipTarget && affected(tooltipItem)) showTooltip(tooltipItem, tooltipPoint, tooltipTarget);
      if (details.open && affected(inspected)) refreshDetails?.();
      if (affected(editor?.id) || type === "economy:day") editor?.refresh();
      if (affected(permit?.editing)) permit.refresh();
      if (type === "economy:value" || type === "economy:month") {
        refreshBuildings();
        if (pickKey) renderPick();
      }
    }));
  const api = {
    el: host, ui: hud.ui, setCommand: hud.command, browseActions: browser.open, exploreTiles: explorer.open,
    planetariums, soc2,
    get debugId() { return debugId; },
    portalArrival(id) {
      select(id);
      greeting = null;
      if (reducedMotion()) return focus(id);
      const gate = lotOf(world.portal.id), walker = world.npc(id);
      const zoom = Math.min(width / 4, height / 3.5, Math.max(camera.k, 135));
      const lift = 0.55 / Math.tan(camera.pitch);
      moveTo({ x: (gate.x + walker.x) / 2 - lift * Math.sin(camera.yaw), z: gate.z - lift * Math.cos(camera.yaw), k: zoom });
      beacon = null;
      arrival = { id, start: simTime };
    },
    setIslands(scene, frame = false, origin = null) {
      if ((!scene || frame) && cityLayers.graphView) cityLayers.destroy();
      if (frame) cameraActivity();
      islands = scene;
      if (!scene) { greeting = null; inView = []; localVisible = true; }
      host.classList.toggle("ccity-overview", !!scene?.overview);
      if (scene?.overview) hideCursor();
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
      } else if (scene?.overview) refitTown();
      cullTowns();
      schedule();
    },
    get model() { return model; },
    get layout() { return plan; },
    physicalGame() {
      const viewers = islands ? islands.tiles.filter(t => t.viewer).map(t => t.viewer) : [api];
      return physicalGame(viewers, tileSets, theme ?? readTheme());
    },
    advanceNeighbor(dt) {
      const before = model;
      simTime += dt;
      if (manual) wall += dt / gameRate;
      world.advance(dt);
      if (needsSync()) sync();
      return model !== before;
    },
    get islandRendering() {
      if (!islands) return null;
      const { budget } = islands;
      return { fps: budget.fps, slots: inView.slice(0, budget.limit).map(t => t.slot) };
    },
    /** The simulation world driving the NPCs: on/emit events, npc(id), snapshot(), errors. */
    get world() { return world; },
    // Manual clocks draw on demand, so an operator's sky needs its own repaint.
    setWeather(weather) { world.setWeather(weather); schedule(); return true; },
    cards: cards.api,
    cardGames: cardGames.api,
    cutScenes: {
      list: () => cutScenes.map(({ id, title, parameters, defaults }) => structuredClone({ id, title, parameters, defaults })),
      play: playCutScene, stop: stopMosaic,
    },
    get mosaic() { return currentMosaic() && {
      state: () => structuredClone(mosaicFrame(clock(), reducedMotion(), true)),
      analysis: () => structuredClone(mosaic.analysis),
      graphics: broadcast.inspect,
      debugGraphics(value = true) { broadcast.debug(value); schedule(); },
      seek(seconds) {
        if (!Number.isFinite(seconds) || seconds < 0) fail("mosaic.seek: expected nonnegative seconds");
        broadcast.reset();
        heldTime = seconds; schedule();
      },
      play() {
        if (heldTime !== null) mosaicStart = clock() - heldTime;
        heldTime = null; schedule();
      },
    }; },
    /** Zen mode's story director and camera: the current shot and stories, and cinematography metrics of the footage. */
    director: director && {
      state: () => ({ shot: take, stories: director.stories() }),
      metrics: (seconds = Infinity) => measure(footage.filter(s => s.t >= (footage.at(-1)?.t ?? 0) - seconds)),
    },
    update, sync, select: id => select(id), focus, rotate, zoom: f => zoom(f), fit, fitEntities, follow, stopFollowing, fullscreen, pick: (x, y) => pick(x, y),
    /** Viewport coordinates of a positioned entity, for UI anchored to the town. */
    screenPosition(id) {
      const e = model.byId.get(id), at = e && focusPosition(e);
      if (!at || width <= 1 || height <= 1) return null;
      const p = project(basis(), at.x, at.y ?? 0.3, at.z), rect = canvas.getBoundingClientRect();
      return { x: rect.left + p.x * rect.width / width, y: rect.top + p.y * rect.height / height };
    },
    isFullscreen,
    get timeTravel() { return manual && !inRoom(); },
    setSpotlight(enabled, animate = options.motion !== false) {
      if (enabled && !spotlight) staticDirty = true;
      spotlight = !!enabled;
      animateSpotlight = animate;
      schedule();
    },
    setLighting(mode) {
      if (!["solar", "day", "night"].includes(mode)) fail("invalid town lighting");
      lighting = mode;
      updateLighting();
      schedule();
    },
    /** The sound player (see sound.js), or null with options.sound false. */
    get sound() { return sound; },
    /** Toggle sound from a user gesture so browsers allow audio. */
    setSound: value => toggleSound(!!value),
    /** Opens the workflow editor for an agent factory; returns false for other buildings or when options.editor is false. */
    editWorkflow: id => { const e = resolveRef(model, id); return !!(e?.kind === "agent" && editor?.open(e.id)); },
    /** Opens the GitHub Actions crafting table for an Actions run; returns false for other buildings or without the table. */
    editActions: id => { const e = resolveRef(model, id); return !!(e?.kind === "run" && actionsTable && editor.open(e.id)); },
    editQueue: id => { const e = resolveRef(model, id); return !!(e?.kind === "queue" && queueTable && editor.open(e.id)); },
    editPlaybooks,
    closeEditor: () => editor?.close(),
    /**
     * Opens the issue permit about ref (a building or person id or GitHub reference; omit for a general issue). Returns
     * false when filing is unavailable.
     */
    newIssue: ref => fileAbout(ref ?? null),
    setIssueLabelsVisible: visible => permit?.setLabelsVisible(visible),
    cursorInfo, moveCursor,
    setKeyboardCursor(enabled) {
      keyboardCursor = enabled;
      if (gl) updateCanvasLabel();
      if (!enabled) hideCursor();
      else if (cursorAvailable() && doc.activeElement === canvas) moveCursor(0, 0);
    },
    setEconomyCoins(enabled) {
      economyCoins = enabled;
      if (!enabled) clearCoins();
    },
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
      if (chat) chat.open(lot, null, { draft: prompt });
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
    inspectPull,
    /**
     * Shows the building tooltip for a reference (an id or GitHub reference) above target, an element outside the map
     * such as a chat link; hint replaces the click hint. Returns whether an item matched.
     */
    showTooltip(ref, target, hint) {
      const item = resolveRef(model, ref);
      if (!item || !target) return false;
      const r = target.getBoundingClientRect();
      showTooltip(item.id, { x: r.left, y: r.top, above: true, hint }, target);
      return true;
    },
    /** Hides the tooltip if target is the element showing it. */
    hideTooltip(target) { if (tooltipTarget === target) hideTooltip(); },
    inspect(ref) {
      const item = resolveRef(model, ref);
      if (!item) return false;
      closePick(false);
      showDetails(item);
      return true;
    },
    closeInspector: () => details.close(),
    /** Closes the vital sign picker. */
    closeVital: () => closePick(false),
    /** Replaces the polite status announcement. */
    announce: announceText,
    /** The vital sign whose picker is open, or null. */
    pickingVital: () => pickKey,
    /** Shows or hides the minimap (omit open to read it); returns whether it is open, or false with options.minimap false. */
    minimap(open) { if (!minimap) return false; if (open !== undefined) minimap.open = open; return minimap.open; },
    /** Reads or switches the minimap's data layer by id ("status", "activity", "attention" or a custom one); null with options.minimap false. */
    minimapLayer(layer) { if (!minimap) return null; if (layer !== undefined) minimap.setLayer(layer); return minimap.layer; },
    /**
     * Adds, replaces or (with false) removes minimap layers by id ({ id: { name, hint, query, tones, empty } | false }),
     * then lists every layer as { id, name, hint, query, ghql } or { id, name, hint, picker }; [] with options.minimap false.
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
    /** The id of the building or resident whose crafting table is open, or null. */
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
      const at = focusPosition(e);
      if (!at) return null;
      const y = e.kind === "person" ? (arrival?.id === id ? at.y ?? 0.3 : 0.3) : at.airport ? 0.2 : e.kind === "playbook" || e.kind === "meeting" && !e.houseType ? heightOf(e) : heightOf(e, at) / 2;
      const p = project(basis(), at.x, y, at.z);
      return { x: p.x, y: p.y };
    },
    /** The health bars drawn in the last frame: `{ id, health, x, y, width }` in unscaled canvas pixels. */
    healthBars: () => bars.map(o => ({ ...o })),
    camera: () => ({ x: camera.x, z: camera.z, zoom: camera.k, yaw: Math.round(camera.yaw * 180 / Math.PI), pitch: Math.round(camera.pitch * 180 / Math.PI) }),
    stats: () => ({ entities: model.entities.length, people: model.people.length, flows: model.flows.length, blocks: plan.blocks.size, triangles: Math.round(triangles), renderer: gl ? "webgl" : "none" }),
    /** Renders now and returns a PNG data URL of the map, labels included. */
    snapshot() {
      if (canvas.parentNode !== cover) fail("snapshot requires the current island");
      cullTowns();
      if (!destroyed) draw(clock(), reducedMotion());
      const out = doc.createElement("canvas"); out.width = canvas.width; out.height = canvas.height;
      const ctx = out.getContext("2d"); if (gl) ctx.drawImage(canvas, 0, 0); ctx.drawImage(labels, 0, 0);
      return out.toDataURL("image/png");
    },
    resume() {
      if (canvas.parentNode !== cover) claimSurface();
      cameraActivity();
      active = true; simulator?.refresh(); syncPlayers(); lastTick = 0; sound?.active(true); live?.start(); schedule();
    },
    cancel() { active = false; clearCoins(); gameEditor?.close(); simulator?.refresh(); syncPlayers(); chat?.el.close(); simChat?.el.close(); answerReal(false); live?.stop(); sound?.active(false); hideTooltip(); win.cancelAnimationFrame(frame); frame = 0; motion = null; render(); win.cancelAnimationFrame(frame); frame = 0; },
    destroy() {
      if (destroyed) return;
      active = false;
      syncPlayers();
      chat?.el.close(); simChat?.el.close(); answerReal(false); live?.stop(); unlive?.();
      gameEditor?.close();
      simulator?.destroy();
      editor?.close(); permit?.close(); fullscreen(false); director?.destroy(); destroyed = true; untrack(debugId); sound?.destroy(); for (const off of [...unsync, ...unecon]) off?.(); observer.disconnect(); themeObserver.disconnect();
      win.cancelAnimationFrame(frame); for (const remove of listeners) remove();
      if (!options.world) world.disposeProduction?.();
      disposeTrace?.();
      notifications?.destroy();
      cityLayers.destroy();
      cardGames.destroy(); cards.destroy(); planetariums.destroy(); dashboardView.destroy(); hud.destroy(); pointers.clear(); gl?.getExtension("WEBGL_lose_context")?.loseContext(); host.remove(); themeProbe.remove();
      options.onDestroy?.();
    },
  };
  const disposeTrace = !observed && typeof world.onStep === "function" ? traceControls(api, bar) : null;
  if (options.select != null) select(options.select);
  if (options.focus != null) focus(options.focus);
  if (options.screen) fullscreen(true);
  function interaction(offset, limit) {
    const focus = doc.activeElement;
    const promptByte = gameEditor?.open ? gameEditor : null;
    const controlId = el => el.dataset.action ?? el.dataset.relation ?? el.dataset.template ?? el.dataset.control ?? el.dataset.id ?? el.dataset.key ??
      el.dataset.layer ?? el.dataset.pick ?? el.dataset.search ?? null;
    const describeControl = el => {
      const row = el.querySelector(".ccity-pick-label");
      const label = row?.textContent || el.getAttribute("aria-label") || el.labels?.[0]?.firstChild?.textContent ||
        (el.matches("button,summary") ? el.textContent : null);
      return { id: controlId(el), label, ...(row && { status: el.querySelector("small")?.textContent ?? null }) };
    };
    const focused = host.contains(focus) ? {
      role: focus.getAttribute("role") || focus.localName,
      ...(promptByte && !focus.hasAttribute("data-control") ? { id: focus.dataset.block ?? null, label: null } : describeControl(focus)),
    } : null;
    const lab = host.querySelector("dialog.lab[open]");
    // Any other modal that holds focus (Layers, Settings, Trace slice) lists its own controls.
    const modal = [...host.querySelectorAll("dialog[open]")].find(d => d.contains(focus) && d !== chat?.el && d !== simChat?.el);
    const panel = promptByte ?? lab ?? modal ?? (explorer.dialog.open ? explorer.dialog : browser.dialog.open ? browser.dialog : details.open ? details : permit?.isOpen ? permit.el : editor?.id ? editor.el : pickKey ? pickMenu : minimap?.open ? minimap.el : null);
    const selector = promptByte ? "button[data-control^='promptbyte.']" : panel === pickMenu ? "button[data-id],input[type=search]" : "button,summary";
    const describedBy = el => el.getAttribute("aria-describedby")?.split(/\s+/).map(id => doc.getElementById(id)).filter(note => note && !note.hidden)
      .map(note => note.textContent.trim()).filter(Boolean).join(" ");
    const buttons = panel ? [...panel.querySelectorAll(selector)].filter(b => b.checkVisibility()) : [];
    const controls = buttons.slice(offset, offset + limit).map(b => ({
      ...describeControl(b), enabled: !b.disabled,
      reason: b.disabled ? b.title || describedBy(b) || b.getAttribute("aria-label") || null : null,
    }));
    return { focused, controls, controlCount: buttons.length, minimap: hud.minimapDiagnostics() };
  }
  // RepoTown.diagnostics() and query() (debug.js) read this viewer's game state; destroy() drops it. Tracked
  // last, so a viewer whose options throw never registers.
  const debugId = track({ id: options.id, el: host, world, live: () => !!live, webMcp: options.webMcp !== false,
    viewer: catalog || world.game?.production || world.production ? api : null, campaign: options.campaign,
    active: () => active, selected: () => selected, editing: () => editor?.id ?? null, camera: api.camera, fitEntities, director: api.director,
    guideActions, inspectPull, history, navigate, interaction, navigation: () => ({ picker: pickKey, inspected: details.open ? inspected : null,
      filingIssue: api.filingIssue(), editingIssue: api.editingIssue(), navigationStep }),
    wallTime: () => api.timeTravel ? wall : null, advanceTime, snapshot: api.snapshot, ui: hud.diagnostics, uiResolution,
    cardGames: cardGames.api.inspect,
    mosaic: () => currentMosaic() && { timeline: mosaic.analysis, graphics: broadcast.inspect() },
    tile: sampleTile,
    analytics: message => ["dashboardSnapshot", "getDashboard", "getPanel"].includes(message.op) ?
      hud.settleAnalytics().then(() => feedAnalytics(true)).then(() => hud.analytics(message)) : hud.analytics(message) });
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
    refreshPipeline();
    for (const extension of options.extensions ?? []) {
      try { hud.ui.install(extension); }
      catch (err) {
        if (!(err instanceof TypeError || err instanceof RangeError)) throw err;
        console.warn("RepoTown UI:", err.message);
      }
    }
    if (cityData.aiTrust) hud.ui.install(aiTrustManifest);
    if (community) hud.ui.install(communityManifest);
    if (world.cognition) hud.ui.install(cognitionManifest);
    if (cityData.adoption) hud.ui.install(adoptionManifest);
    if (world.game?.production || world.production) hud.ui.install(observabilityManifest);
    if (world.ecosystem && minimap) hud.ui.install(ecosystemManifest);
    if (world.ecosystem?.investigation) hud.ui.install(provenanceManifest);
    planetariums.sync();
    if (cue) playCutScene(cue.cutScene, cue.args);
    if (new URLSearchParams(win.location.search).has("diagnose")) extensionPreview(h, host, hud, promptSelection);
    minimap?.start();
    syncPlayers();
    if (room?.on) listeners.push(room.on(() => {
      syncPlayers();
      if (live) { refreshLive(); refreshLink(); }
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
