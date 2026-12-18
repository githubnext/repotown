import { minimumJerk } from "../cinematography.js";
import { OCTICONS } from "../octicons.js";

const anchors = {
  "bottom-left": [0, 1], "bottom-right": [1, 1], "top-left": [0, 0], "top-right": [1, 0],
  bottom: [0.5, 1], top: [0.5, 0], left: [0, 0.5], right: [1, 0.5], "lower-third": [0.5, 0.83],
};
const colors = { success: "#5fed83", attention: "#e3b341", danger: "#ff7b72", info: "#79c0ff", agent: "#d2a8ff" };
const icons = { pin: "globe", alert: "megaphone", pull: "git-pull-request", person: "person", clock: "clock" };
const sans = "system-ui, sans-serif";
const graphemes = new Intl.Segmenter("en");
const positions = Object.entries(anchors);

// Fit an axis-aligned title area inside the dominant side of the split.
// For oblique cuts also test each box against the exact half-plane.
export function titleArea(id, x, y, w, h, split, gap) {
  let seam;
  if (split) {
    const angle = split.angle * Math.PI / 180;
    const nx = Math.cos(angle) * split.side, ny = Math.sin(angle) * split.side;
    seam = { nx, ny, x: x + w / 2, y: y + h / 2, gap: gap * split.amount / 2 };
    if (Math.abs(nx * w) >= Math.abs(ny * h)) {
      w = w / 2 - seam.gap;
      if (nx > 0) x = seam.x + seam.gap;
    } else {
      h = h / 2 - seam.gap;
      if (ny > 0) y = seam.y + seam.gap;
    }
  }
  return { id, x, y, w, h, inset: Math.max(8, Math.min(w, h) * 0.05), seam };
}

function overlap(a, b) {
  return Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
}

function margin(box, pane) {
  const { x, y, w, h, seam } = pane;
  let space = Math.min(box.x - x, x + w - box.x - box.w, box.y - y, y + h - box.y - box.h);
  if (seam) {
    // The nearest corner must clear the moving half-plane, including the gutter.
    const dx = box.x - seam.x + (seam.nx < 0 ? box.w : 0);
    const dy = box.y - seam.y + (seam.ny < 0 ? box.h : 0);
    space = Math.min(space, dx * seam.nx + dy * seam.ny - seam.gap);
  }
  return space;
}

export function candidates(pane, layout, preferred, subjects, occupied, previous, placement = "auto") {
  const { w, h } = layout, { inset } = pane;
  const [px, py] = anchors[preferred] ?? anchors["bottom-left"];
  const scores = [];
  for (const [name, [u, v]] of positions) {
    if (placement !== "auto" && name !== placement) continue;
    const x = pane.x + inset + (pane.w - w - 2 * inset) * u;
    const y = pane.y + inset + (pane.h - h - 2 * inset) * v;
    const box = { x, y, w, h };
    const edge = margin(box, pane);
    if (edge < inset - 0.01) continue;
    let subject = 0, graphic = 0;
    for (const s of subjects) subject += overlap(box, s) / Math.min(w * h, s.w * s.h);
    for (const g of occupied) graphic += overlap(box, g) / (w * h);
    const movement = previous && previous.name !== name ?
      0.8 + Math.hypot((x - previous.x) / pane.w, (y - previous.y) / pane.h) : 0;
    const score = subject * 20 + graphic * 100 + Math.hypot(u - px, v - py) + 3 / edge + movement;
    scores.push({ ...box, name, subject, graphic, score });
  }
  return scores.sort((a, b) => a.score - b.score);
}

