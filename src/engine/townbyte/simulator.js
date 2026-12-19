import { resolveSource, subscribeGame, subscribePreview } from "./client.js";
import { gameSource, sameRefs } from "./history.js";
import { createDisplay } from "./display.js";
import { highlightTownByte } from "./highlight.js";

const KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "KeyZ", "KeyX"];
const LABELS = ["Left", "Right", "Up", "Down", "A", "B"];

export function createSimulator(h, octicon, { world = null, id = null, active, sync = null, onReady = null, preview = null }) {
  const ref = h("div", { class: "ccity-byte-info" }), status = h("strong", { role: "status" });
  const led = h("span", { class: "ccity-byte-led" }, status);
  const screen = h("canvas", { tabIndex: 0, "aria-label": "Game screen. Arrow keys to move, Z for A and X for B." });
  const message = h("pre"), source = h("pre", { hidden: true });
  const pad = h("div", { class: "ccity-byte-pad", role: "group", "aria-label": "D-pad" });
  const actions = h("div", { class: "ccity-byte-actions" });
  const button = (label, onclick) => h("button", { type: "button", onclick }, label);
  const pause = button("Pause", () => send(state === "Paused" ? "resume" : "pause"));
  const step = button("Step", () => send("step"));
  const restart = button("Restart", () => { release(); send("restart"); });
  const retry = button("Retry", () => { stop(); refresh(); });
  const shell = h("div", { class: "ccity-byte-shell" },
    h("div", { class: "ccity-byte-brand" }, octicon("git-branch", "currentColor"), preview ? "Preview" : "TownByte", led),
    h("div", { class: "ccity-byte-display" }, screen, message, retry, source),
    h("div", { class: "ccity-byte-controls" }, pad,
      h("div", {}, actions, h("div", { class: "ccity-byte-tools" }, pause, step, restart))));
  const hint = h("small", {}, "Arrow keys to move · Z for A · X for B");
  const debugInfo = h("pre", { hidden: true, tabIndex: 0 });
  const conflicts = h("details", { class: "ccity-byte-conflicts", hidden: true });
  const panel = h("section", { class: "ccity-byte" }, ref, conflicts, shell,
    h("div", { class: "ccity-byte-readout" }, hint, debugInfo));
  const doc = panel.ownerDocument, win = doc.defaultView;
  let connection, display, current, revision, review, repo, state, latest, control = false, displayError = null;
  let presented = false;
  const inputs = new Map();
  const send = (type, mask = 0) => connection?.send(type, mask);
  function buttons() {
    let mask = 0;
    for (const i of inputs.values()) mask |= 1 << i;
    keys.forEach((key, i) => key.setAttribute("aria-pressed", String(!!(mask & (1 << i)))));
    send("input", mask);
  }
  function release() {
    inputs.clear();
    buttons();
    send("release");
  }
  const keys = LABELS.map((label, i) => {
    const key = h("button", { type: "button", "aria-label": label, "aria-pressed": "false",
      title: `${label} (${KEYS[i].replace("Key", "")})` });
    if (i < 4) {
      const arrow = octicon("arrow-right", "currentColor");
      arrow.style.rotate = `${[180, 0, -90, 90][i]}deg`;
      key.className = "ccity-bar-icon";
      key.style.gridArea = label.toLowerCase();
      key.append(arrow);
    } else key.textContent = label;
    key.onpointerdown = e => {
      if (e.button !== 0 || !control) return;
      e.preventDefault();
      screen.focus({ preventScroll: true });
      key.setPointerCapture(e.pointerId);
      inputs.set(e.pointerId, i);
      buttons();
    };
    key.onlostpointercapture = e => { if (inputs.delete(e.pointerId)) buttons(); };
    key.onclick = e => {
      if (e.detail || !control) return;
      inputs.set("click", i); buttons(); inputs.delete("click"); buttons();
    };
    (i < 4 ? pad : actions).append(key);
    return key;
  });
  panel.onkeydown = e => {
    const i = KEYS.indexOf(e.code);
    if (i < 0 || keys[i].disabled || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    if (!e.repeat) { inputs.set(e.code, i); buttons(); }
  };
  panel.onkeyup = e => { if (inputs.delete(e.code)) buttons(); };
  panel.onfocusout = e => { if (!panel.contains(e.relatedTarget)) release(); };
  function show(next, detail = "") {
    state = next;
    const label = next === "Playing" && !control ? "Spectating" : next;
    if (status.textContent !== label) {
      status.textContent = label;
      led.title = label;
      led.dataset.state = label;
    }
    screen.hidden = !["Playing", "Paused", "Finished"].includes(next);
    source.hidden = next !== "Broken";
    debugInfo.hidden = screen.hidden || !detail;
    debugInfo.textContent = debugInfo.hidden ? "" : detail;
    hint.hidden = screen.hidden || !control || !debugInfo.hidden;
    message.hidden = !screen.hidden;
    message.textContent = screen.hidden ? detail || next : "";
    retry.hidden = next !== "Unavailable";
    pause.textContent = next === "Paused" ? "Resume" : "Pause";
    restart.disabled = screen.hidden || !control;
    pause.disabled = restart.disabled || next === "Finished";
    step.disabled = !control || next !== "Paused";
    for (const key of keys) key.disabled = pause.disabled;
  }
  function receive(data) {
    latest = data;
    control = data.control;
    if (data.pixels) display.draw(data.pixels);
    if (displayError) return;
    if (onReady && !presented && !data.error && data.frame > 0) {
      const item = world.model.byId.get(id);
      if (item?.sourceRevision === data.revision) {
        presented = true;
        onReady(item);
      }
    }
    if (data.state === state && state === "Playing" && status.textContent === (control ? "Playing" : "Spectating")) return;
    const { error, debug } = data;
    if (error) {
      const lines = current.split("\n"), line = lines[error.line - 1] ?? "";
      const target = h("mark", { tabIndex: -1 }, highlightTownByte(h, line));
      source.replaceChildren(...lines.flatMap((text, i) => {
        const nodes = i === error.line - 1 ? [target] : highlightTownByte(h, text);
        return i ? ["\n", ...nodes] : nodes;
      }));
      const location = button(`main.tb:${error.line}:${error.column}`, () => {
        target.focus();
        target.scrollIntoView({ block: "nearest" });
      });
      show("Broken", ` · ${error.message}\n${line}\n${" ".repeat(error.column - 1)}^`);
      message.prepend(location);
      if (preview && error.code === "UNSET") {
        message.append("\n", button(`Add On start: Set ${error.variable} to 0`, () => preview.initialize(error.variable)));
      }
    } else {
      const opening = state === "Loading";
      show(data.state, debug ? `Next: main.tb:${debug.line}\n${Object.entries(debug.variables).map(([k, v]) => `${k} = ${v}`).join("   ")}` : "");
      if (opening && doc.activeElement?.getAttribute("aria-controls") === panel.id) screen.focus({ preventScroll: true });
    }
  }
  function stop(discardCanvas = false) {
    connection?.close();
    connection = null;
    inputs.clear();
    buttons();
    latest = null;
    presented = false;
    display?.destroy(discardCanvas);
    display = null;
    displayError = null;
    current = undefined;
    state = null;
    control = false;
    win.removeEventListener("blur", release);
  }
  function showConflicts(next) {
    if (next === review || sameRefs(next, review) && next.problem === review.problem) return;
    review = next;
    conflicts.hidden = !next?.problem;
    if (conflicts.hidden) return;
    conflicts.open = false;
    conflicts.replaceChildren(h("summary", {}, next.problem));
    if (!next.conflicts.length) return;
    const choices = next.conflicts.map((part, i) => {
      const select = h("select", { "aria-label": `Resolve conflict ${i + 1}` },
        h("option", { value: "" }, "Choose a version"),
        h("option", { value: "main" }, "Keep main"), h("option", { value: "head" }, "Keep PR"));
      const showText = value => value == null ? "(file absent)" : value ? highlightTownByte(h, value) : "(empty)";
      conflicts.append(h("fieldset", {}, h("legend", {}, `Conflict ${i + 1}`),
        "Base", h("pre", {}, showText(part.base)), "Main", h("pre", {}, showText(part.main)),
        "PR", h("pre", {}, showText(part.head)), select));
      return select;
    });
    const feedback = h("span", { role: "alert" });
    const apply = button("Resolve conflicts", async () => {
      if (choices.some(select => !select.value)) { feedback.textContent = "Choose a version for every conflict."; return; }
      apply.disabled = true;
      try {
        if (!await resolveSource(world, id, next, choices.map(select => select.value))) {
          feedback.textContent = "The source changed. Review the latest conflicts.";
          apply.disabled = false;
        }
        sync();
      } catch (error) { feedback.textContent = error.message; apply.disabled = false; }
    });
    conflicts.append(apply, feedback);
  }
  function refresh() {
    if (panel.hidden || doc.hidden || !active()) { stop(); return; }
    if (preview) {
      if (preview.source == null || current === preview.source) return;
      stop();
      ref.hidden = true;
      start(preview.source);
      return;
    }
    const item = world.model.byId.get(id), text = gameSource(item);
    if (!item) { stop(); return; }
    const name = item.kind === "hall" || item.kind === "deployment" ? item.label : item.branch || item.ref || item.id;
    showConflicts(item.sourceMerge);
    ref.textContent = `${name}${item.sourceRevision ? ` · ${item.sourceRevision}` : ""}`;
    if (current === text && revision === item.sourceRevision && repo === world.model.name && state) return;
    stop();
    if (world.connected === false) {
      show("Unavailable", "TownByte worker disconnected.");
      return;
    }
    // A replica announces its prediction before it sends the transaction to the host.
    if (world.pending) {
      show("Loading");
      return;
    }
    repo = world.model.name;
    revision = item.sourceRevision;
    start(text, item);
  }
  function start(text, item = null) {
    current = text;
    source.replaceChildren();
    if (text == null) { show("Missing source", "This revision has no main.tb."); return; }
    show("Loading");
    try {
      display = createDisplay(screen, reason => {
        displayError = reason;
        if (reason) show("Unavailable", reason);
        else if (latest) receive({ ...latest, pixels: null });
      });
      const unavailable = reason => show("Unavailable", reason);
      connection = preview ? subscribePreview(preview.worker, text, receive, unavailable) : subscribeGame(world, item, receive, unavailable);
      win.addEventListener("blur", release);
    } catch (err) { show("Unavailable", err.message); }
  }
  doc.addEventListener("visibilitychange", refresh);
  const off = world?.on("disconnected", () => {
    if (state === "Loading" && !connection) show("Unavailable", "TownByte worker disconnected.");
  });
  return { panel, refresh, destroy() { off?.(); doc.removeEventListener("visibilitychange", refresh); stop(true); } };
}
