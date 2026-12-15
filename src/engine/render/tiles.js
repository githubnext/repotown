import { BRANCH_STATES, STATES } from "../catalog.js";
import { AIRPORT, heightOf, spansOf } from "../layout.js";
import { HALLS } from "../map.js";
import { STRUCTURES, EFFECTS } from "./buildings.js";
import { SCENES } from "./lots.js";
import { STRIDE, WATER } from "./mesh.js";
import { mix } from "./style.js";

// aBorn belongs to the placed tile, not its vertex data.
const SIZE = STRIDE - 1;
export const buildingStates = { hall: BRANCH_STATES, ...STATES };

export function compileTile(view, path) {
  const { kind, state, ref, prefab, effect } = view;
  const check = (ok, message) => {
    if (!ok) throw new TypeError(`${path}${message}`);
  };
  if (ref != null) check(buildingStates[kind], ".ref: requires a building");
  if (state != null) check(buildingStates[kind]?.includes(state), `.state: invalid state for ${kind}`);
  if (effect) check(effect === kind && Object.hasOwn(EFFECTS, effect), ".effect: expected the matching building effect");
  const tile = { kind, state, ref, effect: EFFECTS[effect] };
  if (prefab != null) {
    check(prefab === kind && (Object.hasOwn(STRUCTURES, kind) || Object.hasOwn(SCENES, kind)), ".prefab: expected the matching procedural tile");
    return { ...tile, draw: STRUCTURES[kind] ?? ((ctx, _e, lot) => SCENES[kind](ctx, lot.x, lot.z, lot.r)) };
  }
  let total = 0;
  const draws = view.draws.map(({ mode, vertices, indices, tone, mix }, i) => {
    const at = `.draws[${i}]`;
    const count = vertices.length / SIZE, lines = mode === "LINES";
    check(Number.isInteger(count), `${at}.vertices: expected ${SIZE} floats per vertex`);
    const length = indices?.length ?? count;
    check(length % (lines ? 2 : 3) === 0, `${at}: incomplete ${mode} primitive`);
    check(!indices || indices.every(index => index < count), `${at}.indices: vertex index out of range`);
    total += length;
    check(total <= 2048, `${at}: exceeds 2048 emitted vertices per tile`);
    let alpha = false;
    for (let j = 0; j < vertices.length; j += SIZE) {
      const [x, y, z, nx, ny, nz, r, g, b, a, glow] = vertices.slice(j, j + SIZE);
      const vertex = `${at}.vertices[${j}]`;
      check(Math.abs(x) <= 0.5 && Math.abs(z) <= 0.5 && y >= 0 && y <= 1, `${vertex}: position outside tile (X/Z -0.5 to 0.5, Y 0 to 1)`);
      check(Math.abs(Math.hypot(nx, ny, nz) - 1) < 0.001, `${vertex}: expected a unit normal`);
      check([r, g, b, a].every(n => n >= 0 && n <= 1), `${vertex}: expected RGBA in [0,1]`);
      check(!lines || a === 1, `${vertex}: lines must be opaque`);
      check(glow <= 1 || glow >= WATER, `${vertex}: invalid glow`);
      alpha ||= a < 1;
    }
    return { vertices: new Float32Array(vertices), indices: indices && new Uint16Array(indices), length, tone, mix,
      buffer: lines ? "lines" : alpha ? "alpha" : "solid" };
  });
  return { ...tile, draw: (ctx, e, lot, born) => drawMesh(draws, ctx, e, lot, born) };
}

// Preserve the envelope used for picking, including separate lobby/roof and PR storeys.
export function tileBounds(e, lot) {
  if (e.kind === "water" || e.kind === "plaza") return { width: 2, depth: 2, spans: [[0, 1]] };
  if (!buildingStates[e.kind]) return { width: 1, depth: 1, spans: [[0, 1]] };
  if (e.kind === "hall" || e.kind === "deployment") {
    const { width, depth } = e.kind === "hall" ? lot.hall ?? HALLS.capital : AIRPORT;
    return { width, depth, spans: [[0, heightOf(e, lot)]] };
  }
  return { width: e.kind === "release" ? 1.36 : 1, depth: 1, spans: spansOf(e) };
}

function drawMesh(draws, ctx, e, lot, born) {
  const { width, depth, spans } = tileBounds(e, lot);
  const color = key => key === "state" ? ctx.stateColor(e) : ctx.T[key];
  for (const draw of draws) {
    const { vertices: v, indices, length, tone, mix: tint } = draw;
    const base = tone ? color(tone) : [1, 1, 1];
    const rgb = tint ? mix(base, color(tint.tone), tint.amount) : base;
    const sink = ctx[draw.buffer];
    for (const [bottom, top] of spans) {
      const height = top - bottom;
      for (let i = 0; i < length; i++) {
        const j = (indices ? indices[i] : i) * SIZE;
        const col = ctx.c([v[j + 6] * rgb[0], v[j + 7] * rgb[1], v[j + 8] * rgb[2]], v[j + 9], v[j + 10]);
        // Transform normals by the inverse transpose of the lot scale.
        const nx = v[j + 3] / width, ny = v[j + 4] / height, nz = v[j + 5] / depth;
        const norm = Math.hypot(nx, ny, nz);
        sink.v(lot.x + v[j] * width, bottom + v[j + 1] * height, lot.z + v[j + 2] * depth,
          nx / norm, ny / norm, nz / norm, col, born);
      }
    }
  }
}

export function tileResolver(tiles) {
  const kinds = new Map();
  for (const tile of tiles) {
    if (!kinds.has(tile.kind)) kinds.set(tile.kind, []);
    kinds.get(tile.kind).push(tile);
  }
  return e => kinds.get(e.kind)?.findLast(tile =>
    (tile.ref == null || tile.ref === e.id) && (tile.state == null || tile.state === e.state));
}

export function terrainContext(ctx, resolve) {
  return { ...ctx, tile(kind, x, z, r = 0.5) {
    const e = { kind };
    resolve(e).draw(this, e, { x, z, r }, this.born);
  } };
}