function measure(ctx, { item, style }, width) {
  const { padding: pad, layout } = style;
  const icon = item.icon && OCTICONS[icons[item.icon]].map(d => new Path2D(d));
  const left = pad + 5 + (icon ? 34 : 0);
  const limit = width - pad - left, rows = [];
  const wide = layout === "compare" && item.secondary && limit >= 440;
  const size = Math.max(20, Math.min(style.size, Math.floor(width / 10)));
  let y = pad, used = 0, pairY = pad;
  for (const key of ["eyebrow", "headline", "secondary", "body"]) {
    if (!item[key]) continue;
    const label = key === "eyebrow", title = key === "headline" || layout === "compare" && key === "secondary";
    const fontSize = label ? 14 : title ? size : key === "body" ? 17 : 18;
    const font = `${label || title ? 700 : 500} ${fontSize}px ${label || title && style.typeface === "mono" ? "monospace" : sans}`;
    ctx.font = font;
    const max = wide && title ? (limit - 32) / 2 : limit;
    const second = wide && key === "secondary";
    if (key === "headline") pairY = y;
    let line = "", top = second ? pairY : y;
    function flush() {
      rows.push({ text: line, font, x: left + (second ? max + 32 : 0), y: top, label, title });
      used = Math.max(used, ctx.measureText(line).width);
      top += Math.ceil(fontSize * 1.3);
      line = "";
    }
    const text = item[key].trim().replace(/\s+/gu, " ");
    for (const word of (label ? text.toUpperCase() : text).split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width <= max) { line = next; continue; }
      if (line) flush();
      for (const { segment } of graphemes.segment(word)) {
        if (ctx.measureText(line + segment).width > max) {
          if (!line || ctx.measureText(segment).width > max) return null;
          flush();
        }
        line += segment;
      }
    }
    if (line) flush();
    y = Math.max(y, top + 5);
  }
  const w = layout === "strap" ? Math.min(width, Math.ceil(used + left + pad + 8)) : width;
  return { rows, w, h: Math.max(y - 5, pad + (icon ? 24 : 0)) + pad, icon, pairY, wide };
}

function paint(ctx, g, box, layout, time, still) {
  const { item, style } = g, { rows, w, h, icon } = layout;
  const paper = style.material === "paper", accent = colors[item.tone ?? style.tone];
  const ink = "#0d1117", white = "#f0f6fc";
  const leaving = time >= g.end - style.exitTime;
  const motion = leaving ? style.exit : style.enter;
  const phase = still ? 1 : leaving ? (g.end - time) / style.exitTime :
    style.entranceTime ? (time - g.start) / style.entranceTime : 1;
  const t = minimumJerk(phase);
  ctx.save();
  ctx.translate(box.x, box.y);
  ctx.beginPath();
  if (motion === "wipe") ctx.rect(0, 0, w * t, h);
  else if (motion === "reveal") ctx.rect(0, h * (1 - t), w, h * t);
  else if (motion === "expand") ctx.rect(w * (1 - t) / 2, 0, w * t, h);
  else ctx.rect(0, 0, w, h);
  ctx.clip();
  if (motion === "slide") ctx.translate(-w * (1 - t), 0);
  if (motion === "fade" || motion === "stagger") ctx.globalAlpha = t;
  ctx.fillStyle = paper ? white : ink;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = accent;
  if (style.layout === "banner") ctx.fillRect(0, 0, w, 6);
  else ctx.fillRect(0, 0, 5, h);
  if (style.layout === "strap") {
    ctx.fillRect(w - 40, 0, 22, 4);
    ctx.fillRect(w - 14, 0, 14, 4);
  }
  if (style.layout === "card") ctx.fillRect(0, 0, w / 4, 5);
  if (layout.wide) ctx.fillRect(w / 2 + (icon ? 19 : 2), layout.pairY, 2, style.size);
  if (icon) {
    ctx.save();
    ctx.translate(style.padding + 5, style.padding);
    if (paper) ctx.fillStyle = ink;
    for (const path of icon) ctx.fill(path);
    ctx.restore();
  }
  ctx.textBaseline = "top";
  for (const [i, row] of rows.entries()) {
    const reveal = motion === "stagger" ? minimumJerk((phase - 0.4 * i / rows.length) / 0.6) : 1;
    ctx.save();
    ctx.globalAlpha *= reveal;
    ctx.font = row.font;
    ctx.fillStyle = paper ? ink : row.label ? accent : row.title ? white : "#c9d1d9";
    ctx.fillText(row.text, row.x, row.y + (1 - reveal) * 8);
    ctx.restore();
  }
  ctx.restore();
  return t;
}

