import { AVATAR_NAMES, ENGINE_NAMES, KIND_NAMES } from "../catalog.js";
import { buildingTone } from "../minimap.js";
import { factionTheme } from "../render/factions.js";
import { LOT_SCENES } from "../render/lots.js";
import { buffer, packColor, STRIDE } from "../render/mesh.js";
import { mix } from "../render/style.js";
import { terrainContext } from "../render/tiles.js";
import { CELL_MM, printSize } from "./physical-game.js";
import { printJob, printJson, printPalette } from "./print-3mf.js";
import { zip } from "./zip.js";

// The renderer omits undersides and overlaps solids. Sample the top envelope instead
// of exporting open triangles, so every roof is supported down to the base.
function relief(town, tile, grid) {
  const { theme, tileFor } = town;
  const solid = buffer(), lines = buffer();
  const context = kind => terrainContext({ T: factionTheme(theme, kind), solid, alpha: solid, lines, c: packColor,
    stateColor: e => theme[buildingTone(e)], born: -1000, still: true, time: 0 }, tileFor);
  const lot = { ...tile.lot, x: 0, z: 0, r: 0.5 };
  for (const e of tile.items) {
    const view = tileFor(e), ctx = context(e.kind);
    view.draw(ctx, e, lot, -1000);
    if (e.kind === "dependency" && e.state === "alert") view.effect?.(ctx, e, lot, -1000);
  }
  const mesh = solid.view(), { nx, ny, heights, colors } = grid;
  const margin = tile.number ? 12 : 0;
  const sx = (nx - 4) / tile.width, sy = (ny - margin - 4) / tile.depth;
  const point = i => [nx / 2 + mesh[i] * sx, (ny + margin) / 2 - mesh[i + 2] * sy, mesh[i + 1]];
  for (let i = 0; i < mesh.length; i += 3 * STRIDE) {
    const [ax, ay, az] = point(i), [bx, by, bz] = point(i + STRIDE), [cx, cy, cz] = point(i + STRIDE * 2);
    const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(det) < 1e-8) continue;
    const x0 = Math.max(1, Math.ceil(Math.min(ax, bx, cx))), x1 = Math.min(nx - 1, Math.max(ax, bx, cx));
    const y0 = Math.max(margin + 1, Math.ceil(Math.min(ay, by, cy))), y1 = Math.min(ny - 1, Math.max(ay, by, cy));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const u = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / det;
      const v = ((y - ay) * (bx - ax) - (x - ax) * (by - ay)) / det;
      if (u < -1e-6 || v < -1e-6 || u + v > 1.000001) continue;
      const h = az + u * (bz - az) + v * (cz - az);
      const k = y * (nx + 1) + x;
      const height = Math.min(28, h * CELL_MM);
      // Later coplanar surfaces win, as they do on screen.
      if (height >= heights[k]) {
        const alpha = mesh[i + 9];
        for (let j = 0; j < 3; j++) colors[k * 3 + j] += (mesh[i + 6 + j] - colors[k * 3 + j]) * alpha;
      }
      heights[k] = Math.max(heights[k], height);
    }
  }
}

// Slicers silently drop anything narrower than the nozzle, such as masts and stakes. Widen
// features less than three samples across, about 0.7 mm, so a 0.4 mm nozzle can print them.
function thicken({ nx, ny, heights, colors }, margin) {
  const w = nx + 1, around = [-w - 1, -w, -w + 1, -1, 0, 1, w - 1, w, w + 1];
  const inside = visit => { for (let y = margin + 1; y < ny; y++) for (let x = 1; x < nx; x++) visit(y * w + x); };
  const eroded = new Float32Array(heights.length), source = heights.slice(), paint = colors.slice();
  inside(k => { eroded[k] = Math.min(...around.map(d => source[k + d])); });
  inside(k => {
    const wide = Math.max(...around.map(d => eroded[k + d]));
    if (source[k] - wide < 0.4) return;
    for (const d of around) {
      const to = k + d, x = to % w, y = (to - x) / w;
      if (x < 1 || x >= nx || y <= margin || y >= ny || heights[to] >= source[k]) continue;
      heights[to] = source[k];
      for (let j = 0; j < 3; j++) colors[to * 3 + j] = paint[k * 3 + j];
    }
  });
}

