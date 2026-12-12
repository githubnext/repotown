import { appleKeyboard, elements } from "../dom.js";
import { record } from "./audio.js";

const CSS = `
.ccity-dictating-field{padding-right:38px!important}.ccity-dictating-field.ccity-has-text{padding-right:68px!important}
.ccity-mic[popover]{position:fixed;inset:auto;margin:0;padding:0;border:none;overflow:visible;background:none;color:var(--city-fg,var(--ui-hi,#f0f6fc));font:13px var(--sans,system-ui,sans-serif)}
.ccity-mic:popover-open{display:flex;gap:2px}.ccity-mic[popover] button[hidden]{display:none}
.ccity-mic[popover] button{display:grid;place-items:center;min-width:28px;min-height:28px;padding:0;border:0;border-radius:6px;touch-action:none;user-select:none;cursor:pointer;color:inherit;background:transparent}
.ccity-mic[popover] button:is(:hover,[aria-pressed=true]){background:color-mix(in srgb,var(--city-accent,var(--ui-accent,#3fb950)) 20%,transparent)}
.ccity-mic[popover] button:focus-visible{outline:2px solid var(--city-accent,var(--ui-accent,#3fb950))}
.ccity-mic [role=status]:not(:empty){position:absolute;right:0;bottom:calc(100% + 8px);width:max-content;max-width:min(280px,80vw);padding:6px 10px;line-height:1.4;background:var(--city-bg,var(--ui-bg,#0d1117));border:1px solid var(--city-line,var(--ui-line,#3d444d));border-radius:8px;pointer-events:none}
.ccity-download{width:min(400px,90vw);box-sizing:border-box;padding:20px;border-radius:12px;border:1px solid var(--city-line,var(--ui-line,#3d444d));background:var(--city-bg,var(--ui-bg,#0d1117));color:var(--city-fg,var(--ui-hi,#f0f6fc));font:14px/1.5 var(--sans,system-ui,sans-serif)}
.ccity-download::backdrop{background:#01040999}.ccity-download h2{font-size:18px;margin:0}.ccity-download div{display:flex;gap:8px;justify-content:flex-end}
.ccity-download p{margin:12px 0;color:inherit}
.ccity-download div button{padding:6px 12px;min-height:34px;border-radius:6px;color:inherit;font:600 14px var(--sans,system-ui,sans-serif);border:1px solid var(--city-line,var(--ui-line,#3d444d));background:transparent;cursor:pointer}
.ccity-download div button:last-child{background:#1a7f37;color:#fff;border-color:transparent}
.ccity-download div button[hidden]{display:none}
`;
const editable = field => field?.matches?.("textarea:enabled:read-write,input:enabled:read-write")
  && ["textarea", "text", "search", "url", "tel"].includes(field.type);

function icon(doc, shape) {
  const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", "18");
  svg.setAttribute("height", "18");
  svg.setAttribute("aria-hidden", "true");
  const path = doc.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", shape);
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.5");
  path.setAttribute("stroke-linejoin", "round");
  path.setAttribute("fill", "none");
  svg.append(path);
  return svg;
}