export function broadcastRenderer() {
  const cache = new WeakMap(), history = new Map();
  let diagnostics = [], debug = false;
  function draw(ctx, time, still, frame, panes, subjects, active) {
    const occupied = [];
    diagnostics = [];
    for (const g of history.keys()) if (!active.includes(g)) history.delete(g);
    for (const g of active) {
      const { item, style } = g;
      const index = item.pane ? panes.findIndex(p => p.id === item.pane) : -1;
      const pane = item.pane ? panes[index] : frame;
      const report = { template: item.template, pane: item.pane, required: g.required, available: g.available,
        subjects, warnings: [...g.warnings], candidates: [], placement: null, progress: 0 };
      diagnostics.push(report);
      if (!pane) { report.warnings.push("Pane joined or absent; deferred"); continue; }
      const max = Math.floor(pane.w - 2 * pane.inset);
      const width = Math.min(max, Math.max(style.minWidth, Math.floor(max * style.width)));
      let entry = cache.get(g);
      if (!entry || entry.max !== max || entry.height !== pane.h) {
        let layout = width >= style.minWidth ? measure(ctx, g, width) : null;
        if (layout && layout.h > pane.h - 2 * pane.inset && width < max) layout = measure(ctx, g, max);
        entry = { max, height: pane.h, layout };
        cache.set(g, entry);
      }
      const { layout } = entry, prev = history.get(g);
      // Later inset cameras occlude earlier panes, but not full-frame editorial graphics.
      const obstacles = index >= 0 && index < panes.length - 1 && !pane.seam ?
        occupied.concat(panes.slice(index + 1)) : occupied;
      const scores = report.candidates = layout ? candidates(pane, layout, style.placement, subjects, obstacles, prev?.box, item.placement) : [];
      const best = scores.find(c => !c.graphic && (c.subject < 0.6 || item.placement && item.placement !== "auto"));
      if (debug) {
        ctx.strokeStyle = "#5fed83";
        ctx.strokeRect(pane.x + pane.inset, pane.y + pane.inset, max, pane.h - 2 * pane.inset);
        ctx.strokeStyle = "#ff7b72";
        for (const s of subjects) ctx.strokeRect(s.x, s.y, s.w, s.h);
        ctx.strokeStyle = "#79c0ff";
        for (const c of scores) ctx.strokeRect(c.x, c.y, c.w, c.h);
      }
      if (!best) {
        report.warnings.push("Deferred: shorten text, enlarge pane or stagger graphics");
        history.delete(g);
        continue;
      }
      if (best.subject) report.warnings.push("Subject overlap; try another anchor or a wider shot");
      const changed = prev && prev.box.name !== best.name;
      const from = changed ? prev.box : prev?.from, since = changed ? time : prev?.since;
      const box = { ...best };
      if (!still && from && time - since < 0.32) {
        const t = minimumJerk((time - since) / 0.32);
        const moving = { ...box, x: from.x + (box.x - from.x) * t, y: from.y + (box.y - from.y) * t };
        if (margin(moving, pane) >= pane.inset && !obstacles.some(o => overlap(moving, o))) Object.assign(box, moving);
      }
      history.set(g, { box, from, since });
      occupied.push(box);
      report.placement = box;
      report.progress = paint(ctx, g, box, layout, time, still);
    }
  }
  return { draw, reset() { history.clear(); diagnostics.length = 0; },
    inspect: () => structuredClone(diagnostics), debug(value) { debug = value; } };
}
