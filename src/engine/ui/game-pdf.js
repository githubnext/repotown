import { AVATAR_NAMES, ENGINE_NAMES, KIND_NAMES, SIGNS } from "../catalog.js";
import { PITCH, roadAt } from "../layout.js";
import { OCTICONS } from "../octicons.js";
import { signOf } from "../render/atlas.js";
import { LIGHT } from "../render/style.js";
import { CELL_MM } from "./physical-game.js";

// A4, with up to a 180 x 240 mm trim area aligned to whole cells. Keep the same physical scale across sheets.
const W = 210, H = 297, PIXELS_PER_MM = 10;
const COLS = Math.floor(180 / CELL_MM), ROWS = Math.floor(240 / CELL_MM);
const ink = "#1f2328", muted = "#424a53", line = "#909692";

function text(ctx, value, x, y, size, width, color = ink, align = "left", weight = 600) {
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.font = `${weight} ${size}px "Mona Sans", system-ui, sans-serif`;
  ctx.fillText(value, x, y, width);
}

function sign(ctx, e, x, y, size) {
  const [icon, tone] = SIGNS[signOf(e)] ?? [e.kind === "person" ? "person" : "package", "ok"];
  ctx.save();
  ctx.translate(x - size / 2, y - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.fillStyle = LIGHT[tone] ?? ink;
  for (const path of OCTICONS[icon]) ctx.fill(new Path2D(path));
  ctx.restore();
}

function card(ctx, { number, item, start, script }, x, y, t) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = line;
  ctx.strokeRect(0, 0, 60, 80);
  ctx.fillStyle = "#f2f5f3";
  ctx.fillRect(1, 1, 58, 14);
  sign(ctx, item, 7, 8, 7);
  text(ctx, KIND_NAMES[item.kind], 13, 9.3, 3.3, 29);
  text(ctx, number, 56, 10, 5, 12, LIGHT.ok, "right", 700);
  const person = item.kind === "person";
  const reference = person ? AVATAR_NAMES[item.avatar] ?? ENGINE_NAMES[item.avatar] ?? item.id : item.ref || item.id;
  text(ctx, reference, 4, 22, 3.2, 52, muted);
  let title = item.label;
  ctx.font = '700 4.2px "Mona Sans", system-ui, sans-serif';
  for (let i = 0; title && i < 3; i++) {
    const chars = Array.from(title);
    let end = Math.min(chars.length, 40);
    while (end > 1 && ctx.measureText(chars.slice(0, end).join("")).width > 51) end--;
    if (end < chars.length) {
      const space = chars.lastIndexOf(" ", end);
      if (space > end / 2) end = space;
    }
    text(ctx, chars.slice(0, end).join("") + (i === 2 && end < chars.length ? "…" : ""), 4, 30 + i * 5.5, 4.2, 52, ink, "left", 700);
    title = chars.slice(end).join("").trimStart();
  }
  const details = person ? [script, start && `${t("physical.start")} → ${start}`] :
    [item.state, item.checks && `CI: ${item.checks}`, item.review, item.severity, item.version, item.engine];
  text(ctx, details.filter(Boolean).join(" · "), 4, 50, 3.4, 52);
  ctx.strokeStyle = line;
  for (const y of [59, 67, 75]) {
    ctx.beginPath(); ctx.moveTo(4, y); ctx.lineTo(56, y); ctx.stroke();
  }
  ctx.restore();
}

function board(ctx, town, x0, z0, width, depth, scale, overview) {
  const { bounds, river, terrain } = town.layout;
  ctx.save();
  ctx.translate(15, 28);
  ctx.beginPath(); ctx.rect(0, 0, width * scale, depth * scale); ctx.clip();
  ctx.scale(scale, scale);
  ctx.translate(-x0, -z0);
  const left = roadAt(bounds.minBx) - 0.5, right = roadAt(bounds.maxBx + 1) + 0.5;
  const top = roadAt(bounds.minBz) - 0.5, bottom = roadAt(bounds.maxBz + 1) + 0.5;
  ctx.fillStyle = "#f2f5f3";
  ctx.fillRect(left, top, right - left, bottom - top);
  if (river) {
    ctx.fillStyle = "#ddf4ff";
    ctx.fillRect(river.x0, river.z0, river.x1 - river.x0, river.z1 - river.z0);
  }
  ctx.fillStyle = "#d1d9e0";
  for (let x = left; x < right; x += PITCH) ctx.fillRect(x, top, 1, bottom - top);
  for (let z = top; z < bottom; z += PITCH) ctx.fillRect(left, z, right - left, 1);
  for (const [key, kind] of terrain) {
    const [bx, bz] = key.split(",").map(Number);
    ctx.fillStyle = { water: "#ddf4ff", park: "#bfffd1", plaza: "#e4ebe6" }[kind];
    ctx.fillRect(bx * PITCH - 1, bz * PITCH - 1, 2, 2);
  }
  ctx.lineWidth = 0.15 / scale;
  ctx.strokeStyle = line;
  ctx.beginPath();
  for (let x = left; x <= right; x++) { ctx.moveTo(x, top); ctx.lineTo(x, bottom); }
  for (let z = top; z <= bottom; z++) { ctx.moveTo(left, z); ctx.lineTo(right, z); }
  ctx.stroke();
  ctx.lineWidth = 0.3 / scale;
  for (const { lot: { x, z }, items: [e], number, width: w, depth: d } of town.tiles) {
    if (x + w / 2 <= x0 || x - w / 2 >= x0 + width || z + d / 2 <= z0 || z - d / 2 >= z0 + depth) continue;
    ctx.fillStyle = "white";
    ctx.strokeStyle = muted;
    ctx.fillRect(x - w / 2, z - d / 2, w, d);
    ctx.strokeRect(x - w / 2, z - d / 2, w, d);
    // Put the key on the sheet containing the center, away from the cut edge.
    if (x < x0 || x >= x0 + width || z < z0 || z >= z0 + depth) continue;
    const cx = Math.max(x0 + 0.46, Math.min(x, x0 + width - 0.46));
    const cz = Math.max(z0 + 0.46, Math.min(z, z0 + depth - 0.46));
    sign(ctx, e, cx, cz - 0.17, 0.42);
    text(ctx, number, cx, cz + 0.37, 0.29, 0.88, ink, "center", 700);
  }
  ctx.restore();
  ctx.strokeStyle = muted;
  ctx.strokeRect(15, 28, width * scale, depth * scale);
  if (!overview) return;
  let sheet = 0;
  for (let row = 0; row < depth; row += ROWS) for (let col = 0; col < width; col += COLS) {
    const x = 15 + col * scale, y = 28 + row * scale;
    ctx.strokeStyle = LIGHT.ok;
    ctx.strokeRect(x, y, Math.min(width - col, COLS) * scale, Math.min(depth - row, ROWS) * scale);
    ctx.fillStyle = LIGHT.ok;
    ctx.fillRect(x, y, 9, 6);
    text(ctx, ++sheet, x + 4.5, y + 4.6, 4, 8, "white", "center");
  }
}

