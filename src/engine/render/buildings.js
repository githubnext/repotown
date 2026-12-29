// State-dependent mesh generators and per-frame effects selected by city.tiles contributions.
import { hash } from "../util.js";
import { CAFETERIA, TRIGGERS, OUTPUTS, MAX_MEMORY, MAX_MEMORY_FILES, SEVERITIES } from "../catalog.js";
import { DEFAULT_WORKFLOW } from "../workflow.js";
import { LOBBY } from "../model.js";
import { architecture, dome, sphere } from "./architecture.js";
import { drawHouse } from "./houses.js";
import { box, flat, quad, tri, gable, pyramid, edges, ring, bar, beam, placed } from "./mesh.js";
import { mix } from "./style.js";
import {
  FACTORY_SCAN, FACTORY_SCAN_STILL, MOTION_TRAIL, MOTION_TRAIL_STILL,
} from "./materials.js";
import { AIRPORT, BERTH } from "../layout.js";
import { HALLS } from "../map.js";
import { ATLAS_SLOTS, signOf } from "./atlas.js";

// Output docks share the east edge: dock i of n spans this z range.
const dockSpan = (i, n, z) => { const w = 0.8 / Math.max(n, 1); return [z - 0.4 + i * w + 0.015, z - 0.4 + (i + 1) * w - 0.015]; };

