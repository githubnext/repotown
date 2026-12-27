import { elements } from "../dom.js";
import { OCTICONS, octiconSvg } from "../octicons.js";
import { clamp, fail } from "../util.js";
import { drawSide } from "./ground.js";
import { tones as TONES } from "../render/palette.js";
import { CSS } from "./style.js";

const text = value => typeof value === "string" && value.trim();
const swipeDistance = 48;
const tones = new Set(TONES);
const patterns = new Set(["grid", "dots", "stripes", "plain"]);
const octicon = name => text(name) && Object.hasOwn(OCTICONS, name);
const statIcons = Object.assign(Object.create(null), { cost: "zap", points: "trophy", score: "trophy", value: "trophy", impact: "rocket", risk: "shield", effort: "clock" });

function swipeDirection(dx, dy) {
  if (Math.abs(dy) <= Math.abs(dx) * 1.5) return;
  return dy < 0 ? "up" : "down";
}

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
      const { face = "up", title, subtitle = "", body = "", fields = [], icon, image, tone, pattern, gem = "cost", actions = [], accessibleLabel } = card;
      if (accessibleLabel !== undefined && !text(accessibleLabel)) fail(`Invalid card accessible label: ${card.id}`);
      if ((tone !== undefined && !tones.has(tone)) || (pattern !== undefined && !patterns.has(pattern)) ||
          (face !== "down" && (face !== "up" || !text(title) || typeof subtitle !== "string" || typeof body !== "string" ||
          typeof gem !== "string" || (image !== undefined && !text(image)) || (icon !== undefined && !octicon(icon)) ||
          !Array.isArray(fields) || fields.some(field => !text(field?.label) || !(text(field.value) || Number.isFinite(field.value)) ||
            (field.icon !== undefined && !octicon(field.icon))))))
        fail(`Invalid card face: ${card.id}`);
      unique(actions);
      const directions = new Set();
      for (const action of actions) {
        if (!text(action.label) || (action.disabled !== undefined && typeof action.disabled !== "boolean")) fail(`Invalid card action: ${action.id}`);
        if (action.swipe === undefined) continue;
        if (!["up", "down"].includes(action.swipe) || directions.has(action.swipe)) fail(`Invalid or duplicate swipe: ${action.swipe}`);
        directions.add(action.swipe);
      }
    }
  }
}

// Keep "Label: value" in the text so screen readers and copy read each field naturally.
const field = (h, icon, { label, value, icon: name = statIcons[label.toLowerCase()] }, className) => h("span", { class: className },
  name ? icon(name) : null,
  h("span", { class: "card-field-label" }, label, h("span", { class: "card-colon" }, ": ")), h("b", {}, value));
function renderFace(h, icon, card) {
  if (card.face === "down") return [h("span", { class: "card-pattern" }, icon("stack")), h("strong", {}, "Face down")];
  const gem = (card.gem ?? "cost").toLowerCase(), fields = card.fields ?? [];
  const cost = gem && fields.find(item => item.label.toLowerCase() === gem);
  const stats = fields.filter(item => item !== cost && Number.isFinite(item.value));
  const notes = fields.filter(item => item !== cost && !Number.isFinite(item.value));
  return [
    h("span", { class: "card-head" }, cost ? field(h, icon, cost, "card-field card-cost") : null, h("strong", {}, card.title)),
    h("span", { class: "card-window" }, card.image ? h("img", { class: "card-art", src: card.image, alt: "" }) : icon(card.icon ?? "stack")),
    card.subtitle && h("span", { class: "card-subtitle" }, card.subtitle),
    (card.body || notes.length) && h("span", { class: "card-text" },
      card.body ? h("span", { class: "card-body" }, card.body) : null,
      ...notes.map(item => field(h, icon, item, "card-field card-note"))),
    stats.length && h("span", { class: "card-stats" }, ...stats.map(item => field(h, icon, item, "card-field card-stat"))),
  ].filter(Boolean);
}

function styleSlot(slot, card) {
  for (const key of ["tone", "pattern"]) {
    if (card[key]) slot.dataset[key] = card[key];
    else delete slot.dataset[key];
  }
}

