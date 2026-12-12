// The HUD minimap: a flat, north-up plan of the whole city that draws one data layer over the street grid and the
// river, outlines what the main view shows and recentres the camera on a click or drag.
import { fail, clamp } from "./util.js";
import { PITCH, roadAt, keyOf } from "./layout.js";
import { mix, hex } from "./render/style.js";

const LAYERS = {
  status: { name: "Status", hint: "Every building in its state colour" },
  activity: { name: "Activity", hint: "Running builds, busy agents and people" },
  attention: { name: "Attention", hint: "Failures, blocked pull requests, alerts and poor health" },
};
const HIT = 7;
// The map is always drawn on Primer's darkest canvas, in both themes, with data lifted to high contrast over it.
const INK = [1 / 255, 4 / 255, 9 / 255], WHITE = [1, 1, 1];
const luminance = c => {
  const [r, g, b] = c.map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
// Brightens a theme colour to full intensity, keeping its hue and saturation, then lifts it towards white until it
// reaches at least 7:1 against the map.
function bright(c) {
  const top = Math.max(c[0], c[1], c[2], 1e-3), vivid = c.slice(0, 3).map(v => v / top);
  let t = 0, out = vivid;
  while (contrast(out, INK) < 7 && t < 1) { t += 0.05; out = mix(vivid, WHITE, t); }
  return out;
}

/**
 * Creates the minimap. host supplies the viewer's state and actions:
 * theme(), plan(), model(), viewport() (the four ground corners the main view shows), at(e) (a building's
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

  // World (x, z) to minimap pixels: a flat, north-up 2D plan (the river along the top), scaled to fit the canvas.
  const toMap = (f, x, z) => ({ x: f.ox + (x - f.cx) * f.k, y: f.oy + (z - f.cz) * f.k });
  const toWorld = (f, px, py) => ({ x: f.cx + (px - f.ox) / f.k, z: f.cz + (py - f.oy) / f.k });
  const PAD = 6;
  function frame(w, hgt) {
    const plan = host.plan(), { minBx, maxBx, minBz, maxBz } = plan.bounds;
    const x0 = Math.min(PITCH * minBx - 1.5, plan.river.x0), x1 = Math.max(PITCH * maxBx + 1.5, plan.river.x1);
    const z0 = Math.min(PITCH * minBz - 1.5, plan.river.z0), z1 = PITCH * maxBz + 1.5;
    const k = Math.max(0.01, Math.min((w - 2 * PAD) / (x1 - x0 || 1), (hgt - 2 * PAD) / (z1 - z0 || 1)));
    return { k, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, ox: w / 2, oy: hgt / 2, x0, x1, z0, z1 };
  }

  // How the active layer shows a building: its colour, opacity and whether it stands out; null to leave it out.
  function mark(e, T) {
    if (layer === "status") return { color: host.color(e), alpha: 1, strong: e.kind === "hall" };
    if (layer === "activity") {
      const busy = e.state === "running" || e.state === "building" || e.state === "writing" || (e.kind === "pull" && e.checks === "running" && (e.state === "open" || e.state === "draft"));
      return busy ? { color: host.color(e), alpha: 1, strong: true } : { color: T.muted, alpha: 0.25, strong: false };
    }
    const health = host.health(e);
    if (host.failing(e) || e.stack?.conflict || (e.kind === "dependency" && e.state === "alert") || (health != null && health < 50)) return { color: T.fail, alpha: 1, strong: true };
    if (e.stack?.blocked || (e.kind === "dependency" && e.state === "outdated") || (health != null && health < 75)) return { color: T.warn, alpha: 1, strong: true };
    return { color: T.muted, alpha: 0.25, strong: false };
  }

  function draw() {
    const ctx = canvas.getContext("2d");
    if (!ctx || !el.open || !canvas.clientWidth) return;
    // Size the canvas to the city's proportions, so a long or a wide city fills it.
    const e = frame(1, 1), tall = Math.round(clamp((canvas.clientWidth - 2 * PAD) * (e.z1 - e.z0) / (e.x1 - e.x0 || 1) + 2 * PAD, 110, 220));
    if (canvas.clientHeight !== tall) canvas.style.height = `${tall}px`;
    const w = canvas.clientWidth, hgt = canvas.clientHeight;
    if (!hgt) return;
    const ratio = Math.min(2, canvas.ownerDocument.defaultView?.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(hgt * ratio)) { canvas.width = Math.round(w * ratio); canvas.height = Math.round(hgt * ratio); }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.clearRect(0, 0, w, hgt);
    const T = host.theme(), plan = host.plan(), model = host.model(), f = fit = frame(w, hgt);
    const quad = (x0, z0, x1, z1) => {
      const a = toMap(f, x0, z0), b = toMap(f, x1, z0), c = toMap(f, x1, z1), d = toMap(f, x0, z1);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.closePath();
    };
    // Dark ground, river and street grid, so the data drawn over them stands out at high contrast.
    const { minBx, maxBx, minBz, maxBz } = plan.bounds, gx0 = PITCH * minBx - 1.5, gx1 = PITCH * maxBx + 1.5, gz0 = PITCH * minBz - 1.5;
    const ground = mix(INK, WHITE, 0.02), road = mix(INK, WHITE, 0.07), water = mix(INK, T.info, 0.22);
    ctx.fillStyle = hex(INK); ctx.fillRect(0, 0, w, hgt);
    ctx.fillStyle = hex(ground); quad(gx0, gz0, gx1, f.z1); ctx.fill();
    ctx.fillStyle = hex(water); quad(plan.river.x0, plan.river.z0, plan.river.x1, plan.river.z1); ctx.fill();
    ctx.fillStyle = hex(road); quad(plan.river.x0, plan.river.z1, plan.river.x1, plan.river.bank + 0.5); ctx.fill();
    for (let k = minBx; k <= maxBx + 1; k++) { quad(roadAt(k) - 0.5, gz0, roadAt(k) + 0.5, f.z1); ctx.fill(); }
    for (let k = minBz; k <= maxBz + 1; k++) { quad(gx0, roadAt(k) - 0.5, gx1, roadAt(k) + 0.5); ctx.fill(); }
    const tints = { park: mix(INK, T.ok, 0.14), water, plaza: mix(INK, WHITE, 0.06) };
    for (let bz = minBz; bz <= maxBz; bz++) for (let bx = minBx; bx <= maxBx; bx++) {
      const key = keyOf(bx, bz), terrain = plan.terrain.get(key), block = plan.blocks.get(key);
      let tint = terrain ? tints[terrain] : null;
      if (block?.kind === "hall") tint = tints.plaza;
      if (!tint) continue;
      ctx.fillStyle = hex(tint); quad(PITCH * bx - 1, PITCH * bz - 1, PITCH * bx + 1, PITCH * bz + 1); ctx.fill();
    }
    // The layer's buildings, with the ones it calls out drawn last and larger.
    const size = clamp(f.k * 0.95, 3, 7), sel = host.selected();
    const marks = [];
    for (const e of model.entities) {
      const at = host.at(e), m = at && mark(e, T);
      if (m) marks.push({ e, m, p: toMap(f, at.x, at.z) });
    }
    marks.sort((a, b) => Number(a.m.strong) - Number(b.m.strong));
    dots = [];
    let flagged = 0;
    const faded = hex(mix(INK, WHITE, 0.32));
    for (const { e, m, p } of marks) {
      const dim = m.alpha < 1, s = e.kind === "hall" ? size * 1.6 : m.strong ? size * 1.3 : dim ? size * 0.75 : size;
      ctx.fillStyle = dim ? faded : hex(bright(m.color));
      ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      // A dark rim separates each highlighted building from the streets and its neighbours.
      if (!dim) { ctx.strokeStyle = hex(INK); ctx.lineWidth = 1; ctx.strokeRect(p.x - s / 2 - 0.5, p.y - s / 2 - 0.5, s + 1, s + 1); }
      if (m.strong && layer !== "status") flagged++;
      dots.push({ id: e.id, x: p.x, y: p.y, weight: m.strong ? 2 : dim ? 0 : 1 });
    }
    let crowd = 0;
    if (layer === "activity") for (const n of host.people()) {
      const p = toMap(f, n.x, n.z), r = clamp(f.k * 0.35, 1.8, 3);
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = hex(bright(n.error ? T.fail : n.busy ? T.agent : n.avatar === "mona" ? T.info : n.avatar === "ducky" ? T.ok : T.agent)); ctx.fill();
      ctx.strokeStyle = hex(INK); ctx.lineWidth = 1; ctx.stroke();
      dots.push({ id: n.id, x: p.x, y: p.y, weight: 1 });
      crowd++;
    }
    // The selected item gets an accent ring.
    const chosen = sel && dots.find(d => d.id === sel);
    if (chosen) { ctx.beginPath(); ctx.arc(chosen.x, chosen.y, size + 3, 0, Math.PI * 2); ctx.strokeStyle = hex(bright(T.accent)); ctx.lineWidth = 2; ctx.stroke(); }
    // What the main view shows.
    const v = host.viewport().map(g => toMap(f, g.x, g.z));
    ctx.beginPath(); v.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.closePath();
    ctx.strokeStyle = hex(WHITE); ctx.lineWidth = 1.5; ctx.stroke();
    const buildings = model.entities.length;
    summary = layer === "status" ? `${buildings} building${buildings === 1 ? "" : "s"}`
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