// An agentic workflow is a 2 x 1 building (see layout); its lot sits midway between the tiles. The west tile is the
// sandbox: a glass greenhouse with the agent's avatar inside. The east tile is threat detection: every safe output
// rides a conveyor through an X-ray machine before it reaches its dock, and a blocked one drops into the quarantine
// cage. A factory has a steel and glass lab with a cargo gantry scanner; a farm (a daily improver) has a gabled
// glasshouse with a produce tunnel.
const WEST = -0.5, EAST = 0.5;
const WHITE = [0.95, 0.95, 0.93], STEEL = [0.72, 0.76, 0.8], WOOD = [0.55, 0.38, 0.22], GRASS = [0.36, 0.55, 0.3], BARN = [0.76, 0.19, 0.12];
const GREENHOUSE = { x0: -0.36, x1: 0.3, lab: { z: 0.32, h: 0.32 }, farm: { z: 0.3, eaves: 0.24, ridge: 0.44 } };
// The agent's avatar stands on a pad inside the glass, never above the roof.
const AVATAR = { x: -0.03, y: 0.2, size: 0.1 };
// The status mast between the tiles carries the state light and the dispatch role.
const MAST = { x: 0, z: -0.14, top: 0.66 };
// The X-ray machines, relative to the east tile's centre: a factory's gantry arch, a farm's tunnel. Each has a beam,
// a roof (top, where the alarm sits), the operator's monitor (x, z, y) and the quarantine cage (x, z).
const XRAY = {
  gantry: { x0: -0.12, x1: -0.04, y0: 0.06, y1: 0.46, w: 0.17, top: 0.54, monitor: [0.06, 0.32, 0.12], cage: [0.08, -0.3] },
  tunnel: { x0: -0.22, x1: 0.06, y0: 0.12, y1: 0.22, w: 0.1, top: 0.3, monitor: [-0.2, 0.32, 0.16], cage: [0.12, -0.27] },
};
// One tool unit per tool: on the lab's rooftop rack or along the glasshouse ridge.
function toolSpots(e, x, z, n) {
  const ax = x + WEST, { lab, farm } = GREENHOUSE;
  const [x0, x1, y, tz] = e.farm ? [ax + GREENHOUSE.x0 + 0.1, ax + GREENHOUSE.x1 - 0.1, farm.ridge + 0.016, z] : [ax - 0.22, ax + 0.16, lab.h + 0.1, z - 0.24];
  return Array.from({ length: n }, (_, i) => [n === 1 ? (x0 + x1) / 2 : x0 + ((x1 - x0) * i) / (n - 1), y, tz]);
}
function toolUnits({ T, solid: g, c }, spots, t0) {
  for (const [px, y, pz] of spots) {
    box(g, px - 0.03, y, pz - 0.03, px + 0.03, y + 0.06, pz + 0.03, c(mix(T.roof, T.fg, 0.15)), t0, c(T.roof));
    box(g, px - 0.007, y + 0.06, pz - 0.007, px + 0.007, y + 0.12, pz + 0.007, c(mix(T.fg, T.bg, 0.35)), t0);
  }
}
// The factory greenhouse: a flat steel and glass hall with a purple rim, seed benches and a raised glass lantern.
function labHouse(ctx, ax, z, rim, t0) {
  const { T, solid: g, c } = ctx, { z: d, h } = GREENHOUSE.lab, steel = c(mix(STEEL, T.building, 0.35));
  const x0 = ax + GREENHOUSE.x0, x1 = ax + GREENHOUSE.x1, z0 = z - d, z1 = z + d;
  box(g, x0, 0.04, z0, x1, 0.05, z1, c(mix(T.road, T.fg, 0.18)), t0);
  for (const bz of [z - 0.22, z + 0.2]) {
    box(g, x0 + 0.06, 0.04, bz - 0.05, x1 - 0.06, 0.1, bz + 0.05, c(mix(T.building, T.fg, 0.1)), t0);
    for (let i = 0; i < 6; i++) box(g, x0 + 0.1 + i * 0.09, 0.1, bz - 0.025, x0 + 0.13 + i * 0.09, 0.13, bz + 0.025, c(mix(T.ok, GRASS, 0.3), 1, 0.2), t0);
  }
  for (let i = 0; i <= 4; i++) {
    const x = x0 + ((x1 - x0) * i) / 4;
    for (const zz of [z0, z1]) box(g, x - 0.008, 0.04, zz - 0.008, x + 0.008, h, zz + 0.008, steel, t0);
  }
  for (const zz of [z0 + 0.16, z, z1 - 0.16]) for (const x of [x0, x1]) box(g, x - 0.008, 0.04, zz - 0.008, x + 0.008, h, zz + 0.008, steel, t0);
  for (const [a, b] of [[[x0, z0], [x1, z0]], [[x0, z1], [x1, z1]], [[x0, z0], [x0, z1]], [[x1, z0], [x1, z1]]]) bar(g, a[0], a[1], b[0], b[1], 0.016, h - 0.01, h + 0.01, rim, t0);
  const lx0 = ax - 0.22, lx1 = ax + 0.16, lz0 = z - 0.14, lz1 = z + 0.14;
  for (const [x, zz] of [[lx0, lz0], [lx1, lz0], [lx1, lz1], [lx0, lz1]]) box(g, x - 0.007, h, zz - 0.007, x + 0.007, h + 0.1, zz + 0.007, steel, t0);
  box(g, lx0 - 0.06, h + 0.09, z - 0.28, lx1 + 0.06, h + 0.1, z - 0.2, steel, t0);
}
// The farm greenhouse: a gabled glasshouse with a white frame, a purple ridge, crop beds and a schedule clock.
function farmHouse(ctx, ax, z, rim, t0) {
  const { T, solid: g, c } = ctx, { z: d, eaves: h, ridge } = GREENHOUSE.farm, frame = c(WHITE);
  const x0 = ax + GREENHOUSE.x0, x1 = ax + GREENHOUSE.x1, z0 = z - d, z1 = z + d;
  box(g, x0 - 0.02, 0.04, z0 - 0.02, x1 + 0.02, 0.07, z1 + 0.02, c(mix(WOOD, T.building, 0.35)), t0);
  for (const bz of [z - 0.19, z + 0.19]) {
    box(g, x0 + 0.04, 0.07, bz - 0.07, x1 - 0.04, 0.1, bz + 0.07, c(mix(WOOD, T.bg, 0.35)), t0);
    for (let i = 0; i < 6; i++) for (const dz of [-0.035, 0.035]) {
      const px = x0 + 0.08 + i * 0.1;
      box(g, px - 0.02, 0.1, bz + dz - 0.02, px + 0.02, 0.15, bz + dz + 0.02, c(mix(T.ok, GRASS, 0.35), 1, 0.2), t0);
    }
  }
  for (let i = 0; i <= 5; i++) {
    const x = x0 + ((x1 - x0) * i) / 5;
    for (const zz of [z0, z1]) box(g, x - 0.007, 0.07, zz - 0.007, x + 0.007, h, zz + 0.007, frame, t0);
    for (const s of [z0, z1]) quad(g, [x - 0.007, h, s], [x + 0.007, h, s], [x + 0.007, ridge, z], [x - 0.007, ridge, z], frame, t0, [x, 0, z]);
  }
  for (const zz of [z0, z1]) bar(g, x0, zz, x1, zz, 0.012, h - 0.008, h + 0.008, frame, t0);
  bar(g, x0, z, x1, z, 0.022, ridge - 0.004, ridge + 0.016, rim, t0);
  for (const x of [x0, x1]) box(g, x - 0.007, 0.07, z - 0.007, x + 0.007, ridge, z + 0.007, frame, t0);
  const cx = x1 + 0.004, cy = 0.33;
  box(g, cx, cy - 0.045, z - 0.045, cx + 0.004, cy + 0.045, z + 0.045, frame, t0);
  box(g, cx + 0.004, cy - 0.004, z - 0.03, cx + 0.008, cy + 0.004, z, c(T.bg), t0);
  box(g, cx + 0.004, cy, z - 0.004, cx + 0.008, cy + 0.035, z + 0.004, c(T.bg), t0);
}
// The quarantine cage for blocked outputs, fed by a diverter arm off the belt.
function quarantine({ T, solid: g, c }, x, z, t0) {
  const cage = c(T.warn, 1, 0.4);
  box(g, x - 0.07, 0.04, z - 0.07, x + 0.07, 0.06, z + 0.07, c(mix(T.road, T.fg, 0.2)), t0);
  for (const [px, pz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box(g, x + px * 0.07 - 0.008, 0.04, z + pz * 0.07 - 0.008, x + px * 0.07 + 0.008, 0.2, z + pz * 0.07 + 0.008, cage, t0);
  for (const y of [0.12, 0.2]) for (const [x0, z0, x1, z1] of [[-1, -1, 1, -1], [-1, 1, 1, 1], [-1, -1, -1, 1], [1, -1, 1, 1]]) {
    bar(g, x + x0 * 0.07, z + z0 * 0.07, x + x1 * 0.07, z + z1 * 0.07, 0.006, y - 0.008, y, cage, t0);
  }
}
// The operator's monitor faces the camera (+z) and shows a crate's X-ray: its outline and the agent's purple payload.
function monitor({ T, solid: g, c }, x, z, y, housing, t0) {
  box(g, x - 0.012, 0.04, z - 0.012, x + 0.012, y, z + 0.012, c(mix(T.fg, T.bg, 0.45)), t0);
  box(g, x - 0.09, y, z - 0.015, x + 0.09, y + 0.12, z + 0.015, c(housing), t0);
  box(g, x - 0.075, y + 0.012, z + 0.015, x + 0.075, y + 0.108, z + 0.018, c(mix(T.info, T.bg, 0.55), 1, 1), t0);
  const s = c(mix(T.info, WHITE, 0.6), 1, 1), y0 = y + 0.03, y1 = y + 0.09;
  for (const [x0, ya, x1, yb] of [[-0.04, y0, 0.04, y0 + 0.006], [-0.04, y1 - 0.006, 0.04, y1], [-0.04, y0, -0.034, y1], [0.034, y0, 0.04, y1]]) box(g, x + x0, ya, z + 0.018, x + x1, yb, z + 0.021, s, t0);
  box(g, x - 0.018, y + 0.045, z + 0.018, x + 0.012, y + 0.075, z + 0.021, c(T.agent, 1, 1), t0);
}
// A cargo gantry: an arch over the belt with an emitter head, a detector column and a control booth.
function gantry(ctx, bx, z, t0) {
  const { T, solid: g, c } = ctx, body = mix(T.building, T.fg, 0.08), x = bx - 0.08, col = c(body);
  for (const [z0, z1] of [[-0.24, -0.17], [0.17, 0.24]]) box(g, x - 0.04, 0.04, z + z0, x + 0.04, 0.5, z + z1, col, t0);
  box(g, x - 0.05, 0.46, z - 0.25, x + 0.05, 0.54, z + 0.25, c(mix(body, T.fg, 0.1)), t0);
  box(g, x - 0.035, 0.4, z - 0.05, x + 0.035, 0.46, z + 0.05, c(T.info, 1, 0.9), t0);
  for (let i = 0; i < 6; i++) box(g, x - 0.02, 0.08 + i * 0.06, z + 0.165, x + 0.02, 0.12 + i * 0.06, z + 0.17, c(T.info, 1, 0.8), t0);
  const cx = bx - 0.26, cz = z + 0.28;
  box(g, cx - 0.1, 0.04, cz - 0.08, cx + 0.08, 0.24, cz + 0.1, c(body), t0, c(T.roof));
  box(g, cx - 0.07, 0.13, cz + 0.1, cx + 0.05, 0.21, cz + 0.103, c(mix(T.info, T.bg, 0.6), 1, 0.5), t0);
  const { monitor: [mx, mz, my], cage: [qx, qz] } = XRAY.gantry;
  monitor(ctx, bx + mx, z + mz, my, mix(T.building, T.fg, 0.1), t0);
  quarantine(ctx, bx + qx, z + qz, t0);
  bar(g, bx + 0.04, z - 0.05, bx + 0.07, z - 0.22, 0.012, 0.13, 0.15, c(T.warn, 1, 0.4), t0);
}
// A produce tunnel: a barn-red housing over the belt with strip curtains, an emitter stripe and a viewing window.
function tunnel(ctx, bx, z, t0) {
  const { T, solid: g, c } = ctx, body = mix(BARN, T.building, 0.25), x0 = bx - 0.22, x1 = bx + 0.06, col = c(body), roof = c(mix(body, T.fg, 0.12));
  box(g, x0, 0.04, z - 0.16, x1, 0.3, z - 0.1, col, t0, roof);
  box(g, x0, 0.04, z + 0.1, x1, 0.1, z + 0.16, col, t0, roof);
  box(g, x0, 0.22, z + 0.1, x1, 0.3, z + 0.16, col, t0, roof);
  for (const x of [x0, bx - 0.06, x1]) box(g, x - 0.02, 0.1, z + 0.1, x + 0.02, 0.22, z + 0.16, col, t0, roof);
  box(g, x0, 0.24, z - 0.1, x1, 0.3, z + 0.1, col, t0, roof);
  for (const x of [x0, x1]) for (let i = 0; i < 5; i++) {
    const zz = z - 0.09 + i * 0.04;
    box(g, x - 0.004, 0.13, zz, x + 0.004, 0.24, zz + 0.03, c(mix(T.bg, T.road, 0.3)), t0);
  }
  for (const [y0, y1] of [[0.22, 0.3], [0.04, 0.1]]) box(g, bx - 0.08, y0, z + 0.16, bx - 0.04, y1, z + 0.165, c(T.info, 1, 1), t0);
  const { monitor: [mx, mz, my], cage: [qx, qz] } = XRAY.tunnel;
  monitor(ctx, bx + mx, z + mz, my, mix(WOOD, T.building, 0.3), t0);
  quarantine(ctx, bx + qx, z + qz, t0);
  bar(g, bx + 0.1, z - 0.05, bx + 0.12, z - 0.2, 0.012, 0.13, 0.15, c(T.warn, 1, 0.4), t0);
}
// The X-ray sweeps while the workflow runs, with the scanned crate as a bright ghost.
function xrayField({ T, alpha: a, c, time, still }, x, z, scan, running, t0) {
  const field = running ? c(T.info, 0.32, still ? FACTORY_SCAN_STILL : FACTORY_SCAN) : c(T.info, 0.066, 1);
  box(a, x + scan.x0, scan.y0, z - scan.w, x + scan.x1, scan.y1, z + scan.w, field, t0);
  if (!running) return;
  const p = still ? 0.5 : (time * 0.5) % 1, cx = x + scan.x0 + 0.03 + p * (scan.x1 - scan.x0 - 0.06);
  box(a, cx - 0.035, 0.12, z - 0.035, cx + 0.035, 0.19, z + 0.035, c(mix(T.info, WHITE, 0.6), 0.55, 1), t0);
}
// Threat detection flagged the run's safe outputs: the beam turns red, the operator's monitor shows the flagged
// payload, an alarm flashes on the machine's roof and the flagged crate sits locked in the quarantine cage. Nothing
// reaches the docks.
function threatAlarm({ T, solid: g, alpha: a, c, sprite, time, still }, x, z, scan, t0) {
  const on = still ? 1 : 0.45 + 0.55 * Math.max(0, Math.sin(time * 7)), red = c(T.fail, 1, 1);
  box(a, x + scan.x0, scan.y0, z - scan.w, x + scan.x1, scan.y1, z + scan.w, c(T.fail, 0.3 * on, 1), t0);
  const [mx, mz, my] = scan.monitor;
  box(g, x + mx - 0.075, my + 0.012, z + mz + 0.019, x + mx + 0.075, my + 0.108, z + mz + 0.022, c(mix(T.fail, T.bg, 0.5), 1, 1), t0);
  box(g, x + mx - 0.03, my + 0.035, z + mz + 0.022, x + mx + 0.03, my + 0.085, z + mz + 0.025, c(T.fail, 1, on), t0);
  const ax = x + (scan.x0 + scan.x1) / 2;
  box(g, ax - 0.03, scan.top, z - 0.03, ax + 0.03, scan.top + 0.06, z + 0.03, c(T.fail, 1, on), t0);
  box(a, ax - 0.07, scan.top, z - 0.07, ax + 0.07, scan.top + 0.1, z + 0.07, c(T.fail, 0.25 * on, 1), t0);
  const [qx, qz] = scan.cage, cx = x + qx, cz = z + qz;
  box(g, cx - 0.055, 0.06, cz - 0.055, cx + 0.055, 0.17, cz + 0.055, red, t0);
  box(g, cx - 0.056, 0.105, cz - 0.015, cx + 0.056, 0.13, cz + 0.015, c(T.warn, 1, 1), t0);
  box(a, cx - 0.085, 0.04, cz - 0.085, cx + 0.085, 0.24, cz + 0.085, c(T.fail, 0.25 * on, 1), t0);
  sprite(ATLAS_SLOTS.indexOf("agent:threat"), cx, 0.4, cz, 0.08, t0);
}

// Agentic workflow memory, addons between the greenhouse and the X-ray machine, relative to the lot's centre. cache-memory
// is a storage tank at the back whose liquid level is the stored entries, piped into the greenhouse; repo-memory is an
// archive of commit slabs on the front (+z) side, which the default view faces, one per entry beside a git-branch rail.
// Both fill with e.memory, up to MAX_MEMORY.
const MEMORY = { tank: { x: 0.15, z: -0.3, r: 0.085, y0: 0.06, y1: 0.5 }, archive: { x0: -0.14, x1: 0.03, z0: 0.32, z1: 0.41, base: 0.09, step: 0.045, rail: 0.08 } };
const hasTool = (wf, tool) => wf.tools.includes(tool);
const memoryLevel = e => Math.max(0, Math.min(MAX_MEMORY, e.memory || 0)) / MAX_MEMORY;
// The bank vault's walls (half width and depth), base and roof heights, and its deposit boxes per wall.
const BANK_VAULT = { w: 0.32, d: 0.28, y0: 0.04, y1: 0.42, boxes: 8 };
// A flat disc or annulus (r0 > 0) facing +z at depth z, centred on (x, y); center orients its normal.
function disc(g, x, y, z, r0, r1, col, born, center, n = 20) {
  const at = (r, i) => [x + Math.cos(i / n * 2 * Math.PI) * r, y + Math.sin(i / n * 2 * Math.PI) * r, z];
  for (let i = 0; i < n; i++) {
    if (r0 > 0) quad(g, at(r0, i), at(r1, i), at(r1, i + 1), at(r0, i + 1), col, born, center);
    else tri(g, [x, y, z], at(r1, i), at(r1, i + 1), col, born, center);
  }
}

function memory(ctx, e, lot, wf, wall, t0) {
  const { T, solid: g, lines, c } = ctx, x = lot.x, z = lot.z, shell = c(mix(T.roof, T.fg, 0.12)), fluid = c(mix(T.info, wall, 0.15), 1, 0.55);
  if (hasTool(wf, "cache-memory")) {
    const k = MEMORY.tank, tx = x + k.x, tz = z + k.z, fill = k.y0 + 0.02 + (k.y1 - k.y0 - 0.04) * memoryLevel(e);
    ring(g, tx, tz, 0, k.r + 0.015, k.y0, k.y0 + 0.02, c(mix(T.road, T.fg, 0.2)), t0, 16);
    if (fill > k.y0 + 0.02) ring(g, tx, tz, 0, k.r, k.y0 + 0.02, fill, fluid, t0, 16);
    ring(g, tx, tz, 0, k.r, fill, k.y1, shell, t0, 16);
    for (const y of [0.2, 0.36]) ring(g, tx, tz, k.r, k.r + 0.008, y, y + 0.015, c(T.roof), t0, 16);
    pyramid(g, tx, tz, k.r * 0.8, k.y1, k.y1 + 0.07, c(T.roof), t0);
    // A pipe feeds the greenhouse's east wall.
    box(g, x + WEST + GREENHOUSE.x1, 0.28, tz - 0.0125, tx - k.r + 0.01, 0.31, tz + 0.0125, c(mix(T.fg, T.bg, 0.35)), t0);
  }
  if (hasTool(wf, "repo-memory")) {
    const a = MEMORY.archive, n = Math.round(memoryLevel(e) * MAX_MEMORY), zc = z + (a.z0 + a.z1) / 2;
    box(g, x + a.x0 - 0.01, 0.06, z + a.z0 - 0.01, x + a.x1 + 0.06, a.base, z + a.z1 + 0.01, c(mix(T.road, T.fg, 0.2)), t0);
    for (let i = 0; i < n; i++) {
      const y = a.base + i * a.step;
      box(g, x + a.x0, y, z + a.z0, x + a.x1, y + a.step - 0.01, z + a.z1, c(mix(T.info, wall, i % 2 ? 0.55 : 0.35), 1, 0.2), t0, c(mix(T.info, wall, 0.2), 1, 0.3));
    }
    // The git-branch rail: one commit node per entry, and the empty capacity staked out above.
    const top = a.base + MAX_MEMORY * a.step, rx = x + a.rail;
    box(g, rx - 0.008, a.base, zc - 0.008, rx + 0.008, top, zc + 0.008, c(mix(T.fg, T.bg, 0.35)), t0);
    for (let i = 0; i < n; i++) {
      const y = a.base + (i + 0.5) * a.step - 0.005;
      box(g, rx - 0.02, y - 0.016, zc - 0.02, rx + 0.02, y + 0.016, zc + 0.02, c(T.info, 1, 0.6), t0);
    }
    if (n < MAX_MEMORY) edges(lines, x + a.x0, a.base + n * a.step, z + a.z0, x + a.x1, top, z + a.z1, c(mix(T.line, T.bg, 0.3)), t0);
  }
}

// A repo-memory branch's data center: a low server hall whose front (+z) face shows one rack bay per file slot, lit
// for each file the branch holds, with chillers on the roof and a branch rail on its east side.
const DATA_CENTER = { x0: -0.34, x1: 0.3, z0: -0.26, z1: 0.26, y0: 0.05, y1: 0.36, bays: 8 };
const bayOf = (i, x) => { const d = DATA_CENTER, w = (d.x1 - d.x0 - 0.06) / d.bays; return [x + d.x0 + 0.03 + i * w + 0.008, x + d.x0 + 0.03 + (i + 1) * w - 0.008]; };
// Each bay holds two files (rows): files beyond the bays stack in its upper row.
const racksOf = e => Math.min(e.files.length, MAX_MEMORY_FILES);

// Floor health: walls of a shoddy floor tint toward the failure colour, its windows go dark and below SHODDY_CRACKS
// its walls crack. A floor without a reported health keeps the plain colours.
const SHODDY_CRACKS = 50;
function cracks(lines, e, x, z, r, y0, y1, col, t0) {
  const n = e.health < 25 ? 3 : e.health < 40 ? 2 : 1;
  for (let k = 0; k < n; k++) {
    let u = x - r + 0.1 + hash(`${e.id}c${k}`) * (2 * r - 0.2), y = y1 - 0.01;
    const face = k % 2 ? z - r - 0.011 : z + r + 0.011;
    for (let i = 0; i < 3 && y > y0 + 0.02; i++) {
      const nu = u + (hash(`${e.id}${k}${i}`) - 0.5) * 0.12, ny = Math.max(y0 + 0.02, y - (y1 - y0) * 0.3);
      lines.v(u, y, face, 0, 1, 0, col, t0); lines.v(nu, ny, face, 0, 1, 0, col, t0);
      u = nu; y = ny;
    }
  }
}
// Each PR is a complete architectural construction; platforms and corner supports let different designs stack.
function floor(ctx, e, lot, t0) {
  const { T, solid: g, lines, c } = ctx, x = lot.x, z = lot.z, s = e.stack, r = 0.38;
  if (s.floor < 0) {
    const a = (s.debris ?? 0) * 1.7 + hash(e.id) * 6, cx = x + Math.cos(a) * 0.47, cz = z + Math.sin(a) * 0.47;
    for (let i = 0; i < 4; i++) {
      const u = hash(`${e.id}${i}`), v = hash(`${e.id}${i}v`), w = 0.05 + u * 0.06;
      box(g, cx - 0.08 + u * 0.12, 0, cz - 0.08 + v * 0.12, cx - 0.08 + u * 0.12 + w, 0.04 + v * 0.1, cz - 0.08 + v * 0.12 + w, c(mix(T.fail, T.bg, 0.45)), t0);
    }
    return;
  }
  const y0 = s.base, y1 = s.top;
  box(g, x - r - 0.02, y0, z - r - 0.02, x + r + 0.02, y0 + 0.025, z + r + 0.02, c(mix(T.roof, T.bg, 0.15)), t0);
  architecture(ctx, e, lot, y0 + 0.03, y1 - 0.04, t0);
  if (s.feature && !s.last) {
    for (const dx of [-r, r]) for (const dz of [-r, r]) {
      box(g, x + dx - 0.012, y0 + 0.025, z + dz - 0.012, x + dx + 0.012, y1 - 0.025, z + dz + 0.012, c(T.roof), t0);
    }
    box(g, x - 0.4, y1 - 0.025, z - 0.4, x + 0.4, y1, z + 0.4, c(T.roof), t0);
  }
  if (e.health != null && e.health < SHODDY_CRACKS) cracks(lines, e, x, z, r, y0, y1, c(mix(T.fail, T.bg, 0.2)), t0);
  if (s.blocked || s.conflict) box(g, x - r - 0.012, y0 + 0.03, z - r - 0.012, x + r + 0.012, y0 + 0.07, z + r + 0.012, c(s.conflict ? T.fail : T.warn, 1, 0.6), t0);
  if (s.conflict) {
    const col = c(T.fail, 1, 0.8);
    for (const face of [-1, 1]) {
      lines.v(x - r, y0 + 0.12, z + face * 0.415, 0, 0, face, col, t0); lines.v(x + r, y1 - 0.07, z + face * 0.415, 0, 0, face, col, t0);
      lines.v(x + r, y0 + 0.12, z + face * 0.415, 0, 0, face, col, t0); lines.v(x - r, y1 - 0.07, z + face * 0.415, 0, 0, face, col, t0);
    }
  }
}

// Geometry born before the viewer started (or under reduced motion) skips the grow-in animation.
// A security plot: ground tinted by its state's hue and a shield Octicon outlined on it. line() draws in screen terms
// (u right, v down) for the default view, where right is (+x, -z).
function shieldPlot({ T, solid: g, c }, lot, mark, open, t0) {
  const x = lot.x, z = lot.z;
  box(g, x - 0.42, 0, z - 0.42, x + 0.42, 0.02, z + 0.42, c(open ? mix(T.road, mark, 0.18) : mix(T.park, mark, 0.12)), t0);
  const at = (u, v) => [x + (u + v) * Math.SQRT1_2, z + (v - u) * Math.SQRT1_2];
  const line = (p, q, w = 0.05, col = c(mark, 1, open ? 0.5 : 0.2)) => bar(g, ...at(...p), ...at(...q), w, 0.02, 0.05, col, t0);
  const shield = [[-0.25, -0.24], [0, -0.3], [0.25, -0.24], [0.25, 0.02], [0, 0.3], [-0.25, 0.02], [-0.25, -0.24]];
  for (let i = 1; i < shield.length; i++) line(shield[i - 1], shield[i]);
  return { line, at };
}
function exclaim({ solid: g, c }, lot, line, mark, t0) {
  line([0, -0.16], [0, 0.04], 0.065);
  const x = lot.x, z = lot.z, u = 0, v = 0.13;
  ring(g, x + (u + v) * Math.SQRT1_2, z + (v - u) * Math.SQRT1_2, 0, 0.045, 0.02, 0.05, c(mark, 1, 0.5), t0);
}
// Hazard barriers on each side, alternating the hue with a neutral block on two posts, and warning beacons in the hue
// (taller when severe).
function hazardFence({ T, solid: g, c }, lot, hue, severe, t0) {
  const x = lot.x, z = lot.z, post = c(mix(T.fg, T.bg, 0.3)), stripes = [c(hue, 1, 0.35), c(mix(T.fg, T.bg, 0.15), 1, 0.1)];
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const px = x + sx * 0.39, pz = z + sz * 0.39;
    box(g, px - 0.016, 0.02, pz - 0.016, px + 0.016, 0.17, pz + 0.016, post, t0);
  }
  for (const [ax, az, bx, bz] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) {
    for (let i = 0; i < 5; i++) {
      const u0 = 0.39 * (-1 + (2 * i + 0.1) / 5), u1 = 0.39 * (-1 + (2 * i + 1.9) / 5);
      const x0 = x + (ax === bx ? ax * 0.39 : u0), z0 = z + (az === bz ? az * 0.39 : u0);
      const x1 = x + (ax === bx ? ax * 0.39 : u1), z1 = z + (az === bz ? az * 0.39 : u1);
      box(g, Math.min(x0, x1) - 0.012, 0.11, Math.min(z0, z1) - 0.012, Math.max(x0, x1) + 0.012, 0.15, Math.max(z0, z1) + 0.012, stripes[i % 2], t0);
    }
  }
  const beacon = c(hue, 1, 0.9);
  for (const [sx, sz] of [[-1, -1], [1, 1]]) {
    const px = x + sx * 0.39, pz = z + sz * 0.39, top = severe ? 0.3 : 0.22;
    box(g, px - 0.012, 0.17, pz - 0.012, px + 0.012, top, pz + 0.012, post, t0);
    box(g, px - 0.035, top, pz - 0.035, px + 0.035, top + 0.06, pz + 0.035, beacon, t0);
  }
}
const ALWAYS = -1000;

export function drawBuildingShadow(alpha, x, z, rx, rz, height, color) {
  const sx = height * 0.32, sz = height * 0.2, y = 0.008;
  const x0 = x - rx, x1 = x + rx, z0 = z - rz, z1 = z + rz;
  const outline = [[x0, y, z0], [x1, y, z0], [x1 + sx, y, z0 + sz], [x1 + sx, y, z1 + sz], [x0 + sx, y, z1 + sz], [x0, y, z1]];
  for (let i = 1; i < 5; i++) tri(alpha, outline[0], outline[i], outline[i + 1], color, ALWAYS);
}

// The audit archive's shield, half its width and height from the center, clockwise from the top.
const SHIELD = [[0, 1], [1, 0.74], [1, 0.15], [0.84, -0.32], [0.5, -0.7], [0, -1], [-0.5, -0.7], [-0.84, -0.32], [-1, 0.15], [-1, 0.74]];
// "SOC 2" in raised pixels: each row lists its runs as [start, end) columns, from the top.
const SOC2_ROWS = [
  [[0, 3], [4, 7], [8, 11], [13, 16]], [[0, 1], [4, 5], [6, 7], [8, 9], [15, 16]], [[0, 3], [4, 5], [6, 7], [8, 9], [13, 16]],
  [[2, 3], [4, 5], [6, 7], [8, 9], [13, 14]], [[0, 3], [4, 7], [8, 11], [13, 16]],
];
const SHIELD_GLYPHS = {
  review: [[[0, 0.52], [0, -0.12]], [[0, -0.36], [0, -0.56]]],
  unknown: [[[-0.605, 0.06], [-0.355, 0.06]], [[-0.125, 0.06], [0.125, 0.06]], [[0.355, 0.06], [0.605, 0.06]]],
  // The lines of a filed report, not a check mark: nothing is certified.
  clear: [[[-0.5, 0.42], [0.5, 0.42]], [[-0.5, 0.1], [0.5, 0.1]], [[-0.5, -0.22], [0.1, -0.22]]],
};

// (ctx, entity, lot, bornAt): ctx is { T: theme, solid, lines, c: colour(rgb, alpha, glow), stateColor }.
const STRUCTURES = {
  observatory({ T, solid, c }, _e, { x, z }, t0) {
    const g = placed(solid, x, z), frame = c(mix(T.roof, STEEL, 0.28)), trim = c(T.info, 1, 0.5);
    const panels = [c(WHITE), c(mix(WHITE, STEEL, 0.6))];
    box(g, -0.45, 0, -0.41, 0.45, 0.06, 0.41, frame, t0);
    box(g, -0.38, 0.06, -0.34, 0.38, 0.3, 0.34, c(T.building), t0);
    box(g, -0.41, 0.3, -0.37, 0.41, 0.35, 0.37, frame, t0);
    for (const u of [-0.27, -0.1, 0.07]) box(g, u - 0.06, 0.16, 0.34, u + 0.06, 0.25, 0.35, trim, t0);
    box(g, 0.2, 0.06, 0.34, 0.32, 0.26, 0.35, frame, t0);
    ring(g, 0, 0, 0, 0.24, 0.35, 0.41, trim, t0, 12);
    const antenna = placed(g, 0, 0, -Math.PI / 3);
    const mount = [0.14, 0.75, 0], hub = [0.06, 0.81, 0], receiver = [-0.34, 1.11, 0];
    for (const dx of [-0.17, 0.17]) for (const dz of [-0.13, 0.13])
      beam(antenna, [dx, 0.41, dz], mount, 0.085, frame, t0);
    beam(antenna, mount, hub, 0.15, frame, t0);
    // A paraboloid tilted toward the sky, with its feed suspended above the reflector.
    function dish(i, r) {
      const a = i * Math.PI / 8, u = r * Math.cos(a), depth = 0.5 * r * r;
      return [hub[0] + 0.6 * u - 0.8 * depth, hub[1] + 0.8 * u + 0.6 * depth, r * Math.sin(a)];
    }
    for (let i = 0; i < 16; i++) {
      const a = dish(i, 0.24), b = dish(i + 1, 0.24), p = dish(i, 0.48), q = dish(i + 1, 0.48);
      tri(antenna, hub, a, b, panels[i % 2], t0);
      quad(antenna, a, p, q, b, panels[i % 2], t0);
      beam(antenna, p, q, 0.026, trim, t0);
      if (i % 4 === 0) beam(antenna, p, receiver, 0.022, frame, t0);
    }
    beam(antenna, [-0.29, 1.0725, 0], [-0.39, 1.1475, 0], 0.1, trim, t0);
  },
  // An archive of evidence drawers under a turret of four shields. The glyph and the drawers tell the states apart
  // without colour: one drawer pulled open for review, empty bays where evidence is missing, all closed when clear.
  soc2({ T, solid, c, stateColor }, e, { x, z }, t0) {
    const g = placed(solid, x, z), tone = stateColor(e);
    const stone = c(mix(T.building, WHITE, 0.62)), trim = c(T.roof), front = c(mix(T.building, WHITE, 0.3));
    const recess = c(mix(T.building, T.light ? T.fg : T.bg, 0.8)), mark = c(tone, 1, 0.8), paper = c(WHITE, 1, 0.4), letters = c(WHITE, 1, 0.8);
    box(g, -0.45, 0, -0.45, 0.45, 0.05, 0.45, trim, t0);
    box(g, -0.36, 0.05, -0.36, 0.36, 0.38, 0.36, stone, t0);
    box(g, -0.41, 0.38, -0.41, 0.41, 0.52, 0.41, trim, t0);
    for (let side = 0; side < 4; side++) {
      const wall = placed(g, 0, 0, -side * Math.PI / 2), pixel = 0.021;
      SOC2_ROWS.forEach((runs, row) => {
        const top = 0.45 + (2.5 - row) * pixel;
        for (const [from, to] of runs) box(wall, (from - 8) * pixel, top - pixel, 0.41, (to - 8) * pixel, top, 0.418, letters, t0);
      });
      for (const col of [-1, 0, 1]) for (const row of [0, 1]) {
        if (!side && !col) continue;
        const u = col * 0.225, y = 0.08 + row * 0.15;
        if (e.state === "unknown" && (col < 0 ? row : col > 0 && !row)) {
          box(wall, u - 0.095, y, 0.36, u + 0.095, y + 0.125, 0.363, recess, t0);
          continue;
        }
        const open = e.state === "review" && col > 0 && row, reach = open ? 0.49 : 0.38;
        box(wall, u - 0.095, y, 0.36, u + 0.095, y + (open ? 0.1 : 0.125), reach, front, t0);
        box(wall, u - 0.04, y + 0.045, reach, u + 0.04, y + 0.07, reach + 0.008, open ? mark : trim, t0);
        if (open) {
          box(wall, u - 0.075, y + 0.1, 0.4, u + 0.075, y + 0.14, 0.415, paper, t0);
          box(wall, u - 0.075, y + 0.1, 0.44, u + 0.075, y + 0.155, 0.46, mark, t0);
        }
      }
    }
    box(g, -0.1, 0.05, 0.36, 0.1, 0.33, 0.385, trim, t0);
    box(g, -0.065, 0.05, 0.385, 0.065, 0.28, 0.39, recess, t0);
    // A quarter turn off the walls, so one shield squarely faces the default view and each step of 90 degrees.
    const base = 0.52, middle = 0.81, turret = placed(g, 0, 0, Math.PI / 4);
    box(turret, -0.24, base, -0.24, 0.24, base + 0.03, 0.24, trim, t0);
    box(turret, -0.19, base, -0.19, 0.19, 1.04, 0.19, stone, t0);
    box(turret, -0.17, 1.04, -0.17, 0.17, 1.07, 0.17, trim, t0);
    pyramid(turret, 0, 0, 0.17, 1.07, 1.19, trim, t0);
    for (let side = 0; side < 4; side++) {
      const face = placed(g, 0, 0, -Math.PI / 4 - side * Math.PI / 2);
      const plate = (scale, v0, v1, color) => {
        const at = (p, v) => [p[0] * 0.215 * scale, middle + p[1] * 0.25 * scale, v], center = [0, middle, v0];
        SHIELD.forEach((p, i) => {
          const q = SHIELD[(i + 1) % SHIELD.length];
          tri(face, [0, middle, v1], at(p, v1), at(q, v1), color, t0, center);
          quad(face, at(p, v0), at(q, v0), at(q, v1), at(p, v1), color, t0, center);
        });
      };
      plate(1, 0.19, 0.215, paper);
      plate(0.86, 0.215, 0.225, mark);
      for (const [p, q] of SHIELD_GLYPHS[e.state]) {
        const at = point => [point[0] * 0.2, middle + point[1] * 0.25, 0.225];
        beam(face, at(p), at(q), 0.05, c(T.bg, 1, 1), t0);
      }
    }
  },
  planetarium({ T, solid: g, c }, _e, { x, z }, t0) {
    const trim = c(T.accent, 1, 0.4), stone = c(mix(T.building, T.fg, 0.32));
    ring(g, x, z, 0, 0.45, 0, 0.06, c(T.roof), t0);
    ring(g, x, z, 0, 0.39, 0.06, 0.31, stone, t0);
    ring(g, x, z, 0, 0.42, 0.31, 0.35, trim, t0);
    dome(g, x, z, 0.39, 0.35, 0.74, c(mix(T.roof, T.agent, 0.55)), t0);
    box(g, x - 0.13, 0.05, z + 0.33, x + 0.13, 0.26, z + 0.46, c(T.roof), t0, stone);
    box(g, x - 0.07, 0.06, z + 0.46, x + 0.07, 0.21, z + 0.47, trim, t0);
    const star = c(T.fg, 1, 1);
    for (let i = 0; i < 18; i++) {
      const y = 0.07 + (i % 5) * 0.074, r = Math.sqrt(0.39 ** 2 - y ** 2);
      sphere(g, x + Math.cos(i * 2.4) * r, 0.35 + y, z + Math.sin(i * 2.4) * r, 0.019, star, t0);
    }
  },
  hall({ T, solid: g, c }, _e, lot, t0) {
    const { x, z, hall = HALLS.capital } = lot;
    const stone = c(mix(T.building, T.light ? T.bg : T.fg, 0.78)), trim = c(T.roof);
    const recess = c(mix(T.building, T.light ? T.fg : T.bg, 0.72)), copper = c(mix(T.accent, T.roof, 0.28));
    const windows = c(recess, 1, -0.8);
    const { width, depth, height, eaves, tower } = hall, scale = tower / HALLS.capital.tower;
    const tier = (r, bottom, top, color, d = r) => box(g, x - r, bottom, z - d, x + r, top, z + d, color, t0);
    tier(width * 0.455, 0.01, 0.08 * scale, trim, depth * 0.455);
    tier(width * 0.41, 0.08 * scale, 0.16 * scale, stone, depth * 0.41);
    if (depth === 2) {
      tier(0.55, 0.16, 0.78, windows);
      tier(0.76, 0.78, eaves, stone);
      pyramid(g, x, z, 0.82, eaves, 1.22, copper, t0);
    } else {
      const r = width * 0.41;
      tier(r - 0.06, 0.16 * scale, eaves, stone, 0.32);
      tier(r, eaves - 0.04, eaves, trim, 0.4);
      gable(g, x - r, z - 0.4, x + r, z + 0.4, eaves, eaves + 0.4 * scale, copper, t0);
    }
    // Keep the clock square even on the long, shallow City Hall.
    const clock = height - 0.53 * scale, cap = height - 0.31 * scale;
    tier(0.25 * scale, height - 0.75 * scale, cap, trim);
    pyramid(g, x, z, tower, cap, height, copper, t0);
    for (const [dx, dz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
      const at = (u, y, depth) => [x + u * dz + depth * dx, y, z - u * dx + depth * dz];
      const panel = (r, bottom, top, depth, color, u = 0) => quad(g, at(u - r, bottom, depth), at(u + r, bottom, depth),
        at(u + r, top, depth), at(u - r, top, depth), color, t0);
      if (depth === 2) {
        for (const offset of [-0.67, -0.34, 0.34]) beam(g, at(offset, 0.16, 0.67), at(offset, 0.78, 0.67), 0.11, stone, t0);
        panel(0.22, 0.16, 0.64, 0.56, stone);
        panel(0.16, 0.16, 0.58, 0.57, copper);
      } else if (dz) {
        panel(0.13, 0.16 * scale, eaves - 0.08, 0.33, trim);
        panel(0.09, 0.16 * scale, eaves - 0.12, 0.34, copper);
        for (const side of [-1, 1]) for (const u of width === 1 ? [0.24] : [0.24, 0.44, 0.64]) {
          panel(0.055, 0.2, eaves - 0.12, 0.33, windows, side * u);
        }
      } else panel(0.14, 0.2, eaves - 0.12, width * 0.41 - 0.05, windows);
      panel(0.15 * scale, clock - 0.15 * scale, clock + 0.15 * scale, 0.26 * scale, stone);
      const hand = (u, v) => at(u * scale, clock + v * scale, 0.27 * scale);
      beam(g, hand(0, 0.11), hand(0, 0), 0.03 * scale, recess, t0);
      beam(g, hand(0, 0), hand(0.09, 0), 0.03 * scale, recess, t0);
    }
  },
  // An issue is a zoned plot: planned work, nothing built yet. Seen from above, the plot is its Octicon laid out on the
  // ground (a ring around a dot, a check mark or a slash for not planned). Survey stakes mark an open
  // plot's corners; once assigned, cones and a site trailer show someone is on it.
  issue(ctx, e, lot, t0) {
    const { T, solid: g, c } = ctx, x = lot.x, z = lot.z, open = e.state === "open";
    const notPlanned = e.closeReason === "not planned", mark = open ? T.open : notPlanned ? T.idle : T.done;
    box(g, x - 0.42, 0, z - 0.42, x + 0.42, 0.02, z + 0.42, c(open ? mix(T.road, T.fg, 0.05) : mix(T.park, mark, 0.12)), t0);
    ring(g, x, z, 0.27, 0.35, 0.02, 0.05, c(mark, 1, open ? 0.45 : 0.2), t0);
    if (open) ring(g, x, z, 0, 0.08, 0.02, 0.05, c(mark, 1, 0.45), t0);
    else if (notPlanned) bar(g, x, z + 0.28, x, z - 0.28, 0.065, 0.02, 0.05, c(mark, 1, 0.2), t0);
    else {
      // The check mark, drawn in screen terms (u right, v down) for the default view, where right is (+x, -z).
      const at = (u, v) => [x + (u + v) * Math.SQRT1_2, z + (v - u) * Math.SQRT1_2];
      for (const [p, q] of [[[-0.15, -0.01], [-0.05, 0.09]], [[-0.07, 0.09], [0.16, -0.12]]]) bar(g, ...at(...p), ...at(...q), 0.065, 0.02, 0.05, c(mark, 1, 0.2), t0);
    }
    if (!open) return;
    const stake = c(mix(T.fg, T.bg, 0.25)), flag = c(mark, 1, 0.6);
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const px = x + sx * 0.38, pz = z + sz * 0.38;
      box(g, px - 0.012, 0.02, pz - 0.012, px + 0.012, 0.2, pz + 0.012, stake, t0);
      box(g, px - 0.012, 0.15, pz - 0.006, px + 0.07 * -sx, 0.2, pz + 0.006, flag, t0);
    }
    if (!e.assignee) return;
    const cone = c(T.warn, 1, 0.3);
    for (const [cx, cz] of [[0.36, 0], [0, 0.36], [-0.36, 0]]) pyramid(g, x + cx, z + cz, 0.03, 0.02, 0.11, cone, t0);
    box(g, x + 0.12, 0.02, z - 0.4, x + 0.36, 0.14, z - 0.28, c(mix(T.building, T.fg, 0.15)), t0, c(T.roof));
  },
  // A code scanning alert is a hazard plot in the Issues district: its shield Octicon laid out on the ground. An open
  // alert is fenced off with orange hazard barriers and warning beacons (taller for high and critical severities); a
  // fixed one shows a green check in its shield, a dismissed one a grey cross, both with the fence gone.
  scan(ctx, e, lot, t0) {
    const { T } = ctx, open = e.state === "open";
    const mark = open ? T.warn : e.state === "fixed" ? T.done : T.idle;
    const { line } = shieldPlot(ctx, lot, mark, open, t0);
    if (open) exclaim(ctx, lot, line, mark, t0);
    else if (e.state === "fixed") { line([-0.1, -0.01], [-0.03, 0.07], 0.06); line([-0.05, 0.07], [0.12, -0.1], 0.06); }
    else { line([-0.09, -0.1], [0.09, 0.08], 0.06); line([0.09, -0.1], [-0.09, 0.08], 0.06); }
    if (open) hazardFence(ctx, lot, T.warn, ["critical", "high", "error"].includes(e.severity), t0);
  },
  // A repository security advisory is a red quarantine plot beside the code scanning hazards. A reported (triage)
  // advisory shows an exclamation, an accepted draft a padlock (it is private while the fix is prepared), both fenced
  // with red barriers and beacons (taller for high and critical severities). Publishing lifts the fence and raises a
  // banner; a CVE adds a plaque by the shield. Closed advisories show a grey cross, withdrawn ones a grey dash.
  advisory(ctx, e, lot, t0) {
    const { T, solid: g, c } = ctx, open = e.state === "triage" || e.state === "draft";
    const mark = open ? T.fail : e.state === "published" ? T.done : T.idle;
    const { line, at } = shieldPlot(ctx, lot, mark, open, t0);
    if (e.state === "triage") exclaim(ctx, lot, line, mark, t0);
    else if (e.state === "draft") {
      for (const [p, q] of [[[-0.1, -0.03], [0.1, -0.03]], [[0.1, -0.03], [0.1, 0.13]], [[0.1, 0.13], [-0.1, 0.13]], [[-0.1, 0.13], [-0.1, -0.03]],
        [[-0.06, -0.03], [-0.06, -0.12]], [[-0.06, -0.12], [0.06, -0.12]], [[0.06, -0.12], [0.06, -0.03]]]) line(p, q, 0.045);
    } else if (e.state === "published") {
      line([-0.1, -0.01], [-0.03, 0.07], 0.06); line([-0.05, 0.07], [0.12, -0.1], 0.06);
      const [px, pz] = at(0.33, -0.3), pole = c(mix(T.fg, T.bg, 0.3));
      box(g, px - 0.014, 0.02, pz - 0.014, px + 0.014, 0.42, pz + 0.014, pole, t0);
      box(g, px - 0.012, 0.3, pz - 0.012, px + 0.13, 0.4, pz + 0.012, c(T.done, 1, 0.5), t0);
    } else if (e.state === "closed") { line([-0.09, -0.1], [0.09, 0.08], 0.06); line([0.09, -0.1], [-0.09, 0.08], 0.06); }
    else line([-0.1, 0], [0.1, 0], 0.06);
    if (e.cve) {
      const [px, pz] = at(-0.33, 0.3), plaque = e.cveState === "published" ? T.done : T.fail;
      box(g, px - 0.06, 0.02, pz - 0.03, px + 0.06, 0.12, pz + 0.03, c(mix(T.building, T.fg, 0.15)), t0, c(plaque, 1, 0.4));
    }
    if (open) hazardFence(ctx, lot, T.fail, e.severity === "critical" || e.severity === "high", t0);
  },
  // A feature is a building: a lobby on its lot, its pull requests stacked on it as floors, a roof on top.
  feature(ctx, e, lot, t0) {
    const { T, solid: g, lines, c, stateColor } = ctx, x = lot.x, z = lot.z, top = e.stack.top;
    box(g, x - 0.44, 0, z - 0.44, x + 0.44, 0.04, z + 0.44, c(mix(T.road, T.fg, 0.06)), t0);
    box(g, x - 0.41, 0.04, z - 0.41, x + 0.41, LOBBY, z + 0.41, c(mix(T.building, T.fg, 0.12)), t0);
    if (!e.stack.floors.length) {
      // Planned: staked out, no floor built yet.
      edges(lines, x - 0.38, LOBBY, z - 0.38, x + 0.38, 0.3, z + 0.38, c(mix(T.line, T.bg, 0.2)), t0);
      return;
    }
    box(g, x - 0.4, top, z - 0.4, x + 0.4, top + 0.04, z + 0.4, c(stateColor(e), 1, e.state === "shipped" ? 0.4 : 0.1), t0);
  },
  pull(ctx, e, lot, t0) {
    floor(ctx, e, lot, t0);
  },
  release({ T, solid: g, c, stateColor }, e, { x, z }, t0) {
    const paint = c(stateColor(e), 1, 0.3), steel = c(mix(T.roof, T.fg, 0.35)), dark = c(T.road);
    box(g, x - 0.69, 0, z - 0.54, x + 0.69, 0.07, z + 0.49, dark, t0, steel);
    // A boat shed with a roll-up door facing the street, and a hoist facing the river.
    box(g, x - 0.61, 0.07, z - 0.34, x + 0.05, 0.55, z + 0.35, c(T.building), t0);
    gable(g, x - 0.65, z - 0.39, x + 0.09, z + 0.4, 0.55, 0.75, paint, t0);
    box(g, x - 0.5, 0.07, z + 0.35, x - 0.06, 0.45, z + 0.36, dark, t0);
    for (let i = 1; i <= 3; i++) {
      const y = 0.07 + i * 0.095;
      box(g, x - 0.48, y, z + 0.36, x - 0.08, y + 0.025, z + 0.37, steel, t0);
    }
    box(g, x + 0.2, 0.07, z - 0.31, x + 0.34, 0.95, z - 0.17, paint, t0);
    box(g, x + 0.18, 0.94, z - 0.77, x + 0.36, 1.05, z + 0.02, paint, t0);
    beam(g, [x + 0.27, 0.6, z - 0.25], [x + 0.27, 0.96, z - 0.59], 0.06, steel, t0);
    box(g, x + 0.255, 0.58, z - 0.72, x + 0.285, 0.94, z - 0.69, dark, t0);
    box(g, x + 0.21, 0.51, z - 0.76, x + 0.33, 0.6, z - 0.65, paint, t0);
    for (let i = 0; i < Math.min(e.assets, 4); i++) {
      const left = x + 0.12 + (i % 2) * 0.26, y = 0.07 + Math.floor(i / 2) * 0.2;
      box(g, left, y, z, left + 0.23, y + 0.19, z + 0.35, paint, t0);
    }
  },
  run(ctx, e, lot, t0) {
    const { T, solid: g, c, stateColor } = ctx, x = lot.x, z = lot.z;
    const wall = e.state === "cancelled" ? mix(T.building, T.bg, 0.35) : T.building;
    box(g, x - 0.4, 0, z - 0.34, x + 0.24, 0.32, z + 0.34, c(wall), t0, c(T.roof));
    for (let i = 0; i < 3; i++) {
      const z0 = z - 0.34 + i * 0.227;
      gable(g, x - 0.4, z0, x + 0.24, z0 + 0.227, 0.32, 0.46, c(mix(T.roof, T.fg, 0.08)), t0);
    }
    box(g, x + 0.24, 0, z - 0.3, x + 0.4, 0.24, z - 0.05, c(mix(wall, T.bg, 0.15)), t0);
    box(g, x + 0.26, 0, z + 0.08, x + 0.38, 1.0, z + 0.2, c(mix(T.roof, T.bg, 0.2)), t0);
    box(g, x + 0.25, 0.9, z + 0.07, x + 0.39, 0.94, z + 0.21, c(stateColor(e), 1, 0.6), t0);
    const door = e.state === "running" ? c(T.run, 1, 1) : c(mix(wall, T.bg, 0.5));
    box(g, x - 0.2, 0, z + 0.34, x + 0.04, 0.2, z + 0.35, door, t0);
  },
  // An agentic workflow is a 2 x 1 building that reads left to right: the trigger intake on the greenhouse's west
  // wall (WHEN), the agent sandboxed in the greenhouse with one unit per tool (DO), and the X-ray machine that
  // inspects every safe output before it reaches its dock on the east side (THEN). A lab keeps a 1 x 1 glass tower.
  agent(ctx, e, lot, t0) {
    const { T, solid: g, c } = ctx, x = lot.x, z = lot.z, wf = e.workflow || DEFAULT_WORKFLOW;
    if (e.lab) {
      // Glass laboratory with stacked observation decks and a rooftop beacon.
      for (const y of [0, 0.26, 0.52]) {
        box(g, x - 0.38, y, z - 0.34, x + 0.38, y + 0.06, z + 0.34, c(T.roof), t0);
        box(g, x - 0.32, y + 0.06, z - 0.28, x + 0.32, y + 0.26, z + 0.28, c(mix(T.info, T.building, 0.55), 1, 0.35), t0);
      }
      box(g, x - 0.37, 0.78, z - 0.33, x + 0.37, 0.84, z + 0.33, c(T.agent), t0);
      pyramid(g, x, z, 0.22, 0.84, 1.04, c(T.roof), t0);
      return;
    }
    const ax = x + WEST, bx = x + EAST, wall = e.state === "idle" ? mix(T.building, T.bg, 0.2) : T.building, tone = TRIGGERS[wf.on][2];
    const rim = c(T.agent, 1, e.state === "running" ? 0.9 : 0.35);
    box(g, ax - 0.46, 0, z - 0.44, bx + 0.46, 0.04, z + 0.44, c(e.farm ? mix(GRASS, T.road, 0.3) : mix(T.road, T.fg, 0.08)), t0);
    (e.farm ? farmHouse : labHouse)(ctx, ax, z, rim, t0);
    toolUnits(ctx, toolSpots(e, x, z, wf.tools.length), t0);
    // The trigger intake on the west wall, in the trigger's tone.
    box(g, ax - 0.44, 0.04, z - 0.09, ax + GREENHOUSE.x0, 0.18, z + 0.09, c(mix(T[tone], wall, 0.35)), t0, c(T.roof));
    box(g, ax - 0.445, 0.1, z - 0.05, ax - 0.44, 0.15, z + 0.05, c(T[tone], 1, 0.6), t0);
    // The belt leaves the sandbox through a sealed purple hatch, crosses the scanner and feeds every dock.
    const belt = c(mix(T.bg, T.road, 0.4)), leg = c(mix(T.fg, T.bg, 0.45));
    box(g, ax + 0.3, 0.09, z - 0.06, bx + 0.24, 0.12, z + 0.06, belt, t0);
    for (let px = ax + 0.34; px < bx + 0.24; px += 0.14) box(g, px - 0.01, 0.04, z - 0.055, px + 0.01, 0.09, z + 0.055, leg, t0);
    box(g, bx + 0.18, 0.09, z - 0.38, bx + 0.28, 0.12, z + 0.38, belt, t0);
    box(g, ax + 0.28, 0.08, z - 0.08, ax + 0.33, 0.16, z + 0.08, rim, t0);
    (e.farm ? tunnel : gantry)(ctx, bx, z, t0);
    wf.outputs.forEach((out, i) => {
      const [sz0, sz1] = dockSpan(i, wf.outputs.length, z), zm = (sz0 + sz1) / 2;
      box(g, bx + 0.3, 0.04, sz0, bx + 0.44, 0.1, sz1, c(mix(T.road, T.fg, 0.2)), t0);
      box(g, bx + 0.33, 0.1, zm - 0.04, bx + 0.41, 0.18, zm + 0.04, c(mix(T[OUTPUTS[out][2]], wall, 0.25), 1, 0.3), t0);
    });
    // The status mast between the tiles carries the state light and the dispatch role.
    const mx = x + MAST.x, mz = z + MAST.z, top = MAST.top;
    box(g, mx - 0.012, 0.04, mz - 0.012, mx + 0.012, top, mz + 0.012, c(mix(T.fg, T.bg, 0.3)), t0);
    if (e.dispatchRole === "orchestrator") {
      // A branching signal bar, with one beacon at each end.
      box(g, mx - 0.14, top - 0.03, mz - 0.015, mx + 0.14, top, mz + 0.015, c(T.fg), t0);
      for (const dx of [-0.14, 0.14]) box(g, mx + dx - 0.035, top, mz - 0.035, mx + dx + 0.035, top + 0.07, mz + 0.035, c(T.agent, 1, 0.6), t0);
    } else if (e.dispatchRole === "worker") {
      // A receiving hopper with a wide rim and a narrow feed.
      box(g, mx - 0.04, top - 0.1, mz - 0.04, mx + 0.04, top - 0.02, mz + 0.04, c(T.roof), t0);
      box(g, mx - 0.09, top - 0.02, mz - 0.09, mx + 0.09, top + 0.04, mz + 0.09, c(T.info), t0, c(T.bg));
    }
    memory(ctx, e, lot, wf, wall, t0);
  },
  memory(ctx, e, lot, t0) {
    const { T, solid: g, lines, c } = ctx, x = lot.x, z = lot.z, d = DATA_CENTER, n = racksOf(e);
    const wall = e.state === "empty" ? mix(T.building, T.bg, 0.2) : T.building, frame = c(mix(T.roof, T.fg, 0.12));
    box(g, x - 0.42, 0, z - 0.42, x + 0.42, d.y0, z + 0.42, c(mix(T.road, T.fg, 0.08)), t0);
    box(g, x + d.x0, d.y0, z + d.z0, x + d.x1, d.y1, z + d.z1, c(wall), t0, c(T.roof));
    box(g, x + d.x0 - 0.001, d.y1 - 0.05, z + d.z0 - 0.001, x + d.x1 + 0.001, d.y1 - 0.03, z + d.z1 + 0.001, c(T.info, 1, e.state === "empty" ? 0.1 : 0.35), t0);
    // Rack bays on the front face: two rows, lower then upper; a bay lights per file.
    for (let i = 0; i < d.bays; i++) {
      const [u0, u1] = bayOf(i, x);
      for (let row = 0; row < 2; row++) {
        const full = row * d.bays + i < n, y0 = d.y0 + 0.03 + row * 0.12;
        box(g, u0, y0, z + d.z1, u1, y0 + 0.1, z + d.z1 + 0.012, full ? c(mix(T.info, wall, 0.35), 1, 0.25) : c(mix(wall, T.bg, 0.45)), t0);
      }
    }
    // Rooftop chillers.
    for (const cx of [-0.2, 0.0]) {
      box(g, x + cx - 0.08, d.y1, z - 0.14, x + cx + 0.08, d.y1 + 0.07, z + 0.02, frame, t0, c(T.roof));
      ring(g, x + cx, z - 0.06, 0.035, 0.055, d.y1 + 0.07, d.y1 + 0.075, c(mix(T.fg, T.bg, 0.4)), t0, 12);
    }
    // The branch rail: a mast on the east side with a commit node per stored file, up to the bays.
    const rx = x + d.x1 + 0.06, rz = z + 0.12, top = d.y0 + 0.62;
    box(g, rx - 0.01, d.y0, rz - 0.01, rx + 0.01, top, rz + 0.01, c(mix(T.fg, T.bg, 0.35)), t0);
    for (let i = 0; i < Math.min(n, d.bays); i++) {
      const y = d.y0 + 0.06 + i * 0.07;
      box(g, rx - 0.022, y - 0.018, rz - 0.022, rx + 0.022, y + 0.018, rz + 0.022, c(T.info, 1, 0.6), t0);
    }
    edges(lines, x + d.x0, d.y0, z + d.z0, x + d.x1, d.y1, z + d.z1, c(mix(T.line, T.bg, 0.3)), t0);
  },
  // The Actions secrets and variables bank: a low concrete bunker with a round vault door. A deposit box lights per
  // secret on the east wall and a ledger lamp per variable on the west wall; values never leave the vault.
  bank({ T, solid: g, lines, c }, e, { x, z }, t0) {
    const b = BANK_VAULT, concrete = mix(T.building, T.road, 0.45), steel = mix(T.fg, T.bg, 0.5), dark = c(mix(T.bg, T.fg, 0.12));
    box(g, x - 0.44, 0, z - 0.4, x + 0.44, b.y0, z + 0.4, c(mix(T.road, T.fg, 0.08)), t0);
    // A sloped earth berm against the back wall, then the walls and a thick roof slab.
    const back = z - b.d;
    quad(g, [x - b.w, b.y1 - 0.06, back], [x + b.w, b.y1 - 0.06, back], [x + b.w, b.y0, back - 0.1], [x - b.w, b.y0, back - 0.1], c(mix(T.park, T.road, 0.35)), t0, [x, b.y0, z]);
    box(g, x - b.w, b.y0, z - b.d, x + b.w, b.y1, z + b.d, c(concrete), t0, c(T.roof));
    box(g, x - b.w - 0.03, b.y1, z - b.d - 0.03, x + b.w + 0.03, b.y1 + 0.06, z + b.d + 0.03, c(mix(concrete, T.fg, 0.08)), t0, c(T.roof));
    // The vault door: a recessed portal, a steel rim, the door and its locking wheel.
    const front = z + b.d, cy = b.y0 + 0.15, at = [x, cy, front - 1];
    box(g, x - 0.19, b.y0, front, x + 0.19, b.y1 - 0.02, front + 0.03, c(mix(concrete, T.bg, 0.25)), t0);
    disc(g, x, cy, front + 0.032, 0.115, 0.15, c(steel), t0, at);
    disc(g, x, cy, front + 0.036, 0, 0.115, e.state === "stored" ? c(mix(T.info, steel, 0.55)) : c(mix(steel, T.bg, 0.3)), t0, at);
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI / 3, dx = Math.cos(a) * 0.075, dy = Math.sin(a) * 0.075;
      beam(g, [x - dx, cy - dy, front + 0.045], [x + dx, cy + dy, front + 0.045], 0.014, dark, t0);
    }
    disc(g, x, cy, front + 0.052, 0, 0.022, c(steel), t0, at);
    // A status lamp over the door: lit when the vault holds anything.
    box(g, x - 0.03, b.y1 - 0.06, front + 0.03, x + 0.03, b.y1 - 0.02, front + 0.05, e.state === "stored" ? c(T.info, 1, 0.8) : dark, t0);
    const lights = (count, wx, tone) => {
      for (let i = 0; i < b.boxes; i++) {
        const col = i % 4, row = Math.floor(i / 4), zz = z - 0.2 + col * 0.11, yy = b.y0 + 0.06 + row * 0.1, lit = i < count;
        box(g, wx - 0.008, yy, zz, wx + 0.008, yy + 0.07, zz + 0.08, lit ? c(tone, 1, 0.5) : dark, t0);
      }
    };
    lights(e.secrets.length, x + b.w, T.info);
    lights(e.variables.length, x - b.w, T.accent);
    edges(lines, x - b.w, b.y0, z - b.d, x + b.w, b.y1, z + b.d, c(mix(T.line, T.bg, 0.3)), t0);
  },
  dependency(ctx, e, lot) {
    const { x, z } = lot, { T, solid, c } = ctx;
    const wood = c(mix(T.warn, T.road, 0.56)), post = c(mix(T.roof, T.fg, 0.38));
    box(solid, x - BERTH / 2, 0, z + 0.76, x + BERTH / 2, 0.12, z + 0.98, wood, ALWAYS);
    for (const dx of [-0.58, 0.58]) box(solid, x + dx - 0.05, 0, z + 0.7, x + dx + 0.05, 0.24, z + 0.84, post, ALWAYS);
    if (e.state !== "alert" && !ctx.sailing) drawDependency(ctx, e, lot);
  },
  playbook({ T, solid: g, c }, e, { x, z }, t0) {
    const wood = c(mix(T.road, T.warn, 0.46)), edge = c(mix(T.road, T.warn, 0.2));
    for (const dx of [-0.29, 0.29]) for (const dz of [-0.25, 0.25]) {
      box(g, x + dx - 0.06, 0, z + dz - 0.06, x + dx + 0.06, 0.34, z + dz + 0.06, edge, t0);
    }
    box(g, x - 0.42, 0.31, z - 0.38, x + 0.42, 0.42, z + 0.38, edge, t0, wood);
    if (e.state === "empty") {
      for (const d of [-0.12, 0.12]) {
        flat(g, x + d - 0.014, z - 0.33, x + d + 0.014, z + 0.33, 0.423, edge, t0);
        flat(g, x - 0.36, z + d - 0.014, x + 0.36, z + d + 0.014, 0.423, edge, t0);
      }
      return;
    }
    const cover = c(e.state === "enabled" ? T.accent : T.info), paper = c(T.light ? T.bg : T.fg);
    box(g, x - 0.38, 0.42, z - 0.3, x + 0.38, 0.47, z + 0.3, cover, t0);
    for (const dx of [-0.18, 0.18]) {
      box(g, x + dx - 0.16, 0.47, z - 0.27, x + dx + 0.16, 0.55, z + 0.27, paper, t0);
      for (const dz of [-0.15, -0.05, 0.05]) flat(g, x + dx - 0.11, z + dz, x + dx + 0.11, z + dz + 0.03, 0.553, edge, t0);
    }
    flat(g, x + 0.08, z + 0.1, x + 0.15, z + 0.36, 0.555, cover, t0);
  },
  // An open-plan meeting room: low glass rails keep attendees visible around the table, a screen lights in session.
  meeting(ctx, e, lot, t0) {
    if (e.houseType && drawHouse(ctx, e, lot, t0)) return;
    const { T, solid: g, c } = ctx;
    const { x, z } = lot, active = e.state === "active", r = 0.44, rail = 0.13, door = lot.slot % 2 ? 1 : -1;
    const frame = c(mix(T.roof, T.fg, 0.2)), glass = c(mix(T.info, T.bg, 0.55), 1, 0.15);
    box(g, x - r, 0, z - r, x + r, 0.04, z + r, c(mix(T.road, T.fg, 0.08)), t0);
    flat(g, x - 0.36, z - 0.34, x + 0.36, z + 0.34, 0.041, c(mix(T.building, active ? T.accent : T.info, 0.16)), t0);
    box(g, x - r, 0.04, z - r, x + r, rail, z - r + 0.04, glass, t0, frame);
    box(g, x - r, 0.04, z + r - 0.04, x + r, rail, z + r, glass, t0, frame);
    // The side facing the street has a doorway in the middle.
    const near = x + door * (r - 0.02), far = x - door * (r - 0.02);
    for (const [z0, z1] of [[z - r, z - 0.12], [z + 0.12, z + r]]) box(g, near - 0.02, 0.04, z0, near + 0.02, rail, z1, glass, t0, frame);
    box(g, far - 0.02, 0.04, z - r, far + 0.02, rail, z + r, glass, t0, frame);
    for (const dx of [-r, r]) for (const dz of [-r, r]) box(g, x + dx - 0.025, 0.04, z + dz - 0.025, x + dx + 0.025, 0.36, z + dz + 0.025, frame, t0);
    if (e.id === CAFETERIA) {
      // A striped awning over the serving counter and four place settings.
      for (let i = -4; i <= 4; i++) {
        const left = x + (i - 0.5) * 0.1;
        box(g, left, 0.34, z - r, left + 0.1, 0.39, z - 0.24, c(i % 2 ? T.fg : T.accent), t0);
      }
      box(g, x - 0.36, 0.04, z - r, x + 0.36, 0.16, z - 0.32, frame, t0, c(T.accent));
      for (const dx of [-0.1, 0.1]) for (const dz of [-0.06, 0.06]) {
        box(g, x + dx - 0.04, 0.19, z + dz - 0.04, x + dx + 0.04, 0.2, z + dz + 0.04, c(T.fg), t0);
        if (active) box(g, x + dx - 0.025, 0.2, z + dz - 0.025, x + dx + 0.025, 0.23, z + dz + 0.025, c(T.warn), t0);
      }
    } else {
      box(g, x - 0.2, 0.17, z - r + 0.005, x + 0.2, 0.36, z - r + 0.035, frame, t0);
      flat(g, x - 0.18, z - r + 0.036, x + 0.18, z - r + 0.04, 0.2, frame, t0);
      box(g, x - 0.18, 0.19, z - r + 0.035, x + 0.18, 0.34, z - r + 0.04, active ? c(T.accent, 1, 0.8) : c(mix(T.bg, T.fg, 0.15)), t0);
    }
    // The table and its chairs.
    const wood = c(mix(T.road, T.warn, 0.46)), edge = c(mix(T.road, T.warn, 0.2));
    box(g, x - 0.03, 0.04, z - 0.03, x + 0.03, 0.15, z + 0.03, edge, t0);
    box(g, x - 0.17, 0.15, z - 0.12, x + 0.17, 0.19, z + 0.12, edge, t0, wood);
    for (const [dx, dz] of [[-0.24, 0], [0.24, 0], [0, -0.19], [0, 0.19]]) {
      box(g, x + dx - 0.04, 0.04, z + dz - 0.04, x + dx + 0.04, 0.1, z + dz + 0.04, c(mix(T.building, T.fg, 0.1)), t0, c(active ? T.accent : T.info));
    }
  },
  queue(ctx, e, { x, z }, t0) {
    const { T, solid: g, c } = ctx, strap = c(T.roof);
    box(g, x - 0.4, 0, z - 0.4, x + 0.4, 0.14, z + 0.4, strap, t0);
    for (let i = 0; i < Math.min(e.count, 6); i++) {
      const y = 0.14 + i * 0.23, wood = c(mix(T.warn, T.building, i % 2 ? 0.4 : 0.15));
      box(g, x - 0.33, y, z - 0.33, x + 0.33, y + 0.22, z + 0.33, wood, t0);
      for (const d of [-0.21, 0.21]) {
        box(g, x + d - 0.025, y, z - 0.34, x + d + 0.025, y + 0.23, z + 0.34, strap, t0);
        box(g, x - 0.34, y, z + d - 0.025, x + 0.34, y + 0.225, z + d + 0.025, strap, t0);
      }
    }
  },
};

