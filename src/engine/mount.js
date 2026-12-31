import { fail } from "./util.js";
import { view } from "./view.js";
import { elements } from "./dom.js";
import { dictation } from "./dictation/control.js";
import { definePlaylist, play as replayHistory } from "./playlist.js";
import { live as connectLive } from "./real.js";
import { publicRepo, parseRepo, endpoints, HOST, API } from "./github.js";
import { openSaved, listSaved, dbName } from "./saved.js";
import { renderPicker, autosave, emptyCity, loadOf, checkpointOf, FORMAT } from "./picker.js";
import { createIslands, renderBudget } from "./islands.js";
import { sharedRoom } from "./net/room.js";
import { loader } from "./loader.js";

function mount(container, options = {}) {
  const budget = renderBudget(options.renderBudget);
  const picker = options.picker === true ? {} : options.picker;
  if (picker && (typeof picker !== "object" || options.world != null || options.playlist != null || options.live)) fail("picker takes data at most: not world, playlist or live");
  let liveClient = options.live === true ? connectLive({ room: options.room }) : options.live || null;
  const sources = [options.data, options.world, options.playlist].filter(v => v != null).length;
  if (sources > 1 || (!sources && !picker && !liveClient)) fail("mount requires data, world, playlist, a live client or picker");
  if (options.playlist != null && typeof options.playlist !== "string" && typeof options.playlist !== "object") fail("playlist must be a playlist or the URL of a playlist JSON file");
  const h = elements(container.ownerDocument);
  const el = h("div", { class: "ccity-root", style: "position:relative;width:100%;height:100%;" });
  let viewer = null, islands = null, player = null, loading = null, failed = null, destroyed = false, waiting = null, note = null;
  const show = (data, client, lots, playbookState = options.playbookState, ecosystemState = options.ecosystemState, actionState = options.actionState, checkpoint = options.checkpoint) => {
    const surface = {};
    viewer = view(el, client ? null : data, { ...options, live: client, world: client ? undefined : options.world,
      label: options.title ?? options.label, lots: lots ?? options.lots, playbookState, ecosystemState, actionState, checkpoint }, surface);
    const maxRepos = viewer.world.game?.maxRepos ?? (options.islands ? Infinity : 1);
    const allowIslands = !options.mosaic && viewer.world.plan.features?.islands !== false && (options.islands ?? !sharedRoom(options.room));
    if (allowIslands && maxRepos > 1 && !options.world && !options.playlist && (!client || picker)) {
      islands = createIslands(h, viewer, (slot, state, live, neighborOptions = null) => {
        const neighbor = view(el, state, {
          ecosystem: !live && state && viewer.world.ecosystem?.includes(state.name) ? viewer.world.ecosystem : null,
          id: `${options.id || "town"}-island-${slot}`, live, active: false, players: false,
          game: neighborOptions?.game ?? { game: "town", features: viewer.world.plan.features }, links: !!live,
          lots: neighborOptions?.lots, playbookState: neighborOptions?.playbookState, checkpoint: neighborOptions?.checkpoint, room: options.room,
          nativeFullscreen: options.nativeFullscreen, motion: options.motion, sound: options.sound,
          counters: options.counters, navigationButtons: options.navigationButtons,
          savedPlanetariums: options.savedPlanetariums, extensionFiles: options.extensionFiles,
          assets: options.assets, webMcp: options.webMcp, modelsKey: options.modelsKey, inset: options.inset, extensions: options.extensions, locale: options.locale,
          editor: options.editor, readOnly: options.readOnly, playbooks: options.playbooks, playbookLibrary: options.playbookLibrary,
          onIssue: options.onIssue, onIssueEdit: options.onIssueEdit, onSelect: options.onSelect, onItemOpen: options.onItemOpen,
        }, surface);
        options.onReady?.(neighbor);
        return neighbor;
      }, picker || {}, { maxRepos, budget, startOnMap: options.islands === "map", onIsland: options.onIsland,
        onAssignment: options.onAssignment, neighbors: options.neighbors });
    }
    options.onReady?.(viewer);
  };
  const replay = list => {
    show(list.state(options.replay?.position ?? 0));
    player = replayHistory(viewer, list, options.replay);
  };
  const load = () => {
    if (typeof options.playlist !== "string") return replay(definePlaylist(options.playlist));
    const wait = loader(el.ownerDocument, h, "Loading city history\u2026", options.playlist);
    el.appendChild(wait.el);
    loading ||= fetch(new URL(options.playlist, el.ownerDocument.baseURI).href)
      .then(res => (res.ok ? res.json() : Promise.reject(new Error(`${options.playlist}: HTTP ${res.status}`))))
      .then(definePlaylist)
      .then(list => { wait.remove(); if (!destroyed) replay(list); })
      .catch(e => {
        wait.remove();
        if (destroyed) return;
        failed = e;
        el.appendChild(h("p", { class: "ccity-error", role: "status", style: "margin:auto;padding:24px;text-align:center;" }, `City history unavailable: ${e.message}`));
      });
  };
  // Live: mounts once the serve process has loaded the repository, showing why while it cannot.
  const goLive = (lots, onFail, repo = "") => {
    if (liveClient.data) { show(null, liveClient, lots); if (picked) afterPick(); return; }
    if (!note) { note = loader(el.ownerDocument, h, "Loading the repository from GitHub\u2026", repo); el.appendChild(note.el); }
    waiting ||= liveClient.on(() => {
      if (liveClient.error && !liveClient.data) {
        if (onFail) { const error = liveClient.error; waiting(); waiting = null; note.remove(); note = null; return onFail(error); }
        note.fail(`GitHub unavailable: ${liveClient.error}`);
      }
      if (!liveClient.data || viewer || destroyed) return;
      waiting(); waiting = null; note.remove(); note = null;
      show(null, liveClient, lots);
      if (picked) afterPick();
    });
    liveClient.start();
  };
  // The repo picker: a choice opens the repository's saved city in the deployment's database (saved.js), mounts it,
  // autosaves it, and adds a "Switch repository" button that goes back to the picker.
  let shown = null, picked = null, store = null, saver = null, turn = 0;
  const github = picker && endpoints(picker);
  const savedIn = picker && { indexedDB: picker.indexedDB, database: picker.database ??
    (github.host === HOST && github.api === API ? dbName() : `${dbName()}:${github.host}:${github.api}`) };
  const unload = () => saver?.flush();
  const win = el.ownerDocument.defaultView;
  let stopDictation;
  const hidePicker = () => {
    stopDictation?.(); stopDictation = null;
    shown?.el.remove(); shown = null;
  };
  const showPicker = error => {
    const doc = el.ownerDocument, sample = typeof options.data === "function" ? options.data() : options.data;
    shown = renderPicker(doc, h, { empty: picker.empty, sample: sample?.name || null, repos: picker.repos, github, error,
      saved: listSaved(savedIn) }, choose, forget);
    el.appendChild(shown.el);
    stopDictation = dictation(shown.el);
    shown.focus();
  };
  const forget = async repo => {
    const db = await openSaved(repo, savedIn);
    await db?.clear(); db?.close();
  };
  const afterPick = () => {
    viewer.setCommand("repository.switch", {
      title: `Showing ${picked.repo}. Go back to the repo picker`, run() { unpick(); showPicker(); },
    });
    if (store) saver = autosave(viewer.world, store, { timer: win, lotsOnly: picked.kind === "github" });
    win?.addEventListener("pagehide", unload);
  };
  const unpick = () => {
    turn++;
    win?.removeEventListener("pagehide", unload);
    saver?.stop(); saver?.flush(); saver = null;
    const db = store; store = null;
    Promise.resolve().then(() => db?.close());
    waiting?.(); waiting = null; note?.remove(); note = null;
    liveClient?.stop(); liveClient = null;
    islands?.destroy(); islands = null;
    viewer?.destroy(); viewer = null; picked = null;
  };
  async function choose(choice) {
    const mine = ++turn;
    hidePicker();
    const db = await openSaved(choice.repo, savedIn);
    const saved = await db?.get("state").catch(() => null) ?? null;
    if (mine !== turn || destroyed) { db?.close(); return; }
    store = db; picked = choice;
    const state = loadOf(saved), lots = saved?.format === FORMAT && saved.lots && typeof saved.lots === "object" ? saved.lots : undefined;
    if (choice.kind === "github") {
      liveClient = publicRepo(choice.repo, { ...github, store: db, fetch: picker.fetch, interval: picker.interval });
      return goLive(lots, error => { const repo = choice.repo; unpick(); showPicker(`Could not open ${repo}: ${error}`); }, choice.repo);
    }
    const sample = choice.sample ? (typeof options.data === "function" ? options.data() : options.data) : null;
    try {
      if (saved?.format === FORMAT && !state) fail("Invalid town save. Forget the saved town to start fresh.");
      show(state?.data ?? sample ?? emptyCity(choice.repo), null, state?.lots, state?.playbooks ?? null, state?.ecosystem, state?.actions, checkpointOf(state));
    } catch (error) {
      unpick();
      showPicker(`Could not open ${choice.repo}: ${error.message}`);
      return;
    }
    afterPick();
  }
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    hidePicker();
    player?.cancel();
    unpick();
    el.remove();
  }
  container.append(el);
  try {
    if (picker) showPicker();
    else if (liveClient) goLive();
    else if (options.playlist != null) load();
    else show(typeof options.data === "function" ? options.data() : options.data ?? null);
  } catch (error) {
    destroy();
    throw error;
  }
  return {
    el, destroy,
    get viewer() { return islands?.viewer ?? viewer; },
    get player() { return player; },
    get loading() { return loading; },
    get error() { return failed; },
    get live() { return islands ? islands.viewer.live : liveClient; },
    /** With picker: the open choice { kind: "synthetic" | "github", repo }, or null while the picker shows. */
    get repo() { return picked ? { kind: picked.kind, repo: picked.repo } : null; },
    /** With picker: opens a choice as if picked ({ kind, repo }); resolves once it is mounted or loading. */
    pick(choice) {
      if (!picker || destroyed) fail("pick needs an active picker");
      if (choice.kind === "github") choice = { ...choice, repo: parseRepo(choice.repo, github) };
      unpick(); return choose(choice);
    },
    /** With picker: writes the open city's save now. */
    save() { return saver?.flush() ?? Promise.resolve(); },
  };
}

export { mount };