/** Static, non-interactive faces for previews such as Clover proposals. Each card may carry a `caption`. */
export function cardPreview(doc, cards) {
  validate({ zones: [{ id: "preview", label: "Preview", placement: "bottom", cards }] });
  const h = elements(doc), icon = name => octiconSvg(doc, OCTICONS[name], "currentColor");
  return h("div", { class: "ccity-cards card-preview" }, h("style", { textContent: CSS }),
    h("div", { class: "card-preview-row", role: "list" }, cards.map(card => {
      const slot = h("div", { class: "card-slot" }, h("div", { class: card.face === "down" ? "card-face card-back" : "card-face" }, renderFace(h, icon, card)));
      styleSlot(slot, card);
      return h("figure", { role: "listitem" }, slot, card.caption ? h("figcaption", {}, card.caption) : null);
    })));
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

export function createCardTable(map, onIntent, { match = false } = {}) {
  const doc = map.ownerDocument, h = elements(doc);
  const icon = name => octiconSvg(doc, OCTICONS[name], "currentColor");
  const button = (className, onclick, ...children) => h("button", { type: "button", class: className, onclick }, children);
  const actions = h("div", { class: "card-actions", role: "group" });
  const status = h("span", { role: "status" }), hint = h("span", { class: "card-hint", role: "status" });
  const area = name => h("div", { class: `card-${name}` });
  const left = area("left"), right = area("right"), bottom = area("bottom");
  const controls = h("div", { class: "card-controls" });
  const hud = h("div", { class: "card-hud" }, bottom, h("div", { class: "card-messages" }, status, hint), controls);
  const root = h("div", { class: `ccity-cards${match ? " card-match" : ""}` }, h("style", { textContent: CSS }), left, right, hud);
  map.append(root);
  let selected, schedule, updateNumberLabel, pending;
  const ground = { left: [], right: [] };
  const canAnimate = () => !doc.hidden && !root.closest(".ccity-no-motion") && !doc.defaultView.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function slide(node, direction, remove) {
    const animation = node.animate([
      { translate: "0 0", clipPath: "inset(0)", opacity: 1 },
      direction === "up" ? { translate: "0 -100%", opacity: 0 } : { translate: "0 100%", clipPath: "inset(0 0 100%)" },
    ], { duration: 220, easing: "ease-in", fill: "forwards" });
    animation.onfinish = animation.oncancel = remove;
  }
  function clearSelection() {
    selected.setAttribute("aria-pressed", "false");
    selected.parentElement.classList.remove("card-selected");
    actions.remove();
    actions.replaceChildren();
    selected = null;
  }
  function dismiss() {
    if (!bottom.contains(selected)) slideOut(selected.parentElement);
    else if (actions.childElementCount && canAnimate()) {
      const leaving = actions.cloneNode(true);
      leaving.inert = true;
      selected.parentElement.append(leaving);
      slide(leaving, "down", () => leaving.remove());
    }
    selected.focus({ preventScroll: true });
    clearSelection();
  }
  function slideOut(slot, direction = "down") {
    if (!canAnimate()) return;
    // Leave the real card free to move and receive focus in the destination immediately.
    const row = bottom.contains(slot) ? slot.parentElement : root;
    const bounds = root.getBoundingClientRect(), frame = row.getBoundingClientRect(), rect = slot.getBoundingClientRect();
    const card = slot.cloneNode(true);
    card.style.translate = "";
    card.style.left = `${rect.left - frame.left}px`;
    card.style.top = `${rect.top - frame.top}px`;
    const exit = h("div", { class: "card-exit", inert: true, style: {
      left: `${frame.left - bounds.left}px`, top: `${frame.top - bounds.top}px`,
      width: `${frame.width}px`, height: `${frame.height}px`,
      overflowY: direction === "up" ? "visible" : "clip",
    } }, card);
    root.append(exit);
    slide(card, direction, () => exit.remove());
  }
  function submit(control, action) {
    const zoneId = control.closest(".card-zone").dataset.key, cardId = control.dataset.key;
    pending = { control, zoneId, cardId, direction: action.swipe };
    onIntent({ type: "card-action", cardId, zoneId, actionId: action.id });
  }
  function showActions(card) {
    const face = selected;
    actions.setAttribute("aria-label", card.face === "down" ? "Face down" : card.title);
    reconcile(actions, card.actions ?? [], () => button("card-action", null), (control, action) => {
      control.textContent = action.label;
      control.disabled = !!action.disabled;
      control.dataset.swipe = action.swipe ?? "";
      control.onclick = () => submit(face, action);
    });
    face.classList.toggle("card-scroll", face.scrollHeight > face.clientHeight);
  }
  const swipes = new WeakMap();
  let drag, suppressClick;
  bottom.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick = null;
    const control = event.target.closest(".card-swipe");
    if (!control) return;
    drag = { control, id: event.pointerId, x: event.clientX, y: event.clientY, actions: swipes.get(control) };
    control.setPointerCapture(event.pointerId);
  });
  bottom.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (Math.hypot(dx, dy) < 8 && !drag.moved) return;
    drag.moved = true;
    const vertical = drag.actions.has(swipeDirection(dx, dy));
    drag.control.parentElement.style.translate = vertical && canAnimate() ? `0 ${clamp(dy, -swipeDistance, swipeDistance)}px` : "";
  });
  function endSwipe(event) {
    if (drag?.id !== event.pointerId) return;
    const { control, x, y, moved, actions } = drag;
    drag = null;
    const slot = control.parentElement;
    const dy = event.clientY - y, direction = swipeDirection(event.clientX - x, dy);
    const action = swipes.get(control)?.get(direction);
    if (moved) suppressClick = control;
    if (event.type === "pointerup" && Math.abs(dy) >= swipeDistance &&
        action && action.id === actions.get(direction)?.id) {
      if (selected && selected !== control) dismiss();
      control.focus({ preventScroll: true });
      submit(control, action);
    }
    if (slot.isConnected && slot.style.translate && canAnimate())
      slot.animate([{ translate: slot.style.translate }, { translate: "0 0" }], { duration: 140, easing: "ease-out" });
    slot.style.translate = "";
  }
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) bottom.addEventListener(type, endSwipe);
  bottom.addEventListener("click", event => {
    if (!event.detail || !suppressClick?.contains(event.target)) return;
    suppressClick = null;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  function select(control, card) {
    if (selected === control) return dismiss();
    if (selected) dismiss();
    selected = control;
    control.setAttribute("aria-pressed", "true");
    const slot = control.parentElement;
    slot.querySelector(".card-actions[inert]")?.remove();
    slot.classList.add("card-selected");
    slot.append(actions);
    showActions(card);
    control.focus({ preventScroll: true });
    if (bottom.contains(slot)) slot.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (actions.childElementCount && canAnimate()) actions.animate([{ translate: "0 100%" }, { translate: "0 0" }], { duration: 180, easing: "ease-out" });
  }
  function createZone(zone) {
    const hand = zone.placement === "bottom";
    const row = h("div", { class: "card-row", hidden: hand && !zone.open });
    const label = hand ? button("card-handle", () => {
      if (row.contains(selected)) dismiss();
      row.hidden = !row.hidden;
      row.inert = row.hidden;
      label.setAttribute("aria-expanded", String(!row.hidden));
      label.focus({ preventScroll: true });
    }) : match ? h("span", { class: "card-zone-label" }, zone.label) : null;
    if (hand) {
      label.setAttribute("aria-expanded", String(!row.hidden));
      label.append(icon("stack"), h("span", { class: "card-show" }, "Show "), h("span", { class: "card-hide" }, "Hide "),
        h("span", { class: "card-name" }), h("span", { class: "card-count" }));
    }
    return h("section", { class: "card-zone" }, label, row);
  }
  function updateHand(label, zone) {
    label.querySelector(".card-name").textContent = zone.label;
    const count = label.querySelector(".card-count"), next = zone.cards.length;
    if (count.textContent === String(next)) return;
    const increased = count.textContent !== "" && next > Number(count.textContent);
    for (const animation of count.getAnimations()) animation.cancel();
    if (!increased || !schedule || !canAnimate()) {
      count.textContent = String(next);
      return;
    }
    if (updateNumberLabel) updateNumberLabel(count, next);
    else count.textContent = String(next);
    count.animate([{ scale: 1 }, { scale: 1.18, offset: 0.4 }, { scale: 1 }], { duration: 300, easing: "ease-out" });
  }
  function updateZone(node, zone) {
    const row = node.lastElementChild;
    node.setAttribute("aria-label", zone.label);
    if (zone.placement === "bottom") updateHand(node.firstElementChild, zone);
    const cards = [];
    reconcile(row, zone.cards, () => h("div", { class: "card-slot" }, button("card-face", null)), (slot, card) => {
      const control = slot.firstElementChild;
      control.dataset.key = card.id;
      if (zone.placement !== "bottom" && !match) {
        control.title = card.face === "down" ? "Face down" : card.title;
        cards.push({ card, button: control });
      } else {
        const gestures = new Map((card.actions ?? []).filter(action => action.swipe && !action.disabled).map(action => [action.swipe, action]));
        if (gestures.size) swipes.set(control, gestures);
        else swipes.delete(control);
        control.classList.toggle("card-swipe", !!gestures.size);
      }
      control.replaceChildren(...renderFace(h, icon, card));
      if (card.face !== "down" && card.accessibleLabel) {
        control.setAttribute("aria-label", card.accessibleLabel);
        control.setAttribute("aria-description", control.textContent);
      } else {
        control.removeAttribute("aria-label");
        control.removeAttribute("aria-description");
      }
      control.setAttribute("aria-pressed", String(control === selected));
      control.classList.toggle("card-back", card.face === "down");
      styleSlot(slot, card);
      control.onclick = () => select(control, card);
      if (control === selected) showActions(card);
    });
    if (zone.placement !== "bottom" && !match) ground[zone.placement].push(cards);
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
    if (pending) {
      const { control, cardId, zoneId, direction } = pending;
      pending = null;
      const destination = view.zones.find(zone => zone.cards.some(card => card.id === cardId));
      if (!destination || (destination.placement !== "bottom" && destination.id !== zoneId))
        slideOut(control.parentElement, direction);
    }
    ground.left.length = ground.right.length = 0;
    for (const [placement, layer] of Object.entries({ left, right, bottom }))
      reconcile(layer, view.zones.filter(zone => zone.placement === placement), createZone, updateZone);
    schedule?.();
    for (const [node, value] of [[status, view.status ?? ""], [hint, view.hint ?? ""]])
      if (node.textContent !== value) node.textContent = value;
    if (view.controls) controls.replaceChildren(...view.controls.map(item =>
      button("card-command", () => onIntent({ actionId: item.id }), item.label)));
    if (selected && !root.contains(selected)) clearSelection();
    if (drag && !root.contains(drag.control)) drag = null;
    if (hadFocus && (doc.activeElement !== focused || focused.disabled || focused.closest("[hidden]"))) {
      if (root.contains(focused) && !focused.closest("[hidden]") && !focused.disabled) {
        focused.focus({ preventScroll: true });
        return;
      }
      const card = Array.from(root.querySelectorAll(".card-zone .card-face")).find(node => node.dataset.key === currentId);
      const target = selected ?? card?.closest("[hidden]")?.parentElement.querySelector(".card-handle") ?? card ?? root.querySelector(".card-handle");
      target?.focus({ preventScroll: true });
    }
  }
  return {
    update,
    message(text) { status.textContent = text; },
    hide(value) { root.hidden = value; },
    draw(frame) {
      schedule = frame.schedule;
      updateNumberLabel = frame.updateNumberLabel;
      for (const side of ["left", "right"]) if (ground[side].length) drawSide(frame, side, ground[side]);
    },
    destroy() { root.remove(); },
  };
}