// A tower crane on a corner mast above full; the jib swings while a pull request is under construction. Hooks hang
// to top. mast draws the mast too (floors have no static mast).
function crane(ctx, x, z, full, top, seed, t0, mast = false) {
  const { T, solid, c, time, still } = ctx, mastX = x + 0.33, mastZ = z + 0.33, y = full + 0.45;
  if (mast) box(solid, mastX - 0.03, full, mastZ - 0.03, mastX + 0.03, y, mastZ + 0.03, c(T.run), t0);
  const a = (still ? 0 : time * 0.5) + seed * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a), px = -dz * 0.025, pz = dx * 0.025;
  const jib = [[mastX - dx * 0.25 + px, mastZ - dz * 0.25 + pz], [mastX + dx * 0.75 + px, mastZ + dz * 0.75 + pz], [mastX + dx * 0.75 - px, mastZ + dz * 0.75 - pz], [mastX - dx * 0.25 - px, mastZ - dz * 0.25 - pz]];
  const crane = c(T.run, 1, 0.2), cc = [mastX, y + 0.03, mastZ];
  quad(solid, ...jib.map(([u, w]) => [u, y + 0.06, w]), crane, t0, cc);
  quad(solid, ...jib.map(([u, w]) => [u, y, w]), crane, t0, cc);
  box(solid, mastX - dx * 0.25 - 0.05, y - 0.06, mastZ - dz * 0.25 - 0.05, mastX - dx * 0.25 + 0.05, y, mastZ - dz * 0.25 + 0.05, c(mix(T.roof, T.bg, 0.2)), t0);
  const hookD = 0.35 + (still ? 0.2 : 0.2 * Math.sin(time * 0.9 + seed * 9)), hx = mastX + dx * hookD, hz = mastZ + dz * hookD;
  box(solid, hx - 0.006, top + 0.25, hz - 0.006, hx + 0.006, y, hz + 0.006, c(mix(T.fg, T.bg, 0.4)), t0);
  box(solid, hx - 0.045, top + 0.18, hz - 0.045, hx + 0.045, top + 0.26, hz + 0.045, c(T.building), t0);
}

