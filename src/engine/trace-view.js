import { createTrace, createTraceReplay } from "./trace.js";
import { view } from "./view.js";
import { elements } from "./dom.js";

/** Mount a separate read-only city; scrubbing never updates the original world. */
export function replayTrace(container, recording, options = {}) {
  const replay = createTraceReplay(recording, options);
  let form;
  const viewer = view(container, null, { ...options, world: replay, sound: false, editor: false, issues: false,
    sessions: false, players: false, playbooks: false, staticScene: true,
    inset(rect) {
      const inset = typeof options.inset === "function" ? options.inset(rect) : options.inset;
      return { ...inset, bottom: Math.max(inset?.bottom ?? 0, form ? rect.bottom - form.getBoundingClientRect().top : 0) };
    },
    minimap: { ...options.minimap, open: true, layer: replay.config.layer } });
  const h = elements(container.ownerDocument);
  const query = h("input", { type: "text", value: replay.config.query, "aria-label": "Trace query" });
  const derived = h("input", { type: "checkbox", checked: replay.config.derived });
  const connected = h("input", { type: "checkbox", checked: replay.config.connected });
  const layer = h("select", { "aria-label": "Replay layer" });
  const camera = h("select", { "aria-label": "Replay camera" },
    h("option", { value: "" }, "Free camera"),
    h("option", { value: "matches" }, "Query results"),
    h("option", { value: "tracked" }, "All tracked items"),
    h("option", { value: "team" }, "Visible NPCs"));
  const residents = new Map();
  camera.onchange = () => {
    const mode = camera.value;
    if (!mode) return viewer.stopFollowing();
    viewer.follow(() => {
      if (mode === "matches") return replay.matches;
      if (mode === "tracked") return replay.tracked;
      if (mode === "team") return replay.npcs.map(n => n.id);
      return [mode.slice(4)];
    }, () => { camera.value = ""; });
  };
  const slider = h("input", { type: "range", min: 0, max: replay.length - 1, step: 1, value: 0, "aria-label": "Replay time" });
  const status = h("output", { "aria-live": "polite" });
  const error = h("div", { role: "alert" });
  const events = h("ol", { "aria-label": "Tracked events" });
  const apply = h("button", { type: "submit" }, "Apply query");
  const previous = h("button", { type: "button" }, "Previous");
  const next = h("button", { type: "button" }, "Next");
  const play = h("button", { type: "button" }, "Play");
  form = h("form", { class: "ccity-trace", "aria-label": "Slice replay" },
    h("strong", {}, "Slice replay"), h("label", {}, "Visible items ", query),
    h("label", {}, derived, " Include derived work"),
    h("label", {}, connected, " Include connected items"), apply,
    h("label", {}, "Layer ", layer), h("label", {}, "Follow ", camera), previous, play, slider, next, status, error, events);
  viewer.el.append(form);
  let timer = null;
  function pause() { clearTimeout(timer); timer = null; play.textContent = "Play"; }
  function tick() {
    if (replay.position === replay.length - 1) { pause(); return; }
    replay.seek(replay.position + 1);
    refresh();
    timer = setTimeout(tick, 500);
  }
  play.onclick = () => {
    if (timer !== null) { pause(); return; }
    if (replay.position === replay.length - 1) replay.seek(0);
    play.textContent = "Pause";
    tick();
  };
  function refresh() {
    const visible = new Set(replay.npcs.map(n => n.id));
    for (const [id, option] of residents) if (!visible.has(id) && !option.selected) {
      option.remove();
      residents.delete(id);
    }
    for (const id of visible) if (!residents.has(id)) {
      const option = h("option", { value: `npc:${id}` }, id);
      residents.set(id, option);
      camera.append(option);
    }
    slider.value = String(replay.position);
    slider.setAttribute("aria-valuetext", `${replay.time.toFixed(3)} simulation seconds`);
    status.textContent = `${replay.position + 1} / ${replay.length} · ${replay.time.toFixed(3)}s · ${replay.tracked.length} tracked`;
    const sample = replay.pipeline;
    if (sample) {
      const tracked = new Set(replay.tracked), targets = sample.items.filter(item => tracked.has(item.id));
      status.textContent += ` · Town: ${sample.stock.open ?? "—"} open PRs · Filtered targets: ${targets.length}`;
      if (sample.limited) status.textContent += " · Partial detail";
      if (replay.pipelineGap) status.textContent += ` · Gap: ${replay.pipelineGap} missing decisions`;
    }
    previous.disabled = replay.position === 0;
    next.disabled = replay.position === replay.length - 1;
    events.replaceChildren(...replay.events.map(e => h("li", {}, `${e.type} ${e.target ?? e.id ?? ""}`)));
  }
  function configure(input) {
    if (input.layer && !viewer.minimapLayers().some(item => item.id === input.layer)) throw new Error(`Unknown replay layer: ${input.layer}`);
    replay.configure(input);
    viewer.minimapLayer(replay.config.layer);
    layer.value = replay.config.layer;
    query.value = replay.config.query;
    derived.checked = replay.config.derived;
    connected.checked = replay.config.connected;
    error.textContent = "";
    refresh();
  }
  form.onsubmit = event => {
    event.preventDefault();
    try { configure({ query: query.value, derived: derived.checked, connected: connected.checked }); }
    catch (err) { error.textContent = err.message; }
  };
  slider.oninput = () => { pause(); replay.seek(Number(slider.value)); refresh(); };
  previous.onclick = () => { replay.seek(replay.position - 1); refresh(); };
  next.onclick = () => { replay.seek(replay.position + 1); refresh(); };
  layer.onchange = () => configure({ layer: layer.value });
  const ready = viewer.ui.ready.then(() => {
    layer.replaceChildren(...viewer.minimapLayers().map(item => h("option", { value: item.id }, item.name)));
    configure({ layer: replay.config.layer });
  });
  const destroy = viewer.destroy;
  viewer.destroy = () => { pause(); destroy(); };
  refresh();
  return { viewer, replay, ready, configure, seek(position) { replay.seek(position); refresh(); }, destroy: () => viewer.destroy() };
}

