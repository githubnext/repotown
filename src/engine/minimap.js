// The HUD minimap: a small top-down view of the whole city that turns with the camera, draws one data layer over the
// street grid and the river, outlines what the main view shows and recentres the camera on a click or drag.
import { fail, clamp } from "./util.js";
import { PITCH, roadAt, keyOf } from "./layout.js";
import { mix, hex } from "./render/style.js";

const LAYERS = {
  status: { name: "Status", hint: "Every building in its state colour" },
  districts: { name: "Districts", hint: "Blocks tinted by district" },
  activity: { name: "Activity", hint: "Running builds, busy agents and people" },
  attention: { name: "Attention", hint: "Failures, blocked pull requests, alerts and poor health" },
};
// District tints use the colour of the work each district holds.
const DISTRICT_TONES = { issue: "open", pull: "done", run: "run", agent: "agent", dependency: "info", queue: "warn", deployment: "info", hall: "accent" };
const HIT = 7;

/**
 * Creates the minimap. host supplies the viewer's state and actions:
 * theme(), plan(), model(), yaw(), pitch(), viewport() (the four ground corners the main view shows), at(e) (a building's
 * { x, z } or null), people() ([{ id, x, z, avatar, busy, error }]), selected(), color(e), failing(e), health(e),
 * district(kind), describe(e), center(x, z, animate), choose(id), hover(id, point) and zoom(factor).
 */