function* sheets(town, kind, t) {
  if (kind === "cards") {
    const cards = town.tiles.flatMap(tile => tile.items.map(item => ({ item, number: tile.number })));
    for (const npc of town.npcs) cards.push({ ...npc, item: npc.person });
    for (let i = 0; i < cards.length; i += 9) {
      yield { label: `${t("settings.cards")} · ${1 + i / 9}/${Math.ceil(cards.length / 9)}`, note: t("physical.cut"),
        draw: ctx => cards.slice(i, i + 9).forEach((c, j) => card(ctx, c, 15 + j % 3 * 60, 28 + Math.floor(j / 3) * 80, t)) };
    }
    return;
  }
  const { bounds: b, river } = town.layout;
  const x = Math.floor(Math.min(roadAt(b.minBx) - 0.5, river?.x0 ?? 0));
  const z = Math.floor(river?.z0 ?? roadAt(b.minBz) - 0.5);
  const width = Math.ceil(Math.max(roadAt(b.maxBx + 1) + 0.5, river?.x1 ?? 0)) - x;
  const depth = roadAt(b.maxBz + 1) + 0.5 - z;
  const total = Math.ceil(width / COLS) * Math.ceil(depth / ROWS);
  if (total > 1) yield { label: t("physical.overview"), note: t("physical.join"),
    draw: ctx => board(ctx, town, x, z, width, depth, Math.min(180 / width, 240 / depth), true) };
  let index = 0;
  for (let row = 0; row < depth; row += ROWS) for (let col = 0; col < width; col += COLS) {
    yield { label: `${++index}/${total} · 100%`, note: t("physical.match"),
      draw: ctx => board(ctx, town, x + col, z + row, Math.min(width - col, COLS), Math.min(depth - row, ROWS), CELL_MM, false) };
  }
}

// Rasterize one sheet at a time, preserving Unicode labels without embedding a font or repository text in PDF syntax.
export async function gamePdf(doc, towns, kind, t) {
  const canvas = doc.createElement("canvas");
  canvas.width = W * PIXELS_PER_MM;
  canvas.height = H * PIXELS_PER_MM;
  const ctx = canvas.getContext("2d");
  ctx.scale(PIXELS_PER_MM, PIXELS_PER_MM);
  ctx.lineWidth = 0.2;
  const parts = [], offsets = [0], pages = [];
  let length = 0;
  function put(data) {
    parts.push(data);
    length += typeof data === "string" ? data.length : data.size;
  }
  function object(id, dict, stream = null) {
    offsets[id] = length;
    put(`${id} 0 obj\n<< ${dict}`);
    if (stream) {
      put(` /Length ${stream.size} >>\nstream\n`);
      put(stream);
      put("\nendstream");
    } else put(" >>");
    put("\nendobj\n");
  }
  put("%PDF-1.4\n");
  const pw = W * 72 / 25.4, ph = H * 72 / 25.4;
  for (const town of towns) for (const page of sheets(town, kind, t)) {
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, W, H);
    text(ctx, "RepoTown", 15, 19, 5, 30, LIGHT.ok, "left", 700);
    text(ctx, town.name, 47, 19, 4, 92);
    text(ctx, page.label, 195, 19, 3.8, 54, ink, "right");
    page.draw(ctx);
    text(ctx, page.note, 15, 277, 3.3, 180, muted);
    const jpeg = await new Promise((resolve, reject) => canvas.toBlob(blob => blob?.type === "image/jpeg" ?
      resolve(blob) : reject(new Error("JPEG encoding failed")), "image/jpeg", 0.95));
    const id = 3 + pages.length * 3;
    pages.push(`${id} 0 R`);
    object(id, `/Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Sheet ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R`);
    object(id + 1, `/Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, jpeg);
    object(id + 2, "", new Blob([`q ${pw} 0 0 ${ph} 0 0 cm /Sheet Do Q`]));
  }
  object(1, "/Type /Catalog /Pages 2 0 R");
  object(2, `/Type /Pages /Count ${pages.length} /Kids [${pages.join(" ")}]`);
  const xref = length;
  put(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (const offset of offsets.slice(1)) put(`${String(offset).padStart(10, "0")} 00000 n \n`);
  put(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}