export function traceControls(viewer, bar) {
  const h = elements(viewer.el.ownerDocument);
  const button = h("button", { type: "button", "aria-haspopup": "dialog" }, "Trace slice");
  const query = h("input", { type: "text", value: "SELECT id FROM issues", "aria-label": "Trace query" });
  const derived = h("input", { type: "checkbox", checked: true });
  const connected = h("input", { type: "checkbox" });
  const owner = h("input", { type: "text", placeholder: "Any NPC", "aria-label": "NPC ID" });
  const start = h("button", { type: "submit" }, "Start recording");
  const stop = h("button", { type: "button", disabled: true }, "Stop and replay");
  const close = h("button", { type: "button" }, "Close");
  const status = h("p", { role: "status" });
  const error = h("p", { role: "alert" });
  const target = h("div", { class: "ccity-trace-view", hidden: true });
  const form = h("form", { class: "ccity-trace-setup" },
    h("strong", {}, "Trace a world slice"),
    h("p", {}, "Record locally, then scrub a read-only copy. Optionally wait for one NPC's next playbook action."),
    h("label", {}, "Visible items ", query), h("label", {}, "NPC ID ", owner),
    h("label", {}, derived, " Include derived work"), h("label", {}, connected, " Include connected items"),
    start, stop, close, status, error);
  const dialog = h("dialog", { class: "ccity-trace-dialog", "aria-label": "Trace a world slice", closedby: "any" }, form, target);
  // A disabled button gives no hint why, so say what to do first.
  function explain() {
    stop.title = stop.disabled ? "Start recording first, then stop to replay." : "";
    start.title = start.disabled ? "Recording in progress. Stop and replay first." : "";
    // Disabling the focused button drops focus to the page, so hand it to the button that is now available.
    const active = dialog.ownerDocument.activeElement;
    if (dialog.open && (!active || active === dialog.ownerDocument.body || active === dialog || active.disabled)) (start.disabled ? stop : start).focus();
  }
  explain();
  viewer.el.append(dialog);
  dialog.addEventListener("keydown", event => event.stopPropagation());
  bar.append(button);
  let recorder = null, player = null;
  function cleanup() {
    recorder?.stop();
    player?.destroy();
    recorder = player = null;
    target.hidden = true;
    start.disabled = false;
    stop.disabled = true;
    explain();
  }
  // A rejected query stays flagged on its field, with the alert, until it is edited or a start is accepted.
  const reject = message => { error.textContent = message; query.setAttribute("aria-invalid", "true"); };
  const accept = () => { error.textContent = ""; query.removeAttribute("aria-invalid"); };
  query.addEventListener("input", accept);
  button.onclick = () => dialog.showModal();
  close.onclick = () => dialog.close();
  dialog.addEventListener("close", cleanup);
  form.onsubmit = event => {
    event.preventDefault();
    try {
      const options = { query: query.value, derived: derived.checked, connected: connected.checked,
        layer: viewer.minimapLayer() ?? "status",
        ...(owner.value.trim() && { trigger: { type: "playbook:claimed", owner: owner.value.trim() } }) };
      const next = createTrace(viewer.world, options);
      cleanup();
      recorder = next;
      start.disabled = true;
      stop.disabled = false;
      explain();
      accept();
      status.textContent = "Recording (up to 600 frames). Stop to replay. NPC triggers wait for the next matching action.";
    } catch (err) { reject(err.message); }
  };
  stop.onclick = async () => {
    stop.disabled = true;
    recorder.stop();
    if (!recorder.length) { error.textContent = "No matching NPC action was recorded. Start another trace."; start.disabled = false; stop.disabled = true; explain(); return; }
    target.hidden = false;
    try {
      player = replayTrace(target, recorder.snapshot());
      await player.ready;
      stop.disabled = true;
      start.disabled = false;
      status.textContent = "Read-only replay. The original city is unchanged.";
    } catch (err) { error.textContent = err.message; player?.destroy(); player = null; start.disabled = false; }
    explain();
  };
  return () => { cleanup(); dialog.remove(); button.remove(); };
}