// Lot-local circuit. Taxi along the same curve in opposite directions on departure and arrival.
export function airportFlight(phase) {
  const t = phase % 1, pi = Math.PI, ground = 0.065;
  const ease = u => u * u * (3 - 2 * u);
  if (t >= 0.9) {
    const turn = ease(Math.min(1, (t - 0.9) / 0.07));
    return { x: 2.5, z: -0.5, y: ground, angle: pi * (turn - 0.5), pitch: 0, bank: 0 };
  }
  if (t < 0.15 || t >= 0.75) {
    const inbound = t >= 0.75, taxi = inbound ? 0.9 - t : t;
    const a = Math.max(0, taxi - 0.06) / 0.09 * pi / 2;
    return { x: 2 + 0.5 * Math.cos(a), z: taxi < 0.06 ? 0.5 * (taxi / 0.06 - 1) : 0.5 * Math.sin(a),
      y: ground, angle: a + (inbound ? -pi : pi) / 2, pitch: 0, bank: 0 };
  }
  // Clear the control tower before banking back towards the runway.
  const height = AIRPORT.height + 0.3;
  if (t >= 0.4 && t < 0.5) {
    const a = (t - 0.4) * 10 * pi;
    return { x: -2 - 0.5 * Math.sin(a), z: 0.5 * Math.cos(a), y: ground + height, angle: pi + a,
      pitch: 0, bank: 0.36 * Math.sin(a) };
  }
  const inbound = t >= 0.5, u = (inbound ? 0.75 - t : t - 0.15) / 0.25;
  const distance = 2 * u * (1 + u), lift = ease(Math.max(0, (distance - 1.5) / 2.5));
  const approach = inbound ? Math.max(0, (distance - 2) / 2) : 0;
  return { x: 2 - distance, z: 0.5 - ease(approach), y: ground + height * lift,
    angle: inbound ? Math.atan(3 * approach * (1 - approach)) : pi,
    pitch: (inbound ? -0.14 : 0.22) * Math.sin(pi * lift), bank: -0.14 * Math.sin(2 * pi * approach) };
}

