import { clamp } from "../util.js";

const handles = ".ccity-minimap>summary,.ccity-legend>summary,.ccity-dashboard:not([data-full-size])>header,.ccity-goal>header,.ccity-notifications>header";

function snap(value, limit, neighbors) {
  let result = value, distance = 12;
  for (const target of [10, limit, ...neighbors]) {
    const gap = Math.abs(target - value);
    if (target < 10 || target > limit || gap > distance) continue;
    distance = gap;
    result = target;
  }
  return clamp(result, 10, limit);
}

export function panelDrag(host, map, foot, on) {
  const positions = new Map();
  let drag, suppressClick, front;
  function limits(panel) {
    const floor = foot.offsetHeight ? foot.offsetTop + foot.offsetHeight : map.clientHeight - 10;
    return { right: map.clientWidth - panel.offsetWidth - 10, bottom: floor - panel.offsetHeight };
  }

  // Keep the original flex slots so moving one panel doesn't shift the other controls.
  function place(panel, position, bounds, sx, sy) {
    if (panel.hasAttribute("data-full-size")) return;
    const rect = panel.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const { right, bottom } = limits(panel);
    const x = clamp(position.right ? right : position.x, 10, right);
    const y = clamp(position.bottom ? bottom : position.y, 10, bottom);
    position.dx += x - (rect.left - bounds.left) / sx;
    position.dy += y - (rect.top - bounds.top) / sy;
    panel.style.translate = `${position.dx}px ${position.dy}px`;
  }

  const observer = new host.ownerDocument.defaultView.ResizeObserver(() => {
    const bounds = map.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    for (const [panel, position] of positions) {
      place(panel, position, bounds, bounds.width / map.clientWidth, bounds.height / map.clientHeight);
    }
  });
  on(host, "pointerdown", e => {
    if (drag || e.button !== 0 || !e.isPrimary) return;
    suppressClick = null;
    const handle = e.target.closest(handles);
    if (!handle || e.target.closest("button:not(.ccity-dashboard-toggle),a,input,select,textarea")) return;
    const panel = handle.parentElement, rect = panel.getBoundingClientRect();
    drag = { panel, handle, id: e.pointerId, x: e.clientX, y: e.clientY, left: e.clientX - rect.left, top: e.clientY - rect.top };
    e.target.setPointerCapture(e.pointerId);
  }, true);
  on(host, "pointermove", e => {
    if (!drag || drag.id !== e.pointerId) return;
    const { panel, handle } = drag;
    if (!drag.moved) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
      drag.moved = true;
      handle.classList.add("ccity-drag");
      front?.classList.remove("ccity-front");
      front = panel;
      panel.classList.add("ccity-floating", "ccity-front");
      observer.observe(map);
      observer.observe(foot);
      observer.observe(panel);
      for (const child of map.querySelectorAll(".ccity-foot>*,.ccity-head>*")) observer.observe(child);
    }
    const bounds = map.getBoundingClientRect(), sx = bounds.width / map.clientWidth, sy = bounds.height / map.clientHeight;
    const w = panel.offsetWidth, h = panel.offsetHeight;
    const x = (e.clientX - drag.left - bounds.left) / sx, y = (e.clientY - drag.top - bounds.top) / sy;
    const xs = [], ys = [];
    for (const other of host.querySelectorAll(handles)) {
      if (other === handle) continue;
      const r = other.parentElement.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const l = (r.left - bounds.left) / sx, t = (r.top - bounds.top) / sy;
      const right = l + r.width / sx, bottom = t + r.height / sy;
      if (y < bottom + 20 && y + h > t - 20) xs.push(l - w - 8, right + 8);
      if (x < right + 20 && x + w > l - 20) ys.push(t - h - 8, bottom + 8);
    }
    const { right, bottom } = limits(panel);
    const position = positions.get(panel) ?? { dx: 0, dy: 0 };
    position.x = snap(x, right, xs);
    position.y = snap(y, bottom, ys);
    position.right = position.x === right;
    position.bottom = position.y === bottom;
    positions.set(panel, position);
    place(panel, position, bounds, sx, sy);
  });
  on(host, "lostpointercapture", e => {
    if (drag?.id !== e.pointerId) return;
    if (drag.moved) suppressClick = drag.handle;
    drag.handle.classList.remove("ccity-drag");
    drag = null;
  }, true);
  on(host, "click", e => {
    if (!e.detail || !suppressClick?.contains(e.target)) return;
    suppressClick = null;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  return () => observer.disconnect();
}