// A broad, tapered pawn above the number plate fits on a single road cell.
function pawn({ nx, ny, heights, colors }, color) {
  for (let y = 13; y < ny; y++) for (let x = 1; x < nx; x++) {
    const r = Math.hypot(x - nx / 2, y - (ny + 12) / 2);
    const k = y * (nx + 1) + x;
    heights[k] = r < 7 ? 12 + Math.sqrt(49 - r * r) * 0.4 : Math.max(0, (13 - r) * 2);
    if (heights[k]) colors.set(color, k * 3);
  }
}

// Three by five raised numerals keep identical buildings and pawns identifiable after printing.
const digits = ["75557", "26227", "71747", "71717", "55711", "74717", "74757", "71111", "75757", "75717"];
function label({ nx, heights, colors }, number, color) {
  const code = String(number);
  const left = Math.floor((nx - code.length * 8 + 2) / 2);
  for (let i = 0; i < code.length; i++) for (let y = 0; y < 10; y++) for (let x = 0; x < 6; x++) {
    if (!(Number(digits[code[i]][y >> 1]) & (4 >> (x >> 1)))) continue;
    const k = (11 - y) * (nx + 1) + left + i * 8 + x;
    heights[k] = 0.7;
    colors.set(color, k * 3);
  }
}

function pieceGrid(town, piece, base) {
  const T = town.theme;
  const width = (piece.width ?? 1) * CELL_MM - 0.5, depth = (piece.depth ?? 1) * CELL_MM - 0.5;
  const nx = Math.round(width / 0.36), ny = Math.round(depth / 0.36);
  const heights = new Float32Array((nx + 1) * (ny + 1));
  const colors = Float32Array.from({ length: heights.length * 3 }, (_, i) => base[i % 3]);
  const grid = { width, depth, nx, ny, heights, colors };
  if (piece.person) pawn(grid, T.ok); // the tone of an NPC's card
  else if (piece.lot.kind === "road") {
    const dash = mix(T.road, T.fg, 0.2);
    for (let y = 4; y < ny; y++) if (y % 20 < 12) for (let x = 18; x < 23; x++) {
      heights[y * (nx + 1) + x] = 0.5;
      colors.set(dash, (y * (nx + 1) + x) * 3);
    }
  } else {
    relief(town, piece, grid);
    thicken(grid, piece.number ? 12 : 0);
  }
  if (piece.number) label(grid, piece.number, T.fg);
  return grid;
}

// Visit the closed solid: relief on top, straight sides and a flat base. `owner` is the grid
// vertex whose color a facet takes, or -1 for the sides and base.
function facets({ width, depth, nx, ny, heights }, visit) {
  const top = (x, y) => [width * x / nx, depth * y / ny, 1.6 + heights[y * (nx + 1) + x]];
  function edge(a, b) {
    const p = [a[0], a[1], 0], q = [b[0], b[1], 0];
    visit(p, q, b, -1); visit(p, b, a, -1);
    visit(q, p, [width / 2, depth / 2, 0], -1);
  }
  // Steep facets take the roof's color, not the ground's.
  const highest = (...ids) => ids.reduce((best, id) => heights[id] > heights[best] ? id : best);
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const a = top(x, y), b = top(x + 1, y), c = top(x + 1, y + 1), d = top(x, y + 1);
    const i = y * (nx + 1) + x, k = i + nx + 2;
    visit(a, b, c, highest(i, i + 1, k)); visit(a, c, d, highest(i, k, k - 1));
    if (!y) edge(a, b);
    if (x === nx - 1) edge(b, c);
    if (y === ny - 1) edge(c, d);
    if (!x) edge(d, a);
  }
}

function model(town, piece) {
  const T = town.theme, base = piece.lot?.kind === "road" ? T.road : T.ground;
  const grid = pieceGrid(town, piece, base);
  // Keep the number in its own color: it identifies the piece.
  const { palette, indices } = printPalette(grid.colors, piece.number ? [base, T.fg] : [base]);
  return printJob(palette, visit => facets(grid, (a, b, c, owner) => visit(a, b, c, owner < 0 ? 0 : indices[owner])));
}

