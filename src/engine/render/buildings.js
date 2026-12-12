// Building kinds as data-driven "prefabs": each kind registers a static mesh builder (STRUCTURES) and an optional
// per-frame animation (EFFECTS). The viewer looks a kind up here, so new building types plug in without touching it.
import { hash } from "../util.js";
import { ENGINES, TRIGGERS, OUTPUTS, MAX_MEMORY, MAX_MEMORY_FILES } from "../catalog.js";
import { DEFAULT_WORKFLOW } from "../workflow.js";
import { LOBBY } from "../model.js";
import { architecture, PREFABS } from "./architecture.js";
import { box, flat, quad, tri, gable, pyramid, edges, ring, bar, beam } from "./mesh.js";
import { mix } from "./style.js";
import { PITCH, heightOf } from "../layout.js";
import { ATLAS_SLOTS, signOf } from "./atlas.js";

// Output docks share the east edge: dock i of n spans this z range.
const dockSpan = (i, n, z) => { const w = 0.8 / Math.max(n, 1); return [z - 0.4 + i * w + 0.015, z - 0.4 + (i + 1) * w - 0.015]; };

// The barn ridge supports the usual tool units; the schedule clock sits over the grain silo.
function farm({ T, solid: g, c }, x, z, t0) {
  const trim = c([0.97, 0.91, 0.76]), barn = c([0.76, 0.19, 0.12]);
  box(g, x - 0.42, 0, z - 0.42, x + 0.42, 0.06, z + 0.42, c(mix(T.park, T.ok, 0.32)), t0);
  box(g, x - 0.21, 0.06, z - 0.26, x + 0.21, 0.32, z + 0.12, barn, t0);
  gable(g, x - 0.23, z - 0.28, x + 0.23, z + 0.14, 0.32, 0.44, c(T.roof), t0);
  box(g, x - 0.11, 0.06, z + 0.12, x + 0.11, 0.29, z + 0.13, trim, t0);
  box(g, x - 0.09, 0.06, z + 0.13, x + 0.09, 0.27, z + 0.14, barn, t0);
  for (const dx of [-0.09, 0.09]) beam(g, [x - dx, 0.07, z + 0.145], [x + dx, 0.26, z + 0.145], 0.022, trim, t0);
  ring(g, x - 0.31, z, 0, 0.1, 0.06, 0.74, trim, t0, 12);
  pyramid(g, x - 0.31, z, 0.105, 0.74, 0.89, barn, t0);
  for (let i = 0; i < 5; i++) {
    const px = x - 0.18 + i * 0.09;
    box(g, px - 0.032, 0.06, z + 0.17, px + 0.032, 0.12, z + 0.4, c(i % 2 ? T.ok : T.warn), t0);
  }
}

