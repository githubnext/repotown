import { ENGINES, SIGNS } from "../catalog.js";
import { MAX_BODY } from "../issues.js";
import { withImages } from "./images.js";
import { createTimeline } from "./timeline.js";
import { blockingFailure, pullDecision } from "../checks.js";
import hud from "./hud.json" with { type: "json" };

export function bindTabs(tabs, panels, changed = () => {}) {
  function select(index, focus = false) {
    panels.forEach((panel, i) => {
      panel.hidden = i !== index;
      tabs.children[i].setAttribute("aria-selected", String(!panel.hidden));
      tabs.children[i].tabIndex = panel.hidden ? -1 : 0;
    });
    if (focus) tabs.children[index].focus();
    changed();
  }
  panels.forEach((panel, i) => {
    const tab = tabs.children[i];
    tab.setAttribute("aria-controls", panel.id);
    panel.setAttribute("aria-labelledby", tab.id);
    tab.addEventListener("click", () => select(i, true));
    tab.addEventListener("keydown", event => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const step = event.key === "ArrowLeft" ? -1 : 1;
      select(event.key === "Home" ? 0 : event.key === "End" ? panels.length - 1 : (i + step + panels.length) % panels.length, true);
    });
  });
  return select;
}

export function stateBadge(h, octicon, label, icon, tone) {
  return h("span", { class: "ccity-work-state", "data-tone": tone }, octicon(icon, "currentColor"), label);
}

export function workState(h, octicon, item) {
  const state = item.closeReason === "not planned" ? "not-planned" : item.state;
  const [icon, tone] = SIGNS[`${item.kind}:${state}`];
  const label = item.state[0].toUpperCase() + item.state.slice(1);
  return stateBadge(h, octicon, item.closeReason ? `${label} as ${item.closeReason}` : label, icon, tone);
}