export function dictation(host) {
  const doc = host.ownerDocument, win = doc.defaultView, h = elements(doc);
  if (!win?.navigator.mediaDevices?.getUserMedia || !win.MediaRecorder || !win.OfflineAudioContext ||
      !win.Worker || !host.showPopover || doc.featurePolicy?.allowsFeature("microphone") === false) return () => {};
  const modifiers = appleKeyboard(win) ? "Control (\u2303) + Shift (\u21e7)" : "Ctrl + Shift";
  const shortcut = `${modifiers} + Space`;
  const hint = `Hold to dictate, or hold ${shortcut}. Release to insert. Esc cancels.`;
  if (!doc.getElementById("ccity-dictation-css")) doc.head.append(h("style", { id: "ccity-dictation-css", textContent: CSS }));
  const button = h("button", { type: "button", tabIndex: -1, title: hint, "aria-label": hint, "aria-keyshortcuts": "Control+Shift+Space" },
    icon(doc, "M6 4a3 3 0 0 1 6 0v4a3 3 0 0 1-6 0ZM3 8a6 6 0 0 0 12 0M9 14v3M6 17h6"));
  const cleanHint = `Clean up the selection or entire field (${modifiers} + Period, then Enter)`;
  const wand = h("button", { type: "button", class: "ccity-cleanup", tabIndex: -1, title: cleanHint,
    "aria-label": cleanHint, "aria-keyshortcuts": "Control+Shift+." },
    icon(doc, "M1 15 10 6l2 2-9 9zM7 9l2 2M5 1v5M2.5 3.5h5M14 0v5M11.5 2.5h5M15 10v6M12 13h6"));
  const status = h("span", { role: "status" });
  const mic = h("div", { class: "ccity-mic", popover: "manual" }, wand, button, status);
  const cancel = h("button", { type: "button" }, "Cancel");
  const download = h("button", { type: "button" }, "Download");
  const progress = h("p", { role: "status" });
  const heading = h("h2"), size = h("p"), instructions = h("p");
  const dialog = h("dialog", { class: "ccity-download" }, heading, size,
    h("p", {}, "The model is saved in this browser. Audio and text stay on your device. Setup won’t turn on the microphone."), instructions,
    progress, h("div", {}, cancel, download));
  const prepared = new Set();
  let field, worker, take, timer, setup;
  const scope = new win.AbortController();
  const on = (el, type, listener) => el.addEventListener(type, listener, { capture: true, signal: scope.signal });
  function resetWorker() {
    if (worker) {
      worker.onmessage = worker.onerror = null;
      worker.terminate();
    }
    worker = null;
    prepared.clear();
  }
  function stopMic() {
    win.clearTimeout(timer);
    if (take?.recorder?.state === "recording") take.recorder.stop();
    take?.stream?.getTracks().forEach(track => track.stop());
    button.setAttribute("aria-pressed", "false");
  }
  function finish(message = "") {
    stopMic();
    take = null;
    status.textContent = message;
  }
  function abort() {
    if (take?.processing || take?.checking) resetWorker();
    finish();
  }
  function fail(message) {
    resetWorker();
    if (dialog.open) {
      progress.textContent = message;
      cancel.textContent = "Close";
    } else finish(message);
  }
  function unchanged(current) {
    return current && editable(field) && field === current.field && doc.activeElement === field &&
      field.value === current.value && field.selectionStart === current.start && field.selectionEnd === current.end;
  }
  function insert(text) {
    if (!unchanged(take)) return finish("Selection changed. Edit cancelled.");
    const { from, to, model } = take;
    if (model === "cleanup" && text === take.value.slice(from, to)) return finish("No changes needed.");
    if (field.maxLength >= 0 && field.value.length - (to - from) + text.length > field.maxLength) {
      return finish(`Text exceeds the ${field.maxLength}-character limit.`);
    }
    const target = field;
    finish();
    target.setRangeText(text, from, to, "end");
    target.dispatchEvent(new win.InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
    // setRangeText doesn't produce a native change on blur. Workflow editors
    // commit on change, while searches and issue drafts listen for input.
    target.dispatchEvent(new win.Event("change", { bubbles: true }));
  }
  function run() {
    if (!unchanged(take)) return finish("Selection changed. Edit cancelled.");
    if (take.model === "speech") {
      if (take.released) return finish("Hold to dictate.");
      return listen(take);
    }
    take.processing = true;
    status.textContent = "Cleaning up text…";
    worker.postMessage({ action: "run", model: "cleanup", text: take.value.slice(take.from, take.to) });
  }
  function receive({ data }) {
    if (data.error) return fail(data.error);
    if (data.status) (dialog.open ? progress : status).textContent = data.status;
    else if (data.cached === false) {
      if (!unchanged(take)) return abort();
      setup = take;
      finish();
      const cleanup = setup.model === "cleanup";
      heading.textContent = cleanup ? "Download text cleanup?" : "Download dictation?";
      dialog.setAttribute("aria-label", heading.textContent);
      size.textContent = (cleanup ? "Qwen needs about 490 to 800 MB" : "Whisper needs about 80 to 210 MB") +
        " from Hugging Face, plus the inference runtime from jsDelivr.";
      instructions.textContent = cleanup
        ? "After download, clean up this text using GitHub and RepoTown vocabulary. Press Esc to cancel."
        : `After setup, hold ${shortcut} to dictate. Release to insert text or press Esc to cancel.`;
      progress.textContent = "";
      cancel.textContent = "Cancel";
      download.hidden = false;
      (field.closest("dialog,.ccity-pick") || host).append(dialog);
      dialog.showModal();
    } else if (data.ready) {
      prepared.add(setup.model);
      dialog.close();
      if (setup.model === "cleanup") {
        take = setup;
        take.checking = false;
        run();
      } else status.textContent = `Ready. Hold ${shortcut} to dictate.`;
    } else if (data.cached) {
      prepared.add(take.model);
      take.checking = false;
      run();
    } else if (data.text) insert(data.text);
  }
  cancel.onclick = () => {
    resetWorker();
    dialog.close();
  };
  download.onclick = () => {
    if (download.hidden || !dialog.open) return;
    download.hidden = true;
    progress.textContent = "Preparing download…";
    worker.postMessage({ action: "download", model: setup.model });
  };
  dialog.onclose = () => {
    if (!prepared.has(setup.model)) resetWorker();
    setup = null;
    dialog.remove();
  };
  on(dialog, "keydown", e => e.stopPropagation());

  async function listen(current) {
    status.textContent = "Waiting for microphone…";
    try {
      const stream = await win.navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
      if (take !== current) return stream.getTracks().forEach(track => track.stop());
      current.stream = stream;
      current.recorder = new win.MediaRecorder(stream);
      status.textContent = "Listening… Release to insert";
      button.setAttribute("aria-pressed", "true");
      timer = win.setTimeout(release, 30000);
      const audio = await record(current.recorder);
      if (take !== current) return;
      if (!current.released) return finish("Microphone disconnected.");
      current.processing = true;
      worker.postMessage({ action: "run", model: "speech", audio }, [audio.buffer]);
    } catch (error) {
      if (take === current) finish(error.name === "NotAllowedError" ? "Allow microphone access to dictate." : error.message);
    }
  }
  function start(model, pointer = undefined) {
    if (take || !editable(field)) return;
    const { value, selectionStart: start, selectionEnd: end } = field;
    const whole = model === "cleanup" && start === end;
    const from = whole ? 0 : start, to = whole ? value.length : end;
    if (model === "cleanup" && !value.slice(from, to).trim()) return;
    take = { model, pointer, field, value, start, end, from, to, checking: !prepared.has(model) };
    if (!take.checking) return run();
    status.textContent = `Checking ${model} model…`;
    try {
      if (!worker) {
        worker = new win.Worker(new URL("./worker.js", import.meta.url), { type: "module" });
        worker.onmessage = receive;
        worker.onerror = () => fail("Dictation worker unavailable. Try again.");
      }
      worker.postMessage({ action: "check", model });
    } catch (error) { fail(error.message); }
  }
  function release() {
    if (!take || take.released) return;
    take.released = true;
    if (take.checking) return;
    if (!take.stream) return finish("Hold to dictate.");
    stopMic();
    status.textContent = "Transcribing…";
  }
  function place() {
    if (!field) return;
    const rect = field.getBoundingClientRect();
    if (!rect.width || !rect.height) return unfocus();
    wand.hidden = !field.value.trim();
    field.classList.toggle("ccity-has-text", !wand.hidden);
    mic.style.left = `${rect.right - (wand.hidden ? 34 : 64)}px`;
    mic.style.top = `${rect.top + Math.min(5, (rect.height - 28) / 2)}px`;
  }
  const observer = new win.ResizeObserver(place);
  function unfocus() {
    abort();
    observer.disconnect();
    field?.classList.remove("ccity-dictating-field", "ccity-has-text");
    field = null;
    mic.remove();
  }
  on(host, "focusin", e => {
    if (!editable(e.target)) return;
    field = e.target;
    field.classList.add("ccity-dictating-field");
    (field.closest("dialog,.ccity-pick") || host).append(mic);
    mic.showPopover();
    place();
    observer.observe(field);
    observer.observe(field.closest(".ccity-wf,dialog,.ccity-pick") || host);
  });
  on(host, "focusout", e => {
    if (e.target === field && e.relatedTarget !== wand) unfocus();
    if (e.target === wand && e.relatedTarget !== field) unfocus();
  });
  on(host, "input", e => {
    if (e.target !== field) return;
    if (take) abort();
    else status.textContent = "";
    place();
  });
  on(win, "scroll", place);
  on(win, "resize", place);
  on(win, "blur", e => { if (e.target === win && take) abort(); });
  on(win, "pagehide", abort);
  on(doc, "visibilitychange", () => { if (doc.hidden) abort(); });
  on(wand, "pointerdown", e => e.preventDefault());
  on(wand, "click", () => {
    field?.focus({ preventScroll: true });
    start("cleanup");
  });
  on(button, "pointerdown", e => {
    if (e.button !== 0 || !e.isPrimary) return;
    e.preventDefault();
    button.setPointerCapture(e.pointerId);
    start("speech", e.pointerId);
  });
  on(button, "pointerup", e => { if (take?.pointer === e.pointerId) release(); });
  for (const event of ["pointercancel", "lostpointercapture"]) on(button, event, e => {
    if (take?.pointer === e.pointerId && !take.released) abort();
  });
  on(host, "keydown", e => {
    if (!field || e.isComposing) return;
    if (e.target === wand) {
      if (e.key === "Escape") {
        e.preventDefault();
        field.focus({ preventScroll: true });
      }
      e.stopPropagation();
      return;
    }
    if (take && e.key === "Escape") {
      e.preventDefault(); e.stopPropagation(); abort();
    } else if (["Space", "Period"].includes(e.code) && e.ctrlKey && e.shiftKey && !e.metaKey && !e.altKey) {
      e.preventDefault(); e.stopPropagation();
      if (!e.repeat) {
        if (e.code === "Space") start("speech", null);
        else if (!wand.hidden && !take) wand.focus({ preventScroll: true });
      }
    }
  });
  on(win, "keyup", e => { if (take?.pointer === null && [" ", "Control", "Shift"].includes(e.key)) release(); });
  return () => {
    scope.abort();
    unfocus();
    resetWorker();
    dialog.remove();
  };
}
