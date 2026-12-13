import { elements } from "../dom.js";

// One local model service per document, shared by dictation, text cleanup and Clover's /clover skill: a single
// worker, cache check, consent dialog and download. Speech uses Whisper; cleanup and commands share Qwen.
const CSS = `
.ccity-textbox{position:relative;display:grid;min-width:0}
.ccity-textbox:has(>[hidden]){display:none}
.ccity-textbox>:read-write,.ccity-dictating-field:read-write{min-width:0;padding-right:38px!important}
.ccity-dictating-field.ccity-with-mic:read-write{padding-right:68px!important}
.ccity-textbox>button.ccity-cleanup{position:absolute;right:6px;top:50%;transform:translateY(-50%)}
.ccity-textbox>textarea+button.ccity-cleanup{top:5px;transform:none}
.ccity-mic[popover]{position:fixed;inset:auto;margin:0;padding:0;border:none;overflow:visible;background:none;color:var(--city-fg,var(--ui-hi,#f0f6fc));font:13px var(--sans,system-ui,sans-serif)}
.ccity-mic:popover-open{display:flex;gap:2px}
.ccity-mic[popover] button,.ccity-textbox>button.ccity-cleanup[type=button]{display:grid;place-items:center;min-width:28px;min-height:28px;padding:0;border:0;border-radius:6px;touch-action:none;user-select:none;cursor:pointer;color:inherit;background:transparent}
.ccity-mic[popover] button:disabled{cursor:default;opacity:.55}
.ccity-mic[popover] button:enabled:is(:hover,[aria-pressed=true]),.ccity-textbox>button.ccity-cleanup:enabled:hover{background:color-mix(in srgb,var(--city-accent,var(--ui-accent,#3fb950)) 20%,transparent)}
.ccity-mic[popover] button:focus-visible,.ccity-textbox>button.ccity-cleanup:focus-visible{outline:2px solid var(--city-accent,var(--ui-accent,#3fb950))}
.ccity-textbox>:is(:disabled,[readonly])+button.ccity-cleanup{display:none}
.ccity-textbox>:placeholder-shown+button.ccity-cleanup,.ccity-textbox>button.ccity-cleanup:disabled{color:var(--_cc-muted,var(--_cp-muted,currentColor))}
.ccity-textbox>button.ccity-cleanup:disabled{cursor:default;opacity:1}
.ccity-mic [role=status]:not(:empty){position:absolute;right:0;bottom:calc(100% + 8px);width:max-content;max-width:min(280px,80vw);padding:6px 10px;line-height:1.4;background:var(--city-bg,var(--ui-bg,#0d1117));border:1px solid var(--city-line,var(--ui-line,#3d444d));border-radius:8px;pointer-events:none}
.ccity-download{width:min(400px,90vw);box-sizing:border-box;padding:20px;border-radius:12px;border:1px solid var(--city-line,var(--ui-line,#3d444d));background:var(--city-bg,var(--ui-bg,#0d1117));color:var(--city-fg,var(--ui-hi,#f0f6fc));font:14px/1.5 var(--sans,system-ui,sans-serif)}
.ccity-download::backdrop{background:#01040999}.ccity-download h2{font-size:18px;margin:0}.ccity-download div{display:flex;gap:8px;justify-content:flex-end}
.ccity-download p{margin:12px 0;color:inherit}
.ccity-download div button{padding:6px 12px;min-height:34px;border-radius:6px;color:inherit;font:600 14px var(--sans,system-ui,sans-serif);border:1px solid var(--city-line,var(--ui-line,#3d444d));background:transparent;cursor:pointer}
.ccity-download div button:last-child{background:#1a7f37;color:#fff;border-color:transparent}
.ccity-download div button[hidden]{display:none}
`;
const SIZES = {
  speech: "Whisper needs about 80 to 210 MB",
  qwen: "Qwen needs about 490 to 800 MB",
};
const HEADINGS = { speech: "Download dictation?", cleanup: "Download text cleanup?", commands: "Download Clover search?" };
// Cleanup and commands may use different Qwen precisions, so each tracks its own files.
const weights = model => model;
const services = new WeakMap();

/** Adds the microphone and model download dialog styles once per document. */
export function dictationStyles(doc) {
  if (!doc.getElementById("ccity-dictation-css")) doc.head.append(elements(doc)("style", { id: "ccity-dictation-css", textContent: CSS }));
}

/**
 * The document's local model service. `setup(model, hooks)` checks IndexedDB and asks before downloading, `post()`
 * queues a worker request whose reply arrives synchronously in `onReply`, and `cancel()` stops all work.
 * @param {Document} doc
 */
export function localModels(doc) {
  let service = services.get(doc);
  if (!service) services.set(doc, service = createService(doc));
  return service;
}

