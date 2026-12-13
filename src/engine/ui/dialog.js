import { textBox } from "../dictation/control.js";

export function dialogFields(h, n, maxTitle, maxBody) {
  const title = h("input", { type: "text", id: `ccity-is-name-${n}`, class: "ccity-is-name", maxlength: String(maxTitle), required: "", autocomplete: "off", placeholder: "What needs doing?" });
  const body = h("textarea", { id: `ccity-is-body-${n}`, class: "ccity-is-body", rows: "5", maxlength: String(maxBody), placeholder: "Add a description (Markdown supported)" });
  const bodyField = h("div", { class: "ccity-is-fields", hidden: true }, h("label", { for: body.id }, "Description"), textBox(body));
  const comment = h("textarea", { id: `ccity-is-comment-${n}`, class: "ccity-is-comment", rows: "3", maxlength: String(maxBody), placeholder: "Write a comment (Markdown supported)" });
  const post = h("button", { type: "button", class: "ccity-is-post" }, "Comment");
  const feedback = h("span", { role: "status" });
  const composer = h("div", { class: "ccity-is-fields", hidden: true }, h("label", { for: comment.id }, "Add a comment"), textBox(comment),
    h("div", { class: "ccity-is-comment-actions" }, feedback, post));
  const fields = {
    title: [h("label", { for: title.id }, "Title"), textBox(title)],
    description: [bodyField], comment: [composer],
  };
  return { fields, title, body, bodyField, comment, post, feedback, composer };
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