// Bank about the fuselage, then pitch the nose before applying the runway heading.
function planeMesh(mesh, lot, { x, y, z, angle, pitch, bank }) {
  const g = placed(mesh, lot.x + x, lot.z + z, angle);
  const cp = Math.cos(pitch), sp = Math.sin(pitch), cb = Math.cos(bank), sb = Math.sin(bank);
  return {
    v(u, h, w, nx, ny, nz, color, born) {
      const up = h * cb - w * sb, normal = ny * cb - nz * sb;
      g.v(u * cp - up * sp, y + u * sp + up * cp, h * sb + w * cb,
        nx * cp - normal * sp, nx * sp + normal * cp, ny * sb + nz * cb, color, born);
    },
  };
}

const engineOffset = 0.21;
function drawPlane(g, paint, signal, engine, t0) {
  box(g, -0.39, 0, -0.065, 0.32, 0.13, 0.065, paint, t0);
  box(g, 0.28, 0.02, -0.06, 0.39, 0.1, 0.06, signal, t0);
  box(g, -0.38, 0.13, -0.025, -0.27, 0.28, 0.025, signal, t0);
  for (const side of [-1, 1]) {
    const z = side * engineOffset;
    box(g, -0.15, 0.005, z - 0.04, 0.04, 0.068, z + 0.04, engine, t0);
    quad(g, [0.15, 0.07, 0], [-0.06, 0.07, 0],
      [-0.22, 0.07, side * 0.41], [-0.13, 0.07, side * 0.41], paint, t0);
    bar(g, -0.3, 0, -0.39, side * 0.16, 0.07, 0.09, 0.11, paint, t0);
  }
}