// Agentic workflow memory, an addon on the factory's front (+z) side, which the default view faces. cache-memory is
// a storage tank at the front-west corner whose liquid level is the stored entries; repo-memory is an archive of
// commit slabs, one per entry, beside a git-branch rail. Both fill with e.memory, up to MAX_MEMORY.
const MEMORY = { tank: { x: -0.31, z: 0.31, r: 0.085, y0: 0.06, y1: 0.5 }, archive: { x0: -0.17, x1: 0.05, z0: 0.32, z1: 0.41, base: 0.09, step: 0.045, rail: 0.1 } };
const hasTool = (wf, tool) => wf.tools.includes(tool);
const memoryLevel = e => Math.max(0, Math.min(MAX_MEMORY, e.memory || 0)) / MAX_MEMORY;
function memory(ctx, e, lot, wf, wall, t0) {
  const { T, solid: g, lines, c } = ctx, x = lot.x, z = lot.z, shell = c(mix(T.roof, T.fg, 0.12)), fluid = c(mix(T.info, wall, 0.15), 1, 0.55);
  if (hasTool(wf, "cache-memory")) {
    const k = MEMORY.tank, tx = x + k.x, tz = z + k.z, fill = k.y0 + 0.02 + (k.y1 - k.y0 - 0.04) * memoryLevel(e);
    ring(g, tx, tz, 0, k.r + 0.015, k.y0, k.y0 + 0.02, c(mix(T.road, T.fg, 0.2)), t0, 16);
    if (fill > k.y0 + 0.02) ring(g, tx, tz, 0, k.r, k.y0 + 0.02, fill, fluid, t0, 16);
    ring(g, tx, tz, 0, k.r, fill, k.y1, shell, t0, 16);
    for (const y of [0.2, 0.36]) ring(g, tx, tz, k.r, k.r + 0.008, y, y + 0.015, c(T.roof), t0, 16);
    pyramid(g, tx, tz, k.r * 0.8, k.y1, k.y1 + 0.07, c(T.roof), t0);
    // A pipe feeds the hall's wall.
    box(g, tx + k.r - 0.01, 0.3, tz - 0.06, x - 0.22, 0.33, tz - 0.035, c(mix(T.fg, T.bg, 0.35)), t0);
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
const ALWAYS = -1000;

// (ctx, entity, lot, bornAt): ctx is { T: theme, solid, lines, c: colour(rgb, alpha, glow), stateColor }.
const STRUCTURES = {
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
  deployment({ T, solid: g, c, stateColor }, e, { x, z }, t0) {
    const h = heightOf(e), lights = c(stateColor(e), 1, e.state === "success" ? 0.85 : 0.3);
    const build = (x0, y0, z0, x1, y1, z1, col) => box(g, x + x0, y0 * h, z + z0, x + x1, y1 * h, z + z1, col, t0);
    PREFABS.stadium(build, null, null, c(mix(T.building, T.fg, 0.3)), c(T.roof), lights, { turf: c(T.ok) });
    // A marked pitch inside the stepped stands, with gates on both long sides.
    const chalk = c(mix(T.ok, [1, 1, 1], 0.85)), y = 0.08 * h + 0.003;
    flat(g, x - 0.008, z - 0.19, x + 0.008, z + 0.19, y, chalk, t0);
    ring(g, x, z, 0.055, 0.07, y, y + 0.002, chalk, t0);
    for (const side of [-1, 1]) {
      const gate = z + side * 0.33;
      box(g, x - 0.08, 0, gate - 0.015, x + 0.08, 0.12, gate + 0.015, c(T.road), t0);
      box(g, x - 0.11, 0.12, gate - 0.025, x + 0.11, 0.15, gate + 0.025, lights, t0);
    }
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
  // An agent factory shows its workflow: the trigger intake on the west side (WHEN), one rooftop unit per tool (DO)
  // and one loading dock per safe output on the east side (THEN).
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
    const wall = e.state === "idle" ? mix(T.building, T.bg, 0.2) : T.building, tone = TRIGGERS[wf.on][2];
    if (e.farm) farm(ctx, x, z, t0);
    else {
      box(g, x - 0.42, 0, z - 0.42, x + 0.42, 0.06, z + 0.42, c(mix(T.road, T.fg, 0.08)), t0);
      box(g, x - 0.22, 0.06, z - 0.3, x + 0.22, 0.42, z + 0.3, c(wall), t0, c(T.roof));
      box(g, x - 0.221, 0.3, z - 0.301, x + 0.221, 0.35, z + 0.301, c(T.agent, 1, e.state === "running" ? 0.9 : 0.35), t0);
      // Conveyor from the intake through the hall to the docks.
      box(g, x - 0.4, 0.06, z - 0.05, x + 0.4, 0.09, z + 0.05, c(mix(T.road, T.fg, 0.25)), t0);
    }
    const intake = c(mix(T[tone], wall, 0.35)), glow = c(T[tone], 1, 0.6);
    if (wf.on === "schedule") {
      if (!e.farm) {
        box(g, x - 0.38, 0.06, z - 0.1, x - 0.24, 0.86, z + 0.1, intake, t0, c(T.roof));
        box(g, x - 0.381, 0.62, z - 0.07, x - 0.379, 0.78, z + 0.07, glow, t0);
        pyramid(g, x - 0.31, z, 0.09, 0.86, 1.0, c(T.roof), t0);
      }
    } else if (wf.on === "workflow_dispatch") {
      box(g, x - 0.4, 0.06, z - 0.14, x - 0.24, 0.2, z + 0.14, intake, t0);
      box(g, x - 0.36, 0.2, z - 0.08, x - 0.28, 0.27, z + 0.08, glow, t0);
    } else if (wf.on === "issue_comment") {
      box(g, x - 0.38, 0.06, z - 0.12, x - 0.24, 0.3, z + 0.12, intake, t0, c(T.roof));
      box(g, x - 0.32, 0.3, z - 0.012, x - 0.3, 0.72, z + 0.012, c(mix(T.fg, T.bg, 0.3)), t0);
      box(g, x - 0.35, 0.68, z - 0.04, x - 0.27, 0.75, z + 0.04, glow, t0);
    } else {
      // A hopper: issues, pull requests and pushes are loaded in from the street.
      box(g, x - 0.38, 0.06, z - 0.1, x - 0.24, 0.36, z + 0.1, intake, t0);
      box(g, x - 0.42, 0.36, z - 0.16, x - 0.2, 0.46, z + 0.16, glow, t0);
    }
    wf.tools.forEach((_tool, i) => {
      const n = wf.tools.length, px = x - 0.16 + (n === 1 ? 0.16 : (0.32 * i) / (n - 1)), h = 0.1 + 0.04 * (i % 2);
      box(g, px - 0.045, 0.42, z - 0.12, px + 0.045, 0.42 + h, z - 0.02, c(mix(T.roof, T.fg, 0.15)), t0, c(T.roof));
      box(g, px - 0.012, 0.42 + h, z - 0.08, px + 0.012, 0.42 + h + 0.12, z - 0.056, c(mix(T.fg, T.bg, 0.35)), t0);
    });
    wf.outputs.forEach((out, i) => {
      const [sz0, sz1] = dockSpan(i, wf.outputs.length, z);
      box(g, x + 0.22, 0.06, sz0, x + 0.42, 0.14, sz1, c(mix(T.road, T.fg, 0.18)), t0);
      box(g, x + 0.3, 0.14, (sz0 + sz1) / 2 - 0.04, x + 0.38, 0.22, (sz0 + sz1) / 2 + 0.04, c(mix(T[OUTPUTS[out][2]], wall, 0.25), 1, 0.3), t0);
    });
    box(g, x - 0.015, e.farm ? 0.32 : 0.42, z + 0.1, x + 0.015, 0.95, z + 0.13, c(mix(T.fg, T.bg, 0.3)), t0);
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
  // A dependency is a lattice power tower: four tapering legs, X-braced faces and two cross arms carrying insulators.
  // Power lines string it to the next tower of its ecosystem. An outdated tower rusts, leans, loses an arm and lets its
  // lines sag; a tower with a Dependabot alert is reddened (EFFECTS adds its sparks).
  dependency(ctx, e, lot, t0) {
    const { T, solid: g, lines, c } = ctx, f = pylon(e, lot, ctx.lotOf), steel = c(towerColor(T, e)), brace = c(mix(towerColor(T, e), T.bg, 0.2));
    const { base, neck, top, peak, lower, upper, reach: [lo, hi], drop } = TOWER, corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const half = y => base - (base - neck) * (y / top), line = (p, q, col) => { lines.v(...p, 0, 1, 0, col, t0); lines.v(...q, 0, 1, 0, col, t0); };
    for (const [su, sv] of corners) {
      const p = f.at(su * base, 0, sv * base);
      box(g, p[0] - 0.05, 0, p[2] - 0.05, p[0] + 0.05, 0.05, p[2] + 0.05, c(mix(T.road, T.fg, 0.2)), t0);
      beam(g, f.at(su * base, 0.04, sv * base), f.at(su * neck, top, sv * neck), 0.035, steel, t0);
    }
    const levels = [0.04, 0.3, 0.52, lower, top];
    for (let i = 0; i < corners.length; i++) {
      const [au, av] = corners[i], [bu, bv] = corners[(i + 1) % 4];
      for (let k = 0; k + 1 < levels.length; k++) {
        const y0 = levels[k], y1 = levels[k + 1], h0 = half(y0), h1 = half(y1);
        line(f.at(au * h0, y0, av * h0), f.at(bu * h1, y1, bv * h1), brace);
        line(f.at(bu * h0, y0, bv * h0), f.at(au * h1, y1, av * h1), brace);
        line(f.at(au * h1, y1, av * h1), f.at(bu * h1, y1, bv * h1), brace);
      }
    }
    beam(g, f.at(-lo, lower), f.at(lo, lower), 0.04, steel, t0);
    if (f.broken) {
      beam(g, f.at(-f.broken * hi, upper), f.at(0, upper), 0.035, steel, t0);
      beam(g, f.at(0, upper), f.at(f.broken * 0.2, upper - 0.14), 0.035, steel, t0);
    } else beam(g, f.at(-hi, upper), f.at(hi, upper), 0.035, steel, t0);
    for (const s of [-1, 1]) {
      line(f.at(s * lo, lower), f.at(s * half(lower + 0.1), lower + 0.1), brace);
      if (s !== f.broken) line(f.at(s * hi, upper), f.at(s * half(top), top), brace);
    }
    beam(g, f.at(0, top), f.at(0, peak), 0.025, steel, t0);
    const glass = c(mix(T.info, T.fg, 0.3), 1, 0.15);
    for (const w of f.wires.slice(0, 4)) {
      const y = w.broken ? w.y + 0.08 : w.y + drop;
      beam(g, f.at(w.u, y), f.at(w.u, w.y), 0.026, glass, t0);
    }
    span(ctx, e, f, lot, t0);
    feeder(ctx, e, f, lot, t0);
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

// ----- dependencies: lattice power towers strung together by power lines -----
// A tower's frame: its cross arms run across the line (perpendicular to its ecosystem neighbours) and a failing tower
// leans. at(u, y, v) maps arm-space (u along the arms, y up, v along the line) to the world.
const TOWER = { base: 0.22, neck: 0.05, top: 0.95, peak: 1.02, lower: 0.7, upper: 0.88, reach: [0.36, 0.26], drop: 0.08 };
const SPARKS = { low: 1, moderate: 2, high: 3, critical: 4 };
/** @param {(id: string) => {x: number, z: number} | null} [lotOf] */
function pylon(e, lot, lotOf = () => null) {
  const near = [e.line?.prev, e.line?.next].map(id => id && lotOf(id)).filter(Boolean);
  let dx = 1, dz = 0;
  if (near.length) {
    const [a, b] = near;
    dx = b ? b.x - a.x : a.x - lot.x; dz = b ? b.z - a.z : a.z - lot.z;
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  }
  const ax = -dz, az = dx, tilt = e.state === "outdated" ? 0.08 : e.state === "alert" && e.severity === "critical" ? 0.14 : 0;
  const heading = hash(`${e.id}lean`) * Math.PI * 2, lx = Math.cos(heading) * tilt, lz = Math.sin(heading) * tilt;
  // An outdated tower has a broken upper arm on one side: it droops, and its conductor hangs from the drooped tip.
  const broken = e.state === "outdated" ? (hash(`${e.id}arm`) < 0.5 ? -1 : 1) : 0;
  const at = (u, y, v = 0) => [lot.x + ax * u + dx * v + lx * y, y, lot.z + az * u + dz * v + lz * y];
  const [lo, hi] = TOWER.reach;
  // Conductors hang from insulators under each arm tip; the earth wire runs over the peak.
  const wires = [
    { u: -lo, y: TOWER.lower - TOWER.drop }, { u: lo, y: TOWER.lower - TOWER.drop },
    broken === -1 ? { u: -0.2, y: TOWER.upper - 0.22, broken: true } : { u: -hi, y: TOWER.upper - TOWER.drop },
    broken === 1 ? { u: 0.2, y: TOWER.upper - 0.22, broken: true } : { u: hi, y: TOWER.upper - TOWER.drop },
    { u: 0, y: TOWER.peak },
  ];
  return { at, arm: [ax, az], broken, wires };
}
const towerColor = (T, e) => {
  const steel = mix(T.fg, T.bg, 0.45);
  return e.state === "outdated" ? mix(steel, mix(T.warn, T.fail, 0.35), 0.5) : e.state === "alert" ? mix(steel, T.fail, 0.2) : steel;
};
// How far a span sags at mid-length: taut when healthy, slack once a tower breaks down.
const sagOf = e => ({ healthy: 0.06, outdated: 0.2, alert: 0.12 })[e.state] ?? 0.06;
// The power line from a tower to the next one in its ecosystem: one catenary per conductor plus the earth wire.
function span(ctx, e, f, lot, t0) {
  const { T, lines, c, lotOf, entityOf } = ctx, n = e.line?.next && entityOf?.(e.line.next), nlot = n && lotOf(n.id);
  if (!nlot) return;
  const g = pylon(n, nlot, lotOf), flip = f.arm[0] * g.arm[0] + f.arm[1] * g.arm[1] < 0;
  const length = Math.hypot(nlot.x - lot.x, nlot.z - lot.z), sag = Math.max(sagOf(e), sagOf(n)) * Math.min(2, Math.max(0.5, length / 1.5));
  const hot = e.state === "alert" || n.state === "alert", col = c(hot ? mix(T.fg, T.fail, 0.45) : mix(T.fg, T.bg, 0.3), 1, hot ? 0.3 : 0);
  f.wires.forEach((w, i) => {
    const o = g.wires[flip && i < 4 ? i ^ 1 : i], a = f.at(w.u, w.y), b = g.at(o.u, o.y), steps = 10;
    let p = a;
    for (let k = 1; k <= steps; k++) {
      const t = k / steps, q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
      lines.v(...p, 0, 1, 0, col, t0); lines.v(...q, 0, 1, 0, col, t0);
      p = q;
    }
  });
}

// The route of the feeder that supplies an ecosystem from its package registry beyond the map: from the head tower
// across to the nearest road, then along it on poles placed mid-block (clear of crossings), and out past the edge of
// the ground at the closest side of the map. Returns the pole positions and the off-map end, each with its heading.
function feederRoute(lot, edge) {
  const { x, z } = lot;
  /** @type {Array<[number, "x" | "z", number]>} */
  const sides = [[x - edge.x0, "x", -1], [edge.x1 - x, "x", 1], [z - edge.z0, "z", -1], [edge.z1 - z, "z", 1]];
  const [, axis, s] = sides.reduce((a, b) => (b[0] < a[0] ? b : a));
  // The road beside the lot, across the run; poles stand on its lot-side shoulder.
  const across = axis === "z" ? x : z, road = PITCH * Math.round((across + 1.5) / PITCH) - 1.5, side = road + Math.sign(across - road) * 0.4;
  const along = axis === "z" ? z : x, far = s > 0 ? (axis === "z" ? edge.z1 : edge.x1) : (axis === "z" ? edge.z0 : edge.x0);
  const pt = (a, b) => (axis === "z" ? { x: b, z: a } : { x: a, z: b });
  const poles = [pt(along, side)];
  for (let k = Math.ceil((along * s + 1.5) / PITCH); PITCH * k <= far * s - 1.5; k++) poles.push(pt(PITCH * k * s, side));
  return { poles, end: pt(far + s * 3, side), dir: axis === "z" ? [0, s] : [s, 0] };
}
// A wooden feeder pole: a post with two cross arms carrying the tower's conductors at the same heights, arms across
// the run. at(u, y) maps arm-space to the world like a pylon frame.
const POLE = { top: TOWER.peak, scale: 0.6 };
const poleFrame = (p, dir) => (u, y) => [p.x - dir[1] * u, y, p.z + dir[0] * u];
// The feeder: head towers (the first of each ecosystem) take the supply from outside the map.
function feeder(ctx, e, f, lot, t0) {
  const { T, solid, lines, c, edge } = ctx;
  if (!edge || e.line?.prev) return;
  const { poles, end, dir } = feederRoute(lot, edge), wood = c(mix(mix(T.warn, T.bg, 0.55), T.fg, 0.15)), arm = c(mix(T.fg, T.bg, 0.45));
  const hot = e.state === "alert", col = c(hot ? mix(T.fg, T.fail, 0.45) : mix(T.fg, T.bg, 0.3), 1, hot ? 0.3 : 0);
  const canon = [{ u: -TOWER.reach[0], y: TOWER.lower - TOWER.drop }, { u: TOWER.reach[0], y: TOWER.lower - TOWER.drop }, { u: -TOWER.reach[1], y: TOWER.upper - TOWER.drop }, { u: TOWER.reach[1], y: TOWER.upper - TOWER.drop }, { u: 0, y: TOWER.peak }];
  for (const p of poles) {
    const at = poleFrame(p, dir), k = POLE.scale;
    beam(solid, [p.x, 0, p.z], [p.x, POLE.top, p.z], 0.035, wood, t0);
    beam(solid, at(-TOWER.reach[0] * k, TOWER.lower), at(TOWER.reach[0] * k, TOWER.lower), 0.025, arm, t0);
    beam(solid, at(-TOWER.reach[1] * k, TOWER.upper), at(TOWER.reach[1] * k, TOWER.upper), 0.025, arm, t0);
  }
  // String the conductors tower → poles → off the map, keeping each wire on its side of the run.
  const flip = f.arm[0] * -dir[1] + f.arm[1] * dir[0] < 0, sag = sagOf(e);
  f.wires.forEach((w, i) => {
    const o = canon[flip && i < 4 ? i ^ 1 : i];
    const stops = [f.at(w.u, w.y), ...poles.map(p => poleFrame(p, dir)(o.u * POLE.scale, o.y)), poleFrame(end, dir)(o.u * POLE.scale, o.y)];
    for (let j = 1; j < stops.length; j++) {
      const a = stops[j - 1], b = stops[j], length = Math.hypot(b[0] - a[0], b[2] - a[2]), s = sag * Math.min(2, Math.max(0.5, length / 1.5)), steps = 10;
      let p = a;
      for (let k = 1; k <= steps; k++) {
        const t = k / steps, q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - s * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
        lines.v(...p, 0, 1, 0, col, t0); lines.v(...q, 0, 1, 0, col, t0);
        p = q;
      }
    }
  });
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

function drawBoat({ T, solid, alpha, c, stateColor }, e, { x, z, wake, opacity }) {
  const g = opacity < 1 ? alpha : solid, t0 = ALWAYS;
  const paint = c(stateColor(e), opacity, 0.3), hull = c(mix(T.road, T.bg, 0.4), opacity);
  const white = c(mix(T.building, [1, 1, 1], 0.85), opacity), deck = c(T.roof, opacity);
  box(g, x - 0.62, 0, z - 0.3, x + 0.37, 0.2, z + 0.3, hull, t0, deck);
  const bow = [x + 0.68, 0.2, z], keel = [x + 0.55, 0, z];
  tri(g, [x + 0.37, 0.2, z - 0.3], bow, [x + 0.37, 0.2, z + 0.3], deck, t0);
  for (const side of [-0.3, 0.3]) {
    quad(g, [x + 0.37, 0, z + side], keel, bow, [x + 0.37, 0.2, z + side], hull, t0, [x, 0, z]);
    box(g, x - 0.62, 0.14, z + side - 0.01, x + 0.37, 0.2, z + side + 0.01, paint, t0);
    if (wake) tri(alpha, [x + 0.25, 0.01, z + side], [x - 0.95, 0.01, z + side * 1.3],
      [x - 1.3, 0.01, z + side * 2], c(white, 0.6 * wake * opacity), t0);
  }
  box(g, x - 0.56, 0.2, z - 0.23, x - 0.26, 0.47, z + 0.23, white, t0);
  box(g, x - 0.57, 0.47, z - 0.24, x - 0.25, 0.57, z + 0.24, hull, t0);
  box(g, x - 0.6, 0.57, z - 0.26, x - 0.22, 0.62, z + 0.26, white, t0);
  box(g, x - 0.52, 0.62, z - 0.08, x - 0.38, 0.8, z + 0.08, paint, t0, hull);
  for (let i = 0; i < Math.min(e.assets, 4); i++) {
    const left = x - 0.2 + (i % 2) * 0.31, y = 0.2 + Math.floor(i / 2) * 0.19;
    box(g, left, y, z - 0.24, left + 0.28, y + 0.18, z + 0.24, paint, t0);
    box(g, left + 0.11, y, z - 0.245, left + 0.16, y + 0.185, z + 0.245, white, t0);
  }
}

// (ctx, entity, lot, bornAt), every frame: ctx adds { alpha, sprite(cell, x, y, z, size, bornAt), basis, time, still, pulse }.
const EFFECTS = {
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
    box(solid, x - 0.035, 0.95, z + 0.08, x + 0.035, 1.0, z + 0.15, c(stateColor(e), 1, 0.9), t0);
    if (running && !still) {
      // Work items cross the conveyor or the crop rows on their way to the docks.
      for (let i = 0; i < 3; i++) {
        const p = (time * 0.35 + i / 3 + seed) % 1, px = x - 0.36 + p * 0.72;
        const py = e.farm ? 0.14 : 0.09, pz = e.farm ? z + 0.2 : z;
        box(solid, px - 0.035, py, pz - 0.035, px + 0.035, py + 0.07, pz + 0.035, c(e.farm ? T.warn : T.agent, 1, 0.7), t0);
      }
      const p = (time * 0.6 + seed) % 1, r = 0.35 + p * 0.5;
      for (const [x0, z0, x1, z1] of [[x - r, z - r, x + r, z - r + 0.04], [x - r, z + r - 0.04, x + r, z + r], [x - r, z - r, x - r + 0.04, z + r], [x + r - 0.04, z - r, x + r, z + r]]) flat(alpha, x0, z0, x1, z1, 0.03, c(T.agent, 0.5 * (1 - p), 1), ALWAYS);
    }
    wf.tools.forEach((_tool, i) => {
      const n = wf.tools.length, px = x - 0.16 + (n === 1 ? 0.16 : (0.32 * i) / (n - 1)), h = 0.1 + 0.04 * (i % 2);
      const on = running ? (still ? 1 : 0.4 + 0.6 * Math.max(0, Math.sin(time * 5 + i * 1.7))) : 0.15;
      box(solid, px - 0.02, 0.54 + h, z - 0.088, px + 0.02, 0.58 + h, z - 0.048, c(running ? T.run : T.idle, 1, on), t0);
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
    const bob = still ? 0 : Math.sin(time * 2 + seed * 6) * 0.04;
    sprite(2 + ENGINES.indexOf(e.engine), x, 1.32 + bob, z, 0.2, t0);
    // The engine mark carries the factory's identity; a small Octicon badge beside it carries its status.
    sprite(ATLAS_SLOTS.indexOf(signOf(e)), x + b.right[0] * 0.2, 1.2 + bob, z + b.right[2] * 0.2, 0.1, t0);
    // WHEN and THEN badges: the trigger over its intake, each safe output over its dock.
    const top = { schedule: 1.1, issue_comment: 0.9, workflow_dispatch: 0.42 }[wf.on] ?? 0.62;
    sprite(ATLAS_SLOTS.indexOf(`on:${wf.on}`), x - 0.31, top, z, 0.11, t0);
    wf.outputs.forEach((out, i) => {
      const [sz0, sz1] = dockSpan(i, wf.outputs.length, z);
      sprite(ATLAS_SLOTS.indexOf(`out:${out}`), x + 0.34, 0.36, (sz0 + sz1) / 2, 0.08, t0);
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
  // An aviation beacon tops every tower: steady green when healthy, a failing amber flicker when outdated and a red
  // blink with sparks arcing off its insulators under a Dependabot alert (more insulators the more severe the alert).
  dependency(ctx, e, lot, t0) {
    const { T, solid, alpha, c, time, still } = ctx, f = pylon(e, lot, ctx.lotOf), seed = hash(e.id), p = f.at(0, TOWER.peak);
    const tone = { healthy: T.ok, outdated: T.warn, alert: T.fail }[e.state] || T.idle;
    const on = e.state === "alert" ? (still || Math.sin(time * 7 + seed * 6) > 0 ? 1 : 0.1)
      : e.state === "outdated" ? (still ? 0.5 : 0.15 + 0.6 * Math.max(0, Math.sin(time * 1.3 + seed * 5)) * (hash(Math.floor(time * 8) + e.id) > 0.3 ? 1 : 0)) : 0.8;
    box(solid, p[0] - 0.03, p[1], p[2] - 0.03, p[0] + 0.03, p[1] + 0.05, p[2] + 0.03, c(tone, 1, on), t0);
    if (e.state !== "alert") return;
    box(alpha, p[0] - 0.08, p[1] - 0.03, p[2] - 0.08, p[0] + 0.08, p[1] + 0.1, p[2] + 0.08, c(T.fail, 0.3 * on, 1), t0);
    const count = SPARKS[e.severity] ?? 2, order = hash(`${e.id}sparks`) < 0.5 ? [1, 2, 0, 3] : [0, 3, 1, 2], spark = c(mix(T.warn, T.fg, 0.45), 1, 1);
    for (let i = 0; i < count; i++) {
      const w = f.wires[order[i]], tip = f.at(w.u, w.y), burst = still || Math.sin(time * 5 + i * 2.1 + seed * 9) > -0.2;
      const flick = still ? 0.7 : 0.4 + 0.6 * hash(Math.floor(time * 20) + `${e.id}${i}`);
      box(alpha, tip[0] - 0.06, tip[1] - 0.06, tip[2] - 0.06, tip[0] + 0.06, tip[1] + 0.06, tip[2] + 0.06, c(T.warn, 0.35 * flick, 1), t0);
      if (!burst) continue;
      for (let j = 0; j < (still ? 3 : 5); j++) {
        const clock = still ? 0 : time * 1.8 + hash(`${e.id}${i}${j}`), cycle = Math.floor(clock), q = still ? 0.25 + j * 0.2 : clock - cycle;
        const a = hash(`${e.id}${i}${j}${cycle}`) * Math.PI * 2, r = q * 0.2, s = 0.006 + 0.016 * (1 - q);
        const sx = tip[0] + Math.cos(a) * r, sy = tip[1] + q * 0.06 - q * q * 0.32, sz = tip[2] + Math.sin(a) * r;
        box(solid, sx - s, sy - s, sz - s, sx + s, sy + s, sz + s, spark, t0);
      }
    }
  },
};

export { STRUCTURES, EFFECTS, ALWAYS, pylon, TOWER, feederRoute, MEMORY, DATA_CENTER, releaseBoat, drawBoat };
