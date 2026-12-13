// Free lots: every lot without a building shows a small scene (a lawn, trees, a meadow, a garden or a parking lot) picked
// by its hash, so the open city reads as varied parkland rather than one repeated pattern. Park terrain is always wooded.
import { hash, random } from "../util.js";
import { box, flat, pyramid } from "./mesh.js";
import { mix } from "./style.js";

const LOT_SCENES = ["lawn", "trees", "meadow", "garden", "parking"];
// r in [0, 1) picks the scene; trees stay the most common.
const lotSceneOf = r => (r < 0.45 ? "trees" : r < 0.58 ? "lawn" : r < 0.72 ? "meadow" : r < 0.86 ? "garden" : "parking");

// Reserve full-strength state colours for buildings and signs.
const tint = (T, colour) => mix(T.road, colour, 0.32);

// Keep the markings at the lot edges so they remain visible around buildings.
const DISTRICTS = {
  issue: { tone: "ok", scenes: ["meadow", "garden"] },
  pull: { tone: "info", scenes: ["lawn", "parking"] },
  run: { tone: "run", scenes: ["parking", "lawn"] },
  agent: { tone: "agent", scenes: ["trees", "lawn"] },
  queue: { tone: "warn", scenes: ["garden", "parking"] },
  deployment: { tone: "idle", scenes: ["lawn", "meadow"] },
  dependency: { tone: "done", scenes: ["trees", "meadow"] },
};

function districtColor(T, kind, base = T.ground) {
  return mix(base, T[DISTRICTS[kind].tone], 0.34);
}

function drawDistrictLot(ctx, kind, x, z, r, occupied) {
  const { T, solid, c, born } = ctx, { tone, scenes } = DISTRICTS[kind];
  const ground = districtColor(T, kind), ink = c(mix(ground, T[tone], 0.35));
  flat(solid, x - 0.49, z - 0.49, x + 0.49, z + 0.49, 0.001, c(ground), born);
  const mark = (u, v, w, h) => flat(solid, x + u, z + v, x + u + w, z + v + h, 0.003, ink, born);
  switch (kind) {
    case "issue": // Survey corners around each garden plot.
      for (const u of [-0.48, 0.32]) for (const v of [-0.48, 0.32]) {
        mark(u, v < 0 ? v : 0.43, 0.16, 0.05);
        mark(u < 0 ? u : 0.43, v, 0.05, 0.16);
      }
      break;
    case "pull": // Blueprint grid.
      for (const u of [-0.26, -0.01, 0.24]) {
        mark(u, -0.49, 0.02, 0.98);
        mark(-0.49, u, 0.98, 0.02);
      }
      break;
    case "run": // Striped factory aprons.
      for (let i = 0; i < 5; i++) for (const v of [-0.48, 0.38]) mark(-0.45 + i * 0.2, v, 0.1, 0.1);
      break;
    case "agent": // Circuit traces with square contacts.
      for (const s of [-1, 1]) {
        mark(-0.49, s * 0.44 - 0.02, 0.98, 0.04);
        mark(s * 0.24 - 0.06, s * 0.42 - 0.06, 0.12, 0.12);
      }
      break;
    case "queue": // Loading rails.
      for (const u of [-0.47, -0.37, 0.33, 0.43]) mark(u, -0.49, 0.04, 0.98);
      break;
    case "deployment": // Stadium paving.
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        if ((i + j) % 2 === 0) mark(-0.48 + i * 0.32, -0.48 + j * 0.32, 0.32, 0.32);
      }
      break;
    case "dependency": // Boardwalk.
      for (let i = 1; i < 6; i++) mark(-0.49, -0.49 + i * 0.16, 0.98, 0.025);
      break;
  }
  if (!occupied) SCENES[scenes[r < 0.65 ? 0 : 1]](ctx, x, z, r);
}

