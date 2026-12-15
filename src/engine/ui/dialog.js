import { SIGNS } from "../catalog.js";
import { MAX_BODY } from "../issues.js";
import { withImages } from "./images.js";
import { createTimeline } from "./timeline.js";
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
      i % 2 ? h("code", {}, part.slice(1, -1)) : withImages(h, part));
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

export function workDetails(h, octicon, authorFace, load) {
  const meta = h("div", { class: "ccity-work-meta" });
  const card = h("article", { class: "ccity-work-card", "aria-label": "Description" });
  let current, extra, error, previousBody, previousAuthor, previousDate, previousMessage;
  function render(item, defaultBranch) {
    current = item;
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
  return { meta, card, render };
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
  const el = h("div", { class: "ccity-wf ccity-is", role: "dialog", "aria-modal": "true", "aria-labelledby": header.id, hidden: true }, header.el, form);
  close.addEventListener("click", onCancel);
  cancel.addEventListener("click", onCancel);
  form.addEventListener("submit", e => { e.preventDefault(); if (!submit.disabled) onSubmit(); });
  return { el, header, about, close, form, status, footer, cancel, submit };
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
export function dialogLayout({ form, status, footer }, fields, actions, captions) {
  let layout = [];
  function arrange(next) {
    if (layout.length === next.length && layout.every((c, i) => c === next[i])) return;
    layout = next;
    for (const entry of layout) captions.get(entry.control)?.(entry);
    const active = form.ownerDocument.activeElement;
    const restore = form.contains(active);
    footer.replaceChildren(...layout.flatMap(({ control }) => actions[control] ?? []));
    form.replaceChildren(...layout.flatMap(({ control }) => fields[control] ?? []), status, footer);
    if (restore) active.focus({ preventScroll: true });
  }
  return { arrange, status(entry) {
    const node = fields[entry.control]?.[0] ?? actions[entry.control];
    const mounted = !!node && layout.includes(entry);
    const open = mounted && form.isConnected && !form.closest("[hidden], dialog:not([open])");
    return { mounted, visible: open && !node.hidden, open, enabled: null };
  } };
}

export function pullReview(h, prefix, submit) {
  const input = h("textarea", { rows: 1, maxLength: MAX_BODY, "data-control": "pull.review" });
  const help = h("small", { id: `${prefix}-review-help`, hidden: true });
  const composer = h("div", {}, input, help);
  const status = h("div", { role: "status" });
  const timeline = createTimeline(h);
  timeline.el.hidden = false;
  const summary = h("summary", { "aria-live": "polite" });
  const history = h("details", { hidden: true }, summary, timeline.el);
  const footer = h("div", { class: "ccity-review-actions" });
  const form = h("section", { class: "ccity-review", hidden: true });
  let id, message, field;
  function captions() {
    if (!message || !field) return;
    form.setAttribute("aria-label", message("review.label"));
    input.setAttribute("aria-label", field.label ?? message("review.label"));
    input.placeholder = field.placeholder ?? message("review.placeholder");
    help.hidden = !field.guidance;
    help.textContent = field.guidance ?? "";
    if (field.guidance) input.setAttribute("aria-describedby", help.id);
    else input.removeAttribute("aria-describedby");
    for (const [key, button] of Object.entries(actions)) button.textContent = message(`review.${key}`);
  }
  function action(key) {
    const button = h("button", { type: "button", "data-control": `pull.${key}` });
    button.onclick = () => {
      if (!form.closest("dialog[open]") || form.hidden || footer.hidden || button.hidden) return;
      const body = input.value.trim();
      if (!body && key !== "approve") {
        status.textContent = message("review.required");
        input.focus();
        return;
      }
      try {
        if (!submit(id, key, body)) {
          status.textContent = message("review.unavailable");
          return;
        }
        input.value = status.textContent = "";
      } catch (err) { status.textContent = err.message; }
    };
    return button;
  }
  const actions = { approve: action("approve"), requestChanges: action("requestChanges"), comment: action("comment") };
  input.oninput = () => { status.textContent = ""; };
  const layout = dialogLayout({ form, status, footer }, { review: [composer], timeline: [history] }, actions,
    new Map([["review", entry => { field = entry; captions(); }]]));
  return { ...layout, form,
    localize(translate) { message = translate; captions(); },
    render(item) {
      if (id !== item?.id) {
        input.value = status.textContent = "";
        history.open = false;
        id = item?.id;
      }
      if (!item) { form.hidden = true; return; }
      const latest = item.timeline.at(-1);
      history.hidden = !latest;
      const label = latest ? `${latest.text} (${item.timeline.length})` : "";
      if (summary.textContent !== label) summary.textContent = label;
      timeline.render(item.timeline);
      actions.approve.hidden = actions.requestChanges.hidden = item.state !== "open";
      composer.hidden = footer.hidden = item.state !== "open" && item.state !== "draft";
      form.hidden = history.hidden && footer.hidden;
    },
  };
}