// Sample past engine positions so the trails follow the turn without storing particles.
const fract = n => n - Math.floor(n);
// Lightning flickers twice in some 2.6 s windows of game time, so a storm stays deterministic for snapshots and replays.
export function lightning(time) {
  const slot = Math.floor(time / 2.6), t = time - slot * 2.6;
  return hash(`lightning:${slot}`) < 0.4 && (t < 0.08 || t > 0.16 && t < 0.22);
}
// Rain over a town's extent. Drops stay in world space and fall with game time; reduced motion freezes them.
export function drawRain(ctx, { x0, x1, z0, z1 }, weather, bolt = false) {
  if (weather !== "rain" && weather !== "storm") return;
  const { T, solid, alpha, c, time, still } = ctx, storm = weather === "storm";
  const w = x1 - x0, d = z1 - z0, top = 3.2;
  const count = Math.min(storm ? 1200 : 600, Math.ceil(w * d * (storm ? 1.2 : 0.6)));
  const lean = storm ? 0.14 : 0.04, length = storm ? 0.34 : 0.26, speed = storm ? 1.1 : 0.75;
  const col = c(mix(T.info, WHITE, 0.4), storm ? 0.5 : 0.38, 0.35), fall = still ? 0 : time * speed;
  for (let i = 0; i < count; i++) {
    const x = x0 + w * fract(Math.sin(i * 12.9898) * 43758.5453), z = z0 + d * fract(Math.sin(i * 78.233) * 12345.6789);
    const y = 0.05 + top * (1 - fract(fall + i * 0.618034));
    beam(alpha, [x, y, z], [x + lean, y + length, z], 0.016, col, ALWAYS);
  }
  if (!bolt) return;
  const slot = Math.floor(time / 2.6), bx = x0 + w * hash(`bolt-x:${slot}`), bz = z0 + d * hash(`bolt-z:${slot}`);
  const glow = c(mix(T.warn, WHITE, 0.7), 1, 1);
  let from = [bx, top + 0.6, bz];
  for (let k = 1; k <= 5; k++) {
    const y = top + 0.6 - k * (top + 0.6) / 5, jitter = k === 5 ? 0 : (hash(`bolt:${slot}:${k}`) - 0.5) * 0.5;
    const to = [bx + jitter, y, bz + jitter * 0.6];
    beam(solid, from, to, 0.045, glow, ALWAYS);
    from = to;
  }
}
function engineSmoke({ alpha, c, T, still }, lot, phase, t0) {
  const t = phase % 1;
  if (t < 0.15 || t >= 0.75) return;
  const smoke = mix(T.fg, T.bg, 0.25), frame = t * 120;
  const trail = still ? MOTION_TRAIL_STILL : MOTION_TRAIL;
  for (let i = 0; i < 6; i++) {
    const sample = Math.floor(frame) - i, age = (frame - sample) / 6, emitted = sample / 120;
    if (emitted < 0.15 || emitted >= 0.7) continue;
    const g = planeMesh(alpha, lot, airportFlight(emitted));
    const x = -0.16 - age * 0.18, y = 0.04 + 0.1 * age, r = 0.03 + 0.055 * age;
    const color = c(smoke, 0.38 * (1 - age), trail + i / 6);
    for (const z of [-engineOffset, engineOffset]) {
      box(g, x - r, y - r, z - r, x + r, y + r, z + r, color, t0);
    }
  }
}