export function tileModel(town, e) {
  const lot = { slot: 0, kind: e.kind };
  return model(town, { lot, items: [e], ...printSize(e, lot) }).file();
}

/** List every printable piece: numbered buildings and NPCs, then one of each terrain tile. */
export function modelPieces(towns) {
  const pieces = [];
  for (const town of towns) for (const piece of [...town.tiles, ...town.npcs]) {
    const item = piece.person ?? piece.items[0];
    const avatar = piece.person && (AVATAR_NAMES[item.avatar] ?? ENGINE_NAMES[item.avatar]);
    pieces.push({ town, piece, group: piece.person ? "npc" : "building", number: piece.number,
      label: avatar || item.label || item.id || item.kind,
      kind: piece.person ? (avatar && item.label) || "Person" : KIND_NAMES[item.kind] ?? item.kind, name: `${piece.number}-${piece.person ? "npc" : piece.lot.kind}.3mf` });
  }
  // Print additional copies as needed rather than duplicating every empty cell.
  for (const kind of ["road", ...LOT_SCENES, "park", "water", "plaza"]) {
    const size = kind === "water" || kind === "plaza" ? 2 : 1;
    const piece = { lot: { kind }, items: [{ kind }], width: size, depth: size };
    pieces.push({ town: towns[0], piece, group: "terrain", kind: "Tile", label: kind, name: `terrain-${kind}.3mf` });
  }
  return pieces;
}

export const pieceJob = ({ town, piece }) => model(town, piece);

/** Draw a piece's printed relief in a cabinet projection, back rows first, as a catalog thumbnail. */
export function piecePreview({ town, piece }, canvas) {
  const T = town.theme, base = piece.lot?.kind === "road" ? T.road : T.ground;
  const { width, depth, nx, ny, heights, colors } = pieceGrid(town, piece, base);
  const ctx = canvas.getContext("2d"), W = canvas.width, H = canvas.height, squash = 0.6, plinth = 1.6;
  let top = 0;
  for (const h of heights) top = Math.max(top, h);
  top += plinth;
  const s = Math.min(W * 0.86 / width, H * 0.86 / (depth * squash + top));
  const ox = (W - width * s) / 2, oy = (H - (depth * squash + top) * s) / 2 + top * s;
  const dx = width / nx * s, dy = depth / ny * squash * s;
  const rgb = (k, light) => `rgb(${[0, 1, 2].map(j => Math.round(Math.min(1, Math.max(0, colors[k * 3 + j] * light)) * 255))})`;
  ctx.clearRect(0, 0, W, H);
  for (let y = ny; y >= 0; y--) for (let x = 0; x <= nx; x++) {
    const k = y * (nx + 1) + x, h = (plinth + heights[k]) * s;
    const left = heights[x ? k - 1 : k], right = heights[x < nx ? k + 1 : k];
    const back = heights[y < ny ? k + nx + 1 : k], front = heights[y ? k - nx - 1 : k];
    // Light from the back left: slopes facing it brighten, the rest darken.
    const light = Math.min(1.25, Math.max(0.55, 1 + (left - right) * 0.06 + (back - front) * 0.06));
    const sx = ox + x * dx, sy = oy + (ny - y) * dy;
    ctx.fillStyle = rgb(k, 0.62);
    ctx.fillRect(sx, sy - h, dx + 0.6, h + dy);
    ctx.fillStyle = rgb(k, light);
    ctx.fillRect(sx, sy - h, dx + 0.6, dy + 0.6);
  }
}

export function reelInventory(parts) {
  const inventory = new Map();
  for (const { name: file, reels } of parts) for (const { tray, target, ...reel } of reels) {
    if (!inventory.has(reel.code)) inventory.set(reel.code, { ...reel, parts: [] });
    inventory.get(reel.code).parts.push({ file, tray, target });
  }
  return [...inventory.values()];
}

async function* models(towns) {
  const parts = [];
  for (const entry of modelPieces(towns)) {
    const job = pieceJob(entry);
    parts.push({ name: entry.name, reels: job.reels });
    yield { name: entry.name, file: await job.file() };
  }
  yield { name: "reels.json", file: printJson(reelInventory(parts)) };
}

export const gameModels = towns => zip(models(towns), "application/zip");
