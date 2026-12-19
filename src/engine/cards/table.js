import { elements } from "../dom.js";
import { OCTICONS, octiconSvg } from "../octicons.js";
import { fail } from "../util.js";
import { drawSide } from "./ground.js";
import { CSS } from "./style.js";

const text = value => typeof value === "string" && value.trim();
function unique(items, seen = new Set()) {
  if (!Array.isArray(items)) fail("Expected a card table list");
  for (const item of items) {
    if (!text(item?.id) || seen.has(item.id)) fail(`Missing or duplicate card table id: ${item?.id}`);
    seen.add(item.id);
  }
}
function validate({ zones, status = "", hint = "" }) {
  unique(zones);
  if (typeof status !== "string" || typeof hint !== "string") fail("Invalid card table message");
  const ids = new Set();
  for (const zone of zones) {
    if (!text(zone.label) || !["left", "right", "bottom"].includes(zone.placement)) fail(`Invalid card zone: ${zone.id}`);
    unique(zone.cards, ids);
    for (const card of zone.cards) {
      const { face = "up", title, subtitle = "", body = "", fields = [], icon, actions = [] } = card;
      if (face !== "down" && (face !== "up" || !text(title) || typeof subtitle !== "string" || typeof body !== "string" ||
          (icon !== undefined && (!text(icon) || !Object.hasOwn(OCTICONS, icon))) ||
          !Array.isArray(fields) || fields.some(field => !text(field?.label) || !(text(field.value) || Number.isFinite(field.value)))))
        fail(`Invalid card face: ${card.id}`);
      unique(actions);
      for (const action of actions) {
        if (!text(action.label) || (action.disabled !== undefined && typeof action.disabled !== "boolean")) fail(`Invalid card action: ${action.id}`);
      }
    }
  }
}

// Only move nodes whose order changed. Appending a draw must not blur the focused card or action.
function reconcile(parent, items, create, update) {
  const old = new Map(Array.from(parent.children, node => [node.dataset.key, node]));
  items.forEach((item, index) => {
    const node = old.get(item.id) ?? create(item);
    old.delete(item.id);
    node.dataset.key = item.id;
    update(node, item);
    if (parent.children[index] !== node) parent.insertBefore(node, parent.children[index] ?? null);
  });
  for (const node of old.values()) node.remove();
}

