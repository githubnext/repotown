import { textBox } from "../dictation/control.js";
import { SIGNS } from "../catalog.js";

export function workState(h, octicon, item) {
  const state = item.closeReason === "not planned" ? "not-planned" : item.state;
  const [icon, tone] = SIGNS[`${item.kind}:${state}`];
  const label = item.state[0].toUpperCase() + item.state.slice(1);
  return h("span", { class: "ccity-work-state", "data-tone": tone },
    octicon(icon, "currentColor"), item.closeReason ? `${label} as ${item.closeReason}` : label);
}

// Only render lists and inline code. Repository HTML and links stay literal text.
function description(h, body) {
  const blocks = [];
  let list, paragraph;
  for (const line of body.split(/\r?\n/)) {
    const bullet = /^[-*+] +(.+)$/.exec(line);
    const parts = (bullet?.[1] ?? line).split(/(`[^`]+`)/).map((part, i) =>
      i % 2 ? h("code", {}, part.slice(1, -1)) : part);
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

export function dialogFields(h, n, maxTitle, maxBody) {
  const title = h("input", { type: "text", id: `ccity-is-name-${n}`, class: "ccity-is-name", maxlength: String(maxTitle), required: "", autocomplete: "off", placeholder: "What needs doing?" });
  const body = h("textarea", { id: `ccity-is-body-${n}`, class: "ccity-is-body", rows: "5", maxlength: String(maxBody), placeholder: "Add a description (Markdown supported)" });
  const bodyField = h("div", { class: "ccity-is-fields" }, h("label", { for: body.id }, "Description"), textBox(body));
  const comment = h("textarea", { id: `ccity-is-comment-${n}`, class: "ccity-is-comment", rows: "3", maxlength: String(maxBody), placeholder: "Write a comment (Markdown supported)" });
  const post = h("button", { type: "button", class: "ccity-is-post" }, "Comment");
  const feedback = h("span", { role: "status" });
  const composer = h("div", { class: "ccity-is-fields", hidden: true }, h("label", { for: comment.id }, "Add a comment"), textBox(comment),
    h("div", { class: "ccity-is-comment-actions" }, feedback, post));
  const fields = {
    title: [h("label", { for: title.id }, "Title"), textBox(title)],
    description: [bodyField], comment: [composer],
  };
  return { fields, title, body, comment, post, feedback, composer };
}

export function dialogChip(h, text, pressed, color, onClick) {
  const button = h("button", { type: "button", class: "ccity-is-chip", "aria-pressed": String(pressed) },
    ...(color ? [h("span", { class: "ccity-is-dot", style: `background:${color}`, "aria-hidden": "true" })] : []), text);
  button.addEventListener("click", () => {
    const group = button.parentElement;
    onClick();
    [...group.children].find(child => child.textContent === text)?.focus({ preventScroll: true });
  });
  return button;
}

// Contributions position host-owned nodes, never commands or draft values.
export function dialogLayout(h, form, fields, status, actions) {
  const footer = h("div", { class: "ccity-is-actions" });
  let layout = [];
  function arrange(next) {
    if (layout.length === next.length && layout.every((c, i) => c === next[i])) return;
    layout = next;
    const active = form.ownerDocument.activeElement;
    const restore = form.contains(active);
    footer.replaceChildren(...layout.flatMap(({ control }) => actions[control] ?? []));
    form.replaceChildren(...layout.flatMap(({ control }) => fields[control] ?? []), status, footer);
    if (restore) active.focus({ preventScroll: true });
  }
  return { arrange, status(entry) {
    const node = fields[entry.control]?.[0] ?? actions[entry.control];
    const mounted = !!node && layout.includes(entry);
    const open = mounted && !form.closest("[hidden]");
    return { mounted, visible: open && !node.hidden, open, enabled: null };
  } };
}