const SCENES = {
  lawn() {},
  trees({ T, solid, c, born }, x, z, r) {
    const trees = r < 0.2 ? 1 : 2;
    for (let i = 0; i < trees; i++) {
      const tx = x + (hash(`${r}${i}x`) - 0.5) * 0.5, tz = z + (hash(`${r}${i}z`) - 0.5) * 0.5, s = 0.14 + hash(`${r}${i}s`) * 0.08;
      box(solid, tx - 0.03, 0, tz - 0.03, tx + 0.03, 0.1, tz + 0.03, c(mix(T.building, T.bg, 0.3)), born);
      pyramid(solid, tx, tz, s, 0.08, 0.08 + s * 2.8, c(mix(T.park, T.ok, 0.12)), born);
    }
  },
  // Wildflowers scattered among tufts of tall grass.
  meadow({ T, solid, c, born }, x, z, r) {
    const rand = random(`meadow:${r}`), grass = c(mix(T.park, T.ok, 0.2));
    const blooms = [c(tint(T, T.run)), c(tint(T, T.done))];
    for (let i = 0; i < 16; i++) {
      const fx = x - 0.37 + (i % 4) * 0.2 + rand() * 0.14, fz = z - 0.37 + Math.floor(i / 4) * 0.2 + rand() * 0.14;
      const h = 0.06 + rand() * 0.09;
      pyramid(solid, fx, fz, 0.055, 0, h, grass, born);
      if (i % 3 === 0) box(solid, fx - 0.03, h - 0.02, fz - 0.03, fx + 0.03, h + 0.02, fz + 0.03, blooms[i % 2], born);
    }
  },
  // A community garden: rows of crops on dark soil, with a flower bed along one edge.
  garden({ T, solid, c, born }, x, z, r) {
    flat(solid, x - 0.36, z - 0.34, x + 0.36, z + 0.3, 0.005, c(mix(T.building, T.ground, 0.55)), born);
    const crop = c(mix(T.park, T.ok, 0.16));
    for (let i = 0; i < 4; i++) {
      const rx = x - 0.27 + i * 0.18;
      box(solid, rx - 0.035, 0, z - 0.28, rx + 0.035, 0.04 + hash(`${r}${i}crop`) * 0.03, z + 0.18, crop, born);
    }
    const blooms = [T.warn, T.done, T.fail, T.run];
    for (let i = 0; i < 6; i++) {
      const fx = x - 0.32 + i * 0.13, fz = z + 0.25, bloom = c(tint(T, blooms[(i + Math.floor(r * 97)) % blooms.length]));
      box(solid, fx - 0.025, 0, fz - 0.025, fx + 0.025, 0.05, fz + 0.025, bloom, born);
    }
  },
  // A small parking lot: striped asphalt with a car or two.
  parking({ T, solid, c, born }, x, z, r) {
    flat(solid, x - 0.42, z - 0.42, x + 0.42, z + 0.42, 0.005, c(mix(T.road, T.bg, 0.15)), born);
    const stripe = c(mix(T.road, T.fg, 0.2));
    for (let i = 0; i < 5; i++) {
      const sx = x - 0.38 + i * 0.19;
      flat(solid, sx - 0.008, z - 0.38, sx + 0.008, z - 0.08, 0.007, stripe, born);
      flat(solid, sx - 0.008, z + 0.08, sx + 0.008, z + 0.38, 0.007, stripe, born);
    }
    const paints = [T.info, T.fail, T.idle, T.run, T.done];
    for (let i = 0; i < 8; i++) {
      if (hash(`${r}${i}car`) > 0.3) continue;
      const cx = x - 0.285 + (i % 4) * 0.19, cz = z + (i < 4 ? -0.23 : 0.23), paint = c(tint(T, paints[Math.floor(hash(`${r}${i}paint`) * paints.length)]));
      box(solid, cx - 0.06, 0.01, cz - 0.11, cx + 0.06, 0.06, cz + 0.11, paint, born);
      box(solid, cx - 0.045, 0.06, cz - 0.06, cx + 0.045, 0.095, cz + 0.05, c(mix(T.building, T.fg, 0.2)), born);
    }
  },
};

/** Draws the free lot centred at (x, z): its grass and the scene r picks (or the one named by scene). */
function drawFreeLot(ctx, x, z, r, scene = lotSceneOf(r)) {
  flat(ctx.solid, x - 0.48, z - 0.48, x + 0.48, z + 0.48, 0.003, ctx.c(ctx.T.park), ctx.born);
  SCENES[scene](ctx, x, z, r);
  return scene;
}

function drawRiver({ T, solid, c, born }, { x0, x1, z0, z1, bank }, coast = false) {
  const stone = c(mix(T.road, T.fg, 0.3));
  if (bank > z1) {
    flat(solid, x0, z1, x1, bank, -0.01, c(T.ground), born);
    flat(solid, x0 + 0.2, z1, x1 - 0.2, bank, 0, c(mix(T.road, T.fg, 0.1)), born);
  }
  box(solid, x0, 0, z1, x1, 0.06, z1 + 0.15, stone, born);
  for (let x = x0 + 0.5; x < x1; x += 1.5) box(solid, x - 0.05, 0.06, z1, x + 0.05, 0.18, z1 + 0.14, c(T.building), born, stone);
  if (coast) return;
  const water = mix(T.info, T.ground, T.light ? 0.45 : 0.5);
  flat(solid, x0, z0, x1, z1, 0, c(water), born);
  flat(solid, x0, z0 - 0.32, x1, z0, 0, c(T.park), born);
  const rand = random("river"), ripple = c(mix(water, [1, 1, 1], 0.45));
  for (let z = z0 + 0.12; z < z1 - 0.12; z += 0.28) {
    for (let x = x0 + rand(); x < x1 - 0.5; x += 0.65 + rand()) flat(solid, x, z, x + 0.12 + rand() * 0.36, z + 0.03, 0.004, ripple, born);
  }
}

export { LOT_SCENES, lotSceneOf, drawFreeLot, drawDistrictLot, districtColor, drawRiver };