// One shared slipway: cast off, ease out into the channel, fade at the river's edge, then launch the next tag.
function releaseBoat({ docks, launch, x1, z1 }, elapsed, first = 0) {
  if (!docks.length) return null;
  const t = elapsed % 10;
  if (t >= 9) return null;
  const id = docks[(first + Math.floor(elapsed / 10)) % docks.length];
  const p = Math.max(0, (t - 1) / 8), turn = Math.min(1, p * 3);
  return { id, x: launch + (x1 - 0.7 - launch) * p * (0.45 + 0.55 * p),
    z: z1 - 0.52 - 0.72 * turn * (2 - turn), wake: turn, opacity: Math.min(1, 9 - t) };
}

function drawBoat({ T, solid, alpha, c, stateColor, still }, e, { x, z, wake, opacity }) {
  const g = opacity < 1 ? alpha : solid, t0 = ALWAYS;
  const paint = c(stateColor(e), opacity, 0.3), hull = c(mix(T.road, T.bg, 0.4), opacity);
  const whiteTone = mix(T.building, [1, 1, 1], 0.85), white = c(whiteTone, opacity), deck = c(T.roof, opacity);
  box(g, x - 0.62, 0, z - 0.3, x + 0.37, 0.2, z + 0.3, hull, t0, deck);
  const bow = [x + 0.68, 0.2, z], keel = [x + 0.55, 0, z];
  tri(g, [x + 0.37, 0.2, z - 0.3], bow, [x + 0.37, 0.2, z + 0.3], deck, t0);
  const trail = still ? MOTION_TRAIL_STILL : MOTION_TRAIL;
  for (const side of [-0.3, 0.3]) {
    quad(g, [x + 0.37, 0, z + side], keel, bow, [x + 0.37, 0.2, z + side], hull, t0, [x, 0, z]);
    box(g, x - 0.62, 0.14, z + side - 0.01, x + 0.37, 0.2, z + side + 0.01, paint, t0);
    if (wake) {
      const length = e.kind === "dependency" ? 0.75 : 1.3;
      for (let i = 0; i < 6; i++) {
        const p0 = i / 6, p1 = (i + 1) / 6;
        const x0 = x + 0.25 - (length - 0.25) * p0, x1 = x + 0.25 - (length - 0.25) * p1;
        const inner0 = z + side * (1 + 0.3 * p0), inner1 = z + side * (1 + 0.3 * p1);
        const outer0 = z + side * (1 + p0), outer1 = z + side * (1 + p1);
        quad(alpha, [x0, 0.01, inner0], [x1, 0.01, inner1], [x1, 0.01, outer1], [x0, 0.01, outer0],
          c(whiteTone, 0.6 * wake * opacity, trail + p0), t0);
      }
    }
  }
  box(g, x - 0.56, 0.2, z - 0.23, x - 0.26, 0.47, z + 0.23, white, t0);
  const lamp = c(hull, opacity, -1);
  box(g, x - 0.57, 0.47, z - 0.24, x - 0.25, 0.57, z + 0.24, lamp, t0);
  box(g, x - 0.6, 0.57, z - 0.26, x - 0.22, 0.62, z + 0.26, white, t0);
  box(g, x - 0.52, 0.62, z - 0.08, x - 0.38, 0.8, z + 0.08, paint, t0, lamp);
  box(g, x + 0.43, 0.2, z - 0.055, x + 0.54, 0.29, z + 0.055, lamp, t0);
  const crates = e.kind === "dependency" ? 2 : Math.min(e.assets, 4);
  for (let i = 0; i < crates; i++) {
    const left = x - 0.2 + (i % 2) * 0.31, y = 0.2 + Math.floor(i / 2) * 0.19;
    box(g, left, y, z - 0.24, left + 0.28, y + 0.18, z + 0.24, paint, t0);
    box(g, left + 0.11, y, z - 0.245, left + 0.16, y + 0.185, z + 0.245, white, t0);
  }
}

// Leave the pier, turn in the basin, return, then swing the bow back out for the next trip.
function dependencyVoyage(lot, elapsed) {
  if (elapsed >= 5) return null;
  const turn = elapsed % 2.5, returning = elapsed >= 2.5;
  const t = Math.min(1, turn / 1.6), p = (1 - Math.cos(Math.PI * t)) / 2;
  const angle = Math.PI * (-0.5 + (returning ? 1 : 0) + Math.max(0, turn - 1.6) / 0.9);
  return { ...lot, z: lot.z - 1.45 * (returning ? 1 - p : p), berthZ: lot.z, angle, wake: t < 1 ? Math.sin(t * Math.PI) : 0 };
}

// Transform the shared cargo mesh in boat-local coordinates. The river surface hides the submerged bow.
function drawDependency(ctx, e, { x, z, berthZ = z, angle = -Math.PI / 2, wake = 0 }) {
  const { solid, alpha, time, still, T, c } = ctx;
  const leaking = e.state === "alert", swell = still || !leaking ? 0 : Math.sin(time * 2 + hash(e.id) * 6);
  const depth = leaking ? 0.19 + 0.035 * swell : 0, pitch = leaking ? 0.36 + 0.05 * swell : 0;
  const a = Math.cos(angle), b = Math.sin(angle), h = Math.cos(pitch), k = Math.sin(pitch);
  const transform = g => ({
    v(u, y, v, nx, ny, nz, color, born) {
      const along = u * h + y * k, normal = nx * h + ny * k;
      g.v(x + a * along - b * v, y * h - u * k - depth, z + b * along + a * v,
        a * normal - b * nz, ny * h - nx * k, b * normal + a * nz, color, born);
    },
  });
  drawBoat({ ...ctx, solid: transform(solid), alpha: transform(alpha) }, e, { x: 0, z: 0, wake, opacity: 1 });
  if (!leaking) return;
  const oil = c(mix(T.road, [0, 0, 0], 0.84), 0.96), sheen = c(mix(T.info, T.fg, 0.4), 0.7);
  const drops = SEVERITIES.indexOf(e.severity) + 1 || 2;
  const pool = (cx, cz, r) => {
    const edge = i => {
      const theta = i * Math.PI / 8, radius = r * (1 + 0.12 * Math.sin(3 * theta + swell) + 0.06 * Math.cos(5 * theta));
      return [cx + radius * Math.cos(theta), 0.012, cz + radius * Math.sin(theta)];
    };
    for (let i = 0; i < 16; i++) tri(alpha, [cx, 0.012, cz], edge(i), edge(i + 1), oil, ALWAYS);
    flat(alpha, cx - r * 0.58, cz + r * 0.32, cx - r * 0.1, cz + r * 0.4, 0.014, sheen, ALWAYS);
  };
  pool(x + 0.16, z - 0.48, 0.51 + 0.03 * swell);
  for (let i = 0; i < drops; i++) {
    const p = ((still ? 0.5 : time * 0.28) + i / drops) % 1;
    pool(x - 0.3 * p + Math.sin(i * 4 + p * 2) * 0.18, berthZ - 1 - p, 0.16 * (1 - p * p));
  }
}

