// Extrude public/favicon.svg into public/repotown-mark.3mf, a printable tile with raised streets and blocks.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { printJob, printPalette } from "../src/engine/ui/print-3mf.js";

const MM = 1; // per SVG unit, so the tile is 32 mm wide
const BASE = 1.6;
// Tops in millimeters for the streets, then the main, start and branch blocks, in SVG order.
const TOPS = [2.8, 5.2, 4, 6.4];

function outline(d) {
  const shapes = [];
  let x = 0, y = 0;
  for (const [, op, args] of d.matchAll(/([a-z])([^a-z]*)/gi)) {
    const n = args.trim().split(/[\s,]+/).map(Number);
    if (op === "M") { [x, y] = n; shapes.push([]); }
    else if (op === "h") x += n[0];
    else if (op === "H") x = n[0];
    else if (op === "v") y += n[0];
    else if (op === "V") y = n[0];
    else if (op === "Z") continue;
    else throw new Error(`Unsupported path command: ${op}`);
    shapes.at(-1).push([x, y]);
  }
  return shapes.map(points => {
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  });
}

/** Read the mark's tile and its axis-aligned shapes. */
function mark(svg) {
  const rect = svg.match(/<rect width="(\d+)" height="\1" rx="(\d+)" fill="(#\w{6})"/);
  const paths = [...svg.matchAll(/<path fill="(#\w{6})" d="([^"]+)"/g)];
  if (!rect || paths.length !== TOPS.length) throw new Error("Update scripts/logo-3mf.mjs to match favicon.svg");
  const layers = paths.map(([, fill, d], i) => ({ fill, top: TOPS[i], boxes: outline(d) }));
  // The streets and both green blocks share one spool; their heights distinguish them.
  layers[1].fill = layers[0].fill;
  layers[2].fill = layers[0].fill;
  return { size: Number(rect[1]), radius: Number(rect[2]), fill: rect[3], layers };
}

/** Visit the triangles of one closed solid. `visit` takes three points in millimeters and a fill color. */
export function markFacets(svg, visit) {
  const { size, radius: r, fill, layers } = mark(svg);
  const round = n => Math.round(n * 1e6) / 1e6;
  const edges = layers.flatMap(({ boxes }) => boxes.flat());
  // Every grid line that crosses a rounded corner must meet another on the arc. Boundary cells are then exact triangles.
  const arc = t => r - Math.sqrt(r * r - (r - t) ** 2);
  const near = edges.map(n => Math.min(n, size - n)).filter(n => n < r);
  const steps = Array.from({ length: 17 }, (_, i) => r - r * Math.cos(i * Math.PI / 32));
  const offsets = [...steps, ...near, ...near.map(arc)];
  const lines = [...new Set([...offsets, ...offsets.map(n => size - n), ...edges].map(round))].sort((a, b) => a - b);
  const inside = (/** @type {number[]} */ [x, y]) => {
    const dx = Math.max(r - x, x - size + r, 0), dy = Math.max(r - y, y - size + r, 0);
    return Math.hypot(dx, dy) <= r + 1e-5;
  };
  const cells = [], neighbors = new Map();
  const key = (p, q) => `${p}|${q}`;
  for (let j = 1; j < lines.length; j++) for (let i = 1; i < lines.length; i++) {
    const [x0, x1, y0, y1] = [lines[i - 1], lines[i], lines[j - 1], lines[j]];
    const points = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].filter(inside);
    if (points.length < 3) continue;
    const x = (x0 + x1) / 2, y = size - (y0 + y1) / 2; // SVG y points down
    const layer = layers.findLast(({ boxes }) => boxes.some(b => x > b[0] && x < b[2] && y > b[1] && y < b[3]));
    const cell = { points, top: layer?.top ?? BASE, fill: layer?.fill ?? fill };
    cells.push(cell);
    points.forEach((p, k) => neighbors.set(key(p, points[(k + 1) % points.length]), cell.top));
  }
  const levels = [0, BASE, ...TOPS].sort((a, b) => a - b);
  const at = (/** @type {number[]} */ [x, y], /** @type {number} */ z) => [x * MM, y * MM, z];
  for (const { points, top, fill: color } of cells) {
    for (let k = 2; k < points.length; k++) {
      const [a, b, c] = [points[0], points[k - 1], points[k]];
      visit(at(a, top), at(b, top), at(c, top), color);
      visit(at(a, 0), at(c, 0), at(b, 0), fill);
    }
    points.forEach((p, k) => {
      const q = points[(k + 1) % points.length], from = neighbors.get(key(q, p)) ?? 0;
      // Split walls at every level so neighboring walls share whole edges.
      for (let n = 1; n < levels.length; n++) {
        const [low, high] = [levels[n - 1], levels[n]];
        if (low < from || high > top) continue;
        const wall = high <= BASE ? fill : color;
        visit(at(p, low), at(q, low), at(q, high), wall);
        visit(at(p, low), at(q, high), at(p, high), wall);
      }
    });
  }
}

export function markJob(svg) {
  const facets = [];
  markFacets(svg, (...facet) => facets.push(facet));
  const fills = [...new Set([mark(svg).fill, ...facets.map(f => f[3])])];
  const rgb = fills.map(hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255));
  const { palette, indices } = printPalette(rgb.flat(), rgb);
  return printJob(palette, visit => { for (const [a, b, c, color] of facets) visit(a, b, c, indices[fills.indexOf(color)]); });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const job = markJob(readFileSync(new URL("../public/favicon.svg", import.meta.url), "utf8"));
  const file = await job.file();
  writeFileSync(new URL("../public/repotown-mark.3mf", import.meta.url), Buffer.from(await file.arrayBuffer()));
  writeFileSync(new URL("../public/repotown-mark.json", import.meta.url), JSON.stringify(job.settings, null, 2) + "\n");
}