export function createCardTable(map, onIntent) {
  const doc = map.ownerDocument, h = elements(doc);
  const icon = name => octiconSvg(doc, OCTICONS[name], "currentColor");
  const button = (className, onclick, ...children) => h("button", { type: "button", class: className, onclick }, children);
  const close = button("card-close", dismiss, icon("x"));
  close.setAttribute("aria-label", "Close card");
  const detail = h("div", { class: "card-detail" }), actions = h("div", { class: "card-actions" });
  const inspector = h("section", { class: "card-inspector", role: "dialog", hidden: true }, close, detail, actions);
  const status = h("span", { role: "status" }), hint = h("span", { class: "card-hint" });
  const area = name => h("div", { class: `card-${name}` });
  const left = area("left"), right = area("right"), bottom = area("bottom");
  const hud = h("div", { class: "card-hud" }, bottom, h("div", { class: "card-messages" }, status, hint));
  const root = h("div", { class: "ccity-cards" }, h("style", { textContent: CSS }), left, right, hud, inspector);
  map.append(root);
  let selected, schedule;
  const ground = { left: [], right: [] };

  function face(card) {
    if (card.face === "down") return [h("strong", {}, "Face down")];
    return [
      card.icon && icon(card.icon),
      card.subtitle && h("span", { class: "card-subtitle" }, card.subtitle),
      h("strong", {}, card.title),
      card.body && h("span", { class: "card-body" }, card.body),
      ...(card.fields ?? []).map(field => h("span", { class: "card-field" }, `${field.label}: `, h("b", {}, field.value))),
    ].filter(Boolean);
  }
  function clearSelection() {
    selected.setAttribute("aria-pressed", "false");
    inspector.hidden = true;
    actions.replaceChildren();
    detail.replaceChildren();
    selected = null;
  }
  function dismiss() {
    selected.focus({ preventScroll: true });
    clearSelection();
  }
  function inspect(node, zone, card) {
    if (selected && selected !== node) selected.setAttribute("aria-pressed", "false");
    selected = node;
    selected.setAttribute("aria-pressed", "true");
    inspector.hidden = false;
    inspector.setAttribute("aria-label", card.face === "down" ? "Face down" : card.title);
    detail.replaceChildren(...face(card));
    reconcile(actions, card.actions ?? [], () => button("card-action", null), (control, action) => {
      control.textContent = action.label;
      control.disabled = !!action.disabled;
      control.onclick = () => onIntent({ type: "card-action", cardId: card.id, zoneId: zone.id, actionId: action.id });
    });
  }
  function createZone(zone) {
    const hand = zone.placement === "bottom";
    const row = h("div", { class: "card-row", hidden: hand });
    const label = hand ? button("card-handle", () => {
      if (row.contains(selected)) dismiss();
      row.hidden = !row.hidden;
      row.inert = row.hidden;
      label.setAttribute("aria-expanded", String(!row.hidden));
      label.focus({ preventScroll: true });
    }) : h("strong", { class: "card-label" });
    if (hand) label.setAttribute("aria-expanded", "false");
    return h("section", { class: "card-zone" }, label, row);
  }
  function updateZone(node, zone) {
    const [label, row] = node.children;
    node.setAttribute("aria-label", zone.label);
    label.replaceChildren(`${zone.label} · ${zone.cards.length}`);
    if (zone.placement === "bottom") label.prepend(icon("stack"), h("span", { class: "card-show" }, "Show "), h("span", { class: "card-hide" }, "Hide "));
    const cards = [];
    reconcile(row, zone.cards, () => button("card-face", null), (control, card) => {
      if (zone.placement !== "bottom") {
        control.title = card.face === "down" ? "Face down" : card.title;
        cards.push({ card, button: control });
      }
      control.replaceChildren(...face(card));
      control.setAttribute("aria-pressed", String(control === selected));
      control.classList.toggle("card-back", card.face === "down");
      control.onclick = () => {
        inspect(control, zone, card);
        close.focus({ preventScroll: true });
      };
      if (control === selected) inspect(control, zone, card);
    });
    if (zone.placement !== "bottom") ground[zone.placement].push({ label: label.textContent, cards });
  }
  root.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    if (selected) dismiss();
    else event.target.closest(".card-zone")?.querySelector(".card-handle[aria-expanded=true]")?.click();
  });
  function update(view) {
    validate(view);
    const focused = doc.activeElement;
    const hadFocus = root.contains(focused);
    const currentId = selected?.dataset.key ?? focused?.dataset?.key;
    ground.left.length = ground.right.length = 0;
    for (const [placement, layer] of Object.entries({ left, right, bottom }))
      reconcile(layer, view.zones.filter(zone => zone.placement === placement), createZone, updateZone);
    schedule?.();
    for (const [node, value] of [[status, view.status ?? ""], [hint, view.hint ?? ""]])
      if (node.textContent !== value) node.textContent = value;
    if (selected && !root.contains(selected)) clearSelection();
    if (hadFocus && (doc.activeElement !== focused || focused.disabled || focused.closest("[hidden]"))) {
      if (root.contains(focused) && !focused.closest("[hidden]") && !focused.disabled) {
        focused.focus({ preventScroll: true });
        return;
      }
      const card = Array.from(root.querySelectorAll(".card-face")).find(node => node.dataset.key === currentId);
      const target = selected ? close : card?.closest("[hidden]")?.parentElement.querySelector(".card-handle") ?? card ?? root.querySelector(".card-handle");
      target?.focus({ preventScroll: true });
    }
  }
  return {
    update,
    draw(frame) {
      schedule = frame.schedule;
      for (const side of ["left", "right"]) if (ground[side].length) drawSide(frame, side, ground[side]);
    },
    destroy() { root.remove(); },
  };
}
