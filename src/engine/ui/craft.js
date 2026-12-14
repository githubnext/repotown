import { OCTICONS, octiconSvg } from "../octicons.js";

let tips = 0;

export function craftItem(h, icon, tone) {
  const item = h("span", { class: "ccity-wf-item", "--_wf-item-tone": tone });
  item.append(typeof icon === "string" ? octiconSvg(item.ownerDocument, OCTICONS[icon], "currentColor") : icon);
  return item;
}

export function craftSlot(h, item, attrs, name = "", tag = "button") {
  return h(tag, { ...(tag === "button" && { type: "button" }), class: "ccity-wf-slot", ...attrs }, item, name);
}

// Keep the tooltip inside the visible table, even for the last row of a scrolled inventory.
export function craftTooltip(h, root, selector, describe) {
  const tip = h("div", { class: "ccity-wf-tip", role: "tooltip", id: `ccity-wf-tip-${++tips}`, hidden: true });
  root.append(tip);
  let owner;
  function hide() {
    tip.hidden = true;
    owner?.removeAttribute("aria-describedby");
    owner = null;
  }
  function show(event) {
    const target = event.target.closest?.(selector);
    if (!target || !root.contains(target)) return hide();
    if (owner === target) return;
    const content = describe(target);
    if (!content) return hide();
    hide();
    owner = target;
    tip.replaceChildren(...content);
    tip.hidden = false;
    const el = tip.offsetParent ?? root;
    const box = el.getBoundingClientRect(), r = target.getBoundingClientRect(), pad = 8;
    const left = r.left - box.left - el.clientLeft, top = r.top - box.top - el.clientTop;
    const maxLeft = el.clientWidth - tip.offsetWidth - pad, maxTop = el.clientHeight - tip.offsetHeight - pad;
    tip.style.left = `${el.scrollLeft + Math.max(pad, Math.min(left, maxLeft))}px`;
    const above = top - tip.offsetHeight - pad;
    tip.style.top = `${el.scrollTop + Math.max(pad, Math.min(above >= pad ? above : top + r.height + pad, maxTop))}px`;
    owner.setAttribute("aria-describedby", tip.id);
  }
  root.addEventListener("pointermove", show);
  root.addEventListener("pointerleave", hide);
  root.addEventListener("focusin", show);
  root.addEventListener("focusout", hide);
  return hide;
}