function createMinimap(h, on, host, { layer = "status", open = true } = {}) {
  if (!LAYERS[layer]) fail(`minimap: unknown layer ${JSON.stringify(layer)}; expected one of ${Object.keys(LAYERS).join(", ")}`);
  const canvas = h("canvas", { class: "ccity-minimap-view", tabIndex: 0, role: "img" });
  const caption = h("p", { class: "ccity-minimap-caption", "aria-live": "polite" });
  const buttons = Object.entries(LAYERS).map(([key, l]) => h("button", { type: "button", "data-layer": key, title: l.hint, "aria-pressed": String(key === layer) }, l.name));
  const el = h("details", { class: "ccity-minimap", open },
    h("summary", { title: "Minimap (N)" }, "Map"),
    h("div", { class: "ccity-minimap-layers", role: "group", "aria-label": "Minimap layer" }, ...buttons), canvas, caption);
  let fit = null, dots = [], drag = null, hoverText = "", summary = "";

  function setLayer(next) {
    if (!LAYERS[next]) fail(`minimapLayer: unknown layer ${JSON.stringify(next)}; expected one of ${Object.keys(LAYERS).join(", ")}`);
    layer = next;
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.layer === layer));
    return layer;
  }
  for (const b of buttons) on(b, "click", () => { setLayer(b.dataset.layer); host.changed(); });
  on(el, "toggle", () => host.changed());

  // World (x, z) to minimap pixels: rotated so the camera's forward points up and squashed by the camera pitch, so
  // the map is a flat miniature of the main view.
  const toMap = (f, x, z) => {
    const u = x * f.cos - z * f.sin, v = (x * f.sin + z * f.cos) * f.squash;
    return { x: f.ox + (u - f.u0) * f.k, y: f.oy + (v - f.v0) * f.k };
  };
  const toWorld = (f, px, py) => {
    const u = (px - f.ox) / f.k + f.u0, v = ((py - f.oy) / f.k + f.v0) / f.squash;
    return { x: u * f.cos + v * f.sin, z: -u * f.sin + v * f.cos };
  };
  function frame(w, hgt) {
    const plan = host.plan(), { minBx, maxBx, minBz, maxBz } = plan.bounds, yaw = host.yaw();
    const x0 = Math.min(PITCH * minBx - 1.5, plan.river.x0), x1 = Math.max(PITCH * maxBx + 1.5, plan.river.x1);
    const z0 = Math.min(PITCH * minBz - 1.5, plan.river.z0), z1 = PITCH * maxBz + 1.5;
    const f = { cos: Math.cos(yaw), sin: Math.sin(yaw), squash: clamp(Math.sin(host.pitch()), 0.3, 1), k: 1, u0: 0, v0: 0, ox: 0, oy: 0 };
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const x of [x0, x1]) for (const z of [z0, z1]) {
      const p = toMap(f, x, z); u0 = Math.min(u0, p.x); u1 = Math.max(u1, p.x); v0 = Math.min(v0, p.y); v1 = Math.max(v1, p.y);
    }
    const pad = 6;
    f.k = Math.max(0.01, Math.min((w - 2 * pad) / (u1 - u0 || 1), (hgt - 2 * pad) / (v1 - v0 || 1)));
    f.u0 = (u0 + u1) / 2; f.v0 = (v0 + v1) / 2; f.ox = w / 2; f.oy = hgt / 2;
    return { ...f, x0, x1, z0, z1 };
  }

  // How the active layer shows a building: its colour, opacity and whether it stands out; null to leave it out.
  function mark(e, T) {
    if (layer === "status") return { color: host.color(e), alpha: 1, strong: e.kind === "hall" };
    if (layer === "districts") return { color: T.fg, alpha: 0.5, strong: false };
    if (layer === "activity") {
      const busy = e.state === "running" || e.state === "building" || e.state === "writing" || (e.kind === "pull" && e.checks === "running" && (e.state === "open" || e.state === "draft"));
      return busy ? { color: host.color(e), alpha: 1, strong: true } : { color: T.muted, alpha: 0.3, strong: false };
    }
    const health = host.health(e);
    if (host.failing(e) || e.stack?.conflict || (e.kind === "dependency" && e.state === "alert") || (health != null && health < 50)) return { color: T.fail, alpha: 1, strong: true };
    if (e.stack?.blocked || (e.kind === "dependency" && e.state === "outdated") || (health != null && health < 75)) return { color: T.warn, alpha: 1, strong: true };
    return { color: T.muted, alpha: 0.3, strong: false };
  }

  function draw() {
    const ctx = canvas.getContext("2d");
    const w = canvas.clientWidth, hgt = canvas.clientHeight;
    if (!ctx || !el.open || !w || !hgt) return;
    const ratio = Math.min(2, canvas.ownerDocument.defaultView?.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(hgt * ratio)) { canvas.width = Math.round(w * ratio); canvas.height = Math.round(hgt * ratio); }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.clearRect(0, 0, w, hgt);
    const T = host.theme(), plan = host.plan(), model = host.model(), f = fit = frame(w, hgt);
    const quad = (x0, z0, x1, z1) => {
      const a = toMap(f, x0, z0), b = toMap(f, x1, z0), c = toMap(f, x1, z1), d = toMap(f, x0, z1);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.closePath();
    };
    // Ground, the river and the street grid.
    const { minBx, maxBx, minBz, maxBz } = plan.bounds, gx0 = PITCH * minBx - 1.5, gx1 = PITCH * maxBx + 1.5, gz0 = PITCH * minBz - 1.5;
    ctx.fillStyle = hex(T.ground); quad(gx0, gz0, gx1, f.z1); ctx.fill();
    ctx.fillStyle = hex(mix(T.road, T.info, 0.45)); quad(plan.river.x0, plan.river.z0, plan.river.x1, plan.river.z1); ctx.fill();
    ctx.fillStyle = hex(T.road); quad(plan.river.x0, plan.river.z1, plan.river.x1, plan.river.bank + 0.5); ctx.fill();
    for (let k = minBx; k <= maxBx + 1; k++) { quad(roadAt(k) - 0.5, gz0, roadAt(k) + 0.5, f.z1); ctx.fill(); }
    for (let k = minBz; k <= maxBz + 1; k++) { quad(gx0, roadAt(k) - 0.5, gx1, roadAt(k) + 0.5); ctx.fill(); }
    const tints = { park: mix(T.ground, T.ok, 0.25), water: mix(T.road, T.info, 0.45), plaza: mix(T.road, T.fg, 0.12) };
    const districts = new Set();
    for (let bz = minBz; bz <= maxBz; bz++) for (let bx = minBx; bx <= maxBx; bx++) {
      const key = keyOf(bx, bz), terrain = plan.terrain.get(key), block = plan.blocks.get(key);
      let tint = terrain ? tints[terrain] : null;
      if (layer === "districts" && block) {
        tint = mix(T.ground, T[DISTRICT_TONES[block.kind]] || T.idle, 0.55);
        if (block.kind !== "hall") districts.add(block.kind);
      } else if (block?.kind === "hall") tint = tints.plaza;
      if (!tint) continue;
      ctx.fillStyle = hex(tint); quad(PITCH * bx - 1, PITCH * bz - 1, PITCH * bx + 1, PITCH * bz + 1); ctx.fill();
    }
    // The layer's buildings, with the ones it calls out drawn last and larger.
    const size = clamp(f.k * 0.8, 2.5, 6), sel = host.selected();
    const marks = [];
    for (const e of model.entities) {
      const at = host.at(e), m = at && mark(e, T);
      if (m) marks.push({ e, m, p: toMap(f, at.x, at.z) });
    }
    marks.sort((a, b) => Number(a.m.strong) - Number(b.m.strong));
    dots = [];
    let flagged = 0;
    for (const { e, m, p } of marks) {
      const s = e.kind === "hall" ? size * 1.6 : m.strong ? size * 1.3 : size;
      ctx.globalAlpha = m.alpha; ctx.fillStyle = hex(m.color);
      ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      if (m.strong && layer !== "status") { ctx.globalAlpha = 1; ctx.strokeStyle = hex(T.bg); ctx.lineWidth = 1; ctx.strokeRect(p.x - s / 2, p.y - s / 2, s, s); flagged++; }
      dots.push({ id: e.id, x: p.x, y: p.y, weight: m.strong ? 2 : m.alpha < 1 ? 0 : 1 });
    }
    ctx.globalAlpha = 1;
    let crowd = 0;
    if (layer === "activity") for (const n of host.people()) {
      const p = toMap(f, n.x, n.z), r = clamp(f.k * 0.35, 1.8, 3);
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = hex(n.error ? T.fail : n.busy ? T.agent : n.avatar === "mona" ? T.info : n.avatar === "ducky" ? T.ok : T.agent); ctx.fill();
      ctx.strokeStyle = hex(T.bg); ctx.lineWidth = 1; ctx.stroke();
      dots.push({ id: n.id, x: p.x, y: p.y, weight: 1 });
      crowd++;
    }
    // The selected item gets an accent ring.
    const chosen = sel && dots.find(d => d.id === sel);
    if (chosen) { ctx.beginPath(); ctx.arc(chosen.x, chosen.y, size + 3, 0, Math.PI * 2); ctx.strokeStyle = hex(T.accent); ctx.lineWidth = 2; ctx.stroke(); }
    // What the main view shows.
    const v = host.viewport().map(g => toMap(f, g.x, g.z));
    ctx.beginPath(); v.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.closePath();
    ctx.fillStyle = hex(T.fg); ctx.globalAlpha = 0.1; ctx.fill(); ctx.globalAlpha = 1;
    ctx.strokeStyle = hex(T.fg); ctx.lineWidth = 1.5; ctx.stroke();
    const buildings = model.entities.length;
    summary = layer === "status" ? `${buildings} building${buildings === 1 ? "" : "s"}`
      : layer === "districts" ? `${districts.size} district${districts.size === 1 ? "" : "s"}: ${[...districts].map(k => host.district(k)).join(", ")}`
      : layer === "activity" ? `${flagged} active \u00B7 ${crowd} ${crowd === 1 ? "person" : "people"}`
      : flagged ? `${flagged} need${flagged === 1 ? "s" : ""} attention` : "All clear";
    caption.textContent = hoverText || `${LAYERS[layer].name}: ${summary}`;
    canvas.setAttribute("aria-label", `City minimap, ${LAYERS[layer].name} layer: ${summary}. Click to centre the view there or on a building, drag to pan, arrow keys to pan, N to hide.`);
  }

  function dotAt(px, py) {
    let best = null, bestScore = Infinity;
    for (const d of dots) {
      const dist = Math.hypot(d.x - px, d.y - py);
      if (dist > HIT) continue;
      const score = dist - d.weight * 2;
      if (score < bestScore) { best = d; bestScore = score; }
    }
    return best;
  }
  const local = e => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * (canvas.clientWidth / (r.width || 1)), y: (e.clientY - r.top) * (canvas.clientHeight / (r.height || 1)) }; };
  function hover(e) {
    if (!fit) return;
    const p = local(e), d = dotAt(p.x, p.y);
    let text = "";
    if (d) {
      const item = host.model().byId.get(d.id);
      text = item ? host.describe(item) : "";
      const r = canvas.getBoundingClientRect();
      host.hover(d.id, { x: r.left - 300, y: e.clientY - 40 });
    } else {
      host.hover(null);
      const g = toWorld(fit, p.x, p.y), block = host.plan().blocks.get(keyOf(Math.round(g.x / PITCH), Math.round(g.z / PITCH)));
      if (block && block.kind !== "hall") text = `${host.district(block.kind)} district`;
    }
    if (text !== hoverText) { hoverText = text; caption.textContent = text || `${LAYERS[layer].name}: ${summary}`; }
  }
  function leave() { host.hover(null); if (hoverText) { hoverText = ""; caption.textContent = `${LAYERS[layer].name}: ${summary}`; } }
  on(canvas, "pointerdown", e => {
    if (e.button !== 0 || !fit) return;
    e.preventDefault(); canvas.focus({ preventScroll: true });
    canvas.setPointerCapture?.(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  });
  on(canvas, "pointermove", e => {
    if (!drag || drag.id !== e.pointerId) { if (e.pointerType !== "touch") hover(e); return; }
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
    drag.moved = true; leave();
    const p = local(e), g = toWorld(fit, p.x, p.y);
    host.center(g.x, g.z, false);
  });
  const end = (e, done) => {
    if (!drag || drag.id !== e.pointerId) return;
    const moved = drag.moved; drag = null;
    canvas.releasePointerCapture?.(e.pointerId);
    if (!done || moved || !fit) return;
    const p = local(e), d = dotAt(p.x, p.y);
    if (d) host.choose(d.id);
    else { const g = toWorld(fit, p.x, p.y); host.center(g.x, g.z, true); }
  };
  on(canvas, "pointerup", e => end(e, true));
  on(canvas, "pointercancel", e => end(e, false));
  on(canvas, "pointerleave", e => { if (e.pointerType !== "touch") leave(); });
  on(canvas, "wheel", e => { e.preventDefault(); host.zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2); }, { passive: false });

  return {
    el, canvas, draw,
    get layer() { return layer; },
    setLayer,
    get open() { return el.open; },
    set open(value) { el.open = !!value; },
    /** Where an item is drawn on the minimap, in CSS pixels from its top-left corner, or null when it is not drawn. */
    locate(id) { const d = dots.find(dot => dot.id === id); return d ? { x: d.x, y: d.y } : null; },
  };
}

export { createMinimap, LAYERS };
