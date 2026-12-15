import { appleKeyboard, elements, keyLabel } from "../dom.js";
import { record } from "./audio.js";
import { dictationStyles, localModels } from "./models.js";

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

const modifiers = win => appleKeyboard(win) ? "Control (\u2303) + Shift (\u21e7)" : "Ctrl + Shift";

function cleanupButton(doc) {
  const hint = `Clean up the selection or entire field (${modifiers(doc.defaultView)} + Period, then ${keyLabel("Enter", doc.defaultView)})`;
  return elements(doc)("button", { type: "button", class: "ccity-cleanup", tabIndex: -1, title: hint,
    "aria-label": hint, "aria-keyshortcuts": "Control+Shift+." },
    icon(doc, "M1 15 10 6l2 2-9 9zM7 9l2 2M5 1v5M2.5 3.5h5M14 0v5M11.5 2.5h5M15 10v6M12 13h6"));
}

/** Keep the wand in the field's layout, even while another field has focus. */
export function textBox(field) {
  const doc = field.ownerDocument;
  if (!doc.defaultView?.Worker || !field.showPopover) return field;
  return elements(doc)("span", { class: "ccity-textbox" }, field, cleanupButton(doc));
}

export function dictation(host) {
  const doc = host.ownerDocument, win = doc.defaultView, h = elements(doc);
  if (!win?.Worker || !host.showPopover) return () => {};
  const canRecord = !!(win.navigator.mediaDevices?.getUserMedia && win.MediaRecorder && win.OfflineAudioContext &&
    doc.featurePolicy?.allowsFeature("microphone") !== false);
  const shortcut = `${modifiers(win)} + Space`;
  const hint = `Hold to dictate, or hold ${shortcut}. Release to insert. Esc cancels.`;
  dictationStyles(doc);
  const button = h("button", { type: "button", tabIndex: -1, title: hint, "aria-label": hint, "aria-keyshortcuts": "Control+Shift+Space" },
    icon(doc, "M6 4a3 3 0 0 1 6 0v4a3 3 0 0 1-6 0ZM3 8a6 6 0 0 0 12 0M9 14v3M6 17h6"));
  const fallback = cleanupButton(doc);
  const status = h("span", { role: "status" });
  const mic = h("div", { class: "ccity-mic", popover: "manual" }, canRecord ? button : null, status);
  const models = localModels(doc);
  let field, wand, take, timer;
  const scope = new win.AbortController();
  const on = (el, type, listener) => el.addEventListener(type, listener, { capture: true, signal: scope.signal });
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
    if (take?.processing || take?.checking) models.cancel();
    finish();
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
  function reply(current) {
    return data => {
      if (take !== current || data.cancelled) return;
      if (data.error) finish(data.error);
      else if (data.text) insert(data.text);
    };
  }
  const showStatus = text => { status.textContent = text; };
  function run() {
    if (!unchanged(take)) return finish("Selection changed. Edit cancelled.");
    if (take.model === "speech") {
      if (take.released) return finish("Hold to dictate.");
      return listen(take);
    }
    take.processing = true;
    status.textContent = "Cleaning up text…";
    models.post({ action: "run", model: "cleanup", text: take.value.slice(take.from, take.to) }, reply(take), { onStatus: showStatus });
  }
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
      models.post({ action: "run", model: "speech", audio }, reply(current), { transfer: [audio.buffer], onStatus: showStatus });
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
    take = { model, pointer, field, value, start, end, from, to, checking: !models.ready(model) };
    if (!take.checking) return run();
    status.textContent = `Checking ${model} model…`;
    const current = take, cleanup = model === "cleanup";
    models.setup(model, {
      container: () => current.field.closest("dialog,.ccity-pick") || host,
      instructions: cleanup
        ? "After download, clean up this text using GitHub and RepoTown vocabulary. Press Esc to cancel."
        : `After setup, hold ${shortcut} to dictate. Release to insert text or press Esc to cancel.`,
      status: showStatus,
      error: message => { if (take === current) finish(message); },
      missing() {
        if (take !== current) return false;
        if (!unchanged(current)) { abort(); return false; }
        finish();
        return true;
      },
      ready(downloaded) {
        if (!downloaded) {
          if (take !== current) return;
          current.checking = false;
          return run();
        }
        if (!cleanup) return void (status.textContent = `Ready. Hold ${shortcut} to dictate.`);
        take = current;
        current.checking = false;
        run();
      },
    });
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
    wand.disabled = !field.value.trim();
    mic.style.left = `${rect.right - (canRecord ? 64 : 34)}px`;
    mic.style.top = `${rect.top + Math.min(5, (rect.height - 28) / 2)}px`;
  }
  const observer = new win.ResizeObserver(place);
  function unfocus() {
    abort();
    observer.disconnect();
    field?.classList.remove("ccity-dictating-field", "ccity-with-mic");
    // An unfocused wand can focus its field, even if the draft was cleared.
    if (wand) wand.disabled = false;
    field = wand = null;
    mic.remove();
  }
  on(host, "focusin", e => {
    if (!editable(e.target)) return;
    field = e.target;
    // Host-supplied inputs without a RepoTown wrapper still get the focused controls.
    wand = field.parentElement.matches(".ccity-textbox") ? field.nextElementSibling : fallback;
    if (wand === fallback) mic.append(wand);
    else fallback.remove();
    field.classList.add("ccity-dictating-field");
    field.classList.toggle("ccity-with-mic", canRecord);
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
  for (const event of ["input", "change"]) on(host, event, e => {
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
  on(host, "pointerdown", e => {
    if (e.target.closest(".ccity-cleanup")) e.preventDefault();
  });
  on(host, "click", e => {
    const clicked = e.target.closest(".ccity-cleanup");
    if (!clicked) return;
    const target = clicked === fallback ? field : clicked.previousElementSibling;
    if (!editable(target)) return;
    target.focus({ preventScroll: true });
    if (field === target) start("cleanup");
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
    } else if ((e.code === "Period" || (canRecord && e.code === "Space")) && e.ctrlKey && e.shiftKey && !e.metaKey && !e.altKey) {
      e.preventDefault(); e.stopPropagation();
      if (!e.repeat) {
        if (e.code === "Space") start("speech", null);
        else if (!wand.disabled && !take) wand.focus({ preventScroll: true });
      }
    }
  });
  on(win, "keyup", e => { if (take?.pointer === null && [" ", "Control", "Shift"].includes(e.key)) release(); });
  return () => {
    scope.abort();
    unfocus();
  };
}