function createService(doc) {
  const win = doc.defaultView, h = elements(doc);
  dictationStyles(doc);
  const cancel = h("button", { type: "button" }, "Cancel");
  const download = h("button", { type: "button" }, "Download");
  const progress = h("p", { role: "status" });
  const heading = h("h2"), size = h("p"), privacy = h("p"), instructions = h("p");
  const dialog = h("dialog", { class: "ccity-download" }, heading, size, privacy, instructions,
    progress, h("div", {}, cancel, download));
  dialog.addEventListener("keydown", e => e.stopPropagation());
  const prepared = new Set();
  /** @type {{ message: any, sent?: boolean, transfer?: Transferable[], onReply: (data: any) => void, onStatus?: (text: string) => void }[]} */
  let queue = [];
  let worker = null, setup = null;

  function start() {
    if (worker) return worker;
    worker = new win.Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    worker.onmessage = receive;
    worker.onerror = () => fail("Local model worker unavailable. Try again.");
    return worker;
  }
  function send() {
    const next = queue[0];
    if (!next || next.sent) return;
    next.sent = true;
    try { start().postMessage(next.message, next.transfer || []); }
    catch (error) { fail(error.message); }
  }
  function receive({ data }) {
    if (data.status) {
      if (dialog.open) progress.textContent = data.status;
      else queue[0]?.onStatus?.(data.status);
      return;
    }
    const done = queue.shift();
    send();
    done?.onReply(data);
  }
  function fail(message) {
    const pending = queue;
    reset();
    for (const request of pending) request.onReply({ error: message });
  }
  function reset() {
    if (worker) {
      worker.onmessage = worker.onerror = null;
      worker.terminate();
    }
    worker = null;
    queue = [];
    prepared.clear();
  }
  function post(message, onReply, { transfer = undefined, onStatus = undefined } = {}) {
    queue.push({ message, transfer, onReply, onStatus });
    send();
  }
  function finishSetup(ok) {
    const current = setup;
    setup = null;
    if (dialog.open) dialog.close();
    dialog.remove();
    if (!current) return;
    if (ok) current.hooks.ready?.(true);
    else current.hooks.cancelled?.();
  }
  cancel.onclick = () => {
    if (setup && !prepared.has(weights(setup.model))) reset();
    finishSetup(false);
  };
  download.onclick = () => {
    if (download.hidden || !dialog.open || !setup) return;
    const { model } = setup;
    download.hidden = true;
    progress.textContent = "Preparing download…";
    post({ action: "download", model }, data => {
      if (setup?.model !== model) return;
      if (data.error) {
        progress.textContent = data.error;
        cancel.textContent = "Close";
        return;
      }
      prepared.add(weights(model));
      finishSetup(true);
    });
  };
  dialog.addEventListener("close", () => {
    if (!setup) return;
    if (!prepared.has(weights(setup.model))) reset();
    finishSetup(false);
  });

  return {
    /** Whether the model is known to be on this device for this session. */
    ready: model => prepared.has(weights(model)),
    post,
    /**
     * Makes `model` available: checks storage, then asks before downloading. Hooks: `container()` for the dialog,
     * `instructions`, `missing()` returning false to skip the dialog, `ready(downloaded)`, `cancelled()`,
     * `error(message)` and `status(text)`.
     */
    setup(model, hooks) {
      if (prepared.has(weights(model))) return hooks.ready?.(false);
      post({ action: "check", model }, data => {
        if (data.error) return hooks.error?.(data.error);
        if (data.cancelled) return hooks.cancelled?.();
        if (data.cached) {
          prepared.add(weights(model));
          return hooks.ready?.(false);
        }
        if (hooks.missing?.() === false) return;
        if (setup) finishSetup(false);
        setup = { model, hooks };
        heading.textContent = HEADINGS[model] || HEADINGS.cleanup;
        dialog.setAttribute("aria-label", heading.textContent);
        size.textContent = `${SIZES[model === "speech" ? "speech" : "qwen"]} from Hugging Face, plus the inference runtime from jsDelivr.`;
        privacy.textContent = model === "speech"
          ? "The model is saved in this browser. Audio and text stay on your device. Setup won’t turn on the microphone."
          : "The model is saved in this browser. Your text stays on your device.";
        instructions.textContent = hooks.instructions || "";
        progress.textContent = "";
        cancel.textContent = "Cancel";
        download.hidden = false;
        (hooks.container?.() || doc.body).append(dialog);
        dialog.showModal();
      }, { onStatus: hooks.status });
    },
    /** Stops all model work, closing the dialog. Pending requests receive `{ cancelled: true }`. */
    cancel() {
      const pending = queue;
      reset();
      finishSetup(false);
      for (const request of pending) request.onReply({ cancelled: true });
    },
  };
}