// (ctx, entity, lot, bornAt), every frame: ctx adds { alpha, sprite(cell, x, y, z, size, bornAt), basis, time, still, pulse }.
const EFFECTS = {
  portal({ T, solid, alpha, c, basis, time, still, arrival }, _e, { x, z }, t0) {
    // The aperture faces the camera at every town rotation.
    const { right, up, forward } = basis, tau = 2 * Math.PI;
    const point = (a, r, depth = 0) => {
      const u = Math.cos(a) * r, v = Math.sin(a) * r;
      return [x + u * right[0] + v * up[0] - depth * forward[0], 0.72 + v * up[1] - depth * forward[1],
        z + u * right[2] + v * up[2] - depth * forward[2]];
    };
    const dark = T.light ? T.fg : T.bg, mint = mix(T.accent, T.light ? T.bg : T.fg, 0.65);
    const phase = still ? 0 : time * 0.9 + arrival * tau, burst = Math.sin(Math.PI * arrival);
    const rim = c(T.accent, 1, 1), bright = c(mint, 1, 1), center = point(0, 0);
    const well = c(mix(dark, T.accent, 0.12 + burst * 0.35), 1, 1), casing = c(T.roof);
    const spiral = (i, edge) => point(i * tau * 2.5 / 48 - phase * 2, 0.02 + i * 0.0065 + edge * (0.005 + i * 0.0005), 0.03);
    for (let i = 0; i < 48; i++) {
      const a = tau * i / 48, b = a + tau / 48;
      tri(solid, center, point(a, 0.39), point(b, 0.39), well, t0);
      quad(solid, point(a, 0.39), point(b, 0.39), point(b, 0.48), point(a, 0.48), casing, t0);
      quad(solid, point(a, 0.36, 0.01), point(b, 0.36, 0.01), point(b, 0.4, 0.01), point(a, 0.4, 0.01), rim, t0);
      if (i % 6 < 4) quad(solid, point(a + phase, 0.44, 0.02), point(b + phase, 0.44, 0.02),
        point(b + phase, 0.48, 0.02), point(a + phase, 0.48, 0.02), bright, t0);
      quad(solid, spiral(i, 0), spiral(i + 1, 0), spiral(i + 1, 1), spiral(i, 1), c(mix(T.accent, mint, i / 48), 1, 1), t0);
    }
    if (!arrival) return;
    ring(alpha, x, z, 0.4 + arrival, 0.46 + arrival, 0.16, 0.16, c(T.accent, 1 - arrival, 1), t0);
    for (let i = 0; i < 24; i++) {
      const a = i * tau / 24 + arrival * 0.6, r = 0.38 + arrival * (0.5 + hash(i * 379));
      beam(solid, point(a, r, 0.08), point(a, r + 0.16 * burst, 0.08), 0.035 * burst, i % 3 ? rim : bright, t0);
    }
  },
  deployment(ctx, e, lot, t0) {
    const { T, solid: g, c, production, airport, flight, time, still } = ctx;
    const p = e.id === airport ? production : null;
    const { x, z } = lot, runway = z + 0.5;
    const closed = p?.health === "unavailable";
    const signal = c(closed ? T.fail : p?.health === "degraded" ? T.warn : T.info, 1, 0.6);
    const grounded = still || closed || (p && !p.telemetry.throughput);
    const phase = grounded ? 0 : p ? flight / 10 : time / 8 + hash(e.id);
    const paint = c(T.fg);
    drawPlane(planeMesh(g, lot, airportFlight(phase)), paint, signal, c(T.muted), t0);
    engineSmoke(ctx, lot, phase, t0);
    if (closed) for (const side of [-1, 1]) {
      bar(g, x + 1.2, runway + side * 0.25, x + 1.7, runway - side * 0.25, 0.09, 0.04, 0.055, signal, t0);
    }
    if (p?.freeze) for (const dx of [0.8, 1.06]) {
      box(g, x + dx, 0.43, z - 0.81, x + dx + 0.14, 0.46, z - 0.41, c(T.warn), t0);
    }
    const waiting = Math.min(3, Math.ceil((p?.telemetry.backlog ?? 0) / 200));
    if (p?.otel) {
      const { collector, policy } = p.otel;
      const tone = collector.offline ? T.fail : collector.stale || collector.queued > policy.capacity * policy.replicas ? T.warn : T.info;
      for (let i = 0; i < policy.replicas; i++) {
        const dx = x - 1.35 + .31 * i;
        box(g, dx, .04, z - .88, dx + .26, .44, z - .62, c(T.muted), t0);
        for (let j = 0; j < 3; j++) box(g, dx + .03, .11 + j * .12, z - .62,
          dx + .23, .16 + j * .12, z - .6, c(tone), t0);
      }
    }
    for (let i = 1; i <= waiting; i++) {
      const dx = x + 1.5 - i, dz = z - 0.16, r = 0.13;
      box(g, dx - r * 0.16, 0.045, dz - r, dx + r * 0.16, 0.045 + r * 0.32, dz + r, paint, t0);
      box(g, dx - r * 0.06, 0.045 + r * 0.32, dz - r, dx + r * 0.06, 0.045 + r * 0.75, dz - r * 0.7, c(T.run), t0);
      for (const side of [-1, 1]) {
        bar(g, dx, dz + r * 0.15, dx + side * r, dz - r * 0.35, r * 0.31, 0.05, 0.05 + r * 0.2, paint, t0);
      }
    }
    // Town-wide rain already covers the local airport; tile previews and neighbouring islands keep this local shower.
    if (!p || p.weather === "clear" || ctx.raining) return;
    const storm = p.weather === "storm";
    for (let i = 0; i < (storm ? 56 : 24); i++) {
      const dx = x + (i * 2.317 % 5.8) - 2.9, dz = z + (i * 0.53 % 1.8) - 0.9;
      const h = 0.12 + 0.95 * (1 - ((still ? 0 : p.at) + i * 0.37) % 1);
      beam(g, [dx, h, dz], [dx + (storm ? 0.09 : 0.02), h + 0.15, dz], 0.019, c(T.info), t0);
    }
  },
  dependency(ctx, e, lot) {
    if (e.state === "alert" || lot.angle != null) drawDependency(ctx, e, lot);
  },
  pull(ctx, e, lot, t0) {
    const { T, solid, alpha, c, stateColor, pulse } = ctx, x = lot.x, z = lot.z, seed = hash(e.id);
    if (e.state === "closed") return;
    if (e.stack?.feature) {
      const s = e.stack, r = 0.39;
      if (s.blocked || s.conflict) box(alpha, x - r - 0.03, s.base, z - r - 0.03, x + r + 0.03, s.top, z + r + 0.03, c(s.conflict ? T.fail : T.warn, 0.12 + 0.12 * pulse, 1), t0);
      if (e.checks === "failure" || e.checks === "running") {
        const y = (s.base + s.top) / 2, glow = e.checks === "running" ? pulse : 0.8;
        box(solid, x + r, y - 0.03, z + r, x + r + 0.05, y + 0.03, z + r + 0.05, c(stateColor(e), 1, glow), t0);
      }
      if (s.last && e.state !== "merged") crane(ctx, x, z, s.top, s.top, seed, t0, true);
      return;
    }
    const top = e.stack.top;
    if (e.checks) {
      const glow = e.checks === "running" ? pulse : 0.8;
      box(solid, x - 0.06, top, z - 0.06, x + 0.06, top + 0.12, z + 0.06, c(stateColor(e), 1, glow), t0);
      if (e.checks === "failure" || e.checks === "running") box(alpha, x - 0.12, top - 0.02, z - 0.12, x + 0.12, top + 0.18, z + 0.12, c(stateColor(e), 0.22 * glow, 1), t0);
    }
    if (e.state === "open") crane(ctx, x, z, top, top, seed, t0, true);
  },
  run(ctx, e, lot, t0) {
    const { T, alpha, c, time, still, pulse } = ctx, x = lot.x, z = lot.z, seed = hash(e.id);
    if (e.state === "running") {
      for (let i = 0; i < (still ? 2 : 5); i++) {
        const p = still ? i / 2 + 0.2 : (time * 0.45 + i / 5 + seed) % 1, s = 0.06 + p * 0.12, sx = x + 0.32 + p * 0.25, sz = z + 0.14 - p * 0.12, y = 1.0 + p * 0.9;
        box(alpha, sx - s, y - s, sz - s, sx + s, y + s, sz + s, c(mix(T.fg, T.bg, 0.25), 0.45 * (1 - p), 0.3), t0);
      }
      box(alpha, x + 0.2, 0.88, z + 0.02, x + 0.44, 1.06, z + 0.26, c(T.run, 0.25 * pulse, 1), t0);
    }
    if (e.state === "failure") box(alpha, x + 0.2, 0.86, z + 0.01, x + 0.44, 1.1, z + 0.27, c(T.fail, 0.3, 1), t0);
  },
  agent(ctx, e, lot, t0) {
    const { T, solid, alpha, c, stateColor, sprite, basis: b, time, still } = ctx, x = lot.x, z = lot.z, seed = hash(e.id);
    const wf = e.workflow || DEFAULT_WORKFLOW, running = e.state === "running";
    if (e.lab) {
      const r = running && !still ? 0.09 + 0.035 * Math.sin(time * 5) : 0.08;
      box(solid, x - r, 1.02, z - r, x + r, 1.02 + 2 * r, z + r, c(stateColor(e), 1, 1), t0);
      sprite(ATLAS_SLOTS.indexOf(signOf(e)), x, 1.4, z, 0.17, t0);
      return;
    }
    const ax = x + WEST, bx = x + EAST, { lab, farm } = GREENHOUSE, glass = c(mix(T.info, WHITE, e.farm ? 0.45 : 0.35), 0.16, 0.25);
    if (e.farm) {
      box(alpha, ax + GREENHOUSE.x0, 0.07, z - farm.z, ax + GREENHOUSE.x1, farm.eaves, z + farm.z, glass, t0);
      gable(alpha, ax + GREENHOUSE.x0, z - farm.z, ax + GREENHOUSE.x1, z + farm.z, farm.eaves, farm.ridge, glass, t0);
    } else {
      box(alpha, ax + GREENHOUSE.x0, 0.05, z - lab.z, ax + GREENHOUSE.x1, lab.h, z + lab.z, glass, t0);
      box(alpha, ax - 0.22, lab.h, z - 0.14, ax + 0.16, lab.h + 0.1, z + 0.14, glass, t0);
    }
    // The agent's avatar stands on a purple pad inside the sandbox.
    ring(solid, ax + AVATAR.x, z, 0, 0.07, 0.07, 0.085, c(T.agent, 1, running ? 1 : 0.5), t0, 18);
    const bob = still ? 0 : Math.sin(time * 2 + seed * 6) * 0.01;
    sprite(ATLAS_SLOTS.indexOf(e.engine), ax + AVATAR.x, AVATAR.y + bob, z, AVATAR.size, t0);
    const scan = e.farm ? XRAY.tunnel : XRAY.gantry;
    if (e.threat) threatAlarm(ctx, bx, z, scan, t0);
    else xrayField(ctx, bx, z, scan, running, t0);
    if (e.farm) box(alpha, bx + scan.x0, 0.1, z + 0.12, bx + scan.x1, 0.22, z + 0.14, c(mix(T.info, WHITE, 0.4), 0.18, 0.4), t0);
    // The state light tops the status mast.
    const top = MAST.top + (e.dispatchRole === "worker" ? 0.04 : 0);
    box(solid, x + MAST.x - 0.03, top, z + MAST.z - 0.03, x + MAST.x + 0.03, top + 0.06, z + MAST.z + 0.03, c(stateColor(e), 1, 0.9), t0);
    if (running && !still) {
      // Work items leave the greenhouse on the belt and pass through the X-ray on their way to the docks.
      for (let i = 0; i < 3; i++) {
        const p = (time * 0.35 + i / 3 + seed) % 1, px = ax + 0.36 + p * (bx - ax - 0.12);
        const cargo = mix(T.agent, e.farm ? [0.93, 0.78, 0.36] : T.building, 0.35);
        box(solid, px - 0.03, 0.12, z - 0.03, px + 0.03, 0.18, z + 0.03, c(cargo, 1, 0.5), t0);
        for (let j = 0; j < 3; j++) {
          const p0 = j / 3, p1 = (j + 1) / 3;
          flat(alpha, px - 0.04 - 0.18 * p1, z - 0.04, px - 0.04 - 0.18 * p0, z + 0.04, 0.121,
            c(cargo, 0.34 * (1 - p0), MOTION_TRAIL + p0), t0);
        }
      }
      const p = (time * 0.6 + seed) % 1, rx = 0.94 + p * 0.3, rz = 0.44 + p * 0.3;
      for (const [x0, z0, x1, z1] of [[x - rx, z - rz, x + rx, z - rz + 0.04], [x - rx, z + rz - 0.04, x + rx, z + rz], [x - rx, z - rz, x - rx + 0.04, z + rz], [x + rx - 0.04, z - rz, x + rx, z + rz]]) flat(alpha, x0, z0, x1, z1, 0.03, c(T.agent, 0.5 * (1 - p), 1), ALWAYS);
    }
    toolSpots(e, x, z, wf.tools.length).forEach(([px, y, pz], i) => {
      const on = running ? (still ? 1 : 0.4 + 0.6 * Math.max(0, Math.sin(time * 5 + i * 1.7))) : 0.15;
      box(solid, px - 0.018, y + 0.12, pz - 0.018, px + 0.018, y + 0.155, pz + 0.018, c(running ? T.run : T.idle, 1, on), t0);
    });
    if (running) {
      // The run reads and writes its memory: the tank's level glows and the archive's next commit pulses in.
      const on = still ? 0.6 : 0.35 + 0.35 * Math.sin(time * 4 + seed * 6);
      if (hasTool(wf, "cache-memory")) {
        const k = MEMORY.tank, tx = x + k.x, tz = z + k.z;
        box(alpha, tx - k.r - 0.02, k.y0, tz - k.r - 0.02, tx + k.r + 0.02, k.y1 + 0.08, tz + k.r + 0.02, c(T.info, 0.18 * on, 1), t0);
      }
      if (hasTool(wf, "repo-memory") && (e.memory || 0) < MAX_MEMORY) {
        const a = MEMORY.archive, y = a.base + (e.memory || 0) * a.step;
        box(alpha, x + a.x0, y, z + a.z0, x + a.x1, y + a.step - 0.01, z + a.z1, c(T.info, 0.45 * on, 1), t0);
      }
    }
    // A small Octicon badge beside the state light carries the status; WHEN and THEN badges mark the intake and docks.
    sprite(ATLAS_SLOTS.indexOf(signOf(e)), x + MAST.x + b.right[0] * 0.1, top + 0.14, z + MAST.z + b.right[2] * 0.1, 0.09, t0);
    sprite(ATLAS_SLOTS.indexOf(`on:${wf.on}`), ax - 0.4, 0.3, z, 0.1, t0);
    wf.outputs.forEach((out, i) => {
      const [sz0, sz1] = dockSpan(i, wf.outputs.length, z);
      sprite(ATLAS_SLOTS.indexOf(`out:${out}`), bx + 0.37, 0.3, (sz0 + sz1) / 2, 0.08, t0);
    });
  },
  // A data center's status LEDs blink while a workflow writes to its branch; the next empty bay pulses in.
  memory(ctx, e, lot, t0) {
    const { T, solid, alpha, c, stateColor, time, still } = ctx, x = lot.x, z = lot.z, d = DATA_CENTER, seed = hash(e.id), n = racksOf(e);
    const writing = e.state === "writing";
    for (let k = 0; k < n; k++) {
      const i = k % d.bays, row = Math.floor(k / d.bays), [, u1] = bayOf(i, x), y = d.y0 + 0.11 + row * 0.12;
      const on = writing ? (still ? 1 : hash(Math.floor(time * 6) + `${e.id}${k}`) > 0.4 ? 1 : 0.2) : 0.7;
      box(solid, u1 - 0.025, y, z + d.z1 + 0.012, u1 - 0.008, y + 0.014, z + d.z1 + 0.02, c(writing ? T.run : T.ok, 1, on), t0);
    }
    if (writing && n < MAX_MEMORY_FILES) {
      const i = n % d.bays, row = Math.floor(n / d.bays), [u0, u1] = bayOf(i, x), y0 = d.y0 + 0.03 + row * 0.12, on = still ? 0.6 : 0.35 + 0.35 * Math.sin(time * 4 + seed * 6);
      box(alpha, u0, y0, z + d.z1, u1, y0 + 0.1, z + d.z1 + 0.03, c(T.info, 0.5 * on, 1), t0);
    }
    box(solid, x + d.x1 + 0.03, d.y0 + 0.62, z + 0.09, x + d.x1 + 0.09, d.y0 + 0.66, z + 0.15, c(stateColor(e), 1, 0.9), t0);
  },
};

export { STRUCTURES, EFFECTS, ALWAYS, MEMORY, DATA_CENTER, releaseBoat, drawBoat, dependencyVoyage };
