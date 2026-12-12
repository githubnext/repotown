import { appleKeyboard, elements } from "../dom.js";
import { record } from "./audio.js";

const CSS = `
.ccity-dictating-field{padding-right:38px!important}
.ccity-mic[popover]{position:fixed;inset:auto;margin:0;padding:0;border:none;overflow:visible;background:none;color:var(--city-fg,var(--ui-hi,#f0f6fc));font:13px var(--sans,system-ui,sans-serif)}
.ccity-mic[popover] button{display:grid;place-items:center;min-width:28px;min-height:28px;padding:0;border:0;border-radius:6px;touch-action:none;user-select:none;cursor:pointer;color:inherit;background:transparent}
.ccity-mic[popover] button:is(:hover,[aria-pressed=true]){background:color-mix(in srgb,var(--city-accent,var(--ui-accent,#3fb950)) 20%,transparent)}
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

export function dictation(host) {
  const doc = host.ownerDocument, win = doc.defaultView, h = elements(doc);
  if (!win?.navigator.mediaDevices?.getUserMedia || !win.MediaRecorder || !win.OfflineAudioContext ||
      !win.Worker || !host.showPopover || doc.featurePolicy?.allowsFeature("microphone") === false) return () => {};
  const shortcut = appleKeyboard(win) ? "Control (\u2303) + Shift (\u21e7) + Space" : "Ctrl + Shift + Space";
  const hint = `Hold to dictate, or hold ${shortcut}. Release to insert. Esc cancels.`;
  if (!doc.getElementById("ccity-dictation-css")) doc.head.append(h("style", { id: "ccity-dictation-css", textContent: CSS }));
  const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", "18");
  svg.setAttribute("height", "18");
  svg.setAttribute("aria-hidden", "true");
  const path = doc.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", "M6 4a3 3 0 0 1 6 0v4a3 3 0 0 1-6 0ZM3 8a6 6 0 0 0 12 0M9 14v3M6 17h6");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.5");
  path.setAttribute("fill", "none");
  svg.append(path);
  const button = h("button", { type: "button", tabIndex: -1, title: hint, "aria-label": hint, "aria-keyshortcuts": "Control+Shift+Space" }, svg);
  const status = h("span", { role: "status" });
  const mic = h("div", { class: "ccity-mic", popover: "manual" }, button, status);
  const cancel = h("button", { type: "button" }, "Cancel");
  const download = h("button", { type: "button" }, "Download");
  const progress = h("p", { role: "status" });
  const dialog = h("dialog", { class: "ccity-download", "aria-label": "Download dictation models" },
    h("h2", {}, "Download dictation models?"),
    h("p", {}, "Whisper and Qwen need about 700 MB to 1 GB from Hugging Face, plus the inference runtime from jsDelivr."),
    h("p", {}, "Models are saved in this browser. Audio and transcripts stay on your device. Setup won’t turn on the microphone."),
    h("p", {}, "After setup, hold ", h("strong", {}, shortcut), " to dictate. Release to insert text or press Esc to cancel."),
    progress, h("div", {}, cancel, download));
  let field, worker, take, timer, prepared = false;
  const scope = new win.AbortController();
  const on = (el, type, listener) => el.addEventListener(type, listener, { capture: true, signal: scope.signal });
  function resetWorker() {
    if (worker) {
      worker.onmessage = worker.onerror = null;
      worker.terminate();
    }
    worker = null;
    prepared = false;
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
    if (take?.processing || (!prepared && !dialog.open)) resetWorker();
    finish();
  }
  function fail(message) {
    resetWorker();
    if (dialog.open) {
      progress.textContent = message;
      cancel.textContent = "Close";
    } else finish(message);
  }
  function insert(text, warning) {
    if (!take || !editable(field) || doc.activeElement !== field || field.value !== take.value ||
        field.selectionStart !== take.start || field.selectionEnd !== take.end) return finish("Selection changed. Dictation cancelled.");
    const { start, end } = take;
    if (field.maxLength >= 0 && field.value.length - (end - start) + text.length > field.maxLength) {
      return finish(`Dictation exceeds the ${field.maxLength}-character limit.`);
    }
    const target = field;
    finish();
    target.setRangeText(text, start, end, "end");
    target.dispatchEvent(new win.InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
    // setRangeText doesn't produce a native change on blur. Workflow editors
    // commit on change, while searches and issue drafts listen for input.
    target.dispatchEvent(new win.Event("change", { bubbles: true }));
    if (warning && target === field) status.textContent = warning;
  }
  function receive({ data }) {
    if (data.error) return fail(data.error);
    if (data.status) (dialog.open ? progress : status).textContent = data.status;
    else if (data.cached === false) {
      if (!field) return resetWorker();
      finish();
      progress.textContent = "";
      cancel.textContent = "Cancel";
      download.hidden = false;
      (field.closest("dialog,.ccity-pick") || host).append(dialog);
      dialog.showModal();
    } else if (data.ready) {
      prepared = true;
      dialog.close();
      status.textContent = `Ready. Hold ${shortcut} to dictate.`;
    } else if (data.cached) {
      prepared = true;
      if (take) listen(take);
    } else if (data.text) insert(data.text, data.warning);
  }
  cancel.onclick = () => {
    resetWorker();
    dialog.close();
  };
  download.onclick = () => {
    if (download.hidden || !dialog.open) return;
    download.hidden = true;
    progress.textContent = "Preparing download…";
    worker.postMessage("download");
  };
  dialog.onclose = () => {
    if (!prepared) resetWorker();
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
      worker.postMessage(audio, [audio.buffer]);
    } catch (error) {
      if (take === current) finish(error.name === "NotAllowedError" ? "Allow microphone access to dictate." : error.message);
    }
  }
  function press(pointer) {
    if (take || !editable(field)) return;
    take = { pointer, value: field.value, start: field.selectionStart, end: field.selectionEnd };
    if (prepared) return listen(take);
    status.textContent = "Checking dictation models…";
    if (worker) return;
    try {
      worker = new win.Worker(new URL("./worker.js", import.meta.url), { type: "module" });
      worker.onmessage = receive;
      worker.onerror = () => fail("Dictation worker unavailable. Try again.");
      worker.postMessage("check");
    } catch (error) { fail(error.message); }
  }
  function release() {
    if (!take || take.released) return;
    if (!take.stream) return finish("Hold to dictate.");
    take.released = true;
    stopMic();
    status.textContent = "Transcribing…";
  }
  function place() {
    if (!field) return;
    const rect = field.getBoundingClientRect();
    if (!rect.width || !rect.height) return unfocus();
    mic.style.left = `${rect.right - 34}px`;
    mic.style.top = `${rect.top + Math.min(5, (rect.height - 28) / 2)}px`;
  }
  const observer = new win.ResizeObserver(place);
  function unfocus() {
    abort();
    observer.disconnect();
    field?.classList.remove("ccity-dictating-field");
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
  on(host, "focusout", e => { if (e.target === field) unfocus(); });
  on(host, "input", e => {
    if (e.target !== field) return;
    if (take) abort();
    else status.textContent = "";
  });
  on(win, "scroll", place);
  on(win, "resize", place);
  on(win, "blur", e => { if (e.target === win && take) abort(); });
  on(win, "pagehide", abort);
  on(doc, "visibilitychange", () => { if (doc.hidden) abort(); });
  on(button, "pointerdown", e => {
    if (e.button !== 0 || !e.isPrimary) return;
    e.preventDefault();
    button.setPointerCapture(e.pointerId);
    press(e.pointerId);
  });
  on(button, "pointerup", e => { if (take?.pointer === e.pointerId) release(); });
  for (const event of ["pointercancel", "lostpointercapture"]) on(button, event, e => {
    if (take?.pointer === e.pointerId && !take.released) abort();
  });
  on(host, "keydown", e => {
    if (!field || e.isComposing) return;
    if (take && e.key === "Escape") {
      e.preventDefault(); e.stopPropagation(); abort();
    } else if (e.code === "Space" && e.ctrlKey && e.shiftKey && !e.metaKey && !e.altKey) {
      e.preventDefault(); e.stopPropagation();
      if (!e.repeat) press(null);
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