// Repository HTML and ordinary links stay literal text.
function description(h, body) {
  const blocks = [];
  let list, paragraph;
  for (const line of body.split(/\r?\n/)) {
    const bullet = /^[-*+] +(.+)$/.exec(line);
    const parts = (bullet?.[1] ?? line).split(/(`[^`]+`)/).flatMap((part, i) =>
      i % 2 ? h("code", {}, part.slice(1, -1)) : part.split(/(\*\*[^*]+\*\*)/).flatMap((text, j) =>
        j % 2 ? h("strong", {}, text.slice(2, -2)) : withImages(h, text)));
    if (bullet) {
      paragraph = null;
      if (!list) blocks.push(list = h("ul"));
      list.append(h("li", {}, parts));
    } else {
      list = null;
      if (!line) paragraph = null;
      else if (paragraph) paragraph.append("\n", ...parts);
      else blocks.push(paragraph = h("p", {}, parts));
    }
  }
  return blocks;
}

function checkDuration(seconds) {
  const total = Math.ceil(seconds), hours = Math.floor(total / 3600), minutes = Math.floor(total / 60) % 60;
  return [hours && `${hours}h`, minutes && `${minutes}m`, (!total || total % 60) && `${total % 60}s`].filter(Boolean).join(" ");
}

function checkPanel(h, octicon) {
  const summary = h("summary"), body = h("section");
  const panel = h("details", { class: "ccity-work-card ccity-checks", "aria-label": "Check results", open: true, hidden: true }, summary, body);
  const providers = new Map([["github-actions", "GitHub Actions"], ["azure-pipelines", "Azure Pipelines"], ["external", "External checks"]]);
  const labels = { success: "Successful", failure: "Failed", queued: "Queued", in_progress: "In progress", neutral: "Neutral",
    skipped: "Skipped", cancelled: "Cancelled", timed_out: "Timed out", action_required: "Action required", stale: "Stale" };
  function icon(state) {
    const [name, tone] = SIGNS[`run:${state}`];
    return octicon(name, `var(--_cc-${state === "queued" ? "run" : tone})`);
  }
  let previous;
  function render(item) {
    panel.hidden = !item.requiredChecks?.length && !item.checkObservations?.length;
    if (panel.hidden) return;
    const key = JSON.stringify([item.requiredChecks, item.requireCI, item.checks, item.checkObservations]);
    if (previous === key) return;
    previous = key;
    const decision = pullDecision(item);
    const required = new Set([...decision.satisfied, ...decision.pending, ...decision.failed].flatMap(rule => rule.observations));
    const groups = new Map(), counts = { failing: 0, expected: 0, pending: 0, successful: 0, skipped: 0, neutral: 0 };
    function add(provider, state, name, status, needed) {
      if (!groups.has(provider)) groups.set(provider, h("ul", { "aria-label": providers.get(provider) ?? provider }));
      groups.get(provider).append(h("li", {}, icon(state), h("span", {}, h("strong", {}, name), " ", h("small", {}, status)),
        h("span", { class: "ccity-check-badge" }, needed ? "Required" : "Optional")));
    }
    for (const rule of decision.missing) {
      counts.expected++;
      add(rule.provider ?? "Any provider", "queued", rule.app ? `${rule.app} / ${rule.context}` : rule.context,
        "Expected — Waiting for status to be reported", true);
    }
    for (const row of decision.current) {
      const result = row.conclusion ?? row.status;
      const category = !row.conclusion ? "pending" : result === "success" ? "successful" :
        result === "skipped" || result === "neutral" ? result : "failing";
      counts[category]++;
      const state = category === "failing" ? "failure" : category === "pending" ? result === "queued" ? "queued" : "running" :
        category === "successful" ? "success" : "skipped";
      const matrix = row.evidence?.leg ?? row.matrix;
      const name = [row.app !== row.provider && row.app, row.workflow !== row.context && row.workflow, row.context].filter(Boolean).join(" / ");
      const attempt = row.jobAttempt > 1 ? `${row.attempt}.${row.jobAttempt}` : row.attempt;
      const duration = row.startedAt != null && row.completedAt != null ? ` in ${checkDuration(row.completedAt - row.startedAt)}` : "";
      add(row.provider, state, matrix ? `${name} (${matrix})` : name,
        `${labels[result]}${duration}${row.tolerated ? " (tolerated)" : ""} · Attempt ${attempt}`,
        item.requiredChecks ? required.has(row) : item.requireCI !== false);
    }
    const waiting = counts.expected || counts.pending;
    const title = counts.failing ? "Some checks were not successful" : waiting ? "Some checks haven’t completed yet" :
      counts.skipped || counts.neutral ? "All checks have completed" : "All checks have passed";
    const totals = Object.entries(counts).filter(([, n]) => n).map(([label, n]) => `${n} ${label}`).join(", ");
    summary.replaceChildren(icon(counts.failing ? "failure" : waiting ? "queued" : "success"),
      h("span", { "aria-live": "polite" }, h("strong", {}, title),
        h("small", {}, `${totals} ${decision.current.length + counts.expected === 1 ? "check" : "checks"}`)),
      octicon("chevron-left", "currentColor"));
    const verdict = decision.eligible ? "Checks allow merging" : `Merging is blocked: ${decision.reasons.join("; ")}`;
    body.replaceChildren(...[...groups].map(([provider, list]) => h("section", {},
      h("header", {}, providers.get(provider) ?? provider), list)), h("p", {}, verdict));
  }
  return { panel, render };
}

export function workDetails(h, octicon, authorFace, load) {
  const meta = h("div", { class: "ccity-work-meta" });
  const card = h("article", { class: "ccity-work-card", "aria-label": "Description" });
  const checks = checkPanel(h, octicon);
  let current, extra, error, previousBody, previousAuthor, previousDate, previousMessage;
  function render(item, defaultBranch) {
    current = item;
    if (item.kind === "pull") checks.render(item);
    meta.replaceChildren(workState(h, octicon, item));
    if (item.kind === "pull" && item.branch) {
      const base = extra?.base || item.base || (!load && !item.repo && defaultBranch);
      if (base) meta.append(h("code", {}, base), h("span", { "aria-label": "from" }, "\u2190"));
      meta.append(h("code", {}, item.branch));
    }
    const author = extra?.author || item.author;
    const body = extra?.body ?? item.body;
    const message = error || (load && !extra ? "Loading description\u2026" : "No description provided.");
    // Keep text selection intact while unrelated town activity refreshes the HUD.
    if (body === previousBody && author === previousAuthor && extra?.created === previousDate && message === previousMessage) return;
    previousBody = body;
    previousAuthor = author;
    previousDate = extra?.created;
    previousMessage = message;
    const header = h("header", {}, author ? authorFace(author) : "Description");
    if (extra?.created) header.append(h("time", { dateTime: extra.created }, new Date(extra.created).toLocaleDateString()));
    card.replaceChildren(header, h("div", {}, body?.trim() ? description(h, body) : h("em", {}, message)));
  }
  if (load) Promise.resolve().then(load).then(result => {
    extra = result;
    if (card.isConnected) render(current);
  }, reason => {
    error = `Could not load description: ${reason.message}`;
    if (card.isConnected) render(current);
  });
  return { meta, card, checks: checks.panel, render };
}

// Current GitHub text belongs to this dialog, never to the historical model.
export function replayDetails(h, dialog, load) {
  const result = h("div", { role: "status" });
  const button = h("button", { type: "button", class: "ccity-context-action", "data-control": "replay.item" });
  const panel = h("section", { class: "ccity-replay-details" }, button, result);
  const active = () => dialog.open && panel.isConnected;
  async function read() {
    if (!active()) return;
    button.disabled = true;
    button.textContent = "Loading current GitHub details\u2026";
    result.replaceChildren();
    try {
      const current = await load();
      if (!active()) return;
      result.append(h("article", { class: "ccity-work-card" },
        h("header", {}, current.title), h("div", {}, h("p", {}, current.body || "No description provided."))));
      button.textContent = "Hide current GitHub details";
      button.onclick = () => {
        result.hidden = !result.hidden;
        button.textContent = result.hidden ? "Show current GitHub details" : "Hide current GitHub details";
      };
    } catch (error) {
      if (!active()) return;
      result.textContent = `Could not load GitHub details: ${error.message}`;
      button.textContent = "Retry loading current GitHub details";
      button.onclick = read;
    } finally { button.disabled = false; }
  }
  queueMicrotask(read);
  return panel;
}

// Keep in sync with the full-screen dialog rules in render/style.js.
export const PHONE = "(max-width: 640px)";
const media = (node, query) => !!node.ownerDocument?.defaultView?.matchMedia?.(query).matches;
export const phoneLayout = node => media(node, PHONE);
// Focusing a text field on a touch screen raises the keyboard and zooms the page.
export const touchScreen = node => phoneLayout(node) || media(node, "(pointer: coarse)");

// Phones show dialogs full screen with a round back button at the top, like GitHub Mobile.
export function backBar(h, octicon, onBack, label = "Back") {
  const button = h("button", { type: "button", class: "ccity-back", "aria-label": label, title: label }, octicon("chevron-left", "currentColor"));
  button.addEventListener("click", onBack);
  return { el: h("div", { class: "ccity-back-bar" }, button), button };
}

// Phone dialogs slide in from the right and slide back out to the right before closing.
export function slideClose(node, close) {
  if (!node.isConnected || !phoneLayout(node) || media(node, "(prefers-reduced-motion: reduce)")) return close();
  if (node.classList.contains("ccity-leaving")) return;
  node.classList.add("ccity-leaving");
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    node.removeEventListener("animationend", end);
    node.classList.remove("ccity-leaving");
    close();
  };
  const end = e => { if (e.target === node) finish(); };
  node.addEventListener("animationend", end);
  node.ownerDocument.defaultView.setTimeout(finish, 400);
}

export function dialogForm({ h, octicon, tableHeader }, id, prefix, onCancel, onSubmit) {
  const about = h("p", { class: "ccity-is-about" });
  const close = h("button", { type: "button", "data-control": `${prefix}.dismiss`, class: "ccity-wf-x",
    title: "Cancel (Escape)", "aria-label": "Cancel (Escape)" }, octicon("x", "currentColor"));
  const header = tableHeader(id, close, about);
  const status = h("p", { class: "ccity-is-status", role: "status", "aria-live": "polite" });
  const cancel = h("button", { type: "button", "data-control": `${prefix}.cancel` }, "Cancel");
  const submit = h("button", { type: "submit", "data-control": `${prefix}.submit`, class: "ccity-is-file" });
  const footer = h("div", { class: "ccity-is-actions" }, cancel, submit);
  const form = h("form", { class: "ccity-is-form", noValidate: true }, status, footer);
  const back = backBar(h, octicon, () => slideClose(el, onCancel));
  const el = h("div", { class: "ccity-wf ccity-is", role: "dialog", "aria-modal": "true", "aria-labelledby": header.id, hidden: true }, back.el, header.el, form);
  close.addEventListener("click", onCancel);
  cancel.addEventListener("click", onCancel);
  form.addEventListener("submit", e => { e.preventDefault(); if (!submit.disabled) onSubmit(); });
  return { el, header, about, close, back: back.button, form, status, footer, cancel, submit };
}

export function dialogField(h, input, caption = "") {
  return [h("label", { for: input.id }, caption), input];
}

export function dialogFields(h, n, maxTitle, maxBody) {
  const title = h("input", { type: "text", id: `ccity-is-name-${n}`, class: "ccity-is-name", maxlength: String(maxTitle), required: "", autocomplete: "off" });
  const body = h("textarea", { id: `ccity-is-body-${n}`, class: "ccity-is-body", rows: "5", maxlength: String(maxBody) });
  const comment = h("textarea", { id: `ccity-is-comment-${n}`, class: "ccity-is-comment", rows: "3", maxlength: String(maxBody) });
  const captions = new Map();
  function field(control, input) {
    const [label, box] = dialogField(h, input);
    const help = h("small", { id: `${input.id}-help` });
    const defaults = hud.contributes.find(c => c.dialog?.target === "issue" && c.dialog.control === control).dialog;
    captions.set(control, entry => {
      label.textContent = entry.label ?? defaults.label;
      input.placeholder = entry.placeholder ?? defaults.placeholder;
      help.textContent = entry.guidance || "";
      help.hidden = !entry.guidance;
      if (entry.guidance) input.setAttribute("aria-describedby", help.id);
      else input.removeAttribute("aria-describedby");
    });
    return [label, box, help];
  }
  const post = h("button", { type: "button", class: "ccity-is-post" }, "Comment");
  const feedback = h("span", { role: "status" });
  const composer = h("div", { class: "ccity-is-fields", hidden: true }, ...field("comment", comment),
    h("div", { class: "ccity-is-comment-actions" }, feedback, post));
  const fields = {
    title: field("title", title),
    description: [h("div", { class: "ccity-is-fields" }, ...field("description", body))], comment: [composer],
  };
  return { fields, captions, title, body, comment, post, feedback, composer };
}

export function dialogChip(h, text, pressed, color, onClick) {
  const button = h("button", { type: "button", class: "ccity-is-chip", "aria-pressed": String(pressed) },
    ...(color ? [h("span", { class: "ccity-is-dot", style: `background:${color}`, "aria-hidden": "true" })] : []), text);
  button.addEventListener("click", () => {
    const group = button.parentElement;
    onClick();
    const selected = [...group.children].find(child => child.textContent === text);
    (selected ?? group.firstElementChild)?.focus({ preventScroll: true });
  });
  return button;
}

// Contributions position host-owned nodes, never commands or draft values.
export function dialogLayout({ form, footer }, fields, actions, captions) {
  let layout = [];
  function arrange(next) {
    if (layout.length === next.length && layout.every((c, i) => c === next[i])) return;
    layout = next;
    for (const entry of layout) captions.get(entry.control)?.(entry);
    const active = form.ownerDocument.activeElement;
    const restore = form.contains(active);
    footer.replaceChildren(...layout.flatMap(({ control }) => actions[control] ?? []));
    // Move the contributed fields without detaching the host's open review dialog.
    form.prepend(...layout.flatMap(({ control }) => fields[control] ?? []));
    if (restore) active.focus({ preventScroll: true });
  }
  return { arrange, status(entry) {
    const node = fields[entry.control]?.[0] ?? actions[entry.control];
    const mounted = !!node && layout.includes(entry);
    const open = mounted && node.isConnected && !node.parentElement.closest("[hidden], dialog:not([open])");
    return { mounted, visible: open && !node.hidden, open, enabled: null };
  } };
}

// Why GitHub's merge box would let (or not let) the player merge an open pull request.
function mergeState(item) {
  if (item.stack?.ready) return "ready";
  if (item.stack?.conflict) return "conflict";
  if (item.review === "changes") return "changes";
  if (item.review !== "approved") return "review";
  if (item.stack?.ciBlocked) return blockingFailure(item) ? "failing" : "checks";
  return "unavailable";
}

export function pullReview(h, octicon, prefix, submit, merge = null, queueStatus = null, close = null) {
  const open = h("button", { type: "button", "data-control": "pull.reviewChanges", "aria-haspopup": "dialog" });
  const mergeStatus = h("small", { id: `${prefix}-merge-status`, class: "ccity-merge-status", hidden: true });
  const mergeButton = h("button", { type: "button", "data-control": "pull.merge", "aria-describedby": mergeStatus.id, hidden: true });
  const closeButton = h("button", { type: "button", class: "ccity-merge-close", "data-control": "pull.close", hidden: true });
  const mergeBox = h("div", { class: "ccity-merge", hidden: true }, mergeStatus, h("span", { class: "ccity-merge-buttons" }, closeButton, mergeButton));
  let mergeKey = "", agent = "", queue = null;
  const heading = h("h3", { id: `${prefix}-review-title` });
  const input = h("textarea", { rows: 4, maxLength: MAX_BODY, autofocus: true, "data-control": "pull.review" });
  const help = h("small", { id: `${prefix}-review-help`, hidden: true });
  const draft = h("small", { hidden: true });
  const footer = h("fieldset", { "aria-labelledby": heading.id });
  const status = h("div", { role: "alert", id: `${prefix}-review-error` });
  const cancel = h("button", { type: "button" });
  const send = h("button", { type: "submit", "data-control": "pull.submit" });
  const editor = h("form", { noValidate: true }, input, help, footer, draft, status, h("div", { class: "ccity-review-actions" }, cancel, send));
  const back = backBar(h, octicon, () => slideClose(dialog, () => dialog.close()));
  const dialog = h("dialog", { "aria-labelledby": heading.id, closedby: "any" }, back.el, heading, editor);
  const timeline = createTimeline(h);
  timeline.el.hidden = false;
  const summary = h("summary", { id: `${prefix}-review-latest`, "aria-live": "polite" });
  const history = h("details", { hidden: true }, summary, timeline.el);
  const form = h("section", { class: "ccity-review", hidden: true }, dialog);
  const actions = {};
  const choices = [];
  function choice(key) {
    const title = h("strong", { id: `${prefix}-review-${key}` });
    const hint = h("small", { id: `${title.id}-hint` });
    const radio = h("input", { type: "radio", name: "verdict", value: key, "data-control": `pull.${key}`,
      "aria-labelledby": title.id, "aria-describedby": hint.id, defaultChecked: key === "comment" });
    choices.push({ key, title, hint });
    actions[key] = h("label", {}, radio, h("span", {}, title, hint));
    return radio;
  }
  const comment = choice("comment"), approve = choice("approve"), changes = choice("requestChanges");
  let id, message, field;
  function captions() {
    if (!message || !field) return;
    form.setAttribute("aria-label", message("review.label"));
    open.textContent = message("review.open");
    heading.textContent = message("review.heading");
    input.setAttribute("aria-label", field.label ?? message("review.body"));
    input.placeholder = field.placeholder ?? (agent ? message("review.mention").replace("{agent}", agent) : message("review.placeholder"));
    help.hidden = !field.guidance;
    help.textContent = field.guidance ?? "";
    if (field.guidance) input.setAttribute("aria-describedby", help.id);
    else input.removeAttribute("aria-describedby");
    for (const { key, title, hint } of choices) {
      title.textContent = message(`review.${key}`);
      hint.textContent = message(`review.${key}Hint`);
    }
    draft.textContent = message("review.draft");
    cancel.textContent = message("review.cancel");
    send.textContent = message("review.submit");
    mergeButton.textContent = message(!queue ? "merge.button" : queue.queued ? "merge.remove" : "merge.add");
    mergeStatus.textContent = mergeKey ? message(`merge.${mergeKey}`) : "";
    closeButton.textContent = message("merge.close");
  }
  function clearError() {
    status.textContent = "";
    input.removeAttribute("aria-invalid");
    input.removeAttribute("aria-errormessage");
    input.required = !approve.checked;
  }
  function reset() {
    dialog.close();
    editor.reset();
    clearError();
  }
  open.onclick = () => {
    if (!form.closest("dialog[open]") || form.hidden || open.hidden) return;
    clearError();
    // Let touch players pick a verdict before the keyboard covers the choices.
    const touch = touchScreen(dialog);
    input.autofocus = !touch;
    for (const radio of [comment, approve, changes]) radio.autofocus = touch && radio.checked;
    dialog.showModal();
  };
  cancel.onclick = () => dialog.close();
  mergeButton.onclick = () => {
    if (!id || mergeButton.hidden || mergeButton.disabled || !form.closest("dialog[open]")) return;
    if (merge(id, queue)) return;
    mergeKey = "unavailable";
    captions();
  };
  closeButton.onclick = () => {
    if (!id || closeButton.hidden || !form.closest("dialog[open]")) return;
    if (close(id)) return;
    mergeKey = "unavailable";
    captions();
  };
  editor.oninput = clearError;
  editor.onsubmit = event => {
    event.preventDefault();
    if (!dialog.open || !form.closest("dialog[open]") || form.hidden || open.hidden) return;
    const key = footer.querySelector("input:checked:enabled")?.value;
    const body = input.value.trim();
    if (!key) {
      status.textContent = message("review.unavailable");
      return;
    }
    if (!body && key !== "approve") {
      status.textContent = message("review.required");
      input.setAttribute("aria-invalid", "true");
      input.setAttribute("aria-errormessage", status.id);
      input.focus();
      return;
    }
    try {
      if (!submit(id, key, body)) {
        status.textContent = message("review.unavailable");
        return;
      }
      reset();
    } catch (err) { status.textContent = err.message; }
  };
  const layout = dialogLayout({ form, footer }, { review: [open], timeline: [history] }, actions,
    new Map([["review", entry => { field = entry; captions(); }]]));
  return { ...layout, form, merge: merge ? mergeBox : null,
    localize(translate) { message = translate; captions(); },
    render(item) {
      if (id !== item?.id) {
        reset();
        history.open = false;
        id = item?.id;
      }
      if (!item) { form.hidden = mergeBox.hidden = true; return; }
      const latest = item.timeline.at(-1);
      history.hidden = !latest;
      const label = latest ? `${latest.text} (${item.timeline.length})` : "";
      if (summary.textContent !== label) summary.textContent = summary.title = label;
      if (latest) open.setAttribute("aria-describedby", summary.id);
      else open.removeAttribute("aria-describedby");
      timeline.render(item.timeline);
      draft.hidden = item.state !== "draft";
      approve.disabled = changes.disabled = item.state !== "open" || item.author === "You";
      if (approve.disabled && !comment.checked) {
        // Never submit a pending verdict as a comment if the PR becomes a draft.
        dialog.close();
        comment.checked = true;
        clearError();
      }
      open.hidden = item.state !== "open" && item.state !== "draft";
      if (open.hidden) dialog.close();
      agent = ENGINES.includes(item.author) ? item.author : "";
      const merging = !!merge && item.state === "open";
      // Merging or closing removes the focused button; read focus before either hides.
      const focused = mergeButton.ownerDocument.activeElement;
      const lost = (focused === mergeButton || focused === closeButton) && !merging;
      closeButton.hidden = !close || !merging;
      queue = merging && queueStatus?.(id);
      mergeKey = !merging ? "" : !queue ? mergeState(item) : !queue.H ? "assignment" :
        queue.queued ? (queue.reason === "Missing merge_group checks" ? "missing" : "queued") :
          queue.ready ? "eligible" : item.stack.ready ? "unavailable" : mergeState(item);
      mergeButton.hidden = mergeStatus.hidden = mergeBox.hidden = !merging;
      mergeButton.disabled = queue ? !queue.queued && !queue.ready : mergeKey !== "ready";
      mergeBox.dataset.state = mergeKey;
      captions();
      form.hidden = history.hidden && open.hidden;
      // A merge or close removes the button; keep focus in the review bar on the new timeline entry.
      if (lost && !form.hidden) (history.hidden ? open : summary).focus({ preventScroll: true });
    },
  };
}
